// 撤销和重做。
import type { Sheet } from '../contracts.ts'

const MAX_STEPS = 200
const MERGE_MS = 800

export class History {
  private past: Sheet[] = []
  private present: Sheet
  private future: Sheet[] = []
  private lastKey: string | undefined = undefined
  private lastTime = 0

  constructor(initial: Sheet) {
    this.present = initial
  }

  get current(): Sheet {
    return this.present
  }

  get canUndo(): boolean {
    return this.past.length > 0
  }

  get canRedo(): boolean {
    return this.future.length > 0
  }

  /** key 相同且间隔不超过 800 毫秒的连续改动合并成一步。 */
  push(sheet: Sheet, key?: string): void {
    if (sheet === this.present) return
    const now = Date.now()
    const merge = Boolean(key) && key === this.lastKey && now - this.lastTime <= MERGE_MS && this.past.length > 0

    if (!merge) {
      this.past.push(this.present)
      if (this.past.length > MAX_STEPS) this.past.shift()
    }

    this.present = sheet
    this.future = []
    this.lastKey = key || undefined
    this.lastTime = key ? now : 0
  }

  undo(): Sheet | null {
    const previous = this.past.pop()
    if (!previous) return null
    this.future.push(this.present)
    this.present = previous
    this.lastKey = undefined
    this.lastTime = 0
    return this.present
  }

  redo(): Sheet | null {
    const next = this.future.pop()
    if (!next) return null
    this.past.push(this.present)
    if (this.past.length > MAX_STEPS) this.past.shift()
    this.present = next
    this.lastKey = undefined
    this.lastTime = 0
    return this.present
  }

  reset(sheet: Sheet): void {
    this.past = []
    this.present = sheet
    this.future = []
    this.lastKey = undefined
    this.lastTime = 0
  }
}
