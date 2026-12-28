// 直线拟合、合并 SD 和留一法外学生化残差。
import type { LineFit, Point } from '../contracts.ts'
import { tTwoSided } from './tdist.ts'

function cleanZero(value: number): number {
  return value === 0 ? 0 : value
}

/** 自变量全相同（过原点时全为 0）返回 null。 */
export function fitLine(points: readonly Point[], origin: boolean): LineFit | null {
  const n = points.length
  if (n === 0 || (!origin && n < 2)) return null

  let sumX = 0
  let sumY = 0
  let xMin = Infinity
  let xMax = -Infinity
  let maxAbsX = 0
  let maxAbsY = 0
  for (const point of points) {
    sumX += point.x
    sumY += point.y
    if (point.x < xMin) xMin = point.x
    if (point.x > xMax) xMax = point.x
    const ax = Math.abs(point.x)
    const ay = Math.abs(point.y)
    if (ax > maxAbsX) maxAbsX = ax
    if (ay > maxAbsY) maxAbsY = ay
  }
  const xMean = sumX / n
  const yMean = sumY / n

  let spread = 0
  let cross = 0
  let syy = 0
  if (origin) {
    for (const point of points) {
      spread += point.x * point.x
      cross += point.x * point.y
    }
  } else {
    // 先减均值再求和，减小大数相减的舍入误差。
    for (const point of points) {
      const dx = point.x - xMean
      const dy = point.y - yMean
      spread += dx * dx
      cross += dx * dy
      syy += dy * dy
    }
  }

  if (!(spread > 0)) return null

  const slope = cleanZero(cross / spread)
  const intercept = origin ? 0 : cleanZero(yMean - slope * xMean)
  const df = origin ? n - 1 : n - 2

  let sse = 0
  for (const point of points) {
    const resid = point.y - (slope * point.x + intercept)
    sse += resid * resid
  }

  const residualSd = df > 0 ? Math.sqrt(sse / df) : null
  const r2 = !origin && n >= 3 && syy > 0 ? Math.max(0, 1 - sse / syy) : null
  const xSpan = origin ? maxAbsX : xMax - xMin
  const flat = !Number.isFinite(slope) || Math.abs(slope) * xSpan <= 1e-12 * maxAbsY

  return { origin, slope, intercept, n, xMean, yMean, spread, cross, r2, residualSd, df, flat }
}

/** 各组合并 SD。没有任何一组有 SD 时返回 null。 */
export function pooledSd(groups: readonly { sd: number | null; count: number }[]): number | null {
  let sumSq = 0
  let totalDf = 0
  for (const group of groups) {
    if (group.sd === null || group.count <= 1) continue
    const df = group.count - 1
    sumSq += df * group.sd * group.sd
    totalDf += df
  }
  return totalDf > 0 ? Math.sqrt(sumSq / totalDf) : null
}

export interface LeftOut {
  /** points 里的下标 */
  index: number
  /** 外学生化残差 */
  t: number
  /** 双侧 p 值，未做 Bonferroni 校正 */
  p: number
  /** 其余点连成的线在该 X 处的值 */
  predicted: number
}

/** 逐点留一。其余点不够拟合出残差时返回空数组。 */
export function leaveOneOut(points: readonly Point[], origin: boolean): LeftOut[] {
  const n = points.length
  const minPoints = origin ? 3 : 4
  if (n < minPoints) return []

  const results: LeftOut[] = []
  for (let i = 0; i < n; i++) {
    const others: Point[] = []
    for (let j = 0; j < n; j++) {
      if (j !== i) others.push(points[j])
    }
    const sub = fitLine(others, origin)
    if (!sub || sub.residualSd === null || sub.df <= 0) continue

    const point = points[i]
    const predicted = sub.slope * point.x + sub.intercept
    const resid = point.y - predicted
    // 预测误差方差 = σ²(1 + v)，与经典帽矩阵公式 e_i / (s_(-i)√(1 − h_ii)) 等价，且避免 1 − h_ii 相消。
    const leverage = origin
      ? (point.x * point.x) / sub.spread
      : 1 / sub.n + ((point.x - sub.xMean) ** 2) / sub.spread
    const se = sub.residualSd * Math.sqrt(1 + leverage)

    let t: number
    let p: number
    if (se === 0) {
      t = resid === 0 ? 0 : resid > 0 ? Infinity : -Infinity
      p = resid === 0 ? 1 : 0
    } else {
      t = resid / se
      p = tTwoSided(t, sub.df)
    }
    results.push({ index: i, t, p, predicted })
  }
  return results
}
