"""Rebuild registered pitcher motion fields after reviewed wardrobe repairs."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import json,hashlib
import cv2,numpy as np
from PIL import Image
cv2.setNumThreads(1)
root=Path(__file__).resolve().parents[1];base=root/'assets/broadcast/motion';m=json.loads((base/'pitcher-ten/manifest.json').read_text());runtime=json.loads((base/'pitcher-game/manifest.json').read_text())
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
def work(spec):
 out=np.array(Image.open(root/spec['path']).convert('RGBA'));rt=runtime['clubs'][spec['id']]if isinstance(spec['id'],int)else runtime['nations'][spec['id']]
 flowout=np.zeros((768,960,3),np.uint8);flowout[:]=[0,8,128];dis=cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM);dis.setVariationalRefinementIterations(8);yy,xx=np.mgrid[:384,:384]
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
 flow=root/rt['flow'];cv2.imwrite(str(flow),flowout);rt['sourceSha256']=sha(root/spec['path']);rt['flowSha256']=sha(flow);(base/'pitcher-game'/f"{spec['id']}.json").write_text(json.dumps(rt,separators=(',',':'))+'\n');print(json.dumps({'id':spec['id'],'fields':72}),flush=True)
with ThreadPoolExecutor(max_workers=2)as pool:list(pool.map(work,m['clubs']+list(m['nations'].values())))
(base/'pitcher-game/manifest.json').write_text(json.dumps(runtime,separators=(',',':'))+'\n')
