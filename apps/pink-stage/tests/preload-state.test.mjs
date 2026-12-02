import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { EventEmitter } from "node:events";
import vm from "node:vm";
const source = readFileSync(
  new URL("../desktop/preload.cjs", import.meta.url),
  "utf8",
);
function harness(role) {
  const channel = new EventEmitter(),
    exposed = {};
  let reply;
  channel.invoke = () => new Promise((resolve) => (reply = resolve));
  channel.send = () => {};
  const win = { addEventListener() {} };
  win.top = win;
  const document = { documentElement: { dataset: {} } };
  vm.runInNewContext(source, {
    require: () => ({
      ipcRenderer: channel,
      contextBridge: {
        exposeInMainWorld: (name, value) => (exposed[name] = value),
      },
    }),
    process: {
      argv: [
        "node",
        "--pink-stage-window=" + role,
        "--pink-stage-origin=http://127.0.0.1:18765",
      ],
    },
    window: win,
    document,
    location: {
      origin: "http://127.0.0.1:18765",
      pathname: role === "control" ? "/control" : "/stage",
    },
    queueMicrotask,
    console,
  });
  return {
    channel,
    document,
    api: exposed[role === "control" ? "pinkDesktop" : "pinkOverlay"],
    reply: (value) => reply(value),
  };
}
function state(revision, locked) {
  return {
    revision,
    locked,
    visible: true,
    bounds: { x: 50, y: 50, width: 360, height: 560 },
    avatarZoom: 1,
    shortcuts: Object.fromEntries(
      ["lock", "show", "quit"].map((action) => [
        action,
        { accelerator: action, registered: true },
      ]),
    ),
  };
}
for (const role of ["overlay", "control"])
  test(
    role + " IPC ignores a stale invoke reply after newer pushed lock",
    async () => {
      const h = harness(role),
        observed = [];
      h.api[role === "control" ? "onOverlayState" : "onState"]((value) =>
        observed.push(value.locked),
      );
      const pending =
        h.api[role === "control" ? "getOverlayState" : "getState"]();
      h.channel.emit("pink-desktop:overlay-state", {}, state(5, true));
      h.reply({ ok: true, state: state(4, false) });
      const result = await pending;
      assert.equal(result.state.locked, true);
      assert.equal(result.state.revision, 5);
      assert.deepEqual(observed, [true]);
      if (role === "overlay")
        assert.equal(
          h.document.documentElement.dataset.pinkDesktopLocked,
          "true",
        );
    },
  );
