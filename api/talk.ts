// Vercel serverless function: POST /api/talk
// One turn of an everyday role-play. The conversation is kept in `attempts` (section "talk").
import { z } from 'zod'
import { describeAIError } from './_lib/ai.js'
import { authenticate, json } from './_lib/supabase.js'
import { Meter, saveUsage } from './_lib/usage.js'
import { nextTurn, SCENARIOS, type ScenarioId } from './_lib/talk.js'
import { ToolError } from './_lib/toolcall.js'

const DAILY_CONVERSATIONS = 20
const MAX_LEARNER_TURNS = 20
const BUDGET_MS = 50_000 // vercel.json allows this function 60 s

const TurnIn = z.object({
  role: z.enum(['them', 'you']),
  text: z.string().trim().min(1).max(600),
  tip: z.string().max(600).optional(),
  better: z.string().max(600).optional(),
})
const Body = z.object({
  id: z.string().uuid().nullable(),
  scenario: z.enum(Object.keys(SCENARIOS) as [ScenarioId, ...ScenarioId[]]),
  turns: z.array(TurnIn).min(2).max(MAX_LEARNER_TURNS * 2 + 2),
  explainLang: z.enum(['en', 'id']),
})

export async function POST(request: Request) {
  const started = Date.now()
  const auth = await authenticate(request)
  if (auth instanceof Response) return auth
  const { db } = auth

  const parsed = Body.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return json(400, 'The conversation could not be read. Start a new one.')
  const { scenario, turns, explainLang } = parsed.data
  let id = parsed.data.id
  if (turns[turns.length - 1].role !== 'you') return json(400, 'Say something first.')
  if (turns.filter((t) => t.role === 'you').length > MAX_LEARNER_TURNS) return json(429, `This conversation has reached ${MAX_LEARNER_TURNS} turns. Start a new one to keep practising.`)

  if (!id) {
    const since = new Date(Date.now() - 86_400_000).toISOString()
    const recent = await db.from('attempts').select('id', { count: 'exact', head: true }).eq('section', 'talk').gte('created_at', since)
    if (recent.error) return json(500, `Database error: ${recent.error.message}`)
    if ((recent.count ?? 0) >= DAILY_CONVERSATIONS) return json(429, `You have started ${DAILY_CONVERSATIONS} conversations in the last 24 hours, the daily limit. Try shadowing or the sound drills, which are free.`)
    const created = await db.from('attempts').insert({ exam: 'IELTS', section: 'talk', task_type: scenario, prompt: { scenario }, answer: { turns }, status: 'draft' }).select('id').single()
    if (created.error) return json(500, `Database error: ${created.error.message}`)
    id = created.data.id as string
  } else {
    const row = await db.from('attempts').select('section, status').eq('id', id).maybeSingle()
    if (row.error) return json(500, `Database error: ${row.error.message}`)
    if (!row.data || row.data.section !== 'talk') return json(404, 'This conversation was not found. Start a new one.')
    if (row.data.status === 'done') return json(409, 'This conversation has ended. Start a new one.')
  }

  const meter = new Meter()
  let ok = false
  try {
    const r = await nextTurn({ scenario, history: turns.map(({ role, text }) => ({ role, text })), explainLang }, started + BUDGET_MS, meter)
    ok = true
    const last = turns[turns.length - 1]
    const updated = [
      ...turns.slice(0, -1),
      { ...last, ...(r.turn.tip.trim() ? { tip: r.turn.tip.trim(), better: r.turn.better.trim() } : {}) },
      { role: 'them' as const, text: r.turn.reply.trim() },
    ]
    const saved = await db.from('attempts').update({ answer: { turns: updated }, status: r.turn.finished ? 'done' : 'draft' }).eq('id', id)
    if (saved.error) console.error('saving talk failed:', saved.error.message)
    return Response.json({ id, turns: updated, finished: r.turn.finished })
  } catch (err) {
    console.error('talk turn failed:', err)
    return json(502, err instanceof ToolError ? err.message : describeAIError(err), { id })
  } finally {
    await saveUsage(db, { feature: 'talk', meter, attemptId: id, ok })
  }
}
