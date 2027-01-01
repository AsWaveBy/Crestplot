// 对话框：粘贴、列预览、恢复、清除、使用说明。关闭后焦点回到打开它的按钮。
import type { BackupPreview, ColumnRole, PasteChoice, PastePlan } from '../contracts.ts'
import { planPaste } from '../data/columns.ts'
import { lang } from '../i18n/core.ts'
import { pasteQuestionText } from '../i18n/findings.ts'
import { ui } from '../i18n/ui.ts'
import { button, checkbox, h, icon } from './dom.ts'

/** 打开后返回关闭函数。同一时间只开一个。 */
function openDialog(title: string, body: (Node | string)[], buttons: HTMLElement[], className = ''): () => void {
  const t = ui()
  document.querySelector('dialog.dialog')?.remove()
  const opener = document.activeElement
  const dialog = h('dialog', { class: `dialog ${className}`.trim(), 'aria-labelledby': 'dialog-title' },
    h('div', { class: 'dialog-head' },
      h('h2', { id: 'dialog-title' }, title),
      button(t.close, () => dialog.close(), { icon: 'remove', class: 'btn quiet', iconOnly: true })),
    h('div', { class: 'dialog-body' }, ...body),
    h('div', { class: 'dialog-actions' }, ...buttons))
  dialog.addEventListener('close', () => {
    dialog.remove()
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
  })
  document.body.append(dialog)
  dialog.showModal()
  return () => dialog.close()
}

export function pasteDialog(replacesPersonal: boolean, use: (text: string) => string | null, blank: () => void): void {
  const t = ui()
  const error = h('p', { class: 'bad', role: 'alert', hidden: true })
  const area = h('textarea', {
    class: 'input paste-area', rows: 8, 'aria-label': t.pasteArea, placeholder: t.pasteExample, spellcheck: 'false',
    onPaste: () => { setTimeout(submit) },
  })
  function submit() {
    const problem = use(area.value)
    if (problem === null) return
    error.replaceChildren(icon('stop'), h('span', {}, problem))
    error.hidden = false
  }
  openDialog(t.pasteTitle, [
    h('p', {}, t.pasteBody),
    area,
    error,
    ...(replacesPersonal ? [h('p', { class: 'note' }, t.pasteReplaces)] : []),
  ], [
    button(t.pasteBlank, blank, { class: 'btn quiet' }),
    button(t.cancel, () => closeDialog(), { class: 'btn secondary' }),
    button(t.pasteUse, submit, { class: 'btn primary' }),
  ])
  area.focus()
}

export function previewDialog(initial: PastePlan, use: (plan: PastePlan, choice: PasteChoice) => void): void {
  const t = ui()
  let plan = initial
  let roles = plan.columns.map(column => column.role)
  const questions = h('ul', { class: 'questions' })
  const host = h('div', { class: 'table-scroll' })
  const need = h('p', { class: 'bad' }, icon('stop'), h('span', {}, t.previewNeed))
  const header = checkbox(t.previewHeader, checked => {
    plan = planPaste(initial.grid, checked)
    roles = plan.columns.map(column => column.role)
    render()
  })
  const comma = checkbox(t.previewComma, () => {})
  comma.input.checked = initial.decimalComma
  comma.el.hidden = !initial.questions.includes('decimal-comma')
  const confirm = button(t.previewUse, () =>
    use(plan, { hasHeader: header.input.checked, roles, decimalComma: comma.input.checked }), { class: 'btn primary' })

  function render() {
    header.input.checked = plan.hasHeader
    questions.replaceChildren(...plan.questions.map(question => h('li', {}, icon('alert'), h('span', {}, pasteQuestionText(question)))))
    const cells = plan.columns.map((column, i) => {
      const name = column.header || t.columnN(i + 1)
      const select = h('select', {
        class: 'input', 'aria-label': t.roleOf(name),
        onChange: () => {
          roles[i] = select.value as ColumnRole
          if (roles[i] === 'x') roles = roles.map((role, k) => k !== i && role === 'x' ? 'y' : role)
          render()
          host.querySelectorAll('select')[i]?.focus()
        },
      }, h('option', { value: 'x' }, t.roleX), h('option', { value: 'y' }, t.roleY), h('option', { value: 'ignore' }, t.roleIgnore))
      select.value = roles[i]
      return h('tr', {}, h('th', { scope: 'row' }, name), h('td', {}, select),
        h('td', { class: 'examples' }, column.examples.join('  ')))
    })
    host.replaceChildren(h('table', { class: 'preview' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, t.previewColumn), h('th', { scope: 'col' }, t.previewRole), h('th', { scope: 'col' }, t.previewExample))),
      h('tbody', {}, ...cells)))
    const ready = roles.filter(role => role === 'x').length === 1 && roles.includes('y')
    need.hidden = ready
    confirm.disabled = !ready
  }
  render()
  openDialog(t.previewTitle, [questions, host, need, header.el, comma.el],
    [button(t.cancel, () => closeDialog(), { class: 'btn secondary' }), confirm], 'wide')
}

export function closeDialog(): void {
  document.querySelector<HTMLDialogElement>('dialog.dialog')?.close()
}

export function restoreDialog(preview: BackupPreview, use: () => void): void {
  const t = ui()
  const date = new Date(preview.createdAt)
  const when = Number.isNaN(date.getTime()) ? '—'
    : date.toLocaleString(lang() === 'zh' ? 'zh-CN' : 'en', { dateStyle: 'medium', timeStyle: 'short' })
  openDialog(t.restoreTitle, [h('p', {}, t.restoreBody(when, preview.sheet.standards.rows.length, preview.sheet.unknowns.length))], [
    button(t.cancel, closeDialog, { class: 'btn secondary' }),
    button(t.restoreUse, use, { class: 'btn primary' }),
  ])
}

export function clearDialog(backup: () => void, clear: () => void): void {
  const t = ui()
  openDialog(t.clearTitle, [h('p', {}, t.clearBody)], [
    button(t.backup, backup, { icon: 'download', class: 'btn quiet' }),
    button(t.cancel, closeDialog, { class: 'btn secondary' }),
    button(t.clearUse, clear, { class: 'btn danger' }),
  ])
}

export function helpDialog(): void {
  const t = ui()
  openDialog(t.helpTitle, [
    h('ol', { class: 'help-list' }, ...t.helpItems.split('\n').map(item => h('li', {}, item))),
    h('p', { class: 'note' }, t.helpMethod),
    h('p', { class: 'note' }, t.helpStorage),
  ], [button(t.close, closeDialog, { class: 'btn primary' })], 'wide')
}
