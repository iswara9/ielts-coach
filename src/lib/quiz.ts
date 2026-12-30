// C1–C2 vocabulary quizzes (see api/_lib/vocabquiz.ts): written by the AI, answered and marked here.
import type { QuizItem, SentenceResult } from '../../api/_lib/vocabquiz'
import { accessToken, effectiveStatus, type AttemptStatus } from './attempts'
import { supabase } from './supabase'

export type { QuizItem }
export { effectiveStatus }
export type Level = 'C1' | 'C2' | 'mixed'
export const LEVELS: { id: Level; label: string; about: string }[] = [
  { id: 'mixed', label: 'C1 + C2', about: 'A mix: about half advanced, half very advanced.' },
  { id: 'C1', label: 'C1', about: 'Advanced words for band 7: precise, common in good essays.' },
  { id: 'C2', label: 'C2', about: 'Very advanced words for band 8+.' },
]

export type SentenceCheck = SentenceResult & { sentence: string }
export type QuizFeedback = { checks: Record<string, SentenceCheck>; check_count: number; model?: string }
export type QuizAnswer = { choices: (number | null)[]; correct: number; total: number }

export type QuizAttempt = {
  id: string
  created_at: string
  status: AttemptStatus
  prompt: { level: Level; explain_lang: 'en' | 'id'; items?: QuizItem[] }
  answer: QuizAnswer | null
  feedback: QuizFeedback | { error: string } | null
}

export const isQuizFeedback = (f: QuizAttempt['feedback']): f is QuizFeedback => !!f && 'checks' in f

export async function listQuizzes(): Promise<{ id: string; created_at: string; status: AttemptStatus; level: Level; correct: number | null; total: number | null }[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('attempts')
    .select('id, created_at, status, level:prompt->>level, correct:answer->correct, total:answer->total')
    .eq('section', 'vocab')
    .order('created_at', { ascending: false })
    .limit(20)
  if (error) throw new Error(error.message)
  return (data ?? []) as never
}

export async function getQuiz(id: string): Promise<QuizAttempt | null> {
  if (!supabase) return null
  const { data, error } = await supabase.from('attempts').select('id, created_at, status, prompt, answer, feedback').eq('id', id).eq('section', 'vocab').maybeSingle()
  if (error) throw new Error(error.message)
  return data as QuizAttempt | null
}

async function post<T>(body: unknown): Promise<T | { error: string; id?: string }> {
  const token = await accessToken()
  if (!token) return { error: 'Sign in to use quizzes.' }
  try {
    const res = await fetch('/api/vocab', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body) })
    const data = await res.json().catch(() => ({}))
    if (res.ok) return data as T
    return { error: typeof data.error === 'string' ? data.error : `The server answered HTTP ${res.status}.`, id: data.id }
  } catch {
    return { error: 'The connection dropped. Check your internet and try again.' }
  }
}

/** Asks the server for a new quiz. Takes about a minute. */
export const createQuiz = (level: Level, explainLang: 'en' | 'id') => post<{ id: string }>({ action: 'quiz', level, explainLang })

/** Sends the learner's sentences (null where none was written) for feedback. */
export const checkQuizSentences = (id: string, sentences: (string | null)[], explainLang: 'en' | 'id') =>
  post<{ feedback: QuizFeedback }>({ action: 'check', id, sentences, explainLang })

export async function saveQuizAnswers(id: string, choices: (number | null)[], items: QuizItem[]): Promise<{ answer: QuizAnswer } | { error: string }> {
  if (!supabase) return { error: 'Sync is not set up.' }
  const answer: QuizAnswer = { choices, correct: items.filter((it, i) => choices[i] === it.answer).length, total: items.length }
  const { error } = await supabase.from('attempts').update({ status: 'done', answer }).eq('id', id)
  return error ? { error: error.message } : { answer }
}

// Choices and sentences in progress stay on this device until they are saved.
export type QuizDraft = { choices: (number | null)[]; sentences: string[] }
const key = (id: string) => `ielts-coach-quiz:${id}`
export function loadQuizDraft(id: string): QuizDraft | null {
  try {
    const raw = localStorage.getItem(key(id))
    return raw ? (JSON.parse(raw) as QuizDraft) : null
  } catch {
    return null
  }
}
export function saveQuizDraft(id: string, d: QuizDraft) {
  try {
    localStorage.setItem(key(id), JSON.stringify(d))
  } catch {
    /* storage unavailable */
  }
}
