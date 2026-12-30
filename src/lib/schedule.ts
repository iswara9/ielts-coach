// Spaced repetition for flashcards: the gap grows each time you remember a word.
// Pure functions, so they are easy to test. Days count from local midnight, so a card
// due "tomorrow" can be reviewed any time tomorrow.

export type Grade = 'again' | 'hard' | 'good' | 'easy'
export const GRADES: { id: Grade; label: string }[] = [
  { id: 'again', label: 'Again' },
  { id: 'hard', label: 'Hard' },
  { id: 'good', label: 'Good' },
  { id: 'easy', label: 'Easy' },
]

const MAX_DAYS = 365
const AGAIN_MS = 10 * 60_000

/** The new gap in days after answering with this grade. 0 means "again, later today". */
export function nextInterval(interval: number, grade: Grade): number {
  const i = Math.max(0, Math.round(interval))
  const days =
    grade === 'again' ? 0
    : grade === 'hard' ? Math.max(1, Math.round(i * 1.2))
    : grade === 'good' ? (i === 0 ? 1 : i === 1 ? 3 : Math.round(i * 2.5))
    : i === 0 ? 4 : Math.max(4, Math.round(i * 3.5))
  return Math.min(MAX_DAYS, days)
}

function startOfDay(t: number): Date {
  const d = new Date(t)
  d.setHours(0, 0, 0, 0)
  return d
}

/** When the card is next due. */
export function dueAfter(intervalDays: number, now = Date.now()): Date {
  if (intervalDays === 0) return new Date(now + AGAIN_MS)
  const d = startOfDay(now)
  d.setDate(d.getDate() + intervalDays)
  return d
}

export function isDue(dueAt: string, now = Date.now()): boolean {
  return Date.parse(dueAt) <= now
}

/** "10 min", "1 day", "3 days", "2 wk", "4 mo" */
export function gapLabel(days: number): string {
  if (days === 0) return '10 min'
  if (days === 1) return '1 day'
  if (days < 14) return `${days} days`
  if (days < 60) return `${Math.round(days / 7)} wk`
  return `${Math.round(days / 30)} mo`
}

/** How a due date reads in the word list. */
export function dueLabel(dueAt: string, now = Date.now()): string {
  const t = Date.parse(dueAt)
  if (t <= now) return 'due now'
  const days = Math.round((startOfDay(t).getTime() - startOfDay(now).getTime()) / 86_400_000)
  if (days === 0) return 'later today'
  if (days === 1) return 'tomorrow'
  return `in ${gapLabel(days)}`
}
