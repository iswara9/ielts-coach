// Listening practice: parts written by the AI (see api/_lib/listening.ts), read aloud by the device, marked here.
import type { ListeningSet, Part } from '../../api/_lib/listening'
import { accessToken, effectiveStatus, type AttemptStatus } from './attempts'
import { normalizeAnswer } from './reading'
import { assignVoices, type PlayLine, type VoiceLike } from './speech'
import { supabase } from './supabase'

export type { ListeningSet, Part }
export { effectiveStatus }

export const PARTS: { id: Part; label: string; about: string }[] = [
  { id: 1, label: 'Part 1', about: 'Everyday conversation: fill in a form (names, numbers, dates).' },
  { id: 2, label: 'Part 2', about: 'Everyday talk by one speaker: multiple choice and notes.' },
  { id: 3, label: 'Part 3', about: 'Students and a tutor discussing their studies: multiple choice and notes.' },
  { id: 4, label: 'Part 4', about: 'An academic lecture: complete the lecture notes.' },
]
export const isPart = (v: number): v is Part => v === 1 || v === 2 || v === 3 || v === 4

export const TOPICS: Record<Part, string[]> = {
  1: ['joining a community cycling club', 'booking a family holiday cottage', 'enrolling in an evening pottery class', 'reporting a lost bag at a train station', 'hiring a van to move house', 'registering at a new dental surgery', 'booking a venue for a birthday party', 'signing up for a volunteer beach clean-up', 'enquiring about a language exchange programme', 'renting a flat near the university'],
  2: ['a guide introducing a newly opened science museum', 'a radio announcement about a city food festival', 'a talk to new volunteers at a wildlife park', 'an introduction to the facilities of a sports centre', 'a local history walking tour of a harbour town', 'a talk about changes to the town library', 'a briefing for staff at a summer music festival', 'a presentation about a community garden project'],
  3: ['two students and a tutor discussing a presentation on urban beekeeping', 'students planning a survey about how people use public transport', 'two students comparing notes on a field trip to a wetland', 'a student and tutor discussing feedback on a marketing essay', 'students choosing a topic for a psychology experiment on memory', 'students preparing a report on food waste in the canteen'],
  4: ['the history of glass making', 'how sea turtles navigate', 'the psychology of colour in advertising', 'the engineering of ancient Roman roads', 'sleep patterns in teenagers', 'the spread of coffee houses in 17th-century Europe', 'how desert plants store water', 'the development of early aviation', 'the economics of urban bike-sharing schemes'],
}
export const randomTopic = (part: Part) => TOPICS[part][Math.floor(Math.random() * TOPICS[part].length)]

// ---- Stored rows ----

export type Mode = 'test' | 'practice'
export type Responses = Record<string, string>
export type ListeningAnswer = { responses: Responses; correct: number; total: number; mode: Mode }
export type ListeningAttempt = {
  id: string
  created_at: string
  status: AttemptStatus
  band: number | null
  prompt: { part: Part; topic: string; explain_lang: 'en' | 'id'; set?: ListeningSet }
  answer: ListeningAnswer | null
  feedback: { error: string } | null
}

export async function listListening() {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('attempts')
    .select('id, created_at, status, band, part:prompt->part, topic:prompt->>topic, title:prompt->set->>title, correct:answer->correct, total:answer->total')
    .eq('section', 'listening')
    .is('prompt->>mock_id', null) // parts of a mock test are listed with the mock
    .order('created_at', { ascending: false })
    .limit(30)
  if (error) throw new Error(error.message)
  return (data ?? []) as { id: string; created_at: string; status: AttemptStatus; band: number | null; part: Part; topic: string; title: string | null; correct: number | null; total: number | null }[]
}

export async function getListening(id: string): Promise<ListeningAttempt | null> {
  if (!supabase) return null
  const { data, error } = await supabase.from('attempts').select('id, created_at, status, band, prompt, answer, feedback').eq('id', id).eq('section', 'listening').maybeSingle()
  if (error) throw new Error(error.message)
  return data as ListeningAttempt | null
}

export async function createPart(input: { part: Part; topic: string; explainLang: 'en' | 'id'; mockId?: string }): Promise<{ id: string } | { error: string; id?: string }> {
  const token = await accessToken()
  if (!token) return { error: 'Sign in to make listening parts.' }
  try {
    const res = await fetch('/api/listening', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(input) })
    const body = await res.json().catch(() => ({}))
    if (res.ok && typeof body.id === 'string') return { id: body.id }
    return { error: typeof body.error === 'string' ? body.error : `The server answered HTTP ${res.status}.`, id: body.id }
  } catch {
    return { error: 'The connection dropped. The part is usually still written: check "Your listening parts" in a few minutes.' }
  }
}

export async function saveListeningResult(id: string, answer: ListeningAnswer, band: number): Promise<string | null> {
  if (!supabase) return 'Sync is not set up.'
  const { error } = await supabase.from('attempts').update({ status: 'done', answer, band }).eq('id', id)
  return error ? error.message : null
}

export async function resetListening(id: string): Promise<string | null> {
  if (!supabase) return 'Sync is not set up.'
  const { error } = await supabase.from('attempts').update({ status: 'draft', answer: null, band: null }).eq('id', id)
  return error ? error.message : null
}

// ---- Answers in progress, on this device ----

export type ListeningDraft = { responses: Responses; mode: Mode; played: boolean }
const draftKey = (id: string) => `ielts-coach-listening:${id}`
export function loadListeningDraft(id: string): ListeningDraft | null {
  try {
    const raw = localStorage.getItem(draftKey(id))
    return raw ? (JSON.parse(raw) as ListeningDraft) : null
  } catch {
    return null
  }
}
export function saveListeningDraft(id: string, d: ListeningDraft) {
  try {
    localStorage.setItem(draftKey(id), JSON.stringify(d))
  } catch {
    /* storage unavailable */
  }
}
export function clearListeningDraft(id: string) {
  try {
    localStorage.removeItem(draftKey(id))
  } catch {
    /* nothing to clear */
  }
}

// ---- Questions and marking ----

export type LQuestion =
  | { key: string; n: number; kind: 'choice'; question: string; options: string[]; answer: number; evidence: string; explanation: string }
  | { key: string; n: number; kind: 'completion'; prompt: string; answer: string; accepted: string[]; evidence: string; explanation: string }

export function questionsOf(set: ListeningSet): LQuestion[] {
  let n = 0
  return [
    ...set.choice_questions.map((q, i) => ({ key: `m-${i}`, n: ++n, kind: 'choice' as const, ...q })),
    ...set.completion_questions.map((q, i) => ({ key: `g-${i}`, n: ++n, kind: 'completion' as const, ...q })),
  ]
}

/** Words and numbers in an answer, as the instructions count them ("£45", "15th" are numbers). */
export function answerShape(answer: string) {
  const tokens = answer.trim().split(/\s+/).filter(Boolean)
  const isNum = (t: string) => /\d/.test(t)
  return { words: tokens.filter((t) => !isNum(t)).length, numbers: tokens.filter(isNum).length }
}

export const limitText = (n: number) => `${n === 1 ? 'ONE WORD' : n === 2 ? 'NO MORE THAN TWO WORDS' : 'NO MORE THAN THREE WORDS'} AND/OR A NUMBER`

export function markListening(q: LQuestion, response: string | undefined, wordLimit: number): { correct: boolean; note?: string } {
  const given = (response ?? '').trim()
  if (!given) return { correct: false, note: 'No answer' }
  if (q.kind === 'choice') return { correct: given === String(q.answer) }
  const shape = answerShape(given)
  if (shape.words > wordLimit || shape.numbers > 1) return { correct: false, note: 'Over the word limit: in the test that is marked wrong' }
  return { correct: [q.answer, ...q.accepted].map(normalizeAnswer).includes(normalizeAnswer(given)) }
}

export function scoreListening(set: ListeningSet, responses: Responses) {
  const qs = questionsOf(set)
  return { correct: qs.filter((q) => markListening(q, responses[q.key], set.word_limit).correct).length, total: qs.length }
}

// IELTS Listening: raw score out of 40 to band (the commonly published conversion).
const BAND_TABLE: [number, number][] = [[39, 9], [37, 8.5], [35, 8], [32, 7.5], [30, 7], [26, 6.5], [23, 6], [18, 5.5], [16, 5], [13, 4.5], [10, 4], [8, 3.5], [6, 3], [4, 2.5], [1, 1]]
export function listeningBand(correct: number, total: number): number {
  if (!total) return 0
  const raw = Math.round((correct / total) * 40)
  for (const [min, band] of BAND_TABLE) if (raw >= min) return band
  return 0
}

// ---- Audio and transcript ----

/** The narrator's introduction, then the script, each line with its speaker's voice. */
export function buildLines(set: ListeningSet, voices: VoiceLike[]): PlayLine[] {
  const picks = assignVoices([...set.speakers, { id: 'N', gender: 'female', accent: 'british' }], voices)
  return [
    { speaker: 'N', pick: picks.N, text: `Part ${set.part}. ${set.context}` },
    ...set.lines.map((l) => ({ speaker: l.speaker, pick: picks[l.speaker], text: l.text })),
  ]
}

const normLine = (s: string) => s.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim()

/** Which script line each question's evidence comes from. */
export function evidenceLines(set: ListeningSet, questions: LQuestion[]): Map<number, number[]> {
  const byLine = new Map<number, number[]>()
  for (const q of questions) {
    const ev = normLine(q.evidence.replace(/^[\s"'“‘]+|[\s"'”’.…,]+$/g, ''))
    const i = set.lines.findIndex((l) => normLine(l.text).includes(ev))
    if (i >= 0) byLine.set(i, [...(byLine.get(i) ?? []), q.n])
  }
  return byLine
}

