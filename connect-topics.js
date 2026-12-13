'use strict';

// Match the subject of the activity using its title and explicit source tags.
const topicRules = {
  艺术设计: /艺术设计|美术设计|数字艺术|视觉传达|视觉设计|平面设计|插画|海报设计|字体设计|包装设计|服装设计|动画设计|交互设计|UI设计|UX设计|文创设计|文创产品设计|环境艺术设计|创意视觉/i,
  写作: /写作|征文|作文|文学创作|小说创作|诗歌创作|剧本创作|文案创作/,
  编程: /编程|程序设计|程序开发|代码开发|软件开发|算法竞赛|算法集训|蓝桥杯软件|\b(?:programming|atcoder|codeforces|icpc)\b/i,
  摄影: /摄影|写真创作|图片故事/,
  音乐: /音乐|乐器|声乐|合唱|交响|器乐|歌唱|校园歌手|校歌比赛/,
  运动: /体育|田径|篮球|足球|排球|羽毛球|乒乓球|网球|游泳|健身|马拉松|跑步|运动会|武术|体能|定向越野/,
  阅读: /阅读|读书|书友会|经典共读|书籍分享|图书导读/,
  视频剪辑: /视频剪辑|影视剪辑|视频制作|视频创作|短视频|影视后期|微电影制作/,
  外语: /外语|英语|英文|日语|法语|德语|西班牙语|俄语|韩语|四六级|雅思|托福|\b(?:ielts|toefl)\b/i,
  创业: /创业|创业计划|商业计划竞赛|企业孵化/,
  手工: /手工|非遗手作|手作|折纸|陶艺|扎染|剪纸|编织|木工|钩织|刺绣/,
  演讲辩论: /演讲|辩论|辩手|模拟联合国/,
  人工智能: /人工智能|机器学习|深度学习|计算机视觉|大语言模型|\b(?:ai|aigc|llm)\b/i,
  算法: /算法|\balgorithms?\b/i,
  数学建模: /数学建模|数模竞赛|\b(?:mcm|icm)\b/i,
  就业: /就业|求职|校招|校园招聘|招聘会|双选会|实习招聘|面试技巧|简历制作/,
  升学考研: /考研|研究生招生|推免|保研|升学/,
  考公: /考公|公务员考试|(?:国考|省考)(?:考试|备考|公告|培训|笔试|面试|讲座|报名|分享|经验|$)/,
  考编: /考编|事业单位招考|教师招聘考试|编制考试/,
};
const activityTypes = new Set([
  '学科竞赛', '创新创业', '讲座培训', '社会实践', '志愿服务', '文体活动', '科研项目', '职业发展',
]);

function normalizeDirection(value) {
  const name = value.trim().normalize('NFKC');
  return name === '设计' ? '艺术设计' : name;
}

function normalizeDirections(values) {
  return [...new Set(values.map(normalizeDirection).filter(Boolean))];
}

function activityTopics(activity) {
  const title = activity.title.normalize('NFKC');
  const subject = /招聘|宣讲会|双选会|校招/.test(title)
    ? title.replace(/[^，。！？、：:·｜|—（）()\s]*(?:学院|学系|协会|研究院)(?=\s*招聘|\s*宣讲会|\s*校招|[：:·｜|—\s])/g, '')
    : title;
  const subjects = [subject, ...activity.tags.map((tag) => tag.normalize('NFKC'))];
  return Object.entries(topicRules)
    .filter(([topic, rule]) => subjects.some((text) => text === topic || rule.test(text)))
    .map(([topic]) => topic);
}

function titleMatches(title, direction) {
  if (direction.length < 2) return false;
  if (!/^[a-z\d ._+#-]+$/i.test(direction)) return title.includes(direction);
  const escaped = direction.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('(?<![a-z0-9])' + escaped + '(?![a-z0-9+])').test(title);
}

function directionMatches(activity, direction) {
  const name = normalizeDirection(direction);
  if (!name) return false;
  if (Object.hasOwn(topicRules, name)) return (activity.focusTopics || activityTopics(activity)).includes(name);
  if (activity.category === name) return true;
  const key = name.toLowerCase();
  if (activity.tags.some((tag) => tag.normalize('NFKC').trim().toLowerCase() === key)) return true;
  if (activityTypes.has(name)) return false;
  return titleMatches(activity.title.normalize('NFKC').toLowerCase(), key);
}

function confirmedTopicTags(activity, values) {
  return normalizeDirections(values).filter((tag) => !Object.hasOwn(topicRules, tag) || directionMatches(activity, tag));
}

module.exports = { activityTopics, confirmedTopicTags, directionMatches, normalizeDirections };
