import { spawn } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const root = fileURLToPath(new URL('..', import.meta.url));
const app = resolve(root, 'apps/pink-stage');
const python = process.env.PINK_STAGE_PYTHON || 'python';
const env = { ...process.env, PYTHONDONTWRITEBYTECODE: '1' };
let service, serviceDone, record, state;
let activeTest;
let stopped;
function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, env, stdio: 'inherit', windowsHide: true, ...options });
    activeTest = child;
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (activeTest === child) activeTest = null;
      if (code === 0) resolve();
      else reject(new Error(command + ' exited with ' + (code ?? signal)));
    });
  });
}
async function cleanup() {
  if (stopped) return stopped;
  stopped = (async () => {
    if (activeTest && activeTest.exitCode === null) activeTest.kill();
    if (service && service.exitCode === null) {
      if (record) try {
        await fetch(record.url + '/api/shutdown', { method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: record.url,
            'X-Pink-Key': new URL(record.control).searchParams.get('key') },
          body: '{}', signal: AbortSignal.timeout(3000) });
      } catch {}
      await Promise.race([serviceDone, delay(2500)]);
      if (service.exitCode === null) { service.kill(); await serviceDone; }
    }
    if (state) await rm(state, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  })();
  return stopped;
}
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => {
  await cleanup(); process.exit(signal === 'SIGINT' ? 130 : 143);
});
try {
  if (Number(process.versions.node.split('.')[0]) < 24) throw new Error('Node.js 24+ is required.');
  await run(python, ['-c', 'import sys; assert sys.version_info >= (3, 12), "Python 3.12+ is required"']);
  const flags = process.argv.slice(2);
  if (flags.some(flag => flag !== '--python-only')) throw new Error('Unknown test option. Use --python-only to run only Python tests.');
  if (!flags.includes('--python-only')) {
    state = await mkdtemp(join(tmpdir(), 'vtuber-core-tests-'));
    const recordFile = resolve(state, 'server.json');
    service = spawn(process.execPath, [resolve(app, 'server.mjs')], {
      cwd: root, env: { ...env, PINK_STAGE_STATE_DIR: state, PINK_STAGE_PORT: '0', PINK_STAGE_ACCEPTANCE: '0' },
      stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
    });
    let output = '';
    const collect = chunk => { output = (output + chunk.toString()).slice(-8192); };
    service.stdout.on('data', collect); service.stderr.on('data', collect);
    let failure;
    serviceDone = new Promise(resolve => {
      service.once('error', error => { failure = error; resolve(); });
      service.once('exit', resolve);
    });
    for (let i = 0; i < 300; i++) {
      if (failure) throw failure;
      if (service.exitCode !== null) throw new Error('Test service exited: ' + output);
      try {
        const candidate = JSON.parse(await readFile(recordFile, 'utf8'));
        const health = await fetch(candidate.url + '/health', { signal: AbortSignal.timeout(1000) }).then(r => r.json());
        if (candidate.pid === service.pid && health.app === 'Pink Stage') { record = candidate; break; }
      } catch {}
      await delay(100);
    }
    if (!record) throw new Error('Test service startup timed out: ' + output);
    console.log('Isolated test service ready (normal mode, random port).');
    const files = (await readdir(resolve(app, 'tests'))).filter(file => file.endsWith('.test.mjs')).sort();
    await run(process.execPath, ['--test', '--test-concurrency=1', ...files.map(file => resolve(app, 'tests', file))], {
      env: { ...env, PINK_STAGE_TEST_SERVER_RECORD: recordFile },
    });
  }
  if (!flags.includes("--python-only")) {
    const releaseTests=(await readdir(resolve(root,"tests"))).filter(file=>file.endsWith(".test.mjs")).sort();
    if(releaseTests.length)await run(process.execPath,["--test","--test-concurrency=1",...releaseTests.map(file=>resolve(root,"tests",file))]);
  }
  await run(python, ['-B', '-m', 'unittest', 'discover', '-s', resolve(app, 'tests'), '-p', 'test_*.py', '-v']);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally { await cleanup(); }
