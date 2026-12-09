export interface NominatimSearchResult {
  id: string;
  label: string;
  lat: number;
  lng: number;
}

export interface ReverseGeocodeResponse {
  address: string;
  geocoded: boolean;
  cached: boolean;
  error: string | null;
}

export interface SearchGeocodeResponse {
  results: NominatimSearchResult[];
  cached: boolean;
  error: string | null;
}

interface NominatimAddressParts {
  house_number?: string;
  road?: string;
  neighbourhood?: string;
  suburb?: string;
  city?: string;
  town?: string;
  village?: string;
  county?: string;
  state_district?: string;
  state?: string;
  postcode?: string;
  country?: string;
}

interface NominatimApiItem {
  place_id?: number;
  display_name?: string;
  lat?: string;
  lon?: string;
  address?: NominatimAddressParts;
}

const NOMINATIM_BASE_URL = 'https://nominatim.openstreetmap.org';
// Public Nominatim policy requires <= 1 request/second; keep a 1.1s buffer between live requests.
const MIN_REQUEST_INTERVAL_MS = 1100;
const REQUEST_TIMEOUT_MS = 9000;

const reverseCache = new Map<string, string>();
const searchCache = new Map<string, NominatimSearchResult[]>();

let lastRequestTimestamp = 0;
let rateLimitQueue: Promise<void> = Promise.resolve();

export function formatCoordinates(lat: number, lng: number): string {
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

function getReverseCacheKey(lat: number, lng: number): string {
  // ~11m grid precision prevents redundant requests from tiny GPS or drag jitter
  return `${lat.toFixed(4)},${lng.toFixed(4)}`;
}

export function formatReadableAddress(item: NominatimApiItem): string {
  const parts = item.address;
  if (parts) {
    const street = [parts.house_number, parts.road].filter(Boolean).join(' ');
    const locality =
      parts.neighbourhood ||
      parts.suburb ||
      parts.village ||
      parts.town ||
      parts.city;
    const cityOrDistrict =
      parts.city || parts.town || parts.village || parts.state_district;
    const region = [parts.state, parts.postcode].filter(Boolean).join(' ');

    const segments = [street, locality, cityOrDistrict, region, parts.country]
      .map((s) => s?.trim())
      .filter((s): s is string => Boolean(s));

    // Deduplicate consecutive identical segments (e.g. locality === city)
    const uniqueSegments = segments.filter(
      (seg, idx) => idx === 0 || seg.toLowerCase() !== segments[idx - 1].toLowerCase()
    );

    if (uniqueSegments.length >= 2) {
      return uniqueSegments.join(', ');
    }
  }

  return (item.display_name || '').trim();
}

function scheduleRateLimited<T>(
  task: () => Promise<T>,
  signal?: AbortSignal
): Promise<T> {
  const next = rateLimitQueue.then(async () => {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    const elapsed = Date.now() - lastRequestTimestamp;
    const waitMs = Math.max(0, MIN_REQUEST_INTERVAL_MS - elapsed);
    if (waitMs > 0) {
      await new Promise<void>((resolve, reject) => {
        const timer = globalThis.setTimeout(() => {
          signal?.removeEventListener('abort', onAbort);
          resolve();
        }, waitMs);
        const onAbort = () => {
          globalThis.clearTimeout(timer);
          reject(new DOMException('Aborted', 'AbortError'));
        };
        signal?.addEventListener('abort', onAbort, { once: true });
      });
    }
    lastRequestTimestamp = Date.now();
    return task();
  });

  // Keep queue chain alive even if a single task rejects/aborts
  rateLimitQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

async function fetchNominatimJson<T>(
  url: string,
  signal?: AbortSignal
): Promise<T> {
  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(
    () => controller.abort(),
    REQUEST_TIMEOUT_MS
  );
  const onExternalAbort = () => controller.abort();
  signal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    const response = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
      },
    });

    if (response.status === 429) {
      throw new Error(
        'OpenStreetMap address lookup is temporarily rate-limited. Coordinates remain saved—please try again in a moment.'
      );
    }
    if (!response.ok) {
      throw new Error(
        `Address lookup returned HTTP ${response.status}. Coordinates remain saved.`
      );
    }

    return (await response.json()) as T;
  } finally {
    globalThis.clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onExternalAbort);
  }
}

export async function reverseGeocodeWithNominatim(
  lat: number,
  lng: number,
  options?: { signal?: AbortSignal }
): Promise<ReverseGeocodeResponse> {
  const fallback = formatCoordinates(lat, lng);
  const cacheKey = getReverseCacheKey(lat, lng);

  const cachedAddress = reverseCache.get(cacheKey);
  if (cachedAddress) {
    return {
      address: cachedAddress,
      geocoded: true,
      cached: true,
      error: null,
    };
  }

  try {
    const params = new URLSearchParams({
      format: 'jsonv2',
      lat: String(lat),
      lon: String(lng),
      zoom: '18',
      addressdetails: '1',
    });
    const data = await scheduleRateLimited(
      () =>
        fetchNominatimJson<NominatimApiItem>(
          `${NOMINATIM_BASE_URL}/reverse?${params.toString()}`,
          options?.signal
        ),
      options?.signal
    );

    const formatted = formatReadableAddress(data);
    if (formatted) {
      reverseCache.set(cacheKey, formatted);
      return {
        address: formatted,
        geocoded: true,
        cached: false,
        error: null,
      };
    }

    return {
      address: fallback,
      geocoded: false,
      cached: false,
      error:
        'No street address was found for this spot—saved raw GPS coordinates instead.',
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return {
        address: fallback,
        geocoded: false,
        cached: false,
        error: null,
      };
    }

    return {
      address: fallback,
      geocoded: false,
      cached: false,
      error:
        err instanceof Error
          ? err.message
          : 'OpenStreetMap address lookup failed—saved raw GPS coordinates.',
    };
  }
}

export async function searchLocationsWithNominatim(
  query: string,
  options?: { signal?: AbortSignal }
): Promise<SearchGeocodeResponse> {
  const trimmed = query.trim();
  if (trimmed.length < 3) {
    return {
      results: [],
      cached: true,
      error: 'Enter at least 3 characters to search a location.',
    };
  }

  const cacheKey = trimmed.toLowerCase();
  const cachedResults = searchCache.get(cacheKey);
  if (cachedResults) {
    return {
      results: cachedResults,
      cached: true,
      error: null,
    };
  }

  try {
    const params = new URLSearchParams({
      format: 'jsonv2',
      q: trimmed,
      limit: '5',
      addressdetails: '1',
    });
    const items = await scheduleRateLimited(
      () =>
        fetchNominatimJson<NominatimApiItem[]>(
          `${NOMINATIM_BASE_URL}/search?${params.toString()}`,
          options?.signal
        ),
      options?.signal
    );

    const results: NominatimSearchResult[] = items
      .map((item, idx) => {
        const lat = Number(item.lat);
        const lng = Number(item.lon);
        const label = formatReadableAddress(item);
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || !label) {
          return null;
        }
        return {
          id: String(item.place_id ?? `${lat}_${lng}_${idx}`),
          label,
          lat: Number(lat.toFixed(6)),
          lng: Number(lng.toFixed(6)),
        };
      })
      .filter((entry): entry is NominatimSearchResult => entry !== null);

    searchCache.set(cacheKey, results);
    return {
      results,
      cached: false,
      error:
        results.length === 0
          ? 'No matching places found on OpenStreetMap. Try a nearby street, landmark, or tap the map.'
          : null,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { results: [], cached: false, error: null };
    }

    return {
      results: [],
      cached: false,
      error:
        err instanceof Error
          ? err.message
          : 'Unable to search OpenStreetMap right now. Tap the map or enter the address manually.',
    };
  }
}

export function clearNominatimCachesForTest(): void {
  reverseCache.clear();
  searchCache.clear();
}
