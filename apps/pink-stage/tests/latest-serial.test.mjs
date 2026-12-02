import test from "node:test";
import assert from "node:assert/strict";
import { createLatestSerial } from "../web/latest-serial.mjs";
test("late expression is followed by latest clear, never left active", async () => {
  let release;
  let began;
  const started = new Promise((r) => (began = r));
  const log = [];
  const serial = createLatestSerial(async (name) => {
    if (name === "Smile") {
      began();
      await new Promise((r) => (release = r));
    }
    log.push(name);
  });
  serial.request("Smile");
  await started;
  serial.request("");
  release();
  await serial.idle();
  assert.deepEqual(log, ["Smile", ""]);
});
test("superseded queued expressions are skipped", async () => {
  const log = [];
  const serial = createLatestSerial(async (value) => log.push(value));
  serial.request("Smile");
  serial.request("WinkLeft");
  serial.request("");
  await serial.idle();
  assert.deepEqual(log, [""]);
});
test("failed expression does not poison later clear", async () => {
  const log = [],
    errors = [];
  const serial = createLatestSerial(
    async (value) => {
      log.push(value);
      if (value === "Smile") throw new Error("failed");
    },
    (e) => errors.push(e.message),
  );
  await serial.request("Smile");
  await serial.request("");
  assert.deepEqual(log, ["Smile", ""]);
  assert.deepEqual(errors, ["failed"]);
});
