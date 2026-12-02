import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
const source = readFileSync(
  new URL("../web/stage.mjs", import.meta.url),
  "utf8",
);
const code = source.slice(
  source.indexOf("function frame(now)"),
  source.indexOf(
    "try {\n  const initial",
    source.indexOf("function frame(now)"),
  ),
);
test("low FPS tick keeps real elapsed time using <=1/30s physics steps and one draw", () => {
  const calls = [];
  const context = {
    manualClock: false,
    previewEnabled: true,
    last: 1000,
    renderVisible: () => true,
    advanceFrame: (dt, draw) => calls.push({ dt, draw }),
    scheduleRender: () => {},
  };
  vm.createContext(context);
  vm.runInContext(code, context);
  vm.runInContext("frame(1100)", context);
  assert.ok(
    Math.abs(calls.reduce((sum, row) => sum + row.dt, 0) - 0.1) < 0.000001,
  );
  assert.ok(calls.every((row) => row.dt <= 1 / 30 + 0.000001));
  assert.equal(calls.filter((row) => row.draw).length, 1);
});
test("hidden desktop frame performs no evaluation and resets elapsed time", () => {
  let updates = 0,
    scheduled = 0;
  const context = {
    manualClock: false,
    previewEnabled: true,
    last: 1000,
    renderVisible: () => false,
    advanceFrame: () => updates++,
    scheduleRender: () => scheduled++,
  };
  vm.createContext(context);
  vm.runInContext(code, context);
  vm.runInContext("frame(1400)", context);
  assert.equal(updates, 0);
  assert.equal(scheduled, 0);
  assert.equal(context.last, 0);
});
