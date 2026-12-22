import {
  MONTHS,
  SCHOOL_CLASSES,
  type SchoolWorkspace,
  type StudentMarksRecord,
  type StudentRecord,
} from '../../types/school';
import {
  computeGrade,
  GRADE_SCHEDULE,
  type ComputedStudentResult,
} from '../../utils/resultEngine';
import { isValidSchoolLogoUrl } from './SchoolLogoUploader';

interface ProgressCardA4Props {
  student: StudentRecord;
  workspace: SchoolWorkspace;
  result?: ComputedStudentResult;
  marks?: StudentMarksRecord;
  showAdditional: boolean;
  showRskTitle?: boolean;
  breakAfter?: boolean;
}

function fmtNum(val: number | undefined | null, decimals = 2): string {
  if (typeof val !== 'number' || Number.isNaN(val)) return '0';
  if (Number.isInteger(val)) return String(val);
  return val.toFixed(decimals).replace(/\.?0+$/, '');
}

function formatDob(raw: string): string {
  if (!raw) return '';
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return raw;
}

function formatPrintedDate(date: Date): string {
  const d = String(date.getDate()).padStart(2, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const y = date.getFullYear();
  return `${d}-${m}-${y}`;
}

function getNextClassLabel(className: string): string {
  const idx = (SCHOOL_CLASSES as readonly string[]).indexOf(className);
  if (idx === -1) return '';
  if (idx === SCHOOL_CLASSES.length - 1) return 'Passed Out';
  return SCHOOL_CLASSES[idx + 1] ?? '';
}

const GRADE_SCALE_DISPLAY = [
  { label: '86% >', grade: 'A+' },
  { label: '76% To 85%', grade: 'A' },
  { label: '66% To 75%', grade: 'B+' },
  { label: '56% To 65%', grade: 'B' },
  { label: '51% To 55%', grade: 'C+' },
  { label: '46% To 50%', grade: 'C' },
  { label: '33% To 45%', grade: 'D' },
  { label: '<33%', grade: 'E' },
];

export function ProgressCardA4({
  student,
  workspace,
  result,
  marks,
  showAdditional,
  showRskTitle = false,
  breakAfter = false,
}: ProgressCardA4Props) {
  const { profile, mainSubjects, additionalSubjects, coScholasticSubjects, marksSetting } =
    workspace;

  const activeAdd = additionalSubjects.filter((s) => s.name.trim() !== '');
  const coCurricular = coScholasticSubjects.filter((c) => c.category === 'Co-Curricular');
  const socialActivities = coScholasticSubjects.filter((c) => c.category === 'Social Activities');
  const coGrades = marks?.coScholastic?.Annual ?? {};

  // Show exact 3 rows by default in Additional section when showAdditional is true (matching template),
  // or adjust dynamically when more additional subjects exist.
  const displayAddRows = showAdditional
    ? activeAdd.length > 0
      ? activeAdd
      : []
    : [];

  // Dynamic vertical spacing adapts smoothly when subjects become fewer or more
  const coMaxCount = Math.max(coCurricular.length, socialActivities.length);
  const totalWeightRows = mainSubjects.length + displayAddRows.length + coMaxCount;
  const density: 'spacious' | 'normal' | 'compact' =
    totalWeightRows <= 13
      ? 'spacious'
      : totalWeightRows <= 17
        ? 'normal'
        : 'compact';

  const infoPy =
    density === 'spacious' ? 'py-[6.5px]' : density === 'normal' ? 'py-[5px]' : 'py-[2px]';
  const mainPy =
    density === 'spacious' ? 'py-[9px]' : density === 'normal' ? 'py-[6px]' : 'py-[2.5px]';
  const addPy =
    density === 'spacious' ? 'py-[7px]' : density === 'normal' ? 'py-[5px]' : 'py-[2px]';
  const coPy =
    density === 'spacious' ? 'py-[7px]' : density === 'normal' ? 'py-[5px]' : 'py-[2px]';
  const sectionGap =
    density === 'spacious' ? 'gap-3.5' : density === 'normal' ? 'gap-2.5' : 'gap-1.5';
  const bodyText =
    density === 'compact' ? 'text-[9.5px]' : 'text-[10.5px]';

  const monthlyMax = Math.max(60, marksSetting.monthlyMax * 3);
  const hyMax = Math.max(1, marksSetting.halfYearlyWrittenMax + marksSetting.halfYearlyOralMax);
  const annWrittenMax = Math.max(1, marksSetting.annualWrittenMax);
  const annProjectMax = Math.max(1, marksSetting.annualProjectMax);

  const breakdownMap = new Map((result?.annualBreakdown ?? []).map((b) => [b.subjectId, b]));
  const hasAnyMainMarks = Boolean(result?.appeared);

  // Totals for main academic table
  let sumMonthlyMax = 0;
  let sumMonthlyObt = 0;
  let sumHyMax = 0;
  let sumHyObt = 0;
  let sumAnnWrittenMax = 0;
  let sumAnnWrittenObt = 0;
  let sumAnnProjectMax = 0;
  let sumAnnProjectObt = 0;
  let sumMonthlyW = 0;
  let sumHyW = 0;
  let sumWrittenW = 0;
  let sumProjectW = 0;
  let sumFinalTotal = 0;

  const mainRows = mainSubjects.map((sub) => {
    const b = breakdownMap.get(sub.id);
    const mRaw = b?.monthlyRaw ?? 0;
    const mW = b?.monthlyWeightage ?? 0;
    const hRaw = b?.halfYearlyRaw ?? 0;
    const hW = b?.halfYearlyWeightage ?? 0;
    const aWriRaw = b?.annualWritten ?? 0;
    const aWriW = Number(((aWriRaw * 60) / annWrittenMax).toFixed(2));
    const aProjRaw = b?.annualProjectRaw ?? 0;
    const aProjW = b?.annualProjectWeightage ?? 0;
    const fTot = b?.finalTotal ?? 0;

    sumMonthlyMax += monthlyMax;
    sumMonthlyObt += mRaw;
    sumHyMax += hyMax;
    sumHyObt += hRaw;
    sumAnnWrittenMax += annWrittenMax;
    sumAnnWrittenObt += aWriRaw;
    sumAnnProjectMax += annProjectMax;
    sumAnnProjectObt += aProjRaw;
    sumMonthlyW += mW;
    sumHyW += hW;
    sumWrittenW += aWriW;
    sumProjectW += aProjW;
    sumFinalTotal += fTot;

    return {
      id: sub.id,
      name: sub.name,
      mRaw,
      mW,
      hRaw,
      hW,
      aWriRaw,
      aWriW,
      aProjRaw,
      aProjW,
      fTot,
      grade: b?.grade || '',
    };
  });

  // Additional subject rows computation
  const addRows = displayAddRows.map((add) => {
    let mSum = 0;
    let mCount = 0;
    for (const m of MONTHS) {
      const val = marks?.monthlyAdditional?.[m]?.[add.id];
      if (typeof val === 'number' && !Number.isNaN(val)) {
        mSum += val;
        mCount += 1;
      }
    }
    const mMax = marksSetting.additionalMonthlyMax * (mCount > 0 ? mCount : 0);
    const hyEntry = marks?.examAdditional?.['Half Yearly']?.[add.id];
    const hyObt =
      (typeof hyEntry?.written === 'number' ? hyEntry.written : 0) +
      (typeof hyEntry?.oral === 'number' ? hyEntry.oral : 0);
    const hyEntered =
      typeof hyEntry?.written === 'number' || typeof hyEntry?.oral === 'number';
    const annEntry = marks?.examAdditional?.Annual?.[add.id];
    const annObt =
      (typeof annEntry?.written === 'number' ? annEntry.written : 0) +
      (typeof annEntry?.oral === 'number' ? annEntry.oral : 0);
    const annEntered =
      typeof annEntry?.written === 'number' || typeof annEntry?.oral === 'number';

    const hyMaxAdd = hyEntered ? marksSetting.additionalExamMax : 0;
    const annMaxAdd = annEntered ? marksSetting.additionalExamMax : 0;
    const finalMax = mMax + hyMaxAdd + annMaxAdd;
    const finalObt = mSum + hyObt + annObt;
    const pct = finalMax > 0 ? (finalObt / finalMax) * 100 : 0;

    return {
      id: add.id,
      name: add.name,
      mMax,
      mObt: mCount > 0 ? mSum : null,
      hyMax: hyMaxAdd > 0 ? hyMaxAdd : null,
      hyObt: hyEntered ? hyObt : null,
      annMax: annMaxAdd > 0 ? annMaxAdd : null,
      annObt: annEntered ? annObt : null,
      finalMax,
      finalObt,
      grade: finalMax > 0 ? computeGrade(pct) : '',
    };
  });

  // Ensure blank rows match visual grid if fewer than 3 additional rows and showAdditional is true
  const addPlaceholdersCount =
    showAdditional && addRows.length < 3 && addRows.length > 0 ? 3 - addRows.length : 0;

  const classSectionLabel = `${student.className}${student.stream ? ` (${student.stream})` : ''}${student.section ? ` - ${student.section}` : ''}`;
  const promotedTo =
    result?.result === 'Pass' ? getNextClassLabel(student.className) : '';
  const printedDate = formatPrintedDate(new Date());

  return (
    <div
      data-print-size="A4"
      data-print-orientation="portrait"
      className={`print-sheet progress-card-a4 mx-auto flex min-h-[1120px] max-w-[794px] flex-col justify-between border-2 border-slate-900 bg-white p-3.5 text-slate-900 ${sectionGap} ${
        breakAfter ? 'print-break-after' : ''
      }`}
    >
      {/* 1. SCHOOL HEADER */}
      <div className="shrink-0 text-center">
        <div
          className={`relative ${
            isValidSchoolLogoUrl(profile.logoUrl) ? 'px-16 min-h-[54px] flex flex-col justify-center' : ''
          }`}
        >
          {isValidSchoolLogoUrl(profile.logoUrl) && (
            <img
              src={profile.logoUrl}
              alt={`${profile.schoolName || 'School'} logo`}
              referrerPolicy="no-referrer"
              className="absolute left-0 top-1/2 h-[52px] w-[52px] -translate-y-1/2 object-contain"
            />
          )}
          {showRskTitle && (
            <p className="text-[9.5px] font-bold uppercase tracking-[0.2em] text-slate-700">
              Rajya Shiksha Kendra (MP)
            </p>
          )}
          <h2 className="text-[20px] font-extrabold uppercase leading-tight tracking-wide text-slate-900">
            {profile.schoolName || 'YOUR SCHOOL NAME'}
          </h2>
          <p className="mt-0.5 text-[11px] font-medium text-slate-800">
            <span>
              Dise Code - <strong className="font-mono">{profile.diseCode || '—'}</strong>
            </span>
            <span className="mx-3">
              Contact - <strong className="font-mono">{profile.contact || '—'}</strong>
            </span>
            <span>
              Email - <strong>{profile.email || '—'}</strong>
            </span>
          </p>
        </div>
        <div className="mt-1 border-y-2 border-slate-900 py-0.5 text-[13px] font-extrabold uppercase tracking-wider text-slate-900">
          STUDENTS PROGRESS CARD (SESSION : {profile.session || '2026-27'})
        </div>
      </div>

      {/* 2. TOP ID STRIP (6 columns) */}
      <table className="shrink-0 w-full border-collapse border border-slate-900 text-center text-[10px] leading-tight">
        <thead>
          <tr className="bg-slate-50 font-semibold text-slate-900">
            <th className="w-[14%] border border-slate-900 px-1 py-1">Roll Number</th>
            <th className="w-[16%] border border-slate-900 px-1 py-1">Scholar Number</th>
            <th className="w-[17%] border border-slate-900 px-1 py-1">Samagra ID</th>
            <th className="w-[19%] border border-slate-900 px-1 py-1">Aadhaar No.</th>
            <th className="w-[17%] border border-slate-900 px-1 py-1">Pen</th>
            <th className="w-[17%] border border-slate-900 px-1 py-1">Apaar ID</th>
          </tr>
        </thead>
        <tbody>
          <tr className="font-mono text-[10.5px] font-bold">
            <td className="border border-slate-900 px-1 py-1 text-red-700 underline">
              {student.rollNo || '—'}
            </td>
            <td className="border border-slate-900 px-1 py-1">{student.scholarNo || ''}</td>
            <td className="border border-slate-900 px-1 py-1">{student.samagraId || ''}</td>
            <td className="border border-slate-900 px-1 py-1">{student.aadhaarNo || ''}</td>
            <td className="border border-slate-900 px-1 py-1">{student.pen || ''}</td>
            <td className="border border-slate-900 px-1 py-1">{student.apaarId || ''}</td>
          </tr>
        </tbody>
      </table>

      {/* 3. STUDENT PERSONAL INFORMATION + PASSPORT PHOTO BOX */}
      <div className="shrink-0 grid grid-cols-12 gap-3 items-stretch">
        <div className="col-span-10">
          <table className={`w-full border-collapse border border-slate-900 ${bodyText} leading-tight`}>
            <tbody>
              <tr>
                <td className={`w-[26%] border border-slate-900 px-2 ${infoPy} font-medium`}>
                  Name Of Student
                </td>
                <td colSpan={3} className={`border border-slate-900 px-2 ${infoPy} font-bold uppercase`}>
                  {student.name || ''}
                </td>
              </tr>
              <tr>
                <td className={`border border-slate-900 px-2 ${infoPy} font-medium`}>
                  Father&apos;s Name
                </td>
                <td colSpan={3} className={`border border-slate-900 px-2 ${infoPy} font-semibold uppercase`}>
                  {student.fatherName || ''}
                </td>
              </tr>
              <tr>
                <td className={`border border-slate-900 px-2 ${infoPy} font-medium`}>
                  Mother&apos;s Name
                </td>
                <td colSpan={3} className={`border border-slate-900 px-2 ${infoPy} font-semibold uppercase`}>
                  {student.motherName || ''}
                </td>
              </tr>
              <tr>
                <td className={`border border-slate-900 px-2 ${infoPy} font-medium`}>
                  Date Of Birth
                </td>
                <td colSpan={3} className={`border border-slate-900 px-2 ${infoPy} font-mono font-semibold`}>
                  {formatDob(student.dob)}
                </td>
              </tr>
              <tr>
                <td className={`border border-slate-900 px-2 ${infoPy} font-medium`}>
                  Class &amp; Section
                </td>
                <td className={`w-[28%] border border-slate-900 px-2 ${infoPy} font-semibold`}>
                  {classSectionLabel}
                </td>
                <td className={`w-[18%] border border-slate-900 px-2 ${infoPy} font-medium`}>
                  Medium
                </td>
                <td className={`border border-slate-900 px-2 ${infoPy} font-semibold uppercase`}>
                  {student.medium || profile.medium || ''}
                </td>
              </tr>
              <tr>
                <td className={`border border-slate-900 px-2 ${infoPy} font-medium`}>
                  Gender
                </td>
                <td className={`border border-slate-900 px-2 ${infoPy} font-semibold`}>
                  {student.gender || ''}
                </td>
                <td className={`border border-slate-900 px-2 ${infoPy} font-medium`}>
                  Category
                </td>
                <td className={`border border-slate-900 px-2 ${infoPy} font-semibold`}>
                  {student.category || ''}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="col-span-2 flex items-center justify-center border border-slate-900 bg-white text-[9.5px] text-slate-400">
          Photo
        </div>
      </div>

      {/* 4. EDUCATIONAL PERFORMANCE + WEIGHTAGE BASED RESULT */}
      <table className={`w-full border-collapse border border-slate-900 ${bodyText} leading-tight tabular-nums`}>
        <thead>
          <tr className="bg-slate-50 text-center font-bold uppercase text-[9.5px]">
            <th rowSpan={4} className="w-[21%] border border-slate-900 px-1.5 py-1 text-center align-middle text-[11px]">
              SUBJECTS
            </th>
            <th colSpan={8} className="border border-slate-900 px-1 py-0.5 text-[10px]">
              EDUCATIONAL PERFORMANCE
            </th>
            <th colSpan={6} className="border border-slate-900 px-1 py-0.5 text-[10px]">
              WEIGHTAGE BASED RESULT
            </th>
          </tr>
          <tr className="bg-slate-50 text-center font-bold uppercase text-[7.5px] leading-[1.15]">
            <th colSpan={2} rowSpan={2} className="border border-slate-900 px-0.5 py-0.5">
              MONTHLY
              <br />
              EVALUATION
            </th>
            <th colSpan={2} rowSpan={2} className="border border-slate-900 px-0.5 py-0.5">
              HALF YEARLY
              <br />
              EVALUATION
            </th>
            <th colSpan={4} className="border border-slate-900 px-0.5 py-0.5">
              ANNUAL
              <br />
              EVALUATION
            </th>
            <th colSpan={5} className="border border-slate-900 px-0.5 py-0.5 normal-case">
              <span className="font-bold uppercase">FINAL ASSESSMENT</span>
              <br />
              <span className="text-[6.8px] font-semibold">
                (Monthly-10%+Half Yearly-20%+Written-60+Project-10%)
              </span>
            </th>
            <th rowSpan={3} className="w-[6%] border border-slate-900 px-0.5 py-0.5 text-[8.5px]">
              Grade
            </th>
          </tr>
          <tr className="bg-slate-50 text-center font-bold text-[7.5px]">
            <th colSpan={2} className="border border-slate-900 px-0.5 py-0.5">
              Written
            </th>
            <th colSpan={2} className="border border-slate-900 px-0.5 py-0.5">
              Project
            </th>
            <th className="w-[5.2%] border border-slate-900 px-0.5 py-0.5">Monthly</th>
            <th className="w-[5.4%] border border-slate-900 px-0.5 py-0.5">Half Yr</th>
            <th className="w-[5.2%] border border-slate-900 px-0.5 py-0.5">Written</th>
            <th className="w-[5.2%] border border-slate-900 px-0.5 py-0.5">Project</th>
            <th className="w-[5.6%] border border-slate-900 px-0.5 py-0.5">Total</th>
          </tr>
          <tr className="bg-slate-50 text-center font-semibold text-[7.5px]">
            <th className="w-[5.2%] border border-slate-900 px-0.5 py-0.5">Max.</th>
            <th className="w-[5.2%] border border-slate-900 px-0.5 py-0.5">Obt.</th>
            <th className="w-[5.2%] border border-slate-900 px-0.5 py-0.5">Max.</th>
            <th className="w-[5.2%] border border-slate-900 px-0.5 py-0.5">Obt.</th>
            <th className="w-[5.2%] border border-slate-900 px-0.5 py-0.5">Max.</th>
            <th className="w-[5.2%] border border-slate-900 px-0.5 py-0.5">Obt.</th>
            <th className="w-[5.2%] border border-slate-900 px-0.5 py-0.5">Max.</th>
            <th className="w-[5.2%] border border-slate-900 px-0.5 py-0.5">Obt.</th>
            <th className="border border-slate-900 px-0.5 py-0.5">10%</th>
            <th className="border border-slate-900 px-0.5 py-0.5">20%</th>
            <th className="border border-slate-900 px-0.5 py-0.5">60</th>
            <th className="border border-slate-900 px-0.5 py-0.5">10%</th>
            <th className="border border-slate-900 px-0.5 py-0.5">100%</th>
          </tr>
        </thead>
        <tbody>
          {mainRows.map((row) => (
            <tr key={row.id}>
              <td className={`border border-slate-900 px-1.5 ${mainPy} font-medium uppercase`}>
                • {row.name}
              </td>
              <td className={`border border-slate-900 px-0.5 ${mainPy} text-center font-mono`}>
                {monthlyMax}
              </td>
              <td className={`border border-slate-900 px-0.5 ${mainPy} text-center font-mono`}>
                {hasAnyMainMarks ? fmtNum(row.mRaw) : ''}
              </td>
              <td className={`border border-slate-900 px-0.5 ${mainPy} text-center font-mono`}>
                {hyMax}
              </td>
              <td className={`border border-slate-900 px-0.5 ${mainPy} text-center font-mono`}>
                {hasAnyMainMarks ? fmtNum(row.hRaw) : ''}
              </td>
              <td className={`border border-slate-900 px-0.5 ${mainPy} text-center font-mono`}>
                {annWrittenMax}
              </td>
              <td className={`border border-slate-900 px-0.5 ${mainPy} text-center font-mono`}>
                {hasAnyMainMarks ? fmtNum(row.aWriRaw) : ''}
              </td>
              <td className={`border border-slate-900 px-0.5 ${mainPy} text-center font-mono`}>
                {annProjectMax}
              </td>
              <td className={`border border-slate-900 px-0.5 ${mainPy} text-center font-mono`}>
                {hasAnyMainMarks ? fmtNum(row.aProjRaw) : ''}
              </td>
              <td className={`border border-slate-900 px-0.5 ${mainPy} text-center font-mono`}>
                {hasAnyMainMarks ? fmtNum(row.mW, 1) : ''}
              </td>
              <td className={`border border-slate-900 px-0.5 ${mainPy} text-center font-mono`}>
                {hasAnyMainMarks ? fmtNum(row.hW, 1) : ''}
              </td>
              <td className={`border border-slate-900 px-0.5 ${mainPy} text-center font-mono`}>
                {hasAnyMainMarks ? fmtNum(row.aWriW, 1) : ''}
              </td>
              <td className={`border border-slate-900 px-0.5 ${mainPy} text-center font-mono`}>
                {hasAnyMainMarks ? fmtNum(row.aProjW, 1) : ''}
              </td>
              <td className={`border border-slate-900 px-0.5 ${mainPy} text-center font-mono font-bold`}>
                {hasAnyMainMarks ? fmtNum(row.fTot, 1) : ''}
              </td>
              <td className={`border border-slate-900 px-0.5 ${mainPy} text-center font-mono font-bold`}>
                {hasAnyMainMarks ? row.grade : ''}
              </td>
            </tr>
          ))}
          <tr className="bg-slate-50 font-bold">
            <td className={`border border-slate-900 px-1.5 ${mainPy} uppercase`}>
              • GRAND TOTAL
            </td>
            <td className={`border border-slate-900 px-0.5 ${mainPy} text-center font-mono`}>
              {sumMonthlyMax}
            </td>
            <td className={`border border-slate-900 px-0.5 ${mainPy} text-center font-mono`}>
              {hasAnyMainMarks ? fmtNum(sumMonthlyObt) : ''}
            </td>
            <td className={`border border-slate-900 px-0.5 ${mainPy} text-center font-mono`}>
              {sumHyMax}
            </td>
            <td className={`border border-slate-900 px-0.5 ${mainPy} text-center font-mono`}>
              {hasAnyMainMarks ? fmtNum(sumHyObt) : ''}
            </td>
            <td className={`border border-slate-900 px-0.5 ${mainPy} text-center font-mono`}>
              {sumAnnWrittenMax}
            </td>
            <td className={`border border-slate-900 px-0.5 ${mainPy} text-center font-mono`}>
              {hasAnyMainMarks ? fmtNum(sumAnnWrittenObt) : ''}
            </td>
            <td className={`border border-slate-900 px-0.5 ${mainPy} text-center font-mono`}>
              {sumAnnProjectMax}
            </td>
            <td className={`border border-slate-900 px-0.5 ${mainPy} text-center font-mono`}>
              {hasAnyMainMarks ? fmtNum(sumAnnProjectObt) : ''}
            </td>
            <td className={`border border-slate-900 px-0.5 ${mainPy} text-center font-mono`}>
              {hasAnyMainMarks ? fmtNum(sumMonthlyW, 1) : ''}
            </td>
            <td className={`border border-slate-900 px-0.5 ${mainPy} text-center font-mono`}>
              {hasAnyMainMarks ? fmtNum(sumHyW, 1) : ''}
            </td>
            <td className={`border border-slate-900 px-0.5 ${mainPy} text-center font-mono`}>
              {hasAnyMainMarks ? fmtNum(sumWrittenW, 1) : ''}
            </td>
            <td className={`border border-slate-900 px-0.5 ${mainPy} text-center font-mono`}>
              {hasAnyMainMarks ? fmtNum(sumProjectW, 1) : ''}
            </td>
            <td className={`border border-slate-900 px-0.5 ${mainPy} text-center font-mono`}>
              {hasAnyMainMarks ? fmtNum(sumFinalTotal, 1) : ''}
            </td>
            <td className={`border border-slate-900 px-0.5 ${mainPy} text-center font-mono`}>
              {hasAnyMainMarks ? result?.grade || '' : ''}
            </td>
          </tr>
        </tbody>
      </table>

      {/* 5. ADDITIONAL SUBJECTS PERFORMANCE */}
      {showAdditional && addRows.length > 0 && (
        <table className={`w-full border-collapse border border-slate-900 ${bodyText} leading-tight tabular-nums`}>
          <thead>
            <tr className="bg-slate-50">
              <th
                colSpan={10}
                className="border border-slate-900 px-2 py-0.5 text-left text-[10px] font-bold uppercase tracking-wide"
              >
                ADDITIONAL SUBJECTS PERFORMANCE
              </th>
            </tr>
            <tr className="bg-slate-50 text-center text-[8px] font-bold uppercase">
              <th rowSpan={2} className="w-[21%] border border-slate-900 px-1.5 py-0.5 text-[10px]">
                SUBJECTS
              </th>
              <th colSpan={2} className="border border-slate-900 px-0.5 py-0.5">
                MONTHLY TEST
              </th>
              <th colSpan={2} className="border border-slate-900 px-0.5 py-0.5">
                HALF YEARLY EXAM
              </th>
              <th colSpan={2} className="border border-slate-900 px-0.5 py-0.5">
                ANNUAL EXAM
              </th>
              <th colSpan={2} className="border border-slate-900 px-0.5 py-0.5">
                FINAL ASSESSMENT
              </th>
              <th rowSpan={2} className="w-[6%] border border-slate-900 px-0.5 py-0.5 text-[8.5px]">
                Grade
              </th>
            </tr>
            <tr className="bg-slate-50 text-center text-[7.5px] font-semibold">
              <th className="border border-slate-900 px-0.5 py-0.5">Max.</th>
              <th className="border border-slate-900 px-0.5 py-0.5">Obt.</th>
              <th className="border border-slate-900 px-0.5 py-0.5">Max.</th>
              <th className="border border-slate-900 px-0.5 py-0.5">Obt.</th>
              <th className="border border-slate-900 px-0.5 py-0.5">Max.</th>
              <th className="border border-slate-900 px-0.5 py-0.5">Obt.</th>
              <th className="border border-slate-900 px-0.5 py-0.5">Max.</th>
              <th className="border border-slate-900 px-0.5 py-0.5">Obt.</th>
            </tr>
          </thead>
          <tbody>
            {addRows.map((add) => (
              <tr key={add.id}>
                <td className={`border border-slate-900 px-1.5 ${addPy} font-medium uppercase`}>
                  • {add.name}
                </td>
                <td className={`border border-slate-900 px-0.5 ${addPy} text-center font-mono`}>
                  {add.mMax}
                </td>
                <td className={`border border-slate-900 px-0.5 ${addPy} text-center font-mono`}>
                  {add.mObt !== null ? fmtNum(add.mObt) : ''}
                </td>
                <td className={`border border-slate-900 px-0.5 ${addPy} text-center font-mono`}>
                  {add.hyMax !== null ? add.hyMax : ''}
                </td>
                <td className={`border border-slate-900 px-0.5 ${addPy} text-center font-mono`}>
                  {add.hyObt !== null ? fmtNum(add.hyObt) : ''}
                </td>
                <td className={`border border-slate-900 px-0.5 ${addPy} text-center font-mono`}>
                  {add.annMax !== null ? add.annMax : ''}
                </td>
                <td className={`border border-slate-900 px-0.5 ${addPy} text-center font-mono`}>
                  {add.annObt !== null ? fmtNum(add.annObt) : ''}
                </td>
                <td className={`border border-slate-900 px-0.5 ${addPy} text-center font-mono`}>
                  {add.finalMax}
                </td>
                <td className={`border border-slate-900 px-0.5 ${addPy} text-center font-mono font-bold`}>
                  {fmtNum(add.finalObt)}
                </td>
                <td className={`border border-slate-900 px-0.5 ${addPy} text-center font-mono font-bold`}>
                  {add.grade}
                </td>
              </tr>
            ))}
            {Array.from({ length: addPlaceholdersCount }).map((_, idx) => (
              <tr key={`add-empty-${idx}`}>
                <td className={`border border-slate-900 px-1.5 ${addPy}`}>•</td>
                <td className={`border border-slate-900 px-0.5 ${addPy} text-center font-mono`}>0</td>
                <td className={`border border-slate-900 px-0.5 ${addPy}`} />
                <td className={`border border-slate-900 px-0.5 ${addPy}`} />
                <td className={`border border-slate-900 px-0.5 ${addPy}`} />
                <td className={`border border-slate-900 px-0.5 ${addPy}`} />
                <td className={`border border-slate-900 px-0.5 ${addPy}`} />
                <td className={`border border-slate-900 px-0.5 ${addPy} text-center font-mono`}>0</td>
                <td className={`border border-slate-900 px-0.5 ${addPy} text-center font-mono font-bold`}>0</td>
                <td className={`border border-slate-900 px-0.5 ${addPy}`} />
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {/* 6. PERFORMANCE IN CO-SCHOLASTICS AREAS */}
      <div className="border border-slate-900">
        <div className="border-b border-slate-900 bg-slate-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide">
          PERFORMANCE IN CO-SCHOLASTICS AREAS :
        </div>
        <div className="grid grid-cols-2 items-start gap-4 p-2.5">
          {/* Left: Co-Curricular Activities */}
          <table className={`w-full border-collapse border border-slate-900 text-[9.5px] leading-tight`}>
            <thead>
              <tr className="bg-slate-50">
                <th
                  colSpan={2}
                  className="border border-slate-900 px-2 py-1 text-center text-[10px] font-bold uppercase"
                >
                  CO-CURRICULAR ACTIVITIES
                </th>
              </tr>
            </thead>
            <tbody>
              {coCurricular.map((c) => (
                <tr key={c.id}>
                  <td className={`border border-slate-900 px-2 ${coPy} font-medium uppercase`}>
                    • {c.name}
                  </td>
                  <td className={`w-[20%] border border-slate-900 px-1 ${coPy} text-center font-mono font-bold`}>
                    {coGrades[c.id] || ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Right: Social Activities */}
          <table className={`w-full border-collapse border border-slate-900 text-[9.5px] leading-tight`}>
            <thead>
              <tr className="bg-slate-50">
                <th
                  colSpan={2}
                  className="border border-slate-900 px-2 py-1 text-center text-[10px] font-bold uppercase"
                >
                  SOCIAL ACTIVITIES
                </th>
              </tr>
            </thead>
            <tbody>
              {socialActivities.map((c) => (
                <tr key={c.id}>
                  <td className={`border border-slate-900 px-2 ${coPy} font-medium uppercase`}>
                    • {c.name}
                  </td>
                  <td className={`w-[18%] border border-slate-900 px-1 ${coPy} text-center font-mono font-bold`}>
                    {coGrades[c.id] || ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 7. FINAL RESULT + REMARKS + GRADE SCHEDULE + FOOTER (No Parent Signature) */}
      <div className="shrink-0 flex flex-col gap-1.5">
        <table className="w-full border-collapse border border-slate-900 text-center text-[10px] leading-tight tabular-nums">
          <thead>
            <tr className="bg-slate-50">
              <th
                colSpan={7}
                className="border border-slate-900 px-2 py-0.5 text-left text-[10.5px] font-bold uppercase"
              >
                FINAL RESULT
              </th>
            </tr>
            <tr className="bg-slate-50 text-[9.5px] font-semibold">
              <th className="w-[14%] border border-slate-900 px-1 py-0.5">Max. Marks</th>
              <th className="w-[14%] border border-slate-900 px-1 py-0.5">Obt. Marks</th>
              <th className="w-[15%] border border-slate-900 px-1 py-0.5">Result</th>
              <th className="w-[14%] border border-slate-900 px-1 py-0.5">Percentage</th>
              <th className="w-[10%] border border-slate-900 px-1 py-0.5">Grade</th>
              <th className="w-[11%] border border-slate-900 px-1 py-0.5">Rank</th>
              <th className="w-[22%] border border-slate-900 px-1 py-0.5">Attendance</th>
            </tr>
          </thead>
          <tbody>
            <tr className="text-[11.5px] font-bold">
              <td className="border border-slate-900 px-1 py-1 font-mono">
                {(result?.maxTotal ?? mainSubjects.length * 100).toFixed(2)}
              </td>
              <td className="border border-slate-900 px-1 py-1 font-mono">
                {hasAnyMainMarks ? (result?.grandTotal ?? 0).toFixed(2) : ''}
              </td>
              <td
                className={`border border-slate-900 px-1 py-1 uppercase ${
                  result?.result === 'Pass'
                    ? 'text-emerald-800'
                    : result?.result === 'Fail'
                      ? 'text-red-700'
                      : 'text-slate-900'
                }`}
              >
                {hasAnyMainMarks ? result?.result || '' : ''}
              </td>
              <td className="border border-slate-900 px-1 py-1 font-mono">
                {hasAnyMainMarks ? `${(result?.percentage ?? 0).toFixed(2)}%` : ''}
              </td>
              <td className="border border-slate-900 px-1 py-1 font-mono">
                {hasAnyMainMarks ? result?.grade || '' : ''}
              </td>
              <td className="border border-slate-900 px-1 py-1 font-mono">
                {result?.rank ?? ''}
              </td>
              <td className="border border-slate-900 px-1 py-1 font-mono">
                {result?.attendanceLabel || ''}
              </td>
            </tr>
          </tbody>
        </table>

        {result?.supplementarySubjects && result.supplementarySubjects.length > 0 && (
          <p className="text-[9px] font-semibold text-red-700">
            Supplementary Subject(s): {result.supplementarySubjects.join(', ')}
          </p>
        )}

        {/* Remark & Promoted Line */}
        <div className="mt-1 flex items-end justify-between gap-4 text-[10px] font-semibold text-slate-900">
          <div className="flex flex-1 items-end gap-1.5">
            <span className="whitespace-nowrap">Class Teacher Remark -</span>
            <span className="flex-1 border-b border-slate-800 px-1 pb-[1px] text-center font-bold">
              {hasAnyMainMarks ? result?.remark || '' : ''}
            </span>
          </div>
          <div className="flex items-end gap-1.5 whitespace-nowrap">
            <span>Congratulations! Promoted to Class -</span>
            <span className="inline-block min-w-[78px] border-b border-slate-800 px-1 pb-[1px] text-center font-bold">
              {promotedTo}
            </span>
          </div>
        </div>

        {/* Grade Schedule */}
        <div className="mt-0.5">
          <p className="mb-0.5 text-[9px] font-bold text-slate-600">Grade Schedule</p>
          <table className="w-full border-collapse border border-slate-400 text-center text-[8.5px] leading-tight text-slate-700 tabular-nums">
            <tbody>
              <tr>
                {GRADE_SCALE_DISPLAY.map((item) => (
                  <td key={`lbl-${item.grade}`} className="border border-slate-400 px-0.5 py-0.5">
                    {item.label}
                  </td>
                ))}
              </tr>
              <tr className="font-bold text-slate-800">
                {GRADE_SCALE_DISPLAY.map((item) => (
                  <td key={`grd-${item.grade}`} className="border border-slate-400 px-0.5 py-0.5">
                    {item.grade}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>

        {/* Bottom Signature Row — Class Teacher | Printed Date | Exam In-Charge | Head Of School (NO Parent Signature) */}
        <div className="mt-7 grid grid-cols-4 items-end gap-2 text-[10px] font-semibold text-slate-900">
          <div className="text-left pl-2">Class Teacher</div>
          <div className="text-center text-[8.5px] font-medium text-slate-700">
            Printed - <span className="font-mono">{printedDate}</span>
          </div>
          <div className="text-center">
            Exam In-Charge
            {profile.examInCharge ? (
              <span className="block text-[8px] font-normal text-slate-600">
                ({profile.examInCharge})
              </span>
            ) : null}
          </div>
          <div className="text-right pr-2">
            Head Of School
            {profile.headOfSchool ? (
              <span className="block text-[8px] font-normal text-slate-600">
                ({profile.headOfSchool})
              </span>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

// Keep unused reference silenced check: GRADE_SCHEDULE stays available for sibling exports if needed
export { GRADE_SCHEDULE };
