import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { CUSTOM_ID, effectiveStatus, listAttempts, promptOfTheDay, TASK2_MINUTES, TASK2_MIN_WORDS, TASK2_PROMPTS, type Attempt } from '../lib/writing'

export default function WritingHome() {
  const { session } = useAuth()
  const [attempts, setAttempts] = useState<Attempt[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const today = promptOfTheDay()

  useEffect(() => {
    if (!session) return
    listAttempts()
      .then(setAttempts)
      .catch((e: Error) => setLoadError(e.message))
  }, [session])

  return (
    <div className="flex flex-col gap-5">
      <Link to="/practice" className="text-sm font-semibold text-brand">← Practice</Link>
      <div>
        <h1 className="text-[26px] font-bold">Writing Task 2</h1>
        <p className="mt-1 text-[15px] text-muted">An essay in {TASK2_MINUTES} minutes, at least {TASK2_MIN_WORDS} words. AI feedback on all four IELTS criteria.</p>
      </div>

      {!session && (
        <div className="rounded-2xl bg-mint p-4 text-sm text-brand-dark">
          <Link to="/sign-in" className="font-semibold underline">Sign in</Link> to get feedback on your essays and keep them in sync.
        </div>
      )}

      <section className="flex flex-col gap-3 rounded-2xl bg-brand p-5 text-white">
        <p className="text-xs font-semibold tracking-wide text-mint-strong uppercase">Today's question · {today.type}</p>
        <p className="text-[15px] leading-relaxed">{today.question}</p>
        <Link to={`/practice/writing/task/${today.id}`} className="inline-flex h-11 items-center self-start rounded-xl bg-white px-4 text-[15px] font-semibold text-brand">
          Start writing
        </Link>
      </section>

      {session && (
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-semibold">Your essays</h2>
          {loadError && <p className="text-sm text-bad">{loadError}</p>}
          {attempts === null && !loadError && <p className="text-sm text-muted">Loading…</p>}
          {attempts?.length === 0 && <p className="text-sm text-muted">None yet. Your graded essays will appear here.</p>}
          {attempts?.map((a) => <AttemptRow key={a.id} attempt={a} />)}
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold">Choose a question</h2>
        {TASK2_PROMPTS.map((p) => (
          <Link key={p.id} to={`/practice/writing/task/${p.id}`} className="rounded-xl border border-line p-3 hover:border-brand">
            <p className="text-xs font-semibold text-brand">{p.type} · {p.topic}</p>
            <p className="mt-1 line-clamp-2 text-sm text-ink">{p.question}</p>
          </Link>
        ))}
        <Link to={`/practice/writing/task/${CUSTOM_ID}`} className="rounded-xl border border-dashed border-line p-3 text-sm font-semibold text-brand hover:border-brand">
          + Use your own question (from a book or past paper)
        </Link>
      </section>
    </div>
  )
}

function AttemptRow({ attempt: a }: { attempt: Attempt }) {
  const status = effectiveStatus(a)
  const date = new Date(a.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  return (
    <Link to={`/practice/writing/result/${a.id}`} className="flex items-center gap-3 rounded-xl border border-line p-3 hover:border-brand">
      <span
        className={`flex h-11 w-12 flex-none items-center justify-center rounded-lg text-sm font-bold ${
          status === 'done' ? 'bg-mint text-brand-dark' : status === 'failed' ? 'bg-[#FDECEC] text-bad' : 'bg-line text-muted'
        }`}
      >
        {status === 'done' && a.band !== null ? Number(a.band).toFixed(1) : status === 'failed' ? '!' : '…'}
      </span>
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{a.prompt.question}</p>
        <p className="text-xs text-muted">
          {date} · {a.answer.words} words{status === 'grading' ? ' · grading…' : status === 'failed' ? ' · grading failed' : ''}
        </p>
      </div>
    </Link>
  )
}
