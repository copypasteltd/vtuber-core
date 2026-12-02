import http from "node:http";
import { createReadStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { createModelLibrary } from "./model-library.mjs";
import { resourceMode, DEFAULT_RESOURCE_MODE } from "./web/resource-policy.mjs";
import { createPhoneInput, phoneFramePending } from "./phone-input.mjs";
import { createTrackingSession } from "./tracking-session.mjs";
import { createProfileStore } from "./profile-store.mjs";
import { sanitizeTuning, recoverTuning } from "./web/capture-tuning.mjs";
import { readFile, writeFile, mkdir, stat, rename } from "node:fs/promises";
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname, extname, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes, timingSafeEqual } from "node:crypto";
import {
  initialState,
  sanitizeTracking,
  sanitizeLayout,
  sanitizeCommand,
} from "./state.mjs";
const ROOT = dirname(fileURLToPath(import.meta.url));
const phoneInput = createPhoneInput(ROOT);
const trackingSession = createTrackingSession();
let modelSwitching = false;
const MODEL = resolve(
  ROOT,
  "../../models/PinkSakura/examples/pink-sakura/runtime",
);
const WEB = resolve(ROOT, "web");
const VENDOR = resolve(ROOT, "node_modules/@mediapipe/tasks-vision");
const LIB = resolve(ROOT, "../../compatibility-checks/pink-mochi/web/lib");
const ACCEPTANCE = process.env.PINK_STAGE_ACCEPTANCE === "1";
const STATE = resolve(
  process.env.PINK_STAGE_STATE_DIR ||
    resolve(ROOT, ACCEPTANCE ? "state/acceptance" : "state"),
);
await mkdir(STATE, { recursive: true });
let layout = {};
try {
  layout = JSON.parse(await readFile(resolve(STATE, "layout.json"), "utf8"));
} catch {}
const state = initialState(layout);
const modelLibrary = await createModelLibrary(ROOT, STATE);
state.model = modelLibrary.active();
state.modelSelection = 0;
state.resourceMode = DEFAULT_RESOURCE_MODE;
try {
  state.resourceMode = resourceMode(
    JSON.parse(await readFile(resolve(STATE, "resources.json"), "utf8")).mode,
  );
} catch {}
let tuning = {};
try {
  const data = await readFile(resolve(STATE, "capture-tuning.json"), "utf8");
  if (Buffer.byteLength(data) <= 8192) tuning = JSON.parse(data);
} catch {}
state.captureTuning = recoverTuning(tuning);
const profiles = await createProfileStore(STATE);
let tuningQueue = Promise.resolve(),
  resourceQueue = Promise.resolve();
function saveTuning(patch) {
  const action = tuningQueue.then(async () => {
    const next = { ...state.captureTuning, ...patch };
    const target = resolve(STATE, "capture-tuning.json");
    await writeFile(target + ".tmp", JSON.stringify(next));
    await rename(target + ".tmp", target);
    state.captureTuning = next;
  });
  tuningQueue = action.catch(() => {});
  return action;
}
const keyFile = resolve(STATE, "access-key.txt");
const key = existsSync(keyFile)
  ? (await readFile(keyFile, "utf8")).trim()
  : randomBytes(24).toString("hex");
if (!/^[a-f0-9]{48}$/.test(key))
  throw new Error("Invalid local capability key");
if (!existsSync(keyFile)) await writeFile(keyFile, key, { flag: "wx" });
let sequence = 0;
let layoutQueue = Promise.resolve();
const clients = new Set();
function pushEvent(res, line) {
  if (res.destroyed || res.writableLength > 65536) {
    clients.delete(res);
    res.destroy();
    return;
  }
  res.write(line);
}
function saveLayout(patch, explicitProfile = false) {
  const operation = layoutQueue.then(async () => {
    if (
      !explicitProfile &&
      state.layout.locked &&
      Object.keys(patch).some((k) => k !== "locked")
    )
      throw new Error("Stage position is locked; unlock before editing");
    const next = { ...state.layout, ...patch };
    const temporary = resolve(STATE, "layout.json.tmp");
    await writeFile(temporary, JSON.stringify(next));
    await rename(temporary, resolve(STATE, "layout.json"));
    state.layout = next;
  });
  layoutQueue = operation.catch(() => {});
  return operation;
}
const mime = {
  ".js": "application/javascript",
  ".mjs": "application/javascript",
  ".css": "text/css",
  ".html": "text/html; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".wasm": "application/wasm",
  ".txt": "text/plain; charset=utf-8",
  ".task": "application/octet-stream",
};
function publicState() {
  const value = { ...state };
  return value;
}
function broadcast() {
  state.revision++;
  const line = "data: " + JSON.stringify(publicState()) + "\n\n";
  for (const res of clients) pushEvent(res, line);
}
function equalKey(value) {
  const a = Buffer.from(value ?? ""),
    b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}
function headers(res, code, type, length, route) {
  res.writeHead(code, {
    "Content-Type": type,
    ...(length === undefined ? {} : { "Content-Length": String(length) }),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Permissions-Policy":
      route === "/control"
        ? "camera=(self), microphone=(), geolocation=()"
        : "camera=(), microphone=(), geolocation=()",
    "Content-Security-Policy":
      "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; worker-src 'self' blob:; frame-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'none'",
  });
}
function send(res, code, value, route) {
  const data = Buffer.from(JSON.stringify(value));
  headers(res, code, "application/json", data.length, route);
  res.end(data);
}
async function body(req) {
  const length = Number(req.headers["content-length"] ?? 0);
  if (length > 32768) throw new Error("Payload too large");
  const parts = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 32768) throw new Error("Payload too large");
    parts.push(chunk);
  }
  return JSON.parse(Buffer.concat(parts).toString("utf8"));
}
async function asset(base, path, res, route) {
  const target = resolve(base, path);
  if (target !== base && !target.startsWith(base + sep))
    return send(res, 403, { error: "Forbidden path" }, route);
  try {
    const info = await stat(target);
    if (!info.isFile()) throw new Error("Not file");
    headers(
      res,
      200,
      mime[extname(target)] ?? "application/octet-stream",
      info.size,
      route,
    );
    await pipeline(createReadStream(target), res);
  } catch {
    if (!res.headersSent) send(res, 404, { error: "Not found" }, route);
    else res.destroy();
  }
}
let origin = "";
const server = http.createServer(async (req, res) => {
  try {
    if (req.headers.host !== new URL(origin).host)
      return send(res, 403, { error: "Invalid Host" }, "");
    const url = new URL(req.url, origin);
    const route = decodeURIComponent(url.pathname);
    if (req.method === "GET" && route === "/health")
      return send(
        res,
        200,
        {
          app: "Pink Stage",
          model: state.model.name,
          camera: "starts only by user click",
        },
        route,
      );
    const needsKey = route.startsWith("/api/") || route === "/events";
    if (
      needsKey &&
      !equalKey(req.headers["x-pink-key"] ?? url.searchParams.get("key"))
    )
      return send(res, 403, { error: "Local capability required" }, route);
    if (req.method === "GET" && route === "/api/models")
      return send(res, 200, modelLibrary.list(), route);
    if (req.method === "POST" && route === "/api/models/import") {
      if (
        req.headers.origin !== origin ||
        req.headers["content-type"] !== "application/zip"
      )
        return send(res, 403, { error: "同源ZIP上传才能导入角色" }, route);
      if (Number(req.headers["content-length"] ?? 0) > 128 * 1024 * 1024)
        return send(res, 413, { error: "ZIP不能超过128MiB" }, route);
      req.setTimeout(150000, () => req.destroy());
      const result = await modelLibrary.importStream(req, {
        name: url.searchParams.get("name") ?? undefined,
        entry: url.searchParams.get("entry") ?? undefined,
        expectedRevision: Number(url.searchParams.get("revision")),
      });
      return send(res, 200, { ok: true, ...result }, route);
    }
    if (req.method === "GET" && route === "/api/models/export") {
      const exported = await modelLibrary.export(url.searchParams.get("id"));
      try {
        res.setHeader(
          "Content-Disposition",
          "attachment; filename=Live2D-runtime.zip; filename*=UTF-8''" +
            encodeURIComponent(exported.name),
        );
        headers(res, 200, "application/zip", exported.bytes, route);
        await pipeline(createReadStream(exported.path), res);
      } finally {
        await exported.cleanup();
      }
      return;
    }
    if (req.method === "GET" && route.startsWith("/characters/")) {
      const segments = route.slice("/characters/".length).split("/"),
        id = segments.shift();
      const assetInfo = await modelLibrary.asset(id, segments.join("/"));
      const info = await stat(assetInfo.path);
      headers(
        res,
        200,
        mime[extname(assetInfo.path)] ?? "application/octet-stream",
        info.size,
        route,
      );
      await pipeline(createReadStream(assetInfo.path), res);
      return;
    }
    if (req.method === "GET" && route === "/events") {
      if (clients.size >= 16)
        return send(res, 429, { error: "Too many stage clients" }, route);
      headers(res, 200, "text/event-stream", undefined, route);
      res.write("data: " + JSON.stringify(publicState()) + "\n\n");
      clients.add(res);
      req.on("close", () => clients.delete(res));
      res.on("error", () => clients.delete(res));
      res.on("close", () => clients.delete(res));
      return;
    }
    if (req.method === "GET" && route === "/api/profiles")
      return send(res, 200, profiles.list(), route);
    if (req.method === "GET" && route === "/api/phone/status")
      return send(res, 200, phoneInput.status(), route);
    if (req.method === "GET" && route === "/api/phone/frame") {
      const cursor = url.searchParams.get("after"),
        after = cursor === null ? undefined : Number(cursor);
      if (after !== undefined && (!Number.isSafeInteger(after) || after < 0))
        return send(res, 400, { error: "Invalid frame sequence" }, route);
      const frame = phoneInput.read(after);
      const status = phoneInput.status();
      if (!frame && phoneFramePending(status, after)) {
        headers(res, 204, "application/octet-stream", 0, route);
        res.end();
        return;
      }
      if (!frame)
        return send(
          res,
          503,
          {
            error: phoneInput.status().error || "Waiting for phone preview",
            pending: phoneInput.status().phase === "opening",
          },
          route,
        );
      res.setHeader("X-Pink-Frame", String(status.frames));
      headers(res, 200, "image/jpeg", frame.length, route);
      res.end(frame);
      return;
    }
    if (req.method === "GET" && route === "/api/state")
      return send(res, 200, publicState(), route);
    if (req.method === "POST" && route.startsWith("/api/")) {
      if (
        req.headers.origin !== origin ||
        req.headers["content-type"] !== "application/json"
      )
        return send(res, 403, { error: "Same-origin JSON required" }, route);
      const value = await body(req);
      if (route === "/api/shutdown") {
        send(res, 200, { ok: true }, route);
        setTimeout(shutdown, 40).unref();
        return;
      }
      if (ACCEPTANCE && route === "/api/acceptance-report") {
        if (
          !value ||
          typeof value !== "object" ||
          !Array.isArray(value.tests) ||
          value.cameraRequested !== false
        )
          throw new Error("Invalid acceptance report");
        await writeFile(
          resolve(STATE, "report.json"),
          JSON.stringify(value, null, 2),
        );
        return send(res, 200, { ok: true }, route);
      }
      if (route === "/api/models/activate") {
        if (modelSwitching)
          return send(res, 409, { error: "角色切换中，请稍候" }, route);
        if (
          trackingSession.active ||
          phoneInput.status().running ||
          state.tracking.status !== "stopped"
        )
          return send(
            res,
            409,
            { error: "请先停止原始预览、面捕或模拟，再切换角色" },
            route,
          );
        modelSwitching = true;
        try {
          const selected = await modelLibrary.activate(value.id);
          state.model = selected;
          state.modelSelection++;
          state.expression = "";
          state.command = { type: "reset", id: ++sequence };
          state.stageReports = {};
          broadcast();
          return send(
            res,
            200,
            { ok: true, model: selected, selection: state.modelSelection },
            route,
          );
        } finally {
          modelSwitching = false;
        }
      }
      if (route === "/api/models/delete") {
        const catalog = await modelLibrary.remove(
          value.id,
          value.expectedRevision,
        );
        return send(res, 200, { ok: true, catalog }, route);
      }
      if (route === "/api/resources") {
        const mode = resourceMode(value.mode);
        const file = resolve(STATE, "resources.json");
        const saving = resourceQueue.then(async () => {
          await writeFile(file + ".tmp", JSON.stringify({ mode }));
          await rename(file + ".tmp", file);
          state.resourceMode = mode;
        });
        resourceQueue = saving.catch(() => {});
        await saving;
        broadcast();
        return send(res, 200, { ok: true, mode }, route);
      }
      if (route === "/api/tuning") {
        await saveTuning(sanitizeTuning(value.tuning));
        broadcast();
        return send(
          res,
          200,
          { ok: true, tuning: state.captureTuning, revision: state.revision },
          route,
        );
      }
      if (route === "/api/profiles/save") {
        const result = await profiles.save({
          name: value.name,
          replaceId: value.replaceId,
          expectedRevision: value.expectedRevision,
          layout: state.layout,
          tuning: state.captureTuning,
          ...(value.desktop === undefined ? {} : { desktop: value.desktop }),
        });
        return send(res, 200, { ok: true, ...result }, route);
      }
      if (route === "/api/profiles/delete") {
        const result = await profiles.remove({
          id: value.id,
          expectedRevision: value.expectedRevision,
        });
        return send(res, 200, { ok: true, ...result }, route);
      }
      if (route === "/api/profiles/apply") {
        profiles.assertRevision(value.expectedRevision);
        const profile = profiles.get(value.id);
        if (value.scope === "stage") await saveLayout(profile.layout, true);
        else if (value.scope === "tuning") await saveTuning(profile.tuning);
        else throw new Error("请选择舞台或面捕应用范围");
        broadcast();
        return send(
          res,
          200,
          { ok: true, scope: value.scope, revision: state.revision },
          route,
        );
      }
      if (route === "/api/input/start") {
        if (modelSwitching)
          return send(res, 409, { error: "角色切换中，请稍候启动输入" }, route);
        if (!phoneInput.allows(value.owner))
          return send(
            res,
            409,
            { error: "Phone input belongs to another controller" },
            route,
          );
        try {
          trackingSession.start(value.owner);
        } catch (error) {
          return send(res, 409, { error: error.message }, route);
        }
        return send(res, 200, { ok: true }, route);
      }
      if (route === "/api/phone/start") {
        if (modelSwitching)
          return send(res, 409, { error: "角色切换中，请稍候启动后摄" }, route);
        if (!phoneInput.allows(value.owner))
          return send(
            res,
            409,
            { error: "Phone input belongs to another controller" },
            route,
          );
        try {
          trackingSession.start(value.owner);
        } catch (error) {
          return send(res, 409, { error: error.message }, route);
        }
        try {
          phoneInput.start(value.owner);
        } catch (error) {
          trackingSession.stop(value.owner);
          throw error;
        }
        return send(res, 200, { ok: true }, route);
      }
      if (route === "/api/phone/stop") {
        if (
          !phoneInput.allows(value.owner) ||
          !trackingSession.allows(value.owner)
        )
          return send(
            res,
            409,
            { error: "Input belongs to another controller" },
            route,
          );
        trackingSession.stop(value.owner);
        await phoneInput.stopOwned(value.owner);
        if (!trackingSession.active) {
          state.tracking = { ...initialState().tracking, at: Date.now() };
          broadcast();
        }
        return send(res, 200, { ok: true }, route);
      }
      if (route === "/api/tracking") {
        const tracked = sanitizeTracking(value);
        try {
          trackingSession.accept(value.owner, value.sequence);
        } catch (error) {
          return send(res, 409, { error: error.message }, route);
        }
        state.tracking = tracked;
      } else if (route === "/api/layout") {
        await saveLayout(sanitizeLayout(value));
      } else if (route === "/api/command") {
        const command = sanitizeCommand(value, {
          expressions: state.model.expressions,
          motions: state.model.motions.map((row) => row.group),
          handGestures: state.model.handGestures,
        });
        if (
          command.type === "camera-stop" &&
          (!phoneInput.allows(value.owner) ||
            !trackingSession.allows(value.owner))
        )
          return send(
            res,
            409,
            { error: "Phone input belongs to another controller" },
            route,
          );
        state.command = { ...command, id: ++sequence };
        if (command.type === "expression") state.expression = command.name;
        if (command.type === "reset") {
          state.expression = "";
          state.tracking = {
            ...state.tracking,
            params: initialState().tracking.params,
          };
        }
        if (command.type === "camera-stop") {
          trackingSession.stop(value.owner);
          await phoneInput.stopOwned(value.owner);
          if (!trackingSession.active)
            state.tracking = { ...initialState().tracking, at: Date.now() };
        }
      } else if (route === "/api/report") {
        if (
          typeof value.client !== "string" ||
          !["preview", "obs", "desktop", "stage"].includes(value.client)
        )
          throw new Error("Invalid stage client");
        if (value.modelId !== undefined && value.modelId !== state.model.id)
          return send(res, 409, { error: "角色已切换，忽略旧舞台报告" }, route);
        state.stageReports[value.client] = {
          phase: String(value.phase ?? "").slice(0, 40),
          message: String(value.message ?? "").slice(0, 400),
          at: Date.now(),
          modelId:
            value.modelId === undefined
              ? state.model.id
              : String(value.modelId).slice(0, 48),
          parameters: Number(value.parameters) || 0,
          expressions: Number(value.expressions) || 0,
          motions: Number(value.motions) || 0,
        };
      } else return send(res, 404, { error: "No endpoint" }, route);
      broadcast();
      return send(res, 200, { ok: true, revision: state.revision }, route);
    }
    if (req.method !== "GET")
      return send(res, 405, { error: "Read only route" }, route);
    if (ACCEPTANCE && route === "/acceptance")
      return asset(resolve(ROOT, "tests"), "acceptance.html", res, route);
    if (ACCEPTANCE && route === "/acceptance/runner.mjs")
      return asset(resolve(ROOT, "tests"), "acceptance.mjs", res, route);
    if (ACCEPTANCE && route === "/acceptance/astronaut.png")
      return asset(
        resolve(ROOT, "tests/fixtures"),
        "astronaut.png",
        res,
        route,
      );
    if (route === "/control" || route === "/stage") {
      return asset(
        WEB,
        route === "/control" ? "control.html" : "stage.html",
        res,
        route,
      );
    }
    if (route === "/")
      return send(
        res,
        200,
        {
          app: "Pink Stage",
          hint: "Use local control URL in state/server.json",
        },
        route,
      );
    if (route.startsWith("/model/"))
      return asset(MODEL, route.slice(7), res, route);
    if (route.startsWith("/lib/"))
      return asset(LIB, route.slice(5), res, route);
    if (route.startsWith("/vendor/"))
      return asset(VENDOR, route.slice(8), res, route);
    if (route.startsWith("/assets/"))
      return asset(resolve(ROOT, "assets"), route.slice(8), res, route);
    if (route.startsWith("/web/"))
      return asset(WEB, route.slice(5), res, route);
    return send(res, 404, { error: "Not found" }, route);
  } catch (e) {
    if (!res.headersSent) send(res, 400, { error: e.message }, req.url);
    else res.end();
  }
});
const heartbeat = setInterval(() => {
  for (const res of clients) pushEvent(res, ": heartbeat\n\n");
}, 15000);
heartbeat.unref();
server.on("error", (e) => {
  console.error("Pink Stage server:", e.message);
  process.exitCode = 1;
  clearInterval(heartbeat);
});
server.listen(
  Number(process.env.PINK_STAGE_PORT ?? 18765),
  "127.0.0.1",
  async () => {
    origin = "http://127.0.0.1:" + server.address().port;
    await writeFile(
      resolve(STATE, "server.json"),
      JSON.stringify(
        {
          url: origin,
          control: origin + "/control?key=" + key,
          stage: origin + "/stage?key=" + key,
          pid: process.pid,
          model_read_only: MODEL,
        },
        null,
        2,
      ),
    );
    console.log(
      "Pink Stage listening on " +
        origin +
        "; camera starts only by explicit user click. Control URL saved in app state/server.json.",
    );
  },
);
let shuttingDown = false;
async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  await phoneInput.close();
  clearInterval(heartbeat);
  for (const res of clients) res.end();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
