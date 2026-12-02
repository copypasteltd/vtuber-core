export function mountLazyPreview({
  frame,
  toggle,
  placeholder,
  url,
  doc = document,
} = {}) {
  let loaded = false,
    disposed = false,
    active = true;
  const supported = () => typeof frame.removeAttribute === "function";
  function sync() {
    if (disposed) return;
    const wanted = active && toggle.checked && doc.visibilityState !== "hidden";
    if (wanted && !loaded) {
      placeholder.hidden = false;
      placeholder.textContent = "正在加载预览；关闭预览会释放第二份模型…";
      frame.src = url;
      loaded = true;
    } else if (!wanted) {
      if (loaded) {
        if (supported()) frame.removeAttribute("src");
        else frame.src = "about:blank";
        loaded = false;
      }
      placeholder.hidden = false;
      placeholder.textContent = toggle.checked
        ? "控制台在后台，人物预览已释放；回到控制台自动恢复。"
        : "人物预览未加载，避免占用第二份模型内存。需要调整网页/OBS构图时勾选“显示预览”。";
    }
    frame.style.visibility = wanted ? "visible" : "hidden";
    return loaded;
  }
  const change = () => sync();
  toggle.addEventListener("change", change);
  doc.addEventListener?.("visibilitychange", change);
  sync();
  return {
    loaded: () => loaded,
    sync,
    setActive(value) {
      active = Boolean(value);
      return sync();
    },
    setEnabled(value) {
      toggle.checked = Boolean(value);
      return sync();
    },
    dispose() {
      disposed = true;
      toggle.removeEventListener("change", change);
      doc.removeEventListener?.("visibilitychange", change);
      if (loaded && supported()) frame.removeAttribute("src");
      loaded = false;
    },
  };
}
