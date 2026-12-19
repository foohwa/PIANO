// Small fixes to the design screens' markup, applied by scripts/import-design.mjs: a fixed sample text
// becomes the real value, a control the design left unwired gets its handler. Each [find, replace, count]
// must match exactly `count` times, so a redesign that moves things fails loudly instead of silently.
const SEARCH = (hint) => [`<input type="search" placeholder="{{ ${hint} }}" style="`, `<input type="search" placeholder="{{ ${hint} }}" value="{{ q }}" oninput="{{ onSearch }}" aria-label="搜索歌曲" style="`];
const SORT_BTN = '<button style="display: inline-flex; align-items: center; gap: 6px; height: 44px; padding: 0 14px; border-radius: 22px; background: rgba(28,18,52,0.85); border: 1px solid rgba(200,152,255,0.18); color: #faf8ff; font: inherit; font-size: 12px; font-weight: 600;';
const EMPTY = [
  ['>你还没有自己的歌</h3>', '>{{ emptyTitle }}</h3>'],
  ['>在 VIPERMIX 买过、领过或上传的歌，会自动出现在这里，拿来就能玩。</p>', '>{{ emptyText }}</p>'],
  ['>去 VIPERMIX 买歌', '>{{ emptyLink }}'],
  ['<button onClick="{{ pickPublic }}"', '<button onClick="{{ emptyAltClick }}"'],
  ['>先玩大众的歌</button>', '>{{ emptyAlt }}</button>'],
];
// "继续上次 · Mohicans · 普通 · S": the song you played last.
const CONTINUE = [
  ['data-song="Mohicans" data-bpm="130" data-diff="normal"', 'data-song="{{ last.id }}" data-bpm="{{ last.bpm }}" data-diff="{{ last.diff }}"'],
  ['>继续上次 · <b style="color: #faf8ff">Mohicans</b> · 普通</span>', '>{{ last.lead }} · <b style="color: #faf8ff">{{ last.title }}</b> · {{ last.diffLabel }}</span>'],
  [`<span style="flex: none; font-family: 'Unbounded', sans-serif; font-size: 11px; font-weight: 800; color: #ffc27a">S</span>`, `<span style="flex: none; font-family: 'Unbounded', sans-serif; font-size: 11px; font-weight: 800; color: {{ last.rankColor }}">{{ last.rank }}</span>`],
];
const SONG_TITLE = ['>我的歌 · 夜航 Night Drive<', '>我的歌 · {{ title }}<'];
// The rings and glow around the grade take the grade's colour (they were always gold).
const RING = [['stroke="#ffc27a"', 'stroke="{{ rankColor }}"', 3], ['stop-color="#ffc27a"', 'stop-color="{{ rankColor }}"', 2]];

// Song card markup for landscape/desktop (1-col on phone landscape, 2-col on desktop-wide) and portrait.
const LAND_CARD = `<a href="{{ song.href }}" onClick="{{ song.open }}" class="vm-song-card" style="display: flex; align-items: center; gap: 12px; min-height: 62px; padding: 8px 12px 8px 9px; border-radius: 14px; border: 1px solid {{ song.border }}; background: {{ song.bg }}; color: #faf8ff; text-decoration: none; box-sizing: border-box">
            <sc-if value="{{ song.hasCover }}" hint-placeholder-val="{{ false }}">
              <img src="{{ song.cover }}" alt="" loading="lazy" decoding="async" class="vm-cover" style="flex: none; width: 44px; height: 44px; border-radius: 10px; object-fit: cover; background: {{ song.tone }}; display: block">
            </sc-if>
            <sc-if value="{{ song.noCover }}" hint-placeholder-val="{{ true }}">
              <div style="flex: none; width: 44px; height: 44px; border-radius: 10px; background: {{ song.tone }}; display: flex; align-items: flex-end; justify-content: center; gap: 3px; padding-bottom: 8px; box-sizing: border-box">
                <sc-for list="{{ song.bars }}" as="bar" hint-placeholder-count="5">
                  <div style="width: 4px; height: {{ bar.h }}px; border-radius: 2px; background: {{ bar.c }}"></div>
                </sc-for>
              </div>
            </sc-if>
            <div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px">
              <span class="vm-song-title" style="font-size: 14px; font-weight: 700; line-height: 1.3; color: #faf8ff">{{ song.title }}</span>
              <div style="display: flex; align-items: center; gap: 6px; min-width: 0">
                <sc-for list="{{ song.tags }}" as="tg" hint-placeholder-count="1">
                  <span style="flex: none; font-size: 10px; font-weight: 600; padding: 1px 6px; border-radius: 6px; background: {{ tg.bg }}; color: {{ tg.color }}; white-space: nowrap">{{ tg.text }}</span>
                </sc-for>
                <span style="min-width: 0; font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 11px; color: #aaa0c1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{ song.meta }}</span>
              </div>
            </div>
            <sc-if value="{{ song.hasBest }}" hint-placeholder-val="{{ false }}">
              <span aria-label="最佳评级" style="flex: none; width: 26px; height: 26px; border-radius: 8px; display: flex; align-items: center; justify-content: center; font-family: 'Unbounded', sans-serif; font-size: 12px; font-weight: 800; color: {{ song.bestColor }}; background: rgba(250,248,255,0.06)">{{ song.best }}</span>
            </sc-if>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8f86a8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex: none"><path d="M9 6l6 6-6 6"></path></svg>
          </a>`;

const PORT_CARD = `<button onClick="{{ song.open }}" class="vm-song-card" style="display: flex; align-items: center; gap: 12px; width: 100%; min-height: 64px; padding: 9px 12px 9px 10px; border-radius: 16px; border: 1px solid {{ song.border }}; background: {{ song.bg }}; color: #faf8ff; font: inherit; text-align: left; cursor: pointer; box-sizing: border-box">
          <sc-if value="{{ song.hasCover }}" hint-placeholder-val="{{ false }}">
            <img src="{{ song.cover }}" alt="" loading="lazy" decoding="async" class="vm-cover" style="flex: none; width: 44px; height: 44px; border-radius: 10px; object-fit: cover; background: {{ song.tone }}; display: block">
          </sc-if>
          <sc-if value="{{ song.noCover }}" hint-placeholder-val="{{ true }}">
            <span style="flex: none; width: 44px; height: 44px; border-radius: 10px; background: {{ song.tone }}; display: flex; align-items: flex-end; justify-content: center; gap: 3px; padding-bottom: 8px; box-sizing: border-box">
              <sc-for list="{{ song.bars }}" as="bar" hint-placeholder-count="5">
                <span style="width: 4px; height: {{ bar.h }}px; border-radius: 2px; background: {{ bar.c }}"></span>
              </sc-for>
            </span>
          </sc-if>
          <span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px">
            <span class="vm-song-title" style="font-size: 15px; font-weight: 700; line-height: 1.3; color: #faf8ff">{{ song.title }}</span>
            <span style="display: flex; align-items: center; gap: 6px; min-width: 0">
              <sc-for list="{{ song.tags }}" as="tg" hint-placeholder-count="1">
                <span style="flex: none; font-size: 11px; font-weight: 600; padding: 1px 6px; border-radius: 6px; background: {{ tg.bg }}; color: {{ tg.color }}; white-space: nowrap">{{ tg.text }}</span>
              </sc-for>
              <span style="min-width: 0; font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 11px; color: #aaa0c1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{ song.meta }}</span>
            </span>
          </span>
          <sc-if value="{{ song.hasBest }}" hint-placeholder-val="{{ false }}">
            <span style="flex: none; width: 26px; height: 26px; border-radius: 8px; display: flex; align-items: center; justify-content: center; font-family: 'Unbounded', sans-serif; font-size: 12px; font-weight: 800; color: {{ song.bestColor }}; background: rgba(250,248,255,0.06)">{{ song.best }}</span>
          </sc-if>
        </button>`;

const SET_NAME_LINK = `<a href="{{ r.settingsUrl }}" target="_blank" rel="noopener" class="vm-setname">设置用户名</a>`;
const ME_SET_NAME_LINK = `<a href="{{ me.settingsUrl }}" target="_blank" rel="noopener" class="vm-setname">设置用户名</a>`;
const PL_SET_NAME_LINK = `<a href="{{ pl.settingsUrl }}" target="_blank" rel="noopener" class="vm-setname">设置用户名</a>`;

const PATCHES = {
  Leaderboard: [
    ['<div style="position: relative; width: 852px; height: 393px; overflow: hidden; background: #120a24; font-family: \'PingFang SC\',\'Noto Sans SC\',\'Microsoft YaHei\',system-ui,sans-serif; color: #faf8ff">',
      '<div class="vm-screen vm-lb" style="position: relative; width: 852px; height: 393px; overflow: hidden; background: #120a24; font-family: \'PingFang SC\',\'Noto Sans SC\',\'Microsoft YaHei\',system-ui,sans-serif; color: #faf8ff">'],
    ['<div style="position: absolute; left: 0; top: 0; width: 852px; height: 393px">\n    <dc-import name="Stage"',
      '<div class="vm-stage" style="position: absolute; left: 0; top: 0; width: 852px; height: 393px">\n    <dc-import name="Stage"'],
    ['<div style="position: absolute; left: 0; top: 0; width: 852px; height: 393px; background: rgba(12,7,26,0.88); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px)"></div>',
      '<div class="vm-bg-tint" style="position: absolute; left: 0; top: 0; width: 852px; height: 393px; background: rgba(12,7,26,0.88); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px)"></div>'],
    ['<div style="position: absolute; left: 44px; right: 44px; top: 12px; height: 44px; display: flex; align-items: center; justify-content: space-between">',
      '<div class="vm-topbar" style="position: absolute; left: 44px; right: 44px; top: 12px; height: 44px; display: flex; align-items: center; justify-content: space-between">'],
    ['<div style="position: absolute; left: 44px; top: 66px; width: 196px; display: flex; flex-direction: column; gap: 5px">',
      '<div class="vm-lb-side" style="position: absolute; left: 44px; top: 66px; bottom: 12px; width: 196px; overflow-y: auto; scrollbar-width: none; display: flex; flex-direction: column; gap: 5px">'],
    ['padding: 7px 12px; border-radius: 14px; border: 1px solid {{ b.border }};',
      'padding: 6px 11px; border-radius: 13px; border: 1px solid {{ b.border }};'],
    ['<div style="position: absolute; left: 264px; top: 70px; width: 544px; height: 40px; display: flex; align-items: center; justify-content: space-between; gap: 12px">',
      '<div class="vm-lb-bar" style="position: absolute; left: 264px; top: 70px; width: 544px; height: 40px; display: flex; align-items: center; justify-content: space-between; gap: 12px">'],
    ['<ol style="position: absolute; left: 264px; top: 118px; width: 544px; margin: 0; padding: 0; list-style: none; display: flex;',
      '<ol class="vm-lb-list" style="position: absolute; left: 264px; top: 118px; bottom: 64px; width: 544px; margin: 0; padding: 0 0 12px 0; list-style: none; overflow-y: auto; scrollbar-width: none; display: flex;'],
    // Song row: cover art or bars icon, and conditional Play button using r.id
    [`<span style="flex: none; width: 28px; height: 28px; border-radius: 7px; background: {{ r.tone }}; display: flex; align-items: flex-end; justify-content: center; gap: 2px; padding-bottom: 5px; box-sizing: border-box">
              <sc-for list="{{ r.bars }}" as="bar" hint-placeholder-count="4">
                <span style="width: 3px; height: {{ bar }}px; border-radius: 1px; background: {{ r.barColor }}"></span>
              </sc-for>
            </span>`,
      `<sc-if value="{{ r.hasCover }}" hint-placeholder-val="{{ false }}">
              <img src="{{ r.cover }}" alt="" loading="lazy" decoding="async" class="vm-row-cover" style="flex: none; width: 28px; height: 28px; border-radius: 7px; object-fit: cover; background: {{ r.tone }}; display: block">
            </sc-if>
            <sc-if value="{{ r.noCover }}" hint-placeholder-val="{{ true }}">
              <span class="vm-row-bars" style="flex: none; width: 28px; height: 28px; border-radius: 7px; background: {{ r.tone }}; display: flex; align-items: flex-end; justify-content: center; gap: 2px; padding-bottom: 5px; box-sizing: border-box">
                <sc-for list="{{ r.bars }}" as="bar" hint-placeholder-count="4">
                  <span style="width: 3px; height: {{ bar }}px; border-radius: 1px; background: {{ r.barColor }}"></span>
                </sc-for>
              </span>
            </sc-if>`],
    ['<a href="{{ r.href }}" target="{{ r.target }}" data-song="{{ r.name }}" data-bpm="{{ r.bpm }}" data-diff="normal" style="flex: none; display: inline-flex; align-items: center; gap: 4px; height: 28px; padding: 0 12px; border-radius: 14px; background: {{ r.btnBg }}; border: 1px solid {{ r.btnBorder }}; color: {{ r.btnColor }}; font-size: 12px; font-weight: 700; text-decoration: none; box-sizing: border-box">{{ r.btn }}</a>',
      '<sc-if value="{{ r.canPlay }}" hint-placeholder-val="{{ true }}"><a href="{{ r.href }}" target="{{ r.target }}" data-song="{{ r.id }}" data-bpm="{{ r.bpm }}" data-diff="normal" style="flex: none; display: inline-flex; align-items: center; gap: 4px; height: 28px; padding: 0 12px; border-radius: 14px; background: {{ r.btnBg }}; border: 1px solid {{ r.btnBorder }}; color: {{ r.btnColor }}; font-size: 12px; font-weight: 700; text-decoration: none; box-sizing: border-box">{{ r.btn }}</a></sc-if>'],
    // Player row: add 设置用户名 link before score so the score column stays vertically aligned
    [`              <span style="flex: none; font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 13px; font-weight: 700; color: #faf8ff">{{ r.metric }}</span>
            </button>
            <sc-if value="{{ r.hasChase }}"`,
      `            </button>
            <sc-if value="{{ r.showSetName }}" hint-placeholder-val="{{ false }}">${SET_NAME_LINK}</sc-if>
            <span style="flex: none; font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 13px; font-weight: 700; color: #faf8ff; margin-right: 4px">{{ r.metric }}</span>
            <sc-if value="{{ r.hasChase }}"`],
    // Sticky Me footer: hidden for guests, includes 设置用户名 link for own placeholder
    [`  <div style="position: absolute; left: 264px; top: 334px; width: 544px; height: 44px; display: flex; align-items: center; gap: 12px; padding: 0 12px; border-radius: 14px; background: rgba(156,90,247,0.2); border: 1px solid rgba(200,152,255,0.55); box-sizing: border-box">
    <span style="flex: none; min-width: 24px; font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 12px; font-weight: 700; color: #e3c8ff">{{ me.rank }}</span>
    <span style="flex: none; width: 28px; height: 28px; border-radius: 14px; background: linear-gradient(135deg, #8b46f0, #3b6fe8); display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 700; color: #ffffff">你</span>
    <span style="flex: 1; min-width: 0; display: flex; align-items: baseline; gap: 8px">
      <span style="font-size: 13px; font-weight: 700; color: #faf8ff; white-space: nowrap">{{ me.name }}</span>
      <span style="font-size: 11px; color: #c9bde6; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{ me.sub }}</span>
    </span>
    <span style="flex: none; font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 13px; font-weight: 700; color: #faf8ff">{{ me.metric }}</span>
    <span style="flex: none; font-size: 11px; font-weight: 700; color: #79b8ff">{{ me.trend }}</span>
  </div>`,
      `  <sc-if value="{{ showMe }}" hint-placeholder-val="{{ true }}">
  <div class="vm-me-bar" style="position: absolute; left: 264px; bottom: 12px; width: 544px; height: 44px; display: flex; align-items: center; gap: 10px; padding: 0 12px; border-radius: 14px; background: rgba(156,90,247,0.2); border: 1px solid rgba(200,152,255,0.55); box-sizing: border-box">
    <span style="flex: none; min-width: 24px; font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 12px; font-weight: 700; color: #e3c8ff">{{ me.rank }}</span>
    <span style="flex: none; width: 28px; height: 28px; border-radius: 14px; background: linear-gradient(135deg, #8b46f0, #3b6fe8); display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 700; color: #ffffff">你</span>
    <span style="flex: 1; min-width: 0; display: flex; align-items: baseline; gap: 8px">
      <span style="font-size: 13px; font-weight: 700; color: #faf8ff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{ me.name }}</span>
      <span style="font-size: 11px; color: #c9bde6; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{ me.sub }}</span>
    </span>
    <sc-if value="{{ me.showSetName }}" hint-placeholder-val="{{ false }}">${ME_SET_NAME_LINK}</sc-if>
    <span style="flex: none; font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 13px; font-weight: 700; color: #faf8ff">{{ me.metric }}</span>
    <span style="flex: none; font-size: 11px; font-weight: 700; color: #79b8ff">{{ me.trend }}</span>
  </div>
  </sc-if>`],
    // Player sheet backdrop + panel + cover art + conditional chase + own set-username link
    ['<button onClick="{{ close }}" aria-label="关闭玩家详情" style="position: absolute; left: 0; top: 0; width: 852px; height: 393px; padding: 0; border: 0; background: rgba(8,4,18,0.55); cursor: pointer"></button>',
      '<button onClick="{{ close }}" aria-label="关闭玩家详情" class="vm-backdrop" style="position: absolute; left: 0; top: 0; width: 852px; height: 393px; padding: 0; border: 0; background: rgba(8,4,18,0.55); cursor: pointer"></button>'],
    ['<div role="dialog" aria-label="{{ pl.name }} 的成绩" style="position: absolute; right: 0; top: 0; width: 448px; height: 393px; padding: 14px 44px 14px 20px;',
      '<div role="dialog" aria-label="{{ pl.name }} 的成绩" class="vm-lb-sheet" style="position: absolute; right: 0; top: 0; width: 448px; height: 393px; padding: 14px 24px 14px 20px;'],
    ['<span style="font-size: 11px; color: #ffd8a8">{{ pl.rankLine }}</span>',
      `<span style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap"><span style="font-size: 11px; color: #ffd8a8">{{ pl.rankLine }}</span><sc-if value="{{ pl.showSetName }}" hint-placeholder-val="{{ false }}">${PL_SET_NAME_LINK}</sc-if></span>`],
    [`<span style="flex: none; width: 34px; height: 34px; border-radius: 9px; background: {{ s.tone }}; display: flex; align-items: flex-end; justify-content: center; gap: 2px; padding-bottom: 6px; box-sizing: border-box">
              <sc-for list="{{ s.bars }}" as="bar" hint-placeholder-count="4">
                <span style="width: 3px; height: {{ bar }}px; border-radius: 1px; background: {{ s.barColor }}"></span>
              </sc-for>
            </span>`,
      `<sc-if value="{{ s.hasCover }}" hint-placeholder-val="{{ false }}">
              <img src="{{ s.cover }}" alt="" loading="lazy" decoding="async" style="flex: none; width: 34px; height: 34px; border-radius: 9px; object-fit: cover; background: {{ s.tone }}; display: block">
            </sc-if>
            <sc-if value="{{ s.noCover }}" hint-placeholder-val="{{ true }}">
              <span style="flex: none; width: 34px; height: 34px; border-radius: 9px; background: {{ s.tone }}; display: flex; align-items: flex-end; justify-content: center; gap: 2px; padding-bottom: 6px; box-sizing: border-box">
                <sc-for list="{{ s.bars }}" as="bar" hint-placeholder-count="4">
                  <span style="width: 3px; height: {{ bar }}px; border-radius: 1px; background: {{ s.barColor }}"></span>
                </sc-for>
              </span>
            </sc-if>`],
    [`<a href="{{ s.href }}" target="{{ s.target }}" data-song="{{ s.song }}" data-bpm="{{ s.bpm }}" data-diff="{{ s.diff }}" data-target-name="{{ pl.name }}" data-target-score="{{ s.theirScore }}" style="display: inline-flex; align-items: center; gap: 5px; height: 28px; padding: 0 11px; border-radius: 14px; background: {{ s.btnBg }}; border: 1px solid {{ s.btnBorder }}; color: #ffffff; font-size: 12px; font-weight: 700; text-decoration: none; box-sizing: border-box">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"></path></svg>{{ s.btn }}</a>`,
      `<sc-if value="{{ s.canChase }}" hint-placeholder-val="{{ true }}"><a href="{{ s.href }}" target="{{ s.target }}" data-song="{{ s.id }}" data-bpm="{{ s.bpm }}" data-diff="{{ s.diff }}" data-target-name="{{ pl.name }}" data-target-score="{{ s.theirScore }}" style="display: inline-flex; align-items: center; gap: 5px; height: 28px; padding: 0 11px; border-radius: 14px; background: {{ s.btnBg }}; border: 1px solid {{ s.btnBorder }}; color: #ffffff; font-size: 12px; font-weight: 700; text-decoration: none; box-sizing: border-box">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"></path></svg>{{ s.btn }}</a></sc-if>`],
  ],

  PortraitLeaderboard: [
    ['<ol style="position: absolute; left: 20px; right: 20px; top: 314px; height: 432px; margin: 0;',
      '<ol style="position: absolute; left: 20px; right: 20px; top: 314px; bottom: 86px; margin: 0;'],
    [`<span style="flex: none; width: 34px; height: 34px; border-radius: 9px; background: {{ r.tone }}; display: flex; align-items: flex-end; justify-content: center; gap: 2px; padding-bottom: 6px; box-sizing: border-box">
                <sc-for list="{{ r.bars }}" as="bar" hint-placeholder-count="4"><span style="width: 3px; height: {{ bar }}px; border-radius: 1px; background: {{ r.barColor }}"></span></sc-for>
              </span>`,
      `<sc-if value="{{ r.hasCover }}" hint-placeholder-val="{{ false }}">
                <img src="{{ r.cover }}" alt="" loading="lazy" decoding="async" style="flex: none; width: 34px; height: 34px; border-radius: 9px; object-fit: cover; background: {{ r.tone }}; display: block">
              </sc-if>
              <sc-if value="{{ r.noCover }}" hint-placeholder-val="{{ true }}">
                <span style="flex: none; width: 34px; height: 34px; border-radius: 9px; background: {{ r.tone }}; display: flex; align-items: flex-end; justify-content: center; gap: 2px; padding-bottom: 6px; box-sizing: border-box">
                  <sc-for list="{{ r.bars }}" as="bar" hint-placeholder-count="4"><span style="width: 3px; height: {{ bar }}px; border-radius: 1px; background: {{ r.barColor }}"></span></sc-for>
                </span>
              </sc-if>`],
    ['<a href="{{ r.href }}" target="{{ r.target }}" data-song="{{ r.name }}" data-bpm="{{ r.bpm }}" data-diff="normal" style="flex: none; display: inline-flex; align-items: center; height: 36px; padding: 0 14px; border-radius: 18px; background: {{ r.btnBg }}; border: 1px solid {{ r.btnBorder }}; color: {{ r.btnColor }}; font-size: 13px; font-weight: 700; text-decoration: none; box-sizing: border-box">{{ r.btn }}</a>',
      '<sc-if value="{{ r.canPlay }}" hint-placeholder-val="{{ true }}"><a href="{{ r.href }}" target="{{ r.target }}" data-song="{{ r.id }}" data-bpm="{{ r.bpm }}" data-diff="normal" style="flex: none; display: inline-flex; align-items: center; height: 36px; padding: 0 14px; border-radius: 18px; background: {{ r.btnBg }}; border: 1px solid {{ r.btnBorder }}; color: {{ r.btnColor }}; font-size: 13px; font-weight: 700; text-decoration: none; box-sizing: border-box">{{ r.btn }}</a></sc-if>'],
    ['</button>\n            <sc-if value="{{ r.hasChase }}"',
      `</button>\n            <sc-if value="{{ r.showSetName }}" hint-placeholder-val="{{ false }}">${SET_NAME_LINK}</sc-if>\n            <sc-if value="{{ r.hasChase }}"`],
    [`  <div style="position: absolute; left: 20px; right: 20px; top: 756px; height: 54px; display: flex; align-items: center; gap: 10px; padding: 0 14px; border-radius: 16px; background: rgba(156,90,247,0.22); border: 1px solid rgba(200,152,255,0.55); box-sizing: border-box">
    <span style="flex: none; min-width: 22px; font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 12px; font-weight: 700; color: #e3c8ff">{{ me.rank }}</span>
    <span style="flex: none; width: 32px; height: 32px; border-radius: 16px; background: linear-gradient(135deg, #8b46f0, #3b6fe8); display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 700; color: #ffffff">你</span>
    <span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px">
      <span style="font-size: 13px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{ me.name }}</span>
      <span style="font-size: 11px; color: #c9bde6; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{ me.sub }}</span>
    </span>
    <span style="flex: none; display: flex; flex-direction: column; align-items: flex-end; gap: 2px">
      <span style="font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 13px; font-weight: 700">{{ me.metric }}</span>
      <span style="font-size: 10px; font-weight: 700; color: #79b8ff">{{ me.trend }}</span>
    </span>
  </div>`,
      `  <sc-if value="{{ showMe }}" hint-placeholder-val="{{ true }}">
  <div style="position: absolute; left: 20px; right: 20px; bottom: 24px; height: 54px; display: flex; align-items: center; gap: 10px; padding: 0 14px; border-radius: 16px; background: rgba(156,90,247,0.22); border: 1px solid rgba(200,152,255,0.55); box-sizing: border-box">
    <span style="flex: none; min-width: 22px; font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 12px; font-weight: 700; color: #e3c8ff">{{ me.rank }}</span>
    <span style="flex: none; width: 32px; height: 32px; border-radius: 16px; background: linear-gradient(135deg, #8b46f0, #3b6fe8); display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 700; color: #ffffff">你</span>
    <span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px">
      <span style="font-size: 13px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{ me.name }}</span>
      <span style="display: flex; align-items: center; gap: 6px; min-width: 0"><span style="font-size: 11px; color: #c9bde6; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{ me.sub }}</span><sc-if value="{{ me.showSetName }}" hint-placeholder-val="{{ false }}"><a href="{{ me.settingsUrl }}" target="_blank" rel="noopener" class="vm-setname vm-setname-sm">设置用户名</a></sc-if></span>
    </span>
    <span style="flex: none; display: flex; flex-direction: column; align-items: flex-end; gap: 2px">
      <span style="font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 13px; font-weight: 700">{{ me.metric }}</span>
      <span style="font-size: 10px; font-weight: 700; color: #79b8ff">{{ me.trend }}</span>
    </span>
  </div>
  </sc-if>`],
    ['<span style="font-size: 12px; color: #ffd8a8">{{ pl.rankLine }}</span>',
      `<span style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap"><span style="font-size: 12px; color: #ffd8a8">{{ pl.rankLine }}</span><sc-if value="{{ pl.showSetName }}" hint-placeholder-val="{{ false }}">${PL_SET_NAME_LINK}</sc-if></span>`],
    [`<span style="flex: none; width: 36px; height: 36px; border-radius: 9px; background: {{ s.tone }}; display: flex; align-items: flex-end; justify-content: center; gap: 2px; padding-bottom: 6px; box-sizing: border-box">
              <sc-for list="{{ s.bars }}" as="bar" hint-placeholder-count="4"><span style="width: 3px; height: {{ bar }}px; border-radius: 1px; background: {{ s.barColor }}"></span></sc-for>
            </span>`,
      `<sc-if value="{{ s.hasCover }}" hint-placeholder-val="{{ false }}">
              <img src="{{ s.cover }}" alt="" loading="lazy" decoding="async" style="flex: none; width: 36px; height: 36px; border-radius: 9px; object-fit: cover; background: {{ s.tone }}; display: block">
            </sc-if>
            <sc-if value="{{ s.noCover }}" hint-placeholder-val="{{ true }}">
              <span style="flex: none; width: 36px; height: 36px; border-radius: 9px; background: {{ s.tone }}; display: flex; align-items: flex-end; justify-content: center; gap: 2px; padding-bottom: 6px; box-sizing: border-box">
                <sc-for list="{{ s.bars }}" as="bar" hint-placeholder-count="4"><span style="width: 3px; height: {{ bar }}px; border-radius: 1px; background: {{ s.barColor }}"></span></sc-for>
              </span>
            </sc-if>`],
    ['<a href="{{ s.href }}" target="{{ s.target }}" data-song="{{ s.song }}" data-bpm="{{ s.bpm }}" data-diff="{{ s.diff }}" data-target-name="{{ pl.name }}" data-target-score="{{ s.theirScore }}" style="flex: none; display: inline-flex; align-items: center; height: 38px; padding: 0 14px; border-radius: 19px; background: {{ s.btnBg }}; border: 1px solid {{ s.btnBorder }}; color: #ffffff; font-size: 13px; font-weight: 700; text-decoration: none; box-sizing: border-box">{{ s.btn }}</a>',
      '<sc-if value="{{ s.canChase }}" hint-placeholder-val="{{ true }}"><a href="{{ s.href }}" target="{{ s.target }}" data-song="{{ s.id }}" data-bpm="{{ s.bpm }}" data-diff="{{ s.diff }}" data-target-name="{{ pl.name }}" data-target-score="{{ s.theirScore }}" style="flex: none; display: inline-flex; align-items: center; height: 38px; padding: 0 14px; border-radius: 19px; background: {{ s.btnBg }}; border: 1px solid {{ s.btnBorder }}; color: #ffffff; font-size: 13px; font-weight: 700; text-decoration: none; box-sizing: border-box">{{ s.btn }}</a></sc-if>'],
  ],

  // "完成" goes back to where you came from (Settings, or the pause menu in a game).
  SyncTest: [['href="Pause.dc.html"', 'href="Pause.dc.html" data-back="1"']],
  PortraitSyncTest: [['href="Pause.dc.html"', 'href="Pause.dc.html" data-back="1"', 2]],
  DesktopKeys: [['href="Desktop.dc.html"', 'href="Desktop.dc.html" data-back="1"']],

  SongSelect: [
    ['<div style="position: relative; width: 852px; height: 393px; overflow: hidden; background: #120a24; font-family: \'PingFang SC\',\'Noto Sans SC\',\'Microsoft YaHei\',system-ui,sans-serif; color: #faf8ff">',
      '<div class="vm-screen vm-ss" style="position: relative; width: 852px; height: 393px; overflow: hidden; background: #120a24; font-family: \'PingFang SC\',\'Noto Sans SC\',\'Microsoft YaHei\',system-ui,sans-serif; color: #faf8ff">'],
    ['<div style="position: absolute; left: 0; top: 0; width: 852px; height: 393px">\n    <dc-import name="Stage"',
      '<div class="vm-stage" style="position: absolute; left: 0; top: 0; width: 852px; height: 393px">\n    <dc-import name="Stage"'],
    ['<div style="position: absolute; left: 0; top: 0; width: 852px; height: 393px; background: rgba(12,7,26,0.86); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px)"></div>',
      '<div class="vm-bg-tint" style="position: absolute; left: 0; top: 0; width: 852px; height: 393px; background: rgba(12,7,26,0.86); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px)"></div>'],
    ['<div style="position: absolute; left: 44px; right: 44px; top: 12px; height: 44px; display: flex; align-items: center; justify-content: space-between">',
      '<div class="vm-topbar" style="position: absolute; left: 44px; right: 44px; top: 12px; height: 44px; display: flex; align-items: center; justify-content: space-between">'],
    ['<div style="position: absolute; left: 44px; top: 72px; width: 196px; display: flex; flex-direction: column; gap: 6px">',
      '<div class="vm-ss-side" style="position: absolute; left: 44px; top: 72px; width: 196px; display: flex; flex-direction: column; gap: 6px">'],
    ['<a href="Leaderboard.dc.html" style="position: absolute; left: 44px; top: 326px; width: 196px; height: 44px;',
      '<a href="Leaderboard.dc.html" class="vm-lb-card" style="position: absolute; left: 44px; top: 326px; width: 196px; height: 44px;'],
    ['<span style="flex: 1">排行榜</span>', '<span style="flex: 1; white-space: nowrap">排行榜</span>'],
    ['<div style="position: absolute; left: 264px; top: 72px; width: 544px; height: 44px; display: flex; align-items: center; justify-content: space-between; gap: 12px">',
      '<div class="vm-ss-bar" style="position: absolute; left: 264px; top: 72px; width: 544px; height: 44px; display: flex; align-items: center; justify-content: space-between; gap: 12px">'],
    ['<div style="position: absolute; left: 264px; top: 126px; width: 544px; height: 244px;',
      '<div class="vm-ss-empty" style="position: absolute; left: 264px; top: 126px; width: 544px; height: 244px;'],
    SEARCH('searchHint'),
    [SORT_BTN, SORT_BTN.replace('<button ', '<button onClick="{{ toggleSort }}" ')],
    ...EMPTY,
    ['<span style="font-size: 11px; color: #8f86a8">买完回来刷新一下，歌就在「我的歌」里。</span>', '<span style="font-size: 11px; color: #8f86a8">{{ emptyNote }}</span>'],
    // Replace song list container with unified-sections + single-tab layout, 1-col in landscape, 2-col in desktop-wide
    [`    <div style="position: absolute; left: 264px; top: 126px; width: 544px; height: 267px; overflow-y: auto; scrollbar-width: none">
      <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; padding-bottom: 28px">
        <sc-for list="{{ songs }}" as="song" hint-placeholder-count="8">
          <a href="{{ song.href }}" onClick="{{ song.open }}" style="display: flex; align-items: center; gap: 12px; height: 62px; padding: 0 12px 0 9px; border-radius: 14px; border: 1px solid {{ song.border }}; background: {{ song.bg }}; color: #faf8ff; text-decoration: none; box-sizing: border-box">
            <div style="flex: none; width: 44px; height: 44px; border-radius: 10px; background: {{ song.tone }}; display: flex; align-items: flex-end; justify-content: center; gap: 3px; padding-bottom: 8px; box-sizing: border-box">
              <sc-for list="{{ song.bars }}" as="bar" hint-placeholder-count="5">
                <div style="width: 4px; height: {{ bar.h }}px; border-radius: 2px; background: {{ bar.c }}"></div>
              </sc-for>
            </div>
            <div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px">
              <div style="display: flex; align-items: center; gap: 6px; min-width: 0">
                <span style="font-size: 14px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{ song.title }}</span>
                <sc-for list="{{ song.tags }}" as="tg" hint-placeholder-count="1">
                  <span style="flex: none; font-size: 10px; font-weight: 600; padding: 1px 6px; border-radius: 6px; background: {{ tg.bg }}; color: {{ tg.color }}">{{ tg.text }}</span>
                </sc-for>
              </div>
              <span style="font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 11px; color: #aaa0c1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{ song.meta }}</span>
            </div>
            <sc-if value="{{ song.hasBest }}" hint-placeholder-val="{{ false }}">
              <span aria-label="最佳评级" style="flex: none; width: 26px; height: 26px; border-radius: 8px; display: flex; align-items: center; justify-content: center; font-family: 'Unbounded', sans-serif; font-size: 12px; font-weight: 800; color: {{ song.bestColor }}; background: rgba(250,248,255,0.06)">{{ song.best }}</span>
            </sc-if>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8f86a8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex: none"><path d="M9 6l6 6-6 6"></path></svg>
          </a>
        </sc-for>
      </div>
    </div>
    <div style="position: absolute; left: 264px; top: 353px; width: 544px; height: 40px; background: linear-gradient(180deg, rgba(14,8,29,0) 0%, rgba(14,8,29,0.95) 100%); pointer-events: none"></div>`,
      `    <div class="vm-song-scroll vm-ss-list" style="position: absolute; left: 264px; top: 126px; width: 544px; bottom: 0; overflow-y: auto; scrollbar-width: none">
      <sc-if value="{{ showSections }}" hint-placeholder-val="{{ false }}">
        <div style="display: flex; flex-direction: column; gap: 16px; padding-bottom: 32px">
          <sc-for list="{{ sections }}" as="sec" hint-placeholder-count="2">
            <section data-section="{{ sec.id }}" style="display: flex; flex-direction: column; gap: 8px">
              <div class="vm-sec-head" style="display: flex; align-items: baseline; gap: 8px; padding: 2px 2px 0">
                <h3 style="margin: 0; font-size: 13px; font-weight: 700; color: #c9bde6">{{ sec.title }}</h3>
                <span style="font-size: 11px; color: #8f86a8">{{ sec.count }}</span>
              </div>
              <div class="vm-song-grid">
                <sc-for list="{{ sec.songs }}" as="song" hint-placeholder-count="6">
                  ${LAND_CARD}
                </sc-for>
              </div>
            </section>
          </sc-for>
        </div>
      </sc-if>
      <sc-if value="{{ showSingle }}" hint-placeholder-val="{{ true }}">
        <div class="vm-song-grid" style="padding-bottom: 28px">
          <sc-for list="{{ songs }}" as="song" hint-placeholder-count="8">
            ${LAND_CARD}
          </sc-for>
        </div>
      </sc-if>
      <sc-if value="{{ showNoMatch }}" hint-placeholder-val="{{ false }}">
        <div style="padding: 36px 16px; text-align: center; font-size: 13px; color: #8f86a8">没有找到匹配的歌曲</div>
      </sc-if>
    </div>
    <div class="vm-list-fade" style="position: absolute; left: 264px; bottom: 0; width: 544px; height: 32px; background: linear-gradient(180deg, rgba(14,8,29,0) 0%, rgba(14,8,29,0.92) 100%); pointer-events: none"></div>`],
    // Difficulty sheet: responsive backdrop/panel + cover art + 2-line title + song id
    ['<button onClick="{{ closeSheet }}" aria-label="关闭选难度" style="position: absolute; left: 0; top: 0; width: 852px; height: 393px; padding: 0; border: 0; background: rgba(8,4,18,0.55); cursor: pointer"></button>',
      '<button onClick="{{ closeSheet }}" aria-label="关闭选难度" class="vm-backdrop" style="position: absolute; left: 0; top: 0; width: 852px; height: 393px; padding: 0; border: 0; background: rgba(8,4,18,0.55); cursor: pointer"></button>'],
    ['<div role="dialog" aria-label="选择挑战难度" style="position: absolute; right: 0; top: 0; width: 396px; height: 393px; padding: 12px 44px 14px 20px;',
      '<div role="dialog" aria-label="选择挑战难度" class="vm-sheet" style="position: absolute; right: 0; top: 0; width: 430px; height: 393px; padding: 12px 24px 14px 20px;'],
    [`      <div style="display: flex; align-items: center; gap: 12px; height: 46px">
        <span style="flex: none; width: 46px; height: 46px; border-radius: 11px; background: {{ sel.tone }}; display: flex; align-items: flex-end; justify-content: center; gap: 3px; padding-bottom: 9px; box-sizing: border-box">
          <sc-for list="{{ sel.bars }}" as="bar" hint-placeholder-count="5">
            <span style="width: 4px; height: {{ bar.h }}px; border-radius: 2px; background: {{ bar.c }}"></span>
          </sc-for>
        </span>
        <span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px">
          <span style="font-size: 16px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{ sel.title }}</span>
          <span style="font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 11px; color: #aaa0c1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{ sel.meta }}</span>
        </span>`,
      `      <div style="display: flex; align-items: center; gap: 12px; min-height: 46px">
        <sc-if value="{{ sel.hasCover }}" hint-placeholder-val="{{ false }}">
          <img src="{{ sel.cover }}" alt="" decoding="async" class="vm-sheet-cover" style="flex: none; width: 46px; height: 46px; border-radius: 11px; object-fit: cover; background: {{ sel.tone }}; display: block">
        </sc-if>
        <sc-if value="{{ sel.noCover }}" hint-placeholder-val="{{ true }}">
          <span class="vm-sheet-cover" style="flex: none; width: 46px; height: 46px; border-radius: 11px; background: {{ sel.tone }}; display: flex; align-items: flex-end; justify-content: center; gap: 3px; padding-bottom: 9px; box-sizing: border-box">
            <sc-for list="{{ sel.bars }}" as="bar" hint-placeholder-count="5">
              <span style="width: 4px; height: {{ bar.h }}px; border-radius: 2px; background: {{ bar.c }}"></span>
            </sc-for>
          </span>
        </sc-if>
        <span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px">
          <span class="vm-sheet-title" style="font-size: 15px; font-weight: 800; line-height: 1.25">{{ sel.title }}</span>
          <span style="font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 11px; color: #aaa0c1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{ sel.meta }}</span>
        </span>`],
    ['data-song="{{ sel.title }}"', 'data-song="{{ sel.id }}"', 2],
  ],

  PortraitSongSelect: [
    SEARCH('hint'),
    [SORT_BTN, SORT_BTN.replace('<button ', '<button onClick="{{ toggleSort }}" ')],
    ...EMPTY,
    [`  <div style="position: absolute; left: 20px; right: 20px; top: 306px; height: 448px; overflow-y: auto; scrollbar-width: none">
    <div style="display: flex; flex-direction: column; gap: 8px; padding-bottom: 24px">
      <sc-for list="{{ songs }}" as="song" hint-placeholder-count="6">
        <button onClick="{{ song.open }}" style="display: flex; align-items: center; gap: 12px; width: 100%; height: 64px; padding: 0 12px 0 10px; border-radius: 16px; border: 1px solid {{ song.border }}; background: {{ song.bg }}; color: #faf8ff; font: inherit; text-align: left; cursor: pointer; box-sizing: border-box">
          <span style="flex: none; width: 44px; height: 44px; border-radius: 10px; background: {{ song.tone }}; display: flex; align-items: flex-end; justify-content: center; gap: 3px; padding-bottom: 8px; box-sizing: border-box">
            <sc-for list="{{ song.bars }}" as="bar" hint-placeholder-count="5">
              <span style="width: 4px; height: {{ bar.h }}px; border-radius: 2px; background: {{ bar.c }}"></span>
            </sc-for>
          </span>
          <span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px">
            <span style="display: flex; align-items: center; gap: 6px; min-width: 0">
              <span style="font-size: 15px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{ song.title }}</span>
              <sc-for list="{{ song.tags }}" as="tg" hint-placeholder-count="1">
                <span style="flex: none; font-size: 10px; font-weight: 600; padding: 1px 6px; border-radius: 6px; background: {{ tg.bg }}; color: {{ tg.color }}">{{ tg.text }}</span>
              </sc-for>
            </span>
            <span style="font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 11px; color: #aaa0c1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{ song.meta }}</span>
          </span>
          <sc-if value="{{ song.hasBest }}" hint-placeholder-val="{{ false }}">
            <span style="flex: none; width: 26px; height: 26px; border-radius: 8px; display: flex; align-items: center; justify-content: center; font-family: 'Unbounded', sans-serif; font-size: 12px; font-weight: 800; color: {{ song.bestColor }}; background: rgba(250,248,255,0.06)">{{ song.best }}</span>
          </sc-if>
        </button>
      </sc-for>
    </div>
  </div>
  <div style="position: absolute; left: 0; right: 0; top: 714px; height: 40px; background: linear-gradient(180deg, rgba(16,10,33,0) 0%, #100a21 100%); pointer-events: none"></div>`,
      `  <div class="vm-song-scroll" style="position: absolute; left: 20px; right: 20px; top: 306px; bottom: 86px; overflow-y: auto; scrollbar-width: none">
    <sc-if value="{{ showSections }}" hint-placeholder-val="{{ false }}">
      <div style="display: flex; flex-direction: column; gap: 16px; padding-bottom: 28px">
        <sc-for list="{{ sections }}" as="sec" hint-placeholder-count="2">
          <section data-section="{{ sec.id }}" style="display: flex; flex-direction: column; gap: 8px">
            <div style="display: flex; align-items: baseline; gap: 8px; padding: 2px 2px 0">
              <h3 style="margin: 0; font-size: 13px; font-weight: 700; color: #c9bde6">{{ sec.title }}</h3>
              <span style="font-size: 11px; color: #8f86a8">{{ sec.count }}</span>
            </div>
            <div style="display: flex; flex-direction: column; gap: 8px">
              <sc-for list="{{ sec.songs }}" as="song" hint-placeholder-count="6">
                ${PORT_CARD}
              </sc-for>
            </div>
          </section>
        </sc-for>
      </div>
    </sc-if>
    <sc-if value="{{ showSingle }}" hint-placeholder-val="{{ true }}">
      <div style="display: flex; flex-direction: column; gap: 8px; padding-bottom: 24px">
        <sc-for list="{{ songs }}" as="song" hint-placeholder-count="6">
          ${PORT_CARD}
        </sc-for>
      </div>
    </sc-if>
    <sc-if value="{{ showNoMatch }}" hint-placeholder-val="{{ false }}">
      <div style="padding: 36px 16px; text-align: center; font-size: 13px; color: #8f86a8">没有找到匹配的歌曲</div>
    </sc-if>
  </div>
  <div style="position: absolute; left: 0; right: 0; bottom: 86px; height: 22px; background: linear-gradient(180deg, rgba(16,10,33,0) 0%, #100a21 100%); pointer-events: none"></div>`],
    ['<a href="Leaderboard.dc.html" style="position: absolute; left: 20px; right: 20px; top: 762px; height: 48px;',
      '<a href="Leaderboard.dc.html" style="position: absolute; left: 20px; right: 20px; bottom: 24px; height: 48px;'],
    // Portrait sheet: cover art + 2-line title + boardLine link
    [`      <div style="display: flex; align-items: center; gap: 12px">
        <span style="flex: none; width: 52px; height: 52px; border-radius: 12px; background: {{ sel.tone }}; display: flex; align-items: flex-end; justify-content: center; gap: 3px; padding-bottom: 10px; box-sizing: border-box">
          <sc-for list="{{ sel.bars }}" as="bar" hint-placeholder-count="5">
            <span style="width: 5px; height: {{ bar.h }}px; border-radius: 2px; background: {{ bar.c }}"></span>
          </sc-for>
        </span>
        <span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px">
          <span style="font-size: 11px; color: #8f86a8">已选歌曲</span>
          <span style="font-size: 17px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{ sel.title }}</span>
          <span style="font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 11px; color: #aaa0c1">{{ sel.meta }}</span>
        </span>`,
      `      <div style="display: flex; align-items: center; gap: 12px">
        <sc-if value="{{ sel.hasCover }}" hint-placeholder-val="{{ false }}">
          <img src="{{ sel.cover }}" alt="" decoding="async" style="flex: none; width: 52px; height: 52px; border-radius: 12px; object-fit: cover; background: {{ sel.tone }}; display: block">
        </sc-if>
        <sc-if value="{{ sel.noCover }}" hint-placeholder-val="{{ true }}">
          <span style="flex: none; width: 52px; height: 52px; border-radius: 12px; background: {{ sel.tone }}; display: flex; align-items: flex-end; justify-content: center; gap: 3px; padding-bottom: 10px; box-sizing: border-box">
            <sc-for list="{{ sel.bars }}" as="bar" hint-placeholder-count="5">
              <span style="width: 5px; height: {{ bar.h }}px; border-radius: 2px; background: {{ bar.c }}"></span>
            </sc-for>
          </span>
        </sc-if>
        <span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px">
          <span style="font-size: 11px; color: #8f86a8">已选歌曲</span>
          <span class="vm-sheet-title" style="font-size: 16px; font-weight: 800; line-height: 1.25">{{ sel.title }}</span>
          <span style="font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 11px; color: #aaa0c1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{ sel.meta }}</span>
        </span>`],
    ['<h2 style="margin: 4px 0 0 0; font-size: 16px; font-weight: 800; color: #faf8ff">选择挑战难度</h2>',
      `<a href="Leaderboard.dc.html" data-song="{{ sel.id }}" data-bpm="{{ sel.bpm }}" data-diff="{{ diff }}" style="flex: none; display: flex; align-items: center; gap: 8px; height: 34px; padding: 0 12px; border-radius: 10px; background: rgba(255,194,122,0.08); border: 1px solid rgba(255,194,122,0.28); color: #ffd8a8; font-size: 12px; text-decoration: none; box-sizing: border-box"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ffc27a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 4h8v5a4 4 0 0 1-8 0z"></path><path d="M8 6H5.5a2.5 2.5 0 0 0 2.6 3.4M16 6h2.5a2.5 2.5 0 0 1-2.6 3.4"></path><path d="M12 13v3M9 20h6"></path></svg><span style="flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{ boardLine }}</span><span style="flex: none; font-weight: 700; color: #ffc27a">榜单 →</span></a>
      <h2 style="margin: 0; font-size: 16px; font-weight: 800; color: #faf8ff">选择挑战难度</h2>`],
    ['data-song="{{ sel.title }}"', 'data-song="{{ sel.id }}"'],
  ],

  Main: CONTINUE,
  PortraitMain: CONTINUE,

  Preparing: [
    ['<div style="position: relative; width: 852px; height: 393px; overflow: hidden; background: #120a24; font-family: \'PingFang SC\',\'Noto Sans SC\',\'Microsoft YaHei\',system-ui,sans-serif; color: #faf8ff">',
      '<div class="vm-screen vm-prep" style="position: relative; width: 852px; height: 393px; overflow: hidden; background: #120a24; font-family: \'PingFang SC\',\'Noto Sans SC\',\'Microsoft YaHei\',system-ui,sans-serif; color: #faf8ff">'],
    ['<div style="position: absolute; left: 0; top: 0; width: 852px; height: 393px">\n    <dc-import name="Stage"',
      '<div class="vm-stage" style="position: absolute; left: 0; top: 0; width: 852px; height: 393px">\n    <dc-import name="Stage"'],
    ['<div style="position: absolute; left: 0; top: 0; width: 852px; height: 393px; background: rgba(12,7,26,0.88); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px)"></div>',
      '<div class="vm-bg-tint" style="position: absolute; left: 0; top: 0; width: 852px; height: 393px; background: rgba(12,7,26,0.88); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px)"></div>'],
    ['<div style="position: absolute; left: 44px; right: 44px; top: 12px; height: 44px; display: flex; align-items: center; justify-content: space-between">',
      '<div class="vm-topbar" style="position: absolute; left: 44px; right: 44px; top: 12px; height: 44px; display: flex; align-items: center; justify-content: space-between">'],
    ['<div style="position: absolute; left: 136px; top: 64px; width: 580px; display: flex; flex-direction: column; align-items: center; gap: 8px; text-align: center">',
      '<div class="vm-prep-body" style="position: absolute; left: 136px; top: 64px; width: 580px; display: flex; flex-direction: column; align-items: center; gap: 8px; text-align: center">'],
    ['<div style="position: relative; width: 580px; height: 64px; margin-top: 8px;',
      '<div class="vm-prep-wave" style="position: relative; width: 100%; height: 64px; margin-top: 8px;'],
    ['left: {{ scanX }}px;', 'left: {{ scanLeft }};'],
    SONG_TITLE,
    ['>通常 10–30 秒 · 准备好会自动进入 02 难度 · 之后再玩秒开</p>', '>通常几秒钟 · 准备好会自动进入 02 难度 · 之后再玩秒开</p>'],
  ],
  PortraitPreparing: [
    SONG_TITLE,
    ['left: {{ scanX }}px;', 'left: {{ scanLeft }};'],
    ['>第一次玩这首歌，要先根据音乐生成音符，通常 10–30 秒。准备好会自动进入选难度，之后再玩秒开。</p>', '>第一次玩这首歌，要先根据音乐生成音符，通常几秒钟。准备好会自动进入选难度，之后再玩秒开。</p>'],
  ],

  PrepareFailed: [SONG_TITLE, ['>暂时生成不了这首歌的音符，先玩别的歌，过一会儿再试。<', '>{{ reason }}<']],
  PortraitPrepareFailed: [SONG_TITLE, ['>暂时生成不了这首歌的音符，先玩别的歌，过一会儿再试。<', '>{{ reason }}<']],

  // The sideways results get the share button the upright ones have, plus exact songId and placeholder username link.
  PortraitResults: [
    ...RING,
    ['data-song="{{ song }}"', 'data-song="{{ songId }}"'],
    ['<span style="font-size: 12px; color: #aaa0c1">曲目完成 · {{ song }} · {{ diffLabel }}</span>',
      '<span style="max-width: 100%; font-size: 12px; color: #aaa0c1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">曲目完成 · {{ song }} · {{ diffLabel }}</span>'],
    ['>这首歌你第 <b style="font-family: \'JetBrains Mono\', ui-monospace, monospace; color: #ffc27a">{{ songRank }}</b> 名 · 看看谁比你高</span>',
      '>{{ rankLead }}<b style="font-family: \'JetBrains Mono\', ui-monospace, monospace; color: #ffc27a">{{ songRank }}</b>{{ rankTail }}</span>'],
    ['<a href="PortraitSongSelect.dc.html" style="position: absolute; left: 20px; right: 20px; top: 764px; height: 44px;',
      `<sc-if value="{{ showSetName }}" hint-placeholder-val="{{ false }}"><div style="position: absolute; left: 20px; right: 20px; top: 758px; display: flex; align-items: center; justify-content: center; gap: 8px; font-size: 12px; color: #aaa0c1"><span>{{ playerName }}</span><a href="{{ settingsUrl }}" target="_blank" rel="noopener" class="vm-setname">设置用户名</a></div></sc-if>
  <a href="PortraitSongSelect.dc.html" style="position: absolute; left: 20px; right: 20px; bottom: 18px; height: 44px;`],
  ],
  // the help: a little room between "电脑：" and the keys (English "Computer:" has no space of its own)
  PortraitHelp: [['>电脑：<b style="', '>电脑：<b style="margin-left: 0.25em; ']],
  Results: [
    ...RING,
    ['data-song="{{ song }}"', 'data-song="{{ songId }}"'],
    ['<span style="font-size: 12px; color: #aaa0c1">曲目完成 · {{ song }} · {{ diffLabel }}</span>',
      '<span style="display: flex; align-items: center; gap: 8px; min-width: 0; font-size: 12px; color: #aaa0c1"><span style="min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">曲目完成 · {{ song }} · {{ diffLabel }}</span><sc-if value="{{ showSetName }}" hint-placeholder-val="{{ false }}"><span style="flex: none; color: #8f86a8">· {{ playerName }}</span><a href="{{ settingsUrl }}" target="_blank" rel="noopener" class="vm-setname">设置用户名</a></sc-if></span>'],
    ['>第 {{ songRank }}</span>', '>{{ rankNo }}</span>'],
    ['>更换歌曲</a>\n    </div>', `>更换歌曲</a>\n      <a href="ShareCard.dc.html" aria-label="分享成绩图" style="flex: none; display: flex; align-items: center; justify-content: center; width: 50px; height: 50px; border-radius: 25px; border: 1px solid rgba(200,152,255,0.28); background: rgba(28,18,52,0.7); color: #faf8ff; text-decoration: none; box-sizing: border-box"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"></path></svg></a>\n    </div>`],
  ],
};

// ---------------------------------------------------------------- layout fixes after the visual check (2026-12-18)
// Added after each screen's own patches, so they match the markup those leave behind.
const NONE = (pad) => `</sc-for>
    <sc-if value="{{ showNone }}" hint-placeholder-val="{{ false }}"><li class="vm-none" style="margin: auto; padding: ${pad}; text-align: center; font-size: 14px; line-height: 1.6; color: #aaa0c1">{{ noneText }}</li></sc-if>
  </ol>`;
const TARGET = [
  [' 超越 {{ targetName }}</span>', ' <span class="vm-tname">超越 {{ targetName }}</span></span>'],
  ['>超越了 {{ targetName }} <span', '><span class="vm-tname">超越了 {{ targetName }}</span> <span'],
];
const ONE_LINE_TITLE = ['</svg>我的歌 · {{ title }}</div>', '</svg><span class="vm-line1">我的歌 · {{ title }}</span></div>'];
const KEYS_LINK = (label, instead) => [
  ['<a href="DesktopKeys.dc.html"', '<sc-if value="{{ canSetKeys }}" hint-placeholder-val="{{ true }}"><a href="DesktopKeys.dc.html"'],
  [label + '</a>', label + '</a></sc-if>' + instead],
];
// "音符有问题？" under a finished or failed game; "已反馈" once answered (shell.js askNotes).
const NOTES = (style) => `<sc-if value="{{ askNotes }}" hint-placeholder-val="{{ true }}"><a href="#" role="button" data-action="rateNotes" data-song="{{ songId }}" data-diff="{{ diff }}" class="vm-notes" style="${style}">音符有问题？</a></sc-if><sc-if value="{{ notesSent }}" hint-placeholder-val="{{ false }}"><span class="vm-notes" style="${style}"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"></path></svg>已反馈</span></sc-if>`;
const NOTES_IN_ROW = ['>更换歌曲</a>', `>更换歌曲</a>\n      ${NOTES('flex: none; padding: 0 4px')}`];
const LAYOUT = {
  // two rows of tabs (English) push the list down; an empty board says so
  PortraitLeaderboard: [
    ['right: 20px; top: 314px; bottom: 86px;', 'right: 20px; top: {{ listTop }}; bottom: 86px;'],
    ['</sc-for>\n  </ol>', NONE('24px 16px')],
    ['bottom: 0; height: 660px;', 'bottom: 0; height: min(660px, calc(100% - 84px));'],
  ],
  Leaderboard: [
    ['</sc-for>\n  </ol>', NONE('12px 16px')],
    ['>TA {{ s.theirs }} <b', '>{{ s.theirLead }}{{ s.theirs }} <b'],
    ['</b> · 你 {{ s.mine }}</span>', '</b> · {{ s.mineText }}</span>'],
  ],
  Results: [...TARGET, NOTES_IN_ROW],
  // 更换歌曲 takes the left half and the notes link the right one, or the whole line when there's no link
  PortraitResults: [...TARGET,
    ['left: 20px; right: 20px; bottom: 18px; height: 44px;', 'left: 20px; right: {{ changeRight }}; bottom: 18px; height: 44px;'],
    ['>更换歌曲</a>', `>更换歌曲</a>\n  ${NOTES('position: absolute; left: 50%; right: 20px; bottom: 18px')}`],
  ],
  ResultsFailed: [NOTES_IN_ROW, ['</svg>能量耗尽 · {{ song }} · {{ diffLabel }}</span>', '</svg><span class="vm-line1">能量耗尽 · {{ song }} · {{ diffLabel }}</span></span>']],
  Preparing: [ONE_LINE_TITLE],
  PrepareFailed: [ONE_LINE_TITLE],
  // the ring stays behind the letter, the tap box as wide as the rest, on any screen shape
  PortraitResultsFailed: [
    ['>更换歌曲</a>', `>更换歌曲</a>\n    ${NOTES('margin-top: -4px')}`],
    ['<div style="display: flex; justify-content: space-between; font-size: 12px; color: #aaa0c1"><span>最高连击', '<div style="display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 12px; font-size: 12px; color: #aaa0c1"><span>最高连击'],
    ['left: 96px; top: 196px; width: 200px;', 'left: calc(50% - 100px); top: 196px; width: 200px;'],
  ],
  PortraitSyncTest: [
    ['left: 20px; top: 252px; width: 353px;', 'left: 20px; top: 252px; width: calc(100% - 40px);'],
    ['<svg width="353" height="300" viewBox="0 0 268 290" preserveAspectRatio="xMidYMid slice"', '<svg width="100%" height="300" viewBox="0 0 268 290" preserveAspectRatio="xMidYMid meet"'],
  ],
  // the three cards follow each other with one gap; the key window needs a keyboard-size screen
  PortraitSettings: [
    ['<section style="position: absolute; left: 20px; right: 20px; top: 168px;', '<div style="position: absolute; left: 20px; right: 20px; top: 168px; display: flex; flex-direction: column; gap: 14px">\n  <section style="'],
    ['<section style="position: absolute; left: 20px; right: 20px; top: 470px;', '<section style="'],
    ['<section style="position: absolute; left: 20px; right: 20px; top: 610px;', '<section style="'],
    ['</section>\n</div>', '</section>\n  </div>\n</div>'],
    ...KEYS_LINK('用电脑打开可改 →', '<sc-if value="{{ noSetKeys }}" hint-placeholder-val="{{ false }}"><span style="font-size: 12px; color: #8f86a8">用电脑打开可改</span></sc-if>'),
  ],
  Settings: KEYS_LINK('电脑版设置 →', ''),
};
for (const [name, list] of Object.entries(LAYOUT)) PATCHES[name] = [...(PATCHES[name] || []), ...list];
export default PATCHES;
