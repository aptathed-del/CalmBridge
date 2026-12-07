/**
 * IndexedDB Persistence Wrapper for CalmBridge AI (with automatic localStorage fallback).
 * Stores: profile, checkins, activities, conversations, goals, summaries, cards,
 *         emotionEntries, speechPrep, values, careCircle, sharedPackets,
 *         kbDocuments, counsellorNotes, insights, cooldowns.
 */

import {
  CareCircleContact,
  ChatSession,
  CommunicationCard,
  CommunicationSummary,
  CompletedActivity,
  CoolDownSession,
  CounsellorDemoNote,
  DailyCheckin,
  EmotionEntry,
  GoalItem,
  InsightItem,
  KBDocument,
  SharedPacketLog,
  SpeechPrepItem,
  UserProfile,
  ValueEntry,
} from './types';

const DB_NAME = 'calmbridge_ai_db_v3';
const DB_VERSION = 2;

export const STORE_NAMES = {
  profile: 'profile',
  checkins: 'checkins',
  activities: 'activities',
  conversations: 'conversations',
  goals: 'goals',
  summaries: 'summaries',
  cards: 'cards',
  emotionEntries: 'emotionEntries',
  speechPrep: 'speechPrep',
  values: 'values',
  careCircle: 'careCircle',
  sharedPackets: 'sharedPackets',
  kbDocuments: 'kbDocuments',
  counsellorNotes: 'counsellorNotes',
  insights: 'insights',
  cooldowns: 'cooldowns',
} as const;

type StoreName = (typeof STORE_NAMES)[keyof typeof STORE_NAMES];

const LOCAL_FALLBACK_PREFIX = 'calmbridge_v3_fallback_';

export const PRESET_CARDS: Omit<CommunicationCard, 'createdAt'>[] = [
  {
    id: 'preset-help',
    title: 'I need some help',
    message: 'I need a little help right now. Could you please assist me step by step?',
    category: 'preset',
  },
  {
    id: 'preset-break',
    title: 'I need a break',
    message: 'I need a short quiet break right now. I will come back when I am ready.',
    category: 'preset',
  },
  {
    id: 'preset-difficult',
    title: 'I am finding this difficult',
    message: 'I am finding this difficult at the moment. Please be patient with me.',
    category: 'preset',
  },
  {
    id: 'preset-explain',
    title: 'I want to explain something',
    message: 'I have something important to explain. Please give me a moment to share it.',
    category: 'preset',
  },
  {
    id: 'preset-time',
    title: 'I need more time',
    message: 'I heard you, and I need a few extra seconds to think before I reply.',
    category: 'preset',
  },
  {
    id: 'preset-understand',
    title: 'I do not understand',
    message: 'I do not understand yet. Could you explain that again using simpler words?',
    category: 'preset',
  },
];

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (database.objectStoreNames.contains('speechSessions')) {
          database.deleteObjectStore('speechSessions');
        }
        Object.values(STORE_NAMES).forEach((storeName) => {
          if (!database.objectStoreNames.contains(storeName)) {
            database.createObjectStore(storeName, { keyPath: 'id' });
          }
        });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

function readFallback<T>(store: StoreName): T[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_FALLBACK_PREFIX + store);
    return raw ? (JSON.parse(raw) as T[]) : [];
  } catch {
    return [];
  }
}

function writeFallback<T>(store: StoreName, items: T[]): void {
  try {
    window.localStorage.setItem(LOCAL_FALLBACK_PREFIX + store, JSON.stringify(items));
  } catch {
    // Ignore quota errors
  }
}

async function getAll<T>(store: StoreName): Promise<T[]> {
  const database = await openDatabase();
  if (!database) return readFallback<T>(store);

  return new Promise((resolve) => {
    try {
      const tx = database.transaction(store, 'readonly');
      const req = tx.objectStore(store).getAll();
      req.onsuccess = () => resolve((req.result as T[]) ?? []);
      req.onerror = () => resolve(readFallback<T>(store));
    } catch {
      resolve(readFallback<T>(store));
    }
  });
}

async function putItem<T extends { id: string }>(store: StoreName, item: T): Promise<void> {
  const database = await openDatabase();
  if (!database) {
    const existing = readFallback<T>(store).filter((entry) => entry.id !== item.id);
    existing.push(item);
    writeFallback(store, existing);
    return;
  }

  return new Promise((resolve) => {
    try {
      const tx = database.transaction(store, 'readwrite');
      tx.objectStore(store).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => {
        const existing = readFallback<T>(store).filter((entry) => entry.id !== item.id);
        existing.push(item);
        writeFallback(store, existing);
        resolve();
      };
    } catch {
      resolve();
    }
  });
}

async function deleteItem(store: StoreName, id: string): Promise<void> {
  const database = await openDatabase();
  if (!database) {
    const remaining = readFallback<{ id: string }>(store).filter((entry) => entry.id !== id);
    writeFallback(store, remaining);
    return;
  }

  return new Promise((resolve) => {
    try {
      const tx = database.transaction(store, 'readwrite');
      tx.objectStore(store).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function clearStore(store: StoreName): Promise<void> {
  const database = await openDatabase();
  if (!database) {
    writeFallback(store, []);
    return;
  }

  return new Promise((resolve) => {
    try {
      const tx = database.transaction(store, 'readwrite');
      tx.objectStore(store).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function getLocalDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export const db = {
  async getProfile(): Promise<UserProfile | null> {
    const profiles = await getAll<UserProfile>(STORE_NAMES.profile);
    return profiles.find((p) => p.id === 'active_profile') ?? profiles[0] ?? null;
  },

  async saveProfile(profile: Omit<UserProfile, 'id' | 'updatedAt'>): Promise<UserProfile> {
    const record: UserProfile = {
      ...profile,
      id: 'active_profile',
      updatedAt: new Date().toISOString(),
    };
    await putItem(STORE_NAMES.profile, record);
    return record;
  },

  async getCheckins(): Promise<DailyCheckin[]> {
    const items = await getAll<DailyCheckin>(STORE_NAMES.checkins);
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async saveCheckin(checkin: DailyCheckin): Promise<DailyCheckin> {
    await putItem(STORE_NAMES.checkins, checkin);
    return checkin;
  },

  async getCheckinStatus(): Promise<{
    doneToday: boolean;
    streakDays: number;
    totalCompleted: number;
    latestCheckin: DailyCheckin | null;
  }> {
    const all = await this.getCheckins();
    const completed = all.filter((c) => c.completed);
    const todayKey = getLocalDateKey();
    const completedDates = new Set(completed.map((c) => c.dateKey));
    const doneToday = completedDates.has(todayKey);

    let streakDays = 0;
    const cursor = new Date();
    if (!doneToday) cursor.setDate(cursor.getDate() - 1);
    while (completedDates.has(getLocalDateKey(cursor))) {
      streakDays += 1;
      cursor.setDate(cursor.getDate() - 1);
    }

    return {
      doneToday,
      streakDays,
      totalCompleted: completed.length,
      latestCheckin: completed[0] ?? null,
    };
  },

  async getActivities(): Promise<CompletedActivity[]> {
    const items = await getAll<CompletedActivity>(STORE_NAMES.activities);
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async saveActivity(activity: CompletedActivity): Promise<CompletedActivity> {
    await putItem(STORE_NAMES.activities, activity);
    return activity;
  },

  async getGoals(): Promise<GoalItem[]> {
    const items = await getAll<GoalItem>(STORE_NAMES.goals);
    return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  },

  async saveGoal(goal: GoalItem): Promise<GoalItem> {
    await putItem(STORE_NAMES.goals, goal);
    return goal;
  },

  async deleteGoal(id: string): Promise<void> {
    await deleteItem(STORE_NAMES.goals, id);
  },

  async getConversations(): Promise<ChatSession[]> {
    const items = await getAll<ChatSession>(STORE_NAMES.conversations);
    return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },

  async saveConversation(session: ChatSession): Promise<ChatSession> {
    await putItem(STORE_NAMES.conversations, session);
    return session;
  },

  async deleteConversation(id: string): Promise<void> {
    await deleteItem(STORE_NAMES.conversations, id);
  },

  async clearAllConversations(): Promise<void> {
    await clearStore(STORE_NAMES.conversations);
  },

  async getCards(): Promise<CommunicationCard[]> {
    let cards = await getAll<CommunicationCard>(STORE_NAMES.cards);
    if (cards.length === 0) {
      const now = new Date().toISOString();
      for (const preset of PRESET_CARDS) {
        await putItem(STORE_NAMES.cards, { ...preset, createdAt: now });
      }
      cards = await getAll<CommunicationCard>(STORE_NAMES.cards);
    }
    return cards.sort((a, b) => {
      if (a.category === 'preset' && b.category !== 'preset') return -1;
      if (a.category !== 'preset' && b.category === 'preset') return 1;
      return b.createdAt.localeCompare(a.createdAt);
    });
  },

  async saveCard(card: CommunicationCard): Promise<CommunicationCard> {
    await putItem(STORE_NAMES.cards, card);
    return card;
  },

  async deleteCard(id: string): Promise<void> {
    await deleteItem(STORE_NAMES.cards, id);
  },

  async getSummaries(): Promise<CommunicationSummary[]> {
    const items = await getAll<CommunicationSummary>(STORE_NAMES.summaries);
    return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },

  async saveSummary(summary: CommunicationSummary): Promise<CommunicationSummary> {
    await putItem(STORE_NAMES.summaries, summary);
    return summary;
  },

  async deleteSummary(id: string): Promise<void> {
    await deleteItem(STORE_NAMES.summaries, id);
  },

  async getEmotionEntries(): Promise<EmotionEntry[]> {
    const items = await getAll<EmotionEntry>(STORE_NAMES.emotionEntries);
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async saveEmotionEntry(entry: EmotionEntry): Promise<EmotionEntry> {
    await putItem(STORE_NAMES.emotionEntries, entry);
    return entry;
  },

  async deleteEmotionEntry(id: string): Promise<void> {
    await deleteItem(STORE_NAMES.emotionEntries, id);
  },

  async getSpeechPreps(): Promise<SpeechPrepItem[]> {
    const items = await getAll<SpeechPrepItem>(STORE_NAMES.speechPrep);
    return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },

  async saveSpeechPrep(prep: SpeechPrepItem): Promise<SpeechPrepItem> {
    await putItem(STORE_NAMES.speechPrep, prep);
    return prep;
  },

  async deleteSpeechPrep(id: string): Promise<void> {
    await deleteItem(STORE_NAMES.speechPrep, id);
  },

  async getValues(): Promise<ValueEntry[]> {
    const items = await getAll<ValueEntry>(STORE_NAMES.values);
    return items.sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
  },

  async replaceAllValues(entries: ValueEntry[]): Promise<void> {
    await clearStore(STORE_NAMES.values);
    for (const entry of entries) {
      await putItem(STORE_NAMES.values, entry);
    }
  },

  async getCareCircle(): Promise<CareCircleContact[]> {
    const items = await getAll<CareCircleContact>(STORE_NAMES.careCircle);
    return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  },

  async saveCareContact(contact: CareCircleContact): Promise<CareCircleContact> {
    await putItem(STORE_NAMES.careCircle, contact);
    return contact;
  },

  async deleteCareContact(id: string): Promise<void> {
    await deleteItem(STORE_NAMES.careCircle, id);
  },

  async getSharedPackets(): Promise<SharedPacketLog[]> {
    const items = await getAll<SharedPacketLog>(STORE_NAMES.sharedPackets);
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async saveSharedPacket(packet: SharedPacketLog): Promise<SharedPacketLog> {
    await putItem(STORE_NAMES.sharedPackets, packet);
    return packet;
  },

  async deleteSharedPacket(id: string): Promise<void> {
    await deleteItem(STORE_NAMES.sharedPackets, id);
  },

  async getCounsellorNotes(): Promise<CounsellorDemoNote[]> {
    const items = await getAll<CounsellorDemoNote>(STORE_NAMES.counsellorNotes);
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async saveCounsellorNote(note: CounsellorDemoNote): Promise<CounsellorDemoNote> {
    await putItem(STORE_NAMES.counsellorNotes, note);
    return note;
  },

  async deleteCounsellorNote(id: string): Promise<void> {
    await deleteItem(STORE_NAMES.counsellorNotes, id);
  },

  async getUploadedKBDocuments(): Promise<KBDocument[]> {
    const items = await getAll<KBDocument>(STORE_NAMES.kbDocuments);
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async saveKBDocument(doc: KBDocument): Promise<KBDocument> {
    await putItem(STORE_NAMES.kbDocuments, doc);
    return doc;
  },

  async deleteKBDocument(id: string): Promise<void> {
    await deleteItem(STORE_NAMES.kbDocuments, id);
  },

  // --- Insights & Cool-downs ---
  async getInsights(): Promise<InsightItem[]> {
    const items = await getAll<InsightItem>(STORE_NAMES.insights);
    return items.sort((a, b) => b.count - a.count || b.updatedAt.localeCompare(a.updatedAt));
  },

  async saveInsight(item: InsightItem): Promise<InsightItem> {
    await putItem(STORE_NAMES.insights, item);
    return item;
  },

  async deleteInsight(id: string): Promise<void> {
    await deleteItem(STORE_NAMES.insights, id);
  },

  async clearAllInsights(): Promise<void> {
    await clearStore(STORE_NAMES.insights);
  },

  async getCoolDowns(): Promise<CoolDownSession[]> {
    const items = await getAll<CoolDownSession>(STORE_NAMES.cooldowns);
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async saveCoolDown(session: CoolDownSession): Promise<CoolDownSession> {
    await putItem(STORE_NAMES.cooldowns, session);
    return session;
  },

  async deleteAllData(): Promise<void> {
    await Promise.all(Object.values(STORE_NAMES).map((store) => clearStore(store)));
    try {
      window.localStorage.removeItem(`${LOCAL_FALLBACK_PREFIX}speechSessions`);
    } catch {
      // Ignore
    }
    Object.values(STORE_NAMES).forEach((store) => {
      try {
        window.localStorage.removeItem(LOCAL_FALLBACK_PREFIX + store);
      } catch {
        // Ignore
      }
    });
  },
};
