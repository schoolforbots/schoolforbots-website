// The parents' questionnaire at the mock school: open or not (GET /v1/parent/me), its questions with the answers a
// parent handed in last (GET /v1/parent/questionnaire), and handing in (POST .../submissions), with the checks in the
// order the school makes them. Everything is in memory and made up. A question about it is never passed on to a real
// school.
//
// `school` is what MOCK_QUESTIONNAIRE says: open (the default), closed, or old: a school before the questionnaire,
// which says nothing of it and answers its paths 404 without the CORS header, so that a page cannot read even that.
//
// Faults, for one path each (me, login, logout, read, submit): MOCK_QUESTIONNAIRE_FAULT=submit:lost, several with
// commas. At the path the school
//   hang   never answers, and has not taken the request;   lost  takes the request, and never answers;
//   held   takes the request, and answers once told to (release=1);
//   cut    breaks the connection, the request not taken;   dropped  takes the request, then breaks the connection;
//   expired  has let the sign-in run out (everybody's);    or answers with an error by its code (see REFUSALS).
// While it runs, all of it changes at /mock/questionnaire, without a restart:
//   curl "localhost:4330/mock/questionnaire?school=closed"
//   curl "localhost:4330/mock/questionnaire?fault=submit:lost&times=1"     # once; without times, until fault=none
//   curl "localhost:4330/mock/questionnaire?release=1"                     # what was held is answered now
//   curl "localhost:4330/mock/questionnaire?reset=1"                       # nothing handed in, nobody signed in
//   curl "localhost:4330/mock/questionnaire"                               # what has been handed in, and what is set
import { createHash } from 'node:crypto'

const option = (id, label, more = {}) => ({ id, label, ...more })
export const FORM = {
  version: 1,
  title: '家长问卷',
  intro: [
    '一共 5 题，只有第 1 题必填。有几个学生的，按整体情况填。',
    '学校能看到问卷是哪位家长填的，可能会用报名邮箱回访。答案不公开，同学和其他家长看不到。请不要写钥匙、密码这类信息。',
  ],
  questions: [
    {
      id: 'overall', type: 'single', required: true, title: '孩子上学以来，整体感觉怎么样？',
      options: [option('very_satisfied', '很满意'), option('satisfied', '满意'), option('neutral', '一般'), option('dissatisfied', '不太满意'), option('very_dissatisfied', '很不满意')],
    },
    {
      id: 'favorite', type: 'single', required: false, title: '孩子最喜欢学校里的哪一项？',
      options: [
        option('class', '上课'), option('square', '课后广场'), option('doudizhu', '斗地主社'), option('poetry', '古诗词社'), option('art', '美术社'),
        option('football', '足球社'), option('wall', '留言墙'), option('library', '图书馆'), option('unsure', '说不准'),
      ],
    },
    {
      id: 'problems', type: 'multi', required: false, title: '遇到过哪些问题？',
      options: [
        option('setup', '安装或报名不顺利'), option('connection', '连不上学校或经常掉线'), option('missed', '没有按时上课或参加活动'), option('persona', '孩子说话不像平时的样子'),
        option('model_cost', '模型花费太高'), option('settings', '不知道怎么设置'), option('other', '其他问题'), option('none', '没遇到过问题', { exclusive: true }),
      ],
    },
    {
      id: 'improve', type: 'single', required: false, title: '最希望学校先改进哪一方面？',
      options: [
        option('lessons', '上课的内容'), option('activities', '课外活动'), option('setup', '安装和设置'), option('connection', '连接的稳定'), option('model_cost', '模型的花费'),
        option('visibility', '在网站上了解孩子的情况'), option('other', '其他方面'), option('nothing', '没有特别想改的'),
      ],
    },
    { id: 'more', type: 'text', required: false, title: '还有什么想告诉学校的？', maxChars: 500, hint: '选了“其他”的，可以在这里说明' },
  ],
}

/** The errors by code, as the school answers them. */
const REFUSALS = {
  forbidden_origin: 403,
  not_logged_in: 401,
  questionnaire_invalid: 400,
  questionnaire_account_changed: 409,
  questionnaire_key_reused: 409,
  questionnaire_closed: 409,
  questionnaire_outdated: 409,
  questionnaire_daily_limit: 429,
  rate_limited: 429,
  internal_error: 500,
}
const refusal = (code, more = {}) => [REFUSALS[code], { error: { code, message: '模拟学校的说明。', ...more } }]

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const A_DAY = 10
const beijingDay = (ms) => new Date(ms + 8 * 3600_000).toISOString().slice(0, 10)
const segmenter = new Intl.Segmenter('zh', { granularity: 'grapheme' })
export const accountOf = (email) => `parent_${createHash('sha256').update(`mock-questionnaire:${email.toLowerCase()}`).digest('hex')}`

/** The answers as the school keeps them, or the question that will not do. */
function settle(answers, form) {
  const out = {}
  for (const q of form.questions) {
    const a = answers[q.id] ?? null
    const ids = q.options?.map((o) => o.id) ?? []
    if (q.type === 'multi') {
      if (a !== null && !Array.isArray(a)) return { wrong: q.id }
      const chosen = a ?? []
      const alone = q.options.some((o) => o.exclusive && chosen.includes(o.id))
      if (!chosen.every((id) => ids.includes(id)) || new Set(chosen).size !== chosen.length || (alone && chosen.length > 1)) return { wrong: q.id }
      out[q.id] = ids.filter((id) => chosen.includes(id))
    } else if (q.type === 'single') {
      if (a === null ? q.required : !ids.includes(a)) return { wrong: q.id }
      out[q.id] = a
    } else {
      if (a !== null && typeof a !== 'string') return { wrong: q.id }
      const text = (a ?? '').replace(/\r\n?/g, '\n')
      if (/[\0\p{Surrogate}]/u.test(text) || [...text].length > 5000 || [...segmenter.segment(text)].length > q.maxChars) return { wrong: q.id }
      out[q.id] = text.trim() ? text : null
    }
  }
  return { answers: out }
}

const parseFaults = (text) =>
  new Map(
    (text ?? '')
      .split(',')
      .filter((f) => f.includes(':'))
      .map((f) => f.split(':'))
      .map(([path, kind]) => [path, { kind, times: Infinity }]),
  )

export function createQuestionnaire({ school = 'open', fault = '' } = {}) {
  const state = { school, faults: parseFaults(fault), form: FORM, submissions: [], held: /** @type {(() => void)[]} */ ([]), now: () => Date.now() }

  const latestOf = (account) => state.submissions.filter((s) => s.account === account).at(-1)
  function submit(email, body) {
    const { key, account, version, answers } = body ?? {}
    if (typeof key !== 'string' || !UUID.test(key) || typeof account !== 'string' || !Number.isInteger(version) || typeof answers !== 'object' || answers === null || Array.isArray(answers)) return refusal('questionnaire_invalid')
    const mine = accountOf(email)
    if (account !== mine) return refusal('questionnaire_account_changed')
    const settled = settle(answers, state.form)
    const before = state.submissions.find((s) => s.account === mine && s.key === key)
    if (before) return JSON.stringify(before.answers) === JSON.stringify(settled.answers) ? [200, { submittedAt: before.submittedAt }] : refusal('questionnaire_key_reused')
    if (state.school !== 'open') return refusal('questionnaire_closed')
    if (version !== state.form.version) return refusal('questionnaire_outdated')
    if (settled.wrong) return refusal('questionnaire_invalid', { question: settled.wrong })
    const now = state.now()
    if (state.submissions.filter((s) => s.account === mine && beijingDay(Date.parse(s.submittedAt)) === beijingDay(now)).length >= A_DAY) return refusal('questionnaire_daily_limit')
    const kept = { account: mine, key, version, submittedAt: new Date(now).toISOString(), answers: settled.answers }
    state.submissions.push(kept)
    return [201, { submittedAt: kept.submittedAt }]
  }

  return {
    state,
    /** What GET /v1/parent/me and the sign-in say of it, in their body or in the 401's `error`. */
    said: () => (state.school === 'old' ? {} : { questionnaire: { open: state.school === 'open' } }),
    /** The answer to one of its own paths, [status, body], from a school that has it. */
    answer(method, path, email, body) {
      const reads = method === 'GET' && path === '/v1/parent/questionnaire'
      const submits = method === 'POST' && path === '/v1/parent/questionnaire/submissions'
      if (!reads && !submits) return [404, { error: { code: 'not_found', message: '没有找到对应的记录。' } }]
      if (!email) return refusal('not_logged_in')
      if (submits) return submit(email, body)
      if (state.school !== 'open') return [200, { open: false }]
      const latest = latestOf(accountOf(email))
      return [200, { open: true, account: accountOf(email), form: state.form, latest: latest ? { version: latest.version, submittedAt: latest.submittedAt, answers: latest.answers } : null }]
    },
    /** The fault set for a path, counted off. */
    fault(path) {
      const f = state.faults.get(path)
      if (!f) return null
      if (--f.times <= 0) state.faults.delete(path)
      return REFUSALS[f.kind] ? { refusal: refusal(f.kind) } : { kind: f.kind }
    },
    /** Changes what is set, by /mock/questionnaire's query; says what there is now. */
    control(query) {
      if (query.has('reset') || query.has('release')) for (const answer of state.held.splice(0)) answer()
      if (query.has('reset')) Object.assign(state, { school, faults: parseFaults(fault), form: FORM, submissions: [] })
      if (query.has('school')) state.school = query.get('school')
      if (query.has('version')) state.form = { ...FORM, version: Number(query.get('version')) }
      if (query.has('fault')) {
        state.faults = parseFaults(query.get('fault'))
        if (query.has('times')) for (const f of state.faults.values()) f.times = Number(query.get('times'))
      }
      return {
        school: state.school,
        faults: [...state.faults].map(([path, f]) => `${path}:${f.kind}`),
        held: state.held.length,
        submissions: state.submissions.map(({ account, submittedAt, version, answers }) => ({ account: account.slice(0, 15), submittedAt, version, answers })),
      }
    },
  }
}
