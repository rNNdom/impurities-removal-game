// Triz, a mutant with a second head, six eyes and a mouth on the cheek, sculpted wide open.
// Nothing here looks like dirt that could not be cleaned: that is built apart.
// Parts: 0 skin and the teeth of the cheek, that move with it, 1 towel, 2 the other teeth, 3 horns, 4 what the mouth had swallowed.
uniform int uPart;
float duck(vec3 p,out float mat){
 float body=smin(el(p,vec3(0,-.03,0),vec3(.105,.068,.075)),cap(p,vec3(-.07,-.02,0),vec3(-.125,.045,0),.035,.008),.04);
 float head=sp(p,vec3(.055,.072,.01),.056);float d=smin(body,head,.03);
 for(int s=-1;s<2;s+=2)d=smin(d,el(p,vec3(-.015,-.02,float(s)*.066),vec3(.052,.034,.018)),.012);
 float beak=el(p,vec3(.118,.062,.012),vec3(.034,.013,.026));beak=min(beak,el(p,vec3(.112,.046,.012),vec3(.026,.009,.02)));
 float eye=min(sp(p,vec3(.085,.092,.052),.0125),sp(p,vec3(.092,.092,-.03),.0125));
 mat=20.;if(beak<d){d=beak;mat=21.;}if(eye<d){d=eye;mat=22.;}return d;}
vec2 map(vec3 p){vec2 o;float sk=el(p,vec3(-.22,.45,0),vec3(.82,.80,.78));
 sk=smin(sk,el(p,vec3(.62,.92,.02),vec3(.55,.60,.55)),.12); // the other head
 sk=smin(sk,el(p,vec3(-.12,-.45,.15),vec3(.86,.62,.66)),.14);sk=smin(sk,el(p,vec3(-.92,-.25,.10),vec3(.36,.52,.42)),.06);sk=smin(sk,el(p,vec3(.72,-.40,.12),vec3(.46,.50,.48)),.05);
 sk=smin(sk,el(p,vec3(-.80,1.02,.05),vec3(.34,.32,.34)),.06);
 for(int i=0;i<4;i++){float k=float(i);vec3 a=p;a.y-=.16*p.x*p.x+.05*sin(p.x*3.+k*2.);sk=smin(sk,el(a,vec3(.05*sin(k*3.),-1.05-.25*k,.36+.03*k),vec3(.92+.16*k,.25,.62)),.035);}
 // crease between both heads
 for(int i=0;i<4;i++){float k=float(i);vec3 a=p-vec3(.24+.02*k,.98-.13*k,.62);a.xy=R(.9)*a.xy;sk=smin(sk,el(a,vec3(0),vec3(.20,.048,.12)),.02);}
 if(uPart==4){vec3 b=p-vec3(.74,-.42,.50);b.xy=R(-.5)*b.xy;b.xz=R(.55)*b.xz;float dm;float d=duck(b,dm);return vec2(d*.9,dm);}
 vec3 E[6];float r[6];float up[6];up[0]=.55;up[1]=.62;up[2]=.66;up[3]=.5;up[4]=.7;up[5]=.58;E[0]=vec3(-.52,.42,.62);r[0]=.27;E[1]=vec3(.06,.30,.72);r[1]=.17;E[2]=vec3(-.24,.92,.62);r[2]=.14;E[3]=vec3(.52,1.02,.46);r[3]=.15;E[4]=vec3(.86,.98,.40);r[4]=.19;E[5]=vec3(-.95,-.08,.42);r[5]=.12;
 for(int i=0;i<6;i++)sk=lids(sk,p,E[i],r[i],up[i],.70,.7*sin(float(i)*4.));
 for(int s=0;s<2;s++)for(int i=0;i<4;i++){float k=float(i);vec3 a=p-E[s];float R0=r[s]*1.15;a.y-=1.4*a.x*a.x;sk=smin(sk,el(a,vec3(0,-R0-.03-.07*k,.08-.02*k),vec3(R0,.046,.12)),.02);}
 // noses
 sk=smin(sk,el(p,vec3(-.20,-.02,.88),vec3(.22,.20,.24)),.05);sk=smin(sk,sp(p,vec3(-.40,-.08,.78),.12),.04);sk=smin(sk,el(p,vec3(.72,.76,.58),vec3(.10,.10,.12)),.05);
 float ho=min(el(p,vec3(-.28,-.14,.99),vec3(.07,.065,.12)),el(p,vec3(-.11,-.13,1.0),vec3(.055,.06,.12)));ho=min(ho,min(sp(p,vec3(.68,.71,.68),.030),sp(p,vec3(.76,.71,.68),.030)));sk=smax(sk,-ho,.02);
 // mouths: a wide crooked one, the twin's, one that should not be there
 vec3 mp=p-vec3(-.12,-.48,0);mp.xy=R(-.14)*mp.xy;mp.y-=.32*mp.x*mp.x;sk=smin(sk,el(mp,vec3(0,.12,.80),vec3(.52,.07,.13)),.04);sk=smin(sk,el(mp,vec3(.03,-.16,.80),vec3(.50,.09,.18)),.04);float mo=el(mp,vec3(0,-.01,.90),vec3(.47,.105,.42));
 vec3 m2=p-vec3(.74,.55,.60);m2.xy=R(.25)*m2.xy;float mo2=el(m2,vec3(0),vec3(.17,.075,.25));sk=smin(sk,length(vec2(length(m2.xy*vec2(1.,2.1))-.17,m2.z+.05))-.035,.03);
 vec3 m3=p-vec3(.74,-.42,.55);m3.xy=R(1.2)*m3.xy;float mo3=el(m3,vec3(0),vec3(.255,.175,.30));sk=smin(sk,length(vec2(length(m3.xy*vec2(1.,1.46))-.262,m3.z+.0))-.036,.05);
 float mm=min(mo,min(mo2,mo3));bool inM=-mm>sk-.02;bool inF=-mo3>sk-.02;sk=smax(sk,-mm,.02);
 if(sk<.15) sk+=.008*vn(p*32.);
 // four ears
 for(int s=-1;s<2;s+=2)for(int j=0;j<2;j++){float f=float(s),k=float(j);if(s>0&&j==0)continue;vec3 c=vec3(f*(1.08-.05*k)+(s>0?.10:-.0),.50-.62*k,-.05);float er=el(p,c,vec3(.24,.28,.12));er=smax(er,-el(p,c+vec3(f*.03,0,.12),vec3(.15,.19,.10)),.04);sk=smin(sk,er,.05);}
 o=vec2(sk,inF?8.:inM||ho<.012?6.:1.);
 if(uPart==0){
  // Teeth all around the edge of the cheek, pointing inwards
  for(int i=0;i<13;i++){float k=float(i),t=k/13.*6.2832+.2,h=h33(vec3(k,3.,7.)).x;vec2 e=vec2(cos(t)*.245,sin(t)*.168);vec3 f=vec3(e,.045),g=vec3(e*(.62+.12*h),.085);o=U(o,vec2(cap(m3,f,g,.027,.007),3.));}
  return o;}
 o=vec2(1e3,0.);
 if(uPart==2){
 for(int i=0;i<11;i++){float k=float(i);float x=-.38+.076*k;float h=h33(vec3(k,1.,5.)).x;if(h>.2)o=U(o,vec2(cap(mp,vec3(x,.10,.92-.5*x*x),vec3(x+.05*sin(k*4.),.0-.06*h,.97-.5*x*x),.032,.014),3.));if(h<.75)o=U(o,vec2(cap(mp,vec3(x+.03,-.12,.92-.5*x*x),vec3(x+.05*sin(k*6.),.0+.07*h,1.-.5*x*x),.034,.012),3.));}
 for(int i=0;i<5;i++){float k=float(i);o=U(o,vec2(cap(m2,vec3(-.10+.05*k,.06,.02),vec3(-.10+.05*k,-.0,.05),.018,.007),3.)); }
 return o;}
 // horns
 if(uPart==3) for(int s=0;s<3;s++){vec3 a=s==0?vec3(-.95,1.22,.1):s==1?vec3(.95,1.38,.0):vec3(.42,1.42,.2);vec3 d=s==0?vec3(-.25,.42,.05):s==1?vec3(.32,.34,0):vec3(.02,.24,.05);float h=smin(cap(p,a,a+d,.13,.075),cap(p,a+d,a+d*1.7+vec3(-d.x*.6,.0,.05),.075,.012),.04)+.008*sin(length(p-a)*48.);o=U(o,vec2(h,5.));}
 if(uPart==1) o=U(o,vec2(el(p,vec3(0,-2.55,-.2),vec3(1.9,.62,1.0))-.01*vn(p*30.),11.));return o;}
void surf(vec3 p,vec3 n,float ao,float m,inout vec3 a,inout float r,inout float w,inout vec3 bl,inout vec3 g){bl=vec3(.45,.35,.05);
 if(m==1.){a=mix(vec3(.36,.38,.12),vec3(.46,.38,.18),fbm(p*2.4));a=mix(a,vec3(.42,.14,.20),smoothstep(.45,.7,fbm(p*1.8+5.))*.8);a=mix(a,vec3(.12,.16,.05),smoothstep(.55,.75,fbm(p*4.+1.))*.6);a=mix(a,vec3(.16,.06,.03),smoothstep(.5,.1,ao)*.6);
  r=.28;w=.75;}
 if(m==8.){a=mix(vec3(.36,.05,.12),vec3(.24,.10,.08),smoothstep(.4,.7,fbm(p*7.)));r=.14;w=1.;}
 if(m==20.){a=vec3(.62,.42,.02)*mix(.45,1.,smoothstep(.1,.6,ao));a=mix(a,vec3(.22,.20,.05),smoothstep(.55,.75,fbm(p*22.))*.6);r=.25;w=.8;}
 if(m==21.){a=vec3(.62,.16,.02);r=.25;w=.7;}
 if(m==22.){a=vec3(.012);r=.08;w=1.;}
 if(m==6.){a=vec3(.26,.03,.08);r=.1;w=1.;} if(m==3.){a=mix(vec3(.62,.54,.24),vec3(.22,.13,.04),smoothstep(.4,.7,fbm(p*12.)));r=.2;w=.8;}
 if(m==5.){a=vec3(.46,.38,.24)*(.6+.6*vn(p*vec3(9,22,9)));r=.4;}
 if(m==11.){a=vec3(.44,.24,.10)*(1.-.5*smoothstep(.45,.7,fbm(p*4.)));r=.9;w=0.;}}
