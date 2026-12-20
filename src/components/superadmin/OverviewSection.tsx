import { formatIndiaDate } from '../../lib/date';
import { formatInrFromPaise } from '../../lib/money';
import {
  buildMonthlyTrendSeries,
  buildPlanDistribution,
  computeSaasOverviewKpis,
  formatPlatformLabel,
} from '../../lib/platformAnalytics';
import type { SuperAdminSection } from '../../lib/adminRouter';
import type { SuperAdminSnapshot } from '../../types/platform';
import {
  IconCalendarClock,
  IconDumbbell,
  IconMembers,
  IconPayments,
  IconPlans,
  IconPlus,
} from '../Icons';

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
      <div className="dash-minimal-header">
        <div>
          <h1 className="dash-hero-title">Platform Overview</h1>
          <p className="dash-hero-sub">
            {kpis.totalGyms} registered gyms · {kpis.activeGyms} active
          </p>
        </div>
        <div className="header-actions">
          <button type="button" className="btn btn-primary btn-sm" onClick={onQuickAddGym}>
            <IconPlus /> <span>Add Gym</span>
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onQuickCreatePlan}>
            <IconPlans /> <span>Create Plan</span>
          </button>
        </div>
      </div>

      {/* Balanced 4-Card KPI Deck Matching Desk */}
      <div className="sa-kpi-grid-4">
        <button
          type="button"
          className="kpi-float-card"
          onClick={() => onNavigateSection('gyms')}
        >
          <span className="kpi-icon-tile kpi-tile-blue" aria-hidden="true">
            <IconDumbbell />
          </span>
          <div className="kpi-float-body">
            <span className="kpi-float-label">Registered Gyms</span>
            <div className="kpi-float-row">
              <strong className="kpi-float-value tabular-nums">{kpis.totalGyms}</strong>
              <span className="kpi-float-delta delta-positive">{kpis.activeGyms} active</span>
            </div>
          </div>
        </button>

        <button
          type="button"
          className="kpi-float-card"
          onClick={() => onNavigateSection('users')}
        >
          <span className="kpi-icon-tile kpi-tile-green" aria-hidden="true">
            <IconMembers />
          </span>
          <div className="kpi-float-body">
            <span className="kpi-float-label">Total Members</span>
            <div className="kpi-float-row">
              <strong className="kpi-float-value tabular-nums">{kpis.totalMembers}</strong>
              <span className="kpi-float-delta delta-neutral">{kpis.paidConversionPct}% paid plans</span>
            </div>
          </div>
        </button>

        <button
          type="button"
          className="kpi-float-card"
          onClick={() => onNavigateSection('billing')}
        >
          <span className="kpi-icon-tile kpi-tile-purple" aria-hidden="true">
            <IconPayments />
          </span>
          <div className="kpi-float-body">
            <span className="kpi-float-label">Monthly Revenue</span>
            <div className="kpi-float-row">
              <strong className="kpi-float-value tabular-nums">
                {formatInrFromPaise(kpis.mrrPaise)}
              </strong>
              <span className="kpi-float-delta delta-neutral tabular-nums">
                {formatInrFromPaise(kpis.totalRevenuePaise)} total
              </span>
            </div>
          </div>
        </button>

        <button
          type="button"
          className="kpi-float-card"
          onClick={() => onNavigateSection('billing')}
        >
          <span className="kpi-icon-tile kpi-tile-orange" aria-hidden="true">
            <IconCalendarClock />
          </span>
          <div className="kpi-float-body">
            <span className="kpi-float-label">Pending Payments</span>
            <div className="kpi-float-row">
              <strong className="kpi-float-value tabular-nums">
                {formatInrFromPaise(kpis.pendingPaymentsPaise)}
              </strong>
              <span className="kpi-float-delta delta-warn">{kpis.pendingCount} pending</span>
            </div>
          </div>
        </button>
      </div>

      <div className="sa-mid-grid">
        <section className="card" aria-labelledby="sa-rev-heading">
          <div className="sa-card-head">
            <h2 id="sa-rev-heading" className="card-title">
              Revenue &amp; Gym Growth
            </h2>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onNavigateSection('analytics')}
            >
              Analytics →
            </button>
          </div>

          <div className="sa-bars-chart">
            {monthlySeries.map((pt) => {
              const heightPct =
                pt.revenuePaise > 0
                  ? Math.max(4, Math.round((pt.revenuePaise / maxMonthRev) * 100))
                  : 0;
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
              <span>Annual Run Rate</span>
              <strong className="tabular-nums">{formatInrFromPaise(kpis.arrPaise)}</strong>
            </div>
            <div>
              <span>Gym Status</span>
              <strong className="tabular-nums">
                {kpis.activeGyms} active / {kpis.suspendedGyms} paused
              </strong>
            </div>
            <div>
              <span>Paid Plans</span>
              <strong className="tabular-nums">{kpis.paidConversionPct}%</strong>
            </div>
          </div>
        </section>

        <section className="card" aria-labelledby="sa-dist-heading">
          <div className="sa-card-head">
            <h2 id="sa-dist-heading" className="card-title">
              Plans Distribution
            </h2>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onNavigateSection('plans')}
            >
              Manage →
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
        <section className="card" aria-labelledby="sa-reg-heading">
          <div className="sa-card-head">
            <h2 id="sa-reg-heading" className="card-title">
              Recent Gyms
            </h2>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onNavigateSection('gyms')}
            >
              View All →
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
                      {g.owner_name} · {g.plan_name}
                    </span>
                  </div>
                  <div style={{ textAlign: 'end' }}>
                    <span className={`badge ${g.account_status === 'active' ? 'badge-success' : 'badge-danger'}`}>
                      {formatPlatformLabel(g.account_status)}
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

        <section className="card" aria-labelledby="sa-act-heading">
          <div className="sa-card-head">
            <h2 id="sa-act-heading" className="card-title">
              Recent Activity
            </h2>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onNavigateSection('audit-logs')}
            >
              Audit Logs →
            </button>
          </div>

          {recentAudit.length === 0 ? (
            <p className="sa-empty-text">No recent activity yet.</p>
          ) : (
            <div className="sa-activity-list">
              {recentAudit.map((log) => (
                <div key={log.id} className="sa-activity-static">
                  <div>
                    <strong>{formatPlatformLabel(log.action)}</strong>
                    <span>
                      {log.target_label || log.target_type} · {log.admin_name}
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
