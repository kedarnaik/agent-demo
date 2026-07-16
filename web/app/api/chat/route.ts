import OpenAI from "openai";
import { runAgentTurn, type ChatMessage } from "@/lib/agent";

const MAX_HISTORY_MESSAGES = 60;

export async function POST(req: Request) {
  // Vercel env var is intentionally named "travel_agent" rather than the
  // conventional OPENAI_API_KEY — set that way in the project dashboard.
  const apiKey = process.env.travel_agent;
  if (!apiKey) {
    return Response.json({ error: "Server is missing the 'travel_agent' env var (OpenAI API key)." }, { status: 500 });
  }

  let body: { messages?: ChatMessage[] };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return Response.json({ error: "`messages` must be a non-empty array." }, { status: 400 });
  }

  const history = body.messages.slice(-MAX_HISTORY_MESSAGES);
  const client = new OpenAI({ apiKey });
  const model = process.env.OPENAI_MODEL || "gpt-4o-mini";

  try {
    const { reply, messages, toolLog } = await runAgentTurn(client, model, history);
    return Response.json({ reply, messages, toolLog });
  } catch (err: any) {
    return Response.json({ error: err?.message ?? "Agent turn failed." }, { status: 500 });
  }
}
