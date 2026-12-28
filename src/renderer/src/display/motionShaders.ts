import type {Motion} from './looks'

/** Moving backgrounds, calmer than the cinematic set so words sit easily on top. Helpers come from cinemaShaders. */
export const motionBodies:Record<Motion,string>={
Aurora:`
vec3 scene(vec2 p){
 vec2 w=vec2(fbm3(p*.75+T*.045),fbm3(p*.75+4.-T*.04));
 float a=fbm3(p*.85+w*2.3+T*.02),b=fbm3(p*.7-w*2.+8.),m=fbm3(p*1.3+w*3.-T*.03);
 vec3 c=vec3(.004,.012,.05);
 c+=vec3(.01,.85,.62)*pow(smoothstep(.42,.86,a),1.7)*.6;
 c+=vec3(.48,.06,1.)*pow(smoothstep(.42,.86,b),1.6)*.75;
 c+=vec3(1.,.16,.5)*pow(smoothstep(.52,.88,m),2.)*.3+vec3(.02,.18,.85)*pow(w.x,3.)*.9;
 return c+vec3(.7,.9,1.)*motes(p,8.,.045,vec2(.05,.06),3.)*.2;}`,
Embers:`
float spark(vec2 p,float k,float s,float v,float seed){
 vec2 q=p*k;q.y-=T*v;q.x+=sin(q.y*.7+seed)*.45;vec2 i=floor(q),f=fract(q)-.5;vec2 h=hash2(i+seed);
 float d=length((f-(h-.5)*.6)*vec2(1.,.8));
 return step(.8,h.x)*(.55+.45*sin(T*(2.+4.*h.y)+h.x*70.))*(smoothstep(s,0.,d)+.25*smoothstep(s*4.,0.,d));}
vec3 scene(vec2 p){
 float smoke=fbm(p*1.3+vec2(T*.03,-T*.12)+fbm3(p*2.-T*.06));
 float low=exp(-(p.y+1.)*1.35);
 vec3 c=vec3(.014,.004,.006)+vec3(.95,.2,.03)*low*pow(smoke,1.9)*1.15+vec3(.12,.02,.02)*smoke;
 float e=spark(p,3.,.05,.55,1.)*1.4+spark(p,5.5,.055,1.1,5.)+spark(p,10.,.07,2.2,9.)*.8+spark(p,17.,.09,3.6,13.)*.55;
 c+=vec3(2.,.78,.2)*e*(.5+.8*low);
 // Out-of-focus sparks close to the lens give it depth.
 vec2 q=p*1.35;q.y-=T*.16;vec2 i=floor(q),f=fract(q)-.5;vec2 h=hash2(i+40.);
 c+=vec3(1.,.34,.07)*step(.6,h.x)*smoothstep(.2,.13,length(f-(h-.5)*.5))*.13;
 return c;}`,
Starlight:`
vec3 scene(vec2 p){
 float n=fbm(p*.9+T*.008);
 vec3 c=mix(vec3(.002,.005,.022),vec3(.02,.055,.2),pow(n,1.6)*1.4)+vec3(.16,.05,.24)*pow(fbm3(p*1.3-T*.01+7.),3.);
 vec2 v=p-vec2(.15,.1);
 for(int i=0;i<7;i++){float z=fract(T*.018+float(i)/7.);
  float fade=smoothstep(0.,.35,z)*smoothstep(1.,.75,z);
  c+=mix(vec3(.7,.82,1.),vec3(1.,.88,.72),float(i)/7.)*stars(v*mix(1.6,.22,z),13.,float(i)*7.+2.)*fade*2.4;}
 float m=mod(T,11.);vec2 o=vec2(-1.7+hash(vec2(floor(T/11.),1.))*1.6,.95),d=normalize(vec2(1.,-.38));
 vec2 q=p-o-d*m*3.;float along=dot(q,d),off=abs(dot(q,vec2(-d.y,d.x)));
 c+=vec3(.8,.9,1.)*smoothstep(.007,0.,off)*smoothstep(-.6,0.,along)*step(along,0.)*step(m,1.6)*1.6;
 return c;}`,
Rays:`
vec3 scene(vec2 p){
 vec2 d=p-vec2(1.25,1.3);float a=atan(d.x,-d.y),r=length(d);
 float ray=noise(vec2(a*7.+T*.07,T*.09))*noise(vec2(a*18.-T*.1,T*.11+5.))*2.;
 ray+=.3*noise(vec2(a*42.+T*.04,T*.15));
 float haze=fbm(p*1.4+vec2(-T*.05,T*.02)),fall=exp(-r*.5);
 vec3 c=vec3(.004,.016,.045)+vec3(.0,.05,.09)*haze;
 c+=mix(vec3(.02,.3,.75),vec3(.55,.95,1.),fall)*pow(ray,1.7)*fall*(.3+haze*1.3)*2.;
 c+=vec3(.5,.9,1.)*exp(-r*2.)*1.4+vec3(1.)*exp(-r*5.)*1.5;
 return c+vec3(.6,.95,1.)*(motes(p,6.,.05,vec2(-.1,-.1),1.)+.6*motes(p,12.,.06,vec2(.1,-.18),5.))*(.1+fall)*(.3+ray);}`,
Tide:`
vec3 scene(vec2 p){
 float H=.16;vec2 moon=vec2(-.35,.62);
 vec3 c;
 if(p.y>H){
  float h=p.y-H;c=mix(vec3(.05,.2,.33),vec3(.004,.014,.06),smoothstep(0.,.8,h));
  float r=length(p-moon);float n=fbm(vec2(p.x*1.3+T*.012,p.y*3.4));
  c+=vec3(.35,.62,.8)*exp(-r*2.6)*.55+vec3(1.9,2.1,2.3)*smoothstep(.092,.086,r)*(.75+.35*fbm(p*14.));
  c+=vec3(.6,.75,1.)*stars(p,20.,4.)*smoothstep(.1,.5,h)*smoothstep(.1,.25,r);
  c=mix(c,vec3(.03,.075,.13)+vec3(.25,.4,.5)*exp(-r*2.5)*.8,smoothstep(.5,.78,n)*.75);
 }else{
  float z=1./(H-p.y+.05);vec2 q=vec2(p.x*z,z*2.2);
  float w=noise(q*vec2(1.1,1.7)+vec2(T*.25,T*.7))+.55*noise(q*vec2(2.6,4.1)+vec2(-T*.4,T*1.1))+.3*noise(q*vec2(6.,9.)+T*1.6);
  float x=p.x-moon.x;
  c=mix(vec3(.002,.022,.05),vec3(.012,.12,.18),smoothstep(.5,1.35,w))+vec3(.03,.13,.2)*exp(-(H-p.y)*5.);
  float path=exp(-x*x/(.012+.17*(H-p.y)));
  c+=vec3(.65,.88,1.)*pow(smoothstep(.85,1.55,w),2.)*path*2.1*smoothstep(1.25,.5,H-p.y)+vec3(.06,.2,.27)*path*.45;
  c+=vec3(.2,.6,.66)*pow(smoothstep(1.05,1.65,w),2.)*.28;}
 return c;}`,
Bokeh:`
vec3 disc(vec2 p,float k,float seed,float v){
 vec2 q=p*k+vec2(T*v,T*v*.6)+seed;vec2 b=floor(q);vec3 c=vec3(0);
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 i=b+vec2(x,y);vec2 h=hash2(i+seed);float g=hash(i*1.7+seed);
  float r=.22+.3*g,d=length(q-i-.5-(h-.5)*.8);
  float body=smoothstep(r,r-.045,d)*(.55+.45*smoothstep(r*.45,r,d));
  vec3 tint=g<.4?vec3(1.,.55,.18):g<.72?vec3(1.,.24,.28):g<.9?vec3(1.,.82,.5):vec3(.6,.25,1.);
  c+=tint*body*step(.38,h.x)*(.5+.5*sin(T*(.25+.4*h.y)+h.x*30.));}
 return c;}
vec3 scene(vec2 p){
 vec3 c=mix(vec3(.05,.008,.03),vec3(.012,.006,.03),p.y*.5+.5)+vec3(.22,.07,.02)*exp(-length(p-vec2(.7,-.8))*1.3);
 c+=disc(p,1.05,3.,.022)*.26+disc(p*M,1.8,17.,-.03)*.24+disc(p,3.1,31.,.04)*.22;
 return c+vec3(1.,.7,.35)*motes(p,9.,.05,vec2(.05,.09),3.)*.35;}`,
Silk:`
vec3 scene(vec2 p){
 vec3 c=vec3(.012,.004,.026)+vec3(.09,.01,.1)*exp(-abs(p.y)*1.5);
 for(int i=0;i<22;i++){float f=float(i)/21.;
  float y=.42*sin(p.x*1.15+T*.16+f*1.9)+.2*sin(p.x*2.3-T*.13+f*3.6)+(f-.5)*.46*sin(p.x*.7+T*.08+1.);
  float d=abs(p.y-y);float fade=.45+.55*sin(p.x*1.4+f*7.+T*.25);
  vec3 tint=mix(vec3(1.,.2,.42),mix(vec3(1.,.62,.28),vec3(.5,.2,1.),smoothstep(.5,1.,f)),smoothstep(0.,.5,f));
  c+=tint*(.0036/(d+.0035)+.05*exp(-d*13.))*fade*fade;}
 return c;}`,
Candlelight:`
vec3 scene(vec2 p){
 vec3 c=vec3(.016,.006,.004)+vec3(.1,.032,.008)*exp(-(p.y+1.)*1.1)*(.6+fbm3(p*1.6));
 for(int i=0;i<21;i++){float n=float(i);vec2 h=hash2(vec2(n,7.));
  float depth=n<9.?0.:n<16.?1.:2.;float s=depth<.5?.34:depth<1.5?.62:1.;
  float cnt=depth<.5?9.:depth<1.5?7.:5.;float k=depth<.5?n:depth<1.5?n-9.:n-16.;
  vec2 o=vec2(((k+.5)/cnt-.5)*4.1+(h.x-.5)*.28,-.36-.21*depth+(h.y-.5)*.1);
  float flick=.86+.14*noise(vec2(T*3.2+n*9.,n))+.06*sin(T*11.+n*3.);
  vec2 q=(p-o)/s;q.x+=.03*sin(T*2.1+n*4.+q.y*9.)*smoothstep(0.,.3,q.y);
  float blur=.012+.016*abs(1.-depth);
  float w=.052*sqrt(max(0.,q.y*7.))*pow(max(0.,1.-q.y/.27),.85)*1.35;
  float fl=smoothstep(blur,-blur,abs(q.x)-w)*step(0.,q.y)*step(q.y,.27);
  float wax=smoothstep(blur,-blur,abs(q.x)-.072)*smoothstep(blur,-blur,q.y+.045);
  vec3 wx=mix(vec3(.05,.014,.006),vec3(1.,.42,.13),exp(q.y*3.4))*(.55+.45*flick)*(.8-.45*smoothstep(0.,.072,abs(q.x)));
  c=mix(c,wx*(.3+.3*depth),wax);
  c+=mix(vec3(1.7,.5,.08),vec3(1.7,1.25,.65),smoothstep(.2,.04,q.y))*fl*flick;
  c+=vec3(1.,.4,.09)*exp(-length(q-vec2(0.,.1))*4.4)*.4*flick;}
 return c;}`,
Rainfall:`
float rain(vec2 p,float k,float v,float seed){
 p.x+=p.y*.07;vec2 q=vec2(p.x*k,p.y*k*.085+T*v);float col=floor(q.x);q.y+=hash(vec2(col,seed))*9.;
 vec2 i=vec2(col,floor(q.y)),f=fract(q);float h=hash(i+seed);
 return step(.5,h)*smoothstep(.09,0.,abs(f.x-.2-.6*hash(i+seed+3.)))*smoothstep(.0,.55,f.y)*smoothstep(.62,.56,f.y);}
vec3 scene(vec2 p){
 float n=fbm(p*.9+vec2(T*.02,0.));
 vec3 c=mix(vec3(.007,.02,.045),vec3(.04,.11,.17),smoothstep(.25,.75,n)*(.5+.5*p.y));
 for(int i=0;i<9;i++){vec2 h=hash2(vec2(float(i),3.));vec2 o=vec2((h.x-.5)*3.6,-.75+.75*h.y);
  float d=length(p-o),r=.09+.13*hash(h);vec3 t=h.y<.55?vec3(1.,.55,.2):h.y<.8?vec3(.3,.75,1.):vec3(1.,.3,.25);
  c+=t*(smoothstep(r,r-.035,d)*.1+exp(-d*3.5)*.075);}
 c+=vec3(.6,.82,1.)*(rain(p,17.,1.5,1.)*.32+rain(p,30.,2.1,7.)*.22+rain(p,55.,2.8,13.)*.14);
 c+=vec3(.12,.2,.27)*exp(-(p.y+1.)*6.)*(.4+fbm3(vec2(p.x*3.+T*.2,T*.3)));
 return c;}`,
Snowfall:`
float snow(vec2 p,float k,float s,float v,float seed){
 vec2 q=p*k;q.y+=T*v;q.x+=sin(T*.3+q.y*.5+seed)*.5;vec2 i=floor(q),f=fract(q)-.5;vec2 h=hash2(i+seed);
 return step(.3,h.x)*smoothstep(s,s*.15,length(f-(h-.5)*.65));}
float firs(vec2 p,float k,float seed){float o=0.;float b=floor(p.x*k);
 for(int j=-1;j<=1;j++){float i=b+float(j);float h=hash(vec2(i,seed));float ht=.65+.75*h;
  float x=p.x*k-i-.5-(hash(vec2(i,seed+5.))-.5)*.6,y=p.y*k/ht;
  float w=(1.-y)*.34*ht*(.62+.38*(1.-fract(y*6.5)));o=max(o,step(y,1.)*smoothstep(.02,-.02,abs(x)-w));}
 return o;}
vec3 scene(vec2 p){
 vec3 c=mix(vec3(.13,.24,.42),vec3(.01,.028,.09),smoothstep(-.6,.9,p.y));
 c+=vec3(.5,.62,.85)*exp(-length(p-vec2(.75,.5))*2.8)*.42+vec3(2.,2.1,2.3)*smoothstep(.075,.068,length(p-vec2(.75,.5)))*(.6+.4*fbm(p*16.));
 c+=vec3(.8,.9,1.)*stars(p,22.,3.)*smoothstep(.1,.8,p.y);
 float g=.06*noise(vec2(p.x*1.4,2.));
 c=mix(c,vec3(.05,.105,.2),firs(p-vec2(0.,-.42+g),3.4,2.)*.85);
 c=mix(c,vec3(.02,.05,.11),firs(p-vec2(0.,-.62+g),2.3,8.)*.95);
 float hill=-.6+.07*sin(p.x*1.6+.6)+.05*noise(vec2(p.x*2.,5.));
 c=mix(c,mix(vec3(.12,.19,.33),vec3(.34,.45,.64),smoothstep(-.35,.0,p.y-hill)),smoothstep(.006,-.006,p.y-hill));
 c+=vec3(.85,.93,1.)*(snow(p,4.,.055,.5,1.)*.75+snow(p,8.,.06,.8,4.)*.6+snow(p,15.,.075,1.2,9.)*.42+snow(p,1.7,.075,.34,15.)*.2);
 return c;}`,
'Liquid Gold':`
float metal(vec2 p){vec2 w=vec2(fbm3(p*.8+T*.05),fbm3(p*.8+5.-T*.045));vec2 u=vec2(fbm3(p*.9+w*2.2+T*.03),fbm3(p*.9+w*2.+9.));return fbm3(p*.75+u*2.1);}
vec3 scene(vec2 p){
 vec2 e=vec2(.012,0);float h=metal(p);
 vec3 n=normalize(vec3(metal(p+e)-h,metal(p+e.yx)-h,.02));
 // A studio of soft boxes, reflected in the surface.
 vec3 r=reflect(vec3(0,0,-1),n);
 float box=smoothstep(.12,.5,sin(r.x*3.1+1.)*.5+.5*sin(r.y*4.2+.6+T*.05));
 float key=pow(clamp(dot(r,normalize(vec3(-.45,.7,.55))),0.,1.),9.),glint=pow(clamp(dot(r,normalize(vec3(.6,.35,.7))),0.,1.),40.);
 vec3 c=vec3(.05,.018,.004)+vec3(.5,.2,.035)*box*(.25+.75*h)+vec3(1.,.55,.14)*key*1.1+vec3(1.,.86,.55)*glint*1.3;
 return c*(.6+.7*h);}`,
Prism:`
vec3 spectrum(float x){x=clamp(x,0.,1.);return smoothstep(vec3(0),vec3(1),.5+.5*cos(6.2831*(x*.82+vec3(0.,.33,.67))));}
vec3 scene(vec2 p){
 vec3 c=vec3(.008,.009,.02);float s=sin(.55),k=cos(.55);
 for(int i=0;i<5;i++){float f=float(i);
  float a=.55+.13*sin(T*.05+f*2.);vec2 q=vec2(cos(a)*p.x+sin(a)*p.y,-sin(a)*p.x+cos(a)*p.y);
  float x=q.x-(f-2.)*.72-.3*sin(T*.06+f*1.7);float w=.17+.13*sin(f*3.+T*.07);
  float band=smoothstep(-w,-w*.55,x)*smoothstep(w,w*.4,x);
  float grain=.55+.45*noise(vec2(x*26.+f*9.,q.y*.35+T*.08));
  c+=spectrum(x/w*.5+.5)*band*grain*(.13+.13*noise(vec2(f*4.,q.y*.9-T*.09)))*2.1;}
 c+=vec3(.5,.6,1.)*.06*fbm(p*1.4+T*.04)+vec3(1.)*motes(p,10.,.05,vec2(.05,-.07),6.)*.22;
 return c;}`
}
