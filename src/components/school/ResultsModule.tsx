import { useMemo, useState } from 'react';
import { Check, Download, FileDown, Printer } from 'lucide-react';
import {
  ALL_RESULT_EXAMS,
  MONTHS,
  SCHOOL_CLASSES,
  SENIOR_STREAMS,
  TERM_EXAMS,
  type CertificateRecord,
  type ExamName,
  type MonthName,
  type ResultExamScope,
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
import { downloadPrintableHtml, exportPrintSheetsToPdf, triggerPrint } from '../../utils/printHelper';
import {
  computeAnnualWeightageResults,
  computeMonthlyResults,
  computeResultSummaryMatrix,
  computeResultsForScope,
  computeTermExamResults,
  exportSchoolDataToExcel,
} from '../../utils/resultEngine';
import { AnnualResultA3Sheet } from './AnnualResultA3Sheet';

interface ResultsModuleProps {
  workspace: SchoolWorkspace;
  students: StudentRecord[];
  marksMap: Record<string, StudentMarksRecord>;
  certificates: CertificateRecord[];
  activeClass: string;
  activeStream: string;
  onSelectClassStream: (className: string, stream?: string) => void;
}

type ResultTab = 'annual' | 'exams' | 'monthly' | 'merit' | 'supplementary' | 'summary';

export function ResultsModule({
  workspace,
  students,
  marksMap,
  certificates,
  activeClass,
  activeStream,
  onSelectClassStream,
}: ResultsModuleProps) {
  const [tab, setTab] = useState<ResultTab>('annual');
  const [selectedMonth, setSelectedMonth] = useState<MonthName>('August');
  const [selectedExam, setSelectedExam] = useState<ExamName>('Quarterly');
  const [selectedScope, setSelectedScope] = useState<ResultExamScope>('Annual (Final)');
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [exportingA3Pdf, setExportingA3Pdf] = useState(false);

  const effectiveWorkspace = useMemo(
    () => getEffectiveClassWorkspace(workspace, activeClass, activeStream),
    [workspace, activeClass, activeStream],
  );

  const classStudents = useMemo(
    () => filterStudentsByClassAndStream(students, activeClass, activeStream),
    [students, activeClass, activeStream],
  );

  const monthlyResults = useMemo(
    () => computeMonthlyResults(classStudents, marksMap, effectiveWorkspace, selectedMonth),
    [classStudents, marksMap, effectiveWorkspace, selectedMonth],
  );

  const examResults = useMemo(
    () => computeTermExamResults(classStudents, marksMap, effectiveWorkspace, selectedExam),
    [classStudents, marksMap, effectiveWorkspace, selectedExam],
  );

  const annualResults = useMemo(
    () => computeAnnualWeightageResults(classStudents, marksMap, effectiveWorkspace),
    [classStudents, marksMap, effectiveWorkspace],
  );

  const scopeResults = useMemo(
    () => computeResultsForScope(classStudents, marksMap, effectiveWorkspace, selectedScope),
    [classStudents, marksMap, effectiveWorkspace, selectedScope],
  );

  const meritRows = useMemo(() => {
    return [...scopeResults]
      .filter((r) => r.grandTotal > 0)
      .sort((a, b) => b.grandTotal - a.grandTotal);
  }, [scopeResults]);

  const supplementaryRows = useMemo(() => {
    return scopeResults.filter((r) => r.supplementarySubjects.length > 0);
  }, [scopeResults]);

  const summaryMatrix = useMemo(
    () => computeResultSummaryMatrix(scopeResults),
    [scopeResults],
  );

  const activeAddSubjects = effectiveWorkspace.additionalSubjects.filter((s) => s.name.trim() !== '');
  const printTitle = `${effectiveWorkspace.profile.schoolName}_${effectiveWorkspace.profile.className}_${tab}`;

  return (
    <div className="flex flex-col gap-5">
      <div className="no-print flex flex-col gap-3 border-b border-slate-200 pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Result Registers & Analytics</h1>
          <p className="mt-0.5 text-xs text-slate-600">
            Class {effectiveWorkspace.profile.className}
            {effectiveWorkspace.profile.stream ? ` (${effectiveWorkspace.profile.stream})` : ''} · Monthly, Term Exam, Annual Weightage (10/20/60/10%), Merit, Supplementary, and Demographic Summary sheets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {actionNotice && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800">
              <Check className="h-3.5 w-3.5" />
              {actionNotice}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              const filename = exportSchoolDataToExcel(
                effectiveWorkspace,
                classStudents,
                marksMap,
                certificates,
              );
              setActionNotice(`Exported ${filename}`);
              window.setTimeout(() => setActionNotice(null), 3000);
            }}
            className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export .xlsx
          </button>
          <button
            type="button"
            onClick={() => {
              const pageSize = tab === 'annual' ? 'A3' : 'A4';
              downloadPrintableHtml(printTitle, undefined, pageSize);
              setActionNotice(`Saved ${pageSize} print-ready HTML file`);
              window.setTimeout(() => setActionNotice(null), 3000);
            }}
            className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <FileDown className="h-3.5 w-3.5" />
            Save Print File{tab === 'annual' ? ' (A3)' : ''}
          </button>
          {tab === 'annual' && (
            <button
              type="button"
              disabled={exportingA3Pdf}
              onClick={() => {
                setExportingA3Pdf(true);
                void exportPrintSheetsToPdf(`${printTitle}_A3_BRC`, undefined, 'A3')
                  .then((filename) => {
                    setActionNotice(`Downloaded ${filename} (A3 Landscape)`);
                    window.setTimeout(() => setActionNotice(null), 3500);
                  })
                  .catch((err) => {
                    setActionNotice(
                      err instanceof Error ? err.message : 'Unable to generate A3 PDF.',
                    );
                    window.setTimeout(() => setActionNotice(null), 4000);
                  })
                  .finally(() => setExportingA3Pdf(false));
              }}
              className="inline-flex h-10 items-center gap-2 rounded-md border border-emerald-700 bg-emerald-50 px-3.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-60 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              {exportingA3Pdf ? 'Generating A3 PDF...' : 'A3 PDF (BRC)'}
            </button>
          )}
          <button
            type="button"
            onClick={() => triggerPrint(printTitle, undefined, tab === 'annual' ? 'A3' : 'A4')}
            className="inline-flex h-10 items-center gap-2 rounded-md bg-emerald-800 px-4 text-xs font-medium text-white hover:bg-emerald-900 whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" />
            {tab === 'annual' ? 'Print A3 (BRC)' : 'Print / Save PDF'}
          </button>
        </div>
      </div>

      {/* Sub-navigation + Class/Stream & Period Selector */}
      <div className="no-print flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-2 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex max-w-full flex-nowrap overflow-x-auto sm:flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
          {(
            [
              { id: 'annual', label: 'Annual Result Sheet' },
              { id: 'exams', label: 'Exams Result Sheet' },
              { id: 'monthly', label: 'Monthly Result Sheet' },
              { id: 'merit', label: 'Merit List' },
              { id: 'supplementary', label: 'Supplementary List' },
              { id: 'summary', label: 'Result Summary' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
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
              value={activeClass}
              onChange={(e) => onSelectClassStream(e.target.value, activeStream)}
              aria-label="Select Class for Results"
              className="h-8 rounded border border-slate-200 bg-slate-50 px-2 text-xs font-semibold text-slate-900"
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
                aria-label="Select Stream for Results"
                className="h-8 rounded border border-slate-200 bg-slate-50 px-2 text-xs font-semibold text-emerald-900"
              >
                {SENIOR_STREAMS.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </label>
          )}

          {tab === 'monthly' && (
            <label className="flex items-center gap-2">
              <span className="font-medium text-slate-600">Month</span>
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value as MonthName)}
                className="h-8 rounded border border-slate-200 bg-slate-50 px-2 text-xs text-slate-900"
              >
                {MONTHS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
          )}

          {tab === 'exams' && (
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

          {(tab === 'merit' || tab === 'supplementary' || tab === 'summary') && (
            <label className="flex items-center gap-2">
              <span className="font-medium text-slate-600">Exam Scope</span>
              <select
                value={selectedScope}
                onChange={(e) => setSelectedScope(e.target.value as ResultExamScope)}
                className="h-8 rounded border border-slate-200 bg-slate-50 px-2 text-xs text-slate-900"
              >
                {ALL_RESULT_EXAMS.map((ex) => (
                  <option key={ex} value={ex}>
                    {ex}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </div>

      {/* Annual Result Sheet (Official A3 Landscape — BRC Submission Format) */}
      {tab === 'annual' && (
        <AnnualResultA3Sheet rows={annualResults} workspace={effectiveWorkspace} />
      )}

      {/* Exams Result Sheet */}
      {tab === 'exams' && (
        <div
          className="print-sheet overflow-hidden rounded-lg border border-slate-200 bg-white"
          data-print-orientation="landscape"
        >
          <div className="border-b border-slate-200 px-4 py-3">
            <h2 className="text-sm font-semibold text-slate-900">
              {effectiveWorkspace.profile.schoolName} — {selectedExam} Examination Result Sheet · Class{' '}
              {effectiveWorkspace.profile.className}
              {effectiveWorkspace.profile.stream ? ` (${effectiveWorkspace.profile.stream})` : ''} ({effectiveWorkspace.profile.session})
            </h2>
            <p className="text-xs text-slate-500">
              DISE: {effectiveWorkspace.profile.diseCode} · Medium: {effectiveWorkspace.profile.medium} · Total Enrolled: {examResults.length}
            </p>
          </div>
          <ResultTable
            rows={examResults}
            workspace={effectiveWorkspace}
            showAdditional={activeAddSubjects.length > 0}
            showSupplementary
          />
        </div>
      )}

      {/* Monthly Result Sheet */}
      {tab === 'monthly' && (
        <div
          className="print-sheet overflow-hidden rounded-lg border border-slate-200 bg-white"
          data-print-orientation="landscape"
        >
          <div className="border-b border-slate-200 px-4 py-3">
            <h2 className="text-sm font-semibold text-slate-900">
              {effectiveWorkspace.profile.schoolName} — Monthly Result Sheet ({selectedMonth}) · Class{' '}
              {effectiveWorkspace.profile.className}
              {effectiveWorkspace.profile.stream ? ` (${effectiveWorkspace.profile.stream})` : ''} ({effectiveWorkspace.profile.session})
            </h2>
            <p className="text-xs text-slate-500">
              DISE: {effectiveWorkspace.profile.diseCode} · Medium: {effectiveWorkspace.profile.medium} · Total Enrolled: {monthlyResults.length}
            </p>
          </div>
          <ResultTable
            rows={monthlyResults}
            workspace={effectiveWorkspace}
            showAdditional={activeAddSubjects.length > 0}
            showSupplementary={false}
          />
        </div>
      )}

      {/* Merit List */}
      {tab === 'merit' && (
        <div
          className="print-sheet overflow-hidden rounded-lg border border-slate-200 bg-white"
          data-print-orientation="landscape"
        >
          <div className="border-b border-slate-200 px-4 py-3">
            <h2 className="text-sm font-semibold text-slate-900">
              {effectiveWorkspace.profile.schoolName} — Merit List ({selectedScope}) · Class{' '}
              {effectiveWorkspace.profile.className}
              {effectiveWorkspace.profile.stream ? ` (${effectiveWorkspace.profile.stream})` : ''} ({effectiveWorkspace.profile.session})
            </h2>
            <p className="text-xs text-slate-500">
              DISE: {effectiveWorkspace.profile.diseCode} · Ranked Students: {meritRows.length}
            </p>
          </div>
          {meritRows.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              No marks entered yet for Class {effectiveWorkspace.profile.className} ({selectedScope}).
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs tabular-nums">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Rank</th>
                    <th className="px-4 py-2.5 font-medium">Roll No.</th>
                    <th className="px-4 py-2.5 font-medium">Name Of Student</th>
                    <th className="px-4 py-2.5 font-medium">Father's Name</th>
                    <th className="px-4 py-2.5 text-right font-medium">Max Marks</th>
                    <th className="px-4 py-2.5 text-right font-medium">Obtained</th>
                    <th className="px-4 py-2.5 text-right font-medium">Percentage</th>
                    <th className="px-4 py-2.5 font-medium">Grade</th>
                    <th className="px-4 py-2.5 font-medium">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {meritRows.map((r) => (
                    <tr key={r.student.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-mono font-bold text-emerald-800">
                        #{r.rank ?? '—'}
                      </td>
                      <td className="px-4 py-2.5 font-mono font-medium">{r.student.rollNo}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-900">{r.student.name}</td>
                      <td className="px-4 py-2.5 text-slate-600">{r.student.fatherName || '—'}</td>
                      <td className="px-4 py-2.5 text-right font-mono">{r.maxTotal}</td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold text-slate-900">
                        {r.grandTotal}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono">
                        {r.percentage.toFixed(2)}%
                      </td>
                      <td className="px-4 py-2.5 font-mono font-semibold">{r.grade}</td>
                      <td
                        className={`px-4 py-2.5 font-medium ${
                          r.result === 'Pass' ? 'text-emerald-800' : 'text-red-700'
                        }`}
                      >
                        {r.result}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Supplementary List */}
      {tab === 'supplementary' && (
        <div
          className="print-sheet overflow-hidden rounded-lg border border-slate-200 bg-white"
          data-print-orientation="portrait"
        >
          <div className="border-b border-slate-200 px-4 py-3">
            <h2 className="text-sm font-semibold text-slate-900">
              {effectiveWorkspace.profile.schoolName} — Supplementary List ({selectedScope}) · Class{' '}
              {effectiveWorkspace.profile.className}
              {effectiveWorkspace.profile.stream ? ` (${effectiveWorkspace.profile.stream})` : ''}
            </h2>
            <p className="text-xs text-slate-500">
              DISE: {effectiveWorkspace.profile.diseCode} · Session: {effectiveWorkspace.profile.session} · Total: {supplementaryRows.length} students
            </p>
          </div>
          {supplementaryRows.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              No students require supplementary exams in {selectedScope}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Roll No.</th>
                    <th className="px-4 py-2.5 font-medium">Name Of Student</th>
                    <th className="px-4 py-2.5 font-medium">Father's Name</th>
                    <th className="px-4 py-2.5 font-medium">Supplementary Subjects</th>
                    <th className="px-4 py-2.5 text-right font-medium">Grand Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {supplementaryRows.map((r) => (
                    <tr key={r.student.id}>
                      <td className="px-4 py-2.5 font-mono font-semibold">{r.student.rollNo}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-900">{r.student.name}</td>
                      <td className="px-4 py-2.5 text-slate-600">{r.student.fatherName || '—'}</td>
                      <td className="px-4 py-2.5 font-medium text-red-700">
                        {r.supplementarySubjects.join(', ')}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {r.grandTotal} / {r.maxTotal}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Result Summary (Demographic Matrix) */}
      {tab === 'summary' && (
        <div className="print-sheet flex flex-col gap-6" data-print-orientation="landscape">
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-4 py-3">
              <h2 className="text-sm font-semibold text-slate-900">
                Result Summary Abstract — {selectedScope} ({workspace.profile.schoolName})
              </h2>
              <p className="text-xs text-slate-500">
                Category & gender breakdown across SC, ST, OBC, and General students.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse border border-slate-200 text-center text-xs tabular-nums">
                <thead className="bg-slate-50 text-slate-700">
                  <tr>
                    <th rowSpan={2} className="border border-slate-200 px-3 py-2 text-left font-semibold">
                      Particulars
                    </th>
                    <th colSpan={5} className="border border-slate-200 px-2 py-1.5 font-semibold">
                      Girls
                    </th>
                    <th colSpan={5} className="border border-slate-200 px-2 py-1.5 font-semibold">
                      Boys
                    </th>
                    <th colSpan={5} className="border border-slate-200 px-2 py-1.5 font-semibold">
                      Grand Total
                    </th>
                  </tr>
                  <tr className="text-[11px]">
                    {['Girls', 'Boys', 'Grand'].map((grp) => (
                      <CategoryHeaders key={grp} />
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[...summaryMatrix.rows, ...summaryMatrix.gradeRows].map((row) => (
                    <tr key={row.label} className="hover:bg-slate-50/70">
                      <td className="border border-slate-200 px-3 py-2 text-left font-medium text-slate-900 whitespace-nowrap">
                        {row.label}
                      </td>
                      <CategoryCells counts={row.girls} />
                      <CategoryCells counts={row.boys} />
                      <CategoryCells counts={row.grandTotal} bold />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ResultTable({
  rows,
  workspace,
  showAdditional,
  showSupplementary,
}: {
  rows: ReturnType<typeof computeAnnualWeightageResults>;
  workspace: SchoolWorkspace;
  showAdditional: boolean;
  showSupplementary: boolean;
}) {
  const activeAdd = workspace.additionalSubjects.filter((s) => s.name.trim() !== '');

  if (rows.length === 0) {
    return (
      <div className="py-12 text-center text-xs text-slate-500">
        No students enrolled yet. Add students to compute results.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-xs tabular-nums">
        <thead className="border-b border-slate-300 bg-slate-50 text-slate-700">
          <tr>
            <th className="border border-slate-200 px-2 py-2 font-semibold">Roll</th>
            <th className="border border-slate-200 px-2.5 py-2 font-semibold whitespace-nowrap">
              Student Name
            </th>
            {workspace.mainSubjects.map((sub) => (
              <th
                key={sub.id}
                className="border border-slate-200 px-2 py-2 text-right font-semibold"
              >
                {sub.name}
              </th>
            ))}
            <th className="border border-slate-200 px-2 py-2 text-right font-bold text-slate-900 whitespace-nowrap">
              Total
            </th>
            {showAdditional &&
              activeAdd.map((add) => (
                <th
                  key={add.id}
                  className="border border-slate-200 px-2 py-2 text-right font-medium text-slate-500"
                >
                  {add.name}
                </th>
              ))}
            <th className="border border-slate-200 px-2 py-2 text-right font-semibold">%</th>
            <th className="border border-slate-200 px-1.5 py-2 font-semibold text-center">Grd</th>
            <th className="border border-slate-200 px-2 py-2 font-semibold">Result</th>
            <th className="border border-slate-200 px-1.5 py-2 text-right font-semibold">Rank</th>
            <th className="border border-slate-200 px-2 py-2 text-right font-semibold whitespace-nowrap">
              Att.
            </th>
            {showSupplementary && (
              <th className="border border-slate-200 px-2 py-2 font-semibold">Supplementary</th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {rows.map((r) => (
            <tr key={r.student.id} className="hover:bg-slate-50/70">
              <td className="border border-slate-200 px-2 py-1.5 font-mono font-semibold text-slate-900">
                {r.student.rollNo}
              </td>
              <td className="border border-slate-200 px-2.5 py-1.5 font-medium text-slate-900 whitespace-nowrap">
                {r.student.name}
              </td>
              {workspace.mainSubjects.map((sub) => (
                <td
                  key={sub.id}
                  className="border border-slate-200 px-2 py-1.5 text-right font-mono text-slate-700"
                >
                  {r.subjectScores[sub.id] ?? 0}
                </td>
              ))}
              <td className="border border-slate-200 px-2 py-1.5 text-right font-mono font-bold text-slate-900">
                {r.grandTotal}
              </td>
              {showAdditional &&
                activeAdd.map((add) => (
                  <td
                    key={add.id}
                    className="border border-slate-200 px-2 py-1.5 text-right font-mono text-slate-500"
                  >
                    {r.additionalScores[add.id] ?? 0}
                  </td>
                ))}
              <td className="border border-slate-200 px-2 py-1.5 text-right font-mono whitespace-nowrap">
                {r.appeared ? `${r.percentage.toFixed(1)}%` : '—'}
              </td>
              <td className="border border-slate-200 px-1.5 py-1.5 text-center font-mono font-semibold">
                {r.grade || '—'}
              </td>
              <td
                className={`border border-slate-200 px-2 py-1.5 font-medium whitespace-nowrap ${
                  r.result === 'Pass'
                    ? 'text-emerald-800'
                    : r.result === 'Fail'
                      ? 'text-red-700'
                      : 'text-slate-400'
                }`}
              >
                {r.result || '—'}
              </td>
              <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono">
                {r.rank ?? '—'}
              </td>
              <td className="border border-slate-200 px-2 py-1.5 text-right font-mono text-slate-600 whitespace-nowrap">
                {r.attendanceLabel}
              </td>
              {showSupplementary && (
                <td className="border border-slate-200 px-2 py-1.5 text-red-700">
                  {r.supplementarySubjects.join(', ') || '—'}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CategoryHeaders() {
  return (
    <>
      <th className="border border-slate-200 px-1.5 py-1 font-medium">SC</th>
      <th className="border border-slate-200 px-1.5 py-1 font-medium">ST</th>
      <th className="border border-slate-200 px-1.5 py-1 font-medium">OBC</th>
      <th className="border border-slate-200 px-1.5 py-1 font-medium">GEN</th>
      <th className="border border-slate-200 bg-slate-100 px-1.5 py-1 font-semibold">Tot</th>
    </>
  );
}

function CategoryCells({
  counts,
  bold,
}: {
  counts: { SC: number; ST: number; OBC: number; 'GEN.': number; Total: number };
  bold?: boolean;
}) {
  return (
    <>
      <td className="border border-slate-200 px-1.5 py-1.5 font-mono">{counts.SC}</td>
      <td className="border border-slate-200 px-1.5 py-1.5 font-mono">{counts.ST}</td>
      <td className="border border-slate-200 px-1.5 py-1.5 font-mono">{counts.OBC}</td>
      <td className="border border-slate-200 px-1.5 py-1.5 font-mono">{counts['GEN.']}</td>
      <td
        className={`border border-slate-200 bg-slate-50 px-1.5 py-1.5 font-mono ${
          bold ? 'font-bold text-slate-900' : 'font-semibold text-slate-700'
        }`}
      >
        {counts.Total}
      </td>
    </>
  );
}
