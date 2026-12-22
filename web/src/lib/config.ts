/**
 * Centralized API & WebSocket endpoints for NervousWalk V1.
 * Reads Vite environment variables (`VITE_API_URL`, `VITE_WS_URL`) for production (Vercel -> Render)
 * and falls back cleanly to localhost for local development.
 */

const rawApiUrl = (import.meta.env.VITE_API_URL as string | undefined)?.trim();
const rawWsUrl = (import.meta.env.VITE_WS_URL as string | undefined)?.trim();

function stripTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

function deriveWsUrl(apiBase: string): string {
  if (apiBase.startsWith('https://')) {
    return `${apiBase.replace(/^https:\/\//, 'wss://')}/ws/telemetry`;
  }
  if (apiBase.startsWith('http://')) {
    return `${apiBase.replace(/^http:\/\//, 'ws://')}/ws/telemetry`;
  }
  return 'ws://localhost:8000/ws/telemetry';
}

export const API_BASE: string = rawApiUrl ? stripTrailingSlash(rawApiUrl) : 'http://localhost:8000';
export const WS_URL: string = rawWsUrl ? stripTrailingSlash(rawWsUrl) : deriveWsUrl(API_BASE);
