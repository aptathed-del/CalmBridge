import React, { useState } from 'react';
import { Copy, Check, Mail, Download, X } from 'lucide-react';
import { buildMailtoHref, downloadTextFile } from '../backend/sharing';
import { CareCircleContact } from '../backend/types';

interface AskForHelpModalProps {
  isOpen: boolean;
  contacts: CareCircleContact[];
  defaultContactId?: string;
  displayName?: string;
  onClose: () => void;
  onGoToCareCircle: () => void;
}

export const AskForHelpModal: React.FC<AskForHelpModalProps> = ({
  isOpen,
  contacts,
  defaultContactId,
  displayName,
  onClose,
  onGoToCareCircle,
}) => {
  const [selectedId, setSelectedId] = useState(
    defaultContactId || contacts[0]?.id || ''
  );
  const [messageText, setMessageText] = useState(
    `Hi, this is ${displayName || 'me'}. I'm finding things hard right now. Can we talk when you have a quiet moment?`
  );
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const chosenContact =
    contacts.find((c) => c.id === selectedId) ?? contacts[0] ?? null;

  const mailtoHref = buildMailtoHref(
    chosenContact?.contactInfo ?? '',
    'Checking in — could we talk?',
    messageText
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(messageText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ask-help-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-[#DCE4F0] bg-white p-6 shadow-lg space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="ask-help-title" className="font-display text-xl font-bold text-[#172130]">
              Ask a Trusted Person for Help
            </h2>
            <p className="mt-1 text-sm text-[#435266]">
              CalmBridge AI only prepares this message. Nothing is sent until you press Send in your
              own app.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Ask for help window"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-[#DCE4F0] text-[#435266] hover:bg-[#F7F9FC]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {contacts.length > 0 ? (
          <div>
            <label htmlFor="helpRecipient" className="block text-sm font-semibold text-[#172130]">
              Choose person from your Care Circle
            </label>
            <select
              id="helpRecipient"
              value={chosenContact?.id || ''}
              onChange={(e) => setSelectedId(e.target.value)}
              className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] px-3.5 py-2 text-base text-[#172130]"
            >
              {contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.role}) {c.contactInfo ? `· ${c.contactInfo}` : ''}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="rounded-xl bg-[#EEF4FB] p-4 text-sm text-[#1C3B63] space-y-2">
            <p>You have not added anyone to your Care Circle yet.</p>
            <button
              type="button"
              onClick={() => {
                onClose();
                onGoToCareCircle();
              }}
              className="font-semibold underline"
            >
              Add a parent, teacher, doctor, or counsellor in Care Circle
            </button>
          </div>
        )}

        <div>
          <label htmlFor="helpMessageDraft" className="block text-sm font-semibold text-[#172130]">
            Your message (editable)
          </label>
          <textarea
            id="helpMessageDraft"
            rows={4}
            value={messageText}
            onChange={(e) => setMessageText(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-3.5 text-base text-[#172130]"
          />
        </div>

        <div className="flex flex-wrap gap-2.5 pt-2">
          {mailtoHref && (
            <a
              href={mailtoHref}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2B5F9E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#214C80] whitespace-nowrap"
            >
              <Mail className="h-4 w-4" />
              <span>Open in Email App</span>
            </a>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#DCE4F0] bg-white px-4 py-2 text-sm font-medium text-[#172130] hover:bg-[#EEF4FB] whitespace-nowrap"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            <span>{copied ? 'Copied' : 'Copy text'}</span>
          </button>
          <button
            type="button"
            onClick={() => downloadTextFile('Ask-for-help-message.txt', messageText)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#DCE4F0] bg-white px-4 py-2 text-sm font-medium text-[#172130] hover:bg-[#EEF4FB] whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            <span>Download .txt</span>
          </button>
        </div>
      </div>
    </div>
  );
};
