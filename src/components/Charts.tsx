// Small charts drawn with SVG and HTML, no chart library.
// Colors: the two validated categorical slots for lines; the brand green for single-series bars.
import { useEffect, useRef, useState, type PointerEvent } from 'react'

const GRID = '#E4E7EC'
const TEXT_2 = '#5B6470'
const TEXT_1 = '#1A1D21'
const SURFACE = '#ffffff'

const fmtDate = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

function useWidth(fallback = 600) {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(fallback)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.floor(e.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, width] as const
}

export type Series = { name: string; color: string; points: { t: number; v: number }[] }

/** Bands over time: one line per section, a dashed target line, hover for exact values. */
export function BandLineChart({ series, target, height = 220 }: { series: Series[]; target: number | null; height?: number }) {
  const [ref, width] = useWidth()
  const [hover, setHover] = useState<{ s: number; i: number } | null>(null)
  const live = series.filter((s) => s.points.length > 0)
  const all = live.flatMap((s) => s.points)
  if (all.length === 0) return null

  const m = { top: 14, right: 80, bottom: 26, left: 30 }
  const w = width - m.left - m.right
  const h = height - m.top - m.bottom
  let t0 = Math.min(...all.map((p) => p.t))
  let t1 = Math.max(...all.map((p) => p.t))
  if (t1 - t0 < 86_400_000) {
    t0 -= 86_400_000
    t1 += 86_400_000
  }
  const vals = all.map((p) => p.v).concat(target ?? [])
  let lo = Math.max(0, Math.floor(Math.min(...vals) - 0.5))
  let hi = Math.min(9, Math.ceil(Math.max(...vals) + 0.5))
  if (hi - lo < 2) {
    if (hi < 9) hi = Math.min(9, lo + 2)
    if (hi - lo < 2) lo = hi - 2
  }
  const x = (t: number) => m.left + ((t - t0) / (t1 - t0)) * w
  const y = (v: number) => m.top + (1 - (v - lo) / (hi - lo)) * h
  const grid = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i)
  const ticks = t1 - t0 > 3 * 86_400_000 ? [t0, (t0 + t1) / 2, t1] : [t0, t1]

  // Labels at the right: each line's name after its last point, and the target's name at the end
  // of its line. Labels that would overlap are pushed apart vertically.
  const labels: { key: string; text: string; x: number; y: number; strong: boolean }[] = live.map((s) => {
    const p = s.points[s.points.length - 1]
    return { key: s.name, text: s.name, x: x(p.t) + 9, y: y(p.v) + 4, strong: true }
  })
  const showTarget = target !== null && target >= lo && target <= hi
  if (showTarget) labels.push({ key: 'target', text: `Target ${target!.toFixed(1)}`, x: m.left + w + 8, y: y(target!) + 4, strong: false })
  labels.sort((a, b) => a.y - b.y)
  for (let i = 1; i < labels.length; i++) {
    for (let j = 0; j < i; j++) {
      const a = labels[j]
      const b = labels[i]
      if (Math.abs(a.x - b.x) < 80 && b.y - a.y < 14) b.y = a.y + 14
    }
  }
  const overflow = Math.max(0, ...labels.map((l) => l.y - (height - m.bottom + 4)))
  if (overflow > 0) for (const l of labels) l.y -= overflow

  function onMove(e: PointerEvent<SVGRectElement>) {
    const box = e.currentTarget.ownerSVGElement!.getBoundingClientRect()
    const px = e.clientX - box.left
    const py = e.clientY - box.top
    let best: { s: number; i: number; d: number } | null = null
    live.forEach((s, si) =>
      s.points.forEach((p, i) => {
        const d = (x(p.t) - px) ** 2 + ((y(p.v) - py) / 3) ** 2 // favour the nearest date
        if (!best || d < best.d) best = { s: si, i, d }
      }),
    )
    setHover(best ? { s: (best as { s: number }).s, i: (best as { i: number }).i } : null)
  }

  const hp = hover ? live[hover.s]?.points[hover.i] : undefined
  return (
    <div ref={ref} className="relative">
      <svg width={width} height={height} role="img" aria-label={`Band over time: ${live.map((s) => `${s.name} latest ${s.points[s.points.length - 1].v.toFixed(1)}`).join(', ')}`}>
        {grid.map((g) => (
          <g key={g}>
            <line x1={m.left} x2={m.left + w} y1={y(g)} y2={y(g)} stroke={GRID} strokeWidth={1} />
            <text x={m.left - 8} y={y(g) + 4} textAnchor="end" fontSize={11} fill={TEXT_2}>{g}</text>
          </g>
        ))}
        {ticks.map((t, i) => (
          <text key={t} x={x(t)} y={height - 6} textAnchor={i === 0 ? 'start' : i === ticks.length - 1 ? 'end' : 'middle'} fontSize={11} fill={TEXT_2}>{fmtDate(t)}</text>
        ))}
        {showTarget && <line x1={m.left} x2={m.left + w} y1={y(target!)} y2={y(target!)} stroke={TEXT_2} strokeWidth={1.5} strokeDasharray="6 4" />}
        {hp && <line x1={x(hp.t)} x2={x(hp.t)} y1={m.top} y2={m.top + h} stroke={GRID} strokeWidth={1} />}
        {live.map((s) => (
          <g key={s.name}>
            <polyline points={s.points.map((p) => `${x(p.t)},${y(p.v)}`).join(' ')} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {s.points.map((p, i) => (
              <circle key={i} cx={x(p.t)} cy={y(p.v)} r={hp === p ? 5.5 : 4} fill={s.color} stroke={SURFACE} strokeWidth={2} />
            ))}
          </g>
        ))}
        {labels.map((l) => (
          <text key={l.key} x={l.x} y={l.y} fontSize={l.strong ? 12 : 11} fontWeight={l.strong ? 600 : 400} fill={l.strong ? TEXT_1 : TEXT_2}>{l.text}</text>
        ))}
        <rect x={m.left} y={0} width={w + 8} height={height} fill="transparent" onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)} />
      </svg>
      {hp && hover && (
        <div
          role="tooltip"
          className="pointer-events-none absolute z-10 rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs shadow-md"
          style={{ left: Math.min(Math.max(x(hp.t) - 60, 0), width - 130), top: Math.max(0, y(hp.v) - 54) }}
        >
          <p className="text-muted">{fmtDate(hp.t)}</p>
          <p className="flex items-center gap-1.5 font-semibold text-ink">
            <span className="inline-block h-0.5 w-3 rounded" style={{ background: live[hover.s].color }} />
            {live[hover.s].name} · band {hp.v.toFixed(1)}
          </p>
        </div>
      )}
    </div>
  )
}

export function Legend({ items }: { items: { name: string; color: string }[] }) {
  if (items.length < 2) return null
  return (
    <ul className="flex flex-wrap gap-4 text-xs text-ink">
      {items.map((i) => (
        <li key={i.name} className="flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 rounded" style={{ background: i.color }} aria-hidden="true" />
          {i.name}
        </li>
      ))}
    </ul>
  )
}

/** Horizontal bars for one measure, value at the tip. */
export function BarList({ rows, max }: { rows: { label: string; value: number; text: string; detail: string; note?: string }[]; max: number }) {
  const [hover, setHover] = useState<number | null>(null)
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((r, i) => (
        <li key={r.label} className="relative" onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} onPointerDown={() => setHover(i)}>
          <p className="flex justify-between text-sm">
            <span>{r.label}</span>
            {r.note && <span className="text-xs font-semibold text-brand">{r.note}</span>}
          </p>
          <div className="mt-1 flex items-center gap-2">
            <div className="h-3 flex-none" style={{ width: `calc((100% - 3.5rem) * ${Math.max(0.01, Math.min(1, r.value / max))})`, background: '#0B5B48', borderRadius: '0 4px 4px 0' }} />
            <span className="text-sm font-semibold tabular-nums">{r.text}</span>
          </div>
          {hover === i && (
            <div role="tooltip" className="pointer-events-none absolute right-0 -top-8 z-10 rounded-lg border border-line bg-white px-2.5 py-1 text-xs text-ink shadow-md">
              {r.detail}
            </div>
          )}
        </li>
      ))}
    </ul>
  )
}
