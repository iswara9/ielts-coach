// Speaking practice: answers recorded as text on the device, graded through /api/speaking.
import type { SpeakingFeedback } from '../../api/_lib/speaking'
import { accessToken, effectiveStatus, type AttemptStatus } from './attempts'
import type { Mode } from './speakingBank'
import { supabase } from './supabase'

export { effectiveStatus }
export type SpokenAnswer = { part: 1 | 2 | 3; question: string; transcript: string; seconds: number; words: number; longPauses: number }
export type StoredSpeakingFeedback = SpeakingFeedback & { overall_band: number; model: string; explain_lang: 'en' | 'id'; target_band: number | null }
export type SpeakingAttempt = {
  id: string
  created_at: string
  status: AttemptStatus
  band: number | null
  prompt: { mode: Mode; topic: string; cue: string | null }
  answer: { answers: SpokenAnswer[] }
  feedback: StoredSpeakingFeedback | { error: string } | null
}
export const isSpeakingFeedback = (f: SpeakingAttempt['feedback']): f is StoredSpeakingFeedback => !!f && 'overall_band' in f

export const MODES: { id: Mode; label: string; about: string }[] = [
  { id: 'part1', label: 'Part 1', about: 'Questions about you and familiar topics. 4–5 minutes.' },
  { id: 'part2', label: 'Part 2', about: 'A cue card: 1 minute to prepare, then speak for up to 2 minutes.' },
  { id: 'part3', label: 'Part 3', about: 'A discussion of more abstract ideas. 4–5 minutes.' },
  { id: 'full', label: 'Full test', about: 'All three parts, as in the exam. 11–14 minutes.' },
]
export const isMode = (v: string | null): v is Mode => MODES.some((m) => m.id === v)

export async function submitSpeaking(input: { mode: Mode; topic: string; cue: string | null; answers: SpokenAnswer[]; explainLang: 'en' | 'id'; targetBand: number | null }): Promise<{ id: string } | { error: string; id?: string }> {
  const token = await accessToken()
  if (!token) return { error: 'Sign in to get feedback.' }
  try {
    const res = await fetch('/api/speaking', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(input) })
    const body = await res.json().catch(() => ({}))
    if (res.ok && typeof body.id === 'string') return { id: body.id }
    return { error: typeof body.error === 'string' ? body.error : `The server answered HTTP ${res.status}.`, id: body.id }
  } catch {
    return { error: 'The connection dropped while grading. Grading usually finishes anyway: check "Your speaking tests" in a minute.' }
  }
}

export async function listSpeaking() {
  if (!supabase) return []
  const { data, error } = await supabase.from('attempts').select('id, created_at, status, band, mode:prompt->>mode, topic:prompt->>topic').eq('section', 'speaking').order('created_at', { ascending: false }).limit(30)
  if (error) throw new Error(error.message)
  return (data ?? []) as { id: string; created_at: string; status: AttemptStatus; band: number | null; mode: Mode; topic: string }[]
}

export async function getSpeaking(id: string): Promise<SpeakingAttempt | null> {
  if (!supabase) return null
  const { data, error } = await supabase.from('attempts').select('id, created_at, status, band, prompt, answer, feedback').eq('id', id).eq('section', 'speaking').maybeSingle()
  if (error) throw new Error(error.message)
  return data as SpeakingAttempt | null
}

/** Answers in progress stay on the device, so a reload does not lose a test. */
const KEY = 'ielts-coach-speaking'
export type SpeakingDraft = { mode: Mode; topic: string; cue: string | null; questions: { part: 1 | 2 | 3; question: string }[]; answers: SpokenAnswer[] }
export function loadSpeakingDraft(): SpeakingDraft | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null') as SpeakingDraft | null
  } catch {
    return null
  }
}
export function saveSpeakingDraft(d: SpeakingDraft | null) {
  try {
    if (d) localStorage.setItem(KEY, JSON.stringify(d))
    else localStorage.removeItem(KEY)
  } catch {
    /* storage unavailable */
  }
}
