// 拖动和键盘微调方程框。拖动时只改元素位置，松手后通知调用方。
import type { ChartImage } from '../contracts.ts'

function clamp(value: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, value))
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

function clientToSvg(svg: SVGSVGElement, clientX: number, clientY: number): { x: number; y: number } {
  const ctm = svg.getScreenCTM()
  if (ctm) {
    const pt = svg.createSVGPoint()
    pt.x = clientX
    pt.y = clientY
    const local = pt.matrixTransform(ctm.inverse())
    return { x: local.x, y: local.y }
  }
  const rect = svg.getBoundingClientRect()
  const vb = svg.viewBox.baseVal
  const scaleX = rect.width > 0 ? vb.width / rect.width : 1
  const scaleY = rect.height > 0 ? vb.height / rect.height : 1
  return {
    x: vb.x + (clientX - rect.left) * scaleX,
    y: vb.y + (clientY - rect.top) * scaleY,
  }
}

/**
 * svg 是已经放进页面的那张图。拖动时只移动元素，松手后回调方程左上角在绘图区的比例位置。
 * 返回取消函数。没有方程时什么也不做。
 */
export function enableEquationDrag(
  svg: SVGSVGElement, chart: ChartImage, label: string, onMove: (position: { x: number; y: number }) => void,
): () => void {
  const eq = chart.equation
  if (!eq) return () => {}

  const group = svg.querySelector<SVGGElement>('[data-part="equation"]')
  if (!group) return () => {}

  group.setAttribute('tabindex', '0')
  group.setAttribute('aria-label', label)
  group.style.cursor = 'grab'
  group.style.touchAction = 'none'

  const { plot } = chart
  const minX = plot.x
  const maxX = Math.max(plot.x, plot.x + plot.width - eq.width)
  const minY = plot.y
  const maxY = Math.max(plot.y, plot.y + plot.height - eq.height)

  let x = clamp(eq.x, minX, maxX)
  let y = clamp(eq.y, minY, maxY)
  let dragging = false
  let pointerId = -1
  let startClient = { x: 0, y: 0 }
  let startPos = { x, y }
  let moved = false

  const apply = (nx: number, ny: number): void => {
    group.setAttribute('transform', `translate(${round2(nx)}, ${round2(ny)})`)
  }

  const toRatio = (nx: number, ny: number): { x: number; y: number } => ({
    x: plot.width > 0 ? clamp((nx - plot.x) / plot.width, 0, 1) : 0,
    y: plot.height > 0 ? clamp((ny - plot.y) / plot.height, 0, 1) : 0,
  })

  const onPointerDown = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    event.preventDefault()
    dragging = true
    pointerId = event.pointerId
    startClient = clientToSvg(svg, event.clientX, event.clientY)
    startPos = { x, y }
    moved = false
    group.style.cursor = 'grabbing'
    try { group.setPointerCapture(event.pointerId) } catch { /* 某些合成事件不支持捕获 */ }
  }

  const onPointerMove = (event: PointerEvent): void => {
    if (!dragging || event.pointerId !== pointerId) return
    const current = clientToSvg(svg, event.clientX, event.clientY)
    const nx = clamp(startPos.x + (current.x - startClient.x), minX, maxX)
    const ny = clamp(startPos.y + (current.y - startClient.y), minY, maxY)
    if (nx !== x || ny !== y) {
      moved = true
      x = nx
      y = ny
      apply(x, y)
    }
  }

  const finishDrag = (event: PointerEvent, commit: boolean): void => {
    if (!dragging || event.pointerId !== pointerId) return
    dragging = false
    pointerId = -1
    group.style.cursor = 'grab'
    try {
      if (group.hasPointerCapture(event.pointerId)) group.releasePointerCapture(event.pointerId)
    } catch { /* 忽略已释放的捕获 */ }
    if (commit && moved) {
      onMove(toRatio(x, y))
    } else if (!commit) {
      x = startPos.x
      y = startPos.y
      apply(x, y)
    }
  }

  const onPointerUp = (event: PointerEvent): void => finishDrag(event, true)
  const onPointerCancel = (event: PointerEvent): void => finishDrag(event, false)

  const onKeyDown = (event: KeyboardEvent): void => {
    const step = event.shiftKey ? 0.05 : 0.01
    let dx = 0
    let dy = 0
    if (event.key === 'ArrowLeft') dx = -step * plot.width
    else if (event.key === 'ArrowRight') dx = step * plot.width
    else if (event.key === 'ArrowUp') dy = -step * plot.height
    else if (event.key === 'ArrowDown') dy = step * plot.height
    else return

    event.preventDefault()
    const nx = clamp(x + dx, minX, maxX)
    const ny = clamp(y + dy, minY, maxY)
    if (nx !== x || ny !== y) {
      x = nx
      y = ny
      apply(x, y)
      onMove(toRatio(x, y))
    }
  }

  group.addEventListener('pointerdown', onPointerDown)
  group.addEventListener('pointermove', onPointerMove)
  group.addEventListener('pointerup', onPointerUp)
  group.addEventListener('pointercancel', onPointerCancel)
  group.addEventListener('keydown', onKeyDown)

  return () => {
    group.removeEventListener('pointerdown', onPointerDown)
    group.removeEventListener('pointermove', onPointerMove)
    group.removeEventListener('pointerup', onPointerUp)
    group.removeEventListener('pointercancel', onPointerCancel)
    group.removeEventListener('keydown', onKeyDown)
    group.style.cursor = ''
    group.style.touchAction = ''
  }
}
