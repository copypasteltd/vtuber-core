export const TRACKED_IDS = [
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
];
export const EXPRESSIONS = [
  "Smile",
  "SoftSmile",
  "WinkLeft",
  "WinkRight",
  "Surprised",
  "Smug",
  "Angry",
  "Sleepy",
];
export const MOTIONS = [
  "Idle",
  "Blink",
  "Nod",
  "Shake",
  "Quiet",
  "Curious",
  "Sleepy",
  "Airy",
  "SlowBlink",
  "SpeechBob",
  "HandToChin",
  "FingerHeart",
  "Wave",
  "HandDown",
];
export function neutralParams() {
  return Object.fromEntries(
    TRACKED_IDS.map((id) => [id, /Eye[LR]Open/.test(id) ? 1 : 0]),
  );
}
const limits = (id) =>
  id.startsWith("ParamAngle")
    ? [-30, 30]
    : id.startsWith("ParamBodyAngle")
      ? [-10, 10]
      : /Eye[LR]Open|MouthOpenY/.test(id)
        ? [0, 1]
        : [-1, 1];
export function sanitizeTracking(value) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid tracking payload");
  const params = {};
  for (const id of TRACKED_IDS) {
    const n = value.params?.[id];
    if (n === undefined) continue;
    if (typeof n !== "number" || !Number.isFinite(n))
      throw new Error("Tracking values must be finite numbers");
    const [min, max] = limits(id);
    params[id] = Math.min(max, Math.max(min, n));
  }
  const status = [
    "tracking",
    "lost",
    "calibrating",
    "stopped",
    "simulated",
  ].includes(value.status)
    ? value.status
    : "lost";
  return { params, status, at: Date.now() };
}
export function sanitizeLayout(value) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid layout");
  const result = {};
  for (const [key, min, max] of [
    ["x", 0, 100],
    ["y", 0, 100],
    ["scale", 0.25, 2.5],
  ]) {
    if (value[key] !== undefined) {
      if (typeof value[key] !== "number" || !Number.isFinite(value[key]))
        throw new Error("Invalid layout number");
      result[key] = Math.min(max, Math.max(min, value[key]));
    }
  }
  if (value.locked !== undefined) {
    if (typeof value.locked !== "boolean") throw new Error("Invalid lock");
    result.locked = value.locked;
  }
  if (value.crop !== undefined) {
    if (!["full", "half"].includes(value.crop)) throw new Error("Invalid crop");
    result.crop = value.crop;
  }
  return result;
}
export function sanitizeCommand(
  value,
  capabilities = {
    expressions: EXPRESSIONS,
    motions: MOTIONS,
    handGestures: true,
  },
) {
  if (!value || typeof value !== "object") throw new Error("Invalid command");
  if (value.type === "expression") {
    if (value.name !== "" && !capabilities.expressions.includes(value.name))
      throw new Error("Unknown expression");
    return { type: "expression", name: value.name };
  }
  if (value.type === "motion") {
    if (
      value.index !== undefined &&
      (!Number.isInteger(value.index) || value.index < 0 || value.index > 255)
    )
      throw new Error("Invalid motion index");
    if (value.name === "HandDown" && capabilities.handGestures)
      return {
        type: "motion",
        name: value.name,
        ...(value.index === undefined ? {} : { index: value.index }),
      };
    if (!capabilities.motions.includes(value.name))
      throw new Error("Unknown motion");
    if (
      value.index !== undefined &&
      (!Number.isInteger(value.index) || value.index < 0 || value.index > 255)
    )
      throw new Error("Invalid motion index");
    return {
      type: "motion",
      name: value.name,
      ...(value.index === undefined ? {} : { index: value.index }),
    };
  }
  if (["reset", "camera-stop"].includes(value.type))
    return { type: value.type };
  throw new Error("Unknown command");
}
export function recoverSavedLayout(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const recovered = {};
  for (const key of ["x", "y", "scale", "locked", "crop"]) {
    try {
      Object.assign(recovered, sanitizeLayout({ [key]: value[key] }));
    } catch {}
  }
  return recovered;
}
export function initialState(layout = {}) {
  return {
    revision: 0,
    tracking: { params: neutralParams(), status: "stopped", at: 0 },
    layout: {
      x: 82,
      y: 100,
      scale: 1,
      locked: true,
      crop: "full",
      ...recoverSavedLayout(layout),
    },
    expression: "",
    command: { id: 0, type: "reset" },
    stageReports: {},
  };
}
