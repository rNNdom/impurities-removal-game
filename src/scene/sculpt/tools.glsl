// Shared by the bake and by the material on screen.
#define PI 3.14159265
float h11(float n){return fract(sin(n*127.1)*43758.5453);}
vec3 h33(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 #define H(o) h33(i+o).x
 return mix(mix(mix(H(vec3(0,0,0)),H(vec3(1,0,0)),f.x),mix(H(vec3(0,1,0)),H(vec3(1,1,0)),f.x),f.y),mix(mix(H(vec3(0,0,1)),H(vec3(1,0,1)),f.x),mix(H(vec3(0,1,1)),H(vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){return vn(p)*.55+vn(p*2.1+3.)*.28+vn(p*4.3+7.)*.17;}
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float smax(float a,float b,float k){return -smin(-a,-b,k);}
mat2 R(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float el(vec3 p,vec3 c,vec3 r){p-=c;float a=length(p/r),b=length(p/(r*r));return b<1e-5?-min(r.x,min(r.y,r.z)):a*(a-1.)/b;}
float sp(vec3 p,vec3 c,float r){return length(p-c)-r;}
float cap(vec3 p,vec3 a,vec3 b,float ra,float rb){vec3 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.);return length(pa-ba*h)-mix(ra,rb,h);}
vec2 U(vec2 a,vec2 b){return a.x<b.x?a:b;}
// one ball per cell of a grid: pimples, pores, warts
float lat(vec3 p,float s,float r0,float r1,float prob,float seed){
 vec3 q=p/s,c=floor(q),f=fract(q)-.5,h=h33(c+seed);float edge=(.5-max(abs(f.x),max(abs(f.y),abs(f.z))))*s+.09;
 if(h33(c+seed+17.).y>prob)return edge;
 float r=mix(r0,r1,h.x*h.x);vec3 o=(h.yzx-.5)*max(0.,1.-2.2*r/s);
 return min(length(f-o)*s-r,edge);}
float latHair(vec3 p,float s,vec3 dir,float w,float prob,float seed){
 vec3 q=p/s,c=floor(q),f=(fract(q)-.5)*s,h=h33(c+seed);float edge=(s*.5-max(abs(f.x),max(abs(f.y),abs(f.z))))+.03;
 if(h.x>prob)return edge;vec3 d=normalize(dir+(h-.5)*1.1);vec3 o=(h.yzx-.5)*s*.3;
 return min(cap(f,o-d*s*.36,o+d*s*.36,w,w*.4),edge);}
vec3 gEc;float gEr;vec3 gEg;float gEk; // eye that was hit
void ball(inout vec2 o,vec3 p,vec3 c,float r,vec3 gaze,float kind){float d=length(p-c)-r;if(d<o.x){o=vec2(d,2.);gEc=c;gEr=r;gEg=normalize(gaze);gEk=kind;}}
// lids swell around the ball, then a slit is cut open
float lids(float sk,vec3 p,vec3 c,float r,float up,float low,float tilt){
 sk=smin(sk,length(p-c)-r*1.17,r*.35);vec3 q=p-c;q.xy=R(tilt)*q.xy;
 return smax(sk,-el(q,vec3(0,(up-low)*r*.5,r*.95),vec3(r*.98,(up+low)*r*.5,r*1.1)),r*.12);}
float hair(vec3 p,vec3 a,vec3 b,vec3 c,float w){float d=1e3;vec3 q=a;for(int i=1;i<=5;i++){float t=float(i)/5.;vec3 n=mix(mix(a,b,t),mix(b,c,t),t);d=min(d,cap(p,q,n,w*(1.2-t),w*(1.-t)+.0015));q=n;}return d;}
// bristles rooted along the front of a roll
float bristles(vec3 p,vec3 c,vec3 r,float bend,float seed,int n){float d=1e3;for(int i=0;i<n;i++){float h=h11(float(i)+seed),x=(float(i)+h)/float(n)*1.7-.85;float v=(h11(float(i)*3.+seed)-.5)*1.1;float z=sqrt(max(0.,1.-x*x-v*v*.6));vec3 a=c+r*vec3(x,v*.75,z*.93);a.y+=bend*a.x*a.x;vec3 k=normalize(vec3(x*.9,v*.6-.25,z))*(.10+.10*h);d=min(d,hair(p,a,a+k*.6,a+k+vec3((h-.5)*.08,-.07,0),.0075));}return d;}
float nail(vec3 p,vec3 c,vec3 r){return el(p,c,r);}
