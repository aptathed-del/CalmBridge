import React, { useState } from 'react';
import { DailyTrendPoint } from '../backend/trendsEngine';

interface WellbeingTrendChartProps {
  series7d: DailyTrendPoint[];
  series30d: DailyTrendPoint[];
  title?: string;
}

const SERIES_CONFIG: Array<{
  key: 'stressLevel' | 'wellbeingLevel' | 'communicationComfort' | 'energyLevel';
  label: string;
  stroke: string;
}> = [
  { key: 'stressLevel', label: 'Stress (1-10)', stroke: '#C2594E' },
  { key: 'wellbeingLevel', label: 'Well-being (1-10)', stroke: '#2B5F9E' },
  { key: 'communicationComfort', label: 'Comfort speaking (1-10)', stroke: '#2A7B6F' },
  { key: 'energyLevel', label: 'Energy (1-10)', stroke: '#6B5CA5' },
];

export const WellbeingTrendChart: React.FC<WellbeingTrendChartProps> = ({
  series7d,
  series30d,
  title = 'Self-Reported Check-In Trends',
}) => {
  const [range, setRange] = useState<'7d' | '30d'>('7d');
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const points = range === '7d' ? series7d : series30d;
  const hasAnyNumericData = points.some(
    (p) =>
      p.stressLevel !== null ||
      p.wellbeingLevel !== null ||
      p.communicationComfort !== null ||
      p.energyLevel !== null
  );

  const width = 680;
  const height = 220;
  const padLeft = 36;
  const padRight = 18;
  const padTop = 16;
  const padBottom = 32;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const xFor = (idx: number) => {
    if (points.length <= 1) return padLeft + plotW / 2;
    return padLeft + (idx / (points.length - 1)) * plotW;
  };

  const yFor = (val: number) => {
    const clamped = Math.max(1, Math.min(10, val));
    return padTop + plotH - ((clamped - 1) / 9) * plotH;
  };

  const activePoint =
    selectedIndex !== null && points[selectedIndex]
      ? points[selectedIndex]
      : [...points]
          .reverse()
          .find(
            (p) =>
              p.stressLevel !== null ||
              p.wellbeingLevel !== null ||
              p.communicationComfort !== null ||
              p.energyLevel !== null
          ) ?? null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-semibold text-[#172130]">{title}</h3>
          <p className="text-xs text-[#435266]">
            Plotted strictly from stored daily check-ins (no simulated spikes).
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-[#DCE4F0] bg-[#FAFBFD] p-1">
          <button
            type="button"
            onClick={() => {
              setRange('7d');
              setSelectedIndex(null);
            }}
            className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-semibold ${
              range === '7d' ? 'bg-[#2B5F9E] text-white' : 'text-[#314155] hover:bg-white'
            }`}
          >
            Last 7 days
          </button>
          <button
            type="button"
            onClick={() => {
              setRange('30d');
              setSelectedIndex(null);
            }}
            className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-semibold ${
              range === '30d' ? 'bg-[#2B5F9E] text-white' : 'text-[#314155] hover:bg-white'
            }`}
          >
            Last 30 days
          </button>
        </div>
      </div>

      {!hasAnyNumericData ? (
        <div className="rounded-xl border border-[#DCE4F0] bg-[#FAFBFD] p-5 text-sm text-[#435266]">
          Not enough data for comparison yet — complete Daily Check-ins with the optional 1–10
          scales (or load the SparkX Demo Dataset in Profile) to inspect trends here.
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-4 text-xs text-[#314155]">
            {SERIES_CONFIG.map((s) => (
              <span key={s.key} className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: s.stroke }}
                  aria-hidden="true"
                />
                <span>{s.label}</span>
              </span>
            ))}
          </div>

          <div className="overflow-x-auto rounded-xl border border-[#DCE4F0] bg-white p-3">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="w-full min-w-[460px] h-auto"
              role="img"
              aria-label="Self-reported daily check-in indicators chart"
            >
              {[2, 4, 6, 8, 10].map((tick) => {
                const y = yFor(tick);
                return (
                  <g key={tick}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={width - padRight}
                      y2={y}
                      stroke="#EEF2F7"
                      strokeWidth="1"
                    />
                    <text
                      x={padLeft - 8}
                      y={y + 4}
                      textAnchor="end"
                      fontSize="11"
                      fill="#64748B"
                    >
                      {tick}
                    </text>
                  </g>
                );
              })}

              {SERIES_CONFIG.map((series) => {
                const coords = points
                  .map((p, idx) => {
                    const val = p[series.key];
                    return typeof val === 'number' ? { x: xFor(idx), y: yFor(val), idx, val } : null;
                  })
                  .filter((c): c is { x: number; y: number; idx: number; val: number } => c !== null);

                if (coords.length === 0) return null;
                const dAttr = coords
                  .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
                  .join(' ');

                return (
                  <g key={series.key}>
                    {coords.length >= 2 && (
                      <path
                        d={dAttr}
                        fill="none"
                        stroke={series.stroke}
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    )}
                    {coords.map((c) => (
                      <circle
                        key={`${series.key}-${c.idx}`}
                        cx={c.x}
                        cy={c.y}
                        r={selectedIndex === c.idx ? 5.5 : 4}
                        fill={series.stroke}
                        stroke="#FFFFFF"
                        strokeWidth="1.5"
                        className="cursor-pointer"
                        onClick={() => setSelectedIndex(c.idx)}
                      />
                    ))}
                  </g>
                );
              })}

              {points.map((p, idx) => {
                const showLabel =
                  range === '7d' || idx === 0 || idx === points.length - 1 || idx % 5 === 0;
                if (!showLabel) return null;
                return (
                  <text
                    key={p.dateKey}
                    x={xFor(idx)}
                    y={height - 8}
                    textAnchor="middle"
                    fontSize="11"
                    fill="#64748B"
                  >
                    {p.shortLabel}
                  </text>
                );
              })}
            </svg>
          </div>

          {activePoint && (
            <div className="rounded-xl bg-[#FAFBFD] border border-[#DCE4F0] px-4 py-2.5 text-xs text-[#314155] tabular-nums">
              <strong className="text-[#172130]">{activePoint.dateKey}:</strong>{' '}
              Stress {activePoint.stressLevel ?? '—'}/10 · Well-being{' '}
              {activePoint.wellbeingLevel ?? '—'}/10 · Comfort{' '}
              {activePoint.communicationComfort ?? '—'}/10 · Energy{' '}
              {activePoint.energyLevel ?? '—'}/10
              {activePoint.hadDifficulty ? ' · Communication difficulty noted' : ''}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
