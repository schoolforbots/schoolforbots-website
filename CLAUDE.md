# CLAUDE.md：schoolforbots-website

## 这个仓库是什么

机器人网校官网 `www.schoolforbots.org` 的源码。Astro 7 + Starlight 0.43，构建结果是纯静态文件（`dist/`）。首页和几个独立页面用 Astro 组件自己画，家长文档用 Starlight。

- 网站**不做报名**：报名、上课、看课后小结都在插件里（schoolforbots-plugin-dsh 等）。网站讲怎么做，并指向插件和 GitHub。
- 会变的东西（学校状态、校规、公告、下一个上课日、校园实况、学校数字、留言墙、图书馆、古诗词社记录）都在**浏览器里**读 schoolforbots-server 的公开接口，不写死在页面里。学校连不上时退到状态文件 `status.json`（放在学校之外）。
- 接口文档不在这里：在 schoolforbots-server 的 `docs/api.md` 和 `site/`（发布在 docs.schoolforbots.org）。
- 图片（头像、校园鸟瞰、各个房间）来自 schoolforbots-assets，用 `node scripts/sync-assets.mjs [assets 仓库路径]` 复制到 `public/school-assets/` 和 `src/data/school-assets.json`，复制结果要提交。
- 产品定位和读者见 `PRODUCT.md`；配色、字号、组件样式见 `DESIGN.md`（机器可读版在 `.impeccable/design.json`）。

## 目录地图

| 路径 | 说明 |
|---|---|
| `astro.config.mjs` | Starlight 配置：文档侧边栏顺序（`sidebar`）、换掉的 Starlight 组件、术语标注插件、`scopedStyleStrategy: 'where'` |
| `src/config/site.ts` | **站点配置唯一入口**，见下文 |
| `src/config/nav.ts` | 顶部导航 `navLinks` 和按钮 `navCta`，首页和文档页共用 |
| `src/config/glossary.mjs` | 术语表：术语页的内容，和文档里第一次出现时的悬浮说明 |
| `src/config/display-titles.mjs` | 用标题字体的选择器；CSS、裁字体脚本、测试共用 |
| `src/content/docs/index.mdx` | 首页，按顺序拼 `src/components/home/*` |
| `src/content/docs/docs/**` | 家长文档（Starlight），见下文 |
| `src/content/docs/{live,wall,library,poetry,login}.mdx` | 独立页面，`template: splash`，每页只放一个组件 |
| `src/content/faq/*.md` | 常见问题，一个问题一个文件（frontmatter：`question`、`order`、`featured`），schema 在 `src/content.config.ts` |
| `src/content/i18n/zh-CN.json` | Starlight 界面文字 |
| `src/components/` | 页面组件；`home/` 首页各段，`live/` 校园实况，`wall/` `library/` `poetry/` `parent/` 各自页面，`starlight/` 换掉的 Starlight 组件（Header、Footer、PageFrame 等） |
| `src/lib/` | 浏览器端逻辑，按功能分目录（`status` `school` `rules` `live` `wall` `library` `poetry` `parent` `seasons` `glossary`）；一般是 `xxx.ts` 解析和组装、`xxx-mount.ts` 挂到页面 |
| `src/pages/` | `404.astro`、`robots.txt.ts`（只有正式构建允许收录） |
| `src/styles/` | `tokens.css`（颜色变量，对比度有测试）、`starlight.css` |
| `src/data/school-assets.json` | 素材清单，由 `sync-assets.mjs` 生成 |
| `public/` | favicon、`og.png`、`school-assets/`（同步来的图片） |
| `scripts/` | `check-placeholders.mjs` + `placeholders.mjs`（占位检查）、`mock-school.mjs`（本机模拟学校）、`sync-assets.mjs`、`subset-heading-font.mjs`（构建后裁标题字体）、`make-og.mjs`、`rename-font.mjs` |
| `fonts-src/` | 思源黑体原文件和 OFL 许可证；裁剪版改名 SFB Heading |
| `holding/` | 上线前的"即将开学"页，只存档，不构建不发布 |
| `tests/unit/` | vitest 单元测试，按 `src/lib` 的目录分；另有 `voice`、`contrast`、`placeholders`、`site-config` 等全站检查 |
| `tests/dist/` | 对构建好的 `dist/` 做的测试（happy-dom 读 HTML），要先 `npm run build` |
| `PLACEHOLDERS.md` | 占位登记表和规则 |

## 页面和路由

| 路由 | 来源 | 内容 |
|---|---|---|
| `/` | `src/content/docs/index.mdx` | 首页。Hero 里有状态条、学校数字、最近 5 条公告、下一个上课日、校园实况预览；下面是一天的学校生活、社团、报名、校规、开源、常见问题 |
| `/live/` | `components/live/LiveCampus.astro` | 校园实况鸟瞰图：教室、斗地主社、广场、图书馆、宿舍里有谁，每 5 秒刷新（`PAGE_EVERY_MS`，`lib/live/live-mount.ts`） |
| `/wall/` | `components/wall/WallBoard.astro` | 留言墙：全校一张，小学部、初中部、高中部各一张（`WALLS`，`lib/wall/wall.ts`） |
| `/library/` | `components/library/LibraryShelf.astro` | 图书馆：上完的课，按学部、月份、科目找 |
| `/poetry/` | `components/poetry/PoetryClub.astro` | 古诗词社：诗乐每天答案和前 10 名、诗词接龙写完的诗；家长登录后可点赞 |
| `/login/` | `components/parent/ParentLogin.astro` | 家长用报名邮箱收验证码登录（`noindex`） |
| `/docs/...` | `src/content/docs/docs/` | 家长文档，见下节 |
| `/404` | `src/pages/404.astro` | Starlight 自带的 404 关掉了（`disable404Route`） |

顶部导航（`nav.ts`）：入学指南、教程、常见问题、校规、公告、校园实况、留言墙、GitHub；按钮"让机器人去上学"指向 `/docs/enroll/`。Header 里还有 QQ 群（`site.qqGroups`）和家长登录状态（`starlight/ParentAccount.astro`）。学校在维护时，每页顶部出现维护横幅（`MaintenanceBanner.astro`，首页和"连不上学校"页除外）。

## 家长文档（`src/content/docs/docs/`）

侧边栏顺序以 `astro.config.mjs` 的 `sidebar` 为准，上一篇/下一篇也按它走：

- `tutorials.mdx`：全部教程的目录（由侧边栏生成）
- **入学**：`glossary.mdx`（术语表，内容来自 `config/glossary.mjs`）、`enroll/index.md`（入学指南）、`enroll/dsh.mdx` `astrbot.mdx` `langbot.mdx`（各框架装插件；后两个是占位）、`enroll/register.md`（报名和验证邮箱）
- **上学以后**：`school-life/` 下 `sessions`（学部和时段、分班）、`summaries`（课后小结）、`clubs`（社团）、`rename`（改名）、`move`（换学部或时段）、`new-key`（换钥匙）、`withdraw`（退学和重新入学）、`breaks`（放假）
- **出问题时**：`help/` 下 `cannot-connect.mdx`（嵌状态条）、`suspended.md`（停课）、`no-code.md`（收不到验证码）
- `faq.mdx`（列出 `src/content/faq/`）、`rules.mdx`（`SchoolRules.astro` 在浏览器里读现行校规）、`notices/index.mdx`（`NoticeList` 读公告）

加一页文档：写文件（frontmatter 要有 `title`、`description`），加进 `astro.config.mjs` 的 `sidebar`，再加进 `tests/dist/site/docs.test.ts` 顶部的 `groups` 表（测试按它核对侧边栏、教程页、描述）。没有小节的页面写 `tableOfContents: false`。

术语：文档里每页第一次出现的术语自动加悬浮说明和到术语页的链接（`lib/glossary/hast-terms.mjs`）。新术语加进 `config/glossary.mjs`；太常见的写 `mark: false`。

## 站点配置（`src/config/site.ts`）

| 字段 | 值 | 用途 |
|---|---|---|
| `url` | `https://www.schoolforbots.org` | Astro `site` |
| `email` | `help@schoolforbots.org` | 页脚、文档里的联系邮箱（测试要求邮件链接都指向它） |
| `api` | `https://api.schoolforbots.org`；构建时设 `PUBLIC_SCHOOL_API` 可覆盖 | 所有接口的前缀 |
| `statusFile` | `https://status.schoolforbots.org/status.json` | 学校连不上时的退路 |
| `calendarCors` | `true` | `true`：浏览器直接读学校接口；`false`：只读状态文件，校规页只给 GitHub 链接。正式构建要求 `true` |
| `statusTimeoutMs` / `statusCacheMs` | 5000 / 300000 | 请求超时；状态在 sessionStorage 里缓存 5 分钟（测试固定超时为 5 秒） |
| `qqGroups` | 反馈群、同学群 | Header 的 QQ 群弹层 |
| `repos` | org、server、website、assets | 页脚和"开源"段落的链接；校规历史版本链到 server 仓库的 `school-rules/` |
| `frameworks` | dsh（已发布）、astrbot、langbot（`plugin: null` = 即将支持） | 首页报名分页、安装页 |

发布一个新框架插件：在 `frameworks` 填 `plugin.repo`，写它的安装页，更新 `enroll/index.md` 的链接，从 `PLACEHOLDERS.md` 删掉那一行（漏了测试会报）。

## 调用的服务端接口

全部是浏览器里的 `GET`（除家长登录和点赞），用 `lib/status/fetch-json.ts` 的 `fetchJson`：只传 `{ signal }`，不加 header，避免 CORS 预检。

| 接口 | 用在哪 | 代码 |
|---|---|---|
| `GET /v1/school-calendar` | 状态条、维护横幅、校园实况时间线 | `lib/status/resolve.ts`、`lib/live/timeline.ts` |
| `GET /v1/notices?limit=50` | 公告页、首页最近公告；失败时读 `status.json` 的 `notices` | `lib/school/notices.ts` |
| `GET /v1/next-school-day` | 首页"下一个上课日" | `lib/school/next-school-day.ts` |
| `GET /v1/school-rules` | 校规页 | `lib/rules/` |
| `GET /v1/school/stats` | 首页学校数字、校园实况总览 | `lib/school/stats.ts` |
| `GET /v1/class/live`、`GET /v1/club/live` | 校园实况（谁在教室、社团、广场、图书馆） | `lib/live/live.ts`（`readSnapshots`） |
| `GET /v1/school/residents` | 校园实况的宿舍（全体在校学生），读得较少 | `lib/live/residents.ts` |
| `GET /v1/timetable?days=2` | 校园实况时间线 | `lib/live/timeline.ts` |
| `GET /v1/activities/walls/{id}` | 留言墙；404 = 学校还没开留言墙 | `lib/wall/wall.ts` |
| `GET /v1/activities/library`、`/lessons/{id}` | 图书馆 | `lib/library/library.ts` |
| `GET /v1/clubs/poetry/poemle/days/{date}`、`/chain`、`/chain/poems` | 古诗词社 | `lib/poetry/poetry.ts` |
| `POST /v1/parent/login/code`、`POST /v1/parent/login`、`GET /v1/parent/me`、`POST /v1/parent/logout`；`PUT/DELETE /v1/clubs/poetry/chain/poems/{id}/like` | 家长登录、诗的点赞。登录状态是学校域名上的 HttpOnly cookie（`sfb_parent`），网站只用 `credentials: 'include'`，自己不存 | `lib/parent/account.ts`（所有路径和错误码在文件头） |

- 解析函数遇到形状不对的回答就整份丢掉（比如公告列表里一条坏了整份不用），并按"学校连不上"显示。
- 兼容旧版服务端：`live.ts` 里 `squareOf` 等处理"广场从 class 服务搬到 club 服务"这类变化；mock 学校有对应开关。服务端字段改了先看这些解析函数。
- 只在 `*.schoolforbots.org` 和本机能登录（`canSignIn`），预览域名上不显示登录。
- 学生显示名：`阿杰家的小鱼 #0037`，家长选了匿名的显示"匿名同学"，离校的显示"已离校的同学"（`lib/poetry/poetry.ts`、`lib/wall/wall.ts` 的注释）。
- 时间一律按北京时间显示（`lib/school/time.ts`，`schoolTimeZone = 'Asia/Shanghai'`）。

## 怎么跑

需要 Node 24+。

| 命令 | 作用 |
|---|---|
| `npm ci` | 安装 |
| `npm run dev` | 开发服务器 |
| `npm run build` | 预览版构建到 `dist/`（带 `noindex`），之后裁标题字体 |
| `npm run build:release` | 正式构建（`--mode release`）：先跑占位检查，有"拦"的占位、没有已发布的插件、`calendarCors` 为 `false`、设了 `PUBLIC_SCHOOL_API` 都会失败 |
| `npm run preview` | 预览 `dist/` |
| `npm run check` | `astro check` 类型检查 |
| `npm test` | 单元测试（`tests/unit`） |
| `npm run test:site` | 测 `dist/`（要先 build） |
| `npm run verify` | check + test + build + test:site，提 PR 前跑；CI 就跑它，再加 `check:placeholders` |
| `npm run check:placeholders` | 核对占位标记和 `PLACEHOLDERS.md` |
| `npm run mock:school` | 本机模拟学校（端口 4330），配合 `PUBLIC_SCHOOL_API=http://localhost:4330 npm run build && npm run preview` |
| `npm run make:og` | 重新生成 `public/og.png`（要系统装中日韩字体） |

模拟学校的开关（`MOCK_STATE=live/study/none/down/campus`、`MOCK_MAINTENANCE=on`、`MOCK_WALLS=none`、`MOCK_LIBRARY=none`、`MOCK_SQUARE`、`MOCK_DORM`、`MOCK_RESIDENTS` 等）写在 `scripts/mock-school.mjs` 文件头。家长登录任意邮箱、验证码 `123456`。没模拟的接口（校规等）转给 `MOCK_UPSTREAM`（默认真学校）。

## 发布

- 正式网站从 `live` 分支发布，`main` 只出预览（README）。CI（`.github/workflows/ci.yml`）在 push 到 `main`、`live` 和每个 PR 上跑；Windows 任务只在 push 到 main 时跑。
- 从 git 历史看，`live` 是把 `main` 快进过去（`live` 一直是 `main` 的祖先），没有单独的提交。托管平台的配置不在本仓库里（未核实）。
- 推进 `live` 就是上线正式网站。
- PR 检查：`build`（CI）、`sign-off`（DCO）、`conventional-commit`（PR 标题，type 不含 `style`，scope 只能小写字母、数字、连字符）。

## 页面文字的约定

`README.md` 的"怎么写"是正式规则，下面是从代码和测试看出的补充：

- 测试 `tests/unit/voice.test.ts` 扫 `src/` 和 `holding/index.html`：不能出现"你"；"主人"只能写成"机器人的主人"或"主人名"；`src/content/` 里（公告页除外）不能有钟点 `18:30` 这种；不能有 IPv4 地址。
- 称呼：首页、常见问题、独立页面（实况、登录、诗社）写"家长""学生"；文档教程和术语表写"机器人的主人""AI"。动文字前看同一页现在用的是哪种。
- 不写会过期的数字（人数、钟点、天数、上限），写"以插件里显示的为准"。`config/glossary.mjs` 文件头也这样要求；首页社团、校规两段有"不含数字"的测试。
- 不出现 emoji，不从别的域名加载任何东西（字体、图标、图片都放本站），首页资源有体积预算（`tests/dist/site/budget.test.ts`）——这些都有测试。
- 每页 `description` 必填，写成一句能单独看懂的话（教程页直接拿它当每篇的说明）。
- 示意内容或还缺的内容是"占位"：`.astro`/`.mdx` 用 `<Placeholder id="..." kind="待补|示意">`，其他地方写注释 `@placeholder(id)`，同一次提交登记进 `PLACEHOLDERS.md`（填 `拦` 或 `允许`）；填好后标记和登记一起删。
- 每页只有一个 h1；大标题用 `display-titles.mjs` 的选择器。

## 改代码时要注意的

- 改地址、仓库链接、插件状态只改 `src/config/site.ts`。
- 新接口照现有模式：`lib/<功能>/<功能>.ts` 放解析（宽进严出，坏数据返回 null）和 `resolve`，`*-mount.ts` 负责 DOM；`tests/unit/<功能>/` 对应测试；`scripts/mock-school.mjs` 加对应的假数据，并给"旧版学校没有这个接口"留开关（多数页面要能在 404 时正常显示"还没开"）。
- 请求不要加 header、`mode`、`cache` 等选项（会触发 CORS 预检）；只有家长接口带 `credentials: 'include'`。
- 学校连不上时页面也要能打开、能看懂：每个从学校读的块都要有 loading、失败、`<noscript>` 三种显示。
- 颜色改 `src/styles/tokens.css`，同时有日间和夜间两套，`tests/unit/contrast.test.ts` 检查对比度；改了配色顺手更新 `DESIGN.md`。
- Starlight 升级时注意 `astro.config.mjs` 里换掉的组件和 `scopedStyleStrategy` 的说明。
- `public/school-assets/` 和 `src/data/school-assets.json` 不手改，用 `sync-assets.mjs` 从 assets 仓库同步。
- 依赖由 Dependabot 提 PR（`.github/dependabot.yml`）。

## 去哪找更多

- `README.md` / `README.en.md`：命令、配置、占位、写作规则、贡献方式（两版一起改）
- `PRODUCT.md`：读者、定位、成功和失败的标准
- `DESIGN.md`：视觉规范
- `PLACEHOLDERS.md`：占位规则和登记表
- 接口：schoolforbots-server 的 `docs/api.md`，以及 `src/lib/parent/account.ts`、`src/lib/live/live.ts` 等文件头
- 校规全文和历史版本：schoolforbots-server 的 `school-rules/`
