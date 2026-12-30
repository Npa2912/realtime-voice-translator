import subprocess
subprocess.run(['node','scripts/restore-sherpa.mjs'],check=True)
from pathlib import Path as P
import json,hashlib
root=P(__file__).parent/'public'
assets=sorted(str(p.relative_to(root)) for p in root.rglob('*') if p.is_file() and 'packs/' not in str(p) and '.openai' not in str(p) and p.name not in ['assets.json','qa.html'])
(root/'assets.json').write_text(json.dumps(assets))
for s in json.load(open(root/'packs.json')).values():
 for fields in s.values():
  for f,n,h in fields:
   b=(root/'packs'/f).read_bytes();assert len(b)==n and hashlib.sha256(b).hexdigest()==h
print('All packs verified.',len(assets),'resources.')
P('worker/home.html').write_bytes((root/'index.html').read_bytes())
