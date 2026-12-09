const rawBase =
  typeof import.meta !== 'undefined' &&
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_API_BASE_URL
    ? String(
        (import.meta as unknown as { env?: Record<string, string | undefined> })
          .env?.VITE_API_BASE_URL
      )
    : '';

export const API_BASE_URL = rawBase.trim().replace(/\/$/, '');

export function apiUrl(path: string): string {
  return `${API_BASE_URL}${path}`;
}

export function apiCredentialsMode(): RequestCredentials {
  return API_BASE_URL ? 'include' : 'same-origin';
}
