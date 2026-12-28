// 反算浓度、稀释和误差。
import type { Curve, Issue, NoErrorReason, ResultFlag, UnknownRow } from '../contracts.ts'
import { parseNumber } from '../number.ts'
import { tQuantile } from './tdist.ts'

export interface Inverted {
  conc: number
  error: number | null
  noError: NoErrorReason | null
}

/** 测定液浓度判断外推和负值时共用的相对浮点容差。 */
export function concTolerance(curve: Curve): number {
  return 1e-12 * Math.max(Math.abs(curve.xMin), Math.abs(curve.xMax))
}

/** 判断测定液浓度相对标曲范围的状态标记，原液浓度不参与判断。 */
export function resultFlags(curve: Curve, conc: number, error: number | null): ResultFlag[] {
  const flags: ResultFlag[] = []
  const tol = concTolerance(curve)
  if (conc < curve.xMin - tol || conc > curve.xMax + tol) flags.push('extrapolated')
  if (conc < -tol) flags.push('negative')
  else if (error !== null && conc - error <= 0) flags.push('near-zero')
  return flags
}

/** mean 是未扣空白的读数均值，count 是读数次数。fit.flat 时不要调用。 */
export function invert(curve: Curve, mean: number, count: number): Inverted {
  const { fit } = curve
  const y0 = mean - curve.subtracted
  const conc = (y0 - fit.intercept) / fit.slope

  if (fit.n <= 2 || fit.residualSd === null) {
    return { conc, error: null, noError: 'two-points' }
  }

  const t = tQuantile(0.975, fit.df)
  const s = fit.residualSd
  const absSlope = Math.abs(fit.slope)
  const a2Spread = fit.slope * fit.slope * fit.spread
  const reliability = (t * s) ** 2 / a2Spread
  if (!Number.isFinite(reliability) || reliability >= 0.05) {
    return { conc, error: null, noError: 'unreliable' }
  }

  // 标准样取均值而未知样单次读数时，不能把 sᵤ 省成 s，否则 95% 区间覆盖率偏低。
  const su = curve.readingSd !== null ? Math.max(s, curve.readingSd) : s
  const inside = fit.origin
    ? (su * su) / count + (s * s * y0 * y0) / a2Spread
    : (su * su) / count + s * s * (1 / fit.n + ((y0 - fit.yMean) ** 2) / a2Spread)
  const error = (t / absSlope) * Math.sqrt(inside)
  const xScale = Math.max(Math.abs(curve.xMin), Math.abs(curve.xMax))

  if (!Number.isFinite(error) || error <= 1e-9 * xScale) {
    return { conc, error: null, noError: 'no-scatter' }
  }

  return { conc, error, noError: null }
}

export type ResolvedDilution =
  | { ok: true; factor: number; volumes: { final: number; aliquot: number } | null }
  | { ok: false; issue: Issue }

export function resolveDilution(row: UnknownRow): ResolvedDilution {
  const { dilution } = row
  if (dilution.mode === 'factor') {
    const parsed = parseNumber(dilution.factor)
    if (parsed.kind === 'empty') return { ok: true, factor: 1, volumes: null }
    if (parsed.kind === 'bad') {
      return {
        ok: false,
        issue: {
          code: 'bad-number',
          reason: parsed.reason,
          raw: dilution.factor.trim(),
          ref: { table: 'unknown', row: row.id, field: 'factor' },
          rowNumber: 0,
          colNumber: 0,
        },
      }
    }
    if (parsed.value < 1) {
      return { ok: false, issue: { code: 'factor-below-one', ref: { table: 'unknown', row: row.id, field: 'factor' } } }
    }
    return { ok: true, factor: parsed.value, volumes: null }
  }

  const finalP = parseNumber(dilution.final)
  const aliquotP = parseNumber(dilution.aliquot)
  if (finalP.kind === 'empty' && aliquotP.kind === 'empty') {
    return { ok: true, factor: 1, volumes: null }
  }
  if (finalP.kind === 'bad') {
    return {
      ok: false,
      issue: {
        code: 'bad-number',
        reason: finalP.reason,
        raw: dilution.final.trim(),
        ref: { table: 'unknown', row: row.id, field: 'final' },
        rowNumber: 0,
        colNumber: 0,
      },
    }
  }
  if (aliquotP.kind === 'bad') {
    return {
      ok: false,
      issue: {
        code: 'bad-number',
        reason: aliquotP.reason,
        raw: dilution.aliquot.trim(),
        ref: { table: 'unknown', row: row.id, field: 'aliquot' },
        rowNumber: 0,
        colNumber: 0,
      },
    }
  }
  if (finalP.kind === 'empty') {
    return { ok: false, issue: { code: 'volume-missing', ref: { table: 'unknown', row: row.id, field: 'final' } } }
  }
  if (aliquotP.kind === 'empty') {
    return { ok: false, issue: { code: 'volume-missing', ref: { table: 'unknown', row: row.id, field: 'aliquot' } } }
  }
  if (finalP.value <= 0) {
    return { ok: false, issue: { code: 'volume-invalid', ref: { table: 'unknown', row: row.id, field: 'final' } } }
  }
  if (aliquotP.value <= 0) {
    return { ok: false, issue: { code: 'volume-invalid', ref: { table: 'unknown', row: row.id, field: 'aliquot' } } }
  }
  const factor = finalP.value / aliquotP.value
  if (!Number.isFinite(factor) || factor < 1) {
    return { ok: false, issue: { code: 'factor-below-one', ref: { table: 'unknown', row: row.id, field: 'final' } } }
  }
  return { ok: true, factor, volumes: { final: finalP.value, aliquot: aliquotP.value } }
}
