import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { useSettings } from '../lib/settings'
import { createSet, effectiveStatus, focusLabel, FOCUSES, isFocus, listReading, randomTopic, READING_MINUTES, type Focus, type ReadingAttempt } from '../lib/reading'

export default function ReadingHome() {
  const { session } = useAuth()
  const { explainLang } = useSettings()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const initial = params.get('focus')
  const [focus, setFocus] = useState<Focus>(isFocus(initial) ? initial : 'mixed')
  const [topic, setTopic] = useState('')
  const [creating, setCreating] = useState<{ since: number; topic: string } | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [error, setError] = useState<string | null>(null)
  const [sets, setSets] = useState<ReadingAttempt[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    if (!session) return
    listReading()
      .then(setSets)
      .catch((e: Error) => setLoadError(e.message))
  }, [session])

  useEffect(() => {
    if (!creating) return
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [creating])

  async function generate() {
    const chosen = topic.trim().length >= 3 ? topic.trim() : randomTopic()
    setError(null)
    setCreating({ since: Date.now(), topic: chosen })
    setNow(Date.now())
    const result = await createSet({ focus, topic: chosen, explainLang })
    if ('error' in result) {
      setCreating(null)
      setError(result.error)
      return
    }
    navigate(`/practice/reading/set/${result.id}`)
  }

  if (creating) {
    const s = Math.max(0, Math.floor((now - creating.since) / 1000))
    return (
      <div role="status" className="flex flex-col items-center gap-4 py-20 text-center">
        <span className="size-10 animate-spin rounded-full border-4 border-mint-strong border-t-brand" aria-hidden="true" />
        <h1 className="text-xl font-bold">Writing your reading set…</h1>
        <p className="max-w-sm text-sm text-muted">
          A new passage about <span className="font-semibold text-ink">{creating.topic}</span>, with questions and a checked answer key. This usually takes about a minute, sometimes two. You can leave this screen: the set will appear under "Your reading sets".
        </p>
        <p className="font-mono text-sm text-muted tabular-nums">{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      <Link to="/practice" className="text-sm font-semibold text-brand">← Practice</Link>
      <div>
        <h1 className="text-[26px] font-bold">Reading</h1>
        <p className="mt-1 text-[15px] text-muted">
          One academic passage with about 13 questions, in {READING_MINUTES} minutes: a third of the real test. Each set is new, written by AI for you.
        </p>
      </div>

      {!session && (
        <div className="rounded-2xl bg-mint p-4 text-sm text-brand-dark">
          <Link to="/sign-in" className="font-semibold underline">Sign in</Link> to make reading sets and keep your scores.
        </div>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-semibold">Question types</h2>
        <div role="radiogroup" aria-label="Question types" className="grid gap-2 sm:grid-cols-2">
          {FOCUSES.map((f) => (
            <button
              key={f.id}
              type="button"
              role="radio"
              aria-checked={focus === f.id}
              onClick={() => setFocus(f.id)}
              className={`rounded-xl border-2 p-3 text-left ${focus === f.id ? 'border-brand bg-mint' : 'border-line hover:border-brand'}`}
            >
              <p className={`text-sm font-semibold ${focus === f.id ? 'text-brand-dark' : ''}`}>{f.label}</p>
              <p className="mt-0.5 text-xs text-muted">{f.about}</p>
            </button>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <label htmlFor="topic" className="text-base font-semibold">Topic <span className="text-sm font-normal text-muted">(optional)</span></label>
        <input
          id="topic"
          value={topic}
          maxLength={120}
          onChange={(e) => setTopic(e.target.value)}
          placeholder="Leave empty for a surprise topic"
          className="h-12 rounded-xl border border-[#D0D5DD] px-3 text-[15px] focus:outline-2 focus:outline-brand"
        />
        <p className="text-[13px] text-muted">
          Explanations are in {explainLang === 'id' ? 'Bahasa Indonesia' : 'English'} (change in <Link to="/settings" className="underline">Settings</Link>).
        </p>
      </section>

      {error && <p role="alert" className="rounded-xl bg-[#FDECEC] p-3 text-sm text-bad">{error}</p>}
      <button type="button" onClick={generate} disabled={!session} className="h-12 rounded-xl bg-brand text-[15px] font-semibold text-white disabled:opacity-50">
        Make a new set
      </button>

      {session && (
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-semibold">Your reading sets</h2>
          {loadError && <p className="text-sm text-bad">{loadError}</p>}
          {sets === null && !loadError && <p className="text-sm text-muted">Loading…</p>}
          {sets?.length === 0 && <p className="text-sm text-muted">None yet. Sets you make will appear here, so you can finish or retake them.</p>}
          {sets?.map((a) => <SetRow key={a.id} attempt={a} />)}
        </section>
      )}
    </div>
  )
}

function SetRow({ attempt: a }: { attempt: ReadingAttempt }) {
  const status = effectiveStatus(a)
  const date = new Date(a.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  const state =
    status === 'done' && a.answer ? `${a.answer.correct}/${a.answer.total} correct` : status === 'draft' ? 'ready to take' : status === 'grading' ? 'being written…' : 'failed'
  return (
    <Link to={`/practice/reading/set/${a.id}`} className="flex items-center gap-3 rounded-xl border border-line p-3 hover:border-brand">
      <span
        className={`flex h-11 w-12 flex-none items-center justify-center rounded-lg text-sm font-bold ${
          status === 'done' ? 'bg-mint text-brand-dark' : status === 'failed' ? 'bg-[#FDECEC] text-bad' : status === 'draft' ? 'border-2 border-brand text-brand' : 'bg-line text-muted'
        }`}
      >
        {status === 'done' && a.band !== null ? Number(a.band).toFixed(1) : status === 'failed' ? '!' : status === 'draft' ? 'Go' : '…'}
      </span>
      <div className="min-w-0">
        <p className="truncate text-sm font-medium first-letter:uppercase">{a.prompt.topic}</p>
        <p className="text-xs text-muted">{date} · {focusLabel(a.prompt.focus)} · {state}</p>
      </div>
    </Link>
  )
}
