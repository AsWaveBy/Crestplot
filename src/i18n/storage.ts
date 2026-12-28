// 本机保存、备份和离线文案。不引用 DOM，验收可在 Node 里运行。
import { messages } from './core.ts'

export const storageText = messages({
  backupTooLarge: '备份文件超过 10 MB，无法读取。',
  backupNotBackup: '这不是 Crestplot 备份文件。',
  backupTooNew: '这个备份来自较新版本的 Crestplot，当前版本无法打开。',
  backupDamaged: '备份文件已损坏或内容不完整，当前数据未被改动。',
  localOnly: '本机版需保持本地服务运行。',
  unsupported: '当前浏览器无法准备离线资源，联网时仍可使用。',
  failed: '离线资源准备失败。请检查网络和浏览器可用空间，再重新准备。',
  otherTabs: '请先保存改动，关闭其他 Crestplot 标签页和窗口，再刷新到新版本。',
  preparing: '正在准备离线资源，请保持联网。',
  updateReady: '新版本已下载。请先确认当前改动已保存，再刷新到新版本。',
  ready: '离线资源已就绪。断网后可重新打开本站，继续编辑本机数据。',
}, {
  backupTooLarge: 'This backup file is larger than 10 MB and cannot be read.',
  backupNotBackup: 'This is not a Crestplot backup file.',
  backupTooNew: 'This backup was created by a newer version of Crestplot and cannot be opened here.',
  backupDamaged: 'This backup file is damaged or incomplete. Your current data has not been changed.',
  localOnly: 'Keep the local server running when using the local copy.',
  unsupported: 'This browser cannot prepare offline files. Crestplot still works online.',
  failed: 'Could not prepare offline files. Check your connection and browser storage, then try again.',
  otherTabs: 'Save your changes and close other Crestplot tabs and windows before refreshing to the new version.',
  preparing: 'Preparing offline files. Stay online until this finishes.',
  updateReady: 'A new version has been downloaded. Make sure your changes are saved before refreshing.',
  ready: 'Offline files are ready. You can reopen this site offline and keep editing your local data.',
})
