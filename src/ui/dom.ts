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
  toast(text: string, tone?: 'info' | 'note' | 'danger'): void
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

// 24 格、1.75 描边的线性图标。
const icons = {
  paste: 'M9 3.75h6v3H9zM9 5.25H6.5A1.5 1.5 0 0 0 5 6.75v12A1.5 1.5 0 0 0 6.5 20.25h11a1.5 1.5 0 0 0 1.5-1.5v-12a1.5 1.5 0 0 0-1.5-1.5H15M9 12h6M9 15.5h4',
  undo: 'M8 5.5 4 9.5l4 4M4 9.5h9.5a5 5 0 0 1 0 10H11',
  redo: 'm16 5.5 4 4-4 4M20 9.5h-9.5a5 5 0 0 0 0 10H13',
  copy: 'M9.5 9.5h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1zM15.5 9.5v-4a1 1 0 0 0-1-1h-9a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h4',
  download: 'M12 4.25v10.5m-4.25-4.25L12 14.75l4.25-4.25M5 19.5h14',
  upload: 'M12 15.25V4.75M7.75 9 12 4.75 16.25 9M5 19.5h14',
  sliders: 'M4 7h9m5 0h2M4 17h2m5 0h9M15.5 4.5v5M8.5 14.5v5',
  columns: 'M4.5 5.5h15v13h-15zM9.5 5.5v13M14.5 5.5v13',
  exclude: 'M4 4l16 16M10 5.7a9 9 0 0 1 2-.2c5 0 8 4.2 9 6.5a13 13 0 0 1-2.6 3.7M6.3 7.7A13.5 13.5 0 0 0 3 12c1 2.3 4 6.5 9 6.5a9.3 9.3 0 0 0 4.2-1M10 10a2.9 2.9 0 0 0 4 4',
  restore: 'M5 12a7 7 0 1 0 2.3-5.2M5 4.5v4h4',
  remove: 'm7 7 10 10m0-10L7 17',
  plus: 'M12 5.5v13M5.5 12h13',
  chevron: 'm7 10 5 5 5-5',
  check: 'm5 12.5 4.5 4.5L19 7.5',
  alert: 'M12 4.25 3.25 19.25h17.5zM12 10v4.25m0 2.4v.15',
  stop: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17M12 8v4.75m0 3v.15',
  lock: 'M6.5 11h11a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  panel: 'M4.5 5h15a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM9.75 5v14',
  help: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17M9.7 9.5a2.4 2.4 0 1 1 3.5 2.2c-.8.4-1.2.9-1.2 1.8m0 2.7v.15',
  arrow: 'M5 12h13m-4.5-4.5L18 12l-4.5 4.5',
  move: 'M12 3.5v17M3.5 12h17m-11-6 2.5-2.5L14.5 6m-5 12 2.5 2.5 2.5-2.5M6 9.5 3.5 12 6 14.5m12-5 2.5 2.5-2.5 2.5',
  table: 'M4.5 5.5h15v13h-15zM4.5 10h15M4.5 14.25h15M9.5 10v8.5',
  steps: 'M5 7h14M5 12h10M5 17h12',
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

/** 按钮旁的浮层，放在最上层，不会被滚动区域裁掉。点外面、按 Esc 由浏览器关闭。 */
export function menu(trigger: HTMLButtonElement, panel: HTMLElement): HTMLElement {
  panel.popover = 'auto'
  panel.classList.add('menu-panel')
  trigger.popoverTargetElement = panel
  trigger.setAttribute('aria-expanded', 'false')

  // 下方放得下就放下方，否则放上方；两边都不够时贴着窗口边缘，面板自己滚动。
  function place() {
    const gap = 8
    const edge = 16
    const anchor = trigger.getBoundingClientRect()
    const { width, height } = panel.getBoundingClientRect()
    const below = anchor.bottom + gap
    const top = below + height <= innerHeight - edge ? below : anchor.top - gap - height
    panel.style.top = `${Math.max(edge, Math.min(top, innerHeight - edge - height))}px`
    panel.style.left = `${Math.max(edge, Math.min(anchor.right - width, innerWidth - edge - width))}px`
  }
  // 位置要等面板显示后才能量，先隐着，避免闪一下。
  panel.addEventListener('beforetoggle', event => {
    if (event.newState === 'open') panel.style.visibility = 'hidden'
  })
  panel.addEventListener('toggle', event => {
    const open = event.newState === 'open'
    trigger.setAttribute('aria-expanded', String(open))
    if (open) place()
    panel.style.visibility = ''
  })
  panel.addEventListener('click', event => {
    if (event.target instanceof Element && event.target.closest('[data-close]')) panel.hidePopover()
  })
  return h('div', { class: 'menu' }, trigger, panel)
}

export function field(label: string, input: HTMLElement, className = 'field'): HTMLLabelElement {
  return h('label', { class: className }, h('span', { class: 'field-label' }, label), input)
}

export function checkbox(label: string, onChange: (checked: boolean) => void): { el: HTMLLabelElement; input: HTMLInputElement } {
  const input = h('input', { type: 'checkbox', onChange: () => onChange(input.checked) })
  return { el: h('label', { class: 'check' }, input, h('span', {}, label)), input }
}

export interface Toggle {
  el: HTMLLabelElement
  input: HTMLInputElement
  note: HTMLElement
}

/** 开关，名称下面带一行说明。 */
export function toggle(label: string, note: string, onChange: (checked: boolean) => void): Toggle {
  const input = h('input', { type: 'checkbox', role: 'switch', class: 'switch', onChange: () => onChange(input.checked) })
  const small = h('small', {}, note)
  return { el: h('label', { class: 'toggle' }, h('span', {}, label, small), input), input, note: small }
}
