// Conde Vlado as sculpted by Gemini 4 Neon, split into parts so that each can become a mesh of its own.
// Nothing here looks like dirt that could not be cleaned: pimples, pores and what hides under the wig are built apart.
// Parts: 0 skin, 1 coat, 2 cravat, 3 wig, 4 lid of the wig (shut), 5 teeth, 6 brows and moustache, 7 monocle, 8 comb;
// 9 is everything the tools rest on.
uniform int uPart;
// Smooth torus helper for monocle & bezels
float tor(vec3 p, vec2 t){
 vec2 q=vec2(length(p.xy)-t.x,p.z);
 return length(q)-t.y;
}

// Rotated coordinate helpers around a pivot
// Note: common.glsl R(a) = mat2(c,-s,s,c) -> R(a)*v = (c*x+s*y, -s*x+c*y)
// Positive angle in rotXY lifts +x points UPWARD (+y) in object space.
vec3 rotXY(vec3 p, vec3 piv, float a){
 p-=piv; p.xy=R(a)*p.xy; return p+piv;
}
vec3 rotYZ(vec3 p, vec3 piv, float a){
 p-=piv; p.yz=R(a)*p.yz; return p+piv;
}

// Sculpted baroque powdered wig sausage-roll with combed hair grooves
float wigRoll(vec3 p, vec3 c, vec3 r, float tilt, float twist){
 vec3 q=p-c;
 q.xy=R(tilt)*q.xy;
 q.yz=R(twist)*q.yz;
 float d=el(q,vec3(0),r);
 float ang=atan(q.y,q.z);
 float flutes=.014*sin(q.x*26.+ang*2.5)+.006*sin(q.x*52.-ang*4.);
 return d-flutes;
}

// Smooth tapered bezier strand for coarse sculpted hair bundles
float strand(vec3 p, vec3 a, vec3 b, vec3 c, float r0, float r1, float r2){
 float d=1e3; vec3 q=a;
 for(int i=1;i<=5;i++){
  float t0=float(i-1)/5., t1=float(i)/5.;
  vec3 n=mix(mix(a,b,t1),mix(b,c,t1),t1);
  float ra=t0<.5?mix(r0,r1,t0*2.):mix(r1,r2,(t0-.5)*2.);
  float rb=t1<.5?mix(r0,r1,t1*2.):mix(r1,r2,(t1-.5)*2.);
  d=min(d,cap(p,q,n,ra,rb));
  q=n;
 }
 return d;
}

// Smooth curved vampire fang along quadratic bezier (crisp monotonic taper)
float fang(vec3 p, vec3 a, vec3 b, vec3 c, float r0, float r1){
 float d=1e3; vec3 q=a;
 for(int i=1;i<=6;i++){
  float t0=float(i-1)/6., t1=float(i)/6.;
  vec3 n=mix(mix(a,b,t1),mix(b,c,t1),t1);
  float ra=mix(r0,r1,pow(t0,1.2));
  float rb=mix(r0,r1,pow(t1,1.2));
  d=min(d,cap(p,q,n,ra,rb));
  q=n;
 }
 return d;
}

// Long pointed gnawed vampire ear (clearly visible poking out between baroque wig curls on BOTH sides!)
float vampireEar(vec3 p, float side){
 // side = -1 (viewer's left) or +1 (viewer's right)
 // Left ear slightly higher/prouder so it emerges clearly between left baroque side-rolls!
 vec3 base = vec3(side * (side < 0. ? 0.88 : 0.84), (side < 0. ? 0.22 : 0.14), -0.02);
 vec3 q = p - base;
 q.x *= side; // mirror so +x is always outward
 // Angle gracefully outward & upward into a narrow pointed aristocratic Nosferatu ear!
 q.xy = R(side < 0. ? 0.28 : 0.34) * q.xy;
 q.xz = R(-0.16) * q.xz;

 float blade = smin(
  cap(q, vec3(0.0, 0.0, 0.0), vec3(0.40, 0.17, -0.03), 0.135, 0.072),
  cap(q, vec3(0.38, 0.16, -0.03), vec3(0.68, 0.31, -0.06), 0.072, 0.013),
  .06
 );
 float ear = smin(blade, el(q, vec3(0.25, 0.08, -0.02), vec3(0.28, 0.135, 0.062)), .06);
 ear = smin(ear, el(q, vec3(0.08, -0.13, 0.02), vec3(0.11, 0.125, 0.072)), .05);
 // Rolled outer cartilage helix rim
 ear = smin(ear, cap(q, vec3(0.04, 0.12, 0.03), vec3(0.58, 0.28, -0.03), 0.040, 0.017), .03);
 // Sculpted inner concha hollow facing forward (+z)
 float hollow = smin(
  el(q, vec3(0.19, 0.04, 0.09), vec3(0.20, 0.082, 0.08)),
  cap(q, vec3(0.16, 0.04, 0.08), vec3(0.48, 0.19, 0.04), 0.052, 0.017),
  .04
 );
 ear = smax(ear, -hollow, .025);

 // Asymmetric gnawed notches ("algo roidas") along upper & outer ear edges!
 float notch1 = sp(q, vec3(0.36 + 0.04*side, 0.23, -0.01), 0.056 + 0.008 * side);
 float notch2 = sp(q, vec3(0.52, 0.20, -0.04), 0.042);
 float notch3 = sp(q, vec3(0.26, -0.08, -0.01), 0.044 - 0.006 * side);
 ear = smax(ear, -min(min(notch1, notch2), notch3), .015);
 return ear;
}

const vec3 HINGE = vec3(-0.04, 1.22, 0.16);

vec2 map(vec3 p){
 vec2 o=vec2(1e3,0.);
 float bump=(fbm(p*2.5)-.5)*.052;
 float fine=(vn(p*26.)-.5)*.005;

 // ==========================================
 // 1. HEAD BASE: Asymmetric melted-candle baroque aristocrat + SOLID MIDFACE & NECK BACKING!
 // ==========================================
 float sk=el(p,vec3(0.02,0.34,-0.08),vec3(0.76,0.78,0.74));
 sk=smin(sk,el(p,vec3(-0.08,0.72,0.22),vec3(0.64,0.44,0.52)),.16);

 // SOLID CENTRAL MAXILLA / UPPER-JAW / SUB-NOSE FLESH CORE (100% seals nose-mustache & mouth!)
 sk=smin(sk,el(p,vec3(0.0,-0.44,0.24),vec3(0.62,0.56,0.62)),.14);
 sk=smin(sk,el(p,vec3(0.0,-0.48,0.68),vec3(0.38,0.22,0.28)),.10);
 // Solid jaw-to-neck throat core (seals ALL gaps between chin, jowls and neck!)
 sk=smin(sk,el(p,vec3(0.0,-1.16,0.08),vec3(0.54,0.46,0.52)),.14);

 // Exposed balding right scalp depression under the lifted wig lid (smooth gentle bowl, zero stripes!)
 float scalpBowl=el(p,vec3(0.46,1.02,0.44),vec3(0.39,0.22,0.37));
 sk=smax(sk,-scalpBowl,.13);
 float cavMask=el(p,vec3(0.47,1.00,0.38),vec3(0.41,0.26,0.43));
 bool inCav = cavMask < 0.0 && p.y > 0.74;

 // Viewer's left cheek (x<0): pinched upward around monocle
 sk=smin(sk,el(p,vec3(-0.46,-0.16,0.28),vec3(0.41,0.45,0.44)),.14);
 sk=smin(sk,el(p,vec3(-0.52,-0.56,0.20),vec3(0.36,0.39,0.42)),.13);

 // Viewer's right cheek (x>0): MASSIVE bloated sagging asymmetrical jowl-pouch!
 sk=smin(sk,el(p,vec3(0.56,-0.46,0.28),vec3(0.54,0.58,0.52)),.14);
 sk=smin(sk,el(p,vec3(0.76,-0.88,0.22),vec3(0.35,0.39,0.34)),.09);
 sk=smin(sk,el(p,vec3(0.42,-0.98,0.32),vec3(0.36,0.28,0.36)),.10);

 // Pointed aristocratic chin (off-center) + soft wattle under chin
 sk=smin(sk,el(p,vec3(-0.08,-1.04,0.52),vec3(0.30,0.26,0.36)),.12);
 sk=smin(sk,el(p,vec3(0.06,-1.24,0.30),vec3(0.46,0.24,0.42)),.10);
 // Solid neck connecting cleanly into cravat & velvet shoulders
 sk=smin(sk,el(p,vec3(0.0,-1.54,-0.04),vec3(0.48,0.50,0.48)),.14);

 // LONG POINTED GNAWED VAMPIRE EARS ON BOTH SIDES (clearly visible peeking between wig curls!)
 sk=smin(sk,vampireEar(p,-1.),.06);
 sk=smin(sk,vampireEar(p, 1.),.06);

 // Forehead wrinkles (asymmetric furrowed brow on viewer's left)
 for(int i=0;i<3;i++){
  float k=float(i);
  vec3 fp=p; fp.y+=.06*sin(p.x*3.5+k*1.2)-.04*p.x;
  sk=smin(sk,el(fp,vec3(-0.22,0.68+0.11*k,0.61-0.05*k),vec3(0.34,0.048,0.13)),.035);
 }

 // ==========================================
 // 2. EYES, BROW ROLLS & FLESH-ENGULFED MONOCLE
 // ==========================================
 vec3 eL=vec3(-0.35,0.26,0.60); // viewer's left: arrogant monocle eye
 vec3 eR=vec3(0.34,0.14,0.57);  // viewer's right: droopy milky cataract eye

 // Heavy overhanging brow-fold drooping dramatically over the right (cataract) eye
 vec3 brp=p-vec3(0.38,0.40,0.66);
 brp.xy=R(-0.26)*brp.xy;
 sk=smin(sk,el(brp,vec3(0),vec3(0.38,0.135,0.23)),.06);
 sk=smin(sk,el(p,vec3(0.56,0.24,0.60),vec3(0.19,0.15,0.18)),.05);

 // Arched pompous left brow ridge above monocle
 vec3 blp=p-vec3(-0.37,0.56,0.63);
 blp.xy=R(0.22)*blp.xy;
 sk=smin(sk,el(blp,vec3(0),vec3(0.30,0.082,0.16)),.05);

 // Eyelids around eyeballs
 sk=lids(sk,p,eL,0.205,0.56,0.48,0.08);
 sk=lids(sk,p,eR,0.190,0.20,0.42,-0.24);

 // FLESH ROLLS PARTIALLY SWALLOWING THE MONOCLE RIM
 vec3 mp1=p-vec3(-0.355,0.26,0.72);
 mp1.xy=R(0.10)*mp1.xy;
 sk=smin(sk,el(mp1,vec3(-0.11,0.23,0.04),vec3(0.18,0.072,0.095)),.04);
 sk=smin(sk,el(mp1,vec3(0.05,-0.25,0.04),vec3(0.18,0.075,0.095)),.04);

 // Triple swollen organic purple water-bags under droopy right eye
 for(int i=0;i<3;i++){
  float k=float(i);
  vec3 bp=p;
  bp.y-=.30*(p.x-0.36)*(p.x-0.36) + .018*sin(p.x*13.+k*2.1);
  sk=smin(sk,el(bp,vec3(0.36+0.03*k,-0.07-0.105*k,0.72-0.02*k),vec3(0.28+0.04*k,0.062,0.14)),.042);
 }

 // ==========================================
 // 3. BULBOUS AQUILINE ARISTOCRAT NOSE
 // ==========================================
 float nose=cap(p,vec3(-0.02,0.28,0.76),vec3(0.02,-0.14,1.02),0.125,0.155);
 nose=smin(nose,el(p,vec3(0.04,-0.25,1.04),vec3(0.21,0.20,0.24)),.08);
 nose=smin(nose,el(p,vec3(-0.19,-0.27,0.92),vec3(0.135,0.125,0.145)),.06);
 nose=smin(nose,el(p,vec3(0.23,-0.30,0.90),vec3(0.155,0.135,0.145)),.06);
 nose=smin(nose,sp(p,vec3(-0.10,-0.04,0.97),0.052),.025);
 sk=smin(sk,nose,.06);
 // Shallow-backed flared dark nostrils (NEVER punch through to background!)
 float nost=min(
  el(p,vec3(-0.13,-0.37,0.96),vec3(0.060,0.048,0.075)),
  el(p,vec3(0.15,-0.39,0.94),vec3(0.068,0.052,0.075))
 );
 sk=smax(sk,-nost,.03);

 // Softly blended nasolabial creases
 sk=smin(sk,cap(p,vec3(-0.24,-0.34,0.74),vec3(-0.38,-0.68,0.66),0.075,0.085),.16);
 sk=smin(sk,cap(p,vec3(0.26,-0.36,0.75),vec3(0.44,-0.78,0.65),0.095,0.115),.14);

 // ==========================================
 // 4. SMUG PURSED ARISTOCRATIC MOUTH (CLOSED/SMIRKING)
 // ==========================================
 vec3 mup=p;
 mup.y-=-0.06*p.x + 0.16*p.x*p.x;
 sk=smin(sk,el(mup,vec3(-0.02,-0.60,0.85),vec3(0.38,0.074,0.18)),.05);
 sk=smin(sk,el(mup,vec3(-0.01,-0.56,0.92),vec3(0.16,0.058,0.11)),.05);
 sk=smin(sk,el(mup,vec3(-0.01,-0.76,0.78),vec3(0.34,0.082,0.19)),.05);
 float mSlit=el(mup,vec3(-0.01,-0.68,0.93),vec3(0.34,0.028,0.18));
 bool inM = -mSlit > sk - .02;
 sk=smax(sk,-mSlit,.02);

 // ==========================================
 // 5. SKIN LUMPS, VOLUMETRIC PIMPLES & LIPSCHITZ-SAFE BLACKHEAD PORES!
 // ==========================================
 sk=smin(sk,sp(p,vec3(-0.72,0.44,0.34),0.070),.025);

 sk-=bump*.45;

 float mat=1.;
 if(inCav) mat=8.;
 if(inM) mat=6.;
 if(nost<.02 && p.z>.82) mat=6.;

 if(sk<.12) sk+=fine;
 o=vec2(sk*0.86,mat);

 if(uPart==0) return o;
 if(uPart!=9) o=vec2(1e3,0.);

 // ==========================================
 // 7. TARNISHED ANTIQUE BRASS MONOCLE + FLUSH DRAPED CHAIN
 // ==========================================
 vec3 mPos=p-vec3(-0.355,0.26,0.75);
 mPos.xy=R(0.10)*mPos.xy;
 mPos.xz=R(-0.12)*mPos.xz;
 float mon=tor(mPos,vec2(0.255,0.028));
 mon=smin(mon,tor(mPos-vec3(-0.28,-0.03,0.0),vec2(0.044,0.015)),.01);
 float ch=1e3;
 vec3 c0=vec3(-0.635,0.22,0.72), c1=vec3(-0.77,-0.26,0.70), c2=vec3(-0.52,-0.96,0.69), c3=vec3(-0.08,-1.41,0.66);
 vec3 prev=c0;
 for(int i=1;i<=12;i++){
  float t=float(i)/12.;
  float it=1.-t;
  vec3 nxt=it*it*it*c0 + 3.*it*it*t*c1 + 3.*it*t*t*c2 + t*t*t*c3;
  float linkR=.011+.005*abs(sin(t*95.));
  ch=min(ch,cap(p,prev,nxt,linkR,linkR));
  prev=nxt;
 }
 if(uPart==7) return vec2(min(mon,ch),13.);

 // ==========================================
 // 8. BAROQUE POWDERED WIG — LEFT FUSED, RIGHT LIFTED UPWARD, PARTED AROUND BOTH POINTED EARS!
 // ==========================================
 float wBump=(fbm(p*4.5)-.5)*.028;

 vec3 wl=p-vec3(-0.34,1.22,0.16);
 wl.xy=R(0.16)*wl.xy;
 float pomL=el(wl,vec3(0),vec3(0.56,0.42,0.66)) - .018*sin(wl.x*18.+wl.y*6.) - .008*sin(wl.x*42.);
 float backWig=el(p,vec3(-0.06,0.92,-0.40),vec3(0.92,0.62,0.54)) - .016*sin(p.x*16.);
 float wigStatic=smin(pomL,backWig,.14);

 // Iconic Baroque side-rolls on viewer's left — cleanly parted ABOVE & BELOW the long pointed left vampire ear!
 wigStatic=smin(wigStatic,wigRoll(p,vec3(-0.88,0.86,0.10),vec3(0.32,0.17,0.40),0.24,0.15),.05);
 wigStatic=smin(wigStatic,wigRoll(p,vec3(-0.90,0.61,0.08),vec3(0.28,0.145,0.36),0.16,0.10),.05);
 wigStatic=smin(wigStatic,wigRoll(p,vec3(-0.90,-0.08,-0.04),vec3(0.27,0.16,0.34),0.00,0.05),.05);
 wigStatic=smin(wigStatic,wigRoll(p,vec3(-0.80,-0.32,-0.22),vec3(0.23,0.17,0.25),-0.18,0.0),.06);

 // Lower sagging right side-rolls — tucked cleanly BELOW the long pointed right vampire ear!
 wigStatic=smin(wigStatic,wigRoll(p,vec3(0.94,-0.08,-0.08),vec3(0.27,0.16,0.34),-0.24,-0.08),.06);
 wigStatic=smin(wigStatic,wigRoll(p,vec3(0.90,-0.34,-0.16),vec3(0.24,0.15,0.30),-0.30,-0.05),.05);

 // Carve generous open cavity ONLY out of static wig
 float cavCut=el(p,vec3(0.54,1.04,0.42),vec3(0.58,0.46,0.60));
 wigStatic=smax(wigStatic,-cavCut,.06);

 if(uPart==3) return vec2((wigStatic+wBump)*.92,12.);

 // The right side of the wig is a lid. It is modelled shut, and turned around HINGE on screen
 vec3 wp=p;

 float lidOuter=el(wp,vec3(0.45,1.12,0.18),vec3(0.68,0.46,0.67)) - .018*sin(wp.x*20.-wp.y*7.) - .008*sin(wp.x*45.);
 lidOuter=smin(lidOuter,wigRoll(wp,vec3(0.96,1.04,0.18),vec3(0.28,0.18,0.40),-0.10,0.08),.06);
 float lidHollow=el(wp,vec3(0.46,0.80,0.24),vec3(0.60,0.42,0.62));
 float lid=smax(lidOuter,-lidHollow,.04);
 lid=smax(lid,-(wp.y-0.79 + .03*sin(wp.x*12.)),.035);

 if(uPart==4) return vec2((lid+wBump)*.86,12.);
 if(uPart==9) return U(o,vec2((min(wigStatic,lid)+wBump)*.86,12.));

 // ==========================================
 // 9. HIDDEN CONTENTS INSIDE THE WIDE-AJAR WIG CAVITY!
 // ==========================================
 // C. ANTIQUE STERLING SILVER & RUBY BAROQUE PEINETA (HAIR COMB) WITH 8 CRISP TEETH!
 vec3 cp=p-vec3(0.46,1.07,0.55);
 cp.xy=R(-0.34)*cp.xy;
 cp.yz=R(0.10)*cp.yz;
 float spine=cap(cp,vec3(-0.24,0.055,0.0),vec3(0.24,0.055,0.0),0.025,0.025);
 float crest=el(cp,vec3(0.0,0.095,0.0),vec3(0.23,0.068,0.019));
 crest=smax(crest,-sp(cp,vec3(-0.125,0.105,0.0),0.028),.008);
 crest=smax(crest,-sp(cp,vec3( 0.125,0.105,0.0),0.028),.008);
 crest=smin(crest,el(cp,vec3(0.0,0.155,0.0),vec3(0.072,0.042,0.021)),.015);
 crest=smin(crest,sp(cp,vec3(-0.19,0.092,0.0),0.024),.010);
 crest=smin(crest,sp(cp,vec3( 0.19,0.092,0.0),0.024),.010);
 float comb=smin(spine,smax(crest,-(cp.y-0.050),.010),.012);
 comb=smin(comb,tor(cp-vec3(0.0,0.122,0.020),vec2(0.044,0.010)),.006);
 // 8 crisp parallel tapered silver comb teeth (puas)
 for(int i=0;i<8;i++){
  float fx = -0.21 + float(i) * 0.060;
  float len = -0.175 + 0.025 * abs(fx / 0.21);
  comb=min(comb,cap(cp,vec3(fx,0.052,0.0),vec3(fx,len,0.0),0.0105,0.0055));
 }
 float ruby=el(cp,vec3(0.0,0.122,0.024),vec3(0.038,0.034,0.022));
 if(uPart==8) return U(vec2(comb,16.),vec2(ruby,14.));

 // ==========================================
 // 10. CRISP, LONGER, UNMISTAKABLY VAMPIRE CURVED FANGS!
 // ==========================================
 float fL=fang(p, vec3(-0.18,-0.60,0.92), vec3(-0.17,-0.80,0.99), vec3(-0.13,-1.00,0.95), 0.052, 0.005);
 float fR=fang(p, vec3( 0.17,-0.62,0.91), vec3( 0.19,-0.80,0.97), vec3( 0.22,-0.96,0.93), 0.049, 0.006);
 float fS1=el(p,vec3(-0.05,-0.67,0.90),vec3(0.035,0.046,0.026));
 float fS2=el(p,vec3( 0.04,-0.68,0.89),vec3(0.032,0.042,0.025));
 if(uPart==5) return vec2(min(min(fL,fR),min(fS1,fS2)),3.);

 // ==========================================
 // 11. LUSH BUSHY HAIRY EYEBROWS, MUSTACHE & COMPACT MOLE BRISTLES (NO ZEBRA CAST SHADOWS!)
 // ==========================================
 float hh=1e3;

 // --- LOPSIDED ARISTOCRATIC MUSTACHE ---
 // Left side: proud curled waxed hook
 hh=min(hh,strand(p, vec3(-0.02,-0.54,0.98), vec3(-0.22,-0.61,0.98), vec3(-0.42,-0.46,0.88), 0.030, 0.024, 0.014));
 hh=min(hh,strand(p, vec3(-0.04,-0.51,0.99), vec3(-0.25,-0.57,0.99), vec3(-0.41,-0.42,0.89), 0.024, 0.020, 0.012));
 hh=min(hh,strand(p, vec3(-0.05,-0.57,0.97), vec3(-0.24,-0.64,0.96), vec3(-0.39,-0.51,0.88), 0.022, 0.018, 0.010));
 hh=min(hh,strand(p, vec3(-0.41,-0.45,0.88), vec3(-0.46,-0.34,0.87), vec3(-0.34,-0.36,0.88), 0.015, 0.012, 0.006));
 // Right side: wilted greasy drooping clumps clearly framing the right fang (compact z so zero long shadow bars!)
 hh=min(hh,strand(p, vec3( 0.03,-0.54,0.97), vec3( 0.29,-0.59,0.93), vec3( 0.43,-0.81,0.79), 0.028, 0.023, 0.010));
 hh=min(hh,strand(p, vec3( 0.06,-0.52,0.98), vec3( 0.33,-0.61,0.91), vec3( 0.48,-0.77,0.76), 0.022, 0.018, 0.008));
 hh=min(hh,strand(p, vec3( 0.04,-0.57,0.95), vec3( 0.27,-0.64,0.91), vec3( 0.38,-0.83,0.80), 0.021, 0.016, 0.008));

 // --- LUSH BUSHY HAIRY EYEBROWS (15-16 organically tangled curved hair strands spanning FULL brow widths!) ---
 if(p.y>0.18 && p.y<0.80 && p.z>0.46){
  // Left arched pompous bushy eyebrow (15 rich overlapping curved hair strands!)
  for(int i=0;i<15;i++){
   float t=float(i)/14.;
   float h=h11(float(i)*11.3+1.);
   float h2=h11(float(i)*7.1+5.);
   vec3 root=vec3(-0.12 - t*0.44, 0.51 + 0.11*sin(t*3.14) + (h-.5)*0.052, 0.81 - 0.13*t);
   vec3 dir=vec3(-0.12 - 0.05*t, 0.050 - 0.10*t + (h2-.5)*0.11, 0.03 - 0.06*t);
   vec3 mid=root + dir*0.55 + vec3(0., 0.025 + (h-.3)*0.04, 0.032);
   vec3 tip=root + dir*1.25 + vec3(-0.03*h2, (h-.35)*0.08, -0.02);
   float rad=0.013 + 0.008*sin(t*3.14)*(0.7+0.5*h);
   hh=min(hh,strand(p,root,mid,tip,rad,rad*0.85,0.004));
  }
  // Right heavy drooping shaggy caterpillar eyebrow (16 varied-angle unruly strands across the FULL brow roll!)
  for(int i=0;i<16;i++){
   float t=float(i)/15.;
   float h=h11(float(i)*9.7+3.);
   float h2=h11(float(i)*13.1+8.);
   float rx = 0.10 + t*0.56;
   float ry = 0.50 - 0.17*t + 0.045*sin(t*3.14) + (h-.5)*0.056;
   float rz = 0.87 + 0.075*sin(t*3.14) - 0.14*t;
   vec3 root=vec3(rx, ry, rz);
   // Varied angles (some arch upward, some droop shaggy downward!) — breaks uniform parallel rows!
   vec3 dir=vec3(0.11 + 0.05*t, -0.025 - 0.08*t + (h2-.5)*0.14, 0.025 - 0.06*t);
   vec3 mid=root + dir*0.55 + vec3(0., (h2-.45)*0.05, 0.036);
   vec3 tip=root + dir*1.25 + vec3(0.03*(h-.5), -0.03 - 0.07*h, -0.015);
   float rad=0.014 + 0.009*sin(t*3.14)*(0.7+0.5*h);
   hh=min(hh,strand(p,root,mid,tip,rad,rad*0.85,0.004));
  }
 }

 if(uPart==6) return vec2(hh,7.);

 // ==========================================
 // 12. FILTHY RUFFLED LACE CRAVAT (CHORRERA) — LUSH ROUNDED PLEATS, SEAMLESS COLLAR WRAP!
 // ==========================================
 float crav=1e3;
 {
  // Back cloth fan layer (wider, smooth rounded cloth folds!)
  for(int i=-2;i<=2;i++){
   float fi=float(i);
   vec3 a=vec3(fi*0.090, -1.43, 0.56 - abs(fi)*0.016);
   vec3 b=vec3(fi*0.190, -2.02 + abs(fi)*0.030, 0.53 + 0.026*sin(fi*2.2));
   float fold=cap(p, a, b, 0.066, 0.092);
   crav=smin(crav, fold, 0.050);
  }
  // Front upper cascading ruffle tier right below the brooch (crisp deep pleated folds!)
  for(int i=-1;i<=1;i++){
   float fi=float(i);
   vec3 a=vec3(fi*0.078, -1.43, 0.63);
   vec3 b=vec3(fi*0.155, -1.80 + abs(fi)*0.02, 0.63 - abs(fi)*0.02);
   float fold=cap(p, a, b, 0.060, 0.080);
   crav=smin(crav, fold, 0.042);
  }
 }
 // Full wrapped ruffled lace collar band around throat (seamless behind brooch, zero awkward gap!)
 crav=smin(crav,el(p,vec3(0.0,-1.40,0.08),vec3(0.54,0.145,0.52))-.012*sin(atan(p.x,p.z)*14.),.06);
 if(uPart==2) o=U(o,vec2(crav*.92,15.));

 // Tarnished antique bronze oval cravat-brooch at throat
 float pin=el(p,vec3(0.0,-1.42,0.680),vec3(0.085,0.105,0.042));
 if(uPart==2) o=U(o,vec2(pin,13.));
 float pinGem=el(p,vec3(0.0,-1.42,0.712),vec3(0.052,0.070,0.028));
 if(uPart==2) o=U(o,vec2(pinGem,14.));

 // Low hunched dark velvet aristocratic coat shoulders (smooth low silhouette, NO high collar!)
 float coat=el(p,vec3(0.0,-2.42,-0.16),vec3(1.98,0.74,1.04)) + .012*sin(p.x*10.)*sin(p.z*6.);
 for(int s=-1;s<2;s+=2){
  float f=float(s);
  vec3 lp=p-vec3(f*0.64,-1.96,0.24);
  lp.xy=R(f*0.50)*lp.xy;
  lp.xz=R(f*-0.22)*lp.xz;
  float lapel=el(lp,vec3(0),vec3(0.24,0.36,0.058));
  coat=smin(coat,lapel,.09);
 }
 if(uPart==1) o=U(o,vec2(coat,11.));

 return o;
}

void surf(vec3 p, vec3 n, float ao, float m, inout vec3 a, inout float r, inout float w, inout vec3 bl, inout vec3 g){
 bl=vec3(.34,.07,.22);

 if(m==1.){
  float n1=fbm(p*2.5), n2=fbm(p*6.2+4.);
  a=mix(vec3(.22,.25,.22),vec3(.21,.19,.27),n1);
  float grease=smoothstep(.42,.75,n2)*.50 + smoothstep(.40,.12,length(p-vec3(0.03,-0.22,1.02)))*.45;
  a=mix(a,vec3(.29,.27,.12),clamp(grease,0.,.62));
  float powd=smoothstep(.54,.18,length(p-vec3(-0.48,-0.34,0.62)))*smoothstep(.38,.68,fbm(p*9.+1.));
  a=mix(a,vec3(.36,.35,.30),powd*.48);
  float bagR=smoothstep(.42,.12,length(p-vec3(0.36,-0.14,0.74)));
  float bagL=smoothstep(.34,.12,length(p-vec3(-0.35,0.16,0.74)));
  a=mix(a,vec3(.16,.06,.16),clamp(bagR*.70+bagL*.50,0.,.72));
  // Subtle bruised-plum coloring on the gnawed vampire ear tips & hollows
  float earTint=smoothstep(0.92,1.34,abs(p.x))*smoothstep(-0.20,0.48,p.y);
  a=mix(a,vec3(.18,.11,.19),earTint*.45);
  // Smooth bruised-plum transition into the exposed scalp cavity
  float rimGlow=smoothstep(.48,.18,length(p-vec3(0.46,0.94,0.46)));
  a=mix(a,vec3(.18,.05,.09),rimGlow*.68);
  // Dark bruised purplish-plum lips (high contrast behind gleaming ivory vampire fangs!)
  float lipMask=smoothstep(.26,.08,length(p-vec3(-0.02,-0.69,0.88)));
  a=mix(a,vec3(.17,.045,.10),lipMask*.75);
  a=mix(a,vec3(.14,.05,.12),smoothstep(.65,.28,ao)*.62);
  a=mix(a,vec3(.05,.045,.025),smoothstep(.38,.10,ao)*.55);


  r=mix(.44,.15,clamp(grease+rimGlow*.55,0.,1.));
  w=mix(.30,.88,clamp(grease+rimGlow*.55,0.,1.));
  if(powd>.35){r=.75; w=.08;}
  a*=1.4;
 }

 if(m==6.){a=vec3(.07,.01,.025); r=.20; w=.85;}

 // Raw glistening dark bruised-plum sweaty scalp inside open wig cavity
 if(m==8.){
  a=mix(vec3(.18,.05,.09),vec3(.24,.15,.06),smoothstep(.35,.72,fbm(p*8.)));
  a=mix(a,vec3(.06,.02,.035),smoothstep(.58,.15,ao)*.75);
  r=.10; w=1.0;
 }

 // Crisp ivory-bone vampire fangs with tartar crust concentrated at the upper gumline
 if(m==3.){
  float tart=smoothstep(.45,.78,fbm(p*16.));
  float rootMask=smoothstep(-.82,-.63,p.y);
  a=mix(vec3(.56,.51,.36),vec3(.34,.27,.11),tart*0.45);
  a=mix(a,vec3(.24,.17,.05),rootMask*0.72);
  r=.14; w=.82;
 }

 if(m==4.){
  a=mix(vec3(.48,.40,.11),vec3(.34,.28,.07),fbm(p*14.));
  r=.05; w=1.0;
 }

 if(m==9.){
  a=mix(vec3(.44,.37,.13),vec3(.18,.16,.05),smoothstep(.35,.70,fbm(p*16.)));
  a=mix(a,vec3(.10,.08,.03),smoothstep(.52,.15,ao)*.62);
  r=.16; w=.88;
 }

 // Fibrous coarse salt-and-pepper aristocratic hair (eyebrows, mustache, bristles)
 if(m==7.){
  float hf=fbm(p*24.);
  a=mix(vec3(.020,.018,.022),vec3(.085,.080,.082),smoothstep(.38,.78,hf));
  float streak=smoothstep(.58,.88,vn(vec3(p.x*32.,p.y*95.,p.z*32.)));
  a=mix(a,vec3(.21,.20,.19),streak*.34);
  a*=mix(.42,1.05,smoothstep(.15,.72,ao));
  if(length(p-vec3(-0.37,-0.36,0.88))<.040) a=mix(a,vec3(.34,.27,.08),.55);
  r=.28; w=.42;
 }

 if(m==12.){
  float n1=fbm(p*3.5), n2=fbm(p*11.+3.);
  a=mix(vec3(.37,.34,.26),vec3(.26,.25,.19),n1);
  a=mix(a,vec3(.14,.16,.11),smoothstep(.50,.76,n2)*.58);
  a=mix(a,vec3(.09,.08,.055),smoothstep(.64,.16,ao)*.84);
  float rimStain=smoothstep(.52,.14,length(p-vec3(0.50,1.24,0.46)));
  a=mix(a,vec3(.34,.27,.08),clamp(rimStain*.72,0.,.75));
  r=mix(.84,.22,clamp(rimStain,0.,1.));
  w=mix(.05,.78,clamp(rimStain,0.,1.));
 }

 // Tarnished antique brass (monocle, chain, cravat brooch)
 if(m==13.){
  float ox=smoothstep(.46,.74,fbm(p*14.+2.));
  a=mix(vec3(.26,.18,.05),vec3(.09,.20,.15),ox*.58);
  a=mix(a,vec3(.07,.045,.012),smoothstep(.55,.16,ao)*.65);
  r=.13; w=.95;
 }

 // Authentic tarnished antique STERLING SILVER for the hidden peineta comb (metallic gleam, NOT white plastic!)
 if(m==16.){
  float tarn=smoothstep(.42,.74,fbm(p*18.+5.));
  a=mix(vec3(.19,.21,.25),vec3(.06,.07,.09),tarn*.65);
  a=mix(a,vec3(.03,.035,.045),smoothstep(.58,.15,ao)*.82);
  r=.05; w=1.0;
 }

 if(m==14.){
  a=vec3(.22,.01,.025);
  g=vec3(.03,.002,.005);
  r=.04; w=1.0;
 }

 // Filthy stained antique lace cravat
 if(m==15.){
  float stain=smoothstep(.40,.74,fbm(p*4.8+7.));
  a=mix(vec3(.34,.32,.25),vec3(.16,.12,.06),stain*.78);
  float weave=.5+.5*sin(p.x*110.)*sin(p.y*110.);
  a*=mix(.90,1.06,weave);
  a=mix(a,vec3(.07,.06,.03),smoothstep(.60,.16,ao)*.84);
  r=.88; w=.04;
 }

 if(m==11.){
  a=mix(vec3(.05,.032,.062),vec3(.095,.09,.055),smoothstep(.55,.80,fbm(p*5.))*.40);
  a=mix(a,vec3(.018,.010,.022),smoothstep(.58,.15,ao)*.72);
  r=.90; w=.04;
 }
}
