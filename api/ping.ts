// Vercel serverless function: GET /api/ping
// Confirms the server runs and the AI key is set, without ever sending the key itself.
export function GET() {
  return Response.json({
    ok: true,
    aiKeyConfigured: Boolean(process.env.ANTHROPIC_API_KEY),
  })
}
