import asyncio
from datetime import UTC, datetime, timedelta

import numpy as np

from omnivoice_server.config import Settings
from omnivoice_server.runtime import OmniVoiceEngine
from omnivoice_server.schemas import Voice


class FakeOmniVoiceModel:
    def __init__(self):
        self.created_prompts = []
        self.generate_calls = []

    def create_voice_clone_prompt(self, *, ref_audio, ref_text):
        prompt = object()
        self.created_prompts.append(
            {"prompt": prompt, "ref_audio": ref_audio, "ref_text": ref_text}
        )
        return prompt

    def generate(self, **kwargs):
        self.generate_calls.append(kwargs)
        return np.zeros(16, dtype=np.float32)


def make_clone_voice(*, updated_at: datetime) -> Voice:
    return Voice(
        voice_id="sample",
        name="Sample",
        mode="clone",
        ref_audio_path="/tmp/ref.wav",
        ref_text="hello",
        instruct=None,
        language_id="en",
        created_at=datetime(2026, 1, 1, tzinfo=UTC),
        updated_at=updated_at,
    )


def synthesize(engine: OmniVoiceEngine, voice: Voice):
    return asyncio.run(
        engine.synthesize(
            text="test",
            voice=voice,
            num_step=32,
            speed=1.0,
            duration=None,
            language_id=None,
        )
    )


def test_clone_voice_prompt_is_cached_per_voice():
    engine = OmniVoiceEngine(Settings(preload_model=False))
    model = FakeOmniVoiceModel()
    engine._model = model
    voice = make_clone_voice(updated_at=datetime(2026, 1, 1, tzinfo=UTC))

    synthesize(engine, voice)
    synthesize(engine, voice)

    assert len(model.created_prompts) == 1
    assert len(model.generate_calls) == 2
    assert model.generate_calls[0]["voice_clone_prompt"] is model.created_prompts[0][
        "prompt"
    ]
    assert "ref_audio" not in model.generate_calls[0]
    assert "ref_text" not in model.generate_calls[0]


def test_clone_voice_prompt_cache_invalidates_when_voice_changes():
    engine = OmniVoiceEngine(Settings(preload_model=False))
    model = FakeOmniVoiceModel()
    engine._model = model
    updated_at = datetime(2026, 1, 1, tzinfo=UTC)

    synthesize(engine, make_clone_voice(updated_at=updated_at))
    synthesize(engine, make_clone_voice(updated_at=updated_at + timedelta(seconds=1)))

    assert len(model.created_prompts) == 2
    assert len(engine._voice_prompt_cache) == 1
