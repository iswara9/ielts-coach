// C1–C2 vocabulary quizzes: Claude picks the words and writes the questions, then later
// checks the learner's own sentences. Both answers come back through tool calls (OCTA drops
// `output_config`) and are checked here before use.
import { z } from 'zod'
import { callTool, tool, ToolError } from './toolcall.js'
import type { Meter } from './usage.js'

export { ToolError as QuizError }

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

const QUIZ_TOOL = tool('record_quiz', 'Record the finished quiz. Call it once, with every item.', QuizSchema)
const CHECK_TOOL = tool('record_sentence_feedback', 'Record your feedback on every sentence. Call it once.', SentenceResultSchema)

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

export async function generateQuiz(req: { level: Level; explainLang: Lang; avoid: string[] }, deadline: number, meter?: Meter) {
  const levelText = req.level === 'mixed' ? 'a mix of C1 and C2 words (about half each)' : `${req.level} words only`
  const prompt = [
    `Write a quiz of ${QUIZ_SIZE} words: ${levelText}.`,
    `Write each "note" in ${LANG_NAME[req.explainLang]}; everything else in English (translation in Indonesian).`,
    req.avoid.length ? `Already seen (do not use these or their other forms): ${req.avoid.join(', ')}` : 'Already seen: none.',
  ].join('\n\n')
  const r = await callTool({
    feature: 'quiz',
    meter,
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

export async function checkSentences(req: { items: SentenceInput[]; explainLang: Lang }, deadline: number, meter?: Meter) {
  const list = req.items.map((s) => `${s.index}. Target word: "${s.word}" (meaning: ${s.meaning})\n   Sentence: ${s.sentence}`).join('\n\n')
  const prompt = `Write "feedback" in ${LANG_NAME[req.explainLang]} and "improved" in English.\n\n${list}`
  const want = req.items.map((s) => s.index).sort((a, b) => a - b).join(',')
  const r = await callTool({
    feature: 'check',
    meter,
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

// ---- Filling in saved words the learner saved without a meaning or example ----

const DefineSchema = z.object({
  words: z.array(
    z.object({
      index: z.number().int().describe('The number of the word, as given.'),
      part_of_speech: z.string().describe('noun, verb, adjective, adverb, phrase or phrasal verb, as used here'),
      meaning: z.string().describe('A short, learner-friendly English definition, at most 15 words, for the sense used in the context if one is given.'),
      translation: z.string().describe('The closest Indonesian equivalent, one to four words.'),
      example: z.string().describe('One natural sentence on an IELTS-style topic that contains the word (any form of it).'),
    }),
  ),
})
const DEFINE_TOOL = tool('record_definitions', 'Record a definition for every word. Call it once.', DefineSchema)
const DEFINE_SYSTEM = `You write short dictionary entries for an IELTS candidate's personal word list (learner's dictionary style, B2–C2 level).
For each word: use the meaning if one is given; otherwise choose the sense that fits the context sentence if one is given (otherwise the most common sense in academic or everyday English), write a plain definition a learner understands, the closest Indonesian equivalent, and a natural example sentence. Phrases and phrasal verbs are defined as a whole.
If an entry is not a real English word or phrase (a typo, a name), give the most likely intended word in the meaning, starting with "Did you mean ...?".
Record everything by calling record_definitions once, with one entry for every number.`

export type DefineInput = { index: number; word: string; context: string | null; sense?: string | null }
export type Definition = { index: number; meaning: string; translation: string; example: string }

/** Does the sentence contain the word or a form of it (stems of 5+ letters match by prefix)? */
export function usesWord(sentence: string, word: string): boolean {
  const s = sentence.toLowerCase()
  return word
    .toLowerCase()
    .split(/\s+/)
    .filter((p) => p.length > 2)
    .every((p) => s.includes(p.length >= 6 ? p.slice(0, Math.max(5, p.length - 3)) : p))
}

export async function defineWords(req: { items: DefineInput[] }, deadline: number, meter?: Meter): Promise<Definition[]> {
  const list = req.items.map((w) => `${w.index}. ${w.word}${w.sense ? `\n   Meaning: ${w.sense}` : ''}${w.context ? `\n   Context: ${w.context}` : ''}`).join('\n')
  const want = req.items.map((w) => w.index).sort((a, b) => a - b).join(',')
  const r = await callTool({
    feature: 'define',
    meter,
    system: DEFINE_SYSTEM,
    prompt: list,
    tool: DEFINE_TOOL,
    schema: DefineSchema,
    check: (v) => {
      const problems: string[] = []
      if (v.words.map((x) => x.index).sort((a, b) => a - b).join(',') !== want) problems.push(`Give exactly one entry for each number: ${want}.`)
      for (const d of v.words) {
        const item = req.items.find((w) => w.index === d.index)
        if (!d.meaning.trim()) problems.push(`Entry ${d.index} has no meaning.`)
        if (item && !d.meaning.startsWith('Did you mean') && !usesWord(d.example, item.word)) problems.push(`The example for ${d.index} ("${item.word}") must contain the word.`)
      }
      return problems
    },
    deadline,
    maxTokens: 8_000,
  })
  return r.value.words.map((d) => ({
    index: d.index,
    meaning: `(${d.part_of_speech.trim()}) ${d.meaning.trim()}${d.translation.trim() ? ` · ${d.translation.trim()}` : ''}`,
    translation: d.translation.trim(),
    example: d.example.trim(),
  }))
}
