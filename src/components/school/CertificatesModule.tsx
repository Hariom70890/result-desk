import { useEffect, useMemo, useState } from 'react';
import { Check, FileDown, Plus, Printer, Trash2 } from 'lucide-react';
import {
  MONTHS,
  SCHOOL_CLASSES,
  SENIOR_STREAMS,
  TERM_EXAMS,
  type CertificateRecord,
  type ExamName,
  type MonthName,
  type SchoolWorkspace,
  type StudentMarksRecord,
  type StudentRecord,
} from '../../types/school';
import {
  filterStudentsByClassAndStream,
  getClassConfigKey,
  getEffectiveClassWorkspace,
  isSeniorSecondaryClass,
  normalizeClassLabel,
  normalizeStreamLabel,
} from '../../utils/classPresets';
import { downloadPrintableHtml, triggerPrint } from '../../utils/printHelper';
import {
  computeAnnualWeightageResults,
  computeGrade,
  computeMonthlyResults,
  computeStudentAttendance,
  computeTermExamResults,
  getExamMaxForMain,
  GRADE_SCHEDULE,
  type ComputedStudentResult,
} from '../../utils/resultEngine';
import { ProgressCardA4 } from './ProgressCardA4';
import { isValidSchoolLogoUrl } from './SchoolLogoUploader';

interface CertificatesModuleProps {
  uid: string;
  workspace: SchoolWorkspace;
  students: StudentRecord[];
  marksMap: Record<string, StudentMarksRecord>;
  certificates: CertificateRecord[];
  activeClass: string;
  activeStream: string;
  onSelectClassStream?: (className: string, stream?: string) => void;
  onSaveCertificate: (
    cert: Omit<CertificateRecord, 'createdAt' | 'updatedAt'>,
    isNew: boolean,
  ) => Promise<void>;
  onDeleteCertificate: (certId: string) => Promise<void>;
}

type CertTab =
  | 'rsk-marksheet'
  | 'marksheet-1'
  | 'marksheet-2'
  | 'marksheet-3'
  | 'exam-report'
  | 'monthly-report'
  | 'tc-form'
  | 'tc-print'
  | 'cc-print';

export function CertificatesModule({
  uid,
  workspace,
  students,
  marksMap,
  certificates,
  activeClass,
  activeStream,
  onSelectClassStream,
  onSaveCertificate,
  onDeleteCertificate,
}: CertificatesModuleProps) {
  const [tab, setTab] = useState<CertTab>('rsk-marksheet');
  const [classFilter, setClassFilter] = useState<string>('ALL');
  const [streamFilter, setStreamFilter] = useState<string>('ALL');
  const [selectedStudentId, setSelectedStudentId] = useState<string>(students[0]?.id ?? '');
  const [lastSingleStudentId, setLastSingleStudentId] = useState<string>(students[0]?.id ?? '');
  const [pendingPrintTitle, setPendingPrintTitle] = useState<string | null>(null);
  const [selectedExam, setSelectedExam] = useState<ExamName>('Quarterly');
  const [selectedMonth, setSelectedMonth] = useState<MonthName>('August');
  const [selectedCertId, setSelectedCertId] = useState<string>(certificates[0]?.id ?? '');

  // TC Generate Form state
  const [tcStudentId, setTcStudentId] = useState<string>(students[0]?.id ?? '');
  const [tcNo, setTcNo] = useState('');
  const [tcIssueDate, setTcIssueDate] = useState(new Date().toISOString().slice(0, 10));
  const [lastClassPassedDate, setLastClassPassedDate] = useState('');
  const [lastPassedClass, setLastPassedClass] = useState('5th');
  const [behaviour, setBehaviour] = useState('Good');
  const [savingTc, setSavingTc] = useState(false);
  const [tcNotice, setTcNotice] = useState<string | null>(null);

  const visibleStudents = useMemo(
    () => filterStudentsByClassAndStream(students, classFilter, streamFilter),
    [students, classFilter, streamFilter],
  );

  useEffect(() => {
    if (
      selectedStudentId !== 'ALL' &&
      visibleStudents.length > 0 &&
      !visibleStudents.some((s) => s.id === selectedStudentId)
    ) {
      setSelectedStudentId(visibleStudents[0].id);
      setLastSingleStudentId(visibleStudents[0].id);
    }
    if (visibleStudents.length > 0 && !visibleStudents.some((s) => s.id === tcStudentId)) {
      setTcStudentId(visibleStudents[0].id);
    }
  }, [visibleStudents, selectedStudentId, tcStudentId]);

  useEffect(() => {
    if (certificates.length > 0 && !certificates.some((c) => c.id === selectedCertId)) {
      setSelectedCertId(certificates[0].id);
    }
  }, [certificates, selectedCertId]);

  useEffect(() => {
    if (!pendingPrintTitle) return;
    const titleToPrint = pendingPrintTitle;
    const rafId = window.requestAnimationFrame(() => {
      triggerPrint(titleToPrint);
      setPendingPrintTitle(null);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [pendingPrintTitle]);

  const computedByStudent = useMemo(() => {
    const wsById = new Map<string, SchoolWorkspace>();
    const annualById = new Map<string, ComputedStudentResult>();
    const qById = new Map<string, ComputedStudentResult>();
    const hyById = new Map<string, ComputedStudentResult>();
    const annExamById = new Map<string, ComputedStudentResult>();
    const selExamById = new Map<string, ComputedStudentResult>();
    const monthlyById = new Map<string, ComputedStudentResult>();

    const groups = new Map<string, { cls: string; stream: string; list: StudentRecord[] }>();
    for (const s of students) {
      const cls = normalizeClassLabel(s.className || activeClass);
      const st = normalizeStreamLabel(cls, s.stream);
      const key = getClassConfigKey(cls, st);
      const bucket = groups.get(key);
      if (bucket) bucket.list.push(s);
      else groups.set(key, { cls, stream: st, list: [s] });
    }

    for (const group of groups.values()) {
      const effWs = getEffectiveClassWorkspace(workspace, group.cls, group.stream);
      for (const s of group.list) wsById.set(s.id, effWs);

      for (const r of computeAnnualWeightageResults(group.list, marksMap, effWs)) {
        annualById.set(r.student.id, r);
      }
      for (const r of computeTermExamResults(group.list, marksMap, effWs, 'Quarterly')) {
        qById.set(r.student.id, r);
      }
      for (const r of computeTermExamResults(group.list, marksMap, effWs, 'Half Yearly')) {
        hyById.set(r.student.id, r);
      }
      for (const r of computeTermExamResults(group.list, marksMap, effWs, 'Annual')) {
        annExamById.set(r.student.id, r);
      }
      for (const r of computeTermExamResults(group.list, marksMap, effWs, selectedExam)) {
        selExamById.set(r.student.id, r);
      }
      for (const r of computeMonthlyResults(group.list, marksMap, effWs, selectedMonth)) {
        monthlyById.set(r.student.id, r);
      }
    }

    return {
      wsById,
      annualById,
      qById,
      hyById,
      annExamById,
      selExamById,
      monthlyById,
    };
  }, [students, marksMap, workspace, activeClass, selectedExam, selectedMonth]);

  const activeStudentsForPrint = useMemo(() => {
    if (selectedStudentId === 'ALL') return visibleStudents;
    const found = visibleStudents.find((s) => s.id === selectedStudentId);
    return found ? [found] : [];
  }, [visibleStudents, selectedStudentId]);

  const tcPreviewStudent = students.find((s) => s.id === tcStudentId);
  const tcPreviewAnnual = tcPreviewStudent
    ? computedByStudent.annualById.get(tcPreviewStudent.id)
    : undefined;
  const tcPreviewAttendance = tcPreviewStudent
    ? computeStudentAttendance(marksMap[tcPreviewStudent.id], workspace.workingDays).annualLabel
    : '0/0';

  const handleGenerateTc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tcPreviewStudent) return;
    setSavingTc(true);
    setTcNotice(null);
    const certId = `tc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const payload: Omit<CertificateRecord, 'createdAt' | 'updatedAt'> = {
      id: certId,
      ownerId: uid,
      studentId: tcPreviewStudent.id,
      rollNo: tcPreviewStudent.rollNo,
      scholarNo: tcPreviewStudent.scholarNo,
      studentName: tcPreviewStudent.name,
      fatherName: tcPreviewStudent.fatherName,
      motherName: tcPreviewStudent.motherName,
      dob: tcPreviewStudent.dob,
      gender: tcPreviewStudent.gender,
      category: tcPreviewStudent.category,
      subCategory: tcPreviewStudent.subCategory,
      religion: tcPreviewStudent.religion,
      samagraId: tcPreviewStudent.samagraId,
      familyId: tcPreviewStudent.familyId,
      aadhaarNo: tcPreviewStudent.aadhaarNo,
      pen: tcPreviewStudent.pen,
      apaarId: tcPreviewStudent.apaarId,
      medium: tcPreviewStudent.medium,
      tcNo: tcNo.trim() || `TC-${certificates.length + 101}`,
      tcIssueDate,
      admissionDate: tcPreviewStudent.admissionDate,
      lastClassPassedDate,
      admissionClass: tcPreviewStudent.admissionClass,
      lastPassedClass,
      presentClass: tcPreviewStudent.className,
      result: tcPreviewAnnual?.result || 'Pass',
      behaviour,
      attendance: tcPreviewAttendance,
    };

    try {
      await onSaveCertificate(payload, true);
      setSelectedCertId(certId);
      setTcNo('');
      setTcNotice(`Issued TC ${payload.tcNo} for ${payload.studentName}`);
      window.setTimeout(() => setTcNotice(null), 2500);
    } finally {
      setSavingTc(false);
    }
  };

  const activeCert = certificates.find((c) => c.id === selectedCertId) ?? certificates[0];
  const isMarksheetTab =
    tab === 'rsk-marksheet' ||
    tab === 'marksheet-1' ||
    tab === 'marksheet-2' ||
    tab === 'marksheet-3' ||
    tab === 'exam-report' ||
    tab === 'monthly-report';

  const selectedSingleStudent = useMemo(
    () =>
      visibleStudents.find((s) => s.id === selectedStudentId) ??
      visibleStudents.find((s) => s.id === lastSingleStudentId) ??
      visibleStudents[0],
    [visibleStudents, selectedStudentId, lastSingleStudentId],
  );

  const bulkTargetClass =
    classFilter !== 'ALL'
      ? classFilter
      : selectedSingleStudent?.className || activeClass;

  const bulkTargetStream =
    classFilter !== 'ALL'
      ? streamFilter
      : isSeniorSecondaryClass(bulkTargetClass)
        ? selectedSingleStudent?.stream || activeStream || 'ALL'
        : 'ALL';

  const bulkClassStudents = useMemo(
    () => filterStudentsByClassAndStream(students, bulkTargetClass, bulkTargetStream),
    [students, bulkTargetClass, bulkTargetStream],
  );

  const printTitle = `${workspace.profile.schoolName}_${classFilter === 'ALL' ? 'All_Classes' : classFilter}_${tab}`;

  const handlePrintSingleMarksheet = () => {
    if (!selectedSingleStudent) return;
    const singleTitle = `${workspace.profile.schoolName}_Class_${selectedSingleStudent.className}_Roll_${selectedSingleStudent.rollNo}_${tab}`;
    if (selectedStudentId === selectedSingleStudent.id) {
      triggerPrint(singleTitle);
      return;
    }
    setLastSingleStudentId(selectedSingleStudent.id);
    setSelectedStudentId(selectedSingleStudent.id);
    setPendingPrintTitle(singleTitle);
  };

  const handlePrintAllClassMarksheets = () => {
    if (bulkClassStudents.length === 0) return;
    const streamSlug =
      bulkTargetStream !== 'ALL' && bulkTargetStream ? `_${bulkTargetStream}` : '';
    const bulkTitle = `${workspace.profile.schoolName}_Class_${bulkTargetClass}${streamSlug}_${tab}_All_${bulkClassStudents.length}_Marksheets`;

    const alreadyShowingAllOfClass =
      classFilter === bulkTargetClass &&
      streamFilter === bulkTargetStream &&
      selectedStudentId === 'ALL';

    if (alreadyShowingAllOfClass) {
      triggerPrint(bulkTitle);
      return;
    }

    setClassFilter(bulkTargetClass);
    setStreamFilter(bulkTargetStream);
    setSelectedStudentId('ALL');
    onSelectClassStream?.(
      bulkTargetClass,
      bulkTargetStream === 'ALL' ? '' : bulkTargetStream,
    );
    setPendingPrintTitle(bulkTitle);
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="no-print flex flex-col gap-3 border-b border-slate-200 pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Report Cards, Marksheets & Certificates</h1>
          <p className="mt-0.5 text-xs text-slate-600">
            Print-ready RSK Marksheet, Marksheets 1–3, Term & Monthly Report Cards, Transfer Certificates, and Character Certificates.
          </p>
        </div>

        <div className="flex w-full max-w-full flex-wrap items-center gap-2 lg:w-auto lg:self-auto">
          <button
            type="button"
            onClick={() => {
              downloadPrintableHtml(printTitle);
              setTcNotice('Saved print-ready HTML file');
              window.setTimeout(() => setTcNotice(null), 2500);
            }}
            className="inline-flex h-9 sm:h-10 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 sm:px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <FileDown className="h-3.5 w-3.5 shrink-0" />
            Save Print File
          </button>

          {isMarksheetTab ? (
            <>
              <button
                type="button"
                disabled={!selectedSingleStudent}
                onClick={handlePrintSingleMarksheet}
                title={
                  selectedSingleStudent
                    ? `Print marksheet for ${selectedSingleStudent.name} (Roll ${selectedSingleStudent.rollNo})`
                    : 'Select a student first'
                }
                className="inline-flex h-9 sm:h-10 items-center gap-2 rounded-md border border-emerald-700 bg-emerald-50 px-3 sm:px-3.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50 whitespace-nowrap"
              >
                <Printer className="h-3.5 w-3.5 shrink-0" />
                Print Single Marksheet
              </button>
              <button
                type="button"
                disabled={bulkClassStudents.length === 0}
                onClick={handlePrintAllClassMarksheets}
                className="inline-flex min-h-9 sm:min-h-10 max-w-full items-center gap-2 rounded-md bg-emerald-800 px-3 sm:px-4 py-1.5 text-xs font-medium text-white hover:bg-emerald-900 disabled:opacity-50 text-left sm:whitespace-nowrap"
              >
                <Printer className="h-3.5 w-3.5 shrink-0" />
                <span className="break-words">
                  {`Print All Marksheets (Class ${bulkTargetClass}${bulkTargetStream !== 'ALL' && bulkTargetStream ? ` · ${bulkTargetStream}` : ''} · ${bulkClassStudents.length})`}
                </span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => triggerPrint(printTitle)}
              className="inline-flex h-9 sm:h-10 items-center gap-2 rounded-md bg-emerald-800 px-3 sm:px-4 text-xs font-medium text-white hover:bg-emerald-900 whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5 shrink-0" />
              Print / Save PDF
            </button>
          )}
        </div>
      </div>

      {/* Navigation Tabs + Class & Student Selector */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-2">
        <div className="flex max-w-full flex-nowrap overflow-x-auto sm:flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
          {(
            [
              { id: 'rsk-marksheet', label: 'RSK Marksheet' },
              { id: 'marksheet-1', label: 'Marksheet-1' },
              { id: 'marksheet-2', label: 'Marksheet-2' },
              { id: 'marksheet-3', label: 'Marksheet-3' },
              { id: 'exam-report', label: 'Report Card (Exams)' },
              { id: 'monthly-report', label: 'Monthly Report Card' },
              { id: 'tc-form', label: 'TC Generate & Register' },
              { id: 'tc-print', label: 'Transfer Certificate' },
              { id: 'cc-print', label: 'Character Certificate' },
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
          {tab !== 'tc-print' && tab !== 'cc-print' && (
            <>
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
                    onSelectClassStream?.(nextCls, nextSt);
                  } else {
                    setStreamFilter('ALL');
                  }
                }}
                aria-label="Filter Certificates by Class"
                className="h-8 rounded border border-slate-200 bg-slate-50 px-2 text-xs font-semibold text-slate-900"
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
                    if (nextSt !== 'ALL') onSelectClassStream?.(classFilter, nextSt);
                  }}
                  aria-label="Filter Certificates by Stream"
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
            </>
          )}

          {(tab === 'rsk-marksheet' ||
            tab === 'marksheet-1' ||
            tab === 'marksheet-2' ||
            tab === 'marksheet-3' ||
            tab === 'exam-report' ||
            tab === 'monthly-report') && (
            <>
              {tab === 'exam-report' && (
                <select
                  value={selectedExam}
                  onChange={(e) => setSelectedExam(e.target.value as ExamName)}
                  className="h-8 rounded border border-slate-200 bg-slate-50 px-2 text-xs"
                >
                  {TERM_EXAMS.map((ex) => (
                    <option key={ex} value={ex}>
                      {ex}
                    </option>
                  ))}
                </select>
              )}
              {tab === 'monthly-report' && (
                <select
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value as MonthName)}
                  className="h-8 rounded border border-slate-200 bg-slate-50 px-2 text-xs"
                >
                  {MONTHS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              )}
              <select
                value={selectedStudentId}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedStudentId(val);
                  if (val !== 'ALL') {
                    setLastSingleStudentId(val);
                  }
                }}
                aria-label="Select Student for Marksheet"
                className="h-8 max-w-full min-w-0 rounded border border-slate-200 bg-slate-50 px-2 text-xs font-medium text-slate-900"
              >
                <option value="ALL">All Visible ({visibleStudents.length})</option>
                {visibleStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.rollNo} — {s.name} ({s.className})
                  </option>
                ))}
              </select>
            </>
          )}
        </div>
      </div>

      {/* RSK / Marksheet-1 / Marksheet-2 (Official A4 Students Progress Card) */}
      {(tab === 'rsk-marksheet' || tab === 'marksheet-1' || tab === 'marksheet-2') && (
        <div className="w-full overflow-x-auto pb-2">
          <div className="space-y-8 min-w-[680px]">
          {activeStudentsForPrint.length === 0 ? (
            <EmptyStudentNotice />
          ) : (
            activeStudentsForPrint.map((stu, stuIdx) => {
              const stuWs =
                computedByStudent.wsById.get(stu.id) ??
                getEffectiveClassWorkspace(workspace, stu.className || activeClass, stu.stream);
              const res = computedByStudent.annualById.get(stu.id);
              const marks = marksMap[stu.id];

              return (
                <ProgressCardA4
                  key={stu.id}
                  student={stu}
                  workspace={stuWs}
                  result={res}
                  marks={marks}
                  showAdditional={tab !== 'marksheet-2'}
                  showRskTitle={tab === 'rsk-marksheet'}
                  breakAfter={stuIdx < activeStudentsForPrint.length - 1}
                />
              );
            })
          )}
          </div>
        </div>
      )}

      {/* Marksheet-3 (Simple Marksheet: Quarterly + Half Yearly + Annual) */}
      {tab === 'marksheet-3' && (
        <div className="w-full overflow-x-auto pb-2">
          <div className="space-y-8 min-w-[680px]">
          {activeStudentsForPrint.length === 0 ? (
            <EmptyStudentNotice />
          ) : (
            activeStudentsForPrint.map((stu, stuIdx) => {
              const stuWs =
                computedByStudent.wsById.get(stu.id) ??
                getEffectiveClassWorkspace(workspace, stu.className || activeClass, stu.stream);
              const qRow = computedByStudent.qById.get(stu.id);
              const hyRow = computedByStudent.hyById.get(stu.id);
              const aRow = computedByStudent.annExamById.get(stu.id);
              const qMax = getExamMaxForMain(stuWs.marksSetting, 'Quarterly').total;
              const hyMax = getExamMaxForMain(stuWs.marksSetting, 'Half Yearly').total;
              const aMax = getExamMaxForMain(stuWs.marksSetting, 'Annual').total;
              const combinedMaxPerSub = qMax + hyMax + aMax;
              const grandMax = combinedMaxPerSub * stuWs.mainSubjects.length;
              const qTotal = qRow?.grandTotal ?? 0;
              const hyTotal = hyRow?.grandTotal ?? 0;
              const aTotal = aRow?.grandTotal ?? 0;
              const grandObt = qTotal + hyTotal + aTotal;
              const pct = grandMax > 0 ? (grandObt / grandMax) * 100 : 0;
              const overallGrade = computeGrade(pct);
              const passedAll = stuWs.mainSubjects.every((sub) => {
                const tot =
                  (qRow?.subjectScores[sub.id] ?? 0) +
                  (hyRow?.subjectScores[sub.id] ?? 0) +
                  (aRow?.subjectScores[sub.id] ?? 0);
                return combinedMaxPerSub > 0 ? (tot / combinedMaxPerSub) * 100 >= 33 : true;
              });
              const overallResult = grandObt === 0 ? '—' : passedAll ? 'Pass' : 'Fail';
              const issueDate = new Date().toLocaleDateString('en-GB', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              });

              return (
                <div
                  key={stu.id}
                  data-print-size="A4"
                  data-print-orientation="portrait"
                  className={`print-sheet a4-full-sheet mx-auto flex min-h-[1040px] max-w-[794px] flex-col border-2 border-slate-900 bg-white p-1.5 text-slate-900 ${
                    stuIdx < activeStudentsForPrint.length - 1 ? 'print-break-after' : ''
                  }`}
                >
                  <div className="a4-full-sheet-inner flex flex-1 flex-col border border-slate-700 px-6 py-5">
                    <div className="border-b-2 border-slate-900 pb-3 text-center">
                      <div
                        className={`relative ${
                          isValidSchoolLogoUrl(stuWs.profile.logoUrl)
                            ? 'px-16 min-h-[54px] flex flex-col justify-center'
                            : ''
                        }`}
                      >
                        {isValidSchoolLogoUrl(stuWs.profile.logoUrl) && (
                          <img
                            src={stuWs.profile.logoUrl}
                            alt={`${stuWs.profile.schoolName} logo`}
                            referrerPolicy="no-referrer"
                            className="absolute left-0 top-1/2 h-14 w-14 -translate-y-1/2 object-contain"
                          />
                        )}
                        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-600">
                          ANNUAL PROGRESS REPORT CARD · SESSION {stuWs.profile.session}
                        </p>
                        <h2 className="mt-1 text-xl font-extrabold uppercase tracking-wide text-slate-900">
                          {stuWs.profile.schoolName}
                        </h2>
                        <p className="mt-0.5 text-[11px] text-slate-700">
                          DISE Code: <span className="font-mono font-semibold">{stuWs.profile.diseCode || '—'}</span>
                          {' · '}Block: {stuWs.profile.block || '—'}
                          {' · '}District: {stuWs.profile.district || '—'}
                        </p>
                      </div>
                      <div className="mt-2 inline-block border border-slate-800 bg-slate-100 px-4 py-1 text-xs font-bold uppercase tracking-wider text-slate-900">
                        Simple Marksheet (Quarterly + Half Yearly + Annual) · Class {stu.className}
                        {stu.stream ? ` (${stu.stream})` : ''}
                      </div>
                    </div>

                    <StudentProfileGrid stu={stu} stuWs={stuWs} />

                    <div className="mt-5">
                      <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-700">
                        Term-Wise Scholastic Evaluation Summary
                      </p>
                      <table className="w-full border-collapse border border-slate-800 text-xs tabular-nums">
                        <thead className="bg-slate-100 text-slate-900">
                          <tr>
                            <th className="border border-slate-800 px-2 py-2.5 text-center w-10">S.No</th>
                            <th className="border border-slate-800 px-3 py-2.5 text-left">Subject</th>
                            <th className="border border-slate-800 px-2.5 py-2.5 text-right">
                              Quarterly<br />
                              <span className="text-[10px] font-normal">(Max {qMax})</span>
                            </th>
                            <th className="border border-slate-800 px-2.5 py-2.5 text-right">
                              Half Yearly<br />
                              <span className="text-[10px] font-normal">(Max {hyMax})</span>
                            </th>
                            <th className="border border-slate-800 px-2.5 py-2.5 text-right">
                              Annual<br />
                              <span className="text-[10px] font-normal">(Max {aMax})</span>
                            </th>
                            <th className="border border-slate-800 px-2.5 py-2.5 text-right font-bold">
                              Total<br />
                              <span className="text-[10px] font-normal">(Max {combinedMaxPerSub})</span>
                            </th>
                            <th className="border border-slate-800 px-2 py-2.5 text-center w-16">Grade</th>
                          </tr>
                        </thead>
                        <tbody>
                          {stuWs.mainSubjects.map((sub, rIdx) => {
                            const qv = qRow?.subjectScores[sub.id] ?? 0;
                            const hyv = hyRow?.subjectScores[sub.id] ?? 0;
                            const av = aRow?.subjectScores[sub.id] ?? 0;
                            const tot = qv + hyv + av;
                            const subPct = combinedMaxPerSub > 0 ? (tot / combinedMaxPerSub) * 100 : 0;
                            return (
                              <tr key={sub.id} className={rIdx % 2 === 1 ? 'bg-slate-50/60' : ''}>
                                <td className="border border-slate-800 px-2 py-3 text-center font-mono text-slate-600">
                                  {rIdx + 1}
                                </td>
                                <td className="border border-slate-800 px-3 py-3 font-semibold text-slate-900">
                                  {sub.name}
                                </td>
                                <td className="border border-slate-800 px-2.5 py-3 text-right font-mono">
                                  {qv}
                                </td>
                                <td className="border border-slate-800 px-2.5 py-3 text-right font-mono">
                                  {hyv}
                                </td>
                                <td className="border border-slate-800 px-2.5 py-3 text-right font-mono">
                                  {av}
                                </td>
                                <td className="border border-slate-800 px-2.5 py-3 text-right font-mono font-bold text-slate-900">
                                  {tot}
                                </td>
                                <td className="border border-slate-800 px-2 py-3 text-center font-mono font-bold">
                                  {computeGrade(subPct) || '—'}
                                </td>
                              </tr>
                            );
                          })}
                          <tr className="bg-slate-100 font-bold text-slate-900">
                            <td className="border border-slate-800 px-3 py-2.5" colSpan={2}>
                              Grand Total (Max {grandMax})
                            </td>
                            <td className="border border-slate-800 px-2.5 py-2.5 text-right font-mono">
                              {qTotal}
                            </td>
                            <td className="border border-slate-800 px-2.5 py-2.5 text-right font-mono">
                              {hyTotal}
                            </td>
                            <td className="border border-slate-800 px-2.5 py-2.5 text-right font-mono">
                              {aTotal}
                            </td>
                            <td className="border border-slate-800 px-2.5 py-2.5 text-right font-mono">
                              {grandObt}
                            </td>
                            <td className="border border-slate-800 px-2 py-2.5 text-center font-mono">
                              {overallGrade || '—'}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    {/* Performance Summary Cards */}
                    <div className="mt-5 grid grid-cols-4 border border-slate-800 bg-slate-50 text-center text-xs">
                      <div className="border-r border-slate-800 px-2 py-3">
                        <p className="text-[10px] font-semibold uppercase text-slate-500">Percentage</p>
                        <p className="mt-1 font-mono text-base font-extrabold text-slate-900">
                          {pct.toFixed(2)}%
                        </p>
                      </div>
                      <div className="border-r border-slate-800 px-2 py-3">
                        <p className="text-[10px] font-semibold uppercase text-slate-500">Overall Grade</p>
                        <p className="mt-1 font-mono text-base font-extrabold text-slate-900">
                          {overallGrade || '—'}
                        </p>
                      </div>
                      <div className="border-r border-slate-800 px-2 py-3">
                        <p className="text-[10px] font-semibold uppercase text-slate-500">Final Result</p>
                        <p
                          className={`mt-1 text-base font-extrabold uppercase ${
                            overallResult === 'Pass' ? 'text-emerald-800' : 'text-red-700'
                          }`}
                        >
                          {overallResult}
                        </p>
                      </div>
                      <div className="px-2 py-3">
                        <p className="text-[10px] font-semibold uppercase text-slate-500">Attendance</p>
                        <p className="mt-1 font-mono text-base font-bold text-slate-900">
                          {aRow?.attendanceLabel || '—'}
                        </p>
                      </div>
                    </div>

                    {/* Teacher's Remarks & Promotion Block */}
                    <div className="mt-5 grid grid-cols-2 gap-3 text-xs">
                      <div className="border border-slate-700 p-3">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                          Class Teacher&apos;s Remarks
                        </p>
                        <p className="mt-2 min-h-[38px] text-slate-800">
                          {overallResult === 'Pass'
                            ? 'Satisfactory performance across all terms. Promoted to next class.'
                            : overallResult === 'Fail'
                              ? 'Needs focused preparation and guidance in weaker subjects.'
                              : '—'}
                        </p>
                      </div>
                      <div className="border border-slate-700 p-3">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                          Conduct &amp; Promotion Status
                        </p>
                        <div className="mt-2 space-y-1.5 text-[11px] text-slate-800">
                          <p>
                            General Conduct: <strong className="font-semibold">Good</strong>
                          </p>
                          <p>
                            Promoted To:{' '}
                            <strong className="font-semibold">
                              {overallResult === 'Pass' ? 'Next Class' : '—'}
                            </strong>
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Grade Scale & Signatures Anchored to Bottom */}
                    <div className="mt-auto pt-5">
                      <GradeScaleTable />
                      <MarksheetSignatureFooter
                        headOfSchool={stuWs.profile.headOfSchool}
                        examInCharge={stuWs.profile.examInCharge}
                        issueDate={issueDate}
                      />
                    </div>
                  </div>
                </div>
              );
            })
          )}
          </div>
        </div>
      )}

      {/* Report Card (All Exams) & Monthly Report Card */}
      {(tab === 'exam-report' || tab === 'monthly-report') && (
        <div className="w-full overflow-x-auto pb-2">
          <div className="space-y-8 min-w-[680px]">
          {activeStudentsForPrint.length === 0 ? (
            <EmptyStudentNotice />
          ) : (
            activeStudentsForPrint.map((stu, stuIdx) => {
              const stuWs =
                computedByStudent.wsById.get(stu.id) ??
                getEffectiveClassWorkspace(workspace, stu.className || activeClass, stu.stream);
              const row =
                tab === 'exam-report'
                  ? computedByStudent.selExamById.get(stu.id)
                  : computedByStudent.monthlyById.get(stu.id);
              const subMax =
                tab === 'exam-report'
                  ? getExamMaxForMain(stuWs.marksSetting, selectedExam).total
                  : stuWs.marksSetting.monthlyMax;
              const activeAdd = stuWs.additionalSubjects.filter((s) => s.name.trim() !== '');
              const issueDate = new Date().toLocaleDateString('en-GB', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              });

              return (
                <div
                  key={stu.id}
                  data-print-size="A4"
                  data-print-orientation="portrait"
                  className={`print-sheet a4-full-sheet mx-auto flex min-h-[1040px] max-w-[794px] flex-col border-2 border-slate-900 bg-white p-1.5 text-slate-900 ${
                    stuIdx < activeStudentsForPrint.length - 1 ? 'print-break-after' : ''
                  }`}
                >
                  <div className="a4-full-sheet-inner flex flex-1 flex-col border border-slate-700 px-6 py-5">
                    <div className="border-b-2 border-slate-900 pb-3 text-center">
                      <div
                        className={`relative ${
                          isValidSchoolLogoUrl(stuWs.profile.logoUrl)
                            ? 'px-16 min-h-[54px] flex flex-col justify-center'
                            : ''
                        }`}
                      >
                        {isValidSchoolLogoUrl(stuWs.profile.logoUrl) && (
                          <img
                            src={stuWs.profile.logoUrl}
                            alt={`${stuWs.profile.schoolName} logo`}
                            referrerPolicy="no-referrer"
                            className="absolute left-0 top-1/2 h-14 w-14 -translate-y-1/2 object-contain"
                          />
                        )}
                        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-600">
                          STUDENT PROGRESS REPORT CARD · SESSION {stuWs.profile.session}
                        </p>
                        <h2 className="mt-1 text-xl font-extrabold uppercase tracking-wide text-slate-900">
                          {stuWs.profile.schoolName}
                        </h2>
                        <p className="mt-0.5 text-[11px] text-slate-700">
                          DISE Code: <span className="font-mono font-semibold">{stuWs.profile.diseCode || '—'}</span>
                          {' · '}Class: {stu.className}
                          {stu.stream ? ` (${stu.stream})` : ''}
                          {' · '}Medium: {stu.medium || stuWs.profile.medium || '—'}
                        </p>
                      </div>
                      <div className="mt-2 inline-block border border-slate-800 bg-slate-100 px-4 py-1 text-xs font-bold uppercase tracking-wider text-slate-900">
                        {tab === 'exam-report'
                          ? `${selectedExam} Examination Report Card · ${stuWs.profile.session}`
                          : `Monthly Assessment Report — ${selectedMonth} ${stuWs.profile.session}`}
                      </div>
                    </div>

                    <StudentProfileGrid stu={stu} stuWs={stuWs} />

                    <div className="mt-5">
                      <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-700">
                        Subject-Wise Academic Performance
                      </p>
                      <table className="w-full border-collapse border border-slate-800 text-xs tabular-nums">
                        <thead className="bg-slate-100 text-slate-900">
                          <tr>
                            <th className="border border-slate-800 px-2 py-2.5 text-center w-10">S.No</th>
                            <th className="border border-slate-800 px-3 py-2.5 text-left">Subject</th>
                            <th className="border border-slate-800 px-3 py-2.5 text-right w-24">
                              Max Marks
                            </th>
                            <th className="border border-slate-800 px-3 py-2.5 text-right w-24">
                              Obt. Marks
                            </th>
                            <th className="border border-slate-800 px-3 py-2.5 text-right w-20">
                              %
                            </th>
                            <th className="border border-slate-800 px-2.5 py-2.5 text-center w-20">
                              Grade
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {stuWs.mainSubjects.map((sub, rIdx) => {
                            const val = row?.subjectScores[sub.id] ?? 0;
                            const pct = subMax > 0 ? (val / subMax) * 100 : 0;
                            return (
                              <tr key={sub.id} className={rIdx % 2 === 1 ? 'bg-slate-50/60' : ''}>
                                <td className="border border-slate-800 px-2 py-3 text-center font-mono text-slate-600">
                                  {rIdx + 1}
                                </td>
                                <td className="border border-slate-800 px-3 py-3 font-semibold text-slate-900">
                                  {sub.name}
                                </td>
                                <td className="border border-slate-800 px-3 py-3 text-right font-mono">
                                  {subMax}
                                </td>
                                <td className="border border-slate-800 px-3 py-3 text-right font-mono font-bold text-slate-900">
                                  {val}
                                </td>
                                <td className="border border-slate-800 px-3 py-3 text-right font-mono text-slate-700">
                                  {pct.toFixed(1)}%
                                </td>
                                <td className="border border-slate-800 px-2.5 py-3 text-center font-mono font-bold">
                                  {computeGrade(pct) || '—'}
                                </td>
                              </tr>
                            );
                          })}
                          <tr className="bg-slate-100 font-bold text-slate-900">
                            <td className="border border-slate-800 px-3 py-2.5" colSpan={2}>
                              Grand Total
                            </td>
                            <td className="border border-slate-800 px-3 py-2.5 text-right font-mono">
                              {row?.maxTotal ?? 0}
                            </td>
                            <td className="border border-slate-800 px-3 py-2.5 text-right font-mono">
                              {row?.grandTotal ?? 0}
                            </td>
                            <td className="border border-slate-800 px-3 py-2.5 text-right font-mono">
                              {row ? `${row.percentage.toFixed(1)}%` : '0.0%'}
                            </td>
                            <td className="border border-slate-800 px-2.5 py-2.5 text-center font-mono">
                              {row?.grade || '—'}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    {activeAdd.length > 0 && (
                      <div className="mt-4">
                        <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-700">
                          Additional Subjects (Optional / Qualifying)
                        </p>
                        <table className="w-full border-collapse border border-slate-800 text-xs tabular-nums">
                          <thead className="bg-slate-50">
                            <tr>
                              <th className="border border-slate-800 px-3 py-1.5 text-left">Subject</th>
                              <th className="border border-slate-800 px-3 py-1.5 text-right w-24">Max Marks</th>
                              <th className="border border-slate-800 px-3 py-1.5 text-right w-24">Obtained</th>
                              <th className="border border-slate-800 px-2.5 py-1.5 text-center w-20">Grade</th>
                            </tr>
                          </thead>
                          <tbody>
                            {activeAdd.map((add) => {
                              const addMax =
                                tab === 'exam-report'
                                  ? stuWs.marksSetting.additionalExamMax
                                  : stuWs.marksSetting.additionalMonthlyMax;
                              const score = row?.additionalScores[add.id] ?? 0;
                              const pct = addMax > 0 ? (score / addMax) * 100 : 0;
                              return (
                                <tr key={add.id}>
                                  <td className="border border-slate-800 px-3 py-1.5 font-medium">
                                    {add.name}
                                  </td>
                                  <td className="border border-slate-800 px-3 py-1.5 text-right font-mono">
                                    {addMax}
                                  </td>
                                  <td className="border border-slate-800 px-3 py-1.5 text-right font-mono">
                                    {score}
                                  </td>
                                  <td className="border border-slate-800 px-2.5 py-1.5 text-center font-mono font-semibold">
                                    {computeGrade(pct) || '—'}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {/* Performance Summary Cards */}
                    <div className="mt-5 grid grid-cols-4 border border-slate-800 bg-slate-50 text-center text-xs">
                      <div className="border-r border-slate-800 px-2 py-3">
                        <p className="text-[10px] font-semibold uppercase text-slate-500">Result</p>
                        <p
                          className={`mt-1 text-base font-extrabold uppercase ${
                            row?.result === 'Pass' ? 'text-emerald-800' : 'text-red-700'
                          }`}
                        >
                          {row?.result || '—'}
                        </p>
                      </div>
                      <div className="border-r border-slate-800 px-2 py-3">
                        <p className="text-[10px] font-semibold uppercase text-slate-500">Grade</p>
                        <p className="mt-1 font-mono text-base font-extrabold text-slate-900">
                          {row?.grade || '—'}
                        </p>
                      </div>
                      <div className="border-r border-slate-800 px-2 py-3">
                        <p className="text-[10px] font-semibold uppercase text-slate-500">Class Rank</p>
                        <p className="mt-1 font-mono text-base font-extrabold text-slate-900">
                          {row?.rank ? `#${row.rank}` : '—'}
                        </p>
                      </div>
                      <div className="px-2 py-3">
                        <p className="text-[10px] font-semibold uppercase text-slate-500">Attendance</p>
                        <p className="mt-1 font-mono text-base font-bold text-slate-900">
                          {row?.attendanceLabel || '—'}
                        </p>
                      </div>
                    </div>

                    {/* Teacher Remarks Box */}
                    <div className="mt-5 border border-slate-700 p-3 text-xs">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                        Teacher&apos;s Remarks &amp; Observations
                      </p>
                      <p className="mt-2 min-h-[44px] text-slate-800">
                        {row?.remark || 'Keep working steadily and maintain regular attendance.'}
                      </p>
                    </div>

                    {/* Bottom Grade Scale & Signatures */}
                    <div className="mt-auto pt-5">
                      <GradeScaleTable />
                      <MarksheetSignatureFooter
                        headOfSchool={stuWs.profile.headOfSchool}
                        examInCharge={stuWs.profile.examInCharge}
                        issueDate={issueDate}
                      />
                    </div>
                  </div>
                </div>
              );
            })
          )}
          </div>
        </div>
      )}

      {/* TC Generate Form & TC Register */}
      {tab === 'tc-form' && (
        <div className="flex flex-col gap-6">
          <form
            onSubmit={handleGenerateTc}
            className="no-print rounded-lg border border-slate-200 bg-white p-5"
          >
            <h2 className="text-sm font-semibold text-slate-900">
              TC Generate Form (Transfer & Character Certificate)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Select a student by Roll No. to auto-fill profile, annual result, and attendance.
            </p>

            {tcNotice && (
              <div className="mt-3 inline-flex items-center gap-1.5 rounded border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800">
                <Check className="h-3.5 w-3.5" />
                {tcNotice}
              </div>
            )}

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <label className="flex flex-col gap-1 text-xs">
                <span className="font-medium text-slate-700">Student (Roll No.) *</span>
                <select
                  value={tcStudentId}
                  onChange={(e) => setTcStudentId(e.target.value)}
                  className="h-9 rounded border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900"
                >
                  {visibleStudents.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.rollNo} — {s.name} ({s.className})
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="font-medium text-slate-700">TC Generate No. *</span>
                <input
                  type="text"
                  required
                  value={tcNo}
                  placeholder={`TC-${certificates.length + 101}`}
                  onChange={(e) => setTcNo(e.target.value)}
                  className="h-9 rounded border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs text-slate-900"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="font-medium text-slate-700">TC Issue Date</span>
                <input
                  type="date"
                  value={tcIssueDate}
                  onChange={(e) => setTcIssueDate(e.target.value)}
                  className="h-9 rounded border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs text-slate-900"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="font-medium text-slate-700">Last Class Passed</span>
                <input
                  type="text"
                  value={lastPassedClass}
                  onChange={(e) => setLastPassedClass(e.target.value)}
                  className="h-9 rounded border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="font-medium text-slate-700">Last Class Passed Date</span>
                <input
                  type="date"
                  value={lastClassPassedDate}
                  onChange={(e) => setLastClassPassedDate(e.target.value)}
                  className="h-9 rounded border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs text-slate-900"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="font-medium text-slate-700">Behaviour / Conduct</span>
                <input
                  type="text"
                  value={behaviour}
                  onChange={(e) => setBehaviour(e.target.value)}
                  className="h-9 rounded border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900"
                />
              </label>

              <div className="flex flex-col gap-1 text-xs">
                <span className="font-medium text-slate-700">Auto-Detected Result</span>
                <div className="flex h-9 items-center rounded border border-slate-200 bg-slate-100 px-2.5 font-medium text-slate-700">
                  {tcPreviewAnnual?.result || 'Pass'}
                </div>
              </div>

              <div className="flex flex-col gap-1 text-xs">
                <span className="font-medium text-slate-700">Auto-Detected Attendance</span>
                <div className="flex h-9 items-center rounded border border-slate-200 bg-slate-100 px-2.5 font-mono text-slate-700">
                  {tcPreviewAttendance}
                </div>
              </div>
            </div>

            <div className="mt-5 flex justify-end border-t border-slate-100 pt-4">
              <button
                type="submit"
                disabled={savingTc || !tcPreviewStudent}
                className="inline-flex h-10 items-center gap-2 rounded-md bg-emerald-800 px-5 text-xs font-medium text-white hover:bg-emerald-900 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                {savingTc ? 'Generating TC...' : 'Generate TC & Add to Register'}
              </button>
            </div>
          </form>

          {/* TC Generate Data Register */}
          <div
            className="print-sheet overflow-hidden rounded-lg border border-slate-200 bg-white"
            data-print-orientation="landscape"
          >
            <div className="border-b border-slate-200 px-4 py-3">
              <h2 className="text-sm font-semibold text-slate-900">
                {workspace.profile.schoolName} — TC Generate Data Register ({certificates.length})
              </h2>
              <p className="text-xs text-slate-500">
                DISE: {workspace.profile.diseCode} · Session: {workspace.profile.session}
              </p>
            </div>
            {certificates.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500">
                No Transfer Certificates generated yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-2.5 font-medium">TC No.</th>
                      <th className="px-3 py-2.5 font-medium">Issue Date</th>
                      <th className="px-3 py-2.5 font-medium">Roll No.</th>
                      <th className="px-3 py-2.5 font-medium">Class</th>
                      <th className="px-3 py-2.5 font-medium">Student Name</th>
                      <th className="px-3 py-2.5 font-medium">Father's Name</th>
                      <th className="px-3 py-2.5 font-medium">Result</th>
                      <th className="px-3 py-2.5 font-medium">Attendance</th>
                      <th className="no-print px-3 py-2.5 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {certificates.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2.5 font-mono font-semibold text-emerald-800">
                          {c.tcNo}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-slate-600">{c.tcIssueDate}</td>
                        <td className="px-3 py-2.5 font-mono">{c.rollNo}</td>
                        <td className="px-3 py-2.5 text-slate-600">{c.presentClass}</td>
                        <td className="px-3 py-2.5 font-medium text-slate-900">{c.studentName}</td>
                        <td className="px-3 py-2.5 text-slate-600">{c.fatherName || '—'}</td>
                        <td className="px-3 py-2.5">{c.result}</td>
                        <td className="px-3 py-2.5 font-mono">{c.attendance}</td>
                        <td className="no-print px-3 py-2.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedCertId(c.id);
                              setTab('tc-print');
                            }}
                            className="mr-2 text-xs font-medium text-emerald-800 hover:underline"
                          >
                            View TC
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedCertId(c.id);
                              setTab('cc-print');
                            }}
                            className="mr-2 text-xs font-medium text-slate-700 hover:underline"
                          >
                            View CC
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteCertificate(c.id)}
                            aria-label={`Delete TC ${c.tcNo}`}
                            className="inline-flex rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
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
      )}

      {/* Printable Transfer Certificate & Character Certificate */}
      {(tab === 'tc-print' || tab === 'cc-print') && (
        <div className="flex flex-col gap-4 w-full overflow-x-auto pb-2">
          {certificates.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-white py-12 text-center text-xs text-slate-500">
              Generate a TC first in the "TC Generate & Register" tab to preview and print certificates.
            </div>
          ) : (
            <>
              <div className="no-print flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 text-xs">
                <label className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
                  <span className="font-medium text-slate-700 whitespace-nowrap">Select Issued Certificate</span>
                  <select
                    value={activeCert?.id ?? ''}
                    onChange={(e) => setSelectedCertId(e.target.value)}
                    className="h-9 max-w-full min-w-0 rounded border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900"
                  >
                    {certificates.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.tcNo} — {c.studentName} (Roll {c.rollNo})
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {activeCert && tab === 'tc-print' && (
                <div
                  className="print-sheet a4-full-sheet mx-auto flex min-h-[1040px] min-w-[640px] max-w-[794px] flex-col border-2 border-slate-900 bg-white p-1.5 text-slate-900"
                  data-print-size="A4"
                  data-print-orientation="portrait"
                >
                  <div className="a4-full-sheet-inner flex flex-1 flex-col border border-slate-700 px-8 py-6">
                    <div className="border-b-2 border-slate-900 pb-4 text-center">
                      <div
                        className={`relative ${
                          isValidSchoolLogoUrl(workspace.profile.logoUrl)
                            ? 'px-16 min-h-[60px] flex flex-col justify-center'
                            : ''
                        }`}
                      >
                        {isValidSchoolLogoUrl(workspace.profile.logoUrl) && (
                          <img
                            src={workspace.profile.logoUrl}
                            alt={`${workspace.profile.schoolName} logo`}
                            referrerPolicy="no-referrer"
                            className="absolute left-0 top-1/2 h-16 w-16 -translate-y-1/2 object-contain"
                          />
                        )}
                        <h2 className="text-2xl font-extrabold uppercase tracking-wide">
                          {workspace.profile.schoolName}
                        </h2>
                        <p className="mt-1 text-xs text-slate-700">
                          DISE Code: <span className="font-mono font-semibold">{workspace.profile.diseCode || '—'}</span>
                          {' · '}Block: {workspace.profile.block || '—'}
                          {' · '}District: {workspace.profile.district || '—'}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600">
                          Contact: {workspace.profile.contact || '—'} · Email: {workspace.profile.email || '—'}
                        </p>
                      </div>
                      <div className="mt-3 inline-block border border-slate-800 bg-slate-100 px-6 py-1 text-sm font-bold uppercase tracking-[0.18em]">
                        Transfer Certificate
                      </div>
                    </div>

                    <div className="mt-6 flex justify-between border border-slate-800 bg-slate-50 px-4 py-2 text-xs font-medium">
                      <span>
                        TC No.: <strong className="font-mono">{activeCert.tcNo}</strong>
                      </span>
                      <span>
                        Scholar No.: <strong className="font-mono">{activeCert.scholarNo || '—'}</strong>
                      </span>
                      <span>
                        Issue Date: <strong className="font-mono">{activeCert.tcIssueDate}</strong>
                      </span>
                    </div>

                    <table className="mt-6 w-full border-collapse border border-slate-800 text-xs">
                      <tbody>
                        {[
                          ['1. Name Of Student', activeCert.studentName],
                          ["2. Father's Name", activeCert.fatherName || '—'],
                          ["3. Mother's Name", activeCert.motherName || '—'],
                          ['4. Date Of Birth', activeCert.dob || '—'],
                          ['5. Gender / Category', `${activeCert.gender} / ${activeCert.category}`],
                          ['6. Samagra ID / PEN / Apaar ID', `${activeCert.samagraId || '—'} / ${activeCert.pen || '—'} / ${activeCert.apaarId || '—'}`],
                          ['7. Admission Date & Class', `${activeCert.admissionDate || '—'} (Class ${activeCert.admissionClass})`],
                          ['8. Present Studying Class', `Class ${activeCert.presentClass} (Session ${workspace.profile.session})`],
                          ['9. Last Class Passed', activeCert.lastPassedClass || '—'],
                          ['10. Last Examination Result', activeCert.result],
                          ['11. Total School Attendance', activeCert.attendance],
                          ['12. Character & Conduct', activeCert.behaviour],
                        ].map(([label, val], i) => (
                          <tr key={label} className={i % 2 === 1 ? 'bg-slate-50/60' : ''}>
                            <td className="w-[44%] border border-slate-800 px-3.5 py-3 font-semibold text-slate-700">
                              {label}
                            </td>
                            <td className="border border-slate-800 px-3.5 py-3 font-bold text-slate-900">
                              {val}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    <p className="mt-6 text-xs leading-relaxed text-slate-700">
                      Certified that the above information is in accordance with the official school admission register and examination records maintained by this institution.
                    </p>

                    <div className="mt-auto pt-12">
                      <div className="grid grid-cols-3 gap-6 text-center text-xs text-slate-800">
                        <div className="border-t border-slate-800 pt-2 font-semibold">
                          Class Teacher
                        </div>
                        <div className="border-t border-slate-800 pt-2 font-semibold">
                          Checked By (Office In-Charge)
                        </div>
                        <div className="border-t border-slate-800 pt-2 font-semibold">
                          Head Of School / Principal<br />
                          <span className="text-[10px] font-normal text-slate-600">
                            {workspace.profile.headOfSchool || 'Signature & Official Seal'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeCert && tab === 'cc-print' && (
                <div
                  className="print-sheet a4-full-sheet mx-auto flex min-h-[1040px] min-w-[640px] max-w-[794px] flex-col border-2 border-slate-900 bg-white p-1.5 text-slate-900"
                  data-print-size="A4"
                  data-print-orientation="portrait"
                >
                  <div className="a4-full-sheet-inner flex flex-1 flex-col border border-slate-700 px-8 py-6">
                    <div className="border-b-2 border-slate-900 pb-4 text-center">
                      <div
                        className={`relative ${
                          isValidSchoolLogoUrl(workspace.profile.logoUrl)
                            ? 'px-16 min-h-[60px] flex flex-col justify-center'
                            : ''
                        }`}
                      >
                        {isValidSchoolLogoUrl(workspace.profile.logoUrl) && (
                          <img
                            src={workspace.profile.logoUrl}
                            alt={`${workspace.profile.schoolName} logo`}
                            referrerPolicy="no-referrer"
                            className="absolute left-0 top-1/2 h-16 w-16 -translate-y-1/2 object-contain"
                          />
                        )}
                        <h2 className="text-2xl font-extrabold uppercase tracking-wide">
                          {workspace.profile.schoolName}
                        </h2>
                        <p className="mt-1 text-xs text-slate-700">
                          DISE Code: <span className="font-mono font-semibold">{workspace.profile.diseCode || '—'}</span>
                          {' · '}Block: {workspace.profile.block || '—'}
                          {' · '}District: {workspace.profile.district || '—'}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600">
                          Contact: {workspace.profile.contact || '—'} · Email: {workspace.profile.email || '—'}
                        </p>
                      </div>
                      <div className="mt-3 inline-block border border-slate-800 bg-slate-100 px-6 py-1 text-sm font-bold uppercase tracking-[0.18em]">
                        Character Certificate
                      </div>
                    </div>

                    <div className="mt-8 flex justify-between border border-slate-800 bg-slate-50 px-4 py-2.5 text-xs">
                      <span>
                        Certificate / TC No.: <strong className="font-mono">{activeCert.tcNo}</strong>
                      </span>
                      <span>
                        Scholar No.: <strong className="font-mono">{activeCert.scholarNo || '—'}</strong>
                      </span>
                      <span>
                        Date of Issue: <strong className="font-mono">{activeCert.tcIssueDate}</strong>
                      </span>
                    </div>

                    <div className="mt-12 space-y-6 text-[15px] leading-[2.1] text-slate-900">
                      <p className="text-center text-sm font-bold uppercase tracking-[0.2em] text-slate-700 underline">
                        To Whom It May Concern
                      </p>
                      <p className="indent-10 text-justify">
                        This is to certify that <strong>{activeCert.studentName}</strong>, son/daughter of{' '}
                        <strong>{activeCert.fatherName || '—'}</strong> and{' '}
                        <strong>{activeCert.motherName || '—'}</strong> (Roll No.{' '}
                        <span className="font-mono font-semibold">{activeCert.rollNo}</span>, Scholar No.{' '}
                        <span className="font-mono font-semibold">{activeCert.scholarNo || '—'}</span>), was a
                        bonafide student of this institution in Class{' '}
                        <strong>{activeCert.presentClass}</strong> during academic session{' '}
                        <strong>{workspace.profile.session}</strong>.
                      </p>
                      <p className="indent-10 text-justify">
                        To the best of my knowledge and according to the school admission register, his/her date
                        of birth is <strong className="font-mono">{activeCert.dob || '—'}</strong>. During his/her
                        stay in this school, his/her moral character, discipline, and behaviour have been{' '}
                        <strong>{activeCert.behaviour}</strong>.
                      </p>
                      <p className="indent-10 text-justify">
                        I wish him/her every success in future studies and endeavours.
                      </p>
                    </div>

                    <div className="mt-auto pt-16">
                      <div className="grid grid-cols-2 gap-16 text-center text-xs text-slate-800">
                        <div className="border-t border-slate-800 pt-2 font-semibold">
                          Class Teacher / Office Seal
                        </div>
                        <div className="border-t border-slate-800 pt-2 font-semibold">
                          Head Of School / Principal<br />
                          <span className="text-[10px] font-normal text-slate-600">
                            {workspace.profile.headOfSchool || 'Signature & Official Seal'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function StudentProfileGrid({
  stu,
  stuWs,
  compact = false,
}: {
  stu: StudentRecord;
  stuWs: SchoolWorkspace;
  compact?: boolean;
}) {
  const cellPad = compact ? 'px-2 py-1' : 'px-2.5 py-1.5';
  return (
    <div className="mt-2.5 border border-slate-800">
      <div className="grid grid-cols-3 text-[10px] leading-tight">
        <div className={`border-b border-r border-slate-400 ${cellPad}`}>
          <span className="text-slate-600">Roll No.: </span>
          <strong className="font-mono font-bold text-slate-900">{stu.rollNo || '—'}</strong>
        </div>
        <div className={`border-b border-r border-slate-400 ${cellPad}`}>
          <span className="text-slate-600">Scholar No.: </span>
          <strong className="font-mono font-semibold text-slate-900">{stu.scholarNo || '—'}</strong>
        </div>
        <div className={`border-b border-slate-400 ${cellPad}`}>
          <span className="text-slate-600">Class / Stream: </span>
          <strong className="font-semibold text-slate-900">
            {stu.className}
            {stu.stream ? ` (${stu.stream})` : ''}
            {stu.section ? ` - ${stu.section}` : ''}
          </strong>
        </div>

        <div className={`border-b border-r border-slate-400 ${cellPad}`}>
          <span className="text-slate-600">Student Name: </span>
          <strong className="font-bold text-slate-900">{stu.name || '—'}</strong>
        </div>
        <div className={`border-b border-r border-slate-400 ${cellPad}`}>
          <span className="text-slate-600">Father&apos;s Name: </span>
          <strong className="font-medium text-slate-900">{stu.fatherName || '—'}</strong>
        </div>
        <div className={`border-b border-slate-400 ${cellPad}`}>
          <span className="text-slate-600">Mother&apos;s Name: </span>
          <strong className="font-medium text-slate-900">{stu.motherName || '—'}</strong>
        </div>

        <div className={`border-b border-r border-slate-400 ${cellPad}`}>
          <span className="text-slate-600">Date of Birth: </span>
          <strong className="font-mono font-medium text-slate-900">{stu.dob || '—'}</strong>
        </div>
        <div className={`border-b border-r border-slate-400 ${cellPad}`}>
          <span className="text-slate-600">Gender / Cat.: </span>
          <strong className="font-medium text-slate-900">
            {stu.gender} / {stu.category}
          </strong>
        </div>
        <div className={`border-b border-slate-400 ${cellPad}`}>
          <span className="text-slate-600">Medium: </span>
          <strong className="font-medium text-slate-900">
            {stu.medium || stuWs.profile.medium || '—'}
          </strong>
        </div>

        <div className={`border-r border-slate-400 ${cellPad}`}>
          <span className="text-slate-600">Samagra ID: </span>
          <strong className="font-mono font-medium text-slate-900">{stu.samagraId || '—'}</strong>
        </div>
        <div className={`border-r border-slate-400 ${cellPad}`}>
          <span className="text-slate-600">PEN: </span>
          <strong className="font-mono font-medium text-slate-900">{stu.pen || '—'}</strong>
        </div>
        <div className={cellPad}>
          <span className="text-slate-600">Apaar ID: </span>
          <strong className="font-mono font-medium text-slate-900">{stu.apaarId || '—'}</strong>
        </div>
      </div>
    </div>
  );
}

function GradeScaleTable({ compact = false }: { compact?: boolean }) {
  const pad = compact ? 'px-1 py-0.5' : 'px-1.5 py-1';
  return (
    <div>
      <p className="mb-0.5 text-[9px] font-bold uppercase tracking-wider text-slate-600">
        Grading Scale Reference
      </p>
      <table className="w-full border-collapse border border-slate-700 text-center text-[9px] tabular-nums leading-tight">
        <thead className="bg-slate-100 font-bold text-slate-900">
          <tr>
            {GRADE_SCHEDULE.map((g) => (
              <th key={g.grade} className={`border border-slate-700 ${pad}`}>
                {g.grade}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            {GRADE_SCHEDULE.map((g) => (
              <td key={g.grade} className={`border border-slate-700 ${pad} font-mono text-[8px]`}>
                {g.rangeLabel.replace(' To ', '-')}
              </td>
            ))}
          </tr>
          <tr className="bg-slate-50/70 text-[7.5px] font-semibold text-slate-600">
            {GRADE_SCHEDULE.map((g) => (
              <td key={g.grade} className={`border border-slate-700 ${pad}`}>
                {g.remark}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function MarksheetSignatureFooter({
  headOfSchool,
  examInCharge,
  issueDate,
}: {
  headOfSchool?: string;
  examInCharge?: string;
  issueDate: string;
}) {
  return (
    <div className="mt-7">
      <div className="grid grid-cols-4 items-end gap-2 text-[10.5px] font-semibold text-slate-900">
        <div className="text-left">Class Teacher</div>
        <div className="text-center text-[9px] font-medium text-slate-600">
          Printed - <span className="font-mono">{issueDate}</span>
        </div>
        <div className="text-center">
          Exam In-Charge
          {examInCharge ? (
            <span className="block text-[8.5px] font-normal text-slate-600">({examInCharge})</span>
          ) : null}
        </div>
        <div className="text-right">
          Head Of School
          {headOfSchool ? (
            <span className="block text-[8.5px] font-normal text-slate-600">({headOfSchool})</span>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function EmptyStudentNotice() {
  return (
    <div className="rounded-lg border border-slate-200 bg-white py-12 text-center text-xs text-slate-500">
      No students enrolled yet. Add students in the Students tab first.
    </div>
  );
}
