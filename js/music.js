// Dreamsphere generative music, v4 (mastered: sub bass, hall reverb, glue, exciter, limiter).
// Each world gets a STYLE (ambient, drone, gamelan, dub, tribal, glitch, psy,
// acid). Inside a style, a new section is rolled every 4–8 bars: tempo nudge,
// time signature (4/4, 7/8, 6/8, 5/8), drum patterns, bass type, lead and
// counter-melody instruments, motif, chords, key. Sections can also be a
// break (drums drop out), a build (riser + snare roll) or a strange passage.

const SCALES = {
  hirajoshi: [0, 2, 3, 7, 8], phrygian: [0, 1, 3, 5, 7, 8, 10], hijaz: [0, 1, 4, 5, 7, 8, 10],
  quarter: [0, 1.5, 3, 5, 7, 8.5, 10], bhairav: [0, 1, 4, 5, 7, 8, 11], lydianDom: [0, 2, 4, 6, 7, 9, 10],
  pelog: [0, 1.3, 2.8, 5.6, 7, 8.1, 10.7], wholetone: [0, 2, 4, 6, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10],
  slendro: [0, 2.4, 4.8, 7.2, 9.6], minorPent: [0, 3, 5, 7, 10], enigmatic: [0, 1, 4, 6, 8, 10, 11],
};
export const SCALE_NAMES = Object.keys(SCALES);
export const STYLES = {
  ambient: { bpm: [66, 84],   meters: [16],         kit: null,     bass: ['drone', 'none', 'sub'],      leads: ['choir', 'glass', 'shimmer', 'bells', 'metal'] },
  drone:   { bpm: [56, 70],   meters: [16, 12],     kit: null,     bass: ['sub', 'drone'],              leads: ['metal', 'choir', 'glass', 'shimmer'] },
  gamelan: { bpm: [92, 112],  meters: [16, 14],     kit: 'soft',   bass: ['drone', 'sub'],              leads: ['gamelan', 'gamelan', 'bells', 'shimmer'] },
  dub:     { bpm: [68, 80],   meters: [16],         kit: 'dub',    bass: ['dubline', 'sub'],            leads: ['skank', 'bells', 'choir', 'glass'] },
  tribal:  { bpm: [100, 124], meters: [12, 16, 10], kit: 'tribal', bass: ['sub', 'roll', 'none'],       leads: ['chant', 'chirp', 'bells', 'chant'] },
  glitch:  { bpm: [118, 150], meters: [14, 10, 16, 12], kit: 'glitch', bass: ['acid', 'wobble', 'sub'], leads: ['glitchvox', 'chirp', 'bells', 'arp'] },
  psy:     { bpm: [136, 146], meters: [16],         kit: 'psy',    bass: ['roll', 'roll', 'acid'],      leads: ['arp', 'bells', 'glass', 'chant'] },
  acid:    { bpm: [122, 132], meters: [16, 14],     kit: 'four',   bass: ['acid'],                      leads: ['choir', 'arp', 'chirp', 'bells'] },
  reality: { bpm: [72, 72],   meters: [16],         kit: null,     bass: ['none'],                      leads: ['none'] },
};
export const STYLE_NAMES = Object.keys(STYLES);
const VOWELS = { a: [800, 1150, 2900], e: [400, 1600, 2700], i: [350, 2300, 3000], o: [450, 800, 2830], u: [325, 700, 2530] };
const VOWEL_KEYS = Object.keys(VOWELS);
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
function euclid(k, n, rot = 0) { const p = []; for (let i = 0; i < n; i++) p.push(((((i + rot) % n) * k) % n) < k ? 1 : 0); return p; }

export class Music {
  constructor() {
    this.ctx = null; this.on = false;
    this.root = 50; this.scale = 'hirajoshi'; this.style = 'ambient'; this.bpm = 76; this.energy = 0.3;
    this.barStep = 0; this.gstep = 0; this.next = 0; this.kicks = []; this.paint = { left: null, right: null };
    this.section = null; this.sectionBar = 0; this.forceNew = false; this.prevLead = 60; this.lastLead = ''; this.melt = 0; this.slowed = false;
  }
  r(a = 0, b = 1) { return a + (b - a) * Math.random(); }
  pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  deg(d) { const sc = SCALES[this.scale], n = sc.length, o = Math.floor(d / n); return this.root + sc[((d % n) + n) % n] + 12 * o; }
  get sd() { return 60 / (this.bpm * (this.slowed ? 0.55 : 1)) / 4; }

  // ------------------------------------------------------------------ setup
  init() {
    const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    // Master chain: everything meets at `comp` (the mix bus), then a mastering
    // chain: rumble filter, mud cut, low shelf, presence, air shelf, glue
    // compressor, soft saturation, limiter. Levels stay consistent across styles.
    const comp = this.mixIn = ctx.createGain();
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 28; hp.Q.value = 0.7;
    const mud = ctx.createBiquadFilter(); mud.type = 'peaking'; mud.frequency.value = 300; mud.Q.value = 0.9; mud.gain.value = -3.5;
    const lows = ctx.createBiquadFilter(); lows.type = 'lowshelf'; lows.frequency.value = 75; lows.gain.value = 2.5;
    const pres = ctx.createBiquadFilter(); pres.type = 'peaking'; pres.frequency.value = 2800; pres.Q.value = 0.8; pres.gain.value = 2.5;
    const air = ctx.createBiquadFilter(); air.type = 'highshelf'; air.frequency.value = 7000; air.gain.value = 3;   // (less fizz: bright noise came across as static)
    const glue = ctx.createDynamicsCompressor();
    glue.threshold.value = -18; glue.knee.value = 10; glue.ratio.value = 2; glue.attack.value = 0.02; glue.release.value = 0.16;
    const makeup = this.makeup = ctx.createGain(); makeup.gain.value = 1.3;
    const sat = ctx.createWaveShaper(), sc = new Float32Array(2048);
    for (let i = 0; i < 2048; i++) { const x = i / 1023.5 - 1; sc[i] = Math.tanh(x * 1.3) / Math.tanh(1.3); }
    sat.curve = sc; sat.oversample = 'none';
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.08;
    this.out = ctx.createGain(); this.out.gain.value = 0;
    comp.connect(hp).connect(mud).connect(lows).connect(pres).connect(air).connect(glue).connect(makeup).connect(sat).connect(lim).connect(this.out).connect(ctx.destination);
    // exciter: harmonics generated from the upper mids add air and sparkle
    const exHp = ctx.createBiquadFilter(); exHp.type = 'highpass'; exHp.frequency.value = 2200;
    const exSat = ctx.createWaveShaper(), ec = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; ec[i] = Math.tanh(x * 6); }
    exSat.curve = ec; exSat.oversample = 'none';
    const exHp2 = ctx.createBiquadFilter(); exHp2.type = 'highpass'; exHp2.frequency.value = 5000;
    const exG = ctx.createGain(); exG.gain.value = 0.07;
    air.connect(exHp).connect(exSat).connect(exHp2).connect(exG).connect(glue);
    const wDelay = ctx.createDelay(0.1); wDelay.delayTime.value = 0.015;
    const wl = ctx.createOscillator(); wl.frequency.value = 0.37;
    this.wDepth = ctx.createGain(); this.wDepth.gain.value = 0.0005;
    wl.connect(this.wDepth).connect(wDelay.delayTime); wl.start();
    this.mf = ctx.createBiquadFilter(); this.mf.type = 'lowpass'; this.mf.frequency.value = 18000; this.mf.Q.value = 2;
    this.bus = ctx.createGain(); this.bus.gain.value = 0.75;
    this.bus.connect(this.mf).connect(wDelay).connect(comp);
    // (the old bit-crush bus: its quantised sound came across as static, so those sounds now play clean)
    this.gbus = ctx.createGain(); this.gbus.gain.value = 0.8; this.gbus.connect(this.bus);
    // reverb
    const conv = ctx.createConvolver(); conv.buffer = this.makeHall(ctx, 2.6);
    const rvHp = ctx.createBiquadFilter(); rvHp.type = 'highpass'; rvHp.frequency.value = 220;   // keep the low end dry and tight
    const rvLp = ctx.createBiquadFilter(); rvLp.type = 'lowpass'; rvLp.frequency.value = 9000;
    this.rev = ctx.createGain(); this.rev.gain.value = 0.55; this.rev.connect(rvHp).connect(rvLp).connect(conv).connect(comp);
    // wandering delay
    const delay = this.delay = ctx.createDelay(2); delay.delayTime.value = this.sd * 3;
    const fb = ctx.createGain(); fb.gain.value = 0.5;
    const dlp = ctx.createBiquadFilter(); dlp.type = 'bandpass'; dlp.frequency.value = 1400; dlp.Q.value = 0.5;
    const dpan = ctx.createStereoPanner();
    const pl = ctx.createOscillator(), pg = ctx.createGain(); pl.frequency.value = 0.21; pg.gain.value = 0.85;
    pl.connect(pg).connect(dpan.pan); pl.start();
    const dHp = ctx.createBiquadFilter(); dHp.type = 'highpass'; dHp.frequency.value = 280;
    delay.connect(fb).connect(dlp).connect(delay); dlp.connect(dHp).connect(dpan).connect(comp); dHp.connect(this.rev);
    this.dsend = ctx.createGain(); this.dsend.gain.value = 0.4; this.dsend.connect(delay);
    const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.noise = nb;
    // pad
    this.padF = ctx.createBiquadFilter(); this.padF.type = 'lowpass'; this.padF.frequency.value = 800; this.padF.Q.value = 3;
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.043; lg.gain.value = 400;
    lfo.connect(lg).connect(this.padF.frequency); lfo.start();
    // the kick ducks the pad and the sub, so the low end breathes with the beat
    this.duck = ctx.createGain(); this.duck.connect(this.bus);
    this.padG = ctx.createGain(); this.padG.gain.value = 0.4;
    const padHp = ctx.createBiquadFilter(); padHp.type = 'highpass'; padHp.frequency.value = 150; padHp.Q.value = 0.6;
    this.padF.connect(padHp).connect(this.padG); this.padG.connect(this.duck); this.padG.connect(this.rev);
    this.pad = [];
    for (let i = 0; i < 4; i++) for (const [type, det, pan] of [['sawtooth', -9, -0.7], ['sawtooth', 9, 0.7], ['sine', 4, 0]]) {
      const o = ctx.createOscillator(); o.type = type; o.detune.value = det;
      const g = ctx.createGain(); g.gain.value = (type === 'sawtooth' ? 0.016 : 0.06) / (1 + i * 0.3);
      const p = ctx.createStereoPanner(); p.pan.value = pan * (0.6 + 0.4 * (i % 2));
      o.connect(g).connect(p).connect(this.padF); o.start(); this.pad.push({ o, i });
    }
    // sub bass: a sine an octave below the chord, warmed with harmonics so it
    // is felt on headphones and still heard on the headset's small speakers
    const so = ctx.createOscillator(); so.frequency.value = 55;
    const so2 = ctx.createOscillator(); so2.type = 'triangle'; so2.frequency.value = 110;
    const s2g = ctx.createGain(); s2g.gain.value = 0.18;
    const subSh = ctx.createWaveShaper(), sv = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; sv[i] = Math.tanh(x * 2.4); }
    subSh.curve = sv; subSh.oversample = 'none';
    const subLp = ctx.createBiquadFilter(); subLp.type = 'lowpass'; subLp.frequency.value = 260; subLp.Q.value = 0.5;
    this.subG = ctx.createGain(); this.subG.gain.value = 0;
    so.connect(subSh); so2.connect(s2g).connect(subSh); subSh.connect(subLp).connect(this.subG).connect(this.duck);
    so.start(); so2.start(); this.subO = [so, so2];
    // persistent acid voice
    const ao = ctx.createOscillator(); ao.type = 'sawtooth';
    const af = ctx.createBiquadFilter(); af.type = 'lowpass'; af.Q.value = 14; af.frequency.value = 300;
    const ag = ctx.createGain(); ag.gain.value = 0;
    ao.connect(af).connect(ag); ag.connect(this.bus); ag.connect(this.dsend); ao.start();
    this.acid = { o: ao, f: af, g: ag };

    // the real world: surf and wind (faded in only on the reality level)
    const surf = ctx.createBufferSource(); surf.buffer = nb; surf.loop = true;
    this.surfF = ctx.createBiquadFilter(); this.surfF.type = 'lowpass'; this.surfF.frequency.value = 550;
    this.oceanG = ctx.createGain(); this.oceanG.gain.value = 0;
    const swell = ctx.createGain(); swell.gain.value = 0.5;
    const sl = ctx.createOscillator(), slg = ctx.createGain(); sl.frequency.value = 0.11; slg.gain.value = 0.45;
    sl.connect(slg).connect(swell.gain); sl.start();
    surf.connect(this.surfF).connect(swell).connect(this.oceanG); surf.start();
    const wind = ctx.createBufferSource(); wind.buffer = nb; wind.loop = true; wind.playbackRate.value = 0.7;
    const wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 800; wf.Q.value = 0.8;
    const wlfo = ctx.createOscillator(), wlg = ctx.createGain(); wlfo.frequency.value = 0.05; wlg.gain.value = 400;
    wlfo.connect(wlg).connect(wf.frequency); wlfo.start();
    const wg = ctx.createGain(); wg.gain.value = 0.25;
    wind.connect(wf).connect(wg).connect(this.oceanG); wind.start();
    this.oceanG.connect(this.bus); this.oceanG.connect(this.rev);
    this.bend = 0;

    this.setPad(0, true);
    this.next = ctx.currentTime + 0.1;
  }
  // stereo hall: early reflections, then a decorrelated tail that darkens as it decays
  makeHall(ctx, secs) {
    const sr = ctx.sampleRate, len = Math.floor(sr * secs), ir = ctx.createBuffer(2, len, sr), pre = Math.floor(sr * 0.022);
    for (let c = 0; c < 2; c++) {
      const ch = ir.getChannelData(c); let lp = 0;
      for (let k = 0; k < 14; k++) { const at = pre + Math.floor(sr * (0.004 + Math.random() * 0.07)); ch[at] += (Math.random() < 0.5 ? -1 : 1) * 0.5 * Math.pow(0.88, k); }
      for (let i = pre; i < len; i++) {
        const x = (i - pre) / sr, env = Math.exp(-6.9 * x / (secs * 0.85)) * Math.min(1, x / 0.03);
        const cut = 0.55 - 0.45 * Math.min(1, x / secs);          // one-pole low-pass that closes over time
        lp += cut * ((Math.random() * 2 - 1) - lp);
        ch[i] += lp * env * 0.6;
      }
    }
    return ir;
  }
  setSub(midi, level) {
    if (!this.ctx) return;
    let m = midi; while (m > 40) m -= 12; while (m < 28) m += 12;        // keep it in 41–82 Hz
    const t = this.ctx.currentTime, f = mtof(m);
    this.subO[0].frequency.setTargetAtTime(f, t, 0.04); this.subO[1].frequency.setTargetAtTime(f * 2, t, 0.04);
    this.subG.gain.setTargetAtTime(level, t, 0.15);
  }
  start() { if (!this.ctx) this.init(); this.ctx.resume(); this.out.gain.setTargetAtTime(0.6, this.ctx.currentTime, 1.0); this.on = true; }
  stop() { if (this.ctx) this.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3); this.on = false; }
  toggle() { this.on ? this.stop() : this.start(); }
  setChapter(ch) {
    this.root = ch.root; this.scale = ch.scale; this.style = ch.style;
    const [lo, hi] = STYLES[ch.style].bpm; this.bpm = Math.round(this.r(lo, hi));
    this.forceNew = true; if (this.ctx) this.setPad(0);
  }
  setMelt(m) { this.melt = m; this.applyWarble(); }
  applyWarble() {
    if (!this.ctx) return;
    const strange = this.section && this.section.kind === 'strange';
    this.wDepth.gain.setTargetAtTime(0.0005 + this.melt * 0.004 + (strange ? 0.003 : 0) + (this.slowed ? 0.004 : 0), this.ctx.currentTime, 0.5);
  }
  setPad(cd, instant) {
    const notes = [this.deg(cd) - 12, this.deg(cd + 2) - 12, this.deg(cd + 4) - 12, this.deg(cd + 6)];
    for (const v of this.pad) v.o.frequency.setTargetAtTime(mtof(notes[v.i]), this.ctx.currentTime, instant ? 0.01 : 0.8);
  }

  // --------------------------------------------------------------- sections
  newSection() {
    const S = STYLES[this.style], rnd = () => Math.random(), prev = this.section;
    let kind = 'main';
    if (!this.forceNew) {
      const x = rnd();
      if (prev && prev.kind === 'build') kind = 'main';
      else if (S.kit && x < 0.17) kind = 'break';
      else if (S.kit && x < 0.32 && this.energy > 0.4) kind = 'build';
      else if (x < 0.45) kind = 'strange';
    }
    const L = this.pick(S.meters);
    const s = { kind, kit: S.kit, barLen: L, bars: kind === 'build' ? 4 : this.pick([4, 4, 8, 8, 6]) };
    if (!this.forceNew) { const [lo, hi] = S.bpm; this.bpm = Math.max(lo, Math.min(hi, this.bpm + this.pick([-6, -3, 0, 3, 6]))); }
    s.kick = rnd() < 0.6 ? euclid(L >= 16 ? 4 : 3, L) : euclid(this.pick([3, 5, 7]), L, Math.floor(rnd() * 3));
    s.snare = euclid(this.pick([1, 2, 3]), L, Math.floor(L / 4));
    s.toms = euclid(this.pick([3, 5, 7]), L, Math.floor(rnd() * L)); s.tomP = Array.from({ length: L }, () => this.pick([70, 90, 120, 160, 200]));
    s.hands = euclid(this.pick([5, 7, 9]), L, 1);
    s.hat = euclid(this.pick([4, 6, 7, 9, 11]), L, 2);
    s.stutter = Array.from({ length: L }, () => rnd() < 0.12);
    s.percLen = this.pick([5, 7, 9, 11, 13]);
    s.perc = euclid(Math.max(2, Math.round(s.percLen * this.r(0.3, 0.6))), s.percLen, Math.floor(rnd() * 3));
    s.percVoice = this.pick(['tick', 'wood', 'drip', 'wood']);   // (no square-wave 'zap': it crackled)
    s.dubKick2 = rnd() < 0.5;
    s.bass = kind === 'break' ? this.pick(['drone', 'none']) : this.pick(S.bass);
    s.acid = Array.from({ length: 16 }, () => ({ on: rnd() < 0.7, d: this.pick([0, 0, 0, 2, 4, 7, -3, 1, 5]), oct: rnd() < 0.2 ? 1 : 0, slide: rnd() < 0.3, acc: rnd() < 0.3 }));
    s.dubline = euclid(this.pick([3, 5]), L, 1); s.dubNotes = Array.from({ length: L }, () => this.pick([0, 0, 4, -3, 2, 7]));
    s.wobRate = this.pick([2, 3, 4, 6]);
    const leads = S.leads.filter(l => l !== this.lastLead);
    s.lead = this.pick(leads.length ? leads : S.leads); this.lastLead = s.lead;
    s.lead2 = rnd() < 0.45 ? this.pick(S.leads.filter(l => l !== s.lead)) : null;
    s.ratio = this.pick([1.41, 2.76, 3.5, 5.19, 7.11, 2.0]);
    s.rate = this.pick([1, 2, 2, 3, 4]);
    let d = this.pick([0, 2, 4]);
    s.motif = Array.from({ length: this.pick([5, 6, 7, 8, 11, 12, 13]) }, () => {
      d += this.pick([-2, -1, 1, 1, 2, 3, -3, 0, 5, -4]); d = Math.max(-3, Math.min(13, d));
      return { d, on: rnd() < 0.7, v: this.pick(VOWEL_KEYS) };
    });
    s.prog = [0, this.pick([3, 4, 5, -2]), this.pick([2, 5, 6, -1]), this.pick([4, 1, 3, -3])];
    s.swing = (this.style === 'dub' || this.style === 'tribal') ? this.pick([0, 0.18, 0.25]) : (rnd() < 0.2 ? 0.12 : 0);
    if (this.ctx) this.padF.frequency.setTargetAtTime(this.r(300, 2000), this.ctx.currentTime, 2);
    if (!this.forceNew && rnd() < 0.25) { this.root += this.pick([5, -2, 3, -5, 7, 1]); if (this.root > 58) this.root -= 12; if (this.root < 42) this.root += 12; }
    this.forceNew = false;
    this.section = s; this.sectionBar = 0;
    this.applyWarble();
    if (kind === 'build') this.riser(this.next, s.bars * L * this.sd);
    if (kind === 'strange' && rnd() < 0.5) this.reverseSwell(this.next, L * this.sd, this.deg(4) + 12);
  }
  get sectionKind() { return this.section ? this.section.kind : 'main'; }
  get sectionProgress() { return this.section ? this.sectionBar / this.section.bars : 0; }

  // -------------------------------------------------------------- scheduler
  tick(energy) {
    if (!this.ctx) return;
    this.energy = energy;
    const now = this.ctx.currentTime;
    this.delay.delayTime.setTargetAtTime(this.sd * 3, now, 0.5);
    const S = STYLES[this.style];
    const real = this.style === 'reality', b = this.bend;
    this.padG.gain.setTargetAtTime(real ? 0.05 + 0.5 * b : S.kit ? 0.42 - 0.2 * energy : 0.6, now, 0.8);
    this.oceanG.gain.setTargetAtTime(real ? 0.5 * (1 - Math.max(0, (b - 0.6) / 0.4)) : 0, now, real ? 1.5 : 0.3);
    if (real) {
      this.surfF.frequency.setTargetAtTime(550 + b * 1800 * (0.5 + 0.5 * Math.sin(now * 0.7)), now, 0.5);
      this.wDepth.gain.setTargetAtTime(0.0003 + b * b * 0.007, now, 1);
    }
    if (this.next < now - 0.5) this.next = now + 0.05;
    while (this.next < now + 0.4) {
      if (this.barStep === 0 && (!this.section || this.forceNew || this.sectionBar >= this.section.bars)) this.newSection();
      const i = this.barStep;
      let t = this.next;
      if (this.section.swing && i % 2 === 1) t += this.sd * this.section.swing;
      this.play(i, t, this.gstep);
      this.next += this.sd; this.gstep++; this.barStep++;
      if (this.barStep >= this.section.barLen) { this.barStep = 0; this.sectionBar++; }
    }
    while (this.kicks.length > 8) this.kicks.shift();
  }
  play(i, t, gs) {
    const s = this.section, e = this.energy, L = s.barLen;
    const cd = s.prog[Math.floor(this.sectionBar / 2) % 4];
    if (i === 0 && this.sectionBar % 2 === 0) this.setPad(cd);
    if (i === 0) {
      const b = this.style === 'reality' ? this.bend : 0;
      const lvl = this.style === 'reality' ? 0.02 + 0.05 * Math.min(1, b * 1.4)
        : s.kind === 'break' ? 0.05
        : { none: 0.09, sub: 0.04, drone: 0.05, dubline: 0.04, roll: 0.03, acid: 0.03, wobble: 0.035 }[s.bass] ?? 0.05;
      this.setSub(this.deg(cd) - 24, lvl * (STYLES[this.style].kit || this.style === 'reality' ? 1 : 0.45));
    }

    if (this.style === 'reality') { this.playReality(i, t, gs, cd); this.paintNotes(i, t, cd); return; }

    this.drums(s, i, t, gs);

    // bass
    if (s.kind !== 'strange' || Math.random() < 0.6) {
      const root = this.deg(cd) - 24;
      if (s.bass === 'roll' && i % 4 !== 0) this.bassPluck(t, root);
      if (s.bass === 'acid') { const a = s.acid[i % 16]; if (a.on) this.acidNote(t, this.deg(cd + a.d) - 24 + 12 * a.oct, a.slide, a.acc); }
      if (s.bass === 'wobble' && i % 8 === 0) this.wobble(t, root, this.sd * Math.min(8, L - i), s.wobRate * this.bpm / 120);
      if (s.bass === 'drone' && i === 0 && this.sectionBar % 2 === 0) this.drone(t, root + 12, this.sd * L * 2);
      if (s.bass === 'sub' && i === 0) this.sub(t, root + 12, this.sd * L * 0.9);
      if (s.bass === 'dubline' && s.dubline[i]) this.sub(t, this.deg(cd + s.dubNotes[i]) - 12, this.sd * 3);
    }

    // leads
    this.lead(s.lead, s, i, t, gs, cd, s.rate, 1);
    if (s.lead2) this.lead(s.lead2, s, i, t, gs + 3, cd + 2, s.rate * 2, 0.6);

    this.paintNotes(i, t, cd);
  }
  // your painting hand sings
  paintNotes(i, t, cd) {
    for (const hand of ['left', 'right']) {
      const p = this.paint[hand];
      if (p && i % 2 === 0) {
        const d = Math.round(Math.max(0, Math.min(14, (p.y - 0.7) * 7)));
        this.bell(t, this.deg(cd + d) + 12, 0.08, 3.5, Math.max(-1, Math.min(1, p.x * 0.6)));
      }
    }
  }
  // The reality level: sea, wind and gulls, then sounds that shouldn't be there
  playReality(i, t, gs, cd) {
    const b = this.bend, rnd = Math.random();
    if (b < 0.45 && rnd < 0.012) this.gull(t, b);
    const detune = () => (Math.random() - 0.5) * b * 1.4;   // notes slide out of tune as reality bends
    if (b > 0.18 && rnd < 0.03 + b * 0.05) this.glass(t, this.prevLead, this.deg(cd + Math.floor(this.r(0, 9))) + 12 + detune(), this.sd * 6, 0.05 + 0.04 * b);
    if (b > 0.3 && i === 0 && this.sectionBar % 2 === 1 && Math.random() < 0.6) this.reverseSwell(t, this.sd * 12, this.deg(cd + 4) + detune());
    if (b > 0.42 && rnd > 0.97) this.bell(t, this.deg(cd + Math.floor(this.r(4, 14))) + 12 + detune(), 0.06, this.pick([2.76, 3.5, 7.11]));
    if (b > 0.55 && i === 0 && this.sectionBar % 2 === 0) this.choir(t, this.deg(cd) - 12 + detune(), this.sd * 14, this.pick(['o', 'u', 'a']), this.pick(['i', 'e']), 0.12 * b);
    if (b > 0.68 && (i === 0 || i === 3)) this.kick(t, 0.25 + 0.5 * (b - 0.68) / 0.32);    // a heartbeat creeps in
    if (b > 0.8 && i % 4 === 2) this.handDrum(t, 0.1);
    if (b > 0.86 && Math.random() < 0.4) this.grain(t, this.deg(cd + Math.floor(this.r(7, 20))) + 12 + detune(), 0.04);
  }
  gull(t, b) {
    const c = this.ctx;
    for (let k = 0; k < 2 + Math.floor(Math.random() * 3); k++) {
      const tt = t + k * this.r(0.18, 0.3), o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(), f = c.createBiquadFilter();
      o.type = 'sawtooth'; f.type = 'bandpass'; f.frequency.value = 2200; f.Q.value = 3;
      const top = this.r(1300, 1700) * (1 + b * this.r(-0.4, 0.6));
      o.frequency.setValueAtTime(top * 0.8, tt); o.frequency.linearRampToValueAtTime(top, tt + 0.05); o.frequency.exponentialRampToValueAtTime(top * 0.62, tt + 0.22);
      p.pan.value = this.r(-0.9, 0.9); this.env(g, tt, 0.05, 0.02, 0.22);
      o.connect(f).connect(g).connect(p); p.connect(this.bus); p.connect(this.rev); o.start(tt); o.stop(tt + 0.3);
    }
  }
  // the world caving in: everything sucked down a drain, then a crash as the new world appears
  collapseSound(dur) {
    if (!this.ctx) return; const t = this.now(), c = this.ctx;
    this.mf.frequency.cancelScheduledValues(t);
    this.mf.frequency.setValueAtTime(18000, t); this.mf.frequency.exponentialRampToValueAtTime(180, t + dur);
    this.mf.frequency.setValueAtTime(18000, t + dur + 0.02);
    this.wDepth.gain.setTargetAtTime(0.008, t, dur * 0.3); this.wDepth.gain.setTargetAtTime(0.0005, t + dur, 0.5);
    const s = c.createBufferSource(), hf = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; s.loop = true; hf.type = 'highpass'; hf.frequency.value = 3000;
    g.gain.setValueAtTime(0.0005, t); g.gain.exponentialRampToValueAtTime(0.35, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + 0.02);
    s.connect(hf).connect(g); g.connect(this.mixIn); g.connect(this.rev); s.start(t); s.stop(t + dur + 0.05);
    [1, 1.5, 2.01].forEach(m => {
      const o = c.createOscillator(), og = c.createGain(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(mtof(this.root + 24) * m, t); o.frequency.exponentialRampToValueAtTime(30 * m, t + dur);
      og.gain.setValueAtTime(0, t); og.gain.linearRampToValueAtTime(0.06, t + dur * 0.8); og.gain.linearRampToValueAtTime(0, t + dur);
      o.connect(og); og.connect(this.mixIn); og.connect(this.rev); o.start(t); o.stop(t + dur + 0.05);
    });
    const te = t + dur;
    const boom = c.createOscillator(), bg = c.createGain();
    boom.frequency.setValueAtTime(90, te); boom.frequency.exponentialRampToValueAtTime(24, te + 2.2);
    this.env(bg, te, 0.55, 0.005, 2.4); boom.connect(bg).connect(this.mixIn); boom.start(te); boom.stop(te + 2.6);
    const cr = c.createBufferSource(), cf = c.createBiquadFilter(), cg = c.createGain();
    cr.buffer = this.noise; cf.type = 'highpass'; cf.frequency.value = 1500;
    this.env(cg, te, 0.3, 0.002, 2.5); cr.connect(cf).connect(cg); cg.connect(this.mixIn); cg.connect(this.rev); cr.start(te); cr.stop(te + 2);
    this.gong(te, 0.3);
  }
  drums(s, i, t, gs) {
    const e = this.energy, L = s.barLen, prog = this.sectionProgress;
    if (!s.kit) return;
    if (s.kind === 'build') { const every = prog > 0.75 ? 1 : prog > 0.5 ? 2 : 4; if (i % every === 0) this.snare(t, 0.1 + 0.3 * prog, 1 + prog); }
    if (s.kind === 'break') { if (s.hands[i] && Math.random() < 0.5) this.handDrum(t, 0.08); return; }
    if (s.kind === 'strange' && Math.random() < 0.35) return;
    switch (s.kit) {
      case 'four': case 'psy':
        if (e > 0.22 && i % 4 === 0) this.kick(t);
        if (s.kit === 'four' && e > 0.45 && (i === 4 || i === 12)) this.clap(t);
        if (e > 0.4 && i % 4 === 2) this.hat(t, 0.13, 0.11);
        if (s.kit === 'psy' && e > 0.6 && i % 2 === 1) this.hat(t, 0.03, 0.07);
        if (s.kit === 'psy' && i === L - 1 && this.sectionBar % 4 === 3) this.snare(t, 0.3, 1.3);
        if (s.perc[gs % s.percLen]) this.perc(s.percVoice, t);
        break;
      case 'dub':
        if (i === 0 || (s.dubKick2 && i === 10)) this.kick(t);
        if (i === 8) this.snare(t, 0.35, 0.8, true);
        if (s.hat[i] && e > 0.3) this.hat(t, 0.02, 0.05);
        if (s.perc[gs % s.percLen] && Math.random() < 0.4) this.perc('drip', t);
        break;
      case 'tribal':
        if (i === 0 || (L === 12 && i === 6)) this.kick(t);
        if (s.toms[i]) this.tom(t, s.tomP[i], 0.3);
        if (s.hands[i]) this.handDrum(t, 0.14);
        if (e > 0.35) this.shaker(t, i % 3 === 0 ? 0.08 : 0.035);
        break;
      case 'glitch':
        if (s.kick[i]) this.kick(t);
        if (s.snare[i]) this.snare(t, 0.3, this.r(0.8, 1.6), false, true);
        if (s.perc[gs % s.percLen]) this.perc('zap', t, true);
        if (s.stutter[i]) for (let k = 0; k < 4; k++) this.hat(t + k * this.sd / 4, 0.02, 0.09, true);
        break;
      case 'soft':
        if (i === 0) this.kick(t, 0.5);
        if (s.perc[gs % s.percLen]) this.perc('wood', t);
        if (i % 4 === 2) this.shaker(t, 0.04);
        break;
    }
  }
  lead(voice, s, i, t, gs, cd, rate, volMul) {
    const vol = (0.6 + 0.4 * this.energy) * volMul * 2.2;   // melodies sit forward in the mix
    if (voice === 'shimmer') { if (Math.random() < 0.45) this.grain(t, this.deg(cd + Math.floor(this.r(7, 20))) + 12, 0.035 * vol); return; }
    if (voice === 'skank') { if (i % 4 === 2) this.stab(t, cd, 0.12 * vol); return; }
    if (voice === 'gamelan') {
      const m = s.motif[Math.floor(gs / 2) % s.motif.length];
      const midi = this.deg(cd + m.d + (gs % 2 ? 2 : 0)) + 12;
      this.bell(t, midi, 0.07 * vol, 2.76, gs % 2 ? 0.5 : -0.5);
      if (i === 0 && this.sectionBar % 4 === 0) this.gong(t, 0.18);
      return;
    }
    if (gs % rate !== 0) return;
    const idx = Math.floor(gs / rate) % s.motif.length, m = s.motif[idx];
    if (!m.on) return;
    const lift = this.sectionBar % 4 === 3 ? 2 : 0;
    const midi = this.deg(cd + m.d + lift) + 12;
    switch (voice) {
      case 'bells': this.bell(t, midi, 0.09 * vol, s.ratio); break;
      case 'choir': if (idx % 2 === 0) this.choir(t, midi - 12, this.sd * rate * 3, m.v, this.pick(VOWEL_KEYS), 0.16 * vol); break;
      case 'chant': this.choir(t, midi - 24, this.sd * rate * 0.8, m.v, m.v, 0.2 * vol); break;
      case 'glitchvox': {
        const reps = Math.random() < 0.3 ? 4 : 1;
        for (let k = 0; k < reps; k++) this.choir(t + k * this.sd / 2, midi - 12, this.sd * 0.4, this.pick(VOWEL_KEYS), m.v, 0.15 * vol, true);
        break;
      }
      case 'glass': this.glass(t, this.prevLead, midi, this.sd * rate * 2, 0.07 * vol); break;
      case 'metal': if (idx % 2 === 0) this.metal(t, midi - 12, this.sd * rate * 4, 0.07 * vol); break;
      case 'chirp': this.chirp(t); if (idx % 3 === 0) this.bell(t, midi, 0.05, s.ratio); break;
      default: this.pluck(t, midi, 0.07 * vol);
    }
    this.prevLead = midi;
  }
  kickAge() {
    if (!this.ctx) return 99;
    const now = this.ctx.currentTime; let last = -99;
    for (const k of this.kicks) if (k <= now) last = k;
    return now - last;
  }

  // ------------------------------------------------------------ instruments
  env(g, t, peak, a, d) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0008, t + a + d); }
  noiseSrc(t, dur) { const s = this.ctx.createBufferSource(); s.buffer = this.noise; s.start(t, Math.random() * 1.5, dur + 0.05); return s; }
  dest(glitchy) { return glitchy ? this.gbus : this.bus; }
  kick(t, vol = 1) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(55, t + 0.06); o.frequency.exponentialRampToValueAtTime(45, t + 0.3);
    this.env(g, t, vol * 0.8, 0.001, 0.38); o.connect(g).connect(this.bus); o.start(t); o.stop(t + 0.45);
    // a short click so the kick cuts through on small speakers
    const f = c.createBiquadFilter(), cg = c.createGain(); f.type = 'highpass'; f.frequency.value = 2500;
    this.env(cg, t, 0.22 * vol, 0.0005, 0.012); this.noiseSrc(t, 0.02).connect(f).connect(cg).connect(this.bus);
    // duck the sub and pad under the kick
    const d = this.duck.gain, depth = 1 - 0.7 * Math.min(1, vol);
    d.cancelScheduledValues(t); d.setValueAtTime(1, t); d.linearRampToValueAtTime(depth, t + 0.008); d.setTargetAtTime(1, t + 0.03, 0.09);
    this.kicks.push(t);
  }
  tom(t, f, vol) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(f * 1.7, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.12);
    this.env(g, t, vol, 0.002, 0.28); o.connect(g); g.connect(this.bus); g.connect(this.rev); o.start(t); o.stop(t + 0.35);
    if (f < 100) this.kicks.push(t);
  }
  handDrum(t, vol) {
    const c = this.ctx, f = c.createBiquadFilter(), g = c.createGain(), o = c.createOscillator(), og = c.createGain(), p = c.createStereoPanner();
    p.pan.value = this.r(-0.6, 0.6); p.connect(this.bus);
    f.type = 'bandpass'; f.frequency.value = this.r(700, 1300); f.Q.value = 3;
    this.env(g, t, vol, 0.001, 0.05); this.noiseSrc(t, 0.08).connect(f).connect(g).connect(p);
    o.frequency.setValueAtTime(this.r(280, 380), t); o.frequency.exponentialRampToValueAtTime(180, t + 0.08);
    this.env(og, t, vol * 1.2, 0.001, 0.09); o.connect(og).connect(p); o.start(t); o.stop(t + 0.12);
  }
  shaker(t, vol) {
    const c = this.ctx, f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'highpass'; f.frequency.value = 6000;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.06);
    this.noiseSrc(t, 0.07).connect(f).connect(g).connect(this.bus);
  }
  clap(t) {
    const c = this.ctx, f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = 0.9;
    this.env(g, t, 0.4, 0.002, 0.16); this.noiseSrc(t, 0.25).connect(f).connect(g); g.connect(this.bus); g.connect(this.rev);
  }
  snare(t, vol, pitch, throwDelay, glitchy) {
    const c = this.ctx, f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'bandpass'; f.frequency.value = 1800 * pitch; f.Q.value = 1.2;
    this.env(g, t, vol, 0.001, 0.1); this.noiseSrc(t, 0.14).connect(f).connect(g);
    g.connect(this.dest(glitchy)); g.connect(this.rev);
    if (throwDelay) g.connect(this.dsend);
  }
  hat(t, dur, vol, glitchy) {
    const c = this.ctx, f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner();
    f.type = 'highpass'; f.frequency.value = 7500; p.pan.value = this.r(-0.4, 0.4);
    this.env(g, t, vol, 0.001, dur); this.noiseSrc(t, dur).connect(f).connect(g).connect(p).connect(this.dest(glitchy));
  }
  perc(voice, t, glitchy) {
    const c = this.ctx, g = c.createGain(), p = c.createStereoPanner();
    p.pan.value = this.r(-0.8, 0.8); g.connect(p); p.connect(this.dest(glitchy)); p.connect(this.dsend);
    if (voice === 'tick') {
      const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 9000;
      this.env(g, t, 0.15, 0.001, 0.015); this.noiseSrc(t, 0.03).connect(f).connect(g);
    } else if (voice === 'wood') {
      const o = c.createOscillator(); o.frequency.value = this.pick([620, 830, 990, 1240]);
      this.env(g, t, 0.16, 0.001, 0.05); o.connect(g); o.start(t); o.stop(t + 0.1);
    } else if (voice === 'zap') {
      const o = c.createOscillator(); o.type = 'square';
      o.frequency.setValueAtTime(this.r(1200, 2400), t); o.frequency.exponentialRampToValueAtTime(70, t + 0.07);
      this.env(g, t, 0.05, 0.001, 0.07); o.connect(g); o.start(t); o.stop(t + 0.1);
    } else {
      const o = c.createOscillator();
      o.frequency.setValueAtTime(this.r(500, 800), t); o.frequency.exponentialRampToValueAtTime(this.r(1600, 2600), t + 0.07);
      this.env(g, t, 0.12, 0.002, 0.09); o.connect(g); g.connect(this.rev); o.start(t); o.stop(t + 0.12);
    }
  }
  bassPluck(t, midi) {
    const c = this.ctx, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    o.type = 'sawtooth'; o.frequency.value = mtof(midi);
    f.type = 'lowpass'; f.Q.value = 7; f.frequency.setValueAtTime(400 + 2400 * this.energy, t); f.frequency.exponentialRampToValueAtTime(160, t + 0.09);
    this.env(g, t, 0.17, 0.003, 0.11); o.connect(f).connect(g).connect(this.bus); o.start(t); o.stop(t + 0.16);
  }
  acidNote(t, midi, slide, acc) {
    const a = this.acid, f = mtof(midi), sd = this.sd;
    // (every change glides from wherever the sound is right now: an instant jump of this sharp filter clicked,
    // and a run of clicks came across as static)
    const hold = p => (p.cancelAndHoldAtTime ? p.cancelAndHoldAtTime(t) : p.cancelScheduledValues(t));
    hold(a.o.frequency);
    if (slide) a.o.frequency.setTargetAtTime(f, t, 0.035); else a.o.frequency.setTargetAtTime(f, t, 0.002);
    hold(a.f.frequency);
    a.f.frequency.setTargetAtTime(250 + (acc ? 3200 : 1400) * (0.4 + this.energy * 0.6), t, 0.003);
    a.f.frequency.setTargetAtTime(220, t + 0.012, acc ? 0.12 : 0.06);
    hold(a.g.gain);
    a.g.gain.setTargetAtTime(acc ? 0.15 : 0.1, t, 0.004);
    a.g.gain.setTargetAtTime(0, t + sd * (slide ? 0.98 : 0.7), 0.02);
  }
  wobble(t, midi, dur, rate) {
    const c = this.ctx, o1 = c.createOscillator(), o2 = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    o1.type = 'sawtooth'; o2.type = 'square'; o1.frequency.value = mtof(midi); o2.frequency.value = mtof(midi) * 1.004;
    f.type = 'lowpass'; f.Q.value = 9; f.frequency.value = 350;
    const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = rate; lg.gain.value = 900;
    l.connect(lg).connect(f.frequency);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.11, t + 0.02); g.gain.setValueAtTime(0.11, t + dur - 0.05); g.gain.linearRampToValueAtTime(0, t + dur);
    o1.connect(f); o2.connect(f); f.connect(g).connect(this.bus);
    for (const o of [o1, o2, l]) { o.start(t); o.stop(t + dur + 0.05); }
  }
  drone(t, midi, dur) {
    const c = this.ctx, o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain();
    o.frequency.value = mtof(midi); o2.type = 'triangle'; o2.frequency.value = mtof(midi + 7.02);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.09, t + dur * 0.3); g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g); o2.connect(g); g.connect(this.bus); g.connect(this.rev);
    for (const x of [o, o2]) { x.start(t); x.stop(t + dur + 0.05); }
  }
  sub(t, midi, dur) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), sh = c.createWaveShaper();
    const cv = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 127.5 - 1; cv[i] = Math.tanh(x * 2.2); } sh.curve = cv;
    o.frequency.setValueAtTime(mtof(midi) * 1.5, t); o.frequency.exponentialRampToValueAtTime(mtof(midi), t + 0.06);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.13, t + 0.005); g.gain.setTargetAtTime(0, t + dur * 0.7, dur * 0.15);
    o.connect(sh).connect(g).connect(this.bus); o.start(t); o.stop(t + dur + 0.4);
  }
  bell(t, midi, vol, ratio, pan) {
    const c = this.ctx, car = c.createOscillator(), mod = c.createOscillator(), mg = c.createGain(), g = c.createGain(), p = c.createStereoPanner();
    const f = mtof(midi);
    car.frequency.value = f; mod.frequency.value = f * ratio;
    mg.gain.setValueAtTime(f * ratio * 1.8, t); mg.gain.exponentialRampToValueAtTime(f * 0.05, t + 1.6);
    mod.connect(mg).connect(car.frequency);
    p.pan.value = pan ?? this.r(-0.7, 0.7);
    this.env(g, t, vol, 0.002, 2.4);
    car.connect(g).connect(p); p.connect(this.bus); p.connect(this.rev); p.connect(this.dsend);
    car.start(t); mod.start(t); car.stop(t + 2.6); mod.stop(t + 2.6);
  }
  metal(t, midi, dur, vol) {
    const c = this.ctx, car = c.createOscillator(), mod = c.createOscillator(), mg = c.createGain(), g = c.createGain(), p = c.createStereoPanner();
    const f = mtof(midi);
    car.frequency.value = f; mod.frequency.value = f * 3.17; mg.gain.value = f * 0.9;
    const vib = c.createOscillator(), vg = c.createGain(); vib.frequency.value = 0.3 + Math.random(); vg.gain.value = f * 0.5;
    vib.connect(vg).connect(mg.gain);
    mod.connect(mg).connect(car.frequency); p.pan.value = this.r(-0.7, 0.7);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.4); g.gain.linearRampToValueAtTime(0, t + dur + 1);
    car.connect(g).connect(p); p.connect(this.bus); p.connect(this.rev);
    for (const o of [car, mod, vib]) { o.start(t); o.stop(t + dur + 1.1); }
  }
  grain(t, midi, vol) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner();
    o.frequency.value = mtof(midi); p.pan.value = this.r(-1, 1);
    this.env(g, t, vol, 0.01, 0.25); o.connect(g).connect(p); p.connect(this.rev); p.connect(this.dsend); p.connect(this.bus);
    o.start(t); o.stop(t + 0.3);
  }
  stab(t, cd, vol) {
    const c = this.ctx, f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'bandpass'; f.frequency.value = 1100; f.Q.value = 1.5;
    this.env(g, t, vol, 0.002, 0.12); f.connect(g); g.connect(this.bus); g.connect(this.dsend); g.connect(this.dsend);
    [0, 2, 4].forEach(k => { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(this.deg(cd + k)); o.connect(f); o.start(t); o.stop(t + 0.2); });
  }
  choir(t, midi, dur, v1, v2, vol, glitchy) {
    const c = this.ctx, g = c.createGain(), mix = c.createGain();
    const oscs = [-10, 0, 11].map(det => {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(midi); o.detune.value = det;
      const vib = c.createOscillator(), vg = c.createGain(); vib.frequency.value = 5 + Math.random(); vg.gain.value = 9;
      vib.connect(vg).connect(o.detune); vib.start(t); vib.stop(t + dur + 0.8);
      o.connect(mix); return o;
    });
    VOWELS[v1].forEach((fr, k) => {
      const bp = c.createBiquadFilter(), bg = c.createGain();
      bp.type = 'bandpass'; bp.Q.value = 9 + k * 3;
      bp.frequency.setValueAtTime(fr, t); bp.frequency.exponentialRampToValueAtTime(VOWELS[v2][k], t + Math.max(0.05, dur));
      bg.gain.value = [1, 0.55, 0.3][k];
      mix.connect(bp).connect(bg).connect(g);
    });
    const a = Math.min(0.25, dur * 0.3);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + a); g.gain.setValueAtTime(vol, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + (glitchy ? 0.03 : 0.6));
    g.connect(this.dest(glitchy)); g.connect(this.rev);
    for (const o of oscs) { o.start(t); o.stop(t + dur + 0.8); }
  }
  glass(t, fromMidi, midi, dur, vol) {
    const c = this.ctx, o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner();
    o.frequency.setValueAtTime(mtof(fromMidi), t); o.frequency.exponentialRampToValueAtTime(mtof(midi), t + dur * 0.35);
    o2.frequency.setValueAtTime(mtof(fromMidi) * 2.01, t); o2.frequency.exponentialRampToValueAtTime(mtof(midi) * 2.01, t + dur * 0.35);
    const g2 = c.createGain(); g2.gain.value = 0.3; o2.connect(g2).connect(g);
    p.pan.value = this.r(-0.6, 0.6);
    this.env(g, t, vol, 0.03, dur + 0.6); o.connect(g).connect(p); p.connect(this.bus); p.connect(this.rev); p.connect(this.dsend);
    o.start(t); o2.start(t); o.stop(t + dur + 0.8); o2.stop(t + dur + 0.8);
  }
  chirp(t) {
    const c = this.ctx;
    for (let k = 0; k < 3; k++) {
      const tt = t + k * this.r(0.03, 0.08), o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner();
      o.frequency.setValueAtTime(this.r(1500, 3000), tt); o.frequency.exponentialRampToValueAtTime(this.r(3500, 6500), tt + 0.03);
      o.frequency.exponentialRampToValueAtTime(this.r(900, 1800), tt + 0.07);
      p.pan.value = this.r(-1, 1); this.env(g, tt, 0.05, 0.002, 0.07);
      o.connect(g).connect(p); p.connect(this.bus); p.connect(this.rev); o.start(tt); o.stop(tt + 0.1);
    }
  }
  pluck(t, midi, vol) {
    const c = this.ctx, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner();
    o.type = 'triangle'; o.frequency.value = mtof(midi); p.pan.value = this.r(-0.5, 0.5);
    f.type = 'lowpass'; f.frequency.setValueAtTime(3200, t); f.frequency.exponentialRampToValueAtTime(500, t + 0.25);
    this.env(g, t, vol, 0.004, 0.3); o.connect(f).connect(g).connect(p);
    p.connect(this.bus); p.connect(this.dsend); p.connect(this.rev); o.start(t); o.stop(t + 0.4);
  }
  riser(t, dur) {
    const c = this.ctx, f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'bandpass'; f.Q.value = 4; f.frequency.setValueAtTime(200, t); f.frequency.exponentialRampToValueAtTime(8000, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.2, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + 0.05);
    const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; s.connect(f).connect(g); g.connect(this.bus);
    s.start(t); s.stop(t + dur + 0.1);
    [0, 12, 24].forEach(o => {
      const os = c.createOscillator(), og = c.createGain();
      os.frequency.setValueAtTime(mtof(this.root - 12 + o), t); os.frequency.exponentialRampToValueAtTime(mtof(this.root + o + 12), t + dur);
      og.gain.setValueAtTime(0, t); og.gain.linearRampToValueAtTime(0.03, t + dur); og.gain.linearRampToValueAtTime(0, t + dur + 0.05);
      os.connect(og); og.connect(this.bus); og.connect(this.rev); os.start(t); os.stop(t + dur + 0.1);
    });
  }
  reverseSwell(t, dur, midi) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.value = mtof(midi); f.type = 'lowpass'; f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(5000, t + dur);
    g.gain.setValueAtTime(0.0005, t); g.gain.exponentialRampToValueAtTime(0.12, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + 0.03);
    o.connect(f).connect(g); g.connect(this.bus); g.connect(this.rev); o.start(t); o.stop(t + dur + 0.1);
  }
  gong(t, vol = 0.35) {
    const c = this.ctx, f = mtof(this.root - 12);
    const car = c.createOscillator(), mod = c.createOscillator(), mg = c.createGain(), g = c.createGain();
    car.frequency.value = f; mod.frequency.value = f * 1.414;
    mg.gain.setValueAtTime(f * 6, t); mg.gain.exponentialRampToValueAtTime(f * 0.2, t + 4);
    mod.connect(mg).connect(car.frequency);
    this.env(g, t, vol, 0.005, 4.5); car.connect(g); g.connect(this.bus); g.connect(this.rev);
    for (const o of [car, mod]) { o.start(t); o.stop(t + 5); }
  }

  // ------------------------------------------------- sounds for your powers
  now() { return this.ctx ? this.ctx.currentTime + 0.01 : 0; }
  shockSound() {
    if (!this.ctx) return; const t = this.now(), c = this.ctx;
    this.gong(t);
    const sub = c.createOscillator(), sg = c.createGain();
    sub.frequency.setValueAtTime(90, t); sub.frequency.exponentialRampToValueAtTime(30, t + 1.2);
    this.env(sg, t, 0.7, 0.003, 1.4); sub.connect(sg).connect(this.bus); sub.start(t); sub.stop(t + 1.5);
  }
  mutateSound() {
    if (!this.ctx) return; const t = this.now();
    this.reverseSwell(t, 1.1, this.deg(4) + 12);
    [0, 2, 4, 7].forEach((d, k) => this.bell(t + 1.1 + k * 0.06, this.deg(d) + 24, 0.06, this.pick([1.41, 3.5, 7.11])));
  }
  kaleidoSound(n) { if (!this.ctx) return; const t = this.now(); for (let k = 0; k < Math.max(3, n); k++) this.bell(t + k * 0.05, this.deg(k * 2) + 12, 0.05, 2.0); }
  meltSound(on) { if (!this.ctx) return; this.glass(this.now(), this.root + (on ? 24 : 0), this.root + (on ? 0 : 24), 1.2, 0.12); this.setMelt(on ? 1 : 0); }
  // the beach's big moments
  realityBeat(kind) {
    if (!this.ctx) return; const t = this.now();
    if (kind === 'swell') { this.riser(t, 5.5); this.drone(t, this.root - 24, 7); }
    if (kind === 'lift') { this.sub(t, this.root - 24, 2.5); this.gong(t, 0.3); this.choir(t + 0.1, this.deg(0), 4, 'o', 'a', 0.1); }
    if (kind === 'columns') {
      this.gong(t, 0.35);
      for (let k = 0; k < 6; k++) this.reverseSwell(t + k * 0.45, 0.6, this.deg(k * 2) + 12);
      this.choir(t + 0.3, this.deg(4), 5, 'a', 'i', 0.1);
    }
    if (kind === 'cracks') {
      for (let k = 0; k < 7; k++) this.metal(t + k * 0.13 + Math.random() * 0.05, this.deg(Math.floor(this.r(5, 16))) + 12, 1.2, 0.05);
      this.glass(t, this.root + 36, this.root + 12, 2.5, 0.1);
    }
  }
  summonSound() { if (this.ctx) this.chirp(this.now()); }
  invertSound() { if (this.ctx) this.reverseSwell(this.now(), 0.8, this.deg(6) + 12); }
  slow(on) {
    this.slowed = on; if (!this.ctx) return;
    this.mf.frequency.setTargetAtTime(on ? 700 : 18000, this.ctx.currentTime, on ? 0.6 : 0.4);
    this.applyWarble();
  }
  // the portal coming at you: air rushing in, rising, for the last second and a half before you go through
  portalApproach(dur = 1.6) {
    if (!this.ctx) return; const t = this.now(), c = this.ctx;
    for (const pan of [-0.6, 0.6]) {
      const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner();
      s.buffer = this.noise; s.loop = true; s.playbackRate.value = pan < 0 ? 0.9 : 1.1;
      f.type = 'bandpass'; f.Q.value = 1.3; f.frequency.setValueAtTime(160, t); f.frequency.exponentialRampToValueAtTime(2600, t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.32, t + dur); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.12);
      p.pan.value = pan; s.connect(f).connect(g).connect(p); p.connect(this.mixIn); p.connect(this.rev);
      s.start(t, Math.random()); s.stop(t + dur + 0.2);
    }
    const o = c.createOscillator(), og = c.createGain();   // the low pull
    o.frequency.setValueAtTime(34, t); o.frequency.exponentialRampToValueAtTime(70, t + dur);
    og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(0.45, t + dur); og.gain.linearRampToValueAtTime(0.0001, t + dur + 0.1);
    o.connect(og).connect(this.mixIn); o.start(t); o.stop(t + dur + 0.15);
  }
  // through: a deep boom you feel, and the rush of air sweeping past and away behind you
  portalCross() {
    if (!this.ctx) return; const t = this.now(), c = this.ctx;
    this.mf.frequency.cancelScheduledValues(t); this.mf.frequency.setTargetAtTime(380, t, 0.03); this.mf.frequency.setTargetAtTime(this.slowed ? 700 : 18000, t + 0.35, 0.35);
    // boom: a falling sub with a little grit so the headset's own speakers carry it too
    const sh = c.createWaveShaper(), cv = new Float32Array(512);
    for (let i = 0; i < 512; i++) { const x = i / 255.5 - 1; cv[i] = Math.tanh(x * 2.5); } sh.curve = cv;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 320;
    const bg = c.createGain(); bg.gain.setValueAtTime(0.0001, t); bg.gain.linearRampToValueAtTime(0.95, t + 0.02); bg.gain.exponentialRampToValueAtTime(0.0008, t + 2.4);
    for (const [type, f0, f1, lvl] of [['sine', 62, 27, 1], ['triangle', 124, 54, 0.35]]) {
      const o = c.createOscillator(), og = c.createGain(); o.type = type; og.gain.value = lvl;
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + 1.8);
      o.connect(og).connect(sh); o.start(t); o.stop(t + 2.5);
    }
    sh.connect(lp).connect(bg).connect(this.mixIn);
    // the rush past: bright to dark, sweeping from in front of you round to behind
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner();
    s.buffer = this.noise; s.loop = true;
    f.type = 'lowpass'; f.Q.value = 0.9; f.frequency.setValueAtTime(7000, t); f.frequency.exponentialRampToValueAtTime(260, t + 1.4);
    g.gain.setValueAtTime(0.42, t); g.gain.exponentialRampToValueAtTime(0.0008, t + 1.6);
    p.pan.setValueAtTime(-0.5, t); p.pan.linearRampToValueAtTime(0.6, t + 1.2);
    s.connect(f).connect(g).connect(p); p.connect(this.mixIn); p.connect(this.rev); s.start(t, Math.random()); s.stop(t + 1.7);
    this.gong(t + 0.05, 0.22);
  }
  // Y: time slows (a tape winding down) / speeds back up
  slowSound(on) {
    if (!this.ctx) return; const t = this.now(), c = this.ctx;
    const o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
    o.type = 'sawtooth'; f.type = 'lowpass'; f.frequency.value = 900;
    o.frequency.setValueAtTime(on ? 330 : 55, t); o.frequency.exponentialRampToValueAtTime(on ? 45 : 330, t + 0.9);
    this.env(g, t, 0.12, 0.02, 0.95); o.connect(f).connect(g); g.connect(this.mixIn); g.connect(this.rev); o.start(t); o.stop(t + 1.1);
    this.reverseSwell(t, 0.7, this.deg(on ? 0 : 7) + 12);
  }
}
