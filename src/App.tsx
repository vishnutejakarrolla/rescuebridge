import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { EmergencyBar } from './components/EmergencyBar';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingPage } from './pages/LandingPage';

const AdminDashboardPage = lazy(() =>
  import('./pages/AdminDashboardPage').then((m) => ({
    default: m.AdminDashboardPage,
  }))
);
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const IncidentDetailPage = lazy(() =>
  import('./pages/IncidentDetailPage').then((m) => ({
    default: m.IncidentDetailPage,
  }))
);
const MyReportsPage = lazy(() =>
  import('./pages/MyReportsPage').then((m) => ({ default: m.MyReportsPage }))
);
const ReportPage = lazy(() =>
  import('./pages/ReportPage').then((m) => ({ default: m.ReportPage }))
);
const ExportModal = lazy(() =>
  import('./components/ExportModal').then((m) => ({ default: m.ExportModal }))
);
import {
  FIELD_METADATA,
  type ChecklistPriorityGroup,
  type FieldStatus,
  type IncidentCategory,
  type IncidentFieldKey,
  type IncidentRecord,
} from './types/incident';
import {
  closeIncidentApi,
  deleteIncidentApi,
  fetchIncidentsApi,
  patchIncidentApi,
} from './utils/api';
import {
  formatDispatchSummaryText,
  isConfirmedStatus,
} from './utils/reportExport';
import {
  createBlankIncident,
  loadIncidents,
  saveIncidents,
} from './utils/storage';

const ROUTE_TITLES: Record<string, string> = {
  '/': 'RescueBridge — When Every Second Matters',
  '/report': 'Report Emergency — RescueBridge',
  '/my-reports': 'My Reports — RescueBridge',
  '/history': 'My Reports — RescueBridge',
  '/dashboard': 'Dashboard — RescueBridge',
  '/admin': 'Admin Portal — RescueBridge',
};

function RouteTitleManager() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (pathname.startsWith('/incidents/')) {
      document.title = 'Incident Details & Timeline — RescueBridge';
      return;
    }
    document.title =
      ROUTE_TITLES[pathname] ?? 'RescueBridge — When Every Second Matters';
  }, [pathname]);
  return null;
}

export function App() {
  const [incidents, setIncidents] = useState<IncidentRecord[]>(() =>
    loadIncidents()
  );
  const [draftIncident, setDraftIncident] = useState<IncidentRecord>(() =>
    createBlankIncident()
  );
  const [activeId, setActiveId] = useState<string>(() => {
    const initial = loadIncidents();
    return initial[0]?.id ?? '';
  });
  const [copySuccess, setCopySuccess] = useState(false);
  const [exportTarget, setExportTarget] = useState<IncidentRecord | null>(null);

  const syncFromBackend = useCallback((remoteIncidents: IncidentRecord[]) => {
    const confirmedOnly = remoteIncidents.filter((inc) => inc.user_confirmed);
    setIncidents(confirmedOnly);
    setActiveId((prev) =>
      confirmedOnly.some((inc) => inc.id === prev)
        ? prev
        : (confirmedOnly[0]?.id ?? '')
    );
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchIncidentsApi().then((data) => {
      if (cancelled || !data) return;
      syncFromBackend(data.incidents);
    });
    return () => {
      cancelled = true;
    };
  }, [syncFromBackend]);

  useEffect(() => {
    saveIncidents(incidents);
  }, [incidents]);

  const activeIncident =
    incidents.find((inc) => inc.id === activeId) ?? incidents[0] ?? draftIncident;

  const handleSelectIncident = useCallback((id: string) => {
    setActiveId(id);
  }, []);

  const handleMergeIncident = useCallback((incident: IncidentRecord) => {
    if (!incident.user_confirmed) return;
    setIncidents((prev) => {
      if (prev.some((i) => i.id === incident.id)) {
        return prev.map((i) => (i.id === incident.id ? incident : i));
      }
      return [incident, ...prev];
    });
  }, []);

  const handleDelete = useCallback(
    (id: string) => {
      setIncidents((prev) => {
        const filtered = prev.filter((inc) => inc.id !== id);
        if (id === activeId) {
          setActiveId(filtered[0]?.id ?? '');
        }
        return filtered;
      });
      void deleteIncidentApi(id);
    },
    [activeId]
  );

  const handleDraftTextChange = useCallback((text: string) => {
    setDraftIncident((prev) => ({
      ...prev,
      raw_text: text,
      updated_at: new Date().toISOString(),
    }));
  }, []);

  const handleDraftCategoryChange = useCallback((category: IncidentCategory) => {
    setDraftIncident((prev) => ({
      ...prev,
      category,
      updated_at: new Date().toISOString(),
    }));
  }, []);

  const handleDraftLocationChange = useCallback(
    (
      location: string,
      coords?: { lat: number | null; lng: number | null }
    ) => {
      setDraftIncident((prev) => ({
        ...prev,
        user_location_input: location,
        ...(coords !== undefined
          ? { location_lat: coords.lat, location_lng: coords.lng }
          : {}),
        updated_at: new Date().toISOString(),
      }));
    },
    []
  );

  const handleDraftDetailsChange = useCallback((details: string) => {
    setDraftIncident((prev) => ({
      ...prev,
      additional_details: details,
      operator_notes: details,
      updated_at: new Date().toISOString(),
    }));
  }, []);

  const handleDraftAttachImage = useCallback(
    (
      file: File | null,
      dataUrl: string | null,
      resolvedMime?: string | null
    ) => {
      setDraftIncident((prev) => ({
        ...prev,
        image_name: file ? file.name : null,
        image_mime_type: file ? (resolvedMime ?? file.type) : null,
        image_data_url: dataUrl,
        updated_at: new Date().toISOString(),
      }));
    },
    []
  );

  const handleResetDraft = useCallback(() => {
    setDraftIncident(createBlankIncident());
  }, []);

  const handleReportSubmitted = useCallback((saved: IncidentRecord) => {
    setIncidents((prev) => {
      if (prev.some((i) => i.id === saved.id)) {
        return prev.map((i) => (i.id === saved.id ? saved : i));
      }
      return [saved, ...prev];
    });
    setActiveId(saved.id);
    setDraftIncident(createBlankIncident());
  }, []);

  const updateActiveRecord = useCallback(
    (
      updater: (prev: IncidentRecord) => IncidentRecord,
      syncToBackend?: (updated: IncidentRecord) => void
    ) => {
      const targetId = activeIncident.id;
      setIncidents((prevList) =>
        prevList.map((inc) => {
          if (inc.id !== targetId) return inc;
          const updated = updater(inc);
          if (syncToBackend) syncToBackend(updated);
          return updated;
        })
      );
    },
    [activeIncident.id]
  );

  const handleUpdateField = useCallback(
    (key: IncidentFieldKey, value: string | null, nextStatus?: FieldStatus) => {
      const now = new Date().toISOString();
      updateActiveRecord(
        (inc) => {
          const prevField = inc.fields[key] ?? {
            value: null,
            status: 'MISSING' as FieldStatus,
            evidence_quote: null,
          };
          const trimmed = value?.trim() || null;

          let resolvedStatus: FieldStatus = prevField.status;
          let verifiedAt = prevField.verified_at;

          if (!trimmed) {
            resolvedStatus = 'MISSING';
            verifiedAt = undefined;
          } else if (nextStatus) {
            resolvedStatus = nextStatus;
            verifiedAt = isConfirmedStatus(nextStatus) ? now : undefined;
          } else if (isConfirmedStatus(prevField.status)) {
            resolvedStatus = 'USER_REPORTED';
            verifiedAt = undefined;
          } else if (prevField.status === 'MISSING') {
            resolvedStatus = 'USER_REPORTED';
          }

          return {
            ...inc,
            updated_at: now,
            fields: {
              ...inc.fields,
              [key]: {
                ...prevField,
                value: trimmed,
                status: resolvedStatus,
                verified_at: verifiedAt,
              },
            },
          };
        }
      );
    },
    [updateActiveRecord]
  );

  const handleConfirmAllDetails = useCallback(() => {
    const now = new Date().toISOString();
    updateActiveRecord(
      (inc) => {
        const nextFields = { ...inc.fields };
        for (const { key } of FIELD_METADATA) {
          const f = nextFields[key];
          if (f?.value?.trim() && !isConfirmedStatus(f.status)) {
            nextFields[key] = {
              ...f,
              status: 'USER_VERIFIED',
              verified_at: now,
            };
          }
        }
        return {
          ...inc,
          updated_at: now,
          fields: nextFields,
        };
      }
    );
  }, [updateActiveRecord]);

  const handleUpdateNotes = useCallback(
    (notes: string) => {
      updateActiveRecord(
        (inc) => ({
          ...inc,
          operator_notes: notes,
          updated_at: new Date().toISOString(),
        }),
        (updated) =>
          void patchIncidentApi(updated.id, {
            operator_notes: updated.operator_notes,
          })
      );
    },
    [updateActiveRecord]
  );

  const handleToggleChecklistItem = useCallback(
    (itemId: string) => {
      updateActiveRecord(
        (inc) => ({
          ...inc,
          updated_at: new Date().toISOString(),
          checklist: inc.checklist.map((item) =>
            item.id === itemId ? { ...item, completed: !item.completed } : item
          ),
        }),
        (updated) =>
          void patchIncidentApi(updated.id, { checklist: updated.checklist })
      );
    },
    [updateActiveRecord]
  );

  const handleAddChecklistItem = useCallback(
    (priorityGroup: ChecklistPriorityGroup, text: string) => {
      updateActiveRecord(
        (inc) => ({
          ...inc,
          updated_at: new Date().toISOString(),
          checklist: [
            ...inc.checklist,
            {
              id: `chk_${Math.random().toString(36).slice(2, 10)}`,
              priority_group: priorityGroup,
              text,
              completed: false,
              source: 'OPERATOR',
            },
          ],
        }),
        (updated) =>
          void patchIncidentApi(updated.id, { checklist: updated.checklist })
      );
    },
    [updateActiveRecord]
  );

  const handleCloseReport = useCallback(async (id: string) => {
    const closed = await closeIncidentApi(id);
    setIncidents((prev) =>
      prev.map((inc) => (inc.id === closed.id ? closed : inc))
    );
  }, []);

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(
        formatDispatchSummaryText(activeIncident)
      );
      setCopySuccess(true);
      window.setTimeout(() => setCopySuccess(false), 2500);
    } catch {
      setExportTarget(activeIncident);
    }
  };

  const detailPageElement = (
    <IncidentDetailPage
      incidents={incidents}
      activeIncident={activeIncident}
      onSelectIncident={handleSelectIncident}
      onMergeIncident={handleMergeIncident}
      onUpdateField={handleUpdateField}
      onConfirmAllDetails={handleConfirmAllDetails}
      onUpdateNotes={handleUpdateNotes}
      onToggleChecklistItem={handleToggleChecklistItem}
      onAddChecklistItem={handleAddChecklistItem}
      onCloseReport={handleCloseReport}
      onCopySummary={handleCopySummary}
      copySuccess={copySuccess}
      onOpenExport={() => setExportTarget(activeIncident)}
    />
  );

  const routeFallback = (
    <div
      role="status"
      aria-live="polite"
      className="bg-[#FFFFFF] border border-[#E9EAE6] rounded-xl p-8 text-center text-sm text-[#555A55]"
    >
      Loading view...
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8F8F6] text-[#202522] overflow-x-clip">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:px-4 focus:py-2.5 focus:rounded-lg focus:bg-[#202522] focus:text-white focus:text-sm focus:font-semibold"
      >
        Skip to main content
      </a>

      <EmergencyBar />

      <main
        id="main-content"
        tabIndex={-1}
        className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 min-w-0 focus:outline-none"
      >
        <div className="sr-only" role="status" aria-live="polite">
          {copySuccess ? 'Report summary copied to clipboard.' : ''}
        </div>

        <RouteTitleManager />

        <ErrorBoundary>
          <Suspense fallback={routeFallback}>
            <Routes>
            <Route
              path="/"
              element={
                <LandingPage
                  incidents={incidents}
                  onSyncFromBackend={syncFromBackend}
                  onSelectIncident={handleSelectIncident}
                />
              }
            />
            <Route
              path="/report"
              element={
                <ReportPage
                  activeDraft={draftIncident}
                  onChangeText={handleDraftTextChange}
                  onChangeCategory={handleDraftCategoryChange}
                  onChangeLocation={handleDraftLocationChange}
                  onChangeAdditionalDetails={handleDraftDetailsChange}
                  onAttachImage={handleDraftAttachImage}
                  onResetDraft={handleResetDraft}
                  onReportSubmitted={handleReportSubmitted}
                  onOpenSubmittedExport={(inc) => setExportTarget(inc)}
                />
              }
            />
            <Route
              path="/my-reports"
              element={
                <MyReportsPage
                  incidents={incidents}
                  onSyncFromBackend={syncFromBackend}
                  onSelectIncident={handleSelectIncident}
                  onDeleteIncident={handleDelete}
                />
              }
            />
            <Route
              path="/history"
              element={
                <MyReportsPage
                  incidents={incidents}
                  onSyncFromBackend={syncFromBackend}
                  onSelectIncident={handleSelectIncident}
                  onDeleteIncident={handleDelete}
                />
              }
            />
            <Route path="/incidents/:id" element={detailPageElement} />
            <Route path="/admin" element={<AdminDashboardPage />} />
            <Route
              path="/dashboard"
              element={
                <DashboardPage
                  incidents={incidents}
                  onSyncFromBackend={syncFromBackend}
                  onSelectIncident={handleSelectIncident}
                />
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          </Suspense>
        </ErrorBoundary>
      </main>

      {exportTarget && (
        <Suspense fallback={null}>
          <ExportModal
            incident={exportTarget}
            isOpen={Boolean(exportTarget)}
            onClose={() => setExportTarget(null)}
          />
        </Suspense>
      )}
    </div>
  );
}

export default App;
