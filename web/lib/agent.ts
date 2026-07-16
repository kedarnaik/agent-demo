import Anthropic from "@anthropic-ai/sdk";
import { searchFlights, searchHotels, getWeather } from "./tools";
import { searchKnowledgeBase } from "./knowledge";

const MAX_TOOL_ROUNDS = 6;

const SYSTEM_PROMPT =
  "You are the Aviana Travel assistant. Ask clarifying questions (origin, destination, " +
  "dates, budget) before searching. Use search_flights/search_hotels for trip planning, " +
  "get_weather for forecasts, and search_knowledge_base for policy/fee/loyalty questions — " +
  "call it only when relevant, don't guess. Flights and hotels are MOCK data; say so if asked " +
  "about booking. When you have enough tool results, synthesize a day-by-day itinerary with " +
  "flight/hotel picks and a weather-informed packing note. Be concise.";

const TOOLS: Anthropic.Tool[] = [
  {
    name: "search_flights",
    description: "Search for flights between two cities on a given date. Returns MOCK data, not real bookable flights.",
    input_schema: {
      type: "object",
      properties: {
        origin: { type: "string" },
        destination: { type: "string" },
        date: { type: "string", description: "YYYY-MM-DD" },
      },
      required: ["origin", "destination", "date"],
    },
  },
  {
    name: "search_hotels",
    description: "Search for hotels in a destination for a date range, with an optional nightly price ceiling. Returns MOCK data.",
    input_schema: {
      type: "object",
      properties: {
        destination: { type: "string" },
        checkin: { type: "string", description: "YYYY-MM-DD" },
        checkout: { type: "string", description: "YYYY-MM-DD" },
        max_price_per_night: { type: "number" },
      },
      required: ["destination", "checkin", "checkout"],
    },
  },
  {
    name: "get_weather",
    description: "Get weather for a destination on a given date (live forecast within 15 days, else a labeled same-date-last-year estimate).",
    input_schema: {
      type: "object",
      properties: {
        destination: { type: "string" },
        date: { type: "string", description: "YYYY-MM-DD" },
      },
      required: ["destination", "date"],
    },
  },
  {
    name: "search_knowledge_base",
    description:
      "Searches Aviana Travel's policy knowledge base (cancellations, loyalty program, baggage, visas, group bookings). Call this for policy/fee questions — NOT for trip planning.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string" },
        top_k: { type: "integer", description: "Number of passages to return (default 2)" },
      },
      required: ["query"],
    },
  },
];

async function executeTool(name: string, input: any): Promise<string> {
  switch (name) {
    case "search_flights":
      return searchFlights(input.origin, input.destination, input.date);
    case "search_hotels":
      return searchHotels(input.destination, input.checkin, input.checkout, input.max_price_per_night);
    case "get_weather":
      return getWeather(input.destination, input.date);
    case "search_knowledge_base":
      return searchKnowledgeBase(input.query, input.top_k ?? 2);
    default:
      return `Unknown tool: ${name}`;
  }
}

export type ChatMessage = { role: "user" | "assistant"; content: any };
export type ToolLogEntry = { name: string; input: any; result: string };

export async function runAgentTurn(
  client: Anthropic,
  model: string,
  history: ChatMessage[]
): Promise<{ reply: string; messages: ChatMessage[]; toolLog: ToolLogEntry[] }> {
  const conversation: ChatMessage[] = [...history];
  const toolLog: ToolLogEntry[] = [];

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const response = await client.messages.create({
      model,
      max_tokens: 1024,
      tools: TOOLS,
      messages: conversation as Anthropic.MessageParam[],
      system: SYSTEM_PROMPT,
    });

    if (response.stop_reason === "tool_use") {
      conversation.push({ role: "assistant", content: response.content });
      const results = [];
      for (const block of response.content) {
        if (block.type === "tool_use") {
          const result = await executeTool(block.name, block.input);
          toolLog.push({ name: block.name, input: block.input, result });
          results.push({ type: "tool_result", tool_use_id: block.id, content: result });
        }
      }
      conversation.push({ role: "user", content: results });
      continue;
    }

    const textBlock = response.content.find((b): b is Anthropic.TextBlock => b.type === "text");
    conversation.push({ role: "assistant", content: response.content });
    return { reply: textBlock?.text ?? "", messages: conversation, toolLog };
  }

  return {
    reply: "Reached the tool-call round limit for this turn — try rephrasing your question.",
    messages: conversation,
    toolLog,
  };
}
