// Vercel serverless function: POST /api/grade
// Grades one Writing Task 2 essay and stores it in `attempts` as the signed-in user.
// The row is written before grading starts, so the result is kept even if the phone sleeps.
import { z } from 'zod'
import { describeAIError } from './_lib/ai.js'
import { gradeEssay, GradingError } from './_lib/grading.js'
import { authenticate, json } from './_lib/supabase.js'
import { Meter, saveUsage } from './_lib/usage.js'
import { countWords, SUBMIT_MAX_WORDS, SUBMIT_MIN_WORDS } from './_lib/text.js'

const DAILY_LIMIT = 10 // per account per 24 hours: a safety net against loops and double taps
const BUDGET_MS = 280_000 // vercel.json allows this function 300 s

const Body = z.object({
  question: z.string().trim().min(20).max(2000),
  promptId: z.string().max(40).nullable(),
  essay: z.string().max(12_000),
  minutes: z.number().int().min(0).max(600).nullable(),
  explainLang: z.enum(['en', 'id']),
  targetBand: z.number().min(1).max(9).nullable(),
  mockId: z.string().uuid().optional(), // part of a full mock test
})

export async function POST(request: Request) {
  const started = Date.now()
  const auth = await authenticate(request)
  if (auth instanceof Response) return auth
  const { db } = auth

  const body = Body.safeParse(await request.json().catch(() => null))
  if (!body.success) return json(400, 'The essay could not be read. Reload the page and try again.')
  const { question, promptId, essay, minutes, explainLang, targetBand, mockId } = body.data

  const words = countWords(essay)
  if (words < SUBMIT_MIN_WORDS) return json(400, `Write at least ${SUBMIT_MIN_WORDS} words before asking for feedback.`)
  if (words > SUBMIT_MAX_WORDS) return json(400, `That is ${words} words. Task 2 essays are usually 250–350; trim it under ${SUBMIT_MAX_WORDS}.`)

  const since = new Date(Date.now() - 86_400_000).toISOString()
  const recent = await db.from('attempts').select('id', { count: 'exact', head: true }).eq('section', 'writing').gte('created_at', since)
  if (recent.error) return json(500, `Database error: ${recent.error.message}`)
  if ((recent.count ?? 0) >= DAILY_LIMIT) return json(429, `You have had ${DAILY_LIMIT} essays graded in the last 24 hours, the daily limit. Try again tomorrow.`)

  const created = await db
    .from('attempts')
    .insert({
      exam: 'IELTS',
      section: 'writing',
      task_type: 'task2',
      prompt: { id: promptId, question, ...(mockId ? { mock_id: mockId } : {}) },
      answer: { essay, words, minutes },
      status: 'grading',
    })
    .select('id')
    .single()
  if (created.error) return json(500, `Database error: ${created.error.message}`)
  const id: string = created.data.id

  const meter = new Meter()
  let ok = false
  try {
    const r = await gradeEssay({ question, essay, words, explainLang, targetBand }, started + BUDGET_MS, meter)
    ok = true
    const saved = await db
      .from('attempts')
      .update({
        status: 'done',
        band: r.band,
        feedback: { ...r.feedback, overall_band: r.band, model: r.model, explain_lang: explainLang, target_band: targetBand },
      })
      .eq('id', id)
    if (saved.error) return json(500, `Graded, but saving failed: ${saved.error.message}`, { id })
    return Response.json({ id, band: r.band })
  } catch (err) {
    console.error('grading failed:', err)
    const message = err instanceof GradingError ? err.message : describeAIError(err)
    await db.from('attempts').update({ status: 'failed', feedback: { error: message } }).eq('id', id)
    return json(502, message, { id })
  } finally {
    await saveUsage(db, { feature: 'grade', meter, attemptId: id, ok })
  }
}
