export default function ComingSoon({ title, what, phase }: { title: string; what: string; phase: number }) {
  return (
    <div className="flex flex-col gap-3">
      <h1 className="text-[26px] font-bold">{title}</h1>
      <div className="rounded-2xl bg-mint p-5">
        <p className="text-[15px] leading-relaxed text-brand-dark">{what}</p>
        <p className="mt-2 text-sm font-semibold text-brand">Coming in phase {phase}</p>
      </div>
    </div>
  )
}
