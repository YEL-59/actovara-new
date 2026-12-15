/**
 * HTTP client for the live API (used when NEXT_PUBLIC_USE_MOCKS=false).
 * The session is an httpOnly cookie, so nothing secret is kept in the browser. Signed-in writes also
 * send the session's CSRF token, fetched when first needed and held in memory only.
 */
import axios, { type AxiosRequestConfig, type InternalAxiosRequestConfig } from 'axios';
import type { ApiEnvelope } from '@/types/domain';
import { API_URL } from './config';
import { ApiError, type ErrorSource } from './errors';

/** The server ended the session. */
export const SESSION_ENDED = 'actovara:session-ended';
/** The signed-in user or organisation was changed and should be read again. */
export const SESSION_CHANGED = 'actovara:session-changed';

const api = axios.create({
  baseURL: API_URL,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

const SAFE = ['get', 'head', 'options'];
/** Routes without a session. They are protected by the browser's Origin header instead. */
const PUBLIC_WRITE = /^\/(auth\/(login|forgot-password|reset-password|accept-invite)|public\/)/;

let csrf: Promise<string> | null = null;

export function clearCsrf() {
  csrf = null;
}

function csrfToken(): Promise<string> {
  csrf ??= api.get<ApiEnvelope<{ csrfToken: string }>>('/auth/csrf').then((res) => res.data.data.csrfToken);
  csrf.catch(clearCsrf);
  return csrf;
}

type Retriable = InternalAxiosRequestConfig & { retried?: boolean };

const needsToken = (config: AxiosRequestConfig) => !SAFE.includes((config.method ?? 'get').toLowerCase()) && !PUBLIC_WRITE.test(config.url ?? '');

api.interceptors.request.use(async (config) => {
  if (needsToken(config)) config.headers.set('X-CSRF-Token', await csrfToken());
  return config;
});

const announce = (name: string) => {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(name));
};

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (error instanceof ApiError) throw error;
    const config = error.config as Retriable | undefined;
    const status: number = error.response?.status ?? 0;
    const body = error.response?.data as { message?: string; errorSources?: ErrorSource[] } | undefined;

    // Another tab may have signed in again, which changes the token. Try once with a fresh one.
    if (status === 403 && config && !config.retried && needsToken(config) && /security token/i.test(body?.message ?? '')) {
      config.retried = true;
      clearCsrf();
      return api.request(config);
    }
    if (status === 401 && !/^\/(auth\/(login|me)|public\/)/.test(config?.url ?? '')) {
      clearCsrf();
      announce(SESSION_ENDED);
    }
    const fallback = status === 0 ? 'The server could not be reached. Check your connection and try again.' : error.message || 'Something went wrong';
    throw new ApiError(status, body?.message || fallback, body?.errorSources ?? []);
  },
);

async function call<T>(config: AxiosRequestConfig): Promise<ApiEnvelope<T>> {
  const res = await api.request<ApiEnvelope<T>>(config);
  if (!SAFE.includes((config.method ?? 'get').toLowerCase()) && /^\/(settings\/organisation|team\/)/.test(config.url ?? '')) announce(SESSION_CHANGED);
  return res.data;
}

export const http = {
  get: <T>(url: string, params?: object) => call<T>({ method: 'GET', url, params }),
  post: <T>(url: string, data?: unknown) => call<T>({ method: 'POST', url, data }),
  patch: <T>(url: string, data?: unknown) => call<T>({ method: 'PATCH', url, data }),
  delete: <T>(url: string) => call<T>({ method: 'DELETE', url }),
  /** multipart/form-data upload */
  upload: <T>(url: string, form: FormData) => call<T>({ method: 'POST', url, data: form, headers: { 'Content-Type': 'multipart/form-data' } }),
};

export default api;
