# VTuber Core

**本机优先的 Windows Live2D VTuber 桌面悬浮与 OBS 工具。**

[English](<README.md>) · [简体中文](<README.zh-CN.md>)

![VTuber Core 宣传横幅：AI 生成，非运行截图](<docs/assets/banner.png>)

[![代码 MIT](https://img.shields.io/badge/code-MIT-8b5cf6)](<LICENSE>)
[![模型 CC BY 4.0](https://img.shields.io/badge/Pink_Sakura-CC_BY_4.0-f472b6)](<models/PinkSakura/examples/pink-sakura/runtime/ASSET-LICENSE.md>)
![Windows](https://img.shields.io/badge/platform-Windows-0078d4)
![本机运行](https://img.shields.io/badge/runtime-local_only-16a34a)

让透明角色停在桌面，用你主动开启的摄像头驱动面部，再把独立的透明舞台加入 OBS。
VTuber Core 整合本机控制台、非官方 Mochi2D 播放运行时、MediaPipe 面捕与 Electron 桌面悬浮层。
当前应用界面保留 **Pink Stage** 名称和中文控件，不要求账号、云推理订阅或麦克风。

| 开始使用 | 详细资料 |
| --- | --- |
| [快速开始](#快速开始) | [中文使用指南](<docs/zh-CN/USAGE.md>) · [English guide](<docs/en/USAGE.md>) |
| [功能](#功能) | [双语排障](<docs/TROUBLESHOOTING.md>) |
| [角色包](#角色包) | [资源与实测](#资源模式与历史实测) · [性能报告](<docs/PERFORMANCE.md>) |
| [架构](#架构与路线图) | [路线图](<docs/ROADMAP.md>) · [许可与致谢](#许可与致谢) |

## 功能

- **桌面悬浮：**透明、无边框、置顶，默认锁定并鼠标穿透。
- **OBS 舞台：**独立透明浏览器来源，保存位置、大小、半身／全身构图。
- **主动开启输入：**支持 Windows 摄像头，以及可选的 Android USB／ADB／scrcpy 后摄路径。
- **本机面捕：**CPU Worker 推理，头部、眼睛、视线、眉毛、嘴部映射到 14 路模型通道。
- **资源控制：**低资源、均衡、高画质三档，桌面／控制台预览／OBS 各有贴图预算。
- **Live2D 角色库：**校验后导入 ZIP、桌面本地入口导入、切换、导出与删除导入副本。
- **演出控制：**Pink Sakura 八种表情、动作播放、托腮／比心／挥手／安全放下。
- **工作流保存：**场景配置分开应用到舞台、面捕参数或桌面窗口。
- **诊断：**输入帧新鲜度、人脸数、推理耗时、参数传递与可复制数值摘要。

内置 Pink Sakura 为只读恢复角色。手势是预设动作，不是逐指识别。
身体角度只是小幅头姿代理，不是真全身捕捉；导入模型需要对应参数和动作资源。

## 截图与来源

上方横幅是 **AI 生成宣传图**，不能作为运行效果、相机精度或性能证据。
以下为真实应用运行截图，采集时**相机与麦克风关闭**。
桌面图采用受控静态演示背景，并非实际游戏或用户桌面，不能证明游戏采集兼容性。

![Pink Stage 控制台：真实运行，相机关闭](<docs/assets/control-overview.png>)

| 运行视图 | 图片 |
| --- | --- |
| 控制台总览 | [control-overview.png](<docs/assets/control-overview.png>) |
| 角色库 | [model-library.png](<docs/assets/model-library.png>) |
| 表情与动作 | [expressions.png](<docs/assets/expressions.png>) |
| 桌面锁定悬浮 | [desktop-overlay.png](<docs/assets/desktop-overlay.png>) |
| 桌面编辑模式 | [desktop-edit.png](<docs/assets/desktop-edit.png>) |
| 透明舞台 | [stage-transparent.png](<docs/assets/stage-transparent.png>) |

### 桌面与效果图

![锁定悬浮：真实原生窗口，受控演示背景](docs/assets/desktop-overlay.png)

![拖拽、缩放、锁定：真实桌面编辑模式](docs/assets/desktop-edit.png)

![实际模型中性、微笑、Wink预设效果；不是相机追踪演示](docs/assets/example-effects.png)

[截图来源与处理记录](docs/assets/screenshots-provenance.json) · [Banner生成来源](docs/assets/banner-provenance.json)

## 新版 Studio 工作台

控制窗口已改为无边框圆角外壳，支持标题栏拖动、双击最大化，以及最小化、最大化／还原、关闭按钮。原来的长设置侧栏重构为五个任务页：

| 页面 | 操作范围 |
|---|---|
| 演出工作台 | 人物预览、表情与预设手势 |
| 视频与面捕 | 选择来源、连接原始画面、开启面捕、校准和调参 |
| 角色库 | 本地模型包导入、选择、导出与移除副本 |
| 桌面与 OBS | 悬浮窗口、锁定穿透、独立直播构图与位置示意 |
| 设置与诊断 | 场景配置、播放画质和数值诊断 |

可用 **Alt+1–5** 切换任务。首页角色海报明确标注为“静态角色示例”，实时预览仍需主动开启；离开工作台会释放该 WebGL 预览，返回时恢复用户的开关选择。居中的工作台预览不会覆盖桌面或 OBS 的保存位置。界面隐藏带凭据的 OBS 地址，复制按钮仍复制完整地址。

[设计规范与开源技能来源](docs/design/STUDIO-REDESIGN.md) · [实际桌面 UI 验证](docs/evidence/ui-redesign-validation.json)

![新版视频与面捕页面](docs/assets/ui-input.png)

![独立桌面与OBS控制](docs/assets/ui-output.png)


## 下载 Windows 正式版

直接使用桌面版可进入[Releases](https://github.com/copypasteltd/vtuber-core/releases/latest)，下载 Windows x64 ZIP 和 SHA256SUMS，校验后完整解压，双击 **VTuber Core.exe**。resources 文件夹必须保留在程序旁，Node.js/Python 已内置；下方源码安装步骤用于开发。手机后摄仍需可选的外部 ADB/scrcpy。程序未代码签名，Windows 可能提示未知发布者。本机设置默认保存至 **%LOCALAPPDATA%/VTuberCore**。

[0.2.0 发布说明](docs/releases/v0.2.0.md) · [版本验证记录](docs/evidence/v0.2.0-validation.json)

## 快速开始

### 环境要求

| 依赖 | 用途 |
| --- | --- |
| 原生 Windows | 透明桌面窗口、编辑交互和可选手机窗口输入 |
| **Node.js 24+**，含 npm | 本机服务、启动器与 JavaScript 测试 |
| **Python 3.12+**，可通过 `python` 调用 | 模型包校验与手机辅助程序 |
| 当前显卡驱动、**WebGL2** | Electron／Chromium／OBS 中渲染模型 |
| 首次安装联网 | 下载依赖与本地 MediaPipe 资产 |
| OBS Studio，可选 | 将人物舞台叠加到游戏画面 |
| Android、USB 调试、ADB、scrcpy，可选 | 手机后摄输入；普通摄像头及角色播放不依赖它们 |

使用原生 Windows 终端，不需要 Docker 或 WSL。
模型包校验使用 Python 标准库；手机图像辅助程序另需 Pillow，由默认 setup 安装。
Node.js、Python、OBS、ADB 与 scrcpy 是外部工具，不随源码自带。

### 首次准备

克隆或下载 [copypasteltd/vtuber-core](https://github.com/copypasteltd/vtuber-core)，在仓库根目录打开 PowerShell：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup.ps1
```

Setup 下载 JavaScript 依赖、Electron、MediaPipe JavaScript／WASM、面部识别模型与 Pillow。
ADB 与 scrcpy 由用户另行安装，不会自动下载。
完成准备后，角色播放和面捕使用本地资源，可离线运行；新下载的源码不能直接当成完整离线安装包。
依赖升级、重新安装仍需要相应下载。Setup 不申请摄像头权限，也不开始捕捉。

### 启动

```powershell
# 网页控制台与本机 OBS 舞台
npm start

# 或：控制窗口与透明桌面悬浮
npm run desktop
```

按工作流选择启动方式。桌面启动器会管理本机服务；网页方式按启动输出打开控制台。
默认服务为 `http://127.0.0.1:18765`，只监听回环地址。
控制台与舞台地址带本机访问密钥，使用启动器给出的地址，不要公开完整链接或带密钥的 OBS 场景集合。

### 第一次先不打开相机

1. 启动桌面版，人物默认锁定穿透。
2. 仅在需要第二份人物预览时勾选“显示预览”。
3. 试用“表情与手势”，或在“无相机检查”运行五秒模拟通道。
4. 按 **Ctrl+Alt+L** 解锁调整人物，完成后重新锁定。
5. 要直播时按下方步骤单独添加 OBS 人物舞台。

使用相机时，先选来源并主动连接原始预览，再点“开启所选输入面捕”。
检测到脸后正视镜头并“校准中性脸”。完整步骤见[使用指南](<docs/zh-CN/USAGE.md>)。

## 面捕、校准与演出

原始预览是实际连接视频的动作，仅预览不加载识别引擎；开启面捕可复用输入。
仅预览时取消勾选会停止输入；面捕中取消勾选只隐藏图像，识别继续。要释放相机请点“停止”。
MediaPipe 在本机 CPU Worker 推理；真人捕捉不叠加自动眨眼、鼠标视线或音量口型。
未检测到脸或输入过期时，人物淡回中性。

中性脸校准至少需要 20 个有效样本及 1 秒有效输入，只在本次会话有效。
面捕调节可保存头部／张嘴／视线幅度、平滑、闭嘴死区与 10–30 fps 识别上限。
默认幅度及平滑 100%，闭嘴死区 1.5%，目标 25 fps；帧率为上限而非保证值。
Pink 八种表情互斥，Wink 会有意闭一只眼，惊讶包含开口偏置；原表情资源不会改写。

### 可选 Android 后摄

安装 ADB／scrcpy，USB 连接手机并由你授权 USB 调试后，再从控制台明确启动。
默认 **camera ID 0**、1280×720、H.264、30 fps、软件渲染，无音频、无录制。
不同手机的相机编号可能不同，请以原始预览确认后摄；不能假定 ID 0 在所有设备都一样。
保持 scrcpy 预览窗口打开且未最小化。没有内置设备序列号：唯一已授权设备可自动选择，多设备需本地配置。
工具路径、相机编号、窗口名等见[手机配置](<docs/zh-CN/USAGE.md#手机配置>)。

## 桌面悬浮

| 操作 | 效果 |
| --- | --- |
| **Ctrl+Alt+L** | 切换锁定／编辑 |
| **Ctrl+Alt+H** | 恢复显示人物 |
| **Ctrl+Alt+Q** | 退出桌面程序 |
| **Ctrl+Alt+1 / 2 / 3 / 0** | 托腮／比心／挥手／安全放下 |
| 托盘图标 | 单击切换锁定，右键打开可用操作 |
| 解锁后拖人物／顶部拖动区 | 移动原生窗口 |
| 拖粉色四边／四角把手 | 改变窗口边框大小 |
| 滚轮或 − / + | 独立改变人物缩放 |
| 方向键／Shift+方向键 | 编辑时微移 1／10 像素 |
| **Esc** | 重新锁定穿透 |

位置、窗口尺寸、人物缩放与锁定状态在正常重启后恢复。
快捷键被其他程序占用时不会抢占，可使用托盘或控制台按钮。
建议先用无边框窗口游戏；置顶不保证覆盖独占全屏、系统安全桌面或所有反作弊显示路径。

## 添加到 OBS

1. 添加“游戏采集”，选择你的游戏。
2. 控制台点“复制舞台地址”，在 OBS 新建“浏览器”来源并粘贴。
3. 设置 **1920×1080**，放在游戏来源上方；背景透明，无需绿幕抠像。
4. 控制台解锁舞台并调整位置、大小、半身／全身，再锁定舞台和 OBS 来源。
5. 关闭“不显示时关闭来源”和“场景激活时刷新”，减少反复加载大模型。
6. 只把游戏和人物舞台加入直播，不加入控制台或手机原始画面。

桌面悬浮与 OBS 舞台独立保存布局。游戏采集通常不包含桌面人物。
显示器采集可能同时拍到桌面悬浮和浏览器人物，重复时隐藏桌面悬浮。
舞台链接包含本机访问密钥，不能公开分享。

## 角色包

角色库接收包含 `.model3.json`、编译 `.moc3` 及完整引用资源的播放包。
浏览器／桌面均可导入 ZIP，只有桌面版可通过本地文件选择器导入入口。
多入口包需指定入口相对路径；导入新增独立副本，不修改源目录、不自动切换或开相机。
切换前先停止原始预览、面捕或模拟。删除仅移除导入副本，内置 Pink 保留为恢复入口。

| 校验项目 | 限制 |
| --- | ---: |
| ZIP／单文件 | 128 MiB |
| 展开总量／文件数 | 256 MiB／512 |
| 单个 JSON | 4 MiB |
| 贴图单边／总解码 RGBA 预算 | 8192 像素／384 MiB |
| 导入角色 | 12 个，另有内置 Pink |

支持校验 model3 Version 3 与 MOC 内部格式 1–5，面向 Cubism 3／4／5 播放包。
实际已验证 Pink Sakura MOC v5，不能推断所有第三方模型、特效或参数都兼容。
拒绝危险路径、网络引用、符号链接、可执行文件、加密 ZIP、ZIP64 与过度展开。
不支持 Cubism 2 `.moc/.model.json`、VRM／3D 或只有源工程的包。

导出保留被引用的运行资源、随附许可／署名文本原字节与相对路径，不包含相机数据、面捕调节或桌面布局。
编译模型不能无损还原为 `.cmo3`、`.can3`、PSD 或作者源工程。
**打包能力不会授予模型再分发权。** 请遵守每个模型自己的许可。

## 配置与诊断

最多保存 20 个命名配置。选择配置不立即应用，可分别应用到 OBS／网页舞台、面捕参数、桌面窗口。
明确应用可恢复对应锁定状态，但不会启停相机；网页更新配置保留已有桌面设置。
诊断分开显示输入帧、引擎、人脸数与参数发送，可区分无视频、无人脸与渲染未连接。
推理均值／P95、Worker 往返只测软件链路片段，不是相机到屏幕的端到端延迟。
“复制摘要”提供数值和状态，不含原始画面、关键点、完整 URL、密钥或设备标识。

## 资源模式与历史实测

| 模式 | 桌面贴图 | 控制台预览 | 网页／OBS 贴图 | 活动上限 | 空闲上限 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 低资源，默认 | 24 MiB | 8 MiB | 64 MiB | 30 fps | 10 fps |
| 均衡 | 64 MiB | 24 MiB | 128 MiB | 30 fps | 15 fps |
| 高画质 | 384 MiB | 128 MiB | 384 MiB | 60 fps | 30 fps |

贴图预算只控制播放规划，不是进程内存或总显存上限。
低资源降采样会让细节变软，空闲降帧影响动画流畅度，三档不是等画质比较。
切换重载人物、保留布局和调参；不改模型源文件或导出质量。
控制台预览默认不加载，关闭或进入后台即释放；隐藏桌面人物暂停绘制，游戏获得焦点不停止面捕。
OBS 舞台不会仅因浏览器在后台暂停；大源贴图解码仍可能有内存峰值。

| 同机历史短时采样 | 结果与口径 |
| --- | --- |
| 原默认私有内存 | 约 **1731 MiB** |
| 低资源默认私有内存 | 约 **451–551 MiB**，减少 **68%–74%** |
| 原 CPU 基线 | 约 **5%–9%**；旧采样有 CPU 秒增量取整误差，仅作粗略范围 |
| 低资源空闲 CPU | 约 **0.28%–0.69%**，按 16 逻辑核整机归一化 |
| 合成数值面捕负载 CPU | 约 **1.1%**，不是真人相机输入 |

以上为同一 Pink 模型和布局、**相机关闭、12–20 秒**的短时观察。
私有内存不等于物理 RAM 或工作集；未测专用／共享 GPU 显存。
没有证明真人面捕性能、等画质提升、真实 OBS 编码或 30 分钟游戏稳定性。
本次文档不新增相机性能结论，详见[性能报告](<docs/PERFORMANCE.md>)。

## 隐私与本机运行

首次启动、导入／切换角色、应用配置及资源模式都不打开相机；原始预览和面捕均需主动操作。
麦克风／音频捕获关闭并被拒绝；人物舞台和悬浮层不申请摄像头或麦克风。
普通摄像头在控制台 Worker 推理，只在本机传数值参数。
手机模式额外在内存保存最新 JPEG，受本机访问密钥保护，没有录像或外网上传服务。
服务只监听回环地址，完成初次准备后从本地加载运行资产。
保存的是数值布局、调参、配置，不保存个人校准样本或关键点。
不要发布运行状态目录、密钥、设备序列号、带密钥 URL 或个人模型。

## 开发与验证

仓库根目录运行：

```powershell
npm test
# 单独重复模型包专项检查
python -m unittest discover -s apps/pink-stage/tests -p test_model_package.py -v
```

托管 `npm test` 包含 JavaScript 与 Python 包测试，覆盖映射、生命周期／所有权、布局、配置、资源与服务边界。
历史资源优化回归为 **118 项**；可移植运行检查加入后数量会变，以当前测试输出为准。
自动测试不能替代真实相机、游戏、OBS 编码及长时间验收。

## 架构与路线图

![运行架构预览](<docs/diagrams/architecture.svg>)

| 资料 | 用途 |
| --- | --- |
| [交互式架构](<docs/diagrams/runtime-architecture.html>) | Archify 可探索视图，本地打开独立 HTML |
| [可编辑架构](<docs/diagrams/runtime-architecture.drawio>) | draw.io／diagrams.net 编辑 |
| [SVG 预览](<docs/diagrams/architecture.svg>) | 静态总览 |
| [路线图](<docs/ROADMAP.md>) | 计划与验收边界 |

下一步包括真人校准、指定游戏与 OBS 验收、长时负载，以及不依赖可见预览窗口的手机输入。
当前手机路径需要 scrcpy 窗口可见且未最小化；WGC 备用路径在原测试机器未通过。
真实 OBS 编码、独占全屏及 30 分钟实玩仍需在目标环境验收。

## 许可与致谢

- **集成代码：**[MIT](<LICENSE>)。
- **Pink Sakura：**[Ariakage / live2d-agent-kit](https://github.com/Ariakage/live2d-agent-kit)，[CC BY 4.0](<models/PinkSakura/examples/pink-sakura/runtime/ASSET-LICENSE.md>)，保留[署名与来源](<models/PinkSakura/examples/pink-sakura/runtime/ATTRIBUTION.md>)。
- **Mochi2D：**非官方开源运行时，[MIT](<tools/Mochi2D/LICENSE>)，保留[第三方声明](<tools/Mochi2D/THIRD_PARTY_NOTICES.md>)。
- **MediaPipe、Electron、ADB、scrcpy：**各自上游许可，本仓库 MIT 不替代它们的条款。

Pink Sakura 上游声明原始参考图来自 ChatGPT Image2.5 生成，模型制作由 GPT-6 Astra Ultra 协助。
其他生成及处理来源按上游署名保留，未核实的服务版本不补造。
建议署名：“**Pink Sakura — Ariakage / live2d-agent-kit，CC BY 4.0；AI 辅助美术／模型制作；修改：填写你的贡献。**”
VTuber Core／Pink Stage 与 Mochi2D 不隶属于 Live2D Inc.，本应用不捆绑官方 Cubism SDK／Core。
结构校验与观察到的播放不代表官方 Core 功能对等或像素一致；Live2D／Cubism 名称属于各自权利人。
