import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Pencil,
  Plus,
  Power,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  createAdminSchool,
  deleteAdminSchool,
  fetchAdminSchools,
  updateAdminSchool,
} from '../../services/schoolApi';
import {
  SCHOOL_CLASSES,
  SENIOR_STREAMS,
  type AdminSchoolSummary,
  type AuthSessionUser,
  type SchoolProfile,
} from '../../types/school';
import { isSeniorSecondaryClass, normalizeStreamLabel } from '../../utils/classPresets';
import { APP_LOGO_SRC, PWAInstallButton } from './PWAInstallUI';
import { SchoolLogoThumbnail, SchoolLogoUploader } from './SchoolLogoUploader';
import { SUPPORT_CONTACT } from './UserGuideModule';

interface AdminSchoolsPanelProps {
  currentUser: AuthSessionUser;
  onOpenSchoolWorkspace: (school: AdminSchoolSummary) => void;
  onSignOut: () => void;
}

const EMPTY_PROFILE: SchoolProfile = {
  schoolName: '',
  diseCode: '',
  medium: 'Hindi / English',
  className: '6th',
  stream: '',
  session: '2026-27',
  block: '',
  district: '',
  sankul: '',
  assemblyConstituency: '',
  schoolCategory: 'High / Higher Secondary',
  contact: '',
  email: '',
  address: '',
  headOfSchool: '',
  examInCharge: '',
  logoUrl: '',
};

const PROFILE_TEXT_FIELDS: Array<{
  key: keyof SchoolProfile;
  label: string;
  required?: boolean;
  placeholder?: string;
}> = [
  { key: 'schoolName', label: 'School Name *', required: true, placeholder: 'e.g. Govt. Excellence School' },
  { key: 'diseCode', label: 'DISE / UDISE Code *', required: true, placeholder: 'e.g. 23310100101' },
  { key: 'session', label: 'Academic Session *', required: true, placeholder: '2026-27' },
  { key: 'medium', label: 'Medium *', required: true, placeholder: 'Hindi / English' },
  { key: 'schoolCategory', label: 'School Category', placeholder: 'Primary / Middle / Higher Sec.' },
  { key: 'block', label: 'Block', placeholder: 'Block name' },
  { key: 'district', label: 'District', placeholder: 'District name' },
  { key: 'sankul', label: 'Sankul', placeholder: 'Sankul name' },
  { key: 'assemblyConstituency', label: 'Assembly Constituency', placeholder: 'Constituency' },
  { key: 'contact', label: 'Contact Number', placeholder: 'Phone number' },
  { key: 'email', label: 'Email Address', placeholder: 'school@example.com' },
  { key: 'headOfSchool', label: 'Head of School / Principal', placeholder: 'Principal name' },
  { key: 'examInCharge', label: 'Exam In-Charge', placeholder: 'Exam in-charge name' },
  { key: 'address', label: 'School Address', placeholder: 'Full postal address' },
];

export function AdminSchoolsPanel({
  currentUser,
  onOpenSchoolWorkspace,
  onSignOut,
}: AdminSchoolsPanelProps) {
  const [schools, setSchools] = useState<AdminSchoolSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const [modalMode, setModalMode] = useState<'create' | 'edit' | null>(null);
  const [editingSchool, setEditingSchool] = useState<AdminSchoolSummary | null>(null);
  const [formLoginId, setFormLoginId] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [formActive, setFormActive] = useState(true);
  const [formProfile, setFormProfile] = useState<SchoolProfile>({ ...EMPTY_PROFILE });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<AdminSchoolSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [revealedPasswords, setRevealedPasswords] = useState<Record<string, boolean>>({});
  const [revealAllPasswords, setRevealAllPasswords] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleCopyText = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      showTempNotice('Could not copy automatically — please reveal and copy manually.');
    }
  };

  const toggleRevealPassword = (schoolId: string) => {
    setRevealedPasswords((prev) => ({ ...prev, [schoolId]: !prev[schoolId] }));
  };

  const loadSchools = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchAdminSchools();
      setSchools(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load schools list.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSchools();
  }, [loadSchools]);

  const showTempNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 3500);
  };

  const openCreateModal = () => {
    setModalMode('create');
    setEditingSchool(null);
    setFormLoginId('');
    setFormPassword('');
    setShowPassword(false);
    setFormActive(true);
    setFormProfile({ ...EMPTY_PROFILE });
    setFormError(null);
  };

  const openEditModal = (school: AdminSchoolSummary) => {
    setModalMode('edit');
    setEditingSchool(school);
    setFormLoginId(school.loginId || '');
    setFormPassword('');
    setShowPassword(false);
    setFormActive(school.active);
    setFormProfile({
      ...EMPTY_PROFILE,
      ...school.profile,
      stream: normalizeStreamLabel(school.profile.className, school.profile.stream),
    });
    setFormError(null);
  };

  const closeModal = () => {
    setModalMode(null);
    setEditingSchool(null);
    setFormPassword('');
    setFormError(null);
  };

  const handleSaveSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedLogin = formLoginId.trim().toLowerCase();
    const needsCredentials = modalMode === 'create' || (editingSchool && !editingSchool.hasAccount && (trimmedLogin || formPassword));

    if (needsCredentials) {
      if (!trimmedLogin) {
        setFormError('Login ID is required.');
        return;
      }
      if (formPassword.length < 6) {
        setFormError('Password must be at least 6 characters.');
        return;
      }
    } else if (formPassword && formPassword.length < 6) {
      setFormError('New password must be at least 6 characters.');
      return;
    }

    if (!formProfile.schoolName.trim()) {
      setFormError('School Name is required.');
      return;
    }

    setSaving(true);
    try {
      if (modalMode === 'create') {
        await createAdminSchool({
          loginId: trimmedLogin,
          password: formPassword,
          active: formActive,
          profile: {
            ...formProfile,
            schoolName: formProfile.schoolName.trim(),
            diseCode: formProfile.diseCode.trim(),
          },
        });
        showTempNotice(`Created school "${formProfile.schoolName.trim()}"`);
      } else if (editingSchool) {
        await updateAdminSchool(editingSchool.id, {
          ...(trimmedLogin ? { loginId: trimmedLogin } : {}),
          ...(formPassword ? { password: formPassword } : {}),
          active: formActive,
          profile: {
            ...formProfile,
            schoolName: formProfile.schoolName.trim(),
            diseCode: formProfile.diseCode.trim(),
          },
        });
        showTempNotice(`Updated "${formProfile.schoolName.trim()}"`);
      }
      closeModal();
      await loadSchools();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save school.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (school: AdminSchoolSummary) => {
    if (!school.hasAccount) {
      openEditModal(school);
      return;
    }
    setError(null);
    try {
      await updateAdminSchool(school.id, { active: !school.active });
      showTempNotice(
        !school.active
          ? `Activated "${school.profile.schoolName}"`
          : `Disabled "${school.profile.schoolName}" and signed out active sessions`,
      );
      await loadSchools();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update school status.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteAdminSchool(deleteTarget.id);
      showTempNotice(`Deleted "${deleteTarget.profile.schoolName}"`);
      setDeleteTarget(null);
      await loadSchools();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete school.');
    } finally {
      setDeleting(false);
    }
  };

  const filteredSchools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return schools;
    return schools.filter(
      (s) =>
        s.profile.schoolName.toLowerCase().includes(q) ||
        s.profile.diseCode.toLowerCase().includes(q) ||
        (s.loginId || '').toLowerCase().includes(q) ||
        s.profile.district.toLowerCase().includes(q),
    );
  }, [schools, searchQuery]);

  const stats = useMemo(() => {
    const total = schools.length;
    const active = schools.filter((s) => s.hasAccount && s.active).length;
    const disabled = schools.filter((s) => s.hasAccount && !s.active).length;
    const totalStudents = schools.reduce((acc, s) => acc + s.studentCount, 0);
    return { total, active, disabled, totalStudents };
  }, [schools]);

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-slate-50 text-slate-900">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex min-h-14 sm:min-h-16 max-w-[1400px] items-center justify-between gap-2 sm:gap-4 px-3 py-2 sm:px-6">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <img
              src={APP_LOGO_SRC}
              alt="Result Sheet 2026-27 logo"
              referrerPolicy="no-referrer"
              className="h-8 w-8 sm:h-9 sm:w-9 shrink-0 rounded-lg border border-emerald-900/15 object-cover shadow-xs"
            />
            <div className="min-w-0">
              <h1 className="truncate text-sm sm:text-base font-bold text-slate-900">
                Result Sheet 2026-27 — Master Admin
              </h1>
              <p className="truncate text-[11px] text-slate-500">
                Signed in as {currentUser.loginId} · Manage schools, logins &amp; profiles
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <PWAInstallButton variant="header" />
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Sign Out"
              className="inline-flex h-8 sm:h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 sm:px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1400px] px-3 py-4 sm:px-6 sm:py-6 space-y-5 sm:space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Schools Directory</h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Create school accounts with Login ID &amp; Password. View all school logins &amp; passwords here; School Name &amp; Session remain locked to you.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex h-10 items-center gap-2 rounded-md bg-emerald-800 px-4 text-xs font-semibold text-white hover:bg-emerald-900 whitespace-nowrap self-start sm:self-auto"
          >
            <Plus className="h-4 w-4" />
            Add New School
          </button>
        </div>

        {notice && (
          <div className="inline-flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900">
            <Check className="h-3.5 w-3.5" />
            {notice}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadSchools()}
              className="font-semibold underline hover:no-underline"
            >
              Retry
            </button>
          </div>
        )}

        {/* KPI Row */}
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">Total Schools</p>
            <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
              {stats.total}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">Active Logins</p>
            <p className="mt-1 font-mono text-2xl font-bold text-emerald-800 tabular-nums">
              {stats.active}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">Disabled</p>
            <p className="mt-1 font-mono text-2xl font-bold text-slate-600 tabular-nums">
              {stats.disabled}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">Total Students</p>
            <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
              {stats.totalStudents}
            </p>
          </div>
        </div>

        {/* Search & Table */}
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by school name, DISE, Login ID, or district..."
                className="h-9 w-full rounded-md border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setRevealAllPasswords((prev) => {
                    const next = !prev;
                    if (!next) setRevealedPasswords({});
                    return next;
                  });
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                {revealAllPasswords ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {revealAllPasswords ? 'Hide All Passwords' : 'Show All Passwords'}
              </button>
              <span className="text-xs text-slate-500 whitespace-nowrap">
                Showing {filteredSchools.length} of {schools.length} schools
              </span>
            </div>
          </div>

          {loading ? (
            <div className="p-8 text-center text-xs text-slate-500">Loading schools...</div>
          ) : filteredSchools.length === 0 ? (
            <div className="p-10 text-center">
              <Building2 className="mx-auto mb-2 h-8 w-8 text-slate-300" />
              <p className="text-sm font-semibold text-slate-800">
                {schools.length === 0 ? 'No schools created yet' : 'No matching schools found'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {schools.length === 0
                  ? 'Click "Add New School" to set up a school profile and Login ID/Password.'
                  : 'Try clearing the search query.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-medium">School &amp; DISE</th>
                    <th className="px-4 py-3 font-medium">Login ID</th>
                    <th className="px-4 py-3 font-medium">Password</th>
                    <th className="px-4 py-3 font-medium">District / Medium</th>
                    <th className="px-4 py-3 text-right font-medium">Students / Certs</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredSchools.map((school) => {
                    const isPwdVisible = Boolean(revealAllPasswords || revealedPasswords[school.id]);
                    return (
                    <tr key={school.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <SchoolLogoThumbnail
                            logoUrl={school.profile.logoUrl}
                            schoolName={school.profile.schoolName}
                            size="md"
                          />
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900">
                              {school.profile.schoolName}
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              DISE: {school.profile.diseCode || '—'} · Session {school.profile.session || '2026-27'}
                              {school.isLegacyPrimary ? ' · Existing Data' : ''}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {school.hasAccount && school.loginId ? (
                          <div className="inline-flex items-center gap-1.5">
                            <span className="font-mono font-medium text-slate-800">
                              {school.loginId}
                            </span>
                            <button
                              type="button"
                              aria-label={`Copy login ID for ${school.profile.schoolName}`}
                              onClick={() => void handleCopyText(school.loginId!, `id_${school.id}`)}
                              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                            >
                              {copiedKey === `id_${school.id}` ? (
                                <Check className="h-3 w-3 text-emerald-700" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openEditModal(school)}
                            className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-900 hover:bg-amber-100"
                          >
                            <KeyRound className="h-3 w-3" />
                            Assign Login ID
                          </button>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {!school.hasAccount ? (
                          <span className="text-slate-400">—</span>
                        ) : school.plainPassword ? (
                          <div className="inline-flex items-center gap-1">
                            <span className="font-mono text-xs text-slate-800 select-all">
                              {isPwdVisible ? school.plainPassword : '••••••••'}
                            </span>
                            <button
                              type="button"
                              aria-label={isPwdVisible ? 'Hide password' : 'Show password'}
                              onClick={() => toggleRevealPassword(school.id)}
                              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                            >
                              {isPwdVisible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                            </button>
                            <button
                              type="button"
                              aria-label={`Copy password for ${school.profile.schoolName}`}
                              onClick={() => void handleCopyText(school.plainPassword!, `pw_${school.id}`)}
                              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                            >
                              {copiedKey === `pw_${school.id}` ? (
                                <Check className="h-3 w-3 text-emerald-700" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openEditModal(school)}
                            className="text-[11px] font-medium text-amber-800 underline hover:no-underline whitespace-nowrap"
                          >
                            Reset to view
                          </button>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        <p>{school.profile.district || '—'}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {school.profile.medium || '—'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-800">
                        {school.studentCount} / {school.certificateCount}
                      </td>
                      <td className="px-4 py-3">
                        {!school.hasAccount ? (
                          <span className="inline-flex items-center rounded bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 border border-amber-200">
                            Login Pending
                          </span>
                        ) : school.active ? (
                          <span className="inline-flex items-center rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800 border border-emerald-200">
                            Active
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 border border-slate-200">
                            Disabled
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenSchoolWorkspace(school)}
                            className="inline-flex h-8 items-center gap-1 rounded border border-emerald-700 bg-emerald-50 px-2.5 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100 whitespace-nowrap"
                          >
                            <ExternalLink className="h-3 w-3" />
                            Open
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(school)}
                            title="Edit school profile & login"
                            className="inline-flex h-8 items-center gap-1 rounded border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                          >
                            <Pencil className="h-3 w-3" />
                            Edit
                          </button>
                          {school.hasAccount && (
                            <button
                              type="button"
                              onClick={() => void handleToggleActive(school)}
                              title={school.active ? 'Disable school login' : 'Enable school login'}
                              className="inline-flex h-8 w-8 items-center justify-center rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                            >
                              <Power className={`h-3.5 w-3.5 ${school.active ? 'text-emerald-700' : 'text-slate-400'}`} />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(school)}
                            title="Delete school"
                            className="inline-flex h-8 w-8 items-center justify-center rounded border border-slate-200 bg-white text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <p className="text-center text-[11px] text-slate-500">
          Software Support Contact:{' '}
          <strong className="text-slate-700">{SUPPORT_CONTACT.name}</strong> ·{' '}
          <a
            href={SUPPORT_CONTACT.telHref}
            className="font-mono font-semibold text-emerald-800 hover:underline"
          >
            {SUPPORT_CONTACT.phone}
          </a>
        </p>
      </main>

      {/* Create / Edit School Modal */}
      {modalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-2.5 sm:p-4">
          <div className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5 sm:py-3.5">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {modalMode === 'create'
                    ? 'Add New School Account'
                    : `Edit School — ${editingSchool?.profile.schoolName || ''}`}
                </h3>
                <p className="text-xs text-slate-500">
                  Master Admin can edit all details. School users can update their own profile except School Name and Academic Session.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={closeModal}
                className="rounded p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleSaveSchool(e)}
              className="flex-1 overflow-y-auto px-5 py-4 space-y-5"
            >
              {formError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Credentials Section */}
              <div className="rounded-md border border-slate-200 bg-slate-50 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                    School Login Credentials
                  </h4>
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formActive}
                      onChange={(e) => setFormActive(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
                    />
                    Account Active
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="font-medium text-slate-700">
                      Login ID {modalMode === 'create' || (editingSchool && !editingSchool.hasAccount) ? '*' : ''}
                    </span>
                    <input
                      type="text"
                      required={modalMode === 'create' || Boolean(editingSchool && !editingSchool.hasAccount)}
                      value={formLoginId}
                      onChange={(e) => setFormLoginId(e.target.value)}
                      placeholder="e.g. gps_indore_01"
                      className="h-9 rounded-md border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-xs">
                    <span className="font-medium text-slate-700">
                      {modalMode === 'create' || (editingSchool && !editingSchool.hasAccount)
                        ? 'Password *'
                        : 'Reset Password (optional)'}
                    </span>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required={modalMode === 'create' || Boolean(editingSchool && !editingSchool.hasAccount)}
                        value={formPassword}
                        onChange={(e) => setFormPassword(e.target.value)}
                        placeholder={
                          modalMode === 'edit' && editingSchool?.hasAccount
                            ? 'Leave blank to keep current password'
                            : 'Minimum 6 characters'
                        }
                        className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 pr-9 text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
                      />
                      <button
                        type="button"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      >
                        {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  </label>
                </div>

                {modalMode === 'edit' && editingSchool?.plainPassword && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-white px-3 py-2 text-xs">
                    <span className="text-slate-600">
                      Current saved password:{' '}
                      <strong className="font-mono text-slate-900 select-all">
                        {editingSchool.plainPassword}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyText(editingSchool.plainPassword!, `modal_${editingSchool.id}`)}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                    >
                      {copiedKey === `modal_${editingSchool.id}` ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-700" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          Copy Password
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>

              {/* Profile Fields */}
              <div className="space-y-3">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                  School Profile (School Name &amp; Session Locked for School Users)
                </h4>
                <SchoolLogoUploader
                  value={formProfile.logoUrl}
                  schoolName={formProfile.schoolName}
                  onChange={(nextLogoUrl) =>
                    setFormProfile((prev) => ({ ...prev, logoUrl: nextLogoUrl }))
                  }
                  compact
                />
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {PROFILE_TEXT_FIELDS.map((field) => (
                    <label
                      key={field.key}
                      className={`flex flex-col gap-1 text-xs ${field.key === 'schoolName' || field.key === 'address' ? 'sm:col-span-2 lg:col-span-2' : ''}`}
                    >
                      <span className="font-medium text-slate-700">{field.label}</span>
                      <input
                        type="text"
                        required={Boolean(field.required)}
                        value={formProfile[field.key] ?? ''}
                        placeholder={field.placeholder}
                        onChange={(e) =>
                          setFormProfile((prev) => ({ ...prev, [field.key]: e.target.value }))
                        }
                        className="h-9 rounded-md border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none"
                      />
                    </label>
                  ))}

                  <label className="flex flex-col gap-1 text-xs">
                    <span className="font-medium text-slate-700">Default Class</span>
                    <select
                      value={formProfile.className}
                      onChange={(e) => {
                        const nextClass = e.target.value;
                        const nextStream = normalizeStreamLabel(nextClass, formProfile.stream);
                        setFormProfile((prev) => ({ ...prev, className: nextClass, stream: nextStream }));
                      }}
                      className="h-9 rounded-md border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none"
                    >
                      {SCHOOL_CLASSES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>

                  {isSeniorSecondaryClass(formProfile.className) && (
                    <label className="flex flex-col gap-1 text-xs">
                      <span className="font-medium text-slate-700">Default Stream (11th / 12th)</span>
                      <select
                        value={formProfile.stream || 'Science (PCM)'}
                        onChange={(e) =>
                          setFormProfile((prev) => ({ ...prev, stream: e.target.value }))
                        }
                        className="h-9 rounded-md border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none"
                      >
                        {SENIOR_STREAMS.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={closeModal}
                  className="h-9 rounded-md border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-9 rounded-md bg-emerald-800 px-5 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
                >
                  {saving
                    ? 'Saving...'
                    : modalMode === 'create'
                      ? 'Create School'
                      : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-5 shadow-lg space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-700">
                <Trash2 className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Delete School Account?</h3>
                <p className="mt-1 text-xs text-slate-600">
                  This will permanently remove <strong>{deleteTarget.profile.schoolName}</strong>, its login credentials, and all{' '}
                  <strong>{deleteTarget.studentCount} students</strong>, marks, and{' '}
                  <strong>{deleteTarget.certificateCount} certificates</strong> belonging to this school. Other schools will not be affected.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="h-9 rounded-md border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="h-9 rounded-md bg-red-700 px-4 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-60"
              >
                {deleting ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
