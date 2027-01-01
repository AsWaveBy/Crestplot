// 本机保存、备份和离线文案。不引用 DOM，验收可在 Node 里运行。
import { messages } from './core.ts'

export const storageText = messages({
  backupTooLarge: '备份文件超过 10 MB，读不了。',
  backupNotBackup: '这不是 Crestplot 备份文件。',
  backupTooNew: '这个备份来自更新版本的 Crestplot，这里打不开。',
  backupDamaged: '备份文件损坏或不完整，现有数据没动。',
  localOnly: '本机版要开着本地服务才能用。',
  unsupported: '这个浏览器不支持离线使用，联网时不受影响。',
  failed: '离线文件没下载完。检查网络和浏览器空间，再试一次。',
  otherTabs: '先保存改动，关掉其他 Crestplot 标签页和窗口，再更新。',
  preparing: '正在下载离线文件，先别断网。',
  updateReady: '有新版本。确认改动已保存，再更新。',
  ready: '可以离线用了，断网也能打开这个网址。',
}, {
  backupTooLarge: 'This backup is larger than 10 MB and can’t be read.',
  backupNotBackup: 'This isn’t a Crestplot backup.',
  backupTooNew: 'This backup is from a newer version of Crestplot and can’t be opened here.',
  backupDamaged: 'This backup is damaged or incomplete. Your data is unchanged.',
  localOnly: 'The local copy only works while the local server is running.',
  unsupported: 'This browser doesn’t support offline use. Online use isn’t affected.',
  failed: 'Offline files didn’t finish downloading. Check your connection and browser storage, then try again.',
  otherTabs: 'Save your changes and close other Crestplot tabs and windows, then update.',
  preparing: 'Downloading offline files. Stay online for now.',
  updateReady: 'A new version is available. Check that your changes are saved, then update.',
  ready: 'Ready for offline use. This address opens without a connection.',
})
