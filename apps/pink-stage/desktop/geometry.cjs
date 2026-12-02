"use strict";
const EDGES = new Set(["move", "n", "s", "e", "w", "ne", "nw", "se", "sw"]);
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
function zoomValue(value) {
  if (typeof value !== "number" || !Number.isFinite(value))
    throw new Error("Invalid avatar zoom");
  return Math.round(clamp(value, 0.35, 3) * 1000) / 1000;
}
function transformBounds(
  bounds,
  mode,
  dx,
  dy,
  area,
  minWidth = 160,
  minHeight = 240,
) {
  if (
    !EDGES.has(mode) ||
    ![dx, dy, ...Object.values(bounds), ...Object.values(area)].every(
      Number.isFinite,
    )
  )
    throw new Error("Invalid desktop transform");
  const a = {
    left: area.x,
    top: area.y,
    right: area.x + area.width,
    bottom: area.y + area.height,
  };
  const minW = Math.min(minWidth, area.width),
    minH = Math.min(minHeight, area.height);
  let left = bounds.x,
    top = bounds.y,
    right = bounds.x + bounds.width,
    bottom = bounds.y + bounds.height;
  if (mode === "move") {
    left = clamp(left + dx, a.left, a.right - bounds.width);
    top = clamp(top + dy, a.top, a.bottom - bounds.height);
    return {
      x: Math.round(left),
      y: Math.round(top),
      width: bounds.width,
      height: bounds.height,
    };
  }
  if (mode.includes("w")) left = clamp(left + dx, a.left, right - minW);
  if (mode.includes("e")) right = clamp(right + dx, left + minW, a.right);
  if (mode.includes("n")) top = clamp(top + dy, a.top, bottom - minH);
  if (mode.includes("s")) bottom = clamp(bottom + dy, top + minH, a.bottom);
  return {
    x: Math.round(left),
    y: Math.round(top),
    width: Math.round(right - left),
    height: Math.round(bottom - top),
  };
}
module.exports = { EDGES, zoomValue, transformBounds };
