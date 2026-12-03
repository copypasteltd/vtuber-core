import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, readFile, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
const require = createRequire(import.meta.url);
const { stateDirectory, environment, LOCK } = require('../portable/bootstrap.cjs');
test('portable state is private LocalAppData by default with explicit isolated override', () => {
  assert.equal(stateDirectory({LOCALAPPDATA:resolve('local-app-data')}),join(resolve('local-app-data'),'VTuberCore'));
  assert.equal(stateDirectory({PINK_STAGE_STATE_DIR:'isolated-state'}),resolve('isolated-state'));
  assert.equal(LOCK,Symbol.for('vtuber-core.portable.single-instance-lock'));
});
test('portable child has random port, bundled Python and no inherited startup/device hooks', () => {
  const root = resolve('package');
  const env = environment(root,resolve('state'),{PATH:'safe-path',PINK_STAGE_URL:'http://remote.invalid',PINK_STAGE_PORT:'18765',PINK_STAGE_PHONE_SERIAL:'not-a-real-device',PINK_STAGE_ACCEPTANCE:'1',NODE_OPTIONS:'bad',PYTHONPATH:'bad',ELECTRON_RUN_AS_NODE:'1'});
  assert.equal(env.PINK_STAGE_PORT,'0');
  assert.equal(env.PINK_STAGE_PYTHON,join(root,'runtime','python','python.exe'));
  assert.equal(env.PATH,'safe-path');
  for (const key of ['PINK_STAGE_URL','PINK_STAGE_PHONE_SERIAL','PINK_STAGE_ACCEPTANCE','NODE_OPTIONS','PYTHONPATH','ELECTRON_RUN_AS_NODE']) assert.equal(env[key],undefined);
});
const packageDir = process.env.VTUBER_PORTABLE_DIR && resolve(process.env.VTUBER_PORTABLE_DIR);
function alive(pid) { try { process.kill(pid,0); return true; } catch { return false; } }
async function waitUntil(action,timeout=105000) {
  const end = Date.now()+timeout;
  while (Date.now()<end) { try { const value = await action(); if(value) return value; } catch {} await delay(100); }
  throw new Error('Portable check timed out');
}
test('unpacked Windows portable launches offline, locks early and cleans owned service', { skip:process.platform!=='win32'||!packageDir,timeout:270000 }, async () => {
  const executable = join(packageDir,'VTuber Core.exe');
  const python = join(packageDir,'resources/app/runtime/python/python.exe');
  await access(executable); await access(python);
  const state = await mkdtemp(join(tmpdir(),'vtuber-portable-check-'));
  const original = await fetch('http://127.0.0.1:18765/health',{signal:AbortSignal.timeout(600)}).then(r=>r.status).catch(()=>null);
  const baseEnv = {...process.env,PATH:join(process.env.SystemRoot || 'C:/Windows','System32') + ';' + (process.env.SystemRoot || 'C:/Windows'),PINK_STAGE_STATE_DIR:state,PINK_STAGE_PORTABLE_SMOKE:'1',PINK_STAGE_PORTABLE_SMOKE_HOLD:'1',ELECTRON_RUN_AS_NODE:undefined,NODE_OPTIONS:undefined};
  let main, serverPid, origin;
  function launch(args=[]) { return spawn(executable,args,{env:baseEnv,stdio:'ignore',windowsHide:true}); }
  async function stop() {
    if (main && alive(main.pid)) {
      const quit = launch(['--pink-stage-quit']);
      await new Promise(resolve => { quit.once('exit',resolve); quit.once('error',resolve); });
      await waitUntil(()=>!alive(main.pid),15000).catch(()=>main.kill());
    }
    if(serverPid) await waitUntil(()=>!alive(serverPid),10000);
  }
  try {
    const checked = spawnSync(python,['-I','-B','-c','import PIL,sys; from PIL import Image; assert PIL.__version__ == "12.3.0"; print(sys.version_info[:3])'],{encoding:'utf8',windowsHide:true});
    assert.equal(checked.status,0,checked.stderr);
    main = launch();
    const smoke = await waitUntil(async()=>JSON.parse(await readFile(join(state,'portable-smoke.json'),'utf8')));
    assert.equal(smoke.ok,true); assert.equal(smoke.modelReady,true); assert.equal(smoke.cameraStopped,true); assert.equal(smoke.phoneRunning,false); assert.equal(smoke.windows,2); assert.equal(smoke.runAsNode,false); assert.equal(smoke.bundledPython,true);
    assert.equal(smoke.electron,'45.6.0'); assert.equal(smoke.appPid,main.pid);
    const iconCheck=spawnSync(python,["-I","-B",resolve("scripts/release/check-window-icon.py"),"--pid",String(main.pid),"--icon",join(packageDir,"resources/app/apps/pink-stage/desktop/app.ico")],{encoding:"utf8",windowsHide:true});
    assert.equal(iconCheck.status,0,iconCheck.stdout+iconCheck.stderr);
    const nativeIcon=JSON.parse(iconCheck.stdout);assert.equal(nativeIcon.matched,true);assert.ok(nativeIcon.matchingWindows>=1);
    console.log("Portable icon evidence: "+iconCheck.stdout.trim());
    serverPid = smoke.servicePid; origin = smoke.url;
    assert.notEqual(new URL(origin).port,'18765');
    const record = JSON.parse(await readFile(join(state,'server.json'),'utf8'));
    const headers = {'X-Pink-Key':new URL(record.control).searchParams.get('key'),Origin:origin};
    const status = await fetch(origin+'/api/state',{headers}).then(r=>r.json());
    assert.equal(status.tracking.status,'stopped');
    for (const asset of ['/control','/stage','/vendor/vision_bundle.js','/vendor/wasm/vision_wasm_internal.wasm','/assets/face_landmarker.task']) {
      const response = await fetch(origin+asset); assert.equal(response.status,200,asset); await response.body?.cancel();
    }
    const second = launch();
    const secondCode = await new Promise(resolve=>{second.once('exit',resolve);second.once('error',()=>resolve(-1));});
    assert.equal(secondCode,0);
    assert.equal(JSON.parse(await readFile(join(state,'server.json'),'utf8')).pid,serverPid,'second launch must not spawn/replace service');
    await stop();
    assert.equal(await fetch(origin+'/health',{signal:AbortSignal.timeout(700)}).then(()=>true).catch(()=>false),false);
    console.log('Portable native evidence: two windows, random port, bundled Python/Pillow, second-instance no spawn, graceful scoped shutdown.');
    // New state avoids reusing a first-run capability and proves parent crash cleanup.
    await rm(join(state,'portable-smoke.json'));
    main = launch();
    const again = await waitUntil(async()=>{const result=JSON.parse(await readFile(join(state,'portable-smoke.json'),'utf8'));return result.appPid===main.pid&&result;});
    serverPid=again.servicePid;
    main.kill();
    await waitUntil(()=>!alive(serverPid),12000);
    console.log('Portable crash evidence: service exited after its owning main process terminated (IPC disconnect).');
    if(original!==null) assert.equal(await fetch('http://127.0.0.1:18765/health',{signal:AbortSignal.timeout(1000)}).then(r=>r.status),original,'pre-existing studio untouched');
  } finally { await stop(); await rm(state,{recursive:true,force:true,maxRetries:5,retryDelay:150}); }
});
