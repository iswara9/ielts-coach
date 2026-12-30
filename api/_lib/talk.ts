// Talk: everyday role-plays. Claude plays the other person (barista, shop assistant…), one short turn at a time,
// and may add a tip on how the learner could have said their last line more naturally.
import { z } from 'zod'
import { SCENARIOS, type ScenarioId } from './scenarios.js'
import { callTool, tool } from './toolcall.js'
import type { Meter } from './usage.js'

export { SCENARIOS, type ScenarioId }

export type Turn = { role: 'them' | 'you'; text: string }

const TurnSchema = z.object({
  reply: z.string().describe('What your character says next: natural spoken English, one to three short sentences, ending so the learner has something to answer.'),
  tip: z.string().describe("If the learner's last line had a real grammar mistake or sounded unnatural, a short tip with a better way to say it, in the requested language. Empty string if it was fine."),
  better: z.string().describe("A more natural version of the learner's last line in English, or an empty string if it was fine."),
  finished: z.boolean().describe('True only when the conversation has reached a natural end (goodbye).'),
})
export type TurnResult = z.infer<typeof TurnSchema>
const TURN_TOOL = tool('say', 'Say your next line. Call it once.', TurnSchema)

export async function nextTurn(req: { scenario: ScenarioId; history: Turn[]; explainLang: 'en' | 'id' }, deadline: number, meter?: Meter) {
  const s = SCENARIOS[req.scenario]
  const system = `You are role-playing to help an English learner (IELTS band 5.5–7) practise everyday conversation.
You are ${s.them}. The learner is ${s.you}.
Stay in character and keep it realistic for the UK: short, natural, friendly spoken turns, the kind of thing a real person says, with everyday phrases worth learning. Ask one thing at a time. Keep the conversation moving towards a natural conclusion within about 8–12 turns, then say goodbye. If you mention prices, use simple ones and check that any total adds up.
The learner's lines come from speech recognition, so ignore missing punctuation and capital letters, and small recognition slips that are clearly not their mistake.
Tips: only for a real mistake or something clearly unnatural, written in ${req.explainLang === 'id' ? 'Bahasa Indonesia' : 'English'}; most turns need none.
Answer by calling the say tool once.`
  const transcript = req.history.map((t) => `${t.role === 'them' ? 'You' : 'Learner'}: ${t.text}`).join('\n')
  const r = await callTool({
    feature: 'talk',
    meter,
    system,
    prompt: `Conversation so far:\n${transcript}\n\nSay your next line.`,
    tool: TURN_TOOL,
    schema: TurnSchema,
    check: (v) => (v.reply.trim() ? [] : ['The reply is empty.']),
    deadline,
    maxTokens: 4000,
  })
  return { turn: r.value, model: r.model, usage: r.usage }
}
