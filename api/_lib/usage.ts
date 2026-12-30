// Server only. Counts the tokens each AI action uses and saves them to `ai_usage`, with the cost
// worked out from the OCTA price list, so the app can show what every practice cost.
import type { SupabaseClient } from '@supabase/supabase-js'

/** The AI actions the app can take. Each can use its own model (see getAI in ai.ts). */
export type Feature = 'grade' | 'speaking' | 'reading' | 'listening' | 'quiz' | 'check' | 'talk'

/**
 * OCTA list prices in OCTA tokens (1 token = Rp1) per million input and output tokens,
 * December 2026, before promotions. Update when OCTA changes them; old rows keep the cost they had.
 */
const PRICES: Record<string, [input: number, output: number]> = {
  'claude-haiku-5-5': [1_575, 7_875],
  'claude-sonnet-5-5': [31_500, 157_500],
  'claude-sonnet-5': [31_500, 157_500],
  'claude-sonnet-4-6': [47_250, 236_250],
  'claude-opus-5-5': [63_000, 315_000],
  'claude-opus-5': [78_750, 393_750],
  'claude-opus-4-8': [78_750, 393_750],
  'claude-opus-4-6': [78_750, 393_750],
}

/** Rupiah for the tokens used, or null for a model missing from the price list. */
export function costIdr(model: string, input: number, output: number): number | null {
  const p = PRICES[model.trim().toLowerCase()]
  if (!p) return null
  return Math.round(((input * p[0] + output * p[1]) / 1_000_000) * 100) / 100
}

/** Adds up every request one action makes, retries included. */
export class Meter {
  model = ''
  requests = 0
  input = 0
  output = 0
  add(model: string, usage: { input_tokens: number; output_tokens: number }) {
    this.model = model
    this.requests += 1
    this.input += usage.input_tokens
    this.output += usage.output_tokens
  }
  get cost() {
    return this.requests ? costIdr(this.model, this.input, this.output) : 0
  }
}

/** Saves what one action used. Never throws: a missing table must not break practice. */
export async function saveUsage(db: SupabaseClient, row: { feature: Feature; meter: Meter; attemptId?: string | null; ok: boolean }) {
  const m = row.meter
  if (m.requests === 0) return
  const { error } = await db.from('ai_usage').insert({
    attempt_id: row.attemptId ?? null,
    feature: row.feature,
    model: m.model,
    requests: m.requests,
    input_tokens: m.input,
    output_tokens: m.output,
    cost_idr: m.cost,
    ok: row.ok,
  })
  if (error) console.error('saving AI usage failed (run supabase/schema.sql again?):', error.message)
}
