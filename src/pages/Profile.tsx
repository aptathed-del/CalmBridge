import React, { useEffect, useState } from 'react';
import { Check, Trash2, Sparkles, Upload, AlertCircle } from 'lucide-react';
import { getDefaultProfile } from '../backend/personalisation';
import { extractDocumentText } from '../backend/ragEngine';
import { SAMPLE_KB_DOCUMENTS } from '../knowledge_base/sample_resources';
import {
  CareCircleContact,
  CommunicationPreferences,
  InteractionStyle,
  KBDocument,
  ResponseLength,
  UserProfile,
} from '../backend/types';
import { ConfirmModal } from '../components/ConfirmModal';

interface ProfileProps {
  profile: UserProfile | null;
  contacts: CareCircleContact[];
  uploadedDocs: KBDocument[];
  onSaveProfile: (profileData: Omit<UserProfile, 'id' | 'updatedAt'>) => Promise<void>;
  onSaveKBDoc: (doc: KBDocument) => Promise<void>;
  onDeleteKBDoc: (id: string) => Promise<void>;
  onDeleteAllData: () => Promise<void>;
  onLoadSparkxDemo?: () => Promise<void>;
  onResetDemoData?: () => Promise<void>;
}

const PREFERENCE_OPTIONS: Array<{
  key: keyof CommunicationPreferences;
  label: string;
  description: string;
}> = [
  {
    key: 'shortSentences',
    label: 'Short sentences',
    description: 'Splits long replies into short, easy-to-read sentences.',
  },
  {
    key: 'simpleWords',
    label: 'Simple words',
    description: 'Uses everyday words instead of formal or complex terms.',
  },
  {
    key: 'stepByStep',
    label: 'Step-by-step instructions',
    description: 'Formats suggestions into numbered steps.',
  },
  {
    key: 'visualCards',
    label: 'Visual / communication cards',
    description: 'Suggests matching ready-to-show communication cards.',
  },
  {
    key: 'extraTime',
    label: 'Extra time to respond',
    description: 'Keeps pacing calm and untimed with no rushing.',
  },
  {
    key: 'examples',
    label: 'Include examples',
    description: 'Adds a concrete sentence you can say or show.',
  },
  {
    key: 'minimalAnimation',
    label: 'Minimal animation',
    description: 'Turns off optional breathing circle animations.',
  },
];

const SYNTHETIC_SAMPLE_PROFILE: Omit<UserProfile, 'id' | 'updatedAt'> = {
  displayName: 'Aarav (Synthetic Demo Profile)',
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
    'Noisy classrooms or fast group work make it hard to speak quickly. Written notes and a few extra seconds help me stay calm.',
  personalGoalsText:
    'Ask for a short break politely when overwhelmed; Share what I need before school meetings.',
  helpfulApproaches:
    'Give me one step at a time, offer options rather than rushing, and let me show a card or written note.',
  hasSeenPrivacyNotice: true,
  isSampleProfile: true,
};

export const Profile: React.FC<ProfileProps> = ({
  profile,
  contacts,
  uploadedDocs,
  onSaveProfile,
  onSaveKBDoc,
  onDeleteKBDoc,
  onDeleteAllData,
  onLoadSparkxDemo,
  onResetDemoData,
}) => {
  const initial = profile ?? getDefaultProfile();

  const [displayName, setDisplayName] = useState(profile ? initial.displayName : '');
  const [ageGroup, setAgeGroup] = useState<NonNullable<UserProfile['ageGroup']>>(
    initial.ageGroup ?? 'prefer_not_to_say'
  );
  const [preferences, setPreferences] = useState<CommunicationPreferences>(initial.preferences);
  const [responseLength, setResponseLength] = useState<ResponseLength>(initial.responseLength);
  const [interactionStyle, setInteractionStyle] = useState<InteractionStyle>(
    initial.interactionStyle
  );
  const [supportRequirements, setSupportRequirements] = useState(initial.supportRequirements);
  const [personalGoalsText, setPersonalGoalsText] = useState(initial.personalGoalsText);
  const [helpfulApproaches, setHelpfulApproaches] = useState(initial.helpfulApproaches);
  const [trustedContactId, setTrustedContactId] = useState(initial.trustedContactId ?? '');
  const [attentionThresholdPercent, setAttentionThresholdPercent] = useState(
    initial.attentionThresholdPercent ?? 15
  );
  const [isSampleProfile, setIsSampleProfile] = useState(initial.isSampleProfile);

  const [saving, setSaving] = useState(false);
  const [loadingSparkxDemo, setLoadingSparkxDemo] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);
  const [showDeleteModal, setShowDeleteModal] = useState(false);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName);
      setAgeGroup(profile.ageGroup ?? 'prefer_not_to_say');
      setPreferences(profile.preferences);
      setResponseLength(profile.responseLength);
      setInteractionStyle(profile.interactionStyle);
      setSupportRequirements(profile.supportRequirements);
      setPersonalGoalsText(profile.personalGoalsText);
      setHelpfulApproaches(profile.helpfulApproaches);
      setTrustedContactId(profile.trustedContactId ?? '');
      setAttentionThresholdPercent(profile.attentionThresholdPercent ?? 15);
      setIsSampleProfile(profile.isSampleProfile);
    }
  }, [profile]);

  const togglePref = (key: keyof CommunicationPreferences) => {
    setPreferences((prev) => ({ ...prev, [key]: !prev[key] }));
    setIsSampleProfile(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMessage(null);
    await onSaveProfile({
      displayName: displayName.trim() || 'Friend',
      ageGroup,
      preferences,
      responseLength,
      interactionStyle,
      supportRequirements: supportRequirements.trim(),
      personalGoalsText: personalGoalsText.trim(),
      helpfulApproaches: helpfulApproaches.trim(),
      trustedContactId: trustedContactId || undefined,
      hasSeenPrivacyNotice: profile?.hasSeenPrivacyNotice ?? true,
      hasAcceptedCareCircleConsent: profile?.hasAcceptedCareCircleConsent,
      professionalAccessAuthorised: profile?.professionalAccessAuthorised,
      attentionThresholdPercent,
      analysisEnabled: profile?.analysisEnabled ?? true,
      isSampleProfile,
    });
    setSaving(false);
    setStatusMessage(
      'Profile saved. Bridge, Daily Check-in, and Prepare to Speak will adapt to these choices.'
    );
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadError(null);
    setUploadSuccess(null);

    try {
      const extracted = await extractDocumentText(file);
      const newDoc: KBDocument = {
        id: `user-kb-${Date.now()}`,
        title: file.name.replace(/\.[^.]+$/, ''),
        sourceName: `Uploaded file: ${file.name}`,
        documentRef: `USER-${new Date().toISOString().slice(0, 10)}`,
        status: 'User-provided',
        content: extracted.text,
        fileType: extracted.fileType,
        createdAt: new Date().toISOString(),
      };
      await onSaveKBDoc(newDoc);
      setUploadSuccess(`Added "${file.name}" (${extracted.fileType.toUpperCase()}) to Knowledge Base.`);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Could not read that file.');
    }
  };

  const handleLoadSample = async () => {
    if (onLoadSparkxDemo) {
      setLoadingSparkxDemo(true);
      await onLoadSparkxDemo();
      setLoadingSparkxDemo(false);
      setStatusMessage(
        'Loaded full 14-day SparkX Synthetic Demo Dataset (+20% stress, +15% comfort, goals, prep notes, and authorised demo clinician view).'
      );
      return;
    }

    setDisplayName(SYNTHETIC_SAMPLE_PROFILE.displayName);
    setAgeGroup(SYNTHETIC_SAMPLE_PROFILE.ageGroup!);
    setPreferences(SYNTHETIC_SAMPLE_PROFILE.preferences);
    setResponseLength(SYNTHETIC_SAMPLE_PROFILE.responseLength);
    setInteractionStyle(SYNTHETIC_SAMPLE_PROFILE.interactionStyle);
    setSupportRequirements(SYNTHETIC_SAMPLE_PROFILE.supportRequirements);
    setPersonalGoalsText(SYNTHETIC_SAMPLE_PROFILE.personalGoalsText);
    setHelpfulApproaches(SYNTHETIC_SAMPLE_PROFILE.helpfulApproaches);
    setIsSampleProfile(true);

    setSaving(true);
    await onSaveProfile(SYNTHETIC_SAMPLE_PROFILE);
    setSaving(false);
    setStatusMessage(
      'Loaded Synthetic Demo Profile. No real personal or medical information was used.'
    );
  };

  const handleConfirmDeleteAll = async () => {
    setShowDeleteModal(false);
    await onDeleteAllData();
    const blank = getDefaultProfile();
    setDisplayName('');
    setAgeGroup('prefer_not_to_say');
    setPreferences(blank.preferences);
    setResponseLength(blank.responseLength);
    setInteractionStyle(blank.interactionStyle);
    setSupportRequirements('');
    setPersonalGoalsText('');
    setHelpfulApproaches('');
    setTrustedContactId('');
    setIsSampleProfile(false);
    setStatusMessage('All saved data on this device has been deleted.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#172130]">Profile</h1>
          <p className="mt-1 text-base text-[#435266]">
            Set how Bridge communicates with you. We do not collect sensitive medical records.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={loadingSparkxDemo}
            onClick={handleLoadSample}
            className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-[#D4CBEB] bg-[#F2EFFA] px-4 py-2.5 text-base font-medium text-[#322952] hover:bg-[#E7E1F6] whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <Sparkles className="h-4 w-4" />
            <span>{loadingSparkxDemo ? 'Loading Demo Dataset...' : 'Load SparkX Demo Dataset'}</span>
          </button>
          {isSampleProfile && onResetDemoData && (
            <button
              type="button"
              onClick={async () => {
                await onResetDemoData();
                setStatusMessage('Synthetic demo dataset cleared cleanly.');
              }}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-[#DCE4F0] bg-white px-4 py-2.5 text-sm font-medium text-[#314155] hover:bg-[#FAFBFD]"
            >
              Reset Demo Data
            </button>
          )}
        </div>
      </div>

      {isSampleProfile && (
        <div className="rounded-xl border border-[#D4CBEB] bg-[#F2EFFA] px-4 py-3 text-sm font-medium text-[#322952]">
          SparkX Synthetic Demo Dataset active — reproducible, resettable synthetic records only (never mixed with real user data).
        </div>
      )}

      {statusMessage && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-base font-medium text-emerald-900"
        >
          <Check className="h-5 w-5 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6 grid grid-cols-1 gap-5 md:grid-cols-2">
          <div>
            <label htmlFor="displayName" className="block font-display text-lg font-semibold text-[#172130]">
              Display Name
            </label>
            <input
              id="displayName"
              type="text"
              value={displayName}
              onChange={(e) => {
                setDisplayName(e.target.value);
                setIsSampleProfile(false);
              }}
              placeholder="e.g. Maya"
              className="mt-2 w-full min-h-[46px] rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] px-4 py-2 text-base"
            />
          </div>

          <div>
            <label htmlFor="ageGroup" className="block font-display text-lg font-semibold text-[#172130]">
              Age group (optional)
            </label>
            <select
              id="ageGroup"
              value={ageGroup}
              onChange={(e) => {
                setAgeGroup(e.target.value as NonNullable<UserProfile['ageGroup']>);
                setIsSampleProfile(false);
              }}
              className="mt-2 w-full min-h-[46px] rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] px-4 py-2 text-base"
            >
              <option value="prefer_not_to_say">Prefer not to say</option>
              <option value="under18">Under 18 (shows Care Circle guardian prompt)</option>
              <option value="adult">18 or older</option>
            </select>
          </div>
        </section>

        <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6">
          <h2 className="font-display text-lg font-semibold text-[#172130]">
            Communication Preferences
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {PREFERENCE_OPTIONS.map((opt) => {
              const checked = preferences[opt.key];
              return (
                <label
                  key={opt.key}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${
                    checked
                      ? 'border-[#2B5F9E] bg-[#EEF4FB]'
                      : 'border-[#DCE4F0] bg-white hover:bg-[#FAFBFD]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => togglePref(opt.key)}
                    className="mt-1 h-5 w-5 shrink-0 accent-[#2B5F9E]"
                  />
                  <div>
                    <span className="block text-base font-semibold text-[#172130]">
                      {opt.label}
                    </span>
                    <span className="block text-sm text-[#435266]">{opt.description}</span>
                  </div>
                </label>
              );
            })}
          </div>
        </section>

        <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-[#DCE4F0] bg-white p-6 space-y-2.5">
            <h2 className="font-display text-lg font-semibold text-[#172130]">
              Response Length
            </h2>
            {(
              [
                { id: 'short', label: 'Short (up to 3 sentences)' },
                { id: 'medium', label: 'Medium (up to 5–6 sentences)' },
                { id: 'detailed', label: 'Detailed (up to 10 sentences)' },
              ] as const
            ).map((item) => (
              <label
                key={item.id}
                className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 ${
                  responseLength === item.id
                    ? 'border-[#2B5F9E] bg-[#EEF4FB] font-semibold'
                    : 'border-[#DCE4F0] bg-white'
                }`}
              >
                <input
                  type="radio"
                  name="responseLength"
                  value={item.id}
                  checked={responseLength === item.id}
                  onChange={() => {
                    setResponseLength(item.id);
                    setIsSampleProfile(false);
                  }}
                  className="h-5 w-5 accent-[#2B5F9E]"
                />
                <span className="text-base">{item.label}</span>
              </label>
            ))}
          </div>

          <div className="rounded-2xl border border-[#DCE4F0] bg-white p-6 space-y-2.5">
            <h2 className="font-display text-lg font-semibold text-[#172130]">
              Interaction Style
            </h2>
            {(
              [
                { id: 'gentle', label: 'Gentle — calm, unhurried, reassuring' },
                { id: 'direct', label: 'Direct — clear, minimal extra words' },
                { id: 'encouraging', label: 'Encouraging — warm and supportive' },
              ] as const
            ).map((item) => (
              <label
                key={item.id}
                className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 ${
                  interactionStyle === item.id
                    ? 'border-[#2B5F9E] bg-[#EEF4FB] font-semibold'
                    : 'border-[#DCE4F0] bg-white'
                }`}
              >
                <input
                  type="radio"
                  name="interactionStyle"
                  value={item.id}
                  checked={interactionStyle === item.id}
                  onChange={() => {
                    setInteractionStyle(item.id);
                    setIsSampleProfile(false);
                  }}
                  className="h-5 w-5 accent-[#2B5F9E]"
                />
                <span className="text-base">{item.label}</span>
              </label>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6 space-y-5">
          <div>
            <label htmlFor="supportRequirements" className="block font-display text-lg font-semibold text-[#172130]">
              Support Needs
            </label>
            <textarea
              id="supportRequirements"
              rows={2}
              value={supportRequirements}
              onChange={(e) => {
                setSupportRequirements(e.target.value);
                setIsSampleProfile(false);
              }}
              placeholder="What situations feel harder or what helps you communicate?"
              className="mt-2 w-full rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-3.5 text-base"
            />
          </div>

          <div>
            <label htmlFor="helpfulApproaches" className="block font-display text-lg font-semibold text-[#172130]">
              Helpful Approaches
            </label>
            <textarea
              id="helpfulApproaches"
              rows={2}
              value={helpfulApproaches}
              onChange={(e) => {
                setHelpfulApproaches(e.target.value);
                setIsSampleProfile(false);
              }}
              placeholder="e.g. Give one instruction at a time; let me type instead of speaking"
              className="mt-2 w-full rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-3.5 text-base"
            />
          </div>

          <div>
            <label htmlFor="personalGoalsText" className="block font-display text-lg font-semibold text-[#172130]">
              Personal Goals
            </label>
            <textarea
              id="personalGoalsText"
              rows={2}
              value={personalGoalsText}
              onChange={(e) => {
                setPersonalGoalsText(e.target.value);
                setIsSampleProfile(false);
              }}
              placeholder="Separate goals with a semicolon (;)"
              className="mt-2 w-full rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-3.5 text-base"
            />
          </div>

          {contacts.length > 0 && (
            <div>
              <label htmlFor="trustedContactId" className="block font-display text-lg font-semibold text-[#172130]">
                Pre-selected contact for &ldquo;Ask for help&rdquo; (optional)
              </label>
              <select
                id="trustedContactId"
                value={trustedContactId}
                onChange={(e) => setTrustedContactId(e.target.value)}
                className="mt-2 w-full max-w-md min-h-[46px] rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] px-3.5 py-2 text-base"
              >
                <option value="">None selected</option>
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.role})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label htmlFor="attentionThreshold" className="block font-display text-lg font-semibold text-[#172130]">
              Weekly Pattern Attention Threshold
            </label>
            <p className="text-xs text-[#435266]">
              Shows a gentle discussion prompt if weekly self-reported stress rises or comfort drops
              by this percentage (never a medical diagnosis).
            </p>
            <select
              id="attentionThreshold"
              value={attentionThresholdPercent}
              onChange={(e) => setAttentionThresholdPercent(Number(e.target.value))}
              className="mt-2 w-full max-w-xs min-h-[46px] rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] px-3.5 py-2 text-base"
            >
              <option value={10}>10% change</option>
              <option value={15}>15% change (Default)</option>
              <option value={20}>20% change</option>
              <option value={30}>30% change</option>
            </select>
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <button
            type="submit"
            disabled={saving}
            className="min-h-[48px] rounded-xl bg-[#2B5F9E] px-6 py-3 text-base font-semibold text-white hover:bg-[#214C80] disabled:opacity-60"
          >
            {saving ? 'Saving Profile...' : 'Save Profile'}
          </button>

          <button
            type="button"
            onClick={() => setShowDeleteModal(true)}
            className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-red-200 bg-white px-5 py-2.5 text-base font-medium text-red-700 hover:bg-red-50"
          >
            <Trash2 className="h-4 w-4" />
            <span>Delete all my data</span>
          </button>
        </div>
      </form>

      {/* Communication Knowledge Base Management (moved cleanly from Home) */}
      <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#172130]">
              Guidance & Uploaded Resources (RAG Knowledge Base)
            </h2>
            <p className="text-sm text-[#435266]">
              Upload your own .txt or .pdf guides (pdf.js loads only when you pick a PDF).
            </p>
          </div>
          <label className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl bg-[#5B4D8A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#493D70] whitespace-nowrap shrink-0">
            <Upload className="h-4 w-4" />
            <span>Upload .txt or .pdf</span>
            <input
              type="file"
              accept=".txt,.md,.pdf,application/pdf,text/plain"
              onChange={handleFileUpload}
              className="sr-only"
            />
          </label>
        </div>

        {uploadError && (
          <div className="flex items-center gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-800">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{uploadError}</span>
          </div>
        )}
        {uploadSuccess && (
          <div className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
            <Check className="h-4 w-4 shrink-0" />
            <span>{uploadSuccess}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 text-sm">
          <div className="rounded-xl bg-[#EEF4FB] p-3.5">
            <p className="font-semibold text-[#1C3B63]">
              Demonstration material ({SAMPLE_KB_DOCUMENTS.length})
            </p>
            <p className="mt-1 text-xs text-[#314155]">
              Sample general tips only — NOT reviewed by professionals.
            </p>
            <ul className="mt-2 max-h-32 space-y-1 overflow-y-auto text-xs text-[#172130]">
              {SAMPLE_KB_DOCUMENTS.map((doc) => (
                <li key={doc.id}>
                  {doc.title} ({doc.documentRef})
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-3.5">
            <p className="font-semibold text-[#172130]">Professionally reviewed (0)</p>
            <p className="mt-1 text-xs text-[#435266]">
              Empty until a qualified clinician, speech therapist, or educator reviews and approves
              verified resources.
            </p>
          </div>

          <div className="rounded-xl bg-[#F2EFFA] p-3.5">
            <p className="font-semibold text-[#322952]">User-provided ({uploadedDocs.length})</p>
            <p className="mt-1 text-xs text-[#4C4270]">Documents you added on this device.</p>
            {uploadedDocs.length === 0 ? (
              <p className="mt-2 text-xs text-[#4C4270]">No files uploaded yet.</p>
            ) : (
              <ul className="mt-2 space-y-1 text-xs text-[#172130]">
                {uploadedDocs.map((doc) => (
                  <li key={doc.id} className="flex items-center justify-between gap-2">
                    <span className="truncate">{doc.title}</span>
                    <button
                      type="button"
                      onClick={() => onDeleteKBDoc(doc.id)}
                      className="text-red-700 hover:underline shrink-0"
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      <ConfirmModal
        isOpen={showDeleteModal}
        title="Delete all saved data?"
        message="This permanently clears your profile, check-ins, activities, feelings case files, prepared conversations, values, care circle, packets, summaries, and chats from this device."
        confirmLabel="Delete everything"
        isDanger
        onConfirm={handleConfirmDeleteAll}
        onCancel={() => setShowDeleteModal(false)}
      />
    </div>
  );
};
