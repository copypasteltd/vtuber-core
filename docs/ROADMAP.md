# Estimated roadmap / 估算路线图

**2026-12-03 → 2026-12-15.** This is a 12-calendar-day planning window from kickoff to a readiness decision (13 dated calendar positions). Dates and durations are estimates, not completed work, delivery promises or authorization to open cameras. It schedules follow-up evidence and improvements for the existing runtime.

**2026-12-03 → 2026-12-15。** 从启动到就绪性决策相隔 12 个自然日，覆盖 13 个日期点。日期与工期均为估算，不表示任务已完成、交付承诺或授权开启摄像头。本计划安排现有运行时后续证据验证与改善。

![Estimated English roadmap](diagrams/roadmap.en.svg)

[中文预览](diagrams/roadmap.zh.svg) · [English Mermaid source](diagrams/roadmap.en.mmd) · [中文 Mermaid 源码](diagrams/roadmap.zh.mmd) · [English calendar](diagrams/roadmap.en.ics) · [中文日历](diagrams/roadmap.zh.ics) · [Shared dated schedule](diagrams/roadmap.schedule.json)

## Plan and checkpoints / 计划与检查点

| Work / 工作 | Estimated dates / 估算日期 | Exit evidence / 退出依据 |
| --- | --- | --- |
| A1 · Human rear-camera accuracy / 真人后摄准确性 | Dec 03–05 / 12月03–05日 | With explicit user action and consent: measure neutral calibration, head yaw/pitch/roll, blink, gaze, mouth, occlusion and camera disconnect/restart. Record metrics, settings and known misses; synthetic fixtures do not count as physical-camera evidence. / 用户明确操作且同意后，测量中性校准、头姿、眨眼、视线、口型、遮挡与断连重启，记录指标、设置与失败项；合成样本不算实机证据。 |
| A2 · Long load and recovery / 长时负载与恢复 | Dec 06–09 / 12月06–09日 | Repeatable sustained sessions with CPU/memory, input/inference/relay FPS, stale input and clean-stop observations; publish measured duration, never infer long-game stability from a short test. / 可复现长时运行，记录 CPU/内存、输入/识别/中继 FPS、过期输入与停止释放，写明实测时长。 |
| A3 · Input checkpoint / 输入检查点 | Dec 10 / 12月10日 | Review A1/A2 evidence and unresolved limitations. / 审核 A1/A2 证据及未解决限制。 |
| B1/B2 · Third-party model matrix / 第三方模型矩阵 | Dec 03–08 / 12月03–08日 | Use authorized representative packages; inspect entry/assets, archive handling, renderer load, parameter bounds, physics, expressions/motions and fallback behavior. Publish a per-model result matrix instead of universal compatibility. / 使用授权代表模型，检查入口/资源、归档、加载、参数范围、物理、表情动作与回退，按模型发布结果。 |
| B3 · Model checkpoint / 模型检查点 | Dec 09 / 12月09日 | Compatibility results and explicit exclusions reviewed. / 审核兼容结果与明确排除范围。 |
| C1/C2 · Cross-device and installer work / 跨设备与安装器 | Dec 03–09 / 12月03–09日 | Define available Windows/device/phone combinations; improve setup and installer after the matrix; verify fresh start, dependency discovery, paths, stop/relaunch and uninstall behavior on available machines. / 先明确可用系统/设备/手机组合，再改善安装启动，验证首次启动、依赖定位、路径、停止重启与卸载。 |
| C3 · Release hardening / 发布加固 | Dec 10–12 / 12月10–12日 | Requires A3, B3 and C2. Regress owner/session ordering, raw-preview separation, model import and persistence; check public artifacts and licensing boundaries. OBS encoding is a separate measurement if included. / 依赖 A3、B3、C2，回归会话序列、预览隔离、模型导入与持久化，检查公开产物与许可证边界；OBS 编码需单独实测。 |
| Buffer / 缓冲 | Dec 13–14 / 12月13–14日 | Reserve two calendar days for failed runs, fixes and evidence review. / 预留两个自然日处理失败测试、修复与证据复核。 |
| Readiness decision / 就绪性决策 | Dec 15 / 12月15日 | Decide release, limited release or defer based on evidence. This milestone does not publish anything automatically. / 按证据决定发布、限制范围发布或延期；此里程碑不自动执行发布。 |

## Critical path / 关键路径

A1 → A2 → A3 → C3 → buffer → readiness decision is critical. C1 → C2 finishes on the same Dec 10 join and has zero slack in this estimate, so installer slippage also moves hardening. B1 → B2 → B3 has roughly one calendar day before that join. Mermaid marks the primary chain with `crit`; these marks describe scheduling, not implementation status.

A1 → A2 → A3 → C3 → 缓冲 → 就绪性决策为主关键路径。C1 → C2 同样于 12 月 10 日汇合，本估算中没有浮动时间，因此安装器延期也会推迟发布加固。B1 → B2 → B3 在汇合前约有一天浮动。Mermaid 用 `crit` 标记主链，标记仅表示排程，不表示实现状态。

## Risks and assumptions / 风险与假设

- Parallel work assumes capacity for input evidence, model checks and device/setup work. With one person or one test device, serialize tasks and move the dates. / 并行计划假定三条工作流具备人员与设备；单人或单台设备时应串行并顺延。
- Human-camera consent, representative third-party models, working USB/scrcpy, suitable machines and installer tooling are prerequisites. Missing access consumes buffer or changes scope. / 真人授权、代表模型、可用 USB/scrcpy、测试机器与安装工具是前提，缺失时消耗缓冲或调整范围。
- Accuracy thresholds, sustained-session duration and acceptable resource budgets must be agreed before acceptance. The plan does not invent numerical performance guarantees. / 验收前需确定准确性阈值、长时运行时长与资源预算，本计划不虚构性能承诺。
- Durations use calendar days including weekends; no resource leveling, holidays or time-of-day assumptions are applied. Calendar events are all-day and tentative, with exclusive end dates. Milestones use zero duration in Mermaid and one display day in ICS. / 工期采用包含周末的自然日，未进行资源平衡或节假日修正；日历为全天暂定事件、结束日不包含在内，Mermaid 里程碑为零工期，ICS 为一个显示日。
- The chart starts on 2026-12-03 as requested. Evidence checkpoints and readiness are proposed review dates. Stop and reschedule if blocking defects remain; preserve upstream model/renderer attribution and model originals. / 起始日期按要求为 2026-12-03，检查点与就绪日期均为建议复核日。阻塞缺陷未解决应延期，并保留模型/renderer 署名与原始模型。

## Source and rendering / 源码与渲染

The existing input, model, session and stage boundaries are described with exact source references in [ARCHITECTURE.md](ARCHITECTURE.md). [build-diagrams.py](diagrams/build-diagrams.py) regenerates Mermaid, calendars and previews from shared task data. The supplied SVG/PNG are **custom static previews**, not Mermaid native exports. Mermaid syntax/dependencies and ICS date parity are checked locally; native Mermaid visual rendering was not performed for this task. See the [validation record](diagrams/drawio-roadmap.validation.json).

现有输入、模型、会话与舞台边界及精确源码引用见[架构说明](ARCHITECTURE.md)。[生成脚本](diagrams/build-diagrams.py)从共享任务数据重建 Mermaid、日历与预览。SVG/PNG 是**自定义静态预览**，不是 Mermaid 原生导出。本机检查 Mermaid 结构/依赖与 ICS 日期一致性，本次未执行原生 Mermaid 视觉渲染。详见[验证记录](diagrams/drawio-roadmap.validation.json)。
