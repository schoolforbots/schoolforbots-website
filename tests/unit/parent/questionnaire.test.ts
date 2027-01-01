import { describe, expect, it } from 'vitest'
import { MAX_CODE_POINTS, cleanText, measure, parseQuestionnaire, parseSaved, sameAnswers, textAnswer, type Questionnaire } from '../../../src/lib/parent/questionnaire'

const form = {
  version: 3,
  title: '家长问卷',
  intro: ['第一段', '第二段'],
  questions: [
    { id: 'one', type: 'single', required: true, title: '选一个', options: [{ id: 'a', label: '甲' }, { id: 'b', label: '乙' }] },
    { id: 'many', type: 'multi', required: false, title: '选几个', options: [{ id: 'x', label: '子' }, { id: 'y', label: '丑' }, { id: 'none', label: '没有', exclusive: true }] },
    { id: 'words', type: 'text', required: false, title: '写几句', maxChars: 500, hint: '随便写' },
  ],
}
const latest = { version: 3, submittedAt: '2026-12-20T04:00:00.000Z', answers: { one: 'a', many: ['y', 'x'], words: null } }
const sent = (more: object = {}) => ({ open: true, account: 'parent_1', form, latest: null, ...more })
const withQuestion = (i: number, change: object) => sent({ form: { ...form, questions: form.questions.map((q, j) => (j === i ? { ...q, ...change } : q)) } })

describe('what the school sends', () => {
  it('reads the questions as they are worded, and the answers handed in last in the order of the options', () => {
    const q = parseQuestionnaire(sent({ latest })) as Questionnaire
    expect(q.account).toBe('parent_1')
    expect(q.form.questions.map((x) => x.title)).toEqual(['选一个', '选几个', '写几句'])
    expect(q.form.questions[1]).toMatchObject({ type: 'multi', options: [{ exclusive: false }, { exclusive: false }, { exclusive: true }] })
    expect(q.form.questions[2]).toMatchObject({ hint: '随便写', maxChars: 500 })
    expect(q.latest!.answers).toEqual({ one: 'a', many: ['x', 'y'], words: null })
    expect(q.latest!.submittedAt.toISOString()).toBe(latest.submittedAt)
  })

  it('closed is closed, whatever else is there', () => {
    expect(parseQuestionnaire({ open: false })).toBe('closed')
    expect(parseQuestionnaire({ open: false, account: 'x', form: 'broken' })).toBe('closed')
  })

  it('leaves out the answers to another version of the questions', () => {
    expect((parseQuestionnaire(sent({ latest: { ...latest, version: 2, answers: { gone: 'z' } } })) as Questionnaire).latest).toBeNull()
  })

  it('takes fields it does not know, and shows the form all the same', () => {
    expect(parseQuestionnaire({ ...sent(), later: 1, form: { ...form, later: 2 } })).toMatchObject({ form: { version: 3 } })
  })

  it.each([
    ['nothing', null],
    ['no word of being open', { account: 'x', form }],
    ['no account', sent({ account: '' })],
    ['no questions', sent({ form: { ...form, questions: [] } })],
    ['no version', sent({ form: { ...form, version: '3' } })],
    ['a kind of question this page does not know', withQuestion(0, { type: 'stars' })],
    ['two questions with one id', withQuestion(1, { id: 'one' })],
    ['two options with one id', withQuestion(0, { options: [{ id: 'a', label: '甲' }, { id: 'a', label: '乙' }] })],
    ['a question without options', withQuestion(0, { options: [] })],
    ['a text without a limit', withQuestion(2, { maxChars: undefined })],
    ['an answer that is none of the options', sent({ latest: { ...latest, answers: { ...latest.answers, one: 'c' } } })],
    ['a time that is none', sent({ latest: { ...latest, submittedAt: 'yesterday' } })],
  ])('shows nothing by halves: %s', (_, body) => {
    expect(parseQuestionnaire(body)).toBeNull()
  })
})

describe('the same answers', () => {
  const a = { one: 'a', many: ['x', 'y'], words: '话' }
  it('whatever the order of the options or the questions', () => {
    expect(sameAnswers(a, { words: '话', many: ['y', 'x'], one: 'a' })).toBe(true)
  })
  it.each([[{ ...a, one: 'b' }], [{ ...a, many: ['x'] }], [{ ...a, words: '话 ' }], [{ ...a, words: null }]])('not with a change: %j', (b) => {
    expect(sameAnswers(a, b)).toBe(false)
  })
  it('read back from storage only as answers', () => {
    expect(parseSaved(a)).toEqual(a)
    for (const bad of [null, 'a', [], { one: 1 }, { many: ['x', 2] }]) expect(parseSaved(bad)).toBeNull()
  })
})

describe('the text answer', () => {
  it('keeps line ends as \\n, and leaves out what the school cannot keep', () => {
    expect(cleanText('一\r\n二\r三\n四')).toBe('一\n二\n三\n四')
    expect(cleanText('a\0b\uD83Dc\uDE00d😀')).toBe('abcd😀')
  })
  it('only spaces is no answer; otherwise whole', () => {
    expect(textAnswer(' \r\n\t　')).toBeNull()
    expect(textAnswer('  话\r\n')).toBe('  话\n')
  })
  it.each([
    ['500 字', '字'.repeat(500), 500, 0],
    ['501 字', '字'.repeat(501), 501, 1],
    ['499 字 and a line end from Windows', `${'字'.repeat(499)}\r\n`, 500, 0],
    ['500 字 and a line end', `${'字'.repeat(500)}\n`, 501, 1],
    ['a family, a flag and an accent, one each', '👨‍👩‍👧‍👦🇨🇳e\u0301', 3, 0],
    ['500 emoji of two units each', '😀'.repeat(500), 500, 0],
  ])('counts as a reader does: %s', (_, text, chars, over) => {
    expect(measure(text, 500)).toEqual({ chars, over, tooLong: false, guessed: false })
  })
  it('is too long by its code points, however few characters it looks', () => {
    const marks = (points: number) => `e${'\u0301'.repeat(points - 1)}`
    expect(measure(marks(MAX_CODE_POINTS), 500)).toMatchObject({ chars: 1, over: 0, tooLong: false })
    expect(measure(marks(MAX_CODE_POINTS + 1), 500)).toMatchObject({ chars: 1, over: 0, tooLong: true })
  })
  it('only guesses in a browser that cannot count characters', () => {
    expect(measure('👨‍👩‍👧‍👦', 5, null)).toEqual({ chars: 7, over: 2, tooLong: false, guessed: true })
  })
})
