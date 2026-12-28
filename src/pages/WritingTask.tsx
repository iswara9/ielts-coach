import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { useSettings } from '../lib/settings'
import {
  clearDraft, countWords, CUSTOM_ID, findPrompt, loadDraft, saveDraft, submitEssay,
  SUBMIT_MAX_WORDS, SUBMIT_MIN_WORDS, TASK2_MIN_WORDS, TASK2_MINUTES, type Task2Prompt,
} from '../lib/writing'

export default function WritingTask() {
  const { promptId = '' } = useParams()
  const preset = findPrompt(promptId)
  if (!preset && promptId !== CUSTOM_ID) return <Navigate to="/practice/writing" replace />
  return <Editor key={promptId} promptId={promptId} preset={preset} />
}

function Editor({ promptId, preset }: { promptId: string; preset: Task2Prompt | null }) {
  const { session } = useAuth()
  const { explainLang, targetBand } = useSettings()
  const navigate = useNavigate()
  const [draft] = useState(() => loadDraft(promptId))
  const [question, setQuestion] = useState(preset?.question ?? draft?.question ?? '')
  const [essay, setEssay] = useState(draft?.essay ?? '')
  const [startedAt, setStartedAt] = useState<number | null>(draft?.startedAt ?? null)
  const [now, setNow] = useState(() => Date.now())
  const [grading, setGrading] = useState<number | null>(null) // when grading started
  const [error, setError] = useState<string | null>(null)

  const words = countWords(essay)
  const questionOk = question.trim().length >= 20

  useEffect(() => saveDraft(promptId, { question, essay, startedAt }), [promptId, question, essay, startedAt])

  useEffect(() => {
    if (startedAt === null && grading === null) return
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [startedAt, grading])

  if (grading !== null) return <GradingScreen seconds={Math.max(0, Math.floor((now - grading) / 1000))} />

  const secondsLeft = startedAt === null ? TASK2_MINUTES * 60 : TASK2_MINUTES * 60 - Math.floor((now - startedAt) / 1000)

  async function submit() {
    setError(null)
    setGrading(Date.now())
    setNow(Date.now())
    const minutes = startedAt === null ? null : Math.max(1, Math.round((Date.now() - startedAt) / 60_000))
    const result = await submitEssay({ question: question.trim(), promptId: preset?.id ?? null, essay, minutes, explainLang, targetBand })
    if ('error' in result) {
      setGrading(null)
      setError(result.error)
      return
    }
    clearDraft(promptId)
    navigate(`/practice/writing/result/${result.id}`, { replace: true })
  }

  const canSubmit = !!session && questionOk && words >= SUBMIT_MIN_WORDS && words <= SUBMIT_MAX_WORDS

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <Link to="/practice/writing" className="text-sm font-semibold text-brand">← Writing Task 2</Link>
        <Timer secondsLeft={secondsLeft} started={startedAt !== null} />
      </div>

      {preset ? (
        <section className="rounded-2xl border border-line bg-[#F7F8FA] p-4">
          <p className="text-xs font-semibold text-brand">{preset.type} · {preset.topic}</p>
          <p className="mt-2 text-[15px] leading-relaxed">{preset.question}</p>
        </section>
      ) : (
        <section className="flex flex-col gap-2">
          <label htmlFor="question" className="text-sm font-semibold">Your question</label>
          <textarea
            id="question"
            rows={3}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Paste or type the Task 2 question here."
            className="rounded-xl border border-[#D0D5DD] p-3 text-[15px] focus:outline-2 focus:outline-brand"
          />
        </section>
      )}

      <p className="text-[13px] text-muted">
        Write at least {TASK2_MIN_WORDS} words. Spell check is off, as in the real test. Your essay is saved on this device as you type.
      </p>

      <textarea
        aria-label="Your essay"
        value={essay}
        onChange={(e) => {
          setEssay(e.target.value)
          if (startedAt === null && e.target.value.trim()) {
            setStartedAt(Date.now())
            setNow(Date.now())
          }
        }}
        spellCheck={false}
        autoCorrect="off"
        autoCapitalize="off"
        autoComplete="off"
        rows={16}
        placeholder="Start writing. The timer starts with your first word."
        className="min-h-[50vh] rounded-xl border border-[#D0D5DD] p-4 text-base leading-relaxed focus:outline-2 focus:outline-brand"
      />

      <div className="flex items-center justify-between text-sm">
        <span className={words >= TASK2_MIN_WORDS ? 'font-semibold text-good' : 'text-muted'}>
          {words} words{words < TASK2_MIN_WORDS ? ` · ${TASK2_MIN_WORDS - words} to go` : ''}
        </span>
        {words > SUBMIT_MAX_WORDS && <span className="text-bad">Over {SUBMIT_MAX_WORDS} words</span>}
      </div>

      {error && <p role="alert" className="rounded-xl bg-[#FDECEC] p-3 text-sm text-bad">{error}</p>}
      {session && words >= SUBMIT_MIN_WORDS && words < TASK2_MIN_WORDS && (
        <p className="text-[13px] text-muted">Under {TASK2_MIN_WORDS} words lowers your Task Response score in the real test, and the feedback will reflect that.</p>
      )}
      {!session && (
        <p className="text-sm text-muted">
          <Link to="/sign-in" className="font-semibold text-brand underline">Sign in</Link> to get feedback. Your essay stays saved here meanwhile.
        </p>
      )}

      <button
        type="button"
        onClick={submit}
        disabled={!canSubmit}
        className="h-12 rounded-xl bg-brand text-[15px] font-semibold text-white disabled:opacity-50"
      >
        Get feedback
      </button>
    </div>
  )
}

function Timer({ secondsLeft, started }: { secondsLeft: number; started: boolean }) {
  const over = secondsLeft <= 0
  const s = Math.abs(secondsLeft)
  const text = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
  const color = !started ? 'text-muted' : over ? 'text-bad' : secondsLeft <= 300 ? 'text-warn' : 'text-ink'
  return (
    <span role="timer" aria-live="off" className={`font-mono text-sm font-semibold tabular-nums ${color}`}>
      {over ? `Time's up +${text}` : `${text} left`}
    </span>
  )
}

function GradingScreen({ seconds }: { seconds: number }) {
  return (
    <div role="status" className="flex flex-col items-center gap-4 py-20 text-center">
      <span className="size-10 animate-spin rounded-full border-4 border-mint-strong border-t-brand" aria-hidden="true" />
      <h1 className="text-xl font-bold">Grading your essay…</h1>
      <p className="max-w-sm text-sm text-muted">
        This usually takes about a minute. You can leave this screen: the result is saved under "Your essays".
      </p>
      <p className="font-mono text-sm text-muted tabular-nums">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</p>
    </div>
  )
}
