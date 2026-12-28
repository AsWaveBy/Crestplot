// 结果与检查：浓度 ± 误差、答案核对、检查提示和计算步骤。数字都来自同一份 Analysis。
import type { AnswerReview, Check, UnknownOk } from '../contracts.ts'
import { copyRich } from '../export/clipboard.ts'
import { resultTable } from '../export/table.ts'
import { measureText, raw } from '../format.ts'
import { lang } from '../i18n/core.ts'
import { answerText, checkText, errorScope, flagText, issueText, noErrorText } from '../i18n/findings.ts'
import { ui } from '../i18n/ui.ts'
import { sampleName } from '../labels.ts'
import { button, h, icon, type Actions, type Component, type View } from './dom.ts'

export function createResults(actions: Actions, fillUnit: () => void, fillSteps: (rowId: string) => void): Component {
  const t = ui()
  let view: View
  let stepsOpen = false

  const tableButton = button(t.copyTable, () => {
    const content = resultTable(view.sheet, view.analysis)
    if (content) void write(content, t.copiedTable)
  }, { icon: 'copy', class: 'btn secondary' })
  const stepsButton = button(t.copySteps, () => {
    if (view.steps) void write(view.steps, t.copiedSteps)
  }, { icon: 'copy', class: 'btn secondary' })
  const body = h('div', { class: 'results-body' })
  const el = h('section', { class: 'results', 'aria-labelledby': 'results-title' },
    h('div', { class: 'block-head' }, h('h2', { id: 'results-title', tabindex: -1 }, t.results),
      h('div', { class: 'row-actions' }, tableButton, stepsButton)),
    body)

  async function write(content: { html: string; plain: string }, done: string) {
    try {
      await copyRich(content)
      actions.toast(done)
    } catch {
      actions.toast(t.copyTextFailed, 'danger')
    }
  }

  function verdict(review: AnswerReview, rowId: string): HTMLElement | null {
    const lines = answerText(review)
    if (!lines.length || review.state === 'invalid') return null
    const ok = review.state === 'match'
    const [first, ...rest] = lines
    return h('div', { class: `verdict ${ok ? 'ok' : 'warn'}` }, icon(ok ? 'check' : 'alert'),
      h('div', {},
        h('p', { class: 'verdict-title' }, first),
        review.state === 'mistakes'
          ? h('ul', { class: 'mistakes' }, ...rest.map(line => {
              // answerText 用全角空格隔开错法和算式，这里分开排版。
              const [name, formula] = line.split('\u3000')
              return h('li', {}, h('strong', {}, name), h('span', { class: 'formula' }, formula))
            }))
          : h('div', {}, ...rest.map(line => h('p', {}, line))),
        review.state === 'unrecognized' && review.missing.length > 0
          && button(t.fillSteps, () => fillSteps(rowId), { class: 'btn small' })))
  }

  function sample(result: UnknownOk, review: AnswerReview, index: number): HTMLElement {
    const unit = view.sheet.labels.xUnit.trim()
    const main = result.stockError !== null
      ? measureText(result.stock, result.stockError, unit)
      : measureText(result.stock, null, unit)
    return h('li', { class: 'sample' },
      h('div', { class: 'sample-value' },
        h('h3', {}, sampleName(result.name, index)),
        h('p', { class: 'measure' }, h('span', { class: 'measure-number' }, main),
          result.stockError !== null && h('span', { class: 'measure-note' }, t.confidence)),
        h('p', { class: 'note' }, [
          result.factor === 1 ? t.measuredOnly : t.stockLine(measureText(result.conc, result.error, unit), raw(result.factor)),
          result.readings.length > 1 && t.meanOf(result.readings.length),
        ].filter(Boolean).join(' · ')),
        result.noError && h('p', { class: 'note' }, noErrorText(result.noError)),
        result.flags.length > 0 && h('ul', { class: 'flags' },
          ...result.flags.map(flag => h('li', {}, icon('alert'), flagText(flag))))),
      verdict(review, result.id))
  }

  function hint(check: Check): HTMLElement {
    return h('li', { class: 'hint' }, icon('alert'),
      h('p', {}, checkText(check, view.sheet.labels.xUnit.trim())),
      button(t.goToCell, () => actions.jump(check.ref), { icon: 'arrow', class: 'btn text' }))
  }

  function update(next: View) {
    view = next
    const { sheet, analysis, steps } = view
    el.hidden = !analysis.curve
    const usable = analysis.unknowns.some(item => item.status === 'ok')
    tableButton.disabled = !usable
    stepsButton.disabled = !steps
    if (!analysis.curve) {
      body.replaceChildren()
      return
    }
    const samples = analysis.unknowns.flatMap((result, i) => {
      if (result.status === 'ok') return [sample(result, analysis.answers[i], i)]
      if (result.status !== 'error') return []
      return [h('li', { class: 'sample broken' }, h('div', {},
        h('h3', {}, sampleName(result.name, i)),
        h('p', { class: 'bad' }, icon('stop'), h('span', {}, issueText(result.issue)))))]
    })
    const stepsBlock = h('details', { class: 'more steps' }, h('summary', {}, t.steps),
      h('div', { class: 'more-body' }, ...(steps?.lines ?? []).map(line => h('p', {}, line))))
    stepsBlock.open = stepsOpen
    stepsBlock.addEventListener('toggle', () => { stepsOpen = stepsBlock.open })

    const parts: (HTMLElement | false | null)[] = [
      !sheet.labels.xUnit.trim() && h('div', { class: 'verdict warn' }, icon('alert'),
        h('div', {}, h('p', {}, t.unitMissing), button(t.fillUnit, fillUnit, { class: 'btn small' }))),
      samples.length ? h('ul', { class: 'samples' }, ...samples) : h('div', { class: 'empty' }, h('p', { class: 'note' }, t.noUnknowns),
        sheet.unknowns.length > 0 && button(t.fillReading, () => actions.jump({ table: 'unknown', row: sheet.unknowns[0].id, field: 'reading', index: 0 }), { class: 'btn secondary' })),
      usable && h('p', { class: 'note scope' }, errorScope() + (lang() === 'zh' ? '。' : '.')),
      h('div', { class: 'hints' }, h('h3', {}, t.checks),
        analysis.checks.length
          ? h('ul', {}, ...analysis.checks.map(hint))
          : h('p', { class: 'note' }, t.noChecks)),
      steps && stepsBlock,
    ]
    body.replaceChildren(...parts.filter(node => !!node))
  }

  return { el, update }
}
