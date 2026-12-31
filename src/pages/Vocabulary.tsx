import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { dueLabel, gapLabel, GRADES, isDue, nextInterval, type Grade } from '../lib/schedule'
import { useSettings } from '../lib/settings'
import { addWord, DEFINE_BATCH, defineWords, deleteWord, isIncomplete, listWords, reviewWord, type Word } from '../lib/vocab'

export default function Vocabulary() {
  const { session } = useAuth()
  const [words, setWords] = useState<Word[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reviewing, setReviewing] = useState<Word[] | null>(null)
  const [query, setQuery] = useState('')

  const load = () =>
    listWords()
      .then(setWords)
      .catch((e: Error) => setError(e.message))

  useEffect(() => {
    if (session) load()
  }, [session])

  const due = useMemo(() => (words ?? []).filter((w) => isDue(w.due_at)).sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at)), [words])
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (words ?? []).filter((w) => !q || w.word.toLowerCase().includes(q) || (w.meaning ?? '').toLowerCase().includes(q))
  }, [words, query])

  if (!session) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-[26px] font-bold">Vocabulary</h1>
        <div className="rounded-2xl bg-mint p-4 text-sm text-brand-dark">
          <Link to="/sign-in" className="font-semibold underline">Sign in</Link> to save words and review them as flashcards on both devices.
        </div>
      </div>
    )
  }

  if (reviewing) {
    return (
      <Review
        queue={reviewing}
        onUpdate={(w) => setWords((all) => all?.map((x) => (x.id === w.id ? w : x)) ?? all)}
        onClose={() => setReviewing(null)}
      />
    )
  }

  const next = (words ?? []).filter((w) => !isDue(w.due_at)).sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at))[0]

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-[26px] font-bold">Vocabulary</h1>
        <p className="mt-1 text-[15px] text-muted">Words you saved from Writing feedback and Reading passages, or added yourself. Review them a little each day.</p>
      </div>

      {error && <p role="alert" className="rounded-xl bg-[#FDECEC] p-3 text-sm text-bad">{error}</p>}

      <section className="flex flex-col gap-3 rounded-2xl bg-brand p-5 text-white">
        <p className="text-xs font-semibold tracking-wide text-mint-strong uppercase">Flashcards</p>
        {words === null ? (
          <p className="text-sm text-mint">Loading…</p>
        ) : due.length > 0 ? (
          <>
            <p className="text-[22px] font-bold">{due.length} word{due.length === 1 ? '' : 's'} to review</p>
            <button type="button" onClick={() => setReviewing(due)} className="inline-flex h-11 items-center self-start rounded-xl bg-white px-4 text-[15px] font-semibold text-brand">
              Start review
            </button>
          </>
        ) : words.length > 0 ? (
          <p className="text-[15px]">All done for now. {next ? `Next review ${dueLabel(next.due_at)}.` : ''}</p>
        ) : (
          <p className="text-[15px]">No words yet. Tap <b>Save</b> next to a word in your Writing feedback, or save one from a Reading passage.</p>
        )}
      </section>

      <Link to="/vocabulary/quiz" className="flex items-center gap-4 rounded-2xl border-2 border-brand p-4 hover:bg-mint">
        <span className="flex size-12 flex-none items-center justify-center rounded-xl bg-mint text-sm font-bold text-brand-dark">C1<br />C2</span>
        <span className="min-w-0">
          <span className="block text-[15px] font-semibold">Advanced word quiz</span>
          <span className="block text-[13px] text-muted">Guess the meaning of 10 new C1–C2 words, then use them in your own sentences.</span>
        </span>
      </Link>

      <AddWord onAdded={load} />

      {words && <FillMeanings words={words} onFilled={(filled) => setWords((all) => all?.map((w) => ({ ...w, ...filled.find((f) => f.id === w.id) })) ?? all)} />}

      {words && words.length > 0 && (
        <section className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between">
            <h2 className="text-base font-semibold">Your words</h2>
            <p className="text-[13px] text-muted">{words.length} saved</p>
          </div>
          {words.length > 8 && (
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search words or meanings"
              aria-label="Search words"
              className="h-11 rounded-xl border border-[#D0D5DD] px-3 text-[15px] focus:outline-2 focus:outline-brand"
            />
          )}
          {shown.map((w) => (
            <WordRow key={w.id} word={w} onDeleted={() => setWords((all) => all?.filter((x) => x.id !== w.id) ?? all)} />
          ))}
          {shown.length === 0 && <p className="text-sm text-muted">No word matches “{query}”.</p>}
        </section>
      )}
    </div>
  )
}

function AddWord({ onAdded }: { onAdded: () => void }) {
  const [open, setOpen] = useState(false)
  const [word, setWord] = useState('')
  const [meaning, setMeaning] = useState('')
  const [example, setExample] = useState('')
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const { explainLang } = useSettings()

  async function save() {
    setBusy(true)
    const saved = word.trim()
    const r = await addWord({ word, meaning, example, source: 'Added by you' })
    if (!r.ok) {
      setBusy(false)
      return setMessage({ ok: false, text: r.error })
    }
    setWord('')
    setMeaning('')
    setExample('')
    if (r.existed) {
      setBusy(false)
      return setMessage({ ok: true, text: `“${saved}” is already in your list.` })
    }
    if (r.id && r.needsMeaning) {
      // No meaning typed: the AI adds the meaning (and an example if none was given).
      setMessage({ ok: true, text: `Saved “${saved}”. Adding the meaning…` })
      const d = await defineWords([r.id], explainLang)
      setMessage('error' in d ? { ok: false, text: `Saved “${saved}”, but the meaning could not be added: ${d.error}` } : { ok: true, text: `Saved “${saved}”: ${d.words[0]?.meaning ?? 'meaning added'}.` })
    } else {
      setMessage({ ok: true, text: `Saved “${saved}”.` })
    }
    setBusy(false)
    onAdded()
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="rounded-xl border border-dashed border-line p-3 text-left text-sm font-semibold text-brand hover:border-brand">
        + Add a word yourself
      </button>
    )
  }
  const field = 'h-11 rounded-xl border border-[#D0D5DD] px-3 text-[15px] focus:outline-2 focus:outline-brand'
  return (
    <section className="flex flex-col gap-2 rounded-2xl border border-line p-4">
      <h2 className="text-base font-semibold">Add a word</h2>
      <input aria-label="Word or phrase" placeholder="Word or phrase" value={word} onChange={(e) => setWord(e.target.value)} maxLength={80} className={field} autoCapitalize="off" />
      <input aria-label="Meaning" placeholder="Meaning (leave empty and the AI adds it)" value={meaning} onChange={(e) => setMeaning(e.target.value)} maxLength={300} className={field} />
      <input aria-label="Example sentence" placeholder="Example sentence (optional)" value={example} onChange={(e) => setExample(e.target.value)} maxLength={400} className={field} />
      {message && <p role="status" className={`text-sm ${message.ok ? 'text-good' : 'text-bad'}`}>{message.text}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={save} disabled={busy || !word.trim()} className="h-11 flex-1 rounded-xl bg-brand text-sm font-semibold text-white disabled:opacity-50">Save word</button>
        <button type="button" onClick={() => setOpen(false)} className="h-11 rounded-xl px-4 text-sm font-semibold text-muted">Close</button>
      </div>
    </section>
  )
}

/** Lets the AI complete words saved without a meaning or example, 20 at a time. */
export function FillMeanings({ words, onFilled }: { words: Word[]; onFilled: (filled: { id: string; meaning: string; example: string }[]) => void }) {
  const { explainLang } = useSettings()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const missing = words.filter(isIncomplete)
  if (missing.length === 0 && !message) return null

  async function fill() {
    setBusy(true)
    setMessage(null)
    let done = 0
    for (let i = 0; i < missing.length; i += DEFINE_BATCH) {
      setMessage({ ok: true, text: `Filling in ${Math.min(i + DEFINE_BATCH, missing.length)} of ${missing.length}…` })
      const r = await defineWords(missing.slice(i, i + DEFINE_BATCH).map((w) => w.id), explainLang)
      if ('error' in r) {
        setBusy(false)
        return setMessage({ ok: false, text: done ? `Filled in ${done}, then stopped: ${r.error}` : r.error })
      }
      done += r.words.length
      onFilled(r.words)
    }
    setBusy(false)
    setMessage({ ok: true, text: `Done: filled in ${done} word${done === 1 ? '' : 's'}. Check them in the list below; open a word to see its example.` })
  }

  return (
    <section className="flex flex-col gap-2 rounded-2xl border border-line p-4">
      {missing.length > 0 && (
        <>
          <p className="text-sm"><b>{missing.length} word{missing.length === 1 ? '' : 's'}</b> {missing.length === 1 ? 'is' : 'are'} missing a meaning, an example or the Indonesian word.</p>
          <p className="text-xs text-muted">The AI writes a short definition with the Indonesian word, and an example, using the sentence you saved it from to pick the right sense. It only fills what is missing and never changes what you wrote.</p>
          <button type="button" onClick={fill} disabled={busy} className="h-11 self-start rounded-xl bg-brand px-4 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Working…' : 'Fill in with AI'}</button>
        </>
      )}
      {message && <p role="status" className={`text-sm ${message.ok ? 'text-good' : 'text-bad'}`}>{message.text}</p>}
    </section>
  )
}

function WordRow({ word: w, onDeleted }: { word: Word; onDeleted: () => void }) {
  const [error, setError] = useState<string | null>(null)
  async function remove() {
    if (!window.confirm(`Delete “${w.word}” from your words?`)) return
    const failed = await deleteWord(w.id)
    if (failed) setError(failed)
    else onDeleted()
  }
  return (
    <details className="group rounded-xl border border-line">
      <summary className="flex cursor-pointer list-none items-center gap-3 p-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm"><strong>{w.word}</strong>{w.meaning ? <span className="text-muted"> · {w.meaning}</span> : <span className="text-xs text-warn"> · no meaning yet</span>}</p>
        </div>
        <span className={`flex-none text-xs ${isDue(w.due_at) ? 'font-semibold text-brand' : 'text-muted'}`}>{dueLabel(w.due_at)}</span>
      </summary>
      <div className="flex flex-col gap-2 border-t border-line p-3 text-sm">
        {w.example && <p className="italic">{w.example}</p>}
        <p className="text-xs text-muted">{w.source ?? 'Saved'} · added {new Date(w.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</p>
        {error && <p className="text-bad">{error}</p>}
        <button type="button" onClick={remove} className="self-start text-sm font-semibold text-bad">Delete</button>
      </div>
    </details>
  )
}

export function Review({ queue: initial, onUpdate, onClose }: { queue: Word[]; onUpdate: (w: Word) => void; onClose: () => void }) {
  const [queue, setQueue] = useState(initial)
  const [shown, setShown] = useState(false)
  const [done, setDone] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const card = queue[0]

  async function grade(g: Grade) {
    setBusy(true)
    setError(null)
    const r = await reviewWord(card, g)
    setBusy(false)
    if ('error' in r) return setError(`Not saved: ${r.error}`)
    onUpdate(r.word)
    setShown(false)
    // "Again" comes back at the end of this session.
    setQueue((q) => (g === 'again' ? [...q.slice(1), r.word] : q.slice(1)))
    if (g !== 'again') setDone((n) => n + 1)
  }

  if (!card) {
    return (
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <p className="text-4xl" aria-hidden="true">✓</p>
        <h1 className="text-xl font-bold">Review done</h1>
        <p className="text-sm text-muted">{done} word{done === 1 ? '' : 's'} reviewed. They will come back when you are about to forget them.</p>
        <button type="button" onClick={onClose} className="h-11 rounded-xl bg-brand px-6 text-sm font-semibold text-white">Back to your words</button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <button type="button" onClick={onClose} className="text-sm font-semibold text-brand">← Vocabulary</button>
        <p className="text-sm text-muted tabular-nums">{queue.length} left</p>
      </div>

      <section className="flex min-h-[45vh] flex-col items-center justify-center gap-4 rounded-2xl border border-line p-6 text-center">
        <p className="text-[28px] font-bold break-words">{card.word}</p>
        {card.source && <p className="text-xs text-muted">{card.source}</p>}
        {shown ? (
          <div className="flex flex-col gap-3 border-t border-line pt-4">
            <p className="text-[17px]">{card.meaning ?? <span className="text-muted">No meaning saved. Did you know it?</span>}</p>
            {card.example && <p className="text-[15px] text-muted italic">{card.example}</p>}
          </div>
        ) : (
          <p className="text-sm text-muted">Say what it means, then check.</p>
        )}
      </section>

      {error && <p role="alert" className="text-sm text-bad">{error}</p>}
      {shown ? (
        <div className="grid grid-cols-4 gap-2">
          {GRADES.map((g) => (
            <button
              key={g.id}
              type="button"
              disabled={busy}
              onClick={() => grade(g.id)}
              className={`flex h-14 flex-col items-center justify-center rounded-xl text-sm font-semibold disabled:opacity-50 ${g.id === 'again' ? 'bg-[#FDECEC] text-bad' : g.id === 'good' ? 'bg-brand text-white' : 'border border-[#D0D5DD] text-ink'}`}
            >
              {g.label}
              <span className={`text-[11px] font-normal ${g.id === 'good' ? 'text-mint' : 'text-muted'}`}>{gapLabel(nextInterval(card.interval_days, g.id))}</span>
            </button>
          ))}
        </div>
      ) : (
        <button type="button" onClick={() => setShown(true)} className="h-14 rounded-xl bg-brand text-[15px] font-semibold text-white">Show meaning</button>
      )}
    </div>
  )
}
