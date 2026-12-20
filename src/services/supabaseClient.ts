import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const supabasePublishableKey =
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim() ?? '';

export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);
export const configuredSupabaseUrl = supabaseUrl;

export const USER_AUTH_STORAGE_KEY = 'gym_os_user_auth';
export const PLATFORM_ADMIN_AUTH_STORAGE_KEY = 'gym_os_platform_admin_auth';

interface RecoveryUrlState {
  isRecovery: boolean;
  tokenHash: string | null;
  isAdminPath: boolean;
}

function readInitialRecoveryState(): RecoveryUrlState {
  if (typeof window === 'undefined') {
    return { isRecovery: false, tokenHash: null, isAdminPath: false };
  }
  const search = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const typeParam = (hash.get('type') || search.get('type') || '').toLowerCase();
  const tokenHash = search.get('token_hash') || hash.get('token_hash');
  const pathLower = window.location.pathname.toLowerCase();
  const isAdminPath =
    pathLower === '/platform-admin' ||
    pathLower.startsWith('/platform-admin/') ||
    window.location.port === '5174';
  const isResetPath =
    pathLower.endsWith('/forgot-password') || pathLower.endsWith('/reset-password');
  const hasPkceCodeOnResetPath = Boolean(isResetPath && search.get('code'));
  const isRecovery = typeParam === 'recovery' || hasPkceCodeOnResetPath;
  return {
    isRecovery,
    tokenHash: typeParam === 'recovery' && tokenHash ? tokenHash : null,
    isAdminPath,
  };
}

const initialRecovery = readInitialRecoveryState();

let userRecoveryPending = !initialRecovery.isAdminPath && initialRecovery.isRecovery;
let userRecoveryTokenHash = !initialRecovery.isAdminPath ? initialRecovery.tokenHash : null;
const userRecoveryListeners = new Set<() => void>();

let adminRecoveryPending = initialRecovery.isAdminPath && initialRecovery.isRecovery;
let adminRecoveryTokenHash = initialRecovery.isAdminPath ? initialRecovery.tokenHash : null;
const adminRecoveryListeners = new Set<() => void>();

let cachedUserClient: SupabaseClient | null = null;
let cachedAdminClient: SupabaseClient | null = null;

function notifyListeners(listeners: Set<() => void>): void {
  for (const listener of listeners) {
    listener();
  }
}

function urlHasRecoveryParam(): boolean {
  if (typeof window === 'undefined') return false;
  const search = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  return (hash.get('type') || search.get('type') || '').toLowerCase() === 'recovery';
}

export function isUserRecoveryPending(): boolean {
  return userRecoveryPending || urlHasRecoveryParam();
}

export function subscribeUserRecovery(listener: () => void): () => void {
  userRecoveryListeners.add(listener);
  return () => {
    userRecoveryListeners.delete(listener);
  };
}

export function clearUserRecoveryPending(): void {
  userRecoveryPending = false;
  userRecoveryTokenHash = null;
  cleanRecoveryParamsFromUrl();
}

export function isAdminRecoveryPending(): boolean {
  return adminRecoveryPending || urlHasRecoveryParam();
}

export function subscribeAdminRecovery(listener: () => void): () => void {
  adminRecoveryListeners.add(listener);
  return () => {
    adminRecoveryListeners.delete(listener);
  };
}

export function clearAdminRecoveryPending(): void {
  adminRecoveryPending = false;
  adminRecoveryTokenHash = null;
  cleanRecoveryParamsFromUrl();
}

function cleanRecoveryParamsFromUrl(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    let changed = false;
    for (const key of ['code', 'token_hash', 'type', 'error', 'error_code', 'error_description']) {
      if (url.searchParams.has(key)) {
        url.searchParams.delete(key);
        changed = true;
      }
    }
    if (url.hash.includes('type=recovery') || url.hash.includes('access_token=')) {
      url.hash = '';
      changed = true;
    }
    if (changed) {
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    }
  } catch {
    // Ignore history API errors.
  }
}

async function consumeOtpTokenHashIfPresent(
  client: SupabaseClient,
  kind: 'user' | 'admin',
): Promise<string | null> {
  const tokenHash = kind === 'user' ? userRecoveryTokenHash : adminRecoveryTokenHash;
  if (!tokenHash) return null;
  if (kind === 'user') {
    userRecoveryTokenHash = null;
  } else {
    adminRecoveryTokenHash = null;
  }
  const { error } = await client.auth.verifyOtp({
    token_hash: tokenHash,
    type: 'recovery',
  });
  cleanRecoveryParamsFromUrl();
  if (error) {
    return error.message || 'This password reset link is invalid or has expired.';
  }
  return null;
}

export async function consumeUserRecoveryTokenHash(): Promise<string | null> {
  const sb = getSupabaseClient();
  if (!sb) return null;
  return consumeOtpTokenHashIfPresent(sb, 'user');
}

export async function consumeAdminRecoveryTokenHash(): Promise<string | null> {
  const sb = getAdminSupabaseClient();
  if (!sb) return null;
  return consumeOtpTokenHashIfPresent(sb, 'admin');
}

/**
 * Isolated Supabase client for the public marketing & gym owner/staff user website.
 */
export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) {
    return null;
  }
  if (!cachedUserClient) {
    cachedUserClient = createClient(supabaseUrl, supabasePublishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: USER_AUTH_STORAGE_KEY,
      },
    });
    cachedUserClient.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        userRecoveryPending = true;
        notifyListeners(userRecoveryListeners);
      }
    });
  }
  return cachedUserClient;
}

/**
 * Completely isolated Supabase client for the standalone Platform Admin website.
 * Uses a separate browser auth storage key so user and platform admin sessions never mix.
 */
export function getAdminSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) {
    return null;
  }
  if (!cachedAdminClient) {
    cachedAdminClient = createClient(supabaseUrl, supabasePublishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: PLATFORM_ADMIN_AUTH_STORAGE_KEY,
      },
    });
    cachedAdminClient.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        adminRecoveryPending = true;
        notifyListeners(adminRecoveryListeners);
      }
    });
  }
  return cachedAdminClient;
}

/**
 * Isolated non-persisting auth client used when provisioning a staff or owner account
 * without replacing the current browser session.
 */
export function createEphemeralAuthClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) {
    return null;
  }
  return createClient(supabaseUrl, supabasePublishableKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: 'gym_os_staff_provision_ephemeral',
    },
  });
}
