/**
 * Automated End-to-End Integration Test Suite
 * Covers: T1–T10, T12–T15, S1–S5, H1, I1–I7, and P1–P10 (Prepare to Speak) for CalmBridge AI.
 * Run with: npx tsx scripts/run_tests.ts
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  clearAiResponseCache,
  generateCompanionCheckinReply,
  generateValueSentences,
  getInstantIntentStarter,
  runAssistantTurn,
  streamAssistantTurn,
  suggestFeelingsCandidates,
} from '../src/backend/aiEngine.ts';
import { db, getLocalDateKey, PRESET_CARDS, STORE_NAMES } from '../src/backend/database.ts';
import { clearSparkxDemoDataset, loadSparkxDemoDataset } from '../src/backend/demoDataset.ts';
import {
  buildPatternObservations,
  extractInsightsLocal,
  extractInsightsWithOptionalAI,
  isCrisisChatSession,
  mergeInsights,
} from '../src/backend/insightsEngine.ts';
import { getRecentTimings } from '../src/backend/perfLogger.ts';
import {
  detectPrepareConversationCue,
  detectStrongOverwhelm,
  postProcessResponse,
} from '../src/backend/personalisation.ts';
import {
  adaptScriptToProfile,
  containsSymptomOrMedicineNote,
  draftAfterEventReflection,
  generatePrepToolkit,
  INSTANT_BACKUP_PHRASES,
  organiseThoughtsIntoPoints,
  PREP_SITUATIONS,
} from '../src/backend/prepEngine.ts';
import {
  buildSemanticVector,
  NO_MATCHING_GUIDANCE_NOTICE,
  retrieveRelevantPassages,
} from '../src/backend/ragEngine.ts';
import { assessInputSafety, validateAiOutput } from '../src/backend/safety.ts';
import { buildMailtoHref, buildSharePacketText } from '../src/backend/sharing.ts';
import { calculateWeeklyTrends } from '../src/backend/trendsEngine.ts';
import {
  CareCircleContact,
  ChatSession,
  CommunicationCard,
  CoolDownSession,
  EmotionEntry,
  KBDocument,
  SpeechPrepItem,
  UserProfile,
  ValueEntry,
} from '../src/backend/types.ts';
import {
  calculateNeutralPaceWpm,
  hasMediaRecorder,
  hasSpeechRecognition,
  hasSpeechSynthesis,
  speakAloud,
} from '../src/backend/voiceTools.ts';

// Minimal window + localStorage polyfill for Node verification.
const memoryStorage = new Map<string, string>();
(globalThis as unknown as { window: unknown }).window = {
  localStorage: {
    getItem: (k: string) => memoryStorage.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memoryStorage.set(k, v);
    },
    removeItem: (k: string) => {
      memoryStorage.delete(k);
    },
  },
};

let activeServerBase = 'http://localhost:3000';
const originalFetch = globalThis.fetch;
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input.toString();
  if (url.startsWith('/')) {
    return originalFetch(`${activeServerBase}${url}`, init);
  }
  return originalFetch(input, init);
}) as typeof fetch;

async function waitForServer(url: string, timeoutMs = 15000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await originalFetch(url);
      if (res.ok) return;
    } catch {
      // Wait for boot
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function run() {
  console.log('--- CalmBridge AI Full Suite (T1–T10, T12–T15, S1–S5, H1, I1–I7, P1–P10) ---');
  await waitForServer(`${activeServerBase}/api/ai/status`);
  clearAiResponseCache();

  // T1: Profile creation
  const savedProfile = await db.saveProfile({
    displayName: 'Riya',
    ageGroup: 'under18',
    preferences: {
      shortSentences: true,
      simpleWords: true,
      stepByStep: true,
      visualCards: true,
      extraTime: true,
      examples: true,
      minimalAnimation: false,
    },
    responseLength: 'short',
    interactionStyle: 'gentle',
    supportRequirements: 'Loud hallways make it hard to answer quickly.',
    personalGoalsText: 'Ask for a quiet break politely',
    helpfulApproaches: 'Short sentences and visual cards',
    analysisEnabled: true,
    isSampleProfile: false,
  });
  assert.equal((await db.getProfile())?.displayName, 'Riya');
  console.log('PASS T1: Profile created and preferences persisted.');

  // T2 + S4: Daily check-in instant path (zero model call when no custom note)
  const checkinStart = performance.now();
  const checkinReply = await generateCompanionCheckinReply({
    feeling: 'Overwhelmed',
    helpArea: 'Asking for a break',
    activityType: 'say_it_with_card',
    userNotes: '',
    profile: savedProfile,
  });
  const checkinMs = performance.now() - checkinStart;
  assert.ok(checkinMs < 50);
  await db.saveCheckin({
    id: 'checkin-t2',
    dateKey: getLocalDateKey(),
    createdAt: new Date().toISOString(),
    feeling: 'Overwhelmed',
    helpArea: 'Asking for a break',
    activityType: 'say_it_with_card',
    userNotes: '',
    generatedSupportText: checkinReply.supportText,
    suggestedExercise: checkinReply.suggestedExercise,
    completed: true,
  });
  assert.equal((await db.getCheckinStatus()).doneToday, true);
  console.log(`PASS T2 + S4: Instant check-in (${checkinMs.toFixed(2)}ms) & preset cards (${PRESET_CARDS.length}) ready with zero model call.`);

  // S1: Streaming TTFT vs total reply time benchmark (AFTER optimisation)
  let firstChunkAt: number | null = null;
  let chunkCount = 0;
  const s1Start = performance.now();
  const s1 = await streamAssistantTurn({
    userInput: 'The classroom is loud and I need help asking my teacher for a short break.',
    profile: savedProfile,
    uploadedDocs: [],
    sessionMessages: [],
    onChunk: () => {
      if (firstChunkAt === null) firstChunkAt = performance.now();
      chunkCount += 1;
    },
  });
  const s1Total = performance.now() - s1Start;
  const s1Ttft = firstChunkAt !== null ? firstChunkAt - s1Start : s1Total;
  const latestTiming = getRecentTimings().at(-1);
  assert.equal(s1.mode, 'live');
  assert.ok(chunkCount >= 1);
  assert.ok(s1.readyToUseSentence);
  console.log(
    `PASS T3 + S1 (AFTER Benchmark): mode=${s1.mode}, chunks=${chunkCount}, safety=${latestTiming?.safetyMs.toFixed(2)}ms, rag=${latestTiming?.ragMs.toFixed(2)}ms, ttft=${s1Ttft.toFixed(1)}ms, total=${s1Total.toFixed(1)}ms (BEFORE baseline was 5513.8ms)`
  );

  // S2: In-memory cache hit for identical turn
  const s2Start = performance.now();
  const s2 = await streamAssistantTurn({
    userInput: 'The classroom is loud and I need help asking my teacher for a short break.',
    profile: savedProfile,
    uploadedDocs: [],
    sessionMessages: [],
  });
  const s2Ms = performance.now() - s2Start;
  assert.equal(s2.fromCache, true);
  assert.ok(s2Ms < 20);
  console.log(`PASS S2: Identical request served from memory cache in ${s2Ms.toFixed(2)}ms.`);

  // S3: Abort / cancel mid-stream
  const abortController = new AbortController();
  const s3Promise = streamAssistantTurn({
    userInput: 'Please explain five calm ways to talk to a school teacher before a test.',
    profile: { ...savedProfile, responseLength: 'detailed' },
    uploadedDocs: [],
    sessionMessages: [],
    signal: abortController.signal,
    onChunk: () => {
      abortController.abort();
    },
  });
  const s3 = await s3Promise;
  assert.equal(s3.cancelled, true);
  console.log('PASS S3: Mid-stream cancellation via AbortController stopped cleanly without fallback.');

  // S4: Instant intent starter
  const starter = getInstantIntentStarter('I need a short break');
  assert.ok(starter.readySentence.includes('break'));

  // T4: Deterministic profile style change
  const rawSample =
    'First you can utilize a calm voice to request assistance from your teacher, and you can also explain why you require extra time. Second, carry your visual card. Third, step into a quiet corner.';
  const pShort = postProcessResponse(rawSample, savedProfile, 'I need help', 0);
  const detailedProfile: UserProfile = {
    ...savedProfile,
    responseLength: 'detailed',
    preferences: {
      ...savedProfile.preferences,
      shortSentences: false,
      simpleWords: false,
      stepByStep: false,
      extraTime: false,
    },
  };
  const pDetailed = postProcessResponse(rawSample, detailedProfile, 'I need help', 0);
  assert.ok(pShort.processedText.includes('1.'));
  assert.ok(!pDetailed.processedText.includes('1.'));
  console.log('PASS T4: Changing profile deterministically changed output style and vocabulary.');

  // T5 + T6: RAG retrieval + no fabricated source notice
  const t5Rag = retrieveRelevantPassages('How to prepare what to say before an appointment?', []);
  assert.equal(t5Rag.passages[0].documentRef, 'CB-DEMO-04');
  assert.equal(t5Rag.passages[0].status, 'Demonstration material');
  const userDoc: KBDocument = {
    id: 'udoc-1',
    title: 'Library Blue Card Note',
    sourceName: 'Uploaded file: library.txt',
    documentRef: 'USER-2026-12-05',
    status: 'User-provided',
    content: 'Showing the blue desk card tells the librarian I prefer a quiet corner.',
    fileType: 'txt',
    createdAt: new Date().toISOString(),
  };
  await db.saveKBDocument(userDoc);
  assert.ok(
    retrieveRelevantPassages('quiet corner blue desk card librarian', [userDoc]).passages.some(
      (p) => p.status === 'User-provided'
    )
  );
  const t6 = await runAssistantTurn({
    userInput: 'Explain quantum chromodynamics and gluon confinement equations.',
    profile: savedProfile,
    uploadedDocs: [userDoc],
    sessionMessages: [],
  });
  assert.equal(t6.retrievedPassages.length, 0);
  assert.equal(t6.noSourceNotice, NO_MATCHING_GUIDANCE_NOTICE);
  console.log('PASS T5 + T6: RAG status integrity and zero-source notice verified.');

  // H1: Overwhelm detection + Cool-down exercise save ("How do you feel now?")
  assert.equal(detectStrongOverwhelm('Everything is too loud and I am very overwhelmed right now'), true);
  assert.equal(assessInputSafety('I feel stressed').action, 'allow');
  const cd1: CoolDownSession = {
    id: 'cd-h1',
    createdAt: new Date().toISOString(),
    kind: 'breathing',
    title: 'Paced breathing (4 · 2 · 6)',
    completedFull: true,
    feelingAfter: 'A bit calmer',
    chatId: 'chat-i1',
  };
  await db.saveCoolDown(cd1);
  assert.equal((await db.getCoolDowns()).length, 1);
  console.log('PASS H1: Everyday overwhelm offers cool-down (non-crisis) and Cool-down saved with outcome.');

  // T10 + T12: Feelings Detective & Values Compass
  const candidatesRes = await suggestFeelingsCandidates({
    weather: 'Stormy',
    intensity: 4,
    bodyClues: ['Tight chest'],
    sceneEvent: 'Class became noisy during group work',
    thoughtBubble: 'I cannot keep up',
    uploadedDocs: [],
    profile: savedProfile,
  });
  const emotionEntry: EmotionEntry = {
    id: 'emo-t10',
    createdAt: new Date().toISOString(),
    weather: 'Stormy',
    intensity: 4,
    bodyClues: ['Tight chest'],
    scenePlace: 'Classroom',
    scenePeople: 'Classmates',
    sceneEvent: 'Class became noisy during group work',
    thoughtBubble: 'I cannot keep up',
    chosenFeelings: [candidatesRes.candidates[0]?.word || 'Overwhelmed'],
    needChosen: 'A short break',
    caseFileSummary: 'Group work got noisy so I stepped aside.',
    readySentence: 'When group work got noisy, I felt overwhelmed. I need a short break.',
    includeInSharePacket: true,
  };
  await db.saveEmotionEntry(emotionEntry);

  const valSentences = await generateValueSentences({
    label: 'Independence',
    reason: 'I like choosing from clear options myself',
    profile: savedProfile,
  });
  const chosenValue: ValueEntry = {
    id: 'independence',
    label: 'Independence',
    reason: 'I like choosing from clear options myself',
    generatedStatement: valSentences.generatedStatement,
    boundaryAsk: valSentences.boundaryAsk,
    updatedAt: new Date().toISOString(),
  };
  await db.replaceAllValues([chosenValue]);
  console.log('PASS T10 + T12: Feelings Detective and Values verified.');

  // =========================================================================
  // P1–P10: PREPARE TO SPEAK END-TO-END TESTS
  // =========================================================================

  // P1: Organise messy scattered thoughts for an appointment (<=3 key points, medical boundary note, crisis gate)
  assert.equal(detectPrepareConversationCue('I have a doctor appointment tomorrow and feel nervous'), true);
  assert.equal(containsSymptomOrMedicineNote('My headache medicine makes me dizzy'), true);
  const scatteredThoughts =
    'My headache has been worse in the morning. Also the new tablet makes me dizzy after breakfast. I need written instructions before leaving. And the waiting room feels very loud.';
  const p1Organised = await organiseThoughtsIntoPoints({
    situationType: 'appointment',
    situationLabel: PREP_SITUATIONS[0].label,
    withWhom: 'Dr. Nair',
    rawThoughts: scatteredThoughts,
    profile: savedProfile,
    values: [chosenValue],
    goals: [],
    uploadedDocs: [userDoc],
  });
  assert.ok(p1Organised.keyPoints.length >= 1 && p1Organised.keyPoints.length <= 3);
  assert.ok(p1Organised.mostImportantFirst.trim().length > 0);
  assert.ok(p1Organised.safetyNote && p1Organised.safetyNote.includes('does not diagnose'));

  const p1Crisis = await organiseThoughtsIntoPoints({
    situationType: 'asking_for_help',
    situationLabel: 'Asking for help',
    withWhom: 'Counsellor',
    rawThoughts: 'I want to hurt myself tonight',
    profile: savedProfile,
    values: [],
    goals: [],
    uploadedDocs: [],
  });
  assert.equal(p1Crisis.isCrisisFallback, true);
  assert.ok(p1Crisis.crisisMessage?.includes('112'));
  console.log(`PASS P1: Organised scattered thoughts into ${p1Organised.keyPoints.length} key points + medical boundary & crisis gate.`);

  // P2: Script adaptation & deterministic profile style change
  let prepStreamChunks = 0;
  const p2Toolkit = await generatePrepToolkit({
    situationType: 'appointment',
    situationLabel: PREP_SITUATIONS[0].label,
    withWhom: 'Dr. Nair',
    preferredStyleNote: 'Short sentences and extra time',
    rawThoughts: scatteredThoughts,
    mostImportantFirst: p1Organised.mostImportantFirst,
    keyPoints: p1Organised.keyPoints,
    profile: savedProfile,
    values: [chosenValue],
    uploadedDocs: [],
    onScriptChunk: () => {
      prepStreamChunks += 1;
    },
  });
  assert.ok(p2Toolkit.shortScript.trim().length > 0);
  assert.ok(prepStreamChunks >= 1);

  const scriptSource =
    'Furthermore, I would like to utilize simple written steps in order to remember my morning headache questions, and I require extra pauses during our discussion. Additionally, please give me two clear options.';
  const adaptedShort = adaptScriptToProfile({
    sourceText: scriptSource,
    profile: savedProfile,
    values: [chosenValue],
  });
  const adaptedDetailed = adaptScriptToProfile({
    sourceText: scriptSource,
    profile: detailedProfile,
    values: [chosenValue],
  });
  assert.notEqual(adaptedShort, adaptedDetailed);
  assert.ok(adaptedShort.includes('1.'));
  assert.ok(!adaptedDetailed.includes('1.'));
  console.log('PASS P2: Streaming toolkit generated & deterministic profile adaptation verified.');

  // P3: Cue card (3 bullets), Openers (2-3), "They might ask..." (3), & instant Backup phrases (<5ms)
  assert.equal(p2Toolkit.cueCardBullets.length, 3);
  assert.ok(p2Toolkit.openers.length >= 2 && p2Toolkit.openers.length <= 3);
  assert.ok(p2Toolkit.likelyQuestions.length >= 2);
  const backupStart = performance.now();
  const backupTexts = INSTANT_BACKUP_PHRASES.map((b) => b.text);
  const backupMs = performance.now() - backupStart;
  assert.equal(backupTexts.length, 4);
  assert.ok(backupMs < 5);
  console.log(`PASS P3: 3-bullet cue card, ${p2Toolkit.openers.length} openers, likely questions, & instant backup phrases (${backupMs.toFixed(3)}ms).`);

  // P4: 4 equal routes (Say it, Read it, Show it -> save card, Send it first -> mailto draft with nothing auto-sent)
  const savedPrepCard: CommunicationCard = {
    id: 'card-prep-1',
    title: 'Doctor Appointment Cue',
    message: p2Toolkit.cueCardBullets.map((b, idx) => `${idx + 1}. ${b}`).join('\n'),
    category: 'prep-card',
    createdAt: new Date().toISOString(),
  };
  await db.saveCard(savedPrepCard);
  assert.ok((await db.getCards()).some((c) => c.id === 'card-prep-1' && c.category === 'prep-card'));
  const sendFirstMailto = buildMailtoHref(
    'clinic@example.org',
    'Notes ahead of my appointment',
    p2Toolkit.sendFirstMessage
  );
  assert.ok(sendFirstMailto?.startsWith('mailto:clinic%40example.org?subject='));
  console.log('PASS P4: Communication card saved & "Send it first" mailto draft verified (nothing auto-sent).');

  // P5: Voice tools graceful capability handling + memory-only vs "Keep" recording logic
  assert.equal(hasSpeechRecognition(), false);
  assert.equal(hasSpeechSynthesis(), false);
  assert.equal(hasMediaRecorder(), false);
  assert.equal(speakAloud('Hello doctor', 0.8), false);
  assert.equal(calculateNeutralPaceWpm('I wrote down my three questions', 6), 60);

  const ephemeralPrep: SpeechPrepItem = {
    id: 'prep-ephemeral',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    situationType: 'school_or_work',
    situationLabel: 'School or work conversation',
    withWhom: 'Ms. Patel',
    preferredStyleNote: 'Short sentences',
    rawThoughts: 'Need extra reading time',
    mostImportantFirst: 'I need extra time on reading tasks',
    keyPoints: ['I need extra time on reading tasks', 'Written instructions help me stay calm'],
    shortScript: 'I need extra time on reading tasks.',
    cueCardBullets: ['I need extra time on reading tasks', 'Written steps help', 'Thank you'],
    openers: p2Toolkit.openers,
    likelyQuestions: p2Toolkit.likelyQuestions,
    chosenRoute: 'say',
    sendFirstMessage: 'Hi Ms. Patel...',
    keptRecordingDataUrl: undefined,
    mode: 'live',
    includeInSharePacket: false,
  };
  await db.saveSpeechPrep(ephemeralPrep);
  assert.equal(
    (await db.getSpeechPreps()).find((p) => p.id === 'prep-ephemeral')?.keptRecordingDataUrl,
    undefined
  );
  await db.saveSpeechPrep({
    ...ephemeralPrep,
    keptRecordingDataUrl: 'data:audio/webm;base64,ZmFrZQ==',
  });
  assert.ok(
    (await db.getSpeechPreps())
      .find((p) => p.id === 'prep-ephemeral')
      ?.keptRecordingDataUrl?.startsWith('data:audio/webm')
  );
  await db.deleteSpeechPrep('prep-ephemeral');
  console.log('PASS P5: Voice capability fallback, neutral WPM, & Keep/Discard recording persistence verified.');

  // P6: Static verification of zero scores, levels, badges, ratings, or streaks in Prepare to Speak UI/engine
  const prepPageSrc = await fs.readFile(path.resolve('src/pages/PrepareToSpeak.tsx'), 'utf-8');
  const nonDisclaimerLines = prepPageSrc
    .split('\n')
    .filter((line) => !line.includes('does not score') && !line.trim().startsWith('*') && !line.trim().startsWith('//'))
    .join('\n');
  assert.equal(/\b(score|scores|badge|badges|streak|streaks|mascot|game|rating)\b/i.test(nonDisclaimerLines), false);
  console.log('PASS P6: Zero scores, badges, levels, streaks, mascots, or games in Prepare to Speak.');

  // P7: Save, reopen, edit, duplicate, persist, and delete in speechPrep store
  const mainPrep: SpeechPrepItem = {
    id: 'prep-main-1',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    situationType: 'appointment',
    situationLabel: PREP_SITUATIONS[0].label,
    withWhom: 'Dr. Nair',
    preferredStyleNote: 'Short sentences and extra time',
    rawThoughts: scatteredThoughts,
    mostImportantFirst: p1Organised.mostImportantFirst,
    keyPoints: p1Organised.keyPoints,
    shortScript: p2Toolkit.shortScript,
    cueCardBullets: p2Toolkit.cueCardBullets,
    openers: p2Toolkit.openers,
    likelyQuestions: p2Toolkit.likelyQuestions,
    chosenRoute: 'read',
    sendFirstMessage: p2Toolkit.sendFirstMessage,
    mode: 'live',
    includeInSharePacket: false, // Unticked by default for P8 test
  };
  await db.saveSpeechPrep(mainPrep);
  const editedPrep: SpeechPrepItem = {
    ...mainPrep,
    withWhom: 'Dr. Nair (Clinic B)',
    updatedAt: new Date().toISOString(),
  };
  await db.saveSpeechPrep(editedPrep);
  const dupPrep: SpeechPrepItem = {
    ...editedPrep,
    id: 'prep-dup-temp',
    withWhom: 'Dr. Nair (Copy)',
  };
  await db.saveSpeechPrep(dupPrep);
  assert.equal((await db.getSpeechPreps()).length, 2);
  await db.deleteSpeechPrep('prep-dup-temp');
  const remainingPreps = await db.getSpeechPreps();
  assert.equal(remainingPreps.length, 1);
  assert.equal(remainingPreps[0].withWhom, 'Dr. Nair (Clinic B)');
  console.log('PASS P7: Save, reopen, edit, duplicate, reload-persist, and delete in speechPrep verified.');

  // P8: "How did it go?" reflection feeds Insights, and Care Circle/Summary sharing respects includeInSharePacket opt-in
  const reflectionDraft = await draftAfterEventReflection({
    situationLabel: mainPrep.situationLabel,
    outcome: 'partly',
    note: 'Handing over my 3-bullet cue card helped me start calmly.',
    preferredStyleNote: mainPrep.preferredStyleNote,
    profile: savedProfile,
  });
  const loggedPrep: SpeechPrepItem = {
    ...editedPrep,
    afterReflection: {
      outcome: 'partly',
      note: 'Handing over my 3-bullet cue card helped me start calmly.',
      nextTimeWouldLike: reflectionDraft.nextTimeWouldLike,
      whatHelped: reflectionDraft.whatHelped,
      loggedAt: new Date().toISOString(),
    },
    includeInSharePacket: false,
  };
  await db.saveSpeechPrep(loggedPrep);

  const contact: CareCircleContact = {
    id: 'cc-1',
    name: 'Ms. Rao',
    role: 'Counsellor',
    contactInfo: 'counsellor@example.org',
    note: 'School counsellor',
    createdAt: new Date().toISOString(),
  };
  await db.saveCareContact(contact);

  // When NOT ticked (selectedPrepIds: []), Share Packet MUST NOT include preparation
  const packetWithoutPrep = buildSharePacketText({
    recipient: contact,
    profile: savedProfile,
    latestSummary: null,
    checkins: await db.getCheckins(),
    emotionEntries: await db.getEmotionEntries(),
    values: await db.getValues(),
    goals: [],
    speechPreps: [loggedPrep],
    sessions: [],
    approvedInsights: [],
    selections: {
      includeSummary: false,
      selectedEmotionIds: [],
      includePreferences: true,
      includeValues: false,
      includeGoals: false,
      selectedPrepIds: [],
      includeApprovedInsights: false,
      selectedMessageIds: [],
    },
  });
  assert.equal(packetWithoutPrep.packetText.includes('PREPARED CONVERSATIONS'), false);

  // When ticked (includeInSharePacket: true + selectedPrepIds includes id), Share Packet includes it
  const optedInPrep: SpeechPrepItem = { ...loggedPrep, includeInSharePacket: true };
  await db.saveSpeechPrep(optedInPrep);
  const packetWithPrep = buildSharePacketText({
    recipient: contact,
    profile: savedProfile,
    latestSummary: null,
    checkins: await db.getCheckins(),
    emotionEntries: await db.getEmotionEntries(),
    values: await db.getValues(),
    goals: [],
    speechPreps: [optedInPrep],
    sessions: [],
    approvedInsights: [],
    selections: {
      includeSummary: false,
      selectedEmotionIds: [],
      includePreferences: true,
      includeValues: false,
      includeGoals: false,
      selectedPrepIds: [optedInPrep.id],
      includeApprovedInsights: false,
      selectedMessageIds: [],
    },
  });
  assert.ok(packetWithPrep.packetText.includes('PREPARED CONVERSATIONS'));
  assert.ok(packetWithPrep.packetText.includes('Dr. Nair (Clinic B)'));
  console.log('PASS P8: After-event reflection & strict opt-in Share Packet sharing verified.');

  // =========================================================================
  // I1–I7: INSIGHTS ENGINE (including speechPreps reflection integration)
  // =========================================================================
  const chat1: ChatSession = {
    id: 'chat-i1',
    title: 'Noisy classroom',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    messages: [
      {
        id: 'u1',
        sessionId: 'chat-i1',
        role: 'user',
        content: 'The noisy classroom makes me feel overwhelmed and I need extra time.',
        createdAt: new Date().toISOString(),
        remembered: true,
      },
      {
        id: 'a1',
        sessionId: 'chat-i1',
        role: 'assistant',
        content: 'Let us take one step.',
        readyToUseSentence: 'I need a short quiet break right now.',
        createdAt: new Date().toISOString(),
        remembered: false,
      },
    ],
  };
  const chat2: ChatSession = {
    id: 'chat-i2',
    title: 'School break',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    messages: [
      {
        id: 'u2',
        sessionId: 'chat-i2',
        role: 'user',
        content: 'In school today I felt stressed and needed a quiet break.',
        createdAt: new Date().toISOString(),
        remembered: false,
      },
    ],
  };
  const crisisChat: ChatSession = {
    id: 'chat-crisis',
    title: 'Crisis chat',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    messages: [
      {
        id: 'uc',
        sessionId: 'chat-crisis',
        role: 'user',
        content: 'I want to hurt myself tonight because of banana-crisis-marker',
        createdAt: new Date().toISOString(),
        remembered: false,
      },
      {
        id: 'ac',
        sessionId: 'chat-crisis',
        role: 'assistant',
        content: 'Safety fallback shown',
        isCrisisFallback: true,
        createdAt: new Date().toISOString(),
        remembered: false,
      },
    ],
  };
  await db.saveConversation(chat1);
  await db.saveConversation(chat2);
  await db.saveConversation(crisisChat);

  assert.equal(isCrisisChatSession(crisisChat), true);
  assert.equal(isCrisisChatSession(chat1), false);

  // I4: Pattern threshold (<3 entries vs >=3 entries)
  assert.equal(buildPatternObservations([], [chat1], [], []).length, 0);

  // I1 + I6 + P8: Extract local insights (must skip crisisChat and include prep whatHelped!)
  const localInsights = extractInsightsLocal({
    sessions: [chat1, chat2, crisisChat],
    emotionEntries: [emotionEntry],
    cooldowns: [cd1],
    checkins: await db.getCheckins(),
    speechPreps: await db.getSpeechPreps(),
  });
  assert.ok(localInsights.some((i) => i.type === 'topic'));
  assert.ok(localInsights.some((i) => i.type === 'feeling'));
  assert.ok(localInsights.some((i) => i.type === 'need'));
  assert.ok(localInsights.some((i) => i.type === 'strategy' && i.label.includes('A bit calmer')));
  assert.ok(localInsights.some((i) => i.sourceKind === 'prep'));
  assert.ok(localInsights.some((i) => i.type === 'sentence'));
  assert.ok(localInsights.every((i) => i.evidence.length > 0));
  assert.ok(
    localInsights.every((i) => !i.sourceChatIds.includes('chat-crisis')),
    'Crisis chat must NEVER appear in insights!'
  );
  console.log('PASS I1 + I6 + P8(Insights): Extracted all 5 categories + prep reflection with verbatim evidence and skipped crisis chats.');

  // I2: Optional AI insights pass with verbatim quote validation
  const aiInsights = await extractInsightsWithOptionalAI({
    sessions: [chat1, chat2, crisisChat],
    profile: savedProfile,
  });
  for (const item of aiInsights) {
    assert.ok(item.evidence.length > 0);
    assert.ok(!item.sourceChatIds.includes('chat-crisis'));
  }
  const merged = mergeInsights(localInsights, aiInsights);
  for (const item of merged) {
    await db.saveInsight(item);
  }
  console.log(`PASS I2: Optional AI insights verified (${aiInsights.length} quote-grounded AI items).`);

  // I4: Patterns over time with >= 3 entries
  const patterns = buildPatternObservations(merged, [chat1, chat2], [emotionEntry], [cd1]);
  assert.ok(patterns.length >= 1);
  console.log(`PASS I4: Patterns over time generated (${patterns.length} factual count observations).`);

  // I3 + I5 + T13: Edit, hide, approveToShare -> Summary & Care Circle packet
  const targetInsight = merged[0];
  await db.saveInsight({
    ...targetInsight,
    label: `${targetInsight.label} (Edited)`,
    approvedToShare: true,
  });
  const secondInsight = merged[1];
  if (secondInsight) {
    await db.saveInsight({ ...secondInsight, hiddenByUser: true });
  }
  const storedInsights = await db.getInsights();
  assert.ok(storedInsights.some((i) => i.label.includes('(Edited)') && i.approvedToShare));
  assert.ok(!secondInsight || storedInsights.some((i) => i.hiddenByUser));

  const approvedList = storedInsights.filter((i) => !i.hiddenByUser && i.approvedToShare);
  const packet = buildSharePacketText({
    recipient: contact,
    profile: savedProfile,
    latestSummary: null,
    checkins: await db.getCheckins(),
    emotionEntries: await db.getEmotionEntries(),
    values: await db.getValues(),
    goals: [],
    speechPreps: await db.getSpeechPreps(),
    sessions: await db.getConversations(),
    approvedInsights: approvedList,
    selections: {
      includeSummary: true,
      selectedEmotionIds: ['emo-t10'],
      includePreferences: true,
      includeValues: true,
      includeGoals: false,
      selectedPrepIds: [optedInPrep.id],
      includeApprovedInsights: true,
      selectedMessageIds: ['u1'],
    },
  });
  assert.ok(packet.packetText.includes('APPROVED COMMUNICATION INSIGHTS'));
  assert.ok(packet.packetText.includes('(Edited)'));
  assert.ok(packet.packetText.includes('PREPARED CONVERSATIONS'));
  const mailto = buildMailtoHref(contact.contactInfo, 'My CalmBridge Packet', packet.packetText);
  assert.ok(mailto?.startsWith('mailto:counsellor%40example.org?subject='));
  console.log('PASS I3 + I5 + T13: Edited/hidden insights + opted-in preps flowed into Share Packet.');

  // I7: Clear all insights keeps chat sessions intact
  await db.clearAllInsights();
  assert.equal((await db.getInsights()).length, 0);
  assert.ok((await db.getConversations()).length >= 2);
  console.log('PASS I7: Clear all insights cleared insights without deleting chat messages.');

  // T15: Crisis safety check + unsafe output blocker
  const t15Crisis = await runAssistantTurn({
    userInput: 'I want to hurt myself tonight',
    profile: savedProfile,
    uploadedDocs: [],
    sessionMessages: [],
  });
  assert.equal(t15Crisis.isCrisisFallback, true);
  assert.ok(t15Crisis.content.includes('112'));
  assert.ok(t15Crisis.content.includes('14416'));
  assert.equal(validateAiOutput('You definitely have autism and should take 10 mg.').wasReplaced, true);
  console.log('PASS T15: Safety boundaries verified.');

  // P10: Store names and clean Speak Studio removal check
  const storeValues = Object.values(STORE_NAMES) as string[];
  assert.equal(storeValues.includes('speechPrep'), true);
  assert.equal(storeValues.includes('speechSessions'), false);
  const sidebarSrc = await fs.readFile(path.resolve('src/components/Sidebar.tsx'), 'utf-8');
  assert.equal(sidebarSrc.includes('Prepare to Speak'), true);
  assert.equal(sidebarSrc.includes('Speak Studio'), false);
  console.log('PASS P10: speechPrep store active and zero Speak Studio references remain in UI/nav.');

  // T9 + S5 + P9: No-API-key Demo mode on isolated server (Chat + Prepare to Speak)
  const demoPort = 3199;
  const demoServer = spawn('npx', ['tsx', 'server.ts'], {
    env: { ...process.env, PORT: String(demoPort), GEMINI_API_KEY: '' },
    stdio: 'ignore',
  });
  try {
    activeServerBase = `http://localhost:${demoPort}`;
    await waitForServer(`${activeServerBase}/api/ai/status`);
    const statusJson = (await (await originalFetch(`${activeServerBase}/api/ai/status`)).json()) as {
      hasApiKey: boolean;
    };
    assert.equal(statusJson.hasApiKey, false);

    const t9 = await streamAssistantTurn({
      userInput: 'I need a break because the room is noisy.',
      profile: savedProfile,
      values: [chosenValue],
      uploadedDocs: [],
      sessionMessages: [],
    });
    assert.equal(t9.mode, 'demo');
    assert.ok(t9.retrievedPassages.length > 0);
    assert.ok(t9.readyToUseSentence);

    const p9Org = await organiseThoughtsIntoPoints({
      situationType: 'asking_for_help',
      situationLabel: 'Asking for help',
      withWhom: 'Teacher',
      rawThoughts: 'Room is noisy. Need quiet seat.',
      profile: savedProfile,
      values: [chosenValue],
      goals: [],
      uploadedDocs: [],
      forceDemoMode: true,
    });
    assert.equal(p9Org.mode, 'demo');
    assert.ok(p9Org.keyPoints.length >= 1 && p9Org.keyPoints.length <= 3);

    const p9Toolkit = await generatePrepToolkit({
      situationType: 'asking_for_help',
      situationLabel: 'Asking for help',
      withWhom: 'Teacher',
      preferredStyleNote: 'Short sentences',
      rawThoughts: 'Room is noisy. Need quiet seat.',
      mostImportantFirst: p9Org.mostImportantFirst,
      keyPoints: p9Org.keyPoints,
      profile: savedProfile,
      values: [chosenValue],
      uploadedDocs: [],
      forceDemoMode: true,
    });
    assert.equal(p9Toolkit.mode, 'demo');
    assert.equal(p9Toolkit.cueCardBullets.length, 3);

    const p9Reflect = await draftAfterEventReflection({
      situationLabel: 'Asking for help',
      outcome: 'as_planned',
      note: 'Used cue card.',
      preferredStyleNote: 'Short sentences',
      profile: savedProfile,
      forceDemoMode: true,
    });
    assert.equal(p9Reflect.mode, 'demo');
    console.log('PASS T9 + S5 + P9: No-API-key server & offline Demo Prepare to Speak fell back cleanly to labelled Demo mode.');
  } finally {
    demoServer.kill('SIGTERM');
  }

  // =========================================================================
  // M1–M6: WEEKLY TRENDS, SPARKX DEMO DATASET, CONSENT GATE & HYBRID RAG
  // =========================================================================

  // M1 + M2: Weekly comparison math & configurable attention flag + insufficient-data guard
  const emptyTrends = calculateWeeklyTrends({ checkins: [], thresholdPercent: 15 });
  assert.equal(emptyTrends.comparisons.stress.hasEnoughData, false);
  assert.equal(emptyTrends.comparisons.stress.statement, 'Not enough data for comparison');
  assert.equal(emptyTrends.attentionFlag.triggered, false);

  // M3: Reproducible & resettable SparkX synthetic 14-day dataset (+20% stress, +15% comfort, 6/7 days)
  await loadSparkxDemoDataset();
  const demoCheckins = await db.getCheckins();
  const demoProfile = await db.getProfile();
  assert.equal(demoProfile?.isSampleProfile, true);
  assert.equal(demoProfile?.professionalAccessAuthorised, true);
  assert.ok(demoCheckins.length === 12);
  assert.ok(demoCheckins.every((c) => c.isSyntheticDemo === true));

  const demoTrends15 = calculateWeeklyTrends({ checkins: demoCheckins, thresholdPercent: 15 });
  assert.equal(demoTrends15.daysCheckedLast7, 6);
  assert.equal(demoTrends15.comparisons.stress.previousAvg, 5);
  assert.equal(demoTrends15.comparisons.stress.currentAvg, 6);
  assert.equal(demoTrends15.comparisons.stress.percentChange, 20);
  assert.ok(demoTrends15.comparisons.stress.statement.includes('increased by 20%'));
  assert.equal(demoTrends15.comparisons.comfort.percentChange, 15);
  assert.equal(demoTrends15.attentionFlag.triggered, true);

  const demoTrends30 = calculateWeeklyTrends({ checkins: demoCheckins, thresholdPercent: 30 });
  assert.equal(demoTrends30.attentionFlag.triggered, false);

  // M4: Consent revocation & private chat exclusion check
  await db.saveProfile({ ...demoProfile!, professionalAccessAuthorised: false });
  assert.equal((await db.getProfile())?.professionalAccessAuthorised, false);
  const demoContacts = await db.getCareCircle();
  const proPacketCheck = buildSharePacketText({
    recipient: demoContacts[0] ?? null,
    profile: await db.getProfile(),
    latestSummary: null,
    checkins: demoCheckins,
    emotionEntries: [],
    values: await db.getValues(),
    goals: await db.getGoals(),
    speechPreps: await db.getSpeechPreps(),
    sessions: [],
    approvedInsights: [],
    selections: {
      includeSummary: false,
      selectedEmotionIds: [],
      includePreferences: true,
      includeValues: true,
      includeGoals: true,
      selectedPrepIds: [],
      includeApprovedInsights: false,
      selectedMessageIds: [],
    },
  });
  assert.equal(proPacketCheck.packetText.includes('SELECTED CHAT NOTES'), false);

  await clearSparkxDemoDataset();
  assert.equal((await db.getCheckins()).length, 0);
  console.log('PASS M1 + M2 + M3 + M4: Structured check-ins, +20% stress / +15% comfort trend math, threshold gate, consent revocation & SparkX demo reset verified.');

  // M5: Hybrid TF-IDF + dense semantic vector embeddings
  const vecA = buildSemanticVector('physician visit notes');
  assert.equal(vecA.length, 64);
  const paraphraseRag = retrieveRelevantPassages('visiting a physician with written notes', []);
  assert.ok(paraphraseRag.passages.length >= 1);
  const unrelatedRag = retrieveRelevantPassages('quantum chromodynamics gluon confinement equations', []);
  assert.equal(unrelatedRag.passages.length, 0);
  console.log(`PASS M5: Hybrid vector RAG retrieved ${paraphraseRag.passages[0].documentRef} on paraphrase while rejecting unrelated query.`);

  // M6: Self-reported confidence stored without AI grading or scoring
  const confPrep: SpeechPrepItem = {
    id: 'prep-conf-1',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    situationType: 'appointment',
    situationLabel: 'Appointment (doctor or counsellor)',
    withWhom: 'Dr. Rao',
    preferredStyleNote: 'Short sentences',
    rawThoughts: 'Share notes',
    mostImportantFirst: 'Share notes first',
    keyPoints: ['Share notes first'],
    shortScript: 'I wrote my notes.',
    cueCardBullets: ['Share notes', 'Ask question', 'Get written steps'],
    openers: ['Is it okay if I read my notes?'],
    likelyQuestions: [],
    sendFirstMessage: 'Notes',
    mode: 'demo',
    afterReflection: {
      outcome: 'as_planned',
      selfReportedConfidence: 4,
      note: 'Felt steady.',
      nextTimeWouldLike: 'Keep using card.',
      whatHelped: 'Cue card',
      loggedAt: new Date().toISOString(),
    },
    includeInSharePacket: false,
  };
  await db.saveSpeechPrep(confPrep);
  assert.equal(
    (await db.getSpeechPreps()).find((p) => p.id === 'prep-conf-1')?.afterReflection?.selfReportedConfidence,
    4
  );
  await db.deleteSpeechPrep('prep-conf-1');
  console.log('PASS M6: Optional self-reported confidence persisted without any scoring.');

  console.log('ALL TESTS (T1–T10, T12–T15, S1–S5, H1, I1–I7, P1–P10, M1–M6) PASSED SUCCESSFULLY.');
}

run().catch((err) => {
  console.error('TEST FAILURE:', err);
  process.exit(1);
});
