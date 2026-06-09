from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="OMNIVOICE_", env_file=".env")

    model_name: str = "k2-fsa/OmniVoice"
    device_map: str = "auto"
    data_dir: Path = Path("data")
    voices_file: Path = Path("data/voices.json")
    preload_model: bool = True
    sample_rate: int = 24_000
    max_text_chars: int = Field(default=2_000, ge=1)


@lru_cache
def get_settings() -> Settings:
    return Settings()

