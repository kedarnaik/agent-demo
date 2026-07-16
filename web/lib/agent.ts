import OpenAI from "openai";
import type { ChatCompletionMessageParam, ChatCompletionTool } from "openai/resources/chat/completions";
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

const TOOLS: ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "search_flights",
      description: "Search for flights between two cities on a given date. Returns MOCK data, not real bookable flights.",
      parameters: {
        type: "object",
        properties: {
          origin: { type: "string" },
          destination: { type: "string" },
          date: { type: "string", description: "YYYY-MM-DD" },
        },
        required: ["origin", "destination", "date"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_hotels",
      description: "Search for hotels in a destination for a date range, with an optional nightly price ceiling. Returns MOCK data.",
      parameters: {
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
  },
  {
    type: "function",
    function: {
      name: "get_weather",
      description: "Get weather for a destination on a given date (live forecast within 15 days, else a labeled same-date-last-year estimate).",
      parameters: {
        type: "object",
        properties: {
          destination: { type: "string" },
          date: { type: "string", description: "YYYY-MM-DD" },
        },
        required: ["destination", "date"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_knowledge_base",
      description:
        "Searches Aviana Travel's policy knowledge base (cancellations, loyalty program, baggage, visas, group bookings). Call this for policy/fee questions — NOT for trip planning.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string" },
          top_k: { type: "integer", description: "Number of passages to return (default 2)" },
        },
        required: ["query"],
      },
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

export type ChatMessage = ChatCompletionMessageParam;
export type ToolLogEntry = { name: string; input: any; result: string };

export async function runAgentTurn(
  client: OpenAI,
  model: string,
  history: ChatMessage[]
): Promise<{ reply: string; messages: ChatMessage[]; toolLog: ToolLogEntry[] }> {
  const hasSystem = history.some((m) => m.role === "system");
  const conversation: ChatMessage[] = hasSystem
    ? [...history]
    : [{ role: "system", content: SYSTEM_PROMPT }, ...history];
  const toolLog: ToolLogEntry[] = [];

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const response = await client.chat.completions.create({
      model,
      max_tokens: 1024,
      tools: TOOLS,
      messages: conversation,
    });
    const message = response.choices[0].message;

    if (message.tool_calls && message.tool_calls.length > 0) {
      conversation.push({
        role: "assistant",
        content: message.content,
        tool_calls: message.tool_calls,
      });
      for (const tc of message.tool_calls) {
        const input = JSON.parse(tc.function.arguments);
        const result = await executeTool(tc.function.name, input);
        toolLog.push({ name: tc.function.name, input, result });
        conversation.push({ role: "tool", tool_call_id: tc.id, content: result });
      }
      continue;
    }

    conversation.push({ role: "assistant", content: message.content });
    return { reply: message.content ?? "", messages: conversation, toolLog };
  }

  return {
    reply: "Reached the tool-call round limit for this turn — try rephrasing your question.",
    messages: conversation,
    toolLog,
  };
}
