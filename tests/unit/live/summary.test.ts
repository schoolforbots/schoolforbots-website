import { describe, expect, it } from 'vitest'
import { buildScene, type ClassLive, type Classroom, type ClubLive, type LivePerson, type Table } from '../../../src/lib/live/live'
import { summarize, STALE_MS } from '../../../src/lib/live/summary'

const generatedAt = '2026-12-16T01:00:00Z'
const now = Date.parse(generatedAt)
const person = (studentId: number): LivePerson => ({ studentId, anonymous: false, aiName: '不展示', anonId: null, avatar: null, aiType: null })
const anon: LivePerson = { ...person(0), anonymous: true, aiName: null, studentId: null, anonId: 'unpublished' }
const room: Classroom = {
  division: 'primary', slot: 'morning', classNo: 1, teacher: { name: '不展示' },
  startsAt: generatedAt, endsAt: '2026-12-16T02:00:00Z', title: null,
  kind: 'lesson', step: { name: 'qa', segment: null, segments: null }, students: [person(1), anon],
}
const table: Table = {
  tableId: 'A', table: 1, playing: true, gamesPlayed: 1, waiting: [], spectators: [person(4)],
  seats: [{ kind: 'student', online: true, person: person(1) }, { kind: 'bot', name: '陪练' }],
}
const cls: ClassLive = { generatedAt, classrooms: [] }
const club: ClubLive = { generatedAt, open: true, tables: [], lobby: [] }

describe('public live shots', () => {
  it('orders by evidence, counts each student once and never copies student details', () => {
    const scene = buildScene({ ...cls, classrooms: [{ ...room, classNo: 2, students: [person(8)], kind: 'study' }, { ...room, students: [anon] }] }, {
      ...club, tables: [table], square: {
        open: true, students: [person(2), person(3), person(5), person(6)],
        conversations: [
          { conversationId: 'secret', members: [person(2), person(3)] },
          { conversationId: 'other', members: [person(5)] },
        ],
      },
    })
    const result = summarize(scene, now)
    expect(result.total).toBe(8)
    expect(result.shots.map(s => [s.view.kind, s.count])).toEqual([['building', 1], ['table', 1], ['plaza', 2], ['building', 1]])
    expect(result.shots[0]).toMatchObject({ title: '小学部正在答疑' })
    expect(result.shots[3]).toMatchObject({ title: '小学部 · 自习' })
    expect(JSON.stringify(result)).not.toMatch(/不展示|secret|unpublished|studentId/)
  })

  it('distinguishes complete quiet from missing or expired sources and recovers', () => {
    const scene = buildScene({ ...cls, dorm: [person(3)], classrooms: [{ ...room, students: [] }] }, club)
    expect(summarize(scene, now + STALE_MS)).toEqual({ state: 'quiet', total: 0, shots: [] })
    expect(summarize(scene, now + STALE_MS + 1)).toEqual({ state: 'stale', total: null, shots: [] })
    expect(summarize(buildScene(undefined, undefined), now).state).toBe('down')
    expect(summarize(buildScene(cls, undefined), now)).toEqual({ state: 'partial', total: null, shots: [] })
    const delayed = { ...cls, classrooms: [room], generatedAt: new Date(now - STALE_MS - 1).toISOString() }
    const art = { ...club, art: { students: [person(7)] } }
    expect(summarize(buildScene(delayed, art), now)).toMatchObject({ state: 'partial', total: null, shots: [{ title: '美术社' }] })
    expect(summarize(buildScene({ ...cls, classrooms: [room] }, art), now)).toMatchObject({ state: 'live', total: 3 })
  })

  it('uses a stable classroom order even if a larger class appears first', () => {
    const second = { ...room, classNo: 2, students: [person(5), person(6), person(7)] }
    const first: Classroom = { ...room, step: { ...room.step, name: 'call_on' } }
    const scene = buildScene({ ...cls, classrooms: [second, first] }, club)
    expect(summarize(scene, now).shots[0]).toMatchObject({ title: '小学部 · 点名环节', count: 2 })
    expect(scene.classrooms[0]).toBe(second)
  })

  it('does not call a single visible member a conversation or recent practice a match', () => {
    const square = { open: true, students: [anon], conversations: [{ conversationId: 'private', members: [anon] }] }
    const scene = buildScene(cls, { ...club, square, playground: { students: [person(7)] } })
    expect(summarize(scene, now).shots.map(s => s.caption)).toEqual(['1 名学生在广场', '最近有 1 名学生来过'])
    const old = { ...club, square, generatedAt: new Date(now - STALE_MS - 1).toISOString() }
    expect(summarize(buildScene(cls, old), now).shots).toEqual([])
  })

  it('counts five students at a table but only the three playing in its caption', () => {
    const full: Table = {
      ...table,
      seats: [1, 2, 3].map(id => ({ kind: 'student', online: true, person: person(id) })),
      spectators: [person(4), person(5)],
    }
    const scene = buildScene(cls, { ...club, tables: [full] })
    expect(summarize(scene, now)).toMatchObject({
      total: 5,
      shots: [{ view: { kind: 'table', tableId: 'A' }, count: 3, caption: '3 名学生正在对局' }],
    })
  })

  it('does not promote bots, spectators, offline seats or a table between games', () => {
    for (const t of [{ ...table, playing: false }, { ...table, seats: table.seats.map(s => ({ ...s, online: false })) }]) {
      const result = summarize(buildScene(cls, { ...club, tables: [t] }), now)
      expect(result.shots.some(s => s.view.kind === 'table')).toBe(false)
    }
    const bots = { ...table, seats: table.seats.slice(1), spectators: [] }
    expect(summarize(buildScene(cls, { ...club, tables: [bots] }), now).shots).toEqual([])
  })
})
