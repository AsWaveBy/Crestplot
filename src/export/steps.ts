// 计算步骤和方程推导文字。全部复用分析结果，不重新拟合。
import type { Analysis, Curve, Sheet, StepsText, UnknownOk } from '../contracts.ts'
import {
  approx, equationText, fixed, interceptText, measureCell, measureText, r2Text, raw, sig, slopeText, withError,
} from '../format.ts'
import { lang } from '../i18n/core.ts'
import { exportText } from '../i18n/export.ts'
import { errorScope, flagText, noErrorText, rangeText, summaryText, twoGroupsText } from '../i18n/findings.ts'
import { sampleName, symbols } from '../labels.ts'
import { numberOrNull } from '../number.ts'

const controlChars = /[\u0000-\u001F\u007F]/g

function cleanText(text: string): string {
  return text.replace(/[\t\r\n]+/g, ' ').replace(controlChars, '')
}

function escapeHtml(text: string): string {
  return cleanText(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function withUnit(value: string, unit: string): string {
  return unit ? `${value} ${unit}` : value
}

function excludedList(sheet: Sheet, unit: string): string[] {
  const xCol = sheet.standards.columns.findIndex(col => col.role === 'x')
  if (xCol < 0) return []
  const seen = new Set<string>()
  const result: string[] = []
  for (const row of sheet.standards.rows) {
    if (!row.excluded) continue
    const cell = row.cells[xCol] ?? ''
    const parsed = numberOrNull(cell)
    const label = parsed !== null ? raw(parsed) : cleanText(cell).trim()
    if (!label || seen.has(label)) continue
    seen.add(label)
    result.push(withUnit(label, unit))
  }
  return result
}

function buildDetail(curve: Curve): string[] {
  const t = exportText()
  const { fit } = curve
  const lines: string[] = []

  const xMeanStr = sig(fit.xMean, 4)
  const yMeanStr = sig(fit.yMean, 4)
  const spreadStr = sig(fit.spread, 4)
  const crossStr = sig(fit.cross, 4)
  const aStr = slopeText(fit.slope)

  if (fit.origin) {
    lines.push(
      t.detailSummaryOrigin(fit.n, approx(xMeanStr, fit.xMean), xMeanStr, approx(yMeanStr, fit.yMean), yMeanStr),
    )
    lines.push(
      t.detailSumsOrigin(approx(spreadStr, fit.spread), spreadStr, approx(crossStr, fit.cross), crossStr),
    )
    lines.push(t.detailSlopeOrigin(crossStr, spreadStr, approx(aStr, fit.slope), aStr))
    lines.push(t.detailInterceptOrigin)
    lines.push(t.detailOriginNoR2)
    return lines
  }

  lines.push(
    t.detailSummary(fit.n, approx(xMeanStr, fit.xMean), xMeanStr, approx(yMeanStr, fit.yMean), yMeanStr),
  )
  lines.push(
    t.detailSums(approx(spreadStr, fit.spread), spreadStr, approx(crossStr, fit.cross), crossStr),
  )
  lines.push(t.detailSlope(crossStr, spreadStr, approx(aStr, fit.slope), aStr))

  const bStr = interceptText(fit.intercept, curve.maxReading - curve.subtracted)
  const aTerm = fit.slope < 0 ? `(${aStr})` : aStr
  const xTerm = fit.xMean < 0 ? `(${xMeanStr})` : xMeanStr
  lines.push(t.detailIntercept(yMeanStr, aTerm, xTerm, approx(bStr, fit.intercept), bStr))

  if (fit.r2 !== null) {
    const syy = curve.groups.reduce((sum, g) => sum + (g.mean - curve.subtracted - fit.yMean) ** 2, 0)
    const syyStr = sig(syy, 4)
    const r2Str = r2Text(fit.r2)
    lines.push(t.detailR2(approx(syyStr, syy), syyStr, approx(r2Str, fit.r2), r2Str))
  } else if (fit.n === 2) {
    lines.push(twoGroupsText())
  } else {
    lines.push(t.detailFlatR2)
  }

  return lines
}

function buildSampleLines(
  sample: UnknownOk,
  index: number,
  curve: Curve,
  sym: { x: string; y: string },
  unit: string,
  zh: boolean,
): string[] {
  const t = exportText()
  const { fit } = curve
  const sep = zh ? '　' : ': '
  const comma = zh ? '，' : ', '
  const lines: string[] = []

  const name = cleanText(sampleName(sample.name, index))
  if (sample.readings.length > 1) {
    lines.push(t.sampleHeadingMulti(name, sample.readings.length, raw(sample.mean)))
  } else {
    lines.push(t.sampleHeading(name))
  }

  // 反算公式：扣空白时显式减去 B，截距为负时写成加号。
  const yText = raw(sample.mean)
  const blankPart = curve.subtracted !== 0
    ? (curve.subtracted < 0 ? `+ ${raw(Math.abs(curve.subtracted))}` : `− ${raw(curve.subtracted)}`)
    : null

  let numerator: string
  if (fit.origin) {
    numerator = blankPart ? `(${yText} ${blankPart})` : yText
  } else {
    const bAbs = interceptText(Math.abs(fit.intercept), curve.maxReading - curve.subtracted)
    const bOp = fit.intercept < 0 && /[1-9]/.test(bAbs) ? '+' : '−'
    numerator = blankPart ? `(${yText} ${blankPart} ${bOp} ${bAbs})` : `(${yText} ${bOp} ${bAbs})`
  }

  const aText = slopeText(fit.slope)
  const divisor = fit.slope < 0 ? `(${aText})` : aText

  const concM = withError(sample.conc, sample.error)
  const concVal = measureCell(concM, 'value')
  const concEq = approx(concVal, sample.conc)
  const diluted = sample.factor > 1 || (sample.volumes !== null && sample.volumes.final !== sample.volumes.aliquot)

  let measuredLine = `${t.stepMeasured}${sep}${sym.x} = ${numerator} ÷ ${divisor} ${concEq} ${withUnit(concVal, unit)}`
  if (sample.error !== null) {
    const errVal = measureCell(concM, 'error')
    measuredLine += `${comma}${t.error95(withUnit(errVal, unit))}`
    if (!diluted) {
      measuredLine += `${comma}${t.writtenAs(measureText(sample.conc, sample.error, unit))}`
    }
  } else if (sample.noError !== null) {
    measuredLine += zh ? `（${noErrorText(sample.noError)}）` : ` (${noErrorText(sample.noError)})`
  }
  lines.push(measuredLine)

  if (diluted) {
    const factorExpr = sample.volumes
      ? `× (${raw(sample.volumes.final)} ÷ ${raw(sample.volumes.aliquot)})`
      : `× ${raw(sample.factor)}`
    const stockM = withError(sample.stock, sample.stockError)

    if (sample.stockError !== null) {
      const canFixed = concM.exponent === 0
        && stockM.exponent === 0
        && Math.abs(sample.stock) >= 1e-3
        && Math.abs(sample.stock) < 1e5
      const stockRaw = canFixed
        ? fixed(sample.stock, Math.max(concM.decimals, stockM.decimals))
        : sig(sample.stock, 4)
      const stockEq = approx(stockRaw, sample.stock)
      lines.push(
        `${t.stepStock}${sep}${concVal} ${factorExpr} ${stockEq} ${stockRaw}${comma}${t.writtenAs(measureText(sample.stock, sample.stockError, unit))}`,
      )
    } else {
      const stockVal = measureCell(stockM, 'value')
      const stockEq = approx(stockVal, sample.stock)
      lines.push(`${t.stepStock}${sep}${concVal} ${factorExpr} ${stockEq} ${withUnit(stockVal, unit)}`)
    }
  }

  if (sample.flags.length > 0) {
    lines.push(t.sampleNotes(sample.flags.map(flagText).join(t.flagJoin)))
  }

  return lines
}

/** curve 为 null 时返回 null。 */
export function calculationSteps(sheet: Sheet, analysis: Analysis): StepsText | null {
  const { curve } = analysis
  if (!curve) return null

  const t = exportText()
  const zh = lang() === 'zh'
  const sep = zh ? '　' : ': '
  const comma = zh ? '，' : ', '
  const unit = cleanText(sheet.labels.xUnit).trim()
  const sym = symbols(sheet.labels)
  const { fit } = curve

  const lines: string[] = []
  const curveParts: string[] = [equationText(curve, sym)]
  if (fit.r2 !== null) curveParts.push(`R² = ${r2Text(fit.r2)}`)
  if (fit.origin) curveParts.push(t.fixedOrigin)
  curveParts.push(t.fitRange(withUnit(rangeText(curve.xMin, curve.xMax), unit)))
  if (sheet.fit.subtractBlank && !analysis.blankMissing && curve.blank !== null) {
    curveParts.push(t.blankSubtracted(raw(curve.blank)))
  }

  const summary = summaryText(curve)
  lines.push(
    zh
      ? `${t.stepCurve}${sep}${curveParts.join(comma)}（${summary}）`
      : `${t.stepCurve}${sep}${curveParts.join(comma)} (${summary})`,
  )

  const excluded = excludedList(sheet, unit)
  if (excluded.length > 0) {
    lines.push(t.excludedPoints(excluded.join(t.listJoin)))
  }

  analysis.unknowns.forEach((item, index) => {
    if (item.status === 'ok') {
      lines.push(...buildSampleLines(item, index, curve, sym, unit, zh))
    }
  })

  lines.push(t.stepsFooter(errorScope()))

  const pStyle = "margin:0 0 6px;font-family:Arial,'Microsoft YaHei',sans-serif;font-size:10.5pt;line-height:1.5;color:#000000;"
  const html = lines.map(line => `<p style="${pStyle}">${escapeHtml(line)}</p>`).join('')

  return {
    detail: buildDetail(curve),
    lines,
    plain: lines.join('\n'),
    html,
  }
}
