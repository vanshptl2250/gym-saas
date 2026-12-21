import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { formatIndiaDate } from '../lib/date';
import { formatPhoneDisplay, normalizePhoneInput } from '../lib/phone';
import { resolveGymEntitlements } from '../lib/planFeatures';
import { gymService, ServiceError } from '../services/serviceManager';
import type { EnterpriseBranch, GymPlanLimits } from '../types/domain';
import { IconBranches, IconPlus, IconShield } from './Icons';
import { ModalDialog } from './ModalDialog';
import { PageLoader } from './PageLoader';
import { PasswordInput } from './PasswordInput';
import { PhoneNumberField } from './PhoneNumberField';

interface BranchesViewProps {
  refreshKey: number;
  gymName: string;
  gymCity: string;
  onOpenUpgrade: () => void;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
}

export function BranchesView({
  refreshKey,
  gymName,
  gymCity,
  onOpenUpgrade,
  onNotify,
}: BranchesViewProps) {
  const [limits, setLimits] = useState<GymPlanLimits | null>(null);
  const [branches, setBranches] = useState<EnterpriseBranch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create branch modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [branchName, setBranchName] = useState('');
  const [branchCity, setBranchCity] = useState(gymCity || '');
  const [branchPhone, setBranchPhone] = useState('');
  const [countryCode, setCountryCode] = useState('+91');
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Reset password modal state
  const [resetTarget, setResetTarget] = useState<EnterpriseBranch | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [newPasswordConfirm, setNewPasswordConfirm] = useState('');
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  // Enable / disable modal state
  const [toggleTarget, setToggleTarget] = useState<EnterpriseBranch | null>(null);
  const [toggling, setToggling] = useState(false);

  async function loadData() {
    setError(null);
    try {
      const nextLimits = await (gymService.getGymPlanLimits?.() ?? Promise.resolve(null));
      setLimits(nextLimits);

      const ent = resolveGymEntitlements(nextLimits);
      if (nextLimits && ent.multiBranch && !nextLimits.is_child_branch) {
        const list = await (gymService.listEnterpriseBranches?.() ?? Promise.resolve([]));
        setBranches(list);
      } else {
        setBranches([]);
      }
    } catch (err) {
      setError(err instanceof ServiceError ? err.message : 'Unable to load branch logins.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setLoading((prev) => prev && !limits);
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);

  const ent = resolveGymEntitlements(limits);
  const isChildBranch = Boolean(limits?.is_child_branch);
  const branchesLocked = Boolean(limits && (!ent.multiBranch || isChildBranch));

  const maxBranches = Math.max(limits?.max_branches ?? 1, 1);
  const currentBranches = 1 + branches.length;
  const remainingSlots = Math.max(maxBranches - currentBranches, 0);
  const branchLimitReached = currentBranches >= maxBranches;

  const activeBranchCount = useMemo(
    () => 1 + branches.filter((b) => b.account_status === 'active' && b.owner_active).length,
    [branches],
  );

  function openCreateModal() {
    setBranchName('');
    setBranchCity(gymCity || '');
    setBranchPhone('');
    setCountryCode('+91');
    setOwnerName('');
    setOwnerEmail('');
    setPassword('');
    setConfirmPassword('');
    setCreateError(null);
    setCreateOpen(true);
  }

  async function handleCreateBranch(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCreateError(null);

    if (branchName.trim().length < 2) {
      setCreateError('Enter branch name (at least 2 characters).');
      return;
    }
    const phoneCheck = normalizePhoneInput(branchPhone, countryCode);
    if (!phoneCheck.ok) {
      setCreateError(phoneCheck.error);
      return;
    }
    if (ownerName.trim().length < 2) {
      setCreateError('Enter branch login full name (at least 2 characters).');
      return;
    }
    const cleanEmail = ownerEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setCreateError('Enter a valid login email address.');
      return;
    }
    if (password.trim().length < 6) {
      setCreateError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setCreateError('Passwords do not match.');
      return;
    }

    setCreating(true);
    try {
      const created = await gymService.createEnterpriseBranch?.({
        branch_name: branchName.trim(),
        city: branchCity.trim() || 'India',
        phone: phoneCheck.digits10,
        phone_country_code: phoneCheck.countryCode,
        owner_name: ownerName.trim(),
        owner_email: cleanEmail,
        password,
      });
      if (created) {
        setBranches((prev) => [created, ...prev]);
        setLimits((prev) =>
          prev
            ? {
                ...prev,
                current_branches: (prev.current_branches ?? 1) + 1,
              }
            : prev,
        );
      }
      setCreateOpen(false);
      onNotify(
        'success',
        `Created branch "${branchName.trim()}" with login ${cleanEmail}. Share these credentials to sign in at /login.`,
      );
    } catch (err) {
      setCreateError(err instanceof ServiceError ? err.message : 'Unable to create branch login.');
    } finally {
      setCreating(false);
    }
  }

  async function handleResetPassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!resetTarget) return;
    setResetError(null);

    if (newPassword.trim().length < 6) {
      setResetError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== newPasswordConfirm) {
      setResetError('Passwords do not match.');
      return;
    }

    setResetting(true);
    try {
      await gymService.resetEnterpriseBranchPassword?.(resetTarget.gym_id, newPassword);
      const targetName = resetTarget.name;
      setResetTarget(null);
      setNewPassword('');
      setNewPasswordConfirm('');
      onNotify('success', `Password updated for branch "${targetName}".`);
    } catch (err) {
      setResetError(err instanceof ServiceError ? err.message : 'Unable to reset password.');
    } finally {
      setResetting(false);
    }
  }

  async function handleConfirmToggleStatus() {
    if (!toggleTarget) return;
    const currentlyActive = toggleTarget.account_status === 'active' && toggleTarget.owner_active;
    const nextActive = !currentlyActive;

    setToggling(true);
    try {
      await gymService.toggleEnterpriseBranchStatus?.(toggleTarget.gym_id, nextActive);
      setBranches((prev) =>
        prev.map((b) =>
          b.gym_id === toggleTarget.gym_id
            ? {
                ...b,
                account_status: nextActive ? 'active' : 'suspended',
                owner_active: nextActive,
              }
            : b,
        ),
      );
      onNotify(
        'success',
        nextActive
          ? `Branch "${toggleTarget.name}" enabled.`
          : `Branch "${toggleTarget.name}" disabled. Its login is now blocked.`,
      );
      setToggleTarget(null);
    } catch (err) {
      onNotify(
        'error',
        err instanceof ServiceError ? err.message : 'Unable to update branch status.',
      );
    } finally {
      setToggling(false);
    }
  }

  async function handleCopyEmail(email: string) {
    try {
      await navigator.clipboard.writeText(email);
      onNotify('info', `Copied ${email}`);
    } catch {
      onNotify('info', email);
    }
  }

  if (loading && !limits) {
    return <PageLoader label="Loading branches…" />;
  }

  if (branchesLocked) {
    return (
      <div>
        <div className="page-header">
          <div>
            <h1 className="page-title">Branch Logins</h1>
          </div>
        </div>
        <section className="card" style={{ padding: '2rem', textAlign: 'center' }}>
          <div style={{ display: 'inline-flex', color: 'var(--accent)', marginBlockEnd: '0.6rem' }} aria-hidden="true">
            <IconShield />
          </div>
          <h2 className="card-title" style={{ marginBlockEnd: '0.45rem' }}>
            {isChildBranch
              ? 'Managed by Enterprise HQ'
              : `Multi-Branch Logins are locked on ${limits?.plan_name ?? 'your current plan'}`}
          </h2>
          <p style={{ margin: '0 auto 1.15rem', maxInlineSize: '52ch', color: 'var(--text-secondary)' }}>
            {isChildBranch
              ? 'This workspace is a branch account. Sign in to the main Enterprise HQ account to create or manage additional branch logins.'
              : (
                <>
                  Upgrade to the <strong>Enterprise</strong> plan to create separate gym branch workspaces with their own login email &amp; password, isolated members, payments, and QR codes.
                </>
              )}
          </p>
          {!isChildBranch ? (
            <button type="button" className="btn btn-primary" onClick={onOpenUpgrade}>
              Upgrade to Enterprise →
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
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <h1 className="page-title" style={{ margin: 0 }}>
              Branch Logins
            </h1>
            <span className={`badge ${branchLimitReached ? 'badge-danger' : 'badge-info'}`}>
              {currentBranches} / {maxBranches} · {limits?.plan_name ?? 'Enterprise'}
            </span>
          </div>
          <p className="page-subtitle">
            Create separate login accounts for your other gym branches. Each branch gets its own
            isolated members, attendance, payments, plans, and QR code.
          </p>
        </div>
        <div className="header-actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={branchLimitReached}
            title={
              branchLimitReached
                ? `Branch limit reached (${currentBranches} / ${maxBranches} on Enterprise plan).`
                : undefined
            }
            onClick={openCreateModal}
          >
            <IconPlus />
            <span>{branchLimitReached ? 'Limit Reached' : 'Create Branch Login'}</span>
          </button>
        </div>
      </div>

      {error ? (
        <div className="alert alert-error" role="alert" style={{ marginBlockEnd: '1rem' }}>
          <span>{error}</span>
        </div>
      ) : null}

      <div className="kpi-grid" style={{ marginBlockEnd: '1rem' }}>
        <div className="kpi-card">
          <span className="kpi-label">Total Branches</span>
          <strong className="kpi-value tabular-nums">
            {currentBranches} / {maxBranches}
          </strong>
          <span className="kpi-sub">Includes HQ ({gymName})</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Active Logins</span>
          <strong className="kpi-value tabular-nums">{activeBranchCount}</strong>
          <span className="kpi-sub">Enabled &amp; ready to sign in</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Remaining Slots</span>
          <strong className="kpi-value tabular-nums">{remainingSlots}</strong>
          <span className="kpi-sub">Additional branch logins available</span>
        </div>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Branch</th>
                <th>Login Email</th>
                <th>Phone</th>
                <th>Members</th>
                <th>Status</th>
                <th className="num-col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {/* Main HQ Row */}
              <tr>
                <td data-label="Branch">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                    <IconBranches width="16" height="16" style={{ color: 'var(--accent)', flexShrink: 0 }} />
                    <div>
                      <strong>{gymName}</strong>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                        {gymCity} · Main HQ
                      </div>
                    </div>
                  </div>
                </td>
                <td data-label="Login Email">
                  <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                    Current signed-in account
                  </span>
                </td>
                <td data-label="Phone">—</td>
                <td data-label="Members" className="tabular-nums">
                  {limits?.current_members ?? 0}
                </td>
                <td data-label="Status">
                  <span className="badge badge-success">HQ Active</span>
                </td>
                <td data-label="Actions" className="num-col">
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Primary</span>
                </td>
              </tr>

              {branches.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '2rem 1rem', color: 'var(--text-secondary)' }}>
                    No extra branch logins created yet. Click <strong>+ Create Branch Login</strong> to add your first branch.
                  </td>
                </tr>
              ) : (
                branches.map((branch) => {
                  const isActive = branch.account_status === 'active' && branch.owner_active;
                  return (
                    <tr key={branch.gym_id}>
                      <td data-label="Branch">
                        <div>
                          <strong>{branch.name}</strong>
                          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                            {branch.city} · Created {formatIndiaDate(branch.created_at)}
                          </div>
                        </div>
                      </td>
                      <td data-label="Login Email">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                          <span className="mono" style={{ fontSize: '0.84rem' }}>
                            {branch.owner_email || '—'}
                          </span>
                          {branch.owner_email ? (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => void handleCopyEmail(branch.owner_email)}
                            >
                              Copy
                            </button>
                          ) : null}
                        </div>
                        {branch.owner_name ? (
                          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                            {branch.owner_name}
                          </div>
                        ) : null}
                      </td>
                      <td data-label="Phone" className="mono">
                        {formatPhoneDisplay(branch.phone, branch.phone_country_code)}
                      </td>
                      <td data-label="Members" className="tabular-nums">
                        {branch.member_count}
                      </td>
                      <td data-label="Status">
                        <span className={`badge ${isActive ? 'badge-success' : 'badge-danger'}`}>
                          {isActive ? 'Active' : 'Disabled'}
                        </span>
                      </td>
                      <td data-label="Actions" className="num-col">
                        <div style={{ display: 'inline-flex', gap: '0.35rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              setResetTarget(branch);
                              setNewPassword('');
                              setNewPasswordConfirm('');
                              setResetError(null);
                            }}
                          >
                            Reset Password
                          </button>
                          <button
                            type="button"
                            className={`btn btn-sm ${isActive ? 'btn-danger-outline' : 'btn-secondary'}`}
                            onClick={() => setToggleTarget(branch)}
                          >
                            {isActive ? 'Disable' : 'Enable'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Branch Modal */}
      <ModalDialog
        open={createOpen}
        title="Create Branch Login"
        onClose={() => {
          if (!creating) setCreateOpen(false);
        }}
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
            <button
              type="submit"
              form="create-branch-form"
              className="btn btn-primary"
              disabled={creating}
            >
              {creating ? 'Creating…' : 'Create Branch Login'}
            </button>
          </>
        }
      >
        <form id="create-branch-form" className="form-stack" onSubmit={(e) => void handleCreateBranch(e)}>
          {createError ? (
            <div className="alert alert-error" role="alert">
              <span>{createError}</span>
            </div>
          ) : null}

          <div className="form-row">
            <div className="field">
              <label htmlFor="br-name" className="field-label">Branch name *</label>
              <input
                id="br-name"
                type="text"
                className="field-input"
                placeholder="e.g. Deep Gym — Satellite Branch"
                value={branchName}
                onChange={(e) => setBranchName(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="br-city" className="field-label">City *</label>
              <input
                id="br-city"
                type="text"
                className="field-input"
                placeholder="e.g. Ahmedabad"
                value={branchCity}
                onChange={(e) => setBranchCity(e.target.value)}
                required
              />
            </div>
          </div>

          <PhoneNumberField
            idPrefix="br"
            label="Branch phone"
            countryCode={countryCode}
            phone={branchPhone}
            onCountryCodeChange={setCountryCode}
            onPhoneChange={setBranchPhone}
            required
          />

          <div className="form-row">
            <div className="field">
              <label htmlFor="br-owner-name" className="field-label">Branch login name *</label>
              <input
                id="br-owner-name"
                type="text"
                className="field-input"
                placeholder="e.g. Rahul Patel"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="br-owner-email" className="field-label">Login email *</label>
              <input
                id="br-owner-email"
                type="email"
                className="field-input"
                placeholder="satellite@yourgym.com"
                value={ownerEmail}
                onChange={(e) => setOwnerEmail(e.target.value)}
                autoComplete="off"
                required
              />
            </div>
          </div>

          <div className="form-row">
            <div className="field">
              <label htmlFor="br-pass" className="field-label">Password *</label>
              <PasswordInput
                id="br-pass"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                autoComplete="new-password"
                required
              />
            </div>
            <div className="field">
              <label htmlFor="br-pass-confirm" className="field-label">Confirm password *</label>
              <PasswordInput
                id="br-pass-confirm"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                autoComplete="new-password"
                required
              />
            </div>
          </div>

          <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
            This branch gets a completely separate gym workspace (starts with 0 default membership plans) and signs in at <code>/login</code> using the email and password above.
          </p>
        </form>
      </ModalDialog>

      {/* Reset Password Modal */}
      <ModalDialog
        open={Boolean(resetTarget)}
        title={`Reset Password — ${resetTarget?.name ?? ''}`}
        onClose={() => {
          if (!resetting) setResetTarget(null);
        }}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={resetting}
              onClick={() => setResetTarget(null)}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="reset-branch-pw-form"
              className="btn btn-primary"
              disabled={resetting}
            >
              {resetting ? 'Updating…' : 'Update Password'}
            </button>
          </>
        }
      >
        <form id="reset-branch-pw-form" className="form-stack" onSubmit={(e) => void handleResetPassword(e)}>
          {resetError ? (
            <div className="alert alert-error" role="alert">
              <span>{resetError}</span>
            </div>
          ) : null}
          <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
            Set a new login password for <strong className="mono">{resetTarget?.owner_email}</strong>.
          </p>
          <div className="form-row">
            <div className="field">
              <label htmlFor="br-new-pass" className="field-label">New password *</label>
              <PasswordInput
                id="br-new-pass"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                autoComplete="new-password"
                required
              />
            </div>
            <div className="field">
              <label htmlFor="br-new-pass-confirm" className="field-label">Confirm password *</label>
              <PasswordInput
                id="br-new-pass-confirm"
                value={newPasswordConfirm}
                onChange={(e) => setNewPasswordConfirm(e.target.value)}
                placeholder="Re-enter password"
                autoComplete="new-password"
                required
              />
            </div>
          </div>
        </form>
      </ModalDialog>

      {/* Enable / Disable Confirm Modal */}
      <ModalDialog
        open={Boolean(toggleTarget)}
        title={
          toggleTarget && toggleTarget.account_status === 'active' && toggleTarget.owner_active
            ? `Disable ${toggleTarget.name}?`
            : `Enable ${toggleTarget?.name ?? ''}?`
        }
        onClose={() => {
          if (!toggling) setToggleTarget(null);
        }}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={toggling}
              onClick={() => setToggleTarget(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={toggling}
              onClick={() => void handleConfirmToggleStatus()}
            >
              {toggling
                ? 'Saving…'
                : toggleTarget && toggleTarget.account_status === 'active' && toggleTarget.owner_active
                  ? 'Disable Branch'
                  : 'Enable Branch'}
            </button>
          </>
        }
      >
        <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
          {toggleTarget && toggleTarget.account_status === 'active' && toggleTarget.owner_active ? (
            <>
              Disabling <strong>{toggleTarget.name}</strong> will immediately block login for{' '}
              <span className="mono">{toggleTarget.owner_email}</span>. Branch members and data remain safely preserved.
            </>
          ) : (
            <>
              Enabling <strong>{toggleTarget?.name}</strong> will restore sign-in access for{' '}
              <span className="mono">{toggleTarget?.owner_email}</span>.
            </>
          )}
        </p>
      </ModalDialog>
    </div>
  );
}
