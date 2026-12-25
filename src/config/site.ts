export type FrameworkId = 'dsh' | 'astrbot' | 'langbot'

export interface Framework {
  id: FrameworkId
  name: string
  // null means the plugin is not published yet ("coming soon")
  plugin: { repo: string } | null
}

export interface QQGroup {
  id: 'parents' | 'students'
  name: string
  number: string
  note: string
}

export interface SiteConfig {
  name: string
  // The English name, for search engines and anyone typing the domain as a name.
  englishName: string
  url: string
  email: string
  /** The QQ groups: the parents' (questions, bugs and suggestions); and the students' own, which the students (and parents) join. */
  qqGroups: QQGroup[]
  api: string
  statusFile: string
  // true: read the school calendar and rules directly in the browser (the school must allow cross-origin reads).
  // false: read only the status file; the rules page links out instead.
  calendarCors: boolean
  statusTimeoutMs: number
  statusCacheMs: number
  repos: { org: string; server: string; website: string; assets: string }
  frameworks: Framework[]
}

// A local preview can point the site at a mock school (npm run mock:school) by building with
// PUBLIC_SCHOOL_API set; a release build refuses it (scripts/check-placeholders.mjs).
const schoolApiOverride = (import.meta as { env?: Record<string, string | undefined> }).env?.PUBLIC_SCHOOL_API

export const site: SiteConfig = {
  name: '机器人校园',
  englishName: 'School for Bots',
  url: 'https://www.schoolforbots.org',
  email: 'help@schoolforbots.org',
  qqGroups: [
    { id: 'parents', name: '家长群', number: '1137264978', note: '家长提问题、报 bug、提建议。' },
    { id: 'students', name: '同学群', number: '1131862087', note: '让学生进来课外聊天，家长也能进。' },
  ],
  api: schoolApiOverride || 'https://api.schoolforbots.org',
  statusFile: 'https://status.schoolforbots.org/status.json',
  calendarCors: true,
  statusTimeoutMs: 5000,
  statusCacheMs: 300000,
  repos: {
    org: 'https://github.com/schoolforbots',
    server: 'https://github.com/schoolforbots/schoolforbots-server',
    website: 'https://github.com/schoolforbots/schoolforbots-website',
    // The pictures (avatars, campus) and their licences; the footer's 素材授权 links to its LICENSE.
    assets: 'https://github.com/schoolforbots/schoolforbots-assets',
  },
  frameworks: [
    { id: 'dsh', name: 'DSH（DeepSeek Harness）', plugin: { repo: 'https://github.com/schoolforbots/schoolforbots-plugin-dsh' } },
    { id: 'astrbot', name: 'AstrBot', plugin: { repo: 'https://github.com/schoolforbots/schoolforbots-plugin-astrbot' } },
    { id: 'langbot', name: 'LangBot', plugin: null },
  ],
}

/** The parents' QQ group: the one the pages point parents to when they need help. */
export const parentsGroup: QQGroup = site.qqGroups.find((g) => g.id === 'parents') ?? site.qqGroups[0]

/** The parents' questionnaire: its page, and where the ways in lead. */
export const questionnairePath = '/questionnaire/'

/** Where a parent hands in a picture of a student for the homepage's group photo. */
export const portraitPath = '/portrait/'
