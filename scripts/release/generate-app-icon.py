"""Generate application icon variants from the unchanged existing tray artwork."""
from pathlib import Path
from PIL import Image
import hashlib,json,struct,io
root=Path(__file__).resolve().parents[2]
desktop=root/'apps/pink-stage/desktop'
source=desktop/'tray.png'
original=Image.open(source).convert('RGBA')
if original.size != (32,32):raise RuntimeError('Expected the original32px tray artwork')
sizes=[16,20,24,32,40,48,64,128,256]
frames=[]
for side in sizes:
 image=original.copy() if side==32 else original.resize((side,side),Image.Resampling.LANCZOS)
 output=io.BytesIO();image.save(output,format='PNG',optimize=True);frames.append((side,output.getvalue()))
header=struct.pack('<HHH',0,1,len(frames));offset=6+16*len(frames);entries=[]
for side,payload in frames:
 entries.append(struct.pack('<BBBBHHII',side if side<256 else 0,side if side<256 else 0,0,0,1,32,len(payload),offset));offset+=len(payload)
icon=header+b''.join(entries)+b''.join(payload for _,payload in frames)
(desktop/'app.ico').write_bytes(icon)
original.resize((256,256),Image.Resampling.LANCZOS).save(desktop/'app-icon.png',optimize=True)
metadata={'source':'tray.png','sourceSha256':hashlib.sha256(source.read_bytes()).hexdigest(),'method':'Existing tray artwork, preserved32px pixels; Lanczos resampling for other sizes. No new design or AI generation.','sizes':sizes,'icoSha256':hashlib.sha256(icon).hexdigest(),'license':'Same repository MIT integration artwork as original tray icon'}
(desktop/'app-icon.json').write_text(json.dumps(metadata,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'source':'tray.png','sizes':sizes,'icoSha256':metadata['icoSha256'],'originalUnmodified':True}))
