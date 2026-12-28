// The shape of Writing Task 2 feedback. Shared: the server validates Claude's answer with it,
// and the browser imports only the types (`import type`), so zod never reaches the app bundle.
import { z } from 'zod'

const Band = z.number().int().min(0).max(9)

const Criterion = z.object({
  band: Band,
  comment: z.string().describe('Two or three sentences on this criterion, quoting the essay where it helps.'),
  strengths: z.array(z.string()).max(3).describe('What already works, specific to this essay.'),
  improvements: z.array(z.string()).max(3).describe('The changes that would raise this band, specific to this essay.'),
})

export const FeedbackSchema = z.object({
  task_response: Criterion,
  coherence_cohesion: Criterion,
  lexical_resource: Criterion,
  grammatical_range_accuracy: Criterion,
  overall_comment: z.string().describe('Three or four sentences: the main reason for the score and the single most important fix.'),
  next_steps: z.array(z.string()).min(1).max(3).describe('Concrete practice steps toward the target band, most important first.'),
  corrections: z
    .array(
      z.object({
        original: z.string().describe('A sentence or phrase copied exactly from the essay.'),
        improved: z.string().describe('The corrected or more natural English version.'),
        why: z.string().describe('One short sentence explaining the change.'),
      }),
    )
    .max(8),
  useful_vocabulary: z
    .array(
      z.object({
        word: z.string().describe('An English word or collocation that would have strengthened this essay.'),
        meaning: z.string(),
        example: z.string().describe('An English example sentence on this essay topic.'),
      }),
    )
    .max(6),
})

export type Feedback = z.infer<typeof FeedbackSchema>
export type CriterionKey = 'task_response' | 'coherence_cohesion' | 'lexical_resource' | 'grammatical_range_accuracy'

/** IELTS rule: average the four criteria; .25 rounds up to .5 and .75 rounds up to the next whole band. */
export function overallBand(f: Pick<Feedback, CriterionKey>): number {
  const avg = (f.task_response.band + f.coherence_cohesion.band + f.lexical_resource.band + f.grammatical_range_accuracy.band) / 4
  const whole = Math.floor(avg)
  const frac = avg - whole
  return whole + (frac < 0.25 ? 0 : frac < 0.75 ? 0.5 : 1)
}
