import { useId, useMemo } from 'react';
import {
  buildCalendarMonthCells,
  CALENDAR_WEEKDAYS,
  formatCalendarMonthTitle,
  getIstMonthKey,
  shiftMonthKey,
} from '../lib/calendar';
import { formatIndiaDate } from '../lib/date';

export interface CalendarDayVisual {
  badgeText: string;
  isMarked?: boolean;
  intensity?: 'none' | 'low' | 'mid' | 'high';
  ariaStatus: string;
  busy?: boolean;
  disabled?: boolean;
  pressed?: boolean;
}

interface AttendanceCalendarBoardProps {
  monthKey: string;
  todayIst: string;
  title: string;
  subtitle?: string;
  summaryPill?: string;
  selectedDate?: string | null;
  onChangeMonth: (nextMonthKey: string) => void;
  onJumpToday?: () => void;
  renderDayMeta: (dateIso: string, isFuture: boolean) => CalendarDayVisual;
  onSelectDate: (dateIso: string) => void;
  legend?: Array<{ tone: 'marked' | 'selected' | 'today'; label: string }>;
}

export function AttendanceCalendarBoard({
  monthKey,
  todayIst,
  title,
  subtitle,
  summaryPill,
  selectedDate = null,
  onChangeMonth,
  onJumpToday,
  renderDayMeta,
  onSelectDate,
  legend,
}: AttendanceCalendarBoardProps) {
  const headingId = useId();
  const currentMonthKey = getIstMonthKey(todayIst);
  const canGoNext = monthKey < currentMonthKey;
  const monthTitle = formatCalendarMonthTitle(monthKey);

  const cells = useMemo(
    () => buildCalendarMonthCells(monthKey, todayIst),
    [monthKey, todayIst],
  );

  return (
    <section className="card calendar-board" aria-labelledby={headingId}>
      <div className="calendar-toolbar">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <h2 id={headingId} className="card-title">
              {title}
            </h2>
            {summaryPill ? <span className="pill pill-accent">{summaryPill}</span> : null}
          </div>
          {subtitle ? (
            <p className="page-subtitle" style={{ marginBlockStart: '0.15rem', fontSize: '0.84rem' }}>
              {subtitle}
            </p>
          ) : null}
        </div>

        <div className="calendar-nav" role="group" aria-label="Calendar month navigation">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            aria-label={`Previous month (${formatCalendarMonthTitle(shiftMonthKey(monthKey, -1))})`}
            onClick={() => onChangeMonth(shiftMonthKey(monthKey, -1))}
          >
            ‹ Prev
          </button>

          <span className="calendar-month-label" aria-live="polite">
            {monthTitle}
          </span>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            aria-label={`Next month (${formatCalendarMonthTitle(shiftMonthKey(monthKey, 1))})`}
            disabled={!canGoNext}
            onClick={() => onChangeMonth(shiftMonthKey(monthKey, 1))}
          >
            Next ›
          </button>

          {monthKey !== currentMonthKey || (selectedDate !== null && selectedDate !== todayIst) ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                onChangeMonth(currentMonthKey);
                onJumpToday?.();
              }}
            >
              Today
            </button>
          ) : null}
        </div>
      </div>

      <div className="calendar-weekdays" aria-hidden="true">
        {CALENDAR_WEEKDAYS.map((day) => (
          <div key={day} className="calendar-weekday">
            {day}
          </div>
        ))}
      </div>

      <div className="calendar-grid">
        {cells.map((cell, idx) => {
          if (!cell) {
            return <div key={`pad-${idx}`} className="calendar-spacer" aria-hidden="true" />;
          }

          const meta = renderDayMeta(cell.dateIso, cell.isFuture);
          const isSelected = selectedDate === cell.dateIso;
          const isDisabled = cell.isFuture || Boolean(meta.disabled) || Boolean(meta.busy);

          return (
            <button
              key={cell.dateIso}
              type="button"
              className="calendar-day"
              data-marked={meta.isMarked ? 'true' : 'false'}
              data-selected={isSelected ? 'true' : 'false'}
              data-today={cell.isToday ? 'true' : 'false'}
              data-intensity={meta.intensity ?? 'none'}
              disabled={isDisabled}
              aria-pressed={meta.pressed}
              aria-current={cell.isToday ? 'date' : undefined}
              aria-label={`${formatIndiaDate(cell.dateIso)} — ${meta.ariaStatus}`}
              onClick={() => onSelectDate(cell.dateIso)}
            >
              <span className="calendar-day-top">
                <span className="calendar-day-num tabular-nums">{cell.dayNumber}</span>
                {cell.isToday ? <span className="calendar-today-dot">Today</span> : null}
              </span>
              <span className="calendar-day-badge">
                {meta.busy ? 'Saving…' : meta.badgeText}
              </span>
            </button>
          );
        })}
      </div>

      {legend && legend.length > 0 ? (
        <div className="calendar-legend" aria-label="Calendar legend">
          {legend.map((item) => (
            <span key={item.label} className="calendar-legend-item">
              <span className="calendar-legend-swatch" data-tone={item.tone} aria-hidden="true" />
              <span>{item.label}</span>
            </span>
          ))}
        </div>
      ) : null}
    </section>
  );
}
