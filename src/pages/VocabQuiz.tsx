import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { SaveWordButton } from '../components/SaveWord'
import { useAuth } from '../lib/auth'
import {
  checkQuizSentences, createQuiz, effectiveStatus, getQuiz, isQuizFeedback, LEVELS, listQuizzes, loadQuizDraft, saveQuizAnswers, saveQuizDraft,
  type Level, type QuizAttempt, type QuizFeedback, type QuizItem,
} from '../lib/quiz'
import { useSettings } from '../lib/settings'

const back = <Link to="/vocabulary" className="text-sm font-semibold text-brand">← Vocabulary</Link>
const levelName = (l: Level) => LEVELS.find((x) => x.id === l)?.label ?? l

function Spinner({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div role="status" className="flex flex-col items-center gap-4 py-20 text-center">
      <span className="size-10 animate-spin rounded-full border-4 border-mint-strong border-t-brand" aria-hidden="true" />
      <h1 className="text-xl font-bold">{title}</h1>
      {children}
    </div>
  )
}

function useSeconds(active: boolean) {
  const [start] = useState(() => Date.now())
  const [now, setNow] = useState(start)
  useEffect(() => {
    if (!active) return
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [active])
  const s = Math.max(0, Math.floor((now - start) / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

// ---- /vocabulary/quiz: choose a level, see past quizzes ----

export default function QuizHome() {
  const { session } = useAuth()
  const { explainLang } = useSettings()
  const navigate = useNavigate()
  const [level, setLevel] = useState<Level>('mixed')
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [past, setPast] = useState<Awaited<ReturnType<typeof listQuizzes>> | null>(null)

  useEffect(() => {
    if (session) listQuizzes().then(setPast).catch((e: Error) => setError(e.message))
  }, [session])

  async function start() {
    setCreating(true)
    setError(null)
    const r = await createQuiz(level, explainLang)
    if ('error' in r) {
      setCreating(false)
      return setError(r.error)
    }
    navigate(`/vocabulary/quiz/${r.id}`)
  }

  if (creating) return <Creating />

  return (
    <div className="flex flex-col gap-5">
      {back}
      <div>
        <h1 className="text-[26px] font-bold">C1–C2 word quiz</h1>
        <p className="mt-1 text-[15px] text-muted">10 advanced words that lift your IELTS band. Guess each meaning, see it in use, then write your own sentences and get feedback. You never get the same word twice.</p>
      </div>
      {!session && (
        <div className="rounded-2xl bg-mint p-4 text-sm text-brand-dark"><Link to="/sign-in" className="font-semibold underline">Sign in</Link> to take quizzes.</div>
      )}
      <div role="radiogroup" aria-label="Level" className="grid gap-2 sm:grid-cols-3">
        {LEVELS.map((l) => (
          <button key={l.id} type="button" role="radio" aria-checked={level === l.id} onClick={() => setLevel(l.id)}
            className={`rounded-xl border-2 p-3 text-left ${level === l.id ? 'border-brand bg-mint' : 'border-line hover:border-brand'}`}>
            <p className={`text-sm font-semibold ${level === l.id ? 'text-brand-dark' : ''}`}>{l.label}</p>
            <p className="mt-0.5 text-xs text-muted">{l.about}</p>
          </button>
        ))}
      </div>
      {error && <p role="alert" className="rounded-xl bg-[#FDECEC] p-3 text-sm text-bad">{error}</p>}
      <button type="button" onClick={start} disabled={!session} className="h-12 rounded-xl bg-brand text-[15px] font-semibold text-white disabled:opacity-50">Start a quiz</button>

      {session && past && past.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-semibold">Your quizzes</h2>
          {past.map((q) => {
            const status = effectiveStatus(q)
            return (
              <Link key={q.id} to={`/vocabulary/quiz/${q.id}`} className="flex items-center gap-3 rounded-xl border border-line p-3 hover:border-brand">
                <span className={`flex h-11 w-12 flex-none items-center justify-center rounded-lg text-sm font-bold ${status === 'done' ? 'bg-mint text-brand-dark' : status === 'failed' ? 'bg-[#FDECEC] text-bad' : status === 'draft' ? 'border-2 border-brand text-brand' : 'bg-line text-muted'}`}>
                  {status === 'done' ? `${q.correct}/${q.total}` : status === 'failed' ? '!' : status === 'draft' ? 'Go' : '…'}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium">{levelName(q.level)} quiz</p>
                  <p className="text-xs text-muted">{new Date(q.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · {status === 'done' ? 'finished' : status === 'draft' ? 'ready to take' : status === 'grading' ? 'being written…' : 'failed'}</p>
                </div>
              </Link>
            )
          })}
        </section>
      )}
    </div>
  )
}

function Creating() {
  const time = useSeconds(true)
  return (
    <Spinner title="Choosing your words…">
      <p className="max-w-sm text-sm text-muted">The AI is picking 10 words you have not seen and writing the questions. This takes about a minute. You can leave: the quiz will appear under "Your quizzes".</p>
      <p className="font-mono text-sm text-muted tabular-nums">{time}</p>
    </Spinner>
  )
}

// ---- /vocabulary/quiz/:id: take the quiz, then use the words ----

export function QuizRun() {
  const { id = '' } = useParams()
  const [quiz, setQuiz] = useState<QuizAttempt | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    let timer: number | undefined
    const load = () =>
      getQuiz(id)
        .then((q) => {
          if (!active) return
          setQuiz(q)
          if (q && effectiveStatus(q) === 'grading') timer = window.setTimeout(load, 4000)
        })
        .catch((e: Error) => active && setError(e.message))
    load()
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [id])

  const page = (child: ReactNode) => <div className="flex flex-col gap-4">{back}{child}</div>
  if (error) return page(<p className="text-bad">{error}</p>)
  if (quiz === undefined) return page(<p className="text-muted">Loading…</p>)
  if (quiz === null) return page(<p className="text-muted">This quiz was not found.</p>)
  const status = effectiveStatus(quiz)
  const items = quiz.prompt.items
  if (status === 'grading') return page(<Spinner title="Still choosing your words…"><p className="text-sm text-muted">This page updates by itself.</p></Spinner>)
  if (status === 'failed' || !items) {
    const reason = quiz.feedback && 'error' in quiz.feedback ? quiz.feedback.error : 'The server stopped before the quiz was saved.'
    return page(
      <div className="flex flex-col gap-3 rounded-2xl bg-[#FDECEC] p-4">
        <p className="font-semibold text-bad">This quiz could not be made</p>
        <p className="text-sm">{reason}</p>
        <Link to="/vocabulary/quiz" className="self-start text-sm font-semibold text-brand underline">Try again</Link>
      </div>,
    )
  }
  if (status === 'done' && quiz.answer) return <UseWords quiz={quiz} items={items} onFeedback={(feedback) => setQuiz({ ...quiz, feedback })} />
  return <Questions quiz={quiz} items={items} onDone={(answer) => setQuiz({ ...quiz, status: 'done', answer })} />
}

function Highlight({ text, word }: { text: string; word: string }) {
  const stem = word.toLowerCase().slice(0, Math.max(4, word.length - 2))
  const at = text.toLowerCase().indexOf(stem)
  if (at < 0) return <>{text}</>
  let end = at + stem.length
  while (end < text.length && /\p{L}/u.test(text[end])) end++
  return <>{text.slice(0, at)}<b className="text-brand-dark not-italic">{text.slice(at, end)}</b>{text.slice(end)}</>
}

function WordDetails({ item, level }: { item: QuizItem; level: Level }) {
  return (
    <div className="flex flex-col gap-2 text-sm">
      <div className="flex items-start gap-3">
        <p className="min-w-0 flex-1"><b>{item.options[item.answer]}</b> <span className="text-muted">· {item.translation}</span></p>
        <SaveWordButton word={{ word: item.word, meaning: `${item.options[item.answer]} (${item.translation})`, example: item.example, source: `Quiz · ${levelName(level)}` }} />
      </div>
      <p className="italic"><Highlight text={item.example} word={item.word} /></p>
      {item.collocations.length > 0 && <p className="text-[13px]"><span className="text-muted">Collocations:</span> {item.collocations.join(' · ')}</p>}
      <p className="text-[13px] text-muted">{item.note}</p>
    </div>
  )
}

export function Questions({ quiz, items, onDone }: { quiz: QuizAttempt; items: QuizItem[]; onDone: (a: NonNullable<QuizAttempt['answer']>) => void }) {
  const [choices, setChoices] = useState<(number | null)[]>(() => loadQuizDraft(quiz.id)?.choices ?? items.map(() => null))
  const first = choices.findIndex((c) => c === null)
  const [index, setIndex] = useState(first < 0 ? items.length - 1 : first)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const item = items[index]
  const chosen = choices[index]
  const answeredCount = choices.filter((c) => c !== null).length

  useEffect(() => saveQuizDraft(quiz.id, { choices, sentences: loadQuizDraft(quiz.id)?.sentences ?? [] }), [quiz.id, choices])

  async function next() {
    if (index < items.length - 1) return setIndex(index + 1)
    setSaving(true)
    const r = await saveQuizAnswers(quiz.id, choices, items)
    setSaving(false)
    if ('error' in r) return setError(`Your answers could not be saved: ${r.error}`)
    onDone(r.answer)
    window.scrollTo(0, 0)
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        {back}
        <p className="text-sm text-muted tabular-nums">{index + 1} / {items.length}</p>
      </div>
      <div className="h-1.5 rounded-full bg-line" aria-hidden="true">
        <div className="h-1.5 rounded-full bg-brand" style={{ width: `${(answeredCount / items.length) * 100}%` }} />
      </div>

      <section className="flex flex-col items-center gap-1 py-4 text-center">
        <p className="text-[30px] font-bold break-words">{item.word}</p>
        <p className="text-sm text-muted">{item.part_of_speech} · {item.level}</p>
        <p className="mt-2 text-sm">What does it mean?</p>
      </section>

      <div className="flex flex-col gap-2">
        {item.options.map((o, k) => {
          const state = chosen === null ? 'idle' : k === item.answer ? 'right' : k === chosen ? 'wrong' : 'other'
          return (
            <button key={k} type="button" disabled={chosen !== null}
              onClick={() => setChoices((c) => c.map((v, i) => (i === index ? k : v)))}
              className={`flex min-h-12 items-center gap-3 rounded-xl border-2 px-4 py-2 text-left text-[15px] ${
                state === 'idle' ? 'border-line hover:border-brand' : state === 'right' ? 'border-good bg-mint' : state === 'wrong' ? 'border-bad bg-[#FDECEC]' : 'border-line opacity-60'
              }`}>
              <span className="flex size-6 flex-none items-center justify-center rounded-full border border-current text-xs font-bold">{state === 'right' ? '✓' : state === 'wrong' ? '✗' : String.fromCharCode(65 + k)}</span>
              {o}
            </button>
          )
        })}
      </div>

      {chosen !== null && (
        <>
          <p role="status" className={`text-sm font-semibold ${chosen === item.answer ? 'text-good' : 'text-bad'}`}>
            {chosen === item.answer ? '✓ Correct' : `✗ Not quite. “${item.word}” means: ${item.options[item.answer]}`}
          </p>
          <div className="rounded-2xl border border-line p-4"><WordDetails item={item} level={quiz.prompt.level} /></div>
          {error && <p role="alert" className="text-sm text-bad">{error}</p>}
          <button type="button" onClick={next} disabled={saving} className="h-12 rounded-xl bg-brand text-[15px] font-semibold text-white disabled:opacity-50">
            {index < items.length - 1 ? 'Next word' : saving ? 'Saving…' : 'See results'}
          </button>
        </>
      )}
    </div>
  )
}

const VERDICT: Record<string, { label: string; cls: string }> = {
  good: { label: '✓ Good', cls: 'bg-mint text-good' },
  almost: { label: '~ Almost', cls: 'bg-[#FFF6DD] text-[#8A6100]' },
  wrong: { label: '✗ Try again', cls: 'bg-[#FDECEC] text-bad' },
}
const CHECKS_PER_QUIZ = 3

export function UseWords({ quiz, items, onFeedback }: { quiz: QuizAttempt; items: QuizItem[]; onFeedback: (f: QuizFeedback) => void }) {
  const { explainLang } = useSettings()
  const feedback = isQuizFeedback(quiz.feedback) ? quiz.feedback : null
  const [sentences, setSentences] = useState<string[]>(() => {
    const draft = loadQuizDraft(quiz.id)?.sentences
    return items.map((_, i) => draft?.[i] ?? feedback?.checks[i]?.sentence ?? '')
  })
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const answer = quiz.answer!
  const checksLeft = CHECKS_PER_QUIZ - (feedback?.check_count ?? 0)
  // Only new or changed sentences are sent, so nothing is checked (or paid for) twice.
  const pending = sentences.map((s, i) => (s.trim() && s.trim() !== feedback?.checks[i]?.sentence ? s.trim() : null))
  const pendingCount = pending.filter(Boolean).length

  useEffect(() => saveQuizDraft(quiz.id, { choices: answer.choices, sentences }), [quiz.id, answer.choices, sentences])

  async function check() {
    setChecking(true)
    setError(null)
    const r = await checkQuizSentences(quiz.id, pending, explainLang)
    setChecking(false)
    if ('error' in r) return setError(r.error)
    onFeedback(r.feedback)
  }

  return (
    <div className="flex flex-col gap-5">
      {back}
      <section className="flex flex-col gap-1 rounded-2xl bg-brand p-5 text-white">
        <p className="text-xs font-semibold tracking-wide text-mint-strong uppercase">{levelName(quiz.prompt.level)} quiz</p>
        <p className="text-4xl font-bold">{answer.correct}<span className="text-xl font-semibold text-mint-strong">/{answer.total}</span></p>
        <p className="text-sm text-mint-strong">meanings guessed correctly</p>
      </section>

      <div>
        <h2 className="text-base font-semibold">Now use them</h2>
        <p className="mt-1 text-sm text-muted">Write your own sentence with any of the words, ideally about an IELTS topic. Save the ones you want to keep practising to your flashcards.</p>
      </div>

      {checking ? (
        <CheckingNotice count={pendingCount} />
      ) : (
        <>
          {items.map((item, i) => {
            const c = feedback?.checks[i]
            const wasRight = answer.choices[i] === item.answer
            return (
              <section key={item.word} className="flex flex-col gap-3 rounded-2xl border border-line p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-lg font-bold">{item.word} <span className="text-xs font-normal text-muted">{item.part_of_speech} · {item.level}</span></p>
                  <span className={`text-xs font-semibold ${wasRight ? 'text-good' : 'text-bad'}`}>{wasRight ? '✓ guessed' : '✗ missed'}</span>
                </div>
                <details>
                  <summary className="cursor-pointer text-[13px] font-semibold text-brand">Meaning and example</summary>
                  <div className="mt-2"><WordDetails item={item} level={quiz.prompt.level} /></div>
                </details>
                <textarea
                  aria-label={`Your sentence with ${item.word}`}
                  rows={2}
                  value={sentences[i]}
                  maxLength={600}
                  onChange={(e) => setSentences((all) => all.map((s, k) => (k === i ? e.target.value : s)))}
                  placeholder={`Write a sentence using “${item.word}”`}
                  className="rounded-xl border border-[#D0D5DD] p-3 text-[15px] focus:outline-2 focus:outline-brand"
                />
                {c && (
                  <div className="flex flex-col gap-1.5 rounded-xl bg-[#F7F8FA] p-3 text-sm">
                    <span className={`self-start rounded-md px-2 py-0.5 text-xs font-bold ${VERDICT[c.verdict]?.cls ?? ''}`}>{VERDICT[c.verdict]?.label ?? c.verdict}</span>
                    {c.sentence !== sentences[i].trim() && <p className="text-xs text-muted">Feedback on your earlier sentence: “{c.sentence}”</p>}
                    <p>{c.feedback}</p>
                    <p><span className="text-muted">Better:</span> <i>{c.improved}</i></p>
                  </div>
                )}
              </section>
            )
          })}
          {error && <p role="alert" className="rounded-xl bg-[#FDECEC] p-3 text-sm text-bad">{error}</p>}
          <button type="button" onClick={check} disabled={pendingCount === 0 || checksLeft <= 0}
            className={`h-12 rounded-xl text-[15px] font-semibold ${pendingCount > 0 && checksLeft > 0 ? 'sticky bottom-24 bg-brand text-white shadow-md lg:bottom-4' : 'bg-line text-muted'}`}>
            {checksLeft <= 0 ? 'No checks left for this quiz' : pendingCount === 0 ? 'Write a sentence to get feedback' : `Check my ${pendingCount} sentence${pendingCount === 1 ? '' : 's'}`}
          </button>
          <p className="-mt-3 text-xs text-muted">{checksLeft > 0 ? `${checksLeft} check${checksLeft === 1 ? '' : 's'} left for this quiz. Each check sends all new or changed sentences at once.` : 'Start a new quiz to practise more.'}</p>
          <Link to="/vocabulary/quiz" className="flex h-12 items-center justify-center rounded-xl border-2 border-brand text-[15px] font-semibold text-brand">New quiz</Link>
        </>
      )}
    </div>
  )
}

function CheckingNotice({ count }: { count: number }) {
  const time = useSeconds(true)
  return (
    <Spinner title={`Checking your ${count} sentence${count === 1 ? '' : 's'}…`}>
      <p className="max-w-sm text-sm text-muted">Usually 20–40 seconds.</p>
      <p className="font-mono text-sm text-muted tabular-nums">{time}</p>
    </Spinner>
  )
}
