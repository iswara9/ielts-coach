// Talk role-plays: turns go through /api/talk; conversations are stored in `attempts` (section "talk").
import { SCENARIOS, type ScenarioId } from '../../api/_lib/scenarios'
import { accessToken } from './attempts'
import { supabase } from './supabase'

export { SCENARIOS, type ScenarioId }
export const isScenario = (v: string | undefined): v is ScenarioId => !!v && v in SCENARIOS
export type TalkTurn = { role: 'them' | 'you'; text: string; tip?: string; better?: string }

export async function sendTurn(input: { id: string | null; scenario: ScenarioId; turns: TalkTurn[]; explainLang: 'en' | 'id' }): Promise<{ id: string; turns: TalkTurn[]; finished: boolean } | { error: string; id?: string }> {
  const token = await accessToken()
  if (!token) return { error: 'Sign in to use role-plays.' }
  try {
    const res = await fetch('/api/talk', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(input) })
    const body = await res.json().catch(() => ({}))
    if (res.ok && typeof body.id === 'string') return body
    return { error: typeof body.error === 'string' ? body.error : `The server answered HTTP ${res.status}.`, id: body.id }
  } catch {
    return { error: 'The connection dropped. Try saying it again.' }
  }
}

export async function endConversation(id: string): Promise<void> {
  await supabase?.from('attempts').update({ status: 'done' }).eq('id', id)
}

export type Conversation = { id: string; created_at: string; scenario: ScenarioId; turns: TalkTurn[] }

export async function listConversations(): Promise<Conversation[]> {
  if (!supabase) return []
  const { data, error } = await supabase.from('attempts').select('id, created_at, scenario:prompt->>scenario, turns:answer->turns').eq('section', 'talk').order('created_at', { ascending: false }).limit(15)
  if (error) throw new Error(error.message)
  return (data ?? []) as Conversation[]
}
