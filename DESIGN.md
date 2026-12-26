---
name: 机器人校园 School for Bots
description: 一所给聊天机器人上课的网上学校的门面：红砖校舍里贴出来的开学通知。
colors:
  bg: "#FFFDF9"
  bg-night: "#0E1412"
  bg-soft: "#FBF7F1"
  bg-soft-night: "#141C19"
  surface: "#FFFFFF"
  surface-night: "#121A17"
  hero-top: "#FDF4E3"
  hero-top-night: "#141D19"
  line: "#EFE5DA"
  line-night: "#26302B"
  ink: "#1F1410"
  ink-night: "#F3EFE6"
  mute: "#5E4D43"
  mute-night: "#A9B2AC"
  link: "#813405"
  link-night: "#F8DDA4"
  mark: "#F8DDA4"
  mark-night: "#3D3220"
  btn: "#813405"
  btn-night: "#F9A03F"
  btn-ink: "#FFFFFF"
  btn-ink-night: "#21140A"
  btn-hover: "#6A2A03"
  btn-hover-night: "#FBB565"
  nav-btn: "#1F1410"
  nav-btn-night: "#F3EFE6"
  nav-btn-ink: "#FFFFFF"
  nav-btn-ink-night: "#0E1412"
  focus: "#D45113"
  focus-night: "#F9A03F"
  highlight: "#D45113"
  highlight-night: "#F9A03F"
  live-bg: "#DDF9C1"
  live-bg-night: "#2C362B"
  live-ink: "#2C5A1D"
  live-ink-night: "#DDF9C1"
  num-bg: "#F8DDA4"
  num-bg-night: "#342E1E"
  num-ink: "#813405"
  num-ink-night: "#F9A03F"
  ok: "#3F8A2C"
  ok-night: "#DDF9C1"
  danger: "#B4232F"
  danger-night: "#FF8A8F"
  brick: "#813405"
  brick-night: "#5A2410"
  mortar: "#BC8E6E"
  mortar-night: "#211812"
  ledge: "#5F2603"
  ledge-night: "#2A1406"
typography:
  display:
    fontFamily: "SFB Heading, PingFang SC, Microsoft YaHei, Source Han Sans SC, Noto Sans CJK SC, sans-serif"
    fontSize: "clamp(2.25rem, 1.25rem + 4vw, 4rem)"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "0.02em"
  headline:
    fontFamily: "SFB Heading, PingFang SC, Microsoft YaHei, Source Han Sans SC, Noto Sans CJK SC, sans-serif"
    fontSize: "clamp(1.625rem, 1.3rem + 1.3vw, 2.25rem)"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "0.02em"
  page-title:
    fontFamily: "SFB Heading, PingFang SC, Microsoft YaHei, Source Han Sans SC, Noto Sans CJK SC, sans-serif"
    fontSize: "2.625rem"
    fontWeight: 600
    lineHeight: 1.2
  title:
    fontFamily: "PingFang SC, Microsoft YaHei, Source Han Sans SC, Noto Sans CJK SC, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.4
  body:
    fontFamily: "PingFang SC, Microsoft YaHei, Source Han Sans SC, Noto Sans CJK SC, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.75
  body-small:
    fontFamily: "PingFang SC, Microsoft YaHei, Source Han Sans SC, Noto Sans CJK SC, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.75
  button:
    fontFamily: "PingFang SC, Microsoft YaHei, Source Han Sans SC, Noto Sans CJK SC, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
  label:
    fontFamily: "PingFang SC, Microsoft YaHei, Source Han Sans SC, Noto Sans CJK SC, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
  tag:
    fontFamily: "PingFang SC, Microsoft YaHei, Source Han Sans SC, Noto Sans CJK SC, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  inline-link: "2px"
  link: "0.25rem"
  bar-link: "0.375rem"
  control: "0.5rem"
  container: "0.875rem"
  pill: "999px"
  circle: "50%"
spacing:
  gutter: "1.5rem"
  hero-top: "clamp(3rem, 1.5rem + 6vw, 6.5rem)"
  section-top: "clamp(4rem, 2.5rem + 5vw, 7rem)"
  title-gap: "clamp(2.25rem, 1.75rem + 2vw, 3.5rem)"
  footer-top: "4rem"
components:
  button-primary:
    backgroundColor: "{colors.btn}"
    textColor: "{colors.btn-ink}"
    typography: "{typography.button}"
    rounded: "{rounded.control}"
    padding: "0 1.5rem"
    height: "3rem"
  button-primary-hover:
    backgroundColor: "{colors.btn-hover}"
    textColor: "{colors.btn-ink}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    rounded: "{rounded.control}"
    padding: "0 1.5rem"
    height: "3rem"
  button-nav:
    backgroundColor: "{colors.nav-btn}"
    textColor: "{colors.nav-btn-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "0 1rem"
    height: "2.5rem"
  theme-switch:
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "0 0.8rem"
    height: "2.5rem"
  theme-switch-track:
    backgroundColor: "{colors.line}"
    rounded: "{rounded.pill}"
    width: "30px"
    height: "18px"
  theme-switch-track-on:
    backgroundColor: "{colors.btn}"
  tab:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.mute}"
    typography: "{typography.body-small}"
    rounded: "{rounded.pill}"
    padding: "0 1.125rem"
    height: "2.75rem"
  tab-selected:
    backgroundColor: "{colors.num-bg}"
    textColor: "{colors.num-ink}"
  step-number:
    backgroundColor: "{colors.num-bg}"
    textColor: "{colors.num-ink}"
    rounded: "{rounded.circle}"
    size: "2rem"
  icon-mark:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.highlight}"
    rounded: "{rounded.circle}"
    size: "2.75rem"
  tag-soon:
    backgroundColor: "{colors.bg-soft}"
    textColor: "{colors.mute}"
    typography: "{typography.tag}"
    rounded: "{rounded.pill}"
    padding: "0.0625rem 0.5rem"
  tag-live:
    backgroundColor: "{colors.live-bg}"
    textColor: "{colors.live-ink}"
    rounded: "{rounded.pill}"
    padding: "0.125rem 0.625rem"
  tag-placeholder:
    textColor: "{colors.mute}"
    typography: "{typography.tag}"
    padding: "0.05em 0.5em"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.container}"
    padding: "1.5rem"
  status-strip:
    backgroundColor: "{colors.bg-soft}"
    textColor: "{colors.ink}"
    padding: "0.5rem 1rem"
    height: "3rem"
  next-school-day:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.container}"
    width: "60rem"
  brick-dado:
    backgroundColor: "{colors.brick}"
    height: "clamp(40px, 9vh, 76px)"
---

# Design System: 机器人校园 School for Bots

## Overview

**Creative North Star: "红砖校舍"**

网站是一所学校的门面，不是又一个 AI 产品的落地页。它看起来像红砖校舍门口贴出来的开学通知：暖白的纸面，暖褐近黑的字，红砖棕的按钮和链接，柿子橙只点在标题里的一个词、图标和标志上。除首页外，每一页的最底下都有一道红砖墙裙，和"即将开学"页（`holding/index.html`）是同一块砖；首页背后从上到下是同一所建在丘陵上的像素画学校。

版面偏松，读起来像通知，不像控制台。首页每一节是一个居中的大标题，下面是这一节自己的排法：同学大合照、时间线、社团卡片、页签、校规单、仓库卡片、问答、列表。首页从首屏的公告和"下一个上课日"卡片往下，每一块都用同一个栏宽，左右边线对齐。文档页用 Starlight 的框架，换成学校的颜色和字：左边是文档目录，正文在右边的区域里居中，标题、导语、标签词和列表符号各有颜色，读起来分得出层次。动效克制而处处都有：首屏大标题每隔几秒换一句，首页背后的学校随滚动远近错开、换季，首页各节滚到眼前时浮现，可点的卡片悬停时微微浮起，页签的底块滑到选中项（见 Motion）。除了首页背后的学校和同学大合照（家长交来的形象图），没有照片和插画；社团卡片上的三张牌用页面本身的元素画出来。首屏不放编出来的示意内容：公告和下一个上课日都是从学校读来的真东西。

深色版叫"晚自习"，是同一所学校的晚上：底色换成近黑墨绿，字换成暖白，按钮和强调换成银杏黄，链接换成麦秆色，墙裙暗下来，只作装饰。默认跟着系统，顶栏上的开关可以手动切换。

**Key Characteristics:**
- 两套主题共用一组语义色名（`--sfb-*`），组件里只写变量，不写颜色值。
- 大标题用裁剪过的思源黑体 Heavy，只用在页面标题和首页各节标题上；其余文字用系统自带的中文黑体。
- 图标只用 Lucide 的线条图标，构建时内联成 SVG；框架的 logo 除外。
- 一套克制的动效、一种焦点环、一套圆角、一种 1px 分隔线。
- 示意的内容带"示意"小标签，缺的内容带"待补"小标签。
- 字体、图标、图片都放在网站自己这里，不从别的网站加载。

## Colors

暖色的纸和砖：一组暖褐色的中性色，加上红砖棕和柿子橙两种暖色；到了晚上，底色换成墨绿，暖色换成银杏黄和麦秆色。下面每个颜色都对应 `src/styles/tokens.css` 里的一个 `--sfb-*` 变量，前面的 frontmatter 是它们的值，`-night` 是"晚自习"里的值。

### Primary
- **红砖棕 Brick Brown**（`btn`、`link`、`num-ink`，#813405）：白天的主按钮、链接、正文里的强调、文档的小节标题和列表里的标签词、步骤编号的字、选中页签的环。主按钮悬停时加深为 `btn-hover`（#6A2A03）。"晚自习"里不用。
- **银杏黄 Ginkgo Yellow**（`btn-night`、`highlight-night`、`focus-night`，#F9A03F）："晚自习"的主按钮（上面放深色字 `btn-ink-night`）、强调词、图标、焦点环、步骤编号的字。白天不用在浅底的文字上。

### Secondary
- **柿子橙 Persimmon**（`highlight`、`focus`，#D45113）：白天标题里的强调词（首屏的"上课"）、图标、焦点环、标志的底色、占位标签的虚线框。它在白底上的对比度是 4.21，只够大字和图形，所以不用于正文大小的字。

### Tertiary
- **麦秆色 Straw**（`num-bg`，#F8DDA4）：白天只做小块底色，比如步骤编号的圆和选中的框架页签。"晚自习"里它是链接和同学名字的颜色（`link-night`、`classmate-night`）。
- **嫩芽绿 Sprout Green**（`live-bg`，#DDF9C1）："上课中"小标签的底，上面放深绿字 `live-ink`（#2C5A1D）。"晚自习"里反过来，它是"上课中"的字和"一切正常"的颜色（`live-ink-night`、`ok-night`）。
- **状态色**：`ok`（#3F8A2C）表示一切正常；`danger`（#B4232F，晚上 #FF8A8F）表示连不上和停课。`danger` 是偏紫的红，色相和柿子橙至少差 20 度（有测试），不会和强调色混。

### Neutral
- **纸白**（`bg`，#FFFDF9；晚上 #0E1412 近黑墨绿）：页面底色，也是顶栏的底色。
- **旧纸**（`bg-soft`，#FBF7F1）：文档里的状态条、图标圆、"即将支持"小标签、展开的菜单按钮。
- **白板**（`surface`，#FFFFFF）：卡片、问答、公告、"下一个上课日"卡片、框架页签。
- **晨光**（`hero-top`，#FDF4E3）：浏览器地址栏的颜色。首屏原来那层很淡的渐变也用它，现在由校园背景代替。
- **墙线**（`line`，#EFE5DA）：所有分隔线和卡片边框。
- **墨褐**（`ink`，#1F1410；晚上 #F3EFE6 暖白）：正文和标题。顶栏的主按钮（`nav-btn`）也用它做底，上面放白字。
- **灰褐**（`mute`，#5E4D43）：次要文字、说明、未选中的页签、折叠箭头、页脚文字。
- **砖、灰缝、窗台**（`brick` #813405、`mortar` #BC8E6E、`ledge` #5F2603）：只给红砖墙裙用。晚上换成更暗的 `brick-night`、`mortar-night`、`ledge-night`。

Starlight 的颜色在 `src/styles/starlight.css` 里映射到这组变量：`--sl-color-white` 和 `gray-1` 是 `ink`，`gray-2` 是 `ink` 和 `mute` 六四混合，`gray-3` 是 `mute`，`gray-5` 是 `line`，`gray-6`、`gray-7` 是 `bg-soft`，`black` 是 `bg`，强调色是 `btn`。提示框里，"注意"是中性色，"提示"是绿色，"警告"是柿子橙，"危险"是红色；标记成功的小徽章也是绿色。

### Named Rules
**The Variables-Only Rule.** 组件里只写 `var(--sfb-*)`，或者 `starlight.css` 里已经映射过的 `--sl-color-*`，不写颜色值。改颜色时在 `tokens.css` 里两套一起改；跟随系统的那一块必须和 `[data-theme='dark']` 那一块一模一样（有测试）。例外有四处：阴影的颜色直接写（白天是暖褐 `rgb(90 40 8 / α)`，晚上是黑色）；浏览器地址栏的颜色（#FDF4E3 和 #141D19）在 `starlight/Head.astro` 和 `starlight/ThemeSelect.astro` 里各写一次，改的时候两处一起改；首页背后的颜色画在画布上，读不到 CSS 变量：飘落物的写在 `src/lib/seasons/palette.ts`，校园的天空、夜间换色和整体调淡写在素材清单 `src/data/home-scene.json`，改颜色只换清单；盖在校园上的季节淡底色写在 `src/lib/home-scene/wash.ts`；首页裸字底色（白天 `rgb(255 253 242)`，晚上 `rgb(14 20 18)`）写在 `src/lib/home-scene/ground.ts`，因为底色是一小段 SVG，读不到 CSS 变量。

**The Straw Wash Rule.** 麦秆色只做很淡的一层或者小块底色。整页的"米色底加赤陶色"不是这所学校的样子。

**The Both-Themes Contrast Rule.** 正文对比度 4.5 以上，大字和图形 3 以上，浅色和"晚自习"都要过。新的颜色组合要加进 `tests/unit/contrast.test.ts`。白天的砖墙裙按图形算，要过 3；晚上的砖墙裙是故意调暗的装饰，不参加对比度检查。首页没有卡片的字压在校园背景上，下面垫裸字底色，不透明度至少 90%：按底色盖住纯黑和纯白以后剩下的颜色算，正文仍要过 4.5，大字和图形过 3（`tests/unit/seasons.test.ts`）；实际画面隐去文字，按每行四周加 1px 取最差的像素（`tests/browser/home-scene.mjs`）。

## Typography

**Display Font:** 思源黑体 Heavy（Source Han Sans CN Heavy，在样式里叫 `SFB Heading`），放在网站自己这里，构建时裁剪；退回正文字体
**Body Font:** 系统自带的中文黑体：PingFang SC、Microsoft YaHei、Source Han Sans SC、Noto Sans CJK SC，最后是 sans-serif

**Character:** 很重的黑体做大标题，像校门口的标语和通知的抬头；正文用读者设备上自带的黑体，清楚，也不用下载字体文件。

### Hierarchy
- **Display**（700，`clamp(2.25rem, 1.25rem + 4vw, 4rem)`，行高 1.2，字距 0.02em）：首屏的 h1，首页上只有这一个。强调词只换颜色（白天柿子橙，晚上银杏黄），不换字重。它是一句会换的话（见 Motion）：几句叠在同一格里，标题的高度按最高的一句算，换句时下面不动；每句只在写好的断行点（`<wbr>`）和标点、空格处断行，`word-break: keep-all`。
- **Headline**（700，`clamp(1.625rem, 1.3rem + 1.3vw, 2.25rem)`，行高 1.3，字距 0.02em，居中）：首页各节的标题，带 `data-display-title` 属性。
- **Page title**（Starlight 的 h1：手机上 2.1875rem，50em 以上 2.625rem，行高 1.2）：文档页的标题，用标题字。
- **Section title**（600，Starlight 的 h2、h3 大小，正文字体）：文档正文里的小节标题，不用标题字。
- **Title**（600，1.125rem，行高 1.4）：卡片、步骤、校规单里的 h3。
- **Body**（400，1rem，行高 1.75）：文档正文，正文栏最宽 48rem。首页的说明文字是 0.9375rem、行高 1.75、`mute` 色；首屏导语是 `clamp(1rem, 0.925rem + 0.35vw, 1.1875rem)`、行高 1.8、最宽 30em；问答的答案行高 1.8、最宽 40em。
- **Label**（0.875rem）：顶栏的按钮和开关；顶栏的链接是 0.9375rem，紧凑的顶栏里缩到 0.875rem（见 Layout）。顶栏主按钮的字是 600。
- **Tag**（0.75rem，行高 1.5）："即将支持"、"示意"、"待补"这些小标签。日期和步骤编号用 `tabular-nums`。

### Named Rules
**The Cut-Font Rule.** 标题字只给 `h1, h2[data-display-title]`。这个选择器写在 `src/config/display-titles.mjs`，样式、裁字脚本和测试都读它。`scripts/subset-heading-font.mjs` 在构建以后把字体裁到这些标题实际用到的字（再加上基本拉丁字符），所以别的文字用它会缺字。新的大标题只要匹配这个选择器，下次构建就会带上它的字；裁好的字体有 150 KB 的上限（有测试）。裁好的字体改名叫 `SFB Heading`，因为 SIL OFL 把 "Source" 这个名字留给没有改动过的原版。`npm run dev` 里没有裁好的字体，标题退回正文字体。

**The One-Weight Rule.** 标题字只有 Heavy 一个字重，`font-weight` 改不了它的粗细。要分层次就改字号，不要指望字重。

**The Whole-Phrase Rule.** 短的中文行用 `word-break: keep-all` 加 `overflow-wrap: anywhere`，只在标点和空格处断行；"AI" 和前后的字之间用不断行空格，不让 "AI" 单独掉到下一行。

## Layout

页面框架是 Starlight。顶栏高 4rem，两边留 1.5rem。文档页左边是文档目录，宽 18.75rem（50rem 以上才在左边，跟正文并排成两栏，滚动时停在顶栏下面，到页脚前结束）；正文栏最宽 48rem，50rem 以上在目录右边的区域里居中。文档页没有右栏：有几节的页面在所有宽度下都把"本页内容"放在顶栏下面的一条横条里，点开是这一页的目录，平时显示读到了哪一节（覆盖了 Starlight 的 TwoColumnContent 和 PageSidebar）。只有一节的页面（常见问题、校规、公告、收不到验证码、404）不放这一条。

首页用 Starlight 的一栏布局，栏宽 67.5rem。整页背后是校园背景（见"首页四季"），首屏不再有自己的淡渐变；学校状态是首屏描述下面的一个小标签；最新公告在首屏按钮下面、"下一个上课日"卡片上面，回来的读者先看到消息。首屏以下的每一节都用 `src/components/home/HomeSection.astro`：上面留 `section-top`，居中的大标题，可选的一行导语，隔开 `title-gap` 以后是这一节自己的内容，最后可选一个带箭头的链接。各节靠自己的排法区分，不靠换底色。**The One-Width Rule.** 首屏的公告、"下一个上课日"卡片和每一节的内容都用同一个宽度 `--sfb-home-width`（60rem，48rem 以下是 30rem，写在 `starlight.css`），居中，所以每一块的左右边线都对齐；不给某一块另定宽度，也不让哪一块横跨整个窗口。时间线这种一行几格的排法，每一格里的内容居中，整行才对得上居中的标题。

校园实况和课外活动的各页（留言墙、古诗词社、足球社、美术社、图书馆、回放）都套在同一个外壳里（`src/components/ui/ActivityPage.astro`，由覆盖的 TwoColumnContent 套上）：标题和内容同宽，宽度只有两档，都是变量：`--sfb-activity-width`（60rem）和要更多地方的页面用的 `--sfb-activity-width-wide`（72rem，校园实况和回放，在页面 frontmatter 里写 `activityWidth: wide`）；各页不再自己定宽度。72rem 以上，左边一栏 `--sfb-activity-nav-width`（10rem）是快速导航，滚动时停在顶栏下面；外壳在每一页都一样宽（导航栏加宽档），导航在每页的同一个位置，内容在它右边的区域里居中。72rem 以下导航变成页面最上面一行可以横向滚动的链接，当前页的链接一开始就滚到看得见的地方。导航的链接和顶栏"课外活动"菜单是同一份数据（`src/config/nav.ts` 的 `activityPages`：校园实况，然后是 `activities` 的各组），图标也是顶栏的；加一个社团只改 `nav.ts`。当前页是文档目录那样的淡底、`link` 色 600（`aria-current="page"`），回放前面隔一条线。换页时导航不动（和顶栏、文档目录一样不参加页面的淡入）。

页脚在每一页的最下面，短页面也贴在窗口底部。页脚上面的分隔线和下面的墙裙横跨 `main`，在文档页是文档目录右边的区域。首页不同：页脚是一张卡片，没有分隔线和墙裙，左右和下面露出校园背景（见 Navigation 的"页脚"）。

断点：
- **23rem 以下**：最窄的手机，顶栏收紧间距、"菜单"按钮和名字，让名字、搜索、菜单和文档目录按钮放得下。
- **30rem 以下**：框架页签平分每一行，公告的日期放到标题上面，文档里的状态条靠左，插件卡片的小标签换到名字下面。
- **40rem 以下**："下一个上课日"卡片去掉左边的图标圆，内边距变小。页脚用容器查询，宽于 40rem 时分成左右两栏。
- **48rem 以下**：首页的网格都变成一栏：一天的四步竖着排，三步入学竖着排，开源卡片一张一行。
- **50rem**：Starlight 的分界。以上有左侧文档目录，以下文档页顶栏右端有 Starlight 的文档目录按钮。
- **67rem**：顶栏的分界。以下顶栏只留名字、搜索和"菜单"，导航链接、"晚自习"开关和主按钮都在"菜单"里。
- **67rem 到 70rem**：没有脚本时，顶栏放得下开关但放不下它的字，所以开关只显示滑轨；字只是看不见，读屏软件照样读出来。有脚本时开关保留字，放不下的链接收进"更多"。
- **67rem 以上的顶栏有宽、紧凑两种样子**：宽的显示英文名 School for Bots、带"搜索"二字和快捷键的搜索框、"QQ 群"和"家长登录"的字，链接字大一些；紧凑的去掉英文名，搜索、QQ 群和家长登录只剩方形图标按钮，链接和按钮之间收紧。有脚本时由量出来的宽度决定（`src/lib/nav-fold.ts`）：90rem 以上、而且宽的样子放得下全部链接时才用宽的，否则用紧凑的；紧凑的还放不下，才把链接从右往左收进"更多"。所以窗口越宽，收起的链接只会越少。没有脚本时按窗口宽度：90rem 以上宽的，以下紧凑的。

间距：首屏顶上留 `hero-top`，每节顶上留 `section-top`，标题和内容之间留 `title-gap`，页脚上面留 `footer-top`。卡片内边距 1.25rem 到 1.75rem，列表每行上下 1rem 到 1.375rem，并排的控件之间 0.5rem 到 0.75rem。

可点的目标：顶栏的控件 2.5rem 高；框架页签和节末的链接 2.75rem；问答的每一行至少 3.5rem；菜单面板里的链接 3rem；页脚链接 2rem，在触屏上是 2.75rem。

## Elevation & Depth

以平为主，靠 1px 墙线和底色分层：卡片是白板加一圈墙线，底下只垫一层很浅的阴影，让它从纸面上微微托起。更深的阴影只给浮在页面上面的东西，而且都有向下的偏移和柔和的模糊。

### Shadow Vocabulary
- **首屏卡片**（`box-shadow: 0 0.75rem 2.5rem -0.75rem rgb(90 40 8 / 0.2)`，晚上 `rgb(0 0 0 / 0.7)`）：首屏的"下一个上课日"卡片。
- **卡片**（`--sfb-card-shadow`：`0 0.125rem 0.375rem -0.25rem rgb(90 40 8 / 0.12)`，晚上 `rgb(0 0 0 / 0.5)`）：共享卡片（`ui-card`）平时都有；卡片里的卡片和标了 `flat` 的没有。
- **悬停浮起**（`--sfb-card-shadow-hover`：`0 0.625rem 1.5rem -0.625rem rgb(90 40 8 / 0.32)`，晚上 `rgb(0 0 0 / 0.85)`）：卡片在指针下面时换成它。
- **悬停说明**（`--sfb-tooltip-shadow`：`0 6px 16px -6px rgb(90 40 8 / 0.25)`，晚上 `rgb(0 0 0 / 0.6)`）：术语解释和校园实况时间轴上的小卡片。
- **弹出层**（`--sl-shadow-lg`：`0 22px 44px -30px rgb(90 40 8 / 0.45)`，晚上 `rgb(0 0 0 / 0.8)`）：打开的"菜单"面板、搜索对话框、顶栏里打开的小面板（家长账号、QQ 群）。

### Named Rules
**The Light-Card Rule.** 卡片、问答、公告、校规单、步骤面板都用共享卡片，平时只有"卡片"那一层浅阴影。指针移上去时阴影换成"悬停浮起"、边框暖一点；整张是链接的卡片再上浮 2px（`--sfb-card-lift`）。卡片里的卡片不加阴影，悬停也不变。读者设了"减少动态效果"时只换阴影和边框，不移动。

## Shapes

圆角只有几档，按东西的种类选：
- **控件**（0.5rem）：按钮、搜索按钮、"晚自习"开关、"菜单"按钮、文档目录按钮、翻页链接、提示框。
- **容器**（0.875rem）：卡片、问答、公告、步骤面板、校规单，以及"下一个上课日"卡片；40rem 以下卡片的圆角是 0.75rem。
- **胶囊**（999px）：框架页签、"即将支持"、"上课中"。
- **圆**：图标圆（2.75rem，插件卡片里 2.25rem）、步骤编号（2rem）、"上课中"前面的小圆点、开关的滑块。开关的滑轨两头是半圆（9px，滑轨高的一半）。
- **标志**：一个圆角方块，柿子橙底上一个披着红砖棕兜帽、头顶扣着一本打开的书的小机器人，脸是麦秆色。白天和"晚自习"用同一张。文件是 `public/favicon.svg`，顶栏和页脚里画成 1.5rem 见方的 `<img>`（`alt` 为空，名字就写在旁边），同时也是网站图标；iOS 存到主屏的图标 `apple-touch-icon.png` 和分享图 `og.png` 由 `scripts/make-og.mjs` 从它画出来。
- **顶栏的文字链接**（0.375rem）：名字和导航链接，焦点环跟着这个圆角。
- **侧栏链接**（0.25rem）、**占位标签**（0.25em），以及状态条里链接的焦点环（2px）。悬停说明的小卡片用控件圆角（0.5rem）。

线：分隔线和边框都是 1px 的 `line`。选中的框架页签是一圈 2px 的 `num-ink`（1px 边框加 1px 内阴影）。占位标签是 1px 的柿子橙虚线框。墙裙顶上是 4px 的窗台。

### Named Rules
**The Hairline Rule.** 分隔和边框都是 1px 墙线。不加粗的彩色侧条；提示框也只是一圈淡框加一层很淡的底色。

## Components

### Buttons
全站只有一种按钮（`ui-button`，见"共享组件"），按用途选六种样子之一：
- **Shape:** 控件圆角（0.5rem）；`pill` 两头是半圆，只有图标时是正圆。
- **大小:** sm 2rem、md 2.5rem、lg 3rem 高。
- **Primary:** 一处地方唯一的主要动作，比如首屏的"报名入学"。`btn` 底、`btn-ink` 字，600。悬停时换成 `btn-hover`。
- **Strong:** 安静的地方里要显眼的动作：顶栏的"让机器人去上学"、登录、"去…看全部"。`nav-btn` 底（白天墨褐，晚上暖白）、`nav-btn-ink` 字。悬停时底色混进 16% 的页面底色。
- **Secondary:** 主按钮旁边的动作，或单独放着、用深色太吵的地方。`surface` 底、`ink` 字，边框是 `mute` 和 `line` 三七混合，悬停时边框变成 `mute`。
- **Quiet:** 工具：顶栏的"菜单"、复制、诗词社的日子、点赞。一圈墙线、普通的字，悬停时边框变成 `mute`。
- **Ghost:** 指针移上去才有底色的小图标按钮：关掉面板、清空搜索、地图缩放。
- **Text:** `link` 色的字加荧光笔底纹，没有框。只给跳到别的页面的链接用（一定带地址）：节末的"看全部 →"、"看怎么报名 →"。
- **不用 Text 的：** 从打开的东西回到列表（"回到目录"）用共享的返回按钮（`BackButton`，quiet sm 加左箭头）；页面上的操作（"重新发送"）和原地展开（"还有 N 个同类的问题"）用 quiet sm；列表下面的"再看更多"（"再看 20 条"、"更早写完的诗"）都用 secondary。
- **状态:** 悬停（只在有指针的设备上，点过以后不留着）；按下时往下移 1px；打开或按下的开关（`aria-pressed`、`aria-expanded`、打开的 `<details>`）是 `bg-soft` 底加 `mute` 边框；不能用时 45% 透明、指针是禁止符号，链接还会去掉地址、拿出 Tab 顺序；焦点环见下面的 Focus。所有状态都是一下子变过去，没有过渡动画。

### Chips
全站的小标签都是共享徽章（`ui-badge`，见"共享组件"）：胶囊，600，等宽数字；sm 0.75rem、md 0.8125rem、lg 0.875rem。
- **num:** 先读的数字或时刻，`num-bg` 底、`num-ink` 字："50 名在上课"、"现在 12:48"、"下一个上课日"。
- **live:** 正在进行的事，`live-bg` 底、`live-ink` 字，前面一个当前颜色的小圆点："上课中"、"在打第 3 局"。
- **soft（即将支持）:** 1px 墙线，`bg-soft` 底，`mute` 字，400。还没有插件的框架卡片不是链接，只带这个标签。
- **quiet:** 名字旁边的小数字或状态，很淡："等开局"、一个地方的人数。
- **outline:** 一圈有颜色的框里的标签："科学"、公告的"维护"。颜色默认是柿子橙，公告的标签按种类换颜色。
- **示意 / 待补:** `src/components/Placeholder.astro` 画的占位标签，0.75rem，`mute` 字，1px 柿子橙虚线框。每一处示意或缺的内容都带它，并登记在 `PLACEHOLDERS.md`。

### Tabs
全站在几个选项之间切换的地方（三步入学的框架，诗词社、留言墙、图书馆和校园实况里的切换）都用共享的分段切换（`ui-segmented`，见"共享组件"）：一条托盘，选中项下面垫一块滑块，换选项时滑过去。三步入学的框架切换就是它，每个选项在名字前面放这个框架的 logo（18px），放不下全名时换成短名。
- **键盘:** 选中项是唯一的 Tab 停留点；方向键移到并选中下一个，Home、End 到头尾。显示不同面板的切换读作页签（`role="tab"`），别的读作单选。
- **没有脚本时:** 三步入学不显示切换，每个框架的三步都列出来，名字写在上面。
- **步骤面板:** 切换下面是一张共享卡片，三步并排，用墙线隔开；每一步前面是一个 2rem 的 `num-bg` 圆，里面是 `num-ink` 的数字。
- **过渡:** 换框架时步骤面板用动画 `steps-in` 出来：0.6s，`cubic-bezier(0.33, 1, 0.68, 1)`，从透明并下移 0.75rem 的位置出来。读者设了"减少动态效果"时都没有。

### Cards / Containers
- **Corner Style:** 容器圆角（0.875rem）。
- **Background:** `surface`，校规单和图标圆里用 `bg-soft`。
- **Shadow Strategy:** 一层很浅的阴影，悬停时加深（见 The Light-Card Rule）。
- **Border:** 1px `line`；卡片里的多行之间也用墙线隔开。
- **Internal Padding:** 三档：sm `1rem 1.125rem`、md 1.25rem、lg `1.5rem 1.75rem`；里面一行行排到边的卡片不留（`pad="none"`）。
- **可点的卡片:** 开源仓库卡片整张都是链接，链接文字写"在 GitHub 上看代码"，不印仓库地址原文。悬停时整张浮起（见 Elevation），链接文字的荧光笔底纹涨满。
- **图标圆:** 2.75rem 的圆，1px 墙线，`surface` 或 `bg-soft` 底，里面是一个 20px 的 Lucide 图标，颜色是 `highlight`。插件卡片的图标圆里放的是框架的 logo（20px）。

### Inputs / Fields
表单只有三处：家长登录（邮箱、验证码）、家长问卷和交形象图。问卷的题目用共享的选择题和文字题（`ui-choices`、`ui-text-field`，见"共享组件"）。搜索对话框里是 Pagefind 的搜索框，沿用 Starlight 和 Pagefind 的样式，颜色来自上面的映射。它有自己的边框，所以焦点环画在边框上面（偏移 -1px）。

### Navigation
- **顶栏:** 左边是名字：标志，加上"机器人校园"（1.125rem 700，字距 0.04em）和灰褐色的 School for Bots（0.8125rem）。中间是导航链接：`mute` 色，悬停变 `ink`，同时一条 2px 的柿子橙短线从左往右滑到字下面（0.25s）；当前页是 `ink` 600，短线一直在。右边是搜索、"晚自习"开关和顶栏主按钮。首页和文档页用同一个顶栏（`src/components/starlight/Header.astro`）。
- **更多（放不下的链接）:** 名字和右边的工具之间放不下全部链接时，从右往左把放不下的收进最后一个"更多"（共享菜单，见共享组件）。按钮的样子和链接一样（`mute` 色，悬停变 `ink`，短线滑出）；当前页被收进去时，"更多"也像当前页的链接那样标出来（`ink` 600，短线一直在）。放不放得下靠量出来（`src/lib/nav-fold.ts`）：先看宽的样子放不放得下全部链接，不行就换紧凑的，紧凑的也放不下才收；宽、紧凑两种在同一帧里量完再定，不闪。顶栏、名字或工具变宽变窄时、字体加载完时重新量，不靠写死的宽度。没有脚本时链接全部留在顶栏，放不下就横向滚动。
- **菜单（67rem 以下）:** 一个 `<details>`，不用脚本也能开关。按钮有 1px 墙线和控件圆角，"菜单"二字后面是一个 chevron-down，打开时翻转，没有过渡。打开后，顶栏下面是一块整宽的面板（`bg` 底，弹出层阴影），链接每行 3rem、用墙线隔开，当前页是 `link` 色 600；面板最下面是"晚自习"开关和主按钮。它没有脚本，所以按 Esc 关不上，再点一次按钮就关上了。
- **搜索按钮:** Starlight 的搜索（Pagefind）。宽的顶栏里是一个带边框的框，里面是放大镜、"搜索"和快捷键；紧凑的顶栏和窄屏上是一个 2.5rem 的方形图标按钮。放大镜是 Lucide 的 search 图标：Starlight 自己的图标没法换，所以它在原位隐藏（`visibility: hidden`，位置还占着），同一个格子里叠一个同样大小的 Lucide 图标，带 `pointer-events: none` 和 `aria-hidden="true"`。点击穿过图标落在按钮上，按钮的名字仍然是"搜索"。
- **文档目录按钮（文档页，50rem 以下）:** 覆盖了 Starlight 的 MobileMenuToggle。关着时是 Lucide 的 list-tree，打开时是 x，和"菜单"的图标不一样；名字和 `title` 都是"文档目录"。样子和顶栏的其他按钮一样。
- **文档目录（侧栏）:** Starlight 的侧栏，分组的箭头换成 Lucide 的 chevron-right，展开时直接转过去，没有过渡。当前页是一层很淡的强调色底（`btn` 14% 混进页面底色），字是 `link` 色 600。
- **翻页链接:** 文档页底部的上一篇和下一篇，两张安静的卡片：`surface` 底、1px 墙线、容器圆角，平时没有阴影，悬停时浮起。卡片里一行 `mute` 小字（0.8125rem）"上一篇"或"下一篇"，下面是页名（1.0625rem 600，悬停变 `link` 色），旁边一个 2.25rem 的圆形箭头（`bg-soft` 底、柿子橙 Lucide 箭头），悬停时朝它指的方向挪 3px。只有下一篇时卡片在右边一栏；36rem 以下一张一行。
- **页脚:** 在页面框架里（`components/starlight/PageFrame.astro`），在文档目录和正文的下面，占满整个窗口宽；文档目录在页脚上方结束。文字和首页各块同宽（`--sfb-home-width`）居中。名字和一句话介绍，页脚导航（`ink` 色，悬停变 `link` 色并出现荧光笔底纹），写信给学校的地址（荧光笔链接），版权一行。首页的页脚内容一样，但全部放在一张卡片里：底色、边框、圆角和阴影与"常见问题"那张相同，宽度也相同；没有分隔线和墙裙，墙裙的高度留着露出景色，整个页脚和其他页一样高。样式只写在首页的内联样式里（`src/components/home/HomeScene.astro`），`SiteFooter.astro` 不分页面。

### 晚自习开关
- 2.5rem 高的按钮，1px 墙线，控件圆角。里面是一条 30×18 的滑轨（`line`）和一个 12px 的滑块（`mute`），后面是现在的主题："白天"或"晚自习"。两个词叠在同一格里，按钮按长的那个定宽，换词时不跳；换词是 0.2s 的淡入淡出。
- 晚自习时滑轨变成 `btn`，滑块变成 `btn-ink` 并右移 12px：滑块 0.28s 滑过去，到头略微回弹，滑轨颜色同时渐变。按住时滑块朝要去的方向拉长 3px。
- 换主题时整页（顶栏和文档目录一起）用 0.4s 从一个主题淡到另一个（view transition），被按的开关单独画在上面，看得见滑块在滑。不支持 view transition 的浏览器直接换色，只有滑块滑；减弱动态效果时什么都不动。
- 按钮的名字就是看得见的词，加上一句只给读屏软件的"点按换成……"（`.sr-only`），没有 `aria-label`；没显示的那个词是 `visibility: hidden`，不算进名字。`title` 是"切换白天和晚自习（深色模式）"。
- 选择存在 Starlight 自己用的位置，所以每一页在第一次绘制前就是选好的主题；没有选过就跟着系统。没有脚本时开关隐藏，页面跟着系统。

### 学校状态条
- 文档里：至少 3rem 高的一条，`bg-soft` 底，上下各一条墙线，图标和文字居中（0.9rem）。
- 首页：首屏描述下面、按钮上面的一个胶囊小标签（`pill`），`surface` 底，1px 墙线，2rem 高，0.875rem，只有字那么宽，居中。
- 四种状态都是图标加文字，不只靠颜色：正常（circle-check，`ok`）、维护或当前网络连不上（wrench，`highlight`）、学校连不上（circle-exclamation-point，`danger`）、查不到（circle-question-mark，`mute`）。
- 文字是一个会播报的区域。没有脚本时"正在查学校状态…"这行隐藏，显示一个指向状态文件的链接。

### 校规页
`src/components/SchoolRules.astro` 画的是校规页正文。
- 构建时就写进页面、一直都在的有两样：一句"报名和重新入学时，机器人的主人要同意学校的报名协议和校规"，和一个"在 GitHub 上看所有版本"的链接。
- `calendarCors` 打开时，下面多一块最宽 46rem 的区域，先是一行"正在读取校规…"，带 `role="status"`。脚本读到当前的校规后（`src/lib/rules/`），按校规自己的格式排出来：
  - 一张白板卡片写当前版本（1.125rem 600）和本次修改；修改里提到的条号链接到那一条。
  - 一块 `bg-soft` 底的目录：名词解释、每一部分和它下面的各章（一章一行，缩进在部分下面，左边一条墙线）、联系方式，都是链接。
  - 部分（`## 第一部分 用户准则`）：上面一条墙线，柿子橙小字"第一部分"，下面大字标题（1.625rem 700）。章（`### 一、总则`）：前面一个麦秆底的圆形序号。
  - 条（`第 3 条 …`）：左边一栏柿子橙的"第 3 条"（等宽数字，也是指向这一条的链接，锚点 `#article-3`），右边是条文，续行各成一段；条与条之间一条淡虚线。条文里的"（见第 22 条）"链接到那一条；从链接过来的那一条底色变成淡麦秆（0.3s）。36rem 以下条号放到条文上面。
  - 名词解释是一张白板上的两栏词条表：左边 `link` 色的词，右边解释。
  - 最后是以前的版本和原文链接。标题都用正文字体，因为裁剪过的标题字不一定有这些字。读不到时，这一行原地改成"校规暂时读不到，可以在 GitHub 上看。"，所以会被读屏软件播报。
- 没有脚本时，读取的那一行隐藏，只留上面两样。`calendarCors` 关着时，这一块不出现。

### 教程总览
`src/components/TutorialIndex.astro` 画的是"教程"页（`/docs/tutorials/`）的正文。顶栏的"教程"指向这一页，它也在文档目录的最上面。
- 列表从文档目录生成：入学、上学以后、出问题时每组一个小标题（正文字体，1.25rem 600），下面是一张容器圆角的白板，每篇一行，用墙线隔开。公告那一组不列。
- 每一行整行是链接：上面是标题（`link` 色 600，荧光笔底纹，整行悬停时涨满），下面是这一篇自己的简介（`mute`，0.9375rem）。整行悬停时底色渐变成 `bg-soft`。焦点环画在里面（-2px）。

### 下一个上课日
首屏最下面的卡片（`src/components/home/NextSchoolDay.astro`），在浏览器里读学校的 `GET /v1/next-school-day`（`src/lib/school/`）：今天最后一个时段下课以前是今天，之后是下一个上学日（周末自习也算）。不管各学部有没有学生，三个时段和三个学部都放上，让还没报名的人也看得到学校在备什么课。
- 和首页各节同宽（`--sfb-home-width`），`surface` 底，1px 墙线，容器圆角，带首屏卡片的阴影；左边一个日历图标圆。
- 顶上一行：标签（"下一个上课日"是麦秆底、`num-ink` 字；有时段正在上课时换成"正在上课"，嫩芽绿底、深绿字、前面一个圆点），"今天"或"明天"（柿子橙，只在是这两天时有），大字的日子和星期（"11月24日 周一"，1.375rem 700），周末加一句 `mute` 的"周末自习"。
- 下面一行是三个时段的时间（"上午班 10:00–10:30"），三个学部都一样，只写一次；已经下课的变成 `mute` 色、后面写"已下课"，正在上的后面写深绿的"上课中"。
- 再下面每个学部一格（`bg-soft` 底、1px 墙线、0.625rem 圆角，三格一行，窄了自动换行）：学部名，科目小标签，课题；还没审批的课写"备课中"，自习写"自习：回顾这一周的课"。
- 每个时段开门和下课的时刻自动再读一次，最后一个时段下课后就换到下一天。读到之前写"正在查下一个上课日…"；放假而开学日子没定、学校连不上，各有一句话。只放学校自己写的东西：不放学生、班级名、老师、人数和对话。

### 同学大合照
首屏下面的第一节（`src/components/home/Crowd.astro`，代码在 `src/lib/crowd/`）：形象图通过了审核的学生站在一起。人、名字、学号和图都从学校读，页面不替学生编动作和话。
- 和首页各节同宽，一张卡片（`surface` 底，四周 0.5rem）。学校的数字（`GET /v1/school/stats` 的 `crowd`）说有 6 名以上才出现，并按人数一次留好高度，名单和图来了以后下面不动。不到 6 名、学校没有这个功能、5 秒没有答复、答复不对或一张图都没来时，整节不显示，也不留空。没有脚本时同样没有。
- 滚到离它 200px 以内才读名单（`GET /v1/school/crowd`）、下载图和其余脚本。它不参加滚动浮现（`HomeSection` 的 `still`）。
- 所有人一样高，按图的宽高比排成几排，后排从左到右，再往前；后一排至少露出头顶往下 30%。人越多越小：电脑上从 260px 到 100px 上下，手机上从 170px 到 80px 上下。最多 300 名，再多时下面一行小字写"还有 N 位没有显示"。
- 指针移到谁的轮廓上，或者点一下，谁就亮：排到最前面，外面一圈 2px 的 `focus` 色，其他人盖上六成的 `surface` 变淡；身体下半截一块大号的小标签写名字和学号，不挡头，也不出卡片。认人按没有人亮时的样子，透明的地方算后面那位的。滚动时跟着换成指针下面的人；窗口换了宽度就重新排队，指针和手指点亮的先熄灭，键盘停着的照旧。没有动画。
- 键盘：整张合照是一个列表框，Tab 停一次，方向键、Home、End 换人，Esc 取消；按着 Alt、Ctrl 或 Meta 时留给浏览器。读屏软件听到的就是名字和学号。
- 坏了的那张图直接拿掉，它的位置空着，别人不动。

### 首页四季
首页背后有两样东西，都只在首页：一所建在丘陵上的学校，和它前面飘落的花瓣、叶子、雪。

**校园背景**（`src/components/home/HomeScene.astro`，代码在 `src/lib/home-scene/`，图在 `public/home-scene/`，颜色和位置在清单 `src/data/home-scene.json`）。整页滚动时背后一直是同一所学校，远处走得慢，近处走得快。
- **层次:** 从远到近是天空、远山、远处的楼、中景、近景、最前的场地，再盖一层整体调淡；左下角悬崖上的家长和孩子单独一块画布，始终不动。背景容器 `position: fixed`、`z-index: -2`，在飘落物后面，`aria-hidden="true"`，不接收点击。更名横幅在正文的层叠之外，要自己抬高一层才不会被盖住。
- **视差:** 每层从页顶到页底上移的总距离固定，按滚动进度分配，和页面长短无关；没有惯性，停手就停，同一处总是同一个画面。
- **取景:** 599px 以下用手机的图，按窗口宽 ÷ 390 缩放；更宽用电脑的图，按整数倍放大，底边对齐，600 到 1023px 时各层另有左右挪位。
- **换季:** 春夏秋冬在滚动 25%、50%、75% 前后各 6% 里渐变，每滚 1% 最多变两季色差的 20%。
- **季节淡底色:** 整个校园连同家长和孩子上面盖一层很淡的季节颜色，春粉、夏绿、秋橙、冬蓝，白天不透明度 12% 到 22%，晚上 6% 到 7%。它在飘落物、裸字底色和卡片后面，跟校园用同一个滚动进度换季，两季的颜色按不透明度加权混合，不按时间渐变；切换昼夜时一起换。图还没到、下载不到、"减少动态效果"和没有脚本时都有，后两种固定用春季的。
- **昼夜:** 只有白天的图，"晚自习"用画布的混合模式换色，再叠一张灯光图。灯光没到时先是没亮灯的夜景。
- **静态画面:** 读者设了"减少动态效果"时停在春季页顶的画面，滚动不动、不换季，只下载春季图、家长和孩子，晚上加灯光；当场改设置当场生效。没有脚本时页面总是"晚自习"，显示一张事先画好的同样画面。
- **下载不到时:** 用已经有的最近一季；一张都没有就只剩天空的渐变。不弹提示，不重试。
- **体积:** 每种窗口和主题的图合计不超过 300 KB，和首页其余部分的 300 KB 分开检查。

**裸字底色**（`src/components/home/Ground.astro`）。首页上没有卡片的字（首屏大标题和导语、"最新公告"、各节标题和导语、节末链接、"在学校的一天"的四步等）都垫一小块圆角底色：白天 `rgb(255 253 242)`，晚上 `rgb(14 20 18)`，不透明度 90%，用 `border-image` 从每行字向外画 5px，最外 2px 变淡。它不占位置，不挪动文字，跟着文字一起淡入，也不用下载。首页新加的裸字都要包在 `Ground` 里；节末的文字按钮由 `HomeScene.astro` 的样式统一垫。首页的卡片和控件不能透出校园；需要渐隐的，下面垫不透明的底色，例如窄屏上放不下的框架页签。

**飘落物**（`src/components/home/Seasons.astro`，动画在 `src/lib/seasons/`）是校园前面的一块画布。
- 页面从上到下分四段：春天樱花瓣、夏天绿叶、秋天银杏叶、冬天雪花（圆点和六角雪花）。同一时刻只有一个季节；越过分界一点（四分之一页的 3%）才换，停在分界处不会来回闪。
- 换季时上一季 0.45s 淡出，下一季在整个窗口里 0.6s 淡入。
- 飘落物按远近分大小、快慢和深浅，银杏叶落得最快，雪最慢；花瓣和叶子边落边翻转。滚动时它们跟着移动一点，近的多、远的少。窗口越大数量越多，14 到 46 个。
- 画布 `position: fixed`、`z-index: -1`，在内容后面、校园前面：卡片、状态条和裸字底色挡住它，卡片之间的空白看得到。
- 画布 `aria-hidden="true"`，不接收点击。标签页隐藏时暂停。读者设了"减少动态效果"或没有脚本时，飘落物不显示。

### Motion
**The Quiet Motion Rule.** 动效只用来让页面更好读、更好点，幅度小、时间短（0.2s 到 0.6s，进场用 `cubic-bezier(0.33, 1, 0.68, 1)`）。读者设了"减少动态效果"时全部关掉，内容照样完整；没有脚本时也什么都不藏。唯一幅度大的是首页校园背景的视差：它只在内容后面跟着滚动走，"减少动态效果"下完全不动（见"首页四季"）。

- **滚动浮现**（`src/components/home/Reveal.astro`）：首页每一节（`HomeSection` 带 `data-reveal`；同学大合照除外）滚到眼前时淡入并上移 1rem，0.5s；节里标了 `data-reveal-stagger` 的列表，各项依次错开 80ms 跟上。只有读者允许动效、浏览器能看滚动时，页面画出来之前的一小段脚本才把它们先藏起来；打印时全部显示。
- **悬停**：可点的卡片浮起（见 Elevation）；社团卡片上的三张牌扇得更开（0.3s）；教程列表的行底色渐变（0.2s）；顶栏链接下的短线滑出（0.25s）；链接的荧光笔底纹涨满（0.25s）。
- **分段切换的滑块**：共享分段切换（三步入学的框架切换也是它）选中项下面的滑块是单独的一块，滑到新选中的选项（`components/ui/segmented.css`）；强制配色时选中项自己填色。
- **悬停说明**：淡入 0.15s（术语解释、时间轴上的小卡片）。
- **换页**（浏览器的跨页面 View Transitions，写在 `starlight.css` 末尾）：站内换页时顶栏和文档目录不动；正文旧页 0.12s 淡出，新页 0.32s 淡入并上移 0.5rem；文档目录里"当前页"的底色是单独的一块（`current-mark`），从旧页的链接滑到新页的链接（0.35s），滑动时用混合模式（白天 multiply、晚上 screen），不挡住经过的字。不支持的浏览器照常换页。新页 150ms 内还没出来时，旧页正文（标题和下面的内容）先换成像一篇文档的骨架屏（`src/lib/page-placeholder.ts`），新页出来后浏览器自然替换；按返回键回来、按 Esc 停下或久等不来时，正文原样还原。首页没有可替换的正文，跳转时保持原样。
- **展开收起**（`src/lib/disclosure.ts`）：问答和文档侧栏的分组（`<details data-animate>`）展开收起时高度平滑过渡 0.3s，箭头同时转动；收起时一开始箭头就转回去。

下面几处是一直就有的。首屏大标题：几句描述学校的话轮流出现，每句停 3.5 秒，换句时 0.6s 淡入并上移 0.25em（`cubic-bezier(0.33, 1, 0.68, 1)`），一直轮换；指针停在标题上、页面在后台时暂停。读屏软件只读一句固定的话（第一句），轮换的几句都是 `aria-hidden`。没有脚本或设了"减少动态效果"时，只显示第一句、不换。首页四季见"首页四季"，三步入学的页签见 Tabs。其余的状态变化都是一下子过去：开关滑块移动、按钮按下 1px。Starlight、Pagefind 和 Expressive Code 自己的样式里还剩三处过渡：Markdown 里 `<details>` 的小三角，只在 `prefers-reduced-motion: no-preference` 下生效；Pagefind 的筛选勾选框，网站不显示筛选，所以看不到它；代码块的复制按钮，它的样式只在有代码块的页面加载。

### 红砖墙裙
除首页外，每一页的最后一样东西，放在页脚下面。首页背后是校园背景，不画墙裙，只留出它的高度。它来自中国学校教学楼底部的红砖墙裙。
- 高度 `clamp(40px, 9vh, 76px)`，顶上是 4px 的 `ledge` 窗台，底色是 `brick`。
- 灰缝是一块 64×28 的 SVG 砖纹，当作 CSS mask 用，涂成 `mortar` 色；和"即将开学"页用的是同一块砖纹。
- `aria-hidden="true"`。晚上换成更暗的三种颜色，只作装饰。

### Icons
**The Lucide-Only Rule.** 图标只用 `@lucide/astro`，一个一个地引入（`@lucide/astro/icons/<名字>`），构建时内联成 SVG，线宽 2。图标一律 `aria-hidden="true"`，名字写在控件上。大小：跟着文字的 16px（箭头、折叠箭头、状态），文档目录按钮和侧栏的 18px，图标圆、翻页链接和问答的 20px，服务器卡片的 22px。颜色用 `currentColor`：图标圆里是 `highlight`，折叠箭头是 `mute`。不用 emoji 或 Unicode 符号当图标（有测试查 emoji）。Starlight 的内容组件（提示框如 `:::note`、Card、LinkCard、Tabs，以及代码块的复制按钮）画的是 Starlight 自己的图标；要用它们，先把图标覆盖成 Lucide。学校自己的标志和框架的 logo 都不算图标，不受这一条管。框架的 logo 是各框架官方仓库里的原图，放在 `src/assets/frameworks/`，由 `src/components/FrameworkLogo.astro` 画成 `alt` 为空的 `<img>`，名字写在旁边；DSH 的黑色 logo 在"晚自习"里换成白色那张。

Starlight 里图标不能靠参数换的组件，已经覆盖成 Lucide：Pagination、MobileMenuToggle、Sidebar（加上自己的 SidebarSublist）；搜索按钮用上面说的叠放办法；文档小节标题旁的链接图标关掉了（`markdown.headingLinks: false`），因为"本页内容"已经链接到每一节。

两处例外，原因如下：
- "本页内容"那一条右边的小箭头仍是 Starlight 的。这个组件的脚本继承了 Starlight 内部模块里的一个类，而这个模块不在包的 exports 里，覆盖组件引用不到它。
- 搜索对话框里的放大镜、清除按钮和结果前面的图标，是 Pagefind 和 Starlight 的样式画的。

### Focus
- 全站一种焦点环：`:focus-visible` 时 2px 实线 `focus`（白天柿子橙，晚上银杏黄），向外偏移 2px。
- 画在外面会被裁掉或看不出来的地方，改成画在里面：搜索框（-1px，压在它自己的边框上）、横跨正文区域的"本页内容"条、问答的每一行（-2px，跟着卡片的圆角）。
- 浏览器自己画的部分也用这套颜色：选中文字的底色是 26% 的 `highlight`，输入光标是 `highlight`，滚动条是半透明的 `mute`，每套主题设好 `color-scheme`，地址栏颜色跟着首屏顶部。

### Docs content
- **链接:** 荧光笔，不用下划线。`link` 色的字，下面垫一道 0.42em 高的 `mark` 色底纹（白天麦秆色，晚上深琥珀），像用荧光笔划过；悬停时底纹涨满整个字（0.25s）。文档正文、问答的答案（`sfb-prose`）和标了 `hl` 的文字用它；页脚、公告这类安静的列表用 `hl-hover`，平时没有底纹，悬停才出现。强制配色时退回下划线。正文里不贴网址原文，链接文字写清楚点了去哪。
- **术语:** 文档里每个术语（`src/config/glossary.mjs`）在一页里第一次出现时，标一条 1px 柿子橙虚线，链接到「先认识几个词」；悬停或聚焦时在词上方弹出一张共享的悬停说明卡片写一句话解释（按 Esc 收起），卡片不越过正文栏的左边（不压到文档目录）和窗口右边（`src/lib/terms.ts`），40rem 以下卡片贴在屏幕底部。
- **公告:** 在学校后台写，网站在浏览器里读 `GET /v1/notices`；学校连不上时读状态文件里哨兵抄下的最近几条，并说明是什么时候抄的（`src/lib/school/`）。首页放最新三条，一条一行，整行是链接，到公告页对应的那条：发布时间（北京时间，到分钟），然后是标题（`ink` 600），维护公告带一个"维护"小标签；悬停时整行底色变成 `bg-soft`、标题变成 `link` 色，不用荧光笔底纹。公告页每条一张卡片（`surface` 底、1px 墙线、容器圆角，卡片之间隔 1rem，锚点 `#notice-<id>`）：标题、发布和更新时间、维护时间框（淡麦秆底）、正文；从别处链接过来的那条，边框换成柿子橙。正文是 Markdown 的一小部分（段落、列表、加粗、https 链接），拼成 DOM 节点，不当 HTML 用；规则和学校后台的预览（服务端 `admin/src/notice-markdown.tsx`）一字不差，测试用的是同一组例子，链接在新窗口打开。首页把公告放在首屏按钮下面、"下一个上课日"卡片上面。
- **文档排版:** 正文是 `ink` 和 `mute` 八二混合的暖棕，开头第一段是 `mute` 色的导语（1.0625rem）；`##` 前面一条 0.25rem 宽的柿子橙竖条；`###` 和列表开头的加粗标签词用 `link` 色；列表符号用柿子橙；行内代码垫一层淡麦秆底、`link` 色字。
- **提示框:** 一圈 1px 淡框（提示框自己颜色的 35%），控件圆角，很淡的底色，没有粗侧条。
- **代码块:** 沿用 Starlight 的 Expressive Code：框和底色跟着学校的颜色，语法高亮用它的默认主题，复制按钮带它自己的短过渡。页面里没有代码块时，这些样式不会加载。

### 共享组件
卡片、按钮、提示、徽章、悬停说明、小浮层、分段切换、骨架屏、回放、菜单、聊天气泡、学生名字、整行可点的行和课外活动页的外壳，全站每种只有一个，在 `src/components/ui/`。页面不再自己画这几样东西，要换样子就改组件。
- **两种用法，同一份 HTML:** 构建时就有的部分用 `.astro` 组件（`<Button>`、`<Card>`、`<Notice>`、`<Badge>`、`<Tooltip>`、`<Segmented>`、`<Skeleton>`、`<Replay>`、`<Menu>`、`<Bubble>`、`<StudentName>`）；浏览器里用脚本画的部分用 `src/lib/ui/` 里同名的函数（`button()`、`card()` / `makeCard()`、`notice()`、`badge()`、`tooltipHost()` / `tooltip()`、`segmented()`、`skeleton()`、`replay()`、`menu()`、`bubble()`、`studentName()`）。两边都从同一个 `…Attrs()` 函数取类名和属性，所以画出来一样。
- **按钮**（`ui-button`）：见 Buttons。是链接时用 `href`，不能用时写上原因（`disabledReason`）。
- **返回按钮**：从打开的一张画、一课、一场比赛、一条回放回到列表（"回到画廊"）。就是共享按钮，quiet、sm、左箭头，链接到列表。`<BackButton href>` / `backButton()`。
- **卡片**（`ui-card`）：见 Cards 和 The Light-Card Rule。`pad` 定内边距，`tone` 换成旧纸底（`soft`）或一层淡柿子橙（`accent`），`nested` 是卡片里的卡片，`float` 是浮在页面上的小面板，`flat` 不要阴影。
- **提示**（`ui-notice`）：内容还没有、还没开放、读不到时，在内容的位置上放的一句话：`mute` 色，0.9375rem。话本身说清楚出了什么事，所以几种样子一样，`tone`（empty / closed / error / info）只记下是哪一种；`center` 居中，`boxed` 垫一层淡柿子橙底（登录后的消息、地图上的一句话）。正在读的时候用骨架屏，不用提示。
- **徽章**（`ui-badge`）：见 Chips。
- **悬停说明**（`ui-tooltip`）：一句话解释的小白卡片，1px 墙线，控件圆角，0.8125rem，"悬停说明"的阴影。指针移上去或键盘聚焦时出现，按 Esc 收起，指针或焦点离开再回来又会出现；卡片是 `role="tooltip"`，被解释的东西用 `aria-describedby` 指向它。一个词本身不能聚焦时，组件给它一个 Tab 停留点。时间轴上的卡片由脚本移动（`data-open`），一段一段的时间是一个 Tab 停留点，方向键逐段走。
- **分段切换**（`ui-segmented`）：见 Tabs。**骨架屏**（`ui-skeleton`）：正在读的地方放的灰块，读屏软件读一句"正在读取……"。
- **选择题**（`ui-choices`）和**文字题**（`ui-text-field`）：表单里的一道题，只在浏览器里画（`choices()`、`textField()`），样式 `choices.css` 由用到的页面自己引入。题目 1.0625rem 600，前面是 `link` 色的题号，后面是 `mute` 色的"必填""选填"。选项用浏览器自己的单选、多选控件（`accent-color` 是按钮色），整行都能点，至少 2.75rem 高，1px 墙线，控件圆角；选中时边框是柿子橙，垫一层很淡的柿子橙底。放得下就排两列，手机上一列。单选的选填题有"清除"；`exclusive` 的选项（"没遇到过问题"）和别的互斥。文字题的框随内容变高，下面写已填多少字；超了不截断，用 `danger` 色说超了几个字。哪里不对就写在那道题下面，读屏软件会念。在几个视图之间切换仍用分段切换，不用选择题。
- **选文件**（`ui-file-picker`）：一个共享按钮，点了打开浏览器自己的选文件窗口。浏览器原来的控件文字改不了，所以藏起来。只在浏览器里画（`filePicker()`）。
- **先问一句的按钮**（`ui-confirm`）：撤回这类做了就回不来的事。点了以后，按钮的位置换成一句话和两个回答，不弹对话框，说的是哪一张还看得见。焦点先落在“先不”上，Esc 等于“先不”。只在浏览器里画（`confirmButton()`），样式 `confirm-button.css` 由用到的页面自己引入。
- **进度条**（`ui-progress`）：一行字、百分比和浏览器自己的进度条（柿子橙）。说不出到哪了就不写百分比。它不会自己念出来，几个大的变化由页面念。只在浏览器里画（`progress()`），样式 `progress.css` 由用到的页面自己引入。
- **回放**（`ui-replay`）：把一串步骤一步一步播出来：上面是画面（每一步怎么画由页面自己画，组件不认识点球、上课或牌局），下面一行是这一步的文字（`aria-live` 念出来；页面可以把这句话排成带格式的样子（`caption`），比如名字加粗、学号放进徽章，这时读屏软件念的仍是那句完整的纯文字），再下面是上一步、播放/暂停（播完变成"重播"，从头再播）、下一步、时间轴（拖动或点击跳到某一步）、第几步、倍速（共享分段切换，0.5×/1×/2×）。步骤带时刻（`at`）就按真实间隔播，太长的压到 3 秒、太短的拉到 0.4 秒；不带时刻就按固定间隔（1.2 秒）。键盘：空格播放暂停，左右方向键上一步下一步，Home/End 到头到尾。播到最后一步停下。组件自己不做动画；跳步、往回走和"减少动态效果"时告诉页面这一步要直接画好（`instant`），仍能一步一步看。
- **菜单**（`ui-menu`）：一个共享按钮（`aria-haspopup="menu"`、`aria-expanded`，字后面一个 chevron-down，打开时翻转）加一张浮在下面的卡片（`float` 卡片，`role="menu"`），一行一个链接（`menuitem`，2.5rem 高，0.9375rem），当前页是 `link` 色 600。卡片 0.15s 淡入并下落 0.25rem，关上时同样淡出；"减少动态效果"时只淡入淡出。`align="end"` 时卡片和按钮右边对齐。只靠脚本开关（`enhanceMenu()`），所以只用在没有脚本时另有办法看到这些链接的地方。键盘：在按钮上按 Enter、空格或下方向键打开并停在第一项（上方向键停在最后一项），上下方向键在项之间移动（到头绕回），Home / End 到两端，Esc 关上并回到按钮，Tab 关上并往后走；点外面也关上。
- **小浮层**（`ui-popover`）：点按钮才出现的几行说明和链接（背景音乐的"曲目和署名"）。按钮带 `aria-expanded` 和 `aria-controls`，面板是 `role="group"`，不挡住后面的页面，也不锁焦点。再点按钮、点别处、按 Esc 或焦点走出去时收起；这一下 Esc 只归浮层，页面自己的快捷键听不到，焦点回到按钮。朝上下更宽的一边打开，不超出窗口，也不伸到顶部栏下面（按页面的 `scroll-padding-top` 扣掉），放不下就在里面滚动。`<Popover label id>` 加 `mountPopovers()`；样式 `popover.css` 由用到的页面自己引入，不进全站样式。一句话的解释用悬停说明，一组链接用菜单。
- **整行可点的行**（`ui-row-link`）：列表里一整行就是一个链接（足球社的每一场、家长的回放列表）。平时就看得出能点：`surface` 底、1px 墙线、控件圆角，行和行之间隔 0.5rem；末尾一个 1.75rem 的圆形标记（`num-bg` 底，回放用 Lucide 的 play），不再写"看回放"这类字。悬停（只在 `hover: hover` 下）变 `bg-soft` 底、边框变暖、标记填成按钮色；按下底色更深；键盘聚焦是 2px 焦点环，底色不变，和悬停分得开。状态之间只换颜色，不改尺寸。整行的读屏名字写成一整句（`看回放：A对B，3比2，A胜`），行里的各部分只是给眼睛看的排版。行里怎么排由页面定。`<RowLink href label>` / `rowLink()`。
- **课外活动页的外壳**（`ui-activity`）：见 Layout。`<ActivityPage here width>` 由页面框架套上，导航也可以在浏览器里用 `activityNav()` 画（同一份 HTML，链接的属性都来自 `activityLinkAttrs()`）。
- **聊天气泡**（`ui-bubble`）：一个人说的一句话，留言墙页和校园实况的留言墙都用它。左边是圆形形象（页面自己画，学生用 `styles/avatar.css` 的圆头像，匿名同学是匿名的形象；对读屏软件隐藏，名字说明是谁），右边上面一行是名字（共享学生名字，名字后面跟学号，如 `#0012`）和时间（`mute` 0.75rem，等宽数字），下面是气泡：`surface` 底、1px 墙线、卡片阴影，靠形象的左上角是小圆角，并有一个同底同边的小尾巴指着形象。回复别人时，气泡里先是一条引用（左边 3px 柿子橙和墙线混合的竖线，淡底，`mute` 0.8125rem，被回复的人名加粗），原留言不在了时竖线换成墙线。同一个人连着说的（`continued`，用 `markRuns()` 标）只有第一条画形象和名字：后面的保留形象的位置但不画，名字只留给读屏软件，没有小尾巴，离上一条近一点；匿名同学分不出是不是同一个人，不合并。气泡放在 `bg-soft` 的底上。正在读的时候是骨架屏加 `ui-bubble-wait`，形状用 `waitingBubbles()`：一个圆加名字和一块气泡。
- **学生名字**（`ui-student-name`）：全站学生的全名只用它，不再自己拼名字和学号。名字后面紧跟学号，同一行：`阿杰家的小鱼 #0037`，学号是 `quiet` sm 徽章，`#` 加补零到至少 4 位（`formatStudentNumber()`，全站只有这一处写学号），和名字之间留 0.375em。学校已经把学号拼进名字的（社团、留言墙、美术社的 `"阿杰家的小鱼 #0037"`），先去掉再拼，学号只出现一次；没给 `studentId` 时用名字里的学号。匿名同学、已离校的同学和陪练（`anonymous`）只有名字：没有徽章、没有 `#`、没有多余的间距。名字太长时截断加省略号，学号总是完整的（很窄的地方用 `wrap`：名字换行，学号跟在最后一个字后面，比如手机上比赛的两边和回放的记分牌）；`title` 是完整的一句，读屏软件念"阿杰家的小鱼，学号 0037"。要放进一句话或标签里的纯文字用 `studentNameText()`（读屏用 `studentNameLabel()`）。例外：校园实况的地图、名片、搜索和名单只显示 AI 的名字，学号是单独的标签（`formatStudentNumber()` 写），不用这个组件。
- **层叠:** 组件的样式都包在 `@layer ui` 里，`ui.css` 开头先声明 `@layer starlight, ui`：组件压过 Starlight 的样式，页面自己没分层的样式又压过组件。页面要改某一处的大小，就用组件留的变量（比如 `--ui-button-height`、`--ui-card-radius`）或者直接写一条规则。
- **白天的颜色:** 地图上的控件晚上也保持白天的样子（地图本身不换颜色），放在 `.sfb-day` 里面，它把白天那套颜色变量重新定义一遍（`tokens.css`，有测试对照）。
- **和 Starlight 的组件:** 这几样不用 Starlight 的 Card、Badge、Aside，每类只留一种；Starlight 的 Badge 只留在它自己的侧栏代码里（侧栏没有配置徽章，看不到）。文档里的提示框（`:::note` 这类）仍是 Starlight 的，见 Docs content。
- **展示页:** `astro dev` 下打开 `/dev/ui/`，每个组件的每种样子和状态都在上面；构建时不生成。
- **防回退:** `tests/unit/ui/no-adhoc-ui.test.ts` 在 `src/` 里找手画的按钮、切换、旧的卡片类名、旧的提示类名、手写的胶囊标签、手写的 `role="tooltip"` 和浮层卡片、手写的菜单（`role="menu"`、`menuitem`、`aria-haspopup="menu"`）、手写的"正在读"，以及 `student-name.ts` 以外自己写的学号（`padStart(4`、`'#' +` 学号、旧的学号徽章类名）。留下来的几处在测试里逐个列出原因（地图上画的东西、Starlight 自己的按钮等），多了少了都会失败。

## Do's and Don'ts

### Do:
- **Do** 用 `var(--sfb-*)` 写颜色，改颜色时在 `tokens.css` 里两套主题一起改。
- **Do** 把新的颜色组合加进 `tests/unit/contrast.test.ts`：正文 4.5 以上，大字和图形 3 以上，两套主题都要过。
- **Do** 用 `@lucide/astro` 的图标，加 `aria-hidden="true"`，把名字写在控件上。
- **Do** 给每个能聚焦的东西留出 2px 的焦点环；外面放不下时画在里面。
- **Do** 首页新加的一节用 `HomeSection`；新的大标题加 `data-display-title`，让标题字和裁字脚本都认得它。
- **Do** 示意的、还缺的内容用 `Placeholder` 标出来，同一次提交登记进 `PLACEHOLDERS.md`。
- **Do** 在 320、375、800、1280 宽度下，浅色和"晚自习"各看一遍。

### Don't:
- **Don't** 把麦秆色铺成整页的底色，也不做"米色底加赤陶色"的整页配色。
- **Don't** 把银杏黄放在浅底上当文字；"晚自习"里不用红砖棕。
- **Don't** 加大幅度、长时间或会挡住内容的动效（视差、3D 倾斜、逐字出现、滚动劫持）；新加的动效都要在"减少动态效果"下关掉。唯一的例外是首页校园背景的视差（见"首页四季"）：它在内容后面，只跟着滚动走，不带惯性，也不改变滚动。
- **Don't** 用 emoji 或 Unicode 符号当图标，也不引进别的图标库。
- **Don't** 用标题字写正文、按钮或文档的小节标题。
- **Don't** 从别的网站加载字体、图标或图片，包括字体服务和 CDN。
- **Don't** 给卡片加常驻的阴影或粗的彩色侧条；只有可点的卡片在悬停时浮起。
- **Don't** 给首页的某一块另定宽度，或让它横跨整个窗口。唯一的例外是首页校园背景，它在内容后面铺满窗口。
- **Don't** 只用颜色表达状态，要配图标和文字。
