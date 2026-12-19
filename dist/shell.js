// VIPERMIX: the design prototype's screens (screens.js) as the game's pages. This file mounts a screen,
// moves between screens (sideways or upright), starts the game (play.js) and feeds every screen real data
// through window.VM (vm.js). Ported from the prototype's own runtime in design/vipermix-prototype.html.
import SCREENS from './screens.js?v=5fbf152593';
import * as V from './vm.js?v=e5787a0a01';
import { createGame } from './play.js?v=ac11baa407';
import * as SCREEN_LOGIC from './screens-logic.js?v=051987a6f6';
import screenClasses from './screen-classes.js?v=110509afd7';

const T = V.T;
const SVGNS = 'http://www.w3.org/2000/svg';
const TOUCH = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
const REDUCED = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
document.addEventListener('touchstart', () => {}, { passive: true });     // iPhone shows pressed buttons only with a touch listener

// ---------------------------------------------------------------- the design-component runtime
class DCLogic {
  constructor() { this.props = {}; this.state = {}; }
  setState(p) { const patch = typeof p === 'function' ? p(this.state || {}, this.props) : p; this.state = Object.assign({}, this.state || {}, patch); if (this._render) this._render(); }
  forceUpdate() { if (this._render) this._render(); }
}
const DEFS = {};
// Each screen's script as code (screen-classes.js, made with screens.js), so nothing is eval'd.
const CLASSES = screenClasses(DCLogic);
for (const [name, d] of Object.entries(SCREENS.screens)) {
  const tpl = document.createElement('template'); tpl.innerHTML = d.markup;
  const cls = CLASSES[name] || class extends DCLogic { renderVals() { return {}; } };
  DEFS[name] = { title: d.title, w: d.w, h: d.h, tpl, cls };
}
const HOLE = /\{\{\s*([^}]*?)\s*\}\}/g;
function look(expr, scope) {
  expr = expr.trim();
  if (expr === 'true') return true; if (expr === 'false') return false; if (expr === 'null') return null;
  if (/^-?\d+(\.\d+)?$/.test(expr)) return parseFloat(expr);
  if (/^(['"]).*\1$/.test(expr)) return expr.slice(1, -1);
  let v = scope; const ks = expr.split('.');
  for (const k of ks) { if (v == null) return undefined; v = v[k]; }
  return v;
}
const whole = s => { const m = /^\s*\{\{\s*([^}]*?)\s*\}\}\s*$/.exec(s); return m ? m[1] : null; };
// English: a screen's words are looked up whole (with their {{ holes }}), keeping the spaces around them.
function tr(s) {
  if (V.getLang() !== 'en' || !/[一-鿿]/.test(s)) return s;
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s), out = T(m[2]);
  return out === m[2] ? s : m[1] + out + m[3];
}
const interp = (s, scope) => (s.indexOf('{{') < 0 ? s : s.replace(HOLE, (_, e) => { const v = look(e, scope); return v == null ? '' : String(v); }));
const attrVal = (s, scope) => { const w = whole(s); return w != null ? look(w, scope) : interp(s, scope); };
const camel = s => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
const cleanStyle = v => v.replace(/(-webkit-)?backdrop-filter\s*:[^;]*;?/g, '');
const SAID = new Set(['aria-label', 'placeholder', 'title', 'alt']);
function renderNodes(src, scope, parent) {
  for (const n of src.childNodes) {
    if (n.nodeType === 3) { parent.appendChild(document.createTextNode(interp(tr(n.nodeValue), scope))); continue; }
    if (n.nodeType !== 1) continue;
    const tag = n.localName;
    if (tag === 'sc-for') {
      const list = look(whole(n.getAttribute('list') || '') || '', scope) || [], as = n.getAttribute('as') || 'item';
      for (let j = 0; j < list.length; j++) { const s2 = Object.create(scope); s2[as] = list[j]; s2.$index = j; renderNodes(n, s2, parent); }
      continue;
    }
    if (tag === 'sc-if') { if (attrVal(n.getAttribute('value') || '', scope)) renderNodes(n, scope, parent); continue; }
    if (tag === 'dc-import') {
      const props = {};
      for (const at of n.attributes) { if (at.name === 'name' || at.name.indexOf('hint-') === 0) continue; props[camel(at.name)] = attrVal(at.value, scope); }
      const host = document.createElement('div'); host.style.display = 'contents'; host.className = 'dc-' + n.getAttribute('name');
      mount(n.getAttribute('name') + '.dc.html', props, host);
      parent.appendChild(host);
      continue;
    }
    const el = n.namespaceURI === SVGNS ? document.createElementNS(SVGNS, tag) : document.createElement(tag);
    let blurred = false;
    for (const att of n.attributes) {
      const nm = att.name, val = att.value;
      if (nm.indexOf('hint-') === 0) continue;
      if (nm === 'filter' && n.namespaceURI === SVGNS) { if (/blur/.test(val)) blurred = true; continue; }
      if (/^on[a-z]+$/.test(nm) && whole(val) != null) {
        const fn = look(whole(val), scope);
        if (typeof fn === 'function') { const evn = nm.slice(2); el.addEventListener(evn, e => { if (evn === 'keydown') e.stopPropagation(); fn(e); }); }
        continue;
      }
      let v = attrVal(SAID.has(nm) ? tr(val) : val, scope);
      if (v === false || v == null) continue;
      v = v === true ? '' : String(v);
      if (nm === 'style') v = cleanStyle(v);
      if (nm === 'value' && tag === 'input') el.value = v;
      el.setAttribute(nm, v);
    }
    if (blurred) el.setAttribute('opacity', String(parseFloat(el.getAttribute('opacity') || '1') * 0.32));
    renderNodes(n, scope, el);
    parent.appendChild(el);
  }
}
// A redraw keeps what the player was doing: lists stay scrolled, the search box keeps focus and caret.
const pathOf = (el, host) => { const p = []; while (el && el !== host) { p.unshift(Array.prototype.indexOf.call(el.parentNode.childNodes, el)); el = el.parentNode; } return el === host ? p : null; };
const atPath = (host, p) => { let el = host; for (const i of p) { el = el && el.childNodes[i]; } return el || null; };
function mount(file, props, host) {
  const d = DEFS[file];
  if (!d) { host.textContent = T('缺少画面') + ' ' + file; return null; }
  const inst = new d.cls(); inst.props = props || {};
  inst._render = () => {
    let vals = {};
    try { vals = inst.renderVals ? (inst.renderVals() || {}) : {}; } catch (e) { console.error(file, e); }
    const keep = [];
    host.querySelectorAll('*').forEach(el => { if (el.scrollTop || el.scrollLeft) keep.push([pathOf(el, host), el.scrollTop, el.scrollLeft]); });
    const act = document.activeElement, focus = act && host.contains(act) ? [pathOf(act, host), act.selectionStart, act.selectionEnd] : null;
    const frag = document.createDocumentFragment(); renderNodes(d.tpl.content, vals, frag); host.replaceChildren(frag);
    for (const [p, top, left] of keep) { const el = p && atPath(host, p); if (el) { el.scrollTop = top; el.scrollLeft = left; } }
    if (focus && focus[0]) { const el = atPath(host, focus[0]); if (el && el.focus) { el.focus({ preventScroll: true }); try { if (focus[1] != null) el.setSelectionRange(focus[1], focus[2]); } catch {} } }
    decorate(host);
  };
  inst._render();
  return inst;
}
// What every screen shares: the 中文 / EN switch, the link back to vipermix.cc.
function decorate(host) {
  host.querySelectorAll('button').forEach(b => {
    const k = b.textContent.trim();
    if (k !== '中文' && k !== 'EN') return;
    const on = (k === 'EN') === (V.getLang() === 'en');
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.style.background = on ? '#f5f5f7' : 'transparent'; b.style.color = on ? '#120a24' : '#a1a1a6'; b.style.fontWeight = on ? '700' : '600';
    b.onclick = e => { e.preventDefault(); if (!on) { V.setLang(k === 'EN' ? 'en' : 'zh'); redrawAll(); } };
  });
  host.querySelectorAll('a[href="#"]').forEach(a => {
    const label = a.textContent.trim();
    if (label !== '返回 VIPERMIX' && label !== 'Back to VIPERMIX') return;
    // Served by vipermix.cc at /game/: 返回 VIPERMIX goes back to the page the player came from on the same site.
    if (V.ON_SITE) { a.href = '/'; a.dataset.action = 'leave'; } else a.href = 'https://vipermix.cc';
  });
}
// Back to the site: the page the player came from (same site), or its home page when /game/ was opened directly.
function leaveGame() {
  try { if (Game.active) Game.stop(); } catch {}
  V.audio.stopPreview();
  try { if (document.referrer && new URL(document.referrer).origin === location.origin && !/\/game\//.test(new URL(document.referrer).pathname)) { location.href = document.referrer; return; } } catch {}
  location.href = '/';
}

// ---------------------------------------------------------------- screens, layers, navigation
// The screen's #name on this page's own address. A bare '#x' resolves against <base>, and vipermix.cc
// serves the game at /game/ with <base href="/static/game/">, so it would move the address bar there.
const here = hash => location.pathname + location.search + hash;
const rootEl = document.getElementById('root');
let curLayer = null, cur = null, curInst = null, timers = [], navStack = [];
const PLAY = { 'Countdown.dc.html': 1, 'Gameplay.dc.html': 1, 'Fever.dc.html': 1, 'Portrait.dc.html': 1, 'Desktop.dc.html': 1, 'GameplayChase.dc.html': 1 };
const P_MAP = { 'Main.dc.html': 'PortraitMain.dc.html', 'Rotate.dc.html': 'PortraitMain.dc.html', 'SongSelect.dc.html': 'PortraitSongSelect.dc.html', 'SongSelectEmpty.dc.html': 'PortraitSongSelect.dc.html', 'Difficulty.dc.html': 'PortraitSongSelect.dc.html',
  'Leaderboard.dc.html': 'PortraitLeaderboard.dc.html', 'LeaderboardPlayer.dc.html': 'PortraitLeaderboardPlayer.dc.html', 'Preparing.dc.html': 'PortraitPreparing.dc.html', 'PrepareFailed.dc.html': 'PortraitPrepareFailed.dc.html',
  'Results.dc.html': 'PortraitResults.dc.html', 'ResultsBeat.dc.html': 'PortraitResults.dc.html', 'ResultsPlus.dc.html': 'PortraitResults.dc.html', 'ResultsFailed.dc.html': 'PortraitResultsFailed.dc.html', 'Help.dc.html': 'PortraitHelp.dc.html',
  'Settings.dc.html': 'PortraitSettings.dc.html', 'SyncTest.dc.html': 'PortraitSyncTest.dc.html', 'AudioError.dc.html': 'PortraitAudioError.dc.html', 'Pause.dc.html': 'PortraitPause.dc.html' };
const L_MAP = { 'PortraitMain.dc.html': 'Main.dc.html', 'Rotate.dc.html': 'Main.dc.html', 'PortraitSongSelect.dc.html': 'SongSelect.dc.html', 'PortraitLeaderboard.dc.html': 'Leaderboard.dc.html', 'PortraitLeaderboardPlayer.dc.html': 'LeaderboardPlayer.dc.html',
  'PortraitLeaderboardSong.dc.html': 'Leaderboard.dc.html', 'PortraitPreparing.dc.html': 'Preparing.dc.html', 'PortraitPrepareFailed.dc.html': 'PrepareFailed.dc.html', 'PortraitResults.dc.html': 'Results.dc.html', 'PortraitResultsFailed.dc.html': 'ResultsFailed.dc.html',
  'PortraitHelp.dc.html': 'Help.dc.html', 'PortraitSettings.dc.html': 'Settings.dc.html', 'PortraitSyncTest.dc.html': 'SyncTest.dc.html', 'PortraitAudioError.dc.html': 'AudioError.dc.html', 'PortraitPause.dc.html': 'Pause.dc.html', 'ShareCard.dc.html': 'Results.dc.html' };
function portraitProps(src, props) {
  if (src === 'SongSelectEmpty.dc.html') return Object.assign({ empty: true, startTab: 'mine', showSheet: false }, props || {});
  if (src === 'SongSelect.dc.html') return Object.assign({ showSheet: false }, props || {});
  if (src === 'Difficulty.dc.html') return Object.assign({ showSheet: true }, props || {});
  return props;
}
function mapOrient(name, props) {
  if (wantPortrait()) { if (P_MAP[name]) return [P_MAP[name], portraitProps(name, props)]; }
  else if (L_MAP[name]) return [L_MAP[name], props];
  return [name, props];
}
const stem = f => f.replace(/\.dc\.html$/, '');
const isPortraitScreen = f => { const d = DEFS[f]; return !!(d && d.h > d.w); };
const wantPortrait = () => V.settings.orient === 'portrait' || (V.settings.orient === 'auto' && window.innerHeight > window.innerWidth * 1.1);
const isTouch = () => !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
const WIDE_SCREENS = new Set(['SongSelect.dc.html', 'Preparing.dc.html', 'Leaderboard.dc.html']);
const WIDE_SCREENS_LIST = new Set(['SongSelect.dc.html', 'Leaderboard.dc.html']);
const SHORT_OK = new Set(['PortraitSongSelect.dc.html', 'PortraitLeaderboard.dc.html']);
// How much of the page's top the phone's clock covers (only when the site was added to the home screen).
let topProbe = null;
function safeTop() {
  if (!topProbe) { topProbe = document.createElement('div'); topProbe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:env(safe-area-inset-top,0px);visibility:hidden;pointer-events:none'; document.body.appendChild(topProbe); }
  return topProbe.offsetHeight || 0;
}
if (!isTouch()) document.body.classList.add('desk');
function fitFrame(frame, d, name) {
  const touch = isTouch(), desk = !touch;
  document.body.classList.toggle('desk', desk);
  const vw = window.innerWidth, vh = window.innerHeight, reserve = desk && vh > 640 ? 64 : 0;
  const wideRoom = vw >= 960 && vh >= 560, sideways = d.w === 852;
  frame.classList.remove('mid', 'cut', 'fill', 'desk-wide');
  // Lists and the song preparing have a layout for big screens: a window on a computer, the whole screen on a tablet.
  if (name && WIDE_SCREENS.has(name) && wideRoom) {
    // Drawn for a mouse: on a tablet it's enlarged for fingers, as far as the layout still has its 960×560.
    const s = touch ? Math.max(1, Math.min(vw / 960, vh / 560, 1.3)) : 1;
    const w = touch ? vw / s : Math.min(1320, vw - 48), h = touch ? vh / s : Math.min(780, vh - reserve - 24);
    frame.style.width = w + 'px'; frame.style.height = h + 'px';
    frame.style.transform = 'translate(-50%,' + (reserve ? 'calc(-50% - ' + Math.round(reserve / 2) + 'px)' : '-50%') + ')' + (s > 1 ? ' scale(' + s + ')' : '');
    frame.style.borderRadius = touch ? '0px' : '20px';
    frame.style.setProperty('--fw', w + 'px'); frame.style.setProperty('--fh', h + 'px');
    frame.classList.add('desk-wide'); frame.classList.toggle('windowed', desk);
    document.body.classList.toggle('roomy', reserve > 0);
    return;
  }
  // Phones fill the whole screen, whatever its shape: the design (drawn at one size, e.g. 393×852)
  // is scaled until all of it fits, then its frame grows to the screen's own shape. Every button
  // stays on screen; the background, and whatever the design pins to both sides, reach the edges.
  if (!desk) {
    // Upright, the design keeps 59px free for the phone's clock. In a browser the clock is outside the page,
    // so that strip is cut (--cut). The two list screens only get shorter lists on a short screen, so they
    // need less height than the rest before everything has to shrink.
    const cut = sideways ? 0 : Math.max(0, 47 - safeTop()), need = SHORT_OK.has(name) ? 720 : d.h - cut;
    const s = Math.min(vw / d.w, vh / need), fw = vw / s, fh = vh / s;
    // Height left over: sideways the content sits in the middle (--dy), upright it moves down a little (--ex).
    const dy = sideways && !WIDE_SCREENS_LIST.has(name) ? Math.max(0, (fh - d.h) / 2) : 0, ex = SHORT_OK.has(name) ? 0 : Math.max(0, Math.min(cut, (fh - need) / 2));
    frame.style.width = fw + 'px'; frame.style.height = fh + 'px';
    frame.style.transform = 'translate(-50%,-50%) scale(' + s + ')';
    frame.style.borderRadius = '0px';
    const up = cut && !sideways;
    frame.style.setProperty('--fw', fw + 'px'); frame.style.setProperty('--fh', (up ? fh + cut - ex : fh) + 'px');
    frame.style.setProperty('--dx', '0px'); frame.style.setProperty('--dy', dy + 'px');
    frame.style.setProperty('--cut', cut + 'px'); frame.style.setProperty('--ex', ex + 'px');
    frame.classList.add('fill'); frame.classList.remove('windowed'); frame.classList.toggle('mid', dy > 0); frame.classList.toggle('cut', !!up);
    document.body.classList.remove('roomy');
    return;
  }
  // Every other menu screen on a computer uses the lists' window too (so it doesn't jump in size), content in the middle.
  if (name && sideways && wideRoom) {
    const w = Math.min(1320, vw - 48), h = Math.min(780, vh - reserve - 24), s = Math.min(w / d.w, h / d.h, 1.35), fw = w / s, fh = h / s;
    frame.style.width = fw + 'px'; frame.style.height = fh + 'px';
    frame.style.transform = 'translate(-50%,' + (reserve ? 'calc(-50% - ' + Math.round(reserve / 2) + 'px)' : '-50%') + ') scale(' + s + ')';
    frame.style.borderRadius = 20 / s + 'px';
    frame.style.setProperty('--fw', fw + 'px'); frame.style.setProperty('--fh', fh + 'px');
    frame.style.setProperty('--dx', (fw - d.w) / 2 + 'px'); frame.style.setProperty('--dy', (fh - d.h) / 2 + 'px');
    frame.classList.add('fill', 'mid', 'windowed');
    document.body.classList.toggle('roomy', reserve > 0);
    return;
  }
  let s = Math.min(vw / d.w, (vh - reserve) / d.h);
  if (desk) s = Math.min(s, d.w >= 1400 ? 1 : 1.15);
  const windowed = d.w * s < vw - 2 || d.h * s < vh - 2;
  frame.style.width = d.w + 'px'; frame.style.height = d.h + 'px';
  frame.style.transform = 'translate(-50%,' + (reserve ? 'calc(-50% - ' + Math.round(reserve / 2) + 'px)' : '-50%') + ') scale(' + s + ')';
  frame.style.borderRadius = (windowed ? (d.w <= 400 ? 40 : d.w <= 900 ? 24 : 16) : 0) + 'px';
  frame.classList.toggle('windowed', windowed && desk);
  document.body.classList.toggle('roomy', reserve > 0);
}
function drawBg() {
  const cv = document.getElementById('bg'), w = window.innerWidth, h = window.innerHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
  // the design's deep purple, with the faint track lines (no stars, no haze)
  const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#150927'); g.addColorStop(0.6, '#0f0820'); g.addColorStop(1, '#0a0616'); c.fillStyle = g; c.fillRect(0, 0, w, h);
  const cx = w / 2, fy = h * 0.16, nw = Math.min(w * 0.5, 720), fw = nw * 0.3;
  const tg = c.createLinearGradient(0, fy, 0, h); tg.addColorStop(0, 'rgba(28,18,52,0)'); tg.addColorStop(1, 'rgba(36,23,67,0.7)'); c.fillStyle = tg;
  c.beginPath(); c.moveTo(cx - fw / 2, fy); c.lineTo(cx + fw / 2, fy); c.lineTo(cx + nw / 2 * 1.3, h); c.lineTo(cx - nw / 2 * 1.3, h); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.14)'; c.lineWidth = 1.5; [-1, 1].forEach(sg => { c.beginPath(); c.moveTo(cx + sg * fw / 2, fy); c.lineTo(cx + sg * nw / 2 * 1.3, h); c.stroke(); });
  c.strokeStyle = 'rgba(255,255,255,0.06)'; c.lineWidth = 1; [-0.5, 0, 0.5].forEach(k => { c.beginPath(); c.moveTo(cx + k * fw / 2, fy); c.lineTo(cx + k * nw / 2 * 1.3, h); c.stroke(); });
}
drawBg();
function swapLayer(layer) {
  const old = curLayer; curLayer = layer;
  if (REDUCED) layer.classList.remove('enter');
  else requestAnimationFrame(() => requestAnimationFrame(() => layer.classList.remove('enter')));
  if (old && old !== layer) { old.classList.add('leave'); setTimeout(() => { if (old.parentNode) old.parentNode.removeChild(old); }, REDUCED ? 0 : 260); }
}
const later = (fn, ms) => timers.push(setTimeout(fn, ms));
function show(name, props, opts) {
  opts = opts || {};
  timers.forEach(clearTimeout); timers = [];
  V.audio.stopPreview(); V.audio.stopClicks();
  if (Game.active) Game.stop();
  document.body.classList.remove('playing');
  if (!DEFS[name]) name = 'Main.dc.html';
  if (!opts.exact) [name, props] = mapOrient(name, props);
  const layer = document.createElement('div'); layer.className = 'layer enter';
  const frame = document.createElement('div'); frame.className = 'frame';
  layer.appendChild(frame); rootEl.appendChild(layer);
  layer._frame = frame; layer._def = DEFS[name]; layer._name = name;
  cur = name;
  curInst = mount(name, props || {}, frame); layer._inst = curInst;
  fitFrame(frame, DEFS[name], name);
  swapLayer(layer);
  document.title = T(DEFS[name].title.replace(/（.*$/, '')) + ' · VIPERMIX';
  if (!opts.fromBack) { navStack.push({ name, props: props || null }); if (navStack.length > 40) navStack.shift(); }
  if (!opts.fromPop) { try { history.pushState({ s: stem(name) }, '', here('#' + stem(name))); } catch {} }
  return curInst;
}
// Draw the current screen again (new data arrived, the language changed); pause/sync overlays too.
function redrawAll() {
  if (curLayer && curLayer._inst && curLayer._inst._render) curLayer._inst._render();
  document.querySelectorAll('.overlay').forEach(o => o._inst && o._inst._render && o._inst._render());
  Game.relabel();
  document.documentElement.lang = V.getLang() === 'en' ? 'en' : 'zh-CN';
  keysHint();
}
V.onDataChange(() => { if (!Game.active || Game.paused) redrawAll(); });

// ---------------------------------------------------------------- playing a song
let starting = 0, roundTicket = null;
// The first time a song is played it has to download, which can take a few seconds on a phone: a card in the
// middle of the screen shows it's coming (with a percentage and 取消), so the tap on Play never looks ignored.
let loadCard = null, loadShowT = 0;
function showLoading(name, go) {
  clearTimeout(loadShowT);
  if (!loadCard) {
    loadCard = document.createElement('div'); loadCard.id = 'loading'; loadCard.setAttribute('role', 'status'); loadCard.setAttribute('aria-live', 'polite');
    loadCard.innerHTML = '<div class="ld-card"><div class="ld-spin" aria-hidden="true"></div><div class="ld-t"></div><div class="ld-name"></div><div class="ld-bar"><i></i></div><button class="ld-x" type="button"></button></div>';
    document.body.appendChild(loadCard);
    loadCard.querySelector('.ld-x').addEventListener('click', () => { starting++; hideLoading(); });
  }
  loadCard.querySelector('.ld-t').textContent = T('正在载入');
  loadCard.querySelector('.ld-name').textContent = name;
  loadCard.querySelector('.ld-x').textContent = T('取消');
  setLoading(0);
  loadCard.dataset.go = String(go);
  loadShowT = setTimeout(() => { if (loadCard.dataset.go === String(go)) loadCard.classList.add('on'); }, 120);   // songs already here start without a flash
}
function setLoading(f) {
  if (!loadCard) return;
  loadCard.querySelector('.ld-bar i').style.transform = 'scaleX(' + Math.max(0.04, f) + ')';
  loadCard.querySelector('.ld-t').textContent = f > 0 && f < 1 ? T('正在载入') + ' ' + Math.round(f * 100) + '%' : T('正在载入');
}
function hideLoading() { clearTimeout(loadShowT); if (loadCard) { loadCard.classList.remove('on'); loadCard.dataset.go = ''; } }
V.watchLoad(f => setLoading(f));
async function startGame(s, portrait) {
  const song = V.song(s.song);
  if (!song) { say(T('找不到这首歌')); return; }
  const diff = V.levelsOf(song).includes(s.diff) ? s.diff : V.levelsOf(song)[0];
  const target = s.targetName ? { name: s.targetName, score: +s.targetScore || 0 } : null;
  const go = ++starting;
  roundTicket = null;
  Game.unlock(); V.audio.unlock().catch(() => {});
  timers.forEach(clearTimeout); timers = [];
  V.audio.stopPreview();
  let real = null;
  if (song.kind !== 'synth') {
    showLoading(V.titleOf(song), go);
    try { real = await V.prepare(song, diff); }
    catch (e) { if (go === starting) { hideLoading(); show('AudioError.dc.html', { song: V.titleOf(song) }); } return; }
    if (go !== starting) return;
    hideLoading();
  }
  if (go !== starting) return;
  V.setLast(song.id, diff);
  roundTicket = V.startRound(song, diff);
  const cfg = { id: song.id, song: V.titleOf(song), bpm: song.bpm, diff, target, real, kind: song.kind };
  cur = 'PLAY';
  document.body.classList.add('playing');
  Game.start(cfg, { portrait });
  try { history.pushState({ s: 'play' }, '', here('#play')); } catch {}
}
const gamePortraitFor = from => V.settings.orient === 'portrait' || (V.settings.orient !== 'landscape' && (window.innerHeight > window.innerWidth * 1.1 || isPortraitScreen(from)));
let pauseDiff = null, previewId = null, shareModule = null;
// A finished game: best score on this device, then the online ranking (logged-in members only).
function finished(res, port) {
  const song = V.song(res.id);
  const ticketP = roundTicket; roundTicket = null;
  res.newBest = V.saveBest(res.id, res.diff, res) && !res.target;
  res.rankInfo = null; res.ranked = V.ranked(song); res.loggedIn = V.isLoggedIn();
  V.setSetting('tapShift', res.tapShift || 0);
  const inst = show(port ? 'PortraitResults.dc.html' : 'Results.dc.html', { result: res }, { exact: true });
  VM.lastResult = res;
  (shareModule || (shareModule = import('./share.js?v=da85586066'))).then(m => m.prepare(res)).catch(() => {});
  if (res.ranked && res.loggedIn) sendPlay(res, song, inst, ticketP);
  syncHint(res);
}
// Taps that stay well behind the notes usually mean the sound comes late (Bluetooth headphones add
// 150-250 ms that a browser can't see). The game already follows the taps; point to the sync test
// once per visit, so the notes can meet the music too.
let syncHinted = false;
function syncHint(res) {
  if (syncHinted || Math.abs(res.tapShift || 0) < 0.1) return;
  syncHinted = true;
  later(() => say(T('音乐和音符对不上？戴蓝牙耳机时，到「设置 → 声音延迟」做一次同步测试'), 6000, true), 1200); // near the top: it would hide 再玩一次
}
function failed(res, port) {
  const song = V.song(res.id);
  const ticketP = roundTicket; roundTicket = null;
  V.setSetting('tapShift', res.tapShift || 0);
  show(port ? 'PortraitResultsFailed.dc.html' : 'ResultsFailed.dc.html', { result: res }, { exact: true });
  syncHint(res);
  if (V.ranked(song) && V.isLoggedIn() && ticketP) {
    ticketP.then(r => r && r.ticket && V.submit(Object.assign({}, res, { rank: '' }), song, r.ticket)).catch(() => {});
  }
}
async function sendPlay(res, song, inst, ticketP) {
  res.rankInfo = { pending: true }; inst && inst._render();
  try {
    const round = ticketP ? await ticketP : null;
    if (!round || !round.ticket) { res.rankInfo = { offline: true }; }
    else { res.rankInfo = await V.submit(res, song, round.ticket); }
  } catch { res.rankInfo = { offline: true }; }
  if (inst && inst._render) inst._render();
}

// ---------------------------------------------------------------- the game (play.js)
const Game = createGame({
  rootEl, swapLayer, T, TOUCH, REDUCED, debug: /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && /[?&]test\b/.test(location.search), mount: (f, p, h) => mount(f, p, h), DEFS, P_MAP, fitFrame,
  keys: () => V.settings.keys, latency: () => Number(V.settings.latency) || 0, tapShift: () => Number(V.settings.tapShift) || 0,
  sound: () => V.settings.sound !== false, setSound: v => V.setSetting('sound', v), syncStep: V.syncStep,
  maxScore: V.maxScore, best: c => (V.best(c.id, c.diff) || {}).score || 0,
  buzz, finished, failed, pauseDiff: () => pauseDiff, stopClicks: () => V.audio.stopClicks(),
  restart: (c, portrait) => { startGame({ song: c.id, diff: c.diff, targetName: c.target && c.target.name, targetScore: c.target && c.target.score }, portrait); },
  go: file => { if (PLAY[file]) { const c = Game.config(); startGame({ song: c.id, diff: c.diff }, Game.isPortrait()); } else show(file, null, {}); },
});
// A light buzz on every press: phones that can vibrate do (Android); iPhone (iOS 18 and later) gets the
// system's light tap through a hidden switch control, the only haptic Safari allows a page.
let hapticLabel = null;
function buzz() {
  if (!TOUCH) return;
  if (navigator.vibrate) { try { navigator.vibrate(9); } catch {} return; }
  if (!hapticLabel) { const input = document.createElement('input'); input.type = 'checkbox'; input.setAttribute('switch', ''); input.id = 'hapticSwitch'; input.hidden = true; hapticLabel = document.createElement('label'); hapticLabel.htmlFor = 'hapticSwitch'; hapticLabel.hidden = true; document.body.append(input, hapticLabel); }
  hapticLabel.click();
}

// ---------------------------------------------------------------- a press you can see and feel
// Every button and link dips and brightens under the finger, a soft light spreads from where it was touched,
// and phones that can give a light tap. A quick tap still shows it for a moment.
const PRESSABLE = 'a[href], button, [role="button"], label[for], .gbtn';
let pressed = null;
function pressOn(el, x, y) {
  pressOff(true);
  const r = el.getBoundingClientRect(); if (r.width < 4 || r.height < 4) return;
  pressed = el; el._at = performance.now();
  el.style.setProperty('--press', r.width > 260 || r.height > 120 ? '0.98' : '0.94');
  el.classList.add('is-pressed');
  if (REDUCED) return;
  const k = el.offsetWidth ? r.width / el.offsetWidth : 1, radius = getComputedStyle(el).borderRadius.replace(/([\d.]+)px/g, (m, n) => n * k + 'px');
  const fx = document.createElement('span'), dot = document.createElement('i'), d = Math.hypot(r.width, r.height) * 2;
  fx.className = 'press-fx'; fx.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;border-radius:${radius}`;
  const px = x == null ? r.width / 2 : x - r.left, py = y == null ? r.height / 2 : y - r.top;
  dot.style.cssText = `left:${px - d / 2}px;top:${py - d / 2}px;width:${d}px;height:${d}px`;
  fx.append(dot); document.body.append(fx); el._fx = fx;
}
function pressOff(now) {
  const el = pressed; if (!el) return; pressed = null;
  const end = () => { el.classList.remove('is-pressed'); const fx = el._fx; el._fx = null; if (fx) { fx.classList.add('out'); setTimeout(() => fx.remove(), 380); } };
  const wait = now ? 0 : Math.max(0, 130 - (performance.now() - el._at));
  if (wait) setTimeout(end, wait); else end();
}
const pressTarget = t => { const el = t && t.closest ? t.closest(PRESSABLE) : null; return el && !el.disabled && el.getAttribute('aria-disabled') !== 'true' && (rootEl.contains(el) || el.closest('.ask')) ? el : null; };
document.addEventListener('pointerdown', e => { if (e.button > 0) return; const el = pressTarget(e.target); if (!el) return; pressOn(el, e.clientX, e.clientY); buzz(); }, true);
['pointerup', 'pointercancel'].forEach(t => document.addEventListener(t, () => pressOff(), true));
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { const el = pressTarget(document.activeElement); if (el && el.tagName !== 'INPUT') pressOn(el); } }, true);
document.addEventListener('keyup', e => { if (e.key === 'Enter' || e.key === ' ') pressOff(); }, true);

// ---------------------------------------------------------------- links in the screens
rootEl.addEventListener('click', e => {
  const a = e.target.closest('a[href]');
  if (!a || !rootEl.contains(a)) return;
  const h = a.getAttribute('href') || '';
  if (/^https?:/.test(h) || (a.getAttribute('target') === '_blank' && h && h !== '#')) { e.preventDefault(); window.open(h, '_blank', 'noopener'); return; }
  e.preventDefault();
  if (a.dataset.action) { const fn = VM.actions[a.dataset.action]; if (fn) fn(a.dataset, a); return; }
  if (!/\.dc\.html$/.test(h)) return;
  const file = h.split('/').pop();
  if (a.closest('.overlay')) { Game.overlayNav(file, a); return; }
  const ds = a.dataset || {};
  if (ds.back && navStack.length > 1) { navStack.pop(); const prev = navStack[navStack.length - 1]; show(prev.name, prev.props, { fromBack: true }); return; }
  if (file === 'Leaderboard.dc.html' && (ds.song || ds.player)) {
    const lp = {};
    if (ds.song) { lp.song = ds.song; lp.songDiff = ds.diff || 'normal'; }
    if (ds.player) lp.openPlayer = ds.player;
    show('Leaderboard.dc.html', lp, {}); return;
  }
  if (cur === 'Rotate.dc.html' && file === 'PortraitSongSelect.dc.html') V.setSetting('orient', 'portrait');
  if (PLAY[file]) { const l = V.last(); startGame({ song: ds.song || (l && l.song.id), diff: ds.diff || (l && l.diff), targetName: ds.targetName, targetScore: ds.targetScore }, file === 'Portrait.dc.html' || gamePortraitFor(cur)); return; }
  if (file === 'ShareCard.dc.html') { VM.share(VM.lastResult); return; }
  show(file, ds.song ? { song: ds.song } : null, {});
});
window.addEventListener('popstate', () => {
  const ask = document.querySelector('dialog.ask'); if (ask) ask.close();
  const h = location.hash.slice(1);
  if (h === 'play') { if (!Game.active) show('Main.dc.html', null, { fromPop: true }); return; }
  if (Game.active) Game.stop();
  show((h || 'Main') + '.dc.html', null, { fromPop: true });
});
window.addEventListener('resize', () => {
  drawBg();
  if (Game.active) { Game.resize(); return; }
  // Turning the phone switches between the sideways and upright version of the same screen.
  if (cur && V.settings.orient === 'auto') {
    const want = wantPortrait(), is = isPortraitScreen(cur), twin = want && !is ? P_MAP[cur] : !want && is ? L_MAP[cur] : null;
    if (twin && DEFS[twin]) { const keep = curLayer && curLayer._inst ? curLayer._inst.props : null; show(twin, keep, { exact: true, fromBack: true }); return; }
  }
  if (curLayer && curLayer._frame) fitFrame(curLayer._frame, curLayer._def, curLayer._name);
});
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (Game.active) Game.pause(); V.audio.stopPreview(); } });

// ---------------------------------------------------------------- keyboard (computer)
document.addEventListener('keydown', e => {
  if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
  if (document.querySelector('.ask')) return;
  if (Game.active) { if (Game.key(e, true)) e.preventDefault(); return; }
  if (curLayer && curLayer._frame) { if (menuKey(e, curLayer._frame)) e.preventDefault(); }
});
document.addEventListener('keyup', e => { if (Game.active) Game.key(e, false); });
const visible = el => !!(el && el.getClientRects().length);
function menuKey(e, fr) {
  const dlg = fr.querySelector('[role="dialog"]'), scope = dlg || fr;
  if (e.key === 'Escape') {
    const x = dlg && dlg.querySelector('button[aria-label^="关闭"], button[aria-label^="Close"]');
    if (x) { x.click(); return true; }
    const back = Array.prototype.find.call(fr.querySelectorAll('a[href]'), a => /返回|退出|完成|Back|Exit|Done/.test(a.textContent) && visible(a));
    if (back) { back.click(); return true; }
    return false;
  }
  if (e.key === 'Enter') {
    if (document.activeElement && fr.contains(document.activeElement) && /^(A|BUTTON)$/.test(document.activeElement.tagName)) return false;
    const primary = Array.prototype.find.call(scope.querySelectorAll('a[href]'), a => /5e5ce6/.test(a.getAttribute('style') || '') && visible(a));
    if (primary) { primary.click(); return true; }
    return false;
  }
  if (e.key === '1' || e.key === '2' || e.key === '3') {
    const name = T(['轻松', '普通', '高手'][+e.key - 1]);
    const b = Array.prototype.find.call(scope.querySelectorAll('button'), bt => bt.textContent.indexOf(name) >= 0 && visible(bt));
    if (b) { b.click(); return true; }
    return false;
  }
  if (e.key === '/') { const inp = fr.querySelector('input[type="search"]'); if (inp) { inp.focus(); return true; } }
  return false;
}
function keysHint() {
  const el = document.getElementById('keys'); if (!el) return;
  el.innerHTML = [['Enter', T('开始 / 确认')], ['1 2 3', T('选难度')], ['Esc', T('返回 / 关闭')], ['/', T('搜歌')]].map(([k, v]) => `<span><b>${k}</b>${v}</span>`).join('');
}

// ---------------------------------------------------------------- toast
const toast = document.getElementById('toast');
let toastTimer = 0;
function say(text, ms = 2600, up = false) { clearTimeout(toastTimer); if (text) toast.classList.toggle('up', up); if (!text) { toast.style.opacity = '0'; return; } toast.textContent = text; toast.style.opacity = '1'; toastTimer = setTimeout(() => { toast.style.opacity = '0'; }, ms); }

// ---------------------------------------------------------------- "how were the notes?" (results screens)
function askNotes(id, diff) {
  if (document.querySelector('.ask') || V.notesRated(id, diff)) return;
  const dlg = document.createElement('dialog');
  dlg.className = 'ask'; dlg.setAttribute('aria-labelledby', 'ask-title'); dlg.setAttribute('aria-describedby', 'ask-note');
  dlg.innerHTML = `<div class="ask-card"><h2 id="ask-title">${T('这首歌的音符怎么样？')}</h2><p id="ask-note">${T('只影响游戏音符，不影响歌曲评价')}</p>
    <div class="ask-row">${[['easy', '太简单'], ['hard', '太难'], ['off', '对不上拍']].map(([k, zh]) => `<button type="button" data-answer="${k}">${T(zh)}</button>`).join('')}</div>
    <p class="ask-err" role="alert"></p><button type="button" class="ask-skip">${T('取消')}</button></div>`;
  const err = dlg.querySelector('.ask-err'), answers = [...dlg.querySelectorAll('[data-answer]')];
  let sending = false;
  const send = async b => {
    if (sending) return;
    sending = true; err.textContent = ''; answers.forEach(x => { x.disabled = true; }); b.classList.add('on');
    try {
      await V.rateNotes(id, diff, b.dataset.answer);
      if (dlg.open) dlg.close();
      redrawAll();   // the link now reads 已反馈: that is the thank-you
    } catch {
      b.classList.remove('on');
      if (dlg.open) err.textContent = T('没发出去，请再试一次'); else say(T('没发出去，请再试一次'));   // closed while it was sending
    }
    sending = false; answers.forEach(x => { x.disabled = false; });
  };
  dlg.addEventListener('click', e => {
    const b = e.target.closest('[data-answer]');
    if (b) send(b); else if (e.target === dlg || e.target.closest('.ask-skip')) dlg.close();
  });
  dlg.addEventListener('close', () => dlg.remove());
  document.body.appendChild(dlg); dlg.showModal();
}

// ---------------------------------------------------------------- window.VM: what the screens' scripts use
const VM = window.VM = Object.assign({}, V, {
  TOUCH, screens: SCREEN_LOGIC, go: (name, props) => show(name, props || null, {}), redraw: redrawAll, say,
  back: () => { if (navStack.length > 1) { navStack.pop(); const prev = navStack[navStack.length - 1]; show(prev.name, prev.props, { fromBack: true }); } else show('Main.dc.html'); },
  play: (o, portrait) => startGame(o, portrait == null ? gamePortraitFor(cur) : portrait),
  setPauseDiff: d => { pauseDiff = d; }, game: () => Game, current: () => cur,
  wantPortrait, actions: { leave: leaveGame, rateNotes: ds => askNotes(ds.song, ds.diff) }, lastResult: null,
  // Your own song: pick a file, then the "正在准备音符" screen while it's analysed.
  pickSong() {
    const input = document.createElement('input'); input.type = 'file'; input.accept = 'audio/*,.mp3,.m4a,.wav,.ogg,.flac,.aac';
    input.onchange = async () => {
      const file = input.files && input.files[0]; if (!file) return;
      V.audio.unlock().catch(() => {});
      const inst = show('Preparing.dc.html', { progress: 0, title: file.name.replace(/\.[^.]+$/, '') }, {});
      try {
        const s = await V.addSong(file, p => { if (inst && cur && /Preparing/.test(cur)) { inst.props = Object.assign({}, inst.props, { progress: p }); inst._render(); } });
        if (/Preparing/.test(cur || '')) show('SongSelect.dc.html', { startTab: 'mine', openSong: s.id }, {});
      } catch (e) {
        if (/Preparing/.test(cur || '')) show('PrepareFailed.dc.html', { reason: e.code || 'analysis', title: file.name }, {});
      }
    };
    input.click();
  },
  // A VIPERMIX song (我的歌 on vipermix.cc): its notes are made on the site's server the first time,
  // so the "正在准备音符" screen shows until they arrive, then the song opens on the song list.
  openSiteSong(s, upright) {
    const inst = show('Preparing.dc.html', { progress: 8, title: s.title }, {});
    let progress = 8;
    V.siteChart(s, () => { progress = Math.min(92, progress + 7); if (inst && /Preparing/.test(cur || '')) { inst.props = Object.assign({}, inst.props, { progress }); inst._render(); } })
      .then(() => { if (/Preparing/.test(cur || '')) show('SongSelect.dc.html', { startTab: 'mine', openSong: s.id }, {}); })
      .catch(() => { if (/Preparing/.test(cur || '')) show('PrepareFailed.dc.html', { reason: 'analysis', title: s.title }, {}); });
  },
  // 试听: 20 seconds from the song's peak (or its start), on repeat until stopped.
  previewing: id => previewId === id && !!V.audio.previewTrack,
  async preview(s) {
    previewId = s.id;
    await V.audio.unlock();
    const buffer = s.kind === 'synth' ? await Game.renderSynth({ song: s.title, bpm: s.bpm, diff: 'normal' }) : (await V.prepare(s, V.levelsOf(s)[0])).buffer;
    if (previewId !== s.id) return;
    const real = s.kind === 'recorded' || s.kind === 'upload' || s.kind === 'vipermix' ? await V.prepare(s, 'normal') : null;
    const from = real && real.climax ? Math.max(0, real.climax - 4) : s.kind === 'synth' || s.kind === 'classical' ? 0 : Math.min(30, s.duration * 0.25);
    V.audio.preview({ buffer }, from, 20);
  },
  share: res => (shareModule || (shareModule = import('./share.js?v=da85586066'))).then(m => m.shareResult(res || VM.lastResult)).catch(() => say(T('没能做出成绩图'))),
});
keysHint();

// ---------------------------------------------------------------- boot
V.loadMine().then(() => redrawAll());
V.loadSite().then(list => { if (list.length) redrawAll(); });
V.loadMe().then(() => redrawAll());
let startScreen = location.hash ? location.hash.slice(1) + '.dc.html' : 'Main.dc.html';
if (!DEFS[startScreen] || startScreen === 'play.dc.html' || PLAY[startScreen]) startScreen = 'Main.dc.html';
try { history.replaceState({ s: stem(startScreen) }, '', here('#' + stem(startScreen))); } catch {}
document.documentElement.lang = V.getLang() === 'en' ? 'en' : 'zh-CN';
show(startScreen, null, { fromPop: true });
