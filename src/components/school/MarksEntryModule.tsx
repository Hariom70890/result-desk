import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Check, Download, Printer, Save, Upload } from 'lucide-react';
import {
  MONTHS,
  SCHOOL_CLASSES,
  SENIOR_STREAMS,
  TERM_EXAMS,
  type CoScholasticGrade,
  type ExamName,
  type MonthName,
  type SchoolWorkspace,
  type StudentMarksRecord,
  type StudentRecord,
} from '../../types/school';
import {
  filterStudentsByClassAndStream,
  getEffectiveClassWorkspace,
  isSeniorSecondaryClass,
  normalizeStreamLabel,
} from '../../utils/classPresets';
import { exportMarksToExcel, parseMarksFromExcelBuffer } from '../../utils/excelHelper';
import { triggerPrint } from '../../utils/printHelper';
import { createEmptyMarksRecord, getExamMaxForMain } from '../../utils/resultEngine';

interface MarksEntryModuleProps {
  uid: string;
  workspace: SchoolWorkspace;
  students: StudentRecord[];
  marksMap: Record<string, StudentMarksRecord>;
  activeClass: string;
  activeStream: string;
  onSelectClassStream: (className: string, stream?: string) => void;
  onSaveMarksBatch: (
    updates: Array<{
      studentId: string;
      record: StudentMarksRecord;
      field:
        | 'monthlyMain'
        | 'monthlyAdditional'
        | 'examMain'
        | 'examAdditional'
        | 'coScholastic';
    }>,
  ) => Promise<void>;
}

type EntryMode = 'main-exam' | 'main-monthly' | 'add-exam' | 'add-monthly' | 'co-scholastic';

const GRADE_OPTIONS: CoScholasticGrade[] = ['', 'A+', 'A', 'B+', 'B', 'C+', 'C', 'D', 'E'];

export function MarksEntryModule({
  uid,
  workspace,
  students,
  marksMap,
  activeClass,
  activeStream,
  onSelectClassStream,
  onSaveMarksBatch,
}: MarksEntryModuleProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [mode, setMode] = useState<EntryMode>('main-exam');
  const [selectedExam, setSelectedExam] = useState<ExamName>('Annual');
  const [selectedMonth, setSelectedMonth] = useState<MonthName>('August');
  const [drafts, setDrafts] = useState<Record<string, StudentMarksRecord>>({});
  const [dirtyIds, setDirtyIds] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);

  const effectiveWorkspace = useMemo(
    () => getEffectiveClassWorkspace(workspace, activeClass, activeStream),
    [workspace, activeClass, activeStream],
  );

  const classStudents = useMemo(
    () => filterStudentsByClassAndStream(students, activeClass, activeStream),
    [students, activeClass, activeStream],
  );

  const availableClassChips = useMemo(() => {
    const map = new Map<string, { className: string; stream: string; count: number }>();
    for (const s of students) {
      const cls = s.className || '6th';
      const st = isSeniorSecondaryClass(cls) ? normalizeStreamLabel(cls, s.stream) : '';
      const key = `${cls}__${st}`;
      const cur = map.get(key);
      if (cur) cur.count += 1;
      else map.set(key, { className: cls, stream: st, count: 1 });
    }
    return Array.from(map.values());
  }, [students]);

  useEffect(() => {
    const initial: Record<string, StudentMarksRecord> = {};
    for (const s of classStudents) {
      initial[s.id] = marksMap[s.id]
        ? structuredClone(marksMap[s.id])
        : createEmptyMarksRecord(uid, s.id);
    }
    setDrafts(initial);
    setDirtyIds(new Set());
  }, [classStudents, marksMap, uid]);

  const markDirty = (studentId: string) => {
    setDirtyIds((prev) => {
      const next = new Set(prev);
      next.add(studentId);
      return next;
    });
  };

  const handleExamScoreChange = (
    studentId: string,
    isAdditional: boolean,
    subjectId: string,
    part: 'written' | 'oral',
    rawVal: string,
  ) => {
    const num = rawVal.trim() === '' ? null : Number(rawVal);
    if (num !== null && Number.isNaN(num)) return;

    setDrafts((prev) => {
      const current = prev[studentId] ?? createEmptyMarksRecord(uid, studentId);
      const targetKey = isAdditional ? 'examAdditional' : 'examMain';
      const examBucket = { ...(current[targetKey][selectedExam] ?? {}) };
      const existingEntry = examBucket[subjectId] ?? { written: null, oral: null };
      examBucket[subjectId] = { ...existingEntry, [part]: num };

      return {
        ...prev,
        [studentId]: {
          ...current,
          [targetKey]: {
            ...current[targetKey],
            [selectedExam]: examBucket,
          },
        },
      };
    });
    markDirty(studentId);
  };

  const handleMonthlyScoreChange = (
    studentId: string,
    isAdditional: boolean,
    subjectId: string,
    rawVal: string,
  ) => {
    const num = rawVal.trim() === '' ? null : Number(rawVal);
    if (num !== null && Number.isNaN(num)) return;

    setDrafts((prev) => {
      const current = prev[studentId] ?? createEmptyMarksRecord(uid, studentId);
      const targetKey = isAdditional ? 'monthlyAdditional' : 'monthlyMain';
      const monthBucket = { ...(current[targetKey][selectedMonth] ?? {}) };
      monthBucket[subjectId] = num;

      return {
        ...prev,
        [studentId]: {
          ...current,
          [targetKey]: {
            ...current[targetKey],
            [selectedMonth]: monthBucket,
          },
        },
      };
    });
    markDirty(studentId);
  };

  const handleCoScholasticChange = (
    studentId: string,
    areaId: string,
    grade: CoScholasticGrade,
  ) => {
    setDrafts((prev) => {
      const current = prev[studentId] ?? createEmptyMarksRecord(uid, studentId);
      const examBucket = { ...(current.coScholastic[selectedExam] ?? {}) };
      examBucket[areaId] = grade;
      return {
        ...prev,
        [studentId]: {
          ...current,
          coScholastic: {
            ...current.coScholastic,
            [selectedExam]: examBucket,
          },
        },
      };
    });
    markDirty(studentId);
  };

  const handleSave = async () => {
    if (dirtyIds.size === 0) return;
    setSaving(true);
    setSavedNotice(null);

    const field:
      | 'monthlyMain'
      | 'monthlyAdditional'
      | 'examMain'
      | 'examAdditional'
      | 'coScholastic' =
      mode === 'main-monthly'
        ? 'monthlyMain'
        : mode === 'add-monthly'
          ? 'monthlyAdditional'
          : mode === 'main-exam'
            ? 'examMain'
            : mode === 'add-exam'
              ? 'examAdditional'
              : 'coScholastic';

    const updates = Array.from(dirtyIds)
      .filter((id) => Boolean(drafts[id]))
      .map((studentId) => ({
        studentId,
        record: drafts[studentId],
        field,
      }));

    try {
      await onSaveMarksBatch(updates);
      setDirtyIds(new Set());
      setSavedNotice(`Saved ${updates.length} student record${updates.length > 1 ? 's' : ''}`);
      window.setTimeout(() => setSavedNotice(null), 2500);
    } finally {
      setSaving(false);
    }
  };

  const handleExportMarks = () => {
    setErrorNotice(null);
    const filename = exportMarksToExcel(
      effectiveWorkspace,
      classStudents,
      drafts,
      mode,
      selectedExam,
      selectedMonth,
    );
    setSavedNotice(`Exported ${filename}`);
    window.setTimeout(() => setSavedNotice(null), 3000);
  };

  const handleImportMarks = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setSaving(true);
    setErrorNotice(null);
    setSavedNotice(null);
    try {
      const buffer = await file.arrayBuffer();
      const updates = parseMarksFromExcelBuffer(
        buffer,
        effectiveWorkspace,
        classStudents,
        drafts,
        uid,
        mode,
        selectedExam,
        selectedMonth,
      );

      if (updates.length === 0) {
        setErrorNotice(
          'No matching Roll Numbers or subject columns found. Click Export Marks first to get the exact sheet format.',
        );
        return;
      }

      setDrafts((prev) => {
        const next = { ...prev };
        for (const u of updates) {
          next[u.studentId] = u.record;
        }
        return next;
      });
      await onSaveMarksBatch(updates);
      setDirtyIds(new Set());
      setSavedNotice(`Imported & saved marks for ${updates.length} students`);
      window.setTimeout(() => setSavedNotice(null), 3500);
    } catch (err) {
      setErrorNotice(err instanceof Error ? err.message : 'Unable to import marks file.');
    } finally {
      setSaving(false);
    }
  };

  const examMax = getExamMaxForMain(effectiveWorkspace.marksSetting, selectedExam);
  const activeSubjects =
    mode === 'add-exam' || mode === 'add-monthly'
      ? effectiveWorkspace.additionalSubjects.filter((s) => s.name.trim() !== '')
      : effectiveWorkspace.mainSubjects;

  const isMonthly = mode === 'main-monthly' || mode === 'add-monthly';
  const maxAllowedWritten = isMonthly
    ? mode === 'add-monthly'
      ? effectiveWorkspace.marksSetting.additionalMonthlyMax
      : effectiveWorkspace.marksSetting.monthlyMax
    : mode === 'add-exam'
      ? effectiveWorkspace.marksSetting.additionalExamMax
      : examMax.written;
  const maxAllowedOral = mode === 'add-exam' ? 0 : examMax.oral;

  return (
    <div className="flex flex-col gap-5">
      <input
        ref={fileRef}
        type="file"
        accept=".xlsx,.xlsm,.xls,.xlsb,.csv"
        onChange={handleImportMarks}
        className="sr-only"
      />

      <div className="no-print flex flex-col gap-3 border-b border-slate-200 pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Marks & Co-Scholastic Entry</h1>
          <p className="mt-0.5 text-xs text-slate-600">
            Class {activeClass}
            {isSeniorSecondaryClass(activeClass) && activeStream ? ` (${activeStream})` : ''} · Enter marks for monthly tests, term examinations, additional subjects, and co-scholastic grades.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {savedNotice && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800">
              <Check className="h-3.5 w-3.5" />
              {savedNotice}
            </span>
          )}
          <button
            type="button"
            disabled={classStudents.length === 0}
            onClick={() =>
              triggerPrint(`${effectiveWorkspace.profile.schoolName}_${activeClass}_Marks_Register`)
            }
            className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Printer className="h-3.5 w-3.5" />
            Print / Save PDF
          </button>
          <button
            type="button"
            disabled={classStudents.length === 0}
            onClick={handleExportMarks}
            className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export Marks
          </button>
          <button
            type="button"
            disabled={saving || classStudents.length === 0}
            onClick={() => fileRef.current?.click()}
            className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5" />
            Import Marks
          </button>
          <button
            type="button"
            disabled={saving || dirtyIds.size === 0}
            onClick={() => void handleSave()}
            className="inline-flex h-10 items-center gap-2 rounded-md bg-emerald-800 px-4 text-xs font-medium text-white hover:bg-emerald-900 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Save className="h-3.5 w-3.5" />
            {saving
              ? 'Saving...'
              : dirtyIds.size > 0
                ? `Save Changes (${dirtyIds.size})`
                : 'All Saved'}
          </button>
        </div>
      </div>

      {errorNotice && (
        <div role="alert" className="no-print rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
          {errorNotice}
        </div>
      )}

      {/* Mode + Class & Stream + Period Controls */}
      <div className="no-print flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex max-w-full flex-nowrap overflow-x-auto sm:flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
          {(
            [
              { id: 'main-exam', label: 'Main · Term Exams' },
              { id: 'main-monthly', label: 'Main · Monthly' },
              { id: 'add-exam', label: 'Additional · Term' },
              { id: 'add-monthly', label: 'Additional · Monthly' },
              { id: 'co-scholastic', label: 'Co-Scholastic' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setMode(item.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                mode === item.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="flex items-center gap-1.5">
            <span className="font-medium text-slate-600">Class</span>
            <select
              value={activeClass}
              onChange={(e) => onSelectClassStream(e.target.value, activeStream)}
              aria-label="Select Class for Marks Entry"
              className="h-9 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-900"
            >
              {SCHOOL_CLASSES.map((cls) => (
                <option key={cls} value={cls}>
                  Class {cls}
                </option>
              ))}
            </select>
          </label>

          {isSeniorSecondaryClass(activeClass) && (
            <label className="flex items-center gap-1.5">
              <span className="font-medium text-slate-600">Stream</span>
              <select
                value={normalizeStreamLabel(activeClass, activeStream)}
                onChange={(e) => onSelectClassStream(activeClass, e.target.value)}
                aria-label="Select Stream for Marks Entry"
                className="h-9 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-emerald-900"
              >
                {SENIOR_STREAMS.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </label>
          )}

          {isMonthly ? (
            <label className="flex items-center gap-2">
              <span className="font-medium text-slate-600">Month</span>
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value as MonthName)}
                className="h-9 rounded-md border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-900"
              >
                {MONTHS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label className="flex items-center gap-2">
              <span className="font-medium text-slate-600">Exam</span>
              <select
                value={selectedExam}
                onChange={(e) => setSelectedExam(e.target.value as ExamName)}
                className="h-9 rounded-md border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-900"
              >
                {TERM_EXAMS.map((ex) => (
                  <option key={ex} value={ex}>
                    {ex}
                  </option>
                ))}
              </select>
            </label>
          )}

          {mode !== 'co-scholastic' && (
            <span className="font-mono text-slate-500 tabular-nums">
              Max: {maxAllowedWritten}
              {!isMonthly && maxAllowedOral > 0
                ? ` + ${maxAllowedOral} ${selectedExam === 'Annual' ? 'Project' : 'Oral'}`
                : ''}
            </span>
          )}
        </div>
      </div>

      {/* Entry Grid */}
      {classStudents.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white px-4 py-14 text-center text-xs text-slate-600">
          <p className="font-semibold text-slate-900">
            No students enrolled in Class {activeClass}
            {isSeniorSecondaryClass(activeClass) && activeStream ? ` (${activeStream})` : ''}.
          </p>
          <p className="mt-1 text-slate-500">
            {availableClassChips.length > 0
              ? 'Select a class below that has enrolled students, or add students in the Students tab.'
              : 'Add students in the Students tab before entering marks.'}
          </p>
          {availableClassChips.length > 0 && (
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {availableClassChips.map((chip) => (
                <button
                  key={`${chip.className}_${chip.stream}`}
                  type="button"
                  onClick={() => onSelectClassStream(chip.className, chip.stream)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-3 text-xs font-medium text-emerald-900 hover:bg-emerald-100"
                >
                  Class {chip.className}
                  {chip.stream ? ` · ${chip.stream}` : ''} ({chip.count})
                </button>
              ))}
            </div>
          )}
        </div>
      ) : mode === 'co-scholastic' ? (
        <div
          className="print-sheet overflow-hidden rounded-lg border border-slate-200 bg-white"
          data-print-orientation="landscape"
        >
          <div className="border-b border-slate-200 px-4 py-2.5">
            <h2 className="text-sm font-semibold text-slate-900">
              {effectiveWorkspace.profile.schoolName} — Co-Scholastic Grades · Class {activeClass}
              {isSeniorSecondaryClass(activeClass) && activeStream ? ` (${activeStream})` : ''} · {selectedExam}
            </h2>
            <p className="text-[11px] text-slate-500">
              DISE: {effectiveWorkspace.profile.diseCode} · Session: {effectiveWorkspace.profile.session} · Students: {classStudents.length}
            </p>
          </div>
          <div className="max-h-[calc(100vh-300px)] overflow-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="sticky left-0 z-20 border-r border-slate-200 bg-slate-50 px-3 py-2.5 font-medium">
                    Roll / Student
                  </th>
                  {effectiveWorkspace.coScholasticSubjects.map((cs) => (
                    <th key={cs.id} className="min-w-[120px] border-r border-slate-200 px-2.5 py-2.5 font-medium">
                      <div className="truncate">{cs.name}</div>
                      <div className="text-[10px] font-normal text-slate-400">{cs.category}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {classStudents.map((s) => {
                  const rec = drafts[s.id];
                  const examMap = rec?.coScholastic?.[selectedExam] ?? {};
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-3 py-2 whitespace-nowrap">
                        <span className="font-mono font-semibold text-slate-900">{s.rollNo}</span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span className="text-slate-800">{s.name}</span>
                      </td>
                      {effectiveWorkspace.coScholasticSubjects.map((cs) => (
                        <td key={cs.id} className="border-r border-slate-200 px-2 py-1.5">
                          <select
                            value={examMap[cs.id] ?? ''}
                            onChange={(e) =>
                              handleCoScholasticChange(s.id, cs.id, e.target.value as CoScholasticGrade)
                            }
                            aria-label={`${s.name} ${cs.name}`}
                            className="h-8 w-full rounded border border-slate-200 bg-slate-50 px-2 font-mono text-xs text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none"
                          >
                            {GRADE_OPTIONS.map((g) => (
                              <option key={g} value={g}>
                                {g || '—'}
                              </option>
                            ))}
                          </select>
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div
          className="print-sheet overflow-hidden rounded-lg border border-slate-200 bg-white"
          data-print-orientation="landscape"
        >
          <div className="border-b border-slate-200 px-4 py-2.5">
            <h2 className="text-sm font-semibold text-slate-900">
              {effectiveWorkspace.profile.schoolName} — Marks Register · Class {activeClass}
              {isSeniorSecondaryClass(activeClass) && activeStream ? ` (${activeStream})` : ''} ·{' '}
              {isMonthly ? `${selectedMonth} Monthly` : `${selectedExam} Exam`}
            </h2>
            <p className="text-[11px] text-slate-500">
              DISE: {effectiveWorkspace.profile.diseCode} · Session: {effectiveWorkspace.profile.session} · Max: {maxAllowedWritten}
              {!isMonthly && maxAllowedOral > 0
                ? ` + ${maxAllowedOral} ${selectedExam === 'Annual' ? 'Project' : 'Oral'}`
                : ''}{' '}
              · Students: {classStudents.length}
            </p>
          </div>
          <div className="max-h-[calc(100vh-300px)] overflow-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="sticky left-0 z-20 border-r border-slate-200 bg-slate-50 px-3 py-2.5 font-medium">
                    Roll / Student
                  </th>
                  {activeSubjects.map((sub) => (
                    <th
                      key={sub.id}
                      colSpan={!isMonthly && maxAllowedOral > 0 ? 2 : 1}
                      className="border-r border-slate-200 px-3 py-2 text-center font-semibold text-slate-800"
                    >
                      {sub.name}
                    </th>
                  ))}
                  <th className="px-3 py-2.5 text-right font-semibold text-slate-900">Row Total</th>
                </tr>
                {!isMonthly && maxAllowedOral > 0 && (
                  <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] text-slate-500">
                    <th className="sticky left-0 z-20 border-r border-slate-200 bg-slate-50 px-3 py-1" />
                    {activeSubjects.map((sub) => (
                      <SubHeaders
                        key={sub.id}
                        oralLabel={selectedExam === 'Annual' ? 'Project' : 'Oral'}
                      />
                    ))}
                    <th className="px-3 py-1 text-right font-mono">
                      /{activeSubjects.length * (maxAllowedWritten + maxAllowedOral)}
                    </th>
                  </tr>
                )}
              </thead>
              <tbody className="divide-y divide-slate-200 tabular-nums">
                {classStudents.map((s) => {
                  const rec = drafts[s.id];
                  const isAdd = mode === 'add-exam' || mode === 'add-monthly';
                  let rowTotal = 0;

                  return (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-3 py-2 whitespace-nowrap">
                        <span className="font-mono font-semibold text-slate-900">{s.rollNo}</span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span className="text-slate-800">{s.name}</span>
                      </td>

                      {activeSubjects.map((sub) => {
                        if (isMonthly) {
                          const val = isAdd
                            ? rec?.monthlyAdditional?.[selectedMonth]?.[sub.id]
                            : rec?.monthlyMain?.[selectedMonth]?.[sub.id];
                          if (typeof val === 'number') rowTotal += val;
                          const overMax = typeof val === 'number' && val > maxAllowedWritten;

                          return (
                            <td key={sub.id} className="border-r border-slate-200 px-2 py-1.5">
                              <input
                                type="number"
                                min={0}
                                max={maxAllowedWritten}
                                step="any"
                                value={val ?? ''}
                                onChange={(e) =>
                                  handleMonthlyScoreChange(s.id, isAdd, sub.id, e.target.value)
                                }
                                aria-label={`${s.name} ${sub.name}`}
                                className={`h-8 w-20 rounded border px-2 text-right font-mono text-xs focus:outline-none ${
                                  overMax
                                    ? 'border-red-500 bg-red-50 text-red-800'
                                    : 'border-slate-200 bg-slate-50 text-slate-900 focus:border-emerald-700 focus:bg-white'
                                }`}
                              />
                            </td>
                          );
                        }

                        const entry = isAdd
                          ? rec?.examAdditional?.[selectedExam]?.[sub.id]
                          : rec?.examMain?.[selectedExam]?.[sub.id];
                        const w = entry?.written ?? null;
                        const o = entry?.oral ?? null;
                        if (typeof w === 'number') rowTotal += w;
                        if (typeof o === 'number') rowTotal += o;

                        const wOver = typeof w === 'number' && w > maxAllowedWritten;
                        const oOver = typeof o === 'number' && o > maxAllowedOral;

                        return (
                          <ExamCells
                            key={sub.id}
                            written={w}
                            oral={o}
                            showOral={maxAllowedOral > 0}
                            wOver={wOver}
                            oOver={oOver}
                            onWritten={(val) =>
                              handleExamScoreChange(s.id, isAdd, sub.id, 'written', val)
                            }
                            onOral={(val) =>
                              handleExamScoreChange(s.id, isAdd, sub.id, 'oral', val)
                            }
                            labelPrefix={`${s.name} ${sub.name}`}
                          />
                        );
                      })}

                      <td className="px-3 py-2 text-right font-mono font-semibold text-slate-900">
                        {rowTotal}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function SubHeaders({ oralLabel }: { oralLabel: string }) {
  return (
    <>
      <th className="border-r border-slate-200 px-2 py-1 text-center font-normal">Written</th>
      <th className="border-r border-slate-200 px-2 py-1 text-center font-normal">{oralLabel}</th>
    </>
  );
}

function ExamCells({
  written,
  oral,
  showOral,
  wOver,
  oOver,
  onWritten,
  onOral,
  labelPrefix,
}: {
  written: number | null;
  oral: number | null;
  showOral: boolean;
  wOver: boolean;
  oOver: boolean;
  onWritten: (v: string) => void;
  onOral: (v: string) => void;
  labelPrefix: string;
}) {
  return (
    <>
      <td className="border-r border-slate-200 px-1.5 py-1.5">
        <input
          type="number"
          min={0}
          step="any"
          value={written ?? ''}
          onChange={(e) => onWritten(e.target.value)}
          aria-label={`${labelPrefix} Written`}
          className={`h-8 w-16 rounded border px-1.5 text-right font-mono text-xs focus:outline-none ${
            wOver
              ? 'border-red-500 bg-red-50 text-red-800'
              : 'border-slate-200 bg-slate-50 text-slate-900 focus:border-emerald-700 focus:bg-white'
          }`}
        />
      </td>
      {showOral && (
        <td className="border-r border-slate-200 px-1.5 py-1.5">
          <input
            type="number"
            min={0}
            step="any"
            value={oral ?? ''}
            onChange={(e) => onOral(e.target.value)}
            aria-label={`${labelPrefix} Oral`}
            className={`h-8 w-16 rounded border px-1.5 text-right font-mono text-xs focus:outline-none ${
              oOver
                ? 'border-red-500 bg-red-50 text-red-800'
                : 'border-slate-200 bg-slate-50 text-slate-900 focus:border-emerald-700 focus:bg-white'
            }`}
          />
        </td>
      )}
    </>
  );
}
