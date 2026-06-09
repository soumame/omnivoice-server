# OmniVoice Server

FastAPI wrapper for `k2-fsa/OmniVoice`.

## Setup

```bash
uv sync
uv run omnivoice-server --host 127.0.0.1 --port 8000
```

The OpenAPI document is served at `/openapi.json`. Scalar API reference is
served at `/reference` and `/scalar`.

## Configuration

Environment variables:

```bash
OMNIVOICE_MODEL_NAME=k2-fsa/OmniVoice
OMNIVOICE_DEVICE_MAP=auto
OMNIVOICE_DATA_DIR=data
OMNIVOICE_VOICES_FILE=data/voices.json
OMNIVOICE_PRELOAD_MODEL=true
```

`OMNIVOICE_DEVICE_MAP=auto` selects CUDA, then MPS, then CPU.

## API

Add a cloned voice:

```bash
curl -X POST http://127.0.0.1:8000/v1/voices \
  -F voice_id=sample \
  -F name="Sample voice" \
  -F ref_text="Reference audio transcript" \
  -F ref_audio=@ref.wav
```

Add a designed voice:

```bash
curl -X POST http://127.0.0.1:8000/v1/voices \
  -F voice_id=british_female \
  -F name="British female" \
  -F instruct="female, low pitch, british accent"
```

List voices:

```bash
curl http://127.0.0.1:8000/v1/voices
```

Generate speech:

```bash
curl -X POST http://127.0.0.1:8000/v1/tts \
  -H "content-type: application/json" \
  -d '{"text":"Hello from OmniVoice.","voice_id":"sample","speed":1.0,"num_step":32}' \
  --output out.wav
```

## Start at Login on macOS

Use `launchd` for the OmniVoice API process. The included installer copies the
plist into `~/Library/LaunchAgents`, rewrites paths for this checkout, starts
the service, and keeps it running after login.

```bash
./install-launchd.sh
```

Useful commands:

```bash
./install-launchd.sh restart
./install-launchd.sh status
./install-launchd.sh logs
./install-launchd.sh uninstall
```

If `uv` is not on the default `launchd` path, pass it explicitly:

```bash
UV_BIN=/opt/homebrew/bin/uv ./install-launchd.sh
```

The plist sets `OMNIVOICE_PRELOAD_MODEL=false`, so boot remains light and the
model loads on the first TTS request. Change it to `true` if you want the model
loaded immediately after login.
