import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readFile, writeFile, rm, readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {parseIco, parsePeResources, inspectPeIcon, inspectPeIconFiles} from '../scripts/release/inspect-pe-icon.mjs';

const align = (n, alignment) => Math.ceil(n / alignment) * alignment;
const digest = b => createHash('sha256').update(b).digest('hex');
function ico(sizes = [16, 32, 256]) {
  const directory = Buffer.alloc(6 + sizes.length * 16), images = [];
  directory.writeUInt16LE(1, 2); directory.writeUInt16LE(sizes.length, 4);
  let offset = directory.length;
  sizes.forEach((size, index) => {
    const image = Buffer.alloc(40 + size * size * 4 + align(size, 32) / 8 * size);
    image.writeUInt32LE(40); image.writeInt32LE(size, 4); image.writeInt32LE(size * 2, 8);
    image.writeUInt16LE(1, 12); image.writeUInt16LE(32, 14); image.fill(index + 1, 40);
    const at = 6 + index * 16;
    directory[at] = directory[at + 1] = size === 256 ? 0 : size;
    directory.writeUInt16LE(1, at + 4); directory.writeUInt16LE(32, at + 6);
    directory.writeUInt32LE(image.length, at + 8); directory.writeUInt32LE(offset, at + 12);
    offset += image.length; images.push(image);
  });
  return Buffer.concat([directory, ...images]);
}
function iconResources(source) {
  const frames = parseIco(source), group = Buffer.alloc(6 + frames.length * 14);
  group.writeUInt16LE(1, 2); group.writeUInt16LE(frames.length, 4);
  frames.forEach((frame, i) => { frame.directory.copy(group, 6 + i * 14); group.writeUInt16LE(i + 1, 6 + i * 14 + 12); });
  return [{type: 14, name: 1, lang: 1033, bytes: group}, ...frames.map((frame, i) => ({type: 3, name: i + 1, lang: 1033, bytes: frame.payload}))];
}
/** Handcrafted, non-running PE32+ with .text and a canonical three-level resource tree. */
function pe(resources) {
  const root = new Map();
  for (const resource of resources) {
    if (!root.has(resource.type)) root.set(resource.type, new Map());
    const names = root.get(resource.type);
    if (!names.has(resource.name)) names.set(resource.name, new Map());
    names.get(resource.name).set(resource.lang, resource.bytes);
  }
  const storage = Buffer.alloc(2 * 1024 * 1024); let cursor = 0;
  function allocate(size, alignment = 4) { cursor = align(cursor, alignment); const at = cursor; cursor += size; return at; }
  function directory(map, depth) {
    const entries = [...map].sort(([a], [b]) => typeof a !== typeof b ? (typeof a === 'string' ? -1 : 1) : (a < b ? -1 : a > b ? 1 : 0));
    const at = allocate(16 + entries.length * 8), named = entries.filter(([key]) => typeof key === 'string').length;
    storage.writeUInt16LE(named, at + 12); storage.writeUInt16LE(entries.length - named, at + 14);
    entries.forEach(([name, value], index) => {
      const entry = at + 16 + index * 8;
      if (typeof name === 'string') {
        const text = Buffer.from(name, 'utf16le'), position = allocate(2 + text.length, 2);
        storage.writeUInt16LE(name.length, position); text.copy(storage, position + 2); storage.writeUInt32LE(position + 0x80000000, entry);
      } else storage.writeUInt32LE(name, entry);
      if (depth < 2) storage.writeUInt32LE(directory(value, depth + 1) + 0x80000000, entry + 4);
      else {
        const descriptor = allocate(16), payload = allocate(value.length);
        value.copy(storage, payload); storage.writeUInt32LE(0x2000 + payload, descriptor); storage.writeUInt32LE(value.length, descriptor + 4);
        storage.writeUInt32LE(descriptor, entry + 4);
      }
    });
    return at;
  }
  directory(root, 0);
  const rawSize = align(cursor, 512), data = Buffer.alloc(0x400 + rawSize);
  data.write('MZ'); data.writeUInt32LE(0x80, 60); data.write('PE\0\0', 0x80, 'binary');
  data.writeUInt16LE(0x8664, 0x84); data.writeUInt16LE(2, 0x86); data.writeUInt16LE(240, 0x94); data.writeUInt16LE(0x22, 0x96);
  const optional = 0x98;
  data.writeUInt16LE(0x20b, optional); data.writeUInt32LE(0x1000, optional + 16); data.writeBigUInt64LE(0x140000000n, optional + 24);
  data.writeUInt32LE(4096, optional + 32); data.writeUInt32LE(512, optional + 36);
  data.writeUInt16LE(6, optional + 40); data.writeUInt16LE(6, optional + 48);
  data.writeUInt32LE(align(0x2000 + cursor, 4096), optional + 56); data.writeUInt32LE(512, optional + 60); data.writeUInt16LE(3, optional + 68);
  data.writeBigUInt64LE(0x100000n, optional + 72); data.writeBigUInt64LE(0x1000n, optional + 80);
  data.writeBigUInt64LE(0x100000n, optional + 88); data.writeBigUInt64LE(0x1000n, optional + 96);
  data.writeUInt32LE(16, optional + 108); data.writeUInt32LE(0x2000, optional + 128); data.writeUInt32LE(cursor, optional + 132);
  const text = optional + 240, resource = text + 40;
  data.write('.text', text); data.writeUInt32LE(1, text + 8); data.writeUInt32LE(0x1000, text + 12); data.writeUInt32LE(512, text + 16); data.writeUInt32LE(512, text + 20); data.writeUInt32LE(0x60000020, text + 36); data[512] = 0xc3;
  data.write('.rsrc', resource); data.writeUInt32LE(cursor, resource + 8); data.writeUInt32LE(0x2000, resource + 12); data.writeUInt32LE(rawSize, resource + 16); data.writeUInt32LE(0x400, resource + 20); data.writeUInt32LE(0x40000040, resource + 36);
  storage.copy(data, 0x400, 0, cursor); return data;
}

test('offline inspection compares actual group and every raw frame', () => {
  const source = ico(), image = pe(iconResources(source)), result = inspectPeIcon(image, source);
  assert.equal(result.matched, true); assert.deepEqual(result.frameSizes, [16, 32, 256]); assert.equal(result.groupCount, 1);
  assert.deepEqual(result.iconFrameDigests.map(f => f.sha256), parseIco(source).map(f => f.sha256));
  const mismatch = iconResources(source); mismatch[1].bytes = Buffer.from(mismatch[1].bytes); mismatch[1].bytes[50] ^= 1;
  assert.equal(inspectPeIcon(pe(mismatch), source).matched, false);
});

test('all names/languages are flattened; any residual Electron group/icon fails match', () => {
  const source = ico(), resources = iconResources(source);
  resources.push({type: 14, name: 'ELECTRON', lang: 1041, bytes: resources[0].bytes});
  resources.push({type: 3, name: 'legacy-frame', lang: 0, bytes: resources[1].bytes});
  const image = pe(resources), result = inspectPeIcon(image, source);
  assert.equal(result.matched, false); assert.equal(result.groupCount, 2);
  assert.ok(parsePeResources(image).resources.some(r => r.name === 'legacy-frame' && r.lang === 0));
});

test('ICO rejects malformed header/count/ranges/overlap/aspect/bit metadata', () => {
  const source = ico();
  const mutations = [b => b.writeUInt16LE(1, 0), b => b.writeUInt16LE(2, 2), b => b.writeUInt16LE(0, 4), b => b.writeUInt16LE(33, 4), b => b[7] = 24, b => b[9] = 1, b => b.writeUInt16LE(2, 10), b => b.writeUInt16LE(7, 12), b => b.writeUInt32LE(0xffffffff, 18), b => b.writeUInt32LE(b.readUInt32LE(18), 34), b => b.writeUInt32LE(6, 18)];
  for (const mutate of mutations) { const invalid = Buffer.from(source); mutate(invalid); assert.throws(() => parseIco(invalid)); }
  assert.throws(() => parseIco(source.subarray(0, 15)));
  const invalid = Buffer.from(source); invalid.writeInt32LE(99, invalid.readUInt32LE(18) + 4); assert.throws(() => parseIco(invalid), /DIB/);
});

test('PE malformed headers, cycles, invalid group and unmapped payload fail closed', () => {
  const source = ico(), image = pe(iconResources(source));
  for (const change of [b => b[0] = 0, b => b.writeUInt32LE(0xffffffff, 60), b => b.writeUInt32LE(0x80000000, 0x400 + 20), b => b.writeUInt32LE(0x7fffffff, 0x98 + 128)]) {
    const invalid = Buffer.from(image); change(invalid); assert.throws(() => inspectPeIcon(invalid, source));
  }
  const bad = iconResources(source); bad[0].bytes = Buffer.from([0, 0]); assert.throws(() => inspectPeIcon(pe(bad), source), /group/);
  assert.throws(() => inspectPeIcon(image.subarray(0, 100), source));
});

test('file and CLI inspectors use resources, not file existence', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'vtuber-pe-read-'));
  try {
    const source = ico(), executable = join(folder, 'fixture.exe'), icon = join(folder, 'fixture.ico');
    await writeFile(executable, pe(iconResources(source))); await writeFile(icon, source);
    assert.equal((await inspectPeIconFiles(executable, icon)).matched, true);
    const cli = spawnSync(process.execPath, ['scripts/release/inspect-pe-icon.mjs', executable, icon], {encoding: 'utf8', windowsHide: true});
    assert.equal(cli.status, 0, cli.stderr); assert.equal(JSON.parse(cli.stdout).matched, true);
    await writeFile(executable, Buffer.from('MZ'));
    const bad = spawnSync(process.execPath, ['scripts/release/inspect-pe-icon.mjs', executable, icon], {encoding: 'utf8', windowsHide: true}); assert.equal(bad.status, 1);
  } finally { await rm(folder, {recursive: true, force: true}); }
});

const python = process.env.VTUBER_TEST_PYTHON || process.env.VTUBER_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const pythonReady = spawnSync(python, ['-I', '-B', '-c', 'import ctypes,sys;sys.exit(0)'], {windowsHide: true}).status === 0;
test('native updater removes ALL old names/langs, preserves other resources, and is atomic', {skip: process.platform !== 'win32' || !pythonReady}, async () => {
  const folder = await mkdtemp(join(tmpdir(), 'vtuber-pe-native-'));
  try {
    const source = ico([16, 32]), resources = iconResources(ico([16]));
    resources.push({type: 14, name: 'ELECTRON', lang: 1041, bytes: resources[0].bytes}, {type: 3, name: 'OLD-ICON', lang: 0, bytes: resources[1].bytes}, {type: 10, name: 'KEEP', lang: 1033, bytes: Buffer.from('non-icon sentinel')}, {type: 16, name: 1, lang: 1033, bytes: Buffer.from('version untouched')});
    const executable = join(folder, 'VTuber Core.exe'), icon = join(folder, 'fixture.ico');
    await writeFile(executable, pe(resources)); await writeFile(icon, source);
    const before = await readFile(executable), cli = spawnSync(python, ['-I', '-B', 'scripts/release/set-windows-icon.py', '--exe', executable, '--icon', icon], {encoding: 'utf8', windowsHide: true});
    assert.equal(cli.status, 0, cli.stderr); const summary = JSON.parse(cli.stdout);
    assert.equal(summary.oldSha256, digest(before)); assert.equal(summary.groupCount, 1); assert.equal(summary.unsigned, true);
    const updated = await readFile(executable); assert.equal(summary.newSha256, digest(updated)); assert.equal(inspectPeIcon(updated, source).matched, true);
    const remaining = parsePeResources(updated).resources.filter(r => ![3, 14].includes(r.type));
    assert.deepEqual(remaining.map(r => r.bytes), resources.filter(r => ![3, 14].includes(r.type)).map(r => r.bytes));
    await writeFile(icon, Buffer.from('invalid')); const failure = spawnSync(python, ['-I', '-B', 'scripts/release/set-windows-icon.py', '--exe', executable, '--icon', icon], {encoding: 'utf8', windowsHide: true});
    assert.equal(failure.status, 1); assert.equal(digest(await readFile(executable)), digest(updated)); assert.deepEqual((await readdir(folder)).sort(), ['VTuber Core.exe', 'fixture.ico']);
    const signed = Buffer.from(updated); signed.writeUInt32LE(signed.length - 8, 0x98 + 144); signed.writeUInt32LE(8, 0x98 + 148);
    await writeFile(executable, signed); await writeFile(icon, source);
    const refusal = spawnSync(python, ['-I', '-B', 'scripts/release/set-windows-icon.py', '--exe', executable, '--icon', icon], {encoding: 'utf8', windowsHide: true});
    assert.equal(refusal.status, 1); assert.match(refusal.stderr, /certificate/); assert.equal(digest(await readFile(executable)), digest(signed));
    const wrong = spawnSync(python, ['-I', '-B', 'scripts/release/set-windows-icon.py', '--exe', join(folder, 'electron.exe'), '--icon', icon], {encoding: 'utf8', windowsHide: true}); assert.equal(wrong.status, 1); assert.match(wrong.stderr, /basename/);
  } finally { await rm(folder, {recursive: true, force: true}); }
});
