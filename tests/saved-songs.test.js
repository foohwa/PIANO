// Songs saved on the phone ("我的歌"): notes made by an older analyser are made again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ANALYSIS_VERSION } from '../dist/beat-analysis.js';

// Just enough of a browser: one IndexedDB store, and a worker that answers with what the test says.
const saved = new Map();
const later = (request, result) => { queueMicrotask(() => { request.result = result; request.onsuccess && request.onsuccess(); }); return request; };
const store = { getAll: () => later({}, [...saved.values()]), put: v => { saved.set(v.id, v); }, delete: id => { saved.delete(id); } };
globalThis.indexedDB = { open: () => later({}, { transaction: () => { const tx = { objectStore: () => store }; queueMicrotask(() => tx.oncomplete && tx.oncomplete()); return tx; } }) };
let answer, started = 0;
globalThis.Worker = class { constructor() { started++; } postMessage() { queueMicrotask(() => this.onmessage({ data: answer })); } terminate() {} };

const V = await import('../dist/vm.js');
V.audio.decode = async () => ({ duration: 60, sampleRate: 44100, numberOfChannels: 1, getChannelData: () => new Float32Array(10) });

const analysis = (version, bpm) => ({ version, bpm, tempo: bpm, duration: 60, key: null, waveform: Array(96).fill(.5), confidence: 1, weakBeat: false, melody: [],
  beats: Array.from({ length: 100 }, (_, i) => i * .5), events: Array.from({ length: 100 }, (_, i) => ({ time: i * .5, strength: .8, band: 0, sustain: .1, pitch: null })) });
const bytes = new TextEncoder().encode('a song').buffer;
const id = 'u-' + [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('');
const file = { name: 'renamed.mp3', size: 6, arrayBuffer: async () => bytes };
async function save(version) {
  saved.clear(); saved.set(id, { id, title: 'My song', analysis: analysis(version, 100), bytes, added: 123 });
  started = 0; answer = { analysis: analysis(ANALYSIS_VERSION, 120) };
  await V.loadMine(); return V.song(id);
}

test('a saved song with old notes gets new ones when it is played, and keeps its name and place', async () => {
  const song = await save(ANALYSIS_VERSION - 1);
  const [round] = await Promise.all([V.prepare(song, 'normal'), V.prepare(song, 'normal')]);
  assert.equal(round.bpm, 120); assert.equal(started, 1, 'analysed once');
  const { title, added, analysis: now } = saved.get(id);
  assert.deepEqual([title, added, now.version, now.bpm], ['My song', 123, ANALYSIS_VERSION, 120]);
});

test('picking the same file again makes new notes too', async () => {
  await save(ANALYSIS_VERSION - 1);
  assert.equal((await V.addSong(file)).bpm, 120); assert.equal(saved.get(id).analysis.version, ANALYSIS_VERSION); assert.equal(saved.size, 1);
});

test('a saved song with current notes is not analysed again', async () => {
  const song = await save(ANALYSIS_VERSION);
  await V.prepare(song, 'normal'); await V.addSong(file);
  assert.equal(started, 0);
});

test('a saved song still plays its old notes when new ones cannot be made', async () => {
  const song = await save(ANALYSIS_VERSION - 1); answer = { error: 'broken' };
  assert.equal((await V.prepare(song, 'normal')).bpm, 100);
  assert.equal(saved.get(id).analysis.version, ANALYSIS_VERSION - 1);
});
