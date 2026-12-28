// 标准样表。表格结构变了才重建，只改内容时逐格更新，保证输入法和光标不被打断。
import type { ColumnRole, Issue, StandardColumn } from '../contracts.ts'
import {
  addReadingColumn, addStandardRow, confirmDuplicate, removeColumn, removeStandardRow,
  setColumnRole, setExcluded, setLabels, setStandardCell,
} from '../data/sheet.ts'
import { lang } from '../i18n/core.ts'
import { issueText, summaryText, twoGroupsText } from '../i18n/findings.ts'
import { ui } from '../i18n/ui.ts'
import { xName, yName } from '../labels.ts'
import { button, field, h, icon, keepFocus, moveInColumn, refKey, setValue, type Actions, type Component, type View } from './dom.ts'

export function createStandards(actions: Actions): Component {
  const t = ui()
  let view: View
  let showRoles = false
  let structure = ''

  const summary = h('p', { class: 'summary', 'aria-live': 'polite' })
  const labelInputs = {
    xName: h('input', { type: 'text', class: 'input', maxlength: 60, 'data-focus': 'xName' }),
    xUnit: h('input', { type: 'text', class: 'input', maxlength: 40, placeholder: t.xUnitHint, 'data-focus': 'xUnit' }),
    yName: h('input', { type: 'text', class: 'input', maxlength: 60, 'data-focus': 'yName' }),
    yUnit: h('input', { type: 'text', class: 'input', maxlength: 40, placeholder: t.yUnitHint, 'data-focus': 'yUnit' }),
  }
  for (const [key, input] of Object.entries(labelInputs)) {
    input.addEventListener('input', () => actions.edit(setLabels(view.sheet, { [key]: input.value }), `label:${key}`))
  }
  const labels = h('div', { class: 'label-grid' },
    field(t.xLabel, labelInputs.xName), field(t.unitLabel, labelInputs.xUnit),
    field(t.yLabel, labelInputs.yName), field(t.unitLabel, labelInputs.yUnit))

  const rolesButton = button(t.changeRoles, () => {
    showRoles = !showRoles
    update(view)
  }, { class: 'btn text' })
  rolesButton.dataset.focus = 'roles'
  const tableHost = h('div', { class: 'table-scroll', onKeydown: moveInColumn })
  const excluded = h('p', { class: 'note' })
  const problems = h('ul', { class: 'problems' })
  const el = h('section', { class: 'block', 'aria-labelledby': 'standards-title' },
    h('div', { class: 'block-head' }, h('h2', { id: 'standards-title' }, t.standards), rolesButton),
    summary, labels, tableHost, problems, excluded,
    h('div', { class: 'row-actions' },
      button(t.addRow, () => actions.edit(addStandardRow(view.sheet)), { icon: 'plus', class: 'btn text' }),
      button(t.addReading, () => actions.edit(addReadingColumn(view.sheet)), { icon: 'plus', class: 'btn text' })))

  function columnName(column: StandardColumn, readingIndex: number): string {
    if (column.role === 'x') return xName(view.sheet.labels)
    if (column.role === 'y') return t.colReading(readingIndex)
    return column.header.trim() || t.colIgnored
  }

  function columnNames(): string[] {
    let reading = 0
    return view.sheet.standards.columns.map(column => columnName(column, column.role === 'y' ? ++reading : 0))
  }

  function headCell(column: StandardColumn, name: string): HTMLElement {
    const label = h('span', { class: 'col-name', title: column.header || name }, name)
    if (!showRoles) return h('th', { scope: 'col', class: `role-${column.role}` }, label)
    const select = h('select', {
      class: 'input', 'aria-label': t.roleOf(column.header || name), 'data-focus': `role:${column.id}`,
      onChange: () => actions.edit(setColumnRole(view.sheet, column.id, select.value as ColumnRole)),
    },
    h('option', { value: 'x' }, t.roleX), h('option', { value: 'y' }, t.roleY), h('option', { value: 'ignore' }, t.roleIgnore))
    select.value = column.role
    return h('th', { scope: 'col', class: `role-${column.role}` },
      h('div', { class: 'col-edit' },
        h('span', { class: 'col-name' }, column.header || name), select,
        button(t.removeColumn(column.header || name), () => actions.edit(removeColumn(view.sheet, column.id)),
          { icon: 'remove', class: 'btn quiet', iconOnly: true })))
  }

  function build() {
    const { columns, rows } = view.sheet.standards
    const names = columnNames()
    const head = h('tr', {},
      h('th', { scope: 'col', class: 'row-number' }, h('span', { class: 'sr-only' }, t.rowHead)),
      ...columns.map((column, i) => headCell(column, names[i])),
      h('th', { scope: 'col' }, h('span', { class: 'sr-only' }, t.rowActions)))
    const body = rows.map((row, r) => h('tr', { 'data-row': row.id, class: row.excluded ? 'excluded' : undefined },
      h('th', { scope: 'row', class: 'row-number' }, String(r + 1)),
      ...columns.map((column, c) => {
        const input = h('input', {
          type: 'text', inputmode: 'decimal', class: 'cell', autocomplete: 'off', spellcheck: 'false',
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
      h('td', { class: 'row-tools' },
        row.excluded
          ? button(t.restoreRow(r + 1), () => actions.edit(setExcluded(view.sheet, row.id, false)), { icon: 'restore', class: 'btn quiet', iconOnly: true })
          : button(t.excludeRow(r + 1), () => actions.edit(setExcluded(view.sheet, row.id, true)), { icon: 'exclude', class: 'btn quiet', iconOnly: true }),
        button(t.removeRow(r + 1), () => actions.edit(removeStandardRow(view.sheet, row.id)), { icon: 'remove', class: 'btn quiet', iconOnly: true }))))
    tableHost.replaceChildren(h('table', { class: 'grid' }, h('thead', {}, head), h('tbody', {}, ...body)))
  }

  function problem(issue: Issue): HTMLElement {
    const ref = 'ref' in issue ? issue.ref : null
    return h('li', { class: 'problem' }, icon('stop'),
      h('div', {},
        h('p', {}, issueText(issue)),
        h('div', { class: 'row-actions' },
          issue.code === 'duplicate-x' && button(t.mergeGroup, () => actions.edit(confirmDuplicate(view.sheet, issue.x)), { class: 'btn small' }),
          ref && button(t.goToCell, () => actions.jump(ref), { class: 'btn text' }))))
  }

  function update(next: View) {
    view = next
    const { sheet, analysis } = view
    const { columns, rows } = sheet.standards
    rolesButton.querySelector('span')!.textContent = showRoles ? t.doneRoles : t.changeRoles
    rolesButton.setAttribute('aria-pressed', String(showRoles))
    const signature = JSON.stringify([showRoles, columns, rows.map(row => [row.id, row.excluded]), xName(sheet.labels)])
    if (signature !== structure) {
      structure = signature
      keepFocus(tableHost, build)
    }

    const bad = new Set(analysis.issues.flatMap(issue => 'ref' in issue ? [refKey(issue.ref)] : []))
    const noted = new Set(analysis.checks.map(check => refKey(check.ref)))
    for (const row of rows) {
      row.cells.forEach((value, c) => {
        const key = refKey({ table: 'standard', row: row.id, column: columns[c].id })
        const input = tableHost.querySelector<HTMLInputElement>(`input[data-ref="${CSS.escape(key)}"]`)
        setValue(input, value)
        input?.toggleAttribute('aria-invalid', false)
        if (bad.has(key)) input?.setAttribute('aria-invalid', 'true')
        input?.classList.toggle('noted', noted.has(key))
      })
    }

    labelInputs.xName.placeholder = xName({ ...sheet.labels, xName: '' })
    labelInputs.yName.placeholder = yName({ ...sheet.labels, yName: '' })
    for (const [key, input] of Object.entries(labelInputs)) setValue(input, sheet.labels[key as keyof typeof labelInputs])

    summary.textContent = analysis.curve
      ? summaryText(analysis.curve) + (analysis.curve.groups.length === 2 ? `${lang() === 'zh' ? '。' : '. '}${twoGroupsText()}` : '')
      : ''
    summary.hidden = !summary.textContent
    problems.replaceChildren(...analysis.issues.map(problem))
    problems.hidden = !analysis.issues.length

    const x = columns.findIndex(column => column.role === 'x')
    const values = rows.filter(row => row.excluded).map(row => row.cells[x]?.trim() || '—')
    excluded.textContent = values.length ? t.excludedList(values.join(', ')) : ''
    excluded.hidden = !values.length
  }

  return { el, update }
}
