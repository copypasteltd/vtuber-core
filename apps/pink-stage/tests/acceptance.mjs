import { FaceMapper } from "/web/face-mapping.mjs";
const key = new URLSearchParams(location.search).get("key") ?? "";
const status = document.querySelector("#status"),
  result = document.querySelector("#result"),
  button = document.querySelector("#run"),
  frame = document.querySelector("#stage");
frame.src = "/stage?diagnostic=1&manual=1&key=" + encodeURIComponent(key);
const report = {
  scope:
    "Public NASA portrait → MediaPipe Worker → FaceMapper → local relay → real Pink stage",
  cameraRequested: false,
  microphoneRequested: false,
  tests: [],
  phase: "idle",
};
const show = () => {
  result.textContent = JSON.stringify(report, null, 2);
};
const tick = () =>
  new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      channel.port2.close();
      resolve();
    };
    channel.port2.postMessage(null);
  });
async function until(read, test, ms = 90000) {
  const start = performance.now();
  let value;
  while (performance.now() - start < ms) {
    value = read();
    if (test(value)) return value;
    await tick();
  }
  throw new Error("Acceptance condition timeout: " + JSON.stringify(value));
}
let acceptanceOwner = "acceptance-" + Date.now().toString(36),
  acceptanceSequence = 0;
async function api(path, value) {
  const response = await fetch("/api/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Pink-Key": key },
    body: JSON.stringify({
      ...value,
      owner: acceptanceOwner,
      ...(path === "tracking" ? { sequence: ++acceptanceSequence } : {}),
    }),
  });
  if (!response.ok) throw new Error("API " + response.status);
  return response.json();
}
function check(name, pass, facts = {}) {
  report.tests.push({ name, pass: Boolean(pass), ...facts });
  show();
  if (!pass) throw new Error("Failed " + name);
}
let worker;
async function readyWorker() {
  worker = new Worker("/web/face-worker.mjs");
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error("Worker init timeout")),
      45000,
    );
    worker.onmessage = (e) => {
      if (e.data.type === "ready") {
        clearTimeout(timeout);
        report.blankProbeFaces = e.data.probeFaces;
        resolve();
      }
      if (e.data.type === "error") {
        clearTimeout(timeout);
        reject(new Error(e.data.message));
      }
    };
    worker.onerror = (e) => {
      clearTimeout(timeout);
      reject(new Error(e.message));
    };
    worker.postMessage({ type: "init" });
  });
}
async function detect(bitmap, timestamp) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error("Detect timeout")),
      15000,
    );
    worker.onmessage = (e) => {
      clearTimeout(timeout);
      if (e.data.type === "result") resolve(e.data.result);
      else if (e.data.type === "error") reject(new Error(e.data.message));
    };
    worker.postMessage({ type: "detect", bitmap, timestamp, generation: 1 }, [
      bitmap,
    ]);
  });
}
function snapshot() {
  try {
    return (
      frame.contentWindow.pinkStageAdvance?.(1 / 30) ??
      frame.contentWindow.pinkStageDiagnostics?.()
    );
  } catch {
    return null;
  }
}
async function send(params) {
  const receipt = await api("tracking", { status: "tracking", params });
  await until(snapshot, (x) => x?.revision >= receipt.revision, 5000);
  for (let i = 0; i < 5; i++) snapshot();
}
button.addEventListener("click", async () => {
  button.disabled = true;
  status.textContent = "验收中 · 不使用摄像头";
  report.tests = [];
  delete report.error;
  report.phase = "running";
  report.testClock =
    "explicit deterministic 30Hz steps, not real-time benchmark";
  report.startedAt = new Date().toISOString();
  show();
  try {
    acceptanceOwner = "acceptance-" + Date.now().toString(36);
    acceptanceSequence = 0;
    await api("input/start", {});
    await until(snapshot, (x) => x?.phase === "ready");
    await readyWorker();
    check(
      "local Worker loaded and blank frame has zero faces",
      report.blankProbeFaces === 0,
    );
    const blob = await (await fetch("/acceptance/astronaut.png")).blob();
    const mapper = new FaceMapper();
    let detected = null,
      mapped = null;
    for (let i = 0; i < 4; i++) {
      detected = await detect(
        await createImageBitmap(blob),
        performance.now() + i * 50,
      );
      mapped = mapper.map(detected, 100 + i * 100);
    }
    check(
      "public portrait yields real face detection",
      (detected.faceLandmarks?.length ?? 0) > 0,
      {
        faces: detected.faceLandmarks?.length,
        landmarks: detected.faceLandmarks?.[0]?.length,
        blendshapes: detected.faceBlendshapes?.[0]?.categories?.length,
        matrix: detected.facialTransformationMatrixes?.[0]?.data?.length,
      },
    );
    check(
      "detected face maps to finite tracking parameters",
      mapped.tracking === "tracking" &&
        Object.values(mapped.params).every(Number.isFinite),
      { tracking: mapped.tracking, params: mapped.params },
    );
    await api("command", { type: "reset" });
    const neutral = snapshot();
    for (let i = 0; i < 12; i++) {
      await send(mapped.params);
      await tick();
    }
    const actual = await until(
      snapshot,
      (x) =>
        x?.tracking === "tracking" &&
        Math.abs(x.params.ParamAngleY - mapped.params.ParamAngleY) < 0.1 &&
        Math.abs(x.params.ParamMouthForm - mapped.params.ParamMouthForm) <
          0.03 &&
        x?.geometryHash !== neutral.geometryHash,
      5000,
    );
    check(
      "real detected face parameters change actual Pink geometry",
      actual.invalid === 0 && actual.geometryHash !== neutral.geometryHash,
      {
        before: neutral.geometryHash,
        after: actual.geometryHash,
        params: actual.params,
      },
    );
    const probe = {
      ...mapped.params,
      ParamAngleX: 18,
      ParamAngleY: 8,
      ParamEyeLOpen: 0.35,
      ParamEyeROpen: 0.8,
      ParamMouthOpenY: 0.7,
    };
    await api("command", { type: "motion", name: "Wave" });
    let gesture = null;
    let attempts = 0;
    while (attempts++ < 40) {
      await send(probe);
      gesture = snapshot();
      if (gesture?.gestureActive && gesture.params.ParamArmRLift > 0.1) break;
      await tick();
    }
    check(
      "gesture and independent face channels coexist",
      gesture?.gestureActive &&
        gesture.params.ParamArmRLift > 0.1 &&
        Math.abs(gesture.params.ParamMouthOpenY - 0.7) < 0.03,
      { params: gesture?.params, gestureActive: gesture?.gestureActive },
    );
    await api("command", { type: "motion", name: "HandDown" });
    await api("command", { type: "expression", name: "WinkLeft" });
    await until(snapshot, (x) => x?.appliedExpression === "WinkLeft", 30000);
    for (let i = 0; i < 15; i++) {
      await send(probe);
      await tick();
    }
    const wink = snapshot();
    check(
      "WinkLeft expression multiplies only intended eye",
      wink.params.ParamEyeLOpen < 0.03 &&
        wink.params.ParamEyeROpen > 0.7 &&
        wink.params.ParamMouthOpenY > 0.6,
      { params: wink.params },
    );
    await api("command", { type: "expression", name: "" });
    await until(snapshot, (x) => x?.appliedExpression === "", 30000);
    await api("layout", { locked: false });
    await api("layout", { x: 20, y: 95, scale: 1.2, crop: "half" });
    await api("layout", { locked: true });
    const positioned = await until(
      snapshot,
      (x) => x?.layout.x === 20 && x?.layout.locked === true,
    );
    check(
      "layout persisted through relay and locked stage",
      positioned.layout.crop === "half" && positioned.layout.scale === 1.2,
      { layout: positioned.layout },
    );
    const previousDocument = frame.contentDocument;
    frame.contentWindow.location.reload();
    await until(
      () => ({
        newDocument: frame.contentDocument !== previousDocument,
        state: snapshot(),
      }),
      (x) =>
        x.newDocument &&
        x.state?.phase === "ready" &&
        x.state?.layout?.x === 20 &&
        x.state?.layout?.locked === true,
      90000,
    );
    check(
      "stage reconnect restores saved position and lock",
      snapshot().layout.crop === "half",
      { layout: snapshot().layout },
    );
    await api("command", { type: "camera-stop" });
    await until(
      snapshot,
      (x) =>
        Math.abs(x?.params.ParamAngleX ?? 99) < 0.05 &&
        x?.params.ParamMouthOpenY < 0.05,
      6000,
    );
    check("stop returns face channels to neutral", true, {
      params: snapshot().params,
    });
    const png = await frame.contentWindow.pinkStagePng();
    const bitmap = await createImageBitmap(png);
    const alphaCanvas = document.createElement("canvas");
    alphaCanvas.width = bitmap.width;
    alphaCanvas.height = bitmap.height;
    const alphaContext = alphaCanvas.getContext("2d");
    alphaContext.drawImage(bitmap, 0, 0);
    bitmap.close();
    const pixels = alphaContext.getImageData(
      0,
      0,
      alphaCanvas.width,
      alphaCanvas.height,
    ).data;
    let transparent = 0,
      visible = 0;
    for (let i = 3; i < pixels.length; i += 4) {
      if (pixels[i] === 0) transparent++;
      else visible++;
    }
    check(
      "actual stage PNG has transparent background and visible avatar",
      transparent > 0 && visible > 0,
      {
        width: alphaCanvas.width,
        height: alphaCanvas.height,
        transparentPixels: transparent,
        visiblePixels: visible,
        rawPixelsSaved: false,
      },
    );
    report.phase = "complete";
    report.finishedAt = new Date().toISOString();
    report.passed = report.tests.filter((x) => x.pass).length;
    report.failed = report.tests.filter((x) => !x.pass).length;
    status.textContent =
      "验收完成：" + report.passed + "通过 / " + report.failed + "失败";
  } catch (error) {
    report.phase = "failed";
    report.error = String(error.stack ?? error);
    status.textContent = "验收失败：" + error.message;
  } finally {
    worker?.terminate();
    await api("command", { type: "camera-stop" }).catch(() => {});
    show();
    await api("acceptance-report", report).catch((e) => {
      status.textContent += "；保存失败 " + e.message;
    });
    button.disabled = false;
  }
});
show();
