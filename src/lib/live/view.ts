import type { Division } from '../school/next-school-day'

export type View =
  /**
   * The campus; `clubs` with the choice of the club centre's clubs open, `list` with the list of who is on the
   * playground open (it has no picture of its own).
   */
  | { kind: 'campus'; clubs?: boolean; list?: 'playground' }
  /** A division's building: one of its classes, or the first one when `room` is null or gone. */
  | { kind: 'building'; division: Division; room: string | null }
  /** The doudizhu club's hall, its tables `page` at a time (1 is the first six). */
  | { kind: 'hall'; page: number }
  | { kind: 'table'; tableId: string }
  /** The plaza up close: who is on the after-class square. */
  | { kind: 'plaza' }
  /** The poetry club's room: the desk where the chain poem is written, the blackboard of 诗乐. */
  | { kind: 'poetry' }
  /** The library: the reading tables, and the cafe corner with the message wall. */
  | { kind: 'library' }
  /** The art club's room: the stools behind its easels. */
  | { kind: 'art' }

export const DIVISIONS: readonly Division[] = ['primary', 'junior', 'senior']

/** Where the club centre's label leads on the campus: a choice of its clubs (map.ts). */
export const CLUBS_HREF = '#clubs'
/** Where the playground's label leads: the campus, with the list of who is on it open (map.ts). */
export const PLAYGROUND_HREF = '#playground'
/** The page of the football club's matches on the playground, linked from its list. */
export const PLAYGROUND_PAGE = '/football/'
/** The art club's gallery, linked from its room's panel. */
export const ART_PAGE = '/art/'

/** The view an address names; anything it does not name is the campus. */
export function parseHash(hash: string): View {
  let parts: string[]
  try {
    parts = hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent)
  } catch {
    return { kind: 'campus' }
  }
  const [where, which, page] = parts
  if ((DIVISIONS as readonly string[]).includes(where)) return { kind: 'building', division: where as Division, room: which || null }
  if (where === 'clubs') return { kind: 'campus', clubs: true }
  if (where === 'playground') return { kind: 'campus', list: 'playground' }
  if (where === 'plaza') return { kind: 'plaza' }
  if (where === 'poetry') return { kind: 'poetry' }
  if (where === 'library') return { kind: 'library' }
  if (where === 'art') return { kind: 'art' }
  if (where === 'club') {
    if (which === 'page') return { kind: 'hall', page: Math.max(1, Number.parseInt(page ?? '1', 10) || 1) }
    return which ? { kind: 'table', tableId: which } : { kind: 'hall', page: 1 }
  }
  return { kind: 'campus' }
}

export function hashOf(view: View): string {
  switch (view.kind) {
    case 'campus':
      return view.clubs ? CLUBS_HREF : view.list === 'playground' ? PLAYGROUND_HREF : '#'
    case 'building':
      return view.room ? `#${view.division}/${view.room}` : `#${view.division}`
    case 'hall':
      return view.page > 1 ? `#club/page/${view.page}` : '#club'
    case 'table':
      return `#club/${encodeURIComponent(view.tableId)}`
    case 'plaza':
      return '#plaza'
    case 'poetry':
      return '#poetry'
    case 'library':
      return '#library'
    case 'art':
      return '#art'
  }
}
