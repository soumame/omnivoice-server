from __future__ import annotations

import asyncio
from io import BytesIO

from .config import Settings
from .schemas import Voice


class OmniVoiceEngine:
    def __init__(self, settings: Settings):
        self.settings = settings
        self._model = None
        self._device_map: str | None = None
        self._load_lock = asyncio.Lock()
        self._generate_lock = asyncio.Lock()

    @property
    def is_loaded(self) -> bool:
        return self._model is not None

    @property
    def device_map(self) -> str:
        return self._device_map or self.settings.device_map

    async def load(self) -> None:
        if self._model is not None:
            return
        async with self._load_lock:
            if self._model is None:
                self._model, self._device_map = await asyncio.to_thread(self._load_sync)

    async def synthesize(
        self,
        *,
        text: str,
        voice: Voice,
        num_step: int,
        speed: float | None,
        duration: float | None,
        language_id: str | None,
    ) -> bytes:
        await self.load()
        async with self._generate_lock:
            return await asyncio.to_thread(
                self._synthesize_sync,
                text,
                voice,
                num_step,
                speed,
                duration,
                language_id,
            )

    def _load_sync(self):
        import torch
        from omnivoice import OmniVoice

        device_map = self._resolve_device_map(torch)
        kwargs = {"device_map": device_map}
        if device_map.startswith("cuda"):
            kwargs["dtype"] = torch.float16
        model = OmniVoice.from_pretrained(self.settings.model_name, **kwargs)
        return model, device_map

    def _synthesize_sync(
        self,
        text: str,
        voice: Voice,
        num_step: int,
        speed: float | None,
        duration: float | None,
        language_id: str | None,
    ) -> bytes:
        import soundfile as sf

        kwargs = {
            "text": text,
            "num_step": num_step,
        }
        if speed is not None and duration is None:
            kwargs["speed"] = speed
        if duration is not None:
            kwargs["duration"] = duration
        resolved_language = language_id or voice.language_id
        if resolved_language:
            kwargs["language_id"] = resolved_language

        if voice.mode == "clone":
            kwargs["ref_audio"] = voice.ref_audio_path
            if voice.ref_text:
                kwargs["ref_text"] = voice.ref_text
        elif voice.instruct:
            kwargs["instruct"] = voice.instruct

        audio = self._model.generate(**kwargs)
        first = audio[0] if isinstance(audio, list) else audio

        buffer = BytesIO()
        sf.write(buffer, first, self.settings.sample_rate, format="WAV")
        return buffer.getvalue()

    def _resolve_device_map(self, torch_module) -> str:
        if self.settings.device_map != "auto":
            return self.settings.device_map
        if torch_module.cuda.is_available():
            return "cuda:0"
        mps = getattr(torch_module.backends, "mps", None)
        if mps is not None and mps.is_available():
            return "mps"
        return "cpu"

