"""Restore enclosed white-cloth opacity only; preserve pose/RGB/outer feather.
Requires the user's chosen source-preserving alpha repair workflow.
"""
import argparse,json,hashlib,shutil
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image
from scipy.ndimage import binary_fill_holes,binary_erosion
parser=argparse.ArgumentParser();parser.add_argument('--apply',action='store_true');args=parser.parse_args()
root=Path(__file__).resolve().parents[1];directory=root/'assets/broadcast/motion/pitcher-ten';game=root/'assets/broadcast/motion/pitcher-game';backup=root/'server.local-backup/matte-originals';sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
manifest=json.loads((directory/'manifest.json').read_text());runtime=json.loads((game/'manifest.json').read_text());specs=manifest['clubs']+list(manifest['nations'].values());reports=[]
def repair(spec):
 path=root/spec['path'];original=np.asarray(Image.open(path).convert('RGBA'));out=original.copy();frames=[]
 for row in range(4):
  for frame in range(10):
   cell=out[row*384:(row+1)*384,frame*384:(frame+1)*384];alpha=cell[:,:,3];rgb=cell[:,:,:3].astype(np.int16)
   inside=binary_erosion(binary_fill_holes(alpha>8),iterations=2);cloth=(rgb.max(2)-rgb.min(2)<35)&(rgb.min(2)>140)&(rgb.max(2)<251)
   mask=inside&cloth&(alpha<255);mask[:200]=False;mask[352:]=False
   if mask.any():alpha[mask]=255;frames.append({'row':row,'frame':frame,'pixels':int(mask.sum())})
 assert np.array_equal(original[:,:,:3],out[:,:,:3])
 assert np.all(out[:,:,3]>=original[:,:,3])
 report={'id':spec['id'],'frames':frames,'pixels':sum(f['pixels']for f in frames),'sourceSha256':sha(path)}
 if not args.apply or not frames:return report
 backup.mkdir(parents=True,exist_ok=True);target=backup/path.name
 if target.exists():raise RuntimeError('Refusing to overwrite original backup '+str(target))
 shutil.copy2(path,target);Image.fromarray(out).save(path,'WEBP',lossless=True,exact=True,method=6)
 check=np.asarray(Image.open(path).convert('RGBA'));assert np.array_equal(check,out),'Lossless RGBA encoding changed pixels'
 digest=sha(path);spec['sha256']=digest;spec['alphaRepair']={'method':'enclosed-neutral-cloth-opacity','changedPixels':report['pixels'],'originalSha256':report['sourceSha256'],'rgbUnchanged':True,'outerAlphaUnchanged':True}
 (directory/'specs'/f"{spec['id']}.json").write_text(json.dumps(spec,indent=2)+'\n')
 rt=runtime['clubs'][spec['id']]if isinstance(spec['id'],int)else runtime['nations'][spec['id']];rt['sourceSha256']=digest
 # Rebuild flow against the corrected alpha, retaining every geometric registration.
 import cv2
 cv2.setNumThreads(1);flowout=np.zeros((768,960,3),np.uint8);flowout[:]=[0,8,128];dis=cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM);dis.setVariationalRefinementIterations(8)
 yy,xx=np.mgrid[:384,:384]
 def guide(cell):
  rgb=cell[:,:,:3].astype(np.float32);a=cell[:,:,3:4].astype(np.float32)/255
  return cv2.cvtColor(np.rint(rgb*a+72*(1-a)).astype(np.uint8),cv2.COLOR_RGB2GRAY)
 for row in range(4):
  cells=[out[row*384:(row+1)*384,f*384:(f+1)*384]for f in range(10)];gray=[guide(c)for c in cells]
  for f in range(9):
   for backward in [0,1]:
    a,b=(f+1,f)if backward else(f,f+1);field=dis.calc(gray[a],gray[b],None)
    anchor=spec['anchor']if f+backward<6 else spec['landing'][row];distance=np.hypot(xx-anchor[0],yy-anchor[1]);factor=np.where(distance<12,np.maximum(0,(distance-5)/7),1)
    if f<5 or f>=6:field*=factor[:,:,None]
    field=np.nan_to_num(field,nan=0,posinf=0,neginf=0);field=np.clip(field,-96,96);small=cv2.resize(field,(96,96),interpolation=cv2.INTER_AREA);encoded=np.clip(np.floor(small*8+2048+.5),0,4095).astype(np.int32);dx,dy=encoded[:,:,0],encoded[:,:,1]
    n=(row*9+f)*2+backward;x=n%10*96;y=n//10*96;flowout[y:y+96,x:x+96]=np.stack([dy&255,((dx&15)<<4)|(dy>>8),dx>>4],axis=2).astype(np.uint8)
 flow=root/rt['flow'];cv2.imwrite(str(flow),flowout);rt['flowSha256']=sha(flow);(game/f"{spec['id']}.json").write_text(json.dumps(rt,separators=(',',':'))+'\n');report['outputSha256']=digest
 print(json.dumps({'id':spec['id'],'restoredPixels':report['pixels'],'frames':len(frames)}),flush=True);return report
with ThreadPoolExecutor(max_workers=2 if args.apply else 1)as pool:reports=list(pool.map(repair,specs))
if args.apply:
 (directory/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n');(game/'manifest.json').write_text(json.dumps(runtime,separators=(',',':'))+'\n')
report={'applied':args.apply,'method':'enclosed white-cloth opacity, original RGB and outer silhouettes preserved','uniforms':reports};(root/'server.local-backup').mkdir(exist_ok=True);(root/'server.local-backup/matte-repair-report.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({'uniforms':len(reports),'changedPixels':sum(r['pixels']for r in reports),'applied':args.apply}))
