# Pink Stage 桌面透明窗口

此目录给本地 Pink Stage 服务增加 Electron 桌面壳：一个普通 control 窗口和一个透明、无边框、置顶且不显示在任务栏的 overlay。主进程只连接现有服务；HTTP 服务与页面由应用入口独立启动。

## 启动与本地地址

先启动 Pink Stage 的本地 HTTP 服务，再用项目已准备的 Electron 运行 apps/pink-stage（该目录的 package main 指向本目录 main.cjs）。不需要管理员权限，也不需要更改系统设置。

在 apps/pink-stage 目录，已有 Electron 命令时可运行：

~~~sh
electron .
~~~

启动优先读取本地服务记录 apps/pink-stage/state/server.json，使用其中 url 或 control/stage URL 的 origin；没有服务记录时默认连接 http://127.0.0.1:18765。PINK_STAGE_URL 可以覆盖 origin，只接受 http/https 的 localhost、127.0.0.0/8 或 [::1]；禁止用户名、密码、额外路径、查询和 fragment。例如：

~~~sh
PINK_STAGE_URL=http://127.0.0.1:18765 electron .
~~~

capability key 按 PINK_STAGE_KEY、服务记录中同 origin 的 control/stage URL 查询参数、本地 apps/pink-stage/state/access-key.txt 的顺序读取，格式须为 48 位十六进制。缺失或记录不一致时拒绝启动。实际加载 /control?key=… 与 /stage?desktop=1&key=…；主进程不记录完整带 key 的 URL，preload 不读取文件。服务器不可用时会显示不含 key 的启动错误并退出；桌面壳不会另起服务、下载依赖或打开其他浏览器。

## 使用

- overlay 首次显示在主显示器工作区右下角，默认 360 × 620 DIP，距右下边缘 20 DIP；工作区较小时会缩小。
- 初始处于锁定状态：鼠标穿透、不可拖动、不可调整大小，也不抢焦点。
- 解锁后直接拖动人物或顶部“拖动”区移动原生窗口，四边与四角均有可见缩放把手；人物滚轮缩放或工具条−/+调整，与窗口边框大小分离。
- 人物顶部“锁定”、Esc或Ctrl+Alt+L恢复锁定穿透；托盘图标单击切换锁定，右键提供解锁和人物缩放菜单。锁定时工具条不接收鼠标，使用快捷键或托盘解锁。
- 编辑器在模型载入前初始化；overlay仅获得主进程严格验证的编辑IPC，不提供控制台完整能力。
- 坐标及尺寸会夹在目标显示器的工作区内；默认最小 160 × 240 DIP，显示器较小时以工作区为准。拔掉显示器或更改工作区后也会重新夹取。
- reset 恢复主显示器右下角默认尺寸、锁定并显示。位置、尺寸、人物缩放和锁定状态保存到本应用state/desktop/overlay-config.json，跨启动恢复并夹到当前工作区。
- 关闭 control 会退出整个桌面应用。关闭 overlay 会改为隐藏，可从 control 或显示快捷键恢复。

| 快捷键 | 行为 |
| --- | --- |
| Ctrl+Alt+L | 切换锁定 / 解锁 |
| Ctrl+Alt+H | 显示 / 恢复 overlay，不切换隐藏 |
| Ctrl+Alt+Q | 退出整个桌面应用 |
| Ctrl+Alt+1 | HandToChin（托腮） |
| Ctrl+Alt+2 | FingerHeart（比心） |
| Ctrl+Alt+3 | Wave（挥手） |
| Ctrl+Alt+0 | HandDown（放下手） |

若快捷键已被其他程序占用，应用继续运行。每个状态返回 shortcuts[action].registered，失败项同时列在 shortcutFailures 中；control 可显示失败并保留相应按钮。快捷键只在本进程存活时注册，退出时全部注销，不覆盖系统或其他应用已占用的组合。手势组合只在按下时通过 Node fetch 向固定本地 origin 的 /api/command 发送 {type:"motion", name:固定动作}，同时带 X-Pink-Key、Origin 与 JSON Content-Type，禁止重定向并设置超时；不打开相机、手机或音频。

主进程状态的 shortcuts 额外含 gesture1/gesture2/gesture3/gesture0，且单独提供 gestureShortcuts。当前 preload 的清理契约沿用 lock/show/quit 三项，因此手势注册失败的完整结果以本机运行诊断中的 globalShortcut / gestureShortcuts 为准；不要根据 control 页面缺少这些字段推断手势注册成功。

## control API 契约

仅可信 Electron control 顶层页面存在 window.pinkDesktop。普通浏览器、iframe 与 overlay 不暴露此 API，也不暴露 ipcRenderer、文件系统或通用 channel 发送接口。

| 方法 | 返回 / 效果 |
| --- | --- |
| getOverlayState() | 获取当前状态 |
| show() / hide() | 幂等显示 / 隐藏 |
| lock() / unlock() | 幂等锁定 / 解锁 |
| setBounds({x?, y?, width?, height?}) | 合并当前 bounds，再夹在目标工作区内 |
| reset() | 恢复默认位置、尺寸、锁定和显示 |
| quit() | 确认命令后退出 |
| onOverlayState(listener) | 订阅当前及后续状态，同步返回幂等 unsubscribe 函数 |

除订阅方法外，所有方法均返回 Promise<Result>：

~~~ts
type Result =
  | { ok: true; state: OverlayState }
  | { ok: false; error: { code: string; message: string } };

type OverlayState = {
  visible: boolean;
  locked: boolean;
  bounds: { x: number; y: number; width: number; height: number };
  shortcuts: Record<'lock' | 'show' | 'quit', {
    accelerator: string;
    registered: boolean;
  }>;
  shortcutFailures: Array<{ action: string; accelerator: string }>;
  platform: string;
};
~~~

setBounds 至少提供一个字段，且只允许 x/y/width/height。所有数值必须是绝对值不超过 1,000,000 的安全整数，width/height 必须大于零。坐标使用 Electron 的 DIP 而非物理像素；结果应以返回 state.bounds 为准。锁定禁止用户直接拖动 / resize，但 control 仍可通过 setBounds 调整位置。

~~~js
const desktop = window.pinkDesktop;
if (desktop) {
  const stop = desktop.onOverlayState((state) => {
    renderOverlayControls(state);
  });
  const result = await desktop.unlock();
  if (!result.ok) showDesktopError(result.error.message);
  // 页面组件卸载时：
  stop();
}
~~~

订阅回调只接收经过提取的状态对象，不接收 Electron event。多个订阅相互独立；最后一个订阅注销时会解除主进程订阅，页面卸载时会清理监听器。主进程每次命令和订阅均重新检查 BrowserWindow/webContents 身份、senderFrame 是主 frame、URL 是配置 origin 的 /control 路径；query 可承载 key 等页面参数，不参与路径权限判断。

## stage 拖拽条契约

stage 仅在 desktop=1 时渲染专用拖拽条，并给条元素设置 data-desktop-drag 属性。preload 只接收主进程单向状态，并在 html 元素上设置 data-pink-desktop-locked 与 data-pink-desktop-visible（值为 true/false 字符串）。主进程注入 CSS：解锁时拖拽条具有 -webkit-app-region: drag，锁定时为 no-drag。按钮、链接、输入框、contenteditable 和 data-desktop-no-drag 元素始终 no-drag。

可用 html[data-pink-desktop-locked="true"] 隐藏或弱化拖拽条；overlay 无权调用桌面控制命令。即使页面篡改属性，只会改变样式，主进程的鼠标穿透、可移动与 resize 设置仍按可信状态执行。

## 权限与本地状态

两个窗口均开启 contextIsolation 与 sandbox，关闭 nodeIntegration、worker/subframe Node 集成、webview 与不安全内容。导航限制在各自本地 origin 和角色路径，拒绝新窗口、外部链接跳转、webview、下载、整屏和任意其他窗口捕获请求，不调用 shell.openExternal。仅下述显式手机后摄窗口捕获有受限例外。

摄像头只允许配置 origin 的 /control 顶层页面请求视频；overlay、其他页面、音频 / 麦克风与其他权限均拒绝。桌面壳不调用 getUserMedia，不会在启动时自动打开摄像头；实际视频请求由 control 页面显式的用户操作发起。操作系统隐私设置仍可阻止摄像头使用。

Electron userData、sessionData、崩溃目录及日志隔离在 apps/pink-stage/state/desktop 内。桌面壳不注册开机启动、不修改系统浏览器、协议关联、防火墙或其他全局配置，也不会启动 Docker / WSL。

## 可选手机后摄窗口捕获

先由用户手动选择并启动手机后摄转发，让本机出现标题精确为 Phone Rear Camera - Xiaomi 12X 的窗口。桌面壳不会启动 scrcpy，不会连接或打开手机，也不会在启动、订阅或状态广播时枚举捕获来源。

用户点击 control 的“捕捉手机后摄窗口”按钮后，页面显式调用 getDisplayMedia。主进程仅接受可信 control 顶层 frame、有效 userGesture、videoRequested=true 且 audioRequested=false 的请求；overlay、iframe、缺失用户手势和任何音频请求均拒绝。页面可以请求：

~~~js
navigator.mediaDevices.getDisplayMedia({
  audio: false,
  video: { displaySurface: 'window' },
  monitorTypeSurfaces: 'exclude',
  selfBrowserSurface: 'exclude',
  systemAudio: 'exclude',
});
~~~

处理请求时仅执行 desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 }, fetchWindowIcons: false })，不获取缩略图或窗口图标。仅当唯一 window 来源的名称精确匹配上述标题时回传视频来源；没有匹配、出现多个同名窗口、枚举失败或 control 页面在等待中导航时均拒绝，不回退到整屏或其他窗口，不启用系统默认 picker。授予回调仅包含来源 id/name，不传递来源对象中的缩略图或图标；窗口来源清单、缩略图和音频不会发送给页面。display-capture 元权限同样只接受可信 control 顶层页面，最终来源授权仍由上述请求检查和精确标题匹配决定。

精确标题限制用于选择预期的本地转发窗口，不构成对窗口所属进程或手机硬件身份的认证。捕获开始后可以在 control 中停止，亦可关闭转发窗口。摄像头权限边界与麦克风禁用规则保持不变。

## 本机运行诊断

每次 overlay 状态广播会原子替换 apps/pink-stage/state/desktop/runtime-status.json；读取者应只读取最终 JSON，忽略短暂的同名 .tmp 文件。该文件只在实际运行桌面进程时生成，不是本次语法检查的产物。

字段包括 updatedAt、visible、locked、bounds、原生 isAlwaysOnTop/resizable、globalShortcut 的 accelerator/registered（含 gesture0/1/2/3）、独立 gestureShortcuts，以及 paths.control 与 paths.overlay。路径从两个 webContents.getURL() 中仅提取 pathname，绝不记录完整 URL、origin、query、capability key、窗口来源清单、截图、视频帧或人脸数据。globalShortcut.registered 使用 Electron 原生 isRegistered 读取，原生置顶和 resize 状态也直接读取窗口。

诊断文件用于只读核验最近一次广播时的实际状态；时间戳过旧不能证明桌面进程仍在运行。正常关闭时会刷新隐藏、窗口销毁与快捷键注销状态；异常终止可能保留旧记录。

## 游戏与录制边界

此 overlay 面向桌面应用、普通窗口和无边框窗口游戏。alwaysOnTop 是桌面窗口管理器的置顶请求，不保证覆盖游戏的 exclusive fullscreen。OBS 的游戏捕获、窗口捕获与显示器捕获采用不同路径，不能保证一定采到透明 overlay；使用前应在自己的系统和捕获方式上确认，或在 OBS 中单独添加本地 /stage 页面作为浏览器源。

本次开发只对两个 CommonJS 文件做 Node 语法检查，没有执行 Electron，也没有实际开启摄像头、浏览器或游戏进行功能验证。窗口透明、原生边缘 resize、置顶与捕获效果仍需要在目标桌面环境中人工确认。
