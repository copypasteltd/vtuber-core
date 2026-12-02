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
const post = async (path, value) => {
  const response = await fetch(base + "/api/" + path, {
    method: "POST",
    headers,
    body: JSON.stringify(value),
  });
  return { status: response.status, body: await response.json() };
};
test("model management and export require local capability and valid upload type", async () => {
  assert.equal((await fetch(base + "/api/models")).status, 403);
  assert.equal(
    (await fetch(base + "/api/models/export?id=pink-sakura")).status,
    403,
  );
  const badType = await post("models/import", {});
  assert.equal(badType.status, 403);
  const response = await fetch(base + "/api/models/import?revision=0", {
    method: "POST",
    headers: {
      ...headers,
      "Content-Type": "application/zip",
      Origin: "https://untrusted.test",
    },
    body: new Uint8Array([1, 2]),
  });
  assert.equal(response.status, 403);
  const models = await fetch(base + "/api/models", { headers }).then(
    (response) => response.json(),
  );
  assert.ok(
    models.models.some((row) => row.id === "pink-sakura" && row.builtin),
  );
  assert.equal(
    models.models.some((row) => "files" in row || "path" in row),
    false,
  );
});
test("role switch is blocked by active input session without starting a camera", async () => {
  const owner = "model-switch-guard-" + Date.now();
  try {
    assert.equal((await post("input/start", { owner })).status, 200);
    assert.equal(
      (await post("models/activate", { id: "pink-sakura" })).status,
      409,
    );
  } finally {
    await post("command", { type: "camera-stop", owner });
  }
});
test("builtin model cannot be deleted and stale model report cannot replace current stage", async () => {
  const catalog = await fetch(base + "/api/models", { headers }).then(
    (response) => response.json(),
  );
  const active = catalog.models.find((row) => row.id === catalog.activeId);
  assert.equal(
    (
      await post("models/delete", {
        id: "pink-sakura",
        expectedRevision: catalog.revision,
      })
    ).status,
    400,
  );
  const result = await post("report", {
    client: "preview",
    phase: "ready",
    parameters: 999,
    modelId: "not-the-active-model",
  });
  assert.equal(result.status, 409);
  const current = await fetch(base + "/api/state", { headers }).then(
    (response) => response.json(),
  );
  assert.equal(current.model.id, active.id);
  assert.notEqual(current.stageReports.preview?.parameters, 999);
});
