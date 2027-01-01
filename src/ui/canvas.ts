// 曲线：左边是要带回 Word 的那张图，右边是拟合结果、拟合选项和导出。
import type { ChartImage, ChartOptions } from '../contracts.ts'
import { defaultChart } from '../data/sheet.ts'
import { copyChart } from '../export/clipboard.ts'
import { download } from '../export/files.ts'
import { chartPng } from '../export/png.ts'
import { equationText, interceptText, r2Text, slopeText } from '../format.ts'
import { twoGroupsText } from '../i18n/findings.ts'
import { ui } from '../i18n/ui.ts'
import { axisTitle, symbols } from '../labels.ts'
import { enableEquationDrag } from '../render/drag.ts'
import { button, field, h, icon, menu, setValue, toggle, type Actions, type Component, type Toggle, type View } from './dom.ts'
import { createFitOptions } from './fit-options.ts'
import { createTrace } from './trace.ts'

type TextOption = 'xTitle' | 'yTitle' | 'xMin' | 'xMax' | 'yMin' | 'yMax'
type SwitchOption = 'errorBars' | 'showEquation' | 'showUnknowns'

const filename = 'crestplot-standard-curve'

export interface Canvas extends Component {
  /** 在图上追踪一个样品或标准点 */
  trace(link: string | null): void
}

export function createCanvas(actions: Actions): Canvas {
  const t = ui()
  let view: View
  let stopDrag = () => {}
  let shown = ''

  function change(patch: Partial<ChartOptions>, key?: string) {
    actions.edit({ ...view.sheet, chart: { ...view.sheet.chart, ...patch } }, key && `chart:${key}`)
  }

  // ---------- 导出 ----------

  const copyButton = button(t.copyChart, () => void copy(), { icon: 'copy' })
  const downloadButton = button(t.download, () => {}, { icon: 'download', class: 'btn secondary' })
  const settingsButton = button(t.chartSettings, () => {}, { icon: 'sliders', class: 'btn secondary' })
  const hint = h('p', { class: 'note' })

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

  const downloads = h('div', {}, ...(['png', 'svg'] as const).map(kind =>
    h('button', { type: 'button', class: 'menu-item', 'data-close': true, onClick: () => void save(kind) },
      icon('download'), h('span', {}, kind === 'png' ? t.downloadPng : t.downloadSvg))))

  // ---------- 图表设置 ----------

  const texts = Object.fromEntries((['xTitle', 'yTitle', 'xMin', 'xMax', 'yMin', 'yMax'] as const).map(key => {
    const input = h('input', {
      type: 'text', class: 'input', autocomplete: 'off', inputmode: key.endsWith('Title') ? undefined : 'decimal',
      onInput: () => change({ [key]: input.value }, key),
    })
    return [key, input]
  })) as Record<TextOption, HTMLInputElement>
  for (const key of ['xMin', 'xMax', 'yMin', 'yMax'] as const) texts[key].placeholder = t.auto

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
  const switches: Record<SwitchOption, Toggle> = {
    showUnknowns: toggle(t.showUnknowns, t.showUnknownsNote, checked => change({ showUnknowns: checked })),
    showEquation: toggle(t.showEquation, t.showEquationNote, checked => change({ showEquation: checked })),
    errorBars: toggle(t.showErrorBars, '', checked => change({ errorBars: checked })),
  }
  function pair(legend: string, a: HTMLElement, b: HTMLElement) {
    return h('fieldset', {}, h('legend', { class: 'field-label' }, legend), h('div', { class: 'pair' }, a, b))
  }
  const settings = h('div', { class: 'settings', role: 'group', 'aria-label': t.chartSettings },
    h('div', { class: 'toggles' }, ...Object.values(switches).map(item => item.el)),
    h('div', { class: 'settings-group' },
      field(t.axisTitleX, texts.xTitle),
      field(t.axisTitleY, texts.yTitle),
      h('p', { class: 'note' }, t.richHint)),
    pair(t.rangeX, field(t.rangeMin, texts.xMin, 'field inline'), field(t.rangeMax, texts.xMax, 'field inline')),
    pair(t.rangeY, field(t.rangeMin, texts.yMin, 'field inline'), field(t.rangeMax, texts.yMax, 'field inline')),
    pair(t.frame, field(t.frameWidth, sizes.width, 'field inline'), field(t.frameHeight, sizes.height, 'field inline')),
    field(t.fontSize, sizes.fontSize, 'field half'),
    button(t.resetChart, () => actions.edit({ ...view.sheet, chart: defaultChart() }), { class: 'btn quiet' }))

  // ---------- 版面 ----------

  const fit = createFitOptions(actions)
  const trace = createTrace()
  const fitted = h('dl', { class: 'fitted', 'aria-live': 'polite' })
  const noR2 = h('p', { class: 'note' })
  const paper = h('div', { class: 'paper' })

  const detail = h('ol', { class: 'formula-list' })
  const lines = h('div', { class: 'steps-text' })
  const how = h('div', { class: 'working' },
    h('details', {}, h('summary', {}, icon('chevron'), t.howEquation), h('div', { class: 'sheet' }, detail)),
    h('details', {}, h('summary', {}, icon('chevron'), t.steps), h('div', { class: 'sheet' }, lines)))

  const figure = h('div', { class: 'figure' },
    paper,
    h('div', { class: 'rail' },
      h('div', { class: 'rail-group' }, h('div', {}, fitted, noR2), fit.el),
      h('div', { class: 'rail-group export' },
        copyButton,
        h('div', { class: 'pair' }, menu(downloadButton, downloads), menu(settingsButton, settings)),
        hint)))

  const axes = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  axes.setAttribute('viewBox', '0 0 160 120')
  axes.setAttribute('aria-hidden', 'true')
  const frame = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  frame.setAttribute('d', 'M16 8v96h136M16 80h4M16 56h4M16 32h4M44 104v-4M72 104v-4M100 104v-4M128 104v-4')
  const ghost = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  ghost.setAttribute('d', 'M16 96 140 20')
  ghost.setAttribute('class', 'ghost')
  axes.append(frame, ghost)
  const emptyText = h('p', {})
  const empty = h('div', { class: 'curve-empty' }, axes, emptyText)

  const el = h('section', { class: 'curve', 'aria-label': t.canvas }, figure, how, empty)

  function draw(chart: ChartImage) {
    stopDrag()
    const parsed = new DOMParser().parseFromString(chart.svg, 'image/svg+xml')
    const svg = document.importNode(parsed.documentElement, true) as unknown as SVGSVGElement
    svg.removeAttribute('width')
    svg.removeAttribute('height')
    svg.setAttribute('role', 'img')
    svg.setAttribute('aria-label', t.chartAlt(view.analysis.curve
      ? equationText(view.analysis.curve, symbols(view.sheet.labels)) : ''))
    const focused = paper.contains(document.activeElement)
    paper.replaceChildren(svg, trace.el)
    figure.style.setProperty('--ratio', String(chart.width / chart.height))
    stopDrag = enableEquationDrag(svg, chart, t.dragEquation, position => change({ equation: position }, 'equation'))
    if (focused) paper.querySelector<SVGElement>('[tabindex]')?.focus({ preventScroll: true })
  }

  function update(next: View) {
    view = next
    const { sheet, analysis, chart, steps } = view
    const { curve } = analysis
    figure.hidden = !chart
    how.hidden = !chart || !steps
    empty.hidden = !!chart
    emptyText.textContent = analysis.issues.some(issue => 'ref' in issue) ? t.curveBlocked : t.curveEmpty
    if (chart && chart.svg !== shown) draw(chart)
    if (!chart) {
      stopDrag()
      paper.replaceChildren()
    }
    shown = chart?.svg ?? ''
    trace.update(view)
    fit.update(view)

    if (curve) {
      const { slope, intercept, origin, r2 } = curve.fit
      const row = (name: (Node | string)[], value: string) => h('div', {}, h('dt', {}, ...name), h('dd', {}, value))
      fitted.replaceChildren(
        row([`${t.slope} `, h('var', {}, 'a')], slopeText(slope)),
        row([`${t.intercept} `, h('var', {}, 'b')], origin ? t.interceptFixed : interceptText(intercept, curve.maxReading - curve.subtracted)),
        row([h('var', {}, 'R'), '²'], r2 === null ? '—' : r2Text(r2)))
      noR2.textContent = r2 !== null ? '' : origin ? t.r2Origin : curve.groups.length === 2 ? twoGroupsText() : ''
      noR2.hidden = !noR2.textContent
    }

    copyButton.disabled = downloadButton.disabled = !chart
    // 每屏一个主按钮：还没算出样品时，主按钮是答案区里的下一步
    const ready = sheet.kind === 'personal' && analysis.unknowns.some(item => item.status === 'ok')
    copyButton.className = `btn ${ready ? 'primary' : 'secondary'}`
    hint.textContent = t.wordWidth(String(Number((sheet.chart.width / 10).toFixed(1))))
    detail.replaceChildren(...(steps?.detail ?? []).map(line => h('li', {}, line)))
    lines.replaceChildren(...(steps?.lines ?? []).map(line => h('p', {}, line)))

    for (const [key, input] of Object.entries(texts)) setValue(input, sheet.chart[key as TextOption])
    texts.xTitle.placeholder = axisTitle({ ...sheet, chart: { ...sheet.chart, xTitle: '' } }, 'x')
    texts.yTitle.placeholder = axisTitle({ ...sheet, chart: { ...sheet.chart, yTitle: '' } }, 'y')
    for (const [key, input] of Object.entries(sizes)) {
      if (document.activeElement !== input) setValue(input, String(sheet.chart[key as keyof typeof sizes]))
    }
    for (const [key, item] of Object.entries(switches)) item.input.checked = sheet.chart[key as SwitchOption]
  }

  return { el, update, trace: trace.show }
}
