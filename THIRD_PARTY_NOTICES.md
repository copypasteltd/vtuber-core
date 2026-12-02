# Third-party notices / 第三方许可与来源

VTuber Core integration code is MIT. Dependencies, character assets and tools retain their own licences. / 集成代码为MIT，第三方组件与角色资产保持各自许可。

| Component / 组件 | Version or pinned source / 版本来源 | Licence / 许可 | Distribution / 分发 |
|---|---|---|---|
| Pink Sakura runtime model / 角色 | [Ariakage/live2d-agent-kit](https://github.com/Ariakage/live2d-agent-kit) revision354d95800b7d498246dfb658e0e2ee379c29caa4 | CC BY4.0 | Runtime assets and original notices included; source artwork not claimed as original project work / 附运行模型与原说明 |
| Mochi2D | 0.24.1, source snapshot4378a87535b0b55101615e05892957b311cc2c5a | MIT, bundled dependency notices | Source and browser bundle included under tools/Mochi2D and compatibility-checks / 附源码与bundle |
| fflate | 0.8.2 used for isolated browser bundle | MIT | Notice retained in bundle and renderer notices / 保留许可 |
| MediaPipe Tasks Vision | 1.2.3 | Apache-2.0 | Installed from npm; not vendored / 安装时下载 |
| Face Landmarker task | float16/1, SHA25664184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff | Upstream model terms; review source model card | Downloaded by setup with digest verification / 安装校验下载 |
| Electron | 45.6.0 | MIT and Chromium/third-party notices | Installer dependency, not committed binary / 不提交二进制 |
| Pillow | See pinned application requirements | HPND / Pillow licence | Optional Windows phone window capture / 手机抓窗依赖 |
| scrcpy / ADB | User-installed | Apache-2.0 / Android tool terms | Optional; not committed / 不随源码仓库分发 |
| NASA astronaut fixture | NASA public-domain photograph | Public domain, source notice in fixture folder | Synthetic test fixture, not user camera pixels / 测试夹具 |
| Documentation banner / Banner | AI generation via sub2-image-gen, gpt-image-2.6-sunburst | CC BY4.0 to extent licensable | Conceptual illustration; provenance alongside file / 非截图 |

## Character attribution / 角色署名

Pink Sakura · **Ariakage / live2d-agent-kit** · [CC BY4.0](https://creativecommons.org/licenses/by/4.0/). Original model/texture bytes are unmodified; VTuber Core adds playback, tracking, desktop integration and runtime-only texture budgeting. The upstream reference image has disclosed AI provenance, and underpainting/model-production contributions are recorded in the original attribution. / 模型纹理原字节未修改；集成播放、面捕、桌面功能与运行时贴图预算，保留上游AI美术来源。

- [Original asset licence](models/PinkSakura/examples/pink-sakura/LICENSE.md)
- [Original attribution and AI provenance](models/PinkSakura/examples/pink-sakura/ATTRIBUTION.md)
- [Mochi2D licence](tools/Mochi2D/LICENSE)
- [Renderer dependency notices](tools/Mochi2D/THIRD_PARTY_NOTICES.md)

This project is not affiliated with or endorsed by Live2D Inc., Ariakage, the Mochi2D authors, Google, or OBS. The MIT integration licence does not replace character licences or authorize redistribution of imported models. No proprietary Cubism SDK, private artwork or model weights are included. / 本项目无上述机构背书；MIT不替代模型许可，不授权额外再分发导入模型。
