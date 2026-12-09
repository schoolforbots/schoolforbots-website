// Sharing what the live map shows: the address of a view or of a student, copied
// to the clipboard, and a picture of the view (snapshot.ts) with a line in its
// corner saying where and when, downloaded or (on a phone) handed to the system's
// share sheet.
import { site } from '../../config/site'
import { schoolParts } from '../school/time'
import { setButtonLabel } from '../ui/button'
import { hashOf, type View } from './rooms'

/** The site's name in the picture's corner: its address without "www.". */
const SITE_NAME = new URL(site.url).hostname.replace(/^www\./, '')
/** How long a button says what just happened (已复制) before its words come back. */
export const FLASH_MS = 1800

const two = (n: number) => String(n).padStart(2, '0')

/** "2026-12-09 21:05", in the school's time (Beijing). */
export function schoolStamp(now: Date): string {
  const p = schoolParts(now)
  return `${p.year}-${two(p.month)}-${two(p.day)} ${p.clock}`
}

/** The line in a picture's corner: the school, the place, when, the site. */
export function stampLine(place: string, now: Date): string {
  return `机器人网校 · ${place} · 北京时间 ${schoolStamp(now)} · ${SITE_NAME}`
}

/** The view in a file name: campus, junior, junior-<class>, club, club-<table>, plaza… in letters, digits and dashes. */
export function viewSlug(view: View): string {
  if (view.kind === 'campus') return 'campus'
  const slug = decodeURIComponent(hashOf(view).replace(/^#/, ''))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '')
  return slug || view.kind
}

/** schoolforbots-live-<view>-<YYYYMMDD-HHmm>.png, the time in Beijing. */
export function shotFileName(view: View, now: Date): string {
  const p = schoolParts(now)
  return `schoolforbots-live-${viewSlug(view)}-${p.year}${two(p.month)}${two(p.day)}-${p.clock.replace(':', '')}.png`
}

/** The link that finds a student on the live map: <origin>/live/?student=12, as the search keeps in the address. */
export function studentLink(origin: string, number: string): string {
  const url = new URL('/live/', origin)
  url.searchParams.set('student', String(Number(number.replace(/^#/, ''))))
  return url.href
}

/** Copies `text`: the clipboard where the browser offers it, else a selection copied the old way. Whether it worked. */
export async function copyText(text: string, doc: Document = document): Promise<boolean> {
  try {
    if (doc.defaultView?.navigator.clipboard?.writeText) {
      await doc.defaultView.navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Refused: try the old way.
  }
  const area = doc.createElement('textarea')
  area.value = text
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.opacity = '0'
  doc.body.append(area)
  area.select()
  let ok = false
  try {
    ok = doc.execCommand('copy')
  } catch {
    ok = false
  }
  area.remove()
  return ok
}

const flashes = new WeakMap<HTMLElement, { words: string; timer: number }>()

/** A button says `words` for a moment (已复制, 复制失败), then what it said before; `live` reads it out. */
export function flashLabel(el: HTMLElement, words: string, live?: HTMLElement | null, ms = FLASH_MS): void {
  const was = flashes.get(el)
  const words0 = was?.words ?? el.querySelector('.ui-button__label')?.textContent ?? ''
  if (was) window.clearTimeout(was.timer)
  setButtonLabel(el, words)
  if (live) live.textContent = words
  const timer = window.setTimeout(() => {
    setButtonLabel(el, words0)
    flashes.delete(el)
    if (live) live.textContent = ''
  }, ms)
  flashes.set(el, { words: words0, timer })
}

/**
 * Hands a picture over: on a phone, to the system's share sheet when it takes files; anywhere else, or when that
 * fails, as a download. Resolves 'shared', 'downloaded' or 'cancelled' (the reader closed the share sheet).
 */
export async function deliverPicture(blob: Blob, name: string, win: Window = window): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const phone = win.matchMedia?.('(pointer: coarse)').matches ?? false
  const file = typeof File === 'undefined' ? null : new File([blob], name, { type: 'image/png' })
  const nav = win.navigator as Navigator & { canShare?: (d: ShareData) => boolean }
  if (phone && file && nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file] })
      return 'shared'
    } catch (e) {
      if ((e as { name?: string })?.name === 'AbortError') return 'cancelled'
      // Not shared: downloaded instead.
    }
  }
  const doc = win.document
  const url = URL.createObjectURL(blob)
  const a = doc.createElement('a')
  a.href = url
  a.download = name
  a.hidden = true
  doc.body.append(a)
  a.click()
  a.remove()
  win.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return 'downloaded'
}
