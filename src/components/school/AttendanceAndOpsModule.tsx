import { useEffect, useMemo, useState } from 'react';
import { Check, FileDown, Printer, Save } from 'lucide-react';
import {
  MONTHS,
  SCHOOL_CLASSES,
  SENIOR_STREAMS,
  TERM_EXAMS,
  type DateSheetMap,
  type ExamName,
  type MonthName,
  type SchoolWorkspace,
  type StudentMarksRecord,
  type StudentRecord,
  type WorkingDaysMap,
} from '../../types/school';
import {
  filterStudentsByClassAndStream,
  getClassConfigKey,
  getEffectiveClassWorkspace,
  isSeniorSecondaryClass,
  normalizeStreamLabel,
} from '../../utils/classPresets';
import { downloadPrintableHtml, triggerPrint } from '../../utils/printHelper';
import {
  computeExamAttendanceStatus,
  computeStudentAttendance,
  createEmptyMarksRecord,
  getDayOfWeek,
} from '../../utils/resultEngine';
import { isValidSchoolLogoUrl } from './SchoolLogoUploader';

interface AttendanceAndOpsModuleProps {
  uid: string;
  workspace: SchoolWorkspace;
  students: StudentRecord[];
  marksMap: Record<string, StudentMarksRecord>;
  activeClass: string;
  activeStream: string;
  onSelectClassStream: (className: string, stream?: string) => void;
  onSaveWorkspaceSection: (
    patch: Partial<Pick<SchoolWorkspace, 'dateSheet' | 'workingDays' | 'classConfigs'>>,
  ) => Promise<void>;
  onSaveMarksBatch: (
    updates: Array<{
      studentId: string;
      record: StudentMarksRecord;
      field: 'monthlyAttendance' | 'examAttendance';
    }>,
  ) => Promise<void>;
}

type OpsTab =
  | 'date-sheet'
  | 'monthly-attendance'
  | 'exam-attendance'
  | 'admit-card'
  | 'signature-sheet'
  | 'marks-slip'
  | 'ptm-format'
  | 'distribution';

export function AttendanceAndOpsModule({
  uid,
  workspace,
  students,
  marksMap,
  activeClass,
  activeStream,
  onSelectClassStream,
  onSaveWorkspaceSection,
  onSaveMarksBatch,
}: AttendanceAndOpsModuleProps) {
  const [tab, setTab] = useState<OpsTab>('monthly-attendance');
  const [classFilter, setClassFilter] = useState<string>('ALL');
  const [streamFilter, setStreamFilter] = useState<string>('ALL');
  const [selectedExam, setSelectedExam] = useState<ExamName>('Annual');
  const [selectedSubjectId, setSelectedSubjectId] = useState(workspace.mainSubjects[0]?.id ?? 'eng');
  const [selectedStudentId, setSelectedStudentId] = useState(students[0]?.id ?? '');

  const targetClass = classFilter !== 'ALL' ? classFilter : activeClass;
  const targetStream =
    isSeniorSecondaryClass(targetClass)
      ? streamFilter !== 'ALL'
        ? streamFilter
        : activeStream
      : '';

  const effectiveWorkspace = useMemo(
    () => getEffectiveClassWorkspace(workspace, targetClass, targetStream),
    [workspace, targetClass, targetStream],
  );

  const visibleStudents = useMemo(
    () => filterStudentsByClassAndStream(students, classFilter, streamFilter),
    [students, classFilter, streamFilter],
  );

  const [dateSheet, setDateSheet] = useState<DateSheetMap>(effectiveWorkspace.dateSheet);
  const [workingDays, setWorkingDays] = useState<WorkingDaysMap>(workspace.workingDays);
  const [drafts, setDrafts] = useState<Record<string, StudentMarksRecord>>({});
  const [dirtyIds, setDirtyIds] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setDateSheet(effectiveWorkspace.dateSheet);
  }, [effectiveWorkspace.dateSheet]);

  useEffect(() => {
    setWorkingDays(workspace.workingDays);
  }, [workspace.workingDays]);

  useEffect(() => {
    if (!effectiveWorkspace.mainSubjects.some((s) => s.id === selectedSubjectId)) {
      setSelectedSubjectId(effectiveWorkspace.mainSubjects[0]?.id ?? 'eng');
    }
  }, [effectiveWorkspace.mainSubjects, selectedSubjectId]);

  useEffect(() => {
    const initial: Record<string, StudentMarksRecord> = {};
    for (const s of students) {
      initial[s.id] = marksMap[s.id]
        ? structuredClone(marksMap[s.id])
        : createEmptyMarksRecord(uid, s.id);
    }
    setDrafts(initial);
    setDirtyIds(new Set());
    if (
      selectedStudentId !== 'ALL' &&
      visibleStudents.length > 0 &&
      !visibleStudents.some((s) => s.id === selectedStudentId)
    ) {
      setSelectedStudentId(visibleStudents[0].id);
    }
  }, [students, visibleStudents, marksMap, uid, selectedStudentId]);

  const showSaved = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 2500);
  };

  const handleSaveDateSheet = async () => {
    setSaving(true);
    try {
      const cfgKey = getClassConfigKey(targetClass, targetStream);
      const nextClassConfigs = {
        ...(workspace.classConfigs ?? {}),
        [cfgKey]: {
          className: targetClass,
          stream: targetStream,
          mainSubjects: effectiveWorkspace.mainSubjects,
          additionalSubjects: effectiveWorkspace.additionalSubjects,
          marksSetting: effectiveWorkspace.marksSetting,
          dateSheet,
        },
      };
      await onSaveWorkspaceSection({
        dateSheet:
          targetClass === workspace.profile.className &&
          (targetStream || '') === (workspace.profile.stream || '')
            ? dateSheet
            : workspace.dateSheet,
        classConfigs: nextClassConfigs,
      });
      showSaved(`Date Sheet saved for Class ${targetClass}${targetStream ? ` (${targetStream})` : ''}`);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveMonthlyAttendance = async () => {
    setSaving(true);
    try {
      await onSaveWorkspaceSection({ workingDays });
      if (dirtyIds.size > 0) {
        const updates = Array.from(dirtyIds)
          .filter((id) => Boolean(drafts[id]))
          .map((studentId) => ({
            studentId,
            record: drafts[studentId],
            field: 'monthlyAttendance' as const,
          }));
        await onSaveMarksBatch(updates);
        setDirtyIds(new Set());
      }
      showSaved('Monthly Attendance saved');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveExamAttendance = async () => {
    if (dirtyIds.size === 0) return;
    setSaving(true);
    try {
      const updates = Array.from(dirtyIds)
        .filter((id) => Boolean(drafts[id]))
        .map((studentId) => ({
          studentId,
          record: drafts[studentId],
          field: 'examAttendance' as const,
        }));
      await onSaveMarksBatch(updates);
      setDirtyIds(new Set());
      showSaved('Exam Attendance saved');
    } finally {
      setSaving(false);
    }
  };

  const updateMonthlyAtt = (studentId: string, month: MonthName, val: string) => {
    const num = val.trim() === '' ? null : Number(val);
    if (num !== null && Number.isNaN(num)) return;
    setDrafts((prev) => {
      const cur = prev[studentId] ?? createEmptyMarksRecord(uid, studentId);
      return {
        ...prev,
        [studentId]: {
          ...cur,
          monthlyAttendance: {
            ...cur.monthlyAttendance,
            [month]: num,
          },
        },
      };
    });
    setDirtyIds((p) => new Set(p).add(studentId));
  };

  const toggleExamAtt = (studentId: string, subId: string, value: 'P' | 'A' | '') => {
    setDrafts((prev) => {
      const cur = prev[studentId] ?? createEmptyMarksRecord(uid, studentId);
      const examBucket = { ...(cur.examAttendance[selectedExam] ?? {}) };
      examBucket[subId] = value;
      return {
        ...prev,
        [studentId]: {
          ...cur,
          examAttendance: {
            ...cur.examAttendance,
            [selectedExam]: examBucket,
          },
        },
      };
    });
    setDirtyIds((p) => new Set(p).add(studentId));
  };

  const markAllPresentForExam = () => {
    const nextDirty = new Set(dirtyIds);
    setDrafts((prev) => {
      const next = { ...prev };
      for (const s of visibleStudents) {
        const cur = next[s.id] ?? createEmptyMarksRecord(uid, s.id);
        const examBucket: Record<string, 'P' | 'A' | ''> = { ...(cur.examAttendance[selectedExam] ?? {}) };
        for (const sub of effectiveWorkspace.mainSubjects) {
          examBucket[sub.id] = 'P';
        }
        next[s.id] = {
          ...cur,
          examAttendance: {
            ...cur.examAttendance,
            [selectedExam]: examBucket,
          },
        };
        nextDirty.add(s.id);
      }
      return next;
    });
    setDirtyIds(nextDirty);
  };

  const activeSubject =
    effectiveWorkspace.mainSubjects.find((s) => s.id === selectedSubjectId) ??
    effectiveWorkspace.mainSubjects[0];
  const selectedStudent = visibleStudents.find((s) => s.id === selectedStudentId) ?? visibleStudents[0];
  const classScopeLabel =
    classFilter === 'ALL'
      ? 'All_Classes'
      : `${classFilter}${targetStream ? `_${targetStream}` : ''}`;
  const printDocTitle = `${workspace.profile.schoolName}_${classScopeLabel}_${tab}`;

  return (
    <div className="flex flex-col gap-5">
      <div className="no-print flex flex-col gap-3 border-b border-slate-200 pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Attendance & Exam Operations</h1>
          <p className="mt-0.5 text-xs text-slate-600">
            Manage Date Sheet, Monthly & Exam Attendance, Admit Cards, Signature Sheets, Marks Slips, PTM, and Distribution lists.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {notice && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800">
              <Check className="h-3.5 w-3.5" />
              {notice}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              downloadPrintableHtml(printDocTitle);
              showSaved('Saved print-ready HTML file');
            }}
            className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <FileDown className="h-3.5 w-3.5" />
            Save Print File
          </button>
          <button
            type="button"
            onClick={() => triggerPrint(printDocTitle)}
            className="inline-flex h-10 items-center gap-2 rounded-md bg-emerald-800 px-4 text-xs font-medium text-white hover:bg-emerald-900 whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" />
            Print / Save PDF
          </button>
        </div>
      </div>

      {/* Sub-navigation + In-Module Class/Stream Selector */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-2">
        <div className="flex max-w-full flex-nowrap overflow-x-auto sm:flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
          {(
            [
              { id: 'monthly-attendance', label: 'Monthly Attendance' },
              { id: 'exam-attendance', label: 'Exam Attendance' },
              { id: 'date-sheet', label: 'Date Sheet' },
              { id: 'admit-card', label: 'Admit Card' },
              { id: 'signature-sheet', label: 'Signature Sheet' },
              { id: 'marks-slip', label: 'Marks Slip' },
              { id: 'ptm-format', label: 'PTM Format' },
              { id: 'distribution', label: 'Marksheet Distribution' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                tab === item.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 px-2 text-xs">
          <label className="flex items-center gap-1.5">
            <span className="font-medium text-slate-600">Class</span>
            <select
              value={classFilter}
              onChange={(e) => {
                const nextCls = e.target.value;
                setClassFilter(nextCls);
                if (nextCls !== 'ALL') {
                  const nextSt = isSeniorSecondaryClass(nextCls)
                    ? streamFilter !== 'ALL'
                      ? streamFilter
                      : activeStream
                    : '';
                  if (!isSeniorSecondaryClass(nextCls)) setStreamFilter('ALL');
                  onSelectClassStream(nextCls, nextSt);
                } else {
                  setStreamFilter('ALL');
                }
              }}
              aria-label="Filter Operations by Class"
              className="h-8 rounded border border-slate-200 bg-slate-50 px-2 text-xs font-semibold text-slate-900"
            >
              <option value="ALL">All Classes ({students.length})</option>
              {SCHOOL_CLASSES.map((cls) => (
                <option key={cls} value={cls}>
                  Class {cls}
                </option>
              ))}
            </select>
          </label>

          {classFilter !== 'ALL' && isSeniorSecondaryClass(classFilter) && (
            <select
              value={streamFilter}
              onChange={(e) => {
                const nextSt = e.target.value;
                setStreamFilter(nextSt);
                if (nextSt !== 'ALL') onSelectClassStream(classFilter, nextSt);
              }}
              aria-label="Filter Operations by Stream"
              className="h-8 rounded border border-slate-200 bg-slate-50 px-2 text-xs font-semibold text-emerald-900"
            >
              <option value="ALL">All Streams</option>
              {SENIOR_STREAMS.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          )}

          {tab !== 'monthly-attendance' && (
            <label className="flex items-center gap-2">
              <span className="font-medium text-slate-600">Exam</span>
              <select
                value={selectedExam}
                onChange={(e) => setSelectedExam(e.target.value as ExamName)}
                className="h-8 rounded border border-slate-200 bg-slate-50 px-2 text-xs text-slate-900"
              >
                {TERM_EXAMS.map((ex) => (
                  <option key={ex} value={ex}>
                    {ex}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </div>

      {/* 1. Date Sheet */}
      {tab === 'date-sheet' && (
        <div
          className="print-sheet rounded-lg border border-slate-200 bg-white p-5"
          data-print-orientation="portrait"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {workspace.profile.schoolName} — {selectedExam} Examination Date Sheet · Class {targetClass}
                {targetStream ? ` (${targetStream})` : ''} ({workspace.profile.session})
              </h2>
              <p className="text-xs text-slate-500">
                DISE: {workspace.profile.diseCode} · Medium: {workspace.profile.medium} · Session: {workspace.profile.session}
              </p>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveDateSheet()}
              className="no-print inline-flex h-9 items-center gap-2 rounded-md bg-emerald-800 px-4 text-xs font-medium text-white hover:bg-emerald-900"
            >
              <Save className="h-3.5 w-3.5" />
              Save Date Sheet
            </button>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2.5 font-medium">Paper</th>
                  <th className="px-3 py-2.5 font-medium">Exam Date</th>
                  <th className="px-3 py-2.5 font-medium">Day</th>
                  <th className="px-3 py-2.5 font-medium">Subject</th>
                  <th className="px-3 py-2.5 font-medium">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {(dateSheet[selectedExam] ?? []).map((paper, idx) => (
                  <tr key={paper.paperNo}>
                    <td className="px-3 py-2 font-mono text-slate-500">Paper {paper.paperNo}</td>
                    <td className="px-3 py-2">
                      <input
                        type="date"
                        value={paper.date}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDateSheet((prev) => ({
                            ...prev,
                            [selectedExam]: prev[selectedExam].map((p, i) =>
                              i === idx ? { ...p, date: val } : p,
                            ),
                          }));
                        }}
                        className="h-8 rounded border border-slate-200 bg-slate-50 px-2 font-mono text-xs text-slate-900"
                      />
                    </td>
                    <td className="px-3 py-2 font-medium text-slate-700">
                      {getDayOfWeek(paper.date) || '—'}
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="text"
                        value={paper.subject}
                        placeholder="Subject name"
                        onChange={(e) => {
                          const val = e.target.value;
                          setDateSheet((prev) => ({
                            ...prev,
                            [selectedExam]: prev[selectedExam].map((p, i) =>
                              i === idx ? { ...p, subject: val } : p,
                            ),
                          }));
                        }}
                        className="h-8 w-44 rounded border border-slate-200 bg-slate-50 px-2 text-xs text-slate-900"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="text"
                        value={paper.time}
                        placeholder="10:30 AM - 01:30 PM"
                        onChange={(e) => {
                          const val = e.target.value;
                          setDateSheet((prev) => ({
                            ...prev,
                            [selectedExam]: prev[selectedExam].map((p, i) =>
                              i === idx ? { ...p, time: val } : p,
                            ),
                          }));
                        }}
                        className="h-8 w-44 rounded border border-slate-200 bg-slate-50 px-2 text-xs text-slate-900"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 2. Monthly Attendance */}
      {tab === 'monthly-attendance' && (
        <div
          className="print-sheet flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4"
          data-print-orientation="landscape"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {workspace.profile.schoolName} — Monthly Attendance Register (April – March) ·{' '}
                {classFilter === 'ALL' ? 'All Classes' : `Class ${classFilter}`}
              </h2>
              <p className="text-xs text-slate-500">
                DISE: {workspace.profile.diseCode} · Session: {workspace.profile.session} · Students: {visibleStudents.length}
              </p>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveMonthlyAttendance()}
              className="no-print inline-flex h-9 items-center gap-2 rounded-md bg-emerald-800 px-4 text-xs font-medium text-white hover:bg-emerald-900"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Saving...' : 'Save Monthly Attendance'}
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs tabular-nums">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="sticky left-0 z-10 border-r border-slate-200 bg-slate-50 px-3 py-2 font-medium">
                    Roll / Student
                  </th>
                  {MONTHS.map((m) => (
                    <th key={m} className="border-r border-slate-200 px-2 py-2 text-center font-medium">
                      {m.slice(0, 3)}
                    </th>
                  ))}
                  <th className="border-r border-slate-200 px-3 py-2 text-right font-semibold">Total</th>
                  <th className="px-3 py-2 text-right font-semibold">Atte. %</th>
                </tr>
                <tr className="border-b border-slate-200 bg-emerald-50/60 font-medium text-emerald-950">
                  <td className="sticky left-0 z-10 border-r border-slate-200 bg-emerald-50 px-3 py-2">
                    Working Days
                  </td>
                  {MONTHS.map((m) => (
                    <td key={m} className="border-r border-slate-200 px-1 py-1.5 text-center">
                      <input
                        type="number"
                        min={0}
                        max={31}
                        value={workingDays[m]}
                        onChange={(e) =>
                          setWorkingDays((p) => ({ ...p, [m]: Number(e.target.value) || 0 }))
                        }
                        aria-label={`Working days ${m}`}
                        className="h-7 w-12 rounded border border-emerald-200 bg-white px-1 text-center font-mono text-xs"
                      />
                    </td>
                  ))}
                  <td className="border-r border-slate-200 px-3 py-2 text-right font-mono">
                    {MONTHS.reduce((sum, m) => sum + (workingDays[m] ?? 0), 0)}
                  </td>
                  <td className="px-3 py-2 text-right font-mono">100%</td>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {visibleStudents.map((s) => {
                  const rec = drafts[s.id];
                  const stats = computeStudentAttendance(rec, workingDays);
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-3 py-2 whitespace-nowrap">
                        <span className="font-mono font-semibold text-slate-900">{s.rollNo}</span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span>{s.name}</span>
                        {classFilter === 'ALL' && (
                          <span className="ml-1.5 text-[10px] text-slate-400">({s.className})</span>
                        )}
                      </td>
                      {MONTHS.map((m) => (
                        <td key={m} className="border-r border-slate-200 px-1 py-1.5 text-center">
                          <input
                            type="number"
                            min={0}
                            max={workingDays[m]}
                            value={rec?.monthlyAttendance?.[m] ?? ''}
                            onChange={(e) => updateMonthlyAtt(s.id, m, e.target.value)}
                            aria-label={`${s.name} ${m} attendance`}
                            className="h-7 w-12 rounded border border-slate-200 bg-slate-50 px-1 text-center font-mono text-xs text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none"
                          />
                        </td>
                      ))}
                      <td className="border-r border-slate-200 px-3 py-2 text-right font-mono font-medium">
                        {stats.annualLabel}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-semibold text-emerald-800">
                        {stats.percentage.toFixed(1)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. Exam Attendance */}
      {tab === 'exam-attendance' && (
        <div
          className="print-sheet flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4"
          data-print-orientation="landscape"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {workspace.profile.schoolName} — {selectedExam} Exam Attendance (P / A) ·{' '}
                {classFilter === 'ALL' ? `All Students (${targetClass} Subjects)` : `Class ${classFilter}`}
              </h2>
              <p className="text-xs text-slate-500">
                DISE: {workspace.profile.diseCode} · Session: {workspace.profile.session} · Students: {visibleStudents.length}
              </p>
            </div>
            <div className="no-print flex items-center gap-2">
              <button
                type="button"
                onClick={markAllPresentForExam}
                className="inline-flex h-9 items-center rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Mark All Present (P)
              </button>
              <button
                type="button"
                disabled={saving || dirtyIds.size === 0}
                onClick={() => void handleSaveExamAttendance()}
                className="inline-flex h-9 items-center gap-2 rounded-md bg-emerald-800 px-4 text-xs font-medium text-white hover:bg-emerald-900 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                Save Exam Attendance
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2.5 font-medium">Roll / Student</th>
                  {effectiveWorkspace.mainSubjects.map((sub) => (
                    <th key={sub.id} className="px-2.5 py-2.5 text-center font-medium">
                      {sub.name}
                    </th>
                  ))}
                  <th className="px-3 py-2.5 text-right font-semibold">Final Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {visibleStudents.map((s) => {
                  const rec = drafts[s.id];
                  const stuWs = getEffectiveClassWorkspace(workspace, s.className || targetClass, s.stream);
                  const status = computeExamAttendanceStatus(rec, selectedExam, stuWs.mainSubjects);
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span className="font-mono font-semibold text-slate-900">{s.rollNo}</span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span>{s.name}</span>
                        {classFilter === 'ALL' && (
                          <span className="ml-1.5 text-[10px] text-slate-400">({s.className})</span>
                        )}
                      </td>
                      {effectiveWorkspace.mainSubjects.map((sub) => {
                        const val = rec?.examAttendance?.[selectedExam]?.[sub.id] ?? '';
                        return (
                          <td key={sub.id} className="px-2 py-1.5 text-center">
                            <select
                              value={val}
                              onChange={(e) =>
                                toggleExamAtt(s.id, sub.id, e.target.value as 'P' | 'A' | '')
                              }
                              aria-label={`${s.name} ${sub.name} attendance`}
                              className={`h-8 w-14 rounded border px-1.5 font-mono text-xs font-semibold ${
                                val === 'A'
                                  ? 'border-red-300 bg-red-50 text-red-700'
                                  : val === 'P'
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                    : 'border-slate-200 bg-slate-50 text-slate-600'
                              }`}
                            >
                              <option value="">—</option>
                              <option value="P">P</option>
                              <option value="A">A</option>
                            </select>
                          </td>
                        );
                      })}
                      <td className="px-3 py-2 text-right font-medium">
                        {status === 'Present' ? (
                          <span className="text-emerald-800">Present</span>
                        ) : status === 'Absent' ? (
                          <span className="text-red-700">Absent</span>
                        ) : (
                          <span className="text-slate-400">Pending</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 4. Admit Card (printable layout) */}
      {tab === 'admit-card' && (
        <div className="flex flex-col gap-4">
          <div className="no-print flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 text-xs">
            <label className="flex items-center gap-2">
              <span className="font-medium text-slate-700">Preview Student</span>
              <select
                value={selectedStudentId}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="h-9 rounded border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900"
              >
                <option value="ALL">All Visible Students ({visibleStudents.length})</option>
                {visibleStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.rollNo} — {s.name} ({s.className})
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="space-y-6">
            {(() => {
              const admitList =
                selectedStudentId === 'ALL'
                  ? visibleStudents
                  : selectedStudent
                    ? [selectedStudent]
                    : [];
              return admitList.map((stu, stuIdx) => {
                const stuWs = getEffectiveClassWorkspace(workspace, stu.className || targetClass, stu.stream);
                return (
                  <div
                    key={stu.id}
                    data-print-orientation="portrait"
                    className={`print-sheet rounded-lg border border-slate-300 bg-white p-6 text-slate-900 ${
                      stuIdx < admitList.length - 1 ? 'print-break-after' : ''
                    }`}
                  >
                  <div className="border-b border-slate-300 pb-3 text-center">
                    <div
                      className={`relative ${
                        isValidSchoolLogoUrl(workspace.profile.logoUrl)
                          ? 'px-14 min-h-[46px] flex flex-col justify-center'
                          : ''
                      }`}
                    >
                      {isValidSchoolLogoUrl(workspace.profile.logoUrl) && (
                        <img
                          src={workspace.profile.logoUrl}
                          alt={`${workspace.profile.schoolName} logo`}
                          referrerPolicy="no-referrer"
                          className="absolute left-0 top-1/2 h-11 w-11 -translate-y-1/2 object-contain"
                        />
                      )}
                      <h2 className="text-lg font-bold uppercase tracking-wide">
                        {workspace.profile.schoolName}
                      </h2>
                      <p className="text-xs text-slate-600">
                        DISE Code: {workspace.profile.diseCode} · Medium: {stu.medium || workspace.profile.medium} · Class:{' '}
                        {stu.className}
                        {stu.stream ? ` (${stu.stream})` : ''}
                      </p>
                      <p className="mt-1 text-sm font-semibold uppercase">
                        Admit Card — {selectedExam} Examination {workspace.profile.session}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-x-8 gap-y-1.5 text-xs sm:grid-cols-3">
                    <div>
                      <span className="text-slate-500">Roll Number: </span>
                      <span className="font-mono font-bold">{stu.rollNo}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Scholar No.: </span>
                      <span className="font-mono">{stu.scholarNo || '—'}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Class & Sec: </span>
                      <span className="font-medium">
                        {stu.className} {stu.section}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Name Of Student: </span>
                      <span className="font-semibold">{stu.name}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Father's Name: </span>
                      <span>{stu.fatherName || '—'}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Mother's Name: </span>
                      <span>{stu.motherName || '—'}</span>
                    </div>
                  </div>

                  <table className="mt-4 w-full border-collapse border border-slate-300 text-left text-xs">
                    <thead className="bg-slate-100">
                      <tr>
                        <th className="border border-slate-300 px-2.5 py-1.5">S.No.</th>
                        <th className="border border-slate-300 px-2.5 py-1.5">Exam Date</th>
                        <th className="border border-slate-300 px-2.5 py-1.5">Day</th>
                        <th className="border border-slate-300 px-2.5 py-1.5">Subject</th>
                        <th className="border border-slate-300 px-2.5 py-1.5">Time</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(stuWs.dateSheet[selectedExam] ?? [])
                        .filter((p) => p.subject.trim() !== '')
                        .map((p, i) => (
                          <tr key={p.paperNo}>
                            <td className="border border-slate-300 px-2.5 py-1 font-mono">{i + 1}</td>
                            <td className="border border-slate-300 px-2.5 py-1 font-mono">
                              {p.date || 'TBA'}
                            </td>
                            <td className="border border-slate-300 px-2.5 py-1">
                              {getDayOfWeek(p.date) || '—'}
                            </td>
                            <td className="border border-slate-300 px-2.5 py-1 font-medium">
                              {p.subject}
                            </td>
                            <td className="border border-slate-300 px-2.5 py-1 font-mono">
                              {p.time || '—'}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>

                  <div className="mt-8 flex items-end justify-between text-xs text-slate-700">
                    <span>Student Signature</span>
                    <span>Exam In-Charge ({workspace.profile.examInCharge || 'Seal'})</span>
                    <span>Head Of School ({workspace.profile.headOfSchool || 'Principal'})</span>
                  </div>
                </div>
              );
            });
            })()}
          </div>
        </div>
      )}

      {/* 5. Signature Sheet / Marks Slip / PTM Format / Distribution List */}
      {(tab === 'signature-sheet' ||
        tab === 'marks-slip' ||
        tab === 'ptm-format' ||
        tab === 'distribution') && (
        <div
          className="print-sheet rounded-lg border border-slate-200 bg-white p-6"
          data-print-orientation="portrait"
        >
          {tab === 'marks-slip' && (
            <div className="no-print mb-4 flex items-center gap-3 text-xs">
              <label className="flex items-center gap-2">
                <span className="font-medium text-slate-700">Subject</span>
                <select
                  value={selectedSubjectId}
                  onChange={(e) => setSelectedSubjectId(e.target.value)}
                  className="h-8 rounded border border-slate-200 bg-slate-50 px-2.5 text-xs"
                >
                  {effectiveWorkspace.mainSubjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          <div className="border-b border-slate-300 pb-3 text-center">
            <div
              className={`relative ${
                isValidSchoolLogoUrl(workspace.profile.logoUrl)
                  ? 'px-14 min-h-[44px] flex flex-col justify-center'
                  : ''
              }`}
            >
              {isValidSchoolLogoUrl(workspace.profile.logoUrl) && (
                <img
                  src={workspace.profile.logoUrl}
                  alt={`${workspace.profile.schoolName} logo`}
                  referrerPolicy="no-referrer"
                  className="absolute left-0 top-1/2 h-11 w-11 -translate-y-1/2 object-contain"
                />
              )}
              <h2 className="text-base font-bold uppercase text-slate-900">
                {workspace.profile.schoolName}
              </h2>
              <p className="text-xs text-slate-600">
                DISE Code: {workspace.profile.diseCode} ·{' '}
                {classFilter === 'ALL'
                  ? 'All Classes'
                  : `Class: ${classFilter}${targetStream ? ` (${targetStream})` : ''}`}{' '}
                · Session: {workspace.profile.session}
              </p>
              <p className="mt-1 text-sm font-semibold uppercase text-slate-900">
                {tab === 'signature-sheet' &&
                  `Students Signature Sheet — ${selectedExam} Examination ${workspace.profile.session}`}
                {tab === 'marks-slip' &&
                  `Marks Slip — ${selectedExam} Examination · Subject: ${activeSubject?.name ?? ''}`}
                {tab === 'ptm-format' &&
                  `PTM Parents Feedback Format — ${selectedExam} Examination ${workspace.profile.session}`}
                {tab === 'distribution' &&
                  `Marksheet Distribution Students List (${workspace.profile.session})`}
              </p>
            </div>
          </div>

          <table className="mt-4 w-full border-collapse border border-slate-300 text-left text-xs">
            <thead className="bg-slate-100 text-slate-800">
              <tr>
                <th className="border border-slate-300 px-2.5 py-2">S.No.</th>
                <th className="border border-slate-300 px-2.5 py-2">Roll No.</th>
                <th className="border border-slate-300 px-2.5 py-2">Class</th>
                <th className="border border-slate-300 px-2.5 py-2">Name Of Student</th>
                {tab !== 'marks-slip' && (
                  <th className="border border-slate-300 px-2.5 py-2">Father's Name</th>
                )}
                {tab === 'signature-sheet' && (
                  <>
                    <th className="border border-slate-300 px-2.5 py-2">Answer Sheet No.</th>
                    <th className="border border-slate-300 px-2.5 py-2">Student Signature</th>
                  </>
                )}
                {tab === 'marks-slip' && (
                  <>
                    <th className="border border-slate-300 px-2.5 py-2 text-right">Written</th>
                    <th className="border border-slate-300 px-2.5 py-2 text-right">
                      {selectedExam === 'Annual' ? 'Project' : 'Oral'}
                    </th>
                    <th className="border border-slate-300 px-2.5 py-2 text-right">Total</th>
                  </>
                )}
                {tab === 'ptm-format' && (
                  <>
                    <th className="border border-slate-300 px-2.5 py-2">Parents Feedback</th>
                    <th className="border border-slate-300 px-2.5 py-2">Parent Signature</th>
                  </>
                )}
                {tab === 'distribution' && (
                  <>
                    <th className="border border-slate-300 px-2.5 py-2">Date</th>
                    <th className="border border-slate-300 px-2.5 py-2">Parent Signature</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {visibleStudents.map((s, idx) => {
                const entry = marksMap[s.id]?.examMain?.[selectedExam]?.[activeSubject?.id ?? ''];
                const w = entry?.written ?? '';
                const o = entry?.oral ?? '';
                const tot =
                  typeof entry?.written === 'number' || typeof entry?.oral === 'number'
                    ? (entry?.written ?? 0) + (entry?.oral ?? 0)
                    : '';

                return (
                  <tr key={s.id}>
                    <td className="border border-slate-300 px-2.5 py-2 font-mono">{idx + 1}</td>
                    <td className="border border-slate-300 px-2.5 py-2 font-mono font-semibold">
                      {s.rollNo}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-2 text-slate-600">
                      {s.className}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-2 font-medium">{s.name}</td>
                    {tab !== 'marks-slip' && (
                      <td className="border border-slate-300 px-2.5 py-2">{s.fatherName}</td>
                    )}
                    {tab === 'signature-sheet' && (
                      <>
                        <td className="border border-slate-300 px-2.5 py-2" />
                        <td className="border border-slate-300 px-2.5 py-2" />
                      </>
                    )}
                    {tab === 'marks-slip' && (
                      <>
                        <td className="border border-slate-300 px-2.5 py-2 text-right font-mono">
                          {w}
                        </td>
                        <td className="border border-slate-300 px-2.5 py-2 text-right font-mono">
                          {o}
                        </td>
                        <td className="border border-slate-300 px-2.5 py-2 text-right font-mono font-semibold">
                          {tot}
                        </td>
                      </>
                    )}
                    {tab === 'ptm-format' && (
                      <>
                        <td className="border border-slate-300 px-2.5 py-2 w-56" />
                        <td className="border border-slate-300 px-2.5 py-2 w-36" />
                      </>
                    )}
                    {tab === 'distribution' && (
                      <>
                        <td className="border border-slate-300 px-2.5 py-2 w-28" />
                        <td className="border border-slate-300 px-2.5 py-2 w-40" />
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div className="mt-10 flex items-center justify-between text-xs text-slate-700">
            <span>Class Teacher / Exam In-Charge</span>
            <span>Head Of School</span>
          </div>
        </div>
      )}
    </div>
  );
}
