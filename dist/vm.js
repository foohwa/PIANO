// The game's data for the design screens (shell.js puts it on window.VM, where each screen's script finds
// it): the songs, your best scores and last game, settings, the online rankings, and your own songs
// (from this phone, and on vipermix.cc the ones in your VIPERMIX library).
import { SONGS } from './songs.js?v=2252b6a62a';
import { CLASSICS, makeScoreChart } from './classics.js?v=6d7710a974';
import { SONG_LIMIT, SONG_FADE, limitChart, syncStep } from './engine.js?v=485a892415';
import { makeAudioChart, beatMap, ANALYSIS_VERSION } from './beat-analysis.js?v=5dfff0c653';
import { Soundtrack } from './audio.js?v=10a134baf2';
import * as R from './ranking.js?v=6d07ddef86';
import EN from './en.js?v=e21abefbea';
import { loadMemberSongs, loadChart } from './member-songs.js?v=44df8e9811';

const store = {
  get(key, fallback) { try { const v = JSON.parse(localStorage.getItem(key)); return v == null ? fallback : v; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} },
};

// ---------------------------------------------------------------- language
// Screens are written in Chinese; English comes from en.js (whole strings, or the pieces a string is built from).
let lang = store.get('vm2-lang', null) || (/^zh/i.test(navigator.language || '') ? 'zh' : 'en');
export function T(zh, vars) {
  let s = lang === 'en' && EN[zh] != null ? EN[zh] : zh;
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] == null ? '' : String(vars[k])));
  return s;
}

// ---------------------------------------------------------------- levels and scores
export const LEVELS = ['chill', 'normal', 'expert'];
export const ENGINE = { chill: 'easy', normal: 'normal', expert: 'hard', challenge: 'challenge' };
export const LABEL = { chill: '轻松', normal: '普通', expert: '高手', challenge: '挑战' };
export const COLOR = { chill: '#409cff', normal: '#7d7aff', expert: '#ff9f0a', challenge: '#ffb340' };
const MUL = { chill: 0.36, normal: 1, expert: 2.09, challenge: 2.5 };
// Every note perfect = this score, whatever the chart: the song's tempo sets how many notes it "should" have.
export const maxScore = (bpm, diff) => Math.round(Math.round(Math.max(60, Math.min(220, bpm || 120)) * 2.38) * (MUL[diff] || 1)) * 1000;
export const rankOf = acc => (acc >= 98 ? 'S' : acc >= 92 ? 'A' : acc >= 80 ? 'B' : acc >= 65 ? 'C' : 'D');
export const RANK_COLOR = { S: '#ff9f0a', A: '#7d7aff', B: '#409cff', C: '#a1a1a6', D: '#ff8aa0' };
export const fmt = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
export const pad7 = n => String(Math.max(0, Math.round(n))).padStart(7, '0');
export const mmss = t => { t = Math.max(0, Math.round(t)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };

// ---------------------------------------------------------------- songs
const KEY_ZH = { major: '大调', minor: '小调' };
const keyText = k => (k && k.name ? k.name + ' ' + T(KEY_ZH[k.mode] || '') : '');
// Five little bars for a song's card: how loud it is through the song.
function barsOf(waveform) {
  if (!Array.isArray(waveform) || !waveform.length) return [14, 20, 16, 24, 12];
  const out = [];
  for (let i = 0; i < 5; i++) {
    const part = waveform.slice(Math.floor(i * waveform.length / 5), Math.floor((i + 1) * waveform.length / 5));
    out.push(part.length ? part.reduce((a, b) => a + b, 0) / part.length : 0);
  }
  const top = Math.max(...out) || 1;
  return out.map(v => Math.round(8 + 20 * v / top));
}
const RECORDED = SONGS.map((s, i) => ({ id: s.id, title: s.title, bpm: s.bpm, duration: s.duration, kind: 'recorded', file: s.file, analysis: s.analysis,
  key: s.analysis.key && s.analysis.key.fit >= 0.6 ? s.analysis.key : null, bars: barsOf(s.analysis.waveform), tone: i % 4 }));
// The three original tracks are composed by the game itself (play.js), as in the design prototype.
const SYNTH = [
  { id: 'midnight', title: '午夜回路 Midnight Circuit', bpm: 128, bars: [26, 12, 26, 12, 26], tone: 1 },
  { id: 'afterglow', title: '余晖 Afterglow', bpm: 110, bars: [8, 14, 20, 14, 8], tone: 0 },
  { id: 'velocity', title: '极速 Terminal Velocity', bpm: 150, bars: [28, 24, 28, 24, 28], tone: 2 },
].map(s => ({ ...s, kind: 'synth', duration: 23 * 4 * 60 / s.bpm }));
const CLASSICAL = CLASSICS.map((c, i) => ({ id: c.id, title: c.title, titleZh: c.titleZh, composer: c.composer, bpm: c.bpm, duration: c.duration, kind: 'classical',
  key: c.key, piece: c, bars: [12, 22, 16, 26, 14].map((h, j) => h + ((i + j) % 3) * 2), tone: (i + 2) % 4 }));
export const BUILTIN = [...RECORDED, ...SYNTH, ...CLASSICAL];

export const titleOf = s => (s ? (s.kind === 'classical' ? (lang === 'zh' ? s.titleZh + ' · 贝多芬' : s.title + T(' · 贝多芬')) : s.kind === 'synth' ? T(s.title) : s.title) : '');
export const levelsOf = s => (s && s.kind === 'classical' ? ['challenge'] : LEVELS);
export const ranked = s => !!s && s.kind !== 'upload';   // built-in and VIPERMIX songs rank online; phone uploads stay local

// Your own songs ("我的歌"): picked from the phone, analysed once, kept on this device (IndexedDB).
let mine = [];
const DB_NAME = 'vipermix-songs';
function idb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('songs', { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error);
  });
}
async function idbAll() { const db = await idb(); return new Promise((res, rej) => { const r = db.transaction('songs').objectStore('songs').getAll(); r.onsuccess = () => res(r.result || []); r.onerror = () => rej(r.error); }); }
async function idbPut(v) { const db = await idb(); return new Promise((res, rej) => { const tx = db.transaction('songs', 'readwrite'); tx.objectStore('songs').put(v); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); }
async function idbDelete(id) { const db = await idb(); return new Promise((res, rej) => { const tx = db.transaction('songs', 'readwrite'); tx.objectStore('songs').delete(id); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); }
const asMine = (r, i) => ({ id: r.id, title: r.title, bpm: Math.round(r.analysis.bpm), duration: r.analysis.duration, kind: 'upload', analysis: r.analysis, bytes: r.bytes,
  key: r.analysis.key && r.analysis.key.fit >= 0.6 ? r.analysis.key : null, bars: barsOf(r.analysis.waveform), tone: i % 4, added: r.added });
export async function loadMine() {
  try { mine = (await idbAll()).sort((a, b) => b.added - a.added).map(asMine); } catch { mine = []; }
  return mine;
}
// On vipermix.cc (/game/) 我的歌 also lists the songs the member bought, claimed or uploaded there
// (/api/game/songs, with their login). Anywhere else the API isn't there and this list stays empty.
export const ON_SITE = !!globalThis.location && location.pathname.startsWith('/game');
let site = [];
const asSite = (t, i) => ({ ...t, id: t.id, kind: 'vipermix', cover: t.cover || null, chartReady: t.chartReady !== false, bpm: t.bpm || 0, duration: t.duration || SONG_LIMIT, key: null, bars: [14, 20, 16, 24, 12], tone: i % 4 });
export async function loadSite() {
  if (!ON_SITE) return site;
  try { site = (await loadMemberSongs()).map(asSite); } catch { site = []; }
  return site;
}
export const siteSongs = () => site;
// A VIPERMIX song's notes are made on the site's server (the same analyzePcm); the first time takes a few seconds.
export async function siteChart(s, onWait) {
  if (s.analysis) return s;
  await loadChart(s, { onWait });
  s.chartReady = true;
  s.bpm = Math.round(s.analysis.bpm || s.bpm || 0);
  s.key = s.analysis.key && s.analysis.key.fit >= 0.6 ? s.analysis.key : null;
  s.bars = barsOf(s.analysis.waveform);
  return s;
}
export const mineSongs = () => mine;
export const song = key => BUILTIN.find(s => s.id === key) || mine.find(s => s.id === key) || site.find(s => s.id === key) || BUILTIN.find(s => s.title === key || titleOf(s) === key) || mine.find(s => s.title === key) || null;
export async function removeMine(id) { await idbDelete(id); await loadMine(); }

// Finds a song's beats and notes in a worker, so the screen keeps moving.
function analyse(buffer, onProgress) {
  const channels = [];
  for (let c = 0; c < Math.min(2, buffer.numberOfChannels); c++) channels.push(buffer.getChannelData(c).slice());
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./analyze-worker.js?v=801267528d', import.meta.url), { type: 'module' });
    const fail = (message, code) => { w.terminate(); reject(Object.assign(new Error(message), { code })); };
    w.onmessage = e => { if (e.data.progress != null) onProgress && onProgress(e.data.progress); if (e.data.analysis) { w.terminate(); resolve(e.data.analysis); } if (e.data.error) fail(e.data.error, 'analysis'); };
    w.onerror = () => fail('worker', 'analysis');
    w.postMessage({ channels, sampleRate: buffer.sampleRate }, channels.map(c => c.buffer));
  });
}
// A song saved with an older version's notes gets new ones when it is picked again.
// If that fails, the notes it has still play.
const refreshing = new Map();
function refresh(s, onProgress) {
  if (s.analysis.version === ANALYSIS_VERSION) return Promise.resolve(s);
  if (!refreshing.has(s.id)) refreshing.set(s.id, (async () => {
    try {
      const analysis = await analyse(await bufferOf(s), p => onProgress && onProgress(5 + Math.round(p * 90)));
      Object.assign(s, asMine({ id: s.id, title: s.title, analysis, bytes: s.bytes, added: s.added }, s.tone));
      if (mine.some(m => m.id === s.id)) await idbPut({ id: s.id, title: s.title, analysis, bytes: s.bytes, added: s.added });
    } catch {} finally { refreshing.delete(s.id); }
    return s;
  })());
  return refreshing.get(s.id);
}

// Analysing a song you picked (the "正在准备音符" screen): decode, then find the beats in a worker.
let preparing = null;
export const preparingNow = () => preparing;
export async function addSong(file, onProgress) {
  if (!file) throw new Error('nofile');
  if (file.size > 80 * 1024 * 1024) throw Object.assign(new Error('toobig'), { code: 'toobig' });
  const bytes = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', bytes), id = 'u-' + [...new Uint8Array(digest)].slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('');
  const known = mine.find(s => s.id === id); if (known) return refresh(known, onProgress);
  preparing = { title: file.name.replace(/\.[^.]+$/, '').slice(0, 60), progress: 0 };
  onProgress && onProgress(2);
  let buffer;
  try { buffer = await audio.decode(bytes.slice(0)); } catch { throw Object.assign(new Error('decode'), { code: 'decode' }); }
  if (buffer.duration < 5) throw Object.assign(new Error('short'), { code: 'short' });
  if (buffer.duration > 15 * 60) throw Object.assign(new Error('long'), { code: 'long' });
  const analysis = await analyse(buffer, p => { preparing.progress = 5 + Math.round(p * 90); onProgress && onProgress(preparing.progress); });
  await idbPut({ id, title: preparing.title, analysis, bytes, added: Date.now() });
  await loadMine();
  preparing = null; onProgress && onProgress(100);
  return mine.find(s => s.id === id);
}

// ---------------------------------------------------------------- audio for songs
export const audio = new Soundtrack();
// Downloading a song tells watchLoad's listener how far it is (0–1), for the loading card's percentage.
let loadWatch = null;
export function watchLoad(fn) { loadWatch = fn; }
async function download(url, init) {
  const r = await fetch(url, init);
  if (!r.ok) throw new Error('fetch');
  const total = +r.headers.get('content-length') || 0;
  if (!total || !r.body || !r.body.getReader) return r.arrayBuffer();
  const reader = r.body.getReader(), parts = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); got += value.length;
    if (loadWatch) loadWatch(Math.min(1, got / total));
  }
  const out = new Uint8Array(got);
  let at = 0; for (const part of parts) { out.set(part, at); at += part.length; }
  return out.buffer;
}
const buffers = new Map();
async function bufferOf(s) {
  if (buffers.has(s.id)) return buffers.get(s.id);
  let p;
  if (s.kind === 'classical') p = audio.renderScore(s.piece);
  else if (s.kind === 'upload') p = audio.decode(s.bytes.slice(0));
  // A VIPERMIX song asks for its first ~3 minutes only (Range), so a long song never fills a phone's memory.
  else if (s.kind === 'vipermix') p = download(s.url, { credentials: 'same-origin', headers: s.range ? { Range: s.range } : {} }).then(b => audio.decode(b));
  else p = download(new URL(s.file, import.meta.url)).then(b => audio.decode(b));
  // Only a few decoded songs stay in memory.
  buffers.set(s.id, p); if (buffers.size > 3) buffers.delete(buffers.keys().next().value);
  try { return await p; } catch (e) { buffers.delete(s.id); throw e; }
}
// The peak of the song (Fever): a stretch of at least four bars where the song hits hardest, not at the
// very start: the first one after a fifth of the song (or 15 s), else the longest one after 8 s.
export function feverOf(analysis) {
  const { beats, levels } = beatMap(analysis), length = Math.min(analysis.duration || 0, SONG_LIMIT), runs = [];
  for (let k = 0; k < levels.length; k++) {
    if (levels[k] !== 2) continue;
    let j = k; while (j < levels.length && levels[j] === 2) j++;
    if (j - k >= 16) runs.push({ from: beats[k], to: beats[Math.min(j, beats.length - 1)], k0: k, k1: j });
    k = j;
  }
  const usable = runs.filter(r => r.from < length - 12);
  const run = usable.find(r => r.from >= Math.max(15, length * 0.2)) || usable.filter(r => r.from >= 8).sort((a, b) => (b.k1 - b.k0) - (a.k1 - a.k0))[0];
  return run ? { ...run, beats, levels } : null;
}
// In Fever the notes come thicker: more two-lane hits (Normal on the 1st and 3rd beat of a bar, Expert on every beat).
export function feverDoubles(notes, fever, diff) {
  if (!fever || diff === 'chill') return notes;
  const out = notes.slice(), busy = (lane, time) => out.some(n => n.lane === lane && time > n.time - 0.18 && time < n.time + (n.duration || 0) + 0.18);
  for (let k = fever.k0; k < fever.k1; k++) {
    if (diff === 'normal' && (k - fever.k0) % 2) continue;
    const time = fever.beats[k], first = out.find(n => n.type === 'tap' && Math.abs(n.time - time) < 0.06);
    if (!first || out.some(n => n !== first && Math.abs(n.time - first.time) < 0.002)) continue;
    let second = (first.lane + 2) % 4; if (busy(second, first.time)) second = (first.lane + 1) % 4; if (busy(second, first.time)) continue;
    out.push({ id: out.length, lane: second, time: first.time, type: 'tap', duration: 0, status: 'pending' });
  }
  return out.sort((a, b) => a.time - b.time || a.lane - b.lane);
}
// What the game needs to play a song: audio, notes, length, Fever. Synth tracks need nothing (play.js composes them).
export async function prepare(s, diff) {
  if (s.kind === 'synth') return null;
  const buffer = await bufferOf(s);
  if (s.kind === 'classical') return { buffer, bpm: s.bpm, notes: makeScoreChart(s.piece), length: s.duration + 1.5, fade: 0 };
  if (s.kind === 'vipermix') await siteChart(s);
  if (s.kind === 'upload') await refresh(s);
  // A VIPERMIX song's audio is only its first ~3 minutes: the round ends where that audio ends, with the fade.
  const length = Math.min(s.duration, SONG_LIMIT, s.kind === 'vipermix' ? buffer.duration : Infinity);
  const fade = s.duration > SONG_LIMIT || s.duration > length + 1 ? SONG_FADE : 0, fever = feverOf(s.analysis);
  const notes = feverDoubles(limitChart(makeAudioChart(s.analysis, ENGINE[diff]), length), fever, diff);
  return { buffer, bpm: s.analysis.bpm || s.bpm, notes, length, fade, climax: fever ? fever.from : null, climaxEnd: fever ? Math.min(fever.to, length) : null };
}
export const noteCount = (s, diff) => { try { if (s.kind === 'synth') return Math.round(s.bpm * 2.38 * MUL[diff] * 0.9); if (s.kind === 'classical') return makeScoreChart(s.piece).length; return limitChart(makeAudioChart(s.analysis, ENGINE[diff]), Math.min(s.duration, SONG_LIMIT)).length; } catch { return 0; } };

// ---------------------------------------------------------------- settings, bests, last game
const DEFAULTS = { orient: 'auto', latency: 0, keys: ['Z', 'X', '<', '>'], sound: true, tapShift: 0 };
export const settings = Object.assign({}, DEFAULTS, store.get('vm2-settings', {}));
export function setSetting(key, value) { settings[key] = value; store.set('vm2-settings', settings); }
export function setLang(l) { lang = l === 'en' ? 'en' : 'zh'; store.set('vm2-lang', lang); document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN'; }
export const getLang = () => lang;

// Seasons 2 and 3 are one ranking, so bests from before the new notes ('vm2-best') count too: the higher one wins.
const BESTS = 'vm2-best-s3', bests = store.get(BESTS, {});
for (const [k, b] of Object.entries(store.get('vm2-best', {}))) if (b && b.score > 0 && !(bests[k] && bests[k].score >= b.score)) bests[k] = b;
export const best = (id, diff) => bests[id + '|' + diff] || null;
export function saveBest(id, diff, r) { const k = id + '|' + diff; if (!bests[k] || r.score > bests[k].score) { bests[k] = { score: r.score, rank: r.rank, acc: r.accuracy, combo: r.maxCombo, at: Date.now() }; store.set(BESTS, bests); return true; } return false; }
export const bestRank = id => { let top = null; for (const d of [...LEVELS, 'challenge']) { const b = best(id, d); if (b && (!top || 'SABCD'.indexOf(b.rank) < 'SABCD'.indexOf(top))) top = b.rank; } return top; };
export const last = () => { const l = store.get('vm2-last', null), s = l && song(l.id); return s ? { song: s, diff: levelsOf(s).includes(l.diff) ? l.diff : levelsOf(s)[0] } : null; };
export const setLast = (id, diff) => store.set('vm2-last', { id, diff });

// ---------------------------------------------------------------- rankings (season 2: the design's scoring; season 3: notes with rests, build-ups and drops; the server shows both as one board)
export const SEASON = 3;
export async function loadMe() {
  if (!ON_SITE) return R.me();
  return R.fetchMe();
}
export const me = () => R.me();
export const isLoggedIn = () => !!R.me().loggedIn;
export const myWho = () => R.myWhoNow();
export const startRound = (s, diff) => (isLoggedIn() && ranked(s) ? R.startRound(s.id, ENGINE[diff]).catch(() => null) : Promise.resolve(null));
const cache = new Map();
let onData = () => {};
export const onDataChange = fn => { onData = fn; };
// Cached for a minute; the first ask returns null and the screen draws again when the answer comes.
export function cached(key, load, ttl = 60000) {
  const hit = cache.get(key);
  if (hit && (hit.pending || Date.now() - hit.at < ttl)) return hit.value;
  const entry = { value: hit ? hit.value : null, at: Date.now(), pending: true, failed: false };
  cache.set(key, entry);
  load().then(v => { entry.value = v; entry.failed = false; }).catch(() => { entry.failed = true; }).finally(() => { entry.pending = false; entry.at = Date.now(); onData(); });
  return entry.value;
}
export const failed = key => !!(cache.get(key) || {}).failed;
export const forget = prefix => { for (const k of cache.keys()) if (k.startsWith(prefix)) cache.delete(k); };
// "How were the notes?": one answer per song and level each season (a new season means new notes).
const notesKey = (id, diff) => `${SEASON}|${id}|${diff}`;
const notesSent = store.get('vm2-notes', {});
export const canRateNotes = s => ON_SITE && ranked(s);          // not for songs picked from this phone
export const notesRated = (id, diff) => !!notesSent[notesKey(id, diff)];
export async function rateNotes(id, diff, answer) {
  await R.sendNotes(id, ENGINE[diff], answer);
  notesSent[notesKey(id, diff)] = answer;
  store.set('vm2-notes', notesSent);
}
export const board = (id, diff, season = SEASON) => cached(`board|${id}|${diff}|${season}`, () => R.board(id, ENGINE[diff], season));
export const songsBoard = (period, season = SEASON) => cached(`songs|${period}|${season}`, () => R.songs(period, season));
export const playersBoard = (period, diff, season = SEASON, songsFilter = 'all') => cached(`players|${period}|${diff || ''}|${season}|${songsFilter}`, () => R.players(period, diff ? ENGINE[diff] : '', season, songsFilter));
export const profile = (who, season = SEASON) => cached(`profile|${who}|${season}`, () => R.profile(who, season));
export async function submit(res, s, ticket) {
  const out = await R.submitPlay({ ticket, song: s.id, difficulty: ENGINE[res.diff], score: res.score, notes: res.notes, bpm: s.bpm, accuracy: res.accuracy,
    combo: res.maxCombo, grade: res.rank || '', complete: res.complete, season: SEASON });
  forget('board|' + s.id); forget('songs|'); forget('players|'); forget('profile|');
  return out;
}
export const diffOf = engine => Object.keys(ENGINE).find(k => ENGINE[k] === engine) || 'normal';
export { syncStep, SONG_LIMIT };
