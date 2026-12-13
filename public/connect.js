'use strict';

const main = document.querySelector('#main');
const announcement = document.querySelector('#announcement');
const storageKey = 'campus-connect:v1';
const discoveryFilter = Symbol('discovery');
const formatKeywords = {
  线上: /线上|在线|远程|网赛|录播|直播|online/i,
  线下: /线下|到场|现场|教室|报告厅|实验室|会场|校区|offline/i,
  个人: /个人|独立|单人|自主|individual/i,
  团队: /团队|组队|小组|协作|每组|team/i,
  长期: /长期|学期|持续|每周|系列课程|连续.{0,5}[周月]/,
  短期: /短期|一日|一天|半天|单场|限时|小时|路演|工作坊/,
};
const personalityKeywords = [
  [/独立|独处|独自|内向|安静/, formatKeywords.个人],
  [/外向|社交|沟通|交流|合作|协作|组织|带队/, /组队|小组|团队|分享|互动|交流|社交|协作/],
  [/动手|实操|实践|技术实现/, /实践|工作坊|动手|调试|实操|实验|训练/],
  [/研究|分析|推理|逻辑|探索/, /科研|研究|分析|实验|推理|算法|探究/],
  [/表达|分享|展示|演讲|辩论/, /表达|分享|路演|演讲|辩论|展示|口语/],
  [/创意|创新|创造/, /创意|创新|创作|艺术设计|视觉设计|提案/],
];
const choices = {
  interests: ['艺术设计', '写作', '编程', '摄影', '音乐', '运动', '阅读', '视频剪辑', '外语', '创业', '手工', '演讲辩论'],
  careerDirections: ['升学考研', '就业', '考公', '考编', '创业', '还没想好'],
  preferredActivityTypes: ['学科竞赛', '创新创业', '讲座培训', '社会实践', '志愿服务', '文体活动', '科研项目', '职业发展'],
  activityPreferences: ['线上', '线下', '个人', '团队', '长期', '短期'],
};
const sourceGroups = [
  ['校内官网', [
    ['珠海科技学院主站｜校园动态', 'https://www.zcst.edu.cn/90/list.htm'],
    ['珠海科技学院校团委｜通知公告', 'https://tw.zcst.edu.cn/839/list.htm'],
    ['珠海科技学院教务处｜教务通知', 'https://jx.zcst.edu.cn/1319/list.htm'],
    ['珠海科技学院教务处｜实践教学活动', 'https://jx.zcst.edu.cn/3286/list.htm'],
    ['珠海科技学院就业网｜校园招聘活动', 'https://jobnew.zcst.edu.cn/'],
  ]],
  ['校外竞赛平台', [
    ['牛客竞赛｜牛客系列赛', 'https://ac.nowcoder.com/acm/contest/vip-index?topCategoryFilter=13'],
    ['牛客竞赛｜高校校赛', 'https://ac.nowcoder.com/acm/contest/vip-index?topCategoryFilter=14'],
    ['AtCoder｜公开线上赛程', 'https://atcoder.jp/contests/'],
  ]],
];
const emptyProfile = () => ({
  grade: '', college: '', major: '', interests: [], careerDirections: [], preferredActivityTypes: [],
  activityPreferences: [], personalityDescription: '', majorOnly: false, additionalInterests: [],
  focusDirections: [], focusManual: false, version: 0,
});
function normalizeProfile(profile) {
  if (!profile || typeof profile !== 'object') return null;
  const normalized = { ...emptyProfile(), ...profile };
  for (const key of ['interests', 'additionalInterests', 'focusDirections']) {
    const values = Array.isArray(normalized[key]) ? normalized[key] : [];
    normalized[key] = [...new Set(values.filter((value) => typeof value === 'string')
      .map((value) => value.trim() === '设计' ? '艺术设计' : value))];
  }
  return normalized;
}
let saved;
try { saved = JSON.parse(localStorage.getItem(storageKey) || '{}') || {}; }
catch { saved = {}; }
let profile = normalizeProfile(saved.profile);
let userStates = saved.userStates && typeof saved.userStates === 'object' ? saved.userStates : {};
let result = saved.result && Array.isArray(saved.result.recommendations) ? saved.result : null;
let activities = new Map();
let sourceCounts = new Map();
let catalogStatus = 'loading';
let catalogMode = 'demo';
let dataMode = 'demo';
let catalogVersion = '';
let recommendationState = 'idle';
let lastError = '';
let filter = '';
let request = null;
let attempted = '';
let account = null;
let accountReady = false;
let accountNotice = '';
let registeringAccount = false;
let loginHandle = '';
let pendingAccountData = {};
let sendingAccountData = null;
let accountSyncFailed = false;

function persist(change) {
  if (account) {
    if (change) {
      pendingAccountData = mergeAccountData(pendingAccountData, change);
      rememberAccountData();
      syncAccountData();
    }
    return;
  }
  saved = { profile, userStates, result };
  try { localStorage.setItem(storageKey, JSON.stringify(saved)); }
  catch { announce('浏览器未允许保存，刷新后有些设置可能丢失。'); }
}

function mergeAccountData(before, after) {
  const states = { ...before.userStates };
  for (const [id, state] of Object.entries(after.userStates || {})) states[id] = { ...states[id], ...state };
  return { ...before, ...after, userStates: states };
}

function accountStorageKey() { return storageKey + ':pending:' + account.id; }

function rememberAccountData() {
  try { localStorage.setItem(accountStorageKey(), JSON.stringify(mergeAccountData(sendingAccountData || {}, pendingAccountData))); }
  catch { /* The open page can still retry the server save. */ }
}

async function accountRequest(path = '', data) {
  const response = await fetch('/api/connect/account' + path, data === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || '账号服务暂不可用，请稍后重试。');
  return payload;
}

async function syncAccountData() {
  if (!account || sendingAccountData || !(pendingAccountData.profile || Object.keys(pendingAccountData.userStates || {}).length)) return;
  const owner = account.id;
  sendingAccountData = pendingAccountData;
  pendingAccountData = {};
  try {
    await accountRequest('/data', sendingAccountData);
    accountSyncFailed = false;
  } catch {
    pendingAccountData = mergeAccountData(sendingAccountData, pendingAccountData);
    accountSyncFailed = true;
    announce('账号数据同步失败，可在账号设置中重试。');
  } finally {
    sendingAccountData = null;
    if (account?.id === owner) rememberAccountData();
    if (route().page === 'account') render();
  }
  if (!accountSyncFailed) syncAccountData();
}

function applyAccount(payload) {
  growth.reset();
  account = payload.account;
  request?.abort();
  request = null;
  result = null;
  filter = '';
  attempted = '';
  recommendationState = 'idle';
  if (account) {
    try { pendingAccountData = JSON.parse(localStorage.getItem(accountStorageKey()) || '{}'); }
    catch { pendingAccountData = {}; }
    const data = mergeAccountData(payload.data || {}, pendingAccountData);
    profile = normalizeProfile(data.profile);
    userStates = data.userStates;
    syncAccountData();
  } else {
    try { saved = JSON.parse(localStorage.getItem(storageKey) || '{}') || {}; }
    catch { saved = {}; }
    profile = normalizeProfile(saved.profile);
    userStates = saved.userStates || {};
    result = Array.isArray(saved.result?.recommendations) ? saved.result : null;
    pendingAccountData = {};
    accountSyncFailed = false;
  }
}

async function loadAccount() {
  try {
    const payload = await accountRequest();
    if (payload.account) applyAccount(payload);
  } catch { accountNotice = '账号服务暂不可用，可以继续以访客身份浏览。'; }
  accountReady = true;
  render();
  refreshForCurrentCatalog();
}

function announce(text) { announcement.textContent = text; }
function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function tokens(value) {
  return [...new Set(String(value || '').split(/[,，、；;\n]/).map((item) => item.trim().slice(0, 45)).filter(Boolean))];
}
function stateOf(id) { return userStates[id] || {}; }
function editState(id, change) {
  userStates = { ...userStates, [id]: { ...stateOf(id), ...change } };
  persist({ userStates: { [id]: change } });
}
function route() {
  const value = location.hash.slice(1) || '/welcome';
  const [path, query = ''] = value.split('?');
  try {
    const [page, id] = path.split('/').filter(Boolean).map(decodeURIComponent);
    return { page: page || 'home', id, from: new URLSearchParams(query).get('from') };
  } catch {
    return { page: 'missing' };
  }
}
function go(path) { if (location.hash === path) render(); else location.hash = path; }
function renderHomeIfVisible() { if (route().page === 'home') render(); }
function dates(value) {
  const date = new Date(value);
  if (!value || !Number.isFinite(date.getTime())) return null;
  const format = (options) => new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', ...options }).format(date);
  const short = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit' }).formatToParts(date);
  return {
    short: short.find((f) => f.type === 'month').value + '.' + short.find((f) => f.type === 'day').value,
    day: format({ month: 'numeric', day: 'numeric' }),
    week: format({ weekday: 'long' }),
    full: format({ year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
  };
}
function happened(value) { return Boolean(value && Date.parse(value) < Date.now()); }

function statusOf(activity) {
  const state = stateOf(activity.id);
  if (activity.archive) return [activity.eventStartTime ? '已举办' : '历史通知', 'closed'];
  if (state.isScheduled) return ['已加入日程', 'scheduled'];
  if (happened(activity.eventEndTime) || happened(activity.registrationDeadline)) return ['已截止', 'closed'];
  if (activity.registrationStart && Date.parse(activity.registrationStart) > Date.now()) return ['报名未开始', 'unknown'];
  if (state.isFavorite) return ['已收藏', 'saved'];
  if (activity.eligibility.includes('资格待主办方确认')) return ['资格待确认', 'unknown'];
  return activity.registrationDeadline ? ['可报名', 'open'] : ['报名时间待确认', 'unknown'];
}

function noticeChanged(activity) {
  const latest = activity.changes?.[0];
  return latest && Date.parse(latest.detectedAt) >= Date.now() - 7 * 86400000;
}

function card(activity, from = 'home') {
  const [label, kind] = statusOf(activity);
  const deadline = dates(activity.registrationDeadline);
  const event = dates(activity.eventStartTime);
  const posted = dates(activity.publishedAt);
  const meta = activity.archive
    ? [event ? event.day + '举办' : posted ? posted.day + '发布' : '', activity.location || activity.organizer].filter(Boolean).join(' · ')
    : (deadline ? deadline.day + '截止' : event ? event.day + '开赛' : '截止待确认') + ' · ' + (activity.location || '地点待定');
  return '<a class="card" href="#/activity/' + encodeURIComponent(activity.id) + '?from=' + from + '">'
    + '<div class="card-top"><span class="category">' + esc(activity.category)
    + (activity.scope === '校外竞赛' ? '<span class="card-scope">校外竞赛</span>' : '')
    + '</span><span class="state" data-kind="' + kind + '">' + label + '</span></div>'
    + '<h3>' + esc(activity.title) + '</h3><div class="card-foot"><span class="card-meta">' + esc(meta)
    + (noticeChanged(activity) && (stateOf(activity.id).isFavorite || stateOf(activity.id).isScheduled) ? ' <span class="notice-change">通知有更新</span>' : '')
    + '</span><span class="detail-link">详情 <span aria-hidden="true">→</span></span></div></a>';
}

function timeline(fromSchedule = false) {
  const upcoming = Array.from(activities.values())
    .filter((a) => stateOf(a.id).isScheduled && !happened(a.eventEndTime || a.eventStartTime))
    .sort((a, b) => (a.eventStartTime ? Date.parse(a.eventStartTime) : Infinity) - (b.eventStartTime ? Date.parse(b.eventStartTime) : Infinity));
  if (!upcoming.length) return '<p class="empty intro">暂无日程</p>';
  return '<ol class="timeline">' + upcoming.map((a) => {
    const time = dates(a.eventStartTime);
    return '<li><a href="#/schedule/' + encodeURIComponent(a.id) + (fromSchedule ? '?from=my-schedule' : '') + '"><span><span class="event-day">'
      + (time ? esc(time.short) : '时间待定') + '</span>' + (time ? '<span class="event-week">' + esc(time.week) + '</span>' : '')
      + '</span><span><span class="event-name">' + esc(a.title) + '</span><span class="event-location">'
      + esc(a.location || '地点待定') + '</span>' + (noticeChanged(a) ? '<span class="notice-change">通知有更新</span>' : '') + '</span></a></li>';
  }).join('') + '</ol>';
}

function schedulePage() {
  const content = catalogStatus === 'loading' ? '<p class="empty loading" role="status">正在加载日程…</p>'
    : catalogStatus === 'error' ? '<p class="empty">日程暂时无法加载。 <button type="button" class="text-button" data-action="load">重试</button></p>'
      : timeline(true);
  return '<section class="page">' + backLink('#/', '返回首页') + '<div class="page-head"><h1>我的日程</h1></div>' + content + '</section>';
}

function recommendationNotice() {
  if (recommendationState === 'loading') return '<p class="notice loading" role="status">正在为你筛选适合的活动……</p>';
  if (recommendationState === 'error') {
    return '<p class="notice is-error" role="status">' + esc(lastError || '推荐暂未更新。')
      + (result ? ' 当前显示上一次的结果。' : '')
      + ' <button class="text-button" type="button" data-action="recommend">重新生成</button></p>';
  }
  if (result && result.profileVersion !== profile.version) {
    return '<p class="notice is-error">当前仍显示上一次推荐。 <button class="text-button" type="button" data-action="recommend">重新生成</button></p>';
  }
  if (result && catalogVersion && result.catalogVersion !== catalogVersion) {
    return '<p class="notice">官网活动已更新。 <button class="text-button" type="button" data-action="recommend">更新推荐</button></p>';
  }
  return '';
}

function discoveryMatches(upcoming) {
  const interests = profile.interests;
  const types = new Set(profile.preferredActivityTypes);
  const formats = profile.activityPreferences.map((format) => formatKeywords[format]).filter((keyword) => keyword instanceof RegExp);
  const description = profile.personalityDescription.split(/[，。；、！？,;.!?\n]/)
    .filter((part) => !/不喜欢|不擅长|不适合|不愿|不想/.test(part)).join(' ');
  const traits = personalityKeywords.filter(([trait]) => trait.test(description)).map(([, keyword]) => keyword);
  return upcoming.filter((a) => !stateOf(a.id).isIgnored && !happened(a.registrationDeadline) && !happened(a.eventEndTime))
    .map((a) => {
      const text = [a.title, a.category, ...a.tags, a.description, a.location, a.registrationMethod, a.eligibility].join(' ').toLowerCase();
      const topics = a.focusTopics || [];
      const matchesInterest = (interest) => topics.includes(interest)
        || (!choices.interests.includes(interest) && (a.tags.includes(interest) || a.title.includes(interest)));
      const score = 3 * Number(types.has(a.category)) + 2 * interests.filter(matchesInterest).length
        + 2 * formats.filter((keyword) => keyword.test(text)).length + 2 * traits.filter((keyword) => keyword.test(text)).length;
      return { activity: a, score };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score).slice(0, 8).map(({ activity }) => activity);
}

function filters() {
  const source = profile?.focusManual ? profile.focusDirections : result?.focusDirections || profile?.focusDirections || [];
  const items = Array.isArray(source) ? source : [];
  return '<div class="filters" aria-label="关注方向"><button type="button" class="chip" data-filter="" aria-pressed="'
    + (filter === '') + '">全部</button>'
    + items.map((item) => '<button type="button" class="chip" data-filter="' + esc(item) + '" aria-pressed="'
      + (item === filter) + '">' + esc(item) + '</button>').join('')
    + (!profile.majorOnly ? '<button type="button" class="chip" data-discovery aria-pressed="'
      + (filter === discoveryFilter) + '">发现更多</button>' : '')
    + '<a href="#/focus" class="quiet-link edit-focus">修改方向 <span aria-hidden="true">↗</span></a></div>';
}

function home() {
  let list;
  const officialData = dataMode === 'official';
  const all = Array.from(activities.values());
  const history = all.filter((a) => a.archive);
  const upcoming = all.filter((a) => !a.archive);
  const discovering = filter === discoveryFilter && !profile?.majorOnly;
  if (catalogStatus === 'loading') list = '<p class="empty loading" role="status">正在加载活动…</p>';
  else if (catalogStatus === 'error') list = '<p class="empty">活动暂时无法加载。 <button type="button" class="text-button" data-action="load">重试</button></p>';
  else if (!profile) list = '<div class="empty intro"><p>完善个人档案，获取个性化推荐。</p><a class="button primary" href="#/profile">完善个人档案</a></div>';
  else if (discovering) {
    const matches = discoveryMatches(upcoming);
    list = filters() + (matches.length
      ? '<div class="cards">' + matches.map((activity) => card(activity, 'discovery')).join('') + '</div>'
      : '<div class="empty intro"><p>暂未找到符合你性格与偏好的活动。</p><a class="button" href="#/profile">调整个人档案</a></div>');
  } else {
    const recommendedIds = (result?.recommendations || [])
      .filter((r) => !filter || r.matchedDirections.includes(filter))
      .map((r) => r.activityId);
    const byDirection = result?.catalogVersion === catalogVersion ? result?.activityIdsByDirection : null;
    const matchingIds = filter && byDirection && Object.hasOwn(byDirection, filter) ? byDirection[filter] : [];
    const entries = [...new Set(filter ? [...recommendedIds.filter((id) => matchingIds.includes(id)), ...matchingIds] : recommendedIds)]
      .map((id) => activities.get(id))
      .filter((a) => a && !a.archive && !happened(a.registrationDeadline) && !stateOf(a.id).isIgnored);
    list = filters() + recommendationNotice();
    if (entries.length) list += '<div class="cards">' + entries.map((a) => card(a)).join('') + '</div>';
    else if (recommendationState !== 'loading' && recommendationState !== 'error') {
      if (officialData && !upcoming.length) list += '<p class="empty intro">最近采集的官网活动暂无适合报名的项目。</p>';
      else if (!result || result.catalogVersion !== catalogVersion) list += '<button type="button" class="button" data-action="recommend">生成推荐</button>';
      else if (result.emptyReason === 'major_filter') {
        list += '<div class="empty intro"><p>当前没有与你的专业匹配的活动。可以在档案里取消「只推荐本专业相关信息」，查看跨专业机会。</p>'
          + '<a class="button" href="#/profile">调整推荐范围</a></div>';
      } else list += '<div class="empty intro"><p>暂未找到符合当前发展方向的活动。</p><a class="button" href="#/focus">修改方向</a></div>';
    }
  }
  const competitions = upcoming.filter((a) => a.scope === '校外竞赛' && !happened(a.registrationDeadline))
    .sort((a, b) => String(a.eventStartTime || '9999').localeCompare(String(b.eventStartTime || '9999')));
  if (!filter && officialData && competitions.length) {
    list += '<details class="history competitions"' + (!result?.recommendations.length ? ' open' : '')
      + '><summary>近期校外竞赛 <span class="quiet">' + competitions.length + '</span></summary><div class="cards">'
      + competitions.map((a) => card(a)).join('') + '</div></details>';
  }
  const campusEvents = upcoming.filter((a) => a.scope === '校内' && !happened(a.registrationDeadline));
  if (!filter && officialData && campusEvents.length) {
    list += '<details class="history"><summary>近期校内活动 <span class="quiet">' + campusEvents.length
      + '</span></summary><div class="cards">' + campusEvents.map((a) => card(a)).join('') + '</div></details>';
  }
  if (!filter && officialData && history.length) {
    list += '<details class="history"' + (!upcoming.length ? ' open' : '') + '><summary>官网历史活动 <span class="quiet">'
      + history.length + '</span></summary><div class="cards">'
      + history.map((a) => card(a)).join('') + '</div></details>';
  }
  return '<div class="home-grid"><section class="recommendations"><div class="section-title"><h1>为你推荐</h1></div>'
    + list + '</section>'
    + '<section class="schedule"><div class="section-title"><h2>我的日程</h2></div>' + timeline() + '</section></div>';
}

function backLink(href, label) {
  return '<a class="back" href="' + href + '">← ' + label + '</a>';
}

function favorites() {
  const list = Array.from(activities.values()).filter((a) => stateOf(a.id).isFavorite);
  return '<section class="page wide">' + backLink('#/', '返回首页')
    + '<div class="page-head"><h1>我的收藏</h1></div>'
    + (list.length ? '<div class="cards">' + list.map((a) => card(a, 'favorites')).join('') + '</div>'
      : '<p class="empty">暂无收藏活动</p>') + '</section>';
}

function official(value, sourceName, showArrow = true) {
  try {
    const url = new URL(value || '');
    if (url.protocol === 'https:' || url.protocol === 'http:') {
      return '<a class="source-link" href="' + esc(url.href) + '" target="_blank" rel="noopener noreferrer">'
        + esc(sourceName || '查看官方通知') + (showArrow ? ' ↗' : '') + '</a>';
    }
  } catch { /* No public link for sample records. */ }
  return '<span class="quiet">演示数据，暂无官方链接</span>';
}

function sourcesPage() {
  return '<section class="page wide">' + backLink('#/', '返回首页')
    + '<div class="page-head"><h1>信息来源</h1></div>'
    + sourceGroups.map(([group, entries]) => '<section class="source-group"><h2>' + group + '</h2><ul class="source-list">'
      + entries.map(([name, url]) => '<li>' + official(url, name, false)
        + (sourceCounts.has(name) ? '<span class="source-count">已收录 ' + sourceCounts.get(name) + ' 条</span>' : '')
        + '</li>').join('') + '</ul></section>').join('')
    + '<section class="source-feedback"><h2>反馈建议</h2><p>想补充一个信息来源，或者希望看到更多相关活动？</p>'
    + '<a class="button" href="mailto:vera.zhuang@gmail.com?subject=' + encodeURIComponent('校讯通反馈')
    + '">邮件联系团队</a></section></section>';
}
function fact(label, html) { return '<div><dt>' + label + '</dt><dd>' + html + '</dd></div>'; }

function eligibilityDetails(activity) {
  const grade = profile?.grade || '';
  const conditional = Array.isArray(activity.allowedGrades) && activity.allowedGrades.length > 0;
  const gradeKnown = /^大[一二三四]$/.test(grade) || grade === '研究生';
  const matches = conditional ? activity.allowedGrades.includes(grade) : grade !== '研究生';
  const restricted = conditional || activity.undergraduateOnly;
  const status = gradeKnown ? (matches ? '年级条件符合' : '年级条件不符合') : '填写年级后可核对';
  const evidence = activity.requirements || {};
  const major = (profile?.major || '').trim().replace(/专业$/, '');
  const majorText = (evidence.major || '').replace(/^\s*(?:仅限|面向)\s*/, '');
  const majors = majorText.split(/[、，,／/]/).map((name) => name.trim().replace(/专业$/, ''));
  const majorMatches = major && majors.includes(major);
  const notes = [];
  if (restricted) notes.push(status);
  if (evidence.major) notes.push('专业 · ' + evidence.major + (majorMatches ? ' · 档案专业匹配' : ' · 待核对'));
  if (evidence.team) notes.push('组队 · ' + evidence.team + ' · 待确认');
  if (evidence.mentor) notes.push('指导老师 · ' + evidence.mentor + ' · 待确认');
  return esc(activity.eligibility || '待确认')
    + notes.map((note) => '<p class="eligibility-note quiet small">' + esc(note) + '</p>').join('');
}

const assessmentRules = {
  学科竞赛: ['第十一条（二），第 4–5 页', '代表学校参加经学校认定的竞赛并获奖后，可按奖项、名次或立项类别申报实践创新提升分。同项或同作品按最高级别计，需提供证明，条款上限 15 分。'],
  创新创业: ['第十一条（二）、第十八条（五），第 4–5、11 页', '经学校认定的获奖或立项可按实践创新规则申报。符合规定的专业实践竞赛另有创造性劳动实践条款，具体级别和适用项需核验。'],
  讲座培训: ['第十一条（一）第 1 项，第 3 页', '学校组织的思想政治类宣讲会、理论科研论坛、学术讲座等，符合条款的每次 1 分，该项上限 5 分。普通培训需另行核验。'],
  文体活动: ['第十五条，第 8 页', '代表学院参加学校组织的文体竞赛，按名次或参与情况计文体素质分。一般观赛、演出或其他文体活动需核验具体条款。'],
  志愿服务: ['第十八条（六）至（七），第 11–12 页', '公益性劳动实践可按「i 志愿」学年累计时长或已核验的志愿者认定申报。单次活动能否计入，应核对是否实际登记。'],
  社会实践: ['第十八条（一）、（二）、（八），第 10–12 页', '学院组织的专业实践劳动教育及符合规定的基地参观等，参与一次 2 分，类别上限 10 分。指定服务性劳动实践按认定级别计分。'],
  科研项目: ['第十一条（二）第 3 项，第 5 页', '成功参与本校教师科研课题，提交教师证明并通过审核后可加 2 分。与同一指导教师完成的立项类比赛项目按条款不累加。'],
};

function assessmentPanel(activity) {
  if (activity.demo) return '';
  const rule = Object.hasOwn(assessmentRules, activity.category) ? assessmentRules[activity.category] : null;
  return '<details class="activity-panel"><summary>综测认定参考</summary>'
    + '<p class="quiet small">珠海科技学院本科生综合测评及评优实施办法 · 校学字〔2022〕66 号'
    + (rule ? ' · ' + rule[0] : '') + '</p><p>'
    + (rule ? rule[1] : '现有规则无法仅凭活动类别判断是否可计入综测。')
    + '</p></details>';
}

function changesPanel(activity) {
  const labels = { deadline: '报名截止', start: '活动开始', location: '活动地点', eligibility: '报名对象' };
  const history = activity.changes?.filter((change) => Object.hasOwn(labels, change.field)) || [];
  if (!history.length) return '';
  const value = (field, text) => {
    if (field !== 'deadline' && field !== 'start') return text;
    const local = /T\d\d:\d\d(?::\d\d)?$/.test(text) ? text + '+08:00' : text;
    return dates(local)?.full || text;
  };
  return '<section class="activity-panel"><h2>通知变更</h2><ul class="activity-changes">' + history.map((change) => {
    const detected = dates(change.detectedAt)?.full || '';
    return '<li><strong>' + labels[change.field] + '已更新</strong><p>原为 ' + esc(value(change.field, change.before))
      + '，现为 ' + esc(value(change.field, change.after)) + '</p><p class="quiet small">'
      + (detected ? '网站发现于 ' + esc(detected) + ' · ' : '') + official(change.sourceUrl, '核对通知') + '</p></li>';
  }).join('') + '</ul></section>';
}

function calendarDates(activity, now = Date.now()) {
  return [
    ['deadline', '报名截止', activity.registrationDeadline, null],
    ['start', '活动开始', activity.eventStartTime, activity.eventEndTime],
  ].filter(([, , time]) => time && Date.parse(time) > now);
}

function calendarFile(activity, now = Date.now()) {
  const escaped = (text) => String(text || '').replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/([,;])/g, '\\$1');
  const timestamp = (date) => new Date(date).toISOString().replace(/[-:]|\.\d{3}/g, '');
  const encoder = new TextEncoder();
  const fold = (line) => {
    let result = '';
    let length = 0;
    for (const character of line) {
      const width = encoder.encode(character).length;
      if (length + width > 75) { result += '\r\n '; length = 1; }
      result += character;
      length += width;
    }
    return result;
  };
  const events = calendarDates(activity, now).flatMap(([key, label, start, end]) => [
    'BEGIN:VEVENT', 'UID:' + escaped(activity.id) + '-' + key + '@campus-connect',
    'DTSTAMP:' + timestamp(now), 'DTSTART:' + timestamp(start),
    ...(Date.parse(end) > Date.parse(start) ? ['DTEND:' + timestamp(end)] : []),
    'SEQUENCE:' + (Number(activity.changes?.[0]?.id) || 0),
    'SUMMARY:' + escaped(label + ' · ' + activity.title),
    'DESCRIPTION:' + escaped(activity.sourceUrl ? '官方通知 ' + activity.sourceUrl : ''),
    ...(key === 'start' && activity.location ? ['LOCATION:' + escaped(activity.location)] : []),
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + escaped(label),
    'TRIGGER:' + (Date.parse(start) - now >= 86400000 ? '-P1D' : '-PT15M'), 'END:VALARM', 'END:VEVENT',
  ]);
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Campus Connect//Activity calendar//ZH', 'CALSCALE:GREGORIAN', ...events, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}

function downloadCalendar(activity) {
  const url = URL.createObjectURL(new Blob([calendarFile(activity)], { type: 'text/calendar;charset=utf-8' }));
  const download = document.createElement('a');
  download.href = url;
  download.download = '校讯通日程.ics';
  download.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function detail(activity, schedule, from) {
  const back = from === 'growth' ? backLink('#/growth', '返回成长档案') : schedule && from === 'my-schedule' ? backLink('#/my-schedule', '返回我的日程')
    : from === 'favorites' ? backLink('#/favorites', '返回收藏') : backLink('#/', '返回首页');
  if (!activity) return '<section class="page">' + back + '<p class="empty">没有找到这项活动。</p></section>';
  const state = stateOf(activity.id);
  const start = dates(activity.eventStartTime);
  const [stateLabel, kind] = statusOf(activity);
  const rec = from === 'discovery' || from === 'growth' ? null : result?.recommendations.find((r) => r.activityId === activity.id);
  const topics = activity.displayTopics || [];
  const reason = !schedule && rec
    ? '<div class="reason"><strong>' + (result.mode === 'demo' ? '演示推荐理由' : 'AI 推荐理由') + '</strong><p>'
      + esc(rec.reason) + '</p>' + (rec.notes ? '<p class="quiet small">' + esc(rec.notes) + '</p>' : '') + '</div>' : '';
  const facts = (schedule ? '' : fact('报名对象', eligibilityDetails(activity))
      + (activity.registrationStart ? fact('报名开始时间', esc(dates(activity.registrationStart)?.full || '待确认')) : ''))
    + fact('报名截止时间', esc(dates(activity.registrationDeadline)?.full || '待确认'))
    + fact('活动时间', esc(start?.full || '时间待定'))
    + fact('活动地点', esc(activity.location || '待确认'))
    + (schedule ? fact('日程状态', '<span class="state" data-kind="' + kind + '">' + stateLabel + '</span>')
      : fact('报名方式', esc(activity.registrationMethod || '待确认')))
    + (topics.length ? fact('活动主题', esc(topics.join(' · '))) : '')
    + fact('通知来源', official(activity.sourceUrl, activity.sourceName));
  const id = esc(activity.id);
  const calendar = calendarDates(activity).length ? '<button type="button" class="button" data-action="calendar" data-id="' + id + '">加入手机日历</button>' : '';
  const cancelSchedule = state.isScheduled
    ? '<button type="button" class="button" data-action="cancel-schedule" data-id="' + id + '">取消日程</button>' : '';
  const actions = '<div class="actions">' + (schedule ? cancelSchedule + calendar
    : '<button type="button" class="button" data-action="favorite" data-id="' + id + '">'
    + (state.isFavorite ? '取消收藏' : '☆ 收藏活动') + '</button>'
    + (activity.archive || (activity.registrationStart && Date.parse(activity.registrationStart) > Date.now()) ? ''
      : '<button type="button" class="button primary" data-action="schedule" data-id="' + id + '"'
      + (state.isScheduled ? ' disabled>已加入日程' : '>加入日程') + '</button>')
    + calendar + '<button type="button" class="button subtle" data-action="ignore" data-id="' + id + '"'
    + (state.isIgnored ? ' disabled>已标记不感兴趣' : '>不感兴趣') + '</button>') + '</div>';
  return '<section class="page">' + back
    + '<div class="page-head"><p class="category">' + esc(activity.category) + '</p><h1>' + esc(activity.title) + '</h1></div>'
    + reason + '<p class="description">' + esc(activity.description || '暂无活动介绍。') + '</p>'
    + '<dl class="facts">' + facts + '</dl>' + actions
    + changesPanel(activity) + (schedule ? '' : assessmentPanel(activity)) + '</section>';
}

function fieldset(title, contents) { return '<fieldset><legend>' + title + '</legend>' + contents + '</fieldset>'; }
function labeled(label, field) { return '<label><span class="label">' + label + '</span>' + field + '</label>'; }
function field(name, value, placeholder, maxlength = 60) {
  return '<input type="text" name="' + name + '" maxlength="' + maxlength + '" value="' + esc(value)
    + '"' + (placeholder ? ' placeholder="' + esc(placeholder) + '"' : '') + '>';
}
function group(key, selected) {
  return '<div class="filters" data-group="' + key + '">' + choices[key].map((v) => (
    '<button type="button" class="chip" data-choice="' + esc(v) + '" aria-pressed="'
    + selected.includes(v) + '">' + esc(v) + '</button>'
  )).join('') + '</div>';
}

function profilePage() {
  const p = profile || emptyProfile();
  const grades = ['', '大一', '大二', '大三', '大四', '研究生'];
  const setGrade = '<select name="grade">' + grades.map((g) => '<option value="' + g + '"'
    + (g === p.grade ? ' selected' : '') + '>' + (g || '请选择') + '</option>').join('') + '</select>';
  return '<section class="page">' + backLink('#/', '返回首页') + '<div class="page-head"><h1>个人档案</h1></div>'
    + '<div class="account-entry"><a class="button" href="#/account">' + (account ? '账号设置' : '登录 / 注册') + '</a></div>'
    + '<form class="form" id="profile-form">'
    + fieldset('基本学习信息', '<div class="fields">' + labeled('年级', setGrade)
      + labeled('学院', field('college', p.college, '例如 计算机学院'))
      + labeled('专业', field('major', p.major, '例如 软件工程')) + '</div>')
    + fieldset('兴趣爱好', group('interests', p.interests) + '<div class="custom">'
      + labeled('其他兴趣', field('customInterests', p.interests.filter((v) => !choices.interests.includes(v)).join('、'), '用逗号分隔', 180)) + '</div>')
    + fieldset('职业发展方向', group('careerDirections', p.careerDirections))
    + fieldset('希望参与的活动类型', group('preferredActivityTypes', p.preferredActivityTypes))
    + fieldset('活动偏好', group('activityPreferences', p.activityPreferences))
    + fieldset('个人特点与团队位置偏好', '<textarea aria-label="个人特点与团队位置偏好" name="personalityDescription" maxlength="1000" placeholder="例如，更喜欢技术实现和独立研究，也愿意参与团队协作。">' + esc(p.personalityDescription) + '</textarea>')
    + fieldset('推荐范围', '<label class="check"><input name="majorOnly" type="checkbox" ' + (p.majorOnly ? 'checked' : '')
      + '>只推荐本专业相关信息</label>' + labeled('其他关注内容', field('additionalInterests', p.additionalInterests.join('、'), '例如 人工智能、机器人', 240)))
    + '<div class="form-actions"><button class="button primary" type="submit">保存档案</button>'
    + '<span class="quiet small">' + (catalogMode === 'demo' ? '当前使用模拟推荐' : '保存后由 DeepSeek 更新推荐') + '</span></div></form></section>';
}

function accountPage() {
  const notice = '<p id="account-notice" class="notice" role="status">' + esc(accountNotice) + '</p>';
  const header = '<section class="page account-page">' + backLink('#/profile', '返回个人档案')
    + '<div class="page-head"><h1>' + (account ? '账号设置' : registeringAccount ? '注册账号' : '账号登录') + '</h1></div>';
  if (!accountReady) return header + '<p class="empty loading">正在加载账号服务…</p></section>';
  if (!account) {
    return header + '<form class="form" id="login-form">'
      + labeled('账号 ID', '<input type="text" name="handle" autocomplete="username" autocapitalize="none" minlength="3" maxlength="24" required value="' + esc(loginHandle) + '">')
      + labeled('密码', '<input type="password" name="password" autocomplete="' + (registeringAccount ? 'new-password' : 'current-password') + '" maxlength="128" required' + (registeringAccount ? ' minlength="10" placeholder="至少 10 个字符"' : '') + '>')
      + (registeringAccount ? labeled('确认密码', '<input type="password" name="passwordAgain" autocomplete="new-password" minlength="10" maxlength="128" required>') : '')
      + '<div class="form-actions"><button type="submit" class="button primary">' + (registeringAccount ? '注册并登录' : '登录') + '</button>'
      + '<button type="button" class="button subtle" data-action="toggle-register">' + (registeringAccount ? '已有账号，去登录' : '注册账号') + '</button></div>' + notice + '</form></section>';
  }
  return header + '<form class="form" id="account-form">'
    + (account.phone ? '<p class="quiet">已登录 ' + esc(account.phone) + '</p>' : '')
    + labeled('账号 ID', '<input type="text" name="handle" minlength="3" maxlength="24" required value="' + esc(account.handle) + '">')
    + '<div class="account-photo">' + (account.avatar ? '<img src="' + esc(account.avatar) + '" alt="当前头像">' : '<span class="avatar" aria-hidden="true"></span>')
    + labeled('更换头像', '<input type="file" name="avatar" accept="image/jpeg,image/png,image/webp">') + '</div>'
    + '<div class="form-actions"><button class="button primary" type="submit">保存设置</button>'
    + (account.avatar ? '<button class="button subtle" type="button" data-action="remove-avatar">移除头像</button>' : '') + '</div></form>'
    + '<div class="account-tools"><div class="form-actions">'
    + (saved.profile || Object.keys(saved.userStates || {}).length ? '<button class="button" type="button" data-action="import-guest">导入此浏览器的访客数据</button>' : '')
    + (accountSyncFailed ? '<button class="button" type="button" data-action="retry-sync">重试同步</button>' : '')
    + '<button class="button subtle" type="button" data-action="logout">退出登录</button></div>' + notice + '</div></section>';
}

function showAccountNotice(message) {
  accountNotice = message;
  const node = document.querySelector('#account-notice');
  if (node) node.textContent = message;
}

async function accountAction(button, action) {
  if (button.disabled) return;
  button.disabled = true;
  try { await action(); }
  catch (error) { showAccountNotice(error.message); }
  finally { button.disabled = false; }
}

async function compressAvatar(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
    throw new Error('请选择 5 MB 以内的 JPG、PNG 或 WebP 图片。');
  }
  let image;
  try { image = await createImageBitmap(file); }
  catch { throw new Error('这张图片无法读取，请换一张。'); }
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const side = Math.min(image.width, image.height);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 256, 256);
    ctx.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, 256, 256);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally { image.close(); }
}

function focusPage() {
  const focus = profile?.focusManual ? profile.focusDirections : result?.focusDirections || profile?.focusDirections || [];
  return '<section class="page">' + backLink('#/', '返回首页') + '<div class="page-head"><h1>修改关注方向</h1></div>'
    + (!profile ? '<div class="empty"><p>先保存个人档案，再设置关注方向。</p><a class="button primary" href="#/profile">完善个人档案</a></div>'
      : '<form class="form" id="focus-form"><label><span class="label">关注方向（最多 8 项）</span>'
      + '<textarea name="focusDirections" maxlength="360" placeholder="例如：人工智能、科研、机器人">' + esc(focus.join('、'))
      + '</textarea></label><div class="form-actions"><button class="button primary" type="submit">保存方向</button>'
      + '<button class="button subtle" type="button" data-action="auto-focus">恢复自动生成</button></div></form>') + '</section>';
}

function render() {
  const r = route();
  const previousPage = document.body.dataset.page;
  document.body.dataset.page = r.page;
  for (const [id, page] of [['nav-favorites', 'favorites'], ['nav-sources', 'sources'], ['nav-profile', 'profile'],
    ['nav-growth', 'growth'], ['mobile-growth', 'growth'], ['mobile-home', 'home'], ['mobile-schedule', 'my-schedule']]) {
    const el = document.getElementById(id);
    if (r.page === page) el?.setAttribute('aria-current', 'page'); else el?.removeAttribute('aria-current');
  }
  const avatar = document.querySelector('#nav-profile .avatar');
  avatar.classList.toggle('has-photo', Boolean(account?.avatar));
  avatar.style.backgroundImage = account?.avatar ? 'url(' + account.avatar + ')' : '';
  if (r.page === 'welcome') {
    if (previousPage !== 'welcome') main.replaceChildren(document.getElementById('welcome-template').content.cloneNode(true));
  } else if (r.page === 'home') main.innerHTML = home();
  else if (r.page === 'my-schedule') main.innerHTML = schedulePage();
  else if (r.page === 'growth') growth.open();
  else if (r.page === 'favorites') main.innerHTML = favorites();
  else if (r.page === 'sources') main.innerHTML = sourcesPage();
  else if (r.page === 'profile') main.innerHTML = profilePage();
  else if (r.page === 'account') main.innerHTML = accountPage();
  else if (r.page === 'focus') main.innerHTML = focusPage();
  else if (r.page === 'activity' || r.page === 'schedule') {
    main.innerHTML = catalogStatus === 'loading' ? '<p class="empty loading" role="status">正在加载活动…</p>'
      : detail(activities.get(r.id), r.page === 'schedule', r.from);
  } else main.innerHTML = '<section class="page">' + backLink('#/', '返回首页') + '<p class="empty">没有找到这个页面。</p></section>';
}

function refreshForCurrentCatalog() {
  if (!profile || catalogStatus !== 'ready' || route().page !== 'home') return;
  if (!result?.activityIdsByDirection || result.profileVersion !== profile.version
    || result.catalogVersion !== catalogVersion || result.mode !== catalogMode) {
    refreshRecommendations(true);
  }
}

async function refreshRecommendations(automatic = false) {
  if (!profile || catalogStatus !== 'ready') return;
  const attemptKey = [profile.version, catalogVersion, catalogMode].join(':');
  if (automatic && attempted === attemptKey) return;
  attempted = attemptKey;
  request?.abort();
  const controller = new AbortController();
  request = controller;
  const current = profile.version;
  recommendationState = 'loading';
  lastError = '';
  renderHomeIfVisible();
  try {
    const feedback = Object.entries(userStates).map(([activityId, state]) => ({ activityId, ...state }));
    const rsp = await fetch('/api/connect/recommend', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({ profile, feedback }),
    });
    const payload = await rsp.json();
    if (!rsp.ok || !Array.isArray(payload.recommendations)) throw new Error(payload.error || '推荐暂时无法更新。');
    if (request !== controller || profile.version !== current) return;
    const seen = new Set();
    const rows = payload.recommendations.filter((r) => {
      if (!r || !activities.has(r.activityId) || seen.has(r.activityId) || !Array.isArray(r.matchedDirections)) return false;
      seen.add(r.activityId);
      return true;
    });
    result = { ...payload, recommendations: rows, profileVersion: current, generatedAt: new Date().toISOString() };
    if (filter !== discoveryFilter && Array.isArray(payload.focusDirections) && !payload.focusDirections.includes(filter)) filter = '';
    recommendationState = 'success';
    catalogMode = payload.mode;
    persist();
    announce('推荐已更新。');
  } catch (error) {
    if (controller.signal.aborted || request !== controller) return;
    recommendationState = 'error';
    lastError = error.message || '暂时无法生成推荐。';
    announce(lastError);
  } finally {
    if (request === controller) renderHomeIfVisible();
  }
}

function commit(profileDraft) {
  profile = { ...normalizeProfile(profileDraft), version: (profile?.version || 0) + 1, updatedAt: new Date().toISOString() };
  filter = '';
  persist({ profile });
  go('#/');
  refreshRecommendations();
}

main.addEventListener('submit', (event) => {
  const form = event.target;
  if (form.id === 'login-form' || form.id === 'account-form') {
    event.preventDefault();
    accountAction(event.submitter || form.querySelector('[type="submit"]'), async () => {
      const fields = new FormData(form);
      if (form.id === 'login-form') {
        const password = fields.get('password');
        if (registeringAccount && password !== fields.get('passwordAgain')) throw new Error('两次输入的密码不一致。');
        applyAccount(await accountRequest(registeringAccount ? '/register' : '/password-login', { handle: fields.get('handle'), password }));
        loginHandle = '';
        registeringAccount = false;
        accountNotice = '已登录。';
      } else {
        const payload = { handle: fields.get('handle') };
        const file = fields.get('avatar');
        if (file?.size) payload.avatar = await compressAvatar(file);
        account = (await accountRequest('/settings', payload)).account;
        accountNotice = '账号设置已保存。';
      }
      if (route().page === 'account') render();
    });
    return;
  }
  if (form.id !== 'profile-form' && form.id !== 'focus-form') return;
  event.preventDefault();
  const fields = new FormData(form);
  if (form.id === 'focus-form' && profile) {
    commit({ ...profile, focusDirections: tokens(fields.get('focusDirections')).slice(0, 8), focusManual: true });
    return;
  }
  if (form.id !== 'profile-form') return;
  const chosen = (fieldName) => Array.from(form.querySelectorAll('[data-group="' + fieldName + '"] [aria-pressed="true"]'), (b) => b.dataset.choice);
  const draft = {
    ...(profile || emptyProfile()),
    grade: fields.get('grade'), college: String(fields.get('college')).trim(), major: String(fields.get('major')).trim(),
    interests: [...new Set([...chosen('interests'), ...tokens(fields.get('customInterests'))])],
    careerDirections: chosen('careerDirections'), preferredActivityTypes: chosen('preferredActivityTypes'),
    activityPreferences: chosen('activityPreferences'), personalityDescription: String(fields.get('personalityDescription')).trim(),
    majorOnly: fields.has('majorOnly'), additionalInterests: tokens(fields.get('additionalInterests')),
  };
  if (draft.majorOnly && !draft.major) {
    const input = form.elements.major;
    input.setCustomValidity('请先填写专业，以便限定推荐范围。');
    input.reportValidity();
    input.addEventListener('input', () => input.setCustomValidity(''), { once: true });
    return;
  }
  commit(draft);
});

main.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button || button.disabled) return;
  if (button.hasAttribute('data-filter') || button.hasAttribute('data-discovery')) {
    const next = button.hasAttribute('data-discovery') ? discoveryFilter : button.dataset.filter;
    filter = filter === next ? '' : next;
    render();
    main.querySelector('[data-discovery][aria-pressed="true"], [data-filter][aria-pressed="true"]')?.focus();
    return;
  }
  if (button.dataset.choice) {
    const selected = button.getAttribute('aria-pressed') !== 'true';
    const groupElement = button.closest('[data-group]');
    if (selected && groupElement.dataset.group === 'careerDirections') {
      groupElement.querySelectorAll('[data-choice]').forEach((other) => {
        if (button.dataset.choice === '还没想好' || other.dataset.choice === '还没想好') other.setAttribute('aria-pressed', 'false');
      });
    }
    button.setAttribute('aria-pressed', String(selected));
    return;
  }
  const id = button.dataset.id;
  switch (button.dataset.action) {
    case 'calendar': {
      const activity = activities.get(id);
      if (activity && calendarDates(activity).length) downloadCalendar(activity);
      break;
    }
    case 'toggle-register':
      if (button.form.querySelector('[type="submit"]').disabled) break;
      loginHandle = button.form.elements.handle.value;
      registeringAccount = !registeringAccount;
      accountNotice = '';
      render();
      main.querySelector('[name="handle"]')?.focus();
      break;
    case 'remove-avatar':
      accountAction(button, async () => {
        account = (await accountRequest('/settings', { handle: account.handle, avatar: null })).account;
        accountNotice = '已移除头像。';
        if (route().page === 'account') render();
      });
      break;
    case 'import-guest':
      accountAction(button, async () => {
        if (sendingAccountData || accountSyncFailed) throw new Error('请先完成当前账号数据同步。');
        const imported = await accountRequest('/data', { profile: saved.profile, userStates: saved.userStates, import: true });
        applyAccount({ account, data: imported.data });
        accountNotice = '已导入访客数据，原有账号设置优先保留。';
        if (route().page === 'account') render();
      });
      break;
    case 'retry-sync': syncAccountData(); break;
    case 'logout':
      accountAction(button, async () => {
        if (sendingAccountData || accountSyncFailed) throw new Error('请先完成账号数据同步，再退出登录。');
        await accountRequest('/logout', {});
        applyAccount({ account: null });
        accountNotice = '';
        if (route().page === 'account') render();
      });
      break;
    case 'favorite': {
      if (!activities.has(id)) return;
      const isFavorite = !stateOf(id).isFavorite;
      editState(id, { isFavorite });
      announce(isFavorite ? '已收藏。' : '已取消收藏。');
      render();
      main.querySelector('[data-action="favorite"]')?.focus();
      break;
    }
    case 'schedule':
      if (!activities.has(id) || activities.get(id).archive || stateOf(id).isScheduled ||
        (activities.get(id).registrationStart && Date.parse(activities.get(id).registrationStart) > Date.now())) return;
      editState(id, { isScheduled: true, scheduledAt: new Date().toISOString() });
      announce('已加入日程。');
      if (route().page === 'growth') render();
      else go(route().from === 'growth' ? '#/growth' : '#/');
      break;
    case 'cancel-schedule':
      if (!activities.has(id) || !stateOf(id).isScheduled) return;
      editState(id, { isScheduled: false, scheduledAt: null });
      announce('已取消日程。');
      go(route().from === 'my-schedule' ? '#/my-schedule' : '#/');
      break;
    case 'ignore':
      if (!activities.has(id)) return;
      editState(id, { isIgnored: true });
      announce('已从推荐中隐藏该活动。');
      go('#/');
      break;
    case 'recommend': refreshRecommendations(); break;
    case 'load': loadCatalog(); break;
    case 'auto-focus': if (profile) commit({ ...profile, focusDirections: [], focusManual: false }); break;
  }
});

async function loadCatalog(quiet = false) {
  const hadData = catalogStatus === 'ready';
  if (!quiet || !hadData) {
    catalogStatus = 'loading';
    render();
  }
  try {
    const response = await fetch('/api/connect/activities');
    const body = await response.json();
    if (!response.ok || !Array.isArray(body.activities)) throw new Error('Invalid catalog');
    const changed = body.catalogVersion !== catalogVersion || body.recommendationMode !== catalogMode;
    const counts = new Map((Array.isArray(body.sources) ? body.sources : [])
      .filter((source) => source && Number.isInteger(source.notices) && source.notices >= 0)
      .map((source) => [source.name, source.notices]));
    const sourcesChanged = counts.size !== sourceCounts.size || [...counts].some(([name, count]) => sourceCounts.get(name) !== count);
    activities = new Map(body.activities.map((a) => [a.id, a]));
    sourceCounts = counts;
    catalogMode = body.recommendationMode;
    dataMode = body.dataMode;
    catalogVersion = body.catalogVersion;
    catalogStatus = 'ready';
    if (quiet && hadData) {
      const page = route().page;
      if (page === 'sources' ? !sourcesChanged : (!changed || !['home', 'favorites', 'activity', 'schedule', 'my-schedule', 'growth'].includes(page))) return;
    }
  } catch {
    if (quiet && hadData) return;
    catalogStatus = 'error';
  }
  render();
  refreshForCurrentCatalog();
}

window.addEventListener('hashchange', () => {
  render();
  refreshForCurrentCatalog();
  main.focus({ preventScroll: true });
  window.scrollTo(0, 0);
});
window.setInterval(() => { if (!document.hidden) loadCatalog(true); }, 120000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) loadCatalog(true); });
window.addEventListener('online', syncAccountData);
loadCatalog();
loadAccount();
