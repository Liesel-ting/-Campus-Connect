'use strict';

const { timingSafeEqual } = require('node:crypto');
const { configuredDatabase } = require('./connect-catalog');
const { isWithdrawnNotice } = require('./connect-curation');

function authorized(header, token) {
  if (!token || !header?.startsWith('Bearer ')) return false;
  const supplied = Buffer.from(header.slice(7));
  const expected = Buffer.from(token);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

function object(value, field) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(field + ' 必须是对象');
  return value;
}

function string(value, field, max, required = false) {
  if (!required && (value === undefined || value === null)) return null;
  if (typeof value !== 'string' || value.trim().length > max || (required && !value.trim())) {
    throw new Error(field + ' 的格式或长度无效');
  }
  return value.trim() || null;
}

function date(value, field) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?(?:Z|[+-]\d\d:\d\d)$/.test(value)
    || !Number.isFinite(Date.parse(value)) || new Date(value.slice(0, 10)).toISOString().slice(0, 10) !== value.slice(0, 10)) {
    throw new Error(field + ' 必须是带时区的 ISO 8601 时间');
  }
  return value;
}

function tags(value) {
  if (value === undefined || value === null) return null;
  if (!Array.isArray(value) || value.length > 12) throw new Error('activity.tags 必须是最多 12 项的字符串数组');
  return JSON.stringify([...new Set(value.map((tag, index) => string(tag, 'activity.tags[' + index + ']', 45, true)))]);
}

function normalize(item) {
  const { source, title, url, publishedAt, activity } = object(item, '通知');
  const { name, type } = object(source, 'source');
  const provider = { website: 'website', wechat: 'we-mp-rss' }[type];
  if (type !== 'website' && type !== 'wechat') throw new Error('source.type 必须是 website 或 wechat');
  const link = URL.parse(string(url, 'url', 2048, true));
  if (!link || link.protocol !== 'https:' || link.username || link.password
    || (type === 'wechat' && link.host !== 'mp.weixin.qq.com')) throw new Error('url 必须是对应来源的 HTTPS 原文链接');
  link.hash = '';
  const result = {
    source: string(name, 'source.name', 120, true),
    provider,
    title: string(title, 'title', 240, true),
    url: link.href,
    publishedAt: date(publishedAt, 'publishedAt'),
  };
  if (activity === undefined || activity === null) return result;
  const a = object(activity, 'activity');
  if (a.scope !== '校内' && a.scope !== '校外竞赛') throw new Error('activity.scope 必须是校内或校外竞赛');
  result.activity = {
    scope: a.scope,
    category: string(a.category, 'activity.category', 60, true),
    summary: string(a.summary, 'activity.summary', 2000, true),
    tags: tags(a.tags),
    eligibility: string(a.eligibility, 'activity.eligibility', 500),
    deadline: date(a.deadline, 'activity.deadline'),
    eventStart: date(a.eventStart, 'activity.eventStart'),
    eventEnd: date(a.eventEnd, 'activity.eventEnd'),
    organizer: string(a.organizer, 'activity.organizer', 160),
    location: string(a.location, 'activity.location', 160),
  };
  if (result.activity.eventStart && result.activity.eventEnd
    && Date.parse(result.activity.eventEnd) < Date.parse(result.activity.eventStart)) {
    throw new Error('activity.eventEnd 不能早于 activity.eventStart');
  }
  return result;
}

function ingest(filename, items) {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(filename);
  try {
    db.exec('PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON; BEGIN IMMEDIATE');
    db.exec(`CREATE TABLE IF NOT EXISTS ingested_activities (
      activity_id INTEGER PRIMARY KEY REFERENCES activities(id) ON DELETE CASCADE,
      source_id INTEGER NOT NULL REFERENCES sources(id),
      scope TEXT NOT NULL
    )`);
    const findSource = db.prepare('SELECT id FROM sources WHERE name=? AND provider=?');
    const addSource = db.prepare('INSERT OR IGNORE INTO sources(name,provider) VALUES (?,?)');
    const findArticle = db.prepare('SELECT id FROM articles WHERE original_url=?');
    const addArticle = db.prepare('INSERT OR IGNORE INTO articles(original_url,title,published_at) VALUES (?,?,?)');
    const linkSource = db.prepare('INSERT OR IGNORE INTO article_sources(article_id,source_id) VALUES (?,?)');
    const findActivity = db.prepare(`SELECT v.id,m.source_id FROM activities v
      LEFT JOIN ingested_activities m ON m.activity_id=v.id
      WHERE v.article_id=? ORDER BY v.event_key='collector' DESC,v.id LIMIT 1`);
    const addActivity = db.prepare(`INSERT INTO activities(article_id,event_key,title,category,summary,eligible_group,deadline,tags,review_status,reviewed_at)
      VALUES (?,'collector',?,?,?,?,?,COALESCE(?,'[]'),'published',CURRENT_TIMESTAMP)`);
    const updateActivity = db.prepare('UPDATE activities SET title=?,category=?,summary=?,eligible_group=?,deadline=?,tags=COALESCE(?,tags) WHERE id=?');
    const saveScope = db.prepare(`INSERT INTO ingested_activities(activity_id,source_id,scope) VALUES (?,?,?)
      ON CONFLICT(activity_id) DO UPDATE SET scope=excluded.scope`);
    const saveDetails = db.prepare(`INSERT INTO official_activity_details(activity_id,event_start,event_end,location,organizer)
      VALUES (?,?,?,?,?) ON CONFLICT(activity_id) DO UPDATE SET event_start=excluded.event_start,
        event_end=excluded.event_end,location=excluded.location,organizer=excluded.organizer`);
    const counts = { newNotices: 0, knownNotices: 0, newActivities: 0, existingActivities: 0 };
    for (const item of items) {
      if (isWithdrawnNotice(item.title, item.url)) continue;
      addSource.run(item.source, item.provider);
      const sourceId = findSource.get(item.source, item.provider).id;
      const inserted = addArticle.run(item.url, item.title, item.publishedAt);
      counts[inserted.changes ? 'newNotices' : 'knownNotices']++;
      const articleId = findArticle.get(item.url).id;
      linkSource.run(articleId, sourceId);
      if (!item.activity) continue;
      const a = item.activity;
      const prior = findActivity.get(articleId);
      const fields = [item.title, a.category, a.summary, a.eligibility, a.deadline, a.tags];
      let activityId;
      if (prior) {
        counts.existingActivities++;
        if (prior.source_id !== sourceId) continue;
        activityId = prior.id;
        updateActivity.run(...fields, activityId);
      } else {
        activityId = addActivity.run(articleId, ...fields).lastInsertRowid;
        counts.newActivities++;
      }
      saveScope.run(activityId, sourceId, a.scope);
      saveDetails.run(activityId, a.eventStart, a.eventEnd, a.location, a.organizer);
    }
    db.exec('COMMIT');
    return counts;
  } finally {
    db.close();
  }
}

async function handle(req, res, sendJSON, readBody) {
  const token = process.env.CAMPUS_INGEST_TOKEN;
  if (!token) return sendJSON(res, 404, { error: '采集接口未启用' });
  if (!authorized(req.headers.authorization, token)) return sendJSON(res, 401, { error: '无效的采集凭据' });
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) {
    return sendJSON(res, 415, { error: '需要 application/json' });
  }
  if (Number(req.headers['content-length']) > 1024 * 1024) {
    return sendJSON(res, 413, { error: '请求体不能超过 1 MiB' });
  }
  let items;
  try {
    req.setEncoding('utf8');
    const input = JSON.parse(await readBody(req, 1024 * 1024));
    if (!Array.isArray(input?.items) || input.items.length < 1 || input.items.length > 100) {
      throw new Error('items 必须包含 1 至 100 条通知');
    }
    items = input.items.map((item, index) => {
      try { return normalize(item); } catch (error) {
        throw new Error('items[' + index + ']：' + error.message);
      }
    });
  } catch (error) {
    return sendJSON(res, 400, { error: error instanceof SyntaxError ? 'JSON 格式无效' : error.message });
  }
  try {
    const filename = configuredDatabase();
    if (!filename) return sendJSON(res, 503, { error: '未配置活动数据库' });
    return sendJSON(res, 200, ingest(filename, items));
  } catch (error) {
    console.error('采集入库失败', error.code);
    return sendJSON(res, 503, { error: '暂时无法写入活动数据库' });
  }
}

module.exports = { handle };
