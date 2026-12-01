/**
 * Indian mobile phone validation & presentation helpers.
 */

export function normalizeIndiaPhone(rawInput: string): { ok: true; digits10: string } | { ok: false; error: string } {
  const digitsOnly = rawInput.replace(/\D/g, '');
  let normalized = digitsOnly;

  if (normalized.length === 12 && normalized.startsWith('91')) {
    normalized = normalized.slice(2);
  } else if (normalized.length === 11 && normalized.startsWith('0')) {
    normalized = normalized.slice(1);
  }

  if (!/^[6-9]\d{9}$/.test(normalized)) {
    return {
      ok: false,
      error: 'Enter a valid 10-digit Indian mobile number starting with 6–9.',
    };
  }

  return { ok: true, digits10: normalized };
}

export function formatIndiaPhone(digitsOrRaw: string): string {
  const parsed = normalizeIndiaPhone(digitsOrRaw);
  if (!parsed.ok) {
    return digitsOrRaw;
  }
  const d = parsed.digits10;
  return `+91 ${d.slice(0, 5)} ${d.slice(5)}`;
}
