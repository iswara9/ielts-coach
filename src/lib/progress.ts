// Numbers for the Progress page, from finished attempts in Supabase.
import type { Focus, TypeScore } from './reading'
import { supabase } from './supabase'

export type ProgressRow = {
  id: string
  created_at: string
  section: string
  task_type: string
  band: number | null
  tr: number | null
  cc: number | null
  lr: number | null
  gra: number | null
  by_type: TypeScore | null
  mock_id?: string | null
}

export async function fetchProgress(): Promise<ProgressRow[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('attempts')
    .select(
      'id, created_at, section, task_type, band, tr:feedback->task_response->band, cc:feedback->coherence_cohesion->band, lr:feedback->lexical_resource->band, gra:feedback->grammatical_range_accuracy->band, by_type:answer->by_type, mock_id:prompt->>mock_id',
    )
    .eq('status', 'done')
    .not('band', 'is', null)
    .order('created_at', { ascending: true })
    .limit(500)
  if (error) throw new Error(error.message)
  // A mock's Reading and Listening parts only count together, in the mock's own result.
  return ((data ?? []) as ProgressRow[]).filter((r) => !(r.mock_id && (r.section === 'reading' || r.section === 'listening')))
}

export const roundHalf = (x: number) => Math.round(x * 2) / 2

/** The current estimate for a section: the mean of the last three results, to the nearest half band. */
export function estimate(bands: number[]): number | null {
  const last = bands.slice(-3)
  return last.length ? roundHalf(last.reduce((a, b) => a + b, 0) / last.length) : null
}

export type Point = { t: number; v: number; id: string }
export type SectionSummary = { points: Point[]; estimate: number | null }

const TYPE_LABELS: Record<string, { label: string; focus: Focus }> = {
  heading: { label: 'Matching headings', focus: 'headings' },
  tfng: { label: 'True / False / Not Given', focus: 'tfng' },
  completion: { label: 'Fill the gaps', focus: 'completion' },
}
const CRITERIA = [
  ['tr', 'Task Response'],
  ['cc', 'Coherence and Cohesion'],
  ['lr', 'Lexical Resource'],
  ['gra', 'Grammar Range and Accuracy'],
] as const

export type TypeStat = { kind: string; label: string; focus: Focus; correct: number; total: number }
export type CriterionStat = { key: string; label: string; avg: number; n: number }

export function summarize(rows: ProgressRow[]) {
  const section = (name: string): SectionSummary => {
    const points = rows
      .filter((r) => r.section === name && r.band !== null)
      .map((r) => ({ t: Date.parse(r.created_at), v: Number(r.band), id: r.id }))
    return { points, estimate: estimate(points.map((p) => p.v)) }
  }

  const readingTypes: TypeStat[] = Object.entries(TYPE_LABELS)
    .map(([kind, { label, focus }]) => {
      let correct = 0
      let total = 0
      for (const r of rows) {
        const s = r.section === 'reading' ? r.by_type?.[kind as keyof TypeScore] : undefined
        if (s) {
          correct += s[0]
          total += s[1]
        }
      }
      return { kind, label, focus, correct, total }
    })
    .filter((s) => s.total > 0)

  const essays = rows.filter((r) => r.section === 'writing').slice(-5)
  const writingCriteria: CriterionStat[] = CRITERIA.map(([key, label]) => {
    const vals = essays.map((r) => r[key]).filter((v): v is number => typeof v === 'number')
    return { key, label, avg: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : NaN, n: vals.length }
  }).filter((c) => c.n > 0)

  // The weakest reading type needs enough questions to mean something.
  const weakType = readingTypes.filter((s) => s.total >= 5).sort((a, b) => a.correct / a.total - b.correct / b.total)[0] ?? null
  const weakCriterion = writingCriteria.length ? [...writingCriteria].sort((a, b) => a.avg - b.avg)[0] : null

  return { writing: section('writing'), reading: section('reading'), listening: section('listening'), speaking: section('speaking'), mock: section('mock'), readingTypes, writingCriteria, weakType, weakCriterion }
}
