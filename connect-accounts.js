'use strict';

const { argon2, createHash, createHmac, randomBytes, randomInt, scrypt, timingSafeEqual } = require('node:crypto');
const { promisify } = require('node:util');
const { DatabaseSync } = require('node:sqlite');
const { profileInput } = require('./connect-api');

const day = 86400000;
const cookieName = 'campus_session';
const digest = (value) => createHash('sha256').update(value).digest('hex');
const hmac = (key, value) => createHmac('sha256', key).update(value).digest();
const token = () => randomBytes(32).toString('hex');
const defaultData = () => ({ profile: null, userStates: {}, result: null });
const validActivityId = (id) => typeof id === 'string' && /^[\p{L}\p{N}_.:-]{1,120}$/u.test(id) && !Object.hasOwn(Object.prototype, id);
const object = (value) => value && typeof value === 'object' && !Array.isArray(value);
const validHandle = (value) => typeof value === 'string' && /^[\p{L}\p{N}_-]{3,24}$/u.test(value.trim().normalize('NFC'));
const validPassword = (value) => typeof value === 'string' && value.length >= 10 && value.length <= 128;
const deriveScrypt = promisify(scrypt);
const deriveArgon = typeof argon2 === 'function' ? promisify(argon2) : null;
const passwordAlgorithm = deriveArgon ? 'argon2id' : 'scrypt';
const resultLimit = 128 * 1024;

// Keep the parameters for each stored algorithm stable across Node upgrades.
function derivePassword(password, salt, algorithm) {
  if (algorithm === 'argon2id' && deriveArgon) {
    return deriveArgon('argon2id', {
      message: Buffer.from(password), nonce: Buffer.from(salt, 'hex'),
      memory: 32768, passes: 3, parallelism: 1, tagLength: 32,
    });
  }
  if (algorithm === 'scrypt') return deriveScrypt(password, salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  throw new Error('暂时无法验证此账号，请稍后重试。');
}

function normalizedEmail(value) {
  if (typeof value !== 'string') return '';
  const email = value.trim().toLowerCase();
  const [name, domain, extra] = email.split('@');
  if (!name || !domain || extra !== undefined || email.length > 254 || name.length > 64) return '';
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(name) || name.startsWith('.') || name.endsWith('.') || name.includes('..')) return '';
  const labels = domain.split('.');
  if (labels.length < 2 || !labels.every(part => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part))) return '';
  return email;
}

// Only persist the bounded, per-profile recommendation snapshot returned by connect-api.
function validResult(value) {
  const text = (s, max) => typeof s === 'string' && s.length <= max;
  const directions = (items) => Array.isArray(items) && items.length <= 8 && items.every(s => text(s, 45));
  if (!object(value) || !Number.isSafeInteger(value.profileVersion) || value.profileVersion < 1 ||
      !text(value.catalogVersion, 128) || !['demo', 'deepseek'].includes(value.mode) ||
      !directions(value.focusDirections) || !object(value.activityIdsByDirection) ||
      !Array.isArray(value.recommendations) || value.recommendations.length > 12) return false;
  const groups = Object.entries(value.activityIdsByDirection);
  if (groups.length > 8 || !groups.every(([key, ids]) =>
    value.focusDirections.includes(key) && Array.isArray(ids) && ids.every(validActivityId))) return false;
  if (value.generatedAt !== undefined && !text(value.generatedAt, 40)) return false;
  if (value.emptyReason !== undefined && !text(value.emptyReason, 64)) return false;
  return value.recommendations.every(row =>
    object(row) && validActivityId(row.activityId) && directions(row.matchedDirections) &&
    (row.rank === undefined || Number.isSafeInteger(row.rank)) &&
    (row.reason === undefined || text(row.reason, 500)) && (row.notes === undefined || text(row.notes, 500)) &&
    (row.eligibilityStatus === undefined || text(row.eligibilityStatus, 32)) &&
    (row.topicTags === undefined || directions(row.topicTags)));
}

function tencentSms(env) {
  const { SMS_SECRET_ID: id, SMS_SECRET_KEY: key, SMS_APP_ID: app, SMS_SIGN_NAME: sign, SMS_TEMPLATE_ID: template } = env;
  if (!(id && key && app && sign && template)) return null;
  return async (phone, code) => {
    const host = 'sms.tencentcloudapi.com';
    const type = 'application/json; charset=utf-8';
    const timestamp = Math.floor(Date.now() / 1000);
    const date = new Date(timestamp * 1000).toISOString().slice(0, 10);
    const scope = date + '/sms/tc3_request';
    const payload = JSON.stringify({ SmsSdkAppId: app, SignName: sign, TemplateId: template, PhoneNumberSet: [phone],
      TemplateParamSet: env.SMS_TEMPLATE_WITH_MINUTES === '1' ? [code, '5'] : [code] });
    const canonical = `POST\n/\n\ncontent-type:${type}\nhost:${host}\n\ncontent-type;host\n${digest(payload)}`;
    const signingKey = hmac(hmac(hmac('TC3' + key, date), 'sms'), 'tc3_request');
    const signature = hmac(signingKey, `TC3-HMAC-SHA256\n${timestamp}\n${scope}\n${digest(canonical)}`).toString('hex');
    const response = await fetch(`https://${host}/`, { method: 'POST', signal: AbortSignal.timeout(8000), body: payload,
      headers: { 'Content-Type': type, 'X-TC-Action': 'SendSms', 'X-TC-Version': '2021-01-11',
        'X-TC-Region': env.SMS_REGION || 'ap-guangzhou', 'X-TC-Timestamp': String(timestamp),
        Authorization: `TC3-HMAC-SHA256 Credential=${id}/${scope}, SignedHeaders=content-type;host, Signature=${signature}` } });
    const data = await response.json();
    if (!response.ok || data.Response?.SendStatusSet?.[0]?.Code !== 'Ok') throw new Error('SMS delivery failed');
  };
}

function normalizedPhone(value) {
  return typeof value === 'string' && /^(?:\+86)?1[3-9]\d{9}$/.test(value.trim()) ? '+86' + value.trim().slice(-11) : '';
}

function avatarValue(value) {
  if (value === null) return null;
  const match = typeof value === 'string' && /^data:image\/jpeg;base64,([A-Za-z0-9+/]+=*)$/.exec(value);
  if (!match || value.length > 110000) return undefined;
  const bytes = Buffer.from(match[1], 'base64');
  return bytes.length >= 8 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 ? value : undefined;
}

function stateValue(value) {
  const item = {};
  for (const key of ['isFavorite', 'isScheduled', 'isIgnored']) {
    if (typeof value[key] === 'boolean') item[key] = value[key];
  }
  if (typeof value.scheduledAt === 'string' && value.scheduledAt.length <= 32) item.scheduledAt = value.scheduledAt;
  else if (value.scheduledAt === null) item.scheduledAt = null;
  return item;
}

function createAccounts(filename, { env = process.env, sendCode = tencentSms(env) } = {}) {
  let db;
  let passwordJobs = 0;
  const otpSecret = randomBytes(32);
  const secure = env.CAMPUS_SECURE_COOKIES === '1' || env.NODE_ENV === 'production';
  const baseCookie = 'Path=/; HttpOnly; SameSite=Lax' + (secure ? '; Secure' : '');
  const codeHash = (phone, code) => hmac(otpSecret, phone + ':' + code);
  function store() {
    if (db) return db;
    const database = new DatabaseSync(filename);
    database.exec(`PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 3500; PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, phone TEXT UNIQUE NOT NULL, handle TEXT UNIQUE COLLATE NOCASE NOT NULL, avatar TEXT, data TEXT NOT NULL DEFAULT '{}');
      CREATE TABLE IF NOT EXISTS growth_cache (owner TEXT REFERENCES accounts(id), slot TEXT, value TEXT, PRIMARY KEY(owner,slot));
      CREATE TABLE IF NOT EXISTS growth (owner TEXT PRIMARY KEY REFERENCES accounts(id), version INTEGER NOT NULL, content TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id), until INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS passwords (account_id TEXT PRIMARY KEY REFERENCES accounts(id), salt TEXT NOT NULL, hash BLOB NOT NULL);
      CREATE TABLE IF NOT EXISTS password_log (ip TEXT NOT NULL, time INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS password_attempt_time ON password_log(time);
      CREATE TABLE IF NOT EXISTS codes (phone TEXT PRIMARY KEY, hash BLOB NOT NULL, until INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS sms_log (phone TEXT NOT NULL, ip TEXT NOT NULL, time INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS sms_time ON sms_log(time);`);
    // A nullable address keeps existing handle-only and SMS accounts signable.
    database.exec('BEGIN IMMEDIATE');
    try {
      if (!database.prepare('PRAGMA table_info(accounts)').all().some(c => c.name === 'email')) {
        database.exec('ALTER TABLE accounts ADD COLUMN email TEXT COLLATE NOCASE');
      }
      database.exec('CREATE UNIQUE INDEX IF NOT EXISTS account_email ON accounts(email COLLATE NOCASE) WHERE email IS NOT NULL');
      if (!database.prepare('PRAGMA table_info(accounts)').all().some(c => c.name === 'nickname')) {
        database.exec('ALTER TABLE accounts ADD COLUMN nickname TEXT');
      }
      if (!database.prepare('PRAGMA table_info(passwords)').all().some(c => c.name === 'algorithm')) {
        database.exec("ALTER TABLE passwords ADD COLUMN algorithm TEXT NOT NULL DEFAULT 'scrypt'");
      }
      database.exec('COMMIT');
    } catch (error) {
      database.exec('ROLLBACK');
      database.close();
      throw error;
    }
    db = database;
    return db;
  }
  function publicAccount(row) {
    return { id: row.id, email: row.email, handle: row.handle, nickname: row.nickname, avatar: row.avatar, phone: row.phone.startsWith('+86') ? row.phone.replace(/(\d{3})\d{4}(\d{4})$/, '$1****$2') : null };
  }
  function readData(row) { return { ...defaultData(), ...JSON.parse(row.data) }; }
  function session(req) {
    const match = /(?:^|;\s*)campus_session=([a-f0-9]{64})(?=;|$)/.exec(req.headers.cookie || '');
    if (!match) return null;
    const hash = digest(match[1]);
    return store().prepare('SELECT a.*, s.hash FROM sessions s JOIN accounts a ON s.account_id = a.id WHERE s.hash=? AND s.until>?').get(hash, Date.now());
  }
  function startSession(row, req, res) {
    const database = store();
    const secret = token();
    const previous = session(req);
    if (previous) database.prepare('DELETE FROM sessions WHERE hash=?').run(previous.hash);
    database.prepare('DELETE FROM sessions WHERE until<=?').run(Date.now());
    database.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(secret), row.id, Date.now() + 30 * day);
    res.setHeader('Set-Cookie', `${cookieName}=${secret}; Max-Age=2592000; ${baseCookie}`);
    return { account: publicAccount(row), data: readData(row) };
  }
  function clientIp(req) {
    return (env.CAMPUS_TRUST_PROXY === '1' && req.headers['x-real-ip']) || req.socket.remoteAddress || '';
  }
  async function handle(req, res, route, send, read) {
    const method = req.method;
    if (route === '/api/connect/account' && method === 'GET') {
      const row = session(req);
      return send(res, 200, { account: row ? publicAccount(row) : null, data: row ? readData(row) : null, smsReady: Boolean(sendCode) });
    }
    if (method !== 'POST' || !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) return send(res, 415, { error: '请使用校讯通页面操作。' });
    let input;
    req.setEncoding?.('utf8');
    const limit = route.endsWith('/growth') ? 24000000 : route.endsWith('/data') ? 180000 + resultLimit : 180000;
    try { input = JSON.parse(await read(req, limit)); }
    catch { return send(res, 400, { error: '数据内容或尺寸不符合要求。' }); }
    if (!object(input)) return send(res, 400, { error: '请求格式有误。' });

    if (route === '/api/connect/account/password-login' || route === '/api/connect/account/register') {
      const registering = route.endsWith('/register');
      const byEmail = Object.hasOwn(input, 'email');
      const email = byEmail ? normalizedEmail(input.email) : null;
      const invalidLogin = byEmail ? '邮箱或密码不正确。' : '账号 ID 或密码不正确。';
      if (byEmail && !email) return send(res, 400, { error: '请输入有效的邮箱地址。' });
      if ((!byEmail && !validHandle(input.handle)) || !validPassword(input.password)) {
        const error = byEmail ? '密码需为 10–128 位。' : '请输入有效的账号 ID 和 10–128 位密码。';
        return send(res, 400, { error: registering ? error : invalidLogin });
      }
      const identity = email || input.handle.trim().normalize('NFC');
      const database = store();
      const now = Date.now();
      const ip = clientIp(req);
      database.prepare('DELETE FROM password_log WHERE time<=?').run(now - 600000);
      const recent = database.prepare('SELECT COUNT(*) AS total, SUM(ip=?) AS address FROM password_log').get(ip);
      if (passwordJobs >= 4 || recent.total >= 200 || recent.address >= 20) return send(res, 429, { error: '操作过于频繁，请稍后再试。' });
      database.prepare('INSERT INTO password_log VALUES(?,?)').run(ip, now);
      passwordJobs++;
      try {
        if (registering) {
          const salt = randomBytes(16).toString('hex');
          const hash = await derivePassword(input.password, salt, passwordAlgorithm);
          const id = randomBytes(16).toString('hex');
          const handle = byEmail ? 'campus_' + randomBytes(8).toString('hex') : identity;
          database.exec('BEGIN IMMEDIATE');
          try {
            const inserted = database.prepare('INSERT INTO accounts(id,phone,handle,email) VALUES(?,?,?,?) ON CONFLICT DO NOTHING')
              .run(id, 'id:' + id, handle, email);
            if (!inserted.changes) {
              database.exec('ROLLBACK');
              return send(res, 409, { error: byEmail ? '这个邮箱已注册。' : '这个 ID 已被使用。' });
            }
            database.prepare('INSERT INTO passwords(account_id,salt,hash,algorithm) VALUES(?,?,?,?)')
              .run(id, salt, hash, passwordAlgorithm);
            database.exec('COMMIT');
          } catch (error) { database.exec('ROLLBACK'); throw error; }
          return send(res, 201, startSession(database.prepare('SELECT * FROM accounts WHERE id=?').get(id), req, res));
        }
        const match = byEmail ? 'a.email=? COLLATE NOCASE' : 'a.handle=?';
        const credential = database.prepare('SELECT a.id, p.salt, p.hash, p.algorithm FROM accounts a JOIN passwords p ON p.account_id=a.id WHERE ' + match).get(identity);
        const hash = await derivePassword(input.password, credential?.salt || '00000000000000000000000000000000', credential?.algorithm || passwordAlgorithm);
        if (!credential || !timingSafeEqual(hash, Buffer.from(credential.hash))) return send(res, 401, { error: invalidLogin });
        const row = database.prepare('SELECT * FROM accounts a WHERE a.id=? AND ' + match).get(credential.id, identity);
        if (!row) return send(res, 401, { error: invalidLogin });
        return send(res, 200, startSession(row, req, res));
      } finally { passwordJobs--; }
    }

    if (route === '/api/connect/account/sms' || route === '/api/connect/account/login') {
      if (!sendCode) return send(res, 503, { error: '短信服务暂未开通。' });
      const phone = normalizedPhone(input.phone);
      if (!phone) return send(res, 400, { error: '请输入有效的中国大陆手机号。' });
      const database = store();
      const now = Date.now();
      if (route.endsWith('/sms')) {
        const ip = clientIp(req);
        database.prepare('DELETE FROM sms_log WHERE time<=?').run(now - day);
        database.prepare('DELETE FROM codes WHERE until<=?').run(now);
        const sent = database.prepare(`SELECT COUNT(*) AS total, SUM(phone=?) AS number, SUM(ip=?) AS address,
          MAX(CASE WHEN phone=? THEN time END) AS last FROM sms_log`).get(phone, ip, phone);
        if (sent.total >= 100 || sent.number >= 5 || sent.address >= 15 || now - sent.last < 60000) return send(res, 429, { error: '验证码发送次数已达限制，请稍后重试。' });
        const code = String(randomInt(0, 1000000)).padStart(6, '0');
        const hash = codeHash(phone, code);
        database.prepare('INSERT INTO sms_log VALUES(?,?,?)').run(phone, ip || '', now);
        database.prepare('INSERT INTO codes VALUES(?,?,?,0) ON CONFLICT(phone) DO UPDATE SET hash=excluded.hash, until=excluded.until, tries=0').run(phone, hash, now + 300000);
        try { await sendCode(phone, code); }
        catch {
          database.prepare('DELETE FROM codes WHERE phone=? AND hash=?').run(phone, hash);
          return send(res, 502, { error: '验证码发送失败，请稍后重试。' });
        }
        return send(res, 200, { ok: true });
      }
      const row = database.prepare('SELECT * FROM codes WHERE phone=?').get(phone);
      const valid = row && row.until > now && row.tries < 5 && typeof input.code === 'string' && /^\d{6}$/.test(input.code);
      if (!valid) return send(res, 400, { error: '验证码无效或已过期。' });
      database.prepare('UPDATE codes SET tries=tries+1 WHERE phone=?').run(phone);
      if (!timingSafeEqual(Buffer.from(row.hash), codeHash(phone, input.code))) return send(res, 400, { error: '验证码无效或已过期。' });
      database.prepare('DELETE FROM codes WHERE phone=?').run(phone);
      const id = randomBytes(16).toString('hex');
      database.prepare('INSERT INTO accounts(id,phone,handle) VALUES(?,?,?) ON CONFLICT(phone) DO NOTHING').run(id, phone, 'campus_' + id.slice(0, 12));
      return send(res, 200, startSession(database.prepare('SELECT * FROM accounts WHERE phone=?').get(phone), req, res));
    }

    const row = session(req);
    if (!row) return send(res, 401, { error: '请登录后再操作。' });
    // owner is a guard against a stale tab, never the source of authorization.
    if ((route.endsWith('/growth') || Object.hasOwn(input, 'owner')) && input.owner !== row.id) {
      return send(res, 403, { error: '账号已更换，请刷新页面。' });
    }
    const database = store();
    if (route === '/api/connect/account/growth') {
      if (input.slot) {
        if (!/^(就业|考研|保研|出国)-(chart|plan)$/.test(input.slot)) return send(res, 400, {});
        if (input.value && JSON.stringify(input.value).length < 30000) {
          database.prepare('INSERT OR REPLACE INTO growth_cache VALUES (?,?,?)').run(row.id, input.slot, JSON.stringify(input.value));
          return send(res, 200, {});
        }
        const cache = database.prepare('SELECT value FROM growth_cache WHERE owner=? AND slot=?').get(row.id, input.slot);
        return send(res, 200, { value: cache ? JSON.parse(cache.value) : null });
      }
      const current = database.prepare('SELECT version, content FROM growth WHERE owner=?').get(row.id);
      const version = current?.version || 0;
      if (!input.content) return send(res, 200, { version, content: current ? JSON.parse(current.content) : null });
      if (input.version !== version) return send(res, 409, { error: '档案已更新，请刷新页面。' });
      const { records, awards } = input.content;
      if (!Array.isArray(records) || !Array.isArray(awards)) return send(res, 400, { error: '记录格式错误。' });
      database.prepare('INSERT INTO growth VALUES (?, ?, ?) ON CONFLICT(owner) DO UPDATE SET version=excluded.version, content=excluded.content')
        .run(row.id, version + 1, JSON.stringify({ records, awards }));
      return send(res, 200, { version: version + 1 });
    }
    if (route === '/api/connect/account/logout') {
      database.prepare('DELETE FROM sessions WHERE hash=?').run(row.hash);
      res.setHeader('Set-Cookie', `${cookieName}=; Max-Age=0; ${baseCookie}`);
      return send(res, 200, { ok: true });
    }
    if (route === '/api/connect/account/settings') {
      let handle = row.handle;
      let nickname = row.nickname;
      if (Object.hasOwn(input, 'handle')) {
        if (!validHandle(input.handle)) return send(res, 400, { error: '账号 ID 需为 3–24 个字母、汉字、数字、下划线或连字符。' });
        handle = input.handle.trim().normalize('NFC');
      }
      if (Object.hasOwn(input, 'nickname')) {
        const value = typeof input.nickname === 'string' ? input.nickname.trim().normalize('NFC') : null;
        if (value === null || [...value].length > 32 || /[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}]/u.test(value)) {
          return send(res, 400, { error: '请输入不超过 32 个字符的单行昵称。' });
        }
        nickname = value || null;
      }
      const avatar = Object.hasOwn(input, 'avatar') ? avatarValue(input.avatar) : row.avatar;
      if (avatar === undefined) return send(res, 400, { error: '头像格式无效或文件过大。' });
      if (database.prepare('SELECT id FROM accounts WHERE handle=? AND id<>?').get(handle, row.id)) return send(res, 409, { error: '这个 ID 已被使用。' });
      database.prepare('UPDATE accounts SET handle=?,nickname=?,avatar=? WHERE id=?').run(handle, nickname, avatar, row.id);
      return send(res, 200, { account: publicAccount({ ...row, handle, nickname, avatar }) });
    }
    if (route === '/api/connect/account/data') {
      const data = readData(row);
      const updatingProfile = object(input.profile) && (!input.import || !data.profile);
      if (updatingProfile) {
        data.profile = { ...profileInput(input.profile), version: (data.profile?.version || 0) + 1 };
        data.result = null;
      }
      if (Object.hasOwn(input, 'result') && (!input.import || updatingProfile)) {
        const result = input.result;
        if (result === null) data.result = null;
        else {
          if (Buffer.byteLength(JSON.stringify(result)) > resultLimit) return send(res, 413, { error: '推荐结果过大。' });
          if (!validResult(result)) return send(res, 400, { error: '推荐结果格式错误。' });
          // A combined offline save can carry a client-side revision. Do not
          // resurrect an old recommendation that arrives after a profile change.
          const version = updatingProfile ? input.profile.version ?? data.profile.version : data.profile?.version;
          if (result.profileVersion === version) data.result = { ...result, profileVersion: data.profile.version };
        }
      }
      if (object(input.userStates)) {
        for (const [id, state] of Object.entries(input.userStates).slice(0, 500)) {
          if (!validActivityId(id) || !object(state)) continue;
          data.userStates[id] = input.import ? { ...stateValue(state), ...data.userStates[id] }
            : { ...data.userStates[id], ...stateValue(state) };
        }
      }
      if (JSON.stringify({ profile: data.profile, userStates: data.userStates }).length > 135000) {
        return send(res, 413, { error: '账号保存的数据超出容量。' });
      }
      database.prepare('UPDATE accounts SET data=? WHERE id=?').run(JSON.stringify(data), row.id);
      return send(res, 200, { data });
    }
    return send(res, 404, { error: '接口不存在。' });
  }
  return { handle, close() { db?.close(); db = undefined; } };
}

module.exports = { createAccounts };
