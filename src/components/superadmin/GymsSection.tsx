import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { formatIndiaDate } from '../../lib/date';
import { formatInrFromPaise } from '../../lib/money';
import { formatPhoneDisplay, normalizePhoneInput } from '../../lib/phone';
import { formatPlatformLabel } from '../../lib/platformAnalytics';
import { superAdminService } from '../../services/superAdminService';
import type {
  BillingCycle,
  GymAccountStatus,
  GymSubscriptionStatus,
  PlatformAuditLog,
  PlatformGymRecord,
  PlatformTransaction,
  SaasPlan,
} from '../../types/platform';
import {
  IconCalendarClock,
  IconMembers,
  IconPlans,
  IconPlus,
  IconSearch,
  IconShield,
} from '../Icons';
import { ModalDialog } from '../ModalDialog';
import { PasswordInput } from '../PasswordInput';
import { PhoneNumberField } from '../PhoneNumberField';

interface GymsSectionProps {
  gyms: PlatformGymRecord[];
  plans: SaasPlan[];
  transactions: PlatformTransaction[];
  auditLogs: PlatformAuditLog[];
  selectedGymId?: string;
  isSuperAdmin: boolean;
  externalCreateTrigger?: number;
  onOpenGymDetail: (gymId: string) => void;
  onBackToList: () => void;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
  onMutated: () => void;
}

function getGymTrialDisplay(gym: PlatformGymRecord): {
  isTrial: boolean;
  isExpired: boolean;
  subLabel: string;
  subTone: 'badge-success' | 'badge-info' | 'badge-warning' | 'badge-danger';
  accountDeactivated: boolean;
} {
  const isTrial = gym.subscription_status === 'trialing';
  let isExpired = false;
  let daysLeft: number | null = null;
  if (isTrial && gym.trial_ends_at) {
    const endMs = Date.parse(gym.trial_ends_at);
    if (Number.isFinite(endMs)) {
      const diffMs = endMs - Date.now();
      if (diffMs <= 0) {
        isExpired = true;
      } else {
        daysLeft = Math.max(1, Math.ceil(diffMs / 86_400_000));
      }
    }
  }
  const accountDeactivated = gym.account_status === 'suspended' || isExpired;

  if (isTrial && isExpired) {
    return {
      isTrial: true,
      isExpired: true,
      subLabel: 'Trial Expired',
      subTone: 'badge-danger',
      accountDeactivated,
    };
  }
  if (isTrial) {
    return {
      isTrial: true,
      isExpired: false,
      subLabel: daysLeft !== null ? `Trial · ${daysLeft}d left` : 'Trial',
      subTone: 'badge-info',
      accountDeactivated,
    };
  }
  if (gym.subscription_status === 'active') {
    return {
      isTrial: false,
      isExpired: false,
      subLabel: 'Active',
      subTone: 'badge-success',
      accountDeactivated,
    };
  }
  return {
    isTrial: false,
    isExpired: false,
    subLabel: formatPlatformLabel(gym.subscription_status),
    subTone: 'badge-warning',
    accountDeactivated,
  };
}

export function GymsSection({
  gyms,
  plans,
  transactions,
  auditLogs,
  selectedGymId,
  isSuperAdmin,
  externalCreateTrigger = 0,
  onOpenGymDetail,
  onBackToList,
  onNotify,
  onMutated,
}: GymsSectionProps) {
  const [search, setSearch] = useState('');
  const [planFilter, setPlanFilter] = useState('all');
  const [subFilter, setSubFilter] = useState<'all' | GymSubscriptionStatus>('all');
  const [acctFilter, setAcctFilter] = useState<'all' | GymAccountStatus>('all');

  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCity, setNewCity] = useState('');
  const [newCountryCode, setNewCountryCode] = useState('+91');
  const [newPhone, setNewPhone] = useState('');
  const [newOwnerName, setNewOwnerName] = useState('');
  const [newOwnerEmail, setNewOwnerEmail] = useState('');
  const [newOwnerPass, setNewOwnerPass] = useState('');
  const [newPlanId, setNewPlanId] = useState(plans[0]?.id ?? '');
  const [newSubStatus, setNewSubStatus] = useState<GymSubscriptionStatus>('active');
  const [newCycle, setNewCycle] = useState<BillingCycle>('monthly');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [editingGym, setEditingGym] = useState<PlatformGymRecord | null>(null);
  const [editName, setEditName] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editPlanId, setEditPlanId] = useState('');
  const [editSubStatus, setEditSubStatus] = useState<GymSubscriptionStatus>('active');
  const [editCycle, setEditCycle] = useState<BillingCycle>('monthly');
  const [editAcctStatus, setEditAcctStatus] = useState<GymAccountStatus>('active');
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const [confirmToggle, setConfirmToggle] = useState<PlatformGymRecord | null>(null);
  const [toggling, setToggling] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState<PlatformGymRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (externalCreateTrigger > 0 && isSuperAdmin) {
      openCreateDialog();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalCreateTrigger]);

  function openCreateDialog() {
    setNewName('');
    setNewCity('');
    setNewCountryCode('+91');
    setNewPhone('');
    setNewOwnerName('');
    setNewOwnerEmail('');
    setNewOwnerPass('');
    setNewPlanId(plans[0]?.id ?? '');
    setNewSubStatus('active');
    setNewCycle('monthly');
    setCreateError(null);
    setCreateOpen(true);
  }

  function openEditModal(gym: PlatformGymRecord) {
    setEditingGym(gym);
    setEditName(gym.name);
    setEditCity(gym.city);
    setEditPlanId(gym.subscription_plan_id ?? plans[0]?.id ?? '');
    setEditSubStatus(gym.subscription_status);
    setEditCycle(gym.billing_cycle);
    setEditAcctStatus(gym.account_status);
    setEditError(null);
  }

  async function handleCreateSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCreateError(null);
    if (newName.trim().length < 2) {
      setCreateError('Enter a gym name (minimum 2 characters).');
      return;
    }
    const phoneCheck = normalizePhoneInput(newPhone, newCountryCode);
    if (!phoneCheck.ok) {
      setCreateError(phoneCheck.error);
      return;
    }
    if (newOwnerName.trim().length < 2) {
      setCreateError('Enter owner full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newOwnerEmail.trim())) {
      setCreateError('Enter a valid owner email.');
      return;
    }

    setCreating(true);
    try {
      await superAdminService.createGym({
        gymName: newName.trim(),
        city: newCity.trim(),
        phone: phoneCheck.digits10,
        phoneCountryCode: phoneCheck.countryCode,
        ownerName: newOwnerName.trim(),
        ownerEmail: newOwnerEmail.trim().toLowerCase(),
        ownerPassword: newOwnerPass.trim() ? newOwnerPass : undefined,
        planId: newPlanId || null,
        subscriptionStatus: newSubStatus,
        billingCycle: newCycle,
      });
      setCreateOpen(false);
      onNotify('success', `Created gym workspace ${newName.trim()}.`);
      onMutated();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Unable to create gym.');
    } finally {
      setCreating(false);
    }
  }

  async function handleEditSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingGym) return;
    setEditError(null);
    if (editName.trim().length < 2) {
      setEditError('Enter a gym name (minimum 2 characters).');
      return;
    }
    if (editCity.trim().length < 2) {
      setEditError('Enter a city / location (minimum 2 characters).');
      return;
    }
    setSavingEdit(true);
    try {
      await superAdminService.updateGym({
        gymId: editingGym.id,
        name: editName.trim(),
        city: editCity.trim(),
        accountStatus: editAcctStatus,
        subscriptionPlanId: editPlanId || null,
        subscriptionStatus: editSubStatus,
        billingCycle: editCycle,
      });
      setEditingGym(null);
      onNotify('success', `Updated ${editName.trim()}.`);
      onMutated();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to update gym.');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleToggleSuspendConfirm() {
    if (!confirmToggle) return;
    const nextStatus: GymAccountStatus =
      confirmToggle.account_status === 'active' ? 'suspended' : 'active';
    const reactivatingExpiredTrial =
      nextStatus === 'active' && getGymTrialDisplay(confirmToggle).isExpired;
    setToggling(true);
    try {
      await superAdminService.updateGym({
        gymId: confirmToggle.id,
        name: confirmToggle.name,
        city: confirmToggle.city,
        accountStatus: nextStatus,
        subscriptionPlanId: confirmToggle.subscription_plan_id,
        subscriptionStatus: reactivatingExpiredTrial ? 'active' : confirmToggle.subscription_status,
        billingCycle: confirmToggle.billing_cycle,
      });
      onNotify(
        nextStatus === 'suspended' ? 'info' : 'success',
        `${confirmToggle.name} is now ${nextStatus}.`,
      );
      setConfirmToggle(null);
      onMutated();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to update status.');
    } finally {
      setToggling(false);
    }
  }

  async function handleDeleteConfirm() {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await superAdminService.deleteGym(confirmDelete.id);
      onNotify('success', `Removed ${confirmDelete.name} from display (data preserved in database).`);
      setConfirmDelete(null);
      onMutated();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to remove gym from display.');
    } finally {
      setDeleting(false);
    }
  }

  const filteredGyms = useMemo(() => {
    const q = search.trim().toLowerCase();
    return gyms.filter((g) => {
      if (planFilter !== 'all' && g.subscription_plan_id !== planFilter) return false;
      if (subFilter !== 'all' && g.subscription_status !== subFilter) return false;
      if (acctFilter !== 'all' && g.account_status !== acctFilter) return false;
      if (q) {
        const hay = `${g.name} ${g.owner_name} ${g.owner_email} ${g.city}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [gyms, search, planFilter, subFilter, acctFilter]);

  const detailGym = selectedGymId ? gyms.find((g) => g.id === selectedGymId) ?? null : null;

  if (selectedGymId && !detailGym) {
    return (
      <div className="card">
        <p style={{ margin: '0 0 0.75rem' }}>Gym workspace not found.</p>
        <button type="button" className="btn btn-secondary" onClick={onBackToList}>
          ← Back to Gym Management
        </button>
      </div>
    );
  }

  return (
    <div className="sa-stack">
      {detailGym ? (
        <div className="sa-stack">
          <div className="sa-section-bar">
            <button type="button" className="btn btn-secondary btn-sm" onClick={onBackToList}>
              ← All Gyms
            </button>
            {isSuperAdmin ? (
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => openEditModal(detailGym)}
                >
                  Edit / Change Plan
                </button>
                <button
                  type="button"
                  className={detailGym.account_status === 'active' ? 'btn btn-danger btn-sm' : 'btn btn-primary btn-sm'}
                  onClick={() => setConfirmToggle(detailGym)}
                >
                  {detailGym.account_status === 'active' ? 'Suspend Gym' : 'Reactivate Gym'}
                </button>
              </div>
            ) : null}
          </div>

          <div className="sa-kpi-grid-4">
            <div className="kpi-float-card" style={{ cursor: 'default' }}>
              <span className="kpi-icon-tile kpi-tile-blue" aria-hidden="true">
                <IconMembers />
              </span>
              <div className="kpi-float-body">
                <span className="kpi-float-label">Total Members</span>
                <div className="kpi-float-row">
                  <strong className="kpi-float-value tabular-nums">{detailGym.member_count}</strong>
                  <span className="kpi-float-delta delta-positive">
                    {detailGym.active_member_count} active
                  </span>
                </div>
              </div>
            </div>

            <div className="kpi-float-card" style={{ cursor: 'default' }}>
              <span className="kpi-icon-tile kpi-tile-purple" aria-hidden="true">
                <IconShield />
              </span>
              <div className="kpi-float-body">
                <span className="kpi-float-label">Staff Logins</span>
                <div className="kpi-float-row">
                  <strong className="kpi-float-value tabular-nums">{detailGym.staff_count}</strong>
                  <span className="kpi-float-delta delta-neutral">Owner &amp; desk staff</span>
                </div>
              </div>
            </div>

            <div className="kpi-float-card" style={{ cursor: 'default' }}>
              <span className="kpi-icon-tile kpi-tile-green" aria-hidden="true">
                <IconPlans />
              </span>
              <div className="kpi-float-body">
                <span className="kpi-float-label">Subscription Plan</span>
                <div className="kpi-float-row">
                  <strong className="kpi-float-value">{detailGym.plan_name}</strong>
                  <span className="kpi-float-delta delta-neutral">
                    {getGymTrialDisplay(detailGym).subLabel} ·{' '}
                    {formatPlatformLabel(detailGym.billing_cycle)}
                  </span>
                </div>
              </div>
            </div>

            <div className="kpi-float-card" style={{ cursor: 'default' }}>
              <span className="kpi-icon-tile kpi-tile-orange" aria-hidden="true">
                <IconCalendarClock />
              </span>
              <div className="kpi-float-body">
                <span className="kpi-float-label">Account Status</span>
                <div className="kpi-float-row">
                  <strong
                    className="kpi-float-value"
                    style={{
                      color: getGymTrialDisplay(detailGym).accountDeactivated
                        ? 'var(--danger)'
                        : 'var(--success)',
                    }}
                  >
                    {getGymTrialDisplay(detailGym).accountDeactivated ? 'Deactivated' : 'Active'}
                  </strong>
                  <span className="kpi-float-delta delta-neutral">
                    Joined {formatIndiaDate(detailGym.created_at.slice(0, 10))}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="sa-two-col-grid">
            <section className="card">
              <h2 className="card-title" style={{ marginBlockEnd: '0.75rem' }}>
                Gym &amp; Owner Information
              </h2>
              <dl className="sa-dl">
                <div>
                  <dt>Gym Name</dt>
                  <dd>{detailGym.name}</dd>
                </div>
                <div>
                  <dt>Location</dt>
                  <dd>{detailGym.city}</dd>
                </div>
                <div>
                  <dt>Phone</dt>
                  <dd>{formatPhoneDisplay(detailGym.phone, detailGym.phone_country_code)}</dd>
                </div>
                <div>
                  <dt>Owner</dt>
                  <dd>{detailGym.owner_name}</dd>
                </div>
                <div>
                  <dt>Owner Email</dt>
                  <dd>{detailGym.owner_email || 'Pending owner setup'}</dd>
                </div>
              </dl>
            </section>

            <section className="card">
              <h2 className="card-title" style={{ marginBlockEnd: '0.75rem' }}>
                Account Activity
              </h2>
              {auditLogs.filter((l) => l.target_id === detailGym.id).length === 0 ? (
                <p className="sa-empty-text">No admin actions recorded yet for this gym.</p>
              ) : (
                <div className="sa-activity-list">
                  {auditLogs
                    .filter((l) => l.target_id === detailGym.id)
                    .slice(0, 8)
                    .map((log) => (
                      <div key={log.id} className="sa-activity-static">
                        <div>
                          <strong>{formatPlatformLabel(log.action)}</strong>
                          <span>by {log.admin_name}</span>
                        </div>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                          {formatIndiaDate(log.created_at.slice(0, 10))}
                        </span>
                      </div>
                    ))}
                </div>
              )}
            </section>
          </div>

          <section className="card">
            <h2 className="card-title" style={{ marginBlockEnd: '0.75rem' }}>
              Platform Subscription Payment History
            </h2>
            {transactions.filter((t) => t.gym_id === detailGym.id).length === 0 ? (
              <p className="sa-empty-text">No billing transactions logged for this gym yet.</p>
            ) : (
              <div className="table-wrapper" tabIndex={0} role="region" aria-label="Gym payment history">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th scope="col">Transaction ID</th>
                      <th scope="col">Plan</th>
                      <th scope="col">Amount</th>
                      <th scope="col">Date</th>
                      <th scope="col">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transactions
                      .filter((t) => t.gym_id === detailGym.id)
                      .map((t) => (
                        <tr key={t.id}>
                          <th scope="row" className="mono">{t.transaction_ref}</th>
                          <td data-label="Plan">{t.plan_name}</td>
                          <td data-label="Amount" className="tabular-nums">
                            {formatInrFromPaise(t.amount_paise)}
                          </td>
                          <td data-label="Date">{formatIndiaDate(t.paid_at.slice(0, 10))}</td>
                          <td data-label="Status">
                            <span className={`badge ${t.status === 'succeeded' ? 'badge-success' : t.status === 'failed' ? 'badge-danger' : 'badge-warning'}`}>
                              {formatPlatformLabel(t.status)}
                            </span>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : (
        <>
          <div className="sa-section-bar">
            <search>
              <form className="sa-filters-row" onSubmit={(e) => e.preventDefault()}>
                <div style={{ position: 'relative', minInlineSize: 'min(100%, 230px)', flex: 1 }}>
                  <span className="sa-search-icon" aria-hidden="true">
                    <IconSearch />
                  </span>
                  <input
                    type="search"
                    className="field-input sa-global-search-input"
                    placeholder="Search gym name, owner, email…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <select
                  aria-label="Filter by subscription plan"
                  className="field-select"
                  value={planFilter}
                  onChange={(e) => setPlanFilter(e.target.value)}
                >
                  <option value="all">All plans</option>
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter by subscription status"
                  className="field-select"
                  value={subFilter}
                  onChange={(e) => setSubFilter(e.target.value as 'all' | GymSubscriptionStatus)}
                >
                  <option value="all">All sub statuses</option>
                  <option value="active">Active (Purchased)</option>
                  <option value="trialing">Trial</option>
                  <option value="past_due">Past Due</option>
                  <option value="cancelled">Cancelled</option>
                </select>
                <select
                  aria-label="Filter by account status"
                  className="field-select"
                  value={acctFilter}
                  onChange={(e) => setAcctFilter(e.target.value as 'all' | GymAccountStatus)}
                >
                  <option value="all">All accounts</option>
                  <option value="active">Active</option>
                  <option value="suspended">Deactivated</option>
                </select>
              </form>
            </search>
            {isSuperAdmin ? (
              <button type="button" className="btn btn-primary" onClick={openCreateDialog}>
                <IconPlus /> <span>Add New Gym</span>
              </button>
            ) : null}
          </div>

          <div className="table-wrapper" tabIndex={0} role="region" aria-label="Registered gyms table">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Gym Name</th>
                  <th scope="col">Owner</th>
                  <th scope="col">Email</th>
                  <th scope="col">Registration Date</th>
                  <th scope="col">Plan</th>
                  <th scope="col" className="num-col">Members</th>
                  <th scope="col">Subscription Status</th>
                  <th scope="col">Account Status</th>
                  <th scope="col" className="num-col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredGyms.length === 0 ? (
                  <tr>
                    <td colSpan={9} style={{ textAlign: 'center', padding: '1.5rem' }}>
                      No gyms match the selected filters.
                    </td>
                  </tr>
                ) : (
                  filteredGyms.map((g) => {
                    const statusInfo = getGymTrialDisplay(g);
                    return (
                    <tr key={g.id}>
                      <th scope="row">
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ paddingInline: 0, fontWeight: 700 }}
                          onClick={() => onOpenGymDetail(g.id)}
                        >
                          {g.name}
                        </button>
                      </th>
                      <td data-label="Owner">{g.owner_name}</td>
                      <td data-label="Email" className="staff-email-cell">{g.owner_email || '—'}</td>
                      <td data-label="Registered">{formatIndiaDate(g.created_at.slice(0, 10))}</td>
                      <td data-label="Plan">
                        <span className="lp-pill-blue">{g.plan_name}</span>
                      </td>
                      <td data-label="Members" className="num-col tabular-nums">
                        {g.member_count}
                      </td>
                      <td data-label="Sub Status">
                        <span className={`badge ${statusInfo.subTone}`}>
                          {statusInfo.subLabel}
                        </span>
                      </td>
                      <td data-label="Account Status">
                        <span className={`badge ${statusInfo.accountDeactivated ? 'badge-danger' : 'badge-success'}`}>
                          {statusInfo.accountDeactivated ? 'Deactivated' : 'Active'}
                        </span>
                      </td>
                      <td data-label="Actions" className="num-col">
                        <div className="staff-actions-row">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => onOpenGymDetail(g.id)}
                          >
                            View
                          </button>
                          {isSuperAdmin ? (
                            <>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => openEditModal(g)}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                style={{
                                  color: statusInfo.accountDeactivated ? 'var(--success)' : 'var(--danger)',
                                }}
                                onClick={() => setConfirmToggle(g)}
                              >
                                {statusInfo.accountDeactivated ? 'Activate' : 'Suspend'}
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                style={{ color: 'var(--danger)' }}
                                onClick={() => setConfirmDelete(g)}
                              >
                                Delete
                              </button>
                            </>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Add Gym Modal */}
      <ModalDialog
        open={createOpen}
        title="Add New Gym Workspace"
        wide
        onClose={() => !creating && setCreateOpen(false)}
        allowLightDismiss={!creating}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={creating}
              onClick={() => setCreateOpen(false)}
            >
              Cancel
            </button>
            <button type="submit" form="sa-create-gym" className="btn btn-primary" disabled={creating}>
              {creating ? 'Creating…' : 'Create Gym'}
            </button>
          </>
        }
      >
        <form id="sa-create-gym" className="form-stack" onSubmit={handleCreateSubmit} noValidate>
          {createError ? (
            <div className="alert alert-error" role="alert">
              <span>{createError}</span>
            </div>
          ) : null}

          <div className="form-row">
            <div className="field">
              <label htmlFor="cg-name" className="field-label">Gym name *</label>
              <input
                id="cg-name"
                type="text"
                className="field-input"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="cg-city" className="field-label">City *</label>
              <input
                id="cg-city"
                type="text"
                className="field-input"
                placeholder="City, State"
                required
                value={newCity}
                onChange={(e) => setNewCity(e.target.value)}
              />
            </div>
          </div>

          <PhoneNumberField
            idPrefix="sa-cg"
            label="Gym desk phone"
            required
            countryCode={newCountryCode}
            phone={newPhone}
            onCountryCodeChange={setNewCountryCode}
            onPhoneChange={setNewPhone}
          />

          <div className="form-row">
            <div className="field">
              <label htmlFor="cg-owner" className="field-label">Owner full name *</label>
              <input
                id="cg-owner"
                type="text"
                className="field-input"
                required
                value={newOwnerName}
                onChange={(e) => setNewOwnerName(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="cg-email" className="field-label">Owner login email *</label>
              <input
                id="cg-email"
                type="email"
                className="field-input"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                required
                value={newOwnerEmail}
                onChange={(e) => setNewOwnerEmail(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="cg-pass" className="field-label">Owner password (optional if user already exists)</label>
            <PasswordInput
              id="cg-pass"
              autoComplete="new-password"
              placeholder="Min 6 characters to provision new owner login"
              value={newOwnerPass}
              onChange={(e) => setNewOwnerPass(e.target.value)}
            />
          </div>

          <div className="form-row">
            <div className="field">
              <label htmlFor="cg-plan" className="field-label">Subscription plan</label>
              <select
                id="cg-plan"
                className="field-select"
                value={newPlanId}
                onChange={(e) => setNewPlanId(e.target.value)}
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({formatInrFromPaise(p.monthly_price_paise)}/mo)
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="cg-status" className="field-label">Subscription status</label>
              <select
                id="cg-status"
                className="field-select"
                value={newSubStatus}
                onChange={(e) => setNewSubStatus(e.target.value as GymSubscriptionStatus)}
              >
                <option value="active">Active</option>
                <option value="trialing">Trialing</option>
                <option value="past_due">Past Due</option>
              </select>
            </div>
          </div>
        </form>
      </ModalDialog>

      {/* Edit Gym & Change Plan Modal */}
      <ModalDialog
        open={Boolean(editingGym)}
        title={editingGym ? `Edit Gym — ${editingGym.name}` : 'Edit Gym'}
        wide
        onClose={() => !savingEdit && setEditingGym(null)}
        allowLightDismiss={!savingEdit}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={savingEdit}
              onClick={() => setEditingGym(null)}
            >
              Cancel
            </button>
            <button type="submit" form="sa-edit-gym" className="btn btn-primary" disabled={savingEdit}>
              {savingEdit ? 'Saving…' : 'Save Changes'}
            </button>
          </>
        }
      >
        <form id="sa-edit-gym" className="form-stack" onSubmit={handleEditSubmit} noValidate>
          {editError ? (
            <div className="alert alert-error" role="alert">
              <span>{editError}</span>
            </div>
          ) : null}

          <div className="form-row">
            <div className="field">
              <label htmlFor="eg-name" className="field-label">Gym name *</label>
              <input
                id="eg-name"
                type="text"
                className="field-input"
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="eg-city" className="field-label">City *</label>
              <input
                id="eg-city"
                type="text"
                className="field-input"
                required
                value={editCity}
                onChange={(e) => setEditCity(e.target.value)}
              />
            </div>
          </div>

          <div className="form-row">
            <div className="field">
              <label htmlFor="eg-plan" className="field-label">Subscription plan</label>
              <select
                id="eg-plan"
                className="field-select"
                value={editPlanId}
                onChange={(e) => setEditPlanId(e.target.value)}
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({formatInrFromPaise(p.monthly_price_paise)}/mo)
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="eg-sub" className="field-label">Subscription status</label>
              <select
                id="eg-sub"
                className="field-select"
                value={editSubStatus}
                onChange={(e) => setEditSubStatus(e.target.value as GymSubscriptionStatus)}
              >
                <option value="active">Active</option>
                <option value="trialing">Trialing</option>
                <option value="past_due">Past Due</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
          </div>

          <div className="form-row">
            <div className="field">
              <label htmlFor="eg-cycle" className="field-label">Billing cycle</label>
              <select
                id="eg-cycle"
                className="field-select"
                value={editCycle}
                onChange={(e) => setEditCycle(e.target.value as BillingCycle)}
              >
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="eg-acct" className="field-label">Account status</label>
              <select
                id="eg-acct"
                className="field-select"
                value={editAcctStatus}
                onChange={(e) => setEditAcctStatus(e.target.value as GymAccountStatus)}
              >
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>
          </div>
        </form>
      </ModalDialog>

      {/* Suspend / Reactivate Confirmation Dialog */}
      <ModalDialog
        open={Boolean(confirmToggle)}
        title={
          confirmToggle?.account_status === 'active'
            ? `Suspend ${confirmToggle.name}?`
            : `Reactivate ${confirmToggle?.name}?`
        }
        onClose={() => !toggling && setConfirmToggle(null)}
        allowLightDismiss={!toggling}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={toggling}
              onClick={() => setConfirmToggle(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className={confirmToggle?.account_status === 'active' ? 'btn btn-danger' : 'btn btn-primary'}
              disabled={toggling}
              onClick={() => void handleToggleSuspendConfirm()}
            >
              {toggling
                ? 'Updating…'
                : confirmToggle?.account_status === 'active'
                  ? 'Confirm Suspend'
                  : 'Reactivate'}
            </button>
          </>
        }
      >
        <p style={{ margin: 0 }}>
          {confirmToggle?.account_status === 'active'
            ? `Suspending ${confirmToggle.name} pauses workspace sign-in and desk access until reactivated.`
            : `Reactivate ${confirmToggle?.name} so its owners and reception staff can sign back in?`}
        </p>
      </ModalDialog>

      {/* Soft Delete (Hide from Display) Confirmation Dialog */}
      <ModalDialog
        open={Boolean(confirmDelete)}
        title={confirmDelete ? `Remove ${confirmDelete.name} from display?` : 'Remove gym?'}
        onClose={() => !deleting && setConfirmDelete(null)}
        allowLightDismiss={!deleting}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={deleting}
              onClick={() => setConfirmDelete(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={deleting}
              onClick={() => void handleDeleteConfirm()}
            >
              {deleting ? 'Removing…' : 'Remove from Display'}
            </button>
          </>
        }
      >
        <p style={{ margin: 0 }}>
          This removes <strong>{confirmDelete?.name}</strong> from the Platform Admin display list only. All gym records, members, receipts, and payments remain <strong>safely stored in the database</strong>.
        </p>
      </ModalDialog>
    </div>
  );
}
