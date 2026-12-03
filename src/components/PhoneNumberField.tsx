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
  hint = '10-digit number',
  onCountryCodeChange,
  onPhoneChange,
  onPhoneBlur,
}: PhoneNumberFieldProps) {
  const countryId = `${idPrefix}-country`;
  const phoneId = `${idPrefix}-phone`;
  const hintId = `${idPrefix}-phone-hint`;
  const errorId = `${idPrefix}-phone-error`;

  const hasCurrentCode = COUNTRY_PHONE_OPTIONS.some((c) => c.dial === countryCode);

  return (
    <div className="field">
      <label htmlFor={phoneId} className="field-label">
        {label} {required ? <span aria-hidden="true">*</span> : null}
      </label>
      {hint ? (
        <span id={hintId} className="field-hint">
          {hint}
        </span>
      ) : null}
      <div className="phone-input-group">
        <label htmlFor={countryId} className="visually-hidden">
          Country code for {label}
        </label>
        <select
          id={countryId}
          name="phone_country_code"
          className="field-select phone-country-select"
          disabled={disabled}
          value={countryCode}
          onChange={(e) => onCountryCodeChange(e.target.value)}
        >
          {!hasCurrentCode && countryCode ? (
            <option value={countryCode}>{countryCode}</option>
          ) : null}
          {COUNTRY_PHONE_OPTIONS.map((c) => (
            <option key={c.code} value={c.dial}>
              {c.label}
            </option>
          ))}
        </select>
        <input
          id={phoneId}
          name="phone"
          type="tel"
          inputMode="numeric"
          maxLength={14}
          placeholder="10-digit number"
          className="field-input"
          required={required}
          disabled={disabled}
          value={phone}
          onChange={(e) => onPhoneChange(e.target.value)}
          onBlur={onPhoneBlur}
          aria-invalid={error ? 'true' : 'false'}
          aria-describedby={
            error ? `${hint ? `${hintId} ` : ''}${errorId}` : hint ? hintId : undefined
          }
        />
      </div>
      {error ? (
        <div id={errorId} className="field-error">
          {error}
        </div>
      ) : null}
    </div>
  );
}
