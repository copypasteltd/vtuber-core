import test from "node:test";
import assert from "node:assert/strict";
import writer from "../desktop/change-writer.cjs";
test("unchanged desktop configuration is not rewritten on repeated publications", () => {
  const writes = [];
  const save = writer.createChangeWriter((text) => writes.push(text));
  for (let i = 0; i < 60; i++)
    save({
      bounds: { x: 2, y: 3, width: 360, height: 560 },
      locked: true,
      avatarZoom: 0.621,
    });
  assert.equal(writes.length, 1);
  save({
    bounds: { x: 3, y: 3, width: 360, height: 560 },
    locked: true,
    avatarZoom: 0.621,
  });
  assert.equal(writes.length, 2);
});
test("failed configuration write remains retryable", () => {
  let fail = true,
    count = 0;
  const save = writer.createChangeWriter(() => {
    count++;
    if (fail) throw new Error("write failed");
  });
  assert.throws(() => save({ locked: true }));
  fail = false;
  save({ locked: true });
  save({ locked: true });
  assert.equal(count, 2);
});
