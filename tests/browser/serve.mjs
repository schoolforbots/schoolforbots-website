// Serves dist/ to many visitors at once. Each has an address of its own, and the mock school tells them apart by it, so
// every scenario runs by itself while they all run together. The build must read the school from this port:
//   PUBLIC_SCHOOL_API=http://localhost:4352 npm run build
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createObserver, serveObserver } from '../../scripts/mock-observer.mjs'

const dist = fileURLToPath(new URL('../../dist/', import.meta.url))
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
}

export async function serve(port) {
  const visitors = new Map()
  const servers = []
  const listen = (handler, on) =>
    new Promise((resolve, reject) => {
      const server = createServer(handler)
      servers.push(server)
      server.once('error', reject)
      server.listen(on, 'localhost', () => resolve(server))
    })
  await listen(async (req, res) => {
    const visitor = visitors.get(req.headers.origin)
    if (!visitor || !req.url.startsWith('/v1/observer/')) return res.writeHead(404).end()
    const { pathname, searchParams } = new URL(req.url, 'http://localhost')
    const route = pathname.split('/').at(-1)
    const request = { method: req.method, url: req.url, route, at: searchParams.get('atMs'), headers: req.headers, time: Date.now() }
    visitor.requests.push(request)
    if (req.method === 'GET' && (await visitor.before?.(request, res)) === false) return
    serveObserver(visitor.observer, req, res)
  }, port)

  return {
    /**
     * A new visitor in a scenario: its address, the school it sees, and every request it makes. Files named by `missing`
     * are not there; of those named by `halting` comes a half, and then nothing more.
     */
    async visit(scenario) {
      const visitor = { observer: createObserver(scenario), requests: [], missing: undefined, halting: undefined, before: undefined }
      const server = await listen(async (req, res) => {
        const path = normalize(new URL(req.url, 'http://localhost').pathname)
        const file = join(dist, /[\\/]$/.test(path) ? path + 'index.html' : path)
        const found = file.startsWith(dist) && !visitor.missing?.test(req.url)
        const body = found ? await readFile(file).catch(() => null) : null
        res.writeHead(body ? 200 : 404, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' })
        if (body && visitor.halting?.test(req.url)) return res.write(body.subarray(0, body.length >> 1))
        res.end(body ?? '')
      }, 0)
      visitor.origin = `http://localhost:${server.address().port}`
      visitors.set(visitor.origin, visitor)
      return visitor
    },
    close() {
      for (const server of servers) {
        server.closeAllConnections()
        server.close()
      }
    },
  }
}
