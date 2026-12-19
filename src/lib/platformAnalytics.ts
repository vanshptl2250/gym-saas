import type {
  PlatformGymRecord,
  PlatformTransaction,
  SaasPlan,
  SuperAdminSnapshot,
} from '../types/platform';

export type AnalyticsRangeKey = '7d' | '30d' | '90d' | 'this_year' | 'custom';

export interface SaasOverviewKpis {
  totalGyms: number;
  activeGyms: number;
  suspendedGyms: number;
  totalMembers: number;
  mrrPaise: number;
  arrPaise: number;
  totalRevenuePaise: number;
  pendingPaymentsPaise: number;
  pendingCount: number;
  succeededCount: number;
  failedCount: number;
  refundedCount: number;
  paidConversionPct: number;
  churnPct: number;
}

export interface MonthlyMetricPoint {
  key: string;
  label: string;
  revenuePaise: number;
  newGyms: number;
}

export interface PlanDistributionItem {
  planId: string;
  planName: string;
  slug: string;
  count: number;
  sharePct: number;
}

export function computeMonthlySubscriptionEquivPaise(gym: PlatformGymRecord): number {
  if (gym.account_status !== 'active') return 0;
  if (gym.subscription_status !== 'active') return 0;
  if (gym.billing_cycle === 'yearly') {
    return Math.round(gym.plan_yearly_paise / 12);
  }
  return gym.plan_monthly_paise;
}

export function computeSaasOverviewKpis(snapshot: SuperAdminSnapshot): SaasOverviewKpis {
  const gyms = snapshot.gyms;
  const transactions = snapshot.transactions;

  let activeGyms = 0;
  let suspendedGyms = 0;
  let totalMembers = 0;
  let mrrPaise = 0;
  let paidGyms = 0;
  let cancelledGyms = 0;

  for (const gym of gyms) {
    totalMembers += gym.member_count;
    if (gym.account_status === 'active') activeGyms += 1;
    else suspendedGyms += 1;

    const eqMrr = computeMonthlySubscriptionEquivPaise(gym);
    mrrPaise += eqMrr;
    if (gym.subscription_status === 'active' && eqMrr > 0) paidGyms += 1;
    if (gym.subscription_status === 'cancelled') cancelledGyms += 1;
  }

  let totalRevenuePaise = 0;
  let pendingPaymentsPaise = 0;
  let pendingCount = 0;
  let succeededCount = 0;
  let failedCount = 0;
  let refundedCount = 0;

  for (const tx of transactions) {
    if (tx.status === 'succeeded') {
      totalRevenuePaise += tx.amount_paise;
      succeededCount += 1;
    } else if (tx.status === 'pending') {
      pendingPaymentsPaise += tx.amount_paise;
      pendingCount += 1;
    } else if (tx.status === 'failed') {
      failedCount += 1;
    } else if (tx.status === 'refunded') {
      refundedCount += 1;
    }
  }

  const totalGyms = gyms.length;
  const paidConversionPct = totalGyms > 0 ? Math.round((paidGyms / totalGyms) * 100) : 0;
  const churnPct = totalGyms > 0 ? Math.round((cancelledGyms / totalGyms) * 100) : 0;

  return {
    totalGyms,
    activeGyms,
    suspendedGyms,
    totalMembers,
    mrrPaise,
    arrPaise: mrrPaise * 12,
    totalRevenuePaise,
    pendingPaymentsPaise,
    pendingCount,
    succeededCount,
    failedCount,
    refundedCount,
    paidConversionPct,
    churnPct,
  };
}

export function buildPlanDistribution(
  gyms: PlatformGymRecord[],
  plans: SaasPlan[],
): PlanDistributionItem[] {
  const total = gyms.length;
  return plans
    .slice()
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((plan) => {
      const count = gyms.filter(
        (g) => g.subscription_plan_id === plan.id || (!g.subscription_plan_id && plan.slug === 'free'),
      ).length;
      return {
        planId: plan.id,
        planName: plan.name,
        slug: plan.slug,
        count,
        sharePct: total > 0 ? Math.round((count / total) * 100) : 0,
      };
    });
}

export function filterItemsByDateRange<T extends { created_at?: string; paid_at?: string }>(
  items: T[],
  range: AnalyticsRangeKey,
  customStartIso?: string,
  customEndIso?: string,
  nowDate: Date = new Date(),
): T[] {
  let minMs = 0;
  let maxMs = nowDate.getTime() + 86_400_000;

  if (range === '7d') {
    minMs = nowDate.getTime() - 7 * 86_400_000;
  } else if (range === '30d') {
    minMs = nowDate.getTime() - 30 * 86_400_000;
  } else if (range === '90d') {
    minMs = nowDate.getTime() - 90 * 86_400_000;
  } else if (range === 'this_year') {
    minMs = Date.UTC(nowDate.getUTCFullYear(), 0, 1);
  } else if (range === 'custom') {
    if (customStartIso) minMs = Date.parse(`${customStartIso}T00:00:00Z`) || 0;
    if (customEndIso) maxMs = Date.parse(`${customEndIso}T23:59:59Z`) || maxMs;
  }

  return items.filter((item) => {
    const raw = item.paid_at ?? item.created_at;
    if (!raw) return false;
    const ms = Date.parse(raw);
    if (Number.isNaN(ms)) return false;
    return ms >= minMs && ms <= maxMs;
  });
}

export function buildMonthlyTrendSeries(
  gyms: PlatformGymRecord[],
  transactions: PlatformTransaction[],
  monthsCount = 6,
  nowDate: Date = new Date(),
): MonthlyMetricPoint[] {
  const buckets = new Map<string, MonthlyMetricPoint>();
  const year = nowDate.getUTCFullYear();
  const month = nowDate.getUTCMonth();

  for (let offset = monthsCount - 1; offset >= 0; offset -= 1) {
    const dt = new Date(Date.UTC(year, month - offset, 1));
    const key = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
    const label = dt.toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' });
    buckets.set(key, { key, label, revenuePaise: 0, newGyms: 0 });
  }

  for (const gym of gyms) {
    const key = gym.created_at.slice(0, 7);
    const point = buckets.get(key);
    if (point) point.newGyms += 1;
  }

  for (const tx of transactions) {
    if (tx.status !== 'succeeded') continue;
    const key = (tx.paid_at || tx.created_at).slice(0, 7);
    const point = buckets.get(key);
    if (point) point.revenuePaise += tx.amount_paise;
  }

  return Array.from(buckets.values());
}

function escapeCsvCell(value: string): string {
  const clean = value.replace(/\r?\n/g, ' ');
  if (/[",]/.test(clean)) {
    return `"${clean.replace(/"/g, '""')}"`;
  }
  return clean;
}

export function formatPlatformLabel(raw: string): string {
  const map: Record<string, string> = {
    super_admin: 'Super Admin',
    platform_staff: 'Platform Staff',
    owner: 'Gym Owner',
    manager: 'Manager',
    receptionist: 'Receptionist',
    trainer: 'Trainer',
    active: 'Active',
    suspended: 'Suspended',
    trialing: 'Trial',
    past_due: 'Past Due',
    cancelled: 'Cancelled',
    succeeded: 'Succeeded',
    pending: 'Pending',
    failed: 'Failed',
    refunded: 'Refunded',
    open: 'Open',
    in_progress: 'In Progress',
    waiting: 'Waiting',
    resolved: 'Resolved',
    manual_upi: 'Manual UPI',
    bank_transfer: 'Bank Transfer',
    upi: 'UPI',
    cash: 'Cash',
    card: 'Card',
    all_gyms: 'All Gyms',
    plan_tier: 'Specific Plan',
    selected_gyms: 'Selected Gyms',
    announcement: 'Announcement',
    payment_alert: 'Payment Alert',
    renewal_reminder: 'Renewal Reminder',
    registration_alert: 'Registration Alert',
    maintenance: 'Maintenance',
  };
  const key = raw.trim().toLowerCase();
  if (map[key]) return map[key];
  return raw
    .trim()
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function serializeTransactionsCsv(transactions: PlatformTransaction[]): string {
  const headers = [
    'Transaction ID',
    'Invoice Number',
    'Gym Name',
    'Plan',
    'Billing Cycle',
    'Amount (INR)',
    'Payment Method',
    'Gateway Verification',
    'Status',
    'Date',
    'Notes',
  ];
  const rows = transactions.map((tx) => [
    tx.transaction_ref,
    tx.invoice_number,
    tx.gym_name,
    tx.plan_name,
    tx.billing_cycle,
    (tx.amount_paise / 100).toFixed(2),
    tx.payment_method,
    tx.is_gateway_verified ? 'Gateway Verified' : 'Manual / Offline',
    tx.status,
    tx.paid_at,
    tx.notes,
  ]);
  return [headers, ...rows].map((row) => row.map((cell) => escapeCsvCell(String(cell))).join(',')).join('\n');
}
