"""Pack newly drawn intact poses between original cocking/release frames.
Original atlases and their 72 motion fields remain byte-for-byte unchanged.
Each derived pose receives only a rigid similarity registration and wardrobe color
transfer. No body part is extracted, reattached, stretched or reconstructed.
"""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import json,hashlib,shutil
import cv2,numpy as np
from PIL import Image
from scipy.ndimage import label,find_objects
cv2.setNumThreads(1)
root=Path(__file__).resolve().parents[1];folder=root/'assets/broadcast/motion/pitcher-overhand';folder.mkdir(exist_ok=True)
source=Path('/workspace/generated_images/exec-78f23efc-cd86-40e1-8598-f515a2eb3738.png')
if source.exists():shutil.copyfile(source,folder/'source-whole-poses.png')
board=Image.open(folder/'source-whole-poses.png').convert('RGBA');w,h=board.size
original=json.loads((root/'assets/broadcast/motion/pitcher-game/manifest.json').read_text())
registration=json.loads((Path(__file__).parent/'overhand-pose-registration.json').read_text())
colors=json.loads((Path(__file__).parent/'overhand-wardrobe-colors.json').read_text())
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
def anatomy(cell):
 a=np.array(cell);rgb=a[:,:,:3].astype(float);r,g,b=rgb.transpose(2,0,1);alpha=a[:,:,3]>80
 yy,xx=np.where(alpha);bottom=int(yy.max());top=int(yy.min())
 mask=alpha&(r>g*1.1)&(b>g*1.16)&(g<160)
 lab,n=label(mask);candidates=[]
 for i,box in enumerate(find_objects(lab),1):
  if box is None:continue
  y,x=box;size=int((lab[box]==i).sum());
  if size>=20 and x.stop-x.start>=8:candidates.append((y.start,-size,[x.start,y.start,x.stop,y.stop]))
 rect=min(candidates)[2];cap=np.array([(rect[0]+rect[2])/2,(rect[1]+rect[3])/2])
 dark=alpha&(rgb.max(2)<125);dark[:int(top+(bottom-top)*.80)]=False;lab,n=label(dark);shoes=[]
 for i,box in enumerate(find_objects(lab),1):
  if box is None:continue
  ys,xs=np.where(lab==i)
  if len(xs)<10:continue
  low=ys.max();sole=xs[ys>=low-2];shoes.append([float(np.median(sole)),float(low)])
 foot=np.array(min(shoes,key=lambda p:p[0]));return cap,foot,rect
master=Image.open(root/original['clubs'][5]['source']).convert('RGBA')
masterFrames=[master.crop((i*384,0,(i+1)*384,384))for i in [5,6]]
generated=[board.crop((round(i%4*w/4),round(i//4*h/2),round((i%4+1)*w/4),round((i//4+1)*h/2)))for i in range(8)]
def similarity(src,dst):
 a,b,_=anatomy(src);c,d,_=anatomy(dst);v=complex(*(d-c))/complex(*(b-a));matrix=np.array([[v.real,-v.imag,0],[v.imag,v.real,0]],np.float32);matrix[:,2]=c-matrix[:,:2]@a;return matrix
first,last=similarity(generated[0],masterFrames[0]),similarity(generated[7],masterFrames[1]);new=[]
for i,im in enumerate(generated):
 t=i/7;matrix=first*(1-t)+last*t;a=np.array(im);a[a[:,:,3]<8]=0;a[a[:,:,3]>=250,3]=255
 new.append(cv2.warpAffine(a,matrix,(384,384),flags=cv2.INTER_LANCZOS4))
# Wardrobe transfer is restricted to actual cloth pixels; source alpha is retained.
base=np.array([int('563778'[i:i+2],16)for i in [0,2,4]],np.uint8)
baseLab=cv2.cvtColor(base.reshape(1,1,3),cv2.COLOR_RGB2LAB)[0,0].astype(float)
def recolor(a,palette):
 out=a.copy();rgb=a[:,:,:3].astype(float);r,g,b=rgb.transpose(2,0,1);cap,foot,rect=anatomy(Image.fromarray(a));hip=cap[1]+(foot[1]-cap[1])*.43
 yy,xx=np.mgrid[:384,:384];purple=(a[:,:,3]>0)&(r>g*1.08)&(b>g*1.12)&(g<165)
 capMask=(xx>=rect[0]-3)&(xx<=rect[2]+3)&(yy>=rect[1]-3)&(yy<=rect[3]+3)
 trim=purple&(capMask|(yy>hip));shirt=purple&~trim
 lab=cv2.cvtColor(a[:,:,:3],cv2.COLOR_RGB2LAB).astype(float)
 for mask,hexcolor in [(shirt,palette[0]),(trim,palette[2])]:
  target=np.array([int(hexcolor.lstrip('#')[i:i+2],16)for i in [0,2,4]],np.uint8);targetLab=cv2.cvtColor(target.reshape(1,1,3),cv2.COLOR_RGB2LAB)[0,0].astype(float)
  sourceMedian=np.median(lab[mask],axis=0) if mask.any() else baseLab
  adjusted=lab.copy();adjusted[:,:,0]+=targetLab[0]-sourceMedian[0];adjusted[:,:,1:]=targetLab[1:]+(lab[:,:,1:]-sourceMedian[1:])*.12
  colored=cv2.cvtColor(np.clip(adjusted,0,255).astype(np.uint8),cv2.COLOR_LAB2RGB);out[mask,:3]=colored[mask]
 neutral=(a[:,:,3]>0)&(yy>hip)&(yy<foot[1]-18)&(np.abs(lab[:,:,1]-128)<15)&(np.abs(lab[:,:,2]-128)<20)&(lab[:,:,0]>100)&~purple
 pants=np.array([int(palette[1].lstrip('#')[i:i+2],16)for i in [0,2,4]],np.uint8);pantsLab=cv2.cvtColor(pants.reshape(1,1,3),cv2.COLOR_RGB2LAB)[0,0].astype(float)
 adjusted=lab.copy();adjusted[:,:,1:]+=pantsLab[1:]-np.array([128,132]);colored=cv2.cvtColor(np.clip(adjusted,0,255).astype(np.uint8),cv2.COLOR_LAB2RGB);out[neutral,:3]=colored[neutral]
 return out

def work(item):
 key,spec=item;a=np.array(Image.open(root/spec['source']).convert('RGBA'));frames=[a[:384,5*384:6*384]];reg=registration[str(key)]
 def sampled(box,fallback,bright=False):
  inverse=np.linalg.inv(np.vstack([reg['5'],[0,0,1]]));left,top,right,bottom=box;yy,xx=np.mgrid[top:bottom,left:right];points=np.stack([xx.ravel(),yy.ravel(),np.ones(xx.size)]);mapped=inverse@points;xs=np.clip(np.rint(mapped[0]).astype(int),0,383);ys=np.clip(np.rint(mapped[1]).astype(int),0,383);pixels=frames[0][ys,xs];pixels=pixels[pixels[:,3]>220]
  if bright:pixels=pixels[(pixels[:,:3].min(1)>100)&(np.ptp(pixels[:,:3].astype(float),axis=1)<60)]
  if len(pixels)<8:return fallback
  return '#'+''.join(f'{int(x):02x}'for x in np.median(pixels[:,:3],axis=0))
 palette=colors[str(key)].copy();palette[0]=sampled([208,214,231,240],palette[0]);palette[1]=sampled([212,258,230,275],palette[1],True);palette[2]=sampled([213,170,230,181],palette[2])
 for i in range(1,7):
  t=i/7;matrix=np.vstack([np.array(reg['5'])*(1-t)+np.array(reg['6'])*t,[0,0,1]])
  inverse=np.linalg.inv(matrix)[:2].astype(np.float32);pose=recolor(new[i],palette)
  # A similarity matrix preserves the entire pose and body proportions.
  linear=inverse[:,:2];u,s,v=np.linalg.svd(linear);inverse[:,:2]=u@v*float(s.mean())
  pose=cv2.warpAffine(pose,inverse,(384,384),flags=cv2.INTER_LANCZOS4);frames.append(pose)
 frames.append(a[:384,6*384:7*384]);atlas=np.zeros((768,1536,4),np.uint8)
 for i,pose in enumerate(frames):atlas[i//4*384:(i//4+1)*384,i%4*384:(i%4+1)*384]=pose
 path=folder/(str(key)+'.webp');Image.fromarray(atlas).save(path,'WEBP',lossless=True,method=6)
 fields=np.zeros((192,960,3),np.uint8);fields[:]=[0,8,128];dis=cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM);dis.setVariationalRefinementIterations(8)
 def gray(cell):
  alpha=cell[:,:,3:4].astype(float)/255;return cv2.cvtColor(np.rint(cell[:,:,:3]*alpha+72*(1-alpha)).astype(np.uint8),cv2.COLOR_RGB2GRAY)
 grays=[gray(p)for p in frames]
 for i in range(7):
  for back in range(2):
   src,dst=(i+1,i)if back else(i,i+1);flow=dis.calc(grays[src],grays[dst],None);small=cv2.resize(np.clip(np.nan_to_num(flow),-96,96),(96,96),interpolation=cv2.INTER_AREA);enc=np.clip(np.floor(small*8+2048+.5),0,4095).astype(np.int32);dx,dy=enc[:,:,0],enc[:,:,1];n=i*2+back;fields[n//10*96:(n//10+1)*96,n%10*96:(n%10+1)*96]=np.stack([dy&255,((dx&15)<<4)|(dy>>8),dx>>4],axis=2).astype(np.uint8)
 flowPath=folder/(str(key)+'.png');cv2.imwrite(str(flowPath),fields)
 # Remove only small disconnected islands in the original knee-lift source.
 cell=a[:384,2*384:3*384];lab,n=label(cell[:,:,3]>30);noise=[]
 for i,box in enumerate(find_objects(lab),1):
  if box is None:continue
  y,x=box;size=int((lab[box]==i).sum())
  if size<=24:noise.append([x.start-.5,y.start-.5,x.stop+.5,y.stop+.5])
 result={'source':str(path.relative_to(root)),'sha256':sha(path),'flow':str(flowPath.relative_to(root)),'flowSha256':sha(flowPath),'wholePoses':True,'frames':8,'wardrobeColors':palette,'originalSource':spec['source'],'originalSourceSha256':spec['sourceSha256'],'endpoints':[5,6],'noiseRects':noise[:4],'hips':[spec['hips'][5]+(spec['hips'][6]-spec['hips'][5])*i/7 for i in range(8)]}
 print('Packed whole-body overhand '+str(key),flush=True);return str(key),result
items=[(str(i),s)for i,s in enumerate(original['clubs'])]+list(original['nations'].items())
with ThreadPoolExecutor(max_workers=2)as pool:specs=dict(pool.map(work,items))
(folder/'manifest.json').write_text(json.dumps({'build':'20261101-wholeoverhand01','sourceBoard':'assets/broadcast/motion/pitcher-overhand/source-whole-poses.png','sourceBoardSha256':sha(folder/'source-whole-poses.png'),'nativeAlpha':True,'wholePoses':True,'limbCompositing':False,'uniforms':specs},separators=(',',':'))+'\n')
