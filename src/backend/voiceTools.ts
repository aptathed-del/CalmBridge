/**
 * Browser Web Speech API & Private Local Audio Helpers for CalmBridge AI.
 * Supports listening to prepared text (speechSynthesis) and optional private
 * transcript/pace info without scores, ratings, levels, or clinical claims.
 */

export function hasSpeechRecognition(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as Record<string, unknown>;
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export function hasSpeechSynthesis(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function hasMediaRecorder(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined'
  );
}

export function speakAloud(text: string, rate: number | 'slow' | 'normal' = 'normal'): boolean {
  if (!hasSpeechSynthesis() || !text.trim()) return false;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    if (typeof rate === 'number') {
      utterance.rate = Math.min(1.4, Math.max(0.6, rate));
    } else {
      utterance.rate = rate === 'slow' ? 0.78 : 1.0;
    }
    utterance.pitch = 1.0;
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function stopSpeaking(): void {
  if (hasSpeechSynthesis()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore synthesis cancel errors
    }
  }
}

/**
 * Neutral words-per-minute calculation for the optional "Show my pace" toggle.
 * Purely informational — never returns a score, grade, or judgement.
 */
export function calculateNeutralPaceWpm(transcript: string, durationSeconds: number): number {
  const words = transcript
    .trim()
    .split(/\s+/)
    .filter((w) => w.replace(/[^a-zA-Z0-9']/g, '').length > 0);
  if (words.length === 0) return 0;
  const safeSeconds = Math.max(1, durationSeconds);
  return Math.round((words.length / safeSeconds) * 60);
}
