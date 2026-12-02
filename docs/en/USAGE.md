# VTuber Core / Pink Stage usage guide

[English](<USAGE.md>) · [简体中文](<../zh-CN/USAGE.md>) · [Project README](<../../README.md>) · [Troubleshooting](<../TROUBLESHOOTING.md>)

The redesigned VTuber Core Studio uses a rounded frameless window and Chinese task labels. Use the left navigation: 演出工作台 (performance), 视频与面捕 (input and tuning), 角色库 (model management), 桌面与 OBS (output) and 设置与诊断 (profiles and diagnostics). Alt+1–5 switches tasks; the title bar supports dragging and double-click maximize. This guide pairs exact labels with English explanations.
Start with playback and layout while the camera is off, then enable an input only when ready.

| Task | Jump to |
| --- | --- |
| Prepare and launch | [Setup](#setup-and-launch) |
| Check playback without a camera | [First session](#first-session-without-a-camera) |
| Connect webcam / Android rear camera | [Input](#connect-video-input) · [Phone configuration](#phone-configuration) |
| Tune tracking | [Calibration and capture tuning](#calibration-and-capture-tuning) |
| Arrange desktop / stream | [Desktop overlay](#desktop-overlay) · [OBS](#obs-browser-source) |
| Import and export | [Model library](#model-library) |
| Save settings and diagnose | [Profiles](#scene-profiles) · [Diagnostics](#diagnostics-and-safe-reporting) |

## Setup and launch

Use native Windows with Node.js 24+, Python 3.12+, a WebGL2-capable GPU/driver, and npm.
OBS and Android tools are optional. The phone helper needs Pillow; the model-package validator uses Python's standard library.

Run in the repository root:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup.ps1
```

Setup prepares app dependencies, Electron, local MediaPipe JS/WASM and the face-landmarker asset, plus Pillow.
It does not install Node.js, Python, OBS, ADB, or scrcpy, and does not open a camera.
The first setup needs internet; ordinary model playback and face inference can run offline after all required assets are local.
Do not treat an unprepared source checkout as an offline distribution.

For an already prepared component, the PowerShell setup accepts `-SkipNodeDeps`, `-SkipPythonDeps`, `-SkipFaceModel`, and `-SkipElectron`.
These flags skip work; they do not supply missing dependencies.
`-PackageManager auto|npm|pnpm` selects the package manager.
`node scripts/setup.mjs` / `npm run setup` provide the Node entry; its skip flags use `--skip-*` spelling.
Use the PowerShell entry for the documented native Windows setup.

```powershell
npm start
# Or, for an Electron control window and overlay:
npm run desktop
```

The default origin is `http://127.0.0.1:18765` and stays on loopback.
The desktop launcher starts or connects to the local service; the web workflow needs that service running while OBS uses the stage.
Open the private control address supplied by the launcher or recorded locally in `apps/pink-stage/state/server.json`.
That record and its URLs contain a key: inspect them locally, never attach them to a report.

| Environment variable | Use |
| --- | --- |
| `PINK_STAGE_PYTHON` | Python executable; defaults to `python` |
| `PINK_STAGE_NODE` | Node executable for the PowerShell wrapper; otherwise the PATH Node |
| `PINK_STAGE_PORT` | Local server port; default 18765 |
| `PINK_STAGE_STATE_DIR` | Optional state directory; keep server and desktop configuration consistent |

Restart the relevant launcher after changing environment variables.
If a port is already in use, identify the existing studio instance or select another local port; do not terminate unrelated processes.

## First session without a camera

1. Launch the desktop app or open the browser control panel.
2. Confirm the input area says that capture has not started. Merely loading the app must not request video.
3. Enable **显示预览** (Show preview) only if you need the extra control-panel model view.
4. Choose an expression or a preset gesture under **表情与手势**.
5. Under **无相机检查**, use **检查本地识别引擎** to initialize the local engine on a synthetic blank frame, or **模拟脸部通道 · 5 秒** to exercise numerical channels.
6. Stop simulation before changing models or starting tracking.

Engine initialization without camera input does not test recognition accuracy.
The control preview is off by default to avoid loading another model; it releases its model while disabled or backgrounded.
Use the desktop character or OBS stage as the primary output during a session.

[Control overview](<../assets/control-overview.png>) is an actual runtime capture with camera and microphone off.
The [desktop images](<../assets/desktop-overlay.png>) use a controlled static demo background, not a real game or the user's desktop.
The README banner is AI-generated promotional artwork and is separate from those runtime captures.

## Connect video input

### Windows webcam or virtual camera

1. Select a device in **原始画面来源（手机 / Windows）**. Refresh the list if needed.
2. Explicitly check **连接并显示摄像头原始输入** or press **连接 / 重试原始画面（不启动面捕）**.
3. Grant the operating-system/browser video permission when you choose to use that camera.
4. Verify the raw picture, dimensions, fresh frame count, and intended source.
5. Click **开启所选输入面捕** (Start tracking selected input).
6. Wait for engine readiness and a detected face, then calibrate.

Preview connection alone does not load the face engine. Starting tracking reuses that selected input when possible.
A virtual camera's name does not prove where its picture comes from; confirm the upstream camera application's source yourself.
A working video track with zero detected faces is a different condition from no video frames.

| Action | Preview only | While tracking |
| --- | --- | --- |
| Check raw-preview checkbox | Connect and show selected video | Show the active input |
| Uncheck raw-preview checkbox | Stop preview input | Hide/clear the displayed frame; inference continues |
| **仅预览镜像** | Change preview display direction | Same; does not reverse the model mapping |
| **停止** | Release input | Stop inference and release input |

Do not use the raw-preview checkbox as a substitute for Stop during tracking.
Stopping clears the last displayed frame rather than leaving a frozen camera image.
Microphone/audio capture is disabled; the stage and overlay do not request media access.

### Android rear camera over USB

Install a scrcpy version that supports camera-source forwarding and an ADB installation on PATH, or configure their paths below.
This path requires a compatible Android device; scrcpy camera forwarding generally requires Android 12 or newer.
Connect USB and authorize USB debugging yourself. Setup never authorizes a phone.

Select the phone source and explicitly connect raw preview or click **启动手机后摄并面捕 · 一键接入**.
Some UI labels still mention the original Xiaomi 12X test device; they are not a device-identity check or a promise of universal phone support.
The current backend captures only the configured scrcpy window, not the whole screen.
Keep that window open and **not minimized**, with no duplicate window using the same title.

Default configuration is camera ID **0**, **1280×720**, **30 fps**, **H.264**, software rendering, and a 640×360 preview window.
No audio, recording, or phone-control channel is enabled by this preview command.
Verify that ID 0 is the rear camera on your phone; change the camera ID if needed.
The visible-window/software-rendering path avoids a black-input issue observed with the original D3D11 setup.
The WGC fallback did not pass on the original test machine and is not the recommended path.

Stop closes the preview this session started automatically.
If you manually started the preview beforehand, close it yourself after stopping to release the phone camera.
If another tool exposes the phone as a Windows video device, select it through the normal webcam workflow instead.

### Phone configuration

Set variables in the same terminal before launching; no personal device identifier is included in the project.
One authorized ADB device is selected automatically. For multiple authorized devices, set `PINK_STAGE_PHONE_SERIAL` locally to your chosen device's serial.
Do not paste device-list output or a configured serial into public reports.

| Variable | Default / behavior |
| --- | --- |
| `PINK_STAGE_ADB` | ADB executable on PATH; also accepts existing `ADB` configuration |
| `PINK_STAGE_SCRCPY` | scrcpy executable on PATH |
| `PINK_STAGE_SCRCPY_SERVER` | Optional server file; otherwise uses the scrcpy sibling when present; accepts `SCRCPY_SERVER_PATH` |
| `PINK_STAGE_PHONE_SERIAL` | Empty: exactly one authorized device required |
| `PINK_STAGE_PHONE_CAMERA_ID` | `0` |
| `PINK_STAGE_PHONE_CAMERA_SIZE` | `1280x720` |
| `PINK_STAGE_PHONE_CAMERA_FPS` | `30` |
| `PINK_STAGE_PHONE_VIDEO_CODEC` | `h264` |
| `PINK_STAGE_PHONE_RENDER_DRIVER` | `software` |
| `PINK_STAGE_PHONE_WINDOW_TITLE` | `Phone Rear Camera - VTuber Core`; keep helper and desktop selection consistent |

Example without a device ID or machine-specific tool path:

```powershell
$env:PINK_STAGE_PHONE_CAMERA_ID = "0"
$env:PINK_STAGE_PHONE_RENDER_DRIVER = "software"
npm run desktop
```

An exact window-title match selects the expected window; it does not authenticate phone hardware or the owning process.

## Calibration and capture tuning

Once a face is detected, sit in your normal streaming position with the full face visible and even lighting.
Look straight ahead with a relaxed mouth and press **校准中性脸**.
The progress requires **20 valid samples and at least one second of valid input**; missing-face frames do not complete calibration.
Calibration is session-only and does not save photos, landmarks, or personal sample data.

Open **面捕调节 → 灵敏度、平滑与识别负载**:

| Setting | Default | Practical effect |
| --- | ---: | --- |
| Head / mouth / gaze gain | 100% | Scale the mapped movement; start near default |
| Smoothing | 100% | Higher is steadier with more lag |
| Mouth deadzone | 1.5% | Suppress small unwanted mouth opening |
| Target inference rate | 25 fps | 10–30 fps ceiling; cannot exceed input or processing speed |

Click **保存面捕调节** to apply and persist the numerical settings; **恢复默认** returns the original mapping values.
A phone-window path may supply fewer frames than the inference ceiling.
Fix framing and lighting before increasing gain to compensate for a poor input.

Tracking drives head XYZ, eye opening/gaze, brows, and mouth. Small body-angle channels are head-pose proxies.
It is not full-body, hand, or finger tracking. Only supported IDs are written and clamped to the active model's ranges.
When input becomes stale or the face disappears, the character fades toward neutral; tracking does not add competing automatic blinks, mouse gaze, or audio lip-sync.

## Expressions and motions

Pink Sakura includes Smile, SoftSmile, WinkLeft, WinkRight, Surprised, Smug, Angry, and Sleepy.
Choose one at a time; **清除表情** clears it. A wink intentionally closes one eye and Surprised adds mouth opening.
Preset chin-rest, finger-heart, wave, and hand-down motions can run alongside face input; transitions lower the arm safely before changing pose.
Number keys **1 / 2 / 3 / 0** work while the control panel is in the foreground; desktop global shortcuts are below.
Imported models expose their own motion/expression resources; Pink-only gestures require corresponding resources.

## Desktop overlay

It starts transparent, always on top, locked, and mouse-transparent.
Use **Ctrl+Alt+L** or the tray icon to unlock. Drag the character/top handle to move the window, and drag pink edges/corners to change its frame size.
Wheel or **− / +** changes the character's scale independently of that frame.
Arrow keys move one pixel; Shift+arrow moves ten while editing. **Esc** or Lock restores click-through.
Position, dimensions, scale, and lock persist through normal restart and are constrained to the current monitor work area.

| Global shortcut | Action |
| --- | --- |
| **Ctrl+Alt+L** | Lock / unlock |
| **Ctrl+Alt+H** | Show / restore; this is not a hide toggle |
| **Ctrl+Alt+Q** | Quit desktop application |
| **Ctrl+Alt+1 / 2 / 3 / 0** | Chin rest / finger heart / wave / hand down |

The tray/control buttons remain alternatives if a shortcut is owned by another application.
Closing the desktop control window exits the desktop app; hiding the overlay is different from stopping video input.
Use borderless-window games first. Exclusive fullscreen, secure desktop, and anti-cheat paths may prevent a normal topmost window from appearing.

## OBS browser source

1. Add the game using **Game Capture**.
2. Click **复制舞台地址** in the control panel and paste that private local address into an OBS **Browser Source**.
3. Set **1920×1080** and place the browser source above the game.
4. Use the transparent background directly; no chroma key is required.
5. Unlock **固定你的出镜区域**, choose corner, size, and half/full body; then lock the stage and the OBS source.
6. Turn off **Shutdown source when not visible** and **Refresh browser when scene becomes active** to reduce reloads.
7. Check OBS's own preview and a short local test recording on your system before streaming.

Stage and desktop layouts are independent. Game Capture normally does not include the desktop overlay.
Display Capture can show a second character if the desktop overlay and browser source are both present; hide the desktop overlay in that case.
Never broadcast the control panel or raw-input preview.
The stage URL contains a local access key; redact it from screenshots and shared OBS configurations.
A transparent runtime image does not prove OBS encoding or public-stream acceptance.

## Model library

### Import, switch, and remove

1. Use a model you have permission to use. Keep the complete playable package and its attribution.
2. Click **导入模型ZIP**, or in the desktop app **从本机.model3.json导入**.
3. For multiple entries, expand the multi-entry field and enter the intended relative `.model3.json` path before choosing the ZIP.
4. Wait for validation/copying. Import adds a separate library copy and does not switch models, alter the source, or start a camera.
5. Stop raw preview, tracking, or simulation; select the model and click **切换到所选角色**.
6. Check playback. Desktop and OBS stages reload while keeping their placement/frame/scale/lock settings.
7. To remove an imported copy, switch to another character first. Built-in Pink cannot be deleted.

Supported inputs are model3 Version 3 with compiled MOC internal versions 1–5 and their local referenced assets.
Pink Sakura MOC v5 has actual playback coverage; third-party models and special runtime features need their own checks.
Local-entry import confines references to the entry directory and includes relevant adjacent license/credit text.
Remote references, parent traversal, symlinks, executable payloads, encrypted ZIP, and ZIP64 are rejected.

| Bound | Limit |
| --- | ---: |
| ZIP / individual file | 128 MiB |
| Expanded contents / file count | 256 MiB / 512 |
| Individual JSON | 4 MiB |
| Texture edge / decoded RGBA total | 8192 pixels / 384 MiB |
| Imported models | 12 plus built-in Pink |

Cubism 2, VRM/3D, and source-only projects are unsupported. Structural validation does not establish official Core parity.

### Export

Select a character and click **导出所选模型ZIP**. Desktop shows Save As; the browser uses its download flow.
Referenced runtime files and included license/attribution text retain their bytes and relative paths.
Export omits personal capture/layout settings and unrelated configuration files.
It does not generate editable `.cmo3`, `.can3`, or PSD source; obtain the original source project from the author for editing.
Exporting grants no additional redistribution rights. Retain the author's license and disclose your modifications.

## Scene profiles

Arrange your stage/window and tune capture, then name and **另存当前配置**. Up to 20 profiles can be saved.
Selection alone has no effect. **更新所选** and **删除所选** require confirmation; a duplicate name does not silently overwrite.
Apply one scope explicitly: **应用到 OBS / 网页舞台**, **仅应用面捕参数**, or **仅应用桌面窗口**.
Saved lock states can be restored within that scope. None of these actions starts a camera.
Browser updates preserve an existing profile's desktop settings.
If another control panel changed the profile list, refresh and retry rather than overwriting stale data.
A malformed profile store enters read-only protection; back it up and repair it before restarting, as described in [troubleshooting](<../TROUBLESHOOTING.md>).

## Resource modes

| Mode | Desktop / preview / stage texture budgets | Active / idle caps |
| --- | --- | --- |
| Low, default | 24 / 8 / 64 MiB | 30 / 10 fps |
| Balanced | 64 / 24 / 128 MiB | 30 / 15 fps |
| Quality | 384 / 128 / 384 MiB | 60 / 30 fps |

Select a mode under **资源与画质** and Apply. Playback reloads; sources/exports retain original assets and existing placement/tuning remain.
Low mode trades fine texture detail and idle smoothness for a smaller playback footprint.
Budgets are texture-planning values, not total RAM or VRAM caps. Large textures can still create decode-time peaks.
Disable the extra model preview when not editing. Hiding desktop output pauses its drawing; game focus does not stop tracking, and a background OBS stage is not automatically paused.
Measured historical results and their camera-off, short-duration limits are in the [performance report](<../PERFORMANCE.md>).

## Diagnostics and safe reporting

Read the five stages under the raw input: **当前输入**, **输入画面**, **识别引擎**, **人脸检测**, **参数传递**.
No input frames, zero faces, and failed parameter delivery require different fixes.
**运行诊断** shows recent input/inference fps, mean/P95 inference, Worker round trip, relay time, skipped frames, missing-face ratio, and input duration.
Stop sets live rates to zero and freezes duration. These timings are not end-to-end camera latency.

Use **复制摘要** for reports. Include the app revision, Windows/GPU/browser or Electron version, selected resource mode, steps, and expected/observed behavior.
Do not attach raw camera images, face landmarks, keys, full URLs, state directories, phone serials, or private model packages.
See [troubleshooting](<../TROUBLESHOOTING.md>) for symptom-specific checks.

## Stop cleanly

Press **停止** in the control panel to release active media and inference.
Close any phone preview you started manually. Quit desktop using **Ctrl+Alt+Q**, the tray, or its control window.
Stop the web server terminal when the browser/OBS workflow is finished; a remaining local resource service does not itself open a camera.
Saved numerical tuning/layout/profile settings survive; personal calibration samples do not.
