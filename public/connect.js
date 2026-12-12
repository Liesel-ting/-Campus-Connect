'use strict';

const main = document.querySelector('#main');
const announcement = document.querySelector('#announcement');
const storageKey = 'campus-connect:v1';
const choices = {
  interests: ['设计', '写作', '编程', '摄影', '音乐', '运动', '阅读', '视频剪辑', '外语', '创业', '手工', '演讲辩论'],
  careerDirections: ['升学考研', '就业', '考公', '考编', '创业', '还没想好'],
  preferredActivityTypes: ['学科竞赛', '创新创业', '讲座培训', '社会实践', '志愿服务', '文体活动', '科研项目', '职业发展'],
  activityPreferences: ['线上', '线下', '个人', '团队', '长期', '短期'],
};
const emptyProfile = () => ({
  grade: '', college: '', major: '', interests: [], careerDirections: [], preferredActivityTypes: [],
  activityPreferences: [], personalityDescription: '', majorOnly: false, additionalInterests: [],
  focusDirections: [], focusManual: false, version: 0,
});
let saved;
try { saved = JSON.parse(localStorage.getItem(storageKey) || '{}') || {}; }
catch { saved = {}; }
let profile = saved.profile && typeof saved.profile === 'object' ? { ...emptyProfile(), ...saved.profile } : null;
let userStates = saved.userStates && typeof saved.userStates === 'object' ? saved.userStates : {};
let result = saved.result && Array.isArray(saved.result.recommendations) ? saved.result : null;
let activities = new Map();
let catalogStatus = 'loading';
let catalogMode = 'demo';
let dataMode = 'demo';
let catalogVersion = '';
let recommendationState = 'idle';
let lastError = '';
let filter = '';
let request = null;
let attempted = '';

function persist() {
  try { localStorage.setItem(storageKey, JSON.stringify({ profile, userStates, result })); }
  catch { announce('浏览器未允许保存，刷新后有些设置可能丢失。'); }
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
  persist();
}
function route() {
  const value = location.hash.slice(1) || '/';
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
    + '</span><span class="detail-link">详情 <span aria-hidden="true">→</span></span></div></a>';
}

function timeline() {
  const upcoming = Array.from(activities.values())
    .filter((a) => stateOf(a.id).isScheduled && !happened(a.eventEndTime || a.eventStartTime))
    .sort((a, b) => (a.eventStartTime ? Date.parse(a.eventStartTime) : Infinity) - (b.eventStartTime ? Date.parse(b.eventStartTime) : Infinity));
  if (!upcoming.length) return '<p class="empty intro">暂无近期日程</p>';
  return '<ol class="timeline">' + upcoming.map((a) => {
    const time = dates(a.eventStartTime);
    return '<li><a href="#/schedule/' + encodeURIComponent(a.id) + '"><span><span class="event-day">'
      + (time ? esc(time.short) : '时间待定') + '</span>' + (time ? '<span class="event-week">' + esc(time.week) + '</span>' : '')
      + '</span><span><span class="event-name">' + esc(a.title) + '</span><span class="event-location">'
      + esc(a.location || '地点待定') + '</span></span></a></li>';
  }).join('') + '</ol>';
}

function recommendationNotice() {
  if (recommendationState === 'loading') return '<p class="notice" role="status">正在为你筛选适合的活动……</p>';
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

function filters() {
  const source = profile?.focusManual ? profile.focusDirections : result?.focusDirections || profile?.focusDirections || [];
  const items = Array.isArray(source) ? source : [];
  return '<div class="filters" aria-label="关注方向"><button type="button" class="chip" data-filter="" aria-pressed="'
    + (filter === '') + '">全部</button>'
    + items.map((item) => '<button type="button" class="chip" data-filter="' + esc(item) + '" aria-pressed="'
      + (item === filter) + '">' + esc(item) + '</button>').join('')
    + '<a href="#/focus" class="quiet-link edit-focus">修改方向 <span aria-hidden="true">↗</span></a></div>';
}

function home() {
  let list;
  const officialData = dataMode === 'official';
  const all = Array.from(activities.values());
  const history = all.filter((a) => a.archive);
  const upcoming = all.filter((a) => !a.archive);
  if (catalogStatus === 'loading') list = '<p class="empty">正在加载活动…</p>';
  else if (catalogStatus === 'error') list = '<p class="empty">活动暂时无法加载。 <button type="button" class="text-button" data-action="load">重试</button></p>';
  else if (!profile) list = '<div class="empty intro"><p>完善个人档案，获取个性化推荐。</p><a class="button primary" href="#/profile">完善个人档案</a></div>';
  else {
    const entries = (result?.recommendations || [])
      .filter((r) => activities.has(r.activityId) && !activities.get(r.activityId).archive
        && !happened(activities.get(r.activityId).registrationDeadline) && !stateOf(r.activityId).isIgnored)
      .filter((r) => !filter || r.matchedDirections.includes(filter));
    list = filters() + recommendationNotice();
    if (entries.length) list += '<div class="cards">' + entries.map((r) => card(activities.get(r.activityId))).join('') + '</div>';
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
  if (officialData && competitions.length) {
    list += '<details class="history competitions"' + (!result?.recommendations.length ? ' open' : '')
      + '><summary>近期校外竞赛 <span class="quiet">' + competitions.length + '</span></summary><div class="cards">'
      + competitions.map((a) => card(a)).join('') + '</div></details>';
  }
  if (officialData && history.length) {
    list += '<details class="history"' + (!upcoming.length ? ' open' : '') + '><summary>官网历史活动 <span class="quiet">'
      + history.length + '</span></summary><div class="cards">'
      + history.map((a) => card(a)).join('') + '</div></details>';
  }
  const dataLabel = officialData ? (all.some((a) => a.scope === '校外竞赛') ? '校园官网与竞赛平台' : '官网活动') : '演示活动';
  const currentMode = result?.catalogVersion === catalogVersion && result?.recommendations.length ? result.mode : null;
  const sample = dataLabel + (currentMode === 'deepseek' ? ' · DeepSeek 推荐' : currentMode === 'demo' ? ' · 模拟推荐' : '');
  return '<div class="home-grid"><section><div class="section-title"><h1>为你推荐</h1><span class="sample-label">'
    + sample + '</span></div>' + list + '</section>'
    + '<section class="schedule"><div class="section-title"><h2>近期日程</h2></div>' + timeline() + '</section></div>';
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

function official(value, sourceName) {
  try {
    const url = new URL(value || '');
    if (url.protocol === 'https:' || url.protocol === 'http:') {
      return '<a class="source-link" href="' + esc(url.href) + '" target="_blank" rel="noopener noreferrer">'
        + esc(sourceName || '查看官方通知') + ' ↗</a>';
    }
  } catch { /* No public link for sample records. */ }
  return '<span class="quiet">演示数据，暂无官方链接</span>';
}
function fact(label, html) { return '<div><dt>' + label + '</dt><dd>' + html + '</dd></div>'; }

function detail(activity, schedule, from) {
  if (!activity) return '<section class="page">' + backLink('#/', '返回首页') + '<p class="empty">没有找到这项活动。</p></section>';
  const state = stateOf(activity.id);
  const start = dates(activity.eventStartTime);
  const [stateLabel, kind] = statusOf(activity);
  const rec = result?.recommendations.find((r) => r.activityId === activity.id);
  const topics = Array.isArray(rec?.topicTags) ? rec.topicTags : [];
  const reason = !schedule && rec
    ? '<div class="reason"><strong>' + (result.mode === 'demo' ? '演示推荐理由' : 'AI 推荐理由') + '</strong><p>'
      + esc(rec.reason) + '</p>' + (rec.notes ? '<p class="quiet small">' + esc(rec.notes) + '</p>' : '')
      + (topics.length ? '<p class="quiet small">' + (result.mode === 'demo' ? '主题：' : 'AI 归类：')
        + esc(topics.join(' · ')) + '</p>' : '') + '</div>' : '';
  const facts = (schedule ? '' : fact('报名对象', esc(activity.eligibility || '待确认'))
      + (activity.registrationStart ? fact('报名开始时间', esc(dates(activity.registrationStart)?.full || '待确认')) : '')
      + fact('报名截止时间', esc(dates(activity.registrationDeadline)?.full || '待确认')))
    + fact('活动时间', esc(start?.full || '时间待定'))
    + fact('活动地点', esc(activity.location || '待确认'))
    + (schedule ? fact('日程状态', '<span class="state" data-kind="' + kind + '">' + stateLabel + '</span>')
      : fact('报名方式', esc(activity.registrationMethod || '待确认')))
    + fact('官方通知来源', official(activity.sourceUrl, activity.sourceName));
  const id = esc(activity.id);
  const cancelSchedule = state.isScheduled
    ? '<div class="actions"><button type="button" class="button" data-action="cancel-schedule" data-id="' + id
      + '">取消日程</button></div>' : '';
  const actions = schedule ? cancelSchedule : '<div class="actions">'
    + '<button type="button" class="button" data-action="favorite" data-id="' + id + '">'
    + (state.isFavorite ? '取消收藏' : '☆ 收藏活动') + '</button>'
    + (activity.archive || (activity.registrationStart && Date.parse(activity.registrationStart) > Date.now()) ? ''
      : '<button type="button" class="button primary" data-action="schedule" data-id="' + id + '"'
      + (state.isScheduled ? ' disabled>已加入日程' : '>加入日程') + '</button>')
    + '<button type="button" class="button subtle" data-action="ignore" data-id="' + id + '"'
    + (state.isIgnored ? ' disabled>已标记不感兴趣' : '>不感兴趣') + '</button></div>';
  return '<section class="page">' + (from === 'favorites' ? backLink('#/favorites', '返回收藏') : backLink('#/', '返回首页'))
    + '<div class="page-head"><p class="category">' + esc(activity.category) + '</p><h1>' + esc(activity.title) + '</h1></div>'
    + reason + '<p class="description">' + esc(activity.description || '暂无活动介绍。') + '</p>'
    + '<dl class="facts">' + facts + '</dl>' + actions + '</section>';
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
  for (const [id, page] of [['nav-favorites', 'favorites'], ['nav-profile', 'profile']]) {
    const el = document.getElementById(id);
    if (r.page === page) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current');
  }
  if (r.page === 'home') main.innerHTML = home();
  else if (r.page === 'favorites') main.innerHTML = favorites();
  else if (r.page === 'profile') main.innerHTML = profilePage();
  else if (r.page === 'focus') main.innerHTML = focusPage();
  else if (r.page === 'activity' || r.page === 'schedule') {
    main.innerHTML = catalogStatus === 'loading' ? '<p class="quiet">正在加载活动…</p>'
      : detail(activities.get(r.id), r.page === 'schedule', r.from);
  } else main.innerHTML = '<section class="page">' + backLink('#/', '返回首页') + '<p class="empty">没有找到这个页面。</p></section>';
}

function refreshForCurrentCatalog() {
  if (!profile || catalogStatus !== 'ready' || route().page !== 'home') return;
  if (!result || result.profileVersion !== profile.version || result.catalogVersion !== catalogVersion || result.mode !== catalogMode) {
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
    if (Array.isArray(payload.focusDirections) && !payload.focusDirections.includes(filter)) filter = '';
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
  profile = { ...profileDraft, version: (profile?.version || 0) + 1, updatedAt: new Date().toISOString() };
  filter = '';
  persist();
  go('#/');
  refreshRecommendations();
}

main.addEventListener('submit', (event) => {
  const form = event.target;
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
  if (button.hasAttribute('data-filter')) {
    filter = filter === button.dataset.filter ? '' : button.dataset.filter;
    render();
    main.querySelectorAll('[data-filter]').forEach((item) => { if (item.dataset.filter === filter) item.focus(); });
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
      announce('已加入近期日程。');
      go('#/');
      break;
    case 'cancel-schedule':
      if (!activities.has(id) || !stateOf(id).isScheduled) return;
      editState(id, { isScheduled: false, scheduledAt: null });
      announce('已取消日程。');
      go('#/');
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
    activities = new Map(body.activities.map((a) => [a.id, a]));
    catalogMode = body.recommendationMode;
    dataMode = body.dataMode;
    catalogVersion = body.catalogVersion;
    catalogStatus = 'ready';
    if (quiet && hadData && (!changed || !['home', 'favorites'].includes(route().page))) return;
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
loadCatalog();
