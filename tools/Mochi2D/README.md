# Renderer source snapshot / 渲染器源码快照

This directory retains Mochi2D0.24.1 source for audit and VTuber Core browser-bundle rebuilding. It is not a complete upstream developer checkout. / 本目录用于源码审计和VTuber Core bundle重建，并非上游完整开发仓库。

- [Pinned identity](UPSTREAM.json)
- [Licence](LICENSE) and [dependency notices](THIRD_PARTY_NOTICES.md)
- [Upstream Mochi2D](https://github.com/waifucave/Mochi2D)

From the repository root, install the isolated build tools once, then rebuild. / 仓库根目录安装独立构建依赖后重建：


    npm install --prefix compatibility-checks/pink-mochi --ignore-scripts
    npm run build:renderer

The application runs the committed browser bundle. Rebuilding does not require the proprietary Cubism SDK. Review resulting bundle/notice changes and run tests before publishing. / 应用使用已提交bundle，重建无需专有Cubism SDK，发布前检查bundle与许可并测试。
