# Troubleshooting / 排障

[English README](<../README.md>) · [中文 README](<../README.zh-CN.md>) · [English usage](<en/USAGE.md>) · [中文使用指南](<zh-CN/USAGE.md>)

## English

Start with the control panel's input diagnostics. Video connection, face detection, parameter delivery, and model rendering are separate stages.
Keep capture stopped while checking installation or model playback. Start a camera only when you choose to test that input.

### Installation and launch

| Symptom | Check / action |
| --- | --- |
| Node/Python missing or old | Use native Node.js 24+ and Python 3.12+. Check `node --version` and `python --version` in the same terminal as setup. |
| PowerShell blocks the setup script | Run the documented process-local command below; no permanent execution-policy change is required. |
| Dependency or face-model download failed | Check the displayed download error and connectivity, then rerun setup. Skipping a component does not install it. |
| Works online but not offline | Complete bootstrap first. Electron, MediaPipe JS/WASM, and the face-landmarker model must be local; the initial source checkout is incomplete. |
| Port already in use | Identify an existing studio server, or set `PINK_STAGE_PORT` to another local port before launching. Do not kill unrelated programs. |
| Desktop cannot find its service | Use `npm run desktop` from the root; verify the service and desktop use the same port/state directory. |
| Unauthorized / missing key | Reopen the private address from the launcher or local server record. A bare `/control` or `/stage` URL lacks the required key. Never post the record. |
| Blank model or WebGL2 failure | Update the GPU driver, enable hardware acceleration in the chosen browser/OBS environment, and try built-in Pink. A software renderer may have different limits. |

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup.ps1
npm start
# Or:
npm run desktop
```

ADB/scrcpy are optional external tools; setup does not install them. Pillow is prepared by default for the phone helper.
See the [setup and configuration guide](<en/USAGE.md#setup-and-launch>) before changing environment variables.

### Input-to-character diagnosis

| Observed stage | Meaning | Next action |
| --- | --- | --- |
| No fresh input frames | Video has not connected or stopped updating | Check selected source, Windows/browser camera permission, USB authorization, and whether the phone preview is open/non-minimized. |
| Fresh picture, engine not ready | Video works; inference has not initialized | Start tracking explicitly; inspect the local engine error and bootstrap assets. Preview alone does not start inference. |
| Engine ready, zero faces | Inference is running without a detected face | Confirm the picture is the intended camera, not black or a virtual-camera placeholder. Face the lens with the whole face visible and better lighting. |
| Face detected, no parameter delivery | Tracking/relay or session issue | Read the inline error, stop/restart from the controlling page, and avoid competing controllers. |
| Parameters delivered, model does not move | Check rendering or active model channels | Confirm stage connection, stop simulation, clear the expression/reset the character, and try built-in Pink before calibrating again. |
| One eye remains shut / mouth stays open | An expression may intentionally bias it | Clear Wink/Surprised or other expressions before diagnosing tracking. |
| Calibration does not finish | Insufficient valid input | At least 20 valid samples and one second of detected-face input are required; improve framing/lighting. |
| Face disappears and character returns neutral | Stale-input / lost-face handling | Restore a fresh face input; this is expected recovery, not a saved pose. |

Input startup is bounded (about 30 seconds), local-engine initialization about 45 seconds, and missing first-frame detection about 15 seconds.
An error should release input instead of waiting indefinitely. Copy the numerical diagnostic summary if it persists.
A working virtual-camera track does not verify the physical camera behind it.

### Preview and stopping

Unchecking raw preview during tracking only hides and clears the image. Press **停止** to stop inference and release the video input.
Unchecking while in preview-only mode stops that preview input.
Hiding the desktop character also does not stop tracking.
Stop closes a phone preview that the current session started automatically; manually opened previews must be closed manually.
If another controller owns input, stop it there first. Idle or stale pages must not terminate a newer owner's session.
A 409 ownership conflict is a reason to resolve competing sessions, not to keep retrying from multiple tabs.

### Android rear camera

| Symptom | Check / action |
| --- | --- |
| No authorized device | Connect USB, unlock the phone, and authorize USB debugging yourself. |
| Multiple authorized devices | Set `PINK_STAGE_PHONE_SERIAL` locally to the chosen device; do not publish it. |
| ADB/scrcpy not found | Add the tools to PATH or configure `PINK_STAGE_ADB` / `PINK_STAGE_SCRCPY`. |
| Wrong camera | Default camera ID is 0; verify the preview and configure `PINK_STAGE_PHONE_CAMERA_ID` for your phone. |
| Preview visible but captured input black | Use `PINK_STAGE_PHONE_RENDER_DRIVER=software`, stop the old preview, and reconnect. The original D3D11 path produced black capture. |
| Frames freeze when minimized | Keep the scrcpy preview open and non-minimized; the current backend depends on that window. |
| Window missing or ambiguous | Use one window with the configured exact title, default `Phone Rear Camera - VTuber Core`. |
| WGC fallback fails | Use the documented visible-window/software path; WGC did not pass on the original test machine. |

Phone support depends on the Android/scrcpy camera capabilities. The original Xiaomi-specific label is not hardware authentication.
The default command uses H.264, 1280×720/30 fps, no audio, no recording, and no phone control.
All supported variable names are listed in [phone configuration](<en/USAGE.md#phone-configuration>).

### Desktop and OBS

| Symptom | Check / action |
| --- | --- |
| Cannot click or drag the character | Locked mode intentionally passes the mouse through. Use **Ctrl+Alt+L**, the tray, or the control panel. |
| Character size and frame size differ | Wheel/−/+ scales the character; edge/corner handles resize the native window. They are separate saved settings. |
| Shortcut does nothing | Another program may own it. Use tray/control buttons and inspect shortcut registration diagnostics. |
| Character hidden / outside expected area | **Ctrl+Alt+H** restores display. Use desktop reset if needed; saved bounds are constrained to monitor work areas. |
| Character disappears over a game | Try borderless-window mode. Exclusive fullscreen and anti-cheat paths are not guaranteed. |
| Game Capture has no character | Add the separate transparent OBS Browser Source above the game. Desktop visibility does not imply game-capture inclusion. |
| Character appears twice | Display Capture may include the desktop overlay in addition to the browser stage. Hide desktop output. |
| OBS stage fails or is blank | Keep the local service running, recopy its private stage address, check Browser Source WebGL support, use 1920×1080. |
| Character reloads on each scene switch | Disable **Shutdown source when not visible** and **Refresh browser when scene becomes active**. |
| Transparency differs in OBS | Verify the browser source and scene on your system. An alpha PNG/runtime capture is not proof of successful OBS encoding. |

Keep control-panel and raw-camera views out of the live scene. Never share the keyed browser-source URL.

### Model import, profiles, and resources

| Symptom | Check / action |
| --- | --- |
| ZIP rejected | Use a complete playable `.model3.json`/`.moc3` package with local relative resources. Remove unrelated executables; do not bypass path validation. |
| Several model entries | Supply the intended relative entry path in the multi-entry field before selecting ZIP. |
| Size limit | ZIP/individual file 128 MiB; expanded 256 MiB/512 files; JSON 4 MiB; texture edge 8192, RGBA total 384 MiB; up to 12 imported models. |
| Imported model lacks tracking or gestures | Custom IDs and Pink-only gestures are not automatically mapped. Try its own motion resources and inspect supported channels. |
| Cannot switch/delete current model | Stop preview/tracking/simulation before switching; switch away before deleting an imported copy. Built-in Pink is protected. |
| Need editable Cubism source | Export supplies runtime resources, not `.cmo3`/`.can3`/PSD. Ask the author for the original source project. |
| Profile conflict | Refresh the list and retry once after checking the selected profile. Another controller may have changed it. |
| Profile store is read-only | Back up local `apps/pink-stage/state/profiles.json` (or your custom state location), stop the app, repair valid JSON/schema, then restart. Do not replace it with an empty list. |
| Memory too high | Select Low, disable extra model preview, and hide unused desktop output. Large source textures can still peak during decode. |
| Low mode looks softer / idle motion less smooth | Expected downsampling and frame-rate tradeoff. Try Balanced/Quality for larger output. |

Structural validation does not verify an author's license or official Core rendering parity.
Texture budgets are not total process RAM or VRAM caps; private memory, working set, and GPU counters measure different things.
Historical camera-off measurements are documented in the [performance report](<PERFORMANCE.md>), with no real-game/OBS long-session claim.

### Useful reports and test scope

Use **运行诊断 → 复制摘要**. Include reproduction steps, app revision, Windows/GPU and browser/Electron versions, selected mode, and expected vs observed behavior.
The summary excludes raw frames, landmarks, full URLs, keys, and device IDs. Also review any extra logs you attach.
Do not upload the state directory, phone serials, personal models, or camera recordings.

```powershell
npm test
# Repeat only the model-package suite:
python -m unittest discover -s apps/pink-stage/tests -p test_model_package.py -v
```

The managed runner includes JavaScript and Python checks; use its current output for counts.
Synthetic/no-camera checks, short resource samples, and transparent runtime captures do not establish live-camera accuracy, 30-minute gaming stability, OBS encoding, or official Core parity.

## 中文

先看控制台输入诊断，视频连接、人脸识别、参数发送和人物渲染是四个不同阶段。
检查安装与模型播放时保持相机停止，只有你决定测试输入时才主动开启。

### 安装与启动

| 症状 | 检查与处理 |
| --- | --- |
| Node／Python 不存在或版本低 | 原生 Node.js 24+、Python 3.12+；在同一终端检查 `node --version` 和 `python --version`。 |
| PowerShell 阻止脚本 | 使用上方进程级 `-ExecutionPolicy Bypass` 命令，不需要永久修改系统策略。 |
| 下载失败 | 查看具体网络／下载错误，恢复连接后重跑 setup；跳过参数不能补齐依赖。 |
| 离线不能运行 | 先完成 bootstrap，确保 Electron、MediaPipe JS／WASM 和面部模型已在本地。 |
| 端口占用 | 识别已有 studio 服务，或设置另一 `PINK_STAGE_PORT`，不结束无关程序。 |
| 桌面找不到服务 | 根目录用 `npm run desktop`，确认服务和桌面的端口／状态目录一致。 |
| 未授权／缺密钥 | 用启动器或本地服务记录中的私有地址；裸 `/control`、`/stage` 不带密钥。勿上传记录。 |
| 模型空白／WebGL2 错误 | 更新驱动、确认浏览器／OBS 硬件加速，并切内置 Pink 排除模型问题。 |

默认 setup 准备 Pillow；ADB／scrcpy 是需另装的可选工具。完整配置见[使用指南](<zh-CN/USAGE.md#环境与启动>)。

### 从输入到人物逐层排查

| 观察到的阶段 | 含义 | 下一步 |
| --- | --- | --- |
| 没有新鲜帧 | 视频未连接或已停止更新 | 检查来源、系统／浏览器权限、USB 授权、手机窗口是否打开且未最小化。 |
| 有画面、引擎未就绪 | 视频通了，但识别未初始化 | 明确点开启面捕，检查本地引擎报错和资产；仅预览不开始推理。 |
| 引擎就绪、0 张脸 | 推理运行但没检测到脸 | 确认不是黑屏／虚拟相机占位图，让完整面部正对镜头并改善光照。 |
| 检测到脸、没发送参数 | 会话／传递问题 | 查看就地错误，从当前控制页停止并重启，避免多个控制器竞争。 |
| 参数已发送、人物不动 | 检查舞台或参数支持 | 确认舞台连接，停止模拟，清表情／重置人物，先用 Pink 再校准。 |
| 单眼闭合／嘴一直张开 | 可能是表情的有意偏置 | 清除 Wink／Surprised 等表情后再排查。 |
| 校准不完成 | 有效输入不够 | 至少 20 个有效样本和 1 秒有效时间，改善构图与照明。 |
| 丢脸后人物回中性 | 过期输入保护 | 恢复新鲜人脸输入，这是预期恢复行为。 |

输入启动约 30 秒、引擎初始化约 45 秒、无首帧约 15 秒为有界等待；失败应释放输入。
虚拟摄像头成功打开不能证明实际来源就是手机后摄。

### 预览、停止与会话

面捕时取消原始预览只隐藏并清空图像；必须点“停止”才释放输入和识别。
仅预览时取消勾选才会停止仅预览输入。隐藏桌面人物同样不停止面捕。
本次自动打开的手机窗口会随停止关闭，手动打开的窗口由你手动关闭。
409 所有权冲突时先从占用输入的控制台停止，不要多标签反复争抢；旧页面不能停止新会话。

### 手机后摄

| 症状 | 检查与处理 |
| --- | --- |
| 无已授权设备 | USB 连接、解锁，并由你授权调试。 |
| 多设备 | 本地设置 `PINK_STAGE_PHONE_SERIAL`，不公开序列号。 |
| 找不到工具 | PATH 或 `PINK_STAGE_ADB`／`PINK_STAGE_SCRCPY` 指定。 |
| 不是后摄 | 默认 ID 0，以画面核对；通过 `PINK_STAGE_PHONE_CAMERA_ID` 改编号。 |
| 预览有画面但输入全黑 | 保持 `PINK_STAGE_PHONE_RENDER_DRIVER=software`，关闭旧预览后重连。原 D3D11 路径出现过黑帧。 |
| 最小化后不更新 | 保持 scrcpy 窗口打开且未最小化，当前后端依赖可见窗口。 |
| 找不到／多个同名窗口 | 保留一个配置的精确窗口名，默认 `Phone Rear Camera - VTuber Core`。 |
| WGC 失败 | 使用已记录的软件渲染窗口路径；原测试机 WGC 未通过。 |

手机能力取决于 Android 与 scrcpy；原小米标签不是身份认证。默认 H.264、1280×720／30 fps、无音频／录制／控制。
所有变量见[手机配置](<zh-CN/USAGE.md#手机配置>)。

### 桌面与 OBS

| 症状 | 检查与处理 |
| --- | --- |
| 不能点击／拖人物 | 默认锁定穿透，用 **Ctrl+Alt+L**、托盘或控制台解锁。 |
| 人物与窗口大小不同 | 滚轮／−／+ 调人物，边角把手调窗口，分别保存。 |
| 快捷键无效 | 可能被其它程序占用，改用按钮／托盘并查看注册诊断。 |
| 人物隐藏／位置异常 | **Ctrl+Alt+H** 恢复显示，必要时重置桌面布局。 |
| 游戏上不显示 | 先试无边框窗口；独占全屏／反作弊路径不保证。 |
| 游戏采集没人物 | 单独加透明 OBS 浏览器来源并放游戏上方。 |
| 人物重复 | 显示器采集也拍到桌面人物时隐藏桌面悬浮。 |
| OBS 空白 | 服务保持运行，重新复制私有舞台地址，确认 WebGL 支持与 1920×1080。 |
| 切场景重载 | 关闭“不显示时关闭来源”“场景激活时刷新”。 |
| OBS 透明效果不同 | 在目标系统检查，alpha 截图不代表编码已验收。 |

不要直播控制台／原始画面，不公开带密钥的来源地址。

### 模型、配置与资源

| 症状 | 检查与处理 |
| --- | --- |
| ZIP 拒绝 | 完整 `.model3.json`／`.moc3` 及本地相对资源，移除无关可执行文件，不绕过路径校验。 |
| 多入口 | 选 ZIP 前填写目标入口相对路径。 |
| 超限 | ZIP／单文件 128 MiB，展开 256 MiB／512 文件，JSON 4 MiB，贴图边 8192、RGBA 384 MiB，导入 12 个。 |
| 不跟踪／缺手势 | 自定义参数与 Pink 专用动作不自动适配，检查模型自身资源。 |
| 不能切换／删除 | 切换前停止预览／面捕／模拟，删除前先切其它角色；内置 Pink 受保护。 |
| 需要 Cubism 工程 | 导出运行资源不含 `.cmo3`／`.can3`／PSD，需作者原工程。 |
| 配置冲突 | 刷新列表并核对选择，避免旧版本覆盖。 |
| 配置只读 | 先备份本地 `apps/pink-stage/state/profiles.json`（或自定义位置），停止应用、修复有效 JSON／schema 后重启，不用空列表覆盖。 |
| 内存高 | 低资源、关额外人物预览、隐藏不用的桌面输出；大贴图解码仍可能峰值。 |
| 低资源变软／空闲不顺 | 预期降采样与降帧，放大输出可选均衡／高画质。 |

结构校验不验证作者许可或官方 Core 对等。贴图预算非总 RAM／VRAM 上限，私有内存、工作集、GPU 计数不同。
历史相机关闭短时采样见[性能报告](<PERFORMANCE.md>)，没有长时实玩／OBS 编码结论。

### 反馈与测试

用“运行诊断 → 复制摘要”，附版本、Windows／GPU／浏览器或 Electron 版本、资源模式、复现步骤、预期与实际行为。
摘要不含帧、关键点、完整 URL、密钥、设备标识，额外日志仍需自行检查。
不上传状态目录、手机序列号、私人模型或相机录像。
根目录 `npm test` 含 JavaScript 与 Python；单独模型检查命令见上方英文区，以当前输出为准。
合成／无相机检查、短时采样和透明截图不能替代真人精度、30 分钟游戏、真实 OBS 编码或 Core 对等验收。
