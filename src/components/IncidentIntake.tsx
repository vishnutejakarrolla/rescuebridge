import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Camera,
  Compass,
  Loader2,
  MapPin,
  ShieldCheck,
  X,
} from 'lucide-react';
import { CATEGORY_META_LIST } from '../data/categories';
import type { IncidentCategory } from '../types/incident';
import { EXAMPLE_REPORT } from '../utils/storage';
import {
  formatCoordinates,
  reverseGeocodeWithNominatim,
} from '../utils/nominatimGeocoder';
import { OpenStreetMapLocationPicker } from './OpenStreetMapLocationPicker';
import type { SupportedVoiceLanguageCode } from '../data/languages';
import {
  VoiceRecorderCard,
  type MultilingualVoiceState,
  type RecordedAudioState,
} from './VoiceRecorderCard';

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const EXTENSION_TO_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

function resolveValidatedImageMime(file: File): string | null {
  const normalizedMime = file.type.trim().toLowerCase();
  if (ALLOWED_TYPES.has(normalizedMime)) {
    return normalizedMime;
  }
  if (!normalizedMime) {
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    return EXTENSION_TO_MIME[ext] ?? null;
  }
  return null;
}

function formatImageSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

interface IncidentIntakeProps {
  incidentId: string;
  rawText: string;
  category: IncidentCategory;
  locationInput: string;
  locationLat?: number | null;
  locationLng?: number | null;
  additionalDetails: string;
  imageName: string | null;
  imageMimeType: string | null;
  imageDataUrl: string | null;
  selectedFile: File | null;
  audioState: RecordedAudioState | null;
  multilingualVoice?: MultilingualVoiceState;
  isAnalyzing: boolean;
  analyzeError: string | null;
  onChangeText: (text: string) => void;
  onChangeCategory: (category: IncidentCategory) => void;
  onChangeLocation: (
    location: string,
    coords?: { lat: number | null; lng: number | null }
  ) => void;
  onChangeAdditionalDetails: (details: string) => void;
  onAttachImage: (
    file: File | null,
    dataUrl: string | null,
    resolvedMime?: string | null
  ) => void;
  onSelectFileChange: (file: File | null) => void;
  onAudioChange: (nextAudio: RecordedAudioState | null) => void;
  onMultilingualChange?: (patch: Partial<MultilingualVoiceState>) => void;
  onAnalyze: () => void;
}

export function IncidentIntake({
  incidentId,
  rawText,
  category,
  locationInput,
  locationLat,
  locationLng,
  additionalDetails,
  imageName,
  imageMimeType,
  imageDataUrl,
  selectedFile,
  audioState,
  multilingualVoice,
  isAnalyzing,
  analyzeError,
  onChangeText,
  onChangeCategory,
  onChangeLocation,
  onChangeAdditionalDetails,
  onAttachImage,
  onSelectFileChange,
  onAudioChange,
  onMultilingualChange,
  onAnalyze,
}: IncidentIntakeProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const gpsAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setFileError(null);
    setGpsError(null);
    setIsDragging(false);
    if (fileInputRef.current && !imageDataUrl) {
      fileInputRef.current.value = '';
    }
  }, [incidentId, imageDataUrl]);

  useEffect(() => {
    return () => {
      gpsAbortRef.current?.abort();
    };
  }, []);

  const handleUseCurrentLocation = () => {
    setGpsError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsError(
        'Geolocation is not supported in this browser. Search or tap the map below, or type your street address.'
      );
      return;
    }

    gpsAbortRef.current?.abort();
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const coordText = formatCoordinates(lat, lng);
        onChangeLocation(coordText, { lat, lng });

        const controller = new AbortController();
        gpsAbortRef.current = controller;

        void reverseGeocodeWithNominatim(lat, lng, {
          signal: controller.signal,
        }).then((geo) => {
          if (controller.signal.aborted) return;
          setLocatingGps(false);
          if (geo.error) {
            setGpsError(geo.error);
          }
          onChangeLocation(geo.address, { lat, lng });
        });
      },
      (err) => {
        setLocatingGps(false);
        if (err.code === 1) {
          setGpsError(
            'Location permission was denied. Allow access in browser settings, search on the map, or enter your address manually.'
          );
        } else if (err.code === 2) {
          setGpsError(
            'Device location is unavailable right now. Select a spot on the map or enter your address manually.'
          );
        } else if (err.code === 3) {
          setGpsError(
            'GPS lookup timed out. Please try again, tap the map, or enter your address manually.'
          );
        } else {
          setGpsError(
            'Unable to retrieve your current GPS location. Select on the map or type your address.'
          );
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  };

  const processFile = (file: File | undefined) => {
    setFileError(null);
    if (!file) return;

    const resolvedMime = resolveValidatedImageMime(file);
    if (!resolvedMime) {
      setFileError(
        `Unsupported file "${file.name}". Please upload a JPEG, PNG, or WEBP image.`
      );
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    if (file.size === 0) {
      setFileError('Selected image file is empty.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    if (file.size > MAX_FILE_BYTES) {
      setFileError(
        `Photo is ${formatImageSize(file.size)}, which exceeds the 10 MB limit.`
      );
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    onSelectFileChange(file);
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : null;
      if (!dataUrl) {
        setFileError('Could not read the selected image.');
        return;
      }
      onAttachImage(file, dataUrl, resolvedMime);
    };
    reader.onerror = () => {
      setFileError('Failed to read the selected image file.');
    };
    reader.readAsDataURL(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    processFile(e.target.files?.[0]);
  };

  const handleDrop = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setIsDragging(false);
    processFile(e.dataTransfer.files?.[0]);
  };

  const clearImage = () => {
    onSelectFileChange(null);
    setFileError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    onAttachImage(null, null);
  };

  const loadExample = () => {
    onChangeCategory(EXAMPLE_REPORT.category);
    onChangeLocation(EXAMPLE_REPORT.location, {
      lat: 30.7398,
      lng: 76.7827,
    });
    onChangeText(EXAMPLE_REPORT.text);
    onChangeAdditionalDetails(EXAMPLE_REPORT.additionalDetails);
  };

  const hasPinnedCoords =
    typeof locationLat === 'number' &&
    Number.isFinite(locationLat) &&
    typeof locationLng === 'number' &&
    Number.isFinite(locationLng);

  const canAnalyze =
    !isAnalyzing &&
    (rawText.trim().length > 0 ||
      Boolean(multilingualVoice?.originalTranscript.trim()) ||
      Boolean(multilingualVoice?.translatedTranscript.trim()) ||
      locationInput.trim().length > 0 ||
      hasPinnedCoords ||
      Boolean(audioState) ||
      Boolean(selectedFile) ||
      Boolean(imageDataUrl));

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (canAnalyze) onAnalyze();
      }}
      className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl shadow-[0_1px_2px_rgba(32,37,34,0.04)] p-4 sm:p-7 space-y-7 min-w-0 overflow-hidden"
    >
      {/* STEP 1: Choose Emergency Category */}
      <section aria-labelledby="step-1-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-[#3E6349]">
              Step 1
            </span>
            <h2
              id="step-1-heading"
              className="text-lg font-semibold text-[#202522]"
            >
              Choose emergency category
            </h2>
          </div>
          <button
            type="button"
            onClick={loadExample}
            className="text-xs font-medium text-[#3E6349] hover:text-[#202522] underline underline-offset-2 cursor-pointer"
          >
            Fill with an example
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {CATEGORY_META_LIST.map(({ category: cat, icon: Icon, badgeClass }) => {
            const selected = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => onChangeCategory(cat)}
                aria-pressed={selected}
                className={`p-3 rounded-lg border text-left flex items-center gap-3 transition-colors cursor-pointer min-h-[52px] ${
                  selected
                    ? 'border-[#738477] bg-[#F0F4F1] ring-1 ring-[#738477]'
                    : 'border-[#E9EAE6] bg-[#FFFFFF] hover:bg-[#F8F8F6]'
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${badgeClass}`}
                >
                  <Icon className="w-4 h-4" aria-hidden="true" />
                </div>
                <span className="text-sm font-medium text-[#202522] min-w-0 break-words">
                  {cat}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* STEP 2: Clearly Separated Text, Voice, Image, Location & Details */}
      <section
        aria-labelledby="step-2-heading"
        className="space-y-5 pt-6 border-t border-[#E9EAE6]"
      >
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-[#3E6349]">
            Step 2
          </span>
          <h2 id="step-2-heading" className="text-lg font-semibold text-[#202522]">
            Provide information
          </h2>
          <p className="text-sm text-[#555A55] mt-0.5">
            Type a description, record a voice note, or attach an optional photo.
          </p>
        </div>

        {/* 2A. Text Description */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="raw-intake-textarea"
              className="text-sm font-medium text-[#202522]"
            >
              {audioState
                ? 'Voice Transcript & Written Description (editable)'
                : 'Written Description'}
            </label>
            {rawText.trim().length > 0 && (
              <button
                type="button"
                onClick={() => onChangeText('')}
                className="text-xs font-medium text-[#555A55] hover:text-[#202522] cursor-pointer"
              >
                Clear text
              </button>
            )}
          </div>
          <textarea
            id="raw-intake-textarea"
            rows={4}
            value={rawText}
            onChange={(e) => onChangeText(e.target.value)}
            placeholder="Example: A delivery truck hit a utility pole near Sector 17 about 10 minutes ago. Power lines are hanging low and the driver feels dizzy."
            className="w-full p-3.5 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] text-sm text-[#202522] placeholder:text-[#686D68] focus-visible:ring-2 focus-visible:ring-[#202522]/30 focus:border-[#738477] leading-relaxed"
          />
        </div>

        {/* 2B. Voice Recording (Multilingual MediaRecorder + Playback + Translation) */}
        <VoiceRecorderCard
          audioState={audioState}
          transcript={rawText}
          voiceLanguage={
            (multilingualVoice?.voiceLanguage as SupportedVoiceLanguageCode) ??
            'en'
          }
          detectedLanguage={multilingualVoice?.detectedLanguage ?? null}
          originalTranscript={multilingualVoice?.originalTranscript}
          translatedTranscript={multilingualVoice?.translatedTranscript ?? ''}
          onAudioChange={onAudioChange}
          onTranscriptChange={onChangeText}
          onMultilingualChange={onMultilingualChange}
        />

        {/* 2C. Location Field & Interactive OpenStreetMap Picker */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="intake-location"
              className="text-sm font-medium text-[#202522]"
            >
              Location
            </label>
            <button
              type="button"
              onClick={handleUseCurrentLocation}
              disabled={locatingGps}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#E9EAE6] bg-[#FFFFFF] hover:bg-[#F8F8F6] text-xs font-medium text-[#202522] cursor-pointer disabled:opacity-60"
            >
              {locatingGps ? (
                <Loader2
                  className="w-3.5 h-3.5 animate-spin text-[#D94A43]"
                  aria-hidden="true"
                />
              ) : (
                <Compass
                  className="w-3.5 h-3.5 text-[#D94A43]"
                  aria-hidden="true"
                />
              )}
              {locatingGps ? 'Locating GPS...' : 'Use Current Location'}
            </button>
          </div>
          <div className="relative">
            <MapPin
              className="w-4 h-4 text-[#555A55] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="intake-location"
              type="text"
              value={locationInput}
              onChange={(e) => onChangeLocation(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.preventDefault();
              }}
              placeholder="Street address, sector, or select pin on the map below"
              className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] text-sm text-[#202522] placeholder:text-[#686D68] focus-visible:ring-2 focus-visible:ring-[#202522]/30 focus:border-[#738477]"
            />
          </div>

          {gpsError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-[#FDF1F0] border border-[#F2C7C4] text-xs text-[#B83B35] flex items-start gap-2"
            >
              <AlertCircle
                className="w-4 h-4 shrink-0 mt-0.5 text-[#D94A43]"
                aria-hidden="true"
              />
              <span>{gpsError}</span>
            </div>
          )}

          <OpenStreetMapLocationPicker
            locationInput={locationInput}
            latitude={locationLat}
            longitude={locationLng}
            locatingGps={locatingGps}
            onSelectLocation={(address, coords) => {
              setGpsError(null);
              onChangeLocation(address, coords);
            }}
            onClearPin={() => {
              onChangeLocation(locationInput, { lat: null, lng: null });
            }}
          />
        </div>

        {/* 2D. Optional Image Upload */}
        <div className="space-y-2">
          <span className="block text-sm font-medium text-[#202522]">
            Photo Upload{' '}
            <span className="font-normal text-[#555A55]">(optional)</span>
          </span>

          {!imageDataUrl ? (
            <label
              htmlFor="scene-image-input"
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`flex flex-col items-center justify-center gap-2 p-5 rounded-lg border border-dashed cursor-pointer transition-colors text-center ${
                isDragging
                  ? 'border-[#738477] bg-[#F0F4F1]'
                  : 'border-[#D5D7D2] bg-[#F8F8F6] hover:border-[#738477]'
              }`}
            >
              <input
                ref={fileInputRef}
                id="scene-image-input"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                className="sr-only"
              />
              <Camera className="w-5 h-5 text-[#555A55]" aria-hidden="true" />
              <div>
                <p className="text-sm font-medium text-[#202522]">
                  Add a scene photo
                </p>
                <p className="text-xs text-[#555A55] mt-0.5">
                  JPEG, PNG, or WEBP up to 10 MB
                </p>
              </div>
            </label>
          ) : (
            <div className="rounded-lg border border-[#E9EAE6] bg-[#F8F8F6] p-3 flex items-center gap-3.5">
              <img
                src={imageDataUrl}
                alt={imageName || 'Scene photo preview'}
                className="w-16 h-16 object-cover rounded-lg border border-[#E9EAE6] shrink-0 bg-[#FFFFFF]"
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-[#202522] truncate">
                  {imageName || 'Attached scene photo'}
                </p>
                <div className="flex flex-wrap items-center gap-2 mt-1">
                  {imageMimeType && (
                    <span className="px-2 py-0.5 rounded-md bg-[#FFFFFF] text-[#555A55] border border-[#E9EAE6] text-[11px] font-medium uppercase">
                      {imageMimeType.replace('image/', '')}
                    </span>
                  )}
                  <span className="text-xs text-[#555A55]">
                    {selectedFile ? formatImageSize(selectedFile.size) : 'Attached'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={clearImage}
                aria-label="Remove photo"
                className="p-2 rounded-lg bg-[#FFFFFF] border border-[#E9EAE6] text-[#555A55] hover:text-[#D94A43] cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {fileError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-[#FDF1F0] border border-[#F2C7C4] text-xs text-[#B83B35] flex items-start gap-2"
            >
              <AlertCircle
                className="w-4 h-4 shrink-0 mt-0.5 text-[#D94A43]"
                aria-hidden="true"
              />
              <span>{fileError}</span>
            </div>
          )}
        </div>

        {/* 2E. Optional Additional Details */}
        <div className="space-y-1.5">
          <label
            htmlFor="additional-details"
            className="block text-sm font-medium text-[#202522]"
          >
            Additional Details{' '}
            <span className="font-normal text-[#555A55]">(optional)</span>
          </label>
          <input
            id="additional-details"
            type="text"
            value={additionalDetails}
            onChange={(e) => onChangeAdditionalDetails(e.target.value)}
            placeholder="Gate code, floor/apartment number, or access notes"
            className="w-full px-3.5 py-2.5 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] text-sm text-[#202522] placeholder:text-[#686D68] focus-visible:ring-2 focus-visible:ring-[#202522]/30 focus:border-[#738477]"
          />
        </div>
      </section>

      {analyzeError && (
        <div
          role="alert"
          className="p-4 rounded-lg bg-[#FDF1F0] border border-[#F2C7C4] text-xs text-[#B83B35] flex items-start gap-2.5"
        >
          <AlertCircle
            className="w-4 h-4 shrink-0 mt-0.5 text-[#D94A43]"
            aria-hidden="true"
          />
          <div>
            <p className="font-semibold">Unable to analyze report</p>
            <p className="mt-0.5">{analyzeError}</p>
          </div>
        </div>
      )}

      {/* STEP 3: Analyse Report Button */}
      <section
        aria-labelledby="step-3-heading"
        className="pt-6 border-t border-[#E9EAE6] space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            id="step-3-heading"
            className="text-xs font-semibold uppercase tracking-wider text-[#3E6349]"
          >
            Next — AI Organisation &amp; Review
          </span>
          <span className="text-xs text-[#555A55]">
            Nothing is saved or submitted until you review and confirm on the next screen.
          </span>
        </div>

        <button
          type="submit"
          disabled={!canAnalyze}
          className="w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-lg bg-[#D94A43] hover:bg-[#C23E37] disabled:bg-[#D5D7D2] text-white text-sm sm:text-base font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed min-h-[48px]"
        >
          {isAnalyzing ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
              Analysing Report...
            </>
          ) : (
            <>
              <ShieldCheck className="w-5 h-5" aria-hidden="true" />
              <span>Analyse Report</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </>
          )}
        </button>
      </section>
    </form>
  );
}
