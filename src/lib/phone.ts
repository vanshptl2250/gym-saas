/**
 * Country-aware 10-digit phone number validation and formatting helpers.
 * Only enforces exact 10-digit length so members/gyms from any country can use valid 10-digit numbers.
 */

export interface CountryPhoneOption {
  code: string;
  dial: string;
  label: string;
}

export const DEFAULT_COUNTRY_CODE = '+91';

export const COUNTRY_PHONE_OPTIONS: readonly CountryPhoneOption[] = [
  { code: 'IN', dial: '+91', label: 'India (+91)' },
  { code: 'US', dial: '+1', label: 'USA / Canada (+1)' },
  { code: 'GB', dial: '+44', label: 'UK (+44)' },
  { code: 'AE', dial: '+971', label: 'UAE (+971)' },
  { code: 'AU', dial: '+61', label: 'Australia (+61)' },
  { code: 'SG', dial: '+65', label: 'Singapore (+65)' },
  { code: 'SA', dial: '+966', label: 'Saudi Arabia (+966)' },
  { code: 'DE', dial: '+49', label: 'Germany (+49)' },
  { code: 'FR', dial: '+33', label: 'France (+33)' },
  { code: 'JP', dial: '+81', label: 'Japan (+81)' },
];

export function sanitizeCountryCode(rawCode?: string | null): string {
  const trimmed = rawCode?.trim() ?? '';
  if (/^\+\d{1,4}$/.test(trimmed)) {
    return trimmed;
  }
  return DEFAULT_COUNTRY_CODE;
}

export function normalizePhoneInput(
  rawInput: string,
  countryCode: string = DEFAULT_COUNTRY_CODE,
): { ok: true; digits10: string; countryCode: string } | { ok: false; error: string } {
  const safeCountry = sanitizeCountryCode(countryCode);
  const dialDigits = safeCountry.slice(1);
  let normalized = rawInput.replace(/\D/g, '');

  if (
    dialDigits &&
    normalized.length === dialDigits.length + 10 &&
    normalized.startsWith(dialDigits)
  ) {
    normalized = normalized.slice(dialDigits.length);
  } else if (normalized.length === 11 && normalized.startsWith('0')) {
    normalized = normalized.slice(1);
  }

  if (!/^\d{10}$/.test(normalized)) {
    return {
      ok: false,
      error: 'Enter a valid 10-digit phone number.',
    };
  }

  return { ok: true, digits10: normalized, countryCode: safeCountry };
}

export function formatPhoneDisplay(
  digitsOrRaw: string,
  countryCode: string = DEFAULT_COUNTRY_CODE,
): string {
  const safeCountry = sanitizeCountryCode(countryCode);
  const parsed = normalizePhoneInput(digitsOrRaw, safeCountry);
  if (!parsed.ok) {
    return digitsOrRaw;
  }
  const d = parsed.digits10;
  return `${parsed.countryCode} ${d.slice(0, 5)} ${d.slice(5)}`;
}
