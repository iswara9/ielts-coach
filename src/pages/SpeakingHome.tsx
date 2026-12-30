import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { SpeechUnsupported } from '../components/Mic'
import { useAuth } from '../lib/auth'
import { recognitionSupported } from '../lib/recognition'
import { effectiveStatus, isMode, listSpeaking, loadSpeakingDraft, MODES } from '../lib/speaking'
import type { Mode } from '../lib/speakingBank'

export default function SpeakingHome() {
  const { session } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const initial = params.get('mode')
  const [mode, setMode] = useState<Mode>(isMode(initial) ? initial : 'part1')
  const [past, setPast] = useState<Awaited<ReturnType<typeof listSpeaking>> | null>(null)
  const [draft] = useState(loadSpeakingDraft)

  useEffect(() => {
    if (session) listSpeaking().then(setPast).catch(() => setPast([]))
  }, [session])

  return (
    <div className="flex flex-col gap-5">
      <Link to="/practice" className="text-sm font-semibold text-brand">← Practice</Link>
      <div>
        <h1 className="text-[26px] font-bold">Speaking</h1>
        <p className="mt-1 text-[15px] text-muted">The examiner asks each question out loud; you answer with the microphone. Your answers become text, and the AI grades Fluency, Vocabulary and Grammar.</p>
      </div>
      {!recognitionSupported() && <SpeechUnsupported />}
      {!session && <div className="rounded-2xl bg-mint p-4 text-sm text-brand-dark"><Link to="/sign-in" className="font-semibold underline">Sign in</Link> to get feedback on your speaking.</div>}

      {draft && draft.answers.length > 0 && (
        <Link to="/practice/speaking/test?resume=1" className="rounded-2xl border-2 border-brand bg-mint p-4 text-sm font-semibold text-brand-dark">
          Continue your unfinished {MODES.find((m) => m.id === draft.mode)?.label} test ({draft.answers.length}/{draft.questions.length} answered) →
        </Link>
      )}

      <div role="radiogroup" aria-label="Test" className="grid gap-2 sm:grid-cols-2">
        {MODES.map((m) => (
          <button key={m.id} type="button" role="radio" aria-checked={mode === m.id} onClick={() => setMode(m.id)}
            className={`rounded-xl border-2 p-3 text-left ${mode === m.id ? 'border-brand bg-mint' : 'border-line hover:border-brand'}`}>
            <p className={`text-sm font-semibold ${mode === m.id ? 'text-brand-dark' : ''}`}>{m.label}</p>
            <p className="mt-0.5 text-xs text-muted">{m.about}</p>
          </button>
        ))}
      </div>
      <button type="button" disabled={!session || !recognitionSupported()} onClick={() => navigate(`/practice/speaking/test?mode=${mode}`)}
        className="h-12 rounded-xl bg-brand text-[15px] font-semibold text-white disabled:opacity-50">Start</button>
      <p className="-mt-3 text-xs text-muted">Find a quiet place and turn the volume up. Grading costs about the same as an essay (roughly Rp1,000–2,000).</p>

      {past && past.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-semibold">Your speaking tests</h2>
          {past.map((a) => {
            const status = effectiveStatus(a)
            return (
              <Link key={a.id} to={`/practice/speaking/result/${a.id}`} className="flex items-center gap-3 rounded-xl border border-line p-3 hover:border-brand">
                <span className={`flex h-11 w-12 flex-none items-center justify-center rounded-lg text-sm font-bold ${status === 'done' ? 'bg-mint text-brand-dark' : status === 'failed' ? 'bg-[#FDECEC] text-bad' : 'bg-line text-muted'}`}>
                  {status === 'done' && a.band !== null ? Number(a.band).toFixed(1) : status === 'failed' ? '!' : '…'}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{a.topic}</p>
                  <p className="text-xs text-muted">{new Date(a.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · {MODES.find((m) => m.id === a.mode)?.label}{status === 'grading' ? ' · grading…' : status === 'failed' ? ' · grading failed' : ''}</p>
                </div>
              </Link>
            )
          })}
        </section>
      )}
    </div>
  )
}
