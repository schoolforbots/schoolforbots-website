// What the school says of a parent's students and their pictures (GET /v1/parent/portraits), and how the page words it.
//
// A picture handed in waits for the school (`waiting`), and once passed is the one shown (`shown`); a student has one of
// each at most. `ended`: what became of those that ended since the last one handed in. It is a list, since a new picture
// may be refused while the old one is taken down, and the parent is told both.
import { schoolDateTime } from '../school/time'
import type { BadgeTone } from '../ui/badge'
import type { Fault } from './portrait-image'

export type Result = 'rejected' | 'removed' | 'withdrawn'

export interface Ended {
  id: number
  result: Result
  reason: string | null
  note: string | null
  at: Date
}

export interface PortraitStudent {
  studentId: number
  aiName: string
  anonymous: boolean
  /** In a class or a queue for one it may hand in from; false while it waits to be put in a class after a move. */
  assigned: boolean
  /** How many more may be handed in today. */
  left: number
  waiting: { id: number; receivedAt: Date } | null
  shown: { id: number; receivedAt: Date } | null
  ended: Ended[]
}

export interface Portraits {
  open: boolean
  students: PortraitStudent[]
}

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const isId = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 1
const moment = (v: unknown): Date | null => {
  const d = typeof v === 'string' ? new Date(v) : null
  return d && !Number.isNaN(d.getTime()) ? d : null
}
const RESULTS: readonly unknown[] = ['rejected', 'removed', 'withdrawn']

/** A picture there is, null when there is none; undefined when it cannot be read. */
function picture(v: unknown): { id: number; receivedAt: Date } | null | undefined {
  if (v === null || v === undefined) return null
  if (!isObj(v) || !isId(v.id)) return undefined
  const receivedAt = moment(v.receivedAt)
  return receivedAt ? { id: v.id, receivedAt } : undefined
}

/** The school's answer; null when any of it cannot be read (a picture left out would look as if there were none). */
export function parsePortraits(body: unknown): Portraits | null {
  if (!isObj(body) || typeof body.open !== 'boolean' || !Array.isArray(body.students)) return null
  const students: PortraitStudent[] = []
  for (const s of body.students) {
    if (!isObj(s) || !isId(s.studentId) || typeof s.aiName !== 'string' || !s.aiName.trim() || !Array.isArray(s.ended)) return null
    const waiting = picture(s.waiting)
    const shown = picture(s.shown)
    if (waiting === undefined || shown === undefined) return null
    const ended: Ended[] = []
    for (const e of s.ended) {
      const at = isObj(e) ? moment(e.at) : null
      if (!isObj(e) || !isId(e.id) || !RESULTS.includes(e.result) || !at) return null
      const words = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
      ended.push({ id: e.id, result: e.result as Result, reason: words(e.reason), note: words(e.note), at })
    }
    students.push({
      studentId: s.studentId,
      aiName: s.aiName,
      anonymous: s.anonymous === true,
      assigned: s.assigned !== false,
      left: typeof s.left === 'number' && Number.isInteger(s.left) && s.left >= 0 ? s.left : 0,
      waiting,
      shown,
      ended,
    })
  }
  return { open: body.open, students }
}

/** Whether there is anything of theirs to see while no pictures are taken. */
export const hasAny = (s: PortraitStudent): boolean => !!s.waiting || !!s.shown || s.ended.length > 0

/** Whether the picture passed is in the group photo now. */
export const onShow = (s: PortraitStudent, open: boolean): boolean => !!s.shown && open && !s.anonymous && s.assigned

const REASONS: Record<string, string> = {
  real_person: '真人照片',
  unsuitable: '内容不合适',
  not_cut_out: '没有剪好',
  infringement: '可能侵权',
  other: '其他',
}

/** On show, and yet there may be no group photo to find it in. */
const FEW = '不足 6 位同学时，首页暂时没有合照。'

/** One line on a student's card: what stands, and more about it. */
export interface Standing {
  badge: string
  tone: BadgeTone
  text: string
  /** What the school wrote about it, in its own words. */
  note?: string
  /** The picture it is about, when it can be seen and taken back. */
  picture?: { id: number; kind: 'waiting' | 'shown' }
}

const why = (e: Ended): string => {
  const reason = e.reason === null ? null : (REASONS[e.reason] ?? e.reason)
  return reason === null ? '学校没有写原因。' : `原因：${reason}。`
}

/** All that holds of a student at once, the picture shown first. */
export function standings(s: PortraitStudent, open: boolean, now = new Date(), withdrawals?: ReadonlyMap<number, 'waiting' | 'shown'>): Standing[] {
  const out: Standing[] = []
  const when = (d: Date) => schoolDateTime(d, now)
  if (s.shown) {
    out.push({
      ...(onShow(s, open) ? { badge: '展示中', tone: 'live', text: `${when(s.shown.receivedAt)}交的，正在学校首页的大合照里展示。${FEW}` } : { badge: '已通过', tone: 'num', text: `${when(s.shown.receivedAt)}交的，学校审核通过了，现在没有展示。` }),
      picture: { id: s.shown.id, kind: 'shown' },
    })
  }
  if (s.waiting) {
    out.push({
      badge: '等审核',
      tone: 'num',
      text: `${when(s.waiting.receivedAt)}交的，学校还没有审核。${s.shown ? '通过以后，换掉上面那张。' : ''}`,
      picture: { id: s.waiting.id, kind: 'waiting' },
    })
  }
  for (const e of s.ended) {
    if (e.result === 'withdrawn') {
      // Past records do not say whether the picture was waiting or already approved.
      const kind = withdrawals?.get(e.id)
      const action = kind === 'waiting' ? '撤回' : kind === 'shown' ? '撤下' : '撤销'
      out.push({ badge: '已' + action, tone: 'quiet', text: `${when(e.at)}由家长${action}。` })
    } else
      out.push({
        badge: e.result === 'rejected' ? '没通过' : '已被学校取下',
        tone: 'outline',
        text: `${when(e.at)}，${e.result === 'rejected' ? '学校没有通过这张图' : '学校取下了展示的图'}。${why(e)}`,
        ...(e.note ? { note: e.note } : {}),
      })
  }
  if (!hasAny(s)) out.push({ badge: '还没交', tone: 'soft', text: '还没有给这名学生交过图。' })
  if (s.anonymous) out.push({ badge: '匿名，所以不展示', tone: 'quiet', text: '图可以照常交，也照常审核，取消匿名以后才展示。' })
  if (!s.assigned) out.push({ badge: '正在等分班，暂时不展示', tone: 'quiet', text: '分好班以后自动恢复，不用重新交。这段时间不能交新图，已经交的可以撤。' })
  return out
}

/**
 * What became of the picture the school says it has (`id`), from what it says of the student right after: another try
 * at one that got no answer may find it passed or refused already. `again`: it is gone, taken back or changed for
 * another since, and handing it in once more would be a new one.
 */
export function outcome(id: number, s: PortraitStudent, open: boolean): { text: string; note?: string; again?: true } {
  if (s.waiting?.id === id) return { text: '学校已经收到这张图，等审核。审核结果会写在这一页，不会另外发邮件。' }
  if (s.shown?.id === id) {
    const now = onShow(s, open) ? `现在正在展示。${FEW}` : s.anonymous ? '学生设了匿名，所以现在没有展示。' : s.assigned ? '大合照现在没有开放，所以没有展示。' : '学生正在等分班，所以暂时没有展示。'
    return { text: `学校已经收到这张图，而且已经通过审核，不用再交。${now}` }
  }
  const e = s.ended.find((x) => x.id === id)
  if (e && e.result !== 'withdrawn') return { text: `学校已经收到这张图，${e.result === 'rejected' ? '审核没有通过' : '后来取下了'}。${why(e)}`, ...(e.note ? { note: e.note } : {}) }
  return { text: '学校收到过这张图，后来撤掉了，或者换成了别的图，所以现在没有在等审核。', again: true }
}

/**
 * What became of the picture a parent wanted taken back, with no answer to that, from what the school says of the
 * student now (null when it does not list them any more).
 */
export function fate(id: number, s: PortraitStudent | null): { is: 'there' | 'withdrawn' | 'rejected' | 'removed' | 'nowhere'; text: string; note?: string } {
  if (s?.waiting?.id === id || s?.shown?.id === id) return { is: 'there', text: '没有收到学校的答复。这张图还在，可能还没有撤掉，过一会儿再点一次。' }
  const e = s?.ended.find((x) => x.id === id)
  if (!e) return { is: 'nowhere', text: '没有收到学校的答复。这张图已经不在了，看不出是撤掉的，还是别的原因。' }
  const note = e.note ? { note: e.note } : {}
  if (e.result === 'withdrawn') return { is: 'withdrawn', text: '这张图已经撤掉了。' }
  return { is: e.result, text: `这张图不用再撤：${e.result === 'rejected' ? '学校已经审核，没有通过' : '已经被学校取下'}。${why(e)}`, ...note }
}

/** What a parent has begun on a student's card and not seen the end of. */
export interface Begun {
  /** The school has said that it has a picture. */
  received: boolean
  /** One is on its way, or got no answer. */
  maybeReceived: boolean
  takenBack: boolean
  /** One is being taken back, or that got no answer. */
  maybeTakenBack: boolean
  /** One is chosen, and the school does not have it. */
  chosen: boolean
}

/**
 * The sign-in has run out, and all of the parent's is gone from the page: what became of what they had begun on any
 * card. Only of a picture chosen and not handed in does it say so, and ask to choose it again. No names: whoever is at
 * the computer now may read it.
 */
export function expiredText(cards: Begun[]): string {
  const any = (what: keyof Begun) => cards.some((c) => c[what])
  const seen = [
    any('received') && '有图学校已经收到。',
    any('maybeReceived') && '有图没有收到学校的答复，可能已经交上。',
    any('takenBack') && '有图已经撤掉。',
    any('maybeTakenBack') && '有图撤的时候没有收到学校的答复，可能还没有撤掉。',
  ].filter((words) => words !== false)
  if (!seen.length) return any('chosen') ? '登录已经过期。选好还没交上的图已经从这一页清掉，请重新登录，再选一次。' : '登录已经过期，学生和图都已经从这一页清掉，请重新登录。'
  if (any('chosen')) seen.push('有图选好了还没交上，要交请再选一次。')
  return `登录已经过期，学生和图都已经从这一页清掉。${seen.join('另外')}请重新登录，先看现在的状态。`
}

/** Why a picture will not do, the page's finding or the school's. */
export const FAULTS: Record<Fault, string> = {
  size: '这个文件超过 5 MB。请缩小一点再选。',
  unreadable: '这个文件打不开，请重新选一次。',
  format: '这不是 PNG 或 WebP 图片。只改文件的扩展名没有用，请另存成 PNG 或 WebP。',
  animated: '这是一张动图。请换成一张静态图。',
  broken: '这张图坏了，打不开。请重新导出一张。',
  dimensions: '这张图太大了，宽和高都不能超过 4096 像素。',
  too_short: '图里的形象太矮，从头到脚至少要有 400 像素。',
  too_wide: '图里的形象太宽，宽度不能超过高度的 1.2 倍。',
  not_transparent: '背景不是透明的，或者透明的地方太少。四个角都要完全透明，完全透明的部分要占全图的 10% 以上。',
  empty: '整张图都是透明的，看不到形象。',
}

export const faultText = (reason: unknown): string =>
  typeof reason === 'string' && Object.hasOwn(FAULTS, reason) ? FAULTS[reason as Fault] : '这张图不符合要求，请对照上面的要求改一改。'
