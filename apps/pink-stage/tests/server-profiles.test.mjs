import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const config = JSON.parse(
    await readFile(process.env.PINK_STAGE_TEST_SERVER_RECORD || new URL("../state/server.json", import.meta.url), "utf8"),
  ),
  base = config.url,
  key = new URL(config.control).searchParams.get("key");
const headers = {
  "X-Pink-Key": key,
  "Content-Type": "application/json",
  Origin: base,
};
const get = (path) =>
  fetch(base + "/api/" + path, { headers }).then((response) => response.json());
const post = async (path, value) => {
  const response = await fetch(base + "/api/" + path, {
    method: "POST",
    headers,
    body: JSON.stringify(value),
  });
  return { status: response.status, body: await response.json() };
};
test("profile and tuning endpoints require capability and reject malformed settings", async () => {
  assert.equal((await fetch(base + "/api/profiles")).status, 403);
  assert.equal(
    (await post("tuning", { tuning: { headGain: 99 } })).status,
    400,
  );
  assert.equal(
    (await post("tuning", { tuning: { secret: "no" } })).status,
    400,
  );
  const current = await get("state");
  assert.ok(current.captureTuning);
});
test("saved scene is applied by explicit scope, rejects stale revision and never starts input", async () => {
  const before = await get("state"),
    catalog = await get("profiles");
  let id;
  try {
    const edited = { ...before.captureTuning, headGain: 1.25, targetFps: 20 };
    assert.equal((await post("tuning", { tuning: edited })).status, 200);
    const saved = await post("profiles/save", {
      name: "验收临时-" + Date.now(),
      expectedRevision: catalog.revision,
      desktop: {
        bounds: { x: 50, y: 40, width: 360, height: 560 },
        avatarZoom: 0.621,
        locked: true,
      },
    });
    assert.equal(saved.status, 200);
    id = saved.body.profile.id;
    const rev = saved.body.catalog.revision;
    assert.equal(saved.body.profile.tuning.headGain, 1.25);
    const newer = { ...edited, headGain: 0.75 };
    await post("tuning", { tuning: newer });
    await post("layout", { locked: false });
    await post("layout", { x: 25, y: 90, scale: 1.1 });
    const changed = await get("state");
    assert.equal(
      (
        await post("profiles/apply", {
          id,
          scope: "tuning",
          expectedRevision: rev,
        })
      ).status,
      200,
    );
    const tuned = await get("state");
    assert.equal(tuned.captureTuning.headGain, 1.25);
    assert.deepEqual(tuned.layout, changed.layout);
    await post("tuning", { tuning: newer });
    assert.equal(
      (
        await post("profiles/apply", {
          id,
          scope: "stage",
          expectedRevision: rev,
        })
      ).status,
      200,
    );
    const stage = await get("state");
    assert.deepEqual(stage.layout, before.layout);
    assert.equal(stage.captureTuning.headGain, 0.75);
    assert.equal(
      (
        await post("profiles/apply", {
          id,
          scope: "desktop",
          expectedRevision: rev,
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await post("profiles/apply", {
          id,
          scope: "stage",
          expectedRevision: rev - 1,
        })
      ).status,
      400,
    );
    assert.equal((await get("phone/status")).running, false);
    assert.equal((await get("state")).tracking.status, "stopped");
  } finally {
    await post("tuning", { tuning: before.captureTuning });
    await post("layout", { locked: false });
    await post("layout", { ...before.layout, locked: false });
    await post("layout", { locked: before.layout.locked });
    if (id) {
      const latest = await get("profiles");
      await post("profiles/delete", { id, expectedRevision: latest.revision });
    }
  }
});
