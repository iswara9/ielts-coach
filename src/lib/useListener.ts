import { useEffect, useMemo, useRef, useState } from 'react'
import { browserRecognition, Listener, recognitionSupported, type Spoken } from './recognition'

/** Speech-to-text for a component: live text while speaking, the full result on stop. */
export function useListener() {
  const [listening, setListening] = useState(false)
  const [live, setLive] = useState({ final: '', interim: '' })
  const [error, setError] = useState<string | null>(null)
  const ref = useRef<Listener | null>(null)
  const supported = recognitionSupported()

  useEffect(() => {
    if (!supported) return
    const l = new Listener({
      make: browserRecognition,
      onUpdate: setLive,
      onError: (m) => {
        setError(m)
        setListening(false)
      },
    })
    ref.current = l
    return () => l.cancel()
  }, [supported])

  const controls = useMemo(
    () => ({
      start: () => {
        setError(null)
        setLive({ final: '', interim: '' })
        ref.current?.start()
        setListening(true)
      },
      stop: async (): Promise<Spoken> => {
        setListening(false)
        return ref.current ? ref.current.stop() : { text: '', seconds: 0, words: 0, longPauses: 0 }
      },
      cancel: () => {
        ref.current?.cancel()
        setListening(false)
        setLive({ final: '', interim: '' })
      },
    }),
    [],
  )
  return { supported, listening, live, error, ...controls }
}
