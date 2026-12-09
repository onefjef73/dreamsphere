// All GLSL for Dreamsphere.

// ---------------------------------------------------------------------------
// The world: raymarched fractal families + psychedelic skies.
// Rays start at each eye (cameraPosition), so depth is correct in stereo.
// ---------------------------------------------------------------------------
export const worldVert = /* glsl */`
  varying vec3 vWorld;
  void main(){
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;

export const UNI = /* glsl */`
  uniform float uTime, uIntensity, uHue, uKickAge, uPulse, uBubble, uFlash, uMelt, uCorridor, uPathOn, uWaveAge, uSkyMix, uInvert, uBend, uCollapse, uShadows, uScale, uFar, uFog, uPathAmp, uPathBob, uPathLift, uChamber;
  uniform vec3 uWaveOrigin, uKAxis;
  uniform vec2 uSwell;
  uniform vec4 uDna;
  uniform int uW, uSky, uSky2, uFold, uSteps, uCollapseKind;
  uniform float uPix;      // angular size of one pixel of this render (tan units); 0 = unknown (flat screen)
  uniform vec4 uSkipRect;  // VR periphery pass: pixels the sharp inset fully covers, skipped
  #define TAU 6.2831853
  uniform float uBgOnly;   // 1 = sky only (VR/background pass): the landscape is drawn as real 3D geometry
  uniform vec3 uHead;      // head position (deformation centre shared by both eyes)
  uniform float uLite;     // 1 = headset struggling: cheaper surface patterns
  uniform float uMtn;      // 0 = leave the ocean's distant mountains out (they're real geometry, drawn sharp)
  uniform vec2 uPathOff;   // where this world's flight path joins the previous one (x, y offset)
`;

// Every helper the worlds share: palettes, noise, skies, the world shapes, the ocean, materials, the final grade.
export const COMMON = /* glsl */`
  mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
  vec3 pal(float t, vec3 a, vec3 b, vec3 c, vec3 d){ return a + b*cos(TAU*(c*t + d)); }
  vec3 rainbow(float t){ return 0.5 + 0.5*cos(TAU*(t + vec3(0.0, 0.33, 0.67))); }
  vec3 dpal(float t){ return pal(t, vec3(.5), vec3(.5), vec3(1.0), vec3(0.0, 0.33, 0.67) + uDna.yzw*0.22); }
  float kick(){ return exp(-uKickAge*6.0) * uPulse; }
  float hash(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
  float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7)))*43758.5453); }
  float noise(vec3 x){
    vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
    return mix(mix(mix(hash(i),             hash(i+vec3(1,0,0)), f.x),
                   mix(hash(i+vec3(0,1,0)), hash(i+vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i+vec3(0,0,1)), hash(i+vec3(1,0,1)), f.x),
                   mix(hash(i+vec3(0,1,1)), hash(i+vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p){ float v = 0.0, a = 0.5; for(int i=0;i<4;i++){ v += a*noise(p); p = p*2.03 + vec3(1.7,9.2,3.1); a *= 0.5; } return v; }

  // Must match pathXY() in main.js
  vec2 pathXY(float z){ return vec2((sin(z*0.031)*9.0 + sin(z*0.011)*14.0)*uPathAmp, sin(z*0.023)*3.5*uPathBob + 1.6 + uPathLift) + uPathOff; }

  // ------------------------------- skies -------------------------------
  // glowing clouds of gas drifting through space, bright where they fold (smooth everywhere: no seams, no lines)
  vec3 skyNebula(vec3 d){
    float t = uTime;
    vec3 q = d*1.6;
    float w = fbm(q + vec3(0.0, t*0.010, t*0.008));
    float n = fbm(q*1.8 + w*2.2 + vec3(t*0.006));
    float fil = pow(max(1.0 - abs(n*2.0 - 1.0), 0.0), 5.0);
    vec3 a = dpal(n*0.8 + uHue), b = dpal(w*0.7 + uHue + 0.45);
    return mix(a, b, smoothstep(0.3, 0.7, w))*pow(n, 1.5)*1.15 + a*fil*0.3;
  }
  vec3 skyAurora(vec3 d){
    vec3 q = d*2.2; float t = uTime;
    float w  = fbm(q + vec3(0.0, t*0.035, 0.0));
    float w2 = fbm(q*1.4 + w*2.6 + vec3(t*0.022));
    float v  = fbm(q + w2*3.2);
    return pal(v*1.5 + t*0.01 + uHue, vec3(.5), vec3(.5), vec3(1.0,0.9,0.8), vec3(0.55,0.2,0.75)) * (0.2 + 1.2*v*v);
  }
  // long ribbons of coloured silk rippling slowly across the whole sky
  vec3 skySilk(vec3 d){
    float t = uTime;
    float w = fbm(d*2.0 + vec3(t*0.02, 0.0, -t*0.015));
    float v = sin(dot(d, vec3(0.28, 0.93, 0.19))*7.0 + w*5.0 + t*0.15);
    float v2 = sin(dot(d, vec3(-0.66, 0.44, 0.61))*5.0 + w*4.0 - t*0.11);
    float band = 0.5 + 0.25*v + 0.25*v2;
    return dpal(band*0.6 + w*0.3 + uHue)*(0.22 + 0.95*band*band);
  }
  vec3 skyVoid(vec3 d){
    float n = fbm(d*3.0 + vec3(uTime*0.02));
    vec3 c = dpal(n*1.4 + d.y*0.3 + uHue) * pow(n, 2.5) * 0.9;
    float st = pow(hash(floor(d*280.0)), 60.0) * 2.5;
    return c + vec3(st)*(1.0 - uBgOnly);   // (stars are real points of light when the sky is a background)
  }
  // hypnotic spiral around the direction of travel
  vec3 skySpiral(vec3 d){
    float a = atan(d.y, d.x);
    float ang = acos(clamp(-d.z, -1.0, 1.0)), lr = log(ang + 0.02), calm = smoothstep(0.03, 0.35, ang);
    float s1 = sin(a*5.0 + lr*8.0 - uTime*1.1)*calm;
    float s2 = sin(a*3.0 - lr*5.0 + uTime*0.7)*calm;
    return dpal(s1*0.25 + s2*0.2 + lr*0.2 + uHue) * (0.35 + 0.65*(0.5 + 0.5*s1*s2)) * 1.1;
  }
  // classic liquid plasma
  vec3 skyPlasma(vec3 d){
    vec3 q = d*3.0;
    float v = sin(q.x*2.0 + uTime*0.3) + sin(q.y*3.0 - uTime*0.2) + sin((q.x + q.z)*2.5 + uTime*0.25) + sin(length(q.xy)*4.0 - uTime*0.4);
    return rainbow(v*0.22 + uHue) * (0.55 + 0.25*sin(v*3.0));
  }
  vec3 skyN(int s, vec3 d){
    if(s == 1) return skyNebula(d);
    if(s == 2) return skyAurora(d);
    if(s == 3) return skySilk(d);
    if(s == 4) return skySpiral(d);
    if(s == 5) return skyPlasma(d);
    return skyVoid(d);
  }
  vec3 sky(vec3 d){
    vec3 c = skyN(uSky, d);
    if(uSkyMix > 0.001) c = mix(c, skyN(uSky2, d), uSkyMix);
    return c;
  }

  // ---------------------------- fractal worlds ----------------------------
  float sdOrbs(vec3 p){
    float c = 4.0 + uDna.x;
    vec3 id = floor(p/c + 0.5);
    vec3 q = p - id*c;
    float h = hash(id*1.7 + 3.1);
    q += 0.4*sin(uTime*0.5 + h*TAU + vec3(0.0, 2.0, 4.0));
    float rr = c*(0.12 + 0.07*sin(h*TAU + uTime*0.7)) + 0.3*kick();
    float keep = hash(id*3.7 + 11.0);
    vec3 qq = p - id*c;
    if(keep > 0.32) return max(c*0.5 - max(abs(qq.x), max(abs(qq.y), abs(qq.z))), 0.0) + 0.05;   // empty cell: safe step to its edge
    rr = min(rr*(0.6 + 1.8*keep/0.32), c*0.5 - 0.8);
    return length(q) - rr;
  }
  float sdCoral(vec3 p){
    float sc = 1.2*(1.0 + 0.3*uDna.x);
    vec3 r = p*sc;
    r += (0.35 + 0.25*uDna.y)*sin(r.zxy*0.4 + uTime*0.12);
    float g = dot(sin(r), cos(r.yzx));
    float g2 = dot(sin(r*3.1 + uTime*0.2), cos(r.yzx*3.1));
    return (abs(g + g2*0.12) - 0.12 - 0.12*kick()) / (sc*2.6);
  }
  float sdTunnel(vec3 p){
    vec2 d2 = p.xy - pathXY(p.z);
    float a = atan(d2.y, d2.x);
    float len = length(d2);
    float lobes = 5.0 + floor((uDna.x + 1.0)*2.0);
    float wall = 3.8 + 0.5*sin(a*lobes + p.z*0.35 + uTime*0.8) + 0.3*sin(p.z*1.3 - uTime*1.5) + 0.15*sin(a*lobes*3.0 - p.z*2.0);
    float tube = (wall - len)*0.55;
    float rz = mod(p.z, 9.0) - 4.5;
    float ring = length(vec2(len - 3.0, rz)) - 0.06 - 0.1*kick();
    return min(tube, ring);
  }
  float sdMbox(vec3 q){
    float S = 0.2;
    vec3 p = q*S;
    p = mod(p + 3.5, 7.0) - 3.5;
    float scale = -1.8 - 0.3*uDna.x;
    vec3 z = p; float dr = 1.0;
    for(int i=0;i<9;i++){
      z = clamp(z, -1.0, 1.0)*2.0 - z;
      float r2 = dot(z, z);
      if(r2 < 0.25){ z *= 4.0; dr *= 4.0; }
      else if(r2 < 1.0){ z /= r2; dr /= r2; }
      z = z*scale + p; dr = dr*abs(scale) + 1.0;
    }
    return (length(z)/abs(dr)) / S * 0.8;
  }
  float sdForest(vec3 p){
    float c = 6.0;
    vec2 id = floor(p.xz/c);
    vec3 q = p; q.xz = mod(p.xz, c) - c*0.5;
    float h = hash2(id);
    if(hash2(id*1.9 + 4.2) > 0.38){ vec2 e = abs(q.xz); return max(c*0.5 - max(e.x, e.y), 0.0) + 0.05; }   // clearing
    q.xz = rot(q.y*0.3*(h - 0.5)*2.0*(1.0 + uDna.y) + uTime*0.2*(h - 0.5)) * q.xz;
    q.x += sin(q.y*0.8 + h*6.0 + uTime*0.5)*0.5;
    float r = 0.45 + 0.25*sin(q.y*2.0 + h*10.0 + uTime);
    float stalk = (length(q.xz) - r)*0.5;
    float yy = mod(q.y + h*4.0 + uTime*0.3, 4.0) - 2.0;
    float bulb = length(vec3(q.x, yy, q.z)) - (0.8 + 0.25*kick());
    return min(stalk, bulb*0.8);
  }
  float sdKifs(vec3 q){
    vec3 p = q;
    p.xy -= pathXY(q.z) - vec2(0.0, 1.6);
    p.y -= 1.6;
    p.xy = mod(p.xy + 9.0, 18.0) - 9.0;
    p.z = mod(p.z, 9.0) - 4.5;
    float s = 1.0;
    vec3 off = vec3(1.6, 2.2, 1.3) + uDna.xyz*0.35;
    for(int i=0;i<5;i++){
      p = abs(p) - off;
      p.xz = rot(0.55 + 0.3*uDna.w + 0.08*sin(uTime*0.05)) * p.xz;
      p.yz = rot(0.35) * p.yz;
      p *= 1.32; s *= 1.32;
    }
    float d1 = (length(p.xz) - 0.4) / s;
    vec3 b = abs(p) - vec3(0.9);
    float d2 = (length(max(b, 0.0)) + min(max(b.x, max(b.y, b.z)), 0.0)) / s;
    return min(d1, d2);
  }
  // Apollonian packing: infinite foam of nested spheres
  float sdApollo(vec3 q){
    float S = 0.28;
    vec3 p = q*S + vec3(0.3, 0.7, 0.1);
    float sc = 1.0, k = 1.18 + 0.12*uDna.x;
    for(int i=0;i<7;i++){
      p = -1.0 + 2.0*fract(0.5*p + 0.5);
      float r2 = dot(p, p);
      float f = k/max(r2, 1e-4);
      p *= f; sc *= f;
    }
    return 0.25*abs(p.y)/sc/S;
  }
  // vast rolling landscape you skim across (a canyon is carved along the path)
  float sdDunes(vec3 p){
    vec2 c = p.xz*0.06;
    float h = 0.0, a = 1.0;
    for(int i=0;i<4;i++){
      h += a*sin(c.x + sin(c.y*0.7 + uTime*0.05))*cos(c.y*1.1 + sin(c.x*0.6));
      c = rot(0.7)*c*2.1; a *= 0.45;
    }
    h *= 12.0*(1.0 + 0.3*uDna.x);
    float ground = p.y - (h - 1.5);
    vec3 r = p; r.xz = mod(p.xz, 40.0) - 20.0; r.y -= 11.0 + 4.0*sin(p.x*0.05 + p.z*0.03);
    float island = length(r*vec3(1.0, 2.2, 1.0)) - 7.0 + 2.0*sin(r.x*0.5)*sin(r.z*0.5);
    return min(ground*0.5, island*0.4);
  }
  // living tunnel: muscular folds, peristalsis waves, villi
  float sdGut(vec3 p){
    vec2 d2 = p.xy - pathXY(p.z);
    float a = atan(d2.y, d2.x), len = length(d2);
    float peri = sin(p.z*0.5 - uTime*1.8)*0.7;
    float folds = 0.45*sin(a*7.0 + sin(p.z*0.4)*2.5) * (0.6 + 0.4*sin(p.z*1.3 + uDna.y*3.0));
    float villi = 0.14*sin(a*36.0)*sin(p.z*7.0 + uTime*1.5);
    float wall = 4.0 + peri + folds + villi - 0.35*kick();
    return (wall - len)*0.45;
  }
  // impossible floating staircases at every angle
  float sdBlocks(vec3 q){
    float c = 8.0;
    vec3 id = floor(q/c);
    vec3 p = mod(q, c) - c*0.5;
    float h = hash(id + 7.3);
    if(hash(id*2.3 + 1.7) > 0.4) return max(c*0.5 - max(abs(p.x), max(abs(p.y), abs(p.z))), 0.0) + c*0.2;   // empty cell
    p.xz = rot(h*6.2831 + uTime*0.12*(h - 0.5)) * p.xz;
    p.xy = rot(floor(h*4.0)*1.5708 + uDna.w) * p.xy;
    float d = 1e9;
    for(int i=0;i<6;i++){
      vec3 b = p - vec3(float(i)*0.6 - 1.5, float(i)*0.45 - 1.1, 0.0);
      vec3 e = abs(b) - vec3(0.32, 0.1 + 0.06*kick(), 1.1);
      d = min(d, length(max(e, 0.0)) + min(max(e.x, max(e.y, e.z)), 0.0));
    }
    vec3 fr = abs(p) - vec3(2.4, 2.4, 0.08);
    float frame = max(length(max(fr, 0.0)) + min(max(fr.x, max(fr.y, fr.z)), 0.0), -(max(abs(p.x), abs(p.y)) - 2.1));
    return min(d, frame);
  }
  float sdWorld(vec3 p){
    // worlds built around the flight line stay at their own size
    if(uW == 2) return sdTunnel(p);
    if(uW == 5) return sdKifs(p);
    if(uW == 8) return sdGut(p);
    // the rest are scaled up per world so there's real space to fly through
    vec3 s = p/uScale; float d;
    if(uW == 0) d = sdOrbs(s);
    else if(uW == 1) d = sdCoral(s);
    else if(uW == 3) d = sdMbox(s);
    else if(uW == 4) d = sdForest(s);
    else if(uW == 6) d = sdApollo(s);
    else if(uW == 7) d = sdDunes(s);
    else d = sdBlocks(s);
    return d*uScale;
  }

  // The world collapsing in on itself (portal transitions). uCollapse 0..1.
  vec3 collapseP(vec3 p){
    float c = uCollapse;
    if(c < 0.001) return p;
    vec3 r = p - cameraPosition;
    float d = length(r);
    if(uCollapseKind == 0){
      // fold-over: a mirror plane tilts up and over you, the far world curls onto the near
      r.xy = rot(c*d*0.12) * r.xy;
      float a = c*2.3;
      vec3 n = normalize(vec3(0.0, cos(a), -sin(a)));
      float s = dot(r, n) - mix(25.0, 2.0, c);
      if(s > 0.0) r -= 2.0*s*n;
    } else if(uCollapseKind == 1){
      // implosion: space contracts, then turns inside-out (sphere inversion)
      r *= 1.0 + c*c*5.0;
      r = mix(r, r*60.0/max(dot(r, r), 0.5), smoothstep(0.2, 0.9, c));
    } else if(uCollapseKind == 2){
      // shatter: more and more mirror facets around your line of sight
      float n = 3.0 + floor(c*14.0);
      float seg = TAU/n, an = atan(r.y, r.x), l = length(r.xy);
      an = abs(mod(an + c*2.0, seg) - seg*0.5);
      r.xy = vec2(cos(an), sin(an))*l*(1.0 + c*2.0);
      r.z *= 1.0 + c*3.0;
    } else {
      // whirlpool: everything spirals and pours down a drain beneath you
      r.xz = rot(c*c*9.0/(1.0 + d*0.06)) * r.xz;
      r.y += c*c*d*0.4;
      r.xy = rot(c*d*0.05) * r.xy;
    }
    return cameraPosition + r;
  }
  vec3 collapseDir(vec3 rd){
    float c = uCollapse;
    if(c < 0.001) return rd;
    rd.xy = rot(c*c*7.0*(1.2 + rd.z)) * rd.xy;
    rd.xz = rot(c*c*3.0*rd.y) * rd.xz;
    return normalize(rd);
  }

  // Space distortions: kaleidoscope fold around the flight path, and "melt"
  vec3 warpSpace(vec3 p){
    p = collapseP(p);
    if(uMelt > 0.001) p += uMelt*1.1*sin(p.yzx*0.45 + uTime*vec3(0.7, 0.5, 0.6));
    return p;
  }
  // Shockwave from your hand: a travelling ripple that bends the geometry
  float wave(vec3 p){
    if(uWaveAge > 8.0) return 0.0;
    float r = length(p - uWaveOrigin);
    float f = r - uWaveAge*13.0;
    return sin(r*2.2 - uWaveAge*9.0) * exp(-f*f*0.12) * exp(-uWaveAge*0.45) * 0.9;
  }
  float map(vec3 p){
    float d = sdWorld(warpSpace(p)) + wave(p);
    if(uPathOn > 0.5){
      float room = uCorridor*(1.0 + uChamber*(0.5 + 0.5*sin(p.z*0.021 + 1.3*sin(p.z*0.007))));
      d = max(d, room - length((p.xy - pathXY(p.z))*vec2(1.0, 1.25)));
    }
    return max(d, uBubble - length(p - cameraPosition));
  }

  // ======================= REALITY: an ocean at golden hour =======================
  // Starts photographic, skimming low over the waves. uBend (0..1) is a timeline:
  // a giant swell lifts you, water columns erupt around you, rings spread, extra
  // suns rise, the sky cracks open, time thickens, the horizon curls into a bowl,
  // the sea turns kaleidoscopic, a second ocean folds over the sky, colour leaks.
  const float WATER = -4.0;
  vec3 sunDir(){ return normalize(vec3(0.25, 0.1, -1.0)); }
  vec2 foldXZ(vec2 p, float k){
    if(k < 0.001) return p;
    vec2 c = cameraPosition.xz, r = p - c;
    float seg = TAU/6.0, a = atan(r.y, r.x), l = length(r);
    a = abs(mod(a, seg) - seg*0.5);
    return mix(p, c + vec2(cos(a), sin(a))*l, k);
  }
  float swellH(vec2 p){
    if(uSwell.y < 0.001) return 0.0;
    float dz = p.y - uSwell.x, w = dz > 0.0 ? 45.0 : 70.0;
    float bend = 1.0 + 0.25*sin(p.x*0.02 + 1.3);              // the crest line isn't ruler-straight
    return uSwell.y*bend*exp(-dz*dz/(w*w));
  }
  float seaH(vec2 p){
    float b = uBend;
    p = foldXZ(p, smoothstep(0.5, 0.66, b));
    if(uMelt > 0.001) p += uMelt*6.0*sin(p.yx*0.07 + uTime*vec2(0.5, 0.37));
    float spd = mix(1.0, 0.15, smoothstep(0.45, 0.65, b));
    float h = 0.0, a = 0.55, f = 0.14;
    vec2 d = vec2(0.8, 0.6);
    for(int i=0;i<6;i++){
      float ph = dot(p, d)*f + uTime*spd*sqrt(9.8*f);
      float w = 1.0 - abs(sin(ph));
      h += a*(w*w - 0.4);
      d = rot(1.7)*d; f *= 1.85; a *= 0.47;
    }
    float rr = length(p - cameraPosition.xz);
    h += smoothstep(0.2, 0.45, b) * 0.5*sin(rr*0.5 - uTime*1.2) * exp(-rr*0.012);
    h += wave(vec3(p.x, WATER, p.y)) * 1.6;
    // the rogue swell rolling in towards you (must match swellAt in main.js)
    h += swellH(p);
    return WATER + h + smoothstep(0.3, 0.7, b)*rr*rr*0.0035;
  }
  vec3 skyReal(vec3 rd);
  // water columns erupting in two rows either side of the flight path
  float pillarRise(float id){ float hs = hash2(vec2(id, 7.3)); return smoothstep(0.27 + 0.13*hs, 0.33 + 0.13*hs, uBend); }
  float sdPillars(vec3 p){
    if(uBend < 0.26) return 1e5;
    float px = pathXY(p.z).x, band = abs(p.x - px) - 34.0;
    if(band > 2.0) return band;                                  // nowhere near a column: cheap
    if(p.y > WATER + 230.0) return p.y - WATER - 225.0;
    float d = 1e5;
    float cz = floor(p.z/34.0), nb = fract(p.z/34.0) < 0.5 ? -1.0 : 1.0;
    for(int k=0;k<2;k++){
      float id = cz + (k == 0 ? 0.0 : nb), zc = (id + 0.5)*34.0;
      for(int sd=0; sd<2; sd++){
        float side = sd == 0 ? -1.0 : 1.0, hs = hash2(vec2(id, side*3.1));
        float rise = pillarRise(id*2.0 + side);
        if(rise < 0.001) continue;
        vec2 c = vec2(pathXY(zc).x + side*(13.0 + 9.0*hs), zc + (hs - 0.5)*14.0);
        float top = WATER - 6.0 + rise*(70.0 + 150.0*hash2(vec2(id, side + 9.0)));
        float r = (2.2 + 1.6*hs)*(1.0 + 0.12*sin(p.y*0.35 - uTime*5.0 + hs*20.0)) * (1.0 + 0.9*smoothstep(top - 14.0, top, p.y));
        d = min(d, length(vec2(length(p.xz - c), max(p.y - top, 0.0))) - r);
      }
    }
    // columns in the unchecked row are at least 2m beyond its edge, so never step past that edge
    float farEdge = nb < 0.0 ? (cz + 1.0)*34.0 - p.z : p.z - cz*34.0;
    return min(d, farEdge + 2.0)*0.75;
  }
  vec3 shadePillar(vec3 p, vec3 rd, float t){
    const vec2 k = vec2(1.0, -1.0); const float e = 0.05;     // 4-tap normal
    vec3 n = normalize(k.xyy*sdPillars(p + k.xyy*e) + k.yyx*sdPillars(p + k.yyx*e) + k.yxy*sdPillars(p + k.yxy*e) + k.xxx*sdPillars(p + k.xxx*e));
    float fr = 0.04 + 0.96*pow(1.0 - max(dot(n, -rd), 0.0), 4.0);
    vec3 col = mix(vec3(0.02, 0.16, 0.2), skyReal(reflect(rd, n)), fr);
    float back = pow(max(dot(rd, sunDir()), 0.0), 3.0);
    col += vec3(0.05, 0.6, 0.5)*(0.25 + 0.9*back)*(1.0 - fr);                  // sunlight through the water
    float a = atan(n.x, n.z);
    float foam = noise(vec3(a*2.5, p.y*0.12 - uTime*2.5, floor(p.z/34.0)*3.1));
    foam = smoothstep(0.62, 0.85, foam);
    col = mix(col, vec3(0.95, 0.97, 1.0), foam*0.55);                          // foam racing upwards
    col = mix(col, vec3(1.0), smoothstep(-0.2, 0.9, n.y)*0.6);                 // white spray on the tops
    col += vec3(1.0, 0.75, 0.5)*pow(max(dot(reflect(rd, n), sunDir()), 0.0), 60.0)*1.5;
    return col;
  }
  // cracks opening across the sky, colour pouring through
  float skyCracks(vec3 rd, out float cell){
    cell = 0.0;
    float grow = smoothstep(0.36, 0.56, uBend);
    if(grow < 0.001 || rd.y < -0.02) return 0.0;
    vec2 q = rd.xz/(rd.y + 0.25)*2.2;
    vec2 ip = floor(q), fp = fract(q);
    float f1 = 8.0, f2 = 8.0;
    for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
      vec2 g = vec2(float(i), float(j)), o = vec2(hash2(ip + g), hash2(ip + g + 17.1));
      float dd = length(g + o - fp);
      if(dd < f1){ f2 = f1; f1 = dd; cell = hash2(ip + g + 3.3); } else if(dd < f2) f2 = dd;
    }
    float reach = noise(vec3(q*0.35, 4.0));
    float vis = smoothstep(reach - 0.06, reach + 0.06, grow*1.1 - 0.05);   // spreads outwards as grow rises
    float e = f2 - f1, w = 0.03 + 0.07*grow;
    float core = 1.0 - smoothstep(0.0, w, e), halo = exp(-e*e/(w*w*9.0))*0.6;
    return min(core + halo, 1.0) * vis * smoothstep(-0.02, 0.06, rd.y);
  }
  vec3 skyReal(vec3 rd){
    float b = uBend;
    vec3 sun = sunDir();
    float up = max(rd.y, 0.0);
    vec3 col = mix(vec3(1.0, 0.62, 0.38), vec3(0.16, 0.3, 0.6), pow(up, 0.45));
    col = mix(col, vec3(0.55, 0.45, 0.55), smoothstep(0.0, -0.2, rd.y));
    float sd = max(dot(rd, sun), 0.0);
    col += vec3(1.0, 0.55, 0.25)*pow(sd, 6.0)*0.55 + vec3(1.0, 0.92, 0.75)*pow(sd, 1200.0)*8.0;
    // a huge pale moon hanging over the sea to the left, lit from the sunset side (it shows in the water too)
    {
      vec3 mz = normalize(vec3(-0.5, 0.27, -0.82)); const float MR = 0.13;
      float cm = dot(rd, mz);
      if(cm > 0.96){
        vec3 mx = normalize(cross(vec3(0.0, 1.0, 0.0), mz)), my = cross(mz, mx);
        vec2 q = vec2(dot(rd, mx), dot(rd, my))/sin(MR); float r2 = dot(q, q), r = sqrt(r2);
        col += vec3(0.9, 0.85, 1.0)*exp(-max(r - 1.0, 0.0)*5.0)*0.035;                      // a faint glow round it
        if(r < 1.02){
          vec3 n = mx*q.x + my*q.y - mz*sqrt(max(1.0 - r2, 0.0));
          float lit = smoothstep(-0.15, 0.35, dot(n, normalize(-mx*0.85 - mz*0.45 + my*0.2)));   // (lit from the sun's side)
          float maria = smoothstep(0.42, 0.62, fbm(vec3(q*2.3, 7.1))), crat = fbm(vec3(q*9.0, 2.3));
          vec3 mc = vec3(0.97, 0.95, 1.0)*(0.82 - 0.22*maria + 0.12*(crat - 0.5));
          float a = smoothstep(1.02, 0.985, r)*(0.45 + 0.55*smoothstep(-0.02, 0.25, rd.y));      // paler low in the haze
          col += mc*(0.04 + 0.85*lit)*a;   // a daytime moon: only light added, its night side is just sky
        }
      }
    }
    if(rd.y > 0.005){
      vec2 cp = rd.xz/(rd.y + 0.05)*0.35;
      cp = rot(b*b*length(cp)*1.8 - b*uTime*0.05) * cp;
      float cl = smoothstep(0.48, 0.78, fbm(vec3(cp*1.3 + vec2(uTime*0.004, 0.0), 0.5)));
      vec3 cc = mix(vec3(1.0, 0.78, 0.62), vec3(0.5, 0.42, 0.55), smoothstep(0.0, 0.5, rd.y)) + vec3(1.0, 0.6, 0.3)*pow(sd, 3.0)*0.6;
      col = mix(col, cc, cl*0.8*smoothstep(0.0, 0.12, rd.y));
    }
    float az = atan(rd.x, -rd.z);
    float m = 0.012 + 0.03*smoothstep(0.35, 0.7, fbm(vec3(az*2.2, 3.0, 1.0)));
    if(uMtn > 0.5 && rd.y > -0.002 && rd.y < m) col = mix(col, vec3(0.32, 0.26, 0.36), 0.9);
    for(int i=0;i<3;i++){
      vec3 s2 = sun; s2.xz = rot(float(i + 1)*1.9 + b*uTime*0.02) * s2.xz; s2.y += 0.15*float(i);
      s2 = normalize(s2);
      float k = smoothstep(0.22 + 0.08*float(i), 0.4 + 0.08*float(i), b);
      col += vec3(1.0, 0.6, 0.95)*pow(max(dot(rd, s2), 0.0), 900.0)*6.0*k;
    }
    float ang = acos(clamp(dot(rd, sun), -1.0, 1.0));
    col += rainbow(ang*2.0 + uTime*0.05) * exp(-abs(ang - 0.38)*60.0) * smoothstep(0.18, 0.35, b) * 0.6;
    return col;
  }
  vec3 shadeSea(vec3 p, vec3 rd, float t, bool upper){
    float e = 0.02 + t*0.002, h = seaH(p.xz);
    vec3 n = normalize(vec3(h - seaH(p.xz + vec2(e, 0.0)), e, h - seaH(p.xz + vec2(0.0, e))));
    if(upper) n.y = -n.y;
    float fr = 0.03 + 0.97*pow(1.0 - max(dot(n, -rd), 0.0), 5.0);
    vec3 rf = reflect(rd, n);
    float crest = clamp((h - WATER)*0.8, 0.0, 1.0);
    vec3 deep = mix(vec3(0.02, 0.07, 0.11), vec3(0.05, 0.25, 0.28), crest*0.6);
    vec3 col = mix(deep, skyReal(rf), fr);
    col += vec3(1.0, 0.8, 0.6)*pow(max(dot(rf, sunDir()), 0.0), 300.0)*3.0;
    col += vec3(0.9)*smoothstep(0.55, 0.9, crest)*0.12;
    float sw = uSwell.y > 0.001 ? swellH(p.xz)/uSwell.y : 0.0;
    if(sw > 0.01 && !upper){
      // the sun shines through the wall of water
      float back = pow(max(dot(rd, sunDir()), 0.0), 2.0)*0.7 + 0.3;
      col += vec3(0.05, 0.75, 0.55)*sw*(1.0 - sw*0.5)*back*0.9;
      float foam = smoothstep(0.9, 0.99, sw)*smoothstep(0.45, 0.75, noise(vec3(p.xz*0.35, uTime*1.5)));
      col = mix(col, vec3(1.0, 0.96, 0.9), foam*0.6);
    }
    return col;
  }
  vec3 reality(vec3 ro, vec3 rd){
    float b = uBend;
    rd = collapseDir(rd);
    // Y: melt bends the light itself
    if(uMelt > 0.001){
      rd.xz = rot(uMelt*0.7*sin(rd.y*5.0 + uTime*0.7)) * rd.xz;
      rd.y += uMelt*0.14*sin(atan(rd.x, -rd.z)*3.0 + uTime*0.9);
      rd = normalize(rd);
    }
    float t = 0.1; bool hit = false, pil = false;
    for(int i=0;i<100;i++){
      if(i >= uSteps + 36) break;            // the frame-rate guard lightens the beach too
      vec3 p = ro + rd*t;
      float dh = p.y - seaH(p.xz), dp = sdPillars(p);
      if(dp < 0.002*t + 0.01){ hit = true; pil = true; break; }
      if(dh < 0.002*t){ hit = true; break; }
      t += max(min(dh*0.55, dp), 0.01*t + 0.02);
      if(t > 500.0) break;
    }
    vec3 col = skyReal(rd);
    if(!hit){ float cell, ck = skyCracks(rd, cell); if(ck > 0.0) col = mix(col, dpal(cell + uTime*0.15 + uHue)*3.5 + vec3(0.4)*ck*ck, ck); }
    if(hit){
      col = pil ? shadePillar(ro + rd*t, rd, t) : shadeSea(ro + rd*t, rd, t, false);
      float sdh = max(dot(normalize(vec3(rd.x, 0.0, rd.z)), sunDir()), 0.0);
      vec3 haze = mix(vec3(0.95, 0.6, 0.42), vec3(1.0, 0.7, 0.45), pow(sdh, 6.0));
      col = mix(col, haze, 1.0 - exp(-t*0.006));
    }
    // a second ocean folds down over the sky
    float fold = smoothstep(0.5, 0.88, b);
    if(fold > 0.0 && rd.y > 0.0){
      float tc = (mix(400.0, 9.0, fold) - ro.y)/rd.y;
      if(tc < 600.0 && (!hit || tc < t)){
        vec3 uc = shadeSea(ro + rd*tc, rd, tc, true);
        col = mix(col, uc, smoothstep(600.0, 200.0, tc)*fold);
      }
    }
    // colour leaks out of reality
    float lum = dot(col, vec3(0.3, 0.59, 0.11));
    col = mix(col, dpal(lum*1.6 + uTime*0.03 + uHue)*(lum*1.5 + 0.1), smoothstep(0.6, 0.95, b));
    if(uWaveAge < 8.0){
      float wr = length((ro + rd*t) - uWaveOrigin) - uWaveAge*13.0;
      col += rainbow(uWaveAge*0.3) * exp(-wr*wr*0.3) * exp(-uWaveAge*0.4) * 0.8 * (hit ? 1.0 : 0.0);
    }
    return col;
  }

  // ======================= the fractal worlds =======================
  vec3 lin(vec3 c){ return pow(max(c, 0.0), vec3(2.2)); }
  vec3 aces(vec3 x){ return clamp((x*(2.51*x + 0.03))/(x*(2.43*x + 0.59) + 0.14), 0.0, 1.0); }
  const vec3 KEY = vec3(0.3487, 0.8468, 0.3985);   // normalize(0.35, 0.85, 0.4)

  // studio-style environment for reflections and ambient light, tinted by the world's palette
  vec3 envL(vec3 d){
    vec3 top = mix(vec3(0.7, 0.78, 0.92), lin(dpal(uHue + 0.55)), 0.5);
    vec3 bot = lin(dpal(uHue + 0.05))*0.1;
    vec3 c = mix(bot, top, smoothstep(-0.5, 0.9, d.y))*0.8;
    c += vec3(1.0, 0.95, 0.88)*pow(max(dot(d, KEY), 0.0), 24.0)*5.0;
    c += lin(dpal(uHue + 0.3))*pow(max(dot(d, normalize(vec3(-0.8, 0.15, -0.5))), 0.0), 6.0)*2.2;
    c += lin(dpal(uHue + 0.75))*pow(max(dot(d, normalize(vec3(0.7, -0.25, 0.6))), 0.0), 6.0)*1.4;
    return c;
  }

  struct Mat { vec3 alb; float rough; float metal; float sss; vec3 emit; };
  float fbmL(vec3 p){ return uLite > 0.5 ? noise(p)*0.85 + 0.07 : fbm(p); }
  Mat material(vec3 q, vec3 n, float f, float ndv){
    Mat m; m.alb = vec3(0.8); m.rough = 0.4; m.metal = 0.0; m.sss = 0.0; m.emit = vec3(0.0);
    float k = kick();
    vec3 acc = lin(dpal(f + 0.4));
    if(uW == 0){        // pearl orbs
      m.alb = mix(vec3(0.9, 0.88, 0.94), lin(dpal(f)), 0.68); m.rough = 0.1; m.sss = 0.3;
      m.emit = lin(rainbow(ndv*2.0 + f*3.0))*pow(1.0 - ndv, 3.0)*(0.4 + 1.5*k);
    } else if(uW == 1){ // translucent coral
      float v = fbmL(q*1.5);
      m.alb = lin(dpal(f + v*0.3))*0.9; m.rough = 0.45; m.sss = 0.8;
      m.emit = acc*smoothstep(0.58, 0.8, v)*(0.6 + 2.5*k);
    } else if(uW == 2){ // chrome tunnel with light bands
      m.alb = mix(vec3(0.95), lin(dpal(f)), 0.35); m.metal = 1.0; m.rough = 0.16;
      m.emit = acc*pow(0.5 + 0.5*sin(q.z*1.4 - uTime*3.0), 30.0)*3.5;
    } else if(uW == 3){ // gold mandelbox
      m.alb = mix(vec3(0.85, 0.52, 0.2), lin(dpal(f)), 0.3); m.metal = 0.55; m.rough = 0.34;   // (part metal: lit faces and shadows give the shapes body)
      m.emit = acc*smoothstep(0.62, 0.9, fbmL(q*0.8))*(0.5 + 3.0*k);
    } else if(uW == 4){ // glowing organic forest
      m.alb = lin(dpal(f + 0.15))*0.7; m.rough = 0.5; m.sss = 0.9;
      m.emit = acc*smoothstep(0.62, 0.72, noise(q*2.5))*(1.5 + 3.0*k);
    } else if(uW == 5){ // veined marble cathedral
      float v = fbmL(q*0.7 + vec3(0.0, uTime*0.02, 0.0));
      m.alb = mix(vec3(0.5, 0.48, 0.46), lin(dpal(f + v*0.4)), 0.45)*(0.6 + 0.4*v); m.rough = 0.18;
      m.emit = acc*smoothstep(0.03, 0.0, abs(v - 0.5))*(2.0 + 4.0*k);
    } else if(uW == 6){ // black glass foam
      m.alb = vec3(0.015); m.rough = 0.05;
      m.emit = lin(rainbow(ndv*1.5 + f*2.0))*pow(1.0 - ndv, 4.0)*1.4;
    } else if(uW == 7){ // sandstone canyon
      float strata = 0.5 + 0.5*sin(q.y*1.7 + fbmL(q*0.3)*4.0);
      m.alb = mix(lin(dpal(f*0.5 + 0.05)), vec3(0.42, 0.18, 0.08), 0.5)*(0.45 + 0.55*strata); m.rough = 0.7;
      m.emit = acc*pow(strata, 40.0)*1.6;
    } else if(uW == 8){ // wet flesh
      m.alb = mix(vec3(0.5, 0.06, 0.08), lin(dpal(f))*0.6, 0.3); m.rough = 0.2; m.sss = 1.0;
      m.emit = acc*smoothstep(0.04, 0.0, abs(fbmL(q*1.2) - 0.5))*(1.0 + 3.0*k) + vec3(0.3, 0.02, 0.04)*pow(1.0 - ndv, 2.0);
    } else {            // plaster staircases with light lines
      m.alb = mix(vec3(0.7, 0.68, 0.66), lin(dpal(f + q.y*0.05)), 0.45); m.rough = 0.45;
      m.emit = acc*pow(0.5 + 0.5*sin(q.y*6.0 - uTime*2.0), 40.0)*2.2;
    }
    return m;
  }
  // the grade every world shares: collapse tint, the bridge between worlds, invert, tone map, flash
  vec3 finishCol(vec3 col, vec3 rdView, float expo){
    float c = uCollapse;
    col = mix(col, lin(dpal(dot(col, vec3(0.33))*2.0 + uTime*0.2 + c*3.0))*1.8, c*c*0.6);
    // the bridge between worlds: at the peak everything melts into the same flowing field of light,
    // so the swap from one world to the next happens where both look identical
    float bridge = smoothstep(0.72, 0.97, c);
    if(bridge > 0.0){
      vec2 sp = vec2(atan(rdView.x, -rdView.z), rdView.y);   // independent of each world's kaleidoscope
      float flow = sin(sp.x*3.0 + uTime*0.8) + sin(sp.y*4.0 - uTime*0.6) + sin((sp.x + sp.y)*2.0 + uTime*0.5);
      vec3 field = lin(rainbow(uHue + flow*0.12 + uTime*0.05)*0.85 + 0.1)*1.4;   // world-independent palette: no jump at the swap
      col = mix(col, field, bridge);
    }
    vec3 ci = clamp(col, 0.0, 1.0);
    col = mix(col, (vec3(1.0) - ci.gbr)*1.1, uInvert);
    col = aces(col*expo*uIntensity);
    col = pow(col, vec3(1.0/2.2));
    col = mix(col, vec3(1.0, 0.95, 1.0), uFlash*0.55);
    return col;
  }
  // the ocean world's sky alone (the water and columns are real geometry): cracks, extra suns, colour leaking
  vec3 realitySky(vec3 rd){
    rd = collapseDir(rd);
    if(uMelt > 0.001){
      rd.xz = rot(uMelt*0.7*sin(rd.y*5.0 + uTime*0.7)) * rd.xz;
      rd.y += uMelt*0.14*sin(atan(rd.x, -rd.z)*3.0 + uTime*0.9);
      rd = normalize(rd);
    }
    vec3 col = skyReal(rd);
    float cell, ck = skyCracks(rd, cell);
    if(ck > 0.0) col = mix(col, dpal(cell + uTime*0.15 + uHue)*3.5 + vec3(0.4)*ck*ck, ck);
    float lum = dot(col, vec3(0.3, 0.59, 0.11));
    return mix(col, dpal(lum*1.6 + uTime*0.03 + uHue)*(lum*1.5 + 0.1), smoothstep(0.6, 0.95, uBend));
  }
`;

export const worldFrag = '  precision highp float;\n' + UNI + '  varying vec3 vWorld;\n' + COMMON + /* glsl */`
  float calcAO(vec3 p, vec3 n){
    float o = 0.0, s = 1.0;
    for(int i=0;i<5;i++){ float h = 0.04 + 0.2*float(i); o += (h - map(p + n*h))*s; s *= 0.7; }
    return clamp(1.0 - 1.4*o, 0.0, 1.0);
  }
  float softShadow(vec3 ro, vec3 rd){
    float res = 1.0, t = 0.06;
    for(int i=0;i<16;i++){
      float h = map(ro + rd*t);
      res = min(res, 9.0*h/t);
      t += clamp(h, 0.05, 0.7);
      if(res < 0.02 || t > 9.0) break;
    }
    return clamp(res, 0.0, 1.0);
  }
  vec3 fractalWorld(vec3 ro, vec3 rd){
    float t = 0.0, glow = 0.0; bool hit = false;
    for(int i=0;i<120;i++){
      if(i >= uSteps) break;
      vec3 p = ro + rd*t;
      float d = map(p);
      glow += 1.0/(1.0 + d*d*400.0);
      if(d < max(0.0012, uPix*0.7)*t + 0.0015){ hit = true; break; }
      t += d*0.75*(1.0 - 0.55*uCollapse);
      if(t > uFar) break;
    }
    vec3 p = ro + rd*t;
    vec3 q = warpSpace(p);
    float f = dot(q, vec3(0.03, 0.05, 0.02)) + uTime*0.02 + uHue + float(uW)*0.17;
    vec3 acc = lin(dpal(f + 0.4));
    vec3 sk = lin(sky(collapseDir(rd)));
    vec3 col = sk;
    if(hit){
      float eps = 0.0015 + max(0.0012, uPix*0.5)*t;
      vec2 e = vec2(eps, -eps);
      vec3 n = normalize(e.xyy*map(p+e.xyy) + e.yyx*map(p+e.yyx) + e.yxy*map(p+e.yxy) + e.xxx*map(p+e.xxx));
      vec3 V = -rd;
      float ndv = max(dot(n, V), 0.0);
      Mat m = material(q/uScale, n, f, ndv);
      float ao = calcAO(p, n);
      float sh = uShadows > 0.5 ? softShadow(p + n*0.03, KEY) : mix(0.55, 1.0, ao);
      float ndl = dot(n, KEY);
      float diff = max((ndl + m.sss)/(1.0 + m.sss), 0.0);
      vec3 H = normalize(KEY + V);
      float ndh = max(dot(n, H), 0.0);
      float a = max(m.rough*m.rough, 0.004), a2 = a*a, dd = ndh*ndh*(a2 - 1.0) + 1.0;
      float D = min(a2/(3.14159*dd*dd), 150.0);
      vec3 F0 = mix(vec3(0.04), m.alb, m.metal);
      vec3 F = F0 + (1.0 - F0)*pow(1.0 - ndv, 5.0);
      vec3 keyC = vec3(1.0, 0.93, 0.85)*2.6;
      vec3 surf = m.alb*(1.0 - m.metal)*diff*keyC*sh;
      surf += D*F*keyC*sh*max(ndl, 0.0)*0.25;
      surf += m.alb*(1.0 - m.metal)*envL(n)*0.45*ao;
      surf += envL(reflect(rd, n))*F*mix(1.0, 0.15, m.rough)*mix(0.4, 1.0, ao);
      surf += m.alb*m.sss*acc*pow(1.0 - ndv, 2.0)*0.5*ao;
      surf += m.emit;
      col = mix(sk*0.6, surf, exp(-t*uFog));
    }
    col += acc*glow*0.0035;
    col += acc*exp(-abs(t - uKickAge*18.0))*exp(-uKickAge*2.2)*uPulse*0.9;
    if(uWaveAge < 8.0){
      float wr = length(p - uWaveOrigin) - uWaveAge*13.0;
      col += lin(rainbow(uWaveAge*0.3 + t*0.05))*exp(-wr*wr*0.3)*exp(-uWaveAge*0.4)*2.5;
    }
    return col;
  }

  void main(){
    if(gl_FragCoord.x > uSkipRect.x && gl_FragCoord.y > uSkipRect.y && gl_FragCoord.x < uSkipRect.z && gl_FragCoord.y < uSkipRect.w){ gl_FragColor = vec4(0.0); return; }
    vec3 ro = cameraPosition;
    vec3 rd = normalize(vWorld - cameraPosition);
    vec3 rdView = rd;                          // the true view direction, before any kaleidoscope
    if(uFold > 0){
      vec3 f = uKAxis, r = normalize(cross(f, vec3(0.0, 1.0, 0.0))), u = cross(r, f);
      vec2 q = vec2(dot(rd, r), dot(rd, u));
      float seg = TAU/float(uFold), a = atan(q.y, q.x), l = length(q);
      a = abs(mod(a + uTime*0.06, seg) - seg*0.5) - seg*0.25;
      rd = normalize(r*cos(a)*l + u*sin(a)*l + f*dot(rd, f));
    }
    vec3 col; float expo;
    if(uW == 10){
      if(uBgOnly > 0.5){ col = lin(realitySky(rd)); }
      else col = lin(reality(ro, rd));
      expo = 1.45;
    } else {
      col = uBgOnly > 0.5 ? lin(sky(collapseDir(rd))) : fractalWorld(ro, rd);
      expo = 1.3;
    }
    col = finishCol(col, rdView, expo);
    col += (hash(vec3(gl_FragCoord.xy, fract(uTime)*91.0)) - 0.5)/255.0;   // dither away banding
    gl_FragColor = vec4(col, 1.0);
  }`;

// ---------------------------------------------------------------------------
// The Watchers: giant eyes that turn to look at you
// ---------------------------------------------------------------------------
export const eyeVert = /* glsl */`
  varying vec3 vL; varying vec3 vCamL; varying vec3 vN; varying vec3 vW; varying vec3 vSeed;
  void main(){
    vL = position;
    mat4 m = modelMatrix * instanceMatrix;
    vec4 wp = m * vec4(position, 1.0);
    vW = wp.xyz;
    vN = normalize(mat3(m) * normal);
    vCamL = (inverse(m) * vec4(cameraPosition, 1.0)).xyz;
    vSeed = instanceColor;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;
export const eyeFrag = /* glsl */`
  precision highp float;
  uniform float uTime, uHue, uKick, uIntensity, uFog, uSkyF;
  uniform samplerCube tSkyA, tSkyB;   // the world's sky, for the haze they emerge from
  varying vec3 vL; varying vec3 vCamL; varying vec3 vN; varying vec3 vW; varying vec3 vSeed;
  #define TAU 6.2831853
  const vec3 KEY = vec3(0.3487, 0.8468, 0.3985);
  float hash(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
  float noise(vec3 x){
    vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
    return mix(mix(mix(hash(i),             hash(i+vec3(1,0,0)), f.x),
                   mix(hash(i+vec3(0,1,0)), hash(i+vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i+vec3(0,0,1)), hash(i+vec3(1,0,1)), f.x),
                   mix(hash(i+vec3(0,1,1)), hash(i+vec3(1,1,1)), f.x), f.y), f.z);
  }
  vec3 pal(float t){ return 0.5 + 0.5*cos(TAU*(t + vec3(0.0, 0.33, 0.67))); }
  vec3 lin(vec3 c){ return pow(max(c, 0.0), vec3(2.2)); }
  vec3 aces(vec3 x){ return clamp((x*(2.51*x + 0.03))/(x*(2.43*x + 0.59) + 0.14), 0.0, 1.0); }
  vec3 env(vec3 d){
    vec3 c = mix(lin(pal(uHue + 0.05))*0.08, mix(vec3(0.7, 0.78, 0.92), lin(pal(uHue + 0.55)), 0.4), smoothstep(-0.5, 0.9, d.y))*0.8;
    c += vec3(1.0, 0.95, 0.88)*pow(max(dot(d, KEY), 0.0), 60.0)*8.0;          // key light window
    c += lin(pal(uHue + 0.3))*pow(max(dot(d, normalize(vec3(-0.8, 0.15, -0.5))), 0.0), 8.0)*2.0;
    return c;
  }
  vec3 irisCol(vec2 h, float seed, float steady){
    float r = length(h)/0.6;
    float a = atan(h.y, h.x) + r*0.9*sin(uTime*0.25 + seed*6.0);           // a slow psychedelic swirl
    float pupil = mix(0.3 + 0.14*uKick + 0.05*sin(uTime*0.9 + seed*20.0), 0.35, steady);   // the dive eye's pupil holds still, so the dive overlay can match it exactly
    vec3 inner = lin(pal(uHue + seed + 0.08))*1.4;
    vec3 outer = lin(pal(uHue + seed + 0.5))*0.9;
    vec3 c = mix(inner, outer, smoothstep(pupil + 0.05, 0.85, r));
    float fib = 0.5 + 0.5*sin(a*70.0 + noise(vec3(a*5.0, r*6.0, seed*13.0))*10.0);
    float fib2 = noise(vec3(cos(a)*9.0, sin(a)*9.0, r*14.0 + seed*7.0));
    c *= 0.35 + 0.5*fib*fib2 + 0.45*fib2;
    c *= 1.0 - 0.65*smoothstep(0.6, 0.8, noise(vec3(cos(a)*5.0, sin(a)*5.0, r*7.0 + seed*3.0)));   // crypts
    c += inner*exp(-abs(r - (pupil + 0.18))*26.0)*0.7;                    // collarette
    c *= smoothstep(1.05, 0.8, r);                                         // dark limbal ring
    c *= smoothstep(pupil, pupil + 0.04, r);                               // pupil
    return c;
  }
  void main(){
    vec3 P = normalize(vL);
    vec3 V = normalize(P - vCamL);                 // view ray in the eye's own space
    // instance colour: r = seed (+10: the dive eye, whose pupil holds still), g = blink, b = how far out of the haze
    float steady = step(5.0, vSeed.r), seed = vSeed.r - 10.0*steady, blink = vSeed.g;
    vec3 n = normalize(vN), v = normalize(cameraPosition - vW);
    float ndv = max(dot(n, v), 0.0), ndl = dot(n, KEY);
    vec3 keyC = vec3(1.0, 0.93, 0.85)*2.4;

    // sclera: soft, slightly translucent, veined toward the back
    float vn = noise(P*5.0 + seed*10.0)*0.6 + noise(P*11.0 + seed*4.0)*0.4;
    float veins = smoothstep(0.035, 0.0, abs(vn - 0.5)) * smoothstep(0.75, -0.2, P.z);
    vec3 scl = mix(vec3(0.93, 0.89, 0.87), vec3(0.95, 0.64, 0.64), smoothstep(0.5, -0.7, P.z));
    scl = lin(mix(scl, vec3(0.62, 0.03, 0.05), veins*0.85));
    scl *= mix(1.0, 0.45, smoothstep(0.66, 0.8, P.z));
    float wrap = max((ndl + 0.45)/1.45, 0.0);
    vec3 col = scl*(wrap*keyC*0.8 + env(n)*0.45) + vec3(0.6, 0.08, 0.06)*pow(1.0 - ndv, 2.0)*0.25;

    // cornea: look *through* it — refract onto an iris set back inside the eye (real parallax)
    float corneaMix = smoothstep(0.77, 0.81, P.z);
    if(corneaMix > 0.0){
      vec3 R = refract(V, P, 0.75);
      float tz = (0.72 - P.z)/min(R.z, -0.05);
      vec3 hp = P + R*tz;
      vec3 ir = irisCol(hp.xy, seed, steady);
      float lightIn = 0.3 + 0.7*max(dot(n, KEY), 0.0);
      col = mix(col, ir*lightIn*2.0, corneaMix);
    }

    // wet coat over everything: sharp reflections on the cornea, softer on the white
    float rough = mix(0.22, 0.03, corneaMix);
    vec3 F = vec3(0.025) + 0.975*pow(1.0 - ndv, 5.0);
    vec3 rf = reflect(-v, n);
    col += env(rf)*F*mix(0.5, 1.2, corneaMix);
    vec3 H = normalize(KEY + v);
    float ndh = max(dot(n, H), 0.0);
    float a = rough*rough, a2 = a*a, dd = ndh*ndh*(a2 - 1.0) + 1.0;
    col += min(a2/(3.14159*dd*dd), 120.0)*keyC*0.06*max(ndl, 0.0);

    // psychedelic rim light
    col += lin(pal(uHue + seed))*pow(1.0 - ndv, 3.0)*0.9;

    // eyelids: when it blinks, an upper and a lower lid close over the front of the eye and open again
    if(blink > 0.001){
      float lidA = atan(P.y, P.z);                      // angle above / below the eye's line of sight
      float open = mix(1.9, -0.02, blink);              // half-opening of the lids (radians): wide open .. shut
      float front = smoothstep(-0.55, -0.2, P.z);       // the lids wrap the front of the eyeball only
      float lid = front*max(smoothstep(open - 0.025, open + 0.025, lidA), smoothstep(open - 0.025, open + 0.025, -lidA));
      if(lid > 0.0){
        vec3 skin = lin(mix(vec3(0.82, 0.52, 0.48), pal(uHue + seed + 0.6), 0.3));
        vec3 lc = skin*(wrap*keyC*0.75 + env(n)*0.45) + vec3(0.6, 0.1, 0.08)*pow(1.0 - ndv, 2.0)*0.3;
        lc *= 0.55 + 0.45*smoothstep(0.0, 0.35, abs(abs(lidA) - open));   // a soft crease near the lid's edge
        lc *= 1.0 - 0.85*exp(-pow((abs(lidA) - open)*30.0, 2.0));          // dark lash line right at the edge
        col = mix(col, lc, lid);
      }
    }

    col = aces(col*1.25*uIntensity);
    col = pow(col, vec3(1.0/2.2));
    // the world's haze: far away an eye is only a shape in the mist, and it opens up out of it
    vec3 rd = -v; float d = length(vW - cameraPosition);
    vec3 bg = mix(textureCube(tSkyA, rd).rgb, textureCube(tSkyB, rd).rgb, uSkyF);
    col = mix(bg, col, exp(-d*uFog*0.8)*vSeed.b);
    gl_FragColor = vec4(col, 1.0);
  }`;

// ---------------------------------------------------------------------------
// Light-bird flock
// ---------------------------------------------------------------------------
export const flockVert = /* glsl */`
  varying float vSeed; varying float vZ;
  void main(){
    vSeed = instanceColor.r; vZ = position.z;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }`;
export const flockFrag = /* glsl */`
  precision highp float;
  uniform float uHue, uIntensity, uTime;
  varying float vSeed; varying float vZ;
  void main(){
    vec3 c = 0.55 + 0.45*cos(6.2831853*(vSeed*0.7 + uHue + uTime*0.1 + vec3(0.0, 0.33, 0.67)));
    float head = smoothstep(-0.08, 0.08, vZ);
    gl_FragColor = vec4(c * (0.5 + 1.2*head) * uIntensity, 1.0);
  }`;

// ---------------------------------------------------------------------------
// Star motes (wrap around the viewer so they're always nearby)
// ---------------------------------------------------------------------------
export const moteVert = /* glsl */`
  attribute float seed; uniform float uTime, uScale, uKick; uniform vec3 uCenter;
  varying float vSeed; varying float vA;
  void main(){
    vec3 p = position + 0.35*vec3(sin(uTime*0.11 + seed*40.0), sin(uTime*0.09 + seed*27.0), cos(uTime*0.10 + seed*33.0));
    p = mod(p - uCenter + 20.0, 40.0) - 20.0;
    float edge = smoothstep(20.0, 15.0, max(abs(p.x), max(abs(p.y), abs(p.z))));
    p += uCenter;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vSeed = seed;
    vA = (0.55 + 0.45*sin(uTime*(0.3 + seed) + seed*80.0)) * edge * (1.0 + uKick);
    gl_PointSize = (0.035 + seed*0.05) * (1.0 + 0.5*uKick) * uScale / -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;
export const moteFrag = /* glsl */`
  precision highp float; uniform float uHue, uIntensity; varying float vSeed; varying float vA;
  void main(){
    float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
    vec3 c = 0.6 + 0.4*cos(6.2831853*(vSeed*0.6 + uHue + vec3(0.0, 0.33, 0.67)));
    gl_FragColor = vec4(c * a * a * vA * uIntensity, 1.0);
  }`;

// ---------------------------------------------------------------------------
// Mirrored light painting
// ---------------------------------------------------------------------------
export const trailVert = /* glsl */`
  attribute float birth; attribute float hand; uniform float uNow, uScale;
  varying float vA; varying float vB; varying float vH;
  void main(){
    float age = uNow - birth;
    vec3 p = position;
    vec2 dir = normalize(p.xz + vec2(1e-4));
    p.xz += dir * age * 0.09; p.y += age * 0.03;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vA = exp(-age*0.35) * step(0.0, age);
    vB = birth; vH = hand;
    gl_PointSize = (0.045 + 0.07*exp(-age*2.0)) * uScale / -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;
export const trailFrag = /* glsl */`
  precision highp float; uniform float uHue, uIntensity; varying float vA; varying float vB; varying float vH;
  void main(){
    float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
    vec3 c = 0.55 + 0.45*cos(6.2831853*(vB*0.12 + vH*0.5 + uHue + vec3(0.0, 0.33, 0.67)));
    gl_FragColor = vec4(c * c * a * a * vA * 0.55 * uIntensity, 1.0);
  }`;

// ---------------------------------------------------------------------------
// Comfort vignette (head-locked, strengthens with speed)
// ---------------------------------------------------------------------------
export const vignetteVert = /* glsl */`
  varying vec2 vUv;
  void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
export const vignetteFrag = /* glsl */`
  precision highp float; uniform float uAmt; varying vec2 vUv;
  void main(){
    float r = length(vUv - 0.5) * 2.0;
    gl_FragColor = vec4(0.0, 0.0, 0.0, smoothstep(0.25, 0.7, r) * uAmt);
  }`;

// ---------------------------------------------------------------------------
// VR: the fractal world is rendered per eye into its own (dynamically sized) texture,
// then laid back into each eye with a sharp Catmull-Rom upscale.
// ---------------------------------------------------------------------------
export const compositeVert = /* glsl */`
  varying vec4 vClip; varying vec3 vWorldC;
  void main(){ vWorldC = (modelMatrix * vec4(position, 1.0)).xyz; vClip = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = vClip; }`;
export const compositeFrag = /* glsl */`
  precision highp float;
  uniform sampler2D tWorld, tInset; uniform vec2 uSize, uInSize; uniform vec4 uInRect; uniform float uInOn;
  // kaleidoscope: the world (sky + geometry) was drawn into tFold with uVP; fold each view direction into it
  uniform sampler2D tFold; uniform mat4 uVP; uniform float uFoldOn, uTime; uniform int uFold; uniform vec3 uKAxis;
  varying vec4 vClip; varying vec3 vWorldC;
  vec3 cr(sampler2D tex, vec2 uv, vec2 size){   // Catmull-Rom upscale in 5 bilinear taps
    vec2 sp = uv * size, t1 = floor(sp - 0.5) + 0.5, f = sp - t1;
    vec2 w0 = f*(-0.5 + f*(1.0 - 0.5*f)), w1 = 1.0 + f*f*(-2.5 + 1.5*f), w2 = f*(0.5 + f*(2.0 - 1.5*f)), w3 = f*f*(-0.5 + 0.5*f);
    vec2 w12 = w1 + w2, t12 = (t1 + w2/w12)/size, t0 = (t1 - 1.0)/size, t3 = (t1 + 2.0)/size;
    vec3 c = texture2D(tex, vec2(t12.x, t0.y)).rgb*(w12.x*w0.y) + texture2D(tex, vec2(t0.x, t12.y)).rgb*(w0.x*w12.y)
           + texture2D(tex, t12).rgb*(w12.x*w12.y) + texture2D(tex, vec2(t3.x, t12.y)).rgb*(w3.x*w12.y)
           + texture2D(tex, vec2(t12.x, t3.y)).rgb*(w12.x*w3.y);
    return c / (w12.x*w0.y + w0.x*w12.y + w12.x*w12.y + w3.x*w12.y + w12.x*w3.y);
  }
  void main(){
    if(uFoldOn > 0.5){
      vec3 rd = normalize(vWorldC - cameraPosition);
      vec3 f = uKAxis, r = normalize(cross(f, vec3(0.0, 1.0, 0.0))), u = cross(r, f);
      vec2 qq = vec2(dot(rd, r), dot(rd, u));
      float seg = 6.2831853/float(uFold), a = atan(qq.y, qq.x), l = length(qq);
      a = abs(mod(a + uTime*0.06, seg) - seg*0.5) - seg*0.25;
      rd = normalize(r*cos(a)*l + u*sin(a)*l + f*dot(rd, f));
      vec4 cl = uVP * vec4(cameraPosition + rd*20.0, 1.0);
      vec2 uv = clamp(cl.xy/cl.w*0.5 + 0.5, 0.0, 1.0);
      gl_FragColor = vec4(texture2D(tFold, uv).rgb, 1.0);
      return;
    }
    vec2 ndc = vClip.xy / vClip.w;
    float k = 0.0; vec2 q = vec2(0.0);
    if(uInOn > 0.5){ q = (ndc - uInRect.xy) / uInRect.zw; k = smoothstep(0.0, 0.18, 1.0 - max(abs(q.x), abs(q.y))); }
    vec3 c = vec3(0.0);
    if(k < 1.0) c = cr(tWorld, ndc*0.5 + 0.5, uSize);
    if(k > 0.0) c = mix(c, cr(tInset, q*0.5 + 0.5, uInSize), k);
    gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
  }`;

// ---------------------------------------------------------------------------
// The sky as you see it: sampled from its cube maps (two cross-faded snapshots)
// ---------------------------------------------------------------------------
export const skyCubeVert = /* glsl */`
  varying vec3 vDir;
  void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w*0.999999; }`;   // (always behind everything)
export const skyCubeFrag = /* glsl */`
  precision highp float;
  uniform samplerCube tSkyA, tSkyB; uniform float uSkyF; varying vec3 vDir;
  void main(){ vec3 d = normalize(vDir); gl_FragColor = vec4(mix(textureCube(tSkyA, d).rgb, textureCube(tSkyB, d).rgb, uSkyF), 1.0); }`;

// ---------------------------------------------------------------------------
// Planets in the night sky: a banded giant (kind 0), a cratered moon (1), a blue world with clouds (2)
// ---------------------------------------------------------------------------
export const planetVert = /* glsl */`
  varying vec3 vL; varying vec3 vNw; varying vec3 vVw;
  void main(){
    vL = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vNw = normalize(mat3(modelMatrix) * normal); vVw = cameraPosition - wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;
const PLANET_NOISE = /* glsl */`
  float hash(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
  float noise(vec3 x){
    vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
    return mix(mix(mix(hash(i), hash(i+vec3(1,0,0)), f.x), mix(hash(i+vec3(0,1,0)), hash(i+vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i+vec3(0,0,1)), hash(i+vec3(1,0,1)), f.x), mix(hash(i+vec3(0,1,1)), hash(i+vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p){ float v = 0.0, a = 0.5; for(int i=0;i<5;i++){ v += a*noise(p); p = p*2.03 + vec3(1.7,9.2,3.1); a *= 0.5; } return v; }
  vec3 pal(float t){ return 0.5 + 0.5*cos(6.2831853*(t + vec3(0.0, 0.33, 0.67))); }
`;
export const planetFrag = /* glsl */`
  precision highp float;
  uniform float uKind, uSeed, uHue, uTime, uVis; uniform vec3 uSun;
  varying vec3 vL; varying vec3 vNw; varying vec3 vVw;
` + PLANET_NOISE + /* glsl */`
  void main(){
    vec3 N = normalize(vNw), V = normalize(vVw), p = normalize(vL);
    float s = uSeed*17.0;
    vec3 base, atm;
    if(uKind < 0.5){
      // gas giant: swirling bands, a big storm
      // (warm cream and amber, or a pale ice giant: real planet colours, soft bands)
      float lat = p.y + 0.08*fbm(p*3.0 + s + vec3(uTime*0.004, 0.0, 0.0));
      float b = 0.5 + 0.5*sin(lat*11.0 + s), b2 = fbm(vec3(lat*14.0, p.x*2.0 + uTime*0.003, s));
      bool ice = uSeed > 0.6;
      vec3 c1 = ice ? vec3(0.62, 0.8, 0.86) : vec3(0.9, 0.78, 0.6), c2 = ice ? vec3(0.42, 0.6, 0.74) : vec3(0.68, 0.48, 0.32);
      base = mix(c1, c2, smoothstep(0.2, 0.8, b))*(0.8 + 0.25*b2);
      vec3 sc = normalize(vec3(0.6, -0.25, 0.75));
      float st = smoothstep(0.28, 0.05, length(p - sc));
      base = mix(base, ice ? vec3(0.85, 0.93, 0.97) : vec3(0.86, 0.5, 0.36), st*0.6);
      atm = ice ? vec3(0.45, 0.7, 0.85)*0.6 : vec3(0.9, 0.75, 0.55)*0.45;
    } else if(uKind < 1.5){
      // moon: grey dust, dark seas and craters
      float m = fbm(p*3.0 + s), c = 0.0;
      for(int i=0;i<3;i++){ vec3 q = p*(6.0 + float(i)*7.0) + s + float(i)*3.1; vec3 g = fract(q) - 0.5; float h = hash(floor(q)); float r = length(g); c += step(0.7, h)*(smoothstep(0.32, 0.25, r) - 0.6*smoothstep(0.38, 0.3, r)*smoothstep(0.24, 0.3, r)); }
      base = vec3(0.62, 0.6, 0.58)*(0.55 + 0.6*m)*(1.0 - 0.25*smoothstep(0.45, 0.6, m)) - 0.15*c;
      atm = vec3(0.0);
    } else {
      // a far blue world: oceans, a little land, drifting clouds
      float land = smoothstep(0.5, 0.56, fbm(p*2.5 + s));
      base = mix(vec3(0.03, 0.14, 0.42), vec3(0.18, 0.35, 0.16), land);
      float cl = smoothstep(0.5, 0.75, fbm(p*4.0 + vec3(uTime*0.01, 0.0, s)));
      base = mix(base, vec3(0.95), cl*0.85);
      atm = vec3(0.35, 0.6, 1.0);
    }
    float ndl = dot(N, uSun);
    vec3 col = base*(smoothstep(-0.12, 0.35, ndl)*max(ndl + 0.12, 0.0)*1.05 + 0.025);   // a soft edge between day and night
    float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    col += atm*rim*smoothstep(-0.3, 0.4, ndl)*1.4;                        // a thin glowing atmosphere on the lit side
    gl_FragColor = vec4(col, uVis);
  }`;
export const planetRingVert = /* glsl */`
  varying vec3 vW; varying vec3 vC; varying float vR;
  void main(){ vR = length(position.xy); vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; vC = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`;
export const planetRingFrag = /* glsl */`
  precision highp float;
  uniform vec2 uR; uniform float uSeed, uHue, uVis, uPR; uniform vec3 uSun;
  varying vec3 vW; varying vec3 vC; varying float vR;
` + PLANET_NOISE + /* glsl */`
  void main(){
    float x = (vR - uR.x)/(uR.y - uR.x);
    float bands = 0.7 + 0.3*sin(x*31.0 + uSeed*20.0)*sin(x*13.0 + uSeed*7.0);
    float a = smoothstep(0.0, 0.05, x)*smoothstep(1.0, 0.85, x)*bands*(1.0 - 0.8*smoothstep(0.42, 0.45, x)*smoothstep(0.5, 0.47, x));
    // the planet's shadow across the rings
    vec3 oc = vW - vC;
    float b = dot(oc, uSun), h = b*b - dot(oc, oc) + uPR*uPR;
    float lit = (h > 0.0 && -b > 0.0) ? 1.0 - 0.9*smoothstep(0.0, uPR*uPR*0.08, h) : 1.0;   // the planet's shadow, soft-edged
    vec3 col = (uSeed > 0.6 ? vec3(0.8, 0.88, 0.92) : vec3(0.92, 0.84, 0.7))*(0.25 + 0.75*lit);
    gl_FragColor = vec4(col, a*0.85*uVis);
  }`;

// ---------------------------------------------------------------------------
// Shockwave rings (left trigger): rainbow light, fading as they spread
// ---------------------------------------------------------------------------
export const ringVert = /* glsl */`
  varying float vA;
  void main(){ vA = atan(position.y, position.x); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
export const ringFrag = /* glsl */`
  precision highp float;
  uniform float uHue, uFade, uAge; varying float vA;
  void main(){
    vec3 c = 0.5 + 0.5*cos(6.2831853*(uHue + vA/6.2831853*2.0 - uAge*0.4 + vec3(0.0, 0.33, 0.67)));
    gl_FragColor = vec4((c*1.3 + 0.25)*uFade, 1.0);
  }`;
