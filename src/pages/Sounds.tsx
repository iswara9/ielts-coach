import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { PAIR_SETS, type PairSet } from '../lib/drills'
import { browserRecognition, listenOnce, recognitionSupported } from '../lib/recognition'
import { assignVoices } from '../lib/speech'
import { speakText, useVoices } from '../lib/useVoices'

export default function Sounds() {
  const [set, setSet] = useState<PairSet | null>(null)
  const back = <Link to="/talk" className="text-sm font-semibold text-brand">← Talk</Link>
  if (set) return <PairDrill key={set.id} set={set} onBack={() => setSet(null)} />
  return (
    <div className="flex flex-col gap-5">
      {back}
      <div>
        <h1 className="text-[26px] font-bold">Sounds</h1>
        <p className="mt-1 text-[15px] text-muted">Pairs of words that differ by one sound. First train your ear, then your mouth. Free, no AI.</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {PAIR_SETS.map((s) => (
          <button key={s.id} type="button" onClick={() => setSet(s)} className="rounded-xl border border-line p-3 text-left hover:border-brand">
            <p className="text-sm font-semibold">{s.title}</p>
            <p className="mt-0.5 line-clamp-2 text-xs text-muted">{s.tip}</p>
          </button>
        ))}
      </div>
    </div>
  )
}

type Round = { pair: [string, string]; target: 0 | 1 }
const newRound = (set: PairSet): Round => ({ pair: set.pairs[Math.floor(Math.random() * set.pairs.length)], target: Math.random() < 0.5 ? 0 : 1 })

function PairDrill({ set, onBack }: { set: PairSet; onBack: () => void }) {
  const [mode, setMode] = useState<'hear' | 'say'>('hear')
  const [round, setRound] = useState(() => newRound(set))
  const [answer, setAnswer] = useState<string | null>(null)
  const [score, setScore] = useState({ right: 0, total: 0 })
  const [listening, setListening] = useState(false)
  const [heard, setHeard] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { voices } = useVoices()
  const pick = useMemo(() => assignVoices([{ id: 'A', gender: 'female', accent: 'british' }], voices).A, [voices])
  const word = round.pair[round.target]
  const other = round.pair[1 - round.target]

  function next() {
    setRound(newRound(set))
    setAnswer(null)
    setHeard(null)
    setError(null)
  }
  function choose(w: string) {
    if (answer) return
    setAnswer(w)
    setScore((s) => ({ right: s.right + (w === word ? 1 : 0), total: s.total + 1 }))
  }
  async function say() {
    setListening(true)
    setHeard(null)
    setError(null)
    const r = await listenOnce(browserRecognition)
    setListening(false)
    if ('error' in r) return setError(r.error)
    const first = (r.guesses[0] ?? '').toLowerCase().replace(/[^a-z' ]/g, '').trim()
    setHeard(first || '')
    setScore((s) => ({ right: s.right + (first === word ? 1 : 0), total: s.total + 1 }))
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <button type="button" onClick={onBack} className="text-sm font-semibold text-brand">← Sounds</button>
        <p className="text-sm text-muted tabular-nums">{score.right} / {score.total}</p>
      </div>
      <div>
        <h1 className="text-xl font-bold">{set.title}</h1>
        <p className="text-sm text-muted">{set.tip}</p>
      </div>
      <div role="tablist" className="grid grid-cols-2 gap-1 rounded-xl bg-line p-1">
        {(['hear', 'say'] as const).map((m) => (
          <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => { setMode(m); next() }}
            className={`h-10 rounded-lg text-sm font-semibold ${mode === m ? 'bg-white text-brand shadow-sm' : 'text-muted'}`}>
            {m === 'hear' ? 'Hear it' : 'Say it'}
          </button>
        ))}
      </div>

      {mode === 'hear' ? (
        <section className="flex flex-col items-center gap-4 rounded-2xl border border-line p-6">
          <button type="button" onClick={() => speakText(word, pick, 0.85)} className="flex h-14 items-center gap-2 rounded-xl bg-brand px-6 text-[15px] font-semibold text-white">▶ Play the word</button>
          <p className="text-sm text-muted">Which word did you hear?</p>
          <div className="grid w-full grid-cols-2 gap-2">
            {round.pair.map((w) => (
              <button key={w} type="button" onClick={() => choose(w)} disabled={!!answer}
                className={`h-14 rounded-xl border-2 text-lg font-semibold ${!answer ? 'border-line hover:border-brand' : w === word ? 'border-good bg-mint' : w === answer ? 'border-bad bg-[#FDECEC]' : 'border-line opacity-60'}`}>
                {w}
              </button>
            ))}
          </div>
          {answer && <p className={`text-sm font-semibold ${answer === word ? 'text-good' : 'text-bad'}`}>{answer === word ? '✓ Right' : `✗ It was “${word}”.`} <button type="button" onClick={() => speakText(`${round.pair[0]}. ${round.pair[1]}.`, pick, 0.8)} className="font-normal text-brand underline">Hear both</button></p>}
        </section>
      ) : (
        <section className="flex flex-col items-center gap-4 rounded-2xl border border-line p-6 text-center">
          <p className="text-sm text-muted">Say this word:</p>
          <p className="text-4xl font-bold">{word}</p>
          <p className="text-xs text-muted">not “{other}”</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => speakText(word, pick, 0.85)} className="h-11 rounded-xl border-2 border-brand px-4 text-sm font-semibold text-brand">▶ Listen first</button>
            <button type="button" onClick={say} disabled={listening || !recognitionSupported()} className={`h-11 rounded-xl px-4 text-sm font-semibold text-white disabled:opacity-60 ${listening ? 'bg-bad' : 'bg-brand'}`}>{listening ? 'Listening…' : '🎙 Say it'}</button>
          </div>
          {!recognitionSupported() && <p className="text-sm text-bad">This browser cannot turn speech into text. Use Chrome or Safari.</p>}
          {heard !== null && (
            <p className={`text-sm font-semibold ${heard === word ? 'text-good' : 'text-bad'}`}>
              {heard === word ? '✓ Clear: the app heard “' + word + '”.' : heard === other ? `✗ It sounded like “${other}”. ${set.tip}` : heard ? `The app heard “${heard}”. Try again, a little slower.` : 'Nothing was heard. Try again, closer to the microphone.'}
            </p>
          )}
          {error && <p className="text-sm text-bad">{error}</p>}
        </section>
      )}

      <button type="button" onClick={next} className="h-12 rounded-xl bg-brand text-[15px] font-semibold text-white">Next word</button>
      {mode === 'say' && <p className="text-xs text-muted">A single word is hard even for a phone to recognise; use this as a guide, not a test.</p>}
    </div>
  )
}
