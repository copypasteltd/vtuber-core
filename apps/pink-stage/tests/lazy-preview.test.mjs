import test from "node:test";
import assert from "node:assert/strict";
import { mountLazyPreview } from "../web/lazy-preview.mjs";
function fixture(checked = false) {
  const events = new Map(),
    toggle = {
      checked,
      addEventListener: (name, fn) => events.set("toggle:" + name, fn),
      removeEventListener: (name) => events.delete("toggle:" + name),
    },
    frame = {
      style: {},
      src: null,
      removes: 0,
      removeAttribute(name) {
        assert.equal(name, "src");
        this.src = null;
        this.removes++;
      },
    },
    placeholder = { hidden: false, textContent: "" },
    doc = {
      visibilityState: "visible",
      addEventListener: (name, fn) => events.set("doc:" + name, fn),
      removeEventListener: (name) => events.delete("doc:" + name),
    };
  const p = mountLazyPreview({
    frame,
    toggle,
    placeholder,
    url: "/stage?preview=1",
    doc,
  });
  return { p, toggle, frame, placeholder, doc, events };
}
test("control preview defaults unloaded and only opens by explicit choice", () => {
  const f = fixture();
  assert.equal(f.frame.src, null);
  assert.equal(f.p.loaded(), false);
  f.p.setEnabled(true);
  assert.equal(f.frame.src, "/stage?preview=1");
  assert.equal(f.p.loaded(), true);
  f.p.setEnabled(false);
  assert.equal(f.frame.src, null);
  assert.equal(f.p.loaded(), false);
  f.p.dispose();
});
test("background control releases preview and restores chosen preview on return", () => {
  const f = fixture(true);
  assert.equal(f.p.loaded(), true);
  f.doc.visibilityState = "hidden";
  f.events.get("doc:visibilitychange")();
  assert.equal(f.p.loaded(), false);
  assert.equal(f.frame.src, null);
  assert.equal(f.toggle.checked, true);
  f.doc.visibilityState = "visible";
  f.events.get("doc:visibilitychange")();
  assert.equal(f.p.loaded(), true);
  f.p.dispose();
  assert.equal(f.frame.src, null);
});
test("changing tasks releases model while preserving preview toggle", () => {
  const f = fixture(true);
  assert.equal(f.p.loaded(), true);
  f.p.setActive(false);
  assert.equal(f.p.loaded(), false);
  assert.equal(f.toggle.checked, true);
  f.p.setActive(true);
  assert.equal(f.p.loaded(), true);
  f.p.dispose();
});
