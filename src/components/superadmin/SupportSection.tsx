import { useMemo, useState, type FormEvent } from 'react';
import { formatIndiaDate } from '../../lib/date';
import { formatPlatformLabel } from '../../lib/platformAnalytics';
import { superAdminService } from '../../services/superAdminService';
import type {
  PlatformAdminProfile,
  SupportTicket,
  TicketPriority,
  TicketStatus,
} from '../../types/platform';
import { IconSearch } from '../Icons';
import { ModalDialog } from '../ModalDialog';

interface SupportSectionProps {
  tickets: SupportTicket[];
  platformAdmins: PlatformAdminProfile[];
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
  onMutated: () => void;
}

export function SupportSection({
  tickets,
  platformAdmins,
  onNotify,
  onMutated,
}: SupportSectionProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | TicketStatus>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | TicketPriority>('all');

  const [activeTicket, setActiveTicket] = useState<SupportTicket | null>(null);
  const [nextStatus, setNextStatus] = useState<TicketStatus>('open');
  const [nextPriority, setNextPriority] = useState<TicketPriority>('medium');
  const [assignedTo, setAssignedTo] = useState<string>('');
  const [replyText, setReplyText] = useState('');
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (q) {
        const hay = `${t.ticket_number} ${t.subject} ${t.requester_name} ${t.requester_email} ${t.gym_name ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tickets, search, statusFilter, priorityFilter]);

  function openTicketDialog(t: SupportTicket) {
    setActiveTicket(t);
    setNextStatus(t.status);
    setNextPriority(t.priority);
    setAssignedTo(t.assigned_to_user_id ?? '');
    setReplyText('');
  }

  async function handleSaveTicket(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!activeTicket) return;
    setSaving(true);
    try {
      const updated = await superAdminService.manageTicket({
        ticketId: activeTicket.id,
        status: nextStatus,
        priority: nextPriority,
        assignedTo: assignedTo || null,
        replyText: replyText.trim() || undefined,
      });
      setActiveTicket(updated);
      setReplyText('');
      onNotify('success', `Updated ticket ${updated.ticket_number}.`);
      onMutated();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to update ticket.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="sa-stack">
      <div className="sa-section-bar">
        <search>
          <form className="sa-filters-row" onSubmit={(e) => e.preventDefault()}>
            <div style={{ position: 'relative', minInlineSize: 'min(100%, 230px)' }}>
              <span className="sa-search-icon" aria-hidden="true">
                <IconSearch />
              </span>
              <input
                type="search"
                className="field-input sa-global-search-input"
                placeholder="Search ticket #, subject, requester…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <select
              aria-label="Filter ticket status"
              className="field-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | TicketStatus)}
            >
              <option value="all">All statuses</option>
              <option value="open">Open</option>
              <option value="in_progress">In Progress</option>
              <option value="waiting">Waiting</option>
              <option value="resolved">Resolved</option>
            </select>

            <select
              aria-label="Filter ticket priority"
              className="field-select"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as 'all' | TicketPriority)}
            >
              <option value="all">All priorities</option>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </select>
          </form>
        </search>
      </div>

      <div className="table-wrapper" tabIndex={0} role="region" aria-label="Support tickets list">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">Ticket</th>
              <th scope="col">Subject</th>
              <th scope="col">Requester</th>
              <th scope="col">Priority</th>
              <th scope="col">Status</th>
              <th scope="col">Updated</th>
              <th scope="col" className="num-col">Manage</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '1.5rem' }}>
                  No support tickets right now.
                </td>
              </tr>
            ) : (
              filtered.map((t) => (
                <tr key={t.id}>
                  <th scope="row" className="mono">{t.ticket_number}</th>
                  <td data-label="Subject">
                    <strong>{t.subject}</strong>
                    {t.gym_name ? (
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{t.gym_name}</div>
                    ) : null}
                  </td>
                  <td data-label="Requester">
                    <div>{t.requester_name}</div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{t.requester_email}</div>
                  </td>
                  <td data-label="Priority">
                    <span className={`badge ${t.priority === 'urgent' || t.priority === 'high' ? 'badge-danger' : 'badge-neutral'}`}>
                      {formatPlatformLabel(t.priority)}
                    </span>
                  </td>
                  <td data-label="Status">
                    <span className={`badge ${t.status === 'resolved' ? 'badge-success' : t.status === 'open' ? 'badge-warning' : 'badge-info'}`}>
                      {formatPlatformLabel(t.status)}
                    </span>
                  </td>
                  <td data-label="Updated">{formatIndiaDate(t.updated_at.slice(0, 10))}</td>
                  <td data-label="Manage" className="num-col">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => openTicketDialog(t)}
                    >
                      Open Thread
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ModalDialog
        open={Boolean(activeTicket)}
        title={activeTicket ? `${activeTicket.ticket_number} — ${activeTicket.subject}` : 'Ticket'}
        wide
        onClose={() => !saving && setActiveTicket(null)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setActiveTicket(null)}>
              Close
            </button>
            {activeTicket && nextStatus !== 'resolved' ? (
              <button
                type="button"
                className="btn btn-secondary"
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  try {
                    const resolved = await superAdminService.manageTicket({
                      ticketId: activeTicket.id,
                      status: 'resolved',
                      priority: nextPriority,
                      assignedTo: assignedTo || null,
                      replyText: replyText.trim() || undefined,
                    });
                    setActiveTicket(resolved);
                    setNextStatus('resolved');
                    setReplyText('');
                    onNotify('success', `Resolved ${resolved.ticket_number}.`);
                    onMutated();
                  } catch (err) {
                    onNotify('error', err instanceof Error ? err.message : 'Unable to resolve ticket.');
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                Resolve Ticket
              </button>
            ) : null}
            <button type="submit" form="sa-ticket-form" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving…' : 'Update & Reply'}
            </button>
          </>
        }
      >
        {activeTicket ? (
          <form id="sa-ticket-form" className="form-stack" onSubmit={handleSaveTicket}>
            <div className="card" style={{ background: 'var(--bg-subtle)' }}>
              <div style={{ fontWeight: 700, fontSize: '0.86rem' }}>
                {activeTicket.requester_name} ({activeTicket.requester_email})
              </div>
              <p style={{ margin: '0.35rem 0 0', fontSize: '0.9rem' }}>{activeTicket.message}</p>
            </div>

            {activeTicket.replies.length > 0 ? (
              <div className="form-stack" style={{ gap: '0.5rem' }}>
                {activeTicket.replies.map((r) => (
                  <div key={r.id} className="card" style={{ padding: '0.65rem 0.85rem' }}>
                    <div style={{ fontSize: '0.78rem', fontWeight: 700 }}>
                      {r.author_name} · {formatIndiaDate(r.created_at.slice(0, 10))}
                    </div>
                    <div style={{ fontSize: '0.88rem', marginBlockStart: '0.2rem' }}>{r.body}</div>
                  </div>
                ))}
              </div>
            ) : null}

            <div className="form-row">
              <div className="field">
                <label htmlFor="tk-status" className="field-label">Status</label>
                <select
                  id="tk-status"
                  className="field-select"
                  value={nextStatus}
                  onChange={(e) => setNextStatus(e.target.value as TicketStatus)}
                >
                  <option value="open">Open</option>
                  <option value="in_progress">In Progress</option>
                  <option value="waiting">Waiting</option>
                  <option value="resolved">Resolved</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="tk-prio" className="field-label">Priority</label>
                <select
                  id="tk-prio"
                  className="field-select"
                  value={nextPriority}
                  onChange={(e) => setNextPriority(e.target.value as TicketPriority)}
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>
            </div>

            <div className="field">
              <label htmlFor="tk-assign" className="field-label">Assign to Platform Staff</label>
              <select
                id="tk-assign"
                className="field-select"
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
              >
                <option value="">Unassigned</option>
                {platformAdmins.map((a) => (
                  <option key={a.auth_user_id} value={a.auth_user_id}>
                    {a.full_name} ({a.role})
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="tk-reply" className="field-label">Add response note</label>
              <textarea
                id="tk-reply"
                rows={3}
                className="field-textarea"
                placeholder="Write a reply or resolution update…"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
              />
            </div>
          </form>
        ) : null}
      </ModalDialog>
    </div>
  );
}
