import { useEffect, useState } from 'react'
import type { UtteranceLike, VoiceLike } from './speech'

export const speechSupported = () => typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window

/** The device's voices. Browsers load them late, so this updates when they arrive. */
export function useVoices(): { supported: boolean; voices: VoiceLike[]; ready: boolean } {
  const [voices, setVoices] = useState<VoiceLike[]>([])
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (!speechSupported()) return
    const synth = window.speechSynthesis
    const load = () => {
      const list = synth.getVoices()
      if (list.length) {
        setVoices(list)
        setReady(true)
      }
    }
    load()
    synth.addEventListener('voiceschanged', load)
    const t = window.setTimeout(() => setReady(true), 1500) // some devices never send the event
    return () => {
      synth.removeEventListener('voiceschanged', load)
      window.clearTimeout(t)
    }
  }, [])
  return { supported: speechSupported(), voices, ready }
}

export function makeUtterance(text: string): UtteranceLike {
  return new SpeechSynthesisUtterance(text) as unknown as UtteranceLike
}

export function browserSynth() {
  return window.speechSynthesis as unknown as { speak(u: UtteranceLike): void; cancel(): void; readonly speaking: boolean }
}

/** Speaks one piece of text and resolves when it has finished (or after a safety timeout). */
export function speakText(text: string, pick: { voice: unknown; lang: string; pitch: number }, rate = 1): Promise<void> {
  return new Promise((resolve) => {
    if (!speechSupported()) return resolve()
    const synth = browserSynth()
    synth.cancel()
    const u = makeUtterance(text)
    u.voice = pick.voice
    u.lang = pick.lang
    u.pitch = pick.pitch
    u.rate = rate
    let done = false
    const finish = () => {
      if (done) return
      done = true
      resolve()
    }
    u.onend = finish
    u.onerror = finish
    setTimeout(finish, (text.split(/\s+/).length / (2.4 * rate)) * 1000 + 4000)
    synth.speak(u)
  })
}
