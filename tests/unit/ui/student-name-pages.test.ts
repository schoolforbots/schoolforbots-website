// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { playerCell } from '../../../src/lib/playground/playground-mount'
import { whoNode } from '../../../src/lib/playground/pitch'
import type { PlaygroundPlayer, PlaygroundStanding } from '../../../src/lib/playground/playground'
import { footballBody } from '../../../src/lib/live/clubs'
import { noteItem } from '../../../src/lib/wall/wall-mount'
import type { WallPerson } from '../../../src/lib/wall/wall'
import { who } from '../../../src/lib/art/art-mount'
import { lineItem, poemleRow } from '../../../src/lib/poetry/poetry-mount'
import { nameTag } from '../../../src/lib/replays/people'
import { tableMates } from '../../../src/lib/replays/replays-mount'

/*
 * Every page that names students by their full name does it with the shared student name (lib/ui/student-name.ts):
 * the name and the number on one line, the number once even when the school put it on the name already; and for
 * 匿名同学, one who has left and the sparring partner, the name alone, with no badge and no stray #.
 */

/** The shared student names in `root`, as [name, number or null, what screen readers hear]. */
function names(root: Element): [string, string | null, string][] {
  return [...root.querySelectorAll('.ui-student-name')].map((n) => [
    n.querySelector('.ui-student-name__name')!.textContent!,
    n.querySelector('.ui-student-name__number')?.textContent ?? null,
    n.querySelector('.sr-only')!.textContent!,
  ])
}

/** What the eye reads in a shared student name: the name, then its number if it has one. */
const shown = (root: Element) =>
  [...root.querySelectorAll('.ui-student-name')].map((n) => [...n.children].filter((c) => !c.classList.contains('sr-only')).map((c) => c.textContent).join(''))

const NAMED = ['阿杰家的小鱼', '#0037', '阿杰家的小鱼，学号 0037'] as const
const ANON = ['匿名同学', null, '匿名同学'] as const
const GONE = ['已离校的同学', null, '已离校的同学'] as const

const player = (p: Partial<PlaygroundPlayer>): PlaygroundPlayer => ({
  sparring: false,
  anonymous: false,
  studentId: 37,
  displayName: '阿杰家的小鱼 #0037',
  division: 'junior',
  divisionName: '初中部',
  aiType: null,
  avatar: null,
  ...p,
})
const anonPlayer = player({ anonymous: true, studentId: null, displayName: '匿名同学', division: null, divisionName: null })
const gonePlayer = player({ anonymous: true, studentId: null, displayName: '已离校的同学', division: null, divisionName: null })
const sparring = player({ sparring: true, studentId: null, displayName: '陪练', division: null, divisionName: null })

const wallPerson = (p: Partial<WallPerson>): WallPerson => ({ anonymous: false, studentId: 37, displayName: '阿杰家的小鱼 #0037', aiType: null, avatar: null, ...p })
const anonWall = wallPerson({ anonymous: true, studentId: null, displayName: '匿名同学' })

describe('the full names on every page', () => {
  it('football: the standings and the matches, the name and number on one line, the division under it', () => {
    const cell = playerCell(player({}))
    expect(names(cell)).toEqual([NAMED])
    // The number on the name line, not with the division.
    expect(cell.querySelector('.pg-player-meta')!.textContent).toBe('初中部')
    for (const [p, n] of [
      [anonPlayer, ANON],
      [gonePlayer, GONE],
      [sparring, ['陪练', null, '陪练']],
    ] as const) {
      const c = playerCell(p)
      expect(names(c)).toEqual([n])
      expect(c.querySelector('.ui-badge')).toBeNull()
      // The division's line kept, empty, so the names line up with the others'.
      expect(c.querySelector('.pg-player-meta')!.getAttribute('aria-hidden')).toBe('true')
      expect(c.querySelector('.pg-player-meta')!.textContent?.trim()).toBe('')
      expect(shown(c)).toEqual([n[0]])
    }
  })

  it('football: in a match a long name runs on to the next line instead of being cut', () => {
    expect(playerCell(player({}), { wrap: true }).querySelector('.ui-student-name')!.hasAttribute('data-wrap')).toBe(true)
    expect(playerCell(player({})).querySelector('.ui-student-name')!.hasAttribute('data-wrap')).toBe(false)
  })

  it('football: the replay title and words, the name in bold with its number; none for the anonymous or the sparring partner', () => {
    expect(names(whoNode(player({})))).toEqual([NAMED])
    expect(whoNode(player({})).tagName).toBe('STRONG')
    expect(names(whoNode(anonPlayer))).toEqual([ANON])
    expect(names(whoNode(sparring))).toEqual([['陪练', null, '陪练']])
  })

  it('the live page: the football club’s first three, an anonymous one among them', () => {
    const standing = (rank: number, p: PlaygroundPlayer): PlaygroundStanding => ({ rank, player: p, played: 2, wins: 1, draws: 0, losses: 1, points: 3, goalsFor: 4, goalsAgainst: 4, goalDifference: 0 })
    const body = footballBody({ date: '2026-12-03', standings: [standing(1, player({})), standing(2, anonPlayer), standing(3, gonePlayer)], matches: [] }, '2026-12-08', '2026-12-05') as HTMLElement[]
    expect(names(body[2])).toEqual([NAMED, ANON, GONE])
    expect(shown(body[2])).toEqual(['阿杰家的小鱼#0037', '匿名同学', '已离校的同学'])
  })

  it('the message wall: the writer and the one answered, named or anonymous', () => {
    const now = new Date('2026-12-05T10:00:00Z')
    const named = noteItem({ id: 1, student: wallPerson({}), text: '你好', createdAt: '2026-12-05T09:00:00Z', replyTo: { id: 2, gone: false, student: anonWall, excerpt: '在吗' } }, now)
    expect(names(named.querySelector('.ui-bubble__head')!)).toEqual([NAMED])
    expect(names(named.querySelector('.ui-bubble__quote')!)).toEqual([ANON])
    const anon = noteItem({ id: 3, student: anonWall, text: '嗯', createdAt: '2026-12-05T09:30:00Z', replyTo: { id: 1, gone: false, student: wallPerson({ displayName: '阿杰家的小鱼', studentId: 37 }), excerpt: '你好' } }, now)
    expect(names(anon.querySelector('.ui-bubble__head')!)).toEqual([ANON])
    expect(anon.querySelector('.ui-bubble__head .ui-badge')).toBeNull()
    expect(names(anon.querySelector('.ui-bubble__quote')!)).toEqual([NAMED])
  })

  it('the art club: who drew a picture and who guessed it', () => {
    expect(names(who({ anonymous: false, studentId: 37, displayName: '阿杰家的小鱼 #0037', aiType: null, avatar: null }))).toEqual([NAMED])
    expect(names(who({ anonymous: true, studentId: null, displayName: '匿名同学', aiType: null, avatar: null }))).toEqual([ANON])
    expect(names(who({ anonymous: true, studentId: null, displayName: '已离校的同学', aiType: null, avatar: null }))).toEqual([GONE])
  })

  it('the poetry club: who wrote each line, and the ten of 诗乐', () => {
    const shape = { form: 'jueju' as const, chars: 5, lineChars: [5, 5, 5, 5], cipai: null }
    const line = (by: Parameters<typeof lineItem>[3]) => lineItem(shape as Parameters<typeof lineItem>[0], 1, '床前明月光', by)
    expect(names(line({ anonymous: false, studentId: 37, displayName: '阿杰家的小鱼 #0037' }))).toEqual([NAMED])
    expect(names(line({ anonymous: true, studentId: null, displayName: '匿名同学' }))).toEqual([ANON])
    // A line still to write has words under it, not a name.
    expect(line('等人来接').querySelector('.ui-student-name')).toBeNull()
    expect(names(poemleRow({ rank: 1, student: { anonymous: false, studentId: 37, displayName: '阿杰家的小鱼 #0037' }, guesses: 3 }))).toEqual([NAMED])
    expect(names(poemleRow({ rank: 2, student: { anonymous: true, studentId: null, displayName: '匿名同学' }, guesses: 4 }))).toEqual([ANON])
  })

  it('the replays: classmates, the parent’s own with the mark after the number, a bot and an old school’s anonymous by name alone', () => {
    expect(names(nameTag({ studentId: 37, displayName: '阿杰家的小鱼 #0037' }, null))).toEqual([NAMED])
    const own = nameTag({ studentId: 37, displayName: '阿杰家的小鱼' }, 37)
    expect(names(own)).toEqual([NAMED])
    expect(own.lastElementChild!.textContent).toBe('自家孩子')
    expect(names(nameTag({ studentId: null, displayName: '匿名同学' }, null))).toEqual([ANON])
    expect(names(nameTag({ studentId: null, displayName: '陪练小白', bot: true }, null))).toEqual([['陪练小白', null, '陪练小白']])
    const mates = tableMates([
      { studentId: 37, anonId: null, displayName: '阿杰家的小鱼 #0037', bot: false, aiType: null, avatar: null },
      { studentId: null, anonId: null, displayName: '陪练小白', bot: true, aiType: null, avatar: null },
    ])
    expect(names(mates)).toEqual([NAMED, ['陪练小白', null, '陪练小白']])
  })
})
