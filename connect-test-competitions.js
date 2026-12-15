'use strict';

const tracks = [
  { key: 'design', interest: '艺术设计', fields: ['视觉传达设计', '动画', '建筑学', '城乡规划'],
    titles: ['校园公共空间创意设计赛', '校园导视系统视觉设计赛'] },
  { key: 'writing', interest: '写作', fields: ['汉语言文学', '汉语国际教育'],
    titles: ['校园故事微篇写作赛', '校园主题征文赛'] },
  { key: 'code', interest: '编程', fields: ['计算机科学与技术', '软件工程', '网络工程', '智能科学与技术', '工业软件', '信息管理与信息系统', '计算机', '计算机类', '人工智能', '信息安全', '网络空间安全', '物联网工程'],
    titles: ['校园服务程序设计赛', '算法编程限时挑战赛'] },
  { key: 'photo', interest: '摄影', fields: [],
    titles: ['校园建筑光影摄影赛', '校园纪实图片故事赛'] },
  { key: 'music', interest: '音乐', fields: ['音乐学', '音乐表演', '舞蹈编导'],
    titles: ['校园声音创作与表演赛', '音乐与舞台编创挑战赛'] },
  { key: 'sport', interest: '运动', fields: ['体育教育', '休闲体育'],
    titles: ['校园定向越野挑战赛', '体育技能与体能挑战赛'] },
  { key: 'reading', interest: '阅读', fields: ['学前教育'],
    titles: ['儿童阅读活动方案赛', '经典阅读导读挑战赛'] },
  { key: 'video', interest: '视频剪辑', fields: ['广告学'],
    titles: ['公益主题短视频剪辑赛', '校园微电影后期制作赛'] },
  { key: 'languages', interest: '外语', fields: ['英语', '商务英语', '日语', '朝鲜语', '外国语言文学类'],
    titles: ['外语校园导览挑战赛', '外语翻译与跨文化沟通赛'] },
  { key: 'business', interest: '创业', fields: ['工商管理', '人力资源管理', '市场营销', '电子商务', '工商管理类'],
    titles: ['校园创业项目提案赛', '创业项目用户调研挑战赛'] },
  { key: 'craft', interest: '手工', fields: [],
    titles: ['非遗手作图案创作赛', '环保材料手工制作赛'] },
  { key: 'debate', interest: '演讲辩论', fields: ['行政管理', '社会工作', '劳动与社会保障', '公共管理类'],
    titles: ['校园公共议题辩论赛', '公益项目演讲挑战赛'] },
  { key: 'finance', fields: ['金融工程', '金融学', '投资学', '财务管理', '会计学', '国际经济与贸易'],
    titles: ['企业财务案例分析赛', '跨境经营与投资分析赛'] },
  { key: 'electronics', fields: ['通信工程', '电子信息科学与技术', '微电子科学与工程', '电子信息类', '自动化'],
    titles: ['无线通信方案设计赛', '传感器电路设计挑战赛'] },
  { key: 'engineering', fields: ['机械设计制造及其自动化', '车辆工程', '机械电子工程', '汽车服务工程', '机器人工程', '智能制造工程', '飞行器设计与工程', '无人驾驶航空器系统工程', '机械类', '航空航天类'],
    titles: ['智能装备结构设计赛', '移动机器人任务挑战赛'] },
  { key: 'services', fields: ['旅游管理', '酒店管理', '会展经济与管理', '旅游管理类'],
    titles: ['文旅路线策划挑战赛', '校园会展运营模拟赛'] },
  { key: 'logistics', fields: ['物流工程', '物流管理', '工业工程'],
    titles: ['仓配网络优化案例赛', '供应链运营沙盘赛'] },
  { key: 'health', fields: ['护理学', '健康服务与管理', '康复治疗学'],
    titles: ['校园健康服务情景赛', '基础护理与康复案例赛'] },
  { key: 'food', fields: ['食品营养与健康', '食品质量与安全', '食品科学与工程类'],
    titles: ['校园膳食营养设计赛', '食品质量检测方案赛'] },
  { key: 'pharmacy', fields: ['制药工程', '药物分析', '药物制剂', '中药学', '药学类'],
    titles: ['药品质量分析案例赛', '药物制剂工艺设计赛'] },
  { key: 'materials', fields: ['材料科学与工程', '新能源材料与器件', '应用化学', '化学工程与工艺'],
    titles: ['功能材料应用方案赛', '绿色化工流程优化赛'] },
  { key: 'math', fields: ['数据科学与大数据技术', '数据计算及应用', '应用统计学', '数学与应用数学', '信息与计算科学', '大数据', '数学类', '统计学类'],
    titles: ['校园客流数学建模赛', '公开数据统计分析赛'] },
];

const registrationStart = '2026-12-14T00:00:00+08:00';
const testWindowEnd = Date.parse('2026-12-18T00:00:00+08:00');

function getTestCompetitions(now = Date.now()) {
  const setting = process.env.CAMPUS_TEST_COMPETITIONS;
  if (setting === '0' || (setting !== '1' && (now < Date.parse(registrationStart) || now >= testWindowEnd))) return [];
  return tracks.flatMap(({ key, interest, fields, titles }, trackIndex) => titles.map((title, index) => {
    const day = 15 + (trackIndex + index) % 3;
    const registrationDeadline = '2026-12-' + day + 'T23:59:59+08:00';
    return {
      id: 'test-' + key + '-' + (index + 1),
      title: title + '（仅测试）',
      category: '学科竞赛',
      tags: interest ? [interest] : [],
      fields,
      organizer: '校讯通测试数据',
      description: '用于验证竞赛推荐、筛选、收藏和日程功能的样例。',
      eligibility: '全体在校生',
      allowedGrades: [],
      registrationStart,
      registrationDeadline,
      eventStartTime: registrationDeadline,
      registrationMethod: '仅测试，无需实际报名',
      registrationUrl: null,
      sourceUrl: null,
      scope: '校内',
      archive: now > Date.parse(registrationDeadline),
      demo: true,
      testOnly: true,
    };
  }));
}

module.exports = { getTestCompetitions };
