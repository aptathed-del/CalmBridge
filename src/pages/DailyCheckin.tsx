import React, { useState } from 'react';
import { CheckCircle2, Sparkles, Clock, ClipboardList } from 'lucide-react';
import { generateCompanionCheckinReply } from '../backend/aiEngine';
import { getLocalDateKey } from '../backend/database';
import { buildPersonalisationRules } from '../backend/personalisation';
import {
  ActivityKind,
  CommunicationCard,
  CompletedActivity,
  DailyCheckin,
  UserProfile,
  ValueEntry,
} from '../backend/types';

interface DailyCheckinProps {
  profile: UserProfile | null;
  values: ValueEntry[];
  cards: CommunicationCard[];
  checkins: DailyCheckin[];
  activities: CompletedActivity[];
  forceDemoMode: boolean;
  onSaveCheckin: (checkin: DailyCheckin) => Promise<void>;
  onSaveActivity: (activity: CompletedActivity) => Promise<void>;
  onPrepareToSpeak: (sentence: string) => void;
}

const FEELING_OPTIONS = [
  { id: 'Calm', label: 'Calm', hint: 'Steady and okay' },
  { id: 'Tired', label: 'Tired', hint: 'Low energy today' },
  { id: 'Overwhelmed', label: 'Overwhelmed', hint: 'Too much happening' },
  { id: 'Unsure', label: 'Unsure', hint: 'Hard to name yet' },
  { id: 'Frustrated', label: 'Frustrated', hint: 'Something feels stuck' },
  { id: 'Hopeful', label: 'Hopeful', hint: 'Ready to try' },
];

const HELP_OPTIONS = [
  'Asking for a break',
  'Explaining how I feel',
  'Asking for simpler words',
  'Sharing what helps me',
  'Preparing for a conversation',
];

const ACTIVITY_OPTIONS: Array<{
  id: ActivityKind;
  title: string;
  subtitle: string;
  startersShort: string[];
  startersFull: string[];
  wordBank: string[];
  steps: string[];
}> = [
  {
    id: 'expressing_need',
    title: '1. Expressing a need',
    subtitle: 'Put one clear request into words.',
    startersShort: ['I need ___ right now.', 'Please help me with ___.'],
    startersFull: [
      'Right now I need ___ so I can feel calmer.',
      'Could you please help me by ___?',
      'It would help me if we could ___.',
      'I am trying to stay focused, and I need ___.',
    ],
    wordBank: ['quiet space', 'five minutes', 'written steps', 'slower pace', 'a short break'],
    steps: [
      'Pick one thing you need most right now.',
      'Choose a short starter or tap a word from the word bank.',
      'Save your sentence so you can say or show it.',
    ],
  },
  {
    id: 'describing_experience',
    title: '2. Describing an experience',
    subtitle: 'Share what happened in simple parts.',
    startersShort: ['Today ___ felt hard.', 'When ___ happened, I needed ___.'],
    startersFull: [
      'Earlier today, ___ happened and it felt overwhelming.',
      'In that room, the hardest part for me was ___.',
      'When things became busy, I noticed I needed ___.',
      'What helped me afterwards was ___.',
    ],
    wordBank: ['noisy room', 'too fast', 'felt tired', 'needed time', 'writing helped'],
    steps: [
      'Name where you were or what happened.',
      'Add one word for how it felt.',
      'Add one small thing that could help next time.',
    ],
  },
  {
    id: 'communicating_preferences',
    title: '3. Communicating preferences',
    subtitle: 'Tell people what helps you communicate best.',
    startersShort: ['Short sentences help me.', 'Please give me extra time.'],
    startersFull: [
      'Short sentences and plain words help me follow better.',
      'Please give me a few extra seconds before asking the next question.',
      'Could you write down the main steps for me?',
      'I communicate better when we talk in a quieter spot.',
    ],
    wordBank: ['short sentences', 'extra time', 'written list', 'one step', 'quiet corner'],
    steps: [
      'Choose one support preference that helps you.',
      'Adjust the sentence so it feels like your voice.',
      'Save it for your Summary or Communication Cards.',
    ],
  },
  {
    id: 'say_it_with_card',
    title: '4. Say it with a card',
    subtitle: 'Pick a card and practise saying it out loud.',
    startersShort: ['I need a break.', 'I need more time.'],
    startersFull: [
      'I need a short quiet break right now.',
      'I heard you, and I need a few extra seconds to think.',
      'I do not understand yet. Could you explain simply?',
    ],
    wordBank: ['break', 'more time', 'help', 'explain simply'],
    steps: [
      'Pick one card message below.',
      'Open "Prepare to Speak" if you want to organise it for a conversation.',
      'Save the activity when done.',
    ],
  },
  {
    id: 'name_the_feeling',
    title: '5. Name the feeling',
    subtitle: 'Pick an everyday word for today’s weather.',
    startersShort: ['Today feels ___.', 'I think I feel ___.'],
    startersFull: [
      'Today my inner weather feels like ___ because ___.',
      'One everyday word that fits right now is ___.',
      'When I feel like this, ___ helps me settle.',
    ],
    wordBank: ['cloudy', 'foggy', 'steady', 'tired', 'relieved', 'hopeful'],
    steps: [
      'Notice today’s weather without judging it.',
      'Tap a feeling word that feels closest.',
      'Save your reflection.',
    ],
  },
];

export const DailyCheckinPage: React.FC<DailyCheckinProps> = ({
  profile,
  values,
  cards,
  checkins,
  activities,
  forceDemoMode,
  onSaveCheckin,
  onSaveActivity,
  onPrepareToSpeak,
}) => {
  const [feeling, setFeeling] = useState('Calm');
  const [helpArea, setHelpArea] = useState(HELP_OPTIONS[0]);
  const [activityType, setActivityType] = useState<ActivityKind>('expressing_need');
  const [userNotes, setUserNotes] = useState('');
  const [includeScales, setIncludeScales] = useState(true);
  const [stressLevel, setStressLevel] = useState(5);
  const [wellbeingLevel, setWellbeingLevel] = useState(6);
  const [communicationComfort, setCommunicationComfort] = useState(6);
  const [energyLevel, setEnergyLevel] = useState(6);
  const [hadCommunicationDifficulty, setHadCommunicationDifficulty] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [activeCheckin, setActiveCheckin] = useState<DailyCheckin | null>(null);
  const [checkinMode, setCheckinMode] = useState<'live' | 'demo'>('demo');

  const [activityDraft, setActivityDraft] = useState('');
  const [activitySavedMsg, setActivitySavedMsg] = useState<string | null>(null);

  const rules = buildPersonalisationRules(profile, values);
  const selectedActivity =
    ACTIVITY_OPTIONS.find((a) => a.id === activityType) ?? ACTIVITY_OPTIONS[0];

  const startersToShow = profile?.preferences.shortSentences
    ? selectedActivity.startersShort
    : selectedActivity.startersFull;

  const adaptationsApplied: string[] = [];
  if (profile?.preferences.shortSentences) adaptationsApplied.push('Fewer shorter starters');
  if (profile?.preferences.stepByStep) adaptationsApplied.push('Numbered step guide');
  if (profile?.preferences.visualCards) adaptationsApplied.push('Visual word bank');
  if (profile?.preferences.extraTime) adaptationsApplied.push('No timer — calm pacing');

  const handleCompleteCheckin = async () => {
    setGenerating(true);
    setActivitySavedMsg(null);

    const reply = await generateCompanionCheckinReply({
      feeling,
      helpArea,
      activityType,
      userNotes,
      profile,
      values,
      forceDemoMode,
    });

    const record: DailyCheckin = {
      id: `checkin-${Date.now()}`,
      dateKey: getLocalDateKey(),
      createdAt: new Date().toISOString(),
      feeling,
      helpArea,
      activityType,
      userNotes: userNotes.trim(),
      generatedSupportText: reply.supportText,
      suggestedExercise: reply.suggestedExercise,
      completed: true,
      ...(includeScales
        ? {
            stressLevel,
            wellbeingLevel,
            communicationComfort,
            energyLevel,
          }
        : {}),
      hadCommunicationDifficulty,
    };

    await onSaveCheckin(record);
    setActiveCheckin(record);
    setCheckinMode(reply.mode);
    setGenerating(false);
  };

  const handleSaveActivity = async () => {
    if (!activityDraft.trim()) return;
    await onSaveActivity({
      id: `act-${Date.now()}`,
      createdAt: new Date().toISOString(),
      activityType,
      title: selectedActivity.title,
      userInput: activityDraft.trim(),
      generatedOutput: activityDraft.trim(),
      adaptationsApplied,
    });
    setActivitySavedMsg('Activity saved to your Progress history.');
    setActivityDraft('');
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold text-[#172130]">
          Daily Check-In & Exercises
        </h1>
        <p className="mt-1 text-base text-[#435266]">
          Check in with large choices and try one of 5 activities adapted to your profile.
        </p>
      </div>

      {rules.extraTimeMode && (
        <div className="flex items-center gap-3 rounded-xl bg-[#EEF4FB] px-4 py-3 text-base text-[#1C3B63]">
          <Clock className="h-5 w-5 shrink-0" />
          <span>No timer here. Take as long as you want with each choice.</span>
        </div>
      )}

      {/* Step 1: Feeling */}
      <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6">
        <h2 className="font-display text-xl font-semibold text-[#172130]">
          1. How are you feeling?
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {FEELING_OPTIONS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFeeling(item.id)}
              className={`min-h-[68px] rounded-xl border p-4 text-left ${
                feeling === item.id
                  ? 'border-[#2B5F9E] bg-[#EEF4FB]'
                  : 'border-[#DCE4F0] bg-white hover:bg-[#FAFBFD]'
              }`}
            >
              <span className="block text-lg font-semibold text-[#172130]">{item.label}</span>
              <span className="block text-sm text-[#435266]">{item.hint}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Step 2: Help Area */}
      <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6">
        <h2 className="font-display text-xl font-semibold text-[#172130]">
          2. What would you like help with?
        </h2>
        <div className="mt-4 flex flex-wrap gap-3">
          {HELP_OPTIONS.map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setHelpArea(option)}
              className={`min-h-[48px] rounded-xl border px-5 py-2.5 text-base font-medium ${
                helpArea === option
                  ? 'border-[#2B5F9E] bg-[#2B5F9E] text-white'
                  : 'border-[#DCE4F0] bg-[#FAFBFD] text-[#172130] hover:bg-[#EEF4FB]'
              }`}
            >
              {option}
            </button>
          ))}
        </div>
      </section>

      {/* Step 3: 5 Activities */}
      <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6 space-y-5">
        <h2 className="font-display text-xl font-semibold text-[#172130]">
          3. Which communication activity would you like to try?
        </h2>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {ACTIVITY_OPTIONS.map((act) => (
            <button
              key={act.id}
              type="button"
              onClick={() => setActivityType(act.id)}
              className={`min-h-[90px] rounded-xl border p-4 text-left ${
                activityType === act.id
                  ? 'border-[#5B4D8A] bg-[#F2EFFA]'
                  : 'border-[#DCE4F0] bg-white hover:bg-[#FAFBFD]'
              }`}
            >
              <span className="block text-base font-semibold text-[#172130]">{act.title}</span>
              <span className="mt-1 block text-sm text-[#435266]">{act.subtitle}</span>
            </button>
          ))}
        </div>

        <div className="rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-base font-semibold text-[#172130]">
                Optional 1–10 well-being indicators
              </p>
              <p className="text-xs text-[#435266]">
                Used only on this device to spot weekly patterns. Skip anytime.
              </p>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-[#214C80]">
              <input
                type="checkbox"
                checked={!includeScales}
                onChange={(e) => setIncludeScales(!e.target.checked)}
                className="h-4 w-4 accent-[#2B5F9E]"
              />
              <span>Skip numeric scales</span>
            </label>
          </div>

          {includeScales && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="flex justify-between text-sm font-medium text-[#172130] tabular-nums">
                  <span>Stress today (1 = low, 10 = high)</span>
                  <strong>{stressLevel}/10</strong>
                </span>
                <input
                  type="range"
                  min={1}
                  max={10}
                  value={stressLevel}
                  onChange={(e) => setStressLevel(Number(e.target.value))}
                  className="w-full accent-[#2B5F9E]"
                />
              </label>

              <label className="block space-y-1">
                <span className="flex justify-between text-sm font-medium text-[#172130] tabular-nums">
                  <span>Emotional well-being (1–10)</span>
                  <strong>{wellbeingLevel}/10</strong>
                </span>
                <input
                  type="range"
                  min={1}
                  max={10}
                  value={wellbeingLevel}
                  onChange={(e) => setWellbeingLevel(Number(e.target.value))}
                  className="w-full accent-[#2B5F9E]"
                />
              </label>

              <label className="block space-y-1">
                <span className="flex justify-between text-sm font-medium text-[#172130] tabular-nums">
                  <span>Comfort communicating (1–10)</span>
                  <strong>{communicationComfort}/10</strong>
                </span>
                <input
                  type="range"
                  min={1}
                  max={10}
                  value={communicationComfort}
                  onChange={(e) => setCommunicationComfort(Number(e.target.value))}
                  className="w-full accent-[#2B5F9E]"
                />
              </label>

              <label className="block space-y-1">
                <span className="flex justify-between text-sm font-medium text-[#172130] tabular-nums">
                  <span>Energy level (1–10)</span>
                  <strong>{energyLevel}/10</strong>
                </span>
                <input
                  type="range"
                  min={1}
                  max={10}
                  value={energyLevel}
                  onChange={(e) => setEnergyLevel(Number(e.target.value))}
                  className="w-full accent-[#2B5F9E]"
                />
              </label>
            </div>
          )}

          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-[#172130]">
            <input
              type="checkbox"
              checked={hadCommunicationDifficulty}
              onChange={(e) => setHadCommunicationDifficulty(e.target.checked)}
              className="h-4 w-4 accent-[#5B4D8A]"
            />
            <span>I experienced communication difficulty today (optional)</span>
          </label>
        </div>

        <div>
          <label htmlFor="checkinNotes" className="block text-base font-medium text-[#172130]">
            Optional short note about today
          </label>
          <input
            id="checkinNotes"
            type="text"
            value={userNotes}
            onChange={(e) => setUserNotes(e.target.value)}
            placeholder="e.g. Morning class felt busy"
            className="mt-2 w-full min-h-[46px] rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] px-4 py-2 text-base"
          />
        </div>

        <button
          type="button"
          onClick={handleCompleteCheckin}
          disabled={generating}
          className="inline-flex min-h-[50px] items-center gap-2 rounded-xl bg-[#2B5F9E] px-6 py-3 text-base font-semibold text-white hover:bg-[#214C80] disabled:opacity-60"
        >
          <Sparkles className="h-5 w-5" />
          <span>{generating ? 'Saving check-in...' : 'Complete Check-In & Save'}</span>
        </button>
      </section>

      {activeCheckin && (
        <section
          role="status"
          className="rounded-2xl border border-[#B8CCE6] bg-[#EEF4FB] p-6 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[#1C3B63]">
              <CheckCircle2 className="h-6 w-6" />
              <h2 className="font-display text-xl font-semibold">
                Saved for {activeCheckin.dateKey}
              </h2>
            </div>
            {checkinMode === 'demo' && (
              <span className="text-xs font-medium text-[#322952]">
                Demo mode - rule-based replies, no AI model was used
              </span>
            )}
          </div>
          <p className="whitespace-pre-line text-base text-[#172130]">
            {activeCheckin.generatedSupportText}
          </p>
          <p className="text-base font-medium text-[#214C80]">
            Suggested exercise: {activeCheckin.suggestedExercise}
          </p>
        </section>
      )}

      {/* Adapted Activity Workspace */}
      <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6 space-y-5">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#172130]">
            Guided Practice: {selectedActivity.title}
          </h2>
          {adaptationsApplied.length > 0 && (
            <p className="mt-1 text-sm text-[#435266]">
              Adapted to your profile: {adaptationsApplied.join(' · ')}
            </p>
          )}
        </div>

        {profile?.preferences.stepByStep && (
          <div className="rounded-xl bg-[#F7F9FC] p-4">
            <p className="text-base font-semibold text-[#172130]">Steps</p>
            <ol className="mt-2 list-decimal space-y-1 pl-6 text-base text-[#314155]">
              {selectedActivity.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>
        )}

        {activityType === 'say_it_with_card' && cards.length > 0 && (
          <div className="space-y-2">
            <p className="text-base font-semibold text-[#172130]">Pick a saved card to practise:</p>
            <div className="flex flex-wrap gap-2">
              {cards.slice(0, 6).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setActivityDraft(c.message)}
                  className="min-h-[42px] rounded-xl border border-[#D4CBEB] bg-[#F2EFFA] px-4 py-2 text-sm font-medium text-[#322952] hover:bg-[#E7E1F6]"
                >
                  {c.title}
                </button>
              ))}
            </div>
          </div>
        )}

        <div>
          <p className="text-base font-semibold text-[#172130]">
            Sentence starters {profile?.preferences.shortSentences ? '(short list)' : ''}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {startersToShow.map((starter) => (
              <button
                key={starter}
                type="button"
                onClick={() =>
                  setActivityDraft((prev) => (prev ? `${prev} ${starter}` : starter))
                }
                className="min-h-[44px] rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] px-4 py-2 text-base text-[#172130] hover:bg-[#EEF4FB]"
              >
                {starter}
              </button>
            ))}
          </div>
        </div>

        {profile?.preferences.visualCards !== false && (
          <div>
            <p className="text-base font-semibold text-[#172130]">Visual word bank</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {selectedActivity.wordBank.map((word) => (
                <button
                  key={word}
                  type="button"
                  onClick={() =>
                    setActivityDraft((prev) => (prev ? `${prev} ${word}` : word))
                  }
                  className="min-h-[42px] rounded-xl border border-[#D4CBEB] bg-[#F2EFFA] px-3.5 py-2 text-sm font-medium text-[#322952] hover:bg-[#E7E1F6]"
                >
                  + {word}
                </button>
              ))}
            </div>
          </div>
        )}

        <div>
          <textarea
            rows={3}
            value={activityDraft}
            onChange={(e) => setActivityDraft(e.target.value)}
            placeholder="Tap starters above or write your sentence..."
            className="w-full rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-3.5 text-base"
          />
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleSaveActivity}
              disabled={!activityDraft.trim()}
              className="min-h-[46px] rounded-xl bg-[#5B4D8A] px-5 py-2.5 text-base font-semibold text-white hover:bg-[#493D70] disabled:opacity-50"
            >
              Save Completed Activity
            </button>
            {activityDraft.trim() && (
              <button
                type="button"
                onClick={() => onPrepareToSpeak(activityDraft.trim())}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-[#DCE4F0] bg-white px-4 py-2.5 text-base font-medium text-[#172130] hover:bg-[#EEF4FB]"
              >
                <ClipboardList className="h-4 w-4" />
                <span>Open in Prepare to Speak</span>
              </button>
            )}
            {activitySavedMsg && (
              <span className="text-base font-medium text-emerald-800">{activitySavedMsg}</span>
            )}
          </div>
        </div>
      </section>

      {/* Check-in History */}
      <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6">
        <h2 className="font-display text-xl font-semibold text-[#172130]">
          Recent Check-Ins ({checkins.length}) & Activities ({activities.length})
        </h2>
        {checkins.length === 0 ? (
          <p className="mt-2 text-base text-[#435266]">No check-ins saved yet.</p>
        ) : (
          <div className="mt-4 space-y-3">
            {checkins.slice(0, 5).map((c) => (
              <div key={c.id} className="border-b border-[#EEF2F7] pb-3 last:border-b-0">
                <p className="text-sm text-[#435266] tabular-nums">
                  {c.dateKey} · Feeling: {c.feeling} · Help: {c.helpArea}
                </p>
                <p className="text-base text-[#172130]">{c.generatedSupportText}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
