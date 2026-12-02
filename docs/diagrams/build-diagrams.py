"""Rebuild documentation diagrams with native Python + Pillow; no camera or network.
SVG/PNG are IR-based static previews, not draw.io or Mermaid native exports.
Usage: python docs/diagrams/build-diagrams.py
"""
from pathlib import Path
from datetime import date, timedelta
import json, math, html, xml.etree.ElementTree as ET
from PIL import Image, ImageDraw, ImageFont
BASE = Path(__file__).resolve().parent
ROOT = BASE.parent.parent
W, H = 1540, 1240
COLORS = {'input':('#f5f5f5','#666666'), 'browser':('#dae8fc','#6c8ebf'), 'worker':('#e1d5e7','#9673a6'), 'host':('#ffe6cc','#d79b00'), 'storage':('#d5e8d4','#82b366')}
# IDs and routes are shared by both languages, source XML, and previews.
RAW = [
 ('webcam','Selected webcam','所选普通摄像头','Manual video permission; audio off','手动授权视频；不采集音频','input',60,140,'apps/pink-stage/web/control.mjs',667,'browser.device'),
 ('phone','USB rear-camera preview','USB 手机后摄预览','scrcpy window; explicit start','scrcpy 窗口；用户明确启动','input',60,380,'apps/pink-stage/phone-window-frames.py',75,'device.usb'),
 ('phone-bridge','Phone frame bridge','手机帧桥接','Python window capture + Node cache','Python 窗口采集 + Node 最新帧','host',410,380,'apps/pink-stage/phone-input.mjs',89,'host.helper'),
 ('control','Control renderer','控制页 renderer','Raw preview + manual input lifecycle','原始预览 + 手动输入生命周期','browser',410,140,'apps/pink-stage/web/control.mjs',448,'browser.control'),
 ('worker','Face inference Worker','人脸识别 Worker','Local MediaPipe CPU / VIDEO','本地 MediaPipe CPU / VIDEO','worker',760,140,'apps/pink-stage/web/face-worker.mjs',7,'browser.worker'),
 ('mapping','Face parameter mapping','面部参数映射','Neutral calibration; head proxies','中性校准；身体角度为头部代理','browser',1110,140,'apps/pink-stage/web/control.mjs',384,'browser.control'),
 ('api','Loopback owner/session API','本机 owner/session API','Capability + owner + sequence','能力凭据 + owner + sequence','host',1110,380,'apps/pink-stage/server.mjs',428,'host.loopback'),
 ('relay','Shared state + SSE','共享状态 + SSE','Parameters / commands / layout only','仅参数、命令、布局等状态','host',1110,660,'apps/pink-stage/server.mjs',124,'host.loopback'),
 ('stage','Stage renderer','舞台 renderer','MochiView; load model; clamp + smooth','MochiView；加载模型、限幅与平滑','browser',760,660,'apps/pink-stage/web/stage.mjs',276,'browser.stage'),
 ('outputs','Desktop / OBS outputs','桌面 / OBS 输出','Transparent Electron / browser source','透明 Electron 窗口 / 浏览器来源','input',410,660,'apps/pink-stage/desktop/main.cjs',1208,'host.output'),
 ('library','Model library + archive helper','模型库 + 归档 helper','model-library.mjs + model-package.py','model-library.mjs + model-package.py','host',760,960,'apps/pink-stage/model-library.mjs',97,'host.loopback'),
 ('persistence','Local persistence','本地持久化','Layout / tuning / profiles / model files','布局、调参、配置档与模型文件','storage',1110,960,'apps/pink-stage/server.mjs',33,'host.files'),
]
ERAW = [
 ('camera-video','webcam','control','Video track','视频轨道','MediaStream',[(330,195),(410,195)],(370,177),'apps/pink-stage/web/control.mjs',701),
 ('phone-window','phone','phone-bridge','Window pixels','窗口像素','Windows ImageGrab + stdio JPEG',[(330,435),(410,435)],(370,416),'apps/pink-stage/phone-window-frames.py',147),
 ('phone-http','phone-bridge','control','GET JPEG /api/phone/frame','GET JPEG /api/phone/frame','HTTP image/jpeg',[(545,380),(545,315),(450,315),(450,250)],(640,300),'apps/pink-stage/web/control.mjs',461),
 ('bitmap','control','worker','Bitmap','bitmap','postMessage transferable',[(680,185),(760,185)],(720,165),'apps/pink-stage/web/control.mjs',548),
 ('landmarks','worker','mapping','Landmarks','识别结果','postMessage result',[(1030,195),(1110,195)],(1070,175),'apps/pink-stage/web/face-worker.mjs',38),
 ('tracking-json','mapping','api','POST mapped parameters','POST 映射参数','HTTP JSON /api/tracking',[(1245,250),(1245,380)],(1350,315),'apps/pink-stage/web/control.mjs',220),
 ('lifecycle','control','api','Start / renew / commands','启动 / 续期 / 命令','HTTP JSON owner/session',[(680,225),(720,225),(720,575),(1155,575),(1155,490)],(910,555),'apps/pink-stage/web/control.mjs',205),
 ('manage-phone','api','phone-bridge','Start / stop owned helper','按 owner 启停 helper','Local call + child stdio',[(1110,435),(680,435)],(895,415),'apps/pink-stage/server.mjs',445),
 ('accept-state','api','relay','Sanitize + accept','清洗并接受','In-process state mutation',[(1245,490),(1245,660)],(1340,580),'apps/pink-stage/server.mjs',487),
 ('sse-control','relay','control','SSE state','SSE 状态','HTTP text/event-stream',[(1110,685),(1060,685),(1060,620),(360,620),(360,225),(410,225)],(515,601),'apps/pink-stage/web/control.mjs',910),
 ('sse-stage','relay','stage','SSE state','SSE 状态','HTTP text/event-stream',[(1110,745),(1030,745)],(1070,775),'apps/pink-stage/web/stage.mjs',405),
 ('stage-display','stage','outputs','Surface','画面','Electron loadURL / OBS browser source',[(760,715),(680,715)],(720,695),'apps/pink-stage/desktop/main.cjs',1306),
 ('models-api','api','library','Model routes','模型接口','Local library call',[(1380,465),(1410,465),(1410,900),(1000,900),(1000,960)],(1210,925),'apps/pink-stage/server.mjs',215),
 ('model-assets','library','stage','HTTP model assets','HTTP 模型资源','HTTP model entry/assets',[(945,960),(945,770)],(980,847),'apps/pink-stage/web/stage.mjs',374),
 ('model-store','library','persistence','Files','文件','Filesystem atomic rename',[(1030,1015),(1110,1015)],(1070,1044),'apps/pink-stage/model-library.mjs',390),
 ('settings-store','api','persistence','Settings / profiles','设置 / 配置档','Filesystem atomic rename',[(1380,405),(1460,405),(1460,1015),(1380,1015)],(1435,860),'apps/pink-stage/server.mjs',373),
]
def dump(path, obj): path.write_text(json.dumps(obj, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
def font(size, bold=False):
    candidates = [Path('C:/Windows/Fonts/msyhbd.ttc' if bold else 'C:/Windows/Fonts/msyh.ttc'), Path('C:/Windows/Fonts/arialbd.ttf' if bold else 'C:/Windows/Fonts/arial.ttf')]
    for p in candidates:
        if p.exists(): return ImageFont.truetype(str(p),size)
    return ImageFont.load_default(size=size)
def esc(s): return html.escape(str(s),quote=True)
def build_ir(lang):
    nodes=[]
    for i,(id,en,zh,bodyen,bodyzh,role,x,y,path,line,boundary) in enumerate(RAW,1):
        nodes.append({'id':id,'label':en if lang=='en' else zh,'kind':'module','labels':{'en':en,'zh':zh},'body':bodyen if lang=='en' else bodyzh,'role':role,'x':x,'y':y,'width':270,'height':110,'properties':{'trust_boundary':boundary,'scope':'local-only','implementation':'source-reviewed'},'provenance':{'path':path,'line':line,'evidence_id':f'E{i:02}'}})
    edges=[]
    for id,src,tgt,en,zh,protocol,points,anchor,path,line in ERAW:
        edges.append({'id':id,'source':src,'target':tgt,'label':en if lang=='en' else zh,'kind':'dataflow','properties':{'protocol':protocol},'provenance':{'path':path,'line':line},'points':points,'label_anchor':anchor})
    return {'schema':'drawio-skill/diagram-ir/v1','metadata':{'title':'Runtime architecture diagram' if lang=='en' else '运行时架构图 · Runtime architecture diagram','language':lang,'scope':'Pink Stage runtime; local processing only; not a complete repository module map','evidence':'source inspection, 2026-12-03','native_export':False,'preview_renderer':'same-IR custom SVG / Pillow; not draw.io native export'},'nodes':nodes,'edges':edges,'views':[]}
def xml_diagram(ir, lang):
    mx=ET.Element('mxfile',host='drawio',version='26.0.0')
    page=ET.SubElement(mx,'diagram',id='runtime-'+lang,name='Runtime architecture '+lang.upper())
    model=ET.SubElement(page,'mxGraphModel',dx=str(W),dy=str(H),grid='1',gridSize='10',page='1',pageWidth=str(W),pageHeight=str(H),background='#ffffff')
    root=ET.SubElement(model,'root');ET.SubElement(root,'mxCell',id='0');ET.SubElement(root,'mxCell',id='1',parent='0')
    title=ir['metadata']['title']+'<br><span style="font-size:12px">'+('Local processing · manual input · no cloud service' if lang=='en' else '本地处理 · 手动输入 · 无云端服务')+'</span>'
    c=ET.SubElement(root,'mxCell',id='local-boundary',value=title,style='swimlane;startSize=100;container=1;pointerEvents=0;html=1;convertToSvg=1;fontSize=24;fontStyle=1;fillColor=#ffffff;swimlaneFillColor=#ffffff;strokeColor=#c5ccd6;',vertex='1',parent='1')
    ET.SubElement(c,'mxGeometry',x='0',y='0',width=str(W),height=str(H),attrib={'as':'geometry'})
    lookup={n['id']:n for n in ir['nodes']}
    for e in ir['edges']:
        points=e['points'];s=lookup[e['source']];t=lookup[e['target']]
        sx,sy=points[0];tx,ty=points[-1]
        style=f'edgeStyle=orthogonalEdgeStyle;rounded=1;orthogonalLoop=1;jettySize=auto;endArrow=classic;html=1;convertToSvg=1;strokeColor=#53677f;fontColor=#24364b;fontSize=11;labelBackgroundColor=#ffffff;exitX={(sx-s["x"])/270};exitY={(sy-s["y"])/110};entryX={(tx-t["x"])/270};entryY={(ty-t["y"])/110};'
        c=ET.SubElement(root,'mxCell',id=e['id'],value=e['label'],style=style,edge='1',parent='local-boundary',source=e['source'],target=e['target'],attrib={'data-model-id':e['id'],'data-kind':e['kind'],'data-properties':json.dumps(e['properties']),'data-provenance':json.dumps(e['provenance'])})
        g=ET.SubElement(c,'mxGeometry',relative='1',attrib={'as':'geometry'})
        a=ET.SubElement(g,'Array',attrib={'as':'points'})
        for x,y in points[1:-1]: ET.SubElement(a,'mxPoint',x=str(x),y=str(y))
    for n in ir['nodes']:
        f,stroke=COLORS[n['role']];p=n['provenance'];value='<b>'+esc(n['label'])+'</b><br>'+esc(n['body'])+'<br><span style="font-size:10px">EVIDENCE '+p['evidence_id']+' · '+esc(p['path'].split('/')[-1])+':'+str(p['line'])+'</span>'
        style=f'rounded=1;whiteSpace=wrap;html=1;convertToSvg=1;fillColor={f};strokeColor={stroke};fontColor=#182536;fontSize=14;fontFamily=Microsoft YaHei;spacing=8;'
        c=ET.SubElement(root,'mxCell',id=n['id'],value=value,style=style,vertex='1',parent='local-boundary',attrib={'data-model-id':n['id'],'data-kind':n['kind'],'data-properties':json.dumps(n['properties']),'data-source-label':n['label'],'data-provenance':json.dumps(p)})
        ET.SubElement(c,'mxGeometry',x=str(n['x']),y=str(n['y']),width='270',height='110',attrib={'as':'geometry'})
    # Notes are parent-bearing containers so semantic graph tools do not mistake them for runtime modules.
    for id,y,text in [('legend',1125,'Blue: renderer | Purple: Worker | Orange: local host | Green: files | Gray: input/output' if lang=='en' else '蓝：renderer | 紫：Worker | 橙：本机服务 | 绿：文件 | 灰：输入/输出'),('frame-note',1160,'RAW FRAMES NEVER USE SSE. JPEG: /api/phone/frame; SSE: state / parameters only.' if lang=='en' else '原始帧不经过 SSE。JPEG：/api/phone/frame；SSE：仅状态与参数。'),('preview-note',1190,'Static previews use this IR; draw.io CLI unavailable. See ARCHITECTURE.md for full evidence.' if lang=='en' else '静态预览来自相同 IR；draw.io CLI 缺失。完整证据见 ARCHITECTURE.md。')]:
        c=ET.SubElement(root,'mxCell',id=id,value=text,style='text;container=1;html=1;convertToSvg=1;align=left;fontSize=13;fontColor=#24364b;strokeColor=none;fillColor=none;',vertex='1',parent='local-boundary'); ET.SubElement(c,'mxGeometry',x='60',y=str(y),width='1370',height='30',attrib={'as':'geometry'})
        stub=ET.SubElement(root,'mxCell',id=id+'-child',parent=id)
    ET.indent(mx)
    ET.ElementTree(mx).write(BASE/f'runtime-architecture.{lang}.drawio',encoding='utf-8',xml_declaration=True)
def architecture_preview(ir,lang):
    im=Image.new('RGB',(W,H),'white');d=ImageDraw.Draw(im)
    svg=[f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" role="img" aria-labelledby="title desc"><title id="title">{esc(ir["metadata"]["title"])}</title><desc id="desc">Source-backed local runtime graph. Raw camera pixels do not travel over SSE. Static IR preview, not a draw.io native export.</desc><defs><marker id="arrow" markerWidth="10" markerHeight="8" refX="9" refY="4" orient="auto"><path d="M0,0 L10,4 L0,8 Z" fill="#53677f"/></marker></defs><rect width="100%" height="100%" fill="white"/><g font-family="Microsoft YaHei, Arial, sans-serif">']
    def text(x,y,s,size=14,fill='#182536',anchor='start',bold=False):
        svg.append(f'<text x="{x}" y="{y}" font-size="{size}" fill="{fill}" text-anchor="{anchor}" font-weight="{700 if bold else 400}">{esc(s)}</text>')
        d.text((x,y),s,font=font(size,bold),fill=fill,anchor={'start':'ls','middle':'ms','end':'rs'}[anchor])
    text(60,54,ir['metadata']['title'],30,bold=True)
    text(60,85,'LOCAL PROCESSING · MANUAL INPUT · NO CLOUD SERVICE' if lang=='en' else '本地处理 · 用户手动启动输入 · 无云端服务',16)
    text(1475,85,'SOURCE REVIEW · 2026-12-03',12,anchor='end')
    for e in ir['edges']:
        pts=e['points'];svg.append('<polyline points="'+' '.join(f'{x},{y}' for x,y in pts)+'" fill="none" stroke="#53677f" stroke-width="2" marker-end="url(#arrow)"/>')
        d.line(pts,fill='#53677f',width=2)
        x,y=pts[-1];px,py=pts[-2];ang=math.atan2(y-py,x-px);tri=[(x,y),(x-10*math.cos(ang)+4*math.sin(ang),y-10*math.sin(ang)-4*math.cos(ang)),(x-10*math.cos(ang)-4*math.sin(ang),y-10*math.sin(ang)+4*math.cos(ang))];d.polygon(tri,fill='#53677f')
        x,y=e['label_anchor'];size=12;box=d.textbbox((x,y),e['label'],font=font(size),anchor='ms');d.rectangle((box[0]-4,box[1]-3,box[2]+4,box[3]+3),fill='white')
        width=box[2]-box[0]+8;svg.append(f'<rect x="{x-width/2}" y="{y-14}" width="{width}" height="20" fill="white"/>');text(x,y,e['label'],size,anchor='middle')
    for n in ir['nodes']:
        x,y=n['x'],n['y'];fill,stroke=COLORS[n['role']];svg.append(f'<g id="{n["id"]}"><title>{esc(n["provenance"]["path"])}:{n["provenance"]["line"]}</title><rect x="{x}" y="{y}" width="270" height="110" rx="12" fill="{fill}" stroke="{stroke}" stroke-width="2"/></g>')
        d.rounded_rectangle((x,y,x+270,y+110),radius=12,fill=fill,outline=stroke,width=2)
        text(x+135,y+32,n['label'],17,anchor='middle',bold=True);text(x+135,y+60,n['body'],12,anchor='middle')
        p=n['provenance'];text(x+135,y+89,f'EVIDENCE {p["evidence_id"]} · {p["path"].split("/")[-1]}:{p["line"]}',11,anchor='middle')
    text(60,1142,'RENDERER  /  WORKER  /  LOCAL HOST  /  FILES  /  INPUT-OUTPUT' if lang=='en' else '颜色表示 renderer / Worker / 本机服务 / 文件 / 输入输出',13)
    text(60,1174,'RAW FRAMES NEVER USE SSE. JPEG uses /api/phone/frame; SSE carries state and parameters.' if lang=='en' else '原始帧不经过 SSE：JPEG 使用 /api/phone/frame；SSE 只承载状态与参数。',15,bold=True)
    text(60,1205,'Static preview from shared IR; draw.io native export unavailable. Full evidence: docs/ARCHITECTURE.md.' if lang=='en' else '相同 IR 生成的静态预览；缺少 draw.io 原生导出。完整证据：docs/ARCHITECTURE.md。',12)
    svg.append('</g></svg>');(BASE/f'runtime-architecture.{lang}.svg').write_text(''.join(svg),encoding='utf-8');im.save(BASE/f'runtime-architecture.{lang}.png')

# Calendar-day estimates. End is exclusive; milestones have zero chart duration.
TASKS=[
 ('baseline','Planning baseline','计划基线','setup','2026-12-03',0,[],False),
 ('a1','Manual rear-camera accuracy matrix','手动后摄准确性矩阵','a','2026-12-03',3,['baseline'],True),
 ('a2','Long-load and recovery sessions','长时负载与恢复验证','a','2026-12-06',4,['a1'],True),
 ('a3','Input evidence checkpoint','输入证据检查点','a','2026-12-10',0,['a2'],True),
 ('b1','Third-party model compatibility matrix','第三方模型兼容矩阵','b','2026-12-03',2,['baseline'],False),
 ('b2','Import render and parameter checks','导入渲染与参数检查','b','2026-12-05',4,['b1'],False),
 ('b3','Model evidence checkpoint','模型证据检查点','b','2026-12-09',0,['b2'],False),
 ('c1','Cross-device and installer matrix','跨设备与安装器矩阵','c','2026-12-03',3,['baseline'],False),
 ('c2','Installer and setup improvements','安装器与启动改善','c','2026-12-06',4,['c1'],False),
 ('c3','Release hardening and regression','发布加固与回归','c','2026-12-10',3,['a3','b3','c2'],True),
 ('buffer','Contingency and evidence review','缓冲与证据复核','c','2026-12-13',2,['c3'],True),
 ('decision','Release readiness decision','发布就绪性决策','c','2026-12-15',0,['buffer'],True),
]
SECTIONS={'en':{'setup':'Planning','a':'A · Human rear-camera evidence','b':'B · Model compatibility','c':'C · Devices installer and release'},'zh':{'setup':'计划','a':'A · 真人后摄证据','b':'B · 模型兼容','c':'C · 设备安装与发布'}}
def roadmaps(lang):
    title='VTuber Core — estimated roadmap' if lang=='en' else 'VTuber Core — 估算路线图'
    out=['gantt',f'    title {title}','    dateFormat YYYY-MM-DD','    axisFormat %m-%d','    todayMarker off']
    for section in ['setup','a','b','c']:
        out.append('    section '+SECTIONS[lang][section])
        for id,en,zh,_,start,duration,deps,crit in [t for t in TASKS if t[3]==section]:
            label=en if lang=='en' else zh;status=('milestone, ' if not duration else '')+('crit, ' if crit else '')
            # Baseline anchoring tasks are explicit ISO; downstream tasks show after dependencies.
            when=start if len(deps)==0 or deps==['baseline'] else 'after '+' '.join(deps)
            out.append(f'        {label} :{status}{id}, {when}, {duration}d')
    (BASE/f'roadmap.{lang}.mmd').write_text('\n'.join(out)+'\n',encoding='utf-8')
    def icsescape(s):return s.replace(chr(92),chr(92)*2).replace(';',chr(92)+';').replace(',',chr(92)+',').replace(chr(10),chr(92)+'n')
    lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//VTuber Core//Estimated Roadmap//'+lang.upper(),'CALSCALE:GREGORIAN','METHOD:PUBLISH','X-WR-CALNAME:'+icsescape(title)]
    for id,en,zh,section,start,duration,deps,crit in TASKS:
        end=date.fromisoformat(start)+timedelta(days=max(1,duration));summary=('ESTIMATE · ' if lang=='en' else '估算 · ')+(en if lang=='en' else zh)
        lines+=['BEGIN:VEVENT',f'UID:vtuber-core-20261203-{lang}-{id}@roadmap.local','DTSTAMP:20261202T195121Z','DTSTART;VALUE=DATE:'+start.replace('-',''),'DTEND;VALUE=DATE:'+end.strftime('%Y%m%d'),'SUMMARY:'+icsescape(summary),'STATUS:TENTATIVE','TRANSP:TRANSPARENT','DESCRIPTION:'+icsescape('Planning estimate, not completed work or a release commitment. Dependencies: '+(', '.join(deps) or 'none')+'. Critical path: '+str(crit)+'.')]
        for dep in deps:lines.append(f'RELATED-TO;RELTYPE=PARENT:vtuber-core-20261203-{lang}-{dep}@roadmap.local')
        lines+=['END:VEVENT']
    lines+=['END:VCALENDAR']
    # RFC5545 fold at <=75 UTF-8 octets; continuation starts with a space.
    folded=[]
    for line in lines:
        row='';limit=75
        for ch in line:
            if len((row+ch).encode('utf-8'))>limit:folded.append(row);row=' '+ch
            else:row+=ch
        folded.append(row)
    (BASE/f'roadmap.{lang}.ics').write_bytes(('\r\n'.join(folded)+'\r\n').encode('utf-8'))
    w,h=1540,900;left=520;unit=65;top=150;row=50
    im=Image.new('RGB',(w,h),'white');d=ImageDraw.Draw(im)
    svg=[f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" role="img"><title>{esc(title)}</title><desc>Estimated plan from 2026-12-03 to 2026-12-15. Static timeline from shared dated task data, not a Mermaid native export.</desc><rect width="100%" height="100%" fill="white"/><g font-family="Microsoft YaHei, Arial, sans-serif">']
    def tx(x,y,s,size=14,fill='#182536',bold=False):
        svg.append(f'<text x="{x}" y="{y}" fill="{fill}" font-size="{size}" font-weight="{700 if bold else 400}">{esc(s)}</text>');d.text((x,y),s,font=font(size,bold),fill=fill,anchor='ls')
    tx(50,55,title,30,bold=True);tx(50,90,'2026-12-03 → 2026-12-15 · calendar days · tentative; no completed-work claim' if lang=='en' else '2026-12-03 → 2026-12-15 · 自然日估算 · 未宣称完成或承诺发布',17)
    origin=date(2026,12,3)
    for i in range(14):
        x=left+i*unit;svg.append(f'<line x1="{x}" y1="125" x2="{x}" y2="755" stroke="#e1e6ed"/>');d.line((x,125,x,755),fill='#e1e6ed');tx(x+4,135,(origin+timedelta(days=i)).strftime('%m-%d'),12)
    for i,(id,en,zh,section,start,duration,deps,crit) in enumerate(TASKS):
        y=top+i*row;x=left+(date.fromisoformat(start)-origin).days*unit;label=en if lang=='en' else zh;tx(50,y+22,('◆ ' if not duration else '')+label,15,bold=not duration)
        if deps:tx(50,y+40,'after '+', '.join(deps),11,'#52677f')
        color='#b85370' if crit else '#527dba'
        if duration:
            width=duration*unit;svg.append(f'<rect x="{x}" y="{y+7}" width="{width}" height="24" rx="5" fill="{color}"/>');d.rounded_rectangle((x,y+7,x+width,y+31),radius=5,fill=color)
        else:
            pts=[(x,y+7),(x+12,y+19),(x,y+31),(x-12,y+19)];svg.append('<polygon points="'+' '.join(f'{a},{b}' for a,b in pts)+f'" fill="{color}"/>');d.polygon(pts,fill=color)
    tx(50,810,'Rose = critical path · Blue = parallel work · Diamond = checkpoint' if lang=='en' else '玫红 = 关键路径 · 蓝 = 并行工作 · 菱形 = 检查点',16)
    tx(50,845,'Static SVG/PNG preview from schedule data. Mermaid source is editable; readiness is a decision, not automatic release.' if lang=='en' else '此 SVG/PNG 为计划数据生成的静态预览；Mermaid 源码可编辑。就绪性决策不等于自动发布。',13)
    svg.append('</g></svg>');(BASE/f'roadmap.{lang}.svg').write_text(''.join(svg),encoding='utf-8');im.save(BASE/f'roadmap.{lang}.png')
    return out

def main():
    BASE.mkdir(parents=True,exist_ok=True)
    for lang in ['en','zh']:
        ir=build_ir(lang);dump(BASE/f'runtime-architecture.{lang}.ir.json',ir);xml_diagram(ir,lang);architecture_preview(ir,lang);roadmaps(lang)
    dump(BASE/'runtime-architecture.policy.json',{'rules':['no-orphans','trust-boundaries-use-protocol','accessible-contrast']})
    schedule=[]
    for id,en,zh,section,start,duration,deps,crit in TASKS:schedule.append({'id':id,'labels':{'en':en,'zh':zh},'start':start,'end_exclusive':(date.fromisoformat(start)+timedelta(days=duration)).isoformat(),'duration_days':duration,'dependencies':deps,'milestone':duration==0,'critical':crit,'status':'estimate'})
    dump(BASE/'roadmap.schedule.json',{'start':'2026-12-03','readiness_decision':'2026-12-15','calendar':'all-day dates, no timezone conversion, exclusive event ends','status':'planning estimate, not completed or committed','tasks':schedule})
    print('Created EN/ZH editable draw.io XML + IR; Mermaid + ICS; custom static SVG/PNG previews.')
if __name__=='__main__':main()
