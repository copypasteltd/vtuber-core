import {
  DEFAULT_TUNING,
  sanitizeTuning,
  recoverTuning,
} from "./capture-tuning.mjs";
const fields = {
  headGain: "头部幅度",
  mouthGain: "张嘴幅度",
  gazeGain: "视线幅度",
  smoothing: "平滑强度",
  mouthDeadzone: "闭嘴死区",
  targetFps: "目标识别帧率",
};
export function mountStudioControls({
  doc = document,
  win = window,
  request,
  getCatalog,
  getSnapshot,
  applyTuning,
  getPerformance,
} = {}) {
  const $ = (selector) => doc.querySelector(selector);
  let tuning = recoverTuning({}),
    catalog = { revision: 0, profiles: [] },
    busy = false,
    disposed = false;
  const subscriptions = [];
  function listen(selector, event, fn) {
    const target = $(selector);
    if (!target) return;
    target.addEventListener(event, fn);
    subscriptions.push(() => target.removeEventListener(event, fn));
  }
  function notice(selector, message, error = false) {
    const target = $(selector);
    if (!target) return;
    target.textContent = message;
    target.classList.toggle("error", error);
  }
  function setBusy(value) {
    busy = value;
    for (const id of [
      "profile-save",
      "profile-update",
      "profile-delete",
      "profile-stage",
      "profile-tuning",
      "profile-desktop",
      "profile-refresh",
    ]) {
      const target = $("#" + id);
      if (target)
        target.disabled =
          value ||
          (Boolean(catalog.readOnly) && id !== "profile-refresh") ||
          (id === "profile-desktop" && !win.pinkDesktop);
    }
  }
  function fillTuning(value) {
    const next = recoverTuning(value);
    if (JSON.stringify(next) === JSON.stringify(tuning)) return;
    tuning = next;
    for (const field of Object.keys(fields)) {
      const input = $("#tuning-" + field),
        output = $("#tuning-" + field + "-value");
      if (input && doc.activeElement !== input)
        input.value = String(tuning[field]);
      if (output)
        output.textContent =
          field === "targetFps"
            ? tuning[field] + " fps"
            : field === "mouthDeadzone"
              ? Math.round(tuning[field] * 1000) / 10 + "%"
              : Math.round(tuning[field] * 1000) / 10 + "%";
    }
  }
  function chosen() {
    const id = $("#profile-select")?.value;
    const profile = catalog.profiles.find((row) => row.id === id);
    if (!profile) throw new Error("请先选择一个已保存配置");
    return profile;
  }
  function renderCatalog(next) {
    catalog = next;
    if (next.readOnly) notice("#profile-feedback", next.error, true);
    setBusy(busy);
    const select = $("#profile-select");
    if (!select) return;
    const selected = select.value;
    select.replaceChildren();
    const empty = doc.createElement("option");
    empty.value = "";
    empty.textContent = "选择已保存配置（" + next.profiles.length + "/20）";
    select.append(empty);
    for (const profile of next.profiles) {
      const option = doc.createElement("option");
      option.value = profile.id;
      option.textContent =
        profile.name + (profile.desktop ? " · 含桌面" : " · 舞台/面捕");
      select.append(option);
    }
    if (next.profiles.some((row) => row.id === selected))
      select.value = selected;
  }
  async function refresh() {
    const next = await getCatalog();
    if (!disposed) renderCatalog(next);
    return next;
  }
  async function action(fn) {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (error) {
      notice("#profile-feedback", error.message, true);
      await refresh().catch(() => {});
    } finally {
      if (!disposed) setBusy(false);
    }
  }
  function draft(replaceId) {
    const name = $("#profile-name").value;
    return {
      name,
      replaceId,
      expectedRevision: catalog.revision,
      ...(getSnapshot().desktop ? { desktop: getSnapshot().desktop } : {}),
    };
  }
  for (const field of Object.keys(fields))
    listen("#tuning-" + field, "input", () => {
      const output = $("#tuning-" + field + "-value");
      const n = Number($("#tuning-" + field).value);
      if (output)
        output.textContent =
          field === "targetFps" ? n + " fps" : Math.round(n * 1000) / 10 + "%";
    });
  listen("#tuning-save", "click", async () => {
    const button = $("#tuning-save");
    button.disabled = true;
    try {
      const patch = sanitizeTuning(
        Object.fromEntries(
          Object.keys(fields).map((field) => [
            field,
            Number($("#tuning-" + field).value),
          ]),
        ),
      );
      const result = await request("/api/tuning", { tuning: patch });
      applyTuning(result.tuning);
      tuning = {};
      fillTuning(result.tuning);
      notice(
        "#tuning-feedback",
        "已保存，当前和下次面捕均使用这些参数；不会启动相机。",
      );
    } catch (error) {
      notice("#tuning-feedback", error.message, true);
    } finally {
      button.disabled = false;
    }
  });
  listen("#tuning-reset", "click", async () => {
    try {
      const result = await request("/api/tuning", {
        tuning: { ...DEFAULT_TUNING },
      });
      applyTuning(result.tuning);
      tuning = {};
      fillTuning(result.tuning);
      notice("#tuning-feedback", "已恢复默认面捕参数。");
    } catch (error) {
      notice("#tuning-feedback", error.message, true);
    }
  });
  listen("#profile-save", "click", () =>
    action(async () => {
      const result = await request("/api/profiles/save", draft());
      renderCatalog(result.catalog);
      $("#profile-select").value = result.profile.id;
      notice(
        "#profile-feedback",
        "已保存“" + result.profile.name + "”；保存不会移动人物或开启相机。",
      );
    }),
  );
  listen("#profile-update", "click", () =>
    action(async () => {
      const profile = chosen();
      if (
        !win.confirm(
          "用当前布局和面捕参数更新“" + profile.name + "”？原配置会被替换。",
        )
      )
        return;
      const result = await request("/api/profiles/save", draft(profile.id));
      renderCatalog(result.catalog);
      $("#profile-select").value = result.profile.id;
      notice("#profile-feedback", "配置已更新。");
    }),
  );
  listen("#profile-delete", "click", () =>
    action(async () => {
      const profile = chosen();
      if (!win.confirm("删除“" + profile.name + "”？不会改变当前布局。"))
        return;
      const result = await request("/api/profiles/delete", {
        id: profile.id,
        expectedRevision: catalog.revision,
      });
      renderCatalog(result.catalog);
      notice("#profile-feedback", "已删除配置；当前人物未改变。");
    }),
  );
  listen("#profile-refresh", "click", () =>
    action(async () => {
      await refresh();
      notice("#profile-feedback", "配置列表已刷新。");
    }),
  );
  listen("#profile-select", "change", () => {
    const profile = catalog.profiles.find(
      (row) => row.id === $("#profile-select").value,
    );
    if (profile) {
      $("#profile-name").value = profile.name;
      notice(
        "#profile-feedback",
        "已选择“" + profile.name + "”。选择不会应用；请点下方对应范围。",
      );
    }
  });
  for (const scope of ["stage", "tuning"])
    listen("#profile-" + scope, "click", () =>
      action(async () => {
        const profile = chosen();
        if (
          !win.confirm(
            "将“" +
              profile.name +
              "”应用到" +
              (scope === "stage"
                ? "OBS/网页舞台位置和构图（可覆盖该舞台锁定）"
                : "面捕灵敏度与帧率") +
              "？桌面窗口和相机启停不会改变。",
          )
        )
          return;
        await request("/api/profiles/apply", {
          id: profile.id,
          scope,
          expectedRevision: catalog.revision,
        });
        if (scope === "tuning") {
          applyTuning(profile.tuning);
          tuning = {};
          fillTuning(profile.tuning);
        }
        notice(
          "#profile-feedback",
          "已应用到" +
            (scope === "stage" ? "OBS/网页舞台" : "面捕参数") +
            "，其他范围未改变。",
        );
      }),
    );
  listen("#profile-desktop", "click", () =>
    action(async () => {
      const profile = chosen();
      if (!win.pinkDesktop) throw new Error("请在桌面版应用桌面配置");
      if (!profile.desktop)
        throw new Error("此配置没有桌面窗口设置，请在桌面版另存一个");
      if (
        !win.confirm(
          "应用“" +
            profile.name +
            "”的桌面位置、边框、人物缩放和锁定？OBS舞台与相机不变。",
        )
      )
        return;
      const latest = await getCatalog();
      if (latest.revision !== catalog.revision) {
        renderCatalog(latest);
        throw new Error("配置已由其他控制台修改，请重新选择并应用");
      }
      const result = await win.pinkDesktop.applyProfile(profile.desktop);
      if (!result.ok) throw new Error(result.error.message);
      notice("#profile-feedback", "桌面配置已应用，OBS舞台和相机未改变。");
    }),
  );
  listen("#copy-diagnostics", "click", async () => {
    try {
      const snapshot = getSnapshot();
      await win.navigator.clipboard.writeText(
        JSON.stringify(
          {
            app: "Pink Stage",
            at: new Date().toISOString(),
            performance: getPerformance(),
            captureTuning: tuning,
            input: snapshot.input,
            model: snapshot.model,
            privacy:
              "No images, landmarks, credentials, URLs or device identifiers",
          },
          null,
          2,
        ),
      );
      notice("#perf-feedback", "已复制无画面、无密钥的诊断摘要。");
    } catch {
      notice("#perf-feedback", "无法复制，请查看下面的数值。", true);
    }
  });
  tuning = {};
  fillTuning(DEFAULT_TUNING);
  setBusy(false);
  void refresh().catch((error) =>
    notice("#profile-feedback", "配置载入失败：" + error.message, true),
  );
  return {
    updateTuning: fillTuning,
    performance(value) {
      const show = (id, text) => {
        const target = $(id);
        if (target) target.textContent = text;
      };
      show("#perf-input-fps", value.inputFps + " fps");
      show("#perf-inference-fps", value.inferenceFps + " fps");
      show(
        "#perf-compute",
        value.computeMs
          ? value.computeMs.average + " / " + value.computeMs.p95 + " ms"
          : "等待识别",
      );
      show(
        "#perf-roundtrip",
        value.roundTripMs ? value.roundTripMs.average + " ms" : "—",
      );
      show("#perf-relay", value.relayMs ? value.relayMs.average + " ms" : "—");
      show("#perf-skipped", String(value.skipped));
      show(
        "#perf-no-face",
        value.noFacePercent === null ? "—" : value.noFacePercent + "%",
      );
      show("#perf-uptime", value.uptimeSeconds + " 秒");
    },
    dispose() {
      disposed = true;
      subscriptions.forEach((off) => off());
    },
  };
}
