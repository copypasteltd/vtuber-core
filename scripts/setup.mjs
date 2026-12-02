import { spawnSync } from 'node:child_process';
import { access, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const app = resolve(root, 'apps/pink-stage');
const flags = new Set(process.argv.slice(2));
const allowed = new Set(['--help', '--skip-node-deps', '--skip-python-deps', '--skip-face-model', '--skip-electron', '--package-manager=auto', '--package-manager=npm', '--package-manager=pnpm']);
for (const flag of flags) if (!allowed.has(flag)) throw new Error('Unknown setup option: ' + flag);
if (flags.has('--help')) {
  console.log('Setup requires Node.js 24+ and Python 3.12+. Default: install pinned npm dependencies, Pillow and verified face model.');
  console.log('Options: --skip-node-deps --skip-python-deps --skip-face-model --skip-electron --package-manager=auto|npm|pnpm');
  console.log('PINK_STAGE_PYTHON selects Python (default python). ADB and scrcpy are optional, user-installed phone tools.');
  console.log('Setup never starts a camera, GUI or recording.');
  process.exit(0);
}
function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: app, stdio: 'inherit', windowsHide: true, ...options });
  if (result.error) throw new Error('Cannot run ' + command + ': ' + result.error.message);
  if (result.status !== 0) throw new Error(command + ' exited with ' + result.status);
  return result;
}
function manager(name) {
  const cli = process.env.npm_execpath;
  if (cli && cli.toLowerCase().includes(name)) return { command: process.execPath, prefix: [cli], shell: false };
  const command = process.platform === 'win32' ? name + '.cmd' : name;
  const shell = process.platform === 'win32';
  const result = spawnSync(command, ['--version'], { stdio: 'ignore', shell, windowsHide: true });
  return result.status === 0 ? { command, prefix: [], shell } : null;
}
try {
  if (Number(process.versions.node.split('.')[0]) < 24) throw new Error('Node.js 24+ is required.');
  const python = process.env.PINK_STAGE_PYTHON || 'python';
  run(python, ['-c', 'import sys; assert sys.version_info >= (3, 12), "Python 3.12+ is required"']);
  if (!flags.has('--skip-node-deps')) {
    const selected = [...flags].find(flag => flag.startsWith('--package-manager='))?.split('=')[1] || 'auto';
    const npm = selected !== 'pnpm' ? manager('npm') : null;
    const pnpm = !npm && selected !== 'npm' ? manager('pnpm') : null;
    const tool = npm || pnpm;
    if (!tool) throw new Error('npm or pnpm is required on PATH.');
    // Install package metadata first; invoke the pinned Electron installer explicitly.
    const args = npm ? ['ci', '--ignore-scripts', '--no-audit', '--no-fund']
      : ['install', '--frozen-lockfile', '--ignore-scripts'];
    run(tool.command, [...tool.prefix, ...args], { shell: tool.shell });
    if (!flags.has('--skip-electron')) run(process.execPath, [resolve(app, 'node_modules/electron/install.js')]);
    const pkg = JSON.parse(await readFile(resolve(app, 'node_modules/@mediapipe/tasks-vision/package.json'), 'utf8'));
    if (pkg.version !== '1.2.3') throw new Error('MediaPipe version mismatch.');
  }
  if (!flags.has('--skip-python-deps')) run(python, ['-m', 'pip', 'install', '--disable-pip-version-check', '-r', resolve(app, 'requirements.txt')]);
  if (!flags.has('--skip-face-model')) run(python, [resolve(app, 'download-face-model.py')]);
  if (!flags.has('--skip-node-deps') && !flags.has('--skip-electron')) {
    const executable = process.platform === 'win32' ? 'electron.exe'
      : process.platform === 'darwin' ? 'Electron.app/Contents/MacOS/Electron' : 'electron';
    await access(resolve(app, 'node_modules/electron/dist', executable));
  }
  console.log('VTuber Core setup complete. Start service: npm start; desktop: npm run desktop; checks: npm test.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
