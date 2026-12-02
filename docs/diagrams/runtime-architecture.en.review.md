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
- **WARNING · single-point-of-failure · control** — Control renderer
Raw preview + manual input lifecycle
EVIDENCE E04 · control.mjs:448 connects otherwise separated parts of the system
  - Suggested action: add redundancy or an alternate path
- **WARNING · single-point-of-failure · phone-bridge** — Phone frame bridge
Python window capture + Node cache
EVIDENCE E03 · phone-input.mjs:89 connects otherwise separated parts of the system
  - Suggested action: add redundancy or an alternate path
- **WARNING · single-point-of-failure · stage** — Stage renderer
MochiView; load model; clamp + smooth
EVIDENCE E09 · stage.mjs:276 connects otherwise separated parts of the system
  - Suggested action: add redundancy or an alternate path
- **INFO · high-coupling · api** — Loopback owner/session API
Capability + owner + sequence
EVIDENCE E07 · server.mjs:428 has 6 connections
  - Suggested action: verify the component is intentionally a hub
