// The replays page (/replays/) in the browser: only for a signed-in parent, and only their own students. Signed out,
// a sentence and the way to sign in (and back here after). Signed in: the student (chosen at once when there is one;
// ?student= for another), the kind (上课, 斗地主 or 点球大战, ?kind=), and the list, newest first, 20 at a time. A
// replay opens in the page (?session=<id>, ?game=<id> or ?match=<id>), and the browser's back button returns to the
// list. A parent with a few
// students picks one on a switch; with more, from a menu (`childPicker()`); a replay says whose it is when there are
// several.
import { account, coverParent, waitForAccountCheck, parentView, canSignIn, signInHref, sources, type ParentChild, type Sources } from '../parent/account'
import { badge } from '../ui/badge'
import { button, setButtonDisabled, setButtonLabel } from '../ui/button'
import { notice } from '../ui/notice'
import { menu, enhanceMenu } from '../ui/menu'
import { rowLink } from '../ui/row-link'
import { enhanceReplay, replay, type ReplayController } from '../ui/replay'
import { enhanceSegmented, segmented, type SegmentedController } from '../ui/segmented'
import { linesNode, rowNode, skeleton, stackNode, whileLoading, wordNode, blockNode, segmentedNode, type SkeletonNode } from '../ui/skeleton'
import { classSide, classSteps, drawClassStep, sessionHours, sessionMeta, sessionTitle } from './class-replay'
import { drawGameStep, gameLine, gameSteps, gameWhen, signed } from './doudizhu-replay'
import { avatar, el, personInput, personText, withLine } from './people'
import { footballItem, footballView } from './football-replay'
import { studentName, studentNameLabel, type StudentNameInput } from '../ui/student-name'
import {
  chooseChild,
  readClassList,
  readClassReplay,
  readFootballList,
  readFootballReplay,
  readGameList,
  readGameRecord,
  replaysHref,
  wantedFrom,
  type ClassReplay,
  type ClassSession,
  type FootballReplay,
  type FootballSummary,
  type GameRecord,
  type GameSummary,
  type Page,
  type Read,
  type ReplayKind,
  type Seat,
} from './replays'

/** What the placeholders say is read. */
export const REPLAYS_WHAT = '回放'

const PAGE_TITLE = '回放 · 机器人校园 School for Bots'

/** While the parent's sign-in and their students are read: the two switches, then a few lines of the list. */
export function pageShapes(): SkeletonNode[] {
  return [stackNode(segmentedNode([6, 6]), segmentedNode([4, 5])), ...listShapes()]
}

/** While a list is read. */
export function listShapes(): SkeletonNode[] {
  const row = (w: number) => rowNode(linesNode(2, { widths: [w, w - 20] }), wordNode(4))
  return [stackNode(row(70), row(60), row(75), row(55))]
}

/** While a replay is read: its heading and the picture. */
export function replayShapes(): SkeletonNode[] {
  return [stackNode(linesNode(1, { widths: [40] }), linesNode(1, { widths: [65] })), blockNode(18)]
}

/* --- The states, in words. --- */

export const SIGNED_OUT = '登录后可以看自家孩子的回放。'
/** The button under a list that loads the next 20, counted as the kind is: classes, games, matches. */
export const MORE: Record<ReplayKind, string> = { class: '再看 20 节', doudizhu: '再看 20 局', football: '再看 20 场' }

export const EMPTY: Record<ReplayKind, string> = { class: '最近 7 天没有上课回放。', doudizhu: '还没有打过斗地主。', football: '还没有踢过点球大战。' }
export const NOT_FOUND = '找不到这份回放。'
export const UNREACHABLE = '暂时读不到回放，过一会儿再来看看。'

/** Signed out: the sentence, and the way to sign in and come back to `here`. */
export function signedOutBody(here: string): HTMLElement {
  const box = el('div', 'gate')
  box.append(notice(SIGNED_OUT, { tone: 'info', center: true }), button({ label: '去登录', href: signInHref(here), variant: 'strong', size: 'lg' }))
  return box
}

/* --- The student. --- */

/** Up to this many students, a switch shows them all; more, and they are in a menu. */
export const SWITCH_MOST = 3

export type ChildPicker = { kind: 'one' | 'switch' | 'menu'; node: HTMLElement }

const childName = (c: ParentChild, className: string): StudentNameInput => ({ name: c.displayName, studentId: c.studentId, className })

/**
 * How the parent picks a student: one student is named; up to `SWITCH_MOST`, a switch (a radio group, each option
 * the student's name and number); more, a menu: its button shows the one chosen (heard as "选孩子：阿杰家的小鱼，学号
 * 0037"), its rows link to each one's list (the one chosen marked), so a long list of long names stays in its place.
 */
export function childPicker(children: ParentChild[], chosen: ParentChild, kind: ReplayKind): ChildPicker {
  if (children.length === 1) {
    const one = el('p', 'child-one')
    one.append(studentName(childName(children[0], 'child-name')))
    if (children[0].divisionName) one.append(badge(children[0].divisionName, { tone: 'outline', size: 'sm' }))
    return { kind: 'one', node: one }
  }
  if (children.length <= SWITCH_MOST) {
    const node = segmented({
      label: '选孩子',
      options: children.map((c) => ({ value: String(c.studentId), label: studentName({ ...childName(c, 'child-option'), cut: 'plain' }), ariaLabel: studentNameLabel(childName(c, '')) })),
      value: String(chosen.studentId),
    })
    return { kind: 'switch', node }
  }
  const label = el('span', 'child-chosen')
  label.append(el('span', 'sr-only', '选孩子：'), studentName(childName(chosen, 'child-name')))
  const node = menu({
    id: 'replays-child',
    label,
    variant: 'secondary',
    className: 'child-menu',
    items: children.map((c) => ({ label: studentName(childName(c, 'child-name')), href: replaysHref({ student: c.studentId, kind }), current: c.studentId === chosen.studentId })),
  })
  node.querySelectorAll<HTMLAnchorElement>('.ui-menu__item').forEach((a, i) => (a.dataset.student = String(children[i].studentId)))
  return { kind: 'menu', node }
}

/** Whose replay this is, above it, for a parent with several students. */
export function whoseLine(c: ParentChild): HTMLElement {
  const p = el('p', 'rv-who')
  p.append(studentName(childName(c, 'rv-who-name')), el('span', 'rv-who-tail', '的回放'))
  return p
}

/* --- The lists. --- */

const kindNames: Record<ReplayKind, string> = { class: '上课', doudizhu: '斗地主', football: '点球大战' }

/** A page of one of the lists. */
export type ListPage = Page<ClassSession> | Page<GameSummary> | Page<FootballSummary>

/**
 * A class in the list: what was taught, when and where; one row that opens its replay (the shared row link, a play
 * mark at its end), named for screen readers 看回放：<what was taught>，<when and where>.
 */
export function classItem(s: ClassSession, student: number, now: Date = new Date()): HTMLLIElement {
  const li = el('li', 'rp-row')
  const title = sessionTitle(s)
  const meta = `${sessionMeta(s, now)} · ${sessionHours(s)}`
  const main = el('span', 'rp-main')
  main.append(el('span', 'rp-title', title), el('span', 'rp-meta', meta))
  const a = rowLink({ href: replaysHref({ student, session: s.sessionId }), label: `看回放：${title}，${meta}`, className: 'rp-link' }, [main])
  a.dataset.open = `session:${s.sessionId}`
  li.append(a)
  return li
}

/** Who else was at a game's table: 同桌, then each with their avatar and number, a sparring bot marked 陪练. */
export function tableMates(others: Seat[]): HTMLElement {
  return withLine(
    '同桌',
    others.map((s) => {
      const mate = el('span', 'rp-mate')
      mate.append(s.bot ? avatar({ kind: 'sparring' }, 'sm') : avatar(s, 'sm'), studentName(personInput(s, { className: 'rp-mate-name' })))
      if (s.bot) mate.append(badge('陪练', { tone: 'soft', size: 'sm' }))
      return mate
    }),
  )
}

/**
 * A game in the list: when, the student's side and result, who else was at the table, the score; one row that opens
 * its replay (the shared row link, a play mark at its end), named for screen readers 看回放：<side and result>，<when>，
 * 和 <table mates> 同桌，<score>.
 */
export function gameItem(g: GameSummary, student: number, now: Date = new Date()): HTMLLIElement {
  const li = el('li', 'rp-row')
  const line = gameLine(g)
  const main = el('span', 'rp-main')
  const title = el('span', 'rp-title', `${line.role} · ${line.result}`)
  if (line.won !== null) li.dataset.won = String(line.won)
  const meta = [gameWhen(g.endedAt, now), `倍数 ×${g.multiplier}`]
  if (!g.ranked) meta.push('不计排名')
  main.append(title, el('span', 'rp-meta', meta.join(' · ')))
  if (g.others) main.append(tableMates(g.others))
  const score = el('span', 'rp-score', `${signed(g.score)} 分`)
  const said = [`${line.role} · ${line.result}`, meta.join(' · ')]
  if (g.others) said.push(`和 ${g.others.map((o) => (o.bot ? `${personText(o)}（陪练）` : personText(o))).join('、')} 同桌`)
  said.push(`${signed(g.score)} 分`)
  const a = rowLink({ href: replaysHref({ student, game: g.gameId }), label: `看回放：${said.join('，')}`, className: 'rp-link' }, [main, score])
  a.dataset.open = `game:${g.gameId}`
  li.append(a)
  return li
}

/** The items of a page of the list (to add to a list already shown). */
export function listItems(kind: ReplayKind, page: ListPage, student: number, now: Date = new Date()): HTMLLIElement[] {
  if (kind === 'class') return (page as Page<ClassSession>).items.map((s) => classItem(s, student, now))
  if (kind === 'football') return (page as Page<FootballSummary>).items.map((f) => footballItem(f, student))
  return (page as Page<GameSummary>).items.map((g) => gameItem(g, student, now))
}

/** Reads the first page of a list (`before` null), or the one after. */
export function readList(src: Sources, kind: ReplayKind, student: number, before: number | null = null): Promise<Read<ListPage>> {
  if (kind === 'class') return readClassList(src, student, before)
  if (kind === 'football') return readFootballList(src, student, before)
  return readGameList(src, student, before)
}

/** What stands where the list would be: the first page, or the sentence for why not. */
export function listBody(kind: ReplayKind, read: Read<ListPage>, student: number, now: Date = new Date()): HTMLElement {
  if (read.kind === 'unreachable') return notice(UNREACHABLE, { tone: 'error' })
  if (read.kind === 'not-found') return notice('找不到这位学生的回放。', { tone: 'empty' })
  if (read.kind === 'signed-out') return notice(SIGNED_OUT, { tone: 'info' })
  if (!read.value.items.length) return notice(EMPTY[kind], { tone: 'empty' })
  const ol = el('ol', 'rp-list')
  ol.setAttribute('aria-label', `${kindNames[kind]}回放`)
  ol.append(...listItems(kind, read.value, student, now))
  return ol
}

/* --- A replay. --- */

/** A class's replay: what was taught and when, the player with the classroom, and the record beside it. */
export function classView(r: ClassReplay, own: number, o: { autoplay?: boolean } = {}): { node: HTMLElement; player: ReplayController | null } {
  const box = el('article', 'replay-view class-view')
  const title = el('h2', 'rv-title', sessionTitle(r))
  title.tabIndex = -1
  box.append(el('p', 'rv-meta', `${sessionMeta(r)} · ${sessionHours(r)}`), title)
  const steps = classSteps(r)
  if (!steps.length) {
    box.append(notice('这节课没有可以回放的内容。', { tone: 'empty' }))
    return { node: box, player: null }
  }
  const layout = el('div', 'cr-layout')
  const root = replay({ label: `${sessionTitle(r)}的回放` })
  root.classList.add('class-replay')
  let player: ReplayController | null = null
  // A step picked in the record: shown there, the player paused on it.
  const side = classSide(r, steps, own, (i) => player?.goTo(i))
  layout.append(root, side.node)
  box.append(layout)
  player = enhanceReplay(root, {
    steps,
    render: (stage, i, _s, ctx) => drawClassStep(stage, r, steps, own, i, ctx),
    onStep: (i, _s, ctx) => side.update(i, ctx.instant),
    // The classroom is a fixed height of its own (class-room.css): only the caption is measured.
    steadyStage: false,
    autoplay: o.autoplay,
  })
  return { node: box, player }
}

/** A game's replay: when it was played, and the player with its steps. */
export function gameView(r: GameRecord, own: number, o: { autoplay?: boolean } = {}): { node: HTMLElement; player: ReplayController } {
  const box = el('article', 'replay-view game-view')
  const title = el('h2', 'rv-title', '斗地主')
  title.tabIndex = -1
  const meta = [gameWhen(r.endedAt)]
  if (!r.result.ranked) meta.push('不计排名')
  box.append(el('p', 'rv-meta', meta.join(' · ')), title)
  const steps = gameSteps(r, own)
  const root = replay({ label: '这局斗地主的回放' })
  root.classList.add('game-replay')
  box.append(root)
  const player = enhanceReplay(root, {
    steps,
    timing: { fixedMs: 1400 },
    render: (stage, i, _s, ctx) => drawGameStep(stage, r, steps, own, i, ctx),
    autoplay: o.autoplay,
  })
  return { node: box, player }
}

/* --- The page. --- */

export function mountReplaysPage(): void {
  const root = document.querySelector<HTMLElement>('[data-replays-page]')
  if (!root) return
  const body = root.querySelector<HTMLElement>('[data-body]')!
  const listBox = root.querySelector<HTMLElement>('[data-list]')!
  const childrenBox = root.querySelector<HTMLElement>('[data-children]')!
  const kindsBox = root.querySelector<HTMLElement>('[data-kinds] .ui-segmented')!
  const items = root.querySelector<HTMLElement>('[data-items]')!
  const more = root.querySelector<HTMLElement>('[data-more]')!
  const view = root.querySelector<HTMLElement>('[data-replay-view]')!
  const replayBox = root.querySelector<HTMLElement>('[data-replay]')!
  const back = root.querySelector<HTMLAnchorElement>('[data-back]')!
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  const src = sources()

  let children: ParentChild[] = []
  let student: ParentChild | null = null
  let kind: ReplayKind = 'class'
  let nextBefore: number | null = null
  let asked = 0
  let player: ReplayController | null = null
  let open: string | null = null
  let kinds: SegmentedController | null = null

  const here = () => location.pathname + location.search
  const showGate = (node: HTMLElement) => {
    player?.destroy()
    player = null
    listBox.hidden = true
    view.hidden = true
    body.hidden = false
    body.replaceChildren(node)
  }
  let turn = 0
  const clear = () => {
    ++turn
    ++asked
    open = student = nextBefore = null
    children = []
    childrenBox.replaceChildren()
    items.replaceChildren()
    replayBox.replaceChildren()
    back.removeAttribute('href')
    more.hidden = true
    setButtonDisabled(more, false)
    document.title = PAGE_TITLE
    showGate(skeleton(listShapes(), { what: REPLAYS_WHAT }))
  }
  const signedOut = () => {
    clear()
    showGate(signedOutBody(here()))
  }

  const listHref = () => replaysHref({ student: student?.studentId ?? null, kind })

  // The list, or a replay, as the address says.
  const showList = (focusOpen: string | null) => {
    player?.destroy()
    player = null
    const was = open
    open = null
    replayBox.replaceChildren()
    view.hidden = true
    body.hidden = true
    listBox.hidden = false
    document.title = PAGE_TITLE
    kinds?.refresh()
    const target = focusOpen ?? was
    if (focusOpen !== null && target) items.querySelector<HTMLElement>(`[data-open="${target}"]`)?.focus()
  }

  async function loadList() {
    if (!student) return
    const mine = ++asked
    const id = student.studentId
    more.hidden = true
    setButtonLabel(more, MORE[kind])
    const answer = await whileLoading(readList(src, kind, id), { show: () => mine === asked && items.replaceChildren(skeleton(listShapes(), { what: REPLAYS_WHAT })) })
    await waitForAccountCheck()
    if (mine !== asked) return
    if (answer.kind === 'signed-out') return signedOut()
    items.replaceChildren(listBody(kind, answer, id))
    nextBefore = answer.kind === 'ok' ? answer.value.nextBefore : null
    more.hidden = nextBefore === null
  }

  more.addEventListener('click', async () => {
    if (!student || nextBefore === null) return
    const mine = asked
    const id = student.studentId
    setButtonDisabled(more, true)
    const answer = await readList(src, kind, id, nextBefore)
    await waitForAccountCheck()
    if (mine !== asked) return
    setButtonDisabled(more, false)
    if (answer.kind === 'signed-out') return signedOut()
    if (answer.kind !== 'ok') {
      items.querySelector('.more-failed')?.remove()
      items.append(notice('读不到更多回放，过一会儿再试。', { tone: 'error', className: 'more-failed' }))
      return
    }
    items.querySelector('.more-failed')?.remove()
    const ol = items.querySelector('.rp-list')
    const added = listItems(kind, answer.value, id)
    ol?.append(...added)
    nextBefore = answer.value.nextBefore
    more.hidden = nextBefore === null
    // Keep the keyboard where the reader was: on the first of the new ones.
    if (more.hidden) added[0]?.querySelector('a')?.focus()
  })

  const showReplay = async (w: { session: number | null; game: number | null; match: number | null }, focus: boolean) => {
    if (!student) return
    const mine = turn
    const key = w.match ? `match:${w.match}` : w.game ? `game:${w.game}` : `session:${w.session}`
    player?.destroy()
    player = null
    open = key
    listBox.hidden = true
    body.hidden = true
    view.hidden = false
    back.href = listHref()
    const id = student.studentId
    const read: Promise<Read<ClassReplay> | Read<GameRecord> | Read<FootballReplay>> = w.match
      ? readFootballReplay(src, id, w.match)
      : w.game
        ? readGameRecord(src, id, w.game)
        : readClassReplay(src, id, w.session!)
    const answer = await whileLoading(read, { show: () => mine === turn && open === key && replayBox.replaceChildren(skeleton(replayShapes(), { what: REPLAYS_WHAT })) })
    await waitForAccountCheck()
    if (mine !== turn || open !== key) return
    if (answer.kind === 'signed-out') return signedOut()
    if (answer.kind === 'not-found') return void replayBox.replaceChildren(notice(NOT_FOUND, { tone: 'empty' }))
    if (answer.kind === 'unreachable') return void replayBox.replaceChildren(notice(UNREACHABLE, { tone: 'error' }))
    const autoplay = !still.matches
    const made = w.match
      ? footballView(answer.value as FootballReplay, { autoplay })
      : w.game
        ? gameView(answer.value as GameRecord, id, { autoplay })
        : classView(answer.value as ClassReplay, id, { autoplay })
    if (children.length > 1) made.node.prepend(whoseLine(student))
    player = made.player
    replayBox.replaceChildren(made.node)
    const name = w.match ? '点球大战' : w.game ? '斗地主' : sessionTitle(answer.value as ClassReplay)
    document.title = `${name}的回放 · ${PAGE_TITLE}`
    if (focus) made.node.querySelector<HTMLElement>('.rv-title, .match-title')?.focus()
  }

  // The student: their name when one, a switch when a few, a menu when more (childPicker()).
  const chooseStudent = (id: number) => {
    student = children.find((c) => c.studentId === id) ?? student
    history.replaceState(null, '', listHref())
    void loadList()
  }
  const drawChildren = (focus = false) => {
    const picker = childPicker(children, student!, kind)
    childrenBox.replaceChildren(picker.node)
    if (picker.kind === 'switch') enhanceSegmented(picker.node, { onChange: (v) => chooseStudent(Number(v)) })
    if (picker.kind !== 'menu') return
    const m = enhanceMenu(picker.node)
    if (focus) m.button.focus()
    // A row picked: that student's list here, without leaving the page (a click with a key held opens it apart).
    m.panel.addEventListener('click', (e) => {
      const a = (e.target as Element | null)?.closest<HTMLAnchorElement>('a[data-student]')
      if (!a || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      e.preventDefault()
      m.close()
      chooseStudent(Number(a.dataset.student))
      drawChildren(true)
    })
  }

  // A replay opened from the list: a new entry in the history, so the back button returns to the list.
  items.addEventListener('click', (e) => {
    const a = (e.target as Element | null)?.closest<HTMLAnchorElement>('a[data-open]')
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    history.pushState({ fromList: true }, '', a.href)
    void showReplay(wantedFrom(new URL(a.href).search), true)
  })
  back.addEventListener('click', (e) => {
    e.preventDefault()
    const from = open
    if ((history.state as { fromList?: boolean } | null)?.fromList) history.back()
    else {
      history.replaceState(null, '', back.href)
      const hadList = items.querySelector('.rp-list, .ui-notice')
      showList(from)
      if (!hadList) void loadList()
    }
  })
  addEventListener('popstate', async () => {
    const mine = turn
    await waitForAccountCheck()
    if (mine !== turn) return
    const w = wantedFrom(location.search)
    if (!student) return
    const next = chooseChild(children, w.student)
    const changed = next?.studentId !== student.studentId || w.kind !== kind
    if (w.session || w.game || w.match) return void showReplay(w, true)
    if (changed && next) {
      student = next
      kind = w.kind
      drawChildren()
      kinds?.select(kind, { silent: true })
      showList(null)
      return void loadList()
    }
    showList(open)
    if (!items.hasChildNodes()) void loadList()
  })

  if (!canSignIn(location.hostname)) {
    showGate(notice('这是网站的预览，不能登录。请到 www.schoolforbots.org 看回放。', { tone: 'closed', center: true }))
    return
  }

  parentView(clear, async () => {
    const mine = ++turn
    const a = await account(src)
    if (mine !== turn) return
    if (!a.signedIn) {
      if (a.unreachable) return showGate(notice(UNREACHABLE, { tone: 'error', center: true }))
      return signedOut()
    }
    children = a.children
    if (!children.length) return showGate(notice('这个邮箱名下还没有学生。给学生报名以后，这里会有它的回放。', { tone: 'empty', center: true }))
    const w = wantedFrom(location.search)
    student = chooseChild(children, w.student)!
    kind = w.kind
    drawChildren()
    kinds ??= enhanceSegmented(kindsBox, {
      onChange: (v) => {
        kind = v === 'doudizhu' || v === 'football' ? v : 'class'
        history.replaceState(null, '', listHref())
        // The menu's rows link to each student's list of this kind.
        if (children.length > SWITCH_MOST) drawChildren()
        void loadList()
      },
    })
    kinds.select(kind, { silent: true, animate: false })
    if (w.session || w.game || w.match) {
      // The list behind it is read when the reader goes back to it.
      void showReplay(w, false)
      return
    }
    // The address as it is now: the student and kind shown (the first student when it named none, or another's).
    history.replaceState(null, '', listHref())
    showList(null)
    void loadList()
  }, () => {
    const before = player
    const playing = before?.playing
    const title = document.title
    before?.pause()
    document.title = PAGE_TITLE
    const uncover = coverParent(root)
    return (restore) => {
      uncover(restore)
      if (!restore || before !== player) return
      document.title = title
      if (playing) before?.play()
    }
  })
}
