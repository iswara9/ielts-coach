import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { MicButton, SpeechUnsupported } from '../components/Mic'
import { loadScores, saveScore, SHADOW_SETS, type ShadowSet } from '../lib/drills'
import { compareWords } from '../lib/recognition'
import { assignVoices } from '../lib/speech'
import { useListener } from '../lib/useListener'
import { speakText, useVoices } from '../lib/useVoices'

export default function Shadowing() {
  const [set, setSet] = useState<ShadowSet | null>(null)
  const [scores, setScores] = useState(loadScores)
  const back = <Link to="/talk" className="text-sm font-semibold text-brand">← Talk</Link>
  if (set) return <Drill set={set} onBack={() => setSet(null)} onScore={(id, s) => setScores(saveScore(id, s))} scores={scores} />
  return (
    <div className="flex flex-col gap-5">
      {back}
      <div>
        <h1 className="text-[26px] font-bold">Shadowing</h1>
        <p className="mt-1 text-[15px] text-muted">Listen, then say the sentence the same way: same speed, same rhythm. The words the app understood turn green. Free, no AI.</p>
      </div>
      <div className="flex flex-col gap-2">
        {SHADOW_SETS.map((s) => {
          const done = s.sentences.filter((_, i) => (scores[`${s.id}:${i}`] ?? 0) >= 90).length
          return (
            <button key={s.id} type="button" onClick={() => setSet(s)} className="flex items-center gap-3 rounded-xl border border-line p-3 text-left hover:border-brand">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{s.title}</p>
                <p className="text-xs text-muted">{s.about}</p>
              </div>
              <span className="flex-none text-xs font-semibold text-brand">{done}/{s.sentences.length}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function Drill({ set, onBack, onScore, scores }: { set: ShadowSet; onBack: () => void; onScore: (id: string, score: number) => void; scores: Record<string, number> }) {
  const [index, setIndex] = useState(0)
  const [rate, setRate] = useState(0.9)
  const [result, setResult] = useState<ReturnType<typeof compareWords> | null>(null)
  const [heard, setHeard] = useState('')
  const { voices } = useVoices()
  const mic = useListener()
  const pick = useMemo(() => assignVoices([{ id: 'A', gender: 'female', accent: 'british' }], voices).A, [voices])
  const sentence = set.sentences[index]
  const key = `${set.id}:${index}`

  async function stop() {
    const r = await mic.stop()
    setHeard(r.text)
    const c = compareWords(sentence, r.text)
    setResult(c)
    onScore(key, c.score)
  }
  function go(i: number) {
    mic.cancel()
    setIndex(i)
    setResult(null)
    setHeard('')
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <button type="button" onClick={onBack} className="text-sm font-semibold text-brand">← {set.title}</button>
        <p className="text-sm text-muted tabular-nums">{index + 1} / {set.sentences.length}</p>
      </div>
      <p className="text-[13px] text-muted">{set.about}</p>

      <section className="flex min-h-40 flex-col items-center justify-center gap-3 rounded-2xl border border-line p-5 text-center">
        <p className="text-xl leading-relaxed font-semibold">
          {result
            ? result.words.map((w, i) => <span key={i} className={w.ok ? 'text-good' : 'text-bad underline decoration-wavy'}>{w.text} </span>)
            : sentence}
        </p>
        {result && <p className="text-sm text-muted">Heard: “{heard || '…'}”</p>}
      </section>

      <div className="flex items-center justify-center gap-4">
        <button type="button" onClick={() => speakText(sentence, pick, rate)} className="flex h-12 items-center gap-2 rounded-xl border-2 border-brand px-4 text-sm font-semibold text-brand">▶ Listen</button>
        {mic.supported ? <MicButton listening={mic.listening} onStart={() => { setResult(null); mic.start() }} onStop={stop} label="Say it" /> : null}
        <label className="flex items-center gap-1 text-[13px] text-muted">
          Speed
          <select value={rate} onChange={(e) => setRate(Number(e.target.value))} className="h-9 rounded-lg border border-[#D0D5DD] bg-white px-1 text-sm text-ink">
            {[0.7, 0.8, 0.9, 1].map((r) => <option key={r} value={r}>{r}×</option>)}
          </select>
        </label>
      </div>
      {!mic.supported && <SpeechUnsupported />}
      {mic.listening && <p className="text-center text-sm text-muted">{[mic.live.final, mic.live.interim].join(' ').trim() || 'Listening… tap the red button when you finish.'}</p>}
      {mic.error && <p role="alert" className="text-sm text-bad">{mic.error}</p>}

      {result && (
        <p className={`text-center text-sm font-semibold ${result.score >= 90 ? 'text-good' : result.score >= 60 ? 'text-ink' : 'text-bad'}`}>
          {result.score}% of the words came through. {result.score >= 90 ? 'Excellent!' : 'Listen again to the red words and try once more.'}
          {(scores[key] ?? 0) > result.score ? ` Best: ${scores[key]}%.` : ''}
        </p>
      )}

      <div className="flex gap-2">
        <button type="button" disabled={index === 0} onClick={() => go(index - 1)} className="h-11 flex-1 rounded-xl border border-[#D0D5DD] text-sm font-semibold disabled:opacity-40">Previous</button>
        <button type="button" disabled={index === set.sentences.length - 1} onClick={() => go(index + 1)} className="h-11 flex-1 rounded-xl bg-brand text-sm font-semibold text-white disabled:opacity-40">Next sentence</button>
      </div>
      <p className="text-xs text-muted">Speech recognition is a rough guide: a red word means the app did not hear it clearly, which is often the ending or a vowel. It is not a pronunciation score.</p>
    </div>
  )
}
