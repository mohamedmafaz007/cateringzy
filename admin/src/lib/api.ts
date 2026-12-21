export const API_BASE_URL =
  process.env.NEXT_PUBLIC_USE_DIRECT_API === 'true'
    ? (process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:3000/api/v1').replace(/\/+$/, '')
    : '/api/backend';

export interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  timestamp?: string;
}

export interface PaginatedMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResult<T> {
  items: T[];
  meta: PaginatedMeta;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const TOKEN_STORAGE_KEY = 'cateringzy_admin_session';

export interface StoredAdminSession {
  accessToken: string;
  refreshToken: string;
  user: {
    id: string;
    role: string;
    mobileNumber: string;
    email?: string | null;
    status: string;
  };
}

export function loadSession(): StoredAdminSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(TOKEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredAdminSession;
    if (!parsed?.accessToken || !parsed?.refreshToken || parsed.user?.role !== 'ADMIN') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveSession(session: StoredAdminSession | null) {
  if (typeof window === 'undefined') return;
  if (!session) {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    return;
  }
  sessionStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(session));
}

let refreshInFlight: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;
  const current = loadSession();
  if (!current?.refreshToken) return null;

  refreshInFlight = (async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: current.refreshToken }),
      });
      if (!res.ok) {
        saveSession(null);
        return null;
      }
      const json = (await res.json()) as ApiEnvelope<{
        accessToken: string;
        refreshToken: string;
      }>;
      const next: StoredAdminSession = {
        ...current,
        accessToken: json.data.accessToken,
        refreshToken: json.data.refreshToken,
      };
      saveSession(next);
      return next.accessToken;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

export function buildQuery(params: Record<string, string | number | boolean | undefined | null>) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    qs.set(k, String(v));
  }
  const str = qs.toString();
  return str ? `?${str}` : '';
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { skipAuth?: boolean; _retried?: boolean } = {},
): Promise<T> {
  const { skipAuth, _retried, ...fetchOpts } = options;
  const session = loadSession();
  const headers = new Headers(fetchOpts.headers);
  if (!headers.has('Content-Type') && fetchOpts.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (!skipAuth && session?.accessToken) {
    headers.set('Authorization', `Bearer ${session.accessToken}`);
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      ...fetchOpts,
      headers,
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(
      'Unable to connect to the Cateringzy API server. Please check your internet connection and try again.',
      0,
    );
  }

  if (res.status === 401 && !skipAuth && !_retried && !path.includes('/auth/login')) {
    const nextToken = await refreshAccessToken();
    if (nextToken) {
      return apiFetch<T>(path, { ...options, _retried: true });
    }
    saveSession(null);
    if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
      window.location.href = '/login?expired=1';
    }
  }

  let body: unknown = null;
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    body = await res.json();
  } else {
    body = await res.text();
  }

  if (!res.ok) {
    const errObj = body as { message?: string | string[] } | null;
    const msg = Array.isArray(errObj?.message)
      ? errObj!.message.join(', ')
      : errObj?.message || `Request failed (${res.status})`;
    throw new ApiError(msg, res.status);
  }

  if (body && typeof body === 'object' && 'data' in (body as Record<string, unknown>)) {
    return (body as ApiEnvelope<T>).data;
  }
  return body as T;
}

export async function downloadCsvExport(entity: string) {
  const session = loadSession();
  const res = await fetch(`${API_BASE_URL}/admin/exports/${entity}`, {
    headers: session?.accessToken ? { Authorization: `Bearer ${session.accessToken}` } : {},
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new ApiError(`Export failed (${res.status})`, res.status);
  }
  const blob = await res.blob();
  const disposition = res.headers.get('content-disposition') || '';
  const match = /filename="([^"]+)"/.exec(disposition);
  const filename = match?.[1] || `cateringzy-${entity}.csv`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

