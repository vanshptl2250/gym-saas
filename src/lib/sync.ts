import type { Attendance } from '../types/domain';

const CHANNEL_NAME = 'gym_os_data_sync';
const STORAGE_KEY = 'gym_os_sync_ping';

export const SYNC_TAB_ID =
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `tab_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

export type SyncMutationKind = 'attendance_upsert' | 'attendance_delete' | 'dataset';

export interface GymSyncMutation {
  gymId: string;
  senderId: string;
  ts: number;
  kind: SyncMutationKind;
  attendance?: Attendance;
  deletedAttendanceId?: string;
}

export type SyncMutationDetail =
  | { kind: 'attendance_upsert'; attendance: Attendance }
  | { kind: 'attendance_delete'; deletedAttendanceId: string }
  | { kind?: 'dataset' };

export function shouldHandleSyncPayload(
  payload: Partial<GymSyncMutation> | null | undefined,
  expectedGymId: string,
  currentTabId: string = SYNC_TAB_ID,
): payload is GymSyncMutation {
  if (!payload || !expectedGymId) return false;
  if (payload.gymId !== expectedGymId) return false;
  // BroadcastChannel delivers across separate instances even in the same tab.
  if (payload.senderId && payload.senderId === currentTabId) return false;
  return true;
}

/**
 * Notify other open tabs in the same browser that gym data (attendance, members, payments)
 * has changed so open dashboards and attendance boards update immediately without self-echo.
 */
export function notifyGymMutation(gymId: string, detail?: SyncMutationDetail): void {
  if (typeof window === 'undefined' || !gymId) return;
  const payload: GymSyncMutation = {
    gymId,
    senderId: SYNC_TAB_ID,
    ts: Date.now(),
    kind: detail?.kind ?? 'dataset',
    attendance: detail?.kind === 'attendance_upsert' ? detail.attendance : undefined,
    deletedAttendanceId:
      detail?.kind === 'attendance_delete' ? detail.deletedAttendanceId : undefined,
  };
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

export function subscribeGymMutation(
  gymId: string,
  onMutated: (payload: GymSyncMutation) => void,
): () => void {
  if (typeof window === 'undefined' || !gymId) return () => {};

  let channel: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel === 'function') {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = (event: MessageEvent<Partial<GymSyncMutation>>) => {
        if (shouldHandleSyncPayload(event.data, gymId)) {
          onMutated(event.data);
        }
      };
    }
  } catch {
    channel = null;
  }

  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY || !event.newValue) return;
    try {
      const parsed = JSON.parse(event.newValue) as Partial<GymSyncMutation>;
      if (shouldHandleSyncPayload(parsed, gymId)) {
        onMutated(parsed);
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
