import { spawn } from 'node:child_process';
import { readFile, access, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const root = fileURLToPath(new URL('.', import.meta.url));
const state = resolve(process.env.PINK_STAGE_STATE_DIR || resolve(root, 'state'));
const relativeExecutable = process.platform === 'win32' ? 'electron.exe'
  : process.platform === 'darwin' ? 'Electron.app/Contents/MacOS/Electron' : 'electron';
const executable = resolve(root, 'node_modules/electron/dist', relativeExecutable);
let service;
let desktop;
let record;
let serviceDone;
let stopping;

async function stop() {
  if (stopping) return stopping;
  stopping = (async () => {
    if (desktop && desktop.exitCode === null) desktop.kill();
    if (!service || service.exitCode !== null) return;
    if (record) {
      try {
        await fetch(record.url + '/api/shutdown', { method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: record.url,
            'X-Pink-Key': new URL(record.control).searchParams.get('key') },
          body: '{}', signal: AbortSignal.timeout(4000) });
      } catch {}
    }
    await Promise.race([serviceDone, delay(3000)]);
    if (service.exitCode === null) {
      service.kill();
      await serviceDone;
    }
  })();
  return stopping;
}
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => {
  await stop();
  process.exit(signal === 'SIGINT' ? 130 : 143);
});

try {
  if (Number(process.versions.node.split('.')[0]) < 24) throw new Error('Node.js 24+ is required.');
  await access(executable).catch(() => { throw new Error('Local Electron is missing; run npm run setup first.'); });
  await mkdir(state, { recursive: true });
  try {
    record = JSON.parse(await readFile(resolve(state, 'server.json'), 'utf8'));
    const origin = new URL(record.url);
    if (origin.protocol !== 'http:' || origin.hostname !== '127.0.0.1') throw new Error('Unexpected origin');
    const health = await fetch(record.url + '/health', { signal: AbortSignal.timeout(1500) }).then(r => r.json());
    if (health.app !== 'Pink Stage') throw new Error('Unexpected service');
  } catch { record = null; }
  if (!record) {
    service = spawn(process.execPath, [resolve(root, 'server.mjs')], {
      cwd: root, env: { ...process.env, PINK_STAGE_STATE_DIR: state }, stdio: 'inherit', windowsHide: true,
    });
    let failure;
    serviceDone = new Promise(resolve => {
      service.once('error', error => { failure = error; resolve(); });
      service.once('exit', resolve);
    });
    for (let i = 0; i < 200; i++) {
      if (failure) throw failure;
      if (service.exitCode !== null) throw new Error('Pink Stage service exited during startup.');
      try {
        const candidate = JSON.parse(await readFile(resolve(state, 'server.json'), 'utf8'));
        if (candidate.pid === service.pid) {
          const health = await fetch(candidate.url + '/health', { signal: AbortSignal.timeout(500) }).then(r => r.json());
          if (health.app === 'Pink Stage') { record = candidate; break; }
        }
      } catch {}
      await delay(100);
    }
    if (!record) throw new Error('Pink Stage service startup timed out.');
  }
  const env = { ...process.env, PINK_STAGE_URL: record.url, PINK_STAGE_STATE_DIR: state };
  delete env.ELECTRON_RUN_AS_NODE;
  desktop = spawn(executable, [root, ...process.argv.slice(2)], { cwd: root, env, stdio: 'inherit' });
  process.exitCode = await new Promise((resolve, reject) => {
    desktop.once('error', reject);
    desktop.once('exit', code => resolve(code ?? 1));
  });
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally { await stop(); }
