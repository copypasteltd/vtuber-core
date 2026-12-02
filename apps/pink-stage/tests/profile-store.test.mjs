import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createProfileStore } from "../profile-store.mjs";
import { initialState } from "../state.mjs";
import { DEFAULT_TUNING } from "../web/capture-tuning.mjs";
import { profileSnapshot, profileName } from "../profile-schema.mjs";
const scene = () => ({
  layout: initialState().layout,
  tuning: { ...DEFAULT_TUNING },
  desktop: {
    bounds: { x: 20, y: 30, width: 360, height: 560 },
    avatarZoom: 0.621,
    locked: true,
  },
});
async function fixture(fn) {
  const path = await mkdtemp(join(tmpdir(), "pink-profiles-"));
  try {
    await fn(await createProfileStore(path), path);
  } finally {
    await rm(path, { recursive: true, force: true });
  }
}
test("profile catalog saves only safe independent scene settings and survives reopen", async () =>
  fixture(async (store, path) => {
    const saved = await store.save({
      name: "游戏右下",
      expectedRevision: 0,
      ...scene(),
      owner: "not saved",
      secret: "not saved",
    });
    assert.equal(saved.catalog.profiles.length, 1);
    assert.match(saved.profile.id, /^[a-f0-9]{16}$/);
    const disk = await readFile(join(path, "profiles.json"), "utf8");
    assert.equal(disk.includes("not saved"), false);
    const reopened = await createProfileStore(path);
    assert.deepEqual(reopened.get(saved.profile.id), saved.profile);
    const detached = reopened.list();
    detached.profiles[0].desktop.bounds.x = 999;
    assert.equal(reopened.get(saved.profile.id).desktop.bounds.x, 20);
  }));
test("stale profile writers cannot overwrite or delete newer profiles", async () =>
  fixture(async (store) => {
    const snapshot = scene();
    const results = await Promise.allSettled([
      store.save({ name: "a", expectedRevision: 0, ...snapshot }),
      store.save({ name: "b", expectedRevision: 0, ...snapshot }),
    ]);
    assert.equal(results.filter((x) => x.status === "fulfilled").length, 1);
    const saved = store.list().profiles[0];
    await assert.rejects(
      () => store.remove({ id: saved.id, expectedRevision: 0 }),
      /列表已变化/,
    );
    assert.throws(() => store.assertRevision(0));
    assert.equal(store.list().profiles.length, 1);
    await store.remove({ id: saved.id, expectedRevision: 1 });
    assert.equal(store.list().profiles.length, 0);
  }));
test("explicit update preserves identity and creation time but never overwrites same name implicitly", async () =>
  fixture(async (store) => {
    const first = await store.save({
      name: "桌面",
      expectedRevision: 0,
      ...scene(),
    });
    await assert.rejects(
      () => store.save({ name: "桌面", expectedRevision: 1, ...scene() }),
      /同名/,
    );
    const next = await store.save({
      name: "桌面新版",
      replaceId: first.profile.id,
      expectedRevision: 1,
      ...scene(),
      tuning: { ...DEFAULT_TUNING, headGain: 1.5 },
    });
    assert.equal(next.profile.createdAt, first.profile.createdAt);
    assert.equal(next.profile.id, first.profile.id);
    assert.equal(next.profile.tuning.headGain, 1.5);
    assert.equal(next.catalog.profiles.length, 1);
  }));
test("profiles enforce count and input bounds and recover invalid saved catalog safely", async () =>
  fixture(async (store, path) => {
    for (let i = 0; i < 20; i++)
      await store.save({ name: "scene-" + i, expectedRevision: i, ...scene() });
    await assert.rejects(
      () => store.save({ name: "overflow", expectedRevision: 20, ...scene() }),
      /20/,
    );
    for (const name of [
      "",
      null,
      "x".repeat(41),
      "bad" + String.fromCharCode(10) + "name",
    ])
      assert.throws(() => profileName(name));
    assert.equal(profileName("  游戏  "), "游戏");
    assert.throws(() =>
      profileSnapshot({
        ...scene(),
        desktop: { ...scene().desktop, avatarZoom: 99 },
      }),
    );
    assert.throws(() =>
      profileSnapshot({ ...scene(), tuning: { key: "secret" } }),
    );
    await writeFile(join(path, "profiles.json"), "null");
    const recovered = await createProfileStore(path);
    assert.equal(recovered.list().readOnly, true);
    assert.equal(recovered.list().profiles.length, 0);
    await assert.rejects(
      () => recovered.save({ name: "new", expectedRevision: 0, ...scene() }),
      /只读保护/,
    );
    assert.equal(await readFile(join(path, "profiles.json"), "utf8"), "null");
  }));
test("web-only update retains desktop settings already saved in the scene", async () =>
  fixture(async (store) => {
    const first = await store.save({
      name: "桌面基线",
      expectedRevision: 0,
      ...scene(),
    });
    const next = await store.save({
      name: "桌面基线",
      replaceId: first.profile.id,
      expectedRevision: 1,
      layout: scene().layout,
      tuning: { ...DEFAULT_TUNING, headGain: 1.1 },
    });
    assert.deepEqual(next.profile.desktop, first.profile.desktop);
    assert.equal(next.profile.tuning.headGain, 1.1);
  }));
