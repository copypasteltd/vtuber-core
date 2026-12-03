import { cp, mkdir, readFile, writeFile, readdir, stat, rm, rename, access } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { resolve, relative, dirname, basename, sep, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../..', import.meta.url));
const options = { version: '', output: 'dist', force: false, zip: true };
for (let i = 2; i < process.argv.length; i++) {
  const arg = process.argv[i];
  if (arg === '--version' || arg === '--output') options[arg.slice(2)] = process.argv[++i];
  else if (arg === '--force') options.force = true;
  else if (arg === '--no-zip') options.zip = false;
  else throw new Error('Unknown option: ' + arg);
}
if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('Build on native Windows x64.');
if (!/^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/.test(options.version)) throw new Error('--version semver required');
const output = resolve(root, options.output);
const dist = resolve(root, 'dist');
if (output !== dist && !output.startsWith(dist + sep)) throw new Error('--output must be inside ignored dist/');
const name = 'VTuber-Core-' + options.version + '-windows-x64';
const target = resolve(output, name);
const zip = resolve(output, name + '.zip');
const cache = resolve(dist, '.runtime-cache');
const app = resolve(target, 'resources/app');
const sourceApp = resolve(root, 'apps/pink-stage');
async function exists(file) { try { await access(file); return true; } catch { return false; } }
for (const file of [target, zip, resolve(output,'SHA256SUMS')]) {
  if (await exists(file)) {
    if (!options.force) throw new Error('Output exists; use --force for explicit replacement: ' + relative(root, file));
    // Only exact version-owned paths below ignored output can be replaced.
    await rm(file, { recursive: true, force: true, maxRetries: 4 });
  }
}
function run(command, args) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', windowsHide: true,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined, PYTHONDONTWRITEBYTECODE: '1' } });
  if (result.error || result.status !== 0) throw result.error || new Error(command + ' failed: ' + result.status);
}
async function hash(file) {
  const result = createHash('sha256');
  for await (const chunk of createReadStream(file)) result.update(chunk);
  return result.digest('hex');
}
async function copy(from, to = from) {
  await mkdir(dirname(resolve(app,to)), { recursive: true });
  await cp(resolve(root,from), resolve(app,to), { recursive: true, dereference: true,
    filter: file => !file.endsWith('.map') && !file.includes(sep+'__pycache__'+sep) });
}
await mkdir(output,{recursive:true});
await mkdir(cache,{recursive:true});
const lock = JSON.parse(await readFile(resolve(root,'scripts/release/runtime-lock.json'),'utf8'));
async function download(item) {
  const file = resolve(cache,item.file);
  if (!await exists(file)) {
    const response = await fetch(item.url,{signal:AbortSignal.timeout(180000)});
    if (!response.ok || !response.url.startsWith('https://')) throw new Error('HTTPS download failed: '+item.file);
    const data = Buffer.from(await response.arrayBuffer());
    if (createHash('sha256').update(data).digest('hex') !== item.sha256) throw new Error('Download SHA mismatch: '+item.file);
    await writeFile(file,data,{flag:'wx'});
  }
  if (await hash(file) !== item.sha256) throw new Error('Cached SHA mismatch: '+item.file);
  return file;
}
for (const item of lock.runtimes) await download(item);
await download({...lock.mediaPipeLicense, file:'MediaPipe-LICENSE.txt'});
const electron = resolve(sourceApp,'node_modules/electron/dist');
if ((await readFile(resolve(electron,'version'),'utf8')).trim() !== '45.6.0') throw new Error('Electron45.6.0 is required');
await cp(electron,target,{recursive:true,dereference:true});
await rename(resolve(target,'electron.exe'),resolve(target,'VTuber Core.exe'));
await rm(resolve(target,'resources/default_app.asar'),{force:true});
await mkdir(app,{recursive:true});
await copy('portable');
await writeFile(resolve(app,'package.json'),JSON.stringify({name:'vtuber-core',productName:'VTuber Core',version:options.version,private:true,type:'module',main:'portable/bootstrap.cjs'},null,2)+'\n');
for (const entry of await readdir(sourceApp,{withFileTypes:true})) {
  if (entry.isFile() && (/\.(mjs|py)$/.test(entry.name) || ['LICENSE','package.json','requirements.txt'].includes(entry.name))) await copy('apps/pink-stage/'+entry.name);
}
await copy('apps/pink-stage/web');
await copy('apps/pink-stage/desktop');
await copy('models/PinkSakura/examples/pink-sakura');
for (const file of ['mochi2d.js','headless.js','LICENSE','THIRD_PARTY_NOTICES.md']) await copy('compatibility-checks/pink-mochi/web/lib/'+file);
for (const file of ['LICENSE','THIRD_PARTY_NOTICES.md','README.md','README.zh-CN.md','CHANGELOG.md']) {
  if (await exists(resolve(root,file))) await copy(file);
}
const face = resolve(sourceApp,'assets/face_landmarker.task');
if (await hash(face) !== '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff') throw new Error('Face task SHA256 mismatch');
await copy('apps/pink-stage/assets/face_landmarker.task');
const vendor = 'apps/pink-stage/node_modules/@mediapipe/tasks-vision';
const vendorMeta = JSON.parse(await readFile(resolve(root,vendor,'package.json'),'utf8'));
if (vendorMeta.version !== '1.2.3') throw new Error('MediaPipe1.2.3 is required');
for (const file of ['package.json','vision_bundle.js','vision_bundle.mjs','vision_bundle.cjs','wasm/vision_wasm_internal.js','wasm/vision_wasm_internal.wasm','wasm/vision_wasm_module_internal.js','wasm/vision_wasm_module_internal.wasm']) await copy(vendor+'/'+file);
const python = resolve(app,'runtime/python');
run('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',resolve(root,'scripts/release/extract.ps1'),'-Archive',resolve(cache,lock.runtimes[0].file),'-Destination',python]);
await mkdir(resolve(python,'Lib/site-packages'),{recursive:true});
run(resolve(python,'python.exe'),['-c','import zipfile,sys; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])',resolve(cache,lock.runtimes[1].file),resolve(python,'Lib/site-packages')]);
await writeFile(resolve(python,'python312._pth'),'python312.zip\n.\nLib/site-packages\nimport site\n');
await writeFile(resolve(python,'Lib/site-packages/sitecustomize.py'),'import sys\nsys.dont_write_bytecode = True\n');
run(resolve(python,'python.exe'),['-I','-B','-c','import PIL,sys; from PIL import Image; assert PIL.__version__ == "12.3.0"; assert sys.version_info[:3] == (3,12,10); print("Bundled Python/Pillow verified")']);
await mkdir(resolve(app,'licenses'),{recursive:true});
await cp(resolve(python,'LICENSE.txt'),resolve(app,'licenses/Python-LICENSE.txt'));
await cp(resolve(cache,'MediaPipe-LICENSE.txt'),resolve(app,'licenses/MediaPipe-LICENSE.txt'));
await cp(resolve(cache,'MediaPipe-LICENSE.txt'),resolve(app,vendor,'LICENSE'));
await cp(resolve(target,'LICENSE'),resolve(app,'licenses/Electron-LICENSE.txt'));
await cp(resolve(target,'LICENSES.chromium.html'),resolve(app,'licenses/Electron-Chromium-LICENSES.html'));
const pillowLicense = resolve(python,'Lib/site-packages/pillow-12.3.0.dist-info/licenses');
await cp(pillowLicense,resolve(app,'licenses/Pillow'),{recursive:true});
run(resolve(python,"python.exe"),["-I","-B",resolve(root,"scripts/release/set-windows-icon.py"),"--exe",resolve(target,"VTuber Core.exe"),"--icon",resolve(app,"apps/pink-stage/desktop/app.ico")]);
const notice = '# VTuber Core portable third-party notices\n\nVTuber Core integration: MIT (resources/app/LICENSE). Pink Sakura original model: CC BY 4.0; original attribution and license remain in resources/app/models/PinkSakura/examples/pink-sakura. Mochi2D renderer: MIT and upstream third-party notices in resources/app/compatibility-checks/pink-mochi/web/lib. Electron45.6.0: MIT plus Chromium notices; Python3.12.10: PSF license; Pillow12.3.0: HPND plus wheel bundled-library notices; MediaPipe Tasks Vision1.2.3 and pinned face task: Apache-2.0. Full legal texts are copied under resources/app/licenses and alongside components.\n\nPhone ADB/scrcpy are optional external user-installed tools, not bundled. No Cubism Core SDK is bundled. This is an unsigned distribution; no publisher signing claim is made.\n';
await writeFile(resolve(target,'THIRD_PARTY_NOTICES.txt'),notice);
await writeFile(resolve(target,'START-HERE.txt'),'VTuber Core '+options.version+' - Windows x64 portable\n\nExtract the entire ZIP, then open VTuber Core.exe. No separately installed Node.js or Python is required. Keep the resources folder next to the EXE.\n\nDefault private local state: %LOCALAPPDATA%/VTuberCore. The local service binds only 127.0.0.1 on a random port and closes with the app. Camera starts OFF and requires an explicit click; microphone is disabled. Webcam tracking, overlay and local model import have bundled offline runtimes/assets. Optional phone input requires external ADB/scrcpy.\n\nUnsigned Windows build: SmartScreen may warn that the publisher is unknown. This package is not code-signed. Check SHA256SUMS from the release before running.\n\nSource, runtime sources, hashes and license paths: release-manifest.json; THIRD_PARTY_NOTICES.txt.\n');
async function inventory(folder,prefix='') {
  const rows=[];
  for (const entry of (await readdir(folder,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))) {
    const rel = prefix ? prefix+'/'+entry.name : entry.name;
    const file = resolve(folder,entry.name);
    if (entry.isSymbolicLink()) throw new Error('Release symlink forbidden: '+rel);
    if (/(^|\/)(state|\.env|\.git|__pycache__)(\/|$)|access-key|server\.json|phone.*serial/i.test(rel)) throw new Error('Private/local artifact forbidden: '+rel);
    if (entry.isDirectory()) rows.push(...await inventory(file,rel));
    else rows.push({path:rel,bytes:(await stat(file)).size,sha256:await hash(file)});
  }
  return rows;
}
const files = await inventory(target);
const manifest = {schema:1,product:'VTuber Core',version:options.version,platform:'windows',arch:'x64',signed:false,
  entry:'VTuber Core.exe',branding:{icon:'resources/app/apps/pink-stage/desktop/app.ico',source:'resources/app/apps/pink-stage/desktop/tray.png',embeddedExecutableIcon:true,windowIcon:true,appUserModelId:'copypasteltd.VTuberCore'},source:'https://github.com/copypasteltd/vtuber-core',
  runtimes:[{name:'electron',version:'45.6.0',source:'https://github.com/electron/electron/releases/tag/v45.6.0',license:'resources/app/licenses/Electron-LICENSE.txt'},...lock.runtimes.map(x=>({...x,licensePath:x.name==='python'?'resources/app/licenses/Python-LICENSE.txt':'resources/app/licenses/Pillow'}))],
  assets:[{name:'MediaPipe Tasks Vision',version:'1.2.3',source:'https://www.npmjs.com/package/@mediapipe/tasks-vision/v/1.2.3',license:'resources/app/licenses/MediaPipe-LICENSE.txt'},
    {name:'face_landmarker',source:'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',sha256:'64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff',license:'Apache-2.0'},
    {name:'Pink Sakura',license:'CC-BY-4.0',source:'resources/app/models/PinkSakura/examples/pink-sakura/ATTRIBUTION.md'},
    {name:'Mochi2D',license:'MIT',source:'resources/app/compatibility-checks/pink-mochi/web/lib/THIRD_PARTY_NOTICES.md'}],files};
await writeFile(resolve(target,'release-manifest.json'),JSON.stringify(manifest,null,2)+'\n');
if (options.zip) {
  run(resolve(python,'python.exe'),[resolve(root,'scripts/release/zip.py'),target,zip]);
  await writeFile(resolve(output,'SHA256SUMS'),await hash(zip)+'  '+basename(zip)+'\n');
}
console.log(JSON.stringify({directory:relative(root,target).replaceAll('\\','/'),zip:options.zip?relative(root,zip).replaceAll('\\','/'):null,files:files.length,bytes:files.reduce((n,x)=>n+x.bytes,0)},null,2));
