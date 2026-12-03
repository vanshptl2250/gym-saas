import { useEffect, useId, useState, type FormEvent } from 'react';
import { getTodayIstIso, isValidIsoDate } from '../lib/date';
import { DEFAULT_COUNTRY_CODE, normalizePhoneInput, sanitizeCountryCode } from '../lib/phone';
import { gymService, ServiceError } from '../services/serviceManager';
import type { Member } from '../types/domain';
import { CopyButton } from './CopyButton';
import { ModalDialog } from './ModalDialog';
import { PhoneNumberField } from './PhoneNumberField';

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
  const [countryCode, setCountryCode] = useState(DEFAULT_COUNTRY_CODE);
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [dob, setDob] = useState('');
  const [joinedAt, setJoinedAt] = useState(getTodayIstIso());
  const [status, setStatus] = useState<'active' | 'inactive'>('inactive');
  const [notes, setNotes] = useState('');
  const [createdMember, setCreatedMember] = useState<Member | null>(null);

  const [dirty, setDirty] = useState<Record<string, boolean>>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const formId = useId();
  const nameErrorId = useId();
  const emailErrorId = useId();
  const joinedErrorId = useId();
  const createdCodeId = useId();

  useEffect(() => {
    if (!open) return;
    setCreatedMember(null);
    if (editingMember) {
      setFullName(editingMember.full_name);
      setCountryCode(sanitizeCountryCode(editingMember.phone_country_code));
      setPhone(editingMember.phone);
      setEmail(editingMember.email ?? '');
      setDob(editingMember.date_of_birth ?? '');
      setJoinedAt(editingMember.joined_at);
      setStatus(editingMember.status);
      setNotes(editingMember.notes);
    } else {
      setFullName('');
      setCountryCode(DEFAULT_COUNTRY_CODE);
      setPhone('');
      setEmail('');
      setDob('');
      setJoinedAt(getTodayIstIso());
      // Newly registered accounts always start inactive until a membership plan is assigned
      setStatus('inactive');
      setNotes('');
    }
    setDirty({});
    setTouched({});
    setSubmitError(null);
  }, [open, editingMember]);

  const nameError =
    touched.fullName && fullName.trim().length < 2
      ? 'Error: Enter full name (minimum 2 characters).'
      : null;

  const phoneCheck = normalizePhoneInput(phone, countryCode);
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
    setDirty({ fullName: true, phone: true, email: true, joinedAt: true });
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
        phone: phoneCheck.digits10,
        phone_country_code: phoneCheck.countryCode,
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

  const modalFooter = createdMember ? (
    <>
      <button
        type="button"
        className={onAssignPlanNow ? 'btn btn-secondary' : 'btn btn-primary'}
        autoFocus={!onAssignPlanNow}
        onClick={() => {
          if (onViewProfile) {
            onViewProfile(createdMember);
          } else {
            onClose();
          }
        }}
      >
        {onAssignPlanNow ? 'Skip & View Profile' : 'View Profile →'}
      </button>
      {onAssignPlanNow ? (
        <button
          type="button"
          className="btn btn-primary"
          autoFocus
          onClick={() => onAssignPlanNow(createdMember)}
        >
          Assign Plan Now →
        </button>
      ) : null}
    </>
  ) : (
    <>
      <button type="button" className="btn btn-secondary" disabled={saving} onClick={onClose}>
        Cancel
      </button>
      <button type="submit" form={formId} className="btn btn-primary" disabled={saving}>
        {saving ? 'Saving…' : editingMember ? 'Save Changes' : 'Create Member'}
      </button>
    </>
  );

  return (
    <ModalDialog open={open} title={dialogTitle} onClose={onClose} wide footer={modalFooter}>
      {createdMember ? (
        <div className="form-stack">
          <div className="alert alert-success" role="status">
            <span>
              <strong>{createdMember.full_name}</strong> added as an <strong>Inactive</strong>{' '}
              account.
            </span>
          </div>

          <div className="created-id-spotlight">
            <div className="created-id-label">Member Attendance ID</div>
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
              Share ID <strong className="mono">{createdMember.member_code}</strong> for reception
              QR check-in.
            </p>
          </div>

          {onAssignPlanNow ? (
            <div className="alert alert-info">
              <span>
                <strong>Assign a plan now?</strong> Click <strong>Assign Plan Now</strong> to
                activate this account for attendance.
              </span>
            </div>
          ) : null}
        </div>
      ) : (
        <form id={formId} className="form-stack member-modal-form" onSubmit={handleSubmit} noValidate>
          {editingMember ? (
            <div className="member-id-pill">
              <span className="member-id-pill-label">Attendance ID</span>
              <span className="mono member-id-pill-code">{editingMember.member_code}</span>
            </div>
          ) : null}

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
                autoComplete="name"
                enterKeyHint="next"
                placeholder="e.g. Aarav Sharma"
                className="field-input"
                required
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  setDirty((d) => ({ ...d, fullName: true }));
                }}
                onBlur={() => {
                  if (dirty.fullName) {
                    setTouched((t) => ({ ...t, fullName: true }));
                  }
                }}
                aria-invalid={nameError ? 'true' : 'false'}
                aria-describedby={nameError ? nameErrorId : undefined}
              />
              {nameError ? (
                <div id={nameErrorId} className="field-error">
                  {nameError}
                </div>
              ) : null}
            </div>

            <PhoneNumberField
              idPrefix="mf"
              label="Phone number"
              required
              countryCode={countryCode}
              phone={phone}
              error={phoneError}
              onCountryCodeChange={setCountryCode}
              onPhoneChange={(next) => {
                setPhone(next);
                setDirty((d) => ({ ...d, phone: true }));
              }}
              onPhoneBlur={() => {
                if (dirty.phone) {
                  setTouched((t) => ({ ...t, phone: true }));
                }
              }}
            />
          </div>

          <div className="form-row">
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
                onChange={(e) => {
                  setJoinedAt(e.target.value);
                  setDirty((d) => ({ ...d, joinedAt: true }));
                }}
                onBlur={() => {
                  if (dirty.joinedAt) {
                    setTouched((t) => ({ ...t, joinedAt: true }));
                  }
                }}
                aria-invalid={joinedError ? 'true' : 'false'}
                aria-describedby={joinedError ? joinedErrorId : undefined}
              />
              {joinedError ? (
                <div id={joinedErrorId} className="field-error">
                  {joinedError}
                </div>
              ) : null}
            </div>

            <div className="field">
              <label htmlFor="mf-dob" className="field-label">
                Date of birth <span className="field-optional">Optional</span>
              </label>
              <input
                id="mf-dob"
                name="date_of_birth"
                type="date"
                autoComplete="bday"
                className="field-input"
                value={dob}
                onChange={(e) => setDob(e.target.value)}
              />
            </div>
          </div>

          {editingMember ? (
            <div className="form-row">
              <div className="field">
                <label htmlFor="mf-email" className="field-label">
                  Email <span className="field-optional">Optional</span>
                </label>
                <input
                  id="mf-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="next"
                  placeholder="member@example.com"
                  className="field-input"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setDirty((d) => ({ ...d, email: true }));
                  }}
                  onBlur={() => {
                    if (dirty.email) {
                      setTouched((t) => ({ ...t, email: true }));
                    }
                  }}
                  aria-invalid={emailError ? 'true' : 'false'}
                  aria-describedby={emailError ? emailErrorId : undefined}
                />
                {emailError ? (
                  <div id={emailErrorId} className="field-error">
                    {emailError}
                  </div>
                ) : null}
              </div>

              <fieldset className="member-status-fieldset">
                <legend className="field-label">Account status</legend>
                <div className="radio-group member-status-group">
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
                </div>
              </fieldset>
            </div>
          ) : (
            <div className="field">
              <label htmlFor="mf-email" className="field-label">
                Email <span className="field-optional">Optional</span>
              </label>
              <input
                id="mf-email"
                name="email"
                type="email"
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="next"
                placeholder="member@example.com"
                className="field-input"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setDirty((d) => ({ ...d, email: true }));
                }}
                onBlur={() => {
                  if (dirty.email) {
                    setTouched((t) => ({ ...t, email: true }));
                  }
                }}
                aria-invalid={emailError ? 'true' : 'false'}
                aria-describedby={emailError ? emailErrorId : undefined}
              />
              {emailError ? (
                <div id={emailErrorId} className="field-error">
                  {emailError}
                </div>
              ) : null}
            </div>
          )}

          <div className="field">
            <label htmlFor="mf-notes" className="field-label">
              Notes <span className="field-optional">Optional</span>
            </label>
            <textarea
              id="mf-notes"
              name="notes"
              rows={2}
              placeholder="Batch timing, fitness goal, or health notes"
              className="field-textarea member-notes-textarea"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </form>
      )}
    </ModalDialog>
  );
}
