import base64
import json
import re
import time
from pathlib import Path

import anthropic

from app.config import settings
from app.schemas import SceneAnalysis

_client = anthropic.AsyncAnthropic(api_key=settings.anthropic_api_key)
_PROMPT = (Path(__file__).parent.parent / "prompts" / "scene_analysis.md").read_text()


async def run_scene_analysis(image_bytes_list: list[bytes]) -> tuple[SceneAnalysis, dict]:
    content: list[dict] = []
    for i, img_bytes in enumerate(image_bytes_list, 1):
        b64 = base64.standard_b64encode(img_bytes).decode()
        content.append(
            {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": b64}}
        )
        content.append({"type": "text", "text": f"[Photo {i} above]"})

    content.append({"type": "text", "text": _PROMPT})

    t0 = time.monotonic()
    response = await _client.messages.create(
        model=settings.scene_analysis_model,
        max_tokens=1024,
        messages=[{"role": "user", "content": content}],
    )
    duration_s = round(time.monotonic() - t0, 2)

    text = response.content[0].text.strip()
    # Strip optional code fences
    text = re.sub(r"^```(?:json)?\s*", "", text)
    text = re.sub(r"\s*```$", "", text)
    scene = SceneAnalysis.model_validate(json.loads(text))
    usage = {
        "input_tokens": response.usage.input_tokens,
        "output_tokens": response.usage.output_tokens,
        "duration_s": duration_s,
    }
    return scene, usage
