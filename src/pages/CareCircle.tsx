import React, { useMemo, useState } from 'react';
import {
  UserPlus,
  Trash2,
  Mail,
  Copy,
  Download,
  Check,
  ShieldCheck,
  Info,
} from 'lucide-react';
import {
  buildMailtoHref,
  buildSharePacketText,
  downloadTextFile,
} from '../backend/sharing';
import { calculateWeeklyTrends } from '../backend/trendsEngine';
import {
  CareCircleContact,
  CareRole,
  ChatSession,
  CommunicationSummary,
  CounsellorDemoNote,
  DailyCheckin,
  EmotionEntry,
  GoalItem,
  InsightItem,
  SharedPacketLog,
  SpeechPrepItem,
  UserProfile,
  ValueEntry,
} from '../backend/types';

interface CareCircleProps {
  profile: UserProfile | null;
  contacts: CareCircleContact[];
  sharedPackets: SharedPacketLog[];
  counsellorNotes: CounsellorDemoNote[];
  summaries: CommunicationSummary[];
  checkins: DailyCheckin[];
  emotionEntries: EmotionEntry[];
  values: ValueEntry[];
  goals: GoalItem[];
  speechPreps: SpeechPrepItem[];
  sessions: ChatSession[];
  insights: InsightItem[];
  onAcceptConsent: () => Promise<void>;
  onToggleProfessionalAccess?: (authorised: boolean) => Promise<void>;
  onSaveContact: (contact: CareCircleContact) => Promise<void>;
  onDeleteContact: (id: string) => Promise<void>;
  onLogSharedPacket: (packet: SharedPacketLog) => Promise<void>;
  onDeleteSharedPacket: (id: string) => Promise<void>;
  onOpenProDemo: () => void;
}

const ROLES: CareRole[] = [
  'Doctor',
  'Counsellor',
  'Teacher',
  'Parent or Guardian',
  'Other Trusted Person',
];

export const CareCircle: React.FC<CareCircleProps> = ({
  profile,
  contacts,
  sharedPackets,
  counsellorNotes,
  summaries,
  checkins,
  emotionEntries,
  values,
  goals,
  speechPreps,
  sessions,
  insights,
  onAcceptConsent,
  onToggleProfessionalAccess,
  onSaveContact,
  onDeleteContact,
  onLogSharedPacket,
  onDeleteSharedPacket,
  onOpenProDemo,
}) => {
  const [consentBypassedLocally, setConsentBypassedLocally] = useState(false);
  const hasConsent = Boolean(profile?.hasAcceptedCareCircleConsent || consentBypassedLocally);

  // Add contact form
  const [name, setName] = useState('');
  const [role, setRole] = useState<CareRole>('Counsellor');
  const [contactInfo, setContactInfo] = useState('');
  const [note, setNote] = useState('');

  // Share packet builder selections
  const [recipientId, setRecipientId] = useState(contacts[0]?.id ?? '');
  const [includeSummary, setIncludeSummary] = useState(true);
  const [selectedEmotionIds, setSelectedEmotionIds] = useState<string[]>(() =>
    emotionEntries.filter((e) => e.includeInSharePacket).map((e) => e.id)
  );
  const [includePreferences, setIncludePreferences] = useState(true);
  const [includeValues, setIncludeValues] = useState(true);
  const [includeGoals, setIncludeGoals] = useState(true);
  const [selectedPrepIds, setSelectedPrepIds] = useState<string[]>(() =>
    speechPreps.filter((p) => p.includeInSharePacket).map((p) => p.id)
  );
  const [includeApprovedInsights, setIncludeApprovedInsights] = useState(true);

  const approvedInsights = useMemo(
    () => insights.filter((i) => !i.hiddenByUser && i.approvedToShare),
    [insights]
  );

  const rememberedMessages = useMemo(
    () =>
      sessions.flatMap((s) =>
        s.messages.filter((m) => m.remembered)
      ),
    [sessions]
  );
  const [selectedMessageIds, setSelectedMessageIds] = useState<string[]>(() =>
    rememberedMessages.map((m) => m.id)
  );

  const weeklyTrends = useMemo(
    () =>
      calculateWeeklyTrends({
        checkins,
        thresholdPercent: profile?.attentionThresholdPercent ?? 15,
      }),
    [checkins, profile?.attentionThresholdPercent]
  );

  const [includeTrendSummary, setIncludeTrendSummary] = useState(false);

  const activeRecipient =
    contacts.find((c) => c.id === recipientId) ?? contacts[0] ?? null;

  const generatedPacket = useMemo(
    () =>
      buildSharePacketText({
        recipient: activeRecipient,
        profile,
        latestSummary: summaries[0] ?? null,
        checkins,
        emotionEntries,
        values,
        goals,
        speechPreps,
        sessions,
        approvedInsights,
        selections: {
          includeSummary,
          selectedEmotionIds,
          includePreferences,
          includeValues,
          includeGoals,
          selectedPrepIds,
          includeApprovedInsights,
          selectedMessageIds,
        },
      }),
    [
      activeRecipient,
      profile,
      summaries,
      checkins,
      emotionEntries,
      values,
      goals,
      speechPreps,
      sessions,
      approvedInsights,
      includeSummary,
      selectedEmotionIds,
      includePreferences,
      includeValues,
      includeGoals,
      selectedPrepIds,
      includeApprovedInsights,
      selectedMessageIds,
    ]
  );

  const [editedPacketText, setEditedPacketText] = useState<string | null>(null);
  const trendAppendix = includeTrendSummary
    ? `\n\n--- SELF-REPORTED WEEKLY INDICATORS (USER-REVIEWED) ---\n` +
      `Reporting period: ${weeklyTrends.currentPeriodLabel} vs ${weeklyTrends.previousPeriodLabel}\n` +
      `Check-in consistency: ${weeklyTrends.daysCheckedLast7}/7 days\n` +
      `Stress trend: ${weeklyTrends.comparisons.stress.statement}\n` +
      `Comfort trend: ${weeklyTrends.comparisons.comfort.statement}\n` +
      (weeklyTrends.attentionFlag.triggered
        ? `User-shared attention note: ${weeklyTrends.attentionFlag.headline} (${weeklyTrends.attentionFlag.reason})\n`
        : '') +
      `Disclaimer: Self-reported check-in data only, not a medical diagnosis.`
    : '';
  const previewText = editedPacketText ?? `${generatedPacket.packetText}${trendAppendix}`;

  const [shareConfirmation, setShareConfirmation] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  if (!hasConsent) {
    return (
      <div className="mx-auto max-w-2xl space-y-6 py-4">
        <div className="rounded-2xl border border-[#DCE4F0] bg-white p-8 space-y-5">
          <div className="flex items-center gap-3 text-[#2B5F9E]">
            <ShieldCheck className="h-7 w-7 shrink-0" />
            <h1 className="font-display text-2xl font-bold text-[#172130]">
              Before You Use Care Circle
            </h1>
          </div>
          <div className="space-y-3 text-base leading-relaxed text-[#314155]">
            <p>
              Care Circle lets you keep a list of doctors, counsellors, teachers, parents, or
              trusted adults and prepare a communication packet when <strong>you</strong> want to
              share it.
            </p>
            <p>
              <strong>Your data stays on this device:</strong> CalmBridge AI never uploads your
              notes or sends messages automatically.
            </p>
            <p>
              When you build a share packet, you tick every section, preview the exact text, and
              decide whether to open your own email app, copy it, or save a text file.
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              setConsentBypassedLocally(true);
              await onAcceptConsent();
            }}
            className="min-h-[48px] rounded-xl bg-[#2B5F9E] px-6 py-3 text-base font-semibold text-white hover:bg-[#214C80]"
          >
            I understand — open Care Circle
          </button>
        </div>
      </div>
    );
  }

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const newContact: CareCircleContact = {
      id: `contact-${Date.now()}`,
      name: name.trim(),
      role,
      contactInfo: contactInfo.trim(),
      note: note.trim(),
      createdAt: new Date().toISOString(),
    };
    await onSaveContact(newContact);
    setRecipientId(newContact.id);
    setName('');
    setContactInfo('');
    setNote('');
  };

  const recordShareAction = async (method: SharedPacketLog['method']) => {
    if (!activeRecipient) return;
    await onLogSharedPacket({
      id: `pkt-${Date.now()}`,
      createdAt: new Date().toISOString(),
      recipientId: activeRecipient.id,
      recipientName: activeRecipient.name,
      recipientRole: activeRecipient.role,
      method,
      includedSections: generatedPacket.includedSections,
      packetText: previewText,
    });
    setShareConfirmation(
      'Nothing leaves this device until you press Send in your own email app (or hand over your copied/downloaded text).'
    );
  };

  const mailtoHref = buildMailtoHref(
    activeRecipient?.contactInfo ?? '',
    `CalmBridge AI Communication Packet from ${profile?.displayName || 'User'}`,
    previewText
  );

  const hasGuardianInCircle = contacts.some((c) => c.role === 'Parent or Guardian');

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#172130]">Care Circle</h1>
          <p className="mt-1 text-base text-[#435266]">
            Trusted doctors, counsellors, teachers, and family — you control every word shared.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenProDemo}
          className="min-h-[44px] rounded-xl border border-[#D4CBEB] bg-[#F2EFFA] px-4 py-2 text-sm font-semibold text-[#322952] hover:bg-[#E7E1F6] whitespace-nowrap"
        >
          Open Professional View (Demo)
        </button>
      </div>

      {/* Gentle Under-18 Prompt */}
      {(profile?.ageGroup === 'under18' || (!hasGuardianInCircle && contacts.length === 0)) && (
        <div className="flex items-start gap-3 rounded-xl border border-[#B8CCE6] bg-[#EEF4FB] p-4 text-base text-[#1C3B63]">
          <Info className="mt-0.5 h-5 w-5 shrink-0" />
          <span>
            {profile?.ageGroup === 'under18'
              ? 'Since you noted you are under 18, we gently encourage including a parent, guardian, or another trusted adult in your Care Circle.'
              : 'Tip: If you are under 18, consider adding a parent, guardian, or trusted teacher to your Care Circle.'}
          </span>
        </div>
      )}

      {/* Professional Dashboard Consent & Access Revocation Control */}
      {onToggleProfessionalAccess && (
        <section className="rounded-2xl border border-[#DCE4F0] bg-white p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#172130]">
              Professional Dashboard Access:{' '}
              <span className={profile?.professionalAccessAuthorised ? 'text-emerald-800' : 'text-[#435266]'}>
                {profile?.professionalAccessAuthorised ? 'Authorised' : 'Not authorised'}
              </span>
            </h2>
            <p className="text-sm text-[#435266]">
              When authorised, Professional View shows structured weekly check-in trends and
              opted-in summaries — private chat transcripts remain excluded by default.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onToggleProfessionalAccess(!profile?.professionalAccessAuthorised)}
            className={`min-h-[42px] rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap shrink-0 ${
              profile?.professionalAccessAuthorised
                ? 'border border-red-200 bg-white text-red-700 hover:bg-red-50'
                : 'bg-[#2B5F9E] text-white hover:bg-[#214C80]'
            }`}
          >
            {profile?.professionalAccessAuthorised
              ? 'Revoke Professional Access'
              : 'Authorise Professional Access'}
          </button>
        </section>
      )}

      {/* Suggested Notification for Sustained Change (Never auto-sent) */}
      {weeklyTrends.attentionFlag.triggered && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 space-y-2">
          <p className="text-base font-semibold text-amber-950">
            Suggested discussion prompt (stays local unless you choose to include it)
          </p>
          <p className="text-sm text-amber-900">
            {weeklyTrends.attentionFlag.headline} ({weeklyTrends.attentionFlag.reason})
          </p>
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-amber-950">
            <input
              type="checkbox"
              checked={includeTrendSummary}
              onChange={(e) => {
                setIncludeTrendSummary(e.target.checked);
                setEditedPacketText(null);
              }}
              className="h-4 w-4 accent-[#2B5F9E]"
            />
            <span>Include weekly trend summary & attention note in my Share Packet</span>
          </label>
        </section>
      )}

      {/* Counsellor Note Returned from Professional View Demo */}
      {counsellorNotes.length > 0 && (
        <section className="rounded-2xl border border-[#D4CBEB] bg-[#F2EFFA] p-5 space-y-2">
          <h2 className="font-display text-lg font-semibold text-[#322952]">
            A note from your counsellor (demo)
          </h2>
          {counsellorNotes.map((n) => (
            <p key={n.id} className="text-base text-[#172130]">
              {n.noteText}{' '}
              <span className="text-xs text-[#4C4270] tabular-nums">
                ({new Date(n.createdAt).toLocaleDateString()})
              </span>
            </p>
          ))}
        </section>
      )}

      {/* Add Care Circle Contact */}
      <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6 space-y-4">
        <h2 className="font-display text-xl font-semibold text-[#172130]">
          1. Your Care Circle People ({contacts.length})
        </h2>

        {contacts.length > 0 && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {contacts.map((c) => (
              <div
                key={c.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-4"
              >
                <div>
                  <p className="font-semibold text-[#172130]">{c.name}</p>
                  <p className="text-sm text-[#2B5F9E]">
                    {c.role}
                    {c.contactInfo ? ` · ${c.contactInfo}` : ''}
                  </p>
                  {c.note && <p className="mt-1 text-sm text-[#435266]">{c.note}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteContact(c.id)}
                  aria-label={`Remove ${c.name}`}
                  className="min-h-[38px] rounded-lg px-2 py-1 text-red-700 hover:bg-red-50"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={handleAddContact} className="grid grid-cols-1 gap-3 pt-3 border-t border-[#EEF2F7] sm:grid-cols-2">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name (e.g. Dr. Nair / Ms. Rao)"
            aria-label="Contact name"
            className="min-h-[46px] rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] px-3.5 py-2 text-base"
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as CareRole)}
            aria-label="Contact role"
            className="min-h-[46px] rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] px-3.5 py-2 text-base"
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={contactInfo}
            onChange={(e) => setContactInfo(e.target.value)}
            placeholder="Email or phone (optional)"
            aria-label="Contact email or phone"
            className="min-h-[46px] rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] px-3.5 py-2 text-base"
          />
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional note (e.g. School counsellor)"
            aria-label="Contact note"
            className="min-h-[46px] rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] px-3.5 py-2 text-base"
          />
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={!name.trim()}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#2B5F9E] px-5 py-2.5 text-base font-semibold text-white hover:bg-[#214C80] disabled:opacity-50"
            >
              <UserPlus className="h-4 w-4" />
              <span>Add to Care Circle</span>
            </button>
          </div>
        </form>
      </section>

      {/* Share Packet Builder */}
      <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6 space-y-5">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#172130]">
            2. Share Packet Builder
          </h2>
          <p className="mt-1 text-sm text-[#435266]">
            Tick exactly what you want to include, preview and edit the text, then choose how to
            share.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 text-base">
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={includeSummary}
              onChange={(e) => {
                setIncludeSummary(e.target.checked);
                setEditedPacketText(null);
              }}
              className="h-5 w-5 accent-[#2B5F9E]"
            />
            <span>Communication Summary</span>
          </label>
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={includePreferences}
              onChange={(e) => {
                setIncludePreferences(e.target.checked);
                setEditedPacketText(null);
              }}
              className="h-5 w-5 accent-[#2B5F9E]"
            />
            <span>Communication Preferences</span>
          </label>
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={includeValues}
              onChange={(e) => {
                setIncludeValues(e.target.checked);
                setEditedPacketText(null);
              }}
              className="h-5 w-5 accent-[#2B5F9E]"
            />
            <span>My Values ({values.length})</span>
          </label>
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={includeGoals}
              onChange={(e) => {
                setIncludeGoals(e.target.checked);
                setEditedPacketText(null);
              }}
              className="h-5 w-5 accent-[#2B5F9E]"
            />
            <span>My Goals ({goals.length})</span>
          </label>
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={includeApprovedInsights}
              onChange={(e) => {
                setIncludeApprovedInsights(e.target.checked);
                setEditedPacketText(null);
              }}
              className="h-5 w-5 accent-[#5B4D8A]"
            />
            <span>Approved Insights ({approvedInsights.length})</span>
          </label>
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={includeTrendSummary}
              onChange={(e) => {
                setIncludeTrendSummary(e.target.checked);
                setEditedPacketText(null);
              }}
              className="h-5 w-5 accent-[#2B5F9E]"
            />
            <span>Weekly Check-In Trends</span>
          </label>
        </div>

        {speechPreps.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-sm font-semibold text-[#172130]">
              Include Prepared Conversations (only included if ticked):
            </p>
            <div className="flex flex-wrap gap-3">
              {speechPreps.map((prep) => (
                <label key={prep.id} className="inline-flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedPrepIds.includes(prep.id)}
                    onChange={(e) => {
                      setSelectedPrepIds((prev) =>
                        e.target.checked ? [...prev, prep.id] : prev.filter((x) => x !== prep.id)
                      );
                      setEditedPacketText(null);
                    }}
                    className="h-4 w-4 accent-[#2B5F9E]"
                  />
                  <span>
                    {prep.situationLabel}
                    {prep.withWhom ? ` (${prep.withWhom})` : ''}
                  </span>
                </label>
              ))}
            </div>
          </div>
        )}

        {emotionEntries.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-sm font-semibold text-[#172130]">Include Feelings Case Files:</p>
            <div className="flex flex-wrap gap-3">
              {emotionEntries.map((entry) => (
                <label key={entry.id} className="inline-flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedEmotionIds.includes(entry.id)}
                    onChange={(e) => {
                      setSelectedEmotionIds((prev) =>
                        e.target.checked ? [...prev, entry.id] : prev.filter((x) => x !== entry.id)
                      );
                      setEditedPacketText(null);
                    }}
                    className="h-4 w-4 accent-[#2B5F9E]"
                  />
                  <span>
                    {entry.weather} ({entry.chosenFeelings[0] || 'Unsure'})
                  </span>
                </label>
              ))}
            </div>
          </div>
        )}

        {rememberedMessages.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-sm font-semibold text-[#172130]">Include Remembered Chat Messages:</p>
            <div className="flex flex-wrap gap-3">
              {rememberedMessages.map((msg) => (
                <label key={msg.id} className="inline-flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedMessageIds.includes(msg.id)}
                    onChange={(e) => {
                      setSelectedMessageIds((prev) =>
                        e.target.checked ? [...prev, msg.id] : prev.filter((x) => x !== msg.id)
                      );
                      setEditedPacketText(null);
                    }}
                    className="h-4 w-4 accent-[#2B5F9E]"
                  />
                  <span>{msg.content.slice(0, 45)}...</span>
                </label>
              ))}
            </div>
          </div>
        )}

        {/* Recipient selector */}
        <div>
          <label htmlFor="packetRecipient" className="block text-base font-semibold text-[#172130]">
            Choose Recipient
          </label>
          {contacts.length === 0 ? (
            <p className="mt-1 text-sm text-[#435266]">
              Add a person in Section 1 above before sending or logging a packet.
            </p>
          ) : (
            <select
              id="packetRecipient"
              value={activeRecipient?.id || ''}
              onChange={(e) => {
                setRecipientId(e.target.value);
                setEditedPacketText(null);
              }}
              className="mt-1.5 w-full max-w-md min-h-[46px] rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] px-3.5 py-2 text-base"
            >
              {contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.role}) {c.contactInfo ? `· ${c.contactInfo}` : ''}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Editable Packet Preview */}
        <div>
          <label htmlFor="packetPreview" className="block text-base font-semibold text-[#172130]">
            Exact Packet Preview (editable)
          </label>
          <textarea
            id="packetPreview"
            rows={10}
            value={previewText}
            onChange={(e) => setEditedPacketText(e.target.value)}
            className="mt-2 w-full rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-4 font-mono text-sm leading-relaxed text-[#172130]"
          />
        </div>

        {/* Safe Sharing Controls */}
        <div className="flex flex-wrap gap-3">
          {mailtoHref && activeRecipient && (
            <a
              href={mailtoHref}
              onClick={() => recordShareAction('mailto')}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#2B5F9E] px-5 py-2.5 text-base font-semibold text-white hover:bg-[#214C80]"
            >
              <Mail className="h-4 w-4" />
              <span>Open in Email App (mailto:)</span>
            </a>
          )}

          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(previewText);
                setCopied(true);
                setTimeout(() => setCopied(false), 2500);
              } catch {
                // Ignore clipboard failure
              }
              await recordShareAction('clipboard');
            }}
            className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-[#DCE4F0] bg-white px-5 py-2.5 text-base font-medium text-[#172130] hover:bg-[#EEF4FB]"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            <span>{copied ? 'Copied Packet' : 'Copy Packet'}</span>
          </button>

          <button
            type="button"
            onClick={async () => {
              downloadTextFile('CalmBridge-Share-Packet.txt', previewText);
              await recordShareAction('download');
            }}
            className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-[#DCE4F0] bg-white px-5 py-2.5 text-base font-medium text-[#172130] hover:bg-[#EEF4FB]"
          >
            <Download className="h-4 w-4" />
            <span>Download .txt</span>
          </button>
        </div>

        {shareConfirmation && (
          <div role="status" className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-base font-medium text-emerald-900">
            {shareConfirmation}
          </div>
        )}
      </section>

      {/* Shared Packets Log */}
      <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6 space-y-4">
        <h2 className="font-display text-xl font-semibold text-[#172130]">
          Shared Packet Log ({sharedPackets.length})
        </h2>
        {sharedPackets.length === 0 ? (
          <p className="text-base text-[#435266]">No packets prepared or logged yet.</p>
        ) : (
          <div className="space-y-3">
            {sharedPackets.map((pkt) => (
              <div
                key={pkt.id}
                className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EEF2F7] pb-3 last:border-b-0"
              >
                <div>
                  <p className="font-semibold text-[#172130]">
                    Prepared for {pkt.recipientName} ({pkt.recipientRole}) · via {pkt.method}
                  </p>
                  <p className="text-sm text-[#435266] tabular-nums">
                    {new Date(pkt.createdAt).toLocaleString()} · Sections:{' '}
                    {pkt.includedSections.join(', ') || 'Custom text'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteSharedPacket(pkt.id)}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-lg px-3 py-1 text-sm text-red-700 hover:bg-red-50"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Delete log</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Honest Future Work Note */}
      <section className="rounded-2xl border border-[#DCE4F0] bg-[#FAFBFD] p-5 text-sm text-[#435266]">
        <strong>Honest Prototype Note & Future Work:</strong> Because CalmBridge AI currently runs
        locally in your browser without a remote medical server, it cannot push live notifications
        to hospital or school portals. Future versions would add secure user accounts, consent-based
        professional dashboards, and encrypted sharing.
      </section>
    </div>
  );
};
