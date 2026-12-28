// Settings as stored on the device and in the `profiles` table, and the rule for syncing them.
// No React or network here, so it is easy to test.

export type Exam = 'IELTS' | 'TOEFL'
export type ExplainLang = 'en' | 'id'

export type Settings = {
  exam: Exam
  explainLang: ExplainLang
  dailyMinutes: number
  /** IELTS band goal, 1.0–9.0 in steps of 0.5; null means "not sure yet". */
  targetBand: number | null
  /** Test day as a calendar date, 'YYYY-MM-DD'; null means not booked yet. */
  testDate: string | null
  /** First-time setup finished. A profile row only exists once it is. */
  setupDone: boolean
}

/** What a device keeps: the settings plus what sync needs to know. */
export type Stored = Settings & {
  /** When this copy last changed (ISO time). */
  updatedAt: string
  /** The account this copy last synced with, or null if never. */
  syncedUserId: string | null
}

/** A row of public.profiles, as Supabase returns it. */
export type ProfileRow = {
  user_id: string
  exam: string
  explain_lang: string
  daily_minutes: number
  target_band: number | string | null
  test_date: string | null
  updated_at: string
}

export const BANDS = [5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5]
const EPOCH = new Date(0).toISOString()

function toBand(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) && n >= 1 && n <= 9 && Number.isInteger(n * 2) ? n : null
}

function toDate(v: unknown): string | null {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null
}

function toMinutes(v: unknown): number {
  const n = Number(v)
  return Number.isFinite(n) && n >= 10 && n <= 60 ? Math.round(n / 5) * 5 : 20
}

function toTime(v: unknown): string {
  const t = typeof v === 'string' ? Date.parse(v) : NaN
  return Number.isNaN(t) ? EPOCH : new Date(t).toISOString()
}

/** Turn anything (old phase-1 storage, corrupt JSON) into valid stored settings. */
export function sanitize(raw: unknown): Stored {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    exam: r.exam === 'TOEFL' ? 'TOEFL' : 'IELTS',
    explainLang: r.explainLang === 'id' ? 'id' : 'en',
    dailyMinutes: toMinutes(r.dailyMinutes),
    targetBand: toBand(r.targetBand),
    testDate: toDate(r.testDate),
    setupDone: r.setupDone === true,
    updatedAt: toTime(r.updatedAt),
    syncedUserId: typeof r.syncedUserId === 'string' ? r.syncedUserId : null,
  }
}

export function toRow(s: Settings, userId: string, updatedAt: string): ProfileRow {
  return {
    user_id: userId,
    exam: s.exam,
    explain_lang: s.explainLang,
    daily_minutes: s.dailyMinutes,
    target_band: s.targetBand,
    test_date: s.testDate,
    updated_at: updatedAt,
  }
}

function fromRow(row: ProfileRow, userId: string): Stored {
  return sanitize({
    exam: row.exam,
    explainLang: row.explain_lang,
    dailyMinutes: row.daily_minutes,
    targetBand: row.target_band,
    testDate: row.test_date,
    setupDone: true,
    updatedAt: row.updated_at,
    syncedUserId: userId,
  })
}

export type Decision = { action: 'pull'; next: Stored } | { action: 'push' } | { action: 'none' }

/**
 * Compare this device's copy with the account's row.
 * - No row yet: upload ours once setup is finished (so a half-done setup never reaches the account).
 * - A device joining this account for the first time takes the account's settings.
 * - Otherwise the newer copy wins.
 */
export function decide(local: Stored, row: ProfileRow | null, userId: string): Decision {
  if (!row) return local.setupDone ? { action: 'push' } : { action: 'none' }
  const cloud = fromRow(row, userId)
  if (local.syncedUserId !== userId) return { action: 'pull', next: cloud }
  const mine = Date.parse(local.updatedAt)
  const theirs = Date.parse(cloud.updatedAt)
  if (mine > theirs) return { action: 'push' }
  if (theirs > mine) return { action: 'pull', next: cloud }
  return { action: 'none' }
}

/** Whole days from today to a 'YYYY-MM-DD' date, in local time: 0 is today, negative is past. */
export function daysUntil(isoDate: string, now = new Date()): number {
  const [y, m, d] = isoDate.split('-').map(Number)
  const target = new Date(y, m - 1, d)
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((target.getTime() - today.getTime()) / 86_400_000)
}

/** Today as 'YYYY-MM-DD' in local time, for date inputs. */
export function todayISO(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}
