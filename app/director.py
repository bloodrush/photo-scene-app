import json
from collections.abc import AsyncIterator
from pathlib import Path

import anthropic

from app.config import settings
from app.schemas import SceneAnalysis

_client = anthropic.AsyncAnthropic(api_key=settings.anthropic_api_key)
_SYSTEM = (Path(__file__).parent.parent / "prompts" / "director.md").read_text()


async def run_director_streaming(
    scene: SceneAnalysis,
    context: dict,
    inputs: dict,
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

    async with _client.messages.stream(
        model=settings.director_model,
        max_tokens=2048,
        system=_SYSTEM,
        messages=[{"role": "user", "content": user_message}],
    ) as stream:
        async for chunk in stream.text_stream:
            yield chunk
