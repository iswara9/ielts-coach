// Full mock test: one `attempts` row (section "mock") that ties together normal practice rows
// (4 Listening parts, 3 Reading passages, a Task 2 essay, a full Speaking test) through their
// prompt.mock_id. The stage the learner is at is worked out from those rows and the mock's flags.
import { accessToken, effectiveStatus, type AttemptStatus } from './attempts'
import { listeningBand, questionsOf as listeningQuestions, randomTopic as listeningTopic, type ListeningAttempt, type Part } from './listening'
import { questionsOf as readingQuestions, roughBand, TOPICS as READING_TOPICS, type ReadingAttempt } from './reading'
import { supabase } from './supabase'
import { TASK2_PROMPTS, type Task2Prompt } from './writing'

export { effectiveStatus }
export const LISTENING_PARTS: Part[] = [1, 2, 3, 4]
export const READING_PASSAGES = 3
export const READING_MOCK_MINUTES = 60
export const WRITING_MOCK_MINUTES = 40

export type MockPrompt = {
  kind: 'academic'
  explain_lang: 'en' | 'id'
  writing: Task2Prompt
  reading_topics: string[]
  listening_topics: Record<Part, string>
}
/** Progress through the test; times are epoch milliseconds. */
export type MockFlags = {
  listening_started?: number
  reading_started?: number
  reading_closed?: boolean
  writing_started?: number
  writing_done?: boolean
  writing_skipped?: boolean
  speaking_started?: number
  speaking_done?: boolean
  speaking_skipped?: boolean
}
export type SectionScore = { correct: number; total: number; band: number }
export type MockResult = { listening: SectionScore | null; reading: SectionScore | null; writing: number | null; speaking: number | null; overall: number | null }
export type MockAttempt = {
  id: string
  created_at: string
  status: AttemptStatus
  band: number | null
  prompt: MockPrompt
  answer: MockFlags | null
  feedback: MockResult | null
}
/** Any practice row that belongs to a mock. */
export type MockPart = {
  id: string
  created_at: string
  section: 'listening' | 'reading' | 'writing' | 'speaking'
  status: AttemptStatus
  band: number | null
  prompt: Record<string, unknown> & { mock_id: string; part?: number }
  answer: Record<string, unknown> | null
  feedback: Record<string, unknown> | null
}

const shuffle = <T,>(list: T[], rnd = Math.random) => [...list].map((v) => [rnd(), v] as const).sort((a, b) => a[0] - b[0]).map(([, v]) => v)

export function planMock(explainLang: 'en' | 'id', rnd = Math.random): MockPrompt {
  return {
    kind: 'academic',
    explain_lang: explainLang,
    writing: shuffle(TASK2_PROMPTS, rnd)[0],
    reading_topics: shuffle(READING_TOPICS, rnd).slice(0, READING_PASSAGES),
    listening_topics: { 1: listeningTopic(1), 2: listeningTopic(2), 3: listeningTopic(3), 4: listeningTopic(4) },
  }
}

const SCHEMA_HINT = 'The database does not accept mock tests yet: run supabase/schema.sql again in the Supabase SQL Editor.'

export async function createMock(explainLang: 'en' | 'id'): Promise<{ id: string } | { error: string }> {
  if (!supabase) return { error: 'Sync is not set up.' }
  if (!(await accessToken())) return { error: 'Sign in to take a mock test.' }
  const { data, error } = await supabase
    .from('attempts')
    .insert({ exam: 'IELTS', section: 'mock', task_type: 'academic', prompt: planMock(explainLang), answer: {}, status: 'draft' })
    .select('id')
    .single()
  if (error) return { error: error.code === '23514' ? SCHEMA_HINT : error.message }
  return { id: data.id as string }
}

export async function listMocks() {
  if (!supabase) return []
  const { data, error } = await supabase.from('attempts').select('id, created_at, status, band, answer').eq('section', 'mock').order('created_at', { ascending: false }).limit(20)
  if (error) throw new Error(error.message)
  return (data ?? []) as Pick<MockAttempt, 'id' | 'created_at' | 'status' | 'band' | 'answer'>[]
}

export async function getMock(id: string): Promise<MockAttempt | null> {
  if (!supabase) return null
  const { data, error } = await supabase.from('attempts').select('id, created_at, status, band, prompt, answer, feedback').eq('id', id).eq('section', 'mock').maybeSingle()
  if (error) throw new Error(error.message)
  return data as MockAttempt | null
}

export async function getMockParts(id: string): Promise<MockPart[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('attempts')
    .select('id, created_at, section, status, band, prompt, answer, feedback')
    .eq('prompt->>mock_id', id)
    .order('created_at', { ascending: true })
  if (error) throw new Error(error.message)
  return (data ?? []) as MockPart[]
}

/** Saves new flags (merged with the ones given) and returns the merged flags. */
export async function updateMockFlags(id: string, current: MockFlags | null, patch: MockFlags): Promise<{ flags: MockFlags } | { error: string }> {
  if (!supabase) return { error: 'Sync is not set up.' }
  const flags = { ...(current ?? {}), ...patch }
  const { error } = await supabase.from('attempts').update({ answer: flags }).eq('id', id)
  return error ? { error: error.message } : { flags }
}

export async function finishMock(id: string, result: MockResult): Promise<string | null> {
  if (!supabase) return 'Sync is not set up.'
  const { error } = await supabase.from('attempts').update({ status: 'done', band: result.overall, feedback: result }).eq('id', id)
  return error ? error.message : null
}

// ---- Working out where the learner is ----

const live = (p: MockPart) => effectiveStatus(p) !== 'failed'

export type Sections = {
  /** The usable part for each Listening part number (the newest that has not failed). */
  listening: Map<Part, MockPart>
  /** Listening parts that only have failed attempts so far. */
  listeningFailed: Part[]
  reading: MockPart[]
  readingFailed: number
  writing: MockPart | null
  writingFailed: boolean
  speaking: MockPart | null
  speakingFailed: boolean
}

export function sortParts(parts: MockPart[]): Sections {
  const listening = new Map<Part, MockPart>()
  const listeningFailed: Part[] = []
  for (const n of LISTENING_PARTS) {
    const mine = parts.filter((p) => p.section === 'listening' && p.prompt.part === n)
    const ok = mine.filter(live)
    if (ok.length) listening.set(n, ok[ok.length - 1])
    else if (mine.length) listeningFailed.push(n)
  }
  const readingAll = parts.filter((p) => p.section === 'reading')
  const reading = readingAll.filter(live).slice(0, READING_PASSAGES)
  const newest = (section: MockPart['section']) => {
    const mine = parts.filter((p) => p.section === section)
    const ok = mine.filter(live)
    return { part: ok[ok.length - 1] ?? null, failed: mine.length > 0 && ok.length === 0 }
  }
  const w = newest('writing')
  const s = newest('speaking')
  return {
    listening,
    listeningFailed,
    reading,
    readingFailed: readingAll.length - readingAll.filter(live).length,
    writing: w.part,
    writingFailed: w.failed,
    speaking: s.part,
    speakingFailed: s.failed,
  }
}

export type Stage =
  | { kind: 'prepare' }
  | { kind: 'intro'; section: 'listening' | 'reading' | 'writing' | 'speaking' }
  | { kind: 'listening'; part: MockPart; index: number }
  | { kind: 'reading-wait' }
  | { kind: 'reading'; part: MockPart; index: number; deadline: number }
  | { kind: 'reading-close' }
  | { kind: 'writing' }
  | { kind: 'speaking' }
  | { kind: 'results' }

export function stageOf(flags: MockFlags | null, s: Sections, now: number): Stage {
  const f = flags ?? {}
  const listeningReady = LISTENING_PARTS.every((n) => s.listening.get(n)?.status === 'draft' || s.listening.get(n)?.status === 'done')
  if (!f.listening_started) return listeningReady ? { kind: 'intro', section: 'listening' } : { kind: 'prepare' }
  const nextListening = LISTENING_PARTS.findIndex((n) => s.listening.get(n)?.status === 'draft')
  if (nextListening >= 0) return { kind: 'listening', part: s.listening.get(LISTENING_PARTS[nextListening])!, index: nextListening }

  const readingReady = s.reading.length === READING_PASSAGES && s.reading.every((p) => p.status === 'draft' || p.status === 'done')
  if (!f.reading_started) return readingReady ? { kind: 'intro', section: 'reading' } : { kind: 'reading-wait' }
  if (!f.reading_closed) {
    const deadline = f.reading_started + READING_MOCK_MINUTES * 60_000
    const next = s.reading.findIndex((p) => p.status === 'draft')
    if (next >= 0 && now < deadline) return { kind: 'reading', part: s.reading[next], index: next, deadline }
    return { kind: 'reading-close' }
  }

  if (!f.writing_started) return { kind: 'intro', section: 'writing' }
  if (!f.writing_done) return { kind: 'writing' }
  if (!f.speaking_started) return { kind: 'intro', section: 'speaking' }
  if (!f.speaking_done) return { kind: 'speaking' }
  return { kind: 'results' }
}

// ---- Scores ----

/** IELTS rounding of an average: .25 goes up to .5, .75 up to the next whole band. */
export function roundBand(avg: number): number {
  const whole = Math.floor(avg)
  const frac = avg - whole
  return whole + (frac < 0.25 ? 0 : frac < 0.75 ? 0.5 : 1)
}

const answered = (p: MockPart) => p.answer as { correct?: number; total?: number } | null

export function scoreMock(flags: MockFlags | null, s: Sections): MockResult {
  let listening: SectionScore | null = null
  if (s.listening.size === LISTENING_PARTS.length) {
    let correct = 0
    let total = 0
    for (const p of s.listening.values()) {
      const a = answered(p)
      const set = (p as unknown as ListeningAttempt).prompt.set
      correct += p.status === 'done' ? Number(a?.correct ?? 0) : 0
      total += p.status === 'done' && a?.total ? Number(a.total) : set ? listeningQuestions(set).length : 10
    }
    listening = { correct, total, band: listeningBand(correct, total) }
  }
  let reading: SectionScore | null = null
  if (s.reading.length === READING_PASSAGES) {
    let correct = 0
    let total = 0
    for (const p of s.reading) {
      const a = answered(p)
      const set = (p as unknown as ReadingAttempt).prompt.set
      correct += p.status === 'done' ? Number(a?.correct ?? 0) : 0
      total += p.status === 'done' && a?.total ? Number(a.total) : set ? readingQuestions(set).length : 13
    }
    reading = { correct, total, band: roughBand(correct, total) }
  }
  const graded = (p: MockPart | null) => (p && p.status === 'done' && p.band !== null ? Number(p.band) : null)
  const writing = flags?.writing_skipped ? null : graded(s.writing)
  const speaking = flags?.speaking_skipped ? null : graded(s.speaking)
  const bands = [listening?.band, reading?.band, writing, speaking]
  const overall = bands.every((b) => typeof b === 'number') ? roundBand((bands as number[]).reduce((a, b) => a + b, 0) / 4) : null
  return { listening, reading, writing, speaking, overall }
}

/** Whether every section has its final result (nothing still being graded). */
export function isSettled(flags: MockFlags | null, s: Sections): boolean {
  const f = flags ?? {}
  const settled = (skipped: boolean | undefined, part: MockPart | null, failed: boolean) => !!skipped || failed || (!!part && effectiveStatus(part) !== 'grading')
  return settled(f.writing_skipped, s.writing, s.writingFailed) && settled(f.speaking_skipped, s.speaking, s.speakingFailed)
}
