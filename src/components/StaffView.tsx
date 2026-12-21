import { useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import {
  ASSIGNABLE_STAFF_ROLES,
  getRoleCapabilities,
} from '../lib/permissions';
import { gymService, ServiceError } from '../services/serviceManager';
import type { GymPlanLimits, StaffAssignableRole, UserProfile, UserRole } from '../types/domain';
import { IconCheck, IconPlus, IconSearch, IconShield } from './Icons';
import { ModalDialog } from './ModalDialog';
import { PageLoader } from './PageLoader';
import { PasswordInput } from './PasswordInput';

interface StaffViewProps {
  refreshKey: number;
  currentUserId: string;
  userRole: UserRole;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
  onDataMutated: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'S';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function isValidEmail(value: string): boolean {
  const clean = value.trim();
  return Boolean(clean && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean));
}

export function StaffView({
  refreshKey,
  currentUserId,
  userRole,
  onNotify,
  onDataMutated,
}: StaffViewProps) {
  const caps = getRoleCapabilities(userRole);
  const canManageStaff = caps.manageStaff;

  const [staff, setStaff] = useState<UserProfile[]>([]);
  const [planLimits, setPlanLimits] = useState<GymPlanLimits | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'disabled'>('all');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');

  const [createOpen, setCreateOpen] = useState(false);
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<StaffAssignableRole>('receptionist');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [dirty, setDirty] = useState<Record<string, boolean>>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [editingStaff, setEditingStaff] = useState<UserProfile | null>(null);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editRole, setEditRole] = useState<StaffAssignableRole>('receptionist');
  const [editDirty, setEditDirty] = useState<Record<string, boolean>>({});
  const [editTouched, setEditTouched] = useState<Record<string, boolean>>({});
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const [confirmRemove, setConfirmRemove] = useState<UserProfile | null>(null);
  const [removing, setRemoving] = useState(false);

  const [resetTarget, setResetTarget] = useState<UserProfile | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');
  const [resetDirty, setResetDirty] = useState<Record<string, boolean>>({});
  const [resetTouched, setResetTouched] = useState<Record<string, boolean>>({});
  const [resettingPass, setResettingPass] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  const [busyId, setBusyId] = useState<string | null>(null);

  const createFormId = useId();
  const createNameErrorId = useId();
  const createEmailErrorId = useId();
  const createPassErrorId = useId();
  const createConfirmErrorId = useId();
  const editFormId = useId();
  const editNameErrorId = useId();
  const editEmailErrorId = useId();
  const resetFormId = useId();
  const resetPassErrorId = useId();
  const resetConfirmErrorId = useId();
  const tableCaptionId = useId();

  useEffect(() => {
    let cancelled = false;
    setLoading((prev) => prev && staff.length === 0);
    setError(null);
    Promise.all([
      gymService.getGymSettings(),
      gymService.getGymPlanLimits?.().catch(() => null) ?? Promise.resolve(null),
    ])
      .then(([res, limits]) => {
        if (!cancelled) {
          setStaff(res.staff);
          setPlanLimits(limits);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof ServiceError ? err.message : 'Unable to load staff list.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  const counts = useMemo(() => {
    let active = 0;
    let disabled = 0;
    let receptionOrTrainer = 0;
    for (const s of staff) {
      if (s.active) active += 1;
      else disabled += 1;
      if (s.role === 'receptionist' || s.role === 'trainer') receptionOrTrainer += 1;
    }
    return { total: staff.length, active, disabled, receptionOrTrainer };
  }, [staff]);

  const filteredStaff = useMemo(() => {
    const query = search.trim().toLowerCase();
    return staff.filter((s) => {
      if (statusFilter === 'active' && !s.active) return false;
      if (statusFilter === 'disabled' && s.active) return false;
      if (roleFilter !== 'all' && s.role !== roleFilter) return false;
      if (query) {
        const roleLabel = getRoleCapabilities(s.role).label.toLowerCase();
        const hay = `${s.full_name} ${s.email} ${roleLabel}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }, [staff, search, statusFilter, roleFilter]);

  function openCreateDialog() {
    setFullName('');
    setRole('receptionist');
    setEmail('');
    setPassword('');
    setConfirmPassword('');
    setDirty({});
    setTouched({});
    setCreateError(null);
    setCreateOpen(true);
  }

  function openEditDialog(member: UserProfile) {
    setEditingStaff(member);
    setEditName(member.full_name);
    setEditEmail(member.email);
    setEditRole(
      member.role === 'manager' || member.role === 'trainer' ? member.role : 'receptionist',
    );
    setEditDirty({});
    setEditTouched({});
    setEditError(null);
  }

  function openResetPasswordDialog(member: UserProfile) {
    setResetTarget(member);
    setResetPassword('');
    setResetConfirmPassword('');
    setResetDirty({});
    setResetTouched({});
    setResetError(null);
  }

  const nameError =
    touched.fullName && fullName.trim().length < 2
      ? 'Error: Enter staff full name (minimum 2 characters).'
      : null;
  const emailTrimmed = email.trim();
  const emailError =
    touched.email && !isValidEmail(emailTrimmed)
      ? 'Error: Enter a valid login email address.'
      : null;
  const passwordError =
    touched.password && password.length < 6
      ? 'Error: Password must be at least 6 characters.'
      : null;
  const confirmError =
    touched.confirmPassword && confirmPassword !== password
      ? 'Error: Passwords do not match.'
      : null;

  const editEmailTrimmed = editEmail.trim().toLowerCase();
  const editNameError =
    editTouched.fullName && editName.trim().length < 2
      ? 'Error: Enter staff full name (minimum 2 characters).'
      : null;
  const editEmailError =
    editTouched.email && !isValidEmail(editEmailTrimmed)
      ? 'Error: Enter a valid login email address in the format name@example.com.'
      : null;

  const resetPasswordError =
    resetTouched.password && (!resetPassword.trim() || resetPassword.length < 6)
      ? 'Error: Password must be at least 6 characters.'
      : null;
  const resetConfirmError =
    resetTouched.confirmPassword && resetConfirmPassword !== resetPassword
      ? 'Error: Passwords do not match.'
      : null;

  async function handleCreateSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setDirty({ fullName: true, email: true, password: true, confirmPassword: true });
    setTouched({ fullName: true, email: true, password: true, confirmPassword: true });
    setCreateError(null);

    if (fullName.trim().length < 2) {
      document.getElementById('st-name')?.focus();
      return;
    }
    if (!isValidEmail(emailTrimmed)) {
      document.getElementById('st-email')?.focus();
      return;
    }
    if (password.length < 6) {
      document.getElementById('st-pass')?.focus();
      return;
    }
    if (confirmPassword !== password) {
      document.getElementById('st-confirm-pass')?.focus();
      return;
    }

    setCreating(true);
    try {
      const created = gymService.createStaffAccount
        ? await gymService.createStaffAccount({
            full_name: fullName,
            email: emailTrimmed,
            password,
            role,
          })
        : await gymService.createReceptionistAccount?.({
            full_name: fullName,
            email: emailTrimmed,
            password,
          });
      if (created) {
        const roleLabel = getRoleCapabilities(created.role).label;
        setCreateOpen(false);
        onNotify(
          'success',
          `${roleLabel} account created for ${created.full_name} (${created.email}).`,
        );
        onDataMutated();
      }
    } catch (err) {
      setCreateError(
        err instanceof ServiceError ? err.message : 'Unable to create staff account.',
      );
    } finally {
      setCreating(false);
    }
  }

  async function handleEditSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingStaff) return;
    setEditDirty({ fullName: true, email: true });
    setEditTouched({ fullName: true, email: true });
    setEditError(null);

    if (editName.trim().length < 2) {
      document.getElementById('edit-staff-name')?.focus();
      return;
    }
    if (!isValidEmail(editEmailTrimmed)) {
      document.getElementById('edit-staff-email')?.focus();
      return;
    }

    setSavingEdit(true);
    try {
      const updated = gymService.updateStaffProfile
        ? await gymService.updateStaffProfile(editingStaff.auth_user_id, {
            full_name: editName,
            email: editEmailTrimmed,
            role: editRole,
          })
        : await gymService.updateStaffRole?.(editingStaff.auth_user_id, editRole);
      if (updated) {
        setEditingStaff(null);
        onNotify(
          'success',
          `Updated ${updated.full_name} (${updated.email} · ${getRoleCapabilities(updated.role).label}).`,
        );
        onDataMutated();
      }
    } catch (err) {
      setEditError(err instanceof ServiceError ? err.message : 'Could not update staff member.');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleInlineRoleChange(member: UserProfile, nextRole: StaffAssignableRole) {
    if (nextRole === member.role) return;
    setBusyId(member.auth_user_id);
    try {
      const updated = await gymService.updateStaffRole?.(member.auth_user_id, nextRole);
      if (updated) {
        onNotify(
          'success',
          `${updated.full_name} role changed to ${getRoleCapabilities(updated.role).label}.`,
        );
        onDataMutated();
      }
    } catch (err) {
      onNotify('error', err instanceof ServiceError ? err.message : 'Could not update staff role.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleActive(member: UserProfile) {
    setBusyId(member.auth_user_id);
    try {
      const updated = await gymService.toggleStaffActive?.(member.auth_user_id, !member.active);
      if (updated) {
        onNotify(
          'info',
          `${updated.full_name} access is now ${updated.active ? 'Active' : 'Disabled'}.`,
        );
        onDataMutated();
      }
    } catch (err) {
      onNotify('error', err instanceof ServiceError ? err.message : 'Could not update staff status.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleResetPasswordSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!resetTarget) return;
    setResetDirty({ password: true, confirmPassword: true });
    setResetTouched({ password: true, confirmPassword: true });
    setResetError(null);

    if (!resetPassword.trim() || resetPassword.length < 6) {
      document.getElementById('reset-new-pass')?.focus();
      return;
    }
    if (resetConfirmPassword !== resetPassword) {
      document.getElementById('reset-confirm-pass')?.focus();
      return;
    }

    setResettingPass(true);
    try {
      await gymService.resetStaffPassword?.(resetTarget.auth_user_id, resetPassword);
      const staffName = resetTarget.full_name;
      const staffEmail = resetTarget.email;
      setResetTarget(null);
      setResetPassword('');
      setResetConfirmPassword('');
      onNotify(
        'success',
        `Password updated for ${staffName} (${staffEmail}). They can sign in now with the new password.`,
      );
    } catch (err) {
      setResetError(
        err instanceof ServiceError ? err.message : 'Unable to reset staff password.',
      );
    } finally {
      setResettingPass(false);
    }
  }

  async function handleRemoveConfirm() {
    if (!confirmRemove) return;
    setRemoving(true);
    try {
      await gymService.removeStaffAccount?.(confirmRemove.auth_user_id);
      const removedName = confirmRemove.full_name;
      setConfirmRemove(null);
      onNotify('info', `Removed ${removedName} from your gym team.`);
      onDataMutated();
    } catch (err) {
      onNotify(
        'error',
        err instanceof ServiceError ? err.message : 'Unable to remove staff account.',
      );
    } finally {
      setRemoving(false);
    }
  }

  if (!canManageStaff) {
    return (
      <div className="alert alert-error" role="alert">
        <span>Only the Gym Owner / Admin can manage staff accounts and permissions.</span>
      </div>
    );
  }

  const activeNonOwnerStaff = staff.filter((s) => s.role !== 'owner' && s.active).length;
  const maxTrainers = planLimits?.max_trainers ?? null;
  const staffLimitReached = maxTrainers !== null && activeNonOwnerStaff >= maxTrainers;

  return (
    <div>
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          <h1 className="page-title">Staff</h1>
          {planLimits ? (
            <span
              className={`badge ${
                staffLimitReached ? 'badge-danger' : 'badge-info'
              } tabular-nums`}
            >
              {maxTrainers !== null
                ? `${activeNonOwnerStaff} / ${maxTrainers} staff · ${planLimits.plan_name}`
                : `${activeNonOwnerStaff} staff · ${planLimits.plan_name} (Unlimited)`}
            </span>
          ) : null}
        </div>
        <div className="header-actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={staffLimitReached}
            title={
              staffLimitReached
                ? `Staff / trainer limit reached (${activeNonOwnerStaff}/${maxTrainers}) on ${planLimits?.plan_name ?? 'current'} plan`
                : undefined
            }
            onClick={openCreateDialog}
          >
            <IconPlus />
            <span>{staffLimitReached ? 'Limit Reached' : 'Add Staff'}</span>
          </button>
        </div>
      </div>

      {staffLimitReached ? (
        <div className="alert alert-error" role="alert" style={{ marginBlockEnd: '1rem' }}>
          <span>
            Staff / trainer limit reached (<strong>{activeNonOwnerStaff} / {maxTrainers}</strong> on your{' '}
            <strong>{planLimits?.plan_name}</strong> plan). Upgrade your plan or contact support to add more logins.
          </span>
        </div>
      ) : null}

      <div className="kpi-grid-4" style={{ marginBlockEnd: '1rem' }}>
        <div className="kpi-card kpi-card-accent">
          <span className="kpi-label">Total Staff</span>
          <span className="kpi-value tabular-nums">{counts.total}</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Active</span>
          <span className="kpi-value tabular-nums" style={{ color: 'var(--success)' }}>
            {counts.active}
          </span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Disabled</span>
          <span className="kpi-value tabular-nums">{counts.disabled}</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Desk &amp; Floor</span>
          <span className="kpi-value tabular-nums">{counts.receptionOrTrainer}</span>
        </div>
      </div>

      <search>
        <form
          className="card form-stack"
          style={{ marginBlockEnd: '1rem', gap: '0.75rem' }}
          onSubmit={(e) => e.preventDefault()}
        >
          <div className="toolbar" style={{ marginBlockEnd: 0 }}>
            <div className="field toolbar-search">
              <label htmlFor="staff-search" className="visually-hidden">
                Search staff members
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
                  id="staff-search"
                  type="search"
                  className="field-input"
                  style={{ paddingInlineStart: '2.45rem' }}
                  placeholder="Search staff by name, email, or role…"
                  spellCheck={false}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>

            <div className="field" style={{ minInlineSize: '175px' }}>
              <label htmlFor="staff-role-filter" className="visually-hidden">
                Filter by role
              </label>
              <select
                id="staff-role-filter"
                className="field-select"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value as 'all' | UserRole)}
              >
                <option value="all">All roles</option>
                <option value="owner">Gym Owner</option>
                <option value="manager">Branch Manager</option>
                <option value="receptionist">Receptionist</option>
                <option value="trainer">Floor Trainer</option>
              </select>
            </div>
          </div>

          <div className="pill-row" role="group" aria-label="Filter by account status">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'active', label: 'Active' },
                { id: 'disabled', label: 'Disabled' },
              ] as const
            ).map((pill) => (
              <button
                key={pill.id}
                type="button"
                className="filter-pill"
                aria-pressed={statusFilter === pill.id}
                onClick={() => setStatusFilter(pill.id)}
              >
                {pill.label}
              </button>
            ))}
          </div>
        </form>
      </search>

      {loading ? (
        <PageLoader label="Loading staff…" />
      ) : error ? (
        <div className="alert alert-error" role="alert">
          <span>{error}</span>
        </div>
      ) : filteredStaff.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon" aria-hidden="true">
            <IconShield />
          </div>
          <h3>No matching staff accounts</h3>
          <p>Try clearing filters or add a new staff member login.</p>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'center' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setSearch('');
                setStatusFilter('all');
                setRoleFilter('all');
              }}
            >
              Clear Filters
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={staffLimitReached}
              onClick={openCreateDialog}
            >
              <IconPlus />
              <span>{staffLimitReached ? 'Limit Reached' : 'Add Staff'}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="table-wrapper" tabIndex={0} role="region" aria-labelledby={tableCaptionId}>
          <table className="data-table staff-table">
            <caption id={tableCaptionId} className="visually-hidden">
              Gym staff directory and access controls
            </caption>
            <thead>
              <tr>
                <th scope="col">Staff Member</th>
                <th scope="col">Email</th>
                <th scope="col">Role</th>
                <th scope="col">Status</th>
                <th scope="col" className="num-col">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredStaff.map((member) => {
                const isSelf = member.auth_user_id === currentUserId;
                const isOwnerRow = member.role === 'owner';
                const rowBusy = busyId === member.auth_user_id;

                return (
                  <tr key={member.auth_user_id}>
                    <th scope="row">
                      <div className="staff-member-cell">
                        <span className="avatar-circle" aria-hidden="true">
                          {getInitials(member.full_name)}
                        </span>
                        <div className="staff-member-meta">
                          <span className="staff-member-name">{member.full_name}</span>
                          {isSelf ? <span className="badge badge-info">You</span> : null}
                        </div>
                      </div>
                    </th>
                    <td data-label="Email" className="staff-email-cell">
                      {member.email}
                    </td>
                    <td data-label="Role">
                      {!isOwnerRow && !isSelf ? (
                        <select
                          aria-label={`Role for ${member.full_name}`}
                          className="compact-select"
                          disabled={rowBusy}
                          value={member.role}
                          onChange={(e) =>
                            void handleInlineRoleChange(
                              member,
                              e.target.value as StaffAssignableRole,
                            )
                          }
                        >
                          {ASSIGNABLE_STAFF_ROLES.map((item) => (
                            <option key={item.role} value={item.role}>
                              {item.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="badge badge-info">
                          {getRoleCapabilities(member.role).label}
                        </span>
                      )}
                    </td>
                    <td data-label="Status">
                      <span
                        className={`badge ${member.active ? 'badge-success' : 'badge-neutral'}`}
                      >
                        <span className="badge-dot" aria-hidden="true" />
                        {member.active ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    <td data-label="Actions" className="num-col">
                      {isOwnerRow ? (
                        <span className="staff-admin-tag">
                          <IconCheck width="14" height="14" aria-hidden="true" />
                          <span>Admin</span>
                        </span>
                      ) : (
                        <div className="staff-actions-row">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={rowBusy}
                            onClick={() => openEditDialog(member)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={rowBusy}
                            onClick={() => openResetPasswordDialog(member)}
                          >
                            Reset Pass
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={rowBusy}
                            onClick={() => void handleToggleActive(member)}
                          >
                            {rowBusy ? 'Saving…' : member.active ? 'Disable' : 'Enable'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ color: 'var(--danger)' }}
                            disabled={rowBusy}
                            onClick={() => setConfirmRemove(member)}
                          >
                            Remove
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Staff Login Modal */}
      <ModalDialog
        open={createOpen}
        title="Add Staff Login"
        wide
        onClose={() => {
          if (!creating) setCreateOpen(false);
        }}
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
            <button type="submit" form={createFormId} className="btn btn-primary" disabled={creating}>
              {creating ? 'Creating account…' : 'Create Staff Account'}
            </button>
          </>
        }
      >
        <form id={createFormId} className="form-stack" onSubmit={handleCreateSubmit} noValidate>
          {createError ? (
            <div className="alert alert-error" role="alert">
              <span>{createError}</span>
            </div>
          ) : null}

          <div className="form-row">
            <div className="field">
              <label htmlFor="st-name" className="field-label">
                Staff full name <span aria-hidden="true">*</span>
              </label>
              <input
                id="st-name"
                name="full_name"
                type="text"
                autoComplete="name"
                placeholder="e.g. Priya Desk"
                className="field-input"
                required
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  setDirty((d) => ({ ...d, fullName: true }));
                }}
                onBlur={() => {
                  if (dirty.fullName) setTouched((t) => ({ ...t, fullName: true }));
                }}
                aria-invalid={nameError ? 'true' : 'false'}
                aria-describedby={nameError ? createNameErrorId : undefined}
              />
              {nameError ? <div id={createNameErrorId} className="field-error">{nameError}</div> : null}
            </div>

            <div className="field">
              <label htmlFor="st-role" className="field-label">
                Role <span aria-hidden="true">*</span>
              </label>
              <select
                id="st-role"
                name="role"
                className="field-select"
                value={role}
                onChange={(e) => setRole(e.target.value as StaffAssignableRole)}
              >
                {ASSIGNABLE_STAFF_ROLES.map((item) => (
                  <option key={item.role} value={item.role}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="field">
            <label htmlFor="st-email" className="field-label">
              Login email <span aria-hidden="true">*</span>
            </label>
            <input
              id="st-email"
              name="email"
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="desk@yourgym.com"
              className="field-input"
              required
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setDirty((d) => ({ ...d, email: true }));
              }}
              onBlur={() => {
                if (dirty.email) setTouched((t) => ({ ...t, email: true }));
              }}
              aria-invalid={emailError ? 'true' : 'false'}
              aria-describedby={emailError ? createEmailErrorId : undefined}
            />
            {emailError ? <div id={createEmailErrorId} className="field-error">{emailError}</div> : null}
          </div>

          <div className="form-row">
            <div className="field">
              <label htmlFor="st-pass" className="field-label">
                Password <span aria-hidden="true">*</span>
              </label>
              <PasswordInput
                id="st-pass"
                autoComplete="new-password"
                placeholder="Min 6 characters"
                minLength={6}
                required
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setDirty((d) => ({ ...d, password: true }));
                }}
                onBlur={() => {
                  if (dirty.password) setTouched((t) => ({ ...t, password: true }));
                }}
                aria-invalid={passwordError ? 'true' : 'false'}
                aria-describedby={passwordError ? createPassErrorId : undefined}
              />
              {passwordError ? <div id={createPassErrorId} className="field-error">{passwordError}</div> : null}
            </div>

            <div className="field">
              <label htmlFor="st-confirm-pass" className="field-label">
                Confirm password <span aria-hidden="true">*</span>
              </label>
              <PasswordInput
                id="st-confirm-pass"
                autoComplete="new-password"
                placeholder="Re-enter password"
                minLength={6}
                required
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  setDirty((d) => ({ ...d, confirmPassword: true }));
                }}
                onBlur={() => {
                  if (dirty.confirmPassword) {
                    setTouched((t) => ({ ...t, confirmPassword: true }));
                  }
                }}
                aria-invalid={confirmError ? 'true' : 'false'}
                aria-describedby={confirmError ? createConfirmErrorId : undefined}
              />
              {confirmError ? <div id={createConfirmErrorId} className="field-error">{confirmError}</div> : null}
            </div>
          </div>
        </form>
      </ModalDialog>

      {/* Edit Staff Profile Modal */}
      <ModalDialog
        open={Boolean(editingStaff)}
        title={editingStaff ? `Edit Staff — ${editingStaff.full_name}` : 'Edit Staff'}
        wide
        onClose={() => {
          if (!savingEdit) setEditingStaff(null);
        }}
        allowLightDismiss={!savingEdit}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={savingEdit}
              onClick={() => setEditingStaff(null)}
            >
              Cancel
            </button>
            <button type="submit" form={editFormId} className="btn btn-primary" disabled={savingEdit}>
              {savingEdit ? 'Saving…' : 'Save Changes'}
            </button>
          </>
        }
      >
        <form id={editFormId} className="form-stack" onSubmit={handleEditSubmit} noValidate>
          {editError ? (
            <div className="alert alert-error" role="alert">
              <span>{editError}</span>
            </div>
          ) : null}

          <div className="form-row">
            <div className="field">
              <label htmlFor="edit-staff-name" className="field-label">
                Staff full name <span aria-hidden="true">*</span>
              </label>
              <input
                id="edit-staff-name"
                name="full_name"
                type="text"
                autoComplete="name"
                className="field-input"
                required
                value={editName}
                onChange={(e) => {
                  setEditName(e.target.value);
                  setEditDirty((d) => ({ ...d, fullName: true }));
                }}
                onBlur={() => {
                  if (editDirty.fullName) setEditTouched((t) => ({ ...t, fullName: true }));
                }}
                aria-invalid={editNameError ? 'true' : 'false'}
                aria-describedby={editNameError ? editNameErrorId : undefined}
              />
              {editNameError ? (
                <div id={editNameErrorId} className="field-error">
                  {editNameError}
                </div>
              ) : null}
            </div>

            <div className="field">
              <label htmlFor="edit-staff-role" className="field-label">
                Role <span aria-hidden="true">*</span>
              </label>
              <select
                id="edit-staff-role"
                name="role"
                className="field-select"
                value={editRole}
                onChange={(e) => setEditRole(e.target.value as StaffAssignableRole)}
              >
                {ASSIGNABLE_STAFF_ROLES.map((item) => (
                  <option key={item.role} value={item.role}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="field">
            <label htmlFor="edit-staff-email" className="field-label">
              Login email <span aria-hidden="true">*</span>
            </label>
            <input
              id="edit-staff-email"
              name="email"
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="desk@yourgym.com"
              className="field-input"
              required
              value={editEmail}
              onChange={(e) => {
                setEditEmail(e.target.value);
                setEditDirty((d) => ({ ...d, email: true }));
              }}
              onBlur={() => {
                if (editDirty.email) setEditTouched((t) => ({ ...t, email: true }));
              }}
              aria-invalid={editEmailError ? 'true' : 'false'}
              aria-describedby={editEmailError ? editEmailErrorId : undefined}
            />
            {editEmailError ? (
              <div id={editEmailErrorId} className="field-error">
                {editEmailError}
              </div>
            ) : null}
          </div>
        </form>
      </ModalDialog>

      {/* Reset Staff Password Modal */}
      <ModalDialog
        open={Boolean(resetTarget)}
        title={resetTarget ? `Reset Password — ${resetTarget.full_name}` : 'Reset Staff Password'}
        wide
        onClose={() => {
          if (!resettingPass) setResetTarget(null);
        }}
        allowLightDismiss={!resettingPass}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={resettingPass}
              onClick={() => setResetTarget(null)}
            >
              Cancel
            </button>
            <button
              type="submit"
              form={resetFormId}
              className="btn btn-primary"
              disabled={resettingPass}
            >
              {resettingPass ? 'Updating…' : 'Update Password'}
            </button>
          </>
        }
      >
        <form id={resetFormId} className="form-stack" onSubmit={handleResetPasswordSubmit} noValidate>
          {resetError ? (
            <div className="alert alert-error" role="alert">
              <span>{resetError}</span>
            </div>
          ) : null}

          {resetTarget ? (
            <div
              className="member-id-pill"
              style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}
            >
              <span className="member-id-pill-label">Login email</span>
              <span className="member-id-pill-code">{resetTarget.email}</span>
              <span className="badge badge-info">{getRoleCapabilities(resetTarget.role).label}</span>
            </div>
          ) : null}

          <div className="form-row">
            <div className="field">
              <label htmlFor="reset-new-pass" className="field-label">
                New password <span aria-hidden="true">*</span>
              </label>
              <PasswordInput
                id="reset-new-pass"
                name="new_password"
                autoFocus
                autoComplete="new-password"
                placeholder="Min 6 characters"
                minLength={6}
                required
                value={resetPassword}
                onChange={(e) => {
                  setResetPassword(e.target.value);
                  setResetDirty((d) => ({ ...d, password: true }));
                }}
                onBlur={() => {
                  if (resetDirty.password) setResetTouched((t) => ({ ...t, password: true }));
                }}
                aria-invalid={resetPasswordError ? 'true' : 'false'}
                aria-describedby={resetPasswordError ? resetPassErrorId : undefined}
              />
              {resetPasswordError ? (
                <div id={resetPassErrorId} className="field-error">
                  {resetPasswordError}
                </div>
              ) : null}
            </div>

            <div className="field">
              <label htmlFor="reset-confirm-pass" className="field-label">
                Confirm new password <span aria-hidden="true">*</span>
              </label>
              <PasswordInput
                id="reset-confirm-pass"
                name="confirm_password"
                autoComplete="new-password"
                placeholder="Re-enter new password"
                minLength={6}
                required
                value={resetConfirmPassword}
                onChange={(e) => {
                  setResetConfirmPassword(e.target.value);
                  setResetDirty((d) => ({ ...d, confirmPassword: true }));
                }}
                onBlur={() => {
                  if (resetDirty.confirmPassword) {
                    setResetTouched((t) => ({ ...t, confirmPassword: true }));
                  }
                }}
                aria-invalid={resetConfirmError ? 'true' : 'false'}
                aria-describedby={resetConfirmError ? resetConfirmErrorId : undefined}
              />
              {resetConfirmError ? (
                <div id={resetConfirmErrorId} className="field-error">
                  {resetConfirmError}
                </div>
              ) : null}
            </div>
          </div>
        </form>
      </ModalDialog>

      {/* Confirm Remove Staff Modal */}
      <ModalDialog
        open={Boolean(confirmRemove)}
        title="Remove Staff Account"
        onClose={() => {
          if (!removing) setConfirmRemove(null);
        }}
        allowLightDismiss={!removing}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={removing}
              onClick={() => setConfirmRemove(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={removing}
              onClick={() => void handleRemoveConfirm()}
            >
              {removing ? 'Removing…' : 'Remove Staff'}
            </button>
          </>
        }
      >
        {confirmRemove ? (
          <div className="form-stack">
            <p style={{ margin: 0 }}>
              Remove <strong>{confirmRemove.full_name}</strong> ({confirmRemove.email}) from your
              gym staff? They will lose access immediately while past check-ins and receipts remain
              intact.
            </p>
          </div>
        ) : null}
      </ModalDialog>
    </div>
  );
}
