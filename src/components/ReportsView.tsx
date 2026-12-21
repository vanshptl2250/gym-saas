import { useEffect, useState } from 'react';
import { addDaysToIsoDate, formatIndiaDate, getTodayIstIso } from '../lib/date';
import { formatInrFromPaise } from '../lib/money';
import { formatPaymentMethod } from '../lib/paymentMethod';
import { resolveGymEntitlements } from '../lib/planFeatures';
import type { ReportsSnapshot } from '../services/gymService';
import { gymService, ServiceError } from '../services/serviceManager';
import type { GymPlanLimits } from '../types/domain';
import { IconShield } from './Icons';
import { PageLoader } from './PageLoader';

interface ReportsViewProps {
  refreshKey: number;
  onOpenUpgrade?: () => void;
}

export function ReportsView({ refreshKey, onOpenUpgrade }: ReportsViewProps) {
  const today = getTodayIstIso();
  const [fromDate, setFromDate] = useState(addDaysToIsoDate(today, -30));
  const [toDate, setToDate] = useState(today);
  const [snapshot, setSnapshot] = useState<ReportsSnapshot | null>(null);
  const [planLimits, setPlanLimits] = useState<GymPlanLimits | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(!snapshot);
    setError(null);
    gymService
      .getGymPlanLimits?.()
      .catch(() => null)
      .then((limits) => {
        if (cancelled) return;
        setPlanLimits(limits ?? null);
        if (limits && !resolveGymEntitlements(limits).reports) {
          setLoading(false);
          return;
        }
        return gymService
          .getReports(fromDate, toDate)
          .then((res) => {
            if (!cancelled) setSnapshot(res);
          })
          .catch((err) => {
            if (!cancelled) {
              setError(err instanceof ServiceError ? err.message : 'Unable to compute report.');
            }
          })
          .finally(() => {
            if (!cancelled) setLoading(false);
          });
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey, fromDate, toDate]);

  function applyPreset(daysBack: number | 'month') {
    if (daysBack === 'month') {
      setFromDate(`${today.slice(0, 7)}-01`);
      setToDate(today);
      return;
    }
    setFromDate(addDaysToIsoDate(today, -daysBack));
    setToDate(today);
  }

  const reportsLocked = Boolean(planLimits && !resolveGymEntitlements(planLimits).reports);

  if (!loading && reportsLocked) {
    return (
      <div>
        <div className="page-header">
          <div>
            <h1 className="page-title">Operational Reports</h1>
          </div>
        </div>
        <section className="card" style={{ padding: '2rem', textAlign: 'center' }}>
          <div style={{ display: 'inline-flex', color: 'var(--accent)', marginBlockEnd: '0.6rem' }} aria-hidden="true">
            <IconShield />
          </div>
          <h2 className="card-title" style={{ marginBlockEnd: '0.45rem' }}>
            Reports &amp; Analytics are locked on {planLimits?.plan_name ?? 'Free'}
          </h2>
          <p style={{ margin: '0 auto 1.15rem', maxInlineSize: '50ch', color: 'var(--text-secondary)' }}>
            Upgrade to the <strong>Basic</strong>, <strong>Pro</strong>, or <strong>Enterprise</strong> plan to unlock revenue reports, payment mode breakdowns, and date-range operational analytics.
          </p>
          {onOpenUpgrade ? (
            <button type="button" className="btn btn-primary" onClick={onOpenUpgrade}>
              Upgrade Plan →
            </button>
          ) : null}
        </section>
      </div>
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Operational Reports</h1>
          <p className="page-subtitle">
            Exact paise-summed totals derived directly from manual payment entries, audit
            reversals, memberships, and attendance logs.
          </p>
        </div>
      </div>

      <div className="card form-stack" style={{ marginBlockEnd: '1rem', gap: '0.75rem' }}>
        <div className="pill-row" role="group" aria-label="Date range presets">
          <button
            type="button"
            className="filter-pill"
            aria-pressed={fromDate === today && toDate === today}
            onClick={() => applyPreset(0)}
          >
            Today
          </button>
          <button
            type="button"
            className="filter-pill"
            aria-pressed={fromDate === addDaysToIsoDate(today, -6) && toDate === today}
            onClick={() => applyPreset(6)}
          >
            Last 7 Days
          </button>
          <button
            type="button"
            className="filter-pill"
            aria-pressed={fromDate === `${today.slice(0, 7)}-01` && toDate === today}
            onClick={() => applyPreset('month')}
          >
            This Month
          </button>
          <button
            type="button"
            className="filter-pill"
            aria-pressed={fromDate === addDaysToIsoDate(today, -30) && toDate === today}
            onClick={() => applyPreset(30)}
          >
            Last 30 Days
          </button>
        </div>

        <div className="toolbar" style={{ marginBlockEnd: 0 }}>
          <div className="field" style={{ flex: '1 1 135px', minInlineSize: 0 }}>
            <label htmlFor="rep-from" className="field-label">
              From date
            </label>
            <input
              id="rep-from"
              type="date"
              className="field-input"
              max={toDate || today}
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
            />
          </div>
          <div className="field" style={{ flex: '1 1 135px', minInlineSize: 0 }}>
            <label htmlFor="rep-to" className="field-label">
              To date
            </label>
            <input
              id="rep-to"
              type="date"
              className="field-input"
              min={fromDate || undefined}
              max={today}
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
            />
          </div>
        </div>
      </div>

      {loading ? (
        <PageLoader label="Loading report…" />
      ) : error || !snapshot ? (
        <div className="alert alert-error" role="alert">
          <span>{error ?? 'Report unavailable.'}</span>
        </div>
      ) : (
        <div className="form-stack">
          <section className="kpi-grid-4" aria-label="Report summary">
            <div className="kpi-card kpi-card-info">
              <span className="kpi-label">Collected</span>
              <span className="kpi-value tabular-nums">
                {formatInrFromPaise(snapshot.total_collected_paise)}
              </span>
              <span className="kpi-meta">
                {formatIndiaDate(snapshot.from_date)} – {formatIndiaDate(snapshot.to_date)}
              </span>
            </div>
            <div className="kpi-card kpi-card-warning">
              <span className="kpi-label">Reversed</span>
              <span className="kpi-value tabular-nums">
                {formatInrFromPaise(snapshot.total_reversed_paise)}
              </span>
            </div>
            <div className="kpi-card kpi-card-accent">
              <span className="kpi-label">Net Revenue</span>
              <span className="kpi-value tabular-nums">
                {formatInrFromPaise(snapshot.net_collections_paise)}
              </span>
            </div>
            <div className="kpi-card kpi-card-danger">
              <span className="kpi-label">Check-ins</span>
              <span className="kpi-value tabular-nums">{snapshot.attendance_in_range}</span>
              <span className="kpi-meta tabular-nums">
                Dues: {formatInrFromPaise(snapshot.outstanding_dues_paise)}
              </span>
            </div>
          </section>

          <section className="card" aria-labelledby="rep-mode-h">
            <h2 id="rep-mode-h" className="card-title" style={{ marginBlockEnd: '0.875rem' }}>
              Net Collections by Payment Mode
            </h2>
            <div className="table-wrapper" tabIndex={0} role="region" aria-labelledby="rep-mode-h">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Payment Mode</th>
                    <th scope="col" className="num-col">
                      Entries
                    </th>
                    <th scope="col">Share</th>
                    <th scope="col" className="num-col">
                      Net Amount (INR)
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {snapshot.by_method.map((row) => {
                    const pct =
                      snapshot.net_collections_paise > 0 && row.net_paise > 0
                        ? Math.min(
                            100,
                            Math.round((row.net_paise * 100) / snapshot.net_collections_paise),
                          )
                        : 0;
                    return (
                      <tr key={row.method}>
                        <th scope="row">{formatPaymentMethod(row.method, 'long')}</th>
                        <td data-label="Entries" className="num-col tabular-nums">
                          {row.count}
                        </td>
                        <td data-label="Share" style={{ minInlineSize: '140px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <div className="meter-track" aria-hidden="true">
                              <div className="meter-fill" style={{ inlineSize: `${pct}%` }} />
                            </div>
                            <span className="tabular-nums" style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', minInlineSize: '3ch' }}>
                              {pct}%
                            </span>
                          </div>
                        </td>
                        <td data-label="Net Amount (INR)" className="num-col tabular-nums">
                          <strong>{formatInrFromPaise(row.net_paise, { showDecimals: 'always' })}</strong>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
