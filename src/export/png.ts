// SVG 转 PNG，并在 PNG 字节里写入 pHYs 物理分辨率。
import type { ChartImage } from '../contracts.ts'

export const defaultPpi = 600

const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10] as const

const crcTable = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
    }
    table[n] = c >>> 0
  }
  return table
})()

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i++) {
    c = crcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

function readUint32(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) >>> 0)
    | (bytes[offset + 1] << 16)
    | (bytes[offset + 2] << 8)
    | bytes[offset + 3]
  ) >>> 0
}

function writeUint32(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = (value >>> 24) & 0xff
  bytes[offset + 1] = (value >>> 16) & 0xff
  bytes[offset + 2] = (value >>> 8) & 0xff
  bytes[offset + 3] = value & 0xff
}

function chunkType(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3])
}

function isPng(bytes: Uint8Array): boolean {
  if (bytes.length < 8) return false
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== pngSignature[i]) return false
  }
  return true
}

function makePhysChunk(ppi: number): Uint8Array<ArrayBuffer> {
  const ppm = Math.max(1, Math.round(ppi / 0.0254))
  // 4 字节长度 + 4 字节类型 + 9 字节数据 + 4 字节 CRC
  const chunk = new Uint8Array(21)
  writeUint32(chunk, 0, 9)
  chunk[4] = 0x70 // p
  chunk[5] = 0x48 // H
  chunk[6] = 0x59 // Y
  chunk[7] = 0x73 // s
  writeUint32(chunk, 8, ppm)
  writeUint32(chunk, 12, ppm)
  chunk[16] = 1 // 单位：米
  writeUint32(chunk, 17, crc32(chunk.subarray(4, 17)))
  return chunk
}

/** 在 PNG 字节里写入 pHYs（像素/米）。 */
export function withDensity(png: Uint8Array<ArrayBuffer>, ppi: number): Uint8Array<ArrayBuffer> {
  if (!isPng(png)) {
    throw new Error('Invalid PNG data')
  }

  const phys = makePhysChunk(ppi)
  const segments: Uint8Array[] = [png.subarray(0, 8)]
  let offset = 8
  let inserted = false

  while (offset + 12 <= png.length) {
    const length = readUint32(png, offset)
    const end = offset + 12 + length
    if (end > png.length) break
    const type = chunkType(png, offset + 4)

    if (type === 'pHYs') {
      // 丢弃原有 pHYs，改用 IHDR 后的新块。
      offset = end
      continue
    }

    segments.push(png.subarray(offset, end))
    if (type === 'IHDR' && !inserted) {
      segments.push(phys)
      inserted = true
    }
    offset = end
  }

  if (offset < png.length) {
    segments.push(png.subarray(offset))
  }

  const total = segments.reduce((sum, part) => sum + part.length, 0)
  const out = new Uint8Array(total)
  let pos = 0
  for (const part of segments) {
    out.set(part, pos)
    pos += part.length
  }
  return out
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Failed to load SVG image'))
    img.src = url
  })
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob)
      else reject(new Error('Failed to encode PNG'))
    }, 'image/png')
  })
}

export async function chartPng(chart: ChartImage, ppi: number = defaultPpi): Promise<Blob> {
  const widthPx = Math.max(1, Math.round((chart.width / 25.4) * ppi))
  const heightPx = Math.max(1, Math.round((chart.height / 25.4) * ppi))
  const svgBlob = new Blob([chart.svg], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(svgBlob)

  try {
    const img = await loadImage(url)
    const canvas = document.createElement('canvas')
    canvas.width = widthPx
    canvas.height = heightPx
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 2D context unavailable')
    ctx.fillStyle = '#FFFFFF'
    ctx.fillRect(0, 0, widthPx, heightPx)
    ctx.drawImage(img, 0, 0, widthPx, heightPx)

    const rawBlob = await canvasToBlob(canvas)
    const bytes = new Uint8Array(await rawBlob.arrayBuffer())
    const dense = withDensity(bytes, ppi)
    return new Blob([dense], { type: 'image/png' })
  } finally {
    URL.revokeObjectURL(url)
  }
}
