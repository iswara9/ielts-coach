// Plain helpers with no dependencies, shared by the server and the browser.

/** Words as IELTS examiners count them: anything between spaces that has a letter or digit. */
export function countWords(text: string): number {
  return text.trim().split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length
}

export const TASK2_MIN_WORDS = 250 // the IELTS minimum; fewer is allowed but lowers Task Response
export const SUBMIT_MIN_WORDS = 50 // below this there is nothing useful to grade
export const SUBMIT_MAX_WORDS = 900 // keeps one request's cost bounded

/**
 * An AI-written meaning, "(part of speech) definition", that has no Indonesian word yet
 * (those end with " · terjemahan"). Meanings the learner typed are left alone.
 */
export function needsIndonesian(meaning: string | null | undefined): boolean {
  const m = (meaning ?? '').trim()
  return /^\([^)]+\) /.test(m) && !m.includes(' · ')
}
