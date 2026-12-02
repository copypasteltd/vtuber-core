# VTuber Core repository collaboration

- Work in this repository; keep original upstream model and renderer attribution intact.
- Do not invoke Docker, WSL or other virtualization. Use native Node/Python/Windows tools.
- Never commit state directories, access keys, credentials, camera pixels/recordings, phone serials, imported private models or machine-specific absolute paths.
- Camera/microphone rules: camera starts only after explicit user action; microphone is disabled. Synthetic fixtures are not evidence of physical-camera performance.
- Preserve the MIT integration / CC BY 4.0 Pink Sakura / upstream renderer boundaries. Runtime optimization must not rewrite distributed model originals.
- Every user-visible change needs a matching English and Chinese entry under [Unreleased] in CHANGELOG.md; update both READMEs when behavior/setup changes.
- Run npm test and the Python package tests before committing. Run applicable native desktop checks for overlay/lifecycle changes; state exact verification limits.
- Commit scoped changes with a clear conventional subject. The user authorized ongoing pushes to git@github.com:copypasteltd/vtuber-core.git: push validated commits after completing each authorized task. Do not force-push or rewrite remote history.
- Before any push inspect git diff --cached, run npm run audit:public when available, and exclude secrets/local state. Do not create credentials in this repository.
- Close any task-created browser tabs after verification. Keep only the intended normal running studio service after native checks.
- Do not claim Cubism Core parity, third-party model compatibility, long-game stability or OBS encoding unless that scope was actually measured.
