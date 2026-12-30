"""Repair lost trouser mattes with registered existing matching-pose artwork.
Original atlas backups are mandatory; previews are built before publication.
"""
import argparse,json,hashlib,shutil
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import cv2,numpy as np
from PIL import Image
from scipy.ndimage import binary_fill_holes,binary_erosion,binary_dilation,distance_transform_edt,label
from uniform_matte import largest,restore_interior,finish_edges,restore_trousers
cv2.setNumThreads(1)
root=Path(__file__).resolve().parents[1]
base=root/'assets/broadcast/motion';directory=base/'pitcher-ten'
parser=argparse.ArgumentParser();parser.add_argument('--apply',action='store_true');parser.add_argument('--registration-cache');parser.add_argument('--install-preview');parser.add_argument('--backup-directory');parser.add_argument('--preview',default=str(root/'server.local-backup/wardrobe-preview'));args=parser.parse_args();preview=Path(args.preview);preview.mkdir(parents=True,exist_ok=True)
manifest=json.loads((directory/'manifest.json').read_text());runtime=json.loads((base/'pitcher-game/manifest.json').read_text())
specs=manifest['clubs']+list(manifest['nations'].values());backup=Path(args.backup_directory) if args.backup_directory else root/'server.local-backup/wardrobe-v251-originals';backup.mkdir(parents=True,exist_ok=True)
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
cache={}
if args.registration_cache:
 for item in json.loads(Path(args.registration_cache).read_text())['uniforms']:
  for frame in item['frames']:cache[(str(item['id']),frame['row'],frame['frame'])]=frame
if args.install_preview:
 if not args.apply:raise RuntimeError('Installing reviewed previews requires --apply')
 reviewed=Path(args.install_preview);report=json.loads((reviewed/'report.json').read_text())
 by_id={str(r['id']):r for r in report['uniforms']}
 assert len(by_id)==len(specs)==38
 # Validate the complete batch before touching any live asset.
 for spec in specs:
  path=root/spec['path'];record=by_id[str(spec['id'])];prepared=reviewed/path.name
  assert sha(path)==record['sourceSha256'],'Original changed since review'
  assert sha(prepared)==record['outputSha256'],'Reviewed output changed'
  assert not (backup/path.name).exists(),'Original backup already exists'
 for spec in specs:shutil.copy2(root/spec['path'],backup/Path(spec['path']).name)
 for spec in specs:
  path=root/spec['path'];record=by_id[str(spec['id'])];shutil.copy2(reviewed/path.name,path)
  spec['sha256']=sha(path);spec['wardrobeRepair']={'method':'registered-existing-trousers-and-edge-finish','sourceSha256':record['sourceSha256'],'reconstructedFrames':[{'row':r['row'],'frame':r['frame']}for r in record['frames'] if r['reconstructed']]}
  (directory/'specs'/f"{spec['id']}.json").write_text(json.dumps(spec,indent=2)+'\n')
 (directory/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
 print('Installed 38 reviewed wardrobe atlases; originals backed up')
 raise SystemExit(0)
master=np.array(Image.open(directory/'club-5.webp').convert('RGBA'))
masters=[]
for row in range(4):
 for f in range(10):masters.append(restore_interior(master[row*384:(row+1)*384,f*384:(f+1)*384])[0])
def process(spec):
 path=root/spec['path'];original=backup/path.name
 if args.apply:
  if original.exists():raise RuntimeError('Refusing to overwrite backup '+str(original))
  shutil.copy2(path,original)
 image=np.array(Image.open(path).convert('RGBA'));out=image.copy();records=[]
 for row in range(4):
  for f in range(10):
   cell=image[row*384:(row+1)*384,f*384:(f+1)*384]
   repaired,interior=restore_interior(cell)
   repaired,detail=restore_trousers(repaired,masters[row*10+f],cache.get((str(spec['id']),row,f)))
   finished=finish_edges(repaired)
   out[row*384:(row+1)*384,f*384:(f+1)*384]=finished
   detail.update(row=row,frame=f,interior=interior,changedPixels=int(np.any(finished!=cell,axis=2).sum()));records.append(detail)
 output=preview/path.name;Image.fromarray(out).save(output,'WEBP',lossless=True,exact=True,method=4)
 assert np.array_equal(np.array(Image.open(output).convert('RGBA')),out)
 record={'id':spec['id'],'sourceSha256':sha(path),'outputSha256':sha(output),'frames':records}
 print(json.dumps({'id':spec['id'],'reconstructedFrames':sum(bool(r['reconstructed'])for r in records),'interiorPixels':sum(r['interior']for r in records)}),flush=True)
 if args.apply:
  shutil.copy2(output,path);spec['sha256']=sha(path);spec['wardrobeRepair']={'method':'registered-existing-trousers-and-edge-finish','sourceSha256':record['sourceSha256'],'reconstructedFrames':[{'row':r['row'],'frame':r['frame']}for r in records if r['reconstructed']]};(directory/'specs'/f"{spec['id']}.json").write_text(json.dumps(spec,indent=2)+'\n')
 return record
with ThreadPoolExecutor(max_workers=2)as pool:reports=list(pool.map(process,specs))
if args.apply:(directory/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
(preview/'report.json').write_text(json.dumps({'applied':args.apply,'uniforms':reports},indent=2)+'\n')
