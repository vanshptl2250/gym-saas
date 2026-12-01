import { useEffect, useState } from 'react';
import { addDaysToIsoDate, formatIndiaDate, getTodayIstIso } from '../lib/date';
import { formatInrFromPaise } from '../lib/money';
import { gymService, ServiceError } from '../services/serviceManager';
import type { ReportsSnapshot } from '../services/gymService';

interface ReportsViewProps {
  refreshKey: number;
}

const METHOD_NAMES: Record<string, string> = {
  upi: 'UPI',
  cash: 'Cash',
  card: 'Card (POS)',
  bank_transfer: 'Bank Transfer',
};

export function ReportsView({ refreshKey }: ReportsViewProps) {
  const today = getTodayIstIso();
  const [fromDate, setFromDate] = useState(addDaysToIsoDate(today, -30));
  const [toDate, setToDate] = useState(today);
  const [snapshot, setSnapshot] = useState<ReportsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    gymService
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
    return () => {
      cancelled = true;
    };
  }, [refreshKey, fromDate, toDate]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Operational Reports</h1>
          <p className="page-subtitle">
            Real totals derived directly from manual payment entries, reversals, memberships, and
            attendance logs.
          </p>
        </div>
      </div>

      <div className="card toolbar">
        <div className="field" style={{ maxInlineSize: '200px' }}>
          <label htmlFor="rep-from" className="field-label">
            From date
          </label>
          <input
            id="rep-from"
            type="date"
            className="field-input"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
          />
        </div>
        <div className="field" style={{ maxInlineSize: '200px' }}>
          <label htmlFor="rep-to" className="field-label">
            To date
          </label>
          <input
            id="rep-to"
            type="date"
            className="field-input"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
          />
        </div>
      </div>

      {loading ? (
        <div className="loading-state" role="status">
          <p>Calculating report…</p>
        </div>
      ) : error || !snapshot ? (
        <div className="alert alert-error" role="alert">
          <span>{error ?? 'Report unavailable.'}</span>
        </div>
      ) : (
        <div className="form-stack">
          <section className="kpi-grid" aria-label="Report summary">
            <div className="kpi-card">
              <span className="kpi-label">Gross Collections</span>
              <span className="kpi-value tabular-nums">
                {formatInrFromPaise(snapshot.total_collected_paise)}
              </span>
              <span className="kpi-meta">
                {formatIndiaDate(snapshot.from_date)} – {formatIndiaDate(snapshot.to_date)}
              </span>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Audit Reversals</span>
              <span className="kpi-value tabular-nums">
                {formatInrFromPaise(snapshot.total_reversed_paise)}
              </span>
              <span className="kpi-meta">Reversed receipts in period</span>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Net Collections</span>
              <span className="kpi-value tabular-nums">
                {formatInrFromPaise(snapshot.net_collections_paise)}
              </span>
              <span className="kpi-meta">Exact paise-summed total</span>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Check-ins in Period</span>
              <span className="kpi-value tabular-nums">{snapshot.attendance_in_range}</span>
              <span className="kpi-meta">
                Current dues: {formatInrFromPaise(snapshot.outstanding_dues_paise)}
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
                    <th scope="col" className="num-col">
                      Net Amount (INR)
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {snapshot.by_method.map((row) => (
                    <tr key={row.method}>
                      <th scope="row">{METHOD_NAMES[row.method] ?? row.method}</th>
                      <td data-label="Entries" className="num-col tabular-nums">
                        {row.count}
                      </td>
                      <td data-label="Net Amount (INR)" className="num-col tabular-nums">
                        <strong>{formatInrFromPaise(row.net_paise, { showDecimals: 'always' })}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
