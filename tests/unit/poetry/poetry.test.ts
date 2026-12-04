import { describe, expect, it } from 'vitest'
import { addDays, chainTitle, dayLabel, formName, parseChainToday, parsePoemleDay, parsePoemPage, punctuate, readDayPoems, readPoemleDay, schoolDay } from '../../../src/lib/poetry/poetry'

const named = { anonymous: false, studentId: 37, displayName: '阿杰家的小鱼 #0037' }
const anon = { anonymous: true, studentId: null, displayName: '匿名同学' }
const line = (index: number, text: string, student: unknown = named) => ({ index, text, student, writtenAt: '2026-11-30T05:00:00.000Z' })
const poem = { id: 12, date: '2026-11-30', topic: '冬夜', chars: 7, form: 'jueju', lines: [line(2, '雪压寒梅不肯斜', anon), line(1, '寒灯一点照窗纱')], completedAt: '2026-11-30T06:00:00.000Z' }

describe('the poetry club, as the school sends it', () => {
  it('reads a day of 诗乐, and refuses one it cannot read', () => {
    const day = { date: '2026-11-29', sentence: '白日依山尽，黄河入海流', title: '登鹳雀楼', author: '王之涣', players: 12, solvers: 9, top: [{ rank: 1, student: named, guesses: 3, solvedAt: '…' }] }
    expect(parsePoemleDay(day)?.top[0]).toEqual({ rank: 1, student: named, guesses: 3 })
    expect(parsePoemleDay({ ...day, top: [{ rank: 1, student: { anonymous: false }, guesses: 3 }] })).toBeUndefined()
    expect(parsePoemleDay({ ...day, players: -1 })).toBeUndefined()
  })

  it('reads finished poems, their lines in order, never a number for one anonymous', () => {
    const page = parsePoemPage({ poems: [poem], nextBefore: 11 })!
    expect(page.poems[0].lines.map((l) => l.text)).toEqual(['寒灯一点照窗纱', '雪压寒梅不肯斜'])
    expect(parsePoemPage({ poems: [{ ...poem, lines: [line(1, 'x', { ...anon, studentId: 5 })] }], nextBefore: null })!.poems[0].lines[0].student.studentId).toBeNull()
    expect(parsePoemPage({ poems: [{ ...poem, form: 'ci' }], nextBefore: null })).toBeUndefined()
  })

  it('reads today’s topic, with or without a poem being written', () => {
    const today = { date: '2026-11-30', topic: '冬夜', chars: 7, form: 'jueju', lineCount: 4, poem: { id: 13, lines: [line(1, '寒灯一点照窗纱')] }, nextIndex: 2, completedToday: 3 }
    expect(parseChainToday(today)?.poem?.lines).toHaveLength(1)
    expect(parseChainToday({ ...today, poem: null, nextIndex: 1 })?.poem).toBeNull()
    expect(parseChainToday({ ...today, lineCount: 'four' })).toBeUndefined()
  })

  it('reads a 词: its tune and the length of each line, as many lines as it has', () => {
    const ci = { ...poem, form: 'ci', chars: null, cipai: '忆江南', lineChars: [3, 5, 7, 7, 5] }
    expect(parsePoemPage({ poems: [ci], nextBefore: null })!.poems[0]).toMatchObject({ form: 'ci', chars: null, cipai: '忆江南', lineChars: [3, 5, 7, 7, 5] })
    // A 词 with no tune, or no lengths, cannot be drawn.
    expect(parsePoemPage({ poems: [{ ...ci, cipai: null }], nextBefore: null })).toBeUndefined()
    expect(parsePoemPage({ poems: [{ ...ci, lineChars: undefined }], nextBefore: null })).toBeUndefined()
    expect(parsePoemPage({ poems: [{ ...ci, lineChars: [3, 0] }], nextBefore: null })).toBeUndefined()
    // A poem from a school before 词: its lines' lengths from its characters a line and its form.
    expect(parsePoemPage({ poems: [poem], nextBefore: null })!.poems[0]).toMatchObject({ cipai: null, lineChars: [7, 7, 7, 7] })
    const today = parseChainToday({ date: '2026-12-01', topic: '春', form: 'ci', chars: null, cipai: '忆江南', lineChars: [3, 5, 7, 7, 5], lineCount: 5, poem: null, nextIndex: 1, completedToday: 0 })
    expect(today).toMatchObject({ cipai: '忆江南', lineCount: 5 })
  })

  it('tells a poem the day ended on before it was finished, which has no time of finishing', () => {
    const half = { ...poem, status: 'abandoned', lines: [line(1, '寒灯一点照窗纱')], completedAt: null }
    expect(parsePoemPage({ poems: [half], nextBefore: null })!.poems[0]).toMatchObject({ status: 'abandoned', completedAt: null })
    // A school from before the field: finished.
    expect(parsePoemPage({ poems: [poem], nextBefore: null })!.poems[0].status).toBe('completed')
  })

  it('keeps when a poem was finished', () => {
    expect(parsePoemPage({ poems: [poem], nextBefore: null })!.poems[0].completedAt).toBe('2026-11-30T06:00:00.000Z')
    expect(parsePoemPage({ poems: [{ ...poem, completedAt: undefined }], nextBefore: null })!.poems[0].completedAt).toBeNull()
  })

  it('reads every page of a day, and says when there are still more', async () => {
    const pages: Record<string, unknown> = {
      '': { poems: [{ ...poem, id: 3 }], nextBefore: 3 },
      '3': { poems: [{ ...poem, id: 2 }], nextBefore: 2 },
      '2': { poems: [{ ...poem, id: 1 }], nextBefore: null },
    }
    const fetch = (async (url: RequestInfo | URL) => new Response(JSON.stringify(pages[new URL(String(url)).searchParams.get('before') ?? '']))) as typeof globalThis.fetch
    const src = { api: 'https://api.test', timeoutMs: 1000, fetch }
    const all = await readDayPoems(src, '2026-11-30')
    expect(all !== 'unreachable' && [all.poems.map((p) => p.id), all.more]).toEqual([[3, 2, 1], null])
    const two = await readDayPoems(src, '2026-11-30', 2)
    expect(two !== 'unreachable' && [two.poems.map((p) => p.id), two.more]).toEqual([[3, 2], 2])
  })

  it('tells a day no one played from one it cannot read', async () => {
    const src = (status: number) => ({ api: 'https://api.test', timeoutMs: 1000, fetch: (async () => new Response('{}', { status })) as typeof fetch })
    expect(await readPoemleDay(src(404), '2026-11-29')).toBe('none')
    expect(await readPoemleDay(src(429), '2026-11-29')).toBe('unreachable')
    expect(await readPoemleDay(src(200), '2026-11-29')).toBe('unreachable')
  })
})

describe('days and lines', () => {
  it('counts days in Beijing time', () => {
    // 23:30 on the 29th in UTC is the 30th in Beijing.
    expect(schoolDay(new Date('2026-11-29T23:30:00Z'))).toBe('2026-11-30')
    expect(addDays('2026-12-01', -1)).toBe('2026-11-30')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(dayLabel('2026-11-30', '2026-11-30')).toBe('今天 · 11月30日 周一')
    expect(dayLabel('2026-11-29', '2026-11-30')).toBe('昨天 · 11月29日 周日')
    expect(dayLabel('2025-12-31', '2026-11-30')).toBe('2025年12月31日 周三')
  })

  it('writes a poem’s form and its punctuation', () => {
    expect(formName({ chars: 7, form: 'jueju', cipai: null })).toBe('七言绝句')
    expect(formName({ chars: 5, form: 'lvshi', cipai: null })).toBe('五言律诗')
    expect([1, 2, 3, 4].map((index) => punctuate({ index, text: '春' }))).toEqual(['春，', '春。', '春，', '春。'])
    // A 词: by its tune; a comma after each line but the last.
    expect(formName({ chars: null, form: 'ci', cipai: '忆江南' })).toBe('忆江南')
    const ci = { form: 'ci' as const, lineChars: [3, 5, 7, 7, 5] }
    expect([1, 2, 3, 4, 5].map((index) => punctuate({ index, text: '春' }, ci))).toEqual(['春，', '春，', '春，', '春，', '春。'])
  })

  it('titles a chain poem: a poem by its topic, a 词 by its tune and topic', () => {
    expect(chainTitle({ topic: '春雨', form: 'jueju', cipai: null })).toBe('《春雨》')
    expect(chainTitle({ topic: '春雨', form: 'lvshi', cipai: null })).toBe('《春雨》')
    expect(chainTitle({ topic: '江南', form: 'ci', cipai: '忆江南' })).toBe('《忆江南·江南》')
    // A 词 without its tune (not one the school sends): the topic alone.
    expect(chainTitle({ topic: '江南', form: 'ci', cipai: null })).toBe('《江南》')
  })
})
