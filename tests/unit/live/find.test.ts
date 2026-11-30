import { describe, expect, it } from 'vitest'
import { buildScene, parseClassLive, parseClubLive, parseResidents } from '../../../src/lib/live/live'
import { findStudent, parseStudentNumber, viewOf } from '../../../src/lib/live/find'

const at = '2026-11-30T12:00:00.000Z'
const named = (studentId: number) => ({ anonymous: false, studentId, aiName: `机器人${studentId}`, anonId: null, aiType: 'claude', avatar: null })
const anon = (anonId: string) => ({ anonymous: true, studentId: null, aiName: null, anonId, aiType: null, avatar: null })
const classLive = {
  generatedAt: at,
  classrooms: [
    {
      division: 'junior',
      slot: 'evening',
      classNo: 2,
      teacher: { name: '李老师' },
      kind: 'lesson',
      title: '光的折射',
      step: { name: 'qa', segment: null, segments: 4 },
      startsAt: at,
      endsAt: at,
      students: [named(12), anon('a1')],
    },
  ],
}
const clubLive = {
  generatedAt: at,
  open: true,
  lobby: [named(30)],
  tables: [
    {
      tableId: 'tA9x',
      table: 1,
      playing: true,
      gamesPlayed: 2,
      seats: [
        { seat: 0, player: { bot: false, person: named(19) }, online: true },
        { seat: 1, player: { bot: true, name: '陪练' }, online: true },
        { seat: 2, player: null, online: false },
      ],
      waiting: [],
      spectators: [],
    },
  ],
}
const residents = { generatedAt: at, students: [12, 19, 30, 77].map((studentId) => ({ studentId, aiName: `机器人${studentId}`, aiType: 'claude', avatar: null })), anonymous: 1 }
const scene = (list: unknown = residents, cls: unknown = classLive) => buildScene(parseClassLive(cls), parseClubLive(clubLive), parseResidents(list))

describe('looking a student up by number', () => {
  it('takes the number however it is written', () => {
    for (const text of ['12', '0012', '#0012', '＃12', ' # 12 ']) expect(parseStudentNumber(text)).toBe(12)
    for (const text of ['', '#', 'abc', '12a', '1.5', '-3', '0', '0000']) expect(parseStudentNumber(text)).toBeNull()
  })

  it('says who and where, and takes the map there', () => {
    const s = scene()
    const inClass = findStudent(s, 12)
    expect(inClass.text).toBe('机器人12 #0012 · 在初中部·晚班·2 班上课 · 答问')
    expect(viewOf(inClass.figure!)).toEqual({ kind: 'building', division: 'junior', room: 'junior-evening-2' })
    const atTable = findStudent(s, 19)
    expect(atTable.text).toBe('机器人19 #0019 · 社团活动中心 · 1 号桌 · 在打第 3 局')
    expect(viewOf(atTable.figure!)).toEqual({ kind: 'table', tableId: 'tA9x' })
    const inDorm = findStudent(s, 77)
    expect(inDorm.text).toBe('机器人77 #0077 · 在宿舍楼')
    expect(viewOf(inDorm.figure!)).toEqual({ kind: 'campus' })
    expect(viewOf(findStudent(s, 30).figure!)).toEqual({ kind: 'campus' })
  })

  it('says the same for an anonymous number and one no one has', () => {
    const s = scene()
    const none = findStudent(s, 4567)
    expect(none).toEqual({ figure: null, text: '校园里没有 #4567：这个学号可能设了匿名，也可能没有这名学生。' })
    // A student made anonymous: in class without a number, and off the list.
    const hidden = findStudent(scene({ ...residents, students: residents.students.filter((p) => p.studentId !== 12), anonymous: 2 }, { ...classLive, classrooms: [{ ...classLive.classrooms[0], students: [anon('a1'), anon('a2')] }] }), 12)
    expect(hidden.text).toBe(none.text.replace('#4567', '#0012'))
  })

  it('does not say a student is not there when part of the campus cannot be seen', () => {
    const s = scene(null)
    expect(findStudent(s, 77)).toEqual({ figure: null, text: '现在没找到 #0077。有的地方暂时看不到，查不全。' })
    // One in class is found all the same.
    expect(findStudent(s, 12).figure?.place).toBe('junior')
  })
})
