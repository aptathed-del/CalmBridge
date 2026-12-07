/**
 * Dev-only hidden timing log for measuring retrieval, safety, TTFT, and total reply latency.
 * Never rendered in the UI; prints cleanly to console.debug in dev and stores recent samples in memory.
 */

export interface TimingSample {
  timestamp: string;
  task: string;
  mode: 'live' | 'demo' | 'cached';
  safetyMs: number;
  ragMs: number;
  ttftMs: number;
  totalMs: number;
}

const recentTimings: TimingSample[] = [];

export function recordTimingSample(sample: Omit<TimingSample, 'timestamp'>): void {
  const entry: TimingSample = {
    ...sample,
    timestamp: new Date().toISOString(),
  };
  recentTimings.push(entry);
  if (recentTimings.length > 50) {
    recentTimings.shift();
  }

  if (typeof window !== 'undefined') {
    (window as unknown as Record<string, unknown>).__CALMBRIDGE_TIMINGS__ = recentTimings;
  }

  if (typeof process === 'undefined' || process.env.NODE_ENV !== 'production') {
    console.debug(
      `[CalmBridge Perf] ${entry.task} (${entry.mode}) | safety=${entry.safetyMs.toFixed(2)}ms | rag=${entry.ragMs.toFixed(2)}ms | ttft=${entry.ttftMs.toFixed(1)}ms | total=${entry.totalMs.toFixed(1)}ms`
    );
  }
}

export function getRecentTimings(): TimingSample[] {
  return [...recentTimings];
}
