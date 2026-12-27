import { useEffect, useState } from 'react';
import type { DailyAttendancePoint, MembershipStatusBreakdown } from '../types/domain';

interface AttendanceLineChartProps {
  points: DailyAttendancePoint[];
}

export function AttendanceLineChart({ points }: AttendanceLineChartProps) {
  const [activeIndex, setActiveIndex] = useState<number>(Math.max(0, points.length - 1));

  useEffect(() => {
    setActiveIndex(Math.max(0, points.length - 1));
  }, [points.length]);

  if (points.length === 0) {
    return <p style={{ color: 'var(--text-muted)', margin: 0 }}>No attendance points recorded.</p>;
  }

  const maxRaw = Math.max(...points.map((p) => p.count), 1);
  const yMax = Math.max(4, Math.ceil(maxRaw / 4) * 4);
  const yTicks = [0, Math.round(yMax * 0.25), Math.round(yMax * 0.5), Math.round(yMax * 0.75), yMax];

  const width = 560;
  const height = 210;
  const padLeft = 36;
  const padRight = 18;
  const padTop = 30;
  const padBottom = 32;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const coords = points.map((pt, idx) => {
    const x =
      points.length === 1
        ? padLeft + plotW / 2
        : padLeft + (idx / (points.length - 1)) * plotW;
    const y = padTop + plotH - (pt.count / yMax) * plotH;
    return { ...pt, x, y };
  });

  const linePoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const areaPoints = `${coords[0].x.toFixed(1)},${(padTop + plotH).toFixed(1)} ${linePoints} ${coords[coords.length - 1].x.toFixed(1)},${(padTop + plotH).toFixed(1)}`;

  const clampedIndex = Math.min(Math.max(activeIndex, 0), coords.length - 1);
  const active = coords[clampedIndex];
  const tooltipWidth = 112;
  const tooltipX = Math.min(Math.max(active.x - tooltipWidth / 2, padLeft), width - tooltipWidth - 4);
  const tooltipY = Math.max(active.y - 34, 2);

  return (
    <div className="chart-frame">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="chart-svg"
        role="img"
        aria-label={`Attendance chart across ${points.length} days, latest ${points[points.length - 1]?.count ?? 0} check-ins`}
      >
        <defs>
          <linearGradient id="att-area-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.14" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {yTicks.map((tick) => {
          const y = padTop + plotH - (tick / yMax) * plotH;
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="var(--border-subtle)"
                strokeWidth="1"
                strokeDasharray={tick === 0 ? undefined : '3 3'}
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                fontSize="11.5"
                fontWeight="500"
                fill="var(--text-secondary)"
              >
                {tick}
              </text>
            </g>
          );
        })}

        <polygon points={areaPoints} fill="url(#att-area-grad)" />

        <polyline
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={linePoints}
        />

        <line
          x1={active.x}
          y1={active.y}
          x2={active.x}
          y2={padTop + plotH}
          stroke="var(--accent)"
          strokeOpacity="0.28"
          strokeDasharray="3 3"
          strokeWidth="1.5"
        />

        {coords.map((pt, idx) => {
          const showXLabel =
            points.length <= 7 || idx === 0 || idx === points.length - 1 || idx % 2 === 0;
          const isCurrent = idx === clampedIndex;
          return (
            <g
              key={pt.date}
              tabIndex={0}
              role="button"
              aria-label={`${pt.full_label}: ${pt.count} check-in${pt.count === 1 ? '' : 's'}`}
              onMouseEnter={() => setActiveIndex(idx)}
              onFocus={() => setActiveIndex(idx)}
              onClick={() => setActiveIndex(idx)}
              style={{ cursor: 'pointer' }}
            >
              <circle cx={pt.x} cy={pt.y} r="14" fill="transparent" />
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isCurrent ? 5.5 : 3.5}
                fill={isCurrent ? 'var(--accent)' : 'var(--bg-surface)'}
                stroke="var(--accent)"
                strokeWidth={isCurrent ? 2.5 : 2}
              />
              {showXLabel ? (
                <text
                  x={pt.x}
                  y={height - 8}
                  textAnchor="middle"
                  fontSize="11.5"
                  fontWeight={isCurrent ? '700' : '500'}
                  fill={isCurrent ? 'var(--text-primary)' : 'var(--text-secondary)'}
                >
                  {points.length <= 7 ? pt.day_label : pt.date.slice(8)}
                </text>
              ) : null}
            </g>
          );
        })}

        <g transform={`translate(${tooltipX.toFixed(1)}, ${tooltipY.toFixed(1)})`} pointerEvents="none">
          <rect
            width={tooltipWidth}
            height="24"
            rx="6"
            fill="var(--ink-btn-bg)"
          />
          <text
            x={tooltipWidth / 2}
            y="16"
            textAnchor="middle"
            fontSize="11"
            fontWeight="700"
            fill="var(--ink-btn-fg)"
          >
            {active.count} Check-in{active.count === 1 ? '' : 's'}
          </text>
        </g>
      </svg>
    </div>
  );
}

interface MembershipDonutChartProps {
  breakdown: MembershipStatusBreakdown;
  totalMembers: number;
}

export function MembershipDonutChart({ breakdown, totalMembers }: MembershipDonutChartProps) {
  const segments = [
    {
      key: 'active',
      label: 'Active',
      count: breakdown.active,
      color: 'var(--ink-btn-bg)',
    },
    {
      key: 'expired',
      label: 'Expired',
      count: breakdown.expired,
      color: '#ef4444',
    },
    {
      key: 'expiring_soon',
      label: 'Due Soon',
      count: breakdown.expiring_soon,
      color: '#f59e0b',
    },
  ];

  const extraOther = breakdown.upcoming + breakdown.no_plan;
  if (extraOther > 0) {
    segments.push({
      key: 'other',
      label: 'No Plan / Upcoming',
      count: extraOther,
      color: '#10b981',
    });
  }

  const total = Math.max(
    totalMembers,
    segments.reduce((acc, s) => acc + s.count, 0),
  );

  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  let accumulated = 0;

  return (
    <div className="donut-layout">
      <div className="donut-ring-wrap">
        <svg
          width="148"
          height="148"
          viewBox="0 0 140 140"
          role="img"
          aria-label={`Membership breakdown out of ${total} registered members`}
        >
          <circle
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            stroke="var(--border-subtle)"
            strokeWidth="22"
          />
          {total > 0
            ? segments.map((seg) => {
                if (seg.count <= 0) return null;
                const arcLen = (seg.count / total) * circumference;
                const dashOffset = -accumulated;
                accumulated += arcLen;
                return (
                  <circle
                    key={seg.key}
                    cx="70"
                    cy="70"
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth="22"
                    strokeDasharray={`${arcLen.toFixed(2)} ${circumference.toFixed(2)}`}
                    strokeDashoffset={dashOffset.toFixed(2)}
                    transform="rotate(-90 70 70)"
                  />
                );
              })
            : null}
        </svg>
        <div className="donut-center">
          <strong className="tabular-nums">{total}</strong>
          <span>Members</span>
        </div>
      </div>

      <ul className="donut-legend">
        {segments.map((seg) => {
          const pct = total > 0 ? Math.round((seg.count / total) * 100) : 0;
          return (
            <li key={seg.key} className="donut-legend-row">
              <span className="donut-legend-left">
                <span
                  className="legend-dot"
                  style={{ background: seg.color }}
                  aria-hidden="true"
                />
                <span>{seg.label}</span>
              </span>
              <span className="tabular-nums" style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                {pct}%{' '}
                <span style={{ fontWeight: 500, color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                  ({seg.count})
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
