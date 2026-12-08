from __future__ import annotations

import asyncio
from datetime import datetime, timezone

import httpx
from astral import LocationInfo
from astral.sun import azimuth, elevation

_WEATHER_URL = "https://api.open-meteo.com/v1/forecast"

_WMO: dict[int, str] = {
    0: "clear", 1: "mainly clear", 2: "partly cloudy", 3: "overcast",
    45: "fog", 48: "icy fog",
    51: "light drizzle", 53: "moderate drizzle", 55: "heavy drizzle",
    61: "light rain", 63: "moderate rain", 65: "heavy rain",
    71: "light snow", 73: "moderate snow", 75: "heavy snow",
    80: "rain showers", 81: "moderate showers", 82: "heavy showers",
    95: "thunderstorm",
}


def _compass(az_deg: float) -> str:
    dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]
    return dirs[round(az_deg / 45) % 8]


def _sun_label(elev: float, direction: str) -> str:
    if elev < 0:
        return f"below horizon (night or civil twilight), {direction}"
    if elev < 6:
        return f"golden hour — just above horizon to the {direction}"
    if elev < 20:
        return f"low in the {direction} — long shadows, warm light"
    if elev < 45:
        return f"mid-sky to the {direction}"
    return f"high overhead to the {direction} — harsh, flat light"


def _get_sun(lat: float, lng: float) -> dict:
    loc = LocationInfo(latitude=lat, longitude=lng)
    now = datetime.now(timezone.utc)
    elev = elevation(loc.observer, now)
    az = azimuth(loc.observer, now)
    direction = _compass(az)
    return {
        "elevation_deg": round(elev, 1),
        "azimuth_deg": round(az, 1),
        "direction": direction,
        "description": _sun_label(elev, direction),
    }


async def _get_weather(lat: float, lng: float) -> dict:
    params = {
        "latitude": lat,
        "longitude": lng,
        "current": "temperature_2m,cloud_cover,precipitation,weather_code,wind_speed_10m",
        "wind_speed_unit": "ms",
    }
    async with httpx.AsyncClient(timeout=10.0) as client:
        r = await client.get(_WEATHER_URL, params=params)
        r.raise_for_status()
    cur = r.json().get("current") or {}
    code = cur.get("weather_code", 0)
    return {
        "description": _WMO.get(code, f"weather code {code}"),
        "cloud_cover_pct": cur.get("cloud_cover"),
        "precipitation_mm": cur.get("precipitation"),
        "temperature_c": cur.get("temperature_2m"),
        "wind_speed_ms": cur.get("wind_speed_10m"),
    }


async def run_context_scout(lat: float | None, lng: float | None) -> dict:
    if lat is None or lng is None:
        return {"sun": None, "weather": None, "place": None}

    loop = asyncio.get_event_loop()
    sun_coro = loop.run_in_executor(None, _get_sun, lat, lng)
    results = await asyncio.gather(sun_coro, _get_weather(lat, lng), return_exceptions=True)

    sun = results[0] if not isinstance(results[0], BaseException) else None
    weather = results[1] if not isinstance(results[1], BaseException) else None

    if isinstance(results[0], BaseException):
        print(f"context_scout sun_error error={results[0]!r}", flush=True)
    if isinstance(results[1], BaseException):
        print(f"context_scout weather_error error={results[1]!r}", flush=True)

    return {"sun": sun, "weather": weather, "place": None}
