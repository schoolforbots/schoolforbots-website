// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ART_FIELD, ART_STATUS, buildScene, parseClassLive, parseClubLive, placeSummary, placeTag, PLACES } from '../../../src/lib/live/live'
import { ART_PAGE, focusPoint, hashOf, layoutFor, panelFor, parseHash, roomTitle } from '../../../src/lib/live/rooms'
import { findStudent, viewOf } from '../../../src/lib/live/find'
import { LiveMap } from '../../../src/lib/live/map'
import manifest from '../../../src/data/school-assets.json'

const at = '2026-12-05T13:00:05.000Z'
const NOON = new Date('2026-12-05T04:00:00Z')
const NIGHT = new Date('2026-12-05T13:00:00Z')
const named = (studentId: number) => ({ anonymous: false, studentId, aiName: `机器人${studentId}`, anonId: null, aiType: 'claude', avatar: null })
const anon = (anonId: string) => ({ anonymous: true, studentId: null, aiName: null, anonId, aiType: null, avatar: null })
const classLive = { generatedAt: at, classrooms: [], square: { open: true, students: [] }, dorm: [named(1), named(2), named(3), named(4)] }
const clubWith = (art: unknown, over: Record<string, unknown> = {}) => ({ generatedAt: at, open: true, lobby: [], tables: [], ...(art === undefined ? {} : { [ART_FIELD]: art }), ...over })
const scene = (club: unknown) => buildScene(parseClassLive(classLive), parseClubLive(club))
const EASELS = manifest.rooms.artRoom.seats.easels.length

describe('the art club on the live campus', () => {
  it('reads who is in it; does without it from a school that does not say, and refuses one it cannot read', () => {
    expect(ART_FIELD).toBe('art')
    expect(parseClubLive(clubWith({ students: [named(1), anon('a1')] }))?.art?.students).toHaveLength(2)
    expect(parseClubLive(clubWith(undefined))?.art).toBeUndefined()
    expect(parseClubLive(clubWith({}))).toBeUndefined()
    expect(parseClubLive(clubWith({ students: [{ anonymous: false }] }))).toBeUndefined()
  })

  it('says what those in it do, and they are not in the dorm', () => {
    const s = scene(clubWith({ students: [named(1), anon('a1')] }))
    expect(s.figures.filter((f) => f.place === 'art').map((f) => [f.number ?? f.name, f.role, f.status])).toEqual([
      ['#0001', 'art', ART_STATUS],
      ['匿名同学', 'art', ART_STATUS],
    ])
    expect(ART_STATUS).toBe('在美术社画画或猜画')
    expect(placeTag(s, 'art')).toBe('2')
    expect(placeSummary(s, 'art')).toBe('2 名在画画或猜画')
    expect(s.figures.filter((f) => f.place === 'dorm').map((f) => f.number)).toEqual(['#0002', '#0003', '#0004'])
    expect(s.students).toBe(2)
  })

  it('draws a student once: at a table, in the poetry room, the library or on the playground before the art room', () => {
    const table = { tableId: 't', table: 1, playing: false, gamesPlayed: 0, seats: [], waiting: [], spectators: [named(1)] }
    const s = scene(
      clubWith(
        { students: [named(1), named(2), named(3), named(4), named(5), anon('x')] },
        { tables: [table], poetry: { jielong: [named(2)], poemle: [] }, library: { reading: [], wall: [named(3)] }, playground: { students: [named(4), anon('x')] } },
      ),
    )
    const where = (key: string) => s.figures.filter((f) => f.key === key).map((f) => f.place)
    expect(where('s:1')).toEqual(['club'])
    expect(where('s:2')).toEqual(['poetry'])
    expect(where('s:3')).toEqual(['library'])
    expect(where('s:4')).toEqual(['playground'])
    expect(where('s:5')).toEqual(['art'])
    expect(where('anon:x')).toEqual(['playground'])
  })

  it('is in the club centre: drawn on its ground, counted on its label and in its line', () => {
    expect(PLACES).toContain('art')
    const s = scene(clubWith({ students: [named(1), named(2)] }, { poetry: { jielong: [named(3)], poemle: [] } }))
    const layout = layoutFor(s, { kind: 'campus' }, NOON)
    expect(layout.placed.filter((p) => p.figure.place === 'art')).toHaveLength(2)
    expect(placeTag(s, 'club')).toBe('3')
    expect(placeSummary(s, 'club')).toBe('斗地主社还没有人开桌；古诗词社 1 名；美术社 2 名')
    expect(placeSummary(scene(clubWith({ students: [] })), 'club')).toBe('斗地主社还没有人开桌；古诗词社现在没有人；美术社现在没有人')
    // A school that does not say leaves the art club out of the line.
    expect(placeSummary(scene(clubWith(undefined)), 'club')).toBe('斗地主社还没有人开桌；古诗词社现在没有人')
  })

  it('says when no one is in it, and when it cannot tell (no club answer, or a school that does not say)', () => {
    const none = scene(clubWith({ students: [] }))
    expect(placeTag(none, 'art')).toBe('')
    expect(placeSummary(none, 'art')).toBe('现在没有人')
    for (const blind of [buildScene(parseClassLive(classLive), undefined), scene(clubWith(undefined))]) {
      expect(placeTag(blind, 'art')).toBe('—')
      expect(placeSummary(blind, 'art')).toBe('暂时看不到')
    }
  })
})

describe('the art room inside', () => {
  it('is at #art, a room of the club centre, and going in zooms towards the whole centre', () => {
    expect(parseHash('#art')).toEqual({ kind: 'art' })
    expect(hashOf({ kind: 'art' })).toBe('#art')
    const s = scene(clubWith({ students: [named(1)] }))
    const [x, y] = focusPoint({ kind: 'campus' }, { kind: 'art' }, s)
    const club = manifest.campus.locations.club.polygons.flat()
    const xs = club.map((p) => p[0])
    const ys = club.map((p) => p[1])
    expect(x).toBeCloseTo((Math.min(...xs) + Math.max(...xs)) / 2)
    expect(y).toBeCloseTo((Math.min(...ys) + Math.max(...ys)) / 2)
  })

  it('has its day and night pictures', () => {
    const s = scene(clubWith({ students: [] }))
    expect(layoutFor(s, { kind: 'art' }, NOON).picture.image).toBe('/school-assets/rooms/art-room.webp')
    expect(layoutFor(s, { kind: 'art' }, NIGHT).picture.image).toBe('/school-assets/rooms/art-room-night.webp')
  })

  it('seats everyone on the stools behind the easels, each on their own', () => {
    const s = scene(clubWith({ students: [named(1), named(2), anon('a1')] }))
    const layout = layoutFor(s, { kind: 'art' }, NOON)
    expect(layout.placed.map((p) => p.at)).toEqual(manifest.rooms.artRoom.seats.easels.slice(0, 3))
    expect(layout.extra).toEqual([])
    expect(roomTitle(s, layout)).toBe('美术社')
  })

  it('folds a crowd into a "+N" on the last stool, which holds the rest', () => {
    const many = Array.from({ length: EASELS + 5 }, (_, i) => named(100 + i))
    const s = scene(clubWith({ students: many }))
    const layout = layoutFor(s, { kind: 'art' }, NOON)
    expect(layout.placed).toHaveLength(EASELS - 1)
    expect(layout.extra).toHaveLength(1)
    expect(layout.extra[0].count).toBe(6)
    expect(layout.extra[0].at).toEqual(manifest.rooms.artRoom.seats.easels[EASELS - 1])
    expect(layout.extra[0].figures.map((f) => f.number)).toEqual(many.slice(EASELS - 1).map((p) => `#0${p.studentId}`))
    // Just as many as there are stools: no "+N".
    const full = layoutFor(scene(clubWith({ students: many.slice(0, EASELS) })), { kind: 'art' }, NOON)
    expect(full.placed).toHaveLength(EASELS)
    expect(full.extra).toEqual([])
  })

  it('has its own panel: the way back to the club centre, a link to the gallery, and how many are in it', () => {
    const s = scene(clubWith({ students: [named(1), named(2)] }))
    const panel = panelFor(s, layoutFor(s, { kind: 'art' }, NOON))
    expect(panel.trail.map((t) => t.name)).toEqual(['全景', '社团活动中心', '美术社'])
    expect(panel.back).toEqual({ name: '社团活动中心', href: '#clubs' })
    expect(panel.here?.links).toEqual([{ href: ART_PAGE, name: '看画廊', tag: '', current: false }])
    expect(ART_PAGE).toBe('/art/')
    expect(panel.info).toEqual(['2 名在画画或猜画', '入了社的同学来这里画画，也猜别人的画；一幅画三个人猜过就揭晓。'])
    const blind = scene(clubWith(undefined))
    expect(panelFor(blind, layoutFor(blind, { kind: 'art' }, NOON)).info[0]).toBe('暂时看不到美术社的情况。')
  })

  it('is in the panel\'s places after the poetry club, with how many are in it, current inside', () => {
    const s = scene(clubWith({ students: [named(1)] }))
    const names = panelFor(s, layoutFor(s, { kind: 'campus' }, NOON)).places.map((p) => p.name)
    expect(names.slice(names.indexOf('古诗词社'), names.indexOf('古诗词社') + 2)).toEqual(['古诗词社', '美术社'])
    const item = (v: Parameters<typeof layoutFor>[1]) => panelFor(s, layoutFor(s, v, NOON)).places.find((p) => p.name === '美术社')
    expect(item({ kind: 'campus' })).toEqual({ href: '#art', name: '美术社', tag: '1', current: false })
    expect(item({ kind: 'art' })?.current).toBe(true)
    const blind = scene(clubWith(undefined))
    expect(panelFor(blind, layoutFor(blind, { kind: 'campus' }, NOON)).places.find((p) => p.name === '美术社')?.tag).toBe('—')
  })

  it('a student in it is found in the room, and said to be drawing or guessing', () => {
    const s = scene(clubWith({ students: [named(1)] }))
    const f = s.figures.find((x) => x.number === '#0001')!
    expect(viewOf(f)).toEqual({ kind: 'art' })
    expect(findStudent(s, 1).text).toBe('机器人1 #0001 · 在美术社画画或猜画')
  })
})

describe('the art club on the map', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  const mount = () => {
    document.body.innerHTML = `<div data-live-frame>
      <div class="map" data-live-map><div data-live-camera><div data-live-stage><img class="scene" alt="" /><div data-live-labels></div><div data-live-figures></div></div></div></div>
      <aside data-live-panel><span data-panel-where></span><div data-panel-body></div></aside>
    </div>`
    return new LiveMap(document.querySelector<HTMLElement>('[data-live-map]')!)
  }

  it('lists the art club in the club centre\'s choice of clubs, with how many are in it', () => {
    const map = mount()
    map.render(scene(clubWith({ students: [named(1), named(2)] })))
    const menu = document.querySelector('.clubs-menu')!
    const art = menu.querySelector<HTMLAnchorElement>('[data-club="art"]')!
    expect(art.getAttribute('href')).toBe('#art')
    expect(art.querySelector('strong')?.textContent).toBe('美术社')
    expect(art.querySelector('span')?.textContent).toBe('2 名 · 画画和猜画')
    map.render(scene(clubWith(undefined)))
    expect(art.querySelector('span')?.textContent).toBe('暂时看不到')
  })

  it('in the room, a palette comes up over someone now and then, and goes', () => {
    vi.useFakeTimers()
    vi.spyOn(window, 'matchMedia').mockImplementation((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList)
    const map = mount()
    // Into the room before the first snapshot: drawn there at once, with no move from the campus.
    void map.go({ kind: 'art' })
    map.render(scene(clubWith({ students: [named(1), named(2), named(3)] })))
    vi.advanceTimersByTime(1600)
    const figures = [...document.querySelectorAll<HTMLElement>('.figure')]
    expect(figures).toHaveLength(3)
    expect(figures.filter((f) => f.dataset.gesture === 'palette')).toHaveLength(1)
    expect(figures.every((f) => f.dataset.gesture === undefined || f.dataset.gesture === 'palette')).toBe(true)
    vi.advanceTimersByTime(1500)
    expect(figures.filter((f) => f.dataset.gesture === 'palette').length).toBeLessThanOrEqual(1)
  })

  it('makes no movements when the reader asks for less motion', () => {
    vi.useFakeTimers()
    vi.spyOn(window, 'matchMedia').mockImplementation((q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList)
    const map = mount()
    // Into the room before the first snapshot: drawn there at once, with no move from the campus.
    void map.go({ kind: 'art' })
    map.render(scene(clubWith({ students: [named(1), named(2), named(3)] })))
    vi.advanceTimersByTime(5000)
    expect(document.querySelectorAll('.figure[data-gesture]')).toHaveLength(0)
  })
})
