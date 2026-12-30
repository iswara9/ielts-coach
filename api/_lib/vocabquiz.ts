// C1–C2 vocabulary quizzes: Claude picks the words and writes the questions, then later
// checks the learner's own sentences. Both answers come back through tool calls (OCTA drops
// `output_config`) and are checked here before use.
import type Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { z } from 'zod'
import { getAI } from './ai.js'

export class QuizError extends Error {}

export const QUIZ_SIZE = 10
export type Level = 'C1' | 'C2' | 'mixed'
type Lang = 'en' | 'id'
const LANG_NAME: Record<Lang, string> = { en: 'English', id: 'Bahasa Indonesia' }

const QuizItemSchema = z.object({
  word: z.string().describe('The headword, in its base form.'),
  level: z.enum(['C1', 'C2']),
  part_of_speech: z.string().describe('noun, verb, adjective, adverb, or phrase'),
  options: z.array(z.string()).describe('Exactly four short English definitions. The first one is the correct meaning.'),
  translation: z.string().describe('The closest Indonesian equivalent, one to four words.'),
  example: z.string().describe('One natural sentence using the word, on a typical IELTS topic.'),
  collocations: z.array(z.string()).max(3).describe('Up to three common collocations, for example "mitigate the risk".'),
  note: z.string().describe('One sentence on how to use the word well: register, a common mistake, or a useful contrast.'),
})
const QuizSchema = z.object({ items: z.array(QuizItemSchema) })
type RawItem = z.infer<typeof QuizItemSchema>

/** What the app stores and shows: options shuffled, with the index of the correct one. */
export type QuizItem = Omit<RawItem, 'options'> & { options: string[]; answer: number }

const SentenceResultSchema = z.object({
  results: z.array(
    z.object({
      index: z.number().int().describe('The number of the sentence, as given.'),
      verdict: z.enum(['good', 'almost', 'wrong']).describe('good: the word is used correctly and naturally; almost: right meaning but a grammar, collocation or register slip; wrong: the meaning or use of the word is wrong.'),
      feedback: z.string().describe('One or two sentences for the learner.'),
      improved: z.string().describe('The same idea written correctly and naturally, using the target word. For a good sentence, a slightly more advanced version.'),
    }),
  ),
})
export type SentenceResult = z.infer<typeof SentenceResultSchema>['results'][number]

function tool(name: string, description: string, schema: z.ZodType): Anthropic.Tool {
  return {
    name,
    description,
    input_schema: zodOutputFormat(schema as never).schema as Anthropic.Tool.InputSchema,
    strict: true,
    eager_input_streaming: true,
  }
}
const QUIZ_TOOL = tool('record_quiz', 'Record the finished quiz. Call it once, with every item.', QuizSchema)
const CHECK_TOOL = tool('record_sentence_feedback', 'Record your feedback on every sentence. Call it once.', SentenceResultSchema)

/**
 * One request with a tool; if the answer fails `check`, Claude is told what to fix and tries again,
 * while there is time for another answer.
 */
async function callTool<T>(opts: {
  system: string
  prompt: string
  tool: Anthropic.Tool
  schema: z.ZodType<T>
  check: (value: T) => string[]
  deadline: number
  maxTokens: number
}): Promise<{ value: T; model: string; usage: { input: number; output: number } }> {
  const ai = getAI()
  if (!ai) throw new QuizError('No AI key set on the server.')
  const messages: Anthropic.MessageParam[] = [{ role: 'user', content: opts.prompt }]
  const usage = { input: 0, output: 0 }
  let last = ''
  for (let attempt = 1; attempt <= 3; attempt++) {
    const timeLeft = opts.deadline - Date.now()
    if (timeLeft < (attempt === 1 ? 20_000 : 40_000)) break
    const message = await ai.client.messages
      .stream(
        { model: ai.model, max_tokens: opts.maxTokens, system: opts.system, tools: [opts.tool], tool_choice: { type: 'auto' }, messages },
        { timeout: timeLeft, maxRetries: 0 },
      )
      .finalMessage()
    usage.input += message.usage.input_tokens
    usage.output += message.usage.output_tokens
    if (message.stop_reason === 'refusal') throw new QuizError('The AI declined this request.')
    const call = message.content.find((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use' && b.name === opts.tool.name)
    if (!call) {
      last = `no ${opts.tool.name} call (stop: ${message.stop_reason})`
      messages.push({ role: 'assistant', content: message.content }, { role: 'user', content: `Please answer by calling ${opts.tool.name}.` })
      continue
    }
    const parsed = opts.schema.safeParse(call.input)
    const problems = parsed.success ? opts.check(parsed.data) : parsed.error.issues.slice(0, 8).map((i) => `${i.path.join('.')}: ${i.message}`)
    if (parsed.success && problems.length === 0) return { value: parsed.data, model: ai.model, usage }
    last = problems.join(' ')
    console.warn(`${opts.tool.name} attempt ${attempt}: ${last}`)
    messages.push(
      { role: 'assistant', content: message.content },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: call.id, is_error: true, content: `Not accepted yet. Fix these and call ${opts.tool.name} again with the complete answer:\n- ${problems.join('\n- ')}` }] },
    )
  }
  throw new QuizError(`The AI's answer did not pass the checks this time (${last.slice(0, 160) || 'out of time'}). Please try again.`)
}

// ---- Quiz ----

const QUIZ_SYSTEM = `You write vocabulary quizzes for IELTS Academic candidates aiming at band 7 or higher.

Choosing words:
- Pick words at CEFR level C1 or C2 (your best judgement, in the spirit of learner vocabulary profiles) that a strong candidate would use in IELTS Writing and Speaking or meet in Reading passages: for example "mitigate", "detrimental", "ubiquitous", "exacerbate", "paradigm".
- Avoid rare literary words, slang, and technical jargon. Vary the parts of speech and the topics.
- Never use a word from the learner's "already seen" list, or a different form of one (if "mitigate" is listed, skip "mitigation").

Writing each question:
- options: four short English definitions (at most 12 words each) in the same grammatical form. The FIRST option is the correct meaning. The other three are plausible to a learner, such as meanings of words that look or sound similar, or a related idea, but clearly wrong for someone who knows the word.
- example: one natural sentence on an IELTS-style topic (environment, education, technology, health, society, work) that uses the word in a form that contains it, so the learner sees it in context.
- translation: the closest Indonesian equivalent.
- note and collocations help the learner use the word themselves.

Record the quiz by calling record_quiz once.`

function stemOf(word: string): string {
  const w = word.toLowerCase().trim()
  return w.length >= 6 ? w.slice(0, -2) : w.length >= 5 ? w.slice(0, -1) : w
}

export function checkQuiz(items: RawItem[], level: Level, avoid: string[]): string[] {
  const problems: string[] = []
  if (items.length !== QUIZ_SIZE) problems.push(`Write exactly ${QUIZ_SIZE} items, not ${items.length}.`)
  const avoided = avoid.map((w) => w.toLowerCase().trim()).filter(Boolean)
  // Another form of a seen word counts as seen: "mitigation" after "mitigate", "pragmatism" after "pragmatic".
  const prefixOf = (word: string, other: string) => stemOf(word).length >= 5 && other.startsWith(stemOf(word))
  const isSeen = (w: string) => avoided.some((a) => a === w || prefixOf(a, w) || prefixOf(w, a))
  const words = new Set<string>()
  items.forEach((it, i) => {
    const n = i + 1
    const w = it.word.toLowerCase().trim()
    if (words.has(w)) problems.push(`Item ${n}: "${it.word}" appears twice.`)
    words.add(w)
    if (isSeen(w)) problems.push(`Item ${n}: "${it.word}" is on the already-seen list; choose another word.`)
    if (level !== 'mixed' && it.level !== level) problems.push(`Item ${n}: every word must be ${level}.`)
    if (it.options.length !== 4) problems.push(`Item ${n}: give exactly four options.`)
    if (new Set(it.options.map((o) => o.toLowerCase().trim())).size !== it.options.length) problems.push(`Item ${n}: the options must all be different.`)
    if (it.options.some((o) => o.toLowerCase().includes(w))) problems.push(`Item ${n}: an option must not contain the word itself.`)
    if (!it.example.toLowerCase().includes(stemOf(w))) problems.push(`Item ${n}: the example must use "${it.word}".`)
  })
  if (level === 'mixed') {
    const c2 = items.filter((it) => it.level === 'C2').length
    if (c2 < 3 || c2 > 7) problems.push(`For a mixed quiz use between 3 and 7 C2 words (now ${c2}).`)
  }
  return problems
}

function shuffle<T>(list: T[]): T[] {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** Moves the correct option (written first) to a random place. */
export function shuffleItem(it: RawItem): QuizItem {
  const order = shuffle([0, 1, 2, 3])
  return { ...it, options: order.map((k) => it.options[k]), answer: order.indexOf(0) }
}

export async function generateQuiz(req: { level: Level; explainLang: Lang; avoid: string[] }, deadline: number) {
  const levelText = req.level === 'mixed' ? 'a mix of C1 and C2 words (about half each)' : `${req.level} words only`
  const prompt = [
    `Write a quiz of ${QUIZ_SIZE} words: ${levelText}.`,
    `Write each "note" in ${LANG_NAME[req.explainLang]}; everything else in English (translation in Indonesian).`,
    req.avoid.length ? `Already seen (do not use these or their other forms): ${req.avoid.join(', ')}` : 'Already seen: none.',
  ].join('\n\n')
  const r = await callTool({
    system: QUIZ_SYSTEM,
    prompt,
    tool: QUIZ_TOOL,
    schema: QuizSchema,
    check: (q) => checkQuiz(q.items, req.level, req.avoid),
    deadline,
    maxTokens: 16_000,
  })
  return { items: r.value.items.map(shuffleItem), model: r.model, usage: r.usage }
}

// ---- Checking the learner's sentences ----

const CHECK_SYSTEM = `You are a friendly, precise English teacher helping an IELTS candidate use advanced vocabulary.
For each sentence, judge only how well the target word is used: its meaning, grammar (form, word class, prepositions), collocation and register. Mention other errors in the sentence briefly in the feedback, but they do not decide the verdict unless they make the sentence unclear.
Be encouraging and concrete. Record your feedback by calling record_sentence_feedback once, with one result for every sentence.`

export type SentenceInput = { index: number; word: string; meaning: string; sentence: string }

export async function checkSentences(req: { items: SentenceInput[]; explainLang: Lang }, deadline: number) {
  const list = req.items.map((s) => `${s.index}. Target word: "${s.word}" (meaning: ${s.meaning})\n   Sentence: ${s.sentence}`).join('\n\n')
  const prompt = `Write "feedback" in ${LANG_NAME[req.explainLang]} and "improved" in English.\n\n${list}`
  const want = req.items.map((s) => s.index).sort((a, b) => a - b).join(',')
  const r = await callTool({
    system: CHECK_SYSTEM,
    prompt,
    tool: CHECK_TOOL,
    schema: SentenceResultSchema,
    check: (v) => (v.results.map((x) => x.index).sort((a, b) => a - b).join(',') === want ? [] : [`Give exactly one result for each sentence number: ${want}.`]),
    deadline,
    maxTokens: 8_000,
  })
  return { results: r.value.results, model: r.model, usage: r.usage }
}
