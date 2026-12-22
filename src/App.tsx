import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Award,
  BarChart3,
  BookOpen,
  CalendarCheck,
  Check,
  Download,
  FileSpreadsheet,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  PenLine,
  Phone,
  Printer,
  Settings,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { AdminSchoolsPanel } from './components/school/AdminSchoolsPanel';
import { AttendanceAndOpsModule } from './components/school/AttendanceAndOpsModule';
import { CertificatesModule } from './components/school/CertificatesModule';
import { LoginScreen } from './components/school/LoginScreen';
import { MarksEntryModule } from './components/school/MarksEntryModule';
import { PrintPreviewModal } from './components/school/PrintPreviewModal';
import {
  APP_LOGO_SRC,
  OfflineIndicator,
  PWAInstallButton,
  PWAStartupBanner,
} from './components/school/PWAInstallUI';
import { ResultsModule } from './components/school/ResultsModule';
import { isValidSchoolLogoUrl, SchoolLogoThumbnail } from './components/school/SchoolLogoUploader';
import { SetupModule } from './components/school/SetupModule';
import { StudentsModule } from './components/school/StudentsModule';
import { SUPPORT_CONTACT, UserGuideModule } from './components/school/UserGuideModule';
import {
  batchSaveMarks,
  bulkImportStudents,
  clearAuthState,
  deleteCertificateRecord,
  deleteStudentAndMarks,
  fetchAuthStatus,
  fetchCurrentSessionUser,
  loadAllSchoolData,
  logoutSession,
  registerUnauthorizedHandler,
  saveCertificateRecord,
  saveStudentRecord,
  seedDemoClassData,
  setAdminTargetSchoolId,
  updateSchoolSection,
} from './services/schoolApi';
import {
  SCHOOL_CLASSES,
  SENIOR_STREAMS,
  type AdminSchoolSummary,
  type AuthSessionUser,
  type AuthStatusResponse,
  type CertificateRecord,
  type SchoolWorkspace,
  type StudentMarksRecord,
  type StudentRecord,
} from './types/school';
import {
  filterStudentsByClassAndStream,
  getEffectiveClassWorkspace,
  isSeniorSecondaryClass,
  normalizeClassLabel,
  normalizeStreamLabel,
} from './utils/classPresets';
import {
  registerPrintPreviewHandler,
  triggerPrint,
  type PrintPreviewRequest,
} from './utils/printHelper';
import {
  computeAnnualWeightageResults,
  exportSchoolDataToExcel,
} from './utils/resultEngine';

const CLASS_STORAGE_KEY = 'school_result_selected_class_v1';
const STREAM_STORAGE_KEY = 'school_result_selected_stream_v1';

type AppModule =
  | 'dashboard'
  | 'setup'
  | 'students'
  | 'marks'
  | 'attendance'
  | 'results'
  | 'certificates'
  | 'guide';

const NAV_ITEMS: Array<{
  id: AppModule;
  label: string;
  subtitle: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Dashboard', subtitle: 'Overview & quick actions', icon: LayoutDashboard },
  { id: 'students', label: 'Students', subtitle: 'Data sheet & admission', icon: Users },
  { id: 'marks', label: 'Marks Entry', subtitle: 'Main, add. & co-scholastic', icon: PenLine },
  { id: 'attendance', label: 'Attendance & Ops', subtitle: 'Date sheet, admit card, PTM', icon: CalendarCheck },
  { id: 'results', label: 'Result Sheets', subtitle: 'Annual, merit, supplementary', icon: BarChart3 },
  { id: 'certificates', label: 'Marksheets & TC', subtitle: 'RSK, report cards, TC/CC', icon: Award },
  { id: 'setup', label: 'School Setup', subtitle: 'Profile, subjects & settings', icon: Settings },
  { id: 'guide', label: 'User Guide', subtitle: 'How to use & contact help', icon: HelpCircle },
];

function readInitialClass(): string {
  try {
    return normalizeClassLabel(window.localStorage.getItem(CLASS_STORAGE_KEY) || '6th');
  } catch {
    return '6th';
  }
}

function readInitialStream(cls: string): string {
  try {
    return normalizeStreamLabel(cls, window.localStorage.getItem(STREAM_STORAGE_KEY) || '');
  } catch {
    return normalizeStreamLabel(cls, '');
  }
}

export default function App() {
  // Authentication & Master Admin state (session persists securely via HttpOnly cookie)
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [authStatusError, setAuthStatusError] = useState<string | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [currentUser, setCurrentUser] = useState<AuthSessionUser | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [adminViewingSchool, setAdminViewingSchool] = useState<AdminSchoolSummary | null>(null);

  const [selectedClass, setSelectedClass] = useState<string>(() => readInitialClass());
  const [selectedStream, setSelectedStream] = useState<string>(() =>
    readInitialStream(readInitialClass()),
  );

  const [loadingData, setLoadingData] = useState(false);
  const [activeModule, setActiveModule] = useState<AppModule>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [workspace, setWorkspace] = useState<SchoolWorkspace | null>(null);
  const [canEditProfile, setCanEditProfile] = useState(true);
  const [lockedProfileFields, setLockedProfileFields] = useState<string[]>(['schoolName', 'session']);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [marksMap, setMarksMap] = useState<Record<string, StudentMarksRecord>>({});
  const [certificates, setCertificates] = useState<CertificateRecord[]>([]);
  const [seedingDemo, setSeedingDemo] = useState(false);

  const [actionError, setActionError] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [printRequest, setPrintRequest] = useState<PrintPreviewRequest | null>(null);

  const hasAutoSelectedInitialClassRef = useRef(false);

  const normalizedStream = useMemo(
    () => normalizeStreamLabel(selectedClass, selectedStream),
    [selectedClass, selectedStream],
  );

  const resetWorkspaceState = useCallback(() => {
    setWorkspace(null);
    setCanEditProfile(true);
    setLockedProfileFields(['schoolName', 'session']);
    setStudents([]);
    setMarksMap({});
    setCertificates([]);
    setActionError(null);
    setExportNotice(null);
    setPrintRequest(null);
    setActiveModule('dashboard');
    setMobileNavOpen(false);
    hasAutoSelectedInitialClassRef.current = false;
  }, []);

  const loadAuthBootstrap = useCallback(async (restoreSession = false) => {
    setAuthStatusError(null);
    if (restoreSession) {
      setCheckingSession(true);
    }
    try {
      const status = await fetchAuthStatus();
      setAuthStatus(status);
      if (restoreSession && status.mongoConfigured) {
        try {
          const restored = await fetchCurrentSessionUser();
          if (restored) {
            setCurrentUser(restored);
          }
        } catch {
          // Silently fall back to sign-in screen if session cannot be verified
        }
      }
    } catch (err) {
      setAuthStatusError(
        err instanceof Error ? err.message : 'Unable to reach server. Please try again.',
      );
    } finally {
      if (restoreSession) {
        setCheckingSession(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadAuthBootstrap(true);
  }, [loadAuthBootstrap]);

  useEffect(() => {
    registerUnauthorizedHandler((message) => {
      clearAuthState();
      setCurrentUser(null);
      setAdminViewingSchool(null);
      resetWorkspaceState();
      setSessionNotice(message || 'Your session expired. Please sign in again.');
      void loadAuthBootstrap();
    });
    return () => registerUnauthorizedHandler(null);
  }, [loadAuthBootstrap, resetWorkspaceState]);

  const handleClassStreamSwitch = useCallback((nextClassRaw: string, nextStreamRaw?: string) => {
    const nextClass = normalizeClassLabel(nextClassRaw);
    const nextStream = normalizeStreamLabel(nextClass, nextStreamRaw);
    setSelectedClass(nextClass);
    setSelectedStream(nextStream);
    try {
      window.localStorage.setItem(CLASS_STORAGE_KEY, nextClass);
      window.localStorage.setItem(STREAM_STORAGE_KEY, nextStream);
    } catch {
      // Ignore storage write errors
    }
  }, []);

  useEffect(() => {
    registerPrintPreviewHandler(setPrintRequest);
    return () => registerPrintPreviewHandler(null);
  }, []);

  const activeSchoolId = useMemo(() => {
    if (!currentUser) return null;
    if (currentUser.role === 'school') return currentUser.schoolId;
    return adminViewingSchool?.id || null;
  }, [currentUser, adminViewingSchool]);

  const refreshSchoolData = useCallback(async () => {
    if (!activeSchoolId) return;
    setLoadingData(true);
    setActionError(null);
    try {
      const data = await loadAllSchoolData();
      setWorkspace(data.workspace);
      setCanEditProfile(Boolean(data.canEditProfile));
      setLockedProfileFields(data.lockedProfileFields);
      setStudents(data.students);
      setMarksMap(data.marksMap);
      setCertificates(data.certificates);

      if (!hasAutoSelectedInitialClassRef.current) {
        hasAutoSelectedInitialClassRef.current = true;
        if (data.students.length > 0) {
          const currentMatches = filterStudentsByClassAndStream(
            data.students,
            selectedClass,
            normalizedStream,
          );
          if (currentMatches.length === 0) {
            handleClassStreamSwitch(data.students[0].className, data.students[0].stream);
          }
        } else if (data.workspace.profile.className) {
          handleClassStreamSwitch(
            data.workspace.profile.className,
            data.workspace.profile.stream || '',
          );
        }
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to load school workspace.',
      );
    } finally {
      setLoadingData(false);
    }
  }, [activeSchoolId, handleClassStreamSwitch, normalizedStream, selectedClass]);

  useEffect(() => {
    if (activeSchoolId) {
      void refreshSchoolData();
    }
    // Re-fetch strictly when the active authenticated school changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSchoolId]);

  const handleAuthenticated = (user: AuthSessionUser) => {
    setSessionNotice(null);
    resetWorkspaceState();
    setAdminViewingSchool(null);
    setAdminTargetSchoolId(null);
    setCurrentUser(user);
    void loadAuthBootstrap();
  };

  const handleSignOut = async () => {
    await logoutSession();
    setCurrentUser(null);
    setAdminViewingSchool(null);
    resetWorkspaceState();
    setSessionNotice(null);
    void loadAuthBootstrap();
  };

  const handleAdminOpenSchool = (school: AdminSchoolSummary) => {
    resetWorkspaceState();
    setAdminTargetSchoolId(school.id);
    setAdminViewingSchool(school);
    handleClassStreamSwitch(school.profile.className || '6th', school.profile.stream || '');
  };

  const handleAdminBackToPanel = () => {
    setAdminTargetSchoolId(null);
    setAdminViewingSchool(null);
    resetWorkspaceState();
  };

  const handleSaveWorkspaceSection = async (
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
  ) => {
    if (!workspace) return;
    const res = await updateSchoolSection(patch);
    setWorkspace((prev) =>
      prev
        ? {
            ...prev,
            ...patch,
            ...(res.profile ? { profile: res.profile } : {}),
          }
        : prev,
    );
  };

  const handleSaveStudent = async (
    student: Omit<StudentRecord, 'createdAt' | 'updatedAt'>,
    _isNew: boolean,
  ) => {
    await saveStudentRecord(student);
    await refreshSchoolData();
  };

  const handleDeleteStudent = async (studentId: string) => {
    await deleteStudentAndMarks(studentId);
    setStudents((prev) => prev.filter((s) => s.id !== studentId));
    setMarksMap((prev) => {
      const next = { ...prev };
      delete next[studentId];
      return next;
    });
  };

  const handleBulkImport = async (
    imported: Array<Omit<StudentRecord, 'createdAt' | 'updatedAt'>>,
  ) => {
    await bulkImportStudents(imported);
    await refreshSchoolData();
  };

  const handleSaveMarksBatch = async (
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
  ) => {
    await batchSaveMarks(updates);
    setMarksMap((prev) => {
      const next = { ...prev };
      for (const u of updates) {
        next[u.studentId] = u.record;
      }
      return next;
    });
  };

  const handleSaveCertificate = async (
    cert: Omit<CertificateRecord, 'createdAt' | 'updatedAt'>,
    _isNew: boolean,
  ) => {
    await saveCertificateRecord(cert);
    await refreshSchoolData();
  };

  const handleDeleteCertificate = async (certId: string) => {
    await deleteCertificateRecord(certId);
    setCertificates((prev) => prev.filter((c) => c.id !== certId));
  };

  const handleSeedDemo = async () => {
    setSeedingDemo(true);
    try {
      await seedDemoClassData({
        className: selectedClass,
        stream: normalizedStream,
      });
      await refreshSchoolData();
    } finally {
      setSeedingDemo(false);
    }
  };

  const effectiveWorkspace = useMemo(() => {
    if (!workspace) return null;
    return getEffectiveClassWorkspace(workspace, selectedClass, normalizedStream);
  }, [workspace, selectedClass, normalizedStream]);

  const classStudents = useMemo(
    () => filterStudentsByClassAndStream(students, selectedClass, normalizedStream),
    [students, selectedClass, normalizedStream],
  );

  const enrolledClassGroups = useMemo(() => {
    const map = new Map<string, { className: string; stream: string; count: number }>();
    for (const s of students) {
      const cls = normalizeClassLabel(s.className);
      const stream = normalizeStreamLabel(cls, s.stream);
      const key = `${cls}::${stream}`;
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(key, { className: cls, stream, count: 1 });
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      const idxA = SCHOOL_CLASSES.indexOf(a.className as (typeof SCHOOL_CLASSES)[number]);
      const idxB = SCHOOL_CLASSES.indexOf(b.className as (typeof SCHOOL_CLASSES)[number]);
      if (idxA !== idxB) return idxA - idxB;
      return a.stream.localeCompare(b.stream);
    });
  }, [students]);

  const dashboardMetrics = useMemo(() => {
    if (!effectiveWorkspace) {
      return {
        totalSchool: 0,
        totalBoys: 0,
        totalGirls: 0,
        classCount: 0,
        passCount: 0,
        suppCount: 0,
      };
    }
    const totalBoys = students.filter((s) => s.gender === 'Boy').length;
    const totalGirls = students.filter((s) => s.gender === 'Girl').length;
    const annual = computeAnnualWeightageResults(classStudents, marksMap, effectiveWorkspace);
    const passCount = annual.filter((r) => r.result === 'Pass').length;
    const suppCount = annual.filter((r) => r.result === 'Fail').length;
    return {
      totalSchool: students.length,
      totalBoys,
      totalGirls,
      classCount: classStudents.length,
      passCount,
      suppCount,
    };
  }, [effectiveWorkspace, students, classStudents, marksMap]);

  // Brief session restore state prevents flashing LoginScreen on page reload
  if (checkingSession && !currentUser) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="h-7 w-7 animate-spin rounded-full border-2 border-slate-300 border-t-emerald-800" />
          <p className="text-xs font-medium text-slate-600">Restoring your session...</p>
        </div>
      </div>
    );
  }

  // Gate the entire application behind authenticated LoginScreen
  if (!currentUser) {
    return (
      <>
        <LoginScreen
          status={authStatus}
          statusError={authStatusError}
          sessionNotice={sessionNotice}
          onAuthenticated={handleAuthenticated}
          onRetryStatus={() => void loadAuthBootstrap(true)}
        />
        <PWAStartupBanner />
        <OfflineIndicator />
      </>
    );
  }

  // Master Admin default view: manage all schools, logins & profiles
  if (currentUser.role === 'admin' && !adminViewingSchool) {
    return (
      <>
        <AdminSchoolsPanel
          currentUser={currentUser}
          onOpenSchoolWorkspace={handleAdminOpenSchool}
          onSignOut={() => void handleSignOut()}
        />
        <PWAStartupBanner />
        <OfflineIndicator />
      </>
    );
  }

  const schoolOwnerId = workspace?.ownerId || activeSchoolId || '';

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip flex flex-col bg-slate-50 text-slate-900">
      {/* Slim Admin Context Bar when Master Admin opens a school */}
      {currentUser.role === 'admin' && adminViewingSchool && (
        <div className="no-print border-b border-emerald-900 bg-emerald-950 text-white">
          <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs sm:px-6">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-300 shrink-0" />
              <span>
                Admin Mode · Viewing{' '}
                <strong className="font-semibold">
                  {workspace?.profile.schoolName || adminViewingSchool.profile.schoolName}
                </strong>
                {adminViewingSchool.loginId ? ` (${adminViewingSchool.loginId})` : ''}
              </span>
            </div>
            <button
              type="button"
              onClick={handleAdminBackToPanel}
              className="inline-flex items-center gap-1.5 rounded bg-emerald-800 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
            >
              <ArrowLeft className="h-3 w-3" />
              Back to Admin Panel
            </button>
          </div>
        </div>
      )}

      {/* Top Bar */}
      <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-14 sm:h-16 max-w-[1600px] items-center justify-between gap-2 sm:gap-4 px-3 sm:px-6">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 lg:flex-none">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open module menu"
              className="rounded p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden shrink-0"
            >
              <Menu className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => setActiveModule('dashboard')}
              className="inline-flex items-center gap-2 min-w-0 text-left"
            >
              <img
                src={APP_LOGO_SRC}
                alt="Result Sheet 2026-27 logo"
                referrerPolicy="no-referrer"
                className="h-8 w-8 sm:h-9 sm:w-9 shrink-0 rounded-lg border border-emerald-900/15 object-cover shadow-xs"
              />
              <span className="truncate text-sm sm:text-base xl:text-lg font-bold tracking-tight text-slate-900 min-w-0">
                Result Sheet 2026-27
              </span>
            </button>
          </div>

          <nav className="hidden lg:flex items-center gap-3.5 xl:gap-6 text-xs xl:text-sm font-medium text-slate-600 shrink-0">
            {(
              [
                { id: 'dashboard', label: 'Dashboard' },
                { id: 'students', label: 'Students' },
                { id: 'marks', label: 'Marks Entry' },
                { id: 'results', label: 'Results' },
                { id: 'certificates', label: 'Marksheets & TC' },
                { id: 'guide', label: 'Guide' },
              ] as const
            ).map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => setActiveModule(link.id)}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                  activeModule === link.id
                    ? 'text-slate-900 underline underline-offset-8 decoration-emerald-700 decoration-2'
                    : 'hover:text-slate-900'
                }`}
              >
                {link.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {exportNotice && (
              <span className="hidden xl:inline-flex items-center gap-1 text-xs font-medium text-emerald-800 whitespace-nowrap">
                <Check className="h-3.5 w-3.5" />
                {exportNotice}
              </span>
            )}
            <PWAInstallButton variant="header" />
            <button
              type="button"
              disabled={!workspace}
              onClick={() => {
                if (workspace) {
                  const exportWs = effectiveWorkspace || workspace;
                  const exportList =
                    activeModule === 'students' || classStudents.length === 0
                      ? students
                      : classStudents;
                  const filename = exportSchoolDataToExcel(
                    exportWs,
                    exportList,
                    marksMap,
                    certificates,
                  );
                  setExportNotice(`Exported ${filename}`);
                  window.setTimeout(() => setExportNotice(null), 3000);
                }
              }}
              className="inline-flex h-8 sm:h-9 items-center gap-1.5 sm:gap-2 rounded-md bg-emerald-800 px-2.5 sm:px-3 text-xs font-medium text-white hover:bg-emerald-900 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Export Excel</span>
              <span className="sm:hidden">Excel</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              aria-label="Sign Out"
              className="inline-flex h-8 sm:h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 sm:px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[1600px] flex-1">
        {/* Mobile Drawer */}
        {mobileNavOpen && (
          <div className="no-print fixed inset-0 z-40 flex lg:hidden">
            <div
              className="fixed inset-0 bg-slate-900/40"
              onClick={() => setMobileNavOpen(false)}
            />
            <aside className="relative z-50 flex h-full w-72 flex-col border-r border-slate-200 bg-white">
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                <span className="text-sm font-semibold text-slate-900">Modules</span>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  aria-label="Close navigation"
                  className="rounded p-1.5 text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <SidebarContent
                workspace={workspace}
                currentUser={currentUser}
                activeModule={activeModule}
                totalStudents={students.length}
                onSelect={(m) => {
                  setActiveModule(m);
                  setMobileNavOpen(false);
                }}
                onSignOut={() => void handleSignOut()}
              />
            </aside>
          </div>
        )}

        {/* Desktop Sidebar */}
        <aside className="no-print sticky top-[65px] hidden h-[calc(100dvh-65px)] w-[260px] shrink-0 self-start flex-col border-r border-slate-200 bg-white lg:flex">
          <SidebarContent
            workspace={workspace}
            currentUser={currentUser}
            activeModule={activeModule}
            totalStudents={students.length}
            onSelect={setActiveModule}
            onSignOut={() => void handleSignOut()}
          />
        </aside>

        {/* Main Viewport */}
        <main className="min-w-0 flex-1 px-3 py-4 sm:px-6 sm:py-6">
          {actionError && (
            <div
              role="alert"
              className="no-print mb-4 flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800"
            >
              <span>{actionError}</span>
              <button
                type="button"
                onClick={() => void refreshSchoolData()}
                className="font-semibold underline hover:no-underline whitespace-nowrap"
              >
                Retry
              </button>
            </div>
          )}

          {loadingData || !workspace ? (
            <div className="space-y-4">
              <div className="h-8 w-48 sm:w-64 animate-pulse rounded bg-slate-200" />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="h-24 animate-pulse rounded-lg border border-slate-200 bg-white" />
                ))}
              </div>
              <div className="h-64 animate-pulse rounded-lg border border-slate-200 bg-white" />
            </div>
          ) : (
            <>
              {activeModule === 'dashboard' && effectiveWorkspace && (
                <div className="flex flex-col gap-6">
                  <div
                    className="print-sheet flex flex-col gap-6"
                    data-print-orientation="portrait"
                  >
                    <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-center gap-3 min-w-0">
                        {isValidSchoolLogoUrl(workspace.profile.logoUrl) && (
                          <img
                            src={workspace.profile.logoUrl}
                            alt={`${workspace.profile.schoolName} logo`}
                            referrerPolicy="no-referrer"
                            className="h-12 w-12 shrink-0 rounded-lg border border-slate-200 bg-white object-contain p-1"
                          />
                        )}
                        <div className="min-w-0">
                          <h1 className="text-2xl font-bold text-slate-900">
                            {workspace.profile.schoolName}
                          </h1>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                            <span>DISE: {workspace.profile.diseCode}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              Active Class: {selectedClass}
                              {normalizedStream ? ` (${normalizedStream})` : ''}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>Session {workspace.profile.session}</span>
                            <span aria-hidden="true">·</span>
                            <span>Medium: {workspace.profile.medium}</span>
                          </div>
                        </div>
                      </div>

                      <div className="no-print flex flex-wrap items-center gap-2 shrink-0 max-w-full">
                        <button
                          type="button"
                          onClick={() =>
                            triggerPrint(`${workspace.profile.schoolName}_Dashboard_Overview`)
                          }
                          className="inline-flex h-9 sm:h-10 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 sm:px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                        >
                          <Printer className="h-3.5 w-3.5 shrink-0" />
                          Print / Save PDF
                        </button>
                        {classStudents.length === 0 && (
                          <button
                            type="button"
                            disabled={seedingDemo}
                            onClick={() => void handleSeedDemo()}
                            className="inline-flex min-h-9 sm:min-h-10 items-center gap-2 rounded-md border border-emerald-700 bg-emerald-50 px-3 sm:px-4 py-1.5 text-xs font-medium text-emerald-900 hover:bg-emerald-100 disabled:opacity-50 max-w-full text-left"
                          >
                            <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" />
                            <span className="break-words">
                              {seedingDemo
                                ? 'Loading Sample Data...'
                                : `Load Sample ${selectedClass}${normalizedStream ? ` (${normalizedStream})` : ''} Data`}
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setActiveModule('students')}
                          className="inline-flex h-10 items-center gap-2 rounded-md bg-emerald-800 px-4 text-xs font-medium text-white hover:bg-emerald-900 whitespace-nowrap"
                        >
                          <Users className="h-3.5 w-3.5" />
                          Add / Import Students
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveModule('setup')}
                          className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                        >
                          <Settings className="h-3.5 w-3.5" />
                          School Setup
                        </button>
                      </div>
                    </div>

                    {/* In-App Class & Stream Selector Card (hidden in prints) */}
                    <section className="no-print rounded-lg border border-slate-200 bg-white p-4">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <h2 className="text-sm font-semibold text-slate-900">
                            Class &amp; Stream Workspace
                          </h2>
                          <p className="mt-0.5 text-xs text-slate-500">
                            All students across Playgroup to 12th for this school are saved together. Choose a class below for Marks, Attendance, and Results.
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <select
                            value={selectedClass}
                            onChange={(e) => handleClassStreamSwitch(e.target.value, selectedStream)}
                            aria-label="Workspace Class"
                            className="h-9 rounded-md border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-900"
                          >
                            {SCHOOL_CLASSES.map((cls) => (
                              <option key={cls} value={cls}>
                                Class {cls}
                              </option>
                            ))}
                          </select>
                          {isSeniorSecondaryClass(selectedClass) && (
                            <select
                              value={normalizedStream}
                              onChange={(e) => handleClassStreamSwitch(selectedClass, e.target.value)}
                              aria-label="Workspace Stream"
                              className="h-9 rounded-md border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-emerald-900"
                            >
                              {SENIOR_STREAMS.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                          )}
                          <button
                            type="button"
                            onClick={() => setActiveModule('students')}
                            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                          >
                            View All Students ({students.length})
                          </button>
                        </div>
                      </div>

                      {enrolledClassGroups.length > 0 && (
                        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                          <span className="text-[11px] font-medium text-slate-500">
                            Enrolled Classes:
                          </span>
                          {enrolledClassGroups.map((grp) => {
                            const isSelected =
                              grp.className === selectedClass && grp.stream === normalizedStream;
                            return (
                              <button
                                key={`${grp.className}_${grp.stream}`}
                                type="button"
                                onClick={() => handleClassStreamSwitch(grp.className, grp.stream)}
                                className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs transition-colors ${
                                  isSelected
                                    ? 'border-emerald-700 bg-emerald-50 font-semibold text-emerald-950'
                                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                                }`}
                              >
                                <span>
                                  Class {grp.className}
                                  {grp.stream ? ` (${grp.stream})` : ''}
                                </span>
                                <span className="font-mono text-[11px] text-slate-500">
                                  {grp.count}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </section>

                    {/* 4-Column KPI Row */}
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                      <div className="rounded-lg border border-slate-200 bg-white p-4">
                        <p className="text-xs font-medium text-slate-500">
                          Total School Students
                        </p>
                        <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                          {dashboardMetrics.totalSchool}
                        </p>
                        <p className="mt-1 text-xs text-slate-500 tabular-nums">
                          {dashboardMetrics.totalBoys} Boys · {dashboardMetrics.totalGirls} Girls ({enrolledClassGroups.length} classes)
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-white p-4">
                        <p className="text-xs font-medium text-slate-500">
                          Class {selectedClass}
                          {normalizedStream ? ` (${normalizedStream})` : ''} Pass / Supp.
                        </p>
                        <p className="mt-1 font-mono text-2xl font-bold text-emerald-800 tabular-nums">
                          {dashboardMetrics.passCount} / {dashboardMetrics.suppCount}
                        </p>
                        <p className="mt-1 text-xs text-slate-500 tabular-nums">
                          {dashboardMetrics.classCount} enrolled · 10%+20%+60%+10%
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-white p-4">
                        <p className="text-xs font-medium text-slate-500">
                          Class {selectedClass} Subjects
                        </p>
                        <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                          {effectiveWorkspace.mainSubjects.length} +{' '}
                          {effectiveWorkspace.additionalSubjects.filter((s) => s.name).length}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {workspace.coScholasticSubjects.length} Co-Scholastic areas
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-white p-4">
                        <p className="text-xs font-medium text-slate-500">Certificates Issued</p>
                        <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                          {certificates.length}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          Transfer &amp; Character Register
                        </p>
                      </div>
                    </div>

                    {enrolledClassGroups.length > 0 && (
                      <div className="print-only overflow-hidden rounded-lg border border-slate-300 bg-white">
                        <div className="border-b border-slate-300 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-800">
                          Class-wise Enrollment Summary
                        </div>
                        <table className="w-full border-collapse text-left text-xs">
                          <thead className="border-b border-slate-200 bg-slate-50 text-slate-700">
                            <tr>
                              <th className="px-4 py-2 font-medium">Class</th>
                              <th className="px-4 py-2 font-medium">Stream</th>
                              <th className="px-4 py-2 text-right font-medium">Students Enrolled</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {enrolledClassGroups.map((grp) => (
                              <tr key={`${grp.className}_${grp.stream}_print`}>
                                <td className="px-4 py-2 font-medium text-slate-900">
                                  Class {grp.className}
                                </td>
                                <td className="px-4 py-2 text-slate-600">{grp.stream || '—'}</td>
                                <td className="px-4 py-2 text-right font-mono font-semibold">
                                  {grp.count}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* Two-Column Workbook Module Launcher */}
                  <div className="no-print grid grid-cols-1 gap-6 lg:grid-cols-2">
                    <section className="rounded-lg border border-slate-200 bg-white p-5">
                      <h2 className="text-sm font-semibold text-slate-900">
                        Important Setup &amp; Entry Modules
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Enter subjects, students, attendance, and exam scores.
                      </p>
                      <div className="mt-4 divide-y divide-slate-100">
                        {(
                          [
                            {
                              title: 'School Profile, Subjects & Marks Setting',
                              desc: 'Edit school details (School Name & Session managed by admin), subjects Playgroup–12th, and 33% pass rules',
                              target: 'setup',
                            },
                            {
                              title: 'Unified Student Directory (All Classes)',
                              desc: 'View all students across every class in one register, filter by class/category, or import from Excel',
                              target: 'students',
                            },
                            {
                              title: 'Marks Entry (Main, Additional & Co-Scholastic)',
                              desc: 'Monthly tests (Apr–Mar), Quarterly, Half Yearly, Pre-Board, Annual Written & Project',
                              target: 'marks',
                            },
                            {
                              title: 'Attendance, Date Sheet & Exam Operations',
                              desc: 'Monthly register, P/A exam attendance, Admit Cards, Signature Sheets, Marks Slips & PTM',
                              target: 'attendance',
                            },
                          ] as const
                        ).map((item) => (
                          <button
                            key={item.title}
                            type="button"
                            onClick={() => setActiveModule(item.target)}
                            className="flex w-full items-center justify-between gap-4 py-3 text-left transition-colors hover:bg-slate-50 px-2 -mx-2 rounded"
                          >
                            <div>
                              <p className="text-xs font-semibold text-slate-900">{item.title}</p>
                              <p className="mt-0.5 text-xs text-slate-500">{item.desc}</p>
                            </div>
                            <span className="text-xs font-medium text-emerald-800 whitespace-nowrap shrink-0">
                              Open →
                            </span>
                          </button>
                        ))}
                      </div>
                    </section>

                    <section className="rounded-lg border border-slate-200 bg-white p-5">
                      <h2 className="text-sm font-semibold text-slate-900">
                        Result Registers, Marksheets &amp; Certificates
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Automated calculations, demographic abstracts, and A4 print/PDF.
                      </p>
                      <div className="mt-4 divide-y divide-slate-100">
                        {(
                          [
                            {
                              title: 'Annual, Term & Monthly Result Sheets',
                              desc: 'Auto-calculated 10/20/60/10% weightage master register, rankings, and Excel export',
                              target: 'results',
                            },
                            {
                              title: 'Merit List, Supplementary List & Demographic Summary',
                              desc: 'Top rankers, subject-wise supplementary roster, and SC/ST/OBC/GEN Boy-Girl abstract',
                              target: 'results',
                            },
                            {
                              title: 'RSK Marksheet & Progress Cards (Marksheets 1–3)',
                              desc: 'Official Rajya Shiksha Kendra format, Term Report Cards, and Monthly Report Cards',
                              target: 'certificates',
                            },
                            {
                              title: 'TC Generate Form, Register, TC & Character Certificate',
                              desc: 'Auto-filled Transfer Certificate and Character Certificate ready for A4 print/PDF',
                              target: 'certificates',
                            },
                          ] as const
                        ).map((item) => (
                          <button
                            key={item.title}
                            type="button"
                            onClick={() => setActiveModule(item.target)}
                            className="flex w-full items-center justify-between gap-4 py-3 text-left transition-colors hover:bg-slate-50 px-2 -mx-2 rounded"
                          >
                            <div>
                              <p className="text-xs font-semibold text-slate-900">{item.title}</p>
                              <p className="mt-0.5 text-xs text-slate-500">{item.desc}</p>
                            </div>
                            <span className="text-xs font-medium text-emerald-800 whitespace-nowrap shrink-0">
                              Open →
                            </span>
                          </button>
                        ))}
                      </div>
                    </section>
                  </div>

                  {/* Quick Workflow Guide */}
                  <section className="no-print rounded-lg border border-slate-200 bg-white p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <BookOpen className="h-4 w-4 text-emerald-800" />
                        <h2 className="text-sm font-semibold text-slate-900">
                          Quick Workflow Guide
                        </h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveModule('guide')}
                        className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100 whitespace-nowrap"
                      >
                        <HelpCircle className="h-3.5 w-3.5" />
                        Open Full User Guide &amp; Support
                      </button>
                    </div>
                    <ol className="mt-3 grid grid-cols-1 gap-3 text-xs text-slate-600 sm:grid-cols-2 lg:grid-cols-4">
                      <li>
                        <span className="font-semibold text-slate-900">1. Configure Subjects:</span>{' '}
                        Customize class subjects and max marks in School Setup (school profile is managed by admin).
                      </li>
                      <li>
                        <span className="font-semibold text-slate-900">2. Enroll Students:</span>{' '}
                        Add students across any class or import directly from your Excel Data Sheet.
                      </li>
                      <li>
                        <span className="font-semibold text-slate-900">3. Enter Marks &amp; Attendance:</span>{' '}
                        Pick any class inside Marks Entry or Attendance to record scores and P/A status.
                      </li>
                      <li>
                        <span className="font-semibold text-slate-900">4. Print &amp; Export:</span>{' '}
                        Use Print / Save PDF on any screen for A4 PDF/HTML sheets and `.xlsx` backups.
                      </li>
                    </ol>
                  </section>
                </div>
              )}

              {activeModule === 'setup' && (
                <SetupModule
                  key={`setup_${schoolOwnerId}`}
                  workspace={workspace}
                  activeClass={selectedClass}
                  activeStream={normalizedStream}
                  canEditProfile={canEditProfile}
                  lockedProfileFields={lockedProfileFields}
                  onSaveSection={handleSaveWorkspaceSection}
                  onSwitchClassStream={handleClassStreamSwitch}
                />
              )}

              {activeModule === 'students' && (
                <StudentsModule
                  uid={schoolOwnerId}
                  workspace={workspace}
                  students={students}
                  activeClass={selectedClass}
                  activeStream={normalizedStream}
                  onSelectClassStream={handleClassStreamSwitch}
                  onSaveStudent={handleSaveStudent}
                  onDeleteStudent={handleDeleteStudent}
                  onBulkImport={handleBulkImport}
                />
              )}

              {activeModule === 'marks' && (
                <MarksEntryModule
                  uid={schoolOwnerId}
                  workspace={workspace}
                  students={students}
                  marksMap={marksMap}
                  activeClass={selectedClass}
                  activeStream={normalizedStream}
                  onSelectClassStream={handleClassStreamSwitch}
                  onSaveMarksBatch={handleSaveMarksBatch}
                />
              )}

              {activeModule === 'attendance' && (
                <AttendanceAndOpsModule
                  uid={schoolOwnerId}
                  workspace={workspace}
                  students={students}
                  marksMap={marksMap}
                  activeClass={selectedClass}
                  activeStream={normalizedStream}
                  onSelectClassStream={handleClassStreamSwitch}
                  onSaveWorkspaceSection={handleSaveWorkspaceSection}
                  onSaveMarksBatch={handleSaveMarksBatch}
                />
              )}

              {activeModule === 'results' && (
                <ResultsModule
                  workspace={workspace}
                  students={students}
                  marksMap={marksMap}
                  certificates={certificates}
                  activeClass={selectedClass}
                  activeStream={normalizedStream}
                  onSelectClassStream={handleClassStreamSwitch}
                />
              )}

              {activeModule === 'certificates' && (
                <CertificatesModule
                  uid={schoolOwnerId}
                  workspace={workspace}
                  students={students}
                  marksMap={marksMap}
                  certificates={certificates}
                  activeClass={selectedClass}
                  activeStream={normalizedStream}
                  onSelectClassStream={handleClassStreamSwitch}
                  onSaveCertificate={handleSaveCertificate}
                  onDeleteCertificate={handleDeleteCertificate}
                />
              )}

              {activeModule === 'guide' && (
                <UserGuideModule schoolName={workspace.profile.schoolName} />
              )}
            </>
          )}
        </main>
      </div>

      <PrintPreviewModal request={printRequest} onClose={() => setPrintRequest(null)} />
      <PWAStartupBanner />
      <OfflineIndicator />
    </div>
  );
}

function SidebarContent({
  workspace,
  currentUser,
  activeModule,
  totalStudents,
  onSelect,
  onSignOut,
}: {
  workspace: SchoolWorkspace | null;
  currentUser: AuthSessionUser;
  activeModule: AppModule;
  totalStudents: number;
  onSelect: (m: AppModule) => void;
  onSignOut: () => void;
}) {
  return (
    <div className="flex h-full min-h-0 flex-1 flex-col p-3">
      <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {workspace && (
          <div className="mb-3 flex items-center gap-2.5 border-b border-slate-100 px-2 pb-3">
            <SchoolLogoThumbnail
              logoUrl={workspace.profile.logoUrl}
              schoolName={workspace.profile.schoolName}
              size="md"
            />
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-slate-900">
                {workspace.profile.schoolName}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 truncate">
                Session {workspace.profile.session} · {totalStudents} Students
              </p>
            </div>
          </div>
        )}

        <ul className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.id;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => onSelect(item.id)}
                  className={`flex w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors ${
                    active
                      ? 'bg-emerald-50 text-emerald-950'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Icon
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      active ? 'text-emerald-800' : 'text-slate-400'
                    }`}
                  />
                  <div className="min-w-0">
                    <p
                      className={`truncate text-xs ${
                        active ? 'font-semibold text-emerald-900' : 'font-medium text-slate-900'
                      }`}
                    >
                      {item.label}
                    </p>
                    <p className="truncate text-[11px] text-slate-500">{item.subtitle}</p>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
          {/* i want to add this at bottom fixed */}
      <div className="shrink-0 border-t border-slate-200 pt-3 px-2 space-y-2">
        <a
          href={SUPPORT_CONTACT.telHref}
          className="flex w-full items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-700 hover:bg-emerald-50 hover:border-emerald-200 transition-colors"
        >
          <Phone className="h-3.5 w-3.5 text-emerald-800 shrink-0" />
          <div className="min-w-0 leading-tight">
            <p className="truncate font-semibold text-slate-900">{SUPPORT_CONTACT.name}</p>
            <p className="font-mono text-[10px] text-emerald-800">{SUPPORT_CONTACT.phone}</p>
          </div>
        </a>
        <PWAInstallButton variant="sidebar" />
        <div className="text-[11px] text-slate-600">
          <p className="font-medium text-slate-900 truncate">
            {currentUser.role === 'admin' ? 'Master Admin' : 'School Account'}
          </p>
          <p className="font-mono text-[10px] text-slate-500 truncate">{currentUser.loginId}</p>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
        >
          <LogOut className="h-3 w-3" />
          Sign Out
        </button>
      </div>
    </div>
  );
}
