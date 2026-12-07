import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Eye,
  FileText,
  LayoutGrid,
  LifeBuoy,
  Mail,
  Maximize2,
  MessageSquare,
  Mic,
  Minimize2,
  Plus,
  RefreshCw,
  Save,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import {
  adaptScriptToProfile,
  containsSymptomOrMedicineNote,
  draftAfterEventReflection,
  formatDefaultCommunicationPref,
  generatePrepToolkit,
  INSTANT_BACKUP_PHRASES,
  organiseThoughtsIntoPoints,
  PREP_SITUATIONS,
} from '../backend/prepEngine';
import { buildMailtoHref, downloadTextFile } from '../backend/sharing';
import {
  CareCircleContact,
  CommunicationCard,
  GoalItem,
  KBDocument,
  LikelyQuestionItem,
  PrepAfterOutcome,
  PrepRouteId,
  PrepSituationType,
  RetrievedPassage,
  SpeechPrepItem,
  UserProfile,
  ValueEntry,
} from '../backend/types';
import {
  calculateNeutralPaceWpm,
  hasMediaRecorder,
  hasSpeechRecognition,
  hasSpeechSynthesis,
  speakAloud,
  stopSpeaking,
} from '../backend/voiceTools';
import { PageId } from '../components/Sidebar';

export interface PrepareSeed {
  topicText?: string;
  prepId?: string;
  openAfterEvent?: boolean;
}

interface PrepareToSpeakProps {
  profile: UserProfile | null;
  values: ValueEntry[];
  goals: GoalItem[];
  contacts: CareCircleContact[];
  uploadedDocs: KBDocument[];
  speechPreps: SpeechPrepItem[];
  forceDemoMode: boolean;
  initialSeed?: PrepareSeed | null;
  onClearSeed?: () => void;
  onSavePrep: (prep: SpeechPrepItem) => Promise<void>;
  onDeletePrep: (id: string) => Promise<void>;
  onSaveCard: (card: CommunicationCard) => Promise<void>;
  onOpenAskHelp: () => void;
  onNavigate: (page: PageId) => void;
}

function createEmptyPrep(profile: UserProfile | null): SpeechPrepItem {
  const now = new Date().toISOString();
  return {
    id: `prep-${Date.now()}`,
    createdAt: now,
    updatedAt: now,
    situationType: 'appointment',
    situationLabel: PREP_SITUATIONS[0].label,
    customSituationText: '',
    withWhom: PREP_SITUATIONS[0].defaultWho,
    preferredStyleNote: formatDefaultCommunicationPref(profile),
    rawThoughts: '',
    mostImportantFirst: '',
    keyPoints: [],
    shortScript: '',
    cueCardBullets: ['', '', ''],
    openers: [
      'I wrote down what I want to say. Is it okay if I read it?',
      'Please give me a little extra time while I explain my main points.',
    ],
    likelyQuestions: [],
    sendFirstMessage: '',
    mode: 'demo',
    includeInSharePacket: false,
  };
}

export const PrepareToSpeak: React.FC<PrepareToSpeakProps> = ({
  profile,
  values,
  goals,
  contacts,
  uploadedDocs,
  speechPreps,
  forceDemoMode,
  initialSeed,
  onClearSeed,
  onSavePrep,
  onDeletePrep,
  onSaveCard,
  onOpenAskHelp,
  onNavigate,
}) => {
  const [prep, setPrep] = useState<SpeechPrepItem>(() => createEmptyPrep(profile));
  const [activeRoute, setActiveRoute] = useState<PrepRouteId>('say');
  const [largeShowCardOpen, setLargeShowCardOpen] = useState(false);

  const [organising, setOrganising] = useState(false);
  const [generatingToolkit, setGeneratingToolkit] = useState(false);
  const [streamingScriptText, setStreamingScriptText] = useState<string | null>(null);
  const [crisisMessage, setCrisisMessage] = useState<string | null>(null);
  const [safetyNote, setSafetyNote] = useState<string | null>(null);
  const [ragPassages, setRagPassages] = useState<RetrievedPassage[]>([]);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Dictation for scattered thoughts
  const [dictating, setDictating] = useState(false);
  const dictationRef = useRef<{ stop: () => void } | null>(null);

  // Optional private rehearsal (collapsed by default)
  const [rehearsalOpen, setRehearsalOpen] = useState(false);
  const [ttsSpeed, setTtsSpeed] = useState<number>(0.9);
  const [recordingMic, setRecordingMic] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [ephemeralAudioUrl, setEphemeralAudioUrl] = useState<string | null>(null);
  const [ephemeralBlob, setEphemeralBlob] = useState<Blob | null>(null);
  const [rehearsalTranscript, setRehearsalTranscript] = useState('');
  const [rehearsalSeconds, setRehearsalSeconds] = useState(0);
  const [showNeutralPace, setShowNeutralPace] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const rehearsalRecognitionRef = useRef<{ stop: () => void } | null>(null);
  const rehearsalStartRef = useRef<number>(0);
  const ephemeralUrlRef = useRef<string | null>(null);

  // After-the-event reflection
  const [afterPanelOpen, setAfterPanelOpen] = useState(false);
  const [afterOutcome, setAfterOutcome] = useState<PrepAfterOutcome>('as_planned');
  const [afterConfidence, setAfterConfidence] = useState<number | undefined>(undefined);
  const [afterNote, setAfterNote] = useState('');
  const [afterNextTime, setAfterNextTime] = useState('');
  const [afterWhatHelped, setAfterWhatHelped] = useState('');
  const [draftingReflection, setDraftingReflection] = useState(false);

  // Recipient email for "Send it first"
  const [sendRecipientEmail, setSendRecipientEmail] = useState(contacts[0]?.contactInfo ?? '');

  // Handle seed from Chat, Insights, Feelings Detective, or Daily Check-in
  useEffect(() => {
    if (!initialSeed) return;
    if (initialSeed.prepId) {
      const existing = speechPreps.find((item) => item.id === initialSeed.prepId);
      if (existing) {
        setPrep(existing);
        setRagPassages(existing.retrievedPassages ?? []);
        if (existing.afterReflection) {
          setAfterOutcome(existing.afterReflection.outcome);
          setAfterConfidence(existing.afterReflection.selfReportedConfidence);
          setAfterNote(existing.afterReflection.note);
          setAfterNextTime(existing.afterReflection.nextTimeWouldLike);
          setAfterWhatHelped(existing.afterReflection.whatHelped);
        }
        if (initialSeed.openAfterEvent) {
          setAfterPanelOpen(true);
        }
      }
    } else if (initialSeed.topicText) {
      const fresh = createEmptyPrep(profile);
      const lower = initialSeed.topicText.toLowerCase();
      const guessedType: PrepSituationType = /doctor|clinic|appointment|counsellor|medicine|symptom/.test(
        lower
      )
        ? 'appointment'
        : /school|teacher|class|work|boss|manager/.test(lower)
          ? 'school_or_work'
          : /help|support/.test(lower)
            ? 'asking_for_help'
            : 'explaining_difficult';
      const meta = PREP_SITUATIONS.find((s) => s.type === guessedType) ?? PREP_SITUATIONS[0];
      setPrep({
        ...fresh,
        situationType: guessedType,
        situationLabel: meta.label,
        withWhom: meta.defaultWho,
        rawThoughts: initialSeed.topicText,
      });
    }
    onClearSeed?.();
  }, [initialSeed, speechPreps, profile, onClearSeed]);

  // Discard unkept local recording when leaving Prepare to Speak
  useEffect(() => {
    return () => {
      stopSpeaking();
      try {
        mediaRecorderRef.current?.stop();
      } catch {
        // Ignore
      }
      if (ephemeralUrlRef.current) {
        URL.revokeObjectURL(ephemeralUrlRef.current);
      }
    };
  }, []);

  const persistCurrentPrep = async (next: SpeechPrepItem, banner?: string) => {
    const stamped: SpeechPrepItem = {
      ...next,
      updatedAt: new Date().toISOString(),
    };
    setPrep(stamped);
    await onSavePrep(stamped);
    if (banner) setStatusBanner(banner);
  };

  const handleSelectSituation = (type: PrepSituationType) => {
    const meta = PREP_SITUATIONS.find((s) => s.type === type) ?? PREP_SITUATIONS[0];
    setPrep((prev) => ({
      ...prev,
      situationType: type,
      situationLabel:
        type === 'something_else' && prev.customSituationText?.trim()
          ? prev.customSituationText.trim()
          : meta.label,
      withWhom: prev.withWhom || meta.defaultWho,
      preferredStyleNote: prev.preferredStyleNote || formatDefaultCommunicationPref(profile),
    }));
  };

  const handleToggleDictateThoughts = () => {
    if (dictating) {
      dictationRef.current?.stop();
      setDictating(false);
      return;
    }
    if (!hasSpeechRecognition()) return;

    const w = window as unknown as Record<string, new () => {
      lang: string;
      interimResults: boolean;
      continuous: boolean;
      onresult: (event: {
        results: ArrayLike<ArrayLike<{ transcript: string }>>;
      }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
      stop: () => void;
    }>;
    const Recognition = w.SpeechRecognition || w.webkitSpeechRecognition;
    const rec = new Recognition();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.continuous = true;
    rec.onresult = (event) => {
      const pieces: string[] = [];
      for (let i = 0; i < event.results.length; i += 1) {
        pieces.push(event.results[i][0].transcript);
      }
      const combined = pieces.join(' ').trim();
      if (combined) {
        setPrep((prev) => ({
          ...prev,
          rawThoughts: prev.rawThoughts ? `${prev.rawThoughts}\n${combined}` : combined,
        }));
      }
    };
    rec.onerror = () => setDictating(false);
    rec.onend = () => setDictating(false);
    dictationRef.current = rec;
    setDictating(true);
    rec.start();
  };

  const handleOrganiseThoughts = async () => {
    setOrganising(true);
    setCrisisMessage(null);
    setSafetyNote(null);
    setStatusBanner(null);

    const res = await organiseThoughtsIntoPoints({
      situationType: prep.situationType,
      situationLabel:
        prep.situationType === 'something_else' && prep.customSituationText?.trim()
          ? prep.customSituationText.trim()
          : prep.situationLabel,
      withWhom: prep.withWhom,
      rawThoughts: prep.rawThoughts,
      profile,
      values,
      goals,
      uploadedDocs,
      forceDemoMode,
    });

    setOrganising(false);

    if (res.isCrisisFallback && res.crisisMessage) {
      setCrisisMessage(res.crisisMessage);
      return;
    }

    if (res.safetyNote) {
      setSafetyNote(res.safetyNote);
    }
    setRagPassages(res.retrievedPassages);

    const updated: SpeechPrepItem = {
      ...prep,
      keyPoints: res.keyPoints.slice(0, 3),
      mostImportantFirst: res.mostImportantFirst,
      mode: res.mode,
      retrievedPassages: res.retrievedPassages,
    };
    await persistCurrentPrep(updated, 'Thoughts organised into clear key points.');
  };

  const handleMovePoint = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= prep.keyPoints.length) return;
    const copy = [...prep.keyPoints];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    setPrep((prev) => ({ ...prev, keyPoints: copy }));
  };

  const handleDeletePoint = (idx: number) => {
    setPrep((prev) => ({
      ...prev,
      keyPoints: prev.keyPoints.filter((_, i) => i !== idx),
    }));
  };

  const handleAddPoint = () => {
    if (prep.keyPoints.length >= 3) return;
    setPrep((prev) => ({
      ...prev,
      keyPoints: [...prev.keyPoints, ''],
    }));
  };

  const handleGenerateToolkit = async () => {
    setGeneratingToolkit(true);
    setCrisisMessage(null);
    setStatusBanner(null);
    setStreamingScriptText('');

    const activePoints =
      prep.keyPoints.filter((k) => k.trim()).length > 0
        ? prep.keyPoints.filter((k) => k.trim()).slice(0, 3)
        : prep.rawThoughts.trim()
          ? [prep.rawThoughts.trim().slice(0, 140)]
          : ['Share my main point clearly'];

    const activeFirst = prep.mostImportantFirst.trim() || activePoints[0];

    const res = await generatePrepToolkit({
      situationType: prep.situationType,
      situationLabel:
        prep.situationType === 'something_else' && prep.customSituationText?.trim()
          ? prep.customSituationText.trim()
          : prep.situationLabel,
      withWhom: prep.withWhom,
      preferredStyleNote: prep.preferredStyleNote,
      rawThoughts: prep.rawThoughts,
      mostImportantFirst: activeFirst,
      keyPoints: activePoints,
      profile,
      values,
      uploadedDocs,
      forceDemoMode,
      onScriptChunk: (partial) => {
        setStreamingScriptText(partial);
      },
    });

    setStreamingScriptText(null);
    setGeneratingToolkit(false);

    if (res.isCrisisFallback && res.crisisMessage) {
      setCrisisMessage(res.crisisMessage);
      return;
    }

    if (containsSymptomOrMedicineNote(`${prep.rawThoughts} ${activePoints.join(' ')}`)) {
      setSafetyNote(
        'Health & medicines note: CalmBridge only organised your own words into questions to ask your doctor or counsellor — it never diagnoses or recommends medicine.'
      );
    }

    setRagPassages(res.retrievedPassages);
    const updated: SpeechPrepItem = {
      ...prep,
      keyPoints: activePoints,
      mostImportantFirst: activeFirst,
      shortScript: res.shortScript,
      cueCardBullets: res.cueCardBullets,
      openers: res.openers,
      likelyQuestions: res.likelyQuestions,
      sendFirstMessage: res.sendFirstMessage,
      mode: res.mode,
      retrievedPassages: res.retrievedPassages,
    };
    await persistCurrentPrep(
      updated,
      res.mode === 'demo'
        ? 'Prepared using local templates (Demo mode — no AI model used).'
        : 'Prepared script, cue card, openers, and likely questions.'
    );
  };

  const handleAdaptScriptToCurrentProfile = async () => {
    const source = prep.shortScript || prep.keyPoints.join('. ') || prep.mostImportantFirst;
    if (!source.trim()) return;
    const adapted = adaptScriptToProfile({
      sourceText: source,
      profile,
      values,
    });
    await persistCurrentPrep(
      { ...prep, shortScript: adapted },
      'Updated script to match your active profile settings.'
    );
  };

  const handleSavePrepAsCard = async (title: string, message: string) => {
    if (!message.trim()) return;
    await onSaveCard({
      id: `card-prep-${Date.now()}`,
      title: title.slice(0, 60),
      message: message.trim(),
      category: 'prep-card',
      createdAt: new Date().toISOString(),
    });
    setStatusBanner('Saved to Communication Cards.');
  };

  const handleCopyText = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setStatusBanner(`Copied ${label}.`);
    } catch {
      setStatusBanner('Clipboard is blocked here — you can copy the text manually.');
    }
  };

  // Optional Private Rehearsal: Record & Listen Back
  const handleToggleRecordPlayback = async () => {
    if (recordingMic) {
      try {
        mediaRecorderRef.current?.stop();
      } catch {
        // Ignore
      }
      try {
        rehearsalRecognitionRef.current?.stop();
      } catch {
        // Ignore
      }
      setRecordingMic(false);
      setRehearsalSeconds(Math.max(1, Math.round((Date.now() - rehearsalStartRef.current) / 1000)));
      return;
    }

    setMicError(null);
    if (!hasMediaRecorder()) {
      setMicError('Microphone recording is not available in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        if (ephemeralUrlRef.current) {
          URL.revokeObjectURL(ephemeralUrlRef.current);
        }
        const url = URL.createObjectURL(blob);
        ephemeralUrlRef.current = url;
        setEphemeralAudioUrl(url);
        setEphemeralBlob(blob);
      };
      mediaRecorderRef.current = recorder;
      rehearsalStartRef.current = Date.now();
      setRehearsalTranscript('');
      setRehearsalSeconds(0);
      setRecordingMic(true);
      recorder.start();

      // Optional parallel SpeechRecognition just to show words covered side-by-side
      if (hasSpeechRecognition()) {
        const w = window as unknown as Record<string, new () => {
          lang: string;
          interimResults: boolean;
          continuous: boolean;
          onresult: (event: {
            results: ArrayLike<ArrayLike<{ transcript: string }>>;
          }) => void;
          onerror: () => void;
          start: () => void;
          stop: () => void;
        }>;
        const Recognition = w.SpeechRecognition || w.webkitSpeechRecognition;
        const rec = new Recognition();
        rec.lang = 'en-IN';
        rec.interimResults = true;
        rec.continuous = true;
        rec.onresult = (event) => {
          const chunks: string[] = [];
          for (let i = 0; i < event.results.length; i += 1) {
            chunks.push(event.results[i][0].transcript);
          }
          setRehearsalTranscript(chunks.join(' ').trim());
        };
        rec.onerror = () => {
          // Skip silently if recognition stops
        };
        rehearsalRecognitionRef.current = rec;
        rec.start();
      }
    } catch {
      setMicError(
        'Could not access the microphone. Check browser permissions or use Listen to my script instead.'
      );
      setRecordingMic(false);
    }
  };

  const handleKeepRecording = async () => {
    if (!ephemeralBlob) return;
    const reader = new FileReader();
    reader.onloadend = async () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : undefined;
      if (dataUrl) {
        await persistCurrentPrep(
          { ...prep, keptRecordingDataUrl: dataUrl },
          'Recording kept locally on this device with this preparation.'
        );
      }
    };
    reader.readAsDataURL(ephemeralBlob);
  };

  const handleDiscardRecording = async () => {
    if (ephemeralUrlRef.current) {
      URL.revokeObjectURL(ephemeralUrlRef.current);
      ephemeralUrlRef.current = null;
    }
    setEphemeralAudioUrl(null);
    setEphemeralBlob(null);
    if (prep.keptRecordingDataUrl) {
      await persistCurrentPrep(
        { ...prep, keptRecordingDataUrl: undefined },
        'Recording discarded from this device.'
      );
    }
  };

  const handleDraftAfterReflection = async () => {
    setDraftingReflection(true);
    const res = await draftAfterEventReflection({
      situationLabel: prep.situationLabel,
      outcome: afterOutcome,
      note: afterNote,
      preferredStyleNote: prep.preferredStyleNote,
      profile,
      forceDemoMode,
    });
    setAfterNextTime(res.nextTimeWouldLike);
    setAfterWhatHelped(res.whatHelped);
    setDraftingReflection(false);
  };

  const handleSaveAfterReflection = async () => {
    const updated: SpeechPrepItem = {
      ...prep,
      afterReflection: {
        outcome: afterOutcome,
        ...(afterConfidence ? { selfReportedConfidence: afterConfidence } : {}),
        note: afterNote.trim(),
        nextTimeWouldLike: afterNextTime.trim(),
        whatHelped: afterWhatHelped.trim(),
        loggedAt: new Date().toISOString(),
      },
    };
    await persistCurrentPrep(updated, 'Saved after-conversation reflection to Insights.');
  };

  const handleDuplicatePrep = async (item: SpeechPrepItem) => {
    const now = new Date().toISOString();
    const copy: SpeechPrepItem = {
      ...item,
      id: `prep-${Date.now()}`,
      createdAt: now,
      updatedAt: now,
      situationLabel: `${item.situationLabel} (Copy)`,
      afterReflection: undefined,
      keptRecordingDataUrl: undefined,
    };
    await persistCurrentPrep(copy, 'Duplicated preparation.');
  };

  const neutralWpm =
    showNeutralPace && rehearsalTranscript.trim() && rehearsalSeconds > 0
      ? calculateNeutralPaceWpm(rehearsalTranscript, rehearsalSeconds)
      : null;

  const cueCardPlainText = prep.cueCardBullets
    .filter((b) => b.trim())
    .map((b, i) => `${i + 1}. ${b}`)
    .join('\n');

  const mailtoDraftHref = buildMailtoHref(
    sendRecipientEmail,
    `Notes ahead of our ${prep.situationLabel.toLowerCase()}`,
    prep.sendFirstMessage || cueCardPlainText
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#172130]">Prepare to Speak</h1>
          <p className="mt-1 text-base text-[#435266]">
            A calm preparation toolkit to organise your thoughts, choose how to communicate, and
            feel ready for a real conversation.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setPrep(createEmptyPrep(profile));
            setCrisisMessage(null);
            setSafetyNote(null);
            setStatusBanner('Started a fresh preparation.');
          }}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#DCE4F0] bg-white px-4 py-2 text-sm font-semibold text-[#172130] hover:bg-[#EEF4FB] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>New preparation</span>
        </button>
      </div>

      {statusBanner && (
        <p
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-900"
        >
          {statusBanner}
        </p>
      )}

      {crisisMessage && (
        <section className="rounded-2xl border border-amber-300 bg-amber-50 p-6 space-y-4">
          <p className="whitespace-pre-line text-base leading-relaxed text-[#172130]">
            {crisisMessage}
          </p>
          <button
            type="button"
            onClick={onOpenAskHelp}
            className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#2B5F9E] px-5 py-2.5 text-base font-semibold text-white hover:bg-[#214C80]"
          >
            <LifeBuoy className="h-4 w-4" />
            <span>Ask for help</span>
          </button>
        </section>
      )}

      {safetyNote && (
        <div className="rounded-xl border border-[#B8CCE6] bg-[#EEF4FB] p-4 text-sm text-[#1C3B63]">
          {safetyNote}
        </div>
      )}

      {/* 1. Start Screen: What do you want to prepare for? */}
      <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-xl font-semibold text-[#172130]">
            1. What do you want to prepare for?
          </h2>
          <span className="text-xs text-[#435266]">
            {forceDemoMode ? 'Demo mode (local templates)' : 'Adapts to your profile'}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {PREP_SITUATIONS.map((sit) => {
            const active = prep.situationType === sit.type;
            return (
              <button
                key={sit.type}
                type="button"
                onClick={() => handleSelectSituation(sit.type)}
                className={`min-h-[76px] rounded-xl border p-4 text-left transition-colors ${
                  active
                    ? 'border-[#2B5F9E] bg-[#EEF4FB]'
                    : 'border-[#DCE4F0] bg-[#FAFBFD] hover:bg-[#F3F6FA]'
                }`}
              >
                <p className="text-base font-semibold text-[#172130]">{sit.label}</p>
                <p className="mt-1 text-xs text-[#435266]">{sit.description}</p>
              </button>
            );
          })}
        </div>

        {prep.situationType === 'something_else' && (
          <div>
            <label htmlFor="customSitInput" className="block text-sm font-semibold text-[#172130]">
              Describe the situation
            </label>
            <input
              id="customSitInput"
              type="text"
              value={prep.customSituationText ?? ''}
              onChange={(e) =>
                setPrep((prev) => ({
                  ...prev,
                  customSituationText: e.target.value,
                  situationLabel: e.target.value.trim() || 'Something else',
                }))
              }
              placeholder="e.g. Talking with a pharmacist or calling an office"
              className="mt-1.5 w-full min-h-[46px] rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] px-4 py-2 text-base"
            />
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="prepWho" className="block text-sm font-semibold text-[#172130]">
              Who is this with?
            </label>
            <input
              id="prepWho"
              type="text"
              value={prep.withWhom}
              onChange={(e) => setPrep((prev) => ({ ...prev, withWhom: e.target.value }))}
              placeholder="e.g. Dr. Patel, Ms. Rao, my manager"
              className="mt-1.5 w-full min-h-[46px] rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] px-4 py-2 text-base"
            />
          </div>
          <div>
            <label htmlFor="prepStylePref" className="block text-sm font-semibold text-[#172130]">
              How you prefer to communicate (from your profile)
            </label>
            <input
              id="prepStylePref"
              type="text"
              value={prep.preferredStyleNote}
              onChange={(e) => setPrep((prev) => ({ ...prev, preferredStyleNote: e.target.value }))}
              placeholder="e.g. Short sentences, extra time, or reading from a card"
              className="mt-1.5 w-full min-h-[46px] rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] px-4 py-2 text-base"
            />
          </div>
        </div>
      </section>

      {/* 2. Organise my thoughts */}
      <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6 space-y-5">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#172130]">
            2. Organise my thoughts
          </h2>
          <p className="mt-1 text-sm text-[#435266]">
            Type or dictate scattered thoughts in any order. Bridge groups only what you wrote into
            up to 3 key points plus the most important thing to say first.
          </p>
        </div>

        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="rawThoughtsBox" className="text-sm font-semibold text-[#172130]">
              Your notes (any order)
            </label>
            {hasSpeechRecognition() && (
              <button
                type="button"
                onClick={handleToggleDictateThoughts}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#DCE4F0] bg-[#FAFBFD] px-3 py-1 text-xs font-semibold text-[#172130] hover:bg-[#EEF4FB]"
              >
                <Mic className="h-3.5 w-3.5" />
                <span>{dictating ? 'Stop dictating' : 'Dictate thoughts'}</span>
              </button>
            )}
          </div>
          <textarea
            id="rawThoughtsBox"
            rows={4}
            value={prep.rawThoughts}
            onChange={(e) => setPrep((prev) => ({ ...prev, rawThoughts: e.target.value }))}
            placeholder="e.g. My headaches started last week. Bright clinic lights make it hard to talk fast. I also want to ask what to do if the medicine makes me sleepy."
            className="w-full rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-3.5 text-base leading-relaxed"
          />
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={organising || !prep.rawThoughts.trim()}
              onClick={handleOrganiseThoughts}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#2B5F9E] px-5 py-2.5 text-base font-semibold text-white hover:bg-[#214C80] disabled:opacity-50"
            >
              <span>{organising ? 'Organising...' : 'Organise my thoughts'}</span>
            </button>
            <button
              type="button"
              disabled={generatingToolkit || (!prep.rawThoughts.trim() && prep.keyPoints.length === 0)}
              onClick={handleGenerateToolkit}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#5B4D8A] px-5 py-2.5 text-base font-semibold text-white hover:bg-[#493D70] disabled:opacity-50"
            >
              <span>{generatingToolkit ? 'Preparing...' : 'Build script & cue card'}</span>
            </button>
          </div>
        </div>

        {(prep.mostImportantFirst || prep.keyPoints.length > 0) && (
          <div className="space-y-4 pt-4 border-t border-[#EEF2F7]">
            <div>
              <label htmlFor="mostImportantFirst" className="block text-sm font-semibold text-[#2B5F9E]">
                Most important thing to say first
              </label>
              <input
                id="mostImportantFirst"
                type="text"
                value={prep.mostImportantFirst}
                onChange={(e) =>
                  setPrep((prev) => ({ ...prev, mostImportantFirst: e.target.value }))
                }
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#B8CCE6] bg-[#EEF4FB] px-4 py-2 text-base font-medium text-[#172130]"
              />
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-[#172130]">
                  Key points ({prep.keyPoints.length} of 3 max)
                </p>
                {prep.keyPoints.length < 3 && (
                  <button
                    type="button"
                    onClick={handleAddPoint}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#DCE4F0] px-2.5 py-1 text-xs font-medium text-[#2B5F9E] hover:bg-[#EEF4FB]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add point</span>
                  </button>
                )}
              </div>

              {prep.keyPoints.map((pt, idx) => (
                <div key={`kp-${idx}`} className="flex flex-wrap items-center gap-2">
                  <span className="w-6 text-sm font-semibold text-[#435266] tabular-nums">
                    {idx + 1}.
                  </span>
                  <input
                    type="text"
                    value={pt}
                    onChange={(e) => {
                      const next = [...prep.keyPoints];
                      next[idx] = e.target.value;
                      setPrep((prev) => ({ ...prev, keyPoints: next }));
                    }}
                    aria-label={`Key point ${idx + 1}`}
                    className="flex-1 min-w-[200px] min-h-[42px] rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] px-3.5 py-2 text-base"
                  />
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => handleMovePoint(idx, -1)}
                    aria-label={`Move key point ${idx + 1} up`}
                    className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border border-[#DCE4F0] bg-white text-[#435266] disabled:opacity-40"
                  >
                    <ArrowUp className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === prep.keyPoints.length - 1}
                    onClick={() => handleMovePoint(idx, 1)}
                    aria-label={`Move key point ${idx + 1} down`}
                    className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border border-[#DCE4F0] bg-white text-[#435266] disabled:opacity-40"
                  >
                    <ArrowDown className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeletePoint(idx)}
                    aria-label={`Delete key point ${idx + 1}`}
                    className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border border-red-200 bg-white text-red-700 hover:bg-red-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {ragPassages.length > 0 && (
          <div className="rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-4 text-xs text-[#435266] space-y-1">
            <p className="font-semibold text-[#172130]">
              Communication guides referenced ({ragPassages.length}):
            </p>
            {ragPassages.map((p) => (
              <p key={p.chunkId}>
                {p.title} · {p.documentRef} · {p.status}
              </p>
            ))}
          </div>
        )}
      </section>

      {/* 3. Choose how to communicate & My script + cue card */}
      <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#172130]">
              3. My script, cue card & how I want to communicate
            </h2>
            <p className="mt-1 text-sm text-[#435266]">
              Choose whichever way feels easiest today — none of these is the “right” way.
            </p>
          </div>

          {prep.shortScript && (
            <span className="text-xs font-medium text-[#4C4270]">
              {prep.mode === 'demo'
                ? 'Demo mode - templates and local rules, no AI model was used'
                : 'Generated from your notes and profile'}
            </span>
          )}
        </div>

        {/* 4 Equal One-Tap Routes (zero model calls) */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(
            [
              { id: 'say', label: 'Say it', sub: 'Script & cue card', icon: MessageSquare },
              { id: 'read', label: 'Read it', sub: 'Large reading view', icon: Eye },
              { id: 'show', label: 'Show it', sub: 'Communication card', icon: LayoutGrid },
              { id: 'send', label: 'Send it first', sub: 'Pre-meeting note', icon: Mail },
            ] as Array<{
              id: PrepRouteId;
              label: string;
              sub: string;
              icon: React.ComponentType<{ className?: string }>;
            }>
          ).map((route) => {
            const Icon = route.icon;
            const active = activeRoute === route.id;
            return (
              <button
                key={route.id}
                type="button"
                onClick={async () => {
                  setActiveRoute(route.id);
                  if (route.id === 'show') {
                    setLargeShowCardOpen(true);
                  }
                  if (prep.shortScript || prep.mostImportantFirst) {
                    await persistCurrentPrep({ ...prep, chosenRoute: route.id });
                  }
                }}
                className={`min-h-[68px] rounded-xl border p-3.5 text-left transition-colors ${
                  active
                    ? 'border-[#2B5F9E] bg-[#EEF4FB]'
                    : 'border-[#DCE4F0] bg-[#FAFBFD] hover:bg-[#F3F6FA]'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold text-[#172130]">
                  <Icon className="h-4 w-4 text-[#2B5F9E]" />
                  <span>{route.label}</span>
                </div>
                <p className="mt-1 text-xs text-[#435266]">{route.sub}</p>
              </button>
            );
          })}
        </div>

        {/* Route: Read It (Large-text reading view) */}
        {activeRoute === 'read' && (
          <div className="rounded-2xl border-2 border-[#2B5F9E] bg-[#FAFBFD] p-6 sm:p-8 space-y-4">
            <p className="text-xs font-semibold text-[#2B5F9E]">Large reading view</p>
            <p className="whitespace-pre-line text-2xl sm:text-3xl leading-relaxed text-[#172130]">
              {streamingScriptText ??
                (prep.shortScript ||
                  prep.mostImportantFirst ||
                  'Write your thoughts above and tap "Build script & cue card" to view your text here.')}
            </p>
            {prep.cueCardBullets.some((b) => b.trim()) && (
              <div className="pt-4 border-t border-[#DCE4F0]">
                <p className="text-sm font-semibold text-[#435266]">Cue points:</p>
                <ul className="mt-2 list-disc pl-6 space-y-1 text-xl text-[#172130]">
                  {prep.cueCardBullets
                    .filter((b) => b.trim())
                    .map((b, i) => (
                      <li key={`rc-${i}`}>{b}</li>
                    ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* Route: Show It (Card preview + open Communication Cards) */}
        {activeRoute === 'show' && (
          <div className="rounded-2xl border-2 border-[#5B4D8A] bg-[#FAF8FE] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-[#322952]">
                Card ready to show on your screen
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setLargeShowCardOpen((prev) => !prev)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-white border border-[#D4CBEB] px-3 py-1.5 text-sm font-medium text-[#322952]"
                >
                  {largeShowCardOpen ? (
                    <Minimize2 className="h-4 w-4" />
                  ) : (
                    <Maximize2 className="h-4 w-4" />
                  )}
                  <span>{largeShowCardOpen ? 'Normal size' : 'Full-screen card'}</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await handleSavePrepAsCard(
                      prep.situationLabel,
                      prep.mostImportantFirst || cueCardPlainText || prep.shortScript
                    );
                    onNavigate('cards');
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#5B4D8A] px-3 py-1.5 text-sm font-semibold text-white"
                >
                  <LayoutGrid className="h-4 w-4" />
                  <span>Save & open Communication Cards</span>
                </button>
              </div>
            </div>

            <div
              className={
                largeShowCardOpen
                  ? 'fixed inset-4 z-50 flex flex-col justify-between rounded-2xl border-2 border-[#2B5F9E] bg-white p-8 shadow-2xl overflow-y-auto'
                  : 'rounded-xl border border-[#DCE4F0] bg-white p-5'
              }
            >
              <div className="space-y-4">
                <p className="text-sm font-semibold text-[#2B5F9E]">{prep.situationLabel}</p>
                <p className="text-2xl sm:text-3xl font-bold leading-snug text-[#172130]">
                  {prep.mostImportantFirst || prep.shortScript || 'Please read my short points below:'}
                </p>
                {prep.cueCardBullets.some((b) => b.trim()) && (
                  <ul className="list-disc pl-6 space-y-2 text-xl text-[#314155]">
                    {prep.cueCardBullets
                      .filter((b) => b.trim())
                      .map((b, i) => (
                        <li key={`sc-${i}`}>{b}</li>
                      ))}
                  </ul>
                )}
              </div>
              {largeShowCardOpen && (
                <div className="mt-6 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setLargeShowCardOpen(false)}
                    className="min-h-[44px] rounded-xl bg-[#2B5F9E] px-5 py-2 text-base font-semibold text-white"
                  >
                    Close full-screen card
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Route: Send It First (pre-meeting note via copy/download/mailto — never auto-sent) */}
        {activeRoute === 'send' && (
          <div className="rounded-2xl border border-[#B8CCE6] bg-[#EEF4FB] p-5 space-y-4">
            <div>
              <p className="text-base font-semibold text-[#172130]">
                Send a short message before you meet
              </p>
              <p className="text-sm text-[#1C3B63]">
                Giving context beforehand can take pressure off speaking in the moment. Nothing is
                ever sent automatically.
              </p>
            </div>
            <div>
              <label htmlFor="sendEmailInput" className="block text-sm font-semibold text-[#172130]">
                Recipient email (optional)
              </label>
              <input
                id="sendEmailInput"
                type="text"
                value={sendRecipientEmail}
                onChange={(e) => setSendRecipientEmail(e.target.value)}
                placeholder="e.g. counsellor@example.org"
                className="mt-1 w-full max-w-md min-h-[42px] rounded-xl border border-[#DCE4F0] bg-white px-3.5 py-1.5 text-sm"
              />
            </div>
            <textarea
              rows={6}
              value={prep.sendFirstMessage}
              onChange={(e) => setPrep((prev) => ({ ...prev, sendFirstMessage: e.target.value }))}
              aria-label="Send it first message"
              className="w-full rounded-xl border border-[#DCE4F0] bg-white p-3.5 text-base"
            />
            <div className="flex flex-wrap gap-2.5">
              {mailtoDraftHref && (
                <a
                  href={mailtoDraftHref}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#2B5F9E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#214C80]"
                >
                  <Mail className="h-4 w-4" />
                  <span>Open in Email App</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => handleCopyText('pre-meeting message', prep.sendFirstMessage)}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#DCE4F0] bg-white px-4 py-2 text-sm font-medium text-[#172130]"
              >
                <Copy className="h-4 w-4" />
                <span>Copy</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadTextFile('CalmBridge-Before-Meeting-Note.txt', prep.sendFirstMessage)
                }
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#DCE4F0] bg-white px-4 py-2 text-sm font-medium text-[#172130]"
              >
                <Download className="h-4 w-4" />
                <span>Download .txt</span>
              </button>
            </div>
          </div>
        )}

        {/* Editable Script, Cue Card & Openers (always accessible on Say it & below) */}
        <div className="space-y-5 pt-2">
          {/* (a) Short Script */}
          <div className="rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="prepScript" className="font-display text-lg font-semibold text-[#172130]">
                Short script (in your profile style)
              </label>
              <button
                type="button"
                onClick={handleAdaptScriptToCurrentProfile}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#DCE4F0] bg-white px-3 py-1 text-xs font-semibold text-[#2B5F9E] hover:bg-[#EEF4FB]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Apply current profile style</span>
              </button>
            </div>
            <textarea
              id="prepScript"
              rows={4}
              value={streamingScriptText ?? prep.shortScript}
              onChange={(e) => setPrep((prev) => ({ ...prev, shortScript: e.target.value }))}
              placeholder="Your short script will appear here once built, or write your own."
              className="w-full rounded-xl border border-[#DCE4F0] bg-white p-3.5 text-base leading-relaxed"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleCopyText('script', prep.shortScript)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#DCE4F0] bg-white px-3 py-1.5 text-sm font-medium text-[#172130]"
              >
                <Copy className="h-4 w-4" />
                <span>Copy</span>
              </button>
              <button
                type="button"
                onClick={() => downloadTextFile('CalmBridge-Script.txt', prep.shortScript)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#DCE4F0] bg-white px-3 py-1.5 text-sm font-medium text-[#172130]"
              >
                <Download className="h-4 w-4" />
                <span>Download</span>
              </button>
              <button
                type="button"
                onClick={() => handleSavePrepAsCard(`${prep.situationLabel} script`, prep.shortScript)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#F2EFFA] px-3 py-1.5 text-sm font-medium text-[#322952]"
              >
                <LayoutGrid className="h-4 w-4" />
                <span>Save as card</span>
              </button>
            </div>
          </div>

          {/* (b) One-glance cue card (3 bullets) */}
          <div className="rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-5 space-y-3">
            <p className="font-display text-lg font-semibold text-[#172130]">
              One-glance cue card (3 bullet points)
            </p>
            <div className="space-y-2">
              {[0, 1, 2].map((idx) => (
                <div key={`cue-${idx}`} className="flex items-center gap-2">
                  <span className="font-bold text-[#2B5F9E]">•</span>
                  <input
                    type="text"
                    value={prep.cueCardBullets[idx] ?? ''}
                    onChange={(e) => {
                      const next = [...prep.cueCardBullets];
                      next[idx] = e.target.value;
                      setPrep((prev) => ({ ...prev, cueCardBullets: next }));
                    }}
                    placeholder={`Cue bullet ${idx + 1}`}
                    aria-label={`Cue card bullet ${idx + 1}`}
                    className="flex-1 min-h-[40px] rounded-lg border border-[#DCE4F0] bg-white px-3 py-1.5 text-base"
                  />
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleCopyText('cue card', cueCardPlainText)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#DCE4F0] bg-white px-3 py-1.5 text-sm font-medium text-[#172130]"
              >
                <Copy className="h-4 w-4" />
                <span>Copy</span>
              </button>
              <button
                type="button"
                onClick={() => downloadTextFile('CalmBridge-Cue-Card.txt', cueCardPlainText)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#DCE4F0] bg-white px-3 py-1.5 text-sm font-medium text-[#172130]"
              >
                <Download className="h-4 w-4" />
                <span>Download</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  handleSavePrepAsCard(`${prep.situationLabel} cue card`, cueCardPlainText)
                }
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#F2EFFA] px-3 py-1.5 text-sm font-medium text-[#322952]"
              >
                <LayoutGrid className="h-4 w-4" />
                <span>Save as card</span>
              </button>
            </div>
          </div>

          {/* (c) 2-3 Ready-to-use Openers */}
          <div className="rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-5 space-y-3">
            <p className="font-display text-lg font-semibold text-[#172130]">
              Ready-to-use openers
            </p>
            <div className="space-y-2">
              {prep.openers.map((op, idx) => (
                <div key={`op-${idx}`} className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={op}
                    onChange={(e) => {
                      const next = [...prep.openers];
                      next[idx] = e.target.value;
                      setPrep((prev) => ({ ...prev, openers: next }));
                    }}
                    aria-label={`Opener ${idx + 1}`}
                    className="flex-1 min-w-[220px] min-h-[40px] rounded-lg border border-[#DCE4F0] bg-white px-3 py-1.5 text-base"
                  />
                  <button
                    type="button"
                    onClick={() => handleCopyText('opener', op)}
                    className="min-h-[38px] rounded-lg border border-[#DCE4F0] bg-white px-3 py-1 text-xs font-medium text-[#172130]"
                  >
                    Copy
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSavePrepAsCard('Conversation opener', op)}
                    className="min-h-[38px] rounded-lg bg-[#F2EFFA] px-3 py-1 text-xs font-medium text-[#322952]"
                  >
                    Save card
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => persistCurrentPrep(prep, 'Preparation saved on this device.')}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#2B5F9E] px-5 py-2.5 text-base font-semibold text-white hover:bg-[#214C80]"
            >
              <Save className="h-4 w-4" />
              <span>Save changes</span>
            </button>
          </div>
        </div>
      </section>

      {/* 4. If it gets hard: Backup phrases (instant) & They might ask... */}
      <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6 space-y-6">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#172130]">
            4. If it gets hard
          </h2>
          <p className="mt-1 text-sm text-[#435266]">
            Instant backup phrases you can read, play, or save anytime (no waiting, no AI call).
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {INSTANT_BACKUP_PHRASES.map((bp) => (
            <div
              key={bp.id}
              className="rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-4 space-y-2"
            >
              <p className="text-base font-semibold text-[#172130]">“{bp.text}”</p>
              <p className="text-xs text-[#435266]">{bp.whenUseful}</p>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => handleCopyText('backup phrase', bp.text)}
                  className="min-h-[34px] rounded-lg border border-[#DCE4F0] bg-white px-2.5 py-1 text-xs font-medium text-[#172130]"
                >
                  Copy
                </button>
                {hasSpeechSynthesis() && (
                  <button
                    type="button"
                    onClick={() => speakAloud(bp.text, 0.9)}
                    className="min-h-[34px] rounded-lg border border-[#DCE4F0] bg-white px-2.5 py-1 text-xs font-medium text-[#172130]"
                  >
                    Listen
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleSavePrepAsCard('Backup phrase', bp.text)}
                  className="min-h-[34px] rounded-lg bg-[#F2EFFA] px-2.5 py-1 text-xs font-medium text-[#322952]"
                >
                  Save as card
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* They might ask... */}
        <div className="space-y-3 pt-4 border-t border-[#EEF2F7]">
          <div>
            <h3 className="font-display text-lg font-semibold text-[#172130]">They might ask...</h3>
            <p className="text-xs text-[#435266]">
              Suggested possibilities to help you feel ready — not facts or predictions about what
              the other person will say. Edit any answer so it sounds like you.
            </p>
          </div>

          {prep.likelyQuestions.length === 0 ? (
            <p className="text-sm text-[#435266]">
              Build your script and cue card above to generate 3 suggested questions for this
              situation.
            </p>
          ) : (
            <div className="space-y-3">
              {prep.likelyQuestions.map((item: LikelyQuestionItem, idx: number) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-4 space-y-2"
                >
                  <p className="text-sm font-semibold text-[#172130]">{item.question}</p>
                  <input
                    type="text"
                    value={item.suggestedAnswer}
                    onChange={(e) => {
                      const next = [...prep.likelyQuestions];
                      next[idx] = { ...next[idx], suggestedAnswer: e.target.value };
                      setPrep((prev) => ({ ...prev, likelyQuestions: next }));
                    }}
                    aria-label={`Suggested answer ${idx + 1}`}
                    className="w-full min-h-[40px] rounded-lg border border-[#DCE4F0] bg-white px-3 py-1.5 text-sm"
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 5. Optional private rehearsal (collapsed by default) */}
      <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6 space-y-4">
        <button
          type="button"
          onClick={() => setRehearsalOpen((prev) => !prev)}
          aria-expanded={rehearsalOpen}
          className="flex w-full items-center justify-between gap-3 text-left"
        >
          <div>
            <h2 className="font-display text-xl font-semibold text-[#172130]">
              5. Optional private rehearsal
            </h2>
            <p className="text-sm text-[#435266]">
              Optional tools to listen to your script or hear yourself back privately. Collapsed by
              default — skip anytime.
            </p>
          </div>
          {rehearsalOpen ? (
            <ChevronUp className="h-5 w-5 text-[#435266] shrink-0" />
          ) : (
            <ChevronDown className="h-5 w-5 text-[#435266] shrink-0" />
          )}
        </button>

        {rehearsalOpen && (
          <div className="space-y-5 pt-4 border-t border-[#EEF2F7]">
            <p className="text-xs text-[#435266]">
              Private self-check only. CalmBridge AI is not speech therapy and does not score,
              grade, measure, or treat any speech condition.
            </p>

            {/* (a) Listen to my script */}
            <div className="rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-4 space-y-3">
              <p className="font-semibold text-[#172130]">Listen to my script (instant, on-device)</p>
              <div className="flex flex-wrap items-center gap-3">
                <label htmlFor="ttsSpeedSelect" className="text-sm text-[#435266]">
                  Speed:
                </label>
                <select
                  id="ttsSpeedSelect"
                  value={ttsSpeed}
                  onChange={(e) => setTtsSpeed(Number(e.target.value))}
                  className="min-h-[38px] rounded-lg border border-[#DCE4F0] bg-white px-3 py-1 text-sm"
                >
                  <option value={0.75}>0.75x (Slow)</option>
                  <option value={0.9}>0.9x (Calm)</option>
                  <option value={1.0}>1.0x (Standard)</option>
                  <option value={1.15}>1.15x (Brisk)</option>
                </select>
                <button
                  type="button"
                  disabled={!hasSpeechSynthesis() || !(prep.shortScript || prep.mostImportantFirst)}
                  onClick={() =>
                    speakAloud(prep.shortScript || prep.mostImportantFirst, ttsSpeed)
                  }
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#2B5F9E] px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
                >
                  <Volume2 className="h-4 w-4" />
                  <span>Listen to my script</span>
                </button>
                <button
                  type="button"
                  onClick={stopSpeaking}
                  className="min-h-[40px] rounded-lg border border-[#DCE4F0] bg-white px-3 py-1.5 text-sm text-[#172130]"
                >
                  Stop
                </button>
              </div>
              {!hasSpeechSynthesis() && (
                <p className="text-xs text-[#435266]">
                  Read-aloud voice is not supported in this browser.
                </p>
              )}
            </div>

            {/* (b) Record and listen back */}
            <div className="rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-4 space-y-3">
              <p className="font-semibold text-[#172130]">Record and listen back (for your ears only)</p>
              <p className="text-xs text-[#435266]">
                Recordings stay on this device and are automatically deleted when you leave this page
                unless you tap Keep.
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleToggleRecordPlayback}
                  className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white ${
                    recordingMic ? 'bg-red-700 hover:bg-red-800' : 'bg-[#5B4D8A] hover:bg-[#493D70]'
                  }`}
                >
                  {recordingMic ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  <span>{recordingMic ? 'Stop recording' : 'Record & listen back'}</span>
                </button>

                <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-[#314155]">
                  <input
                    type="checkbox"
                    checked={showNeutralPace}
                    onChange={(e) => setShowNeutralPace(e.target.checked)}
                    className="h-4 w-4 accent-[#2B5F9E]"
                  />
                  <span>Show my pace (optional neutral words per minute)</span>
                </label>
              </div>

              {micError && <p className="text-sm text-amber-800">{micError}</p>}

              {!hasSpeechRecognition() && (
                <p className="text-xs text-[#435266]">
                  Live speech-to-text is not available in this browser, so side-by-side transcript
                  view is skipped. Audio playback still works where microphone access is allowed.
                </p>
              )}

              {(ephemeralAudioUrl || prep.keptRecordingDataUrl) && (
                <div className="space-y-2 rounded-lg border border-[#DCE4F0] bg-white p-3">
                  <audio
                    controls
                    src={ephemeralAudioUrl ?? prep.keptRecordingDataUrl}
                    className="w-full"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    {!prep.keptRecordingDataUrl && ephemeralBlob && (
                      <button
                        type="button"
                        onClick={handleKeepRecording}
                        className="min-h-[36px] rounded-lg bg-[#2B5F9E] px-3 py-1 text-xs font-semibold text-white"
                      >
                        Keep recording on this device
                      </button>
                    )}
                    {prep.keptRecordingDataUrl && (
                      <span className="text-xs font-medium text-emerald-800">
                        Kept on this device
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={handleDiscardRecording}
                      className="min-h-[36px] rounded-lg border border-red-200 px-3 py-1 text-xs font-medium text-red-700"
                    >
                      Discard recording
                    </button>
                  </div>
                </div>
              )}

              {hasSpeechRecognition() && rehearsalTranscript && (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 pt-2">
                  <div className="rounded-lg border border-[#DCE4F0] bg-white p-3">
                    <p className="text-xs font-semibold text-[#435266]">Your script</p>
                    <p className="mt-1 text-sm text-[#172130]">
                      {prep.shortScript || prep.mostImportantFirst || 'No script yet'}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#DCE4F0] bg-white p-3">
                    <p className="text-xs font-semibold text-[#435266]">What you said</p>
                    <p className="mt-1 text-sm text-[#172130]">{rehearsalTranscript}</p>
                    {neutralWpm !== null && (
                      <p className="mt-2 text-xs text-[#435266] tabular-nums">
                        Neutral pace note: about {neutralWpm} words per minute.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* 6. After the event: How did it go? */}
      <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#172130]">
              6. After the conversation (optional)
            </h2>
            <p className="text-sm text-[#435266]">
              Log how it went afterwards to feed Insights — and optionally include it in Summary &
              Care Circle.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAfterPanelOpen((prev) => !prev)}
            className="min-h-[40px] rounded-xl border border-[#D4CBEB] bg-[#F2EFFA] px-4 py-1.5 text-sm font-semibold text-[#322952]"
          >
            {afterPanelOpen ? 'Hide reflection' : 'How did it go?'}
          </button>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-medium text-[#172130]">
          <input
            type="checkbox"
            checked={prep.includeInSharePacket}
            onChange={(e) =>
              persistCurrentPrep({ ...prep, includeInSharePacket: e.target.checked })
            }
            className="h-4 w-4 accent-[#2B5F9E]"
          />
          <span>Available to include in my Summary & Care Circle share packet</span>
        </label>

        {afterPanelOpen && (
          <div className="space-y-4 pt-3 border-t border-[#EEF2F7]">
            <div className="flex flex-wrap gap-2.5">
              {(
                [
                  { id: 'as_planned', label: 'It went as planned' },
                  { id: 'partly', label: 'Partly' },
                  { id: 'could_not_say_all', label: "I couldn't say it all" },
                ] as Array<{ id: PrepAfterOutcome; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAfterOutcome(opt.id)}
                  className={`min-h-[42px] rounded-xl border px-4 py-2 text-sm font-medium ${
                    afterOutcome === opt.id
                      ? 'border-[#2B5F9E] bg-[#EEF4FB] text-[#172130]'
                      : 'border-[#DCE4F0] bg-white text-[#435266]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[#172130]">
                How confident did you feel? (optional self-report, never graded)
              </p>
              <div className="flex flex-wrap gap-2">
                {[1, 2, 3, 4, 5].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setAfterConfidence(afterConfidence === val ? undefined : val)}
                    className={`min-h-[38px] min-w-[44px] rounded-lg border px-3 py-1 text-sm font-medium tabular-nums ${
                      afterConfidence === val
                        ? 'border-[#5B4D8A] bg-[#F2EFFA] text-[#322952]'
                        : 'border-[#DCE4F0] bg-white text-[#435266]'
                    }`}
                  >
                    {val}/5
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="afterNoteInput" className="block text-sm font-semibold text-[#172130]">
                Short note (optional)
              </label>
              <textarea
                id="afterNoteInput"
                rows={2}
                value={afterNote}
                onChange={(e) => setAfterNote(e.target.value)}
                placeholder="e.g. Showing my cue card helped at the start, though I ran out of time for my third question."
                className="mt-1 w-full rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-3 text-base"
              />
            </div>

            <button
              type="button"
              disabled={draftingReflection}
              onClick={handleDraftAfterReflection}
              className="min-h-[40px] rounded-xl border border-[#D4CBEB] bg-[#F2EFFA] px-4 py-1.5 text-sm font-semibold text-[#322952]"
            >
              {draftingReflection ? 'Drafting...' : 'Help draft "Next time..." & "What helped"'}
            </button>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <label htmlFor="afterNextInput" className="block text-xs font-semibold text-[#172130]">
                  Next time I would like to...
                </label>
                <input
                  id="afterNextInput"
                  type="text"
                  value={afterNextTime}
                  onChange={(e) => setAfterNextTime(e.target.value)}
                  className="mt-1 w-full min-h-[40px] rounded-lg border border-[#DCE4F0] bg-[#FAFBFD] px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="afterHelpedInput" className="block text-xs font-semibold text-[#172130]">
                  What helped
                </label>
                <input
                  id="afterHelpedInput"
                  type="text"
                  value={afterWhatHelped}
                  onChange={(e) => setAfterWhatHelped(e.target.value)}
                  className="mt-1 w-full min-h-[40px] rounded-lg border border-[#DCE4F0] bg-[#FAFBFD] px-3 py-1.5 text-sm"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={handleSaveAfterReflection}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2B5F9E] px-5 py-2 text-sm font-semibold text-white hover:bg-[#214C80]"
            >
              <Check className="h-4 w-4" />
              <span>Save reflection to Insights</span>
            </button>
          </div>
        )}
      </section>

      {/* 7. Saved Preparations List */}
      <section className="rounded-2xl border border-[#DCE4F0] bg-white p-6 space-y-4">
        <h2 className="font-display text-xl font-semibold text-[#172130]">
          Saved preparations ({speechPreps.length})
        </h2>

        {speechPreps.length === 0 ? (
          <p className="text-base text-[#435266]">
            No saved preparations yet. Organise your thoughts or save a script above to keep it on
            this device.
          </p>
        ) : (
          <div className="space-y-3">
            {speechPreps.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-4"
              >
                <div className="space-y-1">
                  <p className="font-semibold text-[#172130]">
                    {item.situationLabel}
                    {item.withWhom ? ` · with ${item.withWhom}` : ''}
                  </p>
                  <p className="text-xs text-[#435266] tabular-nums">
                    Updated {new Date(item.updatedAt).toLocaleDateString()}
                    {item.afterReflection
                      ? ` · Logged: ${
                          item.afterReflection.outcome === 'as_planned'
                            ? 'Went as planned'
                            : item.afterReflection.outcome === 'partly'
                              ? 'Partly'
                              : "Couldn't say it all"
                        }`
                      : ''}
                  </p>
                  {item.mostImportantFirst && (
                    <p className="text-sm text-[#314155]">“{item.mostImportantFirst}”</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPrep(item);
                      setRagPassages(item.retrievedPassages ?? []);
                      if (item.afterReflection) {
                        setAfterOutcome(item.afterReflection.outcome);
                        setAfterNote(item.afterReflection.note);
                        setAfterNextTime(item.afterReflection.nextTimeWouldLike);
                        setAfterWhatHelped(item.afterReflection.whatHelped);
                      }
                      setStatusBanner(`Opened "${item.situationLabel}" for editing.`);
                    }}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#DCE4F0] bg-white px-3 py-1 text-xs font-semibold text-[#2B5F9E] hover:bg-[#EEF4FB]"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span>Open / Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPrep(item);
                      setAfterPanelOpen(true);
                    }}
                    className="min-h-[36px] rounded-lg border border-[#D4CBEB] bg-[#F2EFFA] px-3 py-1 text-xs font-semibold text-[#322952]"
                  >
                    How did it go?
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDuplicatePrep(item)}
                    className="min-h-[36px] rounded-lg border border-[#DCE4F0] bg-white px-3 py-1 text-xs font-medium text-[#172130]"
                  >
                    Duplicate
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeletePrep(item.id)}
                    aria-label={`Delete preparation ${item.situationLabel}`}
                    className="min-h-[36px] rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
