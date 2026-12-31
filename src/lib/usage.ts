// What the AI cost: rows the server saves in `ai_usage` after each AI action.
import type { Feature } from '../../api/_lib/usage'
import { supabase } from './supabase'

export type UsageRow = {
  id: string
  created_at: string
  attempt_id: string | null
  feature: Feature
  model: string
  requests: number
  input_tokens: number
  output_tokens: number
  cost_idr: number | null
  ok: boolean
  section?: string | null
}

export const FEATURE_LABELS: Record<Feature, string> = {
  reading: 'Reading set',
  listening: 'Listening part',
  grade: 'Writing grading',
  speaking: 'Speaking grading',
  quiz: 'Word quiz',
  check: 'Sentence check',
  talk: 'Talk turn',
  define: 'Word meanings',
}

/** Where an AI action's practice can be opened again. */
export function attemptLink(r: Pick<UsageRow, 'feature' | 'attempt_id'>): string | null {
  if (!r.attempt_id) return null
  const id = r.attempt_id
  switch (r.feature) {
    case 'reading': return `/practice/reading/set/${id}`
    case 'listening': return `/practice/listening/part/${id}`
    case 'grade': return `/practice/writing/result/${id}`
    case 'speaking': return `/practice/speaking/result/${id}`
    case 'quiz': case 'check': return `/vocabulary/quiz/${id}`
    default: return null
  }
}

export const rupiah = (n: number) => `Rp${n < 10 && n > 0 ? n.toFixed(1).replace('.', ',') : Math.round(n).toLocaleString('id-ID')}`
export const shortModel = (m: string) => m.replace(/^claude-/, '').replace(/-(\d+)-(\d+)$/, ' $1.$2').replace(/-(\d+)$/, ' $1').replace(/^./, (c) => c.toUpperCase())

/** Usage since a date, newest first. Throws a readable message if the table is missing. */
export async function fetchUsage(since: Date): Promise<UsageRow[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('ai_usage')
    .select('id, created_at, attempt_id, feature, model, requests, input_tokens, output_tokens, cost_idr, ok')
    .gte('created_at', since.toISOString())
    .order('created_at', { ascending: false })
    .limit(2000)
  if (error) throw new Error(/ai_usage|schema cache|does not exist/i.test(error.message) ? 'Cost tracking is not set up yet: run supabase/schema.sql again in the Supabase SQL Editor.' : error.message)
  return (data ?? []).map((r) => ({ ...r, cost_idr: r.cost_idr === null ? null : Number(r.cost_idr) })) as UsageRow[]
}

/** The AI cost of one practice (or several, such as a mock test's parts), all their actions together. */
export async function fetchAttemptUsage(attemptIds: string | string[]) {
  const ids = Array.isArray(attemptIds) ? attemptIds : [attemptIds]
  if (!supabase || ids.length === 0) return null
  const { data, error } = await supabase.from('ai_usage').select('model, requests, input_tokens, output_tokens, cost_idr').in('attempt_id', ids)
  if (error || !data?.length) return null
  return totals(data.map((r) => ({ ...r, cost_idr: r.cost_idr === null ? null : Number(r.cost_idr) })))
}

export type Totals = { cost: number; unpriced: number; actions: number; requests: number; input: number; output: number; models: string[] }
export function totals(rows: Pick<UsageRow, 'model' | 'requests' | 'input_tokens' | 'output_tokens' | 'cost_idr'>[]): Totals {
  const t: Totals = { cost: 0, unpriced: 0, actions: rows.length, requests: 0, input: 0, output: 0, models: [] }
  for (const r of rows) {
    if (r.cost_idr === null) t.unpriced += 1
    else t.cost += r.cost_idr
    t.requests += r.requests
    t.input += r.input_tokens
    t.output += r.output_tokens
    if (!t.models.includes(r.model)) t.models.push(r.model)
  }
  return t
}

/** Totals per feature, most expensive first. */
export function byFeature(rows: UsageRow[]) {
  const groups = new Map<Feature, UsageRow[]>()
  for (const r of rows) groups.set(r.feature, [...(groups.get(r.feature) ?? []), r])
  return [...groups].map(([feature, list]) => ({ feature, label: FEATURE_LABELS[feature] ?? feature, ...totals(list) })).sort((a, b) => b.cost - a.cost)
}
