import { apiUrl } from './apiBase';

export type EmergencyServiceCategory =
  | 'hospital'
  | 'clinic'
  | 'fire_station'
  | 'police';

export interface NearbyEmergencyService {
  id: string;
  name: string;
  isUnnamedFallback: boolean;
  category: EmergencyServiceCategory;
  categoryLabel: string;
  address: string | null;
  phone: string | null;
  lat: number;
  lng: number;
  distanceMeters: number;
}

export interface NearbyServicesResponse {
  services: NearbyEmergencyService[];
  cached: boolean;
  radiusMeters: number;
  error: string | null;
}

interface OverpassElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: {
    lat?: number;
    lon?: number;
  };
  tags?: Record<string, string>;
}

interface OverpassApiResponse {
  elements?: OverpassElement[];
}

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
];

const DEFAULT_RADIUS_METERS = 5000;
const MIN_OVERPASS_INTERVAL_MS = 1200;
const OVERPASS_TIMEOUT_MS = 12000;

// Cache by ~110m grid cell (3 decimal places) to avoid repeated Overpass calls during tiny drags
const nearbyCache = new Map<string, NearbyEmergencyService[]>();

let lastOverpassTimestamp = 0;
let overpassQueue: Promise<void> = Promise.resolve();

const CATEGORY_LABELS: Record<EmergencyServiceCategory, string> = {
  hospital: 'Hospital',
  clinic: 'Clinic',
  fire_station: 'Fire Station',
  police: 'Police Station',
};

export function calculateDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function formatDistanceLabel(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return 'Distance unknown';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

export function extractOsmAddress(tags?: Record<string, string>): string | null {
  if (!tags) return null;
  if (tags['addr:full']?.trim()) {
    return tags['addr:full'].trim();
  }
  const street = [tags['addr:housenumber'], tags['addr:street']]
    .map((v) => v?.trim())
    .filter(Boolean)
    .join(' ');
  const parts = [
    street,
    tags['addr:suburb']?.trim() || tags['addr:neighbourhood']?.trim(),
    tags['addr:city']?.trim() ||
      tags['addr:town']?.trim() ||
      tags['addr:village']?.trim(),
    tags['addr:postcode']?.trim(),
  ].filter((v): v is string => Boolean(v));

  if (parts.length === 0) return null;
  return parts.join(', ');
}

function getCacheKey(lat: number, lng: number, radiusMeters: number): string {
  return `${lat.toFixed(3)},${lng.toFixed(3)}:${radiusMeters}`;
}

function scheduleRateLimited<T>(
  task: () => Promise<T>,
  signal?: AbortSignal
): Promise<T> {
  const next = overpassQueue.then(async () => {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    const elapsed = Date.now() - lastOverpassTimestamp;
    const waitMs = Math.max(0, MIN_OVERPASS_INTERVAL_MS - elapsed);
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
    lastOverpassTimestamp = Date.now();
    return task();
  });

  overpassQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

async function queryOverpassJson(
  query: string,
  signal?: AbortSignal
): Promise<OverpassApiResponse> {
  let lastError: Error | null = null;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    const controller = new AbortController();
    const timeoutId = globalThis.setTimeout(
      () => controller.abort(),
      OVERPASS_TIMEOUT_MS
    );
    const onExternalAbort = () => controller.abort();
    signal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          Accept: 'application/json',
        },
        body: new URLSearchParams({ data: query }).toString(),
      });

      if (response.status === 429) {
        lastError = new Error(
          'OpenStreetMap Overpass service is temporarily rate-limited. Please try again in a moment.'
        );
        continue;
      }
      if (!response.ok) {
        lastError = new Error(
          `OpenStreetMap emergency data service returned HTTP ${response.status}.`
        );
        continue;
      }

      return (await response.json()) as OverpassApiResponse;
    } catch (err) {
      if (signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      lastError =
        err instanceof Error
          ? err
          : new Error('Network error reaching OpenStreetMap Overpass API.');
    } finally {
      globalThis.clearTimeout(timeoutId);
      signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  throw (
    lastError ??
    new Error('Unable to retrieve nearby emergency services from OpenStreetMap.')
  );
}

export function buildCoordinateNavigationUrl(
  targetLat: number,
  targetLng: number,
  originLat?: number | null,
  originLng?: number | null
): string {
  if (
    typeof originLat === 'number' &&
    Number.isFinite(originLat) &&
    typeof originLng === 'number' &&
    Number.isFinite(originLng)
  ) {
    return `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${originLat.toFixed(6)}%2C${originLng.toFixed(6)}%3B${targetLat.toFixed(6)}%2C${targetLng.toFixed(6)}`;
  }
  return `https://www.openstreetmap.org/?mlat=${targetLat.toFixed(6)}&mlon=${targetLng.toFixed(6)}#map=16/${targetLat.toFixed(6)}/${targetLng.toFixed(6)}`;
}

export async function fetchNearbyEmergencyServices(
  lat: number,
  lng: number,
  options?: { radiusMeters?: number; signal?: AbortSignal }
): Promise<NearbyServicesResponse> {
  const radiusMeters = options?.radiusMeters ?? DEFAULT_RADIUS_METERS;
  const cacheKey = getCacheKey(lat, lng, radiusMeters);

  const cachedList = nearbyCache.get(cacheKey);
  if (cachedList) {
    // Recompute exact straight-line distance from current pin coordinates
    const rescored = cachedList
      .map((s) => ({
        ...s,
        distanceMeters: calculateDistanceMeters(lat, lng, s.lat, s.lng),
      }))
      .sort((a, b) => a.distanceMeters - b.distanceMeters);

    return {
      services: rescored,
      cached: true,
      radiusMeters,
      error: null,
    };
  }

  // Prefer same-origin Express proxy (adds required OSM User-Agent + shared cache + Overpass/Nominatim fallback)
  if (typeof window !== 'undefined') {
    try {
      const apiRes = await fetch(
        apiUrl(
          `/api/maps/nearby-services?lat=${encodeURIComponent(
            lat.toFixed(5)
          )}&lng=${encodeURIComponent(lng.toFixed(5))}`
        ),
        { signal: options?.signal }
      );
      if (apiRes.ok) {
        const payload = (await apiRes.json()) as {
          services?: NearbyEmergencyService[];
          radiusMeters?: number;
        };
        if (Array.isArray(payload.services)) {
          nearbyCache.set(cacheKey, payload.services);
          return {
            services: payload.services,
            cached: false,
            radiusMeters: payload.radiusMeters ?? radiusMeters,
            error: null,
          };
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return {
          services: [],
          cached: false,
          radiusMeters,
          error: null,
        };
      }
      // Fall through cleanly to direct Overpass client query
    }
  }

  const query = `[out:json][timeout:10];
(
  nwr["amenity"~"^(hospital|clinic|fire_station|police)$"](around:${radiusMeters},${lat.toFixed(5)},${lng.toFixed(5)});
);
out center tags 60;`;

  try {
    const data = await scheduleRateLimited(
      () => queryOverpassJson(query, options?.signal),
      options?.signal
    );

    if ((data as { error?: string }).error) {
      return {
        services: [],
        cached: false,
        radiusMeters,
        error:
          'OpenStreetMap Overpass query was rejected or rate-limited. Please try again later.',
      };
    }

    const elements = Array.isArray(data.elements) ? data.elements : [];
    const seen = new Set<string>();
    const services: NearbyEmergencyService[] = [];

    for (const el of elements) {
      const elLat = el.lat ?? el.center?.lat;
      const elLng = el.lon ?? el.center?.lon;
      const amenity = el.tags?.amenity as EmergencyServiceCategory | undefined;
      if (
        typeof elLat !== 'number' ||
        typeof elLng !== 'number' ||
        !Number.isFinite(elLat) ||
        !Number.isFinite(elLng) ||
        !amenity ||
        !(amenity in CATEGORY_LABELS)
      ) {
        continue;
      }

      const uniqueId = `${el.type}_${el.id}`;
      if (seen.has(uniqueId)) continue;
      seen.add(uniqueId);

      const rawName = el.tags?.name?.trim() || el.tags?.['name:en']?.trim() || '';
      const categoryLabel = CATEGORY_LABELS[amenity];
      const address = extractOsmAddress(el.tags);
      const phone =
        el.tags?.phone?.trim() || el.tags?.['contact:phone']?.trim() || null;

      services.push({
        id: uniqueId,
        name: rawName || `Unnamed ${categoryLabel} (OpenStreetMap)`,
        isUnnamedFallback: !rawName,
        category: amenity,
        categoryLabel,
        address,
        phone,
        lat: Number(elLat.toFixed(6)),
        lng: Number(elLng.toFixed(6)),
        distanceMeters: calculateDistanceMeters(lat, lng, elLat, elLng),
      });
    }

    services.sort((a, b) => a.distanceMeters - b.distanceMeters);
    nearbyCache.set(cacheKey, services);

    return {
      services,
      cached: false,
      radiusMeters,
      error: null,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return {
        services: [],
        cached: false,
        radiusMeters,
        error: null,
      };
    }

    return {
      services: [],
      cached: false,
      radiusMeters,
      error:
        err instanceof Error
          ? err.message
          : 'Unable to load nearby emergency services from OpenStreetMap.',
    };
  }
}

export function clearOverpassCacheForTest(): void {
  nearbyCache.clear();
}
