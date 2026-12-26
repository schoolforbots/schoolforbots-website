// How well a page's words can be read where they lie, whatever is painted behind them: the words are taken away, and
// what is left within a pixel of each line is compared with their colour.
import sharp from 'sharp'

const light = (r, g, b) => [r, g, b].map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0)

/**
 * Takes the words of `page` away and gives a function that measures those in the window now, line by line: `words`,
 * the `ratio` at the worst pixel, the `need` (3 for the page's title, 4.5 for all others), and whether they are `bare`,
 * with nothing solid under them. Lines partly under the top bar are left out. `without`: what not to look at.
 */
export async function wordsOf(page, without) {
  await page.evaluate((without) => {
    const colour = (value) => {
      const c = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d')
      c.fillStyle = value
      c.fillRect(0, 0, 1, 1)
      return [...c.getImageData(0, 0, 1, 1).data]
    }
    const solid = (e) => {
      for (let n = e; n && n !== document.body; n = n.parentElement) if (colour(getComputedStyle(n).backgroundColor)[3] > 252) return true
      return false
    }
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    window.words = []
    while (walker.nextNode()) {
      const node = walker.currentNode
      const e = node.parentElement
      if (!node.data.trim() || e.closest(`header, script, style, noscript, .sr-only, ${without}`)) continue
      words.push({ node, colour: colour(getComputedStyle(e).color).slice(0, 3), need: e.closest('h1') ? 3 : 4.5, bare: !solid(e) })
    }
    const style = document.createElement('style')
    style.textContent = '*,::before,::after{color:transparent!important;transition:none!important;animation:none!important}[data-seasons]{visibility:hidden!important}'
    document.head.append(style)
  }, without)
  return async () => {
    const lines = await page.evaluate(() => {
      const bar = document.querySelector('header').getBoundingClientRect().bottom
      return words.flatMap(({ node, ...how }) => {
        if (!node.parentElement?.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return []
        const range = document.createRange()
        range.selectNodeContents(node)
        return [...range.getClientRects()]
          .filter((r) => r.width >= 1 && r.top - 1 >= bar && r.bottom + 1 <= innerHeight)
          .map((r) => ({ ...how, words: node.data.trim().slice(0, 12), at: [r.left - 1, r.top - 1, r.right + 1, r.bottom + 1] }))
      })
    })
    const { data, info } = await sharp(await page.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true })
    const scale = info.width / page.viewportSize().width
    return lines.map(({ at, colour, ...line }) => {
      const [left, top, right, bottom] = at.map((v, i) => Math.min(Math.max(0, i < 2 ? Math.floor(v * scale) : Math.ceil(v * scale)), i % 2 ? info.height : info.width))
      const own = light(...colour)
      let ratio = 21
      for (let y = top; y < bottom; y++) {
        for (let i = (y * info.width + left) * 3; i < (y * info.width + right) * 3; i += 3) {
          const under = light(data[i], data[i + 1], data[i + 2])
          ratio = Math.min(ratio, (Math.max(own, under) + 0.05) / (Math.min(own, under) + 0.05))
        }
      }
      return { ...line, ratio }
    })
  }
}
