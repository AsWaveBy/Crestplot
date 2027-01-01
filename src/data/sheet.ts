// 工作表操作，全部是纯函数：不改传入的对象，没有变化时返回原对象。
import type {
  ChartOptions, ColumnRole, FitOptions, Labels, PasteChoice, PastePlan, Sheet,
  StandardColumn, StandardRow, UnknownField, UnknownRow,
} from '../contracts.ts'
import { parseNumber } from '../number.ts'
import { splitHeader } from './columns.ts'

export function newId(): string {
  return crypto.randomUUID()
}

export function defaultFit(): FitOptions {
  return { subtractBlank: false, throughOrigin: false }
}

export function defaultChart(): ChartOptions {
  return {
    style: 'report', width: 140, height: 105, fontSize: 10,
    xTitle: '', yTitle: '', xMin: '', xMax: '', yMin: '', yMax: '',
    errorBars: true, showEquation: true, showUnknowns: false, equation: null,
  }
}

export function emptyUnknown(): UnknownRow {
  return {
    id: newId(), name: '', readings: [''],
    dilution: { mode: 'factor', factor: '', final: '', aliquot: '' },
    answer: '', dilutedAnswer: '',
  }
}

const GENERIC_Y_NAME = /^(?:y|读数|平行(?:样|读数)?|重复|测定|reading|readings|rep|reps|replicate|replicates|trial|trials|run|runs)$/i
const CELL_WITH_UNIT = /^([+\-\u2212]?(?:\d+\.?\d*|\.\d+)(?:(?:e[+\-\u2212]?\d+)|(?:\s*[×x*·]\s*10\^?[+\-\u2212]?\d+))?)\s*([a-zµμ%°‰℃/].*)$/i
const DECIMAL_COMMA_CELL = /^([+\-\u2212]?\d+),(\d+(?:e[+\-\u2212]?\d+)?)(\s*[a-zµμ%°‰℃/].*)?$/i
const UNKNOWN_PASTE_FIELDS = ['name', 'reading', 'factor', 'answer'] as const

function convertDecimalComma(raw: string): string {
  const trimmed = raw.trim()
  const match = DECIMAL_COMMA_CELL.exec(trimmed)
  if (!match) return raw
  return `${match[1]}.${match[2]}${match[3] ?? ''}`
}

function stripTrailingIndex(name: string): string {
  const trimmed = name.trim()
  if (!trimmed) return ''
  // 先去掉分隔符或括号包住的序号，再去掉紧贴词尾的 1–2 位序号，避免误删 A510 这类波长数字。
  const sepStripped = trimmed.replace(/(?:\s*[(（]\d{1,2}[)）]|\s*[-_#]\s*\d{1,2}|\s+\d{1,2})$/, '').trim()
  if (sepStripped !== trimmed) return sepStripped
  const tailStripped = trimmed.replace(/\d{1,2}$/, '').trim()
  if (tailStripped && !/\d$/.test(tailStripped) && trimmed.length - tailStripped.length <= 2) {
    return tailStripped
  }
  return trimmed
}

/** 若整列带单位的单元格单位完全一致（允许 0 不带单位），去掉单位并返回该单位。 */
function stripUniformColumnUnit(rows: string[][], col: number, headerUnit: string): string {
  let unit = ''
  let unitCount = 0
  for (const row of rows) {
    const raw = row[col]
    const parsed = parseNumber(raw)
    if (parsed.kind === 'empty') continue
    if (parsed.kind === 'number') {
      // 非 0 纯数字缺少单位时不能断定单位一致，保留原样让校验提示。
      if (parsed.value !== 0) return ''
      continue
    }
    if (parsed.reason !== 'with-unit') continue
    const match = CELL_WITH_UNIT.exec(raw.trim())
    if (!match) return ''
    const found = match[2].trim()
    if (!unit) unit = found
    else if (unit !== found) return ''
    unitCount++
  }

  if (unitCount === 0) return ''
  if (headerUnit && headerUnit !== unit) return ''

  for (const row of rows) {
    const parsed = parseNumber(row[col])
    if (parsed.kind === 'bad' && parsed.reason === 'with-unit') {
      const match = CELL_WITH_UNIT.exec(row[col].trim())
      if (match) row[col] = match[1].trim()
    }
  }
  return unit
}

function isUnknownBlank(row: UnknownRow): boolean {
  return row.name === ''
    && row.readings.length === 1
    && row.readings[0] === ''
    && row.dilution.mode === 'factor'
    && row.dilution.factor === ''
    && row.dilution.final === ''
    && row.dilution.aliquot === ''
    && row.answer === ''
    && row.dilutedAnswer === ''
}

/** 整张表都还没填过数字。 */
export function isBlank(sheet: Sheet): boolean {
  return sheet.standards.rows.every(row => row.cells.every(cell => !cell.trim()))
    && sheet.unknowns.every(row => !row.answer.trim() && row.readings.every(reading => !reading.trim()))
}

export function emptySheet(): Sheet {
  return {
    kind: 'personal',
    standards: {
      columns: [
        { id: newId(), header: '', role: 'x' },
        { id: newId(), header: '', role: 'y' },
      ],
      rows: Array.from({ length: 6 }, () => ({
        id: newId(),
        cells: ['', ''],
        excluded: false,
      })),
    },
    labels: { xName: '', xUnit: '', yName: '', yUnit: '' },
    mergedX: [],
    unknowns: [emptyUnknown()],
    student: { slope: '', intercept: '' },
    fit: defaultFit(),
    chart: defaultChart(),
  }
}

/** 整表替换。 */
export function sheetFromPaste(plan: PastePlan, choice: PasteChoice, previous: Sheet): Sheet {
  const colCount = plan.grid[0]?.length ?? 0
  if (colCount === 0) return emptySheet()

  const headers = Array.from({ length: colCount }, (_, i) => (
    choice.hasHeader ? (plan.grid[0][i] ?? '') : ''
  ))
  const roles: ColumnRole[] = Array.from({ length: colCount }, (_, i) => (
    choice.roles[i] ?? plan.columns[i]?.role ?? 'y'
  ))
  const parsedHeaders = headers.map(header => splitHeader(header))

  const sourceRows = choice.hasHeader ? plan.grid.slice(1) : plan.grid
  const dataCells: string[][] = sourceRows.length > 0
    ? sourceRows.map(row => Array.from({ length: colCount }, (_, col) => {
      const raw = row[col] ?? ''
      return choice.decimalComma ? convertDecimalComma(raw) : raw
    }))
    : [Array.from({ length: colCount }, () => '')]

  const cellUnits = Array.from({ length: colCount }, (_, col) => (
    roles[col] === 'ignore' ? '' : stripUniformColumnUnit(dataCells, col, parsedHeaders[col].unit)
  ))

  const xCol = roles.indexOf('x')
  const xName = xCol >= 0 ? parsedHeaders[xCol].name : ''
  const xUnit = xCol >= 0 ? (parsedHeaders[xCol].unit || cellUnits[xCol]) : ''

  const yCols: number[] = []
  for (let col = 0; col < colCount; col++) {
    if (roles[col] === 'y') yCols.push(col)
  }

  const yUnitSet = new Set<string>()
  for (const col of yCols) {
    const unit = parsedHeaders[col].unit || cellUnits[col]
    if (unit) yUnitSet.add(unit)
  }
  const yUnit = yUnitSet.size === 1 ? [...yUnitSet][0] : ''

  let yName = ''
  if (yCols.length > 0) {
    const stripped = yCols.map(col => stripTrailingIndex(parsedHeaders[col].name))
    const first = stripped[0]
    if (
      first
      && stripped.every(name => name.toLowerCase() === first.toLowerCase())
      && !GENERIC_Y_NAME.test(first)
    ) {
      yName = first
    }
  }

  const columns: StandardColumn[] = headers.map((header, i) => ({
    id: newId(),
    header,
    role: roles[i],
  }))
  const rows: StandardRow[] = dataCells.map(cells => ({
    id: newId(),
    cells,
    excluded: false,
  }))

  const chart: ChartOptions = {
    ...defaultChart(),
    width: previous.chart.width,
    height: previous.chart.height,
    fontSize: previous.chart.fontSize,
    errorBars: previous.chart.errorBars,
  }

  return {
    kind: 'personal',
    standards: { columns, rows },
    labels: { xName, xUnit, yName, yUnit },
    mergedX: [],
    unknowns: [emptyUnknown()],
    student: { slope: '', intercept: '' },
    fit: defaultFit(),
    chart,
  }
}

/** row、col 是从 0 开始的位置。 */
export function pasteStandardCells(sheet: Sheet, row: number, col: number, grid: string[][]): Sheet {
  if (row < 0 || col < 0 || grid.length === 0) return sheet
  const pasteCols = Math.max(0, ...grid.map(r => r.length))
  if (pasteCols === 0) return sheet

  const oldCols = sheet.standards.columns.length
  const oldRows = sheet.standards.rows.length
  const totalCols = Math.max(oldCols, col + pasteCols)
  const totalRows = Math.max(oldRows, row + grid.length)

  let changed = totalCols > oldCols || totalRows > oldRows
  if (!changed) {
    for (let r = 0; r < grid.length && !changed; r++) {
      const targetRow = sheet.standards.rows[row + r]
      for (let c = 0; c < grid[r].length; c++) {
        if (targetRow.cells[col + c] !== grid[r][c]) {
          changed = true
          break
        }
      }
    }
  }
  if (!changed) return sheet

  const columns = totalCols > oldCols
    ? [
      ...sheet.standards.columns,
      ...Array.from({ length: totalCols - oldCols }, (): StandardColumn => ({
        id: newId(), header: '', role: 'y',
      })),
    ]
    : sheet.standards.columns

  const rows: StandardRow[] = sheet.standards.rows.map((existing, idx) => {
    const touched = idx >= row && idx < row + grid.length
    if (!touched && totalCols === oldCols) return existing
    const cells = totalCols > oldCols
      ? [...existing.cells, ...Array.from({ length: totalCols - oldCols }, () => '')]
      : [...existing.cells]
    if (touched) {
      const src = grid[idx - row]
      for (let c = 0; c < src.length; c++) cells[col + c] = src[c]
    }
    return { ...existing, cells }
  })

  for (let idx = oldRows; idx < totalRows; idx++) {
    const cells = Array.from({ length: totalCols }, () => '')
    if (idx >= row && idx < row + grid.length) {
      const src = grid[idx - row]
      for (let c = 0; c < src.length; c++) cells[col + c] = src[c]
    }
    rows.push({ id: newId(), cells, excluded: false })
  }

  return { ...sheet, standards: { columns, rows } }
}

export function pasteUnknownCells(
  sheet: Sheet, row: number, field: Extract<UnknownField, 'name' | 'reading' | 'factor' | 'answer'>, grid: string[][],
): Sheet {
  const startCol = UNKNOWN_PASTE_FIELDS.indexOf(field)
  if (row < 0 || startCol < 0 || grid.length === 0) return sheet
  const pasteCols = Math.max(0, ...grid.map(r => r.length))
  if (pasteCols === 0) return sheet

  const totalRows = Math.max(sheet.unknowns.length, row + grid.length)
  let changed = totalRows > sheet.unknowns.length

  const unknowns: UnknownRow[] = []
  for (let idx = 0; idx < totalRows; idx++) {
    const base = idx < sheet.unknowns.length ? sheet.unknowns[idx] : emptyUnknown()
    if (idx < row || idx >= row + grid.length) {
      unknowns.push(base)
      continue
    }
    const src = grid[idx - row]
    const span = Math.min(src.length, UNKNOWN_PASTE_FIELDS.length - startCol)
    let next = base
    let rowChanged = false

    for (let c = 0; c < span; c++) {
      const targetField = UNKNOWN_PASTE_FIELDS[startCol + c]
      const val = src[c]
      if (targetField === 'name') {
        if (next.name !== val) {
          next = { ...next, name: val }
          rowChanged = true
        }
      } else if (targetField === 'reading') {
        if (next.readings[0] !== val) {
          next = { ...next, readings: [val, ...next.readings.slice(1)] }
          rowChanged = true
        }
      } else if (targetField === 'factor') {
        if (next.dilution.mode !== 'factor' || next.dilution.factor !== val) {
          next = { ...next, dilution: { ...next.dilution, mode: 'factor', factor: val } }
          rowChanged = true
        }
      } else if (targetField === 'answer') {
        if (next.answer !== val) {
          next = { ...next, answer: val }
          rowChanged = true
        }
      }
    }

    if (rowChanged) changed = true
    unknowns.push(next)
  }

  if (!changed) return sheet
  return { ...sheet, unknowns }
}

export function setStandardCell(sheet: Sheet, rowId: string, columnId: string, value: string): Sheet {
  const colIndex = sheet.standards.columns.findIndex(col => col.id === columnId)
  if (colIndex === -1) return sheet
  const rowIndex = sheet.standards.rows.findIndex(row => row.id === rowId)
  if (rowIndex === -1) return sheet
  if (sheet.standards.rows[rowIndex].cells[colIndex] === value) return sheet

  const rows = sheet.standards.rows.map((row, idx) => {
    if (idx !== rowIndex) return row
    const cells = [...row.cells]
    cells[colIndex] = value
    return { ...row, cells }
  })
  return { ...sheet, standards: { ...sheet.standards, rows } }
}

export function setHeader(sheet: Sheet, columnId: string, header: string): Sheet {
  const colIndex = sheet.standards.columns.findIndex(col => col.id === columnId)
  if (colIndex === -1 || sheet.standards.columns[colIndex].header === header) return sheet

  const columns = sheet.standards.columns.map((col, idx) => (
    idx === colIndex ? { ...col, header } : col
  ))
  return { ...sheet, standards: { ...sheet.standards, columns } }
}

export function setColumnRole(sheet: Sheet, columnId: string, role: ColumnRole): Sheet {
  const colIndex = sheet.standards.columns.findIndex(col => col.id === columnId)
  if (colIndex === -1 || sheet.standards.columns[colIndex].role === role) return sheet

  const columns = sheet.standards.columns.map((col, idx) => {
    if (idx === colIndex) return { ...col, role }
    if (role === 'x' && col.role === 'x') return { ...col, role: 'y' as const }
    return col
  })
  return { ...sheet, standards: { ...sheet.standards, columns } }
}

export function setLabels(sheet: Sheet, patch: Partial<Labels>): Sheet {
  const next: Labels = {
    xName: patch.xName !== undefined ? patch.xName : sheet.labels.xName,
    xUnit: patch.xUnit !== undefined ? patch.xUnit : sheet.labels.xUnit,
    yName: patch.yName !== undefined ? patch.yName : sheet.labels.yName,
    yUnit: patch.yUnit !== undefined ? patch.yUnit : sheet.labels.yUnit,
  }
  if (
    next.xName === sheet.labels.xName
    && next.xUnit === sheet.labels.xUnit
    && next.yName === sheet.labels.yName
    && next.yUnit === sheet.labels.yUnit
  ) {
    return sheet
  }
  return { ...sheet, labels: next }
}

export function addStandardRow(sheet: Sheet): Sheet {
  const row: StandardRow = {
    id: newId(),
    cells: Array.from({ length: sheet.standards.columns.length }, () => ''),
    excluded: false,
  }
  return {
    ...sheet,
    standards: { ...sheet.standards, rows: [...sheet.standards.rows, row] },
  }
}

export function removeStandardRow(sheet: Sheet, rowId: string): Sheet {
  const rowIndex = sheet.standards.rows.findIndex(row => row.id === rowId)
  if (rowIndex === -1) return sheet

  if (sheet.standards.rows.length <= 1) {
    const only = sheet.standards.rows[0]
    if (!only.excluded && only.cells.every(cell => cell === '')) return sheet
    const cleared: StandardRow = {
      id: only.id,
      cells: Array.from({ length: sheet.standards.columns.length }, () => ''),
      excluded: false,
    }
    return { ...sheet, standards: { ...sheet.standards, rows: [cleared] } }
  }

  const rows = sheet.standards.rows.filter(row => row.id !== rowId)
  return { ...sheet, standards: { ...sheet.standards, rows } }
}

/** 加一列平行读数。 */
export function addReadingColumn(sheet: Sheet): Sheet {
  const columns: StandardColumn[] = [
    ...sheet.standards.columns,
    { id: newId(), header: '', role: 'y' },
  ]
  const rows: StandardRow[] = sheet.standards.rows.map(row => ({
    ...row,
    cells: [...row.cells, ''],
  }))
  return { ...sheet, standards: { columns, rows } }
}

export function removeColumn(sheet: Sheet, columnId: string): Sheet {
  const colIndex = sheet.standards.columns.findIndex(col => col.id === columnId)
  if (colIndex === -1 || sheet.standards.columns.length <= 1) return sheet

  const target = sheet.standards.columns[colIndex]
  if (target.role === 'y') {
    const yCount = sheet.standards.columns.filter(col => col.role === 'y').length
    if (yCount <= 1) return sheet
  }

  const columns = sheet.standards.columns.filter((_, idx) => idx !== colIndex)
  const rows = sheet.standards.rows.map(row => ({
    ...row,
    cells: row.cells.filter((_, idx) => idx !== colIndex),
  }))
  return { ...sheet, standards: { columns, rows } }
}

export function setExcluded(sheet: Sheet, rowId: string, excluded: boolean): Sheet {
  const rowIndex = sheet.standards.rows.findIndex(row => row.id === rowId)
  if (rowIndex === -1 || sheet.standards.rows[rowIndex].excluded === excluded) return sheet

  const rows = sheet.standards.rows.map((row, idx) => (
    idx === rowIndex ? { ...row, excluded } : row
  ))
  return { ...sheet, standards: { ...sheet.standards, rows } }
}

export function confirmDuplicate(sheet: Sheet, x: number): Sheet {
  const value = x === 0 ? 0 : x
  if (sheet.mergedX.includes(value)) return sheet
  return { ...sheet, mergedX: [...sheet.mergedX, value] }
}

export function addUnknown(sheet: Sheet): Sheet {
  return { ...sheet, unknowns: [...sheet.unknowns, emptyUnknown()] }
}

export function removeUnknown(sheet: Sheet, id: string): Sheet {
  const index = sheet.unknowns.findIndex(row => row.id === id)
  if (index === -1) return sheet

  if (sheet.unknowns.length <= 1) {
    const only = sheet.unknowns[0]
    if (isUnknownBlank(only)) return sheet
    return { ...sheet, unknowns: [{ ...emptyUnknown(), id: only.id }] }
  }

  return { ...sheet, unknowns: sheet.unknowns.filter(row => row.id !== id) }
}

export function updateUnknown(sheet: Sheet, id: string, patch: Partial<Omit<UnknownRow, 'id'>>): Sheet {
  const index = sheet.unknowns.findIndex(row => row.id === id)
  if (index === -1) return sheet

  const prev = sheet.unknowns[index]
  const readings = patch.readings !== undefined
    ? (patch.readings.length > 0 ? [...patch.readings] : [''])
    : prev.readings
  const dilution = patch.dilution !== undefined ? { ...patch.dilution } : prev.dilution
  const next: UnknownRow = {
    id: prev.id,
    name: patch.name !== undefined ? patch.name : prev.name,
    readings,
    dilution,
    answer: patch.answer !== undefined ? patch.answer : prev.answer,
    dilutedAnswer: patch.dilutedAnswer !== undefined ? patch.dilutedAnswer : prev.dilutedAnswer,
  }

  const sameReadings = next.readings.length === prev.readings.length
    && next.readings.every((val, i) => val === prev.readings[i])
  const sameDilution = next.dilution.mode === prev.dilution.mode
    && next.dilution.factor === prev.dilution.factor
    && next.dilution.final === prev.dilution.final
    && next.dilution.aliquot === prev.dilution.aliquot

  if (
    next.name === prev.name
    && sameReadings
    && sameDilution
    && next.answer === prev.answer
    && next.dilutedAnswer === prev.dilutedAnswer
  ) {
    return sheet
  }

  const unknowns = sheet.unknowns.map((row, idx) => (idx === index ? next : row))
  return { ...sheet, unknowns }
}
