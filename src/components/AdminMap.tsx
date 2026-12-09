import { useEffect, useMemo, useState } from 'react';
import type { DivIcon } from 'leaflet';
import { AlertCircle, Eye, MapPin } from 'lucide-react';
import { INCIDENT_CATEGORIES, type IncidentCategory, type IncidentRecord } from '../types/incident';

const DEFAULT_INDIA_CENTER: [number, number] = [20.5937, 78.9629];

const CATEGORY_PIN_COLOR: Record<IncidentCategory, string> = {
  'Road accident': '#B45309',
  'Medical emergency': '#D94A43',
  Fire: '#B83B35',
  'Natural disaster': '#738477',
  'Gas or chemical emergency': '#92400E',
  'Electrical emergency': '#C2410C',
  'Public safety': '#202522',
  Other: '#525753',
};

interface LoadedLeafletModules {
  L: typeof import('leaflet');
  RL: typeof import('react-leaflet');
}

function createCategoryPinIcon(
  L: typeof import('leaflet'),
  category: IncidentCategory
): DivIcon {
  const fill = CATEGORY_PIN_COLOR[category] ?? '#202522';
  return L.divIcon({
    className: 'rescuebridge-admin-pin',
    html: `<svg width="26" height="34" viewBox="0 0 24 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="filter: drop-shadow(0 1px 3px rgba(32,37,34,0.35));">
      <path d="M12 1C6.48 1 2 5.48 2 11C2 18.25 12 30.5 12 30.5C12 30.5 22 18.25 22 11C22 5.48 17.52 1 12 1Z" fill="${fill}" stroke="#FFFFFF" stroke-width="2"/>
      <circle cx="12" cy="11" r="3.5" fill="#FFFFFF"/>
    </svg>`,
    iconSize: [26, 34],
    iconAnchor: [13, 33],
    popupAnchor: [0, -28],
  });
}

interface AdminMapProps {
  reports: IncidentRecord[];
  selectedCategory: string;
  onSelectCategoryFilter: (cat: string) => void;
  onOpenReportDetails: (id: string) => void;
}

export function AdminMap({
  reports,
  selectedCategory,
  onSelectCategoryFilter,
  onOpenReportDetails,
}: AdminMapProps) {
  const [modules, setModules] = useState<LoadedLeafletModules | null>(null);
  const [tileError, setTileError] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([import('leaflet'), import('react-leaflet')])
      .then(([leafletMod, reactLeafletMod]) => {
        if (!active) return;
        const resolvedL =
          (leafletMod as unknown as { default?: typeof import('leaflet') })
            .default ?? leafletMod;
        setModules({ L: resolvedL, RL: reactLeafletMod });
      })
      .catch(() => {
        // Non-fatal fallback shown below
      });
    return () => {
      active = false;
    };
  }, []);

  const mappableReports = useMemo(
    () =>
      reports.filter(
        (r) =>
          typeof r.location_lat === 'number' &&
          Number.isFinite(r.location_lat) &&
          typeof r.location_lng === 'number' &&
          Number.isFinite(r.location_lng) &&
          (selectedCategory === 'ALL' || r.category === selectedCategory)
      ),
    [reports, selectedCategory]
  );

  const initialCenter = useMemo<[number, number]>(() => {
    if (mappableReports.length > 0) {
      return [
        mappableReports[0].location_lat as number,
        mappableReports[0].location_lng as number,
      ];
    }
    return DEFAULT_INDIA_CENTER;
  }, [mappableReports]);

  return (
    <section
      aria-label="Submitted Incident Locations Map"
      className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-4 sm:p-6 space-y-3 min-w-0 overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base sm:text-lg font-semibold text-[#202522]">
            Submitted Incident Map
          </h2>
          <p className="text-xs text-[#555A55] mt-0.5">
            Displays pinned coordinates from submitted reports ({mappableReports.length} plotted). Click any marker to open its details.
          </p>
        </div>
      </div>

      {/* Category Filter Strip */}
      <div
        role="group"
        aria-label="Filter map by emergency category"
        className="flex flex-wrap gap-1.5"
      >
        <button
          type="button"
          onClick={() => onSelectCategoryFilter('ALL')}
          className={`px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
            selectedCategory === 'ALL'
              ? 'bg-[#202522] border-[#202522] text-white'
              : 'bg-[#F8F8F6] border-[#E9EAE6] text-[#202522] hover:bg-[#EFEFEA]'
          }`}
        >
          All Categories
        </button>
        {INCIDENT_CATEGORIES.map((cat) => {
          const active = selectedCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => onSelectCategoryFilter(cat)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
                active
                  ? 'bg-[#202522] border-[#202522] text-white'
                  : 'bg-[#FFFFFF] border-[#E9EAE6] text-[#202522] hover:bg-[#F8F8F6]'
              }`}
            >
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-full shrink-0"
                style={{
                  backgroundColor: active
                    ? '#FFFFFF'
                    : CATEGORY_PIN_COLOR[cat],
                }}
              />
              <span>{cat}</span>
            </button>
          );
        })}
      </div>

      <div className="relative isolate rounded-lg border border-[#E9EAE6] bg-[#F8F8F6] overflow-hidden">
        <div className="w-full h-[340px] z-0" aria-label="Admin incident map">
          {modules ? (
            <modules.RL.MapContainer
              center={initialCenter}
              zoom={mappableReports.length > 0 ? 11 : 4}
              scrollWheelZoom
              className="w-full h-full"
            >
              <modules.RL.TileLayer
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                eventHandlers={{
                  tileerror: () => setTileError(true),
                  tileload: () => setTileError(false),
                }}
              />
              {mappableReports.map((inc) => (
                <modules.RL.Marker
                  key={inc.id}
                  position={[
                    inc.location_lat as number,
                    inc.location_lng as number,
                  ]}
                  icon={createCategoryPinIcon(modules.L, inc.category)}
                >
                  <modules.RL.Popup>
                    <div className="text-xs space-y-1.5 max-w-[230px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#202522]">
                          {inc.id}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-[#F8F8F6] border border-[#E9EAE6] text-[10px] font-medium">
                          {inc.status}
                        </span>
                      </div>
                      <p className="font-semibold text-[#D94A43]">
                        {inc.category}
                      </p>
                      <p className="text-[#555A55] leading-snug">
                        {inc.fields.reported_location.value ||
                          inc.user_location_input ||
                          `${inc.location_lat?.toFixed(4)}, ${inc.location_lng?.toFixed(4)}`}
                      </p>
                      <button
                        type="button"
                        onClick={() => onOpenReportDetails(inc.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#202522] text-white text-[11px] font-semibold cursor-pointer"
                      >
                        <Eye className="w-3 h-3" aria-hidden="true" />
                        Open Incident Details
                      </button>
                    </div>
                  </modules.RL.Popup>
                </modules.RL.Marker>
              ))}
            </modules.RL.MapContainer>
          ) : (
            <div className="w-full h-full flex items-center justify-center text-xs text-[#555A55]">
              <MapPin className="w-4 h-4 mr-1.5 text-[#D94A43]" aria-hidden="true" />
              Loading submitted incident map...
            </div>
          )}
        </div>
      </div>

      {tileError && (
        <div
          role="status"
          className="p-2.5 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 text-amber-700" aria-hidden="true" />
          <span>
            Map tiles could not load from OpenStreetMap right now.
          </span>
        </div>
      )}

      {mappableReports.length === 0 && (
        <p className="text-xs text-[#555A55]">
          No submitted reports with pinned map coordinates match the active category filter.
        </p>
      )}
    </section>
  );
}
