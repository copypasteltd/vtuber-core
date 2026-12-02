# Architecture Review

- Nodes: 12
- Edges: 16
- Errors: 0
- Warnings: 5

## Findings

- **WARNING · no-cycles · control -> worker -> mapping -> api -> phone-bridge -> control** — cyclic dependency detected
  - Suggested action: break the cycle or make the dependency asynchronous
- **WARNING · no-cycles · control -> worker -> mapping -> api -> relay -> control** — cyclic dependency detected
  - Suggested action: break the cycle or make the dependency asynchronous
- **WARNING · single-point-of-failure · control** — 控制页 renderer
原始预览 + 手动输入生命周期
EVIDENCE E04 · control.mjs:448 connects otherwise separated parts of the system
  - Suggested action: add redundancy or an alternate path
- **WARNING · single-point-of-failure · phone-bridge** — 手机帧桥接
Python 窗口采集 + Node 最新帧
EVIDENCE E03 · phone-input.mjs:89 connects otherwise separated parts of the system
  - Suggested action: add redundancy or an alternate path
- **WARNING · single-point-of-failure · stage** — 舞台 renderer
MochiView；加载模型、限幅与平滑
EVIDENCE E09 · stage.mjs:276 connects otherwise separated parts of the system
  - Suggested action: add redundancy or an alternate path
- **INFO · high-coupling · api** — 本机 owner/session API
能力凭据 + owner + sequence
EVIDENCE E07 · server.mjs:428 has 6 connections
  - Suggested action: verify the component is intentionally a hub
