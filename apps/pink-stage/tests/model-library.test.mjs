import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  rm,
  mkdir,
  writeFile,
  readFile,
  stat,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Readable } from "node:stream";
import { createHash } from "node:crypto";
import {
  createModelLibrary,
  safeModelPath,
  validateModelManifest,
} from "../model-library.mjs";
import { sanitizeCommand } from "../state.mjs";
const bytes = Buffer.from("fixture"),
  sha = createHash("sha256").update(bytes).digest("hex");
const manifest = () => ({
  name: "Demo",
  entry: "Demo.model3.json",
  files: [{ path: "Demo.model3.json", bytes: bytes.length, sha256: sha }],
  bytes: bytes.length,
  mocVersion: 5,
  expressions: ["Smile"],
  motions: [{ group: "Idle", count: 2 }],
  handGestures: false,
  warnings: [],
});
async function fixture(fn) {
  const folder = await mkdtemp(join(tmpdir(), "pink-models-"));
  const helper = async (args) => {
    if (args[0] === "unpack") {
      const output = args[args.indexOf("--output") + 1];
      await mkdir(output);
      await writeFile(join(output, "Demo.model3.json"), bytes);
    }
    if (["export", "pack-local"].includes(args[0]))
      await writeFile(
        args[args.indexOf("--output") + 1],
        Buffer.from("ZIP fixture"),
      );
    return manifest();
  };
  try {
    await fn(
      await createModelLibrary(
        resolve(
          new URL("..", import.meta.url).pathname.replace(
            /^\/([A-Za-z]:)/,
            "$1",
          ),
        ),
        folder,
        { runHelper: helper },
      ),
      folder,
      helper,
    );
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
test("safe paths and catalog metadata reject traversal, collisions and bad capability counts", () => {
  for (const value of [
    "../a",
    "C:/a",
    "https://x/a",
    "a" + String.fromCharCode(92) + "b",
    "a/%2e",
    "/a",
    "a//b",
  ])
    assert.throws(() => safeModelPath(value));
  assert.equal(safeModelPath("角色/texture.png"), "角色/texture.png");
  const m = manifest();
  validateModelManifest(m);
  assert.throws(() =>
    validateModelManifest({ ...m, files: [...m.files, ...m.files] }),
  );
  assert.throws(() =>
    validateModelManifest({ ...m, motions: [{ group: "Idle", count: 300 }] }),
  );
});
test("imported role is separate, persisted and never activated implicitly", async () =>
  fixture(async (lib, root, helper) => {
    assert.equal(lib.active().id, "pink-sakura");
    const result = await lib.importStream(Readable.from(Buffer.from("one")), {
      expectedRevision: 0,
    });
    assert.equal(result.catalog.models.length, 2);
    assert.equal(lib.active().id, "pink-sakura");
    assert.match(result.model.id, /^[a-f0-9]{24}$/);
    const duplicate = await lib.importStream(
      Readable.from(Buffer.from("one")),
      { expectedRevision: 1 },
    );
    assert.equal(duplicate.duplicate, true);
    assert.equal(duplicate.model.id, result.model.id);
    const asset = await lib.asset(result.model.id, "Demo.model3.json");
    assert.equal((await readFile(asset.path)).toString(), "fixture");
    await assert.rejects(() => lib.asset(result.model.id, "../catalog.json"));
    await lib.activate(result.model.id);
    const loaded = await createModelLibrary("D:/app", root, {
      runHelper: helper,
    });
    assert.equal(loaded.active().id, result.model.id);
    await assert.rejects(() => loaded.remove(result.model.id, 1), /先切换/);
    await loaded.activate("pink-sakura");
    const exported = await loaded.export(result.model.id);
    assert.equal((await stat(exported.path)).size, 11);
    await exported.cleanup();
    await assert.rejects(() => stat(exported.path));
    await loaded.remove(result.model.id, 1);
    assert.equal(loaded.list().models.length, 1);
  }));
test("builtin cannot be deleted; invalid catalog is read only, not overwritten", async () =>
  fixture(async (lib, root, helper) => {
    await assert.rejects(() => lib.remove("pink-sakura", 0), /不能删除/);
    await writeFile(join(root, "model-library", "catalog.json"), "null");
    const recovered = await createModelLibrary("D:/app", root, {
      runHelper: helper,
    });
    assert.equal(recovered.list().readOnly, true);
    assert.equal(recovered.active().id, "pink-sakura");
    await assert.rejects(
      () =>
        recovered.importStream(Readable.from("bytes"), { expectedRevision: 0 }),
      /读取失败/,
    );
    assert.equal(
      await readFile(join(root, "model-library", "catalog.json"), "utf8"),
      "null",
    );
  }));
test("commands match selected role rather than Pink-specific labels", () => {
  const caps = {
    expressions: ["Custom"],
    motions: ["Dance"],
    handGestures: false,
  };
  assert.deepEqual(
    sanitizeCommand({ type: "expression", name: "Custom" }, caps),
    { type: "expression", name: "Custom" },
  );
  assert.throws(() =>
    sanitizeCommand({ type: "expression", name: "Smile" }, caps),
  );
  assert.throws(() => sanitizeCommand({ type: "motion", name: "Wave" }, caps));
  assert.deepEqual(
    sanitizeCommand({ type: "motion", name: "Dance", index: 1 }, caps),
    { type: "motion", name: "Dance", index: 1 },
  );
  assert.throws(() =>
    sanitizeCommand({ type: "motion", name: "HandDown", index: -1 }),
  );
});
test("one archive with two explicitly selected entries imports as two roles", async () => {
  const folder = await mkdtemp(join(tmpdir(), "pink-entries-"));
  const helper = async (args) => {
    const selected = args.includes("--entry")
      ? args[args.indexOf("--entry") + 1]
      : "Demo.model3.json";
    if (args[0] === "unpack") {
      const output = args[args.indexOf("--output") + 1];
      await mkdir(output);
      await writeFile(join(output, selected), bytes);
    }
    const value = manifest();
    value.entry = selected;
    value.files = [{ ...value.files[0], path: selected }];
    return value;
  };
  try {
    const library = await createModelLibrary("D:/app", folder, {
      runHelper: helper,
    });
    const a = await library.importStream(
      Readable.from(Buffer.from("same zip bytes")),
      { entry: "A.model3.json", expectedRevision: 0 },
    );
    const b = await library.importStream(
      Readable.from(Buffer.from("same zip bytes")),
      { entry: "B.model3.json", expectedRevision: 1 },
    );
    assert.notEqual(a.model.id, b.model.id);
    assert.equal(library.list().models.length, 3);
    const duplicate = await library.importStream(
      Readable.from(Buffer.from("same zip bytes")),
      { entry: "A.model3.json", expectedRevision: 2 },
    );
    assert.equal(duplicate.duplicate, true);
    assert.equal(duplicate.model.id, a.model.id);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
