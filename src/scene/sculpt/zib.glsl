// Zib as sculpted by Gemini 4 Neon, split into parts so that each can become a mesh of its own.
// What hides in the pouch is not here: it moves, so it is built apart.
uniform int uPart; // 0 skin, 1 shirt, 2 teeth and what sticks to nose, mouth and ears
const vec3 P = vec3(.59, -.46, .74);

float bez(vec3 p, vec3 a, vec3 b, vec3 c, float ra, float rm, float rb) {
 float d = 1e3;
 vec3 q = a;
 for (int i = 1; i <= 6; i++) {
  float t0 = float(i - 1) / 6., t1 = float(i) / 6.;
  vec3 n = mix(mix(a, b, t1), mix(b, c, t1), t1);
  float r0 = t0 < .5 ? mix(ra, rm, t0 * 2.) : mix(rm, rb, (t0 - .5) * 2.);
  float r1 = t1 < .5 ? mix(ra, rm, t1 * 2.) : mix(rm, rb, (t1 - .5) * 2.);
  d = min(d, cap(p, q, n, r0, r1));
  q = n;
 }
 return d;
}

vec2 map(vec3 p) {
 vec2 o = vec2(1e3, 0.);
 float bump = (fbm(p * 2.3) - .5) * .058;

 // === 1. SCULPTURAL ASYMMETRIC CRANIUM & HEAVY SAGGING FOREHEAD FOLDS ===
 float sk = el(p, vec3(-.04, .42, -.04), vec3(.78, .80, .76));
 sk = smin(sk, el(p, vec3(-.08, -.32, .14), vec3(.70, .68, .72)), .22);
 sk = smin(sk, el(p, vec3(-.12, -.88, .16), vec3(.58, .44, .60)), .18);

 // Sweeping, heavy, lopsided fleshy cranial dome leaning strongly over viewer's left
 vec3 cd = p - vec3(-.18, 1.10, .06);
 cd.xy = R(.26) * cd.xy;
 sk = smin(sk, el(cd, vec3(0., .06, .02), vec3(.78, .50, .66)), .22);
 // Heavy bulbous flopping crest-lobe draping down past the upper-left temple (unmistakable silhouette!)
 sk = smin(sk, el(p, vec3(-.58, 1.24, .22), vec3(.48, .34, .50)), .18);
 // Hanging fleshy side-crest sag curving down toward left ear
 sk = smin(sk, el(p, vec3(-.76, 1.02, .26), vec3(.26, .24, .32)), .14);
 // Asymmetric cranial ridge & secondary drooping lobe on upper-right
 sk = smin(sk, el(p, vec3(.24, 1.00, .28), vec3(.48, .32, .48)), .18);
 sk = smin(sk, el(p, vec3(-.06, 1.46, .20), vec3(.44, .22, .44)), .16);
 // Mid-forehead diagonal fleshy fold draping across brow
 vec3 mf = p;
 mf.y += .18 * p.x + .04 * sin(p.x * 4.2);
 sk = smin(sk, el(mf, vec3(-.10, 1.16, .48), vec3(.66, .16, .34)), .12);

 // Carve THREE organic deep skin-wrinkle valleys INTO the heavy forehead/crest mass
 vec3 cr0 = p;
 cr0.y += .22 * p.x + .05 * cos(p.x * 3.4);
 float crease0 = cap(cr0, vec3(-.48, 1.26, .62), vec3(.32, 1.22, .60), .046, .040);
 sk = smax(sk, -crease0, .055);

 vec3 cr1 = p;
 cr1.y += .20 * p.x + .05 * sin(p.x * 3.8);
 float crease1 = cap(cr1, vec3(-.58, 1.06, .66), vec3(.54, .98, .62), .055, .048);
 sk = smax(sk, -crease1, .055);

 vec3 cr2 = p;
 cr2.y += .12 * p.x - .04 * cos(p.x * 4.2);
 float crease2 = cap(cr2, vec3(-.54, .82, .72), vec3(.54, .74, .68), .046, .042);
 sk = smax(sk, -crease2, .050);

 // Integrated overhanging brow ridges (smug arch on left, drooping hood on right)
 vec3 brw = p;
 brw.y -= .11 * exp(-pow((p.x + .36) * 2.8, 2.)) - .07 * exp(-pow((p.x - .34) * 2.6, 2.));
 sk = smin(sk, el(brw, vec3(-.02, .67, .64), vec3(.64, .115, .24)), .11);
 sk = smin(sk, el(p, vec3(-.42, .74, .62), vec3(.28, .10, .20)), .10);
 sk = smin(sk, el(p, vec3(.38, .55, .60), vec3(.30, .11, .22)), .10);

 // === 2. ASYMMETRIC CHEEKS & MASSIVE SAGGING RIGHT CHEEK-POUCH ===
 sk = smin(sk, el(p, vec3(-.58, -.16, .28), vec3(.44, .50, .52)), .18);
 sk = smin(sk, el(p, vec3(-.52, -.54, .34), vec3(.36, .38, .48)), .16);
 sk = smin(sk, el(p, vec3(.64, -.36, .26), vec3(.58, .66, .60)), .18);
 sk = smin(sk, el(p, vec3(.74, -.90, .34), vec3(.46, .44, .52)), .14);

 // === 3. ASYMMETRIC FLESHY TRUMPET EAR-FUNNELS ===
 vec3 le = p - vec3(-.88, .42, -.06);
 le.xy = R(-.18) * le.xy;
 float earL = el(le, vec3(-.14, .02, .02), vec3(.34, .25, .23));
 earL = smin(earL, el(le, vec3(-.31, .06, .08), vec3(.17, .31, .23)), .10);
 earL = smin(earL, el(le, vec3(-.28, .27, .04), vec3(.15, .15, .15)), .09);
 float earLhole = el(le, vec3(-.26, .05, .21), vec3(.14, .17, .22));
 earL = smax(earL, -earLhole, .045);
 sk = smin(sk, earL, .13);

 vec3 re = p - vec3(.86, .20, -.08);
 re.xy = R(.34) * re.xy;
 float earR = el(re, vec3(.16, -.04, .02), vec3(.32, .27, .23));
 earR = smin(earR, el(re, vec3(.29, -.30, .08), vec3(.23, .36, .20)), .09);
 earR = smin(earR, el(re, vec3(.34, -.54, .10), vec3(.14, .18, .15)), .08);
 float earRfold = el(re, vec3(.22, -.12, .20), vec3(.12, .14, .16));
 earR = smax(earR, -earRfold, .04);
 sk = smin(sk, earR, .13);

 // === 4. PLUMP, ASYMMETRIC TURKEY-WATTLE CHIN & NECK FOLDS ===
 sk = smin(sk, el(p, vec3(-.02, -1.32, -.08), vec3(.66, .58, .58)), .18);
 for (int i = 0; i < 2; i++) {
  float k = float(i);
  vec3 wp = p;
  wp.y -= .09 * p.x * p.x + .06 * p.x + .025 * sin(p.x * 4.5 + k * 2.);
  sk = smin(sk, el(wp, vec3(-.10 - .04 * k, -1.04 - .27 * k, .41 - .04 * k), vec3(.58 + .07 * k, .22, .46)), .12);
 }
 sk = smin(sk, el(p, vec3(-.28, -1.52, .34), vec3(.28, .30, .28)), .12);
 sk = smin(sk, el(p, vec3(.32, -1.26, .34), vec3(.36, .22, .34)), .14);

 // === 5. EYES & PUFFY UNDER-EYE BAGS ===
 vec3 eL = vec3(-.36, .43, .67);
 vec3 eR = vec3(.34, .31, .63);
 sk = lids(sk, p, eL, .21, .34, .50, -.09);
 sk = lids(sk, p, eR, .175, .28, .42, .14);
 sk = smin(sk, el(p, eL + vec3(-.01, .125, .10), vec3(.23, .068, .12)), .05);
 sk = smin(sk, el(p, eR + vec3(.01, .10, .09), vec3(.20, .060, .11)), .045);
 vec3 bl1 = p - eL; bl1.y -= .42 * bl1.x * bl1.x;
 sk = smin(sk, el(bl1, vec3(-.02, -.22, .08), vec3(.25, .078, .14)), .052);
 sk = smin(sk, el(bl1, vec3(-.03, -.33, .04), vec3(.27, .068, .13)), .060);
 vec3 br1 = p - eR; br1.y -= .38 * br1.x * br1.x - .10 * br1.x;
 sk = smin(sk, el(br1, vec3(.02, -.19, .08), vec3(.23, .074, .14)), .048);
 sk = smin(sk, el(br1, vec3(.06, -.30, .05), vec3(.26, .075, .14)), .060);

 // === 6. ARROGANT UPTURNED 3-SLIT ALIEN SNOUT ===
 sk = smin(sk, el(p, vec3(-.02, .26, .76), vec3(.14, .22, .16)), .09);
 sk = smin(sk, el(p, vec3(-.08, -.20, .74), vec3(.22, .22, .22)), .12);
 vec3 np = p - vec3(-.04, .03, .89);
 np.xy = R(-.12) * np.xy;
 sk = smin(sk, el(np, vec3(0., .03, .02), vec3(.23, .17, .24)), .09);
 sk = smin(sk, el(np, vec3(0., .08, .13), vec3(.18, .11, .15)), .06);
 sk = smin(sk, sp(np, vec3(-.19, -.03, .05), .115), .055);
 sk = smin(sk, sp(np, vec3(.18, -.05, .04), .105), .055);
 float nos = el(np, vec3(-.11, .01, .21), vec3(.038, .068, .13));
 nos = min(nos, el(np, vec3(.00, .08, .23), vec3(.030, .052, .12)));
 nos = min(nos, el(np, vec3(.11, -.02, .20), vec3(.042, .066, .13)));
 sk = smax(sk, -nos, .025);

 // === 7. SMUG LOPSIDED SMIRK MOUTH ===
 vec3 mp = p - vec3(-.22, -.52, .79);
 mp.y += .22 * mp.x - .34 * mp.x * mp.x;
 sk = smin(sk, el(mp, vec3(-.02, .078, .09), vec3(.38, .070, .18)), .065);
 sk = smin(sk, el(mp, vec3(.01, -.095, .07), vec3(.35, .080, .18)), .065);
 sk = smin(sk, el(p, vec3(-.62, -.36, .68), vec3(.12, .18, .13)), .07);
 sk = smin(sk, el(p, vec3(.14, -.48, .72), vec3(.12, .28, .15)), .12);
 float mo = el(mp, vec3(0., -.008, .15), vec3(.31, .060, .30));
 bool inM = -mo > sk - .014;
 sk = smax(sk, -mo, .024);

 // === 8. HERO FEATURE: WIDE AJAR CHEEK-POUCH FLAP ("LA SOLAPA") ===
 vec3 pp = p - P;
 pp.xy = R(.42) * pp.xy;
 pp.xz = R(-.30) * pp.xz;

 float surround = el(pp, vec3(.02, -.02, .02), vec3(.52, .42, .34));
 sk = smin(sk, surround, .11);

 float cav = el(pp, vec3(0., .04, .11), vec3(.38, .25, .36));
 cav = smin(cav, el(pp, vec3(.02, -.05, .18), vec3(.34, .19, .28)), .05);
 bool inP = -cav > sk - .010;
 sk = smax(sk, -cav, .045);

 float upperFold = bez(pp, vec3(-.40, .02, .05), vec3(-.01, .33, .16), vec3(.40, .04, .03), .070, .078, .074);
 sk = smin(sk, upperFold, .075);

 float flapLip = bez(pp, vec3(-.38, -.03, .02), vec3(.02, -.29, .30), vec3(.40, -.01, .00), .060, .105, .066);
 float pouchBelly = el(pp, vec3(.04, -.39, .16), vec3(.40, .24, .24));
 float flap = smin(flapLip, pouchBelly, .09);
 sk = smin(sk, flap, .085);

 float pocketWell = el(pp, vec3(.01, -.11, .16), vec3(.32, .12, .18));
 bool inP2 = -pocketWell > sk - .008;
 sk = smax(sk, -pocketWell, .028);
 inP = (inP || inP2) && (length(pp.xy / vec2(.37, .27)) < .94) && (pp.z < .24);

 sk -= bump * .36;

 float mat = 1.;
 if (inM) mat = 6.;
 if (inP) mat = 8.;
 if (nos < .014 && p.z > .86) mat = 6.;
 if (earLhole < .015 && p.x < -.92) mat = 6.;
 if (earRfold < .012 && p.x > .92) mat = 6.;
 o = vec2(sk, mat);

 if (uPart == 0) return o;
 o = vec2(1e3, 0.);
 // === 11. CROOKED SMIRK TEETH ===
 float teeth = 1e3;
 teeth = min(teeth, el(mp, vec3(-.18, .022, .160), vec3(.032, .054, .030)));
 teeth = min(teeth, el(mp, vec3(-.02, -.040, .160), vec3(.030, .046, .028)));
 teeth = min(teeth, el(mp, vec3(.13, .018, .150), vec3(.034, .058, .030)));
 if (uPart == 2) o = U(o, vec2(teeth, 3.));

 // === 12. INSIDE THE AJAR CHEEK-POUCH: MISPLACED PAPILLAE, STARDUST CRYSTALS, SEBUM & SLIME ===
 float earWax = el(le, vec3(-.23, .01, .14), vec3(.078, .058, .068)) - .018 * fbm(p * 16.);
 earWax = smin(earWax, el(le, vec3(-.26, -.04, .18), vec3(.042, .036, .045)), .025);
 earWax = min(earWax, el(re, vec3(.20, -.15, .16), vec3(.042, .034, .040)) - .008 * fbm(p * 18.));
 if (uPart == 2) o = U(o, vec2(earWax * .82, 12.));

  float slime = 1e3;
 // Organic swaying drool thread from lower smirk corner
 slime = min(slime, smin(bez(p, vec3(.05, -.62, .88), vec3(.07, -.74, .91), vec3(.05, -.85, .92), .013, .0095, .009), sp(p, vec3(.05, -.87, .92), .019), .020));
 // Nostril snot drop
 slime = min(slime, smin(cap(np, vec3(.11, -.03, .19), vec3(.12, -.15, .21), .011, .0055), sp(np, vec3(.12, -.17, .21), .018), .018));
 if (uPart == 2) o = U(o, vec2(slime, 4.));

 // === 14. TOURIST SHIRT COLLAR & SHOULDERS ===
 float sh = el(p, vec3(0., -2.32, -.10), vec3(1.85, .74, 1.05));
 vec3 clL = p - vec3(-.58, -1.66, .34); clL.xy = R(.46) * clL.xy;
 vec3 clR = p - vec3(.62, -1.68, .30); clR.xy = R(-.50) * clR.xy;
 float colL = el(clL, vec3(0.), vec3(.34, .14, .26));
 float colR = el(clR, vec3(0.), vec3(.36, .14, .26));
 float shirt = smin(sh, min(colL, colR), .07);
 shirt = smax(shirt, -el(p, vec3(0., -1.70, .56), vec3(.38, .36, .40)), .04);
 shirt += .012 * sin(p.x * 11.) * sin(p.z * 5.) - .007 * vn(p * 26.);
 if (uPart == 1) o = U(o, vec2(shirt, 11.));

 return o;
}

void surf(vec3 p, vec3 n, float ao, float m, inout vec3 a, inout float r, inout float w, inout vec3 bl, inout vec3 g) {
 bl = vec3(.58, .10, .09); // deep crimson-warm alien subsurface under olive-lime skin

 if (m == 1.) {
  // Rich, mottled alien olive-lime skin with deep moss shadows & yellowish-green highlights
  // (low blue channel so it never blurs into the cool teal-slate background tiles)
  float f1 = fbm(p * 2.1);
  float f2 = fbm(p * 4.8 + 2.7);
  a = mix(vec3(.095, .20, .042), vec3(.21, .29, .052), f1);
  // Deep dark moss-olive mottling for organic clay depth
  a = mix(a, vec3(.062, .135, .030), smoothstep(.45, .76, f2) * .68);
  // Sickly yellow-green / chartreuse patches on raised front ridges & domes
  a = mix(a, vec3(.29, .30, .052), smoothstep(.46, .92, p.z) * smoothstep(.46, .78, vn(p * 3.0 + 1.)) * .44);

  // Tired bruised dark olive-plum rings around eye sockets + organically mottled bruised eyelid rims
  float mFlush = .72 + .48 * fbm(p * 6.5);
  float dEye = min(length(p.xy - vec2(-.36, .43)), length(p.xy - vec2(.34, .31)));
  a = mix(a, vec3(.10, .085, .060), smoothstep(.42, .22, dEye) * .56 * mFlush);
  a = mix(a, vec3(.28, .065, .085), smoothstep(.25, .17, dEye) * .38 * mFlush);

  // Subtle fleshy bruised-crimson warmth on thin ear rims & irritated snout tip (organically mottled)
  float earMask = smoothstep(.82, 1.08, abs(p.x)) * smoothstep(-.45, .15, p.y);
  a = mix(a, vec3(.28, .07, .09), earMask * .34 * mFlush);
  float snoutMask = smoothstep(.30, .13, length(p - vec3(-.04, .03, .92)));
  a = mix(a, vec3(.26, .07, .085), snoutMask * .32 * mFlush);

  // A greasy, darker olive along the rolled lip of the cheek-pouch: never red, or it would look like a wound
  vec3 pp = p - P;
  pp.xy = R(.42) * pp.xy;
  pp.xz = R(-.30) * pp.xz;
  float rimD = length(pp.xy / vec2(.41, .29));
  float pouchRim = smoothstep(1.18, .82, rimD) * smoothstep(.02, .16, pp.z);
  float nearPouch = smoothstep(1.5, 1., rimD);
  a = mix(a, vec3(.17, .20, .05), clamp(pouchRim * .45 * mFlush, 0., .6));

  // Deep creases: dark swamp-olive + subtle raw bruised burgundy + dark oily crevice grime
  a = mix(a, vec3(.07, .12, .025), smoothstep(.68, .30, ao) * .60);
  a = mix(a, vec3(.22, .045, .07), smoothstep(.50, .20, ao) * .42 * (1. - nearPouch));
  a = mix(a, vec3(.048, .048, .018), smoothstep(.34, .10, ao) * .6);

  // Patchy subcutaneous bruised indigo-plum veins (appear naturally in thin-skin zones!)
  float v = abs(vn(p * 4.6 + fbm(p * 2.4) * 1.3) - .5);
  float vMask = smoothstep(.32, .70, fbm(p * 2.5 + 5.2));
  a = mix(a, vec3(.065, .038, .105), smoothstep(.024, .005, v) * .52 * vMask);

  r = .46;
  w = .34;
 }

 if (m == 6.) {
  a = vec3(.22, .022, .05);
  r = .14;
  w = .92;
 }

 if (m == 8.) {
  // Moist khaki-olive lining inside the peeled-open cheek-pouch, paler than the skin and stained by the sebum
  a = mix(vec3(.25, .26, .09), vec3(.34, .29, .11), smoothstep(.42, .72, fbm(p * 7.5)));
  a = mix(a, vec3(.12, .14, .04), smoothstep(.6, .25, ao) * .6);
  r = .12;
  w = 1.0;
 }

 if (m == 3.) {
  // Stained crooked teeth & misplaced cheek-papillae
  a = mix(vec3(.48, .39, .16), vec3(.20, .13, .04), smoothstep(.35, .72, fbm(p * 12.)));
  r = .22;
  w = .68;
 }

 if (m == 4.) {
  // Glossy wet semi-translucent amber-teal mucus filaments & drool (not chalky white!)
  a = mix(vec3(.24, .34, .16), vec3(.14, .34, .36), smoothstep(.3, .7, fbm(p * 10.)));
  r = .035;
  w = 1.0;
  g = vec3(.015, .045, .05);
 }

 if (m == 12.) {
  // Lumpy cheesy ochre-yellow sebum globs
  a = mix(vec3(.50, .38, .10), vec3(.22, .14, .035), smoothstep(.35, .70, fbm(p * 14.)));
  r = .18;
  w = .88;
 }

 if (m == 7.) {
  a = vec3(.03, .02, .028);
  r = .38;
  w = .20;
 }

 if (m == 11.) {
  // Faded slate-teal & muted rust alien tourist shirt
  vec3 base = vec3(.13, .21, .24);
  float pat = smoothstep(.58, .68, vn(p * 8.0 + vec3(0., .35 * sin(p.x * 6.), 0.)));
  a = mix(base, vec3(.34, .17, .11), pat * .58);
  a *= (1. - .35 * smoothstep(.5, .75, fbm(p * 4.5)));
  r = .90;
  w = .03;
 }
}
