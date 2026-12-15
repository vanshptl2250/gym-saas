import { useEffect, useMemo, useState } from 'react';
import {
  buildMembershipReminderMessage,
  openWhatsAppChat,
} from '../lib/whatsapp';
import { formatPhoneDisplay } from '../lib/phone';
import type { MemberSummary } from '../types/domain';
import { ValidityStatusBadge } from './Badges';
import { IconCheck, IconWhatsApp } from './Icons';
import { ModalDialog } from './ModalDialog';

interface WhatsAppBroadcastDialogProps {
  open: boolean;
  gymId: string;
  gymName: string;
  members: MemberSummary[];
  initialTab?: 'group' | 'expiry';
  onClose: () => void;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
}

type BroadcastTemplate = 'expiry' | 'offer' | 'timing' | 'custom';
type AudienceFilter = 'expiring_expired' | 'expired' | 'expiring_soon' | 'dues' | 'all';

export function WhatsAppBroadcastDialog({
  open,
  gymId,
  gymName,
  members,
  initialTab = 'group',
  onClose,
  onNotify,
}: WhatsAppBroadcastDialogProps) {
  const groupStorageKey = `gymos:wa_group_link:${gymId}`;
  const [tab, setTab] = useState<'group' | 'expiry'>(initialTab);
  const [groupLink, setGroupLink] = useState('');
  const [template, setTemplate] = useState<BroadcastTemplate>('expiry');
  const [broadcastText, setBroadcastText] = useState('');
  const [audience, setAudience] = useState<AudienceFilter>('expiring_expired');
  const [sentIds, setSentIds] = useState<Record<string, boolean>>({});
  const [copiedGroupMsg, setCopiedGroupMsg] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setCopiedGroupMsg(false);
    try {
      const saved = window.localStorage.getItem(groupStorageKey);
      if (saved) setGroupLink(saved);
    } catch {
      // Ignore storage errors
    }
  }, [open, initialTab, groupStorageKey]);

  useEffect(() => {
    const label = gymName.trim() || 'our gym';
    if (template === 'expiry') {
      setBroadcastText(
        `Hello everyone at *${label}*! 👋\n\n` +
          `Hope your workouts are going great. Just a gentle reminder — if your membership is coming up for renewal soon, feel free to check in with our reception team whenever it's convenient for you.\n\n` +
          `Thank you for being a valued part of our fitness family!`,
      );
    } else if (template === 'offer') {
      setBroadcastText(
        `🔥 *${label} — Special Renewal Offer*\n\n` +
          `Renew your quarterly or annual membership this week and enjoy uninterrupted access! Visit reception for details.`,
      );
    } else if (template === 'timing') {
      setBroadcastText(
        `⏰ *${label} — Schedule Update*\n\n` +
          `Please note our updated gym floor hours. Reach out at reception if you have any questions!`,
      );
    }
  }, [template, gymName]);

  const queueMembers = useMemo(() => {
    return members.filter((m) => {
      if (audience === 'expired') return m.validity === 'expired';
      if (audience === 'expiring_soon') return m.validity === 'expiring_soon';
      if (audience === 'dues') return m.outstanding_dues_paise > 0;
      if (audience === 'expiring_expired') {
        return m.validity === 'expired' || m.validity === 'expiring_soon';
      }
      return true;
    });
  }, [members, audience]);

  function handleSaveGroupLink(next: string) {
    setGroupLink(next);
    try {
      window.localStorage.setItem(groupStorageKey, next.trim());
    } catch {
      // Ignore storage errors
    }
  }

  async function handleCopyAndOpenGroup() {
    const text = broadcastText.trim();
    if (!text) {
      onNotify('error', 'Enter a broadcast message first.');
      return;
    }

    try {
      await navigator.clipboard.writeText(text);
      setCopiedGroupMsg(true);
    } catch {
      onNotify('info', 'Could not auto-copy; please copy the message manually.');
    }

    const trimmedLink = groupLink.trim();
    if (trimmedLink) {
      const normalizedUrl = /^https?:\/\//i.test(trimmedLink)
        ? trimmedLink
        : `https://${trimmedLink}`;
      window.open(normalizedUrl, '_blank', 'noopener,noreferrer');
      onNotify('success', 'Message copied! Paste (Ctrl+V) it into your WhatsApp group.');
    } else {
      onNotify('success', 'Message copied! Paste it into your WhatsApp group.');
    }
  }

  async function handleCopyPhones() {
    const phones = queueMembers
      .map((m) => formatPhoneDisplay(m.phone, m.phone_country_code))
      .filter(Boolean);
    if (phones.length === 0) {
      onNotify('info', 'No member phone numbers in this filter.');
      return;
    }
    try {
      await navigator.clipboard.writeText(phones.join(', '));
      onNotify('success', `Copied ${phones.length} phone number(s) to clipboard.`);
    } catch {
      onNotify('error', 'Unable to copy phone numbers.');
    }
  }

  function handleSendIndividual(m: MemberSummary) {
    const msg = buildMembershipReminderMessage({
      memberName: m.full_name,
      gymName,
      planName: m.latest_membership?.plan_name_snapshot,
      validity: m.validity,
      daysRemaining: m.days_remaining,
      endDate: m.latest_membership?.end_date,
      duesPaise: m.outstanding_dues_paise,
    });
    const ok = openWhatsAppChat(m.phone, m.phone_country_code, msg);
    if (!ok) {
      onNotify('error', `Invalid phone number for ${m.full_name}.`);
      return;
    }
    setSentIds((prev) => ({ ...prev, [m.id]: true }));
  }

  return (
    <ModalDialog
      open={open}
      title="WhatsApp Group & Expiry Broadcast"
      wide
      onClose={onClose}
      footer={
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Close
        </button>
      }
    >
      <div className="form-stack">
        <div className="pill-row" role="tablist" aria-label="WhatsApp broadcast modes">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'group'}
            className="filter-pill"
            aria-pressed={tab === 'group'}
            onClick={() => setTab('group')}
          >
            WhatsApp Group Broadcast
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'expiry'}
            className="filter-pill"
            aria-pressed={tab === 'expiry'}
            onClick={() => setTab('expiry')}
          >
            Individual Expiry Reminders ({members.filter((m) => m.validity === 'expired' || m.validity === 'expiring_soon').length})
          </button>
        </div>

        {tab === 'group' ? (
          <div className="form-stack">
            <div className="field">
              <label htmlFor="wa-group-link" className="field-label">
                WhatsApp Group Invite Link (saved for {gymName})
              </label>
              <input
                id="wa-group-link"
                type="url"
                className="field-input"
                placeholder="https://chat.whatsapp.com/..."
                value={groupLink}
                onChange={(e) => handleSaveGroupLink(e.target.value)}
              />
              <span className="field-hint">
                Open your WhatsApp Group → Group Info → Invite via link → Copy link, and paste it here once.
              </span>
            </div>

            <div className="field">
              <span className="field-label">Message template</span>
              <div className="pill-row">
                <button
                  type="button"
                  className="filter-pill filter-pill-sm"
                  aria-pressed={template === 'expiry'}
                  onClick={() => setTemplate('expiry')}
                >
                  Membership Expiry
                </button>
                <button
                  type="button"
                  className="filter-pill filter-pill-sm"
                  aria-pressed={template === 'offer'}
                  onClick={() => setTemplate('offer')}
                >
                  Renewal Offer
                </button>
                <button
                  type="button"
                  className="filter-pill filter-pill-sm"
                  aria-pressed={template === 'timing'}
                  onClick={() => setTemplate('timing')}
                >
                  Timing / Holiday
                </button>
                <button
                  type="button"
                  className="filter-pill filter-pill-sm"
                  aria-pressed={template === 'custom'}
                  onClick={() => setTemplate('custom')}
                >
                  Custom
                </button>
              </div>
            </div>

            <div className="field">
              <label htmlFor="wa-broadcast-msg" className="field-label">
                Broadcast message
              </label>
              <textarea
                id="wa-broadcast-msg"
                className="field-textarea"
                rows={4}
                value={broadcastText}
                onChange={(e) => {
                  setTemplate('custom');
                  setBroadcastText(e.target.value);
                  setCopiedGroupMsg(false);
                }}
              />
            </div>

            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handleCopyAndOpenGroup()}
              >
                <IconWhatsApp />
                <span>
                  {groupLink.trim()
                    ? 'Copy Message & Open WhatsApp Group'
                    : 'Copy Broadcast Message'}
                </span>
              </button>
              {copiedGroupMsg ? (
                <span className="badge badge-success">
                  <IconCheck /> Copied! Ready to paste
                </span>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="form-stack">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '0.6rem',
                flexWrap: 'wrap',
              }}
            >
              <div className="pill-row">
                <button
                  type="button"
                  className="filter-pill filter-pill-sm"
                  aria-pressed={audience === 'expiring_expired'}
                  onClick={() => setAudience('expiring_expired')}
                >
                  Expiring &amp; Expired
                </button>
                <button
                  type="button"
                  className="filter-pill filter-pill-sm"
                  aria-pressed={audience === 'expired'}
                  onClick={() => setAudience('expired')}
                >
                  Expired Only
                </button>
                <button
                  type="button"
                  className="filter-pill filter-pill-sm"
                  aria-pressed={audience === 'expiring_soon'}
                  onClick={() => setAudience('expiring_soon')}
                >
                  Expiring (7d)
                </button>
                <button
                  type="button"
                  className="filter-pill filter-pill-sm"
                  aria-pressed={audience === 'dues'}
                  onClick={() => setAudience('dues')}
                >
                  With Dues
                </button>
                <button
                  type="button"
                  className="filter-pill filter-pill-sm"
                  aria-pressed={audience === 'all'}
                  onClick={() => setAudience('all')}
                >
                  All ({members.length})
                </button>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void handleCopyPhones()}
              >
                Copy Phone List ({queueMembers.length})
              </button>
            </div>

            {queueMembers.length === 0 ? (
              <p className="field-hint" style={{ margin: '0.5rem 0' }}>
                No members match this filter right now.
              </p>
            ) : (
              <div
                style={{
                  maxBlockSize: '300px',
                  overflowY: 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.5rem',
                }}
              >
                {queueMembers.map((m) => (
                  <div
                    key={m.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.6rem',
                      padding: '0.55rem 0.75rem',
                      borderRadius: 'var(--radius-sm)',
                      border: '1px solid var(--border-subtle)',
                      background: 'var(--bg-canvas)',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ minInlineSize: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>
                        {m.full_name}{' '}
                        <span className="mono" style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                          ({m.member_code})
                        </span>
                      </div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'flex', gap: '0.45rem', alignItems: 'center', flexWrap: 'wrap' }}>
                        <span>{formatPhoneDisplay(m.phone, m.phone_country_code)}</span>
                        <ValidityStatusBadge validity={m.validity} daysRemaining={m.days_remaining} />
                      </div>
                    </div>
                    <button
                      type="button"
                      className={sentIds[m.id] ? 'btn btn-secondary btn-sm' : 'btn btn-primary btn-sm'}
                      onClick={() => handleSendIndividual(m)}
                    >
                      <IconWhatsApp />
                      <span>{sentIds[m.id] ? 'Sent ✓' : 'Send WhatsApp'}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </ModalDialog>
  );
}
