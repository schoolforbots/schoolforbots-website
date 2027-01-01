import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { serveAcceptance } from '../../../scripts/serve-acceptance.mjs'

const PORT = 4397
const song = Buffer.alloc(200_000, 7)
const dist = mkdtempSync(join(tmpdir(), 'acceptance-'))
let site: Awaited<ReturnType<typeof serveAcceptance>>
const get = (path: string, headers = {}) => fetch(`http://localhost:${PORT}${path}`, { headers })
const downloads = () => (site.command('log') as { downloads: Record<string, unknown>[] }).downloads

beforeAll(async () => {
  mkdirSync(join(dist, 'live'))
  writeFileSync(join(dist, 'live/index.html'), '<html><head><title>x</title></head></html>')
  writeFileSync(join(dist, '404.html'), 'gone')
  writeFileSync(join(dist, 'song.mp3'), song)
  site = await serveAcceptance({ dist, port: PORT })
})
afterAll(() => {
  site.close()
  rmSync(dist, { recursive: true })
})
beforeEach(() => {
  site.command('fault all ok')
  site.command('log clear')
})

describe('the server for acceptance', () => {
  it('answers 304 to the same ETag, a part to a range, 404 to the unknown and nothing outside its folder', async () => {
    const whole = await get('/song.mp3')
    expect(whole.headers.get('content-type')).toBe('audio/mpeg')
    expect(Buffer.from(await whole.arrayBuffer()).equals(song)).toBe(true)
    expect((await get('/song.mp3', { 'If-None-Match': whole.headers.get('etag')! })).status).toBe(304)
    const part = await get('/song.mp3', { Range: 'bytes=10-19' })
    expect([part.status, part.headers.get('content-range'), (await part.arrayBuffer()).byteLength]).toEqual([206, 'bytes 10-19/200000', 10])
    expect((await get('/live/')).status).toBe(200)
    expect((await get('/nothing')).status).toBe(404)
    expect((await get('/..%2f..%2fpackage.json')).status).toBe(404)
    expect((await get('/__acceptance')).status).toBe(404)
  })

  it('breaks the music on request, and writes down what was sent', async () => {
    site.command('fault song 404')
    expect((await get('/song.mp3')).status).toBe(404)
    site.command('fault song damaged')
    const bad = Buffer.from(await (await get('/song.mp3')).arrayBuffer())
    expect([bad.length, bad.equals(song)]).toEqual([song.length, false])
    // Written down when the connection is over.
    await vi.waitFor(() => expect(downloads().map((d) => [d.fault, d.status])).toEqual([['404', 404], ['damaged', 200]]))
    expect(site.command('fault nothing 404')).toHaveProperty('error')
    expect(site.command('fault song slow')).toHaveProperty('error')
  })

  it('is slow at the rate asked for, and quick again as soon as that is lifted', async () => {
    site.command('fault song slow 100')
    const from = performance.now()
    const answer = await get('/song.mp3')
    setTimeout(() => site.command('fault song ok'), 500)
    expect((await answer.arrayBuffer()).byteLength).toBe(song.length)
    const took = performance.now() - from
    expect(took).toBeGreaterThan(450)
    expect(took).toBeLessThan(1500)
  })
})
