import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AttemptCost } from '../components/AttemptCost'
import { createPart, type ListeningAttempt, type Part } from '../lib/listening'
import {
  effectiveStatus, finishMock, getMock, getMockParts, isSettled, LISTENING_PARTS, READING_MOCK_MINUTES, READING_PASSAGES, scoreMock, sortParts, stageOf,
  updateMockFlags, WRITING_MOCK_MINUTES, type MockAttempt, type MockFlags, type MockPart, type MockResult, type Sections,
} from '../lib/mock'
import { clearReadingDraft, createSet, loadReadingDraft, roughBand, saveResult, score, scoreByType, type ReadingAttempt } from '../lib/reading'
import { recognitionSupported } from '../lib/recognition'
import { useSettings } from '../lib/settings'
import { loadSpeakingDraft, newSpeakingDraft, saveSpeakingDraft, submitSpeaking, type SpeakingDraft } from '../lib/speaking'
import { clearDraft, countWords, loadDraft, saveDraft, submitEssay, SUBMIT_MAX_WORDS, SUBMIT_MIN_WORDS, TASK2_MIN_WORDS } from '../lib/writing'
import { ListeningTest } from './ListeningPart'
import { Test as ReadingTest } from './ReadingSet'
import { SpeakingSession } from './SpeakingTest'

const essayKey = (mockId: string) => `mock-${mockId}`
const narrow = (children: ReactNode) => <div className="mx-auto flex max-w-2xl flex-col gap-5">{children}</div>
const back = <Link to="/practice/mock" className="text-sm font-semibold text-brand">← Mock tests</Link>

export default function MockTest() {
  const { id = '' } = useParams()
  const { targetBand } = useSettings()
  const [mock, setMock] = useState<MockAttempt | null | undefined>(undefined)
  const [parts, setParts] = useState<MockPart[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [genErrors, setGenErrors] = useState<Record<string, string>>({})
  const [pending, setPending] = useState<{ writing?: boolean; speaking?: boolean }>({})
  const [sendErrors, setSendErrors] = useState<{ writing?: string; speaking?: string }>({})
  const requested = useRef(new Set<string>())

  const refresh = useCallback(() => getMockParts(id).then(setParts).catch((e: Error) => setError(e.message)), [id])

  useEffect(() => {
    getMock(id).then(setMock).catch((e: Error) => setError(e.message))
    refresh()
  }, [id, refresh])

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [])

  const sections = useMemo(() => sortParts(parts ?? []), [parts])
  const flags = mock?.answer ?? null
  const stage = mock && parts ? stageOf(flags, sections, now) : null
  const lang = mock?.prompt.explain_lang ?? 'en'

  // Ask the AI for every Listening part and Reading passage that has never been requested.
  const request = useCallback(
    (key: string, run: () => Promise<{ id: string } | { error: string }>) => {
      if (requested.current.has(key)) return
      requested.current.add(key)
      setGenErrors((e) => ({ ...e, [key]: '' }))
      run().then((r) => {
        if ('error' in r) setGenErrors((e) => ({ ...e, [key]: r.error }))
        refresh()
      })
      window.setTimeout(refresh, 3000) // the row appears as soon as the AI starts
    },
    [refresh],
  )
  const requestListening = useCallback(
    (n: Part, attempt = 0) => mock && request(`l${n}-${attempt}`, () => createPart({ part: n, topic: mock.prompt.listening_topics[n], explainLang: lang, mockId: id })),
    [mock, request, lang, id],
  )
  const requestReading = useCallback(
    (slot: number, attempt = 0) => mock && request(`r${slot}-${attempt}`, () => createSet({ focus: 'mixed', topic: mock.prompt.reading_topics[slot % READING_PASSAGES], explainLang: lang, mockId: id })),
    [mock, request, lang, id],
  )
  useEffect(() => {
    if (!mock || !parts || mock.status === 'done') return
    for (const n of LISTENING_PARTS) if (!parts.some((p) => p.section === 'listening' && p.prompt.part === n)) requestListening(n)
    const readingRows = parts.filter((p) => p.section === 'reading').length
    for (let slot = readingRows; slot < READING_PASSAGES; slot++) requestReading(slot)
  }, [mock, parts, requestListening, requestReading])

  // Keep checking while the AI is writing or grading something.
  const busy = (parts ?? []).some((p) => effectiveStatus(p) === 'grading') || stage?.kind === 'prepare' || stage?.kind === 'reading-wait'
  useEffect(() => {
    if (!busy) return
    const t = window.setInterval(refresh, 5000)
    return () => window.clearInterval(t)
  }, [busy, refresh])

  const setFlags = useCallback(
    async (patch: MockFlags) => {
      if (!mock) return
      const r = await updateMockFlags(mock.id, mock.answer, patch)
      if ('error' in r) return setError(r.error)
      setMock({ ...mock, answer: r.flags })
    },
    [mock],
  )
  const replacePart = (a: { id: string; status: MockPart['status']; band: number | null; answer: unknown }) =>
    setParts((all) => all?.map((p) => (p.id === a.id ? { ...p, status: a.status, band: a.band, answer: a.answer as MockPart['answer'] } : p)) ?? all)

  // Reading time is up (or ran out while the app was closed): answers saved on this device count.
  const closing = useRef(false)
  useEffect(() => {
    if (stage?.kind !== 'reading-close' || closing.current) return
    closing.current = true
    ;(async () => {
      for (const p of sections.reading.filter((x) => x.status === 'draft')) {
        const attempt = p as unknown as ReadingAttempt
        const set = attempt.prompt.set
        if (!set) continue
        const responses = loadReadingDraft(p.id)?.responses ?? {}
        const { correct, total } = score(set, responses)
        const band = roughBand(correct, total)
        const answer = { responses, correct, total, by_type: scoreByType(set, responses), minutes: READING_MOCK_MINUTES }
        if (!(await saveResult(p.id, answer, band))) {
          clearReadingDraft(p.id)
          replacePart({ id: p.id, status: 'done', band, answer })
        }
      }
      await setFlags({ reading_closed: true })
      closing.current = false
    })()
  }, [stage?.kind, sections.reading, setFlags])

  // ---- Writing and Speaking are graded in the background ----

  function sendEssay() {
    if (!mock) return
    const d = loadDraft(essayKey(mock.id))
    if (!d) return setSendErrors((e) => ({ ...e, writing: 'The essay is not saved on this device.' }))
    setPending((p) => ({ ...p, writing: true }))
    setSendErrors((e) => ({ ...e, writing: undefined }))
    const minutes = d.startedAt ? Math.max(1, Math.round((Date.now() - d.startedAt) / 60_000)) : null
    submitEssay({ question: mock.prompt.writing.question, promptId: mock.prompt.writing.id, essay: d.essay, minutes, explainLang: lang, targetBand, mockId: mock.id }).then((r) => {
      setPending((p) => ({ ...p, writing: false }))
      if ('error' in r) setSendErrors((e) => ({ ...e, writing: r.error }))
      else clearDraft(essayKey(mock.id))
      refresh()
    })
    window.setTimeout(refresh, 3000)
  }
  function sendSpeaking(d: SpeakingDraft | null = mock ? loadSpeakingDraft(mock.id) : null) {
    if (!mock) return
    if (!d) return setSendErrors((e) => ({ ...e, speaking: 'The answers are not saved on this device.' }))
    setPending((p) => ({ ...p, speaking: true }))
    setSendErrors((e) => ({ ...e, speaking: undefined }))
    submitSpeaking({ mode: 'full', topic: d.topic, cue: d.cue, answers: d.answers, explainLang: lang, targetBand, mockId: mock.id }).then((r) => {
      setPending((p) => ({ ...p, speaking: false }))
      if ('error' in r) setSendErrors((e) => ({ ...e, speaking: r.error }))
      else saveSpeakingDraft(null, mock.id)
      refresh()
    })
    window.setTimeout(refresh, 3000)
  }

  if (error) return narrow(<>{back}<p role="alert" className="rounded-xl bg-[#FDECEC] p-3 text-sm text-bad">{error}</p></>)
  if (mock === undefined || parts === null || !stage) return narrow(<>{back}<p className="text-muted">Loading…</p></>)
  if (mock === null) return narrow(<>{back}<p className="text-muted">This mock test was not found. It may belong to another account.</p></>)

  switch (stage.kind) {
    case 'prepare':
      return narrow(<Prepare sections={sections} parts={parts} genErrors={genErrors} onRetryListening={(n) => requestListening(n, Date.now())} onRetryReading={(slot) => requestReading(slot, Date.now())} />)

    case 'intro':
      return narrow(<Intro section={stage.section} flags={flags} onStart={(patch) => setFlags(patch)} />)

    case 'listening': {
      const attempt = stage.part as unknown as ListeningAttempt
      const set = attempt.prompt.set
      if (!set) return narrow(<p className="text-muted">Loading…</p>)
      const last = stage.index === LISTENING_PARTS.length - 1
      return narrow(
        <ListeningTest key={attempt.id} attempt={attempt} set={set} onDone={replacePart}
          mock={{ label: `Mock test · Listening ${stage.index + 1} of ${LISTENING_PARTS.length}`, submitLabel: last ? 'Finish Listening' : 'Next part' }} />,
      )
    }

    case 'reading-wait':
      return narrow(
        <>
          <SectionDone text="Listening finished." />
          <Prepare sections={sections} parts={parts} genErrors={genErrors} readingOnly onRetryListening={() => {}} onRetryReading={(slot) => requestReading(slot, Date.now())} />
        </>,
      )

    case 'reading': {
      const attempt = stage.part as unknown as ReadingAttempt
      const set = attempt.prompt.set
      if (!set) return narrow(<p className="text-muted">Loading…</p>)
      const last = stage.index === READING_PASSAGES - 1
      return (
        <ReadingTest key={attempt.id} attempt={attempt} set={set} onDone={replacePart}
          mock={{ label: `Mock test · Reading ${stage.index + 1} of ${READING_PASSAGES}`, submitLabel: last ? 'Finish Reading' : 'Next passage', deadline: stage.deadline }} />
      )
    }

    case 'reading-close':
      return narrow(<div role="status" className="py-16 text-center text-sm text-muted">Reading time is over. Saving your answers…</div>)

    case 'writing':
      return narrow(
        <MockWriting mock={mock} now={now} onSubmit={async () => {
          await setFlags({ writing_done: true })
          sendEssay()
        }} />,
      )

    case 'speaking': {
      if (!recognitionSupported()) return narrow(<Intro section="speaking" flags={flags} onStart={(patch) => setFlags(patch)} />)
      return narrow(
        <SpeakingSession initial={loadSpeakingDraft(mock.id) ?? newSpeakingDraft('full')}
          mock={{ id: mock.id, label: 'Mock test · Speaking', onFinish: async (d) => {
            saveSpeakingDraft(d, mock.id)
            await setFlags({ speaking_done: true })
            sendSpeaking(d)
          } }} />,
      )
    }

    case 'results':
      return narrow(
        <Results mock={mock} sections={sections} parts={parts} pending={pending} sendErrors={sendErrors}
          onSaved={(result) => setMock({ ...mock, status: 'done', band: result.overall, feedback: result })}
          onResendEssay={sendEssay} onResendSpeaking={() => sendSpeaking()} onSkip={(patch) => setFlags(patch)} />,
      )
  }
}

function SectionDone({ text }: { text: string }) {
  return <p className="rounded-xl bg-mint p-3 text-sm font-semibold text-brand-dark">✓ {text}</p>
}

// ---- Getting the test ready ----

export function Prepare({ sections, parts, genErrors, readingOnly, onRetryListening, onRetryReading }: {
  sections: Sections
  parts: MockPart[]
  genErrors: Record<string, string>
  readingOnly?: boolean
  onRetryListening: (n: Part) => void
  onRetryReading: (slot: number) => void
}) {
  const errorFor = (prefix: string) => Object.entries(genErrors).find(([k, v]) => k.startsWith(prefix) && v)?.[1]
  type Row = { key: string; label: string; state: 'ready' | 'writing' | 'failed' | 'waiting'; retry?: () => void; message?: string }
  const rows: Row[] = []
  if (!readingOnly) {
    for (const n of LISTENING_PARTS) {
      const p = sections.listening.get(n)
      const failed = !p && sections.listeningFailed.includes(n)
      rows.push({ key: `l${n}`, label: `Listening Part ${n}`, state: p ? (p.status === 'grading' ? 'writing' : 'ready') : failed ? 'failed' : 'waiting', retry: failed ? () => onRetryListening(n) : undefined, message: failed ? errorFor(`l${n}`) : undefined })
    }
  }
  const readingRows = parts.filter((p) => p.section === 'reading')
  for (let slot = 0; slot < READING_PASSAGES; slot++) {
    const p = sections.reading[slot]
    const failed = !p && readingRows.length > slot && sections.readingFailed > 0
    rows.push({ key: `r${slot}`, label: `Reading passage ${slot + 1}`, state: p ? (p.status === 'grading' ? 'writing' : 'ready') : failed ? 'failed' : 'waiting', retry: failed ? () => onRetryReading(slot) : undefined, message: failed ? errorFor('r') : undefined })
  }
  const ready = rows.filter((r) => r.state === 'ready').length
  return (
    <>
      {!readingOnly && back}
      <div>
        <h1 className="text-[22px] font-bold">{readingOnly ? 'Reading is nearly ready' : 'Writing your mock test…'}</h1>
        <p className="mt-1 text-sm text-muted">
          {readingOnly ? 'The Reading passages are still being written. This page moves on by itself.' : 'The AI writes 4 Listening parts and 3 Reading passages, usually in 2–4 minutes. Listening starts as soon as its parts are ready; Reading keeps being written meanwhile. You can leave this page and come back.'}
        </p>
      </div>
      <div className="h-2 rounded-full bg-line" aria-hidden="true"><div className="h-2 rounded-full bg-brand transition-all" style={{ width: `${(ready / rows.length) * 100}%` }} /></div>
      <ul className="flex flex-col divide-y divide-line rounded-2xl border border-line">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center gap-3 p-3 text-sm">
            <span aria-hidden="true" className={`flex size-6 flex-none items-center justify-center rounded-full text-xs font-bold ${r.state === 'ready' ? 'bg-mint text-brand-dark' : r.state === 'failed' ? 'bg-[#FDECEC] text-bad' : 'bg-line text-muted'}`}>
              {r.state === 'ready' ? '✓' : r.state === 'failed' ? '!' : <span className="size-3 animate-spin rounded-full border-2 border-muted border-t-transparent" />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-medium">{r.label}</p>
              <p className="text-xs text-muted">{r.state === 'ready' ? 'Ready' : r.state === 'failed' ? (r.message || 'Writing it failed.') : r.state === 'writing' ? 'Being written…' : 'Starting…'}</p>
            </div>
            {r.retry && <button type="button" onClick={r.retry} className="h-9 rounded-lg border border-brand px-3 text-xs font-semibold text-brand">Try again</button>}
          </li>
        ))}
      </ul>
    </>
  )
}

// ---- Before each section ----

const INTROS = {
  listening: { n: 1, title: 'Listening', lines: ['4 parts, 10 questions each, about 30 minutes.', 'Each recording plays once. Read the questions before you press play, and answer while you listen.', 'Use headphones or turn the volume up. Answers are marked at the end of the test.'] },
  reading: { n: 2, title: 'Reading', lines: [`3 passages, about 40 questions, ${READING_MOCK_MINUTES} minutes in total.`, 'The clock runs across all three passages and keeps running if you leave the page. When time is up, your answers are sent.', 'Spend about 20 minutes on each passage.'] },
  writing: { n: 3, title: 'Writing Task 2', lines: [`${WRITING_MOCK_MINUTES} minutes, at least 250 words.`, 'Plan for 5 minutes, write for 30, check for 5. Spell check is off, as in the exam.', 'The AI grades it while you continue to Speaking.'] },
  speaking: { n: 4, title: 'Speaking', lines: ['All three parts, 11–14 minutes.', 'The examiner reads each question aloud; the microphone switches on when they finish. In Part 2 you get one minute to prepare.', 'Find a quiet place. Pronunciation is not scored, because the AI only sees what the app heard.'] },
} as const

export function Intro({ section, flags, onStart }: { section: keyof typeof INTROS; flags: MockFlags | null; onStart: (patch: MockFlags) => void }) {
  const i = INTROS[section]
  const noMic = section === 'speaking' && !recognitionSupported()
  const [busy, setBusy] = useState(false)
  const start = (make: (now: number) => MockFlags) => {
    setBusy(true)
    onStart(make(Date.now()))
  }
  return (
    <>
      {back}
      {section !== 'listening' && <SectionDone text={`${section === 'reading' ? 'Listening' : section === 'writing' ? 'Reading' : 'Writing'} finished.${section === 'speaking' && flags?.writing_done ? ' Your essay is being graded.' : ''}`} />}
      <section className="flex flex-col gap-3 rounded-2xl bg-brand p-5 text-white">
        <p className="text-xs font-semibold tracking-wide text-mint-strong uppercase">Section {i.n} of 4</p>
        <h1 className="text-[26px] font-bold">{i.title}</h1>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-[15px] text-mint">
          {i.lines.map((l) => <li key={l}>{l}</li>)}
        </ul>
      </section>
      {noMic && <p className="rounded-xl bg-[#FFF6E5] p-3 text-sm">This browser cannot recognise speech. Open this mock in Chrome or Safari to do Speaking (your progress is saved), or skip it: the mock then has no overall band.</p>}
      {section === 'listening' && <p className="text-sm text-muted">Take a break here if you need one: nothing is timed until you start.</p>}
      <div className="flex flex-col gap-2">
        {!noMic && (
          <button type="button" disabled={busy} onClick={() => start((now) => (section === 'speaking' ? { speaking_started: now } : section === 'writing' ? { writing_started: now } : section === 'reading' ? { reading_started: now } : { listening_started: now }))}
            className="h-12 rounded-xl bg-brand text-[15px] font-semibold text-white disabled:opacity-50">
            Start {i.title}
          </button>
        )}
        {section === 'speaking' && (
          <button type="button" disabled={busy} onClick={() => start((now) => ({ speaking_started: now, speaking_done: true, speaking_skipped: true }))} className="h-11 rounded-xl text-sm font-semibold text-muted">Skip Speaking</button>
        )}
      </div>
    </>
  )
}

// ---- Writing ----

function MockWriting({ mock, now, onSubmit }: { mock: MockAttempt; now: number; onSubmit: () => void }) {
  const key = essayKey(mock.id)
  const [essay, setEssay] = useState(() => loadDraft(key)?.essay ?? '')
  const [busy, setBusy] = useState(false)
  const startedAt = mock.answer?.writing_started ?? now
  const words = countWords(essay)
  const secondsLeft = WRITING_MOCK_MINUTES * 60 - Math.floor((now - startedAt) / 1000)
  const prompt = mock.prompt.writing

  useEffect(() => saveDraft(key, { question: prompt.question, essay, startedAt }), [key, prompt.question, essay, startedAt])

  const s = Math.abs(secondsLeft)
  const clock = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
  const ok = words >= SUBMIT_MIN_WORDS && words <= SUBMIT_MAX_WORDS
  return (
    <>
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-brand">Mock test · Writing</span>
        <span role="timer" className={`font-mono text-sm font-semibold tabular-nums ${secondsLeft <= 0 ? 'text-bad' : secondsLeft <= 300 ? 'text-warn' : 'text-ink'}`}>{secondsLeft <= 0 ? `Time's up +${clock}` : `${clock} left`}</span>
      </div>
      <section className="rounded-2xl border border-line bg-[#F7F8FA] p-4">
        <p className="text-xs font-semibold text-brand">Task 2 · {prompt.type}</p>
        <p className="mt-2 text-[15px] leading-relaxed">{prompt.question}</p>
        <p className="mt-2 text-xs text-muted">Write at least {TASK2_MIN_WORDS} words.</p>
      </section>
      <textarea aria-label="Your essay" value={essay} onChange={(e) => setEssay(e.target.value)} spellCheck={false} autoCorrect="off" autoCapitalize="off" autoComplete="off" rows={16}
        placeholder="Start writing."
        className="min-h-[50vh] rounded-xl border border-[#D0D5DD] p-4 text-base leading-relaxed focus:outline-2 focus:outline-brand" />
      <p className={`text-sm ${words >= TASK2_MIN_WORDS ? 'font-semibold text-good' : 'text-muted'}`}>{words} words{words < TASK2_MIN_WORDS ? ` · ${TASK2_MIN_WORDS - words} to go` : ''}</p>
      {secondsLeft <= 0 && <p className="text-sm text-bad">Time is up: in the exam you would stop now. Finish your sentence and submit.</p>}
      <button type="button" disabled={!ok || busy} onClick={() => {
        if (words < TASK2_MIN_WORDS && !window.confirm(`Your essay has ${words} words, under ${TASK2_MIN_WORDS}. Submit it anyway?`)) return
        setBusy(true)
        onSubmit()
      }} className="h-12 rounded-xl bg-brand text-[15px] font-semibold text-white disabled:opacity-50">
        Submit and go to Speaking
      </button>
      {!ok && words < SUBMIT_MIN_WORDS && <p className="-mt-3 text-xs text-muted">Write at least {SUBMIT_MIN_WORDS} words to submit.</p>}
    </>
  )
}

// ---- The result ----

export function Results({ mock, sections, parts, pending, sendErrors, onSaved, onResendEssay, onResendSpeaking, onSkip }: {
  mock: MockAttempt
  sections: Sections
  parts: MockPart[]
  pending: { writing?: boolean; speaking?: boolean }
  sendErrors: { writing?: string; speaking?: string }
  onSaved: (r: MockResult) => void
  onResendEssay: () => void
  onResendSpeaking: () => void
  onSkip: (patch: MockFlags) => void
}) {
  const flags = mock.answer
  const result = scoreMock(flags, sections)
  const settled = isSettled(flags, sections) && !pending.writing && !pending.speaking
  const saved = useRef(JSON.stringify(mock.feedback))

  useEffect(() => {
    if (!settled) return
    const json = JSON.stringify(result)
    if (json === saved.current && mock.status === 'done') return
    saved.current = json
    finishMock(mock.id, result).then((failed) => !failed && onSaved(result))
  })

  const listeningParts = [...sections.listening.values()]
  const graded = (kind: 'writing' | 'speaking') => {
    const part = sections[kind]
    const skipped = kind === 'writing' ? flags?.writing_skipped : flags?.speaking_skipped
    const failed = kind === 'writing' ? sections.writingFailed : sections.speakingFailed
    const status = part ? effectiveStatus(part) : null
    const hasLocal = kind === 'writing' ? !!loadDraft(essayKey(mock.id)) : !!loadSpeakingDraft(mock.id)
    if (skipped) return { text: 'Skipped', band: null }
    if (part && status === 'done') return { text: 'See the feedback', band: part.band === null ? null : Number(part.band), to: `/practice/${kind === 'writing' ? 'writing' : 'speaking'}/result/${part.id}` }
    if (pending[kind] || status === 'grading') return { text: 'Being graded…', band: null, spinner: true }
    const why = sendErrors[kind] || (failed ? 'Grading failed.' : 'Not received yet.')
    return { text: why, band: null, problem: true, resend: hasLocal ? (kind === 'writing' ? onResendEssay : onResendSpeaking) : undefined, skip: () => onSkip(kind === 'writing' ? { writing_skipped: true } : { speaking_skipped: true }) }
  }
  const w = graded('writing')
  const sp = graded('speaking')

  return (
    <>
      {back}
      <section className="flex flex-col gap-2 rounded-2xl bg-brand p-5 text-white">
        <p className="text-xs font-semibold tracking-wide text-mint-strong uppercase">Mock test · {new Date(mock.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</p>
        {result.overall !== null ? (
          <>
            <p className="text-5xl font-bold">{result.overall.toFixed(1)}</p>
            <p className="text-sm text-mint">Estimated overall band: the average of the four sections, rounded the IELTS way.</p>
          </>
        ) : settled ? (
          <p className="text-lg font-semibold">No overall band: a section is missing.</p>
        ) : (
          <p className="flex items-center gap-2 text-lg font-semibold"><span className="size-4 animate-spin rounded-full border-2 border-mint border-t-transparent" aria-hidden="true" />Waiting for the Writing and Speaking grades…</p>
        )}
      </section>

      <ul className="flex flex-col gap-2">
        <ScoreRow name="Listening" band={result.listening?.band ?? null} detail={result.listening ? `${result.listening.correct} of ${result.listening.total} correct` : ''}
          links={listeningParts.map((p, i) => ({ to: `/practice/listening/part/${p.id}`, label: `Part ${i + 1}` }))} />
        <ScoreRow name="Reading" band={result.reading?.band ?? null} detail={result.reading ? `${result.reading.correct} of ${result.reading.total} correct` : ''}
          links={sections.reading.map((p, i) => ({ to: `/practice/reading/set/${p.id}`, label: `Passage ${i + 1}` }))} />
        <ScoreRow name="Writing (Task 2)" band={w.band} detail={w.text} spinner={w.spinner} problem={w.problem} links={w.to ? [{ to: w.to, label: 'Feedback' }] : []} resend={w.resend} skip={w.skip} />
        <ScoreRow name="Speaking" band={sp.band} detail={sp.text} spinner={sp.spinner} problem={sp.problem} links={sp.to ? [{ to: sp.to, label: 'Feedback' }] : []} resend={sp.resend} skip={sp.skip} />
      </ul>

      <p className="text-xs text-muted">Listening and Reading use the published 40-question conversion tables (Academic Reading). Writing is Task 2 only and Speaking has no Pronunciation score, so treat the overall band as a practice estimate, not an official score. Tap a part to review the answers and explanations.</p>
      <AttemptCost attemptIds={parts.map((p) => p.id)} label="AI cost of this mock" />
      <Link to="/practice/mock" className="flex h-12 items-center justify-center rounded-xl bg-brand text-[15px] font-semibold text-white">Back to mock tests</Link>
    </>
  )
}

function ScoreRow({ name, band, detail, links, spinner, problem, resend, skip }: {
  name: string
  band: number | null
  detail: string
  links: { to: string; label: string }[]
  spinner?: boolean
  problem?: boolean
  resend?: () => void
  skip?: () => void
}) {
  return (
    <li className="flex flex-col gap-2 rounded-2xl border border-line p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[15px] font-bold">{name}</h2>
        <span className="text-2xl font-bold text-brand tabular-nums">{band !== null ? band.toFixed(1) : '–'}</span>
      </div>
      <p className={`flex items-center gap-2 text-sm ${problem ? 'text-bad' : 'text-muted'}`}>
        {spinner && <span className="size-3 animate-spin rounded-full border-2 border-muted border-t-transparent" aria-hidden="true" />}
        {detail}
      </p>
      {(links.length > 0 || resend || skip) && (
        <div className="flex flex-wrap gap-2">
          {links.map((l) => <Link key={l.to} to={l.to} className="rounded-lg border border-brand px-3 py-1.5 text-xs font-semibold text-brand">{l.label}</Link>)}
          {resend && <button type="button" onClick={resend} className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white">Send again</button>}
          {skip && <button type="button" onClick={skip} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-muted">Finish without it</button>}
        </div>
      )}
    </li>
  )
}
