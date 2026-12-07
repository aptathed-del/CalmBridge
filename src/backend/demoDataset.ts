/**
 * SparkX National AI Challenge — Reproducible Synthetic Competition Demo Dataset.
 *
 * Guarantees:
 * - 100% synthetic data (never mixed silently with real user data; clearly tagged isSyntheticDemo).
 * - Deterministic 14-day check-ins producing:
 *     * Previous 7-day average self-reported stress = 5.0/10
 *     * Current 7-day average self-reported stress = 6.0/10 -> exact +20% increase
 *     * Previous 7-day communication comfort = 4.0/10
 *     * Current 7-day communication comfort = 4.6/10 -> exact +15% improvement
 *     * Current 7-day check-in consistency = 6/7 days
 * - Reproducible and cleanly resettable.
 */

import { db } from './database';
import {
  CareCircleContact,
  CommunicationSummary,
  DailyCheckin,
  GoalItem,
  SpeechPrepItem,
  UserProfile,
  ValueEntry,
} from './types';

function isoAndDateOffset(base: Date, offsetDays: number): { dateKey: string; createdAt: string } {
  const dt = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 10, 30, 0);
  dt.setDate(dt.getDate() + offsetDays);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return { dateKey: `${y}-${m}-${d}`, createdAt: dt.toISOString() };
}

export const SPARKX_DEMO_PROFILE: Omit<UserProfile, 'id' | 'updatedAt'> = {
  displayName: 'Aarav (SparkX Demo)',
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
  supportRequirements:
    'Fast classroom discussions and busy waiting rooms make it hard to answer quickly.',
  personalGoalsText:
    'Ask for extra time politely; Share written points before doctor appointments.',
  helpfulApproaches:
    'Short sentences, written steps, and letting me read from a 3-bullet cue card.',
  hasSeenPrivacyNotice: true,
  hasAcceptedCareCircleConsent: true,
  professionalAccessAuthorised: true,
  attentionThresholdPercent: 15,
  analysisEnabled: true,
  isSampleProfile: true,
};

export function buildSparkxSyntheticCheckins(referenceDate = new Date()): DailyCheckin[] {
  // Previous 7 days (days -13..-8): 6 days, stress avg = 5.0/10, comfort avg = 4.0/10
  const prevSpec = [
    { offset: -13, feeling: 'Calm', stress: 5, wellbeing: 6, comfort: 4, energy: 6, diff: false },
    { offset: -12, feeling: 'Tired', stress: 5, wellbeing: 6, comfort: 4, energy: 5, diff: true },
    { offset: -11, feeling: 'Calm', stress: 5, wellbeing: 7, comfort: 4, energy: 6, diff: false },
    { offset: -10, feeling: 'Unsure', stress: 5, wellbeing: 6, comfort: 4, energy: 5, diff: false },
    { offset: -9, feeling: 'Calm', stress: 5, wellbeing: 6, comfort: 4, energy: 6, diff: false },
    { offset: -8, feeling: 'Tired', stress: 5, wellbeing: 6, comfort: 4, energy: 5, diff: true },
  ];

  // Current 7 days (days -6..0, 6/7 days consistency):
  // stress avg = 6.0/10 (+20% vs 5.0), comfort avg across 5 rated days = 23/5 = 4.6/10 (+15% vs 4.0)
  const currSpec = [
    { offset: -6, feeling: 'Overwhelmed', stress: 6, wellbeing: 5, comfort: 4 as number | undefined, energy: 5, diff: true },
    { offset: -5, feeling: 'Tired', stress: 6, wellbeing: 6, comfort: 5 as number | undefined, energy: 5, diff: true },
    { offset: -4, feeling: 'Hopeful', stress: 6, wellbeing: 6, comfort: 5 as number | undefined, energy: 6, diff: false },
    { offset: -3, feeling: 'Overwhelmed', stress: 6, wellbeing: 5, comfort: 4 as number | undefined, energy: 5, diff: true },
    { offset: -1, feeling: 'Hopeful', stress: 6, wellbeing: 6, comfort: 5 as number | undefined, energy: 6, diff: false },
    { offset: 0, feeling: 'Calm', stress: 6, wellbeing: 6, comfort: undefined, energy: 6, diff: false },
  ];

  const rows: DailyCheckin[] = [];
  [...prevSpec, ...currSpec].forEach((spec, idx) => {
    const { dateKey, createdAt } = isoAndDateOffset(referenceDate, spec.offset);
    rows.push({
      id: `demo-checkin-${idx + 1}`,
      dateKey,
      createdAt,
      feeling: spec.feeling,
      helpArea: spec.diff ? 'Asking for a break' : 'Preparing for a conversation',
      activityType: 'say_it_with_card',
      userNotes: 'Synthetic competition demo check-in record.',
      generatedSupportText:
        'Demo mode: Take one step at a time. Show a short cue card if talking feels crowded.',
      suggestedExercise: 'Use a 3-bullet Cue Card in Prepare to Speak.',
      completed: true,
      stressLevel: spec.stress,
      wellbeingLevel: spec.wellbeing,
      communicationComfort: spec.comfort,
      energyLevel: spec.energy,
      hadCommunicationDifficulty: spec.diff,
      isSyntheticDemo: true,
    });
  });

  return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function loadSparkxDemoDataset(referenceDate = new Date()): Promise<void> {
  await db.deleteAllData();

  await db.saveProfile(SPARKX_DEMO_PROFILE);

  const syntheticCheckins = buildSparkxSyntheticCheckins(referenceDate);
  for (const c of syntheticCheckins) {
    await db.saveCheckin(c);
  }

  const demoValues: ValueEntry[] = [
    {
      id: 'calm',
      label: 'Calm & quiet',
      reason: 'Noise makes it hard to think quickly.',
      generatedStatement: 'I think and speak best in a calm, unhurried space.',
      boundaryAsk: 'Could we talk somewhere quieter or pause for a minute?',
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'independence',
      label: 'Independence',
      reason: 'I like choosing from clear options myself.',
      generatedStatement: 'Having two or three clear options helps me decide.',
      boundaryAsk: 'Please share clear choices with me before we decide next steps.',
      updatedAt: new Date().toISOString(),
    },
  ];
  await db.replaceAllValues(demoValues);

  const demoGoals: GoalItem[] = [
    {
      id: 'demo-goal-1',
      text: 'Bring a 3-bullet cue card to my clinic appointment',
      completed: true,
      createdAt: isoAndDateOffset(referenceDate, -5).createdAt,
      completedAt: isoAndDateOffset(referenceDate, -2).createdAt,
    },
    {
      id: 'demo-goal-2',
      text: 'Ask for written next steps before leaving appointments',
      completed: false,
      createdAt: isoAndDateOffset(referenceDate, -3).createdAt,
    },
  ];
  for (const g of demoGoals) {
    await db.saveGoal(g);
  }

  const demoPreps: SpeechPrepItem[] = [
    {
      id: 'demo-prep-1',
      createdAt: isoAndDateOffset(referenceDate, -4).createdAt,
      updatedAt: isoAndDateOffset(referenceDate, -2).createdAt,
      situationType: 'appointment',
      situationLabel: 'Appointment (doctor or counsellor)',
      withWhom: 'Dr. Ananya Nair (Synthetic Demo)',
      preferredStyleNote: 'Short sentences and extra time to reply.',
      rawThoughts:
        'Morning tiredness this week. Hard to explain symptoms fast. Need written next steps.',
      mostImportantFirst: 'I wrote down my questions so I do not rush or forget.',
      keyPoints: [
        'I wrote down my questions so I do not rush or forget.',
        'I have felt more tired before school this week.',
        'Could you write down our next steps in plain words?',
      ],
      shortScript:
        'Thank you for seeing me, Dr. Nair. I wrote down my questions so I do not forget. I have felt more tired this week. Please give me written steps before I leave.',
      cueCardBullets: [
        'Share written questions first',
        'Ask about morning tiredness',
        'Request plain written next steps',
      ],
      openers: [
        'I wrote down what I want to say. Is it okay if I read it?',
        'Short sentences and a little extra time help me most.',
      ],
      likelyQuestions: [
        {
          id: 'lq-1',
          question: '“What is the main thing bringing you in today?”',
          suggestedAnswer: 'Sharing my tiredness pattern this week and getting clear written steps.',
        },
      ],
      sendFirstMessage:
        'Hello Dr. Nair, ahead of our appointment I wrote down 3 short points so our talk goes smoothly.',
      chosenRoute: 'read',
      mode: 'demo',
      afterReflection: {
        outcome: 'as_planned',
        selfReportedConfidence: 4,
        note: 'Showing my 3-bullet cue card helped me stay calm.',
        nextTimeWouldLike: 'Next time I would like to share my pre-visit note the evening before.',
        whatHelped: 'Reading my 3-bullet cue card',
        loggedAt: isoAndDateOffset(referenceDate, -2).createdAt,
      },
      includeInSharePacket: true,
    },
  ];
  for (const p of demoPreps) {
    await db.saveSpeechPrep(p);
  }

  const demoContact: CareCircleContact = {
    id: 'demo-contact-1',
    name: 'Dr. Ananya Nair (Synthetic Demo)',
    role: 'Doctor',
    contactInfo: 'clinic-demo@example.org',
    note: 'Synthetic demo healthcare professional contact',
    createdAt: new Date().toISOString(),
  };
  await db.saveCareContact(demoContact);

  const demoSummary: CommunicationSummary = {
    id: 'demo-summary-1',
    title: 'SparkX Demo Communication Summary',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    sourceCheckinIds: [],
    sourceMessageIds: [],
    sourceEmotionIds: [],
    sections: {
      wantedToCommunicate: 'Share that busy mornings increased stress while written cue cards helped.',
      difficultSituations: 'Busy hallways and answering quick questions verbally.',
      whatHelped: 'Reading from a 3-bullet cue card and requesting written instructions.',
      communicationPreferences: 'Short sentences · Simple words · Extra time',
      myValues: 'Calm & quiet; Independence',
      myGoals: 'Bring a 3-bullet cue card; Ask for written next steps',
      importantPointsToShare: 'Ask for plain-language next steps in writing.',
    },
  };
  await db.saveSummary(demoSummary);
}

export async function clearSparkxDemoDataset(): Promise<void> {
  await db.deleteAllData();
}
