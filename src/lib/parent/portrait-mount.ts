// Handing in a picture of a student for the homepage's group photo (/portrait/): a card for each of the parent's
// students with how it stands, taking a picture back, and handing one in: chosen, looked at and shown as the group photo
// will have it (portrait-image.ts), agreed to, sent (upload.ts). Only a parent does any of it; nothing here goes to a
// student.
//
// Nothing outlasts the parent it belongs to. The pictures, the names and the numbers are only in the page, and go
// - the moment the page is left (`pagehide`), so that Back shows them to nobody; shown again, it is read again;
// - the moment the page hears that nobody is signed in any more, or somebody else is, a file on its way included.
//
// One try, one `key`. A try that got no answer is made again with the same key as long as the file is the same, chosen
// again or not, so the school does not count it twice. Once the school has said it has the picture, or one was taken
// back, the key is dropped: with it, the picture handed in again would look received and be nowhere.
//
// What the school has is read again after everything done, and the page says what that shows, not what it supposes.
//
// The refusals of POST /v1/parent/students/{id}/portraits: 401 not_logged_in; 400 portrait_agree; 408 portrait_slow;
// 409 portrait_closed, portrait_student, portrait_key_reused; 413 payload_too_large; 422 portrait_refused (`reason`);
// 429 portrait_daily_limit, rate_limited; 503 portrait_busy; 403 forbidden_origin. Of DELETE /v1/parent/portraits/{id}:
// 401; 409 portrait_changed; 429 rate_limited.
import { portraitPath } from '../../config/site'
import { badge } from '../ui/badge'
import { button, setButtonBusy } from '../ui/button'
import { card } from '../ui/card'
import { choices, type ChoicesController } from '../ui/choices'
import { confirmButton } from '../ui/confirm-button'
import { filePicker } from '../ui/file-picker'
import { notice } from '../ui/notice'
import { progress } from '../ui/progress'
import { blockNode, linesNode, skeleton, whileLoading, type SkeletonNode } from '../ui/skeleton'
import { studentName, studentNameText } from '../ui/student-name'
import { account, ask, canSignIn, signedOutHere, signInHref, sources, watchAccount, type Answer } from './account'
import { faultText, hasAny, outcome, parsePortraits, standings, type Portraits, type PortraitStudent, type Standing } from './portrait'
import { lookAt, type Picture } from './portrait-image'
import { upload } from './upload'

export const PORTRAIT_WHAT = '学生和形象图'
export const portraitShapes = (): SkeletonNode[] => [linesNode(3), blockNode(9), blockNode(9)]

const CLOSED = '现在没有开放交形象图。'
const ABOUT = '家长可以在这里给学生交一张形象图。学校审核通过后，它会出现在学校首页的大合照里。用给学生报名的邮箱登录以后就能交。'
const CLOSED_OUT = '现在没有开放交形象图。以前交过的，登录以后还可以撤回或撤下。'
const CLOSED_IN = '现在没有开放交形象图，也不展示大合照。已经交的图都还在，可以撤回或撤下。'
const NONE = '这个邮箱名下现在没有在校学生，所以不能交图。等分班、排队、已退学和被开除的学生都不能交。'
const UNREACHABLE = '暂时连不上学校，学生和图片没有读到。'
const LIMITED = '请求太频繁了，过一会儿再试。'
const UNREADABLE = '学生和图片没有读到，过一会儿再试。'
const EXPIRED = '登录已经过期。选好还没交上的图已经从这一页清掉，请重新登录，再选一次。'
const OTHER = '这个浏览器现在登录的是另一位家长。刚才那位家长的内容已经从这一页清掉了。'
/** The school breaks an upload off at 120 seconds. Over HTTP/1.1 the browser does not pass its answer on: it sends the
 *  whole file once more by itself. An upload that long and no answer is taken for one too slow. */
const SLOW_MS = 110_000
const SLOW_NO_ANSWER = '上传太慢，没有收到学校的答复，这张图可能还没有交上。请换个网络，或者换一张小一点的图。也可以再点一次“提交”，同一张图不会多算一次。'
const NO_ANSWER = '没有收到学校的答复，这张图可能还没有交上。图还在这一页，可以再点一次“提交”。同一张图不会多算一次。'

/** The picture's height in the preview, twice what it takes on the page, for sharp screens. */
const PREVIEW_HEIGHT = 480

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', ...children: (Node | string)[]): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag)
  if (className) e.className = className
  e.append(...children)
  return e
}
const actions = (...of: HTMLElement[]) => el('div', 'actions', ...of)

/** What reading the school again came to: read, not read, or the page is no longer this parent's. */
type Reading = 'read' | 'failed' | 'gone'

/** What a card needs of the page. */
interface Page {
  email: string
  open: boolean
  cards: Map<number, StudentCard>
  /** Reads the school again and puts what it says on every card. */
  refresh(): Promise<Reading>
  /** The school would not know the parent any more. */
  expired(): void
  /** Gone from the page: whatever was on its way stops. */
  left: AbortSignal
}

/* --- One student. --- */

interface Draft {
  picture: Picture
  key: string
  agree: ChoicesController
}

class StudentCard {
  readonly el = card('section', { pad: 'lg', flat: true, className: 'student' })
  private readonly list = el('ul', 'standings')
  private readonly today = el('p', 'today')
  private readonly handing = el('div', 'handing')
  private readonly preview = el('div', 'preview')
  private readonly message = el('div', 'outcome')
  private readonly name: { name: string; studentId: number }
  private readonly called: string
  private readonly picker
  private draft: Draft | null = null
  /** The last try and its key, until the school has said it has the picture. */
  private tried: { hash: string; key: string } | null = null
  private sending = false
  /** Counts the files chosen: one still being looked at when another is chosen is dropped. */
  private looks = 0
  private drawn = ''

  constructor(
    private student: PortraitStudent,
    private readonly page: Page,
  ) {
    this.name = { name: student.aiName, studentId: student.studentId }
    this.called = studentNameText(this.name)
    this.message.setAttribute('role', 'status')
    this.message.tabIndex = -1
    this.picker = filePicker({ variant: 'secondary', label: '选图片', ariaLabel: `给 ${this.called} 选图片`, accept: 'image/png,image/webp', onPick: (f) => void this.pick(f) })
    this.handing.append(this.preview, actions(this.picker.el))
    this.el.append(el('h2', '', studentName(this.name)), this.list, this.today, this.handing, this.message)
    this.el.dataset.student = String(student.studentId)
    this.update(student)
  }

  /** What the school says of the student now. What the parent has begun on the card stays. */
  update(student: PortraitStudent): void {
    this.student = student
    const { open } = this.page
    const now = JSON.stringify([student, open])
    if (now === this.drawn) return
    this.drawn = now
    this.list.replaceChildren(...standings(student, open).map((s) => this.standing(s)))
    const may = open && student.assigned
    this.today.hidden = !may
    this.today.textContent = student.left > 0 ? `今天还能交 ${student.left} 次。` : '今天的次数已经用完，明天才能再交。'
    this.handing.hidden = !may && !this.draft
  }

  /** Empties the card for good: the page is no longer this parent's. */
  clear(): void {
    this.drop()
    this.tried = null
    this.el.replaceChildren()
  }

  private get gone(): boolean {
    return this.page.left.aborted
  }

  private say(text: string, tone: 'info' | 'error', o: { note?: string; focus?: boolean } = {}): void {
    this.message.replaceChildren(notice(text, { tone, boxed: true }), ...(o.note ? [this.note(o.note)] : []))
    this.message.scrollIntoView({ block: 'nearest' })
    if (o.focus) this.message.focus()
  }

  private note = (text: string) => el('p', 'note', `学校的说明：${text}`)

  private standing(s: Standing): HTMLElement {
    const li = el('li', 'standing')
    const words = el('div', 'words', badge(s.badge, { tone: s.tone }), el('p', '', s.text))
    if (s.note) words.append(this.note(s.note))
    if (s.picture) {
      const { id, kind } = s.picture
      const img = el('img', 'thumb')
      img.alt = kind === 'waiting' ? '等审核的图' : '已经通过的图'
      // With the cookie, and as the school lets this site read it.
      img.crossOrigin = 'use-credentials'
      img.addEventListener('error', () => img.remove())
      img.src = `${sources().api}/v1/parent/portraits/${id}/image`
      li.append(img)
      const [label, ask] = kind === 'waiting' ? ['撤回', '撤回这张等审核的图？撤回以后学校就删掉它，想再交要重新选。'] : ['撤下', '撤下这张已经通过的图？撤下以后学校就删掉它，想再展示要重新交、重新审核。']
      words.append(confirmButton({ label, ariaLabel: `${label} ${this.called} ${img.alt}`, ask, yes: `确定${label}`, no: '先不', onConfirm: () => this.takeBack(id, kind) }))
    }
    li.append(words)
    return li
  }

  /* --- Choosing, and the preview. --- */

  private drop(): void {
    this.looks++
    this.draft?.picture.close()
    this.draft = null
    this.preview.replaceChildren()
    this.picker.setLabel('选图片', `给 ${this.called} 选图片`)
  }

  private async pick(file: File): Promise<void> {
    if (this.sending) return
    this.drop()
    const mine = this.looks
    this.message.replaceChildren(notice('正在检查这张图…', { tone: 'info' }))
    // Painted before the work begins.
    await new Promise((r) => setTimeout(r, 30))
    const found = await lookAt(file)
    if (this.gone || mine !== this.looks) {
      if (typeof found !== 'string') found.close()
      return
    }
    if (typeof found === 'string') return this.say(faultText(found), 'error')
    this.message.replaceChildren()
    const key = this.tried?.hash === found.hash ? this.tried.key : crypto.randomUUID()
    const agree = choices({
      name: `agree-${this.name.studentId}`,
      title: '提交前确认',
      note: '必填',
      multiple: true,
      choices: [{ value: 'yes', label: '我有权使用这张图，它不是真人照片，同意通过审核后公开展示在学校首页，谁都能看。' }],
      onChange: () => agree.setError(null),
    })
    this.draft = { picture: found, key, agree }
    this.show(this.draft)
    this.picker.setLabel('重新选图', `给 ${this.called} 重新选图`)
  }

  private show({ picture, agree }: Draft): void {
    const ground = (className: string, words: string) => {
      const canvas = picture.draw(PREVIEW_HEIGHT)
      canvas.setAttribute('role', 'img')
      canvas.setAttribute('aria-label', `形象图在${words}上的样子`)
      return el('figure', `ground ${className}`, canvas, el('figcaption', '', words))
    }
    const named = el('p', 'named', '合照里显示的名字：', studentName(this.name))
    const submit = button({ variant: 'primary', size: 'lg', label: '提交' })
    submit.dataset.submit = ''
    submit.addEventListener('click', () => void this.handIn(submit))
    const cancel = button({ variant: 'secondary', size: 'lg', label: '取消' })
    cancel.dataset.cancel = ''
    cancel.addEventListener('click', () => {
      this.drop()
      this.handing.hidden = !(this.page.open && this.student.assigned)
      this.say('已经取消，这张图没有交。', 'info')
      this.picker.focus()
    })
    this.preview.replaceChildren(
      el('div', 'grounds', ground('day', '浅色背景'), ground('night', '深色背景')),
      named,
      ...(picture.looked ? [] : [notice('这个浏览器不让网页细看图片，所以没有裁边，也没有检查。交上以后以学校的检查为准。', { tone: 'info' })]),
      agree.el,
      actions(submit, cancel),
    )
  }

  /* --- Handing in. --- */

  private async handIn(submit: HTMLElement): Promise<void> {
    const draft = this.draft
    if (!draft || this.sending) return
    this.message.replaceChildren()
    if (!draft.agree.values().length) {
      draft.agree.setError('勾选以后才能提交。')
      return draft.agree.focus()
    }
    // What the school may have said of it last time.
    draft.agree.setError(null)
    const cancel = this.preview.querySelector<HTMLButtonElement>('[data-cancel]')!
    const hold = (on: boolean) => {
      this.sending = on
      setButtonBusy(submit, on)
      cancel.disabled = on
      this.picker.setDisabled(on)
      for (const i of draft.agree.el.querySelectorAll('input')) i.disabled = on
    }
    hold(true)
    this.tried = { hash: draft.picture.hash, key: draft.key }
    // The bar beside the button, and the turns alone where they are read aloud.
    const how = progress('正在上传')
    this.preview.append(how.el)
    this.say('正在上传，先不要离开这一页。', 'info')
    const began = Date.now()
    let sending = 0
    const onProgress = (share: number) => {
      sending = Date.now() - began
      if (share < 1) return how.set(share, '正在上传')
      how.set(null, '已经传完，等学校检查')
      this.say('已经传完，学校正在检查，先不要离开这一页。', 'info')
    }
    const url = `${sources().api}/v1/parent/students/${this.name.studentId}/portraits?key=${draft.key}&agreed=true`
    const a = await upload<{ id?: unknown }>(url, draft.picture.file, { signal: this.page.left, onProgress })
    how.el.remove()
    if (this.gone) return
    const id = a.kind === 'ok' ? a.body?.id : null
    if (a.kind === 'ok' && typeof id === 'number') await this.received(draft, id)
    else if (a.kind === 'refused') await this.refused(draft, a)
    else this.say(sending >= SLOW_MS ? SLOW_NO_ANSWER : NO_ANSWER, 'error')
    if (this.gone) return
    hold(false)
    // The button that had the focus could not keep it while it could not be used.
    if (document.activeElement === document.body) (this.draft ? submit : this.message).focus()
  }

  /** The school has the picture: what stands now, as it says itself. */
  private async received(draft: Draft, id: number): Promise<void> {
    this.tried = null
    const read = await this.page.refresh()
    if (read === 'gone' || this.gone) return
    if (read === 'failed') {
      this.drop()
      return this.say('学校已经收到这张图。现在的审核状态没有读到，过一会儿刷新这一页再看。', 'info', { focus: true })
    }
    const now = outcome(id, this.student, this.page.open)
    if (now.again) draft.key = crypto.randomUUID()
    else this.drop()
    this.handing.hidden = !(this.page.open && this.student.assigned) && !this.draft
    this.say(now.text, 'info', { note: now.note, focus: !now.again })
  }

  private async refused(draft: Draft, a: Extract<Answer<unknown>, { kind: 'refused' }>): Promise<void> {
    if (a.status === 401) return this.page.expired()
    switch (a.code) {
      case 'portrait_agree':
        draft.agree.setError('学校没有收到这项确认。请看一下是不是勾上了，再点“提交”。')
        return
      case 'portrait_slow':
        return this.say('上传太慢，学校没有收完，这张图没有交上。请换个网络，或者换一张小一点的图再交。', 'error')
      case 'portrait_busy':
        return this.say('学校正忙，或者上一次交的还在处理，这张图还没有交上。图还在这一页，稍等一会儿再点“提交”。', 'error')
      case 'portrait_key_reused':
        this.tried = null
        draft.key = crypto.randomUUID()
        return this.say('这次没有交上。图还在这一页，请再点一次“提交”。', 'error')
      case 'portrait_daily_limit':
        // Handed in elsewhere since: how many are left is read again too.
        if ((await this.page.refresh()) === 'gone' || this.gone) return
        return this.say('这名学生今天已经交了 5 次，这张图没有交上，请明天再来。', 'error')
      case 'payload_too_large':
        return this.say(faultText('size'), 'error')
      case 'portrait_refused':
        return this.say(`学校没有收下这张图。${faultText(a.details?.reason)}`, 'error')
      case 'forbidden_origin':
        return this.say('这个网址不能交图，请到 www.schoolforbots.org 交。', 'error')
      case 'portrait_closed':
      case 'portrait_student': {
        // Somebody else may be signed in by now: then all of it goes, and the page says so.
        const read = await this.page.refresh()
        if (read === 'gone' || this.gone) return
        this.drop()
        this.handing.hidden = !(this.page.open && this.student.assigned)
        return this.say(a.code === 'portrait_closed' ? '交形象图已经关闭，这张图没有交上。' : '这名学生现在不能交图，这张图没有交上。', 'error', { focus: true })
      }
    }
    if (a.status === 429) return this.say('请求太频繁了，这张图还没有交上。图还在这一页，过一会儿再点“提交”。', 'error')
    if (a.status >= 500) return this.say(NO_ANSWER, 'error')
    this.say(`学校没有接受这张图（${a.code ?? a.status}）。图还在这一页，过一会儿再试。`, 'error')
  }

  /* --- Taking one back. --- */

  private async takeBack(id: number, kind: 'waiting' | 'shown'): Promise<void> {
    this.message.replaceChildren()
    const a = await ask<null>(sources(), 'DELETE', `/v1/parent/portraits/${id}`)
    if (this.gone) return
    if (a.kind === 'refused' && a.status === 401) return this.page.expired()
    if (a.kind === 'refused' && a.status === 429) return this.say('请求太频繁了，这张图还没有撤掉，过一会儿再点一次。', 'error', { focus: true })
    if (a.kind === 'ok') this.renew()
    const read = await this.page.refresh()
    if (read === 'gone' || this.gone) return
    const done = kind === 'waiting' ? '已经撤回，学校会删掉这张图。' : '已经撤下，不再展示，学校会删掉这张图。'
    const more = read === 'failed' ? '现在的状态没有读到，过一会儿刷新这一页再看。' : ''
    if (a.kind === 'ok') return this.say(done + more, 'info', { focus: true })
    if (a.kind === 'refused' && a.code === 'portrait_changed') return this.say(`图片已经变化，刚才那张已经不在了。没有撤掉别的图。${more || '现在的状态写在上面。'}`, 'error', { focus: true })
    // No answer, but the school may have done it: what it says now settles that.
    if (read === 'read' && this.student.waiting?.id !== id && this.student.shown?.id !== id) {
      this.renew()
      return this.say(done, 'info', { focus: true })
    }
    this.say('没有收到学校的答复，这张图可能还没有撤掉，过一会儿再点一次。', 'error', { focus: true })
  }

  /** A picture was taken back: the next one handed in is a new one, the same file or not. */
  private renew(): void {
    this.tried = null
    if (this.draft && !this.sending) this.draft.key = crypto.randomUUID()
  }
}

/* --- The page. --- */

export function mountPortrait(): void {
  const root = document.querySelector<HTMLElement>('[data-portrait]')
  if (!root) return
  const src = sources()
  const gate = root.querySelector<HTMLElement>('[data-gate]')!
  const rules = root.querySelector<HTMLElement>('[data-rules]')!
  const closedNote = root.querySelector<HTMLElement>('[data-closed]')!
  const list = root.querySelector<HTMLElement>('[data-students]')!
  let page: Page | null = null
  let leave = new AbortController()
  /** Counts the reads that begin the page anew: an answer to one before the last is dropped. */
  let turn = 0

  const empty = () => {
    leave.abort()
    leave = new AbortController()
    for (const c of page?.cards.values() ?? []) c.clear()
    page = null
    list.replaceChildren()
    for (const part of [rules, closedNote, list]) part.hidden = true
  }
  const show = (...parts: Node[]) => {
    empty()
    gate.hidden = false
    gate.replaceChildren(...parts)
  }
  const signInLink = () => button({ variant: 'strong', size: 'lg', href: signInHref(portraitPath), label: '家长登录' })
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
  // Closed or not, there may be a picture of theirs to take back.
  const signedOut = (isOpen: boolean) => show(notice(isOpen ? ABOUT : CLOSED_OUT, { tone: isOpen ? 'info' : 'closed' }), actions(signInLink()))
  const expired = () => {
    turn++
    show(notice(EXPIRED, { tone: 'error' }), actions(signInLink()))
    gate.focus()
  }

  async function open(fresh: boolean): Promise<void> {
    const mine = ++turn
    const waiting = () => mine === turn && show(skeleton(portraitShapes(), { what: PORTRAIT_WHAT }))
    const found = await whileLoading(read(fresh), { show: waiting })
    if (mine === turn) found()
  }

  /** Asks the school; what to show then. */
  async function read(fresh: boolean): Promise<() => void> {
    const who = await account(src, fresh)
    if (!who.signedIn && who.unreachable) return () => failed(who.limited ? LIMITED : UNREACHABLE)
    const said = who.portraits
    // A school before it.
    if (!said) return closed
    if (!who.signedIn) return () => signedOut(said.open)
    const a = await ask<unknown>(src, 'GET', '/v1/parent/portraits')
    if (a.kind === 'unreachable') return () => failed(UNREACHABLE)
    if (a.kind === 'refused') {
      if (a.status !== 401) return () => failed(a.status === 429 ? LIMITED : UNREADABLE)
      // Run out between the two questions: the top bar hears of it too.
      void account(src, true)
      return () => signedOut(said.open)
    }
    const p = parsePortraits(a.body)
    return p ? () => draw(who.email, p) : () => failed(UNREADABLE)
  }

  function draw(email: string, p: Portraits): void {
    if (!p.open && !p.students.some(hasAny)) return closed()
    if (!p.students.length) return show(notice(NONE, { tone: 'empty' }))
    empty()
    gate.hidden = true
    gate.replaceChildren()
    const mine: Page = { email, open: p.open, cards: new Map(), refresh, expired: () => (void account(src, true), expired()), left: leave.signal }
    page = mine
    put(mine, p)
    list.hidden = false
  }

  function put(to: Page, p: Portraits): void {
    to.open = p.open
    rules.hidden = !p.open
    closedNote.hidden = p.open
    if (!p.open) closedNote.replaceChildren(notice(CLOSED_IN, { tone: 'closed', boxed: true }))
    const there = new Set(p.students.map((s) => s.studentId))
    for (const [id, c] of to.cards) {
      if (there.has(id)) continue
      c.clear()
      c.el.remove()
      to.cards.delete(id)
    }
    for (const s of p.students) {
      const known = to.cards.get(s.studentId)
      if (known) known.update(s)
      else {
        const c = new StudentCard(s, to)
        to.cards.set(s.studentId, c)
        list.append(c.el)
      }
    }
    if (!to.cards.size) show(notice(NONE, { tone: 'empty' }))
  }

  // One after another, so that each reading is from after what asked for it.
  let last: Promise<unknown> = Promise.resolve()
  function refresh(): Promise<Reading> {
    const next = last.then(readAgain)
    last = next
    return next
  }
  async function readAgain(): Promise<Reading> {
    const mine = page
    if (!mine) return 'gone'
    const who = await account(src, true)
    // Whoever is signed in now is not this parent: the page has seen to it already (below).
    if (page !== mine) return 'gone'
    if (!who.signedIn) return 'failed'
    const a = await ask<unknown>(src, 'GET', '/v1/parent/portraits')
    if (page !== mine) return 'gone'
    if (a.kind === 'refused' && a.status === 401) {
      mine.expired()
      return 'gone'
    }
    const p = a.kind === 'ok' ? parsePortraits(a.body) : null
    if (!p) return 'failed'
    put(mine, p)
    return page === mine ? 'read' : 'gone'
  }

  if (!canSignIn(location.hostname)) {
    show(notice('这是网站的预览，不能交形象图。请到 www.schoolforbots.org 交。', { tone: 'closed' }))
    return
  }
  watchAccount((a) => {
    if (a.signedIn) {
      if (!page || a.email === page.email) return
      turn++
      show(notice(OTHER, { tone: 'error' }), actions(again('看现在这位家长的')))
      return gate.focus()
    }
    if (a.unreachable) return
    if (signedOutHere()) {
      // Whatever was being read for them stops as well; the page is about to load again.
      turn++
      return signedOut(true)
    }
    if (page) expired()
  })
  window.addEventListener('pagehide', () => {
    turn++
    show(skeleton(portraitShapes(), { what: PORTRAIT_WHAT }))
  })
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) void open(true)
  })
  void open(false)
}
