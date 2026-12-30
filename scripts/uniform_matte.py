"""Shared alpha repair and narrow silhouette finishing for existing artwork."""
import cv2,numpy as np
from scipy.ndimage import binary_fill_holes,binary_erosion,binary_dilation,distance_transform_edt,label

def largest(mask):
 labs,n=label(mask);sizes=np.bincount(labs.ravel());sizes[0]=0
 return labs==sizes.argmax() if n else mask

def restore_interior(p):
 p=p.copy();rgb=p[:,:,:3].astype(int);a=p[:,:,3]
 inside=binary_erosion(binary_fill_holes(a>8),iterations=2)
 valid=(rgb.min(2)>70)&(rgb.max(2)-rgb.min(2)<100)
 mask=inside&valid&(a<255);mask[:200]=False;mask[352:]=False;p[:,:,3][mask]=255
 return p,int(mask.sum())
def finish_edges(p):
 out=p.copy();a=out[:,:,3];body=largest(a>32)
 # Discard only isolated tiny dust. Keep separately touching glove/shoe details.
 labels,n=label(a>8);sizes=np.bincount(labels.ravel());distance=distance_transform_edt(~body)
 for k in range(1,n+1):
  region=labels==k
  if sizes[k]<8 and distance[region].min()>2:a[region]=0
 # A narrow feather keeps silhouettes smooth without eroding white trousers.
 smooth=cv2.GaussianBlur(a,(3,3),.45).astype(np.float32)
 feather=(a>0)&(a<255)
 edge=binary_dilation(a>128,iterations=1)&~binary_erosion(a>128,iterations=1)
 use=feather|edge
 cleaned=np.clip((smooth-8)*255/239,0,255)
 a[use]=np.rint(cleaned[use]).astype(np.uint8)
 # Neutral background spill must not survive on a dark uniform's edge.
 opaque=a>245
 if opaque.any():
  dist,idx=distance_transform_edt(~opaque,return_indices=True)
  near=out[:,:,:3][idx[0],idx[1]].astype(np.float32);rgb=out[:,:,:3].astype(np.float32)
  spill=(a>0)&(a<235)&(dist<=3)&((rgb-near).mean(2)>20)
  rgb[spill]=near[spill];out[:,:,:3]=np.rint(rgb).astype(np.uint8)
 return out


def restore_trousers(target,donor,cached=None,upper_only=False,include_shoes=True,force=False):
 rgb=donor[:,:,:3].astype(int)
 pants=(rgb.min(2)>95)&(rgb.max(2)-rgb.min(2)<55)&(donor[:,:,3]>16);pants[:190]=False;pants[352:]=False
 labs,n=label(pants);sizes=np.bincount(labs.ravel());sizes[0]=0
 keep=np.zeros(pants.shape,bool)
 for k in range(1,n+1):
  yy,xx=np.where(labs==k)
  if sizes[k]>=12 and yy.max()>240:keep|=labs==k
 pants=keep
 if pants.sum()<250:return target,{'reconstructed':0,'reason':'donor-pants-unavailable'}
 def bounds(a):
  yy,xx=np.where(a>64);return [xx.min(),yy.min(),xx.max(),yy.max()]
 d,t=bounds(donor[:,:,3]),bounds(target[:,:,3]);sx=(d[2]-d[0])/(t[2]-t[0]);sy=(d[3]-d[1])/(t[3]-t[1]);M=np.array([[sx,0,d[0]-sx*t[0]],[0,sy,d[1]-sy*t[1]]],np.float32)
 # Match unchanged head/arms and shoes; deliberately exclude damaged trousers.
 mask=np.full((384,384),255,np.uint8);mask[200:330]=0
 if upper_only:
  waist=int(np.where(pants)[0].min());mask[:]=0;mask[:waist+2]=255
 try:
  if cached and 'registration' in cached:
   score,M=cached['score'],np.array(cached['registration'],np.float32)
  else:
   score,M=cv2.findTransformECC(target[:,:,3].astype(np.float32)/255,donor[:,:,3].astype(np.float32)/255,M,cv2.MOTION_AFFINE,(cv2.TERM_CRITERIA_EPS|cv2.TERM_CRITERIA_COUNT,90,1e-5),mask,5)
 except cv2.error:return target,{'reconstructed':0,'reason':'registration-failed'}
 if score<(.80 if upper_only else .85) or not .35<np.linalg.det(M[:,:2])<3:
  if not upper_only:return restore_trousers(target,donor,upper_only=True,include_shoes=include_shoes,force=force)
  return target,{'reconstructed':0,'reason':'registration-low-confidence','score':float(score)}
 flags=cv2.INTER_LINEAR|cv2.WARP_INVERSE_MAP
 core=cv2.warpAffine(binary_erosion(pants,iterations=1).astype(np.uint8)*255,M,(384,384),flags=flags)>230
 missing=core&(target[:,:,3]<100);missing_count=int(missing.sum());fraction=missing_count/max(1,int(core.sum()))
 detail={'missingCorePixels':missing_count,'missingCoreFraction':float(fraction),'score':float(score),'reconstructed':0,'registration':M.tolist()}
 shoe_missing=0
 if include_shoes:
  shoes=(donor[:,:,3]>160)&(donor[:,:,:3].max(2)<155);shoes[:320]=False
  shoe_core=cv2.warpAffine(binary_erosion(shoes,iterations=1).astype(np.uint8)*255,M,(384,384),flags=flags)>230
  shoe_missing=int((shoe_core&(target[:,:,3]<100)).sum())
 detail['missingShoePixels']=shoe_missing
 if not force and shoe_missing<12 and (missing_count<25 or fraction<.03):return target,detail
 # Existing same-delivery artwork supplies ONLY missing trousers, behind original
 # jersey, stripes and opaque fabric. No new person, outfit or pose is generated.
 if include_shoes:
  shoes=(donor[:,:,3]>8)&(donor[:,:,:3].max(2)<155);shoes[:320]=False;pants|=shoes
 support=binary_dilation(pants,iterations=2).astype(np.float32)
 layer=donor.copy();luma=np.rint(donor[:,:,:3].astype(float)@np.array([.2126,.7152,.0722])).astype(np.uint8);layer[:,:,:3]=luma[:,:,None];layer[:,:,3]=np.rint(donor[:,:,3]*support).astype(np.uint8)
 layer=cv2.warpAffine(layer,M,(384,384),flags=flags)
 a=target[:,:,3:4].astype(np.float32)/255;b=layer[:,:,3:4].astype(np.float32)/255
 # Trousers alone must never cover a hand, jersey, shoe or another visible part.
 b*=a<.98
 outa=a+b*(1-a);rgb=(target[:,:,:3]*a+layer[:,:,:3]*b*(1-a))/np.maximum(outa,1e-6)
 out=target.copy();use=b[:,:,0]>0
 out[:,:,:3][use]=np.clip(np.rint(rgb[use]),0,255).astype(np.uint8);out[:,:,3][use]=np.clip(np.rint(outa[:,:,0][use]*255),0,255).astype(np.uint8)
 detail['reconstructed']=int(np.count_nonzero(out[:,:,3]>target[:,:,3]));detail['missingCorePixelsAfter']=int((core&(out[:,:,3]<100)).sum());return out,detail

