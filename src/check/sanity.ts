// 合理性检查。只说发现了什么、建议查哪里，不下合格与否的结论。
import type { CellRef, Check, Curve, Sheet, UnknownResult, UnknownRow } from '../contracts.ts'
import { isAbsorbance, sampleName } from '../labels.ts'
import { leaveOneOut, pooledSd } from '../math/fit.ts'
import type { LeftOut } from '../math/fit.ts'
import { parseNumber } from '../number.ts'

function firstStandardYRef(sheet: Sheet, curve: Curve): CellRef {
  const yCols: { id: string; index: number }[] = []
  for (let c = 0; c < sheet.standards.columns.length; c++) {
    const col = sheet.standards.columns[c]
    if (col.role === 'y') yCols.push({ id: col.id, index: c })
  }
  for (const row of sheet.standards.rows) {
    if (row.excluded) continue
    for (const col of yCols) {
      if (parseNumber(row.cells[col.index] ?? '').kind === 'number') {
        return { table: 'standard', row: row.id, column: col.id }
      }
    }
  }
  return curve.groups[0].refs[0]
}

function firstUnknownReadingRef(row: UnknownRow): CellRef {
  for (let i = 0; i < row.readings.length; i++) {
    if (parseNumber(row.readings[i]).kind === 'number') {
      return { table: 'unknown', row: row.id, field: 'reading', index: i }
    }
  }
  return { table: 'unknown', row: row.id, field: 'reading', index: 0 }
}

/** 按计划里的顺序返回提示。样品名用 labels.ts 的 sampleName。 */
export function sanityChecks(sheet: Sheet, curve: Curve, unknowns: readonly UnknownResult[]): Check[] {
  const checks: Check[] = []

  // 1. 曲线方向反了
  if (isAbsorbance(sheet.labels.yName) && !curve.fit.flat && curve.fit.slope < 0) {
    checks.push({
      kind: 'direction',
      slope: curve.fit.slope,
      ref: firstStandardYRef(sheet, curve),
    })
  }

  // 2. 单位混用（未知样任一读数 > 10 × 最高标准读数）
  if (curve.maxReading > 0) {
    const limit = 10 * curve.maxReading
    for (let i = 0; i < unknowns.length; i++) {
      const result = unknowns[i]
      const row = sheet.unknowns[i]
      if (!row || result.status !== 'ok') continue
      for (let j = 0; j < row.readings.length; j++) {
        const parsed = parseNumber(row.readings[j])
        if (parsed.kind === 'number' && parsed.value > limit) {
          checks.push({
            kind: 'unit-mix',
            sample: sampleName(row.name, i),
            reading: parsed.value,
            maxReading: curve.maxReading,
            ref: { table: 'unknown', row: row.id, field: 'reading', index: j },
          })
          break
        }
      }
    }
  }

  // 3. 某个标准点偏离（留一法 + Bonferroni 校正，最多报 |t| 最大的一个）
  if (curve.groups.length >= 5) {
    const points = curve.groups.map(group => ({ x: group.x, y: group.mean - curve.subtracted }))
    let maxAbsY = 0
    for (const point of points) {
      const ay = Math.abs(point.y)
      if (ay > maxAbsY) maxAbsY = ay
    }
    const leftOut = leaveOneOut(points, curve.fit.origin)
    const n = points.length
    let best: LeftOut | null = null
    for (const item of leftOut) {
      const resid = Math.abs(points[item.index].y - item.predicted)
      if (resid <= 1e-9 * maxAbsY) continue
      if (item.p * n >= 0.05) continue
      if (!best || Math.abs(item.t) > Math.abs(best.t)) best = item
    }
    if (best) {
      const group = curve.groups[best.index]
      checks.push({
        kind: 'outlier',
        index: best.index + 1,
        x: group.x,
        mean: group.mean,
        predicted: best.predicted + curve.subtracted,
        p: best.p,
        ref: group.refs[0],
      })
    }
  }

  // 4. 某组平行读数太散
  for (let i = 0; i < curve.groups.length; i++) {
    const group = curve.groups[i]
    if (group.sd === null) continue
    const others = curve.groups
      .filter((_, j) => j !== i)
      .map(other => ({ sd: other.sd, count: other.readings.length }))
    const othersSd = pooledSd(others)
    if (othersSd === null || othersSd === 0) continue
    if (group.sd > 4 * othersSd) {
      checks.push({
        kind: 'scatter',
        index: i + 1,
        x: group.x,
        sd: group.sd,
        othersSd,
        ref: group.refs[0],
      })
    }
  }

  // 5. 外推、负浓度、与 0 分不开（按检查种类分组，每种内按样品顺序）
  for (let i = 0; i < unknowns.length; i++) {
    const result = unknowns[i]
    const row = sheet.unknowns[i]
    if (!row || result.status !== 'ok' || !result.flags.includes('extrapolated')) continue
    checks.push({
      kind: 'extrapolated',
      sample: sampleName(row.name, i),
      conc: result.conc,
      xMin: curve.xMin,
      xMax: curve.xMax,
      side: result.conc < curve.xMin ? 'below' : 'above',
      ref: firstUnknownReadingRef(row),
    })
  }

  for (let i = 0; i < unknowns.length; i++) {
    const result = unknowns[i]
    const row = sheet.unknowns[i]
    if (!row || result.status !== 'ok' || !result.flags.includes('negative')) continue
    checks.push({
      kind: 'negative',
      sample: sampleName(row.name, i),
      conc: result.conc,
      ref: firstUnknownReadingRef(row),
    })
  }

  for (let i = 0; i < unknowns.length; i++) {
    const result = unknowns[i]
    const row = sheet.unknowns[i]
    if (!row || result.status !== 'ok' || !result.flags.includes('near-zero') || result.error === null) continue
    checks.push({
      kind: 'near-zero',
      sample: sampleName(row.name, i),
      conc: result.conc,
      error: result.error,
      ref: firstUnknownReadingRef(row),
    })
  }

  return checks
}
