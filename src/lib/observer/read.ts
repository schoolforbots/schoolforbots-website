import { site } from '../../config/site'
import type { Episode } from './protocol'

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
  406: ['UNSUPPORTED_LAYOUT'],
  409: ['REVISION_CHANGED'],
  410: ['CONTENT_UNAVAILABLE', 'EPISODE_EXPIRED'],
  429: ['RATE_LIMITED'],
  503: ['POLICY_UNKNOWN', 'PROGRAM_PENDING', 'PROGRAM_BUILD_FAILED', 'PROGRAM_UNAVAILABLE', 'SOURCE_DOWN'],
}

export async function read(
  route: 'current' | 'environment' | 'canvas-validity' | 'frame',
  signal: AbortSignal,
  episode?: Episode,
  query?: Record<string, string>,
) {
  const url = new URL(site.api + '/v1/observer/' + route)
  if (episode) {
    url.search = new URLSearchParams({ episodeId: episode.episodeId, revision: episode.revision, ...query }).toString()
  }
  if (route === 'current' || route === 'frame') url.searchParams.set('supportsLegend', '1')
  const sent = performance.now()
  const response = await fetch(url, {
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(site.statusTimeoutMs)]),
    headers: episode ? { 'X-Observer-Access': episode.access } : undefined,
  })
  if (response.status === 429) {
    const delay = response.headers.get('Retry-After')
    const wait = delay && (/^\d+$/.test(delay) ? Number(delay) * 1000 : Date.parse(delay) - Date.now())
    throw new Failure('RATE_LIMITED', undefined, Math.max(1000, wait || 60000))
  }
  if (response.status === 404) throw new Failure('unsupported')
  const data = await response.json()
  if (response.status !== 200) {
    const code = data?.error?.code
    throw new Failure(codes[response.status]?.includes(code) ? code : 'invalid', data)
  }
  return { data: data as unknown, sent }
}
