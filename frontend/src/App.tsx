import {
  AudioWaveformIcon,
  Badge,
  Box,
  Button,
  CircleStopIcon,
  DownloadIcon,
  Field,
  FileInput,
  Grid,
  Heading,
  HStack,
  Input,
  MicIcon,
  NativeSelect,
  PlayIcon,
  RadioIcon,
  RefreshCwIcon,
  SegmentedControl,
  Stack,
  Text,
  Textarea,
  Trash2Icon,
  UploadIcon,
  WandSparklesIcon,
  Wrap,
} from "@yamada-ui/react";
import type { ChangeEvent, FormEvent } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import "./App.css";

type VoiceMode = "clone" | "design";
type CreateMode = "clone" | "record" | "design";

type Voice = {
  voice_id: string;
  name: string;
  mode: VoiceMode;
  ref_audio_path: string | null;
  ref_text: string | null;
  instruct: string | null;
  language_id: string | null;
  created_at: string;
  updated_at: string;
};

type VoiceListResponse = {
  voices: Voice[];
};

type HealthResponse = {
  ok: boolean;
  ready: boolean;
  model_name: string;
  device_map: string;
  voices: number;
};

type ApiError = {
  detail?: string;
};

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "";
const VOICE_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/;
const SAMPLE_TEXT = "こんにちは。OmniVoice の音声合成テストです。";
const RECORDING_SAMPLE_TEXT =
  "こんにちは。今日はx月x日です。オムニボイスを使って自分の声のクローンを作成します。";

async function parseApiError(response: Response) {
  try {
    const body = (await response.json()) as ApiError;

    return body.detail ?? `${response.status} ${response.statusText}`;
  } catch {
    return `${response.status} ${response.statusText}`;
  }
}

async function fetchJson<T>(path: string): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`);

  if (!response.ok) throw new Error(await parseApiError(response));

  return response.json() as Promise<T>;
}

function normalizeOptional(value: string) {
  const trimmed = value.trim();

  return trimmed.length > 0 ? trimmed : undefined;
}

function getRecordingMimeType() {
  if (typeof MediaRecorder === "undefined") return "";

  return (
    [
      "audio/webm;codecs=opus",
      "audio/webm",
      "audio/mp4",
      "audio/mpeg",
    ].find((type) => MediaRecorder.isTypeSupported(type)) ?? ""
  );
}

function getRecordingExtension(mimeType: string) {
  if (mimeType.includes("mp4")) return ".m4a";
  if (mimeType.includes("mpeg")) return ".mp3";
  if (mimeType.includes("ogg")) return ".ogg";
  if (mimeType.includes("wav")) return ".wav";

  return ".webm";
}

function App() {
  const [voices, setVoices] = useState<Voice[]>([]);
  const [selectedVoiceId, setSelectedVoiceId] = useState("");
  const [ttsText, setTtsText] = useState(SAMPLE_TEXT);
  const [languageId, setLanguageId] = useState("");
  const [speed, setSpeed] = useState("1.0");
  const [numStep, setNumStep] = useState("16");
  const [duration, setDuration] = useState("");
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioFilename, setAudioFilename] = useState("omnivoice.wav");
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loadingVoices, setLoadingVoices] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [savingVoice, setSavingVoice] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [createMode, setCreateMode] = useState<CreateMode>("clone");
  const [voiceId, setVoiceId] = useState("");
  const [voiceName, setVoiceName] = useState("");
  const [voiceLanguageId, setVoiceLanguageId] = useState("");
  const [refText, setRefText] = useState("");
  const [recordingText, setRecordingText] = useState(RECORDING_SAMPLE_TEXT);
  const [instruct, setInstruct] = useState("female, calm, natural pace");
  const [refAudio, setRefAudio] = useState<File[] | undefined>();
  const [isRecording, setIsRecording] = useState(false);
  const [recordedAudioBlob, setRecordedAudioBlob] = useState<Blob | null>(null);
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
  const [recordingError, setRecordingError] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordingChunksRef = useRef<BlobPart[]>([]);
  const recordingStreamRef = useRef<MediaStream | null>(null);

  const selectedVoice = useMemo(
    () => voices.find((voice) => voice.voice_id === selectedVoiceId) ?? null,
    [selectedVoiceId, voices],
  );

  const voiceItems = useMemo(
    () =>
      voices.map((voice) => ({
        label: `${voice.name} (${voice.voice_id})`,
        value: voice.voice_id,
      })),
    [voices],
  );

  const canGenerate =
    selectedVoiceId.length > 0 &&
    ttsText.trim().length > 0 &&
    !generating &&
    !loadingVoices;

  const canSaveVoice =
    voiceId.trim().length > 0 &&
    voiceName.trim().length > 0 &&
    VOICE_ID_PATTERN.test(voiceId.trim()) &&
    !savingVoice &&
    (createMode === "design"
      ? instruct.trim().length > 0
      : createMode === "record"
        ? recordingText.trim().length > 0 &&
          Boolean(recordedAudioBlob) &&
          !isRecording
        : refText.trim().length > 0 && Boolean(refAudio?.[0]));

  const canUseRecorder =
    typeof navigator !== "undefined" &&
    typeof navigator.mediaDevices !== "undefined" &&
    "getUserMedia" in navigator.mediaDevices &&
    typeof MediaRecorder !== "undefined";

  function releaseRecordingStream() {
    recordingStreamRef.current?.getTracks().forEach((track) => track.stop());
    recordingStreamRef.current = null;
  }

  async function loadServerState() {
    setLoadingVoices(true);
    setError(null);

    try {
      const [voiceList, healthResponse] = await Promise.all([
        fetchJson<VoiceListResponse>("/v1/voices"),
        fetchJson<HealthResponse>("/healthz"),
      ]);

      setVoices(voiceList.voices);
      setHealth(healthResponse);

      setSelectedVoiceId((current) => {
        if (
          current &&
          voiceList.voices.some((voice) => voice.voice_id === current)
        )
          return current;

        return voiceList.voices[0]?.voice_id ?? "";
      });
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "API に接続できませんでした。",
      );
    } finally {
      setLoadingVoices(false);
    }
  }

  useEffect(() => {
    void loadServerState();
  }, []);

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  useEffect(() => {
    return () => {
      if (recordedAudioUrl) URL.revokeObjectURL(recordedAudioUrl);
    };
  }, [recordedAudioUrl]);

  useEffect(() => {
    return () => {
      if (recorderRef.current?.state === "recording") recorderRef.current.stop();
      releaseRecordingStream();
    };
  }, []);

  async function handleGenerate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!canGenerate) return;

    setGenerating(true);
    setError(null);
    setMessage(null);

    try {
      const payload = {
        text: ttsText.trim(),
        voice_id: selectedVoiceId,
        num_step: Number(numStep),
        speed: Number(speed),
        ...(normalizeOptional(duration) ? { duration: Number(duration) } : {}),
        ...(normalizeOptional(languageId)
          ? { language_id: languageId.trim() }
          : {}),
      };

      const response = await fetch(`${API_BASE_URL}/v1/tts`, {
        body: JSON.stringify(payload),
        headers: { "content-type": "application/json" },
        method: "POST",
      });

      if (!response.ok) throw new Error(await parseApiError(response));

      const audio = await response.blob();
      const nextUrl = URL.createObjectURL(audio);

      setAudioUrl((current) => {
        if (current) URL.revokeObjectURL(current);

        return nextUrl;
      });
      setAudioFilename(`${selectedVoiceId || "omnivoice"}.wav`);
      setMessage("音声を生成しました。");
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "音声生成に失敗しました。",
      );
    } finally {
      setGenerating(false);
    }
  }

  async function handleSaveVoice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!canSaveVoice) return;

    setSavingVoice(true);
    setError(null);
    setMessage(null);

    try {
      const form = new FormData();
      const normalizedVoiceId = voiceId.trim();

      form.set("voice_id", normalizedVoiceId);
      form.set("name", voiceName.trim());

      const normalizedLanguage = normalizeOptional(voiceLanguageId);
      if (normalizedLanguage) form.set("language_id", normalizedLanguage);

      if (createMode === "clone") {
        form.set("ref_text", refText.trim());
        form.set("ref_audio", refAudio?.[0] as File);
      } else if (createMode === "record") {
        const audioBlob = recordedAudioBlob as Blob;
        const mimeType = audioBlob.type || "audio/webm";
        const recordingFile = new File(
          [audioBlob],
          `reference${getRecordingExtension(mimeType)}`,
          { type: mimeType },
        );

        form.set("ref_text", recordingText.trim());
        form.set("ref_audio", recordingFile);
      } else {
        form.set("instruct", instruct.trim());
      }

      const response = await fetch(`${API_BASE_URL}/v1/voices`, {
        body: form,
        method: "POST",
      });

      if (!response.ok) throw new Error(await parseApiError(response));

      const created = (await response.json()) as Voice;

      setMessage(`${created.name} を保存しました。`);
      setSelectedVoiceId(created.voice_id);
      setVoiceId("");
      setVoiceName("");
      setVoiceLanguageId("");
      setRefText("");
      setRecordingText(RECORDING_SAMPLE_TEXT);
      setInstruct("female, calm, natural pace");
      setRefAudio(undefined);
      setRecordedAudioBlob(null);
      setRecordedAudioUrl(null);
      setRecordingError(null);
      await loadServerState();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "音声の保存に失敗しました。",
      );
    } finally {
      setSavingVoice(false);
    }
  }

  function handleVoiceIdChange(event: ChangeEvent<HTMLInputElement>) {
    setVoiceId(event.target.value.replaceAll(" ", "_"));
  }

  async function startRecording() {
    if (!canUseRecorder || isRecording) return;

    setRecordingError(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = getRecordingMimeType();
      const recorder = new MediaRecorder(
        stream,
        mimeType ? { mimeType } : undefined,
      );

      recordingStreamRef.current = stream;
      recordingChunksRef.current = [];
      recorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) recordingChunksRef.current.push(event.data);
      };

      recorder.onerror = () => {
        setRecordingError("録音中にエラーが発生しました。");
        setIsRecording(false);
        releaseRecordingStream();
      };

      recorder.onstop = () => {
        const blob = new Blob(recordingChunksRef.current, {
          type: recorder.mimeType || mimeType || "audio/webm",
        });

        if (blob.size === 0) {
          setRecordedAudioBlob(null);
          setRecordedAudioUrl(null);
          setRecordingError("録音データが空です。もう一度録音してください。");
          setIsRecording(false);
          releaseRecordingStream();

          return;
        }

        const nextUrl = URL.createObjectURL(blob);

        setRecordedAudioBlob(blob);
        setRecordedAudioUrl(nextUrl);
        setIsRecording(false);
        releaseRecordingStream();
      };

      recorder.start();
      setRecordedAudioBlob(null);
      setRecordedAudioUrl(null);
      setIsRecording(true);
    } catch (caught) {
      setRecordingError(
        caught instanceof Error
          ? caught.message
          : "マイクを開始できませんでした。",
      );
      setIsRecording(false);
      releaseRecordingStream();
    }
  }

  function stopRecording() {
    if (recorderRef.current?.state === "recording") {
      recorderRef.current.stop();
    }
  }

  function discardRecording() {
    if (isRecording) return;

    setRecordedAudioBlob(null);
    setRecordedAudioUrl(null);
    setRecordingError(null);
  }

  return (
    <Box as="main" className="app-shell">
      <Box as="section" className="workspace-panel output-panel">
        <Stack gap="lg" h="full">
          <HStack
            alignItems="start"
            justifyContent="space-between"
            gap="md"
            flexWrap="wrap"
          >
            <Stack gap="xs">
              <HStack gap="sm">
                <AudioWaveformIcon fontSize="2xl" color="blue.600" />
                <Heading as="h1" size="xl">
                  OmniVoice Console
                </Heading>
              </HStack>
              <Text color="gray.600">
                声を選び、文章を入力して WAV を生成します。
              </Text>
            </Stack>

            <HStack gap="sm" flexWrap="wrap">
              <Badge
                colorScheme={health?.ready ? "success" : "warning"}
                variant="subtle"
              >
                {health?.ready ? "Ready" : "Warming"}
              </Badge>
              {health ? (
                <Badge variant="surface">{health.model_name}</Badge>
              ) : null}
              <Button
                size="sm"
                variant="outline"
                startIcon={<RefreshCwIcon />}
                loading={loadingVoices}
                onClick={() => void loadServerState()}
              >
                更新
              </Button>
            </HStack>
          </HStack>

          {error ? (
            <Box className="notice notice-error">
              <Text>{error}</Text>
            </Box>
          ) : null}

          {message ? (
            <Box className="notice notice-success">
              <Text>{message}</Text>
            </Box>
          ) : null}

          <Box
            as="form"
            className="tts-form"
            onSubmit={(event) => void handleGenerate(event)}
          >
            <Grid className="tts-grid">
              <Stack gap="md">
                <Field.Root label="声">
                  <NativeSelect.Root
                    disabled={loadingVoices || voices.length === 0}
                    items={voiceItems}
                    placeholder={loadingVoices ? "読み込み中" : "声を選択"}
                    value={selectedVoiceId}
                    onChange={(event) => setSelectedVoiceId(event.target.value)}
                  />
                </Field.Root>

                <Field.Root label="読み上げ内容">
                  <Textarea
                    minH="150px"
                    placeholder="読み上げる文章を入力"
                    resize="vertical"
                    value={ttsText}
                    onChange={(event) => setTtsText(event.target.value)}
                  />
                </Field.Root>
              </Stack>

              <Stack gap="md">
                <Grid className="settings-grid">
                  <Field.Root label="Speed">
                    <Input
                      max="4"
                      min="0.2"
                      step="0.1"
                      type="number"
                      value={speed}
                      onChange={(event) => setSpeed(event.target.value)}
                    />
                  </Field.Root>

                  <Field.Root label="Steps">
                    <Input
                      max="128"
                      min="1"
                      step="1"
                      type="number"
                      value={numStep}
                      onChange={(event) => setNumStep(event.target.value)}
                    />
                  </Field.Root>

                  <Field.Root label="Duration">
                    <Input
                      max="120"
                      min="0.1"
                      placeholder="auto"
                      step="0.1"
                      type="number"
                      value={duration}
                      onChange={(event) => setDuration(event.target.value)}
                    />
                  </Field.Root>

                  <Field.Root label="Language">
                    <Input
                      placeholder={selectedVoice?.language_id ?? "auto"}
                      value={languageId}
                      onChange={(event) => setLanguageId(event.target.value)}
                    />
                  </Field.Root>
                </Grid>

                <Box className="audio-console">
                  <HStack
                    justifyContent="space-between"
                    gap="md"
                    flexWrap="wrap"
                  >
                    <Stack gap="xs">
                      <Text className="console-label">出力</Text>
                      <Text color="gray.600">
                        {selectedVoice
                          ? `${selectedVoice.name} / ${selectedVoice.mode}`
                          : "利用できる声がありません"}
                      </Text>
                    </Stack>

                    <Button
                      colorScheme="blue"
                      loading={generating}
                      loadingMessage="生成中"
                      startIcon={<PlayIcon />}
                      type="submit"
                      disabled={!canGenerate}
                    >
                      生成
                    </Button>
                  </HStack>

                  <Box className="audio-player">
                    {audioUrl ? (
                      <>
                        <audio controls src={audioUrl} />
                        <Button
                          as="a"
                          download={audioFilename}
                          href={audioUrl}
                          variant="outline"
                          startIcon={<DownloadIcon />}
                        >
                          ダウンロード
                        </Button>
                      </>
                    ) : (
                      <Text color="gray.500">
                        生成後に再生とダウンロードができます。
                      </Text>
                    )}
                  </Box>
                </Box>

                <Wrap gap="xs">
                  {voices.map((voice) => (
                    <Badge
                      key={voice.voice_id}
                      colorScheme={voice.mode === "clone" ? "blue" : "emerald"}
                      variant={
                        voice.voice_id === selectedVoiceId ? "solid" : "subtle"
                      }
                    >
                      {voice.name}
                    </Badge>
                  ))}
                </Wrap>
              </Stack>
            </Grid>
          </Box>
        </Stack>
      </Box>

      <Box as="section" className="workspace-panel creator-panel">
        <Box as="form" onSubmit={(event) => void handleSaveVoice(event)}>
          <Stack gap="lg">
            <HStack
              alignItems="start"
              justifyContent="space-between"
              gap="md"
              flexWrap="wrap"
            >
              <Stack gap="xs">
                <HStack gap="sm">
                  <MicIcon fontSize="2xl" color="emerald.600" />
                  <Heading as="h2" size="lg">
                    音声作成ツール
                  </Heading>
                </HStack>
                <Text color="gray.600">
                  参照音声からのクローン、または指示文からのデザイン音声を作成します。
                </Text>
              </Stack>

              <SegmentedControl.Root
                colorScheme="emerald"
                value={createMode}
                onChange={(value) => setCreateMode(value as CreateMode)}
              >
                <SegmentedControl.Item value="clone">
                  <UploadIcon />
                  Upload
                </SegmentedControl.Item>
                <SegmentedControl.Item value="record">
                  <RadioIcon />
                  Record
                </SegmentedControl.Item>
                <SegmentedControl.Item value="design">
                  <WandSparklesIcon />
                  Design
                </SegmentedControl.Item>
              </SegmentedControl.Root>
            </HStack>

            <Grid className="creator-grid">
              <Stack gap="md">
                <Grid className="identity-grid">
                  <Field.Root
                    invalid={
                      voiceId.trim().length > 0 &&
                      !VOICE_ID_PATTERN.test(voiceId.trim())
                    }
                    label="Voice ID"
                    errorMessage="英数字で始め、英数字・_・.・- の64文字以内にしてください。"
                  >
                    <Input
                      placeholder="sample_voice"
                      value={voiceId}
                      onChange={handleVoiceIdChange}
                    />
                  </Field.Root>

                  <Field.Root label="表示名">
                    <Input
                      placeholder="Sample voice"
                      value={voiceName}
                      onChange={(event) => setVoiceName(event.target.value)}
                    />
                  </Field.Root>
                </Grid>

                <Field.Root label="Language ID">
                  <Input
                    placeholder="未指定ならモデル既定"
                    value={voiceLanguageId}
                    onChange={(event) => setVoiceLanguageId(event.target.value)}
                  />
                </Field.Root>
              </Stack>

              <Stack gap="md">
                {createMode === "clone" ? (
                  <>
                    <Field.Root label="参照音声">
                      <FileInput
                        accept="audio/*,.wav,.mp3,.m4a,.flac,.ogg"
                        placeholder="音声ファイルを選択"
                        value={refAudio}
                        onChange={setRefAudio}
                      />
                    </Field.Root>

                    <Field.Root label="参照音声の文字起こし">
                      <Textarea
                        minH="112px"
                        placeholder="参照音声で話している内容"
                        resize="vertical"
                        value={refText}
                        onChange={(event) => setRefText(event.target.value)}
                      />
                    </Field.Root>
                  </>
                ) : createMode === "record" ? (
                  <>
                    <Field.Root label="録音する例文">
                      <Textarea
                        minH="112px"
                        placeholder={RECORDING_SAMPLE_TEXT}
                        resize="vertical"
                        value={recordingText}
                        onChange={(event) =>
                          setRecordingText(event.target.value)
                        }
                      />
                    </Field.Root>

                    <Box className="recording-console">
                      <HStack
                        justifyContent="space-between"
                        gap="md"
                        flexWrap="wrap"
                      >
                        <Stack gap="xs">
                          <Text className="console-label">Recorder</Text>
                          <HStack gap="sm">
                            <Box
                              className={
                                isRecording
                                  ? "recording-status recording-status-live"
                                  : "recording-status"
                              }
                            />
                            <Text color="gray.600">
                              {isRecording
                                ? "録音中"
                                : recordedAudioBlob
                                  ? "録音済み"
                                  : "未録音"}
                            </Text>
                          </HStack>
                        </Stack>

                        <HStack gap="sm" flexWrap="wrap">
                          <Button
                            colorScheme={isRecording ? "red" : "emerald"}
                            disabled={!canUseRecorder}
                            startIcon={
                              isRecording ? <CircleStopIcon /> : <MicIcon />
                            }
                            type="button"
                            onClick={() =>
                              isRecording
                                ? stopRecording()
                                : void startRecording()
                            }
                          >
                            {isRecording ? "停止" : "録音開始"}
                          </Button>
                          <Button
                            disabled={isRecording || !recordedAudioBlob}
                            startIcon={<Trash2Icon />}
                            type="button"
                            variant="outline"
                            onClick={discardRecording}
                          >
                            破棄
                          </Button>
                        </HStack>
                      </HStack>

                      <Box className="audio-player recording-player">
                        {recordedAudioUrl ? (
                          <audio controls src={recordedAudioUrl} />
                        ) : (
                          <Text color="gray.500">
                            例文を読み上げて録音すると、ここで確認できます。
                          </Text>
                        )}
                      </Box>

                      {!canUseRecorder ? (
                        <Text color="red.600">
                          このブラウザでは録音機能を利用できません。
                        </Text>
                      ) : null}
                      {recordingError ? (
                        <Text color="red.600">{recordingError}</Text>
                      ) : null}
                    </Box>
                  </>
                ) : (
                  <Field.Root label="音声デザイン指示">
                    <Textarea
                      minH="176px"
                      placeholder="female, low pitch, warm tone"
                      resize="vertical"
                      value={instruct}
                      onChange={(event) => setInstruct(event.target.value)}
                    />
                  </Field.Root>
                )}
              </Stack>
            </Grid>

            <HStack justifyContent="space-between" gap="md" flexWrap="wrap">
              <Text color="gray.600">
                {createMode === "clone"
                  ? "参照音声と文字起こしを保存して TTS で利用します。"
                  : createMode === "record"
                    ? "例文を読み上げた録音を参照音声として保存します。"
                    : "指示文だけで新しい声を保存します。"}
              </Text>
              <Button
                colorScheme="emerald"
                loading={savingVoice}
                loadingMessage="保存中"
                startIcon={<MicIcon />}
                type="submit"
                disabled={!canSaveVoice}
              >
                声を保存
              </Button>
            </HStack>
          </Stack>
        </Box>
      </Box>
    </Box>
  );
}

export default App;
