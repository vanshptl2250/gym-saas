const CHANNEL_NAME = 'gym_os_data_sync';
const STORAGE_KEY = 'gym_os_sync_ping';

interface SyncPayload {
  gymId: string;
  ts: number;
}

/**
 * Notify other open tabs in the same browser that gym data (attendance, members, payments)
 * has changed so open dashboards and attendance boards refresh without a hard reload.
 */
export function notifyGymMutation(gymId: string): void {
  if (typeof window === 'undefined' || !gymId) return;
  const payload: SyncPayload = { gymId, ts: Date.now() };
  try {
    if (typeof BroadcastChannel === 'function') {
      const ch = new BroadcastChannel(CHANNEL_NAME);
      ch.postMessage(payload);
      ch.close();
    }
  } catch {
    // Ignore BroadcastChannel restriction in private/restricted tabs.
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage write failure.
  }
}

export function subscribeGymMutation(gymId: string, onMutated: () => void): () => void {
  if (typeof window === 'undefined' || !gymId) return () => {};

  let channel: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel === 'function') {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = (event: MessageEvent<SyncPayload>) => {
        if (event.data?.gymId === gymId) {
          onMutated();
        }
      };
    }
  } catch {
    channel = null;
  }

  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY || !event.newValue) return;
    try {
      const parsed = JSON.parse(event.newValue) as Partial<SyncPayload>;
      if (parsed.gymId === gymId) {
        onMutated();
      }
    } catch {
      // Ignore malformed storage payload.
    }
  };

  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener('storage', onStorage);
    try {
      channel?.close();
    } catch {
      // Ignore channel close errors.
    }
  };
}
