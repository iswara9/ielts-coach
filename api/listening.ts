// Vercel serverless function: POST /api/listening
// Writes one Listening practice part with Claude and stores it in `attempts` as the signed-in user.
// Row status: "grading" while the AI writes it, "draft" when ready, "done" once answered (marked in the app).
import { z } from 'zod'
import { describeAIError } from './_lib/ai.js'
import { generatePart } from './_lib/listening.js'
import { authenticate, json } from './_lib/supabase.js'
import { Meter, saveUsage } from './_lib/usage.js'
import { ToolError } from './_lib/toolcall.js'

const DAILY_LIMIT = 10 // new parts per account per 24 hours
const BUDGET_MS = 285_000 // vercel.json allows this function 300 s

const Body = z.object({
  part: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  topic: z.string().trim().min(3).max(160),
  explainLang: z.enum(['en', 'id']),
  mockId: z.string().uuid().optional(), // part of a full mock test
})

export async function POST(request: Request) {
  const started = Date.now()
  const auth = await authenticate(request)
  if (auth instanceof Response) return auth
  const { db } = auth

  const body = Body.safeParse(await request.json().catch(() => null))
  if (!body.success) return json(400, 'The request could not be read. Reload the page and try again.')
  const { part, topic, explainLang, mockId } = body.data
  const mock = mockId ? { mock_id: mockId } : {}

  const since = new Date(Date.now() - 86_400_000).toISOString()
  const recent = await db.from('attempts').select('id', { count: 'exact', head: true }).eq('section', 'listening').gte('created_at', since)
  if (recent.error) return json(500, `Database error: ${recent.error.message}`)
  if ((recent.count ?? 0) >= DAILY_LIMIT) return json(429, `You have made ${DAILY_LIMIT} listening parts in the last 24 hours, the daily limit. Retake an earlier one, or try again tomorrow.`)

  const created = await db
    .from('attempts')
    .insert({ exam: 'IELTS', section: 'listening', task_type: `part${part}`, prompt: { part, topic, explain_lang: explainLang, ...mock }, status: 'grading' })
    .select('id')
    .single()
  if (created.error) return json(500, `Database error: ${created.error.message}`)
  const id: string = created.data.id

  const meter = new Meter()
  let ok = false
  try {
    const r = await generatePart({ part, topic, explainLang }, started + BUDGET_MS, meter)
    ok = true
    const saved = await db.from('attempts').update({ status: 'draft', prompt: { part, topic, explain_lang: explainLang, ...mock, set: r.set, model: r.model } }).eq('id', id)
    if (saved.error) return json(500, `The part was written, but saving failed: ${saved.error.message}`, { id })
    return Response.json({ id })
  } catch (err) {
    console.error('listening part failed:', err)
    const message = err instanceof ToolError ? err.message : describeAIError(err)
    await db.from('attempts').update({ status: 'failed', feedback: { error: message } }).eq('id', id)
    return json(502, message, { id })
  } finally {
    await saveUsage(db, { feature: 'listening', meter, attemptId: id, ok })
  }
}
