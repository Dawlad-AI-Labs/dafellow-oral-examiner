#!/usr/bin/env python3
"""Build-note inventory only; never turn repeated narrative mentions into run counts."""
import argparse,json,pathlib
p=argparse.ArgumentParser();p.add_argument('notes');a=p.parse_args();out=[]
for f in sorted(pathlib.Path(a.notes).glob('*.jsonl')):
 xs=[json.loads(l) for l in f.read_text().splitlines() if l.strip()];dates=sorted(x['timestamp'] for x in xs if isinstance(x.get('timestamp'),str))
 out.append(dict(records=len(xs),first_timestamp_utc=dates[0] if dates else None,last_timestamp_utc=dates[-1] if dates else None,run_count=None,monetary_cost=None))
print(json.dumps(out,indent=2))
