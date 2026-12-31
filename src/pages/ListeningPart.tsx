import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AttemptCost } from '../components/AttemptCost'
import { Link, useParams } from 'react-router-dom'
import { SaveFromText } from '../components/SaveWord'
import {
  buildLines, clearListeningDraft, effectiveStatus, evidenceLines, getListening, limitText, listeningBand, loadListeningDraft, markListening, questionsOf, resetListening,
  saveListeningDraft, saveListeningResult, scoreListening, type ListeningAttempt, type ListeningSet, type LQuestion, type Mode, type Responses,
} from '../lib/listening'
import { ScriptPlayer, type PlayerState } from '../lib/speech'
import { browserSynth, makeUtterance, useVoices } from '../lib/useVoices'

const back = <Link to="/practice/listening" className="text-sm font-semibold text-brand">← Listening</Link>
const LETTERS = ['A', 'B', 'C', 'D']

export default function ListeningPart() {
  const { id = '' } = useParams()
  const [attempt, setAttempt] = useState<ListeningAttempt | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    let timer: number | undefined
    const load = () =>
      getListening(id)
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

  const page = (child: ReactNode) => <div className="flex flex-col gap-4">{back}{child}</div>
  if (error) return page(<p className="text-bad">{error}</p>)
  if (attempt === undefined) return page(<p className="text-muted">Loading…</p>)
  if (attempt === null) return page(<p className="text-muted">This listening part was not found.</p>)
  const status = effectiveStatus(attempt)
  const set = attempt.prompt.set
  if (status === 'grading') {
    return page(
      <div role="status" className="flex flex-col items-center gap-3 py-16 text-center">
        <span className="size-10 animate-spin rounded-full border-4 border-mint-strong border-t-brand" aria-hidden="true" />
        <p className="font-semibold">Still writing your listening part…</p>
        <p className="text-sm text-muted">This page updates by itself.</p>
      </div>,
    )
  }
  if (status === 'failed' || !set) {
    const reason = attempt.feedback?.error ?? 'The server stopped before the part was saved.'
    return page(
      <div className="flex flex-col gap-3 rounded-2xl bg-[#FDECEC] p-4">
        <p className="font-semibold text-bad">This part could not be written</p>
        <p className="text-sm">{reason}</p>
        <Link to={`/practice/listening?part=${attempt.prompt.part}`} className="self-start text-sm font-semibold text-brand underline">Make another part</Link>
      </div>,
    )
  }
  if (status === 'done' && attempt.answer) return <ListeningResults attempt={attempt} set={set} onRetake={setAttempt} />
  return <ListeningTest key={attempt.id} attempt={attempt} set={set} onDone={setAttempt} />
}

// ---- Audio ----

function usePlayer(set: ListeningSet) {
  const { supported, voices, ready } = useVoices()
  const lines = useMemo(() => buildLines(set, voices), [set, voices])
  const [state, setState] = useState<PlayerState>({ status: 'idle', index: 0 })
  const ref = useRef<ScriptPlayer | null>(null)
  const rate = useRef(1)

  useEffect(() => {
    if (!supported) return
    const p = new ScriptPlayer(lines, browserSynth(), makeUtterance, setState)
    p.rate = rate.current
    ref.current = p
    return () => p.stop()
  }, [supported, lines])

  const controls = useMemo(
    () => ({
      play: (from?: number) => ref.current?.play(from),
      pause: () => ref.current?.pause(),
      stop: () => ref.current?.stop(),
      sayOne: (i: number) => ref.current?.sayOne(i),
      setRate: (r: number) => {
        rate.current = r
        if (ref.current) ref.current.rate = r
      },
    }),
    [],
  )
  return { supported, ready, lines, state, controls }
}

// ---- Taking the test ----

/** Part of a mock test: test mode only (the audio plays once), with its own header and button. */
export type ListeningMock = { label: string; submitLabel: string }

export function ListeningTest({ attempt, set, onDone, mock }: { attempt: ListeningAttempt; set: ListeningSet; onDone: (a: ListeningAttempt) => void; mock?: ListeningMock }) {
  const [draft] = useState(() => loadListeningDraft(attempt.id))
  const [responses, setResponses] = useState<Responses>(draft?.responses ?? {})
  const [mode, setMode] = useState<Mode>(mock ? 'test' : (draft?.mode ?? 'test'))
  const [played, setPlayed] = useState(draft?.played ?? false)
  const [rate, setRate] = useState(1)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { supported, ready, lines, state, controls } = usePlayer(set)
  const questions = questionsOf(set)
  const answered = questions.filter((q) => responses[q.key]?.trim()).length
  const playing = state.status === 'playing'

  useEffect(() => saveListeningDraft(attempt.id, { responses, mode, played }), [attempt.id, responses, mode, played])
  function start(from?: number) {
    setPlayed(true)
    controls.play(mode === 'test' ? 0 : from)
  }

  async function submit() {
    const missing = questions.length - answered
    const warn = [playing ? 'The audio is still playing.' : '', missing ? `${missing} question${missing === 1 ? ' is' : 's are'} unanswered.` : ''].filter(Boolean).join(' ')
    if (warn && !window.confirm(`${warn} Check your answers anyway?`)) return
    controls.stop()
    setSaving(true)
    const { correct, total } = scoreListening(set, responses)
    const band = listeningBand(correct, total)
    const answer = { responses, correct, total, mode }
    const failed = await saveListeningResult(attempt.id, answer, band)
    setSaving(false)
    if (failed) return setError(`Your answers could not be saved: ${failed}. They are still here; try again.`)
    clearListeningDraft(attempt.id)
    onDone({ ...attempt, status: 'done', band, answer })
    window.scrollTo(0, 0)
  }

  const progress = state.status === 'ended' ? 1 : lines.length ? state.index / lines.length : 0

  return (
    <div className="flex flex-col gap-4">
      {mock ? <span className="text-sm font-semibold text-brand">{mock.label}</span> : back}
      <div>
        <p className="text-xs font-semibold tracking-wide text-brand uppercase">Listening · Part {set.part}</p>
        <h1 className="text-xl font-bold">{set.title}</h1>
        <p className="mt-1 text-sm text-muted">{set.context}</p>
      </div>

      {!played && !mock && (
        <div role="radiogroup" aria-label="Mode" className="grid grid-cols-2 gap-2">
          {([['test', 'Test', 'Hear it once, as in the exam'], ['practice', 'Practice', 'Pause, replay and slow down']] as const).map(([m, label, about]) => (
            <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)}
              className={`rounded-xl border-2 p-3 text-left ${mode === m ? 'border-brand bg-mint' : 'border-line hover:border-brand'}`}>
              <p className={`text-sm font-semibold ${mode === m ? 'text-brand-dark' : ''}`}>{label}</p>
              <p className="mt-0.5 text-xs text-muted">{about}</p>
            </button>
          ))}
        </div>
      )}

      <section className="sticky top-0 z-10 flex flex-col gap-2 rounded-2xl border border-line bg-white p-3 shadow-sm">
        {!supported ? (
          <p className="text-sm text-bad">This browser cannot read text aloud. Open the app in Chrome or Safari.</p>
        ) : (
          <>
            <div className="flex items-center gap-2">
              {mode === 'test' ? (
                <>
                  {!played && <button type="button" onClick={() => start()} disabled={!ready} className="h-11 rounded-xl bg-brand px-4 text-sm font-semibold text-white disabled:opacity-50">▶ Start audio</button>}
                  {playing && <p className="flex-1 text-sm font-medium">Playing… in the exam you hear it once.</p>}
                  {played && !playing && (
                    <p className="flex-1 text-sm text-muted">
                      Audio finished.{!mock && <> <button type="button" onClick={() => setMode('practice')} className="font-semibold text-brand underline">Listen again in practice mode</button></>}
                    </p>
                  )}
                  {!played && <p className="text-[13px] text-muted">Read the questions first, as in the exam.</p>}
                </>
              ) : (
                <>
                  <button type="button" aria-label={playing ? 'Pause' : 'Play'} onClick={() => (playing ? controls.pause() : start())} disabled={!ready}
                    className="flex size-11 flex-none items-center justify-center rounded-full bg-brand text-lg text-white disabled:opacity-50">{playing ? '❚❚' : '▶'}</button>
                  <button type="button" aria-label="Back one line" onClick={() => start(Math.max(0, state.index - 1))}
                    className="flex size-11 flex-none items-center justify-center rounded-full border border-[#D0D5DD] text-lg">⟲</button>
                  <label className="ml-auto flex items-center gap-1 text-[13px] text-muted">
                    Speed
                    <select value={rate} onChange={(e) => { const r = Number(e.target.value); setRate(r); controls.setRate(r) }}
                      className="h-9 rounded-lg border border-[#D0D5DD] bg-white px-1 text-sm text-ink">
                      {[0.8, 0.9, 1, 1.1].map((r) => <option key={r} value={r}>{r}×</option>)}
                    </select>
                  </label>
                </>
              )}
            </div>
            <div className="h-1.5 rounded-full bg-line" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
              <div className="h-1.5 rounded-full bg-brand transition-[width]" style={{ width: `${progress * 100}%` }} />
            </div>
          </>
        )}
      </section>

      <Questions set={set} questions={questions} responses={responses} onAnswer={(k, v) => setResponses((r) => ({ ...r, [k]: v }))} />

      {error && <p role="alert" className="rounded-xl bg-[#FDECEC] p-3 text-sm text-bad">{error}</p>}
      <button type="button" onClick={submit} disabled={saving} className="h-12 rounded-xl bg-brand text-[15px] font-semibold text-white disabled:opacity-50">
        {saving ? 'Saving…' : mock ? `${mock.submitLabel} (${answered}/${questions.length} answered)` : `Check answers (${answered}/${questions.length} answered)`}
      </button>
      <p className="text-xs text-muted">The transcript appears after you check your answers. Answers are saved on this device as you go.</p>
    </div>
  )
}

const range = (qs: LQuestion[]) => (qs.length === 1 ? `Question ${qs[0].n}` : `Questions ${qs[0].n}–${qs[qs.length - 1].n}`)

function Questions({ set, questions, responses, onAnswer }: { set: ListeningSet; questions: LQuestion[]; responses: Responses; onAnswer: (k: string, v: string) => void }) {
  const choice = questions.filter((q) => q.kind === 'choice')
  const gaps = questions.filter((q) => q.kind === 'completion')
  return (
    <>
      {choice.length > 0 && (
        <section className="flex flex-col gap-4">
          <div className="rounded-xl bg-[#F7F8FA] p-3"><p className="text-sm font-bold">{range(choice)}</p><p className="mt-1 text-[13px] text-muted">Choose the correct letter, <b>A</b>, <b>B</b> or <b>C</b>.</p></div>
          {choice.map((q) => q.kind === 'choice' && (
            <div key={q.key} role="radiogroup" aria-label={`Question ${q.n}`} className="flex flex-col gap-2">
              <p className="flex gap-3 text-[15px] font-medium"><Num n={q.n} />{q.question}</p>
              {q.options.map((o, k) => (
                <button key={k} type="button" role="radio" aria-checked={responses[q.key] === String(k)} onClick={() => onAnswer(q.key, String(k))}
                  className={`ml-10 flex min-h-11 items-center gap-3 rounded-xl border px-3 py-2 text-left text-sm ${responses[q.key] === String(k) ? 'border-brand bg-mint font-semibold text-brand-dark' : 'border-[#D0D5DD] hover:border-brand'}`}>
                  <span className="w-4 font-bold">{LETTERS[k]}</span>{o}
                </button>
              ))}
            </div>
          ))}
        </section>
      )}
      {gaps.length > 0 && (
        <section className="flex flex-col gap-3">
          <div className="rounded-xl bg-[#F7F8FA] p-3"><p className="text-sm font-bold">{range(gaps)}</p><p className="mt-1 text-[13px] text-muted">Complete the notes. Write <b>{limitText(set.word_limit)}</b> for each answer.</p></div>
          <div className="flex flex-col gap-3 rounded-xl border border-line p-4">
            {set.notes_title && <p className="text-center text-[15px] font-bold">{set.notes_title}</p>}
            {gaps.map((q) => {
              if (q.kind !== 'completion') return null
              const [before, after = ''] = q.prompt.split(/_{3,}/)
              return (
                <p key={q.key} className="flex gap-3 text-[15px] leading-loose">
                  <Num n={q.n} />
                  <span>
                    {before}
                    <input aria-label={`Question ${q.n}`} value={responses[q.key] ?? ''} onChange={(e) => onAnswer(q.key, e.target.value)}
                      spellCheck={false} autoCorrect="off" autoCapitalize="off" autoComplete="off"
                      className="mx-1 h-9 w-36 rounded-lg border border-[#D0D5DD] px-2 align-baseline focus:outline-2 focus:outline-brand" />
                    {after}
                  </span>
                </p>
              )
            })}
          </div>
        </section>
      )}
    </>
  )
}

function Num({ n }: { n: number }) {
  return <span className="flex size-7 flex-none items-center justify-center rounded-full bg-mint text-xs font-bold text-brand-dark">{n}</span>
}

// ---- Results ----

export function ListeningResults({ attempt, set, onRetake }: { attempt: ListeningAttempt; set: ListeningSet; onRetake: (a: ListeningAttempt) => void }) {
  const result = attempt.answer!
  const questions = questionsOf(set)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { supported, state, controls } = usePlayer(set)
  const marks = evidenceLines(set, questions)
  const speakerName = (id: string) => set.speakers.find((s) => s.id === id)?.name ?? id

  async function retake() {
    setBusy(true)
    const failed = await resetListening(attempt.id)
    setBusy(false)
    if (failed) return setError(failed)
    clearListeningDraft(attempt.id)
    onRetake({ ...attempt, status: 'draft', band: null, answer: null })
  }

  return (
    <div className="flex flex-col gap-5">
      {back}
      <section className="flex flex-col gap-2 rounded-2xl bg-brand p-5 text-white">
        <p className="text-xs font-semibold tracking-wide text-mint-strong uppercase">Part {set.part} · {set.title} · {result.mode === 'test' ? 'test mode' : 'practice mode'}</p>
        <div className="flex items-end gap-6">
          <div><p className="text-4xl font-bold">{result.correct}<span className="text-xl font-semibold text-mint-strong">/{result.total}</span></p><p className="text-sm text-mint-strong">correct</p></div>
          <div><p className="text-4xl font-bold">{attempt.band !== null ? Number(attempt.band).toFixed(1) : '–'}</p><p className="text-sm text-mint-strong">rough band</p></div>
        </div>
        <p className="text-xs text-mint-strong">The band scales this one part up to the 40 questions of a full test, so treat it as a rough guide.</p>
      </section>

      <AttemptCost attemptId={attempt.id} />
      <div className="flex gap-2">
        <button type="button" onClick={retake} disabled={busy} className="h-11 flex-1 rounded-xl border-2 border-brand text-sm font-semibold text-brand disabled:opacity-50">Retake this part</button>
        <Link to={`/practice/listening?part=${set.part}`} className="flex h-11 flex-1 items-center justify-center rounded-xl bg-brand text-sm font-semibold text-white">New part</Link>
      </div>
      {error && <p role="alert" className="text-sm text-bad">{error}</p>}

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-semibold">Answers</h2>
        {questions.map((q) => {
          const given = result.responses[q.key] ?? ''
          const mark = markListening(q, given, set.word_limit)
          const show = (v: string) => (q.kind === 'choice' && v !== '' ? `${LETTERS[Number(v)]}. ${q.options[Number(v)]}` : v)
          const right = q.kind === 'choice' ? show(String(q.answer)) : q.answer
          return (
            <div key={q.key} className={`flex flex-col gap-2 rounded-xl border p-3 ${mark.correct ? 'border-line' : 'border-[#F3C2C2]'}`}>
              <p className="flex gap-3 text-sm">
                <span className={`flex size-7 flex-none items-center justify-center rounded-full text-xs font-bold ${mark.correct ? 'bg-mint text-good' : 'bg-[#FDECEC] text-bad'}`}>{mark.correct ? '✓' : '✗'}</span>
                <span className="font-medium"><span className="text-muted">{q.n}.</span> {q.kind === 'choice' ? q.question : q.prompt}</span>
              </p>
              <div className="ml-10 flex flex-col gap-1 text-sm">
                <p>Your answer: <span className={mark.correct ? 'font-semibold text-good' : 'font-semibold text-bad'}>{given ? show(given) : '—'}</span>{mark.note && given ? <span className="text-muted"> · {mark.note}</span> : null}</p>
                {!mark.correct && <p>Correct: <span className="font-semibold text-good">{right}</span></p>}
                <p className="text-muted">{q.explanation}</p>
                <blockquote className="border-l-4 border-mint-strong pl-3 text-[13px]">“{q.evidence}”</blockquote>
              </div>
            </div>
          )
        })}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold">Transcript</h2>
        <p className="text-[13px] text-muted">{supported ? 'Tap a line to hear it again. ' : ''}Numbers show where each answer is.</p>
        <div className="flex flex-col gap-1 rounded-xl border border-line p-3">
          {set.lines.map((l, i) => {
            const qs = marks.get(i)
            const speaking = state.index === i + 1 && state.status !== 'idle'
            return (
              <button key={i} type="button" disabled={!supported} onClick={() => controls.sayOne(i + 1)}
                className={`flex gap-2 rounded-lg p-2 text-left text-sm ${speaking ? 'bg-mint' : qs ? 'bg-[#F7F8FA]' : 'hover:bg-[#F7F8FA]'}`}>
                <span className="w-20 flex-none truncate text-xs font-semibold text-brand">{speakerName(l.speaker)}</span>
                <span className="flex-1">{l.text}</span>
                {qs && <span className="flex-none self-start rounded-md bg-mint px-1.5 text-xs font-bold text-brand-dark">{qs.join(', ')}</span>}
              </button>
            )
          })}
        </div>
      </section>

      <SaveFromText text={set.lines.map((l) => l.text).join(' ')} source={`Listening · ${set.title}`} />
    </div>
  )
}
