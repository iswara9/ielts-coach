// Turns the learner's speech into text with the browser's speech recognition (Chrome, Safari).
// Recognition stops by itself after a silence, so a session restarts it until the learner presses Stop,
// keeping every final piece. Written against a small interface so it can be tested without a browser.

export type AlternativeLike = { transcript: string; confidence: number }
export type ResultLike = { isFinal: boolean; length: number; [i: number]: AlternativeLike }
export type ResultEventLike = { resultIndex: number; results: { length: number; [i: number]: ResultLike } }
export type RecognitionLike = {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  start(): void
  stop(): void
  abort(): void
  onresult: ((e: ResultEventLike) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
}

export type Spoken = { text: string; seconds: number; words: number; longPauses: number }

export function recognitionSupported(): boolean {
  return typeof window !== 'undefined' && ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window)
}
export function browserRecognition(): RecognitionLike {
  const w = window as unknown as Record<string, new () => RecognitionLike>
  return new (w.SpeechRecognition ?? w.webkitSpeechRecognition)()
}

/** What a recognition error means for the learner, or null when it is harmless. */
export function describeRecognitionError(code: string): string | null {
  if (code === 'no-speech' || code === 'aborted') return null
  if (code === 'not-allowed' || code === 'service-not-allowed') return 'The microphone is blocked. Allow microphone access for this site in the browser settings, then try again.'
  if (code === 'audio-capture') return 'No microphone was found.'
  if (code === 'network') return 'Speech recognition needs an internet connection.'
  if (code === 'language-not-supported') return 'This device cannot recognise English speech.'
  return `Speech recognition stopped (${code}).`
}

const wordCount = (s: string) => s.trim().split(/\s+/).filter(Boolean).length
const LONG_PAUSE_MS = 3000

export class Listener {
  private make: () => RecognitionLike
  private onUpdate: (u: { final: string; interim: string }) => void
  private onError: (message: string) => void
  private now: () => number
  private rec: RecognitionLike | null = null
  private active = false
  private parts: string[] = []
  private interim = ''
  private startedAt = 0
  private lastHeard = 0
  private longPauses = 0
  private finish: ((s: Spoken) => void) | null = null
  lang = 'en-GB'

  constructor(opts: {
    make: () => RecognitionLike
    onUpdate?: (u: { final: string; interim: string }) => void
    onError?: (message: string) => void
    now?: () => number
  }) {
    this.make = opts.make
    this.onUpdate = opts.onUpdate ?? (() => {})
    this.onError = opts.onError ?? (() => {})
    this.now = opts.now ?? Date.now
  }

  get listening() {
    return this.active
  }

  start() {
    if (this.active) return
    this.active = true
    this.parts = []
    this.interim = ''
    this.longPauses = 0
    this.startedAt = this.now()
    this.lastHeard = 0
    this.session()
  }

  /** Stops listening; resolves with everything heard once the browser has delivered the last words. */
  stop(): Promise<Spoken> {
    return new Promise((resolve) => {
      if (!this.active) return resolve(this.result())
      this.active = false
      this.finish = resolve
      try {
        this.rec?.stop()
      } catch {
        this.done()
      }
      setTimeout(() => this.done(), 1500) // in case "end" never comes
    })
  }

  /** Stops at once and forgets everything. */
  cancel() {
    this.active = false
    this.finish = null
    try {
      this.rec?.abort()
    } catch {
      /* already stopped */
    }
  }

  private result(): Spoken {
    const text = [...this.parts, this.interim].join(' ').replace(/\s+/g, ' ').trim()
    return { text, seconds: Math.round((this.now() - this.startedAt) / 1000), words: wordCount(text), longPauses: this.longPauses }
  }

  private done() {
    const f = this.finish
    this.finish = null
    f?.(this.result())
  }

  private session() {
    const rec = this.make()
    this.rec = rec
    rec.lang = this.lang
    rec.continuous = false // one utterance per session: avoids Android's repeated results; we restart instead
    rec.interimResults = true
    rec.maxAlternatives = 1
    rec.onresult = (e) => {
      const t = this.now()
      if (this.lastHeard && t - this.lastHeard > LONG_PAUSE_MS) this.longPauses++
      this.lastHeard = t
      let interim = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]
        const text = r[0]?.transcript.trim() ?? ''
        if (!text) continue
        if (r.isFinal) this.parts.push(text)
        else interim += ` ${text}`
      }
      this.interim = interim.trim()
      this.onUpdate({ final: this.parts.join(' '), interim: this.interim })
    }
    rec.onerror = (e) => {
      const message = describeRecognitionError(e.error)
      if (message) {
        this.active = false
        this.onError(message)
      }
    }
    rec.onend = () => {
      if (this.interim) {
        this.parts.push(this.interim) // some browsers end without marking the last words final
        this.interim = ''
      }
      if (this.active) setTimeout(() => this.active && this.session(), 80)
      else this.done()
    }
    try {
      rec.start()
    } catch {
      this.active = false
      this.onError('Speech recognition could not start. Try again.')
    }
  }
}

/** Listens for one word or short phrase; resolves with the recognizer's guesses, best first. */
export function listenOnce(make: () => RecognitionLike, lang = 'en-GB', timeoutMs = 7000): Promise<{ guesses: string[] } | { error: string }> {
  return new Promise((resolve) => {
    const rec = make()
    let settled = false
    const settle = (v: { guesses: string[] } | { error: string }) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try {
        rec.abort()
      } catch {
        /* already stopped */
      }
      resolve(v)
    }
    const timer = setTimeout(() => settle({ guesses: [] }), timeoutMs)
    rec.lang = lang
    rec.continuous = false
    rec.interimResults = false
    rec.maxAlternatives = 5
    rec.onresult = (e) => {
      const r = e.results[e.resultIndex]
      if (!r?.isFinal) return
      const guesses: string[] = []
      for (let i = 0; i < r.length; i++) guesses.push(r[i].transcript.trim())
      settle({ guesses })
    }
    rec.onerror = (e) => settle(describeRecognitionError(e.error) ? { error: describeRecognitionError(e.error)! } : { guesses: [] })
    rec.onend = () => settle({ guesses: [] })
    try {
      rec.start()
    } catch {
      settle({ error: 'Speech recognition could not start. Try again.' })
    }
  })
}

// ---- Comparing what was said with what was expected (shadowing, drills) ----

const tokens = (s: string) =>
  s.toLowerCase().replace(/[‘’]/g, "'").replace(/[^\p{L}\p{N}' ]+/gu, ' ').split(/\s+/).filter(Boolean)

const CONTRACTIONS: [string, string][] = [
  ['i would', "i'd"], ['i am', "i'm"], ['i will', "i'll"], ['i have', "i've"], ['it is', "it's"], ['that is', "that's"], ['there is', "there's"],
  ['do not', "don't"], ['does not', "doesn't"], ['did not', "didn't"], ['can not', "can't"], ['cannot', "can't"], ['will not', "won't"],
  ['is not', "isn't"], ['are not', "aren't"], ['you are', "you're"], ['we are', "we're"], ['they are', "they're"], ['let us', "let's"],
  ['what is', "what's"], ['would not', "wouldn't"], ['could not', "couldn't"], ['should not', "shouldn't"], ['we will', "we'll"], ['you will', "you'll"],
]

/** Which words of the target sentence were heard, in order (longest common subsequence). */
export function compareWords(target: string, heard: string): { words: { text: string; ok: boolean }[]; score: number } {
  const display = target.split(/\s+/).filter(Boolean)
  const t = display.map((w) => tokens(w).join(''))
  // Recognizers often write "I'd" as "I would": count the long form as the short one the sentence uses.
  let heardText = heard.toLowerCase().replace(/[‘’]/g, "'")
  for (const [long, short] of CONTRACTIONS) if (t.includes(short)) heardText = heardText.replace(new RegExp(`\\b${long}\\b`, 'g'), short)
  const h = tokens(heardText)
  const dp = Array.from({ length: t.length + 1 }, () => new Array<number>(h.length + 1).fill(0))
  for (let i = t.length - 1; i >= 0; i--)
    for (let j = h.length - 1; j >= 0; j--) dp[i][j] = t[i] && t[i] === h[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
  const ok = new Array<boolean>(t.length).fill(false)
  let i = 0
  let j = 0
  while (i < t.length && j < h.length) {
    if (t[i] && t[i] === h[j]) {
      ok[i] = true
      i++
      j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) i++
    else j++
  }
  const counted = t.filter(Boolean).length
  const hits = ok.filter((v, k) => v && t[k]).length
  return { words: display.map((text, k) => ({ text, ok: ok[k] || !t[k] })), score: counted ? Math.round((hits / counted) * 100) : 0 }
}
