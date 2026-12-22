import * as XLSX from 'xlsx';
import {
  MONTHS,
  TERM_EXAMS,
  type Category,
  type CertificateRecord,
  type CoScholasticItem,
  type DateSheetMap,
  type ExamName,
  type Gender,
  type GradeRule,
  type MarksSetting,
  type MonthName,
  type ResultExamScope,
  type SchoolProfile,
  type SchoolWorkspace,
  type StudentMarksRecord,
  type StudentRecord,
  type SubjectItem,
  type WorkingDaysMap,
} from '../types/school';
import { getClassPreset, normalizeClassLabel, normalizeStreamLabel } from './classPresets';
import { downloadBlobFile } from './printHelper';

export const GRADE_SCHEDULE: GradeRule[] = [
  { grade: 'A+', minPercent: 86, rangeLabel: '86% To 100%', remark: 'OUTSTANDING' },
  { grade: 'A', minPercent: 76, rangeLabel: '76% To 85%', remark: 'EXCELLENT' },
  { grade: 'B+', minPercent: 66, rangeLabel: '66% To 75%', remark: 'VERY GOOD' },
  { grade: 'B', minPercent: 56, rangeLabel: '56% To 65%', remark: 'GOOD' },
  { grade: 'C+', minPercent: 51, rangeLabel: '51% To 55%', remark: 'SATISFACTORY' },
  { grade: 'C', minPercent: 45, rangeLabel: '45% To 50%', remark: 'AVERAGE' },
  { grade: 'D', minPercent: 33, rangeLabel: '33% To 44%', remark: 'NEED IMPROVEMENT' },
  { grade: 'E', minPercent: 0, rangeLabel: 'Below 33%', remark: 'FAIL' },
];

export const DEFAULT_MAIN_SUBJECTS: SubjectItem[] = [
  { id: 'eng', name: 'ENGLISH', teacherName: '' },
  { id: 'hin', name: 'HINDI', teacherName: '' },
  { id: 'san', name: 'SANSKRIT', teacherName: '' },
  { id: 'mat', name: 'MATHEMATICS', teacherName: '' },
  { id: 'sci', name: 'SCIENCE', teacherName: '' },
  { id: 'soc', name: 'SOCIAL SCIENCE', teacherName: '' },
];

export const DEFAULT_ADDITIONAL_SUBJECTS: SubjectItem[] = [
  { id: 'add1', name: 'COMPUTER', teacherName: '' },
  { id: 'add2', name: 'GENERAL KNOWLEDGE', teacherName: '' },
  { id: 'add3', name: 'DRAWING', teacherName: '' },
];

export const DEFAULT_CO_SCHOLASTIC: CoScholasticItem[] = [
  { id: 'cs1', category: 'Co-Curricular', name: 'LITERARY SKILLS' },
  { id: 'cs2', category: 'Co-Curricular', name: 'CULTURAL SKILLS' },
  { id: 'cs3', category: 'Co-Curricular', name: 'SCIENTIFIC SKILL' },
  { id: 'cs4', category: 'Co-Curricular', name: 'CREATIVITY' },
  { id: 'cs5', category: 'Co-Curricular', name: 'SPORTS' },
  { id: 'cs6', category: 'Social Activities', name: 'REGULARITY & PUNCTUALITY' },
  { id: 'cs7', category: 'Social Activities', name: 'CLEANLINESS' },
  { id: 'cs8', category: 'Social Activities', name: 'DISCIPLINE & TRUTHFULNESS' },
  { id: 'cs9', category: 'Social Activities', name: 'CO-OPERATION & ATTITUDE' },
  { id: 'cs10', category: 'Social Activities', name: 'ENVIRONMENTAL CONSCIOUSNESS' },
  { id: 'cs11', category: 'Social Activities', name: 'LEADERSHIP QUALITIES' },
  { id: 'cs12', category: 'Social Activities', name: 'TRUTHFULNESS & HONESTY' },
];

export const DEFAULT_MARKS_SETTING: MarksSetting = {
  monthlyMax: 20,
  quarterlyWrittenMax: 50,
  quarterlyOralMax: 10,
  halfYearlyWrittenMax: 50,
  halfYearlyOralMax: 10,
  preBoardWrittenMax: 50,
  preBoardOralMax: 10,
  annualWrittenMax: 60,
  annualProjectMax: 20,
  additionalMonthlyMax: 20,
  additionalExamMax: 50,
};

export const DEFAULT_WORKING_DAYS: WorkingDaysMap = {
  April: 22,
  May: 10,
  June: 12,
  July: 25,
  August: 24,
  September: 24,
  October: 22,
  November: 22,
  December: 23,
  January: 24,
  February: 23,
  March: 20,
};

export function createDefaultDateSheet(subjects: SubjectItem[]): DateSheetMap {
  const buildPapers = () =>
    Array.from({ length: 9 }, (_, i) => ({
      paperNo: i + 1,
      date: '',
      subject: subjects[i]?.name ?? '',
      time: '10:30 AM - 01:30 PM',
    }));

  return {
    Quarterly: buildPapers(),
    'Half Yearly': buildPapers(),
    'Pre-Board': buildPapers(),
    Annual: buildPapers(),
  };
}

export function createDefaultSchoolWorkspace(
  ownerId: string,
  email = '',
  className = '6th',
  stream = '',
): SchoolWorkspace {
  const normClass = normalizeClassLabel(className);
  const normStream = normalizeStreamLabel(normClass, stream);
  const preset = getClassPreset(normClass, normStream);

  const profile: SchoolProfile = {
    schoolName: 'GOVT. EXCELLENCE SCHOOL',
    diseCode: '23140100101',
    medium: 'HINDI / ENGLISH',
    className: normClass,
    stream: normStream,
    session: '2026-27',
    block: 'DEFAULT BLOCK',
    district: 'BHOPAL',
    sankul: 'GOVT. HSS SANKUL',
    assemblyConstituency: '',
    schoolCategory: 'Government',
    contact: '',
    email,
    address: '',
    headOfSchool: '',
    examInCharge: '',
  };

  return {
    ownerId,
    profile,
    mainSubjects: preset.mainSubjects,
    additionalSubjects: preset.additionalSubjects,
    coScholasticSubjects: DEFAULT_CO_SCHOLASTIC,
    marksSetting: preset.marksSetting,
    dateSheet: createDefaultDateSheet([...preset.mainSubjects, ...preset.additionalSubjects]),
    workingDays: { ...DEFAULT_WORKING_DAYS },
  };
}

export function createEmptyMarksRecord(ownerId: string, studentId: string): StudentMarksRecord {
  const monthlyMain = {} as StudentMarksRecord['monthlyMain'];
  const monthlyAdditional = {} as StudentMarksRecord['monthlyAdditional'];
  const monthlyAttendance = {} as StudentMarksRecord['monthlyAttendance'];
  for (const m of MONTHS) {
    monthlyMain[m] = {};
    monthlyAdditional[m] = {};
    monthlyAttendance[m] = null;
  }

  const examMain = {} as StudentMarksRecord['examMain'];
  const examAdditional = {} as StudentMarksRecord['examAdditional'];
  const coScholastic = {} as StudentMarksRecord['coScholastic'];
  const examAttendance = {} as StudentMarksRecord['examAttendance'];
  for (const e of TERM_EXAMS) {
    examMain[e] = {};
    examAdditional[e] = {};
    coScholastic[e] = {};
    examAttendance[e] = {};
  }

  return {
    id: studentId,
    ownerId,
    studentId,
    monthlyMain,
    monthlyAdditional,
    examMain,
    examAdditional,
    coScholastic,
    monthlyAttendance,
    examAttendance,
  };
}

export function computeGrade(percentage: number): GradeRule['grade'] | '' {
  if (!Number.isFinite(percentage) || percentage <= 0) return '';
  for (const rule of GRADE_SCHEDULE) {
    if (percentage >= rule.minPercent) {
      return rule.grade;
    }
  }
  return 'E';
}

export function computeRemark(percentage: number): string {
  if (!Number.isFinite(percentage) || percentage <= 0) return '';
  for (const rule of GRADE_SCHEDULE) {
    if (percentage >= rule.minPercent) {
      return rule.remark;
    }
  }
  return 'FAIL';
}

export function getPassThreshold(maxMarks: number): number {
  if (maxMarks <= 0) return 0;
  return Math.round(maxMarks * 0.33);
}

export function getExamMaxForMain(marksSetting: MarksSetting, exam: ExamName): { written: number; oral: number; total: number } {
  switch (exam) {
    case 'Quarterly':
      return {
        written: marksSetting.quarterlyWrittenMax,
        oral: marksSetting.quarterlyOralMax,
        total: marksSetting.quarterlyWrittenMax + marksSetting.quarterlyOralMax,
      };
    case 'Half Yearly':
      return {
        written: marksSetting.halfYearlyWrittenMax,
        oral: marksSetting.halfYearlyOralMax,
        total: marksSetting.halfYearlyWrittenMax + marksSetting.halfYearlyOralMax,
      };
    case 'Pre-Board':
      return {
        written: marksSetting.preBoardWrittenMax,
        oral: marksSetting.preBoardOralMax,
        total: marksSetting.preBoardWrittenMax + marksSetting.preBoardOralMax,
      };
    case 'Annual':
      return {
        written: marksSetting.annualWrittenMax,
        oral: marksSetting.annualProjectMax,
        total: marksSetting.annualWrittenMax + marksSetting.annualProjectMax,
      };
  }
}

export function computeStudentAttendance(
  marks: StudentMarksRecord | undefined,
  workingDays: WorkingDaysMap,
): {
  totalPresent: number;
  totalWorking: number;
  percentage: number;
  quarterlyLabel: string;
  halfYearlyLabel: string;
  annualLabel: string;
} {
  let totalPresent = 0;
  let totalWorking = 0;
  let qPresent = 0;
  let qWorking = 0;
  let hyPresent = 0;
  let hyWorking = 0;

  MONTHS.forEach((m, idx) => {
    const wd = Number(workingDays[m] ?? 0);
    const pr = Number(marks?.monthlyAttendance?.[m] ?? 0);
    totalWorking += wd;
    totalPresent += pr;
    if (idx <= 5) {
      qWorking += wd;
      qPresent += pr;
    }
    if (idx <= 8) {
      hyWorking += wd;
      hyPresent += pr;
    }
  });

  const percentage = totalWorking > 0 ? (totalPresent / totalWorking) * 100 : 0;
  return {
    totalPresent,
    totalWorking,
    percentage,
    quarterlyLabel: `${qPresent}/${qWorking}`,
    halfYearlyLabel: `${hyPresent}/${hyWorking}`,
    annualLabel: `${totalPresent}/${totalWorking}`,
  };
}

export function computeExamAttendanceStatus(
  marks: StudentMarksRecord | undefined,
  exam: ExamName,
  mainSubjects: SubjectItem[],
): 'Present' | 'Absent' | '' {
  if (!marks) return '';
  const map = marks.examAttendance?.[exam] ?? {};
  const entries = mainSubjects.map((s) => map[s.id] ?? '');
  if (entries.every((v) => v === '')) return '';
  return entries.every((v) => v === 'P') ? 'Present' : 'Absent';
}

export interface ComputedSubjectAnnual {
  subjectId: string;
  subjectName: string;
  monthlyRaw: number;
  monthlyWeightage: number; // 10%
  halfYearlyRaw: number;
  halfYearlyWeightage: number; // 20%
  annualWritten: number; // 60
  annualProjectRaw: number;
  annualProjectWeightage: number; // 10%
  finalTotal: number; // out of 100
  grade: string;
  passed: boolean;
}

export interface ComputedStudentResult {
  student: StudentRecord;
  subjectScores: Record<string, number>;
  additionalScores: Record<string, number>;
  grandTotal: number;
  maxTotal: number;
  percentage: number;
  grade: string;
  remark: string;
  result: 'Pass' | 'Fail' | '';
  supplementarySubjects: string[];
  rank: number | null;
  attendanceLabel: string;
  appeared: boolean;
  annualBreakdown?: ComputedSubjectAnnual[];
}

export function computeMonthlyResults(
  students: StudentRecord[],
  marksMap: Record<string, StudentMarksRecord>,
  workspace: SchoolWorkspace,
  month: MonthName,
): ComputedStudentResult[] {
  const maxPerSub = workspace.marksSetting.monthlyMax;
  const minPass = getPassThreshold(maxPerSub);
  const maxTotal = maxPerSub * workspace.mainSubjects.length;

  const rows: ComputedStudentResult[] = students.map((student) => {
    const marks = marksMap[student.id];
    const subjectScores: Record<string, number> = {};
    const additionalScores: Record<string, number> = {};
    const supplementarySubjects: string[] = [];
    let grandTotal = 0;
    let hasAnyMark = false;

    for (const sub of workspace.mainSubjects) {
      const val = marks?.monthlyMain?.[month]?.[sub.id];
      const num = typeof val === 'number' && !Number.isNaN(val) ? val : 0;
      if (typeof val === 'number' && !Number.isNaN(val)) hasAnyMark = true;
      subjectScores[sub.id] = num;
      grandTotal += num;
      if (hasAnyMark && num < minPass) {
        supplementarySubjects.push(sub.name);
      }
    }

    for (const add of workspace.additionalSubjects) {
      const val = marks?.monthlyAdditional?.[month]?.[add.id];
      additionalScores[add.id] = typeof val === 'number' && !Number.isNaN(val) ? val : 0;
    }

    const percentage = maxTotal > 0 ? (grandTotal / maxTotal) * 100 : 0;
    const att = computeStudentAttendance(marks, workspace.workingDays);

    return {
      student,
      subjectScores,
      additionalScores,
      grandTotal,
      maxTotal,
      percentage,
      grade: hasAnyMark ? computeGrade(percentage) : '',
      remark: hasAnyMark ? computeRemark(percentage) : '',
      result: !hasAnyMark ? '' : supplementarySubjects.length === 0 ? 'Pass' : 'Fail',
      supplementarySubjects,
      rank: null,
      attendanceLabel: att.annualLabel,
      appeared: hasAnyMark,
    };
  });

  assignRanks(rows);
  return rows;
}

export function computeTermExamResults(
  students: StudentRecord[],
  marksMap: Record<string, StudentMarksRecord>,
  workspace: SchoolWorkspace,
  exam: ExamName,
): ComputedStudentResult[] {
  const examMax = getExamMaxForMain(workspace.marksSetting, exam);
  const minPass = getPassThreshold(examMax.total);
  const maxTotal = examMax.total * workspace.mainSubjects.length;

  const rows: ComputedStudentResult[] = students.map((student) => {
    const marks = marksMap[student.id];
    const subjectScores: Record<string, number> = {};
    const additionalScores: Record<string, number> = {};
    const supplementarySubjects: string[] = [];
    let grandTotal = 0;
    let hasAnyMark = false;

    for (const sub of workspace.mainSubjects) {
      const entry = marks?.examMain?.[exam]?.[sub.id];
      const w = typeof entry?.written === 'number' ? entry.written : 0;
      const o = typeof entry?.oral === 'number' ? entry.oral : 0;
      if (typeof entry?.written === 'number' || typeof entry?.oral === 'number') {
        hasAnyMark = true;
      }
      const total = w + o;
      subjectScores[sub.id] = total;
      grandTotal += total;
      if (hasAnyMark && total < minPass) {
        supplementarySubjects.push(sub.name);
      }
    }

    for (const add of workspace.additionalSubjects) {
      const entry = marks?.examAdditional?.[exam]?.[add.id];
      const w = typeof entry?.written === 'number' ? entry.written : 0;
      const o = typeof entry?.oral === 'number' ? entry.oral : 0;
      additionalScores[add.id] = w + o;
    }

    const percentage = maxTotal > 0 ? (grandTotal / maxTotal) * 100 : 0;
    const att = computeStudentAttendance(marks, workspace.workingDays);
    const examAtt = computeExamAttendanceStatus(marks, exam, workspace.mainSubjects);
    const appeared = examAtt !== '' ? examAtt === 'Present' : hasAnyMark;

    return {
      student,
      subjectScores,
      additionalScores,
      grandTotal,
      maxTotal,
      percentage,
      grade: hasAnyMark ? computeGrade(percentage) : '',
      remark: hasAnyMark ? computeRemark(percentage) : '',
      result: !hasAnyMark ? '' : supplementarySubjects.length === 0 ? 'Pass' : 'Fail',
      supplementarySubjects,
      rank: null,
      attendanceLabel:
        exam === 'Quarterly'
          ? att.quarterlyLabel
          : exam === 'Half Yearly'
            ? att.halfYearlyLabel
            : att.annualLabel,
      appeared,
    };
  });

  assignRanks(rows);
  return rows;
}

export function computeAnnualWeightageResults(
  students: StudentRecord[],
  marksMap: Record<string, StudentMarksRecord>,
  workspace: SchoolWorkspace,
): ComputedStudentResult[] {
  // Exact Excel Annual Result Sheet / RSK Marksheet / Marksheet-1 & 2 weightage engine:
  // Monthly Evaluation (10%): sum of monthly tests (capped/scaled against 60) * 10 / 60
  // Half Yearly Evaluation (20%): Half Yearly total (max 60) * 20 / 60
  // Annual Written (60%): direct marks out of 60
  // Annual Project (10%): Annual project (max 20) * 10 / 20
  const maxTotal = 100 * workspace.mainSubjects.length;
  const hyMax = Math.max(1, workspace.marksSetting.halfYearlyWrittenMax + workspace.marksSetting.halfYearlyOralMax);
  const annWrittenMax = Math.max(1, workspace.marksSetting.annualWrittenMax);
  const annProjectMax = Math.max(1, workspace.marksSetting.annualProjectMax);

  const rows: ComputedStudentResult[] = students.map((student) => {
    const marks = marksMap[student.id];
    const subjectScores: Record<string, number> = {};
    const additionalScores: Record<string, number> = {};
    const supplementarySubjects: string[] = [];
    const annualBreakdown: ComputedSubjectAnnual[] = [];
    let grandTotal = 0;
    let hasAnyMark = false;

    for (const sub of workspace.mainSubjects) {
      // Sum best/all monthly tests (out of 60 base in MP RSK format, or sum capped at 60)
      let monthlySum = 0;
      let monthlyEntriesCount = 0;
      for (const m of MONTHS) {
        const val = marks?.monthlyMain?.[m]?.[sub.id];
        if (typeof val === 'number' && !Number.isNaN(val)) {
          monthlySum += val;
          monthlyEntriesCount++;
          hasAnyMark = true;
        }
      }
      // In Excel: Monthly max is 60 (e.g. 3 tests x 20), weightage = monthlyRaw * 10 / 60
      const monthlyCap = Math.max(60, monthlyEntriesCount > 0 ? workspace.marksSetting.monthlyMax * 3 : 60);
      const monthlyRaw = Math.min(monthlySum, monthlyCap);
      const monthlyWeightage = Number(((monthlyRaw * 10) / monthlyCap).toFixed(2));

      const hyEntry = marks?.examMain?.['Half Yearly']?.[sub.id];
      const hyRaw =
        (typeof hyEntry?.written === 'number' ? hyEntry.written : 0) +
        (typeof hyEntry?.oral === 'number' ? hyEntry.oral : 0);
      if (typeof hyEntry?.written === 'number' || typeof hyEntry?.oral === 'number') hasAnyMark = true;
      const halfYearlyWeightage = Number(((hyRaw * 20) / hyMax).toFixed(2));

      const annEntry = marks?.examMain?.['Annual']?.[sub.id];
      const annWritten = typeof annEntry?.written === 'number' ? annEntry.written : 0;
      const annProject = typeof annEntry?.oral === 'number' ? annEntry.oral : 0;
      if (typeof annEntry?.written === 'number' || typeof annEntry?.oral === 'number') hasAnyMark = true;
      const annualWrittenWeightage = Number(((annWritten * 60) / annWrittenMax).toFixed(2));
      const annualProjectWeightage = Number(((annProject * 10) / annProjectMax).toFixed(2));

      const finalTotal = Number(
        (monthlyWeightage + halfYearlyWeightage + annualWrittenWeightage + annualProjectWeightage).toFixed(2),
      );
      subjectScores[sub.id] = finalTotal;
      grandTotal += finalTotal;

      const passed = finalTotal >= 33;
      if (hasAnyMark && !passed) {
        supplementarySubjects.push(sub.name);
      }

      annualBreakdown.push({
        subjectId: sub.id,
        subjectName: sub.name,
        monthlyRaw,
        monthlyWeightage,
        halfYearlyRaw: hyRaw,
        halfYearlyWeightage,
        annualWritten: annWritten,
        annualProjectRaw: annProject,
        annualProjectWeightage,
        finalTotal,
        grade: finalTotal > 0 ? computeGrade(finalTotal) : '',
        passed,
      });
    }

    for (const add of workspace.additionalSubjects) {
      const annEntry = marks?.examAdditional?.['Annual']?.[add.id];
      const w = typeof annEntry?.written === 'number' ? annEntry.written : 0;
      const o = typeof annEntry?.oral === 'number' ? annEntry.oral : 0;
      additionalScores[add.id] = w + o;
    }

    grandTotal = Number(grandTotal.toFixed(2));
    const percentage = maxTotal > 0 ? (grandTotal / maxTotal) * 100 : 0;
    const att = computeStudentAttendance(marks, workspace.workingDays);
    const examAtt = computeExamAttendanceStatus(marks, 'Annual', workspace.mainSubjects);
    const appeared = examAtt !== '' ? examAtt === 'Present' : hasAnyMark;

    return {
      student,
      subjectScores,
      additionalScores,
      grandTotal,
      maxTotal,
      percentage,
      grade: hasAnyMark ? computeGrade(percentage) : '',
      remark: hasAnyMark ? computeRemark(percentage) : '',
      result: !hasAnyMark ? '' : supplementarySubjects.length === 0 ? 'Pass' : 'Fail',
      supplementarySubjects,
      rank: null,
      attendanceLabel: att.annualLabel,
      appeared,
      annualBreakdown,
    };
  });

  assignRanks(rows);
  return rows;
}

export function computeResultsForScope(
  students: StudentRecord[],
  marksMap: Record<string, StudentMarksRecord>,
  workspace: SchoolWorkspace,
  scope: ResultExamScope,
): ComputedStudentResult[] {
  if (scope === 'Annual (Final)') {
    return computeAnnualWeightageResults(students, marksMap, workspace);
  }
  return computeTermExamResults(students, marksMap, workspace, scope);
}

function assignRanks(rows: ComputedStudentResult[]): void {
  const scored = rows
    .filter((r) => r.grandTotal > 0)
    .sort((a, b) => b.grandTotal - a.grandTotal);

  let currentRank = 0;
  let lastScore = -1;
  scored.forEach((row, index) => {
    if (row.grandTotal !== lastScore) {
      currentRank = index + 1;
      lastScore = row.grandTotal;
    }
    row.rank = currentRank;
  });
}

export interface CategoryCounts {
  SC: number;
  ST: number;
  OBC: number;
  'GEN.': number;
  Total: number;
}

export interface DemographicRow {
  label: string;
  girls: CategoryCounts;
  boys: CategoryCounts;
  grandTotal: CategoryCounts;
}

function emptyCounts(): CategoryCounts {
  return { SC: 0, ST: 0, OBC: 0, 'GEN.': 0, Total: 0 };
}

function incrementCategory(counts: CategoryCounts, category: Category) {
  counts[category] = (counts[category] ?? 0) + 1;
  counts.Total += 1;
}

export function computeResultSummaryMatrix(
  results: ComputedStudentResult[],
): {
  rows: DemographicRow[];
  gradeRows: DemographicRow[];
} {
  const makeRow = (label: string, matcher: (r: ComputedStudentResult) => boolean): DemographicRow => {
    const girls = emptyCounts();
    const boys = emptyCounts();
    const grandTotal = emptyCounts();

    for (const r of results) {
      if (!matcher(r)) continue;
      const cat = r.student.category;
      if (r.student.gender === 'Girl') {
        incrementCategory(girls, cat);
      } else {
        incrementCategory(boys, cat);
      }
      incrementCategory(grandTotal, cat);
    }

    return { label, girls, boys, grandTotal };
  };

  const rows: DemographicRow[] = [
    makeRow('Enrolled Students', () => true),
    makeRow('Appeared', (r) => r.appeared),
    makeRow('Absent', (r) => !r.appeared),
    makeRow('Pass', (r) => r.result === 'Pass'),
    makeRow('Fail / Supplementary', (r) => r.result === 'Fail'),
  ];

  const gradeRows: DemographicRow[] = GRADE_SCHEDULE.map((g) =>
    makeRow(`${g.grade} (${g.rangeLabel})`, (r) => r.grade === g.grade),
  );

  return { rows, gradeRows };
}

export function getDayOfWeek(dateString: string): string {
  if (!dateString) return '';
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { weekday: 'long' });
}

export function buildDemoDataset(
  ownerId: string,
  email: string,
  className = '6th',
  stream = '',
): {
  workspace: SchoolWorkspace;
  students: Array<Omit<StudentRecord, 'createdAt' | 'updatedAt'>>;
  marks: Array<Omit<StudentMarksRecord, 'createdAt' | 'updatedAt'>>;
} {
  const cleanClass = normalizeClassLabel(className);
  const cleanStream = normalizeStreamLabel(cleanClass, stream);
  const workspace = createDefaultSchoolWorkspace(ownerId, email, cleanClass, cleanStream);
  workspace.profile.schoolName = 'GOVT. EXCELLENCE SCHOOL';
  workspace.profile.diseCode = '23320104502';
  workspace.profile.block = 'KOLAR';
  workspace.profile.district = 'BHOPAL';
  workspace.profile.headOfSchool = 'R. K. Sharma';
  workspace.profile.examInCharge = 'S. Verma';

  workspace.dateSheet.Annual = Array.from({ length: 9 }, (_, i) => {
    const subName =
      workspace.mainSubjects[i]?.name ??
      (i === workspace.mainSubjects.length ? workspace.additionalSubjects[0]?.name ?? '' : '');
    const day = String(8 + i * 2).padStart(2, '0');
    return {
      paperNo: i + 1,
      date: subName ? `2027-03-${day}` : '',
      subject: subName,
      time: subName ? '10:30 AM - 01:00 PM' : '',
    };
  });

  const demoProfiles: Array<{
    id: string;
    rollNo: string;
    scholarNo: string;
    name: string;
    fatherName: string;
    motherName: string;
    dob: string;
    gender: Gender;
    category: Category;
    ratio: number;
    weakFirstSubject?: boolean;
  }> = [
    {
      id: 'stu_101',
      rollNo: '101',
      scholarNo: 'SC-2026-01',
      name: 'Aarav Patel',
      fatherName: 'Rajesh Patel',
      motherName: 'Sunita Patel',
      dob: '2014-07-14',
      gender: 'Boy',
      category: 'OBC',
      ratio: 0.9,
    },
    {
      id: 'stu_102',
      rollNo: '102',
      scholarNo: 'SC-2026-02',
      name: 'Ananya Verma',
      fatherName: 'Mahesh Verma',
      motherName: 'Kavita Verma',
      dob: '2014-11-02',
      gender: 'Girl',
      category: 'GEN.',
      ratio: 0.84,
    },
    {
      id: 'stu_103',
      rollNo: '103',
      scholarNo: 'SC-2026-03',
      name: 'Rohan Ahirwar',
      fatherName: 'Kamlesh Ahirwar',
      motherName: 'Meena Ahirwar',
      dob: '2014-04-21',
      gender: 'Boy',
      category: 'SC',
      ratio: 0.68,
    },
    {
      id: 'stu_104',
      rollNo: '104',
      scholarNo: 'SC-2026-04',
      name: 'Priya Gond',
      fatherName: 'Dinesh Gond',
      motherName: 'Radha Gond',
      dob: '2015-01-09',
      gender: 'Girl',
      category: 'ST',
      ratio: 0.64,
      weakFirstSubject: true,
    },
  ];

  const students: Array<Omit<StudentRecord, 'createdAt' | 'updatedAt'>> = demoProfiles.map((p) => ({
    id: p.id,
    ownerId,
    rollNo: p.rollNo,
    scholarNo: p.scholarNo,
    name: p.name,
    fatherName: p.fatherName,
    motherName: p.motherName,
    dob: p.dob,
    className: cleanClass,
    stream: cleanStream,
    section: 'A',
    gender: p.gender,
    category: p.category,
    subCategory: '',
    religion: 'Hindu',
    samagraId: `10234${p.rollNo}`,
    familyId: `4098${p.rollNo}`,
    aadhaarNo: `XXXX-XXXX-8${p.rollNo}`,
    pen: `22098765${p.rollNo}`,
    apaarId: `99110022${p.rollNo}`,
    medium: workspace.profile.medium || 'HINDI',
    admissionDate: '2026-04-05',
    admissionClass: cleanClass,
  }));

  const ms = workspace.marksSetting;
  const marks = demoProfiles.map((p) => {
    const rec = createEmptyMarksRecord(ownerId, p.id);
    const activeMonths: MonthName[] = [
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
      'January',
      'February',
    ];

    workspace.mainSubjects.forEach((sub, idx) => {
      const r = p.weakFirstSubject && idx === workspace.mainSubjects.length - 1 ? 0.24 : p.ratio;
      rec.monthlyMain.August[sub.id] = Math.round(ms.monthlyMax * r);
      rec.monthlyMain.November[sub.id] = Math.round(ms.monthlyMax * r);
      rec.monthlyMain.January[sub.id] = Math.round(ms.monthlyMax * r);

      rec.examMain.Quarterly[sub.id] = {
        written: Math.round(ms.quarterlyWrittenMax * r),
        oral: Math.round(ms.quarterlyOralMax * r),
      };
      rec.examMain['Half Yearly'][sub.id] = {
        written: Math.round(ms.halfYearlyWrittenMax * r),
        oral: Math.round(ms.halfYearlyOralMax * r),
      };
      rec.examMain['Pre-Board'][sub.id] = {
        written: Math.round(ms.preBoardWrittenMax * r),
        oral: Math.round(ms.preBoardOralMax * r),
      };
      rec.examMain.Annual[sub.id] = {
        written: Math.round(ms.annualWrittenMax * r),
        oral: Math.round(ms.annualProjectMax * r),
      };

      for (const exam of TERM_EXAMS) {
        rec.examAttendance[exam][sub.id] = 'P';
      }
    });

    for (const add of workspace.additionalSubjects) {
      rec.monthlyAdditional.August[add.id] = Math.round(ms.additionalMonthlyMax * 0.8);
      rec.examAdditional.Quarterly[add.id] = { written: Math.round(ms.additionalExamMax * 0.76), oral: 0 };
      rec.examAdditional['Half Yearly'][add.id] = { written: Math.round(ms.additionalExamMax * 0.8), oral: 0 };
      rec.examAdditional.Annual[add.id] = { written: Math.round(ms.additionalExamMax * 0.84), oral: 0 };
    }

    for (const cs of workspace.coScholasticSubjects) {
      const grade = p.ratio >= 0.85 ? 'A+' : p.ratio >= 0.72 ? 'A' : 'B+';
      rec.coScholastic.Quarterly[cs.id] = grade;
      rec.coScholastic['Half Yearly'][cs.id] = grade;
      rec.coScholastic['Pre-Board'][cs.id] = grade;
      rec.coScholastic.Annual[cs.id] = grade;
    }

    for (const m of MONTHS) {
      const wd = workspace.workingDays[m];
      rec.monthlyAttendance[m] = activeMonths.includes(m) ? Math.max(1, wd - 2) : wd;
    }

    return rec;
  });

  return { workspace, students, marks };
}

export function exportSchoolDataToExcel(
  workspace: SchoolWorkspace,
  students: StudentRecord[],
  marksMap: Record<string, StudentMarksRecord>,
  certificates: CertificateRecord[],
): string {
  const wb = XLSX.utils.book_new();

  // 1. School Profile
  const profileRows = Object.entries(workspace.profile).map(([Field, Value]) => ({
    Field,
    Value: Value ?? '',
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(profileRows), 'School Profile');

  // 2. Data Sheet
  const studentRows = students.map((s, idx) => ({
    'S.No.': idx + 1,
    'Roll No.': s.rollNo,
    'Scholar No.': s.scholarNo,
    'Name Of Student': s.name,
    "Father's Name": s.fatherName,
    "Mother's Name": s.motherName,
    'Date Of Birth': s.dob,
    Class: s.className,
    Stream: s.stream || workspace.profile.stream || '',
    Section: s.section,
    Gender: s.gender,
    Category: s.category,
    'Samagra ID': s.samagraId,
    'Aadhaar No.': s.aadhaarNo,
    PEN: s.pen,
    'Apaar ID': s.apaarId,
    Medium: s.medium,
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(studentRows.length > 0 ? studentRows : [{ Info: 'No students yet' }]),
    'Data Sheet',
  );

  // 3. Annual Result Sheet
  const annualMaxTotal = workspace.mainSubjects.length * 100;
  const annualResults = computeAnnualWeightageResults(students, marksMap, workspace);
  const toSheetRows = (rows: ComputedStudentResult[], totalLabel: string) =>
    rows.map((r, idx) => {
      const row: Record<string, string | number> = {
        'S.No.': idx + 1,
        'Roll No.': r.student.rollNo,
        'Name Of Student': r.student.name,
        "Father's Name": r.student.fatherName,
        Gender: r.student.gender,
        Category: r.student.category,
      };
      for (const sub of workspace.mainSubjects) {
        row[sub.name] = r.subjectScores[sub.id] ?? 0;
      }
      row[totalLabel] = r.grandTotal;
      row['Percentage'] = `${r.percentage.toFixed(2)}%`;
      row['Result'] = r.result;
      row['Grade'] = r.grade;
      row['Rank'] = r.rank ?? '';
      row['Supplementary'] = r.supplementarySubjects.join(', ');
      row['Attendance'] = r.attendanceLabel;
      return row;
    });

  const annualRows = toSheetRows(annualResults, `Grand Total (${annualMaxTotal})`);
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(annualRows.length > 0 ? annualRows : [{ Info: 'No results yet' }]),
    'Annual Result Sheet',
  );

  // 4. Term Exam Result Sheets
  for (const exam of ['Quarterly', 'Half Yearly', 'Annual'] as const) {
    const termRows = toSheetRows(
      computeTermExamResults(students, marksMap, workspace, exam),
      'Grand Total',
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(termRows.length > 0 ? termRows : [{ Info: `No ${exam} marks` }]),
      `${exam} Result`.slice(0, 31),
    );
  }

  // 5. Merit List & Supplementary List
  const meritRows = [...annualResults]
    .filter((r) => r.grandTotal > 0)
    .sort((a, b) => b.grandTotal - a.grandTotal)
    .map((r) => ({
      Rank: r.rank ?? '',
      'Roll No.': r.student.rollNo,
      'Name Of Student': r.student.name,
      "Father's Name": r.student.fatherName,
      'Max Marks': r.maxTotal,
      Obtained: r.grandTotal,
      Percentage: `${r.percentage.toFixed(2)}%`,
      Grade: r.grade,
      Result: r.result,
    }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(meritRows.length > 0 ? meritRows : [{ Info: 'No merit rows yet' }]),
    'Merit List',
  );

  const suppRows = annualResults
    .filter((r) => r.supplementarySubjects.length > 0)
    .map((r, idx) => ({
      'S.No.': idx + 1,
      'Roll No.': r.student.rollNo,
      'Name Of Student': r.student.name,
      'Supplementary Subjects': r.supplementarySubjects.join(', '),
      'Count': r.supplementarySubjects.length,
    }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(suppRows.length > 0 ? suppRows : [{ Info: 'No supplementary students' }]),
    'Supplementary List',
  );

  // 6. TC Generate Data
  if (certificates.length > 0) {
    const tcRows = certificates.map((c) => ({
      'TC No.': c.tcNo,
      'TC Issue Date': c.tcIssueDate,
      'Roll No.': c.rollNo,
      'Scholar No.': c.scholarNo,
      'Name Of Student': c.studentName,
      "Father's Name": c.fatherName,
      'Present Class': c.presentClass,
      Result: c.result,
      Behaviour: c.behaviour,
      Attendance: c.attendance,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(tcRows), 'TC Generate Data');
  }

  const safeSchool = (workspace.profile.schoolName || 'Result_Sheet').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const safeClass = (workspace.profile.className || 'Class').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const safeStream = workspace.profile.stream
    ? `_${workspace.profile.stream.replace(/[^a-zA-Z0-9_-]+/g, '_')}`
    : '';
  const filename = `${safeSchool}_${safeClass}${safeStream}_${workspace.profile.session}.xlsx`;
  const bytes = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  const blob = new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  downloadBlobFile(blob, filename);
  return filename;
}
