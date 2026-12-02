import test from "node:test";
import assert from "node:assert/strict";
import { mountDesktopEditor } from "../web/desktop-editor.mjs";
function fixture({ respondOverride } = {}) {
  const nodes = new Map(),
    calls = [],
    timers = new Map();
  let listener,
    serial = 0,
    state = {
      locked: true,
      visible: true,
      avatarZoom: 1,
      bounds: { x: 500, y: 200, width: 360, height: 620 },
    };
  class Target {
    constructor(id) {
      this.id = id;
      this.hidden = true;
      this.dataset = {};
      this.events = new Map();
      this.textContent = "";
    }
    addEventListener(type, fn) {
      if (!this.events.has(type)) this.events.set(type, new Set());
      this.events.get(type).add(fn);
    }
    removeEventListener(type, fn) {
      this.events.get(type)?.delete(fn);
    }
    emit(type, event = {}) {
      event.target ??= this;
      event.currentTarget = this;
      event.preventDefault ??= () => {};
      for (const fn of this.events.get(type) ?? []) fn(event);
    }
    setPointerCapture() {}
    releasePointerCapture() {}
    closest(selector) {
      return this.id === "button" && selector === "button,output"
        ? this
        : this.dataset.resize && selector === "[data-resize]"
          ? this
          : null;
    }
  }
  const get = (id) => {
    if (!nodes.has(id)) nodes.set(id, new Target(id));
    return nodes.get(id);
  };
  const root = get("root"),
    win = get("window");
  win.dispatchEvent = (event) => {
    calls.push(["view", event.detail]);
    return true;
  };
  const handles = ["n", "s", "e", "w", "nw", "ne", "sw", "se"].map((edge) => {
    const n = get(edge);
    n.dataset.resize = edge;
    return n;
  });
  const respond = (name, ...args) => {
    calls.push([name, ...args]);
    if (respondOverride) {
      const answer = respondOverride(name, args, state);
      if (answer !== undefined) return answer;
    }
    if (name === "setZoom") state = { ...state, avatarZoom: args[0] };
    if (name === "lock") state = { ...state, locked: true };
    return Promise.resolve({ ok: true, state: { ...state } });
  };
  const api = {
    getState: () => respond("getState"),
    onState: (fn) => {
      listener = fn;
      return () => (listener = null);
    },
    beginTransform: (...args) => respond("beginTransform", ...args),
    endTransform: (id) => respond("endTransform", id),
    lock: () => respond("lock"),
    setZoom: (v) => respond("setZoom", v),
    nudge: (v) => respond("nudge", v),
    showMenu: () => respond("showMenu"),
  };
  const dispose = mountDesktopEditor({
    api,
    root,
    doc: { querySelector: get, querySelectorAll: () => handles },
    win,
    schedule: (fn) => {
      const id = ++serial;
      timers.set(id, fn);
      return id;
    },
    cancel: (id) => timers.delete(id),
  });
  return {
    get,
    win,
    root,
    calls,
    dispose,
    runTimers() {
      const pending = [...timers.values()];
      timers.clear();
      pending.forEach((fn) => fn());
    },
    deliver(value) {
      state = { ...state, ...value };
      listener(state);
    },
    unlock() {
      state = { ...state, locked: false };
      listener(state);
    },
    lock() {
      state = { ...state, locked: true };
      listener(state);
    },
  };
}
const flush = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};
test("desktop editor remains hidden and ignores drag while locked", async () => {
  const f = fixture();
  await flush();
  f.get("#actor").emit("pointerdown", { button: 0, pointerId: 1 });
  assert.equal(f.get("#desktop-editor").hidden, true);
  assert.equal(f.calls.filter((x) => x[0] === "beginTransform").length, 0);
  f.dispose();
});
test("drag starts native move with gesture id and ends on pointer release", async () => {
  const f = fixture();
  await flush();
  f.unlock();
  f.get("#actor").emit("pointerdown", { button: 0, pointerId: 4 });
  await flush();
  const begin = f.calls.find((x) => x[0] === "beginTransform");
  assert.equal(begin[1], "move");
  assert.match(begin[2], /^g-/);
  f.win.emit("pointerup");
  await flush();
  assert.ok(f.calls.some((x) => x[0] === "endTransform" && x[1] === begin[2]));
  f.dispose();
});
test("each of eight visible handles sends its exact native resize edge", async () => {
  const f = fixture();
  await flush();
  f.unlock();
  for (const edge of ["n", "s", "e", "w", "nw", "ne", "sw", "se"]) {
    f.get(edge).emit("pointerdown", { button: 0, pointerId: 2 });
    await flush();
    assert.equal(
      f.calls.filter((x) => x[0] === "beginTransform").at(-1)[1],
      edge,
    );
    f.win.emit("pointerup");
    await flush();
  }
  f.dispose();
});
test("lock terminates pending drag and hides edit frame", async () => {
  const f = fixture();
  await flush();
  f.unlock();
  f.get("#actor").emit("pointerdown", { button: 0, pointerId: 1 });
  await flush();
  f.get("#desktop-lock-here").emit("click");
  await flush();
  assert.equal(f.get("#desktop-editor").hidden, true);
  assert.ok(f.calls.some((x) => x[0] === "lock"));
  assert.ok(f.calls.some((x) => x[0] === "endTransform"));
  f.dispose();
});
test("keyboard alternatives move avatar window and lock without dragging", async () => {
  const f = fixture();
  await flush();
  f.unlock();
  f.win.emit("keydown", { key: "ArrowRight", shiftKey: true });
  await flush();
  assert.deepEqual(f.calls.find((x) => x[0] === "nudge")[1], { x: 10, y: 0 });
  f.win.emit("keydown", { key: "Escape" });
  await flush();
  assert.ok(f.calls.some((x) => x[0] === "lock"));
  f.dispose();
});
test("losing pointer capture ends only the matching desktop gesture", async () => {
  const f = fixture();
  await flush();
  f.unlock();
  f.get("#actor").emit("pointerdown", { button: 0, pointerId: 7 });
  await flush();
  f.get("#actor").emit("lostpointercapture", { pointerId: 8 });
  assert.equal(f.calls.filter((x) => x[0] === "endTransform").length, 0);
  f.get("#actor").emit("lostpointercapture", { pointerId: 7 });
  await flush();
  assert.equal(f.calls.filter((x) => x[0] === "endTransform").length, 1);
  f.dispose();
});
test("slow zoom reply preserves both clicks with only one in-flight request", async () => {
  const pending = [];
  const f = fixture({
    respondOverride: (name, args, state) =>
      name === "setZoom"
        ? new Promise((resolve) => pending.push({ resolve, args, state }))
        : undefined,
  });
  await flush();
  f.unlock();
  f.get("#avatar-larger").emit("click");
  f.runTimers();
  await flush();
  f.get("#avatar-larger").emit("click");
  f.runTimers();
  assert.equal(pending.length, 1);
  pending[0].resolve({
    ok: true,
    state: { ...pending[0].state, avatarZoom: 1.1 },
  });
  await flush();
  assert.equal(pending.length, 2);
  assert.ok(Math.abs(pending[1].args[0] - 1.21) < 0.0001);
  pending[1].resolve({
    ok: true,
    state: { ...pending[1].state, avatarZoom: 1.21 },
  });
  await flush();
  f.dispose();
});
test("stale editor state cannot reopen toolbar after newer lock", async () => {
  const f = fixture();
  await flush();
  f.deliver({ revision: 5, locked: true });
  f.deliver({ revision: 4, locked: false });
  assert.equal(f.get("#desktop-editor").hidden, true);
  f.dispose();
});
test("keyboard resize of left edge retains its opposite edge", async () => {
  const f = fixture();
  await flush();
  f.unlock();
  f.win.emit("keydown", { key: "ArrowRight", target: f.get("w") });
  await flush();
  assert.deepEqual(f.calls.find((x) => x[0] === "nudge")[1], {
    x: 1,
    width: -1,
  });
  f.dispose();
});
