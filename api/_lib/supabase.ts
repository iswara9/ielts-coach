// Server side: identify the signed-in user from the browser's Supabase token, and talk to the
// database *as that user*, so row-level security applies exactly as it does in the app.
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'

export function json(status: number, error: string, extra: Record<string, unknown> = {}) {
  return Response.json({ error, ...extra }, { status })
}

/** Grading costs money, so it is limited to the emails in ALLOWED_EMAILS (comma-separated). */
function allowedEmails(): string[] {
  return (process.env.ALLOWED_EMAILS ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)
}

export async function authenticate(request: Request): Promise<{ user: User; db: SupabaseClient } | Response> {
  const url = process.env.VITE_SUPABASE_URL?.trim().replace(/\/+$/, '').replace(/\/(rest|auth)\/v1$/, '')
  const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) return json(503, 'Supabase is not set up on the server.')

  const token = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token) return json(401, 'Sign in first: AI features need your account.')

  const db = createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { data, error } = await db.auth.getUser(token)
  if (error || !data.user) return json(401, 'Your sign-in has expired. Sign in again from Settings.')

  const allowed = allowedEmails()
  if (allowed.length === 0) return json(503, 'Grading is off until ALLOWED_EMAILS is set in the server environment variables.')
  if (!allowed.includes((data.user.email ?? '').toLowerCase())) return json(403, 'This account is not allowed to use AI grading.')
  return { user: data.user, db }
}
