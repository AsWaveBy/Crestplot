// 未知样表。每行可以展开，填多次读数、稀释体积和自己的中间结果。
import type { UnknownField, UnknownRow } from '../contracts.ts'
import { addUnknown, removeUnknown, updateUnknown } from '../data/sheet.ts'
import { issueText } from '../i18n/findings.ts'
import { ui } from '../i18n/ui.ts'
import { sampleName } from '../labels.ts'
import { button, field, h, keepFocus, moveInColumn, refKey, setValue, type Actions, type Component, type View } from './dom.ts'

type VisibleField = 'name' | 'reading' | 'factor' | 'answer'

export interface Unknowns extends Component {
  /** 跳到展开区里的格子之前先展开 */
  reveal(rowId: string, field: UnknownField): void
  /** 展开「我自己的斜率和截距」并选中第一格 */
  revealCurve(rowId: string): void
}

export function createUnknowns(actions: Actions): Unknowns {
  const t = ui()
  let view: View
  let structure = ''
  const open = new Set<string>()

  const host = h('div', { class: 'table-scroll', onKeydown: moveInColumn })
  const slope = h('input', { type: 'text', inputmode: 'decimal', class: 'input', autocomplete: 'off', 'data-focus': 'mySlope' })
  const intercept = h('input', { type: 'text', inputmode: 'decimal', class: 'input', autocomplete: 'off', 'data-focus': 'myIntercept' })
  slope.addEventListener('input', () => student({ slope: slope.value }, 'slope'))
  intercept.addEventListener('input', () => student({ intercept: intercept.value }, 'intercept'))
  const curve = h('details', { class: 'more' },
    h('summary', {}, t.myCurve),
    h('div', { class: 'more-body' },
      h('p', { class: 'note' }, t.myCurveNote),
      h('div', { class: 'pair' }, field(t.mySlope, slope), field(t.myIntercept, intercept))))

  const el = h('section', { class: 'block', 'aria-labelledby': 'unknowns-title' },
    h('div', { class: 'block-head' }, h('h2', { id: 'unknowns-title' }, t.unknowns), h('p', { class: 'note' }, t.unknownsNote)),
    host,
    h('div', { class: 'row-actions' },
      button(t.addUnknown, () => actions.edit(addUnknown(view.sheet)), { icon: 'plus', class: 'btn text' })),
    curve)

  function student(patch: Partial<View['sheet']['student']>, key: string) {
    actions.edit({ ...view.sheet, student: { ...view.sheet.student, ...patch } }, `student:${key}`)
  }

  function row(id: string): UnknownRow | undefined {
    return view.sheet.unknowns.find(item => item.id === id)
  }

  function edit(id: string, patch: Partial<Omit<UnknownRow, 'id'>>, key: string) {
    actions.edit(updateUnknown(view.sheet, id, patch), `unknown:${id}:${key}`)
  }

  function setReading(id: string, index: number, value: string) {
    const readings = [...row(id)!.readings]
    readings[index] = value
    edit(id, { readings }, `reading:${index}`)
  }

  /** 主表里的一格。 */
  function cell(item: UnknownRow, index: number, name: VisibleField, label: string): HTMLElement {
    const input = h('input', {
      type: 'text', class: name === 'name' ? 'cell text' : 'cell', autocomplete: 'off', spellcheck: 'false',
      inputmode: name === 'name' ? undefined : 'decimal',
      'data-ref': refKey({ table: 'unknown', row: item.id, field: name }),
      'aria-label': `${sampleName(item.name, index)}, ${label}`,
      onInput: () => {
        if (name === 'reading') setReading(item.id, 0, input.value)
        // 直接填倍数时改用倍数，两个体积的原文留着。
        else if (name === 'factor') edit(item.id, { dilution: { ...row(item.id)!.dilution, mode: 'factor', factor: input.value } }, name)
        else edit(item.id, { [name]: input.value }, name)
      },
      onPaste: (event: ClipboardEvent) => {
        const text = event.clipboardData?.getData('text/plain') ?? ''
        if (actions.pasteUnknown(text, index, name)) event.preventDefault()
      },
    })
    return h('td', {}, input, name === 'reading' && item.readings.length > 1 && h('span', { class: 'cell-note' }, t.times(item.readings.length)))
  }

  function details(item: UnknownRow): HTMLElement {
    const detailInput = (name: 'final' | 'aliquot' | 'dilutedAnswer') => {
      const input = h('input', {
        type: 'text', inputmode: 'decimal', class: 'input', autocomplete: 'off',
        'data-ref': refKey({ table: 'unknown', row: item.id, field: name }),
        onInput: () => {
          if (name === 'dilutedAnswer') return edit(item.id, { dilutedAnswer: input.value }, name)
          edit(item.id, { dilution: { ...row(item.id)!.dilution, mode: 'volumes', [name]: input.value } }, name)
        },
      })
      return input
    }
    const readings = item.readings.map((_, i) => {
      const input = h('input', {
        type: 'text', inputmode: 'decimal', class: 'input', autocomplete: 'off', 'aria-label': t.readingN(i + 1),
        // 第一次读数在主表里已经有一格，这里用另一个标识，跳转时以主表为准。
        ...(i === 0 ? { 'data-focus': `first:${item.id}` } : { 'data-ref': refKey({ table: 'unknown', row: item.id, field: 'reading', index: i }) }),
        'data-reading': i,
        onInput: () => setReading(item.id, i, input.value),
      })
      return h('span', { class: 'reading' }, input,
        item.readings.length > 1 && button(t.removeReading(i + 1), () =>
          edit(item.id, { readings: row(item.id)!.readings.filter((_, k) => k !== i) }, `remove:${i}`),
        { icon: 'remove', class: 'btn quiet', iconOnly: true }))
    })
    return h('div', { class: 'unknown-more' },
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, t.moreReadings),
        h('div', { class: 'readings' }, ...readings,
          button(t.addOneReading, () => edit(item.id, { readings: [...row(item.id)!.readings, ''] }, `add:${item.readings.length}`),
            { icon: 'plus', class: 'btn text' }))),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, t.byVolume),
        h('div', { class: 'pair' }, field(t.finalVolume, detailInput('final')), field(t.aliquotVolume, detailInput('aliquot'))),
        h('p', { class: 'note' }, t.volumeNote)),
      field(t.myDiluted, detailInput('dilutedAnswer')))
  }

  function build() {
    const { unknowns } = view.sheet
    const rows = unknowns.flatMap((item, i) => {
      const expanded = open.has(item.id)
      const name = sampleName(item.name, i)
      const toggle = button(t.uMore(name), () => {
        if (!open.delete(item.id)) open.add(item.id)
        update(view)
      }, { icon: 'chevron', class: 'btn quiet expand', iconOnly: true })
      toggle.setAttribute('aria-expanded', String(expanded))
      toggle.dataset.focus = `more:${item.id}`
      const main = h('tr', { 'data-row': item.id },
        cell(item, i, 'name', t.uName), cell(item, i, 'reading', t.uReading),
        cell(item, i, 'factor', t.uFactor), cell(item, i, 'answer', t.uAnswer),
        h('td', { class: 'row-tools' }, toggle,
          button(t.uRemove(name), () => actions.edit(removeUnknown(view.sheet, item.id)), { icon: 'remove', class: 'btn quiet', iconOnly: true })))
      const problem = h('tr', { class: 'problem-row', 'data-problem': item.id, hidden: true }, h('td', { colspan: 5 }))
      return expanded ? [main, problem, h('tr', { class: 'more-row' }, h('td', { colspan: 5 }, details(item)))] : [main, problem]
    })
    host.replaceChildren(h('table', { class: 'grid unknown-grid' },
      h('thead', {}, h('tr', {},
        h('th', { scope: 'col' }, t.uName), h('th', { scope: 'col' }, t.uReading),
        h('th', { scope: 'col' }, t.uFactor), h('th', { scope: 'col' }, t.uAnswer),
        h('th', { scope: 'col' }, h('span', { class: 'sr-only' }, t.rowActions)))),
      h('tbody', {}, ...rows)))
  }

  function update(next: View) {
    view = next
    const { sheet, analysis } = view
    const signature = JSON.stringify(sheet.unknowns.map(item => [item.id, open.has(item.id), item.readings.length]))
    if (signature !== structure) {
      structure = signature
      keepFocus(host, build)
    }
    const noted = new Set(analysis.checks.map(check => refKey(check.ref)))
    sheet.unknowns.forEach((item, i) => {
      const find = (name: UnknownField, index = 0) =>
        host.querySelector<HTMLInputElement>(`input[data-ref="${CSS.escape(refKey({ table: 'unknown', row: item.id, field: name, index }))}"]`)
      const factor = find('factor')
      const byVolume = item.dilution.mode === 'volumes'
      const { final, aliquot } = item.dilution
      setValue(find('name'), item.name)
      setValue(factor, byVolume ? '' : item.dilution.factor)
      if (factor) factor.placeholder = byVolume && (final || aliquot) ? `${final || '?'}÷${aliquot || '?'}` : '1'
      const name = find('name')
      if (name) name.placeholder = sampleName('', i)
      const answer = find('answer')
      setValue(answer, item.answer)
      if (answer) answer.placeholder = t.optional
      item.readings.forEach((value, k) => {
        setValue(find('reading', k), value)
        if (k === 0) setValue(host.querySelector(`input[data-focus="${CSS.escape(`first:${item.id}`)}"]`), value)
      })
      setValue(find('final'), final)
      setValue(find('aliquot'), aliquot)
      setValue(find('dilutedAnswer'), item.dilutedAnswer)

      const result = analysis.unknowns[i]
      const review = analysis.answers[i]
      const issue = result?.status === 'error' ? result.issue : review?.state === 'invalid' ? review.issue : null
      const badKey = issue && 'ref' in issue ? refKey(issue.ref) : ''
      for (const input of host.querySelectorAll<HTMLInputElement>(`input[data-ref^="${CSS.escape(`u:${item.id}:`)}"]`)) {
        if (input.dataset.ref === badKey) input.setAttribute('aria-invalid', 'true')
        else input.removeAttribute('aria-invalid')
        input.classList.toggle('noted', noted.has(input.dataset.ref!))
      }
      const problem = host.querySelector<HTMLElement>(`[data-problem="${CSS.escape(item.id)}"]`)
      if (problem) {
        problem.hidden = !issue
        problem.firstElementChild!.textContent = issue ? issueText(issue) : ''
      }
    })
    setValue(slope, sheet.student.slope)
    setValue(intercept, sheet.student.intercept)
  }

  return {
    el,
    update,
    reveal(rowId, name) {
      const inside = name === 'final' || name === 'aliquot' || name === 'dilutedAnswer' || name === 'reading'
      if (!inside || open.has(rowId)) return
      open.add(rowId)
      update(view)
    },
    revealCurve(rowId) {
      open.add(rowId)
      curve.open = true
      update(view)
      slope.focus()
    },
  }
}
