from fastapi.testclient import TestClient

from omnivoice_server.app import create_app
from omnivoice_server.config import Settings


def test_openapi_and_scalar_routes_exist(tmp_path):
    app = create_app(
        Settings(
            data_dir=tmp_path,
            voices_file=tmp_path / "voices.json",
            preload_model=False,
        )
    )
    with TestClient(app) as client:
        openapi = client.get("/openapi.json")
        scalar = client.get("/reference")

    assert openapi.status_code == 200
    assert "/v1/voices" in openapi.json()["paths"]
    assert "/v1/tts" in openapi.json()["paths"]
    assert scalar.status_code == 200


def test_voice_add_and_list(tmp_path):
    app = create_app(
        Settings(
            data_dir=tmp_path,
            voices_file=tmp_path / "voices.json",
            preload_model=False,
        )
    )
    with TestClient(app) as client:
        created = client.post(
            "/v1/voices",
            data={"voice_id": "sample", "name": "Sample", "ref_text": "hello"},
            files={"ref_audio": ("ref.wav", b"RIFF", "audio/wav")},
        )
        listed = client.get("/v1/voices")

    assert created.status_code == 201
    assert created.json()["voice_id"] == "sample"
    assert listed.json()["voices"][0]["voice_id"] == "sample"

