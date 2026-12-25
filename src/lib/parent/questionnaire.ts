// The parents' questionnaire: what the school sends (GET /v1/parent/questionnaire) and what a parent answers. The words
// of the questions are the school's alone; a form this page cannot show whole is not shown at all.

export interface Option {
  id: string
  label: string
  /** Not together with any other option ("没遇到过问题"). */
  exclusive: boolean
}
interface Asked {
  id: string
  required: boolean
  title: string
  hint: string | null
}
export type Question =
  | (Asked & { type: 'single' | 'multi'; options: Option[] })
  | (Asked & { type: 'text'; maxChars: number })

export interface Form {
  version: number
  title: string
  intro: string[]
  questions: Question[]
}

/** By question: an option's id, several (in the form's order), the text, or null for not answered. */
export type Answers = Record<string, string | string[] | null>

export interface Questionnaire {
  account: string
  form: Form
  /** What this parent handed in last, when it was to these questions. */
  latest: { submittedAt: Date; answers: Answers } | null
}

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''
const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) > 0
const unique = (ids: string[]) => new Set(ids).size === ids.length

function parseOption(v: unknown): Option | null {
  if (!isObj(v) || !isText(v.id) || !isText(v.label)) return null
  return { id: v.id, label: v.label, exclusive: v.exclusive === true }
}

function parseQuestion(v: unknown): Question | null {
  if (!isObj(v) || !isText(v.id) || !isText(v.title) || typeof v.required !== 'boolean') return null
  const asked = { id: v.id, required: v.required, title: v.title, hint: isText(v.hint) ? v.hint : null }
  if (v.type === 'text') return isCount(v.maxChars) ? { ...asked, type: 'text', maxChars: v.maxChars } : null
  if (v.type !== 'single' && v.type !== 'multi') return null
  if (!Array.isArray(v.options) || !v.options.length) return null
  const options = v.options.map(parseOption)
  if (options.some((o) => o === null) || !unique((options as Option[]).map((o) => o.id))) return null
  return { ...asked, type: v.type, options: options as Option[] }
}

function parseForm(v: unknown): Form | null {
  if (!isObj(v) || !isCount(v.version) || !isText(v.title)) return null
  if (!Array.isArray(v.intro) || !v.intro.every(isText)) return null
  if (!Array.isArray(v.questions) || !v.questions.length) return null
  const questions = v.questions.map(parseQuestion)
  if (questions.some((q) => q === null) || !unique((questions as Question[]).map((q) => q.id))) return null
  return { version: v.version, title: v.title, intro: v.intro, questions: questions as Question[] }
}

/** The answers as the form has them: every question, options in its order; null when they do not fit it. */
function parseAnswers(v: unknown, form: Form): Answers | null {
  if (!isObj(v)) return null
  const out: Answers = {}
  for (const q of form.questions) {
    const a = v[q.id] ?? null
    if (q.type === 'multi') {
      if (a !== null && !Array.isArray(a)) return null
      const chosen = (a ?? []) as unknown[]
      if (!chosen.every((id) => q.options.some((o) => o.id === id))) return null
      out[q.id] = q.options.filter((o) => chosen.includes(o.id)).map((o) => o.id)
    } else {
      if (a !== null && typeof a !== 'string') return null
      if (a !== null && q.type === 'single' && !q.options.some((o) => o.id === a)) return null
      out[q.id] = a
    }
  }
  return out
}

/** The school's answer; `closed` when it says so, null when it cannot be read whole. */
export function parseQuestionnaire(v: unknown): Questionnaire | 'closed' | null {
  if (!isObj(v)) return null
  if (v.open === false) return 'closed'
  if (v.open !== true || !isText(v.account)) return null
  const form = parseForm(v.form)
  if (!form) return null
  if (v.latest === null || v.latest === undefined) return { account: v.account, form, latest: null }
  if (!isObj(v.latest) || !isCount(v.latest.version) || typeof v.latest.submittedAt !== 'string') return null
  // Answers to other questions are not put into these.
  if (v.latest.version !== form.version) return { account: v.account, form, latest: null }
  const submittedAt = new Date(v.latest.submittedAt)
  const answers = parseAnswers(v.latest.answers, form)
  if (!answers || Number.isNaN(submittedAt.getTime())) return null
  return { account: v.account, form, latest: { submittedAt, answers } }
}

/** Answers read back from this tab's storage. */
export function parseSaved(v: unknown): Answers | null {
  if (!isObj(v)) return null
  const fits = (a: unknown) => a === null || typeof a === 'string' || (Array.isArray(a) && a.every((x) => typeof x === 'string'))
  return Object.values(v).every(fits) ? (v as Answers) : null
}

/** The same answers, whatever the order the options were chosen in. */
export function sameAnswers(a: Answers, b: Answers): boolean {
  const flat = (x: Answers) =>
    JSON.stringify(Object.entries(x).sort(([p], [q]) => (p < q ? -1 : 1)).map(([id, v]) => [id, Array.isArray(v) ? [...v].sort() : v]))
  return flat(a) === flat(b)
}

// ---------------------------------------------------------------------------
// The text answer. The school counts the same way, and its count is the one that holds.

/** A character may carry thousands of marks; above this many code points a text is too long however few it looks. */
export const MAX_CODE_POINTS = 5000

/** The text as it is counted, compared and sent: line ends as \n, without what the school cannot keep (NUL, half of a surrogate pair). */
export const cleanText = (text: string): string => text.replace(/\r\n?/g, '\n').replace(/[\0\p{Surrogate}]/gu, '')

/** The text as an answer: only spaces and line ends is no answer; otherwise whole, spaces and all. */
export const textAnswer = (text: string): string | null => (cleanText(text).trim() === '' ? null : cleanText(text))

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('zh', { granularity: 'grapheme' }) : null

export interface Length {
  /** As a reader counts: an emoji, a space or a line end is one. */
  chars: number
  /** Over the question's limit by this many. */
  over: number
  /** Too many code points, whatever the count. */
  tooLong: boolean
  /** Counted by code points, in a browser that cannot count characters: `over` is a guess, for the school to settle. */
  guessed: boolean
}

export function measure(text: string, maxChars: number, by: Intl.Segmenter | null = segmenter): Length {
  const clean = cleanText(text)
  let points = 0
  for (const _ of clean) points++
  let chars = points
  if (by) {
    chars = 0
    for (const _ of by.segment(clean)) chars++
  }
  return { chars, over: Math.max(0, chars - maxChars), tooLong: points > MAX_CODE_POINTS, guessed: !by }
}
