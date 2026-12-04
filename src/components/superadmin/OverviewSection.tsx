import { formatIndiaDate } from '../../lib/date';
import { formatInrFromPaise } from '../../lib/money';
import {
  buildMonthlyTrendSeries,
  buildPlanDistribution,
  computeSaasOverviewKpis,
} from '../../lib/platformAnalytics';
import type { SuperAdminSection } from '../../lib/adminRouter';
import type { SuperAdminSnapshot } from '../../types/platform';
import { IconPayments, IconPlans, IconPlus, IconShield } from '../Icons';

interface OverviewSectionProps {
  snapshot: SuperAdminSnapshot;
  onNavigateSection: (section: SuperAdminSection, gymId?: string) => void;
  onQuickAddGym: () => void;
  onQuickCreatePlan: () => void;
}

export function OverviewSection({
  snapshot,
  onNavigateSection,
  onQuickAddGym,
  onQuickCreatePlan,
}: OverviewSectionProps) {
  const kpis = computeSaasOverviewKpis(snapshot);
  const distribution = buildPlanDistribution(snapshot.gyms, snapshot.plans);
  const monthlySeries = buildMonthlyTrendSeries(snapshot.gyms, snapshot.transactions, 6);
  const maxMonthRev = Math.max(...monthlySeries.map((m) => m.revenuePaise), 100);
  const recentAudit = snapshot.audit_logs.slice(0, 6);
  const recentGyms = snapshot.gyms.slice(0, 5);

  return (
    <div className="sa-stack">
      <div className="sa-quick-actions-bar">
        <div className="sa-quick-actions-left">
          <span className="lp-pill-lime">Live Platform Snapshot</span>
          <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
            {snapshot.gyms.length} workspaces · {kpis.totalMembers} total members across tenants
          </span>
        </div>
        <div className="sa-quick-actions-btns">
          <button type="button" className="btn btn-primary btn-sm" onClick={onQuickAddGym}>
            <IconPlus /> <span>Add Gym</span>
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onQuickCreatePlan}>
            <IconPlans /> <span>Create Plan</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onNavigateSection('billing')}
          >
            <IconPayments /> <span>View Payments</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onNavigateSection('users')}
          >
            <IconShield /> <span>Manage Administrators</span>
          </button>
        </div>
      </div>

      {/* 6 Required KPI Cards */}
      <div className="sa-kpi-grid-6">
        <div className="kpi-card kpi-card-accent">
          <span className="kpi-label">Total Registered Gyms</span>
          <span className="kpi-value tabular-nums">{kpis.totalGyms}</span>
          <span className="kpi-meta">{kpis.suspendedGyms} suspended workspaces</span>
        </div>
        <div className="kpi-card kpi-card-info">
          <span className="kpi-label">Active Gyms</span>
          <span className="kpi-value tabular-nums" style={{ color: 'var(--success)' }}>
            {kpis.activeGyms}
          </span>
          <span className="kpi-meta">Operational customer tenants</span>
        </div>
        <div className="kpi-card kpi-card-accent">
          <span className="kpi-label">Total Members</span>
          <span className="kpi-value tabular-nums">{kpis.totalMembers}</span>
          <span className="kpi-meta">Across all registered gyms</span>
        </div>
        <div className="kpi-card kpi-card-accent">
          <span className="kpi-label">Monthly Recurring Revenue</span>
          <span className="kpi-value tabular-nums">{formatInrFromPaise(kpis.mrrPaise)}</span>
          <span className="kpi-meta">{kpis.paidConversionPct}% paid gym conversion</span>
        </div>
        <div className="kpi-card kpi-card-info">
          <span className="kpi-label">Total Revenue</span>
          <span className="kpi-value tabular-nums">{formatInrFromPaise(kpis.totalRevenuePaise)}</span>
          <span className="kpi-meta">{kpis.succeededCount} settled transactions</span>
        </div>
        <div className="kpi-card kpi-card-warning">
          <span className="kpi-label">Pending Payments</span>
          <span className="kpi-value tabular-nums" style={{ color: 'var(--warning)' }}>
            {formatInrFromPaise(kpis.pendingPaymentsPaise)}
          </span>
          <span className="kpi-meta">{kpis.pendingCount} pending billing records</span>
        </div>
      </div>

      <div className="sa-two-col-grid">
        {/* Revenue Analytics & Growth */}
        <section className="card" aria-labelledby="sa-rev-heading">
          <div className="sa-card-head">
            <div>
              <h2 id="sa-rev-heading" className="card-title">
                Revenue Analytics &amp; Gym Growth
              </h2>
              <p className="card-subtitle">6-month subscription collections and gym registrations</p>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onNavigateSection('analytics')}
            >
              Full Analytics →
            </button>
          </div>

          <div className="sa-bars-chart">
            {monthlySeries.map((pt) => {
              const heightPct = Math.max(8, Math.round((pt.revenuePaise / maxMonthRev) * 100));
              return (
                <div key={pt.key} className="sa-bar-col">
                  <span className="sa-bar-amt tabular-nums">
                    {pt.revenuePaise > 0 ? formatInrFromPaise(pt.revenuePaise) : '₹0'}
                  </span>
                  <div className="sa-bar-track">
                    <div className="sa-bar-fill" style={{ blockSize: `${heightPct}%` }} />
                  </div>
                  <span className="sa-bar-label">{pt.label}</span>
                  <span className="sa-bar-sub">{pt.newGyms} gyms</span>
                </div>
              );
            })}
          </div>

          <div className="sa-inline-stats">
            <div>
              <span>ARR Run Rate</span>
              <strong className="tabular-nums">{formatInrFromPaise(kpis.arrPaise)}</strong>
            </div>
            <div>
              <span>Active vs Inactive Gyms</span>
              <strong className="tabular-nums">
                {kpis.activeGyms} Active / {kpis.suspendedGyms} Suspended
              </strong>
            </div>
            <div>
              <span>Paid Plan Share</span>
              <strong className="tabular-nums">{kpis.paidConversionPct}%</strong>
            </div>
          </div>
        </section>

        {/* Subscription Distribution */}
        <section className="card" aria-labelledby="sa-dist-heading">
          <div className="sa-card-head">
            <div>
              <h2 id="sa-dist-heading" className="card-title">
                Subscription Distribution
              </h2>
              <p className="card-subtitle">Registered gyms segmented by tier</p>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onNavigateSection('plans')}
            >
              Manage Plans →
            </button>
          </div>

          <div className="sa-dist-list">
            {distribution.map((tier) => (
              <div key={tier.planId} className="sa-dist-item">
                <div className="sa-dist-row">
                  <strong>{tier.planName}</strong>
                  <span className="tabular-nums">
                    {tier.count} {tier.count === 1 ? 'gym' : 'gyms'} ({tier.sharePct}%)
                  </span>
                </div>
                <div className="sa-dist-track">
                  <div className="sa-dist-fill" style={{ inlineSize: `${tier.sharePct}%` }} />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className="sa-two-col-grid">
        {/* Recent Gym Registrations */}
        <section className="card" aria-labelledby="sa-reg-heading">
          <div className="sa-card-head">
            <div>
              <h2 id="sa-reg-heading" className="card-title">
                Recent Gym Registrations
              </h2>
              <p className="card-subtitle">Newest multi-tenant workspaces</p>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onNavigateSection('gyms')}
            >
              View All Gyms →
            </button>
          </div>

          {recentGyms.length === 0 ? (
            <p className="sa-empty-text">No registered gyms yet.</p>
          ) : (
            <div className="sa-activity-list">
              {recentGyms.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  className="sa-activity-row"
                  onClick={() => onNavigateSection('gym-detail', g.id)}
                >
                  <div>
                    <strong>{g.name}</strong>
                    <span>
                      {g.owner_name} ({g.owner_email || g.city}) · {g.plan_name}
                    </span>
                  </div>
                  <div style={{ textAlign: 'end' }}>
                    <span className={`badge ${g.account_status === 'active' ? 'badge-success' : 'badge-danger'}`}>
                      {g.account_status}
                    </span>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBlockStart: '0.2rem' }}>
                      {formatIndiaDate(g.created_at.slice(0, 10))}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Recent Admin Activity / Audit Feed */}
        <section className="card" aria-labelledby="sa-act-heading">
          <div className="sa-card-head">
            <div>
              <h2 id="sa-act-heading" className="card-title">
                Recent Activity
              </h2>
              <p className="card-subtitle">Upgrades, suspensions, and Super Admin actions</p>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onNavigateSection('audit-logs')}
            >
              Audit Logs →
            </button>
          </div>

          {recentAudit.length === 0 ? (
            <p className="sa-empty-text">
              Platform activity events appear here whenever admins create gyms, update plans, or
              modify accounts.
            </p>
          ) : (
            <div className="sa-activity-list">
              {recentAudit.map((log) => (
                <div key={log.id} className="sa-activity-static">
                  <div>
                    <strong>{log.action}</strong>
                    <span>
                      {log.target_label || log.target_type} · by {log.admin_name}
                    </span>
                  </div>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    {formatIndiaDate(log.created_at.slice(0, 10))}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
