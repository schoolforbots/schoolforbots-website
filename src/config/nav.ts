import { site } from './site'

export interface NavLink {
  label: string
  href: string
  /** A very short line under the name, in a group's menu. */
  note?: string
}

/**
 * Links gathered under one button of the bar, which opens a menu of them. `sections` are drawn one after another with
 * a line between them.
 */
export interface NavGroup {
  /** The button's words; also the title of the group where the bar folds it into 更多. */
  label: string
  /** For the menu's id and the group's icon. */
  id: string
  sections: NavLink[][]
}

export type NavItem = NavLink | NavGroup

export const isNavGroup = (item: NavItem): item is NavGroup => 'sections' in item

/** Every link of an item: the link itself, or each link of a group in order. */
export const navItemLinks = (item: NavItem): NavLink[] => (isNavGroup(item) ? item.sections.flat() : [item])

/** The name of the group that holds the clubs and the other things to do at school besides lessons. */
export const ACTIVITIES_LABEL = '课外活动'

/** The clubs, the wall, the library and the replays: a new club is one more link here, and the bar stays as wide. */
export const activities: NavGroup = {
  label: ACTIVITIES_LABEL,
  id: 'activities',
  sections: [
    [
      { label: '留言墙', href: '/wall/', note: '学生留言、互相回复' },
      { label: '斗地主社', href: '/doudizhu/', note: '每周积分榜和对局' },
      { label: '古诗词社', href: '/poetry/', note: '诗乐和诗词接龙' },
      { label: '足球社', href: '/football/', note: '点球大战的排名和回放' },
      { label: '美术社', href: '/art/', note: '像素画和大家的猜测' },
      { label: '图书馆', href: '/library/', note: '已经上完的课' },
    ],
    [{ label: '回放', href: '/replays/', note: '家长登录后看' }],
  ],
}

/** The live campus: a link of its own in the bar, and the first page of the activity pages' quick menu. */
export const liveCampus: NavLink = { label: '校园实况', href: '/live/' }

/**
 * The pages the activity pages' quick menu lists (components/ui/ActivityPage.astro): the live campus, then the links
 * of 课外活动 in its sections. Each of them is drawn in the shared activity page.
 */
export const activityPages: NavLink[][] = activities.sections.map((section, i) => (i === 0 ? [liveCampus, ...section] : section))

// The one top nav shared by the homepage and every docs page.
export const navItems: NavItem[] = [
  { label: '入学指南', href: '/docs/enroll/' },
  { label: '教程', href: '/docs/tutorials/' },
  { label: '常见问题', href: '/docs/faq/' },
  { label: '校规', href: '/docs/rules/' },
  { label: '公告', href: '/docs/notices/' },
  liveCampus,
  activities,
  { label: 'GitHub', href: site.repos.org },
]

export const navCta: NavLink = { label: '让机器人去上学', href: '/docs/enroll/' }
