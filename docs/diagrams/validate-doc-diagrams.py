"""Validate generated documentation locally. Optional argument: draw.io skill scripts directory.
Uses only native Python; does not open cameras, browser tabs, Docker or WSL.
"""
from pathlib import Path
from datetime import date, timedelta
import json, re, sys, subprocess, xml.etree.ElementTree as ET
BASE=Path(__file__).resolve().parent
ROOT=BASE.parent.parent
report={'scope':'documentation graph, dates and file consistency; no physical camera or runtime performance measurements','native_drawio_export':False,'native_mermaid_render':False,'preview_method':'custom SVG and Pillow from shared definitions','languages':{}}
skill=Path(sys.argv[1]) if len(sys.argv)>1 else None
schedule=json.loads((BASE/'roadmap.schedule.json').read_text(encoding='utf-8'))
for lang in ['en','zh']:
    checks={};ir=json.loads((BASE/f'runtime-architecture.{lang}.ir.json').read_text(encoding='utf-8'))
    tree=ET.parse(BASE/f'runtime-architecture.{lang}.drawio');cells=tree.findall('.//mxCell')
    assert len(ir['nodes'])==12 and len(ir['edges'])==16
    assert len({n['id'] for n in ir['nodes']})==12
    assert all(e.find('mxGeometry').get('relative')=='1' for e in cells if e.get('edge')=='1')
    for item in ir['nodes']+ir['edges']:
        source=ROOT/item['provenance']['path'];line=item['provenance']['line']
        assert source.is_file() and 0<line<=len(source.read_text(encoding='utf-8').splitlines())
    checks['graph']={'nodes':12,'edges':16,'provenance_paths_and_lines_exist':True,'edge_geometry_valid':True}
    for typ in ['runtime-architecture','roadmap']:ET.parse(BASE/f'{typ}.{lang}.svg')
    checks['svg_xml']='parsed both static previews'
    text=(BASE/f'roadmap.{lang}.mmd').read_text(encoding='utf-8');assert text.startswith('gantt\n') and 'dateFormat YYYY-MM-DD' in text
    tasks={t['id']:t for t in schedule['tasks']};mmd={}
    for line in text.splitlines():
        if ' :' not in line:continue
        label,body=line.split(' :',1);parts=[v.strip() for v in body.split(',')];flags=[]
        while parts[0] in ['crit','milestone','done','active']:flags.append(parts.pop(0))
        id,when,duration=parts;assert id not in mmd and id in tasks
        task=tasks[id];assert int(duration[:-1])==task['duration_days'] and ('done' not in flags) and ('active' not in flags)
        if when.startswith('after '):
            deps=when[6:].split();assert deps==task['dependencies'];actual=max(date.fromisoformat(tasks[d]['end_exclusive']) for d in deps)
        else:actual=date.fromisoformat(when)
        assert actual.isoformat()==task['start'];assert ('milestone' in flags)==task['milestone'];mmd[id]=True
    assert len(mmd)==len(tasks)==12
    raw=(BASE/f'roadmap.{lang}.ics').read_bytes();assert all(len(row)<=75 for row in raw.split(b'\r\n'))
    unfolded=raw.decode('utf-8').replace('\r\n ','');events=unfolded.split('BEGIN:VEVENT\r\n')[1:];assert len(events)==12
    for e in events:
        uid=re.search(r'UID:vtuber-core-20261203-'+lang+r'-(.+)@roadmap.local',e).group(1);t=tasks[uid]
        start=re.search(r'DTSTART;VALUE=DATE:(\d+)',e).group(1);end=re.search(r'DTEND;VALUE=DATE:(\d+)',e).group(1)
        assert start==t['start'].replace('-','') and end==(date.fromisoformat(t['start'])+timedelta(days=max(1,t['duration_days']))).strftime('%Y%m%d')
        assert 'STATUS:TENTATIVE' in e
    checks['roadmap']={'tasks':12,'dependency_dates_consistent':True,'mermaid_structure':'checked task grammar and dependency resolution; native parser/render not run','calendar_events':12,'calendar_date_parity':True,'rfc5545_line_folding':True}
    if skill:
        commands=[('structure',[str(skill/'validate.py'),str(BASE/f'runtime-architecture.{lang}.drawio'),'--score']),('semantic',[str(skill/'diagramctl.py'),'test',str(BASE/f'runtime-architecture.{lang}.drawio'),'--rules',str(BASE/'runtime-architecture.policy.json'),'-o',str(BASE/f'runtime-architecture.{lang}.test.json')]),('review',[str(skill/'diagramctl.py'),'review',str(BASE/f'runtime-architecture.{lang}.drawio'),'-o',str(BASE/f'runtime-architecture.{lang}.review.md')])]
        for name,args in commands:
            result=subprocess.run([sys.executable,*args],text=True,capture_output=True,encoding='utf-8',errors='replace',cwd=ROOT)
            checks[name]={'exit_code':result.returncode,'output':result.stdout.strip(),'stderr':result.stderr.strip()}
            if name=='structure':(BASE/f'runtime-architecture.{lang}.validation.txt').write_text(result.stdout,encoding='utf-8')
            assert result.returncode==0,(name,result.stdout,result.stderr)
        checks['semantic_findings']=json.loads((BASE/f'runtime-architecture.{lang}.test.json').read_text(encoding='utf-8'))
    report['languages'][lang]=checks
report['review_interpretation']='Broad review reports intentional asynchronous control/event cycles and graph articulation points. They are prompts, not measured runtime defects.'
(BASE/'drawio-roadmap.validation.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps(report,ensure_ascii=False,indent=2))
