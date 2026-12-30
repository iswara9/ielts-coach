import { useEffect, useState, type ReactNode } from 'react'
import { AttemptCost } from '../components/AttemptCost'
import { Link, useParams } from 'react-router-dom'
import type { CriterionKey } from '../../api/_lib/feedback'
import { SaveWordButton } from '../components/SaveWord'
import { clearDraft, CUSTOM_ID, effectiveStatus, getAttempt, isFeedback, loadDraft, type Attempt, type StoredFeedback } from '../lib/writing'

const CRITERIA: [CriterionKey, string][] = [
  ['task_response', 'Task Response'],
  ['coherence_cohesion', 'Coherence and Cohesion'],
  ['lexical_resource', 'Lexical Resource'],
  ['grammatical_range_accuracy', 'Grammatical Range and Accuracy'],
]

export default function WritingResult() {
  const { id = '' } = useParams()
  const [attempt, setAttempt] = useState<Attempt | null | undefined>(undefined) // undefined: loading
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    let timer: number | undefined
    const load = () =>
      getAttempt(id)
        .then((a) => {
          if (!active) return
          setAttempt(a)
          if (a && effectiveStatus(a) === 'grading') timer = window.setTimeout(load, 5000) // still grading: check again
        })
        .catch((e: Error) => active && setError(e.message))
    load()
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [id])

  // A result that arrived after a dropped connection: the saved draft is this same essay.
  useEffect(() => {
    if (!attempt || attempt.status !== 'done') return
    const key = attempt.prompt.id ?? CUSTOM_ID
    if (loadDraft(key)?.essay === attempt.answer.essay) clearDraft(key)
  }, [attempt])

  const back = <Link to="/practice/writing" className="text-sm font-semibold text-brand">← Writing Task 2</Link>
  if (error) return <div className="flex flex-col gap-4">{back}<p className="text-bad">{error}</p></div>
  if (attempt === undefined) return <div className="flex flex-col gap-4">{back}<p className="text-muted">Loading…</p></div>
  if (attempt === null) return <div className="flex flex-col gap-4">{back}<p className="text-muted">This essay was not found. It may belong to another account.</p></div>

  const status = effectiveStatus(attempt)
  if (status === 'grading') {
    return (
      <div className="flex flex-col gap-4">
        {back}
        <div role="status" className="flex flex-col items-center gap-3 py-16 text-center">
          <span className="size-10 animate-spin rounded-full border-4 border-mint-strong border-t-brand" aria-hidden="true" />
          <p className="font-semibold">Still grading…</p>
          <p className="text-sm text-muted">This page updates by itself.</p>
        </div>
      </div>
    )
  }

  if (status === 'failed' || !isFeedback(attempt.feedback)) {
    const reason = attempt.feedback && 'error' in attempt.feedback ? attempt.feedback.error : 'Grading stopped before it finished.'
    return (
      <div className="flex flex-col gap-4">
        {back}
        <h1 className="text-[22px] font-bold">Grading failed</h1>
        <p className="rounded-xl bg-[#FDECEC] p-3 text-sm text-bad">{reason}</p>
        <p className="text-sm text-muted">No feedback was saved for this essay. On the device you wrote it on, the draft is still there.</p>
        <Link to={`/practice/writing/task/${attempt.prompt.id ?? CUSTOM_ID}`} className="flex h-12 items-center justify-center rounded-xl bg-brand text-[15px] font-semibold text-white">
          Open the essay and try again
        </Link>
      </div>
    )
  }

  return <FeedbackView attempt={attempt} feedback={attempt.feedback} back={back} />
}

export function FeedbackView({ attempt, feedback: f, back }: { attempt: Attempt; feedback: StoredFeedback; back: ReactNode }) {
  const target = f.target_band
  const gap = target === null ? null : target - f.overall_band
  return (
    <div className="flex flex-col gap-5">
      {back}

      <section className="rounded-2xl bg-brand p-5 text-white">
        <p className="text-xs font-semibold tracking-wide text-mint-strong uppercase">Estimated overall band</p>
        <p className="mt-1 text-5xl font-bold">{f.overall_band.toFixed(1)}</p>
        {gap !== null && (
          <p className="mt-2 text-sm text-mint">
            {gap > 0 ? `${gap.toFixed(1)} below your target of ${target!.toFixed(1)}` : `At or above your target of ${target!.toFixed(1)}. Well done!`}
          </p>
        )}
        <p className="mt-3 text-[15px] leading-relaxed">{f.overall_comment}</p>
      </section>

      <section className="flex flex-col gap-3">
        {CRITERIA.map(([key, label]) => {
          const c = f[key]
          return (
            <article key={key} className="rounded-2xl border border-line p-4">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-[15px] font-bold">{label}</h2>
                <span className="text-xl font-bold text-brand">{c.band}</span>
              </div>
              <div className="mt-2 h-2 rounded-full bg-line" aria-hidden="true">
                <div className="h-2 rounded-full bg-brand" style={{ width: `${(c.band / 9) * 100}%` }} />
              </div>
              <p className="mt-3 text-sm leading-relaxed">{c.comment}</p>
              {c.strengths.length > 0 && (
                <ul className="mt-3 flex flex-col gap-1 text-sm">
                  {c.strengths.map((s, i) => <li key={i} className="flex gap-2"><span className="text-good" aria-hidden="true">✓</span><span>{s}</span></li>)}
                </ul>
              )}
              {c.improvements.length > 0 && (
                <ul className="mt-2 flex flex-col gap-1 text-sm">
                  {c.improvements.map((s, i) => <li key={i} className="flex gap-2"><span className="text-warn" aria-hidden="true">→</span><span>{s}</span></li>)}
                </ul>
              )}
            </article>
          )
        })}
      </section>

      {f.next_steps.length > 0 && (
        <section className="rounded-2xl bg-mint p-4 text-brand-dark">
          <h2 className="text-[15px] font-bold">What to practise next</h2>
          <ol className="mt-2 flex list-decimal flex-col gap-1 pl-5 text-sm">
            {f.next_steps.map((s, i) => <li key={i}>{s}</li>)}
          </ol>
        </section>
      )}

      {f.corrections.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-semibold">Corrections</h2>
          {f.corrections.map((c, i) => (
            <div key={i} className="rounded-xl border border-line p-3 text-sm">
              <p className="text-bad line-through decoration-1">{c.original}</p>
              <p className="mt-1 font-medium text-good">{c.improved}</p>
              <p className="mt-1 text-muted">{c.why}</p>
            </div>
          ))}
        </section>
      )}

      {f.useful_vocabulary.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-semibold">Useful vocabulary</h2>
          {f.useful_vocabulary.map((v, i) => (
            <div key={i} className="flex items-start gap-3 rounded-xl border border-line p-3 text-sm">
              <div className="min-w-0 flex-1">
                <p><strong>{v.word}</strong> <span className="text-muted">· {v.meaning}</span></p>
                <p className="mt-1 italic">{v.example}</p>
              </div>
              <SaveWordButton word={{ word: v.word, meaning: v.meaning, example: v.example, source: 'Writing feedback' }} />
            </div>
          ))}
        </section>
      )}

      <details className="rounded-xl border border-line p-3">
        <summary className="cursor-pointer text-sm font-semibold">Your essay · {attempt.answer.words} words{attempt.answer.minutes ? ` · ${attempt.answer.minutes} min` : ''}</summary>
        <p className="mt-2 text-xs font-semibold text-brand">Question</p>
        <p className="text-sm">{attempt.prompt.question}</p>
        <p className="mt-3 text-sm leading-relaxed whitespace-pre-wrap">{attempt.answer.essay}</p>
      </details>

      <AttemptCost attemptId={attempt.id} />
      <p className="text-xs text-muted">An AI estimate to guide your practice, not an official IELTS score.</p>

      <Link to="/practice/writing" className="flex h-12 items-center justify-center rounded-xl bg-brand text-[15px] font-semibold text-white">
        Write another essay
      </Link>
    </div>
  )
}
