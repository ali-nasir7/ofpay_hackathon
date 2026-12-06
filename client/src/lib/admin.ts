/** Back-office session: admin token kept in sessionStorage (cleared when the tab closes), expires server-side after 8h. */
import { api } from './net';

const KEY = 'offlinepay:admin';

export function getAdminToken(): string | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    if (v?.token && new Date(v.expiresAt).getTime() > Date.now()) return v.token;
  } catch {
    /* ignore */
  }
  return null;
}

export const clearAdminToken = () => sessionStorage.removeItem(KEY);

export async function adminLogin(password: string): Promise<string> {
  const r = await api<{ token: string; expiresAt: string }>('/api/admin/login', { body: { password } });
  sessionStorage.setItem(KEY, JSON.stringify(r));
  return r.token;
}

export const isAuthError = (e: any) => e?.status === 401;
