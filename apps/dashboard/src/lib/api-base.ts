/**
 * API origin, set at build time. Kept free of imports so the embed bundle can
 * use it without pulling in the dashboard's authenticated client.
 * (`import.meta.env` is absent when a module runs outside Vite, as in the tests.)
 */
export const API_BASE = ((import.meta.env as Record<string, string | undefined> | undefined)?.VITE_API_BASE_URL) || '';
