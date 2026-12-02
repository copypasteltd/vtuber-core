export class InputDiagnostics {
  constructor(now = () => performance.now()) {
    this.now = now;
    this.reset();
  }
  reset(mode = "none", source = "未选择输入") {
    this.mode = mode;
    this.source = source;
    this.phase = "stopped";
    this.frames = 0;
    this.width = 0;
    this.height = 0;
    this.lastFrameAt = null;
    this.engine = "未载入";
    this.results = 0;
    this.faces = null;
    this.lastResultAt = null;
    this.lastRelayAt = null;
    this.error = "";
    this.note = "";
  }
  begin(mode, source) {
    this.reset(mode, source);
    this.phase = "starting";
  }
  frame(width, height) {
    if (
      !Number.isFinite(width) ||
      !Number.isFinite(height) ||
      width <= 0 ||
      height <= 0
    )
      throw new Error("输入帧尺寸无效");
    this.width = width;
    this.height = height;
    this.frames++;
    this.lastFrameAt = this.now();
    this.phase = "receiving";
    this.error = "";
  }
  result(faces) {
    this.results++;
    this.faces = Number.isFinite(faces) ? Math.max(0, Math.floor(faces)) : 0;
    this.lastResultAt = this.now();
  }
  relayed() {
    this.lastRelayAt = this.now();
  }
  stop(reason = "", error = false) {
    this.phase = error ? "error" : "stopped";
    this.error = error ? reason : "";
    this.note = reason;
    this.faces = null;
  }
  snapshot() {
    const now = this.now();
    return {
      mode: this.mode,
      source: this.source,
      phase: this.phase,
      frames: this.frames,
      width: this.width,
      height: this.height,
      frameAge:
        this.lastFrameAt === null ? null : Math.max(0, now - this.lastFrameAt),
      engine: this.engine,
      results: this.results,
      faces: this.faces,
      resultAge:
        this.lastResultAt === null
          ? null
          : Math.max(0, now - this.lastResultAt),
      relayAge:
        this.lastRelayAt === null ? null : Math.max(0, now - this.lastRelayAt),
      error: this.error,
      note: this.note,
    };
  }
}
export function createRawPreview({
  canvas,
  container,
  empty,
  toggle,
  mirror,
  collectPixelStats = false,
}) {
  const context = canvas.getContext("2d", { alpha: false });
  const statsCanvas =
    collectPixelStats && canvas.ownerDocument?.createElement
      ? canvas.ownerDocument.createElement("canvas")
      : null;
  const statsContext = statsCanvas?.getContext("2d", {
    willReadFrequently: true,
  });
  if (statsCanvas) {
    statsCanvas.width = 32;
    statsCanvas.height = 18;
  }
  let hasFrame = false;
  let drawn = 0,
    lastDrawAt = 0,
    statsAt = 0,
    pixelStats = null;
  function clear() {
    context.clearRect(0, 0, canvas.width, canvas.height);
    canvas.width = 1;
    canvas.height = 1;
    hasFrame = false;
    drawn = 0;
    lastDrawAt = 0;
    pixelStats = null;
    canvas.hidden = true;
    empty.hidden = false;
  }
  function visibility() {
    container.hidden = !toggle.checked;
    canvas.style.transform = mirror.checked ? "scaleX(-1)" : "none";
    if (!toggle.checked) clear();
  }
  function draw(image) {
    if (!toggle.checked) return;
    const width = image.width ?? image.videoWidth,
      height = image.height ?? image.videoHeight;
    if (!width || !height) return;
    const scale = Math.min(1, 640 / width, 480 / height);
    const w = Math.max(1, Math.round(width * scale)),
      h = Math.max(1, Math.round(height * scale));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    context.drawImage(image, 0, 0, w, h);
    hasFrame = true;
    drawn++;
    lastDrawAt = performance.now();
    if (
      collectPixelStats &&
      typeof context.getImageData === "function" &&
      lastDrawAt - statsAt > 1000
    ) {
      statsAt = lastDrawAt;
      try {
        if (statsContext) statsContext.drawImage(image, 0, 0, 32, 18);
        const data = statsContext
          ? statsContext.getImageData(0, 0, 32, 18).data
          : context.getImageData(0, 0, Math.min(w, 32), Math.min(h, 18)).data;
        let sum = 0,
          max = 0,
          min = 255,
          n = 0;
        for (let i = 0; i < data.length; i += 64)
          for (let c = 0; c < 3; c++) {
            const v = data[i + c];
            sum += v;
            min = Math.min(min, v);
            max = Math.max(max, v);
            n++;
          }
        pixelStats = {
          mean: Math.round((sum / Math.max(1, n)) * 100) / 100,
          min,
          max,
        };
      } catch {
        pixelStats = null;
      }
    }
    canvas.hidden = false;
    empty.hidden = true;
  }
  toggle.addEventListener("change", visibility);
  mirror.addEventListener("change", visibility);
  clear();
  visibility();
  return {
    draw,
    clear,
    setEnabled(value) {
      toggle.checked = Boolean(value);
      visibility();
    },
    enabled: () => toggle.checked,
    hasFrame: () => hasFrame,
    stats: () => ({
      visible: toggle.checked && !canvas.hidden,
      width: canvas.width,
      height: canvas.height,
      drawn,
      lastDrawAt,
      pixelStats,
    }),
    destroy() {
      clear();
      toggle.removeEventListener("change", visibility);
      mirror.removeEventListener("change", visibility);
    },
  };
}
