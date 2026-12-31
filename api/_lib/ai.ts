// Server only. The one place that decides which AI provider the app talks to.
// OCTA (Telkomsel) speaks the Anthropic API, so both providers use the official SDK:
// only the key and base URL differ. Files under api/_lib are not deployed as routes.
import Anthropic from '@anthropic-ai/sdk'
import type { Feature } from './usage.js'

/** Used when the provider does not name a model (the Anthropic Console option). */
const DEFAULT_MODEL = 'claude-sonnet-5-5'

/** Writing questions, quizzes and role-play: the app checks these answers itself, so a cheaper model can do them. */
const FAST_FEATURES: ReadonlySet<Feature> = new Set(['reading', 'listening', 'quiz', 'check', 'talk', 'define'])

export type Provider = 'octa' | 'anthropic'
export type AI = { client: Anthropic; model: string; provider: Provider }

/**
 * The model for one feature, from the environment, first match wins:
 * AI_MODEL_<FEATURE> (e.g. AI_MODEL_READING), then AI_FAST_MODEL for the fast features,
 * then OCTA_MODEL, then the default. Grading (grade, speaking) uses OCTA_MODEL unless named itself.
 */
export function modelFor(feature: Feature | undefined, env: NodeJS.ProcessEnv = process.env): string {
  const pick = (v: string | undefined) => v?.trim() || undefined
  return (
    (feature && pick(env[`AI_MODEL_${feature.toUpperCase()}`])) ||
    (feature && FAST_FEATURES.has(feature) && pick(env.AI_FAST_MODEL)) ||
    pick(env.OCTA_API_KEY ? env.OCTA_MODEL : undefined) ||
    DEFAULT_MODEL
  )
}

/** The configured provider, or null when no key is set. OCTA wins when both are set. */
export function getAI(feature?: Feature): AI | null {
  const { OCTA_API_KEY, OCTA_BASE_URL, ANTHROPIC_API_KEY } = process.env
  const model = modelFor(feature)
  if (OCTA_API_KEY) {
    if (!OCTA_BASE_URL) throw new Error('OCTA_API_KEY is set but OCTA_BASE_URL is missing.')
    // The SDK adds /v1/messages itself, so drop a trailing /v1 from the URL OCTA shows.
    const baseURL = OCTA_BASE_URL.replace(/\/+$/, '').replace(/\/v1$/, '')
    return { provider: 'octa', model, client: new Anthropic({ apiKey: OCTA_API_KEY, baseURL }) }
  }
  if (ANTHROPIC_API_KEY) {
    return { provider: 'anthropic', model, client: new Anthropic({ apiKey: ANTHROPIC_API_KEY }) }
  }
  return null
}

export type AICheck =
  | { live: true; provider: Provider; model: string; ms: number }
  | { live: false; provider: Provider | null; model: string | null; error: string }

// /api/ping is public, so a success is reused for 5 minutes on a warm server
// instead of paying for a request on every page load. Failures are not cached.
const CACHE_MS = 5 * 60_000
let lastGood: { at: number; result: AICheck } | null = null

/** One tiny real request (about Rp2 on OCTA), proving the key, URL and model all work. */
export async function checkAI(): Promise<AICheck> {
  if (lastGood && Date.now() - lastGood.at < CACHE_MS) return lastGood.result

  let ai: AI | null
  try {
    ai = getAI()
  } catch (err) {
    return { live: false, provider: 'octa', model: null, error: (err as Error).message }
  }
  if (!ai) return { live: false, provider: null, model: null, error: 'No AI key set. Add the OCTA values or ANTHROPIC_API_KEY.' }

  const started = Date.now()
  try {
    await ai.client.messages.create(
      { model: ai.model, max_tokens: 32, messages: [{ role: 'user', content: 'Reply with exactly: OK' }] },
      { timeout: 20_000, maxRetries: 0 },
    )
    const result: AICheck = { live: true, provider: ai.provider, model: ai.model, ms: Date.now() - started }
    lastGood = { at: Date.now(), result }
    return result
  } catch (err) {
    console.error('AI check failed:', err) // full detail goes to the server log only
    return { live: false, provider: ai.provider, model: ai.model, error: describeAIError(err) }
  }
}

/** A short, safe reason for the browser. Most specific class first. */
export function describeAIError(err: unknown): string {
  if (err instanceof Anthropic.APIError && err.status === 402) return 'The AI provider says the balance has run out. Top up your OCTA tokens (or API credit) and try again.'
  if (err instanceof Anthropic.AuthenticationError) return 'The provider rejected the API key.'
  if (err instanceof Anthropic.PermissionDeniedError) return 'This key is not allowed to use that model.'
  if (err instanceof Anthropic.NotFoundError) return 'Model or URL not found. Check the model ID and the base URL.'
  if (err instanceof Anthropic.RateLimitError) return 'Rate limited. Try again in a minute.'
  if (err instanceof Anthropic.APIConnectionTimeoutError) return 'The provider took too long to answer.'
  if (err instanceof Anthropic.APIConnectionError) return 'Cannot reach the provider. Check the base URL.'
  if (err instanceof Anthropic.APIError) return `The provider answered HTTP ${err.status}. If you use OCTA, check your token balance.`
  return 'Unexpected error while calling the AI.'
}
