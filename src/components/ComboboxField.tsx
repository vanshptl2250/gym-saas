import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { IconCheck } from './Icons';

interface ComboboxFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (nextValue: string) => void;
  options: readonly string[];
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  allowCustomValue?: boolean;
  allowClear?: boolean;
  hint?: string;
  emptyText?: string;
  maxVisibleOptions?: number;
  error?: string | null;
}

export function ComboboxField({
  id,
  label,
  value,
  onChange,
  options,
  placeholder,
  disabled = false,
  required = false,
  allowCustomValue = false,
  allowClear = true,
  hint,
  emptyText = 'No matching options found',
  maxVisibleOptions = 60,
  error = null,
}: ComboboxFieldProps) {
  const generatedId = useId();
  const listboxId = `${id}-listbox-${generatedId}`;
  const hintId = `${id}-hint-${generatedId}`;
  const errorId = `${id}-error-${generatedId}`;

  const [query, setQuery] = useState(value);
  const [open, setOpen] = useState(false);
  const [hasTypedFilter, setHasTypedFilter] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const shellRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const lastEmittedRef = useRef<string | null>(null);

  function emitChange(nextValue: string) {
    lastEmittedRef.current = nextValue;
    onChange(nextValue);
  }

  useEffect(() => {
    if (value === lastEmittedRef.current) {
      lastEmittedRef.current = null;
      return;
    }
    lastEmittedRef.current = null;
    setQuery(value);
    setHasTypedFilter(false);
  }, [value]);

  const filteredOptions = useMemo(() => {
    const needle = hasTypedFilter ? query.trim().toLowerCase() : '';
    if (!needle) {
      return options.slice(0, maxVisibleOptions);
    }
    const startsWith: string[] = [];
    const contains: string[] = [];
    for (const option of options) {
      const lower = option.toLowerCase();
      if (lower.startsWith(needle)) {
        startsWith.push(option);
      } else if (lower.includes(needle)) {
        contains.push(option);
      }
    }
    return [...startsWith, ...contains].slice(0, maxVisibleOptions);
  }, [options, query, hasTypedFilter, maxVisibleOptions]);

  useEffect(() => {
    if (activeIndex >= filteredOptions.length) {
      setActiveIndex(0);
    }
  }, [filteredOptions.length, activeIndex]);

  useEffect(() => {
    if (!open) return;
    optionRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [open, activeIndex]);

  function openMenu() {
    if (disabled) return;
    setHasTypedFilter(false);
    const currentIndex = options.findIndex(
      (opt) => opt.toLowerCase() === value.trim().toLowerCase(),
    );
    setActiveIndex(currentIndex >= 0 && currentIndex < maxVisibleOptions ? currentIndex : 0);
    setOpen(true);
  }

  function selectOption(option: string) {
    setQuery(option);
    setHasTypedFilter(false);
    setOpen(false);
    if (option !== value) {
      emitChange(option);
    }
  }

  function handleBlur(e: React.FocusEvent<HTMLDivElement>) {
    if (shellRef.current?.contains(e.relatedTarget as Node | null)) {
      return;
    }
    setOpen(false);
    setHasTypedFilter(false);

    const trimmed = query.trim();
    if (!allowCustomValue) {
      if (!trimmed && allowClear) {
        setQuery('');
        if (value !== '') {
          emitChange('');
        }
        return;
      }
      const exactMatch = options.find((opt) => opt.toLowerCase() === trimmed.toLowerCase());
      if (exactMatch) {
        setQuery(exactMatch);
        if (exactMatch !== value) {
          emitChange(exactMatch);
        }
      } else {
        setQuery(value);
      }
      return;
    }

    if (!trimmed) {
      setQuery('');
      if (value !== '') {
        emitChange('');
      }
      return;
    }
    const exactMatch = options.find((opt) => opt.toLowerCase() === trimmed.toLowerCase());
    if (exactMatch) {
      setQuery(exactMatch);
      if (exactMatch !== value) {
        emitChange(exactMatch);
      }
    } else if (trimmed !== value) {
      setQuery(trimmed);
      emitChange(trimmed);
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (disabled) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        openMenu();
        return;
      }
      if (filteredOptions.length > 0) {
        setActiveIndex((prev) => (prev + 1) % filteredOptions.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        openMenu();
        return;
      }
      if (filteredOptions.length > 0) {
        setActiveIndex((prev) => (prev - 1 + filteredOptions.length) % filteredOptions.length);
      }
    } else if (e.key === 'Enter' && open && filteredOptions.length > 0) {
      const candidate = filteredOptions[activeIndex];
      if (candidate) {
        e.preventDefault();
        selectOption(candidate);
      }
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      setHasTypedFilter(false);
      setQuery(value);
    }
  }

  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ');
  const activeOptionId =
    open && filteredOptions[activeIndex] ? `${id}-option-${activeIndex}-${generatedId}` : undefined;

  return (
    <div className="field">
      <label htmlFor={id} className="field-label">
        {label}
        {required ? ' *' : ''}
      </label>
      {hint ? (
        <span id={hintId} className="field-hint">
          {hint}
        </span>
      ) : null}
      <div ref={shellRef} className="combobox-shell" onBlur={handleBlur}>
        <div className={`combobox-control ${open ? 'is-open' : ''}`}>
          <input
            ref={inputRef}
            id={id}
            name={`cb-${id}`}
            type="text"
            role="combobox"
            className="field-input combobox-input"
            aria-autocomplete="list"
            aria-expanded={open}
            aria-controls={listboxId}
            aria-activedescendant={activeOptionId}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy || undefined}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            disabled={disabled}
            placeholder={placeholder}
            value={query}
            onFocus={() => {
              if (!open) openMenu();
            }}
            onClick={() => {
              if (!open) openMenu();
            }}
            onChange={(e) => {
              const next = e.target.value;
              setQuery(next);
              setHasTypedFilter(true);
              setActiveIndex(0);
              setOpen(true);
              if (allowCustomValue) {
                emitChange(next);
              } else if (next.trim() === '' && allowClear && value !== '') {
                emitChange('');
              }
            }}
            onKeyDown={handleKeyDown}
          />
          <div className="combobox-actions">
            {!disabled && allowClear && query.trim() ? (
              <button
                type="button"
                className="combobox-icon-btn"
                aria-label={`Clear ${label}`}
                title={`Clear ${label}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setQuery('');
                  setHasTypedFilter(false);
                  if (value !== '') {
                    emitChange('');
                  }
                  setActiveIndex(0);
                  setOpen(true);
                  inputRef.current?.focus();
                }}
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              </button>
            ) : null}
            <button
              type="button"
              className="combobox-icon-btn"
              tabIndex={-1}
              aria-label={`Toggle ${label} options`}
              disabled={disabled}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                if (disabled) return;
                if (open) {
                  setOpen(false);
                  setHasTypedFilter(false);
                } else {
                  openMenu();
                  inputRef.current?.focus();
                }
              }}
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                style={{
                  transform: open ? 'rotate(180deg)' : 'rotate(0deg)',
                  transition: 'transform 140ms ease',
                }}
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
          </div>
        </div>

        {open && !disabled ? (
          <div id={listboxId} role="listbox" aria-label={label} className="lookup-results combobox-results">
            {filteredOptions.length === 0 ? (
              <div className="combobox-empty">{emptyText}</div>
            ) : (
              filteredOptions.map((option, idx) => {
                const isSelected = option.toLowerCase() === value.trim().toLowerCase();
                return (
                  <button
                    key={option}
                    ref={(el) => {
                      optionRefs.current[idx] = el;
                    }}
                    id={`${id}-option-${idx}-${generatedId}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className="lookup-item combobox-option"
                    data-active={idx === activeIndex}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => selectOption(option)}
                  >
                    <span>{option}</span>
                    {isSelected ? <IconCheck className="combobox-check-icon" /> : null}
                  </button>
                );
              })
            )}
          </div>
        ) : null}
      </div>
      {error ? (
        <span id={errorId} className="field-error">
          {error}
        </span>
      ) : null}
    </div>
  );
}
