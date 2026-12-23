import { site } from '../../config/site'
import { moment } from './clock'
import type { Episode } from './protocol'

/** Why something could not be read: a code of the school's, or offline, network, timeout, unsupported, invalid. */
export class Failure extends Error {
  constructor(
    readonly code: string,
    readonly body?: unknown,
    readonly wait = 0,
  ) {
    super(code)
  }
}

const codes: Record<number, string[]> = {
  400: ['INVALID_POSITION'],
  406: ['UNSUPPORTED_FORMAT'],
  409: ['REVISION_CHANGED'],
  410: ['CONTENT_UNAVAILABLE', 'EPISODE_EXPIRED'],
  503: ['POLICY_UNKNOWN', 'PROGRAM_PENDING', 'PROGRAM_BUILD_FAILED', 'PROGRAM_UNAVAILABLE', 'SOURCE_DOWN'],
}

/** An answer of another format than the one this page was built for. Damaged ones are not told apart here. */
const outdated = (x: unknown) =>
  !!x && typeof x === 'object' && !Array.isArray(x) && (x as { schemaVersion?: unknown }).schemaVersion !== 2

/** A refused read of the campus takes what is on screen away. It does not wait longer than this to learn the reason. */
const REASON_MS = 200

/** Short enough that the page has explained itself within 5 seconds of asking. */
export const TIMEOUT_MS = 4500

/** Reads one answer. `sent` is taken before the request leaves, so a permission is never counted from too late. */
export async function read(
  route: 'environment' | 'current' | 'frame',
  signal: AbortSignal,
  episode?: Pick<Episode, 'episodeId' | 'revision' | 'access'>,
  atMs?: number,
) {
  const url = new URL(site.api + '/v1/observer/' + route)
  if (route !== 'environment') url.searchParams.set('format', '2')
  if (episode) {
    url.searchParams.set('episodeId', episode.episodeId)
    url.searchParams.set('revision', episode.revision)
  }
  if (atMs !== undefined) url.searchParams.set('atMs', String(atMs))
  const request = new AbortController()
  const stop = () => request.abort()
  if (signal.aborted) stop()
  signal.addEventListener('abort', stop)
  const timer = setTimeout(() => request.abort(new Failure('timeout')), TIMEOUT_MS)
  const sent = moment()
  try {
    const response = await fetch(url, {
      credentials: 'omit',
      // With the access header the browser asks permission first, and `no-store` makes it do so every single time. The
      // school's answers all say `no-store` themselves, so nothing is kept either way.
      cache: episode ? 'default' : 'no-store',
      // Never followed. For the campus it counts as an answer, which `error` would hide.
      redirect: route === 'environment' ? 'manual' : 'error',
      signal: request.signal,
      headers: episode ? { 'X-Observer-Access': episode.access } : undefined,
    })
    if (response.status === 429) {
      const delay = response.headers.get('Retry-After')
      const wait = delay && (/^\d+$/.test(delay) ? Number(delay) * 1000 : Date.parse(delay) - Date.now())
      throw new Failure('RATE_LIMITED', undefined, Math.max(1000, wait || 60_000))
    }
    if (response.status === 404) throw new Failure('unsupported')
    const body: Promise<unknown> = response.json().catch((error) => {
      throw request.signal.aborted ? error : new Failure('invalid')
    })
    const refused = route === 'environment' && response.status !== 200
    const data = await (refused ? Promise.race([body, new Promise((go) => setTimeout(go, REASON_MS))]) : body)
    if (refused) stop()
    if (response.status !== 200) {
      const code = (data as { error?: { code?: string } } | null)?.error?.code ?? ''
      throw new Failure(codes[response.status]?.includes(code) ? code : 'invalid', data)
    }
    if (outdated(data)) throw new Failure('UNSUPPORTED_FORMAT')
    return { data, sent }
  } catch (error) {
    if (error instanceof Failure) throw error
    const { reason } = request.signal
    throw reason instanceof Failure ? reason : new Failure(signal.aborted ? 'aborted' : 'network')
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', stop)
  }
}
