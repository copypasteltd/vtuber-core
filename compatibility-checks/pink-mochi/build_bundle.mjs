import { build } from 'esbuild';
import { readFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const source = resolve(here, '../../tools/Mochi2D');
const target = resolve(here, 'web/lib');
mkdirSync(target, { recursive: true });
const license = readFileSync(resolve(source, 'LICENSE'), 'utf8');
const banner = '/*! Mochi2D 0.24.1 | MIT | waifucave | third-party notices included alongside this bundle */\n' + '/* ' + license.replaceAll('*/', '* /') + ' */';
for (const [name, entry, platform] of [['mochi2d', 'src/lib/index.ts', 'browser'], ['headless', 'src/lib/headless.ts', 'neutral']]) {
  await build({ absWorkingDir: source, entryPoints: [entry], outfile: resolve(target, name+'.js'), bundle: true, format: 'esm', platform, target: 'es2022', legalComments:'eof', sourcemap:true, nodePaths:[resolve(here,'node_modules')], define:{__MOCHI2D_VERSION__:JSON.stringify('0.24.1')}, banner:{js:banner}, logLevel:'info' });
}
console.log('Built isolated browser and headless test bundles.');
