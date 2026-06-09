from omnivoice_server.store import UploadedAudio, VoiceStore


def test_upsert_and_list_clone_voice(tmp_path):
    store = VoiceStore(tmp_path / "voices.json", tmp_path)

    voice = store.upsert(
        voice_id="sample",
        name="Sample",
        ref_audio=UploadedAudio(filename="ref.wav", content=b"RIFF"),
        ref_text="hello",
        instruct=None,
        language_id="en",
    )

    assert voice.voice_id == "sample"
    assert voice.mode == "clone"
    assert voice.ref_audio_path is not None
    assert store.get("sample") == voice
    assert store.list() == [voice]


def test_upsert_design_voice(tmp_path):
    store = VoiceStore(tmp_path / "voices.json", tmp_path)

    voice = store.upsert(
        voice_id="designed",
        name="Designed",
        ref_audio=None,
        ref_text=None,
        instruct="female, low pitch",
        language_id=None,
    )

    assert voice.mode == "design"
    assert voice.instruct == "female, low pitch"


def test_upsert_requires_exactly_one_voice_source(tmp_path):
    store = VoiceStore(tmp_path / "voices.json", tmp_path)

    try:
        store.upsert(
            voice_id="bad",
            name="Bad",
            ref_audio=None,
            ref_text=None,
            instruct=None,
            language_id=None,
        )
    except ValueError as exc:
        assert "exactly one" in str(exc)
    else:
        raise AssertionError("expected ValueError")

