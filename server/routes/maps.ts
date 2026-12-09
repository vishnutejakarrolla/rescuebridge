import { Router, type Request, type Response } from 'express';

export type EmergencyServiceCategory =
  | 'hospital'
  | 'clinic'
  | 'fire_station'
  | 'police';

export interface NearbyEmergencyServiceDTO {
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

const CATEGORY_LABELS: Record<EmergencyServiceCategory, string> = {
  hospital: 'Hospital',
  clinic: 'Clinic',
  fire_station: 'Fire Station',
  police: 'Police Station',
};

const OSM_USER_AGENT = 'RescueBridge-EmergencyApp/1.0 (https://rescuebridge.local)';
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

const CACHE_TTL_MS = 15 * 60 * 1000;
const MIN_UPSTREAM_INTERVAL_MS = 1100;
const MAX_RADIUS_METERS = 6000;
const MAX_CACHE_ENTRIES = 300;

interface CacheEntry {
  expiresAt: number;
  services: NearbyEmergencyServiceDTO[];
  source: 'overpass' | 'nominatim';
}

const serverCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<string, Promise<CacheEntry>>();

let lastUpstreamCallAt = 0;
let upstreamQueue: Promise<void> = Promise.resolve();

function scheduleUpstream<T>(fn: () => Promise<T>): Promise<T> {
  const next = upstreamQueue.then(async () => {
    const elapsed = Date.now() - lastUpstreamCallAt;
    const waitMs = Math.max(0, MIN_UPSTREAM_INTERVAL_MS - elapsed);
    if (waitMs > 0) {
      await new Promise((r) => setTimeout(r, waitMs));
    }
    lastUpstreamCallAt = Date.now();
    return fn();
  });
  upstreamQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function calculateDistanceMeters(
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

function formatOsmAddress(tags?: Record<string, string>): string | null {
  if (!tags) return null;
  if (tags['addr:full']?.trim()) return tags['addr:full'].trim();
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
  return parts.length > 0 ? parts.join(', ') : null;
}

function formatNominatimPoiAddress(addr?: Record<string, string>): string | null {
  if (!addr) return null;
  const street = [addr.house_number, addr.road]
    .map((v) => v?.trim())
    .filter(Boolean)
    .join(' ');
  const parts = [
    street,
    addr.suburb?.trim() || addr.neighbourhood?.trim(),
    addr.city?.trim() || addr.town?.trim() || addr.village?.trim(),
    addr.postcode?.trim(),
  ].filter((v): v is string => Boolean(v));
  return parts.length > 0 ? parts.join(', ') : null;
}

interface OverpassElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat?: number; lon?: number };
  tags?: Record<string, string>;
}

async function tryOverpass(
  lat: number,
  lng: number,
  radiusMeters: number
): Promise<NearbyEmergencyServiceDTO[] | null> {
  const query = `[out:json][timeout:10];
(
  nwr["amenity"~"^(hospital|clinic|fire_station|police)$"](around:${radiusMeters},${lat.toFixed(5)},${lng.toFixed(5)});
);
out center 60;`;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await scheduleUpstream(() =>
        fetch(endpoint, {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'User-Agent': OSM_USER_AGENT,
            'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
            Accept: 'application/json',
          },
          body: new URLSearchParams({ data: query }).toString(),
        })
      );

      if (!res.ok) continue;
      const text = await res.text();
      if (!text.trim().startsWith('{')) continue;
      const parsed = JSON.parse(text) as {
        error?: string;
        remark?: string;
        elements?: OverpassElement[];
      };
      if (parsed.error || !Array.isArray(parsed.elements)) continue;
      if (parsed.elements.length === 0) return [];

      const seen = new Set<string>();
      const out: NearbyEmergencyServiceDTO[] = [];
      for (const el of parsed.elements) {
        const elLat = el.lat ?? el.center?.lat;
        const elLng = el.lon ?? el.center?.lon;
        const amenity = el.tags?.amenity as EmergencyServiceCategory | undefined;
        if (
          typeof elLat !== 'number' ||
          typeof elLng !== 'number' ||
          !amenity ||
          !(amenity in CATEGORY_LABELS)
        ) {
          continue;
        }
        const id = `${el.type}_${el.id}`;
        if (seen.has(id)) continue;
        seen.add(id);

        const rawName = el.tags?.name?.trim() || el.tags?.['name:en']?.trim() || '';
        const categoryLabel = CATEGORY_LABELS[amenity];
        out.push({
          id,
          name: rawName || `Unnamed ${categoryLabel} (OpenStreetMap)`,
          isUnnamedFallback: !rawName,
          category: amenity,
          categoryLabel,
          address: formatOsmAddress(el.tags),
          phone:
            el.tags?.phone?.trim() || el.tags?.['contact:phone']?.trim() || null,
          lat: Number(elLat.toFixed(6)),
          lng: Number(elLng.toFixed(6)),
          distanceMeters: calculateDistanceMeters(lat, lng, elLat, elLng),
        });
      }
      return out.sort((a, b) => a.distanceMeters - b.distanceMeters);
    } catch {
      continue;
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}

interface NominatimPoiItem {
  place_id?: number;
  osm_type?: string;
  osm_id?: number;
  category?: string;
  type?: string;
  name?: string;
  display_name?: string;
  lat?: string;
  lon?: string;
  address?: Record<string, string>;
}

async function queryNominatimNearby(
  lat: number,
  lng: number
): Promise<NearbyEmergencyServiceDTO[]> {
  const delta = 0.048; // ~5 km bounding box
  const viewbox = `${(lng - delta).toFixed(5)},${(lat + delta).toFixed(5)},${(lng + delta).toFixed(5)},${(lat - delta).toFixed(5)}`;

  const queries: Array<{
    q: string;
    category: EmergencyServiceCategory;
    allowedTypes: Set<string>;
  }> = [
    {
      q: 'hospital',
      category: 'hospital',
      allowedTypes: new Set(['hospital']),
    },
    {
      q: 'clinic',
      category: 'clinic',
      allowedTypes: new Set(['clinic', 'doctors']),
    },
    {
      q: 'fire station',
      category: 'fire_station',
      allowedTypes: new Set(['fire_station']),
    },
    {
      q: 'police station',
      category: 'police',
      allowedTypes: new Set(['police']),
    },
  ];

  const seen = new Set<string>();
  const results: NearbyEmergencyServiceDTO[] = [];

  for (const spec of queries) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(
        spec.q
      )}&viewbox=${encodeURIComponent(viewbox)}&bounded=1&limit=10&addressdetails=1`;

      const res = await scheduleUpstream(() =>
        fetch(url, {
          signal: controller.signal,
          headers: {
            'User-Agent': OSM_USER_AGENT,
            Accept: 'application/json',
          },
        })
      );

      if (!res.ok) continue;
      const items = (await res.json()) as NominatimPoiItem[];
      if (!Array.isArray(items)) continue;

      for (const item of items) {
        const isAmenityType =
          item.category === 'amenity' ||
          item.category === 'healthcare' ||
          (item.type ? spec.allowedTypes.has(item.type) : false);
        if (!isAmenityType) continue;

        const elLat = Number(item.lat);
        const elLng = Number(item.lon);
        if (!Number.isFinite(elLat) || !Number.isFinite(elLng)) continue;

        const dist = calculateDistanceMeters(lat, lng, elLat, elLng);
        if (dist > MAX_RADIUS_METERS) continue;

        const id = `nom_${item.osm_type ?? 'p'}_${item.osm_id ?? item.place_id ?? `${elLat}_${elLng}`}`;
        if (seen.has(id)) continue;
        seen.add(id);

        const rawName = item.name?.trim() || '';
        const categoryLabel = CATEGORY_LABELS[spec.category];
        const addr = formatNominatimPoiAddress(item.address);

        results.push({
          id,
          name: rawName || `Unnamed ${categoryLabel} (OpenStreetMap)`,
          isUnnamedFallback: !rawName,
          category: spec.category,
          categoryLabel,
          address: addr,
          phone: null,
          lat: Number(elLat.toFixed(6)),
          lng: Number(elLng.toFixed(6)),
          distanceMeters: dist,
        });
      }
    } catch {
      // Non-fatal: continue remaining categories
    } finally {
      clearTimeout(timer);
    }
  }

  return results.sort((a, b) => a.distanceMeters - b.distanceMeters);
}

export const mapsRouter = Router();

// GET /api/maps/nearby-services?lat=...&lng=...
mapsRouter.get(
  '/nearby-services',
  async (req: Request, res: Response): Promise<void> => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);

    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      res.status(400).json({ error: 'Valid lat and lng query parameters are required.' });
      return;
    }

    const cacheKey = `${lat.toFixed(3)},${lng.toFixed(3)}`;
    const now = Date.now();
    const cached = serverCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      res.json({
        services: cached.services
          .map((s) => ({
            ...s,
            distanceMeters: calculateDistanceMeters(lat, lng, s.lat, s.lng),
          }))
          .sort((a, b) => a.distanceMeters - b.distanceMeters),
        cached: true,
        source: cached.source,
        radiusMeters: 5000,
      });
      return;
    }

    let pending = inFlightRequests.get(cacheKey);
    if (!pending) {
      pending = (async (): Promise<CacheEntry> => {
        const overpassServices = await tryOverpass(lat, lng, 5000);
        if (overpassServices !== null && overpassServices.length > 0) {
          return {
            expiresAt: Date.now() + CACHE_TTL_MS,
            services: overpassServices,
            source: 'overpass',
          };
        }
        const nominatimServices = await queryNominatimNearby(lat, lng);
        return {
          expiresAt: Date.now() + CACHE_TTL_MS,
          services: nominatimServices,
          source: 'nominatim',
        };
      })();
      inFlightRequests.set(cacheKey, pending);
    }

    try {
      const entry = await pending;
      if (serverCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = serverCache.keys().next().value;
        if (oldestKey) serverCache.delete(oldestKey);
      }
      serverCache.set(cacheKey, entry);
      res.json({
        services: entry.services
          .map((s) => ({
            ...s,
            distanceMeters: calculateDistanceMeters(lat, lng, s.lat, s.lng),
          }))
          .sort((a, b) => a.distanceMeters - b.distanceMeters),
        cached: false,
        source: entry.source,
        radiusMeters: 5000,
      });
    } catch (err) {
      console.error('[GET /api/maps/nearby-services] Error:', err);
      res.status(502).json({
        error:
          'Unable to reach OpenStreetMap services right now. Check your network connection or try again shortly.',
      });
    } finally {
      inFlightRequests.delete(cacheKey);
    }
  }
);
