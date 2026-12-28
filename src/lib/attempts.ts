// Shared by every section stored in the `attempts` table.
import { supabase } from './supabase'

export type AttemptStatus = 'draft' | 'grading' | 'done' | 'failed'

/** A row stuck in "grading" this long means the server stopped before saving a result. */
const STALE_MS = 6 * 60_000
export function effectiveStatus(a: { status: AttemptStatus; created_at: string }): AttemptStatus {
  return a.status === 'grading' && Date.now() - Date.parse(a.created_at) > STALE_MS ? 'failed' : a.status
}

/** A fresh access token for calling our own /api functions, or null when signed out. */
export async function accessToken(): Promise<string | null> {
  if (!supabase) return null
  const { data } = await supabase.auth.getSession() // refreshes the token if it is about to expire
  return data.session?.access_token ?? null
}
