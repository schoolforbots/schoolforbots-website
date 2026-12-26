import { readFileSync } from 'node:fs'
import { distPath, readPage } from './helpers.ts'

// Files the browser fetches as part of the page; links to other pages, the
// sitemap and the like are not.
const asset = /\.(css|js|mjs|png|jpe?g|gif|webp|avif|svg|ico)$/
// Fonts have their own budget (heading-font.test.ts); search loads its index on demand.
const skipped = (path: string) => path.endsWith('.woff2') || path.startsWith('/pagefind/')

// `from "./x.js"`, `import "./x.js"`, `import("./x.js")` and the backtick form.
const relativeImport = /(?:\bfrom|\bimport)\s*\(?\s*(["'`])(\.{1,2}\/[^"'`]+)\1/g

/**
 * index.html, every same-site stylesheet, script and image it references, and
 * every file those scripts import by relative path. `origin` is the site's own address.
 */
export function homepageFiles(origin: string): string[] {
  // A same-site address as a path from the site root, or null for anything else.
  const sitePath = (ref: string, base: string) => {
    const url = new URL(ref, new URL(base, origin))
    return url.origin === new URL(origin).origin ? decodeURI(url.pathname) : null
  }
  const doc = readPage('/')
  const refs = [
    ...[...doc.querySelectorAll('link[href]')].map((el) => el.getAttribute('href') ?? ''),
    ...[...doc.querySelectorAll('script[src], img[src]')].map((el) => el.getAttribute('src') ?? ''),
    ...[...doc.querySelectorAll('img[srcset], source[srcset]')].flatMap((el) =>
      (el.getAttribute('srcset') ?? '').split(',').map((c) => c.trim().split(/\s+/)[0]),
    ),
  ]
  const files = new Set<string>(['/index.html'])
  const queue = refs
    .map((ref) => sitePath(ref, '/'))
    .filter((p): p is string => p !== null && asset.test(p) && !skipped(p))
  while (queue.length > 0) {
    const file = queue.shift() as string
    if (files.has(file)) continue
    files.add(file)
    if (!/\.m?js$/.test(file)) continue
    for (const [, , spec] of readFileSync(distPath(file.slice(1)), 'utf8').matchAll(relativeImport)) {
      const next = sitePath(spec, file)
      if (next && !skipped(next)) queue.push(next)
    }
  }
  return [...files]
}
