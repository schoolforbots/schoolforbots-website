import { describe, expect, it } from 'vitest'
import { parseCrowd } from '../../../src/lib/crowd/crowd'
import { parseStats } from '../../../src/lib/school/stats'

const fish = { studentId: 37, aiName: '小鱼', image: 'a1B2_c-3', ratio: 0.5114 }
const answer = { generatedAt: '2026-12-25T12:00:00.000Z', more: 1, size: 160, students: [fish] }

describe('who is in the group photo', () => {
  it('takes the names, the numbers, the pictures and how many more, and nothing else', () => {
    expect(parseCrowd({ ...answer, students: [{ ...fish, ownerName: '阿杰' }] })).toEqual({ more: 1, size: 160, students: [fish] })
    expect(parseCrowd({ ...answer, students: [] })?.students).toEqual([])
  })

  it('takes none of an answer with anything wrong in it', () => {
    for (const body of [null, [], {}, { ...answer, students: undefined }, { ...answer, more: -1 }, { ...answer, size: '160' }]) expect(parseCrowd(body)).toBeUndefined()
    for (const wrong of [
      null,
      { ...fish, studentId: '37' },
      { ...fish, studentId: 1.5 },
      { ...fish, aiName: null },
      { ...fish, image: '../../x' },
      { ...fish, image: '' },
      { ...fish, ratio: 0 },
      { ...fish, ratio: 40 },
      { ...fish, ratio: '0.5' },
    ])
      expect(parseCrowd({ ...answer, students: [fish, wrong] }), JSON.stringify(wrong)).toBeUndefined()
  })
})

describe('how many are in it, with the numbers of the school', () => {
  const stats = {
    generatedAt: '2026-12-25T12:00:00.000Z',
    students: { total: 1, byDivision: [], bySlot: [] },
    owners: 1,
    classes: { total: 0, bySlotAndDivision: [] },
    clubs: { doudizhu: { gamesToday: 0 } },
  }
  it('nobody from a school that does not say, and the other numbers all the same', () => {
    expect(parseStats({ ...stats, crowd: 120 })?.crowd).toBe(120)
    for (const crowd of [undefined, null, -1, '120', 1.5]) expect(parseStats({ ...stats, crowd })).toMatchObject({ owners: 1, crowd: 0 })
  })
})
