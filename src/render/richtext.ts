// 上下标解析与 SVG tspan 渲染。不用 baseline-shift，避免 Word 和 Inkscape 忽略。

export interface RichRun {
  text: string
  shift: 'normal' | 'super' | 'sub'
}

const controlChars = /[\u0000-\u001F\u007F]/g
const subPrev = /[\p{L}\p{N})]/u
const tokenChar = /[A-Za-z0-9+\-−.]/

function stripControl(text: string): string {
  return text.replace(controlChars, '')
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function round2(value: number): string {
  const n = Math.round(value * 100) / 100
  return String(n === 0 ? 0 : n)
}

function pushRun(runs: RichRun[], text: string, shift: RichRun['shift']): void {
  if (!text) return
  const last = runs[runs.length - 1]
  if (last && last.shift === shift) {
    last.text += text
  } else {
    runs.push({ text, shift })
  }
}

/** 「mg·L^-1」「A_510」「Fe^2+」拆成普通、上标和下标三种片段。 */
export function parseRich(text: string): RichRun[] {
  const clean = stripControl(text)
  if (!clean) return []
  const runs: RichRun[] = []
  let i = 0

  while (i < clean.length) {
    const ch = clean[i]
    const isSuper = ch === '^'
    const isSub = ch === '_' && i > 0 && subPrev.test(clean[i - 1])

    if (isSuper || isSub) {
      const next = clean[i + 1]
      if (next === '{') {
        const end = clean.indexOf('}', i + 2)
        if (end > i + 2) {
          const body = clean.slice(i + 2, end)
          pushRun(runs, isSuper ? body.replace(/-/g, '−') : body, isSuper ? 'super' : 'sub')
          i = end + 1
          continue
        }
      } else if (next !== undefined && tokenChar.test(next)) {
        let end = i + 1
        while (end < clean.length && tokenChar.test(clean[end])) end++
        const body = clean.slice(i + 1, end)
        pushRun(runs, isSuper ? body.replace(/-/g, '−') : body, isSuper ? 'super' : 'sub')
        i = end
        continue
      }
    }

    pushRun(runs, ch, 'normal')
    i++
  }

  return runs
}

/** 转成可放进 <text> 的 tspan 字符串，内容已转义。 */
export function richTspans(text: string, fontSize: number): string {
  const runs = parseRich(text)
  if (!runs.length) return ''

  const subSize = round2(fontSize * 0.7)
  const superOffset = -fontSize * 0.35
  const subOffset = fontSize * 0.25
  let offset = 0
  let out = ''

  for (const run of runs) {
    const target = run.shift === 'super' ? superOffset : run.shift === 'sub' ? subOffset : 0
    const dy = target - offset
    offset = target
    const escaped = escapeXml(run.text)

    if (run.shift === 'normal' && Math.abs(dy) < 1e-6) {
      out += escaped
    } else {
      const attrs: string[] = []
      if (Math.abs(dy) >= 1e-6) attrs.push(`dy="${round2(dy)}"`)
      if (run.shift !== 'normal') attrs.push(`font-size="${subSize}"`)
      out += `<tspan ${attrs.join(' ')}>${escaped}</tspan>`
    }
  }

  return out
}
