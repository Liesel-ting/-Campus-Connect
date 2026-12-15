'use strict';

const withdrawnTitles = new Set([
  '【重点推荐】多所高校报道认定！2026大学生英语词汇大赛报名中',
  '英语语法不好能报吗？｜大赛报名前先看这篇',
  '热门竞赛Top10 | 把创意转化为可落地的 AI 应用原型',
  '枚举探测（不会入库）',
].map(normalizeTitle));

function normalizeTitle(title) {
  return title.normalize('NFKC').replace(/\s/g, '');
}

function isWithdrawnNotice(title, url) {
  if (withdrawnTitles.has(normalizeTitle(title))) return true;
  const source = URL.parse(url || '');
  return source?.hostname === 'mp.weixin.qq.com' && source.pathname === '/s/__enum_probe__';
}

function withdrawNotices(databasePath) {
  const fs = require('node:fs');
  if (!fs.statSync(databasePath).isFile()) throw new Error('活动数据库路径无效');
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(databasePath);
  try {
    db.exec('PRAGMA busy_timeout = 5000; BEGIN IMMEDIATE');
    const rows = db.prepare(`SELECT v.id, v.title, a.original_url FROM activities v
      JOIN articles a ON a.id = v.article_id WHERE v.review_status <> 'withdrawn'`).all();
    const withdraw = db.prepare("UPDATE activities SET review_status = 'withdrawn', reviewed_at = CURRENT_TIMESTAMP WHERE id = ?");
    const ids = [];
    for (const row of rows) {
      if (!isWithdrawnNotice(row.title, row.original_url)) continue;
      withdraw.run(row.id);
      ids.push('official-' + row.id);
    }
    db.exec('COMMIT');
    return ids;
  } finally {
    db.close();
  }
}

module.exports = { isWithdrawnNotice, withdrawNotices };

if (require.main === module) {
  const { configuredDatabase } = require('./connect-catalog');
  const databasePath = process.argv[2] || configuredDatabase();
  if (!databasePath) throw new Error('请指定活动 SQLite 数据库路径');
  console.log(JSON.stringify({ withdrawn: withdrawNotices(databasePath) }));
}
