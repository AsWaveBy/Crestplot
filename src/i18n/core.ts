// 语言状态和文案表。不引用 DOM，识别地址栏和切换按钮在 dom.ts。
import type { Lang } from '../contracts.ts'

type Text = string | ((...args: never[]) => string)

const listeners = new Set<() => void>()
let current: Lang = 'en'

export function lang(): Lang {
  return current
}

export function setLang(next: Lang): void {
  if (next === current) return
  current = next
  for (const listener of [...listeners]) {
    try { listener() } catch (error) { console.error(error) }
  }
}

export function onLang(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** 每个模块一张表，中英键和参数必须相同。用法：const text = messages({…}, {…})，取文字时 text().key。 */
export function messages<T extends Record<string, Text>>(zh: T, en: NoInfer<{ [K in keyof T]: T[K] extends string ? string : T[K] }>): () => T {
  return () => current === 'en' ? en as T : zh
}
