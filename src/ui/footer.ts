// 左栏底部：保存状态、语言、备份恢复、离线状态。
import type { Lang, SaveState } from '../contracts.ts'
import { lang, setLang } from '../i18n/core.ts'
import { ui } from '../i18n/ui.ts'
import { button, h, icon, type IconName } from './dom.ts'

export interface FooterActions {
  retrySave(): void
  takeTheirs(): void
  keepMine(): void
  backup(): void
  restore(file: File): void
  clear(): void
  help(): void
}

export interface Footer {
  el: HTMLElement
  save(state: SaveState, viewingSample: boolean): void
  offline(text: string): void
  offlineRetry(action?: () => void): void
  offlineUpdate(action?: () => void): void
}

export function createFooter(actions: FooterActions): Footer {
  const t = ui()
  const status = h('div', { class: 'save-state', role: 'status' })
  const picker = h('input', { type: 'file', accept: '.crestplot', hidden: true, onChange: () => {
    const file = picker.files?.[0]
    // 清空后，连续两次选同一个文件也会触发。
    picker.value = ''
    if (file) actions.restore(file)
  } })
  const languages = h('div', { class: 'segmented', role: 'group', 'aria-label': t.language },
    ...(['zh', 'en'] as Lang[]).map(code =>
      h('button', { type: 'button', lang: code === 'zh' ? 'zh-CN' : 'en', 'data-focus': `lang:${code}`, 'aria-pressed': String(lang() === code), onClick: () => setLang(code) },
        code === 'zh' ? '中文' : 'EN')))
  const offlineText = h('p', { class: 'note' })
  const offlineSlot = h('div', { class: 'row-actions' })
  let retry: HTMLElement | undefined
  let refresh: HTMLElement | undefined

  const el = h('footer', { class: 'side-foot', 'aria-label': t.footer },
    h('div', { class: 'foot-row' }, status, languages),
    h('div', { class: 'foot-actions' },
      button(t.backup, actions.backup, { icon: 'download', class: 'btn text' }),
      button(t.restore, () => picker.click(), { icon: 'upload', class: 'btn text' }),
      button(t.clear, actions.clear, { icon: 'remove', class: 'btn text' }),
      button(t.help, actions.help, { icon: 'help', class: 'btn text' }), picker),
    offlineText, offlineSlot,
    h('p', { class: 'note maker' }, `Crestplot ${__VERSION__} · `,
      h('a', { href: 'https://aswaveby.com/', target: '_blank', rel: 'noopener noreferrer' }, t.maker)))

  function line(name: IconName, text: string, tone: string, ...extra: HTMLElement[]) {
    status.className = `save-state ${tone}`
    status.replaceChildren(icon(name), h('span', {}, text), ...extra)
  }

  return {
    el,
    save(state, viewingSample) {
      if (state.state === 'conflict') {
        return line('alert', t.conflict, 'warn',
          button(t.takeTheirs, actions.takeTheirs, { class: 'btn small' }), button(t.keepMine, actions.keepMine, { class: 'btn small' }))
      }
      if (state.state === 'unsaved') {
        return line('stop', state.reason === 'quota' ? t.unsavedQuota : t.unsavedFailed, 'danger',
          button(t.retry, actions.retrySave, { class: 'btn small' }))
      }
      if (viewingSample) return line('lock', t.saveSample, '')
      if (state.state === 'saving') return line('download', t.saving, '')
      if (state.state === 'saved') return line('check', t.saved, 'ok')
      line('lock', t.saveIdle, '')
    },
    offline(text) {
      offlineText.textContent = text
      offlineText.hidden = !text
    },
    offlineRetry(action) {
      retry?.remove()
      retry = action && button(t.prepareAgain, action, { class: 'btn small' })
      if (retry) offlineSlot.append(retry)
    },
    offlineUpdate(action) {
      refresh?.remove()
      refresh = action && button(t.refreshNow, action, { class: 'btn small' })
      if (refresh) offlineSlot.append(refresh)
    },
  }
}
