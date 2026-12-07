import json
import time
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any

import anthropic

from app.config import settings
from app.schemas import SceneAnalysis

_client = anthropic.AsyncAnthropic(api_key=settings.anthropic_api_key)
_SYSTEM = (Path(__file__).parent.parent / "prompts" / "director.md").read_text()


async def run_director_streaming(
    scene: SceneAnalysis,
    context: dict,
    inputs: dict,
    trace_out: dict[str, Any] | None = None,
) -> AsyncIterator[str]:
    user_message = (
        "## Scene analysis\n"
        f"{scene.model_dump_json(indent=2)}\n\n"
        "## Context\n"
        f"{json.dumps(context, indent=2)}\n\n"
        "## Session inputs\n"
        f"- Gear: {inputs['gear']}\n"
        f"- Session type: {inputs['session_type']}\n"
        f"- Subjects: {json.dumps(inputs['subjects'])}\n"
        f"- Mood: {inputs.get('mood') or 'none'}\n"
    )

    t0 = time.monotonic()
    first_chunk = True
    async with _client.messages.stream(
        model=settings.director_model,
        max_tokens=2048,
        system=_SYSTEM,
        messages=[{"role": "user", "content": user_message}],
    ) as stream:
        async for chunk in stream.text_stream:
            if first_chunk and trace_out is not None:
                trace_out["ttft_s"] = round(time.monotonic() - t0, 2)
                first_chunk = False
            yield chunk
        if trace_out is not None:
            msg = await stream.get_final_message()
            trace_out["input_tokens"] = msg.usage.input_tokens
            trace_out["output_tokens"] = msg.usage.output_tokens
            trace_out["duration_s"] = round(time.monotonic() - t0, 2)
