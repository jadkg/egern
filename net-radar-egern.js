/**
 * 网络诊断雷达 · Egern 适配版
 * 原作者：路小雨（Loon 版）。这一版针对 Egern 重写了请求与界面部分：
 *
 * 适配 / 修复：
 *  • 「分流选择」真正生效：填写 POLICY（策略组或节点名）后，所有检测请求都用 ctx.http 的 policy 参数走该策略；
 *    留空则按 Egern 当前规则分流（规则模式）
 *  • 右上角标签默认「规则模式」（脚本读不到 Egern 当前出站模式，所以只是显示用，可在设置里改）
 *  • Perplexity 换成 Muse（Meta）
 *  • 流媒体 / AI 的每一项配了对应的 SF Symbol 图标（品牌色底 + 白色图标，检测失败时变灰）
 *
 * 优化：
 *  • 延迟改为「先测延迟、再并发检测」，连测 3 次取中位数，不再被其他请求挤占而偏高
 *  • 可用性判断更准：区分 地区受限 / 被拦截 / 限流 / 超时；Netflix 区分「完整」与「仅自制剧」；
 *    ChatGPT、Gemini 增加响应内容判断
 *  • IP 信息 IPQuery 失败时自动换 ip.sb；全部失败时显示上次缓存
 *  • 去掉原来的占位内容（"Key · 检测"、"DNS · A — AAAA —"），改成可点击的 IP 检测入口和 ASN
 *  • 补全 小 / 中 尺寸与锁屏小组件布局
 *
 * 环境变量：
 *  POLICY       策略组或节点名；留空=按规则分流；填 DIRECT 可测直连
 *  MODE_NAME    右上角标签（仅显示），留空自动：未指定策略=规则模式，指定了=指定策略
 *  REFRESH_MIN  刷新间隔（分钟），默认 10
 */

// 配色：每项是 [日间, 夜间]。THEME=自动 时用 {light, dark} 自适应，跟随系统外观；也可强制日间 / 夜间
const PALETTE = {
  BG: ['#F2F2F7', '#23232B'],
  CARD: ['#FFFFFF', '#2E2E38'],
  SUB: ['#F2F2F7', '#3A3A46'],
  FG: ['#1C1C1E', '#F2F2F7'],
  DIM: ['#6E6E73', '#9A9AA8'],
  BLUE: ['#2F6FEB', '#5E9BFF'],
  GREEN: ['#1FA85A', '#3DDC84'],
  RED: ['#E5383B', '#FF5A5A'],
  PURPLE: ['#7B54D6', '#B18CFF'],
  AMBER: ['#E08A00', '#FFB340'],
  OFF: ['#D1D1D6', '#4A4A58'],
  OFF_ICON: ['#FFFFFF', '#8E8E9A'],
  EDGE: ['#00000014', '#FFFFFF22']
};
let BG, CARD, SUB, FG, DIM, BLUE, GREEN, RED, PURPLE, AMBER, OFF, OFF_ICON, EDGE;
function applyTheme(mode) {
  const pick = function (pair) {
    return mode === '日间' ? pair[0] : mode === '夜间' ? pair[1] : { light: pair[0], dark: pair[1] };
  };
  const P = {};
  Object.keys(PALETTE).forEach(function (k) { P[k] = pick(PALETTE[k]); });
  BG = P.BG; CARD = P.CARD; SUB = P.SUB; FG = P.FG; DIM = P.DIM; BLUE = P.BLUE; GREEN = P.GREEN;
  RED = P.RED; PURPLE = P.PURPLE; AMBER = P.AMBER; OFF = P.OFF; OFF_ICON = P.OFF_ICON; EDGE = P.EDGE;
}
applyTheme('自动');
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

function F(s, w) { return w ? { size: s, weight: w } : { size: s }; }
function T(t, f, c, e) {
  const el = { type: 'text', text: String(t), font: f, maxLines: 1, minScale: 0.6 };
  if (c) el.textColor = c;
  return Object.assign(el, e || {});
}
function row(ch, e) { return Object.assign({ type: 'stack', direction: 'row', alignItems: 'center', children: ch }, e || {}); }
function col(ch, e) { return Object.assign({ type: 'stack', direction: 'column', alignItems: 'start', children: ch }, e || {}); }
function sp() { return { type: 'spacer' }; }
function icon(n, s, c) {
  const el = { type: 'image', src: 'sf-symbol:' + n, width: s, height: s };
  if (c) el.color = c;
  return el;
}
function card(ch, e) {
  return Object.assign({ type: 'stack', direction: 'column', alignItems: 'start', backgroundColor: CARD, borderRadius: 14, padding: [7, 10, 7, 10], gap: 4, children: ch }, e || {});
}

const REGION = { SG: '新加坡', HK: '香港', TW: '台湾', JP: '日本', KR: '韩国', US: '美国', CN: '中国', GB: '英国', DE: '德国', AU: '澳大利亚', CA: '加拿大', FR: '法国', NL: '荷兰', RU: '俄罗斯', IN: '印度', TH: '泰国', VN: '越南', MY: '马来西亚', ID: '印尼', PH: '菲律宾', TR: '土耳其', IT: '意大利', ES: '西班牙', CH: '瑞士', BR: '巴西' };
const CITY = { Singapore: '新加坡市', 'Hong Kong': '香港', Taipei: '台北', Tokyo: '东京', Osaka: '大阪', Seoul: '首尔', 'Los Angeles': '洛杉矶', 'San Jose': '圣何塞', Seattle: '西雅图', Frankfurt: '法兰克福', London: '伦敦', Sydney: '悉尼', Shanghai: '上海', Beijing: '北京', Shenzhen: '深圳', Guangzhou: '广州', 'New York': '纽约', Chicago: '芝加哥', Dallas: '达拉斯', Ashburn: '阿什本', Amsterdam: '阿姆斯特丹', Paris: '巴黎', Mumbai: '孟买', Bangkok: '曼谷', Toronto: '多伦多' };

function latColor(ms) { return ms == null ? DIM : ms < 100 ? GREEN : ms < 250 ? AMBER : RED; }
function flag(cc) {
  if (!cc || cc.length !== 2) return '🌐';
  return String.fromCodePoint(...[...cc.toUpperCase()].map(c => 127397 + c.charCodeAt(0)));
}

// IP 纯净度仪表（点阵半圆）
function gauge(score) {
  const pct = Math.max(0, Math.min(100, score)) / 100;
  const gc = score >= 80 ? '#2FBF71' : score >= 50 ? '#F5A524' : '#F04438';
  let dots = '';
  for (let i = 0; i <= 20; i++) {
    const a = Math.PI - (i / 20) * Math.PI;
    const x = (42 + 36 * Math.cos(a)).toFixed(1);
    const y = (40 - 36 * Math.sin(a)).toFixed(1);
    dots += "<circle cx='" + x + "' cy='" + y + "' r='2.2' fill='" + (i / 20 <= pct ? gc + "'" : '#8E8E93\' fill-opacity=\'0.35\'') + "/>";
  }
  const svg = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 84 52'>" + dots +
    "<text x='42' y='38' text-anchor='middle' font-size='19' font-weight='700' fill='" + gc + "'>" + score + '</text>' +
    "<text x='42' y='50' text-anchor='middle' font-size='8' fill='#8E8E93'>IP 纯净度</text></svg>";
  return { type: 'image', src: 'data:image/svg+xml,' + svg, width: 70, height: 43 };
}

// ---------------------------------------------------------------------------
// 请求：统一在这里挂上 policy（分流选择）
// ---------------------------------------------------------------------------
let POLICY = '';

function request(ctx, url, o) {
  const opt = Object.assign({ timeout: 6000, redirect: 'manual' }, o || {});
  opt.headers = Object.assign({ 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' }, (o && o.headers) || {});
  if (POLICY) opt.policy = POLICY;
  return ctx.http.get(url, opt);
}

async function probe(ctx, url, o) {
  const t0 = Date.now();
  const timeout = (o && o.timeout) || 6000;
  try {
    const r = await request(ctx, url, o);
    let loc = '';
    try { loc = (r.headers && r.headers.get && r.headers.get('location')) || ''; } catch (_) {}
    return { ok: true, ms: Date.now() - t0, status: r.status, loc: loc, r: r };
  } catch (e) {
    const ms = Date.now() - t0;
    return { ok: false, ms: ms, status: 0, timeout: ms >= timeout - 300 };
  }
}

// ---------------------------------------------------------------------------
// 服务检测
// 结果：{ st: 'ok' | 'part' | 'block' | 'fail', text, ms }
// ---------------------------------------------------------------------------
const BLOCK_LOC = /unavailable|unsupported|not.?available|blocked|restricted|geo/i;

function res(st, text, ms) { return { st: st, text: text, ms: ms }; }
function failOf(p) { return res('fail', p.timeout ? '✕ 超时' : '✕ 失败', p.ms); }

function judge(p) {
  if (!p.ok) return failOf(p);
  if (p.loc && BLOCK_LOC.test(p.loc)) return res('block', '✕ 受限', p.ms);
  if (p.status === 451) return res('block', '✕ 受限', p.ms);
  if (p.status === 403) return res('block', '✕ 拦截', p.ms);
  if (p.status === 429) return res('part', '△ 限流', p.ms);
  if (p.status >= 500) return res('fail', '✕ ' + p.status, p.ms);
  if (p.status >= 400 && p.status !== 401) return res('fail', '✕ ' + p.status, p.ms);
  return res('ok', '✓ ' + p.ms + 'ms', p.ms);
}

async function checkGeneric(ctx, url, o) {
  const p = await probe(ctx, url, o);
  return judge(p);
}

// 带内容判断：命中 re 视为不可用
async function checkBody(ctx, url, re, label, o) {
  const p = await probe(ctx, url, Object.assign({ redirect: 'follow' }, o || {}));
  const base = judge(p);
  // 403 时也读一下正文：接口常把「地区不支持」放在 403 的响应体里
  if (base.st !== 'ok' && !(base.st === 'block' && p.ok)) return base;
  try {
    const text = await p.r.text();
    if (re.test(text)) return res('block', label || '✕ 受限', p.ms);
  } catch (_) {}
  return base;
}

// Netflix：81280792 是非自制剧（完整解锁），80018499 是自制剧
async function checkNetflix(ctx) {
  const a = await Promise.all([
    probe(ctx, 'https://www.netflix.com/title/81280792', { redirect: 'follow' }),
    probe(ctx, 'https://www.netflix.com/title/80018499', { redirect: 'follow' })
  ]);
  const full = a[0], orig = a[1];
  if (!full.ok && !orig.ok) return failOf(full);
  if (full.status === 403 || orig.status === 403) return res('block', '✕ 拦截', full.ms);
  if (full.ok && full.status === 200) return res('ok', '✓ 完整', full.ms);
  if (orig.ok && orig.status === 200) return res('part', '△ 仅自制', orig.ms);
  return res('block', '✕ 不可用', full.ms);
}

// ChatGPT：不支持的国家 / 地区，这个接口会明确返回 unsupported_country
function checkChatGPT(ctx) {
  return checkBody(ctx, 'https://api.openai.com/compliance/cookie_requirements', /unsupported_country/i, '✕ 地区不支持');
}

const MEDIA = [
  { name: 'Netflix', sym: 'film.fill', color: '#E50914', run: checkNetflix },
  { name: 'Disney+', sym: 'wand.and.stars', color: '#1B2CC1', run: function (c) { return checkGeneric(c, 'https://www.disneyplus.com/'); } },
  { name: 'Spotify', sym: 'music.note', color: '#1DB954', run: function (c) { return checkGeneric(c, 'https://open.spotify.com/'); } },
  { name: 'TikTok', sym: 'music.note.tv.fill', color: '#111111', run: function (c) { return checkGeneric(c, 'https://www.tiktok.com/'); } },
  { name: 'YouTube', sym: 'play.rectangle.fill', color: '#FF0000', run: function (c) { return checkGeneric(c, 'https://www.youtube.com/generate_204'); } },
  { name: 'Prime', sym: 'tv.fill', color: '#00A8E1', run: function (c) { return checkGeneric(c, 'https://www.primevideo.com/'); } }
];

function buildAI(env) {
  const muse = (env.MUSE_URL || '').trim() || 'https://muse.ai/';
  return [
    { name: 'ChatGPT', sym: 'bubble.left.and.bubble.right.fill', color: '#10A37F', run: checkChatGPT },
    { name: 'Claude', sym: 'sparkle', color: '#D97757', run: function (c) { return checkGeneric(c, 'https://claude.ai/'); } },
    { name: 'Gemini', sym: 'sparkles', color: '#4285F4', run: function (c) { return checkBody(c, 'https://gemini.google.com/app', /(isn.t|is not) supported in your (country|region)|not (yet )?available in your (country|region)/i, '✕ 地区不支持'); } },
    { name: 'DeepSeek', sym: 'brain.head.profile', color: '#4D6BFE', run: function (c) { return checkGeneric(c, 'https://chat.deepseek.com/'); } },
    { name: 'Grok', sym: 'bolt.fill', color: '#2B2B30', run: function (c) { return checkGeneric(c, 'https://grok.com/'); } },
    { name: 'Muse', sym: 'paintpalette.fill', color: '#0866FF', run: function (c) { return checkGeneric(c, muse); } }
  ];
}

function availCount(list) { return list.filter(function (r) { return r && (r.st === 'ok' || r.st === 'part'); }).length; }
function stColor(r) { return !r ? DIM : r.st === 'ok' ? GREEN : r.st === 'part' ? AMBER : RED; }

// ---------------------------------------------------------------------------
// 延迟 / IP
// ---------------------------------------------------------------------------
async function measureLatency(ctx) {
  const ok = [];
  let loss = 0;
  for (let i = 0; i < 3; i++) {
    const t0 = Date.now();
    try {
      await request(ctx, 'https://www.gstatic.com/generate_204', { timeout: 4000 });
      ok.push(Date.now() - t0);
    } catch (e) { loss++; }
  }
  if (!ok.length) return { ms: null, loss: loss };
  ok.sort(function (a, b) { return a - b; });
  return { ms: ok[Math.floor(ok.length / 2)], loss: loss };
}

async function getIP(ctx) {
  try {
    const r = await request(ctx, 'https://api.ipquery.io/?format=json', { redirect: 'follow' });
    const j = await r.json();
    if (j && j.ip) {
      const loc = j.location || {}, isp = j.isp || {};
      return { src: 'IPQuery', ip: j.ip, cc: loc.country_code, country: loc.country, city: loc.city, isp: isp.isp || isp.org || '', asn: isp.asn || '', risk: j.risk || null };
    }
  } catch (e) {}
  try {
    const r = await request(ctx, 'https://api.ip.sb/geoip', { redirect: 'follow' });
    const j = await r.json();
    if (j && j.ip) {
      return { src: 'ip.sb', ip: j.ip, cc: j.country_code, country: j.country, city: j.city, isp: j.isp || j.organization || '', asn: j.asn ? 'AS' + j.asn : '', risk: null };
    }
  } catch (e) {}
  return null;
}

// ---------------------------------------------------------------------------
// 组件
// ---------------------------------------------------------------------------
function tile(item, r, size) {
  const on = r && (r.st === 'ok' || r.st === 'part');
  return {
    type: 'stack', direction: 'row', alignItems: 'center', width: size, height: size,
    borderRadius: Math.round(size * 0.32), backgroundColor: on ? item.color : OFF,
    borderWidth: 0.5, borderColor: EDGE,
    children: [sp(), icon(item.sym, Math.round(size * 0.56), on ? '#FFFFFF' : OFF_ICON), sp()]
  };
}

function cell(item, r) {
  const text = r ? r.text : '未测';
  return row([
    tile(item, r, 22),
    col([T(item.name, F(11, 'semibold'), FG), T(text, F(9), stColor(r))], { gap: 0 })
  ], { gap: 5, flex: 1, height: 30, backgroundColor: SUB, borderRadius: 10, padding: [5, 7, 5, 7] });
}

function grid(title, ic, items, results) {
  const rows = [row([icon(ic, 11, BLUE), T(title, F(12, 'bold'), FG), sp(), T(availCount(results) + '/' + items.length, F(11, 'semibold'), BLUE)], { gap: 4, height: 14 })];
  for (let i = 0; i < items.length; i += 2) rows.push(row([cell(items[i], results[i]), cell(items[i + 1], results[i + 1])], { gap: 5, height: 30 }));
  return card(rows, { flex: 1, gap: 5, height: 132 });
}

// 中尺寸用：一行图标条，点亮=可用
function strip(title, ic, items, results) {
  return card([
    row([icon(ic, 11, BLUE), T(title, F(11, 'bold'), FG), sp(), T(availCount(results) + '/' + items.length, F(10, 'semibold'), BLUE)], { gap: 4 }),
    row(items.map(function (it, i) { return tile(it, results[i], 18); }), { gap: 3 })
  ], { flex: 1, gap: 6, padding: [6, 8, 7, 8] });
}

function stat(ic, icColor, label, value) {
  return col([row([icon(ic, 9, icColor), T(label, F(9), DIM)], { gap: 2 }), T(value, F(12, 'bold'), FG)], { gap: 1, flex: 1 });
}

export default async function (ctx) {
  const env = ctx.env || {};
  POLICY = (env.POLICY || '').trim();
  applyTheme((env.THEME || '').trim());
  const modeName = (env.MODE_NAME || '').trim() || (POLICY ? '指定策略' : '规则模式');
  const groupLabel = POLICY || '规则分流';
  const refreshMin = Math.max(1, Number(env.REFRESH_MIN) || 10);
  const refreshAfter = new Date(Date.now() + refreshMin * 60000).toISOString();
  const now = new Date();
  const hhmm = now.toTimeString().slice(0, 5);
  const family = ctx.widgetFamily || 'systemLarge';

  const AI = buildAI(env);

  // 先单独测延迟（避免被后面十几个并发请求挤占），再并发做其余检测
  const latInfo = await measureLatency(ctx);
  const lat = latInfo.ms;
  const rs = await Promise.all([
    getIP(ctx),
    Promise.all(MEDIA.map(function (m) { return m.run(ctx); })),
    Promise.all(AI.map(function (m) { return m.run(ctx); }))
  ]);
  let ip = rs[0];
  const media = rs[1];
  const ai = rs[2];

  // IP 信息缓存：本次失败就用上次的
  let stale = false;
  try {
    if (ip) ctx.storage.setJSON('netradar.ip', Object.assign({ at: Date.now() }, ip));
    else {
      const c = ctx.storage.getJSON('netradar.ip');
      if (c) { ip = c; stale = true; }
    }
  } catch (_) {}

  const risk = (ip && ip.risk) || {};
  const rawScore = risk.risk_score;
  const score = rawScore == null ? '—' : Math.max(0, 100 - rawScore);
  const region = ip ? ((REGION[ip.cc] || ip.cc || '') + ' ' + (CITY[ip.city] || ip.city || ip.country || '未知')).trim() : '未知';
  const ispName = (ip && ip.isp) || '—';
  const attr = risk.is_datacenter ? '机房' : risk.is_mobile ? '移动' : risk.is_vpn ? 'VPN' : risk.is_proxy ? '代理' : risk.is_tor ? 'Tor' : (rawScore == null ? '未知' : '住宅');
  const riskTxt = score === '—' ? '—' : score >= 80 ? '低风险' : score >= 50 ? '中风险' : '高风险';
  const riskColor = score === '—' ? DIM : score >= 80 ? GREEN : score >= 50 ? AMBER : RED;
  const mOk = availCount(media), aOk = availCount(ai);
  const latText = lat == null ? '— ms' : lat + ' ms';
  const modeTag = { type: 'stack', direction: 'row', backgroundColor: '#2E6BFF', borderRadius: 12, padding: [3, 8, 3, 8], children: [T(modeName, F(11, 'semibold'), '#FFFFFF')] };

  const head = row([
    icon('waveform.path.ecg', 15, BLUE), T('网络诊断雷达', F(15, 'bold'), FG), T(hhmm, F(10), PURPLE), sp(),
    stale ? T('缓存', F(10), AMBER) : sp(),
    modeTag
  ], { gap: 6 });

  const statsCard = card([row([
    stat('globe', GREEN, '出口 IP', (ip && ip.ip) || '—'),
    stat('bolt.fill', AMBER, '延迟', latText),
    stat('shield.fill', BLUE, '纯净度', score === '—' ? '—' : score + ' 分'),
    stat('play.rectangle.fill', PURPLE, '流媒体', mOk + '/' + MEDIA.length),
    stat('sparkles', BLUE, 'AI 服务', aOk + '/' + AI.length)
  ], { gap: 4 })], { padding: [7, 10, 7, 10] });

  // ---------- 锁屏 ----------
  if (family === 'accessoryInline') {
    return { type: 'widget', refreshAfter: refreshAfter, children: [T((ip ? flag(ip.cc) + ' ' : '') + (lat == null ? '—' : lat + 'ms') + ' · 流' + mOk + ' AI' + aOk, F(12), null)] };
  }
  if (family === 'accessoryCircular') {
    return { type: 'widget', refreshAfter: refreshAfter, padding: 4, gap: 1, children: [
      sp(), icon('waveform.path.ecg', 12), T(lat == null ? '—' : String(lat), F(15, 'bold'), null, { textAlign: 'center' }), T('ms', F(9), null, { textAlign: 'center', opacity: 0.7 }), sp()
    ] };
  }
  if (family === 'accessoryRectangular') {
    return { type: 'widget', refreshAfter: refreshAfter, gap: 2, children: [
      row([icon('waveform.path.ecg', 11), T(region, F(12, 'semibold'), null), sp(), T(lat == null ? '—' : lat + 'ms', F(12, 'bold'), null)], { gap: 4 }),
      T('纯净度 ' + score + ' · ' + riskTxt, F(11), null),
      T('流媒体 ' + mOk + '/' + MEDIA.length + ' · AI ' + aOk + '/' + AI.length, F(11), null)
    ] };
  }

  // ---------- 小 ----------
  if (family === 'systemSmall') {
    return { type: 'widget', backgroundColor: BG, padding: 12, gap: 5, refreshAfter: refreshAfter, children: [
      row([icon('waveform.path.ecg', 13, BLUE), T('网络雷达', F(13, 'bold'), FG), sp(), T(hhmm, F(10), PURPLE)], { gap: 5 }),
      row([icon('bolt.fill', 16, latColor(lat)), T(latText, F(22, 'bold'), latColor(lat))], { gap: 4 }),
      T(region, F(13, 'semibold'), FG),
      T('纯净度 ' + score + ' · ' + riskTxt, F(11), riskColor),
      sp(),
      row(MEDIA.slice(0, 6).map(function (it, i) { return tile(it, media[i], 16); }), { gap: 2 }),
      row(AI.slice(0, 6).map(function (it, i) { return tile(it, ai[i], 16); }), { gap: 2 })
    ] };
  }

  // ---------- 中 ----------
  if (family === 'systemMedium') {
    return { type: 'widget', backgroundColor: BG, padding: [10, 12, 10, 12], gap: 6, refreshAfter: refreshAfter, children: [
      head,
      statsCard,
      row([strip('流媒体', 'play.rectangle.fill', MEDIA, media), strip('AI 服务', 'sparkles', AI, ai)], { gap: 6, alignItems: 'start' })
    ] };
  }

  // ---------- 大 ----------
  const lossTxt = latInfo.loss ? ' · 丢包 ' + latInfo.loss + '/3' : '';
  return { type: 'widget', backgroundColor: BG, padding: 10, gap: 6, refreshAfter: refreshAfter, children: [
    head,
    statsCard,
    row([
      card([row([
        col([
          T('出口 · ' + ((ip && ip.src) || 'IP'), F(10, 'semibold'), BLUE),
          T(region, F(11, 'bold'), FG),
          T((ip && ip.asn) ? ip.asn : 'ASN —', F(9), DIM)
        ], { gap: 1, flex: 1 }),
        gauge(score === '—' ? 0 : score)
      ], { gap: 6 })], { flex: 1 }),
      card([
        row([icon('point.3.connected.trianglepath.dotted', 11, PURPLE), T(groupLabel, F(12, 'bold'), FG), sp(), T(ip ? flag(ip.cc) + ' ' + (ip.country || '') : '', F(11), PURPLE)], { gap: 5 }),
        row([icon('bolt.fill', 13, latColor(lat)), T(latText, F(17, 'bold'), latColor(lat)), sp(), icon('arrow.clockwise', 11, PURPLE)], { gap: 5 }),
        T('上次测速 · ' + hhmm + lossTxt, F(10), DIM)
      ], { flex: 1, gap: 3 })
    ], { gap: 6, alignItems: 'start' }),
    row([grid('流媒体', 'play.rectangle.fill', MEDIA, media), grid('AI 服务', 'sparkles', AI, ai)], { gap: 6, alignItems: 'start', height: 132 }),
    card([row([
      col([T('ISP / 机构', F(9), DIM), T(ispName, F(10, 'semibold'), BLUE)], { gap: 1, flex: 2 }),
      col([T('IP 属性', F(9), DIM), T(attr, F(11, 'bold'), FG)], { gap: 1, flex: 1 }),
      col([T('纯净评分', F(9), DIM), T(score === '—' ? '—' : score + ' 分', F(11, 'bold'), FG)], { gap: 1, flex: 1 }),
      col([T('估算风险', F(9), DIM), T(riskTxt, F(11, 'bold'), riskColor)], { gap: 1, flex: 1 }),
      col([T('IP 检测 ›', F(9), DIM), T(hhmm, F(11, 'bold'), PURPLE)], { gap: 1, flex: 1, url: 'https://ping0.cc/' })
    ], { gap: 4 })], { padding: [7, 10, 7, 10] })
  ] };
}
