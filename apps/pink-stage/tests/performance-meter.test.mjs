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
