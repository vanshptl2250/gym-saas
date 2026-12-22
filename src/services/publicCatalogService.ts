import type {
  PublicBranding,
  PublicSaasCatalog,
  SaasPlan,
  SupportTicket,
  TicketPriority,
} from '../types/platform';
import { ServiceError } from './projections';
import { getSupabaseClient } from './supabaseClient';

export const DEFAULT_PUBLIC_PLANS: SaasPlan[] = [
  {
    id: 'default-free',
    slug: 'free',
    name: 'Free',
    tagline: 'Get started replacing paper registers at one reception desk.',
    monthly_price_paise: 0,
    yearly_price_paise: 0,
    trial_days: 0,
    max_members: 50,
    max_trainers: 1,
    max_branches: 1,
    features: [
      'Up to 50 members',
      '1 staff / trainer login',
      '1 gym branch',
      'Manual desk attendance',
      'Member profiles & expiry tracking',
      'Payments ledger & A4 invoice PDF receipts',
      'Gmail receipt & renewal email drafts',
    ],
    highlighted: false,
    sort_order: 1,
    active: true,
    created_at: '',
    updated_at: '',
  },
  {
    id: 'default-basic',
    slug: 'basic',
    name: 'Basic',
    tagline: 'Essential daily operations, billing ledger & expiry reminders.',
    monthly_price_paise: 149900,
    yearly_price_paise: 1499000,
    trial_days: 14,
    max_members: 300,
    max_trainers: 5,
    max_branches: 1,
    features: [
      'Up to 300 members',
      '5 staff / trainer logins',
      '1 gym branch',
      'Manual reception attendance (desk check-in)',
      'Operational revenue reports & analytics',
      'Excel / CSV bulk member import',
      'INR payments ledger, dues & audit reversals',
      'A4 invoice PDF & Gmail receipt drafts',
      'Automated membership expiry tracking',
    ],
    highlighted: false,
    sort_order: 2,
    active: true,
    created_at: '',
    updated_at: '',
  },
  {
    id: 'default-pro',
    slug: 'pro',
    name: 'Pro',
    tagline: 'Complete command center for growing fitness clubs.',
    monthly_price_paise: 349900,
    yearly_price_paise: 3499000,
    trial_days: 14,
    max_members: null,
    max_trainers: 20,
    max_branches: 3,
    features: [
      'Unlimited members',
      '20 staff / trainer logins',
      'Up to 3 gym branches',
      'QR doorway attendance & trial visitor QR',
      'Custom gym logo on desk, invoices & QR',
      'Operational revenue reports & analytics',
      'Excel / CSV bulk member import',
      'Priority support & role-based access',
    ],
    highlighted: true,
    sort_order: 3,
    active: true,
    created_at: '',
    updated_at: '',
  },
  {
    id: 'default-enterprise',
    slug: 'enterprise',
    name: 'Enterprise',
    tagline: 'Custom scale, multi-branch groups & dedicated onboarding.',
    monthly_price_paise: 799900,
    yearly_price_paise: 7999000,
    trial_days: 30,
    max_members: null,
    max_trainers: null,
    max_branches: 25,
    features: [
      'Unlimited members',
      'Unlimited staff / trainer logins',
      'Up to 25 gym branches',
      'Everything in Pro',
      'QR doorway attendance & trial visitor QR',
      'Custom gym logo on desk, invoices & QR',
      'WhatsApp broadcast & expiry reminders',
      'Operational revenue reports & analytics',
      'Dedicated SLA support & custom onboarding',
    ],
    highlighted: false,
    sort_order: 4,
    active: true,
    created_at: '',
    updated_at: '',
  },
];

const DEFAULT_PUBLIC_BRANDING: PublicBranding = {
  platform_name: 'GYM OS',
  support_email: 'support@gymos.in',
  currency: 'INR',
  maintenance_mode: false,
  platform_status: 'operational',
  app_version: '1.0.0',
  trial_enabled: true,
  default_trial_days: 14,
};

function normalizePublicPlan(row: SaasPlan): SaasPlan {
  return {
    ...row,
    monthly_price_paise: Number(row.monthly_price_paise ?? 0),
    yearly_price_paise: Number(row.yearly_price_paise ?? 0),
    trial_days: Number(row.trial_days ?? 14),
    max_members:
      row.max_members === null || row.max_members === undefined ? null : Number(row.max_members),
    max_trainers:
      row.max_trainers === null || row.max_trainers === undefined ? null : Number(row.max_trainers),
    max_branches: Number(row.max_branches ?? 1),
    features: Array.isArray(row.features) ? row.features.map((x) => String(x)).filter(Boolean) : [],
  };
}

const PUBLIC_CATALOG_TTL_MS = 5_000;
const PUBLIC_CATALOG_ERROR_TTL_MS = 5_000;
const CATALOG_CHANNEL_NAME = 'gymos_public_catalog';
const CATALOG_STORAGE_KEY = 'gymos:public_catalog_updated_at';
let cachedPublicCatalog: {
  fetchedAt: number;
  ttlMs: number;
  value: { catalog: PublicSaasCatalog; fromDatabase: boolean };
} | null = null;
let publicCatalogPromise: Promise<{ catalog: PublicSaasCatalog; fromDatabase: boolean }> | null = null;

export const publicCatalogService = {
  invalidate(): void {
    cachedPublicCatalog = null;
    publicCatalogPromise = null;
  },

  notifyCatalogChanged(): void {
    this.invalidate();
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(CATALOG_STORAGE_KEY, String(Date.now()));
    } catch {
      // ignore storage errors
    }
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        const ch = new BroadcastChannel(CATALOG_CHANNEL_NAME);
        ch.postMessage({ type: 'catalog_updated', at: Date.now() });
        ch.close();
      }
    } catch {
      // ignore channel errors
    }
  },

  subscribeCatalogChanged(onChange: () => void): () => void {
    if (typeof window === 'undefined') return () => {};
    const trigger = () => {
      this.invalidate();
      onChange();
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === CATALOG_STORAGE_KEY) {
        trigger();
      }
    };
    window.addEventListener('storage', onStorage);

    let bc: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel(CATALOG_CHANNEL_NAME);
        bc.addEventListener('message', trigger);
      }
    } catch {
      bc = null;
    }

    const sb = getSupabaseClient();
    let rtChannel: ReturnType<NonNullable<typeof sb>['channel']> | null = null;
    if (sb) {
      try {
        rtChannel = sb
          .channel(`public-catalog-${Math.random().toString(36).slice(2, 8)}`)
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'saas_plans' },
            trigger,
          )
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'platform_settings' },
            trigger,
          )
          .subscribe();
      } catch {
        rtChannel = null;
      }
    }

    return () => {
      window.removeEventListener('storage', onStorage);
      if (bc) {
        bc.removeEventListener('message', trigger);
        bc.close();
      }
      if (sb && rtChannel) {
        void sb.removeChannel(rtChannel);
      }
    };
  },

  async getPublicCatalog(options?: {
    force?: boolean;
  }): Promise<{ catalog: PublicSaasCatalog; fromDatabase: boolean }> {
    const force = Boolean(options?.force);
    const now = Date.now();
    if (
      !force &&
      cachedPublicCatalog &&
      now - cachedPublicCatalog.fetchedAt < cachedPublicCatalog.ttlMs
    ) {
      return cachedPublicCatalog.value;
    }
    if (!force && publicCatalogPromise) {
      return publicCatalogPromise;
    }

    const sb = getSupabaseClient();
    if (!sb) {
      return {
        catalog: {
          plans: DEFAULT_PUBLIC_PLANS,
          branding: DEFAULT_PUBLIC_BRANDING,
        },
        fromDatabase: false,
      };
    }

    let promise!: Promise<{ catalog: PublicSaasCatalog; fromDatabase: boolean }>;
    promise = (async () => {
      try {
        const { data, error } = await sb.rpc('get_public_saas_catalog');
        if (error || !data) {
          const fallback = {
            catalog: {
              plans: DEFAULT_PUBLIC_PLANS,
              branding: DEFAULT_PUBLIC_BRANDING,
            },
            fromDatabase: false,
          };
          cachedPublicCatalog = {
            fetchedAt: Date.now(),
            ttlMs: PUBLIC_CATALOG_ERROR_TTL_MS,
            value: fallback,
          };
          return fallback;
        }

        const parsed = data as PublicSaasCatalog;
        const plans = Array.isArray(parsed.plans) ? parsed.plans.map(normalizePublicPlan) : [];
        const result = {
          catalog: {
            plans,
            branding: parsed.branding ?? DEFAULT_PUBLIC_BRANDING,
          },
          fromDatabase: true,
        };
        cachedPublicCatalog = {
          fetchedAt: Date.now(),
          ttlMs: PUBLIC_CATALOG_TTL_MS,
          value: result,
        };
        return result;
      } finally {
        if (publicCatalogPromise === promise) {
          publicCatalogPromise = null;
        }
      }
    })();

    publicCatalogPromise = promise;
    return promise;
  },

  async submitContactInquiry(input: {
    name: string;
    email: string;
    subject: string;
    message: string;
    priority?: TicketPriority;
  }): Promise<SupportTicket> {
    const sb = getSupabaseClient();
    if (!sb) {
      throw new ServiceError('VALIDATION', 'Supabase connection is not configured.');
    }
    const { data, error } = await sb.rpc('submit_contact_inquiry', {
      p_name: input.name,
      p_email: input.email,
      p_subject: input.subject,
      p_message: input.message,
      p_priority: input.priority ?? 'medium',
    });
    if (error || !data) {
      const msg = (error as { message?: string } | null)?.message;
      throw new ServiceError('VALIDATION', msg || 'Unable to submit support inquiry.');
    }
    return data as SupportTicket;
  },
};
