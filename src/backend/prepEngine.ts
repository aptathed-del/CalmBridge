/**
 * Prepare to Speak Engine for CalmBridge AI.
 * Calm, respectful, adult-friendly preparation toolkit for real upcoming conversations.
 *
 * Key guarantees:
 * - Zero scores, levels, badges, streaks, or game mechanics.
 * - Instant zero-model-call helpers for Start options, Backup phrases, Communication routes, and TTS prep.
 * - Streaming AI script generation with ThinkingLevel.MINIMAL + deterministic profile style enforcement.
 * - Strict safety check (crisis skips AI -> Ask for help; symptoms/medicines stay user's own questions).
 * - Full offline/no-API-key Demo mode using templates and local rules, clearly labelled.
 */

import { AI_MODEL_CONFIG } from './aiConfig';
import { geminiProvider } from './aiEngine';
import {
  buildPersonalisationRules,
  buildProfilePromptInstructions,
  enforceProfileScriptStyle,
} from './personalisation';
import { retrieveRelevantPassages, trimPassageWords } from './ragEngine';
import { assessInputSafety, validateAiOutput } from './safety';
import {
  GoalItem,
  KBDocument,
  LikelyQuestionItem,
  PrepAfterOutcome,
  PrepSituationType,
  RetrievedPassage,
  UserProfile,
  ValueEntry,
} from './types';

export const PREP_SITUATIONS: Array<{
  type: PrepSituationType;
  label: string;
  description: string;
  defaultWho: string;
}> = [
  {
    type: 'appointment',
    label: 'Appointment (doctor or counsellor)',
    description: 'Share symptoms, questions, or how you prefer to talk during a visit.',
    defaultWho: 'My doctor or counsellor',
  },
  {
    type: 'school_or_work',
    label: 'School or work conversation',
    description: 'Prepare for a meeting with a teacher, supervisor, or colleague.',
    defaultWho: 'My teacher or supervisor',
  },
  {
    type: 'asking_for_help',
    label: 'Asking for help',
    description: 'Explain clearly what support or adjustment would make things manageable.',
    defaultWho: 'Someone who can support me',
  },
  {
    type: 'explaining_difficult',
    label: 'Explaining something difficult',
    description: 'Put a tricky experience or boundary into calm, clear words.',
    defaultWho: 'A family member, friend, or trusted person',
  },
  {
    type: 'something_else',
    label: 'Something else',
    description: 'Describe your own upcoming conversation or meeting.',
    defaultWho: '',
  },
];

export const INSTANT_BACKUP_PHRASES: Array<{
  id: string;
  text: string;
  whenUseful: string;
}> = [
  {
    id: 'bp-moment',
    text: 'I need a moment.',
    whenUseful: 'When your thoughts feel crowded or rushed.',
  },
  {
    id: 'bp-slower',
    text: 'Can you say that again more slowly?',
    whenUseful: 'When someone gave several instructions or spoke quickly.',
  },
  {
    id: 'bp-read',
    text: 'I lost my words — can I read this?',
    whenUseful: 'When speaking feels hard and you want to use your cue card or script.',
  },
  {
    id: 'bp-pause',
    text: 'Can we pause for a minute?',
    whenUseful: 'When you need a short quiet reset before continuing.',
  },
];

const SYMPTOM_OR_MEDICINE_REGEX =
  /\b(symptom|pain|ache|headache|fever|dizzy|nausea|rash|cough|sleep|medicine|medication|tablet|pill|dose|dosage|prescription|side effect|inhaler|mg)\b/i;

export function containsSymptomOrMedicineNote(text: string): boolean {
  return SYMPTOM_OR_MEDICINE_REGEX.test(text);
}

export function formatDefaultCommunicationPref(profile: UserProfile | null): string {
  if (!profile) return 'Short sentences, plain words, and a little extra time to reply.';
  const parts: string[] = [];
  if (profile.preferences.shortSentences) parts.push('short sentences');
  if (profile.preferences.simpleWords) parts.push('simple words');
  if (profile.preferences.stepByStep) parts.push('step-by-step points');
  if (profile.preferences.visualCards) parts.push('written or visual cards');
  if (profile.preferences.extraTime) parts.push('extra time without rushing');
  return parts.length > 0
    ? `I communicate best with ${parts.join(', ')}.`
    : 'I prefer calm, clear communication.';
}

function splitThoughtsLocally(rawThoughts: string): string[] {
  const cleaned = rawThoughts
    .replace(/\r/g, '\n')
    .split(/\n+|(?<=[.!?])\s+|;\s+/)
    .map((s) => s.replace(/^[-•*\d.)]+\s*/, '').trim())
    .filter((s) => s.length >= 3);

  if (cleaned.length === 0) return [];
  if (cleaned.length <= 3) return cleaned;

  // Group >3 scattered clauses cleanly into at most 3 points without inventing any new facts
  const groupSize = Math.ceil(cleaned.length / 3);
  const grouped: string[] = [];
  for (let i = 0; i < cleaned.length && grouped.length < 3; i += groupSize) {
    const slice = cleaned.slice(i, i + groupSize);
    grouped.push(slice.join(' '));
  }
  return grouped.slice(0, 3);
}

function buildLocalQuestionsFromUserWords(
  situationType: PrepSituationType,
  userThoughts: string,
  preferredStyleNote: string
): LikelyQuestionItem[] {
  const hasMedical =
    situationType === 'appointment' || containsSymptomOrMedicineNote(userThoughts);

  if (hasMedical) {
    return [
      {
        id: 'lq-1',
        question: '“What is the main thing bringing you in today?”',
        suggestedAnswer:
          'I wrote down my main points so I do not miss anything. May I read or show them?',
      },
      {
        id: 'lq-2',
        question: '“How long has this been happening, or when do you notice it most?”',
        suggestedAnswer:
          userThoughts.trim().slice(0, 120) ||
          'It started recently — let me check the short note I brought.',
      },
      {
        id: 'lq-3',
        question: '“Do you have any questions before we finish?”',
        suggestedAnswer:
          'Yes — could you write down the next steps in plain words so I remember clearly?',
      },
    ];
  }

  if (situationType === 'school_or_work') {
    return [
      {
        id: 'lq-1',
        question: '“What part is feeling hardest right now?”',
        suggestedAnswer:
          userThoughts.trim().slice(0, 110) ||
          'I listed my top three points so we can go through them one by one.',
      },
      {
        id: 'lq-2',
        question: '“What would make this easier for you?”',
        suggestedAnswer: preferredStyleNote || 'Clear written steps and a little extra time help me.',
      },
      {
        id: 'lq-3',
        question: '“What small step should we try first?”',
        suggestedAnswer: 'Starting with one priority and checking in after a few days would help.',
      },
    ];
  }

  return [
    {
      id: 'lq-1',
      question: '“Can you tell me what you need right now?”',
      suggestedAnswer: 'Yes — I wrote down my main point so I can share it clearly.',
    },
    {
      id: 'lq-2',
      question: '“How can I make this conversation easier for you?”',
      suggestedAnswer: preferredStyleNote || 'Taking it one point at a time without rushing helps.',
    },
    {
      id: 'lq-3',
      question: '“Do you need a moment or written summary?”',
      suggestedAnswer: 'A quick pause or short written note of what we agreed would really help.',
    },
  ];
}

function buildLocalScriptAndMaterials(params: {
  situationType: PrepSituationType;
  situationLabel: string;
  withWhom: string;
  preferredStyleNote: string;
  mostImportantFirst: string;
  keyPoints: string[];
  rawThoughts: string;
  profile: UserProfile | null;
  values: ValueEntry[];
}): {
  shortScript: string;
  cueCardBullets: string[];
  openers: string[];
  likelyQuestions: LikelyQuestionItem[];
  sendFirstMessage: string;
} {
  const {
    situationType,
    situationLabel,
    withWhom,
    preferredStyleNote,
    mostImportantFirst,
    keyPoints,
    rawThoughts,
    profile,
    values,
  } = params;

  const points = keyPoints.slice(0, 3);
  const firstLine =
    mostImportantFirst.trim() || points[0] || 'I have something important I want to share clearly.';
  const medicalNote = containsSymptomOrMedicineNote(`${rawThoughts} ${points.join(' ')}`);

  const rawSentences: string[] = [];
  rawSentences.push(
    withWhom.trim()
      ? `Thank you for meeting with me, ${withWhom.trim()}.`
      : 'Thank you for taking time to talk with me.'
  );
  rawSentences.push(
    medicalNote
      ? `I wrote down what I have been experiencing and my questions: ${firstLine}`
      : `The most important thing I want to share first is: ${firstLine}`
  );
  for (const pt of points.slice(1)) {
    rawSentences.push(pt);
  }
  if (preferredStyleNote.trim()) {
    rawSentences.push(preferredStyleNote.trim());
  }
  if (values.some((v) => v.id === 'independence')) {
    rawSentences.push('If there are choices for next steps, please share two clear options with me.');
  }
  if (medicalNote) {
    rawSentences.push('Could you please help answer my questions and write down the next steps?');
  }

  const enforcedScript = enforceProfileScriptStyle({
    rawScript: rawSentences.join(' '),
    profile,
    values,
  });

  const cueCardBullets = [
    mostImportantFirst.trim() || points[0] || 'Main point I want to share',
    points[1] || (preferredStyleNote.trim() ? `What helps me: ${preferredStyleNote.trim()}` : 'Speak slowly / take a pause if needed'),
    points[2] ||
      (medicalNote
        ? 'Ask for plain-language next steps in writing'
        : 'Confirm one clear next step together'),
  ].slice(0, 3);

  const openers = [
    'I wrote down what I want to say. Is it okay if I read it?',
    preferredStyleNote.trim()
      ? `Before we start, ${preferredStyleNote.trim().charAt(0).toLowerCase()}${preferredStyleNote.trim().slice(1)}`
      : 'Thank you for meeting with me. Please give me a little extra time as I share my points.',
    'Can we go through my top three points one by one?',
  ];

  const sendFirstMessage = [
    withWhom.trim() ? `Hi ${withWhom.trim()},` : 'Hello,',
    '',
    `Ahead of our ${situationLabel.toLowerCase()}, I put together a few short notes so our talk goes smoothly:`,
    `• Most important point: ${firstLine}`,
    ...points.slice(0, 3).map((pt) => `• ${pt}`),
    preferredStyleNote.trim() ? `• How I communicate best: ${preferredStyleNote.trim()}` : '',
    '',
    'Thank you for reading this beforehand.',
    profile?.displayName?.trim() ? `— ${profile.displayName.trim()}` : '',
  ]
    .filter((line) => line !== undefined)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return {
    shortScript: enforcedScript,
    cueCardBullets,
    openers,
    likelyQuestions: buildLocalQuestionsFromUserWords(
      situationType,
      rawThoughts,
      preferredStyleNote
    ),
    sendFirstMessage,
  };
}

/**
 * Step 2: Organise messy scattered thoughts into <= 3 key points + 1 "most important thing to say first".
 * Runs safety checks first; uses RAG guidance without inventing facts about the user.
 */
export async function organiseThoughtsIntoPoints(params: {
  situationType: PrepSituationType;
  situationLabel: string;
  withWhom: string;
  rawThoughts: string;
  profile: UserProfile | null;
  values: ValueEntry[];
  goals: GoalItem[];
  uploadedDocs: KBDocument[];
  forceDemoMode?: boolean;
}): Promise<{
  keyPoints: string[];
  mostImportantFirst: string;
  retrievedPassages: RetrievedPassage[];
  mode: 'live' | 'demo';
  isCrisisFallback?: boolean;
  crisisMessage?: string;
  safetyNote?: string;
}> {
  const {
    situationLabel,
    withWhom,
    rawThoughts,
    profile,
    values,
    goals,
    uploadedDocs,
    forceDemoMode = false,
  } = params;

  const safety = assessInputSafety(`${rawThoughts} ${situationLabel} ${withWhom}`);
  if (safety.action === 'crisis_fallback' && safety.crisisMessage) {
    return {
      keyPoints: [],
      mostImportantFirst: '',
      retrievedPassages: [],
      mode: forceDemoMode ? 'demo' : 'live',
      isCrisisFallback: true,
      crisisMessage: safety.crisisMessage,
    };
  }

  const rag = retrieveRelevantPassages(
    `preparing appointment speaking clearly I sentences ${situationLabel} ${rawThoughts}`,
    uploadedDocs,
    3
  );

  const localPoints = splitThoughtsLocally(rawThoughts);
  const fallbackPoints =
    localPoints.length > 0
      ? localPoints
      : ['Share my main concern first', 'Share how I prefer to communicate', 'Ask one clear question'];
  const fallbackFirst = fallbackPoints[0];

  const medicalNote =
    containsSymptomOrMedicineNote(rawThoughts) || safety.action === 'medical_boundary_note'
      ? 'Note: CalmBridge AI does not diagnose or give medicine advice. Any symptoms or medicines you wrote are kept strictly as your own words to ask a qualified professional.'
      : undefined;

  if (forceDemoMode || !rawThoughts.trim()) {
    return {
      keyPoints: fallbackPoints.slice(0, 3),
      mostImportantFirst: fallbackFirst,
      retrievedPassages: rag.passages,
      mode: 'demo',
      safetyNote: medicalNote,
    };
  }

  try {
    const prompt = [
      `Group the user's scattered thoughts below into AT MOST 3 short plain-language key points, plus 1 "mostImportantFirst" sentence.`,
      `Rules:`,
      `- NEVER invent symptoms, facts, events, or diagnoses the user did not write.`,
      `- Use ONLY the user's own notes, plus optionally their communication preferences/values.`,
      `- If the user mentions symptoms or medicines, turn them into polite questions for the professional—do NOT give medical advice.`,
      `Return ONLY JSON: {"mostImportantFirst":"...","keyPoints":["...","..."]}`,
      `Situation: ${situationLabel}. With: ${withWhom || 'not specified'}.`,
      values.length > 0 ? `Approved values: ${values.map((v) => v.label).join(', ')}.` : '',
      goals.length > 0 ? `User goals: ${goals.slice(0, 2).map((g) => g.text).join('; ')}.` : '',
      rag.passages[0] ? `Tip: ${trimPassageWords(rag.passages[0].text, 45)}` : '',
      `User's scattered thoughts:\n"${rawThoughts.trim().slice(0, 900)}"`,
    ]
      .filter(Boolean)
      .join('\n');

    const res = await geminiProvider.generate({
      systemInstruction: buildProfilePromptInstructions({ profile, values }),
      prompt,
      maxOutputTokens: 250,
    });

    const jsonMatch = res.text.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]) as {
        mostImportantFirst?: unknown;
        keyPoints?: unknown;
      };
      const cleanPoints = Array.isArray(parsed.keyPoints)
        ? parsed.keyPoints
            .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
            .map((x) => validateAiOutput(x.trim()).safeText)
            .slice(0, 3)
        : [];
      const cleanFirst =
        typeof parsed.mostImportantFirst === 'string' && parsed.mostImportantFirst.trim()
          ? validateAiOutput(parsed.mostImportantFirst.trim()).safeText
          : cleanPoints[0] || fallbackFirst;

      if (cleanPoints.length > 0) {
        return {
          keyPoints: cleanPoints,
          mostImportantFirst: cleanFirst,
          retrievedPassages: rag.passages,
          mode: 'live',
          safetyNote: medicalNote,
        };
      }
    }
  } catch {
    // Fall back deterministically to local grouping
  }

  return {
    keyPoints: fallbackPoints.slice(0, 3),
    mostImportantFirst: fallbackFirst,
    retrievedPassages: rag.passages,
    mode: 'demo',
    safetyNote: medicalNote,
  };
}

/**
 * Step 3 & 4: Streams the profile-adapted script and produces cue card, openers,
 * suggested "They might ask...", and "Send it first" draft.
 */
export async function generatePrepToolkit(params: {
  situationType: PrepSituationType;
  situationLabel: string;
  withWhom: string;
  preferredStyleNote: string;
  rawThoughts: string;
  mostImportantFirst: string;
  keyPoints: string[];
  profile: UserProfile | null;
  values: ValueEntry[];
  uploadedDocs: KBDocument[];
  forceDemoMode?: boolean;
  signal?: AbortSignal;
  onScriptChunk?: (partialText: string) => void;
}): Promise<{
  shortScript: string;
  cueCardBullets: string[];
  openers: string[];
  likelyQuestions: LikelyQuestionItem[];
  sendFirstMessage: string;
  mode: 'live' | 'demo';
  retrievedPassages: RetrievedPassage[];
  isCrisisFallback?: boolean;
  crisisMessage?: string;
}> {
  const {
    situationType,
    situationLabel,
    withWhom,
    preferredStyleNote,
    rawThoughts,
    mostImportantFirst,
    keyPoints,
    profile,
    values,
    uploadedDocs,
    forceDemoMode = false,
    signal,
    onScriptChunk,
  } = params;

  const safety = assessInputSafety(`${rawThoughts} ${mostImportantFirst} ${keyPoints.join(' ')}`);
  if (safety.action === 'crisis_fallback' && safety.crisisMessage) {
    return {
      shortScript: '',
      cueCardBullets: [],
      openers: [],
      likelyQuestions: [],
      sendFirstMessage: '',
      mode: forceDemoMode ? 'demo' : 'live',
      retrievedPassages: [],
      isCrisisFallback: true,
      crisisMessage: safety.crisisMessage,
    };
  }

  const rag = retrieveRelevantPassages(
    `${situationLabel} ${keyPoints.join(' ')} ${rawThoughts}`,
    uploadedDocs,
    3
  );

  const localBuilt = buildLocalScriptAndMaterials({
    situationType,
    situationLabel,
    withWhom,
    preferredStyleNote,
    mostImportantFirst,
    keyPoints,
    rawThoughts,
    profile,
    values,
  });

  if (forceDemoMode) {
    onScriptChunk?.(localBuilt.shortScript);
    return {
      ...localBuilt,
      mode: 'demo',
      retrievedPassages: rag.passages,
    };
  }

  const rules = buildPersonalisationRules(profile, values);
  const maxOutputTokens =
    AI_MODEL_CONFIG.maxOutputTokensByLength[profile?.responseLength ?? 'short'];

  try {
    // 1. Stream the user's personalised spoken/read script immediately
    const scriptPrompt = [
      `Write a calm, respectful first-person script the user can say or read in this situation: ${situationLabel} (with: ${withWhom || 'listener'}).`,
      `Use ONLY the user's key points below. Do NOT invent medical facts, diagnosis, or medicine changes. Turn health notes into polite questions for the professional.`,
      `Rules: max ${rules.sentenceCap} sentences; ${profile?.preferences.shortSentences ? 'short sentences under 14 words' : 'clear sentences'}; ${profile?.preferences.simpleWords ? 'simple everyday words' : 'natural polite wording'}; tone ${rules.tone}.`,
      `Most important first: ${mostImportantFirst}`,
      `Key points:\n${keyPoints.slice(0, 3).map((p, i) => `${i + 1}. ${p}`).join('\n')}`,
      preferredStyleNote ? `Communication preference: ${preferredStyleNote}` : '',
      values.length > 0 ? `Values: ${values.map((v) => v.label).join(', ')}` : '',
      `Return ONLY the script text (no intro, no markdown bullets unless step-by-step).`,
    ]
      .filter(Boolean)
      .join('\n');

    const streamed = await geminiProvider.stream(
      {
        systemInstruction: buildProfilePromptInstructions({ profile, values }),
        prompt: scriptPrompt,
        maxOutputTokens,
        signal,
      },
      (partial) => {
        onScriptChunk?.(partial);
      }
    );

    const validatedScript = validateAiOutput(streamed.text).safeText;
    const finalScript = enforceProfileScriptStyle({
      rawScript: validatedScript,
      profile,
      values,
    });

    // 2. Quick structured helper for "They might ask..." suggestions
    let likelyQuestions = localBuilt.likelyQuestions;
    try {
      const qPrompt = [
        `For "${situationLabel}" with "${withWhom || 'the other person'}", suggest 3 likely questions the other person MIGHT ask, and a short polite answer the user can edit.`,
        `Base answers ONLY on: "${mostImportantFirst}" and "${keyPoints.join('; ')}".`,
        `Never diagnose or prescribe. Return ONLY JSON array: [{"question":"...","suggestedAnswer":"..."}]`,
      ].join('\n');

      const qRes = await geminiProvider.generate({
        systemInstruction: 'Return JSON array of 3 suggested questions and short answers.',
        prompt: qPrompt,
        maxOutputTokens: 280,
        signal,
      });
      const jsonMatch = qRes.text.match(/\[[\s\S]*\]/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]) as Array<{
          question?: string;
          suggestedAnswer?: string;
        }>;
        const cleanQ = parsed
          .filter((x) => typeof x.question === 'string' && typeof x.suggestedAnswer === 'string')
          .slice(0, 3)
          .map((x, idx) => ({
            id: `lq-${idx + 1}`,
            question: validateAiOutput(x.question!.trim()).safeText,
            suggestedAnswer: validateAiOutput(x.suggestedAnswer!.trim()).safeText,
          }));
        if (cleanQ.length >= 2) {
          likelyQuestions = cleanQ;
        }
      }
    } catch {
      // Keep local questions if secondary helper fails
    }

    return {
      shortScript: finalScript || localBuilt.shortScript,
      cueCardBullets: localBuilt.cueCardBullets,
      openers: localBuilt.openers,
      likelyQuestions,
      sendFirstMessage: localBuilt.sendFirstMessage,
      mode: 'live',
      retrievedPassages: rag.passages,
    };
  } catch {
    onScriptChunk?.(localBuilt.shortScript);
    return {
      ...localBuilt,
      mode: 'demo',
      retrievedPassages: rag.passages,
    };
  }
}

/**
 * Deterministic or AI-assisted regeneration when profile changes (e.g. short sentences + short length).
 */
export function adaptScriptToProfile(params: {
  sourceText: string;
  profile: UserProfile | null;
  values?: ValueEntry[];
}): string {
  return enforceProfileScriptStyle({
    rawScript: params.sourceText,
    profile: params.profile,
    values: params.values,
  });
}

/**
 * Step 7: Draft calm editable "Next time I would like to..." and "What helped" after an event.
 */
export async function draftAfterEventReflection(params: {
  situationLabel: string;
  outcome: PrepAfterOutcome;
  note: string;
  preferredStyleNote: string;
  profile: UserProfile | null;
  forceDemoMode?: boolean;
}): Promise<{
  nextTimeWouldLike: string;
  whatHelped: string;
  mode: 'live' | 'demo';
}> {
  const { situationLabel, outcome, note, preferredStyleNote, profile, forceDemoMode = false } =
    params;

  const outcomePhrase: Record<PrepAfterOutcome, string> = {
    as_planned: 'Having my points prepared helped me share what mattered.',
    partly: 'Sending or showing a short cue card first could take pressure off.',
    could_not_say_all: 'Sharing my written note or card right at the start may help next time.',
  };

  const fallback = {
    nextTimeWouldLike:
      note.trim() && outcome !== 'as_planned'
        ? `Next time I would like to hand over or read my short note early when ${situationLabel.toLowerCase()} feels busy.`
        : `Next time I would like to keep my top 3 points handy and take my time.`,
    whatHelped:
      outcome === 'as_planned'
        ? `Preparing beforehand${preferredStyleNote ? ` (${preferredStyleNote})` : ''}`
        : outcomePhrase[outcome],
  };

  const safety = assessInputSafety(note);
  if (safety.action === 'crisis_fallback' || forceDemoMode) {
    return { ...fallback, mode: 'demo' };
  }

  try {
    const prompt = [
      `Situation: ${situationLabel}. Outcome: ${outcome}. User note: "${note || 'none'}".`,
      `Write 2 short respectful first-person lines in plain words:`,
      `NEXT_TIME: Next time I would like to ...`,
      `WHAT_HELPED: What helped (short phrase)...`,
    ].join('\n');

    const live = await geminiProvider.generate({
      systemInstruction: buildProfilePromptInstructions({ profile }),
      prompt,
      maxOutputTokens: 150,
    });
    const safe = validateAiOutput(live.text).safeText;
    const nextMatch = safe.match(/NEXT_TIME:\s*(.+)/i);
    const helpedMatch = safe.match(/WHAT_HELPED:\s*(.+)/i);
    if (nextMatch && helpedMatch) {
      return {
        nextTimeWouldLike: nextMatch[1].trim(),
        whatHelped: helpedMatch[1].trim(),
        mode: 'live',
      };
    }
  } catch {
    // Fallback cleanly
  }

  return { ...fallback, mode: 'demo' };
}
