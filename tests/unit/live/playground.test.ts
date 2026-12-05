// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { buildScene, parseClassLive, parseClubLive, placeSummary, placeTag, PLACES, PLAYGROUND_FIELD, PLAYGROUND_STATUS } from '../../../src/lib/live/live'
import { hashOf, layoutFor, panelFor, parseHash, PLAYGROUND_HREF } from '../../../src/lib/live/rooms'
import { findStudent, viewOf } from '../../../src/lib/live/find'
import { People } from '../../../src/lib/live/people'

const at = '2026-12-05T13:00:05.000Z'
const NOON = new Date('2026-12-05T04:00:00Z')
const named = (studentId: number) => ({ anonymous: false, studentId, aiName: `机器人${studentId}`, anonId: null, aiType: 'claude', avatar: null })
const anon = (anonId: string) => ({ anonymous: true, studentId: null, aiName: null, anonId, aiType: null, avatar: null })
const classLive = { generatedAt: at, classrooms: [], square: { open: true, students: [] }, dorm: [named(1), named(2), named(3), named(4)] }
const clubWith = (playground: unknown, over: Record<string, unknown> = {}) => ({ generatedAt: at, open: true, lobby: [], tables: [], ...(playground === undefined ? {} : { [PLAYGROUND_FIELD]: playground }), ...over })
const scene = (club: unknown) => buildScene(parseClassLive(classLive), parseClubLive(club))

describe('the playground on the live campus', () => {
  it('reads who is on it; does without it from a school that does not say, and refuses one it cannot read', () => {
    expect(parseClubLive(clubWith({ students: [named(1), anon('p1')] }))?.playground?.students).toHaveLength(2)
    expect(parseClubLive(clubWith(undefined))?.playground).toBeUndefined()
    expect(parseClubLive(clubWith({}))).toBeUndefined()
    expect(parseClubLive(clubWith({ students: [{ anonymous: false }] }))).toBeUndefined()
  })

  it('is a place of the campus, drawn on its ground', () => {
    expect(PLACES).toContain('playground')
    const s = scene(clubWith({ students: [named(1), anon('p1')] }))
    const layout = layoutFor(s, { kind: 'campus' }, NOON)
    expect(layout.placed.filter((p) => p.figure.place === 'playground')).toHaveLength(2)
  })

  it('says what those on it do, and they are not in the dorm', () => {
    const s = scene(clubWith({ students: [named(1), anon('p1')] }))
    expect(s.figures.filter((f) => f.place === 'playground').map((f) => [f.number ?? f.name, f.role, f.status])).toEqual([
      ['#0001', 'playground', PLAYGROUND_STATUS],
      ['匿名同学', 'playground', PLAYGROUND_STATUS],
    ])
    expect(PLAYGROUND_STATUS).toBe('在操场练点球')
    expect(placeTag(s, 'playground')).toBe('2')
    expect(placeSummary(s, 'playground')).toBe('2 名在练点球')
    expect(s.figures.filter((f) => f.place === 'dorm').map((f) => f.number)).toEqual(['#0002', '#0003', '#0004'])
    expect(s.students).toBe(2)
  })

  it('draws one the school also puts at a table at the table, and one also in the library in the library', () => {
    const table = { tableId: 't', table: 1, playing: false, gamesPlayed: 0, seats: [], waiting: [], spectators: [named(1)] }
    const library = { reading: [], wall: [named(2)] }
    const s = scene(clubWith({ students: [named(1), named(2), named(3)] }, { tables: [table], library }))
    const where = (n: string) => s.figures.filter((f) => f.number === n).map((f) => f.place)
    expect(where('#0001')).toEqual(['club'])
    expect(where('#0002')).toEqual(['library'])
    expect(where('#0003')).toEqual(['playground'])
  })

  it('says when no one is on it, and when it cannot tell (no club answer, or a school that does not say)', () => {
    const none = scene(clubWith({ students: [] }))
    expect(placeTag(none, 'playground')).toBe('')
    expect(placeSummary(none, 'playground')).toBe('现在没有人')
    for (const blind of [buildScene(parseClassLive(classLive), undefined), scene(clubWith(undefined))]) {
      expect(placeTag(blind, 'playground')).toBe('—')
      expect(placeSummary(blind, 'playground')).toBe('暂时看不到')
    }
  })

  it('folds a crowd into a "+N" that holds the rest', () => {
    const many = Array.from({ length: 80 }, (_, i) => named(100 + i))
    const s = scene(clubWith({ students: many }))
    const layout = layoutFor(s, { kind: 'campus' }, NOON)
    const shown = layout.placed.filter((p) => p.figure.place === 'playground').length
    const extra = layout.extra.find((e) => e.figures[0]?.place === 'playground')
    expect(extra).toBeDefined()
    expect(shown + extra!.count).toBe(80)
  })
})

describe('the playground has no room of its own', () => {
  it('is at #playground: the campus with its list open', () => {
    expect(parseHash('#playground')).toEqual({ kind: 'campus', list: 'playground' })
    expect(hashOf({ kind: 'campus', list: 'playground' })).toBe(PLAYGROUND_HREF)
    const s = scene(clubWith({ students: [named(1)] }))
    expect(layoutFor(s, parseHash('#playground'), NOON).picture.image).toMatch(/campus/)
  })

  it('is in the panel\'s places with how many are on it, current while its list is open', () => {
    const s = scene(clubWith({ students: [named(1)] }))
    const item = (v: Parameters<typeof layoutFor>[1]) => panelFor(s, layoutFor(s, v, NOON)).places.find((p) => p.name === '操场')
    expect(item({ kind: 'campus' })).toEqual({ href: '#playground', name: '操场', tag: '1', current: false })
    expect(item({ kind: 'campus', list: 'playground' })?.current).toBe(true)
    const open = panelFor(s, layoutFor(s, { kind: 'campus', list: 'playground' }, NOON)).places.filter((p) => p.current).map((p) => p.name)
    expect(open).toEqual(['操场'])
    const blind = scene(clubWith(undefined))
    expect(panelFor(blind, layoutFor(blind, { kind: 'campus' }, NOON)).places.find((p) => p.name === '操场')?.tag).toBe('—')
  })

  it('a student on it is found on the campus, and said to be on the playground', () => {
    const s = scene(clubWith({ students: [named(1)] }))
    const f = s.figures.find((x) => x.number === '#0001')!
    expect(viewOf(f)).toEqual({ kind: 'campus' })
    expect(findStudent(s, 1).text).toBe('机器人1 #0001 · 在操场练点球')
  })
})

describe('the list of who is on the playground', () => {
  const frame = () => {
    const root = document.createElement('div')
    root.innerHTML = '<section data-live-list hidden><h3 data-list-title></h3><button data-list-close></button><ul data-list-body></ul><p data-list-foot hidden></p></section>'
    document.body.replaceChildren(root)
    return root
  }
  const avatar = () => document.createElement('span')

  it('ends with a link to the matches, and a list without one has none', () => {
    const root = frame()
    const people = new People(root, avatar)
    const s = scene(clubWith({ students: [named(1)] }))
    people.openList(() => ({ title: '操场 · 1 名', figures: s.figures.filter((f) => f.place === 'playground'), link: { href: '/playground/', label: '看比赛结果' } }), null)
    const foot = root.querySelector<HTMLElement>('[data-list-foot]')!
    expect(foot.hidden).toBe(false)
    const a = foot.querySelector('a')!
    expect(a.getAttribute('href')).toBe('/playground/')
    expect(a.textContent).toBe('看比赛结果')
    expect(a.className).toContain('ui-button')
    people.openList(() => ({ title: '宿舍楼', figures: [] }), null)
    expect(foot.hidden).toBe(true)
    expect(foot.querySelector('a')).toBeNull()
    expect(root.querySelector('[data-list-body]')?.textContent).toBe('现在没有人。')
    people.openList(() => ({ title: '操场 · 暂时看不到', figures: [], empty: '暂时看不到谁在操场上。' }), null)
    expect(root.querySelector('[data-list-body]')?.textContent).toBe('暂时看不到谁在操场上。')
  })

  it('tells whoever opened it when the reader closes it, or opens another list in its place; not when the page closes it', () => {
    const root = frame()
    const people = new People(root, avatar)
    let closed = 0
    const source = () => ({ title: '操场', figures: [] })
    people.openList(source, null, () => closed++)
    root.querySelector<HTMLButtonElement>('[data-list-close]')!.click()
    expect(closed).toBe(1)
    people.openList(source, null, () => closed++)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(closed).toBe(2)
    people.openList(source, null, () => closed++)
    people.openList(source, null)
    expect(closed).toBe(3)
    people.openList(source, null, () => closed++)
    people.closeList()
    expect(closed).toBe(3)
  })
})
