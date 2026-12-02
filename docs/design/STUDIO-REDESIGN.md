# VTuber Core Studio UI redesign

## Product and evidence
A native local VTuber control room for users moving between character performance, video input and OBS/desktop output. The previous UI combined all forms in one long right column and an underused left preview. This redesign uses task navigation and progressive disclosure while keeping the existing lightweight modules.

## Direction
- Palette: graphite plum #25232f; canvas #f5f5fa; surface #ffffff; primary iris #6856c4; soft lavender #eeebfb; success #287b61. Rose remains a character accent, not the primary control colour.
- Typography: Segoe UI Variable/Segoe UI/Microsoft YaHei for UI; Bahnschrift/Segoe UI for compact display headings; Cascadia Code/Consolas for measured data. All local fallbacks; no external font request.
- Window: native frameless transparent rounded shell,18px corner,64px draggable titlebar, explicit window controls; zero radius when maximized.
- Navigation: performance, input, characters, output and settings; each panel has a clear purpose and one leading action.
- Signature: a calm theatre stage with a local character poster and an explicit live-preview switch. Poster is labelled still image and only displayed for builtin Pink; it never claims tracking or live rendering.
- Interaction: keyboard focus, stable nav, readable labels, inline error feedback, no automatic camera or preview load, reduced-motion support. Background input continues; task navigation does not stop a live session.
- Performance: no animation dependency or framework replacement; keep bounded diagnostics, existing image/worker/IPC lifecycles, and on-demand WebGL preview.

## Verification
At minimum verify1280x860,1024x768,900x640 and narrow web viewport; nav/hotkeys, window controls, stopped camera default, model controls, profile scopes, input lifecycle, preview release, IPC permissions and preserved overlay geometry. Screenshots are actual application renders; no generated UI mockup is proof.
## Community skills used / 开源技能来源

- [Impeccable](https://github.com/pbakaus/impeccable), DSH package4.13.0 at revision4832897cc8393c2000e5f0c6d92b85bb1cd7940a, Apache-2.0. The full reviewed DSH skill (including references and launcher) was installed locally, and its context and detector ran with telemetry disabled. Applied its Operate-mode hierarchy, progressive disclosure and craft/readability checks. / 已安装完整DSH技能并加载上下文与检测器，采用操作型界面、渐进披露和可读性检查。
- [Anthropic Frontend Design](https://github.com/anthropics/skills/tree/main/skills/frontend-design), using the session's installed frontend-design guidance for a concrete product identity and intentional layout. / 采用产品语境与明确视觉取向。
- [UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill), installed local skill and UX search. A storytelling-oriented generic suggestion was rejected because this is an operational desktop tool; task navigation and keyboard/focus guidance were applied. / 未照搬宣传页建议，采用任务导航与键盘焦点规则。

The community skill source was read and pinned; it is not an application dependency and adds no runtime process or network request to VTuber Core. No skill repository source is bundled into the product. / 技能仅用于设计工作，不成为应用依赖、额外进程或网络请求。

## Preserved behavior / 功能保留

All125 original control IDs survived the markup reconstruction. Capture, worker, model archive, scene profile and overlay modules remain intact. New native window actions use an allowlist and trusted top-level control checks; overlay and iframe callers cannot use them. Camera starts remain explicit and microphone permissions remain denied. / 保留原控件与功能模块，新增窗口动作限制调用方与允许列表。

## Preview and licensing / 预览与许可

The builtin static poster is an actual Pink Sakura runtime capture, labelled static and hidden for imported models. It retains Ariakage attribution and CC BY4.0 scope. Studio preview uses a centered viewport without rewriting OBS output placement or model assets. / 静态图为真实模型截图，保留原署名许可；工作台预览不改OBS构图或模型文件。
