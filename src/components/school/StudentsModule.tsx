import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Download, FileSpreadsheet, Pencil, Plus, Printer, Search, Trash2, Upload, X } from 'lucide-react';
import {
  SCHOOL_CLASSES,
  SENIOR_STREAMS,
  type Category,
  type Gender,
  type SchoolWorkspace,
  type StudentRecord,
} from '../../types/school';
import {
  filterStudentsByClassAndStream,
  isSeniorSecondaryClass,
  normalizeStreamLabel,
} from '../../utils/classPresets';
import {
  downloadStudentImportTemplate,
  exportStudentsToExcel,
  parseStudentsFromExcelBuffer,
} from '../../utils/excelHelper';
import { triggerPrint } from '../../utils/printHelper';

interface StudentsModuleProps {
  uid: string;
  workspace: SchoolWorkspace;
  students: StudentRecord[];
  activeClass: string;
  activeStream: string;
  onSelectClassStream?: (className: string, stream?: string) => void;
  onSaveStudent: (student: Omit<StudentRecord, 'createdAt' | 'updatedAt'>, isNew: boolean) => Promise<void>;
  onDeleteStudent: (studentId: string) => Promise<void>;
  onBulkImport: (students: Array<Omit<StudentRecord, 'createdAt' | 'updatedAt'>>) => Promise<void>;
}

const EMPTY_FORM = (
  uid: string,
  workspace: SchoolWorkspace,
  defaultClass: string,
  defaultStream: string,
): Omit<StudentRecord, 'createdAt' | 'updatedAt'> => ({
  id: '',
  ownerId: uid,
  rollNo: '',
  scholarNo: '',
  name: '',
  fatherName: '',
  motherName: '',
  dob: '',
  className: defaultClass || '6th',
  stream: normalizeStreamLabel(defaultClass || '6th', defaultStream),
  section: 'A',
  gender: 'Boy',
  category: 'GEN.',
  subCategory: '',
  religion: '',
  samagraId: '',
  familyId: '',
  aadhaarNo: '',
  pen: '',
  apaarId: '',
  medium: workspace.profile.medium || 'HINDI',
  admissionDate: '',
  admissionClass: defaultClass || '6th',
});

export function StudentsModule({
  uid,
  workspace,
  students,
  activeClass,
  activeStream,
  onSelectClassStream,
  onSaveStudent,
  onDeleteStudent,
  onBulkImport,
}: StudentsModuleProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState<string>('ALL');
  const [streamFilter, setStreamFilter] = useState<string>('ALL');
  const [genderFilter, setGenderFilter] = useState<'ALL' | Gender>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | Category>('ALL');
  const [formOpen, setFormOpen] = useState(false);
  const [isNew, setIsNew] = useState(true);
  const [form, setForm] = useState(() => EMPTY_FORM(uid, workspace, activeClass, activeStream));
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const byClass = filterStudentsByClassAndStream(students, classFilter, streamFilter);
    return byClass.filter((s) => {
      if (genderFilter !== 'ALL' && s.gender !== genderFilter) return false;
      if (categoryFilter !== 'ALL' && s.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        s.rollNo.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.fatherName.toLowerCase().includes(q) ||
        s.scholarNo.toLowerCase().includes(q) ||
        s.samagraId.toLowerCase().includes(q) ||
        (s.className || '').toLowerCase().includes(q)
      );
    });
  }, [students, classFilter, streamFilter, search, genderFilter, categoryFilter]);

  const counts = useMemo(() => {
    const girls = filtered.filter((s) => s.gender === 'Girl').length;
    const boys = filtered.filter((s) => s.gender === 'Boy').length;
    return { total: filtered.length, allSchoolTotal: students.length, boys, girls };
  }, [filtered, students.length]);

  const targetEntryClass = classFilter !== 'ALL' ? classFilter : activeClass;
  const targetEntryStream =
    isSeniorSecondaryClass(targetEntryClass)
      ? streamFilter !== 'ALL'
        ? streamFilter
        : activeStream
      : '';

  const openAddForm = () => {
    const nextRoll =
      students.length > 0
        ? String(
            Math.max(
              ...students.map((s) => {
                const n = Number(s.rollNo);
                return Number.isFinite(n) ? n : 0;
              }),
            ) + 1,
          )
        : '101';

    setForm({
      ...EMPTY_FORM(uid, workspace, targetEntryClass, targetEntryStream),
      id: `stu_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      rollNo: nextRoll,
    });
    setIsNew(true);
    setFormOpen(true);
  };

  const openEditForm = (student: StudentRecord) => {
    setForm({
      ...student,
      stream: normalizeStreamLabel(student.className, student.stream ?? activeStream),
    });
    setIsNew(false);
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      await onSaveStudent(
        {
          ...form,
          stream: normalizeStreamLabel(form.className, form.stream),
        },
        isNew,
      );
      setFormOpen(false);
      setStatusMsg(isNew ? `Added ${form.name}` : `Updated ${form.name}`);
      window.setTimeout(() => setStatusMsg(null), 2500);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save student.');
    } finally {
      setSaving(false);
    }
  };

  const handleExcelImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setSaving(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const buffer = await file.arrayBuffer();
      const imported = parseStudentsFromExcelBuffer(
        buffer,
        uid,
        targetEntryClass,
        targetEntryStream,
        workspace.profile.medium || 'HINDI',
      );

      if (imported.length === 0) {
        setErrorMsg(
          'No student rows detected in file. Include columns "Roll No." and "Name Of Student" (or download the Template first).',
        );
        return;
      }

      await onBulkImport(imported);
      setStatusMsg(`Imported ${imported.length} student${imported.length > 1 ? 's' : ''} from ${file.name}`);
      window.setTimeout(() => setStatusMsg(null), 4000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to read Excel file.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportStudents = () => {
    setErrorMsg(null);
    const filename = exportStudentsToExcel(
      {
        ...workspace,
        profile: {
          ...workspace.profile,
          className: classFilter === 'ALL' ? 'All_Classes' : classFilter,
          stream: targetEntryStream,
        },
      },
      filtered,
    );
    setStatusMsg(`Exported ${filename}`);
    window.setTimeout(() => setStatusMsg(null), 3000);
  };

  const handleDownloadTemplate = () => {
    setErrorMsg(null);
    const filename = downloadStudentImportTemplate(targetEntryClass, targetEntryStream);
    setStatusMsg(`Downloaded template ${filename}`);
    window.setTimeout(() => setStatusMsg(null), 3000);
  };

  return (
    <div className="flex flex-col gap-5">
      <input
        ref={fileRef}
        type="file"
        accept=".xlsx,.xlsm,.xls,.xlsb,.csv"
        onChange={handleExcelImport}
        className="sr-only"
      />

      {/* Header */}
      <div className="no-print flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">All-School Student Directory (Data Sheet)</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
            <span>
              Showing {counts.total} of {counts.allSchoolTotal} students
            </span>
            <span aria-hidden="true">·</span>
            <span>{counts.boys} boys</span>
            <span aria-hidden="true">·</span>
            <span>{counts.girls} girls</span>
            <span aria-hidden="true">·</span>
            <span>
              {classFilter === 'ALL'
                ? 'All Classes (Playgroup – 12th)'
                : `Class ${classFilter}${isSeniorSecondaryClass(classFilter) && streamFilter !== 'ALL' ? ` (${streamFilter})` : ''}`}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => triggerPrint(`${workspace.profile.schoolName}_Students_Directory`)}
            className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Printer className="h-3.5 w-3.5" />
            Print / Save PDF
          </button>
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Template
          </button>
          <button
            type="button"
            onClick={handleExportStudents}
            className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export .xlsx
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => fileRef.current?.click()}
            className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5" />
            {saving ? 'Importing...' : 'Import Excel'}
          </button>
          <button
            type="button"
            onClick={openAddForm}
            className="inline-flex h-10 items-center gap-2 rounded-md bg-emerald-800 px-4 text-xs font-medium text-white hover:bg-emerald-900 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Student
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="no-print rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
          {statusMsg}
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="no-print rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
          {errorMsg}
        </div>
      )}

      {/* Search & Filters (including Class & Stream in-app) */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3">
        <div className="relative w-full sm:min-w-[220px] sm:flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search roll no, name, father, class, scholar no..."
            className="h-9 w-full rounded-md border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={classFilter}
            onChange={(e) => {
              const nextCls = e.target.value;
              setClassFilter(nextCls);
              if (nextCls !== 'ALL') {
                const nextStream = isSeniorSecondaryClass(nextCls)
                  ? streamFilter !== 'ALL'
                    ? streamFilter
                    : activeStream
                  : '';
                if (!isSeniorSecondaryClass(nextCls)) setStreamFilter('ALL');
                onSelectClassStream?.(nextCls, nextStream);
              } else {
                setStreamFilter('ALL');
              }
            }}
            aria-label="Filter by Class"
            className="h-9 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-900"
          >
            <option value="ALL">All Classes ({students.length})</option>
            {SCHOOL_CLASSES.map((cls) => (
              <option key={cls} value={cls}>
                Class {cls}
              </option>
            ))}
          </select>

          {classFilter !== 'ALL' && isSeniorSecondaryClass(classFilter) && (
            <select
              value={streamFilter}
              onChange={(e) => {
                const nextSt = e.target.value;
                setStreamFilter(nextSt);
                if (nextSt !== 'ALL') {
                  onSelectClassStream?.(classFilter, nextSt);
                }
              }}
              aria-label="Filter by Stream"
              className="h-9 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-emerald-900"
            >
              <option value="ALL">All Streams</option>
              {SENIOR_STREAMS.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          )}

          <select
            value={genderFilter}
            onChange={(e) => setGenderFilter(e.target.value as 'ALL' | Gender)}
            aria-label="Filter by gender"
            className="h-9 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-800"
          >
            <option value="ALL">All Genders</option>
            <option value="Boy">Boy</option>
            <option value="Girl">Girl</option>
            <option value="Other">Other</option>
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | Category)}
            aria-label="Filter by category"
            className="h-9 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-800"
          >
            <option value="ALL">All Categories</option>
            <option value="GEN.">GEN.</option>
            <option value="OBC">OBC</option>
            <option value="SC">SC</option>
            <option value="ST">ST</option>
          </select>
        </div>
      </div>

      {/* Add/Edit Student Modal/Panel */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="no-print rounded-lg border border-slate-300 bg-white p-5"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-sm font-semibold text-slate-900">
              {isNew ? 'Add Student (Data Entry Form)' : `Edit Student: ${form.name}`}
            </h2>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium text-slate-700">Roll Number *</span>
              <input
                type="text"
                required
                value={form.rollNo}
                onChange={(e) => setForm((p) => ({ ...p, rollNo: e.target.value }))}
                className="h-9 rounded border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs text-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium text-slate-700">Scholar No.</span>
              <input
                type="text"
                value={form.scholarNo}
                onChange={(e) => setForm((p) => ({ ...p, scholarNo: e.target.value }))}
                className="h-9 rounded border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs text-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium text-slate-700">Name Of Student *</span>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                className="h-9 rounded border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium text-slate-700">Father's Name</span>
              <input
                type="text"
                value={form.fatherName}
                onChange={(e) => setForm((p) => ({ ...p, fatherName: e.target.value }))}
                className="h-9 rounded border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium text-slate-700">Mother's Name</span>
              <input
                type="text"
                value={form.motherName}
                onChange={(e) => setForm((p) => ({ ...p, motherName: e.target.value }))}
                className="h-9 rounded border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium text-slate-700">Date Of Birth</span>
              <input
                type="date"
                value={form.dob}
                onChange={(e) => setForm((p) => ({ ...p, dob: e.target.value }))}
                className="h-9 rounded border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs text-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium text-slate-700">Gender *</span>
              <select
                value={form.gender}
                onChange={(e) => setForm((p) => ({ ...p, gender: e.target.value as Gender }))}
                className="h-9 rounded border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900"
              >
                <option value="Boy">Boy</option>
                <option value="Girl">Girl</option>
                <option value="Other">Other</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium text-slate-700">Category *</span>
              <select
                value={form.category}
                onChange={(e) => setForm((p) => ({ ...p, category: e.target.value as Category }))}
                className="h-9 rounded border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900"
              >
                <option value="GEN.">GEN.</option>
                <option value="OBC">OBC</option>
                <option value="SC">SC</option>
                <option value="ST">ST</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium text-slate-700">Class</span>
              <select
                value={form.className}
                onChange={(e) => {
                  const nextCls = e.target.value;
                  setForm((p) => ({
                    ...p,
                    className: nextCls,
                    stream: normalizeStreamLabel(nextCls, p.stream),
                  }));
                }}
                className="h-9 rounded border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900"
              >
                {SCHOOL_CLASSES.map((cls) => (
                  <option key={cls} value={cls}>
                    {cls}
                  </option>
                ))}
              </select>
            </label>
            {isSeniorSecondaryClass(form.className) && (
              <label className="flex flex-col gap-1 text-xs">
                <span className="font-medium text-slate-700">Stream</span>
                <select
                  value={form.stream || SENIOR_STREAMS[0]}
                  onChange={(e) => setForm((p) => ({ ...p, stream: e.target.value }))}
                  className="h-9 rounded border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900"
                >
                  {SENIOR_STREAMS.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium text-slate-700">Section</span>
              <input
                type="text"
                value={form.section}
                onChange={(e) => setForm((p) => ({ ...p, section: e.target.value }))}
                className="h-9 rounded border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium text-slate-700">Samagra ID</span>
              <input
                type="text"
                value={form.samagraId}
                onChange={(e) => setForm((p) => ({ ...p, samagraId: e.target.value }))}
                className="h-9 rounded border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs text-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium text-slate-700">Aadhaar No.</span>
              <input
                type="text"
                value={form.aadhaarNo}
                onChange={(e) => setForm((p) => ({ ...p, aadhaarNo: e.target.value }))}
                className="h-9 rounded border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs text-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium text-slate-700">PEN (Udise)</span>
              <input
                type="text"
                value={form.pen}
                onChange={(e) => setForm((p) => ({ ...p, pen: e.target.value }))}
                className="h-9 rounded border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs text-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium text-slate-700">Apaar ID</span>
              <input
                type="text"
                value={form.apaarId}
                onChange={(e) => setForm((p) => ({ ...p, apaarId: e.target.value }))}
                className="h-9 rounded border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs text-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium text-slate-700">Medium</span>
              <input
                type="text"
                value={form.medium}
                onChange={(e) => setForm((p) => ({ ...p, medium: e.target.value }))}
                className="h-9 rounded border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium text-slate-700">Admission Date</span>
              <input
                type="date"
                value={form.admissionDate}
                onChange={(e) => setForm((p) => ({ ...p, admissionDate: e.target.value }))}
                className="h-9 rounded border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs text-slate-900"
              />
            </label>
          </div>

          <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="h-9 rounded-md border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-9 rounded-md bg-emerald-800 px-5 text-xs font-medium text-white hover:bg-emerald-900 disabled:opacity-60"
            >
              {saving ? 'Saving...' : isNew ? 'Save Student' : 'Update Student'}
            </button>
          </div>
        </form>
      )}

      {/* Student Directory Table */}
      <div
        className="print-sheet overflow-hidden rounded-lg border border-slate-200 bg-white"
        data-print-orientation="landscape"
      >
        <div className="border-b border-slate-200 px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-900">
            {workspace.profile.schoolName} — Student Directory (
            {classFilter === 'ALL'
              ? 'All Classes'
              : `Class ${classFilter}${isSeniorSecondaryClass(classFilter) && streamFilter !== 'ALL' ? ` · ${streamFilter}` : ''}`}
            )
          </h2>
          <p className="text-[11px] text-slate-500">
            DISE: {workspace.profile.diseCode} · Session: {workspace.profile.session} · Total: {filtered.length} students
          </p>
        </div>

        {filtered.length === 0 ? (
          <div className="py-16 text-center">
            <p className="text-sm font-medium text-slate-900">
              {students.length === 0 ? 'No students enrolled yet' : 'No students match your filters'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {students.length === 0
                ? 'Add your first student or import from your Excel Data Sheet.'
                : 'Clear your search query or select "All Classes".'}
            </p>
            {students.length === 0 && (
              <button
                type="button"
                onClick={openAddForm}
                className="no-print mt-4 inline-flex h-9 items-center gap-1.5 rounded-md bg-emerald-800 px-4 text-xs font-medium text-white hover:bg-emerald-900"
              >
                <Plus className="h-3.5 w-3.5" />
                Add First Student
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2.5 font-medium">S.No.</th>
                  <th className="px-3 py-2.5 font-medium">Roll No.</th>
                  <th className="px-3 py-2.5 font-medium">Class</th>
                  <th className="px-3 py-2.5 font-medium">Scholar No.</th>
                  <th className="px-3 py-2.5 font-medium">Name Of Student</th>
                  <th className="px-3 py-2.5 font-medium">Father's Name</th>
                  <th className="px-3 py-2.5 font-medium">DOB</th>
                  <th className="px-3 py-2.5 font-medium">Gender</th>
                  <th className="px-3 py-2.5 font-medium">Category</th>
                  <th className="px-3 py-2.5 font-medium">Samagra / PEN</th>
                  <th className="no-print px-3 py-2.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((s, idx) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2.5 font-mono text-slate-500 tabular-nums">{idx + 1}</td>
                    <td className="px-3 py-2.5 font-mono font-semibold text-slate-900 tabular-nums">
                      {s.rollNo}
                    </td>
                    <td className="px-3 py-2.5 text-slate-700 whitespace-nowrap">
                      <span className="font-semibold text-slate-900">{s.className}</span>
                      {s.stream ? <span className="text-slate-500"> · {s.stream}</span> : null}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-slate-600 tabular-nums">
                      {s.scholarNo || '—'}
                    </td>
                    <td className="px-3 py-2.5 font-medium text-slate-900 whitespace-nowrap">
                      {s.name}
                    </td>
                    <td className="px-3 py-2.5 text-slate-700 whitespace-nowrap">
                      {s.fatherName || '—'}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                      {s.dob || '—'}
                    </td>
                    <td className="px-3 py-2.5 text-slate-700">{s.gender}</td>
                    <td className="px-3 py-2.5 font-mono text-slate-700">{s.category}</td>
                    <td className="px-3 py-2.5 font-mono text-slate-500 tabular-nums">
                      {s.samagraId || s.pen || '—'}
                    </td>
                    <td className="no-print px-3 py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEditForm(s)}
                        aria-label={`Edit ${s.name}`}
                        className="inline-flex rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteStudent(s.id)}
                        aria-label={`Delete ${s.name}`}
                        className="ml-1 inline-flex rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
