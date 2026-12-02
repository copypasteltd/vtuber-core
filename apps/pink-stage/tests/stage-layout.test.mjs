import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const source = readFileSync(
  new URL("../web/stage.mjs", import.meta.url),
  "utf8",
);
const section = source.slice(
  source.indexOf("let previousLayoutKey"),
  source.indexOf("function receive(next)"),
);
test("tracking publications do not reapply unchanged view and layout", () => {
  const calls = [];
  const ctx = {
    model: { canvas: { top: 2, bottom: -2 } },
    desktop: true,
    desktopZoom: 1,
    drag: null,
    actor: { style: {} },
    view: { setView: (value) => calls.push(value) },
    document: { body: { classList: { toggle() {} } } },
  };
  vm.createContext(ctx);
  vm.runInContext(section, ctx);
  const layout = { x: 82, y: 100, scale: 1, locked: true, crop: "half" };
  for (let i = 0; i < 100; i++) {
    ctx.layout = layout;
    vm.runInContext("applyLayout(layout)", ctx);
  }
  assert.equal(calls.length, 1);
  ctx.desktopZoom = 1.2;
  vm.runInContext("applyLayout(layout)", ctx);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].zoom, 1.85 * 1.2);
  ctx.layout = { ...layout, crop: "full" };
  vm.runInContext("applyLayout(layout)", ctx);
  assert.equal(calls[2].zoom, 1.2);
});
