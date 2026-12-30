// Reads a listening script aloud with the device's own voices (the Web Speech API): free, no key.
// The script is spoken one line at a time, so each speaker gets their own voice and playback
// can pause and resume on a line. Written against small interfaces so it can be tested without a browser.

export type VoiceLike = { name: string; lang: string; default?: boolean }
export type Accent = 'british' | 'australian' | 'american' | 'canadian' | 'irish' | 'new_zealand'
export type SpeakerInfo = { id: string; gender: 'female' | 'male'; accent: Accent }
export type VoicePick = { voice: VoiceLike | null; pitch: number; lang: string }

const ACCENT_LANG: Record<Accent, string> = { british: 'en-GB', australian: 'en-AU', american: 'en-US', canadian: 'en-CA', irish: 'en-IE', new_zealand: 'en-NZ' }
// Novelty voices that ship with macOS: never used for a test.
const NOVELTY = /\b(albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|hysterical|jester|junior|organ|pipe organ|princess|ralph|kathy|superstar|trinoids|whisper|wobble|zarvox|fred)\b/i
const FEMALE = /female|woman|samantha|karen|moira|tessa|serena|kate|susan|fiona|victoria|allison|ava|zoe|catherine|libby|sonia|natasha|hazel|martha|nicky|veena|shelley|sandy|flo|grandma|joanna|amy|emma|olivia|aria|jenny|clara/i
const MALE = /\bmale|daniel|oliver|arthur|alex|tom|rishi|lee|gordon|aaron|ryan|george|guy|william|james|eddy|reed|rocko|grandpa|brian|matthew|thomas|liam|noah/i

const langOf = (v: VoiceLike) => v.lang.replace('_', '-')
const genderOf = (v: VoiceLike): 'female' | 'male' | null => (FEMALE.test(v.name) ? 'female' : MALE.test(v.name) ? 'male' : null)

export function englishVoices(voices: VoiceLike[]): VoiceLike[] {
  return voices.filter((v) => /^en([-_]|$)/i.test(v.lang) && !NOVELTY.test(v.name))
}

/** A voice per speaker: matching accent and gender where possible, a different voice each, or else a different pitch. */
export function assignVoices(speakers: SpeakerInfo[], voices: VoiceLike[]): Record<string, VoicePick> {
  const english = englishVoices(voices)
  const used = new Map<string, number>()
  const picks: Record<string, VoicePick> = {}
  for (const s of speakers) {
    const lang = ACCENT_LANG[s.accent] ?? 'en-GB'
    let best: VoiceLike | null = null
    let bestScore = -Infinity
    for (const v of english) {
      const l = langOf(v)
      let score = l.toLowerCase() === lang.toLowerCase() ? 4 : l.startsWith('en-GB') || l.startsWith('en-AU') ? 1.5 : 0
      const g = genderOf(v)
      if (g === s.gender) score += 2
      else if (g) score -= 2
      score -= (used.get(v.name) ?? 0) * 5
      if (score > bestScore) {
        bestScore = score
        best = v
      }
    }
    const reuse = best ? (used.get(best.name) ?? 0) : speakers.indexOf(s)
    if (best) used.set(best.name, (used.get(best.name) ?? 0) + 1)
    // Same voice as someone else (or no voice list at all): tell them apart by pitch.
    const base = s.gender === 'female' ? 1.1 : 0.9
    const pitch = reuse === 0 ? 1 : s.gender === 'female' ? base + 0.15 * reuse : base - 0.12 * reuse
    picks[s.id] = { voice: best, pitch: Math.min(1.6, Math.max(0.6, pitch)), lang: best ? langOf(best) : lang }
  }
  return picks
}

// ---- Player ----

export type UtteranceLike = {
  text: string
  voice: unknown
  lang: string
  pitch: number
  rate: number
  onend: (() => void) | null
  onerror: ((e: { error?: string }) => void) | null
}
export type SynthLike = { speak(u: UtteranceLike): void; cancel(): void; readonly speaking: boolean }
export type PlayLine = { text: string; pick: VoicePick; speaker: string }
export type PlayerState = { status: 'idle' | 'playing' | 'paused' | 'ended'; index: number }

export class ScriptPlayer {
  state: PlayerState = { status: 'idle', index: 0 }
  rate = 1
  private token = 0
  private timers: ReturnType<typeof setTimeout>[] = []

  private lines: PlayLine[]
  private synth: SynthLike
  private makeUtterance: (text: string) => UtteranceLike
  private onChange: (s: PlayerState) => void
  private gapMs: { same: number; change: number }

  constructor(
    lines: PlayLine[],
    synth: SynthLike,
    makeUtterance: (text: string) => UtteranceLike,
    onChange: (s: PlayerState) => void = () => {},
    gapMs = { same: 250, change: 500 },
  ) {
    this.lines = lines
    this.synth = synth
    this.makeUtterance = makeUtterance
    this.onChange = onChange
    this.gapMs = gapMs
  }

  private set(s: PlayerState) {
    this.state = s
    this.onChange(s)
  }
  private clearTimers() {
    this.timers.forEach(clearTimeout)
    this.timers = []
  }

  /** Plays from a line (default: where it stopped) to the end. */
  play(from = this.state.status === 'ended' ? 0 : this.state.index) {
    this.stopSpeech()
    if (from >= this.lines.length) return this.set({ status: 'ended', index: this.lines.length })
    this.set({ status: 'playing', index: from })
    this.speak(from, ++this.token, true)
  }

  /** Stops on the current line; play() starts that line again. */
  pause() {
    if (this.state.status !== 'playing') return
    this.stopSpeech()
    this.set({ status: 'paused', index: this.state.index })
  }

  stop() {
    this.stopSpeech()
    this.set({ status: 'idle', index: 0 })
  }

  /** Speaks one line on its own (for the transcript), then stops. */
  sayOne(index: number) {
    this.stopSpeech()
    this.set({ status: 'paused', index })
    this.speak(index, ++this.token, false)
  }

  private stopSpeech() {
    this.token++
    this.clearTimers()
    this.synth.cancel()
  }

  private speak(i: number, token: number, continueAfter: boolean) {
    const line = this.lines[i]
    const u = this.makeUtterance(line.text)
    u.voice = line.pick.voice
    u.lang = line.pick.lang
    u.pitch = line.pick.pitch
    u.rate = this.rate
    let finished = false
    const done = () => {
      if (finished || token !== this.token) return
      finished = true
      this.clearTimers()
      if (!continueAfter) return this.set({ status: 'paused', index: i })
      const next = i + 1
      if (next >= this.lines.length) return this.set({ status: 'ended', index: this.lines.length })
      this.set({ status: 'playing', index: next })
      const gap = this.lines[next].speaker === line.speaker ? this.gapMs.same : this.gapMs.change
      this.timers.push(setTimeout(() => token === this.token && this.speak(next, token, true), gap))
    }
    u.onend = done
    u.onerror = (e) => {
      if (e.error === 'interrupted' || e.error === 'canceled') return // our own cancel()
      done()
    }
    // Some Android browsers never fire "end": move on once the line has clearly finished.
    const words = line.text.split(/\s+/).length
    const expectedMs = (words / (2.6 * this.rate)) * 1000
    const watchdog = () => {
      if (token !== this.token || finished) return
      if (this.synth.speaking) this.timers.push(setTimeout(watchdog, 1000))
      else done()
    }
    this.timers.push(setTimeout(watchdog, expectedMs * 1.5 + 2000))
    this.synth.speak(u)
  }
}
