// Vercel serverless function: GET /api/ping
// Proves the server runs and the AI really answers. The API key never leaves the server.
import { checkAI } from './_lib/ai.js'

export async function GET() {
  return Response.json({ ok: true, ai: await checkAI() })
}
