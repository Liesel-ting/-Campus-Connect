'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { getActivities: demoActivities } = require('./connect-data');

const settingPath = path.join(__dirname, 'data', 'connect-catalog.json');
const schools = new Set(['www.zcst.edu.cn', 'tw.zcst.edu.cn', 'jx.zcst.edu.cn', 'jobnew.zcst.edu.cn']);
const platforms = new Set(['ac.nowcoder.com', 'atcoder.jp']);
const programmingFields = [
  '计算机', '软件工程', '人工智能', '数据科学', '网络工程', '网络空间安全',
  '信息安全', '物联网', '智能科学', '数学与应用数学', '信息与计算科学',
];

function configuredDatabase() {
  if (process.env.CAMPUS_DATA_MODE === 'demo') return '';
  if (process.env.CAMPUS_SQLITE_PATH) return process.env.CAMPUS_SQLITE_PATH;
  if (!fs.existsSync(settingPath)) return '';
  const settings = JSON.parse(fs.readFileSync(settingPath, 'utf8').replace(/^\uFEFF/, ''));
  if (typeof settings.sqlitePath !== 'string' || !settings.sqlitePath.trim()) {
    throw new Error('缺少官网数据库路径');
  }
  return path.resolve(__dirname, settings.sqlitePath);
}

function officialUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return false;
    if (schools.has(url.host)) return true;
    if (url.host === 'ac.nowcoder.com') return /^\/acm\/contest\/\d+$/.test(url.pathname);
    return url.host === 'atcoder.jp' && /^\/contests\/[A-Za-z0-9_-]+$/.test(url.pathname);
  } catch {
    return false;
  }
}

function strings(value) {
  try {
    const parsed = JSON.parse(value || '[]');
    return Array.isArray(parsed) ? parsed.filter((term) => typeof term === 'string').slice(0, 12) : [];
  } catch {
    return [];
  }
}

function deadlineTime(value) {
  if (!value) return null;
  return /(?:Z|[+-]\d{2}:\d{2})$/.test(value) ? value : value + '+08:00';
}

function archived(row, deadline) {
  const terminal = row.event_end || row.event_start || deadline;
  if (terminal) {
    const grace = row.event_start && !row.event_end ? 24 * 3600000 : 0;
    return Date.parse(terminal) + grace < Date.now();
  }
  return !!row.published_at && Date.parse(deadlineTime(row.published_at)) < Date.now() - 45 * 86400000;
}

function activityFrom(row) {
  const eligibility = row.eligible_group || '';
  const deadline = deadlineTime(row.deadline);
  const unrestricted = /^(全体|全校)(在校生|学生|本科生)$/.test(eligibility.trim());
  const scope = platforms.has(new URL(row.original_url).host) ? '校外竞赛' : '校内';
  return {
    // The official and demo namespaces remain separate in saved favorites and schedules.
    id: 'official-' + row.id,
    title: row.title,
    category: row.category,
    tags: strings(row.tags),
    description: row.summary || '',
    organizer: row.organizer || row.source_name,
    eligibility: eligibility || '待查阅原文',
    registrationDeadline: deadline,
    registrationStart: deadlineTime(row.registration_start),
    eventStartTime: row.event_start || null,
    eventEndTime: row.event_end || null,
    location: row.location || '',
    registrationMethod: '以官网原文为准',
    registrationUrl: null,
    sourceUrl: row.original_url,
    sourceName: row.source_name,
    scope,
    publishedAt: deadlineTime(row.published_at),
    allowedGrades: unrestricted ? [] : null,
    fields: scope === '校外竞赛' && row.category === '学科竞赛' ? programmingFields : [],
    archive: archived(row, deadline),
    demo: false,
  };
}

function readOfficial(databasePath) {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(databasePath, { readOnly: true });
  try {
    db.exec('PRAGMA busy_timeout = 3500');
    const hasDetails = db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'official_activity_details' AND type = 'table'").get();
    const hasRegistrationStart = hasDetails && db.prepare('PRAGMA table_info(official_activity_details)').all()
      .some((col) => col.name === 'registration_start');
    const detailFields = (hasDetails ? 'd.event_start, d.event_end, d.location, d.organizer'
      : 'NULL AS event_start, NULL AS event_end, NULL AS location, NULL AS organizer')
      + (hasRegistrationStart ? ', d.registration_start' : ', NULL AS registration_start');
    const details = hasDetails ? 'LEFT JOIN official_activity_details d ON d.activity_id = v.id' : '';
    const rows = db.prepare(
      'SELECT v.id, v.title, v.category, v.summary, v.eligible_group, v.deadline, v.tags, ' + detailFields
      + ', a.published_at, a.original_url, '
      + "(SELECT s.name FROM sources s JOIN article_sources j ON j.source_id=s.id WHERE j.article_id=a.id AND s.provider='website' ORDER BY s.id LIMIT 1) AS source_name "
      + 'FROM activities v JOIN articles a ON a.id=v.article_id ' + details
      + " WHERE v.review_status='published' ORDER BY v.id"
    ).all();
    const sources = db.prepare(
      "SELECT s.name, COUNT(DISTINCT j.article_id) AS notices FROM sources s JOIN article_sources j ON j.source_id=s.id "
      + "JOIN articles a ON a.id=j.article_id WHERE s.provider='website' "
      + "AND (a.original_url LIKE 'https://www.zcst.edu.cn/%' OR a.original_url LIKE 'https://tw.zcst.edu.cn/%' "
      + "OR a.original_url LIKE 'https://jx.zcst.edu.cn/%' OR a.original_url LIKE 'https://jobnew.zcst.edu.cn/%' "
      + "OR a.original_url LIKE 'https://ac.nowcoder.com/acm/contest/%' OR a.original_url LIKE 'https://atcoder.jp/contests/%') "
      + 'GROUP BY s.id ORDER BY s.id'
    ).all();
    const activities = rows.filter((r) => r.source_name && officialUrl(r.original_url)).map(activityFrom);
    activities.sort((a, b) => Number(a.archive) - Number(b.archive) ||
      String(b.eventStartTime || b.publishedAt || '').localeCompare(String(a.eventStartTime || a.publishedAt || '')));
    return { activities, sources, dataMode: 'official' };
  } finally {
    db.close();
  }
}

function getCatalog() {
  const filename = configuredDatabase();
  const catalog = filename ? readOfficial(filename) : { activities: demoActivities(), sources: [], dataMode: 'demo' };
  const catalogVersion = crypto.createHash('sha256').update(JSON.stringify(catalog.activities)).digest('hex').slice(0, 16);
  return { ...catalog, catalogVersion, activeCount: catalog.activities.filter((a) => !a.archive).length };
}

module.exports = { getCatalog };
