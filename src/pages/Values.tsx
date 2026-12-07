import React, { useState } from 'react';
import { Check, Sparkles } from 'lucide-react';
import { generateValueSentences } from '../backend/aiEngine';
import { UserProfile, ValueEntry } from '../backend/types';

interface ValuesProps {
  profile: UserProfile | null;
  values: ValueEntry[];
  forceDemoMode: boolean;
  onReplaceValues: (entries: ValueEntry[]) => Promise<void>;
}

const VALUE_CARDS = [
  { id: 'honesty', label: 'Honesty', hint: 'Saying what is true calmly' },
  { id: 'kindness', label: 'Kindness', hint: 'Being gentle with yourself and others' },
  { id: 'courage', label: 'Courage', hint: 'Speaking up even when nervous' },
  { id: 'patience', label: 'Patience', hint: 'Giving yourself and others extra time' },
  { id: 'respect', label: 'Respect', hint: 'Treating every voice as important' },
  { id: 'independence', label: 'Independence', hint: 'Making your own choices' },
  { id: 'family', label: 'Family', hint: 'Staying connected with people who care' },
  { id: 'curiosity', label: 'Curiosity', hint: 'Asking questions to understand' },
  { id: 'fairness', label: 'Fairness', hint: 'Having an equal chance to share' },
  { id: 'learning', label: 'Learning', hint: 'Growing one small step at a time' },
  { id: 'friendship', label: 'Friendship', hint: 'Building safe, trusting friendships' },
  { id: 'calm', label: 'Calm', hint: 'Protecting quiet focus and peace' },
];

export const Values: React.FC<ValuesProps> = ({
  profile,
  values,
  forceDemoMode,
  onReplaceValues,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>(() => values.map((v) => v.id));
  const [reasons, setReasons] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    values.forEach((v) => {
      map[v.id] = v.reason;
    });
    return map;
  });
  const [generated, setGenerated] = useState<ValueEntry[]>(values);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const toggleValue = (id: string) => {
    setSavedNotice(null);
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 5) return prev;
      return [...prev, id];
    });
  };

  const handleSaveValues = async () => {
    setSaving(true);
    setSavedNotice(null);

    const entries: ValueEntry[] = [];
    for (const id of selectedIds) {
      const card = VALUE_CARDS.find((c) => c.id === id);
      if (!card) continue;
      const reason = (reasons[id] ?? '').trim();
      const sentences = await generateValueSentences({
        label: card.label,
        reason,
        profile,
        forceDemoMode,
      });

      entries.push({
        id,
        label: card.label,
        reason,
        generatedStatement: sentences.generatedStatement,
        boundaryAsk: sentences.boundaryAsk,
        updatedAt: new Date().toISOString(),
      });
    }

    await onReplaceValues(entries);
    setGenerated(entries);
    setSaving(false);
    setSavedNotice(
      'Your values are saved! Bridge will use them to shape replies (for example, offering options if you picked Independence).'
    );
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold text-[#172130]">My Values Compass</h1>
        <p className="mt-1 text-base text-[#435266]">
          Pick up to 5 values that matter most to you. Bridge turns them into usable sentences and
          adapts how it replies.
        </p>
      </div>

      {/* Card Sort */}
      <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-semibold text-[#172130]">
            1. Choose up to 5 values ({selectedIds.length} / 5 selected)
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {VALUE_CARDS.map((card) => {
            const selected = selectedIds.includes(card.id);
            const disabled = !selected && selectedIds.length >= 5;
            return (
              <button
                key={card.id}
                type="button"
                disabled={disabled}
                onClick={() => toggleValue(card.id)}
                className={`rounded-xl border p-4 text-left transition-colors ${
                  selected
                    ? 'border-[#5B4D8A] bg-[#F2EFFA]'
                    : 'border-[#DCE4F0] bg-white hover:bg-[#FAFBFD] disabled:opacity-45'
                }`}
              >
                <span className="block text-lg font-semibold text-[#172130]">
                  {selected ? '✔ ' : ''}
                  {card.label}
                </span>
                <span className="mt-1 block text-sm text-[#435266]">{card.hint}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Why Each Matters */}
      {selectedIds.length > 0 && (
        <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6 space-y-4">
          <h2 className="font-display text-xl font-semibold text-[#172130]">
            2. Write one short line about why each matters (optional)
          </h2>
          <div className="space-y-4">
            {selectedIds.map((id) => {
              const card = VALUE_CARDS.find((c) => c.id === id);
              if (!card) return null;
              return (
                <div key={id}>
                  <label htmlFor={`val-${id}`} className="block text-base font-semibold text-[#172130]">
                    {card.label}
                  </label>
                  <input
                    id={`val-${id}`}
                    type="text"
                    value={reasons[id] ?? ''}
                    onChange={(e) =>
                      setReasons((prev) => ({ ...prev, [id]: e.target.value }))
                    }
                    placeholder={`Why does ${card.label.toLowerCase()} matter to you?`}
                    className="mt-1.5 w-full min-h-[46px] rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] px-4 py-2 text-base"
                  />
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={handleSaveValues}
              disabled={saving}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#2B5F9E] px-6 py-2.5 text-base font-semibold text-white hover:bg-[#214C80] disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4" />
              <span>{saving ? 'Building value sentences...' : 'Save Values & Generate Sentences'}</span>
            </button>
            {savedNotice && (
              <span className="inline-flex items-center gap-1.5 text-base font-medium text-emerald-800">
                <Check className="h-4 w-4 shrink-0" />
                <span>{savedNotice}</span>
              </span>
            )}
          </div>
        </section>
      )}

      {/* Generated Usable Sentences */}
      {generated.length > 0 && (
        <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6 space-y-4">
          <h2 className="font-display text-xl font-semibold text-[#172130]">
            Your Value-Based Sentences
          </h2>
          <div className="space-y-4">
            {generated.map((entry) => (
              <div key={entry.id} className="rounded-xl bg-[#EEF4FB] p-4 space-y-1.5">
                <p className="font-display text-lg font-bold text-[#1C3B63]">{entry.label}</p>
                <p className="text-base text-[#172130]">
                  <strong>Statement:</strong> “{entry.generatedStatement}”
                </p>
                <p className="text-base text-[#314155]">
                  <strong>Gentle boundary / ask:</strong> “{entry.boundaryAsk}”
                </p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
