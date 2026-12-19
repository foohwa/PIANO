// What each design screen shows, from the game's real data. A screen's script (screens/<Name>.js) is one
// line that calls one of these with itself; the sideways and upright versions of a screen share one function.
// `c` is the screen's component: c.props (what opened it), c.state / c.setState (what the player picked here).
const VM = () => window.VM;
const t = (s, v) => VM().T(s, v);
const safeCover = u => (typeof u === 'string' && u.startsWith('/static/') ? u : '');
const TONES = ['#2a1a52', '#16264f', '#341a4a', '#1b2d46', '#2a2952'];
const TAG = {
  orig: { text: '原创', bg: 'rgba(64,156,255,0.14)', color: '#409cff' },
  piano: { text: '挑战 · 钢琴', bg: 'rgba(255,179,64,0.16)', color: '#ffb340' },
  upload: { text: '上传的', bg: 'rgba(255,255,255,0.1)', color: '#b4b3ff' },
  vipermix: { text: 'VIPERMIX', bg: 'rgba(125,122,255,0.16)', color: '#b4b3ff' },
  prep: { text: '首次需准备', bg: 'rgba(255,159,10,0.16)', color: '#ff9f0a' },
  add: { text: '从手机选', bg: 'rgba(64,156,255,0.14)', color: '#409cff' },
  lock: { text: '需购买', bg: 'rgba(255,159,10,0.14)', color: '#ff9f0a' },
};
const tag = k => ({ ...TAG[k], text: t(TAG[k].text) });
const LEVEL_TEXT = {
  chill: { en: 'CHILL', desc: '节奏舒缓，无失败模式', n: 1 },
  normal: { en: 'NORMAL', desc: '节奏适中，高潮段有双押', n: 2 },
  expert: { en: 'EXPERT', desc: '最快速度，判定更严，失误扣更多', n: 3 },
  challenge: { en: 'CHALLENGE', desc: '贝多芬原谱 · 每个音都要弹 · 判定最严', n: 3 },
};

// ---------------------------------------------------------------- song cards
export function songMeta(s) {
  const V = VM(), parts = s.bpm ? [s.bpm + ' BPM'] : [];
  if (s.kind === 'vipermix' && s.artist) parts.unshift(s.artist);
  if (s.kind === 'synth') parts.push(t('合成曲'));
  else parts.push(V.mmss(Math.min(s.duration, s.kind === 'classical' ? s.duration : V.SONG_LIMIT)));
  if (s.key) parts.push(s.key.name + ' ' + t(s.key.mode === 'major' ? '大调' : '小调'));
  if (s.kind === 'classical') parts.push(t('贝多芬'));
  return parts.join(' · ');
}
export function card(s, i, hi, open) {
  const V = VM(), c = s.tone % 2 === 0 ? '#7d7aff' : '#409cff', best = V.bestRank(s.id);
  const cover = s.kind === 'vipermix' ? safeCover(s.cover) : '';
  const hasCover = !!cover;
  const tags = [];
  if (s.kind === 'synth') tags.push(tag('orig'));
  else if (s.kind === 'classical') tags.push(tag('piano'));
  else if (s.kind === 'upload') tags.push(tag('upload'));
  else if (s.kind === 'vipermix') {
    tags.push(tag('vipermix'));
    if (!s.chartReady && !s.analysis) tags.push(tag('prep'));
  }
  return {
    id: s.id, bpm: s.bpm, locked: false, uploader: '', title: V.titleOf(s), meta: songMeta(s),
    tags, hasTags: tags.length > 0,
    hasCover, noCover: !hasCover, cover,
    hasBest: !!best, best: best || '', bestColor: V.RANK_COLOR[best] || '#a1a1a6',
    tone: TONES[s.tone % 4], bars: s.bars.map(h => ({ h, c })), href: '#', open,
    border: hi ? 'rgba(125,122,255,0.65)' : 'rgba(255,255,255,0.07)', bg: hi ? 'rgba(94,92,230,0.18)' : 'rgba(28,18,52,0.72)',
  };
}
// "你第 3 名 · 差 kira 1,200" — the line on the difficulty sheet, from the song's online board.
export function boardLine(s, diff) {
  const V = VM();
  if (!V.ranked(s)) return t('手机上传的歌不上榜 · 最佳成绩存在这台设备上');
  const b = V.board(s.id, diff);
  if (!b) return V.failed(`board|${s.id}|${diff}|${V.SEASON}`) ? t('排行榜暂时连不上') : t('正在载入排行…');
  const top = b.top || [], you = b.you;
  if (!top.length) return V.isLoggedIn() ? t('还没有人上榜 · 第一个就是你') : t('还没有人上榜');
  if (!V.isLoggedIn()) return t('第 1 名 {name} {score}', { name: top[0].name, score: V.fmt(top[0].score) });
  if (!you) return t('你还没上榜 · 第 1 名 {name} {score}', { name: top[0].name, score: V.fmt(top[0].score) });
  if (you.rank === 1) return t('你是这首歌第 1 名');
  const above = top[you.rank - 2];
  return above ? t('你第 {rank} 名 · 差 {name} {gap}', { rank: you.rank, name: above.name, gap: V.fmt(above.score - you.score) }) : t('你第 {rank} 名', { rank: you.rank });
}

// ---------------------------------------------------------------- 01 选歌 + 02 选难度 (both orientations)
function makeUploadCard(V) {
  return {
    id: '', bpm: '', title: t('＋ 上传一首歌'),
    meta: t('MP3 / M4A / WAV · 几秒钟生成音符 · 歌只存在这台设备上'),
    tags: [tag('add')], hasTags: true, hasCover: false, noCover: true, cover: '',
    hasBest: false, best: '', bestColor: '#a1a1a6',
    tone: '#16264f', bars: [10, 18, 26, 18, 10].map(h => ({ h, c: '#409cff' })),
    href: '#', border: 'rgba(64,156,255,0.4)', bg: 'rgba(22,38,79,0.55)',
    open: e => { e && e.preventDefault && e.preventDefault(); V.pickSong(); },
  };
}
export function songSelect(c, upright) {
  const V = VM(), st = c.state || {}, P = c.props || {};
  const siteList = V.siteSongs(), mineList = V.mineSongs(), hasOwned = siteList.length > 0;
  const tab = st.tab || P.startTab || (hasOwned ? 'mine' : 'builtin');
  const q = (st.q || '').trim().toLowerCase(), sort = st.sort || 'list';
  const unified = hasOwned && tab !== 'public';
  const filterSort = list => {
    let out = list;
    if (q) out = out.filter(s => (V.titleOf(s) + ' ' + s.title + ' ' + (s.titleZh || '') + ' ' + (s.artist || '')).toLowerCase().includes(q));
    if (sort === 'bpm') out = out.slice().sort((a, b) => (a.bpm || 0) - (b.bpm || 0));
    return out;
  };
  let pool = tab === 'mine' ? [...siteList, ...mineList] : tab === 'builtin' ? V.BUILTIN : [];
  pool = filterSort(pool);
  const minePool = unified ? filterSort([...siteList, ...mineList]) : [];
  const builtinPool = unified ? filterSort(V.BUILTIN) : [];
  const activePool = unified ? [...minePool, ...builtinPool] : pool;
  // The sheet: the song picked (by id, so a redraw keeps it), or the one this screen was opened for.
  const asked = P.openSong || (P.song && V.song(P.song) ? V.song(P.song).id : null);
  let selId = st.sel !== undefined ? st.sel : (asked || (upright && P.showSheet === true ? (activePool[0] && activePool[0].id) : null));
  let sel = selId && V.song(selId);
  const sheetOpen = !!sel;
  if (!sel) sel = activePool[0] || V.BUILTIN[0];
  const levels = V.levelsOf(sel);
  const diff = levels.includes(st.diff) ? st.diff : levels.includes(P.diff) ? P.diff : (V.last() && levels.includes(V.last().diff) ? V.last().diff : levels[Math.min(1, levels.length - 1)]);
  const open = s => e => {
    if (e && e.preventDefault) e.preventDefault(); V.audio.stopPreview();
    // A VIPERMIX song needs its notes from the site first: "正在准备音符", then back here with the song open.
    if (s.kind === 'vipermix' && !s.analysis) { V.openSiteSong(s, upright); return; }
    c.setState({ sel: s.id, preview: false });
  };
  const songs = unified ? [] : pool.map((s, i) => card(s, i, sheetOpen && s.id === sel.id, open(s)));
  if (!unified && tab === 'mine') songs.unshift(makeUploadCard(V));
  const sections = [];
  if (unified) {
    const mineCards = minePool.map((s, i) => card(s, i, sheetOpen && s.id === sel.id, open(s)));
    if (!q) mineCards.push(makeUploadCard(V));
    if (mineCards.length) sections.push({ id: 'mine', title: t('我的歌'), count: t('{n} 首', { n: minePool.length }), songs: mineCards });
    const builtinCards = builtinPool.map((s, i) => card(s, i, sheetOpen && s.id === sel.id, open(s)));
    if (builtinCards.length) sections.push({ id: 'builtin', title: t('游戏自带'), count: t('{n} 首', { n: builtinPool.length }), songs: builtinCards });
  }
  const siteCount = siteList.length, mineCount = siteCount + mineList.length, builtinCount = V.BUILTIN.length;
  const defs = [
    { id: 'mine', label: t('我的歌'), count: String(mineCount), short: String(mineCount), sub: t(V.ON_SITE ? 'VIPERMIX 买的 · 手机上传的' : '从手机上传 · 存在这台设备') },
    { id: 'public', label: t('大众'), count: '—', short: '—', sub: t('会员分享 · 即将上线') },
    { id: 'builtin', label: t(upright ? '自带' : '游戏自带'), count: String(builtinCount), short: String(builtinCount), sub: t('录音 {a} · 合成 {b} · 钢琴 {c}', { a: 8, b: 3, c: 3 }) },
  ];
  const on = { b: 'rgba(125,122,255,0.6)', bg: 'rgba(94,92,230,0.18)' }, off = { b: 'rgba(255,255,255,0.07)', bg: 'rgba(28,18,52,0.6)' };
  const jumpTo = (id, instant) => {
    requestAnimationFrame(() => {
      const scroller = document.querySelector('.vm-song-scroll');
      const sec = scroller && scroller.querySelector('[data-section="' + id + '"]');
      if (scroller && sec) scroller.scrollTo({ top: Math.max(0, sec.offsetTop - 4), behavior: instant ? 'auto' : 'smooth' });
    });
  };
  const tabs = defs.map(d => ({
    label: d.label, count: upright ? d.short : d.count, sub: d.sub, pressed: d.id === tab ? 'true' : 'false',
    border: d.id === tab ? on.b : off.b, bg: upright ? (d.id === tab ? '#5e5ce6' : 'transparent') : (d.id === tab ? on.bg : off.bg),
    color: d.id === tab ? '#ffffff' : '#a1a1a6',
    pick: () => {
      V.audio.stopPreview();
      const wasPublic = tab === 'public';
      c.setState({ tab: d.id, sel: null, q: hasOwned && d.id !== 'public' && !wasPublic ? (st.q || '') : '', preview: false });
      if (hasOwned && d.id !== 'public') jumpTo(d.id, wasPublic);
    },
  }));
  // The empty states: 大众 stays "即将上线".
  const showEmpty = tab === 'public';
  const empty = tab === 'public'
    ? { title: t('大众的歌马上就来'), text: t('会员在 VIPERMIX 分享的歌会出现在这里，试听免费，买了就能玩，也能上排行榜。'), link: t('去 VIPERMIX 看看'), alt: t('先玩自带的歌'), altClick: () => { c.setState({ tab: 'builtin', sel: null }); if (hasOwned) jumpTo('builtin', true); }, note: t('游戏连上 VIPERMIX 账号后自动显示') }
    : { title: t('你还没有自己的歌'), text: t('从手机选一首歌，几秒钟生成音符，之后在这里直接玩。'), link: t('去 VIPERMIX 买歌'), alt: t('＋ 上传一首歌'), altClick: () => V.pickSong(), note: t('歌只存在这台设备上') };
  const lv = levels.map(id => {
    const L = LEVEL_TEXT[id], isOn = id === diff, accent = V.COLOR[id], fill = isOn ? accent : '#86868b', none = 'rgba(255,255,255,0.12)';
    return {
      id, name: t(V.LABEL[id]), en: L.en, desc: t(L.desc), accent, notes: notesOf(sel, id), pressed: isOn ? 'true' : 'false', bw: isOn ? '2px' : '1px',
      border: isOn ? accent : 'rgba(255,255,255,0.08)', bg: isOn ? 'rgba(94,92,230,0.16)' : 'rgba(12,7,26,0.5)',
      b1: fill, b2: L.n >= 2 ? fill : none, b3: L.n >= 3 ? fill : none, pick: () => c.setState({ diff: id }),
    };
  });
  const preview = !!st.preview && V.previewing(sel.id);
  const selCard = card(sel, 0, true, () => {});
  const showSections = unified && !showEmpty;
  const showSingle = !unified && !showEmpty;
  const showNoMatch = !showEmpty && !!q && (unified ? sections.length === 0 : songs.length === 0);
  return {
    tabs, songs, sections, sel: selCard, levels: lv, diff,
    groupTitle: unified ? t('全部歌曲') : defs.find(d => d.id === tab).label,
    groupCount: unified ? t('{n} 首', { n: mineCount + builtinCount }) : tab === 'mine' ? (siteCount ? t('{n} 首', { n: mineCount }) : t('{n} 首 · 只存在这台设备上', { n: mineCount })) : tab === 'builtin' ? t('{n} 首', { n: builtinCount }) : t('即将上线'),
    searchHint: t(tab === 'public' ? '歌名 / 上传者' : '搜歌名'), hint: t(tab === 'public' ? '歌名 / 上传者' : '搜歌名'),
    q: st.q || '', onSearch: e => c.setState({ q: e.target.value }),
    sortLabel: t(sort === 'bpm' ? 'BPM ↑' : '默认'), sort: t(sort === 'bpm' ? 'BPM ↑' : '默认'), toggleSort: () => c.setState({ sort: sort === 'bpm' ? 'list' : 'bpm' }),
    showEmpty, showList: !showEmpty, showSections, showSingle, showNoMatch,
    emptyTitle: empty.title, emptyText: empty.text, emptyLink: empty.link, emptyAlt: empty.alt, emptyAltClick: empty.altClick, emptyNote: empty.note,
    pickPublic: empty.altClick,
    boardLine: boardLine(sel, diff),
    sheetOpen, selLocked: false, selOpen: true,
    closeSheet: () => { V.audio.stopPreview(); c.setState({ sel: '', preview: false }); }, close: () => { V.audio.stopPreview(); c.setState({ sel: '', preview: false }); },
    previewLabel: t(preview ? '停止' : '试听'), previewOn: preview, previewOff: !preview, previewPressed: preview ? 'true' : 'false',
    previewBorder: preview ? 'rgba(125,122,255,0.6)' : 'rgba(255,255,255,0.14)', previewBg: preview ? 'rgba(94,92,230,0.22)' : 'rgba(12,7,26,0.5)',
    togglePreview: () => { if (preview) { V.audio.stopPreview(); c.setState({ preview: false }); } else { c.setState({ preview: true }); V.preview(sel).then(() => c.forceUpdate()).catch(() => { c.setState({ preview: false }); V.say(t('试听暂时放不了')); }); } },
  };
}
const notesCache = new Map();
function notesOf(s, diff) {
  const k = s.id + '|' + diff;
  if (s.kind === 'vipermix' && !s.analysis) return 0;     // its notes come from the site when it's opened
  if (!notesCache.has(k)) notesCache.set(k, VM().noteCount(s, diff));
  return notesCache.get(k);
}

// ---------------------------------------------------------------- 排行榜 (both orientations)
const MEDAL = [{ c: '#120a24', bg: '#ff9f0a' }, { c: '#120a24', bg: '#d9d2ee' }, { c: '#120a24', bg: '#f0a27a' }];
const initialOf = name => (String(name || '?').replace(/^@/, '').charAt(0) || '?').toUpperCase();
const kindLabel = s => t(s.kind === 'synth' ? '游戏自带 · 原创' : s.kind === 'classical' ? '挑战 · 钢琴' : s.kind === 'vipermix' ? 'VIPERMIX 歌曲' : '游戏自带');
const fallbackBars = (i, k = 0.7) => [12, 20, 15, 22].map((h, j) => Math.round((h + ((i + j) % 3) * 2) * k));
export function leaderboard(c) {
  const V = VM(), st = c.state || {}, P = c.props || {};
  const ctxKey = st.ctxSong !== undefined ? st.ctxSong : (P.song || '');
  const ctxLocal = ctxKey ? V.song(ctxKey) : null;
  const ctx = ctxLocal || st.ctxMeta || null;
  const board = st.board || (ctx ? 'track' : (P.board || 'song'));
  const period = st.period || 'week', season = period === 's1' ? 1 : V.SEASON, span = period === 'week' ? 'week' : 'all';
  const levels = ctxLocal ? V.levelsOf(ctxLocal) : V.LEVELS;
  let diff = st.diff || (board === 'track' ? (P.songDiff || 'normal') : 'normal');
  if (board === 'track' && !levels.includes(diff)) diff = levels[levels.length - 1];
  const openWho = st.player !== undefined ? st.player : (P.openPlayer || '');
  const openFor = who => () => c.setState({ player: who });
  const meInfo = V.me(), loggedIn = V.isLoggedIn(), myWho = V.myWho();
  const myName = meInfo.name || t('你');
  const canSetName = !!(loggedIn && meInfo.placeholder && meInfo.settingsUrl);
  const settingsUrl = meInfo.settingsUrl || '/member/settings';
  let rows = [], me = { rank: '—', name: myName, sub: '', metric: '', trend: '', showSetName: false, settingsUrl }, showMe = false;
  let desc = '', loading = false, down = false;
  const note = (data, key) => { if (!data) { loading = !V.failed(key); down = V.failed(key); } return data; };
  const ctxTitle = ctx ? (ctxLocal ? V.titleOf(ctxLocal) : (ctx.title || ctx.id)) : '';
  if (board === 'track' && ctx) {
    const key = `board|${ctx.id}|${diff}|${season}`, b = note(V.board(ctx.id, diff, season), key);
    const playable = !!ctxLocal && V.ranked(ctxLocal);
    desc = t('{song} · {diff} · 比你高的点「去超越」直接开打', { song: ctxTitle, diff: t(V.LABEL[diff]) });
    const top = (b && b.top) || [], you = b && b.you;
    rows = top.slice(0, 20).map((e, i) => {
      const beaten = !!you && you.score >= e.score, mine = !!myWho && e.who === myWho;
      return {
        rank: i + 1, isSong: false, isPlayer: true, name: e.name, score: e.score, sub: t('{g} 评级', { g: e.grade || '—' }), metric: V.pad7(e.score),
        initial: initialOf(e.name), tone: TONES[i % TONES.length], open: openFor(e.who), who: e.who,
        rankLine: t('{song} · {diff} 第 {n} 名', { song: ctxTitle, diff: t(V.LABEL[diff]), n: i + 1 }),
        hasChase: playable && !beaten && !mine, beaten: beaten && !mine, showChevron: false,
        showSetName: mine && canSetName, settingsUrl,
        chaseLabel: t('去超越'), chaseHref: 'Countdown.dc.html', chaseTarget: '_self', chaseBg: '#5e5ce6', chaseBorder: 'transparent',
      };
    });
    if (loggedIn) {
      showMe = true;
      me = you
        ? { rank: String(you.rank), name: myName, sub: t('这首歌 · {diff}', { diff: t(V.LABEL[diff]) }), metric: V.pad7(you.score), trend: you.rank <= 5 ? t('前 5') : top[4] ? t('差第 5 名 {gap}', { gap: V.fmt(top[4].score - you.score) }) : '', showSetName: canSetName, settingsUrl }
        : { rank: '—', name: myName, sub: t(playable ? '还没玩过这首 · 打一次就上榜' : '手机上传的歌不上榜'), metric: '', trend: '', showSetName: canSetName, settingsUrl };
    }
  } else if (board === 'song') {
    const key = `songs|${span}|${season}`, data = note(V.songsBoard(span, season), key) || {};
    desc = t(span === 'week' ? '本周游玩次数 · 点「榜单」看这首歌谁最强' : '累计游玩次数 · 点「榜单」看这首歌谁最强');
    const seen = new Set(), items = [];
    for (const [id, info] of Object.entries(data)) {
      seen.add(id);
      const local = V.song(id), isVmx = id.startsWith('vmx-') || (local && local.kind === 'vipermix');
      if (!local && !isVmx && !info.title) continue;
      const title = local ? V.titleOf(local) : (info.title || id);
      const cover = safeCover((local && local.kind === 'vipermix' ? local.cover : null) || info.cover);
      items.push({ id, local, isVmx, title, cover, plays: info.plays || 0 });
    }
    for (const s of V.BUILTIN) {
      if (seen.has(s.id)) continue;
      if (!Object.keys(data).length || items.length < 12) items.push({ id: s.id, local: s, isVmx: false, title: V.titleOf(s), cover: '', plays: 0 });
    }
    rows = items.sort((a, b) => b.plays - a.plays).slice(0, 20).map((x, i) => {
      const hasCover = !!x.cover;
      const sub = x.isVmx ? t('VIPERMIX 歌曲') : (x.local ? kindLabel(x.local) : t('游戏自带'));
      return {
        rank: i + 1, isSong: true, isPlayer: false, name: x.title, id: x.id, sub,
        bpm: (x.local && x.local.bpm) || 120, canPlay: !!x.local,
        hasCover, noCover: !hasCover, cover: x.cover,
        btn: t('去玩'), href: 'SongSelect.dc.html', target: '_self',
        btnBg: 'rgba(94,92,230,0.2)', btnBorder: 'rgba(125,122,255,0.4)', btnColor: '#b4b3ff',
        metric: t('{n} 次', { n: V.fmt(x.plays) }),
        bars: x.local ? x.local.bars.slice(0, 4).map(h => Math.round(h * 0.7)) : fallbackBars(i, 0.7),
        barColor: i % 2 ? '#409cff' : '#7d7aff', tone: TONES[i % TONES.length],
        openSong: () => c.setState({
          board: 'track', ctxSong: x.id,
          ctxMeta: x.local ? null : { id: x.id, title: x.title, cover: x.cover, kind: x.isVmx ? 'vipermix' : 'recorded' },
          diff: x.local && !V.levelsOf(x.local).includes('normal') ? V.levelsOf(x.local)[0] : 'normal', player: '',
        }),
      };
    });
    const l = V.last();
    if (l) { showMe = true; me = { rank: '', name: t('你最近玩的'), sub: V.titleOf(l.song), metric: '', trend: '', showSetName: false, settingsUrl }; }
  } else {
    const byDiff = board === 'diff', isVmxBoard = board === 'vmx', songsFilter = isVmxBoard ? 'vipermix' : 'all';
    const key = `players|${span}|${byDiff ? diff : ''}|${season}|${songsFilter}`;
    const data = note(V.playersBoard(span, byDiff ? diff : '', season, songsFilter), key);
    const label = t(V.LABEL[diff]);
    desc = isVmxBoard
      ? t(span === 'week' ? '本周 VIPERMIX 歌曲总分 · 点玩家看 TA 的歌' : 'VIPERMIX 歌曲总分 · 点玩家看 TA 的歌')
      : byDiff
        ? t('{label} · 每首歌最佳分加总 · 点玩家看 TA 的歌', { label })
        : t(span === 'week' ? '本周所有难度总分 · 点玩家看 TA 的歌' : '所有难度总分 · 点玩家看 TA 的歌');
    rows = ((data && data.players) || []).slice(0, 20).map((p, i) => {
      const mine = !!myWho && p.who === myWho;
      return {
        rank: i + 1, isSong: false, isPlayer: true, name: p.name, who: p.who,
        sub: byDiff ? t('{n} 个 S', { n: p.s || 0 }) : t('打过 {n} 首', { n: p.songs || 0 }),
        metric: V.fmt(p.total), initial: initialOf(p.name), tone: TONES[i % TONES.length], open: openFor(p.who),
        rankLine: isVmxBoard ? t('VIPERMIX 歌曲总榜 第 {n} 名', { n: i + 1 }) : byDiff ? t('{label}排行 第 {n} 名', { label, n: i + 1 }) : t('个人排行 第 {n} 名', { n: i + 1 }),
        hasChase: false, beaten: false, showChevron: true,
        showSetName: mine && canSetName, settingsUrl,
      };
    });
    const you = data && data.you;
    if (loggedIn) {
      showMe = true;
      me = you
        ? { rank: String(you.rank), name: myName, sub: byDiff ? t('{n} 个 S · {label}', { n: you.s || 0, label }) : t('打过 {n} 首', { n: you.songs || 0 }), metric: V.fmt(you.total), trend: '', showSetName: canSetName, settingsUrl }
        : { rank: '—', name: myName, sub: t(isVmxBoard ? '打一首 VIPERMIX 歌就上榜' : '打一首就上榜'), metric: '', trend: '', showSetName: canSetName, settingsUrl };
    }
  }
  // Nothing to list: the middle of the list says why, instead of an empty screen.
  const noneText = rows.length ? '' : loading ? t('正在载入排行…') : down ? t('排行榜暂时连不上 · 稍后再试')
    : board === 'track' && loggedIn ? t('还没有人上榜 · 第一个就是你') : board !== 'track' && period === 'week' ? t('本周还没有人上榜') : t('还没有人上榜');
  rows = rows.map((r, i) => Object.assign(r, {
    rankColor: i < 3 ? MEDAL[i].c : '#a1a1a6', rankBg: i < 3 ? MEDAL[i].bg : 'rgba(255,255,255,0.06)',
    rowBg: r.who && (r.who === openWho || (myWho && r.who === myWho)) ? 'rgba(94,92,230,0.22)' : 'rgba(28,18,52,0.72)',
    rowBorder: r.who && r.who === openWho ? 'rgba(125,122,255,0.6)' : (myWho && r.who === myWho) ? 'rgba(255,255,255,0.19)' : 'rgba(255,255,255,0.06)',
  }));
  // The player sheet: their best on each song (including VIPERMIX songs the viewer may not own).
  let pl = null;
  if (openWho) {
    const key = `profile|${openWho}|${season}`, prof = V.profile(openWho, season), row = rows.find(r => r.who === openWho);
    const name = (prof && prof.name) || (row && row.name) || (V.failed(key) ? t('连不上') : t('载入中…'));
    const isSelf = !!myWho && openWho === myWho;
    const songs = ((prof && prof.bests) || []).map((b, i) => {
      const s = V.song(b.song), isVmx = b.song.startsWith('vmx-') || (s && s.kind === 'vipermix');
      if (!s && !isVmx && !b.title) return null;
      const d = V.diffOf(b.difficulty), title = s ? V.titleOf(s) : (b.title || b.song);
      const cover = safeCover((s && s.kind === 'vipermix' ? s.cover : null) || b.cover);
      const hasCover = !!cover;
      const mine = s && season === V.SEASON ? V.best(s.id, d) : null, gap = mine ? mine.score - b.score : null, ahead = gap != null && gap > 0;
      const canChase = !!s && V.ranked(s);
      return {
        song: title, id: s ? s.id : b.song, bpm: (s && s.bpm) || 120, diff: d, diffLabel: t(V.LABEL[d]), diffColor: V.COLOR[d],
        hasCover, noCover: !hasCover, cover, canChase, isVmx,
        theirScore: b.score, theirs: V.pad7(b.score), rankTxt: b.grade || '—', rankColor: V.RANK_COLOR[b.grade] || '#a1a1a6',
        theirLead: t('TA 得分 '), mine: mine ? V.pad7(mine.score) : t('没玩过'), mineText: mine ? t('你 {n}', { n: V.pad7(mine.score) }) : t('你没玩过'),
        gapTxt: !canChase ? t('VIPERMIX 歌曲') : gap == null ? t('目标 {n}', { n: V.fmt(b.score) }) : ahead ? t('你领先 +{n}', { n: V.fmt(gap) }) : gap === 0 ? t('打平') : t('差 {n}', { n: V.fmt(-gap) }),
        gapColor: !canChase ? '#b4b3ff' : gap == null ? '#a1a1a6' : ahead ? '#409cff' : '#ff8aa0',
        btn: t(ahead ? '再刷一次' : '去超越'), href: 'Countdown.dc.html', target: '_self',
        btnBg: ahead ? 'rgba(64,156,255,0.18)' : '#5e5ce6', btnBorder: ahead ? 'rgba(64,156,255,0.45)' : 'transparent',
        tone: TONES[i % TONES.length], bars: s ? s.bars.slice(0, 4).map(h => Math.round(h * 0.6)) : fallbackBars(i, 0.6),
        barColor: i % 2 ? '#409cff' : '#7d7aff',
        sortKey: !canChase ? 3e8 - b.score : gap == null ? 1e8 + b.score : ahead ? 2e8 + gap : -gap,
      };
    }).filter(Boolean).sort((a, b) => a.sortKey - b.sortKey);
    pl = {
      name, initial: initialOf(name), rankLine: row ? row.rankLine : prof && prof.rank ? t('个人排行 第 {n} 名', { n: prof.rank }) : t('排行榜玩家'),
      tone: TONES[openWho.charCodeAt(0) % TONES.length], ring: prof && prof.rank && prof.rank <= 3 ? '#ff9f0a' : 'rgba(125,122,255,0.5)',
      total: prof ? V.fmt(prof.total) : '—', totalLabel: t('总分'), sCount: prof ? prof.s || 0 : 0,
      beatable: songs.filter(s => s.canChase && s.btn === t('去超越')).length, songs,
      showSetName: isSelf && canSetName, settingsUrl,
    };
  }
  const on = { b: 'rgba(255,159,10,0.55)', bg: 'rgba(255,159,10,0.12)' }, off = { b: 'rgba(255,255,255,0.07)', bg: 'rgba(28,18,52,0.6)' };
  const bdefs = [];
  if (ctx) bdefs.push({ id: 'track', label: t('这首歌 · {song}', { song: ctxTitle }), sub: t('谁比你高，直接去超越') });
  bdefs.push(
    { id: 'song', label: t('歌曲排行'), sub: t('最多人玩的歌') },
    { id: 'vmx', label: t('VIPERMIX 歌曲总榜'), sub: t('VIPERMIX 曲库总分') },
    { id: 'diff', label: t('难度排行'), sub: t('轻松 / 普通 / 高手') },
    { id: 'player', label: t('个人排行'), sub: t('所有难度总分 · 可看详情') },
  );
  const seg = (id, now) => ({ bg: id === now ? '#f5f5f7' : 'transparent', color: id === now ? '#120a24' : '#a1a1a6', pressed: id === now ? 'true' : 'false' });
  return {
    boards: bdefs.map(b => ({ label: b.label, sub: b.sub, border: b.id === board ? on.b : off.b, bg: b.id === board ? on.bg : off.bg, pressed: b.id === board ? 'true' : 'false', pick: () => c.setState({ board: b.id, player: '' }) })),
    showDiff: board === 'diff' || board === 'track', showPeriod: board !== 'track',
    diffs: levels.map(d => Object.assign({ label: t(V.LABEL[d]), pick: () => c.setState({ diff: d, player: '' }) }, seg(d, diff))),
    periods: [['week', '本周'], ['all', '全部'], ['s1', '第 1 季']].map(p => Object.assign({ label: t(p[1]), pick: () => c.setState({ period: p[0], player: '' }) }, seg(p[0], period))),
    showNone: !rows.length, noneText, // English tabs need two rows, unless the screen is a wide one (a tablet)
    listTop: board === 'diff' && V.getLang() === 'en' && 720 * window.innerWidth / window.innerHeight < 480 ? '356px' : '314px',
    desc, rows, me, showMe, ctx: { song: ctx ? ctx.id : '', bpm: (ctxLocal && ctxLocal.bpm) || '', diff },
    sheetOpen: !!pl, pl: pl || { name: '', songs: [] }, close: () => c.setState({ player: '' }),
  };
}

// ---------------------------------------------------------------- 开始页: 继续上次
export function main() {
  const V = VM(), l = V.last(), s = l ? l.song : V.song('mohicans'), diff = l ? l.diff : 'normal', b = V.best(s.id, diff);
  return { last: { id: s.id, bpm: s.bpm, diff, lead: t(l ? '继续上次' : '马上开玩'), title: V.titleOf(s), diffLabel: t(V.LABEL[diff]), rank: b ? b.rank : '', rankColor: b ? V.RANK_COLOR[b.rank] : '#ff9f0a' } };
}

// ---------------------------------------------------------------- 结算
const GRADS = {
  S: ['linear-gradient(180deg, #ffd60a 0%, #ff9f0a 100%)', 'rgba(255,159,10,0.45)'],
  A: ['linear-gradient(180deg, #dcdcff 0%, #7d7aff 60%, #5e5ce6 100%)', 'rgba(125,122,255,0.45)'],
  B: ['linear-gradient(180deg, #d6e9ff 0%, #409cff 60%, #5e5ce6 100%)', 'rgba(64,156,255,0.4)'],
  C: ['linear-gradient(180deg, #f5f5f7 0%, #a1a1a6 100%)', 'rgba(161,161,166,0.3)'],
  D: ['linear-gradient(180deg, #ff8aa0 0%, #ff375f 100%)', 'rgba(255,55,95,0.35)'],
};
const scoreParts = n => { const s7 = String(Math.max(0, Math.round(n))).padStart(7, '0'), lead = (s7.match(/^0*/) || [''])[0].slice(0, 6); return { scoreLead: lead, scoreRest: s7.slice(lead.length) }; };
// The small "how were the notes?" link under a finished or failed game (shell.js opens the sheet).
const notesLink = r => {
  const V = VM(), can = !!r.id && V.canRateNotes(V.song(r.id)), sent = can && V.notesRated(r.id, r.diff);
  return { askNotes: can && !sent, notesSent: sent, changeRight: can ? '50%' : '20px', songId: r.id || r.song, diff: r.diff };
};
export function results(c) {
  const V = VM(), r = Object.assign({ id: '', song: '', diff: 'normal', rank: 'D', score: 0, pb: 0, accuracy: 0, maxCombo: 0, perfect: 0, great: 0, good: 0, miss: 0 }, c.props.result || {});
  V.lastResult = r;
  const g = GRADS[r.rank] || GRADS.S, info = r.rankInfo || {}, meInfo = V.me();
  const loggedIn = r.loggedIn != null ? !!r.loggedIn : V.isLoggedIn();
  let songRank, rankLead, rankTail, rankNo;
  if (!r.ranked) {
    songRank = t('手机上传的歌不上榜');
    rankLead = ''; rankTail = '';
    rankNo = t('不上榜');
  } else if (!loggedIn) {
    songRank = t('查看这首歌的排行榜');
    rankLead = ''; rankTail = '';
    rankNo = t('查看榜单');
  } else {
    songRank = info.rank ? String(info.rank) + (info.players ? ' / ' + info.players : '') : info.pending || !r.rankInfo ? '…' : '—';
    rankLead = t('这首歌你第') + ' '; rankTail = ' ' + t('名 · 看看谁比你高');
    rankNo = t('第 {{ songRank }}').replace('{{ songRank }}', songRank);
  }
  const showSetName = !!(r.ranked && loggedIn && meInfo.placeholder && meInfo.settingsUrl);
  const rankColor = { S: '#ff9f0a', A: '#7d7aff', B: '#409cff', C: '#a1a1a6', D: '#ff375f' }[r.rank] || '#ff9f0a';
  return {
    songId: r.id || r.song, song: r.song, bpm: r.bpm, diff: r.diff, score: r.score, songRank, rankLead, rankTail, rankNo, rankColor, diffLabel: t(V.LABEL[r.diff] || r.diff),
    showSetName, playerName: meInfo.name || '', settingsUrl: meInfo.settingsUrl || '/member/settings',
    headline: t({ S: '节奏超棒！', A: '节奏超棒！', B: '打得不错！', C: '差一点点！', D: '多练几次就好！' }[r.rank] || '节奏超棒！'),
    rank: r.rank, rankGrad: g[0], rankGlow: g[1], ...scoreParts(r.score),
    newBest: !!r.newBest && !r.target, notBest: !r.newBest && !r.target,
    beatTarget: !!(r.target && r.score > r.target.score), missTarget: !!(r.target && r.score <= r.target.score),
    targetName: r.target ? r.target.name : '', targetGap: r.target ? (r.score > r.target.score ? '+' + V.fmt(r.score - r.target.score) : V.fmt(r.target.score - r.score)) : '',
    delta: '+' + V.fmt(Math.max(0, r.score - r.pb)), pb: V.pad7(r.pb),
    accuracy: (Math.round(r.accuracy * 10) / 10).toFixed(1) + '%', maxCombo: r.maxCombo,
    greatMin: r.great > 0 ? '4px' : '0px', goodMin: r.good > 0 ? '4px' : '0px', missMin: r.miss > 0 ? '4px' : '0px',
    perfect: r.perfect, great: r.great, good: r.good, miss: r.miss, ...notesLink(r),
  };
}
export function resultsFailed(c) {
  const V = VM(), r = Object.assign({ song: '', diff: 'normal', score: 0, accuracy: 0, maxCombo: 0, perfect: 0, great: 0, good: 0, miss: 0, survived: 0, total: 1 }, c.props.result || {});
  const s = Math.max(0, Math.round(r.survived));
  return { song: r.song, diffLabel: t(V.LABEL[r.diff] || r.diff), ...scoreParts(r.score), survived: String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'),
    pct: Math.max(1, Math.min(100, Math.round(r.survived / Math.max(1, r.total) * 100))) + '%', accuracy: (Math.round(r.accuracy * 10) / 10).toFixed(1) + '%',
    maxCombo: r.maxCombo, perfect: r.perfect, great: r.great, good: r.good, miss: r.miss, ...notesLink(r) };
}

// ---------------------------------------------------------------- 暂停 / 设置 / 同步测试 / 按键
const latencyText = () => { const l = Math.round(Number(VM().settings.latency) || 0); return (l > 0 ? '+' : '') + l; };
const nudge = (c, d) => () => { const V = VM(); V.setSetting('latency', Math.max(-200, Math.min(400, Math.round((Number(V.settings.latency) || 0) + d)))); c.forceUpdate(); };
export function pause(c) {
  const V = VM(), st = c.state || {}, info = Object.assign({ song: '', diff: 'normal', time: '', progress: '0%', score: '0000000', combo: 0, energy: '100%' }, c.props.info || {});
  const cfg = V.game().config(), s = cfg && V.song(cfg.id), levels = s ? V.levelsOf(s) : V.LEVELS, diff = st.diff || info.diff;
  V.setPauseDiff(diff);
  return { info: Object.assign({}, info, { diffLabel: t(V.LABEL[info.diff] || info.diff) }),
    diffs: levels.map(id => { const on = id === diff; return { label: t(V.LABEL[id]), pressed: on ? 'true' : 'false', bg: on ? '#5e5ce6' : 'transparent', color: on ? '#ffffff' : '#a1a1a6', pick: () => c.setState({ diff: id }) }; }),
    latencyText: latencyText(), minus: nudge(c, -10), plus: nudge(c, 10) };
}
export function settings(c) {
  const V = VM(), orient = V.settings.orient;
  const defs = [['landscape', '横屏', '视野宽 · 信息全'], ['portrait', '竖屏', '赛道更长 · 单手能玩'], ['auto', '跟随手机', '转到哪边 · 就用哪边']];
  const orients = defs.map(([id, label, sub]) => { const on = id === orient; return { label: t(label), sub: t(sub), isLand: id === 'landscape', isPort: id === 'portrait', isAuto: id === 'auto',
    pressed: on ? 'true' : 'false', bw: on ? '2px' : '1px', border: on ? '#7d7aff' : 'rgba(255,255,255,0.08)', bg: on ? 'rgba(94,92,230,0.18)' : 'rgba(12,7,26,0.55)', ic: on ? '#f5f5f7' : '#86868b', ic2: on ? '#409cff' : '#636366',
    pick: () => { V.setSetting('orient', id); c.forceUpdate(); } }; });
  const notes = { landscape: ['横屏：左右显示分数和连击，四条轨道更宽。', '看横屏 →', 'SongSelect.dc.html'], portrait: ['竖屏：赛道拉长，按键垫变大，菜单改成上下排。', '看竖屏 →', 'PortraitSongSelect.dc.html'],
    auto: ['跟随手机转向，竖着拿就是竖屏版，不再弹「请横屏」。', '去选歌 →', 'SongSelect.dc.html'] }[orient];
  // The key window is drawn for a computer (1440×900): on a phone it would be a tiny box, so there's no way in.
  const canSetKeys = !V.TOUCH || Math.min(window.innerWidth, window.innerHeight) >= 700;
  return { canSetKeys, noSetKeys: !canSetKeys, orients, note: t(notes[0]), previewLabel: t(notes[1]), previewHref: notes[2], latencyText: latencyText(), minus: nudge(c, -10), plus: nudge(c, 10) };
}
// The sync test: a click every 0.6 s; tap with it. Your median offset becomes the sound delay.
const BEAT = 0.6, NEED = 8;
export function syncTest(c) {
  const V = VM(), st = c.state || {}, taps = st.taps || [];
  if (!c._clicks) { c._clicks = true; V.audio.unlock().then(() => V.audio.startClicks(BEAT)).catch(() => {}); }
  const done = taps.length >= NEED;
  const tap = () => {
    const a = V.audio; if (!a.ctx || !a.clicking) return;
    const at = a.ctx.currentTime - (a.ctx.outputLatency || a.ctx.baseLatency || 0), k = Math.round((at - a.startTime) / BEAT), off = at - (a.startTime + k * BEAT);
    if (k < 1) return;
    const next = (done ? [] : taps).concat(off);
    if (next.length >= NEED) { const s = next.slice().sort((x, y) => x - y), med = (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2; V.setSetting('latency', Math.max(-200, Math.min(400, Math.round(med * 1000)))); }
    c.setState({ taps: next });
  };
  const l = Math.round(Number(V.settings.latency) || 0);
  return { dots: Array.from({ length: NEED }, (_, i) => ({ c: i < taps.length ? '#7d7aff' : 'rgba(255,255,255,0.12)' })),
    status: done ? t(l >= 0 ? '你的点击平均晚 {n} 毫秒，判定已自动调整。' : '你的点击平均早 {n} 毫秒，判定已自动调整。', { n: Math.abs(l) }) : t('继续点击…还需 {n} 次', { n: NEED - taps.length }),
    statusColor: done ? '#409cff' : '#f5f5f7', latencyText: latencyText(), tap, minus: nudge(c, -10), plus: nudge(c, 10) };
}
export function desktopKeys(c) {
  const V = VM(), st = c.state || {}, DEF = ['Z', 'X', '<', '>'], keys = V.settings.keys;
  const listening = typeof st.listening === 'number' ? st.listening : -1, msg = st.msg != null ? t(st.msg, st.vars) : t('点一条轨道，再按键盘上的键'), msgColor = st.msgColor || '#86868b';
  const save = (next, m, vars, color) => { V.setSetting('keys', next); c.setState({ listening: -1, msg: m, vars, msgColor: color || '#409cff' }); };
  const mapKey = k => { if (k === ',' || k === '<') return '<'; if (k === '.' || k === '>') return '>'; if (k === ' ') return 'Space'; const arrows = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓' }; if (arrows[k]) return arrows[k]; if (k && k.length === 1 && /[a-z0-9]/i.test(k)) return k.toUpperCase(); return null; };
  const slots = keys.map((key, i) => {
    const on = i === listening;
    return { label: t('轨道 {n}', { n: i + 1 }), aria: t('轨道 {n}，当前按键 {k}，点击后按新键', { n: i + 1, k: key }), key: on ? t('按键…') : key, keySize: on ? '15px' : (key.length > 2 ? '18px' : '30px'),
      keyColor: on ? '#7d7aff' : '#f5f5f7', hint: t(on ? '按一个键' : '点击修改'), hintColor: on ? '#7d7aff' : '#86868b', border: on ? '#7d7aff' : 'rgba(255,255,255,0.09)', borderStyle: on ? 'dashed' : 'solid', bg: on ? 'rgba(94,92,230,0.16)' : '#160d2c',
      lanes: [0, 1, 2, 3].map(j => ({ c: j === i ? (on ? '#7d7aff' : '#409cff') : 'rgba(255,255,255,0.1)' })),
      listen: () => c.setState({ listening: i, msg: '轨道 {n} 正在等你按键…', vars: { n: i + 1 }, msgColor: '#7d7aff' }),
      onKey: e => {
        if (listening !== i) return;
        if (e.key === 'Escape') { e.preventDefault(); c.setState({ listening: -1, msg: '已取消', vars: null, msgColor: '#86868b' }); return; }
        const nk = mapKey(e.key); if (!nk) return;
        e.preventDefault();
        const next = keys.slice(), other = next.indexOf(nk);
        if (other >= 0 && other !== i) { next[other] = next[i]; next[i] = nk; save(next, '「{k}」原本是轨道 {o} 的，已和它互换', { k: nk, o: other + 1 }, '#ff9f0a'); return; }
        next[i] = nk; save(next, '轨道 {n} 改成 {k}，已保存', { n: i + 1, k: nk });
      } };
  });
  const presets = [[DEF, '默认'], [['D', 'F', 'J', 'K'], '双手食指 / 中指'], [['S', 'D', 'K', 'L'], '手大的人'], [['←', '↓', '↑', '→'], '方向键']].map(([k, note]) => {
    const on = k.join() === keys.join();
    return { keys: k.join(' '), note: t(note), pressed: on ? 'true' : 'false', border: on ? '#7d7aff' : 'rgba(255,255,255,0.1)', bg: on ? 'rgba(94,92,230,0.2)' : 'rgba(12,7,26,0.5)', pick: () => save(k.slice(), '已换成 {k}', { k: k.join(' ') }) };
  });
  return { slots, presets, msg, msgColor, reset: () => save(DEF.slice(), '已恢复默认 Z X < >') };
}

// ---------------------------------------------------------------- 我的歌: 正在准备音符 / 还没准备好
export function preparing(c) {
  const p = Math.max(0, Math.min(100, c.props.progress || 0)), n = 60, cut = Math.round(p / 100 * n), bars = [];
  for (let i = 0; i < n; i++) { const v = Math.abs(Math.sin(i * 0.62) * Math.cos(i * 0.21)) * 0.8 + ((i * 37) % 11) / 55; bars.push({ h: Math.round(6 + v * 44), c: i < cut ? (i % 4 === 0 ? '#409cff' : '#7d7aff') : 'rgba(161,161,166,0.22)' }); }
  const stage = p < 34 ? 0 : p < 78 ? 1 : 2;
  const steps = ['分析节拍', '找出安静 / 高潮段落', '生成三档谱面'].map((label, i) => { const done = i < stage, active = i === stage;
    return { label: t(label), done, active, waiting: !done && !active, color: active ? '#f5f5f7' : done ? '#a1a1a6' : '#86868b', bg: active ? 'rgba(94,92,230,0.16)' : 'rgba(28,18,52,0.6)', border: active ? 'rgba(125,122,255,0.5)' : 'rgba(255,255,255,0.07)' }; });
  return { bars, scanX: Math.round(14 + p / 100 * 552), scanLeft: (3 + p * 0.94).toFixed(1) + '%', steps, title: c.props.title || '' };
}
const REASON = { decode: '这个文件打不开，换一首 MP3 或 M4A 试试。', short: '这首歌太短了，至少要 5 秒。', long: '这首歌太长了，最多 15 分钟。', toobig: '文件太大了，最多 80 MB。', analysis: '暂时生成不了这首歌的音符，先玩别的歌，过一会儿再试。' };
export function prepareFailed(c) { return { title: (c.props.title || '').replace(/\.[^.]+$/, ''), reason: t(REASON[c.props.reason] || REASON.analysis) }; }
