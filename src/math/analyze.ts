// 从工作表原文算出拟合、未知样反算、合理性检查和算错排查。
import { reviewAnswer } from '../check/mistakes.ts'
import { sanityChecks } from '../check/sanity.ts'
import type { Analysis, CellRef, Curve, Group, Issue, Sheet, UnknownResult, UnknownRow } from '../contracts.ts'
import { sampleName } from '../labels.ts'
import { parseNumber } from '../number.ts'
import { fitLine, pooledSd } from './fit.ts'
import { invert, resolveDilution, resultFlags } from './unknown.ts'

interface GroupBucket {
  x: number
  rows: string[]
  readings: number[]
  refs: CellRef[]
}

function blocked(sheet: Sheet, issues: Issue[]): Analysis {
  return {
    issues,
    curve: null,
    blankMissing: false,
    unknowns: sheet.unknowns.map(row => ({ status: 'blocked', id: row.id })),
    checks: [],
    answers: sheet.unknowns.map(() => ({ state: 'none' })),
  }
}

function groupStats(bucket: GroupBucket): Group {
  const count = bucket.readings.length
  let sum = 0
  for (const reading of bucket.readings) sum += reading
  const mean = sum / count
  let sd: number | null = null
  if (count > 1) {
    let sumSq = 0
    for (const reading of bucket.readings) {
      const diff = reading - mean
      sumSq += diff * diff
    }
    sd = Math.sqrt(sumSq / (count - 1))
  }
  return {
    x: bucket.x,
    rows: bucket.rows,
    readings: bucket.readings,
    refs: bucket.refs,
    mean,
    sd,
  }
}

function solveUnknown(row: UnknownRow, index: number, curve: Curve): UnknownResult {
  const readings: number[] = []
  let badReading: Issue | null = null

  for (let j = 0; j < row.readings.length; j++) {
    const parsed = parseNumber(row.readings[j])
    if (parsed.kind === 'number') {
      readings.push(parsed.value)
    } else if (parsed.kind === 'bad' && !badReading) {
      badReading = {
        code: 'bad-number',
        reason: parsed.reason,
        raw: row.readings[j].trim(),
        ref: { table: 'unknown', row: row.id, field: 'reading', index: j },
        rowNumber: index + 1,
        colNumber: j + 1,
      }
    }
  }

  const name = sampleName(row.name, index)

  if (readings.length === 0 && !badReading) {
    if (parseNumber(row.answer).kind === 'empty') {
      return { status: 'empty', id: row.id }
    }
    return {
      status: 'error',
      id: row.id,
      name,
      issue: { code: 'missing-reading', ref: { table: 'unknown', row: row.id, field: 'reading', index: 0 } },
    }
  }

  if (badReading) {
    return { status: 'error', id: row.id, name, issue: badReading }
  }

  if (curve.fit.flat) {
    return { status: 'error', id: row.id, name, issue: { code: 'flat' } }
  }

  const dilution = resolveDilution(row)
  if (!dilution.ok) {
    const issue: Issue = dilution.issue.code === 'bad-number'
      ? { ...dilution.issue, rowNumber: index + 1 }
      : dilution.issue
    return { status: 'error', id: row.id, name, issue }
  }

  let sum = 0
  for (const reading of readings) sum += reading
  const mean = sum / readings.length
  const inv = invert(curve, mean, readings.length)
  const stock = inv.conc * dilution.factor
  const stockError = inv.error !== null ? inv.error * dilution.factor : null
  const flags = resultFlags(curve, inv.conc, inv.error)

  return {
    status: 'ok',
    id: row.id,
    name,
    readings,
    mean,
    conc: inv.conc,
    error: inv.error,
    noError: inv.noError,
    factor: dilution.factor,
    volumes: dilution.volumes,
    stock,
    stockError,
    flags,
  }
}

export function analyze(sheet: Sheet): Analysis {
  const xCols: { id: string; index: number }[] = []
  const yCols: { id: string; index: number }[] = []

  for (let c = 0; c < sheet.standards.columns.length; c++) {
    const col = sheet.standards.columns[c]
    if (col.role === 'x') xCols.push({ id: col.id, index: c })
    else if (col.role === 'y') yCols.push({ id: col.id, index: c })
  }

  const issues: Issue[] = []
  if (xCols.length !== 1) issues.push({ code: 'no-x-column' })
  if (yCols.length === 0) issues.push({ code: 'no-y-column' })
  if (issues.length > 0) return blocked(sheet, issues)

  const xCol = xCols[0]
  const buckets = new Map<number, GroupBucket>()
  let hasAnyContent = false
  let hasRowError = false

  for (let r = 0; r < sheet.standards.rows.length; r++) {
    const row = sheet.standards.rows[r]
    if (row.excluded) continue

    const rowNumber = r + 1
    const xRaw = row.cells[xCol.index] ?? ''
    const xParsed = parseNumber(xRaw)

    const yValues: number[] = []
    const yRefs: CellRef[] = []
    const yIssues: Issue[] = []
    let yHasNonEmpty = false

    for (const yCol of yCols) {
      const yRaw = row.cells[yCol.index] ?? ''
      const yParsed = parseNumber(yRaw)
      if (yParsed.kind === 'empty') continue
      yHasNonEmpty = true
      if (yParsed.kind === 'bad') {
        yIssues.push({
          code: 'bad-number',
          reason: yParsed.reason,
          raw: yRaw.trim(),
          ref: { table: 'standard', row: row.id, column: yCol.id },
          rowNumber,
          colNumber: yCol.index + 1,
        })
      } else {
        yValues.push(yParsed.value)
        yRefs.push({ table: 'standard', row: row.id, column: yCol.id })
      }
    }

    if (xParsed.kind === 'empty' && !yHasNonEmpty) continue
    hasAnyContent = true

    if (xParsed.kind === 'bad') {
      hasRowError = true
      issues.push({
        code: 'bad-number',
        reason: xParsed.reason,
        raw: xRaw.trim(),
        ref: { table: 'standard', row: row.id, column: xCol.id },
        rowNumber,
        colNumber: xCol.index + 1,
      })
      if (yIssues.length > 0) issues.push(...yIssues)
      continue
    }

    if (xParsed.kind === 'empty') {
      hasRowError = true
      issues.push({
        code: 'missing-x',
        ref: { table: 'standard', row: row.id, column: xCol.id },
        rowNumber,
        colNumber: xCol.index + 1,
      })
      if (yIssues.length > 0) issues.push(...yIssues)
      continue
    }

    if (!yHasNonEmpty) {
      hasRowError = true
      issues.push({
        code: 'missing-y',
        ref: { table: 'standard', row: row.id, column: yCols[0].id },
        rowNumber,
        colNumber: yCols[0].index + 1,
      })
      continue
    }

    if (yIssues.length > 0) {
      hasRowError = true
      issues.push(...yIssues)
      continue
    }

    const x = xParsed.value
    const bucket = buckets.get(x)
    if (bucket) {
      bucket.rows.push(row.id)
      bucket.readings.push(...yValues)
      bucket.refs.push(...yRefs)
    } else {
      buckets.set(x, { x, rows: [row.id], readings: [...yValues], refs: [...yRefs] })
    }
  }

  if (!hasAnyContent) return blocked(sheet, [{ code: 'no-data' }])

  const merged = new Set(sheet.mergedX)
  for (const bucket of buckets.values()) {
    if (bucket.rows.length > 1 && !merged.has(bucket.x)) {
      issues.push({
        code: 'duplicate-x',
        x: bucket.x,
        rows: [...bucket.rows],
        ref: { table: 'standard', row: bucket.rows[0], column: xCol.id },
      })
    }
  }

  if (!hasRowError && buckets.size < 2) {
    issues.push({ code: 'need-two-x' })
  }

  if (issues.length > 0) return blocked(sheet, issues)

  const groups = [...buckets.values()].map(groupStats).sort((a, b) => a.x - b.x)
  const blankGroup = groups.find(group => group.x === 0)
  const blank = blankGroup ? blankGroup.mean : null
  const blankMissing = sheet.fit.subtractBlank && blank === null
  const subtracted = sheet.fit.subtractBlank && blank !== null ? blank : 0

  const fittedPoints = groups.map(group => ({ x: group.x, y: group.mean - subtracted }))
  const rawPoints = groups.map(group => ({ x: group.x, y: group.mean }))
  const swappedPoints = groups.map(group => ({ x: group.mean, y: group.x }))

  const fit = fitLine(fittedPoints, sheet.fit.throughOrigin)
  const rawFit = fitLine(rawPoints, false)
  const rawOriginFit = fitLine(rawPoints, true)
  if (!fit || !rawFit || !rawOriginFit) return blocked(sheet, [{ code: 'need-two-x' }])

  const swappedFit = fitLine(swappedPoints, false)
  let maxReading = -Infinity
  for (const group of groups) {
    for (const reading of group.readings) {
      if (reading > maxReading) maxReading = reading
    }
  }
  const readingSd = pooledSd(groups.map(group => ({ sd: group.sd, count: group.readings.length })))

  const curve: Curve = {
    groups,
    fit,
    rawFit,
    rawOriginFit,
    swappedFit,
    blank,
    subtracted,
    xMin: groups[0].x,
    xMax: groups[groups.length - 1].x,
    maxReading,
    readingSd,
  }

  const unknowns = sheet.unknowns.map((row, i) => solveUnknown(row, i, curve))
  const checks = sanityChecks(sheet, curve, unknowns)
  const answers = sheet.unknowns.map((row, i) => reviewAnswer(sheet, curve, row, unknowns[i]))

  return { issues: [], curve, blankMissing, unknowns, checks, answers }
}
