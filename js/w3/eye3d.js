// The eye: the first thing anybody sees. One quad, one WebGL2 context of its own, no three.js, so it is on
// screen long before the world has loaded. Everything slow (some eight thousand iris fibres laid over each other
// as real ribbons, veins, lashes, skin, the desert the cornea mirrors) is drawn once into textures at start.
// Runs on a canvas or inside a worker on an OffscreenCanvas (js/w3/entrance.js decides).
//   new Eye(canvas) -> .draw(state)      any frame, exactly
//   new Show(eye, opts) -> .step(dt, now)   the film: lids, gaze, lamp, dive
const cl = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const rm = (v, a, b) => cl((v - a) / (b - a || 1e-9));
const sm = (t) => t * t * (3 - 2 * t);
const mx = (a, b, t) => a + (b - a) * t;

/* ---------------------------------------------------------------- shaders */
const H = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
#define PI 3.14159265
#define T6 6.2831853
float hs(uint n){ n=(n^61u)^(n>>16u); n*=9u; n^=n>>4u; n*=0x27d4eb2du; n^=n>>15u; return float(n>>8u)/16777216.; }
float hh2(vec2 p){ ivec2 i=ivec2(p); return hs(uint(i.x)*73856093u^uint(i.y)*19349663u); }
float n2(vec2 p){ vec2 i=floor(p),f=p-i; i+=4096.; f=f*f*(3.-2.*f); return mix(mix(hh2(i),hh2(i+vec2(1,0)),f.x),mix(hh2(i+vec2(0,1)),hh2(i+1.),f.x),f.y); }
float nw(vec2 p,float w){ vec2 i=floor(p),f=p-i; f=f*f*(3.-2.*f); float a=mod(i.x,w),b=mod(i.x+1.,w); i.y+=64.; return mix(mix(hh2(vec2(a,i.y)),hh2(vec2(b,i.y)),f.x),mix(hh2(vec2(a,i.y+1.)),hh2(vec2(b,i.y+1.)),f.x),f.y); }
float fb(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*n2(p); p=mat2(1.6,1.2,-1.2,1.6)*p+7.3; a*=.5; } return s; }
float fw(vec2 p,float w){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*nw(p,w); p*=2.; w*=2.; p.y+=9.; a*=.5; } return s; }
`;
const VQ = H + 'out vec2 v; void main(){ v=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(v*2.-1.,0.,1.); }';

// Iris fibres. u runs once around the iris, v from the pupil's edge (0) to the limbus (1). Every fibre is a ribbon
// with a round back; the depth buffer weaves them, so crossings, gaps and shadows are real ones.
const NC = 30;
const V_FIB = H + `
uniform int L; uniform int uSeg; uniform float uOff; uniform vec4 uC[${NC}];
out float x; out vec4 q; out vec3 c; out vec2 tn;
float zig(float u){ return .30+.055*(nw(vec2(u*11.,3.),11.)-.5)*2.+.035*(nw(vec2(u*37.,5.),37.)-.5)*2.; }
void main(){
  uint id=uint(gl_InstanceID)+uint(L)*9973u; float a=hs(id*7u+1u),b=hs(id*7u+2u),d=hs(id*7u+3u),e=hs(id*7u+4u),g=hs(id*7u+5u),h=hs(id*7u+6u);
  float s=float(gl_VertexID/2)/float(uSeg), sd=float(gl_VertexID&1)*2.-1.; x=sd;
  float v0,v1,w,dr=0.,z0,wob=1.,arc=0.; float zz=zig(a);
  if(L==0){ v0=b*.7-.1; v1=v0+.4+.5*d; w=.0006+.0009*e; dr=(g-.5)*.05; z0=.05+.22*h; }
  else if(L==1){ v0=zz-.05+b*b*.5; v1=min(1.06,v0+.3+.6*d); w=.00055+.0009*e*e; dr=(g-.5)*.03; z0=.3+.25*h; }
  else if(L==2){ v0=zz-.02+.06*b; v1=mix(.62,1.08,sqrt(d)); w=.0005+.0014*e*e*e*e; dr=(g-.5)*.022; z0=.58+.3*h; }
  else if(L==3){ v0=-.03; v1=zz+.05*(b-.3); w=.0006+.0008*e; dr=(g-.5)*.012; z0=.34+.26*h; wob=.55; }
  else if(L==4){ v0=zz+.02; v1=zz+.05*(b-.5); w=.0005+.0011*e*e; dr=(d<.5?-1.:1.)*(.012+.03*g); z0=.72+.2*h; arc=.03+.09*b*h; }
  else { v0=.34+.5*b; v1=v0+.1+.22*d; w=.00045+.0006*e; dr=(g-.5)*.12; z0=.66+.22*h; }
  float vv=mix(v0,v1,s);
  float ph=T6*hs(id*7u+8u), bow=arc*sin(s*PI);
  vv+=bow;
  float u=a+dr*(s-.3)+wob*(.0013*sin(s*5.+ph)+.0005*sin(s*13.+ph*3.));
  // neighbours undulate together, more so further out
  u+=wob*(nw(vec2(a*42.,vv*3.),42.)-.5)*.013*smoothstep(.1,.8,vv)+wob*(nw(vec2(a*110.,vv*5.),110.)-.5)*.0036;
  // crypts push the upper fibres aside: a lozenge opens and the deep layer shows
  float keep=1.;
  if(L>=1&&L!=3) for(int i=0;i<${NC};i++){ vec4 k=uC[i]; float du=u-k.x; du-=floor(du+.5); float dv=(vv-k.y)/k.w; float m=max(0.,1.-dv*dv); m*=sqrt(m); float hw=k.z*m; float ad=abs(du); if(ad<k.z*5.){ float push=hw*exp(-ad/(k.z*1.1)); u+=(du<0.?-1.:1.)*push*(L==1?.72:1.); } }
  float tp=smoothstep(0.,.10,s)*smoothstep(1.,L==2?.72:.86,s); if(L==4) tp=.35+.65*sin(s*PI);
  float ww=w*(.35+.65*tp)*(.82+.36*n2(vec2(s*9.,float(id%977u))))*mix(.75,1.15,vv);
  q=vec4(vv,s,z0,h); tn=vec2(e,g);
  float z=z0+.05*sin(s*7.+ph)-.16*(1.-tp);
  // colour of the fibre itself: gold where it is young and high, brown where pigment has settled on it
  float pg=fw(vec2(u*9.,vv*2.6+2.),9.), pg2=nw(vec2(a*64.,vv*5.),64.);
  vec3 gold=vec3(.80,.40,.105), amb=vec3(.33,.112,.022), org=vec3(.52,.145,.016), brn=vec3(.100,.036,.012), drk=vec3(.022,.0085,.004);
  float br=smoothstep(.16,.50,pg+(vv-.42)*.62+.18*(pg2-.5));
  float gs=smoothstep(.80,.97,hs(id*7u+11u)); c=mix(mix(amb,gold,(.22*d*d+.7*gs)*tp),brn,br*(.94-.62*gs*(1.-.6*vv))); c=mix(c,org,.62*exp(-pow(abs((vv-zz)/.13),2.))*(.4+.6*g)); c=mix(c,drk,smoothstep(.62,1.0,vv)*.86);
  c*=(L==0?.34:L==1?.52:L==3?.85:1.)*(.62+.76*h);
  if(L==0) c=mix(c,vec3(.10,.034,.008)*(.5+h),.6);
  q.z=z; u+=uOff;
  gl_Position=vec4((u+sd*ww)*2.-1.,vv*(1./1.04)*2.-1.,0.,1.);
}`;
const F_FIB = H + `in float x; in vec4 q; in vec3 c; in vec2 tn; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
void main(){ float r=sqrt(max(0.,1.-x*x)); float z=q.z+r*.075; gl_FragDepth=1.-clamp(z*.8+.05,0.,1.);
  // twisted collagen: faint strands along the fibre
  float st=n2(vec2(x*3.+tn.x*40.,q.y*7.+tn.y*30.)); vec3 k=c*(.76+.42*st)*(.70+.30*r);
  o0=vec4(sqrt(clamp(k,0.,1.)),clamp(z,0.,1.)); o1=vec4(x*.5*.9+.5,.5+(st-.5)*.25,r,1.); }`;
// floor of the iris, below every fibre
const F_BASE = H + `in vec2 v; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; void main(){ float n=fw(vec2(v.x*24.,v.y*4.),24.),m=fw(vec2(v.x*160.,v.y*7.),160.); vec3 c=mix(vec3(.018,.006,.002),vec3(.085,.028,.007),n*m*2.6); o0=vec4(sqrt(c),.02+.10*m); o1=vec4(.5+(m-.5)*.3,.5+(n-.5)*.3,.3,1.); }`;
// weave: occlusion from the blurred height, pigment, furrows; colour+height and normal+occlusion+gloss
const F_WEAVE = H + `in vec2 v; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; uniform sampler2D a,b; uniform vec2 P;
void main(){ vec2 p=vec2(v.x,v.y); vec4 s=vec4(0),m=vec4(0); for(int j=0;j<2;j++) for(int i=0;i<2;i++){ vec2 k=p+(vec2(i,j)-.5)*P*.5; vec4 t=textureLod(a,k,0.); t.rgb*=t.rgb; s+=t; m+=textureLod(b,k,0.); } s*=.25; m*=.25; float r=p.y*1.04;
  float h=s.a, h3=textureLod(a,p,3.2).a,h5=textureLod(a,p,5.).a,h6=textureLod(a,p,6.4).a;
  float ao=clamp(1.-1.5*max(0.,h3-h)-1.5*max(0.,h5-h)-1.3*max(0.,h6-h),.0,1.); ao*=ao*(.55+.45*ao);
  // contraction furrows: long soft arcs around the outer half
  float fu=0.; for(int i=0;i<4;i++){ float fi=float(i); float at=.52+.115*fi+.05*(nw(vec2(p.x*7.,fi*3.),7.)-.5)+.012*(nw(vec2(p.x*31.,fi),31.)-.5); float on=smoothstep(.35,.6,nw(vec2(p.x*9.,fi*5.+20.),9.)); float d=(r-at)/.016; fu+=on*d*exp(-d*d)*1.5; ao*=1.-.34*on*exp(-d*d*1.4); }
  float e=.01; float lh=h6-textureLod(a,p+vec2(0.,e*3.),6.4).a, lu=textureLod(a,p-vec2(.008,0.),5.).a-textureLod(a,p+vec2(.008,0.),5.).a;
  vec2 n=(m.xy-.5)*2.; n+=vec2(lu*2.2,lh*2.6+fu*.55);
  vec3 c=s.rgb; float sp=smoothstep(.71,.80,fw(vec2(p.x*30.,r*5.+40.),30.)); c=mix(c,vec3(.045,.016,.006),sp*.75); // freckles of pigment
  float mist=fw(vec2(p.x*13.,r*3.+11.),13.); c*=.72+.6*mist; c=mix(c,vec3(dot(c,vec3(.33)))*vec3(1.05,.92,.70),.14*smoothstep(.45,.75,r));
  o0=vec4(sqrt(clamp(c*1.12,0.,1.)),h); o1=vec4(clamp(n*.5+.5,0.,1.),ao,m.z); }`;

// strokes on a flat sheet: veins (R: big, G: small), lashes (R upper, G lower, B the few right at the lens)
const V_VEIN = H + `uniform int uSeg; out float x; out vec2 k; void main(){ uint id=uint(gl_InstanceID)*13u+77u; float a=hs(id),b=hs(id+1u),d=hs(id+2u),e=hs(id+3u); float s=float(gl_VertexID/2)/float(uSeg), sd=float(gl_VertexID&1)*2.-1.; x=sd; bool big=gl_InstanceID<26;
  float side=a<.5?-1.:1.; float r0=big?1.02:.98-.5*b, r1=.42+.2*d; float th=(e-.5)*1.7; vec2 p,q0; for(int i=0;i<2;i++){ float t=s+float(i)*.02; float r=mix(r0,big?r1:max(.45,r0-.28-.2*d),t); float w=th+(n2(vec2(t*4.,a*90.))-.5)*.55*t+(n2(vec2(t*13.,a*70.+9.))-.5)*.16+(n2(vec2(t*34.,a*50.+3.))-.5)*.05; vec2 g=vec2(side*cos(w),sin(w))*r; if(i==0) p=g; else q0=g; }
  vec2 tg=normalize(q0-p+1e-5), nn=vec2(-tg.y,tg.x); float w=(big?.0052:.0024)*(1.-.75*s)*(.6+.7*n2(vec2(s*11.,b*40.))); k=vec2(big?1.:0.,(1.-s*.7)*(.45+.55*d)); gl_Position=vec4(p+nn*sd*w,0.,1.); }`;
const F_VEIN = H + `in float x; in vec2 k; out vec4 o; void main(){ float a=(1.-x*x)*k.y; o=vec4(a*k.x,a*(1.-k.x),0.,a); }`;
const V_LASH = H + `uniform int uSeg; uniform int L; uniform float uW; out float x; out vec2 k; void main(){ uint id=uint(gl_InstanceID)*17u+uint(L)*701u+5u; float a=hs(id),b=hs(id+1u),d=hs(id+2u),e=hs(id+3u),f=hs(id+4u); float s=float(gl_VertexID/2)/float(uSeg), sd=float(gl_VertexID&1)*2.-1.; x=sd; float N=L==0?74.:L==1?46.:5.; float n0=float(gl_InstanceID)/N;
  float X=(n0*2.-1.)*1.02+(a-.5)*.03; vec2 p0,p1,p2; float w;
  if(L==0){ float cl=(floor(n0*15.)+.5)/15.*2.-1.; float ln=.55+.95*b; p0=vec2(X,-.985+.03*d); p1=p0+vec2(X*.01+(a-.5)*.03,ln*.44); p2=vec2(mix(X,cl,.75)+X*.27+(e-.5)*.13,-.985+ln*(.86+.14*d)); w=.0058+.0062*f*f; }
  else if(L==1){ float ln=.40+.45*b; p0=vec2(X,-.985); p1=p0+vec2((a-.5)*.03,ln*.62); p2=p0+vec2(X*.24+(e-.5)*.22,ln*.9); w=.0058+.0024*f; }
  else { float i=float(gl_InstanceID); X=(i-2.)*.30+.12*(a-.5); p0=vec2(X,1.04); p1=vec2(X*1.12,.35-.2*b); p2=vec2(X*1.5+(X>0.?.34:-.34)*(.6+b),.02-.40*d); w=.014+.006*f; }
  vec2 p=mix(mix(p0,p1,s),mix(p1,p2,s),s), tg=normalize(mix(p1-p0,p2-p1,s)); tg=tg==tg?tg:vec2(0,1); vec2 nn=vec2(-tg.y,tg.x); k=vec2(float(L),smoothstep(1.02,.55,s)); gl_Position=vec4(p+nn*sd*(w*uW*(1.-.95*pow(abs(s),1.25))+.0004)*vec2(.5,1.),0.,1.); }`;
const F_LASH = H + `in float x; in vec2 k; out vec4 o; void main(){ float a=min(1.,2.4*(1.-x*x))*mix(1.,k.y,.6); o=vec4(k.x<.5?a:0.,k.x>.5&&k.x<1.5?a:0.,k.x>1.5?a:0.,a); }`;
// skin of the lid: fine crossing creases and pores. RG slope, B height, A mottle
const F_SKIN = H + `in vec2 v; out vec4 o; float wc(vec2 p){ vec2 i=floor(p),f=p-i; float a=9.,b=9.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y); vec2 c=mod(i+g+16.*vec2(2,6),vec2(16.,48.)); vec2 r=g+vec2(hh2(c),hh2(c+91.))-f; float d=dot(r,r); if(d<a){ b=a; a=d; } else if(d<b) b=d; } return sqrt(b)-sqrt(a); }
float ht(vec2 p){ float c=smoothstep(0.,.34,wc(vec2(p.x*16.+nw(p*8.,8.)*.8,p.y*48.+nw(vec2(p.x*5.,p.y*5.+3.),5.)*5.))); float d=fw(vec2(p.x*24.,p.y*24.),24.); return c*.75+d*.55; }
void main(){ float e=1./512.; float h=ht(v); o=vec4((h-ht(v+vec2(e,0)))*1.4+.5,(h-ht(v+vec2(0,e)))*1.4+.5,h*.7,fw(v*6.+3.,6.)); }`;
// what stands in front of the eye: the desert under the moon, seen as a whole half-sphere (stereographic)
const F_ENV = H + `in vec2 v; out vec4 o; float rid(float a,float s,float k){ return (n2(vec2(a*1.7*s+k,k))-.5)*.30+(n2(vec2(a*4.3*s,k+4.))-.5)*.07; }
void main(){ vec2 p=(v*2.-1.)*1.25; float r2=dot(p,p); vec3 d=vec3(2.*p,1.-r2)/(1.+r2); float el=asin(clamp(d.y,-1.,1.)), az=atan(d.x,d.z);
  vec3 sky=mix(vec3(.30,.40,.62),vec3(.035,.055,.12),smoothstep(-.02,.75,el)); sky+=vec3(.5,.62,.9)*.55*exp(-max(0.,el)*7.)*(.6+.4*cos(az+.6)); sky*=.75+.5*fb(vec2(az*1.4+el*2.,el*4.)); float mw=exp(-pow(abs((el-.55+az*.5)/.20),2.)); sky+=vec3(.16,.17,.23)*mw*(.4+fb(p*7.));
  sky+=vec3(.9)*step(.9965,hh2(floor(v*620.)))*hh2(floor(v*620.)+7.)*smoothstep(.02,.3,el);
  vec3 c=sky; float aa=.006;
  for(int i=0;i<3;i++){ float f=float(i); float hgt=.075-.075*f*f*.5+(i==1?.035:0.)+rid(az,1.+f*.35,f*9.+2.)*(.55+.4*f); float below=(hgt-el); float sa=az+max(0.,below)*(1.5-.4*f)+.05*n2(vec2(below*14.,f)); float slope=(rid(sa+.03,1.+f*.35,f*9.+2.)-rid(sa-.03,1.+f*.35,f*9.+2.))/.06; float lit=smoothstep(-.02,.16,slope); vec3 g=mix(vec3(.012,.016,.030),vec3(.17,.19,.25),lit*exp(-max(0.,below)*(3.5-f))); g+=vec3(.16,.21,.34)*(1.-.35*f)*exp(-max(0.,below)*26.)*.8; g*=.8+.35*sin(below*150.+n2(vec2(az*20.,below*30.))*5.)*exp(-below*5.)*smoothstep(0.,.1,below)*lit+.0; c=mix(c,mix(g,sky*.35,.25*(2.-f)*.5),smoothstep(-aa,aa,below)); }
  c*=smoothstep(1.62,.9,length(p)); c=mix(c,c*c*1.7,.45); o=vec4(sqrt(clamp(c,0.,1.)),smoothstep(-.02,.03,el)); }`;

const F_MAIN = H + `in vec2 v; out vec4 o;
uniform vec2 R; uniform float gate,skin,dive,sw,asp,hh,D,t,pup,yU,yL,seam,line,linp,expo,black,inn,refl,shut,wide,rot; uniform mat3 G; uniform vec4 lamp,rp[4]; uniform vec3 feel; uniform vec3 K; uniform vec4 ds; uniform sampler2D tA,tB,tE,tV,tL,tS,tN,tW; uniform float wk; uniform vec4 wm,wr;
// the real page, photographed while it waits behind the eye, laid on the screen at wm.x of its size around wm.yz; turned back into light so that the film of the eye gives exactly its colours again
vec3 page(vec2 jog,float lod){ vec2 q=(v+jog-.5-wm.yz)/wm.x+.5; q=vec2(q.x,1.-q.y)*wr.zw+wr.xy; vec3 y=clamp(pow(textureLod(tW,q,lod).rgb,vec3(2.2)),0.,.97); vec3 a=2.43*y-2.51,b=.59*y-.03; return max(vec3(0.),(-b-sqrt(max(vec3(0.),b*b-.56*a*y)))/(2.*a)); }
const vec3 PV=vec3(0.,0.,-1.68); const float ZC=-.79, RC=1.325;
float sph(vec3 ro,vec3 rd,vec3 c,float r){ vec3 q=ro-c; float b=dot(q,rd),d=b*b-dot(q,q)+r*r; return d<0.?-1.:-b-sqrt(d); }
vec4 irA(vec2 q,vec2 g){ vec4 c=textureGrad(tA,q,vec2(g.x,0.),vec2(0.,g.y)); c.rgb*=c.rgb; return c; }
float D2(vec2 a){ return dot(a,a); }
// the count: sand that lifts off the dunes and holds the shape of a number for a moment. tN: r the number now, g the one before it, one unit is the height of a digit.
// ds: size, how solid, how far the change from the last number has come, grains per unit
float cnt(vec2 q,float lod){ vec2 u=q/vec2(3.4133,1.7067)+.5; vec2 e=min(u,1.-u); if(min(e.x,e.y)<.004) return 0.; return textureLod(tN,vec2(u.x,u.y),lod).r; }
float cn2(vec2 q,float r,float lod){ vec2 u=q/vec2(3.4133,1.7067)+.5; vec2 e=min(u,1.-u); if(min(e.x,e.y)<.004) return 0.; vec2 c=textureLod(tN,u,lod).rg; return mix(c.g,c.r,smoothstep(r*.7,r*.7+.3,ds.z)); }
// rings on the wet surface where a finger touched it: how steep the water stands at p
vec2 rings(vec2 p){ vec2 g=vec2(0.); for(int i=0;i<4;i++){ if(rp[i].w<.004) continue; vec2 q=p-rp[i].xy; float r=length(q)+1e-3, w=r-rp[i].z*1.55; g+=q/r*rp[i].w*exp(-w*w*30.)*sin(w*24.)*exp(-rp[i].z*1.5)*smoothstep(0.,.10,r); } return g; }
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
// the lids: heights of the two edges over the opening
float up(float x){ float q=(x+.10)/2.30; return yU*(1.-pow(abs(q),2.3)*1.05)+seam; }
float lo(float x){ float q=(x-.08)/2.45; return yL*(1.-pow(abs(q),2.1)*1.02)+seam; }
float mk=1.;
vec3 env(vec3 r,float bias,out float skyv){ vec2 p=r.xy/(1.+max(r.z,-.6)); vec4 e=textureLod(tE,p/2.5+.5,bias); skyv=e.a; vec3 c=e.rgb*e.rgb; c*=mix(1.,.72+.5*c.b,e.a);
  float m=dot(r,K); float a=acos(clamp(m,-1.,1.)); float dk=smoothstep(.082,.066,a); vec2 mq=(r.xy-K.xy)*26.; vec3 mc=vec3(1.,.96,.88)*(3.2+5.*smoothstep(.25,.62,n2(mq+9.)*.65+n2(mq*2.3+3.)*.35)); c+=mc*dk*mk+vec3(.55,.70,1.)*(.60*exp(-max(0.,a-.07)*12.)+.07*exp(-a*2.2)); return c; }
float hol=0., see=0.;
void main(){
  vec2 p=(v*2.-1.)*vec2(asp,1.); float cr=cos(rot),sr=sin(rot); p=mat2(cr,sr,-sr,cr)*p; vec2 s=p*hh; vec3 C=vec3(0.,0.,D), rd=normalize(vec3(s/7.,-1.));
  float pm0=0.; vec3 col=vec3(0.); float px=2.*hh/R.y*max(.02,D/7.);
  /* ------- lids are nearest: where is this pixel in their plane */
  float zl=.50, dl=max(.02,(D-zl)/7.); vec2 l=s*dl*(7./6.5); float eU=l.y-up(l.x), eL=lo(l.x)-l.y; float gone=smoothstep(.55,.95,D); float pl=2.*hh/R.y*dl*1.08;
  float sU=smoothstep(-pl,pl,eU)*gone, sL=smoothstep(-pl,pl,eL)*gone; float open=min(-eU,-eL);
  vec3 lampP=vec3(lamp.xy,1.7), LK=normalize(vec3(-.55,.62,.72));
  if((sU<.999&&sL<.999)&&(open>-.05||gone<1.)){
    vec3 ro=transpose(G)*(C-PV)+PV, rl=transpose(G)*rd; vec3 lk=transpose(G)*LK, lp=transpose(G)*(lampP-PV)+PV;
    float ta=sph(ro,rl,vec3(0,0,ZC),RC), tb=sph(ro,rl,vec3(0,0,-2.67),2.9); vec3 hc=ro+rl*ta, hb=ro+rl*tb; float rc=length(hc.xy);
    float cor=ta>0.?smoothstep(1.075,.90,rc):0.; if(inn>0.) cor=mix(cor,1.,inn);
    float lidAO=mix(1.,smoothstep(-.02,.42,-eU)*.82+.18,gone); lidAO*=mix(1.,smoothstep(-.03,.20,-eL)*.6+.4,gone);
    vec3 surf=mix(hb,hc,step(.001,cor)); vec3 PS=vec3(0.,0.,-2.67); vec3 N=mix(normalize(hb-PS),normalize(hc-vec3(0,0,ZC)),smoothstep(1.13,.96,rc)); if(ta<0.) N=normalize(hb-PS);
    vec2 wet=inn<1.?rings((G*(surf-PV)+PV).xy)*(1.-inn):vec2(0.);
    /* sclera */
    vec3 sc=vec3(0.);
    if(cor<.999&&tb>0.){ vec3 n=normalize(hb-PV*1.2); vec2 q=hb.xy/3.9+.5; vec4 vn=textureLod(tV,q,max(0.,log2(262.6*px))+1.7); float mt=fb(hb.xy*2.3+4.);
      float pk=smoothstep(.55,.05,min(-eU,-eL))*.55+.30*smoothstep(1.2,2.1,length(hb.xy)); vec3 al=mix(vec3(.60,.565,.55),vec3(.62,.50,.44),mt); al=mix(al,vec3(.60,.27,.21),pk*(.5+.7*mt)); al=mix(al,vec3(.42,.085,.06),clamp(vn.r*.62,0.,.7)); al=mix(al,vec3(.52,.19,.15),clamp(vn.g*.40,0.,.4)); al=mix(al,vec3(.30,.30,.36),.55*smoothstep(1.35,1.0,length(hb.xy)));
      vec3 b=vec3(mt-.5,.5-mt,0.)*.22; float d=max(0.,(dot(normalize(n+b),lk)+.28)/1.28); vec3 lv=lp-hb; float ld=dot(lv,lv); float dw=max(0.,(dot(n,lv)/sqrt(ld)+.25)/1.25)/(1.+ld*.55);
      float fall=smoothstep(1.95,.92,length(hb.xy*vec2(1.,1.1))); fall*=fall; sc=al*(vec3(.72,.86,1.12)*d*.42+vec3(1.,.55,.24)*dw*lamp.w*1.5+vec3(.02,.024,.034))*(.10+.90*fall); }
    /* iris, through the wet lens */
    vec3 ir=vec3(0.); float pm=0.;
    if(cor>.001){ vec3 n=normalize(hc-vec3(0,0,ZC)); vec3 rf=refract(rl,n,1./1.34); rf.xy+=wet*.17; rf=normalize(mix(rf,rl,inn)); vec3 h0=mix(hc,ro,inn); float tt=(-.02-h0.z)/min(-.02,rf.z); vec2 ip=h0.xy+rf.xy*tt;
      vec2 sl=rf.xy/max(.12,-rf.z); float rr=length(ip); float g=max(px*1.0,1e-4); float iv=1./(1.-pup);
      float an=atan(ip.y,ip.x)/T6; vec2 q=vec2(an,(rr-pup)*iv/1.04); vec2 gr=vec2(g/(T6*max(rr,.08)),g*iv);
      vec4 a=irA(q,gr); for(int i=0;i<2;i++){ vec2 jp=ip+sl*(1.-a.a)*.115; rr=length(jp); q=vec2(atan(jp.y,jp.x)/T6,(rr-pup)*iv/1.04); a=irA(q,gr); }
      if(dive>0.){ float sp=.11*dive*(1.+2.*inn); vec3 m=a.rgb; for(int i=1;i<5;i++){ float j=(float(i)-.5+hs(uint(gl_FragCoord.x)*7u+uint(gl_FragCoord.y)*131u))*.25*sp; m+=irA(q+vec2(0.,j),gr*1.5).rgb; } a.rgb=m*.2; a.a=mix(a.a,.6,dive*.8); }
      float vv=q.y*1.04; vec4 b=textureGrad(tB,q,vec2(gr.x,0.),vec2(0.,gr.y)); vec2 rh=ip/max(rr,1e-3), th=vec2(-rh.y,rh.x); vec2 nm=(b.xy-.5)*2.; vec3 ni=normalize(vec3(th*nm.x*1.25+rh*nm.y*.9,.80));
      // key light (the moon), refracted by the cornea: it pools on the far side of the iris
      vec2 kd=normalize(lk.xy); float side=dot(ip,-kd); float sh=1.; { vec2 j=ip+lk.xy*.050; float r2=length(j); float hx=textureGrad(tA,vec2(atan(j.y,j.x)/T6,(r2-pup)*iv/1.04),vec2(gr.x,0.),vec2(0.,gr.y)).a; sh=1.-clamp((hx-a.a-.03)*3.,0.,.88); }
      float df=max(0.,(dot(ni,lk)+.12)/1.12); float pool=.50+.72*smoothstep(-.75,.95,side); vec3 kc=vec3(.92,.97,1.10); vec3 L=kc*df*sh*pool*1.6;
      // the finger's lamp: warm, near, raking
      vec3 lv=lp-vec3(ip,0.); float ld=dot(lv,lv); lv/=sqrt(ld); vec2 wd=normalize(lv.xy+1e-4); float s2=1.; { vec2 j=ip+lv.xy*.075; float r2=length(j); float hx=textureGrad(tA,vec2(atan(j.y,j.x)/T6,(r2-pup)*iv/1.04),vec2(gr.x,0.),vec2(0.,gr.y)).a; s2=1.-clamp((hx-a.a-.03)*1.9,0.,.72); }
      float dw=max(0.,(dot(ni,normalize(vec3(lv.xy*1.6,lv.z)))+.10)/1.10); float pw=.55+.8*smoothstep(-.6,.9,dot(ip,-wd))*min(1.,length(lp.xy)); L+=vec3(1.,.74,.50)*dw*s2*pw*lamp.w*6.6/(1.+ld*1.0);
      L+=vec3(.05,.055,.075);
      float ao=mix(1.,b.z,.92); vec3 alb=a.rgb; { float y=dot(alb,vec3(.4,.5,.1)); alb=mix(alb,vec3(y)*vec3(1.25,.86,.52),.22); } ir=alb*L*ao; ir+=alb*alb*L*.30*smoothstep(0.,1.,side); // light that went in and came back out
      vec3 hv=normalize(lk+vec3(0,0,1)); ir+=vec3(.9,.8,.65)*pow(max(0.,dot(ni,hv)),26.)*b.w*sh*.10*pool*ao;
      // the site loading: light runs once round the iris, fibre by fibre, and every chapter that stands sends a ring outwards. feel: how far, where the ring is, how strong
      { float ca=fract(.25-an+(a.a-.5)*.018), li=feel.x>=.999?1.:mix(smoothstep(feel.x+.010,feel.x-.010,ca)*smoothstep(0.,.045,ca),1.,smoothstep(.93,.999,feel.x)), ed0=(ca-feel.x)/.017, le=exp(-ed0*ed0)*step(feel.x,.996)*step(.002,feel.x); float gy0=dot(ir,vec3(.4,.5,.1)); ir=mix(vec3(.30,.40,.62)*gy0*.62,ir*1.10,li); float em=exp(-max(0.,feel.x-ca)*9.)*li*step(feel.x,.996); ir+=(alb*1.4+.04)*vec3(1.,.60,.24)*(le*3.4+em*.55)*ao; float wd0=(vv-feel.y)*6.5; ir+=(alb*2.2+.05)*vec3(1.,.74,.44)*feel.z*exp(-wd0*wd0)*ao; }
      // pigment ruff and the soft edge of the pupil
      float ruff=.5+.5*sin(an*T6*61.+3.*sin(an*T6*9.)); float ed=vv-.012*ruff; ir*=mix(vec3(.10,.045,.02),vec3(1.),smoothstep(.0,.075,ed)); pm=1.-smoothstep(-.012-.02*wide,.018+.05*wide,ed); if(D<.04) pm=1.; pm0=pm; ir*=1.-pm;
      // limbal ring: dark, smoky, never quite even
      float lr=smoothstep(.68,.985,rr+.035*(n2(vec2(an*22.+40.,3.))-.5)); ir=mix(ir,ir*vec3(.10,.10,.13)+vec3(.0025,.003,.005),lr*.94);
      // fibres that pass the lens on the way in
      ir*=smoothstep(.0,.5,D+.02);
      // behind the pupil: more rings of fibre at real depths, so the walls stream past at different speeds; at the end of it, the desert
      if((dive>0.||wk>0.)&&pm>0.){ vec3 w=vec3(0.); float sr=max(length(s),1e-3), wob=.72+.05*n2(vec2(cos(an*T6),sin(an*T6))*3.+20.); float d=7.*wob/sr, z=D-d, hit=smoothstep(-2.75,-2.35,z);
        if(hit>0.&&d>.02){ float jt=hs(uint(gl_FragCoord.x)*7u+uint(gl_FragCoord.y)*131u); vec2 g2=vec2(g/(T6*.8),g*1.4*d)*1.3; vec3 m=vec3(0.); for(int n=0;n<4;n++){ float zz=-z*.62+(float(n)+jt)*.022; m+=irA(vec2(an+.21+.015*zz,abs(fract(zz*.5+.04)*2.-1.)*.80+.05),g2).rgb; }
          float rg=.30+1.5*pow(abs(n2(vec2(-z*5.5,3.))),2.); w=m*.25*vec3(1.9,1.35,.95)*rg*(.10+1.7*exp(-abs(z+.02)*1.5))*smoothstep(.0,.5,d); w*=hit; }
        if(sw>0.){ vec2 e=s*mix(.66,.40,sw)/1.325; float e2=dot(e,e), sv; mk=1.-skin; vec3 a2=env(vec3(2.*e,1.-e2)/(1.+e2),.6,sv); mk=1.; w+=(1.-hit)*a2*sw*mix(1.,.62,sw)*(1.-gate)*(1.-wk); w+=hit*vec3(.10,.15,.26)*sw*.22*smoothstep(-1.4,-2.6,z); }
        ir+=w*dive*pm; float ck=cor<.014?0.:cor>.986?1.:cor; see=pm*(1.-hit*dive); hol=see*gate*ck;
        if(wk>0.){ ir+=page(wet*.045,wm.w)*see*wk; see*=wk*ck; } else see=0.; } }
    // on the last pixels of a branch the texture reads of the next one are undefined, and nothing times garbage is still garbage: there the other side is taken whole
    col=cor<.014?sc:cor>.986?ir:mix(sc,ir,cor); col*=mix(lidAO,1.,see*dive);
    /* tear film: the desert in the cornea, the moon, the lamp */
    if(inn<1.){ vec3 tn=N; vec2 tp=surf.xy*vec2(3.,7.); float w1=n2(tp*2.1+t*.05),w2=n2(tp*2.1+vec2(.21,0.)+t*.05),w3=n2(tp*2.1+vec2(0.,.21)+t*.05); float ros=mix(.10,.010,smoothstep(1.12,.92,rc)); tn=normalize(N+vec3(w2-w1,w3-w1,0.)*ros+vec3(wet*.20,0.));
      vec3 rr3=reflect(rl,tn), rw=G*rr3; float ndv=max(0.,dot(-rl,tn)); float F=.022+.978*pow(abs(1.-ndv),5.); float sk; mk=1.-wk*pm0; vec3 e=env(rw,mix(3.5,mix(.4,2.6,wk),cor),sk)*(1.-wk*pm0); mk=1.; float ex=mix(.9,refl,cor);
      // lashes stand between the sky and the wet surface
      float lsh=textureLod(tL,vec2(surf.x*.30+.5,clamp((1.18-surf.y*1.02)*.62-.10,.0,.98)),2.2).r; float shade=1.-.85*clamp(lsh*1.6,0.,1.)*smoothstep(.05,.55,surf.y); shade*=smoothstep(.0,.28,-eU)*.9+.1;
      vec3 add=e*F*ex*shade*mix(.55*smoothstep(1.9,1.0,length(surf.xy)),1.,cor)*mix(1.,.50+.50*pm0,cor);
      vec3 lw=G*(lp-surf); lw=normalize(lw); float al=acos(clamp(dot(rw,lw),-1.,1.)); float li=lamp.z; add+=vec3(1.,.74,.46)*li*F*(170.*exp(-pow(abs(al/.050),2.))+22.*exp(-al*11.)+1.6*exp(-al*2.6))*vec3(1.,.86,.70); // the wet highlight
      col+=add*(1.-inn)*(1.-skin);
      if(ds.y>.003&&cor>.01){ vec2 np=mix(rw.xy/(1.+max(rw.z,-.6)),rr3.xy/(1.+max(rr3.z,-.6)),.86); vec2 nq=(np-vec2(0.,.012))/ds.x; if(abs(nq.x)<2.6&&abs(nq.y)<1.35){
        vec2 fq=(G*(hc-PV)+PV).xy-lamp.xy; float touch=clamp((lamp.w-.2)*1.4,0.,1.)*smoothstep(.40,.06,length(fq)); float k=cor*smoothstep(0.,.22,ds.y), gone2=max(1.-ds.y,touch*.86), fine=smoothstep(30.,80.,ds.w), lod=max(0.,log2(150.*px/1.325/ds.x)), gd=feel.x; vec2 wd=vec2(1.,.20);
        float soft=cnt(nq,3.4), body=0.; vec3 sc2=vec3(0.); float gm=smoothstep(.05,.85,gd); vec3 lo1=mix(vec3(.022,.030,.062),vec3(.070,.018,.004),gm), mi=mix(vec3(.17,.215,.335),vec3(.62,.235,.040),gm), hi=mix(vec3(.80,.92,1.15),vec3(1.45,.86,.34),gm);
        if(soft>.004||ds.z<1.){
        // the letter's body: crisp on the side the wind comes from, crumbling on the other
        vec2 gq=nq*ds.w+vec2(n2(nq*31.+5.),n2(nq*31.+70.))*2.6; gq.x+=hh2(vec2(floor(gq.y)+500.,3.))*7.; vec2 cl=floor(gq), cf=fract(gq)-.5; float h1=hh2(cl+300.), h2=hh2(cl+811.), h3=hh2(cl+1507.); vec2 jt=(vec2(h1,h2)-.5)*.5;
        float c0=cn2(nq,h3,lod), lee=clamp((cnt(nq-wd*.10,2.6)-cnt(nq+wd*.10,2.6))*.5+.5,0.,1.); float er=smoothstep(.50,.80,lee)*smoothstep(.30,.75,n2(nq*vec2(9.,16.)-vec2(t*.8,0.)));
        body=smoothstep(.40,.60,c0-er*.62*mix(.15,1.,fine)*smoothstep(.15,.55,h3)-gone2*1.25*(.25+.75*mix(n2(nq*vec2(6.,9.)+50.),h3,.55))); float gr=1.-smoothstep(.20,.50,length(cf-jt)); 
        vec2 hn=vec2(cnt(nq-vec2(.03,0.),2.4)-cnt(nq+vec2(.03,0.),2.4),cnt(nq-vec2(0.,.03),2.4)-cnt(nq+vec2(0.,.03),2.4)); vec3 fn=normalize(vec3(hn*2.3+(vec2(h2,h1)-.5)*.34,.72)); float ml=max(0.,dot(fn,normalize(vec3(-.60,.62,.50)))), al=max(0.,dot(fn,normalize(vec3(.62,-.62,.42))));
        float gy=smoothstep(-.60,.60,nq.y); 
        sc2=mix(lo1,mi,clamp(.18+.62*gy+.75*(ml-.52),0.,1.))*mix(1.,(.62+.52*h3)*(.74+.34*gr),.35+.65*fine); sc2+=hi*pow(abs(ml),3.4)*(.45+.85*gy)*(.55+.60*gr); sc2+=vec3(.55,.75,1.1)*pow(abs(ml),9.)*.55*gm; sc2+=vec3(1.,.36,.06)*pow(abs(al),2.6)*(.06+.85*gd); float gl=step(.984,h1)*gr*(.5+.5*sin(t*(3.+5.*h2)+h3*40.)); sc2+=hi*gl*1.7; sc2*=1.+.7*feel.z;
        }
        // the light it throws into the dark behind it
        float halo=cnt(nq,4.8); col*=1.-.55*halo*k; col+=mix(vec3(.16,.24,.46),vec3(.95,.33,.05),gm)*(halo*.13+soft*.06)*k;
        // what the wind takes: five sheets of loose grains, further and thinner, fed by the edge they came from, and the sand that climbs out of the dune
        float ds1=0., ds2=0.; for(int j=0;j<4;j++){ float f=float(j), ph=fract(t*.34+f*.25), dr=(ph*ph*.35+ph*.75)*(1.+.9*gone2); vec2 q=nq-wd*dr+vec2(0.,.07*sin(nq.x*3.+f*2.1+t*1.3)*ph); float g2=ds.w*(.62-.12*ph); if(cnt(q,2.)>.12){ vec2 qq=q*g2+vec2(n2(q*13.+f*9.),n2(q*13.+40.+f*9.))*2.4; qq.x+=hh2(vec2(floor(qq.y)+600.,f+3.))*9.; vec2 c=floor(qq)+f*37., w=fract(qq)-.5; float a=hh2(c+100.),b=hh2(c+900.),d=hh2(c+1700.); float src=cn2(q,d,lod+1.); float on=step(.80-.30*gone2,a)*smoothstep(.3,.7,src)*(1.-ph)*smoothstep(0.,.08,ph); ds1+=(1.+1.6*gone2)*on*(1.-smoothstep(.10,.42,length(w-(vec2(b,d)-.5)*.62)/(.55+.75*a*a)))*(.25+1.3*b*b); }
          float up=fract(t*.26+f*.25); vec2 r=nq+vec2(-.10*up+.05*sin(f*5.+t),-up*.62); r.x+=.05*sin(nq.y*9.+f*3.); if(abs(r.y+.72)<.16&&abs(r.x)<1.5){ vec2 rq=r*g2+vec2(n2(r*13.+f*9.+80.),n2(r*13.+140.+f*9.))*2.4; rq.x+=hh2(vec2(floor(rq.y)+900.,f+7.))*9.; vec2 c2=floor(rq)+f*53.+400., w2=fract(rq)-.5; float a2=hh2(c2+77.); ds2+=step(.86,a2)*smoothstep(.16,0.,abs(r.y+.72))*smoothstep(0.,.12,up)*(1.-up)*smoothstep(1.5,.2,abs(r.x))*(1.-smoothstep(.08,.34,length(w2-(vec2(hh2(c2+31.),hh2(c2+59.))-.5)*.6)))*(.3+hh2(c2+9.)); } }
        vec3 dc=mix(mi,hi,.62)*1.2; col=mix(col,sc2,body*k); col+=dc*(ds1*mix(.45,1.,fine)*(1.-body*.8)+ds2*.55*(1.-body))*k; } } }
    /* tear line along the lower lid */
    float tm=-eL; float men=exp(-pow(abs((tm-.016-.010*n2(vec2(l.x*6.,8.)))/.0065),2.)); float br=smoothstep(.40,.80,n2(vec2(l.x*3.3+3.,1.)))*(.12+.88*smoothstep(.35,.75,n2(vec2(l.x*17.,4.)))); vec2 kx=vec2(l.x+.50,0.); col+=gone*men*(vec3(.55,.68,.95)*(.05+.85*exp(-kx.x*kx.x*3.2))*br+vec3(1.,.6,.3)*lamp.w*1.0*br*exp(-pow(abs((l.x-lamp.x)*1.5),2.)));
  }
  /* ------- skin */
  float sk=max(sU,sL);
  if(sk>.001){ bool u=sU>sL; float e=u?eU:eL; float blur=1.6+3.2*smoothstep(.02,.40,e); vec2 q=vec2(l.x*.95,(u?e:-e)*.80+(u?.1:.6)); float sl0=max(0.,log2(486.*pl)); vec4 tx=textureLod(tS,q,sl0+blur), t2=textureLod(tS,q*2.7+.3,sl0+1.43+blur+.5); vec2 bp=(tx.rg-.5)*vec2(.42,.62)+(t2.rg-.5)*.30; bp.y+=.09*sin(e*30.+3.*n2(vec2(l.x*2.2,e*6.)))*smoothstep(.10,.3,e);
    float wl=u?.045:.135*(1.-.10*l.x*l.x); float mg=smoothstep(wl+.035,wl-.02,e); // the wet edge of the lid
    vec3 al=mix(vec3(.235,.120,.078),vec3(.165,.074,.047),tx.a); al*=.82+.22*tx.b; al=mix(al,vec3(.34,.105,.080)*(.8+.4*tx.a),mg*(u?.45:1.));
    float cz=u?.62+.05*l.x:.50; float cr2=(e-cz)/.09; float crease=exp(-cr2*cr2);
    vec3 n=normalize(vec3(l.x*.32+bp.x*(1.-mg*.8),(u?1.:-1.)*(e*.95-.42*mg*(u?1.:-1.5)-.05)+bp.y*(1.-mg*.8)+cr2*crease*(u?.7:-.4),1.));
    float d=max(0.,(dot(n,LK)+.10)/1.10); vec3 lv=lampP-vec3(l,.62); float ld=dot(lv,lv); float dw=max(0.,(dot(n,lv)/sqrt(ld)+.12)/1.12);
    float fall=exp(-e*(u?2.6:2.2))*smoothstep(2.6,.5,abs(l.x)); vec3 c=al*(vec3(.62,.78,1.12)*d*.50*fall+vec3(1.,.56,.26)*dw*lamp.w*2.0/(1.+ld*1.6)*exp(-e*.9)+vec3(.006,.007,.011)*fall); c*=1.-.72*crease;
    c*=mix(1.,u?smoothstep(-.02,.10,e)*.75+.25:1.,1.); // roots in shadow
    vec3 hv=normalize(LK+vec3(0,0,1)); float sp=pow(max(0.,dot(n,hv)),mix(16.,46.,mg)); float wet=.30+.5*n2(vec2(l.x*7.,e*22.))+2.4*smoothstep(.80,.97,n2(vec2(l.x*46.,e*60.)))*smoothstep(.3,.6,n2(vec2(l.x*5.,9.))); c+=vec3(.6,.75,1.)*sp*mix(.022*tx.b,.085*wet,mg*(u?.35:1.))*fall;
    vec3 hl=normalize(normalize(lv)+vec3(0,0,1)); c+=vec3(1.,.62,.34)*lamp.w*pow(max(0.,dot(n,hl)),mix(18.,50.,mg))*mix(.05,.7*wet,mg)/(1.+ld);
    // light escaping through the seam catches both edges
    c+=(vec3(.55,.72,1.)*exp(-e*20.)*.5+vec3(.4,.55,.9)*exp(-e*5.)*.07)*line*exp(-l.x*l.x*.22);
    if(!u){ float ol=smoothstep(.0,.03,e)*smoothstep(wl+.05,wl,e); c+=vec3(.5,.62,.85)*.05*ol*wet*fall; }
    c*=.16+.84*(1.-shut)+.10*shut; col=sk>.982?c:sk<.014?col:mix(col,c,sk); hol*=1.-sk; }
  /* ------- lashes */
  if(gone>0.){ float ks=mix(-.80,1.,smoothstep(.10,.80,yU-yL)/1.); ks=ks<0.?min(ks,-.16):max(ks,.16); float yy=(l.y-up(l.x*.97))/ks; float a=0.; vec2 q=vec2(l.x*.265+.5,yy*.62+.012); if(q.y>0.&&q.y<1.) { float lb=3.1+2.0*smoothstep(.0,.6,q.y), ld=exp2(lb)*.42; vec2 k=ld*vec2(1.,.6)/vec2(2048.,1024.); a=(textureLod(tL,q+k,lb).r+textureLod(tL,q-k,lb).r+textureLod(tL,q+k.yx*vec2(-1.,1.),lb).r)/3.; }
    vec2 q2=vec2(l.x*.265+.5,(lo(l.x*.98)-.10-l.y)*.75+.012); if(q2.y>0.&&q2.y<1.) a=max(a,textureLod(tL,q2,3.7+1.4*q2.y).g*.85);
    a=clamp(a*1.75,0.,.97); a=max(a,.75*exp(-pow(abs((l.y-up(l.x)-.035)/.050),2.))*(.45+.55*n2(vec2(l.x*13.,2.)))); vec3 lc=vec3(.0012,.0010,.0012)+vec3(1.,.55,.25)*lamp.w*.012/(1.+D2(l-lamp.xy)*2.); col=mix(col,lc*(1.-.6*shut),a*gone*(1.-.55*shut)); hol*=1.-a*gone;
    // the few right against the glass, far out of focus
    vec2 q3=vec2(s.x*.36/max(1.,asp*.72)+.5+.02*lamp.x,.62+.30*(s.y-.30*yU)/hh); float big=textureLod(tL,q3+vec2(.005,.004),5.4).b+textureLod(tL,q3-vec2(.005,.004),5.4).b; float bk=clamp(big*.85,0.,.72)*smoothstep(.2,1.4,yU-yL)*smoothstep(4.,7.,D); col=mix(col,vec3(.004,.004,.006),bk); }
  /* ------- the hair of light it all starts with */
  if(line>0.){ float y=abs(l.y-seam); float ln=smoothstep(pl*1.1,0.,y-pl*.2)*1.6+exp(-y*26.)*.10+exp(-y*7.)*.03; float ax=abs(p.x)/asp; ln*=smoothstep(.16,.0,yU-yL); col+=vec3(.62,.78,1.)*ln*line*smoothstep(linp+.02,linp-.02,p.x/asp*.5+.5)*(1.-.45*ax*ax); }
  col*=expo; col=aces(col); col=pow(abs(col),vec3(1./2.2)); vec2 vq=v-.5; col*=1.-dot(vq,vq)*.62*(1.-see); col+=(1.-see*gate)*(hs(uint(gl_FragCoord.x)*1973u+uint(gl_FragCoord.y)*9277u+uint(t*60.)*26699u)-.5)*.026*smoothstep(0.,.04,dot(col,vec3(.4))+.02);
  hol=clamp(hol,0.,1.); o=vec4(max(col,0.)*(1.-black)*(1.-hol),1.-hol); }`; // hol: where the pupil is open, the page itself stands behind the glass
// the curtain: black that opens from the middle on to the page behind it
const F_OPEN = H + `in vec2 v; out vec4 o; uniform vec2 R; uniform float asp,k,line,t; void main(){ vec2 p=(v*2.-1.)*vec2(asp,1.); float l=length(p*vec2(.82,1.18)), m=length(vec2(asp,1.)); float n=n2(p*3.+9.)*.05+hh2(floor(gl_FragCoord.xy/1.6))*.10; float e=k*(m+.75)-.25; float a=smoothstep(e-.16,e+.16,l+n); vec3 c=vec3(0.);
  if(line>0.){ float y=abs(p.y); float ln=smoothstep(2.2/R.y,.6/R.y,y)*.55+exp(-y*30.)*.06; c=vec3(.62,.78,1.)*ln*line*(1.-abs(p.x)/asp*.7); } o=vec4(c*a,a); }`;

// one number, put together from the sheet of digits; its weight lies between two of the drawn ones
const F_CNT = H + `in vec2 v; out vec4 o; uniform sampler2D tD; uniform vec2 C,U; uniform vec4 d0,x0,d1,x1; float g(vec2 q,float c,float r){ vec2 u=q/U+.5; if(u.x<0.||u.y<0.||u.x>1.||u.y>1.) return 0.; return texture(tD,vec2((c+u.x)*C.x,(r+1.-u.y)*C.y)).r; }
float w(vec2 q,float c,float l){ float a=floor(l); return mix(g(q,c,a),g(q,c,a+1.),l-a); }
float n(vec2 q,vec4 d,vec4 x){ float r=0.; for(int i=0;i<3;i++) if(d[i]>-.5) r=max(r,w(q-vec2(x[i],0.),d[i],x.w)); return max(r,w((q-vec2(d.w,.345))*3.2,10.,min(3.,x.w))*.82); }
void main(){ vec2 q=(v-.5)*vec2(3.4133,1.7067); o=vec4(n(q,d0,x0),n(q,d1,x1),0.,1.); }`;

/* ---------------------------------------------------------------- the eye */
export class Eye {
  constructor(cv, { dpr = 1, small = false } = {}) {
    this.cv = cv; const gl = this.gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', desynchronized: false });
    if (!gl) throw new Error('no webgl2'); if (cv.addEventListener) cv.addEventListener('webglcontextlost', () => { if (this.live && this.onlost) this.onlost(); }); this.dpr = dpr; this.small = small; this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao); this.tex = {}; this.progs = {}; this.w = this.h = 1; this.q = 1;
  }
  _prog(name, vs, fs) { const gl = this.gl, p = gl.createProgram(); for (const [k, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(k); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); gl.deleteShader(s); (p.sh = p.sh || []).push(s); } gl.linkProgram(p); p.u = {}; this.progs[name] = p; return p; }
  use(name) { const gl = this.gl, p = this.progs[name]; if (!p.ok) { if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`eye ${name}: ${gl.getProgramInfoLog(p)} ${p.sh.map((s) => gl.getShaderInfoLog(s) || '').join(' ')}`); p.ok = 1; } gl.useProgram(p); this.p = p; return p; }
  u(n) { const p = this.p; return n in p.u ? p.u[n] : (p.u[n] = this.gl.getUniformLocation(p, n)); }
  _tex(w, h, mips, wrapS, wrapT, f) { const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, gl.RGBA8, w, h); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapS ? gl.REPEAT : gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapT ? gl.REPEAT : gl.CLAMP_TO_EDGE); const x = gl.getExtension('EXT_texture_filter_anisotropic'); if (x && f) gl.texParameteri(gl.TEXTURE_2D, x.TEXTURE_MAX_ANISOTROPY_EXT, f); t.w = w; t.h = h; return t; }
  _fbo(tex, depth) { const gl = this.gl, f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); tex.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0)); gl.drawBuffers(tex.map((_, i) => gl.COLOR_ATTACHMENT0 + i)); if (depth) { f.d = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, f.d); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, tex[0].w, tex[0].h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, f.d); } gl.viewport(0, 0, tex[0].w, tex[0].h); return f; }
  _drop(f, ...t) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, null); if (f.d) gl.deleteRenderbuffer(f.d); gl.deleteFramebuffer(f); t.forEach((x) => gl.deleteTexture(x)); }
  _bind(i, t) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); }
  _mips(t) { const gl = this.gl; this._bind(7, t); gl.generateMipmap(gl.TEXTURE_2D); }
  // a generator: each yield is one honest step of progress (0..1), so the caller can breathe between them
  *load() {
    const gl = this.gl, S = this.small; this._prog('main', VQ, F_MAIN); this._prog('open', VQ, F_OPEN);
    for (const [n, v, f] of [['fib', V_FIB, F_FIB], ['base', VQ, F_BASE], ['weave', VQ, F_WEAVE], ['vein', V_VEIN, F_VEIN], ['lash', V_LASH, F_LASH], ['skin', VQ, F_SKIN], ['env', VQ, F_ENV]]) this._prog(n, v, f);
    gl.flush(); yield 0.15;
    // fibres, drawn twice as fine as they are kept
    const W = S ? 3072 : 4096, Hh = S ? 768 : 1024, w = 2048, h = 512; const a = this._tex(W, Hh, true, true, false), b = this._tex(W, Hh, false, true, false); let f = this._fbo([a, b], true);
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); this.use('base'); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); this.use('fib');
    const C = new Float32Array(NC * 4); let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 40; i++) rnd();
    for (let i = 0; i < NC; i++) { const near = i < 19, k = rnd(); C.set([near ? i / 19 + (rnd() - 0.5) * 0.09 : rnd(), near ? 0.38 + 0.13 * rnd() : 0.6 + 0.25 * rnd(), near ? 0.0022 + 0.0125 * k * k * k : 0.0018 + 0.0035 * k, near ? 0.04 + 0.13 * rnd() * (0.4 + k) : 0.04 + 0.08 * rnd()], i * 4); }
    gl.uniform4fv(this.u('uC'), C); const seg = 26; gl.uniform1i(this.u('uSeg'), seg); let n = 0; const N = [1900, 3600, 1900, 1900, 700, 420];
    for (const l of [0, 1, 3, 2, 5, 4]) { gl.uniform1i(this.u('L'), l); for (const o of [0, -1, 1]) { gl.uniform1f(this.u('uOff'), o); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (seg + 1) * 2, N[l]); } if (++n % 2 === 0) { gl.flush(); yield 0.15 + n * 0.06; gl.bindFramebuffer(gl.FRAMEBUFFER, f); this.use('fib'); gl.enable(gl.DEPTH_TEST); } }
    gl.disable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, null); this._mips(a); const A = this._tex(w, h, true, true, false, 8), B = this._tex(w, h, true, true, false, 8); const f2 = this._fbo([A, B]); this.use('weave'); this._bind(0, a); this._bind(1, b); gl.uniform1i(this.u('a'), 0); gl.uniform1i(this.u('b'), 1); gl.uniform2f(this.u('P'), 1 / w, 1 / h); gl.drawArrays(gl.TRIANGLES, 0, 3);
    this._drop(f, a, b); this._drop(f2); this._mips(A); this._mips(B); this.tex.tA = A; this.tex.tB = B; gl.flush(); yield 0.65;
    const sheet = (nm, sz, sy, wrap, draw, an) => { const t = this._tex(sz, sy, true, wrap, wrap, an), k = this._fbo([t]); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); draw(); gl.disable(gl.BLEND); this._drop(k); this._mips(t); this.tex[nm] = t; };
    const strokes = () => { gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE); };
    sheet('tV', 1024, 1024, false, () => { strokes(); this.use('vein'); gl.uniform1i(this.u('uSeg'), 60); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 122, 120); }, 4);
    sheet('tL', 2048, 1024, false, () => { strokes(); this.use('lash'); gl.uniform1i(this.u('uSeg'), 20); gl.uniform1f(this.u('uW'), 1); [74, 46, 5].forEach((c, i) => { gl.uniform1i(this.u('L'), i); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 42, c); }); }); gl.blendEquation(gl.FUNC_ADD); yield 0.8;
    sheet('tS', 512, 512, true, () => { this.use('skin'); gl.drawArrays(gl.TRIANGLES, 0, 3); }, 4);
    sheet('tE', 1024, 1024, false, () => { this.use('env'); gl.drawArrays(gl.TRIANGLES, 0, 3); }); gl.flush(); yield 0.92;
    for (const k of ['fib', 'base', 'weave', 'vein', 'lash', 'skin', 'env']) { gl.deleteProgram(this.progs[k]); delete this.progs[k]; }
    this.use('main'); ['tA', 'tB', 'tE', 'tV', 'tL', 'tS'].forEach((k, i) => { this._bind(i, this.tex[k]); gl.uniform1i(this.u(k), i); }); this.live = true; gl.uniform1i(this.u('tW'), 8); if (this.sheet) this.digits(this.sheet); if (this.pg) this.still(this.pg); yield 1;
  }
  // digits in eight weights and a per cent sign, drawn by the page in the site's own letters (entrance.js) and sent here as pixels
  digits(n) { this.sheet = n; if (!this.live) return; const gl = this.gl; gl.activeTexture(gl.TEXTURE6); const t = this._tex(n.w, n.h, false, false, false); this._bind(6, t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n.w, n.h, gl.RGBA, gl.UNSIGNED_BYTE, n.data);
    this._prog('cnt', VQ, F_CNT); gl.activeTexture(gl.TEXTURE6); const c = this._tex(512, 256, true, false, false); this.cf = this._fbo([c]); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.bindFramebuffer(gl.FRAMEBUFFER, null); this.tex.tD = t; this.tex.tN = c; this.was = this.now = -1; this.use('main'); gl.uniform1i(this.u('tN'), 6); this.compose(0); }
  // the page itself, as it stands behind the eye: pixels from entrance.js, and where the eye's frame lies on them
  still(n) { this.pg = n; if (!this.live) return; const gl = this.gl; if (this.tex.tW) gl.deleteTexture(this.tex.tW); gl.activeTexture(gl.TEXTURE8); const t = this._tex(n.w, n.h, true, false, false); this._bind(8, t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n.w, n.h, gl.RGBA, gl.UNSIGNED_BYTE, n.data); gl.generateMipmap(gl.TEXTURE_2D); this.tex.tW = t; this.use('main'); gl.uniform1i(this.u('tW'), 8); }
  // the number of this moment and the one before it, side by side in two channels: once per count, not per frame
  compose(n) { if (n === this.now) return; const gl = this.gl, S = this.sheet; this.was = this.now < 0 ? n : this.now; this.now = n; gl.bindFramebuffer(gl.FRAMEBUFFER, this.cf); gl.viewport(0, 0, 512, 256); gl.disable(gl.BLEND); this.use('cnt'); this._bind(7, this.tex.tD); gl.uniform1i(this.u('tD'), 7); gl.uniform2f(this.u('C'), S.cw / S.w, S.ch / S.h); gl.uniform2f(this.u('U'), S.cw / S.cap, S.ch / S.cap);
    [this.now, this.was].forEach((v, k) => { const d = [...String(v)].map(Number), lv = Math.min(S.lv - 1.001, v / 100 * (S.lv - 1)), l0 = Math.floor(lv), f = lv - l0, ad = d.map((x) => (S.adv[l0][x] * (1 - f) + S.adv[l0 + 1][x] * f) * 0.62 + (S.tab[l0] * (1 - f) + S.tab[l0 + 1] * f) * 0.38), all = ad.reduce((a, b) => a + b, 0); let x = -all / 2 - 0.07; const X = ad.map((a) => { const c = x + a / 2; x += a; return c; });
      gl.uniform4f(this.u(`d${k}`), d[0], d[1] ?? -1, d[2] ?? -1, x + 0.17); gl.uniform4f(this.u(`x${k}`), X[0], X[1] ?? 0, X[2] ?? 0, lv); });
    gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindFramebuffer(gl.FRAMEBUFFER, null); this._bind(6, this.tex.tN); gl.generateMipmap(gl.TEXTURE_2D); this._bind(6, this.tex.tN); }
  size(cw, ch) { this.cw = cw; this.ch = ch; const w = Math.max(2, Math.round(cw * this.dpr * this.q)), h = Math.max(2, Math.round(ch * this.dpr * this.q)); if (w !== this.w || h !== this.h) { this.w = w; this.h = h; this.cv.width = w; this.cv.height = h; } }
  // half of what the frame shows, in iris radii: the iris is 112% of a phone's width, 95% of a wide screen's height
  get hh() { const a = this.w / this.h; return Math.max(1.05, 0.893 / a); }
  draw(s) {
    const gl = this.gl, a = this.w / this.h; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.w, this.h); this.use('main'); const f = (k, v) => gl.uniform1f(this.u(k), v), hh = this.hh;
    gl.uniform2f(this.u('R'), this.w, this.h); f('asp', a); f('hh', hh); f('D', s.D); f('t', s.t); f('pup', s.pup); f('yU', s.yU); f('yL', s.yL); f('seam', s.seam || 0); f('line', s.line || 0); f('linp', s.linp ?? 2); f('expo', s.expo ?? 1); f('black', s.black || 0); f('inn', s.inn || 0); f('refl', s.refl ?? 9); f('shut', s.shut || 0); f('wide', s.wide || 0); f('dive', s.dive || 0); f('sw', s.sw || 0); f('rot', s.rot || 0); f('gate', s.gate || 0); f('skin', s.skin || 0); { const n = this.tex.tW ? this.pg : null, m = s.wm || [1, 0, 0]; f('wk', n ? s.pk ?? 1 : 0); if (n) { gl.uniform4f(this.u('wm'), m[0], m[1], m[2], Math.max(0, Math.log2(n.w * n.r[2] / (this.w * m[0])) - 0.45)); gl.uniform4f(this.u('wr'), ...n.r); } }
    const cx = Math.cos(s.gx), sx = Math.sin(s.gx), cy = Math.cos(s.gy), sy = Math.sin(s.gy); gl.uniformMatrix3fv(this.u('G'), false, [cx, 0, -sx, -sx * sy, cy, -cx * sy, sx * cy, sy, cx * cy]);
    gl.uniform4f(this.u('lamp'), s.lx, s.ly, s.ls ?? 0, s.lw); gl.uniform4fv(this.u('rp[0]'), s.rp || Eye.still); gl.uniform3f(this.u('feel'), s.load ?? 1, s.wx ?? 9, s.wa ?? 0); { const on = this.tex.tN && s.num != null, n = on ? Math.max(0, Math.min(100, Math.floor(s.num + 1e-6))) : 0; if (on && n !== this.now) { this.compose(n); this.nt = s.t; gl.viewport(0, 0, this.w, this.h); this.use('main'); } this.nz = on ? (this.nz ?? 0.40) + ((n > 99 ? 0.275 : n > 9 ? 0.375 : 0.43) - (this.nz ?? 0.40)) * 0.12 : 0; gl.uniform4f(this.u('ds'), this.nz || 1, on ? s.solid ?? 1 : 0, Math.min(1, (s.t - (this.nt ?? -9)) / 0.07), Math.round(this.nz * 1.325 / (2 * hh / this.h) / (this.w / this.cw > 1.4 ? 2.7 : 2.1))); } const k = s.moon || [-0.44, 0.40]; const kz = Math.sqrt(Math.max(0, 1 - k[0] * k[0] - k[1] * k[1])); gl.uniform3f(this.u('K'), k[0], k[1], kz); gl.disable(gl.BLEND); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  curtain(k, line, t) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.w, this.h); this.use('open'); gl.uniform2f(this.u('R'), this.w, this.h); gl.uniform1f(this.u('asp'), this.w / this.h); gl.uniform1f(this.u('k'), k); gl.uniform1f(this.u('line'), line); gl.uniform1f(this.u('t'), t); gl.disable(gl.BLEND); gl.drawArrays(gl.TRIANGLES, 0, 3); }
  // after the dive the eye is never seen again: give its memory back before the desert needs it
  empty() { const gl = this.gl; if (this.cf) { gl.deleteFramebuffer(this.cf); this.cf = null; } for (const k in this.tex) gl.deleteTexture(this.tex[k]); this.tex = {}; this.live = false; }
  free() { try { this.empty(); const x = this.gl.getExtension('WEBGL_lose_context'); x && x.loseContext(); this.cv.width = this.cv.height = 1; } catch (e) { /* gone already */ } }
}

Eye.still = new Float32Array(16);

/* ---------------------------------------------------------------- the film */
class Spring { constructor(x, w, z = 1) { this.x = x; this.v = 0; this.w = w; this.z = z; } to(t, dt, w = this.w) { const n = Math.max(1, Math.ceil(dt * w / 0.35)), h = dt / n; for (let i = 0; i < n; i++) { this.v += (w * w * (t - this.x) - 2 * this.z * w * this.v) * h; this.x += this.v * h; } return this.x; } }
const seg = (t, k) => { let i = 0; while (i < k.length - 2 && t > k[i + 1][0]) i++; const [a, x] = k[i], [b, y] = k[i + 1]; return mx(x, y, sm(rm(t, a, b))); };
// opening: a flutter, the weight of it, then open. The quick one just opens.
const O_SLOW = [[0, 0], [0.17, 0.20], [0.31, 0.05], [0.68, 0.86], [0.95, 1]], O_FAST = [[0, 0], [0.12, 0.16], [0.38, 1]];
const LOOK = [[0, 0, -0.1], [0.62, -0.62, 0.22], [1.02, 0.70, 0.02], [1.50, 0, 0], [3.3, -0.35, -0.2], [3.9, 0, 0]]; // left, right, then you
export class Show {
  // born: seconds already spent before the first frame; cap: when the black must open whatever happens
  constructor(eye, { fast = false, born = 0, cap = 5.6, post = () => {} } = {}) {
    this.e = eye; this.fast = fast; this.t = 0; this.born = born; this.cap = cap; this.post = post; this.ph = 'open'; this.pt = 0; this.ready = false; this.may = this.full = false; this.go = false; this.tapped = -1; this.blink = -1; this.surge = 0; this.hw = 0;
    this.gx = new Spring(0, 30, 1); this.gy = new Spring(-0.03, 30, 1); this.px = new Spring(0.5, 60); this.py = new Spring(-0.4, 60); this.lw = new Spring(0.16, 22); this.ls = new Spring(0, 26); this.pu = new Spring(0.56, 9, 0.9); this.li = new Spring(0, 20);
    this.p = { x: 0, y: 0, on: false, down: false, at: -9 }; this.mic = [0, 0, 0]; this.O = 0; this.want = 0; this.load = new Spring(0, 6); this.wt = 9; this.wk = 0; this.fullAt = -1; this.hold = new Spring(0, 5.5, 1); this.al = new Spring(0, 15, 1); this.sq = new Spring(0, 8); this.downAt = -9; this.rp = new Float32Array(16); this.ri = 0; this.rx = this.ry = 9; this.glance = -9; this.ft = 16; this.slow = 0; this.nf = 0;
  }
  input(m) {
    if (m.k === 'p') { const p = this.p; if (!p.on && this.t - p.at > 0.4) { this.px.x = m.x * this.e.hh * this.e.w / this.e.h; this.py.x = m.y * this.e.hh; this.px.v = this.py.v = 0; } const hx = m.x * this.e.hh * this.e.w / this.e.h, hy = m.y * this.e.hh, fresh = m.down && !p.down; if (fresh) this.downAt = this.t; const far = Math.hypot(hx - this.rx, hy - this.ry), dt = Math.max(0.008, this.t - p.at); if (p.on) this.sp = (this.sp || 0) * 0.6 + 0.4 * Math.hypot(m.x - p.x, m.y - p.y) / dt; else this.sp = 0;
      if (fresh || far > (m.down ? 0.30 : 0.46)) { this.drop(hx, hy, fresh ? 1 : m.down ? 0.5 : 0.28); this.rx = hx; this.ry = hy; } p.x = m.x; p.y = m.y; p.on = true; p.down = !!m.down; p.at = this.t; }
    else if (m.k === 'load') { if (m.p > this.want + 0.03) { this.wt = 0; this.wk = m.p >= 0.999 ? 1.5 : 0.75; if (this.t - this.glance > 2.6) this.glance = this.t; } this.want = Math.max(this.want, m.p); }
    else if (m.k === 'up') { this.p.on = this.p.down = false; this.p.at = this.t; }
    else if (m.k === 'tap') { if (this.ph === 'open') this.go = true; else if (this.ph === 'look' && this.tapped < 0) { this.tapped = this.t; this.blink = this.t; } }
    else if (m.k === 'go') this.go = true; else if (m.k === 'ready') this.ready = true; else if (m.k === 'may') this.may = true; else if (m.k === 'full') { if (!this.full) this.fullAt = this.t; this.full = true; this.want = 1; } else if (m.k === 'wink') { this.surge = Math.max(this.surge, 0.10); this.squint = 1; }
  }
  drop(x, y, a) { const i = (this.ri++ % 4) * 4, r = this.rp; r[i] = x; r[i + 1] = y; r[i + 2] = 0; r[i + 3] = a; }
  phase(n) { this.ph = n; this.pt = this.t; }
  // one frame. Returns false when it is all over.
  step(dt, ms) {
    const e = this.e; this.t += dt; const t = this.t, a = e.w / e.h, hh = e.hh, P = this.p; let q = t - this.pt; const abs = t + this.born;
    if (ms) { this.nf++; if (this.nf > 8 && ms < 90) { this.ft += (ms - this.ft) * 0.15; this.slow = this.ft > 22 ? this.slow + 1 : 0;
      if (this.trial && this.nf > this.trial.n + 45) { if (this.ft > this.trial.ft * 0.88) { this.keepQ = true; this.newQ = this.trial.q; if (this.blink < 0) this.blink = t; } this.trial = null; } // fewer pixels did not help: the phone is holding the rate itself (low power), so give the picture back
      else if (!this.trial && !this.keepQ && this.newQ == null && this.slow > 14 && e.q > 0.55 && this.ph === 'look' && this.blink < 0) { this.trial = { ft: this.ft, q: e.q, n: this.nf + 20 }; this.newQ = e.q * 0.76; this.blink = t; this.slow = 0; } } }
    if (this.ph === 'open') { const quick = this.go || this.fast; if (quick && !this.quick) { this.quick = true; this.from = this.O; this.q0 = t; } this.O = quick ? mx(this.from, 1, sm(rm(t - this.q0, 0, this.fast ? 0.40 : 0.30))) : seg(q, O_SLOW); if (this.O >= 0.999) { this.phase('look'); q = 0; } }
    if (this.ph === 'look') { const auto = (q > (this.fast ? 0.12 : 1.65) && this.ready && this.full && !P.down && t - this.fullAt > (this.fast ? 0.1 : 0.62)) || (this.may && P.down && this.hold.x > 0.93 && t - this.downAt > 1.5) || abs > this.cap - 1.25; if (this.go || (this.tapped >= 0 && t - this.tapped > 0.27) || auto) { this.thru = this.ready; /* the desert stands behind the glass: the pupil opens on to it. If it does not yet, there is a moment of black instead */ this.dur = (this.go || this.fast || this.tapped >= 0 ? 0.72 : 0.92) + (this.thru ? 0.55 : 0); this.D0 = this.D || 7; this.pu0 = this.pu.x; this.phase('dive'); q = 0; this.post({ k: 'dive', thru: this.thru, dur: this.dur }); } }
    if (this.ph === 'dive' && this.thru) { if (!this.in && q >= this.dur * 0.27) { this.in = true; this.post({ k: 'enter' }); } if (q >= this.dur) return false; }
    if (this.ph === 'dive' && q >= this.dur) { this.phase('black'); q = 0; e.empty(); }
    if (this.ph === 'black') { if (q >= 0.12 && (this.ready || abs > this.cap)) { this.phase('out'); q = 0; this.post({ k: 'enter' }); } else { const l = sm(rm(q, 0.22, 0.6)); e.curtain(0, l, t); this.ln = l; return true; } }
    if (this.ph === 'out') { const d = this.go || this.fast ? 0.62 : 0.80, k = rm(q, 0, d); e.curtain(k * k * (1.9 - 0.9 * k), (this.ln || 0) * (1 - rm(k, 0, 0.3)), t); return k < 1; }
    /* what it feels: rings on the water, the count, a finger that stays, a finger that startles */
    for (let i = 0; i < 16; i += 4) if (this.rp[i + 3]) { this.rp[i + 2] += dt; if (this.rp[i + 2] > 2.4) this.rp[i + 3] = 0; } this.wt += dt; { const w = this.want * 100, c = this.cnt || 0; // the count never stands still for long: it runs to what is really there, then creeps, and waits short of the next chapter
      this.cnt = this.want >= 1 ? Math.min(100, c + dt * Math.max(60, (100 - c) * 7)) : Math.min(99, c + dt * (c < w ? 4 + (w - c) * 2.6 : c < w + 5 ? 1.1 : 0)); } const ld = this.cnt / 100; if (t - P.at > 0.12) this.sp = (this.sp || 0) * Math.exp(-dt * 9);
    const hold = this.hold.to(P.down && t - this.downAt > 0.20 && this.ph !== 'open' ? 1 : 0, dt, P.down ? 3.6 : 7), al = this.al.to(cl(((this.sp || 0) - 4) / 9), dt, (this.sp || 0) > 4 ? 13 : 4);
    /* where it looks */
    const live = P.on && t - P.at < 1.6 || P.down; let tx = 0, ty = 0; if (live) { tx = P.x; ty = P.y; } else if (this.ph === 'look') { let i = 0; const w = q > 3.9 ? 1.5 + ((q - 1.5) % 2.4) : q; while (i < LOOK.length - 1 && w >= LOOK[i + 1][0]) i++; tx = LOOK[i][1]; ty = LOOK[i][2]; } else if (this.ph === 'open') { tx = LOOK[0][1]; ty = LOOK[0][2]; }
    const m = this.mic; if (t > m[2]) { const r = (n) => (Math.abs(Math.sin(t * 91.7 + n) * 43758.5) % 1) - 0.5; m[0] = r(1) * 0.007; m[1] = r(2) * 0.005; m[2] = t + 0.22 + 0.7 * (r(3) + 0.5); }
    const dv = this.ph === 'dive' ? q / this.dur : 0, still = 1 - sm(rm(dv, 0, this.thru ? 0.16 : 0.35)); const gw = dv > 0 && this.thru ? 24 : live ? 15 : this.ph === 'open' ? 34 : 17, gx = this.gx.to((tx * 0.29 + m[0] + 0.004 * Math.sin(t * 1.7)) * still, dt, gw), gy = this.gy.to((ty * 0.23 + m[1]) * still, dt, gw); // it follows a finger the way eyes follow things: smoothly
    /* the lamp in the visitor's hand */
    const lx = this.px.to(live ? P.x * hh * a : 0.5, dt, live ? 30 : 5), ly = this.py.to(live ? P.y * hh : -0.4, dt, live ? 30 : 5), lw = this.lw.to(live ? 1 : 0.16, dt), ls = this.ls.to(live ? 1 : 0, dt);
    /* the pupil: small in the light, wide when it finds you */
    if (this.blink >= 0 && t - this.blink > 0.12) this.surge = Math.max(this.surge, 0.16); this.surge *= Math.exp(-dt * 1.6); this.squint = (this.squint || 0) * Math.exp(-dt * 5); this.sqv = (this.sqv || 0) + (this.squint - (this.sqv || 0)) * (1 - Math.exp(-dt * 16)); const near = Math.hypot(lx - gx * 1.7, ly - gy * 1.7); let pt = live ? 0.22 + 0.22 * sm(rm(near, 0.1, 1.5)) : this.ph === 'open' ? (this.O > 0.5 ? 0.33 : 0.56) : q > 1.42 ? 0.47 : 0.36; pt += this.surge + 0.006 * Math.sin(t * 2.3) + 0.004 * Math.sin(t * 5.1); pt += 0.20 * hold - 0.10 * al + (this.wt < 0.5 ? 0.035 * this.wk : 0); if (this.e.tex.tN) pt = Math.max(pt + 0.03, 0.455); const glare = this.sq.to(live && near < 0.75 ? (1 - near / 0.75) * (1 - hold) : 0, dt); let pu = this.pu.to(pt, dt, pt < this.pu.x ? 13 : 7);
    /* blink */
    let b = (this.sqv || 0) * 0.55; if (this.blink >= 0) { const w = t - this.blink; b = w < 0.12 ? mx(b, 1, sm(w / 0.12)) : 1 - sm(rm(w, 0.17, 0.40)); if (this.newQ != null && w >= 0.115) { e.q = this.newQ; this.newQ = null; e.size(e.cw, e.ch); } if (w > 0.40) this.blink = -1; }
    const s = this.pose({ O: this.O, b, gx, gy, lx, ly, lw, ls, pu, dv, hold, al, glare, D: (7.15 - 0.35 * sm(rm(t, 0.3, 3.5))) * (1 - 0.30 * sm(cl(hold))) }); s.rp = this.rp; { // the one picture: small in the pupil and moving with it, then growing until its edges are the edges of the screen. From there the lens of the page goes on (page.js), at the speed it has here
      if (e.tex.tW) this.pk = Math.min(1, (this.pk || 0) + dt / 0.9); s.pk = sm(this.pk || 0); const near = Math.max(1, 6.8 / Math.max(1, dv > 0 ? this.D0 : s.D)), c0 = this.c0 = dv > 0 && this.c0 ? this.c0 : 0.72 * near, end = 0.38, x = dv / end, L0 = Math.log(1 / c0), c = c0 * Math.exp(L0 * x * x), f = 0.9 * (1 - sm(rm(dv, 0, 0.22)));
      s.wm = [Math.min(1, c), 1.68 * Math.sin(gx) * Math.cos(gy) / hh / a * 0.5 * f, 1.68 * Math.sin(gy) / hh * 0.5 * f]; if (dv > 0 && this.thru && !this.wide1) { this.wide1 = c >= 1; this.post({ k: 'z', c, v: 2 * L0 * Math.max(x, 0.2) / end / this.dur }); } }
    s.load = ld; s.num = this.cnt; this.as = this.O > 0.5 ? Math.min(1, (this.as || 0) + dt / (this.fast ? 0.5 : 1.0)) : 0; s.solid = sm(this.as) * (1 - sm(rm(dv, 0.0, this.thru ? 0.24 : 0.38))); s.wx = -0.1 + this.wt * 2.1; s.wa = this.wk * Math.exp(-this.wt * 2.4) * rm(this.wt, 0, 0.06); this.D = this.ph === 'dive' ? this.D : s.D; if (hold > 0.05 || !live || P.down || !this.lb) this.lb = t; if (this.blink < 0 && this.ph === 'look' && t - this.lb > 5.5) { this.blink = t; this.lb = t; } /* it blinks only at somebody who has kept it company for a while, never at the first touch */ e.draw(s); return true;
  }
  // every number the shader needs, from a handful of human ones; the stills are made with this too
  pose({ O = 1, b = 0, gx = 0, gy = 0, lx = 0.5, ly = -0.4, lw = 0.16, ls = 0, pu = 0.38, dv = 0, D = 7, hold = 0, al = 0, glare = 0, t = this.t }) {
    const s = { t, gx, gy, lx, ly, lw, ls, pup: pu, D }; const oU = 0.93 + gy * 0.85 + 0.12 * al + 0.10 * hold - 0.17 * glare, oL = -1.02 + gy * 0.40 - 0.07 * al - 0.06 * hold + 0.20 * glare; const h = sm(cl(hold)); s.dive = 0.85 * h; s.sw = 0.9 * h; s.wide = 0.5 * h; s.yU = oU * O; s.yL = oL * O; s.yU = mx(s.yU, -0.70, b); s.yL = mx(s.yL, -0.62, b); s.shut = 1 - sm(rm(O, 0.02, 0.55)); s.line = 1 - sm(rm(O, 0.10, 0.62)); s.expo = mx(0.45, 1, sm(rm(O, 0.15, 1))) * (1 - 0.35 * b); s.rot = 0.018 * Math.sin(t * 0.7);
    if (dv > 0) { const D0 = this.D0 || D; const open = sm(rm(dv, 0, 0.42)); s.pup = mx(this.pu0 || pu, 0.74, open); const k = rm(dv, 0.10, 1), z = Math.pow(k, 1.75); s.D = mx(D0, -2.6, 0.35 * k * k + 0.65 * Math.pow(k, 1.05 + 0.5 * (1 - k))); s.D = mx(D0, -2.6, z * 0.25 + 0.75 * (1 - Math.pow(1 - k, 1.7)) * sm(rm(k, 0, 0.45)));
      s.inn = 1 - rm(s.D, 0.62, 1.5); s.wide = Math.max(s.wide, sm(rm(dv, 0.1, 0.6))); s.dive = Math.max(s.dive, this.thru && this.e.tex.tW ? sm(rm(dv, 0.05, 0.26)) : sm(rm(dv, 0.12, 0.4))); s.rot += 0.30 * k * k; s.lw *= 1 - 0.6 * s.dive; s.black = this.thru ? 0 : sm(rm(dv, 0.86, 0.985)); s.gate = this.thru ? sm(this.e.tex.tW ? rm(dv, 0.23, 0.33) : rm(dv, 0.40, 0.62)) : 0; s.skin = this.thru ? sm(rm(dv, 0.05, 0.22)) : 0; if (this.thru) s.sw = Math.max(s.sw, sm(rm(dv, 0.16, 0.36))); s.sw = Math.max(s.sw, sm(rm(dv, 0.35, 0.82))); }
    return s;
  }
}

/* ---------------------------------------------------------------- inside a worker: nothing the page does while it loads can make the eye stutter */
if (typeof window === 'undefined' && typeof self !== 'undefined' && typeof self.postMessage === 'function') {
  let eye = null, show = null, early = null, pic = null; const wait = []; const raf = self.requestAnimationFrame ? (f) => self.requestAnimationFrame(f) : (f) => setTimeout(() => f(performance.now()), 16);
  self.onmessage = async ({ data: m }) => { try {
    if (m.k === 'start') { eye = new Eye(m.cv, m); if (early) eye.digits(early); if (pic) eye.still(pic); eye.size(m.w, m.h); for (const p of eye.load()) { self.postMessage({ k: 'p', p }); await new Promise((r) => setTimeout(r)); } }
    else if (m.k === 'play') { eye.onlost = () => { show = null; self.postMessage({ k: 'err', m: 'lost' }); }; show = new Show(eye, { ...m, post: (x) => self.postMessage(x) }); wait.splice(0).forEach((x) => show.input(x)); let last = performance.now(), first = true; const tick = (now) => { if (!show) return; try { const ms = now - last; last = now; const on = show.step(cl(ms / 1000, 0.001, 0.05), ms); if (first) { first = false; self.postMessage({ k: 'first' }); } if (on) raf(tick); else { eye.free(); self.postMessage({ k: 'end' }); } } catch (e) { self.postMessage({ k: 'err', m: String(e) }); } }; raf(tick); }
    else if (m.k === 'size') eye && eye.size(m.w, m.h); else if (m.k === 'num') { if (eye) eye.digits(m); else early = m; self.postMessage({ k: 'num' }); } else if (m.k === 'still') { if (eye) eye.still(m); else pic = m; } else if (show) show.input(m); else wait.push(m);
  } catch (e) { self.postMessage({ k: 'err', m: String(e) }); } };
}
