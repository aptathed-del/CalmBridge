import React, { useEffect, useState } from 'react';
import { Wind, Hand, Sparkles, ArrowRight, Check, X } from 'lucide-react';
import { CoolDownKind, CoolDownOutcome, CoolDownSession, UserProfile } from '../backend/types';

interface CoolDownWidgetProps {
  profile: UserProfile | null;
  chatId?: string;
  initialKind?: CoolDownKind | null;
  onSaveCoolDown: (session: CoolDownSession) => Promise<void>;
  onClose: () => void;
}

const EXERCISES: Array<{
  kind: CoolDownKind;
  title: string;
  shortDesc: string;
}> = [
  {
    kind: 'breathing',
    title: 'Paced breathing (4 · 2 · 6)',
    shortDesc: 'Breathe in for 4, hold 2, out slowly for 6.',
  },
  {
    kind: 'grounding_54321',
    title: '5-4-3-2-1 grounding',
    shortDesc: 'Notice 5 things you see down to 1 thing you like.',
  },
  {
    kind: 'shoulder_release',
    title: 'Slow shoulder & hand release',
    shortDesc: 'Gentle 30-second stretch to let tension drop.',
  },
  {
    kind: 'count_back_20',
    title: 'Count backwards from 20',
    shortDesc: 'Tap at your own pace from 20 down to 1.',
  },
  {
    kind: 'one_small_thing',
    title: 'Pick one small thing',
    shortDesc: 'Choose one tiny, doable next step right now.',
  },
];

const GROUNDING_STEPS = [
  { count: 5, prompt: 'Look around and notice 5 things you can see.' },
  { count: 4, prompt: 'Listen gently for 4 sounds around you.' },
  { count: 3, prompt: 'Notice 3 things you can feel or touch (like your chair or shirt).' },
  { count: 2, prompt: 'Notice 2 calm scents or fresh air around you.' },
  { count: 1, prompt: 'Name 1 small thing you like or appreciate right now.' },
];

const SHOULDER_STEPS = [
  'Rest your feet flat on the floor. Let your arms hang loosely.',
  'Gently lift your shoulders slightly, then let them drop all the way down.',
  'Open both hands wide for 3 seconds, then let your fingers rest softly.',
  'Unclench your jaw and take one slow, easy breath out.',
];

const SMALL_STEP_IDEAS = [
  'Take a sip of water',
  'Step to a quieter corner for 2 minutes',
  'Write one short note instead of talking',
  'Put on headphones or rest my eyes',
];

export const CoolDownWidget: React.FC<CoolDownWidgetProps> = ({
  profile,
  chatId,
  initialKind = null,
  onSaveCoolDown,
  onClose,
}) => {
  const [selectedKind, setSelectedKind] = useState<CoolDownKind | null>(initialKind);
  const [stage, setStage] = useState<'pick' | 'active' | 'checkin' | 'done'>(
    initialKind ? 'active' : 'pick'
  );

  // Breathing state: 4s in -> 2s hold -> 6s out (12s cycle, max 4 cycles = 48s)
  const [breathTick, setBreathTick] = useState(0);
  const [textOnlyBreath, setTextOnlyBreath] = useState(
    Boolean(profile?.preferences.minimalAnimation)
  );

  // Step-based exercise states
  const [groundIndex, setGroundIndex] = useState(0);
  const [shoulderIndex, setShoulderIndex] = useState(0);
  const [countValue, setCountValue] = useState(20);
  const [smallPlan, setSmallPlan] = useState(SMALL_STEP_IDEAS[0]);
  const [completedFull, setCompletedFull] = useState(false);
  const [savedOutcome, setSavedOutcome] = useState<CoolDownOutcome | null>(null);

  const shortSentences = Boolean(profile?.preferences.shortSentences);

  // Paced breathing interval (zero model calls, pure local timer)
  useEffect(() => {
    if (stage !== 'active' || selectedKind !== 'breathing') return;
    const timer = window.setInterval(() => {
      setBreathTick((prev) => {
        if (prev >= 47) {
          setCompletedFull(true);
          setStage('checkin');
          return prev;
        }
        return prev + 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [stage, selectedKind]);

  const startExercise = (kind: CoolDownKind) => {
    setSelectedKind(kind);
    setBreathTick(0);
    setGroundIndex(0);
    setShoulderIndex(0);
    setCountValue(20);
    setCompletedFull(false);
    setSavedOutcome(null);
    setStage('active');
  };

  const stopEarly = () => {
    setCompletedFull(false);
    setStage('checkin');
  };

  const finishExercise = () => {
    setCompletedFull(true);
    setStage('checkin');
  };

  const handleSelectOutcome = async (outcome: CoolDownOutcome) => {
    const meta = EXERCISES.find((e) => e.kind === selectedKind) ?? EXERCISES[0];
    await onSaveCoolDown({
      id: `cd-${Date.now()}`,
      createdAt: new Date().toISOString(),
      kind: meta.kind,
      title: meta.title,
      completedFull,
      feelingAfter: outcome,
      smallStepText: meta.kind === 'one_small_thing' ? smallPlan.trim() : undefined,
      chatId,
    });
    setSavedOutcome(outcome);
    setStage('done');
  };

  // Derive breathing phase
  const cyclePos = breathTick % 12;
  const breathPhase =
    cyclePos < 4
      ? { label: 'Breathe in', secondsLeft: 4 - cyclePos, scale: 'scale-110 bg-[#DCE9FA]' }
      : cyclePos < 6
        ? { label: 'Hold gently', secondsLeft: 6 - cyclePos, scale: 'scale-110 bg-[#E7E1F6]' }
        : { label: 'Breathe out slowly', secondsLeft: 12 - cyclePos, scale: 'scale-90 bg-[#EEF4FB]' };
  const cycleNumber = Math.floor(breathTick / 12) + 1;

  return (
    <div
      role="region"
      aria-label="Interactive cool-down exercise"
      className="rounded-2xl border border-[#B8CCE6] bg-[#F7FAFE] p-5 space-y-4"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-[#1C3B63]">
          <Wind className="h-5 w-5 shrink-0" />
          <h3 className="font-display text-lg font-semibold">
            Cool-down space (no AI delay · under 2 minutes)
          </h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close cool-down"
          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 py-1 text-sm text-[#435266] hover:bg-white"
        >
          <X className="h-4 w-4" />
          <span>Close</span>
        </button>
      </div>

      {stage === 'pick' && (
        <div className="space-y-3">
          <p className="text-base text-[#314155]">
            {shortSentences
              ? 'Pick one calm exercise. You can stop anytime.'
              : 'Pick whichever exercise feels easiest right now. You can stop or switch anytime.'}
          </p>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {EXERCISES.map((ex) => (
              <button
                key={ex.kind}
                type="button"
                onClick={() => startExercise(ex.kind)}
                className="rounded-xl border border-[#DCE4F0] bg-white p-3.5 text-left hover:border-[#2B5F9E] hover:bg-[#EEF4FB]"
              >
                <span className="block text-base font-semibold text-[#172130]">{ex.title}</span>
                <span className="mt-0.5 block text-sm text-[#435266]">{ex.shortDesc}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {stage === 'active' && selectedKind === 'breathing' && (
        <div className="space-y-4 rounded-xl bg-white p-5 border border-[#DCE4F0]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold text-[#2B5F9E] tabular-nums">
              Cycle {cycleNumber} of 4 · Paced breathing (4-2-6)
            </span>
            <button
              type="button"
              onClick={() => setTextOnlyBreath((prev) => !prev)}
              className="text-xs font-medium text-[#435266] underline"
            >
              {textOnlyBreath ? 'Show breathing circle' : 'Text-only (no animation)'}
            </button>
          </div>

          <div className="flex flex-col items-center justify-center py-4 space-y-3 text-center">
            {!textOnlyBreath && (
              <div
                aria-hidden="true"
                className={`h-24 w-24 rounded-full border-2 border-[#2B5F9E] transition-transform duration-1000 ${breathPhase.scale}`}
              />
            )}
            <p className="font-display text-2xl font-bold text-[#172130] tabular-nums">
              {breathPhase.label} · {breathPhase.secondsLeft}s
            </p>
            <p className="text-sm text-[#435266]">
              Move at a comfortable pace. Stop whenever you want.
            </p>
          </div>

          <div className="flex flex-wrap justify-between gap-2 pt-2 border-t border-[#EEF2F7]">
            <button
              type="button"
              onClick={stopEarly}
              className="min-h-[40px] rounded-xl border border-[#DCE4F0] px-4 py-1.5 text-sm font-medium text-[#172130] hover:bg-[#FAFBFD]"
            >
              Stop
            </button>
            <button
              type="button"
              onClick={finishExercise}
              className="min-h-[40px] rounded-xl bg-[#2B5F9E] px-4 py-1.5 text-sm font-semibold text-white hover:bg-[#214C80]"
            >
              I feel ready to finish
            </button>
          </div>
        </div>
      )}

      {stage === 'active' && selectedKind === 'grounding_54321' && (
        <div className="space-y-4 rounded-xl bg-white p-5 border border-[#DCE4F0]">
          <p className="text-sm font-semibold text-[#5B4D8A] tabular-nums">
            Step {groundIndex + 1} of 5 · Notice {GROUNDING_STEPS[groundIndex].count}
          </p>
          <p className="text-lg font-medium text-[#172130]">
            {GROUNDING_STEPS[groundIndex].prompt}
          </p>
          <div className="flex flex-wrap justify-between gap-2 pt-2 border-t border-[#EEF2F7]">
            <button
              type="button"
              onClick={stopEarly}
              className="min-h-[40px] rounded-xl border border-[#DCE4F0] px-4 py-1.5 text-sm font-medium text-[#172130]"
            >
              Stop
            </button>
            {groundIndex < GROUNDING_STEPS.length - 1 ? (
              <button
                type="button"
                onClick={() => setGroundIndex((i) => i + 1)}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#2B5F9E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#214C80]"
              >
                <span>Done — next clue</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={finishExercise}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#5B4D8A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#493D70]"
              >
                <Check className="h-4 w-4" />
                <span>Finish grounding</span>
              </button>
            )}
          </div>
        </div>
      )}

      {stage === 'active' && selectedKind === 'shoulder_release' && (
        <div className="space-y-4 rounded-xl bg-white p-5 border border-[#DCE4F0]">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#2B5F9E] tabular-nums">
            <Hand className="h-4 w-4" />
            <span>
              Step {shoulderIndex + 1} of {SHOULDER_STEPS.length} · Slow shoulder & hand release
            </span>
          </div>
          <p className="text-lg font-medium text-[#172130]">
            {SHOULDER_STEPS[shoulderIndex]}
          </p>
          <div className="flex flex-wrap justify-between gap-2 pt-2 border-t border-[#EEF2F7]">
            <button
              type="button"
              onClick={stopEarly}
              className="min-h-[40px] rounded-xl border border-[#DCE4F0] px-4 py-1.5 text-sm font-medium text-[#172130]"
            >
              Stop
            </button>
            {shoulderIndex < SHOULDER_STEPS.length - 1 ? (
              <button
                type="button"
                onClick={() => setShoulderIndex((i) => i + 1)}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#2B5F9E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#214C80]"
              >
                <span>Next step</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={finishExercise}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#5B4D8A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#493D70]"
              >
                <Check className="h-4 w-4" />
                <span>Finish release</span>
              </button>
            )}
          </div>
        </div>
      )}

      {stage === 'active' && selectedKind === 'count_back_20' && (
        <div className="space-y-4 rounded-xl bg-white p-5 border border-[#DCE4F0] text-center">
          <p className="text-sm font-semibold text-[#2B5F9E]">
            Count backwards slowly from 20 (tap when ready)
          </p>
          <p className="font-display text-5xl font-bold text-[#172130] tabular-nums py-2">
            {countValue}
          </p>
          <div className="flex flex-wrap justify-between gap-2 pt-2 border-t border-[#EEF2F7]">
            <button
              type="button"
              onClick={stopEarly}
              className="min-h-[40px] rounded-xl border border-[#DCE4F0] px-4 py-1.5 text-sm font-medium text-[#172130]"
            >
              Stop
            </button>
            {countValue > 1 ? (
              <button
                type="button"
                onClick={() => setCountValue((v) => v - 1)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2B5F9E] px-6 py-2 text-base font-semibold text-white hover:bg-[#214C80]"
              >
                <span>Next ({countValue - 1})</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={finishExercise}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#5B4D8A] px-6 py-2 text-base font-semibold text-white hover:bg-[#493D70]"
              >
                <Check className="h-4 w-4" />
                <span>Reached 1 — Finish</span>
              </button>
            )}
          </div>
        </div>
      )}

      {stage === 'active' && selectedKind === 'one_small_thing' && (
        <div className="space-y-4 rounded-xl bg-white p-5 border border-[#DCE4F0]">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#5B4D8A]">
            <Sparkles className="h-4 w-4" />
            <span>Pick one small thing to do in the next 5 minutes</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {SMALL_STEP_IDEAS.map((idea) => (
              <button
                key={idea}
                type="button"
                onClick={() => setSmallPlan(idea)}
                className={`min-h-[38px] rounded-xl border px-3.5 py-1.5 text-sm ${
                  smallPlan === idea
                    ? 'border-[#2B5F9E] bg-[#EEF4FB] font-semibold text-[#1C3B63]'
                    : 'border-[#DCE4F0] bg-[#FAFBFD] text-[#172130]'
                }`}
              >
                {idea}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={smallPlan}
            onChange={(e) => setSmallPlan(e.target.value)}
            aria-label="One small thing plan"
            placeholder="Or write one small step..."
            className="w-full min-h-[44px] rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] px-3.5 py-2 text-base"
          />
          <div className="flex flex-wrap justify-between gap-2 pt-2 border-t border-[#EEF2F7]">
            <button
              type="button"
              onClick={stopEarly}
              className="min-h-[40px] rounded-xl border border-[#DCE4F0] px-4 py-1.5 text-sm font-medium text-[#172130]"
            >
              Stop
            </button>
            <button
              type="button"
              disabled={!smallPlan.trim()}
              onClick={finishExercise}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#2B5F9E] px-5 py-2 text-sm font-semibold text-white hover:bg-[#214C80] disabled:opacity-50"
            >
              <Check className="h-4 w-4" />
              <span>Save this small step</span>
            </button>
          </div>
        </div>
      )}

      {stage === 'checkin' && (
        <div className="space-y-3 rounded-xl bg-white p-5 border border-[#DCE4F0]">
          <p className="font-display text-lg font-semibold text-[#172130]">
            How do you feel now?
          </p>
          <p className="text-sm text-[#435266]">
            Your tap helps Insights learn what helps you settle — no wrong answers.
          </p>
          <div className="flex flex-wrap gap-2.5">
            {(['A bit calmer', 'About the same', 'Still finding it hard'] as const).map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => handleSelectOutcome(opt)}
                className="min-h-[44px] rounded-xl border border-[#DCE4F0] bg-[#EEF4FB] px-4 py-2 text-base font-medium text-[#1C3B63] hover:bg-[#DCE9FA]"
              >
                {opt}
              </button>
            ))}
          </div>
        </div>
      )}

      {stage === 'done' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-sm text-emerald-900">
          <span>
            Saved to your history & Insights (“{savedOutcome}”). Take all the time you need.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] rounded-lg bg-white px-3 py-1 font-semibold text-emerald-900 border border-emerald-200"
          >
            Back to chat
          </button>
        </div>
      )}
    </div>
  );
};
