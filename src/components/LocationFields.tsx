import { useMemo } from 'react';
import {
  DEFAULT_COUNTRY_NAME,
  getCitiesForState,
  getCountryNames,
  getStatesForCountry,
} from '../lib/locations';
import { ComboboxField } from './ComboboxField';

interface LocationFieldsProps {
  idPrefix: string;
  country: string;
  state: string;
  city: string;
  disabled?: boolean;
  onChange: (next: { country: string; state: string; city: string }) => void;
}

export function LocationFields({
  idPrefix,
  country,
  state,
  city,
  disabled = false,
  onChange,
}: LocationFieldsProps) {
  const effectiveCountry = country || DEFAULT_COUNTRY_NAME;

  const countryOptions = useMemo(() => getCountryNames(), []);
  const stateOptions = useMemo(() => getStatesForCountry(effectiveCountry), [effectiveCountry]);
  const cityOptions = useMemo(
    () => getCitiesForState(effectiveCountry, state),
    [effectiveCountry, state],
  );

  return (
    <div className="location-stack">
      <ComboboxField
        id={`${idPrefix}-country`}
        label="Country"
        value={effectiveCountry}
        options={countryOptions}
        placeholder="Select country"
        disabled={disabled}
        allowCustomValue={false}
        allowClear={false}
        onChange={(nextCountry) => {
          onChange({
            country: nextCountry || DEFAULT_COUNTRY_NAME,
            state: '',
            city: '',
          });
        }}
      />
      <div className="form-row">
        <ComboboxField
          id={`${idPrefix}-state`}
          label="State / region"
          value={state}
          options={stateOptions}
          placeholder={stateOptions.length > 0 ? 'Search state...' : 'Select country first'}
          disabled={disabled || !effectiveCountry}
          allowCustomValue={false}
          allowClear={true}
          emptyText="No matching state found"
          onChange={(nextState) => {
            if (nextState !== state) {
              onChange({
                country: effectiveCountry,
                state: nextState,
                city: '',
              });
            }
          }}
        />
        <ComboboxField
          id={`${idPrefix}-city`}
          label="City / locality"
          value={city}
          options={cityOptions}
          placeholder={state ? 'Search or type city...' : 'Select state first'}
          disabled={disabled || (!state && !city)}
          allowCustomValue={true}
          allowClear={true}
          emptyText="Keep typing to enter your local city or town"
          onChange={(nextCity) => {
            onChange({
              country: effectiveCountry,
              state,
              city: nextCity,
            });
          }}
        />
      </div>
    </div>
  );
}
