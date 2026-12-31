// Writes one IELTS Academic Reading practice set (a passage and its questions) with Claude,
// then checks the answer key against the passage before anyone sees it.
// Like grading, the set comes back through a tool call because OCTA drops `output_config`.
import type Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { z } from 'zod'
import { getAI } from './ai.js'
import { promptTokens, type Meter } from './usage.js'
import { countWords } from './text.js'

const Label = z.enum(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'])

export const ReadingSetSchema = z.object({
  title: z.string(),
  paragraphs: z.array(z.object({ label: Label, text: z.string() })).min(4).max(8),
  heading_options: z
    .array(z.object({ id: z.string().describe('Lower-case roman numeral: i, ii, iii, …'), text: z.string() }))
    .max(12),
  heading_questions: z
    .array(z.object({ paragraph: Label, answer: z.string().describe('The id of the correct heading.'), explanation: z.string() }))
    .max(8),
  tfng_questions: z
    .array(
      z.object({
        statement: z.string(),
        answer: z.enum(['TRUE', 'FALSE', 'NOT GIVEN']),
        paragraph: Label.nullable().describe('Where the answer is decided; null for NOT GIVEN.'),
        evidence: z.string().describe('For TRUE and FALSE: the exact words copied from the passage that decide it. For NOT GIVEN: empty.'),
        explanation: z.string(),
      }),
    )
    .max(13),
  completion_word_limit: z.number().int().min(1).max(3),
  completion_questions: z
    .array(
      z.object({
        sentence: z.string().describe('A paraphrase of the passage with the missing words replaced by ____ (one gap).'),
        answer: z.string().describe('Words copied from the passage.'),
        accepted: z.array(z.string()).max(3).describe('Other spellings or forms that are also correct, if any.'),
        paragraph: Label,
        evidence: z.string().describe('The exact sentence from the passage that contains the answer.'),
        explanation: z.string(),
      }),
    )
    .max(10),
})

export type ReadingSet = z.infer<typeof ReadingSetSchema>
export type Focus = 'mixed' | 'headings' | 'tfng' | 'completion'

/** How many of each question type a set has, by focus. About 13 questions, as in one real passage. */
export const PLAN: Record<Focus, { paragraphs: [number, number]; headings: boolean; tfng: number; completion: number }> = {
  mixed: { paragraphs: [5, 6], headings: true, tfng: 5, completion: 3 },
  headings: { paragraphs: [7, 7], headings: true, tfng: 5, completion: 0 },
  tfng: { paragraphs: [5, 6], headings: false, tfng: 13, completion: 0 },
  completion: { paragraphs: [5, 6], headings: false, tfng: 3, completion: 10 },
}

const TOOL_NAME = 'record_reading_set'
const SET_TOOL: Anthropic.Tool = {
  name: TOOL_NAME,
  description: 'Record the finished reading passage, its questions and the answer key. Call it once, with every field.',
  input_schema: zodOutputFormat(ReadingSetSchema).schema as Anthropic.Tool.InputSchema,
  strict: true,
  eager_input_streaming: true,
}

const SYSTEM = `You write IELTS Academic Reading practice material: one original passage and its questions, with an answer key a learner can trust.

The passage:
- Academic but accessible, like an article in a quality magazine or textbook: 750–900 words, in labelled paragraphs (A, B, C, …), each with one clear main idea.
- Original writing. Keep facts accurate and general. Do not invent precise statistics, named studies, or quotations attributed to real people; if you describe research, keep it general ("researchers have found…").

The questions (number them in this order: headings, then TRUE/FALSE/NOT GIVEN, then sentence completion):
- Matching headings: one heading per paragraph, covering every paragraph, plus two or three extra headings that are plausible but wrong. Headings state the main idea, not a detail. Each heading is used at most once.
- TRUE / FALSE / NOT GIVEN: statements follow the order of the passage and paraphrase it rather than copy it. TRUE means the passage says the same thing; FALSE means it says the opposite; NOT GIVEN means the passage gives no information either way. A NOT GIVEN statement must be on the passage's topic and tempting, but genuinely unanswerable from the text. Use all three answers.
- Sentence completion: each sentence paraphrases the passage and has one gap, written ____. The answer is copied from the passage and respects the word limit. Give the evidence sentence exactly as it appears.
- Evidence must be copied character for character from the passage, so a learner can find it.
- Explanations say why the answer is right, in one or two sentences, pointing to the paragraph. For NOT GIVEN, say what the passage does and does not say.

Record the set by calling the ${TOOL_NAME} tool once.`

export type SetRequest = { focus: Focus; topic: string; explainLang: 'en' | 'id' }

function userMessage(r: SetRequest): string {
  const p = PLAN[r.focus]
  const parts = [
    `Paragraphs: ${p.paragraphs[0] === p.paragraphs[1] ? p.paragraphs[0] : `${p.paragraphs[0]} or ${p.paragraphs[1]}`}.`,
    p.headings ? 'Matching headings: one question per paragraph, with 2–3 extra headings.' : 'Matching headings: none (empty lists).',
    p.tfng ? `TRUE/FALSE/NOT GIVEN: exactly ${p.tfng} statements.` : 'TRUE/FALSE/NOT GIVEN: none.',
    p.completion ? `Sentence completion: exactly ${p.completion} sentences, NO MORE THAN TWO WORDS each (completion_word_limit 2).` : 'Sentence completion: none (set completion_word_limit to 2).',
  ]
  const lang =
    r.explainLang === 'id'
      ? 'Write every "explanation" in Bahasa Indonesia. Everything else (passage, headings, statements, sentences, answers, evidence) stays in English.'
      : 'Write everything in English.'
  return `Topic: ${r.topic}\n\n${parts.join('\n')}\n\n${lang}`
}

// ---- Checking the answer key ----

const norm = (s: string) =>
  s.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim()
const trimQuote = (s: string) => s.replace(/^[\s"'“‘]+|[\s"'”’.…]+$/g, '')

/** Everything wrong with the set, in words Claude can act on. Empty means it is usable. */
export function checkSet(set: ReadingSet, focus: Focus): string[] {
  const p = PLAN[focus]
  const problems: string[] = []
  const passage = norm(set.paragraphs.map((x) => x.text).join(' '))
  const labels = set.paragraphs.map((x) => x.label)
  const found = (quote: string) => !!trimQuote(quote) && passage.includes(norm(trimQuote(quote)))

  const expected = 'ABCDEFGH'.slice(0, labels.length).split('')
  if (labels.join('') !== expected.join('')) problems.push(`Paragraph labels must be ${expected.join(', ')} in order.`)
  if (labels.length < p.paragraphs[0] || labels.length > p.paragraphs[1]) problems.push(`Use ${p.paragraphs.join(' or ')} paragraphs, not ${labels.length}.`)
  const words = countWords(set.paragraphs.map((x) => x.text).join(' '))
  if (words < 650 || words > 1000) problems.push(`The passage has ${words} words; it needs 750–900.`)

  if (p.headings) {
    const ids = set.heading_options.map((h) => h.id)
    if (new Set(ids).size !== ids.length) problems.push('Heading ids must be unique.')
    const asked = set.heading_questions.map((q) => q.paragraph).sort().join('')
    if (asked !== [...labels].sort().join('')) problems.push('Matching headings needs exactly one question for every paragraph.')
    const answers = set.heading_questions.map((q) => q.answer)
    if (answers.some((a) => !ids.includes(a))) problems.push('Every heading answer must be the id of one of the heading options.')
    if (new Set(answers).size !== answers.length) problems.push('Each heading can be the answer for only one paragraph.')
    if (set.heading_options.length < set.heading_questions.length + 2) problems.push('Give at least two more heading options than paragraphs.')
  } else if (set.heading_questions.length || set.heading_options.length) {
    problems.push('This set has no matching-headings questions: leave both heading lists empty.')
  }

  if (set.tfng_questions.length !== p.tfng) problems.push(`Write exactly ${p.tfng} TRUE/FALSE/NOT GIVEN statements, not ${set.tfng_questions.length}.`)
  set.tfng_questions.forEach((q, i) => {
    if (q.answer !== 'NOT GIVEN' && !found(q.evidence)) problems.push(`TRUE/FALSE/NOT GIVEN statement ${i + 1}: its evidence is not copied exactly from the passage.`)
  })
  if (p.tfng >= 5) {
    const counts = ['TRUE', 'FALSE', 'NOT GIVEN'].map((a) => set.tfng_questions.filter((q) => q.answer === a).length)
    if (counts.some((c) => c < Math.floor(p.tfng / 4))) problems.push(`Balance the answers better: TRUE ${counts[0]}, FALSE ${counts[1]}, NOT GIVEN ${counts[2]}.`)
  }

  if (set.completion_questions.length !== p.completion) problems.push(`Write exactly ${p.completion} sentence-completion items, not ${set.completion_questions.length}.`)
  set.completion_questions.forEach((q, i) => {
    const n = i + 1
    if ((q.sentence.match(/_{3,}/g) ?? []).length !== 1) problems.push(`Completion ${n}: the sentence needs exactly one gap written ____.`)
    if (countWords(q.answer) > set.completion_word_limit) problems.push(`Completion ${n}: "${q.answer}" is over the ${set.completion_word_limit}-word limit.`)
    if (!passage.includes(norm(q.answer))) problems.push(`Completion ${n}: the answer "${q.answer}" must be copied from the passage.`)
    if (!found(q.evidence)) problems.push(`Completion ${n}: its evidence is not copied exactly from the passage.`)
  })
  return problems
}

export class ReadingError extends Error {}

export type SetResult = { set: ReadingSet; model: string; usage: { input: number; output: number }; attempts: number }

/**
 * One request; if the key fails the checks, Claude gets the list of problems and fixes them,
 * as long as there is time left for another full answer.
 */
export async function generateSet(req: SetRequest, deadlineMs = Date.now() + 270_000, meter?: Meter): Promise<SetResult> {
  const ai = getAI('reading')
  if (!ai) throw new ReadingError('No AI key set on the server.')
  const messages: Anthropic.MessageParam[] = [{ role: 'user', content: userMessage(req) }]
  let usage = { input: 0, output: 0 }
  let last = ''

  for (let attempt = 1; attempt <= 3; attempt++) {
    const timeLeft = deadlineMs - Date.now()
    if (timeLeft < (attempt === 1 ? 45_000 : 90_000)) break
    const message = await ai.client.messages
      .stream(
        { model: ai.model, max_tokens: 32_000, system: SYSTEM, tools: [SET_TOOL], tool_choice: { type: 'auto' }, messages },
        { timeout: timeLeft, maxRetries: 0 },
      )
      .finalMessage()
    usage = { input: usage.input + promptTokens(message.usage), output: usage.output + message.usage.output_tokens }
    meter?.add(ai.model, message.usage)
    if (message.stop_reason === 'refusal') throw new ReadingError('The AI declined to write this set. Try another topic.')

    const call = message.content.find((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use' && b.name === TOOL_NAME)
    if (!call) {
      last = `no ${TOOL_NAME} call (stop: ${message.stop_reason})`
      messages.push({ role: 'assistant', content: message.content }, { role: 'user', content: `Please record the set by calling ${TOOL_NAME}.` })
      continue
    }
    const parsed = ReadingSetSchema.safeParse(call.input)
    const problems = parsed.success ? checkSet(parsed.data, req.focus) : parsed.error.issues.slice(0, 8).map((i) => `${i.path.join('.')}: ${i.message}`)
    if (parsed.success && problems.length === 0) return { set: parsed.data, model: ai.model, usage, attempts: attempt }

    last = problems.join(' ')
    console.warn(`reading set attempt ${attempt}: ${last}`)
    // Keep the whole reply (thinking included) and answer its tool call with what to fix.
    messages.push(
      { role: 'assistant', content: message.content },
      {
        role: 'user',
        content: [{ type: 'tool_result', tool_use_id: call.id, is_error: true, content: `Not accepted yet. Fix these and call ${TOOL_NAME} again with the complete set:\n- ${problems.join('\n- ')}` }],
      },
    )
  }
  throw new ReadingError(`The AI could not produce a reliable answer key this time (${last.slice(0, 200) || 'out of time'}). Please try again.`)
}
