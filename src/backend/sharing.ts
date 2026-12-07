/**
 * User-Controlled Care Circle Sharing Helpers.
 * Builds structured Share Packets from user-selected data including approved Insights.
 * NEVER sends anything automatically — only prepares text, mailto: links, clipboard copy, or .txt download.
 */

import {
  CareCircleContact,
  ChatSession,
  CommunicationSummary,
  DailyCheckin,
  EmotionEntry,
  GoalItem,
  InsightItem,
  SpeechPrepItem,
  UserProfile,
  ValueEntry,
} from './types';

export interface SharePacketSelections {
  includeSummary: boolean;
  selectedEmotionIds: string[];
  includePreferences: boolean;
  includeValues: boolean;
  includeGoals: boolean;
  selectedPrepIds?: string[];
  includeApprovedInsights?: boolean;
  selectedMessageIds: string[];
}

export function buildSharePacketText(params: {
  recipient: CareCircleContact | null;
  profile: UserProfile | null;
  latestSummary: CommunicationSummary | null;
  checkins: DailyCheckin[];
  emotionEntries: EmotionEntry[];
  values: ValueEntry[];
  goals: GoalItem[];
  speechPreps?: SpeechPrepItem[];
  sessions: ChatSession[];
  approvedInsights?: InsightItem[];
  selections: SharePacketSelections;
}): { packetText: string; includedSections: string[] } {
  const {
    recipient,
    profile,
    latestSummary,
    checkins,
    emotionEntries,
    values,
    goals,
    speechPreps = [],
    sessions,
    approvedInsights = [],
    selections,
  } = params;

  const lines: string[] = [];
  const includedSections: string[] = [];

  lines.push('CALMBRIDGE AI — SHARED COMMUNICATION PACKET');
  lines.push(`Prepared by: ${profile?.displayName || 'User'}`);
  if (recipient) {
    lines.push(`Prepared for: ${recipient.name} (${recipient.role})`);
  }
  lines.push(`Date: ${new Date().toLocaleDateString()}`);
  lines.push('Note: Shared voluntarily by the user. CalmBridge AI is a supportive communication tool, not a medical record.');
  lines.push('');

  if (selections.includeSummary) {
    includedSections.push('Communication Summary');
    lines.push('--- 1. WHAT I WANT TO SHARE (SUMMARY) ---');
    if (latestSummary) {
      lines.push(`Wanted to communicate: ${latestSummary.sections.wantedToCommunicate}`);
      lines.push(`Difficult situations: ${latestSummary.sections.difficultSituations}`);
      lines.push(`What helped: ${latestSummary.sections.whatHelped}`);
      lines.push(`Important points: ${latestSummary.sections.importantPointsToShare}`);
    } else if (checkins.length > 0) {
      const recent = checkins[0];
      lines.push(`Recent check-in (${recent.dateKey}): Felt ${recent.feeling}. Focus: ${recent.helpArea}.`);
    } else {
      lines.push('No saved summary yet.');
    }
    lines.push('');
  }

  const chosenEmotions = emotionEntries.filter((e) =>
    selections.selectedEmotionIds.includes(e.id)
  );
  if (chosenEmotions.length > 0) {
    includedSections.push(`Feelings Case Files (${chosenEmotions.length})`);
    lines.push('--- 2. FEELINGS CASE FILES ---');
    chosenEmotions.forEach((entry) => {
      lines.push(
        `• ${new Date(entry.createdAt).toLocaleDateString()} | Weather: ${entry.weather} (${entry.intensity}/5) | Feelings: ${entry.chosenFeelings.join(', ') || 'Unsure'}`
      );
      lines.push(`  Case file: ${entry.caseFileSummary}`);
      lines.push(`  Ready sentence: "${entry.readySentence}"`);
    });
    lines.push('');
  }

  if (selections.includeApprovedInsights !== false && approvedInsights.length > 0) {
    includedSections.push(`Approved Insights (${approvedInsights.length})`);
    lines.push('--- 3. APPROVED COMMUNICATION INSIGHTS (USER-SELECTED) ---');
    approvedInsights.forEach((ins) => {
      const sampleSnippet = ins.evidence[0]?.snippet
        ? ` (Example: "${ins.evidence[0].snippet.slice(0, 100)}")`
        : '';
      lines.push(`• [${ins.type}] ${ins.label}${sampleSnippet}`);
    });
    lines.push('');
  }

  if (selections.includePreferences && profile) {
    includedSections.push('Communication Preferences');
    lines.push('--- 4. HOW I COMMUNICATE BEST ---');
    const prefs: string[] = [];
    if (profile.preferences.shortSentences) prefs.push('Short sentences');
    if (profile.preferences.simpleWords) prefs.push('Simple everyday words');
    if (profile.preferences.stepByStep) prefs.push('Step-by-step instructions');
    if (profile.preferences.visualCards) prefs.push('Visual communication cards');
    if (profile.preferences.extraTime) prefs.push('Extra time to answer without rushing');
    if (profile.preferences.examples) prefs.push('Helpful examples');
    lines.push(`Preferences: ${prefs.join(', ') || 'Standard'}`);
    lines.push(`Length & Tone: ${profile.responseLength} replies · ${profile.interactionStyle} tone`);
    if (profile.supportRequirements) {
      lines.push(`Support needs: ${profile.supportRequirements}`);
    }
    if (profile.helpfulApproaches) {
      lines.push(`What helps: ${profile.helpfulApproaches}`);
    }
    lines.push('');
  }

  if (selections.includeValues && values.length > 0) {
    includedSections.push(`My Values (${values.length})`);
    lines.push('--- 5. MY VALUES ---');
    values.forEach((v) => {
      lines.push(`• ${v.label}: ${v.reason || v.generatedStatement}`);
    });
    lines.push('');
  }

  if (selections.includeGoals && goals.length > 0) {
    includedSections.push(`Goals (${goals.length})`);
    lines.push('--- 6. MY GOALS ---');
    goals.forEach((g) => {
      lines.push(`• [${g.completed ? 'Done' : 'In progress'}] ${g.text}`);
    });
    lines.push('');
  }

  const chosenPreps = speechPreps.filter((p) =>
    (selections.selectedPrepIds ?? []).includes(p.id)
  );
  if (chosenPreps.length > 0) {
    includedSections.push(`Prepared Conversations (${chosenPreps.length})`);
    lines.push('--- 7. PREPARED CONVERSATIONS ---');
    chosenPreps.forEach((p) => {
      lines.push(
        `• ${p.situationLabel}${p.withWhom ? ` (with ${p.withWhom})` : ''} · ${new Date(p.updatedAt).toLocaleDateString()}`
      );
      if (p.mostImportantFirst) {
        lines.push(`  Most important point: ${p.mostImportantFirst}`);
      }
      if (p.keyPoints.length > 0) {
        lines.push(`  Key points: ${p.keyPoints.join(' | ')}`);
      }
      if (p.afterReflection) {
        const outcomeLabel =
          p.afterReflection.outcome === 'as_planned'
            ? 'Went as planned'
            : p.afterReflection.outcome === 'partly'
              ? 'Went partly as planned'
              : "Couldn't say it all";
        lines.push(
          `  After the conversation (${outcomeLabel}): ${p.afterReflection.note || p.afterReflection.whatHelped || 'Logged'}`
        );
        if (p.afterReflection.nextTimeWouldLike) {
          lines.push(`  Next time: ${p.afterReflection.nextTimeWouldLike}`);
        }
      }
    });
    lines.push('');
  }

  const allRemembered = sessions.flatMap((s) =>
    s.messages.filter((m) => selections.selectedMessageIds.includes(m.id))
  );
  if (allRemembered.length > 0) {
    includedSections.push(`Selected Chat Notes (${allRemembered.length})`);
    lines.push('--- 8. SELECTED CHAT NOTES ---');
    allRemembered.forEach((m) => {
      lines.push(`• ${m.role === 'user' ? 'Me' : 'Bridge'}: ${m.content}`);
    });
    lines.push('');
  }

  return {
    packetText: lines.join('\n').trim(),
    includedSections,
  };
}

export function buildMailtoHref(
  contactInfo: string,
  subject: string,
  body: string
): string | null {
  const trimmed = contactInfo.trim();
  const emailMatch = trimmed.includes('@') ? trimmed : '';
  if (!emailMatch && trimmed.length > 0 && !trimmed.includes('@')) {
    return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }
  return `mailto:${encodeURIComponent(emailMatch)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function downloadTextFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
