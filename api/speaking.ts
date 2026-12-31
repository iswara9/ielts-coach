// Vercel serverless function: POST /api/speaking
// Grades one Speaking practice (transcripts and timing from the device) and stores it in `attempts`.
import { z } from 'zod'
import { describeAIError } from './_lib/ai.js'
import { gradeSpeaking } from './_lib/speaking.js'
import { authenticate, json } from './_lib/supabase.js'
import { Meter, saveUsage } from './_lib/usage.js'
import { ToolError } from './_lib/toolcall.js'

const DAILY_LIMIT = 10
const BUDGET_MS = 280_000 // vercel.json allows this function 300 s

const Answer = z.object({
  part: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  question: z.string().trim().min(3).max(400),
  transcript: z.string().max(5000),
  seconds: z.number().int().min(0).max(600),
  words: z.number().int().min(0).max(2000),
  longPauses: z.number().int().min(0).max(200),
})
const Body = z.object({
  mode: z.enum(['part1', 'part2', 'part3', 'full']),
  topic: z.string().max(200),
  cue: z.string().max(1000).nullable(),
  answers: z.array(Answer).min(1).max(20),
  explainLang: z.enum(['en', 'id']),
  targetBand: z.number().min(1).max(9).nullable(),
  mockId: z.string().uuid().optional(), // part of a full mock test
})

export async function POST(request: Request) {
  const started = Date.now()
  const auth = await authenticate(request)
  if (auth instanceof Response) return auth
  const { db } = auth

  const parsed = Body.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return json(400, 'The answers could not be read. Try again.')
  const { mode, topic, cue, answers, explainLang, targetBand, mockId } = parsed.data
  const words = answers.reduce((n, a) => n + a.words, 0)
  if (words < 30) return json(400, `Only ${words} words were recognised. Speak a little more (and check the microphone) before asking for feedback.`)

  const since = new Date(Date.now() - 86_400_000).toISOString()
  const recent = await db.from('attempts').select('id', { count: 'exact', head: true }).eq('section', 'speaking').gte('created_at', since)
  if (recent.error) return json(500, `Database error: ${recent.error.message}`)
  if ((recent.count ?? 0) >= DAILY_LIMIT) return json(429, `You have had ${DAILY_LIMIT} speaking tests graded in the last 24 hours, the daily limit. Try shadowing or the sound drills, which are free.`)

  const created = await db
    .from('attempts')
    .insert({ exam: 'IELTS', section: 'speaking', task_type: mode, prompt: { mode, topic, cue, ...(mockId ? { mock_id: mockId } : {}) }, answer: { answers }, status: 'grading' })
    .select('id')
    .single()
  if (created.error) return json(500, `Database error: ${created.error.message}`)
  const id: string = created.data.id

  const meter = new Meter()
  let ok = false
  try {
    const r = await gradeSpeaking({ answers, cue, explainLang, targetBand }, started + BUDGET_MS, meter)
    ok = true
    const saved = await db.from('attempts').update({ status: 'done', band: r.band, feedback: { ...r.feedback, overall_band: r.band, model: r.model, explain_lang: explainLang, target_band: targetBand } }).eq('id', id)
    if (saved.error) return json(500, `Graded, but saving failed: ${saved.error.message}`, { id })
    return Response.json({ id, band: r.band })
  } catch (err) {
    console.error('speaking grading failed:', err)
    const message = err instanceof ToolError ? err.message : describeAIError(err)
    await db.from('attempts').update({ status: 'failed', feedback: { error: message } }).eq('id', id)
    return json(502, message, { id })
  } finally {
    await saveUsage(db, { feature: 'speaking', meter, attemptId: id, ok })
  }
}
