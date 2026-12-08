import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, Square } from 'lucide-react';
import type { Language } from '../types/civic';
import { getSpeechRecognitionLang } from '../utils/voiceAccessibility';
import { validateAudioInputFile } from '../utils/exportAndSecurity';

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

function pickRecorderMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  for (const mime of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg']) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf(',');
      if (idx === -1) {
        reject(new Error('Unable to encode audio.'));
        return;
      }
      resolve(result.slice(idx + 1));
    };
    reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

export interface VoiceDictateFieldButtonProps {
  language: Language;
  fieldLabel: string;
  onText: (spokenText: string) => void;
  onInterim?: (interimText: string) => void;
  onError?: (errorMessage: string) => void;
  size?: 'sm' | 'md';
  showLabel?: boolean;
  labelText?: string;
}

/**
 * Inline "Speak to Type" microphone button for individual inputs/textareas.
 * Uses real-time Web Speech API when available and automatically falls back
 * to MediaRecorder + /api/ai/transcribe so voice typing works across browsers.
 */
export const VoiceDictateFieldButton: React.FC<VoiceDictateFieldButtonProps> = ({
  language,
  fieldLabel,
  onText,
  onInterim,
  onError,
  size = 'md',
  showLabel = false,
  labelText,
}) => {
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const modeRef = useRef<'speech' | 'recorder' | null>(null);

  const cleanupRecorder = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    recorderRef.current = null;
    chunksRef.current = [];
  };

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
        recognitionRef.current = null;
      }
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      cleanupRecorder();
    };
  }, []);

  const startRecorderFallback = async () => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      onError?.('Voice typing is unavailable in this browser. Try "Upload Audio" instead.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const mime = pickRecorderMime();
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);

      recorder.ondataavailable = (ev: BlobEvent) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        const rawMime = recorder.mimeType || mime || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: rawMime });
        cleanupRecorder();
        setListening(false);
        modeRef.current = null;
        if (blob.size === 0) return;

        const validation = validateAudioInputFile({
          type: rawMime,
          size: blob.size,
          name: 'dictation.webm',
        });
        if (!validation.valid || !validation.normalizedMime) {
          onError?.(validation.error || 'Unsupported audio format.');
          return;
        }

        setTranscribing(true);
        try {
          const base64 = await blobToBase64(blob);
          const res = await fetch('/api/ai/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64: base64,
              audioMimeType: validation.normalizedMime,
              language,
            }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            onError?.(data?.error || 'Could not transcribe voice input.');
            return;
          }
          if (typeof data?.transcript === 'string' && data.transcript.trim()) {
            onText(data.transcript.trim());
          }
        } catch {
          onError?.('Unable to reach audio transcription service.');
        } finally {
          setTranscribing(false);
        }
      };

      recorderRef.current = recorder;
      modeRef.current = 'recorder';
      setListening(true);
      recorder.start(250);
    } catch {
      cleanupRecorder();
      setListening(false);
      onError?.('Microphone permission denied. Allow microphone access or use "Upload Audio".');
    }
  };

  const handleToggle = () => {
    if (transcribing) return;

    if (listening) {
      if (modeRef.current === 'speech' && recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
        setListening(false);
        onInterim?.('');
      } else if (modeRef.current === 'recorder' && recorderRef.current) {
        if (recorderRef.current.state === 'recording') {
          recorderRef.current.stop();
        }
      }
      return;
    }

    const SpeechCtor = getSpeechRecognitionCtor();
    if (!SpeechCtor) {
      void startRecorderFallback();
      return;
    }

    try {
      const recognition = new SpeechCtor();
      recognition.lang = getSpeechRecognitionLang(language);
      recognition.continuous = true;
      recognition.interimResults = true;

      recognition.onresult = (ev) => {
        let finalText = '';
        let interimText = '';
        for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
          const res = ev.results[i];
          const text = res[0]?.transcript || '';
          if (res.isFinal) {
            finalText += `${text} `;
          } else {
            interimText += text;
          }
        }
        onInterim?.(interimText.trim());
        if (finalText.trim()) {
          onText(finalText.trim());
        }
      };

      recognition.onerror = (ev) => {
        onInterim?.('');
        setListening(false);
        recognitionRef.current = null;
        modeRef.current = null;

        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          void startRecorderFallback();
          return;
        }
        if (ev.error === 'network' || ev.error === 'language-not-supported') {
          void startRecorderFallback();
          return;
        }
        if (ev.error !== 'aborted' && ev.error !== 'no-speech') {
          onError?.(`Voice typing stopped (${ev.error}). You can try again or upload audio.`);
        }
      };

      recognition.onend = () => {
        setListening(false);
        onInterim?.('');
        recognitionRef.current = null;
        modeRef.current = null;
      };

      recognitionRef.current = recognition;
      modeRef.current = 'speech';
      setListening(true);
      recognition.start();
    } catch {
      void startRecorderFallback();
    }
  };

  const sizeClass =
    size === 'sm'
      ? 'min-h-[34px] min-w-[34px] px-2 text-xs'
      : 'min-h-[38px] min-w-[38px] px-2.5 text-xs';

  return (
    <button
      type="button"
      onClick={handleToggle}
      disabled={transcribing}
      aria-pressed={listening}
      aria-label={
        listening
          ? `Stop voice typing for ${fieldLabel}`
          : `Speak to type into ${fieldLabel} (${language === 'te' ? 'Telugu' : 'English'})`
      }
      title={
        listening
          ? 'Stop listening'
          : `Speak to type (${language === 'te' ? 'తెలుగు / Telugu' : 'English'})`
      }
      className={`inline-flex items-center justify-center gap-1.5 rounded-md border font-medium transition-colors shrink-0 ${sizeClass} ${
        listening
          ? 'bg-red-700 text-white border-red-700 hover:bg-red-800'
          : 'bg-white text-[#0B2A4A] border-slate-300 hover:bg-slate-50 hover:border-[#0B2A4A]'
      } disabled:opacity-60`}
    >
      {transcribing ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
      ) : listening ? (
        <Square className="w-3 h-3 fill-current shrink-0" aria-hidden="true" />
      ) : (
        <Mic className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      )}
      {showLabel && (
        <span className="whitespace-nowrap">
          {transcribing
            ? 'Transcribing...'
            : listening
              ? 'Stop'
              : labelText || (language === 'te' ? 'మాట్లాడండి' : 'Speak')}
        </span>
      )}
    </button>
  );
};
