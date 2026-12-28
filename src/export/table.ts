// 导出结果表：同时生成可粘进 Word 的带内联样式 HTML 表格和可粘回 Excel 的制表符文本。
import type { Analysis, RichCopy, Sheet, UnknownOk } from '../contracts.ts'
import { measureCell, raw, withError } from '../format.ts'
import { exportText } from '../i18n/export.ts'
import { errorScope, flagText } from '../i18n/findings.ts'
import { sampleName } from '../labels.ts'

const controlChars = /[\u0000-\u001F\u007F]/g
const ascii = { ascii: true } as const

function cleanText(text: string): string {
  return text.replace(/[\t\r\n]+/g, ' ').replace(controlChars, '')
}

function escapeHtml(text: string): string {
  return cleanText(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** 防止粘回 Excel 时被当成公式执行。 */
function tsvSample(text: string): string {
  const safe = cleanText(text).trim()
  return /^[=+\-@]/.test(safe) ? `'${safe}` : safe
}

function tsvCell(text: string): string {
  return cleanText(text)
}

/** 没有可复制的样品时返回 null。 */
export function resultTable(sheet: Sheet, analysis: Analysis): RichCopy | null {
  const rows: { sample: UnknownOk; index: number }[] = []
  analysis.unknowns.forEach((item, index) => {
    if (item.status === 'ok') rows.push({ sample: item, index })
  })
  if (!rows.length) return null

  const t = exportText()
  const xUnit = cleanText(sheet.labels.xUnit).trim()
  const yUnit = cleanText(sheet.labels.yUnit).trim()

  const headers = [
    t.colSample,
    t.colReading(yUnit),
    t.colMeasured(xUnit),
    t.colError(xUnit),
    t.colFactor,
    t.colStock(xUnit),
    t.colStockError(xUnit),
    t.colStatus,
  ]

  const numericCol = [false, true, true, true, true, true, true, false]
  const tableStyle = "border-collapse:collapse;font-family:Arial,'Microsoft YaHei',sans-serif;font-size:10pt;color:#000000;"
  const thBase = 'border:1px solid #000000;padding:4px 8px;font-weight:600;background:#F5F5F5;'
  const tdBase = 'border:1px solid #000000;padding:4px 8px;'

  const htmlRows: string[] = []
  const headCells = headers.map((header, i) =>
    `<th style="${thBase}text-align:${numericCol[i] ? 'right' : 'left'};">${escapeHtml(header)}</th>`,
  )
  htmlRows.push(`<thead><tr>${headCells.join('')}</tr></thead>`)

  const plainLines: string[] = [headers.map(tsvCell).join('\t')]
  const bodyRows: string[] = []

  for (const { sample, index } of rows) {
    const name = sampleName(sample.name, index)
    const count = sample.readings.length
    const readingHtml = count > 1 ? t.meanOf(raw(sample.mean), count) : raw(sample.mean)
    const readingPlain = count > 1 ? t.meanOf(raw(sample.mean, ascii), count) : raw(sample.mean, ascii)

    const concM = withError(sample.conc, sample.error)
    const concPlainM = withError(sample.conc, sample.error, ascii)
    const stockM = withError(sample.stock, sample.stockError)
    const stockPlainM = withError(sample.stock, sample.stockError, ascii)

    const status = sample.flags.map(flagText).join(t.flagJoin)

    const htmlCells = [
      // 显式指定纯文本格式，避免 Word / Excel 把样品名当数字或公式解析。
      `<td style="${tdBase}text-align:left;mso-number-format:'\\@';">${escapeHtml(name)}</td>`,
      `<td style="${tdBase}text-align:right;">${escapeHtml(readingHtml)}</td>`,
      `<td style="${tdBase}text-align:right;">${escapeHtml(measureCell(concM, 'value'))}</td>`,
      `<td style="${tdBase}text-align:right;">${escapeHtml(measureCell(concM, 'error'))}</td>`,
      `<td style="${tdBase}text-align:right;">${escapeHtml(raw(sample.factor))}</td>`,
      `<td style="${tdBase}text-align:right;">${escapeHtml(measureCell(stockM, 'value'))}</td>`,
      `<td style="${tdBase}text-align:right;">${escapeHtml(measureCell(stockM, 'error'))}</td>`,
      `<td style="${tdBase}text-align:left;">${escapeHtml(status)}</td>`,
    ]
    bodyRows.push(`<tr>${htmlCells.join('')}</tr>`)

    const plainCells = [
      tsvSample(name),
      tsvCell(readingPlain),
      tsvCell(measureCell(concPlainM, 'value', ascii)),
      tsvCell(measureCell(concPlainM, 'error', ascii)),
      tsvCell(raw(sample.factor, ascii)),
      tsvCell(measureCell(stockPlainM, 'value', ascii)),
      tsvCell(measureCell(stockPlainM, 'error', ascii)),
      tsvCell(status),
    ]
    plainLines.push(plainCells.join('\t'))
  }

  htmlRows.push(`<tbody>${bodyRows.join('')}</tbody>`)
  const note = t.tableNote(errorScope())
  plainLines.push(note)

  const html = `<table style="${tableStyle}">${htmlRows.join('')}</table><p style="margin:6px 0 0;font-family:Arial,'Microsoft YaHei',sans-serif;font-size:9pt;color:#555555;">${escapeHtml(note)}</p>`

  return {
    html,
    plain: plainLines.join('\n'),
  }
}
