// Skin segmentation comes from the same purple reference poses for every kit.
// Shirt colour and a bare arm crossing the torso cannot change the selection.
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)};
export function pitcherSkinWeight(r,g,b){if(!(r>g&&g>b&&r>0))return 0;const sat=(r-b)/r;return smooth(.10,.18,sat)*(1-smooth(.68,.78,sat))*smooth(.012,.035,r-g)*smooth(.008,.025,g-b)*(1-smooth(1.9,2.25,r/Math.max(g,.01)));}
export function pitcherSkinLevels(image,columns,count){const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0);const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data,levels=[];for(let frame=0;frame<count;frame++){const values=[],ox=frame%columns*384,oy=Math.floor(frame/columns)*384;for(let y=0;y<384;y+=2)for(let x=0;x<384;x+=2){const i=((oy+y)*canvas.width+ox+x)*4,r=pixels[i]/255,g=pixels[i+1]/255,b=pixels[i+2]/255;if(pixels[i+3]>220&&pitcherSkinWeight(r,g,b)>.75)values.push(.2126*r+.7152*g+.0722*b)}values.sort((a,b)=>a-b);levels.push(values[Math.floor(values.length*.6)]||.6)}return levels;}
export const PITCHER_SKIN_SHADER=`uniform sampler2D beSkinReferenceArt;uniform float beSkinLevel;uniform vec4 beSkinMap;
vec4 beTintReferenceSkin(vec4 c,vec2 q){if(c.a<.001||beSkinEnabled<.5)return c;q=q*beSkinMap.xy+beSkinMap.zw;vec4 ref=texture2D(beSkinReferenceArt,(vec2(mod(frame,columns),floor(frame/columns))*384.+q)/atlasSize);if(ref.a<.8)return c;vec3 rgb=ref.rgb/ref.a;if(!(rgb.r>rgb.g&&rgb.g>rgb.b&&rgb.r>0.))return c;float sat=(rgb.r-rgb.b)/rgb.r;
float w=smoothstep(.10,.18,sat)*(1.-smoothstep(.68,.78,sat))*smoothstep(.012,.035,rgb.r-rgb.g)*smoothstep(.008,.025,rgb.g-rgb.b)*(1.-smoothstep(1.9,2.25,rgb.r/max(rgb.g,.01)));
float shade=clamp(dot(rgb,vec3(.2126,.7152,.0722))/max(.1,beSkinLevel),.52,1.18);return vec4(mix(c.rgb/c.a,clamp(beSkinTarget*shade,0.,1.),w)*c.a,c.a);}`;

// Restrict restoration to neutral fill added in the inter-leg void. Opaque
// original cloth, skin, and pixels outside the reference leg gap are untouched.
export const PITCHER_GAP_SHADER=`uniform sampler2D beOriginalAlpha;uniform float beGapRepair,beReferenceHip;
float beReferenceAlpha(vec2 q){return texture2D(beSkinReferenceArt,(vec2(mod(frame,columns),floor(frame/columns))*384.+q)/atlasSize).a;}
vec4 beRepairPantsGap(vec4 c,vec2 q){if(beGapRepair<.5||c.a<.4)return c;vec2 r=q*beSkinMap.xy+beSkinMap.zw;if(r.y<beReferenceHip+16.)return c;vec3 rgb=c.rgb/c.a;if(abs(rgb.r-rgb.g)>.06||abs(rgb.g-rgb.b)>.08)return c;
float original=texture2D(beOriginalAlpha,(vec2(mod(frame,columns),floor(frame/columns))*384.+q)/atlasSize).a;if(original>.2)return c;
float gap=beReferenceAlpha(r);if(gap>.08)return c;
float left=max(max(beReferenceAlpha(r-vec2(8.,0.)),beReferenceAlpha(r-vec2(16.,0.))),max(beReferenceAlpha(r-vec2(32.,0.)),beReferenceAlpha(r-vec2(64.,0.))));
float right=max(max(beReferenceAlpha(r+vec2(8.,0.)),beReferenceAlpha(r+vec2(16.,0.))),max(beReferenceAlpha(r+vec2(32.,0.)),beReferenceAlpha(r+vec2(64.,0.))));return left>.6&&right>.6?vec4(0.):c;}`;
