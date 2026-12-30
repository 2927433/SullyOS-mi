import type { GameTheme } from '../types';

export type PlayKind = 'romance' | 'mystery' | 'life' | 'murder' | 'infinite' | 'party';
export type TRPGStory = {
  id: string;
  kind: PlayKind;
  title: string;
  hook: string;
  lore: string;
  minutes: number;
  theme: GameTheme;
};

/** min 只统计受邀队友，玩家本人不占名额。 */
export const PLAY_KINDS: Record<PlayKind, { label: string; subtitle: string; dice: boolean; min: number }> = {
  romance:  { label: '双人恋爱', subtitle: '把心动藏在选择里', dice: false, min: 1 },
  mystery:  { label: '悬疑推理', subtitle: '拼起线索，找出真相', dice: true, min: 1 },
  life:     { label: '生活模拟', subtitle: '和喜欢的人过日子', dice: false, min: 1 },
  murder:   { label: '多人剧本杀', subtitle: '各怀秘密，同桌对证', dice: false, min: 2 },
  infinite: { label: '无限流', subtitle: '带上行囊，穿过下一关', dice: true, min: 1 },
  party:    { label: '欢乐派对', subtitle: '来一局即兴小游戏', dice: false, min: 1 },
};

// id 会随邀请函与存档保留。lore 是玩家可以预览、修改的公开设定。
export const STORIES: TRPGStory[] = [
  {
    id: 'romance-1', kind: 'romance', theme: 'modern', minutes: 15,
    title: '只剩一张车票', hook: '末班车快开了，谁先开口说留下？',
    lore: '海边小站，末班车只剩一张票。你们各有一件明早必须赶回去办的事。站长说，如果两个人都留下，清晨可以搭送花的货车。雨棚下有一台照相亭，里面掉出一张你们还没拍过的合照。离检票还有十分钟。',
  },
  {
    id: 'romance-2', kind: 'romance', theme: 'fantasy', minutes: 20,
    title: '明信片寄给昨天', hook: '今晚写下的话，昨天的你会收到。',
    lore: '山顶邮局只在落日后收信。两人各有一张能寄回昨天的明信片，可以挽回昨日见面时一次小小的遗憾。只有寄信人记得被改写的片段。第一封信落进邮筒时，门外响起了昨天那场雨。最后一班缆车前还可以选择保留原样。',
  },
  {
    id: 'romance-3', kind: 'romance', theme: 'modern', minutes: 15,
    title: '收音机里的告白', hook: '深夜点歌台，只剩你们两个听众。',
    lore: '校园电台即将停播。你们被叫回来代最后一班夜班，只能隔着录音棚的玻璃和耳机说话。纸箱里有三封没播过的匿名点歌信，其中一封描述了只有你们知道的一个瞬间。由两人决定读哪一封，最后一句留给关掉麦克风以后。',
  },
  {
    id: 'mystery-1', kind: 'mystery', theme: 'modern', minutes: 25,
    title: '第十三层', hook: '十二层的酒店，电梯却停在了十三层。',
    lore: '凌晨三点，酒店电梯显示十三层，消防图上却只有十二层。监控里有个和你穿着相同的人，正站在走廊尽头向同伴招手。请调查值班簿、门禁时间和镜头里的反光，在早班交接前解释多出的一层和那个身影。所有异常都有现实中的解释。',
  },
  {
    id: 'mystery-2', kind: 'mystery', theme: 'modern', minutes: 30,
    title: '消失的第七位乘客', hook: '七张检过的票，车上只有六个人。',
    lore: '雪夜，观光列车的封闭包厢在穿过隧道后少了一位乘客。桌上还摆着七杯热茶，最靠窗的一杯没有倒影。你们受列车长委托，在抵达终点前比对检票孔、窗外倒影与茶水车路线，查清第七人何时离开。不要借超自然力量收尾。',
  },
  {
    id: 'mystery-3', kind: 'mystery', theme: 'cyber', minutes: 20,
    title: '雨停之前来电', hook: '失物招领箱里，三部手机同时响了。',
    lore: '霓虹街区的失物招领处即将打烊。三部旧手机同时响起，同一个声音报出三个不同的取件码。雨停后无人车就会取走最后一件失物。请听录音里的背景声，核对路牌与收据，判断该把哪件东西交给谁。允许先按下暂停取件。',
  },
  {
    id: 'mystery-lantern', kind: 'mystery', theme: 'fantasy', minutes: 30,
    title: '雪驿灯影', hook: '一盏灯挂在门前，灯影却往山上走。',
    lore: '古时，关外驿道大雪封山。你和同伴刚把一封急信送到山中客栈，驿卒就认出信上封泥属于失踪三年的掌柜。入夜，门前两盏红灯都静着，其中一盏的影子却一寸寸爬上雪坡。靠近窗棂查看剪纸，沿雪地追踪脚印，或询问守夜人，查明灯影与旧案的关系。天亮前决定将信交给谁。',
  },
  {
    id: 'life-1', kind: 'life', theme: 'modern', minutes: 20,
    title: '海风面包房', hook: '第一天营业，有人想买一块会下雨的面包。',
    lore: '你们接手了码头边的一家小面包房。第一天有六份面团、两罐果酱和一台只能烤两盘的旧烤箱。第一位客人拿着画了乌云的纸条来找“会下雨的面包”。一起商量菜单、分工和定价，打烊后留一份晚餐，算算第一天赚了多少。',
  },
  {
    id: 'life-2', kind: 'life', theme: 'fantasy', minutes: 25,
    title: '云上搬家日', hook: '新家飘在云端，行李还在地上。',
    lore: '你们搬到一座随风漂流的小岛。搬家气球一天只能送三箱东西上来，地面还剩厨房、寝具、书、花园、工具五箱。今天要过好第一夜，明早还答应请隔壁的风车师傅来吃早餐。用带上来的东西布置小屋，试着向邻居借用缺的物件。',
  },
  {
    id: 'life-3', kind: 'life', theme: 'modern', minutes: 15,
    title: '周日交换清单', hook: '把半天交给彼此安排，只能花五十块。',
    lore: '周日午后，你们约好交换愿望清单，凑出五十元共用预算，带彼此完成一件平时总舍不得做的小事。街角有二手书市、旧照相馆和水果摊。开场先问玩家想把什么写进清单，等玩家回答再出发。日落时带一件小纪念品回家。',
  },
  {
    id: 'murder-1', kind: 'murder', theme: 'modern', minutes: 35,
    title: '谢幕前五分钟', hook: '灯一灭，拍卖会上的真迹变成了赝品。',
    lore: '慈善晚会借用老剧院举办拍卖。谢幕前五分钟，灯光熄灭了十二秒，台上的真迹被人换走。所有在场者都能接近舞台。道具间的借用单、后台通话录音和油彩未干的签名各藏着一段证词。赶在落槌前还原调包经过，找回真迹。',
  },
  {
    id: 'murder-2', kind: 'murder', theme: 'fantasy', minutes: 40,
    title: '雪夜无声宴', hook: '没人离开餐桌，城主却失去了声音。',
    lore: '雪封古堡，城主正要宣布继承人，却在举杯后突然失声。席间有人偷偷换了能封存声音的水晶杯。长桌上的座次牌、侍者用过的托盘和被调慢的钟都值得查验。午夜前找出换杯人、手法与动机，决定是否播放杯中留存的那句话。',
  },
  {
    id: 'murder-3', kind: 'murder', theme: 'modern', minutes: 35,
    title: '毕业照空了一格', hook: '十年后拆开时间胶囊，唯独少了一封信。',
    lore: '毕业十周年，大家一起打开曾经埋下的铁盒。少了一封关乎奖学金归属的信，毕业照上有个人也被剪了下来。铁盒封条、操场夜间来访记录和旧底片能相互印证。所有人都与那一届毕业生有关，查清谁取走了信、为什么以及信的去向。',
  },
  {
    id: 'infinite-1', kind: 'infinite', theme: 'horror', minutes: 35,
    title: '欢迎入住星期八', hook: '每退一次房，走廊就会多一天。',
    lore: '你们在没有窗户的旅馆里醒来，枕边有一张写着“星期八”的房卡。第一关前台只给昨天的客人办理退房。失物单写着“寻物，星期一”，背面印有洗衣房和天台两枚红章。穿过这三处找回被偷走的星期一。每关都能留下通往下一关的物件。',
  },
  {
    id: 'infinite-2', kind: 'infinite', theme: 'cyber', minutes: 30,
    title: '地铁没有终点', hook: '下错一站，下一班车就会少一节。',
    lore: '无人驾驶的末班地铁反复驶过回声站、倒影站和终点站。回声站每句广播都会重复三次，只有一个字不同。口袋里的旧车票背面印着一张反写的线路图。下错一站就会少一节车厢。小队要在最后一节消失前带着所有人离开。',
  },
  {
    id: 'infinite-3', kind: 'infinite', theme: 'fantasy', minutes: 25,
    title: '借来的魔法门', hook: '一把会发芽的钥匙，三扇正在搬家的门。',
    lore: '魔法图书馆把小队借进了三本童话。第一本的扉页上写着“请在沙漠里种出一把钥匙”，页角画了一条游向云层的鱼。接下来还有海底卷和天空卷。每扇门都要交出一样东西才肯打开，试着带着大家的宝贝一起回家。',
  },
  {
    id: 'party-1', kind: 'party', theme: 'modern', minutes: 10,
    title: '谁是冒牌店长', hook: '一本正经推销一件根本不存在的商品。',
    lore: '今晚轮流当店长。三轮商品依次是会害羞的雨伞、装得下周末的口袋、替人赖床的闹钟。每轮大家各用一句话推销，再接受一位客人的刁钻追问。最能自圆其说的人得一枚贴纸。平局就让客人把两件一起打包。',
  },
  {
    id: 'party-2', kind: 'party', theme: 'modern', minutes: 10,
    title: '禁止说喜欢', hook: '夸夸接力，越想认真越容易犯规。',
    lore: '抽一张题卡，用一句话把对方夸笑。三轮题目是“今天的穿搭”“最奇怪的小习惯”“如果对方是一道菜”。每轮禁用一个词，依次为“喜欢”“可爱”“好”。说出口的人给全桌起一个新外号，守住规则的人拿一颗星。',
  },
  {
    id: 'party-3', kind: 'party', theme: 'modern', minutes: 10,
    title: '冰箱剩菜大赛', hook: '如果西瓜、吐司和酸奶必须同框……',
    lore: '睡衣派对上只剩西瓜、吐司和酸奶。第一轮每个人给这三样东西起一道高级菜名，第二轮即兴拍一句广告，第三轮现场回应食客最离谱的差评。每轮选一句最想贴上冰箱的台词，作者得一票。最后把获奖台词拼成一张菜单。',
  },
];

type Teammate = { id: string; name: string };

export function partySizeError(kind: PlayKind, count: number): string {
  if (kind === 'romance' && count !== 1) return '双人恋爱需要你和一位队友';
  if (count < PLAY_KINDS[kind].min) {
    return kind === 'murder' ? '多人剧本杀至少要邀请两位队友' : '请先邀请一位队友';
  }
  return '';
}

// 每轮只携带当前玩法的规则，不附带剧本库。局内进度写进可见叙事，方便前情提要接续。
export function buildPlayRules(kind: PlayKind, players: Teammate[], userName: string): string {
  switch (kind) {
    case 'romance':
      return `双人恋爱。围绕${userName}和${players[0]?.name || '队友'}的关系写三个场景，试探、一起做决定、回看最初的小事。用动作和话外音表现心动，给靠近、打趣、留白的选择。尊重已有关系，不替玩家答应或告白，不强加争抢和战斗。`;
    case 'mystery':
      return '悬疑推理。固定一条能解释全部物证的真相，逐步给出至少三条可交叉验证的线索。每轮让玩家选搜查、询问或验证猜想。失败也给线索但有代价。队友可提出不同假说，等玩家作出推断再复盘，逐一解释矛盾。';
    case 'life':
      return '生活模拟。早中晚分段经营或分工，每次行动都要在时间、用料或开销上有取舍。使用已有物品与金币记录收获，开场交代家底，此后只报变化。队友主动做自己擅长的事。睡前小结今天的成果，留一件明天想做的小事。保持日常，不引入战斗。';
    case 'murder':
      return '多人剧本杀。轮流陈述、分头搜证、交叉质询、指认投票、复盘。每人只知道自己的秘密和现场可见信息。让口供有可查的漏洞，至少两条独立证据锁定责任人。等玩家明确指认再投票和揭晓，说明各人的隐情与证据链。';
    case 'infinite':
      return '无限流。依次开放三关，每关先给出关名、可观察的规则和通关目标。允许试探与绕路，违反已提示的规则才付出对应代价。过关交代代价和收获，将物品、体力与前关经验带入下一关。只展示当前关的线索，末关结算。';
    case 'party':
      return '欢乐派对。三轮即兴小游戏。开场讲清规则并出第一题，留给玩家作答。每次玩家答完，队友分别接梗，再按本局规则公布本轮得分、累计比分并出下一题。三轮后颁发趣味奖，不加赛。让选项也能直接作答，保持短句，轻松无战斗。';
  }
}

/** 只在剧本杀开局抽签一次，结果仅供主持人使用，续玩和重推须读取原分配。 */
export function makeSecretPlan(kind: PlayKind, players: Teammate[], userName: string): string {
  if (kind !== 'murder' || partySizeError(kind, players.length)) return '';

  const roles = [
    '动手者。你亲手制造了核心事件，想用一段真话掩护关键时刻的去向。',
    '目击者。你在禁入处看见了一个关键动作，要先洗清自己擅闯的嫌疑。',
    '知情者。你早收过一封警告，想保住写信人的名誉。',
    '受益人。你会从事件中获益，想证明自己从未动手。',
    '保管人。你曾把重要物品借出去，想在失职曝光前将它取回。',
  ];
  const extra = ['一段被改过的口供', '一处时间差', '一件无主的物证'];
  const draw = players.map((_, index) =>
    roles[index] ?? `调查员${index - roles.length + 1}。你私下发现了${extra[index % extra.length]}，要找另一个人独立验证后才能公开。`,
  );
  for (let i = draw.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [draw[i], draw[j]] = [draw[j], draw[i]];
  }
  const cards = players.map((p, i) => [p.id, p.name, draw[i]]);
  return [
    '主持人密封底稿。按剧本为每人安排合理的公开身份，动手者唯一且不可变。根据下列分工确定动机、手法、时间线。每人只读自己的牌。投票结束前不得在旁白、选项或内心描写中泄露暗牌和答案。',
    `开场只向玩家${JSON.stringify(userName)}展示自己的身份提示：受邀记录人。你有权向每人追问一次不在场证明，任务是带着证据主持指认。`,
    `队友暗牌（编号、姓名、秘密与目标，仅主持人可见）${JSON.stringify(cards)}`,
  ].join('\n');
}
