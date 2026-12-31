import { useState } from 'react'
import { useSettings } from '../lib/settings'
import { addWord, defineWords, sentenceWith, type NewWord } from '../lib/vocab'

/** A small "Save" button that adds one word to the flashcards. */
export function SaveWordButton({ word }: { word: NewWord }) {
  const [state, setState] = useState<'idle' | 'busy' | 'saved' | 'existed' | { error: string }>('idle')
  async function save() {
    setState('busy')
    const r = await addWord(word)
    setState(!r.ok ? { error: r.error } : r.existed ? 'existed' : 'saved')
  }
  if (state === 'saved' || state === 'existed') {
    return <span className="flex-none text-xs font-semibold text-good">{state === 'saved' ? '✓ Saved' : '✓ In your words'}</span>
  }
  return (
    <span className="flex flex-none flex-col items-end">
      <button type="button" onClick={save} disabled={state === 'busy'} className="h-8 rounded-lg border border-brand px-3 text-xs font-semibold text-brand disabled:opacity-50">
        {state === 'busy' ? 'Saving…' : 'Save'}
      </button>
      {typeof state === 'object' && <span className="mt-1 text-xs text-bad">{state.error}</span>}
    </span>
  )
}

/** Type a word from a text; the sentence it appears in becomes the example. */
export function SaveFromText({ text, source }: { text: string; source: string }) {
  const [word, setWord] = useState('')
  const [meaning, setMeaning] = useState('')
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const { explainLang } = useSettings()
  const example = sentenceWith(text, word)

  async function save() {
    setBusy(true)
    const saved = word.trim()
    const r = await addWord({ word, meaning, example, source })
    setBusy(false)
    if (!r.ok) return setMessage({ ok: false, text: r.error })
    setWord('')
    setMeaning('')
    if (r.existed) return setMessage({ ok: true, text: `“${saved}” is already in your words.` })
    if (!r.id || !r.needsMeaning) return setMessage({ ok: true, text: `Saved “${saved}” to Vocabulary.` })
    // No meaning typed: the AI adds one, for the sense used in this passage.
    setMessage({ ok: true, text: `Saved “${saved}”. Adding the meaning…` })
    const d = await defineWords([r.id], explainLang)
    setMessage('error' in d
      ? { ok: true, text: `Saved “${saved}” without a meaning (${d.error}). You can fill it in from Vocabulary.` }
      : { ok: true, text: `Saved “${saved}”: ${d.words[0]?.meaning ?? 'meaning added'}.` })
  }

  const field = 'h-11 rounded-xl border border-[#D0D5DD] px-3 text-[15px] focus:outline-2 focus:outline-brand'
  return (
    <section className="flex flex-col gap-2 rounded-xl border border-line p-4">
      <h2 className="text-base font-semibold">Save a word from this passage</h2>
      <input aria-label="Word from the passage" placeholder="A word or phrase you want to learn" value={word} onChange={(e) => setWord(e.target.value)} maxLength={80} autoCapitalize="off" className={field} />
      {word.trim().length > 1 && (
        <p className="text-[13px] text-muted">{example ? <>Example: <i>{example}</i></> : 'Not found in the passage; it will be saved without an example.'}</p>
      )}
      <input aria-label="Meaning" placeholder="Meaning (optional: leave empty and the AI adds it)" value={meaning} onChange={(e) => setMeaning(e.target.value)} maxLength={300} className={field} />
      {message && <p role="status" className={`text-sm ${message.ok ? 'text-good' : 'text-bad'}`}>{message.text}</p>}
      <button type="button" onClick={save} disabled={busy || !word.trim()} className="h-11 rounded-xl border-2 border-brand text-sm font-semibold text-brand disabled:opacity-50">Save word</button>
    </section>
  )
}
