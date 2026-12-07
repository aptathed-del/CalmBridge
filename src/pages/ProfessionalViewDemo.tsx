import React, { useMemo, useState } from 'react';
import { Send, Check, Trash2, Lock, Unlock, ShieldAlert, Sparkles } from 'lucide-react';
import { calculateWeeklyTrends } from '../backend/trendsEngine';
import {
  CounsellorDemoNote,
  DailyCheckin,
  EmotionEntry,
  GoalItem,
  SharedPacketLog,
  SpeechPrepItem,
  UserProfile,
  ValueEntry,
} from '../backend/types';
import { WellbeingTrendChart } from '../components/WellbeingTrendChart';

interface ProfessionalViewDemoProps {
  profile: UserProfile | null;
  checkins: DailyCheckin[];
  sharedPackets: SharedPacketLog[];
  emotionEntries: EmotionEntry[];
  values: ValueEntry[];
  goals: GoalItem[];
  speechPreps: SpeechPrepItem[];
  counsellorNotes: CounsellorDemoNote[];
  onSaveCounsellorNote: (note: CounsellorDemoNote) => Promise<void>;
  onDeleteCounsellorNote: (id: string) => Promise<void>;
  onRevokeAccess?: () => Promise<void>;
  onLoadSparkxDemo?: () => Promise<void>;
}

const DEMO_ACCESS_CODE = '2026';

export const ProfessionalViewDemo: React.FC<ProfessionalViewDemoProps> = ({
  profile,
  checkins,
  sharedPackets,
  emotionEntries,
  values,
  goals,
  speechPreps,
  counsellorNotes,
  onSaveCounsellorNote,
  onDeleteCounsellorNote,
  onRevokeAccess,
  onLoadSparkxDemo,
}) => {
  const [unlocked, setUnlocked] = useState(false);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [loadingDemo, setLoadingDemo] = useState(false);

  const [replyText, setReplyText] = useState(
    'Thank you for sharing your structured overview. At our next meeting, we will use short sentences, review your 3-bullet cue card first, and write down clear next steps.'
  );
  const [savedFlag, setSavedFlag] = useState(false);

  const weeklyTrends = useMemo(
    () =>
      calculateWeeklyTrends({
        checkins,
        thresholdPercent: profile?.attentionThresholdPercent ?? 15,
      }),
    [checkins, profile?.attentionThresholdPercent]
  );

  const sharedPreps = useMemo(
    () => speechPreps.filter((p) => p.includeInSharePacket),
    [speechPreps]
  );

  const latestPacket = sharedPackets[0] ?? null;
  const isAuthorised = Boolean(profile?.professionalAccessAuthorised);

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (passcodeInput.trim() === DEMO_ACCESS_CODE) {
      setUnlocked(true);
      setAuthError(null);
    } else {
      setAuthError(`Incorrect demo access code. Use "${DEMO_ACCESS_CODE}" for this competition preview.`);
    }
  };

  const handleSendNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyText.trim()) return;
    await onSaveCounsellorNote({
      id: `cnote-${Date.now()}`,
      createdAt: new Date().toISOString(),
      authorLabel: 'Counsellor (Demo)',
      noteText: replyText.trim(),
    });
    setSavedFlag(true);
    setTimeout(() => setSavedFlag(false), 3000);
  };

  if (!unlocked) {
    return (
      <div className="mx-auto max-w-xl space-y-6 py-4">
        <div className="rounded-2xl border border-[#D4CBEB] bg-white p-8 space-y-5">
          <div className="flex items-center gap-3 text-[#322952]">
            <Lock className="h-6 w-6 shrink-0" />
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-[#5B4D8A]">
                Simulated Professional Access Gate (Demo Prototype)
              </p>
              <h1 className="font-display text-2xl font-bold text-[#172130]">
                Authorised Clinician / Counsellor View
              </h1>
            </div>
          </div>

          <p className="text-base text-[#314155] leading-relaxed">
            In production, qualified doctors and counsellors would sign in via an encrypted server
            account. In this local prototype, enter the demo access code{' '}
            <strong className="font-mono text-[#172130]">{DEMO_ACCESS_CODE}</strong> to inspect the
            privacy-preserving professional view.
          </p>

          <form onSubmit={handleUnlock} className="space-y-3">
            <label htmlFor="proPasscode" className="block text-sm font-semibold text-[#172130]">
              Demo Access Code (enter {DEMO_ACCESS_CODE})
            </label>
            <div className="flex flex-wrap gap-3">
              <input
                id="proPasscode"
                type="password"
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                placeholder={DEMO_ACCESS_CODE}
                className="flex-1 min-h-[46px] rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] px-4 py-2 text-base"
              />
              <button
                type="submit"
                className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#5B4D8A] px-5 py-2.5 text-base font-semibold text-white hover:bg-[#493D70]"
              >
                <Unlock className="h-4 w-4" />
                <span>Unlock Demo View</span>
              </button>
            </div>
            {authError && <p className="text-sm font-medium text-red-700">{authError}</p>}
          </form>

          <p className="text-xs text-[#435266]">
            Honest note: This client-side gate demonstrates role separation locally; it does not
            provide cryptographic encryption or multi-device authentication.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="rounded-2xl border border-[#D4CBEB] bg-[#F2EFFA] p-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm font-bold text-[#322952]">
            DEMO ONLY — Simulated Professional Account · Private Chat Transcripts Excluded by Default
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-[#172130]">
            Professional View (Counsellor / Clinician / Teacher Demo)
          </h1>
          <p className="mt-1 text-base text-[#3D335E]">
            Shows structured, user-authorised weekly indicators and shared communication packets
            without automatically exposing private chats.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setUnlocked(false);
            setPasscodeInput('');
          }}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#D4CBEB] bg-white px-3.5 py-1.5 text-sm font-semibold text-[#322952] hover:bg-[#FAF8FE] shrink-0"
        >
          <Lock className="h-4 w-4" />
          <span>Lock View</span>
        </button>
      </div>

      {!isAuthorised ? (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 space-y-4">
          <div className="flex items-start gap-3 text-amber-950">
            <ShieldAlert className="h-6 w-6 shrink-0 mt-0.5" />
            <div className="space-y-2">
              <h2 className="font-display text-xl font-bold">
                Professional access is currently not authorised by the user
              </h2>
              <p className="text-sm text-amber-900">
                Respecting privacy-first consent: the user has not authorised (or has revoked)
                structured professional dashboard access in Care Circle. Private conversations and
                check-ins stay private on the user&apos;s device.
              </p>
            </div>
          </div>
          {onLoadSparkxDemo && (
            <button
              type="button"
              disabled={loadingDemo}
              onClick={async () => {
                setLoadingDemo(true);
                await onLoadSparkxDemo();
                setLoadingDemo(false);
              }}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#5B4D8A] px-5 py-2 text-sm font-semibold text-white hover:bg-[#493D70]"
            >
              <Sparkles className="h-4 w-4" />
              <span>
                {loadingDemo ? 'Loading synthetic data...' : 'Load Synthetic SparkX Demo Dataset'}
              </span>
            </button>
          )}
        </section>
      ) : (
        <>
          {/* Patient Overview: Real Calculated Metrics from Stored Data */}
          <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EEF2F7] pb-3">
              <div>
                <h2 className="font-display text-xl font-semibold text-[#172130]">
                  Patient Overview · {profile?.displayName || 'User'}
                  {profile?.isSampleProfile ? ' (Synthetic Demo Data)' : ''}
                </h2>
                <p className="text-sm text-[#435266] tabular-nums">
                  Reporting period: Last 7 days ({weeklyTrends.currentPeriodLabel}) · Latest update:{' '}
                  {weeklyTrends.latestUpdatedAt
                    ? new Date(weeklyTrends.latestUpdatedAt).toLocaleString()
                    : 'No check-ins yet'}
                </p>
              </div>
              {onRevokeAccess && (
                <button
                  type="button"
                  onClick={onRevokeAccess}
                  className="min-h-[38px] rounded-lg border border-red-200 bg-white px-3 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
                >
                  Simulate User Revoking Access
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-4">
                <p className="text-xs text-[#435266]">Self-reported stress</p>
                <p className="mt-1 font-display text-2xl font-bold text-[#172130] tabular-nums">
                  {weeklyTrends.comparisons.stress.hasEnoughData &&
                  weeklyTrends.comparisons.stress.percentChange !== null
                    ? `${weeklyTrends.comparisons.stress.percentChange > 0 ? '+' : ''}${weeklyTrends.comparisons.stress.percentChange}%`
                    : '—'}
                </p>
                <p className="mt-1 text-xs text-[#435266]">
                  {weeklyTrends.comparisons.stress.hasEnoughData
                    ? 'vs previous 7 days'
                    : 'Not enough data'}
                </p>
              </div>

              <div className="rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-4">
                <p className="text-xs text-[#435266]">Communication comfort</p>
                <p className="mt-1 font-display text-2xl font-bold text-[#172130] tabular-nums">
                  {weeklyTrends.comparisons.comfort.hasEnoughData &&
                  weeklyTrends.comparisons.comfort.percentChange !== null
                    ? `${weeklyTrends.comparisons.comfort.percentChange > 0 ? '+' : ''}${weeklyTrends.comparisons.comfort.percentChange}%`
                    : '—'}
                </p>
                <p className="mt-1 text-xs text-[#435266]">
                  {weeklyTrends.comparisons.comfort.hasEnoughData
                    ? 'vs previous 7 days'
                    : 'Not enough data'}
                </p>
              </div>

              <div className="rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-4">
                <p className="text-xs text-[#435266]">Check-in consistency</p>
                <p className="mt-1 font-display text-2xl font-bold text-[#172130] tabular-nums">
                  {weeklyTrends.daysCheckedLast7}/7 days
                </p>
                <p className="mt-1 text-xs text-[#435266] tabular-nums">
                  {weeklyTrends.totalCheckins30d} in 30 days
                </p>
              </div>

              <div className="rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-4">
                <p className="text-xs text-[#435266]">Prepared conversations</p>
                <p className="mt-1 font-display text-2xl font-bold text-[#172130] tabular-nums">
                  {sharedPreps.length}
                </p>
                <p className="mt-1 text-xs text-[#435266]">Opted in to share</p>
              </div>

              <div className="rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-4">
                <p className="text-xs text-[#435266]">Attention status</p>
                <p
                  className={`mt-1 font-display text-lg font-bold ${
                    weeklyTrends.attentionFlag.triggered ? 'text-amber-800' : 'text-[#172130]'
                  }`}
                >
                  {weeklyTrends.attentionFlag.triggered ? 'Review suggested' : 'No alert'}
                </p>
                <p className="mt-1 text-xs text-[#435266]">
                  Threshold: {weeklyTrends.attentionFlag.thresholdPercent}%
                </p>
              </div>
            </div>

            {weeklyTrends.attentionFlag.triggered && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
                <strong>Pattern-based discussion prompt:</strong>{' '}
                {weeklyTrends.attentionFlag.reason} (Self-reported trend only — not a medical
                diagnosis.)
              </div>
            )}

            <WellbeingTrendChart
              series7d={weeklyTrends.chartSeries7d}
              series30d={weeklyTrends.chartSeries30d}
              title="Structured Check-In Trend Chart (Private Chats Excluded)"
            />
          </section>

          {/* Structured Packet Headings */}
          <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6 space-y-5">
            <div className="border-b border-[#EEF2F7] pb-3">
              <h2 className="font-display text-xl font-semibold text-[#172130]">
                User-Approved Communication Packet
              </h2>
              <p className="text-sm text-[#435266]">
                {latestPacket
                  ? `Showing latest local packet prepared for ${latestPacket.recipientName} (${latestPacket.recipientRole})`
                  : 'Showing authorised structured profile, opted-in feelings files, values, goals, and shared prep notes.'}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 text-base">
              <div className="rounded-xl bg-[#FAFBFD] border border-[#DCE4F0] p-4">
                <h3 className="font-display text-base font-bold text-[#172130]">
                  1. Latest Shared Packet Preview
                </h3>
                <p className="mt-2 whitespace-pre-line text-sm text-[#314155]">
                  {latestPacket
                    ? latestPacket.packetText.slice(0, 420)
                    : 'No Care Circle packet sent yet. Build a Share Packet in Care Circle to inspect it here.'}
                </p>
              </div>

              <div className="rounded-xl bg-[#FAFBFD] border border-[#DCE4F0] p-4">
                <h3 className="font-display text-base font-bold text-[#172130]">
                  2. Opted-In Feelings Case Files
                </h3>
                <p className="mt-2 text-sm text-[#314155]">
                  {emotionEntries.filter((e) => e.includeInSharePacket).length > 0
                    ? emotionEntries
                        .filter((e) => e.includeInSharePacket)
                        .slice(0, 2)
                        .map((e) => `${e.weather} (${e.intensity}/5): ${e.readySentence}`)
                        .join('\n')
                    : 'No Feelings Case Files ticked for sharing yet.'}
                </p>
              </div>

              <div className="rounded-xl bg-[#FAFBFD] border border-[#DCE4F0] p-4">
                <h3 className="font-display text-base font-bold text-[#172130]">
                  3. Communication Preferences
                </h3>
                <p className="mt-2 text-sm text-[#314155]">
                  {profile
                    ? `Length: ${profile.responseLength} · Style: ${profile.interactionStyle} · Short sentences: ${
                        profile.preferences.shortSentences ? 'Yes' : 'No'
                      } · Extra time: ${profile.preferences.extraTime ? 'Yes' : 'No'}`
                    : 'No profile preferences saved.'}
                </p>
              </div>

              <div className="rounded-xl bg-[#FAFBFD] border border-[#DCE4F0] p-4">
                <h3 className="font-display text-base font-bold text-[#172130]">
                  4. Values & Goals
                </h3>
                <p className="mt-2 text-sm text-[#314155]">
                  {values.length > 0
                    ? `Values: ${values.map((v) => v.label).join(', ')}. `
                    : 'No values saved. '}
                  {goals.length > 0
                    ? `Goals: ${goals.map((g) => g.text).join('; ')}`
                    : 'No goals saved.'}
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-[#EEF4FB] p-4 text-sm text-[#1C3B63]">
              <strong>Prepared conversations shared:</strong>{' '}
              {sharedPreps.length > 0
                ? `${sharedPreps.length} shared preparation(s), latest: "${sharedPreps[0].situationLabel}" (${sharedPreps[0].mostImportantFirst}).`
                : 'None ticked for sharing yet.'}
            </div>
          </section>
        </>
      )}

      {/* Counsellor Reply Form */}
      <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6 space-y-4">
        <h2 className="font-display text-xl font-semibold text-[#172130]">
          Write a Counsellor Reply Note (Demo Loop)
        </h2>
        <p className="text-sm text-[#435266]">
          Submitting this saves a local note that appears in the user&apos;s Chat and Care Circle
          pages as &ldquo;A note from your counsellor (demo)&rdquo;.
        </p>

        <form onSubmit={handleSendNote} className="space-y-3">
          <textarea
            rows={3}
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            aria-label="Counsellor reply note"
            className="w-full rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-3.5 text-base"
          />
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#5B4D8A] px-5 py-2.5 text-base font-semibold text-white hover:bg-[#493D70]"
            >
              <Send className="h-4 w-4" />
              <span>Send Demo Note to User App</span>
            </button>
            {savedFlag && (
              <span className="inline-flex items-center gap-1.5 text-base font-medium text-emerald-800">
                <Check className="h-4 w-4" />
                <span>Saved! Check Chat or Care Circle to see it.</span>
              </span>
            )}
          </div>
        </form>

        {counsellorNotes.length > 0 && (
          <div className="pt-4 border-t border-[#EEF2F7] space-y-2">
            <p className="text-sm font-semibold text-[#172130]">Active Demo Notes:</p>
            {counsellorNotes.map((n) => (
              <div
                key={n.id}
                className="flex items-center justify-between gap-3 rounded-xl bg-[#FAFBFD] p-3 text-sm"
              >
                <span>{n.noteText}</span>
                <button
                  type="button"
                  onClick={() => onDeleteCounsellorNote(n.id)}
                  className="text-red-700 hover:underline shrink-0"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
