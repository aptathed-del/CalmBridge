/**
 * Shared TypeScript types for CalmBridge AI.
 */

export type ResponseLength = 'short' | 'medium' | 'detailed';
export type InteractionStyle = 'gentle' | 'direct' | 'encouraging';

export interface CommunicationPreferences {
  shortSentences: boolean;
  simpleWords: boolean;
  stepByStep: boolean;
  visualCards: boolean;
  extraTime: boolean;
  examples: boolean;
  minimalAnimation: boolean;
}

export interface UserProfile {
  id: string;
  displayName: string;
  ageGroup?: 'under18' | 'adult' | 'prefer_not_to_say';
  preferences: CommunicationPreferences;
  responseLength: ResponseLength;
  interactionStyle: InteractionStyle;
  supportRequirements: string;
  personalGoalsText: string;
  helpfulApproaches: string;
  trustedContactId?: string;
  hasSeenPrivacyNotice?: boolean;
  hasAcceptedCareCircleConsent?: boolean;
  professionalAccessAuthorised?: boolean;
  attentionThresholdPercent?: number;
  analysisEnabled?: boolean;
  isSampleProfile: boolean;
  updatedAt: string;
}

export type ActivityKind =
  | 'expressing_need'
  | 'describing_experience'
  | 'communicating_preferences'
  | 'say_it_with_card'
  | 'name_the_feeling';

export interface DailyCheckin {
  id: string;
  dateKey: string;
  createdAt: string;
  feeling: string;
  helpArea: string;
  activityType: ActivityKind;
  userNotes: string;
  generatedSupportText: string;
  suggestedExercise: string;
  completed: boolean;
  stressLevel?: number;
  wellbeingLevel?: number;
  communicationComfort?: number;
  energyLevel?: number;
  hadCommunicationDifficulty?: boolean;
  isSyntheticDemo?: boolean;
}

export interface CompletedActivity {
  id: string;
  createdAt: string;
  activityType: ActivityKind;
  title: string;
  userInput: string;
  generatedOutput: string;
  adaptationsApplied: string[];
}

export interface GoalItem {
  id: string;
  text: string;
  completed: boolean;
  createdAt: string;
  completedAt?: string;
}

export type KBContentStatus =
  | 'Demonstration material'
  | 'Professionally reviewed'
  | 'User-provided';

export interface KBDocument {
  id: string;
  title: string;
  sourceName: string;
  documentRef: string;
  status: KBContentStatus;
  content: string;
  fileType: 'sample' | 'txt' | 'pdf';
  createdAt: string;
}

export interface RetrievedPassage {
  chunkId: string;
  docId: string;
  title: string;
  sourceName: string;
  documentRef: string;
  status: KBContentStatus;
  text: string;
  score: number;
}

export type DetectedIntent =
  | 'need_break'
  | 'dont_understand'
  | 'need_more_time'
  | 'finding_difficult'
  | 'need_help'
  | 'explain_experience'
  | 'share_preference'
  | 'general';

export interface PersonalisationExplanation {
  detectedIntent: DetectedIntent;
  intentLabel: string;
  rulesApplied: string[];
  valuesApplied: string[];
  postProcessingNotes: string[];
  contextMessagesUsed: number;
}

export interface SuggestedCard {
  title: string;
  message: string;
}

export interface ChatMessage {
  id: string;
  sessionId: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  remembered: boolean;
  addedToSummary?: boolean;
  mode?: 'live' | 'demo';
  fallbackReason?: string;
  explanation?: PersonalisationExplanation;
  retrievedPassages?: RetrievedPassage[];
  noSourceNotice?: string;
  readyToUseSentence?: string;
  suggestedCard?: SuggestedCard;
  offerCooldown?: boolean;
  offerPrepareToSpeak?: boolean;
  safetyNotice?: string;
  isCrisisFallback?: boolean;
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  rollingSummary?: string;
  messages: ChatMessage[];
}

export interface CommunicationCard {
  id: string;
  title: string;
  message: string;
  category: 'preset' | 'custom' | 'ai-generated' | 'case-file' | 'prep-card';
  createdAt: string;
}

export interface CandidateFeelingWord {
  word: string;
  explanation: string;
}

export interface EmotionEntry {
  id: string;
  createdAt: string;
  weather: string;
  intensity: number;
  bodyClues: string[];
  scenePlace: string;
  scenePeople: string;
  sceneEvent: string;
  thoughtBubble: string;
  chosenFeelings: string[];
  needChosen: string;
  caseFileSummary: string;
  readySentence: string;
  includeInSharePacket: boolean;
}

export type CoolDownKind =
  | 'breathing'
  | 'grounding_54321'
  | 'shoulder_release'
  | 'count_back_20'
  | 'one_small_thing';

export type CoolDownOutcome =
  | 'A bit calmer'
  | 'About the same'
  | 'Still finding it hard'
  | 'Stopped early';

export interface CoolDownSession {
  id: string;
  createdAt: string;
  kind: CoolDownKind;
  title: string;
  completedFull: boolean;
  feelingAfter: CoolDownOutcome;
  smallStepText?: string;
  chatId?: string;
}

export type InsightCategory = 'topic' | 'feeling' | 'need' | 'strategy' | 'sentence';

export interface InsightEvidence {
  snippet: string;
  date: string;
  chatId: string;
}

export interface InsightItem {
  id: string;
  type: InsightCategory;
  label: string;
  count: number;
  evidence: InsightEvidence[];
  sourceChatIds: string[];
  hiddenByUser: boolean;
  approvedToShare: boolean;
  sourceKind: 'local' | 'ai' | 'cooldown' | 'prep';
  createdAt: string;
  updatedAt: string;
}

export type PrepSituationType =
  | 'appointment'
  | 'school_or_work'
  | 'asking_for_help'
  | 'explaining_difficult'
  | 'something_else';

export type PrepRouteId = 'say' | 'read' | 'show' | 'send';

export type PrepAfterOutcome = 'as_planned' | 'partly' | 'could_not_say_all';

export interface LikelyQuestionItem {
  id: string;
  question: string;
  suggestedAnswer: string;
}

export interface PrepAfterReflection {
  outcome: PrepAfterOutcome;
  selfReportedConfidence?: number;
  note: string;
  nextTimeWouldLike: string;
  whatHelped: string;
  loggedAt: string;
}

export interface SpeechPrepItem {
  id: string;
  createdAt: string;
  updatedAt: string;
  situationType: PrepSituationType;
  situationLabel: string;
  customSituationText?: string;
  withWhom: string;
  preferredStyleNote: string;
  rawThoughts: string;
  mostImportantFirst: string;
  keyPoints: string[];
  shortScript: string;
  cueCardBullets: string[];
  openers: string[];
  likelyQuestions: LikelyQuestionItem[];
  sendFirstMessage: string;
  chosenRoute?: PrepRouteId;
  keptRecordingDataUrl?: string;
  mode: 'live' | 'demo';
  retrievedPassages?: RetrievedPassage[];
  afterReflection?: PrepAfterReflection;
  includeInSharePacket: boolean;
}

export interface ValueEntry {
  id: string;
  label: string;
  reason: string;
  generatedStatement: string;
  boundaryAsk: string;
  updatedAt: string;
}

export type CareRole =
  | 'Doctor'
  | 'Counsellor'
  | 'Teacher'
  | 'Parent or Guardian'
  | 'Other Trusted Person';

export interface CareCircleContact {
  id: string;
  name: string;
  role: CareRole;
  contactInfo: string;
  note: string;
  createdAt: string;
}

export interface SharedPacketLog {
  id: string;
  createdAt: string;
  recipientId: string;
  recipientName: string;
  recipientRole: CareRole;
  method: 'mailto' | 'clipboard' | 'download';
  includedSections: string[];
  packetText: string;
}

export interface CounsellorDemoNote {
  id: string;
  createdAt: string;
  authorLabel: string;
  noteText: string;
}

export interface SummarySections {
  wantedToCommunicate: string;
  difficultSituations: string;
  whatHelped: string;
  communicationPreferences: string;
  myValues: string;
  myGoals: string;
  importantPointsToShare: string;
}

export interface CommunicationSummary {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  sourceCheckinIds: string[];
  sourceMessageIds: string[];
  sourceEmotionIds: string[];
  sections: SummarySections;
}
