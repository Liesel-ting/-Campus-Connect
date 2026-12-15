'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { completeJSON, recommend } = require('./connect-api');
const { configuredDatabase } = require('./connect-catalog');
const { analyze } = require('./connect-growth');

const live = process.argv.includes('--live');
const recommendOnly = process.argv.includes('--recommend-only');
const outputLimit = recommendOnly ? 8192 : 2048;
const profile = {
  grade: '大二', college: '计算机学院', major: '软件工程',
  interests: ['编程', '写作'], careerDirections: ['就业'],
  preferredActivityTypes: ['学科竞赛', '讲座培训'],
};
const dimensions = ['项目实践', '专业基础', '团队协作', '表达沟通', '学习能力', '职业探索']
  .map((name) => ({ name, value: 0, target: 70, refs: [] }));
const growthInput = {
  goal: '就业', profile, evidence: [{ title: '模拟小组课程项目', summary: '负责需求整理和页面开发。' }],
};

function loadConfig() {
  const file = path.join(__dirname, 'config.json');
  const settings = fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')).llm || {}
    : {};
  return {
    model: String(process.env.LLM_MODEL || settings.model || 'deepseek-flash').trim(),
    baseUrl: String(process.env.LLM_BASE_URL || settings.baseUrl || 'https://api.deepseek.com/v1').trim(),
    apiKey: live ? String(process.env.LLM_API_KEY || settings.apiKey || '').trim() : '',
  };
}

function setupCatalog() {
  const localSnapshot = path.join(__dirname, '..', '校讯通数据库原型', 'campus-auto.sqlite3');
  if (!configuredDatabase() && process.env.CAMPUS_DATA_MODE !== 'demo' && fs.existsSync(localSnapshot)) {
    process.env.CAMPUS_SQLITE_PATH = localSnapshot;
  }
  process.env.CAMPUS_TEST_COMPETITIONS = '0';
  return configuredDatabase();
}

function usageFields(usage, model) {
  const input = usage?.prompt_tokens;
  const output = usage?.completion_tokens;
  if (!Number.isInteger(input) || !Number.isInteger(output)) throw new Error('DeepSeek 响应未提供 Token 用量');
  const hit = usage.prompt_cache_hit_tokens ?? usage.prompt_tokens_details?.cached_tokens ?? 0;
  const miss = usage.prompt_cache_miss_tokens ?? Math.max(0, input - hit);
  return {
    '输入 Token': input,
    '缓存命中': hit,
    '缓存未命中': miss,
    '输出 Token': output,
    '峰时估算（元）': model === 'deepseek-flash'
      ? ((hit * 0.04 + miss * 2 + output * 8) / 1_000_000).toFixed(6) : '需按模型单价折算',
  };
}

function capture(row, config, example) {
  return async (url, request) => {
    const body = JSON.parse(request.body);
    const input = JSON.parse(body.messages[1].content);
    row['候选数'] = input.candidates?.length ?? 0;
    row['请求字节数'] = Buffer.byteLength(request.body);
    if (!live) {
      return Response.json({ choices: [{ message: { content: JSON.stringify(example) } }] });
    }
    if (row['请求字节数'] > 40960) throw new Error('样例请求超过 40 KiB，已停止本次调用');
    const started = performance.now();
    const response = await fetch(url, {
      ...request,
      ...(recommendOnly ? { signal: AbortSignal.timeout(90000) } : {}),
      body: JSON.stringify({ ...body, max_tokens: outputLimit }),
    });
    if (!response.ok) return response;
    const result = await response.json();
    row['用时（毫秒）'] = Math.round(performance.now() - started);
    Object.assign(row, usageFields(result.usage, config.model));
    if (result.choices?.[0]?.finish_reason === 'length') {
      throw new Error('达到输出上限，仅供估算本次耗用');
    }
    return Response.json(result);
  };
}

async function main() {
  if (process.argv.slice(2).some((arg) => !['--live', '--recommend-only'].includes(arg))) {
    throw new Error('用法 node measure-deepseek.js [--live] [--recommend-only]');
  }
  const config = loadConfig();
  if (live && (!config.apiKey || /placeholder|your|这里|填/i.test(config.apiKey) || config.apiKey.length < 16)) {
    throw new Error('请先在 config.json 的 llm.apiKey 中配置有效的 DeepSeek 密钥');
  }
  const database = setupCatalog();
  const maxCalls = recommendOnly ? 1 : 3;
  console.log('模式 ' + (live ? '实测，最多 ' + maxCalls + ' 次付费请求，每次输出上限 '
    + outputLimit + ' Token' : '免费预演，使用本地模拟响应'));
  console.log('模型 ' + config.model + ' · 活动库 ' + (database ? path.basename(database) : '项目演示数据'));
  const steps = [
    ['首页推荐', { recommendations: [] }, (sample) => recommend({ profile }, config, true, sample)],
    ['成长能力分析', { dimensions }, (sample) => analyze(growthInput, config,
      (settings, prompt, input) => completeJSON(settings, prompt, input, sample))],
    ['成长行动建议', { analysis: '用于测算', skills: ['整理项目经历'], category: '学科竞赛', items: [] },
      (sample) => analyze({ ...growthInput, dimensions }, config,
        (settings, prompt, input) => completeJSON(settings, prompt, input, sample))],
  ];
  const results = [];
  for (const [label, example, run] of steps.slice(0, maxCalls)) {
    const row = { '功能': label };
    try {
      if (live) console.log('正在测量 ' + label + '…');
      await run(capture(row, config, example));
      row['结果'] = row['请求字节数'] ? '完成' : '无合格候选，未调用';
    } catch (error) {
      row['结果'] = error.message;
      process.exitCode = 1;
    }
    results.push(row);
  }
  console.table(results);
  if (live) console.log('峰时金额按 DeepSeek 官网公开单价估算。结算金额以控制台账单为准。');
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
