import { useEffect, useState } from 'react';
import { formatIndiaDate } from '../lib/date';
import { formatInrFromPaise } from '../lib/money';
import { formatIndiaPhone } from '../lib/phone';
import { gymService, ServiceError } from '../services/serviceManager';
import type { MemberSummary } from '../types/domain';
import { PaymentStatusPill, ValidityStatusBadge } from './Badges';

interface MembersViewProps {
  refreshKey: number;
  onOpenMember: (memberId: string) => void;
  onNewMember: () => void;
}

export function MembersView({ refreshKey, onOpenMember, onNewMember }: MembersViewProps) {
  const [members, setMembers] = useState<MemberSummary[]>([]);
  const [search, setSearch] = useState('');
  const [validity, setValidity] = useState('all');
  const [duesOnly, setDuesOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    gymService
      .listMembers({ search, validity, duesOnly })
      .then((list) => {
        if (!cancelled) setMembers(list);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof ServiceError ? err.message : 'Unable to load members.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey, search, validity, duesOnly]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Members Directory</h1>
          <p className="page-subtitle">
            Search by name, member ID, or mobile number. Membership validity and payment status are
            displayed separately.
          </p>
        </div>
        <div className="header-actions">
          <button type="button" className="btn btn-primary" onClick={onNewMember}>
            + Add Member
          </button>
        </div>
      </div>

      <search>
        <form
          className="card toolbar"
          onSubmit={(e) => {
            e.preventDefault();
          }}
        >
          <div className="field toolbar-search">
            <label htmlFor="member-search" className="field-label">
              Search members
            </label>
            <input
              id="member-search"
              type="search"
              className="field-input"
              placeholder="Name, IV-1001, or mobile…"
              spellCheck={false}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="field" style={{ minInlineSize: '180px' }}>
            <label htmlFor="member-validity-filter" className="field-label">
              Membership validity
            </label>
            <select
              id="member-validity-filter"
              className="field-select"
              value={validity}
              onChange={(e) => setValidity(e.target.value)}
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="expiring_soon">Expiring in 7 days</option>
              <option value="expired">Expired</option>
              <option value="upcoming">Upcoming</option>
              <option value="none">No plan</option>
            </select>
          </div>

          <label className="radio-option" style={{ alignSelf: 'flex-end', minBlockSize: '48px' }}>
            <input
              type="checkbox"
              checked={duesOnly}
              onChange={(e) => setDuesOnly(e.target.checked)}
            />
            <span>Outstanding dues only</span>
          </label>
        </form>
      </search>

      {loading ? (
        <div className="loading-state" role="status">
          <p>Loading members…</p>
        </div>
      ) : error ? (
        <div className="alert alert-error" role="alert">
          <span>{error}</span>
        </div>
      ) : members.length === 0 ? (
        <div className="empty-state">
          <h3>No matching members</h3>
          <p>Try clearing filters or add a new member to this gym.</p>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setSearch('');
              setValidity('all');
              setDuesOnly(false);
            }}
          >
            Clear Filters
          </button>
        </div>
      ) : (
        <div className="table-wrapper" tabIndex={0} role="region" aria-label="Members list">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Member</th>
                <th scope="col">Mobile</th>
                <th scope="col">Current Plan</th>
                <th scope="col">Validity</th>
                <th scope="col">Payment Status</th>
                <th scope="col" className="num-col">
                  Dues (INR)
                </th>
                <th scope="col" className="num-col">
                  Profile
                </th>
              </tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.id}>
                  <th scope="row">
                    <div>{m.full_name}</div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
                      <span className="mono">{m.member_code}</span>
                      {m.status === 'inactive' ? ' • Inactive account' : ''}
                    </div>
                  </th>
                  <td data-label="Mobile" className="tabular-nums">
                    {formatIndiaPhone(m.phone)}
                  </td>
                  <td data-label="Current Plan">
                    {m.latest_membership ? (
                      <div>
                        <div>{m.latest_membership.plan_name_snapshot}</div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                          Ends {formatIndiaDate(m.latest_membership.end_date)}
                        </div>
                      </div>
                    ) : (
                      'No plan assigned'
                    )}
                  </td>
                  <td data-label="Validity">
                    <ValidityStatusBadge validity={m.validity} daysRemaining={m.days_remaining} />
                  </td>
                  <td data-label="Payment Status">
                    <PaymentStatusPill status={m.payment_status} />
                  </td>
                  <td data-label="Dues (INR)" className="num-col tabular-nums">
                    {m.outstanding_dues_paise > 0 ? (
                      <strong style={{ color: 'var(--danger)' }}>
                        {formatInrFromPaise(m.outstanding_dues_paise)}
                      </strong>
                    ) : (
                      '₹0'
                    )}
                  </td>
                  <td data-label="Profile" className="num-col">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => onOpenMember(m.id)}
                    >
                      Open Profile
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
