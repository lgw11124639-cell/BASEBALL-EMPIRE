"""Read-only diagnostic: flag enclosed translucent white-clothing holes.
No image, alpha mask, model, motion field or manifest is modified.
"""
import argparse,json
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import binary_fill_holes,label
parser=argparse.ArgumentParser();parser.add_argument('--output',required=True);args=parser.parse_args()
root=Path(__file__).resolve().parents[1];directory=root/'assets/broadcast/motion/pitcher-ten';findings=[];checked=0
for file in sorted(directory.glob('*.webp')):
 if not(file.name.startswith('club-')or file.name.startswith('nation-')):continue
 atlas=np.asarray(Image.open(file).convert('RGBA'))
 if atlas.shape[:2]!=(1536,3840):raise ValueError('Unexpected atlas geometry: '+str(file))
 for row in range(4):
  for frame in range(10):
   cell=atlas[row*384:(row+1)*384,frame*384:(frame+1)*384];alpha=cell[:,:,3];rgb=cell[:,:,:3].astype(np.int16)
   inside=binary_fill_holes(alpha>8);neutral=(rgb.max(2)-rgb.min(2)<35)&(rgb.min(2)>140)&(rgb.max(2)<251)
   suspect=inside&(alpha<160)&neutral;suspect[:200]=False;suspect[352:]=False
   components,count=label(suspect);areas=np.bincount(components.ravel());areas[0]=0
   large=[int(a)for a in areas if a>=16]
   if large:findings.append({'file':str(file.relative_to(root)),'row':row,'frame':frame,'suspectEnclosedPixels':sum(large),'components':large,'needsVisualReview':True})
   checked+=1
report={'readOnly':True,'assetsChanged':0,'framesChecked':checked,'diagnosticOnly':True,'note':'Heuristic flags require visual review; natural limb gaps must remain transparent. Open silhouette losses are outside this diagnostic.','findings':sorted(findings,key=lambda r:-r['suspectEnclosedPixels'])}
Path(args.output).write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({'framesChecked':checked,'flagged':len(findings),'assetsChanged':0,'largest':report['findings'][:6]}))
