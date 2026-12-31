import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { MicButton, SpeechUnsupported } from '../components/Mic'
import { useSettings } from '../lib/settings'
import { isMode, loadSpeakingDraft, MODES, newSpeakingDraft, saveSpeakingDraft, submitSpeaking, type SpeakingDraft, type SpokenAnswer } from '../lib/speaking'
import { ANSWER_LIMIT, CUE_CARDS, PREP_SECONDS, type Mode } from '../lib/speakingBank'
import { assignVoices } from '../lib/speech'
import { useListener } from '../lib/useListener'
import { speakText, useVoices } from '../lib/useVoices'

type Phase = 'ready' | 'asking' | 'prep' | 'answering' | 'review' | 'submitting'

/** What the examiner says before a question, as in the real test. */
function examinerLine(draft: SpeakingDraft, i: number): string {
  const q = draft.questions[i]
  const prev = draft.questions[i - 1]
  if (q.part === 1 && !prev) return `In this first part, I'd like to ask you some questions about yourself. ${q.question}`
  if (q.part === 2) return `Now I'm going to give you a topic, and I'd like you to talk about it for one to two minutes. You have one minute to think about what you're going to say, and you can make some notes if you wish. ${q.question}`
  if (q.part === 3 && prev?.part !== 3) {
    const card = CUE_CARDS.find((c) => draft.cue?.startsWith(c.prompt))
    return `${card ? `We've been talking about ${card.title.toLowerCase()}.` : ''} I'd now like to ask you some more general questions. ${q.question}`
  }
  return q.question
}

export default function SpeakingTest() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [initial] = useState<SpeakingDraft>(() => (params.get('resume') && loadSpeakingDraft()) || newSpeakingDraft(isMode(params.get('mode')) ? (params.get('mode') as Mode) : 'part1'))
  return <SpeakingSession initial={initial} onSubmitted={(id) => navigate(`/practice/speaking/result/${id}`, { replace: true })} />
}

/**
 * The test itself. With `mock`, the draft is kept under the mock's own key, the header changes,
 * and the finished answers go to `mock.onFinish` instead of being sent for grading here.
 */
export function SpeakingSession({ initial, onSubmitted, mock }: {
  initial: SpeakingDraft
  onSubmitted?: (id: string) => void
  mock?: { id: string; label: string; onFinish: (draft: SpeakingDraft) => void }
}) {
  const { explainLang, targetBand } = useSettings()
  const [draft, setDraft] = useState<SpeakingDraft>(initial)
  const [phase, setPhase] = useState<Phase>('ready')
  const [current, setCurrent] = useState<SpokenAnswer | null>(null)
  const [since, setSince] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)
  const mic = useListener()
  const { voices } = useVoices()
  const examiner = useMemo(() => assignVoices([{ id: 'E', gender: 'female', accent: 'british' }], voices).E, [voices])
  const stopping = useRef(false)

  const index = draft.answers.length
  const question = draft.questions[index]
  const limit = question ? ANSWER_LIMIT[question.part] : 0
  const elapsed = Math.floor((now - since) / 1000)

  useEffect(() => saveSpeakingDraft(draft, mock?.id), [draft, mock?.id])
  useEffect(() => {
    if (phase !== 'prep' && phase !== 'answering') return
    const t = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(t)
  }, [phase])
  const cancelMic = mic.cancel
  useEffect(() => () => {
    cancelMic()
    window.speechSynthesis?.cancel()
  }, [cancelMic])

  async function ask(i: number) {
    setError(null)
    setPhase('asking')
    await speakText(examinerLine(draft, i), examiner, 0.95)
    if (draft.questions[i].part === 2) {
      setSince(Date.now())
      setNow(Date.now())
      setPhase('prep')
    } else startAnswer()
  }

  async function startAnswer(intro?: string) {
    if (intro) {
      setPhase('asking')
      await speakText(intro, examiner, 0.95)
    }
    stopping.current = false
    setCurrent(null)
    setSince(Date.now())
    setNow(Date.now())
    mic.start()
    setPhase('answering')
  }

  async function finishAnswer() {
    if (stopping.current) return
    stopping.current = true
    const heard = await mic.stop()
    setCurrent({ part: question.part, question: question.question, transcript: heard.text, seconds: heard.seconds, words: heard.words, longPauses: heard.longPauses })
    setPhase('review')
  }

  // Answers stop by themselves at the time limit, and Part 2 preparation ends after one minute.
  useEffect(() => {
    if (phase === 'answering' && elapsed >= limit) finishAnswer()
    if (phase === 'prep' && elapsed >= PREP_SECONDS) startAnswer('All right. Remember you have one to two minutes for this. Please start speaking now.')
  })

  async function next() {
    if (!current) return
    const updated = { ...draft, answers: [...draft.answers, current] }
    setDraft(updated)
    setCurrent(null)
    setNotes('')
    if (updated.answers.length < updated.questions.length) return ask(updated.answers.length)
    if (mock) return mock.onFinish(updated)
    setPhase('submitting')
    const r = await submitSpeaking({ mode: updated.mode, topic: updated.topic, cue: updated.cue, answers: updated.answers, explainLang, targetBand })
    if ('error' in r) {
      setError(r.error)
      setPhase('review')
      setCurrent(updated.answers[updated.answers.length - 1])
      setDraft({ ...updated, answers: updated.answers.slice(0, -1) })
      return
    }
    saveSpeakingDraft(null)
    onSubmitted?.(r.id)
  }

  const modeLabel = MODES.find((m) => m.id === draft.mode)?.label
  const back = mock ? <span className="text-sm font-semibold text-brand">{mock.label}</span> : <Link to="/practice/speaking" className="text-sm font-semibold text-brand">← Speaking</Link>

  if (!mic.supported) return <div className="flex flex-col gap-4">{back}<SpeechUnsupported /></div>
  if (phase === 'submitting') {
    return (
      <div role="status" className="flex flex-col items-center gap-4 py-20 text-center">
        <span className="size-10 animate-spin rounded-full border-4 border-mint-strong border-t-brand" aria-hidden="true" />
        <h1 className="text-xl font-bold">The examiner is grading your answers…</h1>
        <p className="max-w-sm text-sm text-muted">This usually takes about a minute. You can leave: the result is saved under "Your speaking tests".</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        {back}
        <p className="text-sm text-muted tabular-nums">{modeLabel} · {Math.min(index + 1, draft.questions.length)} / {draft.questions.length}</p>
      </div>
      <div className="h-1.5 rounded-full bg-line" aria-hidden="true"><div className="h-1.5 rounded-full bg-brand" style={{ width: `${(index / draft.questions.length) * 100}%` }} /></div>

      {phase === 'ready' ? (
        <section className="flex flex-col items-center gap-4 py-8 text-center">
          <h1 className="text-xl font-bold">{index ? 'Continue your test' : `${modeLabel}: ready?`}</h1>
          <p className="max-w-sm text-sm text-muted">The examiner will ask each question out loud. Your microphone switches on when they finish; tap the red button when you have finished your answer. Speak as you would in the exam.</p>
          <button type="button" onClick={() => ask(index)} className="h-12 rounded-xl bg-brand px-6 text-[15px] font-semibold text-white">{index ? 'Next question' : 'Start'}</button>
        </section>
      ) : (
        <>
          <section className="flex flex-col gap-2 rounded-2xl bg-[#F7F8FA] p-4">
            <p className="text-xs font-semibold tracking-wide text-brand uppercase">Part {question.part}</p>
            {question.part === 2 && draft.cue ? (
              <div className="flex flex-col gap-1 text-[15px]">
                {draft.cue.split('\n').map((l, i) => <p key={i} className={i === 0 ? 'font-semibold' : l.startsWith('-') ? 'ml-3' : 'text-sm text-muted'}>{l}</p>)}
              </div>
            ) : (
              <p className="text-[17px] font-medium">{question.question}</p>
            )}
            {phase === 'asking' && <p className="text-sm text-muted">The examiner is speaking…</p>}
          </section>

          {phase === 'prep' && (
            <section className="flex flex-col gap-2">
              <p className="text-center font-mono text-2xl font-semibold tabular-nums">{Math.max(0, PREP_SECONDS - elapsed)} s to prepare</p>
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={5} placeholder="Notes (only for you, as on the exam paper)"
                className="rounded-xl border border-[#D0D5DD] p-3 text-[15px] focus:outline-2 focus:outline-brand" />
              <button type="button" onClick={() => startAnswer('All right. Please start speaking now.')} className="h-11 rounded-xl border-2 border-brand text-sm font-semibold text-brand">I'm ready to speak</button>
            </section>
          )}

          {phase === 'answering' && (
            <section className="flex flex-col items-center gap-3">
              {question.part === 2 && notes && <p className="w-full rounded-xl border border-line p-3 text-sm whitespace-pre-wrap text-muted">{notes}</p>}
              <p className={`font-mono text-lg font-semibold tabular-nums ${limit - elapsed <= 10 ? 'text-warn' : 'text-ink'}`}>{Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, '0')} <span className="text-sm font-normal text-muted">/ {Math.floor(limit / 60)}:{String(limit % 60).padStart(2, '0')}</span></p>
              <MicButton listening={mic.listening} onStart={mic.start} onStop={finishAnswer} />
              <p className="text-xs text-muted">Speak now. Tap the red button when you finish.</p>
              <p className="min-h-12 w-full text-center text-sm text-muted">{[mic.live.final, mic.live.interim].join(' ').trim()}</p>
            </section>
          )}

          {phase === 'review' && current && (
            <section className="flex flex-col gap-3">
              <div className="rounded-xl border border-line p-3">
                <p className="text-xs text-muted">What the app heard · {current.seconds} s · {current.words} words</p>
                <p className="mt-1 text-[15px]">{current.transcript || <span className="text-bad">Nothing was recognised. Check the microphone and answer again.</span>}</p>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => startAnswer()} className="h-12 flex-1 rounded-xl border-2 border-brand text-sm font-semibold text-brand">Answer again</button>
                <button type="button" onClick={next} disabled={!current.transcript} className="h-12 flex-1 rounded-xl bg-brand text-sm font-semibold text-white disabled:opacity-50">
                  {index + 1 < draft.questions.length ? 'Next question' : 'Finish and get feedback'}
                </button>
              </div>
            </section>
          )}
        </>
      )}
      {(error || mic.error) && <p role="alert" className="rounded-xl bg-[#FDECEC] p-3 text-sm text-bad">{error ?? mic.error}</p>}
    </div>
  )
}
