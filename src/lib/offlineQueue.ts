import type { OfflineTransactionPayload } from '../types/finance';

const STORAGE_KEY = 'krt_offline_tx_queue_v1';

export function readOfflineQueue(householdId?: string): OfflineTransactionPayload[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as OfflineTransactionPayload[];
    if (!Array.isArray(parsed)) return [];
    return householdId
      ? parsed.filter((item) => item.householdId === householdId)
      : parsed;
  } catch {
    return [];
  }
}

export function enqueueOfflineTransaction(item: OfflineTransactionPayload): void {
  const all = readOfflineQueue();
  if (all.some((existing) => existing.id === item.id)) {
    return; // Prevent duplicate queue entries for the same unique ID
  }
  all.push(item);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
}

export function removeOfflineTransaction(txId: string): void {
  const all = readOfflineQueue().filter((item) => item.id !== txId);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
}

export function clearOfflineQueueForHousehold(householdId: string): void {
  const remaining = readOfflineQueue().filter((item) => item.householdId !== householdId);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(remaining));
}
