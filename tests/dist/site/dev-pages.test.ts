import { describe, expect, it } from 'vitest'
import { distExists, listDist, readDist } from '../helpers'

// The page that shows the shared components (src/pages/dev/) is for `astro dev` only.
describe('pages for development only', () => {
  it('are not in the build', () => {
    expect(distExists('dev/ui/index.html')).toBe(false)
    expect(listDist('.html').filter((f) => f.startsWith('dev/'))).toEqual([])
    expect(readDist('sitemap-0.xml')).not.toContain('/dev/')
  })
})
