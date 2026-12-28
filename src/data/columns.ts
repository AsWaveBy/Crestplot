// 认列和表头拆解。
import type { ColumnRole, PasteColumn, PastePlan, PasteQuestion } from '../contracts.ts'
import { parseNumber } from '../number.ts'

const KNOWN_UNITS = new Set([
  'mM', 'uM', 'μM', 'µM', 'nM', 'pM', 'fM',
  'ppm', 'ppb', 'ppt', 'wt%', 'vol%', '%', '‰',
  'kg', 'mg', 'ug', 'μg', 'µg', 'ng', 'pg',
  'mL', 'ml', 'uL', 'μL', 'µL', 'nL',
  'mol', 'mmol', 'umol', 'μmol', 'µmol', 'nmol', 'pmol',
  'AU', 'mAU', 'a.u.', 'OD', 'RFU', 'RLU', 'cps',
  'nm', 'um', 'μm', 'µm', 'mm', 'cm', 'dm',
  'mV', 'uV', 'μV', 'µV', 'mA', 'uA', 'μA', 'µA',
  'Hz', 'kHz', 'MHz', 'ms', 'min', 'hr',
  '°C', '℃', '°F', 'Pa', 'kPa', 'MPa', 'bar', 'atm',
  'kDa', 'Da', 'Eq', 'mEq',
])

const COMPOUND_UNIT = /^[a-zA-Zµμ%°‰℃Ω]+(?:[·*][a-zA-Zµμ%°‰℃Ω]+)*(?:\/[a-zA-Zµμ0-9%°‰℃Ω·*^⁻⁰¹²³⁴⁵⁶⁷⁸⁹+-]+|\^[+-]?\d+|⁻?[⁰¹²³⁴⁵⁶⁷⁸⁹]+)+$/
const BRACKET_HEADER = /^(.+?)\s*[(（\[［]([^()（）\[\]［］]+)[)）\]］]\s*$/
const SLASH_SPACED = /^(.+?)\s+\/\s+(.+)$/
const SLASH_CJK = /^([\u4e00-\u9fff]+)\s*\/\s*([a-zA-Zµμ%°‰℃].*)$/
const SPACE_TAIL = /^(.+?)\s+(\S+)$/

function looksLikeUnit(token: string): boolean {
  return KNOWN_UNITS.has(token) || COMPOUND_UNIT.test(token)
}

/** 把表头拆成名称和单位，例如「浓度 (mg/L)」→ { name: '浓度', unit: 'mg/L' }。 */
export function splitHeader(header: string): { name: string; unit: string } {
  const trimmed = header.trim()
  if (!trimmed) return { name: '', unit: '' }

  const bracket = BRACKET_HEADER.exec(trimmed)
  if (bracket) {
    const name = bracket[1].trim()
    const unit = bracket[2].trim()
    // 括号里纯数字通常是重复次编号（如「读数 (1)」），不当作单位。
    if (name && unit && !/^\d+$/.test(unit)) return { name, unit }
  }

  const slash = SLASH_SPACED.exec(trimmed) ?? SLASH_CJK.exec(trimmed)
  if (slash) {
    const name = slash[1].trim()
    const unit = slash[2].trim()
    if (name && unit) return { name, unit }
  }

  const space = SPACE_TAIL.exec(trimmed)
  if (space) {
    const name = space[1].trim()
    const tail = space[2].trim()
    if (name && looksLikeUnit(tail)) return { name, unit: tail }
  }

  return { name: trimmed, unit: '' }
}

function isNumericCell(raw: string): boolean {
  const parsed = parseNumber(raw)
  return parsed.kind === 'number'
    || (parsed.kind === 'bad' && (parsed.reason === 'decimal-comma' || parsed.reason === 'with-unit'))
}

function detectHeader(grid: string[][]): boolean {
  if (grid.length < 2) return false
  const first = grid[0]
  for (let col = 0; col < first.length; col++) {
    const parsed = parseNumber(first[col])
    // #N/A、#DIV/0! 这类错误值不算表头，只有真正的文本格才算。
    if (parsed.kind !== 'bad' || parsed.reason !== 'text') continue
    for (let row = 1; row < grid.length; row++) {
      if (isNumericCell(grid[row][col])) return true
    }
  }
  return false
}

function isSdHeader(name: string): boolean {
  return /标准偏?差/.test(name)
    || /(?:^|[^a-z])(?:r?sd|stdev|std\.?\s*dev(?:iation)?)(?:[^a-z]|$)/i.test(name)
}

function isMeanHeader(name: string): boolean {
  return /均值|平均/.test(name)
    || /(?:^|[^a-z])(?:mean|average|avg)(?:[^a-z]|$)/i.test(name)
}

function isXHeader(name: string): boolean {
  if (isSdHeader(name)) return false
  return /浓度|标准/.test(name) || /conc/i.test(name) || /^c$/i.test(name)
}

function isYHeader(name: string): boolean {
  return /吸光度|读数/.test(name)
    || /abs|signal|reading/i.test(name)
    || /^[ay]\s*[_-]?\s*\d+$/i.test(name)
}

function isSampleIdHeader(name: string): boolean {
  if (!name || isXHeader(name) || isYHeader(name) || isSdHeader(name) || isMeanHeader(name)) {
    return false
  }
  return /编号|序号/.test(name)
    || /^样品(?:名|名称|号)?$/.test(name)
    || /^(?:no\.?|#|id|sample(?:\s*(?:id|no\.?|#|name))?)$/i.test(name)
}

function isAllTextColumn(cells: string[]): boolean {
  let hasText = false
  for (const cell of cells) {
    const parsed = parseNumber(cell)
    if (parsed.kind === 'empty') continue
    if (parsed.kind === 'number') return false
    if (parsed.reason === 'decimal-comma' || parsed.reason === 'with-unit') return false
    if (parsed.reason === 'text') hasText = true
  }
  return hasText
}

function isSequentialIds(cells: string[]): boolean {
  const nonEmpty = cells.filter(cell => cell !== '')
  if (nonEmpty.length < 3) return false
  // 只匹配不带小数的整数 1, 2, 3...，避免把 1.00, 2.00, 3.00 的浓度误判为序号。
  for (let i = 0; i < nonEmpty.length; i++) {
    if (!/^\d+$/.test(nonEmpty[i]) || Number(nonEmpty[i]) !== i + 1) return false
  }
  return true
}

/** hasHeader 不传时自动判断，用户在预览里改了就传进来重算。 */
export function planPaste(grid: string[][], hasHeader?: boolean): PastePlan {
  const colCount = grid[0]?.length ?? 0
  if (grid.length === 0 || colCount === 0) {
    return { grid, hasHeader: false, columns: [], questions: ['unclear'], decimalComma: false }
  }

  const useHeader = hasHeader ?? detectHeader(grid)
  const dataRows = useHeader ? grid.slice(1) : grid
  const questions: PasteQuestion[] = []
  const ask = (q: PasteQuestion): void => {
    if (!questions.includes(q)) questions.push(q)
  }

  const headers: string[] = []
  const names: string[] = []
  const units: string[] = []
  const examples: string[][] = []
  const ignored = new Set<number>()
  let decimalComma = false
  let hasCellUnit = false

  for (let col = 0; col < colCount; col++) {
    const rawHeader = useHeader ? (grid[0][col] ?? '') : ''
    const parts = splitHeader(rawHeader)
    headers.push(rawHeader)
    names.push(parts.name)
    units.push(parts.unit)

    const colCells = dataRows.map(row => row[col] ?? '')
    const sample: string[] = []
    for (const cell of colCells) {
      if (cell !== '' && sample.length < 3) sample.push(cell)
      const parsed = parseNumber(cell)
      if (parsed.kind === 'bad') {
        if (parsed.reason === 'decimal-comma') decimalComma = true
        else if (parsed.reason === 'with-unit') hasCellUnit = true
      }
    }
    examples.push(sample)

    if (useHeader && (isSdHeader(parts.name) || isMeanHeader(parts.name))) {
      ask('mean-sd')
      if (isSdHeader(parts.name)) ignored.add(col)
    }

    const isSampleId = isAllTextColumn(colCells)
      || (useHeader && isSampleIdHeader(parts.name))
      || (!useHeader && colCount >= 3 && col === 0 && isSequentialIds(colCells))
    if (isSampleId) {
      ask('sample-ids')
      ignored.add(col)
    }
  }

  const roles: ColumnRole[] = Array.from({ length: colCount }, () => 'y')
  for (const col of ignored) roles[col] = 'ignore'

  const active: number[] = []
  for (let col = 0; col < colCount; col++) {
    if (!ignored.has(col)) active.push(col)
  }

  const xByHeader = useHeader ? active.filter(col => isXHeader(names[col])) : []
  const yByHeader = useHeader ? active.filter(col => !isXHeader(names[col]) && isYHeader(names[col])) : []

  if (colCount === 1) {
    ask('unclear')
    if (active.length === 1) roles[active[0]] = 'x'
  } else if (active.length === 0) {
    ask('unclear')
  } else if (xByHeader.length >= 2) {
    ask('unclear')
    roles[xByHeader[0]] = 'x'
  } else if (xByHeader.length === 1) {
    roles[xByHeader[0]] = 'x'
  } else {
    const nonY = active.filter(col => !yByHeader.includes(col))
    if (nonY.length > 0) {
      // 两列表头顺序相反（如「吸光度 / 列名」）或首列已忽略时，选第一个非 Y 有效列作 X。
      roles[nonY[0]] = 'x'
    } else {
      // 剩余有效列的表头全都像 Y，没有能当 X 的列，仍按默认第一有效列为 X 并提问。
      ask('unclear')
      roles[active[0]] = 'x'
    }
  }

  const xCol = roles.indexOf('x')
  if (xCol === -1 || (dataRows.length > 0 && !dataRows.some(row => isNumericCell(row[xCol] ?? '')))) {
    ask('unclear')
  }

  const yUnits = new Set<string>()
  for (let col = 0; col < colCount; col++) {
    if (roles[col] === 'y' && units[col]) yUnits.add(units[col])
  }
  if (yUnits.size > 1 || hasCellUnit) ask('mixed-units')

  if (decimalComma) ask('decimal-comma')

  const columns: PasteColumn[] = headers.map((header, i) => ({
    header,
    role: roles[i],
    unit: units[i],
    examples: examples[i],
  }))

  return { grid, hasHeader: useHeader, columns, questions, decimalComma }
}
