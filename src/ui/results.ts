// 答案：深海色块。标题直接说答案对不对得上，下面是每个样品的浓度、误差和错在哪一步。
import type { AnswerReview, Check, Issue, UnknownOk, UnknownResult } from '../contracts.ts'
import { isBlank } from '../data/sheet.ts'
import { copyRich } from '../export/clipboard.ts'
import { resultTable } from '../export/table.ts'
import { measureText, raw, withError } from '../format.ts'
import { lang } from '../i18n/core.ts'
import { answerText, causeTitle, checkText, errorScope, flagText, issueText, mistakeText, noErrorText, sampleCheckText } from '../i18n/findings.ts'
import { ui } from '../i18n/ui.ts'
import { sampleName } from '../labels.ts'
import { button, h, icon, type Actions, type Component, type IconName, type View } from './dom.ts'

/** 样品多于两个时改成紧凑的逐行排列 */
const ROWS_FROM = 3
/** 样品再多就让列表自己滚动，别把曲线推得太远 */
const SCROLL_FROM = 7

export function createResults(actions: Actions, fillUnit: () => void, fillSteps: (rowId: string) => void): Component {
  const t = ui()
  let view: View

  const tableButton = button(t.copyTable, () => {
    const content = resultTable(view.sheet, view.analysis)
    if (content) void write(content, t.copiedTable)
  }, { icon: 'table', class: 'btn secondary' })
  const stepsButton = button(t.copySteps, () => {
    if (view.steps) void write(view.steps, t.copiedSteps)
  }, { icon: 'steps', class: 'btn secondary' })
  const title = h('h2', { id: 'results-title', tabindex: -1 })
  const copies = h('div', { class: 'answers-actions' }, tableButton, stepsButton)
  const body = h('div', { class: 'answers-body' })
  const el = h('section', { class: 'answers deep', 'aria-labelledby': 'results-title' },
    h('div', { class: 'answers-head' }, title, copies), body)

  async function write(content: { html: string; plain: string }, done: string) {
    try {
      await copyRich(content)
      actions.toast(done)
    } catch {
      actions.toast(t.copyTextFailed, 'danger')
    }
  }

  const unit = () => view.sheet.labels.xUnit.trim()

  // ---------- 一个样品 ----------

  function verdict(review: AnswerReview, index: number): HTMLElement | null {
    const row = view.sheet.unknowns[index]
    if (review.state === 'none') {
      return h('div', { class: 'verdict' }, button(t.promptCheck, () =>
        actions.jump({ table: 'unknown', row: row.id, field: 'answer' }), { class: 'btn link' }))
    }
    if (review.state === 'invalid') return null
    const typed = row.answer.trim()
    const [headline, ...rest] = answerText(review, unit() ? `${typed} ${unit()}` : typed)
    const ok = review.state === 'match'
    const matches = review.state === 'mistakes' ? review.matches : []
    return h('div', { class: `verdict ${ok ? 'ok' : 'off'}` },
      h('p', { class: 'verdict-title' }, icon(ok ? 'check' : 'alert'), h('span', {}, headline)),
      ...rest.map(line => h('p', {}, line)),
      matches.length === 1 && h('code', {}, matches[0].formula),
      matches.length > 1 && h('ul', {}, ...matches.map(match =>
        h('li', {}, h('p', {}, mistakeText(match.kind)), h('code', {}, match.formula)))),
      review.state === 'unrecognized' && review.missing.length > 0
        && button(t.fillSteps, () => fillSteps(row.id), { class: 'btn link' }))
  }

  function measure(result: UnknownOk): HTMLElement {
    const parts = withError(result.stock, result.stockError)
    if (parts.exponent) return h('p', { class: 'measure is-long' }, measureText(result.stock, result.stockError, unit()))
    return h('p', { class: 'measure' }, h('b', {}, parts.value),
      parts.error !== null && ` ± ${parts.error}`,
      unit() && h('span', {}, ` ${unit()}`))
  }

  function sample(result: UnknownOk, index: number): HTMLElement {
    const trace = [
      result.factor === 1 ? t.measuredOnly : t.stockLine(measureText(result.conc, result.error, unit()), raw(result.factor)),
      result.readings.length > 1 && t.meanOf(result.readings.length),
      result.noError && noErrorText(result.noError),
    ].filter(Boolean).join(lang() === 'zh' ? '，' : ', ')
    const own = view.analysis.checks.filter(check => check.ref.table === 'unknown' && check.ref.row === result.id)
    const flags = result.flags.filter(flag => !own.some(check => check.kind === flag))
    return h('li', { class: 'sample', 'data-link': `u:${result.id}` },
      h('div', { class: 'sample-value' },
        h('h3', {}, sampleName(result.name, index)),
        measure(result),
        h('p', { class: 'sample-trace' }, trace),
        ...flags.map(flag => h('p', { class: 'flag' }, icon('alert'), h('span', {}, flagText(flag))))),
      verdict(view.analysis.answers[index], index),
      own.length > 0 && h('ul', { class: 'hints sample-hints' }, ...own.map(check =>
        hint('alert', sampleCheckText(check, unit()), jumpTo(check)))))
  }

  function broken(result: UnknownResult & { status: 'error' }, index: number): HTMLElement {
    const { issue } = result
    return h('li', { class: 'sample' },
      h('div', { class: 'sample-value' }, h('h3', {}, sampleName(result.name, index)), h('p', { class: 'measure is-empty' }, '—')),
      h('div', { class: 'verdict off' },
        h('p', { class: 'verdict-title' }, icon('stop'), h('span', {}, issueText(issue))),
        'ref' in issue && button(t.goToCell, () => actions.jump(issue.ref), { class: 'btn link' })))
  }

  // ---------- 提示 ----------

  function hint(name: IconName, text: string, action: HTMLElement | false): HTMLElement {
    return h('li', name === 'check' ? { class: 'is-ok' } : {}, icon(name), h('p', {}, text), action)
  }

  const jumpTo = (check: Check) => button(t.goToCell, () => actions.jump(check.ref), { class: 'btn link' })

  // ---------- 三种状态 ----------

  function headline(ok: number): string {
    const { answers, unknowns } = view.analysis
    const off = answers.flatMap((answer, i) => answer.state === 'mistakes' || answer.state === 'unrecognized' ? [i] : [])
    const matched = answers.filter(answer => answer.state === 'match').length
    if (off.length === 1) {
      const review = answers[off[0]]
      const name = sampleName(view.sheet.unknowns[off[0]].name, off[0])
      return review.state === 'mistakes' && review.matches.length === 1 ? causeTitle(name, review.matches[0].kind) : t.oneOff(name)
    }
    if (off.length) return t.manyOff(off.length)
    if (!ok) return unknowns.some(item => item.status === 'error') ? t.noneComputed : t.curveOnly
    if (!matched) return t.computed(ok)
    if (matched < ok) return t.someMatch
    return matched === 1 ? t.oneMatch : t.allMatch(matched)
  }

  function blocked(issues: Issue[]): HTMLElement[] {
    const located = issues.filter(issue => 'ref' in issue)
    const blank = isBlank(view.sheet)
    const main = view.sheet.kind === 'personal' ? 'btn primary' : 'btn secondary'
    title.textContent = located.length ? t.blockedTitle(located.length) : blank ? t.blankTitle : t.blockedEmpty
    return [h('div', { class: 'answers-empty' },
      h('p', {}, located.length ? t.blockedNote : issueText(issues[0])),
      located.length > 0 && button(t.fixFirst, () => actions.jump(located[0].ref), { class: main }),
      blank && button(t.pasteMine, actions.openPaste, { icon: 'paste', class: main }))]
  }

  function computed(): HTMLElement[] {
    const { sheet, analysis } = view
    const rows = analysis.unknowns.flatMap((result, i) =>
      result.status === 'ok' ? [sample(result, i)] : result.status === 'error' ? [broken(result, i)] : [])
    const ok = analysis.unknowns.filter(item => item.status === 'ok').length
    title.textContent = headline(ok)

    const hints = [
      ...(unit() ? [] : [hint('alert', t.unitMissing, button(t.fillUnit, fillUnit, { class: 'btn link' }))]),
      ...analysis.checks.filter(check => check.ref.table === 'standard').map(check => hint('alert', checkText(check, unit()), jumpTo(check))),
      ...(analysis.checks.length || !unit() ? [] : [hint('check', t.noChecks, false)]),
    ]
    const stop = lang() === 'zh' ? '。' : '.'
    return [
      rows.length
        ? h('ul', { class: `samples${rows.length >= ROWS_FROM ? ' as-rows' : ''}${rows.length >= SCROLL_FROM ? ' is-long' : ''}`, 'data-count': rows.length }, ...rows)
        : h('div', { class: 'answers-empty' },
            h('p', {}, t.noUnknowns),
            sheet.unknowns.length > 0 && button(t.fillReading, () =>
              actions.jump({ table: 'unknown', row: sheet.unknowns[0].id, field: 'reading', index: 0 }), { class: sheet.kind === 'personal' ? 'btn primary' : 'btn secondary' })),
      ...(hints.length ? [h('ul', { class: 'hints' }, ...hints)] : []),
      ok > 0 && h('p', { class: 'scope' }, t.errorNote + errorScope() + stop),
    ].filter(item => item !== false)
  }

  function update(next: View) {
    view = next
    const { analysis, steps } = view
    const usable = analysis.unknowns.some(item => item.status === 'ok')
    tableButton.hidden = !usable
    copies.hidden = !steps
    body.replaceChildren(...(analysis.curve ? computed() : blocked(analysis.issues)))
  }

  return { el, update }
}
