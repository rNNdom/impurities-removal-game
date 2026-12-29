// Señor Seta: sagging skin under a cap that melts.
// Spores and mushrooms are not here: they come out, so they are built apart.
// Parts: 0 skin, 1 towel over the shoulders, 2 cap; 9 is everything the tools rest on.
uniform int uPart;
vec2 map(vec3 p){vec2 o;vec3 b=p;b.x-=.06*sin(p.y*2.);
 float sk=el(b,vec3(0,.28,0),vec3(.74,.86,.70));sk=smin(sk,el(b,vec3(.02,-.55,.12),vec3(.70,.62,.60)),.15);
 // melting jowls
 for(int s=-1;s<2;s+=2){float f=float(s);for(int i=0;i<4;i++){float k=float(i);vec3 a=b;a.y+=.55*(b.x-f*.4)*f-.0*k;sk=smin(sk,el(a,vec3(f*(.50+.05*k),-.12-.235*k-(f>0.?.07:0.),.42-.04*k),vec3(.27,.155+.02*k,.27)),.03);}
  sk=smin(sk,el(b,vec3(f*.62,-1.08-(f>0.?.12:0.),.30),vec3(.24,.36,.26)),.05);}
 for(int i=0;i<4;i++){float k=float(i);vec3 a=b;a.y-=.3*b.x*b.x;sk=smin(sk,el(a,vec3(0,-1.12-.2*k,.36-.03*k),vec3(.55+.09*k,.17,.42)),.03);}
 vec3 e1=vec3(-.30,.36,.56),e2=vec3(.31,.24,.55);sk=lids(sk,p,e1,.185,.42,.60,.22);sk=lids(sk,p,e2,.21,.22,.78,-.34);
 for(int s=0;s<2;s++)for(int i=0;i<4;i++){vec3 c=s==0?e1:e2;float k=float(i);vec3 a=p-c;a.y-=1.5*a.x*a.x;sk=smin(sk,el(a,vec3(0,-.235-.075*k,.09-.012*k),vec3(.23-.012*k,.048,.12)),.02);}
 // drooping nose
 sk=smin(sk,smin(cap(p,vec3(0,.28,.66),vec3(.03,-.12,.95),.10,.16),cap(p,vec3(.03,-.12,.95),vec3(.07,-.46,1.02),.16,.19),.08),.06);sk=smin(sk,sp(p,vec3(-.13,-.36,.92),.10),.05);sk=smin(sk,sp(p,vec3(.24,-.40,.90),.10),.05);
 vec3 mp=p;mp.y+=.35*p.x*p.x-.12*p.x;sk=smin(sk,el(mp,vec3(.05,-.86,.72),vec3(.36,.08,.15)),.05);float mo=el(mp,vec3(.05,-.75,.80),vec3(.31,.10,.40));bool inM=-mo>sk-.02;sk=smax(sk,-mo,.03);
 if(sk<.1) sk+=.012*fbm(p*16.);
 o=vec2(sk,inM?6.:1.);
 if(uPart==0) return o;
 if(uPart!=9) o=vec2(1e3,0.);
 // cap: lopsided, melting
 vec3 c=p-vec3(.04,.98,-.05);c.xy=R(.09)*c.xy;float ang=atan(c.x,c.z),rad=length(c.xz);
 float rim=1.42+.09*sin(ang*3.+1.)+.05*sin(ang*7.);float sag=.34*smoothstep(.5,1.5,rad);float cp=length(vec3(c.x/rim*1.35,(c.y+sag)*1.28,c.z/rim*1.35))-.98;cp=smax(cp,-(length(vec3(c.x/rim*1.35,(c.y+sag+.20)*1.45,c.z/rim*1.35))-.93),.07);
 cp-=.02*sin(ang*5.+c.y*6.);
 for(int i=0;i<13;i++){float k=float(i);float a=-1.55+.258*k+.08*sin(k*7.);float L=.05+.22*h11(k+3.)*h11(k+3.);vec3 q=vec3(sin(a)*.97*rim*.73+.04,.60-.10*sin(a),cos(a)*rim*.71-.05);cp=smin(cp,smin(cap(p,q+vec3(0,.16,0),q-vec3(0,L,0),.06,.028),sp(p,q-vec3(0,L+.02,0),.045),.04),.07);}
 bool under=c.y+sag<-.02&&rad<rim*.70&&c.y+sag<.12;float wart=1e3;if(cp<.12&&!under){wart=lat(p+vec3(.02*fbm(p*8.)),.36,.05,.13,.62,2.);cp=smin(cp,max(wart+.03,cp-.045),.03);}
 if(uPart==2||uPart==9) return U(o,vec2(cp*.7,under?12.:5.));
 o=U(o,vec2(el(p,vec3(0,-2.25,-.3),vec3(1.5,.62,.85))-.01*vn(p*30.),11.));return o;}
void surf(vec3 p,vec3 n,float ao,float m,inout vec3 a,inout float r,inout float w,inout vec3 bl,inout vec3 g){bl=vec3(.6,.25,.12);
 if(m==1.){a=mix(vec3(.52,.40,.25),vec3(.40,.30,.20),fbm(p*2.6));a=mix(a,vec3(.18,.22,.10),smoothstep(.5,.75,fbm(p*3.1+8.))*.8);a=mix(a,vec3(.40,.18,.22),smoothstep(.55,.72,fbm(p*2.+3.))*.5);a=mix(a,vec3(.12,.07,.03),smoothstep(.5,.1,ao)*.6);
  r=.35;w=.6;}
 if(m==6.){a=vec3(.16,.04,.06);r=.12;w=1.;}
 if(m==5.){float wa=lat(p+vec3(.02*fbm(p*8.)),.36,.05,.13,.62,2.);a=mix(vec3(.40,.030,.025),vec3(.22,.02,.05),fbm(p*3.));a=mix(a,vec3(.10,.09,.02),smoothstep(.55,.78,fbm(p*2.2+4.))*.8);a=mix(a,vec3(.68,.58,.38),smoothstep(-.005,-.03,wa));r=.12;w=1.;}
 if(m==12.){float an=atan(p.x-.04,p.z+.05);a=vec3(.55,.40,.26)*(.35+.65*smoothstep(-.6,.6,sin(an*90.)));r=.5;w=.3;}
 if(m==11.){a=vec3(.45,.42,.34)*(1.-.5*smoothstep(.45,.7,fbm(p*4.)));r=.9;w=0.;}}
