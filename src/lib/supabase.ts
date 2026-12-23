import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

// The publishable key is safe in the browser: row-level security in
// supabase/schema.sql makes sure each person only reads their own rows.
export const supabase: SupabaseClient | null =
  url && key ? createClient(url, key) : null

export const syncEnabled = supabase !== null
