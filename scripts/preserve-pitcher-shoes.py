"""Keep intact authored shoes when registered trouser fills overlap their edges."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import json,hashlib
from PIL import Image
import cv2,numpy as np
from scipy.ndimage import label
from uniform_matte import finish_edges
root=Path(__file__).resolve().parents[1];base=root/'assets/broadcast/motion';m=json.loads((base/'pitcher-ten/manifest.json').read_text());runtime=json.loads((base/'pitcher-game/manifest.json').read_text())
def work(s):
 path=root/s['path'];out=np.array(Image.open(path).convert('RGBA'));original=np.array(Image.open(root/'server.local-backup/wardrobe-v251-originals'/path.name).convert('RGBA'));corrections={(r['row'],r['frame']):r for r in s['wardrobeRepair']['finalCorrections']};count=0
 for row in range(4):
  for f in range(10):
   changed_cell=False;record=corrections.get((row,f),{})
   if 'completeSameWardrobePoseFrom'in record:continue
   old=original[row*384:(row+1)*384,f*384:(f+1)*384].copy();cell=out[row*384:(row+1)*384,f*384:(f+1)*384];delta=record.get('soleTranslation')
   if delta:old=cv2.warpAffine(old,np.array([[1,0,delta[0]],[0,1,delta[1]]],np.float32),(384,384))
   dark=(old[:,:,3]>160)&(old[:,:,:3].max(2)<155);dark[:290]=False;labs,n=label(dark)
   for k in range(1,n+1):
    yy,xx=np.where(labs==k)
    if len(yy)<25:continue
    bottom=int(yy.max());part=yy>=bottom-20;xx,yy=xx[part],yy[part]
    if xx.max()-xx.min()<8 or yy.max()-yy.min()<4:continue
    x0,x1=max(0,int(xx.min())-12),min(384,int(xx.max())+13);y0,y1=max(0,int(yy.min())-1),min(384,bottom+13)
    new=cell[y0:y1,x0:x1];src=old[y0:y1,x0:x1];extra=(new[:,:,3]>160)&(new[:,:,:3].max(2)<155)&(src[:,:,3]<64)
    if int(extra.sum())<12:continue
    new[:]=src;count+=1;changed_cell=True
   if changed_cell:cell[:]=finish_edges(cell)
 if count:
  Image.fromarray(out).save(path,'WEBP',lossless=True,exact=True,method=4);s['sha256']=hashlib.sha256(path.read_bytes()).hexdigest();s['wardrobeRepair']['authoredShoeEdgesPreserved']=count;(base/'pitcher-ten/specs'/f"{s['id']}.json").write_text(json.dumps(s,indent=2)+'\n')
  rt=runtime['clubs'][s['id']]if isinstance(s['id'],int)else runtime['nations'][s['id']]
  for row in range(4):
   for f in range(10):
    yy,xx=np.where(out[row*384:(row+1)*384,f*384:(f+1)*384,3]>180);rt['bounds'][row][f]=[int(xx.min()),int(yy.min()),int(xx.max()),int(yy.max())]
 print(json.dumps({'id':s['id'],'authoredShoeEdges':count}),flush=True)
with ThreadPoolExecutor(max_workers=2)as pool:list(pool.map(work,m['clubs']+list(m['nations'].values())))
(base/'pitcher-ten/manifest.json').write_text(json.dumps(m,indent=2)+'\n');(base/'pitcher-game/manifest.json').write_text(json.dumps(runtime,separators=(',',':'))+'\n')
