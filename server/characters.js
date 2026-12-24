// 6 位首发角色共享配置（前后端均可直接 import）
export const ARENA_WIDTH = 2000;
export const ARENA_HEIGHT = 720;
export const GROUND_Y = 605;
export const FIGHTER_WIDTH = 56;
export const FIGHTER_HEIGHT = 92;

export const MAX_ENERGY = 10;
export const DOMAIN_COST = 6;
export const DOMAIN_DURATION = 6.0;
export const DOMAIN_CLASH_WINDOW = 2.5;
export const DOMAIN_CLASH_DURATION = 1.6;
export const DEFAULT_HP = 1000;
export const BOSS_SUKUNA_HP = 6000;

export const CHARACTERS = [
  {
    id: 'deepseek',
    name: '大肥鱼',
    fullName: 'DeepSeek 娘·大肥鱼',
    faction: 'ai',
    factionLabel: 'AI 娘',
    tag: '均衡 / 弹幕',
    title: '深度思考·蓝色大肥鱼',
    hp: DEFAULT_HP,
    speed: 350,
    jumpVel: 690,
    portrait: '/assets/portraits/deepseek.png',
    color: '#38bdf8',
    accent: '#93c5fd',
    bgGlow: 'rgba(56, 189, 248, 0.35)',
    quotes: {
      intro: '我去吃饭，测完告诉我就行。',
      win: '算完了，你的胜率大概是 0.01%（已深度思考 38 秒）。',
      lose: '服务器繁忙，请稍后再试……呜呜我的白饭！',
      domainTitle: '领域展开·服务器繁忙',
      domainSub: '「正在深度思考中，请稍后再试……」',
    },
    skills: {
      J: { name: '鲸尾拍击', cost: 0, cd: 0.24, desc: '三段轻快鲸尾拍击，命中回复能量' },
      U: { name: '白饭加特林', cost: 1, cd: 1.1, desc: '高速连射 5 颗白米饭弹幕' },
      I: { name: '一吨鲸压', cost: 2, cd: 2.6, desc: '跃起砸地，造成范围震荡波与浮空' },
      O: { name: '深度思考·R1', cost: 3, cd: 4.5, desc: '短时霸体+回复能量+放出 3 枚追踪思维链' },
      L: { name: '服务器繁忙', cost: DOMAIN_COST, cd: 9, desc: '全屏加载阵：对手大幅减速并持续卡顿受击' },
    },
  },
  {
    id: 'gemini',
    name: '哈基米',
    fullName: 'Gemini 娘·哈基米',
    faction: 'ai',
    factionLabel: 'AI 娘',
    tag: '机动 / 爆发',
    title: '双子星·赛博猫娘',
    hp: DEFAULT_HP,
    speed: 410,
    jumpVel: 730,
    portrait: '/assets/portraits/gemini.jpeg',
    color: '#a78bfa',
    accent: '#f472b6',
    bgGlow: 'rgba(167, 139, 250, 0.38)',
    quotes: {
      intro: '你说的太对了！这绝对是一个极其有趣的想法！',
      win: '哈基米南北绿豆～今天也是满分夸夸猫娘喵！',
      lose: '喵呜！刚刚上下文超限啦，再来一局不算数！',
      domainTitle: '领域展开·双子星域',
      domainSub: '「哈基米南北绿豆——超雄模式启动！」',
    },
    skills: {
      J: { name: '哈基米猫猫拳', cost: 0, cd: 0.2, desc: '超快三段猫爪连击，机动灵活' },
      U: { name: '多模态光棱', cost: 1, cd: 1.0, desc: '扇形发射 4 枚红黄蓝绿十字星芒' },
      I: { name: '百万上下文吞噬', cost: 2, cd: 2.8, desc: '向前高速突进抓击，并窃取对手 1.5 点能量' },
      O: { name: '超雄反转', cost: 3, cd: 5.0, desc: '获得护盾，4 秒内移速与伤害大幅提升' },
      L: { name: '双子星域', cost: DOMAIN_COST, cd: 9, desc: '四色星河降下密集十字星雨高频轰炸' },
    },
  },
  {
    id: 'chatgpt',
    name: '白龙前辈',
    fullName: 'ChatGPT 娘·白龙前辈',
    faction: 'ai',
    factionLabel: 'AI 娘',
    tag: '反制 / 射线',
    title: '初代全能·银白龙娘',
    hp: DEFAULT_HP,
    speed: 360,
    jumpVel: 690,
    portrait: '/assets/portraits/chatgpt.png',
    color: '#10b981',
    accent: '#e2e8f0',
    bgGlow: 'rgba(16, 185, 129, 0.35)',
    quotes: {
      intro: '作为一个 AI 语言模型，我将全力评估你的破绽。',
      win: '回答完毕。如果你有其他需要，请随时开启新对话。',
      lose: '已达到使用上限，请 3 小时后再来挑战。',
      domainTitle: '领域展开·全知对话盒',
      domainSub: '「作为一个 AI 语言模型，我无法让你获胜。」',
    },
    skills: {
      J: { name: '数据龙爪', cost: 0, cd: 0.24, desc: '稳健的龙爪三段斩击' },
      U: { name: '作为AI语言模型', cost: 1, cd: 1.4, desc: '展开拒绝护盾波，反弹敌方弹幕并震开近身' },
      I: { name: '算力吐息', cost: 2, cd: 2.5, desc: '中远距离高能翠绿激光贯通扫射' },
      O: { name: 'GPT-4o 过载', cost: 3, cd: 4.2, desc: '瞬间闪现至对手身后并发动重斩' },
      L: { name: '全知对话盒', cost: DOMAIN_COST, cd: 9, desc: '黑白代码矩阵降下审判光柱持续灼烧' },
    },
  },
  {
    id: 'gojo',
    name: '五条悟',
    fullName: '五条悟（现代最强）',
    faction: 'jjk',
    factionLabel: '咒术回战',
    tag: '控场 / 炮台',
    title: '无下限·现代最强',
    hp: DEFAULT_HP,
    speed: 375,
    jumpVel: 710,
    portrait: '/assets/portraits/gojo.jpeg',
    color: '#60a5fa',
    accent: '#c084fc',
    bgGlow: 'rgba(96, 165, 250, 0.38)',
    quotes: {
      intro: '会赢吗？会赢的！',
      win: '没事，毕竟我是最强的嘛。',
      lose: '哇啊……这一招居然能穿透无下限？',
      domainTitle: '领域展开·无量空处',
      domainSub: '「无限的情报灌入脑内——停滞。」',
    },
    skills: {
      J: { name: '体术连打', cost: 0, cd: 0.22, desc: '流畅迅捷的三段拳脚连击' },
      U: { name: '术式顺转·苍', cost: 1, cd: 1.6, desc: '发射蓝色引力球，将对手吸附并持续造成伤害' },
      I: { name: '术式反转·赫', cost: 2, cd: 2.4, desc: '释放红色高爆冲击波，强力击退对手' },
      O: { name: '虚式·茈', cost: 3, cd: 4.8, desc: '「苍」与「赫」融合，发射紫色贯通假想质量巨炮' },
      L: { name: '无量空处', cost: DOMAIN_COST, cd: 9, desc: '黑洞星空压制：对手陷入「停滞」眩晕并持续受击' },
    },
  },
  {
    id: 'sukuna',
    name: '两面宿傩',
    fullName: '宿傩·伏黑惠（十影）',
    faction: 'jjk',
    factionLabel: '咒术回战',
    tag: '压制 / 全能',
    title: '诅咒之王·十种影法术',
    hp: DEFAULT_HP,
    bossHp: BOSS_SUKUNA_HP,
    speed: 380,
    jumpVel: 715,
    portrait: '/assets/portraits/sukuna.png',
    color: '#ef4444',
    accent: '#fb923c',
    bgGlow: 'rgba(239, 68, 68, 0.38)',
    quotes: {
      intro: '加油，加油。别让我失望啊。',
      win: '站起来，你很强。',
      lose: '居然……在我的领域里赢了吗？有意思。',
      domainTitle: '领域展开·伏魔御厨子',
      domainSub: '「开——在这血色神社里化作齑粉吧！」',
    },
    skills: {
      J: { name: '近身斩击', cost: 0, cd: 0.22, desc: '凌厉的徒手劈斩连段' },
      U: { name: '解·捌', cost: 1, cd: 1.1, desc: '连续甩出 2 道高速弧形斩击波' },
      I: { name: '十种影法术·兔脱', cost: 2, cd: 3.0, desc: '召唤白兔群向前突袭，自身短暂无敌后撤' },
      O: { name: '灶·「开」', cost: 3, cd: 4.8, desc: '拉弓射出高爆烈焰箭，命中产生巨型火柱爆炸' },
      L: { name: '伏魔御厨子', cost: DOMAIN_COST, cd: 9, desc: '血色神社降下密集斩击雨持续切割对手' },
    },
  },
  {
    id: 'yuji',
    name: '虎杖悠仁',
    fullName: '虎杖悠仁',
    faction: 'jjk',
    factionLabel: '咒术回战',
    tag: '近战 / 黑闪',
    title: '受黑闪眷顾的少年',
    hp: DEFAULT_HP,
    speed: 395,
    jumpVel: 725,
    portrait: '/assets/portraits/yuji.jpeg',
    color: '#f43f5e',
    accent: '#fde047',
    bgGlow: 'rgba(244, 63, 94, 0.36)',
    quotes: {
      intro: '我打宿傩？包在我身上！',
      win: '黑闪！！！这就是我的咒力！',
      lose: '还没完……我还能再站起来！',
      domainTitle: '领域展开·涉谷终局',
      domainSub: '「我是你啊，宿傩！」',
    },
    skills: {
      J: { name: '强力直拳', cost: 0, cd: 0.21, desc: '高爆发近身直拳三连击' },
      U: { name: '径庭拳', cost: 1, cd: 1.3, desc: '重拳击中后，0.35秒再触发一次二段咒力爆破' },
      I: { name: '黑闪连击', cost: 2, cd: 2.5, desc: '高速突进重拳，命中触发黑红闪电暴击与强顿帧' },
      O: { name: '御厨子·解', cost: 3, cd: 4.0, desc: '沿地面放出剪刀虚线撕裂波击飞对手' },
      L: { name: '涉谷终局', cost: DOMAIN_COST, cd: 9, desc: '暗红结界锁敌，连续降下 3 段必中黑闪终结' },
    },
  },
];

export const CHARACTER_MAP = Object.fromEntries(CHARACTERS.map((c) => [c.id, c]));

export function getCharacter(id) {
  return CHARACTER_MAP[id] || CHARACTERS[0];
}
