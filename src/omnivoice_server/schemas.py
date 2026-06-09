from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


VoiceMode = Literal["clone", "design"]


class Voice(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    voice_id: str = Field(..., pattern=r"^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$")
    name: str
    mode: VoiceMode
    ref_audio_path: str | None = None
    ref_text: str | None = None
    instruct: str | None = None
    language_id: str | None = None
    created_at: datetime
    updated_at: datetime


class VoiceListResponse(BaseModel):
    voices: list[Voice]


class TTSRequest(BaseModel):
    text: str = Field(..., min_length=1)
    voice_id: str = Field(..., pattern=r"^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$")
    num_step: int = Field(default=32, ge=1, le=128)
    speed: float | None = Field(default=1.0, gt=0.1, le=4.0)
    duration: float | None = Field(default=None, gt=0.0, le=120.0)
    language_id: str | None = None


class HealthResponse(BaseModel):
    ok: bool
    ready: bool
    model_name: str
    device_map: str
    voices: int


class ErrorResponse(BaseModel):
    detail: str

