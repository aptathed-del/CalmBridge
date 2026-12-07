import React, { useState } from 'react';
import { Copy, Check, Plus, Sparkles, Trash2, Maximize2, Volume2 } from 'lucide-react';
import { generatePersonalisedCard } from '../backend/aiEngine';
import { hasSpeechSynthesis, speakAloud } from '../backend/voiceTools';
import { CommunicationCard, UserProfile } from '../backend/types';

interface CardsProps {
  cards: CommunicationCard[];
  profile: UserProfile | null;
  forceDemoMode: boolean;
  onSaveCard: (card: CommunicationCard) => Promise<void>;
  onDeleteCard: (id: string) => Promise<void>;
}

export const Cards: React.FC<CardsProps> = ({
  cards,
  profile,
  forceDemoMode,
  onSaveCard,
  onDeleteCard,
}) => {
  const [selectedCard, setSelectedCard] = useState<CommunicationCard | null>(cards[0] ?? null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [largeView, setLargeView] = useState(false);

  const [situationInput, setSituationInput] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [customMessage, setCustomMessage] = useState('');
  const [generating, setGenerating] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  const ttsSupported = hasSpeechSynthesis();
  const activeCard = selectedCard
    ? cards.find((c) => c.id === selectedCard.id) ?? cards[0] ?? null
    : cards[0] ?? null;

  const handleCopy = async (card: CommunicationCard) => {
    try {
      await navigator.clipboard.writeText(`${card.title}\n\n${card.message}`);
      setCopiedId(card.id);
      setTimeout(() => setCopiedId(null), 2500);
    } catch {
      setSaveFeedback('Clipboard copy is blocked here. You can select the card text directly.');
    }
  };

  const handleGenerateCard = async () => {
    if (!situationInput.trim()) return;
    setGenerating(true);
    setSaveFeedback(null);
    const result = await generatePersonalisedCard({
      situation: situationInput,
      profile,
      forceDemoMode,
    });
    setCustomTitle(result.title);
    setCustomMessage(result.message);
    setGenerating(false);
  };

  const handleSaveCustomCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTitle.trim() || !customMessage.trim()) return;

    const newCard: CommunicationCard = {
      id: `card-${Date.now()}`,
      title: customTitle.trim(),
      message: customMessage.trim(),
      category: situationInput.trim() ? 'ai-generated' : 'custom',
      createdAt: new Date().toISOString(),
    };

    await onSaveCard(newCard);
    setSelectedCard(newCard);
    setSituationInput('');
    setCustomTitle('');
    setCustomMessage('');
    setSaveFeedback('Card saved to your collection.');
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold text-[#172130]">Communication Cards</h1>
        <p className="mt-1 text-base text-[#435266]">
          Select a card to display in a large format, copy it, or play it aloud.
        </p>
      </div>

      {activeCard && (
        <section
          aria-label="Selected communication card"
          className={`rounded-2xl border-2 border-[#2B5F9E] bg-white p-8 sm:p-10 ${
            largeView ? 'fixed inset-4 z-50 flex flex-col justify-between shadow-2xl overflow-y-auto' : ''
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-semibold text-[#2B5F9E]">
              {activeCard.category === 'preset'
                ? 'Preset card'
                : activeCard.category === 'case-file'
                  ? 'From Feelings Case File'
                  : activeCard.category === 'ai-generated'
                    ? 'Personalised card'
                    : 'Custom card'}
            </span>
            <button
              type="button"
              onClick={() => setLargeView((prev) => !prev)}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] px-4 py-2 text-sm font-medium text-[#172130] hover:bg-[#EEF4FB] whitespace-nowrap"
            >
              <Maximize2 className="h-4 w-4" />
              <span>{largeView ? 'Exit full screen' : 'Full-screen display'}</span>
            </button>
          </div>

          <div className="my-6">
            <h2
              className={`font-display font-bold text-[#172130] ${
                largeView ? 'text-4xl sm:text-5xl' : 'text-3xl sm:text-4xl'
              }`}
            >
              {activeCard.title}
            </h2>
            <p
              className={`mt-4 leading-relaxed text-[#172130] ${
                largeView ? 'text-2xl sm:text-3xl' : 'text-xl sm:text-2xl'
              }`}
            >
              {activeCard.message}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={!ttsSupported}
              onClick={() => speakAloud(activeCard.message, 'normal')}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#5B4D8A] px-5 py-2.5 text-base font-semibold text-white hover:bg-[#493D70] disabled:opacity-50 whitespace-nowrap"
            >
              <Volume2 className="h-5 w-5" />
              <span>Play aloud</span>
            </button>
            <button
              type="button"
              onClick={() => handleCopy(activeCard)}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#2B5F9E] px-5 py-2.5 text-base font-semibold text-white hover:bg-[#214C80] whitespace-nowrap"
            >
              {copiedId === activeCard.id ? <Check className="h-5 w-5" /> : <Copy className="h-5 w-5" />}
              <span>{copiedId === activeCard.id ? 'Copied card text' : 'Copy card text'}</span>
            </button>
            {activeCard.category !== 'preset' && (
              <button
                type="button"
                onClick={() => onDeleteCard(activeCard.id)}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-red-200 bg-white px-4 py-2.5 text-base font-medium text-red-700 hover:bg-red-50 whitespace-nowrap"
              >
                <Trash2 className="h-4 w-4" />
                <span>Delete card</span>
              </button>
            )}
          </div>
        </section>
      )}

      {/* Card Grid */}
      <section>
        <h2 className="font-display text-xl font-semibold text-[#172130]">
          Available Cards ({cards.length})
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((card) => {
            const isSelected = activeCard?.id === card.id;
            return (
              <div
                key={card.id}
                className={`flex flex-col justify-between rounded-2xl border p-5 transition-colors ${
                  isSelected
                    ? 'border-[#2B5F9E] bg-[#EEF4FB]'
                    : 'border-[#DCE4F0] bg-white hover:bg-[#FAFBFD]'
                }`}
              >
                <button type="button" onClick={() => setSelectedCard(card)} className="text-left">
                  <p className="font-display text-lg font-bold text-[#172130]">{card.title}</p>
                  <p className="mt-2 text-base text-[#314155]">{card.message}</p>
                </button>
                <div className="mt-4 flex items-center justify-between pt-3 border-t border-[#E6ECF5] text-sm">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setSelectedCard(card)}
                      className="font-medium text-[#2B5F9E] hover:underline"
                    >
                      Show large
                    </button>
                    {ttsSupported && (
                      <button
                        type="button"
                        onClick={() => speakAloud(card.message, 'normal')}
                        className="font-medium text-[#5B4D8A] hover:underline"
                      >
                        Listen
                      </button>
                    )}
                  </div>
                  {card.category !== 'preset' && (
                    <button
                      type="button"
                      onClick={() => onDeleteCard(card.id)}
                      className="font-medium text-red-700 hover:underline"
                    >
                      Delete
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Generate / Create Personalised Card */}
      <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6 space-y-5">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#172130]">
            Create or Generate a Personalised Card
          </h2>
          <p className="mt-1 text-sm text-[#435266]">
            Describe a situation to draft a sentence, or write your own card directly.
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={situationInput}
            onChange={(e) => setSituationInput(e.target.value)}
            placeholder="e.g. Loud canteen makes it hard to order"
            className="flex-1 min-h-[46px] rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] px-4 py-2.5 text-base"
          />
          <button
            type="button"
            onClick={handleGenerateCard}
            disabled={generating || !situationInput.trim()}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#5B4D8A] px-5 py-2.5 text-base font-semibold text-white hover:bg-[#493D70] disabled:opacity-50 whitespace-nowrap"
          >
            <Sparkles className="h-4 w-4" />
            <span>{generating ? 'Drafting...' : 'Draft Card Text'}</span>
          </button>
        </div>

        <form onSubmit={handleSaveCustomCard} className="space-y-4 pt-2 border-t border-[#EEF2F7]">
          <div>
            <label htmlFor="cardTitle" className="block text-base font-medium text-[#172130]">
              Card Headline
            </label>
            <input
              id="cardTitle"
              type="text"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder="e.g. Please write down my options"
              className="mt-1.5 w-full min-h-[46px] rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] px-4 py-2.5 text-base"
            />
          </div>
          <div>
            <label htmlFor="cardMessage" className="block text-base font-medium text-[#172130]">
              Card Message
            </label>
            <textarea
              id="cardMessage"
              rows={2}
              value={customMessage}
              onChange={(e) => setCustomMessage(e.target.value)}
              placeholder="Write the clear sentence to display or play aloud..."
              className="mt-1.5 w-full rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-3.5 text-base"
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={!customTitle.trim() || !customMessage.trim()}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#2B5F9E] px-5 py-2.5 text-base font-semibold text-white hover:bg-[#214C80] disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              <span>Save Card</span>
            </button>
            {saveFeedback && (
              <span className="text-base font-medium text-emerald-800">{saveFeedback}</span>
            )}
          </div>
        </form>
      </section>
    </div>
  );
};
