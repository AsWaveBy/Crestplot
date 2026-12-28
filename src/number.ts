import type { BadNumber } from './contracts.ts'

export type ParsedNumber =
  | { kind: 'empty' }
  | { kind: 'number'; value: number }
  | { kind: 'bad'; reason: BadNumber }

const plain = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i

/** 全角字符、数学减号和「1.2×10^-3」都转成普通写法，内容不变。 */
function normalize(raw: string): string {
  return raw
    .normalize('NFKC')
    .replace(/[\u200b\ufeff]/g, '')
    .trim()
    // 数字之间的空格不能删，「5 10」合成 510 会悄悄算错。
    .replace(/(?<!\d)\s+|\s+(?!\d)/g, '')
    .replace(/[\u2212\u2013\u2014]/g, '-')
    .replace(/^([+-]?[\d.]+)[×x*·]10\^?([+-]?\d+)$/i, '$1e$2')
}

/** 把一格原文转成数字。空白不是 0，看不懂的不猜。 */
export function parseNumber(raw: string): ParsedNumber {
  const text = normalize(raw)
  if (!text) return { kind: 'empty' }
  if (plain.test(text)) {
    const value = Number(text)
    if (Number.isFinite(value)) return { kind: 'number', value: value === 0 ? 0 : value }
    return { kind: 'bad', reason: 'text' }
  }
  if (text.startsWith('#')) return { kind: 'bad', reason: 'error-value' }
  if (/^[+-]?\d+,\d+(?:e[+-]?\d+)?$/i.test(text)) return { kind: 'bad', reason: 'decimal-comma' }
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?[a-zµμ%°‰/]/i.test(text)) return { kind: 'bad', reason: 'with-unit' }
  return { kind: 'bad', reason: 'text' }
}

/** 只要数字：空白和看不懂的都返回 null。 */
export function numberOrNull(raw: string): number | null {
  const parsed = parseNumber(raw)
  return parsed.kind === 'number' ? parsed.value : null
}
