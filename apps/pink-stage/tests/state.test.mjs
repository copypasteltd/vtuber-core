import test from "node:test";
import assert from "node:assert/strict";
import {
  initialState,
  sanitizeTracking,
  sanitizeLayout,
  sanitizeCommand,
} from "../state.mjs";
test("default stage is locked and camera stopped", () => {
  const s = initialState();
  assert.equal(s.layout.locked, true);
  assert.equal(s.tracking.status, "stopped");
  assert.equal(s.tracking.params.ParamEyeLOpen, 1);
});
test("layout clamps values and rejects non-finite numbers", () => {
  assert.deepEqual(
    sanitizeLayout({ x: -20, y: 130, scale: 10, locked: false, crop: "half" }),
    { x: 0, y: 100, scale: 2.5, locked: false, crop: "half" },
  );
  for (const x of [NaN, Infinity, "50", null])
    assert.throws(() => sanitizeLayout({ x }));
});
test("tracking whitelist prevents hand or physics input injection", () => {
  const s = sanitizeTracking({
    status: "tracking",
    params: {
      ParamAngleX: 999,
      ParamMouthOpenY: -5,
      ParamHandRForm: 1,
      unexpected: 1,
    },
  });
  assert.equal(s.params.ParamAngleX, 30);
  assert.equal(s.params.ParamMouthOpenY, 0);
  assert.equal(s.params.ParamHandRForm, undefined);
  assert.equal(s.params.unexpected, undefined);
});
test("tracking numeric payload validation", () => {
  assert.throws(() => sanitizeTracking({ params: { ParamAngleX: NaN } }));
  assert.throws(() => sanitizeTracking(null));
  assert.equal(
    sanitizeTracking({ status: "spoof", params: {} }).status,
    "lost",
  );
});
test("only known expressions and motions accepted", () => {
  assert.deepEqual(sanitizeCommand({ type: "expression", name: "WinkLeft" }), {
    type: "expression",
    name: "WinkLeft",
  });
  assert.deepEqual(sanitizeCommand({ type: "motion", name: "Wave" }), {
    type: "motion",
    name: "Wave",
  });
  assert.throws(() => sanitizeCommand({ type: "motion", name: "run-shell" }));
  assert.throws(() =>
    sanitizeCommand({ type: "expression", name: "<script>" }),
  );
  assert.throws(() => sanitizeCommand({ type: "execute", value: "x" }));
});
test("saved invalid layout recovers usable fields while write API stays strict", () => {
  for (const value of [null, [], 4, "bad"])
    assert.equal(initialState(value).layout.locked, true);
  const s = initialState({
    x: 25,
    y: "bad",
    scale: 1.3,
    locked: null,
    crop: "half",
  });
  assert.deepEqual(s.layout, {
    x: 25,
    y: 100,
    scale: 1.3,
    locked: true,
    crop: "half",
  });
  assert.throws(() => sanitizeLayout({ y: "bad" }));
});
