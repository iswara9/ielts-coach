import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { MicButton, SpeechUnsupported } from '../components/Mic'
import { SaveWordButton } from '../components/SaveWord'
import { useAuth } from '../lib/auth'
import { useSettings } from '../lib/settings'
import { assignVoices } from '../lib/speech'
import { endConversation, isScenario, SCENARIOS, sendTurn, type ScenarioId, type TalkTurn } from '../lib/talk'
import { useListener } from '../lib/useListener'
import { speakText, useVoices } from '../lib/useVoices'

export default function TalkRole() {
  const { scenario } = useParams()
  if (!isScenario(scenario)) return <Navigate to="/talk" replace />
  return <Conversation key={scenario} scenario={scenario} />
}

function Conversation({ scenario }: { scenario: ScenarioId }) {
  const s = SCENARIOS[scenario]
  const { session } = useAuth()
  const { explainLang } = useSettings()
  const { voices } = useVoices()
  const mic = useListener()
  const pick = useMemo(() => assignVoices([{ id: 'T', gender: scenario === 'sports' || scenario === 'train' ? 'male' : 'female', accent: 'british' }], voices).T, [voices, scenario])
  const [turns, setTurns] = useState<TalkTurn[]>([{ role: 'them', text: s.opener }])
  const [id, setId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [finished, setFinished] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [typing, setTyping] = useState(false)
  const [typed, setTyped] = useState('')
  const [started, setStarted] = useState(false)
  const bottom = useRef<HTMLDivElement>(null)

  useEffect(() => bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), [turns, mic.live, busy])

  async function say(text: string) {
    setSpeaking(true)
    await speakText(text, pick, 0.95)
    setSpeaking(false)
  }

  async function begin() {
    setStarted(true)
    await say(s.opener) // browsers only speak after a tap
  }

  async function send(text: string) {
    const clean = text.trim()
    if (!clean) return
    const next: TalkTurn[] = [...turns, { role: 'you', text: clean }]
    setTurns(next)
    setBusy(true)
    setError(null)
    const r = await sendTurn({ id, scenario, turns: next, explainLang })
    setBusy(false)
    if ('error' in r) {
      setError(r.error)
      if (r.id) setId(r.id)
      setTurns(turns) // let them say it again
      return
    }
    setId(r.id)
    setTurns(r.turns)
    if (r.finished) setFinished(true)
    await say(r.turns[r.turns.length - 1].text)
  }

  async function stopAndSend() {
    const heard = await mic.stop()
    if (!heard.text) return setError("I didn't catch that. Tap the microphone and try again.")
    await send(heard.text)
  }

  async function finish() {
    mic.cancel()
    if (id) await endConversation(id)
    setFinished(true)
  }

  const tips = turns.filter((t) => t.better)
  const back = <Link to="/talk" className="text-sm font-semibold text-brand">← Talk</Link>

  if (!session) return <div className="flex flex-col gap-4">{back}<p className="text-sm"><Link to="/sign-in" className="font-semibold text-brand underline">Sign in</Link> to use role-plays.</p></div>

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        {back}
        {!finished && started && <button type="button" onClick={finish} className="text-sm font-semibold text-muted">End</button>}
      </div>
      <div>
        <h1 className="text-xl font-bold">{s.title}</h1>
        <p className="text-sm text-muted">You are {s.you}. They are {s.them}.</p>
      </div>

      {!started ? (
        <div className="flex flex-col items-center gap-4 py-10 text-center">
          <p className="max-w-sm text-sm text-muted">They speak first. Answer out loud with the microphone, or type if you are somewhere quiet. Turn your volume up.</p>
          <button type="button" onClick={begin} className="h-12 rounded-xl bg-brand px-6 text-[15px] font-semibold text-white">Start the conversation</button>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-3">
            {turns.map((t, i) => (
              <div key={i} className={`flex flex-col gap-1 ${t.role === 'you' ? 'items-end' : 'items-start'}`}>
                <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-[15px] ${t.role === 'you' ? 'rounded-br-md bg-brand text-white' : 'rounded-bl-md bg-[#F2F4F7]'}`}>
                  {t.text}
                  {t.role === 'them' && <button type="button" onClick={() => say(t.text)} aria-label="Hear it again" className="ml-2 text-xs text-brand">🔊</button>}
                </div>
                {t.tip && (
                  <div className="max-w-[85%] rounded-xl border border-[#F2D27A] bg-[#FFF8E1] px-3 py-2 text-[13px]">
                    <p>{t.tip}</p>
                    {t.better && <p className="mt-1">Better: <i>{t.better}</i></p>}
                  </div>
                )}
              </div>
            ))}
            {mic.listening && (
              <div className="flex justify-end"><div className="max-w-[85%] rounded-2xl rounded-br-md border-2 border-dashed border-brand px-4 py-2.5 text-[15px] text-muted">{[mic.live.final, mic.live.interim].join(' ').trim() || 'Listening…'}</div></div>
            )}
            {busy && <p className="text-sm text-muted">…</p>}
            <div ref={bottom} />
          </div>

          {(error || mic.error) && <p role="alert" className="rounded-xl bg-[#FDECEC] p-3 text-sm text-bad">{error ?? mic.error}</p>}

          {finished ? (
            <section className="flex flex-col gap-3 rounded-2xl border border-line p-4">
              <h2 className="text-base font-semibold">Well done!</h2>
              {tips.length ? (
                <>
                  <p className="text-sm text-muted">Phrases to remember from this conversation:</p>
                  {tips.map((t, i) => (
                    <div key={i} className="flex items-start gap-3 text-sm">
                      <p className="min-w-0 flex-1"><i>{t.better}</i><br /><span className="text-xs text-muted">You said: {t.text}</span></p>
                      <SaveWordButton word={{ word: t.better!, meaning: t.tip ?? null, example: null, source: `Talk · ${s.title}` }} />
                    </div>
                  ))}
                </>
              ) : (
                <p className="text-sm text-muted">No corrections needed: everything you said sounded natural.</p>
              )}
              <Link to="/talk" className="flex h-11 items-center justify-center rounded-xl bg-brand text-sm font-semibold text-white">Try another role-play</Link>
            </section>
          ) : (
            <div className="sticky bottom-24 flex flex-col items-center gap-2 rounded-2xl bg-white/95 py-3 lg:bottom-4">
              {typing ? (
                <form className="flex w-full gap-2" onSubmit={(e) => { e.preventDefault(); const t = typed; setTyped(''); send(t) }}>
                  <input value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={500} placeholder="Type your answer" aria-label="Your answer"
                    className="h-12 min-w-0 flex-1 rounded-xl border border-[#D0D5DD] px-3 text-[15px] focus:outline-2 focus:outline-brand" />
                  <button type="submit" disabled={busy || !typed.trim()} className="h-12 rounded-xl bg-brand px-4 text-sm font-semibold text-white disabled:opacity-50">Send</button>
                </form>
              ) : mic.supported ? (
                <>
                  <MicButton listening={mic.listening} disabled={busy || speaking} onStart={mic.start} onStop={stopAndSend} />
                  <p className="text-xs text-muted">{speaking ? 'They are speaking…' : busy ? 'Thinking…' : mic.listening ? 'Tap to send' : 'Tap to answer'}</p>
                </>
              ) : (
                <SpeechUnsupported />
              )}
              <button type="button" onClick={() => setTyping((v) => !v)} className="text-xs font-semibold text-brand">{typing ? 'Use the microphone' : 'Type instead'}</button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
