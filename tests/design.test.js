// The design screens (screens.js from the prototype) and the game behind them: shell.js, vm.js, play.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const read = f => readFileSync(new URL('../dist/' + f, import.meta.url), 'utf8');
const V = await import('../dist/vm.js');
const LOGIC = await import('../dist/screens-logic.js');
const { default: SCREENS } = await import('../dist/screens.js');

test('screens.js is what the prototype, the screen scripts and the patches make now', () => {
  execFileSync('node', [new URL('../scripts/import-design.mjs', import.meta.url).pathname, '--check']);
});

test('every screen that shows data calls a screen function that exists, and the main flow is there', () => {
  let calls = 0;
  for (const [name, d] of Object.entries(SCREENS.screens)) {
    for (const [, fn] of d.script.matchAll(/VM\.screens\.(\w+)\(/g)) { assert.equal(typeof LOGIC[fn], 'function', name + ' calls ' + fn); calls++; }
  }
  assert.ok(calls >= 20, 'screen scripts: ' + calls);
  for (const n of ['Main', 'SongSelect', 'Leaderboard', 'Results', 'ResultsFailed', 'Pause', 'Settings', 'SyncTest', 'Preparing', 'PrepareFailed'])
    for (const name of [n, 'Portrait' + n]) assert.ok(SCREENS.screens[name + '.dc.html'], name + ' is missing');
  assert.ok(SCREENS.screens['ShareCard.dc.html'] && SCREENS.screens['DesktopKeys.dc.html']);
});

test('season 2: the server never refuses a perfect game, and caps it at the game\'s own maximum', () => {
  const api = readFileSync(new URL('../functions/api/[[path]].js', import.meta.url), 'utf8');
  const scale = eval('(' + /const SCALE2 = (\{[^}]+\})/.exec(api)[1] + ')'), body = /const maxScore2 = \(bpm, difficulty\) => ([^;]+);/.exec(api)[1];
  const server = new Function('bpm', 'difficulty', 'SCALE2', 'return ' + body);
  for (const [ui, engine] of Object.entries(V.ENGINE)) for (let bpm = 60; bpm <= 220; bpm += 7) assert.equal(server(bpm, engine, scale), V.maxScore(bpm, ui), `${ui} at ${bpm} BPM`);
  assert.match(api, /maxScore2\(bpm, difficulty\) \+ notes/, 'rounding room: one point per note');
  assert.match(api, /seasonOf = url => \(Number\(url\.searchParams\.get\('season'\)\) === 2 \? 2 : 1\)/, 'older pages read season 1');
});

test('Fever comes after the opening of a song, and before its last 12 seconds', () => {
  let checked = 0;
  for (const s of V.BUILTIN.filter(s => s.kind === 'recorded')) {
    const f = V.feverOf(s.analysis); if (!f) continue;
    assert.ok(f.from >= 8 && f.from < Math.min(s.duration, 120) - 12, s.id + ' Fever at ' + f.from);
    assert.ok(f.k1 - f.k0 >= 16, s.id + ' Fever is at least four bars');
    checked++;
  }
  assert.ok(checked >= 5, 'songs with a Fever: ' + checked);
});

test('in Fever, the extra second lanes land with a note and never inside a hold', async () => {
  const { makeAudioChart } = await import('../dist/beat-analysis.js'), { limitChart } = await import('../dist/engine.js');
  const s = V.song('mohicans'), f = V.feverOf(s.analysis);
  for (const diff of ['normal', 'expert']) {
    const plain = limitChart(makeAudioChart(s.analysis, V.ENGINE[diff]), 120), more = V.feverDoubles(plain, f, diff);
    const added = more.length - plain.length;
    assert.ok(added > (diff === 'expert' ? 8 : 4), diff + ' added ' + added);
    for (const n of more) for (const h of more) if (h !== n && h.type === 'hold' && h.lane === n.lane) assert.ok(n.time < h.time - 0.05 || n.time > h.time + h.duration + 0.1 || n === h, `${diff}: lane ${n.lane} at ${n.time} inside a hold`);
    assert.equal(V.feverDoubles(plain, f, 'chill').length, plain.length, 'Chill gets no extra notes');
    for (const n of more) for (const m of more) if (m !== n && m.lane === n.lane && m.time >= n.time) assert.ok(m.time - n.time - (n.duration || 0) >= 0.179, `${diff}: lane ${n.lane} used again too soon at ${m.time}`);
  }
});

test('the sound delay from Settings moves the whole clock; the learned tap delay moves judging only', () => {
  const play = read('play.js');
  assert.match(play, /function now\(\)\{ var lat = env\.latency\(\) \/ 1000;/);
  assert.match(play, /var t = now\(\) - tapShift;/);
  assert.match(play, /render\(t\);/);
  assert.match(play, /if \(tapSamples\.length >= 8\) \{ var step = env\.syncStep\(tapSamples\);/);
});

test('timing windows: the prototype\'s three levels, plus Challenge at ±45 ms', () => {
  const play = read('play.js');
  assert.match(play, /chill: \{ label: T\('轻松'\), A: 2\.0, win: \[0\.09, 0\.16, 0\.24\]/);
  assert.match(play, /expert: \{ label: T\('高手'\), A: 1\.25, win: \[0\.06, 0\.11, 0\.17\]/);
  assert.match(play, /challenge: \{ label: T\('挑战'\), A: 1\.25, win: \[0\.045, 0\.075, 0\.1\]/);
});

test('English covers every text the game shows, and keeps every hole and glued space', async () => {
  const missing = JSON.parse(execFileSync('node', [new URL('../scripts/collect-strings.mjs', import.meta.url).pathname]).toString());
  assert.deepEqual(Object.keys(missing), [], 'no English for: ' + Object.keys(missing).slice(0, 8).join(' | '));
  const { default: EN } = await import('../dist/en.js');
  const holes = s => (s.match(/\{\{[^}]*\}\}|\{\w+\}/g) || []).sort().join('|');
  for (const [zh, en] of Object.entries(EN)) {
    assert.equal(holes(en), holes(zh), zh);
    assert.equal(/^\s/.test(en), /^\s/.test(zh), 'leading space: ' + zh);
    assert.equal(/\s$/.test(en), /\s$/.test(zh), 'trailing space: ' + zh);
  }
});

test('the game never turns a string into code, so a site with a strict CSP (no unsafe-eval) can run it', async () => {
  const { readdirSync } = await import('node:fs');
  for (const f of readdirSync(new URL('../dist/', import.meta.url)).filter(f => f.endsWith('.js'))) {
    const code = read(f).replace(/^\s*\/\/.*$/gm, '');
    assert.doesNotMatch(code, /\bnew Function\s*\(|(^|[^.\w])eval\s*\(|setTimeout\(\s*['"`]/, f);
  }
  const { default: make } = await import('../dist/screen-classes.js');
  const classes = make(class {});
  for (const name of Object.keys(SCREENS.screens)) assert.equal(typeof classes[name], 'function', name);
});

test('same-origin rankings API, VIPERMIX songs ranked, phone uploads local only, exact leave link', () => {
  assert.doesNotMatch(read('ranking.js'), /piano-6x1\.pages\.dev/);
  assert.match(read('ranking.js'), /\/api\/game\/v1\//);
  assert.equal(V.ranked({ kind: 'recorded' }), true);
  assert.equal(V.ranked({ kind: 'vipermix' }), true);
  assert.equal(V.ranked({ kind: 'upload' }), false);
  assert.doesNotMatch(read('shell.js'), /\/VIPERMIX\/\.test/);
});

test('"how were the notes?": the link shows once per song and level, never for a phone upload', () => {
  const song = { id: 'mohicans', kind: 'recorded' }, upload = { id: 'up-1', kind: 'upload' }, sent = new Set();
  const before = globalThis.window;
  globalThis.window = { VM: { ...V, song: id => (id === 'up-1' ? upload : song), canRateNotes: s => V.ranked(s), notesRated: (id, d) => sent.has(id + d) } };
  try {
    for (const fn of [LOGIC.results, LOGIC.resultsFailed]) {
      sent.clear();
      const at = (id, diff) => { const v = fn({ props: { result: { id, diff, song: 'x', total: 1 } } }); return [v.askNotes, v.notesSent, v.songId, v.diff]; };
      assert.deepEqual(at('mohicans', 'expert'), [true, false, 'mohicans', 'expert']);
      sent.add('mohicansexpert');
      assert.deepEqual(at('mohicans', 'expert'), [false, true, 'mohicans', 'expert']);
      assert.deepEqual(at('mohicans', 'normal').slice(0, 2), [true, false], 'another level can still be answered');
      assert.deepEqual(at('up-1', 'normal').slice(0, 2), [false, false]);
    }
  } finally { globalThis.window = before; }
  for (const n of ['Results', 'PortraitResults', 'ResultsFailed', 'PortraitResultsFailed']) assert.match(SCREENS.screens[n + '.dc.html'].markup, /data-action="rateNotes"/, n);
});

test('排行榜 has 本周 and 全部 only: no season tab', () => {
  const before = globalThis.window;
  globalThis.window = { innerWidth: 852, innerHeight: 393, VM: { ...V, songsBoard: () => ({}) } };
  try { assert.deepEqual(LOGIC.leaderboard({ props: {}, state: { board: 'song' }, setState() {} }).periods.map(p => p.label), ['本周', '全部'].map(x => V.T(x))); }
  finally { globalThis.window = before; }
});

test('bests from before the new notes still count, and the higher score wins', async () => {
  const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const saved = { 'vm2-best': { 'mohicans|normal': { score: 500, rank: 'A' }, 'awan-nano|normal': { score: 900, rank: 'S' }, 'abcdefu|chill': { score: 100, rank: 'C' } },
    'vm2-best-s3': { 'mohicans|normal': { score: 700, rank: 'S' }, 'awan-nano|normal': { score: 800, rank: 'A' } } };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => (saved[k] ? JSON.stringify(saved[k]) : null), setItem() {}, removeItem() {} } });
  try {
    const fresh = await import('../dist/vm.js?both-seasons');
    assert.deepEqual([fresh.best('mohicans', 'normal'), fresh.best('awan-nano', 'normal'), fresh.best('abcdefu', 'chill')].map(b => b && b.score), [700, 900, 100]);
  } finally { if (before) Object.defineProperty(globalThis, 'localStorage', before); else delete globalThis.localStorage; }
});
