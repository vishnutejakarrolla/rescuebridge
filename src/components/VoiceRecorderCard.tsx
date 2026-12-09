import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Globe,
  Languages,
  Loader2,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import {
  getVoiceLanguageMeta,
  SUPPORTED_VOICE_LANGUAGES,
  type SupportedVoiceLanguageCode,
} from '../data/languages';
import { transcribeAudioApi, translateTranscriptApi } from '../utils/api';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface WindowWithSpeech extends Window {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
}

export interface RecordedAudioState {
  blob: Blob;
  mimeType: string;
  objectUrl: string;
  dataUrl: string | null;
  durationSeconds: number;
}

export interface MultilingualVoiceState {
  voiceLanguage: SupportedVoiceLanguageCode;
  detectedLanguage: string | null;
  originalTranscript: string;
  translatedTranscript: string;
}

interface VoiceRecorderCardProps {
  audioState: RecordedAudioState | null;
  transcript: string;
  voiceLanguage?: SupportedVoiceLanguageCode;
  detectedLanguage?: string | null;
  originalTranscript?: string;
  translatedTranscript?: string;
  onAudioChange: (nextAudio: RecordedAudioState | null) => void;
  onTranscriptChange: (nextTranscript: string) => void;
  onMultilingualChange?: (patch: Partial<MultilingualVoiceState>) => void;
}

function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return (
    /iPhone|iPad|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function isMobileBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return (
    isIOSDevice() ||
    /Android|webOS|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(
      navigator.userAgent || ''
    )
  );
}

function getAudioContextCtor(): typeof AudioContext | undefined {
  if (typeof window === 'undefined') return undefined;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext
  );
}

function encodeWavBlob(
  chunks: Float32Array[],
  inputSampleRate: number
): Blob | null {
  const totalSamples = chunks.reduce((sum, arr) => sum + arr.length, 0);
  if (totalSamples === 0) return null;

  const merged = new Float32Array(totalSamples);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }

  const targetSampleRate = inputSampleRate > 16000 ? 16000 : inputSampleRate;
  let samples: Float32Array;
  if (targetSampleRate === inputSampleRate) {
    samples = merged;
  } else {
    const ratio = inputSampleRate / targetSampleRate;
    const outLength = Math.max(1, Math.floor(merged.length / ratio));
    samples = new Float32Array(outLength);
    for (let i = 0; i < outLength; i += 1) {
      const pos = i * ratio;
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const nextIdx = Math.min(idx + 1, merged.length - 1);
      samples[i] = merged[idx] + (merged[nextIdx] - merged[idx]) * frac;
    }
  }

  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeAscii = (pos: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) {
      view.setUint8(pos + i, text.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, targetSampleRate, true);
  view.setUint32(28, targetSampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let writePos = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(
      writePos,
      clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff,
      true
    );
    writePos += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

function chooseSupportedAudioMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) {
    return undefined;
  }
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const isAppleWebKit =
    /iPhone|iPad|iPod/i.test(ua) ||
    (/Safari/i.test(ua) && !/Chrome|Chromium|Edg|Android/i.test(ua));

  const candidates = isAppleWebKit
    ? ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm']
    : [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/ogg;codecs=opus',
        'audio/mp4',
      ];

  return candidates.find((type) => MediaRecorder.isTypeSupported(type));
}

function blobToDataUrl(blob: Blob): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      const reader = new FileReader();
      reader.onload = () => {
        resolve(typeof reader.result === 'string' ? reader.result : null);
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    } catch {
      resolve(null);
    }
  });
}

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mm = String(Math.floor(safe / 60)).padStart(2, '0');
  const ss = String(safe % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function VoiceRecorderCard({
  audioState,
  transcript,
  voiceLanguage = 'en',
  detectedLanguage = null,
  originalTranscript,
  translatedTranscript = '',
  onAudioChange,
  onTranscriptChange,
  onMultilingualChange,
}: VoiceRecorderCardProps) {
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordingModeRef = useRef<'mediarecorder' | 'webaudio' | null>(null);
  const captureCtxRef = useRef<AudioContext | null>(null);
  const captureSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const captureProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const captureGainRef = useRef<GainNode | null>(null);
  const pcmChunksRef = useRef<Float32Array[]>([]);
  const isCapturePausedRef = useRef(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const webAudioCtxRef = useRef<AudioContext | null>(null);
  const webAudioSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const webAudioTimerRef = useRef<number | null>(null);

  const activeSegmentStartRef = useRef<number>(0);
  const accumulatedMsRef = useRef<number>(0);
  const localOrigRef = useRef<string>(originalTranscript ?? transcript);
  localOrigRef.current = originalTranscript ?? transcript;

  const [localOrigText, setLocalOrigText] = useState(
    originalTranscript ?? transcript
  );
  const [localTransText, setLocalTransText] = useState(translatedTranscript);
  const [localDetectedLang, setLocalDetectedLang] = useState<string | null>(
    detectedLanguage
  );

  useEffect(() => {
    if (originalTranscript !== undefined) setLocalOrigText(originalTranscript);
  }, [originalTranscript]);

  useEffect(() => {
    setLocalTransText(translatedTranscript);
  }, [translatedTranscript]);

  useEffect(() => {
    setLocalDetectedLang(detectedLanguage);
  }, [detectedLanguage]);

  const [isRecording, setIsRecording] = useState(false);
  const [isRecordingPaused, setIsRecordingPaused] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [interimText, setInterimText] = useState('');
  const [recorderError, setRecorderError] = useState<string | null>(null);
  const [transcriptNotice, setTranscriptNotice] = useState<string | null>(null);
  const [isTranscribingServer, setIsTranscribingServer] = useState(false);
  const [isTranslatingServer, setIsTranslatingServer] = useState(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackTime, setPlaybackTime] = useState(0);
  const [playbackDuration, setPlaybackDuration] = useState(0);

  const langMeta = getVoiceLanguageMeta(voiceLanguage);

  const recordingSupported =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    (typeof MediaRecorder !== 'undefined' || Boolean(getAudioContextCtor()));

  const speechCtor =
    typeof window !== 'undefined'
      ? (window as WindowWithSpeech).SpeechRecognition ||
        (window as WindowWithSpeech).webkitSpeechRecognition
      : undefined;

  useEffect(() => {
    if (!isRecording || isRecordingPaused) return;
    const interval = window.setInterval(() => {
      const totalMs =
        accumulatedMsRef.current + (Date.now() - activeSegmentStartRef.current);
      setRecordingSeconds(Math.floor(totalMs / 1000));
    }, 500);
    return () => window.clearInterval(interval);
  }, [isRecording, isRecordingPaused]);

  const stopWebAudioFallback = () => {
    if (webAudioTimerRef.current !== null) {
      window.clearInterval(webAudioTimerRef.current);
      webAudioTimerRef.current = null;
    }
    if (webAudioSourceRef.current) {
      try {
        webAudioSourceRef.current.stop();
      } catch {
        // Ignore already stopped
      }
      webAudioSourceRef.current.disconnect();
      webAudioSourceRef.current = null;
    }
    if (webAudioCtxRef.current) {
      void webAudioCtxRef.current.close().catch(() => {});
      webAudioCtxRef.current = null;
    }
  };

  useEffect(() => {
    stopWebAudioFallback();
    setIsPlaying(false);
    setPlaybackTime(0);
    setPlaybackDuration(audioState?.durationSeconds ?? 0);
  }, [audioState]);

  const teardownWebAudioCapture = async (): Promise<number> => {
    const sampleRate = captureCtxRef.current?.sampleRate ?? 44100;
    if (captureProcessorRef.current) {
      captureProcessorRef.current.onaudioprocess = null;
      try {
        captureProcessorRef.current.disconnect();
      } catch {
        // Ignore
      }
      captureProcessorRef.current = null;
    }
    if (captureSourceRef.current) {
      try {
        captureSourceRef.current.disconnect();
      } catch {
        // Ignore
      }
      captureSourceRef.current = null;
    }
    if (captureGainRef.current) {
      try {
        captureGainRef.current.disconnect();
      } catch {
        // Ignore
      }
      captureGainRef.current = null;
    }
    if (captureCtxRef.current) {
      try {
        await captureCtxRef.current.close();
      } catch {
        // Ignore
      }
      captureCtxRef.current = null;
    }
    return sampleRate;
  };

  useEffect(() => {
    return () => {
      stopWebAudioFallback();
      void teardownWebAudioCapture();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // Ignore
        }
      }
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== 'inactive'
      ) {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore
        }
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      }
      if (audioElRef.current) {
        audioElRef.current.pause();
      }
    };
  }, []);

  const stopAllMediaTracks = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
  };

  const stopSpeechRecognition = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore
      }
      recognitionRef.current = null;
    }
    setInterimText('');
  };

  const updateOriginalAndMirror = (nextOriginal: string) => {
    setLocalOrigText(nextOriginal);
    onMultilingualChange?.({ originalTranscript: nextOriginal });
    onTranscriptChange(nextOriginal);
  };

  const startSpeechRecognition = () => {
    if (isMobileBrowser() || !speechCtor) {
      if (!speechCtor && !isMobileBrowser()) {
        setTranscriptNotice(
          'Live browser speech-to-text is unavailable here. Record your audio and click "Transcribe & Translate" after stopping.'
        );
      }
      return;
    }

    try {
      const recognition = new speechCtor();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = langMeta.bcp47;

      recognition.onresult = (event) => {
        let finalChunk = '';
        let interimChunk = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const text = result[0]?.transcript ?? '';
          if (result.isFinal) {
            finalChunk += text;
          } else {
            interimChunk += text;
          }
        }
        setInterimText(interimChunk.trim());

        if (finalChunk.trim()) {
          const current = localOrigRef.current;
          const sep =
            current.length > 0 &&
            !current.endsWith(' ') &&
            !current.endsWith('\n')
              ? ' '
              : '';
          updateOriginalAndMirror(`${current}${sep}${finalChunk.trim()}`);
        }
      };

      recognition.onerror = (event) => {
        if (event.error !== 'aborted') {
          setTranscriptNotice(
            `Live speech preview paused (${event.error}). Your audio recording is preserved—click "Transcribe & Translate" after stopping.`
          );
        }
        setInterimText('');
      };

      recognition.onend = () => {
        setInterimText('');
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      // Non-fatal: recorded audio & server transcription remain available
    }
  };

  const finalizeRecordingBlob = async (
    blob: Blob | null,
    mimeType: string,
    elapsedSec: number
  ) => {
    if (!blob || blob.size === 0) {
      setRecorderError(
        'The recording was empty. Please speak clearly into your microphone and try again.'
      );
      return;
    }

    const objectUrl = URL.createObjectURL(blob);
    const dataUrl =
      blob.size <= 5 * 1024 * 1024 ? await blobToDataUrl(blob) : null;

    onAudioChange({
      blob,
      mimeType,
      objectUrl,
      dataUrl,
      durationSeconds: elapsedSec,
    });
  };

  const startRecording = async () => {
    setRecorderError(null);
    setTranscriptNotice(null);
    stopWebAudioFallback();

    if (!recordingSupported) {
      setRecorderError(
        'Audio recording is not supported in this browser. You can still type your description below.'
      );
      return;
    }

    if (audioState) {
      URL.revokeObjectURL(audioState.objectUrl);
      onAudioChange(null);
    }

    const useWebAudioWav =
      isIOSDevice() || typeof MediaRecorder === 'undefined';

    let preUnlockedCtx: AudioContext | null = null;
    if (useWebAudioWav) {
      const AudioCtx = getAudioContextCtor();
      if (AudioCtx) {
        try {
          preUnlockedCtx = new AudioCtx();
          void preUnlockedCtx.resume().catch(() => {});
        } catch {
          preUnlockedCtx = null;
        }
      }
    }

    try {
      let stream: MediaStream;
      if (isIOSDevice()) {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } else {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        }
      }
      mediaStreamRef.current = stream;

      accumulatedMsRef.current = 0;
      activeSegmentStartRef.current = Date.now();
      isCapturePausedRef.current = false;
      setRecordingSeconds(0);
      setIsRecordingPaused(false);

      if (useWebAudioWav && preUnlockedCtx) {
        if (preUnlockedCtx.state === 'suspended') {
          await preUnlockedCtx.resume();
        }
        pcmChunksRef.current = [];
        const source = preUnlockedCtx.createMediaStreamSource(stream);
        const processor = preUnlockedCtx.createScriptProcessor(4096, 1, 1);
        const silentGain = preUnlockedCtx.createGain();
        silentGain.gain.value = 0;

        processor.onaudioprocess = (event) => {
          if (isCapturePausedRef.current) return;
          const channel = event.inputBuffer.getChannelData(0);
          if (channel && channel.length > 0) {
            pcmChunksRef.current.push(new Float32Array(channel));
          }
        };

        source.connect(processor);
        processor.connect(silentGain);
        silentGain.connect(preUnlockedCtx.destination);

        captureCtxRef.current = preUnlockedCtx;
        captureSourceRef.current = source;
        captureProcessorRef.current = processor;
        captureGainRef.current = silentGain;
        recordingModeRef.current = 'webaudio';
        setIsRecording(true);
        return;
      }

      if (preUnlockedCtx) {
        void preUnlockedCtx.close().catch(() => {});
      }

      const chosenMime = chooseSupportedAudioMime();
      let recorder: MediaRecorder;
      try {
        recorder = chosenMime
          ? new MediaRecorder(stream, { mimeType: chosenMime })
          : new MediaRecorder(stream);
      } catch {
        recorder = new MediaRecorder(stream);
      }

      chunksRef.current = [];
      recordingModeRef.current = 'mediarecorder';

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onerror = () => {
        setRecorderError(
          'An unexpected microphone error occurred while recording. Please try again or type your notes.'
        );
        recordingModeRef.current = null;
        stopSpeechRecognition();
        stopAllMediaTracks();
        setIsRecording(false);
        setIsRecordingPaused(false);
      };

      recorder.onstop = async () => {
        stopSpeechRecognition();
        const totalMs = isCapturePausedRef.current
          ? accumulatedMsRef.current
          : accumulatedMsRef.current +
            (Date.now() - activeSegmentStartRef.current);
        const elapsedSec = Math.max(1, Math.round(totalMs / 1000));

        setIsRecording(false);
        setIsRecordingPaused(false);
        isCapturePausedRef.current = false;
        recordingModeRef.current = null;

        const rawMime =
          chunksRef.current[0]?.type ||
          recorder.mimeType ||
          chosenMime ||
          'audio/webm';
        const blob = new Blob(chunksRef.current, { type: rawMime });
        chunksRef.current = [];
        stopAllMediaTracks();

        await finalizeRecordingBlob(blob, rawMime, elapsedSec);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      startSpeechRecognition();
    } catch (err) {
      if (preUnlockedCtx) {
        void preUnlockedCtx.close().catch(() => {});
      }
      recordingModeRef.current = null;
      stopAllMediaTracks();
      setIsRecording(false);
      setIsRecordingPaused(false);

      const errName = err instanceof DOMException ? err.name : '';
      if (
        errName === 'NotAllowedError' ||
        errName === 'PermissionDeniedError'
      ) {
        setRecorderError(
          'Microphone access was denied. Enable microphone permissions in your browser settings or type your description below.'
        );
      } else if (
        errName === 'NotFoundError' ||
        errName === 'DevicesNotFoundError'
      ) {
        setRecorderError(
          'No microphone was detected on this device. Please type your emergency details below.'
        );
      } else {
        setRecorderError(
          'Unable to access the microphone. You can type your emergency details below.'
        );
      }
    }
  };

  const pauseRecording = () => {
    if (!isRecording || isRecordingPaused) return;
    accumulatedMsRef.current += Date.now() - activeSegmentStartRef.current;
    isCapturePausedRef.current = true;
    stopSpeechRecognition();

    if (
      recordingModeRef.current === 'mediarecorder' &&
      mediaRecorderRef.current?.state === 'recording' &&
      typeof mediaRecorderRef.current.pause === 'function'
    ) {
      mediaRecorderRef.current.pause();
      setIsRecordingPaused(true);
      return;
    }

    if (recordingModeRef.current === 'webaudio' && captureCtxRef.current) {
      void captureCtxRef.current.suspend().catch(() => {});
      setIsRecordingPaused(true);
    }
  };

  const resumeRecording = () => {
    if (!isRecording || !isRecordingPaused) return;
    activeSegmentStartRef.current = Date.now();
    isCapturePausedRef.current = false;

    if (
      recordingModeRef.current === 'mediarecorder' &&
      mediaRecorderRef.current?.state === 'paused' &&
      typeof mediaRecorderRef.current.resume === 'function'
    ) {
      mediaRecorderRef.current.resume();
      setIsRecordingPaused(false);
      startSpeechRecognition();
      return;
    }

    if (recordingModeRef.current === 'webaudio' && captureCtxRef.current) {
      void captureCtxRef.current.resume().catch(() => {});
      setIsRecordingPaused(false);
    }
  };

  const stopRecording = () => {
    if (recordingModeRef.current === 'webaudio') {
      const totalMs = isCapturePausedRef.current
        ? accumulatedMsRef.current
        : accumulatedMsRef.current +
          (Date.now() - activeSegmentStartRef.current);
      const elapsedSec = Math.max(1, Math.round(totalMs / 1000));
      recordingModeRef.current = null;
      isCapturePausedRef.current = false;
      setIsRecording(false);
      setIsRecordingPaused(false);
      void (async () => {
        const sampleRate = await teardownWebAudioCapture();
        stopAllMediaTracks();
        const chunks = pcmChunksRef.current;
        pcmChunksRef.current = [];
        const wavBlob = encodeWavBlob(chunks, sampleRate);
        await finalizeRecordingBlob(wavBlob, 'audio/wav', elapsedSec);
      })();
      return;
    }

    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== 'inactive'
    ) {
      mediaRecorderRef.current.stop();
    } else {
      recordingModeRef.current = null;
      isCapturePausedRef.current = false;
      stopSpeechRecognition();
      stopAllMediaTracks();
      setIsRecording(false);
      setIsRecordingPaused(false);
    }
  };

  const handleDeleteRecording = () => {
    stopWebAudioFallback();
    if (audioElRef.current) {
      audioElRef.current.pause();
    }
    if (audioState) {
      URL.revokeObjectURL(audioState.objectUrl);
    }
    onAudioChange(null);
    setIsPlaying(false);
    setPlaybackTime(0);
    setPlaybackDuration(0);
    setTranscriptNotice(null);
    setRecorderError(null);
  };

  const handleRecordAgain = () => {
    handleDeleteRecording();
    void startRecording();
  };

  const playViaWebAudioFallback = async (blob: Blob): Promise<void> => {
    const AudioCtx = getAudioContextCtor();
    if (!AudioCtx) {
      throw new Error('Web Audio API unavailable');
    }

    stopWebAudioFallback();
    const ctx = new AudioCtx();
    webAudioCtxRef.current = ctx;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const arrayBuffer = await blob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const source = ctx.createBufferSource();
    source.buffer = decoded;
    source.connect(ctx.destination);
    webAudioSourceRef.current = source;

    const totalDur = decoded.duration || audioState?.durationSeconds || 1;
    setPlaybackDuration(totalDur);
    const startAt = Date.now();
    setIsPlaying(true);

    webAudioTimerRef.current = window.setInterval(() => {
      const elapsed = (Date.now() - startAt) / 1000;
      setPlaybackTime(Math.min(elapsed, totalDur));
    }, 150);

    source.onended = () => {
      stopWebAudioFallback();
      setIsPlaying(false);
      setPlaybackTime(0);
    };

    source.start(0);
  };

  const togglePlayPause = async () => {
    if (!audioState) return;
    setRecorderError(null);

    if (isPlaying) {
      stopWebAudioFallback();
      if (audioElRef.current) {
        audioElRef.current.pause();
      }
      setIsPlaying(false);
      return;
    }

    const el = audioElRef.current;
    if (el) {
      try {
        el.muted = false;
        el.volume = 1;
        if (el.readyState === 0) {
          el.load();
        }
        await el.play();
        setIsPlaying(true);
        return;
      } catch {
        if (audioState.dataUrl && el.src !== audioState.dataUrl) {
          try {
            el.src = audioState.dataUrl;
            el.load();
            await el.play();
            setIsPlaying(true);
            return;
          } catch {
            // Fall through to Web Audio API fallback
          }
        }
      }
    }

    try {
      await playViaWebAudioFallback(audioState.blob);
    } catch (err) {
      const detail = err instanceof Error ? err.message : '';
      setRecorderError(
        `Unable to play the recorded audio in this browser${detail ? ` (${detail})` : ''}. Try tapping the audio bar below or recording again.`
      );
      setIsPlaying(false);
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextTime = Number(e.target.value);
    setPlaybackTime(nextTime);
    if (audioElRef.current) {
      audioElRef.current.currentTime = nextTime;
    }
  };

  const handleServerTranscribe = async () => {
    if (!audioState) return;
    setIsTranscribingServer(true);
    setTranscriptNotice(null);
    try {
      const res = await transcribeAudioApi(
        audioState.blob,
        audioState.mimeType,
        langMeta.name
      );

      if (!res.original_transcript) {
        setTranscriptNotice(
          'No clear speech was detected in the recording. Your audio is preserved—you can play it back or type notes below.'
        );
      } else {
        setLocalDetectedLang(res.detected_language);
        setLocalOrigText(res.original_transcript);
        const translationText = res.english_translation ?? '';
        setLocalTransText(translationText);

        onMultilingualChange?.({
          detectedLanguage: res.detected_language,
          originalTranscript: res.original_transcript,
          translatedTranscript: translationText,
        });

        // Update written description with English translation if non-English, or original if English
        onTranscriptChange(translationText || res.original_transcript);
      }
    } catch (err) {
      setTranscriptNotice(
        err instanceof Error
          ? `${err.message} (Your audio recording is still saved.)`
          : 'Could not transcribe audio. Your recording is preserved.'
      );
    } finally {
      setIsTranscribingServer(false);
    }
  };

  const handleTranslateOriginal = async () => {
    const text = localOrigText.trim();
    if (!text) return;
    setIsTranslatingServer(true);
    setTranscriptNotice(null);
    try {
      const res = await translateTranscriptApi(text, langMeta.name);
      const nextTrans = res.english_translation ?? '';
      setLocalDetectedLang(res.detected_language);
      setLocalTransText(nextTrans);
      onMultilingualChange?.({
        detectedLanguage: res.detected_language,
        translatedTranscript: nextTrans,
      });
      if (nextTrans) {
        onTranscriptChange(nextTrans);
      } else {
        setTranscriptNotice(
          'Original text appears to be English already—no separate translation required.'
        );
      }
    } catch (err) {
      setTranscriptNotice(
        err instanceof Error
          ? `${err.message} (Original transcript is preserved.)`
          : 'Could not translate transcript right now.'
      );
    } finally {
      setIsTranslatingServer(false);
    }
  };

  const effectiveDuration =
    Number.isFinite(playbackDuration) && playbackDuration > 0
      ? playbackDuration
      : audioState?.durationSeconds ?? 0;

  const playableSrc = audioState?.objectUrl || audioState?.dataUrl || '';
  const canPauseResume =
    recordingModeRef.current === 'webaudio' ||
    (typeof MediaRecorder !== 'undefined' &&
      typeof MediaRecorder.prototype.pause === 'function');

  return (
    <div className="space-y-3.5 rounded-lg border border-[#E9EAE6] bg-[#F8F8F6] p-4 min-w-0 overflow-hidden">
      {/* Header & Recording Status */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Volume2 className="w-4 h-4 text-[#202522]" aria-hidden="true" />
          <span className="text-sm font-semibold text-[#202522]">
            Multilingual Voice Reporting
          </span>
        </div>

        {isRecording && (
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border text-xs font-semibold ${
              isRecordingPaused
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : 'bg-[#FDF1F0] text-[#D94A43] border-[#F2C7C4]'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                isRecordingPaused ? 'bg-amber-600' : 'bg-[#D94A43]'
              }`}
            />
            {isRecordingPaused ? 'Paused' : 'Recording'}{' '}
            {formatDuration(recordingSeconds)}
          </span>
        )}
        {!isRecording && audioState && (
          <span className="text-xs font-semibold text-[#3E6349] bg-[#F0F4F1] border border-[#D4DDD6] px-2.5 py-0.5 rounded-md">
            Recorded ({formatDuration(audioState.durationSeconds)})
          </span>
        )}
      </div>

      {/* Simple Language Selector (English, Hindi, Telugu, Punjabi) */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-medium text-[#202522]">
            <Globe className="w-3.5 h-3.5 text-[#3E6349]" aria-hidden="true" />
            Selected language: <strong>{langMeta.nativeLabel}</strong>
          </span>
          {localDetectedLang && localDetectedLang !== 'Unknown' && (
            <span className="px-2 py-0.5 rounded bg-[#FFFFFF] border border-[#E9EAE6] text-[11px] font-medium text-[#555A55]">
              Detected: <strong className="text-[#202522]">{localDetectedLang}</strong>
            </span>
          )}
        </div>

        <div
          role="group"
          aria-label="Select spoken language"
          className="flex flex-wrap gap-1.5"
        >
          {SUPPORTED_VOICE_LANGUAGES.map((lang) => {
            const selected = lang.code === voiceLanguage;
            return (
              <button
                key={lang.code}
                type="button"
                disabled={isRecording}
                aria-pressed={selected}
                onClick={() =>
                  onMultilingualChange?.({ voiceLanguage: lang.code })
                }
                className={`px-3 py-1.5 rounded-md border text-xs font-medium transition-colors cursor-pointer disabled:opacity-60 ${
                  selected
                    ? 'bg-[#202522] border-[#202522] text-white'
                    : 'bg-[#FFFFFF] border-[#E9EAE6] text-[#202522] hover:bg-[#F4F5F2]'
                }`}
              >
                {lang.nativeLabel}
              </button>
            );
          })}
        </div>
      </div>

      {/* Recording Controls (Start, Pause/Resume, Stop) */}
      {!audioState && (
        <div className="flex flex-wrap items-center gap-2.5">
          {!isRecording ? (
            <button
              type="button"
              onClick={() => void startRecording()}
              disabled={!recordingSupported}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#202522] hover:bg-[#323835] disabled:bg-[#D5D7D2] text-white text-sm font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed min-h-[42px]"
            >
              <Mic className="w-4 h-4" aria-hidden="true" />
              Start Recording
            </button>
          ) : (
            <>
              {canPauseResume &&
                (isRecordingPaused ? (
                  <button
                    type="button"
                    onClick={resumeRecording}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] hover:bg-[#F4F5F2] text-[#202522] text-sm font-semibold cursor-pointer min-h-[42px]"
                  >
                    <Play className="w-4 h-4" aria-hidden="true" />
                    Resume
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={pauseRecording}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] hover:bg-[#F4F5F2] text-[#202522] text-sm font-semibold cursor-pointer min-h-[42px]"
                  >
                    <Pause className="w-4 h-4" aria-hidden="true" />
                    Pause
                  </button>
                ))}
              <button
                type="button"
                onClick={stopRecording}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#D94A43] hover:bg-[#C23E37] text-white text-sm font-semibold transition-colors cursor-pointer min-h-[42px]"
              >
                <Square className="w-4 h-4 fill-current" aria-hidden="true" />
                Stop Recording ({formatDuration(recordingSeconds)})
              </button>
            </>
          )}
          <span className="text-xs text-[#555A55]">
            {isRecording
              ? 'Speak naturally in your selected language. Audio stays local until you submit.'
              : 'Speak in English, Hindi, Telugu, or Punjabi—playback, transcribe, and edit before submitting.'}
          </span>
        </div>
      )}

      {/* Playback & Transcribe Controls */}
      {audioState && !isRecording && (
        <div className="rounded-lg bg-[#FFFFFF] border border-[#E9EAE6] p-3.5 space-y-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => void togglePlayPause()}
              aria-label={isPlaying ? 'Pause recording' : 'Play recording'}
              className="w-10 h-10 rounded-lg bg-[#202522] hover:bg-[#323835] text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-current" aria-hidden="true" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" aria-hidden="true" />
              )}
            </button>

            <div className="flex-1 min-w-0 space-y-1">
              <input
                type="range"
                min={0}
                max={effectiveDuration > 0 ? effectiveDuration : 1}
                step={0.1}
                value={Math.min(playbackTime, effectiveDuration || 1)}
                onChange={handleSeek}
                aria-label="Audio playback progress"
                className="w-full accent-[#738477] cursor-pointer h-1.5"
              />
              <div className="flex items-center justify-between text-[11px] font-medium text-[#555A55]">
                <span>{formatDuration(playbackTime)}</span>
                <span>{formatDuration(effectiveDuration)}</span>
              </div>
            </div>
          </div>

          <audio
            ref={audioElRef}
            src={playableSrc}
            controls
            playsInline
            preload="auto"
            onLoadedMetadata={(e) => {
              const dur = e.currentTarget.duration;
              if (Number.isFinite(dur) && dur > 0) {
                setPlaybackDuration(dur);
              }
            }}
            onPlay={() => {
              setIsPlaying(true);
              setRecorderError(null);
            }}
            onPause={() => setIsPlaying(false)}
            onTimeUpdate={(e) => {
              setPlaybackTime(e.currentTarget.currentTime);
            }}
            onEnded={() => {
              setIsPlaying(false);
              setPlaybackTime(0);
            }}
            className="w-full h-10"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E9EAE6]">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleRecordAgain}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] hover:bg-[#F8F8F6] text-xs font-semibold text-[#202522] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Record Again
              </button>
              <button
                type="button"
                onClick={handleDeleteRecording}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#F2C7C4] bg-[#FDF1F0] hover:bg-[#FAE3E1] text-xs font-semibold text-[#D94A43] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Delete Recording
              </button>
            </div>

            <button
              type="button"
              disabled={isTranscribingServer}
              onClick={() => void handleServerTranscribe()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#F0F4F1] hover:bg-[#E3EAE4] text-[#202522] border border-[#D4DDD6] text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {isTranscribingServer ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Languages className="w-3.5 h-3.5 text-[#3E6349]" aria-hidden="true" />
              )}
              {isTranscribingServer
                ? 'Transcribing & Translating...'
                : 'Transcribe & Translate'}
            </button>
          </div>
        </div>
      )}

      {/* Editable Original Transcript + English Translation Boxes */}
      {(localOrigText || localTransText || audioState) && (
        <div className="space-y-3 pt-1">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="original-voice-transcript"
                className="text-xs font-semibold text-[#202522]"
              >
                Original Transcript{' '}
                {localDetectedLang && localDetectedLang !== 'Unknown'
                  ? `(${localDetectedLang})`
                  : `(${langMeta.name})`}{' '}
                <span className="font-normal text-[#555A55]">(editable)</span>
              </label>

              {localOrigText.trim().length > 0 && (
                <button
                  type="button"
                  disabled={isTranslatingServer}
                  onClick={() => void handleTranslateOriginal()}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#3E6349] hover:text-[#202522] cursor-pointer disabled:opacity-50"
                >
                  {isTranslatingServer && (
                    <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                  )}
                  {isTranslatingServer
                    ? 'Translating...'
                    : 'Translate to English'}
                </button>
              )}
            </div>
            <textarea
              id="original-voice-transcript"
              rows={2}
              value={localOrigText}
              onChange={(e) => updateOriginalAndMirror(e.target.value)}
              placeholder={`Transcript in ${langMeta.name} will appear here, or type/edit directly...`}
              className="w-full p-2.5 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] text-xs sm:text-sm text-[#202522] placeholder:text-[#686D68] focus-visible:ring-2 focus-visible:ring-[#202522]/30 focus:border-[#738477] leading-relaxed"
            />
          </div>

          {localTransText && (
            <div className="space-y-1.5">
              <label
                htmlFor="translated-voice-transcript"
                className="block text-xs font-semibold text-[#3E6349]"
              >
                English Translation{' '}
                <span className="font-normal text-[#555A55]">
                  (editable — original transcript preserved above)
                </span>
              </label>
              <textarea
                id="translated-voice-transcript"
                rows={2}
                value={localTransText}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  setLocalTransText(nextVal);
                  onMultilingualChange?.({ translatedTranscript: nextVal });
                  onTranscriptChange(nextVal || localOrigText);
                }}
                className="w-full p-2.5 rounded-lg border border-[#D4DDD6] bg-[#F0F4F1]/45 text-xs sm:text-sm text-[#202522] focus-visible:ring-2 focus-visible:ring-[#202522]/30 focus:border-[#738477] leading-relaxed"
              />
            </div>
          )}
        </div>
      )}

      {interimText && (
        <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 italic [overflow-wrap:anywhere]">
          Live speech preview: &ldquo;{interimText}&rdquo;
        </div>
      )}

      {recorderError && (
        <div
          role="alert"
          className="p-3 rounded-lg bg-[#FDF1F0] border border-[#F2C7C4] text-xs text-[#B83B35] flex items-start gap-2"
        >
          <AlertCircle
            className="w-4 h-4 shrink-0 mt-0.5 text-[#D94A43]"
            aria-hidden="true"
          />
          <span className="[overflow-wrap:anywhere]">{recorderError}</span>
        </div>
      )}

      {transcriptNotice && (
        <div
          role="status"
          className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2"
        >
          <AlertCircle
            className="w-4 h-4 shrink-0 mt-0.5 text-amber-700"
            aria-hidden="true"
          />
          <span className="[overflow-wrap:anywhere]">{transcriptNotice}</span>
        </div>
      )}
    </div>
  );
}
