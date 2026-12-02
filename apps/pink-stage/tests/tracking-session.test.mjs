import test from "node:test";
import assert from "node:assert/strict";
import { createTrackingSession } from "../tracking-session.mjs";
test("stopped tracking frames are rejected even before another session starts", () => {
  const s = createTrackingSession();
  s.start("a:1");
  s.accept("a:1", 1);
  s.stop("a:1");
  assert.throws(() => s.accept("a:1", 2), /inactive/);
  assert.throws(() => s.start("a:1"), /already stopped/);
});
test("old frames and stops cannot replace or cancel the new owner", () => {
  const s = createTrackingSession();
  s.start("a:1");
  s.stop("a:1");
  s.start("b:2");
  s.accept("b:2", 1);
  assert.throws(() => s.accept("a:1", 50));
  assert.equal(s.stop("a:1"), false);
  s.accept("b:2", 2);
});
test("same-session duplicate and reordered frame sequences are rejected", () => {
  const s = createTrackingSession();
  s.start("a");
  s.accept("a", 3);
  for (const n of [3, 2, NaN, Infinity, "4"])
    assert.throws(() => s.accept("a", n));
  s.start("a");
  assert.throws(() => s.accept("a", 1));
  s.accept("a", 4);
});
test("late start after cancellation cannot reopen the input session", () => {
  const s = createTrackingSession();
  s.stop("cancelled:1");
  assert.throws(() => s.start("cancelled:1"), /stopped/);
  s.start("fresh:2");
  assert.equal(s.active, true);
});
test("expired owner can be recovered while heartbeat preserves active preview", () => {
  let now = 0;
  const s = createTrackingSession({ now: () => now, idleMs: 100 });
  s.start("a");
  now = 50;
  s.start("a");
  now = 140;
  assert.throws(() => s.start("b"));
  now = 151;
  s.start("b");
  assert.throws(() => s.accept("a", 1));
  s.accept("b", 1);
});
