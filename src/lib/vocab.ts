// Saved words (the saved_words table) and flashcard reviews.
import { needsIndonesian } from '../../api/_lib/text'
import { accessToken } from './attempts'
import { dueAfter, nextInterval, type Grade } from './schedule'
import { supabase } from './supabase'

export type Word = {
  id: string
  word: string
  meaning: string | null
  example: string | null
  source: string | null
  due_at: string
  interval_days: number
  created_at: string
}

export async function listWords(): Promise<Word[]> {
  if (!supabase) return []
  const { data, error } = await supabase.from('saved_words').select('*').order('created_at', { ascending: false }).limit(2000)
  if (error) throw new Error(error.message)
  return (data ?? []) as Word[]
}

/** How many words are due now; null when signed out or sync is off. */
export async function countDue(): Promise<number | null> {
  if (!supabase) return null
  const { count, error } = await supabase.from('saved_words').select('id', { count: 'exact', head: true }).lte('due_at', new Date().toISOString())
  return error ? null : (count ?? 0)
}

export type NewWord = { word: string; meaning?: string | null; example?: string | null; source?: string | null }

/** Saves a word unless it is already saved (same spelling, ignoring capitals). */
export async function addWord(w: NewWord): Promise<{ ok: true; existed: boolean; id?: string; needsMeaning?: boolean } | { ok: false; error: string }> {
  if (!supabase) return { ok: false, error: 'Sign in to save words.' }
  const word = w.word.trim().replace(/\s+/g, ' ')
  if (!word) return { ok: false, error: 'Type the word first.' }
  const pattern = word.replace(/[\\%_]/g, (m) => `\\${m}`)
  const found = await supabase.from('saved_words').select('id').ilike('word', pattern).limit(1)
  if (found.error) return { ok: false, error: found.error.message }
  if (found.data.length) return { ok: true, existed: true }
  const meaning = w.meaning?.trim() || null
  const { data, error } = await supabase
    .from('saved_words')
    .insert({ word, meaning, example: w.example?.trim() || null, source: w.source?.trim() || null })
    .select('id')
    .single()
  return error ? { ok: false, error: error.message } : { ok: true, existed: false, id: data.id as string, needsMeaning: !meaning }
}

/** Words the AI can complete: no meaning, no example, or an AI meaning without the Indonesian word. */
export const isIncomplete = (w: Pick<Word, 'meaning' | 'example'>) => !w.meaning?.trim() || !w.example?.trim() || needsIndonesian(w.meaning)
export const DEFINE_BATCH = 20

/**
 * Has the AI fill in missing meanings and examples (never replacing what is there).
 * Returns the filled-in fields, or an error message.
 */
export async function defineWords(ids: string[], explainLang: 'en' | 'id'): Promise<{ words: { id: string; meaning: string; example: string }[] } | { error: string }> {
  const token = await accessToken()
  if (!token) return { error: 'Sign in to use the AI.' }
  try {
    const res = await fetch('/api/vocab', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: 'define', ids: ids.slice(0, DEFINE_BATCH), explainLang }),
    })
    const data = await res.json().catch(() => ({}))
    if (res.ok) return data
    return { error: typeof data.error === 'string' ? data.error : `The server answered HTTP ${res.status}.` }
  } catch {
    return { error: 'The connection dropped. Check your internet and try again.' }
  }
}

export async function deleteWord(id: string): Promise<string | null> {
  if (!supabase) return 'Sync is not set up.'
  const { error } = await supabase.from('saved_words').delete().eq('id', id)
  return error ? error.message : null
}

export async function updateWord(id: string, patch: Pick<Word, 'meaning' | 'example'>): Promise<string | null> {
  if (!supabase) return 'Sync is not set up.'
  const { error } = await supabase.from('saved_words').update(patch).eq('id', id)
  return error ? error.message : null
}

/** Records a review and returns the word with its new schedule. */
export async function reviewWord(w: Word, grade: Grade): Promise<{ word: Word } | { error: string }> {
  if (!supabase) return { error: 'Sync is not set up.' }
  const interval_days = nextInterval(w.interval_days, grade)
  const due_at = dueAfter(interval_days).toISOString()
  const { error } = await supabase.from('saved_words').update({ interval_days, due_at }).eq('id', w.id)
  return error ? { error: error.message } : { word: { ...w, interval_days, due_at } }
}

/** The sentence of a text that contains the word, for an example. */
export function sentenceWith(text: string, word: string): string | null {
  const w = word.trim().toLowerCase()
  if (!w) return null
  const sentences = text.match(/[^.!?]+[.!?]+["”’)]*|[^.!?]+$/g) ?? []
  const escaped = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`(^|[^\\p{L}])${escaped}`, 'iu')
  return sentences.map((s) => s.trim()).find((s) => re.test(s)) ?? null
}
