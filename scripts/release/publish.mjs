import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
const version=JSON.parse(await readFile('package.json','utf8')).version,tag='v'+version;
const repository=process.env.GITHUB_REPOSITORY||'copypasteltd/vtuber-core';
if(process.env.GITHUB_REF_NAME!==tag||repository!=='copypasteltd/vtuber-core')throw new Error('Publishing requires the expected repository version tag');
const token=process.env.GITHUB_TOKEN;if(!token)throw new Error('GitHub Actions release token is required');
const headers={Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'VTuber-Core-release'},api='https://api.github.com/repos/'+repository;
async function request(url,options={}){const response=await fetch(url,{...options,headers:{...headers,...options.headers},signal:AbortSignal.timeout(600000)});if(!response.ok){const detail=await response.json().catch(()=>({}));throw new Error('Release API failed: '+response.status+' '+String(detail.message||'').slice(0,180));}return response.status===204?null:response.json();}
const notes=await readFile('docs/releases/'+tag+'.md','utf8');
const existing=await fetch(api+'/releases/tags/'+tag,{headers,signal:AbortSignal.timeout(20000)});let release;
if(existing.status===404)release=await request(api+'/releases',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({tag_name:tag,name:'VTuber Core '+version,body:notes,draft:true,prerelease:false})});
else if(existing.ok)release=await existing.json();else throw new Error('Cannot inspect release: '+existing.status);
const files=['VTuber-Core-'+version+'-windows-x64.zip','SHA256SUMS'];
for(const name of files){const bytes=await readFile(resolve('dist',name));const old=release.assets?.find(asset=>asset.name===name);if(old)await request(api+'/releases/assets/'+old.id,{method:'DELETE'});const asset=await request(release.upload_url.split('{')[0]+'?name='+encodeURIComponent(name),{method:'POST',headers:{'Content-Type':name.endsWith('.zip')?'application/zip':'text/plain','Content-Length':String(bytes.length)},body:bytes});console.log(JSON.stringify({asset:asset.name,bytes:asset.size,sha256:createHash('sha256').update(bytes).digest('hex')}));}
const draft=await request(api+'/releases/'+release.id);if(!files.every(name=>draft.assets.some(a=>a.name===name&&a.state==='uploaded'&&a.size>0)))throw new Error('Release assets incomplete');
const checked=await request(api+'/releases/'+release.id,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'VTuber Core '+version,body:notes,draft:false,prerelease:false,make_latest:'true'})});console.log(JSON.stringify({release:checked.html_url,tag:checked.tag_name,draft:checked.draft,prerelease:checked.prerelease,assets:checked.assets.map(a=>({name:a.name,bytes:a.size,url:a.browser_download_url}))}));
