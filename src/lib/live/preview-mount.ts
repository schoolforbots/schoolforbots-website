import { site } from '../../config/site'
import { schoolDateWeekday, schoolParts } from '../school/time'
import { readLive } from './live'
import { poll } from './poll'
import { renderPreview } from './preview'
import { summarize, type Summary } from './summary'

export function mountLivePreview(): void {
  const root = document.querySelector<HTMLElement>('[data-live-preview]')
  if (!root) return
  const day = document.querySelector<HTMLElement>('[data-next-school-day]')
  const strip = document.querySelector<HTMLElement>('[data-status-strip]')
  let summary: Summary | undefined
  const update = () => {
    const node = root.querySelector<HTMLElement>('[data-live-context]')
    if (!node || !summary) return
    const next = new Date(day?.dataset.nextOpening || '')
    const now = new Date()
    let message = ''
    if (strip?.dataset.maintenance === 'true') message = '学校正在维护'
    else if (summary.state === 'quiet') {
      if (day?.dataset.state === 'none') message = '学校正在放假，开学时间待定'
      else if (next > now) message = schoolDateWeekday(next, now) + ' ' + schoolParts(next).clock + ' 教室开门'
    }
    if (node.textContent !== message) node.textContent = message
  }
  const observer = new MutationObserver(update)
  for (const el of [day, strip]) if (el) observer.observe(el, { attributes: true })
  poll(30_000, async () => {
    const scene = await readLive({ api: site.api, timeoutMs: site.statusTimeoutMs, fetch: (input, init) => fetch(input, init) })
    summary = summarize(scene, Date.now())
    renderPreview(root, summary)
    update()
  })
}
