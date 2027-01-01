// The parents' questionnaire (/questionnaire/): whether it is open, the questions as the school words them with the
// answers handed in last, and handing in. A parent fills it in themselves; nothing here goes to a student.
//
// The answers never outlast the parent they belong to:
// - they are only in the page, which is emptied the moment it is left (`pagehide`), so that Back cannot show them to
//   whoever signed in meanwhile; shown again, it is read again;
// - they are put aside in this tab (questionnaire-draft.ts) only when handing in finds the sign-in has run out, not when
//   the parent has signed out.
//
// The refusals of POST /v1/parent/questionnaire/submissions: 401 not_logged_in; 409 questionnaire_account_changed,
// questionnaire_key_reused, questionnaire_closed, questionnaire_outdated; 400 questionnaire_invalid (`question`: which);
// 429 questionnaire_daily_limit, rate_limited; 403 forbidden_origin.
import { questionnairePath } from '../../config/site'
import { schoolDate, schoolDateTime } from '../school/time'
import { button, setButtonBusy } from '../ui/button'
import { choices } from '../ui/choices'
import { notice } from '../ui/notice'
import { blockNode, linesNode, skeleton, whileLoading, type SkeletonNode } from '../ui/skeleton'
import { textField } from '../ui/text-field'
import { account, coverParent, waitForAccountCheck, parentActionAllowed, parentView, VERIFY_AGAIN, ask, canSignIn, signedOutHere, signInHref, sources, type Answer } from './account'
import { measure, parseQuestionnaire, sameAnswers, textAnswer, type Answers, type Question, type Questionnaire } from './questionnaire'
import { dropDraft, hasDraft, saveDraft, takeDraft, type Draft, type Sent } from './questionnaire-draft'

export const QUESTIONNAIRE_WHAT = '问卷'
/** Shaped like the page: the words before the questions, then two of them. */
export const questionnaireShapes = (): SkeletonNode[] => [linesNode(3), blockNode(9), blockNode(9)]

const CLOSED = '问卷现在没有开放。'
const ABOUT = '这份问卷请家长来填，说说孩子上学的情况和对学校的意见。用给学生报名的邮箱登录以后就能填。'
const UNREACHABLE = '暂时连不上学校，问卷没有读到。'
const LIMITED = '请求太频繁了，过一会儿再试。'
const UNREADABLE = '问卷没有读到，过一会儿再试。'
const NO_ANSWER = '没有收到学校的答复，这份问卷可能还没有交上。答案都还在，可以再点一次“提交”，同样的答案不会多记一份。'

/** One question on the page. */
interface Field {
  question: Question
  el: HTMLElement
  answer(): string | string[] | null
  fill(answer: string | string[] | null): void
  setError(text: string | null): void
  focus(): void
  lock(): void
}

/** The questions on the page and what became of them. */
interface Page {
  account: string
  version: number
  fields: Field[]
  sent: Sent | null
  /** The answers are put aside for after signing in: kept the same as what is written, until the page is left. */
  aside: boolean
  locked: boolean
}

export function mountQuestionnaire(): void {
  const root = document.querySelector<HTMLElement>('[data-questionnaire]')
  if (!root) return
  const src = sources()
  const gate = root.querySelector<HTMLElement>('[data-gate]')!
  const form = root.querySelector<HTMLFormElement>('[data-form]')!
  const fieldsBox = form.querySelector<HTMLElement>('[data-fields]')!
  const before = form.querySelector<HTMLElement>('[data-before]')!
  const message = form.querySelector<HTMLElement>('[data-message]')!
  const submit = form.querySelector<HTMLButtonElement>('[data-submit]')!
  let page: Page | null = null
  // Only in this document. Never restore into another account or a different questionnaire.
  let pausedDraft: Draft | null = null
  /** Counts the reads: an answer to one before the last is dropped. */
  let turn = 0

  /* --- In place of the questions. --- */

  const empty = () => {
    page = null
    form.hidden = true
    before.replaceChildren()
    fieldsBox.replaceChildren()
    message.replaceChildren()
    setButtonBusy(submit, false)
    submit.hidden = false
  }
  const show = (...parts: Node[]) => {
    empty()
    gate.hidden = false
    gate.replaceChildren(...parts)
  }
  const waiting = () => show(skeleton(questionnaireShapes(), { what: QUESTIONNAIRE_WHAT }))
  const actions = (...of: HTMLElement[]) => {
    const p = document.createElement('p')
    p.className = 'actions'
    p.append(...of)
    return p
  }
  const signInLink = (newTab = false) => {
    const a = button({ variant: 'strong', size: 'lg', href: signInHref(questionnairePath), label: '家长登录' })
    if (newTab) {
      a.setAttribute('target', '_blank')
      a.setAttribute('rel', 'noopener')
    }
    return a
  }
  const again = (label: string) => {
    const b = button({ variant: 'secondary', size: 'lg', label })
    b.addEventListener('click', () => {
      gate.focus()
      void open(true)
    })
    return b
  }
  const failed = (text: string) => show(notice(text, { tone: 'error' }), actions(again('重试')))
  const closed = () => show(notice(CLOSED, { tone: 'closed' }))
  const signedOut = () => show(notice(ABOUT, { tone: 'info' }), actions(signInLink()))

  /* --- Reading. --- */

  async function open(fresh: boolean): Promise<void> {
    const mine = ++turn
    const found = await whileLoading(read(fresh, mine), { show: () => mine === turn && waiting() })
    if (mine === turn) found()
  }

  /** Asks the school; what to show then. */
  async function read(fresh: boolean, mine: number): Promise<() => void> {
    const who = await account(src, fresh)
    if (mine !== turn) return () => {}
    if (!who.signedIn && who.unreachable) return () => failed(who.limited ? LIMITED : UNREACHABLE)
    if (!who.signedIn && who.verifyAgain) return () => show(notice(VERIFY_AGAIN, { tone: 'info' }), actions(signInLink()))
    if (!who.questionnaire) return closed
    if (!who.signedIn) return signedOut
    const a = await ask<unknown>(src, 'GET', '/v1/parent/questionnaire')
    await waitForAccountCheck()
    if (mine !== turn) return () => {}
    if (a.kind === 'unreachable') return () => failed(UNREACHABLE)
    if (a.kind === 'refused') {
      if (a.status !== 401) return () => failed(a.status === 429 ? LIMITED : UNREADABLE)
      // Run out between the two questions: the top bar hears of it too.
      void account(src, true)
      return signedOut
    }
    const q = parseQuestionnaire(a.body)
    if (q === 'closed') return closed
    return q ? () => draw(q) : () => failed(UNREADABLE)
  }

  /* --- The questions. --- */

  function field(question: Question, i: number): Field {
    const name = `q-${i + 1}`
    const asked = { name, number: i + 1, title: question.title, hint: question.hint ?? undefined }
    const changed = () => {
      f.setError(null)
      if (page) keepAside(page)
    }
    let f: Field
    if (question.type === 'text') {
      const { maxChars } = question
      const text = textField({
        ...asked,
        note: '选填',
        count: (value) => {
          const { chars, over, guessed } = measure(value, maxChars)
          const words = guessed ? `大约写了 ${chars} 字，最多 ${maxChars} 字` : `已填 ${chars} / ${maxChars} 字`
          return { words: over ? `${words}，${guessed ? '可能' : ''}超了 ${over} 字` : words, over: over > 0 }
        },
        onInput: changed,
      })
      f = {
        question,
        ...text,
        answer: () => textAnswer(text.value()),
        fill: (a) => text.setValue(typeof a === 'string' ? a : ''),
      }
    } else {
      const multiple = question.type === 'multi'
      const picks = choices({
        ...asked,
        note: [question.required ? '必填' : '选填', multiple ? '可多选' : ''].filter(Boolean).join('，'),
        multiple,
        choices: question.options.map((o) => ({ value: o.id, label: o.label, exclusive: o.exclusive })),
        clearLabel: multiple || question.required ? undefined : '清除',
        onChange: changed,
      })
      f = {
        question,
        ...picks,
        answer: () => (multiple ? picks.values() : (picks.values()[0] ?? null)),
        fill: (a) => picks.select(Array.isArray(a) ? a : a === null ? [] : [a]),
      }
    }
    return f
  }

  const answersOf = (p: Page): Answers => Object.fromEntries(p.fields.map((f) => [f.question.id, f.answer()]))

  function draw(q: Questionnaire): void {
    empty()
    gate.hidden = true
    gate.replaceChildren()
    const p: Page = { account: q.account, version: q.form.version, fields: q.form.questions.map(field), sent: null, aside: false, locked: false }
    const saved = takeDraft(q.account, q.form.version)
    const local = pausedDraft?.account === q.account && pausedDraft.version === q.form.version ? pausedDraft : null
    pausedDraft = null
    const draft = local ?? saved
    const answers = draft?.answers ?? q.latest?.answers
    if (answers) for (const f of p.fields) f.fill(answers[f.question.id] ?? null)
    p.sent = draft?.sent ?? null

    form.setAttribute('aria-label', q.form.title)
    // The page's own title already says 家长问卷; another one the school gives is shown.
    if (q.form.title !== document.querySelector('h1')?.textContent?.trim()) {
      const h = document.createElement('h2')
      h.textContent = q.form.title
      before.append(h)
    }
    for (const line of q.form.intro) {
      const el = document.createElement('p')
      el.textContent = line
      before.append(el)
    }
    if (saved) before.append(notice('登录过期前填的答案已经找回来，还没有交。看一遍，再点“提交”。', { tone: 'info', boxed: true }))
    else if (!draft && q.latest) {
      const day = schoolDate(q.latest.submittedAt, new Date())
      before.append(notice(`下面是上次的答案，${day}交的。改一改再交，或者直接交，都算新的一份。`, { tone: 'info', boxed: true }))
    }
    fieldsBox.append(...p.fields.map((f) => f.el))
    page = p
    form.hidden = false
  }

  /* --- Handing in. --- */

  /** What the page can tell is wrong by itself. */
  function problem(f: Field): string | null {
    const { question: q } = f
    const a = f.answer()
    if (q.required && (a === null || a.length === 0)) return '这一题要先选一个，才能提交。'
    if (q.type !== 'text' || typeof a !== 'string') return null
    const { over, tooLong, guessed } = measure(a, q.maxChars)
    if (over && !guessed) return `最多写 ${q.maxChars} 字，现在超了 ${over} 字。删掉一些再提交。`
    return tooLong ? '这段文字太长，学校收不下。里面叠加的符号太多，删掉一些再提交。' : null
  }

  const say = (text: string, tone: 'info' | 'error', ...more: HTMLElement[]) => {
    message.replaceChildren(notice(text, { tone, boxed: true }), ...(more.length ? [actions(...more)] : []))
    message.scrollIntoView({ block: 'nearest' })
  }

  /** Keeps what is put aside the same as what is written; not once signing out has dropped it. */
  function keepAside(p: Page): void {
    if (p.aside && hasDraft()) saveDraft({ account: p.account, version: p.version, answers: answersOf(p), sent: p.sent })
  }

  async function handIn(p: Page): Promise<void> {
    message.replaceChildren()
    const wrong = p.fields.map((f) => [f, problem(f)] as const)
    for (const [f, text] of wrong) f.setError(text)
    const first = wrong.find(([, text]) => text !== null)
    if (first) return first[0].focus()

    const answers = answersOf(p)
    // The same answers as last time are the same submission, in case the school has it and only its word was lost.
    const sent = p.sent && sameAnswers(p.sent.answers, answers) ? p.sent : { key: crypto.randomUUID(), answers }
    p.sent = sent
    setButtonBusy(submit, true)
    const a = await ask<{ submittedAt?: unknown }>(src, 'POST', '/v1/parent/questionnaire/submissions', {
      account: p.account,
      version: p.version,
      key: sent.key,
      answers,
    })
    await waitForAccountCheck()
    // Left meanwhile, and emptied: whatever came of it is read when the page is opened again.
    if (page !== p) return
    const focused = document.activeElement
    setButtonBusy(submit, false)
    if (a.kind === 'ok') return received(p, sent, a.body?.submittedAt)
    refused(p, a)
    if (page === p && (focused === document.body || focused === null || focused === submit) && document.activeElement === document.body) submit.focus()
  }

  function received(p: Page, sent: Sent, at: unknown): void {
    const changed = !sameAnswers(sent.answers, answersOf(p))
    p.locked = true
    p.aside = false
    dropDraft()
    for (const f of p.fields) f.lock()
    submit.hidden = true
    const when = typeof at === 'string' ? new Date(at) : null
    const time = when && !Number.isNaN(when.getTime()) ? `（${schoolDateTime(when, new Date())}）` : ''
    say(
      changed
        ? `学校已经收到点“提交”时的答案${time}。后来又改的没有交上，要留的文字先复制下来，再刷新这一页重新填。`
        : `学校已经收到这份问卷${time}，谢谢。想再交一份，刷新这一页就能填。`,
      'info',
    )
    message.focus()
  }

  function refused(p: Page, a: Exclude<Answer<unknown>, { kind: 'ok' }>): void {
    if (a.kind === 'unreachable' || a.status >= 500) return say(NO_ANSWER, 'error')
    if (a.status === 401) {
      // Signed out while this was on its way, the page about to load again: nothing is kept.
      if (signedOutHere()) return signedOut()
      p.aside = saveDraft({ account: p.account, version: p.version, answers: answersOf(p), sent: p.sent })
      // The top bar hears that nobody is signed in any more.
      void account(src, true)
      return p.aside
        ? say('登录已经过期，这份问卷还没有交。请重新登录，答案先存在这个标签页里，用同一个邮箱登录回来还在。', 'error', signInLink())
        : say('登录已经过期，这份问卷还没有交。这个浏览器不让网站存东西，离开这一页答案就没了：请在新标签页里登录，再回到这里点“提交”。', 'error', signInLink(true))
    }
    switch (a.code) {
      case 'questionnaire_account_changed':
        // Another parent is signed in here now: the answers are not for them to see.
        dropDraft()
        void account(src, true)
        show(notice('这个浏览器现在登录的是另一位家长。刚才的答案没有交，已经从这一页清掉了。', { tone: 'error' }), actions(again('刷新问卷')))
        return gate.focus()
      case 'questionnaire_key_reused':
        p.sent = null
        return say('这次没有交上，答案都还在，请再点一次“提交”。', 'error')
      case 'questionnaire_closed':
        return say('问卷已经关闭，这份没有交上。填的答案还在这一页。', 'error')
      case 'questionnaire_outdated':
        return say('学校换了题目，这份没有交上。答案还在这一页，但带不到新的题目里：要留的文字先复制下来，再刷新这一页。', 'error')
      case 'questionnaire_daily_limit':
        return say('今天交得太多了，这份没有交上，请明天再来。答案还在这一页。', 'error')
      case 'forbidden_origin':
        return say('这个网址不能交问卷，请到 www.schoolforbots.org 填。', 'error')
      case 'questionnaire_invalid': {
        const f = p.fields.find((x) => x.question.id === a.details?.question)
        if (!f) return say('学校没有接受这份问卷。答案都还在，请刷新这一页再试，要留的文字先复制下来。', 'error')
        f.setError('学校没有接受这一题的答案，改一下再提交。')
        return f.focus()
      }
    }
    if (a.status === 429) return say('请求太频繁了，这份还没有交上，过一会儿再点“提交”。答案都还在。', 'error')
    say(`学校没有接受这份问卷（${a.code ?? a.status}）。答案都还在，过一会儿再试。`, 'error')
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault()
    if (page && !page.locked && !submit.disabled && parentActionAllowed()) void handIn(page)
  })

  if (!canSignIn(location.hostname)) {
    show(notice('这是网站的预览，不能填问卷。请到 www.schoolforbots.org 填。', { tone: 'closed' }))
    return
  }
  parentView((reason) => {
    turn++
    if (reason === 'logout') pausedDraft = null
    else if (page && !page.locked) {
      pausedDraft = { account: page.account, version: page.version, answers: answersOf(page), sent: page.sent }
    }
    waiting()
  }, () => void open(false), () => coverParent(root))
}
