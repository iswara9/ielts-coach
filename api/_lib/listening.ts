// Writes one IELTS Listening practice part (a script for text-to-speech and its questions) with Claude,
// then checks the answer key against the script before anyone hears it.
import { z } from 'zod'
import { countWords } from './text.js'
import { callTool, tool } from './toolcall.js'
import type { Meter } from './usage.js'

export type Part = 1 | 2 | 3 | 4
const SpeakerId = z.enum(['A', 'B', 'C'])

const RawSchema = z.object({
  title: z.string().describe('A short title, e.g. "Booking a kayaking course".'),
  context: z.string().describe('One sentence read before the audio, as in the test: "You will hear a woman phoning a sports centre about a kayaking course."'),
  speakers: z
    .array(
      z.object({
        id: SpeakerId,
        name: z.string(),
        role: z.string().describe('e.g. receptionist, student, tutor, tour guide, lecturer'),
        gender: z.enum(['female', 'male']),
        accent: z.enum(['british', 'australian', 'american', 'canadian', 'irish', 'new_zealand']),
      }),
    )
    .min(1)
    .max(3),
  lines: z.array(z.object({ speaker: SpeakerId, text: z.string() })).describe('The script in order. Each line is what one speaker says in one turn.'),
  notes_title: z.string().describe('Heading of the form, notes or table that the completion questions belong to. Empty if there are no completion questions.'),
  word_limit: z.number().int().min(1).max(3).describe('Completion answers use at most this many words, plus optionally one number.'),
  choice_questions: z
    .array(
      z.object({
        question: z.string(),
        options: z.array(z.string()).describe('Exactly three options. The FIRST is the correct answer; the other two are mentioned or hinted at in the script but are wrong.'),
        evidence: z.string().describe('The exact words from the script that give the answer, copied character for character.'),
        explanation: z.string(),
      }),
    )
    .max(10),
  completion_questions: z
    .array(
      z.object({
        prompt: z.string().describe('One line of the form or notes with the missing answer written as ____ (one gap), e.g. "Day of first lesson: ____".'),
        answer: z.string().describe('Exactly as written in the script.'),
        accepted: z.array(z.string()).max(3).describe('Other forms that are also correct, e.g. "7:30" for "7.30", "fourteenth" for "14th".'),
        evidence: z.string().describe('The exact words from the script that contain the answer, copied character for character.'),
        explanation: z.string(),
      }),
    )
    .max(10),
})
type Raw = z.infer<typeof RawSchema>

/** As stored and shown: choice options shuffled, with the index of the correct one. */
export type ListeningSet = Omit<Raw, 'choice_questions'> & {
  part: Part
  choice_questions: (Omit<Raw['choice_questions'][number], 'options'> & { options: string[]; answer: number })[]
}

/** What each part has, as in the real test. Choice questions come before completion questions. */
export const PLAN: Record<Part, { speakers: [number, number]; words: [number, number]; choice: number; completion: number; about: string }> = {
  1: { speakers: [2, 2], words: [450, 800], choice: 0, completion: 10, about: 'A conversation between two people in an everyday social situation, such as booking, enquiring or registering. One person gives details (names spelled out letter by letter, numbers, dates, prices, addresses) that the other notes on a form.' },
  2: { speakers: [1, 1], words: [450, 800], choice: 5, completion: 5, about: 'A monologue in an everyday social context, such as a guide describing a facility, a radio announcement or a talk about local services or events.' },
  3: { speakers: [2, 3], words: [500, 850], choice: 6, completion: 4, about: 'A conversation between up to three people in an educational setting, such as students discussing an assignment with each other or with a tutor. They give opinions, agree and disagree.' },
  4: { speakers: [1, 1], words: [550, 900], choice: 0, completion: 10, about: 'A university lecture on an academic subject, organised in clear sections, with the learner completing lecture notes.' },
}

const TOOL_NAME = 'record_listening_part'
const PART_TOOL = tool(TOOL_NAME, 'Record the finished listening part. Call it once, with every field.', RawSchema)

const SYSTEM = `You write IELTS Listening practice material: one part of the test as a script that will be read aloud by text-to-speech voices, with questions and an answer key a learner can trust.

The script:
- Natural spoken English: contractions, short turns, some hesitation ("um", "let me see"), and the speakers checking or correcting details. Typical IELTS distractors: a detail is mentioned and then changed ("Is it the 14th? — No, sorry, it's moved to the 15th"), or several options are discussed before one is chosen.
- Write so a speech engine reads it correctly: times like "7:30", prices like "£45" or "$20", dates like "15th March", spelled words as capital letters with hyphens ("That's M-O-R-L-E-Y"), no stage directions, no sound effects, no speaker names inside the text.
- Keep each line under 45 words. Speakers alternate naturally; in a monologue split the talk into short paragraphs as separate lines.
- Original content; plausible but invented organisations, places and people. No real brands.

The questions (in the order of the audio: first the choice questions, then the completion questions):
- Multiple choice: three options, the first correct; the wrong ones are mentioned or hinted at in the script so a careless listener could pick them. Paraphrase the script rather than copying it.
- Completion: a form, notes or table with one gap per question; the answer is said in the script exactly as written, within the word limit (words, plus optionally one number). Every answer is different.
- Evidence must be copied character for character from one line of the script, so the learner can find it in the transcript.
- Explanations are one or two sentences pointing to what the speaker says, including why a tempting wrong answer is wrong.

Record the part by calling ${TOOL_NAME} once.`

export type ListeningRequest = { part: Part; topic: string; explainLang: 'en' | 'id' }

function userMessage(r: ListeningRequest): string {
  const p = PLAN[r.part]
  return [
    `IELTS Listening Part ${r.part}: ${p.about}`,
    `Topic: ${r.topic}`,
    `Speakers: ${p.speakers[0] === p.speakers[1] ? p.speakers[0] : `${p.speakers[0]} or ${p.speakers[1]}`}. Script length: ${p.words[0] + 100}–${p.words[1] - 50} words.`,
    p.choice ? `Multiple choice: exactly ${p.choice} questions.` : 'Multiple choice: none.',
    p.completion ? `Completion: exactly ${p.completion} questions, word_limit 1 (ONE WORD AND/OR A NUMBER) unless 2 is clearly better.` : 'Completion: none (notes_title empty, word_limit 1).',
    r.explainLang === 'id' ? 'Write every "explanation" in Bahasa Indonesia; everything else in English.' : 'Write everything in English.',
  ].join('\n')
}

// ---- Checking the answer key ----

const norm = (s: string) =>
  s.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim()
const trimQuote = (s: string) => s.replace(/^[\s"'“‘]+|[\s"'”’.…,]+$/g, '')
const isNumberToken = (t: string) => /\d/.test(t)

/** Words and numbers in an answer: "£45" and "15th" are numbers. */
export function answerShape(answer: string): { words: number; numbers: number } {
  const tokens = answer.trim().split(/\s+/).filter(Boolean)
  return { words: tokens.filter((t) => !isNumberToken(t)).length, numbers: tokens.filter(isNumberToken).length }
}

export function checkPart(set: Raw, part: Part): string[] {
  const p = PLAN[part]
  const problems: string[] = []
  const ids = set.speakers.map((s) => s.id)
  if (set.speakers.length < p.speakers[0] || set.speakers.length > p.speakers[1]) problems.push(`Part ${part} needs ${p.speakers.join(' or ')} speakers, not ${set.speakers.length}.`)
  if (new Set(ids).size !== ids.length) problems.push('Speaker ids must be unique.')
  if (set.lines.some((l) => !ids.includes(l.speaker))) problems.push('Every line must belong to one of the listed speakers.')
  for (const id of ids) if (!set.lines.some((l) => l.speaker === id)) problems.push(`Speaker ${id} never speaks.`)
  const long = set.lines.findIndex((l) => countWords(l.text) > 60)
  if (long >= 0) problems.push(`Line ${long + 1} is too long for one turn: split it (under 45 words each).`)
  const words = countWords(set.lines.map((l) => l.text).join(' '))
  if (words < p.words[0] || words > p.words[1]) problems.push(`The script has ${words} words; it needs ${p.words[0] + 100}–${p.words[1] - 50}.`)

  const script = set.lines.map((l) => norm(l.text))
  const whole = script.join(' \n ')
  // Where in the script a piece of evidence starts, or -1.
  const position = (quote: string) => {
    const q = norm(trimQuote(quote))
    return q ? whole.indexOf(q) : -1
  }
  const order: { n: number; at: number }[] = []

  if (set.choice_questions.length !== p.choice) problems.push(`Write exactly ${p.choice} multiple-choice questions, not ${set.choice_questions.length}.`)
  set.choice_questions.forEach((q, i) => {
    const n = i + 1
    if (q.options.length !== 3) problems.push(`Choice ${n}: give exactly three options.`)
    if (new Set(q.options.map(norm)).size !== q.options.length) problems.push(`Choice ${n}: the options must be different.`)
    const at = position(q.evidence)
    if (at < 0) problems.push(`Choice ${n}: its evidence is not copied exactly from the script.`)
    else order.push({ n, at })
  })

  if (set.completion_questions.length !== p.completion) problems.push(`Write exactly ${p.completion} completion questions, not ${set.completion_questions.length}.`)
  const answers = new Set<string>()
  set.completion_questions.forEach((q, i) => {
    const n = set.choice_questions.length + i + 1
    if ((q.prompt.match(/_{3,}/g) ?? []).length !== 1) problems.push(`Question ${n}: the prompt needs exactly one gap written ____.`)
    const shape = answerShape(q.answer)
    if (shape.words > set.word_limit || shape.numbers > 1 || shape.words + shape.numbers === 0)
      problems.push(`Question ${n}: "${q.answer}" breaks the limit of ${set.word_limit} word(s) and/or one number.`)
    if (answers.has(norm(q.answer))) problems.push(`Question ${n}: "${q.answer}" is already the answer to another question.`)
    answers.add(norm(q.answer))
    if (!whole.includes(norm(q.answer))) problems.push(`Question ${n}: the answer "${q.answer}" must be said in the script exactly as written.`)
    const at = position(q.evidence)
    if (at < 0) problems.push(`Question ${n}: its evidence is not copied exactly from the script.`)
    else {
      if (!norm(q.evidence).includes(norm(q.answer))) problems.push(`Question ${n}: the evidence must contain the answer.`)
      order.push({ n, at })
    }
  })

  for (let k = 1; k < order.length; k++) {
    if (order[k].at < order[k - 1].at) {
      problems.push(`Questions must follow the order of the audio: question ${order[k].n} is answered before question ${order[k - 1].n}. Reorder the questions or the script.`)
      break
    }
  }
  return problems
}

function shuffled(options: string[]): { options: string[]; answer: number } {
  const order = options.map((_, i) => i)
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  return { options: order.map((k) => options[k]), answer: order.indexOf(0) }
}

export async function generatePart(req: ListeningRequest, deadline: number, meter?: Meter) {
  const r = await callTool({
    feature: 'listening',
    meter,
    system: SYSTEM,
    prompt: userMessage(req),
    tool: PART_TOOL,
    schema: RawSchema,
    check: (v) => checkPart(v, req.part),
    deadline,
    maxTokens: 32_000,
    retryMinMs: 80_000,
  })
  const set: ListeningSet = {
    ...r.value,
    part: req.part,
    choice_questions: r.value.choice_questions.map(({ options, ...q }) => ({ ...q, ...shuffled(options) })),
  }
  return { set, model: r.model, usage: r.usage }
}
