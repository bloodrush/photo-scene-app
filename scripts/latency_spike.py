#!/usr/bin/env python3
"""
Step 0: latency spike — no UI.

Measures:
  - Scene analysis duration
  - Director time-to-first-token (TTFT)
  - Time from start to card 1 complete
  - Time from start to all 3 cards complete

Uses real JPEGs from scripts/fixtures/ if present (drop 3 photos there).
Falls back to generated grey squares so the pipeline runs even without real photos
— scene analysis will produce meaningless results but timings are valid.

Run from project root:
    uv run python scripts/latency_spike.py
"""
import asyncio
import io
import sys
import time
from pathlib import Path

ROOT = Path(__file__).parent.parent
sys.path.insert(0, str(ROOT))

from dotenv import load_dotenv

load_dotenv(ROOT / ".env")

from app.scene import run_scene_analysis  # noqa: E402
from app.director import run_director_streaming  # noqa: E402
from app.schemas import SceneAnalysis  # noqa: E402

FIXTURE_DIR = Path(__file__).parent / "fixtures"

# Hardcoded context for the spike (replaces context scout)
FIXTURE_CONTEXT = {
    "sun": {
        "azimuth_deg": 225.0,
        "elevation_deg": 32.0,
        "description": "SW, 32° elevation — late-afternoon side-light",
    },
    "weather": {
        "condition": "partly cloudy",
        "cloud_cover_pct": 40,
        "temperature_c": 18,
        "wind_kph": 12,
    },
    "place": None,
}

FIXTURE_INPUTS = {
    "gear": "Sony A7III with 85mm f/1.8",
    "session_type": "portrait",
    "subjects": [{"gender": "female"}],
    "mood": "natural, candid, golden light",
}


MAX_DIMENSION = 1568  # Anthropic recommended max; keeps images well under 10MB


def _downscale(img_bytes: bytes) -> bytes:
    from PIL import Image

    img = Image.open(io.BytesIO(img_bytes))
    img = img.convert("RGB")
    w, h = img.size
    if max(w, h) > MAX_DIMENSION:
        scale = MAX_DIMENSION / max(w, h)
        img = img.resize((int(w * scale), int(h * scale)), Image.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=85)
    result = buf.getvalue()
    return result


def _load_or_generate_fixtures() -> list[bytes]:
    jpg_paths = sorted(FIXTURE_DIR.glob("*.jpg")) + sorted(FIXTURE_DIR.glob("*.jpeg"))
    if len(jpg_paths) >= 3:
        print(f"Using fixtures: {[p.name for p in jpg_paths[:3]]}")
        raw = [p.read_bytes() for p in jpg_paths[:3]]
        scaled = [_downscale(b) for b in raw]
        for name, before, after in zip(jpg_paths[:3], raw, scaled):
            print(f"  {name.name}: {len(before)//1024}KB → {len(after)//1024}KB")
        return scaled

    print("No fixtures found — generating grey squares (scene analysis output will be meaningless)")
    return [_grey_jpeg() for _ in range(3)]


def _grey_jpeg(width: int = 640, height: int = 480) -> bytes:
    from PIL import Image

    img = Image.new("RGB", (width, height), color=(128, 128, 128))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=70)
    return buf.getvalue()


def _card1_complete(accumulated: str) -> bool:
    return "---" in accumulated or "## Card 2" in accumulated


async def main() -> None:
    t_start = time.perf_counter()
    print(f"\n{'='*60}")
    print("Photo Director — latency spike (Step 0)")
    print(f"{'='*60}\n")

    images = _load_or_generate_fixtures()

    # ── Scene analysis ──────────────────────────────────────────
    print("→ Scene analysis starting…")
    t0 = time.perf_counter()
    scene: SceneAnalysis = await run_scene_analysis(images)
    t_scene = time.perf_counter() - t0
    print(f"✓ Scene analysis done in {t_scene:.1f}s")
    print(f"  Light:  {scene.light_quality}")
    print(f"  Crowd:  {scene.crowd_level}")
    print(f"  Spots:  {scene.usable_spots}")
    for p in scene.photos:
        mark = "✓" if p.usable else "✗"
        print(f"  Photo {p.photo_number}: {mark} {p.reason}")
    print()

    # ── Director (streaming) ────────────────────────────────────
    print("→ Director starting…")
    t_dir_start = time.perf_counter()
    t_first_token: float | None = None
    t_card1_done: float | None = None
    accumulated = ""
    card1_printed = False

    async for chunk in run_director_streaming(scene, FIXTURE_CONTEXT, FIXTURE_INPUTS):
        now = time.perf_counter()

        if t_first_token is None:
            t_first_token = now
            ttft = t_first_token - t_dir_start
            elapsed = t_first_token - t_start
            print(f"✓ First token: {ttft:.1f}s director TTFT / {elapsed:.1f}s from start\n")
            print("── Card 1 ──────────────────────────────────────────────")

        accumulated += chunk

        if t_card1_done is None:
            print(chunk, end="", flush=True)
            if _card1_complete(accumulated):
                t_card1_done = now
                card1_printed = True
                elapsed = t_card1_done - t_start
                print(f"\n────────────────────────────────────────────────────────")
                print(f"✓ Card 1 complete: {elapsed:.1f}s from start\n")

    t_all = time.perf_counter()

    # ── Summary ─────────────────────────────────────────────────
    first_card_elapsed = (t_card1_done or t_all) - t_start
    ttft_elapsed = (t_first_token or t_all) - t_start

    print(f"\n{'='*60}")
    print("TIMINGS")
    print(f"{'='*60}")
    print(f"  Scene analysis:        {t_scene:.1f}s")
    print(f"  Director TTFT:         {(t_first_token or t_all) - t_dir_start:.1f}s")
    print(f"  → First token (total): {ttft_elapsed:.1f}s from start")
    print(f"  → Card 1 complete:     {first_card_elapsed:.1f}s from start")
    print(f"  → All 3 cards:         {t_all - t_start:.1f}s from start")
    print()

    if first_card_elapsed <= 60:
        verdict = "FAST — well within 60s target"
        mark = "✓"
    elif first_card_elapsed <= 75:
        verdict = "ACCEPTABLE — within 75s threshold"
        mark = "~"
    elif first_card_elapsed <= 180:
        verdict = "SLOW — exceeds target; architecture review needed"
        mark = "✗"
    else:
        verdict = "TIMEOUT — far exceeds 3-minute limit; stop and rethink"
        mark = "✗✗"

    print(f"  {mark} {verdict}")
    print()

    # Note: in production, scene analysis and context scout run in parallel
    # while the user is still choosing gear/session. The clock that matters
    # is Director-start → card-1-complete, not the total above.
    print(
        "  Note: in the real app, scene analysis runs while the user picks gear,\n"
        "  so the user-facing wait is Director-TTFT + card-1-generation only.\n"
        f"  That portion: {(t_card1_done or t_all) - t_dir_start:.1f}s"
    )
    print()


if __name__ == "__main__":
    asyncio.run(main())
