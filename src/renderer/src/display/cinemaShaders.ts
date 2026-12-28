import type {Cinematic,Scene} from './looks'
import {motionBodies} from './motionShaders'
import {stillBodies} from './stillShaders'

/** Shared helpers. Every scene is generated from maths: no video, no image files, no network. */
const head=`#version 300 es
precision highp float;
uniform vec2 R; uniform float T; out vec4 o;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec2 hash2(vec2 p){float n=hash(p);return vec2(n,hash(p+n+17.3));}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
const mat2 M=mat2(.8,.6,-.6,.8);
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*noise(p);p=M*p*2.03+11.7;a*=.5;}return v;}
float fbm3(vec2 p){float v=0.,a=.55;for(int i=0;i<3;i++){v+=a*noise(p);p=M*p*2.03+11.7;a*=.5;}return v;}
// Soft floating points of light. k = cells across, s = size, drift moves them.
float motes(vec2 p,float k,float s,vec2 drift,float seed){
 vec2 q=p*k-drift*T;vec2 i=floor(q),f=fract(q)-.5;vec2 h=hash2(i+seed);
 float on=step(.45,h.x);vec2 c=(h-.5)*.62+.1*vec2(sin(T*.5+h.x*40.),cos(T*.4+h.y*40.));
 float d=length(f-c);float tw=.55+.45*sin(T*(.5+h.y*1.4)+h.x*60.);
 return on*tw*smoothstep(s*(.4+h.y),0.,d);}
float stars(vec2 p,float k,float seed){
 vec2 q=p*k;vec2 i=floor(q),f=fract(q)-.5;vec2 h=hash2(i+seed);
 float b=pow(hash(i+seed*3.1),14.);float d=length(f-(h-.5)*.7);
 float tw=.65+.35*sin(T*(1.+h.x*2.5)+h.y*50.);
 return b*tw*(smoothstep(.09,0.,d)+.1*smoothstep(.3,0.,d));}
vec3 film(vec3 c){c=max(c,0.);return clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.);}
`
const tail=`
void main(){vec2 p=(2.*gl_FragCoord.xy-R)/R.y;vec3 c=scene(p);
 vec2 v=gl_FragCoord.xy/R-.5;c*=1.-.75*dot(v,v);
 c=pow(film(c*.66),vec3(.4545));
 c=mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,1.18);
 // A breath of noise keeps big gradients from banding on projectors.
 c+=(hash(gl_FragCoord.xy+fract(T)*91.)-.5)/170.;o=vec4(c,1);}
`
const bodies:Record<Cinematic,string>={
Glory:`
vec3 scene(vec2 p){
 vec2 s=vec2(.3*sin(T*.06),1.32),d=p-s;float a=atan(d.x,-d.y),r=length(d);
 float ray=noise(vec2(a*6.+T*.08,T*.1))*noise(vec2(a*15.-T*.11,T*.13+9.))*1.9;
 ray+=.3*noise(vec2(a*38.+T*.05,T*.2));
 float haze=fbm(p*1.5+vec2(T*.05,-T*.035)),fall=exp(-r*.58);
 vec3 c=vec3(.012,.006,.012)+vec3(.05,.016,.03)*haze;
 c+=mix(vec3(.85,.26,.06),vec3(1.,.74,.38),fall)*pow(ray,1.8)*fall*(.35+haze*1.2)*2.1;
 c+=vec3(1.,.7,.34)*exp(-r*2.3)*1.7+vec3(1.,.93,.8)*exp(-r*5.5)*3.;
 float dust=motes(p,5.,.055,vec2(.1,-.16),1.)+.7*motes(p*M,9.,.06,vec2(-.12,-.2),7.)+.5*motes(p,15.,.08,vec2(.2,-.3),3.);
 c+=vec3(1.,.77,.42)*dust*(.12+1.5*fall)*(.4+ray);
 return c;}`,
Heavens:`
vec3 scene(vec2 p){
 float t=T*.012;mat2 r=mat2(cos(t),-sin(t),sin(t),cos(t));vec2 q=r*p;
 vec2 w=vec2(fbm(q*1.1+T*.012),fbm(q*1.1+5.2-T*.01));
 float n=fbm(q*1.5+2.2*w),m=fbm(q*2.6-1.7*w+9.);
 float band=exp(-pow(dot(q,normalize(vec2(-.55,1.)))+.25*(w.x-.5),2.)*3.6);
 vec3 c=vec3(.004,.007,.022);
 c+=mix(vec3(.03,.07,.33),vec3(.42,.06,.4),smoothstep(.35,.7,n))*pow(n,2.2)*(.35+1.9*band);
 c+=vec3(1.,.42,.2)*pow(m*band,3.)*3.2+vec3(.1,.4,.6)*pow(w.y,4.)*1.3;
 c*=1.-.75*smoothstep(.48,.75,m)*band*(1.-smoothstep(.55,.8,n));
 float s=stars(q,9.,1.)*2.2+stars(q*M,17.,5.)*1.5+stars(q,34.,9.)*(1.+2.*band)+stars(q*M,60.,13.)*(.7+2.*band);
 c+=mix(vec3(.75,.85,1.),vec3(1.,.86,.7),hash(floor(q*17.)))*s;
 return c;}`,
'Northern Lights':`
vec3 sky(vec2 p){
 vec3 c=mix(vec3(.004,.016,.04),vec3(.002,.004,.018),clamp(p.y,0.,1.));
 c+=vec3(.8,.9,1.)*(stars(p,14.,2.)+.8*stars(p*M,31.,6.));
 for(int i=0;i<6;i++){float f=float(i);
  float x=p.x*(.62+.09*f)+f*3.7;
  float bend=(fbm3(vec2(x*1.1+T*.035*(1.+.2*f),f*2.+T*.03))-.5)*1.25;
  float y=p.y-(-.12+.11*f)-bend;
  float fold=noise(vec2(x*3.2+bend*5.+T*.07,f+T*.05));
  float rays=.45+.55*noise(vec2(x*24.+bend*18.+T*.15,T*.12+f));
  float glow=smoothstep(-.1-.12*fold,.09,y)*exp(-max(y,0.)*(2.1+1.2*fold));
  vec3 tint=mix(vec3(.06,1.,.45),vec3(.3,.18,1.),smoothstep(.02,.6,y));
  tint=mix(tint,vec3(1.,.12,.5),smoothstep(.42,1.,y)*.6);
  c+=tint*glow*rays*pow(fold,2.1)*1.05;}
 return c;}
float ridge(float x,float s){return fbm(vec2(x*1.3+s,s))*.5-.62;}
vec3 scene(vec2 p){
 float shore=-.52;bool lake=p.y<shore;vec2 q=p;
 if(lake){float z=(shore-p.y);q.y=2.*shore-p.y;
  q.x+=(noise(vec2(p.x*7.,p.y*46.-T*.5))-.5)*.16*z*2.;q.y+=(noise(vec2(p.x*4.,p.y*70.+T*.6))-.5)*.2*z;}
 vec3 c=sky(q);
 float far=ridge(q.x*.8,3.),near=ridge(q.x*1.5,8.)-.05;
 c=mix(c,vec3(.006,.02,.034)+c*.05,smoothstep(.004,-.004,q.y-far));
 c=mix(c,vec3(.001,.004,.008),smoothstep(.004,-.004,q.y-near));
 if(lake)c=c*.62+vec3(.0,.006,.012);
 return c;}`,
'Rose Window':`
const float TAU=6.28318;
vec3 jewel(float h){
 vec3 a=vec3(.02,.09,.75),b=vec3(.75,.015,.06),g=vec3(1.,.42,.03),v=vec3(.3,.03,.62),e=vec3(.0,.42,.3);
 h=fract(h)*5.;return h<1.?a:h<2.?b:h<3.?g*.62:h<4.?v:e;}
// One ring of n arched panes between two radii. x = distance to the lead, y = pane id.
vec2 ring(float r,float a,float n,float r0,float r1){
 float k=a*n/TAU,id=floor(k),x=(fract(k)-.5)*TAU/n*r;
 float u=clamp((r-r0)/(r1-r0),0.,1.);float half_=.5*TAU/n*r*pow(sin(3.14159*pow(u,.8)),.42);
 float petal=half_-abs(x);
 if(petal>0.)return vec2(min(petal,min(r-r0,r1-r)),id);
 return vec2(min(-petal,min(r-r0,r1-r)),id+floor(step(0.,x))+71.);}
vec3 scene(vec2 p){
 p*=.94;float r=length(p),a=atan(p.y,p.x)+3.14159;
 vec2 sun=vec2(.75*sin(T*.11),.45*cos(T*.083));
 float light=.32+1.7*exp(-dot(p-sun,p-sun)*2.1)+.45*fbm3(p*2.+T*.07);
 vec2 g;float hue;
 if(r<.2){g=ring(r,a,8.,.0,.2);hue=.45+(g.y>70.?.0:.2);}
 else if(r<.52){g=ring(r,a,12.,.2,.52);hue=g.y>70.?.25:mod(g.y,2.)<1.?.05:.65;}
 else if(r<.8){g=ring(r,a+TAU/48.,24.,.52,.8);hue=g.y>70.?.45:mod(g.y,3.)<1.?.25:mod(g.y,3.)<2.?.05:.85;}
 else {g=ring(r,a,36.,.8,1.);hue=g.y>70.?.05:mod(g.y,2.)<1.?.45:.65;}
 vec3 c;
 if(r<1.){
  // Each pane is pieced from smaller, uneven bits of glass, as the old windows are.
  vec2 k=p*15.,ci=floor(k),cf=fract(k),bid=ci;float a1=9.,a2=9.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 z=vec2(x,y),h=hash2(ci+z);vec2 e=z+.15+.7*h-cf;float l=dot(e,e);if(l<a1){a2=a1;a1=l;bid=ci+z;}else a2=min(a2,l);}
  float bit=hash(bid),seam=smoothstep(.012,.075,sqrt(a2)-sqrt(a1));
  hue+=bit>.84?.2:0.;
  float glass=.62+.55*fbm(p*9.+g.y*3.1)+.25*noise(p*46.);
  float lead=smoothstep(.004,.013,g.x);
  c=jewel(hue+.004)*(.75+.5*hash(vec2(g.y,floor(hue*20.))))*glass*light*(.45+1.25*bit)*(.3+.7*smoothstep(0.,.055,g.x))*1.5;
  c*=lead*(.12+.88*seam);
  c+=vec3(.012,.01,.012)*(1.-lead);
 }else{
  float d=r-1.;float rim=smoothstep(.075,.06,d);
  float beam=0.;for(int i=0;i<4;i++)beam+=noise(vec2(a*float(5+i*7)-T*.05,float(i)+T*.06));
  c=vec3(.022,.017,.02)*(.5+fbm(p*5.));
  c+=mix(vec3(.15,.07,.4),vec3(.7,.25,.1),.5+.5*sin(a*3.+T*.1))*exp(-d*2.3)*pow(beam*.36,2.)*.75;
  c=mix(c,vec3(.055,.042,.036)*(.5+1.3*light*max(0.,1.-d*14.)),rim);}
 c+=vec3(1.,.6,.25)*exp(-r*2.6)*.05*light;
 return c;}`,
'Living Water':`
float web(vec2 p){vec2 i=floor(p),f=fract(p);float a=8.,b=8.;
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y),h=hash2(i+g);
  vec2 d=g+.5+.42*sin(T*.55+6.28*h)-f;float l=dot(d,d);if(l<a){b=a;a=l;}else b=min(b,l);}
 return sqrt(b)-sqrt(a);}
vec3 scene(vec2 p){
 float depth=clamp(.5-p.y*.5,0.,1.);
 vec2 w=vec2(fbm3(p*1.4+T*.09),fbm3(p*1.4+7.-T*.08))-.5;
 vec2 q=p*vec2(1.,1.+.5*depth)+w*.5;
 float c1=pow(1.-smoothstep(0.,.42,web(q*2.3+T*.05)),3.2),c2=pow(1.-smoothstep(0.,.38,web(q*M*3.7-T*.07)),3.);
 float ca=c1*.75+c2*.5+c1*c2*1.8;
 vec3 c=mix(vec3(.015,.4,.5),vec3(.002,.028,.09),pow(depth,.75));
 float a=atan(p.x+.35,2.1-p.y);
 float ray=noise(vec2(a*11.+T*.09,T*.12))*noise(vec2(a*27.-T*.07,T*.15+4.));
 c+=vec3(.25,.95,.9)*ca*(.06+.62*pow(1.-depth,1.6));
 c+=vec3(.35,.95,.95)*pow(ray,1.4)*(1.-depth)*(1.-depth)*1.5;
 c+=vec3(.9,1.,.92)*exp(-length(p-vec2(-.35,1.35))*1.9)*.9;
 c+=vec3(.6,1.,1.)*(motes(p,6.,.05,vec2(.03,.24),2.)+.6*motes(p,12.,.06,vec2(-.04,.34),8.))*.4;
 return c;}`,
'Holy Fire':`
vec3 scene(vec2 p){
 float y=(p.y+1.)*.5;
 vec2 q=vec2(p.x*1.25,p.y*.72-T*.42);
 vec2 w=vec2(fbm3(q*1.7+vec2(0.,-T*.2)),fbm3(q*1.7+vec2(5.2,T*.05)))-.5;
 float n=fbm(q*1.55+w*1.7),n2=fbm(vec2(q.x*3.1,q.y*2.-T*.35)+w*2.4);
 float tongues=.66+.34*noise(vec2(p.x*1.7+w.x*1.5,T*.22));
 float f=n*.85+n2*.5-y*1.18/tongues*.82+.12;
 float heat=smoothstep(.0,.72,f);
 vec3 c=vec3(.016,.004,.006)+vec3(.13,.02,.008)*exp(-y*2.2)*(.6+n);
 c+=(vec3(1.7,.24,.02)*pow(heat,1.5)+vec3(1.35,.72,.1)*pow(heat,3.8)+vec3(.35,.3,.18)*pow(heat,10.))*(.55+.6*n2+.35*n);
 float e=motes(p+w*.25,6.,.045,vec2(.1,.75),3.)+motes(p*M+w*.2,10.,.05,vec2(.75,.75),6.)*.8+motes(p+w*.3,17.,.07,vec2(-.1,1.5),9.)*.6;
 c+=vec3(1.7,.62,.14)*e*(1.15-y*.7);
 return c;}`,
Cloudbreak:`
const float H=-.08;
vec3 air(vec2 p,vec2 sun){
 vec2 d=p-sun;float r=length(d*vec2(.8,1.)),h=max(p.y-H,0.);
 vec3 c=mix(vec3(.98,.4,.13),vec3(.36,.2,.4),smoothstep(0.,.42,h));
 c=mix(c,vec3(.025,.07,.24),smoothstep(.25,1.05,h));
 float a=atan(d.y,d.x);float ray=noise(vec2(a*8.+T*.04,T*.05))*noise(vec2(a*21.-T*.03,3.+T*.06));
 return c*.8+vec3(1.,.55,.2)*exp(-r*2.1)*(1.+1.5*ray)+vec3(1.,.88,.62)*exp(-r*9.)*3.;}
vec3 scene(vec2 p){
 vec2 sun=vec2(.42,H+.05);vec3 c=air(p,sun);
 float up=p.y-H;bool sea=up<0.;float z=1./(abs(up)+.045);
 vec2 q=vec2((p.x-sun.x)*z,z*1.25)*(sea?.62:.5)+vec2(T*.012,sea?-T*.05:T*.035)+(sea?0.:31.);
 // Toward the sun is toward the horizon: a second sample that way lights the crests.
 vec2 l=normalize(vec2(-(p.x-sun.x)*z*.35,1.));
 float w=fbm3(q*.8+4.)-.5;q+=w*.35;
 float n=fbm(q*1.5),m=fbm(q*1.5+l*.2);
 float lit=clamp((n-m)*3.2+.38,0.,1.4),near=exp(-length((p-sun)*vec2(.75,1.))*1.25);
 float haze=1.-exp(-z*(sea?.12:.16));
 if(sea){
  vec3 k=mix(vec3(.05,.045,.15),vec3(.26,.13,.27),n*1.3);
  k+=mix(vec3(.5,.2,.26),vec3(1.5,.72,.3),near)*pow(lit,1.6)*(.35+1.1*near);
  k*=.45+.9*smoothstep(.25,.65,n);
  c=mix(k,vec3(1.,.5,.22)*(.35+near),haze*.85);
 }else{
  float cover=smoothstep(.47,.72,n)*(1.-haze)*smoothstep(.03,.3,up);
  vec3 k=mix(vec3(.11,.07,.2),vec3(1.25,.5,.26),clamp(lit*(.3+near),0.,1.));
  c=mix(c,k,cover*.88);}
 c+=vec3(1.,.6,.28)*exp(-abs(up)*22.)*near*.6;
 return c;}`,
'Royal Veil':`
float cloth(vec2 p){
 p.x+=.34*sin(p.y*1.1+T*.13)+.2*sin(p.y*2.3-T*.17);
 float w=fbm3(p*vec2(.7,.42)+T*.035);
 float h=sin(p.x*4.4+w*6.2+T*.16)*.5+sin(p.x*8.7-w*8.+p.y*1.2-T*.2)*.21+sin(p.x*17.+w*13.+T*.13)*.055;
 return h*.21;}
vec3 scene(vec2 p){
 float s=sin(-.42),k=cos(-.42);vec2 q=mat2(k,-s,s,k)*p;vec2 e=vec2(.004,0);
 float h=cloth(q);vec3 n=normalize(vec3(cloth(q+e)-h,cloth(q+e.yx)-h,.0052));
 vec3 l=normalize(vec3(.55*sin(T*.1)-.25,.6,.72)),v=vec3(0,0,1),H=normalize(l+v);
 float dif=clamp(dot(n,l),0.,1.),sp=pow(clamp(dot(n,H),0.,1.),26.),rim=pow(1.-n.z,2.6);
 vec3 base=mix(vec3(.2,.008,.075),vec3(.075,.012,.24),smoothstep(-.9,1.1,q.x+.5*sin(T*.05)));
 vec3 c=base*(.1+1.35*dif)*(.65+1.8*clamp(h+.18,0.,.5));
 c+=vec3(1.,.55,.24)*sp*.72+vec3(.75,.12,.4)*rim*dif*.3;
 float weave=.94+.06*sin(q.x*420.)*sin(q.y*420.);
 c=c*weave+vec3(1.,.76,.42)*motes(p,9.,.045,vec2(.06,-.1),4.)*.22;
 return c;}`
}
const all:Record<Scene,string>={...bodies,...motionBodies,...stillBodies}
export const shader=(scene:Scene):string=>head+all[scene]+tail
