import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { site } from '../../../src/config/site'
import manifest from '../../../src/data/home-scene.json'
import { picturesOf, readManifest } from '../../../src/lib/home-scene/manifest'
import { distExists, distPath } from '../helpers'
import { homepageFiles } from '../homepage-files'

const budget = 300 * 1024

// The campus behind the page has a budget of its own (home-scene.test.ts), for the pictures its manifest names and no others.
const campus = new Set(picturesOf(readManifest(manifest)).map((p) => `/${p.src}`))

describe('page weight', () => {
  it('the homepage is under 300 KB to transfer, fonts and the campus behind it excluded', () => {
    const files = homepageFiles(site.url).filter((f) => !campus.has(f))
    for (const file of files) expect(distExists(file.slice(1)), file).toBe(true)
    expect(files.some((f) => f.endsWith('.css'))).toBe(true)
    expect(files.some((f) => f.endsWith('.js'))).toBe(true)
    const sizes = files.map((file) => [file, gzipSync(readFileSync(distPath(file.slice(1)))).length] as const)
    const total = sizes.reduce((sum, [, size]) => sum + size, 0)
    expect(total, sizes.map(([f, s]) => `${f} ${s}`).join('\n')).toBeLessThan(budget)
  })
})
