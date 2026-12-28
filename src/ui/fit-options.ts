// 当前拟合方式和空白状态。扣空白只在有浓度为 0 的组时可用。
import { interceptText } from '../format.ts'
import { ui } from '../i18n/ui.ts'
import { checkbox, h, type Actions, type Component, type View } from './dom.ts'

export function createFitOptions(actions: Actions): Component {
  const t = ui()
  let view: View
  const mode = h('p', { class: 'fit-mode' })
  const blankNote = h('p', { class: 'note', id: 'blank-note' })
  const blank = checkbox(t.subtractBlank, checked =>
    actions.edit({ ...view.sheet, fit: { ...view.sheet.fit, subtractBlank: checked } }))
  blank.input.setAttribute('aria-describedby', 'blank-note')
  const origin = checkbox(t.throughOrigin, checked =>
    actions.edit({ ...view.sheet, fit: { ...view.sheet.fit, throughOrigin: checked } }))
  origin.input.setAttribute('aria-describedby', 'origin-note')
  const advanced = h('details', { class: 'more' },
    h('summary', {}, t.advanced),
    h('div', { class: 'more-body' }, origin.el, h('p', { class: 'note', id: 'origin-note' }, t.originNote)))

  const el = h('section', { class: 'block', 'aria-labelledby': 'fit-title' },
    h('div', { class: 'block-head' }, h('h2', { id: 'fit-title' }, t.fit)),
    mode, blank.el, blankNote, advanced)

  function update(next: View) {
    view = next
    const { sheet, analysis } = view
    const { curve } = analysis
    mode.textContent = sheet.fit.throughOrigin ? t.fitOrigin : t.fitLine
    blank.input.checked = sheet.fit.subtractBlank
    origin.input.checked = sheet.fit.throughOrigin
    // 没有空白组时不能开启，但已经开着的可以关掉。
    blank.input.disabled = !sheet.fit.subtractBlank && (curve === null || curve.blank === null)
    if (curve?.blank != null) {
      const value = interceptText(curve.blank, curve.maxReading)
      blankNote.textContent = sheet.fit.subtractBlank ? t.blankIs(value) : t.blankOff(value)
    } else {
      blankNote.textContent = analysis.blankMissing ? t.blankLost : t.blankNone
    }
    blankNote.hidden = curve === null
    if (sheet.fit.throughOrigin) advanced.open = true
  }

  return { el, update }
}
