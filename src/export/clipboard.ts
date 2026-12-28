// 写剪贴板：图片在用户点击同步周期内写入，富文本失败时退回到 execCommand。
import type { ChartImage, RichCopy } from '../contracts.ts'
import { download } from './files.ts'
import { chartPng } from './png.ts'

/** 必须在点击事件里直接调用。写不进剪贴板时改为下载同一张图。 */
export async function copyChart(chart: ChartImage, filename: string): Promise<'copied' | 'downloaded'> {
  const pngPromise = chartPng(chart)
  if (typeof navigator !== 'undefined' && navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
    try {
      // 同步创建 ClipboardItem 并传入 Promise，避免等待 PNG 渲染时失去用户手势。
      const item = new ClipboardItem({ 'image/png': pngPromise })
      await navigator.clipboard.write([item])
      return 'copied'
    } catch {
      // 写入失败或浏览器拒绝时，下载同一张 PNG。
    }
  }
  const blob = await pngPromise
  download(blob, filename)
  return 'downloaded'
}

function legacyCopyRich(content: RichCopy): boolean {
  if (typeof document === 'undefined' || !document.body) return false

  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null
  const selection = document.getSelection()
  const savedRanges: Range[] = []
  if (selection) {
    for (let i = 0; i < selection.rangeCount; i++) {
      savedRanges.push(selection.getRangeAt(i).cloneRange())
    }
  }

  const box = document.createElement('div')
  box.contentEditable = 'true'
  box.setAttribute('aria-hidden', 'true')
  box.style.position = 'fixed'
  box.style.left = '-9999px'
  box.style.top = '0'
  box.style.opacity = '0'
  box.style.pointerEvents = 'none'
  box.innerHTML = content.html
  document.body.appendChild(box)

  const onCopy = (event: ClipboardEvent): void => {
    if (!event.clipboardData) return
    event.clipboardData.setData('text/html', content.html)
    event.clipboardData.setData('text/plain', content.plain)
    event.preventDefault()
  }

  let copied = false
  document.addEventListener('copy', onCopy)
  try {
    const range = document.createRange()
    range.selectNodeContents(box)
    selection?.removeAllRanges()
    selection?.addRange(range)
    copied = document.execCommand('copy')
  } catch {
    copied = false
  } finally {
    document.removeEventListener('copy', onCopy)
    box.remove()
    if (selection) {
      selection.removeAllRanges()
      for (const range of savedRanges) selection.addRange(range)
    }
    active?.focus({ preventScroll: true })
  }

  return copied
}

/** 失败时抛错。 */
export async function copyRich(content: RichCopy): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
    try {
      const item = new ClipboardItem({
        'text/html': new Blob([content.html], { type: 'text/html' }),
        'text/plain': new Blob([content.plain], { type: 'text/plain' }),
      })
      await navigator.clipboard.write([item])
      return
    } catch {
      // 退回到 execCommand 再试一次。
    }
  }
  if (!legacyCopyRich(content)) {
    throw new Error('Failed to write rich content to clipboard')
  }
}
