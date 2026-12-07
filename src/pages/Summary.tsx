import React, { useMemo, useState } from 'react';
import { Copy, Check, Download, Save, RefreshCw, Trash2, ShieldCheck, Printer } from 'lucide-react';
import { downloadTextFile } from '../backend/sharing';
import {
  ChatSession,
  CommunicationSummary,
  CoolDownSession,
  DailyCheckin,
  EmotionEntry,
  GoalItem,
  InsightItem,
  SpeechPrepItem,
  SummarySections,
  UserProfile,
  ValueEntry,
} from '../backend/types';

interface SummaryProps {
  profile: UserProfile | null;
  checkins: DailyCheckin[];
  emotionEntries: EmotionEntry[];
  speechPreps: SpeechPrepItem[];
  goals: GoalItem[];
  values: ValueEntry[];
  sessions: ChatSession[];
  insights: InsightItem[];
  cooldowns: CoolDownSession[];
  summaries: CommunicationSummary[];
  onSaveSummary: (summary: CommunicationSummary) => Promise<void>;
  onDeleteSummary: (id: string) => Promise<void>;
}

export const Summary: React.FC<SummaryProps> = ({
  profile,
  checkins,
  emotionEntries,
  speechPreps,
  goals,
  values,
  sessions,
  insights,
  cooldowns,
  summaries,
  onSaveSummary,
  onDeleteSummary,
}) => {
  const rememberedMessages = useMemo(
    () =>
      sessions.flatMap((session) =>
        session.messages
          .filter((m) => m.remembered)
          .map((m) => ({ ...m, sessionTitle: session.title }))
      ),
    [sessions]
  );

  const approvedInsights = useMemo(
    () => insights.filter((i) => !i.hiddenByUser && i.approvedToShare),
    [insights]
  );

  const [selectedCheckinIds, setSelectedCheckinIds] = useState<string[]>(() =>
    checkins.slice(0, 3).map((c) => c.id)
  );
  const [selectedEmotionIds, setSelectedEmotionIds] = useState<string[]>(() =>
    emotionEntries.slice(0, 3).map((e) => e.id)
  );
  const [selectedMessageIds, setSelectedMessageIds] = useState<string[]>(() =>
    rememberedMessages.map((m) => m.id)
  );
  const [selectedPrepIds, setSelectedPrepIds] = useState<string[]>(() =>
    speechPreps.filter((p) => p.includeInSharePacket).map((p) => p.id)
  );
  const [includeApprovedInsights, setIncludeApprovedInsights] = useState(true);

  const buildSectionsFromSelection = (): SummarySections => {
    const chosenCheckins = checkins.filter((c) => selectedCheckinIds.includes(c.id));
    const chosenEmotions = emotionEntries.filter((e) => selectedEmotionIds.includes(e.id));
    const chosenMsgs = rememberedMessages.filter((m) => selectedMessageIds.includes(m.id));
    const chosenPreps = speechPreps.filter((p) => selectedPrepIds.includes(p.id));
    const chosenInsights = includeApprovedInsights ? approvedInsights : [];

    const wantedParts: string[] = [];
    chosenCheckins.forEach((c) => {
      wantedParts.push(`Check-in (${c.dateKey}): Needed help with ${c.helpArea}.`);
    });
    chosenEmotions.forEach((e) => {
      wantedParts.push(`Feelings Case File: "${e.readySentence}"`);
    });
    chosenMsgs
      .filter((m) => m.role === 'user')
      .forEach((m) => {
        wantedParts.push(`From chat: "${m.content}"`);
      });
    chosenInsights
      .filter((i) => i.type === 'topic' || i.type === 'sentence')
      .forEach((i) => {
        wantedParts.push(`Approved insight (${i.type}): ${i.label}`);
      });
    chosenPreps.forEach((p) => {
      wantedParts.push(
        `Prepared (${p.situationLabel}): ${p.mostImportantFirst || p.keyPoints[0] || 'Notes saved'}`
      );
    });

    const difficultParts: string[] = [];
    chosenCheckins.forEach((c) => {
      difficultParts.push(
        c.userNotes
          ? `${c.dateKey} (feeling ${c.feeling}): ${c.userNotes}`
          : `${c.dateKey}: Felt ${c.feeling.toLowerCase()}.`
      );
    });
    chosenEmotions.forEach((e) => {
      difficultParts.push(e.caseFileSummary);
    });
    if (profile?.supportRequirements.trim()) {
      difficultParts.push(`Profile support note: ${profile.supportRequirements}`);
    }

    const helpedParts: string[] = [];
    if (profile?.helpfulApproaches.trim()) {
      helpedParts.push(profile.helpfulApproaches);
    }
    if (cooldowns.length > 0) {
      const calmerCount = cooldowns.filter((c) => c.feelingAfter === 'A bit calmer').length;
      helpedParts.push(
        `Cool-down exercises tried: ${cooldowns.length} (${calmerCount} felt a bit calmer afterwards).`
      );
    }
    chosenInsights
      .filter((i) => i.type === 'strategy')
      .forEach((i) => {
        helpedParts.push(`What helped insight: ${i.label}`);
      });
    chosenPreps.forEach((p) => {
      if (p.afterReflection?.whatHelped) {
        helpedParts.push(
          `From ${p.situationLabel}: ${p.afterReflection.whatHelped}`
        );
      }
    });
    chosenMsgs
      .filter((m) => m.role === 'assistant' && m.readyToUseSentence)
      .forEach((m) => {
        helpedParts.push(`Helpful phrase: "${m.readyToUseSentence}"`);
      });

    const activePrefs: string[] = [];
    if (profile) {
      if (profile.preferences.shortSentences) activePrefs.push('Short sentences');
      if (profile.preferences.simpleWords) activePrefs.push('Simple everyday words');
      if (profile.preferences.stepByStep) activePrefs.push('Step-by-step instructions');
      if (profile.preferences.visualCards) activePrefs.push('Visual communication cards');
      if (profile.preferences.extraTime) activePrefs.push('Extra time without rushing');
      if (profile.preferences.examples) activePrefs.push('Concrete examples');
      activePrefs.push(`Length: ${profile.responseLength}`);
      activePrefs.push(`Style: ${profile.interactionStyle}`);
    }

    const valuesText =
      values.length > 0
        ? values
            .map((v) => `${v.label}${v.reason ? ` (${v.reason})` : ''}: "${v.generatedStatement}"`)
            .join('\n')
        : 'No values selected yet in My Values Compass.';

    const goalsText =
      goals.length > 0
        ? goals.map((g) => `[${g.completed ? 'Done' : 'In progress'}] ${g.text}`).join('\n')
        : profile?.personalGoalsText.trim() || 'No goals saved yet.';

    const importantPoints: string[] = [];
    chosenEmotions.forEach((e) => {
      if (e.needChosen) importantPoints.push(`Need identified: ${e.needChosen}`);
    });
    chosenInsights
      .filter((i) => i.type === 'feeling' || i.type === 'need')
      .forEach((i) => {
        importantPoints.push(`Approved ${i.type}: ${i.label}`);
      });
    chosenMsgs
      .filter((m) => m.role === 'assistant' && m.readyToUseSentence)
      .forEach((m) => {
        importantPoints.push(`Prepared sentence: "${m.readyToUseSentence}"`);
      });

    return {
      wantedToCommunicate:
        wantedParts.join('\n') || 'Select stored items above or write what you want to share.',
      difficultSituations:
        difficultParts.join('\n') || 'No difficult situations selected yet.',
      whatHelped:
        helpedParts.join('\n') ||
        'Calm pacing, short sentences, and written or card choices when speaking feels hard.',
      communicationPreferences: activePrefs.join(' · ') || 'No profile preferences saved yet.',
      myValues: valuesText,
      myGoals: goalsText,
      importantPointsToShare:
        importantPoints.join('\n') ||
        'I may use written notes or communication cards when I need extra time.',
    };
  };

  const [title, setTitle] = useState(
    `Communication Summary (${new Date().toISOString().slice(0, 10)})`
  );
  const [sections, setSections] = useState<SummarySections>(buildSectionsFromSelection);
  const [copied, setCopied] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const toggleId = (list: string[], setter: (v: string[]) => void, id: string) => {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const handleRegenerate = () => {
    setSections(buildSectionsFromSelection());
    setSavedNotice('Summary refreshed from your real stored records.');
  };

  const formatPlainText = (): string => {
    return [
      title,
      `Generated locally by CalmBridge AI on ${new Date().toLocaleDateString()}`,
      `Name: ${profile?.displayName || 'User'}`,
      '',
      '1. What I wanted to communicate:',
      sections.wantedToCommunicate,
      '',
      '2. Situations I found difficult:',
      sections.difficultSituations,
      '',
      '3. What helped:',
      sections.whatHelped,
      '',
      '4. My communication preferences:',
      sections.communicationPreferences,
      '',
      '5. My values:',
      sections.myValues,
      '',
      '6. My goals:',
      sections.myGoals,
      '',
      '7. Important points to share:',
      sections.importantPointsToShare,
      '',
      '---',
      'CalmBridge AI is a supportive communication tool, not a medical record or diagnostic report.',
    ].join('\n');
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formatPlainText());
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setSavedNotice('Could not copy automatically. Use Download .txt below.');
    }
  };

  const handleSave = async () => {
    await onSaveSummary({
      id: `summary-${Date.now()}`,
      title: title.trim() || 'Communication Summary',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      sourceCheckinIds: selectedCheckinIds,
      sourceMessageIds: selectedMessageIds,
      sourceEmotionIds: selectedEmotionIds,
      sections,
    });
    setSavedNotice('Summary saved locally on this device.');
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold text-[#172130]">
          Communication Summary
        </h1>
        <p className="mt-1 text-base text-[#435266]">
          Built strictly from your real check-ins, Feelings Case Files, prepared conversations,
          values, goals, and remembered chats.
        </p>
      </div>

      <div className="flex items-start gap-3 rounded-xl bg-[#EEF4FB] p-4 text-base text-[#1C3B63]">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" />
        <span>
          <strong>You stay in control:</strong> Nothing is invented and nothing is shared
          automatically. Review, edit, copy, or download whenever you choose.
        </span>
      </div>

      {/* Data Selectors */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="rounded-2xl border border-[#DCE4F0] bg-white p-5">
          <h2 className="font-display text-base font-semibold text-[#172130]">
            Check-Ins ({checkins.length})
          </h2>
          {checkins.length === 0 ? (
            <p className="mt-2 text-sm text-[#435266]">None yet.</p>
          ) : (
            <div className="mt-2.5 max-h-44 space-y-2 overflow-y-auto">
              {checkins.map((c) => (
                <label key={c.id} className="flex items-start gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedCheckinIds.includes(c.id)}
                    onChange={() => toggleId(selectedCheckinIds, setSelectedCheckinIds, c.id)}
                    className="mt-1 h-4 w-4 accent-[#2B5F9E]"
                  />
                  <span>
                    {c.dateKey} · {c.feeling} · {c.helpArea}
                  </span>
                </label>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[#DCE4F0] bg-white p-5">
          <h2 className="font-display text-base font-semibold text-[#172130]">
            Feelings Case Files ({emotionEntries.length})
          </h2>
          {emotionEntries.length === 0 ? (
            <p className="mt-2 text-sm text-[#435266]">None yet.</p>
          ) : (
            <div className="mt-2.5 max-h-44 space-y-2 overflow-y-auto">
              {emotionEntries.map((e) => (
                <label key={e.id} className="flex items-start gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedEmotionIds.includes(e.id)}
                    onChange={() => toggleId(selectedEmotionIds, setSelectedEmotionIds, e.id)}
                    className="mt-1 h-4 w-4 accent-[#2B5F9E]"
                  />
                  <span>
                    {e.weather} ({e.intensity}/5) · {e.chosenFeelings.join(', ') || 'Unsure'}
                  </span>
                </label>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[#DCE4F0] bg-white p-5">
          <h2 className="font-display text-base font-semibold text-[#172130]">
            Remembered Chats ({rememberedMessages.length})
          </h2>
          {rememberedMessages.length === 0 ? (
            <p className="mt-2 text-sm text-[#435266]">None ticked yet.</p>
          ) : (
            <div className="mt-2.5 max-h-44 space-y-2 overflow-y-auto">
              {rememberedMessages.map((m) => (
                <label key={m.id} className="flex items-start gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedMessageIds.includes(m.id)}
                    onChange={() => toggleId(selectedMessageIds, setSelectedMessageIds, m.id)}
                    className="mt-1 h-4 w-4 accent-[#2B5F9E]"
                  />
                  <span>
                    <strong>{m.role === 'user' ? 'You' : 'Bridge'}:</strong>{' '}
                    {m.content.slice(0, 75)}...
                  </span>
                </label>
              ))}
            </div>
          )}
        </div>
      </section>

      {speechPreps.length > 0 && (
        <div className="rounded-2xl border border-[#DCE4F0] bg-white p-5 space-y-2">
          <h2 className="font-display text-base font-semibold text-[#172130]">
            Prepared Conversations ({speechPreps.length}) — only included if ticked
          </h2>
          <div className="flex flex-wrap gap-3">
            {speechPreps.map((p) => (
              <label key={p.id} className="inline-flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedPrepIds.includes(p.id)}
                  onChange={() => toggleId(selectedPrepIds, setSelectedPrepIds, p.id)}
                  className="h-4 w-4 accent-[#2B5F9E]"
                />
                <span>
                  {p.situationLabel}
                  {p.withWhom ? ` (${p.withWhom})` : ''}
                </span>
              </label>
            ))}
          </div>
        </div>
      )}

      {approvedInsights.length > 0 && (
        <div className="rounded-xl border border-[#D4CBEB] bg-[#FAF8FE] p-4">
          <label className="flex items-center gap-2.5 text-sm font-medium text-[#322952] cursor-pointer">
            <input
              type="checkbox"
              checked={includeApprovedInsights}
              onChange={(e) => setIncludeApprovedInsights(e.target.checked)}
              className="h-4 w-4 accent-[#5B4D8A]"
            />
            <span>
              Include {approvedInsights.length} approved item
              {approvedInsights.length === 1 ? '' : 's'} from Insights (“Ready to share”)
            </span>
          </label>
        </div>
      )}

      <div>
        <button
          type="button"
          onClick={handleRegenerate}
          className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#5B4D8A] px-5 py-2.5 text-base font-semibold text-white hover:bg-[#493D70]"
        >
          <RefreshCw className="h-4 w-4" />
          <span>Generate / Refresh Summary from Stored Data</span>
        </button>
      </div>

      {/* Editable 7-section Summary */}
      <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6 space-y-5">
        <div>
          <label htmlFor="summaryTitle" className="block font-display text-lg font-semibold text-[#172130]">
            Summary Title
          </label>
          <input
            id="summaryTitle"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="mt-2 w-full min-h-[46px] rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] px-4 py-2 text-base"
          />
        </div>

        {(
          [
            ['wantedToCommunicate', '1. What I wanted to communicate'],
            ['difficultSituations', '2. Situations I found difficult'],
            ['whatHelped', '3. What helped'],
            ['communicationPreferences', '4. My communication preferences'],
            ['myValues', '5. My values'],
            ['myGoals', '6. My goals'],
            ['importantPointsToShare', '7. Important points to share'],
          ] as Array<[keyof SummarySections, string]>
        ).map(([field, label]) => (
          <div key={field}>
            <label htmlFor={`sec-${field}`} className="block text-base font-semibold text-[#172130]">
              {label}
            </label>
            <textarea
              id={`sec-${field}`}
              rows={2}
              value={sections[field]}
              onChange={(e) => setSections((prev) => ({ ...prev, [field]: e.target.value }))}
              className="mt-1.5 w-full rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-3.5 text-base"
            />
          </div>
        ))}

        {savedNotice && (
          <p role="status" className="text-base font-medium text-emerald-800">
            {savedNotice}
          </p>
        )}

        <div className="flex flex-wrap gap-3 pt-2">
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#2B5F9E] px-5 py-2.5 text-base font-semibold text-white hover:bg-[#214C80]"
          >
            <Save className="h-4 w-4" />
            <span>Save Summary</span>
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-[#DCE4F0] bg-white px-5 py-2.5 text-base font-medium text-[#172130] hover:bg-[#EEF4FB]"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            <span>{copied ? 'Copied' : 'Copy Text'}</span>
          </button>
          <button
            type="button"
            onClick={() => downloadTextFile('CalmBridge-Communication-Summary.txt', formatPlainText())}
            className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-[#DCE4F0] bg-white px-5 py-2.5 text-base font-medium text-[#172130] hover:bg-[#EEF4FB]"
          >
            <Download className="h-4 w-4" />
            <span>Download .txt</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-[#DCE4F0] bg-white px-5 py-2.5 text-base font-medium text-[#172130] hover:bg-[#EEF4FB]"
          >
            <Printer className="h-4 w-4" />
            <span>Print / Save PDF</span>
          </button>
        </div>
      </section>

      {/* Saved Archive */}
      <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6">
        <h2 className="font-display text-xl font-semibold text-[#172130]">
          Saved Summaries ({summaries.length})
        </h2>
        {summaries.length === 0 ? (
          <p className="mt-2 text-base text-[#435266]">No saved summaries yet.</p>
        ) : (
          <div className="mt-4 space-y-3">
            {summaries.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EEF2F7] pb-3 last:border-b-0"
              >
                <div>
                  <p className="font-semibold text-[#172130]">{item.title}</p>
                  <p className="text-sm text-[#435266] tabular-nums">
                    Saved {new Date(item.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setTitle(item.title);
                      setSections(item.sections);
                      setSavedNotice(`Loaded "${item.title}" into editor.`);
                    }}
                    className="min-h-[38px] rounded-lg border border-[#DCE4F0] px-3 py-1.5 text-sm font-medium text-[#2B5F9E] hover:bg-[#EEF4FB]"
                  >
                    Load into editor
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSummary(item.id)}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50"
                  >
                    <Trash2 className="h-4 w-4" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
