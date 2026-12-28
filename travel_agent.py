"""Aviana Travel — CLI travel-planning agent.

Same tool-use loop as the web app (see web/lib/agent.ts): the model decides
which of the four tools to call, tools run locally, results feed back in
until the model returns a final answer or the round cap is hit.

Run: python travel_agent.py
Requires OPENAI_API_KEY in config.env (see config.env.template).
"""

import hashlib
import json
import os
import random
import sys
from datetime import date, datetime
from pathlib import Path

import requests
from openai import OpenAI
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

BASE_DIR = Path(__file__).resolve().parent
KNOWLEDGE_DIR = BASE_DIR / "knowledge_base"
MAX_TOOL_ROUNDS = 6


def load_config_env(path: Path) -> None:
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        os.environ.setdefault(key.strip(), value.strip())


load_config_env(BASE_DIR / "config.env")

OPENAI_API_KEY = os.environ.get("OPENAI_API_KEY")
OPENAI_MODEL = os.environ.get("OPENAI_MODEL", "gpt-4o-mini")

if not OPENAI_API_KEY:
    print(
        "OPENAI_API_KEY is not set.\n"
        "1. Copy config.env.template to config.env\n"
        "2. Add your key from platform.openai.com\n"
        "3. Re-run: python travel_agent.py"
    )
    sys.exit(1)

client = OpenAI(api_key=OPENAI_API_KEY)

SYSTEM_PROMPT = (
    "You are the Aviana Travel assistant. Ask clarifying questions (origin, destination, "
    "dates, budget) before searching. Use search_flights/search_hotels for trip planning, "
    "get_weather for forecasts, and search_knowledge_base for policy/fee/loyalty questions — "
    "call it only when relevant, don't guess. Flights and hotels are MOCK data; say so if asked "
    "about booking. When you have enough tool results, synthesize a day-by-day itinerary with "
    "flight/hotel picks and a weather-informed packing note. Be concise."
)

TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "search_flights",
            "description": "Search for flights between two cities on a given date. Returns MOCK data, not real bookable flights.",
            "parameters": {
                "type": "object",
                "properties": {
                    "origin": {"type": "string"},
                    "destination": {"type": "string"},
                    "date": {"type": "string", "description": "YYYY-MM-DD"},
                },
                "required": ["origin", "destination", "date"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "search_hotels",
            "description": "Search for hotels in a destination for a date range, with an optional nightly price ceiling. Returns MOCK data, not real bookable hotels.",
            "parameters": {
                "type": "object",
                "properties": {
                    "destination": {"type": "string"},
                    "checkin": {"type": "string", "description": "YYYY-MM-DD"},
                    "checkout": {"type": "string", "description": "YYYY-MM-DD"},
                    "max_price_per_night": {"type": "number"},
                },
                "required": ["destination", "checkin", "checkout"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_weather",
            "description": (
                "Get weather for a destination on a given date. Uses a live forecast when the date "
                "is within 15 days, and a same-date-last-year estimate otherwise (clearly labeled)."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "destination": {"type": "string"},
                    "date": {"type": "string", "description": "YYYY-MM-DD"},
                },
                "required": ["destination", "date"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "search_knowledge_base",
            "description": (
                "Searches Aviana Travel's policy knowledge base (cancellations, loyalty program, "
                "baggage, visas, group bookings). Call this for policy/fee questions — NOT for trip planning."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {"type": "string"},
                    "top_k": {"type": "integer", "description": "Number of passages to return (default 2)"},
                },
                "required": ["query"],
            },
        },
    },
]


def _seeded_rng(*parts: str) -> random.Random:
    seed = hashlib.sha256("|".join(parts).encode("utf-8")).hexdigest()
    return random.Random(seed)


AIRLINES = ["Blue Horizon", "Meridian", "Skyline Express", "Northern Wing", "Coral Air"]
HOTEL_NAMES = ["The Wren Hotel", "Harborview Inn", "Cobalt Suites", "Garden Court", "Union Square Lodge"]
HOTEL_AREAS = ["Old Town", "Waterfront", "City Center", "Arts District", "Riverside"]


def search_flights(origin: str, destination: str, date_str: str) -> str:
    rng = _seeded_rng("flights", origin.lower(), destination.lower(), date_str)
    count = rng.randint(2, 3)
    lines = []
    for _ in range(count):
        airline = rng.choice(AIRLINES)
        flight_number = f"{airline[0]}{rng.randint(100, 999)}"
        departs = f"{rng.randint(6, 21):02d}:{rng.choice(['00', '15', '30', '45'])}"
        duration = rng.randint(2, 12)
        stops = rng.choice([0, 0, 1])
        price = rng.randint(150, 900)
        lines.append(
            f"{airline} {flight_number}: departs {departs}, {duration}h, {stops} stop(s), ${price}"
        )
    return f"MOCK flights for {origin} -> {destination} on {date_str} (not real bookings):\n" + "\n".join(lines)


def search_hotels(destination: str, checkin: str, checkout: str, max_price_per_night: float | None = None) -> str:
    rng = _seeded_rng("hotels", destination.lower(), checkin, checkout)
    count = rng.randint(2, 3)
    hotels = []
    for _ in range(count):
        name = rng.choice(HOTEL_NAMES)
        area = rng.choice(HOTEL_AREAS)
        rating = round(rng.uniform(3.5, 4.9), 1)
        price = rng.randint(90, 320)
        hotels.append((name, area, rating, price))

    if max_price_per_night is not None:
        hotels = [h for h in hotels if h[3] <= max_price_per_night]
        if not hotels:
            return f"No MOCK hotels in {destination} under ${max_price_per_night}/night for {checkin}-{checkout}."

    lines = [f"{n} ({a}): {r}★, ${p}/night" for n, a, r, p in hotels]
    return f"MOCK hotels in {destination}, {checkin} to {checkout} (not real bookings):\n" + "\n".join(lines)


def get_weather(destination: str, date_str: str) -> str:
    geo = requests.get(
        "https://geocoding-api.open-meteo.com/v1/search",
        params={"name": destination, "count": 1},
        timeout=10,
    ).json()
    if not geo.get("results"):
        return f"Could not find location '{destination}'."
    r = geo["results"][0]
    lat, lon = r["latitude"], r["longitude"]
    place = f"{r['name']}, {r.get('country', '')}"

    try:
        target = datetime.strptime(date_str, "%Y-%m-%d").date()
    except ValueError:
        target = date.today()

    days_out = (target - date.today()).days

    if 0 <= days_out <= 15:
        wx = requests.get(
            "https://api.open-meteo.com/v1/forecast",
            params={
                "latitude": lat,
                "longitude": lon,
                "daily": "temperature_2m_max,temperature_2m_min,precipitation_sum",
                "timezone": "auto",
                "start_date": target.isoformat(),
                "end_date": target.isoformat(),
            },
            timeout=10,
        ).json()["daily"]
        label = "REAL forecast"
    else:
        try:
            last_year = target.replace(year=target.year - 1)
        except ValueError:  # 29 February has no match in the previous year
            last_year = date(target.year - 1, 2, 28)
        wx = requests.get(
            "https://archive-api.open-meteo.com/v1/archive",
            params={
                "latitude": lat,
                "longitude": lon,
                "daily": "temperature_2m_max,temperature_2m_min,precipitation_sum",
                "timezone": "auto",
                "start_date": last_year.isoformat(),
                "end_date": last_year.isoformat(),
            },
            timeout=10,
        ).json()["daily"]
        label = f"REAL data, but ESTIMATED from {last_year.isoformat()} (same date last year)"

    return (
        f"{place} on {date_str} [{label}]: "
        f"{wx['temperature_2m_min'][0]}-{wx['temperature_2m_max'][0]}°C, "
        f"{wx['precipitation_sum'][0]}mm precipitation"
    )


def _load_knowledge_base() -> list[str]:
    chunks: list[str] = []
    if not KNOWLEDGE_DIR.exists():
        return chunks
    for path in sorted(KNOWLEDGE_DIR.glob("*.md")):
        for block in path.read_text(encoding="utf-8").split("\n\n"):
            block = block.strip()
            if block and not block.startswith("#"):
                chunks.append(block)
    return chunks


_KB_CHUNKS = _load_knowledge_base()
_KB_VECTORIZER: TfidfVectorizer | None = None
_KB_MATRIX = None

if _KB_CHUNKS:
    _KB_VECTORIZER = TfidfVectorizer(stop_words="english")
    _KB_MATRIX = _KB_VECTORIZER.fit_transform(_KB_CHUNKS)


def search_knowledge_base(query: str, top_k: int = 2) -> str:
    if not _KB_CHUNKS or _KB_VECTORIZER is None:
        return "Knowledge base is unavailable (no documents found in knowledge_base/)."
    query_vec = _KB_VECTORIZER.transform([query])
    scores = cosine_similarity(query_vec, _KB_MATRIX)[0]
    top_idx = scores.argsort()[::-1][:top_k]
    results = [_KB_CHUNKS[i] for i in top_idx if scores[i] > 0]
    if not results:
        return "No relevant policy found in the knowledge base."
    return "\n---\n".join(results)


def execute_tool(name: str, inputs: dict) -> str:
    if name == "search_flights":
        return search_flights(inputs["origin"], inputs["destination"], inputs["date"])
    if name == "search_hotels":
        return search_hotels(
            inputs["destination"], inputs["checkin"], inputs["checkout"], inputs.get("max_price_per_night")
        )
    if name == "get_weather":
        return get_weather(inputs["destination"], inputs["date"])
    if name == "search_knowledge_base":
        return search_knowledge_base(inputs["query"], inputs.get("top_k", 2))
    return f"Unknown tool: {name}"


def run_agent_turn(conversation: list[dict], user_message: str) -> str:
    conversation.append({"role": "user", "content": user_message})

    for _ in range(MAX_TOOL_ROUNDS):
        response = client.chat.completions.create(
            model=OPENAI_MODEL,
            max_tokens=1024,
            tools=TOOLS,
            messages=conversation,
        )
        message = response.choices[0].message

        if message.tool_calls:
            conversation.append(
                {
                    "role": "assistant",
                    "content": message.content,
                    "tool_calls": [tc.model_dump() for tc in message.tool_calls],
                }
            )
            for tc in message.tool_calls:
                inputs = json.loads(tc.function.arguments)
                result = execute_tool(tc.function.name, inputs)
                print(f"  → {tc.function.name}({inputs}): {result[:100]}...")
                conversation.append({"role": "tool", "tool_call_id": tc.id, "content": result})
            continue

        conversation.append({"role": "assistant", "content": message.content})
        return message.content or ""

    return "Reached the tool-call round limit for this turn — try rephrasing your question."


def main() -> None:
    print("Aviana Travel Assistant (CLI). Type 'exit' to quit.\n")
    conversation: list[dict] = [{"role": "system", "content": SYSTEM_PROMPT}]
    while True:
        try:
            user_message = input("You: ").strip()
        except (EOFError, KeyboardInterrupt):
            print()
            break
        if not user_message:
            continue
        if user_message.lower() in {"exit", "quit"}:
            break
        reply = run_agent_turn(conversation, user_message)
        print(f"Agent: {reply}\n")


if __name__ == "__main__":
    main()
