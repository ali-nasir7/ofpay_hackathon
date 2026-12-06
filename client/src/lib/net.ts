import { useEffect, useState } from 'react';

const KEY = 'offlinepay:simulateOffline';
const listeners = new Set<() => void>();

export const isSimulatedOffline = () => localStorage.getItem(KEY) === '1';
export function setSimulatedOffline(v: boolean) {
  localStorage.setItem(KEY, v ? '1' : '0');
  listeners.forEach((l) => l());
}
export const isOnline = () => navigator.onLine && !isSimulatedOffline();

export function useOnline() {
  const [online, setOnline] = useState(isOnline());
  useEffect(() => {
    const up = () => setOnline(isOnline());
    window.addEventListener('online', up);
    window.addEventListener('offline', up);
    window.addEventListener('storage', up);
    listeners.add(up);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', up);
      window.removeEventListener('storage', up);
      listeners.delete(up);
    };
  }, []);
  return online;
}

const API_KEY = "offlinepay:apiBase";
/** Backend base URL. Empty = same origin (web dev via Vite proxy). APK default comes from VITE_API_BASE. */
export const getApiBase = () => (localStorage.getItem(API_KEY) ?? import.meta.env.VITE_API_BASE ?? "").replace(/\/+$/, "");
export const setApiBase = (v: string) => (v.trim() ? localStorage.setItem(API_KEY, v.trim()) : localStorage.removeItem(API_KEY));

export class OfflineError extends Error {
  constructor() {
    super('You are offline');
  }
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; token?: string } = {}): Promise<T> {
  if (!isOnline()) throw new OfflineError();
  let res: Response;
  try {
    res = await fetch(getApiBase() + path, {
      method: opts.method ?? (opts.body ? 'POST' : 'GET'),
      headers: {
        'Content-Type': 'application/json',
        ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new Error(`Server unreachable (${getApiBase() || 'same origin'})`);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { status: res.status, data });
  return data as T;
}

export const pkr = (paisa: number) =>
  'PKR ' + (paisa / 100).toLocaleString('en-PK', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

export async function notify(title: string, body: string) {
  try {
    navigator.vibrate?.([120, 60, 120]);
    if ('Notification' in window && Notification.permission === 'granted') {
      const reg = await navigator.serviceWorker?.getRegistration();
      if (reg) await reg.showNotification(title, { body, icon: '/icon.svg', tag: 'offlinepay' });
      else new Notification(title, { body, icon: '/icon.svg' });
    }
  } catch {
    /* notifications optional */
  }
}
