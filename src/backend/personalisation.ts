/**
 * Personalisation Engine for CalmBridge AI.
 * Combines profile preferences, chosen values, goals, recent context, and compact rolling summaries.
 * Keeps prompts concise for low latency while preserving deterministic TypeScript post-processing.
 */

import {
  ChatMessage,
  DetectedIntent,
  EmotionEntry,
  PersonalisationExplanation,
  SuggestedCard,
  UserProfile,
  ValueEntry,
} from './types';

export interface PersonalisationRules {
  sentenceCap: number;
  maxWordsPerSentence: number | null;
  useSimpleWords: boolean;
  useStepByStep: boolean;
  suggestVisualCards: boolean;
  includeExample: boolean;
  extraTimeMode: boolean;
  tone: UserProfile['interactionStyle'];
  activeRuleDescriptions: string[];
}

export function getDefaultProfile(): UserProfile {
  return {
    id: 'active_profile',
    displayName: '',
    ageGroup: 'prefer_not_to_say',
    preferences: {
      shortSentences: true,
      simpleWords: true,
      stepByStep: false,
      visualCards: true,
      extraTime: true,
      examples: true,
      minimalAnimation: false,
    },
    responseLength: 'short',
    interactionStyle: 'gentle',
    supportRequirements: '',
    personalGoalsText: '',
    helpfulApproaches: '',
    analysisEnabled: true,
    isSampleProfile: false,
    updatedAt: new Date().toISOString(),
  };
}

export function getProfileVersionKey(
  profile: UserProfile | null,
  values: ValueEntry[] = []
): string {
  const active = profile ?? getDefaultProfile();
  return JSON.stringify({
    name: active.displayName,
    len: active.responseLength,
    style: active.interactionStyle,
    prefs: active.preferences,
    req: active.supportRequirements,
    vals: values.map((v) => v.id),
  });
}

export function buildPersonalisationRules(
  profile: UserProfile | null,
  values: ValueEntry[] = []
): PersonalisationRules {
  const active = profile ?? getDefaultProfile();

  const lengthCaps: Record<UserProfile['responseLength'], number> = {
    short: 3,
    medium: 6,
    detailed: 10,
  };

  let sentenceCap = lengthCaps[active.responseLength];
  if (active.preferences.shortSentences && active.responseLength === 'short') {
    sentenceCap = 3;
  } else if (active.preferences.shortSentences && active.responseLength === 'medium') {
    sentenceCap = 5;
  }

  const hasPatienceValue = values.some((v) => v.id === 'patience' || v.id === 'calm');
  const hasIndependenceValue = values.some((v) => v.id === 'independence');

  const rules: string[] = [];
  rules.push(`Response length: ${active.responseLength} (max ${sentenceCap} sentences)`);
  rules.push(`Tone: ${active.interactionStyle}`);

  if (active.preferences.shortSentences) {
    rules.push('Short sentences enforced (long sentences split at clauses)');
  }
  if (active.preferences.simpleWords) {
    rules.push('Simple everyday vocabulary');
  }
  if (active.preferences.stepByStep) {
    rules.push('Numbered step-by-step formatting');
  }
  if (active.preferences.visualCards) {
    rules.push('Suggest a visual communication card');
  }
  if (active.preferences.extraTime || hasPatienceValue) {
    rules.push('Unhurried pacing (extra time / patience)');
  }
  if (active.preferences.examples) {
    rules.push('Include a concrete example sentence');
  }
  if (hasIndependenceValue) {
    rules.push('Offer options rather than telling (Independence value)');
  }
  if (active.supportRequirements.trim()) {
    rules.push('Support requirements included');
  }

  return {
    sentenceCap,
    maxWordsPerSentence: active.preferences.shortSentences ? 16 : null,
    useSimpleWords: active.preferences.simpleWords,
    useStepByStep: active.preferences.stepByStep,
    suggestVisualCards: active.preferences.visualCards,
    includeExample: active.preferences.examples,
    extraTimeMode: active.preferences.extraTime || hasPatienceValue,
    tone: active.interactionStyle,
    activeRuleDescriptions: rules,
  };
}

interface IntentMatch {
  intent: DetectedIntent;
  label: string;
  readySentence: string;
  suggestedCard: SuggestedCard;
}

export function detectCommunicationIntent(userInput: string): IntentMatch {
  const lower = userInput.toLowerCase();

  if (/(break|pause|quiet|noisy|loud|too much|overwhelm|rest|step away)/.test(lower)) {
    return {
      intent: 'need_break',
      label: 'Asking for a break',
      readySentence: 'I need a short quiet break right now, and then I can come back.',
      suggestedCard: {
        title: 'I need a break',
        message: 'I need a short quiet break right now. I will come back when I am ready.',
      },
    };
  }

  if (/(don't understand|do not understand|confus|unclear|simpler|explain again|mean|hard to follow)/.test(lower)) {
    return {
      intent: 'dont_understand',
      label: 'Asking for a simpler explanation',
      readySentence: 'I do not understand yet. Could you explain that in shorter, simpler words?',
      suggestedCard: {
        title: 'I do not understand',
        message: 'I do not understand yet. Could you explain that again using simpler words?',
      },
    };
  }

  if (/(more time|slow|rush|hurry|wait|think|pause before|extra time|second)/.test(lower)) {
    return {
      intent: 'need_more_time',
      label: 'Asking for extra time',
      readySentence: 'I heard you, and I need a few extra seconds to think before I reply.',
      suggestedCard: {
        title: 'I need more time',
        message: 'I heard you, and I need a few extra seconds to think before I reply.',
      },
    };
  }

  if (/(difficult|hard|struggl|nervous|anxious|scared|stress|tough|unable|panic|fluster)/.test(lower)) {
    return {
      intent: 'finding_difficult',
      label: 'Sharing that something feels difficult',
      readySentence: 'I am finding this difficult right now. Please go slowly and take one step at a time.',
      suggestedCard: {
        title: 'I am finding this difficult',
        message: 'I am finding this difficult at the moment. Please be patient with me.',
      },
    };
  }

  if (/(need help|help me|support|assist|express|say this|ask for)/.test(lower)) {
    return {
      intent: 'need_help',
      label: 'Expressing a need or asking for help',
      readySentence: 'I need some help right now. Could you please support me one step at a time?',
      suggestedCard: {
        title: 'I need some help',
        message: 'I need a little help right now. Could you please assist me step by step?',
      },
    };
  }

  if (/(prefer|preference|works best|helps me|written|notes|short sentence)/.test(lower)) {
    return {
      intent: 'share_preference',
      label: 'Communicating a preference',
      readySentence: 'Short sentences and written steps help me understand better. Could we try that?',
      suggestedCard: {
        title: 'What helps me communicate',
        message: 'Please use short sentences and give me a little extra time to reply.',
      },
    };
  }

  if (/(happened|experience|felt|today|meeting|school|appointment|doctor|teacher|friend)/.test(lower)) {
    return {
      intent: 'explain_experience',
      label: 'Describing an experience',
      readySentence: 'Here is what happened today and what would help me right now.',
      suggestedCard: {
        title: 'I want to explain something',
        message: 'I have something important to explain. Please give me a moment to share it.',
      },
    };
  }

  return {
    intent: 'general',
    label: 'General communication support',
    readySentence: 'I want to share something clearly. Please give me a moment to explain.',
    suggestedCard: {
      title: 'I want to explain something',
      message: 'I have something important to explain. Please give me a moment to share it.',
    },
  };
}

/**
 * Detects strong everyday emotional overwhelm (NOT crisis) so Bridge can offer
 * an optional interactive cool-down exercise chip inside the chat.
 */
export function detectStrongOverwhelm(userInput: string): boolean {
  const lower = userInput.toLowerCase();
  return /(very overwhelmed|so overwhelmed|too loud|too noisy|can'?t cope|cannot cope|panick|heart racing|shutting down|everything is too much|too fast|meltdown|cool ?down|calm down|freaking out|really stressed|very stressed)/.test(
    lower
  );
}

/**
 * Detects when the user mentions an upcoming appointment, meeting, or difficult
 * conversation so Bridge can offer a gentle tappable "Prepare for this" chip.
 */
export function detectPrepareConversationCue(userInput: string): boolean {
  const lower = userInput.toLowerCase();
  return /(appointment|doctor|counsellor|counselor|therapist|clinic|meeting|talk to my|speak with my|talk with|explain to|ask my teacher|ask my boss|ask my manager|school conversation|parent meeting|hard conversation|interview|upcoming talk|tomorrow i have)/.test(
    lower
  );
}

/**
 * Builds a short rolling summary of older turns when conversation exceeds 6 messages,
 * keeping prompts compact while preserving conversation continuity.
 */
export function buildRollingSummary(
  messages: ChatMessage[],
  existingSummary = ''
): string {
  if (messages.length <= 6) return existingSummary;
  const older = messages.slice(0, messages.length - 6);
  const userNotes = older
    .filter((m) => m.role === 'user')
    .slice(-4)
    .map((m) => m.content.trim().slice(0, 65));
  if (userNotes.length === 0) return existingSummary;
  return `Earlier user shared: ${userNotes.join(' | ')}`.slice(0, 260);
}

function simplifyVocabulary(text: string): { text: string; changed: boolean } {
  const replacements: Array<[RegExp, string]> = [
    [/\butilize\b/gi, 'use'],
    [/\bassistance\b/gi, 'help'],
    [/\bcommunicate\b/gi, 'share'],
    [/\bcomprehend\b/gi, 'understand'],
    [/\badditional\b/gi, 'extra'],
    [/\bimmediately\b/gi, 'right away'],
    [/\bapproximately\b/gi, 'about'],
    [/\bmodify\b/gi, 'change'],
    [/\brequire\b/gi, 'need'],
    [/\bsubsequently\b/gi, 'next'],
    [/\bnevertheless\b/gi, 'still'],
    [/\bconcerning\b/gi, 'about'],
  ];

  let updated = text;
  let changed = false;
  for (const [pattern, replacement] of replacements) {
    if (pattern.test(updated)) {
      updated = updated.replace(pattern, replacement);
      changed = true;
    }
  }
  return { text: updated, changed };
}

function splitLongSentence(sentence: string, maxWords: number): string[] {
  const words = sentence.trim().split(/\s+/);
  if (words.length <= maxWords) return [sentence.trim()];

  const clauseSplit = sentence
    .replace(/;\s+/g, '. ')
    .replace(/,\s+(and|but|so|because)\s+/gi, '. ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const result: string[] = [];
  for (const clause of clauseSplit) {
    const clauseWords = clause.split(/\s+/);
    if (clauseWords.length <= maxWords + 3) {
      const normalized = /[.!?]$/.test(clause) ? clause : `${clause}.`;
      result.push(normalized.charAt(0).toUpperCase() + normalized.slice(1));
    } else {
      const midpoint = Math.ceil(clauseWords.length / 2);
      const part1 = clauseWords.slice(0, midpoint).join(' ').replace(/[,:;]+$/, '') + '.';
      const part2Raw = clauseWords.slice(midpoint).join(' ');
      const part2 =
        part2Raw.charAt(0).toUpperCase() +
        part2Raw.slice(1) +
        (/[.!?]$/.test(part2Raw) ? '' : '.');
      result.push(part1, part2);
    }
  }
  return result;
}

export function postProcessResponse(
  rawText: string,
  profile: UserProfile | null,
  userInput: string,
  contextMessagesUsed: number,
  values: ValueEntry[] = []
): {
  processedText: string;
  explanation: PersonalisationExplanation;
  readyToUseSentence?: string;
  suggestedCard?: SuggestedCard;
} {
  const rules = buildPersonalisationRules(profile, values);
  const intentInfo = detectCommunicationIntent(userInput);
  const postNotes: string[] = [];

  let working = rawText.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\s+\n/g, '\n').trim();

  if (rules.useSimpleWords) {
    const simplified = simplifyVocabulary(working);
    working = simplified.text;
    if (simplified.changed) {
      postNotes.push('Replaced complex words with simpler words');
    }
  }

  let sentences = working
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.replace(/^[-•*\d.)]+\s*/, '').trim())
    .filter(Boolean);

  if (rules.maxWordsPerSentence !== null) {
    const originalCount = sentences.length;
    sentences = sentences.flatMap((s) => splitLongSentence(s, rules.maxWordsPerSentence!));
    if (sentences.length > originalCount) {
      postNotes.push(`Split long sentences to stay near ${rules.maxWordsPerSentence} words`);
    }
  }

  if (sentences.length > rules.sentenceCap) {
    sentences = sentences.slice(0, rules.sentenceCap);
    postNotes.push(
      `Trimmed reply to ${rules.sentenceCap} sentences for ${profile?.responseLength ?? 'short'} length`
    );
  }

  let formattedText: string;
  if (rules.useStepByStep && sentences.length > 1) {
    formattedText = sentences.map((s, idx) => `${idx + 1}. ${s}`).join('\n');
    postNotes.push('Formatted response as numbered steps');
  } else {
    formattedText = sentences.join(' ');
  }

  const hasIndependence = values.some((v) => v.id === 'independence');
  if (hasIndependence && !/you can choose|either|option/i.test(formattedText)) {
    formattedText = `${formattedText}\n\nYou can choose whichever option feels right for you.`;
    postNotes.push('Added choice-based phrasing for Independence value');
  }

  if (rules.extraTimeMode && !/take your time|no rush|whenever you are ready/i.test(formattedText)) {
    formattedText = `${formattedText}\n\nTake your time — there is no rush.`;
    postNotes.push('Added unhurried pacing reassurance');
  }

  const wantsHelpExpressing =
    /(express|say|tell|ask|word|sentence|need|help me|communicate|explain)/i.test(userInput) ||
    intentInfo.intent !== 'general';

  let readyToUseSentence = wantsHelpExpressing ? intentInfo.readySentence : undefined;
  if (readyToUseSentence && values.some((v) => v.id === 'honesty') && intentInfo.intent === 'dont_understand') {
    readyToUseSentence = 'Because I want to be honest, I did not understand yet. Could you explain that simply?';
    postNotes.push('Aligned ready-to-use sentence with Honesty value');
  }

  const suggestedCard = rules.suggestVisualCards ? intentInfo.suggestedCard : undefined;
  if (readyToUseSentence) {
    postNotes.push('Generated a ready-to-use sentence');
  }
  if (suggestedCard) {
    postNotes.push(`Matched visual card: "${suggestedCard.title}"`);
  }

  return {
    processedText: formattedText.trim(),
    readyToUseSentence,
    suggestedCard,
    explanation: {
      detectedIntent: intentInfo.intent,
      intentLabel: intentInfo.label,
      rulesApplied: rules.activeRuleDescriptions,
      valuesApplied: values.map((v) => `${v.label}${v.reason ? ` (${v.reason})` : ''}`),
      postProcessingNotes: postNotes,
      contextMessagesUsed,
    },
  };
}

/**
 * Enforces profile communication preferences (short sentences, simple words,
 * sentence count cap, step-by-step, extra time, and values) in TypeScript code
 * for Prepare to Speak scripts.
 */
export function enforceProfileScriptStyle(params: {
  rawScript: string;
  profile: UserProfile | null;
  values?: ValueEntry[];
}): string {
  const { rawScript, profile, values = [] } = params;
  const rules = buildPersonalisationRules(profile, values);
  let working = rawScript.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\s+\n/g, '\n').trim();

  if (rules.useSimpleWords) {
    working = simplifyVocabulary(working).text;
  }

  let sentences = working
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.replace(/^[-•*\d.)]+\s*/, '').trim())
    .filter(Boolean);

  if (rules.maxWordsPerSentence !== null) {
    sentences = sentences.flatMap((s) => splitLongSentence(s, rules.maxWordsPerSentence!));
  }

  if (sentences.length > rules.sentenceCap) {
    sentences = sentences.slice(0, rules.sentenceCap);
  }

  if (sentences.length === 0) return '';

  let formatted =
    rules.useStepByStep && sentences.length > 1
      ? sentences.map((s, idx) => `${idx + 1}. ${s}`).join('\n')
      : sentences.join(' ');

  if (
    rules.extraTimeMode &&
    sentences.length < rules.sentenceCap &&
    !/take my time|pause|extra time|slowly/i.test(formatted)
  ) {
    formatted = `${formatted} Please give me a moment if I need to pause.`;
  }

  return formatted.trim();
}

/**
 * Compact system prompt rules list (kept small for fast first-token latency).
 */
export function buildProfilePromptInstructions(params: {
  profile: UserProfile | null;
  values?: ValueEntry[];
  recentEmotions?: EmotionEntry[];
}): string {
  const { profile, values = [], recentEmotions = [] } = params;
  const active = profile ?? getDefaultProfile();
  const rules = buildPersonalisationRules(active, values);

  const compactPrefs = [
    active.preferences.shortSentences ? 'short sentences (<15 words)' : '',
    active.preferences.simpleWords ? 'simple everyday words' : '',
    active.preferences.stepByStep ? 'numbered steps' : '',
    active.preferences.extraTime ? 'calm unhurried tone' : '',
    active.preferences.examples ? 'include 1 short say-or-show sentence' : '',
  ]
    .filter(Boolean)
    .join(', ');

  const valueLabels = values.map((v) => v.label).join(', ');
  const latestEmotion = recentEmotions[0];

  return [
    `Role: Bridge, calm communication companion. Never diagnose, prescribe, or invent sources.`,
    `User: ${active.displayName || 'Friend'} | Tone: ${active.interactionStyle} | Max sentences: ${rules.sentenceCap}.`,
    compactPrefs ? `Rules: ${compactPrefs}.` : '',
    valueLabels ? `Values: ${valueLabels}.` : '',
    active.supportRequirements ? `Needs: ${active.supportRequirements.slice(0, 140)}.` : '',
    latestEmotion
      ? `Latest feelings note: ${latestEmotion.weather} (${latestEmotion.chosenFeelings.join(', ') || 'unsure'}).`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
}
