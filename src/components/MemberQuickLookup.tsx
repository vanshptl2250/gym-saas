import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { formatInrFromPaise } from '../lib/money';
import { formatPhoneDisplay } from '../lib/phone';
import type { MemberSummary } from '../types/domain';
import { ValidityStatusBadge } from './Badges';
import { IconSearch } from './Icons';

interface MemberQuickLookupProps {
  members: MemberSummary[];
  label: string;
  placeholder: string;
  actionLabel: string;
  busy?: boolean;
  compact?: boolean;
  showFinancials?: boolean;
  showPhone?: boolean;
  onSelectMember: (member: MemberSummary) => void;
  enableGlobalShortcut?: boolean;
}

export function MemberQuickLookup({
  members,
  label,
  placeholder,
  actionLabel,
  busy = false,
  compact = false,
  showFinancials = true,
  showPhone = true,
  onSelectMember,
  enableGlobalShortcut = false,
}: MemberQuickLookupProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const shellRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const listboxId = useId();

  useEffect(() => {
    if (!enableGlobalShortcut) return;
    const handleGlobalKey = (e: KeyboardEvent) => {
      if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !isTypingTarget(e.target))) {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, [enableGlobalShortcut]);

  useEffect(() => {
    const handleOutside = (e: PointerEvent) => {
      if (shellRef.current && !shellRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, []);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? members.filter((m) =>
          `${m.full_name} ${m.member_code} ${m.phone}`.toLowerCase().includes(q),
        )
      : members;
    return list.slice(0, 7);
  }, [members, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  function triggerSelect(member: MemberSummary) {
    setOpen(false);
    setQuery('');
    onSelectMember(member);
  }

  return (
    <div ref={shellRef} className="lookup-shell">
      <label htmlFor={inputId} className={compact ? 'visually-hidden' : 'field-label'}>
        {label}
      </label>
      <div className="lookup-input-wrap">
        <span className="lookup-search-icon" aria-hidden="true">
          <IconSearch />
        </span>
        <input
          ref={inputRef}
          id={inputId}
          type="search"
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="list"
          className="field-input"
          style={{
            paddingInlineStart: '2.45rem',
            paddingInlineEnd: enableGlobalShortcut ? '4.4rem' : undefined,
            minBlockSize: compact ? '40px' : '46px',
            fontSize: compact ? '0.9rem' : undefined,
          }}
          placeholder={placeholder}
          spellCheck={false}
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (!open && (e.key === 'ArrowDown' || e.key === 'Enter')) {
              setOpen(true);
              return;
            }
            if (e.key === 'Escape') {
              setOpen(false);
              return;
            }
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActiveIndex((i) => Math.min(i + 1, Math.max(0, matches.length - 1)));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActiveIndex((i) => Math.max(0, i - 1));
            } else if (e.key === 'Enter' && open && matches[activeIndex]) {
              e.preventDefault();
              triggerSelect(matches[activeIndex]);
            }
          }}
        />
        {enableGlobalShortcut && !query ? (
          <kbd className="lookup-kbd" aria-hidden="true">
            Ctrl K
          </kbd>
        ) : null}
      </div>

      {open ? (
        <div id={listboxId} role="listbox" aria-label={label} className="lookup-results">
          {matches.length === 0 ? (
            <div style={{ padding: '0.75rem', fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
              {members.length === 0
                ? 'No members added yet.'
                : 'No member matches that name, ID, or phone.'}
            </div>
          ) : (
            matches.map((m, idx) => (
              <button
                key={m.id}
                type="button"
                role="option"
                aria-selected={idx === activeIndex}
                data-active={idx === activeIndex ? 'true' : 'false'}
                className="lookup-item"
                disabled={busy}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => triggerSelect(m)}
              >
                <div style={{ minInlineSize: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: '0.9rem' }} className="truncate-line">
                    {m.full_name}{' '}
                    <span className="mono" style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                      {m.member_code}
                    </span>
                  </div>
                  {(showPhone || (showFinancials && m.outstanding_dues_paise > 0)) ? (
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                      {showPhone ? formatPhoneDisplay(m.phone, m.phone_country_code) : null}
                      {showFinancials && m.outstanding_dues_paise > 0
                        ? `${showPhone ? ' • ' : ''}Due ${formatInrFromPaise(m.outstanding_dues_paise)}`
                        : ''}
                    </div>
                  ) : null}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
                  <ValidityStatusBadge validity={m.validity} daysRemaining={m.days_remaining} />
                  <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--accent-text)' }}>
                    {actionLabel}
                  </span>
                </div>
              </button>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    target.isContentEditable
  );
}
