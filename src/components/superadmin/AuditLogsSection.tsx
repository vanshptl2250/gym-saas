import { useMemo, useState } from 'react';
import { formatIndiaDate } from '../../lib/date';
import type { PlatformAuditLog } from '../../types/platform';
import { IconSearch } from '../Icons';
import { ModalDialog } from '../ModalDialog';

interface AuditLogsSectionProps {
  logs: PlatformAuditLog[];
}

export function AuditLogsSection({ logs }: AuditLogsSectionProps) {
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('all');
  const [detailLog, setDetailLog] = useState<PlatformAuditLog | null>(null);

  const uniqueActions = useMemo(
    () => Array.from(new Set(logs.map((l) => l.action))).sort(),
    [logs],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((log) => {
      if (actionFilter !== 'all' && log.action !== actionFilter) return false;
      if (q) {
        const hay = `${log.admin_name} ${log.admin_email} ${log.action} ${log.target_label} ${JSON.stringify(log.details)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [logs, search, actionFilter]);

  return (
    <div className="sa-stack">
      <div className="alert alert-info">
        <span>
          <strong>Append-Only Protection:</strong> Audit log triggers prevent updates and deletions
          at the PostgreSQL layer so sensitive administrative actions stay immutable.
        </span>
      </div>

      <div className="sa-section-bar">
        <search>
          <form className="sa-filters-row" onSubmit={(e) => e.preventDefault()}>
            <div style={{ position: 'relative', minInlineSize: 'min(100%, 230px)' }}>
              <span className="sa-search-icon" aria-hidden="true">
                <IconSearch />
              </span>
              <input
                type="search"
                className="field-input sa-global-search-input"
                placeholder="Search admin, action, target…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <select
              aria-label="Filter by audit action"
              className="field-select"
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
            >
              <option value="all">All actions</option>
              {uniqueActions.map((act) => (
                <option key={act} value={act}>
                  {act}
                </option>
              ))}
            </select>
          </form>
        </search>
      </div>

      <div className="table-wrapper" tabIndex={0} role="region" aria-label="Platform audit logs">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">Timestamp</th>
              <th scope="col">Admin Identity</th>
              <th scope="col">Action</th>
              <th scope="col">Target</th>
              <th scope="col" className="num-col">Details</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ textAlign: 'center', padding: '1.5rem' }}>
                  No audit log entries match the current filter.
                </td>
              </tr>
            ) : (
              filtered.map((log) => (
                <tr key={log.id}>
                  <th scope="row" className="tabular-nums">
                    {formatIndiaDate(log.created_at.slice(0, 10))}
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 500 }}>
                      {log.created_at.slice(11, 19)} UTC
                    </div>
                  </th>
                  <td data-label="Admin">
                    <div>{log.admin_name}</div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                      {log.admin_email}
                    </div>
                  </td>
                  <td data-label="Action">
                    <span className="lp-pill-blue mono">{log.action}</span>
                  </td>
                  <td data-label="Target">
                    <strong>{log.target_label || log.target_type}</strong>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                      {log.target_type}
                    </div>
                  </td>
                  <td data-label="Details" className="num-col">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setDetailLog(log)}
                    >
                      Inspect
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ModalDialog
        open={Boolean(detailLog)}
        title={detailLog ? `Audit Event — ${detailLog.action}` : 'Audit Details'}
        onClose={() => setDetailLog(null)}
        footer={
          <button type="button" className="btn btn-primary" onClick={() => setDetailLog(null)}>
            Close
          </button>
        }
      >
        {detailLog ? (
          <div className="form-stack">
            <div style={{ fontSize: '0.88rem' }}>
              <strong>Admin:</strong> {detailLog.admin_name} ({detailLog.admin_email})
            </div>
            <div style={{ fontSize: '0.88rem' }}>
              <strong>Target:</strong> {detailLog.target_label} ({detailLog.target_id})
            </div>
            <pre className="sa-json-pre">{JSON.stringify(detailLog.details, null, 2)}</pre>
          </div>
        ) : null}
      </ModalDialog>
    </div>
  );
}
