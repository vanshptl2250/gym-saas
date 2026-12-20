import { useMemo, useState } from 'react';
import { formatInrFromPaise } from '../../lib/money';
import {
  buildMonthlyTrendSeries,
  buildPlanDistribution,
  computeSaasOverviewKpis,
  filterItemsByDateRange,
  type AnalyticsRangeKey,
} from '../../lib/platformAnalytics';
import type { SuperAdminSnapshot } from '../../types/platform';
import { IconCalendarClock, IconDumbbell, IconPayments, IconReports } from '../Icons';

interface AnalyticsSectionProps {
  snapshot: SuperAdminSnapshot;
}

export function AnalyticsSection({ snapshot }: AnalyticsSectionProps) {
  const [range, setRange] = useState<AnalyticsRangeKey>('90d');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  const scopedGyms = useMemo(
    () => filterItemsByDateRange(snapshot.gyms, range, customFrom, customTo),
    [snapshot.gyms, range, customFrom, customTo],
  );
  const scopedTx = useMemo(
    () => filterItemsByDateRange(snapshot.transactions, range, customFrom, customTo),
    [snapshot.transactions, range, customFrom, customTo],
  );

  const overallKpis = computeSaasOverviewKpis(snapshot);
  const scopedRevenuePaise = useMemo(
    () => scopedTx.filter((t) => t.status === 'succeeded').reduce((sum, t) => sum + t.amount_paise, 0),
    [scopedTx],
  );
  const distribution = useMemo(
    () => buildPlanDistribution(snapshot.gyms, snapshot.plans),
    [snapshot.gyms, snapshot.plans],
  );
  const monthlySeries = useMemo(
    () => buildMonthlyTrendSeries(snapshot.gyms, snapshot.transactions, 6),
    [snapshot.gyms, snapshot.transactions],
  );
  const maxGymsMonth = Math.max(...monthlySeries.map((p) => p.newGyms), 1);
  const maxRevMonth = Math.max(...monthlySeries.map((p) => p.revenuePaise), 100);

  return (
    <div className="sa-stack">
      <div className="card sa-filters-row" style={{ justifyContent: 'space-between' }}>
        <div className="pill-row" role="group" aria-label="Analytics date range">
          {(
            [
              { id: '7d', label: '7 days' },
              { id: '30d', label: '30 days' },
              { id: '90d', label: '90 days' },
              { id: 'this_year', label: 'This year' },
              { id: 'custom', label: 'Custom range' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              className="filter-pill"
              aria-pressed={range === item.id}
              onClick={() => setRange(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        {range === 'custom' ? (
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              type="date"
              aria-label="Custom start date"
              className="field-input"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
            />
            <span>to</span>
            <input
              type="date"
              aria-label="Custom end date"
              className="field-input"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
            />
          </div>
        ) : null}
      </div>

      <div className="sa-kpi-grid-4">
        <div className="kpi-float-card" style={{ cursor: 'default' }}>
          <span className="kpi-icon-tile kpi-tile-blue" aria-hidden="true">
            <IconDumbbell />
          </span>
          <div className="kpi-float-body">
            <span className="kpi-float-label">New Gyms</span>
            <div className="kpi-float-row">
              <strong className="kpi-float-value tabular-nums">{scopedGyms.length}</strong>
              <span className="kpi-float-delta delta-neutral">
                {overallKpis.totalGyms} total
              </span>
            </div>
          </div>
        </div>

        <div className="kpi-float-card" style={{ cursor: 'default' }}>
          <span className="kpi-icon-tile kpi-tile-purple" aria-hidden="true">
            <IconPayments />
          </span>
          <div className="kpi-float-body">
            <span className="kpi-float-label">Period Revenue</span>
            <div className="kpi-float-row">
              <strong className="kpi-float-value tabular-nums">
                {formatInrFromPaise(scopedRevenuePaise)}
              </strong>
              <span className="kpi-float-delta delta-neutral tabular-nums">
                {formatInrFromPaise(overallKpis.mrrPaise)} MRR
              </span>
            </div>
          </div>
        </div>

        <div className="kpi-float-card" style={{ cursor: 'default' }}>
          <span className="kpi-icon-tile kpi-tile-green" aria-hidden="true">
            <IconReports />
          </span>
          <div className="kpi-float-body">
            <span className="kpi-float-label">Paid Conversion</span>
            <div className="kpi-float-row">
              <strong className="kpi-float-value tabular-nums">
                {overallKpis.paidConversionPct}%
              </strong>
              <span className="kpi-float-delta delta-positive">
                {overallKpis.totalMembers} members
              </span>
            </div>
          </div>
        </div>

        <div className="kpi-float-card" style={{ cursor: 'default' }}>
          <span className="kpi-icon-tile kpi-tile-orange" aria-hidden="true">
            <IconCalendarClock />
          </span>
          <div className="kpi-float-body">
            <span className="kpi-float-label">Churn Rate</span>
            <div className="kpi-float-row">
              <strong className="kpi-float-value tabular-nums">{overallKpis.churnPct}%</strong>
              <span className="kpi-float-delta delta-neutral">
                {overallKpis.activeGyms} active / {overallKpis.suspendedGyms} paused
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="sa-two-col-grid">
        <section className="card">
          <h2 className="card-title" style={{ marginBlockEnd: '0.75rem' }}>
            Gym Growth Trend (Last 6 Months)
          </h2>
          <div className="sa-bars-chart">
            {monthlySeries.map((pt) => {
              const pct =
                pt.newGyms > 0 ? Math.max(4, Math.round((pt.newGyms / maxGymsMonth) * 100)) : 0;
              return (
                <div key={pt.key} className="sa-bar-col">
                  <span className="sa-bar-amt tabular-nums">{pt.newGyms}</span>
                  <div className="sa-bar-track">
                    <div className="sa-bar-fill" style={{ blockSize: `${pct}%` }} />
                  </div>
                  <span className="sa-bar-label">{pt.label}</span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="card">
          <h2 className="card-title" style={{ marginBlockEnd: '0.75rem' }}>
            Revenue Trends (Last 6 Months)
          </h2>
          <div className="sa-bars-chart">
            {monthlySeries.map((pt) => {
              const pct =
                pt.revenuePaise > 0
                  ? Math.max(4, Math.round((pt.revenuePaise / maxRevMonth) * 100))
                  : 0;
              return (
                <div key={pt.key} className="sa-bar-col">
                  <span className="sa-bar-amt tabular-nums">{formatInrFromPaise(pt.revenuePaise)}</span>
                  <div className="sa-bar-track">
                    <div className="sa-bar-fill sa-bar-charcoal" style={{ blockSize: `${pct}%` }} />
                  </div>
                  <span className="sa-bar-label">{pt.label}</span>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      <section className="card">
        <h2 className="card-title" style={{ marginBlockEnd: '0.75rem' }}>
          Most Popular Subscription Plans
        </h2>
        <div className="sa-dist-list">
          {distribution.map((tier) => (
            <div key={tier.planId} className="sa-dist-item">
              <div className="sa-dist-row">
                <strong>{tier.planName}</strong>
                <span className="tabular-nums">
                  {tier.count} gyms ({tier.sharePct}%)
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
  );
}
