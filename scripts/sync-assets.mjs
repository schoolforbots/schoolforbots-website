// Copies the school's shared pictures (the campus illustration, the rooms and the avatars), its music and
// their manifest from a checkout of schoolforbots/schoolforbots-assets, the one
// source of them for the server, the plugins and this site:
//
//   node scripts/sync-assets.mjs [path to schoolforbots-assets]   # ../schoolforbots-assets by default
//
// The pictures and the music land in public/school-assets/ (served as they are), the manifest in
// src/data/school-assets.json (read by the live campus page). Its `music` goes to a file of its own,
// src/data/school-music.json, with the size and the SHA-256 of each piece: only the two pages with music read it, so
// the others do not change with it. The campus behind the homepage has a folder and a manifest of its own,
// home-scene/home-scene.json: its pictures land in public/home-scene/, each checked against the size and the SHA-256
// the manifest gives, and the manifest, as it is, in src/data/home-scene.json. Run it again whenever the assets repo
// changes, and commit what it copies.
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const from = resolve(process.argv[2] ?? join(root, '..', 'schoolforbots-assets'))
if (!existsSync(join(from, 'manifest.json'))) {
  console.error(`no manifest.json in ${from}`)
  process.exit(1)
}

const { music, ...manifest } = JSON.parse(readFileSync(join(from, 'manifest.json'), 'utf8'))
if (!music) {
  console.error(`no music in the manifest of ${from}: an older checkout?`)
  process.exit(1)
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

// The homepage's campus, read and checked before anything here is replaced.
const sceneManifest = join(from, 'home-scene', 'home-scene.json')
if (!existsSync(sceneManifest)) {
  console.error(`no home-scene/home-scene.json in ${from}: an older checkout?`)
  process.exit(1)
}
const scene = readFileSync(sceneManifest)
const scenery = new Map()
for (const set of Object.values(JSON.parse(scene).sets)) {
  for (const { src, bytes, sha256: sum } of Object.values(set.images)) {
    const picture = existsSync(join(from, src)) ? readFileSync(join(from, src)) : null
    if (picture?.length !== bytes || sha256(picture) !== sum) {
      console.error(`${src} is not the picture home-scene.json describes`)
      process.exit(1)
    }
    scenery.set(src, picture)
  }
}

const out = join(root, 'public', 'school-assets')
rmSync(out, { recursive: true, force: true })

// Only the pictures and the music the manifest names.
const files = new Set()
for (const t of Object.values(manifest.aiTypes)) for (const a of t.avatars) files.add(a.image)
for (const c of Object.values(manifest.characters)) for (const a of c.avatars) files.add(a.image)
for (const s of Object.values(manifest.campus.scenes)) if (s) files.add(s.image)
for (const room of Object.values(manifest.rooms ?? {})) for (const s of Object.values(room.scenes ?? {})) if (s) files.add(s.image)
const pictures = files.size
for (const piece of Object.values(music.scenes)) {
  files.add(piece.audio)
  const bytes = readFileSync(join(from, piece.audio))
  piece.bytes = bytes.length
  piece.sha256 = sha256(bytes)
}
for (const file of files) {
  mkdirSync(dirname(join(out, file)), { recursive: true })
  cpSync(join(from, file), join(out, file))
}
cpSync(join(from, 'LICENSE'), join(out, 'LICENSE'))
// A folder may carry its own licence note (avatars/LICENSE.md for pictures under another licence, music/LICENSE.md); it goes with them.
for (const dir of new Set([...files].map((file) => dirname(file)))) {
  for (const name of readdirSync(join(from, dir)).filter((n) => /^licen[cs]e/i.test(n))) {
    cpSync(join(from, dir, name), join(out, dir, name))
  }
}

rmSync(join(root, 'public', 'home-scene'), { recursive: true, force: true })
mkdirSync(join(root, 'public', 'home-scene'), { recursive: true })
for (const [src, picture] of scenery) writeFileSync(join(root, 'public', src), picture)
cpSync(join(from, 'LICENSE'), join(root, 'public', 'home-scene', 'LICENSE'))

mkdirSync(join(root, 'src', 'data'), { recursive: true })
const write = (name, data) => writeFileSync(join(root, 'src', 'data', name), JSON.stringify(data, null, 2) + '\n')
write('school-assets.json', manifest)
write('school-music.json', music)
writeFileSync(join(root, 'src', 'data', 'home-scene.json'), scene)
console.log(`copied ${pictures} pictures, ${files.size - pictures} pieces of music, ${scenery.size} pictures of the homepage's campus and the manifests from ${from}`)
