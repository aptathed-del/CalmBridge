/**
 * Central configuration for CalmBridge AI's fast free-tier models, token limits, and helpline details.
 * Keeping these values in one file makes updates transparent and easy to audit.
 */

export const AI_MODEL_CONFIG = {
  // Fast Flash-Lite model with minimal thinking for low time-to-first-text in streaming chat.
  chatModel: 'gemini-3.1-flash-lite',
  // Lightweight model for background structured JSON insight grouping.
  insightsModel: 'gemini-3.1-flash-lite',
  providerName: 'Google Gemini (streaming server proxy)',
  requestTimeoutMs: 8000,
  maxOutputTokensByLength: {
    short: 250,
    medium: 400,
    detailed: 600,
  },
} as const;

/**
 * Helpline numbers for crisis fallback messages.
 * Easy to edit for different regions. Default region: India.
 * IMPORTANT: Verify these numbers before public use or live demonstrations.
 */
export const HELPLINE_CONFIG = {
  region: 'India',
  emergencyNumber: '112',
  mentalHealthService: 'Tele-MANAS (National Tele Mental Health Programme)',
  mentalHealthNumber: '14416',
  alternativeMentalHealthNumber: '1800-891-4416',
  verificationReminder:
    'Please verify local emergency and helpline numbers before relying on them in an emergency.',
} as const;

export const APP_BOUNDARY_DISCLAIMER =
  'CalmBridge AI is a supportive communication tool, not a medical device, diagnostic system, or substitute for doctors, counsellors, or caregivers.';
