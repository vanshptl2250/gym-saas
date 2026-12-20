import { useMemo, useState, type FormEvent } from 'react';
import { formatIndiaDate } from '../../lib/date';
import { formatPlatformLabel } from '../../lib/platformAnalytics';
import { superAdminService } from '../../services/superAdminService';
import type { PlatformAdminProfile, PlatformAdminRole, PlatformGymUser } from '../../types/platform';
import { IconPlus, IconSearch } from '../Icons';
import { ModalDialog } from '../ModalDialog';
import { PasswordInput } from '../PasswordInput';

interface UsersSectionProps {
  currentAdminId: string;
  isSuperAdmin: boolean;
  platformAdmins: PlatformAdminProfile[];
  gymUsers: PlatformGymUser[];
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
  onMutated: () => void;
}

interface UnifiedUserRow {
  kind: 'platform_admin' | 'gym_user';
  auth_user_id: string;
  full_name: string;
  email: string;
  role: string;
  workspace: string;
  active: boolean;
  created_at: string;
}

export function UsersSection({
  currentAdminId,
  isSuperAdmin,
  platformAdmins,
  gymUsers,
  onNotify,
  onMutated,
}: UsersSectionProps) {
  const [search, setSearch] = useState('');
  const [segment, setSegment] = useState<'all' | 'admins' | 'owners' | 'gym_staff'>('all');

  const [addAdminOpen, setAddAdminOpen] = useState(false);
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminRole, setAdminRole] = useState<PlatformAdminRole>('platform_staff');
  const [adminPass, setAdminPass] = useState('');
  const [addingAdmin, setAddingAdmin] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const [editing, setEditing] = useState<UnifiedUserRow | null>(null);
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState('');
  const [editActive, setEditActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const [resetTarget, setResetTarget] = useState<UnifiedUserRow | null>(null);
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [resetting, setResetting] = useState(false);
  const [resetErr, setResetErr] = useState<string | null>(null);

  const allRows = useMemo<UnifiedUserRow[]>(() => {
    const adminRows: UnifiedUserRow[] = platformAdmins.map((a) => ({
      kind: 'platform_admin',
      auth_user_id: a.auth_user_id,
      full_name: a.full_name,
      email: a.email,
      role: a.role,
      workspace: 'GYM OS Platform',
      active: a.active,
      created_at: a.created_at,
    }));
    const gymRows: UnifiedUserRow[] = gymUsers.map((u) => ({
      kind: 'gym_user',
      auth_user_id: u.auth_user_id,
      full_name: u.full_name,
      email: u.email,
      role: u.role,
      workspace: u.gym_name,
      active: u.active,
      created_at: u.created_at,
    }));
    return [...adminRows, ...gymRows];
  }, [platformAdmins, gymUsers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allRows.filter((row) => {
      if (segment === 'admins' && row.kind !== 'platform_admin') return false;
      if (segment === 'owners' && !(row.kind === 'gym_user' && row.role === 'owner')) return false;
      if (segment === 'gym_staff' && row.kind !== 'gym_user') return false;
      if (q) {
        const hay = `${row.full_name} ${row.email} ${row.role} ${row.workspace}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allRows, search, segment]);

  async function handleAddAdmin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setAddError(null);
    if (adminName.trim().length < 2) {
      setAddError('Enter administrator full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail.trim())) {
      setAddError('Enter a valid email address.');
      return;
    }
    setAddingAdmin(true);
    try {
      await superAdminService.promotePlatformAdmin({
        email: adminEmail.trim(),
        fullName: adminName.trim(),
        role: adminRole,
        password: adminPass.trim() ? adminPass : undefined,
      });
      setAddAdminOpen(false);
      setAdminName('');
      setAdminEmail('');
      setAdminPass('');
      onNotify('success', `Assigned ${adminRole} access to ${adminEmail.trim()}.`);
      onMutated();
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'Unable to add administrator.');
    } finally {
      setAddingAdmin(false);
    }
  }

  async function handleSaveEdit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editing) return;
    setEditError(null);
    if (editName.trim().length < 2) {
      setEditError('Enter a full name (minimum 2 characters).');
      return;
    }
    setSaving(true);
    try {
      await superAdminService.manageUser({
        kind: editing.kind,
        authUserId: editing.auth_user_id,
        fullName: editName.trim(),
        role: editRole,
        active: editActive,
      });
      setEditing(null);
      onNotify('success', `Updated ${editName.trim()}.`);
      onMutated();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to save user.');
    } finally {
      setSaving(false);
    }
  }

  async function handleResetSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!resetTarget) return;
    setResetErr(null);
    if (newPass.trim().length < 6) {
      setResetErr('Password must be at least 6 characters.');
      return;
    }
    if (newPass !== confirmPass) {
      setResetErr('Passwords do not match.');
      return;
    }
    setResetting(true);
    try {
      await superAdminService.resetUserPassword(resetTarget.auth_user_id, newPass);
      onNotify('success', `Updated password for ${resetTarget.email}.`);
      setResetTarget(null);
      setNewPass('');
      setConfirmPass('');
      onMutated();
    } catch (err) {
      setResetErr(err instanceof Error ? err.message : 'Unable to reset user password.');
    } finally {
      setResetting(false);
    }
  }

  return (
    <div className="sa-stack">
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
                placeholder="Search users, emails, gyms…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className="pill-row" role="group" aria-label="User segment">
              {(
                [
                  { id: 'all', label: 'All Users' },
                  { id: 'admins', label: 'Platform Admins' },
                  { id: 'owners', label: 'Gym Owners' },
                  { id: 'gym_staff', label: 'Gym Staff' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  className="filter-pill"
                  aria-pressed={segment === tab.id}
                  onClick={() => setSegment(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </form>
        </search>

        {isSuperAdmin ? (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setAddError(null);
              setAddAdminOpen(true);
            }}
          >
            <IconPlus /> <span>Add Administrator</span>
          </button>
        ) : null}
      </div>

      <div className="table-wrapper" tabIndex={0} role="region" aria-label="Platform and gym users">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Email</th>
              <th scope="col">Role</th>
              <th scope="col">Workspace</th>
              <th scope="col">Status</th>
              <th scope="col">Joined</th>
              <th scope="col" className="num-col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '1.5rem' }}>
                  No users found.
                </td>
              </tr>
            ) : (
              filtered.map((row) => {
                const isSelf = row.auth_user_id === currentAdminId;
                return (
                  <tr key={`${row.kind}-${row.auth_user_id}`}>
                    <th scope="row">
                      {row.full_name} {isSelf ? <span className="lp-pill-blue">You</span> : null}
                    </th>
                    <td data-label="Email" className="staff-email-cell">{row.email}</td>
                    <td data-label="Role">
                      <span className={`badge ${row.kind === 'platform_admin' ? 'badge-info' : 'badge-neutral'}`}>
                        {formatPlatformLabel(row.role)}
                      </span>
                    </td>
                    <td data-label="Workspace">{row.workspace}</td>
                    <td data-label="Status">
                      <span className={`badge ${row.active ? 'badge-success' : 'badge-danger'}`}>
                        {row.active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td data-label="Joined">{formatIndiaDate(row.created_at.slice(0, 10))}</td>
                    <td data-label="Actions" className="num-col">
                      {isSuperAdmin && !isSelf ? (
                        <div className="staff-actions-row">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              setEditing(row);
                              setEditName(row.full_name);
                              setEditRole(row.role);
                              setEditActive(row.active);
                              setEditError(null);
                            }}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              setResetTarget(row);
                              setNewPass('');
                              setConfirmPass('');
                              setResetErr(null);
                            }}
                          >
                            Reset Pass
                          </button>
                        </div>
                      ) : (
                        <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                          {isSelf ? 'Current Admin' : 'Read only'}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Add Platform Admin Modal */}
      <ModalDialog
        open={addAdminOpen}
        title="Add Platform Administrator"
        wide
        onClose={() => !addingAdmin && setAddAdminOpen(false)}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={addingAdmin}
              onClick={() => setAddAdminOpen(false)}
            >
              Cancel
            </button>
            <button type="submit" form="sa-add-admin" className="btn btn-primary" disabled={addingAdmin}>
              {addingAdmin ? 'Saving…' : 'Assign Admin'}
            </button>
          </>
        }
      >
        <form id="sa-add-admin" className="form-stack" onSubmit={handleAddAdmin} noValidate>
          {addError ? (
            <div className="alert alert-error" role="alert">
              <span>{addError}</span>
            </div>
          ) : null}

          <div className="form-row">
            <div className="field">
              <label htmlFor="pa-name" className="field-label">Full name *</label>
              <input
                id="pa-name"
                type="text"
                className="field-input"
                required
                value={adminName}
                onChange={(e) => setAdminName(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="pa-role" className="field-label">Role *</label>
              <select
                id="pa-role"
                className="field-select"
                value={adminRole}
                onChange={(e) => setAdminRole(e.target.value as PlatformAdminRole)}
              >
                <option value="platform_staff">Platform Staff</option>
                <option value="super_admin">Super Admin</option>
              </select>
            </div>
          </div>

          <div className="field">
            <label htmlFor="pa-email" className="field-label">Email *</label>
            <input
              id="pa-email"
              type="email"
              className="field-input"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
              value={adminEmail}
              onChange={(e) => setAdminEmail(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="pa-pass" className="field-label">Password (optional if user exists)</label>
            <PasswordInput
              id="pa-pass"
              autoComplete="new-password"
              placeholder="Min 6 characters for new login"
              value={adminPass}
              onChange={(e) => setAdminPass(e.target.value)}
            />
          </div>
        </form>
      </ModalDialog>

      {/* Edit User Modal */}
      <ModalDialog
        open={Boolean(editing)}
        title={editing ? `Edit User — ${editing.full_name}` : 'Edit User'}
        onClose={() => !saving && setEditing(null)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setEditing(null)}>
              Cancel
            </button>
            <button type="submit" form="sa-edit-user" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving…' : 'Save Changes'}
            </button>
          </>
        }
      >
        <form id="sa-edit-user" className="form-stack" onSubmit={handleSaveEdit} noValidate>
          {editError ? (
            <div className="alert alert-error" role="alert">
              <span>{editError}</span>
            </div>
          ) : null}
          <div className="field">
            <label htmlFor="eu-name" className="field-label">Full name *</label>
            <input
              id="eu-name"
              type="text"
              className="field-input"
              required
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="eu-role" className="field-label">Role *</label>
            <select
              id="eu-role"
              className="field-select"
              value={editRole}
              onChange={(e) => setEditRole(e.target.value)}
            >
              {editing?.kind === 'platform_admin' ? (
                <>
                  <option value="super_admin">Super Admin</option>
                  <option value="platform_staff">Platform Staff</option>
                </>
              ) : (
                <>
                  <option value="owner">Gym Owner</option>
                  <option value="manager">Branch Manager</option>
                  <option value="receptionist">Receptionist</option>
                  <option value="trainer">Floor Trainer</option>
                </>
              )}
            </select>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <input
              type="checkbox"
              checked={editActive}
              onChange={(e) => setEditActive(e.target.checked)}
            />
            <span>Account Active</span>
          </label>
        </form>
      </ModalDialog>

      {/* Direct Access Password Reset */}
      <ModalDialog
        open={Boolean(resetTarget)}
        title={resetTarget ? `Reset Access — ${resetTarget.full_name}` : 'Reset Password'}
        wide
        onClose={() => !resetting && setResetTarget(null)}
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
            <button type="submit" form="sa-reset-pass" className="btn btn-primary" disabled={resetting}>
              {resetting ? 'Updating…' : 'Set New Password'}
            </button>
          </>
        }
      >
        <form id="sa-reset-pass" className="form-stack" onSubmit={handleResetSubmit} noValidate>
          {resetErr ? (
            <div className="alert alert-error" role="alert">
              <span>{resetErr}</span>
            </div>
          ) : null}
          <div className="form-row">
            <div className="field">
              <label htmlFor="sr-p1" className="field-label">New password *</label>
              <PasswordInput
                id="sr-p1"
                autoFocus
                autoComplete="new-password"
                placeholder="Min 6 characters"
                value={newPass}
                onChange={(e) => setNewPass(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="sr-p2" className="field-label">Confirm password *</label>
              <PasswordInput
                id="sr-p2"
                autoComplete="new-password"
                placeholder="Re-enter password"
                value={confirmPass}
                onChange={(e) => setConfirmPass(e.target.value)}
              />
            </div>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
