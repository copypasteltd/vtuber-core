export function mountModelControls({
  doc = document,
  win = window,
  request,
  getCatalog,
  getState,
} = {}) {
  const $ = (selector) => doc.querySelector(selector);
  let catalog = { revision: 0, activeId: "pink-sakura", models: [] },
    state = null,
    busy = false,
    disposed = false;
  const listeners = [];
  const info = (message, error = false) => {
    const node = $("#models-feedback");
    node.textContent = message;
    node.classList.toggle("error", error);
  };
  function on(selector, event, fn) {
    const node = $(selector);
    if (node) {
      node.addEventListener(event, fn);
      listeners.push(() => node.removeEventListener(event, fn));
    }
  }
  function selected() {
    const row = catalog.models.find(
      (model) => model.id === $("#models-select").value,
    );
    if (!row) throw new Error("请先选择角色");
    return row;
  }
  function details() {
    try {
      const row = selected();
      $("#models-detail").textContent =
        row.name +
        " · " +
        row.fileCount +
        "文件 · " +
        (row.bytes / 1024 / 1024).toFixed(1) +
        "MiB · MOC v" +
        row.mocVersion +
        " · " +
        row.expressions.length +
        "表情 / " +
        row.motions.reduce((sum, item) => sum + item.count, 0) +
        "动作";
      $("#models-license").textContent =
        row.license +
        (row.warnings.length ? "；" + row.warnings.join("；") : "");
      $("#models-delete").disabled =
        busy || row.builtin || row.id === catalog.activeId;
    } catch {}
  }
  function render(next) {
    if (!next || !Array.isArray(next.models)) throw new Error("角色列表无效");
    catalog = next;
    if (next.readOnly) info(next.error || "角色库只读保护", true);
    const choice = $("#models-select").value;
    $("#models-select").replaceChildren();
    for (const row of next.models) {
      const option = doc.createElement("option");
      option.value = row.id;
      option.textContent =
        row.name +
        (row.id === next.activeId ? " · 当前" : "") +
        (row.builtin ? " · 内置" : "");
      $("#models-select").append(option);
    }
    $("#models-select").value = next.models.some((row) => row.id === choice)
      ? choice
      : next.activeId;
    details();
  }
  async function refresh() {
    const next = await getCatalog();
    if (!disposed) render(next);
    return next;
  }
  function setBusy(value) {
    busy = value;
    for (const id of [
      "models-select",
      "models-zip",
      "models-native",
      "models-activate",
      "models-export",
      "models-refresh",
      "models-delete",
    ]) {
      const node = $("#" + id);
      if (node)
        node.disabled =
          value ||
          (catalog.readOnly &&
            ["models-zip", "models-native", "models-delete"].includes(id)) ||
          (id === "models-native" && !win.pinkDesktop?.importModel);
    }
    $("#models-panel").setAttribute("aria-busy", String(value));
    details();
  }
  async function action(fn) {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (error) {
      info(error.message, true);
    } finally {
      if (!disposed) {
        setBusy(false);
        await refresh().catch((error) => info(error.message, true));
      }
    }
  }
  on("#models-refresh", "click", () =>
    action(async () => {
      await refresh();
      info("角色库已刷新。");
    }),
  );
  on("#models-select", "change", details);
  on("#models-zip", "click", () => $("#models-file").click());
  on("#models-file", "change", () =>
    action(async () => {
      const file = $("#models-file").files?.[0];
      if (!file) return;
      try {
        if (
          !file.name.toLowerCase().endsWith(".zip") ||
          file.size < 1 ||
          file.size > 128 * 1024 * 1024
        )
          throw new Error("请选择不超过128MiB的完整模型ZIP");
        info("正在导入并校验资源引用，请勿关闭控制台…");
        const params = new URLSearchParams({
            revision: String(catalog.revision),
          }),
          entry = $("#models-entry").value.trim();
        if (entry) params.set("entry", entry);
        const key =
          new URLSearchParams(win.location?.search ?? location.search).get(
            "key",
          ) ?? "";
        params.set("key", key);
        const response = await fetch("/api/models/import?" + params, {
          method: "POST",
          headers: { "Content-Type": "application/zip", "X-Pink-Key": key },
          body: file,
          signal: AbortSignal.timeout(150000),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "导入失败");
        render(result.catalog);
        $("#models-select").value = result.model.id;
        details();
        info(
          result.duplicate
            ? "相同模型包已在角色库中，没有重复导入。"
            : "角色已导入。请选择“切换到所选角色”加载；当前角色未改变。",
        );
      } finally {
        $("#models-file").value = "";
      }
    }),
  );
  on("#models-native", "click", () =>
    action(async () => {
      info("请选择.model3.json或完整模型ZIP；只复制播放资源，不修改源文件。");
      const result = await win.pinkDesktop.importModel();
      if (!result.ok) throw new Error(result.error.message);
      if (result.canceled) {
        info("已取消导入。");
        return;
      }
      render(result.catalog);
      $("#models-select").value = result.model.id;
      details();
      info(
        result.duplicate
          ? "此模型包已存在。"
          : "导入完成，当前角色未改变；确认后可切换。",
      );
    }),
  );
  on("#models-activate", "click", () =>
    action(async () => {
      const row = selected();
      if (row.id === catalog.activeId) {
        info("已是当前角色。");
        return;
      }
      if (getState()?.tracking.status !== "stopped")
        throw new Error("请先停止面捕或模拟，再切换角色");
      if (
        !win.confirm(
          "切换到“" +
            row.name +
            "”？桌面和OBS/网页舞台会重新加载角色。布局保留，不开启相机。",
        )
      )
        return;
      info("正在切换并加载角色，请稍候…");
      await request("/api/models/activate", { id: row.id });
      catalog.activeId = row.id;
      await refresh();
      info(
        "已切换到“" +
          row.name +
          "”，等待人物舞台报告加载结果。若失败，可切回内置Pink Sakura。",
      );
    }),
  );
  on("#models-export", "click", () =>
    action(async () => {
      const row = selected();
      info("正在打包角色播放资源及随附许可说明…");
      if (win.pinkDesktop?.exportModel) {
        const result = await win.pinkDesktop.exportModel({
          id: row.id,
          name: row.name,
        });
        if (!result.ok) throw new Error(result.error.message);
        info(
          result.canceled
            ? "已取消导出。"
            : "已导出模型ZIP。请遵守作者许可，导出不产生额外再分发权。",
        );
        return;
      }
      const key =
        new URLSearchParams(win.location?.search ?? location.search).get(
          "key",
        ) ?? "";
      const response = await fetch(
        "/api/models/export?id=" +
          encodeURIComponent(row.id) +
          "&key=" +
          encodeURIComponent(key),
        { headers: { "X-Pink-Key": key }, signal: AbortSignal.timeout(150000) },
      );
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error ?? "导出失败");
      }
      const blob = await response.blob(),
        url = URL.createObjectURL(blob),
        link = doc.createElement("a");
      link.href = url;
      link.download = row.name.replace(/[<>:"/\|?*]/g, "_") + "-runtime.zip";
      doc.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      info("模型ZIP已交给浏览器下载。请遵守作者许可；不包含Cubism可编辑工程。");
    }),
  );
  on("#models-delete", "click", () =>
    action(async () => {
      const row = selected();
      if (row.builtin || row.id === catalog.activeId)
        throw new Error("请先切到其它角色；内置Pink不能删除");
      if (
        !win.confirm(
          "删除角色库中的“" + row.name + "”？只删除导入副本，原文件不受影响。",
        )
      )
        return;
      const result = await request("/api/models/delete", {
        id: row.id,
        expectedRevision: catalog.revision,
      });
      render(result.catalog);
      info("已删除导入副本，源模型未修改。");
    }),
  );
  on("#models-play-motion", "click", () =>
    action(async () => {
      const value = $("#models-motion").value;
      if (!value) throw new Error("当前角色没有可播放动作");
      const motion = JSON.parse(value);
      await request("/api/command", {
        type: "motion",
        name: motion.group,
        index: motion.index,
      });
      info("动作已发送；非手势动作请停止面捕后播放。");
    }),
  );
  let capabilityKey = "";
  function updateState(next) {
    state = next;
    const model = next?.model;
    if (!model) return;
    $("#models-active").textContent = "当前：" + model.name;
    const signature = JSON.stringify([model.id, model.motions]);
    if (signature !== capabilityKey) {
      capabilityKey = signature;
      $("#models-motion").replaceChildren();
      for (const group of model.motions)
        for (let index = 0; index < group.count; index++) {
          const option = doc.createElement("option");
          option.value = JSON.stringify({ group: group.group, index });
          option.textContent = group.group + " [" + (index + 1) + "]";
          $("#models-motion").append(option);
        }
      if (!model.motions.length) {
        const option = doc.createElement("option");
        option.value = "";
        option.textContent = "当前角色无动作资源";
        $("#models-motion").append(option);
      }
      $("#models-play-motion").disabled = !model.motions.length;
    }
    if (catalog.activeId !== model.id) {
      catalog.activeId = model.id;
      void refresh().catch(() => {});
    }
  }
  setBusy(false);
  void refresh().catch((error) =>
    info("角色库载入失败：" + error.message, true),
  );
  return {
    updateState,
    refresh,
    dispose() {
      disposed = true;
      listeners.forEach((off) => off());
    },
  };
}
