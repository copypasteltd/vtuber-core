import { MochiView } from "/lib/mochi2d.js";
import { createLatestSerial } from "./latest-serial.mjs";
import { renderPolicy } from "./resource-policy.mjs";
const query = new URLSearchParams(location.search);
const key = query.get("key") ?? "";
const desktop = query.get("desktop") === "1";
let desktopZoom = Number(document.documentElement.dataset.pinkDesktopZoom) || 1;
addEventListener("pink-desktop-view-change", (event) => {
  if (!desktop || !Number.isFinite(event.detail?.zoom)) return;
  desktopZoom = event.detail.zoom;
  if (state?.layout) applyLayout(state.layout);
});
const manualClock =
  query.get("diagnostic") === "1" && query.get("manual") === "1";
const client = desktop
  ? "desktop"
  : query.get("preview") === "1"
    ? "preview"
    : query.get("obs") === "1"
      ? "obs"
      : "stage";
const actor = document.querySelector("#actor"),
  canvas = document.querySelector("#avatar"),
  status = document.querySelector("#stage-status");
document.documentElement.classList.toggle("desktop", desktop);
const studioPreview = client === "preview" && query.get("fit") === "studio";
document.documentElement.classList.toggle("studio-preview", studioPreview);
const endpoint = (path) =>
  path + (path.includes("?") ? "&" : "?") + "key=" + encodeURIComponent(key);
async function post(path, value) {
  const r = await fetch(endpoint(path), {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Pink-Key": key },
    body: JSON.stringify(value),
  });
  if (!r.ok) throw new Error("Local API " + r.status);
  return r.json();
}
let state = null,
  model = null,
  view = null,
  last = 0,
  lastCommand = null,
  lastExpression = null,
  appliedExpression = null,
  transition = null,
  loopTime = 0,
  previewEnabled = true;
const hand = [
  "ParamArmRLift",
  "ParamArmRPose",
  "ParamHandRForm",
  "ParamHandRWave",
];
let generation = 0,
  gestureActive = false;
const current = {};
let parameterInfo = new Map(),
  loadedModelId = null,
  loadSelection = null,
  resourceModeLoaded = null,
  renderTimer = null,
  renderCount = 0,
  updateCount = 0,
  motionActive = false,
  activeUntil = 0;
let policy = renderPolicy(undefined, client);
function renderVisible() {
  return desktop
    ? document.documentElement.dataset.pinkDesktopVisible !== "false"
    : client !== "preview" || document.visibilityState !== "hidden";
}
function targetRenderFps() {
  const track = state?.tracking;
  const active =
    (track && Date.now() - track.at < 800 && track.status !== "stopped") ||
    transition ||
    motionActive ||
    Date.now() < activeUntil ||
    (desktop &&
      document.documentElement.dataset.pinkDesktopLocked === "false") ||
    (!desktop && state?.layout.locked === false);
  return active ? policy.activeFps : policy.idleFps;
}
function scheduleRender(delay) {
  if (
    manualClock ||
    renderTimer !== null ||
    !model ||
    !previewEnabled ||
    !renderVisible()
  )
    return;
  renderTimer = setTimeout(
    () => {
      renderTimer = null;
      frame(performance.now());
    },
    delay ?? 1000 / targetRenderFps(),
  );
}
function wakeRender() {
  if (manualClock) return;
  if (renderTimer !== null) clearTimeout(renderTimer);
  renderTimer = null;
  if (!renderVisible()) {
    last = 0;
    return;
  }
  activeUntil = Math.max(activeUntil, Date.now() + 250);
  scheduleRender(0);
}
addEventListener("resize", wakeRender);
addEventListener("visibilitychange", wakeRender);
addEventListener("pink-desktop-visibility", wakeRender);
// Overlay state changes wake rendering through the editor only when flags actually change.
let drag = null;
async function report(phase, message = "") {
  try {
    await post("/api/report", {
      client,
      phase,
      message,
      parameters: model?.parameters.length ?? 0,
      expressions: model?.expressions.length ?? 0,
      motions: model?.motionGroups.reduce((n, g) => n + g.count, 0) ?? 0,
      modelId: loadedModelId ?? state?.model?.id,
    });
  } catch {}
}
function neutral(id) {
  return parameterInfo.get(id)?.default ?? (/Eye[LR]Open/.test(id) ? 1 : 0);
}
function zeroHand() {
  for (const id of hand) if (parameterInfo.has(id)) model.setParameter(id, 0);
}
function handoff(next, index = 0) {
  const token = ++generation;
  if (!state?.model?.handGestures) {
    model.stopMotions();
    gestureActive = false;
    transition = null;
    void beginMotion(next, token, index);
    return;
  }
  model.stopMotions();
  gestureActive = false;
  motionActive = false;
  transition = {
    token,
    time: 0,
    start: Object.fromEntries(hand.map((id) => [id, model.getParameter(id)])),
    next,
  };
}
async function beginMotion(name, token, index = 0) {
  if (token !== generation) return;
  zeroHand();
  if (name === "HandDown" && state?.model?.handGestures) return;
  const usesFace = !(
    state?.model?.handGestures &&
    ["HandToChin", "FingerHeart", "Wave"].includes(name)
  );
  if (usesFace && state?.tracking.status !== "stopped") {
    status.textContent = "此动作可能覆盖面部参数。请停止面捕后再播放动作。";
    setTimeout(() => {
      status.textContent = "";
    }, 3000);
    return;
  }
  try {
    const playback = await model.startMotion(name, index, {
      priority: 3,
      loop: false,
    });
    if (token !== generation) return;
    gestureActive = Boolean(
      state?.model?.handGestures &&
        ["HandToChin", "FingerHeart", "Wave"].includes(name),
    );
    motionActive = Boolean(playback);
    if (playback)
      playback.ended.then(() => {
        if (token !== generation) return;
        gestureActive = false;
        motionActive = false;
        zeroHand();
      });
  } catch (e) {
    status.textContent = "动作错误：" + e.message;
    report("error", e.message);
  }
}
const expressionQueue = createLatestSerial(
  async (name) => {
    if (name) await model.setExpression(name, { fadeIn: 0.35, fadeOut: 0.35 });
    else model.clearExpression({ fadeOut: 0.35 });
    appliedExpression = name;
  },
  (error) => {
    status.textContent = "表情错误：" + error.message;
  },
);
function expression(name, force = false) {
  if (name !== lastExpression) activeUntil = Date.now() + 1500;
  lastExpression = name;
  return expressionQueue.request(name, { force });
}
let previousLayoutKey = null;
function applyLayout(layout) {
  if (!layout || !model) return;
  const key = JSON.stringify([
    layout.x,
    layout.y,
    layout.scale,
    layout.locked,
    layout.crop,
    desktop ? desktopZoom : 1,
  ]);
  if (key === previousLayoutKey) return;
  previousLayoutKey = key;
  document.body.classList.toggle("editing", !layout.locked);
  if (layout.locked) drag = null;
  if (studioPreview) {
    actor.style.left = "0";
    actor.style.top = "0";
    actor.style.transform = "none";
  } else if (!desktop && !drag) {
    actor.style.left = layout.x + "%";
    actor.style.top = layout.y + "%";
    actor.style.transform = "translate(-50%,-100%) scale(" + layout.scale + ")";
  }
  if (model) {
    const height = model.canvas.top - model.canvas.bottom;
    view.setView(
      layout.crop === "half"
        ? { zoom: 1.85 * (desktop ? desktopZoom : 1), x: 0, y: height * 0.23 }
        : { zoom: desktop ? desktopZoom : 1, x: 0, y: 0 },
    );
  }
}
function receive(next) {
  state = next;
  if (
    loadedModelId &&
    (next.model?.id !== loadedModelId ||
      next.modelSelection !== loadSelection ||
      next.resourceMode !== resourceModeLoaded)
  ) {
    view?.dispose();
    location.reload();
    return;
  }
  if (!model) return;
  if (state.command.id !== lastCommand) activeUntil = Date.now() + 1500;
  applyLayout(state.layout);
  expression(state.expression);
  if (lastCommand === null) {
    lastCommand = state.command.id;
    return;
  }
  if (state.command.id !== lastCommand) {
    lastCommand = state.command.id;
    const command = state.command;
    if (command.type === "motion") handoff(command.name, command.index ?? 0);
    if (command.type === "reset") {
      ++generation;
      transition = null;
      gestureActive = false;
      motionActive = false;
      model.stopMotions();
      model.resetParameters();
      zeroHand();
      lastExpression = null;
      expression("", true);
    }
    if (command.type === "camera-stop") {
      for (const id of Object.keys(current)) delete current[id];
    }
  }
}
function advanceFrame(dt, draw) {
  loopTime += dt;
  if (model && previewEnabled) {
    const tracking = state?.tracking;
    const fresh =
      tracking &&
      Date.now() - tracking.at < 800 &&
      tracking.status !== "stopped";
    for (const id of [
      "ParamAngleX",
      "ParamAngleY",
      "ParamAngleZ",
      "ParamBodyAngleX",
      "ParamBodyAngleY",
      "ParamBodyAngleZ",
      "ParamEyeLOpen",
      "ParamEyeROpen",
      "ParamEyeBallX",
      "ParamEyeBallY",
      "ParamBrowLY",
      "ParamBrowRY",
      "ParamMouthOpenY",
      "ParamMouthForm",
    ]) {
      if (!parameterInfo.has(id)) continue;
      const info = parameterInfo.get(id);
      const target = fresh
        ? Math.max(
            info.min,
            Math.min(info.max, tracking.params[id] ?? neutral(id)),
          )
        : neutral(id);
      current[id] ??= neutral(id);
      current[id] += (target - current[id]) * (1 - Math.exp(-dt * 14));
      model.setParameter(id, current[id]);
    }
    if (parameterInfo.has("ParamBreath"))
      model.setParameter(
        "ParamBreath",
        (0.5 + 0.5 * Math.sin(loopTime * 1.65)) * 0.35,
      );
    if (state?.model?.handGestures && parameterInfo.has("ParamFloat"))
      model.setParameter("ParamFloat", Math.sin(loopTime * 1.05) * 0.15);
    if (transition) {
      const t = transition;
      t.time += dt;
      if (t.token !== generation) transition = null;
      else if (t.time < 0.8) {
        model.setParameter(hand[0], t.start[hand[0]] * (1 - t.time / 0.8));
        for (const id of hand.slice(1)) model.setParameter(id, t.start[id]);
      } else if (t.time < 1.2) {
        model.setParameter(hand[0], 0);
        for (const id of hand.slice(1))
          model.setParameter(id, t.start[id] * (1 - (t.time - 0.8) / 0.4));
      } else {
        const { name, token } = { name: t.next, token: t.token };
        transition = null;
        zeroHand();
        beginMotion(name, token);
      }
    }
    view.advance(dt, { draw });
    updateCount++;
    if (draw) renderCount++;
  }
}
function frame(now) {
  if (!manualClock && (!previewEnabled || !renderVisible())) {
    last = 0;
    return;
  }
  const elapsed = Math.min(
    0.25,
    Math.max(0, last ? (now - last) / 1000 : 1 / 60),
  );
  last = now;
  const steps = Math.max(1, Math.ceil(elapsed / (1 / 30))),
    dt = elapsed / steps;
  for (let i = 0; i < steps; i++) advanceFrame(dt, i === steps - 1);
  scheduleRender();
}
try {
  const initial = await fetch(endpoint("/api/state"));
  if (!initial.ok) throw new Error("无法读取当前角色");
  state = await initial.json();
  resourceModeLoaded = state.resourceMode;
  policy = renderPolicy(state.resourceMode, client);
  view = new MochiView(canvas, {
    autoStart: false,
    look: "off",
    background: "transparent",
    textureBudget: policy.textureBudgetMiB,
    maxPixelRatio: 1,
  });
  view.on("error", (e) => {
    status.textContent = "渲染错误：" + e.error.message;
    report("error", String(e.error));
  });
  const entry = state.model?.entryURL ?? "/model/PinkSakura.model3.json";
  loadedModelId = state.model?.id ?? "pink-sakura";
  loadSelection = state.modelSelection;
  model = await view.load(entry);
  parameterInfo = new Map(model.parameters.map((info) => [info.id, info]));
  const settings = await (await fetch(entry)).json();
  await Promise.all(
    Object.values(settings.FileReferences.Motions ?? {})
      .flat()
      .map((entry) => model.runtime.loadMotion(entry.File)),
  );
  for (const effect of [
    "idle",
    "eyeBlink",
    "look",
    "breath",
    "lipSync",
    "motionSync",
  ])
    model.setEffect(effect, false);
  model.setEffect("physics", true);
  model.setEffect("expressions", true);
  if (state) receive(state);
  view.advance(0);
  status.textContent = "";
  await report("ready");
  scheduleRender(0);
} catch (e) {
  status.textContent = "人物载入失败：" + e.message;
  report("error", e.message);
}
const events = new EventSource(endpoint("/events"));
events.onmessage = (e) => {
  try {
    receive(JSON.parse(e.data));
  } catch {}
};
events.onerror = () => {
  status.textContent = "控制连接断开，正在重连…";
};
events.onopen = () => {
  if (model) status.textContent = "";
};
actor.addEventListener("pointerdown", (e) => {
  if (desktop || studioPreview || state?.layout.locked || e.button !== 0)
    return;
  drag = { x: e.clientX, y: e.clientY, start: { ...state.layout } };
  actor.setPointerCapture(e.pointerId);
});
actor.addEventListener("pointermove", (e) => {
  if (!drag) return;
  const x = Math.max(
    0,
    Math.min(100, drag.start.x + ((e.clientX - drag.x) / innerWidth) * 100),
  );
  const y = Math.max(
    0,
    Math.min(100, drag.start.y + ((e.clientY - drag.y) / innerHeight) * 100),
  );
  actor.style.left = x + "%";
  actor.style.top = y + "%";
  drag.end = { x, y };
});
actor.addEventListener("pointerup", () => {
  if (drag?.end) post("/api/layout", drag.end).catch(() => {});
  drag = null;
});
if (desktop) {
  document.documentElement.dataset.editable = String(
    document.documentElement.dataset.pinkDesktopLocked === "false",
  );
  const observer = new MutationObserver(() => {
    document.documentElement.dataset.editable = String(
      document.documentElement.dataset.pinkDesktopLocked === "false",
    );
  });
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-pink-desktop-locked"],
  });
}
addEventListener("message", (e) => {
  if (
    e.origin === location.origin &&
    e.data?.type === "pink-preview-visibility"
  ) {
    previewEnabled = Boolean(e.data.enabled);
    wakeRender();
  }
});
function stageSnapshot() {
  if (!model) return { phase: "loading" };
  let hash = 2166136261,
    invalid = 0;
  for (const vertices of model.runtime.instance.drawableVertices)
    for (const n of vertices) {
      if (!Number.isFinite(n)) invalid++;
      hash ^= Math.round(n * 100000);
      hash = Math.imul(hash, 16777619);
    }
  return {
    phase: "ready",
    revision: state?.revision,
    geometryHash: (hash >>> 0).toString(16),
    invalid,
    params: Object.fromEntries(
      [
        "ParamAngleX",
        "ParamAngleY",
        "ParamAngleZ",
        "ParamEyeLOpen",
        "ParamEyeROpen",
        "ParamMouthOpenY",
        "ParamMouthForm",
        ...hand,
      ].map((id) => [id, model.getParameter(id)]),
    ),
    tracking: state?.tracking.status,
    layout: state?.layout,
    expression: state?.expression,
    appliedExpression,
    gestureActive,
    transitioning: Boolean(transition),
    canvas: { width: canvas.width, height: canvas.height },
    resources: {
      ...policy,
      renderCount,
      updateCount,
      targetFps: targetRenderFps(),
      visible: renderVisible(),
      textures: model.textures.map((texture) => ({
        width: texture.width,
        height: texture.height,
        originalWidth: texture.originalWidth,
        originalHeight: texture.originalHeight,
      })),
    },
  };
}
if (query.get("diagnostic") === "1")
  Object.defineProperty(window, "pinkStageDiagnostics", {
    value: stageSnapshot,
    writable: false,
    configurable: false,
  });
if (manualClock)
  Object.defineProperty(window, "pinkStagePng", {
    value: () => view.screenshot(),
    writable: false,
  });
if (manualClock)
  Object.defineProperty(window, "pinkStageAdvance", {
    value: (seconds) => {
      if (!Number.isFinite(seconds) || seconds < 0 || seconds > 0.05)
        throw new Error("Invalid test clock step");
      frame(last ? last + seconds * 1000 : performance.now() + seconds * 1000);
      return stageSnapshot();
    },
    writable: false,
  });

addEventListener("pagehide", () => {
  if (renderTimer !== null) clearTimeout(renderTimer);
  renderTimer = null;
  events.close();
  view?.dispose?.();
});
