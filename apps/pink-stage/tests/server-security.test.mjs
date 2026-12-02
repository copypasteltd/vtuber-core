import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const root = process.env.PINK_STAGE_TEST_SERVER_RECORD || new URL("../state/server.json", import.meta.url);
const config = JSON.parse(await readFile(root, "utf8"));
const base = config.url;
const key = new URL(config.control).searchParams.get("key");
test("health endpoint and media permissions are explicit", async () => {
  const r = await fetch(base + "/health");
  assert.equal(r.status, 200);
  assert.equal((await r.json()).app, "Pink Stage");
  const control = await fetch(config.control);
  assert.equal(
    control.headers.get("permissions-policy"),
    "camera=(self), microphone=(), geolocation=()",
  );
  const stage = await fetch(config.stage);
  assert.equal(
    stage.headers.get("permissions-policy"),
    "camera=(), microphone=(), geolocation=()",
  );
});
test("API does not accept missing key or cross-origin writes", async () => {
  assert.equal((await fetch(base + "/api/state")).status, 403);
  const headers = {
    "Content-Type": "application/json",
    "X-Pink-Key": key,
    Origin: "https://example.test",
  };
  assert.equal(
    (await fetch(base + "/api/layout", { method: "POST", headers, body: "{}" }))
      .status,
    403,
  );
});
test("allowed key can read state but server rejects invalid payload", async () => {
  const headers = {
    "Content-Type": "application/json",
    "X-Pink-Key": key,
    Origin: base,
  };
  const r = await fetch(base + "/api/state", {
    headers: { "X-Pink-Key": key },
  });
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.ok(
    ["stopped", "lost", "tracking", "simulated", "calibrating"].includes(
      body.tracking.status,
    ),
  );
  assert.equal(
    (
      await fetch(base + "/api/command", {
        method: "POST",
        headers,
        body: JSON.stringify({ type: "execute", name: "shell" }),
      })
    ).status,
    400,
  );
});
test("locked layout rejects changes and concurrent saves are serialized", async () => {
  const headers = {
    "Content-Type": "application/json",
    "X-Pink-Key": key,
    Origin: base,
  };
  const get = async () =>
    (
      await fetch(base + "/api/state", { headers: { "X-Pink-Key": key } })
    ).json();
  const before = (await get()).layout;
  const patch = (value) =>
    fetch(base + "/api/layout", {
      method: "POST",
      headers,
      body: JSON.stringify(value),
    });
  try {
    await patch({ locked: true });
    assert.equal((await patch({ x: 42 })).status, 400);
    assert.equal((await get()).layout.x, before.x);
    assert.equal((await patch({ locked: false })).status, 200);
    const responses = await Promise.all([
      patch({ x: 21 }),
      patch({ y: 95 }),
      patch({ scale: 1.1 }),
    ]);
    assert.ok(responses.every((r) => r.status === 200));
    const saved = (await get()).layout;
    assert.equal(saved.x, 21);
    assert.equal(saved.y, 95);
    assert.equal(saved.scale, 1.1);
  } finally {
    await patch({ locked: false });
    await patch({ ...before, locked: false });
    await patch({ locked: before.locked });
  }
});
test("phone frames require capability and stopped source exposes no image", async () => {
  assert.equal((await fetch(base + "/api/phone/frame")).status, 403);
  assert.equal((await fetch(base + "/api/phone/status")).status, 403);
  const status = await (
    await fetch(base + "/api/phone/status", { headers: { "X-Pink-Key": key } })
  ).json();
  assert.equal(status.running, false);
  const image = await fetch(base + "/api/phone/frame", {
    headers: { "X-Pink-Key": key },
  });
  assert.equal(image.status, 503);
  assert.equal(image.headers.get("content-type"), "application/json");
});
test("acceptance harness is unavailable on production server", async () => {
  assert.equal((await fetch(base + "/acceptance")).status, 404);
  assert.equal((await fetch(base + "/acceptance/astronaut.png")).status, 404);
  const r = await fetch(base + "/api/acceptance-report", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Pink-Key": key,
      Origin: base,
    },
    body: JSON.stringify({ tests: [], cameraRequested: false }),
  });
  assert.equal(r.status, 404);
});
test("denies filesystem traversal and unexpected methods", async () => {
  const r = await fetch(
    base + "/model/%2e%2e%2f%2e%2e%2fdevice-properties.json",
  );
  assert.notEqual(r.status, 200);
  assert.equal(
    (await fetch(base + "/web/control.mjs", { method: "PUT" })).status,
    405,
  );
});
