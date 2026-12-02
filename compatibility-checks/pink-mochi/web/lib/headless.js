/*! Mochi2D 0.24.1 | MIT | waifucave | third-party notices included alongside this bundle */
/* MIT License

Copyright (c) 2026 Mochi2D contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
 */

// src/core/tint.ts
var MAX_TINT = 2;

// src/core/binary/utf8.ts
function decodeUtf8(bytes) {
  let out = "";
  const chunk = [];
  const flush = () => {
    out += String.fromCharCode(...chunk);
    chunk.length = 0;
  };
  for (let i = 0; i < bytes.length; ) {
    const b0 = bytes[i];
    let cp = 65533;
    let len = 1;
    if (b0 < 128) {
      cp = b0;
    } else if (b0 >= 194 && b0 < 224) {
      len = 2;
    } else if (b0 >= 224 && b0 < 240) {
      len = 3;
    } else if (b0 >= 240 && b0 < 245) {
      len = 4;
    }
    if (len > 1) {
      let ok = i + len <= bytes.length;
      let v = b0 & 255 >> len + 1;
      for (let k = 1; ok && k < len; k++) {
        const b = bytes[i + k];
        if ((b & 192) !== 128) ok = false;
        else v = v << 6 | b & 63;
      }
      const min = len === 2 ? 128 : len === 3 ? 2048 : 65536;
      if (ok && v >= min && v <= 1114111 && !(v >= 55296 && v <= 57343)) {
        cp = v;
      } else {
        cp = 65533;
        len = 1;
      }
    }
    i += len;
    if (cp > 65535) {
      cp -= 65536;
      chunk.push(55296 + (cp >> 10), 56320 + (cp & 1023));
    } else {
      chunk.push(cp);
    }
    if (chunk.length > 4096) flush();
  }
  flush();
  return out;
}
function encodeUtf8(text) {
  const out = [];
  for (let i = 0; i < text.length; i++) {
    let cp = text.charCodeAt(i);
    if (cp >= 55296 && cp <= 56319) {
      const lo = i + 1 < text.length ? text.charCodeAt(i + 1) : 0;
      if (lo >= 56320 && lo <= 57343) {
        cp = 65536 + (cp - 55296 << 10) + (lo - 56320);
        i++;
      } else cp = 65533;
    } else if (cp >= 56320 && cp <= 57343) cp = 65533;
    if (cp < 128) out.push(cp);
    else if (cp < 2048) out.push(192 | cp >> 6, 128 | cp & 63);
    else if (cp < 65536) out.push(224 | cp >> 12, 128 | cp >> 6 & 63, 128 | cp & 63);
    else
      out.push(
        240 | cp >> 18,
        128 | cp >> 12 & 63,
        128 | cp >> 6 & 63,
        128 | cp & 63
      );
  }
  return Uint8Array.from(out);
}

// src/core/io/file-source.ts
var FileNotFoundError = class extends Error {
  constructor(path, source) {
    super(`File not found: "${path}" in ${source}`);
    this.path = path;
    this.source = source;
    this.name = "FileNotFoundError";
  }
};
function normalizePath(path) {
  const parts = [];
  for (const seg of path.replace(/\\/g, "/").split("/")) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") {
      if (parts.length === 0) throw new Error(`Path escapes the source root: "${path}"`);
      parts.pop();
    } else {
      parts.push(seg);
    }
  }
  return parts.join("/");
}
function dirnameOf(path) {
  const i = path.lastIndexOf("/");
  return i < 0 ? "" : path.slice(0, i);
}
function joinPath(base, ref) {
  return normalizePath(base ? `${base}/${ref}` : ref);
}
var MemoryFileSource = class _MemoryFileSource {
  constructor(label, entries = []) {
    this.label = label;
    for (const [p, data] of entries) this.set(p, data);
  }
  files = /* @__PURE__ */ new Map();
  /** NFC form of each path → the path as stored. */
  composed = /* @__PURE__ */ new Map();
  /**
   * In-memory files by path, as a record or a map: bytes, an ArrayBuffer, or
   * text (stored as UTF-8).
   */
  static fromFiles(files, label = "files") {
    const src = new _MemoryFileSource(label);
    const entries = files instanceof Map ? [...files.entries()] : Object.entries(files);
    for (const [path, data] of entries)
      src.set(
        path,
        typeof data === "string" ? encodeUtf8(data) : data instanceof Uint8Array ? data : new Uint8Array(data)
      );
    return src;
  }
  set(path, data) {
    const p = normalizePath(path);
    this.files.set(p, data);
    this.composed.set(p.normalize("NFC"), p);
  }
  list() {
    return [...this.files.keys()].sort();
  }
  async read(path) {
    const p = normalizePath(path);
    const data = this.files.get(p) ?? this.files.get(this.composed.get(p.normalize("NFC")) ?? "");
    if (!data) throw new FileNotFoundError(path, this.label);
    return data;
  }
};
var SubdirFileSource = class {
  constructor(inner, dir) {
    this.inner = inner;
    this.dir = dir;
    this.dir = normalizePath(dir);
    this.label = this.dir ? `${inner.label}/${this.dir}` : inner.label;
  }
  label;
  list() {
    const all = this.inner.list();
    if (!all) return void 0;
    if (!this.dir) return all;
    const prefix = this.dir + "/";
    return all.filter((p) => p.startsWith(prefix)).map((p) => p.slice(prefix.length));
  }
  read(path) {
    return this.inner.read(joinPath(this.dir, path));
  }
};
async function readText(source, path) {
  const bytes = await source.read(path);
  const text = decodeUtf8(bytes);
  return text.charCodeAt(0) === 65279 ? text.slice(1) : text;
}
var OverlayFileSource = class {
  constructor(label, layers) {
    this.label = label;
    this.layers = layers;
  }
  list() {
    const lists = this.layers.map((l) => l.list());
    if (lists.every((l) => l === void 0)) return void 0;
    return [...new Set(lists.flatMap((l) => l ?? []))].sort();
  }
  async read(path) {
    for (const layer of this.layers) {
      try {
        return await layer.read(path);
      } catch (e) {
        if (!(e instanceof FileNotFoundError)) throw e;
      }
    }
    throw new FileNotFoundError(path, this.label);
  }
};

// src/core/eval/f32.ts
var fr = Math.fround;
var KEY_EPSILON = fr(1e-3);
function keyTolerance(decimals) {
  return decimals >= 0 ? fr(Number(`1e-${decimals}`)) : fr(10 ** -decimals);
}
var DRAW_ORDER_TOLERANCE = fr(1e-3);
var TARGET_DRAW_ORDER_MAX = 1e3;
function keyformDrawOrder(v, target2, version) {
  const n = Math.trunc(fr(v + DRAW_ORDER_TOLERANCE));
  if (!target2 || version < 5) return n;
  return Math.min(TARGET_DRAW_ORDER_MAX, Math.max(0, Math.trunc(fr(n + DRAW_ORDER_TOLERANCE))));
}
function clampTarget(x, lo, hi) {
  return x < lo ? lo : x > hi ? hi : x;
}
var TARGET_SCALE_MIN = fr(1e-4);
var TARGET_SCALE_MAX = 100;
var TARGET_ANGLE_LIMIT = 3600;
var PI_32 = fr(Math.PI);
var TWO_PI_32 = fr(2 * Math.PI);
var HALF_PI_32 = fr(Math.PI / 2);
function radians32(degrees) {
  return fr(fr(degrees * PI_32) / 180);
}

// src/core/eval/binding.ts
function locateKeyAt(keys, v, index, t, at4, eps = KEY_EPSILON) {
  const K = keys.length;
  const first = keys[0];
  const last = keys[K - 1];
  const outOfRange = v < fr(first - eps) || v >= fr(last + eps);
  for (let i2 = 0; i2 < K; i2++) {
    const k = keys[i2];
    if (fr(k - eps) < v && v < fr(k + eps)) {
      index[at4] = i2;
      t[at4] = 0;
      return outOfRange;
    }
  }
  if (v <= first) {
    index[at4] = 0;
    t[at4] = 0;
    return outOfRange;
  }
  if (v >= last) {
    index[at4] = K - 1;
    t[at4] = 0;
    return outOfRange;
  }
  let i = 0;
  while (i + 1 < K && !(v < keys[i + 1])) i++;
  const ki = keys[i];
  index[at4] = i;
  t[at4] = fr(fr(v - ki) / fr(keys[i + 1] - ki));
  return outOfRange;
}
function locateBlendKeyAt(keys, v, index, t, at4) {
  const K = keys.length;
  if (v <= keys[0]) {
    index[at4] = 0;
    t[at4] = 0;
    return;
  }
  if (v >= keys[K - 1]) {
    index[at4] = K - 1;
    t[at4] = 0;
    return;
  }
  let i = 0;
  while (i + 1 < K && !(v < keys[i + 1])) i++;
  const ki = keys[i];
  index[at4] = i;
  t[at4] = fr(fr(v - ki) / fr(keys[i + 1] - ki));
}
var oneIndex = new Int32Array(1);
var oneT = new Float32Array(1);
function evaluationValue(given, min, max2, repeat) {
  const v = fr(given);
  if (!repeat) return v < min ? min : v > max2 ? max2 : v;
  const range = fr(max2 - min);
  if (!(range > 0)) return min;
  const u = fr(fr(v - min) / range);
  const w = fr(u - Math.floor(u));
  return fr(fr(w * range) + min);
}
function appliedValue(given, min, max2, repeat) {
  const v = fr(given);
  if (repeat) return v;
  return v < min ? min : v > max2 ? max2 : v;
}

// src/core/math/libm32.ts
var fr2 = Math.fround;
var scratch = new DataView(new ArrayBuffer(4));
function bits(x) {
  scratch.setFloat32(0, x);
  return scratch.getUint32(0);
}
function fromBits(u) {
  scratch.setUint32(0, u >>> 0);
  return scratch.getFloat32(0);
}
var PI = fromBits(1078530011);
var PI_LO = fromBits(3015425326);
var ATANHI = [1055744824, 1061752794, 1065064542, 1070141402].map(fromBits);
var ATANLO = [833369961, 857874792, 856952756, 866263400].map(fromBits);
var AT = [
  0.33333328366,
  -0.19999158382,
  0.14253635705,
  -0.10648017377,
  0.061687607318
].map(fr2);
function atanf(x) {
  let ix = bits(x);
  const sign = ix >>> 31;
  ix &= 2147483647;
  let id;
  if (ix >= 1283457024) {
    if (Number.isNaN(x)) return x;
    const z2 = fr2(ATANHI[3] + 2 ** -120);
    return sign ? -z2 : z2;
  }
  if (ix < 1054867456) {
    if (ix < 964689920) return x;
    id = -1;
  } else {
    x = Math.abs(x);
    if (ix < 1066926080) {
      if (ix < 1060110336) {
        id = 0;
        x = fr2(fr2(fr2(2 * x) - 1) / fr2(2 + x));
      } else {
        id = 1;
        x = fr2(fr2(x - 1) / fr2(x + 1));
      }
    } else if (ix < 1075576832) {
      id = 2;
      x = fr2(fr2(x - 1.5) / fr2(1 + fr2(1.5 * x)));
    } else {
      id = 3;
      x = fr2(-1 / x);
    }
  }
  const z = fr2(x * x);
  const w = fr2(z * z);
  const s1 = fr2(z * fr2(AT[0] + fr2(w * fr2(AT[2] + fr2(w * AT[4])))));
  const s2 = fr2(w * fr2(AT[1] + fr2(w * AT[3])));
  if (id < 0) return fr2(x - fr2(x * fr2(s1 + s2)));
  const r = fr2(ATANHI[id] - fr2(fr2(fr2(x * fr2(s1 + s2)) - ATANLO[id]) - x));
  return sign ? -r : r;
}
function atan2f(y, x) {
  if (Number.isNaN(x) || Number.isNaN(y)) return fr2(x + y);
  let ix = bits(x);
  let iy = bits(y);
  if (ix === 1065353216) return atanf(y);
  const m = iy >>> 31 & 1 | ix >>> 30 & 2;
  ix &= 2147483647;
  iy &= 2147483647;
  if (iy === 0) {
    if (m === 0 || m === 1) return y;
    return m === 2 ? PI : -PI;
  }
  if (ix === 0) return m & 1 ? -fr2(PI / 2) : fr2(PI / 2);
  if (ix === 2139095040) {
    if (iy === 2139095040) {
      const q2 = fr2(PI / 4);
      const q3 = fr2(fr2(3 * PI) / 4);
      return [q2, -q2, q3, -q3][m];
    }
    return [0, -0, PI, -PI][m];
  }
  if (ix + (26 << 23) < iy || iy === 2139095040) return m & 1 ? -fr2(PI / 2) : fr2(PI / 2);
  const z = m & 2 && iy + (26 << 23) < ix ? 0 : atanf(Math.abs(fr2(y / x)));
  switch (m) {
    case 0:
      return z;
    // atan(+, +)
    case 1:
      return -z;
    // atan(−, +)
    case 2:
      return fr2(PI - fr2(z - PI_LO));
    // atan(+, −)
    default:
      return fr2(fr2(z - PI_LO) - PI);
  }
}
var S1 = -6004799494138999 * 2 ** -55;
var S2 = 4803837326982066 * 2 ** -59;
var S3 = -7319422646282100 * 2 ** -65;
var S4 = 6418431544608423 * 2 ** -71;
var C0 = -9007199205219969 * 2 ** -54;
var C1 = 6004793256786498 * 2 ** -57;
var C2 = -6404139434057255 * 2 ** -62;
var C3 = 7198789868605545 * 2 ** -68;
function sindf(x) {
  const z = x * x;
  const w = z * z;
  const r = S3 + z * S4;
  const s = z * x;
  return fr2(x + s * (S1 + z * S2) + s * w * r);
}
function cosdf(x) {
  const z = x * x;
  const w = z * z;
  const r = C2 + z * C3;
  return fr2(1 + z * C0 + w * C1 + w * z * r);
}
var PIO2_1X = 1 * (Math.PI / 2);
var PIO2_2X = 2 * (Math.PI / 2);
var PIO2_3X = 3 * (Math.PI / 2);
var PIO2_4X = 4 * (Math.PI / 2);
function sinf(x) {
  let ix = bits(x);
  const sign = ix >>> 31;
  ix &= 2147483647;
  if (ix <= 1061752794) {
    if (ix < 964689920) return x;
    return sindf(x);
  }
  if (ix <= 1081824209) {
    if (ix <= 1075235811) return sign ? -cosdf(x + PIO2_1X) : cosdf(x - PIO2_1X);
    return sindf(sign ? -(x + PIO2_2X) : -(x - PIO2_2X));
  }
  if (ix <= 1088565717) {
    if (ix <= 1085271519) return sign ? cosdf(x + PIO2_3X) : -cosdf(x - PIO2_3X);
    return sindf(sign ? x + PIO2_4X : x - PIO2_4X);
  }
  if (ix >= 2139095040) return x - x;
  const [n, y] = remPio2f(x);
  switch (n & 3) {
    case 0:
      return sindf(y);
    case 1:
      return cosdf(y);
    case 2:
      return sindf(-y);
    default:
      return -cosdf(y);
  }
}
function cosf(x) {
  let ix = bits(x);
  const sign = ix >>> 31;
  ix &= 2147483647;
  if (ix <= 1061752794) {
    if (ix < 964689920) return 1;
    return cosdf(x);
  }
  if (ix <= 1081824209) {
    if (ix > 1075235811) return -cosdf(sign ? x + PIO2_2X : x - PIO2_2X);
    return sign ? sindf(x + PIO2_1X) : sindf(PIO2_1X - x);
  }
  if (ix <= 1088565717) {
    if (ix > 1085271519) return cosdf(sign ? x + PIO2_4X : x - PIO2_4X);
    return sign ? sindf(-x - PIO2_3X) : sindf(x - PIO2_3X);
  }
  if (ix >= 2139095040) return x - x;
  const [n, y] = remPio2f(x);
  switch (n & 3) {
    case 0:
      return cosdf(y);
    case 1:
      return sindf(-y);
    case 2:
      return -cosdf(y);
    default:
      return sindf(y);
  }
}
var TOINT = 1.5 / Number.EPSILON;
var PIO4 = 26353590 * 2 ** -25;
var INVPIO2 = 0.6366197723675814;
var PIO2_1 = 1.5707963109016418;
var PIO2_1T = 15893254773528196e-24;
function remPio2f(x) {
  const u = bits(x);
  const ix = u & 2147483647;
  if (ix < 1305022427) {
    let fn = x * INVPIO2 + TOINT - TOINT;
    let n2 = fn | 0;
    let y2 = x - fn * PIO2_1 - fn * PIO2_1T;
    if (y2 < -PIO4) {
      n2--;
      fn--;
      y2 = x - fn * PIO2_1 - fn * PIO2_1T;
    } else if (y2 > PIO4) {
      n2++;
      fn++;
      y2 = x - fn * PIO2_1 - fn * PIO2_1T;
    }
    return [n2, y2];
  }
  if (ix >= 2139095040) return [0, x - x];
  const sign = u >>> 31;
  const e0 = (ix >>> 23) - (127 + 23);
  const tx = fromBits(ix - (e0 << 23));
  const [n, y] = remPio2Large(tx, e0);
  return sign ? [-n, -y] : [n, y];
}
var IPIO2 = [
  10680707,
  7228996,
  1387004,
  2578385,
  16069853,
  12639074,
  9804092,
  4427841,
  16666979,
  11263675,
  12935607,
  2387514,
  4345298,
  14681673,
  3074569,
  13734428,
  16653803,
  1880361,
  10960616,
  8533493,
  3062596,
  8710556,
  7349940,
  6258241,
  3772886,
  3769171,
  3798172,
  8675211,
  12450088,
  3874808,
  9961438,
  366607,
  15675153,
  9132554,
  7151469,
  3571407,
  2607881,
  12013382,
  4155038,
  6285869,
  7677882,
  13102053,
  15825725,
  473591,
  9065106,
  15363067,
  6271263,
  9264392,
  5636912,
  4652155,
  7056368,
  13614112,
  10155062,
  1944035,
  9527646,
  15080200,
  6658437,
  6231200,
  6832269,
  16767104,
  5075751,
  3212806,
  1398474,
  7579849,
  6349435,
  12618859
];
var PIO2 = [
  1.570796251296997,
  7549789415861596e-23,
  5390302529957765e-30,
  3282003415807913e-37,
  1270655753080676e-44,
  12293330898111133e-52,
  27337005381646456e-60,
  21674168387780482e-67
];
var scalbn = (x, n) => x * 2 ** n;
var i32 = (x) => x | 0;
function remPio2Large(x0, e0) {
  const jk = 3;
  const jp = jk;
  const jx = 0;
  let jv = i32((e0 - 3) / 24);
  if (jv < 0) jv = 0;
  let q0 = e0 - 24 * (jv + 1);
  const f = new Float64Array(20);
  const q2 = new Float64Array(20);
  const fq = new Float64Array(20);
  const iq = new Int32Array(20);
  for (let i = 0, j = jv - jx, m = jx + jk; i <= m; i++, j++) f[i] = j < 0 ? 0 : IPIO2[j];
  for (let i = 0; i <= jk; i++) q2[i] = x0 * f[jx + i];
  let jz = jk;
  let z;
  let n;
  let ih;
  let carry;
  for (; ; ) {
    z = q2[jz];
    for (let i = 0, j = jz; j > 0; i++, j--) {
      const fw2 = i32(2 ** -24 * z);
      iq[i] = i32(z - 2 ** 24 * fw2);
      z = q2[j - 1] + fw2;
    }
    z = scalbn(z, q0);
    z -= 8 * Math.floor(z * 0.125);
    n = i32(z);
    z -= n;
    ih = 0;
    if (q0 > 0) {
      const i = iq[jz - 1] >> 24 - q0;
      n += i;
      iq[jz - 1] = iq[jz - 1] - (i << 24 - q0);
      ih = iq[jz - 1] >> 23 - q0;
    } else if (q0 === 0) ih = iq[jz - 1] >> 23;
    else if (z >= 0.5) ih = 2;
    carry = 0;
    if (ih > 0) {
      n += 1;
      for (let i = 0; i < jz; i++) {
        const j = iq[i];
        if (carry === 0) {
          if (j !== 0) {
            carry = 1;
            iq[i] = 16777216 - j;
          }
        } else iq[i] = 16777215 - j;
      }
      if (q0 > 0) {
        if (q0 === 1) iq[jz - 1] = iq[jz - 1] & 8388607;
        else if (q0 === 2) iq[jz - 1] = iq[jz - 1] & 4194303;
      }
      if (ih === 2) {
        z = 1 - z;
        if (carry !== 0) z -= scalbn(1, q0);
      }
    }
    if (z === 0) {
      let j = 0;
      for (let i = jz - 1; i >= jk; i--) j |= iq[i];
      if (j === 0) {
        let k = 1;
        while (iq[jk - k] === 0) k++;
        for (let i = jz + 1; i <= jz + k; i++) {
          f[jx + i] = IPIO2[jv + i];
          q2[i] = x0 * f[jx + i];
        }
        jz += k;
        continue;
      }
    }
    break;
  }
  if (z === 0) {
    jz -= 1;
    q0 -= 24;
    while (iq[jz] === 0) {
      jz--;
      q0 -= 24;
    }
  } else {
    z = scalbn(z, -q0);
    if (z >= 2 ** 24) {
      const fw2 = i32(2 ** -24 * z);
      iq[jz] = i32(z - 2 ** 24 * fw2);
      jz += 1;
      q0 += 24;
      iq[jz] = fw2;
    } else iq[jz] = i32(z);
  }
  let fw = scalbn(1, q0);
  for (let i = jz; i >= 0; i--) {
    q2[i] = fw * iq[i];
    fw *= 2 ** -24;
  }
  for (let i = jz; i >= 0; i--) {
    let s2 = 0;
    for (let k = 0; k <= jp && k <= jz - i; k++) s2 += PIO2[k] * q2[i + k];
    fq[jz - i] = s2;
  }
  let s = 0;
  for (let i = jz; i >= 0; i--) s += fq[i];
  return [n & 7, ih === 0 ? s : -s];
}

// src/core/eval/rotation.ts
var PROBE_ROTATION = 10;
var PROBE_WARP = fr(0.1);
function probedAngle(a, base, ox, oy, qx, qy) {
  const dx = fr(qx - ox);
  const dy = fr(qy - oy);
  let q2 = fr(atan2f(dy, dx) + HALF_PI_32);
  while (q2 < -PI_32) q2 = fr(q2 + TWO_PI_32);
  while (q2 > PI_32) q2 = fr(q2 - TWO_PI_32);
  const parent = fr(fr(q2 * 180) / PI_32);
  return fr(fr(a + parent) + base);
}
function rotationCS(theta, scale) {
  const r = radians32(theta);
  return [fr(scale * cosf(r)), fr(scale * sinf(r))];
}

// src/core/eval/render-order.ts
var EXACT_LIMIT = 2 ** 53;
var RenderOrderer = class {
  groups;
  position = 0;
  constructor(model) {
    const g = model.groups;
    this.groups = g.objects.map((objects, gi) => {
      const n = objects.length;
      let scale = 1;
      while (scale < n) scale *= 2;
      return {
        kind: Uint8Array.from(objects, (o) => o.kind),
        index: Int32Array.from(objects, (o) => o.index),
        nested: Int32Array.from(objects, (o) => o.nestedGroup),
        offscreen: Int32Array.from(
          objects,
          (o) => o.kind === 1 ? model.parts.offscreen[o.index] : -1
        ),
        min: g.minDrawOrder[gi],
        scale,
        raw: new Float64Array(n),
        keys: new Float64Array(n)
      };
    });
  }
  /** Assigns drawable and offscreen render orders from the current draw orders. */
  compute(s) {
    this.position = 0;
    if (this.groups.length > 0) this.emit(s, 0);
  }
  emit(s, gi) {
    const g = this.groups[gi];
    const n = g.keys.length;
    const { kind: kind2, index, min, scale, raw, keys } = g;
    let lo = Infinity;
    let hi = -Infinity;
    for (let f = 0; f < n; f++) {
      const o = index[f];
      let key;
      if (kind2[f] === 0) key = s.drawableActive[o] ? s.drawableDrawOrder[o] : min;
      else key = s.partActive[o] ? s.partDrawOrder[o] : min;
      raw[f] = key;
      if (key < lo) lo = key;
      if (key > hi) hi = key;
    }
    if ((hi - lo + 1) * scale > EXACT_LIMIT) {
      this.emitWide(s, g);
      return;
    }
    for (let f = 0; f < n; f++) keys[f] = (raw[f] - lo) * scale + f;
    keys.sort();
    for (let j = 0; j < n; j++) {
      const f = keys[j] % scale;
      this.place(s, g, f);
    }
  }
  /** Fallback for key spreads too wide for composite keys (not seen in practice). */
  emitWide(s, g) {
    const order = Array.from({ length: g.keys.length }, (_, f) => f);
    order.sort((a, b) => g.raw[a] - g.raw[b] || a - b);
    for (const f of order) this.place(s, g, f);
  }
  place(s, g, f) {
    if (g.kind[f] === 0) {
      s.drawableRenderOrder[g.index[f]] = this.position++;
    } else {
      const off = g.offscreen[f];
      if (off >= 0) s.offscreenRenderOrder[off] = this.position++;
      this.emit(s, g.nested[f]);
    }
  }
};

// src/core/binary/byte-reader.ts
var HOST_LITTLE_ENDIAN = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;
var BinaryReadError = class extends Error {
  constructor(message, offset, length2, byteLength, label) {
    super(message);
    this.offset = offset;
    this.length = length2;
    this.byteLength = byteLength;
    this.label = label;
    this.name = "BinaryReadError";
  }
};
function hex(n) {
  return "0x" + n.toString(16).padStart(8, "0");
}
var ByteReader = class _ByteReader {
  view;
  bytes;
  pos = 0;
  /** True when multi-byte values are little-endian. */
  littleEndian;
  /** Typed arrays can be copied directly when the data matches the host byte order. */
  fastPath;
  constructor(data, offset = 0, length2, littleEndian = true) {
    this.littleEndian = littleEndian;
    this.fastPath = littleEndian === HOST_LITTLE_ENDIAN;
    if (ArrayBuffer.isView(data)) {
      const base = data.byteOffset + offset;
      const len = length2 ?? data.byteLength - offset;
      if (offset < 0 || len < 0 || offset + len > data.byteLength) {
        throw new RangeError(
          `ByteReader window [${offset}, +${len}) exceeds ${data.byteLength} bytes`
        );
      }
      this.view = new DataView(data.buffer, base, len);
    } else {
      const len = length2 ?? data.byteLength - offset;
      if (offset < 0 || len < 0 || offset + len > data.byteLength) {
        throw new RangeError(
          `ByteReader window [${offset}, +${len}) exceeds ${data.byteLength} bytes`
        );
      }
      this.view = new DataView(data, offset, len);
    }
    this.bytes = new Uint8Array(this.view.buffer, this.view.byteOffset, this.view.byteLength);
  }
  /** Total number of bytes in this reader's window. */
  get byteLength() {
    return this.view.byteLength;
  }
  /** Current cursor position (relative to the window start). */
  get position() {
    return this.pos;
  }
  /** Bytes left between the cursor and the end of the window. */
  get remaining() {
    return this.view.byteLength - this.pos;
  }
  /** Moves the cursor to an absolute position (end of window is allowed). */
  seek(offset, label) {
    if (!Number.isInteger(offset) || offset < 0 || offset > this.view.byteLength) {
      throw new BinaryReadError(
        `${label ? label + ": " : ""}seek to ${offset} outside [0, ${this.view.byteLength}]`,
        offset,
        0,
        this.view.byteLength,
        label
      );
    }
    this.pos = offset;
    return this;
  }
  skip(count, label) {
    this.check(this.pos, count, label);
    this.pos += count;
    return this;
  }
  /** Throws unless `[offset, offset + length)` lies inside the window. */
  check(offset, length2, label) {
    if (!Number.isInteger(offset) || !Number.isInteger(length2) || offset < 0 || length2 < 0 || offset + length2 > this.view.byteLength) {
      const what = label ? `${label}: ` : "";
      throw new BinaryReadError(
        `${what}read of ${length2} byte(s) at ${hex(offset)} exceeds buffer of ${this.view.byteLength} byte(s)`,
        offset,
        length2,
        this.view.byteLength,
        label
      );
    }
  }
  /** Returns `true` if `[offset, offset + length)` lies inside the window. */
  inBounds(offset, length2) {
    return Number.isInteger(offset) && Number.isInteger(length2) && offset >= 0 && length2 >= 0 && offset + length2 <= this.view.byteLength;
  }
  // ---- absolute reads (do not move the cursor) ----
  u8At(offset, label) {
    this.check(offset, 1, label);
    return this.view.getUint8(offset);
  }
  i8At(offset, label) {
    this.check(offset, 1, label);
    return this.view.getInt8(offset);
  }
  u16At(offset, label) {
    this.check(offset, 2, label);
    return this.view.getUint16(offset, this.littleEndian);
  }
  i16At(offset, label) {
    this.check(offset, 2, label);
    return this.view.getInt16(offset, this.littleEndian);
  }
  u32At(offset, label) {
    this.check(offset, 4, label);
    return this.view.getUint32(offset, this.littleEndian);
  }
  i32At(offset, label) {
    this.check(offset, 4, label);
    return this.view.getInt32(offset, this.littleEndian);
  }
  f32At(offset, label) {
    this.check(offset, 4, label);
    return this.view.getFloat32(offset, this.littleEndian);
  }
  f64At(offset, label) {
    this.check(offset, 8, label);
    return this.view.getFloat64(offset, this.littleEndian);
  }
  /** 64-bit unsigned integer; throws if it does not fit a safe JS integer. */
  u64At(offset, label) {
    this.check(offset, 8, label);
    const v = this.view.getBigUint64(offset, this.littleEndian);
    if (v > BigInt(Number.MAX_SAFE_INTEGER)) {
      throw new BinaryReadError(
        `${label ? label + ": " : ""}u64 value ${v} at ${hex(offset)} exceeds 2^53-1`,
        offset,
        8,
        this.view.byteLength,
        label
      );
    }
    return Number(v);
  }
  /** Copy of `length` bytes at `offset`. */
  bytesAt(offset, length2, label) {
    this.check(offset, length2, label);
    return this.bytes.slice(offset, offset + length2);
  }
  /** Zero-copy view of `length` bytes at `offset` (shares memory with the source). */
  viewAt(offset, length2, label) {
    this.check(offset, length2, label);
    return this.bytes.subarray(offset, offset + length2);
  }
  /** `count` float32 values starting at `offset` (copied, alignment-independent). */
  f32ArrayAt(offset, count, label) {
    this.check(offset, count * 4, label);
    if (this.fastPath) return new Float32Array(this.copyBytes(offset, count * 4));
    const out = new Float32Array(count);
    for (let i = 0; i < count; i++)
      out[i] = this.view.getFloat32(offset + i * 4, this.littleEndian);
    return out;
  }
  i32ArrayAt(offset, count, label) {
    this.check(offset, count * 4, label);
    if (this.fastPath) return new Int32Array(this.copyBytes(offset, count * 4));
    const out = new Int32Array(count);
    for (let i = 0; i < count; i++) out[i] = this.view.getInt32(offset + i * 4, this.littleEndian);
    return out;
  }
  u32ArrayAt(offset, count, label) {
    this.check(offset, count * 4, label);
    const out = new Uint32Array(count);
    for (let i = 0; i < count; i++) out[i] = this.view.getUint32(offset + i * 4, this.littleEndian);
    return out;
  }
  u16ArrayAt(offset, count, label) {
    this.check(offset, count * 2, label);
    if (this.fastPath) return new Uint16Array(this.copyBytes(offset, count * 2));
    const out = new Uint16Array(count);
    for (let i = 0; i < count; i++) out[i] = this.view.getUint16(offset + i * 2, this.littleEndian);
    return out;
  }
  i16ArrayAt(offset, count, label) {
    this.check(offset, count * 2, label);
    const out = new Int16Array(count);
    for (let i = 0; i < count; i++) out[i] = this.view.getInt16(offset + i * 2, this.littleEndian);
    return out;
  }
  /**
   * Fixed-size, NUL-padded string field decoded as UTF-8. Bytes after the first
   * NUL are ignored.
   */
  fixedStringAt(offset, size, label) {
    const raw = this.viewAt(offset, size, label);
    let end = raw.indexOf(0);
    if (end < 0) end = size;
    return decodeUtf8(raw.subarray(0, end));
  }
  // ---- sequential reads (advance the cursor) ----
  u8(label) {
    const v = this.u8At(this.pos, label);
    this.pos += 1;
    return v;
  }
  i8(label) {
    const v = this.i8At(this.pos, label);
    this.pos += 1;
    return v;
  }
  u16(label) {
    const v = this.u16At(this.pos, label);
    this.pos += 2;
    return v;
  }
  i16(label) {
    const v = this.i16At(this.pos, label);
    this.pos += 2;
    return v;
  }
  u32(label) {
    const v = this.u32At(this.pos, label);
    this.pos += 4;
    return v;
  }
  i32(label) {
    const v = this.i32At(this.pos, label);
    this.pos += 4;
    return v;
  }
  f32(label) {
    const v = this.f32At(this.pos, label);
    this.pos += 4;
    return v;
  }
  f64(label) {
    const v = this.f64At(this.pos, label);
    this.pos += 8;
    return v;
  }
  u64(label) {
    const v = this.u64At(this.pos, label);
    this.pos += 8;
    return v;
  }
  readBytes(length2, label) {
    const v = this.bytesAt(this.pos, length2, label);
    this.pos += length2;
    return v;
  }
  fixedString(size, label) {
    const v = this.fixedStringAt(this.pos, size, label);
    this.pos += size;
    return v;
  }
  /** Advances the cursor to the next multiple of `alignment`. */
  align(alignment, label) {
    const rem = this.pos % alignment;
    if (rem !== 0) this.skip(alignment - rem, label);
    return this;
  }
  /** Copies bytes into a fresh, aligned ArrayBuffer. */
  copyBytes(offset, length2) {
    const out = new Uint8Array(length2);
    out.set(this.bytes.subarray(offset, offset + length2));
    return out.buffer;
  }
  /** A reader over a sub-range of this one (offsets in the child start at 0). */
  slice(offset, length2, label) {
    this.check(offset, length2, label);
    return new _ByteReader(this.view, offset, length2, this.littleEndian);
  }
};

// src/core/moc/schema.ts
var MIN_VERSION = 1;
var MAX_VERSION = 6;
var HEADER_SIZE = 64;
var MAGIC = "MOC3";
function slotTableLength(version) {
  return version >= 6 ? 1440 : 480;
}
function countTableLength(version) {
  return version >= 5 ? 64 : 32;
}
var Count = {
  Parts: 0,
  Deformers: 1,
  Warps: 2,
  Rotations: 3,
  ArtMeshes: 4,
  Parameters: 5,
  PartKeyforms: 6,
  WarpKeyforms: 7,
  RotationKeyforms: 8,
  ArtMeshKeyforms: 9,
  PositionFloats: 10,
  BindingIndexEntries: 11,
  Bands: 12,
  ParameterBindings: 13,
  KeyValues: 14,
  UvFloats: 15,
  TriangleIndexEntries: 16,
  MaskEntries: 17,
  DrawOrderGroups: 18,
  DrawOrderGroupObjects: 19,
  Glues: 20,
  GlueInfoEntries: 21,
  GlueKeyforms: 22,
  MultiplyColors: 23,
  ScreenColors: 24,
  BlendShapeParameterBindings: 25,
  BlendShapeKeyformBindings: 26,
  WarpBlendShapeTargets: 27,
  ArtMeshBlendShapeTargets: 28,
  BlendShapeConstraintIndexEntries: 29,
  BlendShapeConstraints: 30,
  BlendShapeConstraintValues: 31,
  PartBlendShapeTargets: 32,
  RotationBlendShapeTargets: 33,
  GlueBlendShapeTargets: 34,
  Offscreens: 35,
  OffscreenKeyforms: 36,
  OffscreenBlendShapeTargets: 37
};
function countSince(index) {
  if (index <= 22) return 1;
  if (index <= 31) return 4;
  if (index <= 34) return 5;
  if (index <= 37) return 6;
  return Number.POSITIVE_INFINITY;
}
var COUNT_NAMES = {
  0: "parts",
  1: "deformers",
  2: "warp deformers",
  3: "rotation deformers",
  4: "art meshes",
  5: "parameters",
  6: "part keyforms",
  7: "warp keyforms",
  8: "rotation keyforms",
  9: "art-mesh keyforms",
  10: "keyform position floats",
  11: "binding-index entries",
  12: "keyform bindings",
  13: "parameter bindings",
  14: "key values",
  15: "UV floats",
  16: "triangle-index entries",
  17: "mask entries",
  18: "draw-order groups",
  19: "draw-order group objects",
  20: "glues",
  21: "glue-info entries",
  22: "glue keyforms",
  23: "multiply-color entries",
  24: "screen-color entries",
  25: "blend-shape parameter bindings",
  26: "blend-shape keyform bindings",
  27: "warp blend-shape targets",
  28: "art-mesh blend-shape targets",
  29: "blend-shape constraint-index entries",
  30: "blend-shape constraints",
  31: "blend-shape constraint values",
  32: "part blend-shape targets",
  33: "rotation blend-shape targets",
  34: "glue blend-shape targets",
  35: "offscreens",
  36: "offscreen keyforms",
  37: "unknown v6 group"
};
var ELEMENT_SIZE = {
  name: 64,
  placeholder: 8,
  i32: 4,
  f32: 4,
  u16: 2,
  u8: 1
};
var FIELD_TABLE = [
  // Parts
  ["part.reserved", 2, "placeholder", Count.Parts],
  ["part.id", 3, "name", Count.Parts],
  ["part.band", 4, "i32", Count.Parts],
  ["part.firstKeyform", 5, "i32", Count.Parts],
  ["part.keyformCount", 6, "i32", Count.Parts],
  ["part.initiallyVisible", 7, "i32", Count.Parts],
  ["part.enabled", 8, "i32", Count.Parts],
  ["part.parent", 9, "i32", Count.Parts],
  ["part.offscreen", 152, "i32", Count.Parts, 6],
  // Deformers
  ["deformer.reserved", 10, "placeholder", Count.Deformers],
  ["deformer.id", 11, "name", Count.Deformers],
  ["deformer.band", 12, "i32", Count.Deformers],
  ["deformer.visible", 13, "i32", Count.Deformers],
  ["deformer.enabled", 14, "i32", Count.Deformers],
  ["deformer.part", 15, "i32", Count.Deformers],
  ["deformer.parent", 16, "i32", Count.Deformers],
  ["deformer.kind", 17, "i32", Count.Deformers],
  ["deformer.kindIndex", 18, "i32", Count.Deformers],
  // Warp deformers
  ["warp.band", 19, "i32", Count.Warps],
  ["warp.firstKeyform", 20, "i32", Count.Warps],
  ["warp.keyformCount", 21, "i32", Count.Warps],
  ["warp.pointCount", 22, "i32", Count.Warps],
  ["warp.rows", 23, "i32", Count.Warps],
  ["warp.columns", 24, "i32", Count.Warps],
  ["warp.bilinear", 101, "i32", Count.Warps, 2],
  ["warp.firstColor", 105, "i32", Count.Warps, 4],
  // Rotation deformers
  ["rotation.band", 25, "i32", Count.Rotations],
  ["rotation.firstKeyform", 26, "i32", Count.Rotations],
  ["rotation.keyformCount", 27, "i32", Count.Rotations],
  ["rotation.baseAngle", 28, "f32", Count.Rotations],
  ["rotation.firstColor", 106, "i32", Count.Rotations, 4],
  // Art meshes
  ["mesh.reserved0", 29, "placeholder", Count.ArtMeshes],
  ["mesh.reserved1", 30, "placeholder", Count.ArtMeshes],
  ["mesh.reserved2", 31, "placeholder", Count.ArtMeshes],
  ["mesh.reserved3", 32, "placeholder", Count.ArtMeshes],
  ["mesh.id", 33, "name", Count.ArtMeshes],
  ["mesh.band", 34, "i32", Count.ArtMeshes],
  ["mesh.firstKeyform", 35, "i32", Count.ArtMeshes],
  ["mesh.keyformCount", 36, "i32", Count.ArtMeshes],
  ["mesh.visible", 37, "i32", Count.ArtMeshes],
  ["mesh.enabled", 38, "i32", Count.ArtMeshes],
  ["mesh.part", 39, "i32", Count.ArtMeshes],
  ["mesh.deformer", 40, "i32", Count.ArtMeshes],
  ["mesh.texture", 41, "i32", Count.ArtMeshes],
  ["mesh.flags", 42, "u8", Count.ArtMeshes],
  ["mesh.vertexCount", 43, "i32", Count.ArtMeshes],
  ["mesh.firstUv", 44, "i32", Count.ArtMeshes],
  ["mesh.firstTriangleIndex", 45, "i32", Count.ArtMeshes],
  ["mesh.triangleIndexCount", 46, "i32", Count.ArtMeshes],
  ["mesh.firstMask", 47, "i32", Count.ArtMeshes],
  ["mesh.maskCount", 48, "i32", Count.ArtMeshes],
  ["mesh.firstColor", 107, "i32", Count.ArtMeshes, 4],
  ["mesh.blendMode", 153, "i32", Count.ArtMeshes, 6],
  // Parameters
  ["parameter.reserved", 49, "placeholder", Count.Parameters],
  ["parameter.id", 50, "name", Count.Parameters],
  ["parameter.max", 51, "f32", Count.Parameters],
  ["parameter.min", 52, "f32", Count.Parameters],
  ["parameter.default", 53, "f32", Count.Parameters],
  ["parameter.repeat", 54, "i32", Count.Parameters],
  ["parameter.decimals", 55, "i32", Count.Parameters],
  ["parameter.firstBinding", 56, "i32", Count.Parameters],
  ["parameter.bindingCount", 57, "i32", Count.Parameters],
  ["parameter.reserved4", 102, "placeholder", Count.Parameters, 4],
  ["parameter.firstKey", 103, "i32", Count.Parameters, 4],
  ["parameter.keyCount", 104, "i32", Count.Parameters, 4],
  ["parameter.type", 114, "i32", Count.Parameters, 4],
  ["parameter.firstBlendShapeBinding", 115, "i32", Count.Parameters, 4],
  ["parameter.blendShapeBindingCount", 116, "i32", Count.Parameters, 4],
  // Keyforms
  ["partKeyform.drawOrder", 58, "f32", Count.PartKeyforms],
  ["partKeyform.offscreenKeyform", 160, "i32", Count.PartKeyforms, 6],
  ["warpKeyform.opacity", 59, "f32", Count.WarpKeyforms],
  ["warpKeyform.firstPosition", 60, "i32", Count.WarpKeyforms],
  ["warpKeyform.multiplyColor", 137, "i32", Count.WarpKeyforms, 5],
  ["warpKeyform.screenColor", 138, "i32", Count.WarpKeyforms, 5],
  ["rotationKeyform.opacity", 61, "f32", Count.RotationKeyforms],
  ["rotationKeyform.angle", 62, "f32", Count.RotationKeyforms],
  ["rotationKeyform.originX", 63, "f32", Count.RotationKeyforms],
  ["rotationKeyform.originY", 64, "f32", Count.RotationKeyforms],
  ["rotationKeyform.scale", 65, "f32", Count.RotationKeyforms],
  ["rotationKeyform.mirrorX", 66, "i32", Count.RotationKeyforms],
  ["rotationKeyform.mirrorY", 67, "i32", Count.RotationKeyforms],
  ["rotationKeyform.multiplyColor", 139, "i32", Count.RotationKeyforms, 5],
  ["rotationKeyform.screenColor", 140, "i32", Count.RotationKeyforms, 5],
  ["meshKeyform.opacity", 68, "f32", Count.ArtMeshKeyforms],
  ["meshKeyform.drawOrder", 69, "f32", Count.ArtMeshKeyforms],
  ["meshKeyform.firstPosition", 70, "i32", Count.ArtMeshKeyforms],
  ["meshKeyform.multiplyColor", 141, "i32", Count.ArtMeshKeyforms, 5],
  ["meshKeyform.screenColor", 142, "i32", Count.ArtMeshKeyforms, 5],
  ["offscreenKeyform.opacity", 161, "f32", Count.OffscreenKeyforms, 6],
  ["offscreenKeyform.multiplyColor", 162, "i32", Count.OffscreenKeyforms, 6],
  ["offscreenKeyform.screenColor", 163, "i32", Count.OffscreenKeyforms, 6],
  ["glueKeyform.intensity", 100, "f32", Count.GlueKeyforms],
  // Shared pools and bindings
  ["positions", 71, "f32", Count.PositionFloats],
  ["bindingIndex", 72, "i32", Count.BindingIndexEntries],
  ["band.firstEntry", 73, "i32", Count.Bands],
  ["band.entryCount", 74, "i32", Count.Bands],
  ["binding.firstKey", 75, "i32", Count.ParameterBindings],
  ["binding.keyCount", 76, "i32", Count.ParameterBindings],
  ["keys", 77, "f32", Count.KeyValues],
  ["uvs", 78, "f32", Count.UvFloats],
  ["triangleIndices", 79, "u16", Count.TriangleIndexEntries],
  ["maskEntries", 80, "i32", Count.MaskEntries],
  // Draw-order groups
  ["group.firstObject", 81, "i32", Count.DrawOrderGroups],
  ["group.objectCount", 82, "i32", Count.DrawOrderGroups],
  ["group.entryCount", 83, "i32", Count.DrawOrderGroups],
  ["group.maxDrawOrder", 84, "i32", Count.DrawOrderGroups],
  ["group.minDrawOrder", 85, "i32", Count.DrawOrderGroups],
  ["groupObject.kind", 86, "i32", Count.DrawOrderGroupObjects],
  ["groupObject.index", 87, "i32", Count.DrawOrderGroupObjects],
  ["groupObject.nestedGroup", 88, "i32", Count.DrawOrderGroupObjects],
  // Glues
  ["glue.reserved", 89, "placeholder", Count.Glues],
  ["glue.id", 90, "name", Count.Glues],
  ["glue.band", 91, "i32", Count.Glues],
  ["glue.firstKeyform", 92, "i32", Count.Glues],
  ["glue.keyformCount", 93, "i32", Count.Glues],
  ["glue.meshA", 94, "i32", Count.Glues],
  ["glue.meshB", 95, "i32", Count.Glues],
  ["glue.firstInfo", 96, "i32", Count.Glues],
  ["glue.infoCount", 97, "i32", Count.Glues],
  ["glueInfo.weight", 98, "f32", Count.GlueInfoEntries],
  ["glueInfo.vertex", 99, "u16", Count.GlueInfoEntries],
  // Colors (v4)
  ["multiplyColor.r", 108, "f32", Count.MultiplyColors, 4],
  ["multiplyColor.g", 109, "f32", Count.MultiplyColors, 4],
  ["multiplyColor.b", 110, "f32", Count.MultiplyColors, 4],
  ["screenColor.r", 111, "f32", Count.ScreenColors, 4],
  ["screenColor.g", 112, "f32", Count.ScreenColors, 4],
  ["screenColor.b", 113, "f32", Count.ScreenColors, 4],
  // Blend shapes (v4, v5)
  ["bsBinding.firstKey", 117, "i32", Count.BlendShapeParameterBindings, 4],
  ["bsBinding.keyCount", 118, "i32", Count.BlendShapeParameterBindings, 4],
  ["bsBinding.baseKey", 119, "i32", Count.BlendShapeParameterBindings, 4],
  ["bsKeyformBinding.binding", 120, "i32", Count.BlendShapeKeyformBindings, 4],
  ["bsKeyformBinding.firstKeyform", 121, "i32", Count.BlendShapeKeyformBindings, 4],
  ["bsKeyformBinding.keyformCount", 122, "i32", Count.BlendShapeKeyformBindings, 4],
  ["bsKeyformBinding.firstConstraintEntry", 123, "i32", Count.BlendShapeKeyformBindings, 4],
  ["bsKeyformBinding.constraintEntryCount", 124, "i32", Count.BlendShapeKeyformBindings, 4],
  ["warpTarget.warp", 125, "i32", Count.WarpBlendShapeTargets, 4],
  ["warpTarget.firstBinding", 126, "i32", Count.WarpBlendShapeTargets, 4],
  ["warpTarget.bindingCount", 127, "i32", Count.WarpBlendShapeTargets, 4],
  ["meshTarget.mesh", 128, "i32", Count.ArtMeshBlendShapeTargets, 4],
  ["meshTarget.firstBinding", 129, "i32", Count.ArtMeshBlendShapeTargets, 4],
  ["meshTarget.bindingCount", 130, "i32", Count.ArtMeshBlendShapeTargets, 4],
  ["constraintIndex", 131, "i32", Count.BlendShapeConstraintIndexEntries, 4],
  ["constraint.parameter", 132, "i32", Count.BlendShapeConstraints, 4],
  ["constraint.firstValue", 133, "i32", Count.BlendShapeConstraints, 4],
  ["constraint.valueCount", 134, "i32", Count.BlendShapeConstraints, 4],
  ["constraintValue.key", 135, "f32", Count.BlendShapeConstraintValues, 4],
  ["constraintValue.weight", 136, "f32", Count.BlendShapeConstraintValues, 4],
  ["partTarget.part", 143, "i32", Count.PartBlendShapeTargets, 5],
  ["partTarget.firstBinding", 144, "i32", Count.PartBlendShapeTargets, 5],
  ["partTarget.bindingCount", 145, "i32", Count.PartBlendShapeTargets, 5],
  ["rotationTarget.rotation", 146, "i32", Count.RotationBlendShapeTargets, 5],
  ["rotationTarget.firstBinding", 147, "i32", Count.RotationBlendShapeTargets, 5],
  ["rotationTarget.bindingCount", 148, "i32", Count.RotationBlendShapeTargets, 5],
  ["glueTarget.glue", 149, "i32", Count.GlueBlendShapeTargets, 5],
  ["glueTarget.firstBinding", 150, "i32", Count.GlueBlendShapeTargets, 5],
  ["glueTarget.bindingCount", 151, "i32", Count.GlueBlendShapeTargets, 5],
  // Offscreens (v6)
  ["offscreen.reserved", 154, "placeholder", Count.Offscreens, 6],
  ["offscreen.part", 155, "i32", Count.Offscreens, 6],
  ["offscreen.flags", 156, "u8", Count.Offscreens, 6],
  ["offscreen.blendMode", 157, "i32", Count.Offscreens, 6],
  ["offscreen.firstMask", 158, "i32", Count.Offscreens, 6],
  ["offscreen.maskCount", 159, "i32", Count.Offscreens, 6],
  // Offscreen blend-shape targets (v6): their keyforms are offscreen keyforms.
  ["offscreenTarget.offscreen", 164, "i32", Count.OffscreenBlendShapeTargets, 6],
  ["offscreenTarget.firstBinding", 165, "i32", Count.OffscreenBlendShapeTargets, 6],
  ["offscreenTarget.bindingCount", 166, "i32", Count.OffscreenBlendShapeTargets, 6]
];
var FIELDS = FIELD_TABLE.map((row) => ({
  key: row[0],
  slot: row[1],
  type: row[2],
  count: row[3],
  since: row.length > 4 ? row[4] : 1
}));
var COUNT_TABLE_SLOT = 0;
var CANVAS_SLOT = 1;
var CANVAS_BLOCK_SIZE = 64;
function fieldsForVersion(version) {
  return FIELDS.filter((fs) => fs.since <= version);
}

// src/core/moc/read.ts
var MocFormatError = class extends Error {
  constructor(message, code = "invalid") {
    super(message);
    this.code = code;
    this.name = "MocFormatError";
  }
};
function fail(message, code = "invalid") {
  throw new MocFormatError(message, code);
}
function readNames(r, offset, count, field) {
  const out = new Array(count);
  for (let i = 0; i < count; i++) {
    const raw = r.viewAt(offset + i * 64, 64, field.key);
    const end = raw.indexOf(0);
    if (end < 0)
      fail(`${field.key}[${i}]: name has no NUL terminator within 64 bytes`, "name-terminator");
    out[i] = decodeUtf8(raw.subarray(0, end));
  }
  return out;
}
function readMocSections(data, options = {}) {
  try {
    return readUnchecked(data, options.lenient === true);
  } catch (e) {
    if (e instanceof MocFormatError) throw e;
    if (e instanceof BinaryReadError) throw new MocFormatError(e.message, "section-bounds");
    throw e;
  }
}
function readUnchecked(data, lenient) {
  const issues = [];
  const bytes = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data);
  const byteLength = bytes.byteLength;
  if (byteLength < HEADER_SIZE)
    fail(`file is ${byteLength} bytes, shorter than the 64-byte header`, "file-length");
  const magic = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  if (magic !== MAGIC) fail(`bad magic ${JSON.stringify(magic)} (expected "MOC3")`, "magic");
  const version = bytes[4];
  if (version < MIN_VERSION || version > MAX_VERSION) {
    fail(
      `unsupported file version ${version} (supported ${MIN_VERSION}\u2013${MAX_VERSION})`,
      "version"
    );
  }
  if (byteLength % 64 !== 0) {
    const message = `file length ${byteLength} is not a multiple of 64`;
    if (!lenient) fail(message, "file-length");
    issues.push({ code: "file-length", message });
  }
  const bigEndian = bytes[5] !== 0;
  const r = new ByteReader(bytes, 0, byteLength, !bigEndian);
  const slotCount = slotTableLength(version);
  if (HEADER_SIZE + slotCount * 4 > byteLength) {
    fail(`offset table (${slotCount} slots) extends past end of file`, "section-bounds");
  }
  const slots = r.u32ArrayAt(HEADER_SIZE, slotCount, "offset table");
  const countOffset = slots[COUNT_TABLE_SLOT];
  const countEntries = countTableLength(version);
  if (countOffset + countEntries * 4 > byteLength)
    fail(`count table at ${countOffset} extends past end of file`, "section-bounds");
  const rawCounts = r.i32ArrayAt(countOffset, countEntries, "count table");
  const counts = new Int32Array(countEntries);
  for (let i = 0; i < countEntries; i++) {
    if (countSince(i) > version) continue;
    const n = rawCounts[i];
    if (n < 0) fail(`negative count ${n} for ${COUNT_NAMES[i] ?? `count ${i}`}`, "negative-count");
    counts[i] = n;
  }
  const canvasOffset = slots[CANVAS_SLOT];
  if (canvasOffset + CANVAS_BLOCK_SIZE > byteLength)
    fail(`canvas block at ${canvasOffset} extends past end of file`, "section-bounds");
  const canvas = {
    pixelsPerUnit: r.f32At(canvasOffset),
    originX: r.f32At(canvasOffset + 4),
    originY: r.f32At(canvasOffset + 8),
    width: r.f32At(canvasOffset + 12),
    height: r.f32At(canvasOffset + 16),
    flags: r.u8At(canvasOffset + 20)
  };
  const fields = /* @__PURE__ */ new Map();
  const sections = [
    {
      slot: COUNT_TABLE_SLOT,
      what: "count table",
      start: countOffset,
      end: countOffset + countEntries * 4
    },
    {
      slot: CANVAS_SLOT,
      what: "canvas block",
      start: canvasOffset,
      end: canvasOffset + CANVAS_BLOCK_SIZE
    }
  ];
  for (const field of fieldsForVersion(version)) {
    const count = counts[field.count];
    const offset = slots[field.slot];
    const size = count * ELEMENT_SIZE[field.type];
    if (count > 0 && offset + size > byteLength) {
      fail(
        `section ${field.key} (slot ${field.slot}, ${count} \xD7 ${ELEMENT_SIZE[field.type]} bytes at ${offset}) extends past end of file (${byteLength} bytes)`,
        "section-bounds"
      );
    }
    if (size > 0)
      sections.push({
        slot: field.slot,
        what: `section ${field.key}`,
        start: offset,
        end: offset + size
      });
    let value;
    switch (field.type) {
      case "placeholder":
        value = null;
        break;
      case "name":
        value = readNames(r, offset, count, field);
        break;
      case "i32":
        value = count ? r.i32ArrayAt(offset, count, field.key) : new Int32Array(0);
        break;
      case "f32":
        value = count ? r.f32ArrayAt(offset, count, field.key) : new Float32Array(0);
        break;
      case "u16":
        value = count ? r.u16ArrayAt(offset, count, field.key) : new Uint16Array(0);
        break;
      case "u8":
        value = count ? r.bytesAt(offset, count, field.key) : new Uint8Array(0);
        break;
    }
    fields.set(field.key, value);
  }
  const order = slotOrderProblem(sections, HEADER_SIZE + slotCount * 4);
  if (order) {
    if (!lenient) fail(order, "slot-order");
    issues.push({ code: "slot-order", message: order });
  }
  return { version, bigEndian, byteLength, counts, canvas, fields, issues };
}
function slotOrderProblem(sections, tableEnd) {
  const inOrder = [...sections].sort((a, b) => a.slot - b.slot);
  let prev = { what: "the offset table", slot: -1, end: tableEnd };
  for (const s of inOrder) {
    if (s.start < prev.end)
      return `${s.what} (slot ${s.slot}) starts at byte ${s.start}, before the end (${prev.end}) of ${prev.slot >= 0 ? `${prev.what} (slot ${prev.slot})` : prev.what}: sections must be in slot order without overlaps`;
    prev = s;
  }
  return null;
}
var SectionAccess = class {
  constructor(sections) {
    this.sections = sections;
  }
  has(key) {
    return this.sections.fields.has(key);
  }
  i32(key) {
    const v = this.sections.fields.get(key);
    if (v === void 0) return new Int32Array(0);
    if (!(v instanceof Int32Array)) throw new Error(`${key} is not an i32 field`);
    return v;
  }
  f32(key) {
    const v = this.sections.fields.get(key);
    if (v === void 0) return new Float32Array(0);
    if (!(v instanceof Float32Array)) throw new Error(`${key} is not an f32 field`);
    return v;
  }
  u16(key) {
    const v = this.sections.fields.get(key);
    if (v === void 0) return new Uint16Array(0);
    if (!(v instanceof Uint16Array)) throw new Error(`${key} is not a u16 field`);
    return v;
  }
  u8(key) {
    const v = this.sections.fields.get(key);
    if (v === void 0) return new Uint8Array(0);
    if (!(v instanceof Uint8Array)) throw new Error(`${key} is not a u8 field`);
    return v;
  }
  names(key) {
    const v = this.sections.fields.get(key);
    if (v === void 0) return [];
    if (!Array.isArray(v)) throw new Error(`${key} is not a name field`);
    return v;
  }
  count(index) {
    return this.sections.counts[index] ?? 0;
  }
};

// src/core/moc/model.ts
var WARP_KIND = 0;
var ROTATION_KIND = 1;
var Checker = class {
  check(cond, message) {
    if (!cond) throw new MocFormatError(message());
  }
  /** `i` must be an integer in [lo, hi). */
  index(i, lo, hi, what) {
    if (!(Number.isInteger(i) && i >= lo && i < hi)) {
      throw new MocFormatError(`${what()}: index ${i} out of range [${lo}, ${hi})`);
    }
  }
  /** [first, first + count) must lie within [0, total). An empty range may start anywhere. */
  range(first, count, total, what) {
    if (count < 0) throw new MocFormatError(`${what()}: negative count ${count}`);
    if (count === 0) return;
    if (!(first >= 0 && first + count <= total)) {
      throw new MocFormatError(
        `${what()}: range [${first}, ${first + count}) out of bounds (0\u2026${total})`
      );
    }
  }
};
function loadMoc(data, options = {}) {
  return buildModel(readMocSections(data), options);
}
function buildModel(sections, options = {}) {
  const loadWarnings = [];
  const s = new SectionAccess(sections);
  const v = sections.version;
  const c = new Checker();
  const n = {
    parts: s.count(Count.Parts),
    deformers: s.count(Count.Deformers),
    warps: s.count(Count.Warps),
    rotations: s.count(Count.Rotations),
    meshes: s.count(Count.ArtMeshes),
    parameters: s.count(Count.Parameters),
    partKeyforms: s.count(Count.PartKeyforms),
    warpKeyforms: s.count(Count.WarpKeyforms),
    rotationKeyforms: s.count(Count.RotationKeyforms),
    meshKeyforms: s.count(Count.ArtMeshKeyforms),
    positions: s.count(Count.PositionFloats),
    bindingEntries: s.count(Count.BindingIndexEntries),
    bands: s.count(Count.Bands),
    bindings: s.count(Count.ParameterBindings),
    keys: s.count(Count.KeyValues),
    uvs: s.count(Count.UvFloats),
    triangleEntries: s.count(Count.TriangleIndexEntries),
    maskEntries: s.count(Count.MaskEntries),
    groups: s.count(Count.DrawOrderGroups),
    groupObjects: s.count(Count.DrawOrderGroupObjects),
    glues: s.count(Count.Glues),
    glueInfos: s.count(Count.GlueInfoEntries),
    glueKeyforms: s.count(Count.GlueKeyforms),
    multiplyColors: s.count(Count.MultiplyColors),
    screenColors: s.count(Count.ScreenColors),
    bsBindings: s.count(Count.BlendShapeParameterBindings),
    bsKeyformBindings: s.count(Count.BlendShapeKeyformBindings),
    constraintEntries: s.count(Count.BlendShapeConstraintIndexEntries),
    constraints: s.count(Count.BlendShapeConstraints),
    constraintValues: s.count(Count.BlendShapeConstraintValues),
    offscreens: s.count(Count.Offscreens),
    offscreenKeyforms: s.count(Count.OffscreenKeyforms)
  };
  const keys = s.f32("keys");
  const bindingFirstKey = s.i32("binding.firstKey");
  const bindingKeyCount = s.i32("binding.keyCount");
  const bindingKeys = [];
  const keysAt = (first, count, what) => {
    c.range(first, count, n.keys, what);
    c.check(count >= 1, () => `${what()}: has no keys`);
    const k = keys.subarray(first, first + count);
    for (let i = 1; i < k.length; i++) {
      c.check(
        k[i] > k[i - 1],
        () => `${what()}: keys are not strictly ascending (${k[i - 1]} then ${k[i]})`
      );
    }
    return k;
  };
  for (let b = 0; b < n.bindings; b++) {
    bindingKeys.push(
      keysAt(bindingFirstKey[b], bindingKeyCount[b], () => `parameter binding ${b}`)
    );
  }
  for (const key of [
    "part.initiallyVisible",
    "part.enabled",
    "deformer.visible",
    "deformer.enabled",
    "mesh.visible",
    "mesh.enabled",
    "parameter.repeat"
  ]) {
    const values = s.i32(key);
    for (let i = 0; i < values.length; i++)
      c.check(
        values[i] === 0 || values[i] === 1,
        () => `${key} ${i}: ${values[i]} is not a flag value (0 or 1)`
      );
  }
  const pIds = s.names("parameter.id");
  const pMin = s.f32("parameter.min");
  const pMax = s.f32("parameter.max");
  const pFirstBinding = s.i32("parameter.firstBinding");
  const pBindingCount = s.i32("parameter.bindingCount");
  const pDecimals = s.i32("parameter.decimals");
  const bindingParameter = new Int32Array(n.bindings).fill(-1);
  const pType = new Uint8Array(n.parameters);
  const pTypeRaw = s.i32("parameter.type");
  for (let p = 0; p < n.parameters; p++) {
    const what = () => `parameter ${p} (${pIds[p]})`;
    c.check(!(pMin[p] > pMax[p]), () => `${what()}: min ${pMin[p]} > max ${pMax[p]}`);
    c.check(pDecimals[p] >= 0, () => `${what()}: negative decimal places ${pDecimals[p]}`);
    c.range(pFirstBinding[p], pBindingCount[p], n.bindings, () => `${what()} bindings`);
    for (let b = pFirstBinding[p]; b < pFirstBinding[p] + pBindingCount[p]; b++) {
      c.check(bindingParameter[b] === -1, () => `parameter binding ${b} is owned twice`);
      bindingParameter[b] = p;
    }
    if (v >= 4) {
      const t = pTypeRaw[p];
      c.check(t === 0 || t === 1, () => `${what()}: unknown type ${t}`);
      pType[p] = t;
    }
  }
  for (let b = 0; b < n.bindings; b++) {
    c.check(
      bindingParameter[b] !== -1,
      () => `parameter binding ${b} is not owned by any parameter`
    );
  }
  const keyLists = [];
  if (v >= 4) {
    const firstKey = s.i32("parameter.firstKey");
    const keyCount = s.i32("parameter.keyCount");
    for (let p = 0; p < n.parameters; p++) {
      c.range(firstKey[p], keyCount[p], n.keys, () => `parameter ${p} (${pIds[p]}) key list`);
      keyLists.push(keys.slice(firstKey[p], firstKey[p] + keyCount[p]));
    }
  } else {
    for (let p = 0; p < n.parameters; p++) {
      const set = /* @__PURE__ */ new Set();
      for (let b = pFirstBinding[p]; b < pFirstBinding[p] + pBindingCount[p]; b++) {
        for (const k of bindingKeys[b]) set.add(k);
      }
      keyLists.push(Float32Array.from([...set].sort((a, b) => a - b)));
    }
  }
  const bandFirst = s.i32("band.firstEntry");
  const bandCount = s.i32("band.entryCount");
  const bindingIndex = s.i32("bindingIndex");
  for (let e = 0; e < n.bindingEntries; e++) {
    c.index(bindingIndex[e], 0, n.bindings, () => `binding-index entry ${e}`);
  }
  const bands = [];
  for (let b = 0; b < n.bands; b++) {
    c.range(bandFirst[b], bandCount[b], n.bindingEntries, () => `keyform binding ${b}`);
    const list = bindingIndex.slice(bandFirst[b], bandFirst[b] + bandCount[b]);
    const strides = new Int32Array(list.length);
    let size = 1;
    for (let j = 0; j < list.length; j++) {
      strides[j] = size;
      size *= bindingKeys[list[j]].length;
      c.check(size <= 2147483647, () => `keyform binding ${b}: keyform count overflows`);
    }
    bands.push({ bindings: list, strides, keyformCount: size });
  }
  const keyformRange = (band, first, count, total, what) => {
    c.index(band, 0, n.bands, () => `${what()} keyform binding`);
    c.range(first, count, total, () => `${what()} keyforms`);
    const expected = bands[band].keyformCount;
    c.check(
      count === expected,
      () => `${what()}: ${count} keyforms but its bindings need ${expected}`
    );
  };
  const multiplyColors = new Float32Array(n.multiplyColors * 3);
  const screenColors = new Float32Array(n.screenColors * 3);
  if (v >= 4) {
    const [mr, mg, mb] = [
      s.f32("multiplyColor.r"),
      s.f32("multiplyColor.g"),
      s.f32("multiplyColor.b")
    ];
    for (let i = 0; i < n.multiplyColors; i++) multiplyColors.set([mr[i], mg[i], mb[i]], i * 3);
    const [sr, sg, sb] = [s.f32("screenColor.r"), s.f32("screenColor.g"), s.f32("screenColor.b")];
    for (let i = 0; i < n.screenColors; i++) screenColors.set([sr[i], sg[i], sb[i]], i * 3);
  }
  const noColors = (count) => ({
    multiply: new Int32Array(count).fill(-1),
    screen: new Int32Array(count).fill(-1)
  });
  const v5Colors = (mKey, sKey) => ({
    multiply: Int32Array.from(s.i32(mKey)),
    screen: Int32Array.from(s.i32(sKey))
  });
  const checkOwnColors = (colors, what) => {
    for (let k = 0; k < colors.multiply.length; k++) {
      c.index(
        colors.multiply[k],
        0,
        n.multiplyColors,
        () => `${what} keyform ${k} multiply color`
      );
      c.index(colors.screen[k], 0, n.screenColors, () => `${what} keyform ${k} screen color`);
    }
  };
  const checkColors = (colors, what) => {
    for (let k = 0; k < colors.multiply.length; k++) {
      c.index(
        colors.multiply[k],
        0,
        n.multiplyColors,
        () => `${what} keyform ${k} multiply color`
      );
      c.index(colors.screen[k], 0, n.screenColors, () => `${what} keyform ${k} screen color`);
    }
  };
  const v4Colors = (target2, first, count, firstColor, what) => {
    c.range(
      firstColor,
      count,
      Math.min(n.multiplyColors, n.screenColors),
      () => `${what()} colors`
    );
    for (let k = 0; k < count; k++) {
      target2.multiply[first + k] = firstColor + k;
      target2.screen[first + k] = firstColor + k;
    }
  };
  const partIds = s.names("part.id");
  const partBand = s.i32("part.band");
  const partFirst = s.i32("part.firstKeyform");
  const partCount = s.i32("part.keyformCount");
  const partParent = s.i32("part.parent");
  const partOffscreen = v >= 6 ? s.i32("part.offscreen") : new Int32Array(n.parts).fill(-1);
  const partInitial = new Float32Array(n.parts);
  const partEnabled = new Uint8Array(n.parts);
  const rawInitial = s.i32("part.initiallyVisible");
  const rawPartEnabled = s.i32("part.enabled");
  for (let i = 0; i < n.parts; i++) {
    const what = () => `part ${i} (${partIds[i]})`;
    c.check(
      partParent[i] >= -1 && partParent[i] < i,
      () => `${what()}: parent ${partParent[i]} must be -1 or an earlier part`
    );
    keyformRange(partBand[i], partFirst[i], partCount[i], n.partKeyforms, what);
    c.index(partOffscreen[i], -1, n.offscreens, () => `${what()} offscreen`);
    partInitial[i] = rawInitial[i] === 1 ? 1 : 0;
    partEnabled[i] = rawPartEnabled[i] !== 0 ? 1 : 0;
  }
  const dIds = s.names("deformer.id");
  const dKind = s.i32("deformer.kind");
  const dKindIndex = s.i32("deformer.kindIndex");
  const dPart = s.i32("deformer.part");
  const dParent = s.i32("deformer.parent");
  const dBandRaw = s.i32("deformer.band");
  const dEnabledRaw = s.i32("deformer.enabled");
  const dKindU8 = new Uint8Array(n.deformers);
  const dBand = new Int32Array(n.deformers);
  const dEnabled = new Uint8Array(n.deformers);
  const warpBand = s.i32("warp.band");
  const rotBand = s.i32("rotation.band");
  for (let d = 0; d < n.deformers; d++) {
    const what = () => `deformer ${d} (${dIds[d]})`;
    const kind2 = dKind[d];
    c.check(kind2 === WARP_KIND || kind2 === ROTATION_KIND, () => `${what()}: unknown kind ${kind2}`);
    c.index(
      dKindIndex[d],
      0,
      kind2 === WARP_KIND ? n.warps : n.rotations,
      () => `${what()} ${kind2 === WARP_KIND ? "warp" : "rotation"} record`
    );
    c.index(dPart[d], -1, n.parts, () => `${what()} owning part`);
    c.check(
      dParent[d] >= -1 && dParent[d] < d,
      () => `${what()}: parent ${dParent[d]} must be -1 or an earlier deformer`
    );
    c.index(dBandRaw[d], 0, n.bands, () => `${what()} keyform binding`);
    dKindU8[d] = kind2;
    dBand[d] = kind2 === WARP_KIND ? warpBand[dKindIndex[d]] : rotBand[dKindIndex[d]];
    dEnabled[d] = dEnabledRaw[d] !== 0 ? 1 : 0;
  }
  const warpFirst = s.i32("warp.firstKeyform");
  const warpCount = s.i32("warp.keyformCount");
  const warpRows = s.i32("warp.rows");
  const warpCols = s.i32("warp.columns");
  const warpPoints = s.i32("warp.pointCount");
  const warpBilinear = new Uint8Array(n.warps);
  const rawBilinear = v >= 2 ? s.i32("warp.bilinear") : new Int32Array(n.warps);
  const warpColors = v >= 5 ? v5Colors("warpKeyform.multiplyColor", "warpKeyform.screenColor") : noColors(n.warpKeyforms);
  if (v >= 5) checkOwnColors(warpColors, "warp");
  const warpFirstPosition = s.i32("warpKeyform.firstPosition");
  const warpFirstColor = s.i32("warp.firstColor");
  const checkPositions = (first, k, floats, what) => {
    c.range(first[k], floats, n.positions, () => `${what()} keyform ${k} positions`);
  };
  for (let w = 0; w < n.warps; w++) {
    const what = () => `warp ${w}`;
    const R = warpRows[w];
    const C = warpCols[w];
    c.check(R >= 1 && C >= 1, () => `${what()}: grid of ${R}\xD7${C} cells`);
    c.check(
      warpPoints[w] === (R + 1) * (C + 1),
      () => `${what()}: ${warpPoints[w]} grid points, expected (R+1)(C+1) = ${(R + 1) * (C + 1)}`
    );
    keyformRange(warpBand[w], warpFirst[w], warpCount[w], n.warpKeyforms, what);
    for (let k = warpFirst[w]; k < warpFirst[w] + warpCount[w]; k++)
      checkPositions(warpFirstPosition, k, 2 * warpPoints[w], what);
    if (v >= 4) v4Colors(warpColors, warpFirst[w], warpCount[w], warpFirstColor[w], what);
    warpBilinear[w] = rawBilinear[w] !== 0 ? 1 : 0;
  }
  if (v >= 5) checkColors(warpColors, "warp");
  const rotFirst = s.i32("rotation.firstKeyform");
  const rotCount = s.i32("rotation.keyformCount");
  const rotColors = v >= 5 ? v5Colors("rotationKeyform.multiplyColor", "rotationKeyform.screenColor") : noColors(n.rotationKeyforms);
  if (v >= 5) checkOwnColors(rotColors, "rotation");
  const rotFirstColor = s.i32("rotation.firstColor");
  for (let r = 0; r < n.rotations; r++) {
    const what = () => `rotation ${r}`;
    keyformRange(rotBand[r], rotFirst[r], rotCount[r], n.rotationKeyforms, what);
    if (v >= 4) v4Colors(rotColors, rotFirst[r], rotCount[r], rotFirstColor[r], what);
  }
  if (v >= 5) checkColors(rotColors, "rotation");
  const toU8 = (a) => Uint8Array.from(a, (x) => x !== 0 ? 1 : 0);
  const mIds = s.names("mesh.id");
  const mBand = s.i32("mesh.band");
  const mFirst = s.i32("mesh.firstKeyform");
  const mCount = s.i32("mesh.keyformCount");
  const mPart = s.i32("mesh.part");
  const mDeformer = s.i32("mesh.deformer");
  const mTexture = s.i32("mesh.texture");
  const mFlags = s.u8("mesh.flags");
  const mVertexCount = s.i32("mesh.vertexCount");
  const mFirstUv = s.i32("mesh.firstUv");
  const mFirstTri = s.i32("mesh.firstTriangleIndex");
  const mTriCount = s.i32("mesh.triangleIndexCount");
  const mFirstMask = s.i32("mesh.firstMask");
  const mMaskCount = s.i32("mesh.maskCount");
  const mFirstColor = s.i32("mesh.firstColor");
  const uvsAll = s.f32("uvs");
  const trisAll = s.u16("triangleIndices");
  const masksAll = s.i32("maskEntries");
  for (let e = 0; e < masksAll.length; e++)
    c.index(masksAll[e], -1, n.meshes, () => `mask entry ${e}`);
  const meshFirstPosition = s.i32("meshKeyform.firstPosition");
  const meshColors = v >= 5 ? v5Colors("meshKeyform.multiplyColor", "meshKeyform.screenColor") : noColors(n.meshKeyforms);
  if (v >= 5) checkOwnColors(meshColors, "art-mesh");
  const uvs = [];
  const triangles = [];
  const masks = [];
  const blendMode = new Int32Array(n.meshes);
  const rawBlend = s.i32("mesh.blendMode");
  for (let m = 0; m < n.meshes; m++) {
    const what = () => `art mesh ${m} (${mIds[m]})`;
    const V = mVertexCount[m];
    c.check(V >= 0, () => `${what()}: negative vertex count`);
    keyformRange(mBand[m], mFirst[m], mCount[m], n.meshKeyforms, what);
    c.index(mPart[m], -1, n.parts, () => `${what()} parent part`);
    c.index(mDeformer[m], -1, n.deformers, () => `${what()} parent deformer`);
    c.check(mTexture[m] >= 0, () => `${what()}: negative texture index ${mTexture[m]}`);
    c.range(mFirstUv[m], 2 * V, n.uvs, () => `${what()} UVs`);
    uvs.push(uvsAll.subarray(mFirstUv[m], mFirstUv[m] + 2 * V));
    c.range(mFirstTri[m], mTriCount[m], n.triangleEntries, () => `${what()} triangles`);
    c.check(
      mTriCount[m] % 3 === 0,
      () => `${what()}: ${mTriCount[m]} triangle indices, not a multiple of 3`
    );
    const tri = trisAll.subarray(mFirstTri[m], mFirstTri[m] + mTriCount[m]);
    for (let i = 0; i < tri.length; i++)
      c.check(tri[i] < V, () => `${what()}: triangle index ${tri[i]} \u2265 vertex count ${V}`);
    triangles.push(tri);
    c.range(mFirstMask[m], mMaskCount[m], n.maskEntries, () => `${what()} masks`);
    const mk = masksAll.subarray(mFirstMask[m], mFirstMask[m] + mMaskCount[m]);
    masks.push(Int32Array.from(mk).filter((e) => e !== -1));
    for (let k = mFirst[m]; k < mFirst[m] + mCount[m]; k++)
      checkPositions(meshFirstPosition, k, 2 * V, what);
    if (v >= 4) v4Colors(meshColors, mFirst[m], mCount[m], mFirstColor[m], what);
    const flags = mFlags[m];
    blendMode[m] = v >= 6 ? rawBlend[m] : flags & 1 ? 1 : flags & 2 ? 2 : 0;
  }
  if (v >= 5) checkColors(meshColors, "art-mesh");
  for (let i = 0; i < n.meshes && i < n.meshKeyforms; i++) {
    const end = meshFirstPosition[i] + 2 * mVertexCount[i];
    c.check(
      end >= 0 && end <= n.positions,
      () => `art-mesh keyform ${i}: start ${meshFirstPosition[i]} + the ${2 * mVertexCount[i]} position floats of art mesh ${i} ends outside [0, ${n.positions}] (the official check rejects it)`
    );
  }
  for (let i = 0; i < n.warps && i < n.warpKeyforms; i++) {
    const end = warpFirstPosition[i] + 2 * warpPoints[i];
    c.check(
      end >= 0 && end <= n.positions,
      () => `warp keyform ${i}: start ${warpFirstPosition[i]} + the ${2 * warpPoints[i]} position floats of warp ${i} ends outside [0, ${n.positions}] (the official check rejects it)`
    );
  }
  const gIds = s.names("glue.id");
  const gBand = s.i32("glue.band");
  const gFirst = s.i32("glue.firstKeyform");
  const gCount = s.i32("glue.keyformCount");
  const gA = s.i32("glue.meshA");
  const gB = s.i32("glue.meshB");
  const gFirstInfo = s.i32("glue.firstInfo");
  const gInfoCount = s.i32("glue.infoCount");
  const infoWeight = s.f32("glueInfo.weight");
  const infoVertex = s.u16("glueInfo.vertex");
  const vertexA = [];
  const weightA = [];
  const vertexB = [];
  const weightB = [];
  for (let g = 0; g < n.glues; g++) {
    const what = () => `glue ${g} (${gIds[g]})`;
    keyformRange(gBand[g], gFirst[g], gCount[g], n.glueKeyforms, what);
    c.index(gA[g], 0, n.meshes, () => `${what()} art mesh A`);
    c.index(gB[g], 0, n.meshes, () => `${what()} art mesh B`);
    c.range(gFirstInfo[g], gInfoCount[g], n.glueInfos, () => `${what()} glue info`);
    c.check(gInfoCount[g] % 2 === 0, () => `${what()}: odd glue-info count ${gInfoCount[g]}`);
    const pairs = gInfoCount[g] / 2;
    const va = new Uint16Array(pairs);
    const wa = new Float32Array(pairs);
    const vb = new Uint16Array(pairs);
    const wb = new Float32Array(pairs);
    for (let i = 0; i < pairs; i++) {
      const e = gFirstInfo[g] + 2 * i;
      va[i] = infoVertex[e];
      wa[i] = infoWeight[e];
      vb[i] = infoVertex[e + 1];
      wb[i] = infoWeight[e + 1];
      c.check(
        va[i] < mVertexCount[gA[g]],
        () => `${what()}: vertex ${va[i]} of mesh A out of range`
      );
      c.check(
        vb[i] < mVertexCount[gB[g]],
        () => `${what()}: vertex ${vb[i]} of mesh B out of range`
      );
    }
    vertexA.push(va);
    weightA.push(wa);
    vertexB.push(vb);
    weightB.push(wb);
  }
  const oPart = s.i32("offscreen.part");
  const oFirstMask = s.i32("offscreen.firstMask");
  const oMaskCount = s.i32("offscreen.maskCount");
  const oMasks = [];
  for (let o = 0; o < n.offscreens; o++) {
    const what = () => `offscreen ${o}`;
    c.index(oPart[o], 0, n.parts, () => `${what()} owner part`);
    c.check(
      partOffscreen[oPart[o]] === o,
      () => `${what()}: owner part ${oPart[o]} does not point back to it`
    );
    c.range(oFirstMask[o], oMaskCount[o], n.maskEntries, () => `${what()} masks`);
    const mk = masksAll.subarray(oFirstMask[o], oFirstMask[o] + oMaskCount[o]);
    oMasks.push(Int32Array.from(mk).filter((e) => e !== -1));
  }
  for (let p = 0; p < n.parts; p++) {
    const o = partOffscreen[p];
    if (o >= 0) c.check(oPart[o] === p, () => `part ${p}: offscreen ${o} names a different owner`);
  }
  const partOffscreenKeyform = v >= 6 ? Int32Array.from(s.i32("partKeyform.offscreenKeyform")) : new Int32Array(n.partKeyforms).fill(-1);
  const lenientOffscreenKeyforms = options.offscreenKeyformRange === "load";
  for (let k = 0; k < n.partKeyforms; k++) {
    const ok = partOffscreenKeyform[k];
    if (lenientOffscreenKeyforms && !(ok >= -1 && ok < n.offscreenKeyforms)) {
      loadWarnings.push(
        `part keyform ${k}: offscreen keyform ${ok} is not \u22121 or an offscreen keyform; read as \u22121`
      );
      partOffscreenKeyform[k] = -1;
      continue;
    }
    c.index(ok, -1, n.offscreenKeyforms, () => `part keyform ${k} offscreen keyform`);
  }
  const offscreenColors = v >= 6 ? v5Colors("offscreenKeyform.multiplyColor", "offscreenKeyform.screenColor") : noColors(0);
  if (v >= 6) {
    const raw = Int32Array.from(offscreenColors.multiply);
    for (let o = 0; o < n.offscreens; o++) {
      const p = oPart[o];
      const firstOk = partOffscreenKeyform[partFirst[p]];
      if (firstOk < 0) continue;
      for (let j = 0; j < partCount[p]; j++) {
        const ok = partOffscreenKeyform[partFirst[p] + j];
        if (ok < 0) continue;
        offscreenColors.multiply[ok] = raw[firstOk] + j;
        offscreenColors.screen[ok] = raw[firstOk] + j;
      }
    }
    checkColors(offscreenColors, "offscreen");
  }
  const blendShapeTargets = (objectKey, countKey, objects, since) => {
    const out = new Uint8Array(objects);
    if (v < since) return out;
    const obj2 = s.i32(objectKey);
    const cnt = s.i32(countKey);
    for (let t = 0; t < obj2.length; t++)
      if (cnt[t] > 0 && obj2[t] >= 0 && obj2[t] < objects) out[obj2[t]] = 1;
    return out;
  };
  const grpFirst = s.i32("group.firstObject");
  const grpCount = s.i32("group.objectCount");
  const objKind = s.i32("groupObject.kind");
  const objIndex = s.i32("groupObject.index");
  const objNested = s.i32("groupObject.nestedGroup");
  const groupObjects = [];
  c.check(n.groups >= 1 || n.meshes === 0, () => "no draw-order groups");
  for (let i = 0; i < n.groupObjects; i++) {
    const kind2 = objKind[i];
    c.check(kind2 === 0 || kind2 === 1, () => `draw-order object ${i}: unknown kind ${kind2}`);
    c.index(objIndex[i], 0, kind2 === 0 ? n.meshes : n.parts, () => `draw-order object ${i} index`);
    c.index(objNested[i], -1, n.groups, () => `draw-order object ${i} child group`);
  }
  for (let g = 0; g < n.groups; g++) {
    c.range(grpFirst[g], grpCount[g], n.groupObjects, () => `draw-order group ${g} objects`);
    const list = [];
    for (let i = grpFirst[g]; i < grpFirst[g] + grpCount[g]; i++) {
      const kind2 = objKind[i];
      c.check(kind2 === 0 || kind2 === 1, () => `draw-order object ${i}: unknown kind ${kind2}`);
      if (kind2 === 0) {
        c.index(objIndex[i], 0, n.meshes, () => `draw-order object ${i} art mesh`);
        list.push({ kind: 0, index: objIndex[i], nestedGroup: -1 });
      } else {
        c.index(objIndex[i], 0, n.parts, () => `draw-order object ${i} part`);
        c.index(objNested[i], 0, n.groups, () => `draw-order object ${i} nested group`);
        list.push({ kind: 1, index: objIndex[i], nestedGroup: objNested[i] });
      }
    }
    groupObjects.push(list);
  }
  if (n.groups > 0) {
    const meshSeen = new Uint8Array(n.meshes);
    const offscreenSeen = new Uint8Array(n.offscreens);
    const groupState = new Uint8Array(n.groups);
    const visit = (g) => {
      c.check(groupState[g] === 0, () => `draw-order group ${g} is reached twice or forms a cycle`);
      groupState[g] = 1;
      for (const o of groupObjects[g]) {
        if (o.kind === 0) {
          c.check(
            meshSeen[o.index] === 0,
            () => `art mesh ${o.index} appears in more than one draw-order position`
          );
          meshSeen[o.index] = 1;
        } else {
          const off = partOffscreen[o.index];
          if (off >= 0) {
            c.check(offscreenSeen[off] === 0, () => `offscreen ${off} is reached twice`);
            offscreenSeen[off] = 1;
          }
          visit(o.nestedGroup);
        }
      }
      groupState[g] = 2;
    };
    visit(0);
    const totals = s.i32("group.entryCount");
    const total = (g) => {
      let t = 0;
      for (const o of groupObjects[g])
        t += o.kind === 0 ? 1 : (partOffscreen[o.index] >= 0 ? 1 : 0) + total(o.nestedGroup);
      c.check(
        totals[g] === t,
        () => `draw-order group ${g}: total ${totals[g]} in the file, but it holds ${t} entries`
      );
      return t;
    };
    total(0);
    const gMax = s.i32("group.maxDrawOrder");
    const gMin = s.i32("group.minDrawOrder");
    const meshOrder = s.f32("meshKeyform.drawOrder");
    const partOrder = s.f32("partKeyform.drawOrder");
    const meshFirst = s.i32("mesh.firstKeyform");
    const meshCount = s.i32("mesh.keyformCount");
    const partFirstKf = s.i32("part.firstKeyform");
    const partCountKf = s.i32("part.keyformCount");
    const strict = options.drawOrderRange === "reject";
    const meshTarget = blendShapeTargets("meshTarget.mesh", "meshTarget.bindingCount", n.meshes, 4);
    const partTarget = blendShapeTargets("partTarget.part", "partTarget.bindingCount", n.parts, 5);
    for (let g = 0; g < n.groups; g++)
      for (const o of groupObjects[g]) {
        const mesh = o.kind === 0;
        const first = (mesh ? meshFirst : partFirstKf)[o.index];
        const count = (mesh ? meshCount : partCountKf)[o.index];
        const orders = mesh ? meshOrder : partOrder;
        const target2 = (mesh ? meshTarget : partTarget)[o.index] === 1;
        const outside = [];
        for (let k = first; k < first + count; k++) {
          const v2 = orders[k];
          const order = keyformDrawOrder(v2, target2, sections.version);
          if (order >= gMin[g] && order <= gMax[g]) continue;
          const what = () => `${mesh ? `art mesh ${mIds[o.index]}` : `part ${partIds[o.index]}`}: keyform draw order ${v2} is outside the range [${gMin[g]}, ${gMax[g]}] of draw-order group ${g}`;
          if (strict) c.check(false, what);
          outside.push(v2);
        }
        if (outside.length)
          loadWarnings.push(
            `${mesh ? `art mesh ${mIds[o.index]}` : `part ${partIds[o.index]}`}: keyform draw order${outside.length > 1 ? "s" : ""} ${outside.join(", ")} outside the range [${gMin[g]}, ${gMax[g]}] of draw-order group ${g}; drawn by the evaluated value`
          );
      }
    for (let m = 0; m < n.meshes; m++)
      c.check(meshSeen[m] === 1, () => `art mesh ${m} (${mIds[m]}) is in no draw-order group`);
    for (let o = 0; o < n.offscreens; o++)
      c.check(offscreenSeen[o] === 1, () => `offscreen ${o} is in no draw-order group`);
  }
  const bs = {
    warp: [],
    mesh: [],
    part: [],
    rotation: [],
    glue: [],
    offscreen: []
  };
  for (let i = 0; i < n.warps; i++) bs.warp.push([]);
  for (let i = 0; i < n.meshes; i++) bs.mesh.push([]);
  for (let i = 0; i < n.parts; i++) bs.part.push([]);
  for (let i = 0; i < n.rotations; i++) bs.rotation.push([]);
  for (let i = 0; i < n.glues; i++) bs.glue.push([]);
  for (let i = 0; i < n.offscreens; i++) bs.offscreen.push([]);
  if (v >= 4) {
    const bsOwner = new Int32Array(n.bsBindings).fill(-1);
    const pFirstBs = s.i32("parameter.firstBlendShapeBinding");
    const pBsCount = s.i32("parameter.blendShapeBindingCount");
    for (let p = 0; p < n.parameters; p++) {
      c.range(
        pFirstBs[p],
        pBsCount[p],
        n.bsBindings,
        () => `parameter ${p} (${pIds[p]}) blend-shape bindings`
      );
      for (let b = pFirstBs[p]; b < pFirstBs[p] + pBsCount[p]; b++) {
        c.check(bsOwner[b] === -1, () => `blend-shape parameter binding ${b} is owned twice`);
        bsOwner[b] = p;
      }
    }
    const bsFirstKey = s.i32("bsBinding.firstKey");
    const bsKeyCount = s.i32("bsBinding.keyCount");
    const bsBase = s.i32("bsBinding.baseKey");
    const bsKeys = [];
    for (let b = 0; b < n.bsBindings; b++) {
      c.check(
        bsOwner[b] !== -1,
        () => `blend-shape parameter binding ${b} is not owned by any parameter`
      );
      bsKeys.push(
        keysAt(bsFirstKey[b], bsKeyCount[b], () => `blend-shape parameter binding ${b}`)
      );
      c.index(bsBase[b], 0, bsKeyCount[b], () => `blend-shape parameter binding ${b} base key`);
    }
    const conParam = s.i32("constraint.parameter");
    const conFirst = s.i32("constraint.firstValue");
    const conCount = s.i32("constraint.valueCount");
    const cvKey = s.f32("constraintValue.key");
    const cvWeight = s.f32("constraintValue.weight");
    const constraintList = [];
    for (let k = 0; k < n.constraints; k++) {
      const what = () => `blend-shape constraint ${k}`;
      c.index(conParam[k], 0, n.parameters, () => `${what()} parameter`);
      c.range(conFirst[k], conCount[k], n.constraintValues, () => `${what()} values`);
      c.check(conCount[k] >= 1, () => `${what()}: no values`);
      const ks = cvKey.slice(conFirst[k], conFirst[k] + conCount[k]);
      for (let i = 1; i < ks.length; i++)
        c.check(ks[i] > ks[i - 1], () => `${what()}: keys not ascending`);
      constraintList.push({
        parameter: conParam[k],
        keys: ks,
        weights: cvWeight.slice(conFirst[k], conFirst[k] + conCount[k])
      });
    }
    const conIndex = s.i32("constraintIndex");
    for (let e = 0; e < n.constraintEntries; e++)
      c.index(conIndex[e], 0, n.constraints, () => `constraint-index entry ${e}`);
    const kbBinding = s.i32("bsKeyformBinding.binding");
    const kbFirst = s.i32("bsKeyformBinding.firstKeyform");
    const kbCount = s.i32("bsKeyformBinding.keyformCount");
    const kbConFirst = s.i32("bsKeyformBinding.firstConstraintEntry");
    const kbConCount = s.i32("bsKeyformBinding.constraintEntryCount");
    const keyformBinding = (i, keyformTotal, what) => {
      c.index(i, 0, n.bsKeyformBindings, what);
      const b = kbBinding[i];
      c.index(b, 0, n.bsBindings, () => `${what()} blend-shape parameter binding`);
      c.range(kbFirst[i], kbCount[i], keyformTotal, () => `${what()} keyforms`);
      c.check(
        kbCount[i] === bsKeys[b].length,
        () => `${what()}: ${kbCount[i]} keyforms for ${bsKeys[b].length} keys`
      );
      c.range(kbConFirst[i], kbConCount[i], n.constraintEntries, () => `${what()} constraints`);
      const constraints = [];
      for (let e = kbConFirst[i]; e < kbConFirst[i] + kbConCount[i]; e++)
        constraints.push(constraintList[conIndex[e]]);
      return {
        parameter: bsOwner[b],
        keys: bsKeys[b],
        baseKey: bsBase[b],
        firstKeyform: kbFirst[i],
        constraints
      };
    };
    const targets = (targetKey, objectField, count, objectCount, keyformTotal, out, after) => {
      const obj2 = s.i32(`${targetKey}.${objectField}`);
      const first = s.i32(`${targetKey}.firstBinding`);
      const cnt = s.i32(`${targetKey}.bindingCount`);
      for (let t = 0; t < count; t++) {
        const what = () => `${objectField} blend-shape target ${t}`;
        c.index(obj2[t], 0, objectCount, what);
        c.range(first[t], cnt[t], n.bsKeyformBindings, () => `${what()} bindings`);
        for (let i = first[t]; i < first[t] + cnt[t]; i++) {
          const b = keyformBinding(i, keyformTotal, () => `${what()} binding ${i}`);
          after(obj2[t], b, what);
          out[obj2[t]].push(b);
        }
      }
    };
    targets(
      "warpTarget",
      "warp",
      s.count(Count.WarpBlendShapeTargets),
      n.warps,
      n.warpKeyforms,
      bs.warp,
      (w, b, what) => {
        for (let k = b.firstKeyform; k < b.firstKeyform + b.keys.length; k++)
          checkPositions(warpFirstPosition, k, 2 * warpPoints[w], what);
      }
    );
    targets(
      "meshTarget",
      "mesh",
      s.count(Count.ArtMeshBlendShapeTargets),
      n.meshes,
      n.meshKeyforms,
      bs.mesh,
      (m, b, what) => {
        for (let k = b.firstKeyform; k < b.firstKeyform + b.keys.length; k++)
          checkPositions(meshFirstPosition, k, 2 * mVertexCount[m], what);
      }
    );
    if (v >= 5) {
      targets(
        "partTarget",
        "part",
        s.count(Count.PartBlendShapeTargets),
        n.parts,
        n.partKeyforms,
        bs.part,
        () => {
        }
      );
      targets(
        "rotationTarget",
        "rotation",
        s.count(Count.RotationBlendShapeTargets),
        n.rotations,
        n.rotationKeyforms,
        bs.rotation,
        () => {
        }
      );
      targets(
        "glueTarget",
        "glue",
        s.count(Count.GlueBlendShapeTargets),
        n.glues,
        n.glueKeyforms,
        bs.glue,
        () => {
        }
      );
    }
    if (v >= 6)
      targets(
        "offscreenTarget",
        "offscreen",
        s.count(Count.OffscreenBlendShapeTargets),
        n.offscreens,
        n.offscreenKeyforms,
        bs.offscreen,
        () => {
        }
      );
  }
  const rotMirrorX = toU8(s.i32("rotationKeyform.mirrorX"));
  const rotMirrorY = toU8(s.i32("rotationKeyform.mirrorY"));
  if (options.nonFiniteOpacity !== "load")
    for (const [key, what] of [
      ["warpKeyform.opacity", "warp"],
      ["rotationKeyform.opacity", "rotation"],
      ["meshKeyform.opacity", "art-mesh"],
      ["offscreenKeyform.opacity", "offscreen"]
    ]) {
      const values = s.f32(key);
      for (let k = 0; k < values.length; k++)
        c.check(
          Number.isFinite(values[k]),
          () => `${what} keyform ${k} opacity is ${values[k]} (not finite)`
        );
    }
  return {
    loadWarnings,
    version: v,
    bigEndian: sections.bigEndian,
    canvas: sections.canvas,
    parameters: {
      ids: pIds,
      min: pMin,
      max: pMax,
      defaults: s.f32("parameter.default"),
      repeat: toU8(s.i32("parameter.repeat")),
      type: pType,
      keyLists,
      decimals: Int32Array.from(pDecimals)
    },
    bindings: {
      parameter: bindingParameter,
      keys: bindingKeys,
      epsilon: Float32Array.from(
        bindingParameter,
        (p) => p >= 0 ? keyTolerance(pDecimals[p]) : KEY_EPSILON
      )
    },
    bands,
    parts: {
      ids: partIds,
      band: partBand,
      firstKeyform: partFirst,
      initialOpacity: partInitial,
      enabled: partEnabled,
      parent: partParent,
      offscreen: partOffscreen
    },
    deformers: {
      ids: dIds,
      band: dBand,
      enabled: dEnabled,
      part: dPart,
      parent: dParent,
      kind: dKindU8,
      kindIndex: dKindIndex
    },
    warps: {
      band: warpBand,
      firstKeyform: warpFirst,
      rows: warpRows,
      columns: warpCols,
      bilinear: warpBilinear
    },
    rotations: { band: rotBand, firstKeyform: rotFirst, baseAngle: s.f32("rotation.baseAngle") },
    meshes: {
      ids: mIds,
      band: mBand,
      firstKeyform: mFirst,
      enabled: toU8(s.i32("mesh.enabled")),
      part: mPart,
      deformer: mDeformer,
      texture: mTexture,
      flags: mFlags,
      blendMode,
      vertexCount: mVertexCount,
      uvs,
      triangles,
      masks
    },
    glues: {
      ids: gIds,
      band: gBand,
      firstKeyform: gFirst,
      meshA: gA,
      meshB: gB,
      firstInfo: gFirstInfo,
      vertexA,
      weightA,
      vertexB,
      weightB
    },
    groups: {
      objects: groupObjects,
      minDrawOrder: s.i32("group.minDrawOrder"),
      maxDrawOrder: s.i32("group.maxDrawOrder"),
      entryCount: s.i32("group.entryCount")
    },
    offscreens: {
      part: oPart,
      flags: s.u8("offscreen.flags"),
      blendMode: s.i32("offscreen.blendMode"),
      masks: oMasks
    },
    keyforms: {
      partDrawOrder: s.f32("partKeyform.drawOrder"),
      partOffscreenKeyform,
      warpOpacity: s.f32("warpKeyform.opacity"),
      warpFirstPosition,
      warpColors,
      rotationOpacity: s.f32("rotationKeyform.opacity"),
      rotationAngle: s.f32("rotationKeyform.angle"),
      rotationOriginX: s.f32("rotationKeyform.originX"),
      rotationOriginY: s.f32("rotationKeyform.originY"),
      rotationScale: s.f32("rotationKeyform.scale"),
      rotationMirrorX: rotMirrorX,
      rotationMirrorY: rotMirrorY,
      rotationColors: rotColors,
      meshOpacity: s.f32("meshKeyform.opacity"),
      meshDrawOrder: s.f32("meshKeyform.drawOrder"),
      meshFirstPosition,
      meshColors,
      offscreenOpacity: s.f32("offscreenKeyform.opacity"),
      offscreenColors,
      glueIntensity: s.f32("glueKeyform.intensity")
    },
    positions: s.f32("positions"),
    multiplyColors,
    screenColors,
    blendShapes: bs
  };
}

// src/core/eval/plan.ts
var plans = /* @__PURE__ */ new WeakMap();
var plansWithoutBlendShapes = /* @__PURE__ */ new WeakMap();
function planFor(model, blendShapes = true) {
  const cache = blendShapes ? plans : plansWithoutBlendShapes;
  let p = cache.get(model);
  if (!p) {
    p = buildPlan(model, blendShapes);
    cache.set(model, p);
  }
  return p;
}
function blendShapeLists(m, blendShapes) {
  if (blendShapes) return m.blendShapes;
  const none2 = (lists) => lists.map(() => []);
  const b = m.blendShapes;
  return {
    warp: none2(b.warp),
    mesh: none2(b.mesh),
    part: none2(b.part),
    rotation: none2(b.rotation),
    glue: none2(b.glue),
    offscreen: none2(b.offscreen)
  };
}
function fold(values) {
  const c = values.length ? values[0] : NaN;
  for (let i = 1; i < values.length; i++) if (!Object.is(values[i], c)) return null;
  if (!Number.isFinite(c)) return null;
  if (c === 0) return { constant: 0, foldActive: Infinity };
  const e = Math.log2(Math.abs(c));
  return { constant: c, foldActive: Number.isInteger(e) && e >= 0 ? 1 : 0 };
}
function allZero(values) {
  for (let i = 0; i < values.length; i++) if (values[i] !== 0) return false;
  return true;
}
function sameArrays(a, b) {
  return a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
}
function sameProp(a, b) {
  return Object.is(a.constant, b.constant) && a.foldActive === b.foldActive && sameArrays(a.values, b.values) && a.blendSlots.length === b.blendSlots.length && a.blendSlots.every((x, i) => x === b.blendSlots[i]) && a.blendValues.every((x, i) => sameArrays(x, b.blendValues[i]));
}
function shareEqualNeighbours(props) {
  for (let ch = 1; ch < props.length; ch++)
    if (sameProp(props[ch], props[ch - 1])) props[ch] = props[ch - 1];
  return props;
}
function finiteWeights(b) {
  for (const c of b.constraints)
    for (let i = 0; i < c.weights.length; i++) if (!Number.isFinite(c.weights[i])) return false;
  return true;
}
var ValueBuilder = class {
  constructor(m, bs = m.blendShapes) {
    this.m = m;
    this.bs = bs;
    this.v = m.version;
  }
  v;
  keyformCount(band) {
    return this.m.bands[band].keyformCount;
  }
  /**
   * Scalar property from a per-keyform accessor. `withBlends` = blend shapes
   * apply to it; `drawOrder` = its interpolated value is folded whatever its
   * blend shapes (see the module comment). `blendAt` reads the blend-shape
   * keyforms when they are not in the same array as the normal ones
   * (offscreens: normal keyforms through the owner part's, blend-shape
   * keyforms straight from the offscreen keyforms).
   */
  scalar(band, first, list, withBlends, at4, drawOrder = false, blendAt = at4) {
    const n = this.keyformCount(band);
    const values = Float32Array.from({ length: n }, (_, o) => at4(first + o));
    const blend = withBlends ? list.map(
      (b) => Float32Array.from(
        { length: b.keys.length },
        (_, k) => k === b.baseKey ? 0 : blendAt(b.firstKeyform + k)
      )
    ) : [];
    const keep = blend.map((_, j) => j).filter((j) => !(allZero(blend[j]) && finiteWeights(list[j])));
    const folded = keep.length === 0 || drawOrder ? fold(values) : null;
    return {
      values,
      blendSlots: Int32Array.from(keep),
      blendValues: keep.map((j) => blend[j]),
      constant: folded ? folded.constant : NaN,
      foldActive: folded ? folded.foldActive : -1
    };
  }
  colorProps(band, first, list, withBlends, idx) {
    if (this.v < 4) return [];
    const m = this.m;
    const out = [];
    for (let ch = 0; ch < 3; ch++)
      out.push(
        this.scalar(
          band,
          first,
          list,
          withBlends,
          (k) => m.multiplyColors[idx.multiply[k] * 3 + ch]
        )
      );
    for (let ch = 0; ch < 3; ch++)
      out.push(
        this.scalar(band, first, list, withBlends, (k) => m.screenColors[idx.screen[k] * 3 + ch])
      );
    return shareEqualNeighbours(out);
  }
  /** Per normal keyform: 1 if its run of `length` floats holds no −0. */
  plainRuns(offsets, length2) {
    const positions = this.m.positions;
    return Uint8Array.from(offsets, (o) => {
      for (let i = o; i < o + length2; i++)
        if (positions[i] === 0 && 1 / positions[i] < 0) return 0;
      return 1;
    });
  }
  /** Deformer i's values: warps' −0 flags, opacity, colors, rotation values, and the props list. */
  deformer(i, positionOffsets, gridLength) {
    const m = this.m;
    const kf = m.keyforms;
    const d = m.deformers;
    const band = d.band[i];
    const k = d.kindIndex[i];
    const blend = this.v >= 5;
    let values;
    if (d.kind[i] === WARP_KIND) {
      const first = m.warps.firstKeyform[k];
      const list = this.bs.warp[k];
      values = {
        plainRun: this.plainRuns(positionOffsets, gridLength),
        opacity: this.scalar(band, first, list, blend, (x) => kf.warpOpacity[x]),
        colors: this.colorProps(band, first, list, blend, kf.warpColors),
        angle: none(),
        originX: none(),
        originY: none(),
        scale: none()
      };
    } else {
      const first = m.rotations.firstKeyform[k];
      const list = this.bs.rotation[k];
      values = {
        plainRun: new Uint8Array(0),
        opacity: this.scalar(band, first, list, blend, (x) => kf.rotationOpacity[x]),
        colors: this.colorProps(band, first, list, blend, kf.rotationColors),
        angle: this.scalar(band, first, list, blend, (x) => kf.rotationAngle[x]),
        originX: this.scalar(band, first, list, blend, (x) => kf.rotationOriginX[x]),
        originY: this.scalar(band, first, list, blend, (x) => kf.rotationOriginY[x]),
        scale: this.scalar(band, first, list, blend, (x) => kf.rotationScale[x])
      };
    }
    const rotation = d.kind[i] === WARP_KIND ? [] : [values.angle, values.originX, values.originY, values.scale];
    return {
      ...values,
      props: shareEqualNeighbours([values.opacity, ...sixColors(values.colors), ...rotation])
    };
  }
  /** Mesh i's values: −0 flags, opacity, draw order, colors, and the props list. */
  mesh(i, positionOffsets) {
    const m = this.m;
    const kf = m.keyforms;
    const me = m.meshes;
    const band = me.band[i];
    const first = me.firstKeyform[i];
    const list = this.bs.mesh[i];
    const full = this.v >= 5;
    const opacity = this.scalar(band, first, list, full, (x) => kf.meshOpacity[x]);
    const drawOrder = this.scalar(band, first, list, full, (x) => kf.meshDrawOrder[x], true);
    const colors = this.colorProps(band, first, list, full, kf.meshColors);
    return {
      plainRun: this.plainRuns(positionOffsets, 2 * me.vertexCount[i]),
      opacity,
      drawOrder,
      colors,
      props: shareEqualNeighbours([opacity, drawOrder, ...sixColors(colors)])
    };
  }
  /** Part p's draw order. */
  part(p) {
    const m = this.m;
    return this.scalar(
      m.parts.band[p],
      m.parts.firstKeyform[p],
      this.bs.part[p],
      this.v >= 5,
      (x) => m.keyforms.partDrawOrder[x],
      true
    );
  }
  /** Glue g's intensity. */
  glue(g) {
    const m = this.m;
    return this.scalar(
      m.glues.band[g],
      m.glues.firstKeyform[g],
      this.bs.glue[g],
      this.v >= 5,
      (x) => m.keyforms.glueIntensity[x]
    );
  }
  /**
   * Offscreen o's values. Its normal keyforms are its owner part's, through
   * the part→offscreen keyform map (−1: all zero); its blend shapes are its own, from the
   * offscreen targets (count 37), never the owner part's. Their
   * keyforms are offscreen keyforms, read directly. The colors of those
   * blend-shape keyforms use each keyform's own multiply and screen indices,
   * as for other targets' blend-shape keyforms. Whether the runtime reads
   * these or the first index + position is not settled: the files studied
   * do not tell them apart.
   */
  offscreen(o) {
    const m = this.m;
    const kf = m.keyforms;
    const owner = m.offscreens.part[o];
    const band = m.parts.band[owner];
    const first = m.parts.firstKeyform[owner];
    const list = this.bs.offscreen[o];
    const map = kf.partOffscreenKeyform;
    const idx = kf.offscreenColors;
    const prop = (read) => this.scalar(band, first, list, true, (k) => map[k] >= 0 ? read(map[k]) : 0, false, read);
    const colors = [];
    for (let ch = 0; ch < 3; ch++)
      colors.push(prop((ok) => m.multiplyColors[idx.multiply[ok] * 3 + ch]));
    for (let ch = 0; ch < 3; ch++)
      colors.push(prop((ok) => m.screenColors[idx.screen[ok] * 3 + ch]));
    const opacity = prop((ok) => kf.offscreenOpacity[ok]);
    return { opacity, colors, props: shareEqualNeighbours([opacity, ...colors]) };
  }
};
function fixed(value) {
  return {
    values: Float32Array.of(value),
    blendSlots: new Int32Array(0),
    blendValues: [],
    constant: value,
    foldActive: Infinity
  };
}
var none = () => fixed(0);
var sixColors = (colors) => colors.length ? colors : [fixed(1), fixed(1), fixed(1), fixed(0), fixed(0), fixed(0)];
function refreshPlan(model, kind2, index) {
  const on = plans.get(model);
  const off = plansWithoutBlendShapes.get(model);
  if (on) refreshObject(on, new ValueBuilder(model), kind2, index);
  if (off) refreshObject(off, new ValueBuilder(model, blendShapeLists(model, false)), kind2, index);
}
function refreshObject(plan, b, kind2, index) {
  switch (kind2) {
    case "deformer": {
      const d = plan.deformers[index];
      Object.assign(d, b.deformer(index, d.positionOffsets, d.gridLength));
      break;
    }
    case "mesh": {
      const me = plan.meshes[index];
      Object.assign(me, b.mesh(index, me.positionOffsets));
      break;
    }
    case "part": {
      const p = plan.parts[index];
      p.drawOrder = b.part(index);
      p.props = [p.drawOrder];
      break;
    }
    case "glue": {
      const g = plan.glues[index];
      g.intensity = b.glue(index);
      g.props = [g.intensity];
      break;
    }
    case "offscreen":
      Object.assign(plan.offscreens[index], b.offscreen(index));
      break;
  }
}
function buildPlan(m, blendShapes) {
  const kf = m.keyforms;
  const bs = blendShapeLists(m, blendShapes);
  const values = new ValueBuilder(m, bs);
  const blends = [];
  const blendIndex = /* @__PURE__ */ new Map();
  const register = (list, firstPosition) => Int32Array.from(list, (b) => {
    let i = blendIndex.get(b);
    if (i === void 0) {
      i = blends.length;
      const offsets = firstPosition ? Int32Array.from(
        { length: b.keys.length },
        (_, k) => k === b.baseKey ? -1 : firstPosition[b.firstKeyform + k]
      ) : new Int32Array(0);
      blends.push({ binding: b, positionOffsets: offsets });
      blendIndex.set(b, i);
    }
    return i;
  });
  const keyformCount = (band) => m.bands[band].keyformCount;
  const deformers = [];
  const d = m.deformers;
  for (let i = 0; i < d.ids.length; i++) {
    const band = d.band[i];
    const k = d.kindIndex[i];
    if (d.kind[i] === WARP_KIND) {
      const first = m.warps.firstKeyform[k];
      const R = m.warps.rows[k];
      const C = m.warps.columns[k];
      const positionOffsets = Int32Array.from(
        { length: keyformCount(band) },
        (_, o) => kf.warpFirstPosition[first + o]
      );
      const gridLength = 2 * (R + 1) * (C + 1);
      deformers.push({
        kind: 0,
        band,
        blends: register(bs.warp[k], kf.warpFirstPosition),
        positionOffsets,
        gridLength,
        rows: R,
        columns: C,
        bilinear: m.warps.bilinear[k] === 1,
        baseAngle: 0,
        firstKeyform: first,
        ...values.deformer(i, positionOffsets, gridLength)
      });
    } else {
      const first = m.rotations.firstKeyform[k];
      const positionOffsets = new Int32Array(0);
      deformers.push({
        kind: 1,
        band,
        blends: register(bs.rotation[k], null),
        positionOffsets,
        gridLength: 0,
        rows: 0,
        columns: 0,
        bilinear: false,
        baseAngle: m.rotations.baseAngle[k],
        firstKeyform: first,
        ...values.deformer(i, positionOffsets, 0)
      });
    }
  }
  const meshes = [];
  const me = m.meshes;
  for (let i = 0; i < me.ids.length; i++) {
    const band = me.band[i];
    const first = me.firstKeyform[i];
    const positionOffsets = Int32Array.from(
      { length: keyformCount(band) },
      (_, o) => kf.meshFirstPosition[first + o]
    );
    meshes.push({
      band,
      blends: register(bs.mesh[i], kf.meshFirstPosition),
      positionOffsets,
      ...values.mesh(i, positionOffsets)
    });
  }
  const parts = m.parts.ids.map((_, p) => {
    const drawOrder = values.part(p);
    return {
      band: m.parts.band[p],
      blends: register(bs.part[p], null),
      drawOrder,
      props: [drawOrder]
    };
  });
  const glues = m.glues.ids.map((_, g) => {
    const intensity = values.glue(g);
    return {
      band: m.glues.band[g],
      blends: register(bs.glue[g], null),
      intensity,
      props: [intensity]
    };
  });
  const offscreens = Array.from(m.offscreens.part, (owner, o) => {
    const chain = [];
    for (let p = m.parts.parent[owner]; p >= 0; p = m.parts.parent[p]) {
      if (m.parts.offscreen[p] >= 0) break;
      chain.push(p);
    }
    return {
      owner,
      band: m.parts.band[owner],
      blends: register(bs.offscreen[o], null),
      partChain: Int32Array.from(chain),
      ...values.offscreen(o)
    };
  });
  const glueMeshes = /* @__PURE__ */ new Set();
  for (let g = 0; g < m.glues.ids.length; g++) {
    glueMeshes.add(m.glues.meshA[g]);
    glueMeshes.add(m.glues.meshB[g]);
  }
  return {
    blends,
    deformers,
    meshes,
    parts,
    glues,
    offscreens,
    maxBandBindings: m.bands.reduce((a, b) => Math.max(a, b.bindings.length), 0),
    glueMeshes: Int32Array.from([...glueMeshes].sort((a, b) => a - b))
  };
}

// src/core/eval/warp-map.ts
function warpAffineSetup(p, g, R, C, coef) {
  const ib = g + 2 * C;
  const ic = g + 2 * (R * (C + 1));
  const id = g + 2 * (R * (C + 1) + C);
  for (let k = 0; k < 2; k++) {
    const a = p[g + k];
    const b = p[ib + k];
    const c = p[ic + k];
    const d = p[id + k];
    const D1 = fr(d - a);
    const D2 = fr(b - c);
    coef[2 + k] = fr(fr(D1 + D2) * 0.5);
    coef[4 + k] = fr(fr(D1 - D2) * 0.5);
    const m = fr(fr(fr(fr(a + b) + c) + d) * 0.25);
    coef[k] = fr(m - fr(D1 * 0.5));
  }
}
function affineAt(coef, U, V, out, o) {
  out[o] = fr(fr(coef[0] + fr(U * coef[2])) + fr(V * coef[4]));
  out[o + 1] = fr(fr(coef[1] + fr(U * coef[3])) + fr(V * coef[5]));
}
var ownCoef = new Float32Array(6);
var corner = new Float32Array(8);
function setCorner(p, g, C, coef, slot, gc, gr, U, V) {
  if (gc >= 0 && gr >= 0) {
    const i = g + 2 * (gr * (C + 1) + gc);
    corner[slot] = p[i];
    corner[slot + 1] = p[i + 1];
  } else {
    affineAt(coef, U, V, corner, slot);
  }
}
var axisOut = { t0: 0, t1: 0, g0: 0, g1: 0, x: 0 };
function bandAxis(t, n) {
  const a = axisOut;
  if (t <= 0) {
    a.t0 = -2;
    a.t1 = 0;
    a.g0 = -1;
    a.g1 = 0;
    a.x = fr(fr(t - a.t0) / fr(a.t1 - a.t0));
  } else if (t >= 1) {
    a.t0 = 1;
    a.t1 = 3;
    a.g0 = n;
    a.g1 = -1;
    a.x = fr(fr(t - a.t0) / fr(a.t1 - a.t0));
  } else {
    const T = fr(t * n);
    const k = Math.min(Math.floor(T), n - 1);
    a.t0 = fr(k / n);
    a.t1 = fr((k + 1) / n);
    a.g0 = k;
    a.g1 = k + 1;
    a.x = fr(T - k);
  }
}
function warpOutside(p, g, R, C, u, v, out, o, coef) {
  if (!coef) {
    warpAffineSetup(p, g, R, C, ownCoef);
    coef = ownCoef;
  }
  if (u <= -2 || u >= 3 || v <= -2 || v >= 3) {
    affineAt(coef, u, v, out, o);
    return;
  }
  bandAxis(u, C);
  const u0 = axisOut.t0;
  const u1 = axisOut.t1;
  const gc0 = axisOut.g0;
  const gc1 = axisOut.g1;
  const x = axisOut.x;
  bandAxis(v, R);
  const v0 = axisOut.t0;
  const v1 = axisOut.t1;
  const gr0 = axisOut.g0;
  const gr1 = axisOut.g1;
  const y = axisOut.x;
  setCorner(p, g, C, coef, 0, gc0, gr0, u0, v0);
  setCorner(p, g, C, coef, 2, gc1, gr0, u1, v0);
  setCorner(p, g, C, coef, 4, gc0, gr1, u0, v1);
  setCorner(p, g, C, coef, 6, gc1, gr1, u1, v1);
  if (fr(x + y) <= 1) {
    for (let k = 0; k < 2; k++) {
      const q00 = corner[k];
      out[o + k] = fr(
        fr(q00 + fr(x * fr(corner[2 + k] - q00))) + fr(y * fr(corner[4 + k] - q00))
      );
    }
  } else {
    const gx = fr(1 - x);
    const gy = fr(1 - y);
    for (let k = 0; k < 2; k++) {
      const q11 = corner[6 + k];
      out[o + k] = fr(
        fr(q11 + fr(gx * fr(corner[4 + k] - q11))) + fr(gy * fr(corner[2 + k] - q11))
      );
    }
  }
}
var single = new Float32Array(2);

// src/core/wasm/assembler.ts
var i322 = 127;
var f32 = 125;
var v128 = 123;
function uleb(n) {
  const out = [];
  let v = n >>> 0;
  do {
    let b = v & 127;
    v >>>= 7;
    if (v) b |= 128;
    out.push(b);
  } while (v);
  return out;
}
function sleb(n) {
  const out = [];
  let v = n | 0;
  for (; ; ) {
    const b = v & 127;
    v >>= 7;
    if (v === 0 && (b & 64) === 0 || v === -1 && (b & 64) !== 0) {
      out.push(b);
      return out;
    }
    out.push(b | 128);
  }
}
function f32Bytes(x) {
  return Array.from(new Uint8Array(new Float32Array([x]).buffer));
}
var mem = (align, offset) => [...uleb(align), ...uleb(offset)];
var simd = (code, ...rest) => [253, ...uleb(code), ...rest];
var op = {
  block: [2, 64],
  loop: [3, 64],
  if: [4, 64],
  else: 5,
  end: 11,
  br: (depth) => [12, ...uleb(depth)],
  brIf: (depth) => [13, ...uleb(depth)],
  call: (fn) => [16, ...uleb(fn)],
  return: 15,
  select: 27,
  get: (local) => [32, ...uleb(local)],
  set: (local) => [33, ...uleb(local)],
  tee: (local) => [34, ...uleb(local)],
  i32Load: (offset = 0) => [40, ...mem(2, offset)],
  f32Load: (offset = 0) => [42, ...mem(2, offset)],
  i32Store: (offset = 0) => [54, ...mem(2, offset)],
  f32Store: (offset = 0) => [56, ...mem(2, offset)],
  i32Const: (v) => [65, ...sleb(v)],
  f32Const: (v) => [67, ...f32Bytes(v)],
  i32Eqz: 69,
  i32LtS: 72,
  i32GtS: 74,
  i32GeS: 78,
  f32Lt: 93,
  f32Gt: 94,
  f32Le: 95,
  f32Ge: 96,
  i32Add: 106,
  i32Sub: 107,
  i32Mul: 108,
  i32And: 113,
  i32Or: 114,
  i32Shl: 116,
  f32Neg: 140,
  f32Add: 146,
  f32Sub: 147,
  f32Mul: 148,
  f32Div: 149,
  i32TruncF32S: 168,
  f32ConvertI32S: 178,
  i32TruncSatF32S: [252, ...uleb(0)],
  memoryCopy: [252, ...uleb(10), 0, 0],
  v128Load: (offset = 0) => simd(0, ...mem(2, offset)),
  v128Store: (offset = 0) => simd(11, ...mem(2, offset)),
  v128Const: (bytes) => simd(12, ...bytes),
  v128Load64Zero: (offset = 0) => simd(93, ...mem(2, offset)),
  v128Load64Lane: (offset, lane) => simd(87, ...mem(2, offset), lane),
  i8x16Shuffle: (lanes2) => simd(13, ...lanes2),
  i32x4Splat: simd(17),
  i32x4ExtractLane: (lane) => simd(27, lane),
  f32x4Lt: simd(67),
  f32x4Le: simd(69),
  f32x4Ge: simd(70),
  v128And: simd(78),
  v128Xor: simd(81),
  v128Bitselect: simd(82),
  i32x4AllTrue: simd(163),
  i32x4Bitmask: simd(164),
  f32x4ExtractLane: (lane) => simd(31, lane),
  i32x4MaxS: simd(184),
  i32x4Shl: simd(171),
  i32x4Add: simd(174),
  i32x4Mul: simd(181),
  i32x4MinS: simd(182),
  i32x4TruncSatF32x4S: simd(248),
  f32x4ConvertI32x4S: simd(250),
  f32x4Splat: simd(19),
  f32x4Add: simd(228),
  f32x4Sub: simd(229),
  f32x4Mul: simd(230)
};
function flatten(code, out) {
  if (typeof code === "number") out.push(code);
  else for (const c of code) flatten(c, out);
  return out;
}
var vec = (items) => [...uleb(items.length), ...items.flat()];
var name = (s) => {
  const bytes = Array.from(s, (ch) => ch.charCodeAt(0) & 127);
  return [...uleb(bytes.length), ...bytes];
};
var section = (id, body) => [id, ...uleb(body.length), ...body];
function localGroups(locals) {
  const groups = [];
  let i = 0;
  while (i < locals.length) {
    let j = i;
    while (j < locals.length && locals[j] === locals[i]) j++;
    groups.push([...uleb(j - i), locals[i]]);
    i = j;
  }
  return groups;
}
function assembleModule(functions, minPages = 1) {
  const types = functions.map((f) => [
    96,
    ...vec(f.params.map((p) => [p])),
    ...vec(f.results.map((r) => [r]))
  ]);
  const memoryImport = [...name("env"), ...name("memory"), 2, 0, ...uleb(minPages)];
  const bodies = functions.map((f) => {
    const body = [...vec(localGroups(f.locals)), ...flatten(f.body, []), op.end];
    return [...uleb(body.length), ...body];
  });
  return new Uint8Array([
    0,
    97,
    115,
    109,
    1,
    0,
    0,
    0,
    ...section(1, vec(types)),
    ...section(2, vec([memoryImport])),
    ...section(3, vec(functions.map((_, i) => uleb(i)))),
    ...section(7, vec(functions.map((f, i) => [...name(f.name), 0, ...uleb(i)]))),
    ...section(10, vec(bodies))
  ]);
}
function wasmFunction(fnName, params, results, locals, body) {
  const index = {};
  let n = 0;
  for (const k of Object.keys(params)) index[k] = n++;
  for (const k of Object.keys(locals)) index[k] = n++;
  return {
    name: fnName,
    params: Object.values(params),
    results,
    locals: Object.values(locals),
    body: body(index)
  };
}

// src/core/eval/kernels.ts
var affineCoef = new Float32Array(6);
function jsKernels(floats) {
  const h = new Float32Array(floats);
  return {
    kind: "js",
    heap: h,
    copy(dst, src, n) {
      h.copyWithin(dst, src, src + n);
    },
    sum1(dst, a, w, n) {
      for (let k = 0; k < n; k++) h[dst + k] = fr(0 + fr(w * h[a + k]));
    },
    sum2(dst, a, b, wa, wb, n) {
      for (let k = 0; k < n; k++) h[dst + k] = fr(fr(0 + fr(wa * h[a + k])) + fr(wb * h[b + k]));
    },
    sum4(dst, a, b, c, d, w0, w1, w2, w3, n, acc) {
      for (let k = 0; k < n; k++) {
        let r = acc ? h[dst + k] : 0;
        r = fr(r + fr(w0 * h[a + k]));
        r = fr(r + fr(w1 * h[b + k]));
        r = fr(r + fr(w2 * h[c + k]));
        h[dst + k] = fr(r + fr(w3 * h[d + k]));
      }
    },
    blend0(dst, a, w, n) {
      for (let k = 0; k < n; k++) h[dst + k] = fr(h[dst + k] + fr(w * h[a + k]));
    },
    blend1(dst, a, b, wa, wb, w, n) {
      for (let k = 0; k < n; k++) {
        const s = fr(fr(wa * h[a + k]) + fr(wb * h[b + k]));
        h[dst + k] = fr(h[dst + k] + fr(w * s));
      }
    },
    warp(grid, R, C, bilinear, src, dst, count) {
      const stride = 2 * (C + 1);
      let coefReady = false;
      for (let n = 0; n < count; n++) {
        const u = h[src + 2 * n];
        const v = h[src + 2 * n + 1];
        const o = dst + 2 * n;
        if (!(u >= 0 && u < 1 && v >= 0 && v < 1)) {
          if (!coefReady) {
            warpAffineSetup(h, grid, R, C, affineCoef);
            coefReady = true;
          }
          warpOutside(h, grid, R, C, u, v, h, o, affineCoef);
          continue;
        }
        const X = fr(u * C);
        const Y = fr(v * R);
        let c = Math.floor(X);
        if (c > C - 1) c = C - 1;
        let r = Math.floor(Y);
        if (r > R - 1) r = R - 1;
        const x = fr(X - c);
        const y = fr(Y - r);
        const gx = fr(1 - x);
        const gy = fr(1 - y);
        const i00 = grid + r * stride + 2 * c;
        const i10 = i00 + 2;
        const i01 = i00 + stride;
        const i11 = i01 + 2;
        if (bilinear) {
          h[o] = fr(
            fr(
              fr(fr(gy * fr(gx * h[i00])) + fr(gy * fr(x * h[i10]))) + fr(y * fr(gx * h[i01]))
            ) + fr(y * fr(x * h[i11]))
          );
          h[o + 1] = fr(
            fr(
              fr(fr(gy * fr(gx * h[i00 + 1])) + fr(gy * fr(x * h[i10 + 1]))) + fr(y * fr(gx * h[i01 + 1]))
            ) + fr(y * fr(x * h[i11 + 1]))
          );
        } else if (fr(x + y) <= 1) {
          const w = fr(gx - y);
          h[o] = fr(fr(fr(w * h[i00]) + fr(x * h[i10])) + fr(y * h[i01]));
          h[o + 1] = fr(fr(fr(w * h[i00 + 1]) + fr(x * h[i10 + 1])) + fr(y * h[i01 + 1]));
        } else {
          const e = fr(y - gx);
          h[o] = fr(fr(fr(e * h[i11]) + fr(gx * h[i01])) + fr(gy * h[i10]));
          h[o + 1] = fr(fr(fr(e * h[i11 + 1]) + fr(gx * h[i01 + 1])) + fr(gy * h[i10 + 1]));
        }
      }
    },
    rotate(src, dst, count, c, sn, s, ox, oy, mirrorX, mirrorY) {
      for (let n = 0; n < count; n++) {
        const x = mirrorX ? -h[src + 2 * n] : h[src + 2 * n];
        const y = mirrorY ? -h[src + 2 * n + 1] : h[src + 2 * n + 1];
        const rx = fr(fr(c * x) - fr(sn * y));
        const ry = fr(fr(sn * x) + fr(c * y));
        h[dst + 2 * n] = fr(ox + fr(s * rx));
        h[dst + 2 * n + 1] = fr(oy + fr(s * ry));
      }
    },
    flipY(dst, src, n) {
      for (let k = 0; k < n; k += 2) {
        h[dst + k] = h[src + k];
        h[dst + k + 1] = -h[src + k + 1];
      }
    }
  };
}
var FUNCTIONS = [
  "affineSetup",
  "affine",
  "corner",
  "outside",
  "warpOne",
  "copy",
  "sum1",
  "sum2",
  "sum4",
  "blend0",
  "blend1",
  "warp",
  "rotate",
  "flipY"
];
var call = (name2) => op.call(FUNCTIONS.indexOf(name2));
var toBytes = (...locals) => locals.map((l) => [op.get(l), op.i32Const(2), op.i32Shl, op.set(l)]);
var advance = (locals, bytes) => locals.map((l) => [op.get(l), op.i32Const(bytes), op.i32Add, op.set(l)]);
var countedLoop = (n, step, body) => [
  op.block,
  op.loop,
  [op.get(n), op.i32Const(step), op.i32LtS, op.brIf(1)],
  body,
  [op.get(n), op.i32Const(step), op.i32Sub, op.set(n)],
  op.br(0),
  op.end,
  op.end
];
var load = (simd2) => simd2 ? op.v128Load() : op.f32Load();
var store = (simd2) => simd2 ? op.v128Store() : op.f32Store();
var add = (simd2) => simd2 ? op.f32x4Add : op.f32Add;
var zero = (simd2, vzero) => simd2 ? op.get(vzero) : op.f32Const(0);
var term = (w, addr, simd2) => [
  op.get(w),
  op.get(addr),
  load(simd2),
  simd2 ? op.f32x4Mul : op.f32Mul
];
var pairLanes = (a, b) => [a, a, b, b].flatMap((l) => [4 * l, 4 * l + 1, 4 * l + 2, 4 * l + 3]);
var lanes = (...ls) => ls.flatMap((l) => [4 * l, 4 * l + 1, 4 * l + 2, 4 * l + 3]);
var insideTest = (u, v) => [
  [op.get(u), op.f32Const(0), op.f32Ge, op.get(u), op.f32Const(1), op.f32Lt, op.i32And],
  [op.get(v), op.f32Const(0), op.f32Ge, op.i32And, op.get(v), op.f32Const(1), op.f32Lt, op.i32And]
];
var gridPoint = (grid, C, column, row) => [
  op.get(grid),
  row,
  op.get(C),
  op.i32Const(1),
  op.i32Add,
  op.i32Mul,
  column,
  op.i32Add,
  op.i32Const(3),
  op.i32Shl,
  op.i32Add
];
var kernelFunctions = (wide) => [
  // affineSetup(grid, R, C, coef): the affine map's coefficients (§1c.8) from the
  // grid's outer corners a = p(0, 0), b = p(C, 0), c = p(0, R), d = p(C, R): with D1 = d − a and
  // D2 = b − c, A0 = (((a + b) + c) + d)·0.25 − D1·0.5, Bu = (D1 + D2)·0.5, Bv = (D1 − D2)·0.5,
  // for x and y at coef bytes 0/4, 8/12, 16/20.
  wasmFunction(
    "affineSetup",
    { grid: i322, R: i322, C: i322, coef: i322 },
    [],
    { ib: i322, ic: i322, id: i322, a: f32, b: f32, c: f32, d: f32, D1: f32, D2: f32 },
    (v) => {
      const coord = (k) => [
        [op.get(v.grid), op.f32Load(k), op.set(v.a), op.get(v.ib), op.f32Load(k), op.set(v.b)],
        [op.get(v.ic), op.f32Load(k), op.set(v.c), op.get(v.id), op.f32Load(k), op.set(v.d)],
        [op.get(v.d), op.get(v.a), op.f32Sub, op.set(v.D1)],
        [op.get(v.b), op.get(v.c), op.f32Sub, op.set(v.D2)],
        // A0 = (((a + b) + c) + d)·0.25 − D1·0.5
        [op.get(v.coef), op.get(v.a), op.get(v.b), op.f32Add, op.get(v.c), op.f32Add],
        [op.get(v.d), op.f32Add, op.f32Const(0.25), op.f32Mul],
        [op.get(v.D1), op.f32Const(0.5), op.f32Mul, op.f32Sub, op.f32Store(k)],
        // Bu = (D1 + D2)·0.5, Bv = (D1 − D2)·0.5
        [op.get(v.coef), op.get(v.D1), op.get(v.D2), op.f32Add, op.f32Const(0.5), op.f32Mul],
        op.f32Store(8 + k),
        [op.get(v.coef), op.get(v.D1), op.get(v.D2), op.f32Sub, op.f32Const(0.5), op.f32Mul],
        op.f32Store(16 + k)
      ];
      return [
        [gridPoint(v.grid, v.C, op.get(v.C), op.i32Const(0)), op.set(v.ib)],
        [gridPoint(v.grid, v.C, op.i32Const(0), op.get(v.R)), op.set(v.ic)],
        [gridPoint(v.grid, v.C, op.get(v.C), op.get(v.R)), op.set(v.id)],
        coord(0),
        coord(4)
      ];
    }
  ),
  // affine(u, v, coef, out): Aff(u, v) = (A0 + u·Bu) + v·Bv per coordinate.
  wasmFunction(
    "affine",
    { u: f32, v: f32, coef: i322, out: i322 },
    [],
    {},
    (v) => [0, 4].map((k) => [
      [op.get(v.out), op.get(v.coef), op.f32Load(k)],
      [op.get(v.u), op.get(v.coef), op.f32Load(8 + k), op.f32Mul],
      op.f32Add,
      [op.get(v.v), op.get(v.coef), op.f32Load(16 + k), op.f32Mul],
      op.f32Add,
      op.f32Store(k)
    ])
  ),
  // corner(grid, C, gc, gr, cu, cv, coef, out): grid point (gc, gr), or A(cu, cv) if either
  // index is −1.
  wasmFunction(
    "corner",
    { grid: i322, C: i322, gc: i322, gr: i322, cu: f32, cv: f32, coef: i322, out: i322 },
    [],
    { a: i322 },
    (v) => [
      [op.get(v.gc), op.i32Const(0), op.i32GeS, op.get(v.gr), op.i32Const(0), op.i32GeS, op.i32And],
      op.if,
      [gridPoint(v.grid, v.C, op.get(v.gc), op.get(v.gr)), op.set(v.a)],
      [op.get(v.out), op.get(v.a), op.f32Load(0), op.f32Store(0)],
      [op.get(v.out), op.get(v.a), op.f32Load(4), op.f32Store(4)],
      op.else,
      [op.get(v.cu), op.get(v.cv), op.get(v.coef), op.get(v.out), call("affine")],
      op.end
    ]
  ),
  // outside(grid, R, C, u, v, dst, scratch): a point outside [0, 1)², in the far region or the
  // near band. scratch: corners P00, P10, P01, P11 at bytes 0–31, affine coefficients at 32–55.
  wasmFunction(
    "outside",
    { grid: i322, R: i322, C: i322, u: f32, v: f32, dst: i322, scratch: i322 },
    [],
    {
      gc0: i322,
      gc1: i322,
      gr0: i322,
      gr1: i322,
      c: i322,
      coef: i322,
      u0: f32,
      u1: f32,
      v0: f32,
      v1: f32,
      fx: f32,
      fy: f32,
      gx: f32,
      gy: f32,
      p: f32,
      T: f32
    },
    (v) => {
      const axis = (x, n, x0, x1, g0, g1, frac) => [
        [op.get(x), op.f32Const(0), op.f32Le],
        op.if,
        [op.f32Const(-2), op.set(x0), op.f32Const(0), op.set(x1)],
        [op.i32Const(-1), op.set(g0), op.i32Const(0), op.set(g1)],
        [op.get(x), op.get(x0), op.f32Sub, op.get(x1), op.get(x0), op.f32Sub, op.f32Div],
        op.set(frac),
        op.else,
        [op.get(x), op.f32Const(1), op.f32Ge],
        op.if,
        [op.f32Const(1), op.set(x0), op.f32Const(3), op.set(x1)],
        [op.get(n), op.set(g0), op.i32Const(-1), op.set(g1)],
        [op.get(x), op.get(x0), op.f32Sub, op.get(x1), op.get(x0), op.f32Sub, op.f32Div],
        op.set(frac),
        op.else,
        // T = x·n; c = min(floor(T), n − 1); x0 = c / n; x1 = (c + 1) / n; frac = T − c
        [op.get(n), op.i32Const(1), op.i32Sub],
        [op.get(x), op.get(n), op.f32ConvertI32S, op.f32Mul, op.tee(v.T)],
        [op.i32TruncSatF32S, op.tee(v.c)],
        [op.get(v.c), op.get(n), op.i32Const(1), op.i32Sub, op.i32GtS, op.select, op.set(v.c)],
        [op.get(v.c), op.f32ConvertI32S, op.get(n), op.f32ConvertI32S, op.f32Div, op.set(x0)],
        [op.get(v.c), op.i32Const(1), op.i32Add, op.f32ConvertI32S],
        [op.get(n), op.f32ConvertI32S, op.f32Div, op.set(x1)],
        [op.get(v.c), op.set(g0), op.get(v.c), op.i32Const(1), op.i32Add, op.set(g1)],
        [op.get(v.T), op.get(v.c), op.f32ConvertI32S, op.f32Sub, op.set(frac)],
        op.end,
        op.end
      ];
      const corner2 = (gc, gr, cu, cv, slot) => [
        [
          op.get(v.grid),
          op.get(v.C),
          op.get(gc),
          op.get(gr),
          op.get(cu),
          op.get(cv),
          op.get(v.coef)
        ],
        [op.get(v.scratch), op.i32Const(slot), op.i32Add, call("corner")]
      ];
      const tri = (k, base, wa, pa, wb, pb) => [
        op.get(v.dst),
        [op.get(v.scratch), op.f32Load(base + k), op.tee(v.p)],
        [op.get(wa), op.get(v.scratch), op.f32Load(pa + k), op.get(v.p), op.f32Sub, op.f32Mul],
        op.f32Add,
        [op.get(wb), op.get(v.scratch), op.f32Load(pb + k), op.get(v.p), op.f32Sub, op.f32Mul],
        op.f32Add,
        op.f32Store(k)
      ];
      return [
        [op.get(v.scratch), op.i32Const(32), op.i32Add, op.set(v.coef)],
        // Far region (u ≤ −2, u ≥ 3, v ≤ −2 or v ≥ 3): the affine map itself.
        [op.get(v.u), op.f32Const(-2), op.f32Le, op.get(v.u), op.f32Const(3), op.f32Ge, op.i32Or],
        [op.get(v.v), op.f32Const(-2), op.f32Le, op.i32Or, op.get(v.v), op.f32Const(3), op.f32Ge],
        op.i32Or,
        op.if,
        [op.get(v.u), op.get(v.v), op.get(v.coef), op.get(v.dst), call("affine")],
        op.return,
        op.end,
        axis(v.u, v.C, v.u0, v.u1, v.gc0, v.gc1, v.fx),
        axis(v.v, v.R, v.v0, v.v1, v.gr0, v.gr1, v.fy),
        corner2(v.gc0, v.gr0, v.u0, v.v0, 0),
        corner2(v.gc1, v.gr0, v.u1, v.v0, 8),
        corner2(v.gc0, v.gr1, v.u0, v.v1, 16),
        corner2(v.gc1, v.gr1, v.u1, v.v1, 24),
        [op.get(v.fx), op.get(v.fy), op.f32Add, op.f32Const(1), op.f32Le],
        op.if,
        tri(0, 0, v.fx, 8, v.fy, 16),
        tri(4, 0, v.fx, 8, v.fy, 16),
        op.else,
        [op.f32Const(1), op.get(v.fx), op.f32Sub, op.set(v.gx)],
        [op.f32Const(1), op.get(v.fy), op.f32Sub, op.set(v.gy)],
        tri(0, 24, v.gx, 16, v.gy, 8),
        tri(4, 24, v.gx, 16, v.gy, 8),
        op.end
      ];
    }
  ),
  // warpOne(grid, R, C, bilinear, src, dst, scratch): one point, any region (byte addresses).
  wasmFunction(
    "warpOne",
    { grid: i322, R: i322, C: i322, bilinear: i322, src: i322, dst: i322, scratch: i322 },
    [],
    {
      c: i322,
      r: i322,
      i00: i322,
      i01: i322,
      tri: i322,
      base: i322,
      pa: i322,
      pb: i322,
      u: f32,
      v: f32,
      X: f32,
      Y: f32,
      fx: f32,
      fy: f32,
      gx: f32,
      gy: f32,
      w0: f32,
      wa: f32,
      wb: f32
    },
    (v) => {
      const cell = (value, cells, scaled, local) => [
        [op.get(value), op.get(cells), op.f32ConvertI32S, op.f32Mul, op.set(scaled)],
        [
          op.get(cells),
          op.i32Const(1),
          op.i32Sub,
          op.get(scaled),
          op.i32TruncSatF32S,
          op.tee(local)
        ],
        [
          op.get(local),
          op.get(cells),
          op.i32Const(1),
          op.i32Sub,
          op.i32GtS,
          op.select,
          op.set(local)
        ]
      ];
      const quadTerm = (row, column, at4, offset) => [
        op.get(row),
        [op.get(column), op.get(at4), op.f32Load(offset), op.f32Mul],
        op.f32Mul
      ];
      const bilinearCoord = (k) => [
        op.get(v.dst),
        quadTerm(v.gy, v.gx, v.i00, k),
        quadTerm(v.gy, v.fx, v.i00, 8 + k),
        op.f32Add,
        quadTerm(v.fy, v.gx, v.i01, k),
        op.f32Add,
        quadTerm(v.fy, v.fx, v.i01, 8 + k),
        op.f32Add,
        op.f32Store(k)
      ];
      const triangleCoord = (k) => [
        op.get(v.dst),
        [op.get(v.w0), op.get(v.base), op.f32Load(k), op.f32Mul],
        [op.get(v.wa), op.get(v.pa), op.f32Load(k), op.f32Mul, op.f32Add],
        [op.get(v.wb), op.get(v.pb), op.f32Load(k), op.f32Mul, op.f32Add],
        op.f32Store(k)
      ];
      const pick = (a, b, local) => [
        a,
        b,
        op.get(v.tri),
        op.select,
        op.set(local)
      ];
      return [
        [op.get(v.src), op.f32Load(0), op.set(v.u), op.get(v.src), op.f32Load(4), op.set(v.v)],
        insideTest(v.u, v.v),
        op.if,
        cell(v.u, v.C, v.X, v.c),
        cell(v.v, v.R, v.Y, v.r),
        [op.get(v.X), op.get(v.c), op.f32ConvertI32S, op.f32Sub, op.set(v.fx)],
        [op.get(v.Y), op.get(v.r), op.f32ConvertI32S, op.f32Sub, op.set(v.fy)],
        gridPoint(v.grid, v.C, op.get(v.c), op.get(v.r)),
        [
          op.tee(v.i00),
          op.get(v.C),
          op.i32Const(1),
          op.i32Add,
          op.i32Const(3),
          op.i32Shl,
          op.i32Add,
          op.set(v.i01)
        ],
        [
          op.f32Const(1),
          op.get(v.fx),
          op.f32Sub,
          op.set(v.gx),
          op.f32Const(1),
          op.get(v.fy),
          op.f32Sub,
          op.set(v.gy)
        ],
        op.get(v.bilinear),
        op.if,
        bilinearCoord(0),
        bilinearCoord(4),
        op.else,
        // Lower triangle (fx + fy ≤ 1): ((gx − fy)·P00 + fx·P10) + fy·P01;
        // upper: ((fy − gx)·P11 + gx·P01) + gy·P10. Same operations, chosen operands.
        [op.get(v.fx), op.get(v.fy), op.f32Add, op.f32Const(1), op.f32Le, op.set(v.tri)],
        pick(op.get(v.i00), [op.get(v.i01), op.i32Const(8), op.i32Add], v.base),
        pick([op.get(v.i00), op.i32Const(8), op.i32Add], op.get(v.i01), v.pa),
        pick(op.get(v.i01), [op.get(v.i00), op.i32Const(8), op.i32Add], v.pb),
        pick(
          [op.get(v.gx), op.get(v.fy), op.f32Sub],
          [op.get(v.fy), op.get(v.gx), op.f32Sub],
          v.w0
        ),
        pick(op.get(v.fx), op.get(v.gx), v.wa),
        pick(op.get(v.fy), op.get(v.gy), v.wb),
        triangleCoord(0),
        triangleCoord(4),
        op.end,
        op.else,
        [
          op.get(v.grid),
          op.get(v.R),
          op.get(v.C),
          op.get(v.u),
          op.get(v.v),
          op.get(v.dst),
          op.get(v.scratch)
        ],
        call("outside"),
        op.end
      ];
    }
  ),
  wasmFunction("copy", { dst: i322, src: i322, n: i322 }, [], {}, (v) => [
    [op.get(v.dst), op.i32Const(2), op.i32Shl],
    [op.get(v.src), op.i32Const(2), op.i32Shl],
    [op.get(v.n), op.i32Const(2), op.i32Shl],
    op.memoryCopy
  ]),
  // Corner sums (S2): r ← f32(r + f32(w·Q)) per corner, starting from +0.
  // A v128 local starts as zeros, so `vzero` is +0 in every lane.
  wasmFunction("sum1", { dst: i322, a: i322, w: f32, n: i322 }, [], { vw: v128, vzero: v128 }, (v) => {
    const body = (simd2) => [
      [op.get(v.dst), zero(simd2, v.vzero)],
      [term(simd2 ? v.vw : v.w, v.a, simd2), add(simd2), store(simd2)],
      advance([v.dst, v.a], simd2 ? 16 : 4)
    ];
    return [
      toBytes(v.dst, v.a),
      [op.get(v.w), op.f32x4Splat, op.set(v.vw)],
      countedLoop(v.n, wide ? 4 : 1073741824, body(true)),
      countedLoop(v.n, 1, body(false))
    ];
  }),
  wasmFunction(
    "sum2",
    { dst: i322, a: i322, b: i322, wa: f32, wb: f32, n: i322 },
    [],
    { vwa: v128, vwb: v128, vzero: v128 },
    (v) => {
      const body = (simd2) => [
        [op.get(v.dst), zero(simd2, v.vzero)],
        [term(simd2 ? v.vwa : v.wa, v.a, simd2), add(simd2)],
        [term(simd2 ? v.vwb : v.wb, v.b, simd2), add(simd2), store(simd2)],
        advance([v.dst, v.a, v.b], simd2 ? 16 : 4)
      ];
      return [
        toBytes(v.dst, v.a, v.b),
        [op.get(v.wa), op.f32x4Splat, op.set(v.vwa), op.get(v.wb), op.f32x4Splat, op.set(v.vwb)],
        countedLoop(v.n, wide ? 4 : 1073741824, body(true)),
        countedLoop(v.n, 1, body(false))
      ];
    }
  ),
  wasmFunction(
    "sum4",
    {
      dst: i322,
      a: i322,
      b: i322,
      c: i322,
      d: i322,
      w0: f32,
      w1: f32,
      w2: f32,
      w3: f32,
      n: i322,
      acc: i322
    },
    [],
    { v0: v128, v1: v128, v2: v128, v3: v128, vzero: v128 },
    (v) => {
      const body = (simd2, acc) => [
        op.get(v.dst),
        acc ? [op.get(v.dst), load(simd2)] : zero(simd2, v.vzero),
        [term(simd2 ? v.v0 : v.w0, v.a, simd2), add(simd2)],
        [term(simd2 ? v.v1 : v.w1, v.b, simd2), add(simd2)],
        [term(simd2 ? v.v2 : v.w2, v.c, simd2), add(simd2)],
        [term(simd2 ? v.v3 : v.w3, v.d, simd2), add(simd2), store(simd2)],
        advance([v.dst, v.a, v.b, v.c, v.d], simd2 ? 16 : 4)
      ];
      const loops = (acc) => [
        countedLoop(v.n, wide ? 4 : 1073741824, body(true, acc)),
        countedLoop(v.n, 1, body(false, acc))
      ];
      return [
        toBytes(v.dst, v.a, v.b, v.c, v.d),
        [op.get(v.w0), op.f32x4Splat, op.set(v.v0), op.get(v.w1), op.f32x4Splat, op.set(v.v1)],
        [op.get(v.w2), op.f32x4Splat, op.set(v.v2), op.get(v.w3), op.f32x4Splat, op.set(v.v3)],
        [op.get(v.acc), op.if, loops(true), op.else, loops(false), op.end]
      ];
    }
  ),
  // Blend shapes (§1c.4 with S4): the base keyform reads as zeros, so the step is dst + w·s.
  wasmFunction("blend0", { dst: i322, a: i322, w: f32, n: i322 }, [], { vw: v128 }, (v) => {
    const body = (simd2) => [
      [op.get(v.dst), op.get(v.dst), load(simd2)],
      [term(simd2 ? v.vw : v.w, v.a, simd2), add(simd2), store(simd2)],
      advance([v.dst, v.a], simd2 ? 16 : 4)
    ];
    return [
      toBytes(v.dst, v.a),
      [op.get(v.w), op.f32x4Splat, op.set(v.vw)],
      countedLoop(v.n, wide ? 4 : 1073741824, body(true)),
      countedLoop(v.n, 1, body(false))
    ];
  }),
  // s = f32(f32(wa·a) + f32(wb·b)), then dst + f32(w·s).
  wasmFunction(
    "blend1",
    { dst: i322, a: i322, b: i322, wa: f32, wb: f32, w: f32, n: i322 },
    [],
    { vwa: v128, vwb: v128, vw: v128, vs: v128, fs: f32 },
    (v) => {
      const body = (simd2) => {
        const [wa, wb, w, s] = simd2 ? [v.vwa, v.vwb, v.vw, v.vs] : [v.wa, v.wb, v.w, v.fs];
        return [
          [term(wa, v.a, simd2), term(wb, v.b, simd2), add(simd2), op.set(s)],
          [op.get(v.dst), op.get(v.dst), load(simd2)],
          [op.get(w), op.get(s), simd2 ? op.f32x4Mul : op.f32Mul, add(simd2), store(simd2)],
          advance([v.dst, v.a, v.b], simd2 ? 16 : 4)
        ];
      };
      return [
        toBytes(v.dst, v.a, v.b),
        [op.get(v.wa), op.f32x4Splat, op.set(v.vwa), op.get(v.wb), op.f32x4Splat, op.set(v.vwb)],
        [op.get(v.w), op.f32x4Splat, op.set(v.vw)],
        countedLoop(v.n, wide ? 4 : 1073741824, body(true)),
        countedLoop(v.n, 1, body(false))
      ];
    }
  ),
  // warp: groups of 4 points run 4 lanes wide (cell indices clamped into the grid, so every
  // load stays inside it); lanes whose point is outside [0, 1)² are then redone by `outside`.
  // The last count % 4 points go through warpOne.
  wasmFunction(
    "warp",
    { grid: i322, R: i322, C: i322, bilinear: i322, src: i322, dst: i322, count: i322, scratch: i322 },
    [],
    {
      rowBytes: i322,
      a0: i322,
      a1: i322,
      mask: i322,
      INS: v128,
      vCf: v128,
      vRf: v128,
      vCm1: v128,
      vRm1: v128,
      vRow: v128,
      vGrid: v128,
      vOne: v128,
      vZero: v128,
      A: v128,
      U: v128,
      V: v128,
      X: v128,
      Y: v128,
      CI: v128,
      RI: v128,
      FX: v128,
      FY: v128,
      GX: v128,
      GY: v128,
      ADDR: v128,
      W00: v128,
      W10: v128,
      W01: v128,
      TRI: v128,
      P00: v128,
      P10: v128,
      P01: v128,
      P11: v128,
      M: v128,
      B: v128
    },
    (v) => {
      const pair2 = (rowOffset, offset) => {
        const at4 = (a) => rowOffset ? [op.get(a), op.get(v.rowBytes), op.i32Add] : op.get(a);
        return [at4(v.a1), at4(v.a0), op.v128Load64Zero(offset), op.v128Load64Lane(offset, 1)];
      };
      const spread = (vec2, h) => [
        op.get(vec2),
        op.get(vec2),
        op.i8x16Shuffle(pairLanes(2 * h, 2 * h + 1))
      ];
      const half = (h, bilinear) => [
        [op.get(v.ADDR), op.i32x4ExtractLane(2 * h), op.set(v.a0)],
        [op.get(v.ADDR), op.i32x4ExtractLane(2 * h + 1), op.set(v.a1)],
        [pair2(false, 0), op.set(v.P00), pair2(false, 8), op.set(v.P10)],
        [pair2(true, 0), op.set(v.P01), pair2(true, 8), op.set(v.P11)],
        op.get(v.dst),
        bilinear ? [
          // (((gy·(gx·P00) + gy·(fx·P10)) + fy·(gx·P01)) + fy·(fx·P11))
          [spread(v.GY, h), spread(v.GX, h), op.get(v.P00), op.f32x4Mul, op.f32x4Mul],
          [spread(v.GY, h), spread(v.FX, h), op.get(v.P10), op.f32x4Mul, op.f32x4Mul],
          op.f32x4Add,
          [spread(v.FY, h), spread(v.GX, h), op.get(v.P01), op.f32x4Mul, op.f32x4Mul],
          op.f32x4Add,
          [spread(v.FY, h), spread(v.FX, h), op.get(v.P11), op.f32x4Mul, op.f32x4Mul],
          op.f32x4Add
        ] : [
          // Lower triangle: ((gx − fy)·P00 + fx·P10) + fy·P01;
          // upper: ((fy − gx)·P11 + gx·P01) + gy·P10. W00, W10, W01 hold the chosen weights.
          [spread(v.TRI, h), op.set(v.M)],
          [spread(v.W00, h), op.get(v.P00), op.get(v.P11), op.get(v.M), op.v128Bitselect],
          op.f32x4Mul,
          [spread(v.W10, h), op.get(v.P10), op.get(v.P01), op.get(v.M), op.v128Bitselect],
          [op.f32x4Mul, op.f32x4Add],
          [spread(v.W01, h), op.get(v.P01), op.get(v.P10), op.get(v.M), op.v128Bitselect],
          [op.f32x4Mul, op.f32x4Add]
        ],
        op.v128Store(16 * h)
      ];
      const group = (bilinear) => [
        // X = U·C, Y = V·R; cell (c, r) = min(trunc, n − 1), and ≥ 0 so that lanes of
        // outside points (redone later) still read inside the grid. Fractions, complements.
        [op.get(v.U), op.get(v.vCf), op.f32x4Mul, op.tee(v.X), op.i32x4TruncSatF32x4S],
        [op.get(v.vCm1), op.i32x4MinS, op.get(v.vZero), op.i32x4MaxS, op.set(v.CI)],
        [op.get(v.V), op.get(v.vRf), op.f32x4Mul, op.tee(v.Y), op.i32x4TruncSatF32x4S],
        [op.get(v.vRm1), op.i32x4MinS, op.get(v.vZero), op.i32x4MaxS, op.set(v.RI)],
        [op.get(v.X), op.get(v.CI), op.f32x4ConvertI32x4S, op.f32x4Sub, op.set(v.FX)],
        [op.get(v.Y), op.get(v.RI), op.f32x4ConvertI32x4S, op.f32x4Sub, op.set(v.FY)],
        [op.get(v.vOne), op.get(v.FX), op.f32x4Sub, op.set(v.GX)],
        [op.get(v.vOne), op.get(v.FY), op.f32x4Sub, op.set(v.GY)],
        // Byte address of P00: grid + r·rowBytes + 8c.
        [op.get(v.vGrid), op.get(v.RI), op.get(v.vRow), op.i32x4Mul, op.i32x4Add],
        [op.get(v.CI), op.i32Const(3), op.i32x4Shl, op.i32x4Add, op.set(v.ADDR)],
        bilinear ? [] : [
          // TRI: lower triangle (fx + fy ≤ 1). Weights of the base corner (W00), the
          // second (W10) and the third (W01).
          [op.get(v.FX), op.get(v.FY), op.f32x4Add, op.get(v.vOne), op.f32x4Le, op.set(v.TRI)],
          [op.get(v.GX), op.get(v.FY), op.f32x4Sub, op.get(v.FY), op.get(v.GX), op.f32x4Sub],
          [op.get(v.TRI), op.v128Bitselect, op.set(v.W00)],
          [op.get(v.FX), op.get(v.GX), op.get(v.TRI), op.v128Bitselect, op.set(v.W10)],
          [op.get(v.FY), op.get(v.GY), op.get(v.TRI), op.v128Bitselect, op.set(v.W01)]
        ],
        half(0, bilinear),
        half(1, bilinear)
      ];
      const loop = (bilinear) => countedLoop(v.count, wide ? 4 : 1073741824, [
        [op.get(v.src), op.v128Load(0), op.set(v.A), op.get(v.src), op.v128Load(16), op.set(v.B)],
        [op.get(v.A), op.get(v.B), op.i8x16Shuffle(lanes(0, 2, 4, 6)), op.set(v.U)],
        [op.get(v.A), op.get(v.B), op.i8x16Shuffle(lanes(1, 3, 5, 7)), op.set(v.V)],
        [
          op.get(v.U),
          op.get(v.vZero),
          op.f32x4Ge,
          op.get(v.U),
          op.get(v.vOne),
          op.f32x4Lt,
          op.v128And
        ],
        [
          op.get(v.V),
          op.get(v.vZero),
          op.f32x4Ge,
          op.v128And,
          op.get(v.V),
          op.get(v.vOne),
          op.f32x4Lt,
          op.v128And
        ],
        op.set(v.INS),
        group(bilinear),
        // Redo the lanes whose point is outside the grid (inputs taken from U, V: the
        // stores above may have overwritten src when mapping in place).
        [op.get(v.INS), op.i32x4Bitmask, op.tee(v.mask), op.i32Const(15), op.i32LtS],
        op.if,
        [0, 1, 2, 3].map((j) => [
          [op.get(v.mask), op.i32Const(1 << j), op.i32And, op.i32Eqz],
          op.if,
          [op.get(v.grid), op.get(v.R), op.get(v.C)],
          [op.get(v.U), op.f32x4ExtractLane(j), op.get(v.V), op.f32x4ExtractLane(j)],
          [op.get(v.dst), op.i32Const(8 * j), op.i32Add, op.get(v.scratch), call("outside")],
          op.end
        ]),
        op.end,
        advance([v.src, v.dst], 32)
      ]);
      return [
        toBytes(v.grid, v.src, v.dst, v.scratch),
        [op.get(v.C), op.i32Const(1), op.i32Add, op.i32Const(3), op.i32Shl, op.set(v.rowBytes)],
        [op.get(v.C), op.f32ConvertI32S, op.f32x4Splat, op.set(v.vCf)],
        [op.get(v.R), op.f32ConvertI32S, op.f32x4Splat, op.set(v.vRf)],
        [op.get(v.C), op.i32Const(1), op.i32Sub, op.i32x4Splat, op.set(v.vCm1)],
        [op.get(v.R), op.i32Const(1), op.i32Sub, op.i32x4Splat, op.set(v.vRm1)],
        [op.get(v.rowBytes), op.i32x4Splat, op.set(v.vRow)],
        [op.get(v.grid), op.i32x4Splat, op.set(v.vGrid)],
        [op.f32Const(1), op.f32x4Splat, op.set(v.vOne)],
        [op.get(v.grid), op.get(v.R), op.get(v.C), op.get(v.scratch), op.i32Const(32), op.i32Add],
        call("affineSetup"),
        op.get(v.bilinear),
        op.if,
        loop(true),
        op.else,
        loop(false),
        op.end,
        countedLoop(v.count, 1, [
          [
            op.get(v.grid),
            op.get(v.R),
            op.get(v.C),
            op.get(v.bilinear),
            op.get(v.src),
            op.get(v.dst)
          ],
          [op.get(v.scratch), call("warpOne")],
          advance([v.src, v.dst], 8)
        ])
      ];
    }
  ),
  wasmFunction(
    "rotate",
    {
      src: i322,
      dst: i322,
      count: i322,
      c: f32,
      s: f32,
      scale: f32,
      ox: f32,
      oy: f32,
      mirrorX: i322,
      mirrorY: i322
    },
    [],
    { x: f32, y: f32, rx: f32, ry: f32 },
    (v) => [
      toBytes(v.src, v.dst),
      countedLoop(v.count, 1, [
        [op.get(v.src), op.f32Load(0), op.set(v.x), op.get(v.src), op.f32Load(4), op.set(v.y)],
        [op.get(v.x), op.f32Neg, op.get(v.x), op.get(v.mirrorX), op.select, op.set(v.x)],
        [op.get(v.y), op.f32Neg, op.get(v.y), op.get(v.mirrorY), op.select, op.set(v.y)],
        [
          op.get(v.c),
          op.get(v.x),
          op.f32Mul,
          op.get(v.s),
          op.get(v.y),
          op.f32Mul,
          op.f32Sub,
          op.set(v.rx)
        ],
        [
          op.get(v.s),
          op.get(v.x),
          op.f32Mul,
          op.get(v.c),
          op.get(v.y),
          op.f32Mul,
          op.f32Add,
          op.set(v.ry)
        ],
        [
          op.get(v.dst),
          op.get(v.ox),
          op.get(v.scale),
          op.get(v.rx),
          op.f32Mul,
          op.f32Add,
          op.f32Store(0)
        ],
        [
          op.get(v.dst),
          op.get(v.oy),
          op.get(v.scale),
          op.get(v.ry),
          op.f32Mul,
          op.f32Add,
          op.f32Store(4)
        ],
        advance([v.src, v.dst], 8)
      ])
    ]
  ),
  wasmFunction("flipY", { dst: i322, src: i322, n: i322 }, [], { mask: v128 }, (v) => [
    toBytes(v.dst, v.src),
    // Sign bit of lanes 1 and 3 (the y of each pair).
    [op.v128Const([0, 0, 0, 0, 0, 0, 0, 128, 0, 0, 0, 0, 0, 0, 0, 128]), op.set(v.mask)],
    countedLoop(v.n, wide ? 4 : 1073741824, [
      [op.get(v.dst), op.get(v.src), op.v128Load(), op.get(v.mask), op.v128Xor, op.v128Store()],
      advance([v.dst, v.src], 16)
    ]),
    countedLoop(v.n, 2, [
      [op.get(v.dst), op.get(v.src), op.f32Load(0), op.f32Store(0)],
      [op.get(v.dst), op.get(v.src), op.f32Load(4), op.f32Neg, op.f32Store(4)],
      advance([v.dst, v.src], 8)
    ])
  ])
];
var KERNELS = kernelFunctions(true);
if (KERNELS.some((f, i) => f.name !== FUNCTIONS[i])) throw new Error("kernel order mismatch");
var KERNEL_MODULE_BYTES = assembleModule(KERNELS);
var KERNEL_SCALAR_MODULE_BYTES = assembleModule(kernelFunctions(false));
var compiled = {};
function kernelModule(scalar = false) {
  const key = scalar ? "scalar" : "wide";
  if (compiled[key] === void 0) {
    compiled[key] = null;
    const bytes = scalar ? KERNEL_SCALAR_MODULE_BYTES : KERNEL_MODULE_BYTES;
    try {
      const api = globalThis.WebAssembly;
      if (api && api.validate(bytes)) compiled[key] = new api.Module(bytes);
    } catch {
      compiled[key] = null;
    }
  }
  return compiled[key];
}
function wasmKernels(module, floats, scalar = false) {
  const api = globalThis.WebAssembly;
  const memory = new api.Memory({ initial: Math.max(1, Math.ceil(floats * 4 / 65536)) });
  const ex = new api.Instance(module, { env: { memory } }).exports;
  return {
    kind: scalar ? "wasm-scalar" : "wasm",
    heap: new Float32Array(memory.buffer, 0, floats),
    copy: ex.copy,
    sum1: ex.sum1,
    sum2: ex.sum2,
    sum4: ex.sum4,
    blend0: ex.blend0,
    blend1: ex.blend1,
    warp: ex.warp,
    rotate: ex.rotate,
    flipY: ex.flipY
  };
}
function createKernels(floats, choice = "auto") {
  if (choice !== "js") {
    const scalar = choice === "wasm-scalar";
    const module = kernelModule(scalar);
    if (module) return wasmKernels(module, floats, scalar);
    if (choice !== "auto") throw new Error("WebAssembly kernels are not available here");
  }
  return jsKernels(floats);
}

// src/core/eval/jacobian.ts
var at = (g, C, c, r) => g + 2 * (r * (C + 1) + c);
function affineAxes(p, g, R, C, out) {
  const i00 = g;
  const i10 = at(g, C, C, 0);
  const i01 = at(g, C, 0, R);
  const i11 = at(g, C, C, R);
  for (let k = 0; k < 2; k++) {
    out[k] = (p[i10 + k] + p[i11 + k] - (p[i00 + k] + p[i01 + k])) / 2;
    out[2 + k] = (p[i01 + k] + p[i11 + k] - (p[i00 + k] + p[i10 + k])) / 2;
  }
}
function affinePoint(p, g, R, C, u, v, out, o) {
  const i00 = g;
  const i10 = at(g, C, C, 0);
  const i01 = at(g, C, 0, R);
  const i11 = at(g, C, C, R);
  for (let k = 0; k < 2; k++) {
    const z = (p[i00 + k] + p[i10 + k] + p[i01 + k] + p[i11 + k]) / 4;
    const du = (p[i10 + k] + p[i11 + k] - (p[i00 + k] + p[i01 + k])) / 2;
    const dv = (p[i01 + k] + p[i11 + k] - (p[i00 + k] + p[i10 + k])) / 2;
    out[o + k] = z + (u - 0.5) * du + (v - 0.5) * dv;
  }
}
var axes = new Float64Array(4);
var q = new Float64Array(8);
function warpJacobian(p, g, R, C, bilinear, u, v, out, o) {
  u = fr(u);
  v = fr(v);
  if (u >= 0 && u < 1 && v >= 0 && v < 1) {
    const X = fr(u * C);
    const Y = fr(v * R);
    const c = Math.min(Math.floor(X), C - 1);
    const r = Math.min(Math.floor(Y), R - 1);
    const fx2 = fr(X - c);
    const fy2 = fr(Y - r);
    const i00 = at(g, C, c, r);
    const i10 = at(g, C, c + 1, r);
    const i01 = at(g, C, c, r + 1);
    const i11 = at(g, C, c + 1, r + 1);
    for (let k = 0; k < 2; k++) {
      const p00 = p[i00 + k];
      const p10 = p[i10 + k];
      const p01 = p[i01 + k];
      const p11 = p[i11 + k];
      let du, dv;
      if (bilinear) {
        du = (1 - fy2) * (p10 - p00) + fy2 * (p11 - p01);
        dv = (1 - fx2) * (p01 - p00) + fx2 * (p11 - p10);
      } else if (fr(fx2 + fy2) <= 1) {
        du = p10 - p00;
        dv = p01 - p00;
      } else {
        du = p11 - p01;
        dv = p11 - p10;
      }
      out[o + 2 * k] = du * C;
      out[o + 2 * k + 1] = dv * R;
    }
    return;
  }
  if (u < -2 || u > 3 || v < -2 || v > 3) {
    affineAxes(p, g, R, C, axes);
    out[o] = axes[0];
    out[o + 1] = axes[2];
    out[o + 2] = axes[1];
    out[o + 3] = axes[3];
    return;
  }
  let u0, u1, gc0, gc1;
  if (u < 0) [u0, u1, gc0, gc1] = [-2, 0, -1, 0];
  else if (u > 1) [u0, u1, gc0, gc1] = [1, 3, C, -1];
  else {
    const c = Math.min(Math.floor(fr(u * C)), C - 1);
    [u0, u1, gc0, gc1] = [fr(c / C), fr((c + 1) / C), c, c + 1];
  }
  let v0, v1, gr0, gr1;
  if (v < 0) [v0, v1, gr0, gr1] = [-2, 0, -1, 0];
  else if (v > 1) [v0, v1, gr0, gr1] = [1, 3, R, -1];
  else {
    const r = Math.min(Math.floor(fr(v * R)), R - 1);
    [v0, v1, gr0, gr1] = [fr(r / R), fr((r + 1) / R), r, r + 1];
  }
  const corner2 = (slot, gc, gr, cu, cv) => {
    if (gc >= 0 && gr >= 0) {
      const i = at(g, C, gc, gr);
      q[slot] = p[i];
      q[slot + 1] = p[i + 1];
    } else affinePoint(p, g, R, C, cu, cv, q, slot);
  };
  corner2(0, gc0, gr0, u0, v0);
  corner2(2, gc1, gr0, u1, v0);
  corner2(4, gc0, gr1, u0, v1);
  corner2(6, gc1, gr1, u1, v1);
  const fx = fr(fr(u - u0) / fr(u1 - u0));
  const fy = fr(fr(v - v0) / fr(v1 - v0));
  const lower = fr(fx + fy) <= 1;
  for (let k = 0; k < 2; k++) {
    const q00 = q[k];
    const q10 = q[2 + k];
    const q01 = q[4 + k];
    const q11 = q[6 + k];
    const du = lower ? q10 - q00 : q11 - q01;
    const dv = lower ? q01 - q00 : q11 - q10;
    out[o + 2 * k] = du / (u1 - u0);
    out[o + 2 * k + 1] = dv / (v1 - v0);
  }
}
function rotationJacobian(cos, sin, scale, mirrorX, mirrorY, out, o) {
  const mx = mirrorX ? -1 : 1;
  const my = mirrorY ? -1 : 1;
  out[o] = scale * cos * mx;
  out[o + 1] = -scale * sin * my;
  out[o + 2] = scale * sin * mx;
  out[o + 3] = scale * cos * my;
}

// src/core/eval/patch.ts
var PATCHABLE_FIELDS = {
  keyformPositions: [],
  artMeshKeyforms: ["opacity", "drawOrder"],
  warpKeyforms: ["opacity"],
  rotationKeyforms: ["opacity", "angle", "originX", "originY", "scale"],
  partKeyforms: ["drawOrder"],
  offscreenKeyforms: ["opacity"],
  glueKeyforms: ["intensity"],
  glueInfo: ["weight"],
  multiplyColors: ["r", "g", "b"],
  screenColors: ["r", "g", "b"]
};
var revisions = /* @__PURE__ */ new WeakMap();
function dataRevision(model) {
  return revisions.get(model) ?? 0;
}
var MESH = 0;
var DEFORMER = 1;
var PART = 2;
var GLUE = 3;
var OFFSCREEN = 4;
var KINDS = ["mesh", "deformer", "part", "glue", "offscreen"];
var pack = (kind2, index) => kind2 * 2 ** 24 + index;
var kindOf = (packed) => Math.floor(packed / 2 ** 24);
var indexOf = (packed) => packed % 2 ** 24;
var Owners = class {
  first;
  more = /* @__PURE__ */ new Map();
  constructor(size) {
    this.first = new Int32Array(size).fill(-1);
  }
  add(at4, owner) {
    if (at4 < 0 || at4 >= this.first.length) return;
    const f = this.first[at4];
    if (f === -1) this.first[at4] = owner;
    else if (f !== owner) {
      const list = this.more.get(at4) ?? [];
      if (!list.includes(owner)) list.push(owner);
      this.more.set(at4, list);
    }
  }
  forEach(at4, fn) {
    const f = this.first[at4];
    if (f === void 0 || f < 0) return;
    fn(f);
    for (const o of this.more.get(at4) ?? []) fn(o);
  }
};
var indexes = /* @__PURE__ */ new WeakMap();
function patchIndex(m) {
  let ix = indexes.get(m);
  if (ix) return ix;
  const kf = m.keyforms;
  const count = (band) => m.bands[band].keyformCount;
  const meshKeyforms = new Owners(kf.meshOpacity.length);
  const warpKeyforms = new Owners(kf.warpOpacity.length);
  const rotationKeyforms = new Owners(kf.rotationAngle.length);
  const partKeyforms = new Owners(kf.partDrawOrder.length);
  const offscreenKeyforms = new Owners(kf.offscreenOpacity.length);
  const glueKeyforms = new Owners(kf.glueIntensity.length);
  const glueInfo = new Owners(
    m.glues.firstInfo.reduce(
      (n, first, g) => Math.max(n, first + 2 * m.glues.weightA[g].length),
      0
    )
  );
  const multiply = new Owners(m.multiplyColors.length / 3);
  const screen = new Owners(m.screenColors.length / 3);
  const runs = [];
  const keyforms = (first, band, list, fn) => {
    for (let o = 0; o < count(band); o++) fn(first + o);
    for (const b of list) for (let k = 0; k < b.keys.length; k++) fn(b.firstKeyform + k);
  };
  const colors = (idx, k, owner) => {
    multiply.add(idx.multiply[k], owner);
    screen.add(idx.screen[k], owner);
  };
  const me = m.meshes;
  for (let i = 0; i < me.ids.length; i++) {
    const owner = pack(MESH, i);
    keyforms(me.firstKeyform[i], me.band[i], m.blendShapes.mesh[i], (k) => {
      meshKeyforms.add(k, owner);
      colors(kf.meshColors, k, owner);
      runs.push([kf.meshFirstPosition[k], 2 * me.vertexCount[i], owner]);
    });
  }
  const d = m.deformers;
  for (let i = 0; i < d.ids.length; i++) {
    const owner = pack(DEFORMER, i);
    const k = d.kindIndex[i];
    if (d.kind[i] === WARP_KIND) {
      const length2 = 2 * (m.warps.rows[k] + 1) * (m.warps.columns[k] + 1);
      keyforms(m.warps.firstKeyform[k], d.band[i], m.blendShapes.warp[k], (x) => {
        warpKeyforms.add(x, owner);
        colors(kf.warpColors, x, owner);
        runs.push([kf.warpFirstPosition[x], length2, owner]);
      });
    } else {
      keyforms(m.rotations.firstKeyform[k], d.band[i], m.blendShapes.rotation[k], (x) => {
        rotationKeyforms.add(x, owner);
        colors(kf.rotationColors, x, owner);
      });
    }
  }
  for (let p = 0; p < m.parts.ids.length; p++)
    keyforms(
      m.parts.firstKeyform[p],
      m.parts.band[p],
      m.blendShapes.part[p],
      (k) => partKeyforms.add(k, pack(PART, p))
    );
  for (let o = 0; o < m.offscreens.part.length; o++) {
    const owner = pack(OFFSCREEN, o);
    const p = m.offscreens.part[o];
    const first = m.parts.firstKeyform[p];
    for (let j = 0; j < count(m.parts.band[p]); j++) {
      const ok = kf.partOffscreenKeyform[first + j];
      offscreenKeyforms.add(ok, owner);
      if (ok >= 0) colors(kf.offscreenColors, ok, owner);
    }
    for (const b of m.blendShapes.offscreen[o])
      for (let k = 0; k < b.keys.length; k++) {
        offscreenKeyforms.add(b.firstKeyform + k, owner);
        colors(kf.offscreenColors, b.firstKeyform + k, owner);
      }
  }
  for (let g = 0; g < m.glues.ids.length; g++) {
    keyforms(
      m.glues.firstKeyform[g],
      m.glues.band[g],
      m.blendShapes.glue[g],
      (k) => glueKeyforms.add(k, pack(GLUE, g))
    );
    const first = m.glues.firstInfo[g];
    for (let j = 0; j < 2 * m.glues.weightA[g].length; j++) glueInfo.add(first + j, pack(GLUE, g));
  }
  runs.sort((a, b) => a[0] - b[0]);
  ix = {
    meshKeyforms,
    warpKeyforms,
    rotationKeyforms,
    partKeyforms,
    offscreenKeyforms,
    glueKeyforms,
    glueInfo,
    multiply,
    screen,
    runStart: Int32Array.from(runs, (r) => r[0]),
    runLength: Int32Array.from(runs, (r) => r[1]),
    runOwner: Int32Array.from(runs, (r) => r[2]),
    maxRun: runs.reduce((n, r) => Math.max(n, r[1]), 0)
  };
  indexes.set(m, ix);
  return ix;
}
function runsOverlapping(ix, a, b, fn) {
  const starts = ix.runStart;
  let lo = 0;
  let hi = starts.length;
  while (lo < hi) {
    const mid = lo + hi >> 1;
    if (starts[mid] <= a - ix.maxRun) lo = mid + 1;
    else hi = mid;
  }
  for (let r = lo; r < starts.length && starts[r] < b; r++)
    if (starts[r] + ix.runLength[r] > a) fn(ix.runOwner[r]);
}
function target(m, p) {
  const kf = m.keyforms;
  const f = p.field;
  switch (p.group) {
    case "keyformPositions":
      return { array: m.positions, stride: 1, channel: 0 };
    case "artMeshKeyforms":
      return { array: f === "opacity" ? kf.meshOpacity : kf.meshDrawOrder, stride: 1, channel: 0 };
    case "warpKeyforms":
      return { array: kf.warpOpacity, stride: 1, channel: 0 };
    case "rotationKeyforms": {
      const array = {
        opacity: kf.rotationOpacity,
        angle: kf.rotationAngle,
        originX: kf.rotationOriginX,
        originY: kf.rotationOriginY,
        scale: kf.rotationScale
      }[f];
      return { array, stride: 1, channel: 0 };
    }
    case "partKeyforms":
      return { array: kf.partDrawOrder, stride: 1, channel: 0 };
    case "offscreenKeyforms":
      return { array: kf.offscreenOpacity, stride: 1, channel: 0 };
    case "glueKeyforms":
      return { array: kf.glueIntensity, stride: 1, channel: 0 };
    case "multiplyColors":
    case "screenColors":
      return {
        array: p.group === "multiplyColors" ? m.multiplyColors : m.screenColors,
        stride: 3,
        channel: "rgb".indexOf(f)
      };
    case "glueInfo":
      return null;
  }
}
function length(m, p) {
  if (p.group === "glueInfo") return patchIndex(m).glueInfo.first.length;
  const t = target(m, p);
  return t.array.length / t.stride;
}
function check(m, p) {
  const where = `${p.group}${p.field ? `.${p.field}` : ""}`;
  const fields = PATCHABLE_FIELDS[p.group];
  if (!fields)
    throw new TypeError(
      `${p.group} cannot be patched (patchable: ${Object.keys(PATCHABLE_FIELDS).join(", ")})`
    );
  if (fields.length === 0 ? p.field !== void 0 : !fields.includes(p.field ?? ""))
    throw new TypeError(
      fields.length === 0 ? `${p.group} has no fields` : `${where} cannot be patched (fields of ${p.group}: ${fields.join(", ")})`
    );
  const n = length(m, p);
  if (!(Number.isInteger(p.start) && p.start >= 0 && p.start + p.values.length <= n))
    throw new RangeError(
      `${where}: [${p.start}, ${p.start + p.values.length}) is outside its ${n} elements`
    );
  const opacity = p.field === "opacity";
  for (let i = 0; i < p.values.length; i++) {
    const v = p.values[i];
    if (typeof v !== "number") throw new TypeError(`${where}: value ${i} is not a number`);
    if (opacity && !Number.isFinite(v))
      throw new RangeError(`${where}: value ${i} is ${v}; keyform opacities must be finite`);
  }
}
function applyPatches(m, patches) {
  for (const p of patches) check(m, p);
  const ix = patchIndex(m);
  const effect = {
    positions: [],
    deformers: /* @__PURE__ */ new Set(),
    meshVertices: /* @__PURE__ */ new Set(),
    glue: false
  };
  const refresh = /* @__PURE__ */ new Set();
  const touch = (owner) => {
    refresh.add(owner);
    if (kindOf(owner) === DEFORMER) effect.deformers.add(indexOf(owner));
    if (kindOf(owner) === GLUE) effect.glue = true;
  };
  for (const p of patches) {
    const n = p.values.length;
    if (n === 0) continue;
    if (p.group === "glueInfo") {
      for (let i = 0; i < n; i++) {
        const j = p.start + i;
        ix.glueInfo.forEach(j, (owner) => {
          const g = indexOf(owner);
          const e = j - m.glues.firstInfo[g];
          (e % 2 === 0 ? m.glues.weightA : m.glues.weightB)[g][e >> 1] = p.values[i];
        });
      }
      effect.glue = true;
      continue;
    }
    const t = target(m, p);
    for (let i = 0; i < n; i++) t.array[t.stride * (p.start + i) + t.channel] = p.values[i];
    const owners = {
      artMeshKeyforms: ix.meshKeyforms,
      warpKeyforms: ix.warpKeyforms,
      rotationKeyforms: ix.rotationKeyforms,
      partKeyforms: ix.partKeyforms,
      offscreenKeyforms: ix.offscreenKeyforms,
      glueKeyforms: ix.glueKeyforms,
      multiplyColors: ix.multiply,
      screenColors: ix.screen,
      keyformPositions: null
    }[p.group];
    if (owners) {
      for (let i = 0; i < n; i++) owners.forEach(p.start + i, touch);
      continue;
    }
    effect.positions.push([p.start, p.start + n]);
    runsOverlapping(ix, p.start, p.start + n, (owner) => {
      touch(owner);
      if (kindOf(owner) === MESH) effect.meshVertices.add(indexOf(owner));
    });
  }
  for (const owner of refresh) refreshPlan(m, KINDS[kindOf(owner)], indexOf(owner));
  revisions.set(m, dataRevision(m) + 1);
  return effect;
}

// src/core/eval/instance.ts
var MAP_CHUNK = 512;
var ModelInstance = class {
  constructor(model, options = {}) {
    this.model = model;
    const m = model;
    const plan = this.plan = planFor(m, options.evaluation?.blendShapes ?? true);
    this.glueOn = options.evaluation?.glue ?? true;
    const P = m.parameters.ids.length;
    this.parameterValues = Float32Array.from(m.parameters.defaults);
    this.evalValues = new Float32Array(P);
    this.partOpacities = Float32Array.from(m.parts.initialOpacity);
    m.parameters.ids.forEach(
      (id, i) => this.paramIndexById.has(id) || this.paramIndexById.set(id, i)
    );
    m.parts.ids.forEach((id, i) => this.partIndexById.has(id) || this.partIndexById.set(id, i));
    const nb = m.bindings.keys.length;
    this.segIndex = new Int32Array(nb);
    this.segT = new Float32Array(nb);
    this.segOutOfRange = new Uint8Array(nb);
    this.segChanged = new Uint8Array(nb);
    const NB = m.bands.length;
    const K = this.K = Math.max(1, plan.maxBandBindings);
    this.bandBase = new Int32Array(NB);
    this.bandActive = new Int32Array(NB);
    this.bandStride = new Int32Array(NB * K);
    this.bandT = new Float32Array(NB * K);
    this.bandW = new Float32Array(NB * 16);
    this.bandO = new Int32Array(NB * 16);
    this.bandOutOfRange = new Uint8Array(NB);
    this.bandChanged = new Uint8Array(NB);
    const NBL = plan.blends.length;
    this.blendIndex = new Int32Array(NBL);
    this.blendT = new Float32Array(NBL);
    this.blendWa = new Float32Array(NBL);
    this.blendWb = new Float32Array(NBL);
    this.blendWeight = new Float32Array(NBL);
    this.blendChanged = new Uint8Array(NBL);
    const D = m.deformers.ids.length;
    this.deformerActive = new Uint8Array(D);
    this.deformerDirty = new Uint8Array(D);
    this.deformerOpacity = new Float32Array(D);
    this.deformerColors = new Float32Array(D * 6);
    this.sigma = new Float32Array(D);
    this.rotOx = new Float32Array(D);
    this.rotOy = new Float32Array(D);
    this.rotAngle = new Float32Array(D);
    this.rotScale = new Float32Array(D);
    this.rotC = new Float32Array(D);
    this.rotS = new Float32Array(D);
    this.rotMirrorX = new Uint8Array(D);
    this.rotMirrorY = new Uint8Array(D);
    const N = m.meshes.ids.length;
    this.drawableActive = new Uint8Array(N);
    this.drawableVisible = new Uint8Array(N);
    this.drawableOpacity = new Float32Array(N);
    this.drawableDrawOrder = new Int32Array(N);
    this.drawableRenderOrder = new Int32Array(N);
    this.drawableMultiply = new Float32Array(N * 3);
    this.drawableScreen = new Float32Array(N * 3);
    this.meshEvaluated = new Uint8Array(N);
    this.meshStale = new Uint8Array(N).fill(1);
    this.wasActive = new Uint8Array(N);
    this.meshPartChain = Array.from(m.meshes.part, (part) => {
      const chain = [];
      for (let p = part; p >= 0; p = m.parts.parent[p]) {
        if (m.parts.offscreen[p] >= 0) break;
        chain.push(p);
      }
      return Int32Array.from(chain);
    });
    const O = m.offscreens.part.length;
    this.offscreenOpacity = new Float32Array(O);
    this.offscreenRenderOrder = new Int32Array(O);
    this.offscreenMultiply = new Float32Array(O * 3);
    this.offscreenScreen = new Float32Array(O * 3);
    this.partActive = new Uint8Array(m.parts.ids.length);
    this.partDrawOrder = new Int32Array(m.parts.ids.length);
    this.hasColors = m.version >= 4;
    this.clampTargets = m.version >= 5;
    if (!this.hasColors) this.drawableMultiply.fill(1);
    this.flipOutput = (m.canvas.flags & 1) === 0;
    this.orderer = new RenderOrderer(m);
    const align = (n) => n + 3 & ~3;
    let top = align(m.positions.length);
    const alloc = (n) => {
      const at4 = top;
      top += align(n);
      return at4;
    };
    const vertexCount = Array.from(m.meshes.vertexCount);
    this.gridOffset = Int32Array.from(
      plan.deformers,
      (d) => d.kind === 0 ? alloc(d.gridLength) : -1
    );
    this.localOffset = Int32Array.from(vertexCount, (V) => alloc(2 * V));
    this.isGlued = new Uint8Array(N);
    if (this.glueOn) for (const d of plan.glueMeshes) this.isGlued[d] = 1;
    this.outOffset = Int32Array.from(vertexCount, (V) => alloc(2 * V));
    let maxRun = 4;
    for (const d of plan.deformers) maxRun = Math.max(maxRun, d.gridLength);
    for (const V of vertexCount) maxRun = Math.max(maxRun, 2 * V);
    this.maxRun = maxRun;
    this.zeroOffset = alloc(maxRun);
    this.scratchOffset = alloc(16);
    this.mapOffset = alloc(2 * MAP_CHUNK);
    this.probeOffset = alloc(8);
    this.k = createKernels(top, options.kernels);
    this.backend = this.k.kind;
    const heap = this.heap = this.k.heap;
    heap.set(m.positions, 0);
    this.drawableVertices = vertexCount.map(
      (V, i) => heap.subarray(this.outOffset[i], this.outOffset[i] + 2 * V)
    );
    this.drawableVertexVersion = new Uint32Array(vertexCount.length);
    this.meshPatched = new Uint8Array(N);
    this.deformerPatched = new Uint8Array(D);
    this.revision = dataRevision(m);
    this.incremental = options.incremental ?? true;
    this.evaluate();
  }
  // ---- inputs (as applied) ----
  /** Parameter values as applied/reported (§1c.1). */
  parameterValues;
  /** Part opacities as applied (clamped to [0, 1]). */
  partOpacities;
  // ---- outputs ----
  drawableActive;
  drawableVisible;
  drawableOpacity;
  drawableDrawOrder;
  drawableRenderOrder;
  /**
   * RGB per drawable: clamped to [0, 1] when combined with a parent
   * deformer's colors or when the mesh is a blend-shape target (version 5
   * and later), otherwise as interpolated.
   */
  drawableMultiply;
  drawableScreen;
  /** Output-space vertices per drawable (y up unless canvas flag bit 0). */
  drawableVertices;
  /**
   * Per drawable, a counter that changes whenever an evaluation may have
   * written its vertex array. Equal counters mean equal vertices, so renderers
   * can skip re-uploading them.
   */
  drawableVertexVersion;
  /** How many times {@link evaluate} ran (the creation-time evaluation included). */
  evaluations = 0;
  offscreenOpacity;
  offscreenRenderOrder;
  /** RGB per offscreen: clamped to [0, 1] only for offscreen targets. */
  offscreenMultiply;
  offscreenScreen;
  partActive;
  partDrawOrder;
  deformerActive;
  /** The kernel implementation in use. */
  backend;
  // ---- static ----
  plan;
  hasColors;
  /** Whether the glue pass runs (`evaluation.glue`). */
  glueOn;
  /** Blend-shape targets' own values are clamped (version 5 and later). */
  clampTargets;
  flipOutput;
  paramIndexById = /* @__PURE__ */ new Map();
  partIndexById = /* @__PURE__ */ new Map();
  /** Parts whose opacity multiplies into each mesh (parent chain, stopping at offscreen owners). */
  meshPartChain;
  // ---- per-frame binding state ----
  evalValues;
  segIndex;
  segT;
  segOutOfRange;
  segChanged;
  bandBase;
  bandActive;
  /** Active (t ≠ 0) strides and t values, K per band, innermost first. */
  bandStride;
  bandT;
  /** Corner weights and keyform offsets (from the band base), 16 per band, for up to 4 active bindings. */
  bandW;
  bandO;
  /** Corner tables of one band with more than 4 active bindings, computed on demand. */
  bigW = new Float32Array(0);
  bigO = new Int32Array(0);
  bigBand = -1;
  bigFrame = -1;
  frame = 0;
  bandOutOfRange;
  bandChanged;
  blendIndex;
  blendT;
  /** The weights of a blend shape's two keyforms in its segment (see blendStep). */
  blendWa;
  blendWb;
  blendWeight;
  blendChanged;
  /** Result slot of locateKeyAt. */
  locIndex = new Int32Array(1);
  locT = new Float32Array(1);
  /** Slots per band in bandStride / bandT. */
  K;
  firstEvaluation = true;
  incremental;
  // ---- heap (float indices) ----
  k;
  heap;
  /** Warp grid per deformer (-1 for rotations). Keyform positions sit at the start of the heap. */
  gridOffset;
  /** Model-space vertices per mesh before glue. */
  localOffset;
  /**
   * Each drawable's persistent vertex array, viewed by drawableVertices (C4):
   * refreshed only while the drawable is active, zeros until it
   * first is, and modified in place by glue on every evaluation.
   */
  outOffset;
  /** Whether each mesh takes part in a glue. */
  isGlued;
  /** Activity of each mesh in the previous evaluation. */
  wasActive;
  /** Longest float run of any warp grid or mesh. */
  maxRun;
  /** maxRun zeros, never written: what a blend shape's base keyform reads (S4). */
  zeroOffset;
  /** Working space for the warp kernel (16 floats). */
  scratchOffset;
  /** Heap scratch for {@link mapPoints}: MAP_CHUNK points. */
  mapOffset;
  /** Objects a patch touched, recomputed at the next evaluation (see {@link patch}). */
  meshPatched;
  deformerPatched;
  gluePatched = false;
  patched = false;
  /** The model's data revision this instance's heap and state hold; a newer one forces a full pass. */
  revision;
  fullPass = false;
  /** Two input and two output points for a rotation origin inside a warp. */
  probeOffset;
  // ---- deformer world forms ----
  deformerDirty;
  deformerOpacity;
  /** Accumulated multiply (3) and screen (3) per deformer. */
  deformerColors;
  sigma;
  rotOx;
  rotOy;
  rotAngle;
  rotScale;
  /** C = f32(s_w·cos r) and S = f32(s_w·sin r): the rotation with its world scale. */
  rotC;
  rotS;
  rotMirrorX;
  rotMirrorY;
  // ---- meshes ----
  /** Local vertices recomputed in this evaluation. */
  meshEvaluated;
  /** Inputs changed while the mesh was inactive: recompute when it is active again. */
  meshStale;
  /** Property values of the object being evaluated (see ObjectPlan.props). */
  pv = new Float32Array(16);
  /** Single-value result slot. */
  gv = new Float64Array(1);
  colors = new Float32Array(6);
  orderer;
  // ---------------------------------------------------------------- inputs
  /** Index of the first parameter with this ID, or -1. */
  parameterIndex(id) {
    return this.paramIndexById.get(id) ?? -1;
  }
  /** Index of the first part with this ID, or -1. */
  partIndex(id) {
    return this.partIndexById.get(id) ?? -1;
  }
  /** Sets a parameter; the stored value is clamped unless the parameter repeats (§1c.1). */
  setParameter(index, value) {
    const p = this.model.parameters;
    this.parameterValues[index] = appliedValue(
      value,
      p.min[index],
      p.max[index],
      p.repeat[index] === 1
    );
  }
  /** Sets a part opacity, clamped to [0, 1]. */
  setPartOpacity(index, value) {
    const v = fr(value);
    this.partOpacities[index] = v < 0 ? 0 : v > 1 ? 1 : v;
  }
  // ------------------------------------------------------------ mapping
  /**
   * The forward mapping: maps points from deformer `deformer`'s input space
   * through its world form at the latest evaluation (§1c.7, §1c.8, the
   * outside regions of warps included), with the evaluator's own float32
   * operations, so a mesh vertex maps exactly as the evaluator maps it.
   * `points` holds x, y pairs; −1 stands for no deformer (the identity).
   * Space "model" (default) is that of `drawableVertices`: y is negated
   * unless canvas flag bit 0 is set (§1c.11). "keyform" is the space of
   * keyform positions, y down. Writes to `out` when given.
   */
  mapPoints(deformer, points, space = "model", out) {
    const n = this.mapCount(deformer, points);
    const result = out ?? new Float32Array(2 * n);
    if (result.length < 2 * n)
      throw new RangeError(`out holds ${result.length} floats, not ${2 * n}`);
    const h = this.heap;
    const at4 = this.mapOffset;
    const flip = space === "model" && this.flipOutput;
    for (let start = 0; start < n; start += MAP_CHUNK) {
      const count = Math.min(MAP_CHUNK, n - start);
      for (let i = 0; i < 2 * count; i++) h[at4 + i] = points[2 * start + i];
      if (deformer >= 0) this.mapThrough(deformer, at4, at4, count);
      for (let i = 0; i < count; i++) {
        result[2 * (start + i)] = h[at4 + 2 * i];
        const y = h[at4 + 2 * i + 1];
        result[2 * (start + i) + 1] = flip ? -y : y;
      }
    }
    return result;
  }
  /**
   * The 2×2 Jacobian of {@link mapPoints} at each point, analytic per region
   * (see `jacobian.ts`): ∂x/∂px, ∂x/∂py, ∂y/∂px, ∂y/∂py per point, in the
   * same space (in "model", the y row is negated with y).
   */
  mapJacobians(deformer, points, space = "model", out) {
    const n = this.mapCount(deformer, points);
    const result = out ?? new Float64Array(4 * n);
    if (result.length < 4 * n)
      throw new RangeError(`out holds ${result.length} values, not ${4 * n}`);
    const plan = deformer >= 0 ? this.plan.deformers[deformer] : null;
    const flip = space === "model" && this.flipOutput;
    for (let i = 0; i < n; i++) {
      const o = 4 * i;
      if (!plan) {
        result[o] = 1;
        result[o + 1] = 0;
        result[o + 2] = 0;
        result[o + 3] = 1;
      } else if (plan.kind === 1)
        rotationJacobian(
          this.rotC[deformer],
          this.rotS[deformer],
          1,
          this.rotMirrorX[deformer] === 1,
          this.rotMirrorY[deformer] === 1,
          result,
          o
        );
      else
        warpJacobian(
          this.heap,
          this.gridOffset[deformer],
          plan.rows,
          plan.columns,
          plan.bilinear,
          points[2 * i],
          points[2 * i + 1],
          result,
          o
        );
      if (flip) {
        result[o + 2] = -result[o + 2];
        result[o + 3] = -result[o + 3];
      }
    }
    return result;
  }
  /** Checks a mapping's arguments; returns the number of points. */
  mapCount(deformer, points) {
    if (!(Number.isInteger(deformer) && deformer >= -1 && deformer < this.plan.deformers.length))
      throw new RangeError(`no deformer ${deformer}`);
    if (points.length % 2 !== 0) throw new RangeError("points must hold x, y pairs");
    return points.length / 2;
  }
  // ------------------------------------------------------------ patches
  /**
   * In-place value patches: new values for elements of the model's keyform
   * positions, opacities, draw orders, colors, rotation values, and glue
   * intensities and weights (blend-shape keyforms included), named by their
   * {@link MocData} array and index (see {@link ValuePatch}). The model's
   * arrays change, so every instance of it sees them at its next evaluation;
   * this one recomputes only the objects they touch, as if it had been built
   * from the patched data. Inactive meshes keep their last vertices until
   * they are active again (C4), as for any change. Throws, and applies
   * nothing, if a patch names an array that cannot be patched or elements
   * outside it.
   */
  patch(patches) {
    const list = "group" in patches ? [patches] : patches;
    const current = this.revision === dataRevision(this.model);
    const e = applyPatches(this.model, list);
    const positions = this.model.positions;
    for (const [a, b] of e.positions) this.heap.set(positions.subarray(a, b), a);
    for (const d of e.deformers) this.deformerPatched[d] = 1;
    for (const i of e.meshVertices) this.meshPatched[i] = 1;
    if (e.glue) this.gluePatched = true;
    this.patched = true;
    if (current) this.revision = dataRevision(this.model);
  }
  // ------------------------------------------------------------ evaluation
  /** Runs the whole pipeline for the current inputs. */
  evaluate() {
    const revision = dataRevision(this.model);
    if (revision !== this.revision) {
      this.heap.set(this.model.positions, 0);
      this.revision = revision;
      this.fullPass = true;
    }
    this.locateBindings();
    this.evaluateParts();
    this.evaluateDeformers();
    this.evaluateMeshes();
    this.applyGlue();
    this.convertOutput();
    this.evaluateOffscreens();
    this.computeRenderOrder();
    this.firstEvaluation = false;
    this.fullPass = false;
    this.evaluations++;
    if (this.patched) {
      this.meshPatched.fill(0);
      this.deformerPatched.fill(0);
      this.gluePatched = false;
      this.patched = false;
    }
  }
  /** §1c.13. */
  computeRenderOrder() {
    this.orderer.compute(this);
  }
  /** §1c.1 + §1c.2 for every parameter binding, then per-band corners and blend-shape locations. */
  locateBindings() {
    const m = this.model;
    const p = m.parameters;
    const ev = this.evalValues;
    for (let i = 0; i < ev.length; i++) {
      ev[i] = evaluationValue(this.parameterValues[i], p.min[i], p.max[i], p.repeat[i] === 1);
    }
    const li = this.locIndex;
    const lt = this.locT;
    const keys = m.bindings.keys;
    const owner = m.bindings.parameter;
    const eps = m.bindings.epsilon;
    for (let b = 0; b < keys.length; b++) {
      const oor = locateKeyAt(keys[b], ev[owner[b]], li, lt, 0, eps[b]);
      const index = li[0];
      const t = lt[0];
      this.segChanged[b] = index !== this.segIndex[b] || t !== this.segT[b] ? 1 : 0;
      this.segIndex[b] = index;
      this.segT[b] = t;
      this.segOutOfRange[b] = oor ? 1 : 0;
    }
    const K = this.K;
    for (let bi = 0; bi < m.bands.length; bi++) {
      const band = m.bands[bi];
      let base = 0;
      let active = 0;
      let oor = 0;
      let changed = 0;
      for (let j = 0; j < band.bindings.length; j++) {
        const b = band.bindings[j];
        const s = band.strides[j];
        base += this.segIndex[b] * s;
        const t = this.segT[b];
        if (t !== 0) {
          this.bandStride[bi * K + active] = s;
          this.bandT[bi * K + active] = t;
          active++;
        }
        oor |= this.segOutOfRange[b];
        changed |= this.segChanged[b];
      }
      this.bandBase[bi] = base;
      this.bandActive[bi] = active;
      this.bandOutOfRange[bi] = oor;
      this.bandChanged[bi] = changed;
      if (active <= 4 && (changed || this.firstEvaluation || !this.incremental))
        this.cornerTables(bi, active, this.bandW, this.bandO, bi * 16);
    }
    this.frame++;
    const blends = this.plan.blends;
    for (let g = 0; g < blends.length; g++) {
      const bs = blends[g].binding;
      locateBlendKeyAt(bs.keys, ev[bs.parameter], li, lt, 0);
      const index = li[0];
      const t = lt[0];
      this.blendShapeWeight(g);
      const w = this.gv[0];
      const old = this.blendWeight[g];
      const sameWeight = w === old && (w !== 0 || 1 / w === 1 / old);
      this.blendChanged[g] = index !== this.blendIndex[g] || t !== this.blendT[g] || !sameWeight ? 1 : 0;
      this.blendIndex[g] = index;
      this.blendT[g] = t;
      this.blendWeight[g] = w;
      const u = fr(1 - t);
      this.blendWa[g] = u;
      this.blendWb[g] = index === bs.baseKey ? fr(1 - u) : t;
    }
  }
  /**
   * S2's corner weights and keyform offsets of a band into W[at…], O[at…]:
   * for corner c (bit L = the L-th active binding at its upper key), the
   * float32 running product over the active bindings in band order of t or
   * f32(1 − t), starting from 1, and the sum of the strides of the bits set.
   */
  cornerTables(band, active, W, O, at4) {
    const row = band * this.K;
    const n = 1 << active;
    for (let c = 0; c < n; c++) {
      let w = 1;
      let o = 0;
      for (let L = 0; L < active; L++) {
        const t = this.bandT[row + L];
        if (c & 1 << L) {
          w = fr(w * t);
          o += this.bandStride[row + L];
        } else w = fr(w * fr(1 - t));
      }
      W[at4 + c] = w;
      O[at4 + c] = o;
    }
  }
  /** The corner tables of a band with more than 4 active bindings (bigW, bigO), cached per frame. */
  bigTables(band) {
    if (this.bigBand === band && this.bigFrame === this.frame) return;
    const n = 1 << this.bandActive[band];
    if (this.bigW.length < n) {
      this.bigW = new Float32Array(n);
      this.bigO = new Int32Array(n);
    }
    this.cornerTables(band, this.bandActive[band], this.bigW, this.bigO, 0);
    this.bigBand = band;
    this.bigFrame = this.frame;
  }
  /**
   * Weight of a blend-shape binding into gv[0]: min(1, c₁, …, c_m) over its
   * constraints' values, so 1 without constraints; a weight above 1 does not
   * amplify, and a negative one is used as stored (§1c.4 step 3). (Results
   * go to slots rather than return values, which V8 would box
   * when the call is not inlined.)
   */
  blendShapeWeight(g) {
    const constraints = this.plan.blends[g].binding.constraints;
    if (constraints.length === 0) {
      this.gv[0] = 1;
      return;
    }
    let w = 1;
    for (let c = 0; c < constraints.length; c++) {
      const con = constraints[c];
      const u = this.evalValues[con.parameter];
      const ks = con.keys;
      const ws = con.weights;
      let cv;
      if (u <= ks[0]) cv = ws[0];
      else if (u >= ks[ks.length - 1]) cv = ws[ws.length - 1];
      else {
        let i = 0;
        while (i + 1 < ks.length && !(u < ks[i + 1])) i++;
        const t = fr(fr(u - ks[i]) / fr(ks[i + 1] - ks[i]));
        cv = fr(fr(fr(1 - t) * ws[i]) + fr(t * ws[i + 1]));
      }
      if (cv < w) w = cv;
    }
    this.gv[0] = w;
  }
  blendsChanged(list) {
    for (let j = 0; j < list.length; j++) if (this.blendChanged[list[j]]) return true;
    return false;
  }
  /**
   * Evaluates the first `count` scalar properties of an object into pv[0…]
   * (§1c.3 interpolation as S2's weighted sum, then §1c.4 blend shapes with
   * S4). Folded properties are copied while exact; a property shared with its
   * predecessor is evaluated once. Property `drawOrderAt` is the object's draw
   * order, which gets the formula of {@link drawOrder}; `target` = the object
   * is the target of at least one blend-shape keyform binding.
   */
  evalProps(props, count, band, blends, drawOrderAt = -1, target2 = false) {
    const pv = this.pv;
    const active = this.bandActive[band];
    for (let p = 0; p < count; p++) {
      const prop = props[p];
      if (p === drawOrderAt) {
        pv[p] = this.drawOrder(prop, band, blends, target2);
        continue;
      }
      if (p > 0 && prop === props[p - 1] && p - 1 !== drawOrderAt) {
        pv[p] = pv[p - 1];
        continue;
      }
      if (prop.constant === prop.constant && active <= prop.foldActive) {
        pv[p] = prop.constant;
        continue;
      }
      this.sumInterp(prop.values, band);
      let r = this.gv[0];
      const slots = prop.blendSlots;
      for (let j = 0; j < slots.length; j++) {
        this.blendStep(blends[slots[j]], prop.blendValues[j]);
        r = fr(r + this.gv[0]);
      }
      pv[p] = r;
    }
  }
  /**
   * One blend-shape contribution f32(w·s) of binding g into gv[0] (§1c.4,
   * S4): s = Q(i) on a key, otherwise f32(f32(wa·Q(i)) + f32(wb·Q(i+1)))
   * (wa = 1 − t and wb = t, but wb = f32(1 − f32(1 − t)) in the segment that
   * starts at the base key, whose value is 0).
   */
  blendStep(g, vals) {
    const i = this.blendIndex[g];
    const s = this.blendT[g] === 0 ? vals[i] : fr(fr(this.blendWa[g] * vals[i]) + fr(this.blendWb[g] * vals[i + 1]));
    this.gv[0] = fr(this.blendWeight[g] * s);
  }
  /**
   * The draw order of an art mesh (§1c.9) or a part (§1c.6):
   * n = trunc(f32(D + 0.001)), D being the weighted sum of its normal
   * keyforms (S2) and trunc toward zero; any object that is not a version-5
   * blend-shape target gets n, which can be negative (version-4 targets are
   * not clamped). A version-5 target adds its blend-shape
   * contributions w·s to n one at a time in binding order,
   * r ← f32(r + f32(w·s)), and gets min(1000, max(0, trunc(f32(r + 0.001)))),
   * even when they are all zero. Assumed, as not settled: the one-at-a-time
   * order for draw orders, and the interpolation rule at the bit level. This value is also the object's key
   * in its draw-order group (§1c.13).
   */
  drawOrder(prop, band, blends, target2) {
    let D;
    if (prop.constant === prop.constant && this.bandActive[band] <= prop.foldActive)
      D = prop.constant;
    else {
      this.sumInterp(prop.values, band);
      D = this.gv[0];
    }
    const n = Math.trunc(fr(D + DRAW_ORDER_TOLERANCE));
    if (!target2 || !this.clampTargets) return n;
    let r = n;
    const slots = prop.blendSlots;
    for (let j = 0; j < slots.length; j++) {
      this.blendStep(blends[slots[j]], prop.blendValues[j]);
      r = fr(r + this.gv[0]);
    }
    return Math.min(TARGET_DRAW_ORDER_MAX, Math.max(0, Math.trunc(fr(r + DRAW_ORDER_TOLERANCE))));
  }
  /**
   * A version-5 blend-shape target's own opacity and colors, pv[at…at+6]
   * (opacity, then multiply and screen r g b when there are colors), clamped
   * to [0, 1] once, after its blend shapes and before anything from a parent
   * NaN stays NaN.
   */
  clampTargetColors(at4, colors) {
    const pv = this.pv;
    pv[at4] = clampTarget(pv[at4], 0, 1);
    if (colors) for (let ch = 1; ch <= 6; ch++) pv[at4 + ch] = clampTarget(pv[at4 + ch], 0, 1);
  }
  /** S2's weighted sum of a scalar property into gv[0]. */
  sumInterp(values, band) {
    const active = this.bandActive[band];
    const base = this.bandBase[band];
    if (active === 0) {
      this.gv[0] = 0 + values[base];
      return;
    }
    let W = this.bandW;
    let O = this.bandO;
    let at4 = band * 16;
    if (active > 4) {
      this.bigTables(band);
      W = this.bigW;
      O = this.bigO;
      at4 = 0;
    }
    if (active === 1) {
      const r2 = fr(0 + fr(W[at4] * values[base]));
      this.gv[0] = fr(r2 + fr(W[at4 + 1] * values[base + O[at4 + 1]]));
      return;
    }
    const n = 1 << active;
    let r = 0;
    for (let c = 0; c < n; c++) r = fr(r + fr(W[at4 + c] * values[base + O[at4 + c]]));
    this.gv[0] = r;
  }
  /**
   * §1c.3 with S2 for a run of `length` floats of keyform positions into
   * heap[dst…]: the weighted sum over the band's corners, four per kernel
   * pass. With every binding on a key it is 0 + Q, a plain copy unless the
   * run holds −0.
   */
  interpPositions(offsets, plain, band, dst, length2) {
    const k = this.k;
    const active = this.bandActive[band];
    const base = this.bandBase[band];
    if (active === 0) {
      if (plain[base]) k.copy(dst, offsets[base], length2);
      else k.sum1(dst, offsets[base], 1, length2);
      return;
    }
    let W = this.bandW;
    let O = this.bandO;
    let at4 = band * 16;
    if (active > 4) {
      this.bigTables(band);
      W = this.bigW;
      O = this.bigO;
      at4 = 0;
    }
    if (active === 1) {
      k.sum2(dst, offsets[base], offsets[base + O[at4 + 1]], W[at4], W[at4 + 1], length2);
      return;
    }
    const n = 1 << active;
    for (let c = 0; c < n; c += 4) {
      const i = at4 + c;
      k.sum4(
        dst,
        offsets[base + O[i]],
        offsets[base + O[i + 1]],
        offsets[base + O[i + 2]],
        offsets[base + O[i + 3]],
        W[i],
        W[i + 1],
        W[i + 2],
        W[i + 3],
        length2,
        c > 0 ? 1 : 0
      );
    }
  }
  /** Adds positional blend shapes to heap[dst…] (§1c.4, S4: the base keyform reads as zeros). */
  blendPositions(dst, length2, blends) {
    const zero2 = this.zeroOffset;
    for (let j = 0; j < blends.length; j++) {
      const g = blends[j];
      const offsets = this.plan.blends[g].positionOffsets;
      const i = this.blendIndex[g];
      const t = this.blendT[g];
      const w = this.blendWeight[g];
      const a = offsets[i] < 0 ? zero2 : offsets[i];
      if (t === 0) this.k.blend0(dst, a, w, length2);
      else {
        const b = offsets[i + 1] < 0 ? zero2 : offsets[i + 1];
        this.k.blend1(dst, a, b, this.blendWa[g], this.blendWb[g], w, length2);
      }
    }
  }
  // ---------------------------------------------------------------- parts
  /** §1c.5 (parts) and §1c.6. */
  evaluateParts() {
    const parts = this.model.parts;
    const plans2 = this.plan.parts;
    for (let p = 0; p < plans2.length; p++) {
      const plan = plans2[p];
      const parent = parts.parent[p];
      this.partActive[p] = parts.enabled[p] && !this.bandOutOfRange[plan.band] && (parent < 0 || this.partActive[parent]) ? 1 : 0;
      this.evalProps(plan.props, 1, plan.band, plan.blends, 0, plan.blends.length > 0);
      this.partDrawOrder[p] = this.pv[0];
    }
  }
  // ------------------------------------------------------------ deformers
  /** §1c.5 (deformers) and §1c.7, skipping deformers whose inputs did not change. */
  evaluateDeformers() {
    const d = this.model.deformers;
    const plans2 = this.plan.deformers;
    const first = this.firstEvaluation || !this.incremental || this.fullPass;
    for (let i = 0; i < plans2.length; i++) {
      const plan = plans2[i];
      const parent = d.parent[i];
      const part = d.part[i];
      const band = plan.band;
      this.deformerActive[i] = d.enabled[i] && !this.bandOutOfRange[band] && (part < 0 || this.partActive[part]) && (parent < 0 || this.deformerActive[parent]) ? 1 : 0;
      const dirty = first || this.deformerPatched[i] === 1 || this.bandChanged[band] === 1 || this.blendsChanged(plan.blends) || parent >= 0 && this.deformerDirty[parent] === 1;
      this.deformerDirty[i] = dirty ? 1 : 0;
      if (!dirty) continue;
      const pv = this.pv;
      this.evalProps(plan.props, plan.kind === 1 ? 11 : 7, band, plan.blends);
      if (this.clampTargets && plan.blends.length > 0) {
        this.clampTargetColors(0, this.hasColors);
        if (plan.kind === 1) {
          pv[7] = clampTarget(pv[7], -TARGET_ANGLE_LIMIT, TARGET_ANGLE_LIMIT);
          pv[10] = clampTarget(pv[10], TARGET_SCALE_MIN, TARGET_SCALE_MAX);
        }
      }
      if (plan.kind === 0) this.evaluateWarp(i, parent);
      else this.evaluateRotation(i, parent);
      const opacity = pv[0];
      this.deformerOpacity[i] = parent >= 0 ? fr(opacity * this.deformerOpacity[parent]) : opacity;
      const base = i * 6;
      const acc = this.deformerColors;
      if (this.hasColors) {
        for (let ch = 0; ch < 6; ch++) acc[base + ch] = pv[1 + ch];
        if (parent >= 0) combineColors(acc, base, acc, parent * 6);
      } else {
        acc[base] = 1;
        acc[base + 1] = 1;
        acc[base + 2] = 1;
        acc[base + 3] = 0;
        acc[base + 4] = 0;
        acc[base + 5] = 0;
      }
    }
  }
  evaluateWarp(i, parent) {
    const plan = this.plan.deformers[i];
    const band = plan.band;
    const grid = this.gridOffset[i];
    const length2 = plan.gridLength;
    const base = this.bandBase[band];
    if (parent >= 0 && this.bandActive[band] === 0 && plan.blends.length === 0 && plan.plainRun[base]) {
      this.mapThrough(parent, plan.positionOffsets[base], grid, length2 / 2);
    } else {
      this.interpPositions(plan.positionOffsets, plan.plainRun, band, grid, length2);
      if (plan.blends.length) this.blendPositions(grid, length2, plan.blends);
      if (parent >= 0) this.mapThrough(parent, grid, grid, length2 / 2);
    }
    this.sigma[i] = parent < 0 ? 1 : this.plan.deformers[parent].kind === 1 ? this.rotScale[parent] : this.sigma[parent];
  }
  evaluateRotation(i, parent) {
    const plan = this.plan.deformers[i];
    const band = plan.band;
    const kf = this.model.keyforms;
    const a = this.pv[7];
    const x = this.pv[8];
    const y = this.pv[9];
    const s = this.pv[10];
    const cornerKeyform = plan.firstKeyform + this.bandBase[band];
    this.rotMirrorX[i] = kf.rotationMirrorX[cornerKeyform] === 1 ? 1 : 0;
    this.rotMirrorY[i] = kf.rotationMirrorY[cornerKeyform] === 1 ? 1 : 0;
    const base = plan.baseAngle;
    let ox, oy, angle, scale;
    if (parent < 0) {
      ox = x;
      oy = y;
      angle = fr(a + base);
      scale = s;
    } else {
      const rotationParent = this.plan.deformers[parent].kind === 1;
      const h = this.heap;
      const pr = this.probeOffset;
      h[pr] = x;
      h[pr + 1] = y;
      h[pr + 2] = x;
      h[pr + 3] = fr(y - (rotationParent ? PROBE_ROTATION : PROBE_WARP));
      this.mapThrough(parent, pr, pr + 4, 2);
      ox = h[pr + 4];
      oy = h[pr + 5];
      angle = probedAngle(a, base, ox, oy, h[pr + 6], h[pr + 7]);
      scale = fr(s * (rotationParent ? this.rotScale[parent] : this.sigma[parent]));
    }
    const [c, sn] = rotationCS(angle, scale);
    this.rotOx[i] = ox;
    this.rotOy[i] = oy;
    this.rotAngle[i] = angle;
    this.rotScale[i] = scale;
    this.rotC[i] = c;
    this.rotS[i] = sn;
  }
  /** Maps `count` points heap[src…] → heap[dst…] (src = dst allowed) through deformer `def`'s world form. */
  mapThrough(def, src, dst, count) {
    const plan = this.plan.deformers[def];
    if (plan.kind === 1) {
      this.k.rotate(
        src,
        dst,
        count,
        this.rotC[def],
        this.rotS[def],
        1,
        this.rotOx[def],
        this.rotOy[def],
        this.rotMirrorX[def],
        this.rotMirrorY[def]
      );
      return;
    }
    this.k.warp(
      this.gridOffset[def],
      plan.rows,
      plan.columns,
      plan.bilinear ? 1 : 0,
      src,
      dst,
      count,
      this.scratchOffset
    );
  }
  // --------------------------------------------------------------- meshes
  /**
   * §1c.5 (art meshes) and §1c.9. Vertices only for active meshes whose inputs
   * changed (or changed while they were inactive); inactive meshes keep their
   * arrays (C4).
   */
  evaluateMeshes() {
    const me = this.model.meshes;
    const plans2 = this.plan.meshes;
    const first = this.firstEvaluation || !this.incremental || this.fullPass;
    const colors = this.colors;
    for (let i = 0; i < plans2.length; i++) {
      const plan = plans2[i];
      const band = plan.band;
      const part = me.part[i];
      const def = me.deformer[i];
      this.drawableActive[i] = me.enabled[i] && !this.bandOutOfRange[band] && (part < 0 || this.partActive[part]) && (def < 0 || this.deformerActive[def]) ? 1 : 0;
      const dirty = first || this.meshPatched[i] === 1 || this.bandChanged[band] === 1 || this.blendsChanged(plan.blends) || def >= 0 && this.deformerDirty[def] === 1;
      const evaluate = this.drawableActive[i] === 1 && (dirty || this.meshStale[i] === 1);
      if (!this.drawableActive[i] && dirty) this.meshStale[i] = 1;
      this.meshEvaluated[i] = evaluate ? 1 : 0;
      if (evaluate) {
        this.meshStale[i] = 0;
        const V = me.vertexCount[i];
        const local = this.localOffset[i];
        const base2 = this.bandBase[band];
        if (def >= 0 && this.bandActive[band] === 0 && plan.blends.length === 0 && plan.plainRun[base2]) {
          this.mapThrough(def, plan.positionOffsets[base2], local, V);
        } else {
          this.interpPositions(plan.positionOffsets, plan.plainRun, band, local, 2 * V);
          if (plan.blends.length) this.blendPositions(local, 2 * V, plan.blends);
          if (def >= 0) this.mapThrough(def, local, local, V);
        }
      }
      if (this.drawableActive[i] === 0) {
        if (plan.blends.length) {
          this.blendPositions(this.outOffset[i], 2 * me.vertexCount[i], plan.blends);
          this.drawableVertexVersion[i]++;
          this.meshStale[i] = 1;
        }
        this.drawableVisible[i] = 0;
        continue;
      }
      const pv = this.pv;
      this.evalProps(plan.props, 8, band, plan.blends, 1, plan.blends.length > 0);
      if (this.clampTargets && plan.blends.length > 0) {
        pv[0] = clampTarget(pv[0], 0, 1);
        if (this.hasColors) for (let ch = 2; ch < 8; ch++) pv[ch] = clampTarget(pv[ch], 0, 1);
      }
      let op2 = pv[0];
      if (def >= 0) op2 = fr(op2 * this.deformerOpacity[def]);
      const chain = this.meshPartChain[i];
      if (chain.length) {
        let acc = this.partOpacities[chain[chain.length - 1]];
        for (let c = chain.length - 2; c >= 0; c--) acc = fr(acc * this.partOpacities[chain[c]]);
        op2 = fr(op2 * acc);
      }
      this.drawableOpacity[i] = op2;
      this.drawableDrawOrder[i] = pv[1];
      const base = i * 3;
      if (this.hasColors) {
        if (def >= 0) {
          for (let ch = 0; ch < 6; ch++) colors[ch] = pv[2 + ch];
          combineColors(colors, 0, this.deformerColors, def * 6);
          for (let ch = 0; ch < 3; ch++) {
            this.drawableMultiply[base + ch] = clamp01(colors[ch]);
            this.drawableScreen[base + ch] = clamp01(colors[3 + ch]);
          }
        } else
          for (let ch = 0; ch < 3; ch++) {
            this.drawableMultiply[base + ch] = pv[2 + ch];
            this.drawableScreen[base + ch] = pv[5 + ch];
          }
      } else {
        this.drawableMultiply[base] = 1;
        this.drawableMultiply[base + 1] = 1;
        this.drawableMultiply[base + 2] = 1;
        this.drawableScreen[base] = 0;
        this.drawableScreen[base + 1] = 0;
        this.drawableScreen[base + 2] = 0;
      }
      this.drawableVisible[i] = op2 !== 0 ? 1 : 0;
    }
  }
  /**
   * §1c.10 with C4: glues in file order, pairs applied
   * sequentially, in place on the persistent arrays of all glued meshes,
   * active or not. Active glued meshes start from their fresh positions and
   * are converted to output space afterwards; inactive ones keep their array
   * as it stands (so their glue changes accumulate from call to call).
   */
  applyGlue() {
    const g = this.model.glues;
    const plans2 = this.plan.glues;
    const meshes = this.plan.glueMeshes;
    if (plans2.length === 0 || !this.glueOn) return;
    let run = this.firstEvaluation || !this.incremental || this.fullPass || this.gluePatched;
    for (let k = 0; !run && k < meshes.length; k++) {
      const d = meshes[k];
      if (!this.drawableActive[d] || !this.wasActive[d] || this.meshEvaluated[d]) run = true;
    }
    for (let k = 0; !run && k < plans2.length; k++) {
      if (this.bandChanged[plans2[k].band] || this.blendsChanged(plans2[k].blends)) run = true;
    }
    if (!run) return;
    const vertexCount = this.model.meshes.vertexCount;
    for (let k = 0; k < meshes.length; k++) {
      const d = meshes[k];
      this.drawableVertexVersion[d]++;
      if (this.drawableActive[d])
        this.k.copy(this.outOffset[d], this.localOffset[d], 2 * vertexCount[d]);
    }
    const h = this.heap;
    for (let i = 0; i < plans2.length; i++) {
      const plan = plans2[i];
      this.evalProps(plan.props, 1, plan.band, plan.blends);
      const intensity = this.clampTargets && plan.blends.length > 0 ? clampTarget(this.pv[0], 0, 1) : this.pv[0];
      const A = this.outOffset[g.meshA[i]];
      const B = this.outOffset[g.meshB[i]];
      const va = g.vertexA[i];
      const vb = g.vertexB[i];
      const wa = g.weightA[i];
      const wb = g.weightB[i];
      for (let p = 0; p < va.length; p++) {
        const ia = A + 2 * va[p];
        const ib = B + 2 * vb[p];
        const fa = wa[p];
        const fb = wb[p];
        const ax = h[ia];
        const ay = h[ia + 1];
        const bx = h[ib];
        const by = h[ib + 1];
        h[ia] = fr(ax + fr(fr(fr(bx - ax) * fa) * intensity));
        h[ia + 1] = fr(ay + fr(fr(fr(by - ay) * fa) * intensity));
        h[ib] = fr(bx + fr(fr(fr(ax - bx) * fb) * intensity));
        h[ib + 1] = fr(by + fr(fr(fr(ay - by) * fb) * intensity));
      }
    }
    if (!this.flipOutput) return;
    for (let k = 0; k < meshes.length; k++) {
      const d = meshes[k];
      if (this.drawableActive[d])
        this.k.flipY(this.outOffset[d], this.outOffset[d], 2 * vertexCount[d]);
    }
  }
  /**
   * §1c.11 for the meshes without glue that were evaluated in this call:
   * negate y unless canvas flag bit 0 is set. Arrays of meshes that were not
   * evaluated keep their contents (C4).
   */
  convertOutput() {
    const vertexCount = this.model.meshes.vertexCount;
    for (let i = 0; i < vertexCount.length; i++) {
      if (this.isGlued[i] || !this.meshEvaluated[i]) continue;
      this.drawableVertexVersion[i]++;
      const n = 2 * vertexCount[i];
      if (this.flipOutput) this.k.flipY(this.outOffset[i], this.localOffset[i], n);
      else this.k.copy(this.outOffset[i], this.localOffset[i], n);
    }
    this.wasActive.set(this.drawableActive);
  }
  /** §1c.14 (opacity and colors; render order is assigned with drawables). */
  evaluateOffscreens() {
    const plans2 = this.plan.offscreens;
    for (let o = 0; o < plans2.length; o++) {
      const plan = plans2[o];
      const pv = this.pv;
      this.evalProps(plan.props, 7, plan.band, plan.blends);
      if (this.clampTargets && plan.blends.length > 0) this.clampTargetColors(0, true);
      let op2 = fr(pv[0] * this.partOpacities[plan.owner]);
      const chain = plan.partChain;
      for (let c = 0; c < chain.length; c++) op2 = fr(op2 * this.partOpacities[chain[c]]);
      this.offscreenOpacity[o] = op2;
      for (let ch = 0; ch < 3; ch++) {
        this.offscreenMultiply[o * 3 + ch] = pv[1 + ch];
        this.offscreenScreen[o * 3 + ch] = pv[4 + ch];
      }
    }
  }
};
function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
function combineColors(colors, cBase, acc, pBase) {
  for (let ch = 0; ch < 3; ch++) {
    colors[cBase + ch] = fr(colors[cBase + ch] * acc[pBase + ch]);
    const s = colors[cBase + 3 + ch];
    const ps = acc[pBase + 3 + ch];
    colors[cBase + 3 + ch] = fr(fr(s + ps) - fr(s * ps));
  }
}

// src/core/moc/structure.ts
var Report = class {
  constructor(strict) {
    this.strict = strict;
  }
  list = [];
  error(level, code, kind2, message, index, field) {
    if (level === "official" || this.strict)
      this.list.push({
        code,
        severity: "error",
        kind: kind2,
        ...index !== void 0 ? { index } : {},
        ...field !== void 0 ? { field } : {},
        message
      });
  }
  warn(code, kind2, message, index, field) {
    if (this.strict)
      this.list.push({
        code,
        severity: "warning",
        kind: kind2,
        ...index !== void 0 ? { index } : {},
        ...field !== void 0 ? { field } : {},
        message
      });
  }
  get errors() {
    return this.list.filter((d) => d.severity === "error").length;
  }
};
function checkStructure(d, v, r) {
  const ids = (kind2, i) => {
    const id = d[kind2].ids[i];
    return id !== void 0 ? ` (${id})` : "";
  };
  const name2 = (kind2, i) => kind2 === "parts" || kind2 === "deformers" || kind2 === "artMeshes" || kind2 === "parameters" || kind2 === "glues" ? `${kind2}[${i}]${ids(kind2, i)}` : `${kind2}[${i}]`;
  const isIndex = (x, lo, hi) => Number.isInteger(x) && x >= lo && x < hi;
  const index = (level, kind2, i, field, value, lo, hi, target2) => {
    if (isIndex(value, lo, hi)) return true;
    r.error(
      level,
      "index-out-of-range",
      kind2,
      `${name2(kind2, i)}${field ? `.${field}` : ""} = ${value} is out of range [${lo}, ${hi}) of ${target2}`,
      i,
      field
    );
    return false;
  };
  const range = (level, kind2, i, field, first, count, total, target2) => {
    if (count < 0) {
      r.error(
        level,
        "negative-count",
        kind2,
        `${name2(kind2, i)}: negative count ${count} for ${target2}`,
        i,
        field
      );
      return false;
    }
    if (count === 0) return true;
    if (first >= 0 && first + count <= total) return true;
    r.error(
      level,
      "range-out-of-bounds",
      kind2,
      `${name2(kind2, i)}.${field}: [${first}, ${first + count}) is out of bounds of ${target2} (0\u2026${total})`,
      i,
      field
    );
    return false;
  };
  const n = {
    parts: d.parts.ids.length,
    deformers: d.deformers.ids.length,
    warps: d.warpDeformers.band.length,
    rotations: d.rotationDeformers.band.length,
    meshes: d.artMeshes.ids.length,
    parameters: d.parameters.ids.length,
    partKeyforms: d.partKeyforms.drawOrder.length,
    warpKeyforms: d.warpKeyforms.opacity.length,
    rotationKeyforms: d.rotationKeyforms.opacity.length,
    meshKeyforms: d.artMeshKeyforms.opacity.length,
    positions: d.keyformPositions.length,
    bindingEntries: d.bindingIndices.length,
    bands: d.bands.firstEntry.length,
    bindings: d.parameterBindings.firstKey.length,
    keys: d.keys.length,
    uvs: d.uvs.length,
    triangles: d.triangleIndices.length,
    masks: d.maskEntries.length,
    groups: d.drawOrderGroups.firstObject.length,
    groupObjects: d.drawOrderGroupObjects.kind.length,
    glues: d.glues.ids.length,
    glueInfo: d.glueInfo.weight.length,
    glueKeyforms: d.glueKeyforms.intensity.length,
    multiplyColors: d.multiplyColors?.r.length ?? 0,
    screenColors: d.screenColors?.r.length ?? 0,
    offscreens: d.offscreens?.part.length ?? 0,
    offscreenKeyforms: d.offscreenKeyforms?.opacity.length ?? 0
  };
  if (!(d.canvas.pixelsPerUnit > 0))
    r.warn(
      "canvas",
      "canvas",
      `canvas.pixelsPerUnit = ${d.canvas.pixelsPerUnit} is not positive`,
      void 0,
      "pixelsPerUnit"
    );
  const flags = (kind2, field, values) => {
    for (let i = 0; i < values.length; i++)
      if (values[i] !== 0 && values[i] !== 1)
        r.error(
          "official",
          "flag-value",
          kind2,
          `${name2(kind2, i)}.${field} = ${values[i]}, but a flag is 0 or 1`,
          i,
          field
        );
  };
  flags("parts", "initiallyVisible", d.parts.initiallyVisible);
  flags("parts", "enabled", d.parts.enabled);
  flags("deformers", "visible", d.deformers.visible);
  flags("deformers", "enabled", d.deformers.enabled);
  flags("artMeshes", "visible", d.artMeshes.visible);
  flags("artMeshes", "enabled", d.artMeshes.enabled);
  flags("parameters", "repeat", d.parameters.repeat);
  const keys = d.keys;
  const bindingKeyCount = new Int32Array(n.bindings).fill(-1);
  const keysOk = (kind2, i, firstField, first, count) => {
    if (!range("strict", kind2, i, firstField, first, count, n.keys, "keys")) return false;
    for (let k = first + 1; k < first + count; k++)
      if (!(keys[k] > keys[k - 1])) {
        r.error(
          "strict",
          "keys-unsorted",
          kind2,
          `${name2(kind2, i)}: keys are not strictly ascending (${keys[k - 1]} then ${keys[k]})`,
          i,
          firstField
        );
        return false;
      }
    return true;
  };
  for (let b = 0; b < n.bindings; b++) {
    const first = d.parameterBindings.firstKey[b];
    const count = d.parameterBindings.keyCount[b];
    if (count === 0) {
      r.error(
        "strict",
        "no-keys",
        "parameterBindings",
        `parameterBindings[${b}]: has no keys`,
        b,
        "keyCount"
      );
      continue;
    }
    if (keysOk("parameterBindings", b, "firstKey", first, count)) bindingKeyCount[b] = count;
  }
  const bindingOwner = new Int32Array(n.bindings).fill(-1);
  for (let p = 0; p < n.parameters; p++) {
    const min = d.parameters.min[p];
    const max2 = d.parameters.max[p];
    const def = d.parameters.defaultValue[p];
    if (min > max2)
      r.error(
        "strict",
        "min-above-max",
        "parameters",
        `${name2("parameters", p)}: min ${min} > max ${max2}`,
        p,
        "min"
      );
    else if (def < min || def > max2)
      r.warn(
        "default-outside-range",
        "parameters",
        `${name2("parameters", p)}: default ${def} is outside [${min}, ${max2}]`,
        p,
        "defaultValue"
      );
    if (d.parameters.decimals[p] < 0)
      r.error(
        "official",
        "value-range",
        "parameters",
        `${name2("parameters", p)}.decimals = ${d.parameters.decimals[p]} is negative (S6)`,
        p,
        "decimals"
      );
    const first = d.parameters.firstBinding[p];
    const count = d.parameters.bindingCount[p];
    if (range(
      "strict",
      "parameters",
      p,
      "firstBinding",
      first,
      count,
      n.bindings,
      "parameterBindings"
    ))
      for (let b = first; b < first + count; b++) {
        if (bindingOwner[b] !== -1)
          r.error(
            "strict",
            "binding-ownership",
            "parameterBindings",
            `parameterBindings[${b}] is owned by parameters ${bindingOwner[b]} and ${p}`,
            b
          );
        else bindingOwner[b] = p;
      }
    if (v >= 4) {
      const t = d.parameters.type[p];
      if (t !== 0 && t !== 1)
        r.error(
          "strict",
          "parameter-type",
          "parameters",
          `${name2("parameters", p)}.type = ${t} (0 = normal, 1 = blend shape)`,
          p,
          "type"
        );
      range(
        "strict",
        "parameters",
        p,
        "firstKey",
        d.parameters.firstKey[p],
        d.parameters.keyCount[p],
        n.keys,
        "keys"
      );
    }
  }
  for (let b = 0; b < n.bindings; b++)
    if (bindingOwner[b] === -1)
      r.error(
        "strict",
        "binding-ownership",
        "parameterBindings",
        `parameterBindings[${b}] is owned by no parameter`,
        b
      );
  for (let e = 0; e < n.bindingEntries; e++)
    index(
      "official",
      "bindingIndices",
      e,
      void 0,
      d.bindingIndices[e],
      0,
      n.bindings,
      "parameterBindings"
    );
  const bandKeyforms = new Float64Array(n.bands).fill(-1);
  for (let b = 0; b < n.bands; b++) {
    const first = d.bands.firstEntry[b];
    const count = d.bands.entryCount[b];
    if (!range("strict", "bands", b, "firstEntry", first, count, n.bindingEntries, "bindingIndices"))
      continue;
    let size = 1;
    let ok = true;
    for (let j = first; j < first + count; j++) {
      const binding = d.bindingIndices[j];
      const keyCount = isIndex(binding, 0, n.bindings) ? bindingKeyCount[binding] : -1;
      if (keyCount < 0) {
        ok = false;
        break;
      }
      size *= keyCount;
    }
    if (!ok) continue;
    if (size > 2147483647) {
      r.error(
        "strict",
        "band-overflow",
        "bands",
        `bands[${b}]: keyform count ${size} overflows`,
        b
      );
      continue;
    }
    bandKeyforms[b] = size;
  }
  const keyforms = (kind2, i, band, first, count, total, target2) => {
    const bandOk = index("official", kind2, i, "band", band, 0, n.bands, "bands");
    const rangeOk = range("strict", kind2, i, "firstKeyform", first, count, total, target2);
    if (bandOk && bandKeyforms[band] >= 0 && count !== bandKeyforms[band])
      r.error(
        "strict",
        "keyform-count",
        kind2,
        `${name2(kind2, i)}: ${count} keyforms, but its band's bindings need ${bandKeyforms[band]}`,
        i,
        "keyformCount"
      );
    return rangeOk;
  };
  const colorsN = Math.min(n.multiplyColors, n.screenColors);
  const normalOwner = (count) => new Int32Array(count).fill(-1);
  const warpNormal = normalOwner(n.warpKeyforms);
  const rotationNormal = normalOwner(n.rotationKeyforms);
  const meshNormal = normalOwner(n.meshKeyforms);
  const colors = (kind2, i, first, count, firstColor, keyformKind, owner) => {
    const end = Math.min(owner.length, first + count);
    for (let k = Math.max(0, first); k < end; k++) owner[k] = i;
    if (v < 4 || !firstColor) return;
    const fc = firstColor[i];
    if (fc < 0)
      r.error(
        "official",
        "index-out-of-range",
        kind2,
        `${name2(kind2, i)}.firstColor = ${fc} is negative`,
        i,
        "firstColor"
      );
    else range("official", kind2, i, "firstColor", fc, count, colorsN, "the color entries");
    if (v < 5) return;
    const kf = d[keyformKind];
    for (let p = 0; p < count; p++) {
      const k = first + p;
      if (k < 0 || k >= kf.opacity.length) break;
      const m = kf.multiplyColor[k];
      const s = kf.screenColor[k];
      if (m !== fc + p || s !== fc + p)
        r.warn(
          "color-index",
          keyformKind,
          `${keyformKind}[${k}]: color indices ${m}/${s}, but the runtime uses ${name2(kind2, i)}'s first color entry + ${p} = ${fc + p} for both (C5)`,
          k,
          "multiplyColor"
        );
    }
  };
  const keyformColorIndices = (keyformKind) => {
    if (v < 5) return;
    const kf = d[keyformKind];
    for (const [field, N] of [
      ["multiplyColor", n.multiplyColors],
      ["screenColor", n.screenColors]
    ]) {
      const values = kf[field];
      for (let k = 0; k < values.length; k++) {
        const x = values[k];
        if (x >= 0 && x < N) continue;
        r.error(
          x === N ? "strict" : "official",
          "index-out-of-range",
          keyformKind,
          `${keyformKind}[${k}].${field} = ${x} is out of range [0, ${N}) of the color entries${x === N ? " (the official check accepts N)" : ""}`,
          k,
          field
        );
      }
    }
  };
  const partOffscreen = d.parts.offscreen ?? new Int32Array(n.parts).fill(-1);
  for (let p = 0; p < n.parts; p++) {
    const parent = d.parts.parent[p];
    if (index("official", "parts", p, "parent", parent, -1, n.parts, "parts") && !(parent < p))
      r.error(
        "strict",
        "parent-order",
        "parts",
        `${name2("parts", p)}.parent = ${parent} must be -1 or an earlier part`,
        p,
        "parent"
      );
    keyforms(
      "parts",
      p,
      d.parts.band[p],
      d.parts.firstKeyform[p],
      d.parts.keyformCount[p],
      n.partKeyforms,
      "partKeyforms"
    );
    if (v >= 6)
      index("strict", "parts", p, "offscreen", partOffscreen[p], -1, n.offscreens, "offscreens");
  }
  for (let i = 0; i < n.deformers; i++) {
    const kind2 = d.deformers.kind[i];
    if (kind2 !== 0 && kind2 !== 1)
      r.error(
        "official",
        "kind",
        "deformers",
        `${name2("deformers", i)}.kind = ${kind2} (0 = warp, 1 = rotation)`,
        i,
        "kind"
      );
    else
      index(
        "official",
        "deformers",
        i,
        "kindIndex",
        d.deformers.kindIndex[i],
        0,
        kind2 === 0 ? n.warps : n.rotations,
        kind2 === 0 ? "warpDeformers" : "rotationDeformers"
      );
    index("official", "deformers", i, "part", d.deformers.part[i], -1, n.parts, "parts");
    const parent = d.deformers.parent[i];
    if (index("official", "deformers", i, "parent", parent, -1, n.deformers, "deformers") && !(parent < i))
      r.error(
        "strict",
        "parent-order",
        "deformers",
        `${name2("deformers", i)}.parent = ${parent} must be -1 or an earlier deformer`,
        i,
        "parent"
      );
    const band = d.deformers.band[i];
    if (index("official", "deformers", i, "band", band, 0, n.bands, "bands")) {
      const k = d.deformers.kindIndex[i];
      const own = kind2 === 0 && isIndex(k, 0, n.warps) ? d.warpDeformers.band[k] : kind2 === 1 && isIndex(k, 0, n.rotations) ? d.rotationDeformers.band[k] : band;
      if (own !== band)
        r.warn(
          "band-mismatch",
          "deformers",
          `${name2("deformers", i)}.band = ${band}, but its ${kind2 === 0 ? "warp" : "rotation"} record has band ${own}, which is the one evaluated`,
          i,
          "band"
        );
    }
  }
  const positionRuns = [];
  for (let w = 0; w < n.warps; w++) {
    const R = d.warpDeformers.rows[w];
    const C = d.warpDeformers.columns[w];
    const points = d.warpDeformers.pointCount[w];
    if (!(R >= 1 && C >= 1))
      r.error(
        "strict",
        "grid-size",
        "warpDeformers",
        `warpDeformers[${w}]: grid of ${R}\xD7${C} cells`,
        w,
        "rows"
      );
    if (points !== (R + 1) * (C + 1))
      r.error(
        "official",
        "grid-points",
        "warpDeformers",
        `warpDeformers[${w}]: ${points} grid points, but (rows+1)(columns+1) = ${(R + 1) * (C + 1)}`,
        w,
        "pointCount"
      );
    const first = d.warpDeformers.firstKeyform[w];
    const count = d.warpDeformers.keyformCount[w];
    if (keyforms(
      "warpDeformers",
      w,
      d.warpDeformers.band[w],
      first,
      count,
      n.warpKeyforms,
      "warpKeyforms"
    ))
      for (let k = first; k < first + count; k++)
        positionRuns.push({
          kind: "warpDeformers",
          i: w,
          keyform: "warpKeyforms",
          k,
          floats: 2 * points
        });
    colors(
      "warpDeformers",
      w,
      first,
      count,
      d.warpDeformers.firstColor,
      "warpKeyforms",
      warpNormal
    );
  }
  for (let i = 0; i < n.rotations; i++) {
    const first = d.rotationDeformers.firstKeyform[i];
    const count = d.rotationDeformers.keyformCount[i];
    keyforms(
      "rotationDeformers",
      i,
      d.rotationDeformers.band[i],
      first,
      count,
      n.rotationKeyforms,
      "rotationKeyforms"
    );
    colors(
      "rotationDeformers",
      i,
      first,
      count,
      d.rotationDeformers.firstColor,
      "rotationKeyforms",
      rotationNormal
    );
  }
  const meshes = d.artMeshes;
  const maskEntries = (kind2, i, first, count) => {
    range("strict", kind2, i, "firstMask", first, count, n.masks, "maskEntries");
  };
  for (let e = 0; e < n.masks; e++) {
    const m = d.maskEntries[e];
    if (!isIndex(m, -1, n.meshes))
      r.error(
        "official",
        "index-out-of-range",
        "maskEntries",
        `maskEntries[${e}] = ${m} is not an art mesh (\u22121 or 0\u2026${n.meshes - 1})`,
        e
      );
  }
  for (let m = 0; m < n.meshes; m++) {
    const V = meshes.vertexCount[m];
    if (V < 0)
      r.error(
        "strict",
        "value-range",
        "artMeshes",
        `${name2("artMeshes", m)}: negative vertex count ${V}`,
        m,
        "vertexCount"
      );
    const first = meshes.firstKeyform[m];
    const count = meshes.keyformCount[m];
    if (keyforms("artMeshes", m, meshes.band[m], first, count, n.meshKeyforms, "artMeshKeyforms") && V >= 0)
      for (let k = first; k < first + count; k++)
        positionRuns.push({
          kind: "artMeshes",
          i: m,
          keyform: "artMeshKeyforms",
          k,
          floats: 2 * V
        });
    index("strict", "artMeshes", m, "part", meshes.part[m], -1, n.parts, "parts");
    index(
      "official",
      "artMeshes",
      m,
      "deformer",
      meshes.deformer[m],
      -1,
      n.deformers,
      "deformers"
    );
    if (meshes.texture[m] < 0)
      r.error(
        "official",
        "texture-negative",
        "artMeshes",
        `${name2("artMeshes", m)}.texture = ${meshes.texture[m]} is negative`,
        m,
        "texture"
      );
    range(
      "official",
      "artMeshes",
      m,
      "firstUv",
      meshes.firstUv[m],
      2 * Math.max(V, 0),
      n.uvs,
      "uvs"
    );
    const tFirst = meshes.firstTriangleIndex[m];
    const tCount = meshes.triangleIndexCount[m];
    if (range(
      "strict",
      "artMeshes",
      m,
      "firstTriangleIndex",
      tFirst,
      tCount,
      n.triangles,
      "triangleIndices"
    )) {
      if (tCount % 3 !== 0)
        r.error(
          "strict",
          "triangle-count",
          "artMeshes",
          `${name2("artMeshes", m)}: ${tCount} triangle indices, not a multiple of 3`,
          m,
          "triangleIndexCount"
        );
      for (let t = tFirst; t < tFirst + tCount; t++)
        if (d.triangleIndices[t] >= V) {
          r.error(
            "strict",
            "triangle-index",
            "artMeshes",
            `${name2("artMeshes", m)}: triangle index ${d.triangleIndices[t]} \u2265 vertex count ${V}`,
            m,
            "firstTriangleIndex"
          );
          break;
        }
    }
    maskEntries("artMeshes", m, meshes.firstMask[m], meshes.maskCount[m]);
    colors("artMeshes", m, first, count, meshes.firstColor, "artMeshKeyforms", meshNormal);
  }
  keyformColorIndices("warpKeyforms");
  keyformColorIndices("rotationKeyforms");
  keyformColorIndices("artMeshKeyforms");
  for (let g = 0; g < n.glues; g++) {
    const gl = d.glues;
    keyforms(
      "glues",
      g,
      gl.band[g],
      gl.firstKeyform[g],
      gl.keyformCount[g],
      n.glueKeyforms,
      "glueKeyforms"
    );
    const aOk = index("strict", "glues", g, "artMeshA", gl.artMeshA[g], 0, n.meshes, "artMeshes");
    const bOk = index("strict", "glues", g, "artMeshB", gl.artMeshB[g], 0, n.meshes, "artMeshes");
    const first = gl.firstInfo[g];
    const count = gl.infoCount[g];
    if (!range("strict", "glues", g, "firstInfo", first, count, n.glueInfo, "glueInfo")) continue;
    if (count % 2 !== 0) {
      r.error(
        "strict",
        "glue-pairs",
        "glues",
        `${name2("glues", g)}: odd glue-info count ${count} (2 per vertex pair)`,
        g,
        "infoCount"
      );
      continue;
    }
    for (let e = first; e < first + count; e += 2) {
      if (aOk && d.glueInfo.vertex[e] >= meshes.vertexCount[gl.artMeshA[g]])
        r.error(
          "strict",
          "index-out-of-range",
          "glueInfo",
          `glueInfo[${e}].vertex = ${d.glueInfo.vertex[e]} is not a vertex of art mesh A of ${name2("glues", g)}`,
          e,
          "vertex"
        );
      if (bOk && d.glueInfo.vertex[e + 1] >= meshes.vertexCount[gl.artMeshB[g]])
        r.error(
          "strict",
          "index-out-of-range",
          "glueInfo",
          `glueInfo[${e + 1}].vertex = ${d.glueInfo.vertex[e + 1]} is not a vertex of art mesh B of ${name2("glues", g)}`,
          e + 1,
          "vertex"
        );
    }
  }
  const partOffscreenKeyform = d.partKeyforms.offscreenKeyform ?? new Int32Array(n.partKeyforms).fill(-1);
  if (v >= 6 && d.offscreens && d.offscreenKeyforms) {
    const o = d.offscreens;
    for (let i = 0; i < n.offscreens; i++) {
      if (index("strict", "offscreens", i, "part", o.part[i], 0, n.parts, "parts") && partOffscreen[o.part[i]] !== i)
        r.error(
          "strict",
          "offscreen-link",
          "offscreens",
          `offscreens[${i}]: its part ${o.part[i]} does not point back to it`,
          i,
          "part"
        );
      maskEntries("offscreens", i, o.firstMask[i], o.maskCount[i]);
    }
    for (let p = 0; p < n.parts; p++) {
      const off = partOffscreen[p];
      if (isIndex(off, 0, n.offscreens) && o.part[off] !== p)
        r.error(
          "strict",
          "offscreen-link",
          "parts",
          `${name2("parts", p)}.offscreen = ${off}, but that offscreen names part ${o.part[off]}`,
          p,
          "offscreen"
        );
    }
    for (let k = 0; k < n.partKeyforms; k++)
      index(
        "official",
        "partKeyforms",
        k,
        "offscreenKeyform",
        partOffscreenKeyform[k],
        -1,
        n.offscreenKeyforms,
        "offscreenKeyforms"
      );
    const okColors = Int32Array.from(d.offscreenKeyforms.multiplyColor);
    const okScreen = Int32Array.from(d.offscreenKeyforms.screenColor);
    for (let p = 0; p < n.parts; p++) {
      if (partOffscreen[p] < 0) continue;
      const first = d.parts.firstKeyform[p];
      const count = d.parts.keyformCount[p];
      if (!(first >= 0 && first + count <= n.partKeyforms)) continue;
      const base = partOffscreenKeyform[first];
      for (let j = 0; j < count; j++) {
        const ok = partOffscreenKeyform[first + j];
        if (isIndex(ok, 0, n.offscreenKeyforms) && isIndex(base, 0, n.offscreenKeyforms)) {
          okColors[ok] = d.offscreenKeyforms.multiplyColor[base] + j;
          okScreen[ok] = d.offscreenKeyforms.multiplyColor[base] + j;
        }
      }
    }
    for (let k = 0; k < n.offscreenKeyforms; k++) {
      index(
        "strict",
        "offscreenKeyforms",
        k,
        "multiplyColor",
        okColors[k],
        0,
        n.multiplyColors,
        "multiplyColors"
      );
      index(
        "strict",
        "offscreenKeyforms",
        k,
        "screenColor",
        okScreen[k],
        0,
        n.screenColors,
        "screenColors"
      );
    }
  }
  const blendShapeTargets = (t, objects) => {
    const out = new Uint8Array(objects);
    if (t) {
      for (let i = 0; i < t.object.length; i++)
        if (t.bindingCount[i] > 0 && isIndex(t.object[i], 0, objects)) out[t.object[i]] = 1;
    }
    return out;
  };
  const meshTarget = blendShapeTargets(d.artMeshBlendShapeTargets, n.meshes);
  const partTarget = blendShapeTargets(d.partBlendShapeTargets, n.parts);
  const groups = d.drawOrderGroups;
  const objs = d.drawOrderGroupObjects;
  for (let i = 0; i < n.groupObjects; i++) {
    const kind2 = objs.kind[i];
    if (kind2 !== 0 && kind2 !== 1)
      r.error(
        "official",
        "kind",
        "drawOrderGroupObjects",
        `drawOrderGroupObjects[${i}].kind = ${kind2} (0 = art mesh, 1 = part)`,
        i,
        "kind"
      );
    else
      index(
        "official",
        "drawOrderGroupObjects",
        i,
        "index",
        objs.index[i],
        0,
        kind2 === 0 ? n.meshes : n.parts,
        kind2 === 0 ? "artMeshes" : "parts"
      );
    index(
      "official",
      "drawOrderGroupObjects",
      i,
      "nestedGroup",
      objs.nestedGroup[i],
      -1,
      n.groups,
      "drawOrderGroups"
    );
  }
  if (n.groups === 0 && n.meshes > 0)
    r.error(
      "strict",
      "group-structure",
      "drawOrderGroups",
      "there are art meshes but no draw-order groups"
    );
  const groupOk = new Uint8Array(n.groups);
  for (let g = 0; g < n.groups; g++) {
    const first = groups.firstObject[g];
    const count = groups.objectCount[g];
    if (!range(
      "strict",
      "drawOrderGroups",
      g,
      "firstObject",
      first,
      count,
      n.groupObjects,
      "drawOrderGroupObjects"
    ))
      continue;
    let ok = true;
    for (let i = first; i < first + count; i++) {
      const kind2 = objs.kind[i];
      if (kind2 === 0) ok &&= isIndex(objs.index[i], 0, n.meshes);
      else if (kind2 === 1) {
        ok &&= isIndex(objs.index[i], 0, n.parts);
        if (!index(
          "strict",
          "drawOrderGroupObjects",
          i,
          "nestedGroup",
          objs.nestedGroup[i],
          0,
          n.groups,
          "drawOrderGroups"
        ))
          ok = false;
      } else ok = false;
    }
    groupOk[g] = ok ? 1 : 0;
  }
  if (n.groups > 0 && groupOk.every((x) => x === 1)) {
    const meshSeen = new Uint8Array(n.meshes);
    const offscreenSeen = new Uint8Array(n.offscreens);
    const state = new Uint8Array(n.groups);
    const totals = new Float64Array(n.groups).fill(-1);
    let broken = false;
    const visit = (g) => {
      if (state[g] !== 0) {
        r.error(
          "strict",
          "group-structure",
          "drawOrderGroups",
          `drawOrderGroups[${g}] is reached twice or forms a cycle`,
          g
        );
        broken = true;
        return 0;
      }
      state[g] = 1;
      let total = 0;
      for (let i = groups.firstObject[g]; i < groups.firstObject[g] + groups.objectCount[g]; i++) {
        const idx = objs.index[i];
        if (objs.kind[i] === 0) {
          if (meshSeen[idx])
            r.error(
              "strict",
              "group-structure",
              "artMeshes",
              `${name2("artMeshes", idx)} appears in more than one draw-order position`,
              idx
            );
          meshSeen[idx] = 1;
          total += 1;
        } else {
          const off = partOffscreen[idx];
          if (isIndex(off, 0, n.offscreens)) {
            if (offscreenSeen[off])
              r.error(
                "strict",
                "group-structure",
                "offscreens",
                `offscreens[${off}] is reached twice`,
                off
              );
            offscreenSeen[off] = 1;
            total += 1;
          }
          if (broken) return total;
          total += visit(objs.nestedGroup[i]);
        }
      }
      state[g] = 2;
      totals[g] = total;
      return total;
    };
    visit(0);
    if (!broken) {
      for (let g = 0; g < n.groups; g++)
        if (state[g] === 2 && groups.entryCount[g] !== totals[g])
          r.error(
            "strict",
            "group-total",
            "drawOrderGroups",
            `drawOrderGroups[${g}].entryCount = ${groups.entryCount[g]}, but the group holds ${totals[g]} render-order entries (C6)`,
            g,
            "entryCount"
          );
      for (let m = 0; m < n.meshes; m++)
        if (!meshSeen[m])
          r.error(
            "strict",
            "group-structure",
            "artMeshes",
            `${name2("artMeshes", m)} is in no draw-order group`,
            m
          );
      for (let o = 0; o < n.offscreens; o++)
        if (!offscreenSeen[o])
          r.error(
            "strict",
            "group-structure",
            "offscreens",
            `offscreens[${o}] is in no draw-order group`,
            o
          );
      for (let g = 0; g < n.groups; g++) {
        if (state[g] !== 2) continue;
        for (let i = groups.firstObject[g]; i < groups.firstObject[g] + groups.objectCount[g]; i++) {
          const mesh = objs.kind[i] === 0;
          const idx = objs.index[i];
          const kind2 = mesh ? "artMeshes" : "parts";
          const first = (mesh ? meshes.firstKeyform : d.parts.firstKeyform)[idx];
          const count = (mesh ? meshes.keyformCount : d.parts.keyformCount)[idx];
          const orders = mesh ? d.artMeshKeyforms.drawOrder : d.partKeyforms.drawOrder;
          if (!(first >= 0 && first + count <= orders.length)) continue;
          const target2 = (mesh ? meshTarget : partTarget)[idx] === 1;
          const outside = [];
          for (let k = first; k < first + count; k++) {
            const o = orders[k];
            const order = keyformDrawOrder(o, target2, v);
            if (!(order >= groups.minDrawOrder[g] && order <= groups.maxDrawOrder[g]))
              outside.push(o);
          }
          if (outside.length)
            r.warn(
              "draw-order-range",
              kind2,
              `${name2(kind2, idx)}: keyform draw order${outside.length > 1 ? "s" : ""} ${outside.join(", ")} outside the range [${groups.minDrawOrder[g]}, ${groups.maxDrawOrder[g]}] of drawOrderGroups[${g}] (drawn by the evaluated value)`,
              idx
            );
        }
      }
    }
  }
  if (v >= 4) {
    const bsp = d.blendShapeParameterBindings;
    const nBs = bsp.firstKey.length;
    const bsOwner = new Int32Array(nBs).fill(-1);
    for (let p = 0; p < n.parameters; p++) {
      const first = d.parameters.firstBlendShapeBinding[p];
      const count = d.parameters.blendShapeBindingCount[p];
      if (!range(
        "strict",
        "parameters",
        p,
        "firstBlendShapeBinding",
        first,
        count,
        nBs,
        "blendShapeParameterBindings"
      ))
        continue;
      for (let b = first; b < first + count; b++) {
        if (bsOwner[b] !== -1)
          r.error(
            "strict",
            "binding-ownership",
            "blendShapeParameterBindings",
            `blendShapeParameterBindings[${b}] is owned by parameters ${bsOwner[b]} and ${p}`,
            b
          );
        else bsOwner[b] = p;
      }
    }
    const bsKeyCount = new Int32Array(nBs).fill(-1);
    for (let b = 0; b < nBs; b++) {
      if (bsOwner[b] === -1)
        r.error(
          "strict",
          "binding-ownership",
          "blendShapeParameterBindings",
          `blendShapeParameterBindings[${b}] is owned by no parameter`,
          b
        );
      const count = bsp.keyCount[b];
      if (count === 0) {
        r.error(
          "strict",
          "no-keys",
          "blendShapeParameterBindings",
          `blendShapeParameterBindings[${b}]: has no keys`,
          b,
          "keyCount"
        );
        continue;
      }
      if (!keysOk("blendShapeParameterBindings", b, "firstKey", bsp.firstKey[b], count)) continue;
      bsKeyCount[b] = count;
      index(
        "strict",
        "blendShapeParameterBindings",
        b,
        "baseKey",
        bsp.baseKey[b],
        0,
        count,
        "its keys"
      );
    }
    const con = d.blendShapeConstraints;
    const nCon = con.parameter.length;
    const values = d.blendShapeConstraintValues;
    for (let c = 0; c < nCon; c++) {
      index(
        "strict",
        "blendShapeConstraints",
        c,
        "parameter",
        con.parameter[c],
        0,
        n.parameters,
        "parameters"
      );
      const first = con.firstValue[c];
      const count = con.valueCount[c];
      if (!range(
        "strict",
        "blendShapeConstraints",
        c,
        "firstValue",
        first,
        count,
        values.key.length,
        "blendShapeConstraintValues"
      ))
        continue;
      if (count < 1) {
        r.error(
          "strict",
          "no-keys",
          "blendShapeConstraints",
          `blendShapeConstraints[${c}]: no values`,
          c,
          "valueCount"
        );
        continue;
      }
      for (let k = first + 1; k < first + count; k++)
        if (!(values.key[k] > values.key[k - 1])) {
          r.error(
            "strict",
            "keys-unsorted",
            "blendShapeConstraints",
            `blendShapeConstraints[${c}]: keys not ascending`,
            c,
            "firstValue"
          );
          break;
        }
    }
    const entries = d.blendShapeConstraintEntries;
    for (let e = 0; e < entries.length; e++)
      index(
        "strict",
        "blendShapeConstraintEntries",
        e,
        void 0,
        entries[e],
        0,
        nCon,
        "blendShapeConstraints"
      );
    const kb = d.blendShapeKeyformBindings;
    const nKb = kb.parameterBinding.length;
    const bsKeyformOwner = {
      warp: new Int32Array(n.warpKeyforms).fill(-1),
      rotation: new Int32Array(n.rotationKeyforms).fill(-1),
      mesh: new Int32Array(n.meshKeyforms).fill(-1)
    };
    const targets = (kind2, objectCount, objectKind, keyformTotal, after) => {
      const t = d[kind2];
      if (!t) return;
      for (let i = 0; i < t.object.length; i++) {
        const objectOk = index(
          "strict",
          kind2,
          i,
          "object",
          t.object[i],
          0,
          objectCount,
          objectKind
        );
        const first = t.firstBinding[i];
        const count = t.bindingCount[i];
        if (!range("strict", kind2, i, "firstBinding", first, count, nKb, "blendShapeKeyformBindings"))
          continue;
        for (let b = first; b < first + count; b++) {
          const pb = kb.parameterBinding[b];
          const pbOk = index(
            "strict",
            "blendShapeKeyformBindings",
            b,
            "parameterBinding",
            pb,
            0,
            nBs,
            "blendShapeParameterBindings"
          );
          const kFirst = kb.firstKeyform[b];
          const kCount = kb.keyformCount[b];
          const kOk = range(
            "strict",
            "blendShapeKeyformBindings",
            b,
            "firstKeyform",
            kFirst,
            kCount,
            keyformTotal,
            `the ${objectKind} keyforms`
          );
          if (pbOk && bsKeyCount[pb] >= 0 && kCount !== bsKeyCount[pb])
            r.error(
              "strict",
              "keyform-count",
              "blendShapeKeyformBindings",
              `blendShapeKeyformBindings[${b}]: ${kCount} keyforms for ${bsKeyCount[pb]} keys`,
              b,
              "keyformCount"
            );
          range(
            "strict",
            "blendShapeKeyformBindings",
            b,
            "firstConstraintEntry",
            kb.firstConstraintEntry[b],
            kb.constraintEntryCount[b],
            entries.length,
            "blendShapeConstraintEntries"
          );
          if (objectOk && kOk) after(t.object[i], kFirst, kCount, b);
        }
      }
    };
    targets(
      "warpBlendShapeTargets",
      n.warps,
      "warpDeformers",
      n.warpKeyforms,
      (w, first, count) => {
        for (let k = first; k < first + count; k++) {
          bsKeyformOwner.warp[k] = w;
          positionRuns.push({
            kind: "warpDeformers",
            i: w,
            keyform: "warpKeyforms",
            k,
            floats: 2 * d.warpDeformers.pointCount[w]
          });
        }
      }
    );
    targets(
      "artMeshBlendShapeTargets",
      n.meshes,
      "artMeshes",
      n.meshKeyforms,
      (m, first, count) => {
        for (let k = first; k < first + count; k++) {
          bsKeyformOwner.mesh[k] = m;
          if (meshes.vertexCount[m] >= 0)
            positionRuns.push({
              kind: "artMeshes",
              i: m,
              keyform: "artMeshKeyforms",
              k,
              floats: 2 * meshes.vertexCount[m]
            });
        }
      }
    );
    if (v >= 5) {
      targets("partBlendShapeTargets", n.parts, "parts", n.partKeyforms, () => {
      });
      targets(
        "rotationBlendShapeTargets",
        n.rotations,
        "rotationDeformers",
        n.rotationKeyforms,
        (rot, first, count) => {
          for (let k = first; k < first + count; k++) bsKeyformOwner.rotation[k] = rot;
        }
      );
      targets("glueBlendShapeTargets", n.glues, "glues", n.glueKeyforms, () => {
      });
    }
    if (v >= 6)
      targets(
        "offscreenBlendShapeTargets",
        n.offscreens,
        "offscreens",
        n.offscreenKeyforms,
        () => {
        }
      );
  }
  const officialRuns = (keyformKind, objectKind, objects, length2) => {
    const starts = d[keyformKind].firstPosition;
    for (let i = 0; i < objects && i < starts.length; i++) {
      const end = starts[i] + length2(i);
      if (end >= 0 && end <= n.positions) continue;
      r.error(
        "official",
        "position-run",
        keyformKind,
        `${keyformKind}[${i}].firstPosition = ${starts[i]}: the official level tests keyform ${i} with the run length ${length2(i)} of ${name2(objectKind, i)}, and ${starts[i]} + ${length2(i)} = ${end} is outside [0, ${n.positions}]`,
        i,
        "firstPosition"
      );
    }
  };
  officialRuns("artMeshKeyforms", "artMeshes", n.meshes, (i) => 2 * meshes.vertexCount[i]);
  officialRuns("warpKeyforms", "warpDeformers", n.warps, (i) => 2 * d.warpDeformers.pointCount[i]);
  for (const run of positionRuns) {
    if (run.floats <= 0) continue;
    const first = (run.keyform === "warpKeyforms" ? d.warpKeyforms.firstPosition : d.artMeshKeyforms.firstPosition)[run.k];
    if (first === void 0) continue;
    if (!(first >= 0 && first + run.floats <= n.positions))
      r.error(
        "strict",
        "range-out-of-bounds",
        run.keyform,
        `${run.keyform}[${run.k}].firstPosition: [${first}, ${first + run.floats}) (of ${name2(run.kind, run.i)}) is out of bounds of keyformPositions (0\u2026${n.positions})`,
        run.k,
        "firstPosition"
      );
  }
  let nonFinite = 0;
  let firstNonFinite = -1;
  for (let i = 0; i < n.positions; i++)
    if (!Number.isFinite(d.keyformPositions[i])) {
      if (firstNonFinite < 0) firstNonFinite = i;
      nonFinite++;
    }
  if (nonFinite)
    r.warn(
      "position-value",
      "keyformPositions",
      `keyformPositions holds ${nonFinite} non-finite value${nonFinite > 1 ? "s" : ""}, the first at ${firstNonFinite}`,
      firstNonFinite
    );
  for (const [kind2, values] of [
    ["warpKeyforms", d.warpKeyforms.opacity],
    ["rotationKeyforms", d.rotationKeyforms.opacity],
    ["artMeshKeyforms", d.artMeshKeyforms.opacity],
    ["offscreenKeyforms", d.offscreenKeyforms?.opacity]
  ]) {
    if (!values) continue;
    for (let k = 0; k < values.length; k++)
      if (!Number.isFinite(values[k]))
        r.error(
          "strict",
          "opacity-value",
          kind2,
          `${kind2}[${k}].opacity = ${values[k]} is not finite (the official check accepts it)`,
          k,
          "opacity"
        );
  }
  for (const kind2 of ["parts", "deformers", "artMeshes", "parameters", "glues"]) {
    const seen = /* @__PURE__ */ new Map();
    d[kind2].ids.forEach((id, i) => {
      const before = seen.get(id);
      if (before !== void 0)
        r.warn(
          "duplicate-id",
          kind2,
          `${kind2}[${i}] has the ID "${id}" of ${kind2}[${before}] (an ID lookup finds the first)`,
          i,
          "ids"
        );
      else seen.set(id, i);
    });
  }
}

// src/core/moc/data.ts
var MOC_DATA_LAYOUT = {
  parts: {
    count: Count.Parts,
    fields: {
      ids: "part.id",
      band: "part.band",
      firstKeyform: "part.firstKeyform",
      keyformCount: "part.keyformCount",
      initiallyVisible: "part.initiallyVisible",
      enabled: "part.enabled",
      parent: "part.parent",
      offscreen: "part.offscreen"
    }
  },
  deformers: {
    count: Count.Deformers,
    fields: {
      ids: "deformer.id",
      band: "deformer.band",
      visible: "deformer.visible",
      enabled: "deformer.enabled",
      part: "deformer.part",
      parent: "deformer.parent",
      kind: "deformer.kind",
      kindIndex: "deformer.kindIndex"
    }
  },
  warpDeformers: {
    count: Count.Warps,
    fields: {
      band: "warp.band",
      firstKeyform: "warp.firstKeyform",
      keyformCount: "warp.keyformCount",
      pointCount: "warp.pointCount",
      rows: "warp.rows",
      columns: "warp.columns",
      bilinear: "warp.bilinear",
      firstColor: "warp.firstColor"
    }
  },
  rotationDeformers: {
    count: Count.Rotations,
    fields: {
      band: "rotation.band",
      firstKeyform: "rotation.firstKeyform",
      keyformCount: "rotation.keyformCount",
      baseAngle: "rotation.baseAngle",
      firstColor: "rotation.firstColor"
    }
  },
  artMeshes: {
    count: Count.ArtMeshes,
    fields: {
      ids: "mesh.id",
      band: "mesh.band",
      firstKeyform: "mesh.firstKeyform",
      keyformCount: "mesh.keyformCount",
      visible: "mesh.visible",
      enabled: "mesh.enabled",
      part: "mesh.part",
      deformer: "mesh.deformer",
      texture: "mesh.texture",
      flags: "mesh.flags",
      vertexCount: "mesh.vertexCount",
      firstUv: "mesh.firstUv",
      firstTriangleIndex: "mesh.firstTriangleIndex",
      triangleIndexCount: "mesh.triangleIndexCount",
      firstMask: "mesh.firstMask",
      maskCount: "mesh.maskCount",
      firstColor: "mesh.firstColor",
      blendMode: "mesh.blendMode"
    }
  },
  parameters: {
    count: Count.Parameters,
    fields: {
      ids: "parameter.id",
      max: "parameter.max",
      min: "parameter.min",
      defaultValue: "parameter.default",
      repeat: "parameter.repeat",
      decimals: "parameter.decimals",
      firstBinding: "parameter.firstBinding",
      bindingCount: "parameter.bindingCount",
      firstKey: "parameter.firstKey",
      keyCount: "parameter.keyCount",
      type: "parameter.type",
      firstBlendShapeBinding: "parameter.firstBlendShapeBinding",
      blendShapeBindingCount: "parameter.blendShapeBindingCount"
    }
  },
  partKeyforms: {
    count: Count.PartKeyforms,
    fields: {
      drawOrder: "partKeyform.drawOrder",
      offscreenKeyform: "partKeyform.offscreenKeyform"
    }
  },
  warpKeyforms: {
    count: Count.WarpKeyforms,
    fields: {
      opacity: "warpKeyform.opacity",
      firstPosition: "warpKeyform.firstPosition",
      multiplyColor: "warpKeyform.multiplyColor",
      screenColor: "warpKeyform.screenColor"
    }
  },
  rotationKeyforms: {
    count: Count.RotationKeyforms,
    fields: {
      opacity: "rotationKeyform.opacity",
      angle: "rotationKeyform.angle",
      originX: "rotationKeyform.originX",
      originY: "rotationKeyform.originY",
      scale: "rotationKeyform.scale",
      mirrorX: "rotationKeyform.mirrorX",
      mirrorY: "rotationKeyform.mirrorY",
      multiplyColor: "rotationKeyform.multiplyColor",
      screenColor: "rotationKeyform.screenColor"
    }
  },
  artMeshKeyforms: {
    count: Count.ArtMeshKeyforms,
    fields: {
      opacity: "meshKeyform.opacity",
      drawOrder: "meshKeyform.drawOrder",
      firstPosition: "meshKeyform.firstPosition",
      multiplyColor: "meshKeyform.multiplyColor",
      screenColor: "meshKeyform.screenColor"
    }
  },
  keyformPositions: { count: Count.PositionFloats, pool: "positions" },
  bindingIndices: { count: Count.BindingIndexEntries, pool: "bindingIndex" },
  bands: {
    count: Count.Bands,
    fields: { firstEntry: "band.firstEntry", entryCount: "band.entryCount" }
  },
  parameterBindings: {
    count: Count.ParameterBindings,
    fields: { firstKey: "binding.firstKey", keyCount: "binding.keyCount" }
  },
  keys: { count: Count.KeyValues, pool: "keys" },
  uvs: { count: Count.UvFloats, pool: "uvs" },
  triangleIndices: { count: Count.TriangleIndexEntries, pool: "triangleIndices" },
  maskEntries: { count: Count.MaskEntries, pool: "maskEntries" },
  drawOrderGroups: {
    count: Count.DrawOrderGroups,
    fields: {
      firstObject: "group.firstObject",
      objectCount: "group.objectCount",
      entryCount: "group.entryCount",
      maxDrawOrder: "group.maxDrawOrder",
      minDrawOrder: "group.minDrawOrder"
    }
  },
  drawOrderGroupObjects: {
    count: Count.DrawOrderGroupObjects,
    fields: {
      kind: "groupObject.kind",
      index: "groupObject.index",
      nestedGroup: "groupObject.nestedGroup"
    }
  },
  glues: {
    count: Count.Glues,
    fields: {
      ids: "glue.id",
      band: "glue.band",
      firstKeyform: "glue.firstKeyform",
      keyformCount: "glue.keyformCount",
      artMeshA: "glue.meshA",
      artMeshB: "glue.meshB",
      firstInfo: "glue.firstInfo",
      infoCount: "glue.infoCount"
    }
  },
  glueInfo: {
    count: Count.GlueInfoEntries,
    fields: { weight: "glueInfo.weight", vertex: "glueInfo.vertex" }
  },
  glueKeyforms: { count: Count.GlueKeyforms, fields: { intensity: "glueKeyform.intensity" } },
  multiplyColors: {
    count: Count.MultiplyColors,
    fields: { r: "multiplyColor.r", g: "multiplyColor.g", b: "multiplyColor.b" }
  },
  screenColors: {
    count: Count.ScreenColors,
    fields: { r: "screenColor.r", g: "screenColor.g", b: "screenColor.b" }
  },
  blendShapeParameterBindings: {
    count: Count.BlendShapeParameterBindings,
    fields: {
      firstKey: "bsBinding.firstKey",
      keyCount: "bsBinding.keyCount",
      baseKey: "bsBinding.baseKey"
    }
  },
  blendShapeKeyformBindings: {
    count: Count.BlendShapeKeyformBindings,
    fields: {
      parameterBinding: "bsKeyformBinding.binding",
      firstKeyform: "bsKeyformBinding.firstKeyform",
      keyformCount: "bsKeyformBinding.keyformCount",
      firstConstraintEntry: "bsKeyformBinding.firstConstraintEntry",
      constraintEntryCount: "bsKeyformBinding.constraintEntryCount"
    }
  },
  warpBlendShapeTargets: {
    count: Count.WarpBlendShapeTargets,
    fields: {
      object: "warpTarget.warp",
      firstBinding: "warpTarget.firstBinding",
      bindingCount: "warpTarget.bindingCount"
    }
  },
  artMeshBlendShapeTargets: {
    count: Count.ArtMeshBlendShapeTargets,
    fields: {
      object: "meshTarget.mesh",
      firstBinding: "meshTarget.firstBinding",
      bindingCount: "meshTarget.bindingCount"
    }
  },
  blendShapeConstraintEntries: {
    count: Count.BlendShapeConstraintIndexEntries,
    pool: "constraintIndex"
  },
  blendShapeConstraints: {
    count: Count.BlendShapeConstraints,
    fields: {
      parameter: "constraint.parameter",
      firstValue: "constraint.firstValue",
      valueCount: "constraint.valueCount"
    }
  },
  blendShapeConstraintValues: {
    count: Count.BlendShapeConstraintValues,
    fields: { key: "constraintValue.key", weight: "constraintValue.weight" }
  },
  partBlendShapeTargets: {
    count: Count.PartBlendShapeTargets,
    fields: {
      object: "partTarget.part",
      firstBinding: "partTarget.firstBinding",
      bindingCount: "partTarget.bindingCount"
    }
  },
  rotationBlendShapeTargets: {
    count: Count.RotationBlendShapeTargets,
    fields: {
      object: "rotationTarget.rotation",
      firstBinding: "rotationTarget.firstBinding",
      bindingCount: "rotationTarget.bindingCount"
    }
  },
  glueBlendShapeTargets: {
    count: Count.GlueBlendShapeTargets,
    fields: {
      object: "glueTarget.glue",
      firstBinding: "glueTarget.firstBinding",
      bindingCount: "glueTarget.bindingCount"
    }
  },
  offscreens: {
    count: Count.Offscreens,
    fields: {
      part: "offscreen.part",
      flags: "offscreen.flags",
      blendMode: "offscreen.blendMode",
      firstMask: "offscreen.firstMask",
      maskCount: "offscreen.maskCount"
    }
  },
  offscreenKeyforms: {
    count: Count.OffscreenKeyforms,
    fields: {
      opacity: "offscreenKeyform.opacity",
      multiplyColor: "offscreenKeyform.multiplyColor",
      screenColor: "offscreenKeyform.screenColor"
    }
  },
  offscreenBlendShapeTargets: {
    count: Count.OffscreenBlendShapeTargets,
    fields: {
      object: "offscreenTarget.offscreen",
      firstBinding: "offscreenTarget.firstBinding",
      bindingCount: "offscreenTarget.bindingCount"
    }
  }
};
var MOC_DATA_GROUPS = Object.keys(MOC_DATA_LAYOUT).sort(
  (a, b) => MOC_DATA_LAYOUT[a].count - MOC_DATA_LAYOUT[b].count
);

// src/core/moc/io.ts
var MocWriteError = class extends Error {
  constructor(diagnostics) {
    super(
      `cannot write the .moc3 file: ${diagnostics[0]?.message ?? "invalid data"}` + (diagnostics.length > 1 ? ` (and ${diagnostics.length - 1} more)` : "")
    );
    this.diagnostics = diagnostics;
    this.name = "MocWriteError";
  }
};
var WRITABLE_VERSIONS = [1, 2, 3, 4, 5, 6];
var fieldSpec = new Map(FIELDS.map((f) => [f.key, f]));
var TYPED = {
  i32: "Int32Array",
  f32: "Float32Array",
  u16: "Uint16Array",
  u8: "Uint8Array"
};
var tag = (v) => Object.prototype.toString.call(v).slice(8, -1);
var hostLittleEndian = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;
function groupSince(group) {
  const layout = MOC_DATA_LAYOUT[group];
  if ("pool" in layout) return fieldSpec.get(layout.pool).since;
  return Math.min(...Object.values(layout.fields).map((k) => fieldSpec.get(k).since));
}
function copyValue(value, type) {
  if (value === null) return null;
  if (Array.isArray(value)) return [...value];
  switch (type) {
    case "i32":
      return Int32Array.from(value);
    case "f32":
      return new Float32Array(value);
    case "u16":
      return Uint16Array.from(value);
    case "u8":
      return Uint8Array.from(value);
    default:
      return value;
  }
}
function mocDataFromSections(sections) {
  const v = sections.version;
  const value = (key) => {
    const spec = fieldSpec.get(key);
    return copyValue(sections.fields.get(key) ?? null, spec.type);
  };
  const c = sections.canvas;
  const data = {
    canvas: {
      pixelsPerUnit: c.pixelsPerUnit,
      originX: c.originX,
      originY: c.originY,
      width: c.width,
      height: c.height,
      flags: c.flags
    }
  };
  for (const group of MOC_DATA_GROUPS) {
    if (groupSince(group) > v) continue;
    const layout = MOC_DATA_LAYOUT[group];
    if ("pool" in layout) {
      data[group] = value(layout.pool);
      continue;
    }
    const out = {};
    for (const [name2, key] of Object.entries(layout.fields))
      if (fieldSpec.get(key).since <= v) out[name2] = value(key);
    data[group] = out;
  }
  return data;
}
function readMoc(bytes) {
  let sections;
  try {
    sections = readMocSections(bytes, { lenient: true });
  } catch (e) {
    throw endiannessError(bytes, e) ?? e;
  }
  const diagnostics = sections.issues.map((i) => ({
    code: i.code,
    severity: "error",
    kind: "file",
    message: i.message
  }));
  if (sections.bigEndian)
    diagnostics.push({
      code: "big-endian",
      severity: "warning",
      kind: "file",
      message: "big-endian file: Mochi2D and the official loader read it, but the official consistency check rejects it"
    });
  return {
    data: mocDataFromSections(sections),
    version: sections.version,
    diagnostics
  };
}
function endiannessError(bytes, e) {
  const view = ArrayBuffer.isView(bytes) ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength) : new Uint8Array(bytes);
  if (!(e instanceof MocFormatError) || view.length < 64 || view[5] === 0) return null;
  const copy = view.slice();
  copy[5] = 0;
  try {
    readMocSections(copy, { lenient: true });
  } catch {
    return null;
  }
  return new MocFormatError(
    "the endianness byte (byte 5) is set, but the data is little-endian",
    "endianness"
  );
}
var encoder = (s) => {
  let n = 0;
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    n += cp < 128 ? 1 : cp < 2048 ? 2 : cp < 65536 ? 3 : 4;
  }
  return n;
};
function checkMocDataShape(data, version) {
  const diagnostics = [];
  const error = (code, kind2, message, where = {}) => diagnostics.push({ code, severity: "error", kind: kind2, ...where, message });
  if (!(Number.isInteger(version) && version >= MIN_VERSION && version <= MAX_VERSION)) {
    error("version", "file", `version ${version} is not a .moc3 version (1\u20136)`);
    return { diagnostics };
  }
  if (typeof data !== "object" || data === null) {
    error("value-type", "file", "the data must be an object");
    return { diagnostics };
  }
  const d = data;
  const canvas = d.canvas;
  if (typeof canvas !== "object" || canvas === null)
    error("missing-field", "canvas", "canvas is missing");
  else {
    for (const f of ["pixelsPerUnit", "originX", "originY", "width", "height"]) {
      const x = canvas[f];
      if (typeof x !== "number")
        error("value-type", "canvas", `canvas.${f} must be a number`, { field: f });
      else if (!Object.is(Math.fround(x), x))
        error(
          "not-float32",
          "canvas",
          `canvas.${f} = ${x} is not a float32 value (the file stores float32: use Math.fround)`,
          { field: f }
        );
    }
    const flags = canvas.flags;
    if (!(Number.isInteger(flags) && flags >= 0 && flags <= 255))
      error("value-range", "canvas", `canvas.flags = ${String(flags)} must be an integer 0\u2013255`, {
        field: "flags"
      });
    for (const k of Object.keys(canvas))
      if (!["pixelsPerUnit", "originX", "originY", "width", "height", "flags"].includes(k))
        error("unknown-field", "canvas", `canvas.${k} is not a field of the canvas`, { field: k });
  }
  for (const k of Object.keys(d))
    if (k !== "canvas" && !(k in MOC_DATA_LAYOUT))
      error("unknown-field", "file", `${k} is not a group of the model data`);
  const counts = new Int32Array(countTableLength(version));
  const values = /* @__PURE__ */ new Map();
  const checkArray = (group, name2, key, value) => {
    const spec = fieldSpec.get(key);
    const where = name2 ? { field: name2 } : {};
    const label = name2 ? `${group}.${name2}` : group;
    if (spec.type === "name") {
      if (!Array.isArray(value)) {
        error("value-type", group, `${label} must be an array of strings`, where);
        return null;
      }
      value.forEach((s, i) => {
        if (typeof s !== "string")
          error("value-type", group, `${label}[${i}] must be a string`, { ...where, index: i });
        else if (s.includes("\0"))
          error("name-nul", group, `${label}[${i}] contains a NUL character`, {
            ...where,
            index: i
          });
        else if (encoder(s) > 63)
          error(
            "name-too-long",
            group,
            `${label}[${i}] "${s}" is ${encoder(s)} bytes in UTF-8; IDs are at most 63`,
            { ...where, index: i }
          );
      });
    } else if (spec.type !== "placeholder") {
      const want = TYPED[spec.type];
      if (tag(value) !== want) {
        error("value-type", group, `${label} must be an ${want} (it is ${tag(value)})`, where);
        return null;
      }
    }
    values.set(key, value);
    return value.length;
  };
  for (const group of MOC_DATA_GROUPS) {
    const layout = MOC_DATA_LAYOUT[group];
    const present = d[group];
    const since = groupSince(group);
    if (since > version) {
      if (present !== void 0)
        error(
          "field-not-in-version",
          group,
          `${group} needs version ${since} or later; version ${version} cannot hold it`
        );
      continue;
    }
    if (present === void 0) {
      error("missing-field", group, `${group} is missing (version ${version} has it)`);
      continue;
    }
    if ("pool" in layout) {
      const n = checkArray(group, void 0, layout.pool, present);
      if (n !== null) counts[layout.count] = n;
      continue;
    }
    if (typeof present !== "object" || present === null || ArrayBuffer.isView(present)) {
      error("value-type", group, `${group} must be an object of arrays`);
      continue;
    }
    const obj2 = present;
    for (const k of Object.keys(obj2))
      if (!(k in layout.fields) && obj2[k] !== void 0)
        error("unknown-field", group, `${group}.${k} is not a field of ${group}`, { field: k });
    let length2 = null;
    let lengthFrom = "";
    for (const [name2, key] of Object.entries(layout.fields)) {
      const spec = fieldSpec.get(key);
      const value = obj2[name2];
      if (spec.since > version) {
        if (value !== void 0)
          error(
            "field-not-in-version",
            group,
            `${group}.${name2} needs version ${spec.since} or later; version ${version} cannot hold it`,
            { field: name2 }
          );
        continue;
      }
      if (value === void 0) {
        error("missing-field", group, `${group}.${name2} is missing (version ${version} has it)`, {
          field: name2
        });
        continue;
      }
      const n = checkArray(group, name2, key, value);
      if (n === null) continue;
      if (length2 === null) {
        length2 = n;
        lengthFrom = name2;
      } else if (n !== length2)
        error(
          "length-mismatch",
          group,
          `${group}.${name2} has ${n} elements, but ${group}.${lengthFrom} has ${length2}: the arrays of a group are parallel`,
          { field: name2 }
        );
    }
    if (length2 !== null) counts[layout.count] = length2;
  }
  for (let i = 0; i < counts.length; i++) if (countSince(i) > version) counts[i] = 0;
  return diagnostics.length ? { diagnostics } : { diagnostics, encodable: { counts, values } };
}
function writeMoc(data, options) {
  const version = checkWritableVersion(options?.version);
  const { diagnostics, encodable } = checkMocDataShape(data, version);
  if (!encodable) throw new MocWriteError(diagnostics);
  const report = new Report(false);
  checkStructure(data, version, report);
  if (report.errors) throw new MocWriteError(report.list);
  return encode(version, data.canvas, encodable);
}
function checkWritableVersion(version) {
  if (!WRITABLE_VERSIONS.includes(version))
    throw new MocWriteError([
      {
        code: "version-unsupported",
        severity: "error",
        kind: "file",
        message: `cannot write version ${String(version)}: writeMoc writes versions 1\u20136`
      }
    ]);
  return version;
}
function encode(version, canvas, input) {
  const { counts, values } = input;
  const slots = slotTableLength(version);
  const countEntries = countTableLength(version);
  const fields = [...fieldsForVersion(version)].sort((a, b) => a.slot - b.slot);
  const align = (x) => Math.ceil(x / 64) * 64;
  const offsets = new Uint32Array(slots);
  let end = HEADER_SIZE + slots * 4;
  const place = (size, packed) => {
    const start = packed && size > 0 ? end : align(end);
    if (size > 0) end = start + size;
    return start;
  };
  offsets[COUNT_TABLE_SLOT] = place(countEntries * 4, false);
  offsets[CANVAS_SLOT] = place(CANVAS_BLOCK_SIZE, false);
  const placed = [];
  for (const spec of fields) {
    const count = counts[spec.count];
    const start = place(count * ELEMENT_SIZE[spec.type], spec.type === "name");
    offsets[spec.slot] = start;
    placed.push({ spec, start, count });
  }
  const bytes = new Uint8Array(align(end));
  const dv = new DataView(bytes.buffer);
  bytes.set([77, 79, 67, 51, version, 0], 0);
  for (let i = 0; i < slots; i++) dv.setUint32(HEADER_SIZE + i * 4, offsets[i], true);
  for (let i = 0; i < countEntries; i++)
    dv.setInt32(offsets[COUNT_TABLE_SLOT] + i * 4, counts[i], true);
  const c = offsets[CANVAS_SLOT];
  dv.setFloat32(c, canvas.pixelsPerUnit, true);
  dv.setFloat32(c + 4, canvas.originX, true);
  dv.setFloat32(c + 8, canvas.originY, true);
  dv.setFloat32(c + 12, canvas.width, true);
  dv.setFloat32(c + 16, canvas.height, true);
  bytes[c + 20] = canvas.flags;
  for (const { spec, start, count } of placed) {
    if (count === 0 || spec.type === "placeholder") continue;
    const value = values.get(spec.key);
    if (spec.type === "name") {
      const names = value;
      for (let i = 0; i < count; i++) writeName(bytes, start + i * 64, names[i]);
      continue;
    }
    const arr2 = value;
    const size = ELEMENT_SIZE[spec.type];
    if (hostLittleEndian || size === 1) {
      bytes.set(new Uint8Array(arr2.buffer, arr2.byteOffset, count * size), start);
      continue;
    }
    const src = new Uint8Array(arr2.buffer, arr2.byteOffset, count * size);
    for (let i = 0; i < count * size; i += size)
      for (let b = 0; b < size; b++) bytes[start + i + b] = src[i + size - 1 - b];
  }
  return bytes;
}
function writeName(bytes, at4, s) {
  let o = at4;
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    if (cp < 128) bytes[o++] = cp;
    else if (cp < 2048) {
      bytes[o++] = 192 | cp >> 6;
      bytes[o++] = 128 | cp & 63;
    } else if (cp < 65536) {
      bytes[o++] = 224 | cp >> 12;
      bytes[o++] = 128 | cp >> 6 & 63;
      bytes[o++] = 128 | cp & 63;
    } else {
      bytes[o++] = 240 | cp >> 18;
      bytes[o++] = 128 | cp >> 12 & 63;
      bytes[o++] = 128 | cp >> 6 & 63;
      bytes[o++] = 128 | cp & 63;
    }
  }
}

// src/core/moc/from-data.ts
var f322 = Math.fround;
function sectionsFromData(data, version) {
  const { diagnostics, encodable } = checkMocDataShape(data, version);
  if (!encodable) throw new MocWriteError(diagnostics);
  const fields = /* @__PURE__ */ new Map();
  const copy = (v) => v === void 0 ? null : v.slice();
  for (const f of FIELDS) {
    if (f.since > version) continue;
    if (f.type === "placeholder") fields.set(f.key, null);
    else fields.set(f.key, copy(encodable.values.get(f.key)));
  }
  const c = data.canvas;
  return {
    version,
    bigEndian: false,
    byteLength: 0,
    counts: encodable.counts ?? new Int32Array(countTableLength(version)),
    canvas: {
      pixelsPerUnit: f322(c.pixelsPerUnit),
      originX: f322(c.originX),
      originY: f322(c.originY),
      width: f322(c.width),
      height: f322(c.height),
      flags: c.flags
    },
    fields,
    issues: []
  };
}
function mocModelFromData(data, version, options = {}) {
  const sections = sectionsFromData(data, version);
  const report = new Report(false);
  checkStructure(data, version, report);
  if (report.errors) throw new MocWriteError(report.list);
  return buildModel(sections, options);
}

// src/core/settings/model-settings.ts
var SettingsFormatError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "SettingsFormatError";
  }
};
var LAYOUT_KEYS = [
  "width",
  "height",
  "x",
  "y",
  "center_x",
  "center_y",
  "top",
  "bottom",
  "left",
  "right"
];
var isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
var str = (v) => typeof v === "string" ? v : void 0;
var num = (v) => typeof v === "number" ? v : void 0;
function parseModelSettings(bytes, label = "model settings") {
  let text = decodeUtf8(bytes);
  if (text.charCodeAt(0) === 65279) text = text.slice(1);
  let json;
  try {
    json = JSON.parse(text);
  } catch (e) {
    throw new SettingsFormatError(`${label}: invalid JSON (${e.message})`);
  }
  return settingsFromJson(json, label);
}
function settingsFromJson(json, label = "model settings") {
  if (!isObject(json)) throw new SettingsFormatError(`${label}: not a JSON object`);
  const raw = json;
  const r = raw.FileReferences;
  if (!isObject(r)) throw new SettingsFormatError(`${label}: no FileReferences object`);
  if (typeof r.Moc !== "string" || r.Moc === "")
    throw new SettingsFormatError(`${label}: FileReferences.Moc is missing`);
  const textures = r.Textures;
  if (textures !== void 0 && !(Array.isArray(textures) && textures.every((t) => typeof t === "string"))) {
    throw new SettingsFormatError(`${label}: FileReferences.Textures must be a list of strings`);
  }
  const expressions = [];
  if (Array.isArray(r.Expressions)) {
    for (const e of r.Expressions)
      if (isObject(e) && typeof e.File === "string")
        expressions.push({ name: str(e.Name) ?? e.File, file: e.File });
  }
  const motions = [];
  if (isObject(r.Motions))
    for (const [group, list] of Object.entries(r.Motions)) {
      const entries = [];
      if (Array.isArray(list))
        for (const m of list) {
          if (!isObject(m) || typeof m.File !== "string") continue;
          const entry = { file: m.File };
          const fi = num(m.FadeInTime);
          const fo = num(m.FadeOutTime);
          const sound = str(m.Sound);
          const sync = str(m.MotionSync);
          if (fi !== void 0) entry.fadeInTime = fi;
          if (fo !== void 0) entry.fadeOutTime = fo;
          if (sound) entry.sound = sound;
          if (sync) entry.motionSync = sync;
          entries.push(entry);
        }
      motions.push({ group, entries });
    }
  const groups = [];
  if (Array.isArray(raw.Groups)) {
    for (const g of raw.Groups)
      if (isObject(g))
        groups.push({
          target: str(g.Target) ?? "",
          name: str(g.Name) ?? "",
          ids: Array.isArray(g.Ids) ? g.Ids.filter((x) => typeof x === "string") : []
        });
  }
  const hitAreas = [];
  if (Array.isArray(raw.HitAreas)) {
    for (const h of raw.HitAreas)
      if (isObject(h) && typeof h.Id === "string")
        hitAreas.push({ id: h.Id, name: str(h.Name) ?? "" });
  }
  const layout = {};
  if (isObject(raw.Layout))
    for (const k of LAYOUT_KEYS) {
      const v = num(raw.Layout[k]);
      if (v !== void 0) layout[k] = v;
    }
  const optional = (k) => {
    const v = r[k];
    return typeof v === "string" && v !== "" ? v : void 0;
  };
  const settings = {
    moc: r.Moc,
    textures: textures ?? [],
    expressions,
    motions,
    groups,
    hitAreas,
    layout,
    raw
  };
  const physics = optional("Physics");
  const pose = optional("Pose");
  const userData = optional("UserData");
  const displayInfo = optional("DisplayInfo");
  const motionSync = optional("MotionSync");
  if (motionSync) settings.motionSync = motionSync;
  if (physics) settings.physics = physics;
  if (pose) settings.pose = pose;
  if (userData) settings.userData = userData;
  if (displayInfo) settings.displayInfo = displayInfo;
  return settings;
}
function parameterGroupIds(settings, name2) {
  return settings.groups.find((g) => g.name === name2)?.ids ?? [];
}

// src/anim/values.ts
function wrapValue(x, lo, hi) {
  const L = hi - lo;
  const m = (d) => d - Math.floor(d / L) * L;
  if (x > hi) {
    const d = x - hi;
    return !Number.isFinite(d) || L === 0 ? hi : lo + m(d);
  }
  if (x < lo) {
    const d = lo - x;
    return !Number.isFinite(d) || L === 0 ? lo : hi - m(d);
  }
  return x;
}
var AnimationValues = class {
  ids;
  /** Current parameter values (float32). */
  values;
  /** Saved parameter values (3j steps 1 and 3). */
  saved;
  min;
  max;
  repeat;
  /** Free values (3g.3). */
  free = /* @__PURE__ */ new Map();
  /** Wrap mode (3g.2), off by default. */
  wrap = false;
  partIds;
  partOpacities;
  /** Opacities of part IDs that are not in the model (used only by poses). */
  freePartOpacities = /* @__PURE__ */ new Map();
  /** Model opacity (3g.5). */
  modelOpacity = 1;
  indexById = /* @__PURE__ */ new Map();
  partIndexById = /* @__PURE__ */ new Map();
  constructor(model) {
    const p = model.parameters;
    this.ids = p.ids;
    this.values = Float32Array.from(p.defaults);
    this.saved = Float32Array.from(p.defaults);
    this.min = Float32Array.from(p.min);
    this.max = Float32Array.from(p.max);
    this.repeat = Uint8Array.from(p.repeat);
    p.ids.forEach((id, i) => this.indexById.has(id) || this.indexById.set(id, i));
    this.partIds = model.parts.ids;
    this.partOpacities = Float32Array.from(model.parts.initialOpacity);
    model.parts.ids.forEach((id, i) => this.partIndexById.has(id) || this.partIndexById.set(id, i));
  }
  /** Index of the parameter with this ID, or −1. */
  index(id) {
    return this.indexById.get(id) ?? -1;
  }
  partIndex(id) {
    return this.partIndexById.get(id) ?? -1;
  }
  /** The value of an ID: its parameter value, or its free value (0 if never written). */
  get(id) {
    const i = this.indexById.get(id);
    return i === void 0 ? this.free.get(id) ?? 0 : this.values[i];
  }
  /** Limits (or, in wrap mode for repeating parameters, wraps) x to parameter i's range. */
  limit(i, x) {
    const lo = this.min[i];
    const hi = this.max[i];
    if (this.wrap && this.repeat[i]) return wrapValue(x, lo, hi);
    return Math.min(Math.max(x, lo), hi);
  }
  /** 3g.1: set parameter i to x with weight w. */
  setAt(i, x, w = 1) {
    const lim = this.limit(i, x);
    this.values[i] = w === 1 ? lim : this.values[i] * (1 - w) + lim * w;
  }
  /** Sets an ID: a parameter by 3g.1, otherwise its free value (no limit, double). */
  set(id, x, w = 1) {
    const i = this.indexById.get(id);
    if (i !== void 0) {
      this.setAt(i, x, w);
      return;
    }
    const c = this.free.get(id) ?? 0;
    this.free.set(id, w === 1 ? x : c * (1 - w) + x * w);
  }
  /** Adds x with weight w: sets v + x·w. */
  add(id, x, w = 1) {
    this.set(id, this.get(id) + x * w);
  }
  addAt(i, x, w = 1) {
    this.setAt(i, this.values[i] + x * w);
  }
  /** Multiplies by x with weight w: sets v·(1 + (x − 1)·w). */
  multiply(id, x, w = 1) {
    this.set(id, this.get(id) * (1 + (x - 1) * w));
  }
  /** 3j step 1: every model parameter takes its saved value. */
  restore() {
    this.values.set(this.saved);
  }
  /** 3j step 3: the saved values become the current ones. */
  save() {
    this.saved.set(this.values);
  }
  /** The opacity of a part, or of a free part entry (1 if never written). */
  partOpacity(id) {
    const i = this.partIndexById.get(id);
    return i === void 0 ? this.freePartOpacities.get(id) ?? 1 : this.partOpacities[i];
  }
  setPartOpacity(id, v) {
    const i = this.partIndexById.get(id);
    if (i === void 0) this.freePartOpacities.set(id, Math.fround(v));
    else this.partOpacities[i] = v;
  }
};

// src/anim/json.ts
var AnimationFormatError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "AnimationFormatError";
  }
};
function parseJson(input, label) {
  let text = typeof input === "string" ? input : decodeUtf8(input);
  if (text.charCodeAt(0) === 65279) text = text.slice(1);
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new AnimationFormatError(`${label}: invalid JSON (${e.message})`);
  }
}
var isObject2 = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
var obj = (v) => isObject2(v) ? v : {};
var arr = (v) => Array.isArray(v) ? v : [];
var num2 = (v, fallback) => typeof v === "number" ? v : fallback;
var optNum = (v) => typeof v === "number" ? v : void 0;
var str2 = (v, fallback = "") => typeof v === "string" ? v : fallback;
var bool = (v, fallback = false) => typeof v === "boolean" ? v : fallback;

// src/anim/motion.ts
var LINEAR = 0;
var BEZIER = 1;
var STEPPED = 2;
var INVERSE_STEPPED = 3;
var RANK = { Model: 0, Parameter: 1, PartOpacity: 2 };
function parseMotion(input, label = "motion") {
  const json = typeof input === "string" || input instanceof Uint8Array ? parseJson(input, label) : input;
  if (!isObject2(json)) throw new AnimationFormatError(`${label}: not a JSON object`);
  const meta = obj(json.Meta);
  const fade = (v) => {
    const x = optNum(v);
    return x === void 0 || x < 0 ? 1 : x;
  };
  const rawCurves = arr(json.Curves);
  const writtenCurves = rawCurves.map((c) => {
    const cc = obj(c);
    return {
      ..."FadeInTime" in cc ? { fadeIn: cc.FadeInTime } : {},
      ..."FadeOutTime" in cc ? { fadeOut: cc.FadeOutTime } : {}
    };
  });
  let segments = 0;
  let pointCount = 0;
  const parsed = [];
  rawCurves.forEach((c, k) => {
    const cc = obj(c);
    const s = arr(cc.Segments);
    const values = [];
    const kinds = [];
    const starts = [];
    for (const v of s) {
      if (typeof v !== "number")
        throw new AnimationFormatError(`${label}: curve ${k}: non-numeric segment data`);
    }
    const n = s;
    if (n.length < 2) throw new AnimationFormatError(`${label}: curve ${k}: no first point`);
    values.push(n[0], n[1]);
    let i = 2;
    while (i < n.length) {
      const code = n[i];
      const first = values.length / 2 - 1;
      const need = code === BEZIER ? 6 : 2;
      if (code !== LINEAR && code !== BEZIER && code !== STEPPED && code !== INVERSE_STEPPED)
        throw new AnimationFormatError(`${label}: curve ${k}: unknown segment code ${code}`);
      if (i + need > n.length - 1)
        throw new AnimationFormatError(`${label}: curve ${k}: truncated segment`);
      for (let j = 1; j <= need; j++) values.push(n[i + j]);
      kinds.push(code);
      starts.push(first);
      i += need + 1;
    }
    segments += kinds.length;
    pointCount += values.length / 2;
    const fadeIn = optNum(cc.FadeInTime);
    const fadeOut = optNum(cc.FadeOutTime);
    parsed.push({
      target: str2(cc.Target),
      id: str2(cc.Id),
      fadeIn,
      fadeOut,
      points: Float64Array.from(values),
      kinds: Uint8Array.from(kinds),
      starts: Uint32Array.from(starts)
    });
  });
  const check2 = (key, actual) => {
    const declared = num2(meta[key], 0);
    if (declared !== actual)
      throw new AnimationFormatError(
        `${label}: Meta.${key} is ${declared}, but the file has ${actual}`
      );
  };
  check2("CurveCount", rawCurves.length);
  check2("TotalSegmentCount", segments);
  check2("TotalPointCount", pointCount);
  const curves = [];
  let rank = 0;
  for (const c of parsed) {
    const r = RANK[c.target];
    if (r === void 0 || r < rank) break;
    rank = r;
    curves.push(c);
  }
  const events = arr(json.UserData).map((e) => {
    const ee = obj(e);
    return { time: num2(ee.Time, 0), value: str2(ee.Value) };
  });
  return {
    label,
    duration: num2(meta.Duration, 0),
    fps: num2(meta.Fps, 0),
    restricted: bool(meta.AreBeziersRestricted),
    loop: bool(meta.Loop),
    fadeIn: fade(meta.FadeInTime),
    fadeOut: fade(meta.FadeOutTime),
    written: {
      meta: JSON.parse(JSON.stringify(meta)),
      curves: writtenCurves
    },
    curves,
    ignoredCurves: parsed.length - curves.length,
    events
  };
}
var EPS = 1e-5;
function solveBezierParameter(t0, t1, t2, t3, tau) {
  const a3 = t3 - 3 * t2 + 3 * t1 - t0;
  const a2 = 3 * t2 - 6 * t1 + 3 * t0;
  const a1 = 3 * t1 - 3 * t0;
  const a0 = t0 - tau;
  let s;
  if (Math.abs(a3) < EPS) {
    if (Math.abs(a2) < EPS) s = Math.abs(a1) < EPS ? -a0 : -a0 / a1;
    else s = -(a1 + Math.sqrt(a1 * a1 - 4 * a2 * a0)) / (2 * a2);
  } else {
    const b = a2 / a3;
    const c = a1 / a3;
    const d = a0 / a3;
    const p = (3 * c - b * b) / 3;
    const q2 = (2 * b * b * b - 9 * b * c + 27 * d) / 27;
    const D = q2 / 2 * (q2 / 2) + p / 3 * (p / 3) * (p / 3);
    const near = (x) => Math.abs(x - 0.5) < 0.51;
    if (D < 0) {
      const m = -p / 3;
      const r = Math.sqrt(m * m * m);
      const phi = Math.acos(Math.min(Math.max(-q2 / (2 * r), -1), 1));
      const k = 2 * Math.cbrt(r);
      const cand = (j) => k * Math.cos((phi + 2 * Math.PI * j) / 3) - b / 3;
      const s0 = cand(0);
      if (near(s0)) s = s0;
      else {
        const s1 = cand(1);
        s = near(s1) ? s1 : cand(2);
      }
    } else if (D === 0) {
      const u = Math.cbrt(-q2 / 2);
      const first = 2 * u - b / 3;
      s = near(first) ? first : -u - b / 3;
    } else {
      const root = Math.sqrt(D);
      s = Math.cbrt(root - q2 / 2) - Math.cbrt(root + q2 / 2) - b / 3;
    }
  }
  return Math.min(Math.max(s, 0), 1);
}
function evaluateCurve(curve, tau, restricted, loopLength) {
  const p = curve.points;
  const kinds = curve.kinds;
  const starts = curve.starts;
  for (let k = 0; k < kinds.length; k++) {
    const kind2 = kinds[k];
    const i = starts[k];
    const end = kind2 === BEZIER ? i + 3 : i + 1;
    if (!(p[2 * end] > tau)) continue;
    const t0 = p[2 * i];
    const v0 = p[2 * i + 1];
    switch (kind2) {
      case LINEAR: {
        const t1 = p[2 * end];
        const v1 = p[2 * end + 1];
        const s = Math.max(0, (tau - t0) / (t1 - t0));
        return v0 + (v1 - v0) * s;
      }
      case STEPPED:
        return v0;
      case INVERSE_STEPPED:
        return p[2 * end + 1];
      default: {
        const t1 = p[2 * i + 2];
        const v1 = p[2 * i + 3];
        const t2 = p[2 * i + 4];
        const v2 = p[2 * i + 5];
        const t3 = p[2 * i + 6];
        const v3 = p[2 * i + 7];
        const s = restricted ? Math.max(0, (tau - t0) / (t3 - t0)) : solveBezierParameter(t0, t1, t2, t3, tau);
        const lerp = (a, b) => a + (b - a) * s;
        const q1 = lerp(v0, v1);
        const q2 = lerp(v1, v2);
        const q3 = lerp(v2, v3);
        const r1 = lerp(q1, q2);
        const r2 = lerp(q2, q3);
        return lerp(r1, r2);
      }
    }
  }
  const last = p.length / 2 - 1;
  const tLast = p[2 * last];
  const vLast = p[2 * last + 1];
  if (loopLength !== void 0 && kinds.length > 0 && tau < loopLength) {
    const vFirst = p[1];
    const kind2 = kinds[kinds.length - 1];
    if (kind2 === STEPPED) return vLast;
    if (kind2 === INVERSE_STEPPED) return vFirst;
    const s = Math.max(0, (tau - tLast) / (loopLength - tLast));
    return vLast + (vFirst - vLast) * s;
  }
  return vLast;
}

// src/anim/motion-queue.ts
function ease(x) {
  if (x < 0) return 0;
  if (x > 1) return 1;
  return 0.5 - 0.5 * Math.cos(Math.PI * x);
}
var MotionQueue = class {
  /** The queue clock T. */
  time = 0;
  /** The current priority p_c (3l.4). */
  currentPriority = 0;
  /** The number of the latest accepted start (1, 2, …; 0 before any). */
  lastTicket = 0;
  /**
   * Idle weights (not reference behavior): for a parameter ID, how far
   * motions started at the idle priority (1) move it, in [0, 1]. A motion
   * that would move it by w of the way to its curve value moves it by w·k.
   * At 0 they leave it untouched. IDs not listed weigh 1, as without
   * weights. Other motions are not affected.
   */
  idleWeights = /* @__PURE__ */ new Map();
  entries = [];
  ended = [];
  blink;
  lip;
  blinkSet;
  lipSet;
  constructor(groups) {
    this.blink = groups.eyeBlink.slice(0, 64);
    this.lip = groups.lipSync.slice(0, 64);
    this.blinkSet = new Set(this.blink);
    this.lipSet = new Set(this.lip);
  }
  get empty() {
    return this.entries.length === 0;
  }
  /**
   * Whether eye blink may run in a frame that advanced the queue: the queue
   * still holds motions, every one of them is held at its end, and none was
   * started with `blinkWhileHeld` false. False when the queue is empty: the
   * frame in which the last motion ended keeps eye blink off (3j).
   */
  get blinkAllowed() {
    return this.entries.length > 0 && this.entries.every((e) => e.holding && e.blinkWhileHeld);
  }
  get size() {
    return this.entries.length;
  }
  /** Motions in the queue, oldest first. */
  get motions() {
    return this.entries.map((e) => e.motion);
  }
  /** Whether a start with this priority would be accepted (3l.4). */
  accepts(priority = 2) {
    return priority === 3 || priority > this.currentPriority;
  }
  /**
   * Starts a motion (3l.4): accepted when the priority is 3 or above the
   * current one. `motion` null stands for a file that failed validation: the
   * start is then dropped. Returns whether the motion was enqueued.
   */
  start(motion, opts = {}) {
    const priority = opts.priority ?? 2;
    if (!this.accepts(priority) || !motion) return false;
    this.currentPriority = priority;
    for (const e of this.entries) e.fadeOutRequested = true;
    const pick = (o, file) => o !== void 0 && o >= 0 ? o : file;
    const curves = (t) => motion.curves.filter((c) => c.target === t);
    const parameters = curves("Parameter");
    this.entries.push({
      ticket: ++this.lastTicket,
      motion,
      idle: priority === 1,
      hold: (opts.hold ?? false) && !(opts.loop ?? false),
      holding: false,
      blinkWhileHeld: opts.blinkWhileHeld ?? true,
      ended: false,
      fadeIn: pick(opts.fadeIn, motion.fadeIn),
      fadeOut: pick(opts.fadeOut, motion.fadeOut),
      weight: opts.weight ?? 1,
      offset: opts.offset ?? 0,
      loop: opts.loop ?? false,
      loopFadeIn: opts.loopFadeIn ?? true,
      legacy: opts.legacyLoop ?? false,
      started: false,
      s: 0,
      f: 0,
      e: null,
      fadeOutRequested: false,
      tPrev: 0,
      model: curves("Model"),
      parameters,
      partOpacities: curves("PartOpacity"),
      parameterIds: new Set(parameters.map((c) => c.id))
    });
    return true;
  }
  /**
   * The fade-out time of the motion started as `ticket`, once another start
   * has asked it to fade out; null while it plays on, or when it is gone.
   */
  fadeOutOf(ticket) {
    const en = this.entries.find((e) => e.ticket === ticket);
    return en && en.fadeOutRequested && !en.ended ? en.fadeOut : null;
  }
  /** Empties the queue. */
  stopAll() {
    for (const en of this.entries) this.end(en, "stopped");
    this.entries = [];
  }
  /** The ends recorded since the last call, oldest first. */
  takeEnds() {
    if (this.ended.length === 0) return [];
    const r = this.ended;
    this.ended = [];
    return r;
  }
  end(en, reason) {
    if (en.ended) return;
    en.ended = true;
    this.ended.push({ ticket: en.ticket, motion: en.motion, reason });
  }
  /** 3l.3: advances the queue by Δ, writing into `values`; returns the events fired. */
  advance(dt, values) {
    this.time += dt;
    const T = this.time;
    const events = [];
    const kept = [];
    for (const en of this.entries) {
      const m = en.motion;
      if (!en.started) {
        en.started = true;
        en.s = T - en.offset;
        en.f = T;
        en.e = en.loop || en.hold || m.duration <= 0 ? null : en.s + m.duration;
      }
      const aIn = en.fadeIn === 0 ? 1 : ease((T - en.f) / en.fadeIn);
      const aOut = en.fadeOut === 0 || en.e === null ? 1 : ease((en.e - T) / en.fadeOut);
      const w = en.weight * aIn * aOut;
      let tau = Math.max(0, T - en.s);
      let L;
      if (en.loop) {
        L = en.legacy ? m.duration : m.duration + 1 / m.fps;
        if (L > 0) while (tau > L) tau -= L;
      } else {
        L = m.duration;
        if (en.hold && tau > L) tau = Math.max(0, L);
      }
      const endInterval = en.loop && !en.legacy ? L : void 0;
      const value = (c) => evaluateCurve(c, tau, m.restricted, endInterval);
      let b;
      let l;
      for (const c of en.model) {
        if (c.id === "EyeBlink") b = value(c);
        else if (c.id === "LipSync") l = value(c);
        else if (c.id === "Opacity") values.modelOpacity = value(c);
      }
      const weights = en.idle && this.idleWeights.size > 0 ? this.idleWeights : null;
      for (const c of en.parameters) {
        const k = weights?.get(c.id);
        if (k === 0) continue;
        const cur = values.get(c.id);
        let x = value(c);
        if (b !== void 0 && this.blinkSet.has(c.id)) x = x * b;
        if (l !== void 0 && this.lipSet.has(c.id)) x = x + l;
        if (values.wrap) {
          const i = values.index(c.id);
          if (i >= 0 && values.repeat[i]) x = wrapValue(x, values.min[i], values.max[i]);
        }
        let w2 = w;
        if (c.fadeIn !== void 0 || c.fadeOut !== void 0) {
          const bIn = c.fadeIn === void 0 ? aIn : c.fadeIn === 0 ? 1 : ease((T - en.f) / c.fadeIn);
          const bOut = c.fadeOut === void 0 ? aOut : c.fadeOut === 0 || en.e === null ? 1 : ease((en.e - T) / c.fadeOut);
          w2 = en.weight * bIn * bOut;
        }
        values.set(c.id, cur + (x - cur) * (k === void 0 ? w2 : w2 * k));
      }
      if (b !== void 0) {
        for (const id of this.blink)
          if (!en.parameterIds.has(id)) {
            const k = weights?.get(id);
            if (k === 0) continue;
            const cur = values.get(id);
            values.set(id, cur + (b - cur) * (k === void 0 ? w : w * k));
          }
      }
      if (l !== void 0) {
        for (const id of this.lip)
          if (!en.parameterIds.has(id)) {
            const k = weights?.get(id);
            if (k === 0) continue;
            const cur = values.get(id);
            values.set(id, cur + (l - cur) * (k === void 0 ? w : w * k));
          }
      }
      for (const c of en.partOpacities) values.set(c.id, value(c));
      let finished = false;
      if (T - en.s >= L) {
        if (en.loop) {
          const start = en.legacy ? T : T - tau;
          en.s = start;
          if (en.loopFadeIn) en.f = start;
        } else if (en.hold && !en.fadeOutRequested) {
          en.holding = true;
          this.end(en, "finished");
        } else {
          finished = true;
        }
      }
      if (en.e !== null && en.e < T) finished = true;
      for (const ev of m.events)
        if (en.tPrev - en.s < ev.time && ev.time <= T - en.s) events.push(ev.value);
      en.tPrev = T;
      if (finished) {
        this.end(en, en.fadeOutRequested ? "replaced" : "finished");
        continue;
      }
      if (en.fadeOutRequested) {
        const end = T + en.fadeOut;
        if (!(en.e !== null && en.e <= end)) en.e = end;
      }
      kept.push(en);
    }
    this.entries = kept;
    if (kept.every((en) => en.holding)) this.currentPriority = 0;
    return events;
  }
};

// src/anim/expression.ts
function parseExpression(input, label = "expression") {
  const json = typeof input === "string" || input instanceof Uint8Array ? parseJson(input, label) : input;
  if (!isObject2(json)) throw new AnimationFormatError(`${label}: not a JSON object`);
  return {
    label,
    // Any number is accepted, a negative fade-in included (3d).
    fadeIn: optNum(json.FadeInTime) ?? 1,
    fadeOut: optNum(json.FadeOutTime) ?? 1,
    parameters: arr(json.Parameters).map((p) => {
      const pp = obj(p);
      const blend = str2(pp.Blend);
      return {
        id: str2(pp.Id),
        value: num2(pp.Value, 0),
        blend: blend === "Multiply" || blend === "Overwrite" ? blend : "Add"
      };
    })
  };
}
var ExpressionQueue = class {
  /** The queue clock T_x. */
  time = 0;
  entries = [];
  tracked = [];
  trackedIds = /* @__PURE__ */ new Set();
  get empty() {
    return this.entries.length === 0;
  }
  /** Expressions in the queue, oldest first. */
  get expressions() {
    return this.entries.map((e) => e.expression);
  }
  /** 3m.1: older entries are asked to fade out; the new one is appended. */
  start(expression) {
    for (const e of this.entries) e.fadeOutRequested = true;
    const byId = /* @__PURE__ */ new Map();
    for (const p of expression.parameters)
      if (!byId.has(p.id)) byId.set(p.id, { value: p.value, blend: p.blend });
    this.entries.push({ expression, byId, started: false, f: 0, e: null, fadeOutRequested: false });
  }
  /** 3m.3: advances the queue by Δ and writes the tracked values. */
  advance(dt, values) {
    this.time += dt;
    const T = this.time;
    let S = 0;
    let newestWeight = 0;
    this.entries.forEach((en, k) => {
      for (const id of en.byId.keys())
        if (!this.trackedIds.has(id)) {
          this.trackedIds.add(id);
          this.tracked.push({ id, A: 0, M: 1, O: 0 });
        }
      if (!en.started) {
        en.started = true;
        en.f = T;
        en.e = null;
      }
      const ex = en.expression;
      const aIn = ex.fadeIn === 0 ? 1 : ease((T - en.f) / ex.fadeIn);
      const aOut = en.e === null || ex.fadeOut === 0 ? 1 : ease((en.e - T) / ex.fadeOut);
      const w = aIn * aOut;
      newestWeight = w;
      for (const t of this.tracked) {
        const c = values.get(t.id);
        t.O = c;
        const p = en.byId.get(t.id);
        let a = 0;
        let m = 1;
        let o = c;
        if (p?.blend === "Add") a = p.value;
        else if (p?.blend === "Multiply") m = p.value;
        else if (p?.blend === "Overwrite") o = p.value;
        if (k === 0) {
          t.A = a;
          t.M = m;
          t.O = o;
        } else {
          t.A = t.A * (1 - w) + a * w;
          t.M = t.M * (1 - w) + m * w;
          t.O = t.O * (1 - w) + o * w;
        }
      }
      S += aIn;
      if (en.fadeOutRequested) {
        const end = T + ex.fadeOut;
        if (!(en.e !== null && en.e <= end)) en.e = end;
      }
    });
    if (this.entries.length >= 2 && newestWeight >= 1)
      this.entries = this.entries.slice(this.entries.length - 1);
    S = Math.min(S, 1);
    for (const t of this.tracked) {
      values.set(t.id, (t.O + t.A) * t.M, S);
      t.A = 0;
      t.M = 1;
    }
  }
};
var ExpressionLayers = class {
  /** The layer clock. */
  time = 0;
  layers = [];
  get empty() {
    return this.layers.length === 0;
  }
  /** The layers that are not fading out, oldest first. */
  get active() {
    return this.layers.filter((l) => l.e === null).map((l) => l.expression);
  }
  /** Every layer, fading out ones included, oldest first. */
  get all() {
    return this.layers.map((l) => l.expression);
  }
  /**
   * Adds an expression (its label identifies it). Returns false, changing
   * nothing, when an active layer has the same label; one that is fading out
   * keeps fading out, and the new layer fades in.
   */
  add(expression) {
    if (this.layers.some((l) => l.e === null && l.expression.label === expression.label))
      return false;
    const byId = /* @__PURE__ */ new Map();
    for (const p of expression.parameters)
      if (!byId.has(p.id)) byId.set(p.id, { value: p.value, blend: p.blend });
    this.layers.push({ expression, byId, f: null, e: null, out: expression.fadeOut });
    return true;
  }
  /**
   * Fades out the active layers with this label (all of them for null), over
   * `fadeOut` seconds or each expression's own; returns how many.
   */
  remove(label, fadeOut) {
    let n = 0;
    for (const l of this.layers)
      if (l.e === null && (label === null || l.expression.label === label)) {
        l.out = fadeOut ?? l.expression.fadeOut;
        l.e = l.f === null ? -Infinity : this.time + l.out;
        n++;
      }
    return n;
  }
  /** Removes every layer at once. */
  clear() {
    this.layers = [];
  }
  /** Advances the layer clock by Δ and applies the layers. */
  advance(dt, values) {
    if (this.layers.length === 0) return;
    this.time += dt;
    const T = this.time;
    const kept = [];
    for (const l of this.layers) {
      const ex = l.expression;
      if (l.f === null) l.f = T;
      if (l.e !== null && l.e <= T) continue;
      const aIn = ex.fadeIn === 0 ? 1 : ease((T - l.f) / ex.fadeIn);
      const aOut = l.e === null || l.out === 0 ? 1 : ease((l.e - T) / l.out);
      const w = aIn * aOut;
      for (const [id, p] of l.byId) {
        const v = values.get(id);
        if (p.blend === "Add") values.set(id, v + w * p.value);
        else if (p.blend === "Multiply") values.set(id, v * (1 + w * (p.value - 1)));
        else values.set(id, v + w * (p.value - v));
      }
      kept.push(l);
    }
    this.layers = kept;
  }
};

// src/anim/physics.ts
var kind = (v) => v === "X" || v === "Y" ? v : v === "Angle" ? "Angle" : "X";
function parsePhysics(input, label = "physics") {
  const json = typeof input === "string" || input instanceof Uint8Array ? parseJson(input, label) : input;
  if (!isObject2(json)) throw new AnimationFormatError(`${label}: not a JSON object`);
  const meta = obj(json.Meta);
  const norm = (v) => {
    const o = obj(v);
    return { minimum: num2(o.Minimum, 0), default: num2(o.Default, 0), maximum: num2(o.Maximum, 0) };
  };
  const settings = arr(json.PhysicsSettings).map((s) => {
    const ss = obj(s);
    const n = obj(ss.Normalization);
    return {
      id: str2(ss.Id),
      inputs: arr(ss.Input).map((i) => {
        const ii = obj(i);
        return {
          source: str2(obj(ii.Source).Id),
          weight: num2(ii.Weight, 0),
          type: kind(ii.Type),
          reflect: bool(ii.Reflect)
        };
      }),
      outputs: arr(ss.Output).map((o) => {
        const oo = obj(o);
        return {
          destination: str2(obj(oo.Destination).Id),
          vertexIndex: num2(oo.VertexIndex, 0),
          scale: num2(oo.Scale, 0),
          weight: num2(oo.Weight, 0),
          type: kind(oo.Type),
          reflect: bool(oo.Reflect)
        };
      }),
      particles: arr(ss.Vertices).map((v) => {
        const vv = obj(v);
        const p = obj(vv.Position);
        return {
          x: num2(p.X, 0),
          y: num2(p.Y, 0),
          mobility: num2(vv.Mobility, 0),
          delay: num2(vv.Delay, 0),
          acceleration: num2(vv.Acceleration, 0),
          radius: num2(vv.Radius, 0)
        };
      }),
      position: norm(n.Position),
      angle: norm(n.Angle)
    };
  });
  const totals = [
    ["PhysicsSettingCount", settings.length],
    ["TotalInputCount", settings.reduce((a, s) => a + s.inputs.length, 0)],
    ["TotalOutputCount", settings.reduce((a, s) => a + s.outputs.length, 0)],
    ["VertexCount", settings.reduce((a, s) => a + s.particles.length, 0)]
  ];
  for (const [key, actual] of totals) {
    const declared = num2(meta[key], NaN);
    if (declared !== actual)
      throw new AnimationFormatError(
        `${label}: Meta.${key} is ${meta[key]}, but the file has ${actual}`
      );
  }
  const forces = isObject2(meta.EffectiveForces) ? meta.EffectiveForces : null;
  const vec2 = (v) => {
    const o = obj(v);
    return { x: num2(o.X, 0), y: num2(o.Y, 0) };
  };
  return {
    label,
    fps: num2(meta.Fps, 0),
    settings,
    names: arr(meta.PhysicsDictionary).map((d) => ({ id: str2(obj(d).Id), name: str2(obj(d).Name) })),
    effectiveForces: forces ? { gravity: vec2(forces.Gravity), wind: vec2(forces.Wind) } : null
  };
}
function writePhysics(file, options = {}) {
  const n = (v, where) => {
    if (typeof v !== "number" || !Number.isFinite(v))
      throw new RangeError(`writePhysics: ${where} is ${v}, not a finite number`);
    return v;
  };
  const t = (v, where) => {
    if (v !== "X" && v !== "Y" && v !== "Angle")
      throw new RangeError(`writePhysics: ${where} is ${JSON.stringify(v)}, not X, Y or Angle`);
    return v;
  };
  const xy = (v, where) => ({
    X: n(v.x, `${where}.x`),
    Y: n(v.y, `${where}.y`)
  });
  const range = (v, where) => ({
    Minimum: n(v.minimum, `${where}.minimum`),
    Default: n(v.default, `${where}.default`),
    Maximum: n(v.maximum, `${where}.maximum`)
  });
  const forces = file.effectiveForces ?? { gravity: { x: 0, y: -1 }, wind: { x: 0, y: 0 } };
  const json = {
    Version: 3,
    Meta: {
      PhysicsSettingCount: file.settings.length,
      TotalInputCount: file.settings.reduce((a, s) => a + s.inputs.length, 0),
      TotalOutputCount: file.settings.reduce((a, s) => a + s.outputs.length, 0),
      VertexCount: file.settings.reduce((a, s) => a + s.particles.length, 0),
      Fps: n(file.fps, "fps"),
      EffectiveForces: {
        Gravity: xy(forces.gravity, "effectiveForces.gravity"),
        Wind: xy(forces.wind, "effectiveForces.wind")
      },
      PhysicsDictionary: file.names.map((d) => ({ Id: d.id, Name: d.name }))
    },
    PhysicsSettings: file.settings.map((s, i) => {
      const at4 = `settings[${i}]`;
      return {
        Id: s.id,
        Input: s.inputs.map((x, k) => ({
          Source: { Target: "Parameter", Id: x.source },
          Weight: n(x.weight, `${at4}.inputs[${k}].weight`),
          Type: t(x.type, `${at4}.inputs[${k}].type`),
          Reflect: x.reflect === true
        })),
        Output: s.outputs.map((o, k) => ({
          Destination: { Target: "Parameter", Id: o.destination },
          VertexIndex: n(o.vertexIndex, `${at4}.outputs[${k}].vertexIndex`),
          Scale: n(o.scale, `${at4}.outputs[${k}].scale`),
          Weight: n(o.weight, `${at4}.outputs[${k}].weight`),
          Type: t(o.type, `${at4}.outputs[${k}].type`),
          Reflect: o.reflect === true
        })),
        Vertices: s.particles.map((p, k) => ({
          Position: xy(p, `${at4}.particles[${k}]`),
          Mobility: n(p.mobility, `${at4}.particles[${k}].mobility`),
          Delay: n(p.delay, `${at4}.particles[${k}].delay`),
          Acceleration: n(p.acceleration, `${at4}.particles[${k}].acceleration`),
          Radius: n(p.radius, `${at4}.particles[${k}].radius`)
        })),
        Normalization: {
          Position: range(s.position, `${at4}.position`),
          Angle: range(s.angle, `${at4}.angle`)
        }
      };
    })
  };
  return JSON.stringify(json, null, options.indent ?? "	");
}
function angleBetween(ux, uy, wx, wy) {
  let r = Math.atan2(wy, wx) - Math.atan2(uy, ux);
  if (r > Math.PI) r -= 2 * Math.PI;
  else if (r < -Math.PI) r += 2 * Math.PI;
  return r;
}
function normalize(v, pmin, pmax, n, reflect) {
  const lo = Math.min(pmin, pmax);
  const hi = Math.max(pmin, pmax);
  const x = Math.min(Math.max(v, lo), hi);
  const mid = lo + Math.abs(hi - lo) / 2;
  const nLo = Math.min(n.minimum, n.maximum);
  const nHi = Math.max(n.minimum, n.maximum);
  const nDef = n.default;
  const d = x - mid;
  let r;
  if (d > 0) r = hi === mid ? 0 : d * ((nHi - nDef) / (hi - mid)) + nDef;
  else if (d < 0) r = lo === mid ? 0 : d * ((nLo - nDef) / (lo - mid)) + nDef;
  else r = nDef;
  return reflect ? r : -r;
}
var STATE_FORMAT = "mochi2d-physics-state/1";
var MAX_STEPS_PER_FRAME = 1e4;
var PhysicsRig = class {
  constructor(file, values) {
    this.file = file;
    this.values = values;
    this.work = new Float32Array(values.values.length);
    this.settingStrengths = new Float64Array(file.settings.length).fill(1);
    this.settingWinds = new Float64Array(file.settings.length).fill(1);
    this.states = file.settings.map((s) => {
      let sum = 0;
      return {
        setting: s,
        // 3n.1: the root at its file position; particle i at (0, R₁ + … + Rᵢ).
        particles: s.particles.map((p, i) => {
          if (i > 0) sum += p.radius;
          return { x: i === 0 ? p.x : 0, y: i === 0 ? p.y : sum, vx: 0, vy: 0, gx: 0, gy: 1 };
        }),
        outputs: s.outputs.map((o) => ({ cur: 0, prev: 0, target: values.index(o.destination) })),
        sources: s.inputs.map((i) => values.index(i.source))
      };
    });
  }
  /** Gravity G and wind V (3n.2): application options, read at every step. */
  gravity = [0, -1];
  wind = [0, 0];
  /**
   * Strength (not reference behavior): how far the physics moves its
   * parameters, for the whole rig, times each setting's own (file order). The
   * product k applies to every output of the setting (see `written`); 1, the
   * default, is the reference.
   */
  strength = 1;
  settingStrengths;
  /**
   * Wind multipliers per setting (not reference behavior, file order): a
   * setting's pendulums feel the wind V times its multiplier. 1, the
   * default, is the reference, bit for bit; 0 shields the setting from the
   * wind.
   */
  settingWinds;
  /**
   * In a frame with Δ ≤ 0, write the last outputs again (not reference
   * behavior: the reference writes none, 3n.3). Views turn it on, so a paused
   * view keeps its physics pose.
   */
  holdOnZeroSteps = false;
  /**
   * The internal step rate, steps per second (not reference behavior),
   * instead of the file's `Fps`: 0 steps once per frame (3n.3). Null, the
   * default: the file's.
   */
  rate = null;
  states;
  /** The interpolation factor of the last outputs written. */
  lambda = 0;
  rho = 0;
  input = null;
  work;
  stepped = false;
  /**
   * Destination parameter IDs written with weight ≥ 100 %, with the inputs
   * of the setting that writes them (for viewers). Settings write in file
   * order, so when several settings overwrite one parameter, the last one's
   * value shows: its inputs are given.
   */
  overwrittenParameters() {
    const out = /* @__PURE__ */ new Map();
    for (const s of this.file.settings)
      for (const o of s.outputs)
        if (o.weight >= 100 && this.values.index(o.destination) >= 0)
          out.set(o.destination, s.inputs);
    return out;
  }
  /** The step rate in use: {@link rate}, or the file's `Fps` (0: one step per frame). */
  get stepRate() {
    return this.rate ?? this.file.fps;
  }
  /** The rig's shape, which a saved state must match. */
  shape() {
    const out = [this.states.length];
    for (const s of this.states) out.push(s.particles.length, s.outputs.length);
    out.push(this.work.length);
    return out;
  }
  /** A copy of the simulation's state now (see {@link PhysicsState}). */
  saveState() {
    const shape = this.shape();
    let n = 4 + this.work.length;
    for (const s of this.states) n += 6 * s.particles.length + 2 * s.outputs.length;
    const d = new Float64Array(n);
    d[0] = this.rho;
    d[1] = this.lambda;
    d[2] = this.stepped ? 1 : 0;
    d[3] = this.input ? 1 : 0;
    let k = 4;
    for (const s of this.states) {
      for (const p of s.particles) {
        d[k++] = p.x;
        d[k++] = p.y;
        d[k++] = p.vx;
        d[k++] = p.vy;
        d[k++] = p.gx;
        d[k++] = p.gy;
      }
      for (const o of s.outputs) {
        d[k++] = o.cur;
        d[k++] = o.prev;
      }
    }
    if (this.input) d.set(this.input, k);
    return { format: STATE_FORMAT, shape, data: d };
  }
  /**
   * Puts the simulation back in a saved state: the next frame continues
   * exactly as it did after the save, given the same parameter values, step
   * lengths and options. RangeError when the state comes from another
   * physics file (its shape differs).
   */
  restoreState(state) {
    const shape = this.shape();
    const same = state?.format === STATE_FORMAT && state.shape.length === shape.length && state.shape.every((v, i) => v === shape[i]) && state.data instanceof Float64Array;
    let n = 4 + this.work.length;
    for (const s of this.states) n += 6 * s.particles.length + 2 * s.outputs.length;
    if (!same || state.data.length !== n)
      throw new RangeError("this physics state was saved from other physics settings");
    const d = state.data;
    this.rho = d[0];
    this.lambda = d[1];
    this.stepped = d[2] === 1;
    let k = 4;
    for (const s of this.states) {
      for (const p of s.particles) {
        p.x = d[k++];
        p.y = d[k++];
        p.vx = d[k++];
        p.vy = d[k++];
        p.gx = d[k++];
        p.gy = d[k++];
      }
      for (const o of s.outputs) {
        o.cur = d[k++];
        o.prev = d[k++];
      }
    }
    this.input = d[3] === 1 ? Float32Array.from(d.subarray(k, k + this.work.length)) : null;
  }
  /** 3n.3: one frame of length Δ. Writes the interpolated outputs into the parameters. */
  frame(dt) {
    if (dt <= 0) {
      if (this.holdOnZeroSteps && this.stepped) this.writeOutputs(this.lambda);
      return;
    }
    this.rho += dt;
    if (this.rho > 5) this.rho = 0;
    const values = this.values;
    if (!this.input) this.input = Float32Array.from(values.values);
    const fps = this.stepRate;
    const h = fps > 0 && fps < Infinity ? 1 / fps : dt;
    let steps = 0;
    while (this.rho >= h) {
      if (steps++ === MAX_STEPS_PER_FRAME) {
        this.rho %= h;
        break;
      }
      this.step(h);
      this.rho -= h;
    }
    if (!this.stepped) return;
    this.lambda = this.rho / h;
    this.writeOutputs(this.lambda);
  }
  /** The outputs at interpolation factor λ between the last two steps, into the parameters. */
  writeOutputs(lambda) {
    const values = this.values;
    this.states.forEach((s, i) => {
      const strength = this.strengthOf(i);
      s.setting.outputs.forEach((o, k) => {
        const st = s.outputs[k];
        if (st.target < 0) return;
        const v = st.prev * (1 - lambda) + st.cur * lambda;
        values.values[st.target] = this.written(
          o,
          st.target,
          v,
          values.values[st.target],
          strength
        );
      });
    });
  }
  /** The strength k of setting i: the rig's times the setting's. */
  strengthOf(i) {
    return this.strength * this.settingStrengths[i];
  }
  /**
   * The write rule of 3n.7: scale, limit to the destination's range, blend by
   * the weight, giving r from the current value c. With a strength k ≠ 1 (not
   * reference behavior) the parameter becomes c + (r − c)·k instead: k = 0
   * leaves it at c exactly, and above 1 the result is limited to the
   * destination's range again. k = 1 is the reference rule, bit for bit.
   */
  written(o, target2, value, current, strength = 1) {
    const sigma = o.type === "Angle" ? o.scale : 0;
    const lo = this.values.min[target2];
    const hi = this.values.max[target2];
    const z = Math.min(Math.max(value * sigma, lo), hi);
    const w = o.weight / 100;
    const r = w >= 1 ? z : current * (1 - w) + z * w;
    if (strength === 1) return r;
    if (strength === 0) return current;
    const e = current + (r - current) * strength;
    return strength > 1 ? Math.min(Math.max(e, lo), hi) : e;
  }
  /** 3n.4: one internal step of length h. */
  step(h) {
    const values = this.values;
    for (const s of this.states) for (const o of s.outputs) o.prev = o.cur;
    const u = h / this.rho;
    const I = this.input;
    const C = this.work;
    const v = values.values;
    for (let j = 0; j < C.length; j++) {
      C[j] = I[j] * (1 - u) + v[j] * u;
      I[j] = C[j];
    }
    for (let i = 0; i < this.states.length; i++) {
      const s = this.states[i];
      const strength = this.strengthOf(i);
      const set = s.setting;
      let x = 0;
      let y = 0;
      let a = 0;
      set.inputs.forEach((inp, k) => {
        const w = inp.weight / 100;
        const src = s.sources[k];
        const n = inp.type === "Angle" ? set.angle : set.position;
        const value = src >= 0 ? normalize(C[src], values.min[src], values.max[src], n, inp.reflect) : inp.reflect ? n.default : -n.default;
        if (inp.type === "X") x += value * w;
        else if (inp.type === "Y") y += value * w;
        else a += value * w;
      });
      const theta = -a / 180 * Math.PI;
      const xr = x * Math.cos(theta) - y * Math.sin(theta);
      const yr = xr * Math.sin(theta) + y * Math.cos(theta);
      this.pendulum(s, xr, yr, a, h, this.settingWinds[i]);
      set.outputs.forEach((o, k) => {
        const st = s.outputs[k];
        const value = this.outputValue(s, o);
        if (value === null) return;
        st.cur = value;
        if (st.target >= 0)
          C[st.target] = this.written(o, st.target, value, C[st.target], strength);
      });
    }
    this.stepped = true;
  }
  /** 3n.6. */
  pendulum(s, rx, ry, a, h, windScale) {
    const p = s.particles;
    const set = s.setting;
    p[0].x = rx;
    p[0].y = ry;
    let gx = Math.sin(a / 180 * Math.PI);
    let gy = Math.cos(a / 180 * Math.PI);
    const gl = Math.sqrt(gx * gx + gy * gy);
    gx /= gl;
    gy /= gl;
    const Vx = this.wind[0] * windScale;
    const Vy = this.wind[1] * windScale;
    const M = set.position.maximum;
    for (let i = 1; i < p.length; i++) {
      const cfg = set.particles[i];
      const q2 = p[i];
      const prev = p[i - 1];
      const Fx = gx * cfg.acceleration + Vx;
      const Fy = gy * cfg.acceleration + Vy;
      const lastX = q2.x;
      const lastY = q2.y;
      const k = cfg.delay * h * 30;
      const rX = q2.x - prev.x;
      const rY = q2.y - prev.y;
      const psi = angleBetween(q2.gx, q2.gy, gx, gy) / 5;
      const rpx = Math.cos(psi) * rX - rY * Math.sin(psi);
      const rpy = Math.sin(psi) * rpx + rY * Math.cos(psi);
      q2.x = prev.x + rpx;
      q2.y = prev.y + rpy;
      q2.x = q2.x + q2.vx * k + Fx * k * k;
      q2.y = q2.y + q2.vy * k + Fy * k * k;
      const dx = q2.x - prev.x;
      const dy = q2.y - prev.y;
      const len = Math.sqrt(dx * dx + dy * dy);
      q2.x = prev.x + dx / len * cfg.radius;
      q2.y = prev.y + dy / len * cfg.radius;
      if (Math.abs(q2.x) < 1e-3 * M) q2.x = 0;
      if (k !== 0) {
        q2.vx = (q2.x - lastX) / k * cfg.mobility;
        q2.vy = (q2.y - lastY) / k * cfg.mobility;
      }
      q2.gx = gx;
      q2.gy = gy;
    }
  }
  /** 3n.7: an output's value, or null for an invalid vertex index. */
  outputValue(s, o) {
    const p = s.particles;
    const j = o.vertexIndex;
    if (j < 1 || j >= p.length) return null;
    const dx = p[j].x - p[j - 1].x;
    const dy = p[j].y - p[j - 1].y;
    let value;
    if (o.type === "X") value = dx;
    else if (o.type === "Y") value = dy;
    else {
      const gx = j >= 2 ? p[j - 1].x - p[j - 2].x : -this.gravity[0];
      const gy = j >= 2 ? p[j - 1].y - p[j - 2].y : -this.gravity[1];
      value = angleBetween(gx, gy, dx, dy);
    }
    return o.reflect ? -value : value;
  }
  /** 3n.8: the optional settle procedure, run once after load. */
  settle() {
    const values = this.values;
    const v = values.values;
    this.work.set(v);
    this.input = Float32Array.from(v);
    const C = this.work;
    for (let i = 0; i < this.states.length; i++) {
      const s = this.states[i];
      const strength = this.strengthOf(i);
      const Vx = this.wind[0] * this.settingWinds[i];
      const Vy = this.wind[1] * this.settingWinds[i];
      const set = s.setting;
      let x = 0;
      let y = 0;
      let a = 0;
      set.inputs.forEach((inp, k) => {
        const w = inp.weight / 100;
        const src = s.sources[k];
        const n = inp.type === "Angle" ? set.angle : set.position;
        const value = src >= 0 ? normalize(v[src], values.min[src], values.max[src], n, inp.reflect) : inp.reflect ? n.default : -n.default;
        if (inp.type === "X") x += value * w;
        else if (inp.type === "Y") y += value * w;
        else a += value * w;
      });
      const theta = -a / 180 * Math.PI;
      const xr = x * Math.cos(theta) - y * Math.sin(theta);
      const yr = xr * Math.sin(theta) + y * Math.cos(theta);
      const p = s.particles;
      p[0].x = xr;
      p[0].y = yr;
      let gx = Math.sin(a / 180 * Math.PI);
      let gy = Math.cos(a / 180 * Math.PI);
      const gl = Math.sqrt(gx * gx + gy * gy);
      gx /= gl;
      gy /= gl;
      const M = set.position.maximum;
      for (let i2 = 1; i2 < p.length; i2++) {
        const cfg = set.particles[i2];
        const q2 = p[i2];
        const prev = p[i2 - 1];
        const Fx = gx * cfg.acceleration + Vx;
        const Fy = gy * cfg.acceleration + Vy;
        const fl2 = Math.sqrt(Fx * Fx + Fy * Fy);
        q2.vx = 0;
        q2.vy = 0;
        q2.x = prev.x + Fx / fl2 * cfg.radius;
        q2.y = prev.y + Fy / fl2 * cfg.radius;
        if (Math.abs(q2.x) < 1e-3 * M) q2.x = 0;
        q2.gx = gx;
        q2.gy = gy;
      }
      set.outputs.forEach((o, k) => {
        const st = s.outputs[k];
        const value = this.outputValue(s, o);
        if (value === null) return;
        st.cur = value;
        st.prev = value;
        if (st.target >= 0) {
          v[st.target] = this.written(o, st.target, value, v[st.target], strength);
          C[st.target] = this.written(o, st.target, value, C[st.target], strength);
        }
      });
    }
    this.lambda = 0;
    this.stepped = true;
  }
};

// src/anim/pose.ts
function parsePose(input, label = "pose") {
  const json = typeof input === "string" || input instanceof Uint8Array ? parseJson(input, label) : input;
  if (!isObject2(json)) throw new AnimationFormatError(`${label}: not a JSON object`);
  const f = optNum(json.FadeInTime);
  return {
    label,
    fade: f === void 0 || f < 0 ? 0.5 : f,
    groups: arr(json.Groups).map(
      (g) => arr(g).map((e) => {
        const ee = obj(e);
        return {
          id: str2(ee.Id),
          links: arr(ee.Link).filter((x) => typeof x === "string")
        };
      })
    )
  };
}
var PoseRig = class {
  constructor(file, values) {
    this.file = file;
    this.values = values;
  }
  initialized = false;
  /** 3o.1 on the first frame, then 3o.2. */
  frame(dt) {
    const v = this.values;
    if (!this.initialized) {
      this.initialized = true;
      for (const group of this.file.groups)
        group.forEach((e, j) => {
          v.set(e.id, 1);
          v.setPartOpacity(e.id, j === 0 ? 1 : 0);
          v.set(e.id, j === 0 ? 1 : 0);
          for (const link of e.links) v.set(link, 1);
        });
    }
    const step = dt < 0 ? 0 : dt;
    const F = this.file.fade;
    for (const group of this.file.groups) {
      if (group.length === 0) continue;
      let visible = group.findIndex((e) => v.get(e.id) > 1e-3);
      let o;
      if (visible < 0) {
        visible = 0;
        o = 1;
      } else {
        o = F === 0 ? 1 : Math.min(1, v.partOpacity(group[visible].id) + step / F);
      }
      group.forEach((e, j) => {
        if (j === visible) return;
        let a = 1 - o;
        if ((1 - a) * (1 - o) > 0.15) a = 1 - 0.15 / (1 - o);
        v.setPartOpacity(e.id, Math.min(v.partOpacity(e.id), a));
      });
      v.setPartOpacity(group[visible].id, o);
    }
    for (const group of this.file.groups)
      for (const e of group) {
        const op2 = v.partOpacity(e.id);
        for (const link of e.links) v.setPartOpacity(link, op2);
      }
  }
};

// src/anim/effects.ts
var REFERENCE_EYE_BLINK = {
  interval: 4,
  closing: 0.1,
  closed: 0.05,
  opening: 0.15
};
var EyeBlink = class {
  constructor(ids, random, timing = REFERENCE_EYE_BLINK) {
    this.ids = ids;
    this.random = random;
    this.timing = timing;
  }
  time = 0;
  state = "initial";
  next = 0;
  start = 0;
  frame(dt, values) {
    this.time += dt;
    const t = this.time;
    const tm = this.timing;
    let value = 1;
    switch (this.state) {
      case "initial":
        this.next = t + this.random() * (2 * tm.interval - 1);
        this.state = "waiting";
        value = 1;
        break;
      case "waiting":
        if (this.next < t) {
          this.start = t;
          this.state = "closing";
        }
        value = 1;
        break;
      case "closing": {
        let x = (t - this.start) / tm.closing;
        if (x >= 1) {
          x = 1;
          this.start = t;
          this.state = "closed";
        }
        value = 1 - x;
        break;
      }
      case "closed": {
        const x = (t - this.start) / tm.closed;
        if (x >= 1) {
          this.start = t;
          this.state = "opening";
        }
        value = 0;
        break;
      }
      case "opening": {
        let x = (t - this.start) / tm.opening;
        if (x >= 1) {
          x = 1;
          this.next = t + this.random() * (2 * tm.interval - 1);
          this.state = "waiting";
        }
        value = x;
        break;
      }
    }
    for (const id of this.ids) values.set(id, value);
  }
};
var REFERENCE_BREATH = [
  { id: "ParamAngleX", offset: 0, peak: 15, cycle: 6.5345, weight: 0.5 },
  { id: "ParamAngleY", offset: 0, peak: 8, cycle: 3.5345, weight: 0.5 },
  { id: "ParamAngleZ", offset: 0, peak: 10, cycle: 5.5345, weight: 0.5 },
  { id: "ParamBodyAngleX", offset: 0, peak: 4, cycle: 15.5345, weight: 0.5 },
  { id: "ParamBreath", offset: 0.5, peak: 0.5, cycle: 3.2345, weight: 1 }
];
var Breath = class {
  constructor(entries = REFERENCE_BREATH) {
    this.entries = entries;
  }
  time = 0;
  frame(dt, values) {
    this.time += dt;
    const phi = this.time * 2 * Math.PI;
    for (const e of this.entries)
      values.add(e.id, e.offset + e.peak * Math.sin(phi / e.cycle), e.weight);
  }
};
var REFERENCE_LOOK = [
  { id: "ParamAngleX", fx: 30, fy: 0, fxy: 0 },
  { id: "ParamAngleY", fx: 0, fy: 30, fxy: 0 },
  { id: "ParamAngleZ", fx: 0, fy: 0, fxy: -30 },
  { id: "ParamBodyAngleX", fx: 10, fy: 0, fxy: 0 },
  { id: "ParamEyeBallX", fx: 1, fy: 0, fxy: 0 },
  { id: "ParamEyeBallY", fx: 0, fy: 1, fxy: 0 }
];
var Look = class {
  constructor(entries = REFERENCE_LOOK) {
    this.entries = entries;
  }
  targetX = 0;
  targetY = 0;
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  time = 0;
  last = 0;
  setTarget(x, y) {
    this.targetX = x;
    this.targetY = y;
  }
  frame(dt, values) {
    this.move(dt);
    for (const e of this.entries)
      values.add(e.id, e.fx * this.x + e.fy * this.y + e.fxy * this.x * this.y);
  }
  move(dt) {
    this.time += dt;
    if (this.last === 0) {
      this.last = this.time;
      return;
    }
    const kappa = (this.time - this.last) * 30;
    this.last = this.time;
    const V = 4 / 30;
    const A = kappa * V / 4.5;
    const dx = this.targetX - this.x;
    const dy = this.targetY - this.y;
    if (Math.abs(dx) <= 0.01 && Math.abs(dy) <= 0.01) return;
    const D = Math.sqrt(dx * dx + dy * dy);
    let ax = V * dx / D - this.vx;
    let ay = V * dy / D - this.vy;
    const al = Math.sqrt(ax * ax + ay * ay);
    if (al > A) {
      ax *= A / al;
      ay *= A / al;
    }
    this.vx += ax;
    this.vy += ay;
    const B = 0.5 * (Math.sqrt(A * A + 16 * A * D - 8 * A * D) - A);
    const vl = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
    if (vl > B) {
      this.vx *= B / vl;
      this.vy *= B / vl;
    }
    this.x += this.vx;
    this.y += this.vy;
  }
};

// src/anim/lip-sync.ts
var WavFormatError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "WavFormatError";
  }
};
var tag2 = (b, o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
function decodeWav(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 12 || tag2(bytes, 0) !== "RIFF" || tag2(bytes, 8) !== "WAVE")
    throw new WavFormatError("not a RIFF/WAVE file");
  if (bytes.length < 20 || tag2(bytes, 12) !== "fmt ")
    throw new WavFormatError("the fmt chunk does not follow WAVE");
  const fmtSize = dv.getUint32(16, true);
  if (bytes.length < 20 + 16) throw new WavFormatError("truncated fmt chunk");
  const format = dv.getUint16(20, true);
  const channels = dv.getUint16(22, true);
  const sampleRate = dv.getUint32(24, true);
  const bits3 = dv.getUint16(34, true);
  if (format !== 1) throw new WavFormatError(`format code ${format} is not linear PCM`);
  if (channels === 0) throw new WavFormatError("no channels");
  if (bits3 === 0) throw new WavFormatError("0 bits per sample");
  let o = 20 + fmtSize;
  while (o + 8 <= bytes.length && tag2(bytes, o) !== "data") o += 8 + dv.getUint32(o + 4, true);
  if (o + 8 > bytes.length) throw new WavFormatError("no data chunk");
  const size = Math.min(dv.getUint32(o + 4, true), bytes.length - o - 8);
  const start = o + 8;
  const bytesPerSample = Math.ceil(bits3 / 8);
  const frames = Math.floor(size / (bytesPerSample * channels));
  const samples = Array.from({ length: channels }, () => new Float64Array(frames));
  const scale = 2147483647;
  if (bits3 === 8 || bits3 === 16 || bits3 === 24)
    for (let c = 0; c < channels; c++) {
      const s = samples[c];
      for (let i = 0; i < frames; i++) {
        const p = start + (i * channels + c) * bytesPerSample;
        let v;
        if (bits3 === 8) v = (bytes[p] - 128) * 16777216;
        else if (bits3 === 16) v = dv.getInt16(p, true) * 65536;
        else v = ((bytes[p] | bytes[p + 1] << 8 | bytes[p + 2] << 16) << 8 >> 8) * 256;
        s[i] = Math.fround(v / scale);
      }
    }
  return { channels, sampleRate, bitsPerSample: bits3, frames, samples };
}
var LipSync = class {
  constructor(ids) {
    this.ids = ids;
  }
  sound = null;
  live = null;
  /** How the live input's value combines with the lip-sync parameters. */
  liveMix = "add";
  time = 0;
  position = 0;
  /**
   * The value of the latest frame: the sound's, plus the live input's (with
   * mix "replace" or a function, the live input's; with "max", the larger).
   * 0 with neither; NaN when a frame covered no sample of the sound and
   * there is no live input.
   */
  value = 0;
  /** The sound's part of {@link value} (3s.2): 0 with no sound, NaN for an empty window. */
  soundValue = 0;
  /** The live input's part of {@link value}. */
  liveValue = 0;
  /** The live input, or null. */
  get liveSource() {
    return this.live;
  }
  /** Adds a live input alongside sounds (null removes it), combined by `mix`. */
  setLive(source, mix = "add") {
    this.live = source;
    this.liveMix = mix;
    this.liveValue = 0;
  }
  /** Starts a sound (null stops lip sync). */
  start(sound) {
    this.sound = sound;
    this.time = 0;
    this.position = 0;
    this.value = this.liveValue;
    this.soundValue = 0;
  }
  /** A sound is loaded and not finished. */
  get playing() {
    return this.sound !== null && this.position < this.sound.frames;
  }
  /**
   * One frame. Parameters in `skip` are left alone (motion sync drives them
   * in this frame; not reference behavior).
   */
  frame(dt, values, skip) {
    const ids = skip?.size ? this.ids.filter((id) => !skip.has(id)) : this.ids;
    this.soundFrame(dt, values, ids);
    this.value = this.soundValue;
    const live = this.live;
    if (!live) return;
    const v = live.next(dt);
    const l = Number.isFinite(v) && v > 0 ? v : 0;
    this.liveValue = l;
    const mix = this.liveMix;
    if (mix === "add") {
      if (l > 0) for (const id of ids) values.add(id, l, 1);
      this.value = Number.isNaN(this.value) ? l : this.value + l;
      return;
    }
    for (const id of ids) {
      const current = values.get(id);
      const x = mix === "replace" ? l : mix === "max" ? Math.max(current, l) : mix(l, current, id);
      if (Number.isFinite(x)) values.set(id, x, 1);
    }
    const sound = Number.isNaN(this.value) ? 0 : this.value;
    this.value = mix === "max" ? Math.max(sound, l) : l;
  }
  /** Step 4f for the sound (3s.2). */
  soundFrame(dt, values, ids) {
    const snd = this.sound;
    if (!snd || this.position >= snd.frames) {
      this.soundValue = 0;
      return;
    }
    this.time += dt;
    const g = Math.min(Math.floor(this.time * snd.sampleRate), snd.frames);
    const from = this.position;
    if (g === from) {
      this.soundValue = NaN;
      return;
    }
    let sum = 0;
    for (const ch of snd.samples) for (let i = from; i < g; i++) sum += ch[i] * ch[i];
    const rms = Math.sqrt(sum / (snd.channels * (g - from)));
    this.position = g;
    this.soundValue = rms;
    for (const id of ids) values.add(id, rms, 1);
  }
};

// src/anim/motion-sync/file.ts
var MOTION_SYNC_ELEMENTS = ["Silence", "A", "I", "U", "E", "O"];
var MOTION_SYNC_ANALYSIS_TYPE = "CRI";
var KEYS = {
  root: ["Version", "Meta", "Settings"],
  meta: ["SettingCount", "Dictionary"],
  dictionary: ["Id", "Name"],
  setting: [
    "Id",
    "AnalysisType",
    "UseCase",
    "CubismParameters",
    "AudioParameters",
    "Mappings",
    "PostProcessing"
  ],
  parameter: ["Name", "Id", "Min", "Max", "Damper", "Smooth"],
  element: ["Name", "Id", "Min", "Max", "Scale", "Enabled"],
  mapping: ["Type", "Id", "Targets"],
  target: ["Id", "Value"],
  post: ["BlendRatio", "Smoothing", "SampleRate"]
};
function parseMotionSync(input, label = "motion sync", options = {}) {
  const json = typeof input === "string" || input instanceof Uint8Array ? parseJson(input, label) : input;
  const warnings = [];
  const warn = (path, what) => warnings.push(`${label}: ${path} ${what}`);
  const lint = (o, path, keys) => {
    if (!options.lint) return;
    for (const k of Object.keys(o))
      if (!keys.includes(k)) warn(path ? `${path}.${k}` : k, "is not part of the format; ignored");
  };
  const object = (v, path) => {
    if (isObject2(v)) return v;
    warn(path, v === void 0 ? "is missing" : "is not an object");
    return {};
  };
  const list = (v, path) => {
    if (Array.isArray(v)) return v;
    warn(path, v === void 0 ? "is missing; empty is used" : "is not a list; empty is used");
    return [];
  };
  const number = (v, path, fallback = 0) => {
    if (typeof v === "number") return v;
    warn(path, `${v === void 0 ? "is missing" : "is not a number"}; ${fallback} is used`);
    return fallback;
  };
  const integer = (v, path) => {
    const n2 = number(v, path);
    const i = Number.parseInt(String(n2), 10);
    return Number.isFinite(i) ? i + 0 : 0;
  };
  const text = (v, path) => {
    if (typeof v === "string") return v;
    warn(path, v === void 0 ? "is missing" : "is not a string");
    return "";
  };
  const flag = (v, path) => {
    if (typeof v === "boolean") return v;
    warn(path, `${v === void 0 ? "is missing" : "is not true or false"}; read as false`);
    return false;
  };
  const limited = (x, lo, hi, path) => {
    if (x >= lo && x <= hi) return x;
    const y = Math.min(hi, Math.max(lo, x));
    warn(path, `${x} is outside [${lo}, ${hi}]; ${y} is used`);
    return y;
  };
  if (!isObject2(json)) throw new AnimationFormatError(`${label}: not a JSON object`);
  lint(json, "", KEYS.root);
  const version = integer(json.Version, "Version");
  if (version !== 1) warn("Version", `is ${version}, not 1; read as version 1`);
  const meta = object(json.Meta, "Meta");
  lint(meta, "Meta", KEYS.meta);
  const count = integer(meta.SettingCount, "Meta.SettingCount");
  const dictionary = list(meta.Dictionary, "Meta.Dictionary");
  const settingList = list(json.Settings, "Settings");
  if (count !== settingList.length)
    warn(
      "Meta.SettingCount",
      `is ${count}, but Settings has ${settingList.length}; ${Math.max(0, Math.min(count, settingList.length))} read`
    );
  const n = Math.max(0, Math.min(count, settingList.length));
  const settings = [];
  for (let i = 0; i < n; i++) {
    const at4 = `Settings[${i}]`;
    const s = object(settingList[i], at4);
    lint(s, at4, KEYS.setting);
    const entry = object(dictionary[i], `Meta.Dictionary[${i}]`);
    lint(entry, `Meta.Dictionary[${i}]`, KEYS.dictionary);
    const id = text(s.Id, `${at4}.Id`);
    const name2 = text(entry.Name, `Meta.Dictionary[${i}].Name`);
    const dictId = text(entry.Id, `Meta.Dictionary[${i}].Id`);
    if (dictId !== id) warn(`Meta.Dictionary[${i}].Id`, `is "${dictId}", not "${id}"`);
    const analysisType = text(s.AnalysisType, `${at4}.AnalysisType`);
    const usable = analysisType === MOTION_SYNC_ANALYSIS_TYPE;
    if (!usable)
      warn(`${at4}.AnalysisType`, `"${analysisType}" is not supported; the setting is ignored`);
    const useCase = text(s.UseCase, `${at4}.UseCase`);
    if (useCase !== "Mouth") warn(`${at4}.UseCase`, `is "${useCase}", not "Mouth"; used anyway`);
    const parameters = list(s.CubismParameters, `${at4}.CubismParameters`).map((p, k) => {
      const pa = `${at4}.CubismParameters[${k}]`;
      const o = object(p, pa);
      lint(o, pa, KEYS.parameter);
      const damper = number(o.Damper, `${pa}.Damper`);
      return {
        id: text(o.Id, `${pa}.Id`),
        name: typeof o.Name === "string" ? o.Name : "",
        min: number(o.Min, `${pa}.Min`),
        max: number(o.Max, `${pa}.Max`),
        // A negative dead band acts as none.
        damper: damper > 0 ? damper : 0,
        smooth: limited(number(o.Smooth, `${pa}.Smooth`), 0, 100, `${pa}.Smooth`)
      };
    });
    const elements = list(s.AudioParameters, `${at4}.AudioParameters`).map((e, k) => {
      const pa = `${at4}.AudioParameters[${k}]`;
      const o = object(e, pa);
      lint(o, pa, KEYS.element);
      const eid = text(o.Id, `${pa}.Id`);
      const known = MOTION_SYNC_ELEMENTS.includes(eid);
      if (!known)
        warn(
          `${pa}.Id`,
          `"${eid}" is not one of ${MOTION_SYNC_ELEMENTS.join(", ")}; its weight is 0`
        );
      return {
        id: eid,
        name: typeof o.Name === "string" ? o.Name : "",
        min: number(o.Min, `${pa}.Min`),
        max: number(o.Max, `${pa}.Max`),
        scale: limited(number(o.Scale, `${pa}.Scale`), 0.1, 10, `${pa}.Scale`),
        enabled: flag(o.Enabled, `${pa}.Enabled`),
        known
      };
    });
    const mappings = list(s.Mappings, `${at4}.Mappings`).slice(0, elements.length).map((m, k) => {
      const pa = `${at4}.Mappings[${k}]`;
      const o = object(m, pa);
      lint(o, pa, KEYS.mapping);
      const type = text(o.Type, `${pa}.Type`);
      if (type !== "Shape") warn(`${pa}.Type`, `is "${type}", not "Shape"; used anyway`);
      const targets = list(o.Targets, `${pa}.Targets`).map((t, j) => {
        const ta = `${pa}.Targets[${j}]`;
        const to = object(t, ta);
        lint(to, ta, KEYS.target);
        return { id: text(to.Id, `${ta}.Id`), value: number(to.Value, `${ta}.Value`) };
      });
      return { id: text(o.Id, `${pa}.Id`), targets };
    });
    const shapes = elements.map((e) => {
      const m = mappings.find((x) => x.id === e.id);
      if (!m) {
        warn(`${at4}.Mappings`, `have no shape for element "${e.id}"; 0 is used`);
        return parameters.map(() => 0);
      }
      return parameters.map((p) => {
        const t = m.targets.find((x) => x.id === p.id);
        if (t) return t.value;
        warn(`${at4}.Mappings`, `"${e.id}" has no target for "${p.id}"; 0 is used`);
        return 0;
      });
    });
    const pp = `${at4}.PostProcessing`;
    const post = object(s.PostProcessing, pp);
    lint(post, pp, KEYS.post);
    const blendRatio = limited(
      number(post.BlendRatio, `${pp}.BlendRatio`),
      0,
      1,
      `${pp}.BlendRatio`
    );
    const smoothing = limited(
      integer(post.Smoothing, `${pp}.Smoothing`),
      1,
      100,
      `${pp}.Smoothing`
    );
    let sampleRate = number(post.SampleRate, `${pp}.SampleRate`);
    if (!(sampleRate > 0)) {
      warn(`${pp}.SampleRate`, `is ${sampleRate}; 60 is used`);
      sampleRate = 60;
    } else sampleRate = limited(sampleRate, 1, 120, `${pp}.SampleRate`);
    settings.push({
      index: i,
      id,
      name: name2,
      analysisType,
      useCase,
      usable,
      parameters,
      elements,
      shapes,
      blendRatio,
      smoothing,
      sampleRate
    });
  }
  return { label, version, settings, warnings };
}
function findMotionSyncSetting(file, ref) {
  return file.settings.find((s) => s.name === ref) ?? file.settings.find((s) => s.id === ref) ?? null;
}
function writeMotionSync(file, options = {}) {
  const n = (v, where) => {
    if (typeof v !== "number" || !Number.isFinite(v))
      throw new RangeError(`writeMotionSync: ${where} is ${v}, not a finite number`);
    return v;
  };
  const unique = (ids, where) => {
    const seen = /* @__PURE__ */ new Set();
    for (const id of ids) {
      if (seen.has(id))
        throw new RangeError(`writeMotionSync: ${where} has "${id}" twice; it would not read back`);
      seen.add(id);
    }
  };
  const json = {
    Version: n(file.version ?? 1, "version"),
    Meta: {
      SettingCount: file.settings.length,
      Dictionary: file.settings.map((s) => ({ Id: s.id, Name: s.name }))
    },
    Settings: file.settings.map((s, i) => {
      const at4 = `settings[${i}]`;
      unique(
        s.parameters.map((p) => p.id),
        `${at4}.parameters`
      );
      unique(
        s.elements.map((e) => e.id),
        `${at4}.elements`
      );
      if (s.shapes.length !== s.elements.length)
        throw new RangeError(
          `writeMotionSync: ${at4}.shapes has ${s.shapes.length} shapes for ${s.elements.length} elements`
        );
      return {
        Id: s.id,
        AnalysisType: s.analysisType,
        UseCase: s.useCase,
        CubismParameters: s.parameters.map((p, k) => ({
          Name: p.name,
          Id: p.id,
          Min: n(p.min, `${at4}.parameters[${k}].min`),
          Max: n(p.max, `${at4}.parameters[${k}].max`),
          Damper: n(p.damper, `${at4}.parameters[${k}].damper`),
          Smooth: n(p.smooth, `${at4}.parameters[${k}].smooth`)
        })),
        AudioParameters: s.elements.map((e, k) => ({
          Name: e.name,
          Id: e.id,
          Min: n(e.min, `${at4}.elements[${k}].min`),
          Max: n(e.max, `${at4}.elements[${k}].max`),
          Scale: n(e.scale, `${at4}.elements[${k}].scale`),
          Enabled: e.enabled === true
        })),
        Mappings: s.elements.map((e, k) => {
          const shape = s.shapes[k];
          if (shape.length !== s.parameters.length)
            throw new RangeError(
              `writeMotionSync: ${at4}.shapes[${k}] has ${shape.length} values for ${s.parameters.length} driven parameters`
            );
          return {
            Type: "Shape",
            Id: e.id,
            Targets: s.parameters.map((p, j) => ({
              Id: p.id,
              Value: n(shape[j], `${at4}.shapes[${k}][${j}]`)
            }))
          };
        }),
        PostProcessing: {
          BlendRatio: n(s.blendRatio, `${at4}.blendRatio`),
          Smoothing: n(s.smoothing, `${at4}.smoothing`),
          SampleRate: n(s.sampleRate, `${at4}.sampleRate`)
        }
      };
    })
  };
  return JSON.stringify(json, null, options.indent ?? "	");
}

// src/anim/motion-sync/voice-synth.ts
var VOWEL_FORMANTS = {
  A: [750, 1200, 2600],
  I: [300, 2300, 3e3],
  U: [350, 1350, 2400],
  E: [480, 1900, 2600],
  O: [480, 850, 2600]
};
var BANDWIDTHS = [60, 90, 120];
function synthesizeVoice(formantsAt, seconds, rate, options = {}) {
  const n = Math.max(0, Math.round(seconds * rate));
  const f0 = options.f0 ?? 120;
  const depth = options.vibrato ?? 0.03;
  const vrate = options.vibratoRate ?? 0.8;
  const scale = options.formantScale ?? 1;
  const leak = Math.exp(-2 * Math.PI * 77 / rate);
  const y = new Float64Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    phase += f0 * (1 + depth * Math.sin(2 * Math.PI * vrate * i / rate)) / rate;
    if (phase >= 1) {
      phase -= 1;
      y[i] = 1;
    }
  }
  let s1 = 0;
  let s2 = 0;
  let mean = 0;
  for (let i = 0; i < n; i++) {
    s1 = leak * s1 + y[i];
    s2 = leak * s2 + s1;
    y[i] = s2;
    mean += s2;
  }
  mean /= Math.max(1, n);
  for (let i = 0; i < n; i++) y[i] = y[i] - mean;
  const state = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    const formants = formantsAt(i / rate);
    let x = y[i];
    for (let k = 0; k < formants.length; k++) {
      const f = formants[k] * scale;
      if (!(f < rate / 2)) continue;
      const bw = BANDWIDTHS[k] ?? 120;
      const c = -Math.exp(-2 * Math.PI * bw / rate);
      const b = 2 * Math.exp(-Math.PI * bw / rate) * Math.cos(2 * Math.PI * f / rate);
      const v = (1 - b - c) * x + b * state[2 * k] + c * state[2 * k + 1];
      state[2 * k + 1] = state[2 * k];
      state[2 * k] = v;
      x = v;
    }
    y[i] = x;
  }
  const fade = Math.min(Math.round((options.fade ?? 0.02) * rate), Math.floor(n / 2));
  for (let i = 0; i < fade; i++) {
    const g2 = i / fade;
    y[i] = y[i] * g2;
    y[n - 1 - i] = y[n - 1 - i] * g2;
  }
  let sum = 0;
  for (let i = 0; i < n; i++) sum += y[i] * y[i];
  const rms = Math.sqrt(sum / Math.max(1, n));
  const target2 = 10 ** ((options.level ?? -18) / 20);
  const g = rms > 0 ? target2 / rms : 0;
  return Float32Array.from(y, (v) => v * g);
}
function synthesizeVowel(formants, seconds, rate, options = {}) {
  return synthesizeVoice(() => formants, seconds, rate, options);
}

// src/anim/motion-sync/analysis.ts
var ANALYSIS_RATE = 16e3;
var ANALYSIS_WINDOW = 512;
var MFCC_SIZE = 12;
var VOWELS = ["A", "I", "U", "E", "O"];
var KERNEL_STEPS = 1024;
var Resampler = class {
  constructor(inRate, outRate) {
    this.inRate = inRate;
    this.outRate = outRate;
    this.ratio = inRate / outRate;
    const c = Math.min(1, outRate / inRate);
    const half = Math.ceil(8 / c);
    this.half = half;
    this.kernel = Float64Array.from({ length: half * KERNEL_STEPS + 2 }, (_, i) => {
      const x = i / KERNEL_STEPS;
      if (x >= half + 1) return 0;
      const arg = Math.PI * x * c;
      const sinc = x === 0 ? 1 : Math.sin(arg) / arg;
      return c * sinc * (0.5 + 0.5 * Math.cos(Math.PI * x / (half + 1)));
    });
  }
  ratio;
  half;
  buffer = new Float64Array(0);
  /** Input index (into the whole stream) of buffer[0]. */
  bufferStart = 0;
  /** The next output sample's position in input samples. */
  next = 0;
  /** The kernel at offsets i / KERNEL_STEPS input samples, i = 0 … half·KERNEL_STEPS + 1. */
  kernel;
  push(input) {
    if (this.inRate === this.outRate) return Float32Array.from(input);
    const merged = new Float64Array(this.buffer.length + input.length);
    merged.set(this.buffer);
    for (let i = 0; i < input.length; i++) merged[this.buffer.length + i] = input[i];
    this.buffer = merged;
    const out = [];
    const end = this.bufferStart + merged.length;
    while (this.next + this.half < end) {
      out.push(this.sample(this.next));
      this.next += this.ratio;
    }
    this.trim();
    return Float32Array.from(out);
  }
  /** The rest of the stream, with zeros after its end. */
  flush() {
    const out = [];
    const end = this.bufferStart + this.buffer.length;
    while (this.next < end) {
      out.push(this.sample(this.next));
      this.next += this.ratio;
    }
    this.buffer = new Float64Array(0);
    this.bufferStart = Math.floor(this.next);
    return Float32Array.from(out);
  }
  sample(t) {
    const b = this.buffer;
    const kernel = this.kernel;
    const lo = Math.ceil(t - this.half);
    const hi = Math.floor(t + this.half);
    let s = 0;
    for (let n = lo; n <= hi; n++) {
      const i = n - this.bufferStart;
      if (i < 0 || i >= b.length) continue;
      const p = Math.abs(t - n) * KERNEL_STEPS;
      const j = Math.floor(p);
      const f = p - j;
      s += b[i] * (kernel[j] + (kernel[j + 1] - kernel[j]) * f);
    }
    return s;
  }
  trim() {
    const keep = Math.floor(this.next - this.half) - this.bufferStart;
    if (keep > 0) {
      this.buffer = this.buffer.slice(keep);
      this.bufferStart += keep;
    }
  }
};
function toAnalysisRate(channels, rate) {
  const frames = channels[0]?.length ?? 0;
  const mono = new Float64Array(frames);
  for (const ch of channels) for (let i = 0; i < frames; i++) mono[i] = mono[i] + ch[i];
  if (channels.length > 1) for (let i = 0; i < frames; i++) mono[i] = mono[i] / channels.length;
  if (rate === ANALYSIS_RATE) return Float32Array.from(mono);
  const r = new Resampler(rate, ANALYSIS_RATE);
  const a = r.push(mono);
  const b = r.flush();
  const out = new Float32Array(Math.round(frames * ANALYSIS_RATE / rate));
  out.set(a.subarray(0, out.length));
  out.set(b.subarray(0, Math.max(0, out.length - a.length)), a.length);
  return out;
}
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const xr = re[b] * cr - im[b] * ci;
        const xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] = re[a] + xr;
        im[a] = im[a] + xi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}
var HANN = Float64Array.from(
  { length: ANALYSIS_WINDOW },
  (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / ANALYSIS_WINDOW)
);
var BIN_HZ = ANALYSIS_RATE / ANALYSIS_WINDOW;
var mel = (f) => 2595 * Math.log10(1 + f / 700);
var melInverse = (m) => 700 * (10 ** (m / 2595) - 1);
var MEL_BANDS = 20;
var MEL_FILTERS = (() => {
  const lo = mel(100);
  const hi = mel(4e3);
  const edges = Array.from(
    { length: MEL_BANDS + 2 },
    (_, i) => melInverse(lo + (hi - lo) * i / (MEL_BANDS + 1))
  );
  return Array.from({ length: MEL_BANDS }, (_, m) => {
    const w = new Float64Array(ANALYSIS_WINDOW / 2 + 1);
    const [a, b, c] = [edges[m], edges[m + 1], edges[m + 2]];
    for (let k = 0; k < w.length; k++) {
      const f = k * BIN_HZ;
      if (f > a && f < c) w[k] = f <= b ? (f - a) / (b - a) : (c - f) / (c - b);
    }
    return w;
  });
})();
var DCT = Array.from(
  { length: MFCC_SIZE },
  (_, i) => Float64Array.from(
    { length: MEL_BANDS },
    (_2, m) => Math.cos(Math.PI * (i + 1) * (m + 0.5) / MEL_BANDS) * Math.sqrt(2 / MEL_BANDS)
  )
);
var LAG_MIN = Math.round(3e-3 * ANALYSIS_RATE);
var LAG_MAX = Math.floor(ANALYSIS_RATE / 60);
function windowAt(signal, start) {
  const N = ANALYSIS_WINDOW;
  const x = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const j = start + i;
    x[i] = j >= 0 && j < signal.length ? signal[j] : 0;
  }
  let mean = 0;
  for (let i = 0; i < N; i++) mean += x[i];
  mean /= N;
  let sum = 0;
  for (let i = 0; i < N; i++) {
    x[i] = x[i] - mean;
    sum += x[i] * x[i];
  }
  const rms = Math.sqrt(sum / N);
  return { x, level: rms > 0 ? 20 * Math.log10(rms) : -Infinity };
}
function periodicityOf(x) {
  const N = x.length;
  const y = new Float64Array(N);
  for (let i = 0; i < N; i++) y[i] = x[i] - 0.5 * (i > 0 ? x[i - 1] : 0);
  const re = new Float64Array(2 * N);
  const im = new Float64Array(2 * N);
  re.set(y);
  fft(re, im);
  for (let k = 0; k < 2 * N; k++) {
    re[k] = re[k] * re[k] + im[k] * im[k];
    im[k] = 0;
  }
  fft(re, im);
  const energy = new Float64Array(N + 1);
  for (let i = 0; i < N; i++) energy[i + 1] = energy[i] + y[i] * y[i];
  let best = 0;
  for (let lag = LAG_MIN; lag <= LAG_MAX; lag++) {
    const head = energy[N - lag];
    const tail = energy[N] - energy[lag];
    if (!(head > 0 && tail > 0)) continue;
    const c = re[lag] / (2 * N) / Math.sqrt(head * tail);
    if (c > best) best = c;
  }
  return Math.min(1, best);
}
function windowFeatures(signal, start) {
  const N = ANALYSIS_WINDOW;
  const { x, level } = windowAt(signal, start);
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  for (let i = 0; i < N; i++) re[i] = (x[i] - 0.97 * (i > 0 ? x[i - 1] : 0)) * HANN[i];
  fft(re, im);
  const power = new Float64Array(N / 2 + 1);
  for (let k = 0; k < power.length; k++) power[k] = re[k] * re[k] + im[k] * im[k];
  const band = (lo, hi) => {
    let e = 0;
    for (let k = Math.ceil(lo / BIN_HZ); k <= Math.floor(hi / BIN_HZ); k++) e += power[k];
    return e;
  };
  const total = band(80, 3500);
  const share = (lo, hi) => total > 0 ? band(lo, hi) / total : 0;
  const spectrum = Float64Array.from(MEL_FILTERS, (w) => {
    let e = 0;
    for (let k = 0; k < w.length; k++) e += w[k] * power[k];
    return e;
  });
  return {
    level,
    bands: [share(250, 1e3), share(1e3, 2e3), share(2e3, 3500)],
    spectrum,
    periodicity: Number.isFinite(level) ? periodicityOf(x) : 0
  };
}
var NOISE_PERIODICITY = 0.3;
var VOICED_PERIODICITY = 0.6;
function voicingOf(p) {
  return Math.min(
    1,
    Math.max(0, (p - NOISE_PERIODICITY) / (VOICED_PERIODICITY - NOISE_PERIODICITY))
  );
}
function percentile(values, q2) {
  const sorted = Float64Array.from(values).sort();
  return sorted[Math.min(sorted.length - 1, Math.floor(q2 * sorted.length))];
}
var SPECTRUM_RANGE = 40;
var NOISE_MARGIN = 2;
function relativeSpectrum(spectrum, noise) {
  const clean = Float64Array.from(
    { length: MEL_BANDS },
    (_, m) => Math.max(0, spectrum[m] - (noise ? noise[m] : 0))
  );
  let top = 0;
  for (let m = 0; m < MEL_BANDS; m++) top = Math.max(top, clean[m]);
  const db = new Float64Array(MEL_BANDS).fill(-SPECTRUM_RANGE);
  const mask = new Float64Array(MEL_BANDS).fill(-SPECTRUM_RANGE);
  if (!(top > 0)) return { db, mask };
  for (let m = 0; m < MEL_BANDS; m++) {
    if (noise && noise[m] > 0)
      mask[m] = Math.max(-SPECTRUM_RANGE, 10 * Math.log10(NOISE_MARGIN * noise[m] / top));
    db[m] = clean[m] > 0 ? Math.max(mask[m], 10 * Math.log10(clean[m] / top)) : mask[m];
  }
  return { db, mask };
}
function maskedDistance(db, mask, template) {
  const diff = new Float64Array(MEL_BANDS);
  for (let m = 0; m < MEL_BANDS; m++) diff[m] = db[m] - Math.max(template[m], mask[m]);
  let s = 0;
  for (const row of DCT) {
    let c = 0;
    for (let m = 0; m < MEL_BANDS; m++) c += row[m] * diff[m];
    s += c * c;
  }
  return Math.sqrt(s);
}
function soundStatistics(signal, gate = -50) {
  const levels = [];
  const unvoiced = [];
  const hop = Math.round(0.02 * ANALYSIS_RATE);
  for (let s = 0; s + ANALYSIS_WINDOW <= signal.length; s += hop) {
    const f = windowFeatures(signal, s);
    const v = voicingOf(f.periodicity);
    if (f.level >= gate && v >= 0.5) levels.push(f.level);
    if (v < 0.5) unvoiced.push(f.spectrum);
  }
  return {
    reference: levels.length >= 5 ? percentile(levels, 0.7) : null,
    noise: unvoiced.length >= 10 ? bandPercentile(unvoiced, 0.1) : null
  };
}
function bandPercentile(spectra, q2) {
  return Float64Array.from(
    { length: MEL_BANDS },
    (_, m) => percentile(
      spectra.map((s) => s[m]),
      q2
    )
  );
}
var NOISE_HISTORY = 300;
var NoiseTracker = class {
  history = [];
  value = null;
  pending = 0;
  push(spectrum) {
    this.history.push(spectrum);
    if (this.history.length > NOISE_HISTORY) this.history.shift();
    if (this.history.length >= 10 && (this.value === null || ++this.pending >= 5)) {
      this.value = bandPercentile(this.history, 0.1);
      this.pending = 0;
    }
  }
  get noise() {
    return this.value;
  }
  reset() {
    this.history = [];
    this.value = null;
    this.pending = 0;
  }
};
var NEUTRAL_VOICES = [
  [105, 0.97],
  [150, 1.06],
  [205, 1.16],
  [270, 1.26]
];
var neutralProfile = null;
function neutralVoiceProfile() {
  if (neutralProfile) return neutralProfile;
  const templates = {};
  for (const [f0, formantScale] of NEUTRAL_VOICES) {
    const cal = new VoiceCalibration();
    for (const v of VOWELS)
      cal.add(
        v,
        [synthesizeVowel(VOWEL_FORMANTS[v], 0.6, ANALYSIS_RATE, { f0, formantScale })],
        ANALYSIS_RATE
      );
    for (const [v, list] of Object.entries(cal.profile().templates))
      (templates[v] ??= []).push(...list);
  }
  neutralProfile = {
    format: "mochi2d-voice-profile",
    version: 1,
    name: "neutral synthetic voice",
    templates,
    voicedLevel: -26,
    floorLevel: null
  };
  return neutralProfile;
}
var VoiceCalibration = class {
  constructor(name2 = "voice") {
    this.name = name2;
  }
  frames = /* @__PURE__ */ new Map();
  levels = [];
  floor = null;
  /**
   * Adds a recording of `element` (a vowel, or "Silence" for the room's
   * noise): its channels at `rate` Hz, analyzed every 10 ms. For a vowel,
   * only voiced windows louder than −45 dBFS count. Returns how many
   * windows were used.
   */
  add(element, channels, rate) {
    const signal = toAnalysisRate(channels, rate);
    const hop = ANALYSIS_RATE / 100;
    const quiet = [];
    const levels = [];
    let used = 0;
    for (let s = 0; s + ANALYSIS_WINDOW <= signal.length; s += hop) {
      const f = windowFeatures(signal, s);
      if (element === "Silence") {
        if (Number.isFinite(f.level)) levels.push(f.level);
        quiet.push(f.spectrum);
        used++;
        continue;
      }
      if (!(f.level > -45) || voicingOf(f.periodicity) < 0.5) continue;
      const list = this.frames.get(element) ?? [];
      list.push(f.spectrum);
      this.frames.set(element, list);
      this.levels.push(f.level);
      used++;
    }
    if (element === "Silence" && quiet.length)
      this.floor = {
        level: levels.length ? percentile(levels, 0.5) : -Infinity,
        spectrum: bandPercentile(quiet, 0.5)
      };
    return used;
  }
  /** The vowels recorded so far. */
  get recorded() {
    return VOWELS.filter((v) => (this.frames.get(v)?.length ?? 0) > 0);
  }
  /**
   * The profile: each vowel's mean spectrum (relative dB, the room's noise
   * subtracted when Silence was recorded), the voiced level and the floor.
   */
  profile() {
    const templates = {};
    const noise = this.floor?.spectrum ?? null;
    for (const [v, list] of this.frames) {
      const mean = new Array(MEL_BANDS).fill(0);
      for (const f of list) {
        const { db } = relativeSpectrum(f, noise);
        for (let m = 0; m < MEL_BANDS; m++) mean[m] += db[m] / list.length;
      }
      templates[v] = [mean];
    }
    const floor = this.floor?.level ?? null;
    return {
      format: "mochi2d-voice-profile",
      version: 1,
      name: this.name,
      templates,
      voicedLevel: this.levels.length ? percentile(this.levels, 0.7) : -26,
      floorLevel: floor !== null && Number.isFinite(floor) ? floor : null
    };
  }
};
function voiceProfileFromJson(json) {
  const o = json;
  if (!o || o.format !== "mochi2d-voice-profile" || o.version !== 1)
    throw new TypeError("not a Mochi2D voice profile (format mochi2d-voice-profile, version 1)");
  const templates = {};
  for (const v of VOWELS) {
    const list = o.templates?.[v];
    if (list === void 0) continue;
    if (!Array.isArray(list) || !list.every(
      (t) => Array.isArray(t) && t.length === MEL_BANDS && t.every((x) => Number.isFinite(x))
    ))
      throw new TypeError(
        `voice profile: templates.${v} must hold spectra of ${MEL_BANDS} numbers`
      );
    templates[v] = list.map((t) => [...t]);
  }
  if (!Number.isFinite(o.voicedLevel))
    throw new TypeError("voice profile: voicedLevel must be a number");
  const floor = o.floorLevel ?? null;
  if (floor !== null && !Number.isFinite(floor))
    throw new TypeError("voice profile: floorLevel must be a number or null");
  return {
    format: "mochi2d-voice-profile",
    version: 1,
    name: typeof o.name === "string" ? o.name : "voice",
    templates,
    voicedLevel: o.voicedLevel,
    floorLevel: floor
  };
}
var RECENT = 300;
var VowelAnalyzer = class {
  /** The gate given, or null for the default. */
  gateOption;
  hangover;
  /** A fixed reference level, dBFS, or null to follow the input. */
  reference = null;
  /** A fixed noise per band, or null to follow the input. */
  noise = null;
  profileValue;
  templates = [];
  sigma = 1;
  /** Seconds since the level was last above the gate. */
  sinceVoiced = Infinity;
  lastVowels = new Float64Array(VOWELS.length);
  lastOpen = 0;
  recent = [];
  tracker = new NoiseTracker();
  constructor(options = {}) {
    this.gateOption = options.gate ?? null;
    this.hangover = options.hangover ?? 0.04;
    this.profile = options.profile ?? null;
  }
  /** The gate in use, dBFS. */
  get gate() {
    if (this.gateOption !== null) return this.gateOption;
    const floor = this.profileValue.floorLevel;
    return floor === null ? -50 : Math.max(-50, floor + 6);
  }
  /** The reference level in use, dBFS. */
  get referenceLevel() {
    if (this.reference !== null) return this.reference;
    return this.recent.length >= 30 ? percentile(this.recent, 0.7) : this.profileValue.voicedLevel;
  }
  /** The voice profile in use (null: the neutral synthetic voice). */
  get profile() {
    return this.profileValue;
  }
  set profile(p) {
    this.profileValue = p ?? neutralVoiceProfile();
    this.templates = [];
    VOWELS.forEach((v, i) => {
      for (const t of this.profileValue.templates[v] ?? []) this.templates.push({ vowel: i, t });
    });
    const open = new Float64Array(MEL_BANDS).fill(-SPECTRUM_RANGE);
    const d = [];
    for (let i = 0; i < this.templates.length; i++)
      for (let j = i + 1; j < this.templates.length; j++)
        if (this.templates[i].vowel !== this.templates[j].vowel)
          d.push(
            maskedDistance(Float64Array.from(this.templates[i].t), open, this.templates[j].t)
          );
    this.sigma = d.length ? Math.max(1e-6, 0.4 * percentile(d, 0.5)) : 1;
  }
  /** Forgets the hangover and what was followed of the input. */
  reset() {
    this.sinceVoiced = Infinity;
    this.lastVowels.fill(0);
    this.lastOpen = 0;
    this.recent = [];
    this.tracker.reset();
  }
  /** Analyzes the window of `signal` at `start`, `dt` seconds after the previous analysis. */
  analyze(signal, start, dt) {
    const features = windowFeatures(signal, start);
    const raw = new Float64Array(MOTION_SYNC_ELEMENTS.length);
    const level = features.level;
    const gate = this.gate;
    const loud = level >= gate;
    this.sinceVoiced = loud ? 0 : this.sinceVoiced + Math.max(0, dt);
    const voicing = loud ? voicingOf(features.periodicity) : 0;
    if (this.noise === null && voicing < 0.5) this.tracker.push(features.spectrum);
    if (!loud && this.sinceVoiced > this.hangover || this.templates.length === 0) {
      raw[0] = 1;
      return { raw, level, silent: true, voicing, open: 0, features };
    }
    let vowels = this.lastVowels;
    let open = this.lastOpen;
    if (loud) {
      vowels = new Float64Array(VOWELS.length);
      const { db, mask } = relativeSpectrum(features.spectrum, this.noise ?? this.tracker.noise);
      const s2 = 2 * this.sigma * this.sigma;
      for (const { vowel, t } of this.templates) {
        const d = maskedDistance(db, mask, t);
        vowels[vowel] = Math.max(vowels[vowel], Math.exp(-(d * d) / s2));
      }
      const sum = vowels.reduce((a, b) => a + b, 0);
      if (sum > 0) for (let i = 0; i < vowels.length; i++) vowels[i] = vowels[i] / sum;
      else {
        let best = 0;
        let bestD = Infinity;
        for (const { vowel, t } of this.templates) {
          const d = maskedDistance(db, mask, t);
          if (d < bestD) [best, bestD] = [vowel, d];
        }
        vowels[best] = 1;
      }
      if (voicing >= 0.5) {
        this.recent.push(level);
        if (this.recent.length > RECENT) this.recent.shift();
      }
      const full = Math.max(gate + 6, this.referenceLevel - 6);
      open = Math.min(1, Math.max(0, (level - gate) / (full - gate))) * voicing;
      this.lastVowels = vowels;
      this.lastOpen = open;
    }
    raw[0] = 1 - open;
    for (let i = 0; i < VOWELS.length; i++) raw[i + 1] = open * vowels[i];
    return { raw, level, silent: false, voicing, open, features };
  }
};

// src/anim/motion-sync/parameter-filter.ts
var ParameterFilter = class {
  constructor(smooth, damper, smoothing = true) {
    this.smooth = smooth;
    this.damper = damper;
    this.smoothing = smoothing;
    this.smoothed = new Float64Array(smooth.length);
    this.output = new Float64Array(smooth.length);
  }
  /** Smoothed values S_k. */
  smoothed;
  /** Output values D_k. */
  output;
  /** S_k = D_k = values[k]. */
  reset(values) {
    for (let k = 0; k < this.smoothed.length; k++) {
      this.smoothed[k] = values[k];
      this.output[k] = values[k];
    }
  }
  /** One analysis result. */
  step(y) {
    const S = this.smoothed;
    const D = this.output;
    for (let k = 0; k < S.length; k++) {
      const v = y[k];
      if (Number.isNaN(v)) continue;
      const w = this.smooth[k];
      S[k] = this.smoothing ? ((100 - w) * v + w * S[k]) / 100 : v;
      if (!(Math.abs(S[k] - D[k]) < this.damper[k])) D[k] = S[k];
    }
  }
};
var TickClock = class {
  constructor(sampleRate) {
    this.sampleRate = sampleRate;
  }
  /** The accumulated time T, seconds. */
  time = 0;
  /** Advances by one frame; true when this frame analyzes. */
  advance(dt) {
    this.time += dt > 0 ? dt : 0;
    const h = 1 / this.sampleRate;
    if (this.time < h) return false;
    this.time %= h;
    return true;
  }
};

// src/anim/motion-sync/driver.ts
var SILENCE = 0;
var SettingEngine = class {
  constructor(setting) {
    this.setting = setting;
    const P = setting.parameters.length;
    this.weights = new Float64Array(setting.elements.length);
    this.values = new Float64Array(P);
    this.slot = Int32Array.from(
      setting.elements,
      (e) => e.known ? MOTION_SYNC_ELEMENTS.indexOf(e.id) : -1
    );
    this.span = Float64Array.from({ length: P }, (_, k) => {
      let lo = Infinity;
      let hi = -Infinity;
      for (const s of setting.shapes) {
        lo = Math.min(lo, s[k]);
        hi = Math.max(hi, s[k]);
      }
      return hi > lo ? hi - lo : 0;
    });
    const silence = setting.elements.findIndex((e) => e.id === "Silence");
    this.rest = Float64Array.from(
      { length: P },
      (_, k) => silence >= 0 ? setting.shapes[silence][k] : 0
    );
  }
  /** Element weights p_e (after normalization), in the setting's element order. */
  weights;
  /** Engine outputs y_k. */
  values;
  started = false;
  span;
  rest;
  slot;
  /** Forgets the smoothing state: the next step starts from its own shape. */
  reset() {
    this.started = false;
  }
  /** One tick of `dt` seconds with the analysis `a`. */
  step(a, dt) {
    const s = this.setting;
    const E = s.elements.length;
    const p = this.weights;
    let sum = 0;
    for (let e = 0; e < E; e++) {
      const el = s.elements[e];
      const slot = this.slot[e];
      let r = slot < 0 || !el.enabled ? 0 : a.silent ? slot === SILENCE ? 1 : 0 : a.raw[slot];
      r *= el.scale;
      p[e] = r;
      sum += r;
    }
    if (sum > 0) for (let e = 0; e < E; e++) p[e] = p[e] / sum;
    else for (let e = 0; e < E; e++) p[e] = s.elements[e].id === "Silence" ? 1 : 0;
    let best = -1;
    for (let e = 0; e < E; e++) if (best < 0 || p[e] > p[best]) best = e;
    const br = s.blendRatio;
    for (let k = 0; k < s.parameters.length; k++) {
      let v = 0;
      for (let e = 0; e < E; e++) {
        const q2 = br * p[e] + (e === best ? 1 - br : 0);
        v += q2 * s.shapes[e][k];
      }
      if (!this.started) {
        this.values[k] = v;
        continue;
      }
      const u = this.values[k];
      const x = (s.smoothing - 1) / 99;
      const attack = 0.02 * 25 ** x;
      const release = 1.5 * attack;
      const rest = this.rest[k];
      const opening = Math.abs(v - rest) > Math.abs(u - rest);
      const limit = this.span[k] * (Math.max(0, dt) / (opening ? attack : release));
      this.values[k] = u + Math.min(limit, Math.max(-limit, v - u));
    }
    this.started = true;
  }
};
var signals = /* @__PURE__ */ new WeakMap();
var MotionSyncDriver = class {
  constructor(file, values, options = {}) {
    this.file = file;
    this.values = values;
    this.options = options;
    this.profile = options.profile ?? null;
  }
  states = /* @__PURE__ */ new Map();
  bound = null;
  binding = null;
  /** Seconds of silence fed since the sound ended, or −1 while it plays. */
  settling = -1;
  latest = null;
  listeners = /* @__PURE__ */ new Set();
  /** Warnings from resolving settings against the model. */
  warnings = [];
  /** Source samples of the bound sound consumed so far (sample accounting). */
  consumed = 0;
  profile;
  /** The setting that writes, or null. */
  get setting() {
    return this.bound?.setting ?? null;
  }
  /** The bound setting's driven parameter IDs (for lip sync to leave alone). */
  get drivenIds() {
    return this.bound?.setting.parameters.map((p) => p.id) ?? [];
  }
  /** The latest tick of the bound setting, or null before its first. */
  get tick() {
    return this.latest;
  }
  /** Calls `listener` after every tick; returns a function that removes it. */
  onTick(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  /** Sets the voice profile of every setting's analysis (null: the neutral voice). */
  setProfile(profile) {
    this.profile = profile;
    for (const s of this.states.values()) s.analyzer.profile = profile;
  }
  state(setting) {
    let st = this.states.get(setting.index);
    if (st) return st;
    const v = this.values;
    const targets = Int32Array.from(setting.parameters, (p) => {
      const i = v.index(p.id);
      if (i < 0)
        this.warnings.push(
          `${this.file.label}: "${setting.name || setting.id}" drives ${p.id}, which the model lacks; it is not written`
        );
      else if (p.min !== v.min[i] || p.max !== v.max[i])
        this.warnings.push(
          `${this.file.label}: "${setting.name || setting.id}" gives ${p.id} the range [${p.min}, ${p.max}], the model [${v.min[i]}, ${v.max[i]}]; driven anyway`
        );
      return i;
    });
    const analyzerOptions = { profile: this.profile };
    if (this.options.gate !== void 0) analyzerOptions.gate = this.options.gate;
    if (this.options.hangover !== void 0) analyzerOptions.hangover = this.options.hangover;
    st = {
      setting,
      targets,
      clock: new TickClock(setting.sampleRate),
      engine: new SettingEngine(setting),
      filter: new ParameterFilter(
        Float64Array.from(setting.parameters, (p) => p.smooth),
        Float64Array.from(setting.parameters, (p) => p.damper),
        this.options.fileSmoothing ?? false
      ),
      analyzer: new VowelAnalyzer(analyzerOptions),
      hasResult: false,
      fresh: true,
      sinceTick: 0
    };
    this.states.set(setting.index, st);
    return st;
  }
  bind(setting) {
    if (!setting.usable) return null;
    const st = this.state(setting);
    if (this.bound !== st) {
      st.fresh = true;
      st.hasResult = false;
      st.clock.time = 0;
      st.sinceTick = 0;
      st.engine.reset();
      st.analyzer.reset();
    }
    this.bound = st;
    this.settling = -1;
    this.latest = null;
    return st;
  }
  /**
   * Binds a decoded sound to `setting`, from its start. `clock` gives the
   * playback position (an audio clock); without one, the position is the
   * sum of the frames' steps. Returns false for an unusable setting.
   */
  playSound(setting, sound, clock = null) {
    const st = this.bind(setting);
    if (!st) return false;
    let cached = signals.get(sound);
    if (!cached) {
      cached = { signal: toAnalysisRate(sound.channels, sound.sampleRate), statistics: /* @__PURE__ */ new Map() };
      signals.set(sound, cached);
    }
    const { signal } = cached;
    const gate = st.analyzer.gate;
    let stats = cached.statistics.get(gate);
    if (!stats) {
      stats = soundStatistics(signal, gate);
      cached.statistics.set(gate, stats);
    }
    st.analyzer.reference = stats.reference;
    st.analyzer.noise = stats.noise;
    this.binding = {
      kind: "sound",
      sound,
      signal,
      sourceRate: sound.sampleRate,
      sourceFrames: sound.channels[0]?.length ?? 0,
      clock,
      time: 0,
      consumed: 0,
      fade: null
    };
    this.consumed = 0;
    return true;
  }
  /** Binds a live input to `setting`. Returns false for an unusable setting. */
  setInput(setting, input) {
    const st = this.bind(setting);
    if (!st) return false;
    st.analyzer.reference = null;
    st.analyzer.noise = null;
    this.binding = {
      kind: "live",
      input,
      resampler: input.sampleRate === ANALYSIS_RATE ? null : new Resampler(input.sampleRate, ANALYSIS_RATE),
      recent: new Float32Array(ANALYSIS_WINDOW),
      time: 0
    };
    return true;
  }
  /** The sound or live input bound, or null. */
  get source() {
    const b = this.binding;
    return b ? b.kind === "sound" ? b.sound : b.input : null;
  }
  /** A sound is bound and playing (not yet settling). */
  get playing() {
    return this.binding !== null && this.settling < 0;
  }
  /**
   * Ends the sound or input: the setting is fed silence until it settles, and
   * then stops writing. With `fade` > 0, a sound fades out over that many
   * seconds first.
   */
  stop(fade = 0) {
    const b = this.binding;
    if (!b) return;
    if (b.kind === "sound" && fade > 0 && this.settling < 0) {
      b.fade = { from: b.time, seconds: fade };
      return;
    }
    if (this.settling < 0) this.settling = 0;
  }
  /** Stops writing at once. */
  clear() {
    this.binding = null;
    this.bound = null;
    this.settling = -1;
    this.latest = null;
  }
  /** One frame of step `dt`: audio, tick, analysis, engine, filter, write. */
  frame(dt) {
    const st = this.bound;
    const b = this.binding;
    if (!st || !b) return;
    const v = this.values;
    if (st.fresh) {
      st.filter.reset(Array.from(st.targets, (i) => i >= 0 ? v.values[i] : 0));
      st.fresh = false;
    }
    const step = dt > 0 ? dt : 0;
    let signal = b.kind === "sound" ? b.signal : b.recent;
    let start = 0;
    let gain = 1;
    if (b.kind === "sound") {
      const before = b.time;
      const position = b.clock?.() ?? null;
      b.time = position === null ? b.time + step : Math.max(b.time, position);
      const was = Math.min(b.sourceFrames, Math.round(before * b.sourceRate));
      const now = Math.min(b.sourceFrames, Math.round(b.time * b.sourceRate));
      b.consumed += now - was;
      this.consumed = b.consumed;
      if (b.fade) gain = Math.max(0, 1 - (b.time - b.fade.from) / b.fade.seconds);
      if (this.settling < 0 && (now >= b.sourceFrames || gain <= 0)) this.settling = 0;
      start = Math.round(b.time * ANALYSIS_RATE) - ANALYSIS_WINDOW / 2;
    } else {
      const fresh = b.input.read();
      const add2 = b.resampler ? b.resampler.push(fresh) : Float32Array.from(fresh);
      b.time += fresh.length / b.input.sampleRate;
      if (add2.length >= ANALYSIS_WINDOW) b.recent = add2.slice(add2.length - ANALYSIS_WINDOW);
      else if (add2.length > 0) {
        const r = new Float32Array(ANALYSIS_WINDOW);
        r.set(b.recent.subarray(add2.length));
        r.set(add2, ANALYSIS_WINDOW - add2.length);
        b.recent = r;
      }
      signal = b.recent;
    }
    if (this.settling >= 0) {
      this.settling += step;
      signal = SILENT;
      start = 0;
      gain = 1;
    }
    st.sinceTick += step;
    if (st.clock.advance(dt)) {
      const h = st.sinceTick;
      st.sinceTick = 0;
      const a = st.analyzer.analyze(signal, start, h);
      if (gain < 1) {
        a.level += 20 * Math.log10(gain);
        if (!(a.level >= st.analyzer.gate)) {
          a.silent = true;
          a.raw.fill(0);
          a.raw[SILENCE] = 1;
        }
      }
      st.engine.step(a, h);
      st.filter.step(st.engine.values);
      st.hasResult = true;
      this.report(st, a, b);
    }
    if (st.hasResult)
      st.targets.forEach((i, k) => {
        const d = st.filter.output[k];
        if (i >= 0 && !Number.isNaN(d)) v.setAt(i, d);
      });
    if (this.settling >= 0 && this.settled(st)) this.clear();
  }
  /** Every parameter within its Damper of the Silence shape, or the settle time is up. */
  settled(st) {
    if (this.settling >= (this.options.settleTime ?? 0.5)) return true;
    const s = st.setting;
    const silence = s.elements.findIndex((e) => e.id === "Silence");
    return s.parameters.every((p, k) => {
      const rest = silence >= 0 ? s.shapes[silence][k] : 0;
      return Math.abs(st.filter.output[k] - rest) <= p.damper;
    });
  }
  report(st, a, b) {
    const weights = Object.fromEntries(
      MOTION_SYNC_ELEMENTS.map((e) => [e, 0])
    );
    st.setting.elements.forEach((e, i) => {
      if (e.known) weights[e.id] += st.engine.weights[i];
    });
    const values = {};
    st.setting.parameters.forEach((p, k) => values[p.id] = st.filter.output[k]);
    this.latest = {
      setting: { name: st.setting.name, id: st.setting.id },
      source: b.kind,
      level: a.level,
      silent: a.silent,
      weights,
      values,
      time: b.time
    };
    for (const l of this.listeners) l(this.latest);
  }
};
var SILENT = new Float32Array(ANALYSIS_WINDOW);

// src/anim/animator.ts
var Animator = class {
  constructor(model, settings, assets = {}, options = {}) {
    this.model = model;
    this.settings = settings;
    const v = this.values = new AnimationValues(model);
    v.wrap = options.wrap ?? false;
    this.random = options.random ?? Math.random;
    const groupMotion = options.groupMotion;
    this.idleMotion = options.idleList?.motion ?? ((index) => groupMotion?.("Idle", index) ?? null);
    this.onIdleStart = options.onIdleStart;
    const blink = parameterGroupIds(settings, "EyeBlink");
    const lip = parameterGroupIds(settings, "LipSync");
    this.motions = new MotionQueue({ eyeBlink: blink, lipSync: lip });
    this.eyeBlink = blink.length > 0 ? new EyeBlink(blink, () => this.draw(), { ...REFERENCE_EYE_BLINK, ...options.eyeBlink }) : null;
    this.breath = new Breath(options.breath ?? REFERENCE_BREATH);
    this.look = new Look(options.look ?? REFERENCE_LOOK);
    this.lipSync = lip.length > 0 ? new LipSync(lip) : null;
    this.physics = assets.physics ? new PhysicsRig(assets.physics, v) : null;
    if (this.physics) {
      if (options.gravity) this.physics.gravity = options.gravity;
      if (options.wind) this.physics.wind = options.wind;
      if (options.settle) this.physics.settle();
    }
    this.poseRig = assets.pose ? new PoseRig(assets.pose, v) : null;
    const { beforePhysics, ...syncOptions } = options.motionSync ?? {};
    this.motionSync = assets.motionSync ? new MotionSyncDriver(assets.motionSync, v, syncOptions) : null;
    this.motionSyncBeforePhysics = beforePhysics === true;
    this.idleListCount = options.idleList?.count;
    this.enabled = {
      idle: this.idleCount > 0,
      eyeBlink: this.eyeBlink !== null,
      expressions: true,
      look: true,
      breath: true,
      physics: this.physics !== null,
      lipSync: this.lipSync !== null,
      pose: this.poseRig !== null,
      motionSync: this.motionSync !== null
    };
  }
  values;
  motions;
  expressions = new ExpressionQueue();
  /** Expressions added on top of the queue, several at once (not reference behavior). */
  expressionLayers = new ExpressionLayers();
  eyeBlink;
  breath;
  look;
  physics;
  lipSync;
  poseRig;
  /** Motion sync, when the model has a motion-sync file. */
  motionSync;
  motionSyncBeforePhysics;
  enabled;
  /** The `idleList` option's count, if given. */
  idleListCount;
  random;
  idleMotion;
  onIdleStart;
  /** The pose, when the model has a pose file (or one was set, {@link setPose}). */
  get pose() {
    return this.poseRig;
  }
  /**
   * Replaces the pose with `file`'s (null: no pose), for an editor that
   * changes it. The new pose sets the parts up on its first frame, as at
   * load; turning the pose effect on stays the caller's choice.
   */
  setPose(file) {
    this.poseRig = file ? new PoseRig(file, this.values) : null;
  }
  /**
   * Number of motions idle playback picks from: the settings' `Idle` group
   * as it is now (an editor may change the settings' motions), or the
   * `idleList` option's count.
   */
  get idleCount() {
    return this.idleListCount ?? this.settings.motions.find((g) => g.group === "Idle")?.entries.length ?? 0;
  }
  draw() {
    const r = this.random();
    if (!(r >= 0 && r < 1)) throw new RangeError(`random draw ${r} is not in [0, 1)`);
    return r;
  }
  // ------------------------------------------------------------- commands
  /** Starts a motion (3l.4); its sound starts too when the start is accepted. */
  startMotion(resolved, opts = {}) {
    const start = { ...opts };
    if (start.fadeIn === void 0 && resolved.fadeIn !== void 0) start.fadeIn = resolved.fadeIn;
    if (start.fadeOut === void 0 && resolved.fadeOut !== void 0)
      start.fadeOut = resolved.fadeOut;
    const accepted = this.motions.start(resolved.motion, start);
    if (accepted && resolved.sound !== void 0) this.startSound(resolved.sound);
    return accepted;
  }
  startExpression(expression) {
    this.expressions.start(expression);
  }
  setLookTarget(x, y) {
    this.look.setTarget(x, y);
  }
  /** Starts lip sync on a sound; null (a file that could not be loaded) stops it. */
  startSound(sound) {
    this.lipSync?.start(sound);
  }
  /**
   * Adds a live lip-sync input (a microphone; not reference behavior), or
   * removes it with null. Returns false when there is no lip sync.
   */
  setLiveLipSync(source, mix = "add") {
    if (!this.lipSync) return false;
    this.lipSync.setLive(source, mix);
    return true;
  }
  setPartOpacity(id, value) {
    this.values.setPartOpacity(id, value);
  }
  stopMotions() {
    this.motions.stopAll();
  }
  /**
   * An application edit of a parameter's base value (a viewer slider): it is
   * saved, so it persists like a motion's result, and effects apply on top.
   */
  setBaseParameter(index, value) {
    const v = this.values;
    v.setAt(index, value);
    v.saved[index] = v.values[index];
  }
  // ---------------------------------------------------------------- frame
  /** One frame of the procedure of 3j (steps 1–4), with step Δ. */
  frame(dt) {
    const v = this.values;
    const on = this.enabled;
    v.restore();
    let motionUpdated = false;
    let events = [];
    if (this.motions.empty) {
      if (on.idle && this.idleCount > 0) {
        const index = Math.floor(this.draw() * this.idleCount);
        const resolved = this.idleMotion(index);
        const started = resolved ? this.startMotion(resolved, { priority: 1 }) : false;
        this.onIdleStart?.(index, started);
      }
    } else {
      events = this.motions.advance(dt, v);
      motionUpdated = true;
    }
    v.save();
    if (this.eyeBlink && on.eyeBlink && (!motionUpdated || this.motions.blinkAllowed))
      this.eyeBlink.frame(dt, v);
    if (on.expressions) {
      this.expressions.advance(dt, v);
      this.expressionLayers.advance(dt, v);
    }
    if (on.look) this.look.frame(dt, v);
    if (on.breath) this.breath.frame(dt, v);
    const sync = this.motionSync && on.motionSync ? this.motionSync : null;
    if (sync && this.motionSyncBeforePhysics) sync.frame(dt);
    if (this.physics && on.physics) this.physics.frame(dt);
    let lipSync = null;
    if (this.lipSync && on.lipSync) {
      const driven = sync?.setting ? new Set(sync.drivenIds) : void 0;
      this.lipSync.frame(dt, v, driven);
      lipSync = this.lipSync.value;
    }
    if (sync && !this.motionSyncBeforePhysics) sync.frame(dt);
    if (this.poseRig && on.pose) this.poseRig.frame(dt);
    return {
      motionUpdated,
      queueEmpty: this.motions.empty,
      events,
      lipSync,
      ends: this.motions.takeEnds()
    };
  }
  /** Step 5's input: hands parameter values and part opacities to an evaluation instance. */
  applyTo(inst) {
    const v = this.values;
    for (let i = 0; i < v.values.length; i++) inst.setParameter(i, v.values[i]);
    for (let i = 0; i < v.partOpacities.length; i++) inst.setPartOpacity(i, v.partOpacities[i]);
  }
};

// src/anim/model-data.ts
function vertexBounds(vertices) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i + 1 < vertices.length; i += 2) {
    const x = vertices[i];
    const y = vertices[i + 1];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY };
}
function parseUserData(input, label = "user data") {
  const json = typeof input === "string" || input instanceof Uint8Array ? parseJson(input, label) : input;
  if (!isObject2(json)) throw new AnimationFormatError(`${label}: not a JSON object`);
  const list = arr(json.UserData);
  const count = num2(obj(json.Meta).UserDataCount, list.length);
  if (count > list.length)
    throw new AnimationFormatError(
      `${label}: UserDataCount ${count} exceeds the ${list.length} entries`
    );
  const all = list.slice(0, Math.max(0, count)).map((e) => {
    const ee = obj(e);
    return { target: str2(ee.Target), id: str2(ee.Id), value: str2(ee.Value) };
  });
  return { all, artMeshes: all.filter((e) => e.target === "ArtMesh") };
}
function parseDisplayInfo(input, label = "display info") {
  const json = typeof input === "string" || input instanceof Uint8Array ? parseJson(input, label) : input;
  if (!isObject2(json)) throw new AnimationFormatError(`${label}: not a JSON object`);
  const entries = (v) => arr(v).map((e) => {
    const ee = obj(e);
    return { id: str2(ee.Id), groupId: str2(ee.GroupId), name: str2(ee.Name) };
  });
  return {
    parameters: entries(json.Parameters),
    parameterGroups: entries(json.ParameterGroups),
    parts: arr(json.Parts).map((e) => ({ id: str2(obj(e).Id), name: str2(obj(e).Name) })),
    combinedParameters: arr(json.CombinedParameters).map((p) => arr(p)).filter((p) => p.length === 2 && p.every((x) => typeof x === "string")).map((p) => [p[0], p[1]])
  };
}
function displayLabels(modelIds, info, kind2) {
  if (!info) return modelIds.map((id) => ({ id, label: id, group: void 0 }));
  const names = /* @__PURE__ */ new Map();
  const list = kind2 === "parameters" ? info.parameters : info.parts.map((p) => ({ ...p, groupId: "" }));
  for (const e of list) if (!names.has(e.id)) names.set(e.id, { name: e.name, groupId: e.groupId });
  const groups = /* @__PURE__ */ new Map();
  for (const g of info.parameterGroups) if (!groups.has(g.id)) groups.set(g.id, g.name || g.id);
  const labels = modelIds.map((id) => {
    const n = names.get(id);
    const group = n && n.groupId && groups.has(n.groupId) ? groups.get(n.groupId) : void 0;
    return { id, label: n?.name || id, group };
  });
  if (kind2 === "parts") return labels;
  const order = /* @__PURE__ */ new Map([[void 0, -1]]);
  [...groups.values()].forEach((name2, i) => order.has(name2) || order.set(name2, i));
  return labels.map((l, i) => ({ l, i })).sort((a, b) => order.get(a.l.group) - order.get(b.l.group) || a.i - b.i).map((x) => x.l);
}

// src/core/io/model-files.ts
var SUFFIXES = [
  [".model3.json", "settings"],
  [".moc3", "moc"],
  [".motion3.json", "motion"],
  [".exp3.json", "expression"],
  [".physics3.json", "physics"],
  [".pose3.json", "pose"],
  [".userdata3.json", "userdata"],
  [".cdi3.json", "displayinfo"],
  [".png", "texture"],
  [".wav", "sound"],
  [".mp3", "sound"],
  [".ogg", "sound"]
];
function classifyModelFile(path) {
  const lower = path.toLowerCase();
  for (const [suffix, kind2] of SUFFIXES) if (lower.endsWith(suffix)) return kind2;
  return "other";
}

// ../../compatibility-checks/pink-mochi/node_modules/.pnpm/fflate@0.8.2/node_modules/fflate/esm/browser.js
var u8 = Uint8Array;
var u16 = Uint16Array;
var i323 = Int32Array;
var fleb = new u8([
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  1,
  1,
  1,
  1,
  2,
  2,
  2,
  2,
  3,
  3,
  3,
  3,
  4,
  4,
  4,
  4,
  5,
  5,
  5,
  5,
  0,
  /* unused */
  0,
  0,
  /* impossible */
  0
]);
var fdeb = new u8([
  0,
  0,
  0,
  0,
  1,
  1,
  2,
  2,
  3,
  3,
  4,
  4,
  5,
  5,
  6,
  6,
  7,
  7,
  8,
  8,
  9,
  9,
  10,
  10,
  11,
  11,
  12,
  12,
  13,
  13,
  /* unused */
  0,
  0
]);
var clim = new u8([16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]);
var freb = function(eb, start) {
  var b = new u16(31);
  for (var i = 0; i < 31; ++i) {
    b[i] = start += 1 << eb[i - 1];
  }
  var r = new i323(b[30]);
  for (var i = 1; i < 30; ++i) {
    for (var j = b[i]; j < b[i + 1]; ++j) {
      r[j] = j - b[i] << 5 | i;
    }
  }
  return { b, r };
};
var _a = freb(fleb, 2);
var fl = _a.b;
var revfl = _a.r;
fl[28] = 258, revfl[258] = 28;
var _b = freb(fdeb, 0);
var fd = _b.b;
var revfd = _b.r;
var rev = new u16(32768);
for (i = 0; i < 32768; ++i) {
  x = (i & 43690) >> 1 | (i & 21845) << 1;
  x = (x & 52428) >> 2 | (x & 13107) << 2;
  x = (x & 61680) >> 4 | (x & 3855) << 4;
  rev[i] = ((x & 65280) >> 8 | (x & 255) << 8) >> 1;
}
var x;
var i;
var hMap = function(cd, mb, r) {
  var s = cd.length;
  var i = 0;
  var l = new u16(mb);
  for (; i < s; ++i) {
    if (cd[i])
      ++l[cd[i] - 1];
  }
  var le = new u16(mb);
  for (i = 1; i < mb; ++i) {
    le[i] = le[i - 1] + l[i - 1] << 1;
  }
  var co;
  if (r) {
    co = new u16(1 << mb);
    var rvb = 15 - mb;
    for (i = 0; i < s; ++i) {
      if (cd[i]) {
        var sv = i << 4 | cd[i];
        var r_1 = mb - cd[i];
        var v = le[cd[i] - 1]++ << r_1;
        for (var m = v | (1 << r_1) - 1; v <= m; ++v) {
          co[rev[v] >> rvb] = sv;
        }
      }
    }
  } else {
    co = new u16(s);
    for (i = 0; i < s; ++i) {
      if (cd[i]) {
        co[i] = rev[le[cd[i] - 1]++] >> 15 - cd[i];
      }
    }
  }
  return co;
};
var flt = new u8(288);
for (i = 0; i < 144; ++i)
  flt[i] = 8;
var i;
for (i = 144; i < 256; ++i)
  flt[i] = 9;
var i;
for (i = 256; i < 280; ++i)
  flt[i] = 7;
var i;
for (i = 280; i < 288; ++i)
  flt[i] = 8;
var i;
var fdt = new u8(32);
for (i = 0; i < 32; ++i)
  fdt[i] = 5;
var i;
var flrm = /* @__PURE__ */ hMap(flt, 9, 1);
var fdrm = /* @__PURE__ */ hMap(fdt, 5, 1);
var max = function(a) {
  var m = a[0];
  for (var i = 1; i < a.length; ++i) {
    if (a[i] > m)
      m = a[i];
  }
  return m;
};
var bits2 = function(d, p, m) {
  var o = p / 8 | 0;
  return (d[o] | d[o + 1] << 8) >> (p & 7) & m;
};
var bits16 = function(d, p) {
  var o = p / 8 | 0;
  return (d[o] | d[o + 1] << 8 | d[o + 2] << 16) >> (p & 7);
};
var shft = function(p) {
  return (p + 7) / 8 | 0;
};
var slc = function(v, s, e) {
  if (s == null || s < 0)
    s = 0;
  if (e == null || e > v.length)
    e = v.length;
  return new u8(v.subarray(s, e));
};
var ec = [
  "unexpected EOF",
  "invalid block type",
  "invalid length/literal",
  "invalid distance",
  "stream finished",
  "no stream handler",
  ,
  "no callback",
  "invalid UTF-8 data",
  "extra field too long",
  "date not in range 1980-2099",
  "filename too long",
  "stream finishing",
  "invalid zip data"
  // determined by unknown compression method
];
var err = function(ind, msg, nt) {
  var e = new Error(msg || ec[ind]);
  e.code = ind;
  if (Error.captureStackTrace)
    Error.captureStackTrace(e, err);
  if (!nt)
    throw e;
  return e;
};
var inflt = function(dat, st, buf, dict) {
  var sl = dat.length, dl = dict ? dict.length : 0;
  if (!sl || st.f && !st.l)
    return buf || new u8(0);
  var noBuf = !buf;
  var resize = noBuf || st.i != 2;
  var noSt = st.i;
  if (noBuf)
    buf = new u8(sl * 3);
  var cbuf = function(l2) {
    var bl = buf.length;
    if (l2 > bl) {
      var nbuf = new u8(Math.max(bl * 2, l2));
      nbuf.set(buf);
      buf = nbuf;
    }
  };
  var final = st.f || 0, pos = st.p || 0, bt = st.b || 0, lm = st.l, dm = st.d, lbt = st.m, dbt = st.n;
  var tbts = sl * 8;
  do {
    if (!lm) {
      final = bits2(dat, pos, 1);
      var type = bits2(dat, pos + 1, 3);
      pos += 3;
      if (!type) {
        var s = shft(pos) + 4, l = dat[s - 4] | dat[s - 3] << 8, t = s + l;
        if (t > sl) {
          if (noSt)
            err(0);
          break;
        }
        if (resize)
          cbuf(bt + l);
        buf.set(dat.subarray(s, t), bt);
        st.b = bt += l, st.p = pos = t * 8, st.f = final;
        continue;
      } else if (type == 1)
        lm = flrm, dm = fdrm, lbt = 9, dbt = 5;
      else if (type == 2) {
        var hLit = bits2(dat, pos, 31) + 257, hcLen = bits2(dat, pos + 10, 15) + 4;
        var tl = hLit + bits2(dat, pos + 5, 31) + 1;
        pos += 14;
        var ldt = new u8(tl);
        var clt = new u8(19);
        for (var i = 0; i < hcLen; ++i) {
          clt[clim[i]] = bits2(dat, pos + i * 3, 7);
        }
        pos += hcLen * 3;
        var clb = max(clt), clbmsk = (1 << clb) - 1;
        var clm = hMap(clt, clb, 1);
        for (var i = 0; i < tl; ) {
          var r = clm[bits2(dat, pos, clbmsk)];
          pos += r & 15;
          var s = r >> 4;
          if (s < 16) {
            ldt[i++] = s;
          } else {
            var c = 0, n = 0;
            if (s == 16)
              n = 3 + bits2(dat, pos, 3), pos += 2, c = ldt[i - 1];
            else if (s == 17)
              n = 3 + bits2(dat, pos, 7), pos += 3;
            else if (s == 18)
              n = 11 + bits2(dat, pos, 127), pos += 7;
            while (n--)
              ldt[i++] = c;
          }
        }
        var lt = ldt.subarray(0, hLit), dt = ldt.subarray(hLit);
        lbt = max(lt);
        dbt = max(dt);
        lm = hMap(lt, lbt, 1);
        dm = hMap(dt, dbt, 1);
      } else
        err(1);
      if (pos > tbts) {
        if (noSt)
          err(0);
        break;
      }
    }
    if (resize)
      cbuf(bt + 131072);
    var lms = (1 << lbt) - 1, dms = (1 << dbt) - 1;
    var lpos = pos;
    for (; ; lpos = pos) {
      var c = lm[bits16(dat, pos) & lms], sym = c >> 4;
      pos += c & 15;
      if (pos > tbts) {
        if (noSt)
          err(0);
        break;
      }
      if (!c)
        err(2);
      if (sym < 256)
        buf[bt++] = sym;
      else if (sym == 256) {
        lpos = pos, lm = null;
        break;
      } else {
        var add2 = sym - 254;
        if (sym > 264) {
          var i = sym - 257, b = fleb[i];
          add2 = bits2(dat, pos, (1 << b) - 1) + fl[i];
          pos += b;
        }
        var d = dm[bits16(dat, pos) & dms], dsym = d >> 4;
        if (!d)
          err(3);
        pos += d & 15;
        var dt = fd[dsym];
        if (dsym > 3) {
          var b = fdeb[dsym];
          dt += bits16(dat, pos) & (1 << b) - 1, pos += b;
        }
        if (pos > tbts) {
          if (noSt)
            err(0);
          break;
        }
        if (resize)
          cbuf(bt + 131072);
        var end = bt + add2;
        if (bt < dt) {
          var shift = dl - dt, dend = Math.min(dt, end);
          if (shift + bt < 0)
            err(3);
          for (; bt < dend; ++bt)
            buf[bt] = dict[shift + bt];
        }
        for (; bt < end; ++bt)
          buf[bt] = buf[bt - dt];
      }
    }
    st.l = lm, st.p = lpos, st.b = bt, st.f = final;
    if (lm)
      final = 1, st.m = lbt, st.d = dm, st.n = dbt;
  } while (!final);
  return bt != buf.length && noBuf ? slc(buf, 0, bt) : buf.subarray(0, bt);
};
var et = /* @__PURE__ */ new u8(0);
var Inflate = /* @__PURE__ */ function() {
  function Inflate2(opts, cb) {
    if (typeof opts == "function")
      cb = opts, opts = {};
    this.ondata = cb;
    var dict = opts && opts.dictionary && opts.dictionary.subarray(-32768);
    this.s = { i: 0, b: dict ? dict.length : 0 };
    this.o = new u8(32768);
    this.p = new u8(0);
    if (dict)
      this.o.set(dict);
  }
  Inflate2.prototype.e = function(c) {
    if (!this.ondata)
      err(5);
    if (this.d)
      err(4);
    if (!this.p.length)
      this.p = c;
    else if (c.length) {
      var n = new u8(this.p.length + c.length);
      n.set(this.p), n.set(c, this.p.length), this.p = n;
    }
  };
  Inflate2.prototype.c = function(final) {
    this.s.i = +(this.d = final || false);
    var bts = this.s.b;
    var dt = inflt(this.p, this.s, this.o);
    this.ondata(slc(dt, bts, this.s.b), this.d);
    this.o = slc(dt, this.s.b - 32768), this.s.b = this.o.length;
    this.p = slc(this.p, this.s.p / 8 | 0), this.s.p &= 7;
  };
  Inflate2.prototype.push = function(chunk, final) {
    this.e(chunk), this.c(final);
  };
  return Inflate2;
}();
var td = typeof TextDecoder != "undefined" && /* @__PURE__ */ new TextDecoder();
var tds = 0;
try {
  td.decode(et, { stream: true });
  tds = 1;
} catch (e) {
}

// src/runtime/zip-archive.ts
var ZipFormatError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "ZipFormatError";
  }
};
var DEFAULT_ARCHIVE_LIMITS = Object.freeze({
  maxEntryBytes: 256 * 2 ** 20,
  maxTotalBytes: 2 ** 30,
  maxEntries: 1e4
});
var ArchiveLimitError = class extends Error {
  constructor(path, kind2, limit, size) {
    super(
      kind2 === "entries" ? `${path}: the archive lists ${size} entries, more than the ${limit} allowed` : kind2 === "entry" ? `"${path}" inflates to ${size} bytes or more, more than the ${limit} allowed for one entry` : `"${path}": reading it takes the archive past the ${limit} bytes allowed in total (${size})`
    );
    this.path = path;
    this.kind = kind2;
    this.limit = limit;
    this.size = size;
    this.name = "ArchiveLimitError";
  }
};
var ZIP_FLAG_UTF8 = 2048;
var SIG_LOCAL = 67324752;
var SIG_CENTRAL = 33639248;
var SIG_END = 101010256;
var SIG_END64 = 101075792;
var SIG_END64_LOCATOR = 117853008;
var u162 = (b, o) => b[o] | b[o + 1] << 8;
var u32 = (b, o) => (b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24) >>> 0;
var u64 = (b, o) => u32(b, o) + u32(b, o + 4) * 2 ** 32;
function looksLikeZip(bytes) {
  if (bytes.length < 4 || bytes[0] !== 80 || bytes[1] !== 75) return false;
  const sig = u32(bytes, 0);
  return sig === SIG_LOCAL || sig === SIG_END || sig === 134695760;
}
function findExtraField(extra, id) {
  for (let o = 0; o + 4 <= extra.length; ) {
    const tag4 = u162(extra, o);
    const size = u162(extra, o + 2);
    if (o + 4 + size > extra.length) return void 0;
    if (tag4 === id) return extra.subarray(o + 4, o + 4 + size);
    o += 4 + size;
  }
  return void 0;
}
function findEnd(bytes) {
  const last = bytes.length - 22;
  const first = Math.max(0, last - 65535);
  for (let o = last; o >= first; o--) {
    if (bytes[o] === 80 && bytes[o + 1] === 75 && u32(bytes, o) === SIG_END) {
      if (o + 22 + u162(bytes, o + 20) <= bytes.length) return o;
    }
  }
  return -1;
}
function readZipDirectory(bytes, maxEntries = Infinity, label = "archive") {
  const end = findEnd(bytes);
  if (end < 0) throw new ZipFormatError("not a zip archive (no end of central directory record)");
  let count = u162(bytes, end + 10);
  let size = u32(bytes, end + 12);
  let offset = u32(bytes, end + 16);
  if (count === 65535 || size === 4294967295 || offset === 4294967295) {
    const loc = end - 20;
    if (loc >= 0 && u32(bytes, loc) === SIG_END64_LOCATOR) {
      const e64 = u64(bytes, loc + 8);
      if (e64 + 56 <= bytes.length && u32(bytes, e64) === SIG_END64) {
        count = u64(bytes, e64 + 32);
        size = u64(bytes, e64 + 40);
        offset = u64(bytes, e64 + 48);
      }
    }
  }
  if (count > maxEntries) throw new ArchiveLimitError(label, "entries", maxEntries, count);
  let shift = 0;
  if (offset + 4 > bytes.length || u32(bytes, offset) !== SIG_CENTRAL) {
    const start = end - size;
    if (count > 0 && start >= 0 && u32(bytes, start) === SIG_CENTRAL) shift = start - offset;
    else if (count > 0)
      throw new ZipFormatError("the central directory is not where the archive says");
  }
  const records = [];
  let o = offset + shift;
  for (let i = 0; i < count; i++) {
    if (o + 46 > bytes.length || u32(bytes, o) !== SIG_CENTRAL)
      throw new ZipFormatError(`central directory entry ${i} is damaged`);
    const nameLen = u162(bytes, o + 28);
    const extraLen = u162(bytes, o + 30);
    const commentLen = u162(bytes, o + 32);
    const rawName = bytes.subarray(o + 46, o + 46 + nameLen);
    const extra = bytes.subarray(o + 46 + nameLen, o + 46 + nameLen + extraLen);
    let compressedSize = u32(bytes, o + 20);
    let fileSize = u32(bytes, o + 24);
    let localOffset = u32(bytes, o + 42);
    if (compressedSize === 4294967295 || fileSize === 4294967295 || localOffset === 4294967295) {
      const z = findExtraField(extra, 1);
      let p = 0;
      const next = () => {
        if (!z || p + 8 > z.length) throw new ZipFormatError(`entry ${i}: damaged ZIP64 field`);
        const v = u64(z, p);
        p += 8;
        return v;
      };
      if (fileSize === 4294967295) fileSize = next();
      if (compressedSize === 4294967295) compressedSize = next();
      if (localOffset === 4294967295) localOffset = next();
    }
    records.push({
      rawName,
      flags: u162(bytes, o + 8),
      method: u162(bytes, o + 10),
      crc32: u32(bytes, o + 16),
      compressedSize,
      size: fileSize,
      localOffset: localOffset + shift,
      extra
    });
    o += 46 + nameLen + extraLen + commentLen;
  }
  return records;
}
function localExtraField(bytes, rec) {
  const o = rec.localOffset;
  if (o + 30 > bytes.length || u32(bytes, o) !== SIG_LOCAL) return new Uint8Array(0);
  const nameLen = u162(bytes, o + 26);
  const extraLen = u162(bytes, o + 28);
  return bytes.subarray(o + 30 + nameLen, o + 30 + nameLen + extraLen);
}
function declaredSize(rec) {
  return rec.method === 0 ? rec.compressedSize : rec.size;
}
var STEP_SLACK = 16 * 2 ** 20;
var MAX_STEP = 64 * 1024;
function zipEntryData(bytes, rec, name2, maxBytes = Infinity) {
  const o = rec.localOffset;
  if (o + 30 > bytes.length || u32(bytes, o) !== SIG_LOCAL)
    throw new ZipFormatError(`"${name2}": the local header is missing`);
  if (rec.flags & 1) throw new ZipFormatError(`"${name2}" is encrypted, which is not supported`);
  if (rec.method !== 0 && rec.method !== 8)
    throw new ZipFormatError(
      `"${name2}" uses compression method ${rec.method}; only stored and deflated entries are supported`
    );
  const size = declaredSize(rec);
  if (size > maxBytes) throw new ArchiveLimitError(name2, "entry", maxBytes, size);
  const start = o + 30 + u162(bytes, o + 26) + u162(bytes, o + 28);
  const end = start + rec.compressedSize;
  if (end > bytes.length) throw new ZipFormatError(`"${name2}" is cut off`);
  const data = bytes.subarray(start, end);
  let out;
  if (rec.method === 0) out = data.slice();
  else {
    if (rec.size > 1032 * rec.compressedSize + 64)
      throw new ZipFormatError(
        `"${name2}" claims ${rec.size} bytes from ${rec.compressedSize} compressed bytes, more than deflate produces`
      );
    out = inflateCounted(data, rec.size, name2);
  }
  if (crc32(out) !== rec.crc32)
    throw new ZipFormatError(`"${name2}" is damaged: its CRC-32 does not match the archive's`);
  return out;
}
function inflateCounted(data, size, name2) {
  const out = new Uint8Array(size);
  let n = 0;
  let over = false;
  const inflater = new Inflate((chunk) => {
    if (over) return;
    if (n + chunk.length > size) {
      over = true;
      return;
    }
    out.set(chunk, n);
    n += chunk.length;
  });
  try {
    if (data.length === 0) inflater.push(data, true);
    for (let at4 = 0; at4 < data.length && !over; ) {
      const step = Math.min(MAX_STEP, Math.floor(Math.max((size - n) / 4, STEP_SLACK) / 1032));
      const stop = Math.min(at4 + step, data.length);
      inflater.push(data.subarray(at4, stop), stop === data.length);
      at4 = stop;
    }
  } catch (e) {
    throw new ZipFormatError(
      `"${name2}": the compressed data is damaged (${e instanceof Error ? e.message : String(e)})`
    );
  }
  if (over)
    throw new ZipFormatError(
      `"${name2}" inflates past the ${size} bytes its directory record declares (damaged or crafted)`
    );
  if (n !== size) throw new ZipFormatError(`"${name2}": expected ${size} bytes, got ${n}`);
  return out;
}
var crcTables;
function crcTablesFor() {
  if (crcTables) return crcTables;
  const t0 = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 3988292384 ^ c >>> 1 : c >>> 1;
    t0[n] = c >>> 0;
  }
  const tables = [t0];
  for (let k = 1; k < 8; k++) {
    const prev = tables[k - 1];
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) t[n] = prev[n] >>> 8 ^ t0[prev[n] & 255];
    tables.push(t);
  }
  return crcTables = tables;
}
function crc32(bytes) {
  const [t0, t1, t2, t3, t4, t5, t6, t7] = crcTablesFor();
  let c = 4294967295;
  let i = 0;
  const n8 = bytes.length - bytes.length % 8;
  for (; i < n8; i += 8) {
    c ^= bytes[i] | bytes[i + 1] << 8 | bytes[i + 2] << 16 | bytes[i + 3] << 24;
    c = t7[c & 255] ^ t6[c >>> 8 & 255] ^ t5[c >>> 16 & 255] ^ t4[c >>> 24] ^ t3[bytes[i + 4]] ^ t2[bytes[i + 5]] ^ t1[bytes[i + 6]] ^ t0[bytes[i + 7]];
  }
  for (; i < bytes.length; i++) c = t0[(c ^ bytes[i]) & 255] ^ c >>> 8;
  return (c ^ 4294967295) >>> 0;
}

// src/runtime/zip-names.ts
var LEGACY_ZIP_ENCODINGS = ["gb18030", "shift_jis", "euc-kr", "big5"];
var hostDecoders = /* @__PURE__ */ new Map();
function hostDecoder(label) {
  let d = hostDecoders.get(label);
  if (d === void 0) {
    const Ctor = globalThis.TextDecoder;
    try {
      d = Ctor ? new Ctor(label, { fatal: true }) : null;
    } catch {
      d = null;
    }
    hostDecoders.set(label, d);
  }
  return d;
}
var isAscii = (b) => b.every((x) => x < 128);
function decodeUtf8Strict(bytes) {
  for (let i = 0; i < bytes.length; ) {
    const b0 = bytes[i];
    if (b0 < 128) {
      i++;
      continue;
    }
    const len = b0 >= 194 && b0 < 224 ? 2 : b0 >= 224 && b0 < 240 ? 3 : b0 >= 240 && b0 < 245 ? 4 : 0;
    if (len === 0 || i + len > bytes.length) return void 0;
    let v = b0 & 255 >> len + 1;
    for (let k = 1; k < len; k++) {
      const b = bytes[i + k];
      if ((b & 192) !== 128) return void 0;
      v = v << 6 | b & 63;
    }
    const min = len === 2 ? 128 : len === 3 ? 2048 : 65536;
    if (v < min || v > 1114111 || v >= 55296 && v <= 57343) return void 0;
    i += len;
  }
  return decodeUtf8(bytes);
}
var CP437_HIGH = "\xC7\xFC\xE9\xE2\xE4\xE0\xE5\xE7\xEA\xEB\xE8\xEF\xEE\xEC\xC4\xC5\xC9\xE6\xC6\xF4\xF6\xF2\xFB\xF9\xFF\xD6\xDC\xA2\xA3\xA5\u20A7\u0192\xE1\xED\xF3\xFA\xF1\xD1\xAA\xBA\xBF\u2310\xAC\xBD\xBC\xA1\xAB\xBB\u2591\u2592\u2593\u2502\u2524\u2561\u2562\u2556\u2555\u2563\u2551\u2557\u255D\u255C\u255B\u2510\u2514\u2534\u252C\u251C\u2500\u253C\u255E\u255F\u255A\u2554\u2569\u2566\u2560\u2550\u256C\u2567\u2568\u2564\u2565\u2559\u2558\u2552\u2553\u256B\u256A\u2518\u250C\u2588\u2584\u258C\u2590\u2580\u03B1\xDF\u0393\u03C0\u03A3\u03C3\xB5\u03C4\u03A6\u0398\u03A9\u03B4\u221E\u03C6\u03B5\u2229\u2261\xB1\u2265\u2264\u2320\u2321\xF7\u2248\xB0\u2219\xB7\u221A\u207F\xB2\u25A0\xA0";
function decodeCp437(bytes) {
  let s = "";
  for (const b of bytes) s += b < 128 ? String.fromCharCode(b) : CP437_HIGH[b - 128];
  return s;
}
var inRange = (b, lo, hi) => b !== void 0 && b >= lo && b <= hi;
function legacyCharShape(bytes, encoding) {
  const shape = [];
  for (let i = 0; i < bytes.length; ) {
    const b = bytes[i];
    const t = bytes[i + 1];
    if (b < 128) {
      shape.push(b);
      i++;
      continue;
    }
    shape.push(-1);
    switch (encoding) {
      case "gb18030":
        if (b === 128) i++;
        else if (b === 255) return void 0;
        else if (inRange(t, 48, 57)) {
          if (!inRange(bytes[i + 2], 129, 254) || !inRange(bytes[i + 3], 48, 57))
            return void 0;
          i += 4;
        } else if (inRange(t, 64, 126) || inRange(t, 128, 254)) i += 2;
        else return void 0;
        break;
      case "shift_jis":
        if (b === 128 || inRange(b, 161, 223)) i++;
        else if ((inRange(b, 129, 159) || inRange(b, 224, 252)) && (inRange(t, 64, 126) || inRange(t, 128, 252)))
          i += 2;
        else return void 0;
        break;
      case "euc-kr":
        if (inRange(b, 129, 254) && inRange(t, 65, 254)) i += 2;
        else return void 0;
        break;
      case "big5":
        if (inRange(b, 129, 254) && (inRange(t, 64, 126) || inRange(t, 161, 254))) i += 2;
        else return void 0;
        break;
    }
  }
  return shape;
}
function matchesShape(s, shape, encoding) {
  const cps = [...s].map((c) => c.codePointAt(0));
  let k = 0;
  for (const want of shape) {
    const cp = cps[k++];
    if (cp === void 0 || cp === 65533) return false;
    if (want >= 0 ? cp !== want : cp < 128) return false;
    if (want < 0 && encoding === "big5" && (cps[k] === 772 || cps[k] === 780)) k++;
  }
  return k === cps.length;
}
function decodeLegacy(bytes, encoding) {
  if (encoding === "utf-8") return decodeUtf8Strict(bytes);
  if (encoding === "cp437") return decodeCp437(bytes);
  const shape = legacyCharShape(bytes, encoding);
  const d = hostDecoder(encoding);
  if (!shape || !d) return void 0;
  let s;
  try {
    s = d.decode(bytes);
  } catch {
    return void 0;
  }
  return matchesShape(s, shape, encoding) ? s : void 0;
}
function unicodePathName(rawName, extra) {
  const f = findExtraField(extra, 28789);
  if (!f || f.length < 5 || f[0] !== 1) return void 0;
  const crc = (f[1] | f[2] << 8 | f[3] << 16 | f[4] << 24) >>> 0;
  if (crc !== crc32(rawName)) return void 0;
  return decodeUtf8Strict(f.subarray(5));
}
function decodeZipNames(records, options = {}) {
  const names = [];
  const sources = [];
  const pending = [];
  records.forEach((r, i) => {
    const unicode = unicodePathName(r.rawName, r.extra) ?? (options.localExtra ? unicodePathName(r.rawName, options.localExtra(i)) : void 0);
    if (unicode !== void 0) {
      names.push(unicode);
      sources.push("unicode-path");
    } else if (r.flags & ZIP_FLAG_UTF8) {
      names.push(decodeUtf8(r.rawName));
      sources.push("utf-8-flag");
    } else {
      names.push(void 0);
      sources.push("archive-encoding");
      pending.push(i);
    }
  });
  const decodeAll = (encoding2) => {
    const out = names.slice();
    for (const i of pending) {
      const raw = records[i].rawName;
      const s = isAscii(raw) ? decodeUtf8(raw) : decodeLegacy(raw, encoding2);
      if (s === void 0) return void 0;
      out[i] = s;
    }
    return out;
  };
  let encoding = "utf-8";
  let decoded = decodeAll("utf-8");
  if (!decoded) {
    const candidates = [];
    for (const e of LEGACY_ZIP_ENCODINGS) {
      const n = decodeAll(e);
      if (n) candidates.push({ encoding: e, names: n });
    }
    let best = candidates[0];
    if (best && candidates.length > 1 && options.score) {
      let bestScore = options.score(best.names);
      for (const c of candidates.slice(1)) {
        const s = options.score(c.names);
        if (s > bestScore) [best, bestScore] = [c, s];
      }
    }
    if (best) {
      encoding = best.encoding;
      decoded = best.names;
    } else {
      encoding = "cp437";
      decoded = decodeAll("cp437");
    }
  }
  return { names: decoded, sources, encoding };
}

// src/runtime/zip-source.ts
function resolveArchiveLimits(limits = {}) {
  const out = { ...DEFAULT_ARCHIVE_LIMITS };
  for (const key of ["maxEntryBytes", "maxTotalBytes", "maxEntries"]) {
    const v = limits[key];
    if (v === void 0) continue;
    if (typeof v !== "number" || Number.isNaN(v) || v < 0)
      throw new RangeError(`${key} must be a number \u2265 0 (Infinity for no cap)`);
    out[key] = v;
  }
  return out;
}
var RAR_SIG = [82, 97, 114, 33, 26, 7];
var SEVEN_ZIP_SIG = [55, 122, 188, 175, 39, 28];
var startsWith = (b, sig) => b.length >= sig.length && sig.every((x, i) => b[i] === x);
function archiveKind(name2, head) {
  if (head && head.length >= 6) {
    if (startsWith(head, RAR_SIG)) return "rar";
    if (startsWith(head, SEVEN_ZIP_SIG)) return "7z";
    if (looksLikeZip(head)) return "zip";
  }
  const lower = name2.toLowerCase().split(/[?#]/)[0];
  if (lower.endsWith(".zip")) return "zip";
  if (lower.endsWith(".rar")) return "rar";
  if (lower.endsWith(".7z")) return "7z";
  return void 0;
}
var UnsupportedArchiveError = class extends Error {
  constructor(fileName, kind2) {
    super(
      `"${fileName}" is a ${kind2 === "rar" ? "RAR" : "7z"} archive. Mochi2D opens only zip archives and folders: extract the archive first, then open the extracted folder (or a zip of it).`
    );
    this.fileName = fileName;
    this.kind = kind2;
    this.name = "UnsupportedArchiveError";
  }
};
function rejectUnsupportedArchive(name2, head) {
  const kind2 = archiveKind(name2, head);
  if (kind2 === "rar" || kind2 === "7z") throw new UnsupportedArchiveError(name2, kind2);
}
var pathKey = (path) => normalizePath(path).normalize("NFC");
function settingsReferences(s) {
  const refs = [s.moc, ...s.textures];
  for (const f of [s.physics, s.pose, s.userData, s.displayInfo]) if (f) refs.push(f);
  for (const e of s.expressions) refs.push(e.file);
  for (const g of s.motions)
    for (const m of g.entries) {
      refs.push(m.file);
      if (m.sound) refs.push(m.sound);
    }
  return refs;
}
var ZipFileSource = class {
  constructor(label, bytes, limits = {}) {
    this.label = label;
    this.bytes = bytes;
    this.limits = Object.freeze(resolveArchiveLimits(limits));
    if (!looksLikeZip(bytes)) rejectUnsupportedArchive(label, bytes);
    let records;
    try {
      records = readZipDirectory(bytes, this.limits.maxEntries, label);
    } catch (e) {
      if (e instanceof ZipFormatError) throw new ZipFormatError(`${label}: ${e.message}`);
      throw e;
    }
    const settings = /* @__PURE__ */ new Map();
    const settingsRefs = (i) => {
      let refs = settings.get(i);
      if (!refs) {
        try {
          refs = settingsReferences(parseModelSettings(this.readRecord(records[i], "settings")));
        } catch {
          refs = [];
        }
        settings.set(i, refs);
      }
      return refs;
    };
    const decoded = decodeZipNames(records, {
      localExtra: (i) => localExtraField(bytes, records[i]),
      score: (names) => {
        const keys = new Set(names.map((n) => n.normalize("NFC")));
        let resolved = 0;
        names.forEach((n, i) => {
          if (classifyModelFile(n) !== "settings") return;
          const dir = dirnameOf(n);
          for (const ref of settingsRefs(i)) {
            try {
              if (keys.has(joinPath(dir, ref).normalize("NFC"))) resolved++;
            } catch {
            }
          }
        });
        return resolved;
      }
    });
    this.nameEncoding = decoded.encoding;
    decoded.names.forEach((name2, i) => {
      if (name2.endsWith("/") || name2.startsWith("__MACOSX/")) return;
      let key;
      try {
        key = pathKey(name2);
      } catch {
        return;
      }
      if (key) this.entries.set(key, { record: records[i], name: key });
    });
  }
  /** The encoding chosen for names that carry no UTF-8 information. */
  nameEncoding;
  /** The caps this source reads with. */
  limits;
  entries = /* @__PURE__ */ new Map();
  /** Entries already counted toward `maxTotalBytes`, and their total. */
  counted = /* @__PURE__ */ new Set();
  total = 0;
  list() {
    return [...this.entries.keys()].sort();
  }
  async read(path) {
    let entry;
    try {
      entry = this.entries.get(pathKey(path));
    } catch {
      entry = void 0;
    }
    if (!entry) throw new FileNotFoundError(path, this.label);
    return this.readRecord(entry.record, entry.name);
  }
  /** Bytes inflated so far, each entry counted once (for `maxTotalBytes`). */
  get inflatedBytes() {
    return this.total;
  }
  /** An entry's data within the caps (module comment). */
  readRecord(record2, name2) {
    const first = !this.counted.has(record2);
    const { maxEntryBytes, maxTotalBytes } = this.limits;
    if (first && this.total + declaredSize(record2) > maxTotalBytes)
      throw new ArchiveLimitError(name2, "total", maxTotalBytes, this.total + declaredSize(record2));
    const data = zipEntryData(this.bytes, record2, name2, maxEntryBytes);
    if (first) {
      this.counted.add(record2);
      this.total += data.length;
    }
    return data;
  }
};
function sourceFromZip(label, bytes, limits = {}) {
  return new ZipFileSource(label, bytes, limits);
}

// src/runtime/bundle.ts
function findSettingsFiles(source) {
  const files = source.list() ?? [];
  return files.filter((p) => classifyModelFile(p) === "settings").sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b));
}
function resolveSettingsPath(source, settingsPath) {
  if (settingsPath) return settingsPath;
  const found = findSettingsFiles(source);
  if (found.length === 0) {
    const listed = source.list();
    if (!listed)
      throw new Error(
        `${source.label}: name the *.model3.json file to load (this source cannot list its files)`
      );
    const archive = listed.find((p) => archiveKind(p) !== void 0);
    const kind2 = archive && archiveKind(archive);
    throw new Error(
      kind2 === "zip" ? `${source.label}: no *.model3.json file found; open the zip archive "${archive}" itself` : kind2 ? `${source.label}: no *.model3.json file found; "${archive}" is a ${kind2 === "rar" ? "RAR" : "7z"} archive: extract it first, then open the extracted folder` : `${source.label}: no *.model3.json file found`
    );
  }
  return found[0];
}
async function loadAnimationAssets(source, settingsPath, settings) {
  const dir = dirnameOf(settingsPath);
  const load2 = async (path, parse) => {
    if (!path) return { value: null };
    try {
      return { value: parse(await source.read(joinPath(dir, path)), path) };
    } catch (e) {
      return { value: null, warning: `${path}: ${e instanceof Error ? e.message : String(e)}` };
    }
  };
  const [physics, pose, displayInfo, userData, motionSync] = await Promise.all([
    load2(settings.physics, parsePhysics),
    load2(settings.pose, parsePose),
    load2(settings.displayInfo, parseDisplayInfo),
    load2(settings.userData, parseUserData),
    load2(settings.motionSync, (b, label) => parseMotionSync(b, label))
  ]);
  const warnings = [physics, pose, displayInfo, userData, motionSync].flatMap(
    (r) => r.warning ? [r.warning] : []
  );
  if (motionSync.value) warnings.push(...motionSync.value.warnings);
  return {
    physics: physics.value,
    pose: pose.value,
    displayInfo: displayInfo.value,
    userData: userData.value,
    motionSync: motionSync.value,
    warnings
  };
}
async function loadModelBundle(source, settingsPath, options = {}) {
  const path = resolveSettingsPath(source, settingsPath);
  const settings = parseModelSettings(await source.read(path), path);
  const model = loadMoc(await source.read(joinPath(dirnameOf(path), settings.moc)), options);
  const assets = await loadAnimationAssets(source, path, settings);
  const warnings = [...model.loadWarnings.map((w) => `${settings.moc}: ${w}`), ...assets.warnings];
  return { source, settingsPath: path, settings, model, ...assets, warnings };
}

// src/runtime/moc-input.ts
function mocInputBytes(moc) {
  if (moc instanceof Uint8Array) return moc;
  if (moc instanceof ArrayBuffer) return new Uint8Array(moc);
  return writeMoc(moc.data, { version: moc.version });
}
async function mocPathOf(source, settingsPath) {
  const settings = parseModelSettings(await source.read(settingsPath));
  return joinPath(dirnameOf(settingsPath), settings.moc);
}
async function sourceWithMoc(source, settingsPath, bytes) {
  return sourceWithMocAt(source, await mocPathOf(source, settingsPath), bytes);
}
function sourceWithMocAt(source, mocPath, bytes) {
  return new OverlayFileSource(source.label, [
    MemoryFileSource.fromFiles({ [mocPath]: bytes }),
    source
  ]);
}

// src/anim/motion-sync/wav.ts
var MotionSyncAudioError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "MotionSyncAudioError";
  }
};
var tag3 = (b, o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
var MIN_RATE = 1e3;
var MAX_RATE = 768e3;
function decodeMotionSyncWav(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 12 || tag3(bytes, 0) !== "RIFF" || tag3(bytes, 8) !== "WAVE")
    throw new MotionSyncAudioError("not a RIFF/WAVE file");
  let o = 12;
  let format = -1;
  let channels = 0;
  let rate = 0;
  let bits3 = 0;
  let data = null;
  while (o + 8 <= bytes.length) {
    const id = tag3(bytes, o);
    const size = dv.getUint32(o + 4, true);
    const body = o + 8;
    if (id === "fmt " && body + 16 <= bytes.length) {
      format = dv.getUint16(body, true);
      channels = dv.getUint16(body + 2, true);
      rate = dv.getUint32(body + 4, true);
      bits3 = dv.getUint16(body + 14, true);
      if (format === 65534 && size >= 40 && body + 26 <= bytes.length)
        format = dv.getUint16(body + 24, true);
    } else if (id === "data") {
      data = { start: body, size: Math.min(size, bytes.length - body) };
      break;
    }
    o = body + size + (size & 1);
  }
  if (format < 0) throw new MotionSyncAudioError("no fmt chunk");
  if (!data) throw new MotionSyncAudioError("no data chunk");
  if (channels < 1 || !(rate > 0)) throw new MotionSyncAudioError("no channels, or no sample rate");
  if (rate < MIN_RATE || rate > MAX_RATE)
    throw new MotionSyncAudioError(
      `a sample rate of ${rate} Hz is outside ${MIN_RATE}\u2013${MAX_RATE} Hz`
    );
  const pcm = format === 1 && [8, 16, 24, 32].includes(bits3);
  const float = format === 3 && (bits3 === 32 || bits3 === 64);
  if (!pcm && !float)
    throw new MotionSyncAudioError(`format ${format} with ${bits3}-bit samples is not supported`);
  const bytesPer = bits3 / 8;
  const frames = Math.floor(data.size / (bytesPer * channels));
  const out = Array.from({ length: channels }, () => new Float32Array(frames));
  for (let i = 0; i < frames; i++)
    for (let c = 0; c < channels; c++) {
      const p = data.start + (i * channels + c) * bytesPer;
      let v;
      if (float) v = bits3 === 32 ? dv.getFloat32(p, true) : dv.getFloat64(p, true);
      else if (bits3 === 8) v = (bytes[p] - 128) / 128;
      else if (bits3 === 16) v = dv.getInt16(p, true) / 32768;
      else if (bits3 === 24)
        v = ((bytes[p] | bytes[p + 1] << 8 | bytes[p + 2] << 16) << 8 >> 8) / 8388608;
      else v = dv.getInt32(p, true) / 2147483648;
      out[c][i] = v;
    }
  return { sampleRate: rate, channels: out };
}

// src/anim/sound-format.ts
var at2 = (b, o, s) => o + s.length <= b.length && [...s].every((c, i) => b[o + i] === c.charCodeAt(0));
function soundFormat(b) {
  if (at2(b, 0, "RIFF") && at2(b, 8, "WAVE")) return "wav";
  if (at2(b, 0, "OggS")) return "ogg";
  if (at2(b, 0, "fLaC")) return "flac";
  if (at2(b, 0, "ID3") || b[0] === 255 && (b[1] & 224) === 224 && (b[1] & 6) !== 0)
    return "mp3";
  if (at2(b, 4, "ftyp") || b[0] === 255 && (b[1] & 246) === 240) return "aac";
  if (b[0] === 26 && b[1] === 69 && b[2] === 223 && b[3] === 163) return "webm";
  return "unknown";
}
function skippedSoundWarning(path, reason) {
  return `${path}: motion sound not played: ${reason}`;
}

// src/runtime/model-runtime.ts
function checkFades(f) {
  for (const key of ["fadeIn", "fadeOut"]) {
    const v = f?.[key];
    if (v !== void 0 && !(Number.isFinite(v) && v >= 0))
      throw new RangeError(`the expression ${key} ${v} is not a finite time \u2265 0`);
  }
}
function withFades(e, f) {
  if (f?.fadeIn === void 0 && f?.fadeOut === void 0) return e;
  return { ...e, fadeIn: f.fadeIn ?? e.fadeIn, fadeOut: f.fadeOut ?? e.fadeOut };
}
var DEFAULT_LIP_SYNC = "ParamMouthOpenY";
var ModelRuntime = class _ModelRuntime {
  source;
  settingsPath;
  settings;
  model;
  instance;
  /**
   * Application tints of the art meshes (see {@link setTint}): RGBA per
   * drawable, 4 floats each, 1 where none is set. For renderers.
   */
  drawableTints;
  /** Changes whenever a tint changes, so a view knows to draw again. */
  tintVersion = 0;
  /** Art meshes with a tint, by index. */
  tinted = /* @__PURE__ */ new Set();
  animator;
  parameters;
  parts;
  /** The deformers in file order (warps and rotations), with their parents. */
  deformers;
  /** Parameters physics overwrites (weight 100 %), with their largest-weight model-parameter input. */
  physicsDriven;
  /**
   * Parameters physics overwrites (weight 100 %) while it runs, each with the
   * model parameters that drive it, largest weight first. While physics runs,
   * writing such a parameter (setParameter, a motion, head tracking) has no
   * visible effect: write a driving input instead, as look does with
   * `lookThroughPhysics`. Empty without physics.
   */
  physicsInputs;
  /** The parameter lip sync drives because the settings list none, or null. */
  lipSyncFallback;
  /** Problems with optional files and motions, one line each. */
  warnings;
  bundle;
  /** Events of recent frames, newest last (at most 20). */
  recentEvents = [];
  /** The latest frame's result, or null before the first frame. */
  lastFrame = null;
  lookThroughPhysics;
  onSound;
  dir;
  lastParams;
  lastParts;
  dirty = true;
  needsEvaluation = true;
  motions = /* @__PURE__ */ new Map();
  /** Motions that finished loading, for idle playback (which is synchronous). */
  readyMotions = /* @__PURE__ */ new Map();
  readySounds = /* @__PURE__ */ new Map();
  expressions = /* @__PURE__ */ new Map();
  pendingSound = null;
  /**
   * The start (by queue ticket) whose sound motion sync plays, and whether
   * that sound is already fading out.
   */
  motionSyncMotion = null;
  /** Motion-sync decodings of sounds, by path (null: not readable). */
  motionSyncSounds = /* @__PURE__ */ new Map();
  /** Accepted starts by queue ticket: where they came from, and their `ended` resolver. */
  starts = /* @__PURE__ */ new Map();
  endListeners = /* @__PURE__ */ new Set();
  /** Loads a model's files from a source and prepares it (see {@link ModelRuntime}). */
  static async load(source, settingsPath, options = {}) {
    const { moc, ...runtimeOptions } = options;
    let from = source;
    if (moc !== void 0) {
      settingsPath = resolveSettingsPath(source, settingsPath);
      from = await sourceWithMoc(source, settingsPath, mocInputBytes(moc));
    }
    const runtime = new _ModelRuntime(
      await loadModelBundle(from, settingsPath, loadOptionsOf(runtimeOptions)),
      runtimeOptions
    );
    runtime.baseSource = source;
    runtime.modelOrigin = moc === void 0 ? "file" : "data";
    await runtime.preloadGroup("Idle");
    return runtime;
  }
  /** The source without the model data given in place of its `.moc3` (for {@link withData}). */
  baseSource;
  modelOrigin = "file";
  /**
   * Where this runtime's model data comes from (experimental): "file" or
   * "data" when {@link source} serves it as the settings' `.moc3` (so
   * `NodeRenderer` can draw this runtime), "model" after {@link withModel}.
   */
  get modelSource() {
    return this.modelOrigin;
  }
  /** The options this runtime was made with (for {@link withModel}). */
  options;
  /** Physics strength and wind (see {@link setPhysicsStrength}, {@link setPhysicsWind}). */
  physicsStrengthValue = 1;
  /** The physics rate set, or null: the file's (see {@link setPhysicsRate}). */
  physicsRateValue = null;
  settingStrengths = /* @__PURE__ */ new Map();
  settingWinds = /* @__PURE__ */ new Map();
  windValue;
  /** The `loadMoc` options this runtime loads files with (from its {@link RuntimeOptions}). */
  get loadOptions() {
    return loadOptionsOf(this.options);
  }
  constructor(bundle, options = {}) {
    this.options = options;
    this.bundle = bundle;
    this.source = bundle.source;
    this.baseSource = bundle.source;
    this.settingsPath = bundle.settingsPath;
    this.model = bundle.model;
    this.dir = dirnameOf(bundle.settingsPath);
    this.warnings = [...bundle.warnings];
    this.lookThroughPhysics = options.lookThroughPhysics ?? true;
    this.stopClearsPriority = options.stopClearsPriority ?? true;
    this.onSound = options.onSound;
    const m = bundle.model;
    this.instance = new ModelInstance(m, { evaluation: options.evaluation });
    this.drawableTints = new Float32Array(4 * m.meshes.ids.length).fill(1);
    const paramIndex = new Map(m.parameters.ids.map((id, i) => [id, i]));
    this.parameters = displayLabels(m.parameters.ids, bundle.displayInfo, "parameters").map((l) => {
      const i = paramIndex.get(l.id);
      return {
        id: l.id,
        name: l.label,
        ...l.group !== void 0 ? { group: l.group } : {},
        min: m.parameters.min[i],
        max: m.parameters.max[i],
        default: m.parameters.defaults[i],
        blendShape: m.parameters.type[i] === 1
      };
    });
    const partIndex = new Map(m.parts.ids.map((id, i) => [id, i]));
    this.deformers = m.deformers.ids.map((id, i) => ({
      id,
      kind: m.deformers.kind[i] === 1 ? "rotation" : "warp",
      parent: m.deformers.parent[i] >= 0 ? m.deformers.ids[m.deformers.parent[i]] : null
    }));
    this.parts = displayLabels(m.parts.ids, bundle.displayInfo, "parts").map((l) => ({
      id: l.id,
      name: l.label,
      defaultOpacity: m.parts.initialOpacity[partIndex.get(l.id)]
    }));
    let settings = bundle.settings;
    const fallback = options.lipSyncFallback ?? DEFAULT_LIP_SYNC;
    this.lipSyncFallback = null;
    if (fallback !== false && parameterGroupIds(settings, "LipSync").length === 0 && m.parameters.ids.includes(fallback)) {
      this.lipSyncFallback = fallback;
      settings = {
        ...settings,
        groups: [
          ...settings.groups.filter((g) => g.name !== "LipSync"),
          { target: "Parameter", name: "LipSync", ids: [fallback] }
        ]
      };
    }
    this.settings = bundle.settings;
    const animation = options.animation;
    this.animator = new Animator(
      m,
      settings,
      { physics: bundle.physics, pose: bundle.pose, motionSync: bundle.motionSync },
      {
        ...animation,
        groupMotion: (group, index) => this.readyGroupMotion(group, index),
        onIdleStart: (index, started) => {
          if (started) {
            this.starts.set(this.animator.motions.lastTicket, {
              group: animation?.idleList ? null : "Idle",
              index
            });
            if (this.pendingSound) this.pendingSound.ticket = this.animator.motions.lastTicket;
          }
          animation?.onIdleStart?.(index, started);
        }
      }
    );
    if (this.animator.physics && options.holdPhysicsInZeroSteps)
      this.animator.physics.holdOnZeroSteps = true;
    if (options.physicsRate !== void 0) this.setPhysicsRate(options.physicsRate);
    const rigWind = this.animator.physics?.wind ?? animation?.wind ?? [0, 0];
    this.windValue = [rigWind[0], rigWind[1]];
    const driven = /* @__PURE__ */ new Map();
    const drivers = /* @__PURE__ */ new Map();
    if (this.animator.physics)
      for (const [dest, inputs] of this.animator.physics.overwrittenParameters()) {
        const list = inputs.filter((i) => m.parameters.ids.includes(i.source)).map((i) => ({ id: i.source, weight: i.weight, type: i.type, reflect: i.reflect })).sort((a, b) => b.weight - a.weight);
        drivers.set(dest, list);
        if (list[0]) driven.set(dest, list[0].id);
      }
    this.physicsDriven = driven;
    this.physicsInputs = drivers;
    this.updateLookTargets();
    this.lastParams = new Float32Array(m.parameters.ids.length).fill(NaN);
    this.lastParts = new Float32Array(m.parts.ids.length).fill(NaN);
  }
  // ------------------------------------------------------------ files
  /** Resolves a path relative to the settings file's directory to a source path. */
  resolve(path) {
    return joinPath(this.dir, path);
  }
  /**
   * Files of the source below the settings file's directory, relative to it,
   * or undefined if the source cannot list its files (HTTP).
   */
  get files() {
    const all = this.source.list();
    if (!all) return void 0;
    if (!this.dir) return [...all];
    const prefix = this.dir + "/";
    return all.filter((p) => p.startsWith(prefix)).map((p) => p.slice(prefix.length));
  }
  /** Motion groups of the settings, with their number of entries. */
  get motionGroups() {
    return this.settings.motions.map((g) => ({ name: g.group, count: g.entries.length }));
  }
  /** Names of the settings' expressions, in file order. */
  get expressionNames() {
    return this.settings.expressions.map((e) => e.name);
  }
  /** Hit areas of the settings: art-mesh ID and name (3t). */
  get hitAreas() {
    return this.settings.hitAreas.map((h) => ({ ...h }));
  }
  /** Reads and validates a motion file (path relative to the settings file). Cached. */
  loadMotion(path) {
    const p = this.resolve(path);
    let pending = this.motions.get(p);
    if (!pending) {
      pending = this.source.read(p).then((bytes) => parseMotion(bytes, p));
      this.motions.set(p, pending);
      pending.then(
        (motion) => this.readyMotions.set(p, motion),
        () => {
          this.readyMotions.set(p, null);
          this.motions.delete(p);
        }
      );
    }
    return pending;
  }
  /** Reads an expression file (path relative to the settings file). Cached. */
  loadExpression(path) {
    const p = this.resolve(path);
    let pending = this.expressions.get(p);
    if (!pending) {
      pending = this.source.read(p).then((bytes) => parseExpression(bytes, p));
      this.expressions.set(p, pending);
      pending.catch(() => this.expressions.delete(p));
    }
    return pending;
  }
  /**
   * Loads every motion of a settings group (and the entries' sounds), so the
   * group can play without waiting. Invalid files become warnings.
   */
  async preloadGroup(group) {
    const entries = this.settings.motions.find((g) => g.group === group)?.entries ?? [];
    await Promise.all(
      entries.map(async (entry) => {
        try {
          await this.loadMotion(entry.file);
        } catch (e) {
          this.warnings.push(`${entry.file}: ${e instanceof Error ? e.message : String(e)}`);
        }
        if (entry.sound) await this.loadSound(entry.sound);
      })
    );
  }
  async loadSound(path) {
    const p = this.resolve(path);
    const ready = this.readySounds.get(p);
    if (ready) return ready;
    let bytes;
    try {
      bytes = await this.source.read(p);
    } catch (e) {
      bytes = new Uint8Array(0);
      const err2 = e instanceof Error ? e : new Error(String(e));
      this.warnings.push(
        skippedSoundWarning(
          path,
          err2.name === "Error" ? err2.message : `${err2.name}: ${err2.message}`
        )
      );
    }
    let sound = null;
    try {
      sound = decodeWav(bytes);
    } catch {
      sound = null;
    }
    const r = { bytes, sound };
    this.readySounds.set(p, r);
    return r;
  }
  /** The idle path of the frame procedure: only motions that are already loaded can start. */
  readyGroupMotion(group, index) {
    const entry = this.settings.motions.find((g) => g.group === group)?.entries[index];
    if (!entry) return null;
    const p = this.resolve(entry.file);
    if (!this.readyMotions.has(p)) {
      void this.loadMotion(entry.file).catch(() => {
      });
      return null;
    }
    const r = { motion: this.readyMotions.get(p) };
    if (entry.fadeInTime !== void 0) r.fadeIn = entry.fadeInTime;
    if (entry.fadeOutTime !== void 0) r.fadeOut = entry.fadeOutTime;
    if (entry.sound) {
      const path = this.resolve(entry.sound);
      const s = this.readySounds.get(path);
      if (s) {
        r.sound = s.sound;
        if (s.bytes.length && r.motion)
          this.pendingSound = {
            motion: r.motion,
            path,
            bytes: s.bytes,
            ...entry.motionSync ? { motionSync: entry.motionSync } : {}
          };
      }
    }
    return r;
  }
  // ------------------------------------------------------------ values
  /**
   * A parameter's value in the latest frame: its base value with motions,
   * expressions and effects applied. An ID the model lacks reads its free
   * value (0 unless a motion wrote it).
   */
  getParameter(id) {
    return this.animator.values.get(id);
  }
  /**
   * A parameter's base value: what {@link setParameter} set, or what motions
   * left in it (the frame procedure keeps a motion's result, so it persists
   * after the motion ends). Expressions and effects (eye blink, breath,
   * look, physics, lip sync) apply on top of it; {@link getParameter} reads
   * the result. An ID the model lacks reads as in `getParameter`.
   */
  getParameterBase(id) {
    const v = this.animator.values;
    const i = v.index(id);
    return i < 0 ? v.get(id) : v.saved[i];
  }
  /**
   * Sets a parameter's base value. It persists like a motion's result (it is
   * restored every frame), and effects apply on top. It shows at the next
   * {@link update}; `update(0)` applies it at once. Returns false for an
   * unknown ID.
   */
  setParameter(id, value) {
    const i = this.animator.values.index(id);
    if (i < 0) return false;
    this.animator.setBaseParameter(i, value);
    this.dirty = true;
    return true;
  }
  /**
   * How far the idle animation moves a parameter, in [0, 1] (not reference
   * behavior): at 0 it leaves the parameter at its base value, so tracking
   * written with {@link setParameter} shows through; at 1 (the default) it
   * applies as usual. The idle animation is every motion started at the
   * idle priority (1): the settings' `Idle` group and motions started with
   * `priority: 1`. A curve that would move the parameter by w of the way to
   * its value moves it by w·weight. Other motions, expressions and effects
   * are not affected, nor are part-opacity curves. Change the weight over
   * frames to fade a handover. Values are limited to [0, 1]; returns false
   * for an unknown ID. NaN throws a RangeError.
   */
  setIdleWeight(id, weight) {
    if (Number.isNaN(weight)) throw new RangeError(`the idle weight of ${id} is NaN`);
    if (this.animator.values.index(id) < 0) return false;
    const w = Math.min(1, Math.max(0, weight));
    const weights = this.animator.motions.idleWeights;
    if (w === 1) weights.delete(id);
    else weights.set(id, w);
    this.dirty = true;
    return true;
  }
  /** A parameter's idle weight (see {@link setIdleWeight}); 1 unless set. */
  getIdleWeight(id) {
    return this.animator.motions.idleWeights.get(id) ?? 1;
  }
  /** The idle weights that are not 1, by parameter ID. */
  get idleWeights() {
    return new Map(this.animator.motions.idleWeights);
  }
  /** Every idle weight back to 1. */
  resetIdleWeights() {
    this.animator.motions.idleWeights.clear();
    this.dirty = true;
  }
  // ------------------------------------------------- physics strength, wind
  /**
   * The model's physics settings in file order: ID and display name (from
   * the file's dictionary, or the ID; `named` tells which). Empty without a
   * physics file.
   */
  get physicsSettings() {
    const file = this.animator.physics?.file;
    if (!file) return [];
    return file.settings.map((s) => {
      const entry = file.names.find((n) => n.id === s.id);
      return { id: s.id, name: entry ? entry.name : s.id, named: entry !== void 0 };
    });
  }
  /**
   * How strongly physics moves the model's parameters (not reference
   * behavior). Each physics output moves its parameter from c, its value
   * before the output is written, to r, the value the physics file's rule
   * gives; with a strength k the parameter becomes c + (r − c)·k instead.
   * At 0 physics leaves its parameters as they are; at 1 (the default) it is
   * the reference, bit for bit; above 1 it exaggerates, limited to each
   * parameter's range. The simulation itself runs unchanged: its inputs,
   * gravity and wind act as before, so changing the strength never makes
   * the pendulums jump. The model's strength multiplies each setting's own
   * ({@link setPhysicsSettingStrength}). Negative values are limited to 0;
   * NaN and ±∞ throw a RangeError.
   */
  setPhysicsStrength(strength) {
    this.physicsStrengthValue = checkedStrength(strength, "the physics strength");
    if (this.animator.physics) this.animator.physics.strength = this.physicsStrengthValue;
    this.dirty = true;
  }
  /** The model's physics strength (see {@link setPhysicsStrength}); 1 unless set. */
  get physicsStrength() {
    return this.physicsStrengthValue;
  }
  /**
   * One physics setting's strength, by its ID (see {@link physicsSettings}):
   * it multiplies the model's strength for that setting's outputs (see
   * {@link setPhysicsStrength}). Returns false for an unknown ID.
   */
  setPhysicsSettingStrength(id, strength) {
    const k = checkedStrength(strength, `the physics strength of ${id}`);
    const rig = this.animator.physics;
    const indices = rig ? rig.file.settings.flatMap((s, i) => s.id === id ? [i] : []) : [];
    if (indices.length === 0) return false;
    for (const i of indices) rig.settingStrengths[i] = k;
    if (k === 1) this.settingStrengths.delete(id);
    else this.settingStrengths.set(id, k);
    this.dirty = true;
    return true;
  }
  /** A physics setting's strength (see {@link setPhysicsSettingStrength}); 1 unless set. */
  getPhysicsSettingStrength(id) {
    return this.settingStrengths.get(id) ?? 1;
  }
  /** The physics settings' strengths that are not 1, by setting ID. */
  get physicsSettingStrengths() {
    return new Map(this.settingStrengths);
  }
  /** The model's physics strength and every setting's back to 1. */
  resetPhysicsStrengths() {
    this.physicsStrengthValue = 1;
    this.settingStrengths.clear();
    const rig = this.animator.physics;
    if (rig) {
      rig.strength = 1;
      rig.settingStrengths.fill(1);
    }
    this.dirty = true;
  }
  /**
   * The physics wind V (3n.2), a force added to every pendulum particle's,
   * in the physics' own units (gravity is (0, −1)), read at every physics
   * step: a change takes effect from the next one. Default (0, 0), or the
   * `animation.wind` option. Non-finite values throw a RangeError.
   */
  setPhysicsWind(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y))
      throw new RangeError(`the physics wind (${x}, ${y}) is not finite`);
    this.windValue = [x, y];
    if (this.animator.physics) this.animator.physics.wind = [x, y];
    this.dirty = true;
  }
  /** The physics wind (see {@link setPhysicsWind}). */
  get physicsWind() {
    return [this.windValue[0], this.windValue[1]];
  }
  /**
   * How much of the wind one physics setting feels, by its ID (not
   * reference behavior): its pendulum particles get the wind V times
   * `multiplier` instead of V, at every step and in the settle procedure.
   * 1, the default, is the reference, bit for bit; 0 shields the setting
   * from the wind; 2 doubles it; a negative multiplier turns it around. The
   * wind is a force, so the pendulums respond over the next steps; nothing
   * jumps. Gravity and the strengths are unaffected. Returns false for an
   * unknown ID; a non-finite multiplier throws a RangeError.
   */
  setPhysicsSettingWind(id, multiplier) {
    if (!Number.isFinite(multiplier))
      throw new RangeError(`the wind multiplier of ${id} (${multiplier}) is not finite`);
    const rig = this.animator.physics;
    const indices = rig ? rig.file.settings.flatMap((s, i) => s.id === id ? [i] : []) : [];
    if (indices.length === 0) return false;
    for (const i of indices) rig.settingWinds[i] = multiplier;
    if (multiplier === 1) this.settingWinds.delete(id);
    else this.settingWinds.set(id, multiplier);
    this.dirty = true;
    return true;
  }
  /** A physics setting's wind multiplier (see {@link setPhysicsSettingWind}); 1 unless set. */
  getPhysicsSettingWind(id) {
    return this.settingWinds.get(id) ?? 1;
  }
  /** The physics settings' wind multipliers that are not 1, by setting ID. */
  get physicsSettingWinds() {
    return new Map(this.settingWinds);
  }
  /** Every setting's wind multiplier back to 1 (the wind itself stays). */
  resetPhysicsSettingWinds() {
    this.settingWinds.clear();
    this.animator.physics?.settingWinds.fill(1);
    this.dirty = true;
  }
  /**
   * The physics simulation rate, in steps per second (not reference
   * behavior): the pendulums advance in steps of 1/rate seconds, and each
   * frame's outputs are interpolated between the last two steps (3n.3). 0
   * steps once per frame, by the frame's length. Null restores the physics
   * file's `Fps`. A change takes effect from the next frame; the pendulums
   * do not jump. Above 1000, below 0 or non-finite throws a RangeError.
   */
  setPhysicsRate(rate) {
    if (rate !== null && !(Number.isFinite(rate) && rate >= 0 && rate <= 1e3))
      throw new RangeError(`the physics rate ${rate} is not from 0 to 1000 steps per second`);
    this.physicsRateValue = rate;
    if (this.animator.physics) this.animator.physics.rate = rate;
    this.dirty = true;
  }
  /**
   * The physics rate in use, in steps per second (0: once per frame): the
   * one set ({@link setPhysicsRate}), or the physics file's `Fps`. 0 without
   * physics.
   */
  get physicsRate() {
    return this.animator.physics?.stepRate ?? this.physicsRateValue ?? 0;
  }
  /**
   * A copy of the physics simulation's state now, or null without physics:
   * every pendulum's particles, the last outputs and the step timing (see
   * `PhysicsState`). For an editor that scrubs a timeline: save the state
   * after a frame, and {@link restorePhysicsState} later continues from
   * there bit for bit. The options (gravity, wind, strengths, rate) are not
   * part of it.
   */
  savePhysicsState() {
    return this.animator.physics?.saveState() ?? null;
  }
  /**
   * Puts the physics simulation back in a saved state ({@link
   * savePhysicsState}): the next frame continues exactly as the frame after
   * the save did, given the same parameter values, frame lengths and
   * options. The parameters physics drives show the restored pose from the
   * next frame (with `holdPhysicsInZeroSteps`, a frame of 0 s shows it).
   * RangeError when the model has no physics or the state was saved from
   * other physics settings.
   */
  restorePhysicsState(state) {
    const rig = this.animator.physics;
    if (!rig) throw new RangeError("the model has no physics");
    rig.restoreState(state);
    this.dirty = true;
  }
  // ----------------------------------------------------------- motion sync
  /**
   * The settings of the model's motion-sync file, in file order: ID,
   * dictionary name, and whether Mochi2D can run it. Empty without a file.
   */
  get motionSyncSettings() {
    return (this.bundle.motionSync?.settings ?? []).map((s) => ({
      id: s.id,
      name: s.name,
      usable: s.usable
    }));
  }
  /** A setting by dictionary name or ID, or the first usable one. */
  motionSyncSetting(ref) {
    const file = this.bundle.motionSync;
    if (!file) return null;
    if (ref === void 0) return file.settings.find((s2) => s2.usable) ?? null;
    const s = findMotionSyncSetting(file, ref);
    if (!s) throw new RangeError(`${file.label}: no motion-sync setting "${ref}"`);
    return s;
  }
  /** Binds the sound of the start `ticket` to its entry's setting (see the motion-sync docs). */
  bindMotionSound(ticket, path, bytes, ref, clock) {
    const driver = this.animator.motionSync;
    const file = this.bundle.motionSync;
    if (!driver || !file) {
      this.warnings.push(
        `${path}: the motion names motion-sync setting "${ref}", but the model has no motion-sync file`
      );
      return;
    }
    const setting = findMotionSyncSetting(file, ref);
    if (!setting || !setting.usable) {
      this.warnings.push(
        `${path}: motion-sync setting "${ref}" ${setting ? "cannot run" : "is not in the file"}; the sound plays without motion sync`
      );
      return;
    }
    let sound = this.motionSyncSounds.get(path);
    if (sound === void 0) {
      try {
        sound = decodeMotionSyncWav(bytes);
      } catch (e) {
        sound = null;
        this.warnings.push(
          `${path}: ${e instanceof Error ? e.message : String(e)}; no motion sync`
        );
      }
      this.motionSyncSounds.set(path, sound);
    }
    if (!sound) return;
    driver.playSound(
      setting,
      sound,
      typeof clock === "function" ? clock : null
    );
    this.takeMotionSyncWarnings();
    this.motionSyncMotion = { ticket, fading: false };
    this.dirty = true;
  }
  takeMotionSyncWarnings() {
    const w = this.animator.motionSync?.warnings;
    if (w?.length) this.warnings.push(...w.splice(0));
  }
  /**
   * Plays a sound through motion sync (not reference behavior: Mochi2D's own
   * analysis drives the mouth): WAV bytes, or decoded channels. `setting` is a
   * dictionary name or ID, by default the first usable setting. `clock`
   * gives the playback position in seconds (an audio clock); without one, the
   * position is the sum of the frames' steps. The app plays the audio itself.
   * Returns false when the model has no usable motion-sync setting; throws a
   * RangeError for an unknown setting, and a `MotionSyncAudioError` for WAV
   * bytes it cannot read.
   */
  startMotionSync(sound, options = {}) {
    const driver = this.animator.motionSync;
    const setting = this.motionSyncSetting(options.setting);
    if (!driver || !setting) return false;
    const decoded = sound instanceof Uint8Array ? decodeMotionSyncWav(sound) : sound;
    const ok = driver.playSound(setting, decoded, options.clock ?? null);
    this.motionSyncMotion = null;
    this.takeMotionSyncWarnings();
    this.dirty = true;
    return ok;
  }
  /**
   * A live input (a microphone, an audio stream) drives the mouth through
   * `setting` (default the first usable one) until replaced or removed with
   * null (the mouth then settles to its Silence shape). Returns false when
   * the model has no usable motion-sync setting.
   */
  setMotionSyncInput(input, setting) {
    const driver = this.animator.motionSync;
    if (!driver) return false;
    if (!input) {
      driver.stop();
      return true;
    }
    const s = this.motionSyncSetting(setting);
    if (!s) return false;
    const ok = driver.setInput(s, input);
    this.takeMotionSyncWarnings();
    this.dirty = true;
    return ok;
  }
  /**
   * Ends motion sync's sound or input: after `fade` seconds of fading (a
   * sound only), the mouth settles to its Silence shape and motion sync
   * stops writing.
   */
  stopMotionSync(fade = 0) {
    this.animator.motionSync?.stop(fade);
  }
  /**
   * The latest motion-sync tick: the setting, the level (dBFS), the element
   * weights (Silence, A, I, U, E, O; they sum to 1), and the values written.
   * Null while nothing is bound. Updated at every tick (`SampleRate` per
   * second at most).
   */
  get motionSync() {
    return this.animator.motionSync?.tick ?? null;
  }
  /** What motion sync plays: the decoded sound or the live input, or null. */
  get motionSyncSource() {
    return this.animator.motionSync?.source ?? null;
  }
  /** Calls `listener` at every motion-sync tick; returns a function that removes it. */
  onMotionSyncTick(listener) {
    return this.animator.motionSync?.onTick(listener) ?? (() => {
    });
  }
  /** The voice profile motion sync analyzes with, or null (the neutral synthetic voice). */
  get voiceProfile() {
    return this.animator.motionSync?.profile ?? null;
  }
  /** Sets the voice profile (from `VoiceCalibration.profile()`), or null. */
  setVoiceProfile(profile) {
    this.animator.motionSync?.setProfile(profile);
  }
  /** Sets every parameter's base value back to its default. */
  resetParameters() {
    const ids = this.model.parameters.ids;
    for (let i = 0; i < ids.length; i++)
      this.animator.setBaseParameter(i, this.model.parameters.defaults[i]);
    this.dirty = true;
  }
  getPartOpacity(id) {
    return this.animator.values.partOpacity(id);
  }
  setPartOpacity(id, value) {
    this.animator.setPartOpacity(id, value);
    this.dirty = true;
  }
  // ------------------------------------------------------------ tints
  /**
   * Tints an art mesh, until cleared (not reference behavior): `rgba` is
   * `[r, g, b]` or `[r, g, b, a]`. The drawn color, after the mesh's
   * multiply and screen colors, is multiplied by r, g and b, in [0, 2]:
   * below 1 a tint darkens, 1 leaves the mesh as it is, and above 1 it
   * brightens, the color limited to 1 (white) per channel. Its opacity is
   * multiplied by a, in [0, 1] (default 1). The mesh still masks as before
   * (masks use no colors or opacities). Values are limited to those ranges;
   * a value that is not finite throws a RangeError. Returns false for an
   * unknown ID.
   */
  setTint(meshId, rgba) {
    if (rgba.length !== 3 && rgba.length !== 4)
      throw new RangeError(`a tint is [r, g, b] or [r, g, b, a], not ${rgba.length} numbers`);
    for (const x of rgba)
      if (typeof x !== "number" || !Number.isFinite(x))
        throw new RangeError(`tint of ${meshId}: ${String(x)} is not a finite number`);
    const d = this.model.meshes.ids.indexOf(meshId);
    if (d < 0) return false;
    const t = this.drawableTints;
    for (let k = 0; k < 4; k++)
      t[4 * d + k] = Math.min(k < 3 ? MAX_TINT : 1, Math.max(0, rgba[k] ?? 1));
    this.tinted.add(d);
    this.tintVersion++;
    return true;
  }
  /** Removes an art mesh's tint. Returns false for an unknown ID or a mesh without one. */
  clearTint(meshId) {
    const d = this.model.meshes.ids.indexOf(meshId);
    if (d < 0 || !this.tinted.delete(d)) return false;
    this.drawableTints.fill(1, 4 * d, 4 * d + 4);
    this.tintVersion++;
    return true;
  }
  /** Removes every tint. */
  clearTints() {
    if (this.tinted.size === 0) return;
    this.tinted.clear();
    this.drawableTints.fill(1);
    this.tintVersion++;
  }
  /** An art mesh's tint as `[r, g, b, a]` (stored as float32), or null without one. */
  getTint(meshId) {
    const d = this.model.meshes.ids.indexOf(meshId);
    if (d < 0 || !this.tinted.has(d)) return null;
    const t = this.drawableTints;
    return [t[4 * d], t[4 * d + 1], t[4 * d + 2], t[4 * d + 3]];
  }
  /** The tinted art meshes: ID → `[r, g, b, a]`. */
  get tints() {
    const ids = this.model.meshes.ids;
    return new Map(
      [...this.tinted].sort((a, b) => a - b).map((d) => [ids[d], this.getTint(ids[d])])
    );
  }
  /** {@link drawableTints} when a tint is set, else null (renderers then skip tinting). */
  get activeTints() {
    return this.tinted.size > 0 ? this.drawableTints : null;
  }
  /** The model opacity of the latest frame (3u). */
  get opacity() {
    return this.animator.values.modelOpacity;
  }
  // ------------------------------------------------------------ effects
  /** Whether a component runs; components the model lacks are reported off. */
  effect(name2) {
    return this.effectAvailable(name2) && this.animator.enabled[name2];
  }
  /** Whether the model has what a component needs (a physics file, an EyeBlink group, …). */
  effectAvailable(name2) {
    const a = this.animator;
    switch (name2) {
      case "physics":
        return a.physics !== null;
      case "eyeBlink":
        return a.eyeBlink !== null;
      case "lipSync":
        return a.lipSync !== null;
      case "pose":
        return a.pose !== null;
      case "motionSync":
        return a.motionSync !== null;
      case "idle":
        return a.idleCount > 0;
      default:
        return true;
    }
  }
  setEffect(name2, on) {
    this.animator.enabled[name2] = on;
    if (name2 === "physics") this.updateLookTargets();
    if (name2 === "look" && !on) this.animator.setLookTarget(0, 0);
    this.dirty = true;
  }
  /** `stopMotions()` clears the current priority (convenience). */
  stopClearsPriority;
  /** Look writes the physics input of a target that physics overwrites (convenience). */
  updateLookTargets() {
    const m = this.model;
    const redirect = this.lookThroughPhysics && this.animator.enabled.physics && this.animator.physics !== null;
    const range = (id) => {
      const i = m.parameters.ids.indexOf(id);
      return i < 0 ? 1 : m.parameters.max[i] - m.parameters.min[i] || 1;
    };
    this.animator.look.entries = REFERENCE_LOOK.map((e) => {
      const src = redirect ? this.physicsDriven.get(e.id) : void 0;
      if (!src) return e;
      const s = range(src) / range(e.id);
      return { id: src, fx: e.fx * s, fy: e.fy * s, fxy: e.fxy * s };
    });
  }
  /** The look targets in use, as target and written parameter. */
  lookRouting() {
    return REFERENCE_LOOK.map((e, k) => ({
      target: e.id,
      writes: this.animator.look.entries[k].id
    }));
  }
  // ------------------------------------------------------------ motions
  /**
   * Starts motion `index` of a settings group (a random one when omitted),
   * with the entry's fades and sound. Resolves to the playback (with an
   * `ended` promise), or false when the start is refused by priority (3l.4);
   * rejects for an unknown group or a file that fails validation.
   */
  async startMotion(group, index, options = {}) {
    const entries = this.settings.motions.find((g) => g.group === group)?.entries;
    if (!entries || entries.length === 0)
      throw new Error(`${this.settingsPath}: no motion group "${group}"`);
    const i = index ?? Math.floor(Math.random() * entries.length);
    const entry = entries[i];
    if (!entry) throw new RangeError(`motion group "${group}" has no entry ${i}`);
    const motion = await this.loadMotion(entry.file);
    const sound = entry.sound && options.sound !== false ? await this.loadSound(entry.sound) : void 0;
    const accepted = this.animator.startMotion(
      {
        motion,
        ...entry.fadeInTime !== void 0 ? { fadeIn: entry.fadeInTime } : {},
        ...entry.fadeOutTime !== void 0 ? { fadeOut: entry.fadeOutTime } : {},
        ...sound ? { sound: sound.sound } : {}
      },
      this.motionStart(options)
    );
    if (accepted && sound && sound.bytes.length && entry.sound) {
      const clock = this.onSound?.(this.resolve(entry.sound), sound.bytes);
      if (entry.motionSync && motion)
        this.bindMotionSound(
          this.animator.motions.lastTicket,
          this.resolve(entry.sound),
          sound.bytes,
          entry.motionSync,
          clock
        );
    }
    this.dirty = true;
    return accepted ? this.playback(motion, group, i) : false;
  }
  /**
   * Starts a motion file (path relative to the settings file) with its own
   * fades. Resolves to the playback, or false when refused by priority.
   */
  async startMotionFile(path, options = {}) {
    return this.playMotion(await this.loadMotion(path), options);
  }
  /** Starts an already parsed motion: the playback, or false when refused by priority. */
  playMotion(motion, options = {}) {
    const accepted = this.animator.startMotion({ motion }, this.motionStart(options));
    this.dirty = true;
    return accepted ? this.playback(motion, null, null) : false;
  }
  /** The playback of the start just accepted. */
  playback(motion, group, index) {
    const record2 = { group, index };
    const ended = new Promise((resolve) => record2.resolve = resolve);
    this.starts.set(this.animator.motions.lastTicket, record2);
    return { motion: motion.label, group, index, ended };
  }
  motionStart(o) {
    return {
      priority: o.priority ?? 2,
      loop: o.loop ?? false,
      ...o.fadeIn !== void 0 ? { fadeIn: o.fadeIn } : {},
      ...o.fadeOut !== void 0 ? { fadeOut: o.fadeOut } : {},
      ...o.weight !== void 0 ? { weight: o.weight } : {},
      ...o.hold ? { hold: true } : {},
      ...o.blinkWhileHeld === false ? { blinkWhileHeld: false } : {}
    };
  }
  /**
   * Calls `listener` for every motion that ends (each motion once; see
   * {@link MotionEnd}), idle motions included. Returns a function that
   * removes the listener.
   */
  onMotionEnd(listener) {
    this.endListeners.add(listener);
    return () => this.endListeners.delete(listener);
  }
  /** Resolves the playbacks of ended motions and tells the listeners. */
  reportEnds(ends) {
    if (ends.length === 0) return;
    const queueEmpty = this.animator.motions.empty;
    for (const e of ends) {
      const ms = this.motionSyncMotion;
      if (ms && e.ticket === ms.ticket) {
        this.motionSyncMotion = null;
        if (e.reason !== "finished" && !ms.fading) this.animator.motionSync?.stop(0);
      }
      const start = this.starts.get(e.ticket);
      this.starts.delete(e.ticket);
      const end = {
        motion: e.motion.label,
        group: start?.group ?? null,
        index: start?.index ?? null,
        reason: e.reason,
        queueEmpty
      };
      start?.resolve?.(end);
      for (const listener of [...this.endListeners]) listener(end);
    }
  }
  /**
   * Stops all motions (their playbacks end with "stopped"). By default this
   * also clears the current priority, so the next start is accepted (the
   * frame procedure itself only clears it when an advance empties the queue,
   * C19); see `RuntimeOptions.stopClearsPriority`.
   */
  stopMotions() {
    this.animator.stopMotions();
    if (this.stopClearsPriority) this.animator.motions.currentPriority = 0;
    this.dirty = true;
    this.reportEnds(this.animator.motions.takeEnds());
  }
  /** Labels (paths) of the motions in the queue, oldest first. */
  get playingMotions() {
    return this.animator.motions.motions.map((m) => m.label);
  }
  // -------------------------------------------------------- expressions
  /**
   * Starts an expression by its settings name, or by file path (relative to
   * the settings file) when no expression has that name. `fades` replaces
   * the file's fade-in and fade-out times (seconds) for this start.
   */
  async setExpression(nameOrPath, fades) {
    checkFades(fades);
    const named = this.settings.expressions.find((e) => e.name === nameOrPath);
    this.playExpression(
      withFades(await this.loadExpression(named ? named.file : nameOrPath), fades)
    );
  }
  playExpression(expression) {
    this.animator.startExpression(expression);
    this.dirty = true;
  }
  /**
   * Fades the current expressions out: starts an empty expression with the
   * newest one's fade-out time, or `fades.fadeOut` seconds.
   */
  clearExpression(fades) {
    checkFades(fades);
    const list = this.animator.expressions.expressions;
    const newest = list[list.length - 1];
    if (!newest) return;
    const t = fades?.fadeOut ?? newest.fadeOut;
    this.playExpression({ label: "(none)", fadeIn: t, fadeOut: t, parameters: [] });
  }
  /** Labels (paths) of the expressions in the queue, oldest first. */
  get playingExpressions() {
    return this.animator.expressions.expressions.map((e) => e.label);
  }
  /** The source path an expression name or path stands for. */
  expressionPath(nameOrPath) {
    const named = this.settings.expressions.find((e) => e.name === nameOrPath);
    return this.resolve(named ? named.file : nameOrPath);
  }
  /**
   * Adds an expression on top of the others, with its file's fade-in (not
   * reference behavior): several can show at once, applied in the order they
   * were added, after the expression of {@link setExpression}, which keeps
   * replacing. Resolves true, or false when it is already added.
   */
  async addExpression(nameOrPath, fades) {
    checkFades(fades);
    const named = this.settings.expressions.find((e) => e.name === nameOrPath);
    const expression = withFades(await this.loadExpression(named ? named.file : nameOrPath), fades);
    const added = this.animator.expressionLayers.add(expression);
    this.dirty = true;
    return added;
  }
  /**
   * Fades out an expression added with {@link addExpression}, with its
   * fade-out (the file's, the one {@link addExpression} gave, or
   * `fades.fadeOut` seconds); without a name (or with null), every added
   * one. Returns whether one was removed.
   */
  removeExpression(nameOrPath, fades) {
    checkFades(fades);
    const label = nameOrPath == null ? null : this.expressionPath(nameOrPath);
    const n = this.animator.expressionLayers.remove(label, fades?.fadeOut);
    this.dirty = true;
    return n > 0;
  }
  /** Labels (paths) of the expressions added with {@link addExpression} and not removed, oldest first. */
  get addedExpressions() {
    return this.animator.expressionLayers.active.map((e) => e.label);
  }
  // --------------------------------------------------- look and lip sync
  /** Sets the look target: x right and y up, in [−1, 1] (3r). */
  lookAt(x, y) {
    this.animator.setLookTarget(x, y);
    this.dirty = true;
  }
  /** Returns the look target to the center. */
  releaseLook() {
    this.lookAt(0, 0);
  }
  /** Starts lip sync on a decoded sound; null stops it. */
  startLipSync(sound) {
    this.animator.startSound(sound);
    this.dirty = true;
  }
  /** Starts lip sync on a WAV file (3s.1). Returns false (and stops lip sync) if it cannot be analysed. */
  startLipSyncWav(bytes) {
    let sound = null;
    if (bytes)
      try {
        sound = decodeWav(bytes);
      } catch {
        sound = null;
      }
    this.startLipSync(sound);
    return sound !== null && this.animator.lipSync !== null;
  }
  /**
   * Adds a live lip-sync input, such as a microphone (`LiveLipSync`, not
   * reference behavior), or removes it with null. Every frame while the
   * lip-sync effect is on, its value is combined with the lip-sync
   * parameters by `mix` (added by default, after a playing sound; see
   * {@link LiveLipSyncMix}). Returns false when the model has no lip sync.
   */
  setLiveLipSync(source, mix = "add") {
    this.dirty = true;
    return this.animator.setLiveLipSync(source, mix);
  }
  /** The live lip-sync input, or null. */
  get liveLipSync() {
    return this.animator.lipSync?.liveSource ?? null;
  }
  /** How the live input combines with the lip-sync parameters (see {@link LiveLipSyncMix}). */
  get liveLipSyncMix() {
    return this.animator.lipSync?.liveMix ?? "add";
  }
  set liveLipSyncMix(mix) {
    if (this.animator.lipSync) this.animator.lipSync.liveMix = mix;
    this.dirty = true;
  }
  // ------------------------------------------------------------- frames
  /** Marks the model as changed, so the next frame runs even with a zero step. */
  touch() {
    this.dirty = true;
  }
  /**
   * Runs one frame of the procedure of 3j (steps 1–4) with step `dt`
   * seconds. A zero step with nothing changed is skipped (returns null).
   */
  animate(dt) {
    if (dt === 0 && !this.dirty) return null;
    const r = this.animator.frame(dt);
    this.lastFrame = r;
    const sound = this.pendingSound;
    this.pendingSound = null;
    if (sound && sound.ticket !== void 0 && this.animator.motions.motions.includes(sound.motion)) {
      const clock = this.onSound?.(sound.path, sound.bytes);
      if (sound.motionSync)
        this.bindMotionSound(sound.ticket, sound.path, sound.bytes, sound.motionSync, clock);
    }
    const ms = this.motionSyncMotion;
    if (ms && !ms.fading) {
      const fade = this.animator.motions.fadeOutOf(ms.ticket);
      if (fade !== null) {
        ms.fading = true;
        this.animator.motionSync?.stop(fade);
      }
    }
    for (const e of r.events) this.recentEvents.push(e);
    if (this.recentEvents.length > 20) this.recentEvents.splice(0, this.recentEvents.length - 20);
    this.reportEnds(r.ends);
    this.dirty = false;
    const v = this.animator.values;
    const same = v.values.every((x, i) => Object.is(x, this.lastParams[i])) && v.partOpacities.every((x, i) => Object.is(x, this.lastParts[i]));
    if (!same) {
      this.lastParams.set(v.values);
      this.lastParts.set(v.partOpacities);
      this.needsEvaluation = true;
    }
    return { ...r, changed: !same };
  }
  /** Evaluates the model with the current values (3j step 5) if they changed. Returns whether it did. */
  evaluate() {
    if (!this.needsEvaluation) return false;
    this.animator.applyTo(this.instance);
    this.instance.evaluate();
    this.needsEvaluation = false;
    return true;
  }
  /**
   * In-place value patches (see {@link ModelInstance.patch}): new values for
   * keyform positions, opacities, draw orders, colors, rotation values and
   * glue intensities and weights, by their MocData array and index. Like a
   * parameter change, they show at the next {@link update} (in a view, the
   * next frame); `update(0)` applies them at once. Throws, and applies
   * nothing, for an array that cannot be patched or elements outside it.
   */
  patch(patches) {
    this.instance.patch(patches);
    this.needsEvaluation = true;
    this.dirty = true;
  }
  /**
   * A runtime for other data of this model (an editor's structural edit):
   * the same settings, files, source and options with `model` in place of
   * the `.moc3`. It starts from this runtime's parameter base values, part
   * opacities, idle weights, tints and effect switches, matched by ID, and reuses the motion,
   * expression and sound files already read. Playing motions, expressions
   * and listeners do not carry over. This runtime is unchanged.
   */
  async withModel(model) {
    return this.derive(model, this.bundle.source, "model");
  }
  async derive(model, source, origin) {
    const moc = `${this.settings.moc}: `;
    const next = new _ModelRuntime(
      {
        ...this.bundle,
        source,
        model,
        warnings: [
          ...model.loadWarnings.map((w) => moc + w),
          ...this.bundle.warnings.filter((w) => !w.startsWith(moc))
        ]
      },
      this.options
    );
    const saved = this.animator.values.saved;
    this.model.parameters.ids.forEach((id, i) => next.setParameter(id, saved[i]));
    for (const p of this.parts) next.setPartOpacity(p.id, this.getPartOpacity(p.id));
    for (const name2 of Object.keys(this.animator.enabled))
      next.setEffect(name2, this.animator.enabled[name2]);
    for (const [id, w] of this.animator.motions.idleWeights) next.setIdleWeight(id, w);
    next.setVoiceProfile(this.voiceProfile);
    next.setPhysicsStrength(this.physicsStrengthValue);
    for (const [id, k] of this.settingStrengths) next.setPhysicsSettingStrength(id, k);
    for (const [id, k] of this.settingWinds) next.setPhysicsSettingWind(id, k);
    next.setPhysicsWind(...this.windValue);
    next.setPhysicsRate(this.physicsRateValue);
    for (const [id, rgba] of this.tints) next.setTint(id, rgba);
    if (this.liveLipSync) next.setLiveLipSync(this.liveLipSync, this.liveLipSyncMix);
    const sync = this.animator.motionSync;
    const input = sync?.source;
    if (sync?.playing && input && "read" in input && sync.setting)
      next.setMotionSyncInput(input, sync.setting.id || sync.setting.name);
    for (const [k, v] of this.motions) next.motions.set(k, v);
    for (const [k, v] of this.readyMotions) next.readyMotions.set(k, v);
    for (const [k, v] of this.readySounds) next.readySounds.set(k, v);
    for (const [k, v] of this.expressions) next.expressions.set(k, v);
    next.baseSource = this.baseSource;
    next.modelOrigin = origin;
    await next.preloadGroup("Idle");
    return next;
  }
  /**
   * {@link withModel} from `.moc3` bytes, or from {@link MocData} of a
   * `version` (written with `writeMoc`), loaded with this runtime's options.
   * The new runtime's {@link source} serves these bytes as the settings'
   * `.moc3`, so `NodeRenderer` draws its model. Rejects with the errors of
   * `writeMoc` and `loadMoc` (`MocWriteError`, `MocFormatError`).
   */
  async withData(moc, version) {
    let bytes;
    if (moc instanceof Uint8Array || moc instanceof ArrayBuffer) bytes = mocInputBytes(moc);
    else {
      if (version === void 0) throw new TypeError("MocData needs its version");
      bytes = mocInputBytes({ data: moc, version });
    }
    const model = loadMoc(bytes, this.loadOptions);
    const mocPath = joinPath(dirnameOf(this.settingsPath), this.settings.moc);
    return this.derive(model, sourceWithMocAt(this.baseSource, mocPath, bytes), "data");
  }
  /** {@link animate} then {@link evaluate}. */
  update(dt) {
    const r = this.animate(dt);
    this.evaluate();
    return r;
  }
  // ------------------------------------------------------------ mapping
  /**
   * Maps points from a deformer's input space (a warp's normalized grid
   * space, a rotation's local space) to model units through the deformer's
   * world form at the latest evaluation, its ancestors included, exactly as
   * the evaluator maps the vertices of its child meshes (outside regions of
   * warps included). `deformer` is a deformer ID, or null for none: the
   * points are then already in model space. `points` holds x, y pairs. With
   * `jacobian`, also the 2×2 Jacobian at each point, analytic per region.
   * Throws for an unknown deformer ID.
   */
  mapPoints(deformer, points, options = {}) {
    const d = deformer === null ? -1 : this.model.deformers.ids.indexOf(deformer);
    if (d < 0 && deformer !== null) throw new RangeError(`no deformer "${deformer}"`);
    const space = options.space ?? "model";
    const mapped = { points: this.instance.mapPoints(d, points, space) };
    if (options.jacobian) mapped.jacobians = this.instance.mapJacobians(d, points, space);
    return mapped;
  }
  // ----------------------------------------------------------- hit tests
  /** Bounding box of a drawable's vertices from the latest evaluation (model units, y up). */
  drawableBounds(id) {
    const d = this.model.meshes.ids.indexOf(id);
    return d < 0 ? null : vertexBounds(this.instance.drawableVertices[d]);
  }
  /** The settings' hit areas with their boxes from the latest evaluation (3t). */
  hitAreaBounds() {
    return this.settings.hitAreas.flatMap((a) => {
      const bounds = this.drawableBounds(a.id);
      return bounds ? [{ id: a.id, name: a.name || a.id, bounds }] : [];
    });
  }
  /** Names (or IDs) of the hit areas whose box contains the point (model units, 3t). */
  hitAreasAt(x, y) {
    return this.hitAreaBounds().filter((a) => inside(a.bounds, x, y)).map((a) => a.name);
  }
  /** The topmost drawn drawable (visible, opacity above 0) whose box contains the point, or null. */
  drawableAt(x, y) {
    const inst = this.instance;
    const ids = this.model.meshes.ids;
    let top = -1;
    for (let d = 0; d < ids.length; d++)
      if (inst.drawableVisible[d] && inst.drawableOpacity[d] > 0 && inside(vertexBounds(inst.drawableVertices[d]), x, y)) {
        if (top < 0 || inst.drawableRenderOrder[d] > inst.drawableRenderOrder[top]) top = d;
      }
    return top < 0 ? null : ids[top];
  }
};
var inside = (b, x, y) => b.minX <= x && x <= b.maxX && b.minY <= y && y <= b.maxY;
function loadOptionsOf(o) {
  return {
    ...o.strictDrawOrders ? { drawOrderRange: "reject" } : {},
    ...o.nonFiniteOpacity ? { nonFiniteOpacity: o.nonFiniteOpacity } : {},
    ...o.offscreenKeyformRange ? { offscreenKeyformRange: o.offscreenKeyformRange } : {}
  };
}
function checkedStrength(k, what) {
  if (!Number.isFinite(k)) throw new RangeError(`${what} is ${k} (not finite)`);
  return Math.max(0, k);
}

// src/core/image/png-info.ts
var SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
function readPngInfo(bytes) {
  if (bytes.length < 33) return null;
  for (let i = 0; i < 8; i++) if (bytes[i] !== SIGNATURE[i]) return null;
  const be322 = (o) => (bytes[o] << 24 | bytes[o + 1] << 16 | bytes[o + 2] << 8 | bytes[o + 3]) >>> 0;
  if (be322(8) !== 13) return null;
  if (String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]) !== "IHDR") return null;
  const width = be322(16);
  const height = be322(20);
  if (width === 0 || height === 0) return null;
  return {
    width,
    height,
    bitDepth: bytes[24],
    colorType: bytes[25],
    interlaced: bytes[28] === 1
  };
}

// src/core/image/image-headers.ts
var ImageHeaderError = class extends Error {
};
var be16 = (b, o) => b[o] << 8 | b[o + 1];
var be32 = (b, o) => (b[o] << 24 | b[o + 1] << 16 | b[o + 2] << 8 | b[o + 3]) >>> 0;
var le16 = (b, o) => b[o] | b[o + 1] << 8;
var le24 = (b, o) => b[o] | b[o + 1] << 8 | b[o + 2] << 16;
var le32 = (b, o) => (b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24) >>> 0;
var at3 = (b, o, s) => o + s.length <= b.length && [...s].every((c, i) => b[o + i] === c.charCodeAt(0));
function imageFormat(b) {
  if (at3(b, 0, "\x89PNG\r\n\n")) return "png";
  if (b[0] === 255 && b[1] === 216 && b[2] === 255) return "jpeg";
  if (at3(b, 0, "RIFF") && at3(b, 8, "WEBP")) return "webp";
  if (at3(b, 0, "GIF87a") || at3(b, 0, "GIF89a")) return "gif";
  if (at3(b, 0, "BM")) return "bmp";
  if (b.length >= 6 && le16(b, 0) === 0 && (le16(b, 2) === 1 || le16(b, 2) === 2) && le16(b, 4) > 0)
    return "ico";
  if (at3(b, 4, "ftyp")) return { other: "AVIF or HEIF" };
  if (at3(b, 0, "II*\0") || at3(b, 0, "MM\0*")) return { other: "TIFF" };
  if (at3(b, 0, "\xFF\n") || at3(b, 4, "JXL ")) return { other: "JPEG XL" };
  if (at3(b, 0, "<svg") || at3(b, 0, "<?xml")) return { other: "SVG" };
  return null;
}
function pngBitsPerPixel(colorType, bitDepth) {
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  const depths = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] }[colorType];
  if (!channels || !depths?.includes(bitDepth)) return 0;
  return channels * bitDepth;
}
function pngDataBytes(b) {
  let n = 0;
  for (let o = 8; o + 8 <= b.length; ) {
    const len = be32(b, o);
    const type = String.fromCharCode(b[o + 4], b[o + 5], b[o + 6], b[o + 7]);
    const avail = Math.max(0, Math.min(len, b.length - (o + 8)));
    if (type === "IDAT") n += avail;
    if (type === "IEND" || avail < len) break;
    o += 12 + len;
  }
  return n;
}
function readPng(b) {
  const info = readPngInfo(b);
  if (!info) throw new ImageHeaderError("damaged PNG header");
  const bpp = pngBitsPerPixel(info.colorType, info.bitDepth);
  if (bpp === 0)
    throw new ImageHeaderError(
      `damaged PNG header (color type ${info.colorType}, bit depth ${info.bitDepth})`
    );
  const raw = info.height * (1 + Math.ceil(info.width * bpp / 8));
  const data = pngDataBytes(b);
  return {
    format: "png",
    width: info.width,
    height: info.height,
    // The whole file: the rest of it, and at least raw / 1,032 bytes of image data.
    minBytes: b.length - data + Math.max(0, Math.ceil((raw - 64) / 1032)),
    decoded: "exact"
  };
}
function readJpeg(b) {
  for (let o = 2; o + 4 <= b.length; ) {
    if (b[o] !== 255) throw new ImageHeaderError("damaged JPEG: no frame header before the data");
    const m = b[o + 1];
    if (m === 255) {
      o++;
      continue;
    }
    if (m === 216 || m >= 208 && m <= 215 || m === 1) {
      o += 2;
      continue;
    }
    if (m === 218 || m === 217) break;
    const len = be16(b, o + 2);
    if (len < 2) throw new ImageHeaderError("damaged JPEG segment");
    const sof = m >= 192 && m <= 207 && m !== 196 && m !== 200 && m !== 204;
    if (sof) {
      if (o + 9 > b.length) throw new ImageHeaderError("JPEG frame header cut off");
      const height = be16(b, o + 5);
      const width = be16(b, o + 7);
      if (width === 0 || height === 0)
        throw new ImageHeaderError("JPEG frame header without a size (a DNL height is not read)");
      const sequential = m === 192 || m === 193;
      const blocks = Math.ceil(width / 8) * Math.ceil(height / 8);
      return {
        format: "jpeg",
        width,
        height,
        minBytes: sequential ? Math.floor(blocks / 4) : 0,
        decoded: "exact"
      };
    }
    o += 2 + len;
  }
  throw new ImageHeaderError("damaged JPEG: no frame header before the data");
}
function readWebp(b) {
  let width = 0;
  let height = 0;
  for (let o = 12; o + 8 <= b.length; ) {
    const id = String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
    const size = le32(b, o + 4);
    const d = o + 8;
    if (id === "VP8X" && d + 10 <= b.length) {
      width = Math.max(width, le24(b, d + 4) + 1);
      height = Math.max(height, le24(b, d + 7) + 1);
    } else if (id === "VP8 " && d + 10 <= b.length) {
      if (b[d + 3] !== 157 || b[d + 4] !== 1 || b[d + 5] !== 42)
        throw new ImageHeaderError("damaged WebP (VP8) frame header");
      width = Math.max(width, le16(b, d + 6) & 16383);
      height = Math.max(height, le16(b, d + 8) & 16383);
    } else if (id === "VP8L" && d + 5 <= b.length) {
      if (b[d] !== 47) throw new ImageHeaderError("damaged WebP (VP8L) header");
      const bits3 = le32(b, d + 1);
      width = Math.max(width, (bits3 & 16383) + 1);
      height = Math.max(height, (bits3 >>> 14 & 16383) + 1);
    }
    o = d + size + (size & 1);
  }
  if (width === 0 || height === 0) throw new ImageHeaderError("WebP without a readable size");
  return { format: "webp", width, height, minBytes: 0, decoded: "exact" };
}
function readGif(b) {
  if (b.length < 13) throw new ImageHeaderError("GIF header cut off");
  let width = le16(b, 6);
  let height = le16(b, 8);
  let o = 13 + (b[10] & 128 ? 3 * (2 << (b[10] & 7)) : 0);
  while (o < b.length) {
    if (b[o] === 33) {
      o += 2;
      while (o < b.length && b[o] !== 0) o += 1 + b[o];
      o++;
    } else if (b[o] === 44 && o + 10 <= b.length) {
      width = Math.max(width, le16(b, o + 1) + le16(b, o + 5));
      height = Math.max(height, le16(b, o + 3) + le16(b, o + 7));
      break;
    } else break;
  }
  if (width === 0 || height === 0) throw new ImageHeaderError("GIF without a size");
  return { format: "gif", width, height, minBytes: 0, decoded: "at-most" };
}
function readDib(b, o, iconHeight) {
  if (o + 16 > b.length) throw new ImageHeaderError("bitmap header cut off");
  const size = le32(b, o);
  let width;
  let height;
  let bpp;
  let compression = 0;
  if (size === 12) {
    width = le16(b, o + 4);
    height = le16(b, o + 6);
    bpp = le16(b, o + 10);
  } else if (size >= 40 && o + 20 <= b.length) {
    width = Math.abs(le32(b, o + 4) | 0);
    height = Math.abs(le32(b, o + 8) | 0);
    bpp = le16(b, o + 14);
    compression = le32(b, o + 16);
  } else throw new ImageHeaderError(`bitmap header of ${size} bytes`);
  if (iconHeight) height = Math.floor(height / 2);
  if (width === 0 || height === 0) throw new ImageHeaderError("bitmap without a size");
  return { width, height, bpp, compression };
}
function readBmp(b) {
  if (b.length < 26) throw new ImageHeaderError("BMP header cut off");
  const { width, height, bpp, compression } = readDib(b, 14, false);
  const uncompressed = compression === 0 || compression === 3 || compression === 6;
  const stride = Math.ceil(width * bpp / 32) * 4;
  const minBytes = uncompressed && bpp > 0 ? le32(b, 10) + stride * (height - 1) + Math.ceil(width * bpp / 8) : 0;
  return { format: "bmp", width, height, minBytes, decoded: "exact" };
}
function readIco(b) {
  const count = le16(b, 4);
  if (6 + 16 * count > b.length) throw new ImageHeaderError("ICO directory cut off");
  let width = 0;
  let height = 0;
  for (let i = 0; i < count; i++) {
    const e = 6 + 16 * i;
    const size = le32(b, e + 8);
    const offset = le32(b, e + 12);
    if (offset + 8 > b.length) throw new ImageHeaderError(`ICO entry ${i} lies past the file`);
    const image = b.subarray(offset, Math.min(b.length, offset + size));
    let w;
    let h;
    if (imageFormat(image) === "png") {
      const p = readPng(image);
      if (p.minBytes > image.length)
        throw new ImageHeaderError(`ICO entry ${i}: too little image data`);
      [w, h] = [p.width, p.height];
    } else ({ width: w, height: h } = readDib(b, offset, true));
    width = Math.max(width, w);
    height = Math.max(height, h);
  }
  if (width === 0 || height === 0) throw new ImageHeaderError("ICO without images");
  return { format: "ico", width, height, minBytes: 0, decoded: "at-most" };
}
var READERS = {
  png: readPng,
  jpeg: readJpeg,
  webp: readWebp,
  gif: readGif,
  bmp: readBmp,
  ico: readIco
};
function readImageHeader(format, bytes) {
  return READERS[format](bytes);
}

// src/core/image/texture-limits.ts
var DEFAULT_TEXTURE_LIMITS = Object.freeze({
  maxSide: 16384,
  maxPixels: 2 ** 28,
  maxTotalPixels: 2 ** 30
});
var TextureLimitError = class extends Error {
  constructor(path, kind2, limit, size, width, height) {
    super(
      kind2 === "side" ? `"${path}" declares ${width}\xD7${height} pixels, more than the ${limit} allowed on a side` : kind2 === "pixels" ? `"${path}" declares ${width}\xD7${height} = ${size} pixels, more than the ${limit} allowed for one texture` : `"${path}" (${width}\xD7${height}) takes the model's textures to ${size} pixels, more than the ${limit} allowed in total`
    );
    this.path = path;
    this.kind = kind2;
    this.limit = limit;
    this.size = size;
    this.width = width;
    this.height = height;
    this.name = "TextureLimitError";
  }
};
var TextureFormatError = class extends Error {
  constructor(path, message) {
    super(`"${path}": ${message}`);
    this.path = path;
    this.name = "TextureFormatError";
  }
};
var NAMES = {
  png: "PNG",
  jpeg: "JPEG",
  webp: "WebP",
  gif: "GIF",
  bmp: "BMP",
  ico: "ICO"
};
function readTextureHeader(path, bytes) {
  const format = imageFormat(bytes);
  if (format === null || typeof format === "object")
    throw new TextureFormatError(
      path,
      format ? `a ${format.other} image, whose declared size Mochi2D does not read; textures must be PNG, JPEG, WebP, GIF, BMP or ICO files` : "not an image file Mochi2D reads (PNG, JPEG, WebP, GIF, BMP or ICO), or its header is damaged"
    );
  let h;
  try {
    h = readImageHeader(format, bytes);
  } catch (e) {
    if (e instanceof ImageHeaderError) throw new TextureFormatError(path, e.message);
    throw e;
  }
  if (bytes.length < h.minBytes)
    throw new TextureFormatError(
      path,
      `declares ${h.width}\xD7${h.height} pixels but is ${bytes.length} bytes, too few for a ${NAMES[format]} file of that size (damaged or crafted)`
    );
  return { width: h.width, height: h.height, format };
}

// src/core/io/file-limits.ts
var DEFAULT_FILE_LIMITS = Object.freeze({
  maxFileBytes: 2 ** 30,
  maxTotalBytes: 2 ** 31
});
var FileLimitError = class extends Error {
  constructor(path, kind2, limit, size) {
    super(
      kind2 === "file" ? `"${path}" holds ${size} bytes or more, more than the ${limit} allowed for one file` : `"${path}": reading it takes the files read to ${size} bytes, more than the ${limit} allowed in total`
    );
    this.path = path;
    this.kind = kind2;
    this.limit = limit;
    this.size = size;
    this.name = "FileLimitError";
  }
};

// src/core/moc/validate.ts
var isBytes = (x) => x instanceof ArrayBuffer || ArrayBuffer.isView(x);
function validateMoc(input, options = {}) {
  const level = options.level ?? "strict";
  const strict = level === "strict";
  const report = new Report(strict);
  let data;
  let version;
  if (isBytes(input)) {
    try {
      const r = readMoc(input);
      data = r.data;
      version = r.version;
      for (const d of r.diagnostics) {
        if (d.code === "big-endian")
          report.error(
            "official",
            "big-endian",
            "file",
            "big-endian file: the official consistency check rejects it (Mochi2D and the official loader read it)"
          );
        else report.error("official", d.code, d.kind, d.message, d.index, d.field);
      }
    } catch (e) {
      if (!(e instanceof MocFormatError)) throw e;
      report.error("official", e.code, "file", e.message);
      const view = ArrayBuffer.isView(input) ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength) : new Uint8Array(input);
      const v = view[4];
      return {
        valid: false,
        version: v !== void 0 && v >= 1 && v <= 6 ? v : null,
        diagnostics: report.list
      };
    }
  } else {
    if (options.version === void 0) {
      report.error("official", "version", "file", "validating MocData needs options.version");
      return { valid: false, version: null, diagnostics: report.list };
    }
    version = options.version;
    const shape = checkMocDataShape(input, version);
    if (shape.diagnostics.length) return { valid: false, version, diagnostics: shape.diagnostics };
    data = input;
  }
  checkStructure(data, version, report);
  if (strict && report.errors === 0) {
    try {
      if (isBytes(input)) loadMoc(input);
      else buildModel(sectionsFromData(data, version));
    } catch (e) {
      if (!(e instanceof MocFormatError)) throw e;
      report.error("strict", "load-error", "file", `Mochi2D's loader rejects it: ${e.message}`);
    }
  }
  return { valid: report.errors === 0, version, diagnostics: report.list };
}

// src/core/model/snapshot.ts
var f323 = Math.fround;
function applyRequest(inst, request) {
  const m = inst.model;
  const warnings = [];
  for (let i = 0; i < m.parameters.ids.length; i++) inst.setParameter(i, m.parameters.defaults[i]);
  for (let i = 0; i < m.parts.ids.length; i++) inst.setPartOpacity(i, m.parts.initialOpacity[i]);
  for (const [id, value] of Object.entries(request.parameters)) {
    const i = inst.parameterIndex(id);
    if (i < 0) warnings.push(`unknown parameter ${id}`);
    else inst.setParameter(i, value);
  }
  for (const [id, value] of Object.entries(request.partOpacities)) {
    const i = inst.partIndex(id);
    if (i < 0) warnings.push(`unknown part ${id}`);
    else inst.setPartOpacity(i, value);
  }
  return warnings;
}
function snapshotInstance(inst) {
  const m = inst.model;
  const rgb = (a, i) => [
    f323(a[i * 3]),
    f323(a[i * 3 + 1]),
    f323(a[i * 3 + 2]),
    1
  ];
  const snap = {
    canvas: {
      width: f323(m.canvas.width),
      height: f323(m.canvas.height),
      originX: f323(m.canvas.originX),
      originY: f323(m.canvas.originY),
      pixelsPerUnit: f323(m.canvas.pixelsPerUnit)
    },
    parameters: m.parameters.ids.map((id, i) => ({ id, value: inst.parameterValues[i] })),
    parts: m.parts.ids.map((id, i) => ({ id, opacity: inst.partOpacities[i] })),
    drawables: m.meshes.ids.map((id, i) => ({
      id,
      visible: inst.drawableVisible[i] === 1,
      opacity: inst.drawableOpacity[i],
      drawOrder: inst.drawableDrawOrder[i],
      renderOrder: inst.drawableRenderOrder[i],
      multiplyColor: rgb(inst.drawableMultiply, i),
      screenColor: rgb(inst.drawableScreen, i),
      vertices: Array.from(inst.drawableVertices[i])
    }))
  };
  if (m.version >= 6) {
    snap.offscreens = Array.from(m.offscreens.part, (owner, o) => ({
      index: o,
      ownerPart: m.parts.ids[owner],
      opacity: inst.offscreenOpacity[o],
      renderOrder: inst.offscreenRenderOrder[o],
      multiplyColor: rgb(inst.offscreenMultiply, o),
      screenColor: rgb(inst.offscreenScreen, o)
    }));
  }
  return snap;
}
function formatResultJson(value, indent = "  ", numbers = "float32") {
  const write = (v, depth) => {
    if (typeof v === "number") {
      if (!Number.isFinite(v)) return "null";
      const x = numbers === "float32" ? f323(v) : v;
      return Object.is(x, -0) ? "0" : JSON.stringify(x);
    }
    if (v === null || typeof v !== "object") return JSON.stringify(v) ?? "null";
    const pad = indent.repeat(depth + 1);
    const end = indent.repeat(depth);
    if (Array.isArray(v)) {
      if (v.length === 0) return "[]";
      if (v.every((x) => x === null || typeof x !== "object"))
        return `[${v.map((x) => write(x, depth + 1)).join(", ")}]`;
      return `[
${v.map((x) => pad + write(x, depth + 1)).join(",\n")}
${end}]`;
    }
    const entries = Object.entries(v).filter(([, x]) => x !== void 0);
    if (entries.length === 0) return "{}";
    return `{
${entries.map(([k, x]) => `${pad}${JSON.stringify(k)}: ${write(x, depth + 1)}`).join(",\n")}
${end}}`;
  };
  return write(value, 0) + "\n";
}

// src/core/render/framing.ts
function frameImage(canvas, width, height, view) {
  if (view) return { width, height, k: view.pixelsPerUnit, centerX: view.x, centerY: view.y };
  const ppu = canvas.pixelsPerUnit;
  return {
    width,
    height,
    k: Math.min(width / canvas.width, height / canvas.height) * ppu,
    centerX: (canvas.width / 2 - canvas.originX) / ppu,
    centerY: (canvas.originY - canvas.height / 2) / ppu
  };
}
function turnOf(degrees) {
  const d = (degrees % 360 + 360) % 360;
  if (d === 0) return [1, 0];
  if (d === 90) return [0, 1];
  if (d === 180) return [-1, 0];
  if (d === 270) return [0, -1];
  const r = d * Math.PI / 180;
  return [Math.cos(r), Math.sin(r)];
}
function imagePosition(f, x, y) {
  if (!f.rotation)
    return [f.width / 2 + f.k * (x - f.centerX), f.height / 2 - f.k * (y - f.centerY)];
  const [c, s] = turnOf(f.rotation);
  const u = f.k * (x - f.centerX);
  const v = f.k * (y - f.centerY);
  return [f.width / 2 + (c * u - s * v), f.height / 2 - (s * u + c * v)];
}
function outputPosition(f, P, Q) {
  if (!f.rotation)
    return [f.centerX + (P - f.width / 2) / f.k, f.centerY - (Q - f.height / 2) / f.k];
  const [c, s] = turnOf(f.rotation);
  const u = P - f.width / 2;
  const v = f.height / 2 - Q;
  return [f.centerX + (c * u + s * v) / f.k, f.centerY + (c * v - s * u) / f.k];
}

// src/anim/live-lip-sync.ts
var LIVE_LIP_SYNC_DEFAULTS = Object.freeze({
  gain: 12,
  gate: -45,
  attack: 0.03,
  release: 0.12
});
var LIVE_LIP_SYNC_NEUTRAL = Object.freeze({
  gain: 1,
  gate: -Infinity,
  attack: 0,
  release: 0
});
var LIVE_SILENCE_AFTER = 0.1;
function dbfsToAmplitude(db) {
  const a = 10 ** (db / 20);
  return a > 0 ? a : 0;
}
var LiveLipSync = class {
  constructor(sampleRate, settings = {}, maxWindow = 0.25) {
    this.sampleRate = sampleRate;
    this.maxWindow = maxWindow;
    this.settings = { ...LIVE_LIP_SYNC_DEFAULTS };
    for (const key of ["gain", "gate", "attack", "release"])
      if (settings[key] !== void 0) this.settings[key] = settings[key];
  }
  /** The settings in use; changes apply from the next frame. */
  settings;
  /** The RMS of the latest frame's samples (the input level), 0 before any. */
  level = 0;
  /** The value of the latest frame: what is added to the lip-sync parameters. */
  value = 0;
  /** Called at the start of each frame before the samples are taken (for a tap that is polled). */
  pull = null;
  sum = 0;
  count = 0;
  frames = 0;
  idle = 0;
  /** Adds a block of samples: one array per channel, all of the same length. */
  push(channels) {
    const n = channels[0]?.length ?? 0;
    if (n === 0) return;
    let sum = 0;
    for (const ch of channels) for (let i = 0; i < n; i++) sum += ch[i] * ch[i];
    this.pushSums(sum, channels.length * n, n);
  }
  /**
   * Adds a block given by the sum of its squared values, its number of values
   * (channels × frames) and its number of frames.
   */
  pushSums(sumSquares, values, frames) {
    if (!(frames > 0) || !(values > 0) || !(sumSquares >= 0)) return;
    if (this.frames > 0 && this.frames + frames > this.maxWindow * this.sampleRate) {
      this.sum = 0;
      this.count = 0;
      this.frames = 0;
    }
    this.sum += sumSquares;
    this.count += values;
    this.frames += frames;
  }
  /** Seconds of samples waiting for the next frame. */
  get pending() {
    return this.frames / this.sampleRate;
  }
  /** This frame's value, ≥ 0, from the samples pushed since the previous frame. */
  next(dt) {
    this.pull?.();
    if (this.count > 0) {
      const rms = Math.sqrt(this.sum / this.count);
      const seconds = this.frames / this.sampleRate;
      this.sum = 0;
      this.count = 0;
      this.frames = 0;
      this.idle = 0;
      this.level = rms;
      this.value = this.step(rms, seconds);
    } else {
      this.idle += dt > 0 ? dt : 0;
      if (this.idle > LIVE_SILENCE_AFTER) {
        this.level = 0;
        this.value = this.step(0, dt);
      }
    }
    return this.value;
  }
  /** Clears the pending samples and the value. */
  reset() {
    this.sum = 0;
    this.count = 0;
    this.frames = 0;
    this.idle = 0;
    this.level = 0;
    this.value = 0;
  }
  /** Gate, gain and one smoothing step for a window of `seconds` with this RMS. */
  step(rms, seconds) {
    const s = this.settings;
    const gain = s.gain > 0 && s.gain < Infinity ? s.gain : 0;
    const target2 = gain * Math.max(0, rms - dbfsToAmplitude(s.gate));
    const tau = target2 > this.value ? s.attack : s.release;
    if (!(tau > 0)) return target2;
    if (!(seconds > 0)) return this.value;
    return this.value + (target2 - this.value) * (1 - Math.exp(-seconds / tau));
  }
};

// src/anim/scenario.ts
var RandomExhaustedError = class extends RangeError {
  constructor() {
    super("the scenario's random sequence ran out");
    this.name = "RandomExhaustedError";
  }
};
function sequenceRandom(list) {
  let i = 0;
  return () => {
    if (i >= list.length) throw new RandomExhaustedError();
    return list[i++];
  };
}
function runAnimationScenario(sc) {
  const report = runAnimationScenarioReport(sc);
  if (report.randomExhausted) throw new RandomExhaustedError();
  return report.frames;
}
function runAnimationScenarioReport(sc) {
  const { model, settings } = sc;
  const warnings = [];
  const lookup = typeof sc.files === "function" ? sc.files : (path) => sc.files.get(path);
  const required = (path) => {
    const f = lookup(path);
    if (f === void 0) throw new AnimationFormatError(`file ${path} is missing`);
    return f;
  };
  const motions = /* @__PURE__ */ new Map();
  const motionFile = (path) => {
    if (!motions.has(path)) {
      let m = null;
      const f = lookup(path);
      if (f === void 0) warnings.push(`motion file ${path} is missing; its starts are dropped`);
      else
        try {
          m = parseMotion(f, path);
        } catch (e) {
          if (!(e instanceof AnimationFormatError)) throw e;
          warnings.push(`motion file ${path} is invalid (${e.message}); its starts are dropped`);
        }
      motions.set(path, m);
    }
    return motions.get(path);
  };
  const sound = (path) => {
    const f = lookup(path);
    if (f === void 0 || typeof f === "string") {
      warnings.push(`sound file ${path} ${f === void 0 ? "is missing" : "is not binary"}`);
      return null;
    }
    try {
      return decodeWav(f);
    } catch (e) {
      warnings.push(`sound file ${path} cannot be loaded (${e.message})`);
      return null;
    }
  };
  const groupMotion = (group, index) => {
    const entry = settings.motions.find((g) => g.group === group)?.entries[index];
    if (!entry) return null;
    const r = { motion: motionFile(entry.file) };
    if (entry.fadeInTime !== void 0) r.fadeIn = entry.fadeInTime;
    if (entry.fadeOutTime !== void 0) r.fadeOut = entry.fadeOutTime;
    if (entry.sound) r.sound = sound(entry.sound);
    return r;
  };
  const expressions = /* @__PURE__ */ new Map();
  const expressionFile = (path) => {
    if (!expressions.has(path)) {
      let x = null;
      const f = lookup(path);
      if (f === void 0) warnings.push(`expression file ${path} is missing; ignored`);
      else
        try {
          x = parseExpression(f, path);
        } catch (e) {
          if (!(e instanceof AnimationFormatError)) throw e;
          warnings.push(`expression file ${path} is invalid (${e.message}); ignored`);
        }
      expressions.set(path, x);
    }
    return expressions.get(path);
  };
  const random = sc.random ?? [];
  let randomUsed = 0;
  const draw = () => {
    if (randomUsed >= random.length) throw new RandomExhaustedError();
    return random[randomUsed++];
  };
  const starts = [];
  let frame = 0;
  const opts = sc.options ?? {};
  const idle = sc.idleMotions;
  const animator = new Animator(
    model,
    settings,
    {
      physics: settings.physics ? parsePhysics(required(settings.physics), settings.physics) : null,
      pose: settings.pose ? parsePose(required(settings.pose), settings.pose) : null
    },
    {
      random: draw,
      groupMotion,
      ...idle ? {
        idleList: {
          count: idle.length,
          motion: (i) => ({ motion: motionFile(idle[i]) })
        }
      } : {},
      onIdleStart: (index, started) => starts.push({ frame, idle: index, started }),
      ...opts.wrap !== void 0 ? { wrap: opts.wrap } : {},
      ...opts.gravity ? { gravity: opts.gravity } : {},
      ...opts.wind ? { wind: opts.wind } : {},
      ...opts.settle !== void 0 ? { settle: opts.settle } : {},
      ...opts.eyeBlink ? { eyeBlink: opts.eyeBlink } : {}
    }
  );
  Object.assign(animator.enabled, sc.effects ?? {});
  const rec = sc.record ?? {};
  const hitsAt = /* @__PURE__ */ new Map();
  for (const h of rec.hits ?? []) {
    const list = hitsAt.get(h.frame) ?? [];
    list.push({ drawable: h.drawable, x: h.x, y: h.y });
    hitsAt.set(h.frame, list);
  }
  const drawablesAt = new Set(rec.drawables ?? []);
  const evaluateEveryFrame = rec.evaluateEveryFrame === true || (rec.hitTests?.length ?? 0) > 0 || hitsAt.size > 0 || drawablesAt.size > 0;
  const instance = evaluateEveryFrame ? new ModelInstance(model) : null;
  const meshIndex = /* @__PURE__ */ new Map();
  model.meshes.ids.forEach((id, i) => meshIndex.has(id) || meshIndex.set(id, i));
  const hitRecord = (h) => {
    const d = meshIndex.get(h.drawable);
    if (d === void 0) return { ...h, hit: false, box: null };
    const b = vertexBounds(instance.drawableVertices[d]);
    const hit = b.minX <= h.x && h.x <= b.maxX && b.minY <= h.y && h.y <= b.maxY;
    return { ...h, hit, box: [b.minX, b.maxX, b.minY, b.maxY] };
  };
  const byFrame = /* @__PURE__ */ new Map();
  (sc.commands ?? []).forEach((c, index) => {
    const list = byFrame.get(c.frame) ?? [];
    list.push({ index, command: c.command });
    byFrame.set(c.frame, list);
  });
  const frames = [];
  let time = 0;
  let randomExhausted = false;
  const apply = (index, c) => {
    switch (c.kind) {
      case "startMotion": {
        let resolved;
        if (c.file !== void 0) resolved = { motion: motionFile(c.file) };
        else {
          resolved = groupMotion(c.group ?? "", c.index ?? 0);
          if (!resolved) warnings.push(`no motion ${c.group}[${c.index}] in the settings`);
        }
        const start = {
          priority: c.priority ?? 2,
          ...c.fadeIn !== void 0 ? { fadeIn: c.fadeIn } : {},
          ...c.fadeOut !== void 0 ? { fadeOut: c.fadeOut } : {},
          ...c.loop !== void 0 ? { loop: c.loop } : {},
          ...c.loopFadeIn !== void 0 ? { loopFadeIn: c.loopFadeIn } : {},
          ...c.weight !== void 0 ? { weight: c.weight } : {},
          ...c.offset !== void 0 ? { offset: c.offset } : {},
          ...c.legacyLoop !== void 0 ? { legacyLoop: c.legacyLoop } : {}
        };
        const started = resolved ? animator.startMotion(resolved, start) : false;
        starts.push({ frame, command: index, started });
        break;
      }
      case "startExpression": {
        const path = c.file ?? settings.expressions.find((e) => e.name === c.name)?.file;
        if (path === void 0) {
          warnings.push(`no expression named ${c.name}; ignored`);
          break;
        }
        const x = expressionFile(path);
        if (x) animator.startExpression(x);
        break;
      }
      case "setLookTarget":
        animator.setLookTarget(c.x, c.y);
        break;
      case "startSound":
        animator.startSound(sound(c.file));
        break;
      case "setPartOpacity":
        animator.setPartOpacity(c.id, c.value);
        break;
      case "stopMotions":
        animator.stopMotions();
        break;
      case "enable":
        animator.enabled[c.effect] = true;
        break;
    }
  };
  try {
    for (frame = 0; frame < sc.steps.length; frame++) {
      const dt = sc.steps[frame];
      for (const { index, command } of byFrame.get(frame) ?? []) apply(index, command);
      const r = animator.frame(dt);
      time += dt;
      const v = animator.values;
      const record2 = {
        frame,
        time,
        parameters: Float32Array.from(v.values),
        partOpacities: Float32Array.from(v.partOpacities),
        freeValues: Object.fromEntries(
          (rec.freeValues ?? []).map((id) => {
            const p = v.index(id);
            return [id, p >= 0 ? v.values[p] : v.free.get(id) ?? null];
          })
        ),
        modelOpacity: v.modelOpacity,
        motionUpdated: r.motionUpdated,
        queueEmpty: r.queueEmpty,
        events: r.events,
        lipSync: r.lipSync
      };
      if (instance) {
        animator.applyTo(instance);
        instance.evaluate();
        if (rec.hitTests?.length) record2.hits = rec.hitTests.map((h) => hitRecord(h).hit);
        const hs = hitsAt.get(frame);
        if (hs) record2.hitRecords = hs.map(hitRecord);
        if (drawablesAt.has(frame)) record2.drawables = snapshotInstance(instance).drawables;
      }
      frames.push(record2);
    }
  } catch (e) {
    if (!(e instanceof RandomExhaustedError)) throw e;
    randomExhausted = true;
  }
  return { frames, starts, randomUsed, warnings, randomExhausted };
}

// src/lib/version.ts
var MOCHI2D_VERSION = true ? "0.24.1" : "dev";

// src/conformance/models.ts
var ModelLoadError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "ModelLoadError";
  }
};
function errorInfo(e) {
  if (e instanceof Error) return { kind: e.name, message: e.message };
  return { kind: "Error", message: String(e) };
}

// src/core/format-names.ts
var FORMAT_PREFIX = "mochi2d-";
var LEGACY_FORMAT_PREFIX = "lively2d-";
function currentFormatName(name2) {
  return typeof name2 === "string" && name2.startsWith(LEGACY_FORMAT_PREFIX) ? FORMAT_PREFIX + name2.slice(LEGACY_FORMAT_PREFIX.length) : name2;
}

// src/conformance/scenario.ts
var SCENARIO_FORMAT = "mochi2d-scenario/0";
var ScenarioError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "InvalidScenario";
  }
};
var KNOWN_FORMATS = [
  "mochi2d-scenario/0",
  "mochi2d-sequence/0",
  "mochi2d-anim-scenario/0"
];
function knownFormat(format) {
  const name2 = currentFormatName(format);
  if (typeof name2 !== "string") return null;
  const m = /^([A-Za-z0-9._-]+)\/(\d+)(?:\.\d+)*$/.exec(name2);
  if (!m) return null;
  const key = `${m[1]}/${Number(m[2])}`;
  return KNOWN_FORMATS.includes(key) ? key : null;
}
var ID_RE = /^[A-Za-z0-9._-]{1,200}$/;
var MAX_RENDER_SIZE = 8192;
function numberRecord(v, field) {
  if (v === void 0) return {};
  if (typeof v !== "object" || v === null || Array.isArray(v))
    throw new ScenarioError(`"${field}" must be an object`);
  const out = {};
  for (const [k, n] of Object.entries(v)) {
    if (typeof n !== "number" || !Number.isFinite(n))
      throw new ScenarioError(`"${field}.${k}" must be a finite number`);
    out[k] = n;
  }
  return out;
}
function parseScenario(json) {
  if (typeof json !== "object" || json === null || Array.isArray(json))
    throw new ScenarioError("scenario must be a JSON object");
  const o = json;
  if (knownFormat(o.format) !== SCENARIO_FORMAT)
    throw new ScenarioError(
      `"format" must be "${SCENARIO_FORMAT}" (got ${JSON.stringify(o.format)})`
    );
  if (typeof o.id !== "string" || !ID_RE.test(o.id)) {
    throw new ScenarioError(`"id" must match ${ID_RE} (it is used as a file name)`);
  }
  const builtin = o["x-builtinScene"];
  if (builtin !== void 0 && typeof builtin !== "string")
    throw new ScenarioError(`"x-builtinScene" must be a string`);
  if (o.model !== void 0 && typeof o.model !== "string")
    throw new ScenarioError(`"model" must be a string`);
  if (o.model === void 0 && builtin === void 0)
    throw new ScenarioError(`"model" is required`);
  const sc = {
    format: SCENARIO_FORMAT,
    id: o.id,
    parameters: numberRecord(o.parameters, "parameters"),
    partOpacities: numberRecord(o.partOpacities, "partOpacities")
  };
  if (typeof o.model === "string") sc.model = o.model;
  if (builtin !== void 0) sc["x-builtinScene"] = builtin;
  if (o.render !== void 0) {
    const r = o.render;
    if (typeof r !== "object" || r === null) throw new ScenarioError(`"render" must be an object`);
    const ok = (n) => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= MAX_RENDER_SIZE;
    if (!ok(r.width) || !ok(r.height))
      throw new ScenarioError(
        `"render.width" and "render.height" must be integers in [1, ${MAX_RENDER_SIZE}]`
      );
    sc.render = { width: r.width, height: r.height };
    if (r.background !== void 0) {
      const bg = r.background;
      if (!Array.isArray(bg) || bg.length !== 4 || !bg.every((v) => typeof v === "number" && v >= 0 && v <= 1))
        throw new ScenarioError(`"render.background" must be 4 numbers in [0, 1] (straight RGBA)`);
      sc.render.background = bg;
    }
    if (r.view !== void 0) {
      const v = r.view;
      const finite2 = (n) => typeof n === "number" && Number.isFinite(n);
      if (typeof v !== "object" || v === null || !finite2(v.x) || !finite2(v.y) || !finite2(v.pixelsPerUnit) || !(v.pixelsPerUnit > 0))
        throw new ScenarioError(
          `"render.view" must be { x, y, pixelsPerUnit } with finite numbers and pixelsPerUnit > 0`
        );
      sc.render.view = {
        x: v.x,
        y: v.y,
        pixelsPerUnit: v.pixelsPerUnit
      };
    }
  }
  return sc;
}

// src/conformance/formats.ts
var SEQUENCE_FORMAT = "mochi2d-sequence/0";
var SEQUENCE_RESULT_FORMAT = "mochi2d-sequence-result/0";
var ANIM_FORMAT = "mochi2d-anim-scenario/0";
var ANIM_RESULT_FORMAT = "mochi2d-anim-result/0";
var fail2 = (message) => {
  throw new ScenarioError(message);
};
var isObject3 = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
var finite = (v) => typeof v === "number" && Number.isFinite(v);
function numberRecord2(v, field) {
  if (v === void 0) return {};
  if (!isObject3(v)) fail2(`"${field}" must be an object`);
  const out = {};
  for (const [k, n] of Object.entries(v)) {
    if (!finite(n)) fail2(`"${field}.${k}" must be a finite number`);
    out[k] = n;
  }
  return out;
}
function header(json, format) {
  if (!isObject3(json)) fail2("scenario must be a JSON object");
  const o = json;
  if (knownFormat(o.format) !== format)
    fail2(`"format" must be "${format}" (got ${JSON.stringify(o.format)})`);
  if (typeof o.id !== "string" || !ID_RE.test(o.id))
    fail2(`"id" must match ${ID_RE} (it is used as a file name)`);
  if (typeof o.model !== "string" || o.model === "") fail2(`"model" is required`);
  return { o, id: o.id, model: o.model };
}
function parseSequence(json) {
  const { o, id, model } = header(json, SEQUENCE_FORMAT);
  if (!Array.isArray(o.steps)) fail2(`"steps" must be an array`);
  const steps = o.steps.map((s, i) => {
    if (!isObject3(s)) fail2(`steps[${i}] must be an object`);
    const st = s;
    if (st.label !== void 0 && typeof st.label !== "string")
      fail2(`steps[${i}].label must be a string`);
    return {
      label: st.label ?? `s${i + 1}`,
      parameters: numberRecord2(st.parameters, `steps[${i}].parameters`),
      partOpacities: numberRecord2(st.partOpacities, `steps[${i}].partOpacities`)
    };
  });
  return { id, model, steps };
}
function writeInputs(inst, step) {
  const warnings = [];
  for (const [pid, value] of Object.entries(step.parameters)) {
    const i = inst.parameterIndex(pid);
    if (i < 0) warnings.push(`${step.label}: unknown parameter ${pid}`);
    else inst.setParameter(i, value);
  }
  for (const [pid, value] of Object.entries(step.partOpacities)) {
    const i = inst.partIndex(pid);
    if (i < 0) warnings.push(`${step.label}: unknown part ${pid}`);
    else inst.setPartOpacity(i, value);
  }
  return warnings;
}
var record = (label, s) => ({
  label,
  parameters: s.parameters,
  parts: s.parts,
  drawables: s.drawables,
  ...s.offscreens ? { offscreens: s.offscreens } : {}
});
function runSequence(seq, models, producer) {
  const result = {
    format: SEQUENCE_RESULT_FORMAT,
    producer,
    error: null,
    warnings: [],
    sequence: seq.id,
    canvas: {},
    steps: []
  };
  try {
    const { model } = models.load(seq.model);
    result.warnings.push(...model.loadWarnings);
    const inst = new ModelInstance(model);
    const first = snapshotInstance(inst);
    result.canvas = first.canvas;
    result.steps.push(record("create", first));
    for (const step of seq.steps) {
      result.warnings.push(...writeInputs(inst, step));
      inst.evaluate();
      result.steps.push(record(step.label, snapshotInstance(inst)));
    }
  } catch (e) {
    result.error = errorInfo(e);
    result.canvas = {};
    result.steps = [];
  }
  return result;
}
var EFFECTS = {
  idle: "idle",
  blink: "eyeBlink",
  expressions: "expressions",
  look: "look",
  breath: "breath",
  physics: "physics",
  lipsync: "lipSync",
  pose: "pose"
};
var bool2 = (v, what, fallback) => {
  if (v === void 0) return fallback;
  if (typeof v !== "boolean") fail2(`${what} must be true or false`);
  return v;
};
var num3 = (v, what) => {
  if (!finite(v)) fail2(`${what} must be a finite number`);
  return v;
};
var str3 = (v, what) => {
  if (typeof v !== "string" || v === "") fail2(`${what} must be a non-empty string`);
  return v;
};
var pair = (v, what) => {
  if (!Array.isArray(v) || v.length !== 2 || !v.every(finite)) fail2(`${what} must be [x, y]`);
  return v;
};
var idList = (v, what) => {
  if (!Array.isArray(v) || !v.every((x) => typeof x === "string"))
    fail2(`${what} must be a list of IDs`);
  return v;
};
function parseAnimScenario(json) {
  const { o, id, model } = header(json, ANIM_FORMAT);
  let steps;
  if (o.dts !== void 0) {
    if (o.dt !== void 0 || o.frames !== void 0)
      fail2(`give either "dt" and "frames" or "dts"`);
    if (!Array.isArray(o.dts) || !o.dts.every((d) => finite(d) && d >= 0))
      fail2(`"dts" must be a list of steps \u2265 0`);
    steps = o.dts;
  } else {
    const dt = num3(o.dt, `"dt"`);
    if (dt < 0) fail2(`"dt" must be \u2265 0`);
    if (typeof o.frames !== "number" || !Number.isInteger(o.frames) || o.frames < 0)
      fail2(`"frames" must be an integer \u2265 0`);
    steps = new Array(o.frames).fill(dt);
  }
  const N = steps.length;
  const random = o.random ?? [];
  if (!Array.isArray(random) || !random.every((r2) => finite(r2) && r2 >= 0 && r2 < 1))
    fail2(`"random" must be a list of numbers in [0, 1)`);
  const effects = {};
  if (o.effects !== void 0) {
    if (!isObject3(o.effects)) fail2(`"effects" must be an object`);
    for (const [k, v] of Object.entries(o.effects))
      if (k in EFFECTS) effects[EFFECTS[k]] = bool2(v, `"effects.${k}"`, true);
  }
  let idleMotions;
  if (o.idleMotions !== void 0) {
    if (!Array.isArray(o.idleMotions) || !o.idleMotions.every((x) => typeof x === "string" && x))
      fail2(`"idleMotions" must be a list of motion files`);
    idleMotions = o.idleMotions;
  }
  const options = {};
  if (o.options !== void 0) {
    if (!isObject3(o.options)) fail2(`"options" must be an object`);
    const op2 = o.options;
    if (op2.wrap !== void 0) options.wrap = bool2(op2.wrap, `"options.wrap"`, false);
    if (op2.gravity !== void 0) options.gravity = pair(op2.gravity, `"options.gravity"`);
    if (op2.wind !== void 0) options.wind = pair(op2.wind, `"options.wind"`);
    if (op2.settle !== void 0) options.settle = bool2(op2.settle, `"options.settle"`, false);
    if (op2.blinkTiming !== void 0) {
      const t = op2.blinkTiming;
      if (!Array.isArray(t) || t.length !== 4 || !t.every((x) => finite(x) && x >= 0))
        fail2(`"options.blinkTiming" must be [interval, closing, closed, opening]`);
      const [interval, closing, closed, opening] = t;
      options.eyeBlink = {
        interval,
        closing,
        closed,
        opening
      };
    }
  }
  const commands = [];
  if (o.commands !== void 0) {
    if (!Array.isArray(o.commands)) fail2(`"commands" must be an array`);
    let last = 0;
    o.commands.forEach((c, i) => {
      const what = `commands[${i}]`;
      if (!isObject3(c)) fail2(`${what} must be an object`);
      const cmd = c;
      const frame = cmd.frame;
      if (typeof frame !== "number" || !Number.isInteger(frame) || frame < 0 || frame >= N)
        fail2(`${what}.frame must be an integer in [0, ${N})`);
      if (frame < last) fail2(`${what}: commands must be in non-decreasing frame order`);
      last = frame;
      commands.push({ frame, command: parseCommand(cmd, what) });
    });
  }
  const rec = o.record === void 0 ? {} : o.record;
  if (!isObject3(rec)) fail2(`"record" must be an object`);
  const r = rec;
  const allOr = (v, what) => v === void 0 || v === "all" ? "all" : idList(v, what);
  let every = 1;
  if (r.every !== void 0) {
    if (typeof r.every !== "number" || !Number.isInteger(r.every) || r.every < 1)
      fail2(`"record.every" must be an integer \u2265 1`);
    every = r.every;
  }
  const frameIn = (f, what) => {
    if (typeof f !== "number" || !Number.isInteger(f) || f < 0 || f >= N)
      fail2(`${what} must be a frame number in [0, ${N})`);
    return f;
  };
  const hits = r.hits === void 0 ? [] : r.hits;
  if (!Array.isArray(hits)) fail2(`"record.hits" must be an array`);
  const drawables = r.drawables === void 0 ? [] : r.drawables;
  if (!Array.isArray(drawables)) fail2(`"record.drawables" must be a list of frames`);
  return {
    id,
    model,
    steps,
    random,
    effects,
    ...idleMotions ? { idleMotions } : {},
    options,
    commands,
    record: {
      parameters: allOr(r.parameters, `"record.parameters"`),
      parts: allOr(r.parts, `"record.parts"`),
      free: r.free === void 0 ? [] : idList(r.free, `"record.free"`),
      every,
      hits: hits.map((h, i) => {
        const what = `record.hits[${i}]`;
        if (!isObject3(h)) fail2(`${what} must be an object`);
        const hh = h;
        return {
          frame: frameIn(hh.frame, `${what}.frame`),
          drawable: str3(hh.drawable, `${what}.drawable`),
          x: num3(hh.x, `${what}.x`),
          y: num3(hh.y, `${what}.y`)
        };
      }),
      drawables: drawables.map((f, i) => frameIn(f, `record.drawables[${i}]`))
    }
  };
}
function parseCommand(c, what) {
  switch (c.do) {
    case "motion": {
      const hasFile = c.file !== void 0;
      const hasGroup = c.group !== void 0 || c.index !== void 0;
      if (hasFile === hasGroup) fail2(`${what}: a motion needs "file", or "group" and "index"`);
      const cmd = { kind: "startMotion" };
      if (hasFile) cmd.file = str3(c.file, `${what}.file`);
      else {
        cmd.group = str3(c.group, `${what}.group`);
        if (typeof c.index !== "number" || !Number.isInteger(c.index) || c.index < 0)
          fail2(`${what}.index must be an integer \u2265 0`);
        cmd.index = c.index;
        if (c.FadeInTime !== void 0 || c.FadeOutTime !== void 0)
          fail2(`${what}: FadeInTime and FadeOutTime are allowed only with "file"`);
      }
      cmd.priority = c.priority === void 0 ? 2 : num3(c.priority, `${what}.priority`);
      if (c.FadeInTime !== void 0) cmd.fadeIn = num3(c.FadeInTime, `${what}.FadeInTime`);
      if (c.FadeOutTime !== void 0) cmd.fadeOut = num3(c.FadeOutTime, `${what}.FadeOutTime`);
      cmd.loop = bool2(c.loop, `${what}.loop`, false);
      cmd.loopFadeIn = bool2(c.loopFade, `${what}.loopFade`, true);
      cmd.weight = c.weight === void 0 ? 1 : num3(c.weight, `${what}.weight`);
      cmd.offset = c.offset === void 0 ? 0 : num3(c.offset, `${what}.offset`);
      cmd.legacyLoop = bool2(c.legacyLoop, `${what}.legacyLoop`, false);
      return cmd;
    }
    case "expression":
      if (c.file === void 0 === (c.name === void 0))
        fail2(`${what}: an expression needs "file" or "name"`);
      return c.file !== void 0 ? { kind: "startExpression", file: str3(c.file, `${what}.file`) } : { kind: "startExpression", name: str3(c.name, `${what}.name`) };
    case "look":
      return { kind: "setLookTarget", x: num3(c.x, `${what}.x`), y: num3(c.y, `${what}.y`) };
    case "sound":
      return { kind: "startSound", file: str3(c.file, `${what}.file`) };
    case "partOpacity":
      return {
        kind: "setPartOpacity",
        id: str3(c.id, `${what}.id`),
        value: num3(c.value, `${what}.value`)
      };
    case "stopMotions":
      return { kind: "stopMotions" };
    case "enable": {
      const effect = EFFECTS[str3(c.effect, `${what}.effect`)];
      if (!effect) fail2(`${what}.effect must be one of ${Object.keys(EFFECTS).join(", ")}`);
      return { kind: "enable", effect };
    }
    default:
      return fail2(`${what}: unknown command ${JSON.stringify(c.do)}`);
  }
}
function indexer(all) {
  const map = /* @__PURE__ */ new Map();
  all.forEach((id, i) => map.has(id) || map.set(id, i));
  return (id) => map.get(id) ?? -1;
}
function runAnimFile(sc, models, producer) {
  const result = {
    format: ANIM_RESULT_FORMAT,
    producer,
    error: null,
    warnings: [],
    scenario: sc.id,
    ids: { parameters: [], parts: [], free: sc.record.free },
    frames: [],
    starts: [],
    randomUsed: 0
  };
  let model;
  let loaded;
  try {
    loaded = models.load(sc.model);
    model = loaded.model;
  } catch (e) {
    result.error = errorInfo(e);
    return result;
  }
  result.warnings.push(...model.loadWarnings);
  const paramIds = sc.record.parameters === "all" ? [...model.parameters.ids] : sc.record.parameters;
  const partIds = sc.record.parts === "all" ? [...model.parts.ids] : sc.record.parts;
  result.ids = { parameters: paramIds, parts: partIds, free: sc.record.free };
  const pIndex = indexer(model.parameters.ids);
  const partIndex = indexer(model.parts.ids);
  const pIdx = paramIds.map(pIndex);
  const partIdx = partIds.map(partIndex);
  pIdx.forEach(
    (i, k) => i < 0 && result.warnings.push(`unknown parameter ${paramIds[k]} in record.parameters`)
  );
  partIdx.forEach(
    (i, k) => i < 0 && result.warnings.push(`unknown part ${partIds[k]} in record.parts`)
  );
  let report;
  try {
    report = runAnimationScenarioReport({
      model,
      settings: loaded.settings,
      files: (path) => loaded.read(path),
      steps: sc.steps,
      commands: sc.commands,
      random: sc.random,
      effects: sc.effects,
      ...sc.idleMotions ? { idleMotions: sc.idleMotions } : {},
      options: sc.options,
      record: {
        freeValues: sc.record.free,
        hits: sc.record.hits,
        drawables: sc.record.drawables
      }
    });
  } catch (e) {
    const info = errorInfo(e);
    result.error = e instanceof AnimationFormatError ? { kind: "ModelLoadError", message: info.message } : info;
    return result;
  }
  result.warnings.push(...report.warnings);
  const N = sc.steps.length;
  const forced = /* @__PURE__ */ new Set([...sc.record.hits.map((h) => h.frame), ...sc.record.drawables]);
  for (const f of report.frames) {
    const k = f.frame;
    if (!(k % sc.record.every === 0 || k === N - 1 || forced.has(k))) continue;
    const out = {
      frame: k,
      time: f.time,
      parameters: pIdx.map((i) => i < 0 ? null : f.parameters[i]),
      parts: partIdx.map((i) => i < 0 ? null : f.partOpacities[i]),
      free: sc.record.free.map((id) => f.freeValues[id] ?? null),
      modelOpacity: f.modelOpacity,
      motionAdvanced: f.motionUpdated,
      queueEmpty: f.queueEmpty,
      events: f.events,
      lipsync: f.lipSync
    };
    if (f.hitRecords)
      out.hits = f.hitRecords.map((h) => ({ ...h, box: h.box ? [...h.box] : null }));
    if (f.drawables) out.drawables = f.drawables;
    result.frames.push(out);
  }
  result.starts = report.starts.map((s) => ({
    frame: s.frame,
    ...s.command !== void 0 ? { command: s.command } : {},
    ...s.idle !== void 0 ? { idle: s.idle } : {},
    started: s.started
  }));
  result.randomUsed = report.randomUsed;
  if (report.randomExhausted)
    result.error = {
      kind: "RandomExhausted",
      message: `the random list (${sc.random.length} numbers) ran out in frame ${report.frames.length}`
    };
  return result;
}

// src/conformance/run.ts
var RESULT_FORMAT = "mochi2d-result/0";
function emptyResult(id, producer) {
  return {
    format: RESULT_FORMAT,
    scenario: id,
    producer,
    error: null,
    canvas: {},
    parameters: [],
    parts: [],
    drawables: [],
    warnings: []
  };
}
function scenarioKind(json) {
  const format = knownFormat(json?.format);
  return format === "mochi2d-scenario/0" ? "static" : format === "mochi2d-sequence/0" ? "sequence" : format === "mochi2d-anim-scenario/0" ? "animation" : null;
}
var RESULT_FORMAT_OF = {
  static: RESULT_FORMAT,
  sequence: SEQUENCE_RESULT_FORMAT,
  animation: ANIM_RESULT_FORMAT
};
function runStatic(sc, models, producer) {
  const result = emptyResult(sc.id, producer);
  try {
    if (!sc.model) throw new Error(`Scenario has no "model" (built-in scenes are render-only)`);
    const { model } = models.load(sc.model);
    const inst = new ModelInstance(model);
    const warnings = [...model.loadWarnings, ...applyRequest(inst, sc)];
    inst.evaluate();
    const snapshot = snapshotInstance(inst);
    return {
      format: RESULT_FORMAT,
      scenario: sc.id,
      producer,
      error: null,
      canvas: snapshot.canvas,
      parameters: snapshot.parameters,
      parts: snapshot.parts,
      drawables: snapshot.drawables,
      ...snapshot.offscreens ? { offscreens: snapshot.offscreens } : {},
      warnings
    };
  } catch (e) {
    result.error = errorInfo(e);
  }
  return result;
}
function invalidResult(id, format, producer, message) {
  const error = { kind: "InvalidScenario", message };
  if (format === SEQUENCE_RESULT_FORMAT)
    return {
      format: SEQUENCE_RESULT_FORMAT,
      producer,
      error,
      warnings: [],
      sequence: id,
      canvas: {},
      steps: []
    };
  if (format === ANIM_RESULT_FORMAT)
    return {
      format: ANIM_RESULT_FORMAT,
      producer,
      error,
      warnings: [],
      scenario: id,
      ids: { parameters: [], parts: [], free: [] },
      frames: [],
      starts: [],
      randomUsed: 0
    };
  return { ...emptyResult(id, producer), error };
}
function runScenarioJson(kind2, json, id, models, producer) {
  try {
    if (kind2 === "static") return runStatic(parseScenario(json), models, producer);
    if (kind2 === "sequence") return runSequence(parseSequence(json), models, producer);
    return runAnimFile(parseAnimScenario(json), models, producer);
  } catch (e) {
    const info = errorInfo(e);
    const r = invalidResult(id, RESULT_FORMAT_OF[kind2], producer, info.message);
    if (info.kind !== "InvalidScenario") r.error = info;
    return r;
  }
}

// src/conformance/results.ts
var emptySettings = () => settingsFromJson({ Version: 3, FileReferences: { Moc: "model.moc3", Textures: [] } }, "(none)");
var bytesOf = (b) => ArrayBuffer.isView(b) ? new Uint8Array(b.buffer, b.byteOffset, b.byteLength) : new Uint8Array(b);
var isBytes2 = (x) => x instanceof ArrayBuffer || ArrayBuffer.isView(x);
function scenarioResult(model, scenario, options = {}) {
  const producer = options.producer ?? `mochi2d@${MOCHI2D_VERSION}`;
  const o = typeof scenario === "object" && scenario !== null && !Array.isArray(scenario) ? scenario : null;
  const id = typeof o?.id === "string" && ID_RE.test(o.id) ? o.id : "scenario";
  const kind2 = scenarioKind(o);
  if (!o || !kind2)
    return invalidResult(
      id,
      RESULT_FORMAT,
      producer,
      o ? `unknown format ${JSON.stringify(o.format)}` : "scenario must be a JSON object"
    );
  let loaded;
  const models = {
    load() {
      loaded ??= loadResultModel(model, options);
      return loaded;
    }
  };
  const json = typeof o.model === "string" ? o : { ...o, model: "(given)" };
  return runScenarioJson(kind2, json, id, models, producer);
}
function loadResultModel(model, options) {
  let settings;
  try {
    const s = model.settings;
    settings = s === void 0 ? emptySettings() : typeof s === "string" ? settingsFromJson(JSON.parse(s.charCodeAt(0) === 65279 ? s.slice(1) : s), "model3.json") : isBytes2(s) ? parseModelSettings(bytesOf(s), "model3.json") : s;
  } catch (e) {
    throw new ModelLoadError(`settings file: ${e.message}`);
  }
  let moc;
  if (isBytes2(model.moc)) {
    try {
      moc = loadMoc(model.moc, options.strictDrawOrders ? { drawOrderRange: "reject" } : {});
    } catch (e) {
      if (!(e instanceof MocFormatError)) throw e;
      throw new ModelLoadError(`${settings.moc}: ${e.message}`);
    }
  } else moc = model.moc;
  const read = model.read ?? (() => void 0);
  return { settings, model: moc, read };
}
async function resultModelFromSource(source, settingsPath) {
  const path = resolveSettingsPath(source, settingsPath);
  const settingsBytes = await source.read(path);
  const settings = parseModelSettings(settingsBytes, path);
  const dir = dirnameOf(path);
  const moc = await source.read(joinPath(dir, settings.moc));
  const wanted = /* @__PURE__ */ new Set();
  for (const f of [settings.physics, settings.pose, settings.userData, settings.displayInfo])
    if (f) wanted.add(normalizePath(joinPath(dir, f)));
  for (const e of settings.expressions) wanted.add(normalizePath(joinPath(dir, e.file)));
  for (const g of settings.motions)
    for (const m of g.entries) {
      wanted.add(normalizePath(joinPath(dir, m.file)));
      if (m.sound) wanted.add(normalizePath(joinPath(dir, m.sound)));
    }
  const prefix = dir ? `${dir}/` : "";
  for (const f of source.list() ?? []) {
    const kind2 = classifyModelFile(f);
    if (f.startsWith(prefix) && (kind2 === "motion" || kind2 === "expression" || kind2 === "physics" || kind2 === "pose" || kind2 === "userdata" || kind2 === "displayinfo" || kind2 === "sound"))
      wanted.add(normalizePath(f));
  }
  const files = /* @__PURE__ */ new Map();
  for (const f of wanted) {
    try {
      files.set(f, await source.read(f));
    } catch {
    }
  }
  return {
    moc,
    settings,
    read: (p) => {
      try {
        return files.get(normalizePath(joinPath(dir, p)));
      } catch {
        return void 0;
      }
    }
  };
}
export {
  ANALYSIS_RATE,
  ANALYSIS_WINDOW,
  AnimationFormatError,
  Animator,
  ArchiveLimitError,
  DEFAULT_ARCHIVE_LIMITS,
  DEFAULT_FILE_LIMITS,
  DEFAULT_TEXTURE_LIMITS,
  FileLimitError,
  FileNotFoundError,
  LIVE_LIP_SYNC_DEFAULTS,
  LIVE_LIP_SYNC_NEUTRAL,
  LIVE_SILENCE_AFTER,
  LiveLipSync,
  MOCHI2D_VERSION,
  MOTION_SYNC_ANALYSIS_TYPE,
  MOTION_SYNC_ELEMENTS,
  MemoryFileSource,
  MocFormatError,
  MocWriteError,
  ModelInstance,
  ModelRuntime,
  MotionSyncAudioError,
  MotionSyncDriver,
  OverlayFileSource,
  PATCHABLE_FIELDS,
  ParameterFilter,
  RandomExhaustedError,
  SettingEngine,
  SettingsFormatError,
  SubdirFileSource,
  TextureFormatError,
  TextureLimitError,
  TickClock,
  UnsupportedArchiveError,
  VOWEL_FORMANTS,
  VoiceCalibration,
  VowelAnalyzer,
  WRITABLE_VERSIONS,
  WavFormatError,
  ZipFileSource,
  ZipFormatError,
  archiveKind,
  classifyModelFile,
  dbfsToAmplitude,
  decodeMotionSyncWav,
  decodeWav,
  findMotionSyncSetting,
  findSettingsFiles,
  formatResultJson,
  frameImage,
  imagePosition,
  loadAnimationAssets,
  loadMoc,
  loadModelBundle,
  mocModelFromData,
  neutralVoiceProfile,
  outputPosition,
  parseDisplayInfo,
  parseExpression,
  parseModelSettings,
  parseMotion,
  parseMotionSync,
  parsePhysics,
  parsePose,
  parseUserData,
  readMoc,
  readText,
  readTextureHeader,
  resolveSettingsPath,
  resultModelFromSource,
  runAnimationScenario,
  runAnimationScenarioReport,
  scenarioResult,
  sequenceRandom,
  snapshotInstance,
  soundFormat,
  soundStatistics,
  sourceFromZip,
  synthesizeVoice,
  synthesizeVowel,
  validateMoc,
  vertexBounds,
  voiceProfileFromJson,
  windowFeatures,
  writeMoc,
  writeMotionSync,
  writePhysics
};
//# sourceMappingURL=headless.js.map
