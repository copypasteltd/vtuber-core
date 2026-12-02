export const RESOURCE_MODES = Object.freeze({
  low: Object.freeze({
    name: "低资源（推荐）",
    desktopMiB: 24,
    previewMiB: 8,
    stageMiB: 64,
    activeFps: 30,
    idleFps: 10,
  }),
  balanced: Object.freeze({
    name: "均衡",
    desktopMiB: 64,
    previewMiB: 24,
    stageMiB: 128,
    activeFps: 30,
    idleFps: 15,
  }),
  quality: Object.freeze({
    name: "高画质",
    desktopMiB: 384,
    previewMiB: 128,
    stageMiB: 384,
    activeFps: 60,
    idleFps: 30,
  }),
});
export const DEFAULT_RESOURCE_MODE = "low";
export function resourceMode(value) {
  if (typeof value !== "string" || !Object.hasOwn(RESOURCE_MODES, value))
    throw new Error("请选择低资源、均衡或高画质模式");
  return value;
}
export function renderPolicy(mode = DEFAULT_RESOURCE_MODE, role = "desktop") {
  const id = Object.hasOwn(RESOURCE_MODES, mode) ? mode : DEFAULT_RESOURCE_MODE;
  const p = RESOURCE_MODES[id];
  return {
    mode: id,
    name: p.name,
    textureBudgetMiB:
      role === "desktop"
        ? p.desktopMiB
        : role === "preview"
          ? p.previewMiB
          : p.stageMiB,
    activeFps: p.activeFps,
    idleFps: p.idleFps,
  };
}
export function fitInputSize(width, height, maxSide = 640) {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width < 1 ||
    height < 1
  )
    return null;
  const ratio = Math.min(1, maxSide / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  };
}
export class FramePacer {
  constructor() {
    this.last = null;
  }
  due(now, fps) {
    if (!Number.isFinite(now) || fps <= 0) return false;
    if (this.last === null || now - this.last >= 1000 / fps - 0.5) {
      this.last = now;
      return true;
    }
    return false;
  }
  reset() {
    this.last = null;
  }
}
