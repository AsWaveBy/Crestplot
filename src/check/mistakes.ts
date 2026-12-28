// 算错排查：按常见错法重算并比对学生答案，认不出时逐项排查中间步骤。
import type {
  AnswerReview, Curve, MistakeKind, MistakeMatch, Sheet, StepCheck, StepName, UnknownOk, UnknownResult, UnknownRow,
} from '../contracts.ts'
import { approx, interceptText, raw, sig, slopeText } from '../format.ts'
import { numberOrNull, parseNumber } from '../number.ts'

function relDiff(given: number, expected: number): number {
  if (expected === 0) return given === 0 ? 0 : Infinity
  return Math.abs(given - expected) / Math.abs(expected)
}

function addExpr(left: string, value: number, text: string): string {
  const abs = text.replace(/^−/, '')
  if (value < 0 && /[1-9]/.test(abs)) return `${left} − ${abs}`
  return `${left} + ${abs}`
}

function subExpr(left: string, value: number, text: string): string {
  const abs = text.replace(/^−/, '')
  if (value < 0 && /[1-9]/.test(abs)) return `${left} + ${abs}`
  return `${left} − ${abs}`
}

function finishFormula(expr: string, value: number): string {
  const shown = sig(value, 3)
  return `${expr} ${approx(shown, value)} ${shown}`
}

function concExpr(curve: Curve, y: number): string {
  const { fit } = curve
  const yStr = raw(y)
  const aStr = slopeText(fit.slope)
  const bStr = interceptText(fit.intercept, curve.maxReading - curve.subtracted)
  if (curve.subtracted === 0) {
    if (fit.origin) return `${yStr} ÷ ${aStr}`
    return `(${subExpr(yStr, fit.intercept, bStr)}) ÷ ${aStr}`
  }
  const subStr = interceptText(curve.subtracted, curve.maxReading)
  const yMinusSub = subExpr(yStr, curve.subtracted, subStr)
  if (fit.origin || !/[1-9]/.test(bStr)) return `(${yMinusSub}) ÷ ${aStr}`
  return `(${subExpr(yMinusSub, fit.intercept, bStr)}) ÷ ${aStr}`
}

function collectMistakes(curve: Curve, result: UnknownOk, answer: number): MistakeMatch[] {
  const byKind = new Map<MistakeKind, MistakeMatch>()

  function consider(kind: MistakeKind, value: number, expr: string): void {
    if (!Number.isFinite(value)) return
    const diff = relDiff(answer, value)
    const prev = byKind.get(kind)
    // 同一种错法有多种变体时，只留和学生答案最接近的。
    if (!prev || diff < prev.diff) {
      byKind.set(kind, { kind, value, diff, formula: finishFormula(expr, value) })
    }
  }

  const { rawFit, rawOriginFit, swappedFit, blank } = curve
  const a = rawFit.slope
  const b = rawFit.intercept
  const y = result.mean
  const d = result.factor
  const c = result.conc
  const correct = result.stock
  const origin = curve.fit.origin

  const yStr = raw(y)
  const aStr = slopeText(a)
  const bStr = interceptText(b, curve.maxReading)
  const cStr = sig(c, 3)
  const dStr = raw(d)
  const mulD = d !== 1 ? ` × ${dStr}` : ''

  if (d !== 1) {
    consider('not-multiplied', c, concExpr(curve, y))
    consider('divided', c / d, `${cStr} ÷ ${dStr}`)
    if (result.volumes) {
      const { final, aliquot } = result.volumes
      const fStr = raw(final)
      const qStr = raw(aliquot)
      consider('volume-sum', (c * (final + aliquot)) / aliquot, `${cStr} × (${fStr} + ${qStr}) ÷ ${qStr}`)
      consider('volume-sum', (c * (final - aliquot)) / aliquot, `${cStr} × (${fStr} − ${qStr}) ÷ ${qStr}`)
    }
  }

  if (!origin && !rawFit.flat) {
    consider('no-intercept', (y / a) * d, `${yStr} ÷ ${aStr}${mulD}`)
    if (blank !== null) {
      const shifted = b - blank
      const shiftedStr = interceptText(shifted, curve.maxReading)
      consider('no-intercept', ((y - shifted) / a) * d, `(${subExpr(yStr, shifted, shiftedStr)}) ÷ ${aStr}${mulD}`)
    }
    consider('intercept-sign', ((y + b) / a) * d, `(${addExpr(yStr, b, bStr)}) ÷ ${aStr}${mulD}`)
    if (blank !== null) {
      const blankStr = interceptText(blank, curve.maxReading)
      const numer = subExpr(subExpr(yStr, blank, blankStr), b, bStr)
      consider('sample-blank-only', ((y - blank - b) / a) * d, `(${numer}) ÷ ${aStr}${mulD}`)
    }
  }

  if (!origin && !rawOriginFit.flat) {
    consider('forced-origin', (y / rawOriginFit.slope) * d, `${yStr} ÷ ${slopeText(rawOriginFit.slope)}${mulD}`)
  }

  if (origin && !rawFit.flat) {
    consider('not-origin', ((y - b) / a) * d, `(${subExpr(yStr, b, bStr)}) ÷ ${aStr}${mulD}`)
  }

  const swappedInner = addExpr(`${aStr} × ${yStr}`, b, bStr)
  consider('swapped', (a * y + b) * d, d !== 1 ? `(${swappedInner}) × ${dStr}` : swappedInner)
  if (swappedFit && !swappedFit.flat) {
    const xScale = Math.max(Math.abs(curve.xMin), Math.abs(curve.xMax))
    const bPrimeStr = interceptText(swappedFit.intercept, xScale)
    consider(
      'swapped',
      ((y - swappedFit.intercept) / swappedFit.slope) * d,
      `(${subExpr(yStr, swappedFit.intercept, bPrimeStr)}) ÷ ${slopeText(swappedFit.slope)}${mulD}`,
    )
  }

  const correctStr = sig(correct, 3)
  consider('unit-1000', correct * 1000, `${correctStr} × 1000`)
  consider('unit-1000', correct / 1000, `${correctStr} ÷ 1000`)

  return [...byKind.values()]
}

function checkSteps(sheet: Sheet, curve: Curve, row: UnknownRow, result: UnknownOk, answer: number): AnswerReview {
  const steps: StepCheck[] = []

  const slopeGiven = numberOrNull(sheet.student.slope)
  steps.push({
    step: 'slope',
    state: slopeGiven === null ? 'missing' : relDiff(slopeGiven, curve.fit.slope) <= 0.01 ? 'ok' : 'mismatch',
    expected: curve.fit.slope,
    given: slopeGiven,
  })

  if (!curve.fit.origin) {
    const interceptGiven = numberOrNull(sheet.student.intercept)
    const tol = 0.005 * Math.abs(curve.maxReading)
    steps.push({
      step: 'intercept',
      state: interceptGiven === null ? 'missing' : Math.abs(interceptGiven - curve.fit.intercept) <= tol ? 'ok' : 'mismatch',
      expected: curve.fit.intercept,
      given: interceptGiven,
    })
  }

  if (result.factor !== 1) {
    const dilutedGiven = numberOrNull(row.dilutedAnswer)
    steps.push({
      step: 'diluted',
      state: dilutedGiven === null ? 'missing' : relDiff(dilutedGiven, result.conc) <= 0.01 ? 'ok' : 'mismatch',
      expected: result.conc,
      given: dilutedGiven,
    })
  }

  steps.push({
    step: 'final',
    state: 'mismatch',
    expected: result.stock,
    given: answer,
  })

  const firstIndex = steps.findIndex(item => item.state === 'mismatch')
  const firstMismatch: StepName = steps[firstIndex].step
  const missing: StepName[] = []
  for (let i = 0; i < firstIndex; i++) {
    if (steps[i].state === 'missing') missing.push(steps[i].step)
  }

  return { state: 'unrecognized', steps, firstMismatch, missing }
}

/** 用常见错法各算一遍，找出哪种会得到学生的答案。 */
export function reviewAnswer(sheet: Sheet, curve: Curve, row: UnknownRow, result: UnknownResult): AnswerReview {
  if (result.status !== 'ok') return { state: 'none' }

  const parsed = parseNumber(row.answer)
  if (parsed.kind === 'empty') return { state: 'none' }
  if (parsed.kind === 'bad') {
    const rowIndex = sheet.unknowns.findIndex(item => item.id === row.id)
    return {
      state: 'invalid',
      issue: {
        code: 'bad-number',
        reason: parsed.reason,
        raw: row.answer.trim(),
        ref: { table: 'unknown', row: row.id, field: 'answer' },
        rowNumber: rowIndex >= 0 ? rowIndex + 1 : 0,
        colNumber: 0,
      },
    }
  }

  const answer = parsed.value
  const candidates = collectMistakes(curve, result, answer)
  const diffToCorrect = relDiff(answer, result.stock)

  if (diffToCorrect <= 0.01) {
    let also: MistakeMatch | null = null
    if (diffToCorrect > 0.004) {
      for (const candidate of candidates) {
        if (candidate.diff <= 0.0015 && (!also || candidate.diff < also.diff)) {
          also = candidate
        }
      }
    }
    return { state: 'match', also }
  }

  const matches = candidates
    .filter(candidate => candidate.diff <= 0.01)
    .sort((a, b) => a.diff - b.diff)

  if (matches.length > 0) return { state: 'mistakes', matches }

  return checkSteps(sheet, curve, row, result, answer)
}
