import type {Still} from './looks'

/** Drawn once and then left alone, so a still costs nothing while the band plays. Midnight is plain black on purpose. */
const pines=`
float firs(vec2 p,float k,float seed){float o=0.;float b=floor(p.x*k);
 for(int j=-1;j<=1;j++){float i=b+float(j);float h=hash(vec2(i,seed));float ht=.7+.9*h;
  float x=p.x*k-i-.5-(hash(vec2(i,seed+5.))-.5)*.6,y=p.y*k/ht;
  float jag=.55+.45*(1.-fract(y*8.+.15*noise(vec2(x*9.,i))));
  o=max(o,step(y,1.)*smoothstep(.02,-.02,abs(x)-(1.-y)*.3*ht*jag));}
 return o;}`
export const stillBodies:Record<Exclude<Still,'Midnight'>,string>={
Sapphire:`
vec3 scene(vec2 p){
 vec2 q=p*2.1+3.,b=floor(q);float a=9.,a2=9.;vec2 id=b,c0=b;
 for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){vec2 i=b+vec2(x,y);vec2 o=i+hash2(i);float d=length(o-q);if(d<a){a2=a;a=d;id=i;c0=o;}else a2=min(a2,d);}
 // Each stone is split into facets that catch the light differently.
 vec2 e=q-c0;float seg=floor(atan(e.y,e.x)/6.28318*7.+hash(id)*7.);
 vec2 h=hash2(id+seg*1.31);vec3 n=normalize(vec3((h-.5)*1.7,1.));
 vec3 l=normalize(vec3(-.5,.75,.6));float s=pow(max(dot(reflect(-l,n),vec3(0,0,1)),0.),7.),d=max(dot(n,l),0.);
 float edge=smoothstep(.05,0.,a2-a);
 vec3 c=mix(vec3(.002,.012,.09),vec3(.01,.11,.62),d*d)*(.45+.8*hash(id+3.));
 c+=vec3(.25,.6,1.)*s*.85+vec3(.2,.5,1.)*edge*.22;
 return c*(.35+1.15*exp(-dot(p-vec2(-.7,.5),p-vec2(-.7,.5))*.55));}`,
Royal:`
float motif(vec2 p){float r=length(p),a=atan(p.x,p.y);
 float petal=r-.3*(.62+.38*cos(a*4.))*(1.+.16*cos(a*12.));float ring=abs(r-.375)-.011;
 float bud=length(vec2(abs(p.x),p.y)-vec2(.0,.0))-.075;
 return min(max(petal,-(abs(petal+.045)-.009)),min(ring,max(bud,-(r-.045))));}
vec3 scene(vec2 p){
 vec2 q=p*1.75;q.x*=1.15;vec2 g=vec2(floor(q.y/.86),0.);q.x+=mod(g.x,2.)*.5;vec2 f=vec2(fract(q.x)-.5,(fract(q.y/.86)-.5)*.86);
 float m=motif(f);vec2 k=abs(f)-vec2(.5,.43);float corner=length(k)-.05;m=min(m,corner);
 float on=smoothstep(.008,-.008,m),rim=smoothstep(.02,0.,abs(m));
 float light=.25+1.35*exp(-dot(p-vec2(.25,.65),p-vec2(.25,.65))*.8);
 float thread=.82+.18*sin((p.x+p.y)*340.);
 vec3 c=mix(vec3(.05,.006,.13),vec3(.12,.018,.29),fbm(p*2.))*thread;
 c=mix(c,vec3(.27,.07,.52)*(.8+.4*fbm3(p*7.)),on*.72);
 c+=vec3(1.,.62,.24)*rim*.34;
 return c*light;}`,
Merlot:`
vec3 scene(vec2 p){
 float w=p.x+.045*sin(p.y*1.7+p.x*2.)+.03*fbm3(vec2(p.x*2.,p.y*.8));
 float x=w*17.+2.2*noise(vec2(w*3.1,1.));float f=.5+.5*sin(x);f=pow(f,.8);float d=cos(x);
 float nap=.86+.28*noise(p*vec2(240.,120.));
 float spot=exp(-dot(p*vec2(.62,.8)-vec2(0.,.18),p*vec2(.62,.8)-vec2(0.,.18))*1.7);
 vec3 c=mix(vec3(.018,.001,.006),vec3(.34,.008,.035),f*f)*(.12+1.6*spot);
 c+=vec3(1.,.2,.2)*pow(max(d*.6+f*.5,0.),5.)*.26*spot;
 float hem=smoothstep(-.8,-.83,p.y+.018*sin(x));float cord=.5+.5*sin(p.x*150.);
 c=mix(c,vec3(.75,.38,.09)*(.3+.7*cord)*(.35+f)*(.25+spot),hem*.8);
 return c*nap;}`,
Sanctuary:`
float arch(vec2 q){q.x=abs(q.x);float side=q.x-.62;if(q.y<.1)return side;return length(vec2(q.x+.5,(q.y-.1)*.9))-1.12;}
vec3 scene(vec2 p){
 vec2 vp=vec2(0.,-.2);vec3 c=vec3(0);bool hit=false;
 for(int i=0;i<9;i++){float s=2.05*pow(.755,float(i));vec2 q=(p-vp)/s;float d=arch(q);
  if(d>0.||q.y<-.5){float z=float(i)/8.;
   if(q.y<-.5&&d<0.)break;
   float glow=pow(z,1.7);float block=.82+.25*noise(floor(vec2(q.x*9.,q.y*13.))+float(i));
   c=mix(vec3(.03,.013,.01),vec3(1.05,.5,.17),glow)*block*(.5+.5*fbm3(q*5.));
   c+=vec3(1.,.55,.2)*exp(-max(d,0.)*13.)*(.09+.95*glow);
   float rib=smoothstep(.03,.0,abs(d-.07));c*=1.-.45*rib;hit=true;break;}}
 if(!hit){float far=length((p-vp)*vec2(1.,.8));
  if(p.y<vp.y-.1){float z=1./(vp.y-p.y+.02);float x=(p.x)*z;
   float tile=smoothstep(.04,.0,min(abs(fract(x*2.)-.5),abs(fract(z*1.4)-.5)));
   c=vec3(1.,.52,.18)*exp(-(vp.y-p.y)*2.)*(.16+.6*exp(-abs(x)*1.8))*(1.-.4*tile);
   c=mix(c,vec3(.32,.012,.02)*(.25+1.6*exp(-(vp.y-p.y)*2.3)),smoothstep(.42,.4,abs(x))*.85);
  }else c=vec3(1.5,1.02,.55);
  c+=vec3(1.,.62,.26)*exp(-far*5.)*.9;}
 float beam=noise(vec2(atan(p.x-.0,p.y-1.2)*9.,2.));
 c+=vec3(1.,.55,.2)*exp(-length(p-vp)*1.55)*.3+vec3(1.,.6,.3)*beam*.025;
 return c;}`,
Dawn:`
float ridge(float x,float s){return fbm(vec2(x+s*3.7,s))-.5;}
vec3 scene(vec2 p){
 vec2 sun=vec2(-.45,.12);float r=length(p-sun);
 vec3 c=mix(vec3(1.,.5,.27),vec3(.62,.24,.42),smoothstep(-.1,.45,p.y));c=mix(c,vec3(.09,.07,.27),smoothstep(.3,1.05,p.y));
 c+=vec3(1.,.72,.4)*exp(-r*2.4)*.9+vec3(2.,1.7,1.2)*smoothstep(.085,.075,r);
 float n=fbm(vec2(p.x*1.1,p.y*4.5)+3.);c=mix(c,vec3(1.,.42,.32)*(.55+.8*exp(-r)),smoothstep(.52,.8,n)*smoothstep(.05,.4,p.y)*.7);
 for(int i=0;i<6;i++){float f=float(i);
  float y=.12-.17*f+ridge(p.x*(.7+.17*f),f+2.)*(.52+.03*f);float d=p.y-y;
  vec3 k=mix(vec3(.8,.34,.36),vec3(.045,.02,.085),f/5.);
  k=mix(k,vec3(1.,.55,.4)*(.75+.5*exp(-r*1.2)),exp(d*(3.8+f*.6))*0.+smoothstep(0.,-.42,d)*.42*(1.-f/6.));
  c=mix(c,k,smoothstep(.004,-.004,d));}
 return c*.92;}`,
Evergreen:pines+`
vec3 scene(vec2 p){
 float r=length((p-vec2(.35,.55))*vec2(.8,1.));
 vec3 c=mix(vec3(.4,.62,.5),vec3(.06,.2,.17),smoothstep(-.5,1.,p.y))*(.4+.95*exp(-r*1.15));
 for(int i=0;i<5;i++){float f=float(i);vec2 q=p-vec2(f*.37,.02-.21*f+.12*noise(vec2(p.x*1.1+f*5.,f)));
  float t=max(firs(q,5.2-f*.92,f*9.+1.),smoothstep(.01,-.01,q.y));
  vec3 k=mix(vec3(.15,.33,.27),vec3(.003,.018,.015),pow(f/4.,.65));c=mix(c,k*(.65+.7*exp(-r)),t);
  float mist=fbm(vec2(p.x*1.2+f*3.,p.y*2.6+f));
  c=mix(c,vec3(.36,.58,.47)*(.35+.8*exp(-r*1.1)),smoothstep(.35,.8,mist)*smoothstep(.32,-.1,abs(q.y+.02))*(.55-.1*f));}
 return c*.85;}`,
Vellum:`
vec3 scene(vec2 p){
 float n=fbm(p*1.7),f=fbm(p*vec2(38.,9.)+n*3.),g=noise(p*150.);
 vec3 c=mix(vec3(1.5,1.24,.86),vec3(1.95,1.74,1.36),smoothstep(.25,.75,n));
 c*=.95+.07*f+.035*g;
 float e=max(abs(p.x)/(R.x/R.y),abs(p.y))+.13*(fbm(p*3.4+5.)-.5);
 c=mix(c,vec3(.92,.55,.24),smoothstep(.72,1.06,e)*.6);
 float spots=smoothstep(.8,.86,noise(p*13.+2.))*.07;c*=1.-spots;
 return c*.95;}`,
Horizon:`
vec3 scene(vec2 p){
 float H=-.12;vec2 sun=vec2(.3,H+.07);float r=length(p-sun);vec3 c;
 vec2 q=p;bool sea=p.y<H;if(sea)q.y=2.*H-p.y;
 float h=q.y-H;c=mix(vec3(1.,.48,.17),vec3(.42,.19,.36),smoothstep(0.,.36,h));c=mix(c,vec3(.015,.06,.18),smoothstep(.2,.95,h));
 float n=fbm(vec2(q.x*.9+2.,h*5.5+.4));float n2=fbm(vec2(q.x*.9+2.03,h*5.5+.28));
 float cloud=smoothstep(.45,.75,n)*smoothstep(.02,.25,h);
 c=mix(c,mix(vec3(.13,.07,.19),vec3(1.1,.4,.2),clamp((n-n2)*4.+.45,0.,1.)*exp(-length(q-sun)*.7)),cloud*.85);
 c+=vec3(1.,.62,.27)*exp(-length(q-sun)*3.)*.8+vec3(2.,1.7,1.1)*smoothstep(.07,.062,length(q-sun))*float(!sea);
 if(sea){float z=1./(H-p.y+.03);float w=noise(vec2(p.x*z*1.6,z*5.))+.5*noise(vec2(p.x*z*4.,z*11.));
  c=c*(.2+.33*w)+vec3(.0,.012,.03);
  float x=p.x-sun.x;c+=vec3(1.4,.68,.25)*exp(-x*x/(.004+.09*(H-p.y)))*pow(smoothstep(.45,1.25,w),1.6)*1.4;}
 return c;}`,
Calvary:`
float cross_(vec2 p,float s){p/=s;vec2 a=abs(p-vec2(0.,.5))-vec2(.042,.52),b=abs(p-vec2(0.,.7))-vec2(.27,.042);
 return min(max(a.x,a.y),max(b.x,b.y))*s;}
vec3 scene(vec2 p){
 vec2 sun=vec2(.62,-.02);vec2 d=p-sun;float r=length(d),a=atan(d.y,d.x);
 vec3 c=mix(vec3(1.,.4,.12),vec3(.4,.1,.16),smoothstep(-.2,.5,p.y));c=mix(c,vec3(.03,.02,.09),smoothstep(.25,1.05,p.y));
 vec2 q=vec2(p.x*.9,p.y*2.1);vec2 w=vec2(fbm3(q),fbm3(q+4.));float n=fbm(q*1.3+w),m=fbm(q*1.3+w-normalize(d)*.12);
 float lit=clamp((n-m)*4.+.4,0.,1.3)*exp(-r*.65);
 c=mix(c,mix(vec3(.05,.02,.07),vec3(1.4,.5,.16),lit),smoothstep(.36,.68,n)*.88);
 float ray=noise(vec2(a*9.,1.))*noise(vec2(a*23.,4.));
 c+=vec3(1.,.55,.2)*ray*exp(-r*.8)*1.3+vec3(1.,.72,.38)*exp(-r*2.7)*1.2+vec3(1.,.95,.8)*exp(-r*11.)*2.;
 float hill=-.5+.36*exp(-pow((p.x-.62)*1.25,2.))+.02*fbm(p*9.);
 float x=min(cross_(p-vec2(.62,-.19),.78),min(cross_(p-vec2(.14,-.3),.52),cross_(p-vec2(1.1,-.3),.52)));
 float sil=smoothstep(.004,-.004,min(x,p.y-hill));
 c=mix(c,vec3(.012,.005,.01),sil);
 c+=vec3(1.,.5,.18)*smoothstep(.02,0.,abs(p.y-hill))*exp(-r*2.4)*.35;
 return c;}`,
Marble:`
float vein(vec2 p,float k,float seed){vec2 w=vec2(fbm(p*k+seed),fbm(p*k+seed+7.))-.5;return abs(fbm(p*k*.8+w*2.1+seed)-.5);}
vec3 scene(vec2 p){
 float s=fbm(p*1.6+fbm(p*2.4)*1.5);
 vec3 c=mix(vec3(.006,.007,.011),vec3(.05,.055,.07),pow(s,2.));
 float g=vein(p,.75,3.),f=vein(p,1.7,11.),t=vein(p,3.4,19.);
 float soft=fbm(p*5.);
 c+=vec3(.16,.17,.2)*smoothstep(.035,0.,f)*.5*soft+vec3(.12,.12,.14)*smoothstep(.02,0.,t)*.4;
 float gold=smoothstep(.017*(.3+soft*1.5),0.,g);
 c=mix(c,mix(vec3(.38,.17,.03),vec3(1.5,.88,.34),pow(noise(p*22.),1.5)+.25*fbm3(p*60.)),gold*.95);
 c+=vec3(1.,.55,.16)*smoothstep(.09,0.,g)*.05;
 return c*(1.+.5*exp(-dot(p-vec2(-.6,.6),p-vec2(-.6,.6))))+vec3(.02)*exp(-abs(p.x+p.y*.6-.5)*3.);}`,
Bethlehem:`
vec3 scene(vec2 p){
 vec2 s=vec2(.52,.52),d=p-s;float r=length(d);
 vec3 c=mix(vec3(.17,.17,.36),vec3(.006,.012,.07),smoothstep(-.7,.75,p.y));
 c+=vec3(.75,.85,1.)*(stars(p,16.,3.)*1.3+stars(p*M,31.,8.)+stars(p,55.,5.)*.7);
 c+=vec3(.2,.16,.35)*pow(fbm(p*1.6+3.),3.);
 float v=.0016/(abs(d.x)+.0016)*exp(-abs(d.y)*(d.y<0.?1.25:4.)),h=.0016/(abs(d.y)+.0016)*exp(-abs(d.x)*4.);
 vec2 g=mat2(.7071,.7071,-.7071,.7071)*d;float x=.001/(abs(g.x)+.001)*exp(-abs(g.y)*9.)+.001/(abs(g.y)+.001)*exp(-abs(g.x)*9.);
 c+=vec3(1.,.93,.74)*(v*1.5+h*1.3+x*.9)+vec3(.95,.8,.5)*exp(-r*4.)*.55+vec3(1.)*exp(-r*26.)*3.;
 c+=vec3(.8,.7,.45)*exp(-abs(d.x)*4.5)*smoothstep(.1,-1.1,d.y)*.2;
 float far=-.42+.1*fbm(vec2(p.x*1.3,4.))+.05*sin(p.x*2.+1.);c=mix(c,vec3(.035,.035,.1),smoothstep(.004,-.004,p.y-far));
 float town=9.,win=0.;
 for(int i=0;i<15;i++){float n=float(i);vec2 k=hash2(vec2(n,5.));float cx=-.42+n*.135+(k.x-.5)*.08,w=.05+.045*k.y,ht=-.52+.17*k.x*exp(-pow((n-7.)/5.5,2.));
  float b=max(abs(p.x-cx)-w,p.y-ht);town=min(town,b);
  if(k.y>.5)town=min(town,length((p-vec2(cx,ht))*vec2(1.,1.15))-w*.72);
  vec2 q=(p-vec2(cx+(k.y-.5)*.04,ht-.055))/vec2(.011,.02);win=max(win,step(k.x,.75)*smoothstep(1.2,.7,length(q)));}
 c=mix(c,vec3(.016,.014,.045),smoothstep(.004,-.004,town));c+=vec3(1.5,.7,.2)*win*.95;
 float near=-.64+.12*fbm(vec2(p.x*1.1+7.,2.))-.07*p.x;c=mix(c,vec3(.006,.007,.025)+vec3(.05,.05,.09)*exp(-abs(p.x-s.x)*2.)*smoothstep(-.3,0.,p.y-near),smoothstep(.004,-.004,p.y-near));
 return c;}`,
'Empty Tomb':`
vec3 scene(vec2 p){
 vec2 o=vec2(.42,-.1);vec2 q=p-o;float rough=.05*(fbm(p*5.)-.5);
 float mouth=length(q*vec2(1.,.93))-.46+rough;mouth=max(mouth,-(p.y+.55));
 float rock=fbm(p*2.6+fbm(p*4.)),crack=abs(fbm(p*3.3+8.)-.5);
 float r=length(q),a=atan(q.y,q.x);
 vec3 c=mix(vec3(.022,.014,.012),vec3(.13,.08,.055),rock)*(.35+1.5*smoothstep(.0,.05,crack));
 c*=.3+2.6*exp(-max(mouth,0.)*4.2);c+=vec3(1.,.58,.25)*exp(-max(mouth,0.)*15.)*.55*rock;
 float ray=noise(vec2(a*7.,1.))*noise(vec2(a*19.,6.))*2.;
 if(mouth<0.){
  c=mix(vec3(1.9,1.35,.72),vec3(1.05,.56,.24),smoothstep(0.,.5,r));
  c+=vec3(1.5,1.3,.95)*exp(-length(q-vec2(0.,.06))*5.);
  float hill=-.33+.09*fbm(vec2(p.x*2.6,3.));c=mix(c,vec3(.42,.2,.09),smoothstep(.01,-.01,p.y-hill)*.75);
  for(int i=0;i<3;i++){vec2 k=p-vec2(.3+.09*float(i),hill+.0);float s=i==1?.17:.12;k/=s;
   float x=min(max(abs(k.x)-.05,abs(k.y-.45)-.55),max(abs(k.x)-.27,abs(k.y-.68)-.05));c=mix(c,vec3(.24,.1,.05),smoothstep(.03,-.03,x)*.85);}
 }
 // The stone, rolled aside.
 vec2 t=p-vec2(1.2,-.16);float st=length(t)-.47+rough*.6;
 vec3 k=mix(vec3(.03,.02,.016),vec3(.24,.145,.09),fbm(t*5.+2.))*(.2+1.7*exp(-(t.x+.47)*3.6));k*=.85+.15*sin(length(t)*42.);
 k+=vec3(1.,.55,.22)*smoothstep(.05,0.,abs(st))*exp(-(t.x+.47)*5.)*.7;c=mix(c,k,smoothstep(.006,-.006,st));
 float floor_=smoothstep(-.53,-.57,p.y+rough*.3);
 vec3 fl=vec3(.05,.03,.022)*(.5+rock)+vec3(1.3,.72,.3)*exp(-abs(p.x-o.x+(p.y+.55)*.9)*2.1)*exp((p.y+.55)*1.7)*(.3+.5*fbm(p*vec2(5.,16.)));
 c=mix(c,fl,floor_);
 return c+vec3(1.,.6,.28)*ray*exp(-r*1.5)*.32;}`,
'Chapel Light':`
float lancet(vec2 q){q.x=abs(q.x);return q.y<.18?max(q.x-.17,-q.y-.55):length(vec2(q.x+.21,q.y-.18))-.38;}
vec3 scene(vec2 p){
 // Tall windows out of frame throw their coloured light across a plaster wall.
 float plaster=fbm(p*3.)*.6+.4*fbm(p*22.);
 vec3 c=mix(vec3(.012,.013,.024),vec3(.05,.045,.06),plaster);
 vec2 q=p;q.y+=.38*p.x;q.x-=.16*p.y;
 for(int i=0;i<3;i++){vec2 k=(q-vec2((float(i)-1.)*.78+.1,.02))*vec2(1.,.82);float d=lancet(k*.88);
  float soft=.012+.03*smoothstep(.4,-.7,k.y);float on=smoothstep(soft,-soft,d);
  vec2 g=k*vec2(9.5,9.5);g=mat2(.7071,.7071,-.7071,.7071)*g;vec2 id=floor(g),f=abs(fract(g)-.5);
  float h=hash(id+float(i)*7.);float lead=smoothstep(.5,.5-.09-soft,max(f.x,f.y));
  vec3 t=h<.26?vec3(.08,.2,1.):h<.48?vec3(1.,.06,.12):h<.72?vec3(1.,.52,.09):h<.86?vec3(.1,.75,.4):vec3(1.,.85,.6);
  float border=smoothstep(-.035,-.05,d);t=mix(vec3(1.,.55,.16),t,border);
  c+=t*on*lead*(.45+.7*plaster)*(1.-.35*float(i==0))*.9;
  c+=vec3(.6,.35,.3)*exp(-max(d,0.)*7.)*.07;}
 return c;}`,
'Golden Fields':`
vec3 scene(vec2 p){
 vec2 sun=vec2(-.5,.16);float r=length(p-sun);
 vec3 c=mix(vec3(1.05,.6,.2),vec3(.5,.24,.2),smoothstep(0.,.65,p.y));c=mix(c,vec3(.13,.11,.24),smoothstep(.45,1.1,p.y));
 float n=fbm(vec2(p.x*1.1,p.y*3.8)+1.);c=mix(c,vec3(1.1,.5,.24),smoothstep(.5,.8,n)*smoothstep(.15,.5,p.y)*.6);
 c+=vec3(1.,.72,.34)*exp(-r*2.1)*1.05+vec3(1.,.95,.75)*exp(-r*13.)*2.;
 float far=.02+.05*fbm(vec2(p.x*1.6,2.));c=mix(c,vec3(.33,.14,.07)*(.6+1.3*exp(-r*1.6)),smoothstep(.006,-.006,p.y-far));
 // Rows of wheat, back to front: every blade leans and carries a lit ear.
 for(int i=0;i<9;i++){float f=float(i)/8.;float k=mix(62.,9.,pow(f,.7)),base=mix(-.02,-1.12,f),ht=mix(.1,.62,f);
  float yy=(p.y-base)/ht;if(yy>1.35)continue;
  for(int j=-1;j<=1;j++){float x=p.x*k+f*31.;float id=floor(x)+float(j);vec2 h=hash2(vec2(id,float(i)));
   float lean=(h.x-.35)*.8*yy*yy;float dx=x-id-.5-(h.y-.5)*.7-lean*1.3;float top=.75+.45*h.x;
   float stem=smoothstep(.07,.03,abs(dx))*step(yy,top);
   float e=(yy-top+.3)/.3;float ear=step(0.,e)*step(e,1.)*smoothstep(.04,-.04,abs(dx)-.17*sin(3.1416*pow(clamp(e,0.,1.),.7))*(.8+.2*sin(e*42.)));
   float lit=.22+1.15*exp(-r*1.05);
   vec3 w=mix(vec3(.16,.07,.02),vec3(1.05,.55,.14),clamp(yy,0.,1.))*lit*mix(1.,.5,f)*(.65+.6*h.y);
   c=mix(c,w,max(stem*.8,ear));}
  c=mix(c,vec3(.09,.038,.014)*(1.+2.*exp(-r*1.3))*(1.-.5*f),smoothstep(.32,-.1,yy)*.8);}
 return c*.9;}`,
Canvas:`
vec3 scene(vec2 p){
 vec3 c=vec3(.02,.05,.07);float relief=0.;
 for(int i=0;i<4;i++){float f=float(i);float k=1.4+1.1*f;
  float a=.5+1.6*(fbm3(p*.55+f*4.)-.4);vec2 q=mat2(cos(a),-sin(a),sin(a),cos(a))*p;
  vec2 g=q*vec2(k*.62,k*2.3);g.x+=hash(vec2(floor(g.y),f))*5.;vec2 id=floor(g),u=fract(g);
  float h=hash(id+f*9.);float bristle=noise(vec2(q.x*4.+h*9.,q.y*85.));
  float m=smoothstep(0.,.13,u.x+.16*(bristle-.5))*smoothstep(1.,.72,u.x+.3*(bristle-.5))*smoothstep(0.,.14,u.y)*smoothstep(1.,.86,u.y);
  float t=fbm3(p*.8+h*.7+2.);
  vec3 k2=t<.42?vec3(.008,.09,.13):t<.52?vec3(.02,.24,.27):t<.6?vec3(.5,.2,.06):vec3(.85,.5,.17);
  k2=mix(k2,vec3(.75,.68,.52),step(.93,h)*.6);
  m*=.82*step(.18,h);c=mix(c,k2*(.62+.65*bristle)*(.75+.5*h),m);relief=mix(relief,bristle,m);}
 float weave=.93+.07*sin(p.x*520.)*sin(p.y*520.);
 return c*weave*(.8+.35*relief)*(.75+.6*exp(-dot(p-vec2(-.6,.6),p-vec2(-.6,.6))*.6));}`
}
