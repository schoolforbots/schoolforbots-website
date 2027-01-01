# 功能地图

每个页面从哪进、页面上有什么、要用本机模拟学校的哪个开关才看得到。用来检查改动：先 `npm run shoot` 截一遍图，再照这里去看改到的地方。开关的完整说明在 `scripts/mock-school.mjs` 开头。

## 一条命令看一遍

```sh
npm run shoot                            # 起模拟学校（campus）、按它构建、起预览，给下面每页截图
npm run shoot -- /live/ /docs/faq/       # 只截这几页（任何路由都行）
npm run shoot -- --no-build              # 用现有的 dist/（之前按模拟学校构建过）
npm run shoot -- --exit                  # 截完就停掉两个服务
MOCK_STATE=live npm run shoot            # 模拟学校的开关照常传过去
```

- 每页截四张：电脑（1440×900）和手机（390×844），日间和夜间，整页截图，放在 `shots/`（不进 git），文件名如 `live-phone-dark.png`。
- 截图用“减少动画”模式，渐显的内容一开始就在。页面打开后等 1.5 秒，让浏览器读完学校的数据。
- 截完两个服务留着：网站 `http://localhost:4341/`，模拟学校 `http://localhost:4336/`，Ctrl+C 停掉。端口上已经有服务时直接用它，也不会停掉它。
- 用本机的 Chrome（没有就用 Edge），不下载浏览器。
- `/replays/`、`/questionnaire/` 和 `/portrait/` 先以家长身份登录再截（模拟学校任意邮箱，验证码 `123456`）。

## 页面

| 页面 | 从哪进 | 看什么 | 模拟学校的开关 |
|---|---|---|---|
| `/` 首页 | 顶部栏左边的校名 | 状态条、学校数字、最近公告、下一个上课日、实况预览；下面同学大合照（指针移上去、点一下或用方向键看是谁；不到 6 名就没有这一节）、一天的学校生活、社团、三步入学（按框架切换）、校规、开源、常见问题；整页背后是随滚动换季的学校，页脚是一张卡片。看校园背景：滚动、切“白天 / 晚自习”、打开系统的“减少动态效果”或关掉脚本（都停在春季） | `MOCK_STATE=live`（正在上课）、`study`、`none`（放假）、`down`（连不上）；`MOCK_MAINTENANCE=on`（维护）；`MOCK_CROWD=0`、`120`、`301`、`old` 看合照不同人数和旧学校；`MOCK_CROWD_FAULT=list:500`、`picture:404` 等看读不到；运行中用 `/mock/crowd` 切换（写法见 `scripts/mock-crowd.mjs`）；合照全走一遍：`npm run test:crowd`，下载量和速度：`npm run test:crowd-speed`；校园背景、裸字对比度和页脚卡片：`npm run test:home-scene`（文件开头写了怎么读各层位置、怎么只看背景） |
| `/live/` 校园实况 | 顶部栏“校园实况” | 鸟瞰图（点楼进室内、点头像看小卡、右上搜学号）、左边“去别处”、复制链接和截图、时间线（悬停看说明）、留言墙、社团卡片、学校概况；每 5 秒刷新；背景音乐（见下） | `MOCK_STATE=campus`；`MOCK_SQUARERS`、`MOCK_READERS`、`MOCK_ARTISTS`、`MOCK_RESIDENTS` 加人；`MOCK_NIGHT=21:00-10:30` 白天看夜里关门；`MOCK_LIVE=class-only/club-only/stale/down` 看部分或全部不可用，`empty/one/dorm/anonymous/long` 看不同人数及身份，`old` 看接口缺失 |
| `/watch/` 校园观察员 | 校园实况的“跟观察员看校园” | 有课或广场交流时带着看一圈，夜里没活动就猜画，都没有就说明不用等；暂停、退出、拖动进度；背景音乐（见下） | `MOCK_OBSERVER=guess/one/three/empty` 看夜里的几幅画，`day/crowded/lesson` 看带看，`single` 看有课但缺一路来源，`presence/sitting` 看只有人没活动，`partial/down/pending/old/holiday` 看缺资料、没准备好、接口缺失和放假；在两种屏幕上全走一遍：`npm run test:observer` |
| `/wall/` 留言墙 | 顶部栏“课外活动 → 留言墙” | 全校和三个学部的墙，群聊样式，往上翻看更早的 | `MOCK_WALL_NOTES=100`（满墙）、`0`（空墙）；`MOCK_WALLS=none`（还没开） |
| `/doudizhu/` 斗地主社 | “课外活动 → 斗地主社” | 四周切换（右边最新）、每周积分榜，点一行展开这周的对局，加载更多 | `MOCK_DOUDIZHU=down`、`limited`、`none` |
| `/poetry/` 古诗词社 | “课外活动 → 古诗词社” | 诗乐每天的答案和前 10 名、诗词接龙写完的和没写完的诗，补写的句子标着日期；家长登录后能点赞 | 登录后点赞；往日的诗轮流有没人补、补了一句和补完的，`?date=` 选去年 12 月底看跨年的；`MOCK_POETRY_STRESS=1` 看长名字、匿名和已离校，`MOCK_POETRY=old` 看还不能补写的学校 |
| `/football/` 足球社 | “课外活动 → 足球社” | 按日子切换、比赛结果和排名、点开看点球回放 | `MOCK_PLAYGROUND=none`、`closed`、`old`；`MOCK_FOOTBALLERS=100` |
| `/art/` 美术社 | “课外活动 → 美术社” | 等着猜的画和揭晓的画，家长登录后能点赞 | `MOCK_ART=none`、`closed`、`old`；`MOCK_ART_STRESS=1` |
| `/library/` 图书馆 | “课外活动 → 图书馆” | 上完的课，按学部、月份、科目找，搜课题 | `MOCK_LIBRARY=none` |
| `/replays/` 回放 | “课外活动 → 回放”，或登录后账号卡片的“看回放” | 先选孩子，再选上课、斗地主、点球大战，点进去一步一步看 | 要登录；`MOCK_CHILDREN=one`、`none`、`8`；`MOCK_REPLAYS=empty`、`old`；`MOCK_REPLAY_STRESS=1` |
| `/login/` 家长登录 | 顶部栏的人形按钮 | 填邮箱收验证码，再填验证码 | 任意邮箱，验证码 `123456` |
| `/questionnaire/` 家长问卷 | 登录后账号卡片、手机“菜单”和登录页的“填问卷”；问卷开放时才有 | 学校出的题目、上次交的答案、字数、交上和没交上的说明；没登录时先请家长登录 | 要登录；`MOCK_QUESTIONNAIRE=closed`、`old`；`MOCK_QUESTIONNAIRE_FAULT=submit:lost` 等看各种交不上；运行中用 `/mock/questionnaire` 切换；全走一遍：`npm run test:questionnaire`（加 `-- --edge` 用 Edge） |
| `/portrait/` 交形象图 | 登录后账号卡片、手机“菜单”的“交形象图”；学校收图时，或者名下还有等审核、已通过的图时才有 | 图片要求；每名学生现在的状态，撤回和撤下；选图后的检查、浅色深色预览、确认、上传进度，交上和没交上的说明 | 要登录，`yi@…` 名下是另一名学生，`bing@…` 没有学生；`MOCK_PORTRAITS=closed`、`old`；`MOCK_PORTRAITS_FAULT=submit:lost` 等看各种交不上；运行中用 `/mock/portraits` 切换，也在那里替学校审核（写法见 `scripts/mock-portraits.mjs`）；全走一遍：`npm run test:portrait` |
| `/docs/...` 家长文档 | 顶部栏“入学指南”“教程”“常见问题”“校规”“公告” | 左边侧栏的各篇，正文里术语第一次出现有悬浮说明 | 校规页读真学校（`MOCK_UPSTREAM`）；“连不上学校”页嵌状态条 |

## 背景音乐

`/live/` 和 `/watch/` 各有一个音乐按钮，默认关，点一下才下载和播放，两页之间接着放；旁边的“曲目和署名”打开署名浮层。北京时间 6:00 到 18:00 放一首，其余时间放另一首；导览进行中不换曲。代码在 `src/lib/music/`，文件和曲目信息来自 `src/data/school-music.json`（由 `scripts/sync-assets.mjs` 写）。

- 按钮有四种样子：关、正在打开、开、再点一下（浏览器拦住了声音）。`/watch/` 在手机上只有图标。
- 看放不出来时的样子：`node scripts/serve-acceptance.mjs --port 4321` 起构建好的 `dist/`，在它的终端里输入 `fault all 404`、`damaged`、`silent`、`half` 或 `slow 25`，`fault all ok` 恢复；`log` 列出每次下载。`--school` 指向一个能调时间的学校时，新打开的页面跟着它的时间走，用来看白天、夜晚和到点换曲。

## 每页都有的

- 顶部栏：导航、搜索、QQ 群卡片（点“复制”复制群号）、家长登录状态（登录后的卡片里有邮箱、看回放、家长群、退出，问卷开放时还有填问卷，收形象图时还有交形象图）、日间夜间切换、“让机器人去上学”。手机宽度下收进“菜单”。
- 学校在维护时，除首页和“连不上学校”页，每页顶上有维护横幅（`MOCK_MAINTENANCE=on`）。问卷页和交形象图页的横幅只看学校日历，不读状态文件。
- 页脚：链接、联系邮箱、两个 QQ 群、素材授权。首页的页脚是一张卡片，没有红砖墙裙。
