// 拟合选项：方程旁边的两个开关。它们改的是这条线，所以和方程放在一起。
import { interceptText } from '../format.ts'
import { ui } from '../i18n/ui.ts'
import { h, toggle, type Actions, type Component, type View } from './dom.ts'

export function createFitOptions(actions: Actions): Component {
  const t = ui()
  let view: View

  const blank = toggle(t.subtractBlank, '', checked =>
    actions.edit({ ...view.sheet, fit: { ...view.sheet.fit, subtractBlank: checked } }))
  const origin = toggle(t.throughOrigin, t.originNote, checked =>
    actions.edit({ ...view.sheet, fit: { ...view.sheet.fit, throughOrigin: checked } }))
  const el = h('div', { class: 'toggles' }, blank.el, origin.el)

  function blankNote(): string {
    const { sheet, analysis } = view
    const { curve } = analysis
    if (curve?.blank == null) return analysis.blankMissing ? t.blankLost : t.blankNone
    const value = interceptText(curve.blank, curve.maxReading)
    return sheet.fit.subtractBlank ? t.blankIs(value) : t.blankOff(value)
  }

  function update(next: View) {
    view = next
    const { fit } = view.sheet
    blank.input.checked = fit.subtractBlank
    origin.input.checked = fit.throughOrigin
    blank.input.disabled = !fit.subtractBlank && view.analysis.curve?.blank == null
    blank.note.textContent = blankNote()
  }

  return { el, update }
}
