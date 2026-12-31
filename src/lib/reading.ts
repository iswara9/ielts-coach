// Reading practice: sets written by the AI (see api/_lib/reading.ts), taken and marked in the app.
import type { Focus, ReadingSet } from '../../api/_lib/reading'
import { accessToken, effectiveStatus, type AttemptStatus } from './attempts'
import { countWords } from '../../api/_lib/text'
import { supabase } from './supabase'

export type { Focus, ReadingSet }
export { effectiveStatus }

export const READING_MINUTES = 20

export const FOCUSES: { id: Focus; label: string; about: string }[] = [
  { id: 'mixed', label: 'Mixed', about: 'Headings, True/False/Not Given and gap filling, like a real passage.' },
  { id: 'headings', label: 'Matching headings', about: 'Pick the heading that sums up each paragraph, plus a few True/False/Not Given.' },
  { id: 'tfng', label: 'True / False / Not Given', about: '13 statements to check against the passage.' },
  { id: 'completion', label: 'Fill the gaps', about: 'Complete sentences with words from the passage, plus a few True/False/Not Given.' },
]
export const isFocus = (v: string | null): v is Focus => FOCUSES.some((f) => f.id === v)
export const focusLabel = (f: Focus) => FOCUSES.find((x) => x.id === f)?.label ?? f

// Academic topics in the range real passages cover. Learners can type their own instead.
export const TOPICS = [
  'how cities are adapting to extreme heat', 'the history of paper money', 'how honeybees communicate', 'why some languages disappear',
  'the invention of the printing press', 'sleep and memory', 'the rise of vertical farming', 'how glaciers shape landscapes',
  'the psychology of habits', 'the development of the bicycle', 'coral reefs under pressure', 'the history of timekeeping',
  'how children learn to read', 'the economics of fast fashion', 'migration of birds', 'the origins of chess',
  'predicting earthquakes', 'plastic recycling: promises and limits', 'how music affects the brain', 'the history of vaccination',
  'desert cities and water supply', 'the archaeology of shipwrecks', 'animal intelligence', 'the spread of tea around the world',
  'renewable energy storage', 'the design of public libraries', 'how volcanoes affect climate', 'the role of play in animals',
]
export const randomTopic = () => TOPICS[Math.floor(Math.random() * TOPICS.length)]

// ---- Stored rows ----

export type ReadingPrompt = { focus: Focus; topic: string; explain_lang: 'en' | 'id'; set?: ReadingSet; model?: string; mock_id?: string }
export type Responses = Record<string, string>
export type TypeScore = Partial<Record<Question['kind'], [correct: number, total: number]>>
export type ReadingAnswer = { responses: Responses; correct: number; total: number; by_type?: TypeScore; minutes: number | null }

export type ReadingAttempt = {
  id: string
  created_at: string
  status: AttemptStatus
  band: number | null
  prompt: ReadingPrompt
  answer: ReadingAnswer | null
  feedback: { error: string } | null
}

export async function listReading(): Promise<ReadingAttempt[]> {
  if (!supabase) return []
  // The set itself is large: leave it out of the list.
  const { data, error } = await supabase
    .from('attempts')
    .select('id, created_at, status, band, focus:prompt->>focus, topic:prompt->>topic, correct:answer->correct, total:answer->total')
    .eq('section', 'reading')
    .is('prompt->>mock_id', null) // parts of a mock test are listed with the mock
    .order('created_at', { ascending: false })
    .limit(30)
  if (error) throw new Error(error.message)
  return (data ?? []).map((r) => ({
    id: r.id, created_at: r.created_at, status: r.status, band: r.band,
    prompt: { focus: r.focus, topic: r.topic, explain_lang: 'en' },
    answer: r.correct === null || r.correct === undefined ? null : { responses: {}, correct: Number(r.correct), total: Number(r.total), minutes: null },
    feedback: null,
  })) as ReadingAttempt[]
}

export async function getReading(id: string): Promise<ReadingAttempt | null> {
  if (!supabase) return null
  const { data, error } = await supabase.from('attempts').select('*').eq('id', id).eq('section', 'reading').maybeSingle()
  if (error) throw new Error(error.message)
  return data as ReadingAttempt | null
}

/** Asks the server to write a new set. Takes about a minute. */
export async function createSet(input: { focus: Focus; topic: string; explainLang: 'en' | 'id'; mockId?: string }): Promise<{ id: string } | { error: string; id?: string }> {
  const token = await accessToken()
  if (!token) return { error: 'Sign in to make reading sets.' }
  try {
    const res = await fetch('/api/reading', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify(input),
    })
    const body = await res.json().catch(() => ({}))
    if (res.ok && typeof body.id === 'string') return { id: body.id }
    return { error: typeof body.error === 'string' ? body.error : `The server answered HTTP ${res.status}.`, id: body.id }
  } catch {
    return { error: 'The connection dropped. The set is usually still written: check "Your reading sets" in a minute.' }
  }
}

/** Stores the learner's answers and score on the row. */
export async function saveResult(id: string, answer: ReadingAnswer, band: number): Promise<string | null> {
  if (!supabase) return 'Sync is not set up.'
  const { error } = await supabase.from('attempts').update({ status: 'done', answer, band }).eq('id', id)
  return error ? error.message : null
}

/** Clears the answers so the same set can be taken again. */
export async function resetSet(id: string): Promise<string | null> {
  if (!supabase) return 'Sync is not set up.'
  const { error } = await supabase.from('attempts').update({ status: 'draft', answer: null, band: null }).eq('id', id)
  return error ? error.message : null
}

// ---- Answers in progress: kept on this device ----

export type ReadingDraft = { responses: Responses; startedAt: number }
const draftKey = (id: string) => `ielts-coach-reading:${id}`

export function loadReadingDraft(id: string): ReadingDraft | null {
  try {
    const raw = localStorage.getItem(draftKey(id))
    return raw ? (JSON.parse(raw) as ReadingDraft) : null
  } catch {
    return null
  }
}
export function saveReadingDraft(id: string, d: ReadingDraft) {
  try {
    localStorage.setItem(draftKey(id), JSON.stringify(d))
  } catch {
    /* storage unavailable: answers stay on screen */
  }
}
export function clearReadingDraft(id: string) {
  try {
    localStorage.removeItem(draftKey(id))
  } catch {
    /* nothing to clear */
  }
}

// ---- Questions and marking ----

export type Question =
  | { key: string; n: number; kind: 'heading'; paragraph: string; answer: string; explanation: string }
  | { key: string; n: number; kind: 'tfng'; statement: string; answer: 'TRUE' | 'FALSE' | 'NOT GIVEN'; paragraph: string | null; evidence: string; explanation: string }
  | { key: string; n: number; kind: 'completion'; sentence: string; answer: string; accepted: string[]; paragraph: string; evidence: string; explanation: string }

/** Every question in test order, numbered from 1. */
export function questionsOf(set: ReadingSet): Question[] {
  const qs: Question[] = []
  let n = 0
  for (const q of set.heading_questions) qs.push({ key: `h-${q.paragraph}`, n: ++n, kind: 'heading', ...q })
  set.tfng_questions.forEach((q, i) => qs.push({ key: `t-${i}`, n: ++n, kind: 'tfng', ...q }))
  set.completion_questions.forEach((q, i) => qs.push({ key: `c-${i}`, n: ++n, kind: 'completion', ...q }))
  return qs
}

/** Lower case, no surrounding punctuation, no leading article, single spaces. */
export function normalizeAnswer(s: string): string {
  return s
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[^\p{L}\p{N}'\- ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(the|a|an) /, '')
}

export type Mark = { correct: boolean; note?: string }

export function markQuestion(q: Question, response: string | undefined, wordLimit: number): Mark {
  const given = (response ?? '').trim()
  if (!given) return { correct: false, note: 'No answer' }
  if (q.kind !== 'completion') return { correct: given === q.answer }
  if (countWords(given) > wordLimit) return { correct: false, note: `Over the ${wordLimit}-word limit: in the test that is marked wrong` }
  const ok = [q.answer, ...q.accepted].map(normalizeAnswer).includes(normalizeAnswer(given))
  return { correct: ok }
}

export function score(set: ReadingSet, responses: Responses) {
  const qs = questionsOf(set)
  const correct = qs.filter((q) => markQuestion(q, responses[q.key], set.completion_word_limit).correct).length
  return { correct, total: qs.length }
}

/** Correct and total per question type, kept with the result for the Progress page. */
export function scoreByType(set: ReadingSet, responses: Responses): TypeScore {
  const out: TypeScore = {}
  for (const q of questionsOf(set)) {
    const [c, t] = out[q.kind] ?? [0, 0]
    out[q.kind] = [c + (markQuestion(q, responses[q.key], set.completion_word_limit).correct ? 1 : 0), t + 1]
  }
  return out
}

// IELTS Academic Reading: raw score out of 40 to band (the commonly published conversion).
const BAND_TABLE: [number, number][] = [
  [39, 9], [37, 8.5], [35, 8], [33, 7.5], [30, 7], [27, 6.5], [23, 6], [19, 5.5], [15, 5], [13, 4.5], [10, 4], [8, 3.5], [6, 3], [4, 2.5], [1, 1],
]
export function bandFromRaw40(raw: number): number {
  for (const [min, band] of BAND_TABLE) if (raw >= min) return band
  return 0
}
/** A rough band: one passage scaled up to the 40 questions of a full test. */
export function roughBand(correct: number, total: number): number {
  return total ? bandFromRaw40(Math.round((correct / total) * 40)) : 0
}
