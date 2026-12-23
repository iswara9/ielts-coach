import { createContext, useContext, useState, type ReactNode } from 'react'

export type Exam = 'IELTS' | 'TOEFL'
export type ExplainLang = 'en' | 'id'

type Settings = {
  exam: Exam
  explainLang: ExplainLang
  dailyMinutes: number
}

const DEFAULTS: Settings = { exam: 'IELTS', explainLang: 'en', dailyMinutes: 20 }
const STORAGE_KEY = 'ielts-coach-settings'

function load(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : DEFAULTS
  } catch {
    return DEFAULTS
  }
}

type SettingsState = Settings & { update: (patch: Partial<Settings>) => void }

const SettingsContext = createContext<SettingsState | null>(null)

// Phase 1 keeps settings on the device. Phase 2 also saves them to the
// `profiles` table so the laptop and phone share them.
export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(load)

  function update(patch: Partial<Settings>) {
    setSettings((prev) => {
      const next = { ...prev, ...patch }
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      } catch {
        /* storage can be unavailable in private mode; settings still apply for this visit */
      }
      return next
    })
  }

  return (
    <SettingsContext.Provider value={{ ...settings, update }}>{children}</SettingsContext.Provider>
  )
}

export function useSettings() {
  const ctx = useContext(SettingsContext)
  if (!ctx) throw new Error('useSettings must be used inside SettingsProvider')
  return ctx
}

/** Pick the explanation in the language chosen in Settings. The UI itself stays English. */
export function useExplain() {
  const { explainLang } = useSettings()
  return (text: { en: string; id: string }) => (explainLang === 'id' ? text.id : text.en)
}
