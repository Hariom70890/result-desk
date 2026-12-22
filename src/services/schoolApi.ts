import type {
  AdminSchoolSummary,
  AuthSessionUser,
  AuthStatusResponse,
  CertificateRecord,
  CreateAdminSchoolPayload,
  SchoolWorkspace,
  StudentMarksRecord,
  StudentRecord,
  UpdateAdminSchoolPayload,
} from '../types/school';
import { normalizeClassLabel, normalizeStreamLabel } from '../utils/classPresets';

export type StorageMode = 'mongodb';

export interface WorkspaceScopeSelection {
  className: string;
  stream: string;
}

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export class MongoConfigError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'MongoConfigError';
    this.code = code;
  }
}

// Keep session tokens strictly in JS memory — never in localStorage or sessionStorage
let inMemoryAuthToken: string | null = null;
let inMemoryAdminSchoolId: string | null = null;
let onUnauthorizedHandler: ((message: string) => void) | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

export function setAdminTargetSchoolId(schoolId: string | null): void {
  inMemoryAdminSchoolId = schoolId;
}

export function getAdminTargetSchoolId(): string | null {
  return inMemoryAdminSchoolId;
}

export function clearAuthState(): void {
  inMemoryAuthToken = null;
  inMemoryAdminSchoolId = null;
}

export function registerUnauthorizedHandler(handler: ((message: string) => void) | null): void {
  onUnauthorizedHandler = handler;
}

async function apiRequest<T>(
  url: string,
  init?: RequestInit,
  options?: {
    scope?: WorkspaceScopeSelection;
    skipAuthRedirect?: boolean;
    includeAdminSchoolHeader?: boolean;
  },
): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set('X-Requested-With', 'ResultSheetApp');

  if (inMemoryAuthToken) {
    headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
  }
  if (options?.includeAdminSchoolHeader && inMemoryAdminSchoolId) {
    headers.set('X-Admin-School-Id', inMemoryAdminSchoolId);
  }
  if (options?.scope?.className) {
    const cls = normalizeClassLabel(options.scope.className);
    headers.set('X-School-Class', cls);
    headers.set('X-School-Stream', normalizeStreamLabel(cls, options.scope.stream));
  }
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    ...init,
    credentials: 'same-origin',
    headers,
  });

  if (!res.ok) {
    let payload: { code?: string; error?: string } = {};
    try {
      payload = (await res.json()) as { code?: string; error?: string };
    } catch {
      // Ignore non-JSON error body
    }

    const message = payload.error || `Request failed with status ${res.status}.`;
    const code = payload.code || 'REQUEST_FAILED';

    if (
      res.status === 503 &&
      (code === 'MONGODB_NOT_CONFIGURED' || code === 'MONGODB_CONNECTION_FAILED')
    ) {
      throw new MongoConfigError(code, message);
    }

    if (
      !options?.skipAuthRedirect &&
      (res.status === 401 || code === 'SCHOOL_DISABLED')
    ) {
      onUnauthorizedHandler?.(message);
    }

    throw new ApiError(res.status, code, message);
  }

  return (await res.json()) as T;
}

// =========================================================================
// Auth Endpoints
// =========================================================================
export async function fetchAuthStatus(): Promise<AuthStatusResponse> {
  return apiRequest<AuthStatusResponse>(
    '/api/auth/status',
    { method: 'GET' },
    { skipAuthRedirect: true },
  );
}

export async function claimMasterAdmin(
  loginId: string,
  password: string,
): Promise<{ token: string; user: AuthSessionUser }> {
  const result = await apiRequest<{ token: string; user: AuthSessionUser }>(
    '/api/auth/admin-setup',
    {
      method: 'POST',
      body: JSON.stringify({ loginId, password }),
    },
    { skipAuthRedirect: true },
  );
  setAuthToken(result.token);
  setAdminTargetSchoolId(null);
  return result;
}

export async function loginWithCredentials(
  loginId: string,
  password: string,
): Promise<{ token: string; user: AuthSessionUser }> {
  const result = await apiRequest<{ token: string; user: AuthSessionUser }>(
    '/api/auth/login',
    {
      method: 'POST',
      body: JSON.stringify({ loginId, password }),
    },
    { skipAuthRedirect: true },
  );
  setAuthToken(result.token);
  setAdminTargetSchoolId(null);
  return result;
}

export async function fetchCurrentSessionUser(): Promise<AuthSessionUser | null> {
  try {
    const res = await apiRequest<{ user: AuthSessionUser }>(
      '/api/auth/me',
      { method: 'GET' },
      { skipAuthRedirect: true },
    );
    return res.user ?? null;
  } catch (err) {
    if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
      return null;
    }
    throw err;
  }
}

export async function logoutSession(): Promise<void> {
  try {
    await apiRequest<{ ok: boolean }>(
      '/api/auth/logout',
      { method: 'POST' },
      { skipAuthRedirect: true },
    );
  } catch {
    // Clear local state regardless of transient network failure
  } finally {
    clearAuthState();
  }
}

// =========================================================================
// Master Admin School Management Endpoints
// =========================================================================
export async function fetchAdminSchools(): Promise<AdminSchoolSummary[]> {
  const res = await apiRequest<{ schools: AdminSchoolSummary[] }>('/api/admin/schools', {
    method: 'GET',
  });
  return res.schools;
}

export async function createAdminSchool(
  payload: CreateAdminSchoolPayload,
): Promise<AdminSchoolSummary> {
  const res = await apiRequest<{ school: AdminSchoolSummary }>('/api/admin/schools', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.school;
}

export async function updateAdminSchool(
  schoolId: string,
  payload: UpdateAdminSchoolPayload,
): Promise<AdminSchoolSummary | null> {
  const res = await apiRequest<{ ok: boolean; school: AdminSchoolSummary | null }>(
    `/api/admin/schools/${encodeURIComponent(schoolId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  );
  return res.school;
}

export async function deleteAdminSchool(schoolId: string): Promise<void> {
  await apiRequest<{ ok: boolean }>(
    `/api/admin/schools/${encodeURIComponent(schoolId)}`,
    {
      method: 'DELETE',
    },
  );
}

// =========================================================================
// Tenant-Isolated School Workspace Endpoints
// =========================================================================
export async function loadAllSchoolData(): Promise<{
  workspace: SchoolWorkspace;
  students: StudentRecord[];
  marksMap: Record<string, StudentMarksRecord>;
  certificates: CertificateRecord[];
  isNewWorkspace: boolean;
  canEditProfile: boolean;
  lockedProfileFields: string[];
  storageMode: StorageMode;
}> {
  const data = await apiRequest<{
    workspace: SchoolWorkspace;
    students: StudentRecord[];
    marksMap: Record<string, StudentMarksRecord>;
    certificates: CertificateRecord[];
    isNewWorkspace: boolean;
    canEditProfile: boolean;
    lockedProfileFields?: string[];
  }>('/api/school/workspace', { method: 'GET' }, { includeAdminSchoolHeader: true });

  return {
    ...data,
    lockedProfileFields: Array.isArray(data.lockedProfileFields)
      ? data.lockedProfileFields
      : ['schoolName', 'session'],
    storageMode: 'mongodb',
  };
}

export async function updateSchoolSection(
  patch: Partial<
    Pick<
      SchoolWorkspace,
      | 'profile'
      | 'mainSubjects'
      | 'additionalSubjects'
      | 'coScholasticSubjects'
      | 'marksSetting'
      | 'dateSheet'
      | 'workingDays'
      | 'classConfigs'
    >
  >,
): Promise<{ ok: boolean; profile?: SchoolWorkspace['profile'] }> {
  return apiRequest<{ ok: boolean; profile?: SchoolWorkspace['profile'] }>(
    '/api/school/workspace',
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    },
    { includeAdminSchoolHeader: true },
  );
}

export async function saveStudentRecord(
  student: Omit<StudentRecord, 'createdAt' | 'updatedAt'>,
): Promise<void> {
  await apiRequest<{ ok: boolean }>(
    `/api/school/students/${encodeURIComponent(student.id)}`,
    {
      method: 'PUT',
      body: JSON.stringify(student),
    },
    { includeAdminSchoolHeader: true },
  );
}

export async function deleteStudentAndMarks(studentId: string): Promise<void> {
  await apiRequest<{ ok: boolean }>(
    `/api/school/students/${encodeURIComponent(studentId)}`,
    {
      method: 'DELETE',
    },
    { includeAdminSchoolHeader: true },
  );
}

export async function batchSaveMarks(
  updates: Array<{
    studentId: string;
    record: StudentMarksRecord;
    field:
      | 'monthlyMain'
      | 'monthlyAdditional'
      | 'examMain'
      | 'examAdditional'
      | 'coScholastic'
      | 'monthlyAttendance'
      | 'examAttendance';
  }>,
): Promise<void> {
  if (updates.length === 0) return;

  await apiRequest<{ ok: boolean }>(
    '/api/school/marks/batch',
    {
      method: 'POST',
      body: JSON.stringify({
        updates: updates.map((item) => ({
          studentId: item.studentId,
          field: item.field,
          value: item.record[item.field],
        })),
      }),
    },
    { includeAdminSchoolHeader: true },
  );
}

export async function bulkImportStudents(
  students: Array<Omit<StudentRecord, 'createdAt' | 'updatedAt'>>,
): Promise<void> {
  await apiRequest<{ ok: boolean }>(
    '/api/school/students/bulk',
    {
      method: 'POST',
      body: JSON.stringify({ students }),
    },
    { includeAdminSchoolHeader: true },
  );
}

export async function saveCertificateRecord(
  cert: Omit<CertificateRecord, 'createdAt' | 'updatedAt'>,
): Promise<void> {
  await apiRequest<{ ok: boolean }>(
    `/api/school/certificates/${encodeURIComponent(cert.id)}`,
    {
      method: 'PUT',
      body: JSON.stringify(cert),
    },
    { includeAdminSchoolHeader: true },
  );
}

export async function deleteCertificateRecord(certId: string): Promise<void> {
  await apiRequest<{ ok: boolean }>(
    `/api/school/certificates/${encodeURIComponent(certId)}`,
    {
      method: 'DELETE',
    },
    { includeAdminSchoolHeader: true },
  );
}

export async function seedDemoClassData(scope?: WorkspaceScopeSelection): Promise<void> {
  const cls = normalizeClassLabel(scope?.className || '6th');
  const stream = normalizeStreamLabel(cls, scope?.stream);
  await apiRequest<{ ok: boolean }>(
    '/api/school/demo-seed',
    {
      method: 'POST',
    },
    { scope: { className: cls, stream }, includeAdminSchoolHeader: true },
  );
}
