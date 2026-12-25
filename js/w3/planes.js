// Peerbound: a split-flap departure board above a sea of cloud at first light. Its rows settle, then its 70 modules deal
// fourteen or fifteen cards each. The 1,000 cards fold in the air, one plane for every member, and leave for the horizon as one flock.
// - Every card's place, fold and heading is a pure function of s and time, worked out in the vertex shader.
// - The cloud sea is one height field, baked on the GPU at the start together with the light that reaches it. The sky pass walks
//   it with long steps and keeps the closest approach, which gives soft cloud edges without noise or overdraw.
// - The wisps we fly through are lit volumes baked offline (media/w3/planes-puffs.webp: r sun, g sky, b density).
const COLS = 14, ROWS = 5, LAY = 15, CARDS = 1000, PX = 1.06, PY = 1.55, L = 1.45, HALF = 0.712, YB = 90;
const TEXT = ['CASE', 'COMPETITIONS', 'INTERNSHIPS', 'LIVE', 'PROJECTS'], ROWY = [3.55, 2.0, 0, -2.0, -3.55]; // three entries, two of them two lines long
const TILE = 640, AMP = 46, Y0 = YB - 49, BASE = YB - 46;
const SUN = (() => { const v = [0.24, 0.075, -0.97], l = Math.hypot(...v); return v.map((x) => x / l); })();
const f1 = (x) => { const s = String(+x.toFixed(5)); return /[.e]/.test(s) ? s : s + '.'; };

// natural cubic spline through [s, ...channels]
function spline(keys) {
  const n = keys.length, C = keys[0].length - 1, x = keys.map((k) => k[0]), M = [];
  for (let c = 1; c <= C; c++) { const y = keys.map((k) => k[c]), a = new Float64Array(n), b = new Float64Array(n), m = new Float64Array(n);
    for (let i = 1; i < n - 1; i++) { const h0 = x[i] - x[i - 1], h1 = x[i + 1] - x[i], p = 2 * (h0 + h1) - h0 * a[i - 1]; a[i] = h1 / p; b[i] = (6 * ((y[i + 1] - y[i]) / h1 - (y[i] - y[i - 1]) / h0) - h0 * b[i - 1]) / p; }
    for (let i = n - 2; i > 0; i--) m[i] = b[i] - a[i] * m[i + 1]; M.push({ y, m }); }
  return (s, out) => { let i = 0; while (i < n - 2 && s > x[i + 1]) i++; const h = x[i + 1] - x[i], B = (s - x[i]) / h, A = 1 - B, k = h * h / 6; for (let c = 0; c < C; c++) { const { y, m } = M[c]; out[c] = A * y[i] + B * y[i + 1] + ((A * A * A - A) * m[i] + (B * B * B - B) * m[i + 1]) * k; } return out; };
}
// s, x, y, z (from the middle of the board), yaw, pitch, roll (degrees), fov
const PATH = {
  tall: [
    [-1, 7.5, -30, 21, 8, 58, -7, 62], [-0.6, 9.5, -17.5, 18, 20, 39, -4, 63], [-0.28, 9.4, -8.0, 14.2, 28, 20, -1, 65], [-0.08, 8.2, -3.4, 13.0, 28, 8, 1, 66], [0.12, 3.4, -2.2, 18.6, 9, 0, 1, 67], [0.26, -0.6, 1.6, 20.6, -1.6, -9.5, -0.4, 67],
    [0.36, -1.4, 4.8, 17.6, -3.2, -15, -1.8, 67], [0.46, -1.0, 9.4, 9.0, -4, -14, -3, 68], [0.56, 0.4, 13, -6, -6, -9, -2, 69], [0.7, -0.5, 18.5, -37, 4, -6, 4, 69], [0.85, 0.5, 25, -74, 1, -7, -3, 67], [1, 0, 32, -110, -4, -14, -1, 65], [1.2, 1.5, 29, -138, -5, -33, 6, 63], [1.4, 3.6, 12.5, -164, -4, -52, 20, 61], [1.55, 5.2, -5, -180, -2, -65, 32, 60], [1.7, 6, -26, -191, 0, -76, 45, 60], [2, 6, -69, -200, 0, -87, 70, 60],
  ],
  wide: [
    [-1, 7.5, -30, 21, 8, 56, -7, 44], [-0.6, 9.5, -17.5, 18.5, 20, 37, -4, 47], [-0.28, 9.6, -8.0, 14.8, 28, 18, -1, 49], [-0.08, 8.4, -3.4, 13.4, 28, 7, 1, 50], [0.12, 3.4, -1.8, 17.8, 9.5, 1, 1, 50], [0.26, -0.8, 1.4, 19.4, -2, -5.5, -0.4, 50],
    [0.36, -1.4, 4.8, 17.2, -3.5, -11, -1.6, 50], [0.46, -1.0, 9.4, 9.0, -4, -11, -3, 51], [0.56, 0.4, 13, -6, -5, -7, -2, 53], [0.7, -0.5, 18.5, -37, 4, -4, 4, 54], [0.85, 0.5, 25, -74, 1, -5, -3, 52], [1, 0, 32, -110, -4, -12, -1, 49], [1.2, 1.5, 29, -138, -5, -32, 6, 46], [1.4, 3.6, 12.5, -164, -4, -52, 20, 43], [1.55, 5.2, -5, -180, -2, -65, 32, 42], [1.7, 6, -26, -191, 0, -76, 45, 42], [2, 6, -69, -200, 0, -87, 70, 42],
  ],
};
// where the next chapter's camera (blocks.js) is while this one leaves: s, x, y, z, yaw, pitch, roll
const NEXT = { tall: [[-1, 3.4, 76, -5, 152, -85, 4], [-0.55, 5, 66.5, -2, 124, -87, 2], [-0.25, 6.4, 62, -0.2, 101, -88, 0], [0, 6.4, 56, 1.8, 80, -84, 0]], wide: [[-1, 5, 80, -14, 150, -82, 4], [-0.55, 2.4, 71, -9, 122, -86, 2], [-0.25, 0.6, 64, -7.2, 101, -88, 0], [0, 0.4, 56, -4.6, 80, -84, 0]] };
const HOLE = [6, -203, 17]; // where the camera leaves through the cloud

/* ---- air, sky, cloud: shared by everything ---- */
const AIR = `
uniform sampler2D uCl; uniform vec3 uHole, uLamp; uniform float uT, uOff, uHk, uLampK, uRed, uNight, uStrip;
const vec3 SUN=vec3(${SUN.map(f1).join(',')}), LEM=vec3(1.,.81,.22), WARM=vec3(1.,.66,.36);
float sq(float x){ return x*x; }
float surf(vec2 p,float lod){ float y=${f1(Y0)}+${f1(AMP)}*textureLod(uCl,(p-vec2(0.,uOff))*${f1(1 / TILE)},lod).x; y=max(y,${f1(BASE + 2.5)}); if(uHk>0.){ float d=length(p-uHole.xy); y-=uHk*46.*smoothstep(uHole.z*2.1,uHole.z*.6,d+(y-${f1(YB - 28)})*.5); } return y; }
float toSun(vec3 d){ return dot(d.xz/max(length(d.xz),.45),normalize(SUN.xz))*.5+.5; }
vec3 haze(vec3 d){ float a=toSun(d), a4=sq(sq(a)); vec3 c=mix(vec3(.016,.041,.052),vec3(.036,.082,.086),a4); c+=LEM*(.03*sq(a4)+.09*sq(sq(sq(a4)))); return c*(1.-.93*uNight); }
vec3 sky(vec3 d){ float h=max(d.y,0.), a=toSun(d), a4=sq(sq(a)); vec3 c=mix(vec3(.018,.050,.062)+vec3(.020,.045,.040)*a4,vec3(.0030,.0085,.0145),smoothstep(-.02,.62,pow(h,.72)));
  float b=exp(-sq((h-.020)/.026)), b2=exp(-h*13.); c+=vec3(.16,.24,.15)*b2*a4*.55+LEM*b*(sq(a4)*.95+.07*a4)+vec3(1.,.84,.30)*exp(-sq((h-.012)/.010))*pow(a,22.)*1.5; return c*(1.-.9*uNight); }
vec3 inFog(vec3 d){ return (mix(vec3(.012,.034,.044),vec3(.040,.092,.100),smoothstep(-.6,.9,d.y))+LEM*.05*sq(sq(toSun(d)))*smoothstep(-.2,.5,d.y))*(1.-.92*uNight)+vec3(.55,.018,.008)*uRed*(.16+.5*smoothstep(.1,-.9,d.y)); }
// a solid thing seen through the air: distance, the cloud it stands in, the cloud we stand in
vec3 air(vec3 c,vec3 w){ vec3 d=w-cameraPosition; float D=length(d); d/=D; c=mix(c,haze(d),1.-exp(-max(D-10.,0.)*.0042)); float k=smoothstep(-3.5,5.,surf(w.xz,2.)-w.y); c=mix(c,vec3(.017,.046,.057)*(1.-.92*uNight)+haze(d)*.12,k);
  float in0=surf(cameraPosition.xz,2.)-cameraPosition.y; if(in0>-2.){ float te=min(D,(in0+2.)/max(d.y,.03)); c=mix(c,inFog(d),1.-exp(-te*.085)); } return c; }
// the strip lamp under the hood washes down the face of the board
vec3 strip(vec3 w,vec3 n,float gl,vec3 V){ vec3 q=vec3(clamp(w.x,-7.2,7.2),${f1(YB + 5.55)},2.15)-w; float r=length(q); vec3 l=q/r; float e=max(dot(n,l),0.)/(1.1+r*.20)*smoothstep(.25,-.5,w.y-${f1(YB + 5.5)}); float s=pow(max(dot(n,normalize(l+V)),0.),22.)*gl/(.6+r*.2); return vec3(1.,.90,.68)*uStrip*(e+s); }
vec3 finger(vec3 w,vec3 n){ vec3 r=vec3(1.,.045,.015)*uRed*(.55-.45*n.y); if(uLampK<.01) return r; vec3 l=uLamp-w; float d2=dot(l,l); return r+WARM*uLampK*(.35+.65*max(dot(n,l)/sqrt(d2),0.))/(1.+d2*.13); }
`;
const DIM = 'uniform vec4 uDim; uniform vec2 uRes; float dim(){ vec2 u=gl_FragCoord.xy/uRes; return (1.-uDim.x*smoothstep(.45,.13,u.y))*(1.-uDim.y*smoothstep(.56,.16,u.x))*(1.-uDim.z*smoothstep(.36,0.,u.y)); }\n'; // a graduated filter on the lens, so the words always stand on something dark
const HSH = 'float hh(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }';

/* ---- bakes ---- */
const BAKE_H = `precision highp float; in vec2 v; out vec4 o; ${HSH}
float gn(vec2 p,float n,float s){ vec2 i=floor(p), f=p-i, u=f*f*f*(f*(f*6.-15.)+10.); vec4 g=vec4(0.); for(int k=0;k<4;k++){ vec2 c=vec2(k&1,k>>1); vec2 m=mod(i+c,n)+vec2(s,s*1.7); float t=6.2831*hh(m); g+=vec4(equal(ivec4(k),ivec4(0,1,2,3)))*dot(vec2(cos(t),sin(t)),f-c); } return mix(mix(g.x,g.y,u.x),mix(g.z,g.w,u.x),u.y); }
// overlapping domes with sharp seams: the cauliflower tops of cumulus
float caps(vec2 u,float n,float sd){ vec2 p=u*n, i=floor(p); float s=0.; for(int y=-1;y<2;y++) for(int x=-1;x<2;x++){ vec2 g=i+vec2(x,y), m=mod(g,n)+sd; vec2 d=p-g-.5-.8*(vec2(hh(m),hh(m+7.7))-.5); float R=.55+.40*hh(m+3.1), P=.35+.65*hh(m+5.9), q=1.-dot(d,d)/(R*R); s+=exp(16.*P*(q>0.?sqrt(q):q*.8)); } return clamp(log(s)/16.,-.1,1.2); }
void main(){ float b=gn(v*3.,3.,1.)*.60+gn(v*7.,7.,4.)*.32+gn(v*15.,15.,9.)*.16; b=smoothstep(-.26,.30,b); vec2 w=v+vec2(gn(v*17.,17.,3.),gn(v*17.,17.,8.))*.016;
  float a=caps(w,10.,1.), c=caps(w+vec2(.004*a,0.),27.,5.), e=caps(w+.003*vec2(c,-c),64.,9.), f=caps(w,150.,13.); o=vec4(.34*b+a*(.13+.32*b)+c*(.05+.13*b)+e*(.022+.055*b)+f*.018-.06,b,0.,1.); }`;
const BAKE_L = `precision highp float; in vec2 v; out vec4 o; uniform sampler2D a; const vec2 S=vec2(${f1(SUN[0] / 0.9993)},${f1(SUN[2] / 0.9993)});
void main(){ vec4 c=textureLod(a,v,0.); float A=${f1(AMP)}, T=${f1(TILE)}, y=c.x*A, th=0., t2=0., d=1.2; for(int i=0;i<30;i++){ float s=1.+d*.10; float h=textureLod(a,v+S*d/T,clamp(log2(s)*.8,0.,4.)).x*A; th+=max(0.,h-y-d*.07)*s; t2+=max(0.,h-y-d*.5)*s; d+=s*1.2; }
  float m=textureLod(a,v,4.2).x*.5+textureLod(a,v,5.6).x*.5, f=textureLod(a,v,2.).x; float ao=clamp(.42+(c.x-m)*2.6+(c.x-f)*7.+(c.x-textureLod(a,v,3.4).x)*3.,0.,1.); float sl=(c.x-textureLod(a,v+S*3.2/T,1.4).x)*A/3.2, s2=(c.x-textureLod(a,v+S*11./T,3.).x)*A/11.; o=vec4(c.x,exp(-th*.035)*(.22+.78*smoothstep(-.75,.95,sl*.6+s2*.7))*.85+exp(-t2*.06)*.15,ao,c.y); }`;

const SKYF = `precision highp float; precision highp sampler2D; in vec3 d; out vec4 o; uniform float uPa; uniform int uN; uniform mat3 uB; uniform vec3 uBp; NOISE ${AIR}
// below the cloud it is clear night, and the hundred cells of the next chapter lie where its own camera will see them
vec3 below(vec3 r){ vec3 e=uB*(mat3(viewMatrix)*r); if(e.y>-.02) return vec3(.0035,.0048,.0085); vec2 q=(uBp-e*(uBp.y/e.y)).xz; vec2 g=vec2(q.x-sign(q.x)*.6,q.y), c=floor(vec2(g.x,20.-g.y)/4.), f=abs(fract(vec2(g.x,20.-g.y)/4.)-.5)*4.; vec2 fw=vec2(uPa*uBp.y/(e.y*e.y)*.8); vec2 in2=smoothstep(1.42+fw,1.42-fw,f); float on=in2.x*in2.y*step(-5.,c.x)*step(c.x,4.)*step(0.,c.y)*step(c.y,9.)*step(.6,abs(q.x));
  float m=n2(q*.55+7.)*.6+n2(q*1.9)*.4, p=smoothstep(26.,2.,length(q-uBp.xz)); return vec3(.0030,.0042,.0078)+vec3(.062,.074,.100)*on*(.45+1.1*m)*(.35+.9*p); }
void main(){ vec3 r=normalize(d), ro=cameraPosition; vec3 c=sky(r); float h=max(r.y,0.);
  { // high thin cloud, lit from underneath, and the last stars
    vec2 q=r.xz/(h+.16); q=mat2(.93,.37,-.37,.93)*q; float w=n2(q*vec2(1.1,3.6)+vec2(uT*.004,3.))*.55+n2(q*vec2(2.6,9.)+vec2(uT*.007,9.))*.30+n2(q*vec2(7.,26.))*.15; float m=smoothstep(.48,.86,w)*smoothstep(.02,.16,h)*smoothstep(1.4,.35,h); float a=toSun(r); { vec2 sq2=r.xz/(1.+abs(r.y))*95.; vec2 si=floor(sq2), sf=fract(sq2)-.5; float sh=h1(si); vec2 so=(vec2(h1(si+3.3),h1(si+8.1))-.5)*.6; c+=vec3(.75,.88,1.)*step(.972,sh)*fract(sh*913.)*.42*exp(-dot(sf-so,sf-so)*mix(160.,60.,fract(sh*517.)))*smoothstep(.16,.6,h)*(1.-m); } c+=(vec3(.018,.044,.050)+LEM*.16*pow(a,9.)*smoothstep(.55,.05,h))*m*(1.-uNight);
    float bk=n2(vec2(atan(r.x,-r.z)*5.,h*46.))*.6+n2(vec2(atan(r.x,-r.z)*13.+4.,h*110.))*.4; c=mix(c,vec3(.030,.066,.074)*(1.-.9*uNight)+LEM*.10*pow(a,16.),smoothstep(.46,.70,bk)*smoothstep(.028,.05,h)*smoothstep(.13,.07,h)*.85); }
  float in0=surf(ro.xz,2.)-ro.y, top=${f1(Y0 + AMP * 1.06)}; float al=0.; vec3 cc=vec3(0.);
  if(in0<0.&&!(uHk>.5&&ro.y<${f1(BASE + 0.5)})&&r.y<(ro.y>top?-.0006:.25)){ float t=ro.y>top?(ro.y-top)/-r.y:1.; if(t<3200.){
    t*=1.+.03*(h1(gl_FragCoord.xy)-.5); float wm=1e3, tm=t, t0=t, d0=1e3; bool hit=false, thr=false; float k=.42+abs(r.y)*1.1;
    for(int i=0;i<uN;i++){ vec3 p=ro+r*t; if(uHk>.5&&p.y<${f1(BASE)}&&length(ro.xz+r.xz*((ro.y-${f1(BASE)})/-r.y)-uHole.xy)<uHole.z*3.){ thr=true; break; } float lod=log2(max(1.,t*uPa*1.6)); float dy=p.y-surf(p.xz,lod); if(t<90.) dy-=(textureLod(uCl,(p.xz-vec2(0.,uOff))*.0142,lod+3.2).z-.5)*2.2; float w=dy/(.55+.010*t+uHk*5.*smoothstep(46.,14.,length(p.xz-uHole.xy))); if(w<wm){ wm=w; tm=t; } if(dy<.02){ float x=d0/(d0-dy); if(d0<900.) t=mix(t0,t,clamp(x,0.,1.)); tm=t; hit=true; break; } t0=t; d0=dy; t+=max(dy/k,.25+t*.035); if(t>3400.) break; }
    al=hit?1.:max(smoothstep(1.,-.15,wm),thr?0.:smoothstep(-.012,-.035,r.y)); float op=0.; if(uHk>.02){ vec3 p=ro+r*tm; float tb=(ro.y-${f1(BASE + 12)})/max(-r.y,.001); vec2 b=(ro+r*tb).xz; vec2 bq=b-vec2(0.,uOff); float j=(n2(bq*.07)-.5)*17.+(n2(bq*.17+5.)-.5)*11.+(n2(bq*.43)-.5)*6.+(n2(bq*1.1)-.5)*3.; float dh=length(b-uHole.xy)+j; op=uHk*smoothstep(uHole.z*1.55,uHole.z*.90,dh); if(op>0.||thr) c=below(r); if(thr) al=max(al,smoothstep(uHole.z*.90,uHole.z*1.55,dh)); al*=1.-op; } if(al>.002){ vec3 p=ro+r*tm; vec2 q=p.xz-vec2(0.,uOff); float lod=log2(max(1.,tm*uPa*1.6)); vec4 s=mix(textureLod(uCl,q*${f1(1 / TILE)},lod+.6),textureLod(uCl,q*${f1(1 / TILE)},lod+2.8),vec4(0.,.55,.45,0.)); float n1=textureLod(uCl,q*.0142,lod+3.2).z, n3=textureLod(uCl,q*.051+.3,lod+5.).z; float nk=smoothstep(260.,30.,tm); n1=mix(.5,n1,smoothstep(500.,60.,tm)); n3=mix(.5,n3,nk);
      float a=toSun(r), ao=clamp(s.z+(n1-.5)*.55+(n3-.5)*.30,0.,1.), li=clamp(s.y*(1.+(n1-.5)*2.2+(n3-.5)*1.1),0.,1.2)*smoothstep(-.1,.75,ao); float ph=.030+.045*sq(sq(a))+.80*pow(max(dot(r,SUN),0.),14.);
      cc=vec3(.0030,.0105,.0150)+vec3(.0190,.0560,.0680)*pow(ao,2.6)*(.5+.5*a)+vec3(.012,.034,.036)*li; cc+=vec3(1.,.86,.46)*li*ph*(.30+.70*ao)*(1.+.8*(1.-al)); cc+=WARM*uLampK*.05/(1.+dot(uLamp-p,uLamp-p)*.004)*ao;
      cc+=vec3(1.,.86,.46)*op*(1.-op)*.34*(.4+ao); cc*=1.-.93*uNight; cc=mix(cc,haze(r),1.-exp(-tm*.0021)); } } }
  if(uHk>.5&&ro.y<${f1(BASE + 0.5)}) c=below(r); c=mix(c,cc,al);
  if(in0>-2.){ float te=(in0+2.)/max(r.y,.02); vec2 q=r.xz/(abs(r.y)+.35); float w=n2(q*2.3+uT*.05)*.6+n2(q*5.1-uT*.08)*.4; c=mix(c,inFog(r)*(.72+.6*w),1.-exp(-te*.085*(.7+.6*w))); }
  o=vec4(c*dim(),1.); }`;

/* ---- the board's flaps ---- */
const FLAPV = `in vec4 aM; in vec2 aC; uniform float uS,uAge; uniform vec4 uTap[4]; ${AIR} ${HSH}
flat out vec3 ch; out vec3 w,n; out vec2 q; out float face, sh; flat out float mo;
float glyph(float k,float tgt,float id){ return mod(k,8.)<.5?tgt:floor(hh(vec2(k,id*.37+1.))*27.); }
void main(){ float id=aM.x+aM.y*14., rel=aC.x, tgt=aC.y, set=aM.w; float d=max(set-uS,0.); float p=-(62.*d*d/(d+.05)); // turns still to go before this module reads its letter
  float gone=clamp((uS-rel)/.075,0.,1.)*10.; if(uS>rel) p=gone;
  float f0=0.; if(gone<=0.) for(int i=0;i<4;i++){ vec4 T=uTap[i]; if(T.z<0.) continue; float D=length(vec2(aM.x*${f1(PX)},ROWY(aM.y)-${f1(YB)})-T.xy-vec2(${f1(6.5 * PX)},0.)), a=T.z-D*.085; if(D<T.w&&a>0.) p+=8.*(1.-pow(1.-clamp(a/1.25,0.,1.),2.2)); }
  float k=floor(p+1e-4), f=p-k; f=smoothstep(.06,.94,f); f=f*f*(1.45-.45*f); float cA=glyph(k,tgt,id), cB=glyph(k+1.,tgt,id); if(gone>0.){ cA=cB=26.; }
  float part=aM.z; vec3 P=position, N=normal; float th=3.14159*f; mo=part; face=N.z; ch=vec3(part<.5?cB:cA, cB, 0.); sh=f;
  if(part>.5&&part<1.5){ P.y=-P.y; P.x=-P.x; N.xy=-N.xy; } // the lower leaf is the upper one turned half round
  q=vec2(P.x,P.y);
  if(part>1.5){ float lift=.10*uLampK*exp(-dot(uLamp.xy-vec2((aM.x-6.5)*${f1(PX)},uLamp.y),uLamp.xy-vec2((aM.x-6.5)*${f1(PX)},uLamp.y))*.25); th=max(th,(f<.01&&gone<=0.)?lift:0.); float c=cos(th), s=sin(th); P=vec3(P.x,P.y*c-P.z*s,P.y*s+P.z*c); N=vec3(N.x,N.y*c-N.z*s,N.y*s+N.z*c); P.z+=.034; }
  vec4 wp=modelMatrix*vec4(P+vec3((aM.x-6.5)*${f1(PX)},ROWY(aM.y),.05),1.); w=wp.xyz; n=N; gl_Position=projectionMatrix*viewMatrix*wp; }`;
const FLAPF = `precision highp float; precision highp sampler2D; flat in vec3 ch; in vec3 w,n; in vec2 q; in float face,sh; flat in float mo; out vec4 o; uniform sampler2D uGl; NOISE ${AIR}
void main(){ vec3 V=normalize(cameraPosition-w), N=normalize(n); float D=length(cameraPosition-w); bool side=abs(face)<.5; float g=0.; vec2 t=q;
  float c=ch.x; if(mo>1.5&&face<0.){ c=ch.y; t=vec2(q.x,-q.y); }
  vec2 cell=vec2(mod(c,7.),floor(c/7.)); vec2 uv=(cell+vec2(t.x+.5,.5-t.y/${f1(L)}))/vec2(7.,4.); vec2 m=side?vec2(0.):textureGrad(uGl,vec2(uv.x,1.-uv.y),dFdx(t)*vec2(1.,1./${f1(L)})/vec2(7.,4.),dFdy(t)*vec2(1.,1./${f1(L)})/vec2(7.,4.)).rg; g=c>25.5?0.:m.x;
  float nr=smoothstep(22.,5.,D), fi=n2(t*90.)*.6+n2(t*vec2(14.,260.))*.4, sc=m.y; vec3 alb=mix(vec3(.0125,.0145,.0165)*(1.+(fi-.5)*.8*nr)+sc*.02,vec3(.80,.745,.60)*(.93+.12*(fi-.5)*nr),g);
  if(side) alb=vec3(.05,.052,.05);
  float ay=abs(q.y), hinge=smoothstep(.0,.035,ay), lip=smoothstep(${f1(HALF - 0.05)},${f1(HALF)},ay); vec3 Nb=normalize(N+vec3(0.,sign(q.y)*(lip*.35-(1.-hinge)*.5),0.)*(side?0.:1.)*(mo>1.5?.5:1.));
  // shadows on the face: the frame above, the leaf that is falling, the leaf behind it
  float s=1.; if(mo<.5) s*=smoothstep(-.02,.20,${f1(HALF)}-q.y)*.75+.25; if(mo<.5) s*=mix(1.,.35+.65*smoothstep(0.,.5,ay),step(.02,sh)*smoothstep(1.,.5,sh)); if(mo>.5&&mo<1.5){ float x=sin(3.14159*sh)*.80; s*=mix(1.,smoothstep(x-.10,x+.10,ay),.80*step(.03,x)); }
  s*=mix(.55,1.,hinge); vec3 L0=strip(w,Nb,0.,V)*s; float fr=.04+.55*pow(1.-max(dot(Nb,V),0.),5.); vec3 R=reflect(-V,Nb);
  vec3 amb=vec3(.050,.105,.122)*(.55+.45*Nb.y)*(.4+.6*s); vec3 col=alb*(L0*2.3+amb+finger(w,Nb)*2.4); float gl=mix(1.,.35,g)*(.7+.6*(fi-.5)*nr);
  col+=(strip(w,Nb,1.,V)-strip(w,Nb,0.,V))*s*.045*gl+(sky(vec3(R.x,abs(R.y),R.z))*.55+.012)*fr*gl*s+finger(w,Nb)*.03*gl;
  o=vec4(air(col,w)*dim(),1.); }`;
/* ---- frame, posts, walkway ---- */
const FRV = 'in vec2 k; out vec3 w,n; out vec2 kk; void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; n=normal; kk=k; gl_Position=projectionMatrix*viewMatrix*p; }';
const FRF = `precision highp float; precision highp sampler2D; in vec3 w,n; in vec2 kk; out vec4 o; NOISE ${AIR}
void main(){ vec3 V=normalize(cameraPosition-w), N=normalize(n); float D=length(cameraPosition-w), nr=smoothstep(30.,6.,D); vec2 p=abs(N.y)>.7?w.xz:abs(N.x)>.7?w.zy:w.xy; float a=n2(p*3.1), b=n2(p*vec2(120.,9.)), e=smoothstep(.55,.95,max(abs(N.x),max(abs(N.y),abs(N.z)))); e=1.-e;
  if(kk.x>1.5){ o=vec4(air(vec3(1.,.90,.66)*4.6*uStrip*smoothstep(-.24,-.40,V.y)+.02,w)*dim(),1.); return; } vec3 alb=kk.x>.5?vec3(.040,.046,.048):vec3(.015,.018,.020); alb*=.75+.5*a+(b-.5)*.35*nr; N=normalize(N+(vec3(a,b,n2(p*7.))-.5)*.05*nr);
  float inn=smoothstep(.0,.35,w.z)*step(abs(w.y-${f1(YB)}),4.9); vec3 R=reflect(-V,N); float fr=.07+.8*pow(1.-max(dot(N,V),0.),5.); float ao=kk.y; vec3 su=vec3(1.,.84,.46)*max(dot(N,SUN),0.)*.9;
  vec3 col=alb*(strip(w,N,0.,V)*2.0+vec3(.045,.100,.118)*(.5+.5*N.y)*ao+su*1.4+vec3(.10,.12,.07)*max(-N.z,0.)*.6+finger(w,N)*2.5); col+=sky(vec3(R.x,abs(R.y)*step(-.2,R.y)+.02,R.z))*fr*ao*(.55+.5*a)*smoothstep(-.7,.1,R.y); col+=(strip(w,N,1.,V)-strip(w,N,0.,V))*.10*ao; col+=e*(strip(w,N,0.,V)*.05+vec3(.012,.026,.030)+su*.12)*ao;
  o=vec4(air(col,w)*dim(),1.); }`;

/* ---- 1,000 cards ---- */
const CARDV = `in vec4 aF; in vec2 aQ; in vec4 iH; in vec4 iM; uniform float uS,uAsp; uniform vec3 uFl; uniform vec4 uPt, uGu[3]; ${AIR}
out vec3 w,n; out vec2 q,sx; flat out vec4 id; out vec2 fo; const float PI=3.14159265, KD=.115;
vec3 ctr(float a){ float m=max(0.,-a-150.); return vec3(mix(6.*sin(a*.028+.2)*smoothstep(10.,-60.,a)+uFl.z,uHole.x,smoothstep(0.,70.,m)),12.5-a*.150+3.*sin(a*.022)-m*m/(m+55.)*1.15,a<-150.?-150.-(-uHole.y-150.)*(1.-exp(-m/45.)):a); } // up to the last tier, over it, and down the hole in the cloud
vec3 flock(float s){ float x=s-.55; x=.5*(x+sqrt(x*x+.012)); float zc=-6.-268.*tanh(1.2*x); float sp=mix(20.,64.,smoothstep(.05,.55,x)); float z=zc+(iH.x-.5)*2.*sp+5.*sin(uT*.13+iH.y*40.)*smoothstep(.1,.4,x);
  float r=sqrt(iH.z), a=iH.w*6.2831; vec2 e=vec2(cos(a)*uFl.x,sin(a)*uFl.y)*r*(.82+.30*sin(z*.057+uT*.16)); float tw=1.05*sin(z*.034+.4)+s*.9; e=mat2(cos(tw),sin(tw),-sin(tw),cos(tw))*e; vec3 p=ctr(z); float g=smoothstep(-165.,-215.,z); p.z+=e.y*g; e.y*=1.-g; p.xy+=e+vec2(sin(uT*(.42+.3*iH.x)+iH.y*50.),cos(uT*(.37+.3*iH.z)+iH.x*61.))*.55; return p; }
vec3 home(){ return vec3((iM.x-6.5)*${f1(PX)},ROWY(iM.y),.10); }
vec3 at(float s){ float u=clamp((s-iM.w)/.23,0.,1.); vec3 F=flock(s); if(u>=1.) return F; u=pow(u,1.18); vec3 A=home(); vec3 B=A+vec3((iH.x-.5)*9.+A.x*.25,.5+4.5*iH.y,5.+22.*iH.z), C=F+vec3((iH.w-.5)*4.,-2.5+2.*iH.x,15.); float v=1.-u; return v*v*v*A+3.*v*v*u*B+3.*v*u*u*C+u*u*u*F; }
// one crease: everything outside the line turns about it, towards +z
void crease(inout vec3 p,inout vec3 m,vec2 c,vec2 u,vec2 o,float a){ float ca=cos(a), sa=sin(a); vec2 r=p.xy-c; float al=dot(r,u), di=dot(r,o), z=p.z; p=vec3(c+u*al+o*(di*ca-z*sa),di*sa+z*ca); float ma=dot(m.xy,u), md=dot(m.xy,o), mz=m.z; m=vec3(u*ma+o*(md*ca-mz*sa),md*sa+mz*ca); }
void main(){ float u=(uS-iM.w)/.23; if(u<0.){ gl_Position=vec4(2.,2.,2.,1.); w=n=vec3(0.); q=sx=fo=vec2(0.); id=vec4(0.); return; } u=min(u,1.); float r0=iH.y*.06;
  float a1=smoothstep(.12+r0,.36+r0,u), a2=smoothstep(.30+r0,.54+r0,u), a3=smoothstep(.46+r0,.76+r0,u), fly=smoothstep(.55,.95,u);
  float sd=sign(aF.w); vec3 p=vec3(position.xy,0.), m=vec3(0.,0.,1.); vec2 N0=vec2(0.,${f1(L)}); const float S8=.38268343, C8=.92387953, R2=.70710678;
  // a loose sheet bends in the wind, a finished plane keeps a little spring in its wings
  float cu=(.20*sin(uS*38.+iH.x*40.)+.12)*(1.-a1)*smoothstep(0.,.1,u), y1=p.y-.725; p.z+=cu*y1*y1*1.3; m.y-=cu*2.6*y1; float cx=.10*sin(uS*31.+iH.w*30.)*(1.-a1)*smoothstep(0.,.1,u); p.z+=cx*p.x*p.x*2.; m.x-=cx*4.*p.x; m=normalize(m);
  if(aF.x>.5) crease(p,m,N0,vec2(R2,-R2),vec2(R2,R2),a1*PI*.988);
  if(aF.y>.5) crease(p,m,N0,vec2(S8,-C8),vec2(C8,S8),a2*PI*.966);
  p.z+=position.z*.0045*max(a1*step(.5,aF.x),a2);
  float fx=(.10+.05*sin(uT*(5.+4.*iH.z)+iH.x*30.))*a3, wx=max(aQ.x-KD,0.); p.z+=fx*wx*wx*2.; m.x-=fx*4.*wx; m=normalize(m);
  float ke=a3*(1.42-.06*iH.y); if(aF.z>.5) crease(p,m,vec2(KD,0.),vec2(0.,1.),vec2(1.,0.),-a3*(1.30-.10*iH.x)); crease(p,m,vec2(0.),vec2(0.,1.),vec2(1.,0.),ke);
  p.x*=sd; m.x*=sd; p.y-=.70; p.z-=.06*a3; q=aQ; sx=vec2(position.x*sd,position.y); fo=vec2(a1,a3);
  // where it is and where it is heading
  const float E=.0035; vec3 P=at(uS), Pa=at(uS-E), Pb=at(uS+E), dv=Pb-Pa; vec3 Y=normalize(dv+vec3(0.,1e-4,0.)); vec3 ac=(Pb-2.*P+Pa)/(E*E); float kb=smoothstep(.02,.24,u); Y=normalize(mix(vec3(0.,1.,.02),Y,kb));
  vec3 up=mix(vec3(0.,.0,-1.),vec3(0.,1.,0.),smoothstep(.30,.72,u)); up=normalize(up+vec3(clamp(ac.x/2400.,-1.2,1.2),0.,0.)*fly+1e-4); vec3 Z=normalize(up-Y*dot(up,Y)), X=cross(Y,Z);
  float ro=(iH.x>.5?1.:-1.)*6.2831*(1.-smoothstep(.05,.80,u))*smoothstep(0.,.05,u)*step(.25,iH.w)+(.16*sin(uT*(.9+iH.x)+iH.w*40.)+.10*sin(uT*2.3+iH.z*30.))*fly, ti=.55*sin(uS*46.+iH.z*20.)*smoothstep(0.,.08,u)*(1.-a2);
  // the warm current under the finger, and gusts: planes slide round them in the plane of the picture, then find their place again
  vec4 c=viewMatrix*vec4(P+vec3(0.,${f1(YB)},0.),1.); float dp=-c.z; if(dp>.3){ vec2 nd=c.xy/dp; if(uPt.z>.01){ vec2 e=(nd-uPt.xy)*vec2(1.,1.); float d=length(e)+1e-4, k=uPt.z*exp(-d*d/(uPt.w*uPt.w))*fly; vec2 g=e/d; c.xy+=(g*.62+vec2(-g.y,g.x)*.35)*uPt.w*k*min(dp,46.); ro+=k*1.1*sign(e.x); }
    for(int i=0;i<3;i++){ vec4 G=uGu[i]; if(G.z<0.) continue; vec2 e=nd-G.xy; float d=length(e)+1e-4, a=G.z-d*.35; if(a<=0.) continue; float k=exp(-d*d/(G.w*G.w))*(1.-exp(-a*9.))*(exp(-a*1.5)*(1.+.25*sin(a*7.+iH.x*6.)))*smoothstep(.1,.4,u); vec2 g=normalize(e+(iH.xy-.5)*.12); c.xy+=(g*(.5+.7*iH.z)+vec2(-g.y,g.x)*(iH.w-.5)*.9)*G.w*1.15*k*min(dp,60.); c.z+=(iH.y-.35)*k*9.; ro+=k*(iH.x-.5)*11.; ti+=k*(iH.w-.5)*5.; }
    float rr=length(c.xy)+1e-4, ne=smoothstep(6.5,1.5,-c.z)*max(0.,2.1-rr)*step(.12,u); c.xy+=c.xy/rr*ne; } // nobody hits the lens
  P=c.xyz*mat3(viewMatrix)+cameraPosition;
  float cr=cos(ro), sr=sin(ro); vec3 X2=X*cr+Z*sr, Z2=Z*cr-X*sr; float ct=cos(ti), st=sin(ti); vec3 Y2=Y*ct+Z2*st, Z3=Z2*ct-Y*st;
  float sc=mix(1.,1.16,fly); w=P+(X2*p.x+Y2*p.y+Z3*p.z)*sc; n=X2*m.x+Y2*m.y+Z3*m.z; id=vec4(iH.x,iH.y,iM.z<.5?aC.x:-1.,fly); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`.replace('in vec4 iM;', 'in vec4 iM; in vec2 aC;');
const CARDF = `precision highp float; precision highp sampler2D; in vec3 w,n; in vec2 q,sx; flat in vec4 id; in vec2 fo; out vec4 o; uniform sampler2D uGl; NOISE ${AIR}
const float S8=.38268343, C8=.92387953, R2=.70710678, KD=.115;
float shade(vec3 p){ if(p.z<-.4) return 1.; vec2 h=p.xy+SUN.xy*((p.z+.6)/-SUN.z); vec2 e=vec2(7.95-abs(h.x),5.25-abs(h.y-${f1(YB)})); return 1.-smoothstep(-.5,1.1,min(e.x,e.y)); }
float ln(float d,float w0){ float f=fwidth(d)+1e-5; return (1.-smoothstep(w0,w0+f*1.4,abs(d)))*min(1.,w0*2.5/f+.15); }
void main(){ vec3 V=cameraPosition-w; float D=length(V); V/=D; vec3 N=normalize(n); bool top=dot(N,V)>0.; vec3 F=top?N:-N; float nr=smoothstep(26.,4.,D), X=q.x, Yy=q.y; vec2 r=vec2(X,Yy-${f1(L)}), a=vec2(abs(sx.x),sx.y-${f1(L)});
  // how many sheets lie on top of each other here once it is folded
  vec2 p1=r-2.*dot(r,vec2(C8,S8))*vec2(C8,S8), p2=p1-2.*dot(p1,vec2(R2))*vec2(R2), p3=r-2.*dot(r,vec2(R2))*vec2(R2); float fe=.006+fwidth(X);
  float lB=smoothstep(fe,-fe,p1.x-.5)*step(0.,p1.x), lA=smoothstep(fe,-fe,p2.y)*step(p2.x,.5)*step(0.,p2.x), lC=smoothstep(fe,-fe,p3.x-.5)*step(p3.y,0.)*step(0.,p3.x); float lay=1.+fo.y*(lB+lA*step(.5,lB)*.6+lC*.8);
  // creases, the hinge of the old flap, cut edges
  float c1=ln(dot(a,vec2(C8,S8)),.0035), c2=ln(dot(a,vec2(R2)),.0035), c3=ln(a.x-0.,.004), c4=ln(X-KD,.004)*fo.y, hi=ln(sx.y-.725,.003)*.5; float cr=max(max(c1,c2)*fo.x,max(c3*fo.y,max(c4,hi*.6))); float ed=min(.5-abs(sx.x),min(sx.y,${f1(L)}-sx.y)), fw=fwidth(ed)+1e-5, edge=(1.-smoothstep(.006,.006+fw*1.3,ed))*min(1.,.02/fw);
  float fi=n2(sx*70.)*.5+n2(sx*vec2(210.,160.))*.5, mo=n2(sx*7.+id.xy*30.); vec3 paper=vec3(.86,.795,.655)*(.94+.12*id.x)*(1.+(fi-.5)*.10*nr+(mo-.5)*.07); vec3 alb=paper; float ink=0.;
  if(id.z>-.5){ bool pr=!top; if(pr){ vec2 t=vec2(.5-sx.x,sx.y/${f1(L)}), cell=vec2(mod(id.z,7.),floor(id.z/7.)); float g=id.z>25.5?0.:textureGrad(uGl,vec2((cell.x+t.x)/7.,1.-(cell.y+1.-t.y)/4.),dFdx(t)/vec2(7.,4.),dFdy(t)/vec2(7.,4.)).r; ink=1.; alb=mix(vec3(.014,.016,.018)*(1.+(fi-.5)*nr),paper*.95,g); ink*=1.-g; } else ink=.92; }
  float nl=dot(F,SUN), mu=max(dot(-V,SUN),0.), tau=1.-ink; vec3 sc=vec3(1.,.87,.55)*1.18*shade(w)*(1.-.88*smoothstep(${f1(BASE + 22)},${f1(BASE + 2)},w.y)*step(w.z,-120.)); vec3 T=pow(vec3(.88,.71,.45),vec3(lay*.85+.15))*(1.+(fi-.5)*.35*nr+(mo-.5)*.25)*tau;
  // light in the fold: the keel stands in its own shade, wings shade each other
  float deep=fo.y*(X<KD?(.35+.65*smoothstep(-.02,KD,X)):1.); float so=mix(1.,X<KD?.45+.55*X/KD:smoothstep(KD-.02,KD+.10,X)*.25+.75,fo.y*(top?1.:.6)); float lift=1.; if(top) lift-=.30*fo.y*smoothstep(.05,.0,abs(p1.x-.5))*step(.5,p1.x);
  float hx=dot(F.xz,normalize(SUN.xz)); vec3 col=alb*sc*max(nl,0.)*so+sc*T*(max(-nl,0.)*1.15+.08+.30*pow(mu,5.)*(1.-abs(nl)))*mix(so,1.,.4);
  col+=alb*(vec3(.030,.082,.100)*(.62+.38*F.y)+vec3(.085,.105,.075)*sq(max(.5+.5*hx,0.))+vec3(.020,.035,.035)*max(-F.y,0.))*so*lift; col+=alb*strip(w,F,0.,V)*.9*smoothstep(3.6,1.4,w.z)*step(-.3,w.z); col+=paper*finger(w,F)*1.3*(.5+.5*so);
  col*=1.-.34*cr; col+=alb*cr*.05*nr; col+=edge*(paper*(.02+.20*pow(mu,3.)*shade(w))+sc*T*.35)*(1.-ink*.5); col+=vec3(1.,.9,.6)*pow(max(dot(F,normalize(SUN+V)),0.),40.)*.10*(1.-ink);
  float dm=dim(); o=vec4(air(col,w)*dm*sqrt(dm),1.); }`;

/* ---- wisps and ice dust ---- */
const PUFV = `in vec4 iA; in vec4 iB; ${AIR} out vec2 tc; out vec3 w; flat out vec2 al; void main(){ vec3 c=iA.xyz+vec3(3.*sin(uT*.05+iB.z*9.),.6*sin(uT*.07+iB.z*5.),2.*sin(uT*.04+iB.z*3.)); vec3 R=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]), U=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]); U=normalize(mix(vec3(0.,1.,0.),U,smoothstep(.5,.9,abs(viewMatrix[1][2])))); R=normalize(cross(U,cross(R,U)));
  float D=length(c-cameraPosition); w=c+(R*position.x*(iB.w>.5?-1.:1.)+U*position.y*.72)*iA.w; float dn=-(viewMatrix*vec4(c,1.)).z; float a=iB.y*smoothstep(iA.w*.05,iA.w*.55,dn); vec2 ce=vec2(mod(iB.x,4.),floor(iB.x/4.)); tc=(ce+vec2(position.x+.5,.5-position.y))/vec2(4.,2.); tc.y=1.-tc.y; al=vec2(a,iB.z); gl_Position=a<.004?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(w,1.); }`;
const PUFF = `precision highp float; precision highp sampler2D; in vec2 tc; in vec3 w; flat in vec2 al; out vec4 o; uniform sampler2D uPu; NOISE ${AIR}
void main(){ vec3 V=w-cameraPosition; float D=length(V); V/=D; vec2 f=fract(tc*vec2(4.,2.)); vec3 t=texture(uPu,tc).rgb; float a=t.z*smoothstep(0.,.04,min(min(f.x,1.-f.x),min(f.y,1.-f.y))); float n=n2(tc*vec2(46.,30.)+al.y*20.); a*=mix(1.,smoothstep(.10,.75,n+a*.7),.55*smoothstep(120.,20.,D)); a*=al.x; if(a<.003) discard; float mu=max(dot(V,SUN),0.), s=toSun(V);
  vec3 c=vec3(.0045,.0155,.0210)+vec3(.019,.054,.066)*t.g*t.g*(.6+.4*s)+vec3(1.,.84,.44)*pow(t.r,3.2)*(.022+.10*sq(s*s)+.80*pow(mu,12.)); c+=WARM*uLampK*.02*t.g; c*=1.-.93*uNight; c=mix(c,haze(V),1.-exp(-D*.0030)); o=vec4(c*a*dim(),a); }`;
const DUSV = `in vec4 a; uniform float uPx; ${AIR} out float al; void main(){ vec3 B=vec3(34.,26.,40.); vec3 p=a.xyz*B+vec3(sin(uT*.3+a.w*40.)*.8,-uT*.35,uT*2.2); p=mod(p-cameraPosition+B*.5,B)-B*.5; float D=length(p); vec3 d=p/D; vec4 v=viewMatrix*vec4(p+cameraPosition,1.); gl_Position=projectionMatrix*v; float s=uPx*(.010+.018*a.w*a.w)*projectionMatrix[1][1]*.5/max(.3,-v.z), S=clamp(s,1.4,uPx*.012); gl_PointSize=S; float tw=pow(.5+.5*sin(uT*(1.5+3.*a.w)+a.x*90.+dot(p,vec3(.5))),6.);
  al=min(1.,s*s/(S*S))*smoothstep(1.,3.,D)*smoothstep(20.,10.,D)*(.05+2.2*tw*pow(max(dot(d,SUN),0.),3.))*(1.-uNight); }`;

/* ---- geometry ---- */
// The sheet, cut along every crease it will ever have. Vertices carry the flat place (x,y), the stack order, which creases move them, and where they end up when folded.
function sheet() {
  const N0 = [0, L], rad = Math.PI / 180, dirs = [22.5, 45, 67.5].map((d) => [Math.cos(d * rad), Math.sin(d * rad)]); // outward normals of the lines through the nose
  const cut = (poly, fn) => { const A = [], B = []; for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length], a = fn(p), b = fn(q); if (a <= 1e-9) A.push(p); if (a >= -1e-9) B.push(p); if ((a < -1e-9 && b > 1e-9) || (a > 1e-9 && b < -1e-9)) { const t = a / (a - b), m = p.map((v, k) => v + (q[k] - v) * t); A.push(m); B.push(m); } } const ok = (P) => { let s = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; s += p[0] * q[1] - q[0] * p[1]; } return P.length > 2 && Math.abs(s) > 1e-6; }; return [A, B].filter(ok); };
  const refl = (p, n) => { const d = (p[0] - N0[0]) * n[0] + (p[1] - N0[1]) * n[1]; return [p[0] - 2 * d * n[0], p[1] - 2 * d * n[1]]; }, out = [];
  let P = [[[0, 0], [0.5, 0], [0.5, L], [0, L]]]; for (const n of dirs) P = P.flatMap((p) => cut(p, (v) => v[0] * n[0] + (v[1] - L) * n[1])); for (const y of [0.3625, 0.725, 1.0875]) P = P.flatMap((p) => cut(p, (v) => v[1] - y));
  for (const p of P) { const c = p.reduce((a, v) => [a[0] + v[0] / p.length, a[1] + v[1] / p.length], [0, 0]), side = dirs.map((n) => c[0] * n[0] + (c[1] - L) * n[1] > 0), f1 = side[1], f2 = side[0] && !side[2]; // corner; the second fold takes b and the outer half of the corner
    let Q = [p.map((v) => { let q = v; if (f1) q = refl(q, dirs[1]); if (f2) q = refl(q, dirs[0]); return [v[0], v[1], q[0], q[1]]; })]; Q = Q.flatMap((x) => cut(x, (v) => v[2] - 0.115)); Q = Q.flatMap((x) => cut(x, (v) => v[2] - 0.3));
    for (const x of Q) { const cx = x.reduce((a, v) => a + v[2] / x.length, 0); out.push({ v: x, f: [f1 ? 1 : 0, f2 ? 1 : 0, cx > 0.115 ? 1 : 0], z: side[2] ? 1 : f1 ? 2 : f2 ? 3 : 0 }); } }
  const pos = [], F = [], q = [], idx = []; for (const s of [1, -1]) for (const o of out) { const b = pos.length / 3; for (const v of o.v) { pos.push(v[0], v[1], o.z); F.push(...o.f, s); q.push(Math.max(0, v[2]), v[3]); } for (let i = 1; i < o.v.length - 1; i++) idx.push(b, b + i, b + i + 1); }
  return { pos, F, q, idx };
}
class Boxes {
  constructor() { this.p = []; this.n = []; this.k = []; this.i = []; }
  // bevelled box between two corners, optional turn about its own middle
  box(cx, cy, cz, w, h, d, { b = 0.03, m = 0, ao = 1, rz = 0, rx = 0 } = {}) {
    const H = [w / 2, h / 2, d / 2], bb = Math.min(b, H[0] * 0.8, H[1] * 0.8, H[2] * 0.8), cz1 = Math.cos(rz), sz = Math.sin(rz), cx1 = Math.cos(rx), sx = Math.sin(rx); const T = (v) => { let [x, y, z] = v; [x, y] = [x * cz1 - y * sz, x * sz + y * cz1]; [y, z] = [y * cx1 - z * sx, y * sx + z * cx1]; return [x, y, z]; };
    const add = (vs, n) => { const o = this.p.length / 3, N = T(n), c = vs.map(T); for (const v of c) { this.p.push(v[0] + cx, v[1] + cy, v[2] + cz); this.n.push(...N); this.k.push(m, ao); } const [a, q, r] = c, e = [q[0] - a[0], q[1] - a[1], q[2] - a[2]], f = [r[0] - a[0], r[1] - a[1], r[2] - a[2]], g = (e[1] * f[2] - e[2] * f[1]) * N[0] + (e[2] * f[0] - e[0] * f[2]) * N[1] + (e[0] * f[1] - e[1] * f[0]) * N[2]; const I = g > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]; this.i.push(...I.map((x) => x + o)); };
    for (let ax = 0; ax < 3; ax++) for (const s of [1, -1]) { const u = (ax + 1) % 3, v = (ax + 2) % 3, P = (a, c) => { const r = [0, 0, 0]; r[ax] = s * H[ax]; r[u] = a * (H[u] - bb); r[v] = c * (H[v] - bb); return r; }, n = [0, 0, 0]; n[ax] = s; add([P(-1, -1), P(1, -1), P(1, 1), P(-1, 1)], n); }
    if (b > 0) for (let ax = 0; ax < 3; ax++) { const u = (ax + 1) % 3, v = (ax + 2) % 3; for (const s of [1, -1]) for (const t of [1, -1]) { const P = (e, on) => { const r = [0, 0, 0]; r[ax] = e * (H[ax] - bb); r[u] = s * (H[u] - (on ? 0 : bb)); r[v] = t * (H[v] - (on ? bb : 0)); return r; }, n = [0, 0, 0]; n[u] = s * 0.7071; n[v] = t * 0.7071; add([P(-1, 1), P(1, 1), P(1, 0), P(-1, 0)], n); } }
  }
  geo(THREE) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('k', new THREE.Float32BufferAttribute(this.k, 2)); g.setIndex(this.i); return g; }
}
function leaf() { // one half flap: hinge along y = .006, outer corners rounded, 24 mm thick
  const W = 0.485, r = 0.075, z = 0.012, o = [[-W, 0.006], [W, 0.006]]; for (let i = 0; i <= 5; i++) { const a = (i / 5) * Math.PI / 2; o.push([W - r + Math.cos(a) * r, HALF - r + Math.sin(a) * r]); } for (let i = 0; i <= 5; i++) { const a = Math.PI / 2 + (i / 5) * Math.PI / 2; o.push([-W + r + Math.cos(a) * r, HALF - r + Math.sin(a) * r]); }
  const p = [], n = [], I = []; for (const s of [1, -1]) { const b = p.length / 3; for (const [x, y] of o) { p.push(x, y, s * z); n.push(0, 0, s); } for (let i = 1; i < o.length - 1; i++) I.push(b, ...(s > 0 ? [b + i, b + i + 1] : [b + i + 1, b + i])); }
  for (let i = 0; i < o.length; i++) { const a = o[i], c = o[(i + 1) % o.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, N = [(c[1] - a[1]) / l, -(c[0] - a[0]) / l, 0], b = p.length / 3; p.push(...a, z, ...c, z, ...c, -z, ...a, -z); n.push(...N, ...N, ...N, ...N); I.push(b, b + 2, b + 1, b, b + 3, b + 2); }
  return { p, n, I };
}
async function glyphs(THREE) { // 26 capitals in the site's own condensed face, a little worn
  try { await Promise.all([document.fonts.load('800 160px "Mona Grain"', 'CASE'), document.fonts.load('800 160px "Mona Sans"', 'CASE')]); } catch (e) { /* whatever is there */ }
  const cw = 146, h = 212, c = document.createElement('canvas'); c.width = cw * 7; c.height = h * 4; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#f00'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.font = '800 206px "Mona Grain","Mona Sans",sans-serif'; const cap = g.measureText('H').actualBoundingBoxAscent;
  for (let i = 0; i < 26; i++) { const t = String.fromCharCode(65 + i), w = g.measureText(t).width, k = Math.min(1, (cw * 0.80) / w), x = (i % 7) * cw + cw / 2, y = Math.floor(i / 7) * h + h / 2; g.save(); g.beginPath(); g.rect(x - cw / 2, y - h / 2, cw, h); g.clip(); g.translate(x, y + cap / 2); g.scale(k, 1); g.fillText(t, 0, 0); g.restore(); }
  let s = 77; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647); g.globalCompositeOperation = 'destination-out'; g.globalCompositeOperation = 'multiply'; for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(0,0,0,${0.12 + R() * 0.4})`; g.fillRect(R() * c.width, R() * c.height, 0.6 + R() * 1.8, 0.6 + R() * 1.8); } g.globalCompositeOperation = 'lighter'; g.lineWidth = 0.8; for (let i = 0; i < 260; i++) { g.strokeStyle = `rgba(0,${60 + R() * 150 | 0},0,1)`; const x = R() * c.width, y = R() * c.height, a = Math.PI / 2 + (R() - 0.5) * 0.9, l = 8 + R() * 46; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8; t.needsUpdate = true; return t;
}

export default {
  id: 'planes',
  async create({ THREE, renderer: R, phone, noise, tex, remap, smooth, damp, clamp }) {
    const TAB = document.documentElement.classList.contains('tab'), isTall = (a) => (TAB ? a < 0.95 : phone), yieldNow = () => new Promise((r) => setTimeout(r)); // tablets pick their framing by the shape of the frame, live
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 0.12, 900); camera.rotation.order = 'YXZ'; const pT = spline(PATH.tall), pW = spline(PATH.wide), C = new Float64Array(7), rad = Math.PI / 180, V3 = THREE.Vector3, V4 = THREE.Vector4, u = (v) => ({ value: v });
    const rnd = ((s) => () => ((s = (s * 16807) % 2147483647) / 2147483647))(70010);
    const [pu, gl] = await Promise.all([tex('media/w3/planes-puffs.webp', { mip: true, aniso: 1 }), glyphs(THREE)]);

    /* the cloud sea: height, then light and shade from it */
    const N = 1024, rt = (o) => new THREE.WebGLRenderTarget(N, N, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: false, ...o }), ra = rt(), rb = rt(); { const FS = 'out vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }', q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), sc = new THREE.Scene(), cm = new THREE.Camera(), old = R.getRenderTarget(); q.frustumCulled = false; sc.add(q);
      const run = (f, un, t) => { q.material = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FS, fragmentShader: f, uniforms: un, depthTest: false, depthWrite: false }); R.setRenderTarget(t); R.render(sc, cm); R.setRenderTarget(old); }; run(BAKE_H, {}, ra); await yieldNow(); run(BAKE_L, { a: u(ra.texture) }, rb); ra.dispose(); }
    await yieldNow();
    const U = { uCl: u(rb.texture), uGl: u(gl), uPu: u(pu), uHole: u(new V3(...HOLE)), uLamp: u(new V3(0, -999, 0)), uLampK: u(0), uT: u(0), uOff: u(0), uHk: u(0), uRed: u(0), uNight: u(0), uStrip: u(1), uS: u(0), uPa: u(0.001), uN: u(phone ? 11 : 15), uPx: u(600), uAsp: u(1), uFl: u(new V3(15, 7, 0)), uPt: u(new V4()), uTap: u([0, 1, 2, 3].map(() => new V4(0, 0, -1, 0))), uGu: u([0, 1, 2].map(() => new V4(0, 0, -1, 0))), uAge: u(0), uDim: u(new V4()), uRes: u(new THREE.Vector2(1, 1)), uB: u(new THREE.Matrix3()), uBp: u(new V3(0, 60, 0)) };
    const rowGlsl = `float ROWY(float r){ return r<.5?${f1(ROWY[0] + YB)}:r<1.5?${f1(ROWY[1] + YB)}:r<2.5?${f1(YB)}:r<3.5?${f1(ROWY[3] + YB)}:${f1(ROWY[4] + YB)}; }\n`, rowLocal = `float ROWY(float r){ return r<.5?${f1(ROWY[0])}:r<1.5?${f1(ROWY[1])}:r<2.5?0.:r<3.5?${f1(ROWY[3])}:${f1(ROWY[4])}; }\n`;
    const mat = (vs, fs, o = {}) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, vertexShader: vs, fragmentShader: fs.replace('NOISE', noise + DIM), ...o }), put = (g, m, order) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = order; scene.add(o); return o; };

    /* 70 modules, three leaves each */
    const target = (r, c) => { const t = TEXT[r]; const x = t.charCodeAt(c - 1) - 65; return c >= 1 && x >= 0 && x < 26 ? x : 26; }, relOf = (c, r, l) => 0.300 + 0.115 * ((13 - c) / 13 * 0.55 + (4 - r) / 4 * 0.45) + 0.022 * rndA[c + r * 14] + l * 0.0075, rndA = Array.from({ length: 70 }, rnd);
    const lf = leaf(), fg = new THREE.InstancedBufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(lf.p, 3)); fg.setAttribute('normal', new THREE.Float32BufferAttribute(lf.n, 3)); fg.setIndex(lf.I); const aM = [], aC = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) for (let p = 0; p < 3; p++) { aM.push(c, r, p, [-0.07, -0.035, 0.01, 0.045, 0.065][r] + c * 0.0048 + 0.012 * rndA[(c * 5 + r * 11) % 70]); aC.push(relOf(c, r, 0), target(r, c)); }
    fg.setAttribute('aM', new THREE.InstancedBufferAttribute(new Float32Array(aM), 4)); fg.setAttribute('aC', new THREE.InstancedBufferAttribute(new Float32Array(aC), 2)); fg.instanceCount = 210;
    const flaps = put(fg, mat(rowGlsl + FLAPV, FLAPF), 1);

    /* the thing it hangs on */
    const B = new Boxes(), W = COLS * PX, top = 5.02, bot = -5.02; const Y = (y) => y + YB;
    B.box(0, Y(0), -0.62, W + 0.5, 10.1, 1.0, { b: 0.05, ao: 0.8 }); B.box(0, Y(0), -0.10, W + 0.1, 9.7, 0.1, { b: 0, ao: 0.25 });
    for (const s of [1, -1]) B.box(s * (W / 2 + 0.24), Y(0), 0.02, 0.36, 10.1, 0.56, { b: 0.05 }); B.box(0, Y(top - 0.18), 0.02, W + 0.84, 0.44, 0.56, { b: 0.05 }); B.box(0, Y(bot + 0.18), 0.02, W + 0.84, 0.44, 0.56, { b: 0.05 });
    for (const y of [1.0, -1.0]) B.box(0, Y(y), 0.03, W, 0.34, 0.5, { b: 0.045 }); for (const y of [2.775, -2.775]) B.box(0, Y(y), 0.0, W, 0.075, 0.30, { b: 0.015, ao: 0.7 });
    for (let c = 0; c <= COLS; c++) for (const [y, h] of [[2.775, 3.1], [0, 1.55], [-2.775, 3.1]]) B.box((c - 7) * PX, Y(y), 0.0, 0.05, h, 0.24, { b: 0.01, ao: 0.6 });
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) for (const s of [1, -1]) B.box((c - 6.5) * PX + s * 0.492, Y(ROWY[r]), 0.10, 0.045, 0.10, 0.11, { b: 0.012, m: 1 }); // axle ends
    B.box(0, Y(5.72), 1.05, W + 1.3, 0.10, 2.9, { b: 0.03, m: 0, rx: -0.10 }); B.box(0, Y(5.58), 2.42, W + 1.3, 0.34, 0.10, { b: 0.03 }); B.box(0, Y(5.52), 2.18, W - 0.2, 0.05, 0.14, { b: 0, m: 2 }); for (let i = 0; i < 6; i++) B.box(-7 + i * 2.8, Y(5.38), 0.7, 0.09, 0.5, 1.7, { b: 0.02, m: 1 }); // hood, lamp, brackets
    for (const s of [1, -1]) { B.box(s * 5.2, Y(-31), -1.55, 0.62, 74, 0.10, { b: 0.02, m: 1 }); B.box(s * 5.2, Y(-31), -2.25, 0.62, 74, 0.10, { b: 0.02, m: 1 }); B.box(s * 5.2, Y(-31), -1.9, 0.12, 74, 0.62, { b: 0.01, m: 1, ao: 0.6 }); for (let k = 0; k < 3; k++) B.box(s * 5.2, Y(4 - k * 4), -1.25, 0.8, 0.3, 0.5, { m: 1 }); }
    for (let k = 0; k < 6; k++) for (const s of [1, -1]) B.box(0, Y(-9.6 - k * 7.2), -1.9 + s * 0.09, Math.hypot(10.4, 7.2), 0.16, 0.10, { b: 0.02, m: 1, rz: s * Math.atan2(7.2, 10.4) }); for (let k = 0; k < 7; k++) B.box(0, Y(-6 - k * 7.2), -1.9, 10.4, 0.24, 0.24, { b: 0.03, m: 1 });
    B.box(0, Y(-6.1), 0.55, W + 2.6, 0.09, 1.5, { b: 0.02, m: 1 }); B.box(0, Y(-6.28), 1.28, W + 2.6, 0.26, 0.08, { b: 0.02, m: 1 }); B.box(0, Y(-6.28), -0.18, W + 2.6, 0.26, 0.08, { b: 0.02, m: 1 }); for (const y of [-5.55, -5.05]) B.box(0, Y(y), 1.27, W + 2.6, 0.045, 0.045, { b: 0.01, m: 1 }); for (let i = 0; i < 13; i++) B.box(-8.6 + i * (17.2 / 12), Y(-5.58), 1.27, 0.05, 1.06, 0.05, { b: 0.01, m: 1 }); // walkway with a rail: this is how big it is
    for (const x of [6.35, 6.85]) B.box(x, Y(-22), -1.35, 0.05, 32, 0.05, { b: 0.01, m: 1 }); for (let i = 0; i < 48; i++) B.box(6.6, Y(-6.6 - i * 0.62), -1.35, 0.5, 0.035, 0.035, { b: 0, m: 1 });
    for (const s of [1, -1]) for (const [z, a] of [[-15, 1]]) { const len = Math.hypot(46, z), rx = Math.atan2(z, 46); B.box(s * 7.6, Y(4.4 - 23), -1.2 + (z / 2) * a, 0.045, len, 0.045, { b: 0, m: 1, rx: -rx }); }
    put(B.geo(THREE), mat(FRV, FRF), 2);
    await yieldNow();

    /* the cards */
    const sh = sheet(), cg = new THREE.InstancedBufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(sh.pos, 3)); cg.setAttribute('aF', new THREE.Float32BufferAttribute(sh.F, 4)); cg.setAttribute('aQ', new THREE.Float32BufferAttribute(sh.q, 2)); cg.setIndex(sh.idx);
    const iH = [], iM = [], iC = []; for (let l = 0; l < LAY; l++) for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { iH.push(rnd(), rnd(), rnd(), rnd()); iM.push(c, r, l * 9 / (LAY - 1), relOf(c, r, l * 9 / (LAY - 1))); iC.push(target(r, c), 0); }
    const IA = (a, n) => new THREE.InstancedBufferAttribute(new Float32Array(a), n); cg.setAttribute('iH', IA(iH, 4)); cg.setAttribute('iM', IA(iM, 4)); cg.setAttribute('aC', IA(iC, 2)); cg.instanceCount = CARDS;
    const cards = put(cg, mat(rowLocal + CARDV, CARDF, { side: THREE.DoubleSide }), 0);

    /* sky and sea */
    put(new THREE.SphereGeometry(1, 24, 16), mat('out vec3 d; void main(){ d=position; vec4 p=projectionMatrix*viewMatrix*vec4(cameraPosition+position*400.,1.); gl_Position=p.xyww; gl_Position.z*=.99999; }', SKYF, { side: THREE.BackSide, depthWrite: false }), 5);

    /* wisps: x y z width, picture, strength */
    const PF = [[-78, -10, -330, 190, 0, 0.9], [120, 2, -380, 230, 4, 0.9], [20, -16, -440, 260, 5, 0.8], [-150, 8, -300, 180, 1, 0.9], [-46, -6, -150, 74, 4, 0.95], [58, 2, -170, 90, 0, 0.95], [-34, 24, -210, 60, 6, 0.8], [44, 34, -230, 80, 7, 0.8], [30, 20, -118, 44, 1, 0.9], [-30, 34, -120, 50, 3, 0.85], [-44, -10, -62, 58, 5, 0.95], [40, -8, -78, 62, 0, 0.95], [22, 10, -60, 34, 6, 0.85], [-19, 21, -66, 34, 4, 0.9], [3, 11, -58, 30, 7, 0.75], [11, 25, -56, 28, 3, 0.75], [-7, 15, -50, 24, 2, 0.7], [-13, -12, 5, 20, 2, 0.8], [14, -13, 2, 22, 6, 0.85], [16, -17, 14, 20, 7, 0.8], [3, -21, 17, 24, 3, 0.7], [-16, 3, -176, 34, 1, 0.8], [24, -2, -196, 36, 4, 0.85], [-12, -12, -206, 34, 5, 0.9], [15, -16, -222, 34, 0, 0.9]].sort((a, b) => a[2] - b[2]);
    const wg = new THREE.InstancedBufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3)); wg.setIndex([0, 1, 2, 0, 2, 3]); wg.setAttribute('iA', IA(PF.flatMap((p) => [p[0], p[1] + YB, p[2], p[3]]), 4)); wg.setAttribute('iB', IA(PF.flatMap((p, i) => [p[4], p[5], (i * 0.377) % 1, i % 2]), 4)); wg.instanceCount = PF.length;
    put(wg, mat(PUFV, PUFF, { side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }), 6);
    { const n = phone ? 260 : 420, g = new THREE.BufferGeometry(), a = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) a[i] = rnd(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('a', new THREE.BufferAttribute(a, 4)); const o = new THREE.Points(g, mat(DUSV, 'precision highp float; in float al; out vec4 o; void main(){ float d=length(gl_PointCoord-.5)*2.; o=vec4(vec3(1.,.90,.58)*al*exp(-d*d*4.)*(1.-smoothstep(.75,1.,d)),0.); }', { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor })); o.frustumCulled = false; o.renderOrder = 7; scene.add(o); }

    const ray = new THREE.Raycaster(), nd = new THREE.Vector2(), hp = new V3(), taps = U.uTap.value, gusts = U.uGu.value; let tn = 0, gn = 0, S = 0, idle = 0, lit = false;
    // where a screen point meets the face of the board; false when it misses
    const onBoard = (x, y) => { camera.updateMatrixWorld(); ray.setFromCamera(nd.set(x, y), camera); const o = ray.ray.origin, d = ray.ray.direction; const t = (0.1 - o.z) / d.z; hp.copy(d).multiplyScalar(t > 0 && t < 80 ? t : 16).add(o); return t > 0 && Math.abs(hp.x) < 7.6 && Math.abs(hp.y - YB) < 5.1; };
    // the eye of the next chapter at the same moment of the handover
    const bm = new THREE.Matrix4(), be = new THREE.Euler(0, 0, 0, 'YXZ'), D = new Float64Array(6), nT = spline(NEXT.tall), nW = spline(NEXT.wide), below = (s, tall) => { (tall ? nT : nW)(s - 2, D); U.uBp.value.set(D[0], D[1], D[2]); be.set(D[4] * rad, D[3] * rad, D[5] * rad); U.uB.value.setFromMatrix4(bm.makeRotationFromEuler(be)); };
    return {
      scene, camera, bloom: 0.2, exposure: 1.3, cutIn: [0.5, 0.6], cutOut: [0.5, 0.5], life: [0.03, 0.2],
      tap(x, y) {
        if (S < 0.42 && onBoard(x, y)) taps[tn++ % 4].set(hp.x, hp.y - YB, 0, 5.2);
        if (S > 0.32) { const k = Math.tan(camera.fov * rad / 2); gusts[gn++ % 3].set((x + camera.projectionMatrix.elements[8]) * k * camera.aspect, y * k, 0, phone ? 0.42 : 0.40); }
      },
      update({ s, t, dt, ptr, w, h, reduced }) {
        S = s = clamp(s, -1.1, 2.05); dt = Math.min(dt || 0, 0.05); const tall = isTall(camera.aspect), life = reduced ? 0 : 1; (tall ? pT : pW)(s, C); if (tall && camera.aspect < 0.587) C[6] = 2 * Math.atan(Math.tan(C[6] * rad / 2) * 0.587 / camera.aspect) / rad; // a narrower phone sees as much of the rows
        // on a wide screen the words stand on the left, so the lens is shifted: the subject sits right of the middle without turning the camera
        const k = Math.tan(C[6] * rad / 2), sh = tall ? 0 : -0.36 * smooth(remap(s, -0.75, -0.1)) * (1 - smooth(remap(s, 1.02, 1.7))), fo = sh * k * camera.aspect * 35; if (Math.abs(camera.fov - C[6]) > 1e-3 || Math.abs(camera.filmOffset - fo) > 1e-3) { camera.fov = C[6]; camera.filmOffset = fo; camera.updateProjectionMatrix(); }
        camera.position.set(C[0] + ptr.sx * 0.3 * ptr.on, C[1] + YB + ptr.sy * 0.2 * ptr.on, C[2]); camera.rotation.set((C[4] + ptr.sy * 0.8 * ptr.on) * rad, (C[3] - ptr.sx * 1.1 * ptr.on) * rad, C[5] * rad);
        U.uS.value = s; U.uT.value = t * life; U.uOff.value = t * life * 2.6; U.uPa.value = 2 * k / h; U.uPx.value = h; U.uHk.value = smooth(remap(s, 0.95, 1.4)); U.uRes.value.set(w, h); { const e = smooth(remap(s, -0.45, 0)) * (1 - smooth(remap(s, 1.05, 1.45))); if (tall) U.uDim.value.set(0.72 * e, 0, 0, 0); else U.uDim.value.set(0, 0.68 * e, 0.35 * e, 0); } if (s > 1) { below(s, tall); camera.updateMatrixWorld(); hp.set(HOLE[0], BASE + 10, HOLE[1]).project(camera); const a = smooth(remap(s, 1.45, 1.6)), c = (v, m) => clamp(v * 0.5 + 0.5, m, 1 - m); this.cutOut[0] = c(hp.x, 0.28) * (1 - a) + 0.5 * a; this.cutOut[1] = c(hp.y, 0.28) * (1 - a) + 0.5 * a; } U.uStrip.value = 1 - 0.58 * smooth(remap(s, 0.285, 0.36)); U.uNight.value = 0.86 * smooth(remap(s, 1.4, 1.95)); U.uRed.value = 1 - smooth(remap(s, -0.95, -0.3)); U.uFl.value.set(tall ? 11 : 14, tall ? 9 : 8, tall ? 0 : 5.5);
        flaps.visible = s < 0.75; cards.visible = s > 0.29;
        const push = (T, n) => { if (T.z >= 0) { T.z += dt; if (T.z > n) T.z = -1; } }; for (const T of taps) push(T, 2.6); for (const T of gusts) push(T, 4.5);
        // left alone, the board still corrects itself: one module at a time turns over
        if (life && s > 0.16 && s < 0.3) { idle += dt; if (idle > 2.4) { idle = 0; const c = Math.floor((t * 7.3) % 14), r = Math.floor((t * 3.1) % 5); taps[tn++ % 4].set((c - 6.5) * PX, -(r - 2) * PY, 0, 0.5); } }
        if (ptr.on > 0.01) { const hit = s < 0.45 && onBoard(ptr.sx, ptr.sy); if (!hit) { onBoard(ptr.sx, ptr.sy); hp.copy(ray.ray.direction).multiplyScalar(s < 0.4 ? 14 : 11).add(ray.ray.origin); } else hp.z += 1.5; const L0 = U.uLamp.value; if (!lit) L0.copy(hp); else L0.set(damp(L0.x, hp.x, 10, dt), damp(L0.y, hp.y, 10, dt), damp(L0.z, hp.z, 10, dt)); lit = true; } else lit = false;
        U.uLampK.value = ptr.on * (s < 0.45 ? 0.75 : 0.9) * smooth(remap(s, -0.9, -0.5)); U.uPt.value.set((ptr.sx + camera.projectionMatrix.elements[8]) * k * camera.aspect, ptr.sy * k, ptr.on * (ptr.ghost ? 0.7 : 1), tall ? 0.19 : 0.17);
      },
    };
  },
  _test: { spline, PATH, ROWY, PX, YB },
};
