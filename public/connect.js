'use strict';

const main = document.querySelector('#main');
const announcement = document.querySelector('#announcement');
document.querySelector('.skip').addEventListener('click', () => main.focus());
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
  ['微信公众号', [
    '珠科体院', '珠科电子芯', '珠科健康', '珠科设计建筑家', '珠科旅游与公共管理学院',
    '珠科生命科学学院', '珠科IT青年', '珠海科技学院招生就业', 'ZCST创新创业', '珠科大数据学院',
    '珠科物流', '珠科商学院', '珠科青年', '珠科学声', '珠科音舞', '朝夕外语', '我爱竞赛网', '赛氪',
  ].map((name) => [name])],
];
const competitionDirectory = [
  ["米兰设计周--中国高校设计学科师生优秀作品展", "美术设计与建筑学院"],
  ["全国大学生数字媒体科技作品及创意竞赛", "美术设计与建筑学院"],
  ["未来设计师 · 全国高校数字艺术设计大赛", "美术设计与建筑学院"],
  ["中国好创意暨全国数字艺术设计大赛", "美术设计与建筑学院"],
  ["“学创杯”全国大学生创业综合模拟大赛", "商学院"],
  ["全国高等院校数智化企业经营沙盘大赛", "商学院"],
  ["全国企业竞争模拟大赛", "商学院"],
  ["iCAN大学生创新创业大赛", "商学院"],
  ["全国高校商业精英挑战赛-⑤会计与商业管理案例竞赛", "商学院"],
  ["“大唐杯”全国大学生新一代信息通信技术大赛", "电子信息工程学院"],
  ["全国大学生电子设计竞赛", "电子信息工程学院"],
  ["全国大学生集成电路创新创业大赛", "电子信息工程学院"],
  ["蓝桥杯全国软件和信息技术专业人才大赛", "电子信息工程学院"],
  ["中国高校计算机大赛-①大数据挑战赛、②团体程序设计天梯赛、③移动应用创新赛、④网络技术挑战赛、⑤人工智能创意赛", "计算机学院"],
  ["中国机器人及人工智能大赛", "计算机学院"],
  ["蓝桥杯全国软件和信息技术专业人才大赛", "计算机学院"],
  ["全球校园人工智能算法精英大赛", "计算机学院"],
  ["中国大学生计算机设计大赛", "计算机学院"],
  ["尖烽时刻全国酒店管理模拟大赛", "旅游与公共管理学院"],
  ["“陆由杯”全国数字化社会工作创新大赛", "旅游与公共管理学院"],
  ["全国高等院校高尔夫球冠军赛暨全国运动训练竞赛联盟高尔夫球锦标赛", "旅游与公共管理学院"],
  ["中国大学生高尔夫球锦标赛", "旅游与公共管理学院"],
  ["全国高校商业精英挑战赛-①品牌策划竞赛、②会展专业创新创业实践竞赛", "旅游与公共管理学院"],
  ["全国三维数字化创新设计大赛", "智能制造与航空学院"],
  ["睿抗机器人开发者大赛(RAICOM)", "智能制造与航空学院"],
  ["广东省工科大学生实验综合技能竞赛", "智能制造与航空学院"],
  ["中国大学生飞行器设计创新大赛", "智能制造与航空学院"],
  ["中国国际飞行器设计挑战赛", "智能制造与航空学院"],
  ["全国大学生广告艺术大赛", "文学院"],
  ["全国大学生文学作品大赛", "文学院"],
  ["全国汉语国际教育专业综合技能大赛", "文学院"],
  ["“外教社杯”全国高校学生跨文化能力大赛", "外国语学院"],
  ["外研社全国大学生英语系列赛-①英语演讲、②英语辩论、③英语写作、④英语阅读", "外国语学院"],
  ["“CATTI杯”全国翻译大赛", "外国语学院"],
  ["全国大学生外语能力大赛-多语种组", "外国语学院"],
  ["iCAN大学生创新创业大赛-“亿学杯”跨境数字营销挑战赛", "外国语学院"],
  ["全国大学生化工设计竞赛", "生命科学学院"],
  ["全国大学生化工实验大赛", "生命科学学院"],
  ["全国大学生化学实验创新设计大赛", "生命科学学院"],
  ["全国大学生生命科学竞赛(CULSC)", "生命科学学院"],
  ["广东省大学生生物化学实验技能大赛", "生命科学学院"],
  ["“工行杯”全国大学生金融科技创新大赛", "金融与贸易学院"],
  ["全国大学生统计建模大赛", "金融与贸易学院"],
  ["全国高校商业精英挑战赛-③国际贸易竞赛", "金融与贸易学院"],
  ["全国高校经济决策虚仿实验大赛", "金融与贸易学院"],
  ["全国大学生电子商务“创新、创意及创业”挑战赛", "物流管理与工程学院"],
  ["中国大学生工程实践与创新能力大赛--企业运营仿真赛道", "物流管理与工程学院"],
  ["全国高校商业精英挑战赛-④创新创业竞赛", "物流管理与工程学院"],
  ["广东省本科高校师范生教学技能大赛", "音乐舞蹈学院"],
  ["广东省校际管乐节", "音乐舞蹈学院"],
  ["粤港澳大湾区大学生艺术节", "音乐舞蹈学院"],
  ["国韵杯民族器乐艺术展演", "音乐舞蹈学院"],
  ["“寻康杯”全国健康服务与管理情景模拟沙盘竞赛", "健康学院"],
  ["全国大学生田径锦标赛", "体育科学学院"],
  ["中国大学生跆拳道锦标赛", "体育科学学院"],
  ["华为ICT大赛", "大数据学院"],
  ["全国大学生市场调查与分析大赛", "大数据学院"],
  ["全国大学生数学建模竞赛", "大数据学院"],
  ["全国大学生物理实验竞赛", "大数据学院"],
  ["全国大学生数学竞赛", "大数据学院"],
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
let saved = {};
let profile = null;
let userStates = {};
let result = null;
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
let pendingAccountData = {};
let sendingAccountData = null;
let syncPromise = null;
let accountSyncFailed = false;
let accountEpoch = 0;
let sessionCheck = 0;
const sessionEvent = storageKey + ':session-change';
const authDismissed = storageKey + ':auth-dismissed';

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
  const merged = { ...before, ...after, userStates: states };
  if (after.profile && !after.result) delete merged.result;
  return merged;
}

function accountStorageKey() { return storageKey + ':pending:' + account.id; }
function hasChanges(data) {
  return Boolean(data.profile || data.result || Object.keys(data.userStates || {}).length);
}

// Only an unsent change belongs in the per-account retry queue. Never copy the
// current account, its password or its session cookie into the guest snapshot.
function rememberAccountData() {
  const changes = mergeAccountData(sendingAccountData || {}, pendingAccountData);
  try {
    if (hasChanges(changes)) sessionStorage.setItem(accountStorageKey(), JSON.stringify(changes));
    else sessionStorage.removeItem(accountStorageKey());
    localStorage.removeItem(accountStorageKey()); // Older releases queued changes here.
  } catch { /* Retain the in-memory queue if storage is disabled. */ }
}

async function accountRequest(path = '', data, signal) {
  const epoch = accountEpoch;
  const scoped = ['/settings', '/data', '/logout', '/growth'].includes(path);
  if (scoped && (!account || (data.owner && data.owner !== account.id))) throw new Error('账号已切换。');
  const options = {cache:'no-store', signal:signal || AbortSignal.timeout(path === '/growth' ? 45000 : 15000)};
  if (data !== undefined) {
    options.method = 'POST';
    options.headers = { 'Content-Type':'application/json' };
    options.body = JSON.stringify(scoped ? {...data, owner:account.id} : data);
  }
  let response;
  try { response = await fetch('/api/connect/account' + path, options); }
  catch { throw new Error('连接失败，请检查网络后重试。'); }
  const payload = await response.json().catch(() => null);
  if (scoped && epoch !== accountEpoch) throw new Error('账号已切换。');
  if (scoped && (response.status === 401 || response.status === 403)) {
    changeSession({account:null}, response.status === 401);
    announce('登录状态已变更，请重新登录。');
    if (response.status === 403) loadAccount();
    throw new Error('登录状态已变更，请重新登录。');
  }
  if (!response.ok || !payload || (path === '' && !Object.hasOwn(payload,'account'))) {
    const error = new Error((response.status < 500 && payload?.error) || (response.status === 429 ? '操作过于频繁，请稍后再试。' : '账号服务暂不可用，请稍后重试。'));
    error.status = response.status;
    throw error;
  }
  return payload;
}

function syncAccountData() {
  if (!account || syncPromise || !hasChanges(pendingAccountData)) return syncPromise;
  const epoch = accountEpoch;
  syncPromise = (async () => {
    while (epoch === accountEpoch && hasChanges(pendingAccountData)) {
      const batch = sendingAccountData = pendingAccountData;
      pendingAccountData = {};
      try {
        await accountRequest('/data', batch);
        if (epoch !== accountEpoch) return;
        accountSyncFailed = false;
      } catch {
        if (epoch !== accountEpoch) return;
        pendingAccountData = mergeAccountData(batch, pendingAccountData);
        accountSyncFailed = true;
        announce('账号数据同步失败，可在账号设置中重试。');
      }
      sendingAccountData = null;
      rememberAccountData();
      if (accountSyncFailed) break;
    }
  })().finally(() => {
    if (epoch !== accountEpoch) return;
    syncPromise = null;
    if (route().page === 'account' && !main.contains(document.activeElement)) render();
  });
  return syncPromise;
}

function applyAccount(payload) {
  accountEpoch++;
  sessionCheck++;
  growth.reset();
  request?.abort();
  request = null;
  if (account && account.id !== payload.account?.id) {
    try { sessionStorage.removeItem(accountStorageKey()); } catch {}
  }
  account = payload.account;
  result = null;
  filter = '';
  attempted = '';
  recommendationState = 'idle';
  accountNotice = '';
  lastError = '';
  pendingAccountData = {};
  accountSyncFailed = false;
  sendingAccountData = syncPromise = null;
  joinedActivity = readingPosition = null;
  dismissFeedback();
  try { saved = JSON.parse(localStorage.getItem(storageKey) || '{}') || {}; } catch {}
  let data;
  if (account) {
    try {
      pendingAccountData = JSON.parse(sessionStorage.getItem(accountStorageKey()) || localStorage.getItem(accountStorageKey()) || '{}') || {};
    } catch { pendingAccountData = {}; }
    data = mergeAccountData(payload.data || {}, pendingAccountData);
    rememberAccountData();
    syncAccountData();
  } else data = saved;
  profile = normalizeProfile(data.profile);
  userStates = data.userStates || {};
  result = Array.isArray(data.result?.recommendations) ? data.result : null;
}

function changeSession(payload, notify = false) {
  applyAccount(payload);
  accountReady = true;
  if (account || notify) markAuthSeen();
  if (notify) {
    // Other tabs re-read their HttpOnly session, no personal data in the signal.
    try { localStorage.setItem(sessionEvent, crypto.randomUUID()); } catch {}
  }
  render();
  refreshForCurrentCatalog();
  if (account && authDialog.open) closeAuth();
}

async function loadAccount() {
  const check = ++sessionCheck;
  let payload;
  try { payload = await accountRequest(); }
  catch {
    if (check !== sessionCheck || accountReady) return;
    changeSession({account:null});
    accountNotice = '账号服务暂不可用，可以继续以访客身份浏览。';
    return;
  }
  if (check !== sessionCheck) return;
  if (!accountReady || (payload.account?.id || null) !== (account?.id || null)) {
    changeSession(payload);
  }
}

window.addEventListener('storage', event => {
  if (event.key !== sessionEvent) return;
  markAuthSeen();
  if (account) changeSession({account:null});
  loadAccount();
});
window.addEventListener('pageshow', event => { if (event.persisted) loadAccount(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && accountReady) loadAccount(); });

// Keep the dialog outside #main so catalog updates and route changes never
// replace a form while someone is typing.
const authDialog = document.querySelector('#auth-dialog');
const authForm = document.querySelector('#login-form');
const authSubmit = authForm.querySelector('.auth-submit');
const authError = document.querySelector('#auth-error');
const profileIcon = document.querySelector('#nav-profile');
const authFields = authForm.elements;
let authOpener, authJob;
let authMode = 'login';
let requestedProfileLogin = false;
let authSeen = false;
function markAuthSeen() {
  authSeen = true;
  try { sessionStorage.setItem(authDismissed, '1'); } catch {}
}
function hasSeenAuth() {
  try { return authSeen || sessionStorage.getItem(authDismissed) === '1'; }
  catch { return authSeen; }
}
function authMessage(message = '', field) {
  authError.hidden = !message;
  authError.textContent = message;
  for (const input of authForm.querySelectorAll('input')) input.removeAttribute('aria-invalid');
  if (field) {
    field.setAttribute('aria-invalid','true');
    field.focus();
  }
  if (message) authError.scrollIntoView({block:'nearest'});
}
function revealPassword(button, visible) {
  const input = authFields[button.dataset.reveal];
  input.type = visible ? 'text' : 'password';
  button.setAttribute('aria-pressed', String(visible));
  button.setAttribute('aria-label', (visible ? '隐藏' : '显示') + (input.name === 'password' ? '密码' : '确认密码'));
}
function setAuthBusy(busy) {
  authSubmit.disabled = busy;
  authSubmit.setAttribute('aria-busy', String(busy));
  authSubmit.textContent = authMode === 'register' ? (busy ? '注册中…' : '注册') : (busy ? '登录中…' : '登录');
  for (const el of authDialog.querySelectorAll('[data-auth-mode],[data-reveal]')) el.disabled = busy;
  for (const input of authForm.querySelectorAll('input')) input.readOnly = busy;
}
function setAuthMode(mode) {
  authMode = mode;
  const register = mode === 'register';
  for (const tab of authDialog.querySelectorAll('[data-auth-mode]')) {
    tab.setAttribute('aria-pressed', String(tab.dataset.authMode === mode));
  }
  for (const button of authForm.querySelectorAll('[data-reveal]')) revealPassword(button, false);
  authFields.password.autocomplete = register ? 'new-password' : 'current-password';
  authFields.passwordAgain.required = register;
  authFields.passwordAgain.disabled = !register;
  if (!register) authFields.passwordAgain.value = '';
  document.querySelector('#auth-confirm').hidden = !register;
  authMessage();
  setAuthBusy(false);
}
function fitAuthViewport() {
  const view = window.visualViewport;
  if (!authDialog.open || !view || view.scale !== 1) return;
  authDialog.style.setProperty('--auth-viewport-height', view.height + 'px');
  authDialog.style.setProperty('--auth-viewport-top', view.offsetTop + 'px');
  if (authDialog.contains(document.activeElement)) document.activeElement.scrollIntoView({block:'nearest'});
}
function openAuth(opener) {
  requestedProfileLogin = false;
  if (account || authDialog.open || document.querySelector('.g-dialog[open]')) return;
  authOpener = opener;
  authForm.reset();
  setAuthMode('login');
  authDialog.showModal();
  authDialog.scrollTop = 0;
  // Avoid summoning the keyboard on touch devices before the first tap.
  (matchMedia('(pointer:coarse)').matches ? authDialog.querySelector('.auth-close') : authFields.email).focus({preventScroll:true});
  fitAuthViewport();
  window.visualViewport?.addEventListener('resize',fitAuthViewport);
  window.visualViewport?.addEventListener('scroll',fitAuthViewport);
}
function closeAuth() {
  markAuthSeen();
  authJob?.abort();
  authJob = null;
  window.visualViewport?.removeEventListener('resize',fitAuthViewport);
  window.visualViewport?.removeEventListener('scroll',fitAuthViewport);
  authDialog.close();
  authForm.reset();
  for (const el of authForm.querySelectorAll('input')) el.value = '';
  const target = authOpener?.isConnected ? authOpener : main.querySelector('.account-entry button') || main;
  target.focus({preventScroll:true});
  authOpener = null;
}

authDialog.addEventListener('cancel', event => { event.preventDefault(); closeAuth(); });
authDialog.addEventListener('keydown', event => {
  if (event.key !== 'Tab') return;
  const items = [...authDialog.querySelectorAll('button:enabled,input:enabled')].filter(e => e.getClientRects().length);
  const first = items[0], last = items.at(-1);
  if (!items.includes(document.activeElement) || document.activeElement === (event.shiftKey ? first : last)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
});
authDialog.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button || button.disabled) return;
  if (button.hasAttribute('data-auth-close')) closeAuth();
  else if (button.dataset.authMode && authMode !== button.dataset.authMode) setAuthMode(button.dataset.authMode);
  else if (button.dataset.reveal) revealPassword(button, button.getAttribute('aria-pressed') !== 'true');
});
authForm.addEventListener('input', () => { if (!authError.hidden) authMessage(); });
function validEmailAddress(value) {
  const [local, domain, extra] = value.split('@');
  return value.length <= 254 && extra === undefined && local.length <= 64 &&
    /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/i.test(local) && !/^\.|\.$|\.\./.test(local) &&
    domain?.includes('.') && domain.split('.').every(part => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part));
}
authForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (authJob || !authDialog.open || account) return;
  const { email, password, passwordAgain } = authFields;
  const identifier = email.value.trim();
  const register = authMode === 'register';
  // Previously registered IDs can continue using the original login endpoint.
  const legacy = !register && /^[\p{L}\p{N}_-]{3,24}$/u.test(identifier.normalize('NFC'));
  if (!identifier) return authMessage('请输入邮箱。', email);
  if (!legacy && !validEmailAddress(identifier)) return authMessage('请输入正确的邮箱地址。', email);
  if (!password.value) return authMessage('请输入密码。', password);
  if (password.value.length < 10 || password.value.length > 128) return authMessage('密码长度须为 10–128 个字符。', password);
  if (register && !passwordAgain.value) return authMessage('请再次输入密码。', passwordAgain);
  if (register && password.value !== passwordAgain.value) return authMessage('两次输入的密码不一致。', passwordAgain);
  authMessage();
  const job = authJob = new AbortController();
  const timeout = setTimeout(() => job.abort(), 20000);
  setAuthBusy(true);
  try {
    const credentials = { [legacy ? 'handle' : 'email']:identifier, password:password.value };
    const payload = await accountRequest(register ? '/register' : '/password-login', credentials, job.signal);
    if (job !== authJob) return;
    if (!payload.account?.id) throw new Error('登录未完成，请重试。');
    changeSession(payload, true);
  } catch (error) {
    if (authJob !== job) return;
    authMessage(error.message, error.status === 409 ? email : error.status === 401 ? password : null);
  } finally {
    clearTimeout(timeout);
    if (authJob === job) {
      authJob = null;
      setAuthBusy(false);
    }
  }
});

profileIcon.addEventListener('click', event => {
  if (account || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (route().page !== 'profile') {
    requestedProfileLogin = true;
    location.hash = '#/profile';
  } else if (accountReady) openAuth(profileIcon);
  else requestedProfileLogin = true;
});

let toastTimer;
// Clear transient feedback when the next interaction begins.
function dismissFeedback() {
  if (announcement.textContent) announcement.textContent = '';
}
document.addEventListener('pointerdown', dismissFeedback, true);
document.addEventListener('keydown', dismissFeedback, true);
function announce(text) {
  clearTimeout(toastTimer);
  announcement.textContent = text;
  toastTimer = setTimeout(() => { announcement.textContent = ''; }, text.length > 15 ? 6000 : 2600);
}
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
    month: format({year:'numeric', month:'long'}),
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

// Both entry points share the eligibility check and the existing account/guest writer.
function acceptsSchedule(activity) {
  return !activity.archive && !(activity.registrationStart && Date.parse(activity.registrationStart) > Date.now());
}

function setScheduled(id, enabled) {
  const activity = activities.get(id);
  if (!activity || Boolean(stateOf(id).isScheduled) === enabled || (enabled && !acceptsSchedule(activity))) return false;
  editState(id, { isScheduled: enabled, scheduledAt: enabled ? new Date().toISOString() : null });
  if (enabled) showScheduleChange(id);
  else joinedActivity = null;
  announce(enabled ? '已加入日程。' : '已取消日程。');
  return true;
}

function entryMeta(activity) {
  const [label, kind] = statusOf(activity);
  const deadline = dates(activity.registrationDeadline);
  const event = dates(activity.eventStartTime);
  const posted = dates(activity.publishedAt);
  const date = activity.archive ? event || posted : deadline || event;
  const dateLabel = activity.archive ? (event ? '举办' : posted ? '发布' : '')
    : deadline ? '截止' : event ? '开赛' : '截止待确认';
  const location = activity.location || (activity.archive ? activity.organizer : '地点待定');
  const changed = noticeChanged(activity) && (stateOf(activity.id).isFavorite || stateOf(activity.id).isScheduled);
  const meta = [(date ? date.short + ' ' : '') + dateLabel, activity.category,
    activity.scope === '校外竞赛' ? activity.scope : '', location];
  return meta.filter(Boolean).map(value => '<span>' + esc(value) + '</span>').join('')
    + '<span class="state" data-kind="' + kind + '">' + label + '</span>'
    + (changed ? '<span class="notice-change">通知有更新</span>' : '');
}

function card(activity, from = 'home') {
  const joined = Boolean(stateOf(activity.id).isScheduled);
  const action = joined ? '移出日程' : '加入日程';
  const button = joined || acceptsSchedule(activity)
    ? `<button class="quick" type="button" data-action="quick-schedule" data-id="${esc(activity.id)}"
          aria-label="${action}，${esc(activity.title)}" title="${action}" aria-pressed="${joined}">
        <span aria-hidden="true"><svg width="16" height="16" viewBox="0 0 16 16">
          <path class="plus" d="M3.5 8h9M8 3.5v9"/><path class="tick" d="m4 8 3 3 5-6"/>
        </svg></span>
      </button>` : '';
  return `<div class="entry">
    <a class="card" href="#/activity/${encodeURIComponent(activity.id)}?from=${from}">
      <h3>${esc(activity.title)}</h3>
      <span class="card-meta">${entryMeta(activity)}</span>
    </a>${button}</div>`;
}

// A recommendation can also be in an official list. Keep both controls in sync
// without replacing the focused button or rebuilding a long catalogue.
function toggleFromList(id) {
  const joined = !stateOf(id).isScheduled;
  if (!setScheduled(id, joined)) return;
  const activity = activities.get(id);
  const action = joined ? '移出日程' : '加入日程';
  for (const control of main.querySelectorAll('.quick')) {
    if (control.dataset.id !== id) continue;
    control.setAttribute('aria-pressed', String(joined));
    control.setAttribute('aria-label', action + '，' + activity.title);
    control.title = action;
    control.closest('.entry').querySelector('.card-meta').innerHTML = entryMeta(activity);
    if (!joined && !acceptsSchedule(activity)) control.remove();
  }
  const agenda = main.querySelector('.agenda');
  if (agenda) agenda.innerHTML = timeline();
}

// Only animate a new entry if it really appears in the existing schedule.
let joinedActivity;
function showScheduleChange(id) {
  const marker = joinedActivity = { id };
  window.setTimeout(() => {
    if (joinedActivity !== marker) return;
    joinedActivity = null;
    main.querySelector('.just-added')?.classList.remove('just-added');
    main.querySelector('.joined')?.remove();
  }, 3600);
}

function timeline(fromSchedule = false) {
  const upcoming = Array.from(activities.values())
    .filter((a) => stateOf(a.id).isScheduled && !happened(a.eventEndTime || a.eventStartTime))
    .sort((a, b) => (a.eventStartTime ? Date.parse(a.eventStartTime) : Infinity) - (b.eventStartTime ? Date.parse(b.eventStartTime) : Infinity));
  if (!upcoming.length) return '<p class="empty intro">暂无日程</p>';
  const groups = new Map();
  for (const a of upcoming) {
    const time = dates(a.eventStartTime);
    const added = !fromSchedule && joinedActivity?.id === a.id;
    const group = fromSchedule ? time?.month || '时间待定' : '';
    if (!groups.has(group)) groups.set(group, []);
    const day = time ? time.short : fromSchedule ? '待定' : '时间待定';
    const feedback = added ? '<span class="joined">已加入</span>' : '';
    const date = `<span class="event-day">${esc(day)}${feedback}</span>`;
    const location = `<span class="event-location">${esc(a.location || '地点待定')}</span>`;
    const name = `<span class="event-name">${esc(a.title)}</span>`;
    const changed = noticeChanged(a) ? '<span class="notice-change">通知有更新</span>' : '';
    const content = fromSchedule
      ? `<span class="calendar-date">${date}${time ? `<span class="event-location">${esc(time.week)}</span>` : ''}</span>
        <span>${name}${location}${changed}</span>`
      : `${date}${name}${location}${changed}`;
    groups.get(group).push(`<li${added ? ' class="just-added"' : ''}>
      <a href="#/schedule/${encodeURIComponent(a.id)}${fromSchedule ? '?from=my-schedule' : ''}">${content}</a>
    </li>`);
  }
  if (!fromSchedule) return '<ol class="timeline">' + groups.get('').join('') + '</ol>';
  return Array.from(groups, ([month, entries]) =>
    `<section class="month"><h2>${esc(month)}</h2><ol class="month-group surface">${entries.join('')}</ol></section>`
  ).join('');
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
  return '<div class="filters" role="group" aria-label="关注方向"><button type="button" class="chip" data-filter="" aria-pressed="'
    + (filter === '') + '">全部</button>'
    + items.map((item) => '<button type="button" class="chip" data-filter="' + esc(item) + '" aria-pressed="'
      + (item === filter) + '">' + esc(item) + '</button>').join('')
    + (!profile.majorOnly ? '<button type="button" class="chip" data-discovery aria-pressed="'
      + (filter === discoveryFilter) + '">发现更多</button>' : '')
    + '</div>';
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
    list += '<details class="history competitions" data-group-id="competitions"' + (!result?.recommendations.length ? ' open' : '')
      + '><summary>近期校外竞赛 <span class="quiet">' + competitions.length + '</span></summary><div class="cards">'
      + competitions.map((a) => card(a)).join('') + '</div></details>';
  }
  const campusEvents = upcoming.filter((a) => a.scope === '校内' && !happened(a.registrationDeadline));
  if (!filter && officialData && campusEvents.length) {
    list += '<details class="history" data-group-id="campus"><summary>近期校内活动 <span class="quiet">' + campusEvents.length
      + '</span></summary><div class="cards">' + campusEvents.map((a) => card(a)).join('') + '</div></details>';
  }
  if (!filter && officialData && history.length) {
    list += '<details class="history" data-group-id="archives"' + (!upcoming.length ? ' open' : '') + '><summary>官网历史活动 <span class="quiet">'
      + history.length + '</span></summary><div class="cards">'
      + history.map((a) => card(a)).join('') + '</div></details>';
  }
  return '<div class="home-grid"><section class="recommendations">'
    + '<div class="page-head"><h1>为你推荐</h1>'
    + (profile ? '<a href="#/focus" class="quiet-link edit-focus">修改方向</a>' : '') + '</div>'
    + '<div class="feed">' + list + '</div></section>'
    + '<section class="schedule"><div class="section-title"><h2><a href="#/my-schedule">我的日程</a></h2>'
    + '<a href="#/my-schedule" class="quiet-link">查看全部</a></div>'
    + '<div class="agenda">' + timeline() + '</div></section></div>';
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
        + esc(sourceName || '查看官方通知') + '</a>';
    }
  } catch { /* No public link for sample records. */ }
  return '<span class="quiet">演示数据，暂无官方链接</span>';
}

function sourcesPage() {
  return '<section class="page wide">' + backLink('#/', '返回首页')
    + '<div class="page-head"><h1>信息来源</h1></div><div class="sources surface">'
    + sourceGroups.map(([group, entries]) => '<section class="source-group"><h2>' + group + '</h2><ul class="source-list">'
      + entries.map(([name, url]) => '<li>' + (url ? official(url, name) : '<span class="source-name">' + esc(name) + '</span>')
        + (sourceCounts.has(name) ? '<span class="source-count">已收录 ' + sourceCounts.get(name) + ' 条</span>' : '')
        + '</li>').join('') + '</ul></section>').join('')
    + '<section class="source-group"><h2>学校竞赛目录</h2><details class="source-directory">'
    + '<summary>2025–2026 学年大学生学科竞赛（' + competitionDirectory.length + ' 项）</summary>'
    + '<ul class="source-list">' + competitionDirectory.map(([name, college]) => '<li>'
      + '<span class="source-name">' + esc(name) + '</span><span class="source-college">' + esc(college) + '</span></li>').join('')
    + '</ul></details></section>'
    + '<section class="source-feedback"><h2>反馈建议</h2><p>想补充一个信息来源，或者希望看到更多相关活动？</p>'
    + '<a class="button" href="mailto:vera.zhuang@gmail.com?subject=' + encodeURIComponent('校讯通反馈')
    + '">邮件联系团队</a></section></div></section>';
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
  const calendar = calendarDates(activity).length ? '<button type="button" class="button" data-action="calendar" data-id="' + id + '">加入日历</button>' : '';
  const cancelSchedule = state.isScheduled
    ? '<button type="button" class="button" data-action="cancel-schedule" data-id="' + id + '">取消日程</button>' : '';
  const actions = '<div class="actions">' + (schedule ? cancelSchedule + calendar
    : '<button type="button" class="button" data-action="favorite" aria-pressed="' + Boolean(state.isFavorite) + '" data-id="' + id + '">'
    + (state.isFavorite ? '取消收藏' : '收藏活动') + '</button>'
    + (!acceptsSchedule(activity) ? ''
      : '<button type="button" class="button primary" data-action="schedule" data-id="' + id + '"'
      + (state.isScheduled ? ' disabled>已加入日程' : '>加入日程') + '</button>')
    + calendar + '<button type="button" class="button subtle" data-action="ignore" data-id="' + id + '"'
    + (state.isIgnored ? ' disabled>已标记不感兴趣' : '>不感兴趣') + '</button>') + '</div>';
  return '<section class="page detail-page">' + back
    + '<div class="page-head"><p class="category">' + esc(activity.category) + '</p><h1>' + esc(activity.title) + '</h1></div>'
    + '<div class="detail-layout surface"><div class="detail-copy"><p class="description">' + esc(activity.description || '暂无活动介绍。') + '</p>'
    + reason + actions + '</div><dl class="facts">' + facts + '</dl></div>'
    + changesPanel(activity) + (schedule ? '' : assessmentPanel(activity)) + '</section>';
}

function fieldset(title, contents) {
  return '<fieldset><legend>' + title + '</legend><div class="field-body">' + contents + '</div></fieldset>';
}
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

function profileSaveNote() {
  if (catalogStatus !== 'ready') return '';
  return catalogMode === 'demo' ? '当前使用模拟推荐' : '保存后由 DeepSeek 更新推荐';
}
function accountAvatar(avatar) {
  const icon = profileIcon.querySelector('.avatar svg').outerHTML;
  return '<span class="local-avatar" aria-hidden="true">' + icon
    + '<img alt=""' + (avatar ? ' src="' + esc(avatar) + '"' : ' hidden') + '></span>';
}

function profilePage() {
  const p = profile || emptyProfile();
  const grades = ['', '大一', '大二', '大三', '大四', '研究生'];
  const setGrade = '<select name="grade">' + grades.map((g) => '<option value="' + g + '"'
    + (g === p.grade ? ' selected' : '') + '>' + (g || '请选择') + '</option>').join('') + '</select>';
  return '<section class="page profile-page">' + backLink('#/', '返回首页') + '<div class="page-head"><h1>个人档案</h1></div>'
    + '<div class="account-entry"><button type="button" class="quiet-link" data-action="'
    + (account ? 'logout">退出登录' : 'auth" aria-haspopup="dialog" aria-controls="auth-dialog">登录 / 注册') + '</button></div>'
    + (account ? '<div class="profile-account"><a class="profile-avatar" href="#/account" aria-label="头像，进入账号设置">'
      + accountAvatar(account.avatar) + '</a><div class="profile-identity"><p>' + esc(account.nickname || '未设置昵称')
      + '</p><p>ID：' + esc(account.handle) + '</p></div></div>' : '')
    + '<form class="form surface" id="profile-form" autocomplete="off">'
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
    + '<div class="form-actions"><button class="button primary" type="submit">保存资料</button>'
    + '<span class="quiet small" id="profile-save-note">' + profileSaveNote() + '</span></div></form></section>';
}

function accountField(name, label, value, constraints, placeholder = '') {
  return '<div class="account-field"><label for="settings-' + name + '">' + label + '</label>'
    + '<span class="account-value">' + esc(value || '未设置') + '</span>'
    + '<input id="settings-' + name + '" name="' + name + '" value="' + esc(value || '') + '" '
    + constraints + (placeholder ? ' placeholder="' + placeholder + '"' : '') + ' hidden disabled>'
    + '<button type="button" class="quiet-link" data-action="edit-account-field" data-id="' + name
    + '" aria-label="修改' + label + '" aria-controls="settings-' + name + '">点击修改</button></div>';
}

function accountPage() {
  if (!account) return profilePage();
  const notice = '<p id="account-notice" class="notice" role="status">' + esc(accountNotice) + '</p>';
  const header = '<section class="page account-page">' + backLink('#/profile', '返回个人档案')
    + '<div class="page-head"><h1>账号设置</h1></div>';
  return header + '<form class="form surface" id="account-form"><div class="account-photo">'
    + accountAvatar(account.avatar) + '<div><label for="settings-avatar">更换头像</label>'
    + '<input id="settings-avatar" type="file" name="avatar" accept="image/jpeg,image/png,image/webp"></div></div>'
    + accountField('nickname', '昵称', account.nickname, 'autocomplete="nickname" maxlength="64"', '输入昵称')
    + accountField('handle', '账号 ID', account.handle, 'spellcheck="false" autocomplete="username" minlength="3" maxlength="24" required')
    + '<div class="form-actions"><button class="quiet-link" type="button" data-action="reset-avatar">恢复默认</button>'
    + '<button class="button primary" type="submit">保存设置</button></div>' + notice + '</form>'
    + '<div class="account-tools"><div class="form-actions">'
    + (saved.profile || Object.keys(saved.userStates || {}).length ? '<button class="button" type="button" data-action="import-guest">导入此浏览器的访客数据</button>' : '')
    + (accountSyncFailed ? '<button class="button" type="button" data-action="retry-sync">重试同步</button>' : '')
    + '<button class="quiet-link" type="button" data-action="logout">退出登录</button></div></div></section>';
}

const avatarDrafts = new WeakMap();

function editAccountField(form, name) {
  const input = form.elements.namedItem(name);
  input.disabled = input.hidden = false;
  const row = input.closest('.account-field');
  row.querySelector('.account-value').hidden = true;
  row.querySelector('[data-action=edit-account-field]').hidden = true;
  input.focus({ preventScroll: true });
}

function previewAvatar(form, value) {
  const preview = form.querySelector('.local-avatar img');
  preview.hidden = !value;
  if (value) preview.src = value;
  else preview.removeAttribute('src');
}

main.addEventListener('change', async event => {
  const picker = event.target;
  const form = picker.form;
  if (picker.id !== 'settings-avatar' || !picker.files.length) return;
  const draft = { pending: true };
  avatarDrafts.set(form, draft);
  const save = form.querySelector('[type=submit]');
  save.disabled = true;
  showAccountNotice('');
  try {
    draft.value = await compressAvatar(picker.files[0]);
  } catch (error) {
    if (!form.isConnected || avatarDrafts.get(form) !== draft) return;
    picker.value = '';
    showAccountNotice(error.message);
  } finally {
    if (form.isConnected && avatarDrafts.get(form) === draft) {
      draft.pending = false;
      previewAvatar(form, draft.value === undefined ? account.avatar : draft.value);
      save.disabled = false;
    }
  }
});

function showAccountNotice(message) {
  accountNotice = message;
  const node = document.querySelector('#account-notice');
  if (node) node.textContent = message;
  else announce(message);
}

async function accountAction(button, action) {
  if (button.disabled) return;
  button.disabled = true;
  button.setAttribute('aria-busy','true');
  try { await action(); }
  catch (error) { showAccountNotice(error.message); }
  finally { button.disabled = false; button.removeAttribute('aria-busy'); }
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
      : '<form class="form surface" id="focus-form" autocomplete="off"><label><span class="label">关注方向（最多 8 项）</span>'
      + '<textarea name="focusDirections" maxlength="360" placeholder="例如：人工智能、科研、机器人">' + esc(focus.join('、'))
      + '</textarea></label><div class="form-actions"><button class="button primary" type="submit">保存方向</button>'
      + '<button class="button subtle" type="button" data-action="auto-focus">恢复自动生成</button></div></form>') + '</section>';
}

function reveal(element) {
  if (!element?.animate || welcomeMotion.matches) return;
  element.animate([{opacity: .55, transform:'translateY(3px)'}, {opacity:1, transform:'translateY(0)'}],
    {duration:190, easing:'cubic-bezier(.2,.8,.2,1)'});
}

function updateAccountAvatar() {
  profileIcon.toggleAttribute('data-signed-in', Boolean(account));
  profileIcon.setAttribute('aria-label', account ? '个人档案，已登录' : '个人档案');
  const avatar = profileIcon.querySelector('.avatar');
  avatar.classList.toggle('has-photo', Boolean(account?.avatar));
  avatar.style.backgroundImage = account?.avatar ? 'url(' + account.avatar + ')' : '';
}

function render() {
  const r = route();
  if (discoveryTransition && r.page !== 'home') finishDiscoveryTransition(discoveryTransition);
  const previousPage = document.body.dataset.page;
  const titles = {home:'发现', 'my-schedule':'我的日程', growth:'成长档案', favorites:'我的收藏',
    sources:'信息来源', profile:'个人档案', account:account?'账号设置':'个人档案',
    focus:'修改关注方向', activity:'活动详情', schedule:'日程详情', welcome:'发现你的下一步'};
  document.title = (Object.hasOwn(titles,r.page) ? titles[r.page] : '页面未找到') + ' · 校讯通';
  document.body.dataset.page = r.page;
  if (previousPage && previousPage !== r.page && !discoveryTransition) reveal(main);
  const section = r.page === 'activity' ? (['favorites','growth'].includes(r.from) ? r.from : 'home')
    : r.page === 'schedule' ? 'my-schedule' : r.page === 'account' ? 'profile' : r.page === 'focus' ? 'home' : r.page;
  for (const [id, page] of [['nav-home','home'],['nav-schedule','my-schedule'],['nav-favorites', 'favorites'], ['nav-sources', 'sources'], ['nav-profile', 'profile'],
    ['nav-growth', 'growth'], ['mobile-growth', 'growth'], ['mobile-home', 'home'], ['mobile-schedule', 'my-schedule']]) {
    const el = document.getElementById(id);
    if (section === page) el?.setAttribute('aria-current', 'page'); else el?.removeAttribute('aria-current');
  }
  updateAccountAvatar();
  if (!accountReady && r.page !== 'welcome') {
    main.innerHTML = '<p class="empty loading" role="status">正在加载…</p>';
    return;
  }
  if (r.page === 'welcome') {
    if (authDialog.open) closeAuth();
    if (previousPage !== 'welcome') main.replaceChildren(document.getElementById('welcome-template').content.cloneNode(true));
  } else if (r.page === 'home') {
    const open = new Map(Array.from(main.querySelectorAll('.history'), el => [el.dataset.groupId, el.open]));
    const focused = document.activeElement;
    const timeline = main.querySelector('.schedule');
    if (timeline) {
      const next = document.createElement('template');
      next.innerHTML = home();
      main.querySelector('.recommendations').replaceWith(next.content.querySelector('.recommendations'));
      const updated = next.content.querySelector('.schedule');
      if (!timeline.isEqualNode(updated)) timeline.replaceWith(updated);
    } else main.innerHTML = home();
    for (const el of main.querySelectorAll('.history')) {
      const key = el.dataset.groupId;
      if (open.has(key)) el.open = open.get(key);
    }
    if (focused.matches('.chip')) main.querySelector('.chip[aria-pressed=true]')?.focus({preventScroll:true});
    if (focused.matches('.quick')) {
      const group = focused.closest('.history')?.dataset.groupId;
      Array.from(main.querySelectorAll('.quick')).find(el => el.dataset.id === focused.dataset.id &&
        el.closest('.history')?.dataset.groupId === group)?.focus({preventScroll:true});
    }
    if (focused.matches('summary')) {
      const group = focused.closest('.history')?.dataset.groupId;
      Array.from(main.querySelectorAll('.history')).find(el => el.dataset.groupId === group)?.querySelector('summary')?.focus({preventScroll:true});
    }
    if (focused.matches('a.card,.timeline a')) {
      Array.from(main.querySelectorAll('a')).find(a => a.hash === focused.hash && a.getClientRects().length)?.focus({preventScroll:true});
    }
  }
  else if (r.page === 'my-schedule') main.innerHTML = schedulePage();
  else if (r.page === 'growth') growth.open();
  else if (r.page === 'favorites') main.innerHTML = favorites();
  else if (r.page === 'sources') main.innerHTML = sourcesPage();
  else if (r.page === 'profile') main.innerHTML = profilePage();
  else if (r.page === 'account') {
    main.innerHTML = accountPage();
    const form = main.querySelector('#account-form');
    if (form && r.id === 'id') editAccountField(form, 'handle');
    if (form && r.id === 'avatar') form.elements.avatar.focus({ preventScroll: true });
  }
  else if (r.page === 'focus') main.innerHTML = focusPage();
  else if (r.page === 'activity' || r.page === 'schedule') {
    main.innerHTML = catalogStatus === 'loading' ? '<p class="empty loading" role="status">正在加载活动…</p>'
      : detail(activities.get(r.id), r.page === 'schedule', r.from);
  } else main.innerHTML = '<section class="page">' + backLink('#/', '返回首页') + '<p class="empty">没有找到这个页面。</p></section>';
  if (accountReady && !account) {
    if (r.page === 'profile' && requestedProfileLogin) openAuth(profileIcon);
    else if (r.page === 'home' && !discoveryTransition && !hasSeenAuth()) openAuth(main);
  }
  requestedProfileLogin = false;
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
    persist({result});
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
  announce(route().page === 'focus' ? '关注方向已更新。' : '个人档案已更新。');
  persist({ profile });
  go('#/');
  refreshRecommendations();
}

main.addEventListener('submit', (event) => {
  const form = event.target;
  if (form.id === 'account-form') {
    event.preventDefault();
    const draft = avatarDrafts.get(form);
    if (draft?.pending) return;
    const owner = account?.id;
    accountAction(event.submitter || form.querySelector('[type="submit"]'), async () => {
      const fields = new FormData(form);
      const payload = { owner };
      for (const name of ['nickname', 'handle']) {
        if (fields.has(name) && fields.get(name) !== (account[name] || '')) payload[name] = fields.get(name);
      }
      if (draft?.value !== undefined) payload.avatar = draft.value;
      const locked = [...form.querySelectorAll('button:enabled,input:enabled')];
      locked.forEach(control => { control.disabled = true; });
      showAccountNotice('');
      try {
        account = (await accountRequest('/settings', payload)).account;
        if (route().page === 'account' || route().page === 'profile') render();
        else updateAccountAvatar();
        if (form !== main.querySelector('#account-form')) main.querySelector('#account-form [type=submit]')?.focus({preventScroll:true});
        announce('账号设置已保存。');
      } finally {
        locked.forEach(control => { control.disabled = false; });
      }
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
    form.addEventListener('input', () => input.setCustomValidity(''), { once: true });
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
    reveal(main.querySelector('.feed > .cards, .feed > .empty'));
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
    case 'auth': openAuth(button); break;
    case 'edit-account-field':
      editAccountField(button.form, id);
      break;
    case 'reset-avatar':
      avatarDrafts.set(button.form, { value: null });
      button.form.elements.avatar.value = '';
      button.form.querySelector('[type=submit]').disabled = false;
      previewAvatar(button.form, null);
      showAccountNotice('');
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
        const owner = account?.id;
        await syncAccountData();
        if (owner !== account?.id) return;
        if (accountSyncFailed) throw new Error('请在账号设置中重试同步后再退出。');
        await accountRequest('/logout', {owner});
        changeSession({account:null}, true);
        if (route().page === 'account') go('#/profile');
        else main.querySelector('[data-action=auth]')?.focus({preventScroll:true});
      });
      break;
    case 'favorite': {
      if (!activities.has(id)) return;
      const isFavorite = !stateOf(id).isFavorite;
      editState(id, { isFavorite });
      announce(isFavorite ? '已收藏。' : '已取消收藏。');
      render();
      main.querySelector('[data-action="favorite"]')?.focus({preventScroll:true});
      break;
    }
    case 'quick-schedule':
      toggleFromList(id);
      break;
    case 'schedule':
      if (!setScheduled(id, true)) return;
      if (route().page === 'growth') render();
      else go(route().from === 'growth' ? '#/growth' : '#/');
      break;
    case 'cancel-schedule':
      if (!setScheduled(id, false)) return;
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
  // A slow catalog response must not discard a profile or settings draft.
  const saveNote = main.querySelector('#profile-save-note');
  if (saveNote) saveNote.textContent = profileSaveNote();
  if (saveNote || main.querySelector('#account-form')) return;
  render();
  refreshForCurrentCatalog();
}

// Keep the original list context across the existing hash detail routes.
let readingPosition;
const welcomeMotion = matchMedia('(prefers-reduced-motion: reduce)');
const welcomeEase = 'cubic-bezier(.22,.72,.22,1)';
let discoveryTransition = null;

function finishDiscoveryTransition(transition) {
  if (discoveryTransition !== transition) return;
  discoveryTransition = null;
  transition.cover.remove();
  transition.animations.forEach(animation => animation.cancel());
  delete document.body.dataset.enteringDiscovery;
  main.inert = false;
  if (route().page !== 'home') return;
  if (accountReady && !account && !hasSeenAuth()) openAuth(main);
  else main.focus({preventScroll:true});
}

function enterDiscovery(link, cover) {
  const transition = discoveryTransition = { cover, animations: [] };
  cover.inert = main.inert = true;
  cover.classList.add('welcome-departing');
  document.body.append(cover);
  document.body.dataset.enteringDiscovery = '';
  location.hash = link.hash;
  render();

  // Keep the real header and its links mounted. Only their paint changes.
  const header = document.querySelector('.topbar');
  const topHome = document.getElementById('nav-home');
  const mobileHome = document.getElementById('mobile-home');
  const start = document.timeline.currentTime;
  function animate(element, keyframes, delay, duration) {
    const animation = element.animate(keyframes, {delay, duration, easing:welcomeEase, fill:'both'});
    transition.animations.push(animation);
    if (start !== null) animation.startTime = start;
    return animation;
  }
  try {
    animate(link, [{transform:'scale(.97)'}, {transform:'scale(1)'}], 0, 120);
    animate(cover.querySelector('.welcome-copy'), [{opacity:1}, {opacity:0}], 130, 240);
    animate(cover.querySelector('.welcome-backdrop'), [{opacity:1}, {opacity:0}], 130, 420);
    animate(header, [
      {backgroundColor:'transparent', borderBottomColor:'transparent'},
      {backgroundColor:'#FFFFFF', borderBottomColor:'#ECEEF0'}
    ], 150, 450);
    animate(topHome, [
      {backgroundColor:'transparent', color:'#53606e'},
      {backgroundColor:'#E8EDF3', color:'#536B86'}
    ], 330, 270);
    animate(mobileHome.querySelector('svg'), [
      {backgroundColor:'transparent', boxShadow:'0 0 0 5px transparent', strokeWidth:1.5},
      {backgroundColor:'#E8EDF3', boxShadow:'0 0 0 5px #E8EDF3', strokeWidth:1.9}
    ], 330, 270);
    const incoming = animate(main, [{opacity:0, transform:'translateY(8px)'}, {opacity:1, transform:'translateY(0)'}], 250, 350);
    const finish = () => finishDiscoveryTransition(transition);
    incoming.finished.then(finish, finish);
  } catch {
    finishDiscoveryTransition(transition);
  }
}

welcomeMotion.addEventListener?.('change', event => {
  if (event.matches && discoveryTransition) finishDiscoveryTransition(discoveryTransition);
});

main.addEventListener('click', event => {
  const explore = event.target.closest('.explore');
  if (explore && !event.defaultPrevented && event.button === 0 &&
      !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey &&
      !welcomeMotion.matches && main.animate && document.timeline && 'inert' in main) {
    event.preventDefault();
    if (!discoveryTransition && route().page === 'welcome') enterDiscovery(explore, explore.closest('.welcome'));
    return;
  }
  const link = event.target.closest('a[href^="#/activity/"],a[href^="#/schedule/"]');
  if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return;
  readingPosition = {
    hash: location.hash, href: link.hash, y: window.scrollY,
    group: link.closest('.history')?.dataset.groupId
  };
});

window.addEventListener('hashchange', event => {
  render();
  refreshForCurrentCatalog();
  if (!discoveryTransition && !authDialog.open && !document.activeElement.matches('#account-form input')) main.focus({ preventScroll: true });
  if (readingPosition && new URL(event.oldURL).hash === readingPosition.href) {
    const pos = readingPosition;
    readingPosition = null;
    if (pos.hash === location.hash) {
      const link = Array.from(main.querySelectorAll('a')).find(a => a.hash === pos.href &&
        a.closest('.history')?.dataset.groupId === pos.group);
      if (link) {
        if (pos.group) link.closest('.history').open = true;
        link.focus({preventScroll:true});
        window.scrollTo(0, pos.y);
        link.scrollIntoView({block:'nearest'});
        return;
      }
    }
  }
  window.scrollTo(0, 0);
});
window.setInterval(() => {
  if (document.hidden) return;
  loadCatalog(true);
  if (account) loadAccount();
}, 120000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) loadCatalog(true); });
window.addEventListener('online', syncAccountData);
loadCatalog();
loadAccount();
