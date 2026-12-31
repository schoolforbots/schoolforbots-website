// A parent's sign-in to the site, and what it lets them do (like the poetry club's
// poems). The school keeps the signed-in state in an HttpOnly cookie on its own
// host; the site stores no credentials, and only asks with `credentials: 'include'`.
//
// Every path the site calls for this is here, so the school's interface is matched in
// one place:
//   POST   /v1/parent/login/code             { email }          → 200 { sent }
//   POST   /v1/parent/login                  { email, code }    → 200 { email, expiresAt, children }, sets the cookie (sfb_parent)
//                                                                  400 code_invalid, 410 code_expired, 429 code_attempts_exceeded
//   GET    /v1/parent/me                                         → 200 { email, expiresAt, children } | 401 not_logged_in
//                                                                  (both, and the sign-in, with questionnaire: { open }, in the 401 inside
//                                                                  `error`; a school before the questionnaire leaves it out;
//                                                                  /me also with portraits: { open, kept }, in the 401 { open })
//   POST   /v1/parent/logout                                     → 204, clears it
//   (a failure's body is { error: { code, message } }; the code: 429 resend_too_soon or rate_limited; a page from another site: 403 forbidden_origin)
//   PUT    /v1/clubs/poetry/chain/poems/{id}/like                → 200 { likes, liked }; 409 like_closed, 401, 404
//   DELETE /v1/clubs/poetry/chain/poems/{id}/like                → 200 { likes, liked }
//   PUT    /v1/clubs/art/pictures/{id}/like                      → 200 { likes, liked }; 401, 404, 503 club_closed
//   DELETE /v1/clubs/art/pictures/{id}/like                      → 200 { likes, liked }
//   GET    /v1/parent/questionnaire                              → 200 { open: false } | { open: true, account, form, latest }; 401
//   POST   /v1/parent/questionnaire/submissions                  { account, version, key, answers } → 201 { submittedAt }, or 200 for one it has;
//                                                                  the refusals are in questionnaire-mount.ts
//   GET    /v1/parent/portraits                                  → 200 { open, students } (portrait.ts); 401
//   GET    /v1/parent/portraits/{id}/image                       → the picture, for this parent only
//   POST   /v1/parent/students/{id}/portraits?key=&agreed=true   the file itself → 201 { id }, or 200 for one it has (upload.ts);
//                                                                  the refusals are in portrait-mount.ts
//   DELETE /v1/parent/portraits/{id}                             → 204; 409 portrait_changed
import { site } from '../../config/site'
import type { Division } from '../school/next-school-day'
import { errorCode } from '../school/error-code'
import { logoutBarrier } from './logout'
import { dropDraft } from './questionnaire-draft'

export interface Sources {
  api: string
  timeoutMs: number
  fetch: typeof fetch
}

export const sources = (): Sources => ({ api: site.api, timeoutMs: site.statusTimeoutMs, fetch: (input, init) => fetch(input, init) })

export type Answer<T> =
  | { kind: 'ok'; body: T }
  /** The school said no: its status and error code (`code_invalid`, `like_closed`…). */
  | { kind: 'refused'; status: number; code: string | null; /** What else its `error` says, when it does. */ details?: Record<string, unknown> }
  | { kind: 'unreachable' }

/** Asks the school with the parent's cookie. JSON in and out; never throws. */
export async function ask<T>(src: Sources, method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown, controller = new AbortController()): Promise<Answer<T>> {
  const timer = setTimeout(() => controller.abort(), src.timeoutMs)
  try {
    const res = await src.fetch(`${src.api}${path}`, {
      method,
      credentials: 'include',
      ...(path === '/v1/parent/me' ? { cache: 'no-store' as const } : {}),
      signal: controller.signal,
      ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    })
    const text = await res.text()
    let json: unknown = null
    try {
      json = text ? JSON.parse(text) : null
    } catch {
      json = null
    }
    if (!res.ok) {
      const details = errorDetails(json)
      return { kind: 'refused', status: res.status, code: errorCode(json), ...(details ? { details } : {}) }
    }
    return { kind: 'ok', body: json as T }
  } catch {
    return { kind: 'unreachable' }
  } finally {
    clearTimeout(timer)
  }
}

/** What a refusal's `error` carries besides its code and message; null when nothing. */
export function errorDetails(json: unknown): Record<string, unknown> | null {
  const error = (json as { error?: unknown } | null)?.error
  if (typeof error !== 'object' || error === null) return null
  const { code: _code, message: _message, ...rest } = error as Record<string, unknown>
  return Object.keys(rest).length ? rest : null
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** The address as typed, trimmed; null when it is not one. */
export function parseEmail(input: string): string | null {
  const email = input.trim()
  return EMAIL.test(email) && email.length <= 254 ? email : null
}

/** The six digits as typed, spaces and all; null when they are not six digits. */
export function parseCode(input: string): string | null {
  const code = input.replace(/\s/g, '')
  return /^\d{6}$/.test(code) ? code : null
}

/**
 * Whether this page can sign in at all: the school's cookie is set only for its own site, so a page served from
 * elsewhere (a preview of the site) would never be sent it. Local development against a mock school is allowed.
 */
export function canSignIn(hostname: string): boolean {
  return hostname === 'schoolforbots.org' || hostname.endsWith('.schoolforbots.org') || hostname === 'localhost' || hostname.startsWith('127.')
}

/** A path on this site to go back to after signing in; anything else (another site, a scheme) is the homepage. */
export function safeNext(next: string | null): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return '/'
  return next
}

// ---------------------------------------------------------------------------

/** A student enrolled with the parent's address, as `GET /v1/parent/me` lists them (by student number). */
export interface ParentChild {
  studentId: number
  displayName: string
  division: Division | null
  divisionName: string | null
  status: string
}

const DIVISIONS: readonly string[] = ['primary', 'junior', 'senior']

/** The students in a `ParentMe`; the ones that cannot be read left out, and none from a school before the list. */
export function parseChildren(v: unknown): ParentChild[] {
  if (!Array.isArray(v)) return []
  const out: ParentChild[] = []
  for (const c of v) {
    if (typeof c !== 'object' || c === null) continue
    const o = c as Record<string, unknown>
    if (typeof o.studentId !== 'number' || !Number.isInteger(o.studentId) || o.studentId < 1 || typeof o.displayName !== 'string') continue
    const division = DIVISIONS.includes(o.division as string) ? (o.division as Division) : null
    out.push({
      studentId: o.studentId,
      displayName: o.displayName,
      division,
      divisionName: division && typeof o.divisionName === 'string' ? o.divisionName : null,
      status: typeof o.status === 'string' ? o.status : '',
    })
  }
  return out
}

/**
 * Signed out also when the school could not be asked (`unreachable`): pages that only show a link may treat both alike.
 * `questionnaire`: whether the parents' questionnaire is open; not there when it is closed, or the school predates it.
 * `portraits`: whether the school takes the students' pictures now, and whether it keeps any of this parent's (waiting or
 * passed), who may then still take it back; not there when the school predates them.
 */
export type Account =
  | { signedIn: true; email: string; children: ParentChild[]; questionnaire?: true; portraits?: PortraitsSaid }
  | { signedIn: false; verifyAgain?: true; unreachable?: boolean; /** Refused for asking too often. */ limited?: true; questionnaire?: true; portraits?: PortraitsSaid }

export interface PortraitsSaid {
  open: boolean
  kept: boolean
}

type MeBody = { email?: unknown; children?: unknown; questionnaire?: unknown; portraits?: unknown }

const openIn = (v: unknown): { questionnaire?: true } =>
  typeof v === 'object' && v !== null && (v as { open?: unknown }).open === true ? { questionnaire: true } : {}

const portraitsIn = (v: unknown): { portraits?: PortraitsSaid } => {
  const said = v as { open?: unknown; kept?: unknown } | null | undefined
  return typeof said?.open === 'boolean' ? { portraits: { open: said.open, kept: said.kept === true } } : {}
}

/** Whether a parent has a way in to their students' pictures: while they are taken, or there is one to take back. */
export const seesPortraits = (a: Account): boolean => a.signedIn && !!a.portraits && (a.portraits.open || a.portraits.kept)

const accountOf = (a: Answer<MeBody>, email?: string): Account => {
  if (a.kind === 'unreachable') return { signedIn: false, unreachable: true }
  if (a.kind === 'refused') {
    if (a.status === 401) return { signedIn: false, ...openIn(a.details?.questionnaire), ...portraitsIn(a.details?.portraits) }
    return { signedIn: false, unreachable: true, ...(a.status === 429 ? { limited: true } : {}) }
  }
  const found = typeof a.body?.email === 'string' ? a.body.email.trim() : email
  return found ? { signedIn: true, email: found, children: parseChildren(a.body?.children), ...openIn(a.body?.questionnaire), ...portraitsIn(a.body?.portraits) } : { signedIn: false, unreachable: true }
}

let current: Promise<Account> | null = null
let displayed: Account | undefined
/** The question on its way to the school, so that parts of a page asking again together ask once. */
let asking: Promise<Account> | null = null
const watchers = new Set<(a: Account) => void>()
/** Signed out from this page, and nobody signed in on it since. */
let out = false

// A background tab can keep its DOM and its tasks even when it never enters the back/forward
// cache. Retire the whole view synchronously, before the next paint, not after /me answers.
type Boundary = 'away' | 'changed' | 'expired' | 'signing-out' | 'logout'
type FinishCheck = (restore: boolean) => void
type View = { clear(reason: Boundary): void; resume(): void; cover?: () => FinishCheck }
const views = new Set<View>()
let checking: { done: Promise<void>; release(): void; finish: FinishCheck[] } | undefined
let hadSession = false
// Cross-window checks use the same school (including a test double) as this page.
let school: Sources | undefined
let left = 0
let login: AbortController | undefined
let paused = false
let leaving = false
let shownAgain: Promise<void> = Promise.resolve()
let wake: (() => void) | undefined

// Keep the original controls, selections and drafts only until identity is known.
// Inert covers user input; capture also stops clicks on retained button references.
export function coverParent(root: HTMLElement): FinishCheck {
  const placeholder = document.createElement('div')
  placeholder.style.minHeight = root.getBoundingClientRect().height + 'px'
  placeholder.setAttribute('role', 'status')
  placeholder.textContent = '正在确认家长账号…'
  root.before(placeholder)
  root.inert = true
  root.style.setProperty('display', 'none', 'important')
  const events = new AbortController()
  for (const name of ['click', 'submit', 'keydown', 'input', 'change']) {
    root.addEventListener(name, (e) => {
      e.preventDefault()
      e.stopImmediatePropagation()
    }, { capture: true, signal: events.signal })
  }
  return () => {
    events.abort()
    root.style.removeProperty('display')
    root.inert = false
    placeholder.remove()
  }
}

function beginCheck() {
  if (checking) return
  let release!: () => void
  const done = new Promise<void>((resolve) => { release = resolve })
  checking = { done, release, finish: [] }
  for (const view of views) if (view.cover) checking.finish.push(view.cover())
}

function finishCheck(restore: boolean) {
  const check = checking
  if (!check) return
  checking = undefined
  for (const finish of check.finish) finish(restore)
  check.release()
}

// A late response must not start a new player or change the tab title under cover.
// Callers still check their own view generation on waking.
export async function waitForAccountCheck(): Promise<void> {
  while (checking) await checking.done
}

export function parentView(clear: View['clear'], resume: View['resume'], cover?: View['cover']): void {
  views.add({ clear, resume, cover })
  if (checking && cover) checking.finish.push(cover())
  if (paused) clear('away')
  else resume()
}

function suspend(reason: Boundary) {
  ++left
  // A stale response can set the shared cookie before JavaScript sees its body.
  // Retiring the view alone would leave the browser free to accept that cookie.
  login?.abort()
  login = undefined
  displayed = undefined
  current = asking = null
  if (!paused) shownAgain = new Promise<void>((resolve) => { wake = resolve })
  paused = true
  for (const view of views) view.clear(reason)
  finishCheck(false)
}

function resume() {
  if (!paused || leaving || exits.pending() || document.hidden) return
  paused = false
  wake?.()
  wake = undefined
  for (const view of views) view.resume()
}

// Send no address, cookie or draft. Close the channel before entering the history cache:
// restoring that document always reads the account again, even if it missed a pulse.
const PULSE = 'sfb-parent-change'
let channel: BroadcastChannel | undefined
function changed(logout = false) {
  exits.sync()
  if (logout) {
    hadSession = false
    dropDraft()
  }
  suspend(logout ? 'logout' : 'changed')
  resume()
}

const exits = logoutBarrier(
  () => suspend('signing-out'),
  changed,
  (signal) => channel?.postMessage(signal),
)

/** Check synchronous storage too: the notification task may still be queued behind a click. */
export function parentActionAllowed(): boolean {
  exits.sync()
  return !paused && !checking && !!displayed?.signedIn && !exits.uncertain()
}

export const VERIFY_AGAIN = '上次退出没有得到确认。为保护家长资料，请重新登录。'

function pulse(action: string) {
  if (action === 'expired') {
    // A delayed notice is a reason to check the current cookie, never a logout
    // order. A peer check cannot echo the notice back to its sender.
    // A guest entering a new code has no previous family view to invalidate.
    if (!paused && !login && school && (displayed?.signedIn || asking)) readAccount(school, 'peer')
    return
  }
  if (action === 'signing-in' && !login) return
  if (action === 'signed-in') exits.acceptSignIn()
  changed(action === 'logout')
}

function notifyTabs(action = 'check') {
  try {
    if (channel) return channel.postMessage(action)
    localStorage.setItem(PULSE, action)
    localStorage.removeItem(PULSE)
  } catch { /* Visibility and page restoration still recheck the account. */ }
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (!e.key || !e.newValue) return
    if (e.key === PULSE) pulse(e.newValue)
    else exits.receive({ key: e.key, value: e.newValue }, true)
  })
  const listen = () => {
    if (channel || !window.BroadcastChannel) return
    try {
      channel = new window.BroadcastChannel(PULSE)
      channel.onmessage = ({ data }) => {
        if (typeof data?.key === 'string' && typeof data.value === 'string') exits.receive(data)
        else if (typeof data === 'string') pulse(data)
      }
    } catch { /* Storage can still notify other tabs. */ }
  }
  listen()
  exits.sync()
  window.addEventListener('pagehide', () => {
    leaving = true
    channel?.close()
    channel = undefined
    suspend('away')
  })
  window.addEventListener('pageshow', () => {
    leaving = false
    listen()
    exits.sync()
    resume()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return suspend('away')
    exits.sync()
    resume()
  })
  if (document.hidden) suspend('away')
}

// The same household can keep its player, draft and selection. An answer for
// another family (or one that cannot confirm this family) retires the whole view.
function sameFamily(a: Account, b: Account): boolean {
  return a.signedIn && b.signedIn && a.email === b.email &&
    a.children.length === b.children.length &&
    a.children.every((child) => b.children.some((other) => other.studentId === child.studentId))
}

function setAccount(next: Promise<Account>, source: 'read' | 'menu' | 'peer' | 'local' = 'local'): Promise<Account> {
  current = asking = next
  void next.then((a) => {
    if (current !== next) return
    asking = null
    const refresh = source !== 'local' && (displayed !== undefined || source !== 'read') &&
      (!displayed || !sameFamily(displayed, a))
    if (refresh) {
      const expired = displayed?.signedIn && !a.signedIn && !a.unreachable && !a.verifyAgain
      suspend(expired ? 'expired' : 'changed')
      // Resume against this very answer. A new /me here could loop on failure
      // or reinstate an account that the header has already stopped showing.
      current = next
    }
    displayed = a
    if (a.signedIn) {
      out = false
      hadSession = true
    } else if (!a.unreachable && !a.verifyAgain) {
      const inform = hadSession && source !== 'local' && source !== 'peer'
      hadSession = false
      if (inform) notifyTabs('expired')
    }
    for (const tell of watchers) tell(a)
    if (refresh) resume()
    else finishCheck(true)
  })
  return next
}

function readAccount(src: Sources, source: 'read' | 'menu' | 'peer' = 'read'): Promise<Account> {
  school = src
  if (displayed || source !== 'read') beginCheck()
  const next: Promise<Account> = ask<MeBody>(src, 'GET', '/v1/parent/me').then((answer) => {
    exits.sync()
    // Direct callers awaiting an earlier query must follow the winner too.
    if (current !== next) return account(src)
    if (answer.kind === 'refused' && answer.status === 401) exits.verified()
    const a = accountOf(answer)
    return a.signedIn && exits.uncertain() ? { signedIn: false, verifyAgain: true } as const : a
  })
  return setAccount(next, source)
}

/** Who is signed in, and their students, asked once a page (`fresh` asks again). An answer that cannot be read counts as signed out. */
export function account(src: Sources = sources(), fresh = false): Promise<Account> {
  if (paused) return shownAgain.then(() => account(src))
  if (current && !fresh) return current
  return asking ?? readAccount(src)
}

// Opening the menu is a new observation: even a pending /me can predate a
// withdrawal in another window. Only the newest read may inform the watchers.
export function checkMenuAccount(): void {
  exits.sync()
  if (paused) return
  // A superseded login must not install a late cookie after this check.
  if (login) {
    suspend('changed')
    readAccount(sources())
    resume()
  } else readAccount(sources(), 'menu')
}

/** Calls `tell` whenever the page learns who is signed in: asked, signed in or signed out, wherever on the page. */
export function watchAccount(tell: (a: Account) => void): void {
  watchers.add(tell)
}

export function requestCode(src: Sources, email: string) {
  return ask<{ sent?: boolean }>(src, 'POST', '/v1/parent/login/code', { email })
}

export async function signIn(src: Sources, email: string, code: string) {
  exits.sync()
  if (paused) return { kind: 'unreachable' } as const
  login?.abort()
  const request = new AbortController()
  login = request
  notifyTabs('signing-in')
  const a = await ask<MeBody>(src, 'POST', '/v1/parent/login', { email, code }, request)
  exits.sync()
  if (login !== request) return { kind: 'unreachable' } as const
  login = undefined
  if (a.kind !== 'ok') return a
  school = src
  exits.verified()
  notifyTabs('signed-in')
  const now = setAccount(Promise.resolve(accountOf(a, email)))
  // A follow-up for the picture flags is also an identity check.
  if (a.body?.portraits === undefined) {
    void now.then(() => {
      if (current === now) void readAccount(src)
    })
  }
  return a
}

/**
 * Signs out. The answers kept for after a sign-in that ran out go at once, whatever the school answers; and once it is
 * done so do any kept in the meantime, by handing in while the school had not answered yet.
 */
export async function signOut(src: Sources = sources()) {
  dropDraft()
  const finish = exits.begin(src.timeoutMs)
  const before = left
  const a = await ask<null>(src, 'POST', '/v1/parent/logout')
  finish(a.kind === 'ok' ? 'logout' : a.kind === 'refused' && a.status < 500 ? 'refused' : 'unknown')
  if (a.kind === 'ok') exits.verified()
  if (before !== left) {
    changed(a.kind === 'ok')
    return a
  }
  if (a.kind === 'ok') {
    suspend('logout')
    out = true
    dropDraft()
    setAccount(Promise.resolve({ signedIn: false }))
  }
  resume()
  return a
}

/** Whether the parent signed out from this page themselves: a refusal that comes after is not a sign-in that ran out. */
export const signedOutHere = (): boolean => out

/** Why signing out did not work, for the parent; null when it did. No answer is not a no: the school may have done it. */
export const signOutProblem = (a: Answer<unknown>): string | null =>
  a.kind === 'ok'
    ? null
    : a.kind === 'refused' && a.status < 500
      ? '没有退出成功，过一会儿再点一次。'
      : '没有收到学校的答复，可能还没退出，请再点一次。'

/** Likes a poem (`on`), or takes the like back. */
export function setLike(src: Sources, poemId: number, on: boolean) {
  return ask<{ likes?: unknown; liked?: unknown }>(src, on ? 'PUT' : 'DELETE', `/v1/clubs/poetry/chain/poems/${poemId}/like`)
}

/** Likes an art club picture (`on`), or takes the like back. */
export function setArtLike(src: Sources, pictureId: number, on: boolean) {
  return ask<{ likes?: unknown; liked?: unknown }>(src, on ? 'PUT' : 'DELETE', `/v1/clubs/art/pictures/${pictureId}/like`)
}

/** The sign-in page's address, coming back to `here` afterwards. */
export const signInHref = (here: string) => `/login/?next=${encodeURIComponent(here)}`
