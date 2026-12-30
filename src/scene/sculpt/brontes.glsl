// Brontes, an obese cyclops with the fold between two of his chins sculpted open.
// Nothing here looks like dirt that could not be cleaned: that is built apart.
// Parts: 0 skin, 1 towel over the shoulders, 2 teeth, 3 horn, 4 the cowbell he lost.
uniform int uPart;
const vec3 F=vec3(.02,-1.17,1.02);
// where the fold between the rolls over his eye is sculpted open
const vec3 B=vec3(0.,.95,.8);
vec2 map(vec3 p){vec2 o=vec2(1e3,0.);
 vec3 q=p;float bump=(fbm(p*2.2)-.5)*.09;
 float sk=el(p,vec3(.03,.62,-.05),vec3(.86,.78,.8));
 for(int s=-1;s<2;s+=2){float f=float(s);
  sk=smin(sk,el(p,vec3(f*.72,-.22,.22),vec3(.52,.62,.58)),.14);
  sk=smin(sk,el(p,vec3(f*.98,-.72,.12),vec3(.42,.46,.5)),.05);
  sk=smin(sk,el(p,vec3(f*1.0,.38,-.12),vec3(.17,.30,.2)),.05);}
 // brow rolls sag over the eye
 for(int i=0;i<3;i++){float k=float(i);vec3 a=p;a.y+=.10*cos(p.x*2.6)*(1.-.25*k)+.03*sin(p.x*7.+k*2.);sk=smin(sk,el(a,vec3(0,.93+.20*k,.55-.15*k),vec3(.74-.05*k,.175,.34)),.04);}
 // chins

 for(int i=0;i<5;i++){float k=float(i);vec3 a=p;a.y-=.17*p.x*p.x*(1.-.1*k)+.035*sin(p.x*3.+k*1.7);
  float push=exp(-dot(p.xy-F.xy,p.xy-F.xy)*5.);if(i==1)a.y-=push*.07;if(i==2)a.y+=push*.10;
  sk=smin(sk,el(a,vec3(.04*sin(k*2.),-.84-.255*k,.42+.03*k),vec3(.86+.17*k,.265,.64+.05*k)),.035);}
 // flesh behind the bags under the eye, or the head is hollow between them and the cheeks
 sk=smin(sk,el(p,vec3(0,-.1,.35),vec3(.6,.24,.45)),.08);
 vec3 e=vec3(0,.36,.66);
 sk=lids(sk,p,e,.37,.62,.55,.04);
 for(int i=0;i<3;i++){float k=float(i);vec3 a=p;a.y-=.55*(p.x*p.x);sk=smin(sk,el(a,vec3(.0,-.045-.085*k,.86-.03*k),vec3(.40-.02*k,.052,.13)),.022);}
 // nose
 sk=smin(sk,el(p,vec3(.02,-.24,1.02),vec3(.25,.20,.24)),.06);sk=smin(sk,sp(p,vec3(-.23,-.29,.92),.15),.05);sk=smin(sk,sp(p,vec3(.25,-.27,.92),.16),.05);
 float hole=min(el(p,vec3(-.13,-.38,1.10),vec3(.085,.07,.12)),el(p,vec3(.15,-.37,1.10),vec3(.09,.075,.12)));sk=smax(sk,-hole,.04);
 // mouth
 vec3 mp=p;mp.y+=.10*p.x*p.x;sk=smin(sk,el(mp,vec3(.03,-.53,.88),vec3(.46,.085,.2)),.05);sk=smin(sk,el(mp,vec3(.05,-.76,.92),vec3(.42,.115,.24)),.04);
 float mo=el(mp,vec3(.03,-.635,1.0),vec3(.36,.075,.45));bool inM=-mo>sk-.02;sk=smax(sk,-mo,.03);
 sk=smin(sk,el(p,vec3(.02,-.55,.45),vec3(.62,.36,.40)),.02);
 // the opened fold
 float ff=el(p,F+vec3(0,-.01,.08),vec3(.48,.207,.40));bool inF=-ff>sk-.02;sk=smax(sk,-ff,.05);
 float fb=el(p,B+vec3(0,0,.05),vec3(.45,.115,.3));if(-fb>sk-.02)inF=true;sk=smax(sk,-fb,.04);
 sk-=bump*.35;
 if(sk<.12) sk+=.006*vn(p*38.);
 float mat=1.;if(inM)mat=6.;if(inF)mat=8.;if(hole<.02&&p.z>.8)mat=6.;
 o=vec2(sk,mat);
 if(uPart==0) return o;
 o=vec2(1e3,0.);
 if(uPart==2){
 // gums along the arc of the lower jaw, hidden by the lip, and teeth rooted in them: crooked, tapered, of uneven height, one missing
 vec3 g=p;g.z+=.55*g.x*g.x;
 o=vec2(el(g,vec3(.03,-.75,.97),vec3(.31,.035,.05)),14.);
 for(int i=0;i<6;i++){if(i==2)continue;float k=float(i);float x=-.24+.10*k;float h=.044+.014*sin(k*3.1);
  vec3 a=p-vec3(x,-.74+h,1.0-.55*x*x);a.xy=R(.2*sin(k*2.3))*a.xy;a.xz=R(-1.4*x)*a.xz;
  vec3 q=abs(a)-vec3(.02*(1.-.35*a.y/h),h,.01);o=U(o,vec2(length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-.02,3.));}
 // and the one that hangs from the upper gum, over the gap
 vec3 a=p-vec3(-.035,-.6,1.0);a.xy=R(-.12)*a.xy;vec3 q=abs(a)-vec3(.02*(1.+.35*a.y/.04),.04,.01);
 o=U(o,vec2(length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-.02,3.));
 return o;}
 // horn, snapped
 vec3 hp=p-vec3(.08,1.38,.35);float hn=cap(hp,vec3(0),vec3(.10,.42,.05),.21,.12)+.012*sin(hp.y*42.);hn=smax(hn,hp.y+hp.x*.7-.40+.05*vn(p*14.),.02);if(uPart==3) return vec2(hn,5.);
 if(uPart==4){
  vec3 b=p-vec3(.02,-1.20,.93);b.xy=R(.35)*b.xy;b.yz=R(-.25)*b.yz;
  // A tapered box of beaten brass, hollow below, with a strap loop on top and its clapper
  float w=.115-.22*b.y;vec3 q=abs(b)-vec3(w,.13,w*.62);
  float body=length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-.022;
  body=smax(body,-(length(max(abs(b+vec3(0,.05,0))-vec3(w-.025,.14,w*.62-.02),0.))-.008),.01);
  vec3 l=b-vec3(0,.17,0);float loop=length(vec2(length(l.xy)-.052,l.z))-.017;
  float clap=min(cap(b,vec3(0,.08,0),vec3(.01,-.14,.01),.012,.012),sp(b,vec3(.01,-.165,.01),.034));
  return vec2(min(min(body,loop),clap)*.8,13.);
 }
 if(uPart==1) o=U(o,vec2(el(p,vec3(0,-2.75,-.2),vec3(2.1,.62,1.15))+.02*sin(p.x*9.)*sin(p.z*4.)-.012*vn(p*30.),11.));
 return o;}
void surf(vec3 p,vec3 n,float ao,float m,inout vec3 a,inout float r,inout float w,inout vec3 bl,inout vec3 g){
 bl=vec3(.58,.13,.08);
 if(m==1.){a=mix(vec3(.50,.25,.16),vec3(.58,.20,.14),fbm(p*2.4));a=mix(a,vec3(.42,.20,.12),smoothstep(.55,.75,fbm(p*5.+2.))*.5);
  a=mix(a,vec3(.62,.12,.09),smoothstep(.65,.25,ao)*.55);a=mix(a,vec3(.16,.08,.04),smoothstep(.38,.1,ao)*.55);
  r=.42;w=.45;}
 if(m==6.){a=vec3(.30,.03,.03);r=.15;w=.9;}
 if(m==8.){a=mix(vec3(.46,.07,.06),vec3(.34,.12,.06),smoothstep(.4,.7,fbm(p*7.)));r=.16;w=1.;}
 if(m==3.){a=mix(vec3(.66,.56,.27),vec3(.28,.17,.05),smoothstep(.45,.75,fbm(p*12.)));a=mix(a,vec3(.30,.18,.07),smoothstep(-.68,-.73,p.y)*.7);r=.25;w=.6;}
 if(m==14.){a=mix(vec3(.55,.18,.17),vec3(.40,.10,.10),fbm(p*20.));r=.3;w=.9;}
 if(m==13.){a=mix(vec3(.40,.25,.06),vec3(.12,.17,.11),smoothstep(.5,.75,fbm(p*15.))*.6);a*=mix(.4,1.,smoothstep(.1,.6,ao));r=.24;w=.9;}
 if(m==5.){a=vec3(.58,.49,.33)*(.6+.6*vn(vec3(p.x*8.,p.y*30.,1.)));}
 if(m==11.){a=vec3(.42,.46,.46)*(1.-.5*smoothstep(.5,.7,fbm(p*4.)));r=.9;w=0.;}
}
