// .crestplot 备份。不引用 DOM，验收在 Node 里运行。
import type { BackupPreview, Sheet } from '../contracts.ts'
import { storageText } from '../i18n/storage.ts'
import { validateSheet } from './validate.ts'

export type BackupErrorCode = 'not-backup' | 'too-new' | 'damaged' | 'too-large'

export class BackupError extends Error {
  readonly code: BackupErrorCode
  constructor(code: BackupErrorCode, message: string) {
    super(message)
    this.name = 'BackupError'
    this.code = code
  }
}

const FORMAT = 'crestplot'
const VERSION = 1
const MAX_BYTES = 10 * 1024 * 1024

async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export async function encodeBackup(sheet: Sheet): Promise<Blob> {
  const clean = validateSheet(sheet)
  const sha256 = await sha256Hex(JSON.stringify(clean))
  const payload = {
    format: FORMAT,
    version: VERSION,
    createdAt: new Date().toISOString(),
    sha256,
    sheet: clean,
  }
  return new Blob([JSON.stringify(payload)], { type: 'application/json;charset=utf-8' })
}

/** 只读取和校验，不写入任何东西。 */
export async function decodeBackup(file: Blob): Promise<BackupPreview> {
  const t = storageText()
  if (file.size > MAX_BYTES) {
    throw new BackupError('too-large', t.backupTooLarge)
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(await file.text())
  } catch {
    throw new BackupError('not-backup', t.backupNotBackup)
  }

  if (!isRecord(parsed) || parsed.format !== FORMAT) {
    throw new BackupError('not-backup', t.backupNotBackup)
  }

  if (typeof parsed.version === 'number' && Number.isFinite(parsed.version) && parsed.version > VERSION) {
    throw new BackupError('too-new', t.backupTooNew)
  }
  if (parsed.version !== VERSION) {
    throw new BackupError('damaged', t.backupDamaged)
  }

  if (
    typeof parsed.createdAt !== 'string'
    || parsed.createdAt.length === 0
    || parsed.createdAt.length > 100
    || Number.isNaN(Date.parse(parsed.createdAt))
    || typeof parsed.sha256 !== 'string'
    || parsed.sheet === undefined
  ) {
    throw new BackupError('damaged', t.backupDamaged)
  }

  const expected = await sha256Hex(JSON.stringify(parsed.sheet))
  if (parsed.sha256 !== expected) {
    throw new BackupError('damaged', t.backupDamaged)
  }

  let sheet: Sheet
  try {
    sheet = validateSheet(parsed.sheet)
  } catch {
    throw new BackupError('damaged', t.backupDamaged)
  }

  return {
    sheet: { ...sheet, kind: 'personal' },
    createdAt: parsed.createdAt,
  }
}
