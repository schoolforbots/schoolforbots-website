// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { sample } from '../../scripts/mock-observer.mjs'
import { current, frame, type Episode } from '../../src/lib/observer/protocol'
import { legend, shot } from '../../src/lib/observer/scene'
import { read } from '../../src/lib/observer/read'

const support = { supportsLegend: '1' }
const [, index] = sample('legend', 'current', new URLSearchParams(support))
const episode = current(index) as Episode
const address = { episodeId: episode.episodeId, revision: episode.revision }
const at = 5200
function group() {
  const query = new URLSearchParams({ ...support, ...address, atMs: String(at) })
  return sample('legend', 'frame', query, episode.access)[1]
}
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('refuses old clients for the whole episode even on the last coordinate frame or original window', () => {
  for (const route of ['frame', 'current']) {
    const query = new URLSearchParams({ ...address, atMs: '12345' })
    expect(sample('legend', route, query, episode.access)).toEqual([406, { error: { code: 'UNSUPPORTED_LAYOUT' } }])
  }
  expect(sample('legend', 'current', new URLSearchParams())[0]).toBe(406)
})

it('advertises on current including revalidation and on frame only, never retries a 406 without support', async () => {
  const request = vi
    .fn()
    .mockImplementation(async () => Response.json({ error: { code: 'UNSUPPORTED_LAYOUT' } }, { status: 406 }))
  vi.stubGlobal('fetch', request)
  for (const [route, authenticated, capability] of [
    ['current', false, true],
    ['current', true, true],
    ['frame', true, true],
    ['canvas-validity', true, false],
    ['environment', false, false],
  ] as const) {
    await expect(read(route, new AbortController().signal, authenticated ? episode : undefined)).rejects.toMatchObject({
      code: 'UNSUPPORTED_LAYOUT',
    })
    const [url, opts] = request.mock.lastCall!
    expect(url.searchParams.getAll('supportsLegend')).toEqual(capability ? ['1'] : [])
    expect(new Headers(opts.headers).get('X-Observer-Access')).toBe(authenticated ? episode.access : null)
    expect(opts.credentials).toBe('omit')
  }
  expect(request).toHaveBeenCalledTimes(5)
})

it('uses the full background and a separate accessible list without map actors, identities or actions', async () => {
  const g = group()
  if (!frame(g, episode, at)) throw Error('invalid group')
  expect(shot(g.scene, g.focus)).toEqual({ x: 0, y: 0, width: 1664, height: 1040 })
  expect(g.scene.actors).toEqual([])
  vi.spyOn(HTMLImageElement.prototype, 'decode').mockResolvedValue(undefined)
  const panel = await legend(g.scene, g.focus)
  expect(panel?.textContent).toContain('诗词社 · 对诗')
  expect(panel?.textContent).toContain('本次活动参与者人物为示意排列')
  expect(panel?.querySelectorAll('li')).toHaveLength(6)
  expect(panel?.querySelector('[title="同学甲"] .sr-only')?.textContent).toBe('同学甲')
  expect(panel?.querySelector('img')?.getAttribute('src')).toBe('/school-assets/avatars/other.webp')
  expect(panel?.querySelector('button,a,[data-ref],[data-id]')).toBeNull()
})

const invalid: Array<[string, (x: any) => void]> = [
  ['actor', (x: any) => x.scene.actors.push({ ref: 'p1' })],
  ['coordinate', (x: any) => (x.scene.participants[0].x = 0)],
  ['identifier', (x: any) => (x.scene.participants[0].studentId = 12)],
  ['missing place', (x: any) => delete x.scene.placeLabel],
  ['empty label', (x: any) => (x.scene.participants[0].label = ' ')],
  ['invalid name', (x: any) => (x.scene.participants[0].label = 'a\u202eb')],
  ['duplicate ref', (x: any) => (x.scene.participants[0].ref = 'p2')],
  ['unknown target', (x: any) => (x.focus.targets[1] = 'not-in-scene')],
  ['cropped map', (x: any) => (x.focus.box = { ...x.focus.box, width: 100 })],
  ['non-person focus', (x: any) => (x.focus.kind = 'place')],
  ['unknown layout', (x: any) => (x.scene.layout = 'map')],
]
it.each(invalid)('rejects %s in the legend', (_name, mutate) => {
  const g = structuredClone(group())
  mutate(g)
  expect(frame(g, episode, at)).toBe(false)
})
