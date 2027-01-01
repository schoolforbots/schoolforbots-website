import { describe, expect, it } from 'vitest'
import { createPortraits } from '../../../scripts/mock-portraits.mjs'
import { bad, edge, good, turned } from '../../browser/portrait-images.mjs'

const mail = 'a@example.com'
const key = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
type Said = [number, { id?: number; error?: { code: string; reason?: string } }?]
const school = (o: object = {}) => {
  const p = createPortraits({ children: () => [{ studentId: 12, displayName: '阿杰家的豆豆' }, { studentId: 37, displayName: '阿杰家的小鱼' }], ...o })
  return {
    p,
    hand: async (n: number, file: Buffer, id = 12, agreed = true) => (await p.submit(mail, id, key(n), agreed, file)) as Said,
    set: (q: string) => p.control(new URLSearchParams(q)),
    one: (id = 12) => p.list(mail).students.find((s) => s.studentId === id)!,
  }
}
const code = ([status, b]: Said) => [status, b?.error?.code]

describe('the mock school’s pictures', () => {
  it('refuses each picture for its own reason, and takes those just good enough', async () => {
    const { hand, p } = school()
    for (const [name, , file, reason] of await bad()) if (reason !== 'size') expect(await hand(1, file), name).toMatchObject([422, { error: { reason } }])
    for (const [i, [name, , file]] of (await edge()).entries()) expect((await hand(i + 1, file))[0], name).toBe(201)
    for (const [i, [name, , file]] of (await turned()).slice(0, 5).entries()) expect((await hand(i + 1, file, 37))[0], name).toBe(201)
    expect(p.state.pictures.filter((x) => x.is === 'waiting')).toHaveLength(2)
  }, 30_000)

  it('counts a try made again once, and the same file by what it is the same as', async () => {
    const { hand, set, one } = school()
    const [a, b] = [await good(1), await good(2)]
    expect(await hand(1, a)).toEqual([201, { id: 1 }])
    expect(await hand(1, a)).toEqual([200, { id: 1 }])
    expect(await hand(2, a)).toEqual([200, { id: 1 }])
    expect(code(await hand(1, b))).toEqual([409, 'portrait_key_reused'])
    set('approve=1')
    expect(await hand(3, a)).toEqual([200, { id: 1 }])
    expect((await hand(4, b))[0]).toBe(201)
    // As the one shown, but another waits: a new one, in its place.
    expect(await hand(5, a)).toEqual([201, { id: 3 }])
    expect(one()).toMatchObject({ left: 2, waiting: { id: 3 }, shown: { id: 1 } })
  })

  it('a key used before finds its picture even when it is gone', async () => {
    const { hand, p, one } = school()
    await hand(1, await good())
    expect(p.takeBack(mail, 1)).toEqual([204])
    expect(await hand(1, await good())).toEqual([200, { id: 1 }])
    expect(one()).toMatchObject({ waiting: null, ended: [{ id: 1, result: 'withdrawn' }] })
    expect((await hand(2, await good()))[0]).toBe(201)
    expect(code(p.takeBack(mail, 1) as Said)).toEqual([409, 'portrait_changed'])
    expect(code(p.takeBack('b@example.com', 2) as Said)).toEqual([409, 'portrait_changed'])
  })

  it('takes five a day by Beijing’s day, and only while open and agreed to', async () => {
    const { hand, p, set } = school()
    p.state.now = () => Date.parse('2026-12-25T15:59:00.000Z')
    for (let i = 1; i <= 5; i++) expect((await hand(i, await good(i)))[0]).toBe(201)
    expect(code(await hand(6, await good(6)))).toEqual([429, 'portrait_daily_limit'])
    expect((await hand(5, await good(5)))[0]).toBe(200)
    expect((await hand(7, await good(7), 37))[0]).toBe(201)
    p.state.now = () => Date.parse('2026-12-25T16:00:00.000Z')
    expect(code(await hand(6, await good(6), 12, false))).toEqual([400, 'portrait_agree'])
    expect(code(await hand(6, await good(6), 99))).toEqual([409, 'portrait_student'])
    expect((await hand(6, await good(6)))[0]).toBe(201)
    set('school=closed')
    expect(code(await hand(8, await good(8)))).toEqual([409, 'portrait_closed'])
    expect((await hand(6, await good(6)))[0]).toBe(200)
  })

  it('tells what ended until the next one is handed in', async () => {
    const { hand, set, one, p } = school()
    await hand(1, await good(1))
    set('approve=1')
    await hand(2, await good(2))
    set('reject=2&reason=not_cut_out')
    set('remove=1&reason=other&note=x')
    expect(one().ended.map((e) => [e.id, e.result, e.reason, e.note])).toEqual([[1, 'removed', 'other', 'x'], [2, 'rejected', 'not_cut_out', null]])
    expect(p.said(mail)).toEqual({ portraits: { open: true, kept: false } })
    p.state.later = 1
    await hand(3, await good(3))
    expect(one().ended).toEqual([])
    expect(p.said(mail)).toEqual({ portraits: { open: true, kept: true } })
  })

  it('says nothing of them when it is a school before them', () => {
    expect(school({ school: 'old' }).p.said(mail)).toEqual({})
    expect(school({ school: 'closed' }).p.said(null)).toEqual({ portraits: { open: false } })
  })
})
