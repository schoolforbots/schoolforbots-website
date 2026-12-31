// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { likeButton, poemCard } from '../../../src/lib/poetry/poetry-mount'
import { parsePoemPage, type Poem } from '../../../src/lib/poetry/poetry'

/*
 * A poem of a day gone by that students added to later (`madeUpOn` on a line): each such line says when, the poem says
 * the day it was finished, and its likes run from that day. All in Beijing time, wherever the visitor is.
 */
const named = { anonymous: false, studentId: 37, displayName: '阿杰家的小鱼 #0037' }
const anon = { anonymous: true, studentId: null, displayName: '匿名同学' }
const gone = { anonymous: true, studentId: null, displayName: '已离校的同学' }
const WORDS = ['寒灯一点照窗纱', '雪压寒梅不肯斜', '夜半钟声惊客梦', '一窗明月落谁家']
// 10:00 on 24 December 2026 in Beijing.
const now = new Date('2026-12-24T02:00:00Z')

/** A 绝句 of `date` as the school sends it, a line for each of `days` (`madeUpOn`; undefined: the field is not there). */
function sent(date: string, days: unknown[], over: Record<string, unknown> = {}, writers: unknown[] = [named]) {
  const lines = days.map((madeUpOn, i) => ({ index: i + 1, text: WORDS[i], student: writers[i % writers.length], writtenAt: `${date}T05:00:00.000Z`, ...(madeUpOn === undefined ? {} : { madeUpOn }) }))
  return { id: 12, date, topic: '冬夜', chars: 7, form: 'jueju', lines, status: days.length < 4 ? 'abandoned' : 'completed', completedAt: null, likes: 3, liked: false, likeUntil: null, ...over }
}
const read = (poem: unknown): Poem => parsePoemPage({ poems: [poem], nextBefore: null })!.poems[0]
const card = (poem: unknown, at = now) => poemCard(read(poem), null, undefined, at)
const marks = (c: HTMLElement) => [...c.querySelectorAll('.lines li')].map((li) => li.querySelector('.made-up')?.textContent ?? null)
const meta = (c: HTMLElement) => c.querySelector('.poem-meta')?.textContent

describe('a line added on a later day', () => {
  it('says which day, with the year when it is another than now; one of the day itself says nothing', () => {
    expect(marks(card(sent('2026-12-01', [null, null, '2026-12-23'])))).toEqual([null, null, '补写于12月23日', null])
    expect(marks(card(sent('2025-12-30', [null, '2025-12-31', '2026-01-02'])))).toEqual([null, '补写于2025年12月31日', '补写于1月2日', null])
    // 00:30 on 1 January in Beijing, still December in London: the year is the school's.
    expect(marks(card(sent('2026-12-30', [null, '2026-12-31', '2027-01-01']), new Date('2026-12-31T16:30:00Z')))).toEqual([null, '补写于2026年12月31日', '补写于1月1日', null])
  })

  it('without the field, or with one that is no day, is as any other line, and the poem is still read', () => {
    const bad = [undefined, null, '', '2026-12-3', '2026-02-30', '2026-13-01', '2026-12-23T00:00:00Z', 20261223, true, {}]
    for (const madeUpOn of bad) expect(marks(card(sent('2026-12-01', [madeUpOn])))[0], String(madeUpOn)).toBeNull()
  })

  it('has the mark right after the name and number, in one group; the names are shown as ever', () => {
    const c = card(sent('2026-12-01', [null, '2026-12-22', '2026-12-23', '2026-12-23'], {}, [named, named, anon, gone]))
    const by = [...c.querySelectorAll('.lines .by')]
    expect(by.map((b) => b.querySelector('.ui-student-name')?.getAttribute('title'))).toEqual(['阿杰家的小鱼 #0037', '阿杰家的小鱼 #0037', '匿名同学', '已离校的同学'])
    expect(by.map((b) => b.querySelectorAll('.ui-student-name__number').length)).toEqual([1, 1, 0, 0])
    expect(by.map((b) => b.lastElementChild?.classList.contains('made-up'))).toEqual([false, true, true, true])
    expect(by[1].firstElementChild?.classList.contains('ui-student-name')).toBe(true)
  })
})

describe('when a poem was finished', () => {
  it('on its own day: the time alone, as it was', () => {
    expect(meta(card(sent('2026-12-23', [null, null, null, null], { completedAt: '2026-12-23T14:05:00.000Z' })))).toBe('22:05 写完')
    // 00:05 on the 23rd in Beijing, the 22nd in UTC.
    expect(meta(card(sent('2026-12-23', [null, null, null, null], { completedAt: '2026-12-22T16:05:00.000Z' })))).toBe('00:05 写完')
  })

  it('on a later day: the day and the time, with the year when it is another than now', () => {
    const whole = (date: string, completedAt: string) => meta(card(sent(date, [null, null, '2026-12-23', '2026-12-23'], { completedAt })))
    expect(whole('2026-12-01', '2026-12-23T14:05:00.000Z')).toBe('12月23日 22:05 写完')
    expect(whole('2025-12-30', '2025-12-31T14:05:00.000Z')).toBe('2025年12月31日 22:05 写完')
    expect(whole('2025-12-30', '2026-01-02T01:00:00.000Z')).toBe('1月2日 09:00 写完')
    // Five past midnight, the day after its own.
    expect(whole('2026-12-22', '2026-12-22T16:05:00.000Z')).toBe('12月23日 00:05 写完')
  })

  it('a poem only added to is still not finished: where it stopped, and blanks for the rest', () => {
    const c = card(sent('2026-12-01', [null, null, '2026-12-23']))
    expect(meta(c)).toBe('没写完 · 停在第 3 句，共 4 句')
    expect(c.classList.contains('abandoned')).toBe(true)
    expect(c.querySelectorAll('.lines .blank')).toHaveLength(1)
    const done = card(sent('2026-12-01', [null, null, '2026-12-22', '2026-12-23'], { completedAt: '2026-12-23T14:05:00.000Z' }))
    expect(done.classList.contains('abandoned')).toBe(false)
    expect(done.querySelectorAll('.lines .blank')).toHaveLength(0)
  })

  it('a school that sends none of the new fields: the page as before', () => {
    const { status: _status, ...old } = sent('2026-12-22', [undefined, undefined, undefined, undefined], { completedAt: '2026-12-22T14:05:00.000Z' })
    const c = card(old)
    expect(marks(c)).toEqual([null, null, null, null])
    expect(meta(c)).toBe('22:05 写完')
  })
})

describe('until when a poem can be liked', () => {
  it('is what the school says (likeUntil), not the day of the poem; past it the button is greyed and says from when it counts', () => {
    // Finished on the 23rd: the last moment is the end of the 25th in Beijing.
    const poem = read(sent('2026-12-01', [null, null, null, '2026-12-23'], { completedAt: '2026-12-23T14:05:00.000Z', liked: true, likeUntil: '2026-12-25T16:00:00.000Z' }))
    const button = (at: string) => likeButton(poem, { signedIn: true, canSignIn: true }, new Date(at))!.querySelector<HTMLButtonElement>('button.like')!
    expect(button('2026-12-25T15:59:59.000Z').disabled).toBe(false)
    const closed = button('2026-12-25T16:00:00.000Z')
    expect(closed.disabled).toBe(true)
    expect(closed.title).toBe('这首诗的 3 天点赞期已过，不能再点赞或取消赞。已有的赞会保留。')
    const unknown = likeButton({ ...poem, likeUntil: null }, { signedIn: true, canSignIn: true })!.querySelector<HTMLButtonElement>('button.like')!
    expect(unknown.disabled).toBe(true)
    expect(unknown.title).toContain('无法确认')
    // One liked before stays liked.
    expect(closed.getAttribute('aria-pressed')).toBe('true')
  })
})
