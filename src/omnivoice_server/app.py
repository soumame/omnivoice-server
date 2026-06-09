from __future__ import annotations

from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from scalar_fastapi import AgentScalarConfig, get_scalar_api_reference

from .config import Settings, get_settings
from .runtime import OmniVoiceEngine
from .schemas import ErrorResponse, HealthResponse, TTSRequest, Voice, VoiceListResponse
from .store import UploadedAudio, VoiceStore


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    store = VoiceStore(settings.voices_file, settings.data_dir)
    engine = OmniVoiceEngine(settings)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.settings = settings
        app.state.voice_store = store
        app.state.engine = engine
        if settings.preload_model:
            await engine.load()
        yield

    app = FastAPI(
        title="OmniVoice API",
        version="0.1.0",
        description="OpenAPI-compatible TTS API for k2-fsa/OmniVoice.",
        lifespan=lifespan,
    )

    @app.get("/reference", include_in_schema=False)
    async def scalar_reference():
        return get_scalar_api_reference(
            openapi_url=app.openapi_url,
            title="OmniVoice API Reference",
            scalar_proxy_url="https://proxy.scalar.com",
            agent=AgentScalarConfig(disabled=True),
            telemetry=False,
        )

    @app.get("/scalar", include_in_schema=False)
    async def scalar_alias():
        return await scalar_reference()

    @app.get("/healthz", response_model=HealthResponse, tags=["system"])
    async def healthz() -> HealthResponse:
        return HealthResponse(
            ok=True,
            ready=engine.is_loaded,
            model_name=settings.model_name,
            device_map=engine.device_map,
            voices=len(store.list()),
        )

    @app.post(
        "/v1/voices",
        response_model=Voice,
        status_code=201,
        tags=["voices"],
        responses={400: {"model": ErrorResponse}},
    )
    async def add_voice(
        voice_id: Annotated[str, Form(description="Stable ID used by TTS requests.")],
        name: Annotated[str, Form(description="Human-readable voice name.")],
        ref_text: Annotated[
            str | None,
            Form(description="Transcript for the uploaded reference audio."),
        ] = None,
        instruct: Annotated[
            str | None,
            Form(description="Voice design prompt, e.g. 'female, low pitch'."),
        ] = None,
        language_id: Annotated[
            str | None,
            Form(description="Optional OmniVoice language ID."),
        ] = None,
        ref_audio: Annotated[
            UploadFile | None,
            File(description="Reference audio file for voice cloning."),
        ] = None,
    ) -> Voice:
        uploaded = None
        if ref_audio is not None:
            uploaded = UploadedAudio(
                filename=ref_audio.filename or "reference.wav",
                content=await ref_audio.read(),
            )
            if not uploaded.content:
                raise HTTPException(status_code=400, detail="ref_audio is empty")
        try:
            return store.upsert(
                voice_id=voice_id,
                name=name,
                ref_audio=uploaded,
                ref_text=ref_text,
                instruct=instruct,
                language_id=language_id,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.get("/v1/voices", response_model=VoiceListResponse, tags=["voices"])
    async def list_voices() -> VoiceListResponse:
        return VoiceListResponse(voices=store.list())

    @app.post(
        "/v1/tts",
        tags=["tts"],
        responses={
            200: {
                "content": {"audio/wav": {}},
                "description": "Generated WAV audio.",
            },
            400: {"model": ErrorResponse},
            404: {"model": ErrorResponse},
        },
    )
    async def tts(request: TTSRequest) -> Response:
        if len(request.text) > settings.max_text_chars:
            raise HTTPException(
                status_code=400,
                detail=f"text must be at most {settings.max_text_chars} characters",
            )

        voice = store.get(request.voice_id)
        if voice is None:
            raise HTTPException(status_code=404, detail="voice_id not found")

        audio = await engine.synthesize(
            text=request.text,
            voice=voice,
            num_step=request.num_step,
            speed=request.speed,
            duration=request.duration,
            language_id=request.language_id,
        )
        return Response(
            content=audio,
            media_type="audio/wav",
            headers={
                "content-disposition": f'inline; filename="{request.voice_id}.wav"',
            },
        )

    return app


app = create_app()

