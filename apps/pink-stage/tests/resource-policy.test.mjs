import test from "node:test";
import assert from "node:assert/strict";
import {
  renderPolicy,
  resourceMode,
  fitInputSize,
  FramePacer,
} from "../web/resource-policy.mjs";
test("texture budgets use renderer MiB units and remain bounded per role", () => {
  assert.equal(renderPolicy("low", "desktop").textureBudgetMiB, 24);
  assert.equal(renderPolicy("low", "preview").textureBudgetMiB, 8);
  assert.equal(renderPolicy("low", "obs").textureBudgetMiB, 64);
  assert.equal(renderPolicy("quality", "desktop").textureBudgetMiB, 384);
  assert.equal(renderPolicy("invalid").mode, "low");
  assert.throws(() => resourceMode("invalid"));
  assert.throws(() => resourceMode({}));
});
test("inference bitmap limits preserve aspect ratio without upscaling", () => {
  assert.deepEqual(fitInputSize(1920, 1080), { width: 640, height: 360 });
  assert.deepEqual(fitInputSize(480, 640), { width: 480, height: 640 });
  assert.deepEqual(fitInputSize(320, 240), { width: 320, height: 240 });
  assert.equal(fitInputSize(0, 8), null);
  assert.equal(fitInputSize(NaN, 8), null);
});
test("frame pacing skips work before the requested tick interval", () => {
  const p = new FramePacer();
  assert.equal(p.due(0, 30), true);
  assert.equal(p.due(10, 30), false);
  assert.equal(p.due(34, 30), true);
  assert.equal(p.due(40, 0), false);
  p.reset();
  assert.equal(p.due(40, 10), true);
});
