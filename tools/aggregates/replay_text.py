#!/usr/bin/env python3
"""Aggregate-only lexical check on logged instruction block maps, NOT a geometry replay.
Usage: python3 replay_text.py /path/to/voice-sessions
No text, target, identifier, transcript, private name or file name is printed.
"""
import argparse,collections,datetime,hashlib,json,pathlib,re
p=argparse.ArgumentParser();p.add_argument('logs');a=p.parse_args();groups=collections.defaultdict(lambda:collections.Counter())
norm=lambda s:re.sub(r'[^a-z0-9]+',' ',s.lower()).strip()
for f in sorted(pathlib.Path(a.logs).glob('*.jsonl')):
 xs=[json.loads(l) for l in f.read_text().splitlines() if l.strip()];start=next((x for x in xs if x['kind']=='start'),None)
 if not start:continue
 connects=[x for x in xs if x['kind']=='connect'];maps=[]
 for x in connects:
  ins=x.get('instructions',{});ss='\n'.join(v for v in ins.values() if isinstance(v,str)) if isinstance(ins,dict) else str(ins)
  maps+=re.findall(r'\[(\d+\.\d+)\]\s*"([^"\n]+)"',ss)
 for x in xs:
  if x['kind']!='pen' or x.get('plan',{}).get('action')=='none':continue
  tools=sorted({t for c in connects for t in c.get('tools',[])})
  condition=dict(voice_provider={'live':'GPT-Live','phonic':'Phonic'}.get(start['voice'],'unknown'),mode=start['mode'],director='observed',voice_tools_offered={t:t in tools for t in ['circle','underline','point_at','show_page','board']},tool_regime=hashlib.sha256(json.dumps([c.get('tools',[]) for c in connects],sort_keys=True).encode()).hexdigest()[:12],simulated_input=any(e['kind']=='practice' for e in xs),client='headless' if 'Headless' in start.get('userAgent','') else 'non-headless',action=x['plan']['action'],date_utc=datetime.datetime.fromtimestamp(x['wall']/1000,datetime.timezone.utc).date().isoformat())
  c=groups[json.dumps(condition,sort_keys=True)];c['decisions']+=1;c['decisions_with_map']+=bool(maps)
  for target in x['plan'].get('targets',[]):
   c['targets']+=1
   if not maps:c['targets_without_map']+=1;continue
   if re.fullmatch(r'\d+\.\d+',target.strip()):ok=any(ref==target.strip() for ref,text in maps)
   else:ok=bool(norm(target)) and any(norm(target) in norm(text) for ref,text in maps)
   c['lexical_hits']+=bool(ok);c['lexical_misses']+=not ok
print(json.dumps([dict(condition=json.loads(k),counts=dict(v)) for k,v in sorted(groups.items())],indent=2))
