// One Claude request answered through a tool call, with the answer checked before use.
// OCTA drops `output_config`, so tools (which it passes through) carry structured answers.
import type Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import type { z } from 'zod'
import { getAI } from './ai.js'
import { promptTokens, type Feature, type Meter } from './usage.js'

/** A failure with a message that is safe to show the learner. */
export class ToolError extends Error {}

export function tool(name: string, description: string, schema: z.ZodType): Anthropic.Tool {
  return {
    name,
    description,
    input_schema: zodOutputFormat(schema as never).schema as Anthropic.Tool.InputSchema,
    strict: true,
    eager_input_streaming: true,
  }
}

/**
 * One request with a tool; if the answer fails `check`, Claude is told what to fix and tries again,
 * while there is time for another answer.
 */
export async function callTool<T>(opts: {
  /** Picks the model (see getAI). */
  feature: Feature
  /** Counts every request's tokens, failed ones included. */
  meter?: Meter
  system: string
  prompt: string
  tool: Anthropic.Tool
  schema: z.ZodType<T>
  check: (value: T) => string[]
  deadline: number
  maxTokens: number
  /** Time a retry needs to be worth starting (default 40 s). */
  retryMinMs?: number
}): Promise<{ value: T; model: string; usage: { input: number; output: number } }> {
  const ai = getAI(opts.feature)
  if (!ai) throw new ToolError('No AI key set on the server.')
  const messages: Anthropic.MessageParam[] = [{ role: 'user', content: opts.prompt }]
  const usage = { input: 0, output: 0 }
  let last = ''
  for (let attempt = 1; attempt <= 3; attempt++) {
    const timeLeft = opts.deadline - Date.now()
    if (timeLeft < (attempt === 1 ? 20_000 : (opts.retryMinMs ?? 40_000))) break
    const message = await ai.client.messages
      .stream(
        { model: ai.model, max_tokens: opts.maxTokens, system: opts.system, tools: [opts.tool], tool_choice: { type: 'auto' }, messages },
        { timeout: timeLeft, maxRetries: 0 },
      )
      .finalMessage()
    usage.input += promptTokens(message.usage)
    usage.output += message.usage.output_tokens
    opts.meter?.add(ai.model, message.usage)
    if (message.stop_reason === 'refusal') throw new ToolError('The AI declined this request.')
    const call = message.content.find((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use' && b.name === opts.tool.name)
    if (!call) {
      last = `no ${opts.tool.name} call (stop: ${message.stop_reason})`
      messages.push({ role: 'assistant', content: message.content }, { role: 'user', content: `Please answer by calling ${opts.tool.name}.` })
      continue
    }
    const parsed = opts.schema.safeParse(call.input)
    const problems = parsed.success ? opts.check(parsed.data) : parsed.error.issues.slice(0, 8).map((i) => `${i.path.join('.')}: ${i.message}`)
    if (parsed.success && problems.length === 0) return { value: parsed.data, model: ai.model, usage }
    last = problems.join(' ')
    console.warn(`${opts.tool.name} attempt ${attempt}: ${last}`)
    messages.push(
      { role: 'assistant', content: message.content },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: call.id, is_error: true, content: `Not accepted yet. Fix these and call ${opts.tool.name} again with the complete answer:\n- ${problems.join('\n- ')}` }] },
    )
  }
  throw new ToolError(`The AI's answer did not pass the checks this time (${last.slice(0, 160) || 'out of time'}). Please try again.`)
}
