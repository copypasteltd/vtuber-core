import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFile } from "node:fs/promises";
const config = JSON.parse(
  await readFile(process.env.PINK_STAGE_TEST_SERVER_RECORD || new URL("../state/server.json", import.meta.url), "utf8"),
);
const base = config.url;
const key = new URL(config.control).searchParams.get("key");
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
  return { status: response.status, data: await response.json() };
};
const get = async () =>
  fetch(base + "/api/state", { headers }).then((r) => r.json());
test("delayed old tracking body cannot overwrite new session or resurrect stopped input", async () => {
  const a = "api-a-" + Date.now(),
    b = "api-b-" + Date.now();
  let request;
  try {
    assert.equal((await post("input/start", { owner: a })).status, 200);
    const payload = JSON.stringify({
      owner: a,
      sequence: 1,
      status: "tracking",
      params: { ParamAngleX: 29 },
    });
    const result = new Promise((resolve, reject) => {
      request = http.request(
        base + "/api/tracking",
        {
          method: "POST",
          headers: { ...headers, "Content-Length": Buffer.byteLength(payload) },
        },
        (response) => {
          response.resume();
          response.on("end", () => resolve(response.statusCode));
        },
      );
      request.on("error", reject);
      request.write(payload.slice(0, 20));
    });
    await post("command", { type: "camera-stop", owner: a });
    assert.equal((await post("input/start", { owner: b })).status, 200);
    assert.equal(
      (
        await post("tracking", {
          owner: b,
          sequence: 2,
          status: "tracking",
          params: { ParamAngleX: 5 },
        })
      ).status,
      200,
    );
    const before = await get();
    request.end(payload.slice(20));
    assert.equal(await result, 409);
    assert.equal((await get()).revision, before.revision);
    assert.equal((await get()).tracking.params.ParamAngleX, 5);
    assert.equal(
      (
        await post("tracking", {
          owner: b,
          sequence: 1,
          status: "tracking",
          params: { ParamAngleX: 18 },
        })
      ).status,
      409,
    );
    await post("command", { owner: b, type: "camera-stop" });
    assert.equal(
      (
        await post("tracking", {
          owner: b,
          sequence: 3,
          status: "tracking",
          params: { ParamAngleX: 18 },
        })
      ).status,
      409,
    );
    assert.equal((await get()).tracking.status, "stopped");
  } finally {
    request?.destroy();
    await post("command", { owner: b, type: "camera-stop" });
    await post("command", { owner: a, type: "camera-stop" });
  }
});
test("competing input owner receives 409 without changing the current session", async () => {
  const owner = "owner-active-" + Date.now(),
    other = "owner-other-" + Date.now();
  try {
    assert.equal((await post("input/start", { owner })).status, 200);
    assert.equal((await post("input/start", { owner: other })).status, 409);
    assert.equal(
      (
        await post("tracking", {
          owner,
          sequence: 1,
          status: "tracking",
          params: { ParamAngleX: 3 },
        })
      ).status,
      200,
    );
    assert.equal((await get()).tracking.params.ParamAngleX, 3);
  } finally {
    await post("command", { owner, type: "camera-stop" });
  }
});
