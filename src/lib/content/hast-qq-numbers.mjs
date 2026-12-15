// Writes the school's QQ group numbers into the pages. A page says @qq-parents@ (or @qq-<id>@ for another group in
// site.ts) where the number goes, so changing a number in site.ts changes every page. An id that is not a group fails
// the build, so a typo cannot reach the site as a stray token.
//
// A hast plugin for Sätteri, Astro's Markdown processor, used for .md and .mdx (the docs and the FAQ answers alike).

export const qqToken = /@qq-([a-z]+)@/g

/**
 * `value` with every token replaced by its group's number, or null when it has none.
 * @param {string} value
 * @param {Map<string, string>} numbers group id to number
 */
export function fillQQNumbers(value, numbers) {
  if (!value.includes('@qq-')) return null
  let found = false
  const filled = value.replace(qqToken, (token, id) => {
    const number = numbers.get(id)
    if (number === undefined) throw new Error(`No QQ group "${id}" in site.ts for ${token}`)
    found = true
    return number
  })
  return found ? filled : null
}

function* texts(node) {
  for (const child of node.children ?? []) {
    if (child.type === 'text') yield child
    else if (child.type === 'element') yield* texts(child)
  }
}

/**
 * For `hastPlugins`, given the groups in site.ts.
 * @param {{ id: string, number: string }[]} groups
 */
export default function qqNumbers(groups) {
  const numbers = new Map(groups.map((g) => [g.id, g.number]))
  return () => ({
    name: 'qq-numbers',
    before(root, ctx) {
      for (const text of texts(root)) {
        const filled = fillQQNumbers(text.value, numbers)
        if (filled !== null) ctx.replaceNode(text, [{ type: 'text', value: filled }])
      }
    },
  })
}
