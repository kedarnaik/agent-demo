# Aviana Travel — Agent Demo

An agentic AI trip-planning assistant with tool use and RAG, shipped twice: as a terminal
CLI (`travel_agent.py`) and as a public web app (Next.js, "Aviana Travel") with the same
agent embedded as a floating terminal-style chat widget. Deployed on Vercel.

The agent has four tools — `search_flights`, `search_hotels`, `get_weather`, and
`search_knowledge_base` — and decides for itself which to call per user message. Flights
and hotels are clearly-labeled mock data; weather is real (Open-Meteo, no API key needed).
Knowledge-base retrieval uses hand-rolled TF-IDF + cosine similarity in both surfaces — no
external embeddings API or vector database, so the whole demo needs only one secret:
`OPENAI_API_KEY`.

## Folder Structure

```
agent-demo/
├── travel_agent.py            # CLI agent (single file)
├── requirements.txt
├── config.env.template        # → copy to config.env (git-ignored)
├── knowledge_base/
│   └── aviana-travel-policy.md
├── README.md
└── web/
    ├── app/
    │   ├── api/chat/route.ts  # POST handler, runs the agent loop server-side
    │   ├── page.tsx           # Aviana Travel marketing site
    │   └── layout.tsx
    ├── components/
    │   └── ChatWidget.tsx     # floating terminal-style chat window
    ├── lib/
    │   ├── agent.ts           # system prompt, tool schemas, tool-use loop
    │   ├── tools.ts           # flights/hotels/weather (TS port of the CLI)
    │   └── knowledge.ts       # RAG: TF-IDF + cosine similarity, in-memory
    └── package.json
```

## Running the CLI locally

```bash
pip install -r requirements.txt
cp config.env.template config.env   # then add your OPENAI_API_KEY
python travel_agent.py
```

## Running the web app locally

```bash
cd web
npm install
echo "OPENAI_API_KEY=sk-..." > .env.local
npm run dev
```

Visit `http://localhost:3000` and click **Chat with the travel agent** to open the
floating widget.

## Deploying to Vercel

1. Push this repo to GitHub.
2. In Vercel, import the repo with **Root Directory = `web`** (the repo root also holds
   the CLI and shared docs — Vercel needs to be told the Next.js app is one level down).
3. Add `travel_agent` (holding the OpenAI API key value — named this way in the Vercel
   project, not the conventional `OPENAI_API_KEY`) as a Production + Preview environment
   variable in the Vercel project settings. `OPENAI_MODEL` is optional and can use its
   normal name.
4. Deploy. No build step configuration is needed beyond the Next.js default.

## Tests

No API key or network access is needed. The web tests need Node 24.

```bash
pip install pytest ruff
ruff check . && python -m pytest
cd web && npm run typecheck && npm test
```

## Security notes

There is no authentication or rate limiting on `/api/chat` — anyone with the deployed URL
can use the assistant, which drives OpenAI API spend. This is an accepted trade-off for
a portfolio demo; don't share the URL beyond a controlled audience without adding rate
limiting first.

## Customization

- Replace `knowledge_base/aviana-travel-policy.md` to change the CLI's policy answers, and
  keep `web/lib/knowledge.ts`'s `KB_CHUNKS` array in sync (the two are intentionally
  duplicated rather than sharing a build step, to keep the web app dependency-free).
- `OPENAI_MODEL` env var overrides the default model on both surfaces.
