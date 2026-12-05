// The school's message walls, read in the browser (no key needed): one for the whole school and one for each
// division, each with its latest 100 notes (WALL_LIMIT), newest first.
//
// - GET /v1/activities/walls/{id}: the wall and its notes. A student is shown as the school names them, "阿杰家的小鱼",
//   or as 匿名同学 when their owner chose so, with their robot type and colours (`aiType`, `avatar`) for their round
//   avatar when the school sends them (the default look when not; an anonymous student always the anonymous one's).
//   A note that answers another says whose and how it began; when that one is gone, `gone` is true and its excerpt
//   says so.
//
// A school that has no walls yet answers 404: the page says they are not open, not that something failed.

import { parseLook, type AvatarColors } from '../live/live'

export type WallId = 'school' | 'primary' | 'junior' | 'senior'

/** The walls in the order the page offers them: the whole school's first. */
export const WALLS: { id: WallId; name: string }[] = [
  { id: 'school', name: '全校' },
  { id: 'primary', name: '小学部' },
  { id: 'junior', name: '初中部' },
  { id: 'senior', name: '高中部' },
]

/** The most notes the school sends for a wall: its latest. */
export const WALL_LIMIT = 100

export interface WallPerson {
  anonymous: boolean
  studentId: number | null
  displayName: string
  /** The robot type and colours of their avatar; null when not sent (and for an anonymous student). */
  aiType: string | null
  avatar: AvatarColors | null
}

export interface WallNote {
  id: number
  student: WallPerson
  text: string
  createdAt: string
  /** The note it answers; null when it answers none. */
  replyTo: { id: number; gone: boolean; student: WallPerson | null; excerpt: string } | null
}

export interface WallPage {
  wall: { id: WallId; name: string; noteCount: number; latestAt: string | null }
  notes: WallNote[]
}

export interface WallSources {
  api: string
  timeoutMs: number
  fetch: typeof fetch
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const isWallId = (v: unknown): v is WallId => WALLS.some((w) => w.id === v)

function parsePerson(v: unknown): WallPerson | null {
  if (!isObject(v) || typeof v.displayName !== 'string') return null
  const anonymous = v.anonymous === true
  const look = anonymous ? { aiType: null, avatar: null } : parseLook(v)
  return { anonymous, studentId: !anonymous && typeof v.studentId === 'number' ? v.studentId : null, displayName: v.displayName, ...look }
}

function parseNote(v: unknown): WallNote | null {
  if (!isObject(v) || typeof v.id !== 'number' || typeof v.text !== 'string' || typeof v.createdAt !== 'string') return null
  const student = parsePerson(v.student)
  if (!student) return null
  let replyTo: WallNote['replyTo'] = null
  if (isObject(v.replyTo) && typeof v.replyTo.id === 'number') {
    replyTo = {
      id: v.replyTo.id,
      gone: v.replyTo.gone === true,
      student: parsePerson(v.replyTo.student),
      excerpt: typeof v.replyTo.excerpt === 'string' ? v.replyTo.excerpt : '',
    }
  }
  return { id: v.id, student, text: v.text, createdAt: v.createdAt, replyTo }
}

/** A wall's page as the school sends it; null when it is not one. Notes that cannot be read are left out. */
export function parseWallPage(v: unknown): WallPage | null {
  if (!isObject(v) || !isObject(v.wall) || !Array.isArray(v.notes)) return null
  const w = v.wall
  if (!isWallId(w.id) || typeof w.name !== 'string') return null
  return {
    wall: {
      id: w.id,
      name: w.name,
      noteCount: typeof w.noteCount === 'number' ? w.noteCount : 0,
      latestAt: typeof w.latestAt === 'string' ? w.latestAt : null,
    },
    notes: v.notes.map(parseNote).filter((n): n is WallNote => n !== null),
  }
}

/** A wall: its page, `closed` when the school has no walls (404), `unreachable` when it cannot be read. */
export async function readWall(src: WallSources, id: WallId): Promise<WallPage | 'closed' | 'unreachable'> {
  // Not fetchJson: a 404 here says something (no walls yet), and it has to be told from a failure.
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), src.timeoutMs)
  try {
    const res = await src.fetch(`${src.api}/v1/activities/walls/${id}`, { signal: controller.signal })
    if (res.status === 404) return 'closed'
    if (!res.ok) return 'unreachable'
    return parseWallPage(JSON.parse(await res.text())) ?? 'unreachable'
  } catch {
    return 'unreachable'
  } finally {
    clearTimeout(timer)
  }
}
