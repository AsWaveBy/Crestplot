import type { Analysis, CellRef, Lang, PasteChoice, PastePlan, SaveState, Sheet } from './contracts.ts'
import { planPaste } from './data/columns.ts'
import { History } from './data/history.ts'
import { readGrid } from './data/parse.ts'
import { emptySheet, isBlank, pasteStandardCells, pasteUnknownCells, sheetFromPaste } from './data/sheet.ts'
import { download } from './export/files.ts'
import { calculationSteps } from './export/steps.ts'
import { lang, onLang, setLang } from './i18n/core.ts'
import { initLang } from './i18n/dom.ts'
import { ui } from './i18n/ui.ts'
import logo from './logo.svg'
import { analyze } from './math/analyze.ts'
import { startOffline } from './offline.ts'
import { buildChart } from './render/chart.ts'
import { ironSample } from './samples/iron.ts'
import { Autosave } from './storage/autosave.ts'
import { decodeBackup, encodeBackup } from './storage/backup.ts'
import { loadDraft } from './storage/draft.ts'
import { createCanvas, type Canvas } from './ui/canvas.ts'
import { clearDialog, closeDialog, helpDialog, pasteDialog, previewDialog, restoreDialog } from './ui/dialogs.ts'
import { button, findCell, h, icon, type Actions, type Component, type View } from './ui/dom.ts'
import { createResults } from './ui/results.ts'
import { createSave, type Save } from './ui/save.ts'
import { createStandards } from './ui/standards.ts'
import { createUnknowns, type Unknowns } from './ui/unknowns.ts'

initLang()

// 示例和个人数据各有自己的撤销记录。看示例时 mine 留在内存里，不会被示例的改动覆盖。
let sampleHistory = new History(ironSample())
let sampleTouched = false
let mine: History | null = null
let viewing: 'sample' | 'mine' = 'sample'
let saveState: SaveState = { state: 'idle' }
let autosave = new Autosave(0, onSave)
let offlineText = () => ''
let offlineRetry: (() => void) | undefined
let offlineUpdate: (() => void) | undefined

const root = document.querySelector<HTMLElement>('#app')!
const toasts = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' })
document.body.append(toasts)

let app: HTMLElement
let undoButton: HTMLButtonElement
let redoButton: HTMLButtonElement
let save: Save
let canvas: Canvas
let unknowns: Unknowns
let parts: Component[] = []
let source: { update(view: View): void }
/** 重绘后把追踪的高亮补回去 */
let relink = () => {}
let tab: 'data' | 'chart' = 'chart'
let side: 'open' | 'closed' = 'open'

function history(): History {
  return viewing === 'mine' && mine ? mine : sampleHistory
}

function onSave(state: SaveState) {
  saveState = state
  save?.save(state, viewing === 'sample')
}

// ---------- 状态变化 ----------

function commit(next: Sheet, key?: string) {
  const current = history()
  if (next === current.current) return
  current.push(next, key)
  if (viewing === 'mine') autosave.schedule(next)
  else if (!sampleTouched) {
    sampleTouched = true
    toast(ui().sampleNote, 'note')
  }
  render()
}

/** 整表替换成个人数据。原来的个人数据可以撤销回来。 */
function replaceMine(next: Sheet) {
  if (mine) mine.push(next)
  else mine = new History(next)
  viewing = 'mine'
  autosave.schedule(next)
  render()
}

function step(kind: 'undo' | 'redo') {
  const next = history()[kind]()
  if (!next) return
  if (viewing === 'mine') autosave.schedule(next)
  render()
}

function usePlan(plan: PastePlan, choice: PasteChoice) {
  closeDialog()
  replaceMine(sheetFromPaste(plan, choice, mine?.current ?? sampleHistory.current))
  setTab('chart')
  toast(ui().replaced)
}

/** 返回 null 表示已处理，否则是给用户看的原因。 */
function replaceFromText(text: string): string | null {
  const grid = readGrid(text)
  if (!grid) return ui().pasteNothing
  const plan = planPaste(grid)
  if (plan.questions.length) previewDialog(plan, usePlan)
  else usePlan(plan, { hasHeader: plan.hasHeader, roles: plan.columns.map(column => column.role), decimalComma: plan.decimalComma })
  return null
}

/** 单元格里的粘贴。一格内容交给浏览器原生处理，返回 false。 */
function pasteCells(text: string, apply: (grid: string[][]) => Sheet, whole = false): boolean {
  const grid = readGrid(text)
  if (!grid || (grid.length === 1 && grid[0].length === 1)) return false
  if (viewing === 'sample' || whole) replaceFromText(text)
  else commit(apply(grid))
  return true
}

function toast(text: string, tone: 'info' | 'note' | 'danger' = 'info') {
  const item = h('p', { class: `toast ${tone}` }, icon(tone === 'danger' ? 'stop' : tone === 'note' ? 'alert' : 'check'), h('span', {}, text))
  toasts.replaceChildren(item)
  setTimeout(() => item.remove(), tone === 'danger' ? 8000 : 5000)
}

function jump(ref: CellRef) {
  setTab('data')
  setSide('open')
  if (ref.table === 'unknown' && (ref.field !== 'reading' || ref.index)) unknowns.reveal(ref.row, ref.field)
  const input = findCell(ref)
  input?.scrollIntoView({ block: 'center' })
  input?.focus({ preventScroll: true })
  input?.select()
}

/** 从空白表开始，焦点放到第一格。 */
function startBlank() {
  closeDialog()
  replaceMine(emptySheet())
  setTab('data')
  setSide('open')
  document.querySelector<HTMLInputElement>('.side .cell')?.focus()
}

function skipTo(place: 'unknowns' | 'results') {
  setTab(place === 'unknowns' ? 'data' : 'chart')
  if (place === 'unknowns') setSide('open')
  const target = place === 'unknowns' ? '.unknown-grid input' : '#results-title'
  app.querySelector<HTMLElement>(target)?.focus()
}

const actions: Actions = {
  edit: commit,
  undo: () => step('undo'),
  redo: () => step('redo'),
  openPaste() {
    pasteDialog(!!mine, replaceFromText, startBlank)
  },
  pasteStandard: (text, row, col) => pasteCells(text, grid => pasteStandardCells(history().current, row, col, grid), isBlank(history().current)),
  pasteUnknown: (text, row, field) => pasteCells(text, grid => pasteUnknownCells(history().current, row, field, grid)),
  showSample() {
    viewing = 'sample'
    render()
    onSave(saveState)
  },
  returnToMine() {
    viewing = 'mine'
    render()
    onSave(saveState)
  },
  jump,
  toast,
}

// ---------- 备份和草稿 ----------

async function backup() {
  try {
    const day = new Date()
    const stamp = [day.getFullYear(), day.getMonth() + 1, day.getDate()].map(n => String(n).padStart(2, '0')).join('-')
    download(await encodeBackup(history().current), `crestplot-${stamp}.crestplot`)
    toast(ui().backupDone)
  } catch {
    toast(ui().backupFailed, 'danger')
  }
}

async function restore(file: File) {
  try {
    const preview = await decodeBackup(file)
    restoreDialog(preview, () => {
      closeDialog()
      replaceMine(preview.sheet)
      toast(ui().restored)
    })
  } catch (error) {
    toast(error instanceof Error && error.name === 'BackupError' ? error.message : ui().backupUnreadable, 'danger')
  }
}

function clearDraft() {
  clearDialog(() => void backup(), () => {
    closeDialog()
    autosave.clear().then(() => {
      mine = null
      viewing = 'sample'
      saveState = { state: 'idle' }
      render()
      onSave(saveState)
      toast(ui().cleared)
    }, () => toast(ui().clearFailed, 'danger'))
  })
}

function takeTheirs() {
  const theirs = autosave.takeTheirs()
  if (theirs) {
    if (mine) mine.push(theirs)
    else mine = new History(theirs)
    viewing = 'mine'
  } else {
    mine = null
    viewing = 'sample'
  }
  render()
  onSave(autosave.state)
}

// ---------- 页面 ----------

function setTab(next: 'data' | 'chart') {
  tab = next
  app.dataset.tab = next
  for (const item of app.querySelectorAll('.tabs [data-value]')) {
    item.setAttribute('aria-pressed', String(item.getAttribute('data-value') === next))
  }
}

function setSide(next: 'open' | 'closed') {
  side = next
  app.dataset.side = next
  const toggle = app.querySelector<HTMLButtonElement>('.side-toggle')
  const label = next === 'open' ? ui().hideSide : ui().showSide
  toggle?.setAttribute('aria-label', label)
  toggle?.setAttribute('title', label)
  toggle?.setAttribute('aria-expanded', String(next === 'open'))
}

/** 左栏顶部：看示例时说明这是什么、怎么换成自己的数据；有个人数据后只留一行。 */
function createSource() {
  const t = ui()
  const el = h('div', { class: 'source' })
  let shown = ''
  const replace = button(t.replaceData, actions.openPaste, { icon: 'paste', class: 'btn secondary' })
  return {
    el,
    update(view: View) {
      const state = view.sheet.kind === 'personal' ? 'mine' : view.canReturn ? 'sample-return' : 'sample'
      replace.hidden = state === 'mine' && isBlank(view.sheet)
      if (state === shown) return
      shown = state
      el.className = `source is-${state}`
      if (state === 'mine') {
        el.replaceChildren(h('h1', {}, t.mineTitle), h('div', { class: 'source-actions' },
          button(t.viewSample, actions.showSample, { class: 'btn quiet' }),
          replace))
      } else if (state === 'sample-return') {
        el.replaceChildren(h('h1', {}, t.sampleTitle), h('p', {}, t.sampleReturn), h('div', { class: 'source-actions' },
          button(t.backToMine, actions.returnToMine, { class: 'btn primary' })))
      } else {
        el.replaceChildren(h('h1', {}, t.headline), h('p', {}, t.sampleIntro, h('span', { class: 'keyboard-only' }, t.sampleIntroPaste)), h('div', { class: 'source-actions' },
          button(t.pasteMine, actions.openPaste, { icon: 'paste', class: 'btn primary' }),
          button(t.startBlank, startBlank, { class: 'btn quiet' })))
      }
    },
  }
}

/** 指着或正在编辑样品、标准样的某一行时，图上追踪它，左右两边的对应行一起亮起来。 */
function followPointer() {
  let hovered: string | null = null
  let focused: string | null = null
  const linkOf = (target: EventTarget | null) =>
    target instanceof Element ? target.closest<HTMLElement>('[data-link]')?.dataset.link ?? null : null
  function show() {
    const link = hovered ?? focused
    canvas.trace(link)
    for (const item of app.querySelectorAll<HTMLElement>('[data-link]')) item.classList.toggle('is-linked', item.dataset.link === link)
  }
  relink = show
  app.addEventListener('pointerover', event => {
    if (event.pointerType === 'touch') return
    hovered = linkOf(event.target)
    show()
  })
  app.addEventListener('pointerleave', () => { hovered = null; show() })
  app.addEventListener('focusin', event => { focused = linkOf(event.target); show() })
  app.addEventListener('focusout', () => { focused = null; show() })
}

/** 切换语言时整页重建。数据都在 history 里，不会丢。 */
function build() {
  const t = ui()
  document.title = t.title
  const focus = document.activeElement instanceof HTMLElement ? document.activeElement.dataset.focus : undefined
  const sourceBar = createSource()
  source = sourceBar
  unknowns = createUnknowns(actions)
  canvas = createCanvas(actions)
  const standards = createStandards(actions)
  const results = createResults(actions, () => {
    setTab('data')
    setSide('open')
    app.querySelector<HTMLInputElement>('[data-focus="xUnit"]')?.focus()
  }, rowId => {
    setTab('data')
    setSide('open')
    unknowns.revealCurve(rowId)
  })
  parts = [standards, unknowns, results, canvas]
  save = createSave({
    retrySave: () => autosave.retry(),
    takeTheirs,
    keepMine: () => void autosave.keepMine(),
    backup: () => void backup(),
    restore: file => void restore(file),
    clear: clearDraft,
  })
  undoButton = button(t.undo, actions.undo, { icon: 'undo', class: 'btn quiet', iconOnly: true })
  redoButton = button(t.redo, actions.redo, { icon: 'redo', class: 'btn quiet', iconOnly: true })

  const other: Lang = lang() === 'zh' ? 'en' : 'zh'
  const language = h('button', {
    type: 'button', class: 'btn quiet', 'data-focus': 'lang', 'aria-label': t.switchLang, title: t.switchLang, onClick: () => setLang(other),
  }, h('span', { lang: other === 'zh' ? 'zh-CN' : 'en' }, other === 'zh' ? '中文' : 'EN'))

  app = h('div', { class: 'app' },
    h('nav', { class: 'skip', 'aria-label': t.skipLabel },
      button(t.skipUnknowns, () => skipTo('unknowns'), { class: 'btn primary' }),
      button(t.skipResults, () => skipTo('results'), { class: 'btn primary' })),
    h('header', { class: 'topbar' },
      h('div', { class: 'brand' },
        h('img', { src: logo, alt: '', width: 32, height: 32 }),
        h('span', { class: 'brand-name' }, 'Crestplot'),
        h('small', {}, t.beta)),
      h('div', { class: 'topbar-tools' },
        button('', () => setSide(side === 'open' ? 'closed' : 'open'), { icon: 'panel', class: 'btn quiet side-toggle', iconOnly: true }),
        undoButton, redoButton),
      h('div', { class: 'topbar-tools is-end' },
        save.el,
        h('button', { type: 'button', class: 'btn quiet help', 'aria-label': t.help, onClick: helpDialog }, icon('help'), h('span', {}, t.help)),
        language)),
    save.notice,
    sourceBar.el,
    h('nav', { class: 'tabs', 'aria-label': t.tabsLabel }, ...(['data', 'chart'] as const).map(value =>
      h('button', { type: 'button', 'data-value': value, onClick: () => setTab(value) }, value === 'data' ? t.tabData : t.tabChart))),
    h('aside', { class: 'side', 'aria-label': t.sideLabel }, standards.el, unknowns.el,
      h('p', { class: 'maker' }, `Crestplot ${__VERSION__} · `,
        h('a', { href: 'https://aswaveby.com/', target: '_blank', rel: 'noopener noreferrer' }, t.maker))),
    h('main', { class: 'desk' }, results.el, canvas.el))
  root.replaceChildren(app)
  followPointer()
  setTab(tab)
  setSide(side)
  render()
  save.save(saveState, viewing === 'sample')
  save.offline(offlineText())
  save.offlineRetry(offlineRetry)
  save.offlineUpdate(offlineUpdate)
  if (focus) app.querySelector<HTMLElement>(`[data-focus="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true })
}

function render() {
  const current = history()
  const sheet = current.current
  const analysis: Analysis = analyze(sheet)
  const view: View = {
    sheet, analysis,
    chart: buildChart(sheet, analysis),
    steps: calculationSteps(sheet, analysis),
    canUndo: current.canUndo,
    canRedo: current.canRedo,
    canReturn: viewing === 'sample' && !!mine,
  }
  undoButton.disabled = !view.canUndo
  redoButton.disabled = !view.canRedo
  source.update(view)
  for (const part of parts) part.update(view)
  relink()
}

// ---------- 全局事件 ----------

function editing(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && !!target.closest('input:not([type="checkbox"]), textarea, select')
}

document.addEventListener('paste', event => {
  if (event.defaultPrevented || editing(event.target) || document.querySelector('dialog[open]')) return
  const text = event.clipboardData?.getData('text/plain') ?? ''
  if (!text.trim()) return
  event.preventDefault()
  if (viewing === 'mine' && !isBlank(history().current)) return toast(ui().selectCellFirst)
  const problem = replaceFromText(text)
  if (problem) toast(problem, 'danger')
})

document.addEventListener('keydown', event => {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || editing(event.target) || document.querySelector('dialog[open]')) return
  const key = event.key.toLowerCase()
  if (key === 'z') step(event.shiftKey ? 'redo' : 'undo')
  else if (key === 'y') step('redo')
  else return
  event.preventDefault()
})

window.addEventListener('beforeunload', event => {
  if (!autosave.pending) return
  void autosave.flush()
  event.preventDefault()
})
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && autosave.pending) void autosave.flush()
})

onLang(() => {
  if (!sampleTouched) sampleHistory = new History(ironSample())
  closeDialog()
  build()
})

// ---------- 启动 ----------

const draft = await Promise.resolve().then(loadDraft).catch(() => ({ state: 'failed' as const }))
if (draft.state === 'ok') {
  mine = new History({ ...draft.record.sheet, kind: 'personal' })
  viewing = 'mine'
  autosave.dispose()
  autosave = new Autosave(draft.record.revision, onSave)
  saveState = { state: 'saved', at: draft.record.savedAt }
}
build()
if (draft.state === 'damaged') toast(ui().draftDamaged, 'danger')
if (draft.state === 'failed') toast(ui().draftFailed, 'danger')

startOffline({
  status(text) {
    offlineText = text
    save.offline(text())
  },
  retry(action) {
    offlineRetry = action
    save.offlineRetry(action)
  },
  update(action) {
    offlineUpdate = action
    save.offlineUpdate(action)
  },
  canRefresh: () => !autosave.pending,
})
