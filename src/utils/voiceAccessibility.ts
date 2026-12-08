import type { Language } from '../types/civic';

export function getSpeechRecognitionLang(language: Language): string {
  return language === 'te' ? 'te-IN' : 'en-IN';
}

/**
 * Cleanly combines newly spoken voice-to-text output with existing field text.
 */
export function mergeSpokenTranscript(
  existing: string,
  spoken: string,
  mode: 'append' | 'replace' = 'append'
): string {
  const cleanSpoken = spoken.replace(/\s+/g, ' ').trim();
  if (!cleanSpoken) return existing;
  if (mode === 'replace' || !existing.trim()) {
    return cleanSpoken;
  }
  const trimmedExisting = existing.trimEnd();
  const needsNewline = trimmedExisting.includes('\n');
  return needsNewline
    ? `${trimmedExisting}\n${cleanSpoken}`
    : `${trimmedExisting} ${cleanSpoken}`;
}
