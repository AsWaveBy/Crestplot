// 图纸和上方的工具条：复制图表、下载、图表设置。
import type { ChartImage, ChartOptions } from '../contracts.ts'
import { defaultChart } from '../data/sheet.ts'
import { copyChart } from '../export/clipboard.ts'
import { download } from '../export/files.ts'
import { chartPng } from '../export/png.ts'
import { equationText } from '../format.ts'
import { issueText } from '../i18n/findings.ts'
import { ui } from '../i18n/ui.ts'
import { axisTitle, symbols } from '../labels.ts'
import { enableEquationDrag } from '../render/drag.ts'
import { button, checkbox, field, h, icon, menu, setValue, type Actions, type Component, type View } from './dom.ts'

type TextOption = 'xTitle' | 'yTitle' | 'xMin' | 'xMax' | 'yMin' | 'yMax'
type SwitchOption = 'errorBars' | 'showEquation' | 'showUnknowns'

const filename = 'crestplot-standard-curve'

export function createCanvas(actions: Actions, toggleSide: () => void): Component {
  const t = ui()
  let view: View
  let stopDrag = () => {}
  let shown = ''

  const copyButton = button(t.copyChart, () => void copy(), { icon: 'copy' })
  const downloadButton = button(t.download, () => {}, { icon: 'download', class: 'btn secondary' })
  const settingsButton = button(t.chartSettings, () => {}, { icon: 'sliders', class: 'btn secondary' })
  const hint = h('p', { class: 'word-hint' })
  const sideButton = button(t.hideSide, toggleSide, { icon: 'panel', class: 'btn quiet side-toggle', iconOnly: true })

  function change(patch: Partial<ChartOptions>, key?: string) {
    actions.edit({ ...view.sheet, chart: { ...view.sheet.chart, ...patch } }, key && `chart:${key}`)
  }

  async function copy() {
    const chart = view.chart
    if (!chart) return
    const label = copyButton.querySelector('span')!
    label.textContent = t.copying
    copyButton.disabled = true
    try {
      actions.toast(await copyChart(chart, `${filename}.png`) === 'copied' ? t.copiedChart : t.copyFellBack)
    } catch {
      actions.toast(t.copyFailed, 'danger')
    } finally {
      label.textContent = t.copyChart
      copyButton.disabled = !view.chart
    }
  }

  async function save(kind: 'png' | 'svg') {
    const chart = view.chart
    if (!chart) return
    try {
      const blob = kind === 'png' ? await chartPng(chart) : new Blob([chart.svg], { type: 'image/svg+xml' })
      download(blob, `${filename}.${kind}`)
    } catch {
      actions.toast(t.copyFailed, 'danger')
    }
  }

  const downloads = h('div', { class: 'menu-list' }, ...(['png', 'svg'] as const).map(kind =>
    h('button', { type: 'button', class: 'menu-item', 'data-close': true, onClick: () => void save(kind) },
      kind === 'png' ? t.downloadPng : t.downloadSvg)))

  const texts = Object.fromEntries((['xTitle', 'yTitle', 'xMin', 'xMax', 'yMin', 'yMax'] as const).map(key => {
    const input = h('input', {
      type: 'text', class: 'input', autocomplete: 'off', inputmode: key.endsWith('Title') ? undefined : 'decimal',
      onInput: () => change({ [key]: input.value }, key),
    })
    return [key, input]
  })) as Record<TextOption, HTMLInputElement>
  for (const key of ['xMin', 'xMax', 'yMin', 'yMax'] as const) texts[key].placeholder = t.auto

  // 数字没填完或超出范围时不生效，离开输入框后恢复成当前值。
  function numeric(key: 'width' | 'height' | 'fontSize', min: number, max: number) {
    const input = h('input', {
      type: 'number', class: 'input', min, max, step: 1,
      onInput: () => {
        const value = input.valueAsNumber
        if (value >= min && value <= max) change({ [key]: value }, key)
      },
      onBlur: () => { input.value = String(view.sheet.chart[key]) },
    })
    return input
  }
  const sizes = { width: numeric('width', 60, 200), height: numeric('height', 45, 200), fontSize: numeric('fontSize', 6, 18) }
  const switches: Record<SwitchOption, ReturnType<typeof checkbox>> = {
    errorBars: checkbox(t.showErrorBars, checked => change({ errorBars: checked })),
    showEquation: checkbox(t.showEquation, checked => change({ showEquation: checked })),
    showUnknowns: checkbox(t.showUnknowns, checked => change({ showUnknowns: checked })),
  }
  const settings = h('div', { class: 'settings', role: 'group', 'aria-label': t.chartSettings },
    field(t.axisTitleX, texts.xTitle), field(t.axisTitleY, texts.yTitle),
    h('p', { class: 'note' }, t.richHint),
    h('fieldset', {}, h('legend', { class: 'field-label' }, t.rangeX),
      h('div', { class: 'pair' }, field(t.rangeMin, texts.xMin, 'field inline'), field(t.rangeMax, texts.xMax, 'field inline'))),
    h('fieldset', {}, h('legend', { class: 'field-label' }, t.rangeY),
      h('div', { class: 'pair' }, field(t.rangeMin, texts.yMin, 'field inline'), field(t.rangeMax, texts.yMax, 'field inline'))),
    h('fieldset', {}, h('legend', { class: 'field-label' }, t.frame),
      h('div', { class: 'pair' }, field(t.frameWidth, sizes.width, 'field inline'), field(t.frameHeight, sizes.height, 'field inline'))),
    field(t.fontSize, sizes.fontSize, 'field short'),
    h('div', { class: 'switches' }, switches.errorBars.el, switches.showEquation.el, switches.showUnknowns.el),
    button(t.resetChart, () => actions.edit({ ...view.sheet, chart: defaultChart() }), { class: 'btn text' }))

  const paper = h('div', { class: 'paper' })
  const blockedList = h('ul', {})
  const blocked = h('div', { class: 'blocked', role: 'status', tabindex: -1 }, icon('stop'),
    h('div', {}, h('h2', {}, t.chartBlocked), blockedList, h('p', { class: 'note' }, t.chartBlockedNote)))
  const detail = h('ol', { class: 'formula-list' })
  const how = h('details', { class: 'more how' }, h('summary', {}, t.howEquation), h('div', { class: 'more-body' }, detail))
  const dragTip = h('p', { class: 'note drag-tip' }, t.dragTip)

  const el = h('section', { class: 'canvas', 'aria-label': t.canvas },
    h('div', { class: 'toolbar' }, sideButton,
      h('div', { class: 'capsule' }, hint, copyButton, menu(downloadButton, downloads), menu(settingsButton, settings))),
    paper, blocked, h('div', { class: 'under-paper' }, how, dragTip))

  function draw(chart: ChartImage) {
    stopDrag()
    // svg 字符串由 buildChart 生成，用户文字已经转义；这里按 XML 解析，不走 innerHTML。
    const parsed = new DOMParser().parseFromString(chart.svg, 'image/svg+xml')
    const svg = document.importNode(parsed.documentElement, true) as unknown as SVGSVGElement
    svg.removeAttribute('width')
    svg.removeAttribute('height')
    svg.setAttribute('role', 'img')
    svg.setAttribute('aria-label', t.chartAlt(view.analysis.curve
      ? equationText(view.analysis.curve, symbols(view.sheet.labels)) : ''))
    const focused = paper.contains(document.activeElement)
    paper.replaceChildren(svg)
    paper.style.aspectRatio = `${chart.width} / ${chart.height}`
    paper.style.setProperty('--ratio', String(chart.width / chart.height))
    stopDrag = enableEquationDrag(svg, chart, t.dragEquation, equation => change({ equation }, 'equation'))
    if (focused) paper.querySelector<SVGElement>('[tabindex]')?.focus({ preventScroll: true })
  }

  function update(next: View) {
    view = next
    const { sheet, analysis, chart, steps } = view
    paper.hidden = !chart
    blocked.hidden = !!chart
    if (chart) {
      // 图没有变化就不重画，拖动和焦点不受影响。
      if (chart.svg !== shown) draw(chart)
    } else {
      stopDrag()
      paper.replaceChildren()
      blockedList.replaceChildren(...analysis.issues.map(issue => h('li', {}, h('p', {}, issueText(issue)),
        'ref' in issue && button(t.goToCell, () => actions.jump(issue.ref), { class: 'btn text' }))))
    }
    shown = chart?.svg ?? ''

    copyButton.disabled = downloadButton.disabled = !chart
    copyButton.className = sheet.kind === 'personal' ? 'btn primary' : 'btn secondary'
    hint.textContent = t.wordWidth(String(Number((sheet.chart.width / 10).toFixed(1))))
    how.hidden = !steps
    dragTip.hidden = !chart?.equation
    detail.replaceChildren(...(steps?.detail ?? []).map(line => h('li', {}, line)))

    for (const [key, input] of Object.entries(texts)) setValue(input, sheet.chart[key as TextOption])
    texts.xTitle.placeholder = axisTitle({ ...sheet, chart: { ...sheet.chart, xTitle: '' } }, 'x')
    texts.yTitle.placeholder = axisTitle({ ...sheet, chart: { ...sheet.chart, yTitle: '' } }, 'y')
    for (const [key, input] of Object.entries(sizes)) {
      if (document.activeElement !== input) setValue(input, String(sheet.chart[key as keyof typeof sizes]))
    }
    for (const [key, item] of Object.entries(switches)) item.input.checked = sheet.chart[key as SwitchOption]
  }

  return { el, update }
}
