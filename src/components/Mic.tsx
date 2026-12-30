/** The big round speak button: tap to start, tap again to stop. */
export function MicButton({ listening, disabled, onStart, onStop, label }: { listening: boolean; disabled?: boolean; onStart: () => void; onStop: () => void; label?: string }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={listening ? onStop : onStart}
      aria-pressed={listening}
      aria-label={listening ? 'Stop speaking' : (label ?? 'Start speaking')}
      className={`relative flex size-16 flex-none items-center justify-center rounded-full text-white shadow-md disabled:opacity-40 ${listening ? 'bg-bad' : 'bg-brand'}`}
    >
      {listening && <span className="absolute inset-0 animate-ping rounded-full bg-bad opacity-30" aria-hidden="true" />}
      {listening ? (
        <span className="size-5 rounded-sm bg-white" aria-hidden="true" />
      ) : (
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10a7 7 0 0 0 14 0M12 17v4M8 21h8" />
        </svg>
      )}
    </button>
  )
}

export function SpeechUnsupported() {
  return <p className="rounded-xl bg-[#FDECEC] p-3 text-sm text-bad">This browser cannot turn speech into text. Use Chrome (Android, Mac) or Safari.</p>
}
