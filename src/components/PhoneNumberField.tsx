import { COUNTRY_PHONE_OPTIONS } from '../lib/phone';

interface PhoneNumberFieldProps {
  idPrefix: string;
  label: string;
  required?: boolean;
  countryCode: string;
  phone: string;
  disabled?: boolean;
  error?: string | null;
  hint?: string;
  onCountryCodeChange: (nextCode: string) => void;
  onPhoneChange: (nextPhone: string) => void;
  onPhoneBlur?: () => void;
}

export function PhoneNumberField({
  idPrefix,
  label,
  required = false,
  countryCode,
  phone,
  disabled = false,
  error = null,
  hint,
  onCountryCodeChange,
  onPhoneChange,
  onPhoneBlur,
}: PhoneNumberFieldProps) {
  const countryId = `${idPrefix}-country`;
  const phoneId = `${idPrefix}-phone`;
  const hintId = `${idPrefix}-phone-hint`;
  const errorId = `${idPrefix}-phone-error`;

  const hasCurrentCode = COUNTRY_PHONE_OPTIONS.some((c) => c.dial === countryCode);
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ');

  return (
    <div className="field">
      <label htmlFor={phoneId} className="field-label">
        {label} {required ? <span aria-hidden="true">*</span> : null}
      </label>
      <div className={`phone-control${error ? ' is-invalid' : ''}${disabled ? ' is-disabled' : ''}`}>
        <label htmlFor={countryId} className="visually-hidden">
          Country code for {label}
        </label>
        <select
          id={countryId}
          name="phone_country_code"
          className="phone-country-select"
          disabled={disabled}
          value={countryCode}
          onChange={(e) => onCountryCodeChange(e.target.value)}
        >
          {!hasCurrentCode && countryCode ? (
            <option value={countryCode}>{countryCode}</option>
          ) : null}
          {COUNTRY_PHONE_OPTIONS.map((c) => (
            <option key={c.code} value={c.dial}>
              {c.code} ({c.dial})
            </option>
          ))}
        </select>
        <input
          id={phoneId}
          name="phone"
          type="tel"
          autoComplete="tel-national"
          inputMode="numeric"
          maxLength={14}
          placeholder="10-digit number"
          className="phone-number-input"
          required={required}
          disabled={disabled}
          value={phone}
          onChange={(e) => onPhoneChange(e.target.value)}
          onBlur={onPhoneBlur}
          aria-invalid={error ? 'true' : 'false'}
          aria-describedby={describedBy || undefined}
        />
      </div>
      {hint && !error ? (
        <span id={hintId} className="field-hint">
          {hint}
        </span>
      ) : null}
      {error ? (
        <div id={errorId} className="field-error">
          {error}
        </div>
      ) : null}
    </div>
  );
}
