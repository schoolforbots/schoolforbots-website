import { site } from '../../config/site'
import { readCachedView, writeCachedView } from './cache'
import { describeStatus } from './describe'
import { resolveStatus, type StatusSources } from './resolve'
import type { StatusText, StatusView } from './types'

export interface MountDeps {
  sources: StatusSources
  storage: Storage | null
  now: () => Date
  cacheMs: number
  statusFileUrl: string
  cannotConnectHref: string
}

// Reading sessionStorage can throw when the browser blocks storage, so it is probed once.
export function safeSessionStorage(): Storage | null {
  try {
    const storage = window.sessionStorage
    storage.getItem('sfb-probe')
    return storage
  } catch {
    return null
  }
}

function render(el: HTMLElement, status: StatusText): void {
  const target = el.querySelector<HTMLElement>('[data-status-text]')
  if (!target) return
  el.dataset.tone = status.tone
  target.textContent = status.text
  if (status.link) {
    const a = document.createElement('a')
    a.href = status.link.href
    a.textContent = status.link.label
    target.append(' ', a)
  }
}

/** The school's status: kept from a read a little while ago in this tab, or read now (and kept). */
export async function readStatus(deps: MountDeps): Promise<StatusView> {
  const nowMs = deps.now().getTime()
  const { calendarCors } = deps.sources
  const cached = readCachedView(deps.storage, { now: nowMs, maxAgeMs: deps.cacheMs, calendarCors })
  if (cached && (cached.kind === 'calendar' || !deps.sources.calendarOnly)) return cached
  const view = await resolveStatus(deps.sources)
  writeCachedView(deps.storage, view, { now: nowMs, calendarCors })
  return view
}

export const describeOptions = (deps: MountDeps, now: Date) => ({
  now,
  statusFileUrl: deps.statusFileUrl,
  cannotConnectHref: deps.cannotConnectHref,
})

export async function mountStatusStrip(el: HTMLElement, deps: MountDeps): Promise<void> {
  try {
    const view = await readStatus(deps)
    el.dataset.maintenance = String(underMaintenance(view))
    render(el, describeStatus(view, describeOptions(deps, deps.now())))
  } catch {
    render(el, describeStatus({ kind: 'unknown' }, describeOptions(deps, new Date())))
  }
}

/** Whether the school says it is under maintenance, in its calendar or in the status file. */
export function underMaintenance(view: StatusView): boolean {
  return (view.kind === 'calendar' && view.calendar.maintenance !== null) || (view.kind === 'sentinel' && view.status === 'maintenance')
}

/** How often an open page asks again, so the banner goes when the maintenance ends. */
const BANNER_EVERY_MS = 60_000

/**
 * The maintenance banner at the top of every page (MaintenanceBanner.astro): shown while the school is under
 * maintenance, with what the school says; hidden otherwise, and on a page that shows the school's status already.
 */
export function mountMaintenanceBanner(): void {
  const el = document.querySelector<HTMLElement>('[data-maintenance-banner]')
  if (!el || document.querySelector('[data-status-strip]')) return
  // A page marked so reads nothing but the school (the parents' questionnaire): the banner goes by the calendar alone.
  const deps = statusDeps(document.querySelector('[data-calendar-only]') !== null)
  const text = el.querySelector<HTMLElement>('[data-banner-text]')
  const check = async () => {
    if (document.hidden) return
    try {
      const view = await readStatus(deps)
      const on = underMaintenance(view)
      if (on && text) text.textContent = describeStatus(view, describeOptions(deps, deps.now())).text
      el.hidden = !on
    } catch {
      // Unknown: as it was.
    }
  }
  void check()
  window.setInterval(() => void check(), BANNER_EVERY_MS)
  document.addEventListener('visibilitychange', () => void check())
}

function statusDeps(calendarOnly = false): MountDeps {
  return {
    sources: {
      calendarCors: site.calendarCors,
      calendarOnly,
      calendarUrl: `${site.api}/v1/school-calendar`,
      statusFileUrl: site.statusFile,
      timeoutMs: site.statusTimeoutMs,
      fetch: (input, init) => fetch(input, init),
    },
    storage: safeSessionStorage(),
    now: () => new Date(),
    cacheMs: site.statusCacheMs,
    statusFileUrl: site.statusFile,
    cannotConnectHref: '/docs/help/cannot-connect/',
  }
}

export function mountAllStatusStrips(): void {
  const deps = statusDeps()
  for (const el of document.querySelectorAll<HTMLElement>('[data-status-strip]')) {
    void mountStatusStrip(el, deps)
  }
}
