import test from "node:test";
import assert from "node:assert/strict";
import { InputDiagnostics, createRawPreview } from "../web/raw-input.mjs";
function element(extra = {}) {
  const listeners = new Map();
  return {
    hidden: false,
    checked: false,
    style: {},
    addEventListener(type, fn) {
      listeners.set(type, fn);
    },
    removeEventListener(type) {
      listeners.delete(type);
    },
    emit(type) {
      listeners.get(type)?.();
    },
    ...extra,
  };
}
function fixture() {
  const draws = [];
  const context = {
    clearRect() {
      draws.push("clear");
    },
    drawImage(...args) {
      draws.push(args);
    },
  };
  const canvas = element({
    width: 300,
    height: 150,
    getContext() {
      return context;
    },
  });
  const container = element(),
    empty = element(),
    toggle = element(),
    mirror = element();
  const preview = createRawPreview({
    canvas,
    container,
    empty,
    toggle,
    mirror,
  });
  return { canvas, container, empty, toggle, mirror, preview, draws };
}
test("raw preview defaults off and does not draw or start a source", () => {
  const f = fixture();
  assert.equal(f.container.hidden, true);
  assert.equal(f.canvas.hidden, true);
  f.preview.draw({ width: 1280, height: 720 });
  assert.equal(f.preview.hasFrame(), false);
  assert.equal(f.draws.filter(Array.isArray).length, 0);
});
test("phone bitmap and camera bitmap share a visible canvas and bounded resolution", () => {
  const f = fixture();
  f.toggle.checked = true;
  f.toggle.emit("change");
  const bitmap = { width: 1280, height: 720 };
  f.preview.draw(bitmap);
  assert.equal(f.container.hidden, false);
  assert.equal(f.canvas.width, 640);
  assert.equal(f.canvas.height, 360);
  assert.equal(f.canvas.hidden, false);
  assert.equal(f.empty.hidden, true);
  assert.equal(f.draws.filter(Array.isArray)[0][0], bitmap);
});
test("turning preview off clears pixels without touching input or recognition", () => {
  const f = fixture();
  f.toggle.checked = true;
  f.toggle.emit("change");
  f.preview.draw({ width: 640, height: 480 });
  f.toggle.checked = false;
  f.toggle.emit("change");
  assert.equal(f.container.hidden, true);
  assert.equal(f.canvas.width, 1);
  assert.equal(f.canvas.height, 1);
  assert.equal(f.preview.hasFrame(), false);
  assert.equal(f.empty.hidden, false);
});
test("preview mirror only changes canvas presentation", () => {
  const f = fixture();
  f.toggle.checked = true;
  f.toggle.emit("change");
  f.preview.draw({ width: 640, height: 480 });
  f.mirror.checked = true;
  f.mirror.emit("change");
  assert.equal(f.canvas.style.transform, "scaleX(-1)");
  assert.equal(f.preview.hasFrame(), true);
});
test("diagnostic distinguishes received frames, no face and relayed parameters", () => {
  let now = 100;
  const d = new InputDiagnostics(() => now);
  d.begin("phone", "后摄窗口");
  assert.equal(d.snapshot().frames, 0);
  d.frame(640, 360);
  d.engine = "ready";
  now += 70;
  d.result(0);
  d.relayed();
  const s = d.snapshot();
  assert.equal(s.frames, 1);
  assert.equal(s.width, 640);
  assert.equal(s.faces, 0);
  assert.equal(s.frameAge, 70);
  assert.equal(s.results, 1);
  assert.equal(s.relayAge, 0);
  d.stop("stopped");
  assert.equal(d.snapshot().phase, "stopped");
  assert.equal(d.snapshot().faces, null);
});
test("diagnostics reject malformed frame sizes and reset between sources", () => {
  const d = new InputDiagnostics(() => 0);
  assert.throws(() => d.frame(0, 480));
  assert.throws(() => d.frame(Infinity, 480));
  d.frame(320, 240);
  d.begin("camera", "new source");
  assert.equal(d.snapshot().frames, 0);
  assert.equal(d.snapshot().frameAge, null);
  assert.equal(d.snapshot().mode, "camera");
});
test("production preview does not read pixels back from the drawing canvas", () => {
  let reads = 0;
  const context = {
    drawImage() {},
    clearRect() {},
    getImageData() {
      reads++;
      throw new Error("No readback expected");
    },
  };
  const canvas = element({ width: 1, height: 1, getContext: () => context }),
    toggle = element({ checked: true });
  const preview = createRawPreview({
    canvas,
    container: element(),
    empty: element(),
    toggle,
    mirror: element(),
  });
  preview.draw({ width: 640, height: 480 });
  assert.equal(reads, 0);
  assert.equal(preview.stats().pixelStats, null);
  preview.destroy();
});
