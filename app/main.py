from __future__ import annotations

import asyncio
import datetime
import json
import time
import uuid
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import FastAPI, Form, UploadFile
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles

from app.config import settings
from app.context import run_context_scout
from app.director import run_director_streaming
from app.scene import run_scene_analysis
from app.schemas import SceneAnalysis
from app.trace import log_feedback, log_trace


# session_id -> {"task": asyncio.Task, "context_task": asyncio.Task, "lat": float | None, "lng": float | None}
_sessions: dict[str, dict] = {}


@asynccontextmanager
async def lifespan(app: FastAPI):
    yield
    for entry in _sessions.values():
        for key in ("task", "context_task"):
            t: asyncio.Task | None = entry.get(key)
            if t is not None and not t.done():
                t.cancel()


app = FastAPI(lifespan=lifespan)


@app.get("/api/health")
async def health() -> dict:
    return {"status": "ok"}


@app.post("/api/session/photos")
async def upload_photos(
    photo_1: UploadFile,
    photo_2: UploadFile | None = None,
    photo_3: UploadFile | None = None,
    lat: Annotated[float | None, Form()] = None,
    lng: Annotated[float | None, Form()] = None,
) -> dict:
    images = [await photo_1.read()]
    if photo_2 is not None:
        images.append(await photo_2.read())
    if photo_3 is not None:
        images.append(await photo_3.read())
    task = asyncio.create_task(run_scene_analysis(images))
    context_task = asyncio.create_task(run_context_scout(lat, lng))
    session_id = str(uuid.uuid4())
    _sessions[session_id] = {"task": task, "context_task": context_task, "lat": lat, "lng": lng}
    return {"session_id": session_id}


@app.post("/api/session/{session_id}/generate")
async def generate(
    session_id: str,
    gear: Annotated[str, Form()],
    session_type: Annotated[str, Form()],
    subjects: Annotated[str, Form()],
    mood: Annotated[str | None, Form()] = None,
) -> StreamingResponse:
    entry = _sessions.get(session_id)

    async def stream() -> AsyncGenerator[str, None]:
        def sse(data: dict) -> str:
            return f"data: {json.dumps(data)}\n\n"

        if entry is None:
            yield sse({"type": "error", "message": "Session not found."})
            return

        yield sse({"type": "status", "message": "Analyzing photos\u2026"})

        task: asyncio.Task = entry["task"]
        scene_usage: dict = {}
        try:
            scene, scene_usage = await asyncio.wait_for(
                asyncio.shield(task),
                timeout=settings.scene_analysis_timeout_s,
            )
        except asyncio.TimeoutError:
            yield sse({"type": "error", "message": "Scene analysis timed out. Please try again."})
            return
        except Exception as exc:
            print(f"scene_analysis_error session={session_id} error={exc!r}", flush=True)
            yield sse({"type": "error", "message": "Scene analysis failed. Please try again."})
            return

        yield sse({"type": "status", "message": "Planning shots\u2026"})

        context: dict = {"sun": None, "weather": None, "place": None}
        context_task: asyncio.Task | None = entry.get("context_task")
        if context_task is not None:
            try:
                context = await asyncio.wait_for(
                    asyncio.shield(context_task),
                    timeout=settings.place_lookup_timeout_s,
                )
            except Exception:
                pass  # proceed with empty context

        inputs: dict = {
            "gear": gear,
            "session_type": session_type,
            "subjects": subjects,
            "mood": mood,
        }

        director_trace: dict = {}
        card_number = 0
        accumulated = ""
        try:
            async with asyncio.timeout(settings.director_timeout_s):
                async for chunk in run_director_streaming(scene, context, inputs, trace_out=director_trace):
                    accumulated += chunk
                    yield sse({"type": "chunk", "text": chunk})
                    while "\n---\n" in accumulated:
                        card_number += 1
                        yield sse({"type": "card_ready", "card_number": card_number})
                        idx = accumulated.index("\n---\n")
                        accumulated = accumulated[idx + 5:]
        except asyncio.TimeoutError:
            yield sse({"type": "error", "message": "Shot planning timed out. Please try again."})
            return

        if accumulated.strip():
            card_number += 1
            yield sse({"type": "card_ready", "card_number": card_number})

        yield sse({"type": "done"})

        log_trace({
            "session_id": session_id,
            "ts": datetime.datetime.utcnow().isoformat() + "Z",
            "scene": {
                "model": settings.scene_analysis_model,
                "duration_s": scene_usage.get("duration_s"),
                "input_tokens": scene_usage.get("input_tokens"),
                "output_tokens": scene_usage.get("output_tokens"),
            },
            "context": {
                "weather_ok": context.get("weather") is not None,
                "sun_ok": context.get("sun") is not None,
            },
            "director": {
                "model": settings.director_model,
                "ttft_s": director_trace.get("ttft_s"),
                "duration_s": director_trace.get("duration_s"),
                "input_tokens": director_trace.get("input_tokens"),
                "output_tokens": director_trace.get("output_tokens"),
                "card_count": card_number,
            },
        })

    return StreamingResponse(
        stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@app.post("/api/session/{session_id}/feedback")
async def feedback(
    session_id: str,
    card_index: Annotated[int, Form()],
    type: Annotated[str, Form()],
) -> dict:
    log_feedback({
        "session_id": session_id,
        "ts": datetime.datetime.utcnow().isoformat() + "Z",
        "card_index": card_index,
        "type": type,
    })
    return {"ok": True}


import os as _os
if not _os.getenv("VERCEL"):
    from pathlib import Path as _Path
    app.mount("/", StaticFiles(directory=str(_Path(__file__).parent.parent / "public"), html=True))
