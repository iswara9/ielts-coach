import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchAttemptUsage, rupiah, shortModel, type Totals } from '../lib/usage'

/** One quiet line under a result: what the AI cost for this practice. Shows nothing for older ones. */
export function AttemptCost({ attemptId, attemptIds, label = 'AI cost' }: { attemptId?: string; attemptIds?: string[]; label?: string }) {
  const [t, setT] = useState<Totals | null>(null)
  const key = attemptIds ? attemptIds.join(',') : (attemptId ?? '')
  useEffect(() => {
    let active = true
    fetchAttemptUsage(key ? key.split(',') : []).then((v) => active && setT(v))
    return () => {
      active = false
    }
  }, [key])
  if (!t) return null
  return (
    <p className="text-xs text-muted">
      {label}: <b className="font-semibold text-ink tabular-nums">{rupiah(t.cost)}</b>
      {t.unpriced ? ' + unpriced model' : ''} · {t.models.map(shortModel).join(', ')} · {(t.input + t.output).toLocaleString('id-ID')} tokens
      {t.requests > t.actions ? ` · ${t.requests - t.actions} fix-up ${t.requests - t.actions === 1 ? 'retry' : 'retries'}` : ''} ·{' '}
      <Link to="/progress/costs" className="font-semibold text-brand">All costs</Link>
    </p>
  )
}
