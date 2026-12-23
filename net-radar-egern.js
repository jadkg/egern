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
 * 延迟走势（新增）：
 *  同一个文件按「脚本名」分发——名字含 trend 的是走势小组件；cron 触发的是后台采样。
 *  采样对象：YouTube / Google / GitHub / Claude，每次记录 延迟(小请求往返) 与 Web(首页 HEAD) 两个数。
 *  Egern 脚本测不了 TCP 握手，所以这里的「延迟」是 HTTP 往返，数值比 TCP 偏大，看趋势即可。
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
  return { type: 'image', src: 'data:image/svg+xml,' + encodeURIComponent(svg), width: 70, height: 43 };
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

async function radarWidget(ctx) {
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


// ===========================================================================
// 延迟走势：后台采样（cron）+ 小组件绘图
// ===========================================================================
const LINES = [
  { key: 'yt', name: 'YouTube', color: '#FF5A5A', dash: '',        ping: 'https://www.youtube.com/generate_204',                    web: 'https://www.youtube.com/' },
  { key: 'gg', name: 'Google',  color: '#4285F4', dash: '6,4',     ping: 'https://www.gstatic.com/generate_204',                    web: 'https://www.google.com/' },
  { key: 'gh', name: 'GitHub',  color: '#9B7BFF', dash: '8,3,2,3', ping: 'https://github.githubassets.com/favicons/favicon.png',    web: 'https://github.com/' },
  { key: 'cl', name: 'Claude',  color: '#E0794F', dash: '2,3',     ping: 'https://api.anthropic.com/',                              web: 'https://claude.ai/' }
];
const WIN = 24 * 3600 * 1000;
const STORE_KEY = 'netradar.trend.v1';

function loadSamples(ctx) {
  try { return ctx.storage.getJSON(STORE_KEY) || []; } catch (_) { return []; }
}

// 任何 HTTP 响应都算「通」，只有抛异常（超时 / 连接失败）才记为失败
async function timed(ctx, method, url, policy) {
  const t0 = Date.now();
  try {
    const opt = { timeout: 5000, redirect: 'manual', headers: { 'User-Agent': UA } };
    if (policy) opt.policy = policy;
    await ctx.http[method](url, opt);
    return Date.now() - t0;
  } catch (e) { return null; }
}

async function sampleLines(ctx, env) {
  const rs = await Promise.all(LINES.map(async function (l) {
    const pol = (env['POLICY_' + l.key.toUpperCase()] || '').trim();
    const ping = await timed(ctx, 'get', l.ping, pol);
    const web = await timed(ctx, 'head', l.web, pol);
    return [l.key, [ping, web]];
  }));
  const s = { t: Date.now() };
  rs.forEach(function (r) { s[r[0]] = r[1]; });
  const now = Date.now();
  let arr = loadSamples(ctx);
  arr.push(s);
  arr = arr.filter(function (x) { return now - x.t <= WIN + 30 * 60000; }).slice(-200);
  try { ctx.storage.setJSON(STORE_KEY, arr); } catch (_) {}
  return arr;
}

function niceMax(v) {
  const steps = [100, 200, 300, 400, 600, 800, 1000, 1500, 2000, 3000, 5000];
  for (let i = 0; i < steps.length; i++) if (v <= steps[i]) return steps[i];
  return Math.ceil(v / 1000) * 1000;
}

function lineStats(samples, key) {
  const pings = samples.map(function (s) { return s[key] ? s[key][0] : null; });
  const last = samples[samples.length - 1];
  const cur = last && last[key] ? last[key] : [null, null];
  const recent = pings.slice(-12).filter(function (v) { return v != null; });
  let jitter = null;
  if (recent.length >= 4) {
    const m = recent.reduce(function (a, b) { return a + b; }, 0) / recent.length;
    jitter = Math.round(Math.sqrt(recent.reduce(function (a, b) { return a + (b - m) * (b - m); }, 0) / recent.length));
  }
  const last3 = pings.slice(-3);
  return {
    ping: cur[0], web: cur[1], jitter: jitter,
    fails: last3.filter(function (v) { return v == null; }).length, n: last3.length,
    at: last ? last.t : null
  };
}

function hhmm2(t) { return t ? new Date(t).toTimeString().slice(0, 5) : '—'; }
function msTxt(v) { return v == null ? '超时' : v + ' ms'; }
function rgbOf(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return 'rgb(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ')';
}

// 折线图：横轴固定 24 小时，按时间戳定位；失败点和超过 50 分钟的空档会断开线
function trendSvg(samples, w, h, maxY) {
  const now = Date.now(), t0 = now - WIN;
  const padT = 4, padB = 4, padL = 2, padR = 6;
  const iw = w - padL - padR, ih = h - padT - padB;
  const X = function (t) { return (padL + (t - t0) / WIN * iw).toFixed(1); };
  const Y = function (v) { return (padT + (1 - Math.min(v, maxY) / maxY) * ih).toFixed(1); };
  const g = "stroke='rgb(142,142,147)' stroke-opacity='0.28' stroke-width='1'";
  let body = '';
  [0, 0.5, 1].forEach(function (f) {
    const y = (padT + f * ih).toFixed(1);
    body += "<line x1='" + padL + "' x2='" + (w - padR) + "' y1='" + y + "' y2='" + y + "' " + g + '/>';
  });
  [0, 1 / 3, 2 / 3, 1].forEach(function (f) {
    const x = (padL + f * iw).toFixed(1);
    body += "<line x1='" + x + "' x2='" + x + "' y1='" + padT + "' y2='" + (padT + ih) + "' " + g + " stroke-dasharray='2,3'/>";
  });
  LINES.forEach(function (l) {
    const col = rgbOf(l.color);
    const pts = samples.filter(function (x) { return x.t >= t0; }).map(function (x) { return { t: x.t, v: x[l.key] ? x[l.key][0] : null }; });
    const segs = [];
    let seg = [];
    pts.forEach(function (p) {
      if (p.v == null) { if (seg.length) segs.push(seg); seg = []; return; }
      if (seg.length && p.t - seg[seg.length - 1].t > 50 * 60000) { segs.push(seg); seg = []; }
      seg.push(p);
    });
    if (seg.length) segs.push(seg);
    segs.forEach(function (sg) {
      if (sg.length >= 2) {
        body += "<polyline points='" + sg.map(function (p) { return X(p.t) + ',' + Y(p.v); }).join(' ') + "' fill='none' stroke='" + col + "' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'" + (l.dash ? " stroke-dasharray='" + l.dash + "'" : '') + '/>';
      } else {
        body += "<circle cx='" + X(sg[0].t) + "' cy='" + Y(sg[0].v) + "' r='2.2' fill='" + col + "'/>";
      }
    });
    const lastSeg = segs[segs.length - 1];
    if (lastSeg) {
      const lp = lastSeg[lastSeg.length - 1];
      body += "<circle cx='" + X(lp.t) + "' cy='" + Y(lp.v) + "' r='3.2' fill='" + col + "'/>";
    }
  });
  return { type: 'image', src: 'data:image/svg+xml,' + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 " + w + ' ' + h + "'>" + body + '</svg>'), width: w, height: h };
}

function swatch(l, w) {
  const col = rgbOf(l.color);
  const svg = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 22 6'><line x1='1.5' x2='20.5' y1='3' y2='3' stroke='" + col + "' stroke-width='2.2' stroke-linecap='round'" + (l.dash ? " stroke-dasharray='" + l.dash + "'" : '') + '/></svg>';
  return { type: 'image', src: 'data:image/svg+xml,' + encodeURIComponent(svg), width: w || 20, height: 6 };
}

// 注意：固定宽度的 stack 会把内容居中，所以单元格内部都用 spacer 撑满再对齐
function rc(text, w, color, weight) {
  return { type: 'stack', direction: 'row', alignItems: 'center', width: w, children: [sp(), T(text, F(10, weight || 'medium'), color || FG, { minScale: 0.6 })] };
}
function lc(l, w) {
  return { type: 'stack', direction: 'row', alignItems: 'center', gap: 4, width: w, children: [swatch(l, 18), T(l.name, F(10, 'semibold'), FG, { minScale: 0.6 }), sp()] };
}

function yLabels(maxY, h) {
  const r = function (t) { return row([sp(), T(t, F(9), DIM, { minScale: 0.7 })]); };
  return col([r(String(maxY)), sp(), r(String(maxY / 2)), sp(), r('0')], { width: 26, height: h, alignItems: 'start', gap: 0 });
}

function chartBlock(samples, w, h, maxY) {
  return col([
    row([yLabels(maxY, h), trendSvg(samples, w, h, maxY)], { gap: 4, alignItems: 'start' }),
    row([T('−24h', F(9), DIM, { minScale: 1 }), sp(), T('−12h', F(9), DIM, { minScale: 1 }), sp(), T('现在', F(9), DIM, { minScale: 1 })], { padding: [0, 0, 0, 30] })
  ], { gap: 2 });
}

async function trendWidget(ctx, env) {
  applyTheme((env.THEME || '').trim());
  const family = ctx.widgetFamily || 'systemLarge';
  const sampleMin = Math.max(5, Number(env.SAMPLE_MIN) || 15);
  const refreshAfter = new Date(Date.now() + sampleMin * 60000).toISOString();

  // 后台 cron 正常时这里直接读；读不到 / 太旧（比如定时脚本没跑）就顺手采一次
  let samples = loadSamples(ctx);
  const lastS = samples[samples.length - 1];
  if (!lastS || Date.now() - lastS.t > sampleMin * 60000 * 1.2) samples = await sampleLines(ctx, env);
  const cut = Date.now() - WIN;
  samples = samples.filter(function (x) { return x.t >= cut; });

  const st = {};
  LINES.forEach(function (l) { st[l.key] = lineStats(samples, l.key); });
  let maxV = 50;
  samples.forEach(function (s) { LINES.forEach(function (l) { const v = s[l.key] && s[l.key][0]; if (v != null && v > maxV) maxV = v; }); });
  const maxY = niceMax(maxV);
  const bg = { type: 'widget', backgroundColor: BG, refreshAfter: refreshAfter };
  const head = row([
    icon('chart.xyaxis.line', 15, BLUE), T('延迟走势', F(15, 'bold'), FG), T('自动 ' + sampleMin + 'm', F(10), DIM), sp(),
    T(samples.length + ' 次采样', F(10), PURPLE)
  ], { gap: 6 });

  // ---------- 锁屏 ----------
  if (family.indexOf('accessory') === 0) {
    const v = function (k) { return st[k].ping == null ? '—' : String(st[k].ping); };
    if (family === 'accessoryInline') return { type: 'widget', refreshAfter: refreshAfter, children: [T('YT ' + v('yt') + ' G ' + v('gg') + ' GH ' + v('gh') + ' C ' + v('cl'), F(12), null)] };
    if (family === 'accessoryCircular') return { type: 'widget', refreshAfter: refreshAfter, padding: 4, children: [sp(), icon('chart.xyaxis.line', 12), T(v('gg'), F(14, 'bold'), null, { textAlign: 'center' }), T('Google', F(8), null, { textAlign: 'center', opacity: 0.7 }), sp()] };
    return { type: 'widget', refreshAfter: refreshAfter, gap: 2, children: [
      row([T('YouTube ' + v('yt'), F(11, 'semibold'), null), sp(), T('Google ' + v('gg'), F(11, 'semibold'), null)]),
      row([T('GitHub ' + v('gh'), F(11, 'semibold'), null), sp(), T('Claude ' + v('cl'), F(11, 'semibold'), null)]),
      T('延迟 ms · 24h 共 ' + samples.length + ' 次', F(10), null, { opacity: 0.7 })
    ] };
  }

  // ---------- 小 ----------
  if (family === 'systemSmall') {
    return Object.assign(bg, { padding: 12, gap: 7, children: [
      row([icon('chart.xyaxis.line', 13, BLUE), T('延迟', F(13, 'bold'), FG), sp(), T(hhmm2(lastS && lastS.t), F(10), PURPLE)], { gap: 5 })
    ].concat(LINES.map(function (l) {
      const x = st[l.key];
      return row([swatch(l, 18), T(l.name, F(11, 'semibold'), FG, { minScale: 0.7 }), sp(), T(x.ping == null ? '超时' : x.ping + 'ms', F(11, 'bold'), latColor(x.ping == null ? 9999 : x.ping))], { gap: 5 });
    })) });
  }

  // ---------- 中 ----------
  if (family === 'systemMedium') {
    return Object.assign(bg, { padding: [10, 12, 10, 12], gap: 6, children: [
      head,
      card([chartBlock(samples, 258, 48, maxY)], { padding: [6, 8, 5, 8] }),
      row(LINES.map(function (l) {
        const x = st[l.key];
        return row([swatch(l, 14), T(l.name, F(9, 'semibold'), FG, { minScale: 0.6 }), T(x.ping == null ? '超时' : String(x.ping), F(9, 'bold'), latColor(x.ping == null ? 9999 : x.ping), { minScale: 0.6 })], { gap: 3, flex: 1 });
      }), { gap: 4 })
    ] });
  }

  // ---------- 大 ----------
  const d = ctx.device || {};
  const wifi = d.wifi && d.wifi.ssid;
  const cell = d.cellular && d.cellular.carrier;
  const netLabel = wifi ? wifi : cell ? (cell + (d.cellular.radio ? ' ' + d.cellular.radio : '')) : '—';
  const devCard = card([row([
    stat(wifi ? 'wifi' : 'antenna.radiowaves.left.and.right', GREEN, '网络', netLabel),
    stat('network', BLUE, '本机 IP', (d.ipv4 && d.ipv4.address) || '—'),
    stat('wifi.router', AMBER, '网关', (d.ipv4 && d.ipv4.gateway) || '—'),
    stat('server.rack', PURPLE, 'DNS', (d.dnsServers && d.dnsServers[0]) || '—')
  ], { gap: 4 })], { padding: [7, 10, 7, 10] });

  const C_ = { name: 72, ping: 44, web: 44, jit: 44, fail: 32, at: 38 };
  const hdrRow = row([
    { type: 'stack', direction: 'row', width: C_.name, children: [T('线路', F(9), DIM, { minScale: 1 }), sp()] },
    rc('延迟', C_.ping, DIM, 'regular'), rc('Web', C_.web, DIM, 'regular'), rc('抖动', C_.jit, DIM, 'regular'), rc('失败', C_.fail, DIM, 'regular'), rc('更新', C_.at, DIM, 'regular')
  ], { gap: 3 });
  const tRows = LINES.map(function (l) {
    const x = st[l.key];
    const pc = latColor(x.ping == null ? 9999 : x.ping);
    return row([
      lc(l, C_.name),
      rc(msTxt(x.ping), C_.ping, pc, 'bold'),
      rc(msTxt(x.web), C_.web, DIM, 'medium'),
      rc(x.jitter == null ? '待累计' : x.jitter + ' ms', C_.jit, DIM, 'medium'),
      rc(x.n ? x.fails + '/' + x.n : '—', C_.fail, x.fails ? RED : DIM, 'medium'),
      rc(hhmm2(x.at), C_.at, DIM, 'medium')
    ], { gap: 3 });
  });

  return Object.assign(bg, { padding: 10, gap: 6, children: [
    head,
    devCard,
    card([chartBlock(samples, 262, 100, maxY)], { padding: [8, 8, 6, 8] }),
    card([hdrRow].concat(tRows), { gap: 5, padding: [7, 10, 7, 10] })
  ] });
}

// ===========================================================================
// 总入口：cron → 后台采样；脚本名含 trend → 走势小组件；其余 → 雷达小组件
// ===========================================================================
export default async function (ctx) {
  const env = ctx.env || {};
  if (ctx.cron) { await sampleLines(ctx, env); return; }
  const name = (ctx.script && ctx.script.name) || '';
  if (/trend|走势/i.test(name)) return trendWidget(ctx, env);
  return radarWidget(ctx);
}
