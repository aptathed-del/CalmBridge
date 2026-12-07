/**
 * Fast, Streaming AI Orchestration Engine for CalmBridge AI.
 *
 * Performance & Reliability features (Part 1):
 * 1. Real SSE streaming via /api/ai/stream -> chunks render immediately as they arrive.
 * 2. Fast Flash-Lite model with ThinkingLevel.MINIMAL + maxOutputTokens (250/400/600).
 * 3. Compact prompts: last 6 messages + short rolling summary + top 3 passages (~60 words each).
 * 4. Local steps run immediately with zero network wait (safety, intent, RAG, personalisation).
 * 5. AbortController cancellation on new message or page leave + 1 auto retry (8s timeout) -> clean Demo fallback.
 * 6. In-memory cache keyed by task + normalized input + profile version.
 * 7. Dev-only timing log via perfLogger.ts (safetyMs, ragMs, ttftMs, totalMs).
 */

import { AI_MODEL_CONFIG } from './aiConfig';
import { recordTimingSample } from './perfLogger';
import {
  buildPersonalisationRules,
  buildProfilePromptInstructions,
  buildRollingSummary,
  detectCommunicationIntent,
  detectPrepareConversationCue,
  detectStrongOverwhelm,
  getProfileVersionKey,
  postProcessResponse,
} from './personalisation';
import {
  NO_MATCHING_GUIDANCE_NOTICE,
  retrieveRelevantPassages,
  trimPassageWords,
} from './ragEngine';
import { assessInputSafety, validateAiOutput } from './safety';
import {
  ActivityKind,
  CandidateFeelingWord,
  ChatMessage,
  EmotionEntry,
  KBDocument,
  PersonalisationExplanation,
  RetrievedPassage,
  SuggestedCard,
  UserProfile,
  ValueEntry,
} from './types';

export interface AIProviderRequest {
  systemInstruction: string;
  prompt: string;
  maxOutputTokens?: number;
  signal?: AbortSignal;
}

export interface AIProviderResponse {
  text: string;
  mode: 'live' | 'demo';
  fallbackReason?: string;
}

export interface AIProvider {
  readonly name: string;
  generate(request: AIProviderRequest): Promise<AIProviderResponse>;
  stream?(
    request: AIProviderRequest,
    onDelta: (accumulatedText: string) => void
  ): Promise<AIProviderResponse>;
}

function combineSignals(
  externalSignal: AbortSignal | undefined,
  timeoutMs: number
): { signal: AbortSignal; cleanup: () => void; wasTimeout: () => boolean } {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error(`Request timed out after ${timeoutMs}ms`));
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason ?? new Error('Cancelled by user'));
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    wasTimeout: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    },
  };
}

export class GeminiServerProvider implements AIProvider {
  readonly name = AI_MODEL_CONFIG.providerName;

  async generate(request: AIProviderRequest): Promise<AIProviderResponse> {
    const res = await fetch('/api/ai/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: request.signal,
      body: JSON.stringify({
        systemInstruction: request.systemInstruction,
        prompt: request.prompt,
        maxOutputTokens: request.maxOutputTokens ?? 300,
      }),
    });

    const data = (await res.json()) as { text?: string; error?: string };
    if (!res.ok || !data.text) {
      throw new Error(data.error || `Server returned status ${res.status}`);
    }

    return {
      text: data.text,
      mode: 'live',
    };
  }

  async stream(
    request: AIProviderRequest,
    onDelta: (accumulatedText: string) => void
  ): Promise<AIProviderResponse> {
    const res = await fetch('/api/ai/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: request.signal,
      body: JSON.stringify({
        systemInstruction: request.systemInstruction,
        prompt: request.prompt,
        maxOutputTokens:
          request.maxOutputTokens ?? AI_MODEL_CONFIG.maxOutputTokensByLength.short,
      }),
    });

    if (!res.ok) {
      let errMsg = `Server returned status ${res.status}`;
      try {
        const errJson = (await res.json()) as { error?: string };
        if (errJson.error) errMsg = errJson.error;
      } catch {
        // Ignore parse error
      }
      throw new Error(errMsg);
    }

    if (!res.body) {
      return this.generate(request);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let accumulated = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) continue;
        const payloadText = line.slice(5).trim();
        if (!payloadText) continue;

        let parsed: { delta?: string; done?: boolean; error?: string };
        try {
          parsed = JSON.parse(payloadText) as { delta?: string; done?: boolean; error?: string };
        } catch {
          continue;
        }

        if (parsed.error) {
          throw new Error(parsed.error);
        }
        if (parsed.delta) {
          accumulated += parsed.delta;
          onDelta(accumulated);
        }
      }
    }

    if (!accumulated.trim()) {
      throw new Error('Streaming response finished without text.');
    }

    return {
      text: accumulated.trim(),
      mode: 'live',
    };
  }
}

export class RuleBasedDemoProvider implements AIProvider {
  readonly name = 'CalmBridge Rule-Based Demo Provider';

  async generateFromContext(params: {
    userInput: string;
    profile: UserProfile | null;
    values: ValueEntry[];
    passages: RetrievedPassage[];
    rememberedContext: ChatMessage[];
    fallbackReason: string;
  }): Promise<AIProviderResponse> {
    const { userInput, profile, values, passages, rememberedContext, fallbackReason } = params;
    const intent = detectCommunicationIntent(userInput);
    const rules = buildPersonalisationRules(profile, values);
    const name = profile?.displayName?.trim() || 'there';

    const greetingByTone: Record<UserProfile['interactionStyle'], string> = {
      gentle: `Hi ${name}, I'm Bridge — we can take this one step at a time.`,
      direct: `Here is a clear way to put this into words, ${name}.`,
      encouraging: `You are doing well sharing this, ${name}.`,
    };

    const parts: string[] = [greetingByTone[rules.tone]];

    if (passages.length > 0) {
      const firstSentence = passages[0].text.split(/(?<=[.!?])\s+/)[0] || passages[0].text;
      parts.push(`From "${passages[0].title}": ${firstSentence}`);
    } else {
      parts.push('Let us focus on one simple message you can share right now.');
    }

    if (rememberedContext.length > 0) {
      parts.push('This keeps your earlier remembered message in mind.');
    }

    if (values.length > 0) {
      parts.push(`Keeping your value of ${values[0].label.toLowerCase()} in mind.`);
    }

    if (rules.includeExample) {
      parts.push(`You could say or show: "${intent.readySentence}"`);
    }

    return {
      text: parts.join(' '),
      mode: 'demo',
      fallbackReason,
    };
  }

  async generate(request: AIProviderRequest): Promise<AIProviderResponse> {
    return {
      text: `Here is a calm starting point based on your note: "${request.prompt.slice(0, 120)}".`,
      mode: 'demo',
      fallbackReason: 'Demo mode active — rule-based reply without a live AI model.',
    };
  }
}

export const geminiProvider = new GeminiServerProvider();
const demoProvider = new RuleBasedDemoProvider();

// In-memory response cache (task + input + profile version)
const responseCache = new Map<string, AssistantTurnResult>();

export function clearAiResponseCache(): void {
  responseCache.clear();
}

export async function checkServerAiStatus(): Promise<{
  hasApiKey: boolean;
  model: string;
}> {
  try {
    const res = await fetch('/api/ai/status');
    if (!res.ok) return { hasApiKey: false, model: AI_MODEL_CONFIG.chatModel };
    return (await res.json()) as { hasApiKey: boolean; model: string };
  } catch {
    return { hasApiKey: false, model: AI_MODEL_CONFIG.chatModel };
  }
}

export interface AssistantTurnResult {
  content: string;
  mode: 'live' | 'demo';
  fallbackReason?: string;
  explanation?: PersonalisationExplanation;
  retrievedPassages: RetrievedPassage[];
  noSourceNotice?: string;
  readyToUseSentence?: string;
  suggestedCard?: SuggestedCard;
  offerCooldown?: boolean;
  offerPrepareToSpeak?: boolean;
  safetyNotice?: string;
  isCrisisFallback?: boolean;
  cancelled?: boolean;
  fromCache?: boolean;
}

/**
 * Instant, zero-model-call helper for ready-to-use starter sentence from the intent table.
 */
export function getInstantIntentStarter(userInput: string): {
  label: string;
  readySentence: string;
  suggestedCard: SuggestedCard;
} {
  return detectCommunicationIntent(userInput);
}

/**
 * Streaming assistant turn with local-first safety + RAG, 8s timeout + 1 auto retry,
 * AbortSignal cancellation, in-memory cache, and dev timing instrumentation.
 */
export async function streamAssistantTurn(params: {
  userInput: string;
  profile: UserProfile | null;
  values?: ValueEntry[];
  recentEmotions?: EmotionEntry[];
  uploadedDocs: KBDocument[];
  sessionMessages: ChatMessage[];
  rollingSummary?: string;
  forceDemoMode?: boolean;
  actionHint?: 'normal' | 'simplify' | 'express' | 'alternative';
  signal?: AbortSignal;
  onChunk?: (partialText: string) => void;
}): Promise<AssistantTurnResult> {
  const {
    userInput,
    profile,
    values = [],
    recentEmotions = [],
    uploadedDocs,
    sessionMessages,
    rollingSummary = '',
    forceDemoMode = false,
    actionHint = 'normal',
    signal,
    onChunk,
  } = params;

  const turnStart = performance.now();

  // 1. Local safety check (zero network wait)
  const safetyStart = performance.now();
  const safety = assessInputSafety(userInput);
  const safetyMs = performance.now() - safetyStart;

  if (safety.action === 'crisis_fallback' && safety.crisisMessage) {
    recordTimingSample({
      task: 'chat_crisis',
      mode: 'demo',
      safetyMs,
      ragMs: 0,
      ttftMs: performance.now() - turnStart,
      totalMs: performance.now() - turnStart,
    });
    return {
      content: safety.crisisMessage,
      mode: forceDemoMode ? 'demo' : 'live',
      retrievedPassages: [],
      safetyNotice: 'Safety boundary triggered: calm human support and emergency info shown.',
      isCrisisFallback: true,
    };
  }

  // 2. Local RAG retrieval + prompt rules + windowing (zero network wait)
  const ragStart = performance.now();
  const rag = retrieveRelevantPassages(userInput, uploadedDocs, 3);
  const ragMs = performance.now() - ragStart;

  const rememberedContext = sessionMessages.filter((m) => m.remembered).slice(-4);
  const recentSix = sessionMessages.slice(-6);
  const effectiveSummary = buildRollingSummary(sessionMessages, rollingSummary);
  const offerCooldown = detectStrongOverwhelm(userInput);
  const offerPrepareToSpeak = detectPrepareConversationCue(userInput);

  // 3. Check in-memory cache for identical requests (when no recent chat nuance differs)
  const profileVersion = getProfileVersionKey(profile, values);
  const docsSig = uploadedDocs.map((d) => d.id).join(',');
  const cacheKey = `${actionHint}|${forceDemoMode ? 'demo' : 'live'}|${profileVersion}|${docsSig}|${rememberedContext.map((m) => m.id).join(',')}|${recentSix.length === 0 ? 'fresh' : recentSix.map((m) => m.id).join(',')}|${userInput.trim().toLowerCase()}`;

  const cached = responseCache.get(cacheKey);
  if (cached) {
    if (onChunk) onChunk(cached.content);
    const totalMs = performance.now() - turnStart;
    recordTimingSample({
      task: `chat_${actionHint}`,
      mode: 'cached',
      safetyMs,
      ragMs,
      ttftMs: totalMs,
      totalMs,
    });
    return { ...cached, fromCache: true };
  }

  const systemInstruction = buildProfilePromptInstructions({
    profile,
    values,
    recentEmotions,
  });

  const maxOutputTokens =
    AI_MODEL_CONFIG.maxOutputTokensByLength[profile?.responseLength ?? 'short'];

  const recentBlock =
    recentSix.length > 0
      ? recentSix
          .map((m) => `${m.role === 'user' ? 'User' : 'Bridge'}: ${m.content.slice(0, 140)}`)
          .join('\n')
      : '';

  const rememberedBlock =
    rememberedContext.length > 0
      ? rememberedContext.map((m) => `[Remembered]: ${m.content.slice(0, 120)}`).join('\n')
      : '';

  const guidanceBlock =
    rag.passages.length > 0
      ? rag.passages
          .map(
            (p, idx) =>
              `[${idx + 1} | ${p.sourceName} (${p.documentRef}) | ${p.status}]: ${trimPassageWords(
                p.text,
                60
              )}`
          )
          .join('\n')
      : 'No matching KB passage.';

  const actionInstructionMap = {
    normal: 'Reply helpfully and warmly.',
    simplify: 'Rewrite even more simply in short everyday words.',
    express: 'Give clear ready-to-say sentences.',
    alternative: 'Suggest another way to express this (writing, card, or gesture).',
  };

  const fullPrompt = [
    `Goal: ${actionInstructionMap[actionHint]}`,
    effectiveSummary ? `Summary so far: ${effectiveSummary}` : '',
    rememberedBlock ? `Remembered:\n${rememberedBlock}` : '',
    recentBlock ? `Last turns:\n${recentBlock}` : '',
    `Guidance:\n${guidanceBlock}`,
    rag.passages.length === 0
      ? 'Note: No source matched; give general support and do NOT cite or invent sources.'
      : 'Use guidance gently without medical claims.',
    `User: ${userInput}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  let rawReply: AIProviderResponse;
  let firstChunkAt: number | null = null;

  if (forceDemoMode) {
    rawReply = await demoProvider.generateFromContext({
      userInput,
      profile,
      values,
      passages: rag.passages,
      rememberedContext,
      fallbackReason: 'Demo mode - rule-based replies, no AI model was used.',
    });
    if (onChunk) {
      firstChunkAt = performance.now();
      onChunk(rawReply.text);
    }
  } else {
    let lastError = 'Live AI model could not be reached.';
    let succeeded: AIProviderResponse | null = null;

    // Try streaming with 8s timeout + 1 automatic retry
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (signal?.aborted) {
        return {
          content: '',
          mode: 'live',
          retrievedPassages: rag.passages,
          cancelled: true,
        };
      }

      const combined = combineSignals(signal, AI_MODEL_CONFIG.requestTimeoutMs);
      try {
        succeeded = await geminiProvider.stream(
          {
            systemInstruction,
            prompt: fullPrompt,
            maxOutputTokens,
            signal: combined.signal,
          },
          (partialText) => {
            if (firstChunkAt === null) {
              firstChunkAt = performance.now();
            }
            onChunk?.(partialText);
          }
        );
        combined.cleanup();
        break;
      } catch (err) {
        combined.cleanup();
        // If cancelled explicitly by user/navigation, stop immediately without Demo fallback
        if (signal?.aborted) {
          return {
            content: '',
            mode: 'live',
            retrievedPassages: rag.passages,
            cancelled: true,
          };
        }
        lastError = combined.wasTimeout()
          ? `Live AI timed out after ${AI_MODEL_CONFIG.requestTimeoutMs / 1000}s`
          : err instanceof Error
            ? err.message
            : 'Live AI request failed';
      }
    }

    if (succeeded) {
      rawReply = succeeded;
    } else {
      rawReply = await demoProvider.generateFromContext({
        userInput,
        profile,
        values,
        passages: rag.passages,
        rememberedContext,
        fallbackReason: `${lastError} — switched to Demo mode.`,
      });
      if (onChunk) {
        firstChunkAt = performance.now();
        onChunk(rawReply.text);
      }
    }
  }

  const validated = validateAiOutput(rawReply.text);
  const personalised = postProcessResponse(
    validated.safeText,
    profile,
    userInput,
    rememberedContext.length,
    values
  );

  const finalContent =
    safety.action === 'medical_boundary_note' && safety.boundaryNote
      ? `${safety.boundaryNote}\n\n${personalised.processedText}`
      : personalised.processedText;

  const totalMs = performance.now() - turnStart;
  const ttftMs = firstChunkAt !== null ? firstChunkAt - turnStart : totalMs;

  recordTimingSample({
    task: `chat_${actionHint}`,
    mode: rawReply.mode,
    safetyMs,
    ragMs,
    ttftMs,
    totalMs,
  });

  const finalResult: AssistantTurnResult = {
    content: finalContent,
    mode: rawReply.mode,
    fallbackReason: rawReply.fallbackReason,
    explanation: personalised.explanation,
    retrievedPassages: rag.passages,
    noSourceNotice: rag.passages.length === 0 ? NO_MATCHING_GUIDANCE_NOTICE : undefined,
    readyToUseSentence: personalised.readyToUseSentence,
    suggestedCard: personalised.suggestedCard,
    offerCooldown,
    offerPrepareToSpeak,
    safetyNotice: validated.wasReplaced
      ? validated.reason
      : safety.action === 'medical_boundary_note'
        ? 'Medical boundary note added: encouraged consulting a qualified professional.'
        : undefined,
  };

  if (!finalResult.cancelled && finalResult.content) {
    responseCache.set(cacheKey, finalResult);
    if (responseCache.size > 40) {
      const oldestKey = responseCache.keys().next().value;
      if (oldestKey) responseCache.delete(oldestKey);
    }
  }

  return finalResult;
}

/**
 * Convenience wrapper for non-streaming callers (tests & action helpers).
 */
export async function runAssistantTurn(params: {
  userInput: string;
  profile: UserProfile | null;
  values?: ValueEntry[];
  recentEmotions?: EmotionEntry[];
  uploadedDocs: KBDocument[];
  sessionMessages: ChatMessage[];
  forceDemoMode?: boolean;
  actionHint?: 'normal' | 'simplify' | 'express' | 'alternative';
}): Promise<AssistantTurnResult> {
  return streamAssistantTurn(params);
}

export async function suggestFeelingsCandidates(params: {
  weather: string;
  intensity: number;
  bodyClues: string[];
  sceneEvent: string;
  thoughtBubble: string;
  uploadedDocs: KBDocument[];
  profile: UserProfile | null;
  forceDemoMode?: boolean;
}): Promise<{
  candidates: CandidateFeelingWord[];
  mode: 'live' | 'demo';
  retrievedPassages: RetrievedPassage[];
}> {
  const {
    weather,
    intensity,
    bodyClues,
    sceneEvent,
    thoughtBubble,
    uploadedDocs,
    profile,
    forceDemoMode = false,
  } = params;

  const query = `naming feelings clues ${weather} ${bodyClues.join(' ')} ${sceneEvent} ${thoughtBubble}`;
  const rag = retrieveRelevantPassages(query, uploadedDocs, 2);

  const defaultByWeather: Record<string, CandidateFeelingWord[]> = {
    Stormy: [
      { word: 'Overwhelmed', explanation: 'Feeling like too much is happening at once.' },
      { word: 'Frustrated', explanation: 'Feeling stuck or upset when things feel unfair or hard.' },
      { word: 'Tense', explanation: 'Feeling wound up and needing space to settle.' },
      { word: 'Protective', explanation: 'Wanting to guard your space or energy.' },
    ],
    Foggy: [
      { word: 'Confused', explanation: 'Finding it hard to see what comes next.' },
      { word: 'Drained', explanation: 'Low on energy after trying hard for a while.' },
      { word: 'Unsure', explanation: 'Not quite certain how to describe things yet.' },
      { word: 'Quiet', explanation: 'Needing gentle space without fast questions.' },
    ],
    Windy: [
      { word: 'Nervous', explanation: 'Feeling jittery or worried about what might happen.' },
      { word: 'Restless', explanation: 'Hard to sit still when your mind is racing.' },
      { word: 'Alert', explanation: 'Noticing lots of details around you.' },
      { word: 'Hopeful', explanation: 'Ready for change even if you feel unsure.' },
    ],
    Cloudy: [
      { word: 'Left out', explanation: 'Feeling disconnected or unseen by people nearby.' },
      { word: 'Tired', explanation: 'Body or mind feeling heavy and ready for rest.' },
      { word: 'Disappointed', explanation: 'Wishing something had gone differently.' },
      { word: 'Wistful', explanation: 'Quietly thinking about what you wish was easier.' },
    ],
    Sunny: [
      { word: 'Proud', explanation: 'Pleased about something you tried or handled.' },
      { word: 'Relieved', explanation: 'Feeling lighter now that something hard passed.' },
      { word: 'Curious', explanation: 'Interested to explore or try something new.' },
      { word: 'Glad', explanation: 'Feeling comfortable and positive right now.' },
    ],
    Calm: [
      { word: 'Steady', explanation: 'Feeling balanced and able to take things slowly.' },
      { word: 'Peaceful', explanation: 'Settled with enough quiet space.' },
      { word: 'Ready', explanation: 'Comfortable enough to try a small step.' },
      { word: 'Content', explanation: 'Okay with how things feel right now.' },
    ],
  };

  const fallbackCandidates = defaultByWeather[weather] ?? defaultByWeather.Cloudy;

  const safety = assessInputSafety(`${sceneEvent} ${thoughtBubble}`);
  if (safety.action === 'crisis_fallback' || forceDemoMode) {
    return {
      candidates: fallbackCandidates,
      mode: 'demo',
      retrievedPassages: rag.passages,
    };
  }

  try {
    const prompt = [
      `Suggest 4 everyday candidate feeling words that MIGHT fit what the user described.`,
      `Never diagnose. Return ONLY JSON array: [{"word":"...","explanation":"one short plain sentence"}]`,
      `Weather: ${weather} (${intensity}/5). Clues: ${bodyClues.join(', ') || 'none'}.`,
      `Scene: ${sceneEvent || 'not specified'}. Mind: ${thoughtBubble || 'not specified'}.`,
    ].join('\n');

    const combined = combineSignals(undefined, AI_MODEL_CONFIG.requestTimeoutMs);
    const res = await geminiProvider.generate({
      systemInstruction: buildProfilePromptInstructions({ profile }),
      prompt,
      maxOutputTokens: 250,
      signal: combined.signal,
    });
    combined.cleanup();

    const jsonMatch = res.text.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]) as Array<{ word?: string; explanation?: string }>;
      const valid = parsed
        .filter((item) => typeof item.word === 'string' && typeof item.explanation === 'string')
        .slice(0, 4)
        .map((item) => {
          const check = validateAiOutput(`${item.word} ${item.explanation}`);
          return {
            word: item.word!.trim(),
            explanation: check.wasReplaced
              ? 'An everyday feeling you can pick if it fits.'
              : item.explanation!.trim(),
          };
        });
      if (valid.length >= 3) {
        return { candidates: valid, mode: 'live', retrievedPassages: rag.passages };
      }
    }
  } catch {
    // Fall back deterministically
  }

  return { candidates: fallbackCandidates, mode: 'demo', retrievedPassages: rag.passages };
}

export async function generateCompanionCheckinReply(params: {
  feeling: string;
  helpArea: string;
  activityType: ActivityKind;
  userNotes: string;
  profile: UserProfile | null;
  values?: ValueEntry[];
  forceDemoMode?: boolean;
}): Promise<{
  supportText: string;
  suggestedExercise: string;
  mode: 'live' | 'demo';
  fallbackReason?: string;
}> {
  const {
    feeling,
    helpArea,
    activityType,
    userNotes,
    profile,
    values = [],
    forceDemoMode = false,
  } = params;

  const activityLabelMap: Record<ActivityKind, string> = {
    expressing_need: 'Expressing a need',
    describing_experience: 'Describing an experience',
    communicating_preferences: 'Communicating preferences',
    say_it_with_card: 'Say it with a card',
    name_the_feeling: 'Name the feeling',
  };

  const defaultExercises: Record<ActivityKind, string> = {
    expressing_need:
      'Complete one short sentence: "Right now I need ___ so I can feel calmer."',
    describing_experience:
      'Write or pick 3 clues: where you were, what felt hard, and one thing that helped.',
    communicating_preferences:
      'Pick one communication request you can show someone today, such as "Please give me extra time to answer."',
    say_it_with_card:
      'Pick or write a short communication card below, or open Prepare to Speak when getting ready for a conversation.',
    name_the_feeling:
      'Choose one everyday feeling word that fits your weather today without judging it.',
  };

  // Fast instant path when user left optional note empty (common check-in case -> 0 model wait!)
  if (forceDemoMode || !userNotes.trim()) {
    const instantText = `Thank you for checking in today. Feeling "${feeling.toLowerCase()}" while working on "${helpArea.toLowerCase()}" is completely okay — let us take one calm step with ${activityLabelMap[
      activityType
    ].toLowerCase()}.`;
    const processed = postProcessResponse(instantText, profile, helpArea, 0, values);
    return {
      supportText: processed.processedText,
      suggestedExercise: defaultExercises[activityType],
      mode: forceDemoMode ? 'demo' : 'live',
      fallbackReason: forceDemoMode
        ? 'Demo mode - rule-based replies, no AI model was used.'
        : undefined,
    };
  }

  try {
    const prompt = [
      `Daily check-in: Feeling=${feeling}, Need=${helpArea}, Activity=${activityLabelMap[activityType]}.`,
      `Note: ${userNotes}`,
      `Reply in 2 short warm sentences.`,
    ].join('\n');

    const combined = combineSignals(undefined, AI_MODEL_CONFIG.requestTimeoutMs);
    const live = await geminiProvider.generate({
      systemInstruction: buildProfilePromptInstructions({ profile, values }),
      prompt,
      maxOutputTokens: 160,
      signal: combined.signal,
    });
    combined.cleanup();

    const validated = validateAiOutput(live.text);
    const processed = postProcessResponse(
      validated.safeText,
      profile,
      `${helpArea} ${userNotes}`,
      0,
      values
    );
    return {
      supportText: processed.processedText,
      suggestedExercise: defaultExercises[activityType],
      mode: 'live',
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Live AI unavailable';
    const fallback = `Thank you for checking in. Feeling "${feeling.toLowerCase()}" while working on "${helpArea.toLowerCase()}" is completely okay. Take your time with the activity below.`;
    const processed = postProcessResponse(fallback, profile, helpArea, 0, values);
    return {
      supportText: processed.processedText,
      suggestedExercise: defaultExercises[activityType],
      mode: 'demo',
      fallbackReason: reason,
    };
  }
}

export async function generateValueSentences(params: {
  label: string;
  reason: string;
  profile: UserProfile | null;
  forceDemoMode?: boolean;
}): Promise<{
  generatedStatement: string;
  boundaryAsk: string;
  mode: 'live' | 'demo';
}> {
  const { label, reason, profile, forceDemoMode = false } = params;
  const lower = label.toLowerCase();

  const defaults: Record<string, { statement: string; ask: string }> = {
    honesty: {
      statement: 'Because I value honesty, I want to tell you when I did not understand.',
      ask: 'Please tell me plainly if something changes so I know what to expect.',
    },
    kindness: {
      statement: 'Because I value kindness, I try to speak calmly even when something feels hard.',
      ask: 'Please speak patiently with me when I am finding words difficult.',
    },
    courage: {
      statement: 'Because I value courage, I am practising sharing what I need even when nervous.',
      ask: 'Thank you for listening while I take a moment to say this.',
    },
    patience: {
      statement: 'Because I value patience, I do better when we move one step at a time.',
      ask: 'Please give me a few extra seconds to think before I answer.',
    },
    respect: {
      statement: 'Because I value respect, I want us both to feel heard in this conversation.',
      ask: 'Please listen to my written note or card the same way as spoken words.',
    },
    independence: {
      statement: 'Because I value independence, I like choosing from clear options myself.',
      ask: 'Please offer me two clear choices instead of deciding for me.',
    },
    family: {
      statement: 'Because I value family, I want to share what helps me stay calm at home.',
      ask: 'Can we agree on a quiet signal when I need five minutes to reset?',
    },
    curiosity: {
      statement: 'Because I value curiosity, I like asking questions until something makes sense.',
      ask: 'Could you show me one simple example so I can understand better?',
    },
    fairness: {
      statement: 'Because I value fairness, I want a clear chance to share my side too.',
      ask: 'Please give me the same turn to respond in writing or at my own pace.',
    },
    learning: {
      statement: 'Because I value learning, I keep practising new ways to share my thoughts.',
      ask: 'Written steps help me remember and learn more smoothly.',
    },
    friendship: {
      statement: 'Because I value friendship, I want to tell my friends when noise feels overwhelming.',
      ask: 'If I step outside for a few minutes, it just means I need a short quiet break.',
    },
    calm: {
      statement: 'Because I value calm, I protect my focus by taking quiet breaks when needed.',
      ask: 'Could we talk in a quieter corner so I can stay relaxed?',
    },
  };

  const fallback = defaults[lower] ?? {
    statement: `Because I value ${lower}, this matters when I express what I need.`,
    ask: `Please support me in ways that respect ${lower}.`,
  };

  if (!forceDemoMode && reason.trim()) {
    try {
      const prompt = [
        `Value: ${label}. Why it matters: "${reason}".`,
        `Write 2 short first-person lines:`,
        `STATEMENT: Because I value ${lower}, ...`,
        `ASK: A polite boundary or ask.`,
      ].join('\n');

      const combined = combineSignals(undefined, AI_MODEL_CONFIG.requestTimeoutMs);
      const live = await geminiProvider.generate({
        systemInstruction: buildProfilePromptInstructions({ profile }),
        prompt,
        maxOutputTokens: 160,
        signal: combined.signal,
      });
      combined.cleanup();

      const validated = validateAiOutput(live.text);
      const stmtMatch = validated.safeText.match(/STATEMENT:\s*(.+)/i);
      const askMatch = validated.safeText.match(/ASK:\s*(.+)/i);
      if (stmtMatch && askMatch) {
        return {
          generatedStatement: stmtMatch[1].trim(),
          boundaryAsk: askMatch[1].trim(),
          mode: 'live',
        };
      }
    } catch {
      // Fall back below
    }
  }

  return {
    generatedStatement: fallback.statement,
    boundaryAsk: fallback.ask,
    mode: 'demo',
  };
}

export async function generatePersonalisedCard(params: {
  situation: string;
  profile: UserProfile | null;
  forceDemoMode?: boolean;
}): Promise<{
  title: string;
  message: string;
  mode: 'live' | 'demo';
}> {
  const { situation, profile, forceDemoMode = false } = params;
  const intent = detectCommunicationIntent(situation);

  // Instant zero-model-call match when situation clearly matches an intent & is short
  if (forceDemoMode || (intent.intent !== 'general' && situation.trim().split(/\s+/).length <= 5)) {
    return {
      title: situation.trim().slice(0, 42) || intent.suggestedCard.title,
      message: intent.readySentence,
      mode: forceDemoMode ? 'demo' : 'live',
    };
  }

  try {
    const combined = combineSignals(undefined, AI_MODEL_CONFIG.requestTimeoutMs);
    const live = await geminiProvider.generate({
      systemInstruction:
        'Write 1 short respectful first-person card message (1-2 short sentences max). Return ONLY the message text.',
      prompt: `Situation: ${situation}. Style: ${
        profile?.preferences.simpleWords ? 'simple words' : 'clear polite words'
      }.`,
      maxOutputTokens: 100,
      signal: combined.signal,
    });
    combined.cleanup();

    const validated = validateAiOutput(live.text);
    if (!validated.wasReplaced) {
      return {
        title: situation.trim().slice(0, 42) || intent.suggestedCard.title,
        message: validated.safeText.replace(/^["']|["']$/g, ''),
        mode: 'live',
      };
    }
  } catch {
    // Fallback below
  }

  return {
    title: situation.trim().slice(0, 42) || intent.suggestedCard.title,
    message: intent.readySentence,
    mode: 'demo',
  };
}
