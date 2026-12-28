// Student t 分布：用正则化不完全贝塔函数（Lanczos log-gamma + Lentz 连分式）实现。

const logSqrt2Pi = 0.5 * Math.log(2 * Math.PI)

const lanczos = [
  0.99999999999980993,
  676.5203681218851,
  -1259.1392167224028,
  771.32342877765313,
  -176.61502916214059,
  12.507343278686905,
  -0.13857109526572012,
  9.9843695780195716e-6,
  1.5056327351493116e-7,
]

function lanczosSeries(z: number): number {
  const u = z - 1
  let sum = lanczos[0]
  for (let i = 1; i < lanczos.length; i++) sum += lanczos[i] / (u + i)
  return sum
}

function logGamma(z: number): number {
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z)
  const w = z + 6.5
  return logSqrt2Pi + (z - 0.5) * Math.log(w) - w + Math.log(lanczosSeries(z))
}

/** ln(Γ(a) / Γ(a + b))。大自由度时直接相消主项，避免大数相减丢精度。 */
function logGammaRatio(a: number, b: number): number {
  if (a < 0.5) return logGamma(a) - logGamma(a + b)
  const w1 = a + 6.5
  const w2 = w1 + b
  return -(a - 0.5) * Math.log1p(b / w1) - b * Math.log(w2) + b + Math.log(lanczosSeries(a) / lanczosSeries(a + b))
}

function logBeta(a: number, b: number): number {
  return a >= b ? logGamma(b) + logGammaRatio(a, b) : logGamma(a) + logGammaRatio(b, a)
}

/** Lentz 修正连分式求不完全贝塔因子，要求 x < (a + 1) / (a + b + 2)。 */
function betaCf(x: number, a: number, b: number): number {
  const maxIter = 500
  const eps = 3e-15
  const tiny = 1e-30
  const qab = a + b
  const qap = a + 1
  const qam = a - 1
  let c = 1
  let d = 1 - (qab * x) / qap
  if (Math.abs(d) < tiny) d = tiny
  d = 1 / d
  let h = d
  for (let m = 1; m <= maxIter; m++) {
    const m2 = 2 * m
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2))
    d = 1 + aa * d
    if (Math.abs(d) < tiny) d = tiny
    c = 1 + aa / c
    if (Math.abs(c) < tiny) c = tiny
    d = 1 / d
    h *= d * c

    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2))
    d = 1 + aa * d
    if (Math.abs(d) < tiny) d = tiny
    c = 1 + aa / c
    if (Math.abs(c) < tiny) c = tiny
    d = 1 / d
    const delta = d * c
    h *= delta
    if (Math.abs(delta - 1) <= eps) break
  }
  return h
}

/** 正则化不完全贝塔函数 I_x(a, b)，同时传入 y = 1 − x 和精确的 ln(x)、ln(y) 以保尾精度。 */
function regBeta(x: number, y: number, logX: number, logY: number, a: number, b: number): number {
  if (x <= 0) return 0
  if (y <= 0) return 1
  const front = Math.exp(a * logX + b * logY - logBeta(a, b))
  if (x < (a + 1) / (a + b + 2)) return (front * betaCf(x, a, b)) / a
  return 1 - (front * betaCf(y, b, a)) / b
}

function logTPdf(t: number, df: number): number {
  const half = df / 2
  const r = (t * t) / df
  const logTerm = r < 1 ? Math.log1p(r) : Math.log(1 + r)
  return -logGammaRatio(half, 0.5) - 0.5 * Math.log(df * Math.PI) - ((df + 1) / 2) * logTerm
}

/** 双侧 p 值 P(|T| ≥ |t|)。直接算尾部概率，避免小 p 值丢精度。 */
export function tTwoSided(t: number, df: number): number {
  if (!(df > 0) || Number.isNaN(t)) return Number.NaN
  if (t === 0) return 1
  if (!Number.isFinite(t)) return 0
  const t2 = t * t
  if (!Number.isFinite(t2)) return 0
  const denom = df + t2
  const x = df / denom
  const y = t2 / denom
  const logX = t2 < df ? -Math.log1p(t2 / df) : Math.log(x)
  const logY = df < t2 ? -Math.log1p(df / t2) : Math.log(y)
  const value = regBeta(x, y, logX, logY, df / 2, 0.5)
  return Math.max(0, Math.min(1, value))
}

/** P(T ≤ t) */
export function tCdf(t: number, df: number): number {
  if (!(df > 0) || Number.isNaN(t)) return Number.NaN
  if (t === 0) return 0.5
  if (t === Infinity) return 1
  if (t === -Infinity) return 0
  const tail = 0.5 * tTwoSided(t, df)
  return t > 0 ? 1 - tail : tail
}

/** 分位数，例如 tQuantile(0.975, 3) ≈ 3.182446 */
export function tQuantile(p: number, df: number): number {
  if (!(df > 0) || !(p >= 0 && p <= 1)) return Number.NaN
  if (p === 0) return -Infinity
  if (p === 1) return Infinity
  if (p === 0.5) return 0
  if (p < 0.5) return -tQuantile(1 - p, df)
  if (df === 1) return p > 0.75 ? 1 / Math.tan(Math.PI * (1 - p)) : Math.tan(Math.PI * (p - 0.5))
  if (df === 2) return (2 * p - 1) / Math.sqrt(2 * p * (1 - p))

  // 求 tTwoSided(t, df) = 2(1 − p) 的正根，用带区间保护的牛顿法兼顾收敛与速度。
  const target = 2 * (1 - p)
  let lo = 0
  let hi = 1
  while (tTwoSided(hi, df) > target) {
    lo = hi
    hi *= 2
    if (!Number.isFinite(hi)) return Infinity
  }
  let t = 0.5 * (lo + hi)
  for (let i = 0; i < 100; i++) {
    const diff = tTwoSided(t, df) - target
    if (diff > 0) lo = t
    else hi = t
    if (hi - lo <= 1e-13 * Math.max(1, t) || Math.abs(diff) <= 1e-15 * target) break
    const slope = -2 * Math.exp(logTPdf(t, df))
    const next = slope !== 0 ? t - diff / slope : Number.NaN
    t = next > lo && next < hi ? next : 0.5 * (lo + hi)
  }
  return t
}
