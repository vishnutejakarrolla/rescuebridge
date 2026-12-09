const TOKEN_STORAGE_KEY = 'rescuebridge.reporter_token.v1';

let memoryToken: string | null = null;

function generateSecureToken(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `rb_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `rb_${hex}`;
  }
  return `rb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 14)}`;
}

export function getOrCreateReporterToken(): string {
  if (typeof window === 'undefined') {
    return 'rb_ssr_placeholder_token_0000';
  }
  if (memoryToken) return memoryToken;

  try {
    const existing = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    if (existing && /^[A-Za-z0-9_-]{16,128}$/.test(existing)) {
      memoryToken = existing;
      return existing;
    }
    const fresh = generateSecureToken();
    window.localStorage.setItem(TOKEN_STORAGE_KEY, fresh);
    memoryToken = fresh;
    return fresh;
  } catch {
    const fresh = generateSecureToken();
    memoryToken = fresh;
    return fresh;
  }
}

export function getReporterAuthHeaders(): Record<string, string> {
  return {
    'X-RescueBridge-Reporter-Token': getOrCreateReporterToken(),
  };
}

export function generateClientSubmissionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `sub_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `sub_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}
