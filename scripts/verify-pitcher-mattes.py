"""Verify repaired assets against local original backups and published hashes."""
from pathlib import Path
import hashlib,json
import numpy as np
from PIL import Image
root=Path(__file__).resolve().parents[1]
base=root/'assets/broadcast/motion'
m=json.loads((base/'pitcher-ten/manifest.json').read_text())
g=json.loads((base/'pitcher-game/manifest.json').read_text())
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
count=0
for spec in m['clubs']+list(m['nations'].values()):
 p=root/spec['path'];a=np.array(Image.open(p).convert('RGBA'))
 assert a.shape==(1536,3840,4)
 assert sha(p)==spec['sha256']
 assert json.loads((base/'pitcher-ten/specs'/f"{spec['id']}.json").read_text())==spec
 rt=g['clubs'][spec['id']] if isinstance(spec['id'],int) else g['nations'][spec['id']]
 assert rt['sourceSha256']==sha(p)
 assert rt['flowSha256']==sha(root/rt['flow'])
 assert Image.open(root/rt['flow']).size==(960,768)
 assert json.loads((base/'pitcher-game'/f"{spec['id']}.json").read_text())==rt
 if spec.get('wardrobeRepair'):
  assert spec['wardrobeRepair']['semanticKneeGaps']
  continue
 original=root/'server.local-backup/matte-originals'/p.name
 if original.exists():
  b=np.array(Image.open(original).convert('RGBA'))
  assert np.array_equal(a[:,:,:3],b[:,:,:3]),'RGB changed'
  assert np.all(a[:,:,3]>=b[:,:,3]),'Alpha decreased'
  changed=a[:,:,3]!=b[:,:,3]
  assert int(changed.sum())==spec['alphaRepair']['changedPixels']
  yy=np.indices(changed.shape)[0]%384
  assert not np.any(changed & ((yy<200)|(yy>=352)))
  count+=int(changed.sum())
print(json.dumps({'uniforms':38,'changedPixelsVerified':count,'hashesAndFlowDimensions':'passed','legacyAlphaOnlyRGB':'verified when applicable','wardrobeRepairs':'source/spec/flow hashes verified; semantic pixel probes are in tests/uniform-matte.browser.cjs'}))
