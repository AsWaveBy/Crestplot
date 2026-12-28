// 建元素、图标、菜单和提示条的小工具。用户输入只通过 textContent 和 value 进入页面。
import type { Analysis, CellRef, ChartImage, Sheet, StepsText } from '../contracts.ts'

/** 每次重绘传给各组件的状态。 */
export interface View {
  sheet: Sheet
  analysis: Analysis
  chart: ChartImage | null
  steps: StepsText | null
  canUndo: boolean
  canRedo: boolean
  /** 正在看示例，而本机有个人数据 */
  canReturn: boolean
}

export interface Actions {
  /** key 相同的连续输入合并成一步撤销 */
  edit(next: Sheet, key?: string): void
  undo(): void
  redo(): void
  openPaste(): void
  /** 焦点在标准样单元格里的多格粘贴 */
  pasteStandard(text: string, row: number, col: number): boolean
  pasteUnknown(text: string, row: number, field: 'name' | 'reading' | 'factor' | 'answer'): boolean
  showSample(): void
  returnToMine(): void
  jump(ref: CellRef): void
  toast(text: string, tone?: 'info' | 'danger'): void
}

export interface Component {
  el: HTMLElement
  update(view: View): void
}

type Child = Node | string | null | undefined | false
type Props = Record<string, unknown> & { class?: string }

/** on 开头的函数是事件，true/false 是开关属性，其余写成属性。 */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue
    if (typeof value === 'function') node.addEventListener(name.slice(2).toLowerCase(), value as EventListener)
    else node.setAttribute(name, value === true ? '' : String(value))
  }
  node.append(...children.filter((child): child is Node | string => child !== null && child !== undefined && child !== false && child !== ''))
  return node
}

// 24 格、1.75 描边的同一套图标。
const icons = {
  paste: 'M9 4h6v3H9zM9 5.5H6.5v14h11v-14H15M9 12h6M9 15.5h4',
  undo: 'M8 5 4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3',
  redo: 'm16 5 4 4-4 4M20 9H10a5 5 0 0 0 0 10h3',
  copy: 'M9 9h10v11H9zM15 9V4H5v11h4',
  download: 'M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 19.5h14',
  upload: 'M12 15.5V4.5M7.5 9 12 4.5 16.5 9M5 19.5h14',
  sliders: 'M4 7h9m5 0h2M4 17h2m5 0h9M15.5 4.5v5M8.500 14.500v5',
  exclude: 'M4 4l16 16M10 5.700a9 9 0 0 1 2-.2c5 0 8 4.200 9 6.500a13 13 0 0 1-2.600 3.700M6.300 7.700A13.500 13.500 0 0 0 3 12c1 2.300 4 6.500 9 6.500a9.300 9.300 0 0 0 4.200-1M10 10a2.900 2.900 0 0 0 4 4',
  restore: 'M5 12a7 7 0 1 0 2.300-5.200M5 4.500v4h4',
  remove: 'm6.500 6.500 11 11m0-11-11 11',
  plus: 'M12 5v14M5 12h14',
  chevron: 'm7 10 5 5 5-5',
  check: 'm5 12.500 4.500 4.500L19 7.500',
  alert: 'M12 4 3 19.500h18zM12 10v4.500m0 2.300v.2',
  stop: 'M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17M12 8v5m0 3v.2',
  lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3',
  panel: 'M4 5h16v14H4zM10 5v14',
  help: 'M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17M9.700 9.500a2.400 2.400 0 1 1 3.500 2.200c-.8.4-1.200.9-1.200 1.800m0 2.700v.2',
  arrow: 'M5 12h13m-5-5 5 5-5 5',
} as const

export type IconName = keyof typeof icons

export function icon(name: IconName): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('class', 'icon')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  path.setAttribute('d', icons[name])
  svg.append(path)
  return svg
}

export function button(label: string, onClick: () => void, options: { icon?: IconName; class?: string; iconOnly?: boolean; disabled?: boolean } = {}): HTMLButtonElement {
  return h('button', {
    type: 'button',
    class: [options.class ?? 'btn', options.iconOnly && 'icon-only'].filter(Boolean).join(' '),
    'aria-label': options.iconOnly ? label : undefined,
    title: options.iconOnly ? label : undefined,
    disabled: options.disabled,
    onClick,
  }, options.icon && icon(options.icon), !options.iconOnly && h('span', {}, label))
}

/** 只在内容不同时写入，避免打断光标和输入法。 */
export function setValue(input: HTMLInputElement | HTMLSelectElement | null, value: string): void {
  if (input && input.value !== value) input.value = value
}

export function refKey(ref: CellRef): string {
  return ref.table === 'standard'
    ? `s:${ref.row}:${ref.column}`
    : `u:${ref.row}:${ref.field}:${ref.field === 'reading' ? ref.index ?? 0 : 0}`
}

export function findCell(ref: CellRef): HTMLInputElement | null {
  return document.querySelector(`input[data-ref="${CSS.escape(refKey(ref))}"]`)
}

/** 重建表格后把焦点和光标放回原来的格子。 */
export function keepFocus(root: HTMLElement, rebuild: () => void): void {
  const active = document.activeElement
  const key = active instanceof HTMLElement && root.contains(active) ? active.dataset.ref ?? active.dataset.focus : undefined
  const range = active instanceof HTMLInputElement && active.type === 'text' ? [active.selectionStart, active.selectionEnd] : null
  rebuild()
  if (!key) return
  const next = root.querySelector<HTMLElement>(`[data-ref="${CSS.escape(key)}"], [data-focus="${CSS.escape(key)}"]`)
  next?.focus({ preventScroll: true })
  if (range && next instanceof HTMLInputElement) next.setSelectionRange(range[0], range[1])
}

/** 回车和上下键在同一列里移动，和电子表格一样。 */
export function moveInColumn(event: KeyboardEvent): void {
  const input = event.target
  if (!(input instanceof HTMLInputElement) || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return
  const step = event.key === 'ArrowDown' || (event.key === 'Enter' && !event.shiftKey) ? 1
    : event.key === 'ArrowUp' || event.key === 'Enter' ? -1 : 0
  if (!step) return
  const cell = input.closest('td')
  const body = cell?.closest('tbody')
  if (!cell || !body) return
  const column = [...cell.parentElement!.children].indexOf(cell)
  const rows = [...body.querySelectorAll<HTMLTableRowElement>('tr[data-row]')]
  const next = rows[rows.indexOf(cell.parentElement as HTMLTableRowElement) + step]?.children[column]?.querySelector('input')
  if (!next) return
  event.preventDefault()
  next.focus()
  next.select()
}

/** 按钮下方的浮层。点外面、按 Esc 都会关闭。 */
export function menu(trigger: HTMLButtonElement, panel: HTMLElement): HTMLElement {
  panel.hidden = true
  panel.classList.add('menu-panel')
  trigger.setAttribute('aria-expanded', 'false')
  const wrap = h('div', { class: 'menu' }, trigger, panel)
  function close(focus = false) {
    if (panel.hidden) return
    panel.hidden = true
    trigger.setAttribute('aria-expanded', 'false')
    document.removeEventListener('pointerdown', outside)
    if (focus) trigger.focus()
  }
  function outside(event: Event) {
    if (!wrap.isConnected) document.removeEventListener('pointerdown', outside)
    else if (!wrap.contains(event.target as Node)) close()
  }
  trigger.addEventListener('click', () => {
    if (!panel.hidden) return close()
    panel.hidden = false
    trigger.setAttribute('aria-expanded', 'true')
    document.addEventListener('pointerdown', outside)
  })
  wrap.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !panel.hidden) {
      event.stopPropagation()
      close(true)
    }
  })
  panel.addEventListener('click', event => {
    if (event.target instanceof Element && event.target.closest('[data-close]')) close(true)
  })
  return wrap
}

export function field(label: string, input: HTMLElement, className = 'field'): HTMLLabelElement {
  return h('label', { class: className }, h('span', { class: 'field-label' }, label), input)
}

export function checkbox(label: string, onChange: (checked: boolean) => void): { el: HTMLLabelElement; input: HTMLInputElement } {
  const input = h('input', { type: 'checkbox', onChange: () => onChange(input.checked) })
  return { el: h('label', { class: 'check' }, input, h('span', {}, label)), input }
}
