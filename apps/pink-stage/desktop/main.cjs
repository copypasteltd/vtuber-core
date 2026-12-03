"use strict";

const {
  app,
  BrowserWindow,
  desktopCapturer,
  dialog,
  globalShortcut,
  ipcMain,
  screen,
  session,
  Tray,
  Menu,
  nativeImage,
} = require("electron");
const { EDGES, zoomValue, transformBounds } = require("./geometry.cjs");
const fs = require("node:fs");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const runModelHelper = promisify(execFile);
const { createChangeWriter } = require("./change-writer.cjs");
const net = require("node:net");
const path = require("node:path");

const DEFAULT_URL = "http://127.0.0.1:18765";
const NATIVE_ACCEPTANCE = process.env.PINK_STAGE_NATIVE_ACCEPTANCE;
const STATE_ROOT = path.resolve(
  process.env.PINK_STAGE_STATE_DIR || path.resolve(__dirname, "../state"),
);
const USER_DATA = path.resolve(
  STATE_ROOT,
  NATIVE_ACCEPTANCE ? "desktop-acceptance" : "desktop",
);
function startupTrace(phase) {
  if (process.env.PINK_STAGE_RELIABILITY_CHECK !== "1") return;
  try {
    fs.writeFileSync(
      path.join(USER_DATA, "startup-check.json"),
      JSON.stringify({ at: new Date().toISOString(), phase, pid: process.pid }),
    );
  } catch {}
}
startupTrace("module-loaded");
const PRELOAD = path.join(__dirname, "preload.cjs");
const APP_ICON = path.join(__dirname, process.platform === "win32" ? "app.ico" : "app-icon.png");
if (process.platform === "win32") app.setAppUserModelId("copypasteltd.VTuberCore");
const RUNTIME_STATUS = path.join(USER_DATA, "runtime-status.json");
const PHONE_REAR_WINDOW =
  process.env.PINK_STAGE_PHONE_WINDOW_TITLE || "Phone Rear Camera - VTuber Core";
const COMMAND = "pink-desktop:command";
const STATE = "pink-desktop:overlay-state";
const WINDOW_STATE = "pink-desktop:window-state";
const WINDOW_ACTIONS = ["minimize", "toggle-maximize", "close", "get-state"];
const SUBSCRIBE = "pink-desktop:subscribe";
const UNSUBSCRIBE = "pink-desktop:unsubscribe";
const SHORTCUTS = {
  lock: "Ctrl+Alt+L",
  show: "Ctrl+Alt+H",
  quit: "Ctrl+Alt+Q",
  gesture1: "Ctrl+Alt+1",
  gesture2: "Ctrl+Alt+2",
  gesture3: "Ctrl+Alt+3",
  gesture0: "Ctrl+Alt+0",
};
const GESTURES = {
  gesture1: "HandToChin",
  gesture2: "FingerHeart",
  gesture3: "Wave",
  gesture0: "HandDown",
};
const MIN_WIDTH = 160;
const MIN_HEIGHT = 240;

function resolveOrigin(value) {
  const url = new URL(value || DEFAULT_URL);
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const loopback =
    host === "localhost" ||
    host === "::1" ||
    (net.isIP(host) === 4 && host.split(".")[0] === "127");
  if (
    !loopback ||
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      "PINK_STAGE_URL must be an HTTP(S) loopback origin without a path, credentials, query or fragment.",
    );
  }
  return url.origin;
}

function readOptional(file, maxBytes) {
  try {
    if (fs.statSync(file).size > maxBytes)
      throw new Error("Local desktop configuration is too large.");
    return fs.readFileSync(file, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw new Error("Cannot read the local desktop configuration.");
  }
}

function resolveLaunchConfiguration() {
  const source = readOptional(
    path.resolve(STATE_ROOT, "server.json"),
    65536,
  );
  let record = {};
  if (source !== null) {
    try {
      record = JSON.parse(source);
    } catch {
      throw new Error("Invalid local server record.");
    }
    if (!record || typeof record !== "object" || Array.isArray(record))
      throw new Error("Invalid local server record.");
  }
  const recordedPages = ["control", "stage"].map((name) => {
    try {
      return typeof record[name] === "string" ? new URL(record[name]) : null;
    } catch {
      return null;
    }
  });
  const recordedOrigin =
    typeof record.url === "string"
      ? record.url
      : recordedPages.find(Boolean)?.origin;
  const launchOrigin = resolveOrigin(
    process.env.PINK_STAGE_URL || recordedOrigin || DEFAULT_URL,
  );
  const keys = recordedPages
    .filter(
      (url) =>
        url &&
        url.origin === launchOrigin &&
        ["/control", "/stage"].includes(url.pathname),
    )
    .map((url) => url.searchParams.get("key"))
    .filter(Boolean);
  let key = process.env.PINK_STAGE_KEY;
  if (!key) {
    if (new Set(keys).size > 1)
      throw new Error(
        "The local server record contains inconsistent capability keys.",
      );
    key =
      keys[0] ||
      readOptional(
        path.resolve(STATE_ROOT, "access-key.txt"),
        256,
      )?.trim();
  }
  if (typeof key !== "string" || !/^[a-f0-9]{48}$/i.test(key)) {
    throw new Error(
      "A local Pink Stage capability key is required. Start the server first or provide PINK_STAGE_KEY.",
    );
  }
  const control = new URL("/control", launchOrigin);
  control.searchParams.set("key", key);
  if (process.env.PINK_STAGE_PREVIEW_CHECK === "1")
    control.searchParams.set("previewCheck", "1");
  const overlay = new URL("/stage", launchOrigin);
  overlay.searchParams.set("desktop", "1");
  overlay.searchParams.set("key", key);
  if (process.env.PINK_STAGE_RESOURCE_CHECK === "1")
    overlay.searchParams.set("diagnostic", "1");
  return {
    origin: launchOrigin,
    urls: { control: control.href, overlay: overlay.href },
  };
}

let origin;
let urls = {};
try {
  startupTrace("resolve-config");
  ({ origin, urls } = resolveLaunchConfiguration());
  startupTrace("config-resolved");
  for (const name of ["", "session", "crashDumps", "logs"]) {
    fs.mkdirSync(path.join(USER_DATA, name), { recursive: true });
  }
  startupTrace("paths-created");
  app.setName("Pink Stage Desktop");
  app.setPath("userData", USER_DATA);
  app.setPath("sessionData", path.join(USER_DATA, "session"));
  app.setPath("crashDumps", path.join(USER_DATA, "crashDumps"));
  app.setAppLogsPath(path.join(USER_DATA, "logs"));
  startupTrace("app-paths-ready");
} catch (error) {
  console.error("[pink-desktop]", error.message);
  app.exit(1);
}

let controlWindow = null;
let overlayWindow = null;
let subscribedControlFrame = null;
let quitting = false;
let locked = true;
let desiredVisible = true;
let overlayReady = false;
let lastBounds = { x: 0, y: 0, width: 360, height: 620 };
let correctingBounds = false;
let avatarZoom = 1,
  desktopTransform = null,
  transformTimer = null,
  publishTimer = null,
  tray = null;
let stateRevision = 0,
  lastStateSignature = "",
  lastRuntimeSignature = "";
const saveOverlayConfig = createChangeWriter((serialized) => {
  const file = path.join(USER_DATA, "overlay-config.json");
  fs.writeFileSync(file + ".tmp", serialized);
  fs.renameSync(file + ".tmp", file);
});
const shortcuts = Object.fromEntries(
  Object.entries(SHORTCUTS).map(([action, accelerator]) => [
    action,
    { accelerator, registered: false },
  ]),
);

function alive(window) {
  return window && !window.isDestroyed();
}

// Capability and desktop flags live in the query; authority is origin + role path.
function trustedDocument(raw, role) {
  try {
    const url = new URL(raw);
    return (
      !url.username &&
      !url.password &&
      url.origin === origin &&
      url.pathname === (role === "control" ? "/control" : "/stage")
    );
  } catch {
    return false;
  }
}

function trustedControl(event) {
  try {
    if (!alive(controlWindow) || event.sender !== controlWindow.webContents)
      return false;
    const contents = controlWindow.webContents;
    const frame = event.senderFrame;
    return Boolean(
      frame &&
        frame === contents.mainFrame &&
        frame.parent === null &&
        trustedDocument(frame.url, "control") &&
        trustedDocument(contents.getURL(), "control"),
    );
  } catch {
    return false;
  }
}

function trustedOverlay(event) {
  try {
    if (!alive(overlayWindow) || event.sender !== overlayWindow.webContents)
      return false;
    const frame = event.senderFrame;
    return Boolean(
      frame &&
        frame === overlayWindow.webContents.mainFrame &&
        frame.parent === null &&
        trustedDocument(frame.url, "overlay") &&
        trustedDocument(overlayWindow.webContents.getURL(), "overlay"),
    );
  } catch {
    return false;
  }
}

function currentWindowState() {
  return {
    maximized: controlWindow.isMaximized(),
    minimized: controlWindow.isMinimized(),
  };
}

function publishWindowState() {
  if (!alive(controlWindow)) return;
  const contents = controlWindow.webContents;
  const frame = contents.mainFrame;
  if (!trustedControl({ sender: contents, senderFrame: frame })) return;
  try {
    frame.send(WINDOW_STATE, currentWindowState());
  } catch {}
}

function currentState() {
  const window = alive(overlayWindow) ? overlayWindow : null;
  const status = Object.fromEntries(
    Object.entries(shortcuts).map(([action, value]) => [action, { ...value }]),
  );
  const value = {
    visible: Boolean(window && window.isVisible()),
    locked,
    avatarZoom,
    editing: !locked,
    bounds: window ? window.getBounds() : { ...lastBounds },
    shortcuts: status,
    gestureShortcuts: Object.fromEntries(
      Object.keys(GESTURES).map((action) => [action, { ...status[action] }]),
    ),
    shortcutFailures: Object.entries(status)
      .filter(([, value]) => !value.registered)
      .map(([action, value]) => ({ action, accelerator: value.accelerator })),
    platform: process.platform,
  };
  const signature = JSON.stringify(value);
  if (signature !== lastStateSignature) {
    lastStateSignature = signature;
    stateRevision++;
  }
  return { ...value, revision: stateRevision };
}

function windowPathname(window) {
  try {
    return alive(window) ? new URL(window.webContents.getURL()).pathname : null;
  } catch {
    return null;
  }
}

function writeRuntimeStatus(state) {
  try {
    const window = alive(overlayWindow) ? overlayWindow : null;
    const status = {
      updatedAt: new Date().toISOString(),
      visible: state.visible,
      locked: state.locked,
      bounds: { ...state.bounds },
      avatarZoom: state.avatarZoom,
      isAlwaysOnTop: Boolean(window && window.isAlwaysOnTop()),
      resizable: Boolean(window && window.isResizable()),
      globalShortcut: Object.fromEntries(
        Object.entries(SHORTCUTS).map(([action, accelerator]) => [
          action,
          { accelerator, registered: globalShortcut.isRegistered(accelerator) },
        ]),
      ),
      gestureShortcuts: Object.fromEntries(
        Object.keys(GESTURES).map((action) => [
          action,
          {
            accelerator: SHORTCUTS[action],
            registered: globalShortcut.isRegistered(SHORTCUTS[action]),
          },
        ]),
      ),
      paths: {
        control: windowPathname(controlWindow),
        overlay: windowPathname(overlayWindow),
      },
    };
    const signature = JSON.stringify({ ...status, updatedAt: undefined });
    if (signature === lastRuntimeSignature) return;
    // Replace atomically so readers never observe half a JSON document.
    const temporary = RUNTIME_STATUS + ".tmp";
    fs.writeFileSync(temporary, JSON.stringify(status, null, 2) + "\n", {
      mode: 0o600,
    });
    fs.renameSync(temporary, RUNTIME_STATUS);
    lastRuntimeSignature = signature;
  } catch {
    // No URL, key, capture source name, or renderer data is logged on failure.
    console.error("[pink-desktop] runtime status could not be written.");
  }
}

function publishState() {
  if (publishTimer) {
    clearTimeout(publishTimer);
    publishTimer = null;
  }
  const state = currentState();
  writeRuntimeStatus(state);
  if (overlayReady && alive(overlayWindow)) {
    try {
      saveOverlayConfig({
        bounds: state.bounds,
        locked: state.locked,
        avatarZoom,
      });
    } catch {}
  }
  if (subscribedControlFrame && alive(controlWindow)) {
    const event = {
      sender: controlWindow.webContents,
      senderFrame: subscribedControlFrame,
    };
    if (trustedControl(event)) {
      try {
        subscribedControlFrame.send(STATE, state);
      } catch {
        subscribedControlFrame = null;
      }
    } else {
      subscribedControlFrame = null;
    }
  }
  // Trusted overlay receives visual state and narrowly scoped editor commands.
  if (
    alive(overlayWindow) &&
    trustedDocument(overlayWindow.webContents.getURL(), "overlay")
  ) {
    try {
      overlayWindow.webContents.mainFrame.send(STATE, state);
    } catch {
      /* Window is closing. */
    }
  }
}

function clampBounds(candidate) {
  const area = screen.getDisplayMatching(candidate).workArea;
  const width = Math.max(
    Math.min(MIN_WIDTH, area.width),
    Math.min(candidate.width, area.width),
  );
  const height = Math.max(
    Math.min(MIN_HEIGHT, area.height),
    Math.min(candidate.height, area.height),
  );
  return {
    x: Math.max(area.x, Math.min(candidate.x, area.x + area.width - width)),
    y: Math.max(area.y, Math.min(candidate.y, area.y + area.height - height)),
    width,
    height,
  };
}

function defaultBounds() {
  const area = screen.getPrimaryDisplay().workArea;
  const width = Math.min(360, area.width);
  const height = Math.min(620, area.height);
  return {
    x: Math.max(area.x, area.x + area.width - width - 20),
    y: Math.max(area.y, area.y + area.height - height - 20),
    width,
    height,
  };
}

function sameBounds(a, b) {
  return ["x", "y", "width", "height"].every((key) => a[key] === b[key]);
}

function setOverlayBounds(bounds, immediate = true) {
  if (!alive(overlayWindow)) throw new Error("Overlay is unavailable.");
  const next = clampBounds(bounds);
  if (sameBounds(next, overlayWindow.getBounds())) {
    if (immediate && publishTimer) publishState();
    return;
  }
  correctingBounds = true;
  try {
    overlayWindow.setBounds(next, false);
    lastBounds = overlayWindow.getBounds();
  } finally {
    correctingBounds = false;
  }
  if (immediate) publishState();
  else if (!publishTimer) publishTimer = setTimeout(publishState, 100);
}

function reconcileBounds() {
  if (!alive(overlayWindow) || correctingBounds) return;
  if (desktopTransform) {
    lastBounds = overlayWindow.getBounds();
    return;
  }
  const bounds = overlayWindow.getBounds();
  const next = clampBounds(bounds);
  if (!sameBounds(bounds, next)) setOverlayBounds(next);
  else {
    lastBounds = bounds;
    publishState();
  }
}

function setLocked(value) {
  endTransform();
  if (!alive(overlayWindow)) throw new Error("Overlay is unavailable.");
  // Always apply the native flags, including the initial locked state.
  overlayWindow.setIgnoreMouseEvents(value, { forward: true });
  overlayWindow.setResizable(!value);
  overlayWindow.setMovable(!value);
  overlayWindow.setFocusable(!value);
  locked = value;
  publishState();
}

function setVisible(value) {
  if (!value) endTransform();
  if (!alive(overlayWindow)) throw new Error("Overlay is unavailable.");
  desiredVisible = value;
  if (value && overlayReady) overlayWindow.showInactive();
  if (!value) overlayWindow.hide();
  publishState();
}

function endTransform() {
  if (transformTimer) clearInterval(transformTimer);
  transformTimer = null;
  const had = Boolean(desktopTransform);
  desktopTransform = null;
  if (had && alive(overlayWindow)) publishState();
}
function updateTransform(point = screen.getCursorScreenPoint()) {
  const t = desktopTransform;
  if (!t || locked || !alive(overlayWindow)) return;
  if (Date.now() - t.started > 30000) {
    endTransform();
    return;
  }
  const next = transformBounds(
    t.bounds,
    t.mode,
    point.x - t.cursor.x,
    point.y - t.cursor.y,
    t.mode === "move"
      ? screen.getDisplayMatching({
          ...t.bounds,
          x: t.bounds.x + point.x - t.cursor.x,
          y: t.bounds.y + point.y - t.cursor.y,
        }).workArea
      : t.area,
  );
  setOverlayBounds(next, false);
}
function beginTransform(payload) {
  const { mode, id } = payload ?? {};
  if (typeof id !== "string" || !/^[a-z0-9-]{1,80}$/i.test(id))
    throw new Error("Invalid gesture");
  if (locked || !alive(overlayWindow))
    throw new Error("Unlock the desktop avatar first");
  if (!EDGES.has(mode)) throw new Error("Invalid transform handle");
  endTransform();
  const bounds = overlayWindow.getBounds();
  desktopTransform = {
    mode,
    id,
    bounds,
    cursor: screen.getCursorScreenPoint(),
    area: screen.getDisplayMatching(bounds).workArea,
    started: Date.now(),
  };
  transformTimer = setInterval(() => updateTransform(), 16);
}
function setAvatarZoom(value) {
  if (locked) throw new Error("Unlock the desktop avatar first");
  avatarZoom = zoomValue(value);
  publishState();
}
function nudgeOverlay(payload) {
  if (
    locked ||
    !payload ||
    typeof payload !== "object" ||
    Array.isArray(payload)
  )
    throw new Error("Invalid editor nudge");
  const b = overlayWindow.getBounds();
  for (const [k, v] of Object.entries(payload)) {
    if (
      !["x", "y", "width", "height"].includes(k) ||
      !Number.isSafeInteger(v) ||
      Math.abs(v) > 100
    )
      throw new Error("Invalid editor nudge");
    b[k] += v;
  }
  setOverlayBounds(b);
}
function editorMenu() {
  return Menu.buildFromTemplate([
    {
      label: locked
        ? "解锁：拖动 / 缩放 / 编辑边框"
        : "锁定位置与边框（鼠标穿透）",
      click: () => {
        setLocked(!locked);
        setVisible(true);
      },
    },
    { label: "显示桌面人物", click: () => setVisible(true) },
    {
      label: "人物缩放 +",
      enabled: !locked,
      click: () => setAvatarZoom(avatarZoom * 1.1),
    },
    {
      label: "人物缩放 −",
      enabled: !locked,
      click: () => setAvatarZoom(avatarZoom / 1.1),
    },
    {
      label: "人物缩放恢复 100%",
      enabled: !locked,
      click: () => setAvatarZoom(1),
    },
    { type: "separator" },
    {
      label: "打开控制台",
      click: () => {
        if (alive(controlWindow)) {
          controlWindow.show();
          controlWindow.focus();
        }
      },
    },
    { label: "退出 Pink Stage", click: () => app.quit() },
  ]);
}
function createTray() {
  if (tray || NATIVE_ACCEPTANCE) return;
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, "tray.png")));
  tray.setToolTip("VTuber Core · Ctrl+Alt+L 解锁 / 锁定");
  tray.on("right-click", () => tray.popUpContextMenu(editorMenu()));
  tray.on("click", () => {
    setVisible(true);
    setLocked(!locked);
  });
}

function validateBounds(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const entries = Object.entries(value);
  if (!entries.length || entries.length > 4) return null;
  for (const [key, number] of entries) {
    if (
      !["x", "y", "width", "height"].includes(key) ||
      !Number.isSafeInteger(number) ||
      Math.abs(number) > 1000000 ||
      (["width", "height"].includes(key) && number < 1)
    )
      return null;
  }
  return Object.fromEntries(entries);
}

function failure(code, message) {
  return { ok: false, error: { code, message } };
}

async function modelPackageOperation(action, payload) {
  const requestHeaders = {
    "X-Pink-Key": new URL(urls.control).searchParams.get("key"),
    Origin: origin,
  };
  const python =
    process.env.PINK_STAGE_PYTHON ??
    "python";
  const helper = path.resolve(__dirname, "../model-package.py"),
    tempRoot = path.join(USER_DATA, "transfers");
  fs.mkdirSync(tempRoot, { recursive: true });
  if (action === "importModel") {
    if (payload !== undefined)
      return failure("INVALID_ARGUMENT", "导入路径必须由文件选择器选取");
    const choice = await dialog.showOpenDialog(controlWindow, {
      title: "导入 Live2D 可播放模型",
      properties: ["openFile"],
      filters: [{ name: "Live2D模型ZIP或入口", extensions: ["zip", "json"] }],
    });
    if (choice.canceled || choice.filePaths.length !== 1)
      return { ok: true, canceled: true };
    const selected = choice.filePaths[0];
    let archive = selected,
      temporary = null;
    try {
      if (selected.toLowerCase().endsWith(".model3.json")) {
        temporary = path.join(
          tempRoot,
          require("node:crypto").randomBytes(12).toString("hex") + ".zip",
        );
        await runModelHelper(
          python,
          [helper, "pack-local", "--source", selected, "--output", temporary],
          { windowsHide: true, timeout: 120000, maxBuffer: 2 * 1024 * 1024 },
        );
        archive = temporary;
      } else if (!selected.toLowerCase().endsWith(".zip"))
        return failure("INVALID_MODEL", "请选择.model3.json或完整模型ZIP");
      const size = fs.statSync(archive).size;
      if (size < 1 || size > 128 * 1024 * 1024)
        return failure("MODEL_TOO_LARGE", "模型ZIP须为1字节至128MiB");
      const catalog = await fetch(origin + "/api/models", {
        headers: requestHeaders,
        signal: AbortSignal.timeout(10000),
      }).then((response) => response.json());
      const target = new URL("/api/models/import", origin);
      target.searchParams.set("revision", String(catalog.revision));
      const response = await fetch(target, {
        method: "POST",
        headers: { ...requestHeaders, "Content-Type": "application/zip" },
        body: fs.readFileSync(archive),
        signal: AbortSignal.timeout(150000),
      });
      const value = await response.json();
      if (!response.ok)
        return failure(
          "MODEL_IMPORT_FAILED",
          String(value.error ?? "角色导入失败").slice(0, 300),
        );
      return {
        ok: true,
        catalog: value.catalog,
        model: value.model,
        duplicate: value.duplicate,
      };
    } catch {
      return failure(
        "MODEL_IMPORT_FAILED",
        "角色导入失败，请检查模型入口及引用资源是否完整，并查看控制台提示",
      );
    } finally {
      if (temporary)
        try {
          fs.unlinkSync(temporary);
        } catch {}
    }
  }
  if (
    !payload ||
    typeof payload !== "object" ||
    !/^(pink-sakura|[a-f0-9]{24})$/.test(payload.id)
  )
    return failure("INVALID_MODEL", "请选择角色");
  const choice = await dialog.showSaveDialog(controlWindow, {
    title: "导出 Live2D 可播放模型包",
    defaultPath:
      String(payload.name ?? "Live2D")
        .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_")
        .slice(0, 60) + "-runtime.zip",
    filters: [{ name: "模型ZIP", extensions: ["zip"] }],
  });
  if (choice.canceled || !choice.filePath) return { ok: true, canceled: true };
  let temporary = null;
  try {
    const response = await fetch(
      origin + "/api/models/export?id=" + encodeURIComponent(payload.id),
      { headers: requestHeaders, signal: AbortSignal.timeout(150000) },
    );
    if (!response.ok) {
      const value = await response.json();
      return failure(
        "MODEL_EXPORT_FAILED",
        String(value.error ?? "角色导出失败").slice(0, 300),
      );
    }
    if (Number(response.headers.get("content-length")) > 128 * 1024 * 1024)
      throw new Error("Oversize export");
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > 128 * 1024 * 1024) throw new Error("Oversize export");
    temporary =
      choice.filePath +
      "." +
      require("node:crypto").randomBytes(8).toString("hex") +
      ".tmp";
    fs.writeFileSync(temporary, bytes, { flag: "wx" });
    fs.renameSync(temporary, choice.filePath);
    temporary = null;
    return { ok: true, saved: true, bytes: bytes.length };
  } catch {
    return failure("MODEL_EXPORT_FAILED", "导出失败，文件未完成保存，请重试");
  } finally {
    if (temporary)
      try {
        fs.unlinkSync(temporary);
      } catch {}
  }
}

function registerIpc() {
  ipcMain.handle(COMMAND, async (event, action, payload) => {
    if (trustedOverlay(event)) {
      const noArgs = ["getOverlayState", "lock", "showMenu"];
      const argActions = [
        "beginTransform",
        "endTransform",
        "setAvatarZoom",
        "nudge",
      ];
      if (
        typeof action !== "string" ||
        (!noArgs.includes(action) && !argActions.includes(action))
      )
        return failure("FORBIDDEN", "Overlay editor command not allowed.");
      if (noArgs.includes(action) && payload !== undefined)
        return failure(
          "INVALID_ARGUMENT",
          "This editor command takes no arguments.",
        );
      try {
        switch (action) {
          case "lock":
            setLocked(true);
            break;
          case "beginTransform":
            beginTransform(payload);
            break;
          case "endTransform":
            if (desktopTransform?.id === payload?.id) {
              updateTransform();
              endTransform();
            }
            break;
          case "setAvatarZoom":
            setAvatarZoom(payload);
            break;
          case "nudge":
            nudgeOverlay(payload);
            break;
          case "showMenu":
            endTransform();
            editorMenu().popup({ window: overlayWindow });
            break;
        }
        return { ok: true, state: currentState() };
      } catch {
        return failure(
          "EDITOR_ERROR",
          "Unlock first or check the desktop transform.",
        );
      }
    }
    if (!trustedControl(event))
      return failure(
        "FORBIDDEN",
        "Only the trusted top-level control window may use desktop controls.",
      );
    if (typeof action !== "string")
      return failure("INVALID_COMMAND", "Unknown desktop command.");
    if (["importModel", "exportModel"].includes(action))
      return modelPackageOperation(action, payload);
    if (
      !["setBounds", "setAvatarZoom", "applyProfile", "windowControl"].includes(
        action,
      ) &&
      payload !== undefined
    )
      return failure("INVALID_ARGUMENT", "This command takes no arguments.");
    try {
      switch (action) {
        case "windowControl": {
          if (typeof payload !== "string" || !WINDOW_ACTIONS.includes(payload))
            return failure(
              "INVALID_ARGUMENT",
              "Unknown window control action.",
            );
          if (payload === "minimize") controlWindow.minimize();
          else if (payload === "toggle-maximize") {
            if (controlWindow.isMaximized()) controlWindow.unmaximize();
            else controlWindow.maximize();
          } else if (payload === "close") {
            // Use the normal control-window close/quit lifecycle after acknowledging.
            setTimeout(() => {
              if (alive(controlWindow)) controlWindow.close();
            }, 50);
          }
          return { ok: true, window: currentWindowState() };
        }
        case "getOverlayState":
          break;
        case "setAvatarZoom":
          setAvatarZoom(payload);
          break;
        case "applyProfile": {
          if (
            !payload ||
            typeof payload !== "object" ||
            Array.isArray(payload) ||
            Object.keys(payload).some(
              (key) => !["bounds", "avatarZoom", "locked"].includes(key),
            ) ||
            typeof payload.locked !== "boolean"
          )
            return failure("INVALID_PROFILE", "无效桌面配置");
          const bounds = validateBounds(payload.bounds);
          if (!bounds || Object.keys(bounds).length !== 4)
            return failure("INVALID_PROFILE", "桌面配置缺少坐标和边框大小");
          const zoom = zoomValue(payload.avatarZoom),
            before = currentState();
          endTransform();
          try {
            setLocked(false);
            avatarZoom = zoom;
            setOverlayBounds(bounds);
            setLocked(payload.locked);
          } catch {
            avatarZoom = before.avatarZoom;
            setOverlayBounds(before.bounds);
            setLocked(before.locked);
            return failure("PROFILE_FAILED", "应用失败，已恢复原桌面设置");
          }
          break;
        }
        case "show":
          setVisible(true);
          break;
        case "hide":
          setVisible(false);
          break;
        case "lock":
          setLocked(true);
          break;
        case "unlock":
          setLocked(false);
          break;
        case "setBounds": {
          if (locked)
            return failure("LOCKED", "请先解锁桌面人物，再调整边框大小。");
          const bounds = validateBounds(payload);
          if (!bounds)
            return failure(
              "INVALID_BOUNDS",
              "Bounds must contain only integer x, y, width or height; dimensions must be positive.",
            );
          setOverlayBounds({ ...overlayWindow.getBounds(), ...bounds });
          break;
        }
        case "reset":
          avatarZoom = 1;
          setOverlayBounds(defaultBounds());
          setLocked(true);
          setVisible(true);
          break;
        case "quit":
          // Give invoke a chance to deliver its acknowledgment before teardown.
          setTimeout(() => app.quit(), 50);
          break;
        default:
          return failure("INVALID_COMMAND", "Unknown desktop command.");
      }
      return { ok: true, state: currentState() };
    } catch (error) {
      console.error("[pink-desktop] command failed:", action, error.message);
      return failure(
        "DESKTOP_ERROR",
        "The desktop operation could not be completed.",
      );
    }
  });
  ipcMain.on(SUBSCRIBE, (event) => {
    if (!trustedControl(event)) return;
    subscribedControlFrame = event.senderFrame;
    publishState();
  });
  ipcMain.on(UNSUBSCRIBE, (event) => {
    if (trustedControl(event) && subscribedControlFrame === event.senderFrame)
      subscribedControlFrame = null;
  });
}

function navigationUrl(event, details) {
  if (typeof details === "string") return details;
  if (details && typeof details.url === "string") return details.url;
  return typeof event.url === "string" ? event.url : "";
}

function protectNavigation(window, role) {
  const contents = window.webContents;
  contents.setWindowOpenHandler(() => ({ action: "deny" }));
  for (const name of ["will-navigate", "will-redirect"]) {
    contents.on(name, (event, details) => {
      if (!trustedDocument(navigationUrl(event, details), role))
        event.preventDefault();
    });
  }
  contents.on("will-frame-navigate", (event, details) => {
    const mainFrame =
      details && typeof details.isMainFrame === "boolean"
        ? details.isMainFrame
        : event.isMainFrame;
    const target = navigationUrl(event, details);
    const previewAllowed =
      mainFrame === false &&
      role === "control" &&
      (target === "about:blank" ||
        (trustedDocument(target, "overlay") &&
          new URL(target).searchParams.get("preview") === "1"));
    if (
      !previewAllowed &&
      (mainFrame !== true || !trustedDocument(target, role))
    )
      event.preventDefault();
  });
  contents.on("will-attach-webview", (event) => event.preventDefault());
}

function matchingOrigin(value) {
  try {
    return new URL(value).origin === origin;
  } catch {
    return false;
  }
}

function trustedCameraRequester(contents, details) {
  try {
    return Boolean(
      alive(controlWindow) &&
        contents === controlWindow.webContents &&
        details &&
        trustedDocument(details.requestingUrl, "control") &&
        trustedDocument(contents.getURL(), "control") &&
        trustedDocument(contents.mainFrame.url, "control") &&
        (!details.embeddingOrigin || matchingOrigin(details.embeddingOrigin)),
    );
  } catch {
    return false;
  }
}

function trustedDisplayMediaRequest(request) {
  try {
    return Boolean(
      request &&
        request.userGesture === true &&
        request.videoRequested === true &&
        request.audioRequested === false &&
        matchingOrigin(request.securityOrigin) &&
        alive(controlWindow) &&
        trustedControl({
          sender: controlWindow.webContents,
          senderFrame: request.frame,
        }),
    );
  } catch {
    return false;
  }
}

function captureDiagnostic(value) {
  try {
    fs.writeFileSync(
      path.join(USER_DATA, "capture-status.json"),
      JSON.stringify({ at: new Date().toISOString(), ...value }, null, 2),
    );
  } catch {}
}
function handlePhoneRearCapture(request, callback) {
  captureDiagnostic({
    phase: "requested",
    trusted: trustedDisplayMediaRequest(request),
    userGesture: request.userGesture,
    videoRequested: request.videoRequested,
    audioRequested: request.audioRequested,
    frameMain: request.frame === controlWindow?.webContents.mainFrame,
  });
  let completed = false;
  const finish = (selection) => {
    if (completed) return;
    completed = true;
    try {
      callback(selection);
    } catch {
      /* The requesting frame may have closed. */
    }
  };
  if (!trustedDisplayMediaRequest(request)) {
    finish({});
    return;
  }
  const frame = request.frame;
  const documentUrl = frame.url;
  const contents = controlWindow.webContents;
  let documentChanged = false;
  const onNavigation = (_event, _url, _inPlace, isMainFrame) => {
    if (isMainFrame) documentChanged = true;
  };
  contents.on("did-start-navigation", onNavigation);
  desktopCapturer
    .getSources({
      types: ["window"],
      thumbnailSize: { width: 0, height: 0 },
      fetchWindowIcons: false,
    })
    .then((sources) => {
      // Recheck authority after enumeration; never grant to a replacement document.
      if (
        documentChanged ||
        !trustedDisplayMediaRequest(request) ||
        request.frame !== frame ||
        frame.url !== documentUrl
      ) {
        finish({});
        return;
      }
      const matches = sources.filter(
        (source) =>
          source.name === PHONE_REAR_WINDOW &&
          typeof source.id === "string" &&
          /^window:[^:]+:[^:]+$/.test(source.id),
      );
      // Ambiguous duplicate titles are refused rather than choosing another window.
      const source = matches.length === 1 ? matches[0] : null;
      captureDiagnostic({
        phase: source ? "selected" : "no-match",
        matches: matches.length,
        sources: sources.length,
        trusted: trustedDisplayMediaRequest(request),
      });
      finish(source ? { video: source } : {});
    })
    .catch(() => {
      finish({});
    })
    .finally(() => {
      if (!contents.isDestroyed())
        contents.removeListener("did-start-navigation", onNavigation);
    });
}

function configurePermissions(desktopSession) {
  // Electron reports getUserMedia as "media". Unknown or audio requests fail closed.
  desktopSession.setPermissionCheckHandler(
    (contents, permission, requestingOrigin, details) => {
      if (permission === "display-capture")
        captureDiagnostic({
          phase: "permission-check",
          originMatches: matchingOrigin(requestingOrigin),
          trustedCamera: trustedCameraRequester(contents, details),
          detailKeys: Object.keys(details ?? {}),
          isMainFrame: details?.isMainFrame,
        });
      // This is only the requesting-document gate. The display handler selects the
      // sole allowed source and independently requires a user gesture and no audio.
      if (permission === "display-capture") {
        return (
          matchingOrigin(requestingOrigin) &&
          trustedCameraRequester(contents, details) &&
          details.isMainFrame === true
        );
      }
      return (
        permission === "media" &&
        matchingOrigin(requestingOrigin) &&
        trustedCameraRequester(contents, details) &&
        details.mediaType === "video"
      );
    },
  );
  desktopSession.setPermissionRequestHandler(
    (contents, permission, callback, details) => {
      if (permission === "display-capture") {
        callback(
          Boolean(
            trustedCameraRequester(contents, details) &&
              details.isMainFrame === true,
          ),
        );
        return;
      }
      const types = details && details.mediaTypes;
      callback(
        Boolean(
          permission === "media" &&
            trustedCameraRequester(contents, details) &&
            details.isMainFrame === true &&
            Array.isArray(types) &&
            types.length > 0 &&
            types.every((type) => type === "video"),
        ),
      );
    },
  );
  desktopSession.setDevicePermissionHandler(() => false);
  desktopSession.setDisplayMediaRequestHandler(handlePhoneRearCapture, {
    useSystemPicker: false,
  });
  desktopSession.on("will-download", (event) => event.preventDefault());
}

function preferences(desktopSession, role) {
  return {
    preload: PRELOAD,
    session: desktopSession,
    additionalArguments: [
      "--pink-stage-window=" + role,
      "--pink-stage-origin=" + origin,
    ],
    contextIsolation: true,
    nodeIntegration: false,
    nodeIntegrationInWorker: false,
    nodeIntegrationInSubFrames: false,
    sandbox: true,
    webSecurity: true,
    allowRunningInsecureContent: false,
    webviewTag: false,
    navigateOnDragDrop: false,
    backgroundThrottling: false, // Keep face inference alive while the game has focus.
  };
}

const OVERLAY_DRAG_CSS = `
  :root[data-pink-desktop-locked="false"] [data-desktop-drag] {
    -webkit-app-region: no-drag !important; app-region: no-drag !important;
    user-select: none; cursor: move;
  }
  :root[data-pink-desktop-locked="true"] [data-desktop-drag] {
    -webkit-app-region: no-drag !important; app-region: no-drag !important;
  }
  button, a, input, select, textarea, [role="button"], [contenteditable], [data-desktop-no-drag] {
    -webkit-app-region: no-drag !important; app-region: no-drag !important;
  }
`;

function createWindows(desktopSession) {
  let stored = {};
  try {
    const file = path.join(USER_DATA, "overlay-config.json");
    if (fs.statSync(file).size < 4096)
      stored = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {}
  if (!stored || typeof stored !== "object" || Array.isArray(stored))
    stored = {};
  const savedBounds = validateBounds(stored.bounds);
  lastBounds =
    savedBounds && Object.keys(savedBounds).length === 4
      ? clampBounds(savedBounds)
      : defaultBounds();
  const initialLocked =
    typeof stored.locked === "boolean" ? stored.locked : true;
  try {
    avatarZoom = zoomValue(stored.avatarZoom ?? 1);
  } catch {
    avatarZoom = 1;
  }
  const workArea = screen.getPrimaryDisplay().workArea;
  const width = Math.min(1280, Math.max(1, workArea.width - 32));
  const height = Math.min(860, Math.max(1, workArea.height - 32));
  controlWindow = new BrowserWindow({
    title: "VTuber Core Studio",
    icon: APP_ICON,
    width,
    height,
    minWidth: Math.min(900, width),
    minHeight: Math.min(640, height),
    frame: false,
    transparent: true,
    backgroundColor: "#00000000",
    roundedCorners: true,
    autoHideMenuBar: true,
    resizable: true,
    show: false,
    webPreferences: preferences(desktopSession, "control"),
  });
  overlayWindow = new BrowserWindow({
    title: "VTuber Core Overlay",
    icon: APP_ICON,
    ...lastBounds,
    show: false,
    transparent: true,
    backgroundColor: "#00000000",
    frame: false,
    hasShadow: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    resizable: false,
    movable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    webPreferences: preferences(desktopSession, "overlay"),
  });
  controlWindow.setMenu(null);
  overlayWindow.setMenu(null);
  for (const window of [controlWindow, overlayWindow])
    window.on("page-title-updated", event => event.preventDefault());
  overlayWindow.setAlwaysOnTop(true, "floating");
  protectNavigation(controlWindow, "control");
  protectNavigation(overlayWindow, "overlay");
  setLocked(initialLocked);

  controlWindow.once("ready-to-show", () => {
    if (alive(controlWindow)) controlWindow.show();
  });
  for (const name of ["maximize", "unmaximize", "minimize", "restore"])
    controlWindow.on(name, publishWindowState);
  controlWindow.webContents.on("did-finish-load", publishWindowState);
  controlWindow.on("closed", () => {
    controlWindow = null;
    subscribedControlFrame = null;
    publishState();
    app.quit();
  });
  controlWindow.webContents.on(
    "did-start-navigation",
    (_event, _url, _inPlace, mainFrame) => {
      if (mainFrame) subscribedControlFrame = null;
    },
  );
  controlWindow.webContents.on("render-process-gone", () => {
    subscribedControlFrame = null;
  });
  overlayWindow.on("close", (event) => {
    if (!quitting) {
      event.preventDefault();
      setVisible(false);
    }
  });
  overlayWindow.on("blur", endTransform);
  overlayWindow.webContents.on(
    "did-start-navigation",
    (_e, _u, _p, mainFrame) => {
      if (mainFrame) endTransform();
    },
  );
  overlayWindow.webContents.on("render-process-gone", endTransform);
  overlayWindow.on("closed", () => {
    endTransform();
    overlayWindow = null;
    overlayReady = false;
    publishState();
  });
  overlayWindow.once("ready-to-show", () => {
    overlayReady = true;
    if (desiredVisible) setVisible(true);
  });
  overlayWindow.webContents.on("did-finish-load", () => {
    if (!alive(overlayWindow)) return;
    overlayWindow.webContents
      .insertCSS(OVERLAY_DRAG_CSS, { cssOrigin: "user" })
      .catch((error) =>
        console.error("[pink-desktop] drag style failed:", error.message),
      );
    publishState();
  });
  for (const name of ["move", "resize"])
    overlayWindow.on(name, reconcileBounds);
  for (const name of ["show", "hide"]) overlayWindow.on(name, publishState);
  for (const name of ["will-move", "will-resize"]) {
    overlayWindow.on(name, (event, bounds) => {
      if (locked) {
        event.preventDefault();
        return;
      }
      const next = clampBounds(bounds);
      if (!sameBounds(bounds, next)) {
        event.preventDefault();
        setOverlayBounds(next);
      }
    });
  }
  for (const name of [
    "display-added",
    "display-removed",
    "display-metrics-changed",
  ])
    screen.on(name, reconcileBounds);
  return Promise.all([
    controlWindow.loadURL(urls.control),
    overlayWindow.loadURL(urls.overlay),
  ]);
}

async function sendGestureCommand(action) {
  if (!Object.prototype.hasOwnProperty.call(GESTURES, action)) return;
  try {
    const key = new URL(urls.control).searchParams.get("key");
    const response = await fetch(origin + "/api/command", {
      method: "POST",
      redirect: "error",
      credentials: "omit",
      headers: {
        "Content-Type": "application/json",
        "X-Pink-Key": key,
        Origin: origin,
      },
      body: JSON.stringify({ type: "motion", name: GESTURES[action] }),
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) throw new Error("Gesture command refused.");
    if (response.body) await response.body.cancel();
  } catch {
    // Never print fetch errors: they may contain request information.
    console.warn("[pink-desktop] hand gesture command could not be delivered.");
  }
}

async function runRawPreviewCheck() {
  if (process.env.PINK_STAGE_PREVIEW_CHECK !== "1") return;
  const result = await controlWindow.webContents.executeJavaScript(
    `(async()=>{const toggle=document.querySelector('#show-camera');document.querySelector('#camera-select').value='phone:rear';if(!toggle.checked)toggle.click();document.querySelector('.raw-input-section').scrollIntoView({block:'center'});return new Promise(resolve=>{const start=performance.now();const t=setInterval(()=>{const s=window.pinkRawPreviewStatus?.();if((s?.preview?.visible&&s.preview.drawn>=5&&s.preview.pixelStats?.max>20)||performance.now()-start>60000||s?.diagnostics?.phase==='error'){clearInterval(t);resolve(s??{error:'no renderer diagnostic'});}},300);});})()`,
    true,
  );
  fs.writeFileSync(
    path.join(USER_DATA, "raw-preview-check.json"),
    JSON.stringify(
      {
        checkedAt: new Date().toISOString(),
        actualDesktopControl: true,
        cameraImagesSaved: false,
        result,
      },
      null,
      2,
    ),
  );
  console.log(
    "[pink-preview-check]",
    JSON.stringify({
      active: result.cameraActive,
      mode: result.inputMode,
      visible: result.preview?.visible,
      drawn: result.preview?.drawn,
      pixels: result.preview?.pixelStats,
      status: result.status,
    }),
  );
}

async function runDesktopEditorCheck() {
  if (process.env.PINK_STAGE_EDITOR_CHECK !== "1") return;
  const before = currentState();
  const checks = [];
  const record = (name, pass, data = {}) => {
    checks.push({ name, pass, ...data });
    if (!pass) throw new Error("Desktop editor check: " + name);
  };
  try {
    setVisible(true);
    setLocked(false);
    const bridge = await overlayWindow.webContents.executeJavaScript(
      `(async()=>{const state=await window.pinkOverlay.getState();const panel=document.querySelector('#desktop-editor');return {state:state.ok,editable:document.documentElement.dataset.editable,panelHidden:panel.hidden,handles:document.querySelectorAll('[data-resize]').length,lockLabel:document.querySelector('#desktop-lock-here').textContent};})()`,
    );
    record(
      "actual overlay editor bridge and eight handles",
      bridge.state &&
        bridge.editable === "true" &&
        !bridge.panelHidden &&
        bridge.handles === 8,
      bridge,
    );
    const zoom = await overlayWindow.webContents.executeJavaScript(
      "window.pinkOverlay.setZoom(1.2)",
    );
    record(
      "overlay IPC changes independent avatar zoom",
      zoom.ok && avatarZoom === 1.2,
    );
    const startBounds = overlayWindow.getBounds();
    await overlayWindow.webContents.executeJavaScript(
      "window.pinkOverlay.nudge({x:-20,y:-10})",
    );
    const nudged = overlayWindow.getBounds();
    record(
      "overlay IPC moves actual native window",
      nudged.x !== startBounds.x || nudged.y !== startBounds.y,
      { before: startBounds, after: nudged },
    );
    const begin = await overlayWindow.webContents.executeJavaScript(
      'window.pinkOverlay.beginTransform("se","desktop-check-se")',
    );
    const t = desktopTransform;
    clearInterval(transformTimer);
    transformTimer = null;
    updateTransform({ x: t.cursor.x - 30, y: t.cursor.y - 40 });
    endTransform();
    const resized = overlayWindow.getBounds();
    record(
      "actual native resize uses opposite corner anchor",
      begin.ok &&
        resized.x === nudged.x &&
        resized.y === nudged.y &&
        resized.width === nudged.width - 30 &&
        resized.height === nudged.height - 40,
      { before: nudged, after: resized },
    );
    await overlayWindow.webContents.executeJavaScript(
      'document.querySelector("#desktop-lock-here").click()',
    );
    const denied = await overlayWindow.webContents.executeJavaScript(
      "window.pinkOverlay.setZoom(2)",
    );
    record(
      "on-avatar lock blocks later zoom commands",
      locked && !denied.ok && avatarZoom === 1.2,
    );
    const data = JSON.parse(
      fs.readFileSync(path.join(USER_DATA, "overlay-config.json"), "utf8"),
    );
    record(
      "window geometry lock and avatar scale persisted together",
      data.locked === true &&
        data.avatarZoom === 1.2 &&
        sameBounds(data.bounds, resized),
    );
  } catch (error) {
    checks.push({
      name: "check error",
      pass: false,
      error: String(error.message),
    });
  } finally {
    endTransform();
    setLocked(false);
    avatarZoom = before.avatarZoom;
    setOverlayBounds(before.bounds);
    setLocked(before.locked);
    setVisible(before.visible);
    const bounds = overlayWindow.getBounds();
    const saved = {
      checkedAt: new Date().toISOString(),
      actualElectronWindows: true,
      cameraStarted: false,
      checks,
      passed: checks.filter((x) => x.pass).length,
      failed: checks.filter((x) => !x.pass).length,
      handoff: currentState(),
    };
    fs.writeFileSync(
      path.join(USER_DATA, "desktop-editor-check.json"),
      JSON.stringify(saved, null, 2),
    );
    console.log(
      "[pink-editor-check]",
      JSON.stringify({
        passed: saved.passed,
        failed: saved.failed,
        editing: !locked,
        bounds,
      }),
    );
  }
}

async function runReliabilityCheck() {
  if (process.env.PINK_STAGE_RELIABILITY_CHECK !== "1") return;
  const checks = [];
  const key = new URL(urls.control).searchParams.get("key");
  const readState = async () => {
    const response = await fetch(origin + "/api/state", {
      headers: { "X-Pink-Key": key },
      signal: AbortSignal.timeout(3000),
    });
    return response.json();
  };
  async function until(predicate, timeout = 30000) {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const state = await readState();
      if (predicate(state)) return state;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error("Reliability condition timed out");
  }
  try {
    await until(
      (state) =>
        state.stageReports.desktop?.phase === "ready" &&
        state.stageReports.preview?.phase === "ready",
    );
    const config = path.join(USER_DATA, "overlay-config.json"),
      beforeStat = fs.statSync(config).mtimeMs,
      beforeState = currentState();
    for (let i = 0; i < 60; i++) {
      setOverlayBounds(overlayWindow.getBounds());
      publishState();
    }
    checks.push({
      name: "unchanged native state does not rewrite config or revision",
      pass:
        fs.statSync(config).mtimeMs === beforeStat &&
        currentState().revision === beforeState.revision,
      publications: 60,
    });
    await controlWindow.webContents.executeJavaScript(
      'document.querySelector("#simulate").click()',
      true,
    );
    const simulated = await until(
      (state) => state.tracking.status === "simulated",
    );
    checks.push({
      name: "actual controller simulation opens owner session and sends parameters",
      pass: Object.values(simulated.tracking.params).some(
        (value) => Math.abs(value) > 0.1,
      ),
      params: simulated.tracking.params,
    });
    await new Promise((resolve) => setTimeout(resolve, 400));
    await controlWindow.webContents.executeJavaScript(
      'document.querySelector("#simulate").click()',
      true,
    );
    await until((state) => state.tracking.status === "stopped", 5000);
    const phone = await fetch(origin + "/api/phone/status", {
      headers: { "X-Pink-Key": key },
    }).then((response) => response.json());
    checks.push({
      name: "simulation stop revokes input without opening phone camera",
      pass: !phone.running,
    });
  } catch (error) {
    checks.push({
      name: "runtime check",
      pass: false,
      error: String(error.message),
    });
  }
  const report = {
    checkedAt: new Date().toISOString(),
    actualElectron: true,
    cameraOpened: false,
    checks,
    passed: checks.filter((row) => row.pass).length,
    failed: checks.filter((row) => !row.pass).length,
    settings: currentState(),
  };
  fs.writeFileSync(
    path.join(USER_DATA, "reliability-check.json"),
    JSON.stringify(report, null, 2),
  );
  console.log(
    "[pink-reliability-check]",
    JSON.stringify({
      passed: report.passed,
      failed: report.failed,
      bounds: report.settings.bounds,
      avatarZoom: report.settings.avatarZoom,
      locked: report.settings.locked,
    }),
  );
}

async function runStudioCheck() {
  if (process.env.PINK_STAGE_STUDIO_CHECK !== "1") return;
  const result = await controlWindow.webContents.executeJavaScript(
    "(async()=>{\n const $=selector=>document.querySelector(selector),key=new URLSearchParams(location.search).get('key'),checks=[];let profileId=null;\n const get=path=>fetch('/api/'+path,{headers:{'X-Pink-Key':key}}).then(response=>response.json());\n const post=async(path,value)=>{const response=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Pink-Key':key},body:JSON.stringify(value)});const body=await response.json();if(!response.ok)throw new Error(body.error??'API failed');return body;};\n const until=async(check,ms=30000)=>{const began=performance.now();while(performance.now()-began<ms){const value=await check();if(value)return value;await new Promise(resolve=>setTimeout(resolve,80));}throw new Error('Studio condition timed out');};\n const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),record=(name,pass,extra={})=>{checks.push({name,pass,...extra});if(!pass)throw new Error(name);};\n const before=await get('state'),desktop=await window.pinkDesktop.getOverlayState(),originalConfirm=window.confirm;const profileName='验收临时-'+Date.now();\n window.confirm=message=>typeof message==='string'&&message.includes(profileName);\n try{\n  await until(async()=>{const state=await get('state');return state.stageReports.preview?.phase==='ready'&&state.stageReports.desktop?.phase==='ready';},90000);\n  record('actual desktop exposes saved tuning profile and diagnostics controls',Boolean($('#tuning-headGain')&&$('#profile-save')&&$('#perf-compute')));\n  $('#tuning-headGain').value='1.25';$('#tuning-targetFps').value='20';$('#tuning-mouthDeadzone').value='0.035';$('#tuning-save').click();\n  await until(async()=>{const state=await get('state');return state.captureTuning.headGain===1.25&&!$('#tuning-save').disabled;});\n  record('saving tuning through actual controls updates server and leaves desktop unchanged',same((await get('state')).layout,before.layout)&&same((await window.pinkDesktop.getOverlayState()).state.bounds,desktop.state.bounds));\n  $('#profile-name').value=profileName;$('#profile-save').click();\n  const saved=await until(async()=>{const catalog=await get('profiles');return catalog.profiles.find(profile=>profile.name===profileName);});profileId=saved.id;\n  await until(()=>!$('#profile-save').disabled&&$('#profile-select').value===profileId);\n  record('actual save captures current independent desktop and tuning settings',saved.tuning.headGain===1.25&&saved.desktop?.avatarZoom===desktop.state.avatarZoom&&same(saved.desktop.bounds,desktop.state.bounds));\n  await post('tuning',{tuning:{...before.captureTuning,headGain:.75}});$('#profile-tuning').click();\n  await until(async()=>{const state=await get('state');return state.captureTuning.headGain===1.25&&!$('#profile-tuning').disabled;});\n  record('apply tuning scope leaves stage and desktop unchanged',same((await get('state')).layout,before.layout)&&same((await window.pinkDesktop.getOverlayState()).state.bounds,desktop.state.bounds));\n  const changed={...saved.desktop,bounds:{...saved.desktop.bounds,x:saved.desktop.bounds.x-15},avatarZoom:Math.min(2.9,saved.desktop.avatarZoom+.1)};\n  const response=await window.pinkDesktop.applyProfile(changed);if(!response.ok)throw new Error(response.error.message);$('#profile-desktop').click();\n  await until(async()=>{const now=await window.pinkDesktop.getOverlayState();return same(now.state.bounds,desktop.state.bounds)&&now.state.avatarZoom===desktop.state.avatarZoom&&!$('#profile-desktop').disabled;});\n  record('desktop profile restores actual window without touching stage',same((await get('state')).layout,before.layout));\n  await post('layout',{locked:false});await post('layout',{x:25,y:90,scale:1.1});$('#profile-stage').click();\n  await until(async()=>same((await get('state')).layout,before.layout)&&!$('#profile-stage').disabled);\n  record('stage apply restores OBS layout without changing desktop',same((await window.pinkDesktop.getOverlayState()).state.bounds,desktop.state.bounds));\n  const phone=await get('phone/status');record('all scope operations keep camera closed',!phone.running&&(await get('state')).tracking.status==='stopped');\n  record('idle performance counters are visible numeric values',/0 fps/.test($('#perf-input-fps').textContent)&&/0 fps/.test($('#perf-inference-fps').textContent));\n }catch(error){checks.push({name:'studio check error',pass:false,error:String(error.message)});}\n finally{\n  window.confirm=originalConfirm;await post('tuning',{tuning:before.captureTuning}).catch(()=>{});\n  await post('layout',{locked:false}).catch(()=>{});await post('layout',{...before.layout,locked:false}).catch(()=>{});await post('layout',{locked:before.layout.locked}).catch(()=>{});\n  if(desktop.ok)await window.pinkDesktop.applyProfile({bounds:desktop.state.bounds,avatarZoom:desktop.state.avatarZoom,locked:desktop.state.locked}).catch(()=>{});\n  if(profileId){const catalog=await get('profiles');await post('profiles/delete',{id:profileId,expectedRevision:catalog.revision}).catch(()=>{});}\n  $('#profile-name').value='';$('#profile-refresh').click();$('#tuning-details').open=true;$('#tuning-title').scrollIntoView({block:'start'});\n }\n const after=await get('state'),finalDesktop=await window.pinkDesktop.getOverlayState();return{checkedAt:new Date().toISOString(),actualElectronControls:true,cameraOpened:false,checks,passed:checks.filter(check=>check.pass).length,failed:checks.filter(check=>!check.pass).length,restored:{layout:same(after.layout,before.layout),tuning:same(after.captureTuning,before.captureTuning),desktop:same(finalDesktop.state.bounds,desktop.state.bounds)&&finalDesktop.state.avatarZoom===desktop.state.avatarZoom&&finalDesktop.state.locked===desktop.state.locked},profileRemoved:profileId?!(await get('profiles')).profiles.some(profile=>profile.id===profileId):true};\n})()",
    true,
  );
  fs.writeFileSync(
    path.join(USER_DATA, "studio-check.json"),
    JSON.stringify(result, null, 2),
  );
  console.log(
    "[pink-studio-check]",
    JSON.stringify({
      passed: result.passed,
      failed: result.failed,
      restored: result.restored,
      profileRemoved: result.profileRemoved,
    }),
  );
}

async function runModelLibraryCheck() {
  if (process.env.PINK_STAGE_MODELS_CHECK !== "1") return;
  const folder = path.join(USER_DATA, "role-check-" + Date.now());
  fs.mkdirSync(folder, { recursive: true });
  const firstZip = path.join(folder, "builtin-runtime.zip"),
    secondZip = path.join(folder, "imported-runtime.zip");
  for (const file of [firstZip, secondZip])
    if (fs.existsSync(file))
      throw new Error("Role acceptance output already exists");
  const key = new URL(urls.control).searchParams.get("key"),
    headers = {
      "X-Pink-Key": key,
      Origin: origin,
      "Content-Type": "application/json",
    },
    checks = [];
  let importedId = null;
  const get = (resource) =>
    fetch(origin + "/api/" + resource, {
      headers,
      signal: AbortSignal.timeout(5000),
    }).then((response) => response.json());
  const request = async (resource, value) => {
    const response = await fetch(origin + "/api/" + resource, {
      method: "POST",
      headers,
      body: JSON.stringify(value),
      signal: AbortSignal.timeout(150000),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? "Model operation failed");
    return result;
  };
  const wait = async (read) => {
    const start = Date.now();
    while (Date.now() - start < 150000) {
      const result = await read();
      if (result) return result;
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    throw new Error("Role check timed out");
  };
  const record = (name, pass, facts = {}) => {
    checks.push({ name, pass, ...facts });
    if (!pass) throw new Error(name);
  };
  const before = { desktop: currentState(), state: await get("state") },
    open = dialog.showOpenDialog,
    save = dialog.showSaveDialog;
  let saveIndex = 0;
  dialog.showOpenDialog = async () => ({
    canceled: false,
    filePaths: [
      path.resolve(
        __dirname,
        "../../../models/PinkSakura/examples/pink-sakura/runtime/PinkSakura.model3.json",
      ),
    ],
  });
  dialog.showSaveDialog = async () => ({
    canceled: false,
    filePath: saveIndex++ === 0 ? firstZip : secondZip,
  });
  try {
    await controlWindow.webContents.executeJavaScript(
      'if(!document.querySelector("#preview-toggle").checked)document.querySelector("#preview-toggle").click()',
      true,
    );
    await wait(async () => {
      const state = await get("state");
      return (
        state.stageReports.desktop?.phase === "ready" &&
        state.stageReports.preview?.phase === "ready"
      );
    });
    const exposed = await controlWindow.webContents.executeJavaScript(
      '({import:typeof window.pinkDesktop.importModel,export:typeof window.pinkDesktop.exportModel,zip:!!document.querySelector("#models-file")})',
    );
    record(
      "actual desktop offers import ZIP, native model entry and export controls",
      exposed.import === "function" &&
        exposed.export === "function" &&
        exposed.zip,
    );
    await controlWindow.webContents.executeJavaScript(
      'document.querySelector("#models-select").value="pink-sakura";document.querySelector("#models-export").click()',
      true,
    );
    await wait(
      async () =>
        fs.existsSync(firstZip) &&
        (
          await controlWindow.webContents.executeJavaScript(
            'document.querySelector("#models-feedback").textContent',
          )
        ).includes("已导出"),
    );
    record(
      "native save flow exports builtin runtime model package",
      fs.statSync(firstZip).size > 10000,
      { bytes: fs.statSync(firstZip).size },
    );
    await controlWindow.webContents.executeJavaScript(
      'document.querySelector("#models-native").click()',
      true,
    );
    const model = await wait(async () => {
      const catalog = await get("models");
      return catalog.models.find((row) => !row.builtin);
    });
    importedId = model.id;
    record(
      "native .model3.json pick imports isolated copy without activation",
      (await get("models")).activeId === "pink-sakura",
      {
        id: model.id,
        files: model.fileCount,
        mocVersion: model.mocVersion,
        expressions: model.expressions.length,
        motions: model.motions.reduce((n, item) => n + item.count, 0),
      },
    );
    await wait(async () =>
      controlWindow.webContents.executeJavaScript(
        '!document.querySelector("#models-activate").disabled',
      ),
    );
    await controlWindow.webContents.executeJavaScript(
      'window.__oldModelConfirm=window.confirm;window.confirm=message=>typeof message==="string"&&message.startsWith("切换到");document.querySelector("#models-select").value=' +
        JSON.stringify(importedId) +
        ';document.querySelector("#models-activate").click()',
      true,
    );
    const playing = await wait(async () => {
      const state = await get("state");
      return state.model.id === importedId &&
        state.stageReports.desktop?.modelId === importedId &&
        state.stageReports.desktop?.phase === "ready" &&
        state.stageReports.preview?.modelId === importedId &&
        state.stageReports.preview?.phase === "ready"
        ? state
        : null;
    });
    record(
      "imported role actually loads in desktop and preview with native model parameters",
      playing.stageReports.desktop.parameters === 41,
      {
        desktop: playing.stageReports.desktop,
        preview: playing.stageReports.preview,
      },
    );
    await controlWindow.webContents.executeJavaScript(
      'document.querySelector("#models-select").value=' +
        JSON.stringify(importedId) +
        ';document.querySelector("#models-export").click()',
      true,
    );
    await wait(
      async () =>
        fs.existsSync(secondZip) &&
        (
          await controlWindow.webContents.executeJavaScript(
            'document.querySelector("#models-feedback").textContent',
          )
        ).includes("已导出"),
    );
    const helper = path.resolve(__dirname, "../model-package.py"),
      python =
        process.env.PINK_STAGE_PYTHON ??
        "python";
    const manifests = [];
    for (const [index, zip] of [firstZip, secondZip].entries()) {
      const output = path.join(folder, "verify-" + index);
      const result = await runModelHelper(
        python,
        [helper, "unpack", "--source", zip, "--output", output],
        { windowsHide: true, timeout: 120000, maxBuffer: 2 * 1024 * 1024 },
      );
      manifests.push(JSON.parse(result.stdout));
    }
    const signature = (manifest) =>
      JSON.stringify(
        manifest.files
          .map((file) => [file.path, file.bytes, file.sha256])
          .sort((a, b) => a[0].localeCompare(b[0])),
      );
    record(
      "export-import-export preserves every runtime resource and licence hash",
      signature(manifests[0]) === signature(manifests[1]),
      {
        files: manifests[0].files.length,
        bytes: manifests[0].bytes,
        licenseFiles: manifests[0].files
          .filter((file) => /license|attribution/i.test(file.path))
          .map((file) => file.path),
      },
    );
    const zipImport = await fetch(
      origin + "/api/models/import?revision=" + (await get("models")).revision,
      {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/zip" },
        body: fs.readFileSync(secondZip),
        signal: AbortSignal.timeout(150000),
      },
    );
    const value = await zipImport.json();
    if (!zipImport.ok) throw new Error(value.error);
    record(
      "ZIP upload route also accepts the exported package",
      Boolean(value.model?.id),
    );
    if (value.model.id !== importedId)
      await request("models/delete", {
        id: value.model.id,
        expectedRevision: value.catalog.revision,
      });
  } catch (error) {
    checks.push({
      name: "actual model package check",
      pass: false,
      error: String(error.message),
    });
  } finally {
    dialog.showOpenDialog = open;
    dialog.showSaveDialog = save;
    try {
      await controlWindow.webContents.executeJavaScript(
        "if(window.__oldModelConfirm){window.confirm=window.__oldModelConfirm;delete window.__oldModelConfirm;}",
      );
    } catch {}
    try {
      await request("models/activate", { id: before.state.model.id });
      await wait(async () => {
        const state = await get("state");
        return (
          state.stageReports.desktop?.modelId === before.state.model.id &&
          state.stageReports.desktop?.phase === "ready"
        );
      });
      if (importedId)
        await request("models/delete", {
          id: importedId,
          expectedRevision: (await get("models")).revision,
        });
    } catch (error) {
      checks.push({
        name: "cleanup",
        pass: false,
        error: String(error.message),
      });
    }
    const state = await get("state"),
      phone = await get("phone/status");
    const result = {
      at: new Date().toISOString(),
      actualDesktop: true,
      nativeDialogSelection:
        "Automated to task-controlled builtin model and new output paths; normal picker and save handlers exercised",
      cameraStarted: false,
      checks,
      passed: checks.filter((row) => row.pass).length,
      failed: checks.filter((row) => !row.pass).length,
      restored: {
        model: state.model.id === before.state.model.id,
        desktopBounds: sameBounds(
          overlayWindow.getBounds(),
          before.desktop.bounds,
        ),
        avatarZoom: avatarZoom === before.desktop.avatarZoom,
        lock: locked === before.desktop.locked,
        camera: !phone.running && state.tracking.status === "stopped",
      },
      outputs: [
        path.relative(path.resolve(__dirname, ".."), firstZip),
        path.relative(path.resolve(__dirname, ".."), secondZip),
      ],
    };
    fs.writeFileSync(
      path.join(USER_DATA, "model-library-check.json"),
      JSON.stringify(result, null, 2),
    );
    console.log(
      "[pink-models-check]",
      JSON.stringify({
        passed: result.passed,
        failed: result.failed,
        restored: result.restored,
      }),
    );
  }
}

async function runResourceCheck() {
  if (process.env.PINK_STAGE_RESOURCE_CHECK !== "1") return;
  const key = new URL(urls.control).searchParams.get("key"),
    headers = {
      "X-Pink-Key": key,
      Origin: origin,
      "Content-Type": "application/json",
    },
    checks = [],
    before = currentState();
  let owner = "resource-check-" + Date.now(),
    sequence = 0;
  const get = () =>
    fetch(origin + "/api/state", {
      headers,
      signal: AbortSignal.timeout(5000),
    }).then((response) => response.json());
  const post = async (path, body) => {
    const response = await fetch(origin + "/api/" + path, {
      method: "POST",
      headers,
      body: JSON.stringify({ ...body, owner }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok)
      throw new Error("Resource check request " + response.status);
    return response.json();
  };
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const until = async (read) => {
    const began = Date.now();
    while (Date.now() - began < 120000) {
      const value = await read();
      if (value) return value;
      await pause(120);
    }
    throw new Error("Resource check wait timeout");
  };
  const diag = () =>
    overlayWindow.webContents.executeJavaScript(
      "window.pinkStageDiagnostics?.()",
    );
  const record = (name, pass, info = {}) => {
    checks.push({ name, pass, ...info });
    if (!pass) throw new Error(name);
  };
  try {
    await until(async () => {
      const state = await get();
      return state.stageReports.desktop?.phase === "ready";
    });
    const preview = await controlWindow.webContents.executeJavaScript(
      '({loaded:Boolean(document.querySelector("#preview").getAttribute("src")),checked:document.querySelector("#preview-toggle").checked})',
    );
    record(
      "normal controller does not load a duplicate model by default",
      !preview.loaded && !preview.checked,
      preview,
    );
    const loaded = await diag();
    const textureBytes = loaded.resources.textures.reduce(
      (sum, row) => sum + (row.width * row.height * 4 * 4) / 3,
      0,
    );
    record(
      "actual desktop textures respect the MiB budget",
      loaded.resources.textureBudgetMiB === 24 &&
        textureBytes <= 24 * 1024 * 1024 + 1024,
      {
        policy: loaded.resources,
        texturesRGBAWithMipsMiB:
          Math.round((textureBytes / 1048576) * 100) / 100,
      },
    );
    setLocked(true);
    setVisible(true);
    await until(async () => {
      const state = await diag();
      return state?.resources?.targetFps === 10;
    });
    await pause(1500);
    const start = await diag(),
      at = Date.now();
    await pause(2500);
    const finish = await diag();
    const fps =
      ((finish.resources.renderCount - start.resources.renderCount) * 1000) /
      (Date.now() - at);
    record(
      "idle renderer actually runs near the configured 10fps limit",
      fps > 4 && fps <= 13,
      { measuredFps: Math.round(fps * 10) / 10 },
    );
    setVisible(false);
    await pause(350);
    const hiddenA = await diag();
    await pause(1300);
    const hiddenB = await diag();
    record(
      "hidden native avatar stops all model evaluation and draw ticks",
      hiddenB.resources.renderCount === hiddenA.resources.renderCount &&
        hiddenB.resources.updateCount === hiddenA.resources.updateCount,
      {
        drawTicks:
          hiddenB.resources.renderCount - hiddenA.resources.renderCount,
        updateTicks:
          hiddenB.resources.updateCount - hiddenA.resources.updateCount,
      },
    );
    setVisible(true);
    await post("input/start", {});
    const a = await diag(),
      began = Date.now();
    while (Date.now() - began < 2000) {
      const t = (Date.now() - began) / 1000;
      await post("tracking", {
        status: "simulated",
        sequence: ++sequence,
        params: { ParamAngleX: 15 * Math.sin(t * 2), ParamMouthOpenY: 0.4 },
      });
      await pause(40);
    }
    const b = await diag();
    record(
      "active synthetic input preserves model motion under render cap",
      Math.abs(b.params.ParamMouthOpenY - 0.4) < 0.02 &&
        b.resources.renderCount > a.resources.renderCount,
      {
        activeDrawTicks: b.resources.renderCount - a.resources.renderCount,
        seconds: (Date.now() - began) / 1000,
        params: b.params,
      },
    );
    await post("command", { type: "camera-stop" });
    await post("command", { type: "expression", name: "WinkLeft" });
    await until(async () => {
      const state = await diag();
      return (
        state?.appliedExpression === "WinkLeft" &&
        state.params.ParamEyeLOpen < 0.03
      );
    });
    record("expressions still reach actual model at low frame rate", true);
    await post("command", { type: "expression", name: "" });
    await post("command", { type: "motion", name: "Wave" });
    await until(async () => {
      const state = await diag();
      return state?.gestureActive && state.params.ParamArmRLift > 0.1;
    });
    record("hand gesture animation still advances at capped rate", true);
    await post("command", { type: "motion", name: "HandDown" });
    await until(async () => {
      const state = await diag();
      return (
        state &&
        !state.transitioning &&
        Math.abs(state.params.ParamArmRLift) < 0.01
      );
    });
    record(
      "safe hand lowering retains original timing and neutral result",
      true,
    );
    await post("resources", { mode: "balanced" });
    await until(async () => {
      try {
        const state = await diag();
        return (
          state?.resources?.mode === "balanced" &&
          state.resources.textureBudgetMiB === 64
        );
      } catch {
        return false;
      }
    });
    record(
      "resource quality control reloads actual model at balanced budget",
      true,
    );
    await post("resources", { mode: "low" });
    await until(async () => {
      try {
        const state = await diag();
        return (
          state?.resources?.mode === "low" &&
          state.resources.textureBudgetMiB === 24
        );
      } catch {
        return false;
      }
    });
    record(
      "returning to low resource quality restores bounded texture policy",
      true,
    );
    await controlWindow.webContents.executeJavaScript(
      'document.querySelector("#preview-toggle").click()',
      true,
    );
    await until(async () => {
      const state = await get();
      return state.stageReports.preview?.phase === "ready";
    });
    record(
      "on-demand controller preview still loads when explicitly requested",
      true,
    );
    await controlWindow.webContents.executeJavaScript(
      'document.querySelector("#preview-toggle").click()',
      true,
    );
    await pause(500);
    const released = await controlWindow.webContents.executeJavaScript(
      '({src:document.querySelector("#preview").getAttribute("src"),checked:document.querySelector("#preview-toggle").checked})',
    );
    record(
      "closing controller preview removes its frame document",
      !released.src && !released.checked,
    );
  } catch (error) {
    checks.push({
      name: "actual resource check error",
      pass: false,
      error: String(error.message),
    });
  } finally {
    await post("command", { type: "camera-stop" }).catch(() => {});
    setLocked(before.locked);
    setVisible(true);
    const report = {
      at: new Date().toISOString(),
      scope: "Actual desktop renderer, no camera opened",
      cameraOpened: false,
      checks,
      passed: checks.filter((row) => row.pass).length,
      failed: checks.filter((row) => !row.pass).length,
      restored: currentState(),
    };
    fs.writeFileSync(
      path.join(USER_DATA, "resource-check.json"),
      JSON.stringify(report, null, 2),
    );
    console.log(
      "[pink-resource-check]",
      JSON.stringify({
        passed: report.passed,
        failed: report.failed,
        restored: report.restored.bounds,
      }),
    );
  }
}

async function runNativeAcceptance() {
  if (!NATIVE_ACCEPTANCE) return;
  if (!["write", "restore"].includes(NATIVE_ACCEPTANCE))
    throw new Error("Unknown native acceptance mode");
  if (!overlayReady)
    await new Promise((resolve) =>
      overlayWindow.once("ready-to-show", resolve),
    );
  const file = path.join(USER_DATA, "native-acceptance.json");
  const before = JSON.parse(readOptional(file, 65536) ?? "{}");
  const report = { ...before, cameraRequested: false };
  if (NATIVE_ACCEPTANCE === "write") {
    setLocked(false);
    setOverlayBounds({ x: 210, y: 110, width: 320, height: 500 });
    setLocked(true);
    setVisible(true);
    report.written = {
      bounds: overlayWindow.getBounds(),
      locked,
      resizable: overlayWindow.isResizable(),
      topmost: overlayWindow.isAlwaysOnTop(),
      shortcuts: Object.fromEntries(
        Object.entries(shortcuts).map(([id, item]) => [id, item.registered]),
      ),
    };
  } else {
    report.restored = {
      bounds: overlayWindow.getBounds(),
      locked,
      resizable: overlayWindow.isResizable(),
      topmost: overlayWindow.isAlwaysOnTop(),
    };
    const expected = report.written;
    if (
      !expected ||
      !sameBounds(expected.bounds, report.restored.bounds) ||
      expected.locked !== report.restored.locked
    )
      throw new Error("Native bounds/lock did not restore");
    report.persisted = true;
  }
  report.mode = NATIVE_ACCEPTANCE;
  report.at = new Date().toISOString();
  fs.writeFileSync(file, JSON.stringify(report, null, 2));
  setTimeout(() => app.quit(), 100);
}

function registerShortcuts() {
  const actions = {
    lock: () => setLocked(!locked),
    show: () => setVisible(true),
    quit: () => app.quit(),
  };
  for (const [action, accelerator] of Object.entries(SHORTCUTS)) {
    try {
      shortcuts[action].registered = globalShortcut.register(
        accelerator,
        () => {
          try {
            if (Object.prototype.hasOwnProperty.call(GESTURES, action))
              void sendGestureCommand(action);
            else actions[action]();
          } catch {
            console.error("[pink-desktop] shortcut failed.");
          }
        },
      );
    } catch {
      shortcuts[action].registered = false;
    }
    if (!shortcuts[action].registered)
      console.warn("[pink-desktop] shortcut unavailable:", accelerator);
  }
  publishState();
}

app.on("before-quit", () => {
  quitting = true;
});
app.on("will-quit", () => {
  endTransform();
  tray?.destroy();
  tray = null;
  globalShortcut.unregisterAll();
  publishState();
});
app.on("window-all-closed", () => app.quit());

startupTrace("before-single-instance-lock");
if (origin && (process[Symbol.for("vtuber-core.portable.single-instance-lock")] || app.requestSingleInstanceLock())) {
  startupTrace("single-instance-ready");
  if (process.argv.includes("--pink-stage-quit")) {
    app.exit(0);
  } else {
    app.on("second-instance", (_event, argv) => {
      if (argv.includes("--pink-stage-quit")) {
        app.quit();
        return;
      }
      if (alive(controlWindow)) {
        if (controlWindow.isMinimized()) controlWindow.restore();
        controlWindow.show();
        controlWindow.focus();
      }
    });
    app
      .whenReady()
      .then(async () => {
        startupTrace("electron-ready");
        const desktopSession = session.fromPartition(
          "persist:pink-stage-desktop",
        );
        configurePermissions(desktopSession);
        registerIpc();
        startupTrace("before-windows");
        const loading = createWindows(desktopSession);
        startupTrace("windows-created");
        registerShortcuts();
        createTray();
        startupTrace("waiting-page-load");
        await loading;
        startupTrace("pages-loaded");
        await runNativeAcceptance();
        await runRawPreviewCheck();
        await runDesktopEditorCheck();
        await runReliabilityCheck();
        await runStudioCheck();
        await runModelLibraryCheck();
        await runResourceCheck();
      })
      .catch(() => {
        // Electron load errors may include the complete capability-bearing URL.
        console.error(
          "[pink-desktop] startup failed; check the local service.",
        );
        dialog.showErrorBox(
          "Pink Stage Desktop",
          "Cannot load the local Pink Stage service at " +
            origin +
            ". Start the local server first, then open the desktop app again.",
        );
        app.quit();
      });
  }
} else {
  app.exit(0);
}
