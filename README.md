# Photo Director

A mobile web app that tells a non-professional photographer where to put people, how to pose them, and what camera settings to use — based on 3 photos they take of the surroundings.

The first shot card arrives about 1 minute after the photographer confirms their inputs.

## How it works

1. Take 3 photos of the location
2. Select gear, session type, subjects and an optional mood
3. Get 3 streamed shot cards — Environment, Posing, Camera — each directive enough to act on while subjects wait

Scene analysis starts as soon as photos are confirmed and runs in parallel with the context scout (sun position, weather), so the photographer's only wait is after they confirm their inputs.

## Stack

- **Backend:** Python 3.12 + FastAPI, deployed on Vercel as serverless functions
- **Frontend:** Plain HTML/CSS/JS (no framework)
- **AI:** Anthropic Claude via the Python SDK — vision pass for scene analysis, text-only Director for card generation
- **Context:** `astral` for sun position (local), Open-Meteo for weather

## Status

Step 0 (latency spike) complete — first card lands in ~8s user-facing wait on `claude-sonnet-4-6`. Well within the 60s target.

| Measure | Result | Target |
|---|---|---|
| Scene analysis | 18s | runs in background |
| Director TTFT | 0.6s | — |
| Card 1 complete (user-facing) | ~8s | ≤60s |
| All 3 cards | 41.5s | — |

## Session types

Portrait · Wedding · Fashion · Street. Adults only.

## Privacy

Photos are never stored. The backend processes no images — only the scene analysis step sends photos to the AI provider, and that happens client-side downscaled. No login, no database in v1.

## Running locally

```bash
cp .env.example .env
# add your ANTHROPIC_API_KEY to .env

uv sync
uv run python scripts/latency_spike.py   # Step 0: latency check
uv run uvicorn app.main:app --reload      # dev server (Step 1+)
```

Drop 3 outdoor JPEGs into `scripts/fixtures/` before running the latency spike for realistic scene analysis output.
