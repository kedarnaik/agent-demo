import Anthropic from "@anthropic-ai/sdk";
import { runAgentTurn, type ChatMessage } from "@/lib/agent";

const MAX_HISTORY_MESSAGES = 60;

export async function POST(req: Request) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return Response.json({ error: "Server is missing ANTHROPIC_API_KEY." }, { status: 500 });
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
  const client = new Anthropic({ apiKey });
  const model = process.env.ANTHROPIC_MODEL || "claude-sonnet-5";

  try {
    const { reply, messages, toolLog } = await runAgentTurn(client, model, history);
    return Response.json({ reply, messages, toolLog });
  } catch (err: any) {
    return Response.json({ error: err?.message ?? "Agent turn failed." }, { status: 500 });
  }
}
