// 离线准备和更新。只在公测域名的生产构建注册服务。
import type { OfflineUI } from './contracts.ts'
import { storageText } from './i18n/storage.ts'

const PUBLIC_ORIGIN = 'https://crestplot.aswaveby.com'

type Reply = { state: 'ready'; build: string } | { state: 'failed' | 'other-tabs' }

function request(worker: ServiceWorker, action: 'check' | 'prepare' | 'apply'): Promise<Reply> {
  return new Promise(resolve => {
    const channel = new MessageChannel()
    const timeout = window.setTimeout(() => finish({ state: 'failed' }), action === 'prepare' ? 120_000 : 15_000)
    function finish(reply: Reply) {
      window.clearTimeout(timeout)
      channel.port1.close()
      resolve(reply)
    }
    channel.port1.onmessage = event => finish(event.data as Reply)
    try {
      worker.postMessage(action, [channel.port2])
    } catch {
      finish({ state: 'failed' })
    }
  })
}

function activated(worker: ServiceWorker): Promise<boolean> {
  return new Promise(resolve => {
    const timeout = window.setTimeout(() => finish(false), 15_000)
    function finish(ok: boolean) {
      window.clearTimeout(timeout)
      worker.removeEventListener('statechange', check)
      resolve(ok)
    }
    function check() {
      if (worker.state === 'activated' || worker.state === 'redundant') {
        finish(worker.state === 'activated')
      }
    }
    worker.addEventListener('statechange', check)
    check()
  })
}

export function startOffline(ui: OfflineUI): void {
  if (!import.meta.env.PROD || location.origin !== PUBLIC_ORIGIN) {
    ui.status(() => storageText().localOnly)
    return
  }

  if (!('serviceWorker' in navigator)) {
    ui.status(() => storageText().unsupported)
    return
  }

  const service = navigator.serviceWorker
  const page = document.querySelector<HTMLMetaElement>('meta[name="crestplot-build"]')?.content
  // 首次安装和未受控的页面加载，本次会话不提示更新。
  const controlled = !!service.controller
  let canUpdate: boolean | undefined
  let registration: ServiceWorkerRegistration
  let revision = 0
  const watched = new WeakSet<ServiceWorker>()

  function failed() {
    revision++
    ui.update()
    ui.status(() => storageText().failed)
    ui.retry(() => void connect(true))
  }

  async function apply(worker: ServiceWorker) {
    if (!ui.canRefresh()) return
    if (worker === registration.waiting) {
      const reply = await request(worker, 'apply')
      if (reply.state === 'other-tabs') {
        ui.status(() => storageText().otherTabs)
        return
      }
      if (reply.state !== 'ready') {
        failed()
        return
      }
    }
    if (!await activated(worker) || registration.active !== worker) {
      await sync()
      return
    }
    // 只有点击更新按钮才会刷新，激活期间若开始了新写入则取消刷新。
    if (ui.canRefresh()) location.reload()
  }

  async function sync(repair = false) {
    const revisionAtStart = ++revision
    const worker = [registration.installing, registration.waiting, registration.active]
      .find(candidate => candidate && candidate.state !== 'redundant')
    ui.retry()
    ui.update()
    if (!worker) {
      failed()
      return
    }
    if (!watched.has(worker)) {
      watched.add(worker)
      let previous = worker.state
      worker.addEventListener('statechange', () => {
        if (worker.state !== 'redundant') {
          void sync()
        } else if (previous === 'installing' && (!registration.installing || registration.installing === worker)) {
          if (registration.waiting) void sync()
          else failed()
        }
        previous = worker.state
      })
    }
    if (worker.state !== 'activated' && !(worker.state === 'installed' && registration.active)) {
      ui.status(() => storageText().preparing)
      return
    }
    const result = await request(worker, repair ? 'prepare' : 'check')
    if (revisionAtStart !== revision) return
    if (result.state !== 'ready') {
      failed()
      return
    }
    // 只有校验就绪、且构建标识不同于当前页面的等待版本才算有更新；不把活跃版本差异当作更新。
    if (canUpdate && registration.active && worker === registration.waiting && page && result.build !== page) {
      ui.status(() => storageText().updateReady)
      ui.update(() => void apply(worker))
    } else {
      ui.status(() => storageText().ready)
    }
  }

  async function connect(repair = false) {
    ui.status(() => storageText().preparing)
    try {
      const existing = await service.getRegistration('/')
      canUpdate ??= controlled && !!existing?.active
      const current = existing?.active || existing?.installing || existing?.waiting
        ? existing
        : await service.register('/sw.js', { scope: '/', updateViaCache: 'none' })
      if (registration !== current) {
        registration = current
        current.addEventListener('updatefound', () => void sync())
      }
      if (current.active && navigator.onLine && !current.installing) {
        // 检查更新失败时保留已就绪的离线版本。
        try {
          await current.update()
        } catch {
          if (!current.active) {
            failed()
            return
          }
        }
      }
      await sync(repair)
    } catch {
      failed()
    }
  }

  window.addEventListener('online', () => void connect(true))
  void connect()
}
