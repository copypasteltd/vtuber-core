# Runtime architecture / 运行时架构

Pink Stage processes input on the local machine and sends mapped Live2D parameters to independent stage renderers. This document describes the runtime implemented in the repository as inspected on 2026-12-03. It is a component/data-flow view, not a complete source import graph or a claim of Cubism Core parity.

Pink Stage 在本机处理输入，将映射后的 Live2D 参数交给独立舞台 renderer。本说明基于 2026-12-03 的源码阅读，展示运行时组件与数据流；它不是完整源码依赖图，也不表示已实现 Cubism Core 的全部能力。

![English runtime architecture](diagrams/runtime-architecture.en.svg)

[中文架构预览](diagrams/runtime-architecture.zh.svg) · [English editable draw.io](diagrams/runtime-architecture.en.drawio) · [中文可编辑 draw.io](diagrams/runtime-architecture.zh.drawio) · [English IR](diagrams/runtime-architecture.en.ir.json) · [中文 IR](diagrams/runtime-architecture.zh.ir.json)

## Input and inference / 输入与识别

The controller explicitly starts input. A selected webcam supplies a video-only MediaStream; a separate Windows phone path starts or attaches to one specifically titled scrcpy rear-camera preview. The Python helper captures that window in memory and writes length-prefixed JPEG frames to the Node bridge. The bridge retains the latest frame, and the control renderer fetches it through `/api/phone/frame?after=…` with a sequence cursor. The optional WGC path is a separate, user-authorized window capture fallback.

控制页由用户明确操作启动输入。普通摄像头只提供视频 MediaStream；Windows 手机路径启动或连接指定标题的 scrcpy 后摄窗口。Python helper 在内存采集该窗口，通过带长度前缀的 JPEG 交给 Node 桥接；桥接保留最新帧，控制页携带序号游标调用 `/api/phone/frame?after=…`。可选 WGC 路径是另一个需要用户授权的窗口采集备用方案。

The control renderer transfers ImageBitmap objects to a dedicated Worker. That Worker loads local MediaPipe WASM and the face-landmarker asset and runs CPU inference. Results return to the controller; the pure mapping module then applies neutral calibration, tuning and bounded parameter mapping. The diagram separates this mapping as a logical component; it still executes inside the control renderer, not a second Worker. Its body-angle channels are small head-pose proxies, not body tracking.

控制页将 ImageBitmap 转移给独立 Worker。Worker 加载本地 MediaPipe WASM 和人脸模型，执行 CPU 识别，再将结果返回控制页。纯映射模块随后处理中性校准、调参与限幅。图中“面部参数映射”是逻辑组件，仍运行在控制页上下文中，不是第二个 Worker。身体角度通道是幅度较小的头部姿态代理，不是身体追踪。

**Raw frames never travel over SSE.** Phone pixels use the JPEG endpoint; ordinary webcam pixels stay in the renderer/Worker path. The controller POSTs mapped parameters, status, owner and sequence to the tracking API. The server broadcasts JSON state—including parameters, layout, commands and stage reports—through SSE. A raw preview can run while recognition is disabled.

**原始帧不经过 SSE。** 手机像素使用 JPEG 接口，普通摄像头像素留在 renderer/Worker 路径中。控制页向 tracking API 提交映射参数、状态、owner 和 sequence。服务端通过 SSE 广播 JSON 状态，包含参数、布局、命令和舞台报告。原始预览可以在关闭识别的情况下运行。

## Session and output / 会话与输出

The HTTP server binds to loopback. Protected API/SSE routes require the local capability, while mutation routes also check same-origin content types. Tracking sessions enforce an input owner and increasing sequence; stopped owners are retired. Generation checks, Worker termination and stopped MediaStream tracks keep late input work from reapplying after stop. These are source-observed controls, not a full security audit.

HTTP 服务绑定 loopback。受保护的 API/SSE 需要本机能力凭据，写入接口另外校验同源与内容类型。输入会话校验 owner 与递增 sequence，停止的 owner 会被退役。generation 检查、终止 Worker 和停止 MediaStream 轨道共同阻止停止后的旧输入结果重新生效。这些是源码所见的控制措施，不代表完整安全审计。

Each stage subscribes to SSE, loads the selected model through MochiView, clamps supported parameter IDs to model bounds and smooths movement. Stale tracking returns toward neutral. The same stage route can serve an optional control preview, a transparent Electron desktop window or an OBS browser source. Electron loads both the control page and the desktop stage, and maintains its own overlay geometry; the diagram groups these display targets without claiming that OBS encoding was tested.

每个舞台订阅 SSE，通过 MochiView 加载所选模型，按模型参数范围限幅并平滑运动，过期追踪回到中性。相同舞台路由可以作为可选控制页预览、透明 Electron 桌面窗口或 OBS 浏览器来源。Electron 加载控制页与桌面舞台，并单独维护桌面窗口几何。图中归并这些显示目标，不表示已测量 OBS 编码。

## Models and saved settings / 模型与持久化

The model library calls the Python archive helper to inspect, unpack and export runtime packages. Catalog changes and selection are serialized; model switching requires stopped input. Built-in model originals remain separate from imported models. Library assets are served by HTTP, not embedded into SSE. Layout, resource mode, tuning and profile catalogs are stored locally with temporary-file/rename writes; imported packages and catalog/active selection live in the library state tree. Electron saves overlay geometry separately.

模型库调用 Python 归档 helper 检查、解包和导出 runtime 模型包，串行处理目录与选择变更，切换模型前要求停止输入。内置模型原始文件与导入模型分离。模型资源通过 HTTP 提供，不嵌入 SSE。本机用临时文件与 rename 保存布局、资源模式、调参和配置目录；导入文件、模型目录与当前选择保存在模型库状态目录中。Electron 另存桌面窗口几何。

## Evidence / 源码证据

Every diagram node carries an EVIDENCE ID and an embedded full repository path/line; edges also retain provenance in the editable XML and IR. The following references explain the component abstractions.

每个节点包含 EVIDENCE 编号，XML/IR 内嵌完整仓库路径与行号；连接也保留源码依据。以下引用解释图中抽象。

| ID | Runtime fact / 运行时事实 | Source / 来源 |
| --- | --- | --- |
| E01 | Manual video-only webcam request / 手动申请纯视频摄像头 | [control.mjs:667](../apps/pink-stage/web/control.mjs#L667) |
| E02 | Explicit phone preview selection / 明确选择手机预览窗口 | [phone-window-frames.py:75](../apps/pink-stage/phone-window-frames.py#L75); [in-memory JPEG:147](../apps/pink-stage/phone-window-frames.py#L147) |
| E03 | Managed helper and latest-frame cache / 受管 helper 与最新帧缓存 | [phone-input.mjs:89](../apps/pink-stage/phone-input.mjs#L89); [read cursor:179](../apps/pink-stage/phone-input.mjs#L179) |
| E04 | Frame polling, preview and bitmap transfer / 取帧、预览与 bitmap 转移 | [control.mjs:448](../apps/pink-stage/web/control.mjs#L448); [transfer:548](../apps/pink-stage/web/control.mjs#L548) |
| E05 | Local assets and CPU FaceLandmarker / 本地资源与 CPU 人脸识别 | [face-worker.mjs:7](../apps/pink-stage/web/face-worker.mjs#L7) |
| E06 | Mapping is called in the controller / 控制页调用映射 | [control.mjs:384](../apps/pink-stage/web/control.mjs#L384); [pure mapping scope:1](../apps/pink-stage/web/face-mapping.mjs#L1) |
| E07 | Owner and ordered tracking / 输入 owner 与序列 | [server.mjs:428](../apps/pink-stage/server.mjs#L428); [tracking-session.mjs:36](../apps/pink-stage/tracking-session.mjs#L36) |
| E08 | JSON state broadcast and separate JPEG / JSON 状态广播与独立 JPEG | [broadcast:124](../apps/pink-stage/server.mjs#L124); [SSE:263](../apps/pink-stage/server.mjs#L263); [JPEG:278](../apps/pink-stage/server.mjs#L278) |
| E09 | Stage bounds, smoothing, loading and SSE / 舞台限幅、平滑、加载与 SSE | [stage.mjs:276](../apps/pink-stage/web/stage.mjs#L276); [load:374](../apps/pink-stage/web/stage.mjs#L374); [subscribe:405](../apps/pink-stage/web/stage.mjs#L405) |
| E10 | Transparent desktop and routes / 透明桌面与页面入口 | [main.cjs:1208](../apps/pink-stage/desktop/main.cjs#L1208); [loadURL:1306](../apps/pink-stage/desktop/main.cjs#L1306); [OBS client:15](../apps/pink-stage/web/stage.mjs#L15) |
| E11 | Model archive helper and imported files / 模型归档 helper 与导入文件 | [model-library.mjs:97](../apps/pink-stage/model-library.mjs#L97); [import:327](../apps/pink-stage/model-library.mjs#L327); [export:408](../apps/pink-stage/model-library.mjs#L408) |
| E12 | Local settings, profiles and desktop geometry / 本机设置、配置档与桌面几何 | [server.mjs:33](../apps/pink-stage/server.mjs#L33); [profiles:6](../apps/pink-stage/profile-store.mjs#L6); [overlay:210](../apps/pink-stage/desktop/main.cjs#L210) |

## Diagram reproducibility and limits / 图表复现与限制

The editable diagrams contain 12 runtime nodes and 16 directed relationships with stable semantic IDs. [build-diagrams.py](diagrams/build-diagrams.py) generates both languages from shared definitions. The supplied SVG/PNG files are static previews generated from that IR using custom SVG and Pillow, **not native draw.io exports**. draw.io CLI was unavailable; no installation, browser tab, camera or virtualized runtime was used for this documentation task. Opening/saving in diagrams.net remains an editor-level check to perform when a native CLI/editor is available.

可编辑图包含 12 个运行时节点、16 条有向关系与稳定语义 ID。[生成脚本](diagrams/build-diagrams.py) 从共享定义产生两个语言版本。SVG/PNG 是由相同 IR 经自定义 SVG 与 Pillow 生成的静态预览，**不是 draw.io 原生导出**。本机缺少 draw.io CLI；本次文档任务未安装软件、打开浏览器标签页、启动摄像头或调用虚拟化。待有原生 CLI/编辑器时，可补做 diagrams.net 打开与保存检查。

The semantic policy checks declared orphan nodes, boundary protocol labels and contrast. The broad review also reports intentional event/control cycles and graph articulation points; these are review prompts, not evidence of a runtime failure. See the [validation record](diagrams/drawio-roadmap.validation.json), [English semantic test](diagrams/runtime-architecture.en.test.json) and [architecture review](diagrams/runtime-architecture.en.review.md). Real-person accuracy, long-session load, cross-device behavior and third-party model coverage are planned in the [roadmap](ROADMAP.md), not established by diagram validation.

语义规则检查孤立节点、跨边界协议标注与对比度。通用 review 会提示有意存在的事件/控制环路及图割点，这些是复核提示，不是运行失败证据。详见[验证记录](diagrams/drawio-roadmap.validation.json)、[英文语义测试](diagrams/runtime-architecture.en.test.json)与[架构 review](diagrams/runtime-architecture.en.review.md)。真人准确性、长时负载、跨设备与第三方模型覆盖属于[路线图](ROADMAP.md)中的计划，图表校验不能证明这些目标已完成。
