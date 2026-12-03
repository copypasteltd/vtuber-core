# Changelog / 更新日志

All notable changes are documented here. Entries follow Keep a Changelog and semantic versioning. English and Chinese describe the same release scope.

## [Unreleased]

### Planned / 计划

- Physical rear-camera accuracy and long-duration game/OBS profiling. / 真人后摄准确性与长时间游戏、OBS负载验证。
- Broader third-party model compatibility and setup usability. / 扩展第三方模型兼容与安装体验。

## [0.2.1] - 2026-12-03

### Fixed / 修复

- Reuse the unchanged existing tray artwork for native window/taskbar icons and the executable icon resource; add nine ICO sizes16..256px. / 原托盘图保持不变，统一窗口、任务栏与EXE图标，加入九种尺寸ICO。
- Replace all default Electron icon groups during Windows packaging; verify raw resource frames and actual running window large/small icon pixels before release. / 发包时清除默认Electron图标组，逐帧核验资源和实际窗口大小图标。
- Preserve code/data and non-icon resources during atomic icon updates; reject signed inputs and keep the distribution unsigned. / 原子更新保留代码数据及非图标资源，拒绝已签名输入，不冒充代码签名。
- Stable Windows application identity and native titles; complete self-contained Windows package, manifest, checksums and bilingual release notes. / 固定Windows应用标识与窗口名称，提供完整免安装包、清单、校验和与双语说明。

## [0.2.0] - 2026-12-03

### Refined / 改进

- Styled native scrollbars with a slim rounded thumb, transparent track, hover/pressed states, keyboard scrolling and forced-colors fallback. / 原生滚动条使用细圆角滑块、透明轨道、悬停与按下状态，保留键盘和高对比模式。

### Performance / 性能

- Skip idle/hidden/off-task diagnostic display work while retaining independent watchdog and session heartbeat. Cache timing statistics until their samples change; skip repeated equivalent preview/layout/poster writes. / 跳过空闲、隐藏及非诊断页显示工作，保留独立看门狗与续期；统计按样本变化缓存，等价状态不重复写入。
- Deterministic counters:100 warmed idle ticks add0 snapshots/sorts/diagnostic writes;100 unchanged summary reads add0 sorts;100 equivalent shell updates add0 preview/layout/poster writes. / 定量回归证明消除重复工作，不当作所有机器CPU降幅保证。

### Distribution / 分发

- Self-contained Windows x64 portable package with fixed Electron, embedded Python/Pillow, MediaPipe resources and licensed demonstration model; local state lives under LocalAppData by default. / 固定运行时的Windows x64免安装包，默认LocalAppData保存本机状态。
- Early single-instance lock, random loopback port, owned-service graceful/crash cleanup, resource manifest and SHA256SUMS. / 单实例锁、随机回环端口、服务退出清理、资源清单与SHA256校验和。
- Formal tag-triggered Windows build, package smoke and draft-first verified GitHub Release upload workflow. Binary is unsigned. / 标签触发Windows构建和验收，先验证附件再公开正式Release；程序未代码签名。

### Added / 新增

- Redesigned frameless rounded Studio with native title-bar controls, five task pages, local help and output placement map. / 重构无边框圆角Studio、自绘原生窗口控制、五任务页、本机帮助与输出位置示意。
- Explicit static builtin-character example and centered live preview; task changes release unused preview without stopping capture. / 静态角色示例明确标注，实时预览居中，切页释放预览而不停止面捕。
- Native UI viewport/window checks and navigation, preview and IPC regression coverage:133 JavaScript and18 Python checks passed;25 actual desktop/web UI checks passed. / 新增真实窗口多尺寸检查与导航、预览、IPC回归覆盖：133项JS、18项Python与25项实际桌面/网页检查通过。
- Reviewed and installed the pinned Apache-2.0 Impeccable4.13.0 DSH design skill; applied task hierarchy, readable contrast and operation-flow guidance without adding runtime dependencies. / 核验安装固定版本Impeccable4.13.0设计技能，应用任务层级、文字对比度与操作流程原则，不增加应用运行时依赖。

- Source-pinned interactive architecture, bilingual diagrams and documentation screenshot gallery. / 绑定源码版本的交互架构、中英图表与真实截图集。
- Portable setup verification, independent118JS/18Python checks, renderer rebuild entry and public-file/link audit. / 可移植安装验证、独立118JS与18Python检查、渲染器重建与公开文件链接审计。

## [0.1.0] - 2026-12-03

### Added / 新增

- Publishable Windows-native VTuber Core repository with reproducible setup, tests and CI. / 建立可复现安装、测试及CI的Windows原生VTuber Core仓库。
- Local explicit camera tracking with MediaPipe worker, phone rear-window capture and session ownership. / 提供本地MediaPipe Worker面捕、手机后摄窗口送帧和输入会话所有权。
- Transparent desktop/OBS stage, eight resize handles, avatar zoom, lock/click-through and shortcuts. / 提供透明桌面与OBS舞台、八向缩放、人物缩放、锁定穿透和快捷键。
- Model ZIP/native-entry import, role selection, exact runtime export and preserved author notices. / 提供模型ZIP与本机入口导入、角色切换、运行模型包导出并保留许可署名。
- Saved capture tuning, scoped scene profiles and bounded numeric diagnostics. / 提供可保存面捕调参、分范围场景配置和有界数值诊断。
- Bilingual documentation, real runtime screenshots, conceptual AI banner, interactive architecture, editable Draw.io and dated planning roadmap. / 提供中英双语说明、真实截图、AI概念Banner、交互架构图、可编辑Draw.io与带日期的计划路线图。

### Performance / 性能

- Corrected MiB texture-budget units; low/balanced/quality modes, adaptive rendering and on-demand preview release. / 修复贴图预算单位，加入低资源、均衡与高画质模式、自适应绘制及按需预览释放。
- Stream model assets, coalesce diagnostics, skip duplicate phone frames, bound inference bitmap allocation and clean quit helpers. / 流式模型资源、诊断刷新合并、重复手机帧去重、限制识别位图和退出辅助进程清理。

### Validation / 验证

- Historical local integration baseline:118 JavaScript checks,13 package checks;12 actual resource/animation checks,6 native model roundtrip checks. The public repository records its own clean-checkout test results separately. / 历史本机基线：118项JS、13项模型包、12项实际资源动画检查、6项模型往返检查；公开仓库另记干净检出测试结果。
- Camera/game/OBS performance limits are explicit; no claim of full official Cubism Core equivalence. / 明确相机、游戏与OBS验收边界，不宣称官方Cubism Core完整等价。

[Unreleased]: https://github.com/copypasteltd/vtuber-core/compare/v0.2.1...HEAD
[0.2.1]: https://github.com/copypasteltd/vtuber-core/releases/tag/v0.2.1
[0.2.0]: https://github.com/copypasteltd/vtuber-core/releases/tag/v0.2.0
[0.1.0]: https://github.com/copypasteltd/vtuber-core/tree/v0.1.0
