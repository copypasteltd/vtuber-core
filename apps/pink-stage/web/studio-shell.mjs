const VIEWS = new Set(["studio", "input", "models", "output", "settings"]);
export function validStudioView(value) {
  return VIEWS.has(value) ? value : "studio";
}
export function mountStudioShell({
  doc = document,
  win = window,
  lazyPreview,
  onNavigate = () => {},
} = {}) {
  const $ = (s) => doc.querySelector(s),
    all = (s) => Array.from(doc.querySelectorAll(s)),
    root = doc.documentElement,
    subscriptions = [];
  let current = "studio",
    disposed = false,
    windowBusy = false,
    lastModelId = null,
    lastLayoutMap = null,
    lastPreviewLoaded,
    lastPreviewLoading;
  function listen(target, event, fn) {
    target?.addEventListener?.(event, fn);
    subscriptions.push(() => target?.removeEventListener?.(event, fn));
  }
  function navigate(value, { writeHash = true } = {}) {
    const next = validStudioView(value);
    current = next;
    for (const view of all("[data-view]")) {
      const active = view.dataset.view === next;
      view.hidden = !active;
      view.classList.toggle("is-active", active);
    }
    for (const button of all(".nav-item[data-view-target]")) {
      const active = button.dataset.viewTarget === next;
      button.classList.toggle("is-active", active);
      if (active) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    }
    if (root) root.dataset.studioView = next;
    lazyPreview?.setActive?.(next === "studio");
    const main = $("#workspace-content");
    if (main) main.scrollTop = 0;
    if (writeHash && win.history?.replaceState)
      try {
        win.history.replaceState(null, "", "#" + next);
      } catch {}
    onNavigate(next);
    syncPreview();
    return next;
  }
  for (const button of all("[data-view-target]"))
    listen(button, "click", () => navigate(button.dataset.viewTarget));
  listen(win, "hashchange", () =>
    navigate(String(win.location?.hash ?? "").slice(1), { writeHash: false }),
  );
  listen(win, "keydown", (event) => {
    const tag = doc.activeElement?.tagName;
    if (
      ["INPUT", "TEXTAREA", "SELECT"].includes(tag) ||
      doc.activeElement?.isContentEditable
    )
      return;
    if (
      event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      /^[1-5]$/.test(event.key)
    ) {
      event.preventDefault();
      navigate(
        ["studio", "input", "models", "output", "settings"][
          Number(event.key) - 1
        ],
      );
    }
  });
  function syncPreview() {
    const frame = $("#preview"),
      container = frame?.closest?.(".preview-frame");
    if (!container) return;
    const loaded = Boolean(lazyPreview?.loaded());
    const loading = loaded && !$("#preview-loading")?.hidden;
    if (loaded !== lastPreviewLoaded) {
      lastPreviewLoaded = loaded;
      container.classList.toggle("is-live", loaded);
    }
    if (loading !== lastPreviewLoading) {
      lastPreviewLoading = loading;
      container.classList.toggle("is-loading", loading);
    }
    const poster = $("#stage-poster");
    const posterHidden = lastModelId !== null && lastModelId !== "pink-sakura";
    if (poster && poster.hidden !== posterHidden) poster.hidden = posterHidden;
  }
  listen($("#preview-toggle"), "change", syncPreview);
  listen($("#preview"), "load", syncPreview);
  listen($("#preview-enable"), "click", () => {
    lazyPreview?.setEnabled(true);
    onNavigate(current);
    syncPreview();
  });
  if (typeof win.pinkDesktop?.windowControl === "function") {
    $("#window-controls").hidden = false;
    root.classList.add("desktop-shell");
    root.dataset.pinkDesktopShell = "true";
    const applyWindow = (state) => {
      if (!state || typeof state.maximized !== "boolean") return;
      root.dataset.pinkWindowMaximized = String(state.maximized);
      $("#window-maximize")?.setAttribute(
        "aria-label",
        state.maximized ? "还原窗口" : "最大化窗口",
      );
      if ($("#window-maximize"))
        $("#window-maximize").title = state.maximized ? "还原" : "最大化";
    };
    const invokeWindow = async (action) => {
      if (windowBusy) return;
      windowBusy = true;
      try {
        const reply = await win.pinkDesktop.windowControl(action);
        if (reply.ok) applyWindow(reply.window);
        else if ($("#message"))
          $("#message").textContent =
            reply.error?.message ?? "窗口操作失败，请重试。";
      } finally {
        windowBusy = false;
      }
    };
    for (const [id, action] of [
      ["window-minimize", "minimize"],
      ["window-maximize", "toggle-maximize"],
      ["window-close", "close"],
    ])
      listen($("#" + id), "click", () => invokeWindow(action));
    listen($(".titlebar"), "dblclick", (event) => {
      if (event.target.closest?.("button,a,input,select")) return;
      void invokeWindow("toggle-maximize");
    });
    void invokeWindow("get-state");
    if (win.pinkDesktop.onWindowState)
      subscriptions.push(win.pinkDesktop.onWindowState(applyWindow));
  }
  listen($("#open-studio-help"), "click", () =>
    $("#studio-help")?.showModal?.(),
  );
  listen($("#close-studio-help"), "click", () => $("#studio-help")?.close?.());
  navigate(String(win.location?.hash ?? "").slice(1), { writeHash: false });
  return {
    navigate,
    current: () => current,
    syncPreview,
    updateState(state) {
      if (disposed) return;
      lastModelId = state?.model?.id ?? null;
      const phase = state?.tracking?.status;
      const text =
        phase === "tracking"
          ? "面捕已连接，面部表情正在驱动角色。"
          : phase === "lost"
            ? "输入已连接，等待检测到人脸。"
            : phase === "simulated"
              ? "正在演示面部参数；没有打开相机。"
              : "相机尚未连接，角色可以先独立演出。";
      if ($("#session-summary") && $("#session-summary").textContent !== text)
        $("#session-summary").textContent = text;
      const layout = state?.layout,
        map = $("#layout-map-actor");
      if (layout && map) {
        if (!lastLayoutMap ||
            ["x", "y", "scale", "crop", "locked"].some(
              (key) => layout[key] !== lastLayoutMap[key])) {
          lastLayoutMap = { x: layout.x, y: layout.y, scale: layout.scale,
            crop: layout.crop, locked: layout.locked };
          map.style.left = layout.x + "%";
          map.style.top = layout.y + "%";
          map.style.width = Math.min(32, 14 * layout.scale) + "%";
          map.style.height =
            Math.min(83, (layout.crop === "half" ? 39 : 65) * layout.scale) +
            "%";
          map.dataset.locked = String(layout.locked);
        }
      }
      syncPreview();
    },
    dispose() {
      disposed = true;
      subscriptions.forEach((fn) => fn());
    },
  };
}
