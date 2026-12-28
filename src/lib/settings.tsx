import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useAuth } from './auth'
import { decide, sanitize, toRow, type ProfileRow, type Settings, type Stored } from './profile'
import { supabase } from './supabase'

export type { Exam, ExplainLang, Settings } from './profile'

/** local: only on this device (signed out, or setup not finished). error: retried when the app is next opened. */
export type SyncStatus = 'local' | 'syncing' | 'saved' | 'error'

type SettingsState = Settings & {
  /** False while a signed-in device is still fetching the account's settings for the first time. */
  ready: boolean
  sync: SyncStatus
  syncError: string | null
  update: (patch: Partial<Settings>) => void
}

const SettingsContext = createContext<SettingsState | null>(null)
const STORAGE_KEY = 'ielts-coach-settings'
const FIRST_SYNC_WAIT_MS = 4000
const PUSH_DELAY_MS = 600 // the daily-goal slider fires on every step; send one save when it settles

function loadStored(): Stored {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return sanitize(raw ? JSON.parse(raw) : {})
  } catch {
    return sanitize({})
  }
}

function saveStored(s: Stored) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s))
  } catch {
    /* storage can be unavailable in private mode; settings still apply for this visit */
  }
}

function explain(err: { code?: string; message: string }): string {
  if (err.code === '42501') return 'The database refused access. Run supabase/schema.sql again in the Supabase SQL Editor.'
  if (err.code === 'PGRST205' || err.code === '42P01') return 'The profiles table is missing. Run supabase/schema.sql in the Supabase SQL Editor.'
  return navigator.onLine ? err.message : 'You are offline. Settings will sync when you are back online.'
}

/**
 * Settings live on the device so the app opens instantly and works offline.
 * When signed in they also sync with the `profiles` row, so the laptop and phone share them:
 * on sign-in, whenever the app comes back to the foreground, and shortly after each change.
 */
export function SettingsProvider({ children }: { children: ReactNode }) {
  const { session, loading: authLoading } = useAuth()
  const userId = session?.user.id ?? null

  const [stored, setStored] = useState<Stored>(loadStored)
  const [sync, setSync] = useState<SyncStatus>('local')
  const [syncError, setSyncError] = useState<string | null>(null)
  const [checkedFor, setCheckedFor] = useState<string | null>(null) // account whose first sync has finished
  const latest = useRef(stored)
  const pushTimer = useRef<number | undefined>(undefined)

  const commit = useCallback((next: Stored) => {
    latest.current = next
    setStored(next)
    saveStored(next)
  }, [])

  const fail = useCallback((err: { code?: string; message: string }) => {
    setSync('error')
    setSyncError(explain(err))
  }, [])

  const push = useCallback(
    async (uid: string) => {
      if (!supabase) return
      const sent = latest.current
      setSync('syncing')
      const { error } = await supabase.from('profiles').upsert(toRow(sent, uid, sent.updatedAt), { onConflict: 'user_id' })
      if (error) return fail(error)
      if (latest.current.syncedUserId !== uid) commit({ ...latest.current, syncedUserId: uid })
      setSync('saved')
      setSyncError(null)
    },
    [commit, fail],
  )

  const syncNow = useCallback(
    async (uid: string) => {
      if (!supabase) return
      setSync('syncing')
      const { data, error } = await supabase.from('profiles').select('*').eq('user_id', uid).maybeSingle()
      if (error) return fail(error)
      const decision = decide(latest.current, data as ProfileRow | null, uid)
      if (decision.action === 'push') return push(uid)
      if (decision.action === 'pull') commit(decision.next)
      setSync(data ? 'saved' : 'local')
      setSyncError(null)
    },
    [commit, fail, push],
  )

  useEffect(() => {
    if (!userId) return
    let active = true
    const run = () => {
      void syncNow(userId).finally(() => {
        if (active) setCheckedFor(userId)
      })
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') run()
    }
    run()
    // On a stalled connection, stop waiting after a few seconds and use this device's copy.
    const giveUp = window.setTimeout(() => {
      if (active) setCheckedFor(userId)
    }, FIRST_SYNC_WAIT_MS)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', run)
    return () => {
      active = false
      window.clearTimeout(giveUp)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', run)
    }
  }, [userId, syncNow])

  useEffect(() => () => window.clearTimeout(pushTimer.current), [])

  function update(patch: Partial<Settings>) {
    const next: Stored = { ...latest.current, ...patch, updatedAt: new Date().toISOString() }
    commit(next)
    if (userId && next.setupDone) {
      setSync('syncing')
      window.clearTimeout(pushTimer.current)
      pushTimer.current = window.setTimeout(() => void push(userId), PUSH_DELAY_MS)
    }
  }

  const settings: Settings = {
    exam: stored.exam,
    explainLang: stored.explainLang,
    dailyMinutes: stored.dailyMinutes,
    targetBand: stored.targetBand,
    testDate: stored.testDate,
    setupDone: stored.setupDone,
  }
  const ready = !authLoading && (!userId || checkedFor === userId)

  return (
    <SettingsContext.Provider
      value={{ ...settings, ready, sync: userId ? sync : 'local', syncError: userId ? syncError : null, update }}
    >
      {children}
    </SettingsContext.Provider>
  )
}

export function useSettings() {
  const ctx = useContext(SettingsContext)
  if (!ctx) throw new Error('useSettings must be used inside SettingsProvider')
  return ctx
}

/** Pick the explanation in the language chosen in Settings. The UI itself stays English. */
export function useExplain() {
  const { explainLang } = useSettings()
  return (text: { en: string; id: string }) => (explainLang === 'id' ? text.id : text.en)
}
