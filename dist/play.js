// VIPERMIX gameplay: the design prototype's playable game (track, notes, judging, cheers, Fever, chase),
// playing the game's real songs. Ported from design/vipermix-prototype.html. The page around it (screens,
// navigation, data) is shell.js; it passes in what the game needs as `env`.
export function createGame(env) {
  var rootEl = env.rootEl, swapLayer = env.swapLayer, T = env.T, TOUCH = env.TOUCH, REDUCED = env.REDUCED;
  var mount = env.mount, DEFS = env.DEFS, P_MAP = env.P_MAP, fitFrame = env.fitFrame;
  var keymap = env.keys();

  var G = { active: false };
  var layer = null, box = null, cv = null, cx = null, sc = null, sx = null, L = null, dpr = 1, portraitMode = false;
  var actx = null, master = null, noiseBuf = null, useAudio = false, t0 = 0, outLat = 0, perfStart = 0, pausedAt = 0, pauseOffset = 0, soundOn = true;
  var cfg = null, D = null, notes = [], events = [], evIdx = 0, schedId = 0, raf = 0, beat = 0.5, songLen = 40, climaxT = 1e9, endT = 40;
  var st = null, pb = 0, particles = [], rings = [], beams = [], ghosts = [], padHit = [0, 0, 0, 0], lastSpark = 0, pops = [null, null, null, null], flash = [0, 0, 0, 0], pressed = [0, 0, 0, 0], holdBy = [null, null, null, null];
  var unit = 1, leadState = 0, lastFlip = 0;
  var cheer = null, climaxShown = false, paused = false, ended = false, nIdx = 0, drawStart = 0, overlay = null, ptrLane = {}, grace = 0, lastFrame = 0, comboBump = 0, failAt = 0, fadeAt = 0;
  var DIFF = {
    chill: { label: T('轻松'), A: 2.0, win: [0.09, 0.16, 0.24], lose: 0, gain: 0 },
    normal: { label: T('普通'), A: 1.6, win: [0.09, 0.16, 0.24], lose: 2, gain: 1.6 },
    expert: { label: T('高手'), A: 1.25, win: [0.06, 0.11, 0.17], lose: 5, gain: 1.2 },
    // CHALLENGE · PIANO (Beethoven, the whole score): the tightest timing.
    challenge: { label: T('挑战'), A: 1.25, win: [0.045, 0.075, 0.1], lose: 5, gain: 1.2 }
  };
  // The level and judgement words in the language of now: it can be switched after the page opened.
  var LABELS = { chill: '轻松', normal: '普通', expert: '高手', challenge: '挑战' }, JUDGE = ['完美', '出色', '不错', '错过'];
  function relabel(){ for (var k in LABELS) DIFF[k].label = T(LABELS[k]); JUDGE.forEach(function(zh, i){ JT[i][0] = T(zh); }); }
  G.relabel = function(){ relabel(); if (G.active && (paused || ended)) render(now()); };
  // the system face everywhere (SF Pro on Apple devices); canvas text has no tabular figures, so numbers
  // that tick (score, timer) use the rounded system face's digits, which are close to fixed width already
  var F_UI = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Noto Sans SC", "Microsoft YaHei", system-ui, sans-serif';
  var F_DISP = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "PingFang SC", system-ui, sans-serif';
  var F_MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

  function rng(seed){ var s = (seed >>> 0) || 1; return function(){ s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
  function hash(str){ var h = 2166136261; for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function pad7(n){ return String(Math.max(0, Math.round(n))).padStart(7, '0'); }
  function mmss(t){ t = Math.max(0, Math.floor(t)); return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); }
  function keyCodes(label){
    var map = { '<': ['Comma'], '>': ['Period'], '←': ['ArrowLeft'], '→': ['ArrowRight'], '↑': ['ArrowUp'], '↓': ['ArrowDown'], 'Space': ['Space'] };
    if (map[label]) return map[label];
    if (/^[A-Z]$/.test(label)) return ['Key' + label];
    if (/^[0-9]$/.test(label)) return ['Digit' + label];
    return [];
  }

  /* ---- audio ---- */
  function initAudio(){
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      if (!actx) {
        actx = new AC({ latencyHint: 'interactive' });
        var len = actx.sampleRate; noiseBuf = actx.createBuffer(1, len, actx.sampleRate);
        var d = noiseBuf.getChannelData(0); for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      if (actx.state !== 'running') actx.resume();
      master = actx.createGain(); master.gain.value = soundOn ? 0.6 : 0;
      var comp = actx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
      master.connect(comp); comp.connect(actx.destination); master._comp = comp;
      return true;
    } catch (e) { return false; }
  }
  function tone(type, f, t, dur, vol, att, rel){
    var o = actx.createOscillator(), g = actx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + (att || 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + (rel || 0.05));
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + (rel || 0.05) + 0.03);
  }
  function kick(t, v){ var o = actx.createOscillator(), g = actx.createGain(); o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.13); g.gain.setValueAtTime(v || 0.95, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3); o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.32); }
  function noise(t, dur, v, type, freq){ var s = actx.createBufferSource(); s.buffer = noiseBuf; var f = actx.createBiquadFilter(); f.type = type; f.frequency.value = freq; var g = actx.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.03); }
  function hat(t, v){ noise(t, 0.045, v || 0.08, 'highpass', 7500); }
  function clap(t){ noise(t, 0.16, 0.32, 'bandpass', 1700); tone('triangle', 185, t, 0.05, 0.12); }
  function bass(t, f, dur){ var o = actx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); var fl = actx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.setValueAtTime(720, t); fl.frequency.exponentialRampToValueAtTime(200, t + dur); var g = actx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.26, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(fl); fl.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.03); }
  function pad(t, fs, dur, v){ var fl = actx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 1300; var g = actx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.25); g.gain.setValueAtTime(v, t + Math.max(0.3, dur - 0.2)); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.3); fl.connect(g); g.connect(master); fs.forEach(function(f){ [-7, 7].forEach(function(det){ var o = actx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det; o.connect(fl); o.start(t); o.stop(t + dur + 0.35); }); }); }
  function pluck(t, f){ tone('triangle', f, t, 0.18, 0.15, 0.004, 0.14); tone('square', f * 2, t, 0.04, 0.025, 0.002, 0.05); }
  function lead(t, f, dur){ var o = actx.createOscillator(); o.type = 'triangle'; o.frequency.value = f; var g = actx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.14, t + 0.02); g.gain.setValueAtTime(0.14, t + dur * 0.85); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.15); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.2); }
  function click(t, f){ tone('sine', f, t, 0.03, 0.3, 0.002, 0.04); }
  function hitSound(perfect){ if (!useAudio || !soundOn || !master) return; try { var t = actx.currentTime; noise(t, 0.03, perfect ? 0.05 : 0.035, 'highpass', 4000); } catch (e) {} }
  function schedule(){
    if (!useAudio || paused || !master) return;
    var tn = actx.currentTime - t0;
    while (evIdx < events.length && events[evIdx].t < tn + 0.2) { var e = events[evIdx++]; if (e.t >= tn - 0.03) { try { e.f(t0 + e.t); } catch (err) {} } }
  }
  function now(){ var lat = env.latency() / 1000; if (useAudio) return audioTime() - t0 - outLat - lat; return ((paused ? pausedAt : performance.now()) - perfStart - pauseOffset) / 1000 - lat; }
  // The sound clock, smoothed. iPhones (and many Androids) move AudioContext.currentTime only once per
  // block of sound, every 10-40 ms, so notes drawn from it stutter and seem to drift off the beat
  // (client feedback "感觉节奏不是很对"). Between those steps the time runs on with performance.now().
  // Each step is the true time at that moment, so the clock leans on the largest gap between the two
  // clocks seen lately, gives up 2 ms a second of it (the clocks drift apart a little), and follows
  // the sound clock straight away when it stops or jumps (pause, a hiccup, the phone waking it).
  var ck = { off: 0, pn: -1, last: -1e9 };
  function audioTime(){
    var ct = actx.currentTime;
    if (actx.state !== 'running') { ck.pn = -1; return ct; }
    var pn = performance.now() / 1000, o = ct - pn;
    if (ck.pn < 0 || o > ck.off || o < ck.off - 0.08) { if (ck.pn < 0 || o < ck.off - 0.08) ck.last = -1e9; ck.off = o; }
    else ck.off = Math.max(o, ck.off - (pn - ck.pn) * 0.002);
    ck.pn = pn;
    var tm = Math.min(pn + ck.off, ct + 0.05);
    if (tm < ck.last) tm = ck.last;
    ck.last = tm; return tm;
  }

  /* ---- chart + music ---- */
  // Real songs (recordings, Beethoven, your own uploads) bring their audio and notes (c.real); the three
  // original tracks are composed here, music and notes together, as in the prototype.
  var song = null, srcNode = null, lead = 0, climaxEnd = 1e9, tapShift = 0, tapSamples = [];
  function build(c){
    if (!c.real) { song = null; buildSynth(c); climaxEnd = climaxT + 8 * 4 * beat; return; }
    song = c.real; beat = 60 / Math.max(60, Math.min(220, song.bpm || 120));
    // A count-in of four clicks, then the music; the first notes need time to travel down the track.
    lead = Math.max(4 * beat, D.A + 0.6);
    var ns = song.notes.map(function(n){ var o = { t: lead + n.time, lane: n.lane, type: n.type === 'hold' ? 'hold' : 'tap' }; if (o.type === 'hold') o.end = o.t + Math.max(0.25, n.duration || 0); return o; });
    ns.sort(function(a, b2){ return a.t - b2.t || a.lane - b2.lane; });
    for (var i = 0; i + 1 < ns.length; i++) { var a1 = ns[i], a2 = ns[i + 1]; if (a1.type === 'tap' && a2.type === 'tap' && !a1.pair && Math.abs(a2.t - a1.t) < 0.002 && a1.lane !== a2.lane) { a1.pair = a2; a2.pair = a1; } }
    var ev = [];
    for (var q = 0; q < 4; q++) (function(tt, hi){ ev.push({ t: tt, f: function(at){ click(at, hi ? 1320 : 880); } }); })(lead - (4 - q) * beat, q === 3);
    ev.push({ t: lead, f: function(at){ startMusic(at); } });
    ev.sort(function(a, b2){ return a.t - b2.t; });
    songLen = lead + song.length;
    climaxT = song.climax != null ? lead + song.climax : 1e9; climaxEnd = song.climaxEnd != null ? lead + song.climaxEnd : 1e9;
    var lastEnd = 0; ns.forEach(function(n){ lastEnd = Math.max(lastEnd, n.end || n.t); });
    endT = Math.max(lastEnd + 1.2, songLen + 0.2);
    notes = ns; events = ev;
  }
  function startMusic(at){
    if (!useAudio || !song || !song.buffer || !master) return;
    var s = actx.createBufferSource(), gn = actx.createGain(), len = Math.min(song.length, song.buffer.duration);
    s.buffer = song.buffer; s.connect(gn); gn.connect(master);
    if (song.fade) { gn.gain.setValueAtTime(1, Math.max(at, at + len - song.fade)); gn.gain.linearRampToValueAtTime(0.0001, at + len); }
    s.start(Math.max(at, actx.currentTime), Math.max(0, actx.currentTime - at), len + 0.05); srcNode = s;
  }
  function buildSynth(c){
    var bpm = Math.max(70, Math.min(180, c.bpm || 120)), b = 60 / bpm, bar = 4 * b;
    beat = b;
    var plan = ['count', 'intro', 'quiet', 'quiet', 'quiet', 'quiet', 'normal', 'normal', 'normal', 'normal', 'normal', 'normal', 'climax', 'climax', 'climax', 'climax', 'climax', 'climax', 'climax', 'climax', 'normal', 'normal', 'outro'];
    var r = rng(hash(c.song + '|' + c.diff));
    var d = c.diff;
    var STEP = { chill: { quiet: 4, normal: 2, climax: 1, outro: 4 }, normal: { quiet: 2, normal: 1, climax: 0.5, outro: 2 }, expert: { quiet: 1, normal: 0.5, climax: 0.5, outro: 1 } }[d];
    var scale = [220, 261.63, 293.66, 329.63, 392, 440, 523.25, 587.33, 659.25, 783.99, 880];
    var chords = [{ root: 110, pad: [220, 261.63, 329.63], off: 0 }, { root: 87.31, pad: [174.61, 220, 261.63], off: 1 }, { root: 130.81, pad: [261.63, 329.63, 392], off: 2 }, { root: 98, pad: [196, 246.94, 293.66], off: 1 }];
    var ns = [], ev = [], lane = Math.floor(r() * 4), lastT = -9, holdUntil = -1, holdLane = -1;
    function pickLane(avoid){
      var steps = [-1, 1, 1, -1, 2, -2, 1, -1, 0];
      var nl = lane + steps[Math.floor(r() * steps.length)];
      if (nl < 0) nl = 1; if (nl > 3) nl = 2;
      if (nl === lane && r() < 0.7) nl = (nl + 1 + Math.floor(r() * 3)) % 4;
      if (nl === avoid) nl = (nl + 1) % 4; if (nl === avoid) nl = (nl + 1) % 4;
      lane = nl; return nl;
    }
    function pitch(l, k){ return scale[Math.min(scale.length - 1, l + chords[k % 4].off + 2)]; }
    climaxT = 1e9;
    for (var k = 0; k < plan.length; k++) {
      var sec = plan[k], T = k * bar, ch = chords[k % 4];
      if (sec === 'count') { for (var q = 0; q < 4; q++) (function(tt, hi){ ev.push({ t: tt, f: function(at){ click(at, hi ? 1320 : 880); } }); })(T + q * b, q === 3); continue; }
      if (sec === 'climax' && climaxT > 1e8) climaxT = T;
      (function(fs, dur, v){ ev.push({ t: T, f: function(at){ pad(at, fs, dur, v); } }); })(ch.pad, bar, sec === 'climax' ? 0.03 : 0.045);
      var kicks = sec === 'climax' ? [0, 1, 2, 3] : sec === 'normal' ? [0, 2, 2.5] : sec === 'quiet' ? [0, 2.5] : [0, 2];
      kicks.forEach(function(p){ ev.push({ t: T + p * b, f: function(at){ kick(at); } }); });
      if (sec === 'normal' || sec === 'climax') [1, 3].forEach(function(p){ ev.push({ t: T + p * b, f: function(at){ clap(at); } }); });
      var hs = sec === 'climax' ? 0.25 : (sec === 'normal' || sec === 'intro') ? 0.5 : sec === 'quiet' ? 1 : 0;
      if (hs) for (var hp = 0; hp < 4 - 1e-6; hp += hs) (function(off){ ev.push({ t: T + hp * b, f: function(at){ hat(at, off ? 0.05 : 0.09); } }); })(hp % 1 !== 0);
      if (sec !== 'intro' && sec !== 'outro') { var bs = sec === 'climax' ? 0.5 : sec === 'normal' ? 1 : 2; for (var bp = 0; bp < 4 - 1e-6; bp += bs) (function(f, dd){ ev.push({ t: T + bp * b, f: function(at){ bass(at, f, dd); } }); })(ch.root * (sec === 'climax' && bp % 1 !== 0 ? 2 : 1), bs * b * 0.9); }
      if (sec === 'intro') continue;
      var step = STEP[sec] || 2;
      var holdHere = (sec === 'quiet' || sec === 'normal' || sec === 'outro') && k % 2 === 1;
      for (var p = 0; p < 4 - 1e-6; p += step) {
        var t = T + p * b;
        if (t < holdUntil - 1e-6 && d !== 'expert') continue;
        if (d === 'chill' && t - lastT < 0.5) continue;
        var avoid = t < holdUntil - 1e-6 ? holdLane : -1;
        if (holdHere && Math.abs(p - 2) < 1e-6) {
          var hl = pickLane(avoid), hlen = (sec === 'quiet' || d === 'chill') ? 2 : d === 'expert' ? 1 : 1.5;
          ns.push({ t: t, lane: hl, type: 'hold', end: t + hlen * b, pitch: pitch(hl, k) });
          holdUntil = t + hlen * b; holdLane = hl; lastT = t; continue;
        }
        var l = pickLane(avoid);
        var n1 = { t: t, lane: l, type: 'tap', pitch: pitch(l, k) }; ns.push(n1); lastT = t;
        var onBeat = Math.abs(p - Math.round(p)) < 1e-6;
        var dbl = (d === 'normal' && sec === 'climax' && (Math.abs(p) < 1e-6 || Math.abs(p - 2) < 1e-6)) || (d === 'expert' && ((sec === 'climax' && onBeat) || (sec === 'normal' && Math.abs(p) < 1e-6)));
        if (dbl) { var l2 = (l + 2) % 4; if (l2 === avoid) l2 = (l + 1) % 4; if (l2 === avoid || l2 === l) l2 = (l + 3) % 4; if (l2 !== l && l2 !== avoid) { var n2 = { t: t, lane: l2, type: 'tap', pitch: pitch(l2, k) }; ns.push(n2); n1.pair = n2; n2.pair = n1; } }
        if (d === 'expert' && sec === 'climax' && onBeat && r() < 0.35) { var l3 = (l + 1 + Math.floor(r() * 3)) % 4; if (l3 !== avoid) ns.push({ t: t + 0.25 * b, lane: l3, type: 'tap', pitch: pitch(l3, k) }); }
      }
    }
    ns.sort(function(a, b2){ return a.t - b2.t || a.lane - b2.lane; });
    ns.forEach(function(n){ if (n.type === 'hold') ev.push({ t: n.t, f: function(at){ lead(at, n.pitch, n.end - n.t); } }); else ev.push({ t: n.t, f: function(at){ pluck(at, n.pitch); } }); });
    songLen = plan.length * bar;
    ev.push({ t: songLen, f: function(at){ kick(at); pad(at, [220, 261.63, 329.63, 440], bar * 1.2, 0.05); } });
    ev.sort(function(a, b2){ return a.t - b2.t; });
    var lastEnd = 0; ns.forEach(function(n){ lastEnd = Math.max(lastEnd, n.end || n.t); });
    endT = Math.max(lastEnd + 1.2, songLen + 0.4);
    notes = ns; events = ev;
  }

  /* ---- layout ---- */
  // The height of the phone's home-bar area (0 where there is none), in px.
  var safeProbe = null;
  function safeBottom(){
    if (!safeProbe) { safeProbe = document.createElement('div'); safeProbe.style.cssText = 'position:fixed;left:0;bottom:0;width:0;height:env(safe-area-inset-bottom,0px);visibility:hidden;pointer-events:none'; document.body.appendChild(safeProbe); }
    return safeProbe.offsetHeight || 0;
  }
  function layout(w, h){
    var o = { w: w, h: h, port: portraitMode }, u;
    if (!o.port) {
      u = Math.max(0.45, Math.min(w / 852, h / 393)); if (!TOUCH) u = Math.min(u, 1.2); o.u = u;
      o.m = Math.max(16, Math.min(44 * u, w * 0.05));
      o.farY = h * 0.117; o.padH = Math.min(60 * u, TOUCH ? 92 : 66, h * 0.16);
      o.lineY = Math.min(h * (TOUCH ? 0.743 : 0.79), h - o.padH - (TOUCH ? 36 : 56) * u);
      o.nearW = Math.min(w * 0.47, h * 1.05); if (!TOUCH) o.nearW = Math.min(o.nearW, 600); o.padTop = o.lineY + 14 * u;
    } else {
      u = Math.max(0.4, Math.min(w / 393, h / 852)); if (!TOUCH) u = Math.min(u, 1.15); o.u = u;
      o.m = 20 * u; o.farY = h * 0.223; o.padH = Math.min(54 * u, h * 0.068);
      // On a phone everything sits at the bottom edge: keys, then the song name and its progress bar (39u
      // under the keys), then the home-bar area, or a small margin where the browser's own bar covers that.
      var under = Math.max(14 * u, safeBottom() + 4 * u);
      o.lineY = TOUCH ? h - under - 39 * u - o.padH - 14 * u : Math.min(h * 0.786, h - o.padH - 84 * u);
      o.nearW = w * 0.88; o.padTop = o.lineY + 14 * u;
    }
    o.cx = w / 2; o.r = 0.375; o.k = 1 / o.r - 1; o.vpY = o.lineY - (o.lineY - o.farY) / (1 - o.r);
    o.padGap = 8 * u; o.padW = (o.nearW - 3 * o.padGap) / 4;
    o.hl = o.port ? o.m : Math.max(o.m, o.cx - o.nearW / 2 - 236 * u);
    o.hr = o.port ? w - o.m : Math.min(w - o.m, o.cx + o.nearW / 2 + 236 * u);
    return o;
  }
  function sAt(z){ return 1 / (1 + L.k * z); }
  function yAt(z){ return L.vpY + (L.lineY - L.vpY) * sAt(z); }
  function laneX(z, i){ var w = L.nearW * sAt(z); return L.cx - w / 2 + i * w / 4; }
  function rr(c, x, y, w, h, r){ r = Math.max(0, Math.min(r, w / 2, h / 2)); c.beginPath(); c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r); c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h); c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r); c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath(); }
  function quad(c, a, b, d, e, f, g, h, i){ c.beginPath(); c.moveTo(a, b); c.lineTo(d, e); c.lineTo(f, g); c.lineTo(h, i); c.closePath(); }
  function padX(i){ return L.cx - L.nearW / 2 + i * (L.padW + L.padGap); }

  // A dreamy sky behind the road: soft clouds of colour, a glow where the road begins, mist low down and faint stars.
  // The stars are seeded, so they stay in place when the window changes size. Bigger ones twinkle (see twinkle()).
  var twinkles = [];
  function dream(c, w, h, u){
    var seed = 20261201;
    function rnd(){ seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
    function glow(x, y, r, rgb, a, sy){ c.save(); c.translate(x, y); c.scale(1, sy); var g = c.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, 'rgba(' + rgb + ',' + a + ')'); g.addColorStop(0.45, 'rgba(' + rgb + ',' + (a * 0.4) + ')'); g.addColorStop(1, 'rgba(' + rgb + ',0)'); c.fillStyle = g; c.fillRect(-r, -r, 2 * r, 2 * r); c.restore(); }
    var big = Math.max(w, h);
    c.save(); c.globalCompositeOperation = 'lighter';
    glow(w * 0.14, h * 0.16, big * 0.42, '125,122,255', 0.17, 0.72);
    glow(w * 0.88, h * 0.1, big * 0.38, '255,112,196', 0.11, 0.7);
    glow(w * 0.06, h * 0.9, big * 0.34, '100,210,255', 0.075, 0.6);
    glow(w * 0.95, h * 0.78, big * 0.32, '191,90,242', 0.1, 0.6);
    glow(L.cx, L.farY, L.nearW * 0.95, '214,176,255', 0.26, 0.32);
    glow(L.cx, L.farY - 4 * u, L.nearW * 0.35, '255,214,240', 0.16, 0.3);
    glow(w * 0.22, L.lineY + 10 * u, w * 0.42, '172,136,255', 0.06, 0.2);
    glow(w * 0.78, L.lineY - 6 * u, w * 0.42, '255,140,200', 0.045, 0.2);
    c.restore();
    var n = Math.round(w * h / 4200), s = Math.max(0.8, u);
    twinkles = [];
    for (var i = 0; i < n; i++) {
      var x = rnd() * w, y = rnd() * h, r = (0.35 + rnd() * rnd() * 1.25) * s, a = (0.1 + rnd() * 0.5) * Math.max(0, Math.min(1, (h - y) / (h * 0.35)));
      if (a <= 0.02) continue;
      c.fillStyle = 'rgba(236,230,255,' + a.toFixed(3) + ')'; c.beginPath(); c.arc(x, y, r, 0, 6.2832); c.fill();
      var onRoad = y > L.farY - 6 * u && Math.abs(x - L.cx) < L.nearW * 0.62;
      if (r > 1.05 * s && !onRoad && twinkles.length < 26) twinkles.push({ x: x, y: y, r: r, ph: rnd() * 6.2832, sp: 0.7 + rnd() * 1.6 });
    }
  }
  function twinkle(c){
    if (REDUCED || !twinkles.length) return;
    var tt = performance.now() / 1000, u = L.u;
    c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
    for (var i = 0; i < twinkles.length; i++) {
      var s = twinkles[i], k = 0.5 + 0.5 * Math.sin(tt * s.sp + s.ph); if (k < 0.35) continue;
      var a = (k - 0.35) / 0.65, len = s.r * (2.2 + 2.6 * a);
      c.strokeStyle = 'rgba(240,232,255,' + (0.55 * a).toFixed(3) + ')'; c.lineWidth = Math.max(0.6, 0.5 * s.r);
      c.beginPath(); c.moveTo(s.x - len, s.y); c.lineTo(s.x + len, s.y); c.moveTo(s.x, s.y - len); c.lineTo(s.x, s.y + len); c.stroke();
      c.fillStyle = 'rgba(255,255,255,' + (0.7 * a).toFixed(3) + ')'; c.beginPath(); c.arc(s.x, s.y, s.r * 0.9, 0, 6.2832); c.fill();
    }
    c.restore();
  }

  function drawStatic(){
    var w = L.w, h = L.h, u = L.u, c = sx;
    sc.width = cv.width; sc.height = cv.height; c.setTransform(dpr, 0, 0, dpr, 0, 0);
    var g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#150927'); g.addColorStop(0.55, '#120a24'); g.addColorStop(1, '#100a21'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    dream(c, w, h, u);
    c.strokeStyle = 'rgba(255,255,255,0.04)'; c.lineWidth = 1;
    [1, 0.75, 0.55, 0.38, 0.24, 0.12, 0.03].forEach(function(z){ var y = yAt(z); c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); });
    for (var j = -7; j <= 7; j++) { if (Math.abs(j) <= 2) continue; var xb = L.cx + j * L.nearW * 0.5, tt = (L.farY - L.vpY) / (h - L.vpY); c.beginPath(); c.moveTo(L.cx + (xb - L.cx) * tt, L.farY); c.lineTo(xb, h); c.stroke(); }
    var zb = -0.035, yb = yAt(zb);
    var tg = c.createLinearGradient(0, L.farY, 0, yb); tg.addColorStop(0, 'rgba(28,18,52,0)'); tg.addColorStop(0.45, 'rgba(28,18,52,0.6)'); tg.addColorStop(1, 'rgba(36,23,67,0.96)'); c.fillStyle = tg;
    quad(c, laneX(1, 0), L.farY, laneX(1, 4), L.farY, laneX(zb, 4), yb, laneX(zb, 0), yb); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.09)'; c.lineWidth = 1;
    for (var k = 1; k < 4; k++) { c.beginPath(); c.moveTo(laneX(1, k), L.farY); c.lineTo(laneX(zb, k), yb); c.stroke(); }
    c.strokeStyle = 'rgba(125,122,255,0.45)'; c.lineWidth = 1.5;
    [0, 4].forEach(function(k2){ c.beginPath(); c.moveTo(laneX(1, k2), L.farY); c.lineTo(laneX(zb, k2), yb); c.stroke(); });
    var fh = (L.lineY - L.farY) * 0.26, fg = c.createLinearGradient(0, L.farY, 0, L.farY + fh); fg.addColorStop(0, 'rgba(21,9,39,0.95)'); fg.addColorStop(1, 'rgba(21,9,39,0)');
    c.save(); quad(c, laneX(1, 0), L.farY, laneX(1, 4), L.farY, laneX(zb, 4), yb, laneX(zb, 0), yb); c.clip(); c.fillStyle = fg; c.fillRect(L.cx - L.nearW, L.farY, L.nearW * 2, fh); c.restore();
    for (var p = 0; p < 4; p++) {
      var px = padX(p);
      rr(c, px, L.padTop, L.padW, L.padH, 12 * u); c.fillStyle = 'rgba(28,18,52,0.92)'; c.fill(); c.strokeStyle = 'rgba(255,255,255,0.11)'; c.lineWidth = 1; c.stroke();
      if (!TOUCH) { c.fillStyle = '#86868b'; c.font = '700 ' + Math.round(15 * u) + 'px ' + F_MONO; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(keymap[p] || '', px + L.padW / 2, L.padTop + L.padH / 2); }
      else { c.globalAlpha = 0.5; c.fillStyle = '#86868b'; rr(c, px + L.padW / 2 - 12 * u, L.padTop + L.padH / 2 - 2 * u, 24 * u, 4 * u, 2 * u); c.fill(); c.globalAlpha = 1; }
    }
    c.textBaseline = 'alphabetic';
    if (!TOUCH && !L.port && L.padTop + L.padH + 26 * u < h) { c.fillStyle = '#86868b'; c.font = '500 ' + Math.round(11 * u) + 'px ' + F_UI; c.textAlign = 'center'; c.fillText(keymap.join(' ') + T(' 打 · Esc 暂停 · 鼠标点按键垫也行'), L.cx, L.padTop + L.padH + 20 * u); }
  }

  function resize(){
    if (!box) return;
    var vw = window.innerWidth, vh = window.innerHeight, w = vw, h = vh;
    if (portraitMode && vw > vh * 0.62) { h = vh; w = Math.round(vh * 0.4613); }
    else if (!portraitMode && vh > vw * 0.7) { w = vw; h = Math.round(vw * 0.4613); }
    else if (!portraitMode && w > h * 2.4) { w = Math.round(h * 2.4); }
    box.style.left = Math.round((vw - w) / 2) + 'px'; box.style.top = Math.round((vh - h) / 2) + 'px';
    box.style.width = w + 'px'; box.style.height = h + 'px';
    box.style.borderRadius = (w < vw || h < vh) ? '24px' : '0';
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.width = w + 'px'; cv.style.height = h + 'px';
    L = layout(w, h); drawStatic();
    // the two buttons shrink with a small game frame (an upright game in a short window), so they never cover the combo
    var u = L.u, top = Math.max(10, 12 * u), bs = Math.round(Math.max(30, Math.min(44, 44 * u / 0.85)));
    [pauseBtn, soundBtn].forEach(function(b){ b.style.top = top + 'px'; b.style.width = b.style.height = bs + 'px'; b.style.borderRadius = bs / 2 + 'px'; });
    var edge = Math.max(10, L.port ? L.m : w - L.hr); pauseBtn.style.right = edge + 'px'; soundBtn.style.right = (edge + bs + 8) + 'px';
    L.btnBottom = top + bs; L.btnSize = bs;
    if (overlay && overlay._frame) fitFrame(overlay._frame, DEFS[overlay._name]);
    if (paused || ended) render(now());
  }

  var pauseBtn, soundBtn;
  var SVG_PAUSE = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1.2"></rect><rect x="14" y="5" width="4" height="14" rx="1.2"></rect></svg>';
  var SVG_SOUND = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"></path><path d="M16 9a4 4 0 0 1 0 6M18.8 6.5a7.5 7.5 0 0 1 0 11"></path></svg>';
  var SVG_MUTE = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"></path><path d="M16 9.5l5 5M21 9.5l-5 5"></path></svg>';
  function createLayer(){
    layer = document.createElement('div'); layer.className = 'layer enter';
    box = document.createElement('div'); box.className = 'gbox';
    cv = document.createElement('canvas'); cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', T('游戏画面：四条轨道，音符落到判定线时点对应按键垫'));
    box.appendChild(cv);
    pauseBtn = document.createElement('button'); pauseBtn.className = 'gbtn main'; pauseBtn.setAttribute('aria-label', T('暂停（Esc）')); pauseBtn.innerHTML = SVG_PAUSE;
    pauseBtn.addEventListener('pointerdown', function(e){ e.stopPropagation(); });
    pauseBtn.addEventListener('click', function(e){ e.stopPropagation(); G.pause(); });
    soundBtn = document.createElement('button'); soundBtn.className = 'gbtn'; soundBtn.setAttribute('aria-label', T('声音开关')); soundBtn.innerHTML = soundOn ? SVG_SOUND : SVG_MUTE;
    soundBtn.addEventListener('pointerdown', function(e){ e.stopPropagation(); });
    soundBtn.addEventListener('click', function(e){ e.stopPropagation(); soundOn = !soundOn; env.setSound(soundOn); soundBtn.innerHTML = soundOn ? SVG_SOUND : SVG_MUTE; if (master) master.gain.setTargetAtTime(soundOn ? 0.6 : 0, actx.currentTime, 0.03); });
    box.appendChild(pauseBtn); box.appendChild(soundBtn);
    layer.appendChild(box); rootEl.appendChild(layer);
    cx = cv.getContext('2d'); sc = document.createElement('canvas'); sx = sc.getContext('2d');
    box.addEventListener('pointerdown', onDown);
    box.addEventListener('pointerup', onUp); box.addEventListener('pointercancel', onUp);
    box.addEventListener('contextmenu', function(e){ e.preventDefault(); });
    resize();
    swapLayer(layer);
  }

  /* ---- input ---- */
  function laneFromX(x){ var left = L.cx - L.nearW / 2, lw = L.nearW / 4; if (x < left - lw * 0.7 || x > left + L.nearW + lw * 0.7) return -1; return Math.max(0, Math.min(3, Math.floor((x - left) / lw))); }
  function onDown(e){
    if (!G.active || paused || ended) return;
    if (e.target.closest && e.target.closest('button,a,.overlay')) return;
    var rect = box.getBoundingClientRect(), x = e.clientX - rect.left, y = e.clientY - rect.top;
    if (y < L.farY * 0.7) return;
    var l = laneFromX(x); if (l < 0) return;
    ptrLane[e.pointerId] = l; try { box.setPointerCapture(e.pointerId); } catch (_) {}
    e.preventDefault(); press(l);
  }
  function onUp(e){ var l = ptrLane[e.pointerId]; if (l == null) return; delete ptrLane[e.pointerId]; var still = false; for (var k in ptrLane) if (ptrLane[k] === l) still = true; if (!still) release(l); }
  G.key = function(e, down){
    if (e.key === 'Escape') { if (down) { if (paused) G.resume(); else G.pause(); } return true; }
    if (paused && down && e.key === 'Enter') { G.overlayNav('Gameplay.dc.html'); return true; }
    if (paused || ended) return false;
    for (var i = 0; i < 4; i++) {
      var lab = keymap[i], codes = keyCodes(lab);
      if (codes.indexOf(e.code) >= 0 || (e.key && e.key.toUpperCase() === lab) || (lab === '<' && e.key === ',') || (lab === '>' && e.key === '.')) {
        if (down) { if (!e.repeat) press(i); } else release(i);
        return true;
      }
    }
    return false;
  };
  function press(l){
    if (!G.active || paused || ended) return;
    pressed[l] = 1; env.buzz();
    var t = now() - tapShift;
    for (var h = 0; h < notes.length; h++) { var hn = notes[h]; if (hn.waitRepress && hn.lane === l && !hn.done) { hn.waitRepress = false; hn.holding = true; holdBy[l] = hn; return; } }
    var best = null, bd = 1e9;
    for (var i = nIdx; i < notes.length; i++) { var n = notes[i]; if (n.t - t > D.win[2]) break; if (n.judged || n.lane !== l) continue; var dd = Math.abs(t - n.t); if (dd <= D.win[2] && dd < bd) { best = n; bd = dd; } }
    if (!best) return;
    var j = bd <= D.win[0] ? 0 : bd <= D.win[1] ? 1 : 2;
    judge(best, j, t - best.t);
    tapSamples.push(t - best.t);
    if (tapSamples.length >= 8) { var step = env.syncStep(tapSamples); if (step) { tapShift = Math.max(-0.25, Math.min(0.5, tapShift + step)); tapSamples = []; } else if (tapSamples.length > 24) tapSamples = tapSamples.slice(-16); }
    if (best.type === 'hold') { best.holding = true; holdBy[l] = best; }
  }
  function release(l){
    pressed[l] = 0;
    var h = holdBy[l]; if (!h) return; holdBy[l] = null; h.holding = false;
    if (!h.done && now() < h.end - 0.15) breakHold(h); else h.done = true;
  }
  function releaseAll(){ ptrLane = {}; for (var l = 0; l < 4; l++) { pressed[l] = 0; if (holdBy[l]) { holdBy[l].holding = false; holdBy[l].waitRepress = true; holdBy[l] = null; } } }

  /* ---- scoring ---- */
  var JT = [[T('完美'), '#7d7aff'], [T('出色'), '#409cff'], [T('不错'), '#7d7aff'], [T('错过'), '#ff375f']];
  function setCheer(text, sub, color){ cheer = { text: text, sub: sub, color: color || '#7d7aff', at: performance.now() }; }
  function judge(n, j, delta){
    n.judged = true; n.res = j; st.judged++;
    if (j === 0) st.p++; else if (j === 1) st.g++; else st.gd++;
    n.pts = Math.round([1000, 700, 400][j] * unit); st.score += n.pts; st.combo++; comboBump = performance.now();
    if (st.combo > st.maxCombo) st.maxCombo = st.combo;
    st.mstreak = 0; st.pstreak = j === 0 ? st.pstreak + 1 : 0;
    if (D.gain) { st.energy = Math.min(100, st.energy + D.gain); if (st.low && st.energy >= 50) { st.low = false; setCheer(T('完美逆袭！'), T('能量回到 50%'), '#409cff'); } }
    pops[n.lane] = { text: JT[j][0], sub: j > 0 ? (delta < 0 ? T('早了') : T('晚了')) : '', color: JT[j][1], at: performance.now() };
    spawn(n.lane, j); hitSound(j === 0);
    var c = st.combo, names = { 10: T('漂亮！'), 25: T('太棒了！'), 50: T('超厉害！'), 100: T('神了！'), 150: T('手感火热！') };
    if (names[c]) setCheer(names[c], c + T(' 连击'), c >= 100 ? '#ff9f0a' : '#7d7aff');
    else if (c >= 200 && c % 100 === 0) setCheer(T('势不可挡！'), c + T(' 连击'), '#ff9f0a');
    else if (st.pstreak >= 20 && st.pstreak % 20 === 0) setCheer(T('丝滑！'), T('连续 ') + st.pstreak + T(' 个完美'), '#bf5af2');
  }
  function loseEnergy(){
    if (!D.lose) return;
    st.energy = Math.max(0, st.energy - D.lose);
    if (st.energy < 25) st.low = true;
    if (st.energy <= 0) fail();
  }
  function miss(n){
    n.judged = true; n.res = 3; if (n.type === 'hold') n.broken = true; st.judged++; st.m++; st.combo = 0; st.pstreak = 0; st.mstreak++;
    flash[n.lane] = 1; pops[n.lane] = { text: T('错过'), sub: '', color: '#ff375f', at: performance.now() };
    if (st.mstreak === 4) setCheer(T('加油！'), T('稳住，跟着鼓点'), '#ff8aa0');
    loseEnergy();
  }
  function breakHold(h){
    h.broken = true; h.done = true;
    if (h.res != null && h.res < 3) { if (h.res === 0) st.p--; else if (h.res === 1) st.g--; else st.gd--; st.score -= (h.pts || 0); st.m++; h.res = 3; }
    st.combo = 0; st.pstreak = 0; flash[h.lane] = 1;
    pops[h.lane] = { text: T('错过'), sub: T('松早了'), color: '#ff375f', at: performance.now() };
    loseEnergy();
  }
  // A hit: a column of light shoots up the lane (tallest for 完美), the line flashes where the note landed, the note
  // bursts outward, the pad lights up and sparks fly. Colours follow the line: indigo, purple at 50 combo, gold at 100 / Fever.
  function hitRgb(j){
    var tn = now(), hot = st.combo >= 100 || (tn >= climaxT && tn < climaxEnd), warm = st.combo >= 50;
    if (j === 0) return hot ? '255,200,110' : warm ? '214,150,255' : '180,179,255';
    if (j === 1) return hot ? '255,214,150' : '120,190,255';
    return '125,122,255';
  }
  function spawn(l, j){
    j = j === 1 || j === 2 ? j : 0;
    var x = L.cx - L.nearW / 2 + (l + 0.5) * L.nearW / 4, y = L.lineY, rgb = hitRgb(j), perfect = j === 0;
    beams.push({ lane: l, age: 0, life: perfect ? 0.42 : 0.32, rgb: rgb, s: [1, 0.72, 0.45][j], h: [0.62, 0.44, 0.28][j] });
    ghosts.push({ lane: l, age: 0, life: 0.2, rgb: rgb });
    padHit[l] = performance.now();
    rings.push({ x: x, y: y, age: 0, life: 0.32, c: 'rgb(' + rgb + ')', w: L.nearW / 4, lw: 2.2 });
    if (perfect) rings.push({ x: x, y: y, age: -0.07, life: 0.4, c: 'rgba(255,255,255,0.9)', w: L.nearW / 4 * 1.25, lw: 1.2 });
    var n = REDUCED ? 0 : [18, 10, 5][j];
    for (var i = 0; i < n; i++) { var ang = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 0.95, sp = (90 + Math.random() * 190) * L.u;
      particles.push({ x: x + (Math.random() - 0.5) * L.nearW / 10, y: y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: 0.3 + Math.random() * 0.25, age: 0, r: (1 + Math.random() * 1.6) * L.u, c: i % 3 === 0 ? '255,255,255' : rgb }); }
    if (particles.length > 320) particles.splice(0, particles.length - 320);
  }
  // the column of light over lane l: strength a, up to depth zt, narrowing toward its middle by inset (0 … 0.5)
  function drawBeam(c, l, rgb, a, zt, inset, core){
    if (!(a > 0.01) || !(zt > 0)) return;
    var y0 = L.lineY, y1 = yAt(zt), x0 = laneX(0, l), x1 = laneX(0, l + 1), u0 = laneX(zt, l), u1 = laneX(zt, l + 1), i0 = (x1 - x0) * inset, i1 = (u1 - u0) * inset;
    var g = c.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, 'rgba(' + rgb + ',' + (0.75 * a) + ')'); g.addColorStop(0.4, 'rgba(' + rgb + ',' + (0.3 * a) + ')'); g.addColorStop(1, 'rgba(' + rgb + ',0)');
    c.fillStyle = g; quad(c, u0 + i1, y1, u1 - i1, y1, x1 - i0, y0, x0 + i0, y0); c.fill();
    // a bright core down the middle
    var ci0 = (x1 - x0) * 0.36, ci1 = (u1 - u0) * 0.36, ym = yAt(zt * 0.6), cg = c.createLinearGradient(0, y0, 0, ym);
    cg.addColorStop(0, 'rgba(255,255,255,' + ((core == null ? 0.7 : core) * a) + ')'); cg.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = cg; quad(c, laneX(zt * 0.6, l) + (laneX(zt * 0.6, l + 1) - laneX(zt * 0.6, l)) * 0.36, ym, laneX(zt * 0.6, l + 1) - (laneX(zt * 0.6, l + 1) - laneX(zt * 0.6, l)) * 0.36, ym, x1 - ci0, y0, x0 + ci0, y0); c.fill();
  }
  function drawHitFx(c, t){
    c.save(); c.globalCompositeOperation = 'lighter';
    try { hitFx(c, t); } finally { c.restore(); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; }
  }
  function hitFx(c, t){
    for (var l = 0; l < 4; l++) if (holdBy[l]) drawBeam(c, l, '160,158,255', 0.16 + 0.05 * Math.sin(t * 12), 0.32, 0.16, 0.35);
    for (var b = 0; b < beams.length; b++) { var bm = beams[b], k = bm.age / bm.life, e = 1 - k;
      drawBeam(c, bm.lane, bm.rgb, e * e * bm.s, bm.h * (REDUCED ? 1 : 0.7 + 0.3 * Math.min(1, k * 5)), 0.04 + 0.3 * k); }
    // the flash on the line, and the note bursting outward where it landed
    for (var g = 0; g < ghosts.length; g++) { var gh = ghosts[g], kk = gh.age / gh.life, ee = 1 - kk, lw = L.nearW / 4, gx = laneX(0, gh.lane) + lw / 2;
      c.save(); c.translate(gx, L.lineY); c.scale(1, 0.32); var fl = c.createRadialGradient(0, 0, 0, 0, 0, lw * 0.95); fl.addColorStop(0, 'rgba(255,255,255,' + (0.85 * ee) + ')'); fl.addColorStop(0.35, 'rgba(' + gh.rgb + ',' + (0.55 * ee) + ')'); fl.addColorStop(1, 'rgba(' + gh.rgb + ',0)');
      c.fillStyle = fl; c.beginPath(); c.arc(0, 0, lw * 0.95, 0, 6.2832); c.fill(); c.restore();
      var gw = lw * 0.84 * (1 + 0.35 * kk), gh2 = Math.max(3, L.nearW * 0.03) * (1 + 2.2 * kk);
      c.globalAlpha = ee * ee; c.fillStyle = 'rgb(' + gh.rgb + ')'; rr(c, gx - gw / 2, L.lineY - gh2 / 2, gw, gh2, gh2 / 2); c.fill(); c.globalAlpha = 1;
      c.strokeStyle = 'rgba(255,255,255,' + (0.8 * ee) + ')'; c.lineWidth = 1.5 * L.u; c.beginPath(); c.moveTo(gx - lw * (0.5 + 0.4 * kk), L.lineY); c.lineTo(gx + lw * (0.5 + 0.4 * kk), L.lineY); c.stroke(); }
  }
  function chaseLead(){ return st.score - cfg.target.score * (st.judged / Math.max(1, notes.length)); }
  function fmtN(n){ return String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function accuracy(total){ return total ? (st.p + st.g * 0.7 + st.gd * 0.4) / total * 100 : 0; }
  function fadeMusic(sec){ if (useAudio && master) { try { master.gain.setTargetAtTime(0, actx.currentTime, sec / 3); } catch (e) {} } }
  function finish(){
    if (ended) return; ended = true; fadeAt = performance.now();
    var acc = accuracy(notes.length), rank = acc >= 98 ? 'S' : acc >= 92 ? 'A' : acc >= 80 ? 'B' : acc >= 65 ? 'C' : 'D';
    var nb = st.score > pb;
    var res = { id: cfg.id, song: cfg.song, bpm: cfg.bpm, diff: cfg.diff, rank: rank, score: st.score, pb: pb, newBest: nb, accuracy: acc, maxCombo: st.maxCombo, perfect: st.p, great: st.g, good: st.gd, miss: st.m, notes: notes.length, target: cfg.target || null, complete: true, tapShift: tapShift };
    fadeMusic(1.2); var port = portraitMode;
    setTimeout(function(){ env.finished(res, port); }, 1100);
  }
  function fail(){
    if (ended) return; ended = true; failAt = performance.now();
    var t = now(), res = { id: cfg.id, song: cfg.song, bpm: cfg.bpm, diff: cfg.diff, score: st.score, accuracy: accuracy(st.judged), maxCombo: st.maxCombo, perfect: st.p, great: st.g, good: st.gd, miss: st.m, notes: notes.length, survived: Math.max(0, t - lead), total: songLen - lead, complete: false, tapShift: tapShift };
    fadeMusic(0.5);
    var portF = portraitMode; setTimeout(function(){ env.failed(res, portF); }, 1100);
  }

  /* ---- loop ---- */
  function frame(ts){
    raf = requestAnimationFrame(frame);
    if (!L) return;
    var dt = lastFrame ? Math.min(0.05, (ts - lastFrame) / 1000) : 0.016; lastFrame = ts;
    var t = now();
    if (!paused && !ended) update(t);
    stepFx(dt);
    render(t);
  }
  function update(t){
    for (var i = nIdx; i < notes.length; i++) { var n = notes[i]; if (n.t > t) break; if (!n.judged && t > n.t + D.win[2]) miss(n); }
    while (nIdx < notes.length && notes[nIdx].judged) nIdx++;
    for (var l = 0; l < 4; l++) { var h = holdBy[l]; if (h && !h.done && t >= h.end) { h.done = true; h.holding = false; holdBy[l] = null; spawn(l, 0); } }
    if (t > grace) for (var k = Math.max(0, nIdx - 40); k < notes.length && notes[k].t < t + 1; k++) { var w = notes[k]; if (w.waitRepress && !w.done) { w.waitRepress = false; if (t < w.end - 0.15) breakHold(w); else w.done = true; } }
    if (!climaxShown && t >= climaxT) { climaxShown = true; setCheer(T('高潮来了！'), T('音符更密 · 双押变多'), '#ff9f0a'); }
    if (cfg.target && st.judged > notes.length * 0.12) {
      var ld = chaseLead(), sgn = ld >= 0 ? 1 : -1;
      if (leadState && sgn !== leadState && performance.now() - lastFlip > 2500) { lastFlip = performance.now(); if (sgn > 0) setCheer(T('反超 ') + cfg.target.name + '！', T('保持住'), '#ff9f0a'); else setCheer(T('被 ') + cfg.target.name + T(' 追上了'), T('稳住，追回来'), '#ff8aa0'); }
      leadState = sgn;
    }
    if (t > endT) finish();
    for (var f = 0; f < 4; f++) if (flash[f] > 0) flash[f] = Math.max(0, flash[f] - 0.016 / 0.18);
  }
  function stepFx(dt){
    for (var i = particles.length - 1; i >= 0; i--) { var p = particles[i]; p.age += dt; if (p.age > p.life) { particles.splice(i, 1); continue; } p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 420 * L.u * dt; p.vx *= 0.985; }
    for (var j = rings.length - 1; j >= 0; j--) { rings[j].age += dt; if (rings[j].age > rings[j].life) rings.splice(j, 1); }
    for (var b = beams.length - 1; b >= 0; b--) { beams[b].age += dt; if (beams[b].age > beams[b].life) beams.splice(b, 1); }
    for (var g = ghosts.length - 1; g >= 0; g--) { ghosts[g].age += dt; if (ghosts[g].age > ghosts[g].life) ghosts.splice(g, 1); }
  }
  function txt(c, s, x, y, font, color, align, alpha){ c.font = font; c.fillStyle = color; c.textAlign = align || 'left'; if (alpha != null) c.globalAlpha = alpha; c.fillText(s, x, y); c.globalAlpha = 1; }
  function laneGlow(c, l, rgb, a){
    var g = c.createLinearGradient(0, L.farY, 0, L.lineY); g.addColorStop(0, 'rgba(' + rgb + ',0)'); g.addColorStop(1, 'rgba(' + rgb + ',' + a + ')');
    c.fillStyle = g; quad(c, laneX(1, l), L.farY, laneX(1, l + 1), L.farY, laneX(0, l + 1), L.lineY, laneX(0, l), L.lineY); c.fill();
  }
  function drawNoteRect(c, z, lane, color, alphaMul){
    var s = sAt(z), y = yAt(z), xl = laneX(z, lane), lw = L.nearW * s / 4, ins = lw * 0.08, h = Math.max(2.5, L.nearW * 0.03 * s);
    if (z < -0.05) return null;
    var a = (z > 0.85 ? Math.max(0, (1.05 - z) / 0.2) : z < 0 ? (0.05 + z) / 0.05 : 1) * (alphaMul == null ? 1 : alphaMul);
    c.fillStyle = color;
    c.globalAlpha = a * 0.28; rr(c, xl + ins - 3 * s * L.u, y - h / 2 - 3 * s * L.u, lw - 2 * ins + 6 * s * L.u, h + 6 * s * L.u, h); c.fill();
    c.globalAlpha = a; rr(c, xl + ins, y - h / 2, lw - 2 * ins, h, Math.min(4 * L.u, h / 2)); c.fill();
    c.globalAlpha = a * 0.55; c.fillStyle = '#ffffff'; c.fillRect(xl + ins + lw * 0.14, y - h / 2 + Math.max(1, h * 0.12), lw - 2 * ins - lw * 0.28, Math.max(1, h * 0.16));
    c.globalAlpha = 1;
    return { y: y, x: xl + lw / 2 };
  }
  function render(t){
    var c = cx, u = L.u, A = D.A;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.drawImage(sc, 0, 0, L.w, L.h);
    twinkle(c);
    var combo = st.combo, fever = t >= climaxT && t < climaxEnd, lineC = combo >= 100 || fever ? '#ff9f0a' : combo >= 50 ? '#bf5af2' : '#7d7aff';
    var approach = [0, 0, 0, 0];
    for (var a = nIdx; a < notes.length; a++) { var an = notes[a]; if (an.t - t > beat) break; if (!an.judged && an.t >= t - 0.05) approach[an.lane] = 1; }
    for (var l = 0; l < 4; l++) {
      if (holdBy[l]) laneGlow(c, l, '172,136,255', 0.2);
      else if (pressed[l]) laneGlow(c, l, '200,152,255', 0.16);
      else if (approach[l]) laneGlow(c, l, '121,184,255', 0.12);
      if (flash[l] > 0) laneGlow(c, l, '255,123,159', 0.38 * flash[l]);
    }
    if (fever) { var fg = c.createLinearGradient(0, L.farY, 0, L.lineY); fg.addColorStop(0, 'rgba(255,159,10,0)'); fg.addColorStop(1, 'rgba(255,159,10,0.16)'); c.fillStyle = fg; quad(c, laneX(1, 0), L.farY, laneX(1, 4), L.farY, laneX(-0.035, 4), yAt(-0.035), laneX(-0.035, 0), yAt(-0.035)); c.fill(); }
    if (combo >= 100 || fever) { c.strokeStyle = 'rgba(255,159,10,0.6)'; c.lineWidth = 2 * u; [0, 4].forEach(function(k){ c.beginPath(); c.moveTo(laneX(1, k), L.farY); c.lineTo(laneX(-0.035, k), yAt(-0.035)); c.stroke(); }); }
    // notes (far to near)
    while (drawStart < notes.length && t - (notes[drawStart].end || notes[drawStart].t) > 0.5) drawStart++;
    var vis = [];
    for (var i = drawStart; i < notes.length; i++) { var n = notes[i]; var z = (n.t - t) / A; if (z > 1.05) break; vis.push(n); }
    for (var v = vis.length - 1; v >= 0; v--) {
      var nn = vis[v], zz = (nn.t - t) / A;
      if (nn.type === 'hold') {
        if (nn.done && !nn.broken) continue;
        var zt = Math.min(1, (nn.end - t) / A), zh = Math.max(0, zz);
        if (zt <= 0) continue;
        if (zt > zh) {
          var yT = yAt(zt), yB = yAt(zh), sT = sAt(zt), sB = sAt(zh);
          var lT = laneX(zt, nn.lane), lB = laneX(zh, nn.lane), wT = L.nearW * sT / 4, wB = L.nearW * sB / 4;
          c.fillStyle = nn.broken ? 'rgba(125,122,255,0.12)' : 'rgba(125,122,255,0.32)'; c.strokeStyle = nn.broken ? 'rgba(125,122,255,0.3)' : 'rgba(125,122,255,0.85)'; c.lineWidth = 1.2;
          quad(c, lT + wT * 0.12, yT, lT + wT * 0.88, yT, lB + wB * 0.88, yB, lB + wB * 0.12, yB); c.fill(); c.stroke();
          if ((nn.end - t) / A <= 1) { c.fillStyle = '#7d7aff'; c.globalAlpha = nn.broken ? 0.4 : 1; rr(c, lT + wT * 0.12, yT - 2.5 * sT * u, wT * 0.76, 5 * sT * u, 2); c.fill(); c.globalAlpha = 1; }
        }
        if (!nn.judged && zz > -0.1) drawNoteRect(c, zz, nn.lane, '#7d7aff');
        if (nn.holding && !REDUCED && performance.now() - lastSpark > 45) { lastSpark = performance.now(); var sx0 = laneX(0, nn.lane) + L.nearW / 8, sa = -Math.PI / 2 + (Math.random() - 0.5) * 0.9, sv = (70 + Math.random() * 90) * L.u; particles.push({ x: sx0 + (Math.random() - 0.5) * L.nearW / 12, y: L.lineY, vx: Math.cos(sa) * sv, vy: Math.sin(sa) * sv, life: 0.28, age: 0, r: (0.8 + Math.random()) * L.u, c: '200,190,255' }); }
        if (nn.holding) { var hx = L.cx - L.nearW / 2 + (nn.lane + 0.5) * L.nearW / 4; c.save(); c.translate(hx, L.lineY); c.scale(1, 0.25); c.globalAlpha = 0.5 + 0.2 * Math.sin(t * 30); c.fillStyle = '#7d7aff'; c.beginPath(); c.arc(0, 0, L.nearW * 0.1, 0, 6.2832); c.fill(); c.restore(); c.globalAlpha = 1; }
        continue;
      }
      if (nn.judged) continue;
      if (nn.pair && !nn.pair.judged && nn.lane < nn.pair.lane) {
        var yy = yAt(zz), ss = sAt(zz), lwp = L.nearW * ss / 4;
        c.strokeStyle = 'rgba(255,255,255,0.38)'; c.lineWidth = Math.max(1, 1.5 * ss * u);
        c.beginPath(); c.moveTo(laneX(zz, nn.lane) + lwp * 0.92, yy); c.lineTo(laneX(zz, nn.pair.lane) + lwp * 0.08, yy); c.stroke();
      }
      drawNoteRect(c, zz, nn.lane, '#409cff');
    }
    drawHitFx(c, t);
    // judgment line
    var ph = t > 0 ? (t % beat) / beat : 0, pulse = REDUCED ? 0.3 : Math.pow(1 - ph, 3);
    c.save(); c.translate(L.cx, L.lineY); c.scale(1, 0.085); var hg = c.createRadialGradient(0, 0, 0, 0, 0, L.nearW * 0.6); hg.addColorStop(0, lineC); hg.addColorStop(1, 'rgba(0,0,0,0)'); c.globalAlpha = 0.18 + 0.16 * pulse; c.fillStyle = hg; c.beginPath(); c.arc(0, 0, L.nearW * 0.6, 0, 6.2832); c.fill(); c.restore();
    c.strokeStyle = lineC; c.lineCap = 'round';
    c.globalAlpha = 0.28 + 0.25 * pulse; c.lineWidth = (8 + 6 * pulse) * u; c.beginPath(); c.moveTo(L.cx - L.nearW / 2, L.lineY); c.lineTo(L.cx + L.nearW / 2, L.lineY); c.stroke();
    c.globalAlpha = 1; c.lineWidth = 2.5 * u; c.beginPath(); c.moveTo(L.cx - L.nearW / 2, L.lineY); c.lineTo(L.cx + L.nearW / 2, L.lineY); c.stroke();
    c.fillStyle = lineC; [-1, 1].forEach(function(sg){ var dx = L.cx + sg * L.nearW / 2, dd = 6 * u; c.beginPath(); c.moveTo(dx, L.lineY - dd); c.lineTo(dx + dd, L.lineY); c.lineTo(dx, L.lineY + dd); c.lineTo(dx - dd, L.lineY); c.closePath(); c.fill(); });
    // pads
    for (var p = 0; p < 4; p++) {
      var hitAge = (performance.now() - padHit[p]) / 1000, lit = hitAge < 0.24 ? 1 - hitAge / 0.24 : 0;
      if (!pressed[p] && !holdBy[p] && !approach[p] && !lit) continue;
      var px = padX(p); rr(c, px, L.padTop, L.padW, L.padH, 12 * u);
      if (lit) { var pg = c.createLinearGradient(0, L.padTop, 0, L.padTop + L.padH); pg.addColorStop(0, 'rgba(255,255,255,' + (0.32 * lit) + ')'); pg.addColorStop(1, 'rgba(125,122,255,' + (0.16 * lit) + ')'); c.fillStyle = pg; c.fill(); rr(c, px, L.padTop, L.padW, L.padH, 12 * u); }
      if (holdBy[p]) { c.fillStyle = 'rgba(125,122,255,0.3)'; c.fill(); c.strokeStyle = '#7d7aff'; c.lineWidth = 1.5; c.stroke(); }
      else if (pressed[p]) { c.fillStyle = 'rgba(255,255,255,0.13)'; c.fill(); c.strokeStyle = '#b4b3ff'; c.lineWidth = 1.5; c.stroke(); }
      else { c.strokeStyle = 'rgba(64,156,255,0.55)'; c.lineWidth = 1.2; c.stroke(); }
      if (pressed[p] || holdBy[p]) {
        if (!TOUCH) { c.fillStyle = '#f5f5f7'; c.font = '700 ' + Math.round(15 * u) + 'px ' + F_MONO; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(keymap[p] || '', px + L.padW / 2, L.padTop + L.padH / 2); c.textBaseline = 'alphabetic'; }
        else { c.fillStyle = '#f5f5f7'; rr(c, px + L.padW / 2 - 12 * u, L.padTop + L.padH / 2 - 2 * u, 24 * u, 4 * u, 2 * u); c.fill(); }
      }
    }
    // fx
    for (var r = 0; r < rings.length; r++) { var rg = rings[r]; if (rg.age < 0) continue; var k = rg.age / rg.life; c.strokeStyle = rg.c; c.globalAlpha = (1 - k) * 0.85; c.lineWidth = (rg.lw || 1.5) * u; c.save(); c.translate(rg.x, rg.y); c.scale(1, 0.24); c.beginPath(); c.arc(0, 0, rg.w * (0.35 + 0.35 * k), 0, 6.2832); c.restore(); c.stroke(); }
    c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
    for (var q = 0; q < particles.length; q++) { var pt = particles[q], pa = 1 - pt.age / pt.life; c.strokeStyle = 'rgba(' + pt.c + ',' + pa + ')'; c.lineWidth = pt.r * 1.6; c.beginPath(); c.moveTo(pt.x, pt.y); c.lineTo(pt.x - pt.vx * 0.035, pt.y - pt.vy * 0.035); c.stroke(); }
    c.restore(); c.globalAlpha = 1;
    var nowMs = performance.now();
    for (var jl = 0; jl < 4; jl++) {
      var pp = pops[jl]; if (!pp) continue; var age = (nowMs - pp.at) / 1000; if (age > 0.56) { pops[jl] = null; continue; }
      var sc2 = REDUCED ? 1 : age < 0.07 ? 0.7 + 0.75 * (age / 0.07) : age < 0.16 ? 1.45 - 0.45 * ((age - 0.07) / 0.09) : 1, al = age < 0.36 ? 1 : 1 - (age - 0.36) / 0.2, rise = age > 0.36 && !REDUCED ? (age - 0.36) / 0.2 * 10 * u : 0;
      var jx = L.cx - L.nearW / 2 + (jl + 0.5) * L.nearW / 4, jy = L.lineY - 40 * u - rise;
      c.save(); c.translate(jx, jy); c.scale(sc2, sc2); c.globalAlpha = al; c.textAlign = 'center';
      var big = pp.text === JT[0][0], fs = Math.round((big ? 23 : 19) * u); c.font = '800 ' + fs + 'px ' + F_UI; c.fillStyle = '#120a24'; c.fillText(pp.text, 0, 2 * u);
      if (big) { var tg2 = c.createLinearGradient(0, -fs, 0, 0); tg2.addColorStop(0, '#ffffff'); tg2.addColorStop(1, pp.color); c.fillStyle = tg2; } else c.fillStyle = pp.color; c.fillText(pp.text, 0, 0);
      if (pp.sub) { c.font = '700 ' + Math.round(11 * u) + 'px ' + F_UI; c.fillStyle = '#e5e5ea'; c.fillText(pp.sub, 0, 15 * u); }
      c.restore(); c.globalAlpha = 1;
    }
    drawHud(c, t, lineC);
    // countdown
    if (t < 3 * beat && !ended) {
      var idx = t < 0 ? -1 : Math.floor(t / beat), label = idx < 0 ? '' : String(3 - idx), f2 = t < 0 ? 0 : (t % beat) / beat, sz = REDUCED ? 1 : 1 + 0.4 * Math.max(0, 1 - f2 / 0.25);
      var ccy = (L.farY + L.lineY) / 2 - 10 * u;
      c.strokeStyle = 'rgba(125,122,255,0.55)'; c.lineWidth = 2 * u; c.fillStyle = 'rgba(18,10,36,0.55)'; c.beginPath(); c.arc(L.cx, ccy, 66 * u, 0, 6.2832); c.fill(); c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.1)'; c.lineWidth = 1; c.beginPath(); c.arc(L.cx, ccy, 84 * u, 0, 6.2832); c.stroke();
      if (label) { c.save(); c.translate(L.cx, ccy); c.scale(sz, sz); txt(c, label, 0, 30 * u, '800 ' + Math.round(84 * u) + 'px ' + F_DISP, '#f5f5f7', 'center'); c.restore(); }
      else if (asleep()) txt(c, T('轻点屏幕开始'), L.cx, ccy + 7 * u, '800 ' + Math.round(17 * u) + 'px ' + F_UI, '#f5f5f7', 'center', REDUCED ? 1 : 0.55 + 0.45 * Math.abs(Math.sin(nowMs / 420)));
      else txt(c, T('准备'), L.cx, ccy + 8 * u, '800 ' + Math.round(22 * u) + 'px ' + F_UI, '#7d7aff', 'center');
      for (var bd = 0; bd < 3; bd++) { c.fillStyle = bd <= idx ? '#7d7aff' : 'rgba(255,255,255,0.16)'; c.beginPath(); c.arc(L.cx - 14 * u + bd * 14 * u, ccy + 98 * u, 4 * u, 0, 6.2832); c.fill(); }
    }
    if (ended && failAt) { var fa = Math.min(1, (nowMs - failAt) / 600); c.fillStyle = 'rgba(12,7,26,' + (0.6 * fa) + ')'; c.fillRect(0, 0, L.w, L.h); txt(c, T('能量耗尽'), L.cx, L.h / 2, '900 ' + Math.round(34 * u) + 'px ' + F_UI, '#ff375f', 'center', fa); }
    else if (ended && fadeAt) { var fb = Math.min(1, (nowMs - fadeAt) / 900), won = cfg.target && st.score > cfg.target.score; txt(c, cfg.target ? (won ? T('超越了 ') + cfg.target.name + '！' : T('差一点超越 ') + cfg.target.name) : T('曲目完成'), L.cx, (L.farY + L.lineY) / 2, '900 ' + Math.round(30 * u) + 'px ' + F_UI, won ? '#ff9f0a' : '#f5f5f7', 'center', fb); }
  }
  function drawScore(c, x, y, size, align){
    var s = pad7(st.score), lead = (s.match(/^0*/) || [''])[0].slice(0, 6), rest = s.slice(lead.length);
    c.font = '700 ' + Math.round(size) + 'px ' + F_MONO;
    if (align === 'right') { var wr = c.measureText(rest).width; txt(c, rest, x, y, c.font, '#f5f5f7', 'right'); txt(c, lead, x - wr, y, c.font, '#86868b', 'right'); return; }
    if (align === 'center') x -= c.measureText(s).width / 2;
    var wl = c.measureText(lead).width; txt(c, lead, x, y, c.font, '#86868b'); txt(c, rest, x + wl, y, c.font, '#f5f5f7');
  }
  function energyBar(c, x, y, w, h){
    rr(c, x, y, w, h, h / 2); c.fillStyle = 'rgba(255,255,255,0.08)'; c.fill();
    var e = D.lose ? st.energy : 100, fw = Math.max(h, w * e / 100);
    var g = c.createLinearGradient(x, 0, x + w, 0); if (e < 25) { g.addColorStop(0, '#ff375f'); g.addColorStop(1, '#ff8aa0'); } else { g.addColorStop(0, '#5e5ce6'); g.addColorStop(1, '#5e5ce6'); }
    rr(c, x, y, fw, h, h / 2); c.fillStyle = g; c.fill();
  }
  function clipText(c, s, maxW){
    s = String(s || '');
    if (maxW <= 0 || c.measureText(s).width <= maxW) return s;
    var ell = '…', ew = c.measureText(ell).width, lo = 0, hi = s.length;
    while (lo < hi) { var mid = (lo + hi + 1) >> 1; if (c.measureText(s.slice(0, mid)).width + ew <= maxW) lo = mid; else hi = mid - 1; }
    return s.slice(0, lo).trimEnd() + ell;
  }
  function wrapTwoLines(c, s, maxW){
    s = String(s || '');
    if (maxW <= 0 || c.measureText(s).width <= maxW) return [s];
    var lo = 1, hi = s.length;
    while (lo < hi) { var mid = (lo + hi + 1) >> 1; if (c.measureText(s.slice(0, mid)).width <= maxW) lo = mid; else hi = mid - 1; }
    var cut = lo, sp = s.lastIndexOf(' ', cut);
    if (sp > cut * 0.45) cut = sp;
    return [s.slice(0, cut).trimEnd(), clipText(c, s.slice(cut).trimStart(), maxW)];
  }
  function drawCheer(c, x, y, size, align){
    if (!cheer) return; var age = (performance.now() - cheer.at) / 1000; if (age > 1.4) { cheer = null; return; }
    var al = age < 1.0 ? 1 : 1 - (age - 1.0) / 0.4, sz = REDUCED ? 1 : age < 0.12 ? 0.8 + 0.26 * (age / 0.12) : age < 0.24 ? 1.06 - 0.06 * ((age - 0.12) / 0.12) : 1;
    c.save(); c.translate(x, y); c.scale(sz, sz);
    txt(c, cheer.text, 0, 0, '900 ' + Math.round(size) + 'px ' + F_UI, cheer.color, align, al);
    txt(c, cheer.sub, 0, size * 0.75, '500 ' + Math.round(size * 0.45) + 'px ' + F_UI, '#a1a1a6', align, al);
    c.restore();
  }
  function drawHud(c, t, lineC){
    var u = L.u, m = L.m, w = L.w, h = L.h, combo = st.combo;
    var bumpK = (performance.now() - comboBump) / 120, bump = REDUCED || bumpK > 1 ? 1 : 1 + 0.15 * (1 - bumpK);
    var progress = Math.max(0, Math.min(1, t / songLen));
    if (!L.port) {
      var top = 12 * u + 22 * u;
      c.font = '800 ' + Math.round(14 * u) + 'px ' + F_DISP; var vw = c.measureText('VIPER').width;
      m = L.hl;
      txt(c, 'VIPER', m, top + 5 * u, c.font, '#f5f5f7'); txt(c, 'MIX', m + vw, top + 5 * u, c.font, '#7d7aff');
      var y0 = 84 * u;
      txt(c, T('得分'), m, y0, '500 ' + Math.round(11 * u) + 'px ' + F_UI, '#86868b');
      drawScore(c, m, y0 + 28 * u, 26 * u);
      var bw = Math.min(160 * u, L.cx - L.nearW / 2 - m - 24 * u);
      if (cfg.target) {
        var ld = chaseLead(), ahead = ld >= 0;
        c.font = '700 ' + Math.round(11 * u) + 'px ' + F_UI; txt(c, clipText(c, T('超越 ') + cfg.target.name, Math.max(bw, 60 * u)), m, y0 + 52 * u, c.font, '#ff9f0a');
        txt(c, pad7(cfg.target.score), m, y0 + 70 * u, '500 ' + Math.round(14 * u) + 'px ' + F_MONO, '#a1a1a6');
        txt(c, (ahead ? T('领先 +') : T('落后 −')) + fmtN(ld), m + bw, y0 + 70 * u, '700 ' + Math.round(11 * u) + 'px ' + F_UI, ahead ? '#409cff' : '#ff8aa0', 'right');
        rr(c, m, y0 + 76 * u, bw, 3 * u, 1.5 * u); c.fillStyle = 'rgba(255,255,255,0.08)'; c.fill();
        var mine = Math.min(1, st.score / Math.max(1, cfg.target.score)), pace = Math.min(1, st.judged / Math.max(1, notes.length));
        rr(c, m, y0 + 76 * u, Math.max(3 * u, bw * mine), 3 * u, 1.5 * u); c.fillStyle = ahead ? '#409cff' : '#7d7aff'; c.fill();
        c.fillStyle = '#ff9f0a'; c.fillRect(m + bw * pace - 1, y0 + 73 * u, 2, 9 * u);
      } else {
        txt(c, T('个人最佳 ↗'), m, y0 + 52 * u, '500 ' + Math.round(11 * u) + 'px ' + F_UI, '#86868b');
        txt(c, pad7(Math.max(pb, ended ? st.score : 0)), m, y0 + 70 * u, '500 ' + Math.round(14 * u) + 'px ' + F_MONO, '#a1a1a6');
      }
      txt(c, D.lose ? T('能量') : T('无失败模式'), m, y0 + 98 * u, '500 ' + Math.round(11 * u) + 'px ' + F_UI, '#86868b');
      txt(c, (D.lose ? Math.round(st.energy) : 100) + '%', m + bw, y0 + 98 * u, '500 ' + Math.round(11 * u) + 'px ' + F_MONO, '#f5f5f7', 'right');
      energyBar(c, m, y0 + 106 * u, bw, 8 * u);
      var maxTitleW = Math.max(60 * u, padX(0) - m - 16 * u);
      var titleFont = '700 ' + Math.round(13 * u) + 'px ' + F_UI;
      c.font = titleFont;
      var tLines = wrapTwoLines(c, cfg.song, maxTitleW);
      if (tLines.length > 1) {
        txt(c, tLines[0], m, h - 50 * u, titleFont, '#f5f5f7');
        txt(c, tLines[1], m, h - 34 * u, titleFont, '#f5f5f7');
      } else {
        txt(c, tLines[0], m, h - 34 * u, titleFont, '#f5f5f7');
      }
      var metaFont = '500 ' + Math.round(10 * u) + 'px ' + F_MONO;
      c.font = metaFont;
      txt(c, clipText(c, cfg.bpm + ' BPM · ' + mmss(t) + ' / ' + mmss(songLen), maxTitleW), m, h - 18 * u, metaFont, '#a1a1a6');
      var rx = L.hr;
      c.font = '500 ' + Math.round(11 * u) + 'px ' + F_MONO; var bpmw = c.measureText(cfg.bpm + ' BPM').width;
      txt(c, cfg.bpm + ' BPM', rx, y0, c.font, '#a1a1a6', 'right');
      txt(c, D.label, rx - bpmw - 14 * u, y0, '600 ' + Math.round(12 * u) + 'px ' + F_UI, '#f5f5f7', 'right');
      c.font = '600 ' + Math.round(12 * u) + 'px ' + F_UI; var lw = c.measureText(D.label).width;
      c.fillStyle = '#7d7aff'; c.beginPath(); c.arc(rx - bpmw - 14 * u - lw - 8 * u, y0 - 4 * u, 3 * u, 0, 6.2832); c.fill();
      if (combo >= 2) {
        c.save(); c.translate(rx, y0 + 76 * u); c.scale(bump, bump);
        txt(c, String(combo), 0, 0, '800 ' + Math.round(54 * u) + 'px ' + F_DISP, combo >= 100 ? '#ffd60a' : '#f5f5f7', 'right');
        c.restore();
        txt(c, T('连 击'), rx, y0 + 96 * u, '700 ' + Math.round(12 * u) + 'px ' + F_UI, lineC, 'right');
      }
      drawCheer(c, rx, y0 + 134 * u, 24 * u, 'right');
      c.fillStyle = 'rgba(255,255,255,0.06)'; c.fillRect(0, h - 4 * u, w, 4 * u);
      var pg = c.createLinearGradient(0, 0, w, 0); pg.addColorStop(0, '#5e5ce6'); pg.addColorStop(1, combo >= 100 ? '#ff9f0a' : '#5e5ce6'); c.fillStyle = pg; c.fillRect(0, h - 4 * u, w * progress, 4 * u);
    } else {
      // Upright, the score sits in the middle at the top, where the eye already is (client feedback "分数要显示中间");
      // it shrinks if a narrow screen would push it under the sound button.
      var ty = 66 * u, scx = L.cx, room = Math.max(40 * u, (w - Math.max(10, m) - 2 * (L.btnSize || 44) - 16) - scx);
      c.font = '700 ' + Math.round(28 * u) + 'px ' + F_MONO; var ssz = 28 * u * Math.min(1, room / (c.measureText('0000000').width / 2));
      txt(c, T('得分'), scx, ty - 4 * u, '500 ' + Math.round(11 * u) + 'px ' + F_UI, '#86868b', 'center');
      drawScore(c, scx, ty + 24 * u, ssz, 'center');
      if (cfg.target) {
        // Name and lead share one centred line: a long name gives way, the lead is always whole.
        var ld2 = chaseLead(), ah2 = ld2 >= 0, leadStr = (ah2 ? T('领先 +') : T('落后 −')) + fmtN(ld2);
        c.font = '700 ' + Math.round(11 * u) + 'px ' + F_UI;
        var leadW = c.measureText(leadStr).width, gapW = 8 * u, who = clipText(c, T('超越 ') + cfg.target.name, w - 2 * m - leadW - gapW), whoW = c.measureText(who).width;
        var tx = scx - (whoW + gapW + leadW) / 2;
        txt(c, who, tx, ty + 44 * u, c.font, '#ff9f0a'); txt(c, leadStr, tx + whoW + gapW, ty + 44 * u, c.font, ah2 ? '#409cff' : '#ff8aa0');
      }
      else txt(c, T('最佳 ') + pad7(pb), scx, ty + 44 * u, '500 ' + Math.round(11 * u) + 'px ' + F_MONO, '#a1a1a6', 'center');
      var cy = Math.max(ty + 30 * u, (L.btnBottom || 0) + 4 + 28 * u);
      if (combo >= 2) {
        c.save(); c.translate(w - m, cy); c.scale(bump, bump);
        txt(c, String(combo), 0, 0, '800 ' + Math.round(36 * u) + 'px ' + F_DISP, '#f5f5f7', 'right'); c.restore();
        txt(c, T('连 击'), w - m, cy + 16 * u, '700 ' + Math.round(11 * u) + 'px ' + F_UI, lineC, 'right');
      }
      var ey = L.farY - 26 * u;
      // Upright, the cheer sits in the gap between the score / combo and the energy bar, so it never hides a note.
      var gapTop = Math.max(ty + 44 * u, cy + 18 * u), gapBot = ey - 12 * u, csz = Math.max(12 * u, Math.min(22 * u, (gapBot - gapTop - 4 * u) / 1.3));
      drawCheer(c, L.cx, gapTop + csz * 0.95 + 2 * u, csz, 'center');
      txt(c, D.label, m, ey + 4 * u, '600 ' + Math.round(11 * u) + 'px ' + F_UI, '#f5f5f7');
      c.font = '600 ' + Math.round(11 * u) + 'px ' + F_UI; var dlw = c.measureText(D.label).width + 10 * u;
      var etxt = D.lose ? T('能量 ') + Math.round(st.energy) + '%' : T('无失败');
      c.font = '500 ' + Math.round(11 * u) + 'px ' + F_MONO; var ew = c.measureText(etxt).width + 10 * u;
      txt(c, etxt, w - m, ey + 4 * u, c.font, '#a1a1a6', 'right');
      energyBar(c, m + dlw, ey - 3 * u, w - 2 * m - dlw - ew, 6 * u);
      var by = L.padTop + L.padH + 26 * u;
      var timeStr = mmss(t) + ' / ' + mmss(songLen), timeFont = '500 ' + Math.round(11 * u) + 'px ' + F_MONO;
      c.font = timeFont; var timeW = c.measureText(timeStr).width;
      var pTitleFont = '700 ' + Math.round(12 * u) + 'px ' + F_UI;
      c.font = pTitleFont;
      txt(c, clipText(c, cfg.song, Math.max(60 * u, w - 2 * m - timeW - 10 * u)), m, by, pTitleFont, '#f5f5f7');
      txt(c, timeStr, w - m, by, timeFont, '#a1a1a6', 'right');
      c.fillStyle = 'rgba(255,255,255,0.08)'; rr(c, m, by + 10 * u, w - 2 * m, 3 * u, 1.5 * u); c.fill();
      var pg2 = c.createLinearGradient(m, 0, w - m, 0); pg2.addColorStop(0, '#5e5ce6'); pg2.addColorStop(1, '#5e5ce6'); c.fillStyle = pg2; rr(c, m, by + 10 * u, Math.max(3 * u, (w - 2 * m) * progress), 3 * u, 1.5 * u); c.fill();
    }
  }

  /* ---- overlay (pause / sync) ---- */
  function pauseInfo(){ var t = now(); return { song: cfg.song, diff: cfg.diff, diffLabel: D.label, time: mmss(t) + ' / ' + mmss(songLen), progress: Math.round(Math.max(0, Math.min(1, t / songLen)) * 100) + '%', score: pad7(st.score), combo: st.combo, energy: (D.lose ? Math.round(st.energy) : 100) + '%' }; }
  function showOverlay(name, props){
    hideOverlay();
    if (portraitMode && P_MAP[name]) name = P_MAP[name];
    overlay = document.createElement('div'); overlay.className = portraitMode ? 'overlay port' : 'overlay';
    var fr = document.createElement('div'); fr.className = 'frame'; overlay.appendChild(fr);
    layer.appendChild(overlay); overlay._inst = mount(name, props || {}, fr); fitFrame(fr, DEFS[name]);
    overlay._frame = fr; overlay._name = name;
    requestAnimationFrame(function(){ if (overlay) overlay.classList.add('in'); });
  }
  function hideOverlay(){ if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay); overlay = null; }
  G.pause = function(){
    if (!G.active || paused || ended) return;
    paused = true;
    if (useAudio) { try { actx.suspend(); } catch (e) {} } else pausedAt = performance.now();
    releaseAll();
    document.body.classList.add('paused');
    showOverlay('Pause.dc.html', { info: pauseInfo() });
  };
  G.resume = function(){
    if (!G.active || !paused) return;
    env.stopClicks();
    hideOverlay(); document.body.classList.remove('paused');
    if (useAudio) { try { actx.resume(); } catch (e) {} } else pauseOffset += performance.now() - pausedAt;
    paused = false; grace = now() + 0.5;
  };
  G.overlayNav = function(file){
    if (file === 'Gameplay.dc.html') {
      var nd = env.pauseDiff();
      if (nd && nd !== cfg.diff) env.restart(Object.assign({}, cfg, { diff: nd }), portraitMode); else G.resume();
      return;
    }
    if (file === 'Countdown.dc.html') { env.restart(cfg, portraitMode); return; }
    if (file === 'SyncTest.dc.html') { showOverlay('SyncTest.dc.html', {}); return; }
    if (file === 'Pause.dc.html' || file === 'PortraitPause.dc.html') { env.stopClicks(); showOverlay('Pause.dc.html', { info: pauseInfo() }); return; }
    env.go(file);
  };

  /* ---- the phone kept the sound asleep ----
     iPhones only let sound start inside a tap. If the song had to download first, Safari can still hold the
     game's sound clock, which is also the game's clock: it stood on 准备 and taps did nothing until a refresh.
     Now the countdown says 轻点屏幕开始 and the next tap anywhere wakes it. */
  function asleep(){ return !!(G.active && useAudio && actx && actx.state !== 'running' && !paused && !ended); }
  function wake(){ if (asleep()) { try { var p = actx.resume(); if (p && p.catch) p.catch(function(){}); } catch (e) {} } }
  ['touchend', 'pointerup', 'click', 'keydown'].forEach(function(n){ document.addEventListener(n, wake, true); });

  /* ---- lifecycle ---- */
  G.start = function(c, o){
    teardown(); relabel();
    cfg = c; D = DIFF[c.diff] || DIFF.normal; portraitMode = !!(o && o.portrait); keymap = env.keys(); soundOn = env.sound();
    build(c);
    // Scores are scaled to the song: every note perfect is always maxScore(bpm, level), however many notes the chart has.
    var dn = env.maxScore(c.bpm, c.diff) / 1000;
    unit = notes.length ? dn / notes.length : 1; leadState = 0; lastFlip = 0;
    st = { score: 0, combo: 0, maxCombo: 0, p: 0, g: 0, gd: 0, m: 0, energy: 100, pstreak: 0, mstreak: 0, low: false, judged: 0 };
    particles = []; rings = []; beams = []; ghosts = []; padHit = [0, 0, 0, 0]; pops = [null, null, null, null]; flash = [0, 0, 0, 0]; pressed = [0, 0, 0, 0]; holdBy = [null, null, null, null];
    document.body.classList.remove('paused'); cheer = null; climaxShown = false; paused = false; ended = false; nIdx = 0; drawStart = 0; ptrLane = {}; grace = 0; lastFrame = 0; failAt = 0; fadeAt = 0;
    pb = env.best(c) || 0; tapShift = env.tapShift(); tapSamples = [];
    useAudio = initAudio();
    createLayer();
    if (useAudio) { outLat = actx.outputLatency || actx.baseLatency || 0; t0 = actx.currentTime + 0.4; evIdx = 0; schedId = setInterval(schedule, 25); schedule(); }
    else { perfStart = performance.now() + 400; pauseOffset = 0; }
    G.active = true;
    raf = requestAnimationFrame(frame);
  };
  function teardown(){
    clearInterval(schedId); schedId = 0; cancelAnimationFrame(raf); raf = 0;
    if (srcNode) { try { srcNode.stop(); } catch (e) {} srcNode = null; }
    if (master) { var mm = master; try { mm.gain.setTargetAtTime(0, actx.currentTime, 0.04); } catch (e) {} setTimeout(function(){ try { mm.disconnect(); if (mm._comp) mm._comp.disconnect(); } catch (e) {} }, 250); master = null; }
    if (actx && actx.state === 'suspended') { try { actx.resume(); } catch (e) {} }
    overlay = null; ptrLane = {};
  }
  G.stop = function(){ document.body.classList.remove('paused'); teardown(); G.active = false; L = null; layer = null; box = null; };
  G.resize = function(){ resize(); };
  G.isPortrait = function(){ return portraitMode; };
  G.config = function(){ return cfg; };
  // Browser tests on this computer only (shell.js: localhost with ?test): look at the notes, press lanes.
  if (env.debug) G.debug = { notes: function(){ return notes; }, now: now, press: press, release: release, state: function(){ return st; }, climax: function(){ return [climaxT, climaxEnd]; } };
  Object.defineProperty(G, 'paused', { get: function(){ return paused; } });
  // Sound has to start inside the tap that starts a song (phones), even if the song still has to load.
  G.unlock = function(){
    try {
      var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      if (!actx) { actx = new AC({ latencyHint: 'interactive' }); var len = actx.sampleRate; noiseBuf = actx.createBuffer(1, len, actx.sampleRate); var d = noiseBuf.getChannelData(0); for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1; }
      if (actx.state !== 'running') actx.resume();
      // older iPhones also want a sound to start inside the tap: a silent one
      var sb = actx.createBufferSource(); sb.buffer = actx.createBuffer(1, 1, 22050); sb.connect(actx.destination); sb.start(0);
    } catch (e) {}
  };
  // The original tracks' music as a recording, for the song list's 试听 (preview).
  G.renderSynth = function(c){
    var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext; if (!OAC || G.active) return Promise.reject(new Error('busy'));
    var keep = [actx, master, noiseBuf, notes, events, beat, songLen, climaxT, endT, D];
    D = DIFF[c.diff] || DIFF.normal; buildSynth(c);
    var rate = 32000, off = new OAC(1, Math.ceil((songLen + 2) * rate), rate), ev = events;
    actx = off; master = off.createGain(); master.gain.value = 0.6; var comp = off.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; master.connect(comp); comp.connect(off.destination);
    noiseBuf = off.createBuffer(1, rate, rate); var nd = noiseBuf.getChannelData(0); for (var i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    try { ev.forEach(function(e){ try { e.f(e.t); } catch (err) {} }); }
    finally { actx = keep[0]; master = keep[1]; noiseBuf = keep[2]; notes = keep[3]; events = keep[4]; beat = keep[5]; songLen = keep[6]; climaxT = keep[7]; endT = keep[8]; D = keep[9]; }
    return off.startRendering();
  };
  G.tapShift = function(){ return tapShift; };
  G.setPortrait = function(p){ portraitMode = !!p; resize(); };
    return G;
}
