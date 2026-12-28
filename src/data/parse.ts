// 剪贴板文字读成网格。

const MAX_ROWS = 2000
const MAX_COLS = 50
const CELL_TRIM = /^[\s\u00a0\u200b\ufeff]+|[\s\u00a0\u200b\ufeff]+$/g
const DECIMAL_COMMA = /^[+-]?\d+,\d+(?:e[+-]?\d+)?$/i

type Separator = '\t' | ',' | ';' | 'spaces' | null

function cleanCell(cell: string): string {
  return cell.replace(CELL_TRIM, '')
}

function isRowEmpty(row: string[]): boolean {
  return row.every(cell => cell === '')
}

/** 检测引号之外是否存在指定字符，避免把引号内的制表符误判为列分隔符。 */
function hasUnquotedChar(text: string, target: string): boolean {
  let inQuote = false
  let atFieldStart = true
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inQuote) {
      if (ch === '"') {
        if (text[i + 1] === '"') i++
        else inQuote = false
      }
      continue
    }
    if (ch === '"' && atFieldStart) {
      inQuote = true
      atFieldStart = false
      continue
    }
    if (ch === target) return true
    if (ch === '\n' || ch === ',' || ch === ';' || ch === '\t') atFieldStart = true
    else if (ch !== ' ' && ch !== '\u00a0') atFieldStart = false
  }
  return false
}

/** 按指定分隔符解析文本，支持 RFC 4180 风格的双引号、引号内换行和 "" 转义。 */
function parseDelimited(text: string, sep: Separator): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let inQuote = false
  let atFieldStart = true
  let i = 0

  if (sep === 'spaces') {
    while (i < text.length && (text[i] === ' ' || text[i] === '\u00a0')) i++
  }

  while (i < text.length) {
    const ch = text[i]

    if (inQuote) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"'
          i += 2
        } else {
          inQuote = false
          i++
        }
      } else {
        cell += ch
        i++
      }
      continue
    }

    if (ch === '"' && atFieldStart) {
      inQuote = true
      atFieldStart = false
      i++
      continue
    }

    if (ch === '\n') {
      row.push(cleanCell(cell))
      rows.push(row)
      row = []
      cell = ''
      atFieldStart = true
      i++
      if (sep === 'spaces') {
        while (i < text.length && (text[i] === ' ' || text[i] === '\u00a0')) i++
      }
      continue
    }

    if (sep === '\t' || sep === ',' || sep === ';') {
      if (ch === sep) {
        row.push(cleanCell(cell))
        cell = ''
        atFieldStart = true
        i++
        continue
      }
    } else if (sep === 'spaces' && (ch === ' ' || ch === '\u00a0')) {
      let end = i + 1
      while (end < text.length && (text[end] === ' ' || text[end] === '\u00a0')) end++
      if (end - i >= 2) {
        if (end < text.length && text[end] !== '\n') {
          row.push(cleanCell(cell))
          cell = ''
          atFieldStart = true
        }
        i = end
        continue
      }
    }

    cell += ch
    // 引号前的空白不阻止引号模式，但遇到非空白字符后不再进入引号模式。
    if (atFieldStart && ch !== ' ' && ch !== '\u00a0') atFieldStart = false
    i++
  }

  if (row.length > 0 || cell !== '') {
    row.push(cleanCell(cell))
    rows.push(row)
  }

  return rows
}

function consistentColumns(rows: string[][]): number | null {
  let width: number | null = null
  for (const row of rows) {
    if (isRowEmpty(row)) continue
    if (row.length < 2) return null
    if (width === null) width = row.length
    else if (row.length !== width) return null
  }
  return width
}

function chooseGrid(text: string): string[][] {
  if (hasUnquotedChar(text, '\t')) return parseDelimited(text, '\t')

  const semiGrid = parseDelimited(text, ';')
  const semiWidth = consistentColumns(semiGrid)
  // 欧式分号 CSV 用逗号当小数点（如 0,5;0,122），优先按分号拆，避免被逗号拆碎。
  if (semiWidth !== null && semiGrid.some(row => row.some(cell => DECIMAL_COMMA.test(cell)))) {
    return semiGrid
  }

  const commaGrid = parseDelimited(text, ',')
  if (consistentColumns(commaGrid) !== null) return commaGrid

  if (semiWidth !== null) return semiGrid

  const spaceGrid = parseDelimited(text, 'spaces')
  const nonEmptySpaceRows = spaceGrid.filter(row => !isRowEmpty(row))
  if (nonEmptySpaceRows.length > 0 && nonEmptySpaceRows.every(row => row.length >= 2)) {
    return spaceGrid
  }

  return parseDelimited(text, null)
}

/** 没有内容或超出上限时返回 null。各行列数一致。 */
export function readGrid(text: string): string[][] | null {
  const normalized = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n')
  if (!normalized.replace(CELL_TRIM, '')) return null

  const rows = chooseGrid(normalized)

  // 去掉末尾空行，保留中间空行以维持原始行号对应关系。
  while (rows.length > 0 && isRowEmpty(rows[rows.length - 1])) rows.pop()
  if (rows.length === 0) return null

  let maxCols = 0
  for (const row of rows) {
    if (row.length > maxCols) maxCols = row.length
  }
  if (maxCols === 0) return null

  for (const row of rows) {
    while (row.length < maxCols) row.push('')
  }

  let firstCol = 0
  while (firstCol < maxCols && rows.every(row => row[firstCol] === '')) firstCol++
  let lastCol = maxCols - 1
  while (lastCol >= firstCol && rows.every(row => row[lastCol] === '')) lastCol--
  if (firstCol > lastCol) return null

  const colCount = lastCol - firstCol + 1
  if (rows.length > MAX_ROWS || colCount > MAX_COLS) return null

  return firstCol === 0 && colCount === maxCols
    ? rows
    : rows.map(row => row.slice(firstCol, lastCol + 1))
}
