import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { BarList } from '../components/Charts'
import { useAuth } from '../lib/auth'
import { attemptLink, byFeature, FEATURE_LABELS, fetchUsage, rupiah, shortModel, totals, type UsageRow } from '../lib/usage'

type Range = 'today' | 'month' | '30d' | 'all'
const RANGES: { id: Range; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'month', label: 'This month' },
  { id: '30d', label: 'Last 30 days' },
  { id: 'all', label: 'All' },
]

function startOf(range: Range, now: Date): Date {
  if (range === 'today') return new Date(now.getFullYear(), now.getMonth(), now.getDate())
  if (range === 'month') return new Date(now.getFullYear(), now.getMonth(), 1)
  if (range === '30d') return new Date(now.getTime() - 30 * 86_400_000)
  return new Date(2000, 0, 1)
}

export default function Costs() {
  const { session } = useAuth()
  const [rows, setRows] = useState<UsageRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!session) return
    fetchUsage(startOf('all', new Date()))
      .then(setRows)
      .catch((e: Error) => setError(e.message))
  }, [session])

  if (!session) return <div className="flex flex-col gap-4"><Header /><p className="text-sm text-muted"><Link to="/sign-in" className="font-semibold text-brand underline">Sign in</Link> to see your costs.</p></div>
  if (error) return <div className="flex flex-col gap-4"><Header /><p className="rounded-xl bg-[#FDECEC] p-3 text-sm text-bad">{error}</p></div>
  if (rows === null) return <div className="flex flex-col gap-4"><Header /><p className="text-muted">Loading…</p></div>
  return <CostsView rows={rows} />
}

function Header() {
  return (
    <div className="flex flex-col gap-1">
      <Link to="/progress" className="text-sm font-semibold text-brand">← Progress</Link>
      <h1 className="text-[26px] font-bold">AI costs</h1>
      <p className="text-[15px] text-muted">What each practice cost in OCTA tokens (about Rp1 each), from the OCTA price list before promotions. Your OCTA dashboard has the exact charges.</p>
    </div>
  )
}

export function CostsView({ rows, now: nowProp }: { rows: UsageRow[]; now?: Date }) {
  const [range, setRange] = useState<Range>('month')
  const [now] = useState(() => nowProp ?? new Date())
  const shown = useMemo(() => {
    const from = startOf(range, now).getTime()
    return rows.filter((r) => Date.parse(r.created_at) >= from)
  }, [rows, range, now])
  const t = totals(shown)
  const features = byFeature(shown)
  const failed = shown.filter((r) => !r.ok)
  const failedCost = totals(failed).cost

  return (
    <div className="flex flex-col gap-5">
      <Header />
      <div role="radiogroup" aria-label="Period" className="flex flex-wrap gap-2">
        {RANGES.map((r) => (
          <button key={r.id} type="button" role="radio" aria-checked={range === r.id} onClick={() => setRange(r.id)}
            className={`h-9 rounded-full border px-3.5 text-sm font-medium ${range === r.id ? 'border-brand bg-mint text-brand-dark' : 'border-line text-muted hover:border-brand'}`}>{r.label}</button>
        ))}
      </div>

      <section className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <div className="col-span-2 rounded-2xl bg-brand p-4 text-white sm:col-span-1">
          <p className="text-xs font-semibold text-mint-strong">Spent</p>
          <p className="text-[32px] leading-tight font-bold tabular-nums">{rupiah(t.cost)}</p>
          {t.unpriced > 0 && <p className="text-xs text-mint">+ {t.unpriced} with a model not on the price list</p>}
        </div>
        <div className="rounded-2xl border border-line p-4">
          <p className="text-xs font-semibold text-muted">AI actions</p>
          <p className="text-[28px] leading-tight font-bold tabular-nums">{t.actions}</p>
          <p className="text-xs text-muted">{t.actions ? `about ${rupiah(t.cost / t.actions)} each` : 'none yet'}</p>
        </div>
        <div className="rounded-2xl border border-line p-4">
          <p className="text-xs font-semibold text-muted">Failed</p>
          <p className="text-[28px] leading-tight font-bold tabular-nums">{failed.length}</p>
          <p className="text-xs text-muted">{failed.length ? `${rupiah(failedCost)} spent with no result` : 'nothing wasted'}</p>
        </div>
      </section>

      {shown.length === 0 ? (
        <p className="rounded-2xl bg-mint p-4 text-sm text-brand-dark">No AI use in this period. Costs are recorded from the moment this page was added; practice done before that is not included.</p>
      ) : (
        <>
          <section className="flex flex-col gap-3 rounded-2xl border border-line p-4">
            <h2 className="text-base font-semibold">By practice type</h2>
            <BarList
              max={Math.max(...features.map((f) => f.cost), 1)}
              rows={features.map((f) => ({
                label: f.label,
                value: f.cost,
                text: rupiah(f.cost),
                detail: `${f.actions} × about ${rupiah(f.cost / f.actions)} · ${f.models.map(shortModel).join(', ')}`,
              }))}
            />
            <table className="text-left text-[13px]">
              <thead><tr className="text-muted"><th className="py-1 font-medium">Type</th><th className="text-right font-medium">Times</th><th className="text-right font-medium">Average</th><th className="text-right font-medium">Total</th></tr></thead>
              <tbody>
                {features.map((f) => (
                  <tr key={f.feature} className="border-t border-line">
                    <td className="py-1">{f.label}<span className="block text-[11px] text-muted">{f.models.map(shortModel).join(', ')}</span></td>
                    <td className="text-right tabular-nums">{f.actions}</td>
                    <td className="text-right tabular-nums">{rupiah(f.cost / f.actions)}</td>
                    <td className="text-right font-semibold tabular-nums">{rupiah(f.cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="text-base font-semibold">Every AI action</h2>
            <ul className="flex flex-col divide-y divide-line rounded-2xl border border-line">
              {shown.slice(0, 200).map((r) => {
                const link = attemptLink(r)
                const body = (
                  <>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{FEATURE_LABELS[r.feature] ?? r.feature}{!r.ok && <span className="ml-2 text-xs font-semibold text-bad">failed</span>}</p>
                      <p className="text-xs text-muted">
                        {new Date(r.created_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {shortModel(r.model)} · {r.input_tokens.toLocaleString('id-ID')} in / {r.output_tokens.toLocaleString('id-ID')} out
                        {r.requests > 1 ? ` · ${r.requests} requests` : ''}
                      </p>
                    </div>
                    <span className="text-sm font-semibold tabular-nums">{r.cost_idr === null ? '?' : rupiah(r.cost_idr)}</span>
                  </>
                )
                return (
                  <li key={r.id}>
                    {link ? <Link to={link} className="flex items-center gap-3 p-3 hover:bg-[#F7F8FA]">{body}</Link> : <div className="flex items-center gap-3 p-3">{body}</div>}
                  </li>
                )
              })}
            </ul>
            {shown.length > 200 && <p className="text-xs text-muted">Showing the latest 200 of {shown.length}.</p>}
          </section>
        </>
      )}
    </div>
  )
}
