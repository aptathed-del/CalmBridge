import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Send,
  Trash2,
  ChevronDown,
  ChevronUp,
  LayoutGrid,
  FilePlus2,
  ShieldCheck,
  Square,
  Wind,
  ClipboardList,
} from 'lucide-react';
import { streamAssistantTurn } from '../backend/aiEngine';
import { buildRollingSummary } from '../backend/personalisation';
import {
  ChatMessage,
  ChatSession,
  CommunicationCard,
  CoolDownKind,
  CoolDownSession,
  CounsellorDemoNote,
  EmotionEntry,
  KBDocument,
  UserProfile,
  ValueEntry,
} from '../backend/types';
import { ConfirmModal } from '../components/ConfirmModal';
import { CoolDownWidget } from '../components/CoolDownWidget';
import { InlineFeelingsDetective } from '../components/InlineFeelingsDetective';
import { PageId } from '../components/Sidebar';

interface ChatProps {
  profile: UserProfile | null;
  values: ValueEntry[];
  emotionEntries: EmotionEntry[];
  cooldowns: CoolDownSession[];
  counsellorNotes: CounsellorDemoNote[];
  checkinStatus: {
    doneToday: boolean;
    streakDays: number;
  };
  sessions: ChatSession[];
  activeSessionId: string;
  uploadedDocs: KBDocument[];
  forceDemoMode: boolean;
  serverHasKey: boolean;
  registerAbortHandler: (abortFn: (() => void) | null) => void;
  onNavigate: (page: PageId) => void;
  onOpenPrepareToSpeak: (topicText?: string) => void;
  onDismissPrivacyNotice: () => Promise<void>;
  onNewChat: () => Promise<string>;
  onSaveSession: (session: ChatSession) => Promise<void>;
  onClearHistory: () => Promise<void>;
  onSaveCard: (card: CommunicationCard) => Promise<void>;
  onSaveEmotionEntry: (entry: EmotionEntry) => Promise<void>;
  onSaveCoolDown: (session: CoolDownSession) => Promise<void>;
  onScheduleBackgroundInsights: (updatedSessions: ChatSession[]) => void;
}

interface AdaptiveChip {
  id: string;
  label: string;
  onClick: () => void;
}

export const Chat: React.FC<ChatProps> = ({
  profile,
  values,
  emotionEntries,
  counsellorNotes,
  checkinStatus,
  sessions,
  activeSessionId,
  uploadedDocs,
  forceDemoMode,
  serverHasKey,
  registerAbortHandler,
  onNavigate,
  onOpenPrepareToSpeak,
  onDismissPrivacyNotice,
  onNewChat,
  onSaveSession,
  onClearHistory,
  onSaveCard,
  onSaveEmotionEntry,
  onSaveCoolDown,
  onScheduleBackgroundInsights,
}) => {
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [optimisticSession, setOptimisticSession] = useState<ChatSession | null>(null);
  const [streamingDraft, setStreamingDraft] = useState<{
    sessionId: string;
    content: string;
    thinking: boolean;
  } | null>(null);

  const [cooldownOpen, setCooldownOpen] = useState(false);
  const [cooldownKind, setCooldownKind] = useState<CoolDownKind | null>(null);
  const [feelingsOpen, setFeelingsOpen] = useState(false);

  const [actionToast, setActionToast] = useState<Record<string, string>>({});
  const [expandedPanels, setExpandedPanels] = useState<
    Record<string, { profile: boolean; rag: boolean }>
  >({});
  const [showClearModal, setShowClearModal] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);

  const storedSession = sessions.find((s) => s.id === activeSessionId) ?? sessions[0] ?? null;
  const activeSession =
    optimisticSession && (!storedSession || optimisticSession.id === storedSession.id)
      ? optimisticSession
      : storedSession;

  const isDemoActive = forceDemoMode || !serverHasKey;
  const name = profile?.displayName?.trim();

  // Abort any in-flight request when leaving Home or unmounting
  useEffect(() => {
    const abortFn = () => {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      setStreaming(false);
      setStreamingDraft(null);
    };
    registerAbortHandler(abortFn);
    return () => {
      abortFn();
      registerAbortHandler(null);
    };
  }, [registerAbortHandler]);

  const togglePanel = (msgId: string, panel: 'profile' | 'rag') => {
    setExpandedPanels((prev) => {
      const current = prev[msgId] ?? { profile: false, rag: false };
      return {
        ...prev,
        [msgId]: { ...current, [panel]: !current[panel] },
      };
    });
  };

  const ensureSession = async (): Promise<ChatSession> => {
    if (storedSession) return storedSession;
    const newId = await onNewChat();
    return {
      id: newId,
      title: 'New chat',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      messages: [],
    };
  };

  const handleStopStreaming = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setStreaming(false);
    setStreamingDraft(null);
  };

  const handleSend = async (
    customPrompt?: string,
    actionHint: 'normal' | 'simplify' | 'express' | 'alternative' = 'normal'
  ) => {
    const text = (customPrompt ?? input).trim();
    if (!text) return;

    // Cancel any previous in-flight request cleanly
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    if (!customPrompt) setInput('');
    setFeelingsOpen(false);
    setStreaming(true);

    const baseSession = await ensureSession();
    const userMsg: ChatMessage = {
      id: `msg-${Date.now()}-u`,
      sessionId: baseSession.id,
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
      remembered: false,
    };

    const messagesWithUser = [...baseSession.messages, userMsg];
    const updatedTitle = baseSession.messages.length === 0 ? text.slice(0, 42) : baseSession.title;

    // Immediate UI update + immediate typing indicator (<100ms)
    setOptimisticSession({
      ...baseSession,
      title: updatedTitle,
      messages: messagesWithUser,
    });
    setStreamingDraft({
      sessionId: baseSession.id,
      content: '',
      thinking: true,
    });

    const result = await streamAssistantTurn({
      userInput: text,
      profile,
      values,
      recentEmotions: emotionEntries,
      uploadedDocs,
      sessionMessages: baseSession.messages,
      rollingSummary: baseSession.rollingSummary,
      forceDemoMode,
      actionHint,
      signal: controller.signal,
      onChunk: (partial) => {
        setStreamingDraft({
          sessionId: baseSession.id,
          content: partial,
          thinking: false,
        });
      },
    });

    if (result.cancelled || controller.signal.aborted) {
      setOptimisticSession(null);
      setStreamingDraft(null);
      setStreaming(false);
      return;
    }

    const assistantMsg: ChatMessage = {
      id: `msg-${Date.now()}-a`,
      sessionId: baseSession.id,
      role: 'assistant',
      content: result.content,
      createdAt: new Date().toISOString(),
      remembered: false,
      mode: result.mode,
      fallbackReason: result.fallbackReason,
      explanation: result.explanation,
      retrievedPassages: result.retrievedPassages,
      noSourceNotice: result.noSourceNotice,
      readyToUseSentence: result.readyToUseSentence,
      suggestedCard: result.suggestedCard,
      offerCooldown: result.offerCooldown,
      offerPrepareToSpeak: result.offerPrepareToSpeak,
      safetyNotice: result.safetyNotice,
      isCrisisFallback: result.isCrisisFallback,
    };

    const finalMessages = [...messagesWithUser, assistantMsg];
    const nextRollingSummary = buildRollingSummary(finalMessages, baseSession.rollingSummary);

    const savedSession: ChatSession = {
      ...baseSession,
      title: updatedTitle,
      rollingSummary: nextRollingSummary,
      updatedAt: new Date().toISOString(),
      messages: finalMessages,
    };

    setOptimisticSession(null);
    setStreamingDraft(null);
    setStreaming(false);
    abortControllerRef.current = null;

    await onSaveSession(savedSession);

    // Non-blocking background Insights extraction AFTER reply is shown
    const mergedSessions = [
      savedSession,
      ...sessions.filter((s) => s.id !== savedSession.id),
    ];
    setTimeout(() => {
      onScheduleBackgroundInsights(mergedSessions);
    }, 0);
  };

  const handleToggleRemember = async (messageId: string) => {
    if (!activeSession) return;
    const updatedMessages = activeSession.messages.map((m) =>
      m.id === messageId ? { ...m, remembered: !m.remembered } : m
    );
    await onSaveSession({
      ...activeSession,
      updatedAt: new Date().toISOString(),
      messages: updatedMessages,
    });
  };

  const handleAddToSummary = async (messageId: string) => {
    if (!activeSession) return;
    const updatedMessages = activeSession.messages.map((m) =>
      m.id === messageId ? { ...m, remembered: true, addedToSummary: true } : m
    );
    await onSaveSession({
      ...activeSession,
      updatedAt: new Date().toISOString(),
      messages: updatedMessages,
    });
    setActionToast((prev) => ({ ...prev, [messageId]: 'Added to Summary (remembered)' }));
  };

  const handleMakeCard = async (msg: ChatMessage) => {
    const title = msg.suggestedCard?.title || 'Communication support card';
    const message =
      msg.readyToUseSentence ||
      msg.suggestedCard?.message ||
      msg.content.split('\n')[0].slice(0, 180);

    await onSaveCard({
      id: `card-${Date.now()}`,
      title,
      message,
      category: 'ai-generated',
      createdAt: new Date().toISOString(),
    });
    setActionToast((prev) => ({ ...prev, [msg.id]: 'Saved as Communication Card' }));
  };

  // Adaptive 4 suggestion chips shaped by real user state
  const adaptiveChips: AdaptiveChip[] = useMemo(() => {
    const lastEmotionRough =
      emotionEntries[0] &&
      ['Stormy', 'Windy'].includes(emotionEntries[0].weather) &&
      emotionEntries[0].intensity >= 4;

    const list: AdaptiveChip[] = [];

    if (!checkinStatus.doneToday) {
      list.push({
        id: 'chip-checkin',
        label: 'Daily check-in',
        onClick: () => onNavigate('checkin'),
      });
    }

    if (lastEmotionRough || !checkinStatus.doneToday) {
      list.push({
        id: 'chip-cooldown',
        label: 'Cool down',
        onClick: () => {
          setCooldownKind(null);
          setCooldownOpen(true);
          setFeelingsOpen(false);
        },
      });
    }

    list.push({
      id: 'chip-say',
      label: 'I need help expressing myself',
      onClick: () =>
        handleSend('I need help expressing myself clearly about what I need right now.', 'express'),
    });

    list.push({
      id: 'chip-feelings',
      label: "I'm not sure how I feel",
      onClick: () => {
        setFeelingsOpen(true);
        setCooldownOpen(false);
      },
    });

    if (list.length < 4) {
      list.push({
        id: 'chip-prepare',
        label: 'Prepare for a conversation',
        onClick: () => onOpenPrepareToSpeak(),
      });
    }

    if (list.length < 4) {
      list.push({
        id: 'chip-cooldown-fallback',
        label: 'Cool down',
        onClick: () => {
          setCooldownKind(null);
          setCooldownOpen(true);
          setFeelingsOpen(false);
        },
      });
    }

    return list.slice(0, 4);
  }, [checkinStatus.doneToday, emotionEntries, onNavigate, onOpenPrepareToSpeak]);

  const hasMessages = Boolean(
    (activeSession && activeSession.messages.length > 0) || streamingDraft
  );

  return (
    <div className="flex min-h-[calc(100vh-4rem)] flex-col justify-between space-y-5">
      <div className="space-y-4">
        {/* Quiet minimal header line: check-in status + AI/Demo badge */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E6ECF5]">
          <p className="text-sm text-[#435266] tabular-nums">
            {checkinStatus.doneToday
              ? 'Checked in today ✔'
              : 'Checked in today: not yet'}
          </p>
          <div className="flex items-center gap-2.5">
            <span className="rounded-lg bg-[#F2EFFA] px-2.5 py-1 text-xs font-semibold text-[#322952]">
              {isDemoActive ? 'Demo mode' : 'AI mode'}
            </span>
            {hasMessages && (
              <button
                type="button"
                onClick={() => setShowClearModal(true)}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete history</span>
              </button>
            )}
          </div>
        </div>

        {/* First-run local-only privacy notice */}
        {profile && !profile.hasSeenPrivacyNotice && (
          <div className="flex flex-col gap-3 rounded-xl border border-[#B8CCE6] bg-[#EEF4FB] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 text-sm text-[#1C3B63]">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" />
              <span>
                <strong>Your privacy:</strong> Everything you write stays on this device unless you
                build and send a share packet yourself.
              </span>
            </div>
            <button
              type="button"
              onClick={onDismissPrivacyNotice}
              className="min-h-[38px] rounded-lg bg-white px-3.5 py-1.5 text-sm font-semibold text-[#1C3B63] hover:bg-[#FAFBFD] whitespace-nowrap shrink-0"
            >
              Got it
            </button>
          </div>
        )}

        {/* Counsellor Demo Reply Note if present */}
        {counsellorNotes.length > 0 && (
          <div className="rounded-xl border border-[#D4CBEB] bg-[#F2EFFA] p-4 text-sm text-[#322952]">
            <p className="font-semibold">A note from your counsellor (demo):</p>
            <p className="mt-1">{counsellorNotes[0].noteText}</p>
          </div>
        )}

        {/* Calm Chat-Only Centre Landing State */}
        {!hasMessages && !cooldownOpen && !feelingsOpen && (
          <div className="mx-auto max-w-2xl py-10 sm:py-16 text-center space-y-7">
            <div className="space-y-3">
              <p className="text-3xl" aria-hidden="true">
                🌉
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#172130]">
                {name ? `Hi ${name}, I’m Bridge.` : 'Hi, I’m Bridge.'}
              </h1>
              <p className="text-base text-[#435266]">
                “Don&apos;t make people adapt to technology. Make technology adapt to how people
                communicate.”
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-left">
              {adaptiveChips.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={chip.onClick}
                  className="min-h-[58px] rounded-2xl border border-[#DCE4F0] bg-white p-4 text-base font-medium text-[#172130] hover:border-[#2B5F9E] hover:bg-[#EEF4FB] transition-colors"
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Active Conversation Thread */}
        {hasMessages && (
          <div className="space-y-5 pb-2">
            {(activeSession?.messages ?? []).map((msg) => {
              const isUser = msg.role === 'user';
              const panels = expandedPanels[msg.id] ?? { profile: false, rag: false };

              return (
                <div
                  key={msg.id}
                  className={`rounded-2xl p-5 ${
                    isUser
                      ? 'ml-auto max-w-2xl bg-[#EEF4FB] text-[#172130]'
                      : 'border border-[#DCE4F0] bg-white text-[#172130]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-[#435266]">
                    <span className="font-semibold text-[#172130]">
                      {isUser ? name || 'You' : '🌉 Bridge'}
                    </span>
                    <div className="flex flex-wrap items-center gap-3">
                      {!isUser && msg.mode === 'demo' && (
                        <span className="text-xs font-medium text-[#322952]">
                          Demo mode - rule-based replies, no AI model was used
                        </span>
                      )}
                      <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-[#214C80]">
                        <input
                          type="checkbox"
                          checked={msg.remembered}
                          onChange={() => handleToggleRemember(msg.id)}
                          className="h-4 w-4 accent-[#2B5F9E]"
                        />
                        <span>Remember this</span>
                      </label>
                    </div>
                  </div>

                  {!isUser && msg.fallbackReason && msg.mode === 'demo' && (
                    <p className="mt-1.5 text-xs text-[#4C4270]">{msg.fallbackReason}</p>
                  )}

                  {!isUser && msg.safetyNotice && (
                    <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">
                      {msg.safetyNotice}
                    </p>
                  )}

                  <p className="mt-3 whitespace-pre-line text-lg leading-relaxed text-[#172130]">
                    {msg.content}
                  </p>

                  {!isUser && msg.readyToUseSentence && !msg.isCrisisFallback && (
                    <div className="mt-4 rounded-xl bg-[#F7F9FC] border border-[#DCE4F0] p-4">
                      <p className="text-xs font-semibold text-[#2B5F9E]">Ready-to-use sentence</p>
                      <p className="mt-1 text-base font-medium text-[#172130]">
                        “{msg.readyToUseSentence}”
                      </p>
                    </div>
                  )}

                  {/* Optional Cool-Down or Prepare-for-this chip when relevant (never forced) */}
                  {!isUser && !msg.isCrisisFallback && (msg.offerCooldown || msg.offerPrepareToSpeak) && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {msg.offerCooldown && (
                        <button
                          type="button"
                          onClick={() => {
                            setCooldownKind(null);
                            setCooldownOpen(true);
                          }}
                          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[#B8CCE6] bg-[#EEF4FB] px-4 py-1.5 text-sm font-semibold text-[#1C3B63] hover:bg-[#DCE9FA]"
                        >
                          <Wind className="h-4 w-4" />
                          <span>Try a 1-minute cool-down exercise</span>
                        </button>
                      )}
                      {msg.offerPrepareToSpeak && (
                        <button
                          type="button"
                          onClick={() => {
                            const list = activeSession?.messages ?? [];
                            const idx = list.findIndex((m) => m.id === msg.id);
                            const prevUser =
                              idx > 0
                                ? [...list.slice(0, idx)].reverse().find((m) => m.role === 'user')
                                : undefined;
                            onOpenPrepareToSpeak(prevUser?.content || msg.readyToUseSentence);
                          }}
                          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[#D4CBEB] bg-[#F2EFFA] px-4 py-1.5 text-sm font-semibold text-[#322952] hover:bg-[#E7E1F6]"
                        >
                          <ClipboardList className="h-4 w-4" />
                          <span>Prepare for this</span>
                        </button>
                      )}
                    </div>
                  )}

                  {!isUser && msg.noSourceNotice && !msg.isCrisisFallback && (
                    <p className="mt-3 text-sm italic text-[#435266]">{msg.noSourceNotice}</p>
                  )}

                  {/* 5 Working Action Buttons */}
                  {!isUser && !msg.isCrisisFallback && (
                    <div className="mt-4 flex flex-wrap gap-2 pt-3 border-t border-[#EEF2F7]">
                      <button
                        type="button"
                        disabled={streaming}
                        onClick={() =>
                          handleSend(`Please simplify this: ${msg.content}`, 'simplify')
                        }
                        className="min-h-[38px] rounded-lg border border-[#DCE4F0] bg-white px-3 py-1.5 text-sm font-medium text-[#172130] hover:bg-[#EEF4FB]"
                      >
                        Simplify
                      </button>
                      <button
                        type="button"
                        disabled={streaming}
                        onClick={() =>
                          handleSend(`Help me express this clearly: ${msg.content}`, 'express')
                        }
                        className="min-h-[38px] rounded-lg border border-[#DCE4F0] bg-white px-3 py-1.5 text-sm font-medium text-[#172130] hover:bg-[#EEF4FB]"
                      >
                        Help me express this
                      </button>
                      <button
                        type="button"
                        disabled={streaming}
                        onClick={() =>
                          handleSend(
                            `Give me another way to communicate this: ${msg.content}`,
                            'alternative'
                          )
                        }
                        className="min-h-[38px] rounded-lg border border-[#DCE4F0] bg-white px-3 py-1.5 text-sm font-medium text-[#172130] hover:bg-[#EEF4FB]"
                      >
                        Another way to communicate
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMakeCard(msg)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#F2EFFA] px-3 py-1.5 text-sm font-medium text-[#322952] hover:bg-[#E7E1F6]"
                      >
                        <LayoutGrid className="h-4 w-4" />
                        <span>Make a communication card</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAddToSummary(msg.id)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#EEF4FB] px-3 py-1.5 text-sm font-medium text-[#214C80] hover:bg-[#E1ECF9]"
                      >
                        <FilePlus2 className="h-4 w-4" />
                        <span>{msg.addedToSummary ? 'Added to summary' : 'Add to my summary'}</span>
                      </button>
                    </div>
                  )}

                  {actionToast[msg.id] && (
                    <p className="mt-2 text-sm font-medium text-emerald-800">
                      {actionToast[msg.id]}
                    </p>
                  )}

                  {/* Expandable Transparency Panels */}
                  {!isUser && !msg.isCrisisFallback && (
                    <div className="mt-3 flex flex-wrap gap-4 text-sm">
                      {msg.explanation && (
                        <button
                          type="button"
                          onClick={() => togglePanel(msg.id, 'profile')}
                          className="inline-flex items-center gap-1 font-medium text-[#2B5F9E] hover:underline"
                        >
                          <span>How my profile shaped this reply</span>
                          {panels.profile ? (
                            <ChevronUp className="h-4 w-4" />
                          ) : (
                            <ChevronDown className="h-4 w-4" />
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => togglePanel(msg.id, 'rag')}
                        className="inline-flex items-center gap-1 font-medium text-[#5B4D8A] hover:underline"
                      >
                        <span>Guidance found ({msg.retrievedPassages?.length ?? 0})</span>
                        {panels.rag ? (
                          <ChevronUp className="h-4 w-4" />
                        ) : (
                          <ChevronDown className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  )}

                  {!isUser && panels.profile && msg.explanation && (
                    <div className="mt-3 rounded-xl bg-[#F7F9FC] border border-[#DCE4F0] p-4 text-sm space-y-2">
                      <p>
                        <strong>Detected need:</strong> {msg.explanation.intentLabel}
                      </p>
                      <p>
                        <strong>Remembered messages used:</strong>{' '}
                        {msg.explanation.contextMessagesUsed}
                      </p>
                      {msg.explanation.valuesApplied.length > 0 && (
                        <p>
                          <strong>Values used:</strong> {msg.explanation.valuesApplied.join(', ')}
                        </p>
                      )}
                      <ul className="list-disc pl-5 text-[#435266]">
                        {msg.explanation.rulesApplied.map((r) => (
                          <li key={r}>{r}</li>
                        ))}
                        {msg.explanation.postProcessingNotes.map((n) => (
                          <li key={n}>{n}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {!isUser && panels.rag && (
                    <div className="mt-3 rounded-xl bg-[#F7F9FC] border border-[#DCE4F0] p-4 text-sm space-y-2.5">
                      {!msg.retrievedPassages || msg.retrievedPassages.length === 0 ? (
                        <p className="text-[#435266]">
                          No matching guidance passed the relevance threshold, so no source was
                          attached.
                        </p>
                      ) : (
                        msg.retrievedPassages.map((p) => (
                          <div
                            key={p.chunkId}
                            className="border-b border-[#E6ECF5] pb-2.5 last:border-b-0 last:pb-0"
                          >
                            <p className="font-semibold text-[#172130]">
                              {p.title}{' '}
                              <span className="font-normal text-xs text-[#435266] tabular-nums">
                                · {p.sourceName} ({p.documentRef}) · {p.status} · Score {p.score}
                              </span>
                            </p>
                            <p className="mt-1 text-[#314155]">{p.text}</p>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Live Streaming Bubble + Immediate Typing Indicator */}
            {streamingDraft && (
              <div
                aria-live="polite"
                className="rounded-2xl border border-[#B8CCE6] bg-white p-5 text-[#172130]"
              >
                <div className="flex items-center justify-between gap-2 text-sm text-[#435266]">
                  <span className="font-semibold text-[#172130]">🌉 Bridge</span>
                  <span className="text-xs text-[#2B5F9E]">
                    {streamingDraft.thinking ? 'Thinking...' : 'Replying...'}
                  </span>
                </div>
                {streamingDraft.thinking ? (
                  <p className="mt-3 text-base text-[#435266]">
                    Bridge is putting together a calm reply...
                  </p>
                ) : (
                  <p className="mt-3 whitespace-pre-line text-lg leading-relaxed text-[#172130]">
                    {streamingDraft.content}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {/* Inline Interactive Cool-Down inside Chat */}
        {cooldownOpen && (
          <CoolDownWidget
            profile={profile}
            chatId={activeSession?.id}
            initialKind={cooldownKind}
            onSaveCoolDown={onSaveCoolDown}
            onClose={() => setCooldownOpen(false)}
          />
        )}

        {/* Inline Feelings Detective inside Chat */}
        {feelingsOpen && (
          <InlineFeelingsDetective
            profile={profile}
            uploadedDocs={uploadedDocs}
            forceDemoMode={forceDemoMode}
            onSaveEmotionEntry={onSaveEmotionEntry}
            onSaveCard={onSaveCard}
            onUseSentenceInChat={(sentence) => handleSend(sentence)}
            onClose={() => setFeelingsOpen(false)}
          />
        )}
      </div>

      {/* Bottom Message Box */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        className="sticky bottom-0 rounded-2xl border border-[#DCE4F0] bg-white p-3.5 shadow-sm space-y-2"
      >
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (input.trim()) handleSend();
              }
            }}
            aria-label="Message Bridge"
            placeholder="Tell Bridge what you want to express, ask, or sort out..."
            className="flex-1 rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-3 text-base text-[#172130]"
          />
          <div className="flex gap-2 shrink-0">
            {streaming && (
              <button
                type="button"
                onClick={handleStopStreaming}
                className="inline-flex min-h-[50px] items-center justify-center gap-1.5 rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] px-4 py-2.5 text-base font-medium text-[#172130] hover:bg-slate-100 whitespace-nowrap"
              >
                <Square className="h-4 w-4" />
                <span>Stop</span>
              </button>
            )}
            <button
              type="submit"
              disabled={!input.trim()}
              className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-xl bg-[#2B5F9E] px-6 py-2.5 text-base font-semibold text-white hover:bg-[#214C80] disabled:opacity-50 whitespace-nowrap"
            >
              <Send className="h-5 w-5" />
              <span>Send</span>
            </button>
          </div>
        </div>
      </form>

      <ConfirmModal
        isOpen={showClearModal}
        title="Delete all chat history?"
        message="This removes saved assistant conversations and remembered flags from this device."
        confirmLabel="Delete history"
        isDanger
        onConfirm={async () => {
          setShowClearModal(false);
          setOptimisticSession(null);
          await onClearHistory();
        }}
        onCancel={() => setShowClearModal(false)}
      />
    </div>
  );
};
