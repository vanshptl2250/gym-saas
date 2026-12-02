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
 * Matches user-entered reception QR check-in IDs flexibly (e.g. "IV-1001", "iv-1001", or "1001").
 */
export function matchesMemberAttendanceId(memberCode: string, enteredId: string): boolean {
  const cleanEntered = enteredId.trim().replace(/\s+/g, '').toUpperCase();
  if (!cleanEntered) return false;
  const upperCode = memberCode.trim().toUpperCase();
  return upperCode === cleanEntered || (/^\d+$/.test(cleanEntered) && upperCode === `IV-${cleanEntered}`);
}
