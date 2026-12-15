import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { formatIndiaDate, formatIndiaTime } from '../lib/date';
import { formatInrFromPaise } from '../lib/money';
import { getRoleCapabilities } from '../lib/permissions';
import { formatPhoneDisplay } from '../lib/phone';
import { buildMembershipReminderMessage, openWhatsAppChat } from '../lib/whatsapp';
import { patchMemberSummariesWithAttendance } from '../services/projections';
import { gymService, ServiceError } from '../services/serviceManager';
import type { MemberSummary, UserRole } from '../types/domain';
import { PaymentStatusPill, ValidityStatusBadge } from './Badges';
import { IconMembers, IconPlus, IconSearch, IconUpload, IconWhatsApp } from './Icons';

const ExcelImportDialog = lazy(() =>
  import('./ExcelImportDialog').then((m) => ({ default: m.ExcelImportDialog })),
);

const WhatsAppBroadcastDialog = lazy(() =>
  import('./WhatsAppBroadcastDialog').then((m) => ({ default: m.WhatsAppBroadcastDialog })),
);

interface MembersViewProps {
  refreshKey: number;
  userRole: UserRole;
  gymId?: string;
  gymName?: string;
  onOpenMember: (memberId: string, knownMember?: MemberSummary) => void;
  onNewMember: () => void;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
  onDataMutated: () => void;
}

const VALIDITY_PILLS: Array<{ id: string; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'expiring_soon', label: 'Expiring 7d' },
  { id: 'expired', label: 'Expired' },
  { id: 'none', label: 'No plan' },
];

export function MembersView({
  refreshKey,
  userRole,
  gymId = 'default',
  gymName = 'GYM OS',
  onOpenMember,
  onNewMember,
  onNotify,
  onDataMutated,
}: MembersViewProps) {
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const caps = getRoleCapabilities(userRole);
  const [allMembers, setAllMembers] = useState<MemberSummary[]>([]);
  const [search, setSearch] = useState('');
  const [validity, setValidity] = useState('all');
  const [duesOnly, setDuesOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [checkingInId, setCheckingInId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading((prev) => prev && allMembers.length === 0);
    setError(null);
    gymService
      .listMembers()
      .then((list) => {
        if (!cancelled) setAllMembers(list);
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
  }, [refreshKey]);

  const members = useMemo(() => {
    const query = search.trim().toLowerCase();
    return allMembers.filter((m) => {
      if (query) {
        const hay = `${m.full_name} ${m.member_code} ${m.phone} ${m.email ?? ''}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      if (validity !== 'all' && m.validity !== validity) return false;
      if (caps.viewFinancials && duesOnly && m.outstanding_dues_paise <= 0) return false;
      return true;
    });
  }, [allMembers, search, validity, duesOnly, caps.viewFinancials]);

  async function handleQuickCheckin(member: MemberSummary) {
    setCheckingInId(member.id);
    try {
      const rec = await gymService.checkInMember(member.id);
      setAllMembers((prev) =>
        patchMemberSummariesWithAttendance(prev, member.id, rec.checked_in_at),
      );
      onNotify(
        'success',
        `Checked in ${rec.member_name} (${rec.member_code}) at ${formatIndiaTime(rec.checked_in_at)}.`,
      );
      onDataMutated();
    } catch (err) {
      onNotify('error', err instanceof ServiceError ? err.message : 'Unable to mark check-in.');
    } finally {
      setCheckingInId(null);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Members Directory</h1>
          <p className="page-subtitle">
            {caps.viewFinancials
              ? 'Search by name, member ID, or mobile number. Validity and dues status are shown side by side.'
              : caps.manageMembers
                ? 'Search by name, member ID, or mobile number to verify plan validity and mark attendance.'
                : 'Search by name or member ID to inspect active plan validity and mark floor attendance.'}
          </p>
        </div>
        {caps.manageMembers ? (
          <div className="header-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setBroadcastOpen(true)}>
              <IconWhatsApp />
              <span>WhatsApp Broadcast</span>
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setImportOpen(true)}>
              <IconUpload />
              <span>Upload Excel</span>
            </button>
            <button type="button" className="btn btn-primary" onClick={onNewMember}>
              <IconPlus />
              <span>Add Member</span>
            </button>
          </div>
        ) : null}
      </div>

      <search>
        <form className="card form-stack" style={{ marginBlockEnd: '1rem', gap: '0.75rem' }} onSubmit={(e) => e.preventDefault()}>
          <div className="toolbar" style={{ marginBlockEnd: 0 }}>
            <div className="field toolbar-search">
              <label htmlFor="member-search" className="visually-hidden">
                Search members
              </label>
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <span
                  style={{
                    position: 'absolute',
                    insetInlineStart: '0.75rem',
                    color: 'var(--text-muted)',
                    pointerEvents: 'none',
                  }}
                >
                  <IconSearch />
                </span>
                <input
                  id="member-search"
                  type="search"
                  className="field-input"
                  style={{ paddingInlineStart: '2.45rem' }}
                  placeholder={caps.manageMembers ? 'Search name, code, or phone…' : 'Search name or member ID…'}
                  spellCheck={false}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>

            {caps.viewFinancials ? (
              <label className="radio-option">
                <input
                  type="checkbox"
                  checked={duesOnly}
                  onChange={(e) => setDuesOnly(e.target.checked)}
                />
                <span>Outstanding dues only</span>
              </label>
            ) : null}
          </div>

          <div className="pill-row" role="group" aria-label="Filter by validity status">
            {VALIDITY_PILLS.map((pill) => (
              <button
                key={pill.id}
                type="button"
                className="filter-pill"
                aria-pressed={validity === pill.id}
                onClick={() => setValidity(pill.id)}
              >
                {pill.label}
              </button>
            ))}
          </div>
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
          <div className="empty-icon" aria-hidden="true">
            <IconMembers />
          </div>
          <h3>No matching members</h3>
          <p>Try clearing filters{caps.manageMembers ? ' or register a new gym member.' : '.'}</p>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'center' }}>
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
            {caps.manageMembers ? (
              <>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setImportOpen(true)}
                >
                  <IconUpload />
                  <span>Upload Excel</span>
                </button>
                <button type="button" className="btn btn-primary" onClick={onNewMember}>
                  + Add Member
                </button>
              </>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="table-wrapper" tabIndex={0} role="region" aria-label="Members list">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Member</th>
                {caps.manageMembers ? <th scope="col">Mobile</th> : null}
                <th scope="col">Current Plan</th>
                <th scope="col">Validity</th>
                {caps.viewFinancials ? <th scope="col">Payment Status</th> : null}
                {caps.viewFinancials ? (
                  <th scope="col" className="num-col">
                    Dues (INR)
                  </th>
                ) : null}
                <th scope="col" className="num-col">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.id}>
                  <th scope="row">
                    <button
                      type="button"
                      className="queue-member-link"
                      onClick={() => onOpenMember(m.id, m)}
                    >
                      {m.full_name}
                    </button>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
                      <span className="mono">{m.member_code}</span>
                      {m.status === 'inactive' ? ' • Inactive account' : ''}
                    </div>
                  </th>
                  {caps.manageMembers ? (
                    <td data-label="Mobile" className="tabular-nums cell-nowrap">
                      {formatPhoneDisplay(m.phone, m.phone_country_code)}
                    </td>
                  ) : null}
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
                  {caps.viewFinancials ? (
                    <td data-label="Payment Status">
                      <PaymentStatusPill status={m.payment_status} />
                    </td>
                  ) : null}
                  {caps.viewFinancials ? (
                    <td data-label="Dues (INR)" className="num-col tabular-nums">
                      {m.outstanding_dues_paise > 0 ? (
                        <strong style={{ color: 'var(--danger)' }}>
                          {formatInrFromPaise(m.outstanding_dues_paise)}
                        </strong>
                      ) : (
                        '₹0'
                      )}
                    </td>
                  ) : null}
                  <td data-label="Actions" className="num-col">
                    <div style={{ display: 'inline-flex', gap: '0.35rem', flexWrap: 'nowrap', justifyContent: 'flex-end' }}>
                      {caps.manageMembers && (m.validity === 'expired' || m.validity === 'expiring_soon') ? (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          title="Send expiry reminder on WhatsApp"
                          aria-label={`Send expiry reminder on WhatsApp to ${m.full_name}`}
                          onClick={() => {
                            const msg = buildMembershipReminderMessage({
                              memberName: m.full_name,
                              gymName,
                              planName: m.latest_membership?.plan_name_snapshot,
                              validity: m.validity,
                              daysRemaining: m.days_remaining,
                              endDate: m.latest_membership?.end_date,
                              duesPaise: m.outstanding_dues_paise,
                            });
                            if (!openWhatsAppChat(m.phone, m.phone_country_code, msg)) {
                              onNotify('error', `Invalid phone number for ${m.full_name}.`);
                            }
                          }}
                        >
                          <IconWhatsApp />
                        </button>
                      ) : null}
                      {caps.markTodayAttendance ? (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={checkingInId === m.id || m.status !== 'active'}
                          onClick={() => handleQuickCheckin(m)}
                        >
                          {checkingInId === m.id ? 'Checking…' : 'Check in'}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => onOpenMember(m.id, m)}
                      >
                        Open
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {importOpen && caps.manageMembers ? (
        <Suspense fallback={null}>
          <ExcelImportDialog
            open={importOpen}
            userRole={userRole}
            existingMembers={allMembers}
            onClose={() => setImportOpen(false)}
            onImported={({ createdCount, plansAssignedCount, failedCount }) => {
              onDataMutated();
              if (createdCount > 0) {
                const planPart =
                  plansAssignedCount > 0 ? ` (${plansAssignedCount} plans activated)` : '';
                const failPart = failedCount > 0 ? ` • ${failedCount} skipped` : '';
                onNotify(
                  failedCount > 0 ? 'info' : 'success',
                  `Imported ${createdCount} member${createdCount === 1 ? '' : 's'}${planPart}${failPart}.`,
                );
              } else if (failedCount > 0) {
                onNotify('error', `Could not import ${failedCount} selected row(s).`);
              }
            }}
          />
        </Suspense>
      ) : null}

      {broadcastOpen && caps.manageMembers ? (
        <Suspense fallback={null}>
          <WhatsAppBroadcastDialog
            open={broadcastOpen}
            gymId={gymId}
            gymName={gymName}
            members={allMembers}
            onClose={() => setBroadcastOpen(false)}
            onNotify={onNotify}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
