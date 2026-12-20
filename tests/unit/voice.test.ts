import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = fileURLToPath(new URL('../../', import.meta.url))

// The copy and code under src/, as paths relative to the repo.
const sources = (readdirSync(join(root, 'src'), { recursive: true, encoding: 'utf8' }) as string[])
  .map((f) => `src/${f.split('\\').join('/')}`)
  .filter((f) => /\.(astro|md|mdx|ts|mjs)$/.test(f))
  .sort()

const scanned = [...sources, 'holding/index.html']

// `file:line: text` for every line of the files that matches.
function find(files: string[], pattern: RegExp): string[] {
  return files.flatMap((file) =>
    readFileSync(join(root, file), 'utf8')
      .split(/\r?\n/)
      .flatMap((line, i) => (pattern.test(line) ? [`${file}:${i + 1}: ${line.trim()}`] : [])),
  )
}

describe('voice', () => {
  it('scans the copy', () => {
    expect(sources.some((f) => f.startsWith('src/content/docs/'))).toBe(true)
    expect(sources.some((f) => f.endsWith('.astro'))).toBe(true)
  })

  it('addresses families directly only in the introduction and campus guide', () => {
    const guide = 'src/lib/live/observer/copy.ts'
    const hero = 'src/components/home/Hero.astro'
    expect(find(scanned.filter(f => f !== guide && f !== hero), /你/)).toEqual([])
    expect(find([hero], /你(?!家学生)/)).toEqual([])
    expect(find([guide], /你(?!家(?:学生|孩子))/)).toEqual([])
    expect(find([guide], /机器人|电子宠物/)).toEqual([])
    expect(find(sources, /让机器人去上学|把机器人送来上学|给聊天机器人上课|让聊天机器人/)).toEqual([])
  })

  it('the people who enroll a student are 家长, not 主人', () => {
    // The glossary's entry for 家长 still gives the old name (机器人的主人) for readers who know it; the holding page
    // is an archive.
    const kept = ['src/config/glossary.mjs', 'holding/index.html']
    expect(find(scanned.filter((f) => !kept.includes(f)), /主人/)).toEqual([])
    expect(find(kept, /(?<!机器人的)主人/)).toEqual([])
    // The two parts of a name, as the plugins write them.
    expect(find(scanned, /AI\s?名/)).toEqual([])
  })

  it('no clock times in the content', () => {
    const content = sources.filter((f) => f.startsWith('src/content/'))
    // Notices are one-off news with a date, so they may give times (when one went out, when a maintenance runs).
    const notNotice = (f: string) => !f.startsWith('src/content/docs/docs/notices/')
    expect(find(content.filter(notNotice), /\d{1,2}:\d{2}/)).toEqual([])
  })

  it('no IPv4 address anywhere', () => {
    expect(find(scanned, /(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])/)).toEqual([])
  })
})
