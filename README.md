# VTuber Core

**A local-first Windows Live2D VTuber desktop and OBS toolkit.**

[English](<README.md>) · [简体中文](<README.zh-CN.md>)

![VTuber Core promotional banner — AI generated, not a runtime screenshot](<docs/assets/banner.png>)

[![Code: MIT](https://img.shields.io/badge/code-MIT-8b5cf6)](<LICENSE>)
[![Model: CC BY 4.0](https://img.shields.io/badge/Pink_Sakura-CC_BY_4.0-f472b6)](<models/PinkSakura/examples/pink-sakura/runtime/ASSET-LICENSE.md>)
![Windows](https://img.shields.io/badge/platform-Windows-0078d4)
![Local only runtime](https://img.shields.io/badge/runtime-local_only-16a34a)

Put a transparent character on your desktop, drive it with a camera you explicitly enable, and send a separate transparent stage to OBS.
VTuber Core combines a local control panel, the unofficial Mochi2D runtime, MediaPipe face tracking, and an Electron overlay.
The redesigned **VTuber Core Studio** uses Chinese task labels; the local rendering runtime retains the Pink Stage name.
No account, cloud inference subscription, or microphone is required.

| Start here | Learn more |
| --- | --- |
| [Quick start](#quick-start) | [English usage guide](<docs/en/USAGE.md>) · [中文使用指南](<docs/zh-CN/USAGE.md>) |
| [Features](#features) | [Troubleshooting / 排障](<docs/TROUBLESHOOTING.md>) |
| [Model packages](#model-packages) | [Resource modes and measurements](#resource-modes-and-measurements) |
| [Architecture](#architecture-and-roadmap) | [Roadmap](<docs/ROADMAP.md>) · [Licenses and credits](#licenses-and-credits) |

## What it does

- **Desktop companion:** transparent, borderless, always on top, and locked with mouse click-through by default.
- **OBS stage:** a separate transparent browser source with saved placement, scale, and half/full-body framing.
- **Explicit video input:** Windows cameras or an optional Android rear-camera path through USB, ADB, and scrcpy.
- **Local face tracking:** head rotation, eyes, gaze, brows, and mouth mapped through a local CPU Worker to 14 model channels.
- **Performance controls:** low, balanced, and quality presets with separate desktop, control-preview, and OBS texture budgets.
- **Character library:** validated ZIP import, desktop file-picker import, model switching, export, and removal of imported copies.
- **Expressions and performance motions:** eight Pink Sakura expressions, motion playback, and preset chin-rest, finger-heart, wave, and hand-down gestures.
- **Saved workflow:** independent scene-profile application for the OBS stage, capture tuning, and desktop window.
- **Diagnostics:** input freshness, face detection, inference timing, parameter relay, and a shareable numerical summary.

Pink Sakura is included as a read-only recovery model.
Its gestures are authored motions; this application does not perform hand, finger, or full-body capture.
Small body movements are derived from head pose.
Imported models need compatible parameter IDs and their own motion resources.

## Screenshots and provenance

The banner above is **AI-generated promotional artwork**.
It does not establish UI behavior, rendering quality, or camera performance.
The application images below are actual runtime captures taken **with camera and microphone off**.
Desktop views use a controlled static demo background, not a game or the user’s desktop; they do not demonstrate game-capture compatibility.

![Pink Stage control panel — actual runtime, camera off](<docs/assets/control-overview.png>)

| Runtime view | File |
| --- | --- |
| Control overview | [control-overview.png](<docs/assets/control-overview.png>) |
| Character library | [model-library.png](<docs/assets/model-library.png>) |
| Expressions and motions | [expressions.png](<docs/assets/expressions.png>) |
| Locked desktop overlay | [desktop-overlay.png](<docs/assets/desktop-overlay.png>) |
| Desktop edit mode | [desktop-edit.png](<docs/assets/desktop-edit.png>) |
| Transparent stage | [stage-transparent.png](<docs/assets/stage-transparent.png>) |

### Desktop and expression gallery

![Locked native overlay over a controlled documentation backdrop](docs/assets/desktop-overlay.png)

![Actual native desktop editor: move, resize, zoom and lock](docs/assets/desktop-edit.png)

![Actual neutral, smile and wink model presets; not camera-tracking evidence](docs/assets/example-effects.png)

[Capture provenance and processing](docs/assets/screenshots-provenance.json) · [AI banner provenance](docs/assets/banner-provenance.json)

## Redesigned Studio workspace

The control window now uses a frameless rounded shell with a draggable title bar and native minimize, maximize/restore and close actions. Five task pages replace the previous long settings column:

| Task | What you do here |
|---|---|
| 演出工作台 / Studio | Preview the character, trigger expressions and authored gestures |
| 视频与面捕 / Capture | Select video, connect raw input, start tracking, calibrate and tune |
| 角色库 / Characters | Import, select, export and remove local runtime model copies |
| 桌面与 OBS / Output | Control desktop lock/geometry and separate OBS placement; see a lightweight placement map |
| 设置与诊断 / Settings | Save/apply scoped profiles, choose resource mode and inspect numeric diagnostics |

Use **Alt+1–5** to switch tasks. Native title-bar double-click toggles maximize. The builtin character poster is explicitly labelled a **static example**; live preview still requires a click. Moving away from Studio releases its WebGL preview while preserving the user's toggle choice. Returning restores that choice. The real desktop/OBS position remains independent of the centered studio view. OBS addresses are hidden on screen and still copied in full by the copy button.

[Studio design and skill provenance](docs/design/STUDIO-REDESIGN.md) · [Actual native UI checks](docs/evidence/ui-redesign-validation.json)

![Redesigned capture workspace](docs/assets/ui-input.png)

![Separate desktop and OBS controls](docs/assets/ui-output.png)


## Download the Windows release

For a ready-to-run desktop build, open [Releases](https://github.com/copypasteltd/vtuber-core/releases/latest), download the Windows x64 ZIP and SHA256SUMS, verify the archive and extract it completely. Open **VTuber Core.exe** and keep its resources folder beside it. Node.js/Python are bundled; source checkout instructions below are for development. Android phone input still requires optional external ADB/scrcpy. The build is unsigned and Windows may show an unknown-publisher warning. Settings are stored under **%LOCALAPPDATA%/VTuberCore**.

[0.2.1 release notes](docs/releases/v0.2.1.md) · [Release validation](docs/evidence/v0.2.1-validation.json)

## Quick start

### Requirements

| Requirement | Purpose |
| --- | --- |
| Native Windows | Electron transparency, overlay editing, and the optional phone-window helper |
| Node.js **24+**, including npm | Local server, launcher, and JavaScript tests |
| Python **3.12+**, available as `python` | Model-package validation; optional phone capture helper |
| Current GPU driver and **WebGL2** | Model rendering in Electron, a Chromium browser, or OBS Browser Source |
| Internet for initial setup | Download dependencies and local MediaPipe assets |
| Optional OBS Studio | Combine the transparent stage with game capture |
| Optional Android, USB debugging, ADB, scrcpy | Rear-camera input; not needed for desktop playback or a Windows webcam |

Use native Windows terminals. Docker and WSL are not part of this workflow.
Python model-package checks use the standard library; the phone helper additionally needs Pillow.
The setup process prepares the runtime dependencies; Node.js, Python, OBS, and phone tools remain external prerequisites.

### Bootstrap once

Clone or download [copypasteltd/vtuber-core](https://github.com/copypasteltd/vtuber-core), then open PowerShell in the repository root:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup.ps1
```

Setup downloads the JavaScript dependencies, Electron, MediaPipe JavaScript/WASM, the face-landmarker model, and Pillow for the optional phone helper.
ADB and scrcpy are separate external tools that setup does not download.
After successful bootstrap, model playback and face inference use local files and can run offline.
A fresh checkout is not a complete offline installation; dependency updates and reinstalling still need their downloads.
Setup never grants camera permission or starts a capture session.

### Run

```powershell
# Browser control panel and local OBS stage
npm start

# Or: control window plus transparent desktop overlay
npm run desktop
```

Choose one launcher for your workflow and follow its local control-panel link.
The service binds to loopback, normally `http://127.0.0.1:18765`.
Use the launcher-provided address: control and stage URLs contain a private local access key.
Do not paste those complete URLs into issues, screenshots, or public OBS scene collections.

### First session, without a camera

1. Start the desktop app. The overlay begins locked and mouse-transparent.
2. Leave all video input stopped. Enable **显示预览** only if you need a second model preview.
3. Try **表情与手势**, or the five-second **模拟脸部通道** check under **无相机检查**.
4. Press **Ctrl+Alt+L** to edit the desktop character, then lock it again.
5. For streaming, add the separate OBS stage using the steps below.

To use a camera, select a source, explicitly connect its raw preview, then click **开启所选输入面捕**.
Once a face is detected, look straight ahead and run **校准中性脸**.
See the [usage guide](<docs/en/USAGE.md>) for preview-only behavior, calibration, and tuning.

## Features

### Capture, calibration, and performance

Windows video input is opened only by an explicit preview or tracking action.
Preview-only mode shows the selected input without loading face inference; tracking can reuse that input.
Hiding raw preview during tracking hides the image while tracking continues.
Press **停止** to release the input; hiding the preview alone is not a stop action.

MediaPipe runs locally in a Worker with a CPU delegate.
Tracking does not layer automatic blinking, mouse gaze, or audio lip-sync over the captured face.
Loss of the face or stale input fades the character toward neutral.
Neutral calibration requires at least 20 valid samples and one second of valid input; it lasts only for the session.

Capture tuning saves head, mouth, and gaze gains, smoothing, mouth deadzone, and a 10–30 fps inference ceiling.
Defaults are 100% gains/smoothing, a 1.5% mouth deadzone, and a 25 fps target.
These are limits and mapping controls, not guaranteed throughput or automatic accuracy improvements.

### Optional Android rear camera

Install ADB and scrcpy, connect USB, and authorize USB debugging on the phone.
Select the phone source and explicitly connect preview or tracking.
The default is **camera ID 0**, 1280×720, H.264, 30 fps, and software rendering with no audio or recording.
Camera numbering varies by phone; verify the preview rather than assuming ID 0 always means rear camera.
The configured scrcpy window must remain open and not minimized.
No device serial is bundled: one authorized device is selected automatically; multiple devices require local configuration.
See the [phone environment variables](<docs/en/USAGE.md#phone-configuration>) for tool paths, camera ID, and window title.

### Desktop overlay

| Control | Action |
| --- | --- |
| **Ctrl+Alt+L** | Toggle lock / edit mode |
| **Ctrl+Alt+H** | Show or restore the overlay |
| **Ctrl+Alt+Q** | Quit the desktop application |
| **Ctrl+Alt+1 / 2 / 3 / 0** | Chin rest / finger heart / wave / safe hand down |
| Tray icon | Toggle lock; right-click for available actions |
| Drag character or top handle, unlocked | Move the native window |
| Drag pink edge/corner handles | Resize the window frame |
| Mouse wheel or − / + | Change character scale independently of frame size |
| Arrow keys / Shift+arrow, editing | Move by 1 / 10 pixels |
| **Esc** | Return from editing to locked click-through mode |

Position, frame size, model scale, and lock state survive normal restart.
Shortcut registration can fail if another application owns the combination; use the tray or control buttons.
Borderless-window games are the recommended starting point.
Always-on-top does not guarantee visibility above exclusive fullscreen, the Windows secure desktop, or every anti-cheat path.

### OBS in a few steps

1. Add your game as an OBS **Game Capture** source.
2. In Pink Stage, click **复制舞台地址** and add it as an OBS **Browser Source**.
3. Set width to **1920** and height to **1080**, and place it above the game source.
4. The stage has a transparent background; no green-screen key is needed.
5. Unlock the stage in the control panel, choose position/scale/framing, then lock it there and in OBS.
6. Disable **Shutdown source when not visible** and **Refresh browser when scene becomes active** to avoid repeated model reloads.
7. Capture the character stage, not the control panel or raw camera preview.

The desktop overlay and OBS stage have independent layouts.
Game Capture usually does not include desktop overlays.
Display Capture may include the overlay as well as your Browser Source; hide the desktop overlay if this duplicates the character.
The private key in the copied stage URL permits local application access and must stay private.

### Scene profiles and diagnostics

Save up to 20 named profiles for game, chat, or different framing arrangements.
Selecting a profile does not apply it.
Apply the OBS/web stage, capture tuning, or desktop window separately; applying a profile never starts a camera.
Explicit profile application can restore the saved lock state.

Diagnostics separate input frames, engine readiness, detected faces, and parameter delivery.
Recent inference mean/P95 and Worker round-trip numbers describe parts of the software pipeline; they are not camera-to-screen latency.
**复制摘要** copies numerical diagnostics and settings without raw frames, landmarks, complete URLs, access keys, or device IDs.

## Model packages

Import a local playable model with a `.model3.json` entry, compiled `.moc3`, and all referenced textures and resources.
ZIP import works in the browser and desktop app; importing a local entry through the file picker is desktop-only.
If a ZIP has several entries, specify the intended relative entry path rather than relying on a guess.
Import creates a library copy, leaves the original untouched, and does not switch the model or start capture.
Stop preview, tracking, or simulation before switching characters.

| Validation limit | Current bound |
| --- | ---: |
| ZIP upload / individual file | 128 MiB |
| Expanded package / file count | 256 MiB / 512 files |
| Individual JSON | 4 MiB |
| Texture edge / aggregate decoded RGBA budget | 8192 pixels / 384 MiB |
| Imported characters | 12, in addition to built-in Pink Sakura |

The importer checks model3 Version 3 and MOC internal formats 1–5, covering Cubism 3/4/5 runtime packages.
Pink Sakura MOC v5 has been exercised; that is not a guarantee for every third-party model or special effect.
Unsafe paths, remote references, symlinks, executable files, encrypted ZIPs, ZIP64, and excessive expansion are rejected.
Cubism 2 `.moc/.model.json`, VRM/3D, and source-only projects are unsupported.

Export preserves referenced runtime resources and included license/attribution text with original bytes and relative paths.
It does not export camera data, capture tuning, desktop layout, or unrelated application configuration.
It cannot reconstruct `.cmo3`, `.can3`, PSD, or the author's editable source project from compiled MOC data.
**Importing or exporting a model grants no new redistribution rights.**
Only imported copies can be removed; built-in Pink Sakura remains available for recovery.

## Resource modes and measurements

| Preset | Desktop textures | Control preview | Web / OBS textures | Active fps cap | Idle fps cap |
| --- | ---: | ---: | ---: | ---: | ---: |
| Low, default | 24 MiB | 8 MiB | 64 MiB | 30 | 10 |
| Balanced | 64 MiB | 24 MiB | 128 MiB | 30 | 15 |
| Quality | 384 MiB | 128 MiB | 384 MiB | 60 | 30 |

Texture budgets guide playback texture planning, not total process memory or total VRAM.
Low mode downsamples textures, and lower idle frame rates change animation smoothness; the modes do not provide equal image quality.
Applying a mode reloads the displayed models while preserving placement and tuning; model sources and exported assets keep their original quality.

The control preview is unloaded by default and released when disabled or backgrounded.
A hidden desktop character stops updating/drawing; face tracking continues when a game gets focus.
The OBS stage is not paused merely because its browser is in the background.
Large source textures can still produce decode-time memory peaks.

| Historical short measurement | Result and scope |
| --- | --- |
| Private memory, previous default | About **1731 MiB** |
| Private memory, low-resource default | About **451–551 MiB**, a **68%–74%** reduction |
| CPU, previous baseline | Roughly **5%–9%**; the old sampler rounded CPU-time increments, so this is approximate |
| CPU, low-resource idle | About **0.28%–0.69%**, normalized across 16 logical cores |
| CPU, synthetic numerical tracking load | About **1.1%**, not a live-camera measurement |

These were **12–20 second, same-machine, same Pink model/layout, camera-off** observations.
Private memory is not physical RAM usage or working set; shared and dedicated GPU memory were not measured.
They do not establish live-camera performance, equivalent visual quality, real OBS encoding performance, or 30-minute gaming stability.
No new camera performance result is claimed by this documentation.
See the [performance report](<docs/PERFORMANCE.md>) for measurement details and limits.

## Privacy and local operation

- Initial launch, model import/switch, resource presets, and profile application do not start a camera.
- Raw preview and face tracking are explicit actions; microphone/audio capture is disabled and denied.
- The character stage and overlay never request camera or microphone access.
- Standard webcam inference stays in the control panel's Worker and relays numerical model parameters locally.
- The optional phone path keeps the latest JPEG frame in memory behind the same local access key; it does not provide a recording or upload service.
- The server listens on loopback, and runtime resources are served locally after bootstrap.
- Local settings store numerical layout/tuning/profile data; personal calibration samples and landmarks are not persisted.

Keep runtime state, access keys, device serials, and keyed URLs out of public repositories and bug reports.
The [troubleshooting guide](<docs/TROUBLESHOOTING.md>) explains how to report a useful diagnostic summary.

## Development and validation

Run from the repository root after setup:

```powershell
npm test
python -m unittest discover -s apps/pink-stage/tests -p test_model_package.py -v
```

The managed `npm test` runner includes JavaScript regressions and the Python package suite.
JavaScript covers mapping, lifecycle/ownership, layouts, profiles, resources, and server/package boundaries.
The standalone Python command above repeats only model-package validation and round trips.
A historical resource-optimization pass reported **118 regression checks**; test counts change as portable-runtime checks are added.
Use the current runner output for the current count and result.
Automated tests do not replace a real camera, game, OBS encode, and long-session acceptance run.

## Architecture and roadmap

![Runtime architecture preview](<docs/diagrams/architecture.svg>)

| Document | Use |
| --- | --- |
| [Interactive architecture](<docs/diagrams/runtime-architecture.html>) | Archify explorable runtime view; open the standalone HTML locally |
| [Editable architecture](<docs/diagrams/runtime-architecture.drawio>) | Edit in draw.io / diagrams.net |
| [SVG preview](<docs/diagrams/architecture.svg>) | Static architecture overview |
| [Roadmap](<docs/ROADMAP.md>) | Planned work and acceptance boundaries |

Near-term work includes real-user calibration, specific game/OBS acceptance, longer resource tests, and phone input that does not depend on a visible preview window.
The current phone path uses a visible, non-minimized scrcpy window; the WGC fallback has not passed on the original test machine.
Actual OBS recording/encoding, exclusive-fullscreen behavior, and a 30-minute real-game session remain environment-specific acceptance work.

## Licenses and credits

- **Integration code:** [MIT](<LICENSE>).
- **Pink Sakura:** [Ariakage / live2d-agent-kit](https://github.com/Ariakage/live2d-agent-kit), [CC BY 4.0 runtime assets](<models/PinkSakura/examples/pink-sakura/runtime/ASSET-LICENSE.md>), with [attribution and provenance](<models/PinkSakura/examples/pink-sakura/runtime/ATTRIBUTION.md>) retained.
- **Mochi2D:** an unofficial open-source runtime under [MIT](<tools/Mochi2D/LICENSE>); its [third-party notices](<tools/Mochi2D/THIRD_PARTY_NOTICES.md>) remain applicable.
- **MediaPipe, Electron, ADB, and scrcpy:** separate upstream licenses and notices; they are not relicensed by this repository's MIT license.

Pink Sakura's upstream provenance identifies the original reference as generated with ChatGPT Image2.5 and model production assisted by GPT-6 Astra Ultra.
Additional generated artwork and processing are described in the upstream attribution; unverified service versions stay unverified.
Suggested credit: **“Pink Sakura — Ariakage / live2d-agent-kit, CC BY 4.0; AI-assisted artwork/model production; modifications: describe your changes.”**

VTuber Core / Pink Stage and Mochi2D are not affiliated with Live2D Inc.
This application uses Mochi2D and does not bundle the official Cubism SDK/Core.
Structural validation and observed playback do not claim official Cubism Core parity or pixel-identical rendering.
Live2D and Cubism names belong to their respective owners.
