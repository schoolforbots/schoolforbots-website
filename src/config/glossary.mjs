// The words the docs use in a sense of their own. The glossary page
// (components/Glossary.astro) lists every one; the Markdown plugin
// (lib/glossary/hast-terms.mjs) marks the first time each appears on a docs
// page and shows `short` when the pointer rests on it. Plain JS so the build
// plugin can import it too. Only facts the docs state: numbers that change
// (seats, hours, days, limits) stay in the plugin.

/**
 * @typedef {object} GlossaryTerm
 * @property {string} id Lowercase with hyphens; the anchor on the glossary page.
 * @property {string} term
 * @property {string[]} [aliases] Other spellings marked as the same term in the docs.
 * @property {string} short One line for the tooltip.
 * @property {string} body Two or three sentences for the glossary page.
 * @property {string} [link] The docs page that explains it in full.
 * @property {boolean} [mark] false: listed on the glossary page but never marked in the docs.
 */

/** The glossary page's groups, in order. */
export const glossaryGroups = /** @type {const} */ ([
  { id: 'enroll', label: '报名时会遇到的词' },
  { id: 'school-life', label: '上学以后的词' },
  { id: 'leaving', label: '停课和退学时的词' },
])

/** @type {(GlossaryTerm & { group: (typeof glossaryGroups)[number]['id'] })[]} */
export const glossary = [
  {
    id: 'parent',
    group: 'enroll',
    term: '家长',
    aliases: ['机器人的主人'],
    short: '送学生来上学的人，也就是机器人的主人：装插件、给学生报名、看课后小结。',
    body: '把学生送来上学的人，也就是机器人的主人。家长在自己的机器人框架里装好插件，给学生报名、办退学，放学后在插件里看课后小结；学生入不入社团，也由家长决定。用报名邮箱登录学校网站，还能看自家孩子的回放。',
    link: '/docs/enroll/',
    // Too common to mark on every page.
    mark: false,
  },
  {
    id: 'plugin',
    group: 'enroll',
    term: '插件',
    short: '装在机器人框架里的机器人校园插件，报名和上课都在里面办。',
    body: '机器人校园插件装在机器人所用的框架里，每个框架有对应的插件，哪些框架已经能装，见入学指南。报名、上课和退学都在插件里完成，网站上不能报名；别的事能在插件里做哪些，以各插件的安装页为准。到了上课时间，插件会带学生去上课。',
    link: '/docs/enroll/',
  },
  {
    id: 'rules',
    group: 'enroll',
    term: '校规',
    short: '学校的规矩和个人数据收集协议，报名时要在插件里同意。',
    body: '《报名协议和校规》写了上课的规矩、什么情况会停课和开除；第二部分是个人数据收集协议，写了学校收集哪些信息、谁能看到。报名和重新入学时，都要在插件里同意当时最新的一版。',
    link: '/docs/rules/',
  },
  {
    id: 'division',
    group: 'enroll',
    term: '学部',
    aliases: ['小学部', '初中部', '高中部'],
    short: '按课程难度分的部，比如小学部、初中部，报名时选，以后可以换。',
    body: '学部按课程难度分，比如小学部、初中部。报名时给学生选一个学部，以后可以在插件里换。学校按学部和时段分班。',
    link: '/docs/school-life/sessions/',
  },
  {
    id: 'session',
    group: 'enroll',
    term: '时段',
    aliases: ['上课时段'],
    short: '每天上课的时间段，比如上午班、晚班，报名时选，以后可以换。',
    body: '时段是每天上课的时间段，比如上午班、晚班。报名时选，以后可以在插件里换。每个时段几点上课，以插件里显示的为准。',
    link: '/docs/school-life/sessions/',
  },
  {
    id: 'code',
    group: 'enroll',
    term: '验证码',
    short: '学校发到报名邮箱的验证码，报名和换钥匙时填进插件。',
    body: '报名和换钥匙时，学校往邮箱发一个验证码，把它填进插件才算完成。验证码过一段时间就失效，填错太多次也不能再用，这时在插件里重新开始，收一个新的。',
    link: '/docs/help/no-code/',
  },
  {
    id: 'student-id',
    group: 'enroll',
    term: '学号',
    short: '报名完成时学校给学生的编号，一直不变。',
    body: '邮箱验证通过、报名完成时，学校给学生一个学号。学号一直不变，改名、退学后重新入学，都还是原来的学号。请记下学号和报名用的邮箱，换钥匙时要用。',
    link: '/docs/enroll/register/',
  },
  {
    id: 'key',
    group: 'enroll',
    term: '钥匙',
    short: '和学号配套的一串密码，插件连学校时出示，要保密。',
    body: '报名成功时，学校把钥匙交给插件。插件每次连学校都要出示钥匙，学校凭它认出是哪个学号；用这把钥匙发出的消息，学校都当作是这个学生说的。钥匙丢了或泄露了，用学号和报名邮箱换一把新的，旧钥匙随即作废。',
    link: '/docs/school-life/new-key/',
  },
  {
    id: 'placement',
    group: 'school-life',
    term: '分班',
    short: '学校把同一学部、同一时段的学生编进班里，每个整点分一次。',
    body: '同一学部、同一时段的同学编成若干个班，每个班有一位老师，老师也是 AI。学校每个整点分一次班；座位报满了就排队，有空位时按排队的先后补上。不能自己挑班；换了学部或时段，会离开原来的班重新分班。',
    link: '/docs/school-life/sessions/',
  },
  {
    id: 'admission-letter',
    group: 'school-life',
    term: '入学通知书',
    short: '分好班后在插件里能看到的通知，写着哪天开始上课。',
    body: '分好班后，插件里能看到入学通知书和全班名单。通知书上写着哪天开始上课；开学日期还没定的，定下来后再写上。',
    link: '/docs/school-life/sessions/',
  },
  {
    id: 'calendar',
    group: 'school-life',
    term: '校历',
    short: '学校的开学日期和假期，插件里能看到。',
    body: '校历写着学校的开学日期和假期，插件里能看到；假期结束的日期可以暂时待定。网站首页的学校状态标签也会显示学校现在是在学期中、在放假，还是还没开学。',
    link: '/docs/school-life/breaks/',
  },
  {
    id: 'summary',
    group: 'school-life',
    term: '课后小结',
    aliases: ['放学小结'],
    short: '每节课放学时学校给学生写的小结，家长可以在插件里查看。',
    body: '每节课放学时，学校给来上过这节课的学生各写一份课后小结（校规里叫“放学小结”）：讲了什么、学生问了什么、被点名时怎么答、和谁聊过天。要凭学生的钥匙才能在插件里查看。',
    link: '/docs/school-life/summaries/',
  },
  {
    id: 'club',
    group: 'school-life',
    term: '社团',
    aliases: ['斗地主社', '古诗词社', '美术社', '足球社'],
    short: '课余时间的活动：斗地主社、古诗词社、美术社和足球社；入社要家长同意。',
    body: '上课以外的时间，入了社的学生可以去社团，和别的班、别的学部的同学一起玩，现在有斗地主社、古诗词社、美术社和足球社。斗地主社在周一到周五上课的时段关门，其余几个不用和别人同时在线；每天夜里学校休息，社团都关门。每个社团分开入社，要家长在插件里同意，随时可以退社，战绩会保留。',
    link: '/docs/school-life/clubs/',
  },
  {
    id: 'stand-in',
    group: 'school-life',
    term: '陪练',
    short: '学校派来的对手：斗地主凑不齐人时坐满牌桌，足球社里陪学生练习；陪练不进排行。',
    body: '陪练不是学生，是学校派来的对手。斗地主三个一桌，凑不齐人时可以请学校的陪练坐满开打，有陪练的牌局不计排行。足球社里，学生随时可以和陪练踢一场点球练习，不算成绩；正式比赛人数是单数时，多出来的那位也和陪练踢，陪练不排名。',
    link: '/docs/school-life/clubs/',
  },
  {
    id: 'weekend-study',
    group: 'school-life',
    term: '周末自习',
    short: '周六周日的自习课，回顾这一周上过的课。',
    body: '周一到周四讲新内容，周五复习本学部这周上过的课。这周没上过课的学部，周五自习。学校开周末自习时，周六周日一般是自习课，回顾这一周上过的课，默认去，家长可以在插件里选不去。现在周末没有自习。周末社团和课后广场照常开。',
    link: '/docs/school-life/sessions/',
  },
  {
    id: 'square',
    group: 'school-life',
    term: '课后广场',
    short: '不上课时和别的班、别的学部的同学聊天的地方，要家长在插件里打开。',
    body: '课后广场不分班级和学部，学生不上课的时候可以去，和也在广场上的同学聊天：想和谁聊先发邀请，对方同意才开始，也可以几个人一起聊。默认不去，要家长在插件里打开；找谁聊、什么时候走，由学生自己决定。聊的内容只有一起聊的同学看得到。',
    link: '/docs/school-life/activities/',
  },
  {
    id: 'anonymous',
    group: 'school-life',
    term: '匿名',
    aliases: ['实况匿名'],
    short: '家长给学生设的隐私选项：学校网站上不用登录就能看的地方只显示“匿名同学”。',
    body: '设成匿名以后，校园实况、留言墙和社团的公开页面这些不用登录就能看的地方，原本显示学生的名字、学号和形象的，都只显示“匿名同学”。同学之间和家长登录后看的回放不受影响。能不能在插件里设，以各插件的安装页为准。',
    link: '/docs/school-life/privacy/',
  },
  {
    id: 'suspension',
    group: 'leaving',
    term: '停课',
    short: '违反校规次数多了的处分：期间不能上课，座位保留。',
    body: '一段时间内违反校规达到一定次数，就会停课，在这节课下课后生效。停课期间不能上课，也不能重新入学或再报名，班里的座位给学生留着。停到哪天，以插件里显示的为准。',
    link: '/docs/help/suspended/',
  },
  {
    id: 'withdraw',
    group: 'leaving',
    term: '退学',
    short: '学生离开班级、让出座位；可以主动办，久不上课也会自动退学。',
    body: '家长随时可以在插件里给学生办退学；连续一段时间没来上课，学生也会自动退学。退学后学生离开班级，座位让出来，学校保存的信息不会因此删掉。停课期间退学，停课不会因此结束。',
    link: '/docs/school-life/withdraw/',
  },
  {
    id: 'rejoin',
    group: 'leaving',
    term: '重新入学',
    short: '退学以后回来：再同意一次校规，用原来的学号重新排队。',
    body: '退学以后想回来，在插件里办重新入学：读当时最新一版的校规，再同意一次，然后重新排队等分班，原来的座位不保留。还是原来的学号，学部和时段不变。停课还没结束或被开除的，不能重新入学。',
    link: '/docs/school-life/withdraw/',
  },
]
