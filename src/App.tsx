/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { checkServerAiStatus } from './backend/aiEngine';
import { db } from './backend/database';
import { clearSparkxDemoDataset, loadSparkxDemoDataset } from './backend/demoDataset';
import {
  extractInsightsLocal,
  extractInsightsWithOptionalAI,
  mergeInsights,
} from './backend/insightsEngine';
import { getDefaultProfile } from './backend/personalisation';
import {
  CareCircleContact,
  ChatSession,
  CommunicationCard,
  CommunicationSummary,
  CompletedActivity,
  CoolDownSession,
  CounsellorDemoNote,
  DailyCheckin,
  EmotionEntry,
  GoalItem,
  InsightItem,
  KBDocument,
  SharedPacketLog,
  SpeechPrepItem,
  UserProfile,
  ValueEntry,
} from './backend/types';
import { AskForHelpModal } from './components/AskForHelpModal';
import { PageId, Sidebar } from './components/Sidebar';
import { Cards } from './pages/Cards';
import { CareCircle } from './pages/CareCircle';
import { Chat } from './pages/Chat';
import { DailyCheckinPage } from './pages/DailyCheckin';
import { FeelingsDetective } from './pages/FeelingsDetective';
import { Insights } from './pages/Insights';
import { PrepareSeed, PrepareToSpeak } from './pages/PrepareToSpeak';
import { ProfessionalViewDemo } from './pages/ProfessionalViewDemo';
import { Profile } from './pages/Profile';
import { Summary } from './pages/Summary';
import { Values } from './pages/Values';

export default function App() {
  const [activePage, setActivePage] = useState<PageId>('chat');
  const [loading, setLoading] = useState(true);
  const [prepareSeed, setPrepareSeed] = useState<PrepareSeed | null>(null);
  const [askHelpOpen, setAskHelpOpen] = useState(false);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [checkins, setCheckins] = useState<DailyCheckin[]>([]);
  const [checkinStatus, setCheckinStatus] = useState({
    doneToday: false,
    streakDays: 0,
    totalCompleted: 0,
  });
  const [activities, setActivities] = useState<CompletedActivity[]>([]);
  const [goals, setGoals] = useState<GoalItem[]>([]);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>('');
  const [cards, setCards] = useState<CommunicationCard[]>([]);
  const [summaries, setSummaries] = useState<CommunicationSummary[]>([]);
  const [emotionEntries, setEmotionEntries] = useState<EmotionEntry[]>([]);
  const [speechPreps, setSpeechPreps] = useState<SpeechPrepItem[]>([]);
  const [values, setValues] = useState<ValueEntry[]>([]);
  const [contacts, setContacts] = useState<CareCircleContact[]>([]);
  const [sharedPackets, setSharedPackets] = useState<SharedPacketLog[]>([]);
  const [counsellorNotes, setCounsellorNotes] = useState<CounsellorDemoNote[]>([]);
  const [uploadedDocs, setUploadedDocs] = useState<KBDocument[]>([]);
  const [insights, setInsights] = useState<InsightItem[]>([]);
  const [cooldowns, setCooldowns] = useState<CoolDownSession[]>([]);
  const [updatingInsights, setUpdatingInsights] = useState(false);

  const [serverHasKey, setServerHasKey] = useState(false);
  const [forceDemoMode, setForceDemoMode] = useState(false);

  const abortChatHandlerRef = useRef<(() => void) | null>(null);

  const registerAbortHandler = useCallback((fn: (() => void) | null) => {
    abortChatHandlerRef.current = fn;
  }, []);

  const handleNavigate = useCallback((nextPage: PageId) => {
    setActivePage((prev) => {
      if (prev === 'chat' && nextPage !== 'chat') {
        abortChatHandlerRef.current?.();
      }
      return nextPage;
    });
  }, []);

  const loadAllData = useCallback(async () => {
    const [
      loadedProfile,
      loadedCheckins,
      loadedStatus,
      loadedActivities,
      loadedGoals,
      loadedSessions,
      loadedCards,
      loadedSummaries,
      loadedEmotions,
      loadedPreps,
      loadedValues,
      loadedContacts,
      loadedPackets,
      loadedCounsellorNotes,
      loadedKBDocs,
      loadedInsights,
      loadedCooldowns,
      aiStatus,
    ] = await Promise.all([
      db.getProfile(),
      db.getCheckins(),
      db.getCheckinStatus(),
      db.getActivities(),
      db.getGoals(),
      db.getConversations(),
      db.getCards(),
      db.getSummaries(),
      db.getEmotionEntries(),
      db.getSpeechPreps(),
      db.getValues(),
      db.getCareCircle(),
      db.getSharedPackets(),
      db.getCounsellorNotes(),
      db.getUploadedKBDocuments(),
      db.getInsights(),
      db.getCoolDowns(),
      checkServerAiStatus(),
    ]);

    setProfile(loadedProfile ?? getDefaultProfile());
    setCheckins(loadedCheckins);
    setCheckinStatus({
      doneToday: loadedStatus.doneToday,
      streakDays: loadedStatus.streakDays,
      totalCompleted: loadedStatus.totalCompleted,
    });
    setActivities(loadedActivities);
    setGoals(loadedGoals);
    setSessions(loadedSessions);
    if (loadedSessions.length > 0) {
      setActiveSessionId((prev) => prev || loadedSessions[0].id);
    }
    setCards(loadedCards);
    setSummaries(loadedSummaries);
    setEmotionEntries(loadedEmotions);
    setSpeechPreps(loadedPreps);
    setValues(loadedValues);
    setContacts(loadedContacts);
    setSharedPackets(loadedPackets);
    setCounsellorNotes(loadedCounsellorNotes);
    setUploadedDocs(loadedKBDocs);
    setInsights(loadedInsights);
    setCooldowns(loadedCooldowns);
    setServerHasKey(aiStatus.hasApiKey);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadAllData();
  }, [loadAllData]);

  const handleSaveProfile = async (data: Omit<UserProfile, 'id' | 'updatedAt'>) => {
    const saved = await db.saveProfile(data);
    setProfile(saved);
  };

  const handleDismissPrivacyNotice = async () => {
    const base = profile ?? getDefaultProfile();
    await handleSaveProfile({ ...base, hasSeenPrivacyNotice: true });
  };

  const handleAcceptCareCircleConsent = async () => {
    const base = profile ?? getDefaultProfile();
    await handleSaveProfile({ ...base, hasAcceptedCareCircleConsent: true });
  };

  const handleDeleteAllData = async () => {
    abortChatHandlerRef.current?.();
    await db.deleteAllData();
    setActiveSessionId('');
    await loadAllData();
  };

  const handleLoadSparkxDemo = async () => {
    abortChatHandlerRef.current?.();
    await loadSparkxDemoDataset();
    setActiveSessionId('');
    await loadAllData();
  };

  const handleResetDemoData = async () => {
    abortChatHandlerRef.current?.();
    await clearSparkxDemoDataset();
    setActiveSessionId('');
    await loadAllData();
  };

  const handleToggleProfessionalAccess = async (authorised: boolean) => {
    const base = profile ?? getDefaultProfile();
    await handleSaveProfile({ ...base, professionalAccessAuthorised: authorised });
  };

  const handleUpdateThresholdPercent = async (threshold: number) => {
    const base = profile ?? getDefaultProfile();
    await handleSaveProfile({ ...base, attentionThresholdPercent: threshold });
  };

  const handleNewChat = async (): Promise<string> => {
    abortChatHandlerRef.current?.();
    const newSession: ChatSession = {
      id: `chat-${Date.now()}`,
      title: 'New chat',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      messages: [],
    };
    await db.saveConversation(newSession);
    setSessions(await db.getConversations());
    setActiveSessionId(newSession.id);
    return newSession.id;
  };

  const runInsightsPipeline = useCallback(
    async (
      targetSessions: ChatSession[],
      targetEmotions: EmotionEntry[],
      targetCooldowns: CoolDownSession[],
      targetCheckins: DailyCheckin[],
      includeAiPass: boolean,
      targetPreps: SpeechPrepItem[] = speechPreps
    ) => {
      if (profile?.analysisEnabled === false) return;

      const localItems = extractInsightsLocal({
        sessions: targetSessions,
        emotionEntries: targetEmotions,
        cooldowns: targetCooldowns,
        checkins: targetCheckins,
        speechPreps: targetPreps,
      });

      const currentExisting = await db.getInsights();
      let merged = mergeInsights(currentExisting, localItems);

      for (const item of merged) {
        await db.saveInsight(item);
      }
      setInsights(await db.getInsights());

      if (includeAiPass && !forceDemoMode && serverHasKey) {
        const aiItems = await extractInsightsWithOptionalAI({
          sessions: targetSessions,
          profile,
          forceDemoMode,
        });
        if (aiItems.length > 0) {
          const latestSaved = await db.getInsights();
          merged = mergeInsights(latestSaved, aiItems);
          for (const item of merged) {
            await db.saveInsight(item);
          }
          setInsights(await db.getInsights());
        }
      }
    },
    [profile, forceDemoMode, serverHasKey, speechPreps]
  );

  // Never blocks chat: runs asynchronously after chat reply is shown
  const scheduleBackgroundInsights = useCallback(
    (updatedSessions: ChatSession[]) => {
      if (profile?.analysisEnabled === false) return;
      void runInsightsPipeline(
        updatedSessions,
        emotionEntries,
        cooldowns,
        checkins,
        true,
        speechPreps
      ).catch(() => {
        // Background pass never disrupts chat UX
      });
    },
    [profile?.analysisEnabled, runInsightsPipeline, emotionEntries, cooldowns, checkins, speechPreps]
  );

  const handleUpdateInsightsNow = async () => {
    if (profile?.analysisEnabled === false) return;
    setUpdatingInsights(true);
    try {
      await runInsightsPipeline(sessions, emotionEntries, cooldowns, checkins, true, speechPreps);
    } finally {
      setUpdatingInsights(false);
    }
  };

  const openPrepareToSpeak = (seed?: PrepareSeed | string) => {
    if (typeof seed === 'string') {
      setPrepareSeed({ topicText: seed });
    } else {
      setPrepareSeed(seed ?? null);
    }
    handleNavigate('prepare');
  };

  return (
    <div className="min-h-screen bg-[#F7F9FC] text-[#172130] lg:flex">
      <Sidebar
        activePage={activePage}
        onNavigate={handleNavigate}
        sessions={sessions}
        activeSessionId={activeSessionId}
        onSelectSession={(id) => {
          abortChatHandlerRef.current?.();
          setActiveSessionId(id);
        }}
        onNewChat={handleNewChat}
        onOpenAskHelp={() => setAskHelpOpen(true)}
        forceDemoMode={forceDemoMode}
        onToggleDemoMode={() => setForceDemoMode((prev) => !prev)}
        serverHasKey={serverHasKey}
      />

      <main className="flex-1 min-w-0 px-4 py-5 sm:px-8 sm:py-6 lg:px-10">
        <div className="mx-auto max-w-4xl">
          {loading ? (
            <div className="rounded-2xl border border-[#DCE4F0] bg-white p-8 text-base text-[#435266]">
              Loading CalmBridge AI...
            </div>
          ) : (
            <>
              {activePage === 'chat' && (
                <Chat
                  profile={profile}
                  values={values}
                  emotionEntries={emotionEntries}
                  cooldowns={cooldowns}
                  counsellorNotes={counsellorNotes}
                  checkinStatus={checkinStatus}
                  sessions={sessions}
                  activeSessionId={activeSessionId}
                  uploadedDocs={uploadedDocs}
                  forceDemoMode={forceDemoMode}
                  serverHasKey={serverHasKey}
                  registerAbortHandler={registerAbortHandler}
                  onNavigate={handleNavigate}
                  onOpenPrepareToSpeak={(topicText) => openPrepareToSpeak(topicText ? { topicText } : undefined)}
                  onDismissPrivacyNotice={handleDismissPrivacyNotice}
                  onNewChat={handleNewChat}
                  onSaveSession={async (session) => {
                    await db.saveConversation(session);
                    setSessions(await db.getConversations());
                    setActiveSessionId(session.id);
                  }}
                  onClearHistory={async () => {
                    await db.clearAllConversations();
                    setSessions([]);
                    setActiveSessionId('');
                  }}
                  onSaveCard={async (card) => {
                    await db.saveCard(card);
                    setCards(await db.getCards());
                  }}
                  onSaveEmotionEntry={async (entry) => {
                    await db.saveEmotionEntry(entry);
                    const updated = await db.getEmotionEntries();
                    setEmotionEntries(updated);
                    if (profile?.analysisEnabled !== false) {
                      void runInsightsPipeline(sessions, updated, cooldowns, checkins, false);
                    }
                  }}
                  onSaveCoolDown={async (cd) => {
                    await db.saveCoolDown(cd);
                    const updated = await db.getCoolDowns();
                    setCooldowns(updated);
                    if (profile?.analysisEnabled !== false) {
                      void runInsightsPipeline(sessions, emotionEntries, updated, checkins, false);
                    }
                  }}
                  onScheduleBackgroundInsights={scheduleBackgroundInsights}
                />
              )}

              {activePage === 'insights' && (
                <Insights
                  profile={profile}
                  insights={insights}
                  sessions={sessions}
                  checkins={checkins}
                  activities={activities}
                  emotionEntries={emotionEntries}
                  cooldowns={cooldowns}
                  speechPreps={speechPreps}
                  values={values}
                  goals={goals}
                  checkinStatus={checkinStatus}
                  updatingInsights={updatingInsights}
                  onUpdateInsightsNow={handleUpdateInsightsNow}
                  onSaveInsight={async (item) => {
                    await db.saveInsight(item);
                    setInsights(await db.getInsights());
                  }}
                  onDeleteInsight={async (id) => {
                    await db.deleteInsight(id);
                    setInsights(await db.getInsights());
                  }}
                  onClearAllInsights={async () => {
                    await db.clearAllInsights();
                    setInsights([]);
                  }}
                  onToggleAnalysisEnabled={async (enabled) => {
                    const base = profile ?? getDefaultProfile();
                    await handleSaveProfile({ ...base, analysisEnabled: enabled });
                  }}
                  onSaveGoal={async (g) => {
                    await db.saveGoal(g);
                    setGoals(await db.getGoals());
                  }}
                  onDeleteGoal={async (id) => {
                    await db.deleteGoal(id);
                    setGoals(await db.getGoals());
                  }}
                  onSaveCard={async (card) => {
                    await db.saveCard(card);
                    setCards(await db.getCards());
                  }}
                  onUpdateThresholdPercent={handleUpdateThresholdPercent}
                  onOpenPrep={(seed) => openPrepareToSpeak(seed)}
                  onNavigate={handleNavigate}
                />
              )}

              {activePage === 'detect' && (
                <FeelingsDetective
                  profile={profile}
                  uploadedDocs={uploadedDocs}
                  emotionEntries={emotionEntries}
                  forceDemoMode={forceDemoMode}
                  onSaveEmotionEntry={async (entry) => {
                    await db.saveEmotionEntry(entry);
                    const updated = await db.getEmotionEntries();
                    setEmotionEntries(updated);
                    if (profile?.analysisEnabled !== false) {
                      void runInsightsPipeline(sessions, updated, cooldowns, checkins, false);
                    }
                  }}
                  onDeleteEmotionEntry={async (id) => {
                    await db.deleteEmotionEntry(id);
                    setEmotionEntries(await db.getEmotionEntries());
                  }}
                  onSaveCard={async (card) => {
                    await db.saveCard(card);
                    setCards(await db.getCards());
                  }}
                  onPrepareToSpeak={(sentence) => openPrepareToSpeak({ topicText: sentence })}
                />
              )}

              {activePage === 'prepare' && (
                <PrepareToSpeak
                  profile={profile}
                  values={values}
                  goals={goals}
                  contacts={contacts}
                  uploadedDocs={uploadedDocs}
                  speechPreps={speechPreps}
                  forceDemoMode={forceDemoMode}
                  initialSeed={prepareSeed}
                  onClearSeed={() => setPrepareSeed(null)}
                  onSavePrep={async (prepItem) => {
                    await db.saveSpeechPrep(prepItem);
                    const updated = await db.getSpeechPreps();
                    setSpeechPreps(updated);
                    if (prepItem.afterReflection && profile?.analysisEnabled !== false) {
                      void runInsightsPipeline(
                        sessions,
                        emotionEntries,
                        cooldowns,
                        checkins,
                        false,
                        updated
                      );
                    }
                  }}
                  onDeletePrep={async (id) => {
                    await db.deleteSpeechPrep(id);
                    setSpeechPreps(await db.getSpeechPreps());
                  }}
                  onSaveCard={async (card) => {
                    await db.saveCard(card);
                    setCards(await db.getCards());
                  }}
                  onOpenAskHelp={() => setAskHelpOpen(true)}
                  onNavigate={handleNavigate}
                />
              )}

              {activePage === 'values' && (
                <Values
                  profile={profile}
                  values={values}
                  forceDemoMode={forceDemoMode}
                  onReplaceValues={async (entries) => {
                    await db.replaceAllValues(entries);
                    setValues(await db.getValues());
                  }}
                />
              )}

              {activePage === 'checkin' && (
                <DailyCheckinPage
                  profile={profile}
                  values={values}
                  cards={cards}
                  checkins={checkins}
                  activities={activities}
                  forceDemoMode={forceDemoMode}
                  onSaveCheckin={async (c) => {
                    await db.saveCheckin(c);
                    const [all, status] = await Promise.all([
                      db.getCheckins(),
                      db.getCheckinStatus(),
                    ]);
                    setCheckins(all);
                    setCheckinStatus({
                      doneToday: status.doneToday,
                      streakDays: status.streakDays,
                      totalCompleted: status.totalCompleted,
                    });
                    if (profile?.analysisEnabled !== false) {
                      void runInsightsPipeline(sessions, emotionEntries, cooldowns, all, false);
                    }
                  }}
                  onSaveActivity={async (a) => {
                    await db.saveActivity(a);
                    setActivities(await db.getActivities());
                  }}
                  onPrepareToSpeak={(sentence) => openPrepareToSpeak({ topicText: sentence })}
                />
              )}

              {activePage === 'cards' && (
                <Cards
                  cards={cards}
                  profile={profile}
                  forceDemoMode={forceDemoMode}
                  onSaveCard={async (card) => {
                    await db.saveCard(card);
                    setCards(await db.getCards());
                  }}
                  onDeleteCard={async (id) => {
                    await db.deleteCard(id);
                    setCards(await db.getCards());
                  }}
                />
              )}

              {activePage === 'summary' && (
                <Summary
                  profile={profile}
                  checkins={checkins}
                  emotionEntries={emotionEntries}
                  speechPreps={speechPreps}
                  goals={goals}
                  values={values}
                  sessions={sessions}
                  insights={insights}
                  cooldowns={cooldowns}
                  summaries={summaries}
                  onSaveSummary={async (summary) => {
                    await db.saveSummary(summary);
                    setSummaries(await db.getSummaries());
                  }}
                  onDeleteSummary={async (id) => {
                    await db.deleteSummary(id);
                    setSummaries(await db.getSummaries());
                  }}
                />
              )}

              {activePage === 'care' && (
                <CareCircle
                  profile={profile}
                  contacts={contacts}
                  sharedPackets={sharedPackets}
                  counsellorNotes={counsellorNotes}
                  summaries={summaries}
                  checkins={checkins}
                  emotionEntries={emotionEntries}
                  values={values}
                  goals={goals}
                  speechPreps={speechPreps}
                  sessions={sessions}
                  insights={insights}
                  onAcceptConsent={handleAcceptCareCircleConsent}
                  onToggleProfessionalAccess={handleToggleProfessionalAccess}
                  onSaveContact={async (contact) => {
                    await db.saveCareContact(contact);
                    setContacts(await db.getCareCircle());
                  }}
                  onDeleteContact={async (id) => {
                    await db.deleteCareContact(id);
                    setContacts(await db.getCareCircle());
                  }}
                  onLogSharedPacket={async (pkt) => {
                    await db.saveSharedPacket(pkt);
                    setSharedPackets(await db.getSharedPackets());
                  }}
                  onDeleteSharedPacket={async (id) => {
                    await db.deleteSharedPacket(id);
                    setSharedPackets(await db.getSharedPackets());
                  }}
                  onOpenProDemo={() => handleNavigate('pro-demo')}
                />
              )}

              {activePage === 'pro-demo' && (
                <ProfessionalViewDemo
                  profile={profile}
                  checkins={checkins}
                  sharedPackets={sharedPackets}
                  emotionEntries={emotionEntries}
                  values={values}
                  goals={goals}
                  speechPreps={speechPreps}
                  counsellorNotes={counsellorNotes}
                  onSaveCounsellorNote={async (n) => {
                    await db.saveCounsellorNote(n);
                    setCounsellorNotes(await db.getCounsellorNotes());
                  }}
                  onDeleteCounsellorNote={async (id) => {
                    await db.deleteCounsellorNote(id);
                    setCounsellorNotes(await db.getCounsellorNotes());
                  }}
                  onRevokeAccess={() => handleToggleProfessionalAccess(false)}
                  onLoadSparkxDemo={handleLoadSparkxDemo}
                />
              )}

              {activePage === 'profile' && (
                <Profile
                  profile={profile}
                  contacts={contacts}
                  uploadedDocs={uploadedDocs}
                  onSaveProfile={handleSaveProfile}
                  onSaveKBDoc={async (doc) => {
                    await db.saveKBDocument(doc);
                    setUploadedDocs(await db.getUploadedKBDocuments());
                  }}
                  onDeleteKBDoc={async (id) => {
                    await db.deleteKBDocument(id);
                    setUploadedDocs(await db.getUploadedKBDocuments());
                  }}
                  onDeleteAllData={handleDeleteAllData}
                  onLoadSparkxDemo={handleLoadSparkxDemo}
                  onResetDemoData={handleResetDemoData}
                />
              )}
            </>
          )}
        </div>
      </main>

      <AskForHelpModal
        isOpen={askHelpOpen}
        contacts={contacts}
        defaultContactId={profile?.trustedContactId}
        displayName={profile?.displayName}
        onClose={() => setAskHelpOpen(false)}
        onGoToCareCircle={() => handleNavigate('care')}
      />
    </div>
  );
}
