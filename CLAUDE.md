# Photo Director

Mobile web app: on-the-spot shot director for non-pro photographers. User takes 3 photos of the surroundings, picks gear/session type/subjects, gets 3 streamed text shot cards (Environment / Posing / Camera).

**Source of truth: `docs/PRD.md` (v1, 20 Nov 2026).** If anything here or in any older concept summary conflicts with the PRD, the PRD wins. Known stale items in the old concept summary: reference images, feedback buttons/re-planning, 3-5 cards. None of those are in v1.

## Owner / working style
- Owner: Tihomir (PO, not a production coder). Prototype first, explain decisions briefly, flag assumptions explicitly instead of making them silently.
- If a requirement is ambiguous or the PRD contradicts itself, stop and ask. Do not guess.

## Stack (decided: Python backend)
- **Backend: Python 3.12 + FastAPI**, deployed on Vercel as Python serverless functions. If Step 0 shows Vercel's Python limits (duration, streaming, body size) don't fit, move the backend to Fly.io or Railway without changing the code structure. Report before switching.
- **Frontend: thin, framework-free** (plain HTML/CSS/JS, ES modules, or Vite if truly needed). It must be JS: camera capture, client-side downscale (canvas), geolocation, notifications. No business logic in it beyond UI state.
- Anthropic Python SDK for the vision pass and Director. Model IDs in one config file, never hardcoded in call sites.
- `astral` for sun position (local, no network). Open-Meteo via `httpx` for weather (terms unverified).
- Streaming to client via SSE (`StreamingResponse`).
- Gear list and in-flight session data: browser storage only. No login. No database in v1.
- Tooling: `uv`, `ruff`, `pytest`. Type hints everywhere.

## Architecture (PRD "System design")
Three steps, nothing more in v1:
1. **Scene analysis**: one vision call, returns structured JSON (light quality, background, obstacles, usable spots, crowd level, per-photo usable flag). Starts as soon as photos are confirmed. Only step that ever receives images.
2. **Context scout**: sun (local) + weather (API) always; place lookup (web search on reverse-geocoded location) is optional, hard timeout, never blocks a card.
3. **Director**: text-only. Takes scene JSON + context + gear + session type + subjects + mood. Plans all 3 cards in one pass, streams card 1 first. Pose direction is a separate section of the prompt and output schema.

Scene analysis and context scout run in parallel, while the user is still choosing gear and session type. Director starts when all inputs are ready.

## Hard constraints (do not violate)
- Mobile web only. Needs connectivity. No offline, no desktop.
- Photos never public. Backend, session data, trace log and hosting logs must not contain images or image-derived data. Do not log request bodies. Check Vercel default logging.
- Photos are downscaled client-side before upload (Vercel serverless request body limit is about 4.5 MB; verify current limit).
- Disclosure shown before first upload: photos and location are processed by a third-party AI provider.
- Safety: Director prompt must forbid cliff edges, water's edge, restricted/private ground. Cards never claim to be safe. No automated safety check in v1.
- Adults only. No kids/family. Session types: portrait, wedding, fashion, street.
- Card limits: up to 4 bullets Environment, 3 Posing, 3 Camera, one sentence each. Camera settings are estimates, not meter readings.
- Performance: first card about 60s after user confirms inputs; 75s acceptable; hard timeout 3 min with retry.

## Trace log
Per session: tool calls, timings, model, token usage per call. No image content, no scene JSON text beyond what is needed for timing. Storage location is an open decision (see below).

## Build order (do in this order; stop after each step for review)
0. **Latency spike, no UI.** Script that runs scene analysis on 3 fixture photos + Director with fixture context, measures time to first streamed card. This is the riskiest assumption in the PRD. If first card is over 75s, stop and report before building anything else.
1. Scaffold FastAPI app, config, env handling, SSE route skeleton, static `web/` shell.
2. Capture flow: in-app camera, confirm/retake per photo, client-side downscale, early scene-analysis trigger.
3. Inputs UI: gear list (local), session type, subject count (+ optional gender), optional mood.
4. Context scout: astral, Open-Meteo, location permission handling and blocking messages.
5. Director + streaming cards UI: card 1 stays until user moves on, cards 2-3 generate in background, in-app notification, loading state if user taps next early.
6. Done / thumbs / "did I shoot this?" + trace log.
7. Place lookup with hard timeout and retry note.
8. Edge cases table from PRD: permission denied, offline, backgrounded browser, slow first card, unusable photos.
9. Phone-only field test build (at least one session must be phone-only).

## Open decisions (ask Tihomir, do not decide silently)
- AI provider and its API retention/training/logging terms. Must be settled before real photos of other people (wedding test is about 20 days from 20 Nov).
- Where the trace log is stored, given the no-persistence rule for image-derived data.
- Whether Vercel function duration limits fit the multi-step flow (check in step 0/1).
- Pass bar for validation (see PRD "Validation plan").

## Conventions
- Small commits per build step. Never commit `.env*` or fixture photos of real people.
- Prompts live in `/prompts/*.md`, versioned, not inline in code. Director prompt gets most iteration.
- Schemas (scene JSON, shot card) in one `schemas.py` as pydantic models, validated at every model boundary.
- Layout: `app/` (FastAPI: `main.py`, `scene.py`, `context.py`, `director.py`, `trace.py`, `schemas.py`, `config.py`), `prompts/`, `web/` (static frontend), `scripts/` (latency spike, fixtures), `tests/`, `docs/`.
- Use async end to end so scene analysis and context scout truly run in parallel (`asyncio.gather`).
