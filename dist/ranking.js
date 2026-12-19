// Online rankings on our own site (/api/game/v1/*, same-origin with login cookie).
// Logged-in VIPERMIX members submit scores with a per-round ticket; guests can view every board
// without submitting or being prompted to log in.
const API = '/api/game/v1/';
const GUEST = { who: null, name: '', placeholder: false, settingsUrl: '', loggedIn: false };
let account = { ...GUEST };

async function call(path, options = {}) {
  const headers = { Accept: 'application/json' };
  if (options.body) headers['Content-Type'] = 'application/json';
  const res = await fetch(API + path, {
    credentials: 'same-origin',
    ...options,
    headers: { ...headers, ...(options.headers || {}) },
    signal: AbortSignal.timeout(8000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || String(res.status)), { status: res.status });
  return data;
}

export async function fetchMe() {
  try {
    const d = await call('me');
    account = {
      who: d.who || null,
      name: d.name || '',
      placeholder: !!d.placeholder,
      settingsUrl: typeof d.settings_url === 'string' && d.settings_url.startsWith('/') && !d.settings_url.startsWith('//') ? d.settings_url : '/member/settings',
      loggedIn: !!d.who,
    };
  } catch {
    account = { ...GUEST };
  }
  return account;
}

export const me = () => account;
export const myWhoNow = () => account.who;
export const isMe = row => !!row && !!account.who && row.who === account.who;

export const startRound = (song, difficulty) => call('rounds', {
  method: 'POST',
  body: JSON.stringify({ song, difficulty }),
});

export const submitPlay = play => call('plays', {
  method: 'POST',
  body: JSON.stringify(play),
});

// How the notes felt ('easy' / 'hard' / 'off'): members and guests, once per song and level.
export const sendNotes = (song, difficulty, answer) => call('feedback', {
  method: 'POST',
  body: JSON.stringify({ song, difficulty, answer }),
});

// "3 min ago", "yesterday"…
export function ago(when, lang) {
  const s = Math.max(1, Math.round((Date.now() - when) / 1000)), zh = lang === 'zh';
  if (s < 60) return zh ? '刚刚' : 'just now';
  const m = Math.round(s / 60); if (m < 60) return zh ? `${m} 分钟前` : `${m} min ago`;
  const h = Math.round(m / 60); if (h < 24) return zh ? `${h} 小时前` : `${h} h ago`;
  const d = Math.round(h / 24); return zh ? `${d} 天前` : d === 1 ? 'yesterday' : `${d} days ago`;
}

// Season 2 (default on /api/game/v1): reads work for both logged-in members and guests.
const q = o => Object.entries(o).filter(([, v]) => v !== '' && v != null).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
export const board = (song, difficulty, season = 2) => call(`leaderboard?${q({ song, difficulty, season, limit: 50 })}`);
export const songs = (period, season = 2) => call(`songs?${q({ period, season })}`).then(r => r.songs || {});
export const players = (period, difficulty, season = 2, songsFilter = 'all') => call(`players?${q({ period, difficulty, season, songs: songsFilter && songsFilter !== 'all' ? songsFilter : '', limit: 50 })}`);
export const profile = (who, season = 2) => call(`people/${encodeURIComponent(who)}?${q({ season })}`);
