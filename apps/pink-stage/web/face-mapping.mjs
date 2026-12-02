/**
 * Pure FaceLandmarkerResult -> Pink Sakura parameters. No camera, DOM, network,
 * timers, storage or dependencies. Only the first detected face is used.
 *
 * IDs: models/PinkSakura/examples/pink-sakura/runtime/PinkSakura.cdi3.json.
 * Bounds/defaults: verification/gestures-20261022/native-core.json.
 * Ownership: research/complete-face/sources/pink-channel-ownership.json.
 * The three body angles are deliberately small HEAD proxies, not body tracking.
 */
import { DEFAULT_TUNING, sanitizeTuning } from "./capture-tuning.mjs";

const LIMITS = {
  ParamAngleX: [-45, 45, 0],
  ParamAngleY: [-30, 30, 0],
  ParamAngleZ: [-30, 30, 0],
  ParamBodyAngleX: [-4, 4, 0],
  ParamBodyAngleY: [-3, 3, 0],
  ParamBodyAngleZ: [-4, 4, 0],
  ParamEyeLOpen: [0, 1, 1],
  ParamEyeROpen: [0, 1, 1],
  ParamEyeBallX: [-1, 1, 0],
  ParamEyeBallY: [-1, 1, 0],
  ParamBrowLY: [-1, 1, 0],
  ParamBrowRY: [-1, 1, 0],
  ParamMouthOpenY: [0, 1, 0],
  ParamMouthForm: [-1, 1, 0],
};
const IDS = Object.keys(LIMITS);
const neutral = () => Object.fromEntries(IDS.map((id) => [id, LIMITS[id][2]]));
const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
const degrees = (value) => (value * 180) / Math.PI;
const pointOK = (p) => p && [p.x, p.y, p.z].every(Number.isFinite);
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);
const angleDelta = (value, origin) =>
  ((((value - origin + 540) % 360) + 360) % 360) - 180;

// MediaPipe MatrixData packs columns, not rows: R = Rz * Ry * Rx.
// Preserve anatomical Left/Right. Mirroring a video thumbnail is a UI concern.
// Positive Pink X turns toward image-right, Y looks up, Z tilts clockwise.
function matrixAngles(matrix) {
  if (matrix?.rows !== 4 || matrix?.columns !== 4 || matrix.data?.length !== 16)
    return null;
  const d = Array.from(matrix.data);
  if (
    !d.every(Number.isFinite) ||
    Math.abs(d[15] - 1) > 0.05 ||
    [3, 7, 11].some((i) => Math.abs(d[i]) > 0.05)
  )
    return null;
  const columns = [
    [d[0], d[1], d[2]],
    [d[4], d[5], d[6]],
    [d[8], d[9], d[10]],
  ];
  const lengths = columns.map((c) => Math.hypot(...c));
  if (lengths.some((length) => length < 0.01 || length > 100)) return null;
  const [x, y, z] = columns.map((column, i) =>
    column.map((value) => value / lengths[i]),
  );
  const cross = [
    x[1] * y[2] - x[2] * y[1],
    x[2] * y[0] - x[0] * y[2],
    x[0] * y[1] - x[1] * y[0],
  ];
  if (
    Math.max(Math.abs(dot(x, y)), Math.abs(dot(x, z)), Math.abs(dot(y, z))) >
      0.12 ||
    dot(cross, z) < 0.85
  )
    return null;
  const yaw = Math.asin(clamp(-x[2], -1, 1));
  if (Math.abs(Math.cos(yaw)) < 0.1) return null;
  return {
    ParamAngleX: degrees(yaw),
    ParamAngleY: -degrees(Math.atan2(y[2], z[2])),
    ParamAngleZ: -degrees(Math.atan2(x[1], x[0])),
  };
}

function landmarkAngles(points) {
  const left = points[234],
    right = points[454],
    top = points[10],
    chin = points[152];
  return {
    ParamAngleX: degrees(Math.atan2(left.z - right.z, distance(left, right))),
    ParamAngleY: degrees(Math.atan2(top.z - chin.z, distance(top, chin))),
    ParamAngleZ: degrees(Math.atan2(right.y - left.y, right.x - left.x)),
  };
}

function eyeOpenness(points, outer, inner, upper, lower) {
  const anchors = [outer, inner, upper, lower].map((i) => points[i]);
  if (!anchors.every(pointOK)) return undefined;
  const width = distance(anchors[0], anchors[1]);
  if (width < 0.005) return undefined;
  // Conservative geometric fallback; the named blink blendshape takes precedence.
  return clamp((distance(anchors[2], anchors[3]) / width - 0.03) / 0.25, 0, 1);
}

function irisGaze(points) {
  const eyes = [
    [33, 133, 159, 145, 468],
    [362, 263, 386, 374, 473],
  ];
  const gaze = [];
  for (const [left, right, upper, lower, iris] of eyes) {
    const [a, b, top, bottom, center] = [left, right, upper, lower, iris].map(
      (i) => points[i],
    );
    if (![a, b, top, bottom, center].every(pointOK)) continue;
    const width = distance(a, b),
      height = distance(top, bottom);
    if (width < 0.005 || height / width < 0.08) continue;
    const ux = (b.x - a.x) / width,
      uy = (b.y - a.y) / width;
    const mx = (a.x + b.x) / 2,
      my = (a.y + b.y) / 2;
    const tx = (top.x + bottom.x) / 2,
      ty = (top.y + bottom.y) / 2;
    gaze.push({
      x: clamp(
        ((center.x - mx) * ux + (center.y - my) * uy) / (width * 0.25),
        -1,
        1,
      ),
      y: clamp(
        ((center.x - tx) * uy - (center.y - ty) * ux) / (width * 0.18),
        -1,
        1,
      ),
    });
  }
  if (!gaze.length) return null;
  return {
    ParamEyeBallX: gaze.reduce((sum, eye) => sum + eye.x, 0) / gaze.length,
    ParamEyeBallY: gaze.reduce((sum, eye) => sum + eye.y, 0) / gaze.length,
  };
}

function readFace(result) {
  const points = result?.faceLandmarks?.[0];
  if (!Array.isArray(points) || points.length < 468) return null;
  const anchors = [1, 10, 33, 152, 234, 263, 454].map((i) => points[i]);
  if (
    anchors.some(
      (p) =>
        !pointOK(p) || p.x < -0.25 || p.x > 1.25 || p.y < -0.25 || p.y > 1.25,
    )
  )
    return null;
  if (
    distance(points[234], points[454]) < 0.025 ||
    distance(points[10], points[152]) < 0.04
  )
    return null;

  const raw =
    matrixAngles(result?.facialTransformationMatrixes?.[0]) ||
    landmarkAngles(points);
  const scores = new Map();
  const categories = result?.faceBlendshapes?.[0]?.categories;
  if (Array.isArray(categories))
    for (const category of categories) {
      if (
        typeof category?.categoryName === "string" &&
        Number.isFinite(category.score)
      ) {
        scores.set(category.categoryName, clamp(category.score, 0, 1));
      }
    }
  const has = (...names) => names.some((name) => scores.has(name));
  const score = (name) => scores.get(name) ?? 0;
  raw.ParamEyeLOpen = has("eyeBlinkLeft")
    ? 1 - score("eyeBlinkLeft")
    : eyeOpenness(points, 263, 362, 386, 374);
  raw.ParamEyeROpen = has("eyeBlinkRight")
    ? 1 - score("eyeBlinkRight")
    : eyeOpenness(points, 33, 133, 159, 145);

  const gaze = irisGaze(points);
  const lookX = [
    "eyeLookOutLeft",
    "eyeLookInLeft",
    "eyeLookInRight",
    "eyeLookOutRight",
  ];
  const lookY = [
    "eyeLookUpLeft",
    "eyeLookDownLeft",
    "eyeLookUpRight",
    "eyeLookDownRight",
  ];
  if (has(...lookX)) {
    raw.ParamEyeBallX =
      (score(lookX[0]) - score(lookX[1]) + score(lookX[2]) - score(lookX[3])) /
      2;
  } else if (gaze) raw.ParamEyeBallX = gaze.ParamEyeBallX;
  if (has(...lookY)) {
    raw.ParamEyeBallY =
      (score(lookY[0]) - score(lookY[1]) + score(lookY[2]) - score(lookY[3])) /
      2;
  } else if (gaze) raw.ParamEyeBallY = gaze.ParamEyeBallY;

  for (const [side, id] of [
    ["Left", "ParamBrowLY"],
    ["Right", "ParamBrowRY"],
  ]) {
    if (has("browInnerUp", "browOuterUp" + side, "browDown" + side)) {
      raw[id] =
        0.55 * score("browInnerUp") +
        0.45 * score("browOuterUp" + side) -
        score("browDown" + side);
    }
  }
  if (has("jawOpen")) raw.ParamMouthOpenY = score("jawOpen");
  else if ([13, 14, 61, 291].every((i) => pointOK(points[i]))) {
    const width = distance(points[61], points[291]);
    if (width > 0.005)
      raw.ParamMouthOpenY = clamp(
        (distance(points[13], points[14]) / width - 0.02) / 0.5,
        0,
        1,
      );
  }
  if (
    has(
      "mouthSmileLeft",
      "mouthSmileRight",
      "mouthFrownLeft",
      "mouthFrownRight",
    )
  ) {
    raw.ParamMouthForm =
      (score("mouthSmileLeft") +
        score("mouthSmileRight") -
        score("mouthFrownLeft") -
        score("mouthFrownRight")) /
      2;
  }
  // Missing or malformed optional channels return to their neutral, never NaN.
  return Object.fromEntries(
    Object.entries(raw).filter(([, value]) => Number.isFinite(value)),
  );
}

function median(values) {
  values.sort((a, b) => a - b);
  const mid = Math.floor(values.length / 2);
  return values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
}

/**
 * map(result, nowMs) returns a detached {params, tracking, calibrated} snapshot.
 * Pass performance.now() and the latest inference result; pass null on no face.
 * Repeated, decreasing, negative or nonfinite timestamps are ignored completely.
 * beginCalibration() requires an open-eyed, relaxed face: >=20 samples, >=1000ms
 * of valid face time. Samples are at least 40ms apart; gaps >250ms/no-face do not
 * count toward face time. Calibration pauses on face loss and resets via reset().
 */
export class FaceMapper {
  #params;
  #lastTime;
  #origin;
  #calibration;
  #calibrated;
  #tracking;
  #tuning;

  constructor(tuning) {
    this.#tuning = { ...DEFAULT_TUNING };
    this.reset();
    if (tuning !== undefined) this.setTuning(tuning);
  }

  reset() {
    this.#params = neutral();
    this.#lastTime = null;
    this.#origin = {};
    this.#calibration = null;
    this.#calibrated = false;
    this.#tracking = "lost";
  }

  setTuning(patch) {
    const valid = sanitizeTuning(patch);
    this.#tuning = { ...this.#tuning, ...valid };
    return { ...this.#tuning };
  }

  beginCalibration() {
    this.#origin = {};
    this.#calibrated = false;
    this.#calibration = {
      samples: [],
      activeMs: 0,
      lastFaceAt: null,
      lastSampleAt: null,
    };
    if (this.#tracking !== "lost") this.#tracking = "calibrating";
  }

  #snapshot() {
    const snapshot = {
      params: { ...this.#params },
      tracking: this.#tracking,
      calibrated: this.#calibrated,
    };
    // Keep the historical enumerable snapshot shape while exposing progress
    // to capture controls without retaining raw landmarks or samples.
    const calibration = this.#calibration;
    Object.defineProperty(snapshot, "calibration", {
      value: calibration
        ? {
            samples: calibration.samples.length,
            activeMs: calibration.activeMs,
            progress: Math.min(
              1,
              Math.min(
                calibration.samples.length / 20,
                calibration.activeMs / 1000,
              ),
            ),
          }
        : null,
      // Only an active calibration progress object is serialized; the null
      // value remains directly readable without changing legacy snapshots.
      enumerable: calibration !== null,
      writable: false,
      configurable: false,
    });
    return snapshot;
  }

  #sample(raw, nowMs) {
    const cal = this.#calibration;
    if (cal.lastFaceAt !== null) {
      const gap = nowMs - cal.lastFaceAt;
      if (gap <= 250) cal.activeMs += gap;
    }
    cal.lastFaceAt = nowMs;
    if (cal.lastSampleAt === null || nowMs - cal.lastSampleAt >= 40) {
      cal.samples.push(raw);
      // A low-frame-rate or interrupted stream may never reach valid face time.
      // Keep calibration memory bounded even when the caller leaves it pending.
      if (cal.samples.length > 64) cal.samples.shift();
      cal.lastSampleAt = nowMs;
    }
    if (cal.activeMs < 1000 || cal.samples.length < 20) return;
    for (const id of IDS) {
      const values = cal.samples
        .map((sample) => sample[id])
        .filter(Number.isFinite);
      if (values.length) this.#origin[id] = median(values);
    }
    this.#calibrated = true;
    this.#calibration = null;
  }

  #target(raw) {
    const target = neutral();
    for (const [id, value] of Object.entries(raw)) {
      const origin = this.#origin[id] ?? LIMITS[id][2];
      let mapped = value - origin;
      if (id.startsWith("ParamAngle")) {
        mapped = angleDelta(value, origin) * this.#tuning.headGain;
      } else if (id === "ParamEyeLOpen" || id === "ParamEyeROpen")
        mapped = value / Math.max(0.45, origin);
      else if (id === "ParamEyeBallX" || id === "ParamEyeBallY") {
        mapped *= this.#tuning.gazeGain;
      } else if (id === "ParamMouthOpenY") {
        mapped = (value - origin) / Math.max(0.5, 1 - origin);
        const deadzone = this.#tuning.mouthDeadzone;
        mapped = Math.max(0, (mapped - deadzone) / (1 - deadzone));
        mapped *= this.#tuning.mouthGain;
      }
      const [lo, hi] = LIMITS[id];
      target[id] = clamp(mapped, lo, hi);
    }
    target.ParamBodyAngleX = clamp(target.ParamAngleX * 0.1, -4, 4);
    target.ParamBodyAngleY = clamp(target.ParamAngleY * 0.08, -3, 3);
    target.ParamBodyAngleZ = clamp(target.ParamAngleZ * 0.12, -4, 4);
    return target;
  }

  map(result, nowMs) {
    if (
      !Number.isFinite(nowMs) ||
      nowMs < 0 ||
      (this.#lastTime !== null && nowMs <= this.#lastTime)
    ) {
      return this.#snapshot();
    }
    const elapsed =
      this.#lastTime === null ? 1000 / 60 : nowMs - this.#lastTime;
    this.#lastTime = nowMs;
    const raw = readFace(result);
    if (raw && this.#calibration) this.#sample(raw, nowMs);
    if (!raw && this.#calibration) this.#calibration.lastFaceAt = null;
    this.#tracking = raw
      ? this.#calibration
        ? "calibrating"
        : "tracking"
      : "lost";
    const target = raw ? this.#target(raw) : neutral();
    // Exponential smoothing is independent of frame rate. Blink response stays fast;
    // body proxies remain slow. A missing face fades from the current output.
    const dt = Math.min(elapsed, raw ? 100 : 5000);
    for (const id of IDS) {
      const baseTau = !raw
        ? 280
        : id.startsWith("ParamBody")
          ? 180
          : id === "ParamEyeLOpen" || id === "ParamEyeROpen"
            ? 24
            : id.startsWith("ParamMouth")
              ? 45
              : 75;
      // Blink and no-face recovery retain their original responsiveness; the
      // user smoothing multiplier applies to normal tracked channels.
      const tau =
        !raw || id === "ParamEyeLOpen" || id === "ParamEyeROpen"
          ? baseTau
          : baseTau * this.#tuning.smoothing;
      const alpha = -Math.expm1(-dt / tau);
      const [lo, hi, fallback] = LIMITS[id];
      const value = this.#params[id] + (target[id] - this.#params[id]) * alpha;
      this.#params[id] = Number.isFinite(value)
        ? clamp(
            Math.abs(value - target[id]) < 1e-6 ? target[id] : value,
            lo,
            hi,
          )
        : fallback;
    }
    return this.#snapshot();
  }
}
