from pathlib import Path as P
import json,hashlib
root=P('public')
files=sorted(p.relative_to(root).as_posix() for p in root.rglob('*') if p.is_file() and p.parent.name!='packs' and p.name!='assets.json')
(root/'assets.json').write_text(json.dumps(files))
P('worker/home.html').write_bytes((root/'index.html').read_bytes())
n=0
for s in json.loads((root/'packs.json').read_text()).values():
 for fields in s.values():
  for f,size,h in fields:
   b=(root/'packs'/f).read_bytes()
   assert len(b)==size and hashlib.sha256(b).hexdigest()==h,f
   n+=1
print('All',n,'model files verified.',len(files),'resources.')
