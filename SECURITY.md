# Security and privacy / 安全与隐私

The studio binds to loopback and uses a local capability token. Treat control/OBS URLs as secrets. Do not expose the service through a tunnel or public bind without designing authentication and transport separately. / 服务仅监听回环，控制与OBS地址包含本机访问凭据，不要公开。

Camera input starts only after a user action. Processing stays local; microphone access is denied; raw frames are kept in bounded memory and not recorded by default. / 相机显式启动，本机推理，默认不录制、不采集麦克风。

Model ZIP input is untrusted: path traversal, symlinks, executable types, excessive sizes, ambiguous entries and unsupported resource references are rejected. Validation is structural and does not establish full Cubism Core parity or licence rights. / 模型校验不等于官方运行时等价或作者许可核验。

For a suspected vulnerability, use the repository Security reporting channel if enabled, or contact the maintainers privately before posting sensitive reproduction details. Never include access keys, personal video, phone identifiers or imported proprietary models in a public issue. / 请私下报告敏感细节，公开issue不要含密钥、个人视频或私有模型。
