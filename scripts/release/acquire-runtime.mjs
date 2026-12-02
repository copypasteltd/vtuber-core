import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../..', import.meta.url));
const cache = resolve(root, 'dist/.runtime-cache');
await mkdir(cache, { recursive: true });
async function get(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(120000) });
  if (!response.ok || !response.url.startsWith('https://')) throw new Error('HTTPS download failed: ' + url);
  return Buffer.from(await response.arrayBuffer());
}
const pythonURL = 'https://www.python.org/ftp/python/3.12.10/python-3.12.10-embed-amd64.zip';
const signature = JSON.parse(await get(pythonURL + '.sigstore'));
const pythonHash = signature.messageSignature?.messageDigest?.digest;
if (!pythonHash) throw new Error('Official Python Sigstore bundle omitted SHA-256 digest');
const pythonSHA = Buffer.from(pythonHash, 'base64').toString('hex');
const pillowMeta = JSON.parse(await get('https://pypi.org/pypi/Pillow/12.3.0/json'));
const wheel = pillowMeta.urls.find(x => x.filename === 'pillow-12.3.0-cp312-cp312-win_amd64.whl');
if (!wheel || !wheel.url.startsWith('https://files.pythonhosted.org/')) throw new Error('Pinned official Pillow wheel missing');
const records = [
 { name:'python', version:'3.12.10', file:'python-3.12.10-embed-amd64.zip', url:pythonURL, sha256:pythonSHA, digestSource:pythonURL+'.sigstore', license:'PSF-2.0' },
 { name:'pillow', version:'12.3.0', file:wheel.filename, url:wheel.url, sha256:wheel.digests.sha256, digestSource:'https://pypi.org/pypi/Pillow/12.3.0/json', license:'HPND' },
];
for (const item of records) {
  let data; try { data = await readFile(resolve(cache,item.file)); } catch { data = await get(item.url); }
  if (createHash('sha256').update(data).digest('hex') !== item.sha256) throw new Error('SHA-256 mismatch: '+item.file);
  await writeFile(resolve(cache,item.file),data);
  console.log(item.file, item.sha256, data.length);
}
const licenseURL = 'https://raw.githubusercontent.com/google-ai-edge/mediapipe/v0.10.32/LICENSE';
const license = await get(licenseURL);
await writeFile(resolve(cache,'MediaPipe-LICENSE.txt'),license);
await writeFile(resolve(cache,'runtime-lock.json'), JSON.stringify({schema:1,runtimes:records,mediaPipeLicense:{url:licenseURL,sha256:createHash('sha256').update(license).digest('hex')}},null,2)+String.fromCharCode(10));
console.log('Runtime acquisition complete. Review and copy lock to scripts/release/runtime-lock.json.');
