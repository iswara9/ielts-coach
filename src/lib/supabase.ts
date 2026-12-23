import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// Accept the URL as Supabase shows it on any page: the Data API page adds /rest/v1/,
// but the client wants only https://<ref>.supabase.co and adds its own paths.
const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)
  ?.trim()
  .replace(/\/+$/, '')
  .replace(/\/(rest|auth)\/v1$/, '')
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

// The publishable key is safe in the browser: row-level security in
// supabase/schema.sql makes sure each person only reads their own rows.
export const supabase: SupabaseClient | null =
  url && key ? createClient(url, key) : null

export const syncEnabled = supabase !== null
