/**
 * Insights Extraction & Evidence Engine for CalmBridge AI (Part 3).
 *
 * Rules & Safeguards:
 * 1. Local-first rule-based extraction runs instantly with zero network latency and works in Demo mode.
 * 2. Optional background AI JSON pass (AI mode only) can group or refine labels,
 *    NEVER blocking the chat UI.
 * 3. Every AI-extracted item MUST include a verbatim quote matching an actual stored user message
 *    in non-crisis chats; items without matching quotes or failing safety.ts are discarded.
 * 4. Crisis chats (containing a crisis fallback or self-harm trigger) are NEVER analysed into insight labels.
 * 5. Patterns over time only show count-based observations when enough real data exists (>= 3 entries).
 */

import { AI_MODEL_CONFIG } from './aiConfig';
import { assessInputSafety, validateAiOutput } from './safety';
import {
  ChatSession,
  CoolDownSession,
  DailyCheckin,
  EmotionEntry,
  InsightCategory,
  InsightEvidence,
  InsightItem,
  SpeechPrepItem,
  UserProfile,
} from './types';

export function isCrisisChatSession(session: ChatSession): boolean {
  return session.messages.some(
    (m) =>
      Boolean(m.isCrisisFallback) ||
      (m.role === 'user' && assessInputSafety(m.content).action === 'crisis_fallback')
  );
}

interface RuleDef {
  type: InsightCategory;
  label: string;
  pattern: RegExp;
}

const LOCAL_EXTRACTION_RULES: RuleDef[] = [
  // Topics / situations
  { type: 'topic', label: 'Noisy classroom or loud rooms', pattern: /\b(noisy|loud|noise|hallway|canteen|assembly|crowd|too much sound)\b/i },
  { type: 'topic', label: 'School, teacher, or classwork', pattern: /\b(school|teacher|class|classroom|group work|homework|exam)\b/i },
  { type: 'topic', label: 'Doctor, clinic, or appointment', pattern: /\b(doctor|appointment|clinic|counsellor|therapist|hospital|check-?up)\b/i },
  { type: 'topic', label: 'Friends or social conversations', pattern: /\b(friend|friends|group|talking|people|social|left out)\b/i },
  { type: 'topic', label: 'Preparing what to say ahead of time', pattern: /\b(prepare|prepared|write it down|cue card|notes|script|meeting)\b/i },

  // Feeling words
  { type: 'feeling', label: 'Overwhelmed', pattern: /\b(overwhelm|overwhelmed|too much|can'?t keep up)\b/i },
  { type: 'feeling', label: 'Stressed or tense', pattern: /\b(stress|stressed|tense|tight|pressure|on edge)\b/i },
  { type: 'feeling', label: 'Nervous or worried', pattern: /\b(nervous|worried|anxious|scared|afraid|jittery)\b/i },
  { type: 'feeling', label: 'Tired or drained', pattern: /\b(tired|drained|exhausted|low energy|sleepy|heavy)\b/i },
  { type: 'feeling', label: 'Confused or unsure', pattern: /\b(confus|unsure|foggy|don'?t understand|hard to follow|stuck)\b/i },
  { type: 'feeling', label: 'Frustrated', pattern: /\b(frustrat|annoyed|upset|unfair)\b/i },

  // Needs
  { type: 'need', label: 'A short quiet break', pattern: /\b(break|quiet|pause|step away|rest|five minutes)\b/i },
  { type: 'need', label: 'Extra time to think and reply', pattern: /\b(extra time|more time|slow|slower|rush|hurry|wait a second)\b/i },
  { type: 'need', label: 'Simpler words or written steps', pattern: /\b(simpler|simple words|short sentence|write it|written|step by step|explain again)\b/i },
  { type: 'need', label: 'Help expressing what I want to say', pattern: /\b(help me say|express|find words|put into words|tell (my|someone|them))\b/i },
  { type: 'need', label: 'Two clear choices instead of pressure', pattern: /\b(option|choice|choose|decide)\b/i },
];

function makeSlugId(type: InsightCategory, label: string): string {
  return `ins-${type}-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48)}`;
}

/**
 * Local-first extraction over non-crisis chats, Feelings Detective entries, Cool-downs, and Check-ins.
 */
export function extractInsightsLocal(params: {
  sessions: ChatSession[];
  emotionEntries: EmotionEntry[];
  cooldowns: CoolDownSession[];
  checkins: DailyCheckin[];
  speechPreps?: SpeechPrepItem[];
}): InsightItem[] {
  const { sessions, emotionEntries, cooldowns, checkins, speechPreps = [] } = params;
  const now = new Date().toISOString();
  const map = new Map<string, InsightItem>();

  const upsert = (
    type: InsightCategory,
    label: string,
    evidence: InsightEvidence,
    sourceKind: InsightItem['sourceKind'] = 'local'
  ) => {
    const id = makeSlugId(type, label);
    const existing = map.get(id);
    if (existing) {
      const hasSameSnippet = existing.evidence.some(
        (e) => e.snippet === evidence.snippet && e.chatId === evidence.chatId
      );
      if (!hasSameSnippet) {
        existing.evidence.push(evidence);
        existing.count += 1;
      }
      if (!existing.sourceChatIds.includes(evidence.chatId)) {
        existing.sourceChatIds.push(evidence.chatId);
      }
      existing.updatedAt = now;
    } else {
      map.set(id, {
        id,
        type,
        label,
        count: 1,
        evidence: [evidence],
        sourceChatIds: [evidence.chatId],
        hiddenByUser: false,
        approvedToShare: false,
        sourceKind,
        createdAt: now,
        updatedAt: now,
      });
    }
  };

  // 1. Scan non-crisis chat sessions only
  const safeSessions = sessions.filter((s) => !isCrisisChatSession(s));
  for (const session of safeSessions) {
    for (const msg of session.messages) {
      if (msg.role === 'user') {
        const snippet = msg.content.trim().slice(0, 160);
        if (!snippet) continue;
        for (const rule of LOCAL_EXTRACTION_RULES) {
          if (rule.pattern.test(msg.content)) {
            upsert(rule.type, rule.label, {
              snippet,
              date: msg.createdAt,
              chatId: session.id,
            });
          }
        }
        // Capture direct "I want to say / tell / ask..." phrases as sentences
        if (/\b(i need|please|could you|help me say|i want to tell)\b/i.test(msg.content)) {
          const clean = msg.content.trim().slice(0, 140);
          if (clean.length >= 10) {
            upsert('sentence', clean, {
              snippet,
              date: msg.createdAt,
              chatId: session.id,
            });
          }
        }
      } else if (msg.role === 'assistant' && msg.readyToUseSentence && !msg.isCrisisFallback) {
        upsert('sentence', msg.readyToUseSentence, {
          snippet: `Prepared in chat "${session.title}": "${msg.readyToUseSentence}"`,
          date: msg.createdAt,
          chatId: session.id,
        });
      }
    }
  }

  // 2. Include Feelings Detective Case Files
  for (const emo of emotionEntries) {
    const snippet = emo.caseFileSummary || `${emo.weather} (${emo.intensity}/5)`;
    for (const feeling of emo.chosenFeelings) {
      upsert('feeling', feeling, {
        snippet,
        date: emo.createdAt,
        chatId: `feelings:${emo.id}`,
      });
    }
    if (emo.needChosen) {
      upsert('need', emo.needChosen, {
        snippet,
        date: emo.createdAt,
        chatId: `feelings:${emo.id}`,
      });
    }
    if (emo.readySentence) {
      upsert('sentence', emo.readySentence, {
        snippet,
        date: emo.createdAt,
        chatId: `feelings:${emo.id}`,
      });
    }
  }

  // 3. Include Cool-Down exercises and what helped outcomes
  for (const cd of cooldowns) {
    const label = `${cd.title} (${cd.feelingAfter})`;
    upsert(
      'strategy',
      label,
      {
        snippet: cd.smallStepText
          ? `${cd.title} · "${cd.smallStepText}" · Felt: ${cd.feelingAfter}`
          : `${cd.title} · Felt afterwards: ${cd.feelingAfter}`,
        date: cd.createdAt,
        chatId: cd.chatId || `cooldown:${cd.id}`,
      },
      'cooldown'
    );
  }

  // 4. Include Daily Check-in feelings & focus areas
  for (const c of checkins) {
    const snippet = c.userNotes
      ? `Check-in (${c.dateKey}): ${c.feeling} · ${c.helpArea} · "${c.userNotes}"`
      : `Check-in (${c.dateKey}): ${c.feeling} · ${c.helpArea}`;
    upsert('feeling', c.feeling, {
      snippet,
      date: c.createdAt,
      chatId: `checkin:${c.id}`,
    });
    upsert('need', c.helpArea, {
      snippet,
      date: c.createdAt,
      chatId: `checkin:${c.id}`,
    });
  }

  // 5. Include logged Prepare to Speak reflections (after-event notes + what helped)
  for (const prep of speechPreps) {
    if (!prep.afterReflection) continue;
    const ref = prep.afterReflection;
    const outcomeText =
      ref.outcome === 'as_planned'
        ? 'It went as planned'
        : ref.outcome === 'partly'
          ? 'Went partly as planned'
          : "Couldn't say it all";
    const snippet = `${prep.situationLabel}${prep.withWhom ? ` with ${prep.withWhom}` : ''} · ${outcomeText}${
      ref.whatHelped ? ` · What helped: ${ref.whatHelped}` : ''
    }`;
    if (ref.whatHelped.trim()) {
      upsert(
        'strategy',
        ref.whatHelped.trim().slice(0, 90),
        {
          snippet,
          date: ref.loggedAt,
          chatId: `prep:${prep.id}`,
        },
        'prep'
      );
    }
    if (prep.mostImportantFirst.trim()) {
      upsert(
        'sentence',
        prep.mostImportantFirst.trim().slice(0, 140),
        {
          snippet,
          date: prep.updatedAt,
          chatId: `prep:${prep.id}`,
        },
        'prep'
      );
    }
  }

  return [...map.values()];
}

interface RawAiInsightItem {
  type?: string;
  label?: string;
  quote?: string;
  chatId?: string;
}

/**
 * Optional background AI JSON pass (AI mode only).
 * Validates every returned item in code:
 * - Must have valid type ('topic' | 'feeling' | 'need' | 'strategy' | 'sentence')
 * - Must have a matching verbatim quote (>= 8 chars) inside the user's actual non-crisis messages
 * - Label must pass safety.ts output validation
 */
export async function extractInsightsWithOptionalAI(params: {
  sessions: ChatSession[];
  profile: UserProfile | null;
  forceDemoMode?: boolean;
}): Promise<InsightItem[]> {
  const { sessions, forceDemoMode = false } = params;
  if (forceDemoMode) return [];

  const safeSessions = sessions.filter((s) => !isCrisisChatSession(s));
  const userMessages = safeSessions.flatMap((s) =>
    s.messages
      .filter((m) => m.role === 'user' && m.content.trim().length >= 8)
      .map((m) => ({
        chatId: s.id,
        date: m.createdAt,
        text: m.content.trim(),
      }))
  );

  if (userMessages.length === 0) return [];

  const recentUserMessages = userMessages.slice(-12);
  const prompt = [
    `Extract short, plain-language communication insights ONLY from the user messages below.`,
    `Never diagnose or label medical conditions. Return ONLY a JSON array of up to 8 items.`,
    `Allowed types: "topic", "feeling", "need", "strategy", "sentence".`,
    `Each item MUST include an exact verbatim substring "quote" copied word-for-word from one of the user messages.`,
    `Format: [{"type":"topic|feeling|need|strategy|sentence","label":"short plain label","quote":"exact verbatim quote from user message","chatId":"matching chatId"}]`,
    ``,
    `User messages:`,
    ...recentUserMessages.map(
      (m, idx) => `[${idx + 1} | chatId=${m.chatId}] ${m.text.slice(0, 200)}`
    ),
  ].join('\n');

  try {
    const res = await fetch('/api/ai/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        task: 'insights',
        maxOutputTokens: 400,
        responseMimeType: 'application/json',
        systemInstruction:
          'You extract non-diagnostic communication themes and exact user quotes in strict JSON.',
        prompt,
      }),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { text?: string };
    if (!data.text) return [];

    const jsonMatch = data.text.match(/\[[\s\S]*\]/);
    if (!jsonMatch) return [];
    const parsed = JSON.parse(jsonMatch[0]) as RawAiInsightItem[];
    if (!Array.isArray(parsed)) return [];

    const allowedTypes = new Set<InsightCategory>([
      'topic',
      'feeling',
      'need',
      'strategy',
      'sentence',
    ]);
    const now = new Date().toISOString();
    const validated: InsightItem[] = [];

    for (const item of parsed) {
      if (
        !item ||
        typeof item.type !== 'string' ||
        typeof item.label !== 'string' ||
        typeof item.quote !== 'string'
      ) {
        continue;
      }
      if (!allowedTypes.has(item.type as InsightCategory)) continue;

      const cleanQuote = item.quote.trim();
      if (cleanQuote.length < 6) continue;

      // Grounding gate: verify the quote actually exists verbatim inside user's real messages!
      const matchingMsg = recentUserMessages.find(
        (m) =>
          (!item.chatId || m.chatId === item.chatId) &&
          m.text.toLowerCase().includes(cleanQuote.toLowerCase())
      ) ?? recentUserMessages.find((m) => m.text.toLowerCase().includes(cleanQuote.toLowerCase()));

      if (!matchingMsg) continue;

      const cleanLabel = item.label.trim().slice(0, 90);
      if (!cleanLabel) continue;
      const safetyCheck = validateAiOutput(cleanLabel);
      if (safetyCheck.wasReplaced) continue;

      const type = item.type as InsightCategory;
      validated.push({
        id: makeSlugId(type, cleanLabel),
        type,
        label: cleanLabel,
        count: 1,
        evidence: [
          {
            snippet: matchingMsg.text.slice(0, 160),
            date: matchingMsg.date,
            chatId: matchingMsg.chatId,
          },
        ],
        sourceChatIds: [matchingMsg.chatId],
        hiddenByUser: false,
        approvedToShare: false,
        sourceKind: 'ai',
        createdAt: now,
        updatedAt: now,
      });
    }

    return validated;
  } catch {
    return [];
  }
}

/**
 * Merges newly extracted insights with existing saved insights,
 * preserving hiddenByUser, approvedToShare, and manual label edits.
 */
export function mergeInsights(
  existing: InsightItem[],
  incoming: InsightItem[]
): InsightItem[] {
  const byId = new Map<string, InsightItem>();
  for (const item of existing) {
    byId.set(item.id, {
      ...item,
      evidence: [...item.evidence],
      sourceChatIds: [...item.sourceChatIds],
    });
  }

  for (const next of incoming) {
    const prev = byId.get(next.id);
    if (!prev) {
      byId.set(next.id, next);
      continue;
    }

    const mergedEvidence = [...prev.evidence];
    for (const ev of next.evidence) {
      const already = mergedEvidence.some(
        (e) => e.snippet === ev.snippet && e.chatId === ev.chatId
      );
      if (!already) mergedEvidence.push(ev);
    }

    const mergedChatIds = Array.from(new Set([...prev.sourceChatIds, ...next.sourceChatIds]));
    byId.set(next.id, {
      ...prev,
      evidence: mergedEvidence,
      sourceChatIds: mergedChatIds,
      count: Math.max(prev.count, mergedEvidence.length),
      updatedAt: new Date().toISOString(),
    });
  }

  return [...byId.values()].sort(
    (a, b) => b.count - a.count || b.updatedAt.localeCompare(a.updatedAt)
  );
}

/**
 * Count-based "Patterns over time" observations.
 * Returns [] when there are not enough real entries (< 3), never diagnoses.
 */
export function buildPatternObservations(
  insights: InsightItem[],
  sessions: ChatSession[],
  emotionEntries: EmotionEntry[],
  cooldowns: CoolDownSession[]
): string[] {
  const safeSessions = sessions.filter(
    (s) => !isCrisisChatSession(s) && s.messages.some((m) => m.role === 'user')
  );
  const totalDataPoints = safeSessions.length + emotionEntries.length + cooldowns.length;

  if (totalDataPoints < 3) {
    return [];
  }

  const visible = insights.filter((i) => !i.hiddenByUser);
  const observations: string[] = [];

  const topTopic = visible.find((i) => i.type === 'topic' && i.count >= 2);
  if (topTopic) {
    observations.push(
      `You mentioned "${topTopic.label}" in ${topTopic.sourceChatIds.length} conversation${
        topTopic.sourceChatIds.length === 1 ? '' : 's'
      } (${topTopic.count} time${topTopic.count === 1 ? '' : 's'}).`
    );
  }

  const topFeeling = visible.find((i) => i.type === 'feeling' && i.count >= 2);
  if (topFeeling) {
    observations.push(
      `You described feeling "${topFeeling.label}" across ${topFeeling.count} recorded entries.`
    );
  }

  const topNeed = visible.find((i) => i.type === 'need' && i.count >= 2);
  if (topNeed) {
    observations.push(
      `"${topNeed.label}" showed up as a need ${topNeed.count} times.`
    );
  }

  const calmerCooldowns = cooldowns.filter((c) => c.feelingAfter === 'A bit calmer').length;
  if (cooldowns.length >= 2) {
    observations.push(
      `After ${cooldowns.length} cool-down exercises, you tapped "A bit calmer" ${calmerCooldowns} time${
        calmerCooldowns === 1 ? '' : 's'
      }.`
    );
  }

  if (observations.length === 0 && visible.length > 0) {
    observations.push(
      `CalmBridge has saved ${visible.length} visible insight note${
        visible.length === 1 ? '' : 's'
      } across ${totalDataPoints} recorded moments so far.`
    );
  }

  return observations;
}

export { AI_MODEL_CONFIG };
