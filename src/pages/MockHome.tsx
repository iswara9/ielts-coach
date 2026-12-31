import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { createMock, effectiveStatus, listMocks, READING_MOCK_MINUTES, WRITING_MOCK_MINUTES } from '../lib/mock'
import { recognitionSupported } from '../lib/recognition'
import { useSettings } from '../lib/settings'

const SECTIONS = [
  ['Listening', '4 parts, 40 questions', 'about 30 min', 'The audio plays once.'],
  ['Reading', '3 passages, about 40 questions', `${READING_MOCK_MINUTES} min`, 'One clock for all three passages; answers go in when time is up.'],
  ['Writing', 'Task 2 essay, at least 250 words', `${WRITING_MOCK_MINUTES} min`, 'Graded by the AI while you go on to Speaking.'],
  ['Speaking', 'Parts 1, 2 and 3', '11–14 min', 'The examiner asks aloud; you answer with the microphone.'],
] as const

export default function MockHome() {
  const { session } = useAuth()
  const { explainLang } = useSettings()
  const navigate = useNavigate()
  const [past, setPast] = useState<Awaited<ReturnType<typeof listMocks>> | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (session) listMocks().then(setPast).catch((e: Error) => setError(e.message))
  }, [session])

  async function start() {
    setBusy(true)
    setError(null)
    const r = await createMock(explainLang)
    setBusy(false)
    if ('error' in r) return setError(r.error)
    navigate(`/practice/mock/${r.id}`)
  }

  const unfinished = past?.find((m) => m.status !== 'done')

  return (
    <div className="flex flex-col gap-5">
      <Link to="/practice" className="text-sm font-semibold text-brand">← Practice</Link>
      <div>
        <h1 className="text-[26px] font-bold">Full mock test</h1>
        <p className="mt-1 text-[15px] text-muted">All four sections in exam order, with an overall band at the end. Set aside about two and a half hours; you can take a break between sections.</p>
      </div>

      <ol className="flex flex-col gap-2">
        {SECTIONS.map(([name, what, time, note], i) => (
          <li key={name} className="flex gap-3 rounded-xl border border-line p-3">
            <span className="flex size-8 flex-none items-center justify-center rounded-lg bg-mint text-sm font-bold text-brand-dark">{i + 1}</span>
            <div className="min-w-0">
              <p className="text-sm font-semibold">{name} <span className="font-normal text-muted">· {what} · {time}</span></p>
              <p className="text-xs text-muted">{note}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="flex flex-col gap-1 rounded-2xl bg-[#F7F8FA] p-4 text-[13px] text-muted">
        <p><b className="text-ink">Not in this mock:</b> Writing Task 1 (charts). In the real test Writing lasts 60 minutes for both tasks and Task 2 counts double, so here the Writing band is your Task 2 band.</p>
        <p><b className="text-ink">Cost:</b> the AI writes 7 new Listening and Reading parts (2–4 minutes before you start) and grades your essay and speaking. About Rp4,000–5,000 with Haiku set as the fast model (most of it is grading), about Rp20,000–25,000 if everything uses Sonnet. Progress → AI costs shows the real figure.</p>
        <p><b className="text-ink">You need:</b> headphones or a quiet room, and Chrome or Safari for the Speaking microphone.</p>
      </div>

      {!session && <div className="rounded-2xl bg-mint p-4 text-sm text-brand-dark"><Link to="/sign-in" className="font-semibold underline">Sign in</Link> to take a mock test.</div>}
      {session && !recognitionSupported() && <p className="rounded-xl bg-[#FFF6E5] p-3 text-sm">This browser cannot recognise speech, so Speaking would have to be skipped here. Open the app in Chrome or Safari for the full test.</p>}
      {error && <p role="alert" className="rounded-xl bg-[#FDECEC] p-3 text-sm text-bad">{error}</p>}

      {unfinished && (
        <Link to={`/practice/mock/${unfinished.id}`} className="rounded-2xl border-2 border-brand bg-mint p-4 text-sm font-semibold text-brand-dark">
          Continue your mock test from {new Date(unfinished.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} →
        </Link>
      )}
      <button type="button" onClick={start} disabled={!session || busy} className="h-12 rounded-xl bg-brand text-[15px] font-semibold text-white disabled:opacity-50">
        {busy ? 'Starting…' : unfinished ? 'Start a new mock test' : 'Start the mock test'}
      </button>

      {past && past.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-semibold">Your mock tests</h2>
          {past.map((m) => {
            const done = effectiveStatus(m) === 'done'
            return (
              <Link key={m.id} to={`/practice/mock/${m.id}`} className="flex items-center gap-3 rounded-xl border border-line p-3 hover:border-brand">
                <span className={`flex h-11 w-12 flex-none items-center justify-center rounded-lg text-sm font-bold ${done ? 'bg-mint text-brand-dark' : 'bg-line text-muted'}`}>
                  {done && m.band !== null ? Number(m.band).toFixed(1) : '…'}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium">{new Date(m.created_at).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</p>
                  <p className="text-xs text-muted">{done ? (m.band !== null ? 'Overall band' : 'Finished, some sections missing') : 'In progress'}</p>
                </div>
              </Link>
            )
          })}
        </section>
      )}
    </div>
  )
}
