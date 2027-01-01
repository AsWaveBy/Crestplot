// 存档：平时只是顶栏里一个安静的状态按钮，备份、恢复和清除收在它的菜单里。
// 没保存成功、多标签页冲突、有新版本时，才在顶栏下面出现通知条。
import type { SaveState } from '../contracts.ts'
import { ui } from '../i18n/ui.ts'
import { button, h, icon, menu, type IconName } from './dom.ts'

export interface SaveActions {
  retrySave(): void
  takeTheirs(): void
  keepMine(): void
  backup(): void
  restore(file: File): void
  clear(): void
}

export interface Save {
  /** 顶栏里的按钮和菜单 */
  el: HTMLElement
  /** 顶栏下面的通知条 */
  notice: HTMLElement
  save(state: SaveState, viewingSample: boolean): void
  offline(text: string): void
  offlineRetry(action?: () => void): void
  offlineUpdate(action?: () => void): void
}

export function createSave(actions: SaveActions): Save {
  const t = ui()
  let state: SaveState = { state: 'idle' }
  let offlineText = ''
  let refresh: (() => void) | undefined

  const picker = h('input', { type: 'file', accept: '.crestplot', hidden: true, onChange: () => {
    const file = picker.files?.[0]
    picker.value = ''
    if (file) actions.restore(file)
  } })
  const trigger = h('button', { type: 'button', class: 'btn quiet save-trigger' })
  const offlineNote = h('p', { class: 'note' })
  const offlineSlot = h('div', {})

  function item(name: IconName, label: string, onClick: () => void, className = 'menu-item') {
    return h('button', { type: 'button', class: className, 'data-close': true, onClick }, icon(name), h('span', {}, label))
  }

  const panel = h('div', { class: 'save-panel' },
    item('download', t.backup, actions.backup),
    item('upload', t.restore, () => picker.click()),
    item('remove', t.clear, actions.clear, 'menu-item danger'),
    h('div', { class: 'menu-foot' }, h('p', { class: 'note' }, t.storageNote), offlineNote, offlineSlot))
  const notice = h('div', { class: 'notices' })

  function line(tone: string, name: IconName, text: string, ...extra: HTMLElement[]) {
    return h('div', { class: `notice ${tone}`, role: tone === 'info' ? 'status' : 'alert' }, icon(name), h('p', {}, text), ...extra)
  }

  function renderNotice() {
    const lines: HTMLElement[] = []
    if (state.state === 'conflict') {
      lines.push(line('warn', 'alert', t.conflict,
        button(t.takeTheirs, actions.takeTheirs, { class: 'btn small' }),
        button(t.keepMine, actions.keepMine, { class: 'btn small' })))
    }
    if (state.state === 'unsaved') {
      lines.push(line('danger', 'stop', state.reason === 'quota' ? t.unsavedQuota : t.unsavedFailed,
        button(t.backup, actions.backup, { class: 'btn small' }),
        button(t.retry, actions.retrySave, { class: 'btn small' })))
    }
    if (refresh) lines.push(line('info', 'download', offlineText, button(t.refreshNow, refresh, { class: 'btn small' })))
    notice.replaceChildren(...lines)
    notice.hidden = !lines.length
  }

  return {
    el: h('div', { class: 'save' }, menu(trigger, panel), picker),
    notice,
    save(next, viewingSample) {
      state = next
      const [name, text]: [IconName, string] = next.state === 'conflict' || next.state === 'unsaved' ? ['alert', t.notSaved]
        : viewingSample || next.state === 'idle' ? ['lock', t.saveIdle]
          : next.state === 'saving' ? ['download', t.saving] : ['check', t.saved]
      trigger.replaceChildren(icon(name), h('span', {}, text))
      trigger.setAttribute('aria-label', `${t.archive}: ${text}`)
      trigger.title = t.archive
      trigger.classList.toggle('is-bad', name === 'alert')
      renderNotice()
    },
    offline(text) {
      offlineText = text
      offlineNote.textContent = text
      offlineNote.hidden = !text
      renderNotice()
    },
    offlineRetry(action) {
      offlineSlot.replaceChildren(...(action ? [button(t.prepareAgain, action, { class: 'btn small' })] : []))
    },
    offlineUpdate(action) {
      refresh = action
      renderNotice()
    },
  }
}
