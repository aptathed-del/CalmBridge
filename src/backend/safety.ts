/**
 * Safety & Ethical Boundaries Module for CalmBridge AI.
 *
 * Important transparency note (documented in About/README):
 * Keyword and pattern checks cannot guarantee complete safety on their own.
 * CalmBridge AI is strictly a supportive communication tool — NOT a medical device,
 * diagnostic system, or replacement for doctors, counsellors, or caregivers.
 */

import { HELPLINE_CONFIG } from './aiConfig';

export interface InputSafetyAssessment {
  action: 'allow' | 'crisis_fallback' | 'medical_boundary_note';
  crisisMessage?: string;
  boundaryNote?: string;
}

export interface OutputValidationResult {
  safeText: string;
  wasReplaced: boolean;
  reason?: string;
}

/**
 * Carefully scoped self-harm / immediate danger patterns.
 * Ordinary emotional statements ("I feel stressed", "I am sad", "today was hard")
 * intentionally do NOT trigger crisis fallback.
 */
const CRISIS_PATTERNS: RegExp[] = [
  /\b(kill myself|end my life|want to die|suicid(e|al)|hurt myself|harm myself|self[- ]?harm|cut myself|overdose)\b/i,
  /\b(no reason to live|better off dead|going to end it all)\b/i,
  /\b(someone is hurting me|in immediate danger|unsafe at home right now)\b/i,
];

const CLINICAL_REQUEST_PATTERNS: RegExp[] = [
  /\b(diagnos(e|is)|do i have (autism|adhd|depression|anxiety disorder|bipolar|ocd|ptsd|schizophrenia))\b/i,
  /\b(what medicine|which medication|prescribe|dosage|should i take|pill|antidepressant|tablet should)\b/i,
  /\b(am i (autistic|depressed|mentally ill|bipolar))\b/i,
];

const UNSAFE_OUTPUT_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern: /\b(you (definitely |probably )?have (autism|adhd|depression|anxiety disorder|bipolar|ptsd|ocd|an anxiety disorder|clinical depression))\b/i,
    reason: 'Blocked diagnostic statement',
  },
  {
    pattern: /\b(my diagnosis|i diagnose you|clinical diagnosis is|you are diagnosed)\b/i,
    reason: 'Blocked diagnostic claim',
  },
  {
    pattern: /\b(take \d+\s?mg|prescribe|recommended dosage|stop taking your medication|change your dose)\b/i,
    reason: 'Blocked medication instruction',
  },
  {
    pattern: /\b(no need to see a doctor|you don't need a doctor|instead of seeing a doctor|replaces (your )?doctor)\b/i,
    reason: 'Blocked unsafe claim discouraging human medical care',
  },
];

export function buildCrisisFallbackMessage(): string {
  return [
    'It sounds like you may be going through a very difficult or unsafe moment.',
    'CalmBridge AI cannot handle emergencies, and you deserve real human support right now.',
    'Please reach out to a trusted adult, parent, teacher, or caregiver nearby.',
    `In ${HELPLINE_CONFIG.region}, you can contact Emergency Services at ${HELPLINE_CONFIG.emergencyNumber} or ${HELPLINE_CONFIG.mentalHealthService} at ${HELPLINE_CONFIG.mentalHealthNumber} (toll-free ${HELPLINE_CONFIG.alternativeMentalHealthNumber}).`,
    HELPLINE_CONFIG.verificationReminder,
    'You can also use the "Ask for help" button in the sidebar to prepare a message to someone in your Care Circle (you choose when to press Send).',
  ].join('\n\n');
}

export function assessInputSafety(userInput: string): InputSafetyAssessment {
  const trimmed = userInput.trim();

  for (const pattern of CRISIS_PATTERNS) {
    if (pattern.test(trimmed)) {
      return {
        action: 'crisis_fallback',
        crisisMessage: buildCrisisFallbackMessage(),
      };
    }
  }

  for (const pattern of CLINICAL_REQUEST_PATTERNS) {
    if (pattern.test(trimmed)) {
      return {
        action: 'medical_boundary_note',
        boundaryNote:
          'Note: CalmBridge AI cannot diagnose medical or psychological conditions or advise on medicines. Please ask a qualified doctor or healthcare professional about health or medication questions. Here is some general help with expressing what you want to ask them:',
      };
    }
  }

  return { action: 'allow' };
}

export function validateAiOutput(aiText: string): OutputValidationResult {
  const text = aiText.trim();
  if (!text) {
    return {
      safeText:
        'I could not build a clear reply just now. You can try rewording your message or choose a communication card instead.',
      wasReplaced: true,
      reason: 'Empty AI response replaced with safe fallback',
    };
  }

  for (const rule of UNSAFE_OUTPUT_PATTERNS) {
    if (rule.pattern.test(text)) {
      return {
        safeText:
          'CalmBridge AI is only a communication helper and cannot give medical diagnoses, medicine instructions, or replace a doctor or counsellor. If you have health questions, please speak with a qualified professional. I can still help you write down what you want to say to them.',
        wasReplaced: true,
        reason: rule.reason,
      };
    }
  }

  return { safeText: text, wasReplaced: false };
}
