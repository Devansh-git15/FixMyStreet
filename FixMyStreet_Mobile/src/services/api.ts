// src/services/api.ts
// Central API service — connects to the FixMyStreet backend
// In development, replace with your local IP address (e.g. http://192.168.1.x:3000)
// In production, replace with your deployed server URL

import AsyncStorage from '@react-native-async-storage/async-storage';

// ─── CONFIG ──────────────────────────────────────────────────────────────────
// IMPORTANT: Replace '192.168.x.x' with your actual local machine IP
// Run `ipconfig` on Windows or `ifconfig` on Mac/Linux to find it
export const BASE_URL = 'http://172.20.10.2:3000';

// ─── HELPERS ─────────────────────────────────────────────────────────────────
const getHeaders = () => ({
  'Content-Type': 'application/json',
  'Accept': 'application/json',
});

async function apiFetch(path: string, options: RequestInit = {}) {
  const url = `${BASE_URL}${path}`;
  const res = await fetch(url, {
    ...options,
    credentials: 'include',
    headers: {
      ...getHeaders(),
      ...options.headers,
    },
  });
  const data = await res.json();
  return { ok: res.ok, status: res.status, data };
}

// ─── AUTH ─────────────────────────────────────────────────────────────────────
export const authApi = {
  login: (email: string, password: string) =>
    apiFetch('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),

  signup: (body: {
    fullName: string; email: string; phone: string;
    password: string; city: string; role: string;
  }) => apiFetch('/api/auth/signup', { method: 'POST', body: JSON.stringify(body) }),

  verifyOtp: (email: string, otp: string) =>
    apiFetch('/api/auth/verify-otp', { method: 'POST', body: JSON.stringify({ email, otp }) }),

  resendOtp: (email: string) =>
    apiFetch('/api/auth/resend-otp', { method: 'POST', body: JSON.stringify({ email }) }),

  logout: () =>
    apiFetch('/api/auth/logout', { method: 'POST' }),

  me: () =>
    apiFetch('/api/auth/me'),
};

// ─── REPORTS ──────────────────────────────────────────────────────────────────
export const reportsApi = {
  getAll: () => apiFetch('/api/reports'),

  getOne: (id: number) => apiFetch(`/api/reports/${id}`),

  create: (body: {
    issueType: string; description: string; location: string;
    latitude?: string; longitude?: string; priority?: string;
    mediaBase64?: string; mediaType?: string;
  }) => apiFetch('/api/reports', { method: 'POST', body: JSON.stringify(body) }),

  updateStatus: (id: number, status: string, note?: string) =>
    apiFetch(`/api/reports/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, note }),
    }),

  getPublic: () => apiFetch('/api/reports/public'),
};

// ─── USER ─────────────────────────────────────────────────────────────────────
export const userApi = {
  updateProfile: (body: { fullName: string; phone: string; city: string }) =>
    apiFetch('/api/users/me', { method: 'PATCH', body: JSON.stringify(body) }),

  deleteAccount: () =>
    apiFetch('/api/users/me', { method: 'DELETE' }),
};

// ─── PROPERTIES ───────────────────────────────────────────────────────────────
export const propertiesApi = {
  getPublic: () => apiFetch('/api/properties/public'),
  getMine: () => apiFetch('/api/properties/mine'),
};

// ─── LOCAL SESSION STORAGE ────────────────────────────────────────────────────
export const session = {
  save: async (user: object) => {
    await AsyncStorage.setItem('fms_user', JSON.stringify(user));
  },
  get: async () => {
    const raw = await AsyncStorage.getItem('fms_user');
    return raw ? JSON.parse(raw) : null;
  },
  clear: async () => {
    await AsyncStorage.removeItem('fms_user');
  },
};
