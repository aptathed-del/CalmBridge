/**
 * Data-Driven Weekly Trend Detection & Transparent Rule-Based Attention Flags.
 *
 * Formulas and guarantees:
 * - Every metric is calculated strictly from stored DailyCheckin records (never random or fabricated).
 * - Period comparison: Current 7 days (today minus 6 days through today) vs Previous 7 days (days -13 through -7).
 * - Percentage change formula: ((currentAvg - previousAvg) / previousAvg) * 100, rounded to nearest integer.
 * - Insufficient data (< 2 numeric check-ins in either period) returns "Not enough data for comparison".
 * - Rule-based attention flags are prompts for professional discussion — NEVER a diagnosis.
 */

import { DailyCheckin } from './types';

export interface MetricComparison {
  key: 'stress' | 'wellbeing' | 'comfort' | 'energy';
  label: string;
  previousAvg: number | null;
  currentAvg: number | null;
  previousCount: number;
  currentCount: number;
  percentChange: number | null;
  hasEnoughData: boolean;
  statement: string;
}

export interface DailyTrendPoint {
  dateKey: string;
  shortLabel: string;
  stressLevel: number | null;
  wellbeingLevel: number | null;
  communicationComfort: number | null;
  energyLevel: number | null;
  hadDifficulty: boolean;
}

export interface WeeklyTrendReport {
  currentPeriodLabel: string;
  previousPeriodLabel: string;
  daysCheckedLast7: number;
  totalCheckins30d: number;
  difficultyCountLast7: number;
  difficultyCountPrev7: number;
  comparisons: {
    stress: MetricComparison;
    wellbeing: MetricComparison;
    comfort: MetricComparison;
    energy: MetricComparison;
  };
  attentionFlag: {
    triggered: boolean;
    thresholdPercent: number;
    headline: string;
    reason: string;
  };
  chartSeries7d: DailyTrendPoint[];
  chartSeries30d: DailyTrendPoint[];
  latestUpdatedAt: string | null;
}

function toDateKeyLocal(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shiftDate(base: Date, offsetDays: number): Date {
  const copy = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  copy.setDate(copy.getDate() + offsetDays);
  return copy;
}

function average(nums: number[]): number | null {
  if (nums.length === 0) return null;
  const sum = nums.reduce((acc, n) => acc + n, 0);
  return Math.round((sum / nums.length) * 100) / 100;
}

function buildComparison(params: {
  key: MetricComparison['key'];
  label: string;
  prevValues: number[];
  currValues: number[];
  higherIsBetter: boolean;
}): MetricComparison {
  const { key, label, prevValues, currValues, higherIsBetter } = params;
  const previousAvg = average(prevValues);
  const currentAvg = average(currValues);

  if (
    prevValues.length < 2 ||
    currValues.length < 2 ||
    previousAvg === null ||
    currentAvg === null ||
    previousAvg <= 0
  ) {
    return {
      key,
      label,
      previousAvg,
      currentAvg,
      previousCount: prevValues.length,
      currentCount: currValues.length,
      percentChange: null,
      hasEnoughData: false,
      statement: 'Not enough data for comparison',
    };
  }

  const rawPct = ((currentAvg - previousAvg) / previousAvg) * 100;
  const percentChange = Math.round(rawPct);

  let statement = '';
  if (Math.abs(percentChange) <= 4) {
    statement = `${label} has remained relatively stable compared with last week.`;
  } else if (key === 'stress') {
    if (percentChange > 0) {
      statement = `Your self-reported stress indicator has increased by ${percentChange}% compared with last week.`;
    } else {
      statement = `Your self-reported stress indicator has decreased by ${Math.abs(percentChange)}% compared with last week.`;
    }
  } else if (higherIsBetter) {
    if (percentChange > 0) {
      statement = `${label} improved by ${percentChange}% compared with last week.`;
    } else {
      statement = `${label} decreased by ${Math.abs(percentChange)}% compared with last week.`;
    }
  } else {
    statement = `${label} changed by ${percentChange > 0 ? `+${percentChange}` : percentChange}% compared with last week.`;
  }

  return {
    key,
    label,
    previousAvg,
    currentAvg,
    previousCount: prevValues.length,
    currentCount: currValues.length,
    percentChange,
    hasEnoughData: true,
    statement,
  };
}

function buildDailySeries(checkins: DailyCheckin[], days: number, referenceDate: Date): DailyTrendPoint[] {
  const byDate = new Map<string, DailyCheckin[]>();
  for (const item of checkins) {
    const arr = byDate.get(item.dateKey) ?? [];
    arr.push(item);
    byDate.set(item.dateKey, arr);
  }

  const points: DailyTrendPoint[] = [];
  for (let offset = -(days - 1); offset <= 0; offset += 1) {
    const dt = shiftDate(referenceDate, offset);
    const key = toDateKeyLocal(dt);
    const items = byDate.get(key) ?? [];
    const stressVals = items.map((c) => c.stressLevel).filter((n): n is number => typeof n === 'number');
    const wellVals = items.map((c) => c.wellbeingLevel).filter((n): n is number => typeof n === 'number');
    const comfortVals = items
      .map((c) => c.communicationComfort)
      .filter((n): n is number => typeof n === 'number');
    const energyVals = items.map((c) => c.energyLevel).filter((n): n is number => typeof n === 'number');

    points.push({
      dateKey: key,
      shortLabel: key.slice(5),
      stressLevel: average(stressVals),
      wellbeingLevel: average(wellVals),
      communicationComfort: average(comfortVals),
      energyLevel: average(energyVals),
      hadDifficulty: items.some((c) => Boolean(c.hadCommunicationDifficulty)),
    });
  }
  return points;
}

export function calculateWeeklyTrends(params: {
  checkins: DailyCheckin[];
  thresholdPercent?: number;
  referenceDate?: Date;
}): WeeklyTrendReport {
  const { checkins, thresholdPercent = 15, referenceDate = new Date() } = params;

  const currStart = toDateKeyLocal(shiftDate(referenceDate, -6));
  const currEnd = toDateKeyLocal(referenceDate);
  const prevStart = toDateKeyLocal(shiftDate(referenceDate, -13));
  const prevEnd = toDateKeyLocal(shiftDate(referenceDate, -7));
  const monthStart = toDateKeyLocal(shiftDate(referenceDate, -29));

  const currentWindow = checkins.filter((c) => c.dateKey >= currStart && c.dateKey <= currEnd);
  const prevWindow = checkins.filter((c) => c.dateKey >= prevStart && c.dateKey <= prevEnd);
  const monthWindow = checkins.filter((c) => c.dateKey >= monthStart && c.dateKey <= currEnd);

  const uniqueDaysLast7 = new Set(currentWindow.map((c) => c.dateKey));

  const extractNums = (list: DailyCheckin[], field: keyof DailyCheckin): number[] =>
    list.map((c) => c[field]).filter((n): n is number => typeof n === 'number' && !Number.isNaN(n));

  const stress = buildComparison({
    key: 'stress',
    label: 'Self-reported stress',
    prevValues: extractNums(prevWindow, 'stressLevel'),
    currValues: extractNums(currentWindow, 'stressLevel'),
    higherIsBetter: false,
  });

  const wellbeing = buildComparison({
    key: 'wellbeing',
    label: 'Emotional well-being',
    prevValues: extractNums(prevWindow, 'wellbeingLevel'),
    currValues: extractNums(currentWindow, 'wellbeingLevel'),
    higherIsBetter: true,
  });

  const comfort = buildComparison({
    key: 'comfort',
    label: 'Communication comfort',
    prevValues: extractNums(prevWindow, 'communicationComfort'),
    currValues: extractNums(currentWindow, 'communicationComfort'),
    higherIsBetter: true,
  });

  const energy = buildComparison({
    key: 'energy',
    label: 'User-reported energy',
    prevValues: extractNums(prevWindow, 'energyLevel'),
    currValues: extractNums(currentWindow, 'energyLevel'),
    higherIsBetter: true,
  });

  const safeThreshold = Math.max(5, Math.min(50, thresholdPercent));
  const stressTriggered =
    stress.hasEnoughData && stress.percentChange !== null && stress.percentChange >= safeThreshold;
  const comfortDropped =
    comfort.hasEnoughData &&
    comfort.percentChange !== null &&
    comfort.percentChange <= -safeThreshold;

  const triggered = stressTriggered || comfortDropped;
  let reason = 'No sustained threshold change detected in the current 7-day window.';
  if (stressTriggered) {
    reason = `Self-reported stress rose by +${stress.percentChange}% (${stress.previousAvg?.toFixed(
      1
    )}/10 -> ${stress.currentAvg?.toFixed(1)}/10), meeting your ${safeThreshold}% review threshold.`;
  } else if (comfortDropped) {
    reason = `Communication comfort dropped by ${comfort.percentChange}% (${comfort.previousAvg?.toFixed(
      1
    )}/10 -> ${comfort.currentAvg?.toFixed(1)}/10), meeting your ${safeThreshold}% review threshold.`;
  } else if (!stress.hasEnoughData && !comfort.hasEnoughData) {
    reason = 'Not enough numeric check-ins across both 7-day periods to evaluate trend flags.';
  }

  return {
    currentPeriodLabel: `${currStart} to ${currEnd}`,
    previousPeriodLabel: `${prevStart} to ${prevEnd}`,
    daysCheckedLast7: uniqueDaysLast7.size,
    totalCheckins30d: monthWindow.length,
    difficultyCountLast7: currentWindow.filter((c) => c.hadCommunicationDifficulty).length,
    difficultyCountPrev7: prevWindow.filter((c) => c.hadCommunicationDifficulty).length,
    comparisons: { stress, wellbeing, comfort, energy },
    attentionFlag: {
      triggered,
      thresholdPercent: safeThreshold,
      headline: triggered
        ? 'Your recent check-ins indicate a change worth discussing with your healthcare professional.'
        : 'No attention prompt active right now.',
      reason,
    },
    chartSeries7d: buildDailySeries(checkins, 7, referenceDate),
    chartSeries30d: buildDailySeries(checkins, 30, referenceDate),
    latestUpdatedAt: checkins[0]?.createdAt ?? null,
  };
}
