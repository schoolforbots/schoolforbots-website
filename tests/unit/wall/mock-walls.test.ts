import { spawn, type ChildProcess } from 'node:child_process'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { parseWallPage, WALLS, type WallPage } from '../../../src/lib/wall/wall'

/*
 * The local stand-in school (scripts/mock-school.mjs) gives each message wall its own notes, so switching walls on the
 * site shows something different: no two walls share a note, a division's wall has only that division's students,
 * and MOCK_WALL_NOTES fills every wall to the school's limit.
 */
const SCRIPT = fileURLToPath(new URL('../../../scripts/mock-school.mjs', import.meta.url))

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const s = createServer()
    s.once('error', reject)
    s.listen(0, () => {
      const { port } = s.address() as { port: number }
      s.close(() => resolve(port))
    })
  })

let child: ChildProcess | null = null
afterEach(() => {
  child?.kill()
  child = null
})

async function startMock(env: Record<string, string> = {}): Promise<string> {
  const port = await freePort()
  const proc = spawn(process.execPath, [SCRIPT], { env: { ...process.env, ...env, MOCK_PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'] })
  child = proc
  await new Promise<void>((resolve, reject) => {
    proc.stdout!.on('data', (d: Buffer) => d.toString().includes('mock school') && resolve())
    proc.once('exit', () => reject(new Error('the mock school stopped')))
  })
  return `http://localhost:${port}`
}

async function walls(api: string): Promise<WallPage[]> {
  return Promise.all(
    WALLS.map(async (w) => {
      const page = parseWallPage(await (await fetch(`${api}/v1/activities/walls/${w.id}`)).json())
      if (!page) throw new Error(`${w.id} is not a wall`)
      return page
    }),
  )
}

describe('the stand-in school’s message walls', () => {
  it('gives each wall notes of its own, a division’s only from its students', async () => {
    const pages = await walls(await startMock())
    for (const p of pages) expect(p.notes.length).toBeGreaterThan(4)
    const ids = pages.flatMap((p) => p.notes.map((n) => n.id))
    expect(new Set(ids).size).toBe(ids.length)
    const texts = pages.map((p) => new Set(p.notes.map((n) => n.text)))
    for (let a = 0; a < texts.length; a++) for (let b = a + 1; b < texts.length; b++) expect([...texts[a]!].filter((t) => texts[b]!.has(t))).toEqual([])
    // No named student writes on two divisions' walls.
    const writers = pages.slice(1).map((p) => new Set(p.notes.flatMap((n) => (n.student.studentId === null ? [] : [n.student.studentId]))))
    for (let a = 0; a < writers.length; a++) for (let b = a + 1; b < writers.length; b++) expect([...writers[a]!].filter((s) => writers[b]!.has(s))).toEqual([])
    // Somebody writes two in a row; somebody answers on every wall.
    expect(pages[0]!.notes.some((n, i, all) => i > 0 && n.student.studentId !== null && n.student.studentId === all[i - 1]!.student.studentId)).toBe(true)
    expect(pages.every((p) => p.notes.some((n) => n.replyTo))).toBe(true)
  }, 20_000)

  it('fills every wall to the school’s 100 with MOCK_WALL_NOTES, and empties them with 0', async () => {
    let pages = await walls(await startMock({ MOCK_WALL_NOTES: '150' }))
    expect(pages.map((p) => p.notes.length)).toEqual([100, 100, 100, 100])
    child?.kill()
    pages = await walls(await startMock({ MOCK_WALL_NOTES: '0' }))
    expect(pages.map((p) => p.notes.length)).toEqual([0, 0, 0, 0])
  }, 20_000)
})
