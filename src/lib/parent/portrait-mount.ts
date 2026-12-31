// Handing in a picture of a student for the homepage's group photo (/portrait/): a card for each of the parent's
// students with how it stands, taking a picture back, and handing one in: chosen, looked at and shown as the group photo
// will have it (portrait-image.ts), agreed to, sent (upload.ts). Only a parent does any of it; nothing here goes to a
// student.
//
// Nothing outlasts the parent it belongs to. The pictures, the names and the numbers are only in the page, and go
// - the moment the page is left (`pagehide`), so that Back shows them to nobody; shown again, it is read again;
// - the moment the page hears that nobody is signed in any more, or somebody else is, a file on its way included.
//
// One picture, one `key`, however often it is tried and whatever is tried in between, so that the school does not count
// it twice. A picture is its file's content. Its key is dropped, and handing it in again is a new submission, only when
// - the school has said that it has it, or that the key is another picture's;
// - it may be the one the parent took back;
// - another one was received since and waits in its place.
// With the key kept then, the picture would look received and be nowhere.
//
// A try with no answer may have been received. Until the school says that it never had that picture, or has it, the page
// does not say that it was not handed in: not when it is given up (cancelled, another one chosen), not when the next try
// is refused, not when the card goes or the sign-in runs out. rate_limited, portrait_student, portrait_busy and
// portrait_slow come before the school has looked for the key, so they tell nothing of the try before.
//
// What the school has is read again after everything done, and the page says what that shows, not what it supposes. A
// student the school no longer lists has no card then: what there is to say of them stands in its place, with their name.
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
import { account, coverParent, waitForAccountCheck, parentActionAllowed, parentView, VERIFY_AGAIN, ask, canSignIn, signInHref, sources, type Answer } from './account'
import { expiredText, faultText, hasAny, fate, outcome, parsePortraits, standings, type Begun, type Portraits, type PortraitStudent, type Standing } from './portrait'
import { lookAt, type Picture } from './portrait-image'
import { upload } from './upload'

export const PORTRAIT_WHAT = '学生和形象图'
export const portraitShapes = (): SkeletonNode[] => [linesNode(3), blockNode(9), blockNode(9)]

const CLOSED = '现在没有开放交形象图。'
const ABOUT = '家长可以在这里给学生交一张形象图。审核通过后，符合展示条件的图可以出现在首页大合照里。用给学生报名的邮箱登录以后就能交。'
const CLOSED_OUT = '现在没有开放交形象图。登录后可以查看旧图状态，撤回待审图或撤下已通过的图。'
const CLOSED_IN = '现在没有开放交形象图，也不展示大合照。'
const NONE = '这个邮箱名下现在没有在校学生，所以不能交图。等分班、排队、已退学和被开除的学生都不能交。'
const UNREACHABLE = '暂时连不上学校，学生和图片没有读到。'
const LIMITED = '请求太频繁了，过一会儿再试。'
const UNREADABLE = '学生和图片没有读到，过一会儿再试。'

/** The school breaks an upload off at 120 seconds. Over HTTP/1.1 the browser does not pass its answer on: it sends the
 *  whole file once more by itself. An upload that long and no answer is taken for one too slow. */
const SLOW_MS = 110_000
const SLOW_NO_ANSWER = '上传太慢，没有收到学校的答复，这张图可能还没有交上。'
const NO_ANSWER = '没有收到学校的答复，这张图可能还没有交上。'
const ONCE = '同一张图不会多算一次。'
const UNREAD = '现在的状态没有读到，过一会儿刷新这一页再看。'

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

/** One picture being handed in or taken back, from the click, or from its answer, until its own reading is over. */
interface Work {
  id: number
  /** Being taken back, and the school has not said yet what became of it. */
  asking: boolean
}

/* --- One student. --- */

interface Draft {
  file: File
  picture: Picture
  agree: ChoicesController
  /** The school has said that it has it: no longer one only chosen. */
  received?: boolean
}

/** What a picture is handed in with, from its first try on. */
interface Try {
  key: string
  /** The pictures at the school that cannot be this one: there before it was first tried, or known to be another. */
  not: Set<number | undefined>
  /** A try of it got no answer, and the school has not said since that it never had it: it may have it. */
  unsure: boolean
}

interface Selection {
  file: File
  confirmed: boolean
  attempt?: Try
}

class StudentCard {
  private checking: File | null = null

  selection(): Selection | null {
    if (this.checking) return { file: this.checking, confirmed: false }
    if (!this.draft || this.draft.received) return null
    const { picture, agree } = this.draft
    const attempt = this.tries.get(picture.hash)
    return { file: this.draft.file, confirmed: !!agree.values().length, attempt: attempt && { ...attempt, unsure: attempt.unsure || this.uploading } }
  }

  restore(saved: Selection): void {
    if (this.page.open && this.student.assigned) void this.pick(saved.file, saved)
  }

  readonly el = card('section', { pad: 'lg', flat: true, className: 'student' })
  /** All there is on the card but the message, which outlasts it. */
  private readonly parts: HTMLElement[]
  private readonly list = el('ul', 'standings')
  private readonly today = el('p', 'today')
  private readonly handing = el('div', 'handing')
  private readonly preview = el('div', 'preview')
  private readonly message = el('div', 'outcome')
  private readonly name: { name: string; studentId: number }
  private readonly called: string
  private readonly picker
  private draft: Draft | null = null
  /** By the file's hash: every picture tried whose key still holds. */
  private readonly tries = new Map<string, Try>()
  private sending = false
  /** On its way to the school, with no answer yet. */
  private uploading = false
  /** The school does not list the student now: no card, only what there is to say. */
  private away = false
  /** The pictures the school has said it has, by their hash, until the parent has seen how they stand. */
  private readonly landed = new Map<number, string>()
  /** The pictures whose taking back got no answer, and those taken back, until the parent has seen that they are gone. */
  private readonly asked = new Set<number>()
  private readonly taken = new Set<number>()
  /** What is under way. Until it is over, what another reading shows of its picture does not count as seen: the parent
   *  has not been told, and the sign-in may run out in between. */
  private readonly works = new Set<Work>()
  /** Counts what is said: words that come late do not take the place of newer ones. */
  private said = 0
  /** What there was to say then of a picture chosen, or handed in without an answer. */
  private unsent = ''
  /** Counts the files chosen: one still being looked at when another is chosen is dropped. */
  private looks = 0
  /** One is being looked at. */
  private looking = false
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
    this.parts = [el('h2', '', studentName(this.name)), this.list, this.today, this.handing]
    this.el.append(...this.parts, this.message)
    this.el.dataset.student = String(student.studentId)
    this.update(student)
  }

  /** What the school says of the student now. What the parent has begun on the card stays. */
  update(student: PortraitStudent): void {
    const returned = this.away
    if (returned) this.back()
    this.draw(student)
    this.settle()
    if (!returned || this.sending) return
    const doubt = this.doubt(this.unsure(), false, 'read')
    if (doubt) this.say(doubt, 'info', { still: true })
  }

  /** The parent has seen how the pictures stand now: of those that are settled there is nothing more to tell. */
  private settle(): void {
    const { waiting, shown, ended } = this.student
    const over = (id: number) => ![...this.works].some((w) => w.id === id)
    for (const seen of [waiting, shown, ...ended]) if (seen && over(seen.id)) this.landed.delete(seen.id)
    const gone = (id: number) => over(id) && waiting?.id !== id && shown?.id !== id
    for (const id of this.taken) if (gone(id)) this.taken.delete(id)
    // Withdrawn, and handed in without an answer: told of as taken back for as long as that try may be it.
    const mayBeTry = (id: number) => ended.some((e) => e.id === id && e.result === 'withdrawn') && this.unsure().some((its) => !its.not.has(id))
    for (const id of this.asked) if (gone(id) && !mayBeTry(id)) this.asked.delete(id)
  }

  private begin(id: number, asking: boolean): Work {
    const work = { id, asking }
    this.works.add(work)
    return work
  }

  private draw(student: PortraitStudent): void {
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

  /** The school no longer lists the student: the card goes, and what was begun on it is told. */
  leave(): void {
    if (this.away) return
    const had = this.el.contains(document.activeElement)
    this.unsent = this.unsentWords()
    this.away = true
    this.drop()
    for (const part of this.parts) part.remove()
    delete this.el.dataset.student
    this.el.dataset.away = ''
    if (this.uploading) this.say('正在上传，先不要离开这一页。学校答复以后，结果写在这里。', 'info', { focus: had })
    else if (this.unsent) this.say(`这名学生现在不能交图。${this.unsent}`, 'error', { focus: had })
    // What was said before is no news, and does not say whose it was.
    else this.hush()
    this.el.hidden = !this.message.hasChildNodes()
  }

  /** What to say of a picture chosen, or still being looked at, that goes with the card, and of those that got no answer.
   *  Of one being handed in, the school's answer tells. */
  private unsentWords(): string {
    if (this.sending) return ''
    const unsure = this.unsure()
    const one = !!this.draft && !!this.tries.get(this.draft.picture.hash)?.unsure
    return ((this.draft || this.looking) && !one ? '选好的图没有交上。' : '') + this.doubt(unsure, one && unsure.length === 1, null)
  }

  /** The pictures the school may have without the page knowing. */
  private unsure(except?: string): Try[] {
    return [...this.tries].filter(([hash, its]) => its.unsure && hash !== except).map(([, its]) => its)
  }

  /** What was begun here that the parent has not seen the end of, for when the page is no longer theirs to read. */
  get begun(): Begun {
    const hash = this.draft?.picture.hash
    const has = (h?: string) => h !== undefined && [...this.landed.values()].includes(h)
    const back = [...[...this.works].filter((w) => w.asking).map((w) => w.id), ...this.asked]
    // One that got no answer and may be the one being taken back is told of with that.
    const unsure = [...this.tries].some(([h, its]) => its.unsure && !has(h) && back.every((id) => its.not.has(id)))
    return {
      // One that is being taken back since is told of with that.
      received: [...this.landed.keys()].some((id) => !back.includes(id)),
      maybeReceived: (this.uploading && !has(hash)) || unsure,
      takenBack: this.taken.size > 0,
      maybeTakenBack: back.length > 0,
      chosen: this.looking || (hash !== undefined && !this.uploading && !this.draft?.received && !has(hash) && !this.tries.get(hash)?.unsure),
    }
  }

  /**
   * What to say of the pictures that got no answer; nothing when there are none. `one`: it is the picture the sentence is
   * about already. `read`: how reading the school again went, null when it was not. One that is not listed may still be
   * on its way through the school, and one that is listed may be another.
   */
  private doubt(of: Try[], one: boolean, read: Reading | null): string {
    if (!of.length) return ''
    const words = one ? '上一次没有收到学校的答复，这张图可能已经交上。' : '之前交的图没有收到学校的答复，可能已经交上。'
    if (this.away || read === null) return words
    if (read !== 'read') return words + UNREAD
    const { waiting, shown, ended } = this.student
    const maybe = (p: { id: number } | null) => !!p && of.some((its) => !its.not.has(p.id))
    if (maybe(waiting)) return `${words}上面等审核的可能就是它，不想交可以撤回。`
    if (maybe(shown)) return `${words}上面已经通过的可能就是它，不想展示可以撤下。`
    if (ended.some(maybe)) return `${words}上面写的审核结果可能就是它的。`
    return `${words}现在没有看到它，过一会儿刷新这一页再看。`
  }

  /** Says `text` and what there is to say of the pictures that got no answer; and again once the school has been read. */
  private async sayWithDoubt(text: string, tone: 'info' | 'error', one = false, still = false): Promise<void> {
    const of = this.unsure()
    this.say(text + this.doubt(of, one, null), tone, { still })
    if (!of.length) return
    const mine = this.said
    const had = this.el.contains(document.activeElement)
    const read = await this.page.refresh()
    // Something newer was said meanwhile, or the card has gone and said it.
    if (read === 'gone' || this.gone || mine !== this.said) return
    this.say(text + this.doubt(of, one, read), tone, { still: still || !this.el.contains(document.activeElement) })
    // What had the focus may be gone with what the school says now.
    if (had && document.activeElement === document.body) this.message.focus()
  }

  /** Listed again: the card is there again, and its keys still hold. */
  private back(): void {
    this.away = false
    if (!this.sending) this.hush()
    this.message.before(...this.parts)
    this.el.dataset.student = String(this.name.studentId)
    delete this.el.dataset.away
    this.el.hidden = false
  }

  /** Empties the card for good: the page is no longer this parent's. */
  clear(): void {
    this.drop()
    this.tries.clear()
    this.el.replaceChildren()
  }

  private get gone(): boolean {
    return this.page.left.aborted
  }

  private hush(...instead: Node[]): void {
    this.said++
    this.message.replaceChildren(...instead)
  }

  /** `next`: what can be done about it on the card, left out when there is none. `still`: the page is not scrolled to it. */
  private say(text: string, tone: 'info' | 'error', o: { next?: string; note?: string; focus?: boolean; still?: boolean } = {}): void {
    const said = notice(this.away ? text : text + (o.next ?? ''), { tone, boxed: true })
    // Nothing else says whose it is once the card is gone.
    if (this.away) said.prepend(studentName(this.name), '：')
    this.el.hidden = false
    this.hush(said, ...(o.note ? [this.note(o.note)] : []))
    if (!o.still) this.message.scrollIntoView({ block: 'nearest' })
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
      const [label, ask] = kind === 'waiting' ? ['撤回', '撤回这张等审核的图？撤回后不再等待审核，想再交要重新选。'] : ['撤下', '撤下这张已经通过的图？撤下后不再展示，想再展示要重新交、重新审核。']
      words.append(confirmButton({ label, ariaLabel: `${label} ${this.called} ${img.alt}`, ask, yes: `确定${label}`, no: '先不', onConfirm: () => this.takeBack(id, kind) }))
    }
    li.append(words)
    return li
  }

  /* --- Choosing, and the preview. --- */

  private drop(): void {
    this.looks++
    this.looking = false
    this.checking = null
    this.draft?.picture.close()
    this.draft = null
    this.preview.replaceChildren()
    this.picker.setLabel('选图片', `给 ${this.called} 选图片`)
  }

  private async pick(file: File, saved?: Selection): Promise<void> {
    if (this.sending || this.gone) return
    this.drop()
    this.checking = file
    const mine = this.looks
    this.looking = true
    this.hush(notice('正在检查这张图…', { tone: 'info' }))
    // Painted before the work begins.
    await new Promise((r) => setTimeout(r, 30))
    const found = await lookAt(file)
    await waitForAccountCheck()
    if (this.gone || mine !== this.looks) {
      if (typeof found !== 'string') found.close()
      return
    }
    this.checking = null
    this.looking = false
    if (typeof found === 'string') return void this.sayWithDoubt(faultText(found), 'error')
    this.hush()
    const agree = choices({
      name: `agree-${this.name.studentId}`,
      title: '提交前确认',
      note: '必填',
      multiple: true,
      choices: [{ value: 'yes', label: '我有权使用这张图，它不是真人照片，同意通过审核后公开展示在学校首页，谁都能看。' }],
      onChange: () => agree.setError(null),
    })
    if (saved?.attempt) this.tries.set(found.hash, saved.attempt)
    if (saved?.confirmed) agree.select(['yes'])
    this.draft = { file, picture: found, agree }
    this.show(this.draft)
    this.picker.setLabel('重新选图', `给 ${this.called} 重新选图`)
    // The preview is what to look at; what became of the one before is said under it.
    if (this.unsure().length) void this.sayWithDoubt('', 'info', false, true)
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
      const its = this.draft && this.tries.get(this.draft.picture.hash)
      this.drop()
      this.handing.hidden = !(this.page.open && this.student.assigned)
      this.picker.focus()
      void this.sayWithDoubt(its?.unsure ? '已经取消。' : '已经取消，这张图没有交。', 'info', !!its?.unsure && this.unsure().length === 1)
      if (this.handing.hidden) this.message.focus()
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
    if (!draft || this.sending || this.gone || !parentActionAllowed()) return
    this.hush()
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
    this.uploading = true
    // The bar beside the button, and the turns alone where they are read aloud.
    const how = progress('正在上传')
    this.preview.append(how.el)
    this.say('正在上传，先不要离开这一页。', 'info')
    const began = Date.now()
    let sending = 0
    const onProgress = (share: number) => {
      sending = Date.now() - began
      if (this.away) return
      if (share < 1) return how.set(share, '正在上传')
      how.set(null, '已经传完，等学校检查')
      this.say('已经传完，学校正在检查，先不要离开这一页。', 'info')
    }
    const url = `${sources().api}/v1/parent/students/${this.name.studentId}/portraits?key=${this.keyOf(draft.picture.hash)}&agreed=true`
    const a = await upload<{ id?: unknown }>(url, draft.picture.file, { signal: this.page.left, onProgress })
    await waitForAccountCheck()
    this.uploading = false
    how.el.remove()
    if (this.gone) return
    const id = a.kind === 'ok' ? a.body?.id : null
    if (a.kind === 'ok' && typeof id === 'number') await this.received(draft, id)
    else if (a.kind === 'refused') await this.refused(draft, a)
    else this.noAnswer(draft, sending >= SLOW_MS)
    if (this.gone) return
    hold(false)
    // The button that had the focus could not keep it while it could not be used.
    if (document.activeElement === document.body) (this.draft && !this.away ? submit : this.message).focus()
  }

  /** The key this picture goes with: its own from the first try on. */
  private keyOf(hash: string): string {
    let its = this.tries.get(hash)
    if (!its) {
      its = { key: crypto.randomUUID(), not: new Set([this.student.waiting?.id, this.student.shown?.id, ...this.student.ended.map((e) => e.id)]), unsure: false }
      this.tries.set(hash, its)
    }
    return its.key
  }

  private noAnswer(draft: Draft, slow: boolean): void {
    const its = this.tries.get(draft.picture.hash)
    if (its) its.unsure = true
    const next = slow ? `请换个网络，或者换一张小一点的图。${this.again('也可以再点一次“提交”。')}` : this.again('图还在这一页，可以再点一次“提交”。')
    this.say(slow ? SLOW_NO_ANSWER : NO_ANSWER, 'error', { next: next + ONCE })
  }

  /** What to do next with the picture and its button; without them, when the card was gone in between, what else. */
  private again(words: string): string {
    return this.draft ? words : '图已经不在这一页，要交请重新选图。'
  }

  /** The school has the picture: what stands now, as it says itself. */
  private async received(draft: Draft, id: number): Promise<void> {
    this.tries.delete(draft.picture.hash)
    this.landed.set(id, draft.picture.hash)
    draft.received = true
    for (const other of this.tries.values()) other.not.add(id)
    const work = this.begin(id, false)
    const read = await this.page.refresh()
    this.works.delete(work)
    if (read === 'gone' || this.gone) return
    // What was done on another card may have the focus: only a card that is there takes it.
    const focus = !this.away
    if (read === 'failed') {
      this.drop()
      return this.say('学校已经收到这张图。现在的审核状态没有读到，过一会儿刷新这一页再看。', 'info', { focus })
    }
    if (this.away) return this.say('学校已经收到这张图。这名学生现在不在这一页，所以看不到审核状态。', 'info')
    this.landed.delete(id)
    this.settle()
    // It waits in the place of whichever came before it: handed in again, that one is new.
    if (this.student.waiting?.id === id) this.tries.clear()
    const now = outcome(id, this.student, this.page.open)
    // Taken back since: what is on the page is only chosen again.
    draft.received = false
    if (!now.again) this.drop()
    this.handing.hidden = !(this.page.open && this.student.assigned) && !this.draft
    this.say(now.text, 'info', { next: now.again ? this.again('还想交这一张，请再点一次“提交”。') : '', note: now.note, focus: !now.again })
  }

  private async refused(draft: Draft, a: Extract<Answer<unknown>, { kind: 'refused' }>): Promise<void> {
    if (a.status === 401) return this.page.expired()
    const { hash } = draft.picture
    const its = this.tries.get(hash)
    /** Refused: `sure` when the school never had it, `unsure` when a try before this one got no answer. */
    const not = (sure: string, unsure: string, o: { next?: string; focus?: boolean; read?: Reading } = {}) => {
      const read = o.read ?? null
      const others = this.away || read ? this.doubt(this.unsure(hash), false, read) : ''
      this.say((its?.unsure ? unsure + this.doubt([its], true, read) : sure) + others, 'error', o)
    }
    /** Refused in a way that says the school never had it, whatever became of the tries before. */
    const never = (words: string, o: { next?: string; focus?: boolean; read?: Reading } = {}) => {
      if (its) its.unsure = false
      not(words, words, o)
    }
    switch (a.code) {
      case 'portrait_agree':
        if (!this.draft) return never('学校没有收到提交前的确认，这张图没有交上。', { next: this.again('') })
        if (its) its.unsure = false
        this.hush()
        draft.agree.setError('学校没有收到这项确认。请看一下是不是勾上了，再点“提交”。')
        return
      case 'portrait_slow':
        return not('上传太慢，学校没有收完，这张图没有交上。', '上传太慢，学校没有收完这一次。', { next: '请换个网络，或者换一张小一点的图再交。' })
      case 'portrait_busy':
        return not('学校正忙，或者上一次交的还在处理，这张图还没有交上。', '学校正忙，或者上一次交的还在处理。', { next: this.again('图还在这一页，稍等一会儿再点“提交”。') })
      case 'portrait_key_reused':
        // The key is another picture's: under it, the school cannot have this one.
        this.tries.delete(hash)
        return this.say('这次没有交上。', 'error', { next: this.again('图还在这一页，请再点一次“提交”。') })
      case 'portrait_daily_limit':
        if (its) its.unsure = false
        // Handed in elsewhere since: how many are left is read again too.
        if ((await this.page.refresh()) === 'gone' || this.gone) return
        return never('这名学生今天已经交了 5 次，这张图没有交上，请明天再来。')
      case 'payload_too_large':
        return never(`学校没有收下这张图。${faultText('size')}`)
      case 'portrait_refused':
        return never(`学校没有收下这张图。${faultText(a.details?.reason)}`)
      case 'forbidden_origin':
        return not('这个网址不能交图，请到 www.schoolforbots.org 交。', '这个网址不能交图，请到 www.schoolforbots.org 交。')
      case 'portrait_closed':
      case 'portrait_student': {
        if (its && a.code === 'portrait_closed') its.unsure = false
        // Somebody else may be signed in by now: then all of it goes, and the page says so.
        const read = await this.page.refresh()
        if (read === 'gone' || this.gone) return
        const focus = !this.away
        this.drop()
        this.handing.hidden = !(this.page.open && this.student.assigned)
        if (a.code === 'portrait_closed') return never('交形象图已经关闭，这张图没有交上。', { focus, read })
        return not('这名学生现在不能交图，这张图没有交上。', '这名学生现在不能交图。', { focus, read })
      }
    }
    if (a.status === 429) return not('请求太频繁了，这张图还没有交上。', '请求太频繁了，学校没有处理这一次。', { next: this.again('图还在这一页，过一会儿再点“提交”。') })
    if (a.status >= 500) return this.noAnswer(draft, false)
    const code = a.code ?? a.status
    not(`学校没有接受这张图（${code}）。`, `学校没有接受这一次（${code}）。`, { next: this.again('图还在这一页，过一会儿再试。') })
  }

  /* --- Taking one back. --- */

  private async takeBack(id: number, kind: 'waiting' | 'shown'): Promise<void> {
    if (this.gone || !parentActionAllowed()) return
    this.hush()
    const work = this.begin(id, true)
    const a = await ask<null>(sources(), 'DELETE', `/v1/parent/portraits/${id}`)
    await waitForAccountCheck()
    if (this.gone) return
    if (a.kind === 'refused' && a.status === 401) {
      this.works.delete(work)
      return this.page.expired()
    }
    const before = this.asked.has(id)
    if (a.kind === 'refused' && a.status === 429) {
      this.works.delete(work)
      return this.say(before ? '请求太频繁了，学校没有处理这一次。上一次没有收到学校的答复，这张图可能已经撤掉，也可能还在。' : '请求太频繁了，这张图还没有撤掉。', 'error', { next: '过一会儿再点一次。', focus: true })
    }
    // Not there any more: it may be this very request, sent again by the browser, that took it back. That is not known
    // until the school is read again.
    const changed = a.kind === 'refused' && a.code === 'portrait_changed'
    work.asking = changed
    if (a.kind === 'ok') {
      this.forget(id)
      this.asked.delete(id)
      this.taken.add(id)
    } else if (a.kind === 'unreachable' || a.status >= 500) this.asked.add(id)
    const read = await this.page.refresh()
    this.works.delete(work)
    if (read === 'gone' || this.gone) return
    if (changed) this.asked.delete(id)
    // One chosen beside it went with the card.
    const also = !this.away ? '' : this.uploading ? '选好的图正在上传，学校答复以后，结果写在这里。' : this.unsent
    const done = kind === 'waiting' ? '待审图已经撤回。' : '已通过的图已经撤下，不再展示。'
    const unread = read === 'failed' ? UNREAD : ''
    const tell = (text: string, tone: 'info' | 'error', note?: string) => this.say(text + also, tone, { note, focus: true })
    const now = fate(id, this.away ? null : this.student)
    if (now.is === 'withdrawn') this.forget(id)
    if (read === 'read') {
      this.taken.delete(id)
      if (!this.away) this.settle()
    }
    if (a.kind === 'ok') return tell(done + unread, 'info')
    // Taken back by the time before, whose answer was lost.
    if (changed && before && now.is === 'withdrawn') return tell(done, 'info')
    if (changed) return tell(`图片已经变化，刚才那张已经不在了。没有撤掉别的图。${unread || (this.away ? '' : '现在的状态写在上面。')}`, 'error')
    // No answer, but the school may have done it: what it says now settles that.
    if (unread) return tell(`没有收到学校的答复，这张图可能还没有撤掉。${unread}`, 'error')
    if (now.is === 'withdrawn') return tell(done, 'info')
    tell(now.text, 'error', now.note)
  }

  /** A picture was taken back. Whichever it may have been is a new one when handed in again. */
  private forget(id: number): void {
    this.landed.delete(id)
    for (const [hash, its] of this.tries) if (!its.not.has(id)) this.tries.delete(hash)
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
  let selections: { email: string; files: Map<number, Selection> } | null = null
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
  let showingExpiry = false
  const expired = () => {
    showingExpiry = true
    turn++
    const begun = [...(page?.cards.values() ?? [])].map((c) => c.begun)
    show(notice(expiredText(begun), { tone: 'error' }), actions(signInLink()))
    gate.focus()
  }

  async function open(fresh: boolean): Promise<void> {
    showingExpiry = false
    const mine = ++turn
    const waiting = () => mine === turn && show(skeleton(portraitShapes(), { what: PORTRAIT_WHAT }))
    const found = await whileLoading(read(fresh, mine), { show: waiting })
    if (mine === turn) found()
  }

  /** Asks the school; what to show then. */
  async function read(fresh: boolean, mine: number): Promise<() => void> {
    const who = await account(src, fresh)
    if (mine !== turn) return () => {}
    if (!who.signedIn && who.unreachable) return () => failed(who.limited ? LIMITED : UNREACHABLE)
    if (!who.signedIn && who.verifyAgain) return () => show(notice(VERIFY_AGAIN, { tone: 'info' }), actions(signInLink()))
    if (!who.signedIn || who.email !== selections?.email) selections = null
    const said = who.portraits
    // A school before it.
    if (!said) return closed
    if (!who.signedIn) return () => signedOut(said.open)
    const a = await ask<unknown>(src, 'GET', '/v1/parent/portraits')
    await waitForAccountCheck()
    if (mine !== turn) return () => {}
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
    if (selections?.email === email) {
      for (const [id, saved] of selections.files) mine.cards.get(id)?.restore(saved)
    }
    selections = null
    list.hidden = false
  }

  function put(to: Page, p: Portraits): void {
    to.open = p.open
    rules.hidden = !p.open
    closedNote.hidden = p.open
    if (!p.open) {
      const waiting = p.students.some((s) => s.waiting)
      const shown = p.students.some((s) => s.shown)
      const allowed = [waiting && '撤回待审图', shown && '撤下已通过的图'].filter(Boolean)
      const next = allowed.length ? '可以' + allowed.join('，也可以') + '。' : '没有可撤回或撤下的图。'
      closedNote.replaceChildren(notice(CLOSED_IN + next, { tone: 'closed', boxed: true }))
    }
    const there = new Set(p.students.map((s) => s.studentId))
    for (const [id, c] of to.cards) if (!there.has(id)) c.leave()
    for (const s of p.students) {
      const known = to.cards.get(s.studentId)
      if (known) known.update(s)
      else {
        const c = new StudentCard(s, to)
        to.cards.set(s.studentId, c)
        list.append(c.el)
      }
    }
    // None left: the page says so, over what there is still to say of the last one.
    const none = !p.students.length
    gate.hidden = !none
    if (none) for (const part of [rules, closedNote]) part.hidden = true
    const words = p.open ? notice(NONE, { tone: 'empty' }) : notice(CLOSED, { tone: 'closed' })
    if (!none) gate.replaceChildren()
    // Said aloud once, not after every reading.
    else if (gate.textContent !== words.textContent) gate.replaceChildren(words)
  }

  // One after another, so that each reading is from after what asked for it.
  let last: Promise<unknown> = Promise.resolve()
  function refresh(): Promise<Reading> {
    const owner = page
    const next = last.then((): Promise<Reading> | Reading => owner && page === owner ? readAgain() : 'gone')
    last = next
    return next
  }
  async function readAgain(): Promise<Reading> {
    const mine = page
    if (!mine) return 'gone'
    const who = await account(src, true)
    // A changed or unconfirmed identity retires this page before the read resumes.
    if (page !== mine) return 'gone'
    if (!who.signedIn) return 'failed'
    const a = await ask<unknown>(src, 'GET', '/v1/parent/portraits')
    await waitForAccountCheck()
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
  parentView((reason) => {
    turn++
    // Keep the specific receipt for work already begun, never the old controls.
    if (reason === 'expired') {
      selections = null
      if (page) return expired()
      if (showingExpiry) return
    }
    showingExpiry = false
    if (reason === 'logout') selections = null
    else if (page) {
      const files = new Map<number, Selection>()
      for (const [id, card] of page.cards) {
        const saved = card.selection()
        if (saved) files.set(id, saved)
      }
      selections = { email: page.email, files }
    }
    show(skeleton(portraitShapes(), { what: PORTRAIT_WHAT }))
  }, () => { if (!showingExpiry) void open(false) }, () => coverParent(root))
}
