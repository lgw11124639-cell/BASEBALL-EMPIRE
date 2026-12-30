"""Final semantic gap/whole-pose/sole repair and edge audit for reviewed atlases."""
from pathlib import Path
import json,hashlib,shutil
import cv2,numpy as np
from PIL import Image
from scipy.ndimage import binary_fill_holes,binary_erosion,binary_dilation,label
from uniform_matte import finish_edges,restore_trousers
root=Path(__file__).resolve().parents[1];directory=root/'assets/broadcast/motion/pitcher-ten';m=json.loads((directory/'manifest.json').read_text());runtime=json.loads((root/'assets/broadcast/motion/pitcher-game/manifest.json').read_text());backup=root/'server.local-backup/wardrobe-stage2-originals';backup.mkdir(parents=True,exist_ok=True)
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
registrations={}
for k in json.loads((root/'server.local-backup/wardrobe-review-complete/report.json').read_text())['uniforms']:
 for f in k['frames']:
  if 'registration'in f:registrations[(str(k['id']),f['row'],f['frame'])]=np.array(f['registration'],np.float32)
master=np.array(Image.open(directory/'club-5.webp').convert('RGBA'));original_master=np.array(Image.open(root/'server.local-backup/matte-originals/club-5.webp').convert('RGBA'));gaps={}
for row in range(4):
 for f in [1,2]:
  a=original_master[row*384:(row+1)*384,f*384:(f+1)*384,3];holes=binary_fill_holes(a>16)&(a<=16);labs,n=label(holes);candidates=[]
  for k in range(1,n+1):
   yy,xx=np.where(labs==k)
   if len(yy)>=30 and 145<xx.mean()<195 and 220<yy.mean()<310:candidates.append((len(yy),labs==k))
  if candidates:gaps[(row,f)]=max(candidates,key=lambda v:v[0])[1]
print('Semantic knee-gap masks',[(r,f,int(v.sum()))for(r,f),v in gaps.items()],flush=True)
reports=[]
for spec in m['clubs']+list(m['nations'].values()):
 path=root/spec['path'];dest=backup/path.name
 if dest.exists():raise RuntimeError('Original already exists '+str(dest))
 shutil.copy2(path,dest);image=np.array(Image.open(path).convert('RGBA'));old=np.array(Image.open(root/'server.local-backup/matte-originals'/path.name).convert('RGBA'));out=image.copy();records=[];rt=runtime['clubs'][spec['id']]if isinstance(spec['id'],int)else runtime['nations'][spec['id']]
 # One authored follow-through had lost its entire head. Reuse the complete
 # same-wardrobe follow-through, rather than attaching a mismatched head patch.
 if spec['id']==0:
  donor=image[384:768,3072:3456].copy();target=image[768:1152,3072:3456]
  def sole(c):
   q=(c[:,:,3]>160)&(c[:,:,:3].max(2)<155);q[:320]=False;y,x=np.where(q);bottom=y.max();return np.array([np.median(x[y>=bottom-2]),bottom])
  delta=sole(target)-sole(donor);matrix=np.array([[1,0,delta[0]],[0,1,delta[1]]],np.float32);out[768:1152,3072:3456]=cv2.warpAffine(donor,matrix,(384,384));rt['hips'][28]=rt['hips'][18]+float(delta[1]);records.append({'row':2,'frame':8,'completeSameWardrobePoseFrom':[1,8],'translation':delta.tolist()})
 for row in range(4):
  for f in range(10):
   cell=out[row*384:(row+1)*384,f*384:(f+1)*384].copy();info={'row':row,'frame':f}
   if (row,f)in gaps:
    M=registrations.get((str(spec['id']),row,f))
    if M is not None:
     projected=cv2.warpAffine(gaps[(row,f)].astype(np.uint8)*255,M,(384,384),flags=cv2.INTER_LINEAR|cv2.WARP_INVERSE_MAP)>100
     original=old[row*384:(row+1)*384,f*384:(f+1)*384,3];holes=binary_fill_holes(original>16)&(original<=16);labs,n=label(holes);best=None;score=0
     for k in range(1,n+1):
      region=labs==k;overlap=int((region&projected).sum())
      if overlap>score and region.sum()<projected.sum()*2.5:score=overlap;best=region
     gap=best if best is not None and score>projected.sum()*.25 else projected
     # Use the original, semantically identified empty space, never its hidden RGB.
     clear=cv2.GaussianBlur((~gap).astype(np.float32)*255,(3,3),.4);cell[:,:,3]=np.minimum(cell[:,:,3],np.rint(clear).astype(np.uint8));info['gapClearedPixels']=int(gap.sum())
   if f<6:
    dark=(cell[:,:,3]>160)&(cell[:,:,:3].max(2)<155);dark[:320]=False;labs,n=label(dark);candidates=[]
    for k in range(1,n+1):
     yy,xx=np.where(labs==k)
     if len(yy)>=20 and yy.max()>=335:
      bottom=int(yy.max());xs=xx[yy>=bottom-2];candidates.append((bottom,float(np.median(xs)),k))
    if candidates:
     bottom=max(x[0]for x in candidates);near=[x for x in candidates if x[0]>=bottom-3];y,x,k=min(near,key=lambda z:abs(z[1]-spec['anchor'][0]));dx,dy=spec['anchor'][0]-x,spec['anchor'][1]-y
     if abs(dx)>60 or abs(dy)>35:
      cell=cv2.warpAffine(cell,np.array([[1,0,dx],[0,1,dy]],np.float32),(384,384));donor=master[row*384:(row+1)*384,f*384:(f+1)*384];cell,detail=restore_trousers(cell,donor,upper_only=True,include_shoes=True,force=True);info['soleTranslation']=[float(dx),float(dy)];rt['hips'][row*10+f]+=float(dy)
   cell=finish_edges(cell);out[row*384:(row+1)*384,f*384:(f+1)*384]=cell
   if len(info)>2:records.append(info)
 Image.fromarray(out).save(path,'WEBP',lossless=True,exact=True,method=4);assert np.array_equal(np.array(Image.open(path).convert('RGBA')),out);spec['sha256']=sha(path);spec['wardrobeRepair']['semanticKneeGaps']=True;spec['wardrobeRepair']['edgeFinish']=True;spec['wardrobeRepair']['finalCorrections']=records
 # Actual pixel bounds follow any repaired sole; release/landing anchors remain authored.
 rt['bounds']=[[None]*10 for _ in range(4)]
 for row in range(4):
  for f in range(10):
   a=out[row*384:(row+1)*384,f*384:(f+1)*384,3];yy,xx=np.where(a>180);rt['bounds'][row][f]=[int(xx.min()),int(yy.min()),int(xx.max()),int(yy.max())]
 (directory/'specs'/f"{spec['id']}.json").write_text(json.dumps(spec,indent=2)+'\n');reports.append({'id':spec['id'],'corrections':records,'sha256':spec['sha256']});print(json.dumps({'id':spec['id'],'corrections':len(records)}),flush=True)
(directory/'manifest.json').write_text(json.dumps(m,indent=2)+'\n');(root/'assets/broadcast/motion/pitcher-game/manifest.json').write_text(json.dumps(runtime,separators=(',',':'))+'\n');(backup/'report.json').write_text(json.dumps(reports,indent=2)+'\n')
