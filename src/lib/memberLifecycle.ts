import type { MemberAccountStatus, ValidityBadge } from '../types/domain';

/**
 * Returns a member's effective account status: accounts without a current or upcoming plan
 * ('none' or 'expired') remain inactive until an active/upcoming plan is assigned or renewed.
 */
export function resolveEffectiveMemberStatus(
  rawStatus: MemberAccountStatus,
  validity: ValidityBadge,
): MemberAccountStatus {
  if (validity === 'expired' || validity === 'none') {
    return 'inactive';
  }
  return rawStatus;
}

/**
 * Matches user-entered reception QR check-in IDs flexibly (e.g. "1", "#1", or legacy "IV-1001" / "1001").
 */
export function matchesMemberAttendanceId(memberCode: string, enteredId: string): boolean {
  const cleanEntered = enteredId.trim().replace(/\s+/g, '').toUpperCase();
  if (!cleanEntered) return false;
  const upperCode = memberCode.trim().toUpperCase();
  const numericEntered = cleanEntered.startsWith('#') ? cleanEntered.slice(1) : cleanEntered;
  return (
    upperCode === cleanEntered ||
    (/^\d+$/.test(numericEntered) &&
      (upperCode === numericEntered || upperCode === `IV-${numericEntered}`)) ||
    (/^IV-\d+$/.test(cleanEntered) && upperCode === cleanEntered.slice(3))
  );
}
