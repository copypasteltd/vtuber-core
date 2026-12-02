# Contributing / 贡献指南

Use native Node.js24+ and Python3.12+. Desktop validation targets Windows; pure unit/API/package checks also run in CI. / 使用原生Node24+与Python3.12+，桌面验收针对Windows。

1. Run setup and npm test. / 安装并执行npm test。
2. Keep camera start explicit; do not add implicit recording, upload, microphone access or unsafe model paths. / 相机须显式启动。
3. Add meaningful regressions for behavior changes; distinguish mocked/synthetic checks from physical camera or OBS tests. / 区分模拟与真实验收。
4. Update CHANGELOG.md in English and Chinese under Unreleased; update README.md and README.zh-CN.md when behavior changes. / 同步中英文变更与文档。
5. Run npm run audit:public and inspect git diff --cached before commit; never commit runtime state, device IDs, credentials or private models. / 提交前审计。
6. Use conventional commit subjects such as feat:, fix:, perf:, docs:, test: or chore:. / 使用清晰规范提交。

Maintainers publish validated commits to the configured origin. Do not force-push shared history. Screenshot and diagram updates must retain source/provenance and truthful validation limits. / 维护者推送已验证提交，不强推共享历史，截图与图表保留来源和验收边界。
