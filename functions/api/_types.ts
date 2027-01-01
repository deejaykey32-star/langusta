export interface Env {
  DB: D1Database;
  AI?: Ai;
}

export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...CORS_HEADERS,
    },
  });
}

export function optionsResponse(): Response {
  return new Response(null, {
    status: 204,
    headers: CORS_HEADERS,
  });
}

export function normalizeSyncCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (cleaned.length < 4 || cleaned.length > 64) return null;
  return cleaned;
}

export function normalizeBookId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toLowerCase();
  if (!/^[a-z0-9]{1,10}$/.test(cleaned)) return null;
  return cleaned;
}

export function normalizeChapter(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isInteger(raw)) return null;
  if (raw < 1 || raw > 150) return null;
  return raw;
}

export function normalizeSelectedDay(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isInteger(raw)) return 1;
  return Math.max(1, Math.min(1460, raw));
}

export function isValidIsoDate(raw: unknown): raw is string {
  return typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw);
}

export const VALID_PLAN_MODES = [
  '4year',
  '1year',
  'chronological',
  'canonical',
  'mcheyne',
  'balanced_4',
  'nt_psalms_180',
  'nt_90',
  'e100',
] as const;

export function normalizePlanMode(raw: unknown): string {
  if (typeof raw === 'string' && (VALID_PLAN_MODES as readonly string[]).includes(raw)) {
    return raw;
  }
  return '4year';
}
