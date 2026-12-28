import type { Feedback } from '../../api/_lib/feedback'
import { supabase } from './supabase'

export type { Feedback }
export { countWords, SUBMIT_MAX_WORDS, SUBMIT_MIN_WORDS, TASK2_MIN_WORDS } from '../../api/_lib/text'

export const TASK2_MINUTES = 40

export type Task2Prompt = { id: string; type: string; topic: string; question: string }

// Original questions in the style of IELTS Academic Task 2, covering the five common essay types.
export const TASK2_PROMPTS: Task2Prompt[] = [
  { id: 't2-01', type: 'Opinion', topic: 'Technology', question: "Some people think that the growing use of smartphones is harming young people's ability to communicate face to face. To what extent do you agree or disagree?" },
  { id: 't2-02', type: 'Discussion', topic: 'Education', question: 'Some people believe that university students should pay the full cost of their studies, while others think that the government should pay. Discuss both views and give your own opinion.' },
  { id: 't2-03', type: 'Advantages and disadvantages', topic: 'Work', question: 'More and more people are choosing to work from home rather than in an office. Do the advantages of this trend outweigh the disadvantages?' },
  { id: 't2-04', type: 'Problem and solution', topic: 'Cities', question: 'In many cities, traffic congestion is becoming a serious problem. What are the causes of this problem, and what measures could be taken to solve it?' },
  { id: 't2-05', type: 'Two-part question', topic: 'Society', question: 'Many people today prefer to live alone rather than with family or friends. Why is this the case? Is this a positive or a negative development?' },
  { id: 't2-06', type: 'Opinion', topic: 'Health', question: 'Governments should make unhealthy foods more expensive by adding a special tax to them. To what extent do you agree or disagree?' },
  { id: 't2-07', type: 'Discussion', topic: 'Culture', question: 'Some people think that museums and art galleries should be free for everyone, while others believe visitors should pay an entrance fee. Discuss both views and give your own opinion.' },
  { id: 't2-08', type: 'Advantages and disadvantages', topic: 'Tourism', question: 'International tourism has grown rapidly in recent decades. Do the benefits of international tourism for local communities outweigh the drawbacks?' },
  { id: 't2-09', type: 'Problem and solution', topic: 'Work', question: 'In some countries, young people find it difficult to get their first job after finishing their education. Why is this happening, and what can be done to help them?' },
  { id: 't2-10', type: 'Opinion', topic: 'Education', question: 'Schools should teach practical skills such as managing money and cooking, rather than focusing only on academic subjects. To what extent do you agree or disagree?' },
  { id: 't2-11', type: 'Two-part question', topic: 'Technology', question: 'Artificial intelligence can now do many tasks that people used to do. Which jobs are most likely to be affected? How should societies prepare for these changes?' },
  { id: 't2-12', type: 'Discussion', topic: 'Environment', question: 'Some people say that individuals can do little to protect the environment and that only governments and large companies can make a difference. Others disagree. Discuss both views and give your own opinion.' },
]

export const CUSTOM_ID = 'custom'

export function findPrompt(id: string | undefined): Task2Prompt | null {
  return TASK2_PROMPTS.find((p) => p.id === id) ?? null
}

/** A different suggested question each day. */
export function promptOfTheDay(now = new Date()): Task2Prompt {
  const day = Math.floor((now.getTime() - new Date(now.getFullYear(), 0, 0).getTime()) / 86_400_000)
  return TASK2_PROMPTS[day % TASK2_PROMPTS.length]
}

// ---- Drafts: kept on this device so a reload or a failed grade never loses an essay ----

export type Draft = { question: string; essay: string; startedAt: number | null }
const draftKey = (promptId: string) => `ielts-coach-draft:${promptId}`

export function loadDraft(promptId: string): Draft | null {
  try {
    const raw = localStorage.getItem(draftKey(promptId))
    return raw ? (JSON.parse(raw) as Draft) : null
  } catch {
    return null
  }
}

export function saveDraft(promptId: string, draft: Draft) {
  try {
    localStorage.setItem(draftKey(promptId), JSON.stringify(draft))
  } catch {
    /* storage full or unavailable: the essay is still on screen */
  }
}

export function clearDraft(promptId: string) {
  try {
    localStorage.removeItem(draftKey(promptId))
  } catch {
    /* nothing to clear */
  }
}

// ---- Attempts: graded essays stored in Supabase ----

export type StoredFeedback = Feedback & { overall_band: number; model: string; explain_lang: 'en' | 'id'; target_band: number | null }

export type Attempt = {
  id: string
  created_at: string
  status: 'draft' | 'grading' | 'done' | 'failed'
  band: number | null
  prompt: { id: string | null; question: string }
  answer: { essay: string; words: number; minutes: number | null }
  feedback: StoredFeedback | { error: string } | null
}

/** A row stuck in "grading" this long means the server stopped before saving a result. */
const STALE_MS = 6 * 60_000
export function effectiveStatus(a: Pick<Attempt, 'status' | 'created_at'>): Attempt['status'] {
  return a.status === 'grading' && Date.now() - Date.parse(a.created_at) > STALE_MS ? 'failed' : a.status
}

export function isFeedback(f: Attempt['feedback']): f is StoredFeedback {
  return !!f && 'overall_band' in f
}

export async function listAttempts(): Promise<Attempt[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('attempts')
    .select('id, created_at, status, band, prompt, answer')
    .eq('section', 'writing')
    .order('created_at', { ascending: false })
    .limit(30)
  if (error) throw new Error(error.message)
  return (data ?? []) as Attempt[]
}

export async function getAttempt(id: string): Promise<Attempt | null> {
  if (!supabase) return null
  const { data, error } = await supabase.from('attempts').select('*').eq('id', id).maybeSingle()
  if (error) throw new Error(error.message)
  return data as Attempt | null
}

export type SubmitInput = {
  question: string
  promptId: string | null
  essay: string
  minutes: number | null
  explainLang: 'en' | 'id'
  targetBand: number | null
}

/** Sends the essay for grading. Takes about a minute. */
export async function submitEssay(input: SubmitInput): Promise<{ id: string } | { error: string; id?: string }> {
  if (!supabase) return { error: 'Sync is not set up, so essays cannot be graded yet.' }
  const { data } = await supabase.auth.getSession() // refreshes the token if it is about to expire
  const token = data.session?.access_token
  if (!token) return { error: 'Sign in to get feedback on your essays.' }
  try {
    const res = await fetch('/api/grade', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify(input),
    })
    const body = await res.json().catch(() => ({}))
    if (res.ok && typeof body.id === 'string') return { id: body.id }
    return { error: typeof body.error === 'string' ? body.error : `The server answered HTTP ${res.status}.`, id: body.id }
  } catch {
    return {
      error: 'The connection dropped while grading. Grading usually finishes anyway: check "Your essays" in a minute.',
    }
  }
}
