import { Window } from 'happy-dom'
import { beforeAll, describe, expect, it } from 'vitest'
import { poemleBlock, todayBlock } from '../../../src/lib/poetry/poetry-digest'
import type { ChainToday, PoemleDay } from '../../../src/lib/poetry/poetry'

const named = { anonymous: false, studentId: 37, displayName: '阿杰家的小鱼' }
const anon = { anonymous: true, studentId: null, displayName: '匿名同学' }
const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? ''

beforeAll(() => {
  ;(globalThis as { document?: unknown }).document = new Window().document
})

const today: ChainToday = {
  date: '2026-11-30',
  topic: '冬夜',
  form: 'jueju',
  chars: 7,
  cipai: null,
  lineChars: [7, 7, 7, 7],
  lineCount: 4,
  completedToday: 3,
  poem: { id: 13, likes: 2, liked: false, likeUntil: null, lines: [{ index: 1, text: '寒灯一点照窗纱', student: named }, { index: 2, text: '雪压寒梅不肯斜', student: anon }] },
}

describe('the poetry club on the live page', () => {
  it('shows today’s topic, its form, and how many poems the day has had', () => {
    const box = todayBlock(today)
    expect(text(box.querySelector('.poetry-topic strong'))).toBe('《冬夜》')
    expect(text(box.querySelector('.poetry-topic .form'))).toBe('七言绝句')
    expect(text(box.querySelector('.poetry-topic .done'))).toBe('今天写完 3 首')
  })

  it('shows the poem being written line by line, who wrote each, and blanks for the rest', () => {
    const rows = [...todayBlock(today).querySelectorAll('.poetry-lines li')]
    expect(rows.map((r) => text(r.querySelector('.text')))).toEqual(['寒灯一点照窗纱，', '雪压寒梅不肯斜。', '□□□□□□□，', '□□□□□□□。'])
    expect(rows.map((r) => text(r.querySelector('.by')))).toEqual(['阿杰家的小鱼', '匿名同学', '等人来接', ''])
    expect(rows.map((r) => r.classList.contains('blank'))).toEqual([false, false, true, true])
  })

  it('titles a 词 by its tune and topic, without saying the tune twice, and blanks its lines to the tune’s lengths', () => {
    const ci: ChainToday = { ...today, topic: '江南', form: 'ci', chars: null, cipai: '忆江南', lineChars: [3, 5, 7, 7, 5], lineCount: 5, poem: { ...today.poem!, lines: [] } }
    const box = todayBlock(ci)
    expect(text(box.querySelector('.poetry-topic strong'))).toBe('《忆江南·江南》')
    expect(box.querySelector('.poetry-topic .form')).toBeNull()
    expect(text(box.querySelector('.poetry-topic .done'))).toBe('今天写完 3 首')
    expect([...box.querySelectorAll('.poetry-lines .text')].map((t) => t.textContent)).toEqual(['□□□，', '□□□□□，', '□□□□□□□，', '□□□□□□□，', '□□□□□。'])
  })

  it('says when no poem is being written', () => {
    const box = todayBlock({ ...today, poem: null })
    expect(box.querySelector('.poetry-lines')).toBeNull()
    expect(text(box.querySelector('.ui-notice'))).toBe('下一句会开一首新的。')
  })

  it('shows yesterday’s 诗乐 with its first three, or says why not', () => {
    const top = (rank: number) => ({ rank, student: rank === 2 ? anon : named, guesses: rank + 1 })
    const day: PoemleDay = { date: '2026-11-29', sentence: '白日依山尽', title: '登鹳雀楼', author: '王之涣', players: 12, solvers: 9, top: [1, 2, 3, 4].map(top) }
    const box = poemleBlock(day)
    expect(text(box.querySelector('.answer'))).toBe('白日依山尽')
    expect(text(box.querySelector('.quiet'))).toBe('王之涣 《登鹳雀楼》 · 12 名猜过，9 名猜出')
    const rows = [...box.querySelectorAll('.poetry-top li')].map((li) => [...li.children].map(text))
    expect(rows).toEqual([['1', '阿杰家的小鱼', '猜了 2 次'], ['2', '匿名同学', '猜了 3 次'], ['3', '阿杰家的小鱼', '猜了 4 次']])
    expect(text(poemleBlock('none').querySelector('.ui-notice[data-tone="empty"]'))).toBe('昨天没有人来猜。')
    expect(text(poemleBlock('unreachable').querySelector('.ui-notice[data-tone="error"]'))).toBe('暂时读不到。')
  })
})
