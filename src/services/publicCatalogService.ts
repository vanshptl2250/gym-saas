import type {
  PublicBranding,
  PublicSaasCatalog,
  SaasPlan,
  SupportTicket,
  TicketPriority,
} from '../types/platform';
import { ServiceError } from './projections';
import { getSupabaseClient } from './supabaseClient';

// Fail closed: never expose hard-coded obsolete plans, prices, or free-trial flags
// if the live catalog request fails.
export const DEFAULT_PUBLIC_PLANS: SaasPlan[] = [];

const DEFAULT_PUBLIC_BRANDING: PublicBranding = {
  platform_name: 'GYM OS',
  support_email: '4tech.support222@gmail.com',
  currency: 'INR',
  maintenance_mode: false,
  platform_status: 'operational',
  app_version: '1.0.0',
  trial_enabled: false,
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
