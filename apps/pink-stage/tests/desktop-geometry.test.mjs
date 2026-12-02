import test from "node:test";
import assert from "node:assert/strict";
import geometry from "../desktop/geometry.cjs";
const { transformBounds, zoomValue } = geometry;
const area = { x: 0, y: 0, width: 1920, height: 1040 },
  b = { x: 500, y: 200, width: 360, height: 620 };
test("desktop move preserves window dimensions and follows screen delta", () => {
  assert.deepEqual(transformBounds(b, "move", 80, -60, area), {
    x: 580,
    y: 140,
    width: 360,
    height: 620,
  });
});
test("all eight resize handles preserve opposite edge", () => {
  for (const mode of ["n", "s", "e", "w", "nw", "ne", "sw", "se"]) {
    const r = transformBounds(b, mode, 40, 30, area);
    if (!mode.includes("w")) assert.equal(r.x, b.x);
    if (!mode.includes("n")) assert.equal(r.y, b.y);
    if (mode.includes("w")) assert.equal(r.x + r.width, b.x + b.width);
    if (mode.includes("n")) assert.equal(r.y + r.height, b.y + b.height);
    assert.ok(r.width >= 160 && r.height >= 240);
  }
});
test("resize minimum keeps opposite corner anchored instead of drifting", () => {
  assert.deepEqual(transformBounds(b, "nw", 10000, 10000, area), {
    x: 700,
    y: 580,
    width: 160,
    height: 240,
  });
});
test("desktop bounds never leave work area including negative monitor origins", () => {
  const a = { x: -1920, y: -100, width: 1920, height: 1080 };
  const v = { x: -1000, y: 0, width: 360, height: 620 };
  for (const mode of ["move", "n", "s", "e", "w", "nw", "ne", "sw", "se"])
    for (const dx of [-10000, 0, 10000])
      for (const dy of [-10000, 0, 10000]) {
        const r = transformBounds(v, mode, dx, dy, a);
        assert.ok(
          r.x >= a.x &&
            r.y >= a.y &&
            r.x + r.width <= a.x + a.width &&
            r.y + r.height <= a.y + a.height,
        );
      }
});
test("avatar zoom clamps safe finite values independent of window bounds", () => {
  assert.equal(zoomValue(0.1), 0.35);
  assert.equal(zoomValue(8), 3);
  assert.equal(zoomValue(1.1256), 1.126);
  for (const value of [NaN, Infinity, "1", null])
    assert.throws(() => zoomValue(value));
});
test("reject unknown handles and nonfinite motion", () => {
  assert.throws(() => transformBounds(b, "delete", 1, 1, area));
  assert.throws(() => transformBounds(b, "move", NaN, 0, area));
});
