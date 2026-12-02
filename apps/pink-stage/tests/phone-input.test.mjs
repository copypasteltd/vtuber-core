import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { createPhoneInput, phoneFramePending } from "../phone-input.mjs";
function fixture() {
  let invocation = null;
  const child = new EventEmitter();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  let killed = 0;
  child.kill = () => {
    killed++;
    child.emit("exit", 0);
  };
  const input = createPhoneInput("D:/app", {
    spawnProcess: (...args) => {
      invocation = args;
      return child;
    },
  });
  return { child, input, call: () => invocation, killed: () => killed };
}
test("phone startup requests verified rear preview in software managed mode", async () => {
  const f = fixture();
  f.input.start();
  assert.equal(f.input.status().phase, "opening");
  assert.ok(f.call()[1].includes("--auto-start"));
  assert.ok(f.call()[1].includes("--managed"));
  assert.deepEqual(f.call()[2].stdio, ["pipe", "pipe", "pipe"]);
  const stopping = f.input.stop();
  let command = "";
  f.child.stdin.on("data", (data) => (command += data.toString()));
  f.child.emit("exit", 0);
  await stopping;
  assert.equal(f.input.status().phase, "stopped");
  assert.equal(f.input.status().running, false);
  await f.input.close();
});
test("phone packet fragments become latest frame and stop clears pixels", async () => {
  const f = fixture();
  f.input.start();
  const data = Buffer.from([255, 216, 1, 2, 3, 255, 217]);
  const header = Buffer.alloc(4);
  header.writeUInt32BE(data.length);
  const packet = Buffer.concat([header, data]);
  f.child.stdout.write(packet.subarray(0, 3));
  assert.equal(f.input.read(), null);
  f.child.stdout.write(packet.subarray(3));
  assert.deepEqual(f.input.read(), data);
  assert.equal(f.input.status().frames, 1);
  assert.equal(f.input.status().phase, "receiving");
  const stopping = f.input.stop();
  assert.equal(f.input.read(), null);
  assert.throws(() => f.input.start(), /stopping/);
  f.child.emit("exit", 0);
  await stopping;
  await f.input.close();
});
test("invalid phone packet is rejected and capture is stopped", async () => {
  const f = fixture();
  f.input.start();
  const header = Buffer.alloc(4);
  header.writeUInt32BE(2000000);
  f.child.stdout.write(header);
  assert.match(f.input.status().error, /Invalid phone frame/);
  assert.equal(f.input.status().phase, "stopping");
  f.child.emit("exit", 0);
  await f.input.close();
});
test("startup error remains visible instead of falsely reporting ready", async () => {
  const f = fixture();
  f.input.start();
  f.child.stderr.write(
    "phone-window-error: Phone ADB offline or unauthorized\n",
  );
  f.child.emit("exit", 1);
  assert.equal(f.input.status().phase, "error");
  assert.match(f.input.status().error, /ADB offline/);
  assert.equal(f.input.read(), null);
  await f.input.close();
});
test("stop settles on spawn error and close without exit, then a new child can start", async () => {
  const children = [];
  const input = createPhoneInput("D:/app", {
    spawnProcess: () => {
      const child = new EventEmitter();
      child.stdin = new PassThrough();
      child.stdout = new PassThrough();
      child.stderr = new PassThrough();
      child.kill = () => child.emit("close", -2);
      children.push(child);
      return child;
    },
  });
  input.start("owner:1");
  const stopped = input.stopOwned("owner:1");
  children[0].emit("error", new Error("ENOENT"));
  children[0].emit("close", -2);
  await stopped;
  assert.equal(input.status().phase, "stopped");
  assert.doesNotThrow(() => input.start("owner:2"));
  assert.equal(input.status().phase, "opening");
  children[0].emit("exit", -2);
  assert.equal(input.status().running, true);
  const ending = input.stopOwned("owner:2");
  children[1].emit("exit", 0);
  await ending;
  await input.close();
});
test("phone after-sequence reads do not return the same cached JPEG repeatedly", async () => {
  const f = fixture();
  f.input.start();
  const data = Buffer.from([255, 216, 1, 2, 255, 217]),
    header = Buffer.alloc(4);
  header.writeUInt32BE(data.length);
  const packet = Buffer.concat([header, data]);
  f.child.stdout.write(packet);
  assert.deepEqual(f.input.read(0), data);
  assert.equal(f.input.read(1), null);
  f.child.stdout.write(packet);
  assert.deepEqual(f.input.read(1), data);
  const stopping = f.input.stop();
  f.child.emit("exit", 0);
  await stopping;
  await f.input.close();
});
test("only fresh cached phone frame can return no-new-frame instead of error", () => {
  const fresh = {
    running: true,
    phase: "receiving",
    age: 20,
    frames: 7,
    error: "",
  };
  assert.equal(phoneFramePending(fresh, 7), true);
  for (const age of [1500, 2000, null])
    assert.equal(phoneFramePending({ ...fresh, age }, 7), false);
  assert.equal(phoneFramePending({ ...fresh, phase: "opening" }, 7), false);
  assert.equal(phoneFramePending({ ...fresh, running: false }, 7), false);
  assert.equal(
    phoneFramePending({ ...fresh, error: "disconnected" }, 7),
    false,
  );
  assert.equal(phoneFramePending(fresh, undefined), false);
});
