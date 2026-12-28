// 自动保存：防抖合并写入、串行落盘与多标签页冲突处理。
import type { DraftRecord, SaveState, Sheet } from '../contracts.ts'
import { clearDraft, loadDraft, saveDraft, watchDraft, type DraftNews } from './draft.ts'

const DEBOUNCE_MS = 400
const MAX_WAIT_MS = 2000

export class Autosave {
  private revision: number
  private readonly writer: string
  private readonly onState: (state: SaveState) => void
  private currentState: SaveState = { state: 'idle' }
  private queued: Sheet | null = null
  private inFlight: Sheet | null = null
  private lastSaved: Sheet | null = null
  private conflictRecord: DraftRecord | null = null
  private conflicted = false
  private debounceTimer: ReturnType<typeof setTimeout> | null = null
  private maxWaitTimer: ReturnType<typeof setTimeout> | null = null
  private writingPromise: Promise<void> | null = null
  private opGeneration = 0
  private disposed = false
  private readonly stopWatch: () => void

  /** revision 是启动时读到的草稿版本，没有草稿时为 0。 */
  constructor(revision: number, onState: (state: SaveState) => void) {
    this.revision = revision
    this.writer = crypto.randomUUID()
    this.onState = onState
    this.stopWatch = watchDraft(this.writer, news => this.handleNews(news))
  }

  get state(): SaveState {
    return this.currentState
  }

  /** 有没写进去的改动 */
  get pending(): boolean {
    return this.queued !== null || this.inFlight !== null
  }

  schedule(sheet: Sheet): void {
    if (this.disposed) return
    this.queued = sheet
    if (this.conflicted) return
    if (this.debounceTimer !== null) clearTimeout(this.debounceTimer)
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null
      void this.pump()
    }, DEBOUNCE_MS)
    if (this.maxWaitTimer === null) {
      this.maxWaitTimer = setTimeout(() => {
        this.maxWaitTimer = null
        void this.pump()
      }, MAX_WAIT_MS)
    }
  }

  async flush(): Promise<void> {
    if (this.disposed) return
    this.clearTimers()
    if (this.writingPromise) await this.writingPromise
    if (!this.disposed && !this.conflicted && this.queued !== null) {
      await this.pump()
    }
  }

  retry(): void {
    if (this.disposed || this.conflicted || this.queued === null) return
    this.clearTimers()
    void this.pump()
  }

  /** 用本页内容覆盖另一个标签页的草稿。 */
  async keepMine(): Promise<void> {
    if (this.disposed || !this.conflicted) return
    const target = this.queued ?? this.lastSaved
    this.revision = this.conflictRecord ? this.conflictRecord.revision : 0
    this.conflictRecord = null
    this.conflicted = false
    if (target === null) {
      this.setState({ state: 'idle' })
      return
    }
    this.queued = target
    this.clearTimers()
    await this.pump()
  }

  /** 采用另一个标签页的草稿；对方已清除时返回 null。 */
  takeTheirs(): Sheet | null {
    this.clearTimers()
    this.opGeneration++
    this.queued = null
    const record = this.conflictRecord
    this.conflictRecord = null
    this.conflicted = false
    if (record === null) {
      this.revision = 0
      this.lastSaved = null
      this.setState({ state: 'idle' })
      return null
    }
    this.revision = record.revision
    this.lastSaved = record.sheet
    this.setState({ state: 'saved', at: record.savedAt })
    return record.sheet
  }

  /** 清除本机草稿，丢掉待保存的内容。失败时抛错。 */
  async clear(): Promise<void> {
    this.clearTimers()
    this.opGeneration++
    this.queued = null
    this.conflictRecord = null
    this.conflicted = false
    if (this.writingPromise) await this.writingPromise
    await clearDraft(this.writer)
    this.revision = 0
    this.lastSaved = null
    if (!this.disposed) {
      this.setState({ state: 'idle' })
    }
  }

  dispose(): void {
    this.disposed = true
    this.opGeneration++
    this.clearTimers()
    this.stopWatch()
  }

  private setState(next: SaveState): void {
    this.currentState = next
    if (!this.disposed) this.onState(next)
  }

  private clearTimers(): void {
    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer)
      this.debounceTimer = null
    }
    if (this.maxWaitTimer !== null) {
      clearTimeout(this.maxWaitTimer)
      this.maxWaitTimer = null
    }
  }

  private pump(): Promise<void> {
    if (this.disposed || this.conflicted) return Promise.resolve()
    if (this.writingPromise) return this.writingPromise
    if (this.queued === null) {
      this.clearTimers()
      return Promise.resolve()
    }
    const task = this.runLoop().finally(() => {
      if (this.writingPromise === task) this.writingPromise = null
    })
    this.writingPromise = task
    return task
  }

  private async runLoop(): Promise<void> {
    while (!this.disposed && !this.conflicted && this.queued !== null) {
      this.clearTimers()
      const sheet = this.queued
      this.queued = null
      this.inFlight = sheet
      const gen = this.opGeneration
      this.setState({ state: 'saving' })

      const result = await saveDraft(sheet, this.revision, this.writer)
      this.inFlight = null
      if (this.disposed || gen !== this.opGeneration) return

      if (result.ok) {
        this.revision = result.record.revision
        this.lastSaved = result.record.sheet
        if (this.queued === null) {
          this.setState({ state: 'saved', at: result.record.savedAt })
        }
        continue
      }

      if (result.reason === 'conflict') {
        if (this.queued === null) this.queued = sheet
        this.clearTimers()
        this.conflictRecord = result.current
        this.conflicted = true
        this.setState({ state: 'conflict', theirs: result.current })
        return
      }

      // 空间不足或写入失败：保留未落盘的内容，等待用户再次编辑或手动 retry。
      if (this.queued === null) this.queued = sheet
      this.setState({ state: 'unsaved', reason: result.reason })
      return
    }
  }

  private handleNews(news: DraftNews): void {
    if (this.disposed) return
    // 有未保存改动且尚未冲突时，交给下一次写入事务做原子版本核对。
    if (this.pending && !this.conflicted) return

    if (news.kind === 'cleared') {
      if (this.revision === 0 && !this.conflicted) return
      this.clearTimers()
      this.conflictRecord = null
      this.conflicted = true
      this.setState({ state: 'conflict', theirs: null })
      return
    }

    if (news.revision === this.revision && !this.conflicted) return
    const gen = this.opGeneration
    void loadDraft().then(loaded => {
      if (this.disposed || gen !== this.opGeneration) return
      if (this.pending && !this.conflicted) return
      if (loaded.state === 'ok') {
        if (loaded.record.revision === this.revision && !this.conflicted) return
        this.clearTimers()
        this.conflictRecord = loaded.record
        this.conflicted = true
        this.setState({ state: 'conflict', theirs: loaded.record })
      } else if (loaded.state === 'empty' && (this.revision !== 0 || this.conflicted)) {
        this.clearTimers()
        this.conflictRecord = null
        this.conflicted = true
        this.setState({ state: 'conflict', theirs: null })
      }
    })
  }
}
