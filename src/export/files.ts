// 文件名清理和浏览器本地下载。

const controlChars = /[\u0000-\u001F\u007F]/g
const forbiddenChars = /[<>:"/\\|?*]+/g
const reservedWindows = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i

function cleanPart(text: string): string {
  const cleaned = text
    .replace(controlChars, '')
    .replace(forbiddenChars, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, 120)
    .trim()
  if (!cleaned || reservedWindows.test(cleaned)) return ''
  return cleaned
}

export function safeName(name: string, fallback: string): string {
  return cleanPart(name) || cleanPart(fallback) || 'crestplot'
}

export function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
  // 延后释放地址，避免部分浏览器尚未开始读取就失效。
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
