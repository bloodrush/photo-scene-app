from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class PhotoAssessment(BaseModel):
    photo_number: int
    usable: bool
    reason: str  # "ok" if usable, otherwise why not


class SceneAnalysis(BaseModel):
    light_quality: str
    background: str
    obstacles: list[str]
    usable_spots: list[str]
    crowd_level: Literal["empty", "sparse", "moderate", "busy"]
    photos: list[PhotoAssessment]


class ShotCard(BaseModel):
    card_number: int
    environment: list[str] = Field(max_length=4)
    posing: list[str] = Field(max_length=3)
    camera: list[str] = Field(max_length=3)
