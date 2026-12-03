/** Offline PE/ICO resource verification. No Windows SDK or executable loading. */
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const sha256 = value => createHash('sha256').update(value).digest('hex');
function requireThat(value, message) { if (!value) throw new Error(message); }
function bounds(buffer, offset, size, label) {
  requireThat(Number.isSafeInteger(offset) && Number.isSafeInteger(size) && offset >= 0 && size >= 0 && offset + size <= buffer.length, `Truncated ${label}`);
}

export function parseIco(input) {
  const data = Buffer.from(input);
  bounds(data, 0, 6, 'ICO header');
  const count = data.readUInt16LE(4);
  requireThat(data.readUInt16LE(0) === 0 && data.readUInt16LE(2) === 1 && count >= 1 && count <= 32, 'Invalid ICO header/type/count');
  const tableEnd = 6 + 16 * count;
  bounds(data, 6, 16 * count, 'ICO directory');
  const frames = [], ranges = [];
  for (let index = 0; index < count; index++) {
    const p = 6 + index * 16, width = data[p] || 256, height = data[p + 1] || 256;
    const planes = data.readUInt16LE(p + 4), bits = data.readUInt16LE(p + 6);
    const size = data.readUInt32LE(p + 8), offset = data.readUInt32LE(p + 12);
    requireThat(width >= 16 && width <= 256 && width === height, 'ICO frames must be square, 16..256 pixels');
    requireThat(data[p + 3] === 0 && planes <= 1 && [0, 1, 4, 8, 16, 24, 32].includes(bits), 'Invalid ICO reserved/planes/bits');
    requireThat(size > 0 && offset >= tableEnd, 'Invalid ICO payload range');
    bounds(data, offset, size, 'ICO payload');
    requireThat(!ranges.some(([a, b]) => offset < b && offset + size > a), 'Overlapping ICO payload ranges');
    ranges.push([offset, offset + size]);
    const payload = data.subarray(offset, offset + size);
    if (payload.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) {
      bounds(payload, 0, 33, 'PNG IHDR');
      requireThat(payload.readUInt32BE(8) === 13 && payload.toString('ascii', 12, 16) === 'IHDR' && payload.readUInt32BE(16) === width && payload.readUInt32BE(20) === height, 'ICO PNG dimensions/IHDR mismatch');
      const depths = {0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16]};
      requireThat(depths[payload[25]]?.includes(payload[24]) && payload[26] === 0 && payload[27] === 0 && payload[28] <= 1, 'Invalid ICO PNG metadata');
    } else {
      bounds(payload, 0, 40, 'DIB header');
      const header = payload.readUInt32LE(0);
      requireThat([40, 52, 56, 108, 124].includes(header) && header <= size && payload.readInt32LE(4) === width && payload.readInt32LE(8) === 2 * height && payload.readUInt16LE(12) === 1 && payload.readUInt16LE(14) === bits && planes === 1 && bits !== 0 && [0, 3, 6].includes(payload.readUInt32LE(16)), 'Invalid ICO DIB metadata/dimensions');
    }
    requireThat(bits < 8 || data[p + 2] === 0 || bits === 8, 'Invalid ICO color count');
    frames.push({width, height, planes, bits, size, payload, directory: data.subarray(p, p + 12), sha256: sha256(payload)});
  }
  return frames;
}

/** Flatten every resource leaf, preserving numeric vs string names and languages. */
export function parsePeResources(input) {
  const data = Buffer.from(input);
  bounds(data, 0, 64, 'DOS header');
  requireThat(data.toString('ascii', 0, 2) === 'MZ', 'Invalid PE: missing MZ');
  const pe = data.readUInt32LE(60);
  requireThat(pe >= 64, 'Invalid PE header offset');
  bounds(data, pe, 24, 'PE header');
  requireThat(data.toString('binary', pe, pe + 4) === 'PE\0\0', 'Invalid PE signature');
  const sectionsCount = data.readUInt16LE(pe + 6), optionalSize = data.readUInt16LE(pe + 20), optional = pe + 24;
  requireThat(sectionsCount >= 1 && sectionsCount <= 96 && (data.readUInt16LE(pe + 22) & 2), 'Invalid PE sections/characteristics');
  bounds(data, optional, optionalSize, 'optional header');
  const magic = data.readUInt16LE(optional), directory = magic === 0x10b ? 96 : magic === 0x20b ? 112 : 0;
  requireThat(directory && optionalSize >= directory + 40 && data.readUInt32LE(optional + directory - 4) >= 5, 'Invalid PE optional header/directories');
  const sizeOfHeaders = data.readUInt32LE(optional + 60), sections = [];
  bounds(data, optional + optionalSize, sectionsCount * 40, 'section table');
  for (let index = 0; index < sectionsCount; index++) {
    const p = optional + optionalSize + index * 40, virtualSize = data.readUInt32LE(p + 8), rva = data.readUInt32LE(p + 12), size = data.readUInt32LE(p + 16), offset = data.readUInt32LE(p + 20);
    bounds(data, offset, size, 'section bytes');
    requireThat(rva + Math.max(size, virtualSize) <= 0x100000000, 'Invalid section RVA');
    requireThat(!sections.some(s => rva < s.rva + s.extent && rva + Math.max(size, virtualSize) > s.rva), 'Overlapping PE sections');
    sections.push({rva, size, offset, extent: Math.max(size, virtualSize)});
  }
  function map(rva, size) {
    requireThat(rva + size <= 0x100000000, 'Invalid PE RVA range');
    const matches = sections.filter(s => rva >= s.rva && rva + size <= s.rva + s.size);
    if (rva < sizeOfHeaders && rva + size <= sizeOfHeaders) { bounds(data, rva, size, 'header RVA'); return rva; }
    requireThat(matches.length === 1, 'Unmapped/ambiguous PE RVA');
    const offset = matches[0].offset + rva - matches[0].rva;
    bounds(data, offset, size, 'mapped bytes'); return offset;
  }
  const resourceRva = data.readUInt32LE(optional + directory + 16), resourceSize = data.readUInt32LE(optional + directory + 20);
  requireThat(resourceRva !== 0 && resourceSize >= 16, 'Missing PE resource directory');
  const root = map(resourceRva, resourceSize), resources = [], active = new Set();
  const checked = (p, n) => { requireThat(p >= 0 && p + n <= resourceSize, 'Resource tree outside directory'); return root + p; };
  let nodes = 0;
  function walk(relative, path) {
    requireThat(++nodes <= 100000 && path.length <= 2 && !active.has(relative), 'Invalid/cyclic resource tree');
    active.add(relative);
    const p = checked(relative, 16), named = data.readUInt16LE(p + 12), ids = data.readUInt16LE(p + 14), seen = new Set();
    checked(relative + 16, (named + ids) * 8);
    for (let i = 0; i < named + ids; i++) {
      const entry = p + 16 + i * 8, rawName = data.readUInt32LE(entry), target = data.readUInt32LE(entry + 4);
      requireThat(Boolean(rawName & 0x80000000) === (i < named), 'Invalid resource name ordering');
      let name;
      if (rawName & 0x80000000) {
        const at = rawName & 0x7fffffff, text = checked(at, 2), length = data.readUInt16LE(text);
        checked(at + 2, length * 2);
        name = new TextDecoder('utf-16le', {fatal: true}).decode(data.subarray(text + 2, text + 2 + length * 2));
      } else { requireThat(rawName <= 65535, 'Invalid numeric resource name'); name = rawName; }
      const key = JSON.stringify(name); requireThat(!seen.has(key), 'Duplicate resource name/language'); seen.add(key);
      const next = [...path, name];
      if (target & 0x80000000) { requireThat(path.length < 2, 'Unexpected resource directory depth'); walk(target & 0x7fffffff, next); }
      else {
        requireThat(path.length === 2 && typeof name === 'number', 'Invalid resource language/leaf depth');
        const at = checked(target, 16), size = data.readUInt32LE(at + 4);
        requireThat(size > 0 && data.readUInt32LE(at + 12) === 0, 'Invalid resource data entry');
        const offset = map(data.readUInt32LE(at), size);
        resources.push({type: next[0], name: next[1], lang: next[2], codePage: data.readUInt32LE(at + 8), bytes: data.subarray(offset, offset + size)});
      }
    }
    active.delete(relative);
  }
  walk(0, []);
  const certificateOffset = data.readUInt32LE(optional + directory + 32), certificateSize = data.readUInt32LE(optional + directory + 36);
  requireThat((certificateOffset === 0) === (certificateSize === 0), 'Malformed certificate directory');
  if (certificateSize) bounds(data, certificateOffset, certificateSize, 'certificate table');
  return {resources, certificateTablePresent: certificateSize !== 0};
}

/** Throws for malformed data; returns matched:false for well-formed mismatches. */
export function inspectPeIcon(exeBytes, icoBytes) {
  const frames = parseIco(icoBytes), pe = parsePeResources(exeBytes);
  const groups = pe.resources.filter(r => r.type === 14), icons = pe.resources.filter(r => r.type === 3);
  const expectedGroup = Buffer.alloc(6 + frames.length * 14);
  expectedGroup.writeUInt16LE(1, 2); expectedGroup.writeUInt16LE(frames.length, 4);
  frames.forEach((frame, i) => { frame.directory.copy(expectedGroup, 6 + i * 14); expectedGroup.writeUInt16LE(i + 1, 6 + i * 14 + 12); });
  for (const group of groups) {
    bounds(group.bytes, 0, 6, 'group icon header');
    const count = group.bytes.readUInt16LE(4);
    requireThat(group.bytes.readUInt16LE(0) === 0 && group.bytes.readUInt16LE(2) === 1 && count >= 1 && count <= 32 && group.bytes.length === 6 + count * 14, 'Malformed group icon');
  }
  const matched = groups.length === 1 && groups[0].name === 1 && groups[0].lang === 1033 && groups[0].bytes.equals(expectedGroup) && icons.length === frames.length && frames.every((frame, i) => {
    const icon = icons.find(r => r.name === i + 1 && r.lang === 1033); return icon && icon.bytes.equals(frame.payload);
  });
  return {matched, groupCount: groups.length, groups: groups.map(r => ({name: r.name, lang: r.lang, frameCount: r.bytes.readUInt16LE(4), sha256: sha256(r.bytes)})), frameSizes: frames.map(f => f.width), iconFrameDigests: icons.map(r => ({name: r.name, lang: r.lang, sha256: sha256(r.bytes)})), expectedFrameDigests: frames.map(f => f.sha256), certificateTablePresent: pe.certificateTablePresent, unsigned: !pe.certificateTablePresent};
}

export async function inspectPeIconFiles(exePath, icoPath) {
  const [exe, ico] = await Promise.all([readFile(exePath), readFile(icoPath)]);
  return inspectPeIcon(exe, ico);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    requireThat(process.argv.length === 4, 'Usage: node inspect-pe-icon.mjs <exe> <ico>');
    const result = await inspectPeIconFiles(process.argv[2], process.argv[3]);
    console.log(JSON.stringify(result));
    if (!result.matched) process.exitCode = 1;
  } catch (error) { console.error(JSON.stringify({matched: false, error: error.message})); process.exitCode = 1; }
}
