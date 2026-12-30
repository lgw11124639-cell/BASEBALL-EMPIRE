from pathlib import Path
import json,hashlib,shutil
import numpy as np
from PIL import Image
root=Path(__file__).resolve().parents[1]
from uniform_matte import finish_edges
files=sorted((root/'assets/broadcast/motion/batter-swing').glob('club-*.webp'))+sorted((root/'assets/broadcast/motion/batter-bunt').glob('club-*.webp'))+sorted((root/'assets/broadcast/nations').glob('*/swing.webp'))+sorted((root/'assets/broadcast/nations').glob('*/bunt.webp'))
backup=root/'server.local-backup/batter-v251-originals';reports=[]
for path in files:
 rel=path.relative_to(root);dest=backup/rel;dest.parent.mkdir(parents=True,exist_ok=True)
 if dest.exists():raise RuntimeError('Original exists: '+str(dest))
 shutil.copy2(path,dest);a=np.array(Image.open(path).convert('RGBA'));out=a.copy()
 for row in range(2):
  for f in range(2):out[row*384:(row+1)*384,f*384:(f+1)*384]=finish_edges(a[row*384:(row+1)*384,f*384:(f+1)*384])
 Image.fromarray(out).save(path,'WEBP',lossless=True,exact=True,method=4);assert np.array_equal(np.array(Image.open(path).convert('RGBA')),out);reports.append({'file':str(rel),'sha256':hashlib.sha256(path.read_bytes()).hexdigest(),'changedPixels':int(np.any(a!=out,axis=2).sum())})
 print(str(rel),flush=True)
for motion in ['swing','bunt']:
 p=root/f'assets/broadcast/motion/batter-{motion}/manifest.json';m=json.loads(p.read_text())
 for club in m['clubs']:
  path=p.parent/club['file'];club['sha256']=hashlib.sha256(path.read_bytes()).hexdigest();club['edgeFinish']='narrow-alpha-feather-neutral-spill-removal'
 p.write_text(json.dumps(m,indent=2)+'\n')
p=root/'assets/broadcast/nations/manifest.json';m=json.loads(p.read_text())
for code,spec in m['countries'].items():
 for motion in ['swing','bunt']:spec[motion+'Sha256']=hashlib.sha256((p.parent/code/(motion+'.webp')).read_bytes()).hexdigest()
p.write_text(json.dumps(m,indent=2)+'\n');(root/'server.local-backup/batter-edge-report.json').write_text(json.dumps(reports,indent=2)+'\n');print('PASS '+str(len(files))+' batter atlases')
