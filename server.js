'use strict';

/**
 * 校讯通 · 本地工作台服务端
 * 零第三方依赖，只用 Node 内置模块。
 * 启动：node server.js    访问：http://localhost:3210
 */

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const connect = require('./connect-api');
const ingest = require('./connect-ingest');
const { createAccounts } = require('./connect-accounts');

const PORT = Number(process.env.PORT) || 3210;
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'activities.json');
const RAW_DIR = path.join(DATA_DIR, 'raw');
const PROFILE_FILE = path.join(DATA_DIR, 'profile.json');

fs.mkdirSync(RAW_DIR, { recursive: true });
if (!fs.existsSync(DATA_FILE)) {
  fs.writeFileSync(DATA_FILE, JSON.stringify({ activities: [] }, null, 2), 'utf8');
}

/* ------------------------------ 模型配置读取 ------------------------------ */

const CONFIG_FILE = path.join(__dirname, 'config.json');
const PENDING_DIR = path.join(DATA_DIR, 'pending');
fs.mkdirSync(PENDING_DIR, { recursive: true });
const accounts = createAccounts(process.env.CAMPUS_ACCOUNTS_DB || path.join(DATA_DIR, 'accounts.sqlite3'));

let FILE_CONFIG = {};
try {
  FILE_CONFIG = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
} catch {
  FILE_CONFIG = {};
}

/** 环境变量优先于 config.json，方便临时覆盖 */
function llmConfig() {
  let c = {};
  try {
    c = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8').replace(/^\uFEFF/, '')).llm || {};
  } catch {
    c = {};
  }
  return {
    apiKey: String(process.env.LLM_API_KEY || c.apiKey || '').trim(),
    baseUrl: String(process.env.LLM_BASE_URL || c.baseUrl || 'https://api.deepseek.com/v1').trim(),
    model: String(process.env.LLM_MODEL || c.model || 'deepseek-flash').trim(),
  };
}

/** 有 key 且不是占位符才算就绪 */
function llmReady() {
  const { apiKey } = llmConfig();
  if (!apiKey) return false;
  if (/^(sk-)?x{4,}$/i.test(apiKey)) return false;
  if (/your|placeholder|填|这里/i.test(apiKey)) return false;
  return apiKey.length >= 16;
}

/* ---------------------------------- 工具 ---------------------------------- */

const pad2 = (n) => String(n).padStart(2, '0');

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function daysBetween(fromDateStr, toDateStr) {
  const a = new Date(fromDateStr + 'T00:00');
  const b = new Date(toDateStr + 'T00:00');
  return Math.round((b - a) / 86400000);
}

function readDB() {
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const db = JSON.parse(raw);
    if (!Array.isArray(db.activities)) db.activities = [];
    return db;
  } catch {
    return { activities: [] };
  }
}

function writeDB(db) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2), 'utf8');
}

/* ------------------------------- 个人档案 -------------------------------- */

function readProfile() {
  try {
    const p = JSON.parse(fs.readFileSync(PROFILE_FILE, 'utf8'));
    return p && typeof p === 'object' ? p : {};
  } catch {
    return {};
  }
}

function normalizeProfile(body) {
  const arr = (v, max) =>
    Array.isArray(v) ? v.slice(0, max).map((x) => String(x).slice(0, 30)) : [];
  const str = (v, max) => String(v || '').trim().slice(0, max);

  return {
    grade: str(body.grade, 20),
    college: str(body.college, 40),
    major: str(body.major, 40),
    interests: arr(body.interests, 20),
    career: arr(body.career, 10),
    activityTypes: arr(body.activityTypes, 10),
    preferences: arr(body.preferences, 10),
    personality: str(body.personality, 500),
    onlyMajor: !!body.onlyMajor,
    extraFocus: str(body.extraFocus, 200),
    aiInsight: body.aiInsight && typeof body.aiInsight === 'object' ? body.aiInsight : undefined,
    updatedAt: new Date().toISOString(),
  };
}

/** 调用模型分析性格与团队角色 */
async function analyzeProfile(p) {
  const { apiKey, baseUrl, model } = llmConfig();

  const sys = '你是大学生发展顾问。根据学生档案给出简短、具体、可执行的判断，不要空话套话。只输出 JSON。';
  const user =
    `学生档案：\n` +
    `年级：${p.grade || '未填'}\n` +
    `学院：${p.college || '未填'}\n` +
    `专业：${p.major || '未填'}\n` +
    `兴趣：${(p.interests || []).join('、') || '未填'}\n` +
    `职业方向：${(p.career || []).join('、') || '未填'}\n` +
    `想参与的活动类型：${(p.activityTypes || []).join('、') || '未填'}\n` +
    `活动偏好：${(p.preferences || []).join('、') || '未填'}\n` +
    `自我描述：${p.personality || '未填'}\n\n` +
    `输出 JSON，格式：\n` +
    `{"personality":"性格特征，两句话以内","teamRole":"在团队里最适合的位置","suitableFormat":"更适合个人还是团队项目，一句话理由","suggestions":["建议1","建议2","建议3"]}`;

  const res = await fetch(baseUrl.replace(/\/+$/, '') + '/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: sys },
        { role: 'user', content: user },
      ],
      temperature: 0.4,
      response_format: { type: 'json_object' },
    }),
    signal: AbortSignal.timeout(60000),
  });

  if (!res.ok) throw new Error('模型接口 HTTP ' + res.status);

  const data = await res.json();
  const content = data.choices && data.choices[0] && data.choices[0].message
    ? data.choices[0].message.content
    : '';
  if (!content) throw new Error('模型未返回内容');

  return parseJSONLoose(content);
}

/* -------------------------------- 状态计算 -------------------------------- */

function computeStatus(a) {
  const now = new Date();
  const today = todayISO();

  // 源数据自带报名状态时，优先采信
  if (a.regStatus === 'closed') return '已截止';
  if (a.regStatus === 'expired') return '已结束';

  if (a.deadline) {
    const dl = String(a.deadline).slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(dl)) {
      if (dl < today) return '已截止';
      if (daysBetween(today, dl) <= 3) return '即将截止';
    }
  }
  if (a.start) {
    const endStr = a.end || a.start;
    const endDate = new Date(endStr);
    if (!isNaN(endDate) && endDate < now) return '已结束';
  }
  return '可报名';
}

function decorate(a) {
  return { ...a, status: computeStatus(a) };
}

/* -------------------------------- 抓公众号 -------------------------------- */

const WX_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 ' +
  '(KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.40(0x18002824) NetType/WIFI Language/zh_CN';

function htmlToText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|section|li|h[1-6]|tr|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&ldquo;|&rdquo;/g, '"')
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** 抓取一篇公众号文章，返回 { title, account, publishTime, text } */
async function fetchArticle(url) {
  if (!/^https?:\/\//i.test(url)) throw new Error('链接格式不对，要以 http 开头');

  const res = await fetch(url, {
    headers: {
      'User-Agent': WX_UA,
      'Accept-Language': 'zh-CN,zh;q=0.9',
    },
    redirect: 'follow',
  });

  if (!res.ok) throw new Error(`抓取失败，HTTP ${res.status}`);

  const html = await res.text();

  if (/该内容已被发布者删除|此内容因违规无法查看|内容已删除/i.test(html)) {
    throw new Error('这篇文章已被删除或无法查看，请改为粘贴正文');
  }
  if (/环境异常|访问过于频繁|verify/i.test(html) && !/js_content/i.test(html)) {
    throw new Error('被微信拦截了（环境异常），请改为粘贴正文');
  }

  let title = '';
  let account = '';
  let publishDate = '';

  const mTitle =
    html.match(/<h1[^>]*id="activity-name"[^>]*>([\s\S]*?)<\/h1>/i) ||
    html.match(/<meta[^>]*property="og:title"[^>]*content="([^"]*)"/i) ||
    html.match(/<h1[^>]*class="rich_media_title"[^>]*>([\s\S]*?)<\/h1>/i);
  if (mTitle) title = htmlToText(mTitle[1]).replace(/\s+/g, ' ').trim();

  const mAcc =
    html.match(/var nickname\s*=\s*"([^"]*)"/) ||
    html.match(/<a[^>]*id="js_name"[^>]*>([\s\S]*?)<\/a>/i);
  if (mAcc) account = htmlToText(mAcc[1]).trim();

  const mCt = html.match(/var ct\s*=\s*"(\d{9,11})"/);
  if (mCt) {
    const d = new Date(Number(mCt[1]) * 1000);
    publishDate = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  // 正文区块：从 js_content 开始，到工具条之前
  let bodyHtml = '';
  const startIdx = html.search(/id="js_content"/);
  if (startIdx > -1) {
    const tailMarker = html.slice(startIdx).search(/rich_media_area_extra|js_article_bottom_bar|rich_media_tool/i);
    bodyHtml = tailMarker > -1 ? html.slice(startIdx, startIdx + tailMarker) : html.slice(startIdx);
  }
  const text = bodyHtml ? htmlToText(bodyHtml) : '';

  if (!text || text.length < 20) {
    throw new Error('没抓到正文（可能是图片版或需要验证）。请改为直接粘贴正文文字');
  }

  return { title, account, publishDate, text };
}

/* -------------------------------- 字段抽取 -------------------------------- */

const CATEGORY_RULES = [
  ['创新创业', /创新创业|创新大赛|创业大赛|大创|项目孵化|挑战杯|互联网\+|创青春/],
  ['学科竞赛', /学科竞赛|竞赛|大赛|比赛|挑战赛|选拔赛|赛项|锦标赛|联赛/],
  ['讲座沙龙', /讲座|报告会|沙龙|讲坛|论坛|分享会|校友说|学术报告/],
  ['培训训练营', /培训|训练营|工作坊|研修|集训|课程班|训练班/],
  ['志愿服务', /志愿|义工|公益|社会实践|三下乡|支教/],
  ['职业发展', /招聘|宣讲|实习|就业|双选会|求职|生涯|职业规划/],
  ['科研项目', /科研|课题|实验室开放|学术|论文|专利/],
  ['文体活动', /社团|文体|晚会|演出|运动会|音乐会|展览|书画|摄影|朗诵|歌唱/],
];

const PLACE_HINT =
  /(教学楼|实验楼|实训楼|图书馆|报告厅|会议室|会议厅|体育馆|运动场|田径场|足球场|篮球场|食堂|活动中心|礼堂|大礼堂|教室|众创空间|创业基地|广场|驿站|书院|[A-Za-z]?\d{1,2}栋|[A-Za-z]?\d{1,3}室)/;

/** 找出文本里所有日期，返回 [{index, end, raw, y, mo, d}] */
function findDates(text) {
  const found = [];

  // 落在同一片文字上的多个匹配视为同一个日期，保留信息最全的那个（带年份优先）
  const add = (index, raw, y, mo, d) => {
    const M = Number(mo);
    const D = Number(d);
    if (!(M >= 1 && M <= 12) || !(D >= 1 && D <= 31)) return;

    const start = index;
    const end = index + raw.length;
    const item = { index: start, end, raw, y: y ? String(y) : '', mo: M, d: D };

    for (let i = 0; i < found.length; i++) {
      const r = found[i];
      const overlap = Math.min(end, r.end) - Math.max(start, r.index);
      if (overlap > 0) {
        const better = raw.length > r.raw.length || (!r.y && y);
        if (better) found[i] = item;
        return;
      }
    }
    found.push(item);
  };

  let m;
  const re1 = /(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]?/g;
  while ((m = re1.exec(text))) add(m.index, m[0], m[1], m[2], m[3]);

  const re2 = /(\d{4})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{1,2})/g;
  while ((m = re2.exec(text))) add(m.index, m[0], m[1], m[2], m[3]);

  const re3 = /(?<!\d)(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]/g;
  while ((m = re3.exec(text))) add(m.index, m[0], '', m[1], m[2]);

  return found.sort((a, b) => a.index - b.index);
}

function toISODate(d, fallbackYear) {
  const now = new Date();
  let year = d.y ? Number(d.y) : fallbackYear || now.getFullYear();
  if (!d.y) {
    const curMonth = now.getMonth() + 1;
    if (d.mo < curMonth - 5) year = now.getFullYear() + 1;
  }
  return `${year}-${pad2(d.mo)}-${pad2(d.d)}`;
}

/** 找时间点，返回 "HH:MM" */
function findFirstTime(text) {
  let m = text.match(/(?:上午|早上|早晨)\s*(\d{1,2})\s*[:：点时]/);
  if (m) return `${pad2(Math.min(Number(m[1]), 12))}:00`;

  m = text.match(/(?:下午|傍晚)\s*(\d{1,2})\s*[:：点时]/);
  if (m) {
    let h = Number(m[1]);
    if (h < 12) h += 12;
    return `${pad2(h)}:00`;
  }

  m = text.match(/晚上\s*(\d{1,2})\s*[:：点时]/);
  if (m) {
    let h = Number(m[1]);
    if (h < 12) h += 12;
    return `${pad2(h)}:00`;
  }

  m = text.match(/(\d{1,2})\s*[:：]\s*(\d{2})/);
  if (m) {
    const h = Number(m[1]);
    if (h >= 0 && h <= 23) return `${pad2(h)}:${m[2]}`;
  }

  m = text.match(/(\d{1,2})\s*点\s*(?:半|(\d{1,2})\s*分)?/);
  if (m) {
    const h = Number(m[1]);
    if (h >= 0 && h <= 23) return `${pad2(h)}:${m[2] ? pad2(Number(m[2])) : '00'}`;
  }

  return '';
}

function cleanField(s) {
  return String(s || '')
    .replace(/^[\s:：\-—]+/, '')
    .replace(/[\s《》]+$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, 120);
}

function extractActivity(text, meta = {}) {
  const flat = String(text || '').replace(/\r/g, '').replace(/[ \t]+/g, ' ');
  const result = {
    title: meta.title || '',
    category: '其他',
    start: '',
    end: '',
    deadline: '',
    location: '',
    audience: '',
    signup: '',
        sourceUrl: meta.sourceUrl || '',
    sourceName: meta.account || '',
  };

  // 1. 类型
  for (const [name, re] of CATEGORY_RULES) {
    if (re.test(flat)) {
      result.category = name;
      break;
    }
  }

  // 2. 日期：先定位「截止」，剩下的作为活动时间
  const dates = findDates(flat);
  const datesOnly = dates.filter((d) => !d.y || /^\d{4}/.test(d.raw) || !/\d{4}/.test(d.raw));

  const dlMatch = flat.match(
    /(?:报名截止|截止时间|截止日期|报名截止时间|报名时间|截至|截\s*止|截止至|报名于)[^\n。；;]{0,12}/
  );
  const dlPos = dlMatch ? dlMatch.index : -1;

  const deadlineDate = dlPos >= 0 ? datesOnly.find((d) => d.index >= dlPos - 5) : null;
  if (deadlineDate) result.deadline = toISODate(deadlineDate);

  const activityDates = datesOnly.filter((d) => d !== deadlineDate);

  if (activityDates.length) {
    const first = activityDates[0];
    const startDate = toISODate(first);

    const nearFirst = flat.slice(Math.max(0, first.index - 20), first.index + first.raw.length + 40);
    const time = findFirstTime(nearFirst) || findFirstTime(flat.slice(0, 400));
    result.start = startDate + 'T' + (time || '09:00');

    // 跨天：取下一个不同日期作为结束日
    const second = activityDates.find((d) => toISODate(d) !== startDate);
    if (second) {
      const t2 = findFirstTime(flat.slice(second.index, second.index + 60));
      result.end = toISODate(second) + 'T' + (t2 || '18:00');
    } else {
      // 单日活动：识别 "14:30—17:00" 这类时间段
      const range = flat.match(/(\d{1,2})\s*[:：]\s*(\d{2})\s*[-—~～至到]\s*(\d{1,2})\s*[:：]\s*(\d{2})/);
      if (range) {
        const eh = Number(range[3]);
        if (eh >= 0 && eh <= 23) result.end = startDate + 'T' + pad2(eh) + ':' + range[4];
      }
    }
  }

  // 3. 地点
  let loc =
    flat.match(
      /(?:活动地点|比赛地点|举办地点|会议地点|活动场地|签到地点|地\s*点|地\s*址|场\s*地|地\s*点)\s*[:：]\s*([^\n。；;，,]{2,40})/
    ) ||
    flat.match(
      /(?:在|于)\s*([^\n。；;，,]{2,28}(?:楼|室|厅|馆|场|中心|广场|校区|书院|驿站|堂))\s*(?:举行|举办|召开|开展|进行|签到|集合)/
    );
  if (loc) result.location = cleanField(loc[1]);

  if (!result.location) {
    const hint = flat.match(PLACE_HINT);
    if (hint) {
      const around = flat.slice(Math.max(0, hint.index - 22), hint.index + 28);
      const sentence = around.split(/[，。；;\n]/).find((s) => s.includes(hint[0]));
      if (sentence) result.location = cleanField(sentence);
    }
  }

  // 4. 报名对象
  let aud = flat.match(
    /(?:面向对象|参与对象|参加对象|报名对象|参赛对象|招募对象|招收对象|活动对象|面向人群)\s*[:：]?\s*([^\n。；;]{2,50})/
  );
  if (aud) result.audience = cleanField(aud[1]);
  if (!result.audience) {
    const who = flat.match(/(全体在校生|全体学生|全校学生|在校本科生|本科生|研究生|大一|大二|大三|大四|202\d级)/);
    if (who) result.audience = who[1];
  }

  // 5. 报名方式
  let sign = flat.match(
    /(?:报名方式|报名入口|报名链接|参与方式|参加方式|报名渠道|投递方式|提交方式|报名二维码)\s*[:：]?\s*([^\n。；;]{2,70})/
  );
  if (sign) result.signup = cleanField(sign[1]);
  const urlInText = flat.match(/https?:\/\/[^\s"'<>）)】]+/);
  if (urlInText && (!result.signup || result.signup.length < 4)) result.signup = urlInText[0];

  return result;
}

/* -------------------------------- 模型抽取 -------------------------------- */

const ALL_CATEGORIES = [
  '学科竞赛', '创新创业', '讲座沙龙', '培训训练营',
  '志愿服务', '职业发展', '科研项目', '文体活动', '其他',
];

const LLM_SYSTEM_PROMPT = `你是校园活动信息抽取器。从一篇微信公众号推文中，抽取其中提到的所有校园活动（讲座、竞赛、培训、志愿服务、招聘宣讲、文体活动等），输出结构化字段。

只输出 JSON，不要任何解释文字。格式：
{"activities":[{"title":"","category":"","start":"","end":"","deadline":"","location":"","audience":"","signup":"","summary":""}]}

字段规则：
- title：具体活动名称。注意推文标题常是"时间有变""请更新""报名开启""来啦"这类提示语，那不是活动名，必须去正文找真正的活动名。
- category：只能取以下之一：学科竞赛、创新创业、讲座沙龙、培训训练营、志愿服务、职业发展、科研项目、文体活动、其他
- start / end：格式 YYYY-MM-DDTHH:mm。跨天活动起止填不同日期。只有日期没写时间的，start 填当天 09:00，end 填当天 18:00。
- deadline：格式 YYYY-MM-DD。只在原文明确写了报名截止/截止时间时才填，否则留空。
- location：具体地点。线上直播写"线上"。原文没写就留空。
- audience：原文明确写出的面向对象（年级、专业、学院、身份）。
- signup：报名方式、投递邮箱、报名链接、扫码方式等关键信息，照原文写。
- summary：一句话概括，不超过 40 字。

硬性要求：
1. 一篇推文可能包含多个独立活动，必须全部列出，绝不能合并成一个。
2. 所有日期按今天（{today}）推算年份，跨年活动自行判断。
3. 原文没有的信息一律留空字符串，绝对不要编造地点、时间、对象、联系方式。
4. 不要因为正文出现"大一""大赛"等词就判定对象或类型，必须结合上下文判断它是不是本条活动的属性。
5. 如果这篇文章根本不是"可以报名参加的活动"，而只是结果公布、名单公示、成绩公告、获奖通报、新闻回顾，就返回 {"activities":[]}，不要硬凑。`;

/** 宽松解析：模型可能带 ```json 包裹或前后废话 */
function parseJSONLoose(s) {
  const t = String(s || '').trim();
  if (!t) throw new Error('模型返回空内容');

  const tryParse = (str) => {
    try { return JSON.parse(str); } catch { return null; }
  };

  const direct = tryParse(t);
  if (direct) return direct;

  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) {
    const v = tryParse(fence[1].trim());
    if (v) return v;
  }

  const ao = t.indexOf('{'), bo = t.lastIndexOf('}');
  if (ao > -1 && bo > ao) {
    const v = tryParse(t.slice(ao, bo + 1));
    if (v) return v;
  }

  const aa = t.indexOf('['), ba = t.lastIndexOf(']');
  if (aa > -1 && ba > aa) {
    const v = tryParse(t.slice(aa, ba + 1));
    if (v) return v;
  }

  throw new Error('模型返回的不是合法 JSON');
}

function normDateTime(v) {
  const s = String(v || '').trim().replace(/[/]/g, '-');
  const m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{1,2}):(\d{2}))?/);
  if (!m) return '';
  const date = `${m[1]}-${pad2(m[2])}-${pad2(m[3])}`;
  if (m[4] === undefined) return date + 'T09:00';
  const h = Number(m[4]);
  if (!(h >= 0 && h <= 23)) return date + 'T09:00';
  return `${date}T${pad2(h)}:${m[5]}`;
}

function normDateOnly(v) {
  const s = String(v || '').trim().replace(/[/]/g, '-');
  const m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!m) return '';
  return `${m[1]}-${pad2(m[2])}-${pad2(m[3])}`;
}

function normalizeActivity(a, meta) {
  if (!a || typeof a !== 'object') return null;
  const title = cleanField(a.title).replace(/\s+/g, ' ').slice(0, 80);
  if (!title) return null;

  const category = ALL_CATEGORIES.includes(String(a.category || '').trim())
    ? String(a.category).trim()
    : '其他';

  return {
    title,
    category,
    start: normDateTime(a.start),
    end: normDateTime(a.end),
    deadline: normDateOnly(a.deadline),
    location: cleanField(a.location),
    audience: cleanField(a.audience),
    signup: cleanField(a.signup),
    note: cleanField(a.summary),
    sourceUrl: meta.sourceUrl || '',
    sourceName: meta.account || '',
  };
}

/** 调用模型抽取，返回活动数组。失败抛错，由调用方决定是否回退规则法。 */
async function extractWithLLM(text, meta) {
  const { apiKey, baseUrl, model } = llmConfig();
  const today = todayISO();

  const body = {
    model,
    messages: [
      { role: 'system', content: LLM_SYSTEM_PROMPT.replace('{today}', today) },
      {
        role: 'user',
        content:
          `推文标题：${meta.title || '(未提供)'}\n` +
          `公众号：${meta.account || '(未提供)'}\n` +
          `原文链接：${meta.sourceUrl || '(未提供)'}\n\n` +
          `正文：\n${String(text).slice(0, 14000)}`,
      },
    ],
    temperature: 0.1,
  };

  const callOnce = async (withJsonMode) => {
    const payload = withJsonMode ? { ...body, response_format: { type: 'json_object' } } : body;
    const res = await fetch(baseUrl.replace(/\/+$/, '') + '/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(90000),
    });

    if (!res.ok) {
      const errText = (await res.text()).slice(0, 300);
      const err = new Error(`模型接口返回 HTTP ${res.status}：${errText}`);
      err.status = res.status;
      throw err;
    }
    return res.json();
  };

  let data;
  try {
    data = await callOnce(true);
  } catch (e) {
    // 部分厂商不支持 json_object 模式，去掉参数再试一次
    if (e.status === 400) {
      data = await callOnce(false);
    } else {
      throw e;
    }
  }

  const content = data && data.choices && data.choices[0] && data.choices[0].message
    ? data.choices[0].message.content
    : '';
  if (!content) throw new Error('模型没有返回内容');

  const parsed = parseJSONLoose(content);
  let list = Array.isArray(parsed)
    ? parsed
    : (parsed.activities || parsed.items || parsed.list || parsed.data || []);

  if (!Array.isArray(list)) throw new Error('模型返回结构不对');
  if (!list.length) throw new Error('模型没识别出任何活动');

  return list.map((a) => normalizeActivity(a, meta)).filter(Boolean);
}

function fallbackTitle(text) {
  const firstLine = String(text || '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
    .find((s) => s.length >= 4 && !/^id=/.test(s));
  return (firstLine || '未命名活动').slice(0, 40);
}

/* ------------------------------ 官网自动采集 ------------------------------ */

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

const syncState = {
  running: false,
  lastAt: '',
  lastResults: [],
  lastError: '',
};

function listSources() {
  const s = FILE_CONFIG.sources;
  if (!Array.isArray(s)) return [];
  return s.map((x) => ({
    id: x.id || '',
    name: x.name || x.id || '未命名源',
    listUrl: x.listUrl || '',
    baseUrl: x.baseUrl || '',
    enabled: x.enabled !== false,
    maxAgeDays: Number(x.maxAgeDays) || 365,
  }));
}

async function fetchHtml(url, timeoutMs) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': BROWSER_UA,
      'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
      Accept: 'text/html,application/xhtml+xml',
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs || 30000),
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.text();
}

/**
 * 解析这类校园 CMS 的列表页。
 * 文章链接形如 /2026/1202/c839a196850/page.htm，日期可从路径取。
 */
function parseListPage(html, baseUrl, maxAgeDays) {
  const items = [];
  const cutoff = Date.now() - (Number(maxAgeDays) || 365) * 86400000;
  const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let m;

  while ((m = re.exec(html))) {
    const attrs = m[1];
    const href = (attrs.match(/href=['"]([^'"]+)['"]/i) || [])[1] || '';
    if (!/\/\d{4}\/\d{4}\/c\d+a\d+\/page\.htm/.test(href)) continue;

    const tAttr = (attrs.match(/title=['"]([^'"]*)['"]/i) || [])[1] || '';
    const tTxt = m[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    const title = (tAttr || tTxt).trim();
    if (!title || title.length < 4 || title.length > 200) continue;

    const dm = href.match(/\/(\d{4})\/(\d{2})(\d{2})\//);
    const date = dm ? `${dm[1]}-${dm[2]}-${dm[3]}` : '';
    if (date) {
      const ts = new Date(date + 'T00:00').getTime();
      if (ts < cutoff) continue;
      if (ts > Date.now() + 86400000) continue;
    }

    let url = href;
    if (!/^https?:/i.test(url)) {
      url = String(baseUrl || '').replace(/\/+$/, '') + (url.startsWith('/') ? url : '/' + url);
    }
    items.push({ title, url, date });
  }

  const seen = new Set();
  return items.filter((it) => {
    if (seen.has(it.url)) return false;
    seen.add(it.url);
    return true;
  });
}

/** 抽取文章正文。返回 { text, isPdf } */
function extractArticleText(html) {
  const m = html.match(
    /<div[^>]*class=['"][^'"]*wp_articlecontent[^'"]*['"][^>]*>([\s\S]*)/i
  );
  if (!m) return { text: '', isPdf: false };

  let seg = m[1];
  const stop = seg.search(/<div class="footer"|<div frag="窗口|<\/body>/i);
  if (stop > -1) seg = seg.slice(0, stop);

  const isPdf = /wp_pdf_player|\.pdf/i.test(seg);
  return { text: htmlToText(seg), isPdf };
}

/** 从标题里猜类型（正文抓不到时的兜底） */
function guessCategory(title) {
  for (const [name, re] of CATEGORY_RULES) {
    if (re.test(title)) return name;
  }
  return '其他';
}

/** 判断标题是不是"非活动类"（结果公示、成绩公告、榜单等，不是可报名的活动） */
function looksLikeNonActivity(title) {
  return /(结果|公示|成绩|榜单|表彰|录用|录取|获奖名单)/.test(title);
}

async function syncOneSource(source, limit) {
  const out = {
    id: source.id,
    name: source.name,
    listed: 0,
    added: 0,
    skipped: 0,
    failed: 0,
    items: [],
    error: '',
  };

  try {
    const listHtml = await fetchHtml(source.listUrl);
    let items = parseListPage(listHtml, source.baseUrl, source.maxAgeDays);
    out.listed = items.length;

    const knownUrls = new Set(
      readDB().activities.map((a) => a.sourceUrl).filter(Boolean)
    );

    items = items.filter((it) => !knownUrls.has(it.url));
    out.skipped = out.listed - items.length;

    // 标题级噪音过滤：结果公示、名单公布这类不是可报名的活动
    const beforeNoise = items.length;
    items = items.filter((it) => !looksLikeNonActivity(it.title));
    out.skipped += beforeNoise - items.length;

    if (limit && items.length > limit) items = items.slice(0, limit);

    for (const it of items) {
      let articleText = '';
      let isPdf = false;
      let notice = '';

      try {
        const artHtml = await fetchHtml(it.url);
        const r = extractArticleText(artHtml);
        articleText = r.text;
        isPdf = r.isPdf;
        if (isPdf) notice = '正文为PDF附件';
        else if (articleText.length < 50) notice = '正文内容太少';
      } catch (e) {
        notice = '正文抓取失败(' + e.message + ')';
      }

      let drafts = [];

      if (articleText && articleText.length > 40 && llmReady()) {
        try {
          drafts = await extractWithLLM(
            [it.title, articleText].join('\n\n'),
            { title: it.title, account: source.name, sourceUrl: it.url }
          );
        } catch (e) {
          notice = notice ? notice + '；' + e.message : e.message;
        }
      }

      if (!drafts.length) {
        drafts = [{
          title: it.title.slice(0, 80),
          category: guessCategory(it.title),
          start: it.date ? it.date + 'T09:00' : '',
          end: '',
          deadline: '',
          location: '',
          audience: '',
          signup: '',
          note: '',
          sourceUrl: it.url,
          sourceName: source.name,
        }];
        notice = notice || '规则兜底，信息不全';
      }

      const db = readDB();
      const now = new Date().toISOString();

      for (const d of drafts) {
        db.activities.push({
          ...d,
          id: crypto.randomUUID(),
          note: [d.note, notice].filter(Boolean).join('｜'),
          createdAt: now,
          updatedAt: now,
          auto: true,
        });
        out.added++;
      }
      writeDB(db);

      out.items.push({ title: it.title.slice(0, 40), count: drafts.length });
    }
  } catch (e) {
    out.error = e.message;
    out.failed++;
  }

  return out;
}

async function syncAll(options = {}) {
  if (syncState.running) {
    return { busy: true, running: true, lastAt: syncState.lastAt, results: syncState.lastResults };
  }

  const enabled = listSources().filter((s) => s.enabled);
  if (!enabled.length) {
    return { busy: false, running: false, lastAt: syncState.lastAt, results: [], message: '没有启用的数据源' };
  }

  syncState.running = true;
  syncState.lastError = '';

  const limit = Number(options.limit) || Number(FILE_CONFIG.sync && FILE_CONFIG.sync.maxPerRun) || 12;
  const results = [];

  try {
    for (const s of enabled) {
      results.push(await syncOneSource(s, limit));
    }
  } catch (e) {
    syncState.lastError = e.message;
  } finally {
    syncState.running = false;
    syncState.lastAt = new Date().toISOString();
    syncState.lastResults = results;
  }

  return { busy: false, running: false, lastAt: syncState.lastAt, results };
}

function startSyncSchedule() {
  const cfg = FILE_CONFIG.sync || {};
  const hours = Number(cfg.intervalHours) || 6;
  const intervalMs = Math.max(hours, 1) * 3600 * 1000;

  const timer = setInterval(() => {
    if (!syncState.running) syncAll().catch(() => {});
  }, intervalMs);
  if (timer.unref) timer.unref();

  if (cfg.autoOnStart !== false) {
    const t = setTimeout(() => {
      const last = syncState.lastAt ? new Date(syncState.lastAt).getTime() : 0;
      if (Date.now() - last > intervalMs) {
        syncAll().catch(() => {});
      }
    }, 8000);
    if (t.unref) t.unref();
  }
}

/** 根据档案给活动列表打分并写推荐理由 */
async function recommendActivities(p, list, disliked) {
  const { apiKey, baseUrl, model } = llmConfig();

  const profileText =
    `年级：${p.grade || '未填'}；学院：${p.college || '未填'}；专业：${p.major || '未填'}\n` +
    `兴趣：${(p.interests || []).join('、') || '未填'}\n` +
    `职业方向：${(p.career || []).join('、') || '未填'}\n` +
    `想参与的活动类型：${(p.activityTypes || []).join('、') || '未填'}\n` +
    `活动偏好：${(p.preferences || []).join('、') || '未填'}\n` +
    `性格与团队位置：${p.personality || '未填'}\n` +
    (p.onlyMajor ? '只看本专业相关的信息\n' : `还想关注：${p.extraFocus || '无'}\n`);

  const dislikeText = (disliked && disliked.length)
    ? '\n该学生已明确标记"不感兴趣"的活动（同类内容不要再推荐，直接给低分）：\n' +
      disliked.slice(0, 15).map((a) => `- ${a.title}（${a.category || '其他'}）`).join('\n') + '\n'
    : '';

  const items = list.map((a) => ({
    id: a.id,
    title: a.title,
    category: a.category,
    start: a.start,
    deadline: a.deadline,
    location: a.location,
    audience: a.audience,
    summary: a.note || '',
    status: a.status,
  }));

  const sys = '你是校园活动推荐助手。根据学生档案为每个活动打分并写推荐理由。只输出 JSON，不要任何解释。';

  const user =
    `学生档案：\n${profileText}${dislikeText}\n` +
    `活动列表（JSON）：\n${JSON.stringify(items)}\n\n` +
    `任务：为每个活动给出 0-100 的匹配分和一句推荐理由（不超过 30 字）。\n` +
    `输出格式：{"items":[{"id":"活动id","score":85,"reason":"理由"}]}\n` +
    `规则：\n` +
    `1. 分数依据：兴趣是否相关、是否符合职业方向、是否属于想参与的活动类型、线上/线下与个人/团队偏好\n` +
    `2. 理由要具体，说清"为什么适合这个人"，禁止"很有意义""值得参加""能提升自己"这类空话\n` +
    `3. 明显不相关的给低分，理由可以直说"跟你的方向关联不大"\n` +
    `4. 已结束或已截止的，score 给 0，reason 写"已结束"\n` +
    `5. 必须为列表里每一个 id 都返回一条，不能漏\n` +
    `6. 【硬规则】报名条件必须严格核对：如果活动的 audience 字段明确限定了年级、专业、学院或身份（例如"限大三""仅限计算机学院""2027届毕业生"），而该学生不满足，score 直接给 0，reason 写"不符合报名条件：具体限制"。不要因为是同类活动就放水。\n` +
    `7. 【硬规则】跟上面"不感兴趣"列表同类或主题相近的，score 不超过 20。`;

  const res = await fetch(baseUrl.replace(/\/+$/, '') + '/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: sys },
        { role: 'user', content: user },
      ],
      temperature: 0.3,
      response_format: { type: 'json_object' },
    }),
    signal: AbortSignal.timeout(120000),
  });

  if (!res.ok) throw new Error('模型接口 HTTP ' + res.status);

  const data = await res.json();
  const content = data.choices && data.choices[0] && data.choices[0].message
    ? data.choices[0].message.content
    : '';
  if (!content) throw new Error('模型未返回内容');

  const parsed = parseJSONLoose(content);
  const arr = Array.isArray(parsed) ? parsed : (parsed.items || []);
  if (!Array.isArray(arr)) throw new Error('模型返回结构不对');
  return arr;
}

/* --------------------------------- HTTP --------------------------------- */

function sendJSON(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBody(req, maxBytes = 8 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let data = '';
    if (req.url.split('?')[0].endsWith('/growth')) req.setEncoding('utf8');
    req.on('data', (c) => {
      data += c;
      if (data.length > maxBytes) {
        reject(new Error('内容太大'));
        req.destroy();
      }
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function serveStatic(req, res, pathname) {
  let rel = pathname === '/' ? '/index.html' : pathname;
  const filePath = path.join(PUBLIC_DIR, path.normalize(rel).replace(/^(\.\.[/\\])+/, ''));

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const method = req.method || 'GET';

  try {
    if (pathname === '/api/connect/account' || pathname.startsWith('/api/connect/account/')) {
      return await accounts.handle(req, res, pathname, sendJSON, readBody);
    }
    if (pathname === '/api/connect/ingest/v1' && method === 'POST') {
      return await ingest.handle(req, res, sendJSON, readBody);
    }
    if (pathname === '/api/connect/activities' && method === 'GET') {
      try {
        return sendJSON(res, 200, {
          ...connect.getCatalog(),
          recommendationMode: llmReady() ? 'deepseek' : 'demo',
        });
      } catch {
        return sendJSON(res, 503, { error: '暂时无法读取官网活动库，请检查本地 SQLite 文件。' });
      }
    }
    if (pathname === '/api/connect/growth' && method === 'POST') {
      if (!llmReady()) return sendJSON(res, 503, { error: '尚未配置 AI 服务' });
      try {
        const input = JSON.parse(await readBody(req, 600000));
        return sendJSON(res, 200, await require('./connect-growth').analyze(input, llmConfig()));
      } catch {
        return sendJSON(res, 502, { error: 'AI 分析暂不可用' });
      }
    }
    if (pathname === '/api/connect/recommend' && method === 'POST') {
      const input = JSON.parse((await readBody(req)) || '{}');
      try {
        return sendJSON(res, 200, await connect.recommend(input, llmConfig(), llmReady()));
      } catch (error) {
        const status = /^DeepSeek HTTP (\d+)$/.exec(error.message || '')?.[1];
        return sendJSON(res, 502, {
          error: status
            ? 'DeepSeek 返回 ' + status + '，请检查本地配置或账户状态。'
            : 'DeepSeek 暂时无法生成可用的推荐，请稍后重试。',
        });
      }
    }
    /* ---- 解析（预览，不落库） ---- */
    if (pathname === '/api/parse' && method === 'POST') {
      const body = JSON.parse((await readBody(req)) || '{}');
      let text = String(body.text || '').trim();
      const meta = { sourceUrl: String(body.url || '').trim(), title: '', account: '' };

      if (meta.sourceUrl) {
        const art = await fetchArticle(meta.sourceUrl);
        meta.title = art.title;
        meta.account = art.account;
        text = [art.title, art.account, art.text].filter(Boolean).join('\n');
      }
      if (!text) return sendJSON(res, 400, { error: '没有内容可解析' });

      // 原文暂存，保存时归档到 data/raw
      let rawToken = '';
      if (text.length > 150) {
        const token = crypto.randomUUID();
        try {
          fs.writeFileSync(path.join(PENDING_DIR, token + '.txt'), text, 'utf8');
          rawToken = token;
        } catch {
          rawToken = '';
        }
      }

      let drafts = [];
      let usedMethod = 'rule';
      let warning = '';

      if (llmReady()) {
        try {
          drafts = await extractWithLLM(text, meta);
          usedMethod = 'llm';
        } catch (e) {
          warning = '模型抽取失败，已退回规则抽取：' + (e && e.message ? e.message : '未知错误');
        }
      }

      if (!drafts.length) {
        const r = extractActivity(text, meta);
        if (!r.title) r.title = fallbackTitle(text);
        drafts = [r];
        usedMethod = 'rule';
      }

      return sendJSON(res, 200, {
        ok: true,
        drafts,
        method: usedMethod,
        warning,
        rawToken,
        charCount: text.length,
        modelReady: llmReady(),
      });
    }

    /* ---- 个人档案 ---- */
    if (pathname === '/api/profile') {
      if (method === 'GET') {
        return sendJSON(res, 200, { profile: readProfile() });
      }
      if (method === 'PUT' || method === 'POST') {
        const body = JSON.parse((await readBody(req)) || '{}');
        const clean = normalizeProfile(body);
        fs.writeFileSync(PROFILE_FILE, JSON.stringify(clean, null, 2), 'utf8');
        return sendJSON(res, 200, { ok: true, profile: clean });
      }
    }

    /* ---- 模型分析性格 ---- */
    if (pathname === '/api/profile/analyze' && method === 'POST') {
      if (!llmReady()) {
        return sendJSON(res, 400, { error: 'config.json 里还没填模型密钥' });
      }
      const body = JSON.parse((await readBody(req)) || '{}');
      const p = normalizeProfile(body);
      if (!p.personality && !(p.interests || []).length) {
        return sendJSON(res, 400, { error: '先填一下兴趣或自我描述再分析' });
      }
      try {
        const ins = await analyzeProfile(p);
        return sendJSON(res, 200, {
          ok: true,
          insight: {
            personality: String(ins.personality || '').slice(0, 300),
            teamRole: String(ins.teamRole || '').slice(0, 200),
            suitableFormat: String(ins.suitableFormat || '').slice(0, 300),
            suggestions: Array.isArray(ins.suggestions)
              ? ins.suggestions.slice(0, 5).map((s) => String(s).slice(0, 200))
              : [],
            at: new Date().toISOString(),
          },
        });
      } catch (e) {
        return sendJSON(res, 500, { error: '分析失败：' + e.message });
      }
    }

    /* ---- 生成推荐理由 ---- */
    if (pathname === '/api/recommend' && method === 'POST') {
      if (!llmReady()) {
        return sendJSON(res, 400, { error: 'config.json 里还没填模型密钥' });
      }
      const p = readProfile();
      if (!p.grade && !p.major && !(p.interests || []).length) {
        return sendJSON(res, 400, { error: '先去「我的档案」填点东西' });
      }

      const db = readDB();
      const all = db.activities.map(decorate);
      const disliked = all.filter((a) => a.disliked);
      const pool = all.filter((a) => !a.disliked).slice(0, 30);

      if (!pool.length) {
        return sendJSON(res, 400, {
          error: disliked.length ? '剩下的活动都被你标记为不感兴趣了' : '库里没有活动可推荐',
        });
      }

      try {
        const rated = await recommendActivities(p, pool, disliked);
        const byId = new Map();
        for (const r of rated) {
          if (!r || !r.id) continue;
          byId.set(String(r.id), {
            score: Math.max(0, Math.min(100, Number(r.score) || 0)),
            reason: String(r.reason || '').slice(0, 100),
            at: new Date().toISOString(),
          });
        }

        let updated = 0;
        for (const a of db.activities) {
          const r = byId.get(a.id);
          if (r) {
            a.recommend = r;
            updated++;
          }
        }
        writeDB(db);

        return sendJSON(res, 200, { ok: true, updated, total: pool.length });
      } catch (e) {
        return sendJSON(res, 500, { error: '推荐失败：' + e.message });
      }
    }

    /* ---- 数据源状态 ---- */
    if (pathname === '/api/sources' && method === 'GET') {
      return sendJSON(res, 200, {
        sources: listSources(),
        running: syncState.running,
        lastAt: syncState.lastAt,
        lastResults: syncState.lastResults,
        lastError: syncState.lastError,
        intervalHours: Number(FILE_CONFIG.sync && FILE_CONFIG.sync.intervalHours) || 6,
        llmReady: llmReady(),
      });
    }

    /* ---- 立即抓取（后台跑，立即返回） ---- */
    if (pathname === '/api/sync' && method === 'POST') {
      if (syncState.running) {
        return sendJSON(res, 200, { ok: true, busy: true, message: '已经在抓了' });
      }
      syncAll({ limit: 8 }).catch(() => {});
      return sendJSON(res, 200, { ok: true, started: true });
    }

    /* ---- 列表 ---- */
    if (pathname === '/api/activities' && method === 'GET') {
      const db = readDB();
      const list = db.activities
        .map(decorate)
        .sort((a, b) => String(a.start || '9999').localeCompare(String(b.start || '9999')));
      const today = todayISO();
      const stats = {
        total: list.length,
        open: list.filter((a) => a.status === '可报名').length,
        soon: list.filter((a) => a.status === '即将截止').length,
        expired: list.filter((a) => a.status === '已截止').length,
        ended: list.filter((a) => a.status === '已结束').length,
        starred: list.filter((a) => a.starred).length,
        starredSoon: list.filter((a) => a.starred && a.status === '即将截止').length,
        disliked: list.filter((a) => a.disliked).length,
        thisWeek: list.filter((a) => {
          if (!a.start) return false;
          const d = String(a.start).slice(0, 10);
          const diff = daysBetween(today, d);
          return diff >= 0 && diff <= 7;
        }).length,
      };
      return sendJSON(res, 200, { activities: list, stats });
    }

    /* ---- 新增 ---- */
    if (pathname === '/api/activities' && method === 'POST') {
      const body = JSON.parse((await readBody(req)) || '{}');
      if (!body.title || !String(body.title).trim()) {
        return sendJSON(res, 400, { error: '活动名称不能为空' });
      }
      const db = readDB();
      const now = new Date().toISOString();
      const item = {
        id: crypto.randomUUID(),
        title: String(body.title).trim(),
        category: body.category || '其他',
        start: body.start || '',
        end: body.end || '',
        deadline: body.deadline || '',
        location: body.location || '',
        audience: body.audience || '',
        signup: body.signup || '',
        sourceUrl: body.sourceUrl || '',
        sourceName: body.sourceName || '',
        note: body.note || '',
        tags: Array.isArray(body.tags) ? body.tags.slice(0, 10).map(String) : [],
        regStatus: String(body.regStatus || '').slice(0, 30),
        scope: String(body.scope || '').slice(0, 20),
        publishedAt: String(body.publishedAt || '').slice(0, 30),
        createdAt: now,
        updatedAt: now,
      };
      db.activities.push(item);
      writeDB(db);

      if (body.rawToken) {
        const src = path.join(PENDING_DIR, String(body.rawToken) + '.txt');
        try {
          if (fs.existsSync(src)) {
            fs.renameSync(src, path.join(RAW_DIR, `${item.id}.txt`));
          }
        } catch {
          /* 原文归档失败不影响主流程 */
        }
      } else if (body.rawText) {
        fs.writeFileSync(
          path.join(RAW_DIR, `${item.id}.txt`),
          `标题：${item.title}\n来源：${item.sourceName} ${item.sourceUrl}\n抓取：${now}\n\n${body.rawText}`,
          'utf8'
        );
      }
      return sendJSON(res, 200, { ok: true, item: decorate(item) });
    }

    /* ---- 收藏切换 ---- */
    const starMatch = pathname.match(/^\/api\/activities\/([0-9a-f-]{36})\/star$/);
    if (starMatch && method === 'POST') {
      const db = readDB();
      const idx = db.activities.findIndex((a) => a.id === starMatch[1]);
      if (idx === -1) return sendJSON(res, 404, { error: '找不到这条记录' });
      db.activities[idx].starred = !db.activities[idx].starred;
      db.activities[idx].updatedAt = new Date().toISOString();
      writeDB(db);
      return sendJSON(res, 200, { ok: true, starred: db.activities[idx].starred });
    }

    /* ---- 不感兴趣切换 ---- */
    const dislikeMatch = pathname.match(/^\/api\/activities\/([0-9a-f-]{36})\/dislike$/);
    if (dislikeMatch && method === 'POST') {
      const db = readDB();
      const idx = db.activities.findIndex((a) => a.id === dislikeMatch[1]);
      if (idx === -1) return sendJSON(res, 404, { error: '找不到这条记录' });

      const item = db.activities[idx];
      item.disliked = !item.disliked;
      if (item.disliked) item.starred = false;
      item.updatedAt = new Date().toISOString();
      writeDB(db);

      return sendJSON(res, 200, { ok: true, disliked: !!item.disliked });
    }

    /* ---- 更新 / 删除 ---- */
    const idMatch = pathname.match(/^\/api\/activities\/([0-9a-f-]{36})$/);
    if (idMatch) {
      const db = readDB();
      const idx = db.activities.findIndex((a) => a.id === idMatch[1]);
      if (idx === -1) return sendJSON(res, 404, { error: '找不到这条记录' });

      if (method === 'PUT') {
        const body = JSON.parse((await readBody(req)) || '{}');
        const allowed = [
          'title', 'category', 'start', 'end', 'deadline',
          'location', 'audience', 'signup', 'sourceUrl', 'sourceName', 'note',
          'tags', 'regStatus', 'scope', 'publishedAt',
        ];
        for (const k of allowed) {
          if (Object.prototype.hasOwnProperty.call(body, k)) {
            db.activities[idx][k] = body[k];
          }
        }
        db.activities[idx].updatedAt = new Date().toISOString();
        writeDB(db);
        return sendJSON(res, 200, { ok: true, item: decorate(db.activities[idx]) });
      }

      if (method === 'DELETE') {
        const [removed] = db.activities.splice(idx, 1);
        writeDB(db);
        return sendJSON(res, 200, { ok: true, removedId: removed.id });
      }
    }

    /* ---- 静态文件 ---- */
    if (method === 'GET') {
      return serveStatic(req, res, pathname);
    }

    sendJSON(res, 404, { error: '接口不存在' });
  } catch (err) {
    sendJSON(res, 500, { error: err && err.message ? err.message : '服务器出错' });
  }
});

if (require.main === module) {
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`校讯通已启动：http://localhost:${PORT}`);
    console.log(`数据文件：${DATA_FILE}`);
    const srcCount = listSources().filter((s) => s.enabled).length;
    console.log(`自动采集：${srcCount} 个数据源已启用，每 ${Number(FILE_CONFIG.sync && FILE_CONFIG.sync.intervalHours) || 6} 小时一次`);
    startSyncSchedule();
  });
}

module.exports = { server, findDates, extractActivity, toISODate, computeStatus };
