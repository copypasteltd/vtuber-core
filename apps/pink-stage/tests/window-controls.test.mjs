import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { EventEmitter } from "node:events";
import vm from "node:vm";

const main = readFileSync(
  new URL("../desktop/main.cjs", import.meta.url),
  "utf8",
);
const preload = readFileSync(
  new URL("../desktop/preload.cjs", import.meta.url),
  "utf8",
);
const plain = (value) => JSON.parse(JSON.stringify(value));
function definition(name) {
  const start = main.indexOf("function " + name + "(");
  assert.notEqual(start, -1);
  return main.slice(start, main.indexOf("\n}", start) + 2);
}

// Execute the production dispatcher, trust checks and window wiring with native
// window doubles; never load Electron, start services, or access local state.
function mainHarness(workArea = { width: 1920, height: 1040 }) {
  const windows = [],
    timers = [],
    handlers = new Map();
  let quits = 0;
  class NativeWindow extends EventEmitter {
    constructor(options) {
      super();
      this.options = options;
      this.maximized = false;
      this.minimized = false;
      this.destroyed = false;
      this.calls = [];
      this.sent = [];
      this.webContents = new EventEmitter();
      this.webContents.mainFrame = {
        parent: null,
        url: "",
        send: (...args) => this.sent.push(args),
      };
      this.webContents.getURL = () => this.webContents.mainFrame.url;
      windows.push(this);
    }
    isDestroyed() {
      return this.destroyed;
    }
    isMaximized() {
      return this.maximized;
    }
    isMinimized() {
      return this.minimized;
    }
    minimize() {
      this.calls.push("minimize");
      this.minimized = true;
      this.emit("minimize");
    }
    maximize() {
      this.calls.push("maximize");
      this.maximized = true;
      this.emit("maximize");
    }
    unmaximize() {
      this.calls.push("unmaximize");
      this.maximized = false;
      this.emit("unmaximize");
    }
    close() {
      this.calls.push("close");
      this.destroyed = true;
      this.emit("closed");
    }
    setMenu() {}
    setAlwaysOnTop() {}
    show() {}
    loadURL(url) {
      this.webContents.mainFrame.url = url;
      return Promise.resolve();
    }
  }
  const origin = "http://127.0.0.1:18765";
  const context = vm.createContext({
    origin,
    urls: {
      control: origin + "/control?key=test",
      overlay: origin + "/stage?desktop=1&key=test",
    },
    controlWindow: null,
    overlayWindow: null,
    subscribedControlFrame: null,
    lastBounds: {},
    avatarZoom: 1,
    overlayReady: false,
    desiredVisible: true,
    quitting: false,
    BrowserWindow: NativeWindow,
    COMMAND: "pink-desktop:command",
    STATE: "pink-desktop:overlay-state",
    WINDOW_STATE: "pink-desktop:window-state",
    SUBSCRIBE: "subscribe",
    UNSUBSCRIBE: "unsubscribe",
    USER_DATA: "unused",
    PRELOAD: "preload.cjs",
    APP_ICON: "app.ico",
    OVERLAY_DRAG_CSS: "",
    URL,
    fs: {
      statSync() {
        throw new Error("No persisted state");
      },
    },
    path: { join: (...parts) => parts.join("/") },
    screen: { getPrimaryDisplay: () => ({ workArea }), on() {} },
    ipcMain: { handle: (key, fn) => handlers.set(key, fn), on() {} },
    app: { quit: () => quits++ },
    setTimeout: (fn) => {
      timers.push(fn);
      return timers.length;
    },
    validateBounds: () => null,
    defaultBounds: () => ({}),
    zoomValue: (value) => value,
    setLocked() {},
    protectNavigation() {},
    reconcileBounds() {},
    endTransform() {},
    publishState() {},
    console,
  });
  vm.runInContext(main.match(/const WINDOW_ACTIONS = [^;]+;/)[0], context);
  vm.runInContext(
    [
      "alive",
      "trustedDocument",
      "trustedControl",
      "trustedOverlay",
      "failure",
      "currentWindowState",
      "publishWindowState",
      "registerIpc",
      "preferences",
      "createWindows",
    ]
      .map(definition)
      .join("\n"),
    context,
  );
  vm.runInContext("createWindows({}); registerIpc();", context);
  const [control, overlay] = windows;
  const event = (win) => ({
    sender: win.webContents,
    senderFrame: win.webContents.mainFrame,
  });
  const invoke = (
    payload,
    sender = event(control),
    command = "windowControl",
  ) => handlers.get("pink-desktop:command")(sender, command, payload);
  return { control, overlay, event, invoke, timers, quits: () => quits };
}

test("window IPC executes allowed actions and close follows normal control quit lifecycle", async () => {
  const h = mainHarness();
  assert.deepEqual(plain(await h.invoke("get-state")), {
    ok: true,
    window: { maximized: false, minimized: false },
  });
  assert.equal((await h.invoke("toggle-maximize")).window.maximized, true);
  assert.equal((await h.invoke("toggle-maximize")).window.maximized, false);
  assert.equal((await h.invoke("minimize")).window.minimized, true);
  assert.equal((await h.invoke("close")).ok, true);
  assert.equal(h.quits(), 0);
  assert.equal(h.control.destroyed, false);
  h.timers.shift()();
  assert.equal(h.control.destroyed, true);
  assert.equal(h.quits(), 1);
  assert.deepEqual(h.control.calls, [
    "maximize",
    "unmaximize",
    "minimize",
    "close",
  ]);
});

test("window IPC rejects malformed payloads and unknown commands without native effects", async () => {
  const h = mainHarness();
  for (const payload of [
    undefined,
    null,
    true,
    1,
    {},
    { action: "close" },
    ["close"],
    "",
    "maximize",
    "__proto__",
    "close ",
  ]) {
    const result = await h.invoke(payload);
    assert.equal(result.ok, false);
    assert.equal(result.error.code, "INVALID_ARGUMENT");
  }
  assert.equal(
    (await h.invoke(undefined, undefined, "unknown")).error.code,
    "INVALID_COMMAND",
  );
  assert.deepEqual(h.control.calls, []);
  assert.equal(h.timers.length, 0);
});

test("overlay, subframes, other origins and navigated control documents cannot control window", async () => {
  const h = mainHarness();
  for (const action of ["get-state", "minimize", "toggle-maximize", "close"]) {
    assert.equal(
      (await h.invoke(action, h.event(h.overlay))).error.code,
      "FORBIDDEN",
    );
    const frame = {
      parent: h.control.webContents.mainFrame,
      url: h.control.webContents.getURL(),
    };
    assert.equal(
      (
        await h.invoke(action, {
          sender: h.control.webContents,
          senderFrame: frame,
        })
      ).error.code,
      "FORBIDDEN",
    );
  }
  h.control.webContents.mainFrame.url = "https://example.com/control";
  assert.equal((await h.invoke("close")).error.code, "FORBIDDEN");
  h.control.webContents.mainFrame.url = "http://127.0.0.1:18765/stage";
  assert.equal((await h.invoke("minimize")).error.code, "FORBIDDEN");
  assert.deepEqual(h.control.calls, []);
  assert.equal(h.timers.length, 0);
});

test("native window events send boolean state only to the trusted control main frame", () => {
  const h = mainHarness();
  h.control.webContents.emit("did-finish-load");
  h.control.maximize();
  h.control.unmaximize();
  h.control.minimize();
  h.control.minimized = false;
  h.control.emit("restore");
  assert.deepEqual(
    plain(h.control.sent),
    [false, true, false, false, false].map((maximized, i) => [
      "pink-desktop:window-state",
      { maximized, minimized: i === 3 },
    ]),
  );
  assert.deepEqual(h.overlay.sent, []);
  h.control.webContents.mainFrame.url = "https://example.com/control";
  h.control.maximize();
  assert.equal(h.control.sent.length, 5);
});

test("frameless control defaults clamp to work area and retain sandbox preferences", () => {
  for (const [workArea, expected] of [
    [{ width: 1920, height: 1040 }, [1280, 860]],
    [{ width: 1280, height: 720 }, [1248, 688]],
    [{ width: 800, height: 600 }, [768, 568]],
  ]) {
    const { control, overlay } = mainHarness(workArea);
    const options = control.options;
    assert.deepEqual([options.width, options.height], expected);
    assert.equal(options.minWidth, Math.min(900, expected[0]));
    assert.equal(options.minHeight, Math.min(640, expected[1]));
    assert.equal(options.icon, "app.ico");
    assert.equal(overlay.options.icon, "app.ico");
    assert.equal(options.frame, false);
    assert.equal(options.transparent, true);
    assert.equal(options.backgroundColor, "#00000000");
    assert.equal(options.roundedCorners, true);
    assert.equal(options.autoHideMenuBar, true);
    assert.equal(options.resizable, true);
    assert.equal(options.webPreferences.sandbox, true);
    assert.equal(options.webPreferences.contextIsolation, true);
    assert.equal(options.webPreferences.webSecurity, true);
    assert.equal(options.webPreferences.nodeIntegration, false);
    assert.equal(options.webPreferences.nodeIntegrationInSubFrames, false);
    assert.equal(overlay.options.resizable, false);
    assert.equal(overlay.options.alwaysOnTop, true);
  }
});

function preloadHarness({
  role = "control",
  nested = false,
  origin = "http://127.0.0.1:18765",
  domReady = false,
} = {}) {
  const channel = new EventEmitter(),
    events = new EventEmitter(),
    exposed = {},
    calls = [],
    replies = [];
  channel.invoke = (...args) => {
    calls.push(args);
    return new Promise((resolve, reject) => replies.push({ resolve, reject }));
  };
  channel.send = () => {};
  const root = {
    dataset: {},
    classes: new Set(),
    classList: {
      add(name) {
        root.classes.add(name);
      },
    },
  };
  const doc = { documentElement: domReady ? root : null };
  const win = {
    addEventListener: (name, fn, options) =>
      options?.once ? events.once(name, fn) : events.on(name, fn),
  };
  win.top = nested ? {} : win;
  vm.runInNewContext(preload, {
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
    document: doc,
    location: { origin, pathname: role === "control" ? "/control" : "/stage" },
    queueMicrotask,
    console,
  });
  return {
    channel,
    events,
    root,
    doc,
    calls,
    replies,
    exposed,
    api: exposed.pinkDesktop,
  };
}

test("preload allowlist blocks invalid inputs before IPC and sanitizes window replies", async () => {
  const h = preloadHarness();
  for (const input of [null, {}, ["close"], "maximize", "close ", 4])
    assert.equal(
      (await h.api.windowControl(input)).error.code,
      "INVALID_ARGUMENT",
    );
  assert.equal(h.calls.length, 0);
  const pending = h.api.windowControl("get-state");
  assert.deepEqual(h.calls, [
    ["pink-desktop:command", "windowControl", "get-state"],
  ]);
  h.replies
    .shift()
    .resolve({
      ok: true,
      window: { maximized: true, minimized: false, secret: "discard" },
      state: { visible: true },
    });
  assert.deepEqual(plain(await pending), {
    ok: true,
    window: { maximized: true, minimized: false },
  });
  const invalid = h.api.windowControl("minimize");
  h.replies
    .shift()
    .resolve({ ok: true, window: { maximized: "yes", minimized: false } });
  assert.equal((await invalid).ok, false);
});

test("DOM ready injects shell flags; native state is sanitized, isolated, and cleaned up", async () => {
  const h = preloadHarness(),
    observed = [];
  h.doc.documentElement = h.root;
  h.events.emit("DOMContentLoaded");
  assert.equal(h.root.classes.has("desktop-shell"), true);
  assert.equal(h.root.dataset.pinkDesktopShell, "true");
  assert.equal(h.root.dataset.pinkWindowMaximized, "false");
  h.replies
    .shift()
    .resolve({ ok: true, window: { maximized: false, minimized: false } });
  await Promise.resolve();
  const off = h.api.onWindowState((state) => {
    observed.push(plain(state));
    state.maximized = false;
  });
  await Promise.resolve();
  h.channel.emit(
    "pink-desktop:window-state",
    { unsafe: true },
    { maximized: true, minimized: false, unsafe: true },
  );
  assert.deepEqual(observed.at(-1), { maximized: true, minimized: false });
  assert.equal(h.root.dataset.pinkWindowMaximized, "true");
  h.channel.emit(
    "pink-desktop:window-state",
    {},
    { maximized: 1, minimized: false },
  );
  assert.equal(h.root.dataset.pinkWindowMaximized, "true");
  off();
  off();
  const count = observed.length;
  h.channel.emit(
    "pink-desktop:window-state",
    {},
    { maximized: false, minimized: false },
  );
  assert.equal(observed.length, count);
  assert.equal(h.root.dataset.pinkWindowMaximized, "false");
  h.events.emit("unload");
  assert.equal(h.channel.listenerCount("pink-desktop:window-state"), 0);
});

test("newer native push wins over a pending window invoke response", async () => {
  const h = preloadHarness({ domReady: true });
  const pending = h.api.windowControl("get-state");
  h.channel.emit(
    "pink-desktop:window-state",
    {},
    { maximized: true, minimized: false },
  );
  h.replies
    .shift()
    .resolve({ ok: true, window: { maximized: false, minimized: false } });
  assert.equal((await pending).window.maximized, true);
  assert.equal(h.root.dataset.pinkWindowMaximized, "true");
});

test("window bridge is absent from overlay, browser iframes and untrusted origins", () => {
  const overlay = preloadHarness({ role: "overlay" });
  assert.equal(overlay.api, undefined);
  assert.equal(overlay.exposed.pinkOverlay.windowControl, undefined);
  assert.equal(overlay.channel.listenerCount("pink-desktop:window-state"), 0);
  assert.deepEqual(preloadHarness({ nested: true }).exposed, {});
  assert.deepEqual(
    preloadHarness({ origin: "https://example.com" }).exposed,
    {},
  );
});
