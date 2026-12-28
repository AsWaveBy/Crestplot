// 从地址栏、上次选择和浏览器设置里识别语言。在界面渲染前调用一次。
import type { Lang } from '../contracts.ts'
import { lang, onLang, setLang } from './core.ts'

const storageKey = 'crestplot-lang'

function parse(value: string | null | undefined): Lang | undefined {
  const code = value?.trim().toLowerCase()
  return code === 'zh' || code === 'en' ? code : undefined
}

function stored(): Lang | undefined {
  try { return parse(localStorage.getItem(storageKey)) } catch { return undefined }
}

function remember(value: Lang) {
  try { localStorage.setItem(storageKey, value) } catch { /* 只影响下次打开。 */ }
}

function fromBrowser(): Lang {
  for (const tag of navigator.languages?.length ? navigator.languages : [navigator.language]) {
    const code = tag?.toLowerCase() ?? ''
    if (code.startsWith('zh')) return 'zh'
    if (code.startsWith('en')) return 'en'
  }
  return 'en'
}

// 离线服务只应答不带参数的首页，读到 ?lang= 后马上去掉，保留 # 后面的部分。
function fromLink(): Lang | undefined {
  const params = new URLSearchParams(location.search)
  if (!params.has('lang')) return undefined
  try { history.replaceState(history.state, '', location.pathname + location.hash) } catch { /* 地址保持原样。 */ }
  return parse(params.get('lang'))
}

export function initLang(): void {
  const linked = fromLink()
  if (linked) remember(linked)
  setLang(linked ?? stored() ?? fromBrowser())
  document.documentElement.lang = lang() === 'zh' ? 'zh-CN' : 'en'
  onLang(() => {
    remember(lang())
    document.documentElement.lang = lang() === 'zh' ? 'zh-CN' : 'en'
  })
}
