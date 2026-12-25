// Absolute: a sheet of exactly 100 stone cells. They lie flush with a wet plaza, then are marked one after another
// and become a city of lit towers around the camera.
// World: 10 files along x (a slightly wider avenue in the middle), 10 ranks along z. Rank 0 is at +z. Marking runs rank by rank.
const PITCH = 4, AVE = 0.6, HW = 1.42, N = 10, G = 12, SKIN = 0.05;
const cx = (i) => (i - 4.5) * PITCH + (i >= 5 ? AVE : -AVE), cz = (j) => 18 - PITCH * j;
const rnd = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

// Results vary: a bell of ordinary heights, a few stars, taller along the avenue and towards the back left.
const HEIGHT = Array.from({ length: N * N }, (_, k) => {
  const i = k % N, j = (k / N) | 0; const a = rnd(k + 1), b = rnd(k + 57), c = rnd(k + 131);
  let h = 3.2 + 6.2 * (a * 0.55 + b * 0.45) + 2.6 * (j / 9) + 1.6 * (1 - i / 9);
  if (i === 4 || i === 5) h += 2.2; if (c > 0.88) h += 5.2; else if (c < 0.12 && i !== 4 && i !== 5) h *= 0.55; if (i > 6 && j < 3) h *= 0.8;
  return h;
});
const START = 0.03, SPAN = 0.585;
const DUR = HEIGHT.map((h) => Math.min(0.155, 0.095 + h * 0.0048));

// natural cubic spline through [s, ...channels]: second derivative is continuous, so the flight has no kinks
function spline(keys) {
  const n = keys.length, C = keys[0].length - 1, x = keys.map((k) => k[0]), M = [];
  for (let c = 1; c <= C; c++) {
    const y = keys.map((k) => k[c]), a = new Float64Array(n), b = new Float64Array(n), m = new Float64Array(n);
    for (let i = 1; i < n - 1; i++) { const h0 = x[i] - x[i - 1], h1 = x[i + 1] - x[i], p = 2 * (h0 + h1) - h0 * a[i - 1]; a[i] = h1 / p; b[i] = (6 * ((y[i + 1] - y[i]) / h1 - (y[i] - y[i - 1]) / h0) - h0 * b[i - 1]) / p; }
    for (let i = n - 2; i > 0; i--) m[i] = b[i] - a[i] * m[i + 1];
    M.push({ y, m });
  }
  return (s, out) => {
    let i = 0; while (i < n - 2 && s > x[i + 1]) i++; const h = x[i + 1] - x[i], B = (s - x[i]) / h, A = 1 - B, k = h * h / 6;
    for (let c = 0; c < C; c++) { const { y, m } = M[c]; out[c] = A * y[i] + B * y[i + 1] + ((A * A * A - A) * m[i] + (B * B * B - B) * m[i + 1]) * k; }
    return out;
  };
}
// s, x, y, z, yaw, pitch, roll (degrees), fov. Yaw 90 looking straight down puts cell 1 at the top left, like a sheet.
const PATH = {
  phone: [
    [-1, 3.4, 76, -5, 152, -85, 4, 60], [-0.55, 5, 66.5, -2, 124, -87, 2, 60], [-0.25, 6.4, 62, -0.2, 101, -88, 0, 60], [0, 6.4, 56, 1.8, 80, -84, 0, 60], [0.14, 5.2, 40.5, 8.5, 60, -73, -2, 61], [0.27, 3.0, 20, 17, 37, -51, -4, 64],
    [0.38, 1.0, 7.4, 13.5, 18, -28, -4, 67], [0.49, 0.3, 2.8, 4.4, 5.5, -6, 0, 69], [0.585, 0, 3.4, -2.4, 0, 1, 2, 69], [0.68, 0.4, 9.4, -4.4, 3, -14, 1, 66],
    [0.78, 4.6, 20.4, 5, 11, -32, -2, 63], [0.89, 15.5, 34.5, 26, 21, -42, -2, 60], [1, 25.6, 42.5, 43.5, 27.5, -43, 0, 60], [1.2, 24.5, 38, 43, 27.5, -42.5, 1, 60], [1.45, 11, 24, 26.5, 17, -45, 3, 61], [1.62, 6.2, 14.8, 16, 7, -49, 3, 64], [1.8, 4.7, 7.8, 9.4, 1.6, -49, 1, 67], [2, 4.6, 3, 4, 0, -46, 0, 70],
  ],
  desk: [
    [-1, 5, 80, -14, 150, -82, 4, 42], [-0.55, 2.4, 71, -9, 122, -86, 2, 42], [-0.25, 0.6, 64, -7.2, 101, -88, 0, 42], [0, 0.4, 56, -4.6, 80, -84, 0, 42], [0.14, 2.0, 39.5, 4.5, 60, -72, -2, 44], [0.27, 2.0, 18.5, 16, 37, -49, -4, 47],
    [0.38, 0.8, 6.8, 13.5, 18, -26, -4, 51], [0.49, 0.3, 2.7, 4.4, 5.5, -6, 0, 53], [0.585, 0, 3.2, -2.4, 0, 0, 2, 53], [0.68, 0.4, 9.2, -4.4, 3, -14, 1, 51],
    [0.78, 4.2, 17.6, 4, 10, -29, -2, 48], [0.89, 13.6, 25.6, 20.5, 18, -34, -1, 44], [1, 21.8, 28.6, 32.6, 24, -32, 0, 42], [1.2, 22, 26.6, 33.4, 24.5, -30.5, 1, 42], [1.45, 11, 20, 26, 16, -37, 4, 46], [1.62, 5.8, 13.2, 16.4, 6.5, -43, 3, 50], [1.8, 4.7, 7.2, 9.7, 1.6, -43.5, 1.5, 54], [2, 4.6, 3, 4, 0, -40, 0, 58],
  ],
};

const COMMON = `
uniform sampler2D grid, stone; uniform vec3 uLamp, uMoon; uniform float uLampK, uT;
const float P=4., A=.6, HW=1.42; const vec3 SOD=vec3(1.,.44,.125), HOT=vec3(1.,.60,.25), MOONC=vec3(.42,.55,.85);
ivec2 cellOf(vec2 p){ int i=p.x>0.?max(5,int(floor((p.x-A)/P))+5):min(4,int(floor((p.x+A)/P))+5); return ivec2(i,int(floor((20.-p.y)/P))); }
vec2 mid(ivec2 c){ return vec2((float(c.x)-4.5)*P+(c.x>=5?A:-A),18.-P*float(c.y)); }
vec4 T(ivec2 c){ return texelFetch(grid,clamp(c+1,ivec2(0),ivec2(11)),0); }        // top, light, full height, seam
vec2 span(vec4 g){ return vec2(max(g.x-g.z+.55,.12),g.x-1.05); }                     // where its slots run
float soft(vec2 p){ return texture(grid,vec2((p.x-sign(p.x)*min(abs(p.x),A))/P+6.,(20.-p.y)/P+1.)/12.).y; }
vec3 sky(vec3 d,float full){ float h=max(d.y,0.), m=max(dot(d,uMoon),0.); vec3 c=mix(vec3(.010,.014,.026),vec3(.003,.004,.008),smoothstep(0.,.45,h));
  c+=MOONC*(.016*pow(m,5.)+.050*pow(m,36.)+.20*pow(m,420.));
  if(full>.5){ vec2 q=d.xz/(h+.22); float cl=texture(stone,q*.055+vec2(uT*.0012,0.)).x*.65+texture(stone,q*.17-vec2(0.,uT*.002)).w*.35; float w=smoothstep(.40,.72,cl); c*=.65+.9*w; c+=MOONC*w*(.012+.05*pow(m,6.))*smoothstep(.02,.3,h); }
  return c; }
uniform vec4 uPool, uGl; vec2 glint(vec3 w,vec3 n,vec3 V,float s){ vec3 l=normalize(uGl.xyz-w), r=reflect(-V,n); vec3 d=r-l; float a=length(d); float m=texture(stone,d.xz*.9+.31).x*.7+texture(stone,d.xz*2.6+.6).w*.3; return uGl.w*vec2((1.-smoothstep(.105-s,.105+s,a))*(.12+1.25*smoothstep(.25,.75,m)),exp(-a*7.)+.35*exp(-a*2.6)); } float pool(vec2 p){ vec2 d=(p-uPool.xy)/uPool.z; float n=texture(stone,p*.012+.2).x*.9+texture(stone,p*.03).w*.5; return mix(1.,.16+2.7*smoothstep(1.35,.15,length(d)+(n-.7)*.8),uPool.w); }
float line(vec3 w,vec3 n,vec2 s,vec2 sn,vec2 y){ vec2 d=s-w.xz; float r=max(length(d),.12); d/=r; float c=max(dot(n.xz,d),0.)*(.25+.75*max(dot(sn,-d),0.)); return c/r*max(0.,atan((y.y-w.y)/r)-atan((y.x-w.y)/r)); }
float flatl(vec3 w,vec2 s,vec2 sn,vec2 y){ vec2 d=s-w.xz; float r=max(length(d),.10); d/=r; float a=max(y.x-w.y,0.), b=max(y.y-w.y,0.); return max(dot(sn,-d),0.)*max(0.,1./sqrt(r*r+a*a)-1./sqrt(r*r+b*b)); }
vec3 lampOn(vec3 w,vec3 n,vec3 V,float gl){ vec3 l=uLamp-w; float d2=dot(l,l); l/=sqrt(d2); return vec3(1.,.70,.42)*uLampK*(max(dot(n,l),0.)*5.+gl*pow(max(dot(n,normalize(l+V)),0.),60.)*9.)/(.7+d2); }
vec3 air(vec3 col,vec3 w){ vec3 d=w-cameraPosition; float D=length(d); d/=D; float a=max(min(w.y,cameraPosition.y),0.), b=max(max(w.y,cameraPosition.y),0.)+.01; float k=.11; float o=D*(exp(-k*a)-exp(-k*b))/(k*(b-a)); float f=1.-exp(-o*.012);
  vec3 q=w-d*min(D*.45,14.); float g=soft(w.xz)*.6+soft(q.xz)*.4; vec3 fc=sky(normalize(vec3(d.x,max(d.y,.02),d.z)),0.)*1.1+SOD*g*.040*exp(-max(w.y,0.)*.10); return mix(col,fc,f); }`;

const VTX = `in float part; in vec4 cell; uniform sampler2D grid; out vec3 w,n,l; out float up; flat out vec4 g; flat out vec4 id; flat out float seed; out float pt;
void main(){ g=texelFetch(grid,ivec2(cell.xy)+1,0); id=cell; float dy=position.y<-50.?-(g.z+1.):position.y; vec2 c=vec2((cell.x-4.5)*4.+(cell.x>4.5?.6:-.6),18.-4.*cell.y);
  l=vec3(position.x,dy,position.z); up=-dy; w=vec3(c.x+position.x,g.x+dy,c.y+position.z); n=normal; pt=part; seed=cell.z; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`;

const FRAG = `precision highp float; precision highp int; in vec3 w,n,l; in float up,pt; flat in vec4 g,id; flat in float seed; out vec4 o; ${COMMON}
float hh(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
void main(){
  vec3 N=normalize(n), V=normalize(cameraPosition-w); float D=distance(cameraPosition,w); ivec2 c=ivec2(id.xy); vec2 m=mid(c); bool roof=N.y>.6;
  bool fx=abs(l.x)>abs(l.z); float u=fx?l.z:l.x, sg=fx?sign(l.x):sign(l.z); ivec2 dir=fx?ivec2(int(sg),0):ivec2(0,-int(sg)); vec3 F=fx?vec3(sg,0,0):vec3(0,0,sg);
  vec2 suv=roof?l.xz*.21+id.zw*7.:vec2(u*.21+id.w*5.+sg*.3+(fx?.5:0.),up*.13+id.z*9.); vec4 st=texture(stone,suv), sf=texture(stone,suv*4.3);
  vec3 alb=mix(vec3(.082,.083,.090),vec3(.135,.131,.132),st.x)*(.78+.44*sf.y); { float nr=1.-smoothstep(4.,14.,D); vec4 s3=texture(stone,suv*17.3); alb*=1.+(s3.y-.5)*.7*nr+(s3.x-.5)*.35*nr; } if(roof) alb*=(.72+.62*id.z)*mix(.70,1.45,smoothstep(.1,.95,st.x*.6+texture(stone,suv*1.9+.4).x*.4)); alb*=1.-.16*smoothstep(.75,1.,st.z); float gloss=.35+.65*smoothstep(.35,.7,st.w); vec2 pj=vec2((u+HW)/.71,up/1.24); vec4 pn=vec4(.5); if(!roof){ vec2 pi=floor(pj); pn=vec4(hh(pi+id.xy*9.+sg*3.),hh(pi*1.7+id.yx*5.+4.),hh(pi*2.3+id.xy*3.+8.+sg),0.); alb*=.80+.40*pn.x; gloss=clamp(gloss+pn.y*.5-.2,.2,1.1); }
  vec3 c0=vec3(0.); float ao=1.;
  float lit=g.y; vec2 sp=span(g);
  // seams: floor plates and one vertical joint; fade out before they alias
  float px=fwidth(up)+1e-4; vec2 dl=fwidth(l.xz)+1e-4; float pu=fx?dl.y:dl.x;
  if(!roof){ float q=abs(fract(up/2.48)-.5)*2.48; float s1=(1.-smoothstep(.006,.014+px,1.24-q))*clamp(.05/px,0.,1.); vec2 pe=abs(fract(pj)-.5)*vec2(.71,1.24); float s2=max((1.-smoothstep(.002,.007+pu,.355-pe.x))*clamp(.02/pu,0.,1.),(1.-smoothstep(.002,.007+px,.62-pe.y))*clamp(.02/px,0.,1.)); if(pt<.5&&up>.7) alb*=1.-max(.6*min(s1,1.),.5*s2); }
  else { float r=max(abs(l.x),abs(l.z)); float q=abs(r-1.12); float pr=fwidth(r)+1e-4; alb*=1.-.55*(1.-smoothstep(.008,.02+pr,q))*clamp(.05/pr,0.,1.); }
  if(roof) N=normalize(N+vec3(id.z-.5,0.,id.w-.5)*.10*step(.95,N.y)); vec3 Ns=normalize(N+(roof?vec3(st.x-.5,0.,st.w-.5)*.035+(sf.y-.5)*.012:(vec3(sf.y,sf.x,sf.w)-.5)*.035*max(dot(N,V),.12))); if(!roof) Ns=normalize(Ns+(fx?vec3(0.,pn.x-.5,pn.z-.5):vec3(pn.z-.5,pn.x-.5,0.))*.024*max(dot(N,V),0.)); vec3 R=reflect(-V,Ns); float fr=.055+.50*pow(1.-max(dot(N,V),0.),5.);
  float mv=1.; vec3 warm=vec3(0.), spec=vec3(0.);
  if(roof){
    // taller neighbours pour light on this roof, and shade it from the moon
    float e=0.; for(int k=0;k<4;k++){ ivec2 d=ivec2(k==0?1:k==1?-1:0,k==2?1:k==3?-1:0); vec4 t=T(c+d); vec2 dw=vec2(float(d.x),-float(d.y)); vec2 s=mid(c+d)-dw*HW; e+=t.y*(flatl(w,s,-dw,span(t))*1.25); float hy=t.x-.52-w.y; vec2 dd=abs((s-w.xz)*dw); float r=dd.x+dd.y+.1; e+=t.y*step(0.,hy)*.55*hy/(r*r+hy*hy); }
    warm+=SOD*e*1.5; vec2 ms=-uMoon.xz/uMoon.y; ivec2 cu=ivec2(0,1); for(int k=1;k<4;k++){ vec4 t=T(c+cu*k); float dz=float(k)*P-HW+l.z; mv*=1.-smoothstep(-.3,.5,t.x-w.y-dz*uMoon.y/length(uMoon.xz)); }
    spec+=sky(R,1.)*fr*(.6+gloss*2.6)*(.35+.65*mv); spec+=vec3(.62,.76,1.)*dot(glint(w,Ns,V,.035),vec2(.46,.15))*(.3+gloss*.8)*step(.95,N.y+.1); spec+=MOONC*pow(max(dot(N,normalize(V+uMoon)),0.),26.)*.55*gloss*mv*pool(w.xz);
  } else {
    ivec2 oc=c+dir, tn=fx?ivec2(0,1):ivec2(1,0); float gap=1.16; if(fx&&((c.x==4&&sg>0.)||(c.x==5&&sg<0.))) gap+=1.2;
    for(int k=-1;k<2;k++){ ivec2 d=oc+tn*k; vec4 t=T(d); if(t.y>.001){ vec2 s=mid(d)-F.xz*HW; warm+=SOD*t.y*line(w,N,s,-F.xz,span(t))*.62; if(k==0){ float yy=w.y-t.x+.52; warm+=SOD*t.y*gap/(gap*gap+yy*yy)*.42; } } }
    // honed stone mirrors the slots across the street as long soft streaks
    float rn=dot(R,F); vec4 ot=T(oc); float seeSky=1.;
    if(rn>.02){ float tt=gap/rn; vec3 h=w+R*tt; ivec2 hc=cellOf(h.xz+F.xz*.4); vec4 t=T(hc); vec2 hm=mid(hc); float la=fx?h.z-hm.y:h.x-hm.x; float sig=.11+.15*tt*(1.1-gloss*.4); vec2 y=span(t);
      float wy=smoothstep(y.x-sig*2.,y.x+sig,h.y)*(1.-smoothstep(y.y-sig,y.y+sig*2.,h.y)); float yc=(h.y-t.x+.52)/(sig*1.4);
      float s=exp(-la*la/(sig*sig))*wy*.10/sig+exp(-yc*yc)*.10/sig*step(abs(la),HW+.2); spec+=HOT*t.y*s*smoothstep(-.6,.5,h.y)*exp(-tt*.10)*fr*(5.+gloss*7.); seeSky=smoothstep(t.x-.4,t.x+.4,h.y); }
    spec+=sky(R,1.)*fr*(.5+gloss*1.6)*seeSky;
    float el=uMoon.y/max(.05,abs(dot(uMoon,F))); mv=smoothstep(-1.,1.,w.y-(ot.x-gap*el)); if(ot.z<.1) mv=1.;
    // contact and canyon occlusion
    ao=1.-.62*exp(-max(w.y,0.)*1.9); ao*=mix(1.,.45+.55*smoothstep(-6.,1.,w.y-ot.x),step(.1,ot.z));
    // own light: the slot under the cap washes down the shaft, the vertical slot grazes its lips
    if(pt<.5){ float dn=up-.62; warm+=SOD*lit*(.55*exp(-dn*2.2)+.28*exp(-dn*.55))*1.15; }
  }
  warm*=.34; vec3 moon=MOONC*1.9*max(dot(N,uMoon),0.)*mv*pool(w.xz); vec3 amb=vec3(.020,.026,.042)*(.55+.45*N.y)+SOD*.012*soft(w.xz);
  vec3 emi=vec3(0.);
  if(pt>.5&&pt<1.5){ float hx=1.-.35*smoothstep(1.0,1.36,abs(u)); emi=HOT*lit*4.0*hx; alb*=.4; }
  else if(pt<.5&&!roof){
    // vertical slot, cut into the stone: parallax gives it depth when it passes the lens
    float sw=.068+.018*step(.6,seed), two=step(.86,seed), off=two*.42; float us=two>.5?abs(u)-off:u; float vt=dot(-V,fx?vec3(0,0,1):vec3(1,0,0)), vn=max(dot(V,F),.08);
    float ins=1.-smoothstep(sw-pu*.6,sw+pu*.6,abs(us)); float ys=w.y; float yr=smoothstep(sp.x-px,sp.x+px,ys)*(1.-smoothstep(sp.y-px,sp.y+px,ys)); ins*=yr;
    float back=us*(two>.5?sign(u):1.)+vt/vn*.10; float core=1.-smoothstep(sw*.2,sw*1.15,abs(back)); core=mix(core,.8,clamp(pu/.05,0.,1.)); float wide=max(1.,sw*1.0/pu);
    float fill=smoothstep(0.,.12,lit); emi+=ins*HOT*lit*(.62+3.9*core)*fill; alb*=1.-ins*.9;
    float dd=max(abs(us)-sw,0.); float yd=max(max(sp.x-ys,ys-sp.y),0.); warm+=SOD*lit*(2.3*exp(-dd*9.-yd*6.)+.44*exp(-dd*2.6-yd*2.));
    float lip=smoothstep(sw+.035,sw+.012,abs(us))*(1.-ins)*yr; warm+=SOD*lit*lip*1.8;
    // windows: a few people working late
    vec2 wc=vec2(u/.1183,up/.31); vec2 wi=floor(wc), wf=fract(wc)-.5; vec2 wp=wf+vec2(vt,V.y)/vn*vec2(.24,.10); float hw=hh(wi+id.xy*17.+vec2(fx?31.:7.,sg*13.)); vec2 wa=vec2(pu/.1183,px/.31)*.7+.01; float win=smoothstep(.28+wa.x,.28-wa.x,abs(wf.x))*smoothstep(.27+wa.y,.27-wa.y,abs(wf.y)); float room=smoothstep(.40,.10,abs(wp.x))*mix(.55,1.35,smoothstep(.35,-.3,wp.y)); float show=step(.24,abs(us))*step(abs(u),.93)*step(1.7,up)*step(.4,w.y)*clamp(2.2-pu/.018,0.,1.);
    float bay=step(.45,hh(vec2(floor(up/2.48),id.x*3.+id.y*11.+sg))); alb*=1.-.82*win*show; spec*=1.-.5*win*show; emi+=win*room*show*bay*step(.88,hw)*lit*mix(vec3(1.,.72,.42),vec3(.65,.78,1.),step(.985,hw))*(.35+1.3*fract(hw*91.));
  }
  if(pt>1.5){ float e=clamp(1.-(up-.0)/.42,0.,1.); if(!roof) warm+=SOD*lit*.10*(1.-e); }
  float edge=clamp(1.-max(abs(n.x),max(abs(n.y),abs(n.z))),0.,.3)/.3, ef=clamp(.045/max(dl.x,dl.y),0.,1.); ef*=ef; if(!roof) spec*=mix(1.,ef,smoothstep(0.,.15,edge)); edge*=ef; spec+=(MOONC*.10*(.3+.7*mv)*max(dot(normalize(N+V*.4),uMoon),.12)+warm*.10)*edge*2.;
  vec3 col=alb*(moon+amb+warm)*ao+spec*mix(1.,ao,.6)+emi; col+=alb*lampOn(w,N,V,gloss);
  o=vec4(max(air(col,w),0.),1.); }`;

const FLOOR = `precision highp float; precision highp int; in vec4 c; in vec3 w; out vec4 o; uniform sampler2D map; ${COMMON}
void main(){ vec3 V=cameraPosition-w; float D=length(V); V/=D; vec2 p=w.xz; vec4 a=texture(stone,p*.031), b=texture(stone,p*.13+.37), r1=texture(stone,p*.09+vec2(uT*.006,-uT*.004)), r2=texture(stone,p*.23-vec2(uT*.005,uT*.007));
  float wet=smoothstep(.34,.62,a.x*.7+b.w*.3); vec2 n=(vec2(r1.y+r2.x,r1.x+r2.y)-1.)*.5; n*=mix(1.4,.5,wet);
  ivec2 ce=cellOf(p); bool inC=ce.x>=0&&ce.x<10&&ce.y>=0&&ce.y<10; float ao=1.; vec3 warm=vec3(0.), emi=vec3(0.);
  for(int k=0;k<4;k++){ vec2 off=vec2(k%2==0?-2.:2.,k<2?-2.:2.); ivec2 q=cellOf(clamp(p,vec2(-19.8,-19.2),vec2(19.8,19.2))+off); if(q.x<0||q.x>9||q.y<0||q.y>9) continue; vec4 t=T(q); vec2 m=mid(q), d=p-m; vec2 e=abs(d)-HW; float dist=length(max(e,0.)); float up=smoothstep(.1,1.5,t.x);
    ao*=1.-(.75*exp(-dist*1.6)+.0)*up; ao*=1.-.8*(1.-smoothstep(.03,.09,dist))*(1.-up);
    emi+=HOT*t.w*(3.2*exp(-dist*22.)+.10*exp(-dist*2.2));
    if(t.y>.001){ vec2 y=span(t); vec2 sx=vec2(sign(d.x),0.), sz=vec2(0.,sign(d.y)); float l=0.; if(e.x>0.) l+=flatl(w,m+sx*HW,sx,y); if(e.y>0.) l+=flatl(w,m+sz*HW,sz,y); warm+=SOD*t.y*l*1.5; } }
  // the ruled lines of the sheet, cut into the plaza and running out past the last cell
  vec2 g=vec2(p.x-sign(p.x)*A,p.y); vec2 gd=abs(fract(g/P+.5)-.5)*P; vec2 fw=fwidth(p)+1e-4; vec2 ln=(1.-smoothstep(vec2(.008),vec2(.018)+fw,gd))*clamp(.06/fw,0.,1.); if(abs(p.x)<A+.05) ln.x=0.; float rule=max(ln.x,ln.y)*exp(-max(length(max(abs(p)-20.,0.)),0.)*.05);
  vec2 q=c.xy/c.w; float graze=1.-V.y; q+=n*vec2(.022,.055)*(.35+graze)/(1.+D*.035); float lod=mix(3.6,1.5,wet); float st=.030*graze*mix(1.6,.6,wet);
  vec3 r=vec3(0.); float ws=0.; for(int k=0;k<5;k++){ float f=(float(k)-1.5)*st; float wt=k==1||k==2?1.:.55; r+=wt*textureLod(map,clamp(q+vec2(0.,f),.002,.998),lod+abs(float(k)-1.5)*.5).rgb; ws+=wt; } r/=ws;
  float F=.17+.83*pow(1.-clamp(V.y,0.,1.),4.); F*=mix(.55,1.25,wet);
  vec3 alb=mix(vec3(.035,.037,.043),vec3(.085,.084,.086),b.x)*mix(1.,.55,wet)*(1.-.6*rule);
  vec3 col=alb*(MOONC*.42*uMoon.y*pool(p)*mix(1.,.25,inC?smoothstep(0.,6.,soft(p)*6.):0.)+vec3(.02,.026,.042)+warm*.55)*ao+r*F*(1.-.6*rule)*mix(1.,ao,.5)+emi; col+=alb*2.*lampOn(w,vec3(0,1,0),V,wet*2.); col+=MOONC*.030*rule*(1.-graze); vec3 fn=normalize(vec3(n.x*.013,1.,n.y*.013)); col+=vec3(.62,.76,1.)*dot(glint(w,fn,V,.016),vec2(.50,.075))*(.35+.65*wet)*ao;
  o=vec4(max(air(col,w),0.),1.); }`;

function towerGeo(THREE) {
  // profile rings from the ground up: [y from the top, half width, normal y, part]
  const rings = [[-99, HW, 0, 0], [-0.68, HW, 0, 0], [-0.68, HW, 0.5, 0], [-0.58, HW - 0.06, 0.9, 0], [-0.58, HW - 0.075, 0, 1], [-0.42, HW - 0.075, 0, 1], [-0.42, HW - 0.05, -0.9, 2], [-0.38, HW, -0.4, 2], [-0.38, HW, 0, 2], [-0.07, HW, 0, 2], [-0.07, HW, 0.25, 2], [-0.02, HW - 0.02, 0.7, 2], [0, HW - 0.07, 0.97, 2]];
  const seg = 4, cr = 0.11, pos = [], nor = [], part = [], idx = []; const ring = (hw) => { const a = []; for (let k = 0; k < 4; k++) for (let i = 0; i <= seg; i++) { const t = (k + i / seg) * Math.PI / 2, sx = k === 0 || k === 3 ? 1 : -1, sz = k < 2 ? 1 : -1; a.push([sx * (hw - cr) + Math.cos(t) * cr, sz * (hw - cr) + Math.sin(t) * cr, Math.cos(t), Math.sin(t)]); } return a; };
  const K = 4 * (seg + 1);
  for (const [y, hw, ny, pt] of rings) { const h = Math.sqrt(1 - ny * ny); for (const [x, z, nx, nz] of ring(hw)) { pos.push(x, y, z); nor.push(nx * h, ny, nz * h); part.push(pt); } }
  for (let r = 0; r < rings.length - 1; r++) { if (rings[r][0] === rings[r + 1][0] && rings[r][1] === rings[r + 1][1]) continue; for (let i = 0; i < K; i++) { const a = r * K + i, b = r * K + ((i + 1) % K), c = a + K, d = b + K; idx.push(a, c, b, b, c, d); } }
  const base = pos.length / 3; for (const [x, z] of ring(HW - 0.07)) { pos.push(x, 0, z); nor.push(0, 1, 0); part.push(2); } pos.push(0, 0, 0); nor.push(0, 1, 0); part.push(2); for (let i = 0; i < K; i++) idx.push(base + K, base + ((i + 1) % K), base + i);
  const geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('part', new THREE.Float32BufferAttribute(part, 1)); geo.setIndex(idx);
  const cell = new Float32Array(400); for (let k = 0; k < 100; k++) { cell[k * 4] = k % N; cell[k * 4 + 1] = (k / N) | 0; cell[k * 4 + 2] = rnd(k + 301); cell[k * 4 + 3] = rnd(k + 401); } geo.setAttribute('cell', new THREE.InstancedBufferAttribute(cell, 4)); geo.instanceCount = 100;
  return geo;
}

// tileable stone: x broad mottling, y grain, z veins, w slow blotches (also used for clouds, puddles and ripples)
async function stoneTex(THREE, rest) {
  const S = 256, data = new Uint8Array(S * S * 4); let sd = 7; const lat = new Float32Array(4096); for (let i = 0; i < 4096; i++) { sd = (sd * 16807) % 2147483647; lat[i] = sd / 2147483647; }
  const nz = (x, y, p, o) => { const xi = Math.floor(x), yi = Math.floor(y); let fx = x - xi, fy = y - yi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); const x0 = xi % p, x1 = (xi + 1) % p, y0 = (yi % p) * 131 + o, y1 = ((yi + 1) % p) * 131 + o; const a = lat[(x0 + y0) & 4095], b = lat[(x1 + y0) & 4095], c = lat[(x0 + y1) & 4095], d = lat[(x1 + y1) & 4095]; return a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy; };
  const fbm = (u, v, p, oct, o) => { let a = 0.5, s = 0, t = 0; for (let i = 0; i < oct; i++) { s += a * nz(u * p, v * p, p, o + i * 53); t += a; a *= 0.5; p *= 2; } return s / t; };
  for (let y = 0; y < S; y++) { for (let x = 0; x < S; x++) { const u = x / S, v = y / S, k = (y * S + x) * 4; const b = fbm(u, v, 4, 5, 11), ve = 1 - Math.abs(fbm(u, v, 5, 4, 301) - 0.5) * 9; data[k] = Math.max(0, Math.min(255, (b - 0.5) * 380 + 128)); data[k + 1] = Math.max(0, Math.min(255, (fbm(u, v, 48, 2, 701) - 0.5) * 300 + 128)); data[k + 2] = Math.max(0, ve * 255); data[k + 3] = Math.max(0, Math.min(255, (fbm(u, v, 3, 3, 907) - 0.5) * 420 + 128)); } if ((y & 31) === 31) await rest(); }
  const t = new THREE.DataTexture(data, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

export default {
  id: 'blocks',
  async create({ THREE, phone, rest, reflector, remap, smooth, damp }) {
    const TAB = document.documentElement.classList.contains('tab'), isTall = (a) => (TAB ? a < 0.95 : phone); // tablets pick their framing by the shape of the frame, live
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 0.08, 420); camera.rotation.order = 'YXZ'; const pathM = spline(PATH.phone), pathD = spline(PATH.desk), C = new Float64Array(7), rad = Math.PI / 180;
    const half = new Uint16Array(G * G * 4), H16 = THREE.DataUtils.toHalfFloat; const grid = new THREE.DataTexture(half, G, G, THREE.RGBAFormat, THREE.HalfFloatType); grid.magFilter = grid.minFilter = THREE.LinearFilter; grid.needsUpdate = true;
    const stone = await stoneTex(THREE, rest);
    const U = { grid: { value: grid }, stone: { value: stone }, uLamp: { value: new THREE.Vector3(0, -50, 0) }, uLampK: { value: 0 }, uT: { value: 0 }, uPool: { value: new THREE.Vector4(0, 0, 18, 1) }, uGl: { value: new THREE.Vector4() }, uMoon: { value: new THREE.Vector3(0.03, 0.31, -1).normalize() } };
    const towers = new THREE.Mesh(towerGeo(THREE), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, vertexShader: VTX, fragmentShader: FRAG })); towers.frustumCulled = false; scene.add(towers);
    const floor = reflector({ y: 0, size: [420, 420], res: phone ? 0.5 : 0.6 });
    floor.mesh.material = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...U, map: floor.uniforms.map, m: floor.uniforms.m }, vertexShader: 'uniform mat4 m; out vec4 c; out vec3 w; void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; c=m*p; gl_Position=projectionMatrix*viewMatrix*p; }', fragmentShader: FLOOR }); scene.add(floor.mesh);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, side: THREE.BackSide, depthWrite: false, vertexShader: 'out vec3 w; void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }', fragmentShader: `precision highp float; precision highp int; in vec3 w; out vec4 o; ${COMMON}
      void main(){ vec3 d=normalize(w-cameraPosition); vec3 c=sky(d,1.); float a=acos(clamp(dot(d,uMoon),-1.,1.)); vec3 X=normalize(cross(vec3(0,1,0),uMoon)), Y=cross(uMoon,X); vec2 q=vec2(dot(d,X),dot(d,Y)); float R=.042; float px=fwidth(a)+1e-5; float disc=1.-smoothstep(R-px,R+px,a); float mar=texture(stone,q*2.6+.31).x*.7+texture(stone,q*7.+.6).w*.3; vec3 m=vec3(.74,.84,1.)*(.30+1.05*smoothstep(.2,.8,mar))*(1.-.35*pow(min(a/R,1.),4.)); float haze=smoothstep(.3,.75,texture(stone,vec2(d.x*.9,d.y*4.)+uT*.001).x); c=mix(c,m*(.75+.25*haze),disc); o=vec4(c,1.); }` }));
    // dust: one soft upright card per tower, only alive while that tower is breaking the ground
    const pg = new THREE.InstancedBufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); pg.setIndex([0, 1, 2, 0, 2, 3]); const puff = new THREE.InstancedBufferAttribute(new Float32Array(400), 4).setUsage(THREE.DynamicDrawUsage); pg.setAttribute('puff', puff); pg.instanceCount = 0;
    const dust = new THREE.Mesh(pg, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexShader: `in vec4 puff; out vec2 q; out vec3 w; flat out vec2 a; void main(){ vec3 c=vec3(puff.x,0.,puff.y); vec2 d=cameraPosition.xz-c.xz; float L=max(length(d),.01); d/=L; float e=puff.z; c.xz+=d*2.3; vec2 r=vec2(d.y,-d.x); float W=1.9+1.5*e, H=.8+2.6*e; w=c+vec3(r.x*position.x*W,position.y*H,r.y*position.x*W); q=vec2(position.x,position.y); a=puff.zw; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
      fragmentShader: `precision highp float; precision highp int; in vec2 q; in vec3 w; flat in vec2 a; out vec4 o; ${COMMON} void main(){ float n=texture(stone,q*vec2(.22,.16)+vec2(a.y*.37,-a.x*.16)).x*.65+texture(stone,q*vec2(.6,.45)+vec2(-a.x*.1,a.y*.7-a.x*.3)).x*.35; float m=(1.-q.x*q.x)*(1.-q.y)*smoothstep(0.,.10,q.y+.03); m*=smoothstep(.30,.75,n+.25*m); float e=a.x, k=smoothstep(0.,.12,e)*pow(1.-e,1.6); float nr=smoothstep(.6,3.5,distance(cameraPosition,w)); vec3 c=SOD*(.30*exp(-q.y*2.6)+.10)+MOONC*.05; o=vec4(c*m*k*nr*.55,1.); }` }));
    dust.frustumCulled = false; dust.renderOrder = 5; scene.add(dust);
    dome.frustumCulled = false; dome.renderOrder = -1; scene.add(dome);

    const top = new Float32Array(100), lit = new Float32Array(100), seam = new Float32Array(100), taps = [0, 1, 2, 3].map(() => ({ k: -1, t: 9 })); let tapN = 0, lampOn = false; const P4 = puff.array;
    const ray = new THREE.Raycaster(), nd = new THREE.Vector2(), lp = new THREE.Vector3(), hitN = new THREE.Vector3();
    // nearest box or plaza under the ray; returns the cell or -1, leaves the point in lp and the face in hitN
    const pick = (x, y) => {
      camera.updateMatrixWorld(); ray.setFromCamera(nd.set(x, y), camera); const { origin: O, direction: d } = ray.ray; let best = d.y < -1e-4 ? Math.min(-O.y / d.y, 90) : 60, cell = -1; hitN.set(0, 1, 0);
      for (let k = 0; k < 100; k++) {
        const X = cx(k % N), Z = cz((k / N) | 0); let a = (X - HW - O.x) / d.x, b = (X + HW - O.x) / d.x, t0 = Math.min(a, b), t1 = Math.max(a, b), ax = 0; a = (Z - HW - O.z) / d.z; b = (Z + HW - O.z) / d.z; if (Math.min(a, b) > t0) { t0 = Math.min(a, b); ax = 2; } t1 = Math.min(t1, Math.max(a, b)); a = -O.y / d.y; b = (top[k] - O.y) / d.y; if (Math.min(a, b) > t0) { t0 = Math.min(a, b); ax = 1; } t1 = Math.min(t1, Math.max(a, b));
        if (t0 < t1 && t0 > 0 && t0 < best) { best = t0; cell = k; hitN.set(ax === 0 ? -Math.sign(d.x) : 0, ax === 1 ? 1 : 0, ax === 2 ? -Math.sign(d.z) : 0); }
      }
      lp.copy(d).multiplyScalar(best).add(O); return cell;
    };
    return {
      scene, camera, bloom: 0.2, exposure: 1.35, cutIn: [0.5, 0.5], cutOut: [0.5, 0.52],
      pre(r) { floor.render(r, scene, camera); },
      tap(x, y) { const k = pick(x, y); const T = taps[tapN++ % 4]; if (k >= 0) { T.k = k; T.x = k % N; T.z = (k / N) | 0; } else { T.k = 1000; T.x = (lp.x - Math.sign(lp.x) * AVE) / PITCH + 4.5; T.z = (18 - lp.z) / PITCH; } T.t = 0; },
      update({ s, t, dt, ptr, reduced }) {
        U.uT.value = t; const tall = isTall(camera.aspect); (tall ? pathM : pathD)(s, C); if (TAB) { const fo = tall ? 0 : -0.12 * smooth(remap(s, -0.2, 0.1)) * (1 - smooth(remap(s, 1.0, 1.4))) * 2 * Math.tan((C[6] * rad) / 2) * camera.aspect * 35; if (Math.abs(camera.filmOffset - fo) > 1e-3) { camera.filmOffset = fo; camera.updateProjectionMatrix(); } } U.uPool.value.set(16 - 22 * remap(s, -1, 0.4), 16 - 26 * remap(s, -1, 0.45), 24, 1 - 0.75 * smooth(remap(s, 0.05, 0.6))); U.uGl.value.set(C[0] - 26 + 34 * remap(s, -1.2, 0.35) + Math.sin(t * 0.21) * 3 * (reduced ? 0 : 1), C[1] * 1.1 + 6, C[2] + 26 - 46 * remap(s, -1.2, 0.35), 1 - smooth(remap(s, 0.12, 0.4)));
        const sway = reduced ? 0 : 1, low = 1 - remap(C[1], 3, 30); camera.position.set(C[0] + ptr.sx * 0.25 * ptr.on, C[1] + Math.sin(t * 0.5) * 0.05 * sway + ptr.sy * 0.15 * ptr.on * low, C[2]);
        camera.rotation.set((C[4] + ptr.sy * 1.2 * ptr.on) * rad, (C[3] - ptr.sx * 1.6 * ptr.on) * rad, (C[5] + Math.sin(t * 0.37) * 0.25 * sway) * rad); if (Math.abs(camera.fov - C[6]) > 1e-3) { camera.fov = C[6]; camera.updateProjectionMatrix(); }
        dome.position.set(camera.position.x, 0, camera.position.z);
        for (const T of taps) if (T.k >= 0) { T.t += Math.min(dt, 0.05); if (T.t > 4) T.k = -1; }
        const glow = lampOn ? ptr.on : 0; let pn = 0;
        for (let k = 0; k < 100; k++) {
          const i = k % N, j = (k / N) | 0, H = HEIGHT[k], a = START + SPAN * k / 99, x = remap(s, a, a + DUR[k]), y = Math.pow(x, 1.3) - 1;
          let r = x <= 0 ? 0 : 1 + 2.25 * y * y * y + 1.25 * y * y; // out fast, a little past, settle
          let L = smooth(remap(x, 0.5, 0.72)); L *= 1 + 1.3 * Math.sin(Math.PI * remap(x, 0.55, 1)) * (x < 1 ? 1 : 0); // the slot strikes bright as the tower locks
          const pre = smooth(remap(s, a - 0.05, a - 0.004)) * (1 - smooth(remap(x, 0.12, 0.6))); let h = SKIN + (H - SKIN) * r - pre * (1 - x) * 0.03, sm = k === 0 ? Math.max(pre, smooth(remap(s, -0.22, -0.02)) * (x > 0 ? 0 : 0.9)) : pre;
          const run = (s + 0.98) / 0.9 * 124 - k; if (s < 0 && run > 0 && run < 24) sm = Math.max(sm, Math.pow(1 - run / 24, 1.6) * Math.min(1, run) * 0.85); // before the marking: a cursor reads the whole sheet once
          const e = (s - a) / (DUR[k] * 1.25); if (e > 0 && e < 1) { P4[pn * 4] = cx(i); P4[pn * 4 + 1] = cz(j); P4[pn * 4 + 2] = e; P4[pn * 4 + 3] = k; pn++; }
          if (!reduced) L *= 1 + 0.035 * Math.sin(t * 1.7 + k * 2.4) * Math.sin(t * 0.9 + k);
          for (const T of taps) if (T.k >= 0) {
            const dx = i - T.x, dz = j - T.z, d = Math.hypot(dx, dz), tt = T.t - d * 0.12, up = 0.25 + 0.75 * r; if (tt <= 0) continue; const e = Math.exp(-tt * 2.3), own = k === T.k;
            h += own ? -2.3 * up * Math.exp(-tt * 2.1) * Math.sin(tt * 8.5) * (r > 0.3 ? 1 : -0.4) : 2.6 * up * e * Math.sin(tt * 8.5) * Math.exp(-d * 0.2); const fl = (own ? 3.6 * Math.exp(-tt * 1.7) : 2.6 * Math.exp(-d * 0.16 - tt * 5)) * Math.min(1, tt * 14); L += fl * (0.12 + L); sm += fl * 0.5 * (1 - r);
          }
          if (glow > 0.01) { const V = U.uLamp.value, dx = cx(i) - V.x, dz = cz(j) - V.z, g = glow * Math.exp(-(dx * dx + dz * dz) / 26); L *= 1 + 1.1 * g; sm = Math.max(sm, 0.8 * g * (1 - r)); } // stone near the finger wakes
          h = Math.max(h, 0.03); top[k] = h; lit[k] = L; seam[k] = Math.max(0, sm); const q = ((j + 1) * G + i + 1) * 4; half[q] = H16(h); half[q + 1] = H16(L); half[q + 2] = H16(H); half[q + 3] = H16(seam[k]);
        }
        grid.needsUpdate = true; pg.instanceCount = pn; dust.visible = pn > 0; puff.needsUpdate = true;
        if (ptr.on > 0.01) { pick(ptr.sx, ptr.sy); const far = lp.distanceTo(camera.position); lp.addScaledVector(hitN, 1.1 + far * 0.012); if (!lampOn) U.uLamp.value.copy(lp); else { const V = U.uLamp.value; V.set(damp(V.x, lp.x, 9, dt), damp(V.y, lp.y, 9, dt), damp(V.z, lp.z, 9, dt)); } lampOn = true; U.uLampK.value = ptr.on * (0.8 + far * 0.028); } else { lampOn = false; U.uLampK.value = 0; }
      },
    };
  },
  _test: { spline, PATH, HEIGHT, cx, cz, HW },
};
