import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { FaceMapper } from "../web/face-mapping.mjs";
import { InputDiagnostics, createRawPreview } from "../web/raw-input.mjs";
import { DEFAULT_TUNING, recoverTuning } from "../web/capture-tuning.mjs";
import { PerformanceMeter } from "../web/performance-meter.mjs";
import { mountStudioControls } from "../web/studio-controls.mjs";
import { mountModelControls } from "../web/model-controls.mjs";
import { mountLazyPreview } from "../web/lazy-preview.mjs";
import { mountStudioShell } from "../web/studio-shell.mjs";
import { fitInputSize } from "../web/resource-policy.mjs";
const source = readFileSync(
  new URL("../web/control.mjs", import.meta.url),
  "utf8",
)
  .split(String.fromCharCode(10))
  .filter((line) => !line.startsWith("import "))
  .join(String.fromCharCode(10));
function harness({ workerThrows = false } = {}) {
  const elements = new Map(),
    timeouts = new Map(),
    intervals = new Map(),
    globalEvents = new Map(),
    calls = [],
    writes = { text: 0, classes: 0 };
  let next = 1,
    now = 100,
    workers = 0,
    stops = 0;
  function element(selector) {
    if (elements.has(selector)) return elements.get(selector);
    const listeners = new Map();
    let text = "";
    const item = {
      value: selector === "#camera-select" ? "fake-device" : "",
      checked: false,
      disabled: false,
      hidden: false,
      get textContent() { return text; },
      set textContent(value) { writes.text++; text = value; },
      style: {},
      dataset: {},
      width: 1,
      height: 1,
      readyState: 3,
      currentTime: 1,
      videoWidth: 640,
      videoHeight: 480,
      selectedOptions: [{ textContent: "FAKE TEST CAMERA" }],
      classList: { toggle() { writes.classes++; }, add() {}, remove() {} },
      setAttribute() {},
      append() {},
      replaceChildren() {},
      pause() {},
      play: async () => {},
      getContext() {
        return { clearRect() {}, drawImage() {} };
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(fn);
      },
      removeEventListener(type, fn) {
        listeners.get(type)?.delete(fn);
      },
      emit(type) {
        return Promise.all([...(listeners.get(type) ?? [])].map((fn) => fn()));
      },
      contentWindow: { postMessage() {} },
    };
    elements.set(selector, item);
    return item;
  }
  const track = {
    label: "FAKE TEST CAMERA",
    stop() {
      stops++;
    },
    addEventListener() {},
    getSettings() {
      return { displaySurface: "window" };
    },
  };
  class Worker {
    constructor() {
      workers++;
      if (workerThrows) throw new Error("Synchronous worker failure");
      this.terminated = false;
    }
    postMessage(value) {
      this.lastMessage = value;
    }
    terminate() {
      this.terminated = true;
    }
  }
  const fakeFetch = async (...args) => {
    calls.push(args);
    return {
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
      blob: async () => ({}),
      headers: {
        get() {
          return null;
        },
      },
    };
  };
  const context = vm.createContext({
    FaceMapper,
    DEFAULT_TUNING,
    recoverTuning,
    PerformanceMeter,
    mountStudioControls,
    mountModelControls,
    mountLazyPreview,
    mountStudioShell,
    fitInputSize,
    InputDiagnostics,
    createRawPreview,
    URL,
    URLSearchParams,
    Map,
    Set,
    Promise,
    Math,
    Number,
    String,
    Error,
    Boolean,
    Object,
    Date,
    Worker,
    fetch: fakeFetch,
    AbortSignal,
    performance: { now: () => now },
    console,
    location: { origin: "http://127.0.0.1:18765", search: "?key=testing" },
    window: { open() {} },
    navigator: {
      mediaDevices: {
        enumerateDevices: async () => [],
        addEventListener() {},
        getUserMedia: async () => ({
          getTracks: () => [track],
          getVideoTracks: () => [track],
        }),
      },
      clipboard: { writeText: async () => {} },
    },
    document: {
      querySelector: element,
      querySelectorAll: () => [],
      createElement: () => element("created-" + next++),
      activeElement: null,
      visibilityState: "visible",
      addEventListener(type, fn) { globalEvents.set("document:" + type, fn); },
      removeEventListener(type) { globalEvents.delete("document:" + type); },
    },
    EventSource: class {
      close() {}
    },
    createImageBitmap: async () => ({ width: 640, height: 480, close() {} }),
    setInterval(fn, ms) {
      const id = next++;
      intervals.set(id, { fn, ms });
      return id;
    },
    clearInterval(id) {
      intervals.delete(id);
    },
    setTimeout(fn, ms) {
      const id = next++;
      timeouts.set(id, { fn, ms });
      return id;
    },
    clearTimeout(id) {
      timeouts.delete(id);
    },
    addEventListener(type, fn) {
      globalEvents.set(type, fn);
    },
  });
  vm.runInContext(source, context, { filename: "control-test.mjs" });
  return {
    context,
    writes,
    elements,
    element,
    timeouts,
    intervals,
    globalEvents,
    calls,
    run: (code) => vm.runInContext(code, context),
    setNow: (value) => (now = value),
    workers: () => workers,
    stops: () => stops,
  };
}
test("camera input and raw frames work while inference is still loading", async () => {
  const h = harness();
  h.element("#show-camera").checked = true;
  await h.run('startCamera("camera")');
  assert.equal(h.run("cameraActive"), true);
  assert.equal(h.run("workerReady"), false);
  await h.run("detectionTick(generation)");
  assert.equal(h.run("diagnostics.frames"), 1);
  assert.equal(h.element("#raw-input-canvas").hidden, false);
  assert.equal(h.run("detectBusy"), false);
  h.run("stopCamera()");
  assert.ok(h.stops() > 0);
  assert.equal(h.element("#raw-input-canvas").width, 1);
});
test("synchronous worker initialization failure resets promise and allows retry", async () => {
  const h = harness({ workerThrows: true });
  await assert.rejects(h.run("ensureEngine()"), /Synchronous worker failure/);
  assert.equal(h.run("readyPromise"), null);
  assert.equal(h.run("worker"), null);
  await assert.rejects(h.run("ensureEngine()"), /Synchronous worker failure/);
  assert.equal(h.workers(), 2);
});
test("stale detection errors cannot stop a newer input generation", async () => {
  const h = harness();
  await h.run('startCamera("camera")');
  h.run('worker.onmessage({data:{type:"ready",probeFaces:0}})');
  const token = h.run("generation");
  h.run("generation++");
  h.run(
    'worker.onmessage({data:{type:"error",message:"old frame",generation:' +
      token +
      "}})",
  );
  assert.equal(h.run("cameraActive"), true);
  assert.equal(h.run("workerReady"), true);
  h.run("stopCamera()");
});
test("engine timeout releases camera and reports inline instead of hanging", async () => {
  const h = harness();
  await h.run('startCamera("camera")');
  const timeout = [...h.timeouts.values()].find((x) => x.ms === 45000);
  assert.ok(timeout);
  timeout.fn();
  await Promise.resolve();
  assert.equal(h.run("cameraActive"), false);
  assert.ok(h.stops() > 0);
  assert.match(h.element("#camera-inline-status").textContent, /超时/);
  assert.equal(h.run("readyPromise"), null);
});
test("input with no frames stops after bounded timeout and clears preview", async () => {
  const h = harness();
  await h.run('startCamera("camera")');
  h.setNow(16000);
  h.run("renderDiagnostics()");
  assert.equal(h.run("cameraActive"), false);
  assert.match(h.element("#camera-inline-status").textContent, /15秒/);
  assert.equal(h.element("#raw-input-canvas").width, 1);
});
async function flush() {
  for (let i = 0; i < 16; i++) await Promise.resolve();
}
test("checkbox connects selected phone source and renders before loading any recognition engine", async () => {
  const h = harness();
  h.element("#camera-select").value = "phone:rear";
  h.element("#show-camera").checked = true;
  await h.element("#show-camera").emit("change");
  await flush();
  assert.equal(h.run("cameraActive"), true);
  assert.equal(h.run("recognitionEnabled"), false);
  assert.equal(h.workers(), 0);
  assert.ok(h.calls.some(([url]) => url.includes("/api/phone/start")));
  await h.run("detectionTick(generation)");
  assert.equal(h.element("#raw-input-view").hidden, false);
  assert.equal(h.element("#raw-input-canvas").hidden, false);
  assert.equal(h.run("diagnostics.frames"), 1);
  h.element("#show-camera").checked = false;
  await h.element("#show-camera").emit("change");
  await flush();
  assert.equal(h.run("cameraActive"), false);
  assert.equal(h.element("#raw-input-canvas").width, 1);
  assert.ok(
    h.calls.some(
      ([url, init]) =>
        url.includes("/api/command") &&
        JSON.parse(init.body).type === "camera-stop",
    ),
  );
});
test("preview can be promoted to recognition without reopening its phone source", async () => {
  const h = harness();
  h.element("#camera-select").value = "phone:rear";
  await h.run("startSelectedInput(false)");
  const starts = h.calls.filter(([url]) =>
    url.includes("/api/phone/start"),
  ).length;
  await h.run("startSelectedInput(true)");
  assert.equal(h.run("recognitionEnabled"), true);
  assert.equal(h.workers(), 1);
  assert.equal(
    h.calls.filter(([url]) => url.includes("/api/phone/start")).length,
    starts,
  );
  h.run('worker.onmessage({data:{type:"ready",probeFaces:0}})');
  await flush();
  h.element("#show-camera").checked = false;
  await h.element("#show-camera").emit("change");
  assert.equal(h.run("cameraActive"), true);
  h.run("stopCamera()");
});
test("idle controller pagehide never sends global camera-stop", async () => {
  const h = harness();
  h.globalEvents.get("pagehide")();
  await flush();
  assert.equal(
    h.calls.filter(([url]) => url.includes("/api/command")).length,
    0,
  );
});
test("active controller pagehide sends only its own input owner", async () => {
  const h = harness();
  await h.run("startPhoneWindow(false)");
  const owner = h.run("inputOwner");
  h.globalEvents.get("pagehide")();
  await flush();
  const [, init] = h.calls.find(([url]) => url.includes("/api/command"));
  assert.equal(JSON.parse(init.body).owner, owner);
});
test("targetFps limits actual detection dispatch while raw input frames still update", async () => {
  const h = harness();
  await h.run("startPhoneWindow(true)");
  h.run('worker.onmessage({data:{type:"ready",probeFaces:0}})');
  h.run("applyCaptureTuning({...DEFAULT_TUNING,targetFps:10})");
  await h.run("detectionTick(generation)");
  const first = h.run("worker.lastMessage");
  assert.equal(first.type, "detect");
  h.run("detectBusy=false");
  h.setNow(150);
  await h.run("detectionTick(generation)");
  assert.equal(h.run("diagnostics.frames"), 2);
  assert.equal(h.run("worker.lastMessage.timestamp"), 100);
  h.setNow(210);
  await h.run("detectionTick(generation)");
  assert.equal(h.run("worker.lastMessage.timestamp"), 210);
  assert.ok(h.run("performanceMeter.snapshot().skipped") >= 1);
  h.run("stopCamera()");
});

test("100 idle diagnostics ticks perform zero snapshots, sorts or repeated DOM writes", async (t) => {
  const h = harness();
  await flush();
  h.run('diagnosticsView="settings"; performanceMeter.result({computeMs:8,roundTripMs:12,faces:1}); performanceMeter.relayed(2); performanceMeter.stop(); renderDiagnostics(true)');
  let snapshots = 0, sorts = 0;
  const snapshot = PerformanceMeter.prototype.snapshot, sort = Array.prototype.sort;
  t.mock.method(PerformanceMeter.prototype, "snapshot", function (...args) {
    snapshots++; return snapshot.apply(this, args);
  });
  Array.prototype.sort = function (...args) { sorts++; return sort.apply(this, args); };
  t.after(() => { Array.prototype.sort = sort; });
  const before = { ...h.writes };
  const tick = [...h.intervals.values()].find((x) => x.ms === 500).fn;
  for (let i = 1; i <= 100; i++) { h.setNow(100 + i * 500); tick(); }
  assert.equal(snapshots, 0); assert.equal(sorts, 0);
  assert.deepEqual(h.writes, before);
});
for (const visibility of ["hidden", "visible"]) {
  test(visibility + " off-route watchdog still stops no-frame input after 15s", async () => {
    const h = harness();
    await h.run('startCamera("camera")');
    h.run('diagnosticsView="models"; document.visibilityState=' + JSON.stringify(visibility));
    const tick = [...h.intervals.values()].find((x) => x.ms === 500).fn;
    h.setNow(15100); tick(); assert.equal(h.run("cameraActive"), true);
    h.setNow(15600); tick(); assert.equal(h.run("cameraActive"), false);
    assert.ok(h.stops() > 0);
    assert.match(h.element("#camera-inline-status").textContent, /15秒/);
  });
  test(visibility + " off-route watchdog still stops busy engine after 12s", async () => {
    const h = harness();
    await h.run('startCamera("camera")');
    h.run('worker.onmessage({data:{type:"ready",probeFaces:0}}); diagnosticsView="models"; document.visibilityState=' + JSON.stringify(visibility));
    h.run('detectBusy=true; busySince=100');
    const tick = [...h.intervals.values()].find((x) => x.ms === 500).fn;
    h.setNow(12100); tick(); assert.equal(h.run("cameraActive"), true);
    h.setNow(12600); tick(); assert.equal(h.run("cameraActive"), false);
    assert.match(h.element("#camera-inline-status").textContent, /12秒/);
    assert.match(h.element("#diag-engine").textContent, /失败/);
  });
}
test("hidden off-route heartbeat renews owner and navigation refreshes deferred diagnostics", async () => {
  const h = harness(); await flush();
  h.run('document.visibilityState="hidden"; diagnosticsView="models"; ownedInput=true; cameraActive=true');
  const heartbeat = [...h.intervals.values()].find((x) => x.ms === 10000).fn;
  heartbeat(); await flush();
  const [, init] = h.calls.find(([url]) => url.includes("/api/input/start"));
  assert.equal(JSON.parse(init.body).owner, h.run("inputOwner"));
  const before = h.element("#diag-source").textContent;
  h.run('diagnostics.source="deferred source"; renderDiagnostics()');
  assert.equal(h.element("#diag-source").textContent, before);
  h.run('document.visibilityState="visible"');
  h.globalEvents.get("document:visibilitychange")();
  assert.equal(h.element("#diag-source").textContent, "deferred source");
  h.run('diagnostics.source="route source"; studioShell.navigate("input")');
  assert.equal(h.element("#diag-source").textContent, "route source");
  h.run("stopCamera()");
});

test("100 active hidden or off-route ticks defer snapshots and diagnostics DOM", async (t) => {
  const h = harness(); await flush();
  let snapshots = 0;
  const snapshot = PerformanceMeter.prototype.snapshot;
  t.mock.method(PerformanceMeter.prototype, "snapshot", function (...args) { snapshots++; return snapshot.apply(this, args); });
  const tick = [...h.intervals.values()].find((x) => x.ms === 500).fn;
  const before = { ...h.writes };
  for (let i = 1; i <= 100; i++) {
    h.setNow(100 + i * 500);
    h.run('cameraActive=true; diagnostics.frames=1; diagnostics.lastFrameAt=performance.now(); document.visibilityState=' +
      JSON.stringify(i % 2 ? "hidden" : "visible") + '; diagnosticsView=' + JSON.stringify(i % 2 ? "input" : "models"));
    h.run('performanceMeter.result({computeMs:8,roundTripMs:12,faces:1}); renderDiagnostics()');
    tick();
  }
  assert.equal(snapshots, 0); assert.deepEqual(h.writes, before);
});
