import { useEffect, useState } from 'react'
import { AttemptCost } from '../components/AttemptCost'
import { Link, useParams } from 'react-router-dom'
import { SaveWordButton } from '../components/SaveWord'
import { effectiveStatus, getSpeaking, isSpeakingFeedback, MODES, type SpeakingAttempt, type StoredSpeakingFeedback } from '../lib/speaking'

const CRITERIA = [
  ['fluency_coherence', 'Fluency and Coherence'],
  ['lexical_resource', 'Lexical Resource'],
  ['grammatical_range_accuracy', 'Grammatical Range and Accuracy'],
] as const

const perMinute = (words: number, seconds: number) => (seconds >= 5 ? Math.round((words / seconds) * 60) : null)

export default function SpeakingResult() {
  const { id = '' } = useParams()
  const [attempt, setAttempt] = useState<SpeakingAttempt | null | undefined>(undefined) // undefined: loading
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    let timer: number | undefined
    const load = () =>
      getSpeaking(id)
        .then((a) => {
          if (!active) return
          setAttempt(a)
          if (a && effectiveStatus(a) === 'grading') timer = window.setTimeout(load, 5000)
        })
        .catch((e: Error) => active && setError(e.message))
    load()
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [id])

  const back = <Link to="/practice/speaking" className="text-sm font-semibold text-brand">← Speaking</Link>
  if (error) return <div className="flex flex-col gap-4">{back}<p className="text-bad">{error}</p></div>
  if (attempt === undefined) return <div className="flex flex-col gap-4">{back}<p className="text-muted">Loading…</p></div>
  if (attempt === null) return <div className="flex flex-col gap-4">{back}<p className="text-muted">This test was not found. It may belong to another account.</p></div>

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
  if (status === 'failed' || !isSpeakingFeedback(attempt.feedback)) {
    const reason = attempt.feedback && 'error' in attempt.feedback ? attempt.feedback.error : 'Grading stopped before it finished.'
    return (
      <div className="flex flex-col gap-4">
        {back}
        <h1 className="text-[22px] font-bold">Grading failed</h1>
        <p className="rounded-xl bg-[#FDECEC] p-3 text-sm text-bad">{reason}</p>
        <p className="text-sm text-muted">If your unfinished test is still on this device, you can send it again from the Speaking page.</p>
        <Answers attempt={attempt} open />
      </div>
    )
  }
  return <SpeakingFeedbackView attempt={attempt} feedback={attempt.feedback} back={back} />
}

export function SpeakingFeedbackView({ attempt, feedback: f, back }: { attempt: SpeakingAttempt; feedback: StoredSpeakingFeedback; back: React.ReactNode }) {
  const target = f.target_band
  const gap = target === null ? null : target - f.overall_band
  return (
    <div className="flex flex-col gap-5">
      {back}
      <section className="rounded-2xl bg-brand p-5 text-white">
        <p className="text-xs font-semibold tracking-wide text-mint-strong uppercase">Estimated speaking band</p>
        <p className="mt-1 text-5xl font-bold">{f.overall_band.toFixed(1)}</p>
        <p className="mt-1 text-xs text-mint">From 3 of the 4 criteria: the AI cannot hear you, so Pronunciation is not scored.</p>
        {gap !== null && <p className="mt-2 text-sm text-mint">{gap > 0 ? `${gap.toFixed(1)} below your target of ${target!.toFixed(1)}` : `At or above your target of ${target!.toFixed(1)}. Well done!`}</p>}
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
              <div className="mt-2 h-2 rounded-full bg-line" aria-hidden="true"><div className="h-2 rounded-full bg-brand" style={{ width: `${(c.band / 9) * 100}%` }} /></div>
              <p className="mt-3 text-sm leading-relaxed">{c.comment}</p>
              {c.strengths.length > 0 && <ul className="mt-3 flex flex-col gap-1 text-sm">{c.strengths.map((s, i) => <li key={i} className="flex gap-2"><span className="text-good" aria-hidden="true">✓</span><span>{s}</span></li>)}</ul>}
              {c.improvements.length > 0 && <ul className="mt-2 flex flex-col gap-1 text-sm">{c.improvements.map((s, i) => <li key={i} className="flex gap-2"><span className="text-warn" aria-hidden="true">→</span><span>{s}</span></li>)}</ul>}
            </article>
          )
        })}
        <article className="rounded-2xl border border-dashed border-line p-4">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-[15px] font-bold">Pronunciation</h2>
            <span className="text-sm text-muted">not scored</span>
          </div>
          <p className="mt-2 text-sm leading-relaxed">{f.pronunciation_hints || 'Nothing in the transcript points to a pronunciation problem.'}</p>
          <Link to="/talk/sounds" className="mt-2 inline-block text-sm font-semibold text-brand">Practise sounds →</Link>
        </article>
      </section>

      {f.next_steps.length > 0 && (
        <section className="rounded-2xl bg-mint p-4 text-brand-dark">
          <h2 className="text-[15px] font-bold">What to practise next</h2>
          <ol className="mt-2 flex list-decimal flex-col gap-1 pl-5 text-sm">{f.next_steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
        </section>
      )}

      {f.better_answers.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-semibold">Better answers</h2>
          {f.better_answers.map((b, i) => (
            <div key={i} className="rounded-xl border border-line p-3 text-sm">
              <p className="text-xs font-semibold text-brand">{b.question}</p>
              <p className="mt-1 text-muted">“{b.original}”</p>
              <p className="mt-2 leading-relaxed">{b.improved}</p>
            </div>
          ))}
        </section>
      )}

      {f.useful_phrases.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-semibold">Useful phrases</h2>
          {f.useful_phrases.map((v, i) => (
            <div key={i} className="flex items-start gap-3 rounded-xl border border-line p-3 text-sm">
              <div className="min-w-0 flex-1">
                <p><strong>{v.phrase}</strong> <span className="text-muted">· {v.meaning}</span></p>
                <p className="mt-1 italic">{v.example}</p>
              </div>
              <SaveWordButton word={{ word: v.phrase, meaning: v.meaning, example: v.example, source: 'Speaking feedback' }} />
            </div>
          ))}
        </section>
      )}

      <Answers attempt={attempt} />
      <AttemptCost attemptId={attempt.id} />
      <p className="text-xs text-muted">An AI estimate from a transcript, to guide your practice; not an official IELTS score.</p>
      <Link to={`/practice/speaking?mode=${attempt.prompt.mode}`} className="flex h-12 items-center justify-center rounded-xl bg-brand text-[15px] font-semibold text-white">Practise again</Link>
    </div>
  )
}

function Answers({ attempt, open }: { attempt: SpeakingAttempt; open?: boolean }) {
  const answers = attempt.answer.answers
  const label = MODES.find((m) => m.id === attempt.prompt.mode)?.label
  return (
    <details open={open} className="rounded-xl border border-line p-3">
      <summary className="cursor-pointer text-sm font-semibold">Your answers · {label} · {answers.length} {answers.length === 1 ? 'answer' : 'answers'}</summary>
      <div className="mt-2 flex flex-col gap-3">
        {answers.map((a, i) => {
          const wpm = perMinute(a.words, a.seconds)
          return (
            <div key={i} className="text-sm">
              <p className="text-xs font-semibold text-brand">Part {a.part} · {a.question}</p>
              <p className="mt-1 leading-relaxed">{a.transcript}</p>
              <p className="mt-1 text-xs text-muted">{a.seconds} s · {a.words} words{wpm ? ` · ${wpm} words a minute` : ''}{a.longPauses ? ` · ${a.longPauses} long ${a.longPauses === 1 ? 'pause' : 'pauses'}` : ''}</p>
            </div>
          )
        })}
      </div>
    </details>
  )
}
