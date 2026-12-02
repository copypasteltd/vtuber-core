# Resource modes and measurements / 资源模式与实测

VTuber Core preserves the original model files and reduces playback overhead through runtime policy. / VTuber Core不修改模型原始资源，通过运行时策略降低资源开销。

## Modes / 模式

| Mode / 模式 | Desktop / 桌面 | Control preview / 预览 | OBS stage / 舞台 | Active / 活动 | Idle / 空闲 |
|---|---:|---:|---:|---:|---:|
| Low / 低资源（default） |24MiB|8MiB|64MiB|30fps|10fps|
| Balanced / 均衡 |64MiB|24MiB|128MiB|30fps|15fps|
| Quality / 高画质 |384MiB|128MiB|384MiB|60fps|30fps|

Choose **资源与画质 → 播放模式 → 应用**. Changing the mode reloads the character. Budgets plan uploaded texture size, not total process memory or VRAM. Limits are ceilings, not guaranteed rates. Low mode softens fine details and reduces idle animation smoothness. Original files and exported packages retain their original bytes. / 模式切换重载人物；预算不等于整个进程或显存上限；低资源会降低细节和空闲流畅度，原资源与导出不降质。

## Recorded local comparison / 历史本机对比

These measurements preceded repository portability work. Same Pink model and desktop geometry; cameras off; original default duplicate preview versus optimized default low mode. This is a policy comparison, not equal frame-rate/image-quality benchmarking. / 数据来自本轮仓库整理前的本机优化验证，比较原默认双份预览与低资源默认策略，不是同画质同帧率基准。

| Metric / 指标 | Original / 原版 | Optimized / 优化后 |
|---|---:|---:|
| Idle private commit / 空闲私有提交量 |1731MiB|451–551MiB|
| Idle CPU, whole machine / 整机CPU |~5%–9%*|0.28%–0.69%|
| Synthetic tracking private commit / 合成参数驱动 |1740MiB|451MiB|
| Synthetic CPU / 合成参数CPU |~4%*|1.1%|
| Pink uploaded texture side / 上传贴图边长 |8192|2172|
| Nominal texture+mips / 名义贴图含mip链 |341.33MiB|23.99MiB|

Private commit fell about68%–74%. **Private committed bytes are not resident RAM or GPU memory.** Working-set sums may double-count shared pages and vary with caching/reclamation. CPU was sampled12–20seconds and normalized across16logical processors. *The old sampler rounded CPU-second deltas; its CPU readings are approximate, so no exact CPU reduction percentage is claimed.* Final optimized readings use double precision. Synthetic tracking sends numeric parameters without opening a camera or running MediaPipe inference. / 私有提交量降低约68%–74%，不等于物理RAM或显存下降；旧CPU采样有取整误差，不报告精确降幅；合成负载没有相机或MediaPipe推理。

[Sanitized measurements and sample windows / 原始数值与限制](evidence/resource-measurements.json)

## What changed / 已实施

- Corrected renderer texture budget from mistaken byte values to MiB. / 修复贴图预算单位。
- Second model preview loads only on explicit choice and releases when closed/backgrounded. / 控制台预览按需加载释放。
- Adaptive rendering with real elapsed time, bounded physics substeps and hidden-desktop pause. OBS stage is not paused merely because its browser is in the background. / 自适应绘制、物理分步，OBS后台不断流。
- Coalesced diagnostics and unchanged form updates, streamed large assets. / 合并诊断刷新与流式大资源。
- Cursor-based duplicate phone-frame suppression, stale-frame error cleanup, bounded video bitmaps and no pixel readback in ordinary preview. / 去重重复帧并保留停帧自动停止。
- Immediate exit and bounded cleanup for quit helper processes. / 清理退出辅助进程。

## Validation limits / 验收边界

118historical JS checks and12actual desktop resource/animation checks passed. The portable repository runs its own118JS and18Python checks using temporary state/random ports; see [release verification](evidence/release-validation.json). / 历史资源验收与公开仓库测试分别记录。

No current claim of physical-camera inference overhead, actual OBS encoding, a30-minute game session, dedicated/shared VRAM measurements or official Cubism Core pixel equivalence. Large source textures may still create transient browser decode peaks even when final uploaded textures are small. / 尚未验证真实相机推理资源、OBS编码、30分钟游戏压力或GPU显存计数，大源图仍可能产生解码峰值。
