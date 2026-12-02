import test from "node:test";
import assert from "node:assert/strict";
import { createInputLease } from "../input-lease.mjs";
test("idle input can be claimed but other controllers cannot stop it", () => {
  const l = createInputLease();
  l.claim("control-a:1");
  assert.equal(l.allows("control-a:1"), true);
  assert.equal(l.allows("control-b:2"), false);
  assert.equal(l.allows(undefined), false);
  assert.throws(() => l.claim("control-b:2"), /another controller/);
});
test("new generation rejects late cleanup from old start", () => {
  const l = createInputLease();
  l.claim("page:1");
  l.clear();
  l.claim("page:2");
  assert.equal(l.allows("page:1"), false);
  assert.equal(l.allows("page:2"), true);
});
test("legacy diagnostic owner is isolated from UI sessions", () => {
  const l = createInputLease();
  l.claim();
  assert.equal(l.allows(), true);
  assert.equal(l.allows("control-a:1"), false);
  l.clear();
  assert.equal(l.allows("control-a:1"), true);
  assert.throws(() => l.claim({}), /Invalid/);
});
