import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { formatIndiaDate, formatIndiaTime } from '../lib/date';
import { formatInrFromPaise } from '../lib/money';
import { getRoleCapabilities } from '../lib/permissions';
import { formatPhoneDisplay } from '../lib/phone';
import { resolveGymEntitlements } from '../lib/planFeatures';
import { buildMembershipReminderMessage, openWhatsAppChat } from '../lib/whatsapp';
import { patchMemberSummariesWithAttendance } from '../services/projections';
import { gymService, ServiceError } from '../services/serviceManager';
import type { GymPlanLimits, MemberSummary, TrialVisitor, UserRole } from '../types/domain';
import { PaymentStatusPill, ValidityStatusBadge } from './Badges';
import { IconMembers, IconPlus, IconSearch, IconUpload, IconWhatsApp } from './Icons';
import { PageLoader } from './PageLoader';

const loadExcelImportDialog = () => import('./ExcelImportDialog');
const loadWhatsAppBroadcastDialog = () => import('./WhatsAppBroadcastDialog');

const ExcelImportDialog = lazy(() =>
  loadExcelImportDialog().then((m) => ({ default: m.ExcelImportDialog })),
);

const WhatsAppBroadcastDialog = lazy(() =>
  loadWhatsAppBroadcastDialog().then((m) => ({ default: m.WhatsAppBroadcastDialog })),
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
  { id: 'trial', label: 'Trial Visitors' },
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
  const [trialVisitors, setTrialVisitors] = useState<TrialVisitor[]>([]);
  const [planLimits, setPlanLimits] = useState<GymPlanLimits | null>(null);
  const [search, setSearch] = useState('');
  const [validity, setValidity] = useState('all');
  const [duesOnly, setDuesOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [checkingInId, setCheckingInId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, validity, duesOnly, pageSize]);

  useEffect(() => {
    let cancelled = false;
    setLoading((prev) => prev && allMembers.length === 0);
    setError(null);
    Promise.all([
      gymService.listMembers(),
      gymService.listTrialVisitors?.().catch(() => []) ?? Promise.resolve([]),
      gymService.getGymPlanLimits?.().catch(() => null) ?? Promise.resolve(null),
    ])
      .then(([list, trials, limits]) => {
        if (cancelled) return;
        setAllMembers(list);
        setTrialVisitors(trials);
        setPlanLimits(limits);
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

  useEffect(() => {
    if (!caps.manageMembers) return;
    const warm = () => {
      void loadExcelImportDialog();
      void loadWhatsAppBroadcastDialog();
    };
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(warm, { timeout: 2000 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = window.setTimeout(warm, 600);
    return () => window.clearTimeout(timer);
  }, [caps.manageMembers]);

  const filteredTrialVisitors = useMemo(() => {
    const query = search.trim().toLowerCase();
    return trialVisitors.filter((v) => {
      if (!query) return true;
      const hay = `${v.full_name} ${v.phone} ${v.address} ${v.notes}`.toLowerCase();
      return hay.includes(query);
    });
  }, [trialVisitors, search]);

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

  const liveMemberCount = allMembers.length;
  const maxMembers = planLimits?.max_members ?? null;
  const memberLimitReached = maxMembers !== null && liveMemberCount >= maxMembers;
  const entitlements = resolveGymEntitlements(planLimits);
  const whatsappLocked = !entitlements.whatsappBroadcast;
  const excelLocked = !entitlements.excelImport;

  const totalFiltered = members.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pageStartIdx = (safePage - 1) * pageSize;
  const pageEndIdx = Math.min(totalFiltered, pageStartIdx + pageSize);
  const pagedMembers = useMemo(
    () => members.slice(pageStartIdx, pageEndIdx),
    [members, pageStartIdx, pageEndIdx],
  );

  return (
    <div>
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          <h1 className="page-title">Members</h1>
          {planLimits ? (
            <span
              className={`badge ${
                memberLimitReached
                  ? 'badge-danger'
                  : maxMembers !== null && liveMemberCount >= Math.floor(maxMembers * 0.9)
                    ? 'badge-warning'
                    : 'badge-info'
              } tabular-nums`}
            >
              {maxMembers !== null
                ? `${liveMemberCount} / ${maxMembers} · ${planLimits.plan_name}`
                : `${liveMemberCount} · ${planLimits.plan_name} (Unlimited)`}
            </span>
          ) : null}
        </div>
        {caps.manageMembers ? (
          <div className="header-actions">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={whatsappLocked}
              title={
                whatsappLocked
                  ? 'WhatsApp Broadcast is available on Pro and Enterprise plans only'
                  : undefined
              }
              onClick={() => setBroadcastOpen(true)}
            >
              <IconWhatsApp />
              <span>{whatsappLocked ? 'WhatsApp (Pro Only)' : 'WhatsApp Broadcast'}</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={memberLimitReached || excelLocked}
              title={
                excelLocked
                  ? 'Excel bulk import is available on Basic, Pro, and Enterprise plans'
                  : memberLimitReached
                    ? `Member limit reached (${liveMemberCount}/${maxMembers}) on ${planLimits?.plan_name ?? 'current'} plan`
                    : undefined
              }
              onClick={() => setImportOpen(true)}
            >
              <IconUpload />
              <span>{excelLocked ? 'Excel (Basic+)' : 'Upload Excel'}</span>
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={memberLimitReached}
              title={
                memberLimitReached
                  ? `Member limit reached (${liveMemberCount}/${maxMembers}) on ${planLimits?.plan_name ?? 'current'} plan`
                  : undefined
              }
              onClick={onNewMember}
            >
              <IconPlus />
              <span>{memberLimitReached ? 'Limit Reached' : 'Add Member'}</span>
            </button>
          </div>
        ) : null}
      </div>

      {memberLimitReached && caps.manageMembers ? (
        <div className="alert alert-error" role="alert" style={{ marginBlockEnd: '1rem' }}>
          <span>
            Member limit reached (<strong>{liveMemberCount} / {maxMembers}</strong> on your{' '}
            <strong>{planLimits?.plan_name}</strong> plan). Upgrade your plan or contact support to unlock more member slots.
          </span>
        </div>
      ) : null}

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
                {pill.id === 'trial' && trialVisitors.length > 0
                  ? `${pill.label} (${trialVisitors.length})`
                  : pill.label}
              </button>
            ))}
          </div>
        </form>
      </search>

      {loading ? (
        <PageLoader label="Loading members…" />
      ) : error ? (
        <div className="alert alert-error" role="alert">
          <span>{error}</span>
        </div>
      ) : validity === 'trial' ? null : members.length === 0 ? (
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
              {pagedMembers.map((m) => (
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
                          disabled={whatsappLocked}
                          title={
                            whatsappLocked
                              ? 'WhatsApp reminders require Pro or Enterprise plan'
                              : 'Send expiry reminder on WhatsApp'
                          }
                          aria-label={
                            whatsappLocked
                              ? `WhatsApp reminders locked on ${planLimits?.plan_name ?? 'Basic'} plan`
                              : `Send expiry reminder on WhatsApp to ${m.full_name}`
                          }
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
          <div
            className="no-print"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
              flexWrap: 'wrap',
              padding: '0.75rem 1rem',
              borderBlockStart: '1px solid var(--border-subtle)',
              background: 'var(--bg-surface)',
              fontSize: '0.84rem',
              color: 'var(--text-secondary)',
            }}
          >
            <span className="tabular-nums">
              Showing <strong>{totalFiltered === 0 ? 0 : pageStartIdx + 1}–{pageEndIdx}</strong> of{' '}
              <strong>{totalFiltered}</strong> member{totalFiltered === 1 ? '' : 's'}
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                <span>Rows:</span>
                <select
                  aria-label="Members per page"
                  className="field-select"
                  style={{ minBlockSize: '32px', paddingBlock: '0.2rem', paddingInline: '0.5rem', inlineSize: 'auto' }}
                  value={pageSize}
                  onChange={(e) => setPageSize(Number(e.target.value))}
                >
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                </select>
              </label>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              >
                ← Prev
              </button>
              <span className="tabular-nums" style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                Page {safePage} of {totalPages}
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              >
                Next →
              </button>
            </div>
          </div>
        </div>
      )}

      {(validity === 'trial' || (validity === 'all' && filteredTrialVisitors.length > 0)) && !loading && !error ? (
        <section
          className="card"
          style={{ marginBlockStart: validity === 'trial' ? 0 : '1rem' }}
          aria-label="Walk-in trial visitors"
        >
          <div className="card-header">
            <h2 className="card-title">
              Walk-in Trial Visitors ({filteredTrialVisitors.length})
            </h2>
            <span className="badge badge-info">QR Trial Check-ins</span>
          </div>
          {filteredTrialVisitors.length === 0 ? (
            <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
              No walk-in trial visitors recorded yet. Visitors can register from the Reception QR screen (&ldquo;Coming for a Trial?&rdquo;).
            </p>
          ) : (
            <div className="table-wrapper" tabIndex={0}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Visitor Name</th>
                    {caps.manageMembers ? <th scope="col">Mobile</th> : null}
                    <th scope="col">Address</th>
                    <th scope="col">Goal / Notes</th>
                    <th scope="col">Visited</th>
                    {caps.manageMembers ? <th scope="col" className="num-col">Actions</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {filteredTrialVisitors.map((v) => (
                    <tr key={v.id}>
                      <th scope="row">
                        <div>{v.full_name}</div>
                        <span className="badge badge-info" style={{ marginBlockStart: '0.2rem' }}>
                          Trial Visitor
                        </span>
                      </th>
                      {caps.manageMembers ? (
                        <td data-label="Mobile" className="tabular-nums cell-nowrap">
                          {formatPhoneDisplay(v.phone, '+91')}
                        </td>
                      ) : null}
                      <td data-label="Address">{v.address || '—'}</td>
                      <td data-label="Goal / Notes">{v.notes || '—'}</td>
                      <td data-label="Visited" className="tabular-nums cell-nowrap">
                        <div>{formatIndiaDate(v.visit_date_ist)}</div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                          {formatIndiaTime(v.visited_at)}
                        </div>
                      </td>
                      {caps.manageMembers ? (
                        <td data-label="Actions" className="num-col">
                          <div style={{ display: 'inline-flex', gap: '0.35rem', flexWrap: 'nowrap', justifyContent: 'flex-end' }}>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={whatsappLocked}
                              title={
                                whatsappLocked
                                  ? 'WhatsApp reminders require Pro or Enterprise plan'
                                  : 'Message trial visitor on WhatsApp'
                              }
                              onClick={() => {
                                const msg =
                                  `Hi ${v.full_name},\n\n` +
                                  `Thank you for visiting *${gymName}* for a trial workout! ` +
                                  `Feel free to reach out if you'd like to explore our membership plans.`;
                                if (!openWhatsAppChat(v.phone, '+91', msg)) {
                                  onNotify('error', `Invalid phone number for ${v.full_name}.`);
                                }
                              }}
                            >
                              <IconWhatsApp />
                            </button>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={onNewMember}
                            >
                              + Add Member
                            </button>
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {importOpen && caps.manageMembers && !excelLocked ? (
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

      {broadcastOpen && caps.manageMembers && !whatsappLocked ? (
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
