import React, { useEffect, useId, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Mic,
  Radio,
  RotateCcw,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import type { Language } from '../types/civic';
import { t } from '../i18n/translations';
import {
  formatRecordingDuration,
  normalizeAudioMimeType,
  validateAudioInputFile,
} from '../utils/exportAndSecurity';
import { getSpeechRecognitionLang } from '../utils/voiceAccessibility';

const MAX_RECORDING_SECONDS = 120;

interface BrowserSpeechRecognitionEvent {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
}

interface BrowserSpeechRecognitionErrorEvent {
  error: string;
}

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((ev: BrowserSpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => BrowserSpeechRecognition;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function pickBestRecorderMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('Unable to encode audio recording.'));
        return;
      }
      resolve(result.slice(commaIdx + 1));
    };
    reader.onerror = () => reject(new Error('Failed to read audio recording.'));
    reader.readAsDataURL(blob);
  });
}

export interface VoiceAudioInputProps {
  language: Language;
  variant?: 'panel' | 'compact';
  onTranscriptReady: (transcript: string, mode: 'append' | 'replace') => void;
  compactLabel?: string;
}

export const VoiceAudioInput: React.FC<VoiceAudioInputProps> = ({
  language,
  variant = 'panel',
  onTranscriptReady,
  compactLabel,
}) => {
  const uploadInputId = useId();

  // Live voice-to-type state (Web Speech API)
  const [isLiveListening, setIsLiveListening] = useState(false);
  const [liveInterim, setLiveInterim] = useState('');
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);

  // Audio clip record & upload transcription state (MediaRecorder + /api/ai/transcribe)
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [transcribing, setTranscribing] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string>('');
  const [audioLabel, setAudioLabel] = useState<string>('');
  const [lastPayload, setLastPayload] = useState<{ base64: string; mime: string } | null>(null);
  const [lastTranscript, setLastTranscript] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);
  const audioUrlRef = useRef<string>('');

  const stopTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const stopMediaTracks = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  const revokeAudioUrl = () => {
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = '';
    }
  };

  const stopLiveSpeech = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    setIsLiveListening(false);
    setLiveInterim('');
  };

  useEffect(() => {
    return () => {
      stopTimer();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
      }
      cancelledRef.current = true;
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore cleanup stop errors
        }
      }
      stopMediaTracks();
      revokeAudioUrl();
    };
  }, []);

  const runTranscription = async (base64: string, mime: string) => {
    setTranscribing(true);
    setError(null);
    try {
      const res = await fetch('/api/ai/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: base64,
          audioMimeType: mime,
          language,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'Audio transcription failed. Please try again.');
        return;
      }
      const text = typeof data?.transcript === 'string' ? data.transcript.trim() : '';
      if (!text) {
        setError('No clear speech was detected. Please try recording again.');
        return;
      }
      setLastTranscript(text);
      onTranscriptReady(text, 'append');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to connect to the audio transcription service.'
      );
    } finally {
      setTranscribing(false);
    }
  };

  const handleToggleLiveVoiceType = () => {
    setError(null);
    if (isLiveListening) {
      stopLiveSpeech();
      return;
    }

    const SpeechCtor = getSpeechRecognitionCtor();
    if (!SpeechCtor) {
      // Seamlessly fall back to clip recording + Gemini transcription
      void handleStartRecording();
      return;
    }

    try {
      const recognition = new SpeechCtor();
      recognition.lang = getSpeechRecognitionLang(language);
      recognition.continuous = true;
      recognition.interimResults = true;

      recognition.onresult = (ev) => {
        let finalChunk = '';
        let interimChunk = '';
        for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
          const r = ev.results[i];
          const text = r[0]?.transcript || '';
          if (r.isFinal) {
            finalChunk += `${text} `;
          } else {
            interimChunk += text;
          }
        }
        setLiveInterim(interimChunk.trim());
        if (finalChunk.trim()) {
          const clean = finalChunk.trim();
          setLastTranscript((prev) => (prev ? `${prev} ${clean}` : clean));
          onTranscriptReady(clean, 'append');
        }
      };

      recognition.onerror = (ev) => {
        setLiveInterim('');
        setIsLiveListening(false);
        recognitionRef.current = null;
        if (
          ev.error === 'not-allowed' ||
          ev.error === 'service-not-allowed' ||
          ev.error === 'network' ||
          ev.error === 'language-not-supported'
        ) {
          void handleStartRecording();
          return;
        }
        if (ev.error !== 'aborted' && ev.error !== 'no-speech') {
          setError(
            `Live voice typing paused (${ev.error}). You can tap "Record Clip" or "Upload Audio" instead.`
          );
        }
      };

      recognition.onend = () => {
        setIsLiveListening(false);
        setLiveInterim('');
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      setIsLiveListening(true);
      recognition.start();
    } catch {
      void handleStartRecording();
    }
  };

  const handleStartRecording = async () => {
    setError(null);
    stopLiveSpeech();
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setError(
        'Microphone recording is not supported in this browser. Use "Upload Audio" to transcribe a recorded file instead.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      cancelledRef.current = false;

      const preferredMime = pickBestRecorderMime();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (ev: BlobEvent) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        stopTimer();
        stopMediaTracks();
        setIsRecording(false);

        if (cancelledRef.current) {
          chunksRef.current = [];
          return;
        }

        const rawMime = recorder.mimeType || preferredMime || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: rawMime });
        chunksRef.current = [];

        if (blob.size === 0) {
          setError('The recording was empty. Please speak clearly and try again.');
          return;
        }

        const validation = validateAudioInputFile({
          type: rawMime,
          size: blob.size,
          name: 'voice-recording.webm',
        });
        if (!validation.valid || !validation.normalizedMime) {
          setError(validation.error || 'Unsupported audio recording format.');
          return;
        }

        revokeAudioUrl();
        const objectUrl = URL.createObjectURL(blob);
        audioUrlRef.current = objectUrl;
        setAudioUrl(objectUrl);
        setAudioLabel(`Recorded voice (${formatRecordingDuration(elapsedSec || 1)})`);

        try {
          const base64 = await blobToBase64(blob);
          setLastPayload({ base64, mime: validation.normalizedMime });
          await runTranscription(base64, validation.normalizedMime);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Unable to process audio recording.');
        }
      };

      recorderRef.current = recorder;
      setElapsedSec(0);
      setIsRecording(true);
      recorder.start(250);

      timerRef.current = window.setInterval(() => {
        setElapsedSec((prev) => {
          const next = prev + 1;
          if (next >= MAX_RECORDING_SECONDS) {
            if (recorderRef.current && recorderRef.current.state === 'recording') {
              recorderRef.current.stop();
            }
          }
          return next;
        });
      }, 1000);
    } catch (err) {
      stopMediaTracks();
      setIsRecording(false);
      if (
        err instanceof DOMException &&
        (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')
      ) {
        setError(
          'Microphone permission was denied. Allow microphone access in your browser or use "Upload Audio" instead.'
        );
      } else {
        setError('Could not access microphone. Please check your device or use "Upload Audio".');
      }
    }
  };

  const handleStopRecording = () => {
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.stop();
    }
  };

  const handleCancelRecording = () => {
    cancelledRef.current = true;
    stopTimer();
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    stopMediaTracks();
    setIsRecording(false);
    setElapsedSec(0);
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError(null);
    stopLiveSpeech();
    const validation = validateAudioInputFile(file);
    if (!validation.valid || !validation.normalizedMime) {
      setError(validation.error || 'Unsupported audio file.');
      return;
    }

    revokeAudioUrl();
    const objectUrl = URL.createObjectURL(file);
    audioUrlRef.current = objectUrl;
    setAudioUrl(objectUrl);
    setAudioLabel(file.name);

    try {
      const base64 = await blobToBase64(file);
      const mime = normalizeAudioMimeType(file.type, file.name) || validation.normalizedMime;
      setLastPayload({ base64, mime });
      await runTranscription(base64, mime);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read audio file.');
    }
  };

  const handleClearAudio = () => {
    revokeAudioUrl();
    setAudioUrl('');
    setAudioLabel('');
    setLastPayload(null);
    setLastTranscript('');
    setError(null);
  };

  if (variant === 'compact') {
    return (
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          {!isRecording && !isLiveListening && (
            <button
              type="button"
              onClick={handleToggleLiveVoiceType}
              disabled={transcribing}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] text-xs font-medium text-white bg-[#0B2A4A] rounded-md hover:bg-[#133B66] disabled:opacity-60 transition-colors"
            >
              {transcribing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Mic className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>
                {transcribing
                  ? t(language, 'transcribingAudio')
                  : compactLabel || t(language, 'speakToType')}
              </span>
            </button>
          )}

          {isLiveListening && (
            <button
              type="button"
              onClick={stopLiveSpeech}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] text-xs font-semibold text-white bg-red-700 rounded-md hover:bg-red-800 transition-colors"
            >
              <Square className="w-3 h-3 fill-current" aria-hidden="true" />
              <span>{t(language, 'stopListening')}</span>
            </button>
          )}

          {isRecording && (
            <>
              <button
                type="button"
                onClick={handleStopRecording}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] text-xs font-semibold text-white bg-red-700 rounded-md hover:bg-red-800 transition-colors"
              >
                <Square className="w-3 h-3 fill-current" aria-hidden="true" />
                <span>
                  {t(language, 'stopAndTranscribe')} ({formatRecordingDuration(elapsedSec)})
                </span>
              </button>
              <button
                type="button"
                onClick={handleCancelRecording}
                className="px-2 py-1.5 min-h-[36px] text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Cancel
              </button>
            </>
          )}

          {!isRecording && !isLiveListening && (
            <label
              htmlFor={uploadInputId}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer transition-colors"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t(language, 'uploadAudio')}</span>
              <input
                id={uploadInputId}
                type="file"
                accept="audio/*,.mp3,.wav,.webm,.ogg,.m4a,.aac,.flac"
                onChange={handleUploadFile}
                disabled={transcribing}
                className="sr-only"
              />
            </label>
          )}
        </div>

        {isLiveListening && (
          <p className="text-xs text-red-700 flex items-center gap-1.5" role="status" aria-live="polite">
            <span className="w-2 h-2 rounded-full bg-red-600 animate-pulse" aria-hidden="true" />
            <span>{liveInterim ? `Typing live: "${liveInterim}"` : 'Listening... speak clearly'}</span>
          </p>
        )}

        {error && (
          <p className="text-xs text-red-700 flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="bg-slate-50 border border-slate-200 rounded-md p-4 space-y-3">
      <div className="space-y-3">
        <div>
          <p className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
            <Mic className="w-4 h-4 text-[#0B2A4A] shrink-0" aria-hidden="true" />
            <span>{t(language, 'voiceInputHeading')}</span>
          </p>
          <p className="text-xs text-slate-600 mt-0.5">{t(language, 'voiceInputSubheading')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Primary: Real-time Speak to Type (for low-literacy & PwD citizens) */}
          {!isRecording && (
            <button
              type="button"
              onClick={handleToggleLiveVoiceType}
              disabled={transcribing}
              aria-pressed={isLiveListening}
              className={`inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[42px] text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                isLiveListening
                  ? 'bg-red-700 text-white hover:bg-red-800'
                  : 'bg-[#0B2A4A] text-white hover:bg-[#133B66]'
              } disabled:opacity-60`}
            >
              {isLiveListening ? (
                <Square className="w-3 h-3 fill-current shrink-0" aria-hidden="true" />
              ) : (
                <Mic className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>
                {isLiveListening ? t(language, 'stopListening') : t(language, 'speakToType')}
              </span>
            </button>
          )}

          {/* Secondary: Record Audio Clip + Server Transcribe */}
          {!isLiveListening && !isRecording && (
            <button
              type="button"
              onClick={handleStartRecording}
              disabled={transcribing}
              className="inline-flex items-center justify-center gap-1.5 px-3 min-h-[42px] text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-100 disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <Radio className="w-3.5 h-3.5 text-[#0B2A4A] shrink-0" aria-hidden="true" />
              <span>{t(language, 'recordVoice')}</span>
            </button>
          )}

          {isRecording && (
            <>
              <button
                type="button"
                onClick={handleStopRecording}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[42px] text-xs font-semibold text-white bg-red-700 rounded-md hover:bg-red-800 transition-colors whitespace-nowrap"
              >
                <Square className="w-3 h-3 fill-current shrink-0" aria-hidden="true" />
                <span>{t(language, 'stopAndTranscribe')}</span>
              </button>
              <button
                type="button"
                onClick={handleCancelRecording}
                className="inline-flex items-center justify-center px-3 min-h-[42px] text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 transition-colors"
              >
                Cancel
              </button>
            </>
          )}

          {/* Tertiary: Upload Audio & Transcribe (preserved) */}
          {!isRecording && !isLiveListening && (
            <label
              htmlFor={uploadInputId}
              className="inline-flex items-center justify-center gap-1.5 px-3 min-h-[42px] text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-100 cursor-pointer transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t(language, 'uploadAudio')}</span>
              <input
                id={uploadInputId}
                type="file"
                accept="audio/*,.mp3,.wav,.webm,.ogg,.m4a,.aac,.flac"
                onChange={handleUploadFile}
                disabled={transcribing}
                className="sr-only"
              />
            </label>
          )}
        </div>
      </div>

      {isLiveListening && (
        <div
          role="status"
          aria-live="polite"
          className="bg-red-50 border border-red-200 rounded-md px-3 py-2.5 text-xs text-red-900 space-y-1"
        >
          <div className="flex items-center gap-2 font-semibold">
            <span className="w-2.5 h-2.5 rounded-full bg-red-600 animate-pulse" aria-hidden="true" />
            <span>
              Live Voice Typing Active ({language === 'te' ? 'తెలుగు / Telugu' : 'English'}) — Speak
              now, words type automatically into your grievance
            </span>
          </div>
          {liveInterim && <p className="text-slate-700 italic">&ldquo;{liveInterim}&rdquo;</p>}
        </div>
      )}

      {isRecording && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center justify-between gap-3 bg-red-50 border border-red-200 rounded-md px-3 py-2 text-xs text-red-800"
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <span className="w-2.5 h-2.5 rounded-full bg-red-600 animate-pulse" aria-hidden="true" />
            Recording audio clip... speak clearly in English or Telugu
          </span>
          <span className="font-mono font-semibold tabular-nums">
            {formatRecordingDuration(elapsedSec)} / {formatRecordingDuration(MAX_RECORDING_SECONDS)}
          </span>
        </div>
      )}

      {transcribing && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 bg-white border border-slate-200 rounded-md px-3 py-2 text-xs text-[#0B2A4A] font-medium"
        >
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
          <span>{t(language, 'transcribingAudio')}</span>
        </div>
      )}

      {error && (
        <div className="p-2.5 bg-red-50 border border-red-200 rounded-md text-xs text-red-700 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {audioUrl && !isRecording && (
        <div className="bg-white border border-slate-200 rounded-md p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-slate-700 truncate max-w-[260px]">{audioLabel}</span>
            <div className="flex items-center gap-2">
              {lastPayload && !transcribing && (
                <button
                  type="button"
                  onClick={() => runTranscription(lastPayload.base64, lastPayload.mime)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-[#0B2A4A] hover:underline"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  Re-transcribe
                </button>
              )}
              <button
                type="button"
                onClick={handleClearAudio}
                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-600 hover:text-red-700"
              >
                <Trash2 className="w-3 h-3" aria-hidden="true" />
                Clear
              </button>
            </div>
          </div>

          <audio controls src={audioUrl} className="w-full h-9" />

          {lastTranscript && (
            <div className="pt-2 border-t border-slate-200 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  Transcribed Text Applied
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onTranscriptReady(lastTranscript, 'append')}
                    className="text-xs font-medium text-[#0B2A4A] hover:underline"
                  >
                    Append Again
                  </button>
                  <span className="text-slate-300" aria-hidden="true">
                    |
                  </span>
                  <button
                    type="button"
                    onClick={() => onTranscriptReady(lastTranscript, 'replace')}
                    className="text-xs font-medium text-slate-700 hover:text-slate-900 hover:underline"
                  >
                    Replace Description
                  </button>
                </div>
              </div>
              <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded p-2 leading-relaxed">
                {lastTranscript}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
