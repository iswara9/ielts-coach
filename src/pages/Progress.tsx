import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BandLineChart, BarList, Legend, type Series } from '../components/Charts'
import { SERIES_COLORS } from '../lib/chartColors'
import { useAuth } from '../lib/auth'
import { fetchProgress, summarize, type ProgressRow } from '../lib/progress'
import { useSettings } from '../lib/settings'
import { fetchUsage, rupiah, totals } from '../lib/usage'
import { countDue } from '../lib/vocab'

export default function Progress() {
  const { session } = useAuth()
  const { targetBand } = useSettings()
  const [rows, setRows] = useState<ProgressRow[] | null>(null)
  const [due, setDue] = useState<number | null>(null)
  const [spent, setSpent] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!session) return
    fetchProgress()
      .then(setRows)
      .catch((e: Error) => setError(e.message))
    countDue().then(setDue)
    const now = new Date()
    fetchUsage(new Date(now.getFullYear(), now.getMonth(), 1))
      .then((r) => setSpent(totals(r).cost))
      .catch(() => setSpent(null))
  }, [session])

  const header = (
    <div>
      <h1 className="text-[26px] font-bold">Progress</h1>
      <p className="mt-1 text-[15px] text-muted">Your band estimates from practice, and where to focus next.</p>
    </div>
  )

  if (!session) {
    return (
      <div className="flex flex-col gap-4">
        {header}
        <div className="rounded-2xl bg-mint p-4 text-sm text-brand-dark">
          <Link to="/sign-in" className="font-semibold underline">Sign in</Link> to see your progress. It is built from your graded practice in every section.
        </div>
      </div>
    )
  }
  if (error) return <div className="flex flex-col gap-4">{header}<p className="text-bad">{error}</p></div>
  if (rows === null) return <div className="flex flex-col gap-4">{header}<p className="text-muted">Loading…</p></div>

  const s = summarize(rows)
  const series: Series[] = [
    { name: 'Writing', color: SERIES_COLORS[0], points: s.writing.points },
    { name: 'Reading', color: SERIES_COLORS[1], points: s.reading.points },
    { name: 'Listening', color: SERIES_COLORS[2], points: s.listening.points },
    { name: 'Speaking', color: SERIES_COLORS[3], points: s.speaking.points },
  ]
  const live = series.filter((x) => x.points.length > 0)

  return (
    <div className="flex flex-col gap-5">
      {header}

      <section className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Tile label="Writing" value={s.writing.estimate} count={s.writing.points.length} unit="essay" target={targetBand} to="/practice/writing" />
        <Tile label="Reading" value={s.reading.estimate} count={s.reading.points.length} unit="set" target={targetBand} to="/practice/reading" />
        <Tile label="Listening" value={s.listening.estimate} count={s.listening.points.length} unit="part" target={targetBand} to="/practice/listening" />
        <Tile label="Speaking" value={s.speaking.estimate} count={s.speaking.points.length} unit="test" target={targetBand} to="/practice/speaking" />
        <Tile label="Mock test" value={s.mock.points.length ? s.mock.points[s.mock.points.length - 1].v : null} count={s.mock.points.length} unit="mock" target={targetBand} to="/practice/mock" />
        <Link to="/vocabulary" className="flex flex-col gap-1 rounded-2xl border border-line p-3 hover:border-brand">
          <p className="text-xs font-semibold text-muted">Words due</p>
          <p className="text-[28px] leading-none font-bold tabular-nums">{due ?? '–'}</p>
          <p className="text-xs text-muted">to review</p>
        </Link>
      </section>
      <p className="-mt-3 text-xs text-muted">Estimates are the average of your last three results, to the nearest half band. Practice estimates, not official scores.</p>
      <Link to="/progress/costs" className="flex items-center justify-between rounded-xl border border-line px-3 py-2.5 text-sm hover:border-brand">
        <span>AI cost this month: <b className="tabular-nums">{spent === null ? '–' : rupiah(spent)}</b></span>
        <span className="font-semibold text-brand">Details →</span>
      </Link>

      {live.length === 0 ? (
        <section className="rounded-2xl bg-mint p-5 text-sm text-brand-dark">
          Nothing to chart yet. Finish a <Link to="/practice/writing" className="font-semibold underline">Writing essay</Link>, a{' '}
          <Link to="/practice/reading" className="font-semibold underline">Reading set</Link>, a{' '}
          <Link to="/practice/listening" className="font-semibold underline">Listening part</Link> or a{' '}
          <Link to="/practice/speaking" className="font-semibold underline">Speaking test</Link> and your bands will appear here.
        </section>
      ) : (
        <section className="flex flex-col gap-3 rounded-2xl border border-line p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold">{live.length === 1 ? `${live[0].name} band over time` : 'Band over time'}</h2>
            <Legend items={live} />
          </div>
          <BandLineChart series={live} target={targetBand} />
          <details className="text-sm">
            <summary className="cursor-pointer text-[13px] font-semibold text-brand">Show as a table</summary>
            <table className="mt-2 w-full text-left text-[13px]">
              <thead><tr className="text-muted"><th className="py-1 font-medium">Date</th><th className="font-medium">Section</th><th className="text-right font-medium">Band</th></tr></thead>
              <tbody>
                {live.flatMap((x) => x.points.map((p) => ({ ...p, name: x.name }))).sort((a, b) => b.t - a.t).map((p) => (
                  <tr key={`${p.name}-${p.t}`} className="border-t border-line">
                    <td className="py-1">{new Date(p.t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</td>
                    <td>{p.name}</td>
                    <td className="text-right tabular-nums">{p.v.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </section>
      )}

      {(s.readingTypes.length > 0 || s.writingCriteria.length > 0) && (
        <section className="flex flex-col gap-4">
          <h2 className="text-base font-semibold">Where to focus</h2>
          {(s.weakType || s.weakCriterion) && (
            <div className="flex flex-col gap-1 rounded-2xl bg-mint p-4 text-sm text-brand-dark">
              {s.weakType && (
                <p>
                  Reading: <b>{s.weakType.label}</b> is your weakest question type ({Math.round((s.weakType.correct / s.weakType.total) * 100)}% correct).{' '}
                  <Link to={`/practice/reading?focus=${s.weakType.focus}`} className="font-semibold underline">Practise it</Link>
                </p>
              )}
              {s.weakCriterion && (
                <p>
                  Writing: <b>{s.weakCriterion.label}</b> is your lowest criterion (average {s.weakCriterion.avg.toFixed(1)}). The feedback on your essays says how to raise it.
                </p>
              )}
            </div>
          )}

          {s.readingTypes.length > 0 && (
            <div className="flex flex-col gap-3 rounded-2xl border border-line p-4">
              <h3 className="text-sm font-semibold">Reading: correct answers by question type</h3>
              <BarList
                max={100}
                rows={s.readingTypes.map((t) => ({
                  label: t.label,
                  value: (t.correct / t.total) * 100,
                  text: `${Math.round((t.correct / t.total) * 100)}%`,
                  detail: `${t.correct} of ${t.total} correct`,
                  note: s.weakType?.kind === t.kind ? 'Weakest' : undefined,
                }))}
              />
            </div>
          )}

          {s.writingCriteria.length > 0 && (
            <div className="flex flex-col gap-3 rounded-2xl border border-line p-4">
              <h3 className="text-sm font-semibold">Writing: average band per criterion, last {Math.max(...s.writingCriteria.map((c) => c.n))} essays</h3>
              <BarList
                max={9}
                rows={s.writingCriteria.map((c) => ({
                  label: c.label,
                  value: c.avg,
                  text: c.avg.toFixed(1),
                  detail: `Average of ${c.n} essay${c.n === 1 ? '' : 's'}`,
                  note: s.weakCriterion?.key === c.key && s.writingCriteria.length > 1 ? 'Lowest' : undefined,
                }))}
              />
            </div>
          )}
        </section>
      )}
    </div>
  )
}

function Tile({ label, value, count, unit, target, to }: { label: string; value: number | null; count: number; unit: string; target: number | null; to: string }) {
  return (
    <Link to={to} className="flex flex-col gap-1 rounded-2xl border border-line p-3 hover:border-brand">
      <p className="text-xs font-semibold text-muted">{label}</p>
      <p className="text-[28px] leading-none font-bold tabular-nums">{value !== null ? value.toFixed(1) : '–'}</p>
      <p className="text-xs text-muted">
        {count === 0 ? `no ${unit}s yet` : `${count} ${unit}${count === 1 ? '' : 's'}`}
        {value !== null && target !== null ? (value >= target ? ' · at target' : ` · ${(target - value).toFixed(1)} to go`) : ''}
      </p>
    </Link>
  )
}
