import React, { useMemo, useState } from 'react';
import {
  Sparkles,
  Trash2,
  EyeOff,
  Eye,
  Pencil,
  Check,
  ClipboardList,
  LayoutGrid,
  FilePlus2,
  ChevronDown,
  ChevronUp,
  Plus,
  CheckSquare,
  Square,
  ShieldCheck,
} from 'lucide-react';
import { buildPatternObservations } from '../backend/insightsEngine';
import { calculateWeeklyTrends } from '../backend/trendsEngine';
import {
  ChatSession,
  CommunicationCard,
  CompletedActivity,
  CoolDownSession,
  DailyCheckin,
  EmotionEntry,
  GoalItem,
  InsightCategory,
  InsightItem,
  SpeechPrepItem,
  UserProfile,
  ValueEntry,
} from '../backend/types';
import { ConfirmModal } from '../components/ConfirmModal';
import { PageId } from '../components/Sidebar';
import { WellbeingTrendChart } from '../components/WellbeingTrendChart';

interface InsightsProps {
  profile: UserProfile | null;
  insights: InsightItem[];
  sessions: ChatSession[];
  checkins: DailyCheckin[];
  activities: CompletedActivity[];
  emotionEntries: EmotionEntry[];
  cooldowns: CoolDownSession[];
  speechPreps: SpeechPrepItem[];
  values: ValueEntry[];
  goals: GoalItem[];
  checkinStatus: {
    doneToday: boolean;
    streakDays: number;
    totalCompleted: number;
  };
  updatingInsights: boolean;
  onUpdateInsightsNow: () => Promise<void>;
  onSaveInsight: (item: InsightItem) => Promise<void>;
  onDeleteInsight: (id: string) => Promise<void>;
  onClearAllInsights: () => Promise<void>;
  onToggleAnalysisEnabled: (enabled: boolean) => Promise<void>;
  onSaveGoal: (goal: GoalItem) => Promise<void>;
  onDeleteGoal: (id: string) => Promise<void>;
  onSaveCard: (card: CommunicationCard) => Promise<void>;
  onUpdateThresholdPercent?: (threshold: number) => Promise<void>;
  onOpenPrep: (seed: { topicText?: string; prepId?: string; openAfterEvent?: boolean }) => void;
  onNavigate: (page: PageId) => void;
}

const SECTION_META: Array<{
  type: InsightCategory;
  title: string;
  emptyText: string;
}> = [
  {
    type: 'topic',
    title: 'What you talked about',
    emptyText: 'No conversation topics saved yet.',
  },
  {
    type: 'feeling',
    title: 'How you described feeling',
    emptyText: 'No feeling words recorded yet.',
  },
  {
    type: 'need',
    title: 'What you needed',
    emptyText: 'No expressed needs recorded yet.',
  },
  {
    type: 'strategy',
    title: 'What helped',
    emptyText: 'No cool-downs or helpful strategies recorded yet.',
  },
  {
    type: 'sentence',
    title: 'Things you wanted to say',
    emptyText: 'No ready-to-use phrases or requests saved yet.',
  },
];

export const Insights: React.FC<InsightsProps> = ({
  profile,
  insights,
  sessions,
  checkins,
  activities,
  emotionEntries,
  cooldowns,
  speechPreps,
  values,
  goals,
  checkinStatus,
  updatingInsights,
  onUpdateInsightsNow,
  onSaveInsight,
  onDeleteInsight,
  onClearAllInsights,
  onToggleAnalysisEnabled,
  onSaveGoal,
  onDeleteGoal,
  onSaveCard,
  onUpdateThresholdPercent,
  onOpenPrep,
  onNavigate,
}) => {
  const [tab, setTab] = useState<'insights' | 'progress'>('insights');
  const [evidenceOpen, setEvidenceOpen] = useState<Record<string, boolean>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [showHidden, setShowHidden] = useState(false);
  const [showClearModal, setShowClearModal] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [newGoalText, setNewGoalText] = useState('');

  const analysisEnabled = profile?.analysisEnabled !== false;
  const visibleInsights = useMemo(
    () => insights.filter((item) => !item.hiddenByUser),
    [insights]
  );
  const hiddenInsights = useMemo(
    () => insights.filter((item) => item.hiddenByUser),
    [insights]
  );
  const approvedToShare = useMemo(
    () => visibleInsights.filter((item) => item.approvedToShare),
    [visibleInsights]
  );

  const patterns = useMemo(
    () => buildPatternObservations(insights, sessions, emotionEntries, cooldowns),
    [insights, sessions, emotionEntries, cooldowns]
  );

  const weeklyTrends = useMemo(
    () =>
      calculateWeeklyTrends({
        checkins,
        thresholdPercent: profile?.attentionThresholdPercent ?? 15,
      }),
    [checkins, profile?.attentionThresholdPercent]
  );

  const toggleEvidence = (id: string) => {
    setEvidenceOpen((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleSaveEdit = async (item: InsightItem) => {
    const clean = editDraft.trim();
    if (!clean) return;
    await onSaveInsight({
      ...item,
      label: clean,
      updatedAt: new Date().toISOString(),
    });
    setEditingId(null);
    setEditDraft('');
  };

  const handleToggleShare = async (item: InsightItem) => {
    await onSaveInsight({
      ...item,
      approvedToShare: !item.approvedToShare,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleToggleHide = async (item: InsightItem) => {
    await onSaveInsight({
      ...item,
      hiddenByUser: !item.hiddenByUser,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleAddGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGoalText.trim()) return;
    await onSaveGoal({
      id: `goal-${Date.now()}`,
      text: newGoalText.trim(),
      completed: false,
      createdAt: new Date().toISOString(),
    });
    setNewGoalText('');
  };

  const handleImportProfileGoals = async () => {
    if (!profile?.personalGoalsText.trim()) return;
    const rawItems = profile.personalGoalsText
      .split(/[;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const existingLower = new Set(goals.map((g) => g.text.toLowerCase()));
    for (const item of rawItems) {
      if (!existingLower.has(item.toLowerCase())) {
        await onSaveGoal({
          id: `goal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          text: item,
          completed: false,
          createdAt: new Date().toISOString(),
        });
      }
    }
  };

  const toggleGoal = async (goal: GoalItem) => {
    await onSaveGoal({
      ...goal,
      completed: !goal.completed,
      completedAt: !goal.completed ? new Date().toISOString() : undefined,
    });
  };

  return (
    <div className="space-y-7">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#172130]">Insights</h1>
          <p className="mt-1 text-base text-[#435266]">
            Plain-language themes from your chats, feelings, and cool-downs — with exact evidence
            you control.
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-[#DCE4F0] bg-white p-1">
          <button
            type="button"
            onClick={() => setTab('insights')}
            className={`min-h-[40px] rounded-lg px-4 py-1.5 text-sm font-semibold ${
              tab === 'insights'
                ? 'bg-[#2B5F9E] text-white'
                : 'text-[#314155] hover:bg-[#F7F9FC]'
            }`}
          >
            Insights
          </button>
          <button
            type="button"
            onClick={() => setTab('progress')}
            className={`min-h-[40px] rounded-lg px-4 py-1.5 text-sm font-semibold ${
              tab === 'progress'
                ? 'bg-[#2B5F9E] text-white'
                : 'text-[#314155] hover:bg-[#F7F9FC]'
            }`}
          >
            My progress
          </button>
        </div>
      </div>

      {/* Plain privacy & control bar */}
      <section className="rounded-2xl border border-[#B8CCE6] bg-[#EEF4FB] p-5 space-y-4">
        <div className="flex items-start gap-3 text-sm text-[#1C3B63]">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" />
          <span>
            <strong>Privacy & transparency:</strong> Insights stay strictly on this device. You can
            check <em>Why am I seeing this?</em> on every item, edit or delete anything, and
            nothing is ever shared unless you tick it for your Summary or Care Circle packet. Crisis
            chats are never analysed.
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#D2E1F3]">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={!analysisEnabled || updatingInsights}
              onClick={onUpdateInsightsNow}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#2B5F9E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#214C80] disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              <span>{updatingInsights ? 'Updating...' : 'Update insights'}</span>
            </button>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-white px-3.5 py-2 text-sm font-medium text-[#172130] border border-[#DCE4F0]">
              <input
                type="checkbox"
                checked={analysisEnabled}
                onChange={(e) => onToggleAnalysisEnabled(e.target.checked)}
                className="h-4 w-4 accent-[#2B5F9E]"
              />
              <span>Analysis {analysisEnabled ? 'On' : 'Off'}</span>
            </label>
          </div>

          {insights.length > 0 && (
            <button
              type="button"
              onClick={() => setShowClearModal(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50"
            >
              <Trash2 className="h-4 w-4" />
              <span>Clear all insights</span>
            </button>
          )}
        </div>
      </section>

      {toastMsg && (
        <p role="status" className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-sm font-medium text-emerald-900">
          {toastMsg}
        </p>
      )}

      {tab === 'insights' ? (
        <div className="space-y-6">
          {/* Ready to share shortlist */}
          <section className="rounded-2xl border border-[#D4CBEB] bg-[#FAF8FE] p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-semibold text-[#322952]">
                  Ready to share ({approvedToShare.length})
                </h2>
                <p className="text-sm text-[#4C4270]">
                  Tick “Approve to share” on any item below to send it into your Summary and Care
                  Circle share packet.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('summary')}
                  className="min-h-[38px] rounded-lg border border-[#D4CBEB] bg-white px-3 py-1.5 text-sm font-medium text-[#322952] hover:bg-[#F2EFFA]"
                >
                  Open Summary
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('care')}
                  className="min-h-[38px] rounded-lg bg-[#5B4D8A] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#493D70]"
                >
                  Open Care Circle
                </button>
              </div>
            </div>

            {approvedToShare.length === 0 ? (
              <p className="text-sm text-[#4C4270]">
                Nothing ticked for sharing yet. You stay completely in charge of what leaves this
                screen.
              </p>
            ) : (
              <ul className="space-y-2">
                {approvedToShare.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-3 rounded-xl bg-white px-4 py-2.5 border border-[#E5DFF5] text-sm"
                  >
                    <span className="font-medium text-[#172130]">{item.label}</span>
                    <button
                      type="button"
                      onClick={() => handleToggleShare(item)}
                      className="text-xs font-medium text-[#4C4270] hover:underline shrink-0"
                    >
                      Remove from share list
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 5 Insight Categories */}
          {SECTION_META.map((sec) => {
            const items = visibleInsights.filter((i) => i.type === sec.type);
            return (
              <section
                key={sec.type}
                className="rounded-2xl border border-[#DCE4F0] bg-white p-6 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-xl font-semibold text-[#172130]">
                    {sec.title} ({items.length})
                  </h2>
                  {sec.type === 'feeling' && (
                    <button
                      type="button"
                      onClick={() => onNavigate('detect')}
                      className="text-sm font-medium text-[#5B4D8A] hover:underline"
                    >
                      Open full Feelings Detective ({emotionEntries.length} saved)
                    </button>
                  )}
                </div>

                {items.length === 0 ? (
                  <p className="text-base text-[#435266]">{sec.emptyText}</p>
                ) : (
                  <div className="space-y-3">
                    {items.map((item) => {
                      const isOpen = Boolean(evidenceOpen[item.id]);
                      const isEditing = editingId === item.id;

                      return (
                        <div
                          key={item.id}
                          className="rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-4 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="flex-1 min-w-[200px]">
                              {isEditing ? (
                                <div className="flex flex-wrap items-center gap-2">
                                  <input
                                    type="text"
                                    value={editDraft}
                                    onChange={(e) => setEditDraft(e.target.value)}
                                    aria-label="Edit insight label"
                                    className="flex-1 min-h-[40px] rounded-lg border border-[#DCE4F0] bg-white px-3 py-1.5 text-base"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleSaveEdit(item)}
                                    className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-[#2B5F9E] px-3 py-1 text-sm font-semibold text-white"
                                  >
                                    <Check className="h-4 w-4" />
                                    <span>Save</span>
                                  </button>
                                </div>
                              ) : (
                                <p className="text-base font-semibold text-[#172130]">
                                  {item.label}{' '}
                                  <span className="ml-1.5 text-xs font-normal text-[#435266] tabular-nums">
                                    · {item.count} {item.count === 1 ? 'mention' : 'mentions'}
                                  </span>
                                </p>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#DCE4F0] bg-white px-2.5 py-1.5 font-medium text-[#214C80]">
                                <input
                                  type="checkbox"
                                  checked={item.approvedToShare}
                                  onChange={() => handleToggleShare(item)}
                                  className="h-3.5 w-3.5 accent-[#2B5F9E]"
                                />
                                <span>Approve to share</span>
                              </label>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingId(item.id);
                                  setEditDraft(item.label);
                                }}
                                aria-label={`Edit ${item.label}`}
                                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#DCE4F0] bg-white px-2.5 py-1 text-[#172130] hover:bg-[#EEF4FB]"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleHide(item)}
                                aria-label={`Hide ${item.label}`}
                                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#DCE4F0] bg-white px-2.5 py-1 text-[#435266] hover:bg-slate-100"
                              >
                                <EyeOff className="h-3.5 w-3.5" />
                                <span>Hide</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteInsight(item.id)}
                                aria-label={`Delete ${item.label}`}
                                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-red-700 hover:bg-red-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>Delete</span>
                              </button>
                            </div>
                          </div>

                          {/* Extra sentence actions for "Things you wanted to say" */}
                          {sec.type === 'sentence' && (
                            <div className="flex flex-wrap gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => onOpenPrep({ topicText: item.label })}
                                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#DCE4F0] bg-white px-3 py-1 text-xs font-medium text-[#172130] hover:bg-[#EEF4FB]"
                              >
                                <ClipboardList className="h-3.5 w-3.5" />
                                <span>Prepare with this</span>
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await onSaveCard({
                                    id: `card-ins-${Date.now()}`,
                                    title: 'From my Insights',
                                    message: item.label,
                                    category: 'ai-generated',
                                    createdAt: new Date().toISOString(),
                                  });
                                  setToastMsg('Saved sentence as a Communication Card.');
                                }}
                                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#F2EFFA] px-3 py-1 text-xs font-medium text-[#322952] hover:bg-[#E7E1F6]"
                              >
                                <LayoutGrid className="h-3.5 w-3.5" />
                                <span>Save as card</span>
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  if (!item.approvedToShare) {
                                    await handleToggleShare(item);
                                  }
                                  setToastMsg('Added to Ready to share & Summary.');
                                }}
                                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#EEF4FB] px-3 py-1 text-xs font-medium text-[#214C80] hover:bg-[#DCE9FA]"
                              >
                                <FilePlus2 className="h-3.5 w-3.5" />
                                <span>Add to summary</span>
                              </button>
                            </div>
                          )}

                          {/* Why am I seeing this? Evidence toggle */}
                          <div>
                            <button
                              type="button"
                              onClick={() => toggleEvidence(item.id)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#2B5F9E] hover:underline"
                            >
                              <span>
                                Why am I seeing this? ({item.evidence.length}{' '}
                                {item.evidence.length === 1 ? 'source' : 'sources'})
                              </span>
                              {isOpen ? (
                                <ChevronUp className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5" />
                              )}
                            </button>

                            {isOpen && (
                              <ul className="mt-2 space-y-1.5 rounded-lg border border-[#DCE4F0] bg-white p-3 text-xs text-[#314155]">
                                {item.evidence.map((ev, idx) => (
                                  <li key={`${ev.chatId}-${idx}`}>
                                    <span className="font-semibold text-[#172130] tabular-nums">
                                      {new Date(ev.date).toLocaleDateString()}:
                                    </span>{' '}
                                    “{ev.snippet}”
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}

          {/* Conversations I prepared for (real saved Prepare to Speak entries only) */}
          <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-xl font-semibold text-[#172130]">
                Conversations I prepared for ({speechPreps.length})
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('prepare')}
                className="text-sm font-medium text-[#2B5F9E] hover:underline"
              >
                Open Prepare to Speak
              </button>
            </div>
            {speechPreps.length === 0 ? (
              <p className="text-base text-[#435266]">
                No saved conversation preparations yet.
              </p>
            ) : (
              <div className="space-y-3">
                {speechPreps.map((prep) => {
                  const outcomeText = prep.afterReflection
                    ? prep.afterReflection.outcome === 'as_planned'
                      ? 'It went as planned'
                      : prep.afterReflection.outcome === 'partly'
                        ? 'Went partly as planned'
                        : "Couldn't say it all"
                    : 'Not logged yet';
                  return (
                    <div
                      key={prep.id}
                      className="rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="text-base font-semibold text-[#172130]">
                            {prep.situationLabel}
                            {prep.withWhom ? ` · with ${prep.withWhom}` : ''}
                          </p>
                          <p className="text-xs text-[#435266] tabular-nums">
                            {new Date(prep.updatedAt).toLocaleDateString()} · How it went:{' '}
                            {outcomeText}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenPrep({ prepId: prep.id })}
                            className="min-h-[34px] rounded-lg border border-[#DCE4F0] bg-white px-3 py-1 text-xs font-medium text-[#2B5F9E] hover:bg-[#EEF4FB]"
                          >
                            Open
                          </button>
                          {!prep.afterReflection && (
                            <button
                              type="button"
                              onClick={() => onOpenPrep({ prepId: prep.id, openAfterEvent: true })}
                              className="min-h-[34px] rounded-lg border border-[#D4CBEB] bg-[#F2EFFA] px-3 py-1 text-xs font-medium text-[#322952]"
                            >
                              Log how it went
                            </button>
                          )}
                        </div>
                      </div>
                      {prep.afterReflection?.whatHelped && (
                        <p className="text-sm text-[#314155]">
                          <strong>What helped:</strong> {prep.afterReflection.whatHelped}
                        </p>
                      )}
                      {prep.afterReflection?.nextTimeWouldLike && (
                        <p className="text-sm text-[#314155]">
                          <strong>Next time:</strong> {prep.afterReflection.nextTimeWouldLike}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Patterns over time */}
          <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6 space-y-3">
            <h2 className="font-display text-xl font-semibold text-[#172130]">
              Patterns over time
            </h2>
            {patterns.length === 0 ? (
              <p className="text-base text-[#435266]">
                Not enough entries yet — save at least 3 chats, feelings entries, or cool-downs to
                see simple count-based observations.
              </p>
            ) : (
              <ul className="list-disc pl-5 space-y-1.5 text-base text-[#314155] tabular-nums">
                {patterns.map((obs) => (
                  <li key={obs}>{obs}</li>
                ))}
              </ul>
            )}
          </section>

          {/* Optional Hidden Items Drawer */}
          {hiddenInsights.length > 0 && (
            <section className="rounded-2xl border border-[#DCE4F0] bg-[#FAFBFD] p-5 space-y-3">
              <button
                type="button"
                onClick={() => setShowHidden((prev) => !prev)}
                className="inline-flex items-center gap-2 text-sm font-semibold text-[#435266] hover:text-[#172130]"
              >
                <Eye className="h-4 w-4" />
                <span>
                  {showHidden
                    ? `Hide hidden items (${hiddenInsights.length})`
                    : `Show hidden items (${hiddenInsights.length})`}
                </span>
              </button>
              {showHidden && (
                <div className="space-y-2">
                  {hiddenInsights.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 rounded-xl bg-white p-3 border border-[#DCE4F0] text-sm"
                    >
                      <span className="text-[#435266]">{item.label}</span>
                      <button
                        type="button"
                        onClick={() => handleToggleHide(item)}
                        className="text-xs font-semibold text-[#2B5F9E] hover:underline"
                      >
                        Restore
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      ) : (
        /* My Progress Tab (folded from old Progress page) */
        <div className="space-y-7">
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-2xl border border-[#DCE4F0] bg-white p-5">
              <p className="text-sm text-[#435266]">Daily check-ins</p>
              <p className="mt-1 font-display text-3xl font-bold text-[#172130] tabular-nums">
                {checkinStatus.totalCompleted}
              </p>
              <p className="mt-1 text-xs text-[#435266] tabular-nums">
                {checkinStatus.streakDays} {checkinStatus.streakDays === 1 ? 'day' : 'days'} in a row
              </p>
            </div>
            <div className="rounded-2xl border border-[#DCE4F0] bg-white p-5">
              <p className="text-sm text-[#435266]">Activities</p>
              <p className="mt-1 font-display text-3xl font-bold text-[#172130] tabular-nums">
                {activities.length}
              </p>
            </div>
            <div className="rounded-2xl border border-[#DCE4F0] bg-white p-5">
              <p className="text-sm text-[#435266]">Feelings files</p>
              <p className="mt-1 font-display text-3xl font-bold text-[#172130] tabular-nums">
                {emotionEntries.length}
              </p>
            </div>
            <div className="rounded-2xl border border-[#DCE4F0] bg-white p-5">
              <p className="text-sm text-[#435266]">Cool-downs</p>
              <p className="mt-1 font-display text-3xl font-bold text-[#172130] tabular-nums">
                {cooldowns.length}
              </p>
            </div>
            <div className="rounded-2xl border border-[#DCE4F0] bg-white p-5">
              <p className="text-sm text-[#435266]">Preparations saved</p>
              <p className="mt-1 font-display text-3xl font-bold text-[#172130] tabular-nums">
                {speechPreps.length}
              </p>
              <p className="mt-1 text-xs text-[#435266] tabular-nums">
                {speechPreps.filter((p) => Boolean(p.afterReflection)).length} with outcome logged
              </p>
            </div>
          </section>

          {/* Data-Driven Weekly & Monthly Check-In Trends (Module C.1–C.3) */}
          <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-semibold text-[#172130]">
                  Weekly Check-In Trends & Attention Check
                </h2>
                <p className="mt-1 text-sm text-[#435266] tabular-nums">
                  Current 7 days ({weeklyTrends.currentPeriodLabel}) vs Previous 7 days (
                  {weeklyTrends.previousPeriodLabel}) · {weeklyTrends.daysCheckedLast7}/7 days
                  checked in · {weeklyTrends.totalCheckins30d} check-ins in 30 days.
                </p>
              </div>
              {onUpdateThresholdPercent && (
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#314155]">
                  <span>Review threshold:</span>
                  <select
                    value={profile?.attentionThresholdPercent ?? 15}
                    onChange={(e) => onUpdateThresholdPercent(Number(e.target.value))}
                    className="min-h-[34px] rounded-lg border border-[#DCE4F0] bg-[#FAFBFD] px-2.5 py-1 text-xs font-semibold text-[#172130]"
                  >
                    <option value={10}>10% change</option>
                    <option value={15}>15% change</option>
                    <option value={20}>20% change</option>
                    <option value={30}>30% change</option>
                  </select>
                </label>
              )}
            </div>

            {weeklyTrends.attentionFlag.triggered && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-2 text-sm text-amber-950">
                <p className="font-semibold">{weeklyTrends.attentionFlag.headline}</p>
                <p>{weeklyTrends.attentionFlag.reason}</p>
                <p className="text-xs">
                  This is a change in self-reported information, not a medical diagnosis. Nothing is
                  shared unless you choose to include it in Care Circle.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('care')}
                  className="min-h-[36px] rounded-lg bg-white border border-amber-300 px-3 py-1 text-xs font-semibold text-amber-950 hover:bg-amber-100"
                >
                  Review in Care Circle
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {(
                [
                  weeklyTrends.comparisons.stress,
                  weeklyTrends.comparisons.comfort,
                  weeklyTrends.comparisons.wellbeing,
                  weeklyTrends.comparisons.energy,
                ] as const
              ).map((metric) => (
                <div
                  key={metric.key}
                  className="rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-4 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#172130]">{metric.label}</span>
                    <span className="text-sm font-bold text-[#2B5F9E] tabular-nums">
                      {metric.hasEnoughData && metric.percentChange !== null
                        ? `${metric.percentChange > 0 ? '+' : ''}${metric.percentChange}%`
                        : '—'}
                    </span>
                  </div>
                  <p className="text-sm text-[#314155]">{metric.statement}</p>
                  {metric.hasEnoughData && (
                    <p className="text-xs text-[#435266] tabular-nums">
                      Previous 7d avg: {metric.previousAvg?.toFixed(1)}/10 ({metric.previousCount}{' '}
                      entries) · Current 7d avg: {metric.currentAvg?.toFixed(1)}/10 (
                      {metric.currentCount} entries)
                    </p>
                  )}
                </div>
              ))}
            </div>

            <p className="text-xs text-[#435266]">
              <strong>Transparency note:</strong> Percentages use{' '}
              <code>((current 7d avg − previous 7d avg) / previous 7d avg) × 100</code>. Changes
              reflect self-reported information only, never a clinical diagnosis.
            </p>

            <WellbeingTrendChart
              series7d={weeklyTrends.chartSeries7d}
              series30d={weeklyTrends.chartSeries30d}
            />
          </section>

          <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6 space-y-3">
            <h2 className="font-display text-xl font-semibold text-[#172130]">
              Values Chosen ({values.length})
            </h2>
            {values.length === 0 ? (
              <p className="text-base text-[#435266]">
                No values picked yet. Visit My Values to choose up to 5.
              </p>
            ) : (
              <div className="space-y-2">
                {values.map((v) => (
                  <p key={v.id} className="text-base text-[#172130]">
                    <strong>{v.label}</strong>
                    {v.reason ? ` — ${v.reason}` : ''}
                  </p>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-semibold text-[#172130]">Personal Goals</h2>
                <p className="mt-1 text-sm text-[#435266]">Add small goals and tick them off.</p>
              </div>
              {profile?.personalGoalsText.trim() && (
                <button
                  type="button"
                  onClick={handleImportProfileGoals}
                  className="min-h-[42px] rounded-xl border border-[#D4CBEB] bg-[#F2EFFA] px-4 py-2 text-sm font-medium text-[#322952] hover:bg-[#E7E1F6]"
                >
                  Import from Profile
                </button>
              )}
            </div>

            <form onSubmit={handleAddGoal} className="flex flex-col gap-3 sm:flex-row">
              <input
                type="text"
                value={newGoalText}
                onChange={(e) => setNewGoalText(e.target.value)}
                placeholder="e.g. Practise asking for extra time once this week"
                aria-label="New personal goal"
                className="flex-1 min-h-[46px] rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] px-4 py-2 text-base"
              />
              <button
                type="submit"
                disabled={!newGoalText.trim()}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#2B5F9E] px-5 py-2 text-base font-semibold text-white hover:bg-[#214C80] disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                <span>Add Goal</span>
              </button>
            </form>

            {goals.length === 0 ? (
              <p className="text-base text-[#435266]">No goals added yet.</p>
            ) : (
              <ul className="space-y-2.5">
                {goals.map((goal) => (
                  <li
                    key={goal.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] px-4 py-3"
                  >
                    <button
                      type="button"
                      onClick={() => toggleGoal(goal)}
                      className="flex flex-1 items-center gap-3 text-left"
                    >
                      {goal.completed ? (
                        <CheckSquare className="h-5 w-5 shrink-0 text-emerald-700" />
                      ) : (
                        <Square className="h-5 w-5 shrink-0 text-[#435266]" />
                      )}
                      <span
                        className={`text-base ${
                          goal.completed ? 'line-through text-[#64748B]' : 'text-[#172130]'
                        }`}
                      >
                        {goal.text}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteGoal(goal.id)}
                      aria-label={`Delete goal: ${goal.text}`}
                      className="min-h-[38px] rounded-lg px-2.5 py-1 text-sm text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6 space-y-3">
            <h2 className="font-display text-xl font-semibold text-[#172130]">Recent History</h2>
            {checkins.length === 0 &&
            activities.length === 0 &&
            emotionEntries.length === 0 &&
            cooldowns.length === 0 &&
            speechPreps.length === 0 ? (
              <p className="text-base text-[#435266]">No saved entries yet.</p>
            ) : (
              <div className="space-y-2.5 text-sm">
                {cooldowns.slice(0, 4).map((cd) => (
                  <p key={cd.id} className="border-b border-[#EEF2F7] pb-2 text-[#172130]">
                    <span className="text-[#435266] tabular-nums">
                      {new Date(cd.createdAt).toLocaleDateString()} · Cool-down ·{' '}
                    </span>
                    {cd.title} ({cd.feelingAfter})
                  </p>
                ))}
                {emotionEntries.slice(0, 4).map((e) => (
                  <p key={e.id} className="border-b border-[#EEF2F7] pb-2 text-[#172130]">
                    <span className="text-[#435266] tabular-nums">
                      {new Date(e.createdAt).toLocaleDateString()} · Feelings Case File ·{' '}
                    </span>
                    {e.weather} ({e.chosenFeelings.join(', ') || 'Unsure'})
                  </p>
                ))}
                {speechPreps.slice(0, 4).map((p) => (
                  <p key={p.id} className="border-b border-[#EEF2F7] pb-2 text-[#172130]">
                    <span className="text-[#435266] tabular-nums">
                      {new Date(p.updatedAt).toLocaleDateString()} · Prepare to Speak ·{' '}
                    </span>
                    {p.situationLabel}
                    {p.withWhom ? ` (with ${p.withWhom})` : ''}
                  </p>
                ))}
                {checkins.slice(0, 4).map((c) => (
                  <p key={c.id} className="border-b border-[#EEF2F7] pb-2 text-[#172130]">
                    <span className="text-[#435266] tabular-nums">
                      {c.dateKey} · Daily Check-in ·{' '}
                    </span>
                    {c.feeling} · {c.helpArea}
                  </p>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      <ConfirmModal
        isOpen={showClearModal}
        title="Clear all insights?"
        message="This removes all extracted insight items and evidence cards from this device. Your original chat messages stay untouched unless you delete them separately."
        confirmLabel="Clear all insights"
        isDanger
        onConfirm={async () => {
          setShowClearModal(false);
          await onClearAllInsights();
        }}
        onCancel={() => setShowClearModal(false)}
      />
    </div>
  );
};
