import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { createPart, effectiveStatus, isPart, listListening, PARTS, randomTopic, type Part } from '../lib/listening'
import { useSettings } from '../lib/settings'
import { assignVoices, englishVoices } from '../lib/speech'
import { browserSynth, makeUtterance, useVoices } from '../lib/useVoices'

export default function ListeningHome() {
  const { session } = useAuth()
  const { explainLang } = useSettings()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const initial = Number(params.get('part'))
  const [part, setPart] = useState<Part>(isPart(initial) ? initial : 1)
  const [topic, setTopic] = useState('')
  const [creating, setCreating] = useState<{ since: number; topic: string } | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [error, setError] = useState<string | null>(null)
  const [parts, setParts] = useState<Awaited<ReturnType<typeof listListening>> | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    if (session) listListening().then(setParts).catch((e: Error) => setLoadError(e.message))
  }, [session])
  useEffect(() => {
    if (!creating) return
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [creating])

  async function generate() {
    const chosen = topic.trim().length >= 3 ? topic.trim() : randomTopic(part)
    setError(null)
    setCreating({ since: Date.now(), topic: chosen })
    setNow(Date.now())
    const r = await createPart({ part, topic: chosen, explainLang })
    if ('error' in r) {
      setCreating(null)
      return setError(r.error)
    }
    navigate(`/practice/listening/part/${r.id}`)
  }

  if (creating) {
    const s = Math.max(0, Math.floor((now - creating.since) / 1000))
    return (
      <div role="status" className="flex flex-col items-center gap-4 py-20 text-center">
        <span className="size-10 animate-spin rounded-full border-4 border-mint-strong border-t-brand" aria-hidden="true" />
        <h1 className="text-xl font-bold">Writing your listening part…</h1>
        <p className="max-w-sm text-sm text-muted">
          Part {part}: <span className="font-semibold text-ink">{creating.topic}</span>. The AI writes the script, the questions and a checked answer key. This takes about 2–3 minutes. You can leave: it will appear under "Your listening parts".
        </p>
        <p className="font-mono text-sm text-muted tabular-nums">{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      <Link to="/practice" className="text-sm font-semibold text-brand">← Practice</Link>
      <div>
        <h1 className="text-[26px] font-bold">Listening</h1>
        <p className="mt-1 text-[15px] text-muted">One part of the test with 10 questions, read aloud by your device's voices. Each part is new, written by AI for you.</p>
      </div>

      {!session && (
        <div className="rounded-2xl bg-mint p-4 text-sm text-brand-dark"><Link to="/sign-in" className="font-semibold underline">Sign in</Link> to make listening parts and keep your scores.</div>
      )}

      <VoiceCheck />

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-semibold">Part</h2>
        <div role="radiogroup" aria-label="Part" className="grid gap-2 sm:grid-cols-2">
          {PARTS.map((p) => (
            <button key={p.id} type="button" role="radio" aria-checked={part === p.id} onClick={() => setPart(p.id)}
              className={`rounded-xl border-2 p-3 text-left ${part === p.id ? 'border-brand bg-mint' : 'border-line hover:border-brand'}`}>
              <p className={`text-sm font-semibold ${part === p.id ? 'text-brand-dark' : ''}`}>{p.label}</p>
              <p className="mt-0.5 text-xs text-muted">{p.about}</p>
            </button>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <label htmlFor="topic" className="text-base font-semibold">Topic <span className="text-sm font-normal text-muted">(optional)</span></label>
        <input id="topic" value={topic} maxLength={160} onChange={(e) => setTopic(e.target.value)} placeholder="Leave empty for a surprise topic"
          className="h-12 rounded-xl border border-[#D0D5DD] px-3 text-[15px] focus:outline-2 focus:outline-brand" />
        <p className="text-[13px] text-muted">Explanations are in {explainLang === 'id' ? 'Bahasa Indonesia' : 'English'} (change in <Link to="/settings" className="underline">Settings</Link>).</p>
      </section>

      {error && <p role="alert" className="rounded-xl bg-[#FDECEC] p-3 text-sm text-bad">{error}</p>}
      <button type="button" onClick={generate} disabled={!session} className="h-12 rounded-xl bg-brand text-[15px] font-semibold text-white disabled:opacity-50">Make a new part</button>

      {session && (
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-semibold">Your listening parts</h2>
          {loadError && <p className="text-sm text-bad">{loadError}</p>}
          {parts === null && !loadError && <p className="text-sm text-muted">Loading…</p>}
          {parts?.length === 0 && <p className="text-sm text-muted">None yet. Parts you make will appear here, so you can finish or retake them.</p>}
          {parts?.map((a) => {
            const status = effectiveStatus(a)
            const state = status === 'done' ? `${a.correct}/${a.total} correct` : status === 'draft' ? 'ready to take' : status === 'grading' ? 'being written…' : 'failed'
            return (
              <Link key={a.id} to={`/practice/listening/part/${a.id}`} className="flex items-center gap-3 rounded-xl border border-line p-3 hover:border-brand">
                <span className={`flex h-11 w-12 flex-none items-center justify-center rounded-lg text-sm font-bold ${status === 'done' ? 'bg-mint text-brand-dark' : status === 'failed' ? 'bg-[#FDECEC] text-bad' : status === 'draft' ? 'border-2 border-brand text-brand' : 'bg-line text-muted'}`}>
                  {status === 'done' && a.band !== null ? Number(a.band).toFixed(1) : status === 'failed' ? '!' : status === 'draft' ? 'Go' : '…'}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium first-letter:uppercase">{a.title ?? a.topic}</p>
                  <p className="text-xs text-muted">{new Date(a.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · Part {a.part} · {state}</p>
                </div>
              </Link>
            )
          })}
        </section>
      )}
    </div>
  )
}

/** Says whether this device can read aloud, and lets the learner hear a sample. */
function VoiceCheck() {
  const { supported, voices, ready } = useVoices()
  if (!supported) {
    return <p className="rounded-xl bg-[#FDECEC] p-3 text-sm text-bad">This browser cannot read text aloud. Use Chrome (Android, Mac) or Safari for Listening.</p>
  }
  const english = englishVoices(voices)
  function sample() {
    const picks = assignVoices([{ id: 'A', gender: 'female', accent: 'british' }, { id: 'B', gender: 'male', accent: 'australian' }], voices)
    const synth = browserSynth()
    synth.cancel()
    for (const [id, text] of [['A', 'Good morning. Could I take your surname, please?'], ['B', "Sure, it's Pemberton. That's P-E-M-B-E-R-T-O-N."]] as const) {
      const u = makeUtterance(text)
      u.voice = picks[id].voice
      u.lang = picks[id].lang
      u.pitch = picks[id].pitch
      u.rate = 1
      synth.speak(u)
    }
  }
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-line p-3">
      <p className="text-[13px] text-muted">
        {!ready ? 'Checking the voices on this device…' : english.length ? `${english.length} English voice${english.length === 1 ? '' : 's'} on this device. Check your volume:` : 'No English voice found; the default voice will be used.'}
      </p>
      <button type="button" onClick={sample} className="h-9 flex-none rounded-lg border border-brand px-3 text-sm font-semibold text-brand">▶ Test voices</button>
    </div>
  )
}
