const RANGES = Object.freeze({
  headGain: [0.5, 2],
  mouthGain: [0.5, 2],
  gazeGain: [0.5, 2],
  smoothing: [0.5, 2],
  mouthDeadzone: [0, 0.2],
  targetFps: [10, 30],
});

export const DEFAULT_TUNING = Object.freeze({
  headGain: 1,
  mouthGain: 1,
  gazeGain: 1,
  smoothing: 1,
  mouthDeadzone: 0.015,
  targetFps: 25,
});

const KEYS = Object.freeze(Object.keys(DEFAULT_TUNING));

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Validate a partial capture-tuning update. Unknown keys and invalid values
 * are rejected so callers cannot accidentally persist unrelated state.
 */
export function sanitizeTuning(patch) {
  if (!isRecord(patch)) throw new Error("Invalid tuning patch");
  const result = {};
  for (const key of Object.keys(patch)) {
    if (!KEYS.includes(key)) throw new Error("Unknown tuning key");
    const value = patch[key];
    if (typeof value !== "number" || !Number.isFinite(value))
      throw new Error("Tuning values must be finite numbers");
    const [min, max] = RANGES[key];
    if (value < min || value > max)
      throw new Error("Tuning value out of range");
    if (key === "targetFps" && !Number.isInteger(value))
      throw new Error("targetFps must be an integer");
    result[key] = value;
  }
  return result;
}

/** Recover persisted tuning without allowing one bad field to poison others. */
export function recoverTuning(saved) {
  const result = { ...DEFAULT_TUNING };
  if (!isRecord(saved)) return result;
  for (const key of KEYS) {
    if (!Object.prototype.hasOwnProperty.call(saved, key)) continue;
    try {
      Object.assign(result, sanitizeTuning({ [key]: saved[key] }));
    } catch {
      // Persisted settings are untrusted: keep the field's safe default.
    }
  }
  return result;
}
