import test from "node:test";
import assert from "node:assert/strict";
import { PerformanceMeter } from "../web/performance-meter.mjs";
test("performance meter distinguishes input throughput compute roundtrip and relay timing", () => {
  let time = 0;
  const p = new PerformanceMeter(() => time);
  for (let i = 0; i < 10; i++) {
    time = i * 40;
    p.frame();
    p.result({ computeMs: 8 + i, roundTripMs: 14 + i, faces: i % 2 });
    p.relayed(2);
  }
  const s = p.snapshot();
  assert.equal(s.inputFps, 25);
  assert.equal(s.inferenceFps, 25);
  assert.equal(s.computeMs.average, 12.5);
  assert.equal(s.computeMs.p95, 17);
  assert.equal(s.relayMs.average, 2);
  assert.equal(s.noFacePercent, 50);
  assert.equal("landmarks" in s, false);
});
test("performance meter bounds retained samples ignores invalid values and clears stopped rate", () => {
  let t = 0;
  const p = new PerformanceMeter(() => t);
  for (let i = 0; i < 1000; i++) {
    t = i * 10;
    p.frame();
    p.result({ computeMs: 5, faces: 1 });
  }
  p.sample(p.compute, NaN);
  p.sample(p.compute, -1);
  assert.equal(p.compute.length, 120);
  assert.ok(p.frames.length <= 240);
  t = 13000;
  assert.equal(p.snapshot().inputFps, 0);
  p.stop();
  const stopped = p.snapshot().uptimeSeconds;
  t += 10000;
  assert.equal(p.snapshot().uptimeSeconds, stopped);
  assert.equal(p.snapshot().inferenceFps, 0);
  p.reset();
  assert.equal(p.snapshot().results, 0);
  assert.equal(p.snapshot().computeMs, null);
});

test("100 unchanged snapshots reuse three sorted sample summaries, invalidating only new samples", (t) => {
  let now = 0, sorts = 0;
  const meter = new PerformanceMeter(() => now);
  meter.frame(); meter.result({computeMs:8, roundTripMs:12, faces:1}); meter.relayed(2);
  const sort = Array.prototype.sort;
  Array.prototype.sort = function (...args) { sorts++; return sort.apply(this, args); };
  t.after(() => { Array.prototype.sort = sort; });
  const first = meter.snapshot();
  assert.equal(sorts, 3);
  for (let i = 0; i < 100; i++) { now += 500; meter.snapshot(); }
  assert.equal(sorts, 3);
  assert.equal(meter.snapshot().inputFps, 0);
  assert.strictEqual(meter.snapshot().computeMs, first.computeMs);
  meter.relayed(4); assert.equal(meter.snapshot().relayMs.average, 3);
  assert.equal(sorts, 4);
  meter.result({computeMs:10, roundTripMs:14, faces:1});
  assert.equal(meter.snapshot().computeMs.average, 9); assert.equal(sorts, 6);
  meter.reset(); assert.equal(meter.snapshot().computeMs, null);
});
