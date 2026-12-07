import React, { useMemo, useState } from 'react';
import { Check, LayoutGrid, ClipboardList, ArrowRight, ArrowLeft, Trash2 } from 'lucide-react';
import { suggestFeelingsCandidates } from '../backend/aiEngine';
import {
  CandidateFeelingWord,
  CommunicationCard,
  EmotionEntry,
  KBDocument,
  UserProfile,
} from '../backend/types';

interface FeelingsDetectiveProps {
  profile: UserProfile | null;
  uploadedDocs: KBDocument[];
  emotionEntries: EmotionEntry[];
  forceDemoMode: boolean;
  onSaveEmotionEntry: (entry: EmotionEntry) => Promise<void>;
  onDeleteEmotionEntry: (id: string) => Promise<void>;
  onSaveCard: (card: CommunicationCard) => Promise<void>;
  onPrepareToSpeak: (sentence: string) => void;
}

const WEATHERS = [
  { id: 'Sunny', label: 'Sunny', hint: 'Light, glad, or energised' },
  { id: 'Calm', label: 'Calm', hint: 'Steady and settled' },
  { id: 'Cloudy', label: 'Cloudy', hint: 'Low, quiet, or heavy' },
  { id: 'Foggy', label: 'Foggy', hint: 'Unsure or hard to think' },
  { id: 'Windy', label: 'Windy', hint: 'Restless or racing thoughts' },
  { id: 'Stormy', label: 'Stormy', hint: 'Overwhelmed or upset' },
];

const BODY_CLUES = [
  'Tight chest',
  'Tired',
  'Restless',
  'Heavy',
  'Butterflies',
  'Headache',
  'Hot face',
  'Nothing sure',
];

const NEED_OPTIONS = [
  'A short break',
  'A quiet space',
  'Someone to listen',
  'More time to reply',
  'Help with a task',
  'To say something clearly',
];

export const FeelingsDetective: React.FC<FeelingsDetectiveProps> = ({
  profile,
  uploadedDocs,
  emotionEntries,
  forceDemoMode,
  onSaveEmotionEntry,
  onDeleteEmotionEntry,
  onSaveCard,
  onPrepareToSpeak,
}) => {
  const [step, setStep] = useState<number>(1);
  const [weather, setWeather] = useState('Cloudy');
  const [intensity, setIntensity] = useState(3);
  const [bodyClues, setBodyClues] = useState<string[]>([]);
  const [scenePlace, setScenePlace] = useState('');
  const [scenePeople, setScenePeople] = useState('');
  const [sceneEvent, setSceneEvent] = useState('');
  const [thoughtBubble, setThoughtBubble] = useState('');

  const [candidates, setCandidates] = useState<CandidateFeelingWord[]>([]);
  const [candidatesMode, setCandidatesMode] = useState<'live' | 'demo'>('demo');
  const [loadingCandidates, setLoadingCandidates] = useState(false);
  const [chosenFeelings, setChosenFeelings] = useState<string[]>([]);
  const [needChosen, setNeedChosen] = useState(NEED_OPTIONS[0]);

  const [caseFileSummary, setCaseFileSummary] = useState('');
  const [readySentence, setReadySentence] = useState('');
  const [includeInSharePacket, setIncludeInSharePacket] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);

  const toggleBodyClue = (clue: string) => {
    setBodyClues((prev) =>
      prev.includes(clue) ? prev.filter((c) => c !== clue) : [...prev, clue]
    );
  };

  const toggleFeelingWord = (word: string) => {
    setChosenFeelings((prev) =>
      prev.includes(word) ? prev.filter((w) => w !== word) : [...prev, word]
    );
  };

  const loadCandidateFeelings = async () => {
    setLoadingCandidates(true);
    const res = await suggestFeelingsCandidates({
      weather,
      intensity,
      bodyClues,
      sceneEvent,
      thoughtBubble,
      uploadedDocs,
      profile,
      forceDemoMode,
    });
    setCandidates(res.candidates);
    setCandidatesMode(res.mode);
    setLoadingCandidates(false);
    setStep(5);
  };

  const buildCaseFileDraft = () => {
    const eventPart = sceneEvent.trim() || `${weather.toLowerCase()} weather at ${scenePlace || 'the moment'}`;
    const feelingPart = chosenFeelings.join(', ') || weather.toLowerCase();
    const cluesPart = bodyClues.length > 0 ? bodyClues.join(', ') : 'none noticed';
    const summaryText = `What happened: ${eventPart}${scenePeople ? ` (with ${scenePeople})` : ''}. What I felt: ${feelingPart} (intensity ${intensity}/5). Body clues: ${cluesPart}. What I needed: ${needChosen}.`;
    const sentenceText = `When ${sceneEvent.trim() || 'things felt busy'} happened, I felt ${
      chosenFeelings[0]?.toLowerCase() || weather.toLowerCase()
    }. I need ${needChosen.toLowerCase()}.`;

    setCaseFileSummary(summaryText);
    setReadySentence(sentenceText);
    setStep(7);
  };

  const handleSaveCaseFile = async () => {
    const entry: EmotionEntry = {
      id: `emo-${Date.now()}`,
      createdAt: new Date().toISOString(),
      weather,
      intensity,
      bodyClues,
      scenePlace: scenePlace.trim(),
      scenePeople: scenePeople.trim(),
      sceneEvent: sceneEvent.trim(),
      thoughtBubble: thoughtBubble.trim(),
      chosenFeelings,
      needChosen,
      caseFileSummary: caseFileSummary.trim(),
      readySentence: readySentence.trim(),
      includeInSharePacket,
    };
    await onSaveEmotionEntry(entry);
    setFeedback('Feelings Case File saved! You can view it below, turn it into a card, or add it to a share packet.');
  };

  const handleMakeCard = async () => {
    await onSaveCard({
      id: `card-cf-${Date.now()}`,
      title: chosenFeelings[0] ? `When I feel ${chosenFeelings[0].toLowerCase()}` : 'My feelings card',
      message: readySentence.trim() || caseFileSummary.trim(),
      category: 'case-file',
      createdAt: new Date().toISOString(),
    });
    setFeedback('Saved as a Communication Card!');
  };

  // Real pattern observations ("Clues over time") from saved entries ONLY
  const patternObservations = useMemo(() => {
    if (emotionEntries.length < 2) return [];
    const recent = emotionEntries.slice(0, 7);
    const total = recent.length;

    const clueCounts = new Map<string, number>();
    const feelingCounts = new Map<string, number>();
    const weatherCounts = new Map<string, number>();

    recent.forEach((e) => {
      weatherCounts.set(e.weather, (weatherCounts.get(e.weather) ?? 0) + 1);
      e.bodyClues.forEach((c) => clueCounts.set(c, (clueCounts.get(c) ?? 0) + 1));
      e.chosenFeelings.forEach((f) => feelingCounts.set(f, (feelingCounts.get(f) ?? 0) + 1));
    });

    const observations: string[] = [];
    const topClue = [...clueCounts.entries()].sort((a, b) => b[1] - a[1])[0];
    if (topClue) {
      observations.push(`You picked "${topClue[0]}" as a body clue on ${topClue[1]} of your last ${total} entries.`);
    }
    const topFeeling = [...feelingCounts.entries()].sort((a, b) => b[1] - a[1])[0];
    if (topFeeling) {
      observations.push(`You chose "${topFeeling[0]}" on ${topFeeling[1]} of your last ${total} entries.`);
    }
    const topWeather = [...weatherCounts.entries()].sort((a, b) => b[1] - a[1])[0];
    if (topWeather) {
      observations.push(`Your most picked weather was "${topWeather[0]}" (${topWeather[1]} of ${total} entries).`);
    }
    return observations;
  }, [emotionEntries]);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold text-[#172130]">
          Feelings Detective
        </h1>
        <p className="mt-1 text-base text-[#435266]">
          🌉 Bridge helps you look at clues step by step and pick words that fit — you are always
          the one who decides.
        </p>
      </div>

      {/* Step Indicator */}
      <div className="flex flex-wrap items-center gap-2 text-sm text-[#435266] tabular-nums">
        <span>Step {step} of 7</span>
        <span aria-hidden="true">·</span>
        <span>
          {[
            'Weather report',
            'Body clues',
            'The scene',
            'Thought bubble',
            'Feelings word match',
            'Need finder',
            'Case file',
          ][step - 1]}
        </span>
      </div>

      <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6 space-y-6">
        {step === 1 && (
          <div className="space-y-5">
            <h2 className="font-display text-xl font-semibold text-[#172130]">
              1. What&apos;s the weather inside you?
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {WEATHERS.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => setWeather(w.id)}
                  className={`min-h-[72px] rounded-xl border p-4 text-left ${
                    weather === w.id
                      ? 'border-[#2B5F9E] bg-[#EEF4FB]'
                      : 'border-[#DCE4F0] bg-white hover:bg-[#FAFBFD]'
                  }`}
                >
                  <span className="block text-lg font-semibold text-[#172130]">{w.label}</span>
                  <span className="block text-sm text-[#435266]">{w.hint}</span>
                </button>
              ))}
            </div>

            <div>
              <label htmlFor="intensityRange" className="block text-base font-semibold text-[#172130] tabular-nums">
                How strong does it feel? ({intensity} out of 5)
              </label>
              <input
                id="intensityRange"
                type="range"
                min={1}
                max={5}
                value={intensity}
                onChange={(e) => setIntensity(Number(e.target.value))}
                className="mt-2 w-full max-w-md accent-[#2B5F9E]"
              />
              <div className="flex max-w-md justify-between text-xs text-[#435266] tabular-nums">
                <span>1 (Light)</span>
                <span>3 (Medium)</span>
                <span>5 (Very strong)</span>
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <h2 className="font-display text-xl font-semibold text-[#172130]">
              2. Any body clues right now?
            </h2>
            <p className="text-sm text-[#435266]">
              These are everyday clues to help you notice how you feel — never medical symptoms or
              diagnoses.
            </p>
            <div className="flex flex-wrap gap-3">
              {BODY_CLUES.map((clue) => {
                const active = bodyClues.includes(clue);
                return (
                  <button
                    key={clue}
                    type="button"
                    onClick={() => toggleBodyClue(clue)}
                    className={`min-h-[48px] rounded-xl border px-5 py-2.5 text-base font-medium ${
                      active
                        ? 'border-[#5B4D8A] bg-[#5B4D8A] text-white'
                        : 'border-[#DCE4F0] bg-[#FAFBFD] text-[#172130] hover:bg-[#F2EFFA]'
                    }`}
                  >
                    {clue}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <h2 className="font-display text-xl font-semibold text-[#172130]">
              3. Look at the scene
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="scenePlace" className="block text-sm font-semibold text-[#172130]">
                  Where were you?
                </label>
                <input
                  id="scenePlace"
                  type="text"
                  value={scenePlace}
                  onChange={(e) => setScenePlace(e.target.value)}
                  placeholder="e.g. Classroom, lunch room, home"
                  className="mt-1.5 w-full min-h-[46px] rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] px-3.5 py-2 text-base"
                />
              </div>
              <div>
                <label htmlFor="scenePeople" className="block text-sm font-semibold text-[#172130]">
                  Who was there?
                </label>
                <input
                  id="scenePeople"
                  type="text"
                  value={scenePeople}
                  onChange={(e) => setScenePeople(e.target.value)}
                  placeholder="e.g. Teacher, classmates, family"
                  className="mt-1.5 w-full min-h-[46px] rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] px-3.5 py-2 text-base"
                />
              </div>
            </div>
            <div>
              <label htmlFor="sceneEvent" className="block text-sm font-semibold text-[#172130]">
                What happened just before?
              </label>
              <input
                id="sceneEvent"
                type="text"
                value={sceneEvent}
                onChange={(e) => setSceneEvent(e.target.value)}
                placeholder="e.g. Everyone started talking loudly at once"
                className="mt-1.5 w-full min-h-[46px] rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] px-3.5 py-2 text-base"
              />
              <div className="mt-2.5 flex flex-wrap gap-2">
                {[
                  'Noise got very loud',
                  'Plans changed suddenly',
                  'Someone rushed me',
                  'I was asked a hard question',
                ].map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setSceneEvent(chip)}
                    className="min-h-[38px] rounded-lg border border-[#DCE4F0] bg-[#F7F9FC] px-3 py-1.5 text-sm text-[#172130] hover:bg-[#EEF4FB]"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-4">
            <h2 className="font-display text-xl font-semibold text-[#172130]">
              4. Thought bubble: What was your mind saying?
            </h2>
            <textarea
              rows={3}
              value={thoughtBubble}
              onChange={(e) => setThoughtBubble(e.target.value)}
              placeholder="e.g. I can't keep up right now / I don't know what to say"
              className="w-full rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-3.5 text-base text-[#172130]"
            />
            <div className="flex flex-wrap gap-2">
              {[
                'This is too fast',
                'I might say the wrong thing',
                'I just want some quiet',
                'Nobody noticed I am stuck',
              ].map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => setThoughtBubble(chip)}
                  className="min-h-[38px] rounded-lg border border-[#DCE4F0] bg-[#F7F9FC] px-3 py-1.5 text-sm text-[#172130] hover:bg-[#EEF4FB]"
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-xl font-semibold text-[#172130]">
                5. Feelings word match (you choose what fits)
              </h2>
              <span className="text-xs text-[#435266]">
                {candidatesMode === 'demo' ? 'Demo mode options' : 'AI-assisted options'}
              </span>
            </div>
            <p className="text-sm text-[#435266]">
              These are possibilities, not labels. Tap any words that match how it felt inside.
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {candidates.map((cand) => {
                const picked = chosenFeelings.includes(cand.word);
                return (
                  <button
                    key={cand.word}
                    type="button"
                    onClick={() => toggleFeelingWord(cand.word)}
                    className={`rounded-xl border p-4 text-left ${
                      picked
                        ? 'border-[#2B5F9E] bg-[#EEF4FB]'
                        : 'border-[#DCE4F0] bg-white hover:bg-[#FAFBFD]'
                    }`}
                  >
                    <span className="block text-lg font-semibold text-[#172130]">
                      {picked ? '✔ ' : ''}
                      {cand.word}
                    </span>
                    <span className="mt-1 block text-sm text-[#435266]">{cand.explanation}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 6 && (
          <div className="space-y-4">
            <h2 className="font-display text-xl font-semibold text-[#172130]">
              6. Need finder: What would help right now?
            </h2>
            <div className="flex flex-wrap gap-3">
              {NEED_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setNeedChosen(opt)}
                  className={`min-h-[48px] rounded-xl border px-5 py-2.5 text-base font-medium ${
                    needChosen === opt
                      ? 'border-[#2B5F9E] bg-[#2B5F9E] text-white'
                      : 'border-[#DCE4F0] bg-[#FAFBFD] text-[#172130] hover:bg-[#EEF4FB]'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 7 && (
          <div className="space-y-5">
            <h2 className="font-display text-xl font-semibold text-[#172130]">
              7. Your Feelings Case File (editable)
            </h2>

            <div>
              <label htmlFor="caseFileSummary" className="block text-sm font-semibold text-[#172130]">
                Case file notes
              </label>
              <textarea
                id="caseFileSummary"
                rows={3}
                value={caseFileSummary}
                onChange={(e) => setCaseFileSummary(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-3.5 text-base text-[#172130]"
              />
            </div>

            <div>
              <label htmlFor="readySentence" className="block text-sm font-semibold text-[#172130]">
                Ready-to-use sentence you can say or show
              </label>
              <input
                id="readySentence"
                type="text"
                value={readySentence}
                onChange={(e) => setReadySentence(e.target.value)}
                className="mt-1.5 w-full min-h-[46px] rounded-xl border border-[#DCE4F0] bg-[#EEF4FB] px-4 py-2.5 text-base font-medium text-[#172130]"
              />
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2.5 text-base text-[#172130]">
              <input
                type="checkbox"
                checked={includeInSharePacket}
                onChange={(e) => setIncludeInSharePacket(e.target.checked)}
                className="h-5 w-5 accent-[#2B5F9E]"
              />
              <span>Available to include in a Care Circle share packet</span>
            </label>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={handleSaveCaseFile}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#2B5F9E] px-5 py-2.5 text-base font-semibold text-white hover:bg-[#214C80]"
              >
                <Check className="h-4 w-4" />
                <span>Save Case File</span>
              </button>
              <button
                type="button"
                onClick={handleMakeCard}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#F2EFFA] px-5 py-2.5 text-base font-medium text-[#322952] hover:bg-[#E7E1F6]"
              >
                <LayoutGrid className="h-4 w-4" />
                <span>Make it a Card</span>
              </button>
              <button
                type="button"
                onClick={() => onPrepareToSpeak(readySentence || caseFileSummary)}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-[#DCE4F0] bg-white px-5 py-2.5 text-base font-medium text-[#172130] hover:bg-[#EEF4FB]"
              >
                <ClipboardList className="h-4 w-4" />
                <span>Prepare to Speak with this</span>
              </button>
            </div>

            {feedback && (
              <p role="status" className="text-base font-medium text-emerald-800">
                {feedback}
              </p>
            )}
          </div>
        )}

        {/* Navigation Buttons */}
        <div className="flex items-center justify-between pt-4 border-t border-[#EEF2F7]">
          <button
            type="button"
            disabled={step === 1}
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#DCE4F0] bg-white px-4 py-2 text-base font-medium text-[#172130] disabled:opacity-40"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back</span>
          </button>

          {step < 4 && (
            <button
              type="button"
              onClick={() => setStep((s) => s + 1)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2B5F9E] px-5 py-2 text-base font-semibold text-white hover:bg-[#214C80]"
            >
              <span>Next</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
          {step === 4 && (
            <button
              type="button"
              disabled={loadingCandidates}
              onClick={loadCandidateFeelings}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#5B4D8A] px-5 py-2 text-base font-semibold text-white hover:bg-[#493D70]"
            >
              <span>{loadingCandidates ? 'Finding word ideas...' : 'Find feeling words'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
          {step === 5 && (
            <button
              type="button"
              onClick={() => setStep(6)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2B5F9E] px-5 py-2 text-base font-semibold text-white hover:bg-[#214C80]"
            >
              <span>Next</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
          {step === 6 && (
            <button
              type="button"
              onClick={buildCaseFileDraft}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2B5F9E] px-5 py-2 text-base font-semibold text-white hover:bg-[#214C80]"
            >
              <span>Build Case File</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>
      </section>

      {/* Clues Over Time (Real counts only) */}
      <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6 space-y-3">
        <h2 className="font-display text-xl font-semibold text-[#172130]">
          Clues over time
        </h2>
        {patternObservations.length === 0 ? (
          <p className="text-base text-[#435266]">
            Not enough saved entries yet to show patterns. Save at least 2 case files to see real
            counts of the clues you picked.
          </p>
        ) : (
          <ul className="list-disc pl-5 space-y-1.5 text-base text-[#314155] tabular-nums">
            {patternObservations.map((obs) => (
              <li key={obs}>{obs}</li>
            ))}
          </ul>
        )}
      </section>

      {/* Saved Case Files */}
      <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6 space-y-4">
        <h2 className="font-display text-xl font-semibold text-[#172130]">
          Saved Feelings Case Files ({emotionEntries.length})
        </h2>
        {emotionEntries.length === 0 ? (
          <p className="text-base text-[#435266]">No saved case files yet.</p>
        ) : (
          <div className="space-y-3">
            {emotionEntries.map((entry) => (
              <div
                key={entry.id}
                className="rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-4 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-[#435266] tabular-nums">
                  <span>
                    {new Date(entry.createdAt).toLocaleDateString()} · {entry.weather} ({entry.intensity}/5) ·{' '}
                    {entry.chosenFeelings.join(', ') || 'No feeling word picked'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onDeleteEmotionEntry(entry.id)}
                    className="inline-flex items-center gap-1 text-red-700 hover:underline"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
                <p className="text-base text-[#172130]">{entry.caseFileSummary}</p>
                <p className="text-sm font-medium text-[#214C80]">
                  Ready sentence: “{entry.readySentence}”
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
