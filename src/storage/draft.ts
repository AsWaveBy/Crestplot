// 个人草稿，存在浏览器的 IndexedDB。
import type { DraftRecord, LoadResult, SaveResult, Sheet } from '../contracts.ts'
import { validateSheet } from './validate.ts'

const DB_NAME = 'crestplot'
const DB_VERSION = 1
const STORE_NAME = 'drafts'
const DRAFT_KEY = 'current'
const CHANNEL_NAME = 'crestplot-draft'

export type DraftNews = { kind: 'saved'; revision: number } | { kind: 'cleared' }

type BroadcastMessage =
  | { kind: 'saved'; revision: number; writer: string }
  | { kind: 'cleared'; writer: string }

let dbPromise: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB unavailable'))
  }
  const pending = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME)
      }
    }
    request.onsuccess = () => {
      const db = request.result
      // 版本升级或外部删库时主动关闭连接，避免阻塞其他标签页，下次使用时自动重连。
      db.onversionchange = () => {
        db.close()
        if (dbPromise === pending) dbPromise = null
      }
      db.onclose = () => {
        if (dbPromise === pending) dbPromise = null
      }
      resolve(db)
    }
    request.onerror = () => {
      if (dbPromise === pending) dbPromise = null
      reject(request.error ?? new Error('Failed to open draft database'))
    }
    request.onblocked = () => {
      if (dbPromise === pending) dbPromise = null
      reject(new Error('Draft database blocked'))
    }
  })
  dbPromise = pending
  return pending
}

function isQuotaError(error: unknown): boolean {
  return error instanceof Error && error.name === 'QuotaExceededError'
}

function parseRecord(raw: unknown): DraftRecord {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('Invalid draft record')
  }
  const obj = raw as Record<string, unknown>
  if (typeof obj.revision !== 'number' || !Number.isInteger(obj.revision) || obj.revision < 1) {
    throw new Error('Invalid draft revision')
  }
  if (typeof obj.savedAt !== 'number' || !Number.isFinite(obj.savedAt)) {
    throw new Error('Invalid draft timestamp')
  }
  if (typeof obj.writer !== 'string' || obj.writer.length === 0 || obj.writer.length > 200) {
    throw new Error('Invalid draft writer')
  }
  return {
    sheet: validateSheet(obj.sheet),
    revision: obj.revision,
    savedAt: obj.savedAt,
    writer: obj.writer,
  }
}

function notify(message: BroadcastMessage): void {
  if (typeof BroadcastChannel === 'undefined') return
  try {
    const channel = new BroadcastChannel(CHANNEL_NAME)
    channel.postMessage(message)
    channel.close()
  } catch {
    // 广播失败不影响本机草稿落盘。
  }
}

export async function loadDraft(): Promise<LoadResult> {
  let db: IDBDatabase
  try {
    db = await openDb()
  } catch {
    return { state: 'failed' }
  }
  try {
    const raw = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const req = tx.objectStore(STORE_NAME).get(DRAFT_KEY)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error ?? new Error('Failed to read draft'))
      tx.onabort = () => reject(tx.error ?? new Error('Draft read aborted'))
    })
    if (raw === undefined) return { state: 'empty' }
    try {
      return { state: 'ok', record: parseRecord(raw) }
    } catch {
      return { state: 'damaged' }
    }
  } catch {
    return { state: 'failed' }
  }
}

/** expected 是本页上次读到或写入的 revision，没有草稿时为 0。 */
export async function saveDraft(sheet: Sheet, expected: number, writer: string): Promise<SaveResult> {
  if (!Number.isInteger(expected) || expected < 0 || !writer) {
    return { ok: false, reason: 'failed' }
  }
  let clean: Sheet
  try {
    clean = validateSheet(sheet)
  } catch {
    return { ok: false, reason: 'failed' }
  }
  let db: IDBDatabase
  try {
    db = await openDb()
  } catch {
    return { ok: false, reason: 'failed' }
  }

  return new Promise<SaveResult>(resolve => {
    let settled = false
    const finish = (result: SaveResult) => {
      if (settled) return
      settled = true
      resolve(result)
    }

    let tx: IDBTransaction
    try {
      tx = db.transaction(STORE_NAME, 'readwrite')
    } catch (error) {
      dbPromise = null
      finish({ ok: false, reason: isQuotaError(error) ? 'quota' : 'failed' })
      return
    }

    const store = tx.objectStore(STORE_NAME)
    let outcome: SaveResult = { ok: false, reason: 'failed' }
    let reqError: unknown = null

    const getReq = store.get(DRAFT_KEY)
    getReq.onerror = () => {
      reqError = getReq.error
    }
    getReq.onsuccess = () => {
      const raw = getReq.result
      if (raw === undefined) {
        if (expected !== 0) {
          outcome = { ok: false, reason: 'conflict', current: null }
          return
        }
      } else {
        let current: DraftRecord
        try {
          current = parseRecord(raw)
        } catch {
          // 现有记录已损坏，不能静默覆盖或删除。
          outcome = { ok: false, reason: 'failed' }
          return
        }
        if (current.revision !== expected) {
          outcome = { ok: false, reason: 'conflict', current }
          return
        }
      }

      const record: DraftRecord = {
        sheet: clean,
        revision: expected + 1,
        savedAt: Date.now(),
        writer,
      }
      outcome = { ok: true, record }
      const putReq = store.put(record, DRAFT_KEY)
      putReq.onerror = () => {
        reqError = putReq.error
      }
    }

    tx.oncomplete = () => {
      if (outcome.ok) {
        notify({ kind: 'saved', revision: outcome.record.revision, writer })
      }
      finish(outcome)
    }
    tx.onabort = () => {
      const quota = isQuotaError(reqError) || isQuotaError(tx.error)
      finish({ ok: false, reason: quota ? 'quota' : 'failed' })
    }
    tx.onerror = () => {
      const quota = isQuotaError(reqError) || isQuotaError(tx.error)
      finish({ ok: false, reason: quota ? 'quota' : 'failed' })
    }
  })
}

/** 失败时抛错。 */
export async function clearDraft(writer: string): Promise<void> {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    const req = tx.objectStore(STORE_NAME).delete(DRAFT_KEY)
    req.onerror = () => reject(req.error ?? new Error('Failed to clear draft'))
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error ?? new Error('Clear draft aborted'))
    tx.onerror = () => reject(tx.error ?? new Error('Clear draft failed'))
  })
  notify({ kind: 'cleared', writer })
}

/** 其他标签页保存或清除草稿时回调，返回取消函数。 */
export function watchDraft(writer: string, listener: (news: DraftNews) => void): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => {}
  let channel: BroadcastChannel
  try {
    channel = new BroadcastChannel(CHANNEL_NAME)
  } catch {
    return () => {}
  }
  channel.onmessage = event => {
    const data = event.data as unknown
    if (typeof data !== 'object' || data === null || Array.isArray(data)) return
    const msg = data as Record<string, unknown>
    if (msg.writer === writer) return
    if (msg.kind === 'saved' && typeof msg.revision === 'number' && Number.isInteger(msg.revision)) {
      listener({ kind: 'saved', revision: msg.revision })
    } else if (msg.kind === 'cleared') {
      listener({ kind: 'cleared' })
    }
  }
  return () => {
    channel.onmessage = null
    channel.close()
  }
}
