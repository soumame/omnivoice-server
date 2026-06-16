import asyncio
import sys
import types
from datetime import UTC, datetime

import numpy as np

from omnivoice_server.config import Settings
from omnivoice_server.runtime import OmniVoiceEngine
from omnivoice_server.schemas import Voice


class FakeOmniVoiceModel:
    def __init__(self):
        self.generate_calls = []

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


def test_clone_voice_uses_reference_audio_text_and_language():
    engine = OmniVoiceEngine(Settings(preload_model=False))
    model = FakeOmniVoiceModel()
    engine._model = model
    voice = make_clone_voice(updated_at=datetime(2026, 1, 1, tzinfo=UTC))

    synthesize(engine, voice)

    assert model.generate_calls[0]["ref_audio"] == "/tmp/ref.wav"
    assert model.generate_calls[0]["ref_text"] == "hello"
    assert model.generate_calls[0]["language"] == "en"
    assert "voice_clone_prompt" not in model.generate_calls[0]


def test_request_language_overrides_voice_language():
    engine = OmniVoiceEngine(Settings(preload_model=False))
    model = FakeOmniVoiceModel()
    engine._model = model
    voice = make_clone_voice(updated_at=datetime(2026, 1, 1, tzinfo=UTC))

    asyncio.run(
        engine.synthesize(
            text="test",
            voice=voice,
            num_step=32,
            speed=1.0,
            duration=None,
            language_id="ja",
        )
    )

    assert model.generate_calls[0]["language"] == "ja"


def test_model_load_disables_asr(monkeypatch):
    from_pretrained_calls = []

    class FakeCuda:
        @staticmethod
        def is_available():
            return False

    class FakeMps:
        @staticmethod
        def is_available():
            return False

    class FakeOmniVoice:
        @staticmethod
        def from_pretrained(model_name, **kwargs):
            from_pretrained_calls.append((model_name, kwargs))
            return FakeOmniVoiceModel()

    monkeypatch.setitem(
        sys.modules,
        "torch",
        types.SimpleNamespace(
            cuda=FakeCuda(),
            backends=types.SimpleNamespace(mps=FakeMps()),
            float16="float16",
        ),
    )
    monkeypatch.setitem(
        sys.modules,
        "omnivoice",
        types.SimpleNamespace(OmniVoice=FakeOmniVoice),
    )

    engine = OmniVoiceEngine(Settings(preload_model=False, model_name="test-model"))

    model, device_map = engine._load_sync()

    assert isinstance(model, FakeOmniVoiceModel)
    assert device_map == "cpu"
    assert from_pretrained_calls == [
        ("test-model", {"device_map": "cpu", "load_asr": False})
    ]
