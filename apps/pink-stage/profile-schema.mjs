import { sanitizeLayout, initialState } from "./state.mjs";
import { sanitizeTuning, recoverTuning } from "./web/capture-tuning.mjs";
const object = (value) =>
  value && typeof value === "object" && !Array.isArray(value);
export function profileName(value) {
  if (typeof value !== "string") throw new Error("配置名必须是文字");
  const name = value.trim().normalize("NFKC");
  if (!name || name.length > 40 || /[\u0000-\u001f\u007f]/u.test(name))
    throw new Error("配置名须为1–40个字符，不能包含控制字符");
  return name;
}
export function desktopProfile(value) {
  if (
    !object(value) ||
    Object.keys(value).some(
      (key) => !["bounds", "avatarZoom", "locked"].includes(key),
    )
  )
    throw new Error("Invalid desktop profile");
  const { bounds, avatarZoom, locked } = value;
  if (
    !object(bounds) ||
    Object.keys(bounds).length !== 4 ||
    !["x", "y", "width", "height"].every((key) =>
      Number.isSafeInteger(bounds[key]),
    )
  )
    throw new Error("Invalid desktop bounds");
  if (
    Math.abs(bounds.x) > 1000000 ||
    Math.abs(bounds.y) > 1000000 ||
    bounds.width < 160 ||
    bounds.width > 8192 ||
    bounds.height < 240 ||
    bounds.height > 8192
  )
    throw new Error("Desktop profile is out of range");
  if (
    typeof avatarZoom !== "number" ||
    !Number.isFinite(avatarZoom) ||
    avatarZoom < 0.35 ||
    avatarZoom > 3 ||
    typeof locked !== "boolean"
  )
    throw new Error("Invalid desktop scale or lock");
  return {
    bounds: {
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
    },
    avatarZoom,
    locked,
  };
}
export function profileSnapshot({ layout, tuning, desktop }) {
  if (!object(layout)) throw new Error("Invalid stage profile");
  if (
    !["x", "y", "scale", "locked", "crop"].every(
      (key) => layout[key] !== undefined,
    ) ||
    Object.keys(layout).length !== 5
  )
    throw new Error("Incomplete stage profile");
  const stage = sanitizeLayout(layout);
  const capture = { ...recoverTuning({}), ...sanitizeTuning(tuning) };
  return {
    layout: stage,
    tuning: capture,
    ...(desktop === undefined ? {} : { desktop: desktopProfile(desktop) }),
  };
}
export const defaultStage = () => initialState().layout;
