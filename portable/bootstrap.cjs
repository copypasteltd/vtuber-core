"use strict";
// One Electron main process owns the local service and the existing desktop shell.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const LOCK = Symbol.for('vtuber-core.portable.single-instance-lock');
function stateDirectory(env = process.env) {
  if (env.PINK_STAGE_STATE_DIR) return path.resolve(env.PINK_STAGE_STATE_DIR);
  return path.join(env.LOCALAPPDATA || path.join(require('node:os').homedir(), 'AppData', 'Local'), 'VTuberCore');
}
function environment(root, state, inherited = process.env) {
  const env = { ...inherited };
  // Do not inherit developer test hooks, phone serials, runtime injection or old URLs.
  for (const name of Object.keys(env)) {
    if (/^(PINK_STAGE_|ELECTRON_|NODE_OPTIONS$|NODE_PATH$|PYTHONPATH$|PYTHONHOME$)/.test(name)) delete env[name];
  }
  return { ...env, PINK_STAGE_STATE_DIR: state, PINK_STAGE_PORT: '0',
    PINK_STAGE_PYTHON: path.join(root, 'runtime', 'python', 'python.exe'),
    PYTHONDONTWRITEBYTECODE: '1' };
}
async function waitForService(child, state, timeout = 30000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode) throw new Error('Local service exited before startup');
    try {
      const record = JSON.parse(fs.readFileSync(path.join(state, 'server.json'), 'utf8'));
      const url = new URL(record.url);
      if (record.pid === child.pid && url.protocol === 'http:' && url.hostname === '127.0.0.1' && url.port && url.pathname === '/' && !url.search && !url.hash && !url.username && !url.password) {
        const health = await fetch(url.origin + '/health', { signal: AbortSignal.timeout(1000) }).then(r => r.json());
        if (health.app === 'Pink Stage') return record;
      }
    } catch {}
    await delay(80);
  }
  throw new Error('Local service startup timed out');
}
async function launch() {
  const { app, dialog } = require('electron');
  const root = path.resolve(__dirname, '..');
  const state = stateDirectory();
  fs.mkdirSync(path.join(state, 'desktop'), { recursive: true });
  app.setName('VTuber Core');
  app.setPath('userData', path.join(state, 'desktop'));
  // Lock before spawning, not after health: a second click must never launch a server.
  if (!app.requestSingleInstanceLock()) { app.exit(0); return; }
  process[LOCK] = true;
  if (process.argv.includes('--pink-stage-quit')) { app.exit(0); return; }
  const env = environment(root, state);
  for (const name of Object.keys(process.env)) {
    if (/^(PINK_STAGE_|ELECTRON_|NODE_OPTIONS$|NODE_PATH$|PYTHONPATH$|PYTHONHOME$)/.test(name) && !['PINK_STAGE_PORTABLE_SMOKE', 'PINK_STAGE_PORTABLE_SMOKE_HOLD'].includes(name)) delete process.env[name];
  }
  Object.assign(process.env, env);
  const service = spawn(process.execPath, [path.join(__dirname, 'service-child.cjs')], {
    cwd: root, env: { ...env, ELECTRON_RUN_AS_NODE: '1' },
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'], windowsHide: true,
  });
  let stopping = false, stopped, record;
  const exited = new Promise(resolve => { service.once('exit', resolve); service.once('error', resolve); });
  async function shutdown() {
    if (stopped) return stopped;
    stopping = true;
    stopped = (async () => {
      if (service.connected) service.send({ type: 'vtuber-core:shutdown' }, () => {});
      await Promise.race([exited, delay(3500)]);
      if (service.exitCode === null && !service.signalCode) service.kill();
      await Promise.race([exited, delay(1000)]);
    })();
    return stopped;
  }
  app.on('before-quit', event => {
    if (stopping) return;
    event.preventDefault();
    shutdown().finally(() => app.quit());
  });
  app.on('will-quit', () => { if (service.connected) service.disconnect(); });
  process.once('exit', () => { if (service.connected) service.disconnect(); });
  service.once('error', () => { if (!stopping) { shutdown().finally(() => app.exit(1)); } });
  service.once('exit', () => {
    if (!stopping) {
      dialog.showErrorBox('VTuber Core', 'The local service stopped. Close and reopen VTuber Core.');
      app.quit();
    }
  });
  try {
    record = await waitForService(service, state);
    process.env.PINK_STAGE_URL = record.url;
    // Renderer processes inherit GUI mode, never ELECTRON_RUN_AS_NODE.
    require(path.join(root, 'apps', 'pink-stage', 'desktop', 'main.cjs'));
    if (process.env.PINK_STAGE_PORTABLE_SMOKE === '1') {
      const { BrowserWindow } = require('electron');
      await app.whenReady();
      for (let i = 0; i < 150; i++) {
        if (BrowserWindow.getAllWindows().length >= 2 && BrowserWindow.getAllWindows().every(w => !w.webContents.isLoading())) break;
        await delay(100);
      }
      const key = new URL(record.control).searchParams.get('key');
      const headers = { 'X-Pink-Key': key, Origin: record.url };
      let status, phone;
      for (let i = 0; i < 900; i++) {
        status = await fetch(record.url + '/api/state', { headers }).then(r => r.json());
        phone = await fetch(record.url + '/api/phone/status', { headers }).then(r => r.json());
        if (status.stageReports?.desktop?.phase === 'ready') break;
        await delay(100);
      }
      const windows = BrowserWindow.getAllWindows();
      const ready = status?.stageReports?.desktop?.phase === 'ready' && status?.stageReports?.desktop?.parameters === 41;
      const cameraStopped = status?.tracking?.status === 'stopped' && phone?.running === false;
      const result = { ok: windows.length >= 2 && ready && cameraStopped, windows: windows.length,
        modelReady: ready, cameraStopped, phoneRunning: phone?.running,
        servicePid: service.pid, appPid: process.pid, url: record.url,
        bundledPython: fs.existsSync(env.PINK_STAGE_PYTHON), electron: process.versions.electron,
        node: process.versions.node, runAsNode: Boolean(process.env.ELECTRON_RUN_AS_NODE) };
      fs.writeFileSync(path.join(state, 'portable-smoke.json'), JSON.stringify(result, null, 2));
      if (process.env.PINK_STAGE_PORTABLE_SMOKE_HOLD !== '1') app.quit();
    }
  } catch {
    await shutdown();
    dialog.showErrorBox('VTuber Core', 'Cannot start the bundled local service. Extract the entire ZIP to a writable folder, then try again.');
    app.exit(1);
  }
}
module.exports = { stateDirectory, environment, waitForService, launch, LOCK };
if (require.main === module) launch();
