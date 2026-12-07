import React, { useState } from 'react';
import { Check, X, ArrowRight, LayoutGrid } from 'lucide-react';
import { suggestFeelingsCandidates } from '../backend/aiEngine';
import {
  CandidateFeelingWord,
  CommunicationCard,
  EmotionEntry,
  KBDocument,
  UserProfile,
} from '../backend/types';

interface InlineFeelingsDetectiveProps {
  profile: UserProfile | null;
  uploadedDocs: KBDocument[];
  forceDemoMode: boolean;
  onSaveEmotionEntry: (entry: EmotionEntry) => Promise<void>;
  onSaveCard: (card: CommunicationCard) => Promise<void>;
  onUseSentenceInChat: (sentence: string) => void;
  onClose: () => void;
}

const WEATHERS = ['Sunny', 'Calm', 'Cloudy', 'Foggy', 'Windy', 'Stormy'];
const BODY_CLUES = ['Tight chest', 'Tired', 'Restless', 'Heavy', 'Butterflies', 'Nothing sure'];
const NEEDS = [
  'A short break',
  'A quiet space',
  'More time to reply',
  'Help with a task',
  'Someone to listen',
];

export const InlineFeelingsDetective: React.FC<InlineFeelingsDetectiveProps> = ({
  profile,
  uploadedDocs,
  forceDemoMode,
  onSaveEmotionEntry,
  onSaveCard,
  onUseSentenceInChat,
  onClose,
}) => {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [weather, setWeather] = useState('Cloudy');
  const [intensity, setIntensity] = useState(3);
  const [bodyClues, setBodyClues] = useState<string[]>([]);
  const [sceneEvent, setSceneEvent] = useState('');
  const [candidates, setCandidates] = useState<CandidateFeelingWord[]>([]);
  const [chosenFeelings, setChosenFeelings] = useState<string[]>([]);
  const [needChosen, setNeedChosen] = useState(NEEDS[0]);
  const [loadingWords, setLoadingWords] = useState(false);
  const [savedEntry, setSavedEntry] = useState<EmotionEntry | null>(null);

  const toggleClue = (clue: string) => {
    setBodyClues((prev) =>
      prev.includes(clue) ? prev.filter((c) => c !== clue) : [...prev, clue]
    );
  };

  const toggleFeeling = (word: string) => {
    setChosenFeelings((prev) =>
      prev.includes(word) ? prev.filter((w) => w !== word) : [...prev, word]
    );
  };

  const loadCandidates = async () => {
    setLoadingWords(true);
    const res = await suggestFeelingsCandidates({
      weather,
      intensity,
      bodyClues,
      sceneEvent,
      thoughtBubble: '',
      uploadedDocs,
      profile,
      forceDemoMode,
    });
    setCandidates(res.candidates);
    setLoadingWords(false);
    setStep(3);
  };

  const handleSave = async () => {
    const feelingWord = chosenFeelings[0]?.toLowerCase() || weather.toLowerCase();
    const readySentence = `Right now I feel ${feelingWord}. I need ${needChosen.toLowerCase()}.`;
    const caseFileSummary = `Weather: ${weather} (${intensity}/5). Clues: ${
      bodyClues.join(', ') || 'none selected'
    }. Situation: ${sceneEvent.trim() || 'not specified'}. Feelings: ${
      chosenFeelings.join(', ') || weather
    }. Need: ${needChosen}.`;

    const entry: EmotionEntry = {
      id: `emo-${Date.now()}`,
      createdAt: new Date().toISOString(),
      weather,
      intensity,
      bodyClues,
      scenePlace: '',
      scenePeople: '',
      sceneEvent: sceneEvent.trim(),
      thoughtBubble: '',
      chosenFeelings,
      needChosen,
      caseFileSummary,
      readySentence,
      includeInSharePacket: true,
    };

    await onSaveEmotionEntry(entry);
    setSavedEntry(entry);
    setStep(4);
  };

  return (
    <div
      role="region"
      aria-label="Feelings Detective inside chat"
      className="rounded-2xl border border-[#D4CBEB] bg-[#FAF8FE] p-5 space-y-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-lg font-semibold text-[#322952]">
          Feelings Detective (step {step} of 4)
        </h3>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 py-1 text-sm text-[#4C4270] hover:bg-white"
        >
          <X className="h-4 w-4" />
          <span>Close</span>
        </button>
      </div>

      {step === 1 && (
        <div className="space-y-4">
          <p className="text-base text-[#172130]">
            1. Pick the inner weather that feels closest right now:
          </p>
          <div className="flex flex-wrap gap-2">
            {WEATHERS.map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setWeather(w)}
                className={`min-h-[42px] rounded-xl border px-4 py-2 text-base font-medium ${
                  weather === w
                    ? 'border-[#5B4D8A] bg-[#5B4D8A] text-white'
                    : 'border-[#DCE4F0] bg-white text-[#172130]'
                }`}
              >
                {w}
              </button>
            ))}
          </div>
          <div>
            <label htmlFor="inline-intensity" className="block text-sm font-medium text-[#314155] tabular-nums">
              How strong does it feel? ({intensity}/5)
            </label>
            <input
              id="inline-intensity"
              type="range"
              min={1}
              max={5}
              value={intensity}
              onChange={(e) => setIntensity(Number(e.target.value))}
              className="mt-1.5 w-full max-w-xs accent-[#5B4D8A]"
            />
          </div>
          <button
            type="button"
            onClick={() => setStep(2)}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#5B4D8A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#493D70]"
          >
            <span>Next: clues</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <p className="text-base text-[#172130]">
            2. Any body clues or situation? (all optional)
          </p>
          <div className="flex flex-wrap gap-2">
            {BODY_CLUES.map((clue) => (
              <button
                key={clue}
                type="button"
                onClick={() => toggleClue(clue)}
                className={`min-h-[38px] rounded-xl border px-3.5 py-1.5 text-sm font-medium ${
                  bodyClues.includes(clue)
                    ? 'border-[#5B4D8A] bg-[#5B4D8A] text-white'
                    : 'border-[#DCE4F0] bg-white text-[#172130]'
                }`}
              >
                {clue}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={sceneEvent}
            onChange={(e) => setSceneEvent(e.target.value)}
            placeholder="Optional: what happened just before?"
            className="w-full min-h-[44px] rounded-xl border border-[#DCE4F0] bg-white px-3.5 py-2 text-base"
          />
          <button
            type="button"
            disabled={loadingWords}
            onClick={loadCandidates}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#5B4D8A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#493D70]"
          >
            <span>{loadingWords ? 'Finding word ideas...' : 'Find word possibilities'}</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-4">
          <p className="text-base text-[#172130]">
            3. Pick any words that fit (you decide) and what you need:
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {candidates.map((c) => {
              const picked = chosenFeelings.includes(c.word);
              return (
                <button
                  key={c.word}
                  type="button"
                  onClick={() => toggleFeeling(c.word)}
                  className={`rounded-xl border p-3 text-left ${
                    picked
                      ? 'border-[#5B4D8A] bg-[#F2EFFA]'
                      : 'border-[#DCE4F0] bg-white'
                  }`}
                >
                  <span className="block text-base font-semibold text-[#172130]">
                    {picked ? '✔ ' : ''}
                    {c.word}
                  </span>
                  <span className="block text-xs text-[#435266]">{c.explanation}</span>
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-2">
            {NEEDS.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setNeedChosen(n)}
                className={`min-h-[38px] rounded-xl border px-3.5 py-1.5 text-sm font-medium ${
                  needChosen === n
                    ? 'border-[#2B5F9E] bg-[#2B5F9E] text-white'
                    : 'border-[#DCE4F0] bg-white text-[#172130]'
                }`}
              >
                {n}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#2B5F9E] px-5 py-2 text-sm font-semibold text-white hover:bg-[#214C80]"
          >
            <Check className="h-4 w-4" />
            <span>Save Feelings Case File</span>
          </button>
        </div>
      )}

      {step === 4 && savedEntry && (
        <div className="space-y-3 rounded-xl bg-white p-4 border border-[#DCE4F0]">
          <p className="text-sm font-semibold text-emerald-800">
            Saved to your Feelings Case Files and Insights!
          </p>
          <p className="text-base text-[#172130]">
            Ready sentence: <strong>“{savedEntry.readySentence}”</strong>
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                onUseSentenceInChat(`Help me express this: ${savedEntry.readySentence}`);
                onClose();
              }}
              className="min-h-[38px] rounded-lg bg-[#2B5F9E] px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-[#214C80]"
            >
              Talk about this with Bridge
            </button>
            <button
              type="button"
              onClick={async () => {
                await onSaveCard({
                  id: `card-emo-${Date.now()}`,
                  title: chosenFeelings[0]
                    ? `When I feel ${chosenFeelings[0].toLowerCase()}`
                    : 'My feelings card',
                  message: savedEntry.readySentence,
                  category: 'case-file',
                  createdAt: new Date().toISOString(),
                });
                onClose();
              }}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#F2EFFA] px-3.5 py-1.5 text-sm font-medium text-[#322952]"
            >
              <LayoutGrid className="h-4 w-4" />
              <span>Save as card</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
