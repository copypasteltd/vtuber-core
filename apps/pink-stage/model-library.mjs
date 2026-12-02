import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  mkdir,
  readFile,
  writeFile,
  rename,
  rm,
  lstat,
  realpath,
  stat,
} from "node:fs/promises";
import { resolve, dirname, sep, join } from "node:path";
import { randomBytes, createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
const run = promisify(execFile),
  MAX_ZIP = 128 * 1024 * 1024;
export const validModelId = (id) =>
  typeof id === "string" && /^(?:pink-sakura|[a-f0-9]{24})$/.test(id);
const clone = (value) => JSON.parse(JSON.stringify(value));
export function safeModelPath(value) {
  if (
    typeof value !== "string" ||
    !value ||
    value.length > 1024 ||
    [...value].some(
      (c) =>
        c.charCodeAt(0) < 32 ||
        c.charCodeAt(0) === 127 ||
        ':%?#<>"|*'.includes(c),
    ) ||
    value.startsWith("/") ||
    value.includes(String.fromCharCode(92))
  )
    throw new Error("Invalid model asset path");
  const parts = value.split("/");
  if (
    parts.length > 32 ||
    parts.some(
      (part) => !part || part === "." || part === ".." || /[. ]$/.test(part),
    )
  )
    throw new Error("Invalid model asset path");
  return value;
}
export function validateModelManifest(manifest) {
  safeModelPath(manifest.entry);
  if (!manifest.entry.toLowerCase().endsWith(".model3.json"))
    throw new Error("Invalid model entry");
  const seen = new Set();
  let total = 0;
  for (const file of manifest.files) {
    safeModelPath(file.path);
    if (
      seen.has(file.path.toLowerCase()) ||
      !Number.isSafeInteger(file.bytes) ||
      file.bytes < 0 ||
      file.bytes > 128 * 1024 * 1024 ||
      typeof file.sha256 !== "string" ||
      !/^[a-f0-9]{64}$/.test(file.sha256)
    )
      throw new Error("Invalid model file manifest");
    seen.add(file.path.toLowerCase());
    total += file.bytes;
  }
  if (
    total !== manifest.bytes ||
    !manifest.files.some((file) => file.path === manifest.entry) ||
    ![1, 2, 3, 4, 5].includes(manifest.mocVersion)
  )
    throw new Error("Invalid model manifest identity");
  const label = (value) =>
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= 80 &&
    !/[\u0000-\u001f\u007f]/u.test(value);
  if (
    manifest.expressions.length > 256 ||
    !manifest.expressions.every(label) ||
    new Set(manifest.expressions).size !== manifest.expressions.length ||
    manifest.motions.length > 256 ||
    !manifest.motions.every(
      (row) =>
        label(row.group) &&
        Number.isSafeInteger(row.count) &&
        row.count >= 0 &&
        row.count <= 256,
    ) ||
    manifest.motions.reduce((n, row) => n + row.count, 0) > 256
  )
    throw new Error("Invalid model capabilities");
  return manifest;
}

export async function createModelLibrary(
  appRoot,
  stateRoot,
  {
    python = process.env.PINK_STAGE_PYTHON ??
      "python",
    runHelper,
  } = {},
) {
  const root = resolve(stateRoot, "model-library"),
    models = resolve(root, "models"),
    incoming = resolve(root, "incoming"),
    catalogPath = resolve(root, "catalog.json"),
    activePath = resolve(root, "active.json");
  await mkdir(models, { recursive: true });
  await mkdir(incoming, { recursive: true });
  let busy = false,
    catalog = { version: 1, revision: 0, models: [] },
    readOnly = "",
    activeId = "pink-sakura";
  const helper =
    runHelper ??
    (async (args) => {
      let response;
      try {
        response = await run(
          python,
          [resolve(appRoot, "model-package.py"), ...args],
          {
            cwd: appRoot,
            windowsHide: true,
            timeout: 120000,
            maxBuffer: 2 * 1024 * 1024,
          },
        );
      } catch (error) {
        let message = "模型包校验失败，请检查入口、资源和文件类型";
        try {
          const result = JSON.parse(String(error.stderr ?? "").trim());
          if (typeof result.error?.message === "string")
            message = result.error.message.slice(0, 350);
        } catch {}
        throw new Error(message);
      }
      return JSON.parse(response.stdout);
    });
  const builtinRoot = resolve(
      appRoot,
      "../../models/PinkSakura/examples/pink-sakura/runtime",
    ),
    builtinEntry = resolve(builtinRoot, "PinkSakura.model3.json");
  const builtinManifest = await helper(["inspect", "--source", builtinEntry]);
  function metadata(id, manifest, extra = {}) {
    if (
      !manifest ||
      typeof manifest.entry !== "string" ||
      !Array.isArray(manifest.files) ||
      !manifest.files.length ||
      manifest.files.length > 512
    )
      throw new Error("Invalid model manifest");
    if (
      !Array.isArray(manifest.expressions) ||
      !Array.isArray(manifest.motions) ||
      !Number.isSafeInteger(manifest.bytes) ||
      manifest.bytes < 1 ||
      manifest.bytes > 256 * 1024 * 1024
    )
      throw new Error("Invalid model manifest bounds");
    validateModelManifest(manifest);
    const name =
      String(manifest.name ?? "Live2D")
        .replace(/[\u0000-\u001f\u007f]/g, "")
        .trim()
        .slice(0, 80) || "Live2D";
    return {
      id,
      name,
      entry: manifest.entry,
      files: manifest.files,
      bytes: manifest.bytes,
      mocVersion: manifest.mocVersion,
      expressions: manifest.expressions,
      motions: manifest.motions,
      handGestures: manifest.handGestures === true,
      warnings: Array.isArray(manifest.warnings)
        ? manifest.warnings.slice(0, 15)
        : [],
      ...extra,
    };
  }
  const builtin = metadata("pink-sakura", builtinManifest, {
    name: "Pink Sakura",
    builtin: true,
    license: "CC BY 4.0 · Ariakage · AI辅助美术已披露",
  });
  try {
    const bytes = await readFile(catalogPath, "utf8");
    if (Buffer.byteLength(bytes) > 2 * 1024 * 1024)
      throw new Error("Model catalog too large");
    const saved = JSON.parse(bytes);
    if (
      saved?.version !== 1 ||
      !Number.isSafeInteger(saved.revision) ||
      !Array.isArray(saved.models) ||
      saved.models.length > 12
    )
      throw new Error("Invalid model catalog");
    const seen = new Set();
    for (const row of saved.models) {
      if (!validModelId(row.id) || row.id === "pink-sakura" || seen.has(row.id))
        throw new Error("Invalid model id");
      seen.add(row.id);
      catalog.models.push(
        metadata(row.id, row, {
          importedAt: row.importedAt,
          packageHash: row.packageHash,
        }),
      );
    }
    catalog.revision = saved.revision;
  } catch (error) {
    if (error.code !== "ENOENT")
      readOnly = "角色库读取失败，已保护原文件，请备份修复后重启";
    catalog = { version: 1, revision: 0, models: [] };
  }
  try {
    const saved = JSON.parse(await readFile(activePath, "utf8"));
    if (
      validModelId(saved.id) &&
      [builtin, ...catalog.models].some((row) => row.id === saved.id)
    )
      activeId = saved.id;
  } catch {}
  function get(id) {
    if (!validModelId(id)) throw new Error("Invalid model id");
    const model =
      id === "pink-sakura"
        ? builtin
        : catalog.models.find((row) => row.id === id);
    if (!model) throw new Error("角色不存在");
    return model;
  }
  function exposed(row) {
    return {
      id: row.id,
      name: row.name,
      bytes: row.bytes,
      fileCount: row.files.length,
      entry: row.entry,
      mocVersion: row.mocVersion,
      expressions: clone(row.expressions),
      motions: clone(row.motions),
      handGestures: row.handGestures,
      builtin: Boolean(row.builtin),
      license: row.license ?? "请遵守模型作者许可，导出不授予再分发权",
      warnings: clone(row.warnings),
      entryURL: row.builtin
        ? "/model/PinkSakura.model3.json"
        : "/characters/" +
          row.id +
          "/" +
          row.entry.split("/").map(encodeURIComponent).join("/"),
    };
  }
  async function task(fn) {
    if (busy) throw new Error("角色库正在处理另一项导入或导出，请稍候");
    busy = true;
    try {
      return await fn();
    } finally {
      busy = false;
    }
  }
  async function persist(next) {
    if (readOnly) throw new Error(readOnly);
    await writeFile(catalogPath + ".tmp", JSON.stringify(next, null, 2));
    await rename(catalogPath + ".tmp", catalogPath);
    catalog = next;
  }
  function mutable(expected) {
    if (readOnly) throw new Error(readOnly);
    if (!Number.isSafeInteger(expected) || expected !== catalog.revision)
      throw new Error("角色列表已变化，请刷新后重试");
  }
  return {
    list() {
      return {
        version: 1,
        revision: catalog.revision,
        activeId,
        busy,
        readOnly: Boolean(readOnly),
        error: readOnly,
        models: [builtin, ...catalog.models].map(exposed),
      };
    },
    active() {
      return exposed(get(activeId));
    },
    get: (id) => exposed(get(id)),
    async activate(id) {
      return task(async () => {
        get(id);
        await writeFile(activePath + ".tmp", JSON.stringify({ id }));
        await rename(activePath + ".tmp", activePath);
        activeId = id;
        return exposed(get(id));
      });
    },
    async asset(id, path) {
      const row = get(id);
      safeModelPath(path);
      if (row.builtin) throw new Error("Use builtin asset route");
      if (!row.files.some((file) => file.path === path))
        throw new Error("Model asset not included in manifest");
      const base = resolve(models, id, "files"),
        target = resolve(base, path);
      if (!target.startsWith(base + sep))
        throw new Error("Invalid model asset");
      const canonical = await realpath(target);
      if (
        !canonical.startsWith((await realpath(base)) + sep) ||
        (await lstat(target)).isSymbolicLink()
      )
        throw new Error("Unsafe model asset");
      const size = (await stat(target)).size;
      if (size > 128 * 1024 * 1024) throw new Error("Model asset too large");
      return { path: canonical };
    },
    async importStream(stream, { name, entry, expectedRevision } = {}) {
      return task(async () => {
        mutable(expectedRevision);
        if (catalog.models.length >= 12) throw new Error("最多导入12个角色");
        if (
          entry !== undefined &&
          (typeof entry !== "string" || entry.length > 500)
        )
          throw new Error("Invalid model entry");
        const token = randomBytes(12).toString("hex"),
          zip = resolve(incoming, token + ".zip"),
          staging = resolve(incoming, token + "-files");
        let size = 0;
        const hash = createHash("sha256");
        let moved = false;
        try {
          await pipeline(
            stream,
            new Transform({
              transform(chunk, encoding, callback) {
                size += chunk.length;
                if (size > MAX_ZIP)
                  return callback(new Error("模型ZIP不能超过128MiB"));
                hash.update(chunk);
                callback(null, chunk);
              },
            }),
            createWriteStream(zip, { flags: "wx" }),
          );
          if (!size) throw new Error("模型ZIP为空");
          const packageHash = hash.digest("hex");
          const manifest = await helper([
            "unpack",
            "--source",
            zip,
            "--output",
            staging,
            ...(entry ? ["--entry", entry] : []),
          ]);
          const duplicate = catalog.models.find(
            (row) =>
              row.packageHash === packageHash && row.entry === manifest.entry,
          );
          if (duplicate)
            return {
              duplicate: true,
              model: exposed(duplicate),
              catalog: this.list(),
            };
          const record = metadata(token, manifest, {
            importedAt: Date.now(),
            packageHash,
            ...(typeof name === "string" && name.trim()
              ? {
                  name: name
                    .trim()
                    .replace(/[\u0000-\u001f\u007f]/g, "")
                    .slice(0, 80),
                }
              : {}),
          });
          const destination = resolve(models, token);
          await mkdir(destination);
          await rename(staging, resolve(destination, "files"));
          moved = true;
          await persist({
            version: 1,
            revision: catalog.revision + 1,
            models: [...catalog.models, record],
          });
          return { model: exposed(record), catalog: this.list() };
        } catch (error) {
          if (moved)
            await rm(resolve(models, token), { recursive: true, force: true });
          throw error;
        } finally {
          await rm(zip, { force: true });
          await rm(staging, { recursive: true, force: true });
        }
      });
    },
    async export(id) {
      return task(async () => {
        const row = get(id),
          target = resolve(incoming, randomBytes(12).toString("hex") + ".zip");
        try {
          await helper(
            row.builtin
              ? ["pack-local", "--source", builtinEntry, "--output", target]
              : [
                  "export",
                  "--source",
                  resolve(models, row.id, "files"),
                  "--entry",
                  row.entry,
                  "--output",
                  target,
                ],
          );
          const info = await stat(target);
          if (info.size > MAX_ZIP) throw new Error("导出包超过128MiB安全限制");
          return {
            path: target,
            bytes: info.size,
            name:
              row.name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").slice(0, 60) +
              "-runtime.zip",
            cleanup: () => rm(target, { force: true }),
          };
        } catch (error) {
          await rm(target, { force: true });
          throw error;
        }
      });
    },
    async remove(id, expectedRevision) {
      return task(async () => {
        mutable(expectedRevision);
        if (id === "pink-sakura") throw new Error("内置Pink Sakura不能删除");
        if (id === activeId)
          throw new Error("请先切换到其它角色，再删除当前角色");
        get(id);
        await persist({
          ...catalog,
          revision: catalog.revision + 1,
          models: catalog.models.filter((row) => row.id !== id),
        });
        await rm(resolve(models, id), { recursive: true, force: true });
        return this.list();
      });
    },
  };
}
