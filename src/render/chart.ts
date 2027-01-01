// 标准曲线 SVG 渲染。纯函数，不碰 DOM，不重新拟合。
import type { Analysis, ChartImage, Sheet, UnknownOk } from '../contracts.ts'
import { equationText, r2Text } from '../format.ts'
import { axisTitle, sampleName, symbols } from '../labels.ts'
import { numberOrNull } from '../number.ts'
import { reportStyle } from '../styles/report.ts'
import { parseRich, richTspans } from './richtext.ts'
import { niceTicks } from './ticks.ts'

const PT_PER_MM = 72 / 25.4
const controlChars = /[\u0000-\u001F\u007F]/g
const wideChar = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/
const narrowChar = /[\s.,:;'|!()[\]\-−]/
const superChar = /[⁻⁰¹²³⁴⁵⁶⁷⁸⁹]/

function num(value: number): string {
  const rounded = Math.round(value * 100) / 100
  return String(rounded === 0 ? 0 : rounded)
}

function clamp(value: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, value))
}

function escapeXml(text: string): string {
  return text
    .replace(controlChars, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** 估算文字在给定字号（pt）下的渲染宽度，用于留白与方程框尺寸。 */
function estimateWidth(text: string, fontSize: number): number {
  let width = 0
  for (const ch of text.replace(controlChars, '')) {
    if (wideChar.test(ch)) width += fontSize
    else if (superChar.test(ch)) width += fontSize * 0.42
    else if (narrowChar.test(ch)) width += fontSize * 0.34
    else width += fontSize * 0.58
  }
  return width
}

function estimateRichWidth(text: string, fontSize: number): number {
  let width = 0
  for (const run of parseRich(text)) {
    const size = run.shift === 'normal' ? fontSize : fontSize * 0.7
    width += estimateWidth(run.text, size)
  }
  return width
}

function autoRange(values: number[]): { min: number; max: number } {
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min
  const pad = span > 0 ? span * 0.05 : (Math.abs(min) * 0.1 || 1)
  const lo = min >= 0 ? Math.max(0, min - pad) : min - pad
  return { min: lo, max: max + pad }
}

function resolveRange(
  values: number[], rawMin: string, rawMax: string,
): { min: number; max: number; fixed: { min: boolean; max: boolean } } {
  const auto = autoRange(values)
  let userMin = numberOrNull(rawMin)
  let userMax = numberOrNull(rawMax)
  if (userMin !== null && userMax !== null && userMin >= userMax) {
    userMin = null
    userMax = null
  }
  const candMin = userMin ?? auto.min
  const candMax = userMax ?? auto.max
  if (candMin >= candMax) {
    return { min: auto.min, max: auto.max, fixed: { min: false, max: false } }
  }
  return {
    min: candMin,
    max: candMax,
    fixed: { min: userMin !== null, max: userMax !== null },
  }
}

function equationSvgLine(eq: string, sym: { x: string; y: string }): string {
  const prefix = `${sym.y} = `
  if (!eq.startsWith(prefix)) return escapeXml(eq)
  const rest = eq.slice(prefix.length)
  const xIndex = rest.indexOf(sym.x)
  if (xIndex < 0) return escapeXml(eq)
  const beforeX = rest.slice(0, xIndex)
  const afterX = rest.slice(xIndex + sym.x.length)
  return `<tspan font-style="italic">${escapeXml(sym.y)}</tspan> = ${escapeXml(beforeX)}<tspan font-style="italic">${escapeXml(sym.x)}</tspan>${escapeXml(afterX)}`
}

/** curve 为 null 时返回 null。 */
export function buildChart(sheet: Sheet, analysis: Analysis): ChartImage | null {
  const { curve } = analysis
  if (!curve) return null

  const style = reportStyle
  const widthMm = sheet.chart.width > 0 ? sheet.chart.width : 140
  const heightMm = sheet.chart.height > 0 ? sheet.chart.height : 105
  const fontSize = sheet.chart.fontSize > 0 ? sheet.chart.fontSize : 10
  const viewW = widthMm * PT_PER_MM
  const viewH = heightMm * PT_PER_MM
  const { fit } = curve

  const okUnknowns: { sample: UnknownOk; index: number }[] = []
  analysis.unknowns.forEach((item, index) => {
    if (item.status === 'ok') okUnknowns.push({ sample: item, index })
  })

  // 收集自动范围要包住的全部点：标准点、误差棒、过原点起点、以及打开投影时的未知样。
  const xValues: number[] = []
  const yValues: number[] = []
  for (const group of curve.groups) {
    const y = group.mean - curve.subtracted
    xValues.push(group.x)
    yValues.push(y)
    if (sheet.chart.errorBars && group.sd !== null) {
      yValues.push(y - group.sd, y + group.sd)
    }
  }
  if (fit.origin) {
    xValues.push(0)
    yValues.push(0)
  }
  if (sheet.chart.showUnknowns) {
    for (const { sample } of okUnknowns) {
      xValues.push(sample.conc)
      yValues.push(sample.mean - curve.subtracted)
    }
  }

  const xBounds = resolveRange(xValues, sheet.chart.xMin, sheet.chart.xMax)
  const yBounds = resolveRange(yValues, sheet.chart.yMin, sheet.chart.yMax)
  const xTicks = niceTicks(xBounds.min, xBounds.max, xBounds.fixed)
  const yTicks = niceTicks(yBounds.min, yBounds.max, yBounds.fixed)

  // 根据字号与 Y 轴刻度文字宽度算边距，避免刻度文字和坐标轴标题重叠。
  const tickFontSize = fontSize * 0.95
  const tickGap = Math.max(4, fontSize * 0.45)
  const maxYTickW = Math.max(...yTicks.major.map(t => estimateWidth(t.label, tickFontSize)), fontSize * 1.5)
  const xTitleRaw = axisTitle(sheet, 'x')
  const yTitleRaw = axisTitle(sheet, 'y')

  const rawLeft = tickGap + maxYTickW + fontSize * 0.65 + fontSize * 1.2 + fontSize * 0.5
  const rawRight = Math.max(16, fontSize * 1.6)
  const rawTop = Math.max(12, fontSize * 1.2)
  const rawBottom = tickGap + tickFontSize * 1.15 + fontSize * 0.55 + fontSize * 1.2 + fontSize * 0.5

  const maxHorizMargin = viewW * 0.75
  const horizScale = rawLeft + rawRight > maxHorizMargin ? maxHorizMargin / (rawLeft + rawRight) : 1
  const marginLeft = rawLeft * horizScale
  const marginRight = rawRight * horizScale

  const maxVertMargin = viewH * 0.75
  const vertScale = rawTop + rawBottom > maxVertMargin ? maxVertMargin / (rawTop + rawBottom) : 1
  const marginTop = rawTop * vertScale
  const marginBottom = rawBottom * vertScale

  const plot = {
    x: marginLeft,
    y: marginTop,
    width: Math.max(1, viewW - marginLeft - marginRight),
    height: Math.max(1, viewH - marginTop - marginBottom),
  }
  const plotRight = plot.x + plot.width
  const plotBottom = plot.y + plot.height

  const xSpan = xTicks.max - xTicks.min || 1
  const ySpan = yTicks.max - yTicks.min || 1
  const xToSvg = (value: number) => plot.x + ((value - xTicks.min) / xSpan) * plot.width
  const yToSvg = (value: number) => plotBottom - ((value - yTicks.min) / ySpan) * plot.height
  const lineY = (x: number) => fit.slope * x + fit.intercept

  const parts: string[] = []
  const fontAttr = style.fontFamily.replace(/"/g, "'")

  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${num(widthMm)}mm" height="${num(heightMm)}mm" viewBox="0 0 ${num(viewW)} ${num(viewH)}" font-family="${escapeXml(fontAttr)}" font-size="${num(fontSize)}" fill="${style.ink}">`,
  )
  parts.push(
    `  <defs><clipPath id="crestplot-clip"><rect x="${num(plot.x)}" y="${num(plot.y)}" width="${num(plot.width)}" height="${num(plot.height)}"/></clipPath></defs>`,
  )
  parts.push(`  <rect x="0" y="0" width="${num(viewW)}" height="${num(viewH)}" fill="${style.paper}"/>`)

  // 裁剪区内容：拟合线、外推虚线、未知样投影。
  parts.push('  <g clip-path="url(#crestplot-clip)">')

  const lineStartX = fit.origin ? Math.min(0, curve.xMin) : curve.xMin
  const lineEndX = fit.origin ? Math.max(0, curve.xMax) : curve.xMax

  // 外推虚线延伸（仅在打开未知样投影且有样品落在拟合范围外时绘制）。
  if (sheet.chart.showUnknowns && okUnknowns.length > 0) {
    const minConc = Math.min(...okUnknowns.map(u => u.sample.conc))
    const maxConc = Math.max(...okUnknowns.map(u => u.sample.conc))
    if (minConc < lineStartX) {
      parts.push(
        `    <line x1="${num(xToSvg(minConc))}" y1="${num(yToSvg(lineY(minConc)))}" x2="${num(xToSvg(lineStartX))}" y2="${num(yToSvg(lineY(lineStartX)))}" stroke="${style.ink}" stroke-width="${num(style.line)}" stroke-dasharray="4 3"/>`,
      )
    }
    if (maxConc > lineEndX) {
      parts.push(
        `    <line x1="${num(xToSvg(lineEndX))}" y1="${num(yToSvg(lineY(lineEndX)))}" x2="${num(xToSvg(maxConc))}" y2="${num(yToSvg(lineY(maxConc)))}" stroke="${style.ink}" stroke-width="${num(style.line)}" stroke-dasharray="4 3"/>`,
      )
    }
  }

  // 拟合实线
  parts.push(
    `    <line x1="${num(xToSvg(lineStartX))}" y1="${num(yToSvg(lineY(lineStartX)))}" x2="${num(xToSvg(lineEndX))}" y2="${num(yToSvg(lineY(lineEndX)))}" stroke="${style.ink}" stroke-width="${num(style.line)}"/>`,
  )

  // 未知样投影虚线（Y 轴到线，再从线到 X 轴）。
  if (sheet.chart.showUnknowns) {
    for (const { sample } of okUnknowns) {
      const px = xToSvg(sample.conc)
      const py = yToSvg(sample.mean - curve.subtracted)
      parts.push(
        `    <line x1="${num(plot.x)}" y1="${num(py)}" x2="${num(px)}" y2="${num(py)}" stroke="${style.guide}" stroke-width="${num(style.errorBar)}" stroke-dasharray="3 2.5"/>`,
        `    <line x1="${num(px)}" y1="${num(py)}" x2="${num(px)}" y2="${num(plotBottom)}" stroke="${style.guide}" stroke-width="${num(style.errorBar)}" stroke-dasharray="3 2.5"/>`,
      )
    }
  }

  parts.push('  </g>')

  // 点和误差棒不裁剪，否则浓度为 0 的点落在边框上会少半个。它们等边框画完再放上去。
  const marks: string[] = []
  const inPlot = (px: number, py: number) =>
    px >= plot.x - 0.01 && px <= plotRight + 0.01 && py >= plot.y - 0.01 && py <= plotBottom + 0.01

  // 误差棒（均值 ± SD），超出坐标范围的部分截到边框为止，截断的一端不画横线。
  const capHalf = style.errorCap / 2
  if (sheet.chart.errorBars) {
    for (const group of curve.groups) {
      if (group.sd === null || group.sd <= 0) continue
      const yMean = group.mean - curve.subtracted
      const px = xToSvg(group.x)
      if (!inPlot(px, yToSvg(yMean))) continue
      const yTop = yToSvg(yMean + group.sd)
      const yBot = yToSvg(yMean - group.sd)
      // 误差棒比标准点还短时完全被点盖住，只会露出横帽的角，让圆点变形。
      if (yBot - yTop <= style.pointDiameter) continue
      marks.push(
        `    <line x1="${num(px)}" y1="${num(Math.max(plot.y, yTop))}" x2="${num(px)}" y2="${num(Math.min(plotBottom, yBot))}" stroke="${style.ink}" stroke-width="${num(style.errorBar)}"/>`,
      )
      for (const end of [yTop, yBot]) {
        if (!inPlot(px, end)) continue
        marks.push(
          `    <line x1="${num(px - capHalf)}" y1="${num(end)}" x2="${num(px + capHalf)}" y2="${num(end)}" stroke="${style.ink}" stroke-width="${num(style.errorBar)}"/>`,
        )
      }
    }
  }

  // 标准点
  const radius = style.pointDiameter / 2
  for (const group of curve.groups) {
    const px = xToSvg(group.x)
    const py = yToSvg(group.mean - curve.subtracted)
    if (!inPlot(px, py)) continue
    marks.push(`    <circle cx="${num(px)}" cy="${num(py)}" r="${num(radius)}" fill="${style.ink}"/>`)
  }

  // 未知样空心圆交点与样品名
  if (sheet.chart.showUnknowns) {
    const labelSize = fontSize * 0.85
    const labelPad = radius + 3.5
    for (const { sample, index } of okUnknowns) {
      const px = xToSvg(sample.conc)
      const py = yToSvg(sample.mean - curve.subtracted)
      if (!inPlot(px, py)) continue
      marks.push(
        `    <circle cx="${num(px)}" cy="${num(py)}" r="${num(radius)}" fill="${style.paper}" stroke="${style.ink}" stroke-width="${num(style.line)}"/>`,
      )
      const label = sampleName(sample.name, index)
      const labelW = estimateWidth(label, labelSize)
      const placeLeft = px + labelPad + labelW > plotRight - 4
      const lx = placeLeft ? px - labelPad : px + labelPad
      const anchor = placeLeft ? 'end' : 'start'
      // 按斜率方向错开拟合线，避免文字压线。
      const preferBelow = fit.slope >= 0 ? !placeLeft : placeLeft
      const rawLy = preferBelow ? py + labelSize * 0.95 : py - 4
      const ly = clamp(rawLy, plot.y + labelSize, plotBottom - 3)
      marks.push(
        `    <text x="${num(lx)}" y="${num(ly)}" text-anchor="${anchor}" font-size="${num(labelSize)}" fill="${style.ink}">${escapeXml(label)}</text>`,
      )
    }
  }

  // 刻度线（朝内，只画在下边和左边）
  parts.push('  <g>')
  for (const tick of xTicks.major) {
    const px = xToSvg(tick.value)
    if (px > plot.x + 0.1 && px < plotRight - 0.1) {
      parts.push(
        `    <line x1="${num(px)}" y1="${num(plotBottom)}" x2="${num(px)}" y2="${num(plotBottom - style.majorTick)}" stroke="${style.ink}" stroke-width="${num(style.frame)}"/>`,
      )
    }
  }
  for (const value of xTicks.minor) {
    const px = xToSvg(value)
    if (px > plot.x + 0.1 && px < plotRight - 0.1) {
      parts.push(
        `    <line x1="${num(px)}" y1="${num(plotBottom)}" x2="${num(px)}" y2="${num(plotBottom - style.minorTick)}" stroke="${style.ink}" stroke-width="${num(style.errorBar)}"/>`,
      )
    }
  }
  for (const tick of yTicks.major) {
    const py = yToSvg(tick.value)
    if (py > plot.y + 0.1 && py < plotBottom - 0.1) {
      parts.push(
        `    <line x1="${num(plot.x)}" y1="${num(py)}" x2="${num(plot.x + style.majorTick)}" y2="${num(py)}" stroke="${style.ink}" stroke-width="${num(style.frame)}"/>`,
      )
    }
  }
  for (const value of yTicks.minor) {
    const py = yToSvg(value)
    if (py > plot.y + 0.1 && py < plotBottom - 0.1) {
      parts.push(
        `    <line x1="${num(plot.x)}" y1="${num(py)}" x2="${num(plot.x + style.minorTick)}" y2="${num(py)}" stroke="${style.ink}" stroke-width="${num(style.errorBar)}"/>`,
      )
    }
  }
  parts.push('  </g>')

  // 四边封闭黑色边框
  parts.push(
    `  <rect x="${num(plot.x)}" y="${num(plot.y)}" width="${num(plot.width)}" height="${num(plot.height)}" fill="none" stroke="${style.ink}" stroke-width="${num(style.frame)}"/>`,
  )
  if (marks.length > 0) parts.push('  <g>', ...marks, '  </g>')

  // 刻度文字
  const xTickLabelY = plotBottom + tickGap + tickFontSize * 0.85
  parts.push(`  <g font-size="${num(tickFontSize)}" fill="${style.ink}">`)
  for (const tick of xTicks.major) {
    const px = xToSvg(tick.value)
    parts.push(`    <text x="${num(px)}" y="${num(xTickLabelY)}" text-anchor="middle">${escapeXml(tick.label)}</text>`)
  }
  for (const tick of yTicks.major) {
    const py = yToSvg(tick.value)
    parts.push(`    <text x="${num(plot.x - tickGap)}" y="${num(py)}" dy="0.35em" text-anchor="end">${escapeXml(tick.label)}</text>`)
  }
  parts.push('  </g>')

  // 坐标轴标题（支持上下标，Y 轴标题竖排）
  const xTitleY = xTickLabelY + fontSize * 0.55 + fontSize * 0.95
  parts.push(
    `  <text x="${num(plot.x + plot.width / 2)}" y="${num(xTitleY)}" text-anchor="middle" font-size="${num(fontSize)}">${richTspans(xTitleRaw, fontSize)}</text>`,
  )

  const yTitleX = Math.max(fontSize * 0.95, plot.x - tickGap - maxYTickW - fontSize * 0.75)
  const yTitleY = plot.y + plot.height / 2
  parts.push(
    `  <text x="${num(yTitleX)}" y="${num(yTitleY)}" text-anchor="middle" font-size="${num(fontSize)}" transform="rotate(-90 ${num(yTitleX)} ${num(yTitleY)})">${richTspans(yTitleRaw, fontSize)}</text>`,
  )

  // 方程框（可选，带 data-part="equation"）
  let equationBox: ChartImage['equation'] = null
  if (sheet.chart.showEquation) {
    const sym = symbols(sheet.labels)
    const eqLine1 = equationText(curve, sym)
    const eqLine2 = fit.r2 !== null ? `R² = ${r2Text(fit.r2)}` : null
    const eqFontSize = fontSize * 0.95
    const lineH = eqFontSize * 1.38
    const padX = eqFontSize * 0.55
    const padY = eqFontSize * 0.42

    const w1 = estimateRichWidth(eqLine1, eqFontSize)
    const w2 = eqLine2 ? estimateWidth(eqLine2, eqFontSize) : 0
    const boxW = Math.min(plot.width, Math.max(w1, w2) + padX * 2)
    const boxH = Math.min(plot.height, (eqLine2 ? lineH * 2 : lineH) + padY * 2)

    const inset = Math.max(9, fontSize * 0.95)
    let eqX: number
    let eqY: number
    if (sheet.chart.equation) {
      eqX = plot.x + sheet.chart.equation.x * plot.width
      eqY = plot.y + sheet.chart.equation.y * plot.height
    } else if (fit.slope < 0) {
      eqX = plotRight - inset - boxW
      eqY = plot.y + inset
    } else {
      eqX = plot.x + inset
      eqY = plot.y + inset
    }

    const maxEqX = Math.max(plot.x, plotRight - boxW)
    const maxEqY = Math.max(plot.y, plotBottom - boxH)
    eqX = clamp(eqX, plot.x, maxEqX)
    eqY = clamp(eqY, plot.y, maxEqY)
    equationBox = { x: eqX, y: eqY, width: boxW, height: boxH }

    parts.push(`  <g data-part="equation" transform="translate(${num(eqX)}, ${num(eqY)})">`)
    parts.push(
      `    <rect x="0" y="0" width="${num(boxW)}" height="${num(boxH)}" rx="2" fill="${style.paper}" fill-opacity="0.88"/>`,
    )
    parts.push(
      `    <text x="${num(padX)}" y="${num(padY + eqFontSize * 0.92)}" font-size="${num(eqFontSize)}">${equationSvgLine(eqLine1, sym)}</text>`,
    )
    if (eqLine2 && fit.r2 !== null) {
      parts.push(
        `    <text x="${num(padX)}" y="${num(padY + lineH + eqFontSize * 0.92)}" font-size="${num(eqFontSize)}"><tspan font-style="italic">R</tspan>² = ${escapeXml(r2Text(fit.r2))}</text>`,
      )
    }
    parts.push('  </g>')
  }

  parts.push('</svg>')

  return {
    svg: parts.join('\n'),
    width: widthMm,
    height: heightMm,
    plot,
    range: { xMin: xTicks.min, xMax: xTicks.max, yMin: yTicks.min, yMax: yTicks.max },
    equation: equationBox,
  }
}
