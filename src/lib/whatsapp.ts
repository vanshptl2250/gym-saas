import { formatIndiaDate } from './date';
import { formatInrFromPaise } from './money';
import type { ValidityBadge } from '../types/domain';

export function formatWhatsAppDigits(
  phone: string,
  countryCode?: string | null,
): string {
  const rawDigits = phone.replace(/\D/g, '');
  if (!rawDigits) return '';
  if (rawDigits.length > 10) {
    return rawDigits;
  }
  const ccDigits = (countryCode || '+91').replace(/\D/g, '') || '91';
  return `${ccDigits}${rawDigits}`;
}

export function buildWhatsAppUrl(phoneDigits: string, text: string): string {
  const clean = phoneDigits.replace(/\D/g, '');
  return `https://wa.me/${clean}?text=${encodeURIComponent(text)}`;
}

export function buildMembershipReminderMessage(params: {
  memberName: string;
  gymName: string;
  planName?: string | null;
  validity: ValidityBadge;
  daysRemaining: number | null;
  endDate?: string | null;
  duesPaise?: number;
}): string {
  const gymLabel = params.gymName.trim() || 'our gym';
  const planLabel = params.planName ? `*${params.planName}*` : 'your gym';
  const endStr = params.endDate ? formatIndiaDate(params.endDate) : null;
  const duesLine =
    params.duesPaise && params.duesPaise > 0
      ? `\nPending dues: *${formatInrFromPaise(params.duesPaise)}*`
      : '';

  if (params.validity === 'expired') {
    return (
      `Hi ${params.memberName},\n\n` +
      `Hope you are doing well! Your ${planLabel} membership at *${gymLabel}* ended` +
      `${endStr ? ` on ${endStr}` : ''}.` +
      `${duesLine}\n\n` +
      `We would love to have you back on the floor — whenever you're ready, feel free to visit or message us at reception and we'll be happy to assist with your renewal. Thank you for training with us!`
    );
  }

  if (params.validity === 'expiring_soon') {
    const daysText =
      params.daysRemaining === 0
        ? 'today'
        : params.daysRemaining === 1
          ? 'in 1 day'
          : `in ${params.daysRemaining ?? 'a few'} days`;
    return (
      `Hi ${params.memberName},\n\n` +
      `Hope your workouts are going great! Just a gentle heads-up from *${gymLabel}* — your ${planLabel} membership is coming up for renewal ${daysText}` +
      `${endStr ? ` (${endStr})` : ''}.` +
      `${duesLine}\n\n` +
      `Whenever you're at the gym, feel free to drop by reception to renew at your convenience. Thank you for being part of our community!`
    );
  }

  return (
    `Hi ${params.memberName},\n\n` +
    `Greetings from *${gymLabel}*! Your ${planLabel} membership is active` +
    `${endStr ? ` until ${endStr}` : ''}.` +
    `${duesLine}\n\n` +
    `Thank you for training with us — see you at the gym!`
  );
}

export function openWhatsAppChat(
  phone: string,
  countryCode: string | null | undefined,
  message: string,
): boolean {
  const digits = formatWhatsAppDigits(phone, countryCode);
  if (!digits) return false;
  const url = buildWhatsAppUrl(digits, message);
  window.open(url, '_blank', 'noopener,noreferrer');
  return true;
}
