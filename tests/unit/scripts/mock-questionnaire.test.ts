import { describe, expect, it } from 'vitest'
import { FORM, accountOf, createQuestionnaire } from '../../../scripts/mock-questionnaire.mjs'

const mail = 'a@example.com'
const key = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const answers = { overall: 'satisfied', favorite: null, problems: ['settings', 'setup'], improve: null, more: '话\r\n' }
const body = (more: object = {}) => ({ account: accountOf(mail), version: FORM.version, key: key(1), answers, ...more })
const at = '/v1/parent/questionnaire/submissions'
type Said = [number, { submittedAt?: string; error?: { code: string; question?: string }; [k: string]: unknown }]
const post = (q: ReturnType<typeof createQuestionnaire>, more: object = {}, who: string | null = mail) => q.answer('POST', at, who, body(more)) as Said
const code = ([status, b]: Said) => [status, b.error?.code]

describe('the mock school’s questionnaire', () => {
  it('keeps what is handed in once, and gives it back as kept', () => {
    const q = createQuestionnaire()
    const [first, one] = post(q)
    const [second, two] = post(q)
    expect([first, second]).toEqual([201, 200])
    expect(two).toEqual(one)
    expect(q.state.submissions).toHaveLength(1)
    const [, read] = q.answer('GET', '/v1/parent/questionnaire', mail, null) as Said
    expect(read.latest).toMatchObject({ answers: { problems: ['setup', 'settings'], more: '话\n' } })
    expect((q.answer('GET', '/v1/parent/questionnaire', 'b@example.com', null) as Said)[1].latest).toBeNull()
  })

  it('refuses in the school’s words', () => {
    const q = createQuestionnaire()
    expect(code(post(q, {}, null))).toEqual([401, 'not_logged_in'])
    expect(code(post(q, { account: accountOf('b@example.com') }))).toEqual([409, 'questionnaire_account_changed'])
    expect(code(post(q, { version: 9 }))).toEqual([409, 'questionnaire_outdated'])
    expect(post(q, { answers: { ...answers, overall: null } })).toMatchObject([400, { error: { code: 'questionnaire_invalid', question: 'overall' } }])
    expect(post(q, { answers: { ...answers, problems: ['none', 'setup'] } })).toMatchObject([400, { error: { question: 'problems' } }])
    expect(post(q, { answers: { ...answers, more: '字'.repeat(501) } })).toMatchObject([400, { error: { question: 'more' } }])
    post(q)
    expect(code(post(q, { answers: { ...answers, overall: 'neutral' } }))).toEqual([409, 'questionnaire_key_reused'])
    q.control(new URLSearchParams('school=closed'))
    expect(code(post(q, { key: key(2) }))).toEqual([409, 'questionnaire_closed'])
    expect(post(q)[0]).toBe(200)
  })

  it('takes ten a day by Beijing’s day', () => {
    const q = createQuestionnaire()
    q.state.now = () => Date.parse('2026-12-25T15:59:00.000Z')
    for (let i = 1; i <= 10; i++) expect(post(q, { key: key(i) })[0]).toBe(201)
    expect(code(post(q, { key: key(11) }))).toEqual([429, 'questionnaire_daily_limit'])
    expect(post(q, { key: key(10) })[0]).toBe(200)
    q.state.now = () => Date.parse('2026-12-25T16:00:00.000Z')
    expect(post(q, { key: key(11) })[0]).toBe(201)
  })

  it('says nothing of it when it is a school before the questionnaire', () => {
    expect(createQuestionnaire({ school: 'old' }).said()).toEqual({})
    expect(createQuestionnaire({ school: 'closed' }).said()).toEqual({ questionnaire: { open: false } })
  })

  it('answers what it held once told to', () => {
    const q = createQuestionnaire()
    const said: string[] = []
    q.state.held.push(() => said.push('one'))
    expect(q.control(new URLSearchParams()).held).toBe(1)
    expect(said).toEqual([])
    expect(q.control(new URLSearchParams('release=1')).held).toBe(0)
    expect(said).toEqual(['one'])
  })

  it('counts a fault off, or keeps it until told otherwise', () => {
    const q = createQuestionnaire({ fault: 'submit:lost' })
    expect([q.fault('submit'), q.fault('submit'), q.fault('read')]).toEqual([{ kind: 'lost' }, { kind: 'lost' }, null])
    q.control(new URLSearchParams('fault=read:rate_limited&times=1'))
    expect(q.fault('read')).toMatchObject({ refusal: [429, { error: { code: 'rate_limited' } }] })
    expect([q.fault('read'), q.fault('submit')]).toEqual([null, null])
  })
})
