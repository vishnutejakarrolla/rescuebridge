import { useEffect, useMemo, useRef, useState } from 'react';
import type { DivIcon, Marker as LeafletMarker } from 'leaflet';
import {
  AlertCircle,
  ExternalLink,
  Flame,
  Hospital,
  Loader2,
  MapPin,
  Navigation,
  RefreshCw,
  Search,
  Shield,
  Stethoscope,
  X,
} from 'lucide-react';
import {
  formatCoordinates,
  reverseGeocodeWithNominatim,
  searchLocationsWithNominatim,
  type NominatimSearchResult,
} from '../utils/nominatimGeocoder';
import {
  buildCoordinateNavigationUrl,
  fetchNearbyEmergencyServices,
  formatDistanceLabel,
  type EmergencyServiceCategory,
  type NearbyEmergencyService,
} from '../utils/overpassEmergencyServices';

const DEFAULT_INDIA_CENTER: [number, number] = [20.5937, 78.9629];
const DEFAULT_OVERVIEW_ZOOM = 4;
const PIN_FOCUS_ZOOM = 15;
const REVERSE_DEBOUNCE_MS = 400;
const SERVICES_DEBOUNCE_MS = 650;

type FilterOption = 'all' | EmergencyServiceCategory;

const FILTER_OPTIONS: Array<{
  key: FilterOption;
  label: string;
  dotColor: string;
}> = [
  { key: 'all', label: 'All Services', dotColor: '#202522' },
  { key: 'hospital', label: 'Hospitals', dotColor: '#B83B35' },
  { key: 'clinic', label: 'Clinics', dotColor: '#B45309' },
  { key: 'fire_station', label: 'Fire Stations', dotColor: '#C2410C' },
  { key: 'police', label: 'Police', dotColor: '#202522' },
];

interface LoadedLeafletModules {
  L: typeof import('leaflet');
  RL: typeof import('react-leaflet');
}

function createEmergencyPinIcon(L: typeof import('leaflet')): DivIcon {
  return L.divIcon({
    className: 'rescuebridge-osm-pin',
    html: `<svg width="32" height="42" viewBox="0 0 24 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="filter: drop-shadow(0 2px 4px rgba(32,37,34,0.35));">
      <path d="M12 1C6.48 1 2 5.48 2 11C2 18.25 12 30.5 12 30.5C12 30.5 22 18.25 22 11C22 5.48 17.52 1 12 1Z" fill="#D94A43" stroke="#FFFFFF" stroke-width="2"/>
      <circle cx="12" cy="11" r="4" fill="#FFFFFF"/>
    </svg>`,
    iconSize: [32, 42],
    iconAnchor: [16, 41],
    popupAnchor: [0, -34],
  });
}

function createServiceMarkerIcon(
  L: typeof import('leaflet'),
  category: EmergencyServiceCategory,
  isSelected: boolean
): DivIcon {
  const palette: Record<
    EmergencyServiceCategory,
    { bg: string; innerSvg: string }
  > = {
    hospital: {
      bg: '#B83B35',
      innerSvg:
        '<path d="M10 4v12M4 10h12" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round"/>',
    },
    clinic: {
      bg: '#B45309',
      innerSvg:
        '<path d="M10 5v10M5 10h10" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round"/><circle cx="10" cy="10" r="6.5" stroke="#FFFFFF" stroke-width="1.4" fill="none"/>',
    },
    fire_station: {
      bg: '#C2410C',
      innerSvg:
        '<path d="M10 3.5c1.5 2.2 3.5 3.8 3.5 6.3a3.5 3.5 0 1 1-7 0c0-1.4.6-2.7 1.6-3.7.2 1 .8 1.7 1.6 1.9-.3-1.4.1-3.1.3-4.5z" fill="#FFFFFF"/>',
    },
    police: {
      bg: '#202522',
      innerSvg:
        '<path d="M10 3.5 15.5 6v4c0 3.3-2.3 5.8-5.5 6.8-3.2-1-5.5-3.5-5.5-6.8V6L10 3.5z" stroke="#FFFFFF" stroke-width="1.6" fill="none"/>',
    },
  };

  const { bg, innerSvg } = palette[category];
  const size = isSelected ? 32 : 26;
  const ring = isSelected
    ? 'box-shadow: 0 0 0 3px rgba(32,37,34,0.35), 0 2px 6px rgba(32,37,34,0.3);'
    : 'box-shadow: 0 1px 4px rgba(32,37,34,0.3);';

  return L.divIcon({
    className: 'rescuebridge-service-pin',
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${bg};border:2px solid #FFFFFF;display:flex;align-items:center;justify-content:center;${ring}">
      <svg width="${Math.round(size * 0.65)}" height="${Math.round(size * 0.65)}" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">${innerSvg}</svg>
    </div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
  });
}

function getServiceCategoryIcon(category: EmergencyServiceCategory) {
  if (category === 'hospital') return Hospital;
  if (category === 'clinic') return Stethoscope;
  if (category === 'fire_station') return Flame;
  return Shield;
}

function MapViewportAndClickSync({
  useMap,
  useMapEvents,
  latitude,
  longitude,
  readOnly,
  onMapPick,
}: {
  useMap: LoadedLeafletModules['RL']['useMap'];
  useMapEvents: LoadedLeafletModules['RL']['useMapEvents'];
  latitude: number | null;
  longitude: number | null;
  readOnly: boolean;
  onMapPick: (lat: number, lng: number) => void;
}) {
  const map = useMap();
  const lastCenteredRef = useRef<string | null>(null);
  const onMapPickRef = useRef(onMapPick);
  onMapPickRef.current = onMapPick;

  useEffect(() => {
    if (latitude !== null && longitude !== null) {
      const key = `${latitude.toFixed(5)},${longitude.toFixed(5)}`;
      if (lastCenteredRef.current !== key) {
        lastCenteredRef.current = key;
        const currentZoom = map.getZoom();
        map.setView(
          [latitude, longitude],
          Math.max(currentZoom, PIN_FOCUS_ZOOM),
          { animate: true }
        );
      }
    } else {
      lastCenteredRef.current = null;
    }
  }, [latitude, longitude, map]);

  useMapEvents({
    click(event) {
      if (readOnly) return;
      const clickedLat = Number(event.latlng.lat.toFixed(6));
      const clickedLng = Number(event.latlng.lng.toFixed(6));
      lastCenteredRef.current = `${clickedLat.toFixed(5)},${clickedLng.toFixed(5)}`;
      const currentZoom = map.getZoom();
      if (currentZoom < PIN_FOCUS_ZOOM) {
        map.setView([clickedLat, clickedLng], PIN_FOCUS_ZOOM, {
          animate: true,
        });
      }
      onMapPickRef.current(clickedLat, clickedLng);
    },
  });

  return null;
}

function IncidentLocationMarker({
  MarkerComponent,
  PopupComponent,
  lat,
  lng,
  address,
  icon,
  readOnly,
  onDragPreview,
  onDragComplete,
}: {
  MarkerComponent: LoadedLeafletModules['RL']['Marker'];
  PopupComponent: LoadedLeafletModules['RL']['Popup'];
  lat: number;
  lng: number;
  address: string;
  icon: DivIcon;
  readOnly: boolean;
  onDragPreview: (lat: number, lng: number) => void;
  onDragComplete: (lat: number, lng: number) => void;
}) {
  const markerRef = useRef<LeafletMarker | null>(null);
  const previewRef = useRef(onDragPreview);
  previewRef.current = onDragPreview;
  const completeRef = useRef(onDragComplete);
  completeRef.current = onDragComplete;

  const eventHandlers = useMemo(
    () => ({
      drag() {
        const marker = markerRef.current;
        if (!marker) return;
        const pos = marker.getLatLng();
        previewRef.current(
          Number(pos.lat.toFixed(6)),
          Number(pos.lng.toFixed(6))
        );
      },
      dragend() {
        const marker = markerRef.current;
        if (!marker) return;
        const pos = marker.getLatLng();
        completeRef.current(
          Number(pos.lat.toFixed(6)),
          Number(pos.lng.toFixed(6))
        );
      },
    }),
    []
  );

  return (
    <MarkerComponent
      ref={markerRef}
      draggable={!readOnly}
      position={[lat, lng]}
      icon={icon}
      eventHandlers={readOnly ? undefined : eventHandlers}
    >
      <PopupComponent>
        <div className="text-xs space-y-1 max-w-[220px]">
          <p className="font-semibold text-[#D94A43]">Incident Location</p>
          {address.trim() && (
            <p className="text-[#202522] leading-snug">{address}</p>
          )}
          <p className="text-[#555A55]">{formatCoordinates(lat, lng)}</p>
          {!readOnly && (
            <p className="text-[11px] text-[#555A55]">
              Drag marker or tap map to adjust.
            </p>
          )}
          <a
            href={buildCoordinateNavigationUrl(lat, lng)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#202522] underline"
          >
            Open coordinates in OpenStreetMap
          </a>
        </div>
      </PopupComponent>
    </MarkerComponent>
  );
}

interface LeafletCanvasProps {
  modules: LoadedLeafletModules;
  latitude: number | null;
  longitude: number | null;
  locationAddress: string;
  services: NearbyEmergencyService[];
  selectedServiceId: string | null;
  readOnly: boolean;
  onMapPick: (lat: number, lng: number) => void;
  onDragPreview: (lat: number, lng: number) => void;
  onSelectService: (service: NearbyEmergencyService) => void;
  onTileStatus: (hasError: boolean) => void;
}

function LeafletCanvas({
  modules,
  latitude,
  longitude,
  locationAddress,
  services,
  selectedServiceId,
  readOnly,
  onMapPick,
  onDragPreview,
  onSelectService,
  onTileStatus,
}: LeafletCanvasProps) {
  const { L, RL } = modules;
  const { MapContainer, TileLayer, Marker, Popup, useMap, useMapEvents } = RL;

  const emergencyIcon = useMemo(() => createEmergencyPinIcon(L), [L]);
  const hasValidPin = latitude !== null && longitude !== null;

  return (
    <MapContainer
      center={
        hasValidPin
          ? [latitude as number, longitude as number]
          : DEFAULT_INDIA_CENTER
      }
      zoom={hasValidPin ? PIN_FOCUS_ZOOM : DEFAULT_OVERVIEW_ZOOM}
      scrollWheelZoom
      className="w-full h-full"
    >
      <TileLayer
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        eventHandlers={{
          tileerror: () => onTileStatus(true),
          tileload: () => onTileStatus(false),
        }}
      />
      <MapViewportAndClickSync
        useMap={useMap}
        useMapEvents={useMapEvents}
        latitude={latitude}
        longitude={longitude}
        readOnly={readOnly}
        onMapPick={onMapPick}
      />
      {hasValidPin && (
        <IncidentLocationMarker
          MarkerComponent={Marker}
          PopupComponent={Popup}
          lat={latitude as number}
          lng={longitude as number}
          address={locationAddress}
          icon={emergencyIcon}
          readOnly={readOnly}
          onDragPreview={onDragPreview}
          onDragComplete={onMapPick}
        />
      )}

      {services.map((service) => {
        const isSelected = service.id === selectedServiceId;
        const icon = createServiceMarkerIcon(L, service.category, isSelected);
        return (
          <Marker
            key={service.id}
            position={[service.lat, service.lng]}
            icon={icon}
            eventHandlers={{
              click: () => onSelectService(service),
            }}
          >
            <Popup>
              <div className="text-xs space-y-1.5 max-w-[230px]">
                <span className="inline-block px-1.5 py-0.5 rounded bg-[#F8F8F6] border border-[#E9EAE6] text-[10px] font-semibold text-[#555A55]">
                  {service.categoryLabel}
                </span>
                <p className="font-semibold text-[#202522] leading-snug">
                  {service.name}
                </p>
                <p className="text-[#555A55]">
                  {service.address || 'Address not recorded in OpenStreetMap'}
                </p>
                <p className="font-medium text-[#202522]">
                  {formatDistanceLabel(service.distanceMeters)} from incident (straight-line)
                </p>
                <a
                  href={buildCoordinateNavigationUrl(
                    service.lat,
                    service.lng,
                    latitude,
                    longitude
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-[#D94A43] underline"
                >
                  Open Coordinates in Maps
                </a>
              </div>
            </Popup>
          </Marker>
        );
      })}
    </MapContainer>
  );
}

interface OpenStreetMapLocationPickerProps {
  locationInput: string;
  latitude: number | null | undefined;
  longitude: number | null | undefined;
  locatingGps: boolean;
  readOnly?: boolean;
  onSelectLocation: (
    address: string,
    coords: { lat: number | null; lng: number | null }
  ) => void;
  onClearPin: () => void;
}

export function OpenStreetMapLocationPicker({
  locationInput,
  latitude,
  longitude,
  locatingGps,
  readOnly = false,
  onSelectLocation,
  onClearPin,
}: OpenStreetMapLocationPickerProps) {
  const [leafletModules, setLeafletModules] =
    useState<LoadedLeafletModules | null>(null);
  const [mapLoadError, setMapLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<NominatimSearchResult[]>(
    []
  );
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [isGeocoding, setIsGeocoding] = useState(false);
  const [geocodingNotice, setGeocodingNotice] = useState<string | null>(null);
  const [tileError, setTileError] = useState(false);
  const [liveDragCoords, setLiveDragCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(null);

  const [nearbyServices, setNearbyServices] = useState<
    NearbyEmergencyService[]
  >([]);
  const [servicesLoading, setServicesLoading] = useState(false);
  const [servicesError, setServicesError] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<FilterOption>('all');
  const [selectedService, setSelectedService] =
    useState<NearbyEmergencyService | null>(null);

  const reverseTimerRef = useRef<number | null>(null);
  const reverseAbortRef = useRef<AbortController | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const servicesTimerRef = useRef<number | null>(null);
  const servicesAbortRef = useRef<AbortController | null>(null);

  const onSelectRef = useRef(onSelectLocation);
  onSelectRef.current = onSelectLocation;

  useEffect(() => {
    let active = true;
    Promise.all([import('leaflet'), import('react-leaflet')])
      .then(([leafletMod, reactLeafletMod]) => {
        if (!active) return;
        const resolvedL =
          (leafletMod as unknown as { default?: typeof import('leaflet') })
            .default ?? leafletMod;
        setLeafletModules({ L: resolvedL, RL: reactLeafletMod });
      })
      .catch(() => {
        if (!active) return;
        setMapLoadError(
          'Unable to load the interactive OpenStreetMap component. Manual address entry and GPS coordinates still work.'
        );
      });

    return () => {
      active = false;
      if (reverseTimerRef.current !== null) {
        window.clearTimeout(reverseTimerRef.current);
      }
      if (servicesTimerRef.current !== null) {
        window.clearTimeout(servicesTimerRef.current);
      }
      reverseAbortRef.current?.abort();
      searchAbortRef.current?.abort();
      servicesAbortRef.current?.abort();
    };
  }, []);

  const validLat =
    typeof latitude === 'number' && Number.isFinite(latitude) ? latitude : null;
  const validLng =
    typeof longitude === 'number' && Number.isFinite(longitude)
      ? longitude
      : null;
  const hasValidPin = validLat !== null && validLng !== null;

  const displayedLat = liveDragCoords?.lat ?? validLat;
  const displayedLng = liveDragCoords?.lng ?? validLng;

  const loadNearbyServicesForCoords = (lat: number, lng: number, immediate = false) => {
    if (servicesTimerRef.current !== null) {
      window.clearTimeout(servicesTimerRef.current);
    }
    servicesAbortRef.current?.abort();

    const executeFetch = () => {
      const controller = new AbortController();
      servicesAbortRef.current = controller;
      setServicesLoading(true);
      setServicesError(null);

      void fetchNearbyEmergencyServices(lat, lng, {
        signal: controller.signal,
      }).then((res) => {
        if (controller.signal.aborted) return;
        setServicesLoading(false);
        setNearbyServices(res.services);
        setServicesError(res.error);
        setSelectedService((prev) =>
          prev && res.services.some((s) => s.id === prev.id) ? prev : null
        );
      });
    };

    if (immediate) {
      executeFetch();
    } else {
      servicesTimerRef.current = window.setTimeout(
        executeFetch,
        SERVICES_DEBOUNCE_MS
      );
    }
  };

  useEffect(() => {
    if (validLat === null || validLng === null) {
      if (servicesTimerRef.current !== null) {
        window.clearTimeout(servicesTimerRef.current);
      }
      servicesAbortRef.current?.abort();
      setNearbyServices([]);
      setSelectedService(null);
      setServicesError(null);
      setServicesLoading(false);
      return;
    }

    loadNearbyServicesForCoords(validLat, validLng, false);
  }, [validLat, validLng]);

  const scheduleReverseGeocode = (lat: number, lng: number) => {
    if (readOnly) return;
    setLiveDragCoords(null);
    setSearchResults([]);
    setGeocodingNotice(null);

    // Immediately save updated coordinates while address lookup is debounced
    onSelectRef.current(formatCoordinates(lat, lng), { lat, lng });

    if (reverseTimerRef.current !== null) {
      window.clearTimeout(reverseTimerRef.current);
    }
    reverseAbortRef.current?.abort();

    reverseTimerRef.current = window.setTimeout(() => {
      const controller = new AbortController();
      reverseAbortRef.current = controller;
      setIsGeocoding(true);

      void reverseGeocodeWithNominatim(lat, lng, {
        signal: controller.signal,
      }).then((result) => {
        if (controller.signal.aborted) return;
        setIsGeocoding(false);
        if (result.error) {
          setGeocodingNotice(result.error);
        }
        onSelectRef.current(result.address, { lat, lng });
      });
    }, REVERSE_DEBOUNCE_MS);
  };

  const handleRunSearch = async () => {
    const trimmed = searchQuery.trim();
    setSearchError(null);

    if (trimmed.length < 3) {
      setSearchResults([]);
      setSearchError('Enter at least 3 characters to search a place or road.');
      return;
    }

    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    setIsSearching(true);
    const res = await searchLocationsWithNominatim(trimmed, {
      signal: controller.signal,
    });
    if (controller.signal.aborted) return;

    setIsSearching(false);
    setSearchResults(res.results);
    setSearchError(res.error);
  };

  const handlePickSearchResult = (item: NominatimSearchResult) => {
    setSearchQuery(item.label);
    setSearchResults([]);
    setSearchError(null);
    setGeocodingNotice(null);
    setLiveDragCoords(null);
    onSelectRef.current(item.label, { lat: item.lat, lng: item.lng });
  };

  const filteredServices = useMemo(() => {
    if (activeFilter === 'all') return nearbyServices;
    return nearbyServices.filter((s) => s.category === activeFilter);
  }, [nearbyServices, activeFilter]);

  const countsByCategory = useMemo(() => {
    const counts: Record<FilterOption, number> = {
      all: nearbyServices.length,
      hospital: 0,
      clinic: 0,
      fire_station: 0,
      police: 0,
    };
    for (const s of nearbyServices) {
      counts[s.category] += 1;
    }
    return counts;
  }, [nearbyServices]);

  return (
    <div className="rounded-lg border border-[#E9EAE6] bg-[#F8F8F6] p-3 space-y-3 min-w-0 overflow-hidden">
      {/* Manual Location Search Bar (hidden when read-only on saved Incident Details) */}
      {!readOnly && (
        <div className="relative min-w-0">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1 min-w-0">
              <Search
                className="w-4 h-4 text-[#555A55] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (searchError) setSearchError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleRunSearch();
                  }
                }}
                placeholder="Search street, landmark, or city (OpenStreetMap)..."
                aria-label="Search emergency location on OpenStreetMap"
                className="w-full pl-9 pr-8 py-2 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] text-xs sm:text-sm text-[#202522] placeholder:text-[#686D68] focus-visible:ring-2 focus-visible:ring-[#202522]/30 focus:border-[#738477]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSearchResults([]);
                    setSearchError(null);
                  }}
                  aria-label="Clear search text"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#555A55] hover:text-[#202522] p-0.5 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => void handleRunSearch()}
              disabled={isSearching}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#202522] hover:bg-[#323835] disabled:bg-[#D5D7D2] text-white text-xs font-semibold shrink-0 cursor-pointer transition-colors"
            >
              {isSearching ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Search className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              Search
            </button>
          </div>

          {searchResults.length > 0 && (
            <ul
              role="listbox"
              aria-label="Location search results"
              className="mt-1.5 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] divide-y divide-[#E9EAE6] shadow-sm max-h-48 overflow-y-auto"
            >
              {searchResults.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => handlePickSearchResult(item)}
                    className="w-full px-3 py-2 text-left hover:bg-[#F8F8F6] flex items-start gap-2 cursor-pointer transition-colors"
                  >
                    <MapPin
                      className="w-3.5 h-3.5 text-[#D94A43] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span className="text-xs text-[#202522] leading-snug min-w-0 [overflow-wrap:anywhere]">
                      {item.label}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {searchError && (
            <p className="mt-1.5 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">
              {searchError}
            </p>
          )}
        </div>
      )}

      {/* Nearby Emergency Services Filter Pills */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#202522]">
            Nearby Emergency Services (5 km radius)
          </span>
          {hasValidPin && (
            <button
              type="button"
              onClick={() =>
                loadNearbyServicesForCoords(
                  validLat as number,
                  validLng as number,
                  true
                )
              }
              disabled={servicesLoading}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#555A55] hover:text-[#202522] cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3 h-3 ${servicesLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Refresh nearby
            </button>
          )}
        </div>

        <div
          role="group"
          aria-label="Filter nearby emergency services"
          className="flex flex-wrap gap-1.5"
        >
          {FILTER_OPTIONS.map((opt) => {
            const isActive = activeFilter === opt.key;
            const count = countsByCategory[opt.key];
            return (
              <button
                key={opt.key}
                type="button"
                aria-pressed={isActive}
                onClick={() => setActiveFilter(opt.key)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
                  isActive
                    ? 'bg-[#202522] border-[#202522] text-white'
                    : 'bg-[#FFFFFF] border-[#E9EAE6] text-[#202522] hover:bg-[#F4F5F2]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{
                    backgroundColor: isActive ? '#FFFFFF' : opt.dotColor,
                  }}
                />
                <span>{opt.label}</span>
                {hasValidPin && (
                  <span
                    className={
                      isActive ? 'text-[#E9EAE6]' : 'text-[#555A55]'
                    }
                  >
                    ({count})
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Interactive Leaflet Map */}
      <div className="relative isolate rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] overflow-hidden">
        <div
          className="w-full h-[330px] z-0"
          aria-label="Interactive OpenStreetMap for selecting emergency location and viewing nearby services"
        >
          {leafletModules ? (
            <LeafletCanvas
              modules={leafletModules}
              latitude={validLat}
              longitude={validLng}
              locationAddress={locationInput}
              services={filteredServices}
              selectedServiceId={selectedService?.id ?? null}
              readOnly={readOnly}
              onMapPick={scheduleReverseGeocode}
              onDragPreview={(lat, lng) => setLiveDragCoords({ lat, lng })}
              onSelectService={(svc) => setSelectedService(svc)}
              onTileStatus={setTileError}
            />
          ) : mapLoadError ? (
            <div className="w-full h-full flex items-center justify-center p-4 text-center text-xs text-[#555A55]">
              {mapLoadError}
            </div>
          ) : (
            <div className="w-full h-full flex items-center justify-center text-xs text-[#555A55]">
              Interactive OpenStreetMap area
            </div>
          )}
        </div>

        {(locatingGps || isGeocoding || servicesLoading) && (
          <div className="absolute inset-x-3 top-3 z-[450] pointer-events-none flex justify-center">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-[#FFFFFF] border border-[#E9EAE6] shadow-sm text-xs font-medium text-[#202522]">
              <Loader2
                className="w-3.5 h-3.5 animate-spin text-[#D94A43]"
                aria-hidden="true"
              />
              <span>
                {locatingGps
                  ? 'Retrieving your GPS coordinates...'
                  : isGeocoding
                    ? 'Looking up readable address...'
                    : 'Loading nearby emergency services...'}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Map Legend */}
      <div
        aria-label="Map marker legend"
        className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-3 py-2 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] text-[11px] text-[#555A55]"
      >
        <span className="font-semibold text-[#202522]">Legend:</span>
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="w-2.5 h-2.5 rounded-full bg-[#D94A43] inline-block"
          />
          Incident Location
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="w-2.5 h-2.5 rounded-full bg-[#B83B35] inline-block"
          />
          Hospital
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="w-2.5 h-2.5 rounded-full bg-[#B45309] inline-block"
          />
          Clinic
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="w-2.5 h-2.5 rounded-full bg-[#C2410C] inline-block"
          />
          Fire Station
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="w-2.5 h-2.5 rounded-full bg-[#202522] inline-block"
          />
          Police Station
        </span>
      </div>

      {/* Tile Network Warning */}
      {tileError && (
        <div
          role="status"
          className="p-2.5 rounded-md bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-start gap-2"
        >
          <AlertCircle
            className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-700"
            aria-hidden="true"
          />
          <span>
            Map tiles could not load from OpenStreetMap. Check your network connection—manual address entry and GPS coordinates still work.
          </span>
        </div>
      )}

      {/* Nearby Services Error State */}
      {servicesError && (
        <div
          role="status"
          className="p-2.5 rounded-md bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex flex-wrap items-center justify-between gap-2"
        >
          <span className="flex items-start gap-2 min-w-0">
            <AlertCircle
              className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-700"
              aria-hidden="true"
            />
            <span className="[overflow-wrap:anywhere]">{servicesError}</span>
          </span>
          {hasValidPin && (
            <button
              type="button"
              onClick={() =>
                loadNearbyServicesForCoords(
                  validLat as number,
                  validLng as number,
                  true
                )
              }
              className="text-[11px] font-semibold underline cursor-pointer shrink-0"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* Selected Service Details Panel */}
      {selectedService && (
        <div
          role="region"
          aria-label="Selected emergency service details"
          className="rounded-lg border border-[#D4DDD6] bg-[#FFFFFF] p-3.5 space-y-2.5"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5 min-w-0">
              {(() => {
                const SvcIcon = getServiceCategoryIcon(selectedService.category);
                return (
                  <div className="w-8 h-8 rounded-lg bg-[#FDF1F0] border border-[#F2C7C4] text-[#D94A43] flex items-center justify-center shrink-0 mt-0.5">
                    <SvcIcon className="w-4 h-4" aria-hidden="true" />
                  </div>
                );
              })()}
              <div className="min-w-0">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#3E6349]">
                  {selectedService.categoryLabel}
                </span>
                <h3 className="text-sm font-semibold text-[#202522] [overflow-wrap:anywhere]">
                  {selectedService.name}
                </h3>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedService(null)}
              aria-label="Close service details"
              className="p-1 text-[#555A55] hover:text-[#202522] cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="text-xs text-[#555A55] space-y-1">
            <p className="[overflow-wrap:anywhere]">
              <strong className="text-[#202522]">Address:</strong>{' '}
              {selectedService.address || 'Address not recorded in OpenStreetMap'}
            </p>
            <p>
              <strong className="text-[#202522]">Distance from incident:</strong>{' '}
              {formatDistanceLabel(selectedService.distanceMeters)} (straight-line)
            </p>
            {selectedService.phone && (
              <p>
                <strong className="text-[#202522]">Listed phone (OSM):</strong>{' '}
                {selectedService.phone}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#E9EAE6]">
            <a
              href={buildCoordinateNavigationUrl(
                selectedService.lat,
                selectedService.lng,
                validLat,
                validLng
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#202522] hover:bg-[#323835] text-white text-xs font-semibold transition-colors"
            >
              <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
              Navigate to Coordinates
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
            <span className="text-[11px] text-[#555A55]">
              Coordinates: {formatCoordinates(selectedService.lat, selectedService.lng)}
            </span>
          </div>
        </div>
      )}

      {/* Nearby Facilities Quick List (Empty or Scannable Summary) */}
      {hasValidPin && !servicesLoading && !servicesError && (
        <div className="rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#202522]">
              {filteredServices.length === 0
                ? 'No matching facilities listed nearby'
                : `Showing ${Math.min(filteredServices.length, 6)} nearest matches (${filteredServices.length} total)`}
            </span>
          </div>

          {filteredServices.length === 0 ? (
            <p className="text-xs text-[#555A55]">
              No hospitals, clinics, fire stations, or police stations matched within 5 km in OpenStreetMap contributor data for this location.
            </p>
          ) : (
            <ul className="divide-y divide-[#E9EAE6]">
              {filteredServices.slice(0, 6).map((svc) => {
                const SvcIcon = getServiceCategoryIcon(svc.category);
                const isSelected = selectedService?.id === svc.id;
                return (
                  <li key={svc.id} className="py-2 first:pt-0 last:pb-0">
                    <button
                      type="button"
                      onClick={() => setSelectedService(svc)}
                      className={`w-full text-left flex items-center justify-between gap-2 rounded-md px-2 py-1.5 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#FDF1F0] text-[#202522]'
                          : 'hover:bg-[#F8F8F6] text-[#202522]'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <SvcIcon
                          className="w-3.5 h-3.5 text-[#D94A43] shrink-0"
                          aria-hidden="true"
                        />
                        <span className="text-xs font-medium truncate">
                          {svc.name}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#F8F8F6] border border-[#E9EAE6] text-[#555A55] shrink-0">
                          {svc.categoryLabel}
                        </span>
                      </span>
                      <span className="text-xs font-semibold text-[#555A55] shrink-0">
                        {formatDistanceLabel(svc.distanceMeters)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* Selected Incident Address & Coordinates Readout + Data Source Limitations */}
      <div className="rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] p-3 space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#202522]">
            <MapPin
              className="w-3.5 h-3.5 text-[#D94A43] shrink-0"
              aria-hidden="true"
            />
            {displayedLat !== null && displayedLng !== null ? (
              <span>
                Pinned GPS: {formatCoordinates(displayedLat, displayedLng)}
              </span>
            ) : (
              <span className="text-[#555A55] font-normal">
                No pin dropped yet — tap the map, search a place, or use Current Location.
              </span>
            )}
          </div>

          {!readOnly && hasValidPin && (
            <button
              type="button"
              onClick={() => {
                if (reverseTimerRef.current !== null) {
                  window.clearTimeout(reverseTimerRef.current);
                }
                reverseAbortRef.current?.abort();
                setLiveDragCoords(null);
                setGeocodingNotice(null);
                setIsGeocoding(false);
                onClearPin();
              }}
              className="text-xs font-medium text-[#555A55] hover:text-[#D94A43] underline underline-offset-2 cursor-pointer"
            >
              Clear pin
            </button>
          )}
        </div>

        {locationInput.trim() && (
          <p className="text-xs text-[#555A55] leading-relaxed [overflow-wrap:anywhere]">
            <strong className="text-[#202522] font-medium">
              Selected address:
            </strong>{' '}
            {locationInput}
          </p>
        )}

        <p className="text-[11px] text-[#555A55] leading-relaxed">
          Data notice: Map tiles, addresses (Nominatim), and nearby emergency facilities (Overpass API) rely on OpenStreetMap contributor records and may be incomplete or closed. Distances are straight-line; navigation opens coordinates only and does not confirm road access or facility capacity.
        </p>
      </div>

      {geocodingNotice && (
        <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">
          {geocodingNotice}
        </p>
      )}
    </div>
  );
}
