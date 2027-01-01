// 追踪：指着或正在编辑某个样品时，在图上画出「读数 → 曲线 → 浓度」；指着标准样的某一行时圈出对应的点。
// 只画在屏幕上，不进入复制和下载的图。
import type { ChartImage } from '../contracts.ts'
import { measureCell, raw, sig, withError } from '../format.ts'
import { ui } from '../i18n/ui.ts'
import type { View } from './dom.ts'

export interface Trace {
  el: SVGSVGElement
  update(view: View): void
  /** 「u:样品 id」或「s:标准样行 id」，null 表示收起 */
  show(link: string | null): void
}

function node(name: string, attributes: Record<string, string | number>, text?: string): SVGElement {
  const el = document.createElementNS('http://www.w3.org/2000/svg', name)
  for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, String(value))
  if (text) el.textContent = text
  return el
}

export function createTrace(): Trace {
  const el = node('svg', { class: 'trace', 'aria-hidden': 'true' }) as SVGSVGElement
  let view: View | undefined
  let link: string | null = null

  function place(chart: ChartImage, x: number, y: number) {
    const { plot, range } = chart
    return {
      px: plot.x + (x - range.xMin) / (range.xMax - range.xMin) * plot.width,
      py: plot.y + plot.height - (y - range.yMin) / (range.yMax - range.yMin) * plot.height,
    }
  }

  function inside(chart: ChartImage, px: number, py: number): boolean {
    const { plot } = chart
    return px >= plot.x - 0.5 && px <= plot.x + plot.width + 0.5 && py >= plot.y - 0.5 && py <= plot.y + plot.height + 0.5
  }

  function sample(chart: ChartImage, id: string): SVGElement[] {
    const result = view!.analysis.unknowns.find(item => item.id === id)
    const curve = view!.analysis.curve
    if (!curve || result?.status !== 'ok') return []
    const { plot } = chart
    const { px, py } = place(chart, result.conc, result.mean - curve.subtracted)
    const right = plot.x + plot.width
    const bottom = plot.y + plot.height
    const conc = measureCell(withError(result.conc, result.error), 'value')
    // 外推的样品落在图外，在最近的图边上说明。
    if (!inside(chart, px, py)) {
      const x = Math.min(Math.max(px, plot.x), right)
      const y = Math.min(Math.max(py, plot.y), bottom)
      const end = x > plot.x + plot.width / 2
      return [
        node('circle', { class: 'trace-ring', cx: x, cy: y, r: 5 }),
        node('text', { class: 'trace-label', x: x + (end ? -11 : 11), y: y < plot.y + plot.height / 2 ? y + 18 : y - 10, 'text-anchor': end ? 'end' : 'start' }, ui().offChart(conc)),
      ]
    }
    const measured = result.readings.length > 1 ? sig(result.mean, 4) : raw(result.mean)
    // 扣了空白时，线画在扣完的位置，标签要把这一步写出来。
    const reading = curve.subtracted
      ? `${measured} − ${sig(curve.subtracted, 3)} = ${sig(result.mean - curve.subtracted, 3)}` : measured
    const flip = px > plot.x + plot.width * 0.8
    return [
      node('path', { class: 'trace-line', d: `M${plot.x} ${py}H${px}V${bottom}`, pathLength: 1 }),
      node('circle', { class: 'trace-dot', cx: px, cy: py, r: 4.2 }),
      node('text', { class: 'trace-label', x: plot.x + 9, y: py - 6 }, reading),
      node('text', { class: 'trace-label', x: px + (flip ? -6 : 6), y: bottom - 9, 'text-anchor': flip ? 'end' : 'start' }, conc),
    ]
  }

  function standard(chart: ChartImage, id: string): SVGElement[] {
    const curve = view!.analysis.curve
    const group = curve?.groups.find(item => item.rows.includes(id))
    if (!curve || !group) return []
    const { px, py } = place(chart, group.x, group.mean - curve.subtracted)
    return inside(chart, px, py) ? [node('circle', { class: 'trace-ring', cx: px, cy: py, r: 7.5 })] : []
  }

  function draw() {
    const chart = view?.chart
    if (!chart || !link) return el.replaceChildren()
    const id = link.slice(2)
    el.replaceChildren(...(link.startsWith('u:') ? sample(chart, id) : standard(chart, id)))
  }

  return {
    el,
    update(next) {
      view = next
      const svg = el.parentElement?.querySelector(':scope > svg:not(.trace)')
      const box = svg?.getAttribute('viewBox')
      if (box) el.setAttribute('viewBox', box)
      el.classList.remove('is-drawing')
      draw()
    },
    show(next) {
      if (next === link) return
      link = next
      el.classList.add('is-drawing')
      draw()
    },
  }
}
