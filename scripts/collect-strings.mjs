// Lists every Chinese text the game shows (screens, gameplay, scripts) that dist/en.js has no English for.
// Run: node scripts/collect-strings.mjs [--all]   (prints JSON)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));
const CJK = /[一-鿿]/;
const found = new Map();
const add = (s, where) => { if (!s || !CJK.test(s) || /^button\[/.test(s)) return; if (!found.has(s)) found.set(s, new Set()); found.get(s).add(where); };
const { default: SCREENS } = await import(root + 'dist/screens.js');
for (const [name, d] of Object.entries(SCREENS.screens)) {
  const markup = d.markup.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<script[\s\S]*?<\/script>/g, '');
  // as the browser reads them: &lt; is <
  const text = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  for (const m of markup.matchAll(/>([^<>]+)</g)) add(text(m[1]).trim(), name);
  for (const m of markup.matchAll(/\s(?:aria-label|placeholder|title|alt)="([^"]*)"/g)) add(text(m[1]).trim(), name);
}
for (const file of ['screens-logic.js', 'play.js', 'shell.js', 'share.js', 'vm.js']) {
  const src = readFileSync(root + 'dist/' + file, 'utf8');
  // every Chinese string in the code is something shown (comments aren't strings)
  for (const m of src.replace(/^\s*\/\/.*$/gm, '').matchAll(/'((?:[^'\\\n]|\\.)*)'/g)) add(m[1], file);
}
// words shown through a lookup: level names, the key's mode, reasons, step labels
for (const s of ['轻松', '普通', '高手', '挑战', '大调', '小调', '分析节拍', '找出安静 / 高潮段落', '生成三档谱面', '横屏', '竖屏', '跟随手机', '视野宽 · 信息全', '赛道更长 · 单手能玩', '转到哪边 · 就用哪边',
  '这个文件打不开，换一首 MP3 或 M4A 试试。', '这首歌太短了，至少要 5 秒。', '这首歌太长了，最多 15 分钟。', '文件太大了，最多 80 MB。', '暂时生成不了这首歌的音符，先玩别的歌，过一会儿再试。',
  '横屏：左右显示分数和连击，四条轨道更宽。', '竖屏：赛道拉长，按键垫变大，菜单改成上下排。', '跟随手机转向，竖着拿就是竖屏版，不再弹「请横屏」。', '看横屏 →', '看竖屏 →', '去选歌 →',
  '节奏舒缓，无失败模式', '节奏适中，高潮段有双押', '最快速度，判定更严，失误扣更多', '贝多芬原谱 · 每个音都要弹 · 判定最严', '原创', '挑战 · 钢琴', '上传的', '首次需准备', '从手机选', '需购买',
  '已取消', '轨道 {n} 正在等你按键…', '「{k}」原本是轨道 {o} 的，已和它互换', '轨道 {n} 改成 {k}，已保存', '已换成 {k}', '已恢复默认 Z X < >', '默认', '双手食指 / 中指', '手大的人', '方向键',
  '本周', '全部', '节奏超棒！', '打得不错！', '差一点点！', '多练几次就好！']) add(s, 'lookup');
const { default: EN } = await import(root + 'dist/en.js');
const all = process.argv.includes('--all');
const out = {};
for (const [s, where] of [...found].sort((a, b) => a[0].localeCompare(b[0]))) if (all || EN[s] == null) out[s] = [...where].slice(0, 3).join(', ');
console.log(JSON.stringify(out, null, 1));
