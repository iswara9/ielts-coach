import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AttemptCost } from '../components/AttemptCost'
import { Link, useParams } from 'react-router-dom'
import { SaveFromText } from '../components/SaveWord'
import {
  clearReadingDraft, effectiveStatus, focusLabel, getReading, loadReadingDraft, markQuestion, questionsOf, READING_MINUTES,
  resetSet, roughBand, saveReadingDraft, saveResult, score, scoreByType, type Question, type ReadingAttempt, type ReadingSet as SetData, type Responses,
} from '../lib/reading'

const back = <Link to="/practice/reading" className="text-sm font-semibold text-brand">← Reading</Link>

export default function ReadingSet() {
  const { id = '' } = useParams()
  const [attempt, setAttempt] = useState<ReadingAttempt | null | undefined>(undefined) // undefined: loading
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    let timer: number | undefined
    const load = () =>
      getReading(id)
        .then((a) => {
          if (!active) return
          setAttempt(a)
          if (a && effectiveStatus(a) === 'grading') timer = window.setTimeout(load, 5000) // still being written
        })
        .catch((e: Error) => active && setError(e.message))
    load()
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [id])

  if (error) return <Page><p className="text-bad">{error}</p></Page>
  if (attempt === undefined) return <Page><p className="text-muted">Loading…</p></Page>
  if (attempt === null) return <Page><p className="text-muted">This set was not found. It may belong to another account.</p></Page>

  const status = effectiveStatus(attempt)
  const set = attempt.prompt.set
  if (status === 'grading') {
    return (
      <Page>
        <div role="status" className="flex flex-col items-center gap-3 py-16 text-center">
          <span className="size-10 animate-spin rounded-full border-4 border-mint-strong border-t-brand" aria-hidden="true" />
          <p className="font-semibold">Still writing your set…</p>
          <p className="text-sm text-muted">This page updates by itself.</p>
        </div>
      </Page>
    )
  }
  if (status === 'failed' || !set) {
    const reason = attempt.feedback && 'error' in attempt.feedback ? attempt.feedback.error : 'The server stopped before the set was saved.'
    return (
      <Page>
        <div className="flex flex-col gap-3 rounded-2xl bg-[#FDECEC] p-4">
          <p className="font-semibold text-bad">This set could not be written</p>
          <p className="text-sm">{reason}</p>
          <Link to={`/practice/reading?focus=${attempt.prompt.focus}`} className="self-start text-sm font-semibold text-brand underline">Make another set</Link>
        </div>
      </Page>
    )
  }
  if (status === 'done' && attempt.answer) return <Results attempt={attempt} set={set} onRetake={(a) => setAttempt(a)} />
  return <Test key={attempt.id} attempt={attempt} set={set} onDone={(a) => setAttempt(a)} />
}

function Page({ children }: { children: ReactNode }) {
  return <div className="mx-auto flex max-w-2xl flex-col gap-4">{back}{children}</div>
}

// ---- Taking the test ----

/** Part of a mock test: a shared deadline for all passages, and answers sent when time runs out. */
export type ReadingMock = { label: string; submitLabel: string; deadline: number }

export function Test({ attempt, set, onDone, mock }: { attempt: ReadingAttempt; set: SetData; onDone: (a: ReadingAttempt) => void; mock?: ReadingMock }) {
  const [draft] = useState(() => loadReadingDraft(attempt.id))
  const [responses, setResponses] = useState<Responses>(draft?.responses ?? {})
  const [startedAt] = useState(() => draft?.startedAt ?? Date.now())
  const [now, setNow] = useState(() => Date.now())
  const [tab, setTab] = useState<'passage' | 'questions'>('passage')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const questions = questionsOf(set)
  const answered = questions.filter((q) => responses[q.key]?.trim()).length

  useEffect(() => saveReadingDraft(attempt.id, { responses, startedAt }), [attempt.id, responses, startedAt])
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [])

  const answer = (key: string, value: string) => setResponses((r) => ({ ...r, [key]: value }))

  const sent = useRef(false)
  async function submit(timeUp = false) {
    const missing = questions.length - answered
    if (!timeUp && missing > 0 && !window.confirm(`${missing} question${missing === 1 ? ' is' : 's are'} unanswered. Check your answers anyway?`)) return
    setSaving(true)
    setError(null)
    const { correct, total } = score(set, responses)
    const band = roughBand(correct, total)
    const result = { responses, correct, total, by_type: scoreByType(set, responses), minutes: Math.max(1, Math.round((Date.now() - startedAt) / 60_000)) }
    sent.current = true
    const failed = await saveResult(attempt.id, result, band)
    setSaving(false)
    if (failed) {
      sent.current = false
      setError(`Your answers could not be saved: ${failed}. They are still here; try again.`)
      return
    }
    clearReadingDraft(attempt.id)
    onDone({ ...attempt, status: 'done', band, answer: result })
    window.scrollTo(0, 0)
  }

  const secondsLeft = mock ? Math.ceil((mock.deadline - now) / 1000) : READING_MINUTES * 60 - Math.floor((now - startedAt) / 1000)
  // In a mock test the answers go in when time is up, as in the exam.
  useEffect(() => {
    if (mock && secondsLeft <= 0 && !sent.current) submit(true)
  })

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        {mock ? <span className="text-sm font-semibold text-brand">{mock.label}</span> : back}
        <Timer secondsLeft={secondsLeft} />
      </div>

      <div role="tablist" className="sticky top-0 z-10 grid grid-cols-2 gap-1 rounded-xl bg-line p-1 lg:hidden">
        {(['passage', 'questions'] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => {
              setTab(t)
              window.scrollTo(0, 0)
            }}
            className={`h-10 rounded-lg text-sm font-semibold ${tab === t ? 'bg-white text-brand shadow-sm' : 'text-muted'}`}
          >
            {t === 'passage' ? 'Passage' : `Questions ${answered}/${questions.length}`}
          </button>
        ))}
      </div>

      <div className="lg:grid lg:grid-cols-2 lg:gap-8">
        <article className={`${tab === 'passage' ? '' : 'hidden'} lg:block lg:h-[calc(100vh-8rem)] lg:overflow-y-auto lg:pr-4`}>
          <Passage set={set} />
        </article>

        <div className={`${tab === 'questions' ? '' : 'hidden'} flex-col gap-6 lg:flex lg:h-[calc(100vh-8rem)] lg:overflow-y-auto lg:pr-2 ${tab === 'questions' ? 'flex' : ''}`}>
          <QuestionGroups set={set} questions={questions} responses={responses} onAnswer={answer} />
          {error && <p role="alert" className="rounded-xl bg-[#FDECEC] p-3 text-sm text-bad">{error}</p>}
          <button type="button" onClick={() => submit()} disabled={saving} className="h-12 flex-none rounded-xl bg-brand text-[15px] font-semibold text-white disabled:opacity-50">
            {saving ? 'Saving…' : mock ? `${mock.submitLabel} (${answered}/${questions.length} answered)` : `Check answers (${answered}/${questions.length} answered)`}
          </button>
          <p className="pb-4 text-xs text-muted">Your answers are saved on this device as you go.</p>
        </div>
      </div>
    </div>
  )
}

function Passage({ set }: { set: SetData }) {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-bold leading-snug">{set.title}</h1>
      {set.paragraphs.map((p) => (
        <p key={p.label} className="flex gap-3 text-[15px] leading-relaxed">
          <span className="flex-none font-bold text-brand">{p.label}</span>
          <span>{p.text}</span>
        </p>
      ))}
    </div>
  )
}

const range = (qs: Question[]) => (qs.length === 1 ? `Question ${qs[0].n}` : `Questions ${qs[0].n}–${qs[qs.length - 1].n}`)
const limitText = (n: number) => (n === 1 ? 'ONE WORD ONLY' : `NO MORE THAN ${n === 2 ? 'TWO' : 'THREE'} WORDS`)

function QuestionGroups({ set, questions, responses, onAnswer }: { set: SetData; questions: Question[]; responses: Responses; onAnswer: (k: string, v: string) => void }) {
  const headings = questions.filter((q) => q.kind === 'heading')
  const tfng = questions.filter((q) => q.kind === 'tfng')
  const completion = questions.filter((q) => q.kind === 'completion')
  return (
    <>
      {headings.length > 0 && (
        <section className="flex flex-col gap-3">
          <Instructions title={range(headings)}>Choose the correct heading for each paragraph from the list of headings below.</Instructions>
          <ol className="flex flex-col gap-1 rounded-xl border border-line p-3 text-sm">
            {set.heading_options.map((h) => (
              <li key={h.id} className="flex gap-2"><span className="w-8 flex-none font-semibold text-brand">{h.id}</span>{h.text}</li>
            ))}
          </ol>
          {headings.map((q) => q.kind === 'heading' && (
            <label key={q.key} className="flex items-center gap-3 text-sm">
              <Num n={q.n} />
              <span className="w-20 flex-none font-medium">Paragraph {q.paragraph}</span>
              <select
                value={responses[q.key] ?? ''}
                onChange={(e) => onAnswer(q.key, e.target.value)}
                className="h-11 min-w-0 flex-1 rounded-xl border border-[#D0D5DD] bg-white px-2 focus:outline-2 focus:outline-brand"
              >
                <option value="">Choose…</option>
                {set.heading_options.map((h) => <option key={h.id} value={h.id}>{h.id}. {h.text}</option>)}
              </select>
            </label>
          ))}
        </section>
      )}

      {tfng.length > 0 && (
        <section className="flex flex-col gap-3">
          <Instructions title={range(tfng)}>
            Do the statements agree with the information in the passage? <b>TRUE</b> if the statement agrees with the information, <b>FALSE</b> if it contradicts the information, <b>NOT GIVEN</b> if there is no information on this.
          </Instructions>
          {tfng.map((q) => q.kind === 'tfng' && (
            <div key={q.key} className="flex flex-col gap-2">
              <p className="flex gap-3 text-[15px]"><Num n={q.n} />{q.statement}</p>
              <div role="radiogroup" aria-label={`Question ${q.n}`} className="ml-10 grid grid-cols-3 gap-2">
                {(['TRUE', 'FALSE', 'NOT GIVEN'] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={responses[q.key] === v}
                    onClick={() => onAnswer(q.key, v)}
                    className={`h-10 rounded-lg border text-xs font-semibold ${responses[q.key] === v ? 'border-brand bg-brand text-white' : 'border-[#D0D5DD] text-ink hover:border-brand'}`}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </section>
      )}

      {completion.length > 0 && (
        <section className="flex flex-col gap-3">
          <Instructions title={range(completion)}>
            Complete the sentences. Choose <b>{limitText(set.completion_word_limit)}</b> from the passage for each answer.
          </Instructions>
          {completion.map((q) => {
            if (q.kind !== 'completion') return null
            const [before, after = ''] = q.sentence.split(/_{3,}/)
            return (
              <p key={q.key} className="flex gap-3 text-[15px] leading-loose">
                <Num n={q.n} />
                <span>
                  {before}
                  <input
                    aria-label={`Question ${q.n}`}
                    value={responses[q.key] ?? ''}
                    onChange={(e) => onAnswer(q.key, e.target.value)}
                    spellCheck={false}
                    autoCorrect="off"
                    autoCapitalize="off"
                    autoComplete="off"
                    className="mx-1 h-9 w-40 rounded-lg border border-[#D0D5DD] px-2 align-baseline focus:outline-2 focus:outline-brand"
                  />
                  {after}
                </span>
              </p>
            )
          })}
        </section>
      )}
    </>
  )
}

function Instructions({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-xl bg-[#F7F8FA] p-3">
      <p className="text-sm font-bold">{title}</p>
      <p className="mt-1 text-[13px] text-muted">{children}</p>
    </div>
  )
}

function Num({ n }: { n: number }) {
  return <span className="flex size-7 flex-none items-center justify-center rounded-full bg-mint text-xs font-bold text-brand-dark">{n}</span>
}

function Timer({ secondsLeft }: { secondsLeft: number }) {
  const over = secondsLeft <= 0
  const s = Math.abs(secondsLeft)
  const text = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
  return (
    <span role="timer" aria-live="off" className={`font-mono text-sm font-semibold tabular-nums ${over ? 'text-bad' : secondsLeft <= 180 ? 'text-warn' : 'text-ink'}`}>
      {over ? `Time's up +${text}` : `${text} left`}
    </span>
  )
}

// ---- Results ----

export function Results({ attempt, set, onRetake }: { attempt: ReadingAttempt; set: SetData; onRetake: (a: ReadingAttempt) => void }) {
  const result = attempt.answer!
  const questions = questionsOf(set)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const headingText = (id: string) => set.heading_options.find((h) => h.id === id)?.text

  async function retake() {
    setBusy(true)
    const failed = await resetSet(attempt.id)
    setBusy(false)
    if (failed) return setError(failed)
    clearReadingDraft(attempt.id)
    onRetake({ ...attempt, status: 'draft', band: null, answer: null })
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5">
      {back}
      <section className="flex flex-col gap-2 rounded-2xl bg-brand p-5 text-white">
        <p className="text-xs font-semibold tracking-wide text-mint-strong uppercase">{focusLabel(attempt.prompt.focus)} · {set.title}</p>
        <div className="flex items-end gap-6">
          <div>
            <p className="text-4xl font-bold">{result.correct}<span className="text-xl font-semibold text-mint-strong">/{result.total}</span></p>
            <p className="text-sm text-mint-strong">correct{result.minutes ? ` in ${result.minutes} min` : ''}</p>
          </div>
          <div>
            <p className="text-4xl font-bold">{attempt.band !== null ? Number(attempt.band).toFixed(1) : '–'}</p>
            <p className="text-sm text-mint-strong">rough band</p>
          </div>
        </div>
        <p className="text-xs text-mint-strong">The band scales this one passage up to the 40 questions of a full test, so treat it as a rough guide.</p>
      </section>

      <AttemptCost attemptId={attempt.id} />
      <div className="flex gap-2">
        <button type="button" onClick={retake} disabled={busy} className="h-11 flex-1 rounded-xl border-2 border-brand text-sm font-semibold text-brand disabled:opacity-50">
          Retake this set
        </button>
        <Link to={`/practice/reading?focus=${attempt.prompt.focus}`} className="flex h-11 flex-1 items-center justify-center rounded-xl bg-brand text-sm font-semibold text-white">
          New set
        </Link>
      </div>
      {error && <p role="alert" className="text-sm text-bad">{error}</p>}

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-semibold">Answers</h2>
        {questions.map((q) => {
          const given = result.responses[q.key] ?? ''
          const mark = markQuestion(q, given, set.completion_word_limit)
          const prompt = q.kind === 'heading' ? `Paragraph ${q.paragraph}` : q.kind === 'tfng' ? q.statement : q.sentence
          const show = (v: string) => (q.kind === 'heading' && v ? `${v}. ${headingText(v) ?? ''}` : v)
          const evidence = q.kind === 'heading' ? null : q.evidence
          const where = q.paragraph
          return (
            <div key={q.key} className={`flex flex-col gap-2 rounded-xl border p-3 ${mark.correct ? 'border-line' : 'border-[#F3C2C2]'}`}>
              <p className="flex gap-3 text-sm">
                <span className={`flex size-7 flex-none items-center justify-center rounded-full text-xs font-bold ${mark.correct ? 'bg-mint text-good' : 'bg-[#FDECEC] text-bad'}`}>
                  {mark.correct ? '✓' : '✗'}
                </span>
                <span className="font-medium"><span className="text-muted">{q.n}.</span> {prompt}</span>
              </p>
              <div className="ml-10 flex flex-col gap-1 text-sm">
                <p>Your answer: <span className={mark.correct ? 'font-semibold text-good' : 'font-semibold text-bad'}>{given ? show(given) : '—'}</span>{mark.note && given ? <span className="text-muted"> · {mark.note}</span> : null}</p>
                {!mark.correct && <p>Correct: <span className="font-semibold text-good">{show(q.answer)}</span></p>}
                <p className="text-muted">{q.explanation}</p>
                {evidence && (
                  <blockquote className="border-l-4 border-mint-strong pl-3 text-[13px] text-ink">
                    {where && <span className="font-bold text-brand">{where} </span>}“{evidence}”
                  </blockquote>
                )}
              </div>
            </div>
          )
        })}
      </section>

      <SaveFromText text={set.paragraphs.map((p) => p.text).join(' ')} source={`Reading · ${set.title}`} />

      <details className="rounded-xl border border-line p-4">
        <summary className="cursor-pointer text-sm font-semibold">Read the passage again</summary>
        <div className="mt-4"><Passage set={set} /></div>
      </details>
      <p className="text-xs text-muted">Passages and answer keys are written by AI and checked automatically against the text. If an answer looks wrong to you, trust your reasoning and the passage.</p>
    </div>
  )
}
