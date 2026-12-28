// 坐标刻度：主刻度选 1、2、2.5、5 × 10ⁿ，目标 5–7 个。
import { fixed } from '../format.ts'

export interface Ticks {
  /** 取整后的坐标范围 */
  min: number
  max: number
  major: { value: number; label: string }[]
  minor: number[]
}

const mantissas = [1, 2, 2.5, 5] as const

const superscripts: Record<string, string> = {
  '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹',
}

function clean(value: number): number {
  const rounded = Number(value.toPrecision(12))
  return rounded === 0 ? 0 : rounded
}

function formatTick(value: number, decimals: number, sci: boolean, unitExp: number): string {
  const v = clean(value)
  if (!sci) return fixed(v, decimals)
  if (v === 0) return '0'
  const exp = Math.floor(Math.log10(Math.abs(v)) + 1e-12)
  const d = Math.max(0, exp - unitExp)
  const mantissa = fixed(v / 10 ** exp, d)
  const power = [...String(exp)].map(ch => superscripts[ch] ?? ch).join('')
  return `${mantissa}×10${power}`
}

/** fixedMin、fixedMax 为 true 时该端保持原值，不向外取整。 */
export function niceTicks(min: number, max: number, fixedRange?: { min?: boolean; max?: boolean }): Ticks {
  let loIn = Number.isFinite(min) ? min : 0
  let hiIn = Number.isFinite(max) ? max : 1
  if (loIn > hiIn) [loIn, hiIn] = [hiIn, loIn]
  const fixedMin = Boolean(fixedRange?.min)
  const fixedMax = Boolean(fixedRange?.max)

  if (loIn === hiIn) {
    const pad = loIn === 0 ? 1 : Math.abs(loIn) * 0.1
    loIn = loIn === 0 ? 0 : loIn - pad
    hiIn = hiIn + pad
  }

  const span = hiIn - loIn
  const baseExp = Math.floor(Math.log10(span / 5))

  interface Candidate {
    mantissa: number
    exp: number
    step: number
    lo: number
    hi: number
    kStart: number
    kEnd: number
    count: number
  }

  let best: Candidate | null = null
  const score = (c: Candidate): [number, number, number, number] => {
    const inTarget = c.count >= 5 && c.count <= 7 ? 0 : c.count >= 2 ? 1 : 2
    const dist = Math.abs(c.count - 6)
    const overshoot = (c.hi - c.lo) / span
    const preferClean = c.mantissa === 2.5 ? 1 : 0
    return [inTarget, dist, preferClean, overshoot]
  }

  const isBetter = (a: Candidate, b: Candidate): boolean => {
    const sa = score(a)
    const sb = score(b)
    for (let i = 0; i < sa.length; i++) {
      if (sa[i] !== sb[i]) return sa[i] < sb[i]
    }
    return false
  }

  for (let exp = baseExp - 1; exp <= baseExp + 2; exp++) {
    const scale = 10 ** exp
    for (const mantissa of mantissas) {
      const step = clean(mantissa * scale)
      if (step <= 0 || !Number.isFinite(step)) continue
      const kMin = fixedMin ? Math.ceil(loIn / step - 1e-9) : Math.floor(loIn / step + 1e-9)
      const kMax = fixedMax ? Math.floor(hiIn / step + 1e-9) : Math.ceil(hiIn / step - 1e-9)
      const lo = fixedMin ? loIn : clean(kMin * step)
      const hi = fixedMax ? hiIn : clean(kMax * step)
      const count = kMax - kMin + 1
      if (hi <= lo) continue
      const cand: Candidate = { mantissa, exp, step, lo, hi, kStart: kMin, kEnd: kMax, count }
      if (!best || isBetter(cand, best)) best = cand
    }
  }

  if (!best) {
    return {
      min: loIn,
      max: hiIn,
      major: [
        { value: clean(loIn), label: fixed(loIn, 2) },
        { value: clean(hiIn), label: fixed(hiIn, 2) },
      ],
      minor: [],
    }
  }

  const unitExp = best.mantissa === 2.5 ? best.exp - 1 : best.exp
  const decimals = Math.max(0, -unitExp)
  const maxAbs = Math.max(Math.abs(best.lo), Math.abs(best.hi))
  const sci = maxAbs > 0 && (maxAbs < 1e-3 || maxAbs >= 1e5)

  const major: { value: number; label: string }[] = []
  for (let k = best.kStart; k <= best.kEnd; k++) {
    const value = clean(k * best.step)
    major.push({ value, label: formatTick(value, decimals, sci, unitExp) })
  }

  // 间隔为 2×10ⁿ 时分 4 份（每份 0.5×10ⁿ），1、2.5、5 均分 5 份。
  const parts = best.mantissa === 2 ? 4 : 5
  const minorStep = best.step / parts
  const mStart = Math.ceil(best.lo / minorStep - 1e-9)
  const mEnd = Math.floor(best.hi / minorStep + 1e-9)
  const minor: number[] = []
  for (let j = mStart; j <= mEnd; j++) {
    if (j % parts === 0) continue
    const value = clean(j * minorStep)
    if (value > best.lo + 1e-9 * minorStep && value < best.hi - 1e-9 * minorStep) {
      minor.push(value)
    }
  }

  return { min: best.lo, max: best.hi, major, minor }
}
