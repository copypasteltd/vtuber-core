export function mountDesktopEditor({
  api,
  root = document.documentElement,
  doc = document,
  win = window,
  schedule = setTimeout,
  cancel = clearTimeout,
} = {}) {
  if (!api) return () => {};
  const panel = doc.querySelector("#desktop-editor"),
    actor = doc.querySelector("#actor"),
    status = doc.querySelector("#desktop-edit-status");
  let current = { locked: true, avatarZoom: 1 },
    gesture = null,
    serial = 0,
    wheelTimer = null,
    zoomTarget = null,
    zoomBusy = false,
    zoomEpoch = 0,
    disposed = false;
  const bindings = [];
  function on(target, event, fn, options) {
    target.addEventListener(event, fn, options);
    bindings.push(() => target.removeEventListener(event, fn, options));
  }
  function feedback(text = "") {
    status.textContent = text;
  }
  function finish(event) {
    if (
      event?.pointerId !== undefined &&
      gesture &&
      event.pointerId !== gesture.pointer
    )
      return;
    const g = gesture;
    gesture = null;
    if (g) {
      try {
        g.target.releasePointerCapture?.(g.pointer);
      } catch {}
      void invoke("endTransform", g.id);
    }
  }
  function apply(value) {
    if (
      !value ||
      disposed ||
      (Number.isSafeInteger(value.revision) &&
        Number.isSafeInteger(current.revision) &&
        value.revision < current.revision)
    )
      return;
    const previousZoom = current.avatarZoom,
      previousLock = current.locked,
      previousVisible = current.visible;
    current = value;
    root.dataset.pinkDesktopLocked = String(value.locked);
    root.dataset.editable = String(!value.locked);
    root.dataset.pinkDesktopZoom = String(value.avatarZoom ?? 1);
    panel.hidden = value.locked;
    doc.querySelector("#avatar-zoom").textContent =
      Math.round((value.avatarZoom ?? 1) * 100) + "%";
    doc.querySelector("#desktop-bounds-info").textContent =
      value.bounds.width +
      " × " +
      value.bounds.height +
      " · " +
      value.bounds.x +
      ", " +
      value.bounds.y;
    if (previousVisible !== value.visible || previousLock !== value.locked)
      win.dispatchEvent(
        new CustomEvent("pink-desktop-visibility", {
          detail: { visible: value.visible, locked: value.locked },
        }),
      );
    if (previousZoom !== value.avatarZoom)
      win.dispatchEvent(
        new CustomEvent("pink-desktop-view-change", {
          detail: { zoom: value.avatarZoom ?? 1 },
        }),
      );
    if (value.locked) {
      if (!previousLock) zoomEpoch++;
      zoomTarget = null;
      cancel(wheelTimer);
      finish();
    }
  }
  async function invoke(method, ...args) {
    const response = await api[method](...args);
    if (disposed) return response;
    if (response?.ok) {
      if (response.state) apply(response.state);
    } else feedback(response?.error?.message ?? "桌面操作失败，请解锁后重试。");
    return response;
  }
  function down(event) {
    if (current.locked || event.button !== 0 || gesture) return;
    const target = event.target;
    if (target.closest("button,output") && !target.closest("[data-resize]"))
      return;
    const handle = target.closest("[data-resize]");
    const mode = handle?.dataset.resize ?? "move";
    event.preventDefault();
    feedback();
    const id = "g-" + Date.now().toString(36) + "-" + ++serial;
    gesture = { id, pointer: event.pointerId, target: event.currentTarget };
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    } catch {}
    void invoke("beginTransform", mode, id).then((response) => {
      if (!response?.ok && gesture?.id === id) finish();
      else if (response?.ok && gesture?.id !== id)
        void invoke("endTransform", id);
    });
  }
  on(actor, "pointerdown", down);
  on(actor, "lostpointercapture", finish);
  on(doc.querySelector("[data-editor-move]"), "lostpointercapture", finish);
  on(doc.querySelector("[data-editor-move]"), "pointerdown", down);
  for (const handle of doc.querySelectorAll("[data-resize]")) {
    on(handle, "pointerdown", down);
    on(handle, "lostpointercapture", finish);
  }
  on(win, "pointerup", finish);
  on(win, "pointercancel", finish);
  on(win, "blur", finish);
  async function flushZoom() {
    if (disposed || current.locked || zoomBusy || zoomTarget === null) return;
    const epoch = zoomEpoch,
      value = zoomTarget;
    zoomBusy = true;
    try {
      const response = await invoke("setZoom", value);
      if (epoch !== zoomEpoch || disposed || current.locked) return;
      if (!response?.ok) {
        zoomTarget = null;
        return;
      }
      if (zoomTarget === value) zoomTarget = null;
    } finally {
      zoomBusy = false;
      if (!disposed && !current.locked && zoomTarget !== null) void flushZoom();
    }
  }
  function zoom(factor) {
    if (current.locked) return;
    const value = Math.max(
      0.35,
      Math.min(3, (zoomTarget ?? current.avatarZoom ?? 1) * factor),
    );
    zoomTarget = value;
    cancel(wheelTimer);
    wheelTimer = schedule(flushZoom, 35);
  }
  on(
    actor,
    "wheel",
    (e) => {
      if (current.locked) return;
      e.preventDefault();
      zoom(Math.exp(-Math.max(-200, Math.min(200, e.deltaY)) * 0.0015));
    },
    { passive: false },
  );
  on(doc.querySelector("#avatar-smaller"), "click", () => zoom(1 / 1.1));
  on(doc.querySelector("#avatar-larger"), "click", () => zoom(1.1));
  on(doc.querySelector("#desktop-lock-here"), "click", () => {
    finish();
    void invoke("lock");
  });
  on(win, "contextmenu", (e) => {
    if (current.locked) return;
    e.preventDefault();
    finish();
    void invoke("showMenu");
  });
  on(win, "keydown", (e) => {
    if (current.locked || e.ctrlKey || e.altKey || e.metaKey) return;
    const step = e.shiftKey ? 10 : 1;
    if (e.key === "Escape" || e.key.toLowerCase() === "l") {
      e.preventDefault();
      finish();
      void invoke("lock");
      return;
    }
    if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      zoom(1.1);
      return;
    }
    if (e.key === "-") {
      e.preventDefault();
      zoom(1 / 1.1);
      return;
    }
    const directions = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    if (directions[e.key]) {
      e.preventDefault();
      finish();
      const [x, y] = directions[e.key],
        edge = e.target?.closest?.("[data-resize]")?.dataset.resize;
      const delta = edge
        ? {
            ...(edge.includes("w")
              ? { x, width: -x }
              : edge.includes("e")
                ? { width: x }
                : {}),
            ...(edge.includes("n")
              ? { y, height: -y }
              : edge.includes("s")
                ? { height: y }
                : {}),
          }
        : { x, y };
      void invoke("nudge", delta);
    }
  });
  const off = api.onState(apply);
  void api.getState().then((response) => {
    if (response?.ok) apply(response.state);
  });
  return () => {
    disposed = true;
    finish();
    cancel(wheelTimer);
    off?.();
    bindings.forEach((fn) => fn());
  };
}
if (typeof window !== "undefined" && window.pinkOverlay) {
  const dispose = mountDesktopEditor({ api: window.pinkOverlay });
  window.addEventListener("pagehide", dispose, { once: true });
}
