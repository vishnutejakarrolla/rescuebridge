import crypto from 'node:crypto';
import { getDatabaseStatus } from '../db/connect.js';
import {
  INCIDENT_CATEGORIES,
  IncidentModel,
  buildIncidentTimeline,
  normalizeCategory,
  toIncidentDTO,
  type AdminAuditEntry,
  type AdminManagedStatus,
  type IncidentCategory,
  type IncidentDTO,
  type IncidentSeverity,
  type StoredIncidentRecord,
} from '../models/Incident.js';

// Strictly real user-confirmed reports only; never seed fake emergency incidents.
const memoryStore: StoredIncidentRecord[] = [];

export type AccessResult<T> =
  | { outcome: 'ok'; data: T }
  | { outcome: 'not_found' }
  | { outcome: 'forbidden' };

export interface ListIncidentsFilter {
  reporterToken: string;
  search?: string;
  category?: string;
  severity?: string;
  reportStatus?: 'ALL' | AdminManagedStatus;
  verificationStatus?: 'ALL' | 'CONFIRMED' | 'NEEDS_REVIEW';
}

export function isIncidentFullyConfirmed(incident: IncidentDTO): boolean {
  if (!incident.user_confirmed) return false;
  const values = Object.values(incident.fields);
  return values.every(
    (f) =>
      f.status === 'USER_VERIFIED' ||
      f.status === 'INDEPENDENTLY_VERIFIED' ||
      f.status === 'MISSING'
  );
}

function stripPrivateFields(record: StoredIncidentRecord): IncidentDTO {
  const { reporter_token: _token, client_submission_id: _subId, ...dto } =
    record;
  return {
    ...dto,
    category: normalizeCategory(dto.category),
  };
}

export function matchesFilter(
  inc: IncidentDTO,
  filter: ListIncidentsFilter
): boolean {
  if (
    filter.category &&
    filter.category !== 'ALL' &&
    inc.category !== filter.category
  ) {
    return false;
  }
  if (
    filter.severity &&
    filter.severity !== 'ALL' &&
    inc.severity !== filter.severity
  ) {
    return false;
  }
  if (
    filter.reportStatus &&
    filter.reportStatus !== 'ALL' &&
    inc.status !== filter.reportStatus
  ) {
    return false;
  }
  if (
    filter.verificationStatus === 'CONFIRMED' &&
    !isIncidentFullyConfirmed(inc)
  ) {
    return false;
  }
  if (
    filter.verificationStatus === 'NEEDS_REVIEW' &&
    isIncidentFullyConfirmed(inc)
  ) {
    return false;
  }
  if (filter.search?.trim()) {
    const q = filter.search.trim().toLowerCase();
    const haystack = [
      inc.id,
      inc.category,
      inc.status,
      inc.summary,
      inc.raw_text,
      inc.user_location_input,
      inc.additional_details,
      inc.fields.incident_type.value,
      inc.fields.reported_location.value,
      inc.fields.hazards.value,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    if (!haystack.includes(q)) return false;
  }
  return true;
}

export async function listIncidents(
  filter: ListIncidentsFilter
): Promise<IncidentDTO[]> {
  const { connected } = getDatabaseStatus();
  let all: IncidentDTO[];

  if (connected) {
    const docs = await IncidentModel.find({
      reporter_token: filter.reporterToken,
      user_confirmed: true,
    })
      .sort({ createdAt: -1 })
      .exec();
    all = docs.map(toIncidentDTO);
  } else {
    all = memoryStore
      .filter(
        (inc) =>
          inc.reporter_token === filter.reporterToken && inc.user_confirmed
      )
      .sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      )
      .map(stripPrivateFields);
  }

  return all.filter((inc) => matchesFilter(inc, filter));
}

export async function getIncidentByIdScoped(
  id: string,
  reporterToken: string
): Promise<AccessResult<IncidentDTO>> {
  const { connected } = getDatabaseStatus();
  if (connected) {
    const doc = await IncidentModel.findOne({ incidentCode: id }).exec();
    if (!doc) return { outcome: 'not_found' };
    if (doc.reporter_token !== reporterToken) return { outcome: 'forbidden' };
    return { outcome: 'ok', data: toIncidentDTO(doc) };
  }

  const found = memoryStore.find((inc) => inc.id === id);
  if (!found) return { outcome: 'not_found' };
  if (found.reporter_token !== reporterToken) return { outcome: 'forbidden' };
  return { outcome: 'ok', data: stripPrivateFields(found) };
}

export async function findByClientSubmissionId(
  reporterToken: string,
  clientSubmissionId: string
): Promise<IncidentDTO | null> {
  const { connected } = getDatabaseStatus();
  if (connected) {
    const existing = await IncidentModel.findOne({
      reporter_token: reporterToken,
      client_submission_id: clientSubmissionId,
    }).exec();
    return existing ? toIncidentDTO(existing) : null;
  }
  const found = memoryStore.find(
    (inc) =>
      inc.reporter_token === reporterToken &&
      inc.client_submission_id === clientSubmissionId
  );
  return found ? stripPrivateFields(found) : null;
}

export async function createConfirmedIncident(
  input: Omit<
    StoredIncidentRecord,
    | 'created_at'
    | 'updated_at'
    | 'timeline'
    | 'audit_history'
    | 'submitted_at'
    | 'closed_at'
  > & {
    created_at?: string;
    updated_at?: string;
  }
): Promise<IncidentDTO> {
  if (!input.user_confirmed) {
    throw new Error('Cannot store an unconfirmed incident report.');
  }

  if (input.client_submission_id) {
    const duplicate = await findByClientSubmissionId(
      input.reporter_token,
      input.client_submission_id
    );
    if (duplicate) {
      return duplicate;
    }
  }

  const now = new Date().toISOString();
  const draftCreatedAt = input.draft_created_at ?? input.analyzed_at ?? now;
  const confirmedAt = input.confirmed_at ?? now;
  const submittedAt = now;
  const timeline = buildIncidentTimeline({
    status: 'Submitted',
    draft_created_at: draftCreatedAt,
    analyzed_at: input.analyzed_at,
    confirmed_at: confirmedAt,
    submitted_at: submittedAt,
    closed_at: null,
  });

  const { connected } = getDatabaseStatus();

  if (connected) {
    const created = await IncidentModel.create({
      incidentCode: input.id,
      reporter_token: input.reporter_token,
      client_submission_id: input.client_submission_id ?? null,
      draft_created_at: draftCreatedAt,
      analyzed_at: input.analyzed_at,
      confirmed_at: confirmedAt,
      submitted_at: submittedAt,
      closed_at: null,
      user_confirmed: true,
      status: 'Submitted',
      timeline,
      audit_history: [],
      category: normalizeCategory(input.category),
      severity: input.severity,
      summary: input.summary,
      ai_summary_draft: input.ai_summary_draft ?? null,
      user_location_input: input.user_location_input,
      location_lat: input.location_lat ?? null,
      location_lng: input.location_lng ?? null,
      additional_details: input.additional_details,
      raw_text: input.raw_text,
      image_name: input.image_name,
      image_mime_type: input.image_mime_type,
      image_data_url: input.image_data_url,
      audio_attached: input.audio_attached,
      voice_language: input.voice_language ?? null,
      detected_language: input.detected_language ?? null,
      original_transcript: input.original_transcript ?? null,
      translated_transcript: input.translated_transcript ?? null,
      ai_model: input.ai_model,
      fields: input.fields,
      checklist: input.checklist,
      operator_notes: input.operator_notes,
    });
    return toIncidentDTO(created);
  }

  const record: StoredIncidentRecord = {
    ...input,
    draft_created_at: draftCreatedAt,
    confirmed_at: confirmedAt,
    submitted_at: submittedAt,
    closed_at: null,
    status: 'Submitted',
    timeline,
    audit_history: [],
    user_confirmed: true,
    created_at: input.created_at ?? now,
    updated_at: input.updated_at ?? now,
  };
  memoryStore.unshift(record);
  return stripPrivateFields(record);
}

export async function closeIncidentByOwner(
  id: string,
  reporterToken: string
): Promise<AccessResult<IncidentDTO>> {
  const access = await getIncidentByIdScoped(id, reporterToken);
  if (access.outcome !== 'ok') return access;

  const existing = access.data;
  if (existing.status === 'Closed') {
    return { outcome: 'ok', data: existing };
  }

  const now = new Date().toISOString();
  const nextTimeline = buildIncidentTimeline({
    status: 'Closed',
    draft_created_at: existing.draft_created_at ?? existing.created_at,
    analyzed_at: existing.analyzed_at,
    confirmed_at: existing.confirmed_at ?? existing.submitted_at ?? existing.created_at,
    submitted_at: existing.submitted_at ?? existing.created_at,
    closed_at: now,
  });

  const { connected } = getDatabaseStatus();
  if (connected) {
    const updated = await IncidentModel.findOneAndUpdate(
      { incidentCode: id, reporter_token: reporterToken },
      {
        $set: {
          status: 'Closed',
          closed_at: now,
          timeline: nextTimeline,
        },
      },
      { new: true }
    ).exec();
    return updated
      ? { outcome: 'ok', data: toIncidentDTO(updated) }
      : { outcome: 'not_found' };
  }

  const idx = memoryStore.findIndex(
    (inc) => inc.id === id && inc.reporter_token === reporterToken
  );
  if (idx === -1) return { outcome: 'not_found' };

  const updated: StoredIncidentRecord = {
    ...memoryStore[idx],
    status: 'Closed',
    closed_at: now,
    timeline: nextTimeline,
    updated_at: now,
  };
  memoryStore[idx] = updated;
  return { outcome: 'ok', data: stripPrivateFields(updated) };
}

export async function updateIncidentNotesOrChecklist(
  id: string,
  reporterToken: string,
  patch: Partial<
    Pick<
      IncidentDTO,
      'checklist' | 'operator_notes' | 'additional_details'
    >
  >
): Promise<AccessResult<IncidentDTO>> {
  const access = await getIncidentByIdScoped(id, reporterToken);
  if (access.outcome !== 'ok') return access;

  const { connected } = getDatabaseStatus();
  if (connected) {
    const updated = await IncidentModel.findOneAndUpdate(
      { incidentCode: id, reporter_token: reporterToken },
      { $set: patch },
      { new: true }
    ).exec();
    return updated
      ? { outcome: 'ok', data: toIncidentDTO(updated) }
      : { outcome: 'not_found' };
  }

  const idx = memoryStore.findIndex(
    (inc) => inc.id === id && inc.reporter_token === reporterToken
  );
  if (idx === -1) return { outcome: 'not_found' };
  const updated: StoredIncidentRecord = {
    ...memoryStore[idx],
    ...patch,
    updated_at: new Date().toISOString(),
  };
  memoryStore[idx] = updated;
  return { outcome: 'ok', data: stripPrivateFields(updated) };
}

export async function deleteIncident(
  id: string,
  reporterToken: string
): Promise<AccessResult<boolean>> {
  const access = await getIncidentByIdScoped(id, reporterToken);
  if (access.outcome !== 'ok') return access;

  const { connected } = getDatabaseStatus();
  if (connected) {
    const result = await IncidentModel.deleteOne({
      incidentCode: id,
      reporter_token: reporterToken,
    }).exec();
    return { outcome: 'ok', data: result.deletedCount > 0 };
  }
  const idx = memoryStore.findIndex(
    (inc) => inc.id === id && inc.reporter_token === reporterToken
  );
  if (idx === -1) return { outcome: 'not_found' };
  memoryStore.splice(idx, 1);
  return { outcome: 'ok', data: true };
}

export function computeDashboardStats(incidents: IncidentDTO[]) {
  const byCategory = {} as Record<IncidentCategory, number>;
  for (const cat of INCIDENT_CATEGORIES) {
    byCategory[cat] = 0;
  }

  const bySeverity: Record<IncidentSeverity, number> = {
    CRITICAL: 0,
    HIGH: 0,
    MODERATE: 0,
    LOW: 0,
  };

  let confirmed = 0;
  let openSubmitted = 0;
  let underReview = 0;
  let actionTaken = 0;
  let closed = 0;
  let submittedToday = 0;

  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);
  const todayStartMs = todayStart.getTime();

  for (const inc of incidents) {
    const normalizedCat = normalizeCategory(inc.category);
    byCategory[normalizedCat] = (byCategory[normalizedCat] ?? 0) + 1;
    bySeverity[inc.severity] = (bySeverity[inc.severity] ?? 0) + 1;
    if (isIncidentFullyConfirmed(inc)) confirmed += 1;
    if (inc.status === 'Submitted') openSubmitted += 1;
    else if (inc.status === 'Under Review') underReview += 1;
    else if (inc.status === 'Action Taken') actionTaken += 1;
    else if (inc.status === 'Closed') closed += 1;

    const subMs = new Date(inc.submitted_at || inc.created_at).getTime();
    if (Number.isFinite(subMs) && subMs >= todayStartMs) {
      submittedToday += 1;
    }
  }

  return {
    total: incidents.length,
    submittedToday,
    openSubmitted,
    underReview,
    actionTaken,
    confirmed,
    needsReview: incidents.length - confirmed,
    closed,
    byCategory,
    bySeverity,
  };
}

export interface AdminReportsQuery {
  search?: string;
  category?: string;
  status?: string;
  dateFrom?: string;
  dateTo?: string;
  sortBy?: 'created_at' | 'id' | 'category' | 'status';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

export async function getAllConfirmedReportsForAdmin(options?: {
  includeImage?: boolean;
}): Promise<IncidentDTO[]> {
  const includeImage = options?.includeImage ?? false;
  const { connected } = getDatabaseStatus();
  if (connected) {
    const query = IncidentModel.find({ user_confirmed: true }).sort({
      createdAt: -1,
    });
    if (!includeImage) {
      query.select('-image_data_url');
    }
    const docs = await query.exec();
    return docs.map(toIncidentDTO);
  }
  return memoryStore
    .filter((inc) => inc.user_confirmed)
    .sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    )
    .map((record) => {
      const dto = stripPrivateFields(record);
      return includeImage ? dto : { ...dto, image_data_url: null };
    });
}

export async function listAdminReports(query: AdminReportsQuery): Promise<{
  reports: IncidentDTO[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}> {
  const all = await getAllConfirmedReportsForAdmin({ includeImage: false });

  const searchLower = query.search?.trim().toLowerCase() || '';
  const fromMs = query.dateFrom
    ? new Date(`${query.dateFrom}T00:00:00.000Z`).getTime()
    : null;
  const toMs = query.dateTo
    ? new Date(`${query.dateTo}T23:59:59.999Z`).getTime()
    : null;

  const filtered = all.filter((inc) => {
    if (query.category && query.category !== 'ALL' && inc.category !== query.category) {
      return false;
    }
    if (query.status && query.status !== 'ALL' && inc.status !== query.status) {
      return false;
    }

    const createdMs = new Date(inc.submitted_at || inc.created_at).getTime();
    if (fromMs !== null && Number.isFinite(fromMs) && createdMs < fromMs) {
      return false;
    }
    if (toMs !== null && Number.isFinite(toMs) && createdMs > toMs) {
      return false;
    }

    if (searchLower) {
      const hay = [
        inc.id,
        inc.category,
        inc.status,
        inc.summary,
        inc.user_location_input,
        inc.fields.incident_type.value,
        inc.fields.reported_location.value,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(searchLower)) return false;
    }

    return true;
  });

  const sortBy = query.sortBy ?? 'created_at';
  const dir = query.sortOrder === 'asc' ? 1 : -1;

  filtered.sort((a, b) => {
    if (sortBy === 'id') return a.id.localeCompare(b.id) * dir;
    if (sortBy === 'category') return a.category.localeCompare(b.category) * dir;
    if (sortBy === 'status') return a.status.localeCompare(b.status) * dir;
    const tA = new Date(a.submitted_at || a.created_at).getTime();
    const tB = new Date(b.submitted_at || b.created_at).getTime();
    return (tA - tB) * dir;
  });

  const limit = Math.max(1, Math.min(200, Math.floor(query.limit ?? 10)));
  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const page = Math.max(1, Math.min(totalPages, Math.floor(query.page ?? 1)));
  const startIdx = (page - 1) * limit;

  return {
    reports: filtered.slice(startIdx, startIdx + limit),
    total,
    page,
    limit,
    totalPages,
  };
}

export async function getAdminReportById(
  id: string,
  canViewEvidence: boolean
): Promise<(IncidentDTO & { evidence_restricted?: boolean }) | null> {
  const { connected } = getDatabaseStatus();
  let dto: IncidentDTO | null = null;

  if (connected) {
    const doc = await IncidentModel.findOne({
      incidentCode: id,
      user_confirmed: true,
    }).exec();
    dto = doc ? toIncidentDTO(doc) : null;
  } else {
    const found = memoryStore.find(
      (inc) => inc.id === id && inc.user_confirmed
    );
    dto = found ? stripPrivateFields(found) : null;
  }

  if (!dto) return null;
  if (!canViewEvidence && dto.image_data_url) {
    return {
      ...dto,
      image_data_url: null,
      evidence_restricted: true,
    };
  }
  return dto;
}

export async function updateAdminReportStatus(input: {
  id: string;
  adminId: string;
  nextStatus: AdminManagedStatus;
  note?: string | null;
}): Promise<IncidentDTO | null> {
  const { connected } = getDatabaseStatus();
  const existing = await getAdminReportById(input.id, true);
  if (!existing) return null;

  const now = new Date().toISOString();
  const previousStatus = existing.status;
  const auditEntry: AdminAuditEntry = {
    id: `aud_${crypto.randomBytes(4).toString('hex')}`,
    admin_id: input.adminId,
    timestamp: now,
    previous_status: previousStatus,
    new_status: input.nextStatus,
    note: input.note?.trim() ? input.note.trim().slice(0, 500) : null,
  };

  const closedAt =
    input.nextStatus === 'Closed' ? (existing.closed_at ?? now) : null;
  const nextTimeline = buildIncidentTimeline({
    status: input.nextStatus,
    draft_created_at: existing.draft_created_at ?? existing.created_at,
    analyzed_at: existing.analyzed_at,
    confirmed_at:
      existing.confirmed_at ?? existing.submitted_at ?? existing.created_at,
    submitted_at: existing.submitted_at ?? existing.created_at,
    closed_at: closedAt,
  });

  if (connected) {
    const updated = await IncidentModel.findOneAndUpdate(
      { incidentCode: input.id, user_confirmed: true },
      {
        $set: {
          status: input.nextStatus,
          closed_at: closedAt,
          timeline: nextTimeline,
        },
        $push: {
          audit_history: auditEntry,
        },
      },
      { new: true }
    ).exec();
    return updated ? toIncidentDTO(updated) : null;
  }

  const idx = memoryStore.findIndex(
    (inc) => inc.id === input.id && inc.user_confirmed
  );
  if (idx === -1) return null;
  const prev = memoryStore[idx];
  const updated: StoredIncidentRecord = {
    ...prev,
    status: input.nextStatus,
    closed_at: closedAt,
    timeline: nextTimeline,
    audit_history: [...(prev.audit_history ?? []), auditEntry],
    updated_at: now,
  };
  memoryStore[idx] = updated;
  return stripPrivateFields(updated);
}
