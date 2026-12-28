// 草稿和备份的内容校验。不引用 DOM，验收在 Node 里运行。
import type {
  ChartOptions, ColumnRole, Dilution, FitOptions, Labels, Sheet, StandardColumn, StandardRow, StandardTable, UnknownRow,
} from '../contracts.ts'
import { defaultChart, defaultFit } from '../data/sheet.ts'

const MAX_ROWS = 2000
const MAX_COLUMNS = 50
const MAX_UNKNOWNS = 500
const MAX_READINGS = 50
const MAX_TEXT = 2000

function fail(path: string): never {
  throw new Error(`Invalid sheet field: ${path}`)
}

function asRecord(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) fail(path)
  return value as Record<string, unknown>
}

function asArray(value: unknown, max: number, path: string): unknown[] {
  if (!Array.isArray(value) || value.length > max) fail(path)
  return value
}

function asString(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.length > MAX_TEXT) fail(path)
  return value
}

function asId(value: unknown, seen: Set<string>, path: string): string {
  const id = asString(value, path)
  if (id.trim().length === 0 || seen.has(id)) fail(path)
  seen.add(id)
  return id
}

function asBoolean(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') fail(path)
  return value
}

function asFinite(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(path)
  return value
}

function asPositive(value: unknown, path: string): number {
  const num = asFinite(value, path)
  if (num <= 0) fail(path)
  return num
}

function asRole(value: unknown, path: string): ColumnRole {
  if (value === 'x' || value === 'y' || value === 'ignore') return value
  fail(path)
}

function readStandards(value: unknown): StandardTable {
  const obj = asRecord(value, 'standards')
  const rawColumns = asArray(obj.columns, MAX_COLUMNS, 'standards.columns')
  const colIds = new Set<string>()
  const columns: StandardColumn[] = rawColumns.map((item, i) => {
    const col = asRecord(item, `standards.columns[${i}]`)
    return {
      id: asId(col.id, colIds, `standards.columns[${i}].id`),
      header: asString(col.header, `standards.columns[${i}].header`),
      role: asRole(col.role, `standards.columns[${i}].role`),
    }
  })

  const rawRows = asArray(obj.rows, MAX_ROWS, 'standards.rows')
  const rowIds = new Set<string>()
  const rows: StandardRow[] = rawRows.map((item, i) => {
    const row = asRecord(item, `standards.rows[${i}]`)
    const rawCells = asArray(row.cells, MAX_COLUMNS, `standards.rows[${i}].cells`)
    if (rawCells.length !== columns.length) fail(`standards.rows[${i}].cells`)
    return {
      id: asId(row.id, rowIds, `standards.rows[${i}].id`),
      cells: rawCells.map((cell, j) => asString(cell, `standards.rows[${i}].cells[${j}]`)),
      excluded: asBoolean(row.excluded, `standards.rows[${i}].excluded`),
    }
  })

  return { columns, rows }
}

function readLabels(value: unknown): Labels {
  const obj = asRecord(value, 'labels')
  return {
    xName: asString(obj.xName, 'labels.xName'),
    xUnit: asString(obj.xUnit, 'labels.xUnit'),
    yName: asString(obj.yName, 'labels.yName'),
    yUnit: asString(obj.yUnit, 'labels.yUnit'),
  }
}

function readDilution(value: unknown, path: string): Dilution {
  const obj = asRecord(value, path)
  const mode = obj.mode
  if (mode !== 'factor' && mode !== 'volumes') fail(`${path}.mode`)
  return {
    mode,
    factor: asString(obj.factor, `${path}.factor`),
    final: asString(obj.final, `${path}.final`),
    aliquot: asString(obj.aliquot, `${path}.aliquot`),
  }
}

function readUnknowns(value: unknown): UnknownRow[] {
  const list = asArray(value, MAX_UNKNOWNS, 'unknowns')
  const ids = new Set<string>()
  return list.map((item, i) => {
    const row = asRecord(item, `unknowns[${i}]`)
    const rawReadings = asArray(row.readings, MAX_READINGS, `unknowns[${i}].readings`)
    if (rawReadings.length === 0) fail(`unknowns[${i}].readings`)
    return {
      id: asId(row.id, ids, `unknowns[${i}].id`),
      name: asString(row.name, `unknowns[${i}].name`),
      readings: rawReadings.map((reading, j) => asString(reading, `unknowns[${i}].readings[${j}]`)),
      dilution: readDilution(row.dilution, `unknowns[${i}].dilution`),
      answer: asString(row.answer, `unknowns[${i}].answer`),
      dilutedAnswer: asString(row.dilutedAnswer, `unknowns[${i}].dilutedAnswer`),
    }
  })
}

function readStudent(value: unknown): { slope: string; intercept: string } {
  const obj = asRecord(value, 'student')
  return {
    slope: asString(obj.slope, 'student.slope'),
    intercept: asString(obj.intercept, 'student.intercept'),
  }
}

function readFit(value: unknown): FitOptions {
  const base = defaultFit()
  if (value === undefined) return base
  const obj = asRecord(value, 'fit')
  return {
    subtractBlank: obj.subtractBlank === undefined ? base.subtractBlank : asBoolean(obj.subtractBlank, 'fit.subtractBlank'),
    throughOrigin: obj.throughOrigin === undefined ? base.throughOrigin : asBoolean(obj.throughOrigin, 'fit.throughOrigin'),
  }
}

function readEquation(value: unknown): { x: number; y: number } | null {
  if (value === null) return null
  const obj = asRecord(value, 'chart.equation')
  return {
    x: asFinite(obj.x, 'chart.equation.x'),
    y: asFinite(obj.y, 'chart.equation.y'),
  }
}

function readChart(value: unknown): ChartOptions {
  const base = defaultChart()
  if (value === undefined) return base
  const obj = asRecord(value, 'chart')
  const style = obj.style === undefined ? base.style : obj.style
  if (style !== 'report') fail('chart.style')
  return {
    style,
    width: obj.width === undefined ? base.width : asPositive(obj.width, 'chart.width'),
    height: obj.height === undefined ? base.height : asPositive(obj.height, 'chart.height'),
    fontSize: obj.fontSize === undefined ? base.fontSize : asPositive(obj.fontSize, 'chart.fontSize'),
    xTitle: obj.xTitle === undefined ? base.xTitle : asString(obj.xTitle, 'chart.xTitle'),
    yTitle: obj.yTitle === undefined ? base.yTitle : asString(obj.yTitle, 'chart.yTitle'),
    xMin: obj.xMin === undefined ? base.xMin : asString(obj.xMin, 'chart.xMin'),
    xMax: obj.xMax === undefined ? base.xMax : asString(obj.xMax, 'chart.xMax'),
    yMin: obj.yMin === undefined ? base.yMin : asString(obj.yMin, 'chart.yMin'),
    yMax: obj.yMax === undefined ? base.yMax : asString(obj.yMax, 'chart.yMax'),
    errorBars: obj.errorBars === undefined ? base.errorBars : asBoolean(obj.errorBars, 'chart.errorBars'),
    showEquation: obj.showEquation === undefined ? base.showEquation : asBoolean(obj.showEquation, 'chart.showEquation'),
    showUnknowns: obj.showUnknowns === undefined ? base.showUnknowns : asBoolean(obj.showUnknowns, 'chart.showUnknowns'),
    equation: obj.equation === undefined ? base.equation : readEquation(obj.equation),
  }
}

/** 不符合时抛错。返回重新构造的对象，不含多余字段。 */
export function validateSheet(value: unknown): Sheet {
  const obj = asRecord(value, 'sheet')
  const kind = obj.kind
  if (kind !== 'sample' && kind !== 'personal') fail('kind')
  const mergedX = asArray(obj.mergedX, MAX_ROWS, 'mergedX').map((item, i) => asFinite(item, `mergedX[${i}]`))
  return {
    kind,
    standards: readStandards(obj.standards),
    labels: readLabels(obj.labels),
    mergedX,
    unknowns: readUnknowns(obj.unknowns),
    student: readStudent(obj.student),
    fit: readFit(obj.fit),
    chart: readChart(obj.chart),
  }
}
