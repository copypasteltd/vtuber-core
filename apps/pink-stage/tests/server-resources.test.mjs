import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const cfg = JSON.parse(
    await readFile(process.env.PINK_STAGE_TEST_SERVER_RECORD || new URL("../state/server.json", import.meta.url), "utf8"),
  ),
  base = cfg.url,
  key = new URL(cfg.control).searchParams.get("key");
const headers = {
  "X-Pink-Key": key,
  "Content-Type": "application/json",
  Origin: base,
};
test("resource policy rejects invalid unauthenticated settings without touching current mode", async () => {
  assert.equal(
    (
      await fetch(base + "/api/resources", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: base },
        body: '{"mode":"low"}',
      })
    ).status,
    403,
  );
  const before = await fetch(base + "/api/state", { headers }).then((r) =>
    r.json(),
  );
  const bad = await fetch(base + "/api/resources", {
    method: "POST",
    headers,
    body: '{"mode":"invalid"}',
  });
  assert.equal(bad.status, 400);
  const after = await fetch(base + "/api/state", { headers }).then((r) =>
    r.json(),
  );
  assert.equal(after.resourceMode, before.resourceMode);
  assert.ok(["low", "balanced", "quality"].includes(after.resourceMode));
});
