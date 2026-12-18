import { useId, useState } from 'react';
import { formatInrFromPaise } from '../lib/money';
import {
  IconAttendance,
  IconCheck,
  IconPayments,
  IconQrCode,
  IconShield,
  IconWhatsApp,
} from './Icons';

type WorkflowMode = 'qr' | 'whatsapp' | 'receipt' | 'roles';

const WORKFLOW_MODES: {
  id: WorkflowMode;
  label: string;
  tag: string;
  title: string;
  desc: string;
}[] = [
  {
    id: 'qr',
    label: 'Doorway QR',
    tag: 'Morning rush · Instant scan',
    title: 'Zero bottlenecks at the turnstile or desk',
    desc: 'Mount one printable QR card at the entrance. Active members mark attendance once per IST day while walk-in guests log their trial details directly into reception.',
  },
  {
    id: 'whatsapp',
    label: 'WhatsApp Nudges',
    tag: '7-day expiry queue',
    title: 'Catch expiring plans before attendance drops',
    desc: 'Every morning checklist surfaces memberships ending within 7 days. Toggle message options and open a pre-filled WhatsApp reminder in one click.',
  },
  {
    id: 'receipt',
    label: 'Receipt Ledger',
    tag: 'Paise-exact INR',
    title: 'Split UPI, cash & partial dues cleanly',
    desc: 'Plan validity dates never mix with unpaid balances. Issue numbered receipts at the counter and keep owner-only audit locks on reversals.',
  },
  {
    id: 'roles',
    label: 'Staff Permissions',
    tag: 'Strict tenant & role guard',
    title: 'Share the front desk without exposing totals',
    desc: 'Trainers see schedules and floor check-ins. Receptionists handle renewals and fees. Only Gym Owners unlock monthly revenue metrics and payment reversals.',
  },
];

export function InteractiveStudioShowcase() {
  const [mode, setMode] = useState<WorkflowMode>('qr');

  // Mode 1: QR simulator state
  const [qrMode, setQrMode] = useState<'member' | 'trial'>('member');
  const [qrScanned, setQrScanned] = useState(false);
  const [qrScanCount, setQrScanCount] = useState(42);

  // Mode 2: WhatsApp switch states
  const [waIncludeDate, setWaIncludeDate] = useState(true);
  const [waIncludeUpi, setWaIncludeUpi] = useState(true);

  // Mode 3: Receipt simulator states
  const [receiptMethod, setReceiptMethod] = useState<'UPI' | 'Cash' | 'Card'>('UPI');
  const [receiptPartial, setReceiptPartial] = useState(false);

  // Mode 4: Staff role permissions state
  const [staffRole, setStaffRole] = useState<'Owner' | 'Receptionist' | 'Trainer'>('Receptionist');

  const dateSwitchId = useId();
  const upiSwitchId = useId();
  const partialSwitchId = useId();

  const current = WORKFLOW_MODES.find((item) => item.id === mode) ?? WORKFLOW_MODES[0];

  const paidPaise = receiptPartial ? 200000 : 350000;
  const duePaise = receiptPartial ? 150000 : 0;

  function triggerQrScan() {
    setQrScanned(true);
    setQrScanCount((c) => c + 1);
  }

  return (
    <div className="lp-showcase-widget">
      {/* Anchor-Positioned Animated Royal Blue Toggle Tab Bar */}
      <div className="lp-workflow-tabs-scroll">
        <div className="lp-workflow-tabs" role="tablist" aria-label="Interactive workflow showcase">
          {WORKFLOW_MODES.map((item) => {
            const selected = mode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={selected}
                className="lp-workflow-tab"
                onClick={() => setMode(item.id)}
              >
                {item.id === 'qr' ? <IconQrCode width="15" height="15" /> : null}
                {item.id === 'whatsapp' ? <IconWhatsApp width="15" height="15" /> : null}
                {item.id === 'receipt' ? <IconPayments width="15" height="15" /> : null}
                {item.id === 'roles' ? <IconShield width="15" height="15" /> : null}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Animated Split Visual Canvas */}
      <div key={mode} className="lp-workflow-stage">
        {/* Left: Studio Photography + Floating Live Context */}
        <div className="lp-workflow-story">
          <div className="lp-workflow-photo-box">
            <img
              src="/images/hero-gym-banner.jpg"
              alt="Athletes training inside a gym club synced with GYM OS reception desk"
              width={640}
              height={360}
              loading="lazy"
              decoding="async"
            />
            <div className="lp-workflow-photo-overlay" aria-hidden="true" />
            <div className="lp-workflow-photo-badge">
              <span className="lp-pulse-dot" aria-hidden="true" />
              <span>{current.tag}</span>
            </div>
          </div>

          <div className="lp-workflow-copy">
            <h3>{current.title}</h3>
            <p>{current.desc}</p>
          </div>
        </div>

        {/* Right: Interactive Hands-on Widget */}
        <div className="lp-workflow-lab">
          {mode === 'qr' ? (
            <div className="lp-lab-card">
              <div className="lp-lab-head">
                <div className="lp-lab-title">
                  <IconQrCode width="17" height="17" />
                  <span>Reception Entrance Scanner</span>
                </div>
                <span className="lp-pill-blue tabular-nums">{qrScanCount} scans today</span>
              </div>

              <div className="lp-mini-seg" role="group" aria-label="Scanner visitor type">
                <button
                  type="button"
                  aria-pressed={qrMode === 'member'}
                  onClick={() => {
                    setQrMode('member');
                    setQrScanned(false);
                  }}
                >
                  Member (#104)
                </button>
                <button
                  type="button"
                  aria-pressed={qrMode === 'trial'}
                  onClick={() => {
                    setQrMode('trial');
                    setQrScanned(false);
                  }}
                >
                  Walk-in Trial
                </button>
              </div>

              <div className={`lp-qr-sim-box${qrScanned ? ' is-verified' : ''}`}>
                <div className={`lp-qr-ring${qrScanned ? ' is-done' : ''}`} aria-hidden="true">
                  {qrScanned ? <IconCheck width="24" height="24" /> : <IconQrCode width="28" height="28" />}
                </div>
                <div className="lp-qr-sim-text">
                  {qrScanned ? (
                    <>
                      <strong>
                        {qrMode === 'member'
                          ? 'K. Sharma (#104) · Checked In'
                          : 'Walk-in Trial Logged'}
                      </strong>
                      <span>
                        {qrMode === 'member'
                          ? '07:14 AM IST · Once-daily lock active'
                          : 'Sent live to front-desk notification tray'}
                      </span>
                    </>
                  ) : (
                    <>
                      <strong>
                        {qrMode === 'member'
                          ? 'Ready for Member ID scan'
                          : 'Guest trial registration'}
                      </strong>
                      <span>Click below to test real-time scan feedback</span>
                    </>
                  )}
                </div>
              </div>

              <button type="button" className="btn btn-primary" onClick={triggerQrScan}>
                <IconAttendance width="16" height="16" />
                <span>{qrScanned ? 'Simulate Another Scan' : 'Tap to Simulate Scan'}</span>
              </button>
            </div>
          ) : null}

          {mode === 'whatsapp' ? (
            <div className="lp-lab-card">
              <div className="lp-lab-head">
                <div className="lp-lab-title">
                  <IconWhatsApp width="17" height="17" />
                  <span>Expiry Reminder Builder</span>
                </div>
                <span className="lp-pill-blue">Toggle controls</span>
              </div>

              <div className="lp-switch-list">
                <label htmlFor={dateSwitchId} className="lp-switch-row">
                  <div>
                    <strong>Include exact expiry date</strong>
                    <span>Show remaining days clearly in message</span>
                  </div>
                  <input
                    id={dateSwitchId}
                    type="checkbox"
                    {...({ switch: '' } as Record<string, string>)}
                    className="cobalt-switch"
                    checked={waIncludeDate}
                    onChange={(e) => setWaIncludeDate(e.target.checked)}
                  />
                </label>

                <label htmlFor={upiSwitchId} className="lp-switch-row">
                  <div>
                    <strong>Attach reception UPI note</strong>
                    <span>Prompt member for instant counter renewal</span>
                  </div>
                  <input
                    id={upiSwitchId}
                    type="checkbox"
                    {...({ switch: '' } as Record<string, string>)}
                    className="cobalt-switch"
                    checked={waIncludeUpi}
                    onChange={(e) => setWaIncludeUpi(e.target.checked)}
                  />
                </label>
              </div>

              <div className="lp-wa-bubble" aria-live="polite">
                <div className="lp-wa-meta">Preview · Neha Kapoor (+91 98*** **410)</div>
                <p>
                  Hi Neha, your <strong>Monthly Access</strong> plan at IronPulse Studio{' '}
                  {waIncludeDate ? 'ends in 4 days (11 Dec). ' : 'is due for renewal soon. '}
                  {waIncludeUpi
                    ? 'You can renew at reception or via ironpulse@upi for ₹2,200.'
                    : 'Reply here or visit the front desk to extend cleanly.'}
                </p>
              </div>
            </div>
          ) : null}

          {mode === 'receipt' ? (
            <div className="lp-lab-card">
              <div className="lp-lab-head">
                <div className="lp-lab-title">
                  <IconPayments width="17" height="17" />
                  <span>Counter Receipt #2412</span>
                </div>
                <span className={duePaise > 0 ? 'lp-pill-warn' : 'lp-pill-ok'}>
                  {duePaise > 0 ? `Due ${formatInrFromPaise(duePaise)}` : 'Paid in Full'}
                </span>
              </div>

              <div className="lp-mini-seg" role="group" aria-label="Payment method">
                {(['UPI', 'Cash', 'Card'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={receiptMethod === m}
                    onClick={() => setReceiptMethod(m)}
                  >
                    {m}
                  </button>
                ))}
              </div>

              <label htmlFor={partialSwitchId} className="lp-switch-row">
                <div>
                  <strong>Partial fee mode (₹2,000 paid)</strong>
                  <span>Keep plan active while tracking remaining ₹1,500</span>
                </div>
                <input
                  id={partialSwitchId}
                  type="checkbox"
                  {...({ switch: '' } as Record<string, string>)}
                  className="cobalt-switch"
                  checked={receiptPartial}
                  onChange={(e) => setReceiptPartial(e.target.checked)}
                />
              </label>

              <div className="lp-paper-receipt">
                <div className="lp-paper-row">
                  <span>Pro Quarterly (90d)</span>
                  <strong className="mono tabular-nums">₹3,500.00</strong>
                </div>
                <div className="lp-paper-row">
                  <span>Collected ({receiptMethod})</span>
                  <strong className="mono tabular-nums">{formatInrFromPaise(paidPaise)}</strong>
                </div>
                <div className="lp-paper-row lp-paper-total">
                  <span>Balance Pending</span>
                  <strong className="mono tabular-nums">{formatInrFromPaise(duePaise)}</strong>
                </div>
              </div>
            </div>
          ) : null}

          {mode === 'roles' ? (
            <div className="lp-lab-card">
              <div className="lp-lab-head">
                <div className="lp-lab-title">
                  <IconShield width="17" height="17" />
                  <span>Live Role Guard</span>
                </div>
                <span className="lp-pill-blue">{staffRole} view</span>
              </div>

              <div className="lp-mini-seg" role="group" aria-label="Select staff role preview">
                {(['Owner', 'Receptionist', 'Trainer'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    aria-pressed={staffRole === r}
                    onClick={() => setStaffRole(r)}
                  >
                    {r}
                  </button>
                ))}
              </div>

              <ul className="lp-role-matrix" aria-live="polite">
                {[
                  { perm: 'Mark check-in & search members', allowed: true },
                  {
                    perm: 'Log fee payments & view member phones',
                    allowed: staffRole === 'Owner' || staffRole === 'Receptionist',
                  },
                  {
                    perm: 'Monthly INR revenue totals & CSV export',
                    allowed: staffRole === 'Owner',
                  },
                  {
                    perm: 'Reverse voided receipts & edit plans',
                    allowed: staffRole === 'Owner',
                  },
                ].map((row) => (
                  <li key={row.perm} className={row.allowed ? 'is-on' : 'is-off'}>
                    <span>{row.perm}</span>
                    <span className={`lp-role-state${row.allowed ? ' is-open' : ''}`}>
                      {row.allowed ? 'Enabled' : 'Hidden'}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
