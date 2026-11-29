#!/usr/bin/env python3
"""Read private logs; emit aggregate metrics only. Never emits payload text or identities.
Usage: python3 sweep.py /path/to/voice-sessions
References in the private ledger can be regenerated with --references (file/line only).
"""
import argparse, collections, datetime, hashlib, json, math, pathlib, statistics
p=argparse.ArgumentParser();p.add_argument('logs');p.add_argument('--references',action='store_true');a=p.parse_args()
rows=[]
def day(w):return datetime.datetime.fromtimestamp(w/1000,datetime.timezone.utc).date().isoformat()
def add(metric,value,denominator,unit,condition,events,notes=''):
 r=dict(metric=metric,value=value,denominator=denominator,unit=unit,condition=condition,helper_model='not recorded in voice logs',dates_utc=sorted({day(x['wall']) for _,_,x in events if 'wall' in x}),origin='private log',real_or_mock='Existing provider-connected prototype runs; headless client and simulated-input presence recorded per condition; not a human study',cost='Historical monetary cost unavailable; this read-only computation USD 0',notes=notes)
 if a.references:r['references']=[f'{f}:{i}' for f,i,x in events]
 rows.append(r)
files=sorted(pathlib.Path(a.logs).glob('*.jsonl')); groups=collections.defaultdict(list); missing=[]
for f in files:
 xs=[(f.name,i,json.loads(l)) for i,l in enumerate(f.read_text().splitlines(),1) if l.strip()]
 start=next((x for _,_,x in xs if x['kind']=='start'),None)
 if not start:missing+=xs;continue
 connects=[x for _,_,x in xs if x['kind']=='connect']
 tools=sorted(set(t for x in connects for t in x.get('tools',[])))
 # Full tool list fingerprint splits tool regimes without printing arbitrary input strings.
 toolhash=hashlib.sha256(json.dumps([x.get('tools',[]) for x in connects],sort_keys=True).encode()).hexdigest()[:12]
 haspen=any(x['kind'] in ('pen','pen_failed') for _,_,x in xs)
 cond=dict(voice_provider={'live':'GPT-Live','phonic':'Phonic'}.get(start['voice'],'unknown'),mode=start['mode'],director='observed decisions/attempts' if haspen else 'no logged attempt; enabled state unknown',voice_tools='offered: '+','.join(t for t in ['circle','underline','highlight','point_at','show_page','board','write_note','add_note'] if t in tools),tool_regime=toolhash,client='headless' if 'Headless' in start.get('userAgent','') else 'non-headless',simulated_input=any(x['kind']=='practice' for _,_,x in xs),practice_packet=any(x.get('practice') is True for _,_,x in xs),session_start_utc=day(start['wall']))
 groups[json.dumps(cond,sort_keys=True)].append(xs)
for key,sessions in sorted(groups.items()):
 cond=json.loads(key); events=[e for s in sessions for e in s]; by=collections.defaultdict(list)
 for e in events:by[e[2]['kind']].append(e)
 add('sessions_with_start',len(sessions),len(sessions),'sessions',cond,by['start'],'Within this exact stratum; sum disjoint strata only for corpus accounting, never for a performance rate.')
 for metric,kind in [('connect_attempts','connect'),('connected_events','connected'),('connect_failures','connect_failed'),('director_failures','pen_failed'),('voice_error_events','phonic_error'),('note_decisions','notes')]:
  add(metric,len(by[kind]),len(sessions),'events/session cohort',cond,by[kind] or by['start'])
 speech=[e for e in by['ledger'] if e[2]['entry'].get('kind')=='said']
 add('examiner_utterances',len(speech),len(sessions),'ledger said entries',cond,speech or by['start'])
 voiced=[s for s in sessions if any(x['kind']=='ledger' and x['entry'].get('kind')=='said' for _,_,x in s)]
 add('sessions_with_examiner_speech',len(voiced),len(sessions),'sessions',cond,[e for s in voiced for e in s if e[2]['kind']=='start'] or by['start'])
 marks=[e for e in by['ledger'] if e[2]['entry'].get('kind')=='mark']
 add('ledger_mark_entries',len(marks),len(sessions),'entries',cond,marks or by['start'],'Entries do not establish actor attribution, rendering, visibility or correctness.')
 # Tool events originate from adapter callbacks, unlike director runTool calls; do not mix ledger marks with calls.
 for name in ['circle','underline','highlight','point_at','show_page','board','write_note','clear_my_ink','clear_my_marks','back_to_slides','back_to_page']:
  es=[e for e in by['tool'] if e[2].get('data',{}).get('name')==name]
  add('voice_tool_'+name,len(es),len(sessions),'tool callbacks',cond,es or by['start'])
 # Split director results by action AND current step-out state AND input speaker.
 pen=collections.defaultdict(list);step=False
 for s in sessions:
  step=False
  for e in s:
   x=e[2]
   if x['kind']=='step_out':step=x.get('on',False)
   if x['kind']=='pen':pen[(x.get('heard','unknown'),x.get('plan',{}).get('action','unknown'),step)].append(e)
 for (speaker,action,step),es in sorted(pen.items()):
  pc={**cond,'director_action':action,'director_input':speaker,'stepped_out_at_result':step}
  add('director_decisions',len(es),len(by['pen']),'decisions',pc,es,'Decision logged after act; action is planned action, not proof a mark rendered. Denominator includes all actions within this exact session stratum.')
  ms=[e[2]['ms'] for e in es if isinstance(e[2].get('ms'),(int,float))]
  if ms:
   for stat,val in [('min',min(ms)),('median',statistics.median(ms)),('p90_nearest_rank',sorted(ms)[math.ceil(.9*len(ms))-1]),('max',max(ms))]:
    add('director_helper_ms_'+stat,val,len(ms),'ms',pc,es,'Wall duration of helper request/context/normalization before act (tag semantics); excludes audio scheduling and mark rendering. Historical helper model not logged.')
 for kind in ['connected','notes']:
  es=[e for e in by[kind] if isinstance(e[2].get('ms'),(int,float))]
  if es:add(kind+'_ms_median',statistics.median(e[2]['ms'] for e in es),len(es),'ms',cond,es)
 # End duration only on files with end records; not an inferred speech duration.
 es=[e for e in by['end'] if isinstance(e[2].get('durationMs'),(int,float))]
 if es:add('recorded_end_duration_ms_sum',sum(e[2]['durationMs'] for e in es),len(es),'ms',cond,es,'End duration is not minutes of examiner audio and incomplete calls are excluded.')
# Orphan files are not attributed to a voice or mode.
add('files_without_start',len({f for f,i,x in missing}),len(files),'files',dict(voice_provider='unknown',mode='unknown',director='unknown',voice_tools='unknown'),missing,'Excluded from all session strata; never infer provider or mode from payloads.')
add('voice_log_files',len(files),len(files),'files',dict(voice_provider='mixed, inventory only',mode='mixed, inventory only',director='mixed, inventory only',voice_tools='mixed, inventory only'),[(f.name,1,json.loads(f.read_text().splitlines()[0])) for f in files],'Inventory only; no mixed-condition result is authorized.')
print(json.dumps(rows,indent=2))
