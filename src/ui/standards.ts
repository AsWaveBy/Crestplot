// 标准样表。名称和单位直接写在表头里。结构变化才重建 DOM，内容变化逐格更新，不打断输入法和光标。
import type { ColumnRole, Issue, StandardColumn } from '../contracts.ts'
import {
  addReadingColumn, addStandardRow, confirmDuplicate, removeColumn, removeStandardRow,
  setColumnRole, setExcluded, setLabels, setStandardCell,
} from '../data/sheet.ts'
import { fixed, sig } from '../format.ts'
import { issueText } from '../i18n/findings.ts'
import { ui } from '../i18n/ui.ts'
import { xName, yName } from '../labels.ts'
import { numberOrNull } from '../number.ts'
import { button, h, icon, keepFocus, moveInColumn, refKey, setValue, type Actions, type Component, type View } from './dom.ts'

/** 一组平行读数的均值，小数位和读数里最多的一致。有读不懂的格子时不给均值。 */
function meanText(cells: string[]): string {
  const filled = cells.filter(cell => cell.trim())
  const numbers = filled.flatMap(cell => numberOrNull(cell) ?? [])
  if (!numbers.length || numbers.length < filled.length) return '—'
  const mean = numbers.reduce((sum, n) => sum + n, 0) / numbers.length
  const plain = cells.every(cell => !/[e×*·^]/i.test(cell))
  const decimals = Math.max(...cells.map(cell => cell.trim().split('.')[1]?.length ?? 0))
  const ordinary = mean === 0 || (Math.abs(mean) >= 1e-3 && Math.abs(mean) < 1e5)
  return plain && ordinary && decimals <= 5 ? fixed(mean, Math.max(decimals, 2)) : sig(mean, 4)
}

export function createStandards(actions: Actions): Component {
  const t = ui()
  let view: View
  let showRoles = false
  let structure = ''

  const summary = h('p', { class: 'note', 'aria-live': 'polite' })

  function label(key: 'xName' | 'xUnit' | 'yName' | 'yUnit', name: string, hint: string) {
    return h('input', {
      type: 'text', class: `head-input ${key.endsWith('Unit') ? 'is-unit' : ''}`.trim(), size: 1, maxlength: key.endsWith('Unit') ? 40 : 60,
      autocomplete: 'off', spellcheck: 'false', 'aria-label': name, placeholder: hint, 'data-focus': key,
    })
  }
  const labels = {
    xName: label('xName', t.xLabel, ''),
    xUnit: label('xUnit', t.xUnitLabel, t.xUnitHint),
    yName: label('yName', t.yLabel, ''),
    yUnit: label('yUnit', t.yUnitLabel, t.yUnitHint),
  }
  for (const [key, input] of Object.entries(labels)) {
    input.addEventListener('input', () => actions.edit(setLabels(view.sheet, { [key]: input.value }), `label:${key}`))
  }

  const rolesButton = button(t.changeRoles, () => {
    showRoles = !showRoles
    update(view)
  }, { icon: 'columns', class: 'btn quiet' })
  rolesButton.dataset.focus = 'roles'

  const tableHost = h('div', { class: 'table-scroll', onKeydown: moveInColumn })
  const excluded = h('p', { class: 'note' })
  const problems = h('ul', { class: 'problems' })

  const el = h('section', { class: 'block', 'aria-labelledby': 'standards-title' },
    h('div', { class: 'block-head' }, h('h2', { id: 'standards-title' }, t.standards), summary),
    tableHost,
    problems,
    excluded,
    h('div', { class: 'block-actions' },
      button(t.addRow, () => actions.edit(addStandardRow(view.sheet)), { icon: 'plus', class: 'btn quiet' }),
      button(t.addReading, () => actions.edit(addReadingColumn(view.sheet)), { icon: 'plus', class: 'btn quiet' }),
      rolesButton))

  const readingCount = () => view.sheet.standards.columns.filter(column => column.role === 'y').length

  function columnNames(): string[] {
    let reading = 0
    return view.sheet.standards.columns.map(column => {
      if (column.role === 'x') return xName(view.sheet.labels)
      if (column.role === 'y') return t.colReadingFull(++reading)
      return column.header.trim() || t.colIgnored
    })
  }

  // ---------- 表头 ----------

  const numberHead = (rows: number) =>
    h('th', { scope: 'col', class: 'row-number', rowspan: rows }, h('span', { class: 'sr-only' }, t.rowHead))
  const toolsHead = (rows: number) =>
    h('th', { scope: 'col', class: 'row-tools', rowspan: rows }, h('span', { class: 'sr-only' }, t.rowActions))

  /** 平时的表头：浓度上下两行写名称和单位；连续的读数列共用一个名称，下面标第几次。 */
  function plainHead(columns: StandardColumn[], withMean: boolean): HTMLElement[] {
    const top: HTMLElement[] = []
    const second: HTMLElement[] = []
    let reading = 0
    for (let i = 0; i < columns.length; i++) {
      const { role, header } = columns[i]
      if (role === 'x') {
        top.push(h('th', { scope: 'col', class: 'role-x', rowspan: 2 }, labels.xName, labels.xUnit))
      } else if (role === 'ignore') {
        top.push(h('th', { scope: 'col', class: 'role-ignore', rowspan: 2 }, h('span', { title: header }, header.trim() || t.colIgnored), h('small', {}, t.colIgnored)))
      } else if (readingCount() === 1) {
        top.push(h('th', { scope: 'col', class: 'role-y', rowspan: 2 }, labels.yName, labels.yUnit))
      } else {
        let span = 1
        while (columns[i + span]?.role === 'y') span++
        const first = reading === 0
        top.push(h('th', { scope: 'colgroup', class: 'role-y', colspan: span },
          first && h('div', { class: 'head-pair' }, labels.yName, labels.yUnit)))
        for (let k = 0; k < span; k++) second.push(h('th', { scope: 'col', class: 'role-y' }, h('small', {}, t.colReading(++reading))))
        i += span - 1
      }
    }
    return [
      h('tr', {}, numberHead(2), ...top, withMean && h('th', { scope: 'col', class: 'mean', rowspan: 2 }, h('small', {}, t.colMean)), toolsHead(2)),
      h('tr', {}, ...second),
    ]
  }

  /** 改列用途时的表头：每列一个下拉框和删除按钮。 */
  function roleHead(columns: StandardColumn[], names: string[]): HTMLElement[] {
    return [h('tr', {}, numberHead(1), ...columns.map((column, i) => {
      const name = column.header.trim() || names[i]
      const select = h('select', {
        class: 'input', 'aria-label': t.roleOf(name), 'data-focus': `role:${column.id}`,
        onChange: () => actions.edit(setColumnRole(view.sheet, column.id, select.value as ColumnRole)),
      }, h('option', { value: 'x' }, t.roleX), h('option', { value: 'y' }, t.roleY), h('option', { value: 'ignore' }, t.roleIgnore))
      select.value = column.role
      return h('th', { scope: 'col', class: `role-${column.role}` },
        h('div', { class: 'role-edit' },
          h('span', { title: name }, name),
          button(t.removeColumn(name), () => actions.edit(removeColumn(view.sheet, column.id)), { icon: 'remove', class: 'btn quiet', iconOnly: true })),
        select)
    }), toolsHead(1))]
  }

  // ---------- 表格 ----------

  function build(withMean: boolean) {
    const { columns, rows } = view.sheet.standards
    const names = columnNames()
    const head = showRoles ? roleHead(columns, names) : plainHead(columns, withMean)
    const body = rows.map((row, r) => h('tr', { 'data-row': row.id, 'data-link': `s:${row.id}`, class: row.excluded ? 'excluded' : undefined },
      h('th', { scope: 'row', class: 'row-number' }, String(r + 1)),
      ...columns.map((column, c) => {
        const input = h('input', {
          type: 'text', inputmode: 'decimal', class: 'cell', size: 1, placeholder: ' ', autocomplete: 'off', spellcheck: 'false',
          'data-ref': refKey({ table: 'standard', row: row.id, column: column.id }),
          'aria-label': t.cellLabel(r + 1, names[c]),
          onInput: () => actions.edit(setStandardCell(view.sheet, row.id, column.id, input.value), `cell:${row.id}:${column.id}`),
          onPaste: (event: ClipboardEvent) => {
            const text = event.clipboardData?.getData('text/plain') ?? ''
            if (actions.pasteStandard(text, r, c)) event.preventDefault()
          },
        })
        return h('td', { class: `role-${column.role}` }, input)
      }),
      withMean && h('td', { class: 'mean', 'data-mean': row.id }),
      h('td', { class: 'row-tools' },
        row.excluded
          ? button(t.restoreRow(r + 1), () => actions.edit(setExcluded(view.sheet, row.id, false)), { icon: 'restore', class: 'btn quiet', iconOnly: true })
          : button(t.excludeRow(r + 1), () => actions.edit(setExcluded(view.sheet, row.id, true)), { icon: 'exclude', class: 'btn quiet on-hover', iconOnly: true }),
        button(t.removeRow(r + 1), () => actions.edit(removeStandardRow(view.sheet, row.id)), { icon: 'remove', class: 'btn quiet on-hover', iconOnly: true }))))
    tableHost.replaceChildren(h('table', { class: `grid standards-grid${showRoles ? ' is-roles' : ''}` }, h('thead', {}, ...head), h('tbody', {}, ...body)))
  }

  function problem(issue: Issue): HTMLElement {
    const ref = 'ref' in issue ? issue.ref : null
    return h('li', {}, icon('stop'), h('p', {}, issueText(issue)),
      issue.code === 'duplicate-x' ? button(t.mergeGroup, () => actions.edit(confirmDuplicate(view.sheet, issue.x)), { class: 'btn small' })
        : ref && button(t.goToCell, () => actions.jump(ref), { class: 'btn link' }))
  }

  function update(next: View) {
    view = next
    const { sheet, analysis } = view
    const { columns, rows } = sheet.standards
    rolesButton.querySelector('span')!.textContent = showRoles ? t.doneRoles : t.changeRoles
    rolesButton.setAttribute('aria-pressed', String(showRoles))

    const withMean = !showRoles && readingCount() > 1
    const signature = JSON.stringify([showRoles, columns, rows.map(row => [row.id, row.excluded])])
    if (signature !== structure) {
      structure = signature
      keepFocus(tableHost, () => build(withMean))
    }

    const bad = new Set(analysis.issues.flatMap(issue => 'ref' in issue ? [refKey(issue.ref)] : []))
    const noted = new Set(analysis.checks.map(check => refKey(check.ref)))
    for (const row of rows) {
      row.cells.forEach((value, c) => {
        const key = refKey({ table: 'standard', row: row.id, column: columns[c].id })
        const input = tableHost.querySelector<HTMLInputElement>(`input[data-ref="${CSS.escape(key)}"]`)
        setValue(input, value)
        if (bad.has(key)) input?.setAttribute('aria-invalid', 'true')
        else input?.removeAttribute('aria-invalid')
        input?.classList.toggle('noted', noted.has(key))
      })
      const mean = withMean && tableHost.querySelector(`[data-mean="${CSS.escape(row.id)}"]`)
      if (mean) mean.textContent = meanText(row.cells.filter((_, c) => columns[c].role === 'y'))
    }

    labels.xName.placeholder = xName({ ...sheet.labels, xName: '' })
    labels.yName.placeholder = yName({ ...sheet.labels, yName: '' })
    for (const [key, input] of Object.entries(labels)) setValue(input, sheet.labels[key as keyof typeof labels])

    summary.textContent = analysis.curve ? t.levels(analysis.curve.groups.length) : ''
    // 整张表还空着时，右边已经说了怎么开始，这里不用标红。
    problems.replaceChildren(...analysis.issues.filter(issue => issue.code !== 'no-data').map(problem))
    problems.hidden = !problems.childElementCount

    const x = columns.findIndex(column => column.role === 'x')
    const values = rows.filter(row => row.excluded).map(row => row.cells[x]?.trim() || '—')
    excluded.textContent = values.length ? t.excludedList(values.join(', ')) : ''
    excluded.hidden = !values.length
  }

  return { el, update }
}
