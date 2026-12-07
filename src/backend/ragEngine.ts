/**
 * Fast, In-Memory Browser RAG Pipeline for CalmBridge AI.
 * Optimisations:
 * 1. Sample KB chunks & TF-IDF document frequencies are built ONCE at startup and cached in memory.
 * 2. Uploaded document chunks are memoised by document IDs/timestamps so chat turns never re-chunk.
 * 3. pdf.js (pdfjs-dist) is lazy-loaded ONLY when a user uploads a PDF file.
 * 4. Retrieved passages are trimmed cleanly (~60 words each) before entering prompts.
 *
 * Content status integrity:
 *  - "Demonstration material": sample guides, NOT reviewed by professionals
 *  - "Professionally reviewed": empty until reviewed by a qualified professional
 *  - "User-provided": user-uploaded .txt or .pdf resources
 */

import { SAMPLE_KB_DOCUMENTS } from '../knowledge_base/sample_resources';
import { KBDocument, RetrievedPassage } from './types';

export const NO_MATCHING_GUIDANCE_NOTICE =
  'No matching guidance was found, so this reply is general and not based on a source.';

export const MIN_RELEVANCE_THRESHOLD = 0.14;

const STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'been', 'but', 'by', 'can', 'could',
  'do', 'does', 'for', 'from', 'get', 'had', 'has', 'have', 'he', 'her', 'here',
  'him', 'his', 'how', 'i', 'if', 'in', 'into', 'is', 'it', 'its', 'just', 'like',
  'me', 'more', 'my', 'not', 'of', 'on', 'or', 'our', 'out', 'she', 'so', 'some',
  'than', 'that', 'the', 'their', 'them', 'then', 'there', 'these', 'they', 'this',
  'to', 'too', 'up', 'us', 'very', 'was', 'we', 'were', 'what', 'when', 'where',
  'which', 'who', 'why', 'will', 'with', 'would', 'you', 'your',
]);

export interface IndexedChunk {
  chunkId: string;
  docId: string;
  title: string;
  sourceName: string;
  documentRef: string;
  status: KBDocument['status'];
  text: string;
  tokens: string[];
  termCounts: Map<string, number>;
  embeddingVector: number[];
}

const EMBEDDING_DIM = 64;

const CONCEPT_GROUPS: Record<string, string[]> = {
  concept_medical_visit: ['doctor', 'clinician', 'physician', 'nurse', 'clinic', 'hospital', 'appointment', 'counsellor', 'therapist', 'visit', 'symptom', 'medicine'],
  concept_sensory_stress: ['loud', 'noise', 'noisy', 'crowd', 'crowded', 'bright', 'overwhelm', 'overwhelmed', 'sensory', 'hallway', 'stress', 'stressed'],
  concept_written_support: ['card', 'cards', 'cue', 'script', 'note', 'notes', 'written', 'write', 'read', 'summary', 'bullet'],
  concept_calm_regulation: ['calm', 'breath', 'breathe', 'breathing', 'pause', 'break', 'quiet', 'slow', 'slowly', 'ground', 'grounding'],
  concept_school_work: ['teacher', 'school', 'class', 'classroom', 'student', 'supervisor', 'meeting'],
  concept_emotion_worry: ['nervous', 'anxious', 'worried', 'worry', 'afraid', 'scared', 'feeling', 'feelings', 'emotion', 'emotions', 'upset', 'frustrated'],
};

function hashBucketAndSign(key: string): { bucket: number; sign: number } {
  let h = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const unsigned = h >>> 0;
  return {
    bucket: unsigned % EMBEDDING_DIM,
    sign: ((unsigned >>> 16) & 1) === 0 ? 1 : -1,
  };
}

export function buildSemanticVector(text: string): number[] {
  const vec = new Array<number>(EMBEDDING_DIM).fill(0);
  const tokens = tokenizeText(text);
  for (const tok of tokens) {
    const tokHash = hashBucketAndSign(`tok:${tok}`);
    vec[tokHash.bucket] += tokHash.sign * 1.0;

    for (let i = 0; i <= tok.length - 3; i += 1) {
      const triHash = hashBucketAndSign(`tri:${tok.slice(i, i + 3)}`);
      vec[triHash.bucket] += triHash.sign * 0.15;
    }

    for (const [concept, words] of Object.entries(CONCEPT_GROUPS)) {
      if (words.includes(tok)) {
        const conceptHash = hashBucketAndSign(concept);
        vec[conceptHash.bucket] += conceptHash.sign * 2.8;
      }
    }
  }
  let normSq = 0;
  for (let i = 0; i < EMBEDDING_DIM; i += 1) {
    normSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(normSq);
  if (norm === 0) return vec;
  for (let i = 0; i < EMBEDDING_DIM; i += 1) {
    vec[i] = vec[i] / norm;
  }
  return vec;
}

function denseCosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
  }
  return dot;
}

interface PrebuiltKBIndex {
  chunks: IndexedChunk[];
  docFreq: Map<string, number>;
  totalChunks: number;
}

export interface RetrievalResult {
  passages: RetrievedPassage[];
  noSourceNotice?: string;
  queryTokens: string[];
}

export function tokenizeText(input: string): string[] {
  const rawTokens = input
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 2 && !STOPWORDS.has(token));

  return rawTokens.map((token) => {
    if (token.length > 4 && token.endsWith('ing')) return token.slice(0, -3);
    if (token.length > 4 && token.endsWith('ies')) return token.slice(0, -3) + 'y';
    if (token.length > 4 && /(ches|shes|xes|zes|sses)$/.test(token)) return token.slice(0, -2);
    if (token.length > 3 && token.endsWith('s') && !token.endsWith('ss')) return token.slice(0, -1);
    return token;
  });
}

export function chunkDocument(doc: KBDocument): IndexedChunk[] {
  const cleanText = doc.content.replace(/\s+/g, ' ').trim();
  if (!cleanText) return [];

  const sentences = cleanText.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [cleanText];
  const chunks: string[] = [];
  let current = '';

  for (const rawSentence of sentences) {
    const sentence = rawSentence.trim();
    if (!sentence) continue;

    if ((current + ' ' + sentence).trim().length <= 340) {
      current = (current + ' ' + sentence).trim();
    } else {
      if (current) chunks.push(current);
      if (sentence.length > 340) {
        const words = sentence.split(' ');
        let slice = '';
        for (const word of words) {
          if ((slice + ' ' + word).trim().length > 300) {
            chunks.push(slice.trim());
            slice = word;
          } else {
            slice = (slice + ' ' + word).trim();
          }
        }
        current = slice;
      } else {
        current = sentence;
      }
    }
  }
  if (current) chunks.push(current);

  return chunks.map((text, index) => {
    const tokens = tokenizeText(`${doc.title} ${text}`);
    const termCounts = new Map<string, number>();
    for (const token of tokens) {
      termCounts.set(token, (termCounts.get(token) ?? 0) + 1);
    }
    return {
      chunkId: `${doc.id}#chunk-${index + 1}`,
      docId: doc.id,
      title: doc.title,
      sourceName: doc.sourceName,
      documentRef: doc.documentRef,
      status: doc.status,
      text,
      tokens,
      termCounts,
      embeddingVector: buildSemanticVector(`${doc.title} ${text}`),
    };
  });
}

function buildIndexForChunks(chunks: IndexedChunk[]): PrebuiltKBIndex {
  const docFreq = new Map<string, number>();
  for (const chunk of chunks) {
    const uniqueTokens = new Set(chunk.tokens);
    for (const token of uniqueTokens) {
      docFreq.set(token, (docFreq.get(token) ?? 0) + 1);
    }
  }
  return {
    chunks,
    docFreq,
    totalChunks: chunks.length,
  };
}

// Built ONCE at startup and kept in memory so every chat turn avoids re-chunking sample guides.
const SAMPLE_CHUNKS: IndexedChunk[] = SAMPLE_KB_DOCUMENTS.flatMap(chunkDocument);
const SAMPLE_ONLY_INDEX: PrebuiltKBIndex = buildIndexForChunks(SAMPLE_CHUNKS);

let cachedUploadedSignature = '';
let cachedMergedIndex: PrebuiltKBIndex = SAMPLE_ONLY_INDEX;

function getOrUpdateKBIndex(uploadedDocs: KBDocument[]): PrebuiltKBIndex {
  if (uploadedDocs.length === 0) {
    return SAMPLE_ONLY_INDEX;
  }
  const signature = uploadedDocs.map((d) => `${d.id}:${d.createdAt}`).join('|');
  if (signature === cachedUploadedSignature) {
    return cachedMergedIndex;
  }

  const uploadedChunks = uploadedDocs.flatMap(chunkDocument);
  cachedMergedIndex = buildIndexForChunks([...SAMPLE_CHUNKS, ...uploadedChunks]);
  cachedUploadedSignature = signature;
  return cachedMergedIndex;
}

/**
 * Trims a retrieved passage cleanly to roughly maxWords (default 60) for compact prompts.
 */
export function trimPassageWords(text: string, maxWords = 60): string {
  const words = text.trim().split(/\s+/);
  if (words.length <= maxWords) return text.trim();
  return `${words.slice(0, maxWords).join(' ')}...`;
}

/**
 * Retrieves up to topK passages scoring above MIN_RELEVANCE_THRESHOLD from the cached index.
 */
export function retrieveRelevantPassages(
  query: string,
  uploadedDocs: KBDocument[],
  topK = 3
): RetrievalResult {
  const index = getOrUpdateKBIndex(uploadedDocs);
  const queryTokens = tokenizeText(query);

  if (index.totalChunks === 0 || queryTokens.length === 0) {
    return {
      passages: [],
      noSourceNotice: NO_MATCHING_GUIDANCE_NOTICE,
      queryTokens,
    };
  }

  const idf = (term: string): number => {
    const df = index.docFreq.get(term) ?? 0;
    return Math.log((index.totalChunks + 1) / (df + 1)) + 1;
  };

  const queryCounts = new Map<string, number>();
  for (const t of queryTokens) {
    queryCounts.set(t, (queryCounts.get(t) ?? 0) + 1);
  }
  const queryVector = new Map<string, number>();
  let queryNormSq = 0;
  for (const [term, count] of queryCounts.entries()) {
    const tf = count / queryTokens.length;
    const weight = tf * idf(term);
    queryVector.set(term, weight);
    queryNormSq += weight * weight;
  }
  const queryNorm = Math.sqrt(queryNormSq);

  if (queryNorm === 0) {
    return {
      passages: [],
      noSourceNotice: NO_MATCHING_GUIDANCE_NOTICE,
      queryTokens,
    };
  }

  const queryEmbedding = buildSemanticVector(query);
  const scored: RetrievedPassage[] = [];

  for (const chunk of index.chunks) {
    if (chunk.tokens.length === 0) continue;

    let dot = 0;
    let chunkNormSq = 0;
    let matchedTerms = 0;

    for (const [term, count] of chunk.termCounts.entries()) {
      const tf = count / chunk.tokens.length;
      const weight = tf * idf(term);
      chunkNormSq += weight * weight;

      const qWeight = queryVector.get(term);
      if (qWeight) {
        dot += weight * qWeight;
        matchedTerms += 1;
      }
    }

    const chunkNorm = Math.sqrt(chunkNormSq);
    const tfidfCosine = chunkNorm > 0 && matchedTerms > 0 ? dot / (queryNorm * chunkNorm) : 0;
    const denseCosine = denseCosineSimilarity(queryEmbedding, chunk.embeddingVector);

    const positiveDense = Math.max(0, denseCosine);

    // Require either a lexical match OR a strong concept-vector match (>= 0.52) so unrelated chunks stay rejected.
    if (matchedTerms === 0 && positiveDense < 0.52) continue;

    const hybridSimilarity =
      matchedTerms > 0
        ? 0.85 * tfidfCosine + 0.15 * positiveDense
        : positiveDense * 0.42;

    if (hybridSimilarity >= MIN_RELEVANCE_THRESHOLD) {
      scored.push({
        chunkId: chunk.chunkId,
        docId: chunk.docId,
        title: chunk.title,
        sourceName: chunk.sourceName,
        documentRef: chunk.documentRef,
        status: chunk.status,
        text: chunk.text,
        score: Number(hybridSimilarity.toFixed(3)),
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const topPassages = scored.slice(0, topK);

  if (topPassages.length === 0) {
    return {
      passages: [],
      noSourceNotice: NO_MATCHING_GUIDANCE_NOTICE,
      queryTokens,
    };
  }

  return {
    passages: topPassages,
    queryTokens,
  };
}

/**
 * Extracts readable text from .txt, .md, or .pdf.
 * Lazy-loads pdfjs-dist ONLY when a PDF file is actually uploaded so startup stays fast.
 */
export async function extractDocumentText(file: File): Promise<{
  text: string;
  fileType: 'txt' | 'pdf';
}> {
  const lowerName = file.name.toLowerCase();

  if (lowerName.endsWith('.pdf') || file.type === 'application/pdf') {
    const pdfjsLib = await import('pdfjs-dist');
    if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
        'pdfjs-dist/build/pdf.worker.min.mjs',
        import.meta.url
      ).toString();
    }

    const arrayBuffer = await file.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
    const pdf = await loadingTask.promise;
    const pages: string[] = [];

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
      const page = await pdf.getPage(pageNum);
      const textContent = await page.getTextContent();
      const pageStrings = textContent.items
        .map((item) => ('str' in item ? item.str : ''))
        .filter(Boolean);
      pages.push(pageStrings.join(' '));
    }

    const extracted = pages.join('\n').replace(/\s+/g, ' ').trim();
    if (!extracted) {
      throw new Error(
        'This PDF appears to have no selectable text (it may be a scanned image). Please upload a text-based PDF or a .txt file.'
      );
    }
    return { text: extracted, fileType: 'pdf' };
  }

  const text = (await file.text()).trim();
  if (!text) {
    throw new Error('The selected text file is empty.');
  }
  return { text, fileType: 'txt' };
}
