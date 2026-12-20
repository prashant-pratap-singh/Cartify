// Single entry point for talking to the Cartify API.
const BASE = `${import.meta.env.VITE_API_URL || ''}/api`;
export const SESSION_KEY = 'userInfo';
export const SESSION_EXPIRED_EVENT = 'cartify:session-expired';

export class ApiError extends Error {
  constructor(message, status, code, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getStoredSession() {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY));
  } catch {
    return null;
  }
}

/**
 * @param {string} path  e.g. '/products?page=2'
 * @param {{ method?: string, body?: object|FormData, signal?: AbortSignal }} [options]
 */
export async function api(path, { method = 'GET', body, signal } = {}) {
  const session = getStoredSession();
  const headers = {};
  if (session?.token) headers.Authorization = `Bearer ${session.token}`;

  let payload;
  if (body instanceof FormData) {
    payload = body; // browser sets the multipart boundary
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(`${BASE}${path}`, { method, headers, body: payload, signal });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError('Could not reach the server. Check your connection and try again.', 0, 'NETWORK');
  }

  const isJson = res.headers.get('content-type')?.includes('application/json');
  const data = isJson ? await res.json().catch(() => null) : null;

  if (!res.ok) {
    const error = new ApiError(data?.message || `Request failed (${res.status})`, res.status, data?.code, data?.details);
    // Our token was rejected (expired, revoked by a password change, account deleted).
    if (res.status === 401 && session?.token) {
      window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT, { detail: error }));
    }
    throw error;
  }
  return data;
}

/** Build a query string from an object, skipping empty values. */
export function toQuery(params) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') qs.set(k, v);
  });
  const s = qs.toString();
  return s ? `?${s}` : '';
}
