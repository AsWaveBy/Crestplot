// 只管显示，不参与计算。负号统一用 U+2212，表格粘回 Excel 时用 ascii 选项。
import type { Curve } from './contracts.ts'

const superscripts: Record<string, string> = {
  '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹',
}

export interface TextOptions {
  /** 用普通减号和 1.74e-5，给 Excel 用 */
  ascii?: boolean
}

function magnitude(value: number): number {
  if (value === 0 || !Number.isFinite(value)) return 0
  return Number(value.toExponential(15).split('e')[1])
}

/** 按十进制四舍五入。先消掉二进制尾差，例如 1.005 显示为 1.01。 */
function decimal(value: number, decimals: number): number {
  const clean = Number(value.toPrecision(14))
  if (!Number.isFinite(clean)) return value
  const [digits, exponent = '0'] = Math.abs(clean).toExponential().split('e')
  const shifted = Math.round(Number(`${digits}e${Number(exponent) + decimals}`))
  return Math.sign(clean) * Number(`${shifted}e${-decimals}`)
}

/** 按有效数字四舍五入，规则和 decimal 一致。 */
function roundSig(value: number, digits: number): number {
  return value === 0 ? 0 : decimal(value, digits - 1 - magnitude(Number(value.toPrecision(14))))
}

function minus(text: string, options?: TextOptions): string {
  return options?.ascii ? text : text.replace('-', '−')
}

function power(exponent: number, options?: TextOptions): string {
  if (options?.ascii) return `e${exponent}`
  return '×10' + [...String(exponent)].map(char => superscripts[char]).join('')
}

/** 固定小数位。decimals 为负时舍入到十位、百位。 */
export function fixed(value: number, decimals: number, options?: TextOptions): string {
  const rounded = decimal(value, decimals)
  const text = (rounded === 0 ? 0 : rounded).toFixed(Math.max(0, decimals))
  return minus(text, options)
}

/** 很大或很小的数改用科学计数法。 */
function scientific(scale: number): boolean {
  return scale !== 0 && (Math.abs(scale) < 1e-3 || Math.abs(scale) >= 1e5)
}

/** 有效数字。末尾的 0 保留，让读者看出精度。 */
export function sig(value: number, digits: number, options?: TextOptions): string {
  if (value === 0) return '0'
  if (scientific(value)) {
    const [mantissa, exponent] = value.toExponential(digits - 1).split('e')
    return minus(mantissa, options) + power(Number(exponent), options)
  }
  return fixed(value, Math.max(0, digits - 1 - magnitude(roundSig(value, digits))), options)
}

/** 原样显示用户给的数，不补 0 也不丢位。 */
export function raw(value: number, options?: TextOptions): string {
  if (scientific(value)) {
    const [mantissa, exponent] = Number(value.toPrecision(12)).toExponential().split('e')
    return minus(mantissa, options) + power(Number(exponent), options)
  }
  return minus(String(Number(value.toPrecision(12))), options)
}

/** 误差保留 1 位有效数字，首位是 1 时保留 2 位。返回要保留的小数位数。 */
function errorDecimals(error: number): number {
  const two = roundSig(error, 2)
  if (two.toExponential()[0] === '1') return 1 - magnitude(two)
  const one = roundSig(error, 1)
  // 0.096 进位成 0.10，首位变成 1，也写两位。
  return one.toExponential()[0] === '1' ? 1 - magnitude(one) : -magnitude(one)
}

export interface Measure {
  /** 浓度，例如 1.74 */
  value: string
  /** 误差，例如 0.05；没有误差时为 null */
  error: string | null
  /** 浓度保留的小数位（已换算到 exponent 之后） */
  decimals: number
  /** 共用的 10 的幂，0 表示不用科学计数法 */
  exponent: number
}

/** 浓度的小数位与误差对齐。没有误差时浓度保留 4 位有效数字。 */
export function withError(value: number, error: number | null, options?: TextOptions): Measure {
  const scale = Math.max(Math.abs(value), error ?? 0)
  const exponent = scientific(scale) ? magnitude(scale) : 0
  const v = exponent ? value / 10 ** exponent : value
  if (error === null || error <= 0) {
    const decimals = v === 0 ? 0 : Math.max(0, 3 - magnitude(roundSig(v, 4)))
    return { value: fixed(v, decimals, options), error: null, decimals, exponent }
  }
  const e = exponent ? error / 10 ** exponent : error
  const decimals = errorDecimals(e)
  return { value: fixed(v, decimals, options), error: fixed(e, decimals, options), decimals, exponent }
}

/** 「1.74 ± 0.05 mg/L」。没有误差时只写浓度和单位。 */
export function measureText(value: number, error: number | null, unit: string): string {
  const parts = withError(value, error)
  const tail = unit ? ` ${unit}` : ''
  const scale = parts.exponent ? power(parts.exponent) : ''
  if (parts.error === null) return parts.value + scale + tail
  const pair = `${parts.value} ± ${parts.error}`
  return (scale ? `(${pair})${scale}` : pair) + tail
}

/** 单独一格的浓度或误差，例如表格里的「1.74」「0.05」。 */
export function measureCell(measure: Measure, part: 'value' | 'error', options?: TextOptions): string {
  const text = part === 'value' ? measure.value : measure.error
  if (text === null) return '—'
  return measure.exponent ? text + power(measure.exponent, options) : text
}

/** 显示的数和真实值相差超过浮点误差时用约等号。 */
export function approx(shown: string, exact: number): '=' | '≈' {
  const value = parseShown(shown)
  return Math.abs(value - exact) <= 1e-9 * Math.max(Math.abs(exact), 1e-300) ? '=' : '≈'
}

function parseShown(text: string): number {
  const [mantissa, exponent] = text.replace('−', '-').split('×10')
  if (exponent === undefined) return Number(mantissa)
  const digits = [...exponent].map(char => Object.keys(superscripts).find(key => superscripts[key] === char) ?? '')
  return Number(`${mantissa}e${digits.join('')}`)
}

// ---------- 方程 ----------

/** 斜率 4 位有效数字。 */
export function slopeText(slope: number): string {
  return sig(slope, 4)
}

/** 截距和读数是同一种量，小数位按最高标准读数的 4 位有效数字定。 */
export function interceptText(intercept: number, maxReading: number): string {
  const scale = Math.max(Math.abs(maxReading), Math.abs(intercept))
  if (scientific(scale)) return sig(intercept, 4)
  return fixed(intercept, Math.max(0, 3 - magnitude(roundSig(scale, 4))))
}

/** 「A = 0.2000c + 0.0200」，过原点时没有截距项。 */
export function equationText(curve: Curve, symbols: { x: string; y: string }): string {
  const { fit } = curve
  const slope = slopeText(fit.slope)
  const head = `${symbols.y} = ${slope}${slope.includes('×') ? '·' : ''}${symbols.x}`
  if (fit.origin) return head
  const intercept = interceptText(Math.abs(fit.intercept), curve.maxReading - curve.subtracted)
  const sign = fit.intercept < 0 && /[1-9]/.test(intercept) ? '−' : '+'
  return `${head} ${sign} ${intercept}`
}

/** R² 至少 4 位小数；不到 1 时不显示成 1.0000。 */
export function r2Text(r2: number): string {
  for (let decimals = 4; decimals <= 8; decimals++) {
    const text = fixed(r2, decimals)
    if (r2 >= 1 || !text.startsWith('1')) return text
  }
  return r2 > 1 - 1e-12 ? fixed(1, 4) : '0.99999999'
}
