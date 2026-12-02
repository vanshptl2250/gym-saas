import type { MemberAccountStatus, ValidityBadge } from '../types/domain';

/**
 * Returns a member's effective account status: an expired membership
 * automatically makes the account inactive until a new plan is assigned/renewed.
 */
export function resolveEffectiveMemberStatus(
  rawStatus: MemberAccountStatus,
  validity: ValidityBadge,
): MemberAccountStatus {
  if (validity === 'expired') {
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
