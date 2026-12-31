// Vercel serverless function: POST /api/vocab
//   { action: "quiz", level, explainLang }          -> writes a C1–C2 quiz, saved in `attempts` (section "vocab")
//   { action: "check", id, sentences, explainLang }  -> checks the learner's own sentences for that quiz
//   { action: "define", ids, explainLang }           -> fills in missing meanings and examples of saved words
// Answering the quiz itself is marked in the app; only these two steps need the AI.
import { z } from 'zod'
import { describeAIError } from './_lib/ai.js'
import { authenticate, json } from './_lib/supabase.js'
import { Meter, saveUsage } from './_lib/usage.js'
import { countWords, needsIndonesian } from './_lib/text.js'
import { checkSentences, defineWords, generateQuiz, QUIZ_SIZE, QuizError, type QuizItem } from './_lib/vocabquiz.js'

const DAILY_QUIZZES = 15
const CHECKS_PER_QUIZ = 3
const BUDGET_MS = 170_000 // vercel.json allows this function 180 s
const AVOID_MAX = 400
const DEFINE_BATCH = 20 // words per request
const DAILY_DEFINES = 15 // requests per 24 hours

const Body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('quiz'), level: z.enum(['C1', 'C2', 'mixed']), explainLang: z.enum(['en', 'id']) }),
  z.object({
    action: z.literal('check'),
    id: z.string().uuid(),
    sentences: z.array(z.string().max(600).nullable()).max(QUIZ_SIZE),
    explainLang: z.enum(['en', 'id']),
  }),
  z.object({ action: z.literal('define'), ids: z.array(z.string().uuid()).min(1).max(DEFINE_BATCH), explainLang: z.enum(['en', 'id']) }),
])

const SCHEMA_HINT = 'The database does not accept vocabulary quizzes yet: run supabase/schema.sql again in the Supabase SQL Editor (see the README, phase 5).'

export async function POST(request: Request) {
  const started = Date.now()
  const auth = await authenticate(request)
  if (auth instanceof Response) return auth
  const { db } = auth

  const parsed = Body.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return json(400, 'The request could not be read. Reload the page and try again.')
  const body = parsed.data

  if (body.action === 'define') {
    const since = new Date(Date.now() - 86_400_000).toISOString()
    const recent = await db.from('ai_usage').select('id', { count: 'exact', head: true }).eq('feature', 'define').gte('created_at', since)
    if (!recent.error && (recent.count ?? 0) >= DAILY_DEFINES) return json(429, `Meanings have been filled in ${DAILY_DEFINES} times in the last 24 hours, the daily limit. Try again tomorrow.`)

    const rows = await db.from('saved_words').select('id, word, meaning, example').in('id', body.ids)
    if (rows.error) return json(500, `Database error: ${rows.error.message}`)
    const todo = rows.data.filter((w) => !w.meaning?.trim() || !w.example?.trim() || needsIndonesian(w.meaning))
    if (todo.length === 0) return Response.json({ words: [] })

    const meter = new Meter()
    let ok = false
    try {
      const defs = await defineWords(
        { items: todo.map((w, i) => ({ index: i + 1, word: w.word, sense: w.meaning?.trim() || null, context: w.example?.trim() || null })) },
        started + BUDGET_MS,
        meter,
      )
      ok = true
      const words: { id: string; meaning: string; example: string }[] = []
      for (const d of defs) {
        const w = todo[d.index - 1]
        if (!w) continue
        // Only fill what is empty: never replace what the learner wrote or saved. An AI meaning
        // without the Indonesian word gets it added at the end.
        const old = w.meaning?.trim()
        const meaning = !old ? d.meaning : needsIndonesian(old) && d.translation ? `${old} · ${d.translation}` : old
        const example = w.example?.trim() || d.example
        const saved = await db.from('saved_words').update({ meaning, example }).eq('id', w.id)
        if (saved.error) return json(500, `Saving the meanings failed: ${saved.error.message}`)
        words.push({ id: w.id, meaning, example })
      }
      return Response.json({ words })
    } catch (err) {
      console.error('define failed:', err)
      return json(502, err instanceof QuizError ? err.message : describeAIError(err))
    } finally {
      await saveUsage(db, { feature: 'define', meter, ok })
    }
  }

  if (body.action === 'quiz') {
    const since = new Date(Date.now() - 86_400_000).toISOString()
    const recent = await db.from('attempts').select('id', { count: 'exact', head: true }).eq('section', 'vocab').gte('created_at', since)
    if (recent.error) return json(500, `Database error: ${recent.error.message}`)
    if ((recent.count ?? 0) >= DAILY_QUIZZES) return json(429, `You have made ${DAILY_QUIZZES} quizzes in the last 24 hours, the daily limit. Review your flashcards, or try again tomorrow.`)

    // Words the learner has already met: earlier quizzes and saved words.
    const [past, saved] = await Promise.all([
      db.from('attempts').select('words:prompt->items').eq('section', 'vocab').not('prompt->items', 'is', null).order('created_at', { ascending: false }).limit(60),
      db.from('saved_words').select('word').order('created_at', { ascending: false }).limit(300),
    ])
    const avoid = [
      ...new Set([
        ...(past.data ?? []).flatMap((r) => ((r.words as { word: string }[] | null) ?? []).map((i) => i.word.toLowerCase())),
        ...(saved.data ?? []).map((r) => r.word.toLowerCase()).filter((w) => !w.includes(' ')),
      ]),
    ].slice(0, AVOID_MAX)

    const created = await db
      .from('attempts')
      .insert({ exam: 'IELTS', section: 'vocab', task_type: body.level, prompt: { level: body.level, explain_lang: body.explainLang }, status: 'grading' })
      .select('id')
      .single()
    if (created.error) return json(created.error.code === '23514' ? 503 : 500, created.error.code === '23514' ? SCHEMA_HINT : `Database error: ${created.error.message}`)
    const id: string = created.data.id

    const meter = new Meter()
    let ok = false
    try {
      const r = await generateQuiz({ level: body.level, explainLang: body.explainLang, avoid }, started + BUDGET_MS, meter)
      ok = true
      const saved = await db.from('attempts').update({ status: 'draft', prompt: { level: body.level, explain_lang: body.explainLang, items: r.items, model: r.model } }).eq('id', id)
      if (saved.error) return json(500, `The quiz was written, but saving failed: ${saved.error.message}`, { id })
      return Response.json({ id })
    } catch (err) {
      console.error('quiz failed:', err)
      const message = err instanceof QuizError ? err.message : describeAIError(err)
      await db.from('attempts').update({ status: 'failed', feedback: { error: message } }).eq('id', id)
      return json(502, message, { id })
    } finally {
      await saveUsage(db, { feature: 'quiz', meter, attemptId: id, ok })
    }
  }

  // action: check
  const row = await db.from('attempts').select('id, section, prompt, feedback').eq('id', body.id).maybeSingle()
  if (row.error) return json(500, `Database error: ${row.error.message}`)
  if (!row.data || row.data.section !== 'vocab') return json(404, 'This quiz was not found.')
  const items = (row.data.prompt?.items ?? []) as QuizItem[]
  const previous = (row.data.feedback ?? {}) as { checks?: Record<string, unknown>; check_count?: number }
  if ((previous.check_count ?? 0) >= CHECKS_PER_QUIZ) return json(429, `Sentences for this quiz have been checked ${CHECKS_PER_QUIZ} times, the limit. Start a new quiz to practise more words.`)

  const toCheck = body.sentences
    .map((s, index) => ({ index, sentence: (s ?? '').trim() }))
    .filter((s) => s.sentence && items[s.index])
  if (toCheck.length === 0) return json(400, 'Write at least one sentence first.')
  const tooShort = toCheck.find((s) => countWords(s.sentence) < 4)
  if (tooShort) return json(400, `Sentence ${tooShort.index + 1} is very short: write a full sentence with "${items[tooShort.index].word}".`)

  const meter = new Meter()
  let ok = false
  try {
    const r = await checkSentences(
      {
        explainLang: body.explainLang,
        items: toCheck.map((s) => ({ index: s.index + 1, word: items[s.index].word, meaning: items[s.index].options[items[s.index].answer], sentence: s.sentence })),
      },
      started + BUDGET_MS,
      meter,
    )
    ok = true
    const checks: Record<string, unknown> = { ...(previous.checks ?? {}) }
    for (const res of r.results) {
      const i = res.index - 1
      checks[i] = { ...res, index: i, sentence: toCheck.find((s) => s.index === i)?.sentence ?? '' }
    }
    const feedback = { checks, check_count: (previous.check_count ?? 0) + 1, model: r.model }
    const saved = await db.from('attempts').update({ feedback }).eq('id', body.id)
    if (saved.error) return json(500, `Checked, but saving failed: ${saved.error.message}`, { feedback })
    return Response.json({ feedback })
  } catch (err) {
    console.error('sentence check failed:', err)
    return json(502, err instanceof QuizError ? err.message : describeAIError(err))
  } finally {
    await saveUsage(db, { feature: 'check', meter, attemptId: body.id, ok })
  }
}
