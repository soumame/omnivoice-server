from __future__ import annotations

import json
import re
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

from .schemas import Voice


VOICE_ID_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$")


@dataclass(frozen=True)
class UploadedAudio:
    filename: str
    content: bytes


class VoiceStore:
    def __init__(self, voices_file: Path, data_dir: Path):
        self.voices_file = voices_file
        self.data_dir = data_dir

    def list(self) -> list[Voice]:
        return sorted(self._load().values(), key=lambda voice: voice.voice_id)

    def get(self, voice_id: str) -> Voice | None:
        return self._load().get(voice_id)

    def upsert(
        self,
        *,
        voice_id: str,
        name: str,
        ref_audio: UploadedAudio | None,
        ref_text: str | None,
        instruct: str | None,
        language_id: str | None,
    ) -> Voice:
        if not VOICE_ID_RE.fullmatch(voice_id):
            raise ValueError("voice_id must match ^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$")
        if bool(ref_audio) == bool(instruct):
            raise ValueError("provide exactly one of ref_audio or instruct")

        voices = self._load()
        now = datetime.now(timezone.utc)
        existing = voices.get(voice_id)
        created_at = existing.created_at if existing else now
        ref_audio_path = existing.ref_audio_path if existing else None
        mode = "design"

        if ref_audio is not None:
            ref_audio_path = str(self._save_audio(voice_id, ref_audio))
            mode = "clone"

        voice = Voice(
            voice_id=voice_id,
            name=name,
            mode=mode,
            ref_audio_path=ref_audio_path,
            ref_text=ref_text,
            instruct=instruct,
            language_id=language_id,
            created_at=created_at,
            updated_at=now,
        )
        voices[voice_id] = voice
        self._save(voices)
        return voice

    def _load(self) -> dict[str, Voice]:
        if not self.voices_file.exists():
            return {}
        raw = json.loads(self.voices_file.read_text())
        return {item["voice_id"]: Voice.model_validate(item) for item in raw.get("voices", [])}

    def _save(self, voices: dict[str, Voice]) -> None:
        self.voices_file.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "voices": [
                voice.model_dump(mode="json")
                for voice in sorted(voices.values(), key=lambda item: item.voice_id)
            ]
        }
        tmp = self.voices_file.with_suffix(self.voices_file.suffix + ".tmp")
        tmp.write_text(json.dumps(payload, indent=2, ensure_ascii=True) + "\n")
        tmp.replace(self.voices_file)

    def _save_audio(self, voice_id: str, upload: UploadedAudio) -> Path:
        ext = Path(upload.filename).suffix.lower() or ".wav"
        voice_dir = self.data_dir / "voices" / voice_id
        voice_dir.mkdir(parents=True, exist_ok=True)
        audio_path = voice_dir / f"reference{ext}"
        audio_path.write_bytes(upload.content)
        return audio_path

