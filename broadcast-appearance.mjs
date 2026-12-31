// Shared display-only appearance math. No game state, RNG or asset alpha changes.
export const SKIN_TONES=Object.freeze({fair:'#edc6a5',light:'#dcb08a',medium:'#bc865f',tan:'#a16b48',brown:'#805035',deep:'#573522'});
export function skinTarget(tone){const value=SKIN_TONES[tone]||tone;if(typeof value!=='string'||!/^#[0-9a-f]{6}$/i.test(value))return null;return [1,3,5].map(i=>parseInt(value.slice(i,i+2),16)/255);}
export function normalizeAppearance(value={},reference=188){const h=Number(value?.height),height=Number.isFinite(h)&&h>=120&&h<=230?h:reference;return {height,scale:height/reference,skinTone:skinTarget(value?.skinTone)?value.skinTone:'source'};}
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)};
export function skinWeight(r,g,b){if(!(r>g&&g>b&&r>0))return 0;const sat=(r-b)/r;return smooth(.10,.18,sat)*(1-smooth(.52,.66,sat))*smooth(.015,.04,r-g)*smooth(.01,.035,g-b)*(1-smooth(1.55,1.8,r/Math.max(g,.01)));}
export function tintSkinPixels(data,tone,coverage=null){const target=skinTarget(tone);if(!target)return;const reference=[.79,.58,.43];for(let i=0;i<data.length;i+=4){if(!data[i+3])continue;const rgb=[data[i]/255,data[i+1]/255,data[i+2]/255],weight=skinWeight(...rgb);if(!weight||coverage&&!coverage(i/4))continue;for(let c=0;c<3;c++){const tinted=Math.max(0,Math.min(1,rgb[c]*target[c]/reference[c]));data[i+c]=Math.round((rgb[c]+(tinted-rgb[c])*weight)*255);}}}
export const SKIN_SHADER=`uniform vec3 beSkinTarget;uniform float beSkinEnabled;
vec4 beTintSkin(vec4 c){if(c.a<.001||beSkinEnabled<.5)return c;vec3 rgb=c.rgb/c.a;if(!(rgb.r>rgb.g&&rgb.g>rgb.b&&rgb.r>0.))return c;float sat=(rgb.r-rgb.b)/rgb.r;
float w=smoothstep(.10,.18,sat)*(1.-smoothstep(.52,.66,sat))*smoothstep(.015,.04,rgb.r-rgb.g)*smoothstep(.01,.035,rgb.g-rgb.b)*(1.-smoothstep(1.55,1.8,rgb.r/max(rgb.g,.01)));
return vec4(mix(rgb,clamp(rgb*beSkinTarget/vec3(.79,.58,.43),0.,1.),w)*c.a,c.a);}`;
