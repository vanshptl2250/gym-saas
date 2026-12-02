import { useEffect, useId, useState, type FormEvent } from 'react';
import { getTodayIstIso, isValidIsoDate } from '../lib/date';
import { normalizeIndiaPhone } from '../lib/phone';
import { gymService, ServiceError } from '../services/serviceManager';
import type { Member } from '../types/domain';
import { CopyButton } from './CopyButton';
import { ModalDialog } from './ModalDialog';

interface MemberFormDialogProps {
  open: boolean;
  editingMember?: Member | null;
  onClose: () => void;
  onSaved: (member: Member, wasEdit: boolean) => void;
  onAssignPlanNow?: (member: Member) => void;
  onViewProfile?: (member: Member) => void;
}

export function MemberFormDialog({
  open,
  editingMember,
  onClose,
  onSaved,
  onAssignPlanNow,
  onViewProfile,
}: MemberFormDialogProps) {
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [dob, setDob] = useState('');
  const [joinedAt, setJoinedAt] = useState(getTodayIstIso());
  const [status, setStatus] = useState<'active' | 'inactive'>('inactive');
  const [notes, setNotes] = useState('');
  const [createdMember, setCreatedMember] = useState<Member | null>(null);

  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const nameErrorId = useId();
  const phoneErrorId = useId();
  const emailErrorId = useId();
  const joinedErrorId = useId();
  const createdCodeId = useId();

  useEffect(() => {
    if (!open) return;
    setCreatedMember(null);
    if (editingMember) {
      setFullName(editingMember.full_name);
      setPhone(editingMember.phone);
      setEmail(editingMember.email ?? '');
      setDob(editingMember.date_of_birth ?? '');
      setJoinedAt(editingMember.joined_at);
      setStatus(editingMember.status);
      setNotes(editingMember.notes);
    } else {
      setFullName('');
      setPhone('');
      setEmail('');
      setDob('');
      setJoinedAt(getTodayIstIso());
      // Newly registered accounts always start as inactive until a membership plan is assigned
      setStatus('inactive');
      setNotes('');
    }
    setTouched({});
    setSubmitError(null);
  }, [open, editingMember]);

  const nameError =
    touched.fullName && fullName.trim().length < 2
      ? 'Error: Enter full name (minimum 2 characters).'
      : null;

  const phoneCheck = normalizeIndiaPhone(phone);
  const phoneError = touched.phone && !phoneCheck.ok ? `Error: ${phoneCheck.error}` : null;

  const emailTrimmed = email.trim();
  const emailError =
    touched.email && emailTrimmed && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed)
      ? 'Error: Enter a valid email address or leave blank.'
      : null;

  const joinedError =
    touched.joinedAt && !isValidIsoDate(joinedAt) ? 'Error: Choose a valid joining date.' : null;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setTouched({ fullName: true, phone: true, email: true, joinedAt: true });
    setSubmitError(null);

    if (fullName.trim().length < 2) {
      document.getElementById('mf-name')?.focus();
      return;
    }
    if (!phoneCheck.ok) {
      document.getElementById('mf-phone')?.focus();
      return;
    }
    if (emailTrimmed && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed)) {
      document.getElementById('mf-email')?.focus();
      return;
    }
    if (!isValidIsoDate(joinedAt)) {
      document.getElementById('mf-joined')?.focus();
      return;
    }

    setSaving(true);
    try {
      const payload = {
        full_name: fullName,
        phone,
        email: emailTrimmed || undefined,
        date_of_birth: dob || undefined,
        joined_at: joinedAt,
        notes,
        status: editingMember ? status : ('inactive' as const),
      };
      const wasEdit = Boolean(editingMember);
      const result = editingMember
        ? await gymService.updateMember(editingMember.id, payload)
        : await gymService.createMember(payload);
      if (!wasEdit) {
        setCreatedMember(result);
      }
      onSaved(result, wasEdit);
    } catch (err) {
      setSubmitError(err instanceof ServiceError ? err.message : 'Unable to save member.');
    } finally {
      setSaving(false);
    }
  }

  const dialogTitle = createdMember
    ? `Member Created — ID ${createdMember.member_code}`
    : editingMember
      ? `Edit ${editingMember.full_name}`
      : 'Add New Member';

  return (
    <ModalDialog open={open} title={dialogTitle} onClose={onClose} wide>
      {createdMember ? (
        <div className="form-stack">
          <div className="alert alert-success" role="status">
            <span>
              <strong>{createdMember.full_name}</strong> was added as an{' '}
              <strong>Inactive</strong> account.
            </span>
          </div>

          <div className="created-id-spotlight">
            <div className="created-id-label">Assigned Member Attendance ID</div>
            <div className="created-id-row">
              <span id={createdCodeId} className="created-id-value mono">
                {createdMember.member_code}
              </span>
              <CopyButton
                targetId={createdCodeId}
                label={`Copy Member ID ${createdMember.member_code}`}
                compactLabel="Copy ID"
              />
            </div>
            <p className="created-id-hint">
              Share ID <strong className="mono">{createdMember.member_code}</strong> with{' '}
              {createdMember.full_name} for Reception QR self check-in.
            </p>
          </div>

          <div className="alert alert-info">
            <span>
              <strong>Assign a membership plan now?</strong> This account stays{' '}
              <strong>Inactive</strong> (cannot check in) until an active plan is assigned. Click{' '}
              <strong>Assign Plan Now</strong> to switch directly to plan assignment and activate
              the account.
            </span>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.625rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                if (onViewProfile) {
                  onViewProfile(createdMember);
                } else {
                  onClose();
                }
              }}
            >
              Skip &amp; View Profile (Inactive)
            </button>
            <button
              type="button"
              className="btn btn-primary"
              autoFocus
              onClick={() => {
                if (onAssignPlanNow) {
                  onAssignPlanNow(createdMember);
                } else {
                  onClose();
                }
              }}
            >
              Assign Plan Now →
            </button>
          </div>
        </div>
      ) : (
        <form className="form-stack" onSubmit={handleSubmit} noValidate>
          {editingMember ? (
            <div className="alert alert-info">
              <span>
                <strong>Member Attendance ID:</strong>{' '}
                <span className="mono">{editingMember.member_code}</span> — Member uses this ID at
                the reception QR code to mark daily attendance.
              </span>
            </div>
          ) : (
            <div className="alert alert-info">
              <span>
                <strong>Inactive until plan assigned:</strong> Saving assigns the next sequential{' '}
                <strong>Member Attendance ID</strong> (e.g. <span className="mono">1</span>,{' '}
                <span className="mono">2</span>), displays it immediately, and prompts you to{' '}
                <strong>Assign Plan Now</strong>.
              </span>
            </div>
          )}

          {submitError ? (
            <div className="alert alert-error" role="alert">
              <span>{submitError}</span>
            </div>
          ) : null}

          <div className="form-row">
            <div className="field">
              <label htmlFor="mf-name" className="field-label">
                Full name <span aria-hidden="true">*</span>
              </label>
              <input
                id="mf-name"
                name="full_name"
                type="text"
                className="field-input"
                required
                autoFocus
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                onBlur={() => setTouched((t) => ({ ...t, fullName: true }))}
                aria-invalid={nameError ? 'true' : 'false'}
                aria-describedby={nameError ? nameErrorId : undefined}
              />
              {nameError ? (
                <div id={nameErrorId} className="field-error">
                  {nameError}
                </div>
              ) : null}
            </div>

            <div className="field">
              <label htmlFor="mf-phone" className="field-label">
                Mobile number (India) <span aria-hidden="true">*</span>
              </label>
              <span id="mf-phone-hint" className="field-hint">
                10-digit mobile number (e.g. 9880123456)
              </span>
              <input
                id="mf-phone"
                name="phone"
                type="tel"
                inputMode="tel"
                className="field-input"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                onBlur={() => setTouched((t) => ({ ...t, phone: true }))}
                aria-invalid={phoneError ? 'true' : 'false'}
                aria-describedby={phoneError ? `mf-phone-hint ${phoneErrorId}` : 'mf-phone-hint'}
              />
              {phoneError ? (
                <div id={phoneErrorId} className="field-error">
                  {phoneError}
                </div>
              ) : null}
            </div>
          </div>

          <div className="form-row">
            <div className="field">
              <label htmlFor="mf-email" className="field-label">
                Email (optional)
              </label>
              <input
                id="mf-email"
                name="email"
                type="email"
                className="field-input"
                spellCheck={false}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onBlur={() => setTouched((t) => ({ ...t, email: true }))}
                aria-invalid={emailError ? 'true' : 'false'}
                aria-describedby={emailError ? emailErrorId : undefined}
              />
              {emailError ? (
                <div id={emailErrorId} className="field-error">
                  {emailError}
                </div>
              ) : null}
            </div>

            <div className="field">
              <label htmlFor="mf-joined" className="field-label">
                Joined date <span aria-hidden="true">*</span>
              </label>
              <input
                id="mf-joined"
                name="joined_at"
                type="date"
                className="field-input"
                required
                value={joinedAt}
                onChange={(e) => setJoinedAt(e.target.value)}
                onBlur={() => setTouched((t) => ({ ...t, joinedAt: true }))}
                aria-invalid={joinedError ? 'true' : 'false'}
                aria-describedby={joinedError ? joinedErrorId : undefined}
              />
              {joinedError ? (
                <div id={joinedErrorId} className="field-error">
                  {joinedError}
                </div>
              ) : null}
            </div>
          </div>

          <div className="form-row">
            <div className="field">
              <label htmlFor="mf-dob" className="field-label">
                Date of birth (optional)
              </label>
              <input
                id="mf-dob"
                name="date_of_birth"
                type="date"
                className="field-input"
                value={dob}
                onChange={(e) => setDob(e.target.value)}
              />
            </div>

            {editingMember ? (
              <fieldset className="radio-group">
                <legend>Account status</legend>
                <label className="radio-option">
                  <input
                    type="radio"
                    name="member_status"
                    value="active"
                    checked={status === 'active'}
                    onChange={() => setStatus('active')}
                  />
                  <span>Active</span>
                </label>
                <label className="radio-option">
                  <input
                    type="radio"
                    name="member_status"
                    value="inactive"
                    checked={status === 'inactive'}
                    onChange={() => setStatus('inactive')}
                  />
                  <span>Inactive</span>
                </label>
              </fieldset>
            ) : (
              <div className="field">
                <span className="field-label">Initial account status</span>
                <div
                  className="field-input"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    background: 'var(--bg-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <strong>Inactive</strong>
                  <span style={{ fontSize: '0.78rem' }}>Activates on plan assignment</span>
                </div>
              </div>
            )}
          </div>

          <div className="field">
            <label htmlFor="mf-notes" className="field-label">
              Reception notes (optional)
            </label>
            <textarea
              id="mf-notes"
              name="notes"
              className="field-textarea"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.625rem' }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving…' : editingMember ? 'Save Member Changes' : 'Create Member & Show ID'}
            </button>
          </div>
        </form>
      )}
    </ModalDialog>
  );
}
