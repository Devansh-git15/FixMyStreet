// src/theme/colors.ts
export const Colors = {
  brand: {
    50:  '#eff6ff',
    100: '#dbeafe',
    200: '#bfdbfe',
    300: '#93c5fd',
    400: '#60a5fa',
    500: '#3b82f6',
    600: '#2563eb',
    700: '#1d4ed8',
    800: '#1e40af',
    900: '#1e3a8a',
    950: '#172554',
  },
  slate: {
    50:  '#f8fafc',
    100: '#f1f5f9',
    200: '#e2e8f0',
    300: '#cbd5e1',
    400: '#94a3b8',
    500: '#64748b',
    600: '#475569',
    700: '#334155',
    800: '#1e293b',
    900: '#0f172a',
    950: '#020617',
  },
  green:  { 50: '#f0fdf4', 100: '#dcfce7', 500: '#22c55e', 600: '#16a34a' },
  yellow: { 50: '#fefce8', 400: '#facc15', 500: '#eab308' },
  red:    { 50: '#fef2f2', 100: '#fee2e2', 400: '#f87171', 500: '#ef4444', 600: '#dc2626' },
  orange: { 400: '#fb923c', 500: '#f97316' },
  purple: { 500: '#a855f7', 600: '#9333ea' },
  white: '#ffffff',
  black: '#000000',
};

export const StatusColors: Record<string, { bg: string; text: string; dot: string }> = {
  'Pending':     { bg: '#fef9c3', text: '#854d0e', dot: '#eab308' },
  'In Progress': { bg: '#dbeafe', text: '#1e40af', dot: '#3b82f6' },
  'Resolved':    { bg: '#dcfce7', text: '#14532d', dot: '#22c55e' },
  'Rejected':    { bg: '#fee2e2', text: '#7f1d1d', dot: '#ef4444' },
};
