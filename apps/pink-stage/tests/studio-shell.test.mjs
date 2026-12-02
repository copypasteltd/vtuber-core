import test from "node:test";
import assert from "node:assert/strict";
import { mountStudioShell, validStudioView } from "../web/studio-shell.mjs";
function element(dataset = {}) {
  const events = new Map(),
    attributes = new Map(),
    classes = new Set();
  return {
    dataset,
    hidden: false,
    scrollTop: 5,
    events,
    attributes,
    classes,
    classList: {
      add: (x) => classes.add(x),
      toggle: (x, on) => (on ? classes.add(x) : classes.delete(x)),
    },
    setAttribute: (k, v) => attributes.set(k, v),
    removeAttribute: (k) => attributes.delete(k),
    addEventListener: (e, f) => events.set(e, f),
    removeEventListener: (e) => events.delete(e),
    emit(e, value = {}) {
      return events.get(e)?.(value);
    },
  };
}
function fixture(hash = "") {
  const keys = ["studio", "input", "models", "output", "settings"];
  const views = keys.map((view) => element({ view })),
    nav = keys.map((view) => element({ viewTarget: view })),
    root = element(),
    nodes = new Map();
  for (const id of [
    "#workspace-content",
    "#preview",
    "#preview-toggle",
    "#preview-enable",
    "#stage-poster",
    "#preview-loading",
    "#session-summary",
  ])
    nodes.set(id, element());
  const container = element();
  nodes.get("#preview").closest = () => container;
  let loaded = false,
    active = true,
    enabled = false;
  const preview = {
    loaded: () => loaded,
    setActive(value) {
      active = value;
      loaded = active && enabled;
    },
    setEnabled(value) {
      enabled = value;
      loaded = active && enabled;
    },
  };
  const events = new Map();
  const win = {
    location: { hash },
    history: { replaceState() {} },
    addEventListener: (e, f) => events.set(e, f),
    removeEventListener: (e) => events.delete(e),
  };
  const doc = {
    documentElement: root,
    activeElement: null,
    querySelector: (s) => nodes.get(s),
    querySelectorAll: (s) =>
      s === "[data-view]"
        ? views
        : s === ".nav-item[data-view-target]" || s === "[data-view-target]"
          ? nav
          : [],
  };
  const shell = mountStudioShell({ doc, win, lazyPreview: preview });
  return {
    shell,
    doc,
    win,
    events,
    views,
    nav,
    root,
    nodes,
    container,
    preview,
  };
}
test("navigation shows exactly one task without hiding or classifying document root", () => {
  const f = fixture();
  assert.equal(f.shell.current(), "studio");
  assert.equal(f.root.hidden, false);
  assert.equal(Object.hasOwn(f.root.dataset, "view"), false);
  for (const view of ["input", "models", "output", "settings", "studio"]) {
    f.shell.navigate(view);
    assert.equal(f.views.filter((x) => !x.hidden).length, 1);
    assert.equal(f.views.find((x) => !x.hidden).dataset.view, view);
    assert.equal(f.root.hidden, false);
    assert.equal(f.root.dataset.studioView, view);
  }
  f.shell.dispose();
});
test("task changes release live preview while retaining explicit preview choice", () => {
  const f = fixture();
  f.preview.setEnabled(true);
  assert.equal(f.preview.loaded(), true);
  f.shell.navigate("input");
  assert.equal(f.preview.loaded(), false);
  f.shell.navigate("studio");
  assert.equal(f.preview.loaded(), true);
  f.shell.dispose();
});
test("invalid deep link falls back; Alt navigation does not hijack typed input", () => {
  assert.equal(validStudioView("secret"), "studio");
  const f = fixture("#models");
  assert.equal(f.shell.current(), "models");
  const key = { altKey: true, key: "2", preventDefault() {} };
  f.doc.activeElement = { tagName: "INPUT" };
  f.events.get("keydown")(key);
  assert.equal(f.shell.current(), "models");
  f.doc.activeElement = null;
  f.events.get("keydown")(key);
  assert.equal(f.shell.current(), "input");
  f.shell.dispose();
  assert.equal(f.events.size, 0);
});
test("builtin character still is hidden for imported roles and never triggers inference", () => {
  const f = fixture();
  f.shell.updateState({
    model: { id: "pink-sakura" },
    tracking: { status: "stopped" },
  });
  assert.equal(f.nodes.get("#stage-poster").hidden, false);
  f.shell.updateState({
    model: { id: "imported-model" },
    tracking: { status: "tracking" },
  });
  assert.equal(f.nodes.get("#stage-poster").hidden, true);
  assert.match(f.nodes.get("#session-summary").textContent, /面捕已连接/);
  f.shell.dispose();
});

test("100 identical SSE states do not toggle preview classes, write layout, or serialize layout", () => {
  const f = fixture();
  let toggles = 0, styleWrites = 0, posterWrites = 0;
  const actor = { style: new Proxy({}, { set(target, key, value) { styleWrites++; target[key] = value; return true; } }), dataset: {} };
  f.nodes.set("#layout-map-actor", actor);
  const toggle = f.container.classList.toggle;
  f.container.classList.toggle = (...args) => { toggles++; return toggle(...args); };
  const poster = f.nodes.get("#stage-poster");
  let hidden = poster.hidden;
  Object.defineProperty(poster, "hidden", { get: () => hidden, set(value) { posterWrites++; hidden = value; } });
  const state = () => ({ model: { id: "custom-role" }, tracking: {status:"tracking"},
    layout: {x:50,y:50,scale:1,crop:"full",locked:false,
      toJSON() { throw new Error("layout serialization must not be needed"); } } });
  f.shell.updateState(state());
  assert.equal(styleWrites, 4); assert.equal(posterWrites, 1);
  toggles = 0; styleWrites = 0; posterWrites = 0;
  for (let i = 0; i < 100; i++) f.shell.updateState(state());
  assert.equal(toggles, 0); assert.equal(styleWrites, 0); assert.equal(posterWrites, 0);
  const changed = state(); changed.layout.x = 30; f.shell.updateState(changed);
  assert.equal(actor.style.left, "30%");
  f.preview.setEnabled(true); f.shell.syncPreview();
  assert.equal(f.container.classes.has("is-live"), true);
});
