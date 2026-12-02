import { FaceMapper } from "./face-mapping.mjs";
import { InputDiagnostics, createRawPreview } from "./raw-input.mjs";
import { DEFAULT_TUNING, recoverTuning } from "./capture-tuning.mjs";
import { PerformanceMeter } from "./performance-meter.mjs";
import { mountStudioControls } from "./studio-controls.mjs";
import { mountModelControls } from "./model-controls.mjs";
import { mountLazyPreview } from "./lazy-preview.mjs";
import { fitInputSize } from "./resource-policy.mjs";
import { mountStudioShell } from "./studio-shell.mjs";
const $ = (s) => document.querySelector(s);
const key = new URLSearchParams(location.search).get("key") ?? "";
const api = (path) =>
  path + (path.includes("?") ? "&" : "?") + "key=" + encodeURIComponent(key);
const stageURL = new URL("/stage", location.origin);
stageURL.searchParams.set("key", key);
stageURL.searchParams.set("obs", "1");
const previewURL = new URL(stageURL);
previewURL.searchParams.delete("obs");
previewURL.searchParams.set("preview", "1");
previewURL.searchParams.set("fit","studio");
const lazyPreview = mountLazyPreview({
  frame: $("#preview"),
  toggle: $("#preview-toggle"),
  placeholder: $("#preview-loading"),
  url: previewURL.href,
  doc: document,
});
$("#stage-url").textContent =
  "本机舞台地址已隐藏 · 点击「复制舞台地址」用于 OBS";
let state = null,
  stream = null,
  worker = null,
  readyPromise = null,
  workerReady = false,
  workerResolve = null,
  workerReject = null,
  detectBusy = false,
  cameraActive = false,
  starting = false,
  generation = 0,
  timer = null,
  lastVideoTime = -1,
  lastSend = 0,
  simulating = false,
  simTimer = null,
  inputMode = "camera",
  phoneErrors = 0,
  recognitionEnabled = true,
  ownedInput = false;
let captureTuning = { ...DEFAULT_TUNING },
  studio = null,
  modelControls = null,
  studioShell = null,
  lastDetectAt = -Infinity;
const mapper = new FaceMapper(captureTuning);
const performanceMeter = new PerformanceMeter(() => performance.now());
function applyCaptureTuning(value) {
  const next = recoverTuning(value);
  if (JSON.stringify(next) === JSON.stringify(captureTuning)) return;
  captureTuning = next;
  mapper.setTuning(next);
  studio?.updateTuning(next);
}
let rates = [],
  desktopState = null;
let inputPending = false,
  busySince = 0,
  startupTimeout = null,
  engineTimeout = null,
  engineFailure = null,
  lastBitmapSequence = 0,
  inputStartedAt = 0,
  lastDiagnosticsAt = -Infinity,
  diagnosticsDirty = true,
  diagnosticsView = "studio",
  lastPerformanceVisual = "",
  lastPhoneFrame = 0;
const diagnostics = new InputDiagnostics();
const controlIdentity =
  "control-" +
  Date.now().toString(36) +
  "-" +
  Math.random().toString(36).slice(2);
let inputOwner = controlIdentity + ":idle",
  inputStop = Promise.resolve(),
  trackingSequence = 0,
  trackingBusy = false;
const rawPreview = createRawPreview({
  canvas: $("#raw-input-canvas"),
  container: $("#raw-input-view"),
  empty: $("#raw-input-empty"),
  toggle: $("#show-camera"),
  mirror: $("#mirror-camera"),
  collectPixelStats:
    new URLSearchParams(location.search).get("previewCheck") === "1",
});
function readableInputError(text) {
  const value = String(text ?? "");
  if (value.includes("Phone ADB offline or unauthorized"))
    return "手机USB连接未就绪或调试未授权，请连接手机并允许 USB 调试。";
  if (value.includes("Phone rear preview failed to start"))
    return "后摄预览启动失败，请检查USB调试、手机摄像头占用或锁屏。";
  if (value.includes("Phone input is stopping"))
    return "上一次手机输入正在停止，请稍候再点击启动。";
  if (value.includes("Phone preview missing or ambiguous"))
    return "未找到唯一的手机后摄窗口。请先运行“开启手机后摄.cmd”，确认只有一个后摄预览窗口，再重试。";
  if (value.includes("Phone preview is minimized"))
    return "手机后摄预览已最小化，请恢复该窗口后重新启动面捕。";
  if (value.includes("Phone preview input ended"))
    return "手机后摄预览已关闭，请重新开启后摄预览。";
  if (value.includes("Cannot start phone preview helper"))
    return "无法启动手机送帧进程，请检查本机Python与后摄窗口。";
  if (value.includes("Could not start video source"))
    return "视频设备无法启动，可能被占用或捕获后端不兼容。手机后摄请用“手机后摄窗口面捕 · 本机送帧”。";
  if (value.includes("Permission denied") || value.includes("NotAllowedError"))
    return "视频输入权限被拒绝，请允许相机权限后重试。";
  return value;
}

function inline(text, error = false) {
  const status = $("#camera-inline-status");
  if (status.textContent !== text) status.textContent = text;
  if (status.dataset.error !== String(error)) {
    status.dataset.error = String(error);
    status.classList.toggle("error", error);
  }
}
function resetInputDiagnostics(mode, source) {
  diagnostics.begin(mode, source);
  lastPhoneFrame = 0;
  rawPreview.clear();
  engineFailure = null;
  lastBitmapSequence = 0;
  inputPending = false;
  busySince = 0;
  lastSend = 0;
  rates = [];
  performanceMeter.reset();
  lastDetectAt = -Infinity;
  trackingSequence = 0;
  trackingBusy = false;
  renderDiagnostics(true);
}
// Safety checks are independent of diagnostics visibility and render throttling.
function checkInputWatchdog(now) {
  if (!cameraActive) return;
  if (!diagnostics.frames && now - inputStartedAt > 15000) {
    stopCamera("输入已打开但15秒内没有收到任何画面，请确认正确的视频输入。", true);
    return;
  }
  if (detectBusy && now - busySince > 12000) {
    failEngine(new Error("识别超过12秒未返回。已停止输入，请检查本地引擎后重试。"));
    return;
  }
  if (!diagnostics.frames && now - inputStartedAt > 8000)
    inline("输入已打开，但8秒内没有收到画面。请检查所选设备或手机预览；15秒仍无画面将自动停止。", true);
  if (diagnostics.frames && now - diagnostics.lastFrameAt > 2000)
    inline("视频设备已打开，但最近没有新画面。请检查原始输入是否黑屏、冻结，或手机预览是否最小化。", true);
}
function renderDiagnostics(force = false, changed = true) {
  const now = performance.now();
  checkInputWatchdog(now);
  if (changed) diagnosticsDirty = true;
  if (!force) {
    if (document.visibilityState === "hidden") return;
    if (diagnosticsView !== "input" && diagnosticsView !== "settings") return;
    if (!diagnosticsDirty && !cameraActive && !starting) return;
    if (now - lastDiagnosticsAt < 400) return;
  }
  lastDiagnosticsAt = now;
  diagnosticsDirty = false;
  if (force || diagnosticsView === "settings") {
    const snapshot = performanceMeter.snapshot();
    const visual = JSON.stringify(snapshot);
    if (visual !== lastPerformanceVisual) {
      lastPerformanceVisual = visual;
      studio?.performance(snapshot);
    }
  }
  if (!force && diagnosticsView !== "input") return;
  const d = diagnostics.snapshot();
  const show = (selector, text) => {
    const target = $(selector);
    if (target.textContent !== text) target.textContent = text;
  };
  show("#diag-source", d.source);
  show("#diag-input", d.frames
    ? d.width + " × " + d.height + " · " + d.frames + " 帧 · " +
      (d.phase === "stopped" || d.phase === "error" ? "已停止"
        : d.frameAge > 1500 ? "画面已停滞" : Math.round(d.frameAge) + " ms前收到")
    : "尚未收到帧");
  show("#diag-engine", d.engine);
  show("#diag-faces", d.faces === null ? "等待识别结果"
    : d.faces ? "检测到 " + d.faces + " 张脸 · " + d.results + " 次识别"
    : "未检测到脸 · " + d.results + " 次识别");
  show("#diag-relay", d.relayAge === null ? "尚未发送"
    : d.relayAge > 1500 ? "最后成功发送 " + Math.round(d.relayAge / 1000) + " 秒前"
    : "参数已发送至人物舞台");
}
const diagnosticsTimer = setInterval(() => renderDiagnostics(false, false), 500);
const onDiagnosticsVisibility = () => {
  if (document.visibilityState !== "hidden") renderDiagnostics(true);
};
document.addEventListener?.("visibilitychange", onDiagnosticsVisibility);
function message(text, error = false) {
  $("#message").textContent = text;
  $(".feedback").classList.toggle("error", error);
}
async function post(path, value) {
  const response = await fetch(api(path), {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Pink-Key": key },
    body: JSON.stringify({ ...value, owner: value.owner ?? inputOwner }),
    signal: AbortSignal.timeout(10000),
  });
  const result = await response.json();
  if (!response.ok)
    throw new Error(result.error ?? "Local API " + response.status);
  return result;
}
const sessionHeartbeat = setInterval(() => {
  if (!ownedInput || (!cameraActive && !simulating)) return;
  const owner = inputOwner;
  post("/api/input/start", { owner }).catch((error) => {
    if (owner === inputOwner && ownedInput)
      inline("输入会话续期失败，请停止后重试：" + error.message, true);
  });
}, 10000);
const sendTracking = async (value) => {
  const token = generation,
    owner = inputOwner,
    sendStarted = performance.now();
  if (trackingBusy) return;
  trackingBusy = true;
  try {
    await post("/api/tracking", {
      ...value,
      owner,
      sequence: ++trackingSequence,
    });
    if (token === generation) {
      diagnostics.relayed();
      performanceMeter.relayed(performance.now() - sendStarted);
    }
  } catch (e) {
    if (token === generation) {
      inline("识别已有结果，但参数传递失败：" + e.message, true);
      message("控制连接错误：" + e.message, true);
    }
  } finally {
    if (token === generation) trackingBusy = false;
  }
};
function cameraUI() {
  const active = cameraActive || starting;
  $("#start-camera").disabled =
    starting || (cameraActive && recognitionEnabled);
  $("#start-phone").disabled = starting || (cameraActive && recognitionEnabled);
  $("#start-window").disabled = active;
  $("#stop-camera").disabled = !active;
  $("#camera-select").disabled = active;
  $("#calibrate").disabled =
    !cameraActive || !recognitionEnabled || !workerReady;
  $("#preview-reconnect").disabled = starting;
  $("#raw-input-view").setAttribute(
    "aria-busy",
    String(starting || (cameraActive && !diagnostics.frames)),
  );
  $("#privacy-pill").textContent = starting
    ? "准备中"
    : cameraActive
      ? recognitionEnabled
        ? "本机面捕中"
        : "仅原始预览"
      : "未开启";
  $("#privacy-pill").classList.toggle("active", active);
  $("#live-dot").classList.toggle("camera", active);
  $("#overall-status").textContent = starting
    ? "正在准备本地面捕"
    : cameraActive
      ? recognitionEnabled
        ? "本机面捕 · 不录制"
        : "原始画面预览 · 未运行面捕"
      : "本地控制台 · 相机未开启";
}
async function listCameras() {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const selected = $("#camera-select").value;
    const inputs = devices.filter((x) => x.kind === "videoinput");
    $("#camera-select").replaceChildren();
    const phone = document.createElement("option");
    phone.value = "phone:rear";
    phone.textContent = "Android 后置摄像头 · USB / ADB";
    $("#camera-select").append(phone);
    if (!inputs.length) {
      const option = document.createElement("option");
      option.value = "";
      option.textContent = "未发现摄像头 · 请连接或桥接后刷新";
      $("#camera-select").append(option);
    } else
      for (const [i, device] of inputs.entries()) {
        const option = document.createElement("option");
        option.value = device.deviceId;
        option.textContent =
          device.label || "摄像头 " + (i + 1) + "（授权后显示名称）";
        $("#camera-select").append(option);
      }
    if (selected === "phone:rear") $("#camera-select").value = "phone:rear";
    else if (inputs.some((x) => x.deviceId === selected))
      $("#camera-select").value = selected;
    $("#camera-device-note").textContent = inputs.length
      ? "已发现 " +
        inputs.length +
        " 路Windows设备，另有USB小米后摄。勾选下方原始预览即可连接所选来源，不需要先开启面捕。"
      : "未发现Windows设备；仍可使用列表中的USB小米后摄。勾选原始预览即可连接，不需要虚拟摄像头驱动。";
  } catch (e) {
    message("无法读取摄像头列表：" + e.message, true);
  }
}
function failEngine(error) {
  clearTimeout(engineTimeout);
  engineTimeout = null;
  const reject = workerReject;
  workerReject = null;
  workerResolve = null;
  workerReady = false;
  readyPromise = null;
  detectBusy = false;
  busySince = 0;
  worker?.terminate();
  worker = null;
  engineFailure = error;
  diagnostics.engine = "失败：" + error.message;
  $("#engine-state").textContent = "本地识别引擎失败：" + error.message;
  reject?.(error);
  if ((cameraActive || starting) && recognitionEnabled)
    stopCamera("识别失败，已释放输入：" + error.message, true);
  else inline("本地识别引擎失败：" + error.message, true);
  renderDiagnostics(true);
}
function ensureEngine() {
  if (workerReady) {
    diagnostics.engine = "就绪 · 本机Worker";
    renderDiagnostics(true);
    return Promise.resolve();
  }
  if (readyPromise) {
    diagnostics.engine = "本地模型 / WASM 载入中";
    renderDiagnostics(true);
    return readyPromise;
  }
  engineFailure = null;
  diagnostics.engine = "本地模型 / WASM 载入中";
  renderDiagnostics(true);
  $("#engine-state").textContent = "正在本机载入模型与WASM…";
  const promise = new Promise((resolve, reject) => {
    workerResolve = resolve;
    workerReject = reject;
  });
  readyPromise = promise;
  try {
    const instance = new Worker("/web/face-worker.mjs");
    worker = instance;
    engineTimeout = setTimeout(() => {
      if (worker === instance && !workerReady)
        failEngine(new Error("本地引擎初始化超时（45秒），请检查模型资源。"));
    }, 45000);
    instance.onmessage = (event) => {
      if (worker !== instance) return;
      const data = event.data;
      if (data.type === "ready") {
        clearTimeout(engineTimeout);
        engineTimeout = null;
        workerReady = true;
        diagnostics.engine = "就绪 · 本机Worker";
        $("#engine-state").textContent =
          "本地引擎就绪 · 空白帧检测 " + data.probeFaces + " 张脸";
        const done = workerResolve;
        workerResolve = null;
        workerReject = null;
        done?.();
        renderDiagnostics(true);
        cameraUI();
        return;
      }
      if (data.type === "error") {
        if (data.generation !== undefined && data.generation !== generation)
          return;
        failEngine(new Error(data.message));
        return;
      }
      if (data.type === "result") {
        if (data.generation !== generation) return;
        const roundTripMs = busySince ? performance.now() - busySince : 0;
        detectBusy = false;
        busySince = 0;
        if (!cameraActive || !recognitionEnabled) return;
        const now = performance.now();
        const faces = data.result?.faceLandmarks?.length ?? 0;
        const mapped = mapper.map(data.result, now);
        diagnostics.result(faces);
        performanceMeter.result({
          faces,
          computeMs: data.computeMs,
          roundTripMs,
        });
        $("#calibration-progress").textContent = mapped.calibration
          ? "校准 " +
            Math.round(mapped.calibration.progress * 100) +
            "% · " +
            mapped.calibration.samples +
            "/20 样本 · 正视镜头保持中性"
          : mapped.calibrated
            ? "中性脸已校准 · 本次会话有效"
            : "尚未校准 · 建议正视镜头点击校准";
        rates.push(now);
        rates = rates.filter((x) => now - x < 1500);
        $("#inference-rate").textContent =
          (rates.length > 1
            ? (((rates.length - 1) * 1000) / (now - rates[0])).toFixed(0)
            : "—") + " fps";
        $("#tracking-state").textContent =
          mapped.tracking === "tracking"
            ? mapped.calibrated
              ? "已校准 · 正在追踪"
              : "正在追踪 · 建议校准"
            : mapped.tracking === "calibrating"
              ? "校准中 · 请正视镜头"
              : "未检测到人脸 · 正在回中性";
        if (faces)
          inline(
            mapped.calibrated
              ? "输入和识别正常，面部参数正在驱动人物。"
              : "已检测到人脸。请正视镜头，点击“校准中性脸”。",
          );
        else
          inline(
            "已收到画面且识别在运行，但没有检测到人脸。打开原始输入，确认不是虚拟摄像头占位图、黑屏或其他窗口。",
          );
        for (const [selector, id] of [
          ["#eye-left", "ParamEyeLOpen"],
          ["#eye-right", "ParamEyeROpen"],
          ["#mouth", "ParamMouthOpenY"],
        ])
          $(selector).value = mapped.params[id];
        if (now - lastSend >= 35) {
          lastSend = now;
          sendTracking({ params: mapped.params, status: mapped.tracking });
        }
        renderDiagnostics();
      }
    };
    instance.onerror = (event) => {
      event.preventDefault?.();
      if (worker === instance)
        failEngine(new Error(event.message || "Worker执行异常"));
    };
    instance.postMessage({ type: "init" });
  } catch (error) {
    failEngine(error);
  }
  return promise;
}
async function detectionTick(token) {
  if (!cameraActive || token !== generation || inputPending) return;
  // Keep preview/input checks running even while inference starts or is busy.
  inputPending = true;
  const previewNeeded =
    rawPreview.enabled() && document.visibilityState !== "hidden";
  const inferenceDue =
    recognitionEnabled &&
    workerReady &&
    !detectBusy &&
    performance.now() - lastDetectAt >= 1000 / captureTuning.targetFps;
  let bitmap = null;
  try {
    if (inputMode === "phone") {
      const response = await fetch(
        api("/api/phone/frame?after=" + lastPhoneFrame),
        {
          headers: { "X-Pink-Key": key },
          signal: AbortSignal.timeout(4000),
        },
      );
      if (token !== generation) return;
      if (response.status === 204) return;
      if (!response.ok) {
        const detail = await response.json();
        if (token !== generation || !cameraActive) return;
        diagnostics.note = readableInputError(
          detail.error || "等待手机窗口画面",
        );
        inline(
          detail.pending
            ? "正在打开手机后摄，请稍候…"
            : "手机输入尚未就绪：" + diagnostics.note,
          !detail.pending,
        );
        if (!detail.pending && ++phoneErrors > 35)
          throw new Error(diagnostics.note);
        return;
      }
      const sequence = Number(response.headers.get("X-Pink-Frame"));
      if (Number.isSafeInteger(sequence) && sequence > 0) {
        phoneErrors = 0;
        if (sequence <= lastPhoneFrame) {
          await response.body?.cancel();
          return;
        }
        lastPhoneFrame = sequence;
      }
      if (!previewNeeded && !inferenceDue && diagnostics.width) {
        diagnostics.frame(diagnostics.width, diagnostics.height);
        performanceMeter.frame();
        if (recognitionEnabled) performanceMeter.skip();
        await response.body?.cancel();
        return;
      }
      bitmap = await createImageBitmap(await response.blob());
      if (token !== generation || !cameraActive) return;
      phoneErrors = 0;
    } else {
      const video = $("#camera-video");
      if (video.readyState < 2 || video.currentTime === lastVideoTime) return;
      lastVideoTime = video.currentTime;
      const size = fitInputSize(video.videoWidth, video.videoHeight);
      if (!size) return;
      if (!previewNeeded && !inferenceDue) {
        diagnostics.frame(size.width, size.height);
        performanceMeter.frame();
        if (recognitionEnabled) performanceMeter.skip();
        return;
      }
      bitmap = await createImageBitmap(video, {
        resizeWidth: size.width,
        resizeHeight: size.height,
        resizeQuality: "low",
      });
    }
    if (token !== generation || !cameraActive) return;
    diagnostics.frame(bitmap.width, bitmap.height);
    performanceMeter.frame();
    lastBitmapSequence++;
    if (previewNeeded) rawPreview.draw(bitmap);
    renderDiagnostics();
    if (!recognitionEnabled) {
      inline(
        "已连接视频输入，正在显示原始画面；未开启面捕识别。确认画面后可点“开启所选输入面捕”。",
      );
      return;
    }
    if (!workerReady || detectBusy) {
      performanceMeter.skip();
      return;
    }
    const detectionNow = performance.now();
    if (detectionNow - lastDetectAt < 1000 / captureTuning.targetFps) {
      performanceMeter.skip();
      return;
    }
    lastDetectAt = detectionNow;
    detectBusy = true;
    busySince = performance.now();
    worker.postMessage(
      {
        type: "detect",
        bitmap,
        timestamp: performance.now(),
        generation: token,
      },
      [bitmap],
    );
    bitmap = null;
  } catch (error) {
    if (token === generation)
      stopCamera("输入画面读取失败：" + error.message, true);
  } finally {
    bitmap?.close();
    if (token === generation) inputPending = false;
  }
}
function beginInputLoop(token, interval) {
  clearTimeout(startupTimeout);
  startupTimeout = null;
  cameraActive = true;
  inputStartedAt = performance.now();
  starting = false;
  mapper.reset();
  lastVideoTime = -1;
  lastPhoneFrame = 0;
  detectBusy = false;
  inputPending = false;
  phoneErrors = 0;
  timer = setInterval(() => detectionTick(token), interval);
  cameraUI();
  if (!recognitionEnabled) {
    diagnostics.engine = "未启动 · 仅看原始画面";
    $("#tracking-state").textContent = "原始输入预览中 · 未开启面捕";
    cameraUI();
    renderDiagnostics();
    inline("视频源连接中，请等待原始画面；未运行面捕识别。");
    return;
  }
  inline("输入已启动，等待首帧；本地识别引擎准备中。可打开原始输入确认画面。");
  ensureEngine()
    .then(() => {
      if (token === generation && cameraActive)
        inline("识别引擎已就绪，等待检测结果。请查看原始输入。");
    })
    .catch(() => {});
}
function enableRecognition() {
  if (!cameraActive || starting) return;
  recognitionEnabled = true;
  mapper.reset();
  diagnostics.engine = workerReady
    ? "就绪 · 本机Worker"
    : "正在载入本地面捕引擎";
  cameraUI();
  ensureEngine()
    .then(() => {
      if (cameraActive && recognitionEnabled) {
        cameraUI();
        inline("面捕已接入当前画面，请正视镜头后校准。");
      }
    })
    .catch(() => {});
}
async function startSelectedInput(recognize = false) {
  if (starting) return;
  if (cameraActive) {
    if (recognize) enableRecognition();
    return;
  }
  const source = $("#camera-select").value;
  if (source === "phone:rear") return startPhoneWindow(recognize);
  return startCamera("camera", recognize);
}

function armStartupTimeout(token) {
  clearTimeout(startupTimeout);
  startupTimeout = setTimeout(() => {
    if (token === generation && starting)
      stopCamera(
        "输入启动超时。请检查相机授权、设备占用或手机预览窗口，再重试。",
        true,
      );
  }, 30000);
}
async function startCamera(mode = "camera", recognize = true) {
  if (cameraActive || starting) return;
  if (simulating) stopSimulation();
  recognitionEnabled = recognize;
  ownedInput = true;
  rawPreview.setEnabled(true);
  if (simulating) stopSimulation();
  const token = ++generation;
  inputOwner = controlIdentity + ":" + token;
  inputMode = mode;
  starting = true;
  const selected =
    $("#camera-select").selectedOptions[0]?.textContent ?? "系统默认摄像头";
  resetInputDiagnostics(
    mode,
    mode === "window" ? "指定手机窗口（WGC备用）" : selected,
  );
  cameraUI();
  armStartupTimeout(token);
  inline(
    mode === "window"
      ? "等待手机窗口授权。此WGC路径在本机可能不可用。"
      : "正在申请所选摄像头的视频权限，不采集音频。允许后应先看到输入帧。 ",
  );
  message("正在打开视频输入。启动与错误信息显示在摄像头区域下方。");
  try {
    const id = $("#camera-select").value;
    const acquired =
      mode === "window"
        ? await navigator.mediaDevices.getDisplayMedia({
            audio: false,
            video: window.pinkDesktop ? true : { displaySurface: "window" },
          })
        : await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: {
              ...(id ? { deviceId: { exact: id } } : {}),
              width: { ideal: 640 },
              height: { ideal: 480 },
              frameRate: { ideal: 30, max: 30 },
            },
          });
    if (token !== generation) {
      acquired.getTracks().forEach((t) => t.stop());
      return;
    }
    if (
      mode === "window" &&
      acquired.getVideoTracks()[0]?.getSettings().displaySurface !== "window"
    ) {
      acquired.getTracks().forEach((t) => t.stop());
      throw new Error("只允许指定手机窗口，不捕捉整屏或标签页");
    }
    stream = acquired;
    const track = stream.getVideoTracks()[0];
    diagnostics.source =
      mode === "window" ? "指定手机窗口（WGC）" : track?.label || selected;
    for (const item of stream.getTracks())
      item.addEventListener(
        "ended",
        () => {
          if (token === generation && (cameraActive || starting))
            stopCamera("输入设备已断开，请重新连接后启动。", true);
        },
        { once: true },
      );
    const video = $("#camera-video");
    video.srcObject = stream;
    await video.play();
    if (token !== generation) {
      acquired.getTracks().forEach((t) => t.stop());
      return;
    }
    await inputStop;
    if (token !== generation) {
      acquired.getTracks().forEach((t) => t.stop());
      return;
    }
    const claimOwner = inputOwner;
    await post("/api/input/start", { owner: claimOwner });
    if (token !== generation) {
      acquired.getTracks().forEach((t) => t.stop());
      post("/api/command", { type: "camera-stop", owner: claimOwner }).catch(
        () => {},
      );
      return;
    }
    beginInputLoop(token, 40);
    listCameras();
  } catch (error) {
    if (token === generation)
      stopCamera("无法开启输入：" + error.message, true);
  }
}
async function startPhoneWindow(recognize = true) {
  if (cameraActive || starting) return;
  if (simulating) stopSimulation();
  recognitionEnabled = recognize;
  ownedInput = true;
  $("#camera-select").value = "phone:rear";
  rawPreview.setEnabled(true);
  if (simulating) stopSimulation();
  const token = ++generation;
  const owner = (inputOwner = controlIdentity + ":" + token);
  starting = true;
  inputMode = "phone";
  resetInputDiagnostics("phone", "小米后摄 · 指定scrcpy窗口");
  cameraUI();
  armStartupTimeout(token);
  inline(
    "正在启动小米后置摄像头并连接画面。请保持USB连接，允许后摄预览打开，不录制音视频。",
  );
  try {
    await inputStop;
    if (token !== generation) return;
    await post("/api/phone/start", { owner });
    if (token !== generation) {
      post("/api/phone/stop", { owner }).catch(() => {});
      return;
    }
    beginInputLoop(token, 66);
  } catch (error) {
    if (token === generation)
      stopCamera("手机后摄输入启动失败：" + error.message, true);
  }
}
function stopCamera(
  reason = "已停止输入，视频轨道与送帧进程已释放。",
  error = false,
) {
  reason = readableInputError(reason);
  const hadInput = ownedInput,
    stoppedOwner = inputOwner;
  ownedInput = false;
  generation++;
  clearInterval(timer);
  timer = null;
  clearTimeout(startupTimeout);
  startupTimeout = null;
  clearTimeout(engineTimeout);
  engineTimeout = null;
  workerReject?.(new Error("Input stopped"));
  workerReject = null;
  workerResolve = null;
  worker?.terminate();
  worker = null;
  workerReady = false;
  readyPromise = null;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  $("#camera-video").pause();
  $("#camera-video").srcObject = null;
  cameraActive = false;
  starting = false;
  detectBusy = false;
  inputPending = false;
  busySince = 0;
  mapper.reset();
  rawPreview.clear();
  performanceMeter.stop();
  diagnostics.stop(reason, error);
  $("#tracking-state").textContent = error
    ? "输入已停止 · 请看下方错误"
    : "输入已停止";
  $("#inference-rate").textContent = "— fps";
  cameraUI();
  renderDiagnostics(true);
  inline(reason, error);
  message(reason, error);
  if (hadInput)
    inputStop = post("/api/command", {
      type: "camera-stop",
      owner: stoppedOwner,
    }).catch(() => {});
}
const labels = {
  Smile: "微笑",
  SoftSmile: "浅笑",
  WinkLeft: "左 Wink",
  WinkRight: "右 Wink",
  Surprised: "惊讶",
  Smug: "得意",
  Angry: "轻怒",
  Sleepy: "困倦",
};
let renderedModelCapabilities = "";
function renderModelCapabilities(value) {
  const caps = value ?? {
    id: "pink-sakura",
    name: "Pink Sakura",
    expressions: Object.keys(labels),
    motions: [],
    handGestures: true,
  };
  const signature = JSON.stringify([
    caps.id,
    caps.expressions,
    caps.handGestures,
  ]);
  if (signature === renderedModelCapabilities) return;
  renderedModelCapabilities = signature;
  $("#expressions").replaceChildren();
  for (const name of caps.expressions) {
    const button = document.createElement("button");
    button.textContent = labels[name] ?? name;
    button.dataset.expression = name;
    button.addEventListener("click", () =>
      post("/api/command", {
        type: "expression",
        name: state?.expression === name ? "" : name,
      }).catch((error) => message(error.message, true)),
    );
    $("#expressions").append(button);
  }
  for (const button of document.querySelectorAll("[data-motion]"))
    button.hidden = !caps.handGestures;
  $("#model-label").textContent = caps.name;
  $("#model-param-count").textContent = "角色参数待载入";
  $("#model-attribution").textContent = caps.license ?? "请遵守角色作者许可";
}
let lastControlVisual = "";
function updateState(next) {
  state = next;
  studioShell?.updateState(next);
  const visual = JSON.stringify([
    next.layout,
    next.expression,
    next.stageReports,
    next.model?.id,
    next.modelSelection,
    next.captureTuning,
    next.resourceMode,
    lazyPreview.loaded(),
  ]);
  if (visual === lastControlVisual) return;
  lastControlVisual = visual;
  if (document.activeElement !== $("#resource-mode"))
    $("#resource-mode").value = next.resourceMode ?? "low";
  renderModelCapabilities(next.model);
  modelControls?.updateState(next);
  applyCaptureTuning(next.captureTuning);
  studio?.updateTuning(captureTuning);
  for (const button of document.querySelectorAll("[data-expression]"))
    button.classList.toggle(
      "active",
      button.dataset.expression === state.expression,
    );
  for (const [id, value] of [
    ["x", state.layout.x],
    ["y", state.layout.y],
    ["scale", Math.round(state.layout.scale * 100)],
  ]) {
    if (document.activeElement !== $("#layout-" + id))
      $("#layout-" + id).value = value;
    $("#layout-" + id + "-value").textContent = Math.round(value) + "%";
    $("#layout-" + id).disabled = state.layout.locked;
  }
  $("#crop").value = state.layout.crop;
  $("#crop").disabled = state.layout.locked;
  $("#layout-lock").textContent = state.layout.locked ? "解锁构图" : "锁定构图";
  $("#layout-lock").setAttribute("aria-pressed", String(state.layout.locked));
  for (const b of document.querySelectorAll("[data-preset]"))
    b.disabled = state.layout.locked;
  const stage = lazyPreview.loaded()
    ? state.stageReports.preview
    : (state.stageReports.desktop ?? state.stageReports.obs);
  if (stage?.phase === "ready") {
    $("#stage-state").textContent =
      (state.model?.name ?? "角色") + " 已载入 · 透明舞台就绪";
    $("#model-param-count").textContent = stage.parameters + " PARAM";
    $("#stage-dot").classList.add("online");
    $("#preview-loading").hidden = lazyPreview.loaded();
  } else if (stage?.phase === "error") {
    $("#stage-state").textContent = "人物渲染异常";
    $("#preview-loading").textContent = stage.message;
  }
}
const events = new EventSource(api("/events"));
events.onmessage = (e) => {
  try {
    updateState(JSON.parse(e.data));
  } catch {}
};
events.onerror = () => message("本地控制连接断开，正在重连。", true);
$("#start-camera").addEventListener("click", () => startSelectedInput(true));
$("#start-phone").addEventListener("click", () => {
  if (cameraActive && inputMode !== "phone") {
    inline("请先停止当前输入，再切换手机后摄。", true);
    return;
  }
  $("#camera-select").value = "phone:rear";
  if (cameraActive) enableRecognition();
  else startPhoneWindow(true);
});
$("#start-window").addEventListener("click", () => {
  message("请先运行“开启手机后摄.cmd”。只选择后摄窗口，不要选择整个屏幕。");
  startCamera("window");
});
$("#stop-camera").addEventListener("click", () => stopCamera());
$("#refresh-cameras").addEventListener("click", listCameras);
$("#calibrate").addEventListener("click", () => {
  mapper.beginCalibration();
  $("#calibration-progress").textContent =
    "校准中 · 等待有效人脸采样，至少20帧与1秒有效时间";
  message("正在校准，请保持中性表情正视镜头约 1 秒。");
});
$("#show-camera").addEventListener("change", () => {
  if ($("#show-camera").checked) {
    if (!cameraActive && !starting) void startSelectedInput(false);
  } else if ((cameraActive || starting) && !recognitionEnabled)
    stopCamera("原始预览已关闭，视频源已释放。");
  renderDiagnostics();
});
$("#preview-reconnect").addEventListener("click", async () => {
  if (cameraActive || starting) stopCamera();
  await inputStop;
  rawPreview.setEnabled(true);
  await startSelectedInput(false);
});
$("#clear-expression").addEventListener("click", () =>
  post("/api/command", { type: "expression", name: "" }),
);
document
  .querySelectorAll("[data-motion]")
  .forEach((b) =>
    b.addEventListener("click", () =>
      post("/api/command", { type: "motion", name: b.dataset.motion }).catch(
        (e) => message(e.message, true),
      ),
    ),
  );
$("#reset").addEventListener("click", () => {
  mapper.reset();
  post("/api/command", { type: "reset" });
  message("人物参数已重置；摄像头是否运行不变。");
});
$("#layout-lock").addEventListener("click", () =>
  post("/api/layout", { locked: !state.layout.locked }),
);
let layoutSend = 0;
for (const name of ["x", "y", "scale"])
  $("#layout-" + name).addEventListener("input", () => {
    const value =
      Number($("#layout-" + name).value) / (name === "scale" ? 100 : 1);
    $("#layout-" + name + "-value").textContent =
      Math.round(Number($("#layout-" + name).value)) + "%";
    clearTimeout(layoutSend);
    layoutSend = setTimeout(
      () =>
        post("/api/layout", { [name]: value }).catch((e) =>
          message(e.message, true),
        ),
      70,
    );
  });
$("#crop").addEventListener("change", () =>
  post("/api/layout", { crop: $("#crop").value }),
);
document.querySelectorAll("[data-preset]").forEach((b) =>
  b.addEventListener("click", () =>
    post("/api/layout", {
      x:
        b.dataset.preset === "left"
          ? 18
          : b.dataset.preset === "right"
            ? 82
            : 50,
      y: 100,
    }),
  ),
);
$("#copy-stage").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(stageURL.href);
    message("已复制透明舞台地址。OBS 浏览器来源建议 1920×1080，并锁定来源。");
  } catch {
    message("复制权限被拒绝，请从下方地址框手动复制。", true);
  }
});
$("#open-stage").addEventListener("click", () => {
  if (window.pinkDesktop)
    window.pinkDesktop.show().then((r) => {
      if (r.ok) renderDesktop(r.state);
    });
  else window.open(stageURL.href, "pink-stage", "noopener");
});
$("#preview-toggle").addEventListener("change", () => {
  lastControlVisual = "";
  if (state) updateState(state);
});
$("#resource-save").addEventListener("click", async () => {
  const button = $("#resource-save");
  button.disabled = true;
  try {
    await post("/api/resources", { mode: $("#resource-mode").value });
    $("#resource-feedback").textContent =
      "播放模式已保存，人物正按新预算重新加载；原模型与导出不变。";
  } catch (error) {
    $("#resource-feedback").textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
$("#warm-engine").addEventListener("click", async () => {
  try {
    await ensureEngine();
    message("本地识别引擎已载入，无相机权限请求。");
  } catch (e) {
    message("引擎检查失败：" + e.message, true);
  }
});
function stopSimulation() {
  if (!simulating) return;
  const stoppedOwner = inputOwner;
  generation++;
  trackingBusy = false;
  ownedInput = false;
  clearInterval(simTimer);
  simTimer = null;
  simulating = false;
  inputStop = post("/api/command", {
    type: "camera-stop",
    owner: stoppedOwner,
  }).catch(() => {});
  $("#simulate").textContent = "模拟脸部通道 · 5 秒";
}
$("#simulate").addEventListener("click", async () => {
  if (cameraActive || starting) {
    message("请先停止真实摄像头，再运行模拟。", true);
    return;
  }
  if (simulating) {
    stopSimulation();
    return;
  }
  const token = ++generation;
  const owner = (inputOwner = controlIdentity + ":" + token);
  trackingSequence = 0;
  trackingBusy = false;
  ownedInput = true;
  simulating = true;
  $("#simulate").textContent = "正在接入模拟";
  try {
    await inputStop;
    if (token !== generation) return;
    await post("/api/input/start", { owner });
    if (token !== generation) {
      post("/api/command", { type: "camera-stop", owner }).catch(() => {});
      return;
    }
  } catch (error) {
    if (token === generation) {
      stopSimulation();
      message("模拟接入失败：" + error.message, true);
    }
    return;
  }
  $("#simulate").textContent = "停止模拟";
  const began = performance.now();
  simTimer = setInterval(() => {
    const t = (performance.now() - began) / 1000;
    if (t > 5) {
      stopSimulation();
      message("5 秒模拟完成，未申请相机权限。");
      return;
    }
    sendTracking({
      status: "simulated",
      params: {
        ParamAngleX: 18 * Math.sin(t * 2),
        ParamAngleY: 6 * Math.sin(t),
        ParamAngleZ: 5 * Math.sin(t * 1.3),
        ParamEyeLOpen: Math.max(0, Math.sin(t * 3) * 0.5 + 0.5),
        ParamEyeROpen: Math.max(0, Math.sin(t * 3) * 0.5 + 0.5),
        ParamMouthOpenY: Math.sin(t * 5) * 0.35 + 0.35,
      },
    });
  }, 50);
  message("正在用合成参数检查人物通道；这不是摄像头面捕。");
});
addEventListener("keydown", (e) => {
  if (
    e.repeat ||
    /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName) ||
    e.ctrlKey ||
    e.altKey ||
    e.metaKey
  )
    return;
  const motions = {
    1: "HandToChin",
    2: "FingerHeart",
    3: "Wave",
    0: "HandDown",
  };
  if (
    motions[e.key] &&
    !e.altKey &&
    !e.ctrlKey &&
    !e.metaKey &&
    state?.model?.handGestures !== false
  ) {
    e.preventDefault();
    post("/api/command", { type: "motion", name: motions[e.key] });
  }
});
function renderDesktop(value) {
  if (desktopState && value.revision < desktopState.revision) return;
  desktopState = value;
  $("#desktop-state").textContent = value.visible
    ? value.locked
      ? "置顶 · 已锁定穿透"
      : "置顶 · 可拖动调整"
    : "悬浮已隐藏";
  if (document.activeElement !== $("#desktop-width"))
    $("#desktop-width").value = value.bounds.width;
  if (document.activeElement !== $("#desktop-height"))
    $("#desktop-height").value = value.bounds.height;
  $("#desktop-resize").disabled = value.locked;
  if (value.shortcutFailures?.length)
    message("部分全局热键被其他程序占用，请用控制台按钮。", true);
}
if (window.pinkDesktop) {
  for (const b of document.querySelectorAll(".desktop-panel button"))
    b.disabled = false;
  const bindings = {
    "desktop-show": "show",
    "desktop-hide": "hide",
    "desktop-lock": "lock",
    "desktop-unlock": "unlock",
  };
  for (const [id, method] of Object.entries(bindings))
    $("#" + id).addEventListener("click", async () => {
      const r = await window.pinkDesktop[method]();
      if (r.ok) renderDesktop(r.state);
      else message(r.error.message, true);
    });
  $("#desktop-resize").addEventListener("click", async () => {
    const r = await window.pinkDesktop.setBounds({
      width: Number($("#desktop-width").value),
      height: Number($("#desktop-height").value),
    });
    if (r.ok) renderDesktop(r.state);
    else message(r.error.message, true);
  });
  window.pinkDesktop.getOverlayState().then((r) => {
    if (r.ok) renderDesktop(r.state);
  });
  window.pinkDesktop.onOverlayState(renderDesktop);
} else $("#desktop-state").textContent = "请用桌面启动器";
addEventListener("pagehide", () => {
  clearInterval(sessionHeartbeat);
  clearInterval(diagnosticsTimer);
  document.removeEventListener?.("visibilitychange", onDiagnosticsVisibility);
  studio?.dispose();
  modelControls?.dispose();
  lazyPreview.dispose();
  studioShell?.dispose();
  generation++;
  clearInterval(timer);
  clearInterval(simTimer);
  stream?.getTracks().forEach((t) => t.stop());
  clearTimeout(startupTimeout);
  clearTimeout(engineTimeout);
  rawPreview.destroy();
  worker?.terminate();
  events.close();
  if (ownedInput)
    fetch(api("/api/command"), {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Pink-Key": key },
      body: JSON.stringify({ type: "camera-stop", owner: inputOwner }),
      keepalive: true,
    }).catch(() => {});
});
navigator.mediaDevices?.addEventListener("devicechange", () => {
  if (!cameraActive) listCameras();
});
if (new URLSearchParams(location.search).get("previewCheck") === "1")
  Object.defineProperty(window, "pinkRawPreviewStatus", {
    value: () => ({
      version: "direct-preview-owner-v2",
      cameraActive,
      starting,
      recognitionEnabled,
      inputMode,
      diagnostics: diagnostics.snapshot(),
      preview: rawPreview.stats(),
      source: $("#camera-select").value,
      status: $("#camera-inline-status").textContent,
      privacy: $("#privacy-pill").textContent,
    }),
    writable: false,
  });
function studioSnapshot() {
  return {
    input: {
      mode: inputMode,
      active: cameraActive,
      recognitionEnabled,
      status: diagnostics.snapshot().phase,
    },
    model: {
      ready: state?.stageReports?.preview?.phase === "ready",
      parameters: state?.stageReports?.preview?.parameters ?? 0,
    },
    ...(desktopState
      ? {
          desktop: {
            bounds: { ...desktopState.bounds },
            avatarZoom: desktopState.avatarZoom ?? 1,
            locked: desktopState.locked,
          },
        }
      : {}),
  };
}
studio = mountStudioControls({
  doc: document,
  win: window,
  request: post,
  getCatalog: async () => {
    const response = await fetch(api("/api/profiles"), {
      headers: { "X-Pink-Key": key },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error("配置读取失败");
    return response.json();
  },
  getSnapshot: studioSnapshot,
  applyTuning: applyCaptureTuning,
  getPerformance: () => performanceMeter.snapshot(),
});
modelControls = mountModelControls({
  doc: document,
  win: window,
  request: post,
  getCatalog: async () => {
    const response = await fetch(api("/api/models"), {
      headers: { "X-Pink-Key": key },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error("无法读取角色库");
    return response.json();
  },
  getState: () => state,
});
studioShell = mountStudioShell({
  doc: document,
  win: window,
  lazyPreview,
  onNavigate: (view) => {
    diagnosticsView = view;
    renderDiagnostics(true);
    lastControlVisual = "";
    if (state) updateState(state);
  },
});
listCameras();
cameraUI();
