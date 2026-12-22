import { useMemo } from 'react';
import type { SchoolWorkspace } from '../../types/school';
import { GRADE_SCHEDULE, type computeAnnualWeightageResults } from '../../utils/resultEngine';
import { isValidSchoolLogoUrl } from './SchoolLogoUploader';

interface AnnualResultA3SheetProps {
  rows: ReturnType<typeof computeAnnualWeightageResults>;
  workspace: SchoolWorkspace;
}

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function formatPrintDate(date: Date): string {
  const day = String(date.getDate()).padStart(2, '0');
  const mon = MONTH_SHORT[date.getMonth()] ?? 'Jan';
  const year = date.getFullYear();
  return `${day}-${mon}-${year}`;
}

function formatDob(raw: string): string {
  if (!raw) return '';
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    return `${match[3]}-${match[2]}-${match[1]}`;
  }
  return raw;
}

function fmtCompact(val: number | undefined | null): string {
  if (typeof val !== 'number' || Number.isNaN(val)) return '0';
  if (Number.isInteger(val)) return String(val);
  return val.toFixed(1).replace(/\.0$/, '');
}

const GRADE_HEADER_LABELS: Record<string, string> = {
  'A+': '(86%-100%)',
  A: '(76%-85%)',
  'B+': '(66%-75%)',
  B: '(56%-65%)',
  'C+': '(51%-55%)',
  C: '(45%-50%)',
  D: '(33%-44%)',
  E: '(<33%)',
};

function VerticalLabel({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`mx-auto inline-block whitespace-nowrap leading-none ${className}`}
      style={{
        writingMode: 'vertical-rl',
        transform: 'rotate(180deg)',
      }}
    >
      {children}
    </div>
  );
}

export function AnnualResultA3Sheet({ rows, workspace }: AnnualResultA3SheetProps) {
  const { profile, mainSubjects, marksSetting } = workspace;
  const subjectCount = Math.max(1, mainSubjects.length);

  // Suppress blank student rows automatically for clean BRC submission
  const visibleRows = useMemo(
    () => rows.filter((r) => r.student.rollNo.trim() !== '' || r.student.name.trim() !== ''),
    [rows],
  );

  const summary = useMemo(() => {
    const enrolled = visibleRows.length;
    const appeared = visibleRows.filter((r) => r.appeared).length;
    const pass = visibleRows.filter((r) => r.result === 'Pass').length;
    const fail = visibleRows.filter((r) => r.result === 'Fail').length;
    return {
      enrolled,
      appeared,
      absent: Math.max(0, enrolled - appeared),
      pass,
      fail,
    };
  }, [visibleRows]);

  const gradeCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const g of GRADE_SCHEDULE) map[g.grade] = 0;
    for (const r of visibleRows) {
      if (r.grade && map[r.grade] !== undefined) {
        map[r.grade] += 1;
      }
    }
    return map;
  }, [visibleRows]);

  const monthlyMaxTotal = Math.max(60, marksSetting.monthlyMax * 3);
  const hyMaxTotal = Math.max(1, marksSetting.halfYearlyWrittenMax + marksSetting.halfYearlyOralMax);
  const annWrittenMax = Math.max(1, marksSetting.annualWrittenMax);
  const annProjectMax = Math.max(1, marksSetting.annualProjectMax);

  const personalColCount = 13;
  const monthlyColCount = mainSubjects.length * 2 + 1;
  const hyColCount = mainSubjects.length * 2 + 1;
  const annWrittenColCount = mainSubjects.length + 1;
  const annProjectColCount = mainSubjects.length * 2 + 1;
  const tailColCount = 3;
  const totalCols =
    personalColCount +
    monthlyColCount +
    hyColCount +
    annWrittenColCount +
    annProjectColCount +
    tailColCount;

  const classLabel = `${profile.className || '—'}${profile.stream ? ` (${profile.stream})` : ''}`;
  const printedDate = formatPrintDate(new Date());

  return (
    <div
      className="print-sheet a3-brc-sheet rounded-lg border border-slate-300 bg-white p-2.5 text-slate-900"
      data-print-size="A3"
      data-print-orientation="landscape"
    >
      {/* On-screen guidance bar (excluded from print/PDF) */}
      <div className="no-print mb-2 flex flex-wrap items-center justify-between gap-2 rounded border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] text-emerald-950">
        <span>
          Official <strong>A3 Landscape (420 × 297 mm)</strong> BRC submission format ({totalCols} columns · blank rows hidden automatically).
        </span>
        <span className="font-mono text-[10px] text-emerald-900">
          {visibleRows.length} student{visibleRows.length === 1 ? '' : 's'} shown
        </span>
      </div>

      {/* Horizontal scroll wrapper on screen; automatically unclipped when printing/exporting PDF */}
      <div className="overflow-x-auto">
        <div className="min-w-[1440px]">
          {/* TOP HEADER BAND: 3 blocks side by side matching official template */}
          <div className="mb-1.5 grid grid-cols-12 items-end gap-2">
            {/* Left Block: School Details Grid */}
            <div className="col-span-6">
              <table className="w-full border-collapse border border-slate-900 text-[9px] leading-tight">
                <thead>
                  <tr>
                    <th
                      colSpan={3}
                      className="relative border border-slate-900 bg-slate-100 px-2 py-0.5 text-center text-[11px] font-bold tracking-wide text-slate-900 uppercase"
                    >
                      {isValidSchoolLogoUrl(profile.logoUrl) && (
                        <img
                          src={profile.logoUrl}
                          alt={`${profile.schoolName || 'School'} logo`}
                          referrerPolicy="no-referrer"
                          className="absolute left-1.5 top-1/2 h-4 w-4 -translate-y-1/2 object-contain"
                        />
                      )}
                      ANNUAL RESULT SHEET {profile.session || '2026-27'}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td colSpan={2} className="border border-slate-900 px-1.5 py-0.5">
                      <span className="text-slate-700">School Name - </span>
                      <strong className="font-bold uppercase">{profile.schoolName || '—'}</strong>
                    </td>
                    <td className="w-[34%] border border-slate-900 px-1.5 py-0.5">
                      <span className="text-slate-700">Dise Code - </span>
                      <strong className="font-mono font-bold">{profile.diseCode || ''}</strong>
                    </td>
                  </tr>
                  <tr>
                    <td className="w-[30%] border border-slate-900 px-1.5 py-0.5">
                      <span className="text-slate-700">Block - </span>
                      <strong className="font-semibold uppercase">{profile.block || ''}</strong>
                    </td>
                    <td className="w-[36%] border border-slate-900 px-1.5 py-0.5">
                      <span className="text-slate-700">District - </span>
                      <strong className="font-semibold uppercase">{profile.district || ''}</strong>
                    </td>
                    <td className="border border-slate-900 px-1.5 py-0.5">
                      <span className="text-slate-700">School Category - </span>
                      <strong className="font-semibold">{profile.schoolCategory || ''}</strong>
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-900 px-1.5 py-0.5">
                      <span className="text-slate-700">Sankul - </span>
                      <strong className="font-semibold uppercase">{profile.sankul || ''}</strong>
                    </td>
                    <td colSpan={2} className="border border-slate-900 px-1.5 py-0.5">
                      <span className="text-slate-700">Assembly Constituency - </span>
                      <strong className="font-semibold uppercase">
                        {profile.assemblyConstituency || ''}
                      </strong>
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-900 px-1.5 py-0.5">
                      <span className="text-slate-700">Class - </span>
                      <strong className="font-bold">{classLabel}</strong>
                    </td>
                    <td className="border border-slate-900 px-1.5 py-0.5">
                      <span className="text-slate-700">Medium - </span>
                      <strong className="font-semibold uppercase">{profile.medium || ''}</strong>
                    </td>
                    <td className="border border-slate-900 px-1.5 py-0.5">
                      <span className="text-slate-700">Academic Session - </span>
                      <strong className="font-mono font-bold">{profile.session || '2026-27'}</strong>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Middle Block: Students Summary */}
            <div className="col-span-2">
              <table className="w-full border-collapse border border-slate-900 text-center text-[8.5px] leading-tight tabular-nums">
                <thead>
                  <tr>
                    <th
                      colSpan={5}
                      className="border border-slate-900 bg-slate-100 px-1 py-0.5 font-bold text-slate-900"
                    >
                      Students Summary
                    </th>
                  </tr>
                  <tr className="text-[7.5px] font-semibold">
                    <th className="border border-slate-900 px-1 py-0.5">Enrolled</th>
                    <th className="border border-slate-900 px-1 py-0.5">Appeared</th>
                    <th className="border border-slate-900 px-1 py-0.5">Absent</th>
                    <th className="border border-slate-900 px-1 py-0.5">Pass</th>
                    <th className="border border-slate-900 px-1 py-0.5">Fail</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="font-mono text-[10px] font-bold">
                    <td className="border border-slate-900 px-1 py-1">{summary.enrolled}</td>
                    <td className="border border-slate-900 px-1 py-1">{summary.appeared}</td>
                    <td className="border border-slate-900 px-1 py-1">{summary.absent}</td>
                    <td className="border border-slate-900 px-1 py-1">{summary.pass}</td>
                    <td className="border border-slate-900 px-1 py-1">{summary.fail}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Right Block: Title + Grade Wise Summary + Printed Date */}
            <div className="col-span-4 flex flex-col gap-0.5">
              <div className="text-right leading-none">
                <span className="text-[12px] font-bold tracking-tight text-slate-900 uppercase">
                  ANNUAL RESULT SHEET {profile.session || '2026-27'}
                </span>{' '}
                <span className="text-[8.5px] font-medium text-slate-700">
                  (Computer Generated)
                </span>
              </div>
              <table className="w-full border-collapse border border-slate-900 text-center text-[7.5px] leading-tight tabular-nums">
                <thead>
                  <tr>
                    <th
                      colSpan={8}
                      className="border border-slate-900 bg-slate-100 px-1 py-0.5 text-[8.5px] font-bold text-slate-900"
                    >
                      Grade Wise Summary
                    </th>
                  </tr>
                  <tr className="text-[6.8px] font-semibold">
                    {GRADE_SCHEDULE.map((g) => (
                      <th key={g.grade} className="border border-slate-900 px-0.5 py-0.5">
                        <span className="text-[8px] font-bold">{g.grade}</span>{' '}
                        <span className="text-[6.2px] font-normal whitespace-nowrap">
                          {GRADE_HEADER_LABELS[g.grade]}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr className="font-mono text-[10px] font-bold">
                    {GRADE_SCHEDULE.map((g) => (
                      <td key={g.grade} className="border border-slate-900 px-0.5 py-1">
                        {gradeCounts[g.grade] ?? 0}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
              <div className="text-right text-[7.5px] text-slate-700">
                Printed - <span className="font-mono font-semibold">{printedDate}</span>
              </div>
            </div>
          </div>

          {/* MAIN MULTI-ROW GROUPED TABLE */}
          <table className="a3-main-table w-full border-collapse border border-slate-900 text-[7.5px] leading-tight tabular-nums">
            <thead>
              {/* Header Row 1: Evaluation Section Groups */}
              <tr className="bg-slate-100 text-[8px] font-bold text-slate-900 uppercase">
                <th
                  colSpan={personalColCount}
                  className="border border-slate-900 px-1 py-1 text-center"
                >
                  STUDENTS PERSONAL INFORMATION
                </th>
                <th
                  colSpan={monthlyColCount}
                  className="border border-slate-900 px-1 py-1 text-center"
                >
                  MONTHLY EVALUATION
                </th>
                <th
                  colSpan={hyColCount}
                  className="border border-slate-900 px-1 py-1 text-center"
                >
                  HALF YEARLY EVALUATION
                </th>
                <th
                  colSpan={annWrittenColCount}
                  className="border border-slate-900 px-1 py-1 text-center"
                >
                  ANNUAL EVALUATION (WRITTEN)
                </th>
                <th
                  colSpan={annProjectColCount}
                  className="border border-slate-900 px-1 py-1 text-center"
                >
                  ANNUAL EVALUATION (PROJECT)
                </th>
                <th
                  rowSpan={3}
                  className="w-[20px] border border-slate-900 bg-slate-100 px-[1px] py-1 text-center align-middle"
                >
                  <VerticalLabel className="text-[7px] font-bold tracking-tight">
                    FINAL RESULT
                    <br />
                    (WEIGHTAGE-100%)
                  </VerticalLabel>
                </th>
                <th
                  rowSpan={3}
                  className="w-[16px] border border-slate-900 bg-slate-100 px-[1px] py-1 text-center align-middle"
                >
                  <VerticalLabel className="text-[7.5px] font-bold">GRADE</VerticalLabel>
                </th>
                <th
                  rowSpan={3}
                  className="w-[24px] border border-slate-900 bg-slate-100 px-[1px] py-1 text-center align-middle"
                >
                  <VerticalLabel className="text-[6.5px] font-bold tracking-tight">
                    ATTENDANCE / SCHOOL
                    <br />
                    WORKING DAYS
                  </VerticalLabel>
                </th>
              </tr>

              {/* Header Row 2: Student Fields + Subject Names */}
              <tr className="bg-slate-50 text-[7px] font-bold text-slate-900">
                <th rowSpan={2} className="w-[18px] border border-slate-900 px-0.5 py-1 text-center">
                  S.
                  <br />
                  No.
                </th>
                <th rowSpan={2} className="w-[28px] border border-slate-900 px-0.5 py-1 text-center">
                  Roll
                  <br />
                  No.
                </th>
                <th rowSpan={2} className="w-[38px] border border-slate-900 px-0.5 py-1 text-center">
                  Scholar
                  <br />
                  No.
                </th>
                <th rowSpan={2} className="min-w-[82px] border border-slate-900 px-1 py-1 text-center">
                  Name Of Student
                </th>
                <th rowSpan={2} className="min-w-[74px] border border-slate-900 px-1 py-1 text-center">
                  Mother&apos;s Name
                </th>
                <th rowSpan={2} className="min-w-[74px] border border-slate-900 px-1 py-1 text-center">
                  Father&apos;s Name
                </th>
                <th rowSpan={2} className="w-[46px] border border-slate-900 px-0.5 py-1 text-center">
                  Date Of
                  <br />
                  Birth
                </th>
                <th rowSpan={2} className="w-[22px] border border-slate-900 px-0.5 py-1 text-center">
                  Gender
                </th>
                <th rowSpan={2} className="w-[30px] border border-slate-900 px-0.5 py-1 text-center">
                  Category
                </th>
                <th rowSpan={2} className="w-[46px] border border-slate-900 px-0.5 py-1 text-center">
                  Samagra ID
                </th>
                <th rowSpan={2} className="w-[54px] border border-slate-900 px-0.5 py-1 text-center">
                  Aadhaar No.
                </th>
                <th rowSpan={2} className="w-[48px] border border-slate-900 px-0.5 py-1 text-center">
                  PEN
                </th>
                <th rowSpan={2} className="w-[48px] border border-slate-900 px-0.5 py-1 text-center">
                  Apaar ID
                </th>

                {/* Monthly Evaluation Subjects */}
                {mainSubjects.map((sub) => (
                  <th
                    key={`m-${sub.id}`}
                    colSpan={2}
                    className="border border-slate-900 px-[1px] py-0.5 text-center text-[6px] font-bold leading-[1.05] break-words uppercase"
                  >
                    {sub.name}
                  </th>
                ))}
                <th
                  rowSpan={2}
                  className="w-[18px] border border-slate-900 bg-slate-100 px-[1px] py-1 text-center align-middle"
                >
                  <VerticalLabel className="text-[6px] font-bold">
                    GRAND TOTAL
                    <br />
                    (WEIGHTAGE)/{subjectCount}
                  </VerticalLabel>
                </th>

                {/* Half Yearly Evaluation Subjects */}
                {mainSubjects.map((sub) => (
                  <th
                    key={`hy-${sub.id}`}
                    colSpan={2}
                    className="border border-slate-900 px-[1px] py-0.5 text-center text-[6px] font-bold leading-[1.05] break-words uppercase"
                  >
                    {sub.name}
                  </th>
                ))}
                <th
                  rowSpan={2}
                  className="w-[18px] border border-slate-900 bg-slate-100 px-[1px] py-1 text-center align-middle"
                >
                  <VerticalLabel className="text-[6px] font-bold">
                    GRAND TOTAL
                    <br />
                    (WEIGHTAGE)/{subjectCount}
                  </VerticalLabel>
                </th>

                {/* Annual Evaluation (Written) Subjects */}
                {mainSubjects.map((sub) => (
                  <th
                    key={`aw-${sub.id}`}
                    className="w-[17px] border border-slate-900 px-[1px] py-1 text-center align-bottom"
                  >
                    <VerticalLabel className="text-[6px] font-bold uppercase">
                      {sub.name}
                    </VerticalLabel>
                  </th>
                ))}
                <th
                  rowSpan={2}
                  className="w-[18px] border border-slate-900 bg-slate-100 px-[1px] py-1 text-center align-middle"
                >
                  <VerticalLabel className="text-[6.2px] font-bold">
                    GRAND TOTAL/{subjectCount}
                  </VerticalLabel>
                </th>

                {/* Annual Evaluation (Project) Subjects */}
                {mainSubjects.map((sub) => (
                  <th
                    key={`ap-${sub.id}`}
                    colSpan={2}
                    className="border border-slate-900 px-[1px] py-0.5 text-center text-[6px] font-bold leading-[1.05] break-words uppercase"
                  >
                    {sub.name}
                  </th>
                ))}
                <th
                  rowSpan={2}
                  className="w-[18px] border border-slate-900 bg-slate-100 px-[1px] py-1 text-center align-middle"
                >
                  <VerticalLabel className="text-[6px] font-bold">
                    GRAND TOTAL
                    <br />
                    (WEIGHTAGE)/{subjectCount}
                  </VerticalLabel>
                </th>
              </tr>

              {/* Header Row 3: Obtained / Max / Weightage Sub-headers */}
              <tr className="bg-slate-50 text-[6px] font-semibold text-slate-800">
                {/* Monthly sub-columns */}
                {mainSubjects.map((sub) => (
                  <MonthlySubHeaders key={`ms-${sub.id}`} maxLabel={monthlyMaxTotal} pct="10%" />
                ))}

                {/* Half Yearly sub-columns */}
                {mainSubjects.map((sub) => (
                  <MonthlySubHeaders key={`hys-${sub.id}`} maxLabel={hyMaxTotal} pct="20%" />
                ))}

                {/* Annual Written sub-columns */}
                {mainSubjects.map((sub) => (
                  <th
                    key={`aws-${sub.id}`}
                    className="w-[17px] border border-slate-900 px-[1px] py-1 text-center align-bottom"
                  >
                    <VerticalLabel className="text-[5.8px] font-bold">
                      Max.-{annWrittenMax}
                    </VerticalLabel>
                  </th>
                ))}

                {/* Annual Project sub-columns */}
                {mainSubjects.map((sub) => (
                  <MonthlySubHeaders key={`aps-${sub.id}`} maxLabel={annProjectMax} pct="10%" />
                ))}
              </tr>

              {/* Header Row 4: Excel-style Column Index Numbers (1 .. totalCols) */}
              <tr className="bg-slate-200/80 text-center font-mono text-[6px] font-semibold text-slate-700">
                {Array.from({ length: totalCols }, (_, i) => (
                  <th key={`col-idx-${i + 1}`} className="border border-slate-900 px-0 py-[1px]">
                    {i + 1}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {visibleRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={totalCols}
                    className="border border-slate-900 py-8 text-center text-[11px] text-slate-500"
                  >
                    No students enrolled in Class {profile.className}
                    {profile.stream ? ` (${profile.stream})` : ''} yet. Add students in Student Data Sheet to populate this A3 Annual Result Sheet.
                  </td>
                </tr>
              ) : (
                visibleRows.map((r, idx) => {
                  const breakdownMap = new Map(
                    (r.annualBreakdown ?? []).map((b) => [b.subjectId, b]),
                  );

                  let monthlyWeightSum = 0;
                  let hyWeightSum = 0;
                  let annWrittenSum = 0;
                  let annProjectWeightSum = 0;

                  for (const sub of mainSubjects) {
                    const b = breakdownMap.get(sub.id);
                    if (b) {
                      monthlyWeightSum += b.monthlyWeightage;
                      hyWeightSum += b.halfYearlyWeightage;
                      annWrittenSum += b.annualWritten;
                      annProjectWeightSum += b.annualProjectWeightage;
                    }
                  }

                  const monthlyAvg = monthlyWeightSum / subjectCount;
                  const hyAvg = hyWeightSum / subjectCount;
                  const annWrittenAvg = annWrittenSum / subjectCount;
                  const annProjectAvg = annProjectWeightSum / subjectCount;

                  return (
                    <tr key={r.student.id} className="hover:bg-slate-50/70">
                      {/* 1–13: STUDENTS PERSONAL INFORMATION */}
                      <td className="border border-slate-900 px-[1px] py-1 text-center font-mono">
                        {idx + 1}
                      </td>
                      <td className="border border-slate-900 px-0.5 py-1 text-center font-mono font-semibold">
                        {r.student.rollNo}
                      </td>
                      <td className="border border-slate-900 px-0.5 py-1 text-center font-mono">
                        {r.student.scholarNo}
                      </td>
                      <td className="border border-slate-900 px-1 py-1 text-left font-semibold whitespace-nowrap">
                        {r.student.name}
                      </td>
                      <td className="border border-slate-900 px-1 py-1 text-left whitespace-nowrap">
                        {r.student.motherName}
                      </td>
                      <td className="border border-slate-900 px-1 py-1 text-left whitespace-nowrap">
                        {r.student.fatherName}
                      </td>
                      <td className="border border-slate-900 px-0.5 py-1 text-center font-mono whitespace-nowrap">
                        {formatDob(r.student.dob)}
                      </td>
                      <td className="border border-slate-900 px-0.5 py-1 text-center">
                        {r.student.gender}
                      </td>
                      <td className="border border-slate-900 px-0.5 py-1 text-center">
                        {r.student.category}
                      </td>
                      <td className="border border-slate-900 px-0.5 py-1 text-center font-mono whitespace-nowrap">
                        {r.student.samagraId}
                      </td>
                      <td className="border border-slate-900 px-0.5 py-1 text-center font-mono whitespace-nowrap">
                        {r.student.aadhaarNo}
                      </td>
                      <td className="border border-slate-900 px-0.5 py-1 text-center font-mono whitespace-nowrap">
                        {r.student.pen}
                      </td>
                      <td className="border border-slate-900 px-0.5 py-1 text-center font-mono whitespace-nowrap">
                        {r.student.apaarId}
                      </td>

                      {/* MONTHLY EVALUATION */}
                      {mainSubjects.map((sub) => {
                        const b = breakdownMap.get(sub.id);
                        return (
                          <MarkPairCells
                            key={`mc-${r.student.id}-${sub.id}`}
                            raw={b?.monthlyRaw ?? 0}
                            weight={b?.monthlyWeightage ?? 0}
                          />
                        );
                      })}
                      <td className="border border-slate-900 bg-slate-50 px-[1px] py-1 text-center font-mono font-bold">
                        {fmtCompact(monthlyAvg)}
                      </td>

                      {/* HALF YEARLY EVALUATION */}
                      {mainSubjects.map((sub) => {
                        const b = breakdownMap.get(sub.id);
                        return (
                          <MarkPairCells
                            key={`hyc-${r.student.id}-${sub.id}`}
                            raw={b?.halfYearlyRaw ?? 0}
                            weight={b?.halfYearlyWeightage ?? 0}
                          />
                        );
                      })}
                      <td className="border border-slate-900 bg-slate-50 px-[1px] py-1 text-center font-mono font-bold">
                        {fmtCompact(hyAvg)}
                      </td>

                      {/* ANNUAL EVALUATION (WRITTEN) */}
                      {mainSubjects.map((sub) => {
                        const b = breakdownMap.get(sub.id);
                        return (
                          <td
                            key={`awc-${r.student.id}-${sub.id}`}
                            className="border border-slate-900 px-[1px] py-1 text-center font-mono"
                          >
                            {fmtCompact(b?.annualWritten ?? 0)}
                          </td>
                        );
                      })}
                      <td className="border border-slate-900 bg-slate-50 px-[1px] py-1 text-center font-mono font-bold">
                        {fmtCompact(annWrittenAvg)}
                      </td>

                      {/* ANNUAL EVALUATION (PROJECT) */}
                      {mainSubjects.map((sub) => {
                        const b = breakdownMap.get(sub.id);
                        return (
                          <MarkPairCells
                            key={`apc-${r.student.id}-${sub.id}`}
                            raw={b?.annualProjectRaw ?? 0}
                            weight={b?.annualProjectWeightage ?? 0}
                          />
                        );
                      })}
                      <td className="border border-slate-900 bg-slate-50 px-[1px] py-1 text-center font-mono font-bold">
                        {fmtCompact(annProjectAvg)}
                      </td>

                      {/* FINAL RESULT, GRADE, ATTENDANCE */}
                      <td className="border border-slate-900 bg-slate-100 px-[1px] py-1 text-center font-mono font-bold">
                        {r.appeared ? `${fmtCompact(r.percentage)}%` : '—'}
                      </td>
                      <td className="border border-slate-900 bg-slate-50 px-[1px] py-1 text-center font-mono font-bold">
                        {r.grade || '—'}
                      </td>
                      <td className="border border-slate-900 px-[1px] py-1 text-center font-mono whitespace-nowrap">
                        {r.attendanceLabel || '—'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Official BRC Submission Signature Footer (visible on print/PDF) */}
      <div className="print-only mt-8 pt-4">
        <div className="grid grid-cols-4 gap-8 text-center text-[10px] text-slate-900">
          <div className="border-t border-slate-800 pt-1.5">
            <p className="font-bold">Class Teacher</p>
            <p className="text-[8.5px] text-slate-600">Signature &amp; Date</p>
          </div>
          <div className="border-t border-slate-800 pt-1.5">
            <p className="font-bold">Exam In-Charge</p>
            <p className="text-[8.5px] text-slate-600">
              {profile.examInCharge || 'Signature & Date'}
            </p>
          </div>
          <div className="border-t border-slate-800 pt-1.5">
            <p className="font-bold">Head of School / Principal</p>
            <p className="text-[8.5px] text-slate-600">
              {profile.headOfSchool || 'Signature, Seal & Date'}
            </p>
          </div>
          <div className="border-t border-slate-800 pt-1.5">
            <p className="font-bold">BRC Verification</p>
            <p className="text-[8.5px] text-slate-600">
              Block {profile.block || '—'} · Seal &amp; Sign
            </p>
          </div>
        </div>
        <p className="mt-3 text-center text-[8.5px] text-slate-600">
          Print this Annual Result Sheet on A-3 size paper (Landscape) for BRC submission. Blank rows are hidden automatically.
        </p>
      </div>
    </div>
  );
}

function MonthlySubHeaders({ maxLabel, pct }: { maxLabel: number; pct: string }) {
  return (
    <>
      <th className="w-[15px] border border-slate-900 px-[1px] py-1 text-center align-bottom">
        <div className="flex flex-col items-center justify-end gap-1">
          <VerticalLabel className="text-[5.5px] font-normal">Obtained</VerticalLabel>
          <VerticalLabel className="text-[5.5px] font-bold">Max.-{maxLabel}</VerticalLabel>
        </div>
      </th>
      <th className="w-[15px] border border-slate-900 px-[1px] py-1 text-center align-bottom">
        <div className="flex flex-col items-center justify-end gap-1">
          <VerticalLabel className="text-[5.5px] font-normal">Weightage</VerticalLabel>
          <VerticalLabel className="text-[5.5px] font-bold">{pct}</VerticalLabel>
        </div>
      </th>
    </>
  );
}

function MarkPairCells({ raw, weight }: { raw: number; weight: number }) {
  return (
    <>
      <td className="border border-slate-900 px-[1px] py-1 text-center font-mono">
        {fmtCompact(raw)}
      </td>
      <td className="border border-slate-900 bg-slate-50/70 px-[1px] py-1 text-center font-mono font-semibold">
        {fmtCompact(weight)}
      </td>
    </>
  );
}
