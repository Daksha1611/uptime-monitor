import { isDemo } from './demo/flag.js';
import { createMockApi } from './demo/mockApi.js';
import { ApiError } from './errors.js';

export { ApiError };

const API_BASE =import.meta.env.VITE_API_URL || '/api';
const TOKEN_KEY = 'uptime.token';

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

let onUnauthorized = () => {};
/** Lets the auth context log the user out when any request gets a 401. */
export function setUnauthorizedHandler(fn) {
  onUnauthorized = fn;
}

async function request(path, { method = 'GET', body } = {}) {
  const headers = {};
  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Check that the API is running.');
  }

  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && token) onUnauthorized();
    throw new ApiError(res.status, data.error || `Request failed (${res.status})`, data.details);
  }
  return data;
}

const httpApi = {
  register: (body) => request('/auth/register', { method: 'POST', body }),
  login: (body) => request('/auth/login', { method: 'POST', body }),
  me: () => request('/auth/me'),
  getStatus: (slug) => request(`/status/${encodeURIComponent(slug)}`),

  listMonitors: () => request('/monitors'),
  getMonitor: (id) => request(`/monitors/${id}`),
  createMonitor: (body) => request('/monitors', { method: 'POST', body }),
  updateMonitor: (id, body) => request(`/monitors/${id}`, { method: 'PATCH', body }),
  deleteMonitor: (id) => request(`/monitors/${id}`, { method: 'DELETE' }),
  runCheck: (id) => request(`/monitors/${id}/check`, { method: 'POST' }),
  listChecks: (id, limit = 50) => request(`/monitors/${id}/checks?limit=${limit}`),
  listIncidents: (id) => request(`/monitors/${id}/incidents`),
};

export const api = isDemo ? createMockApi() : httpApi;
