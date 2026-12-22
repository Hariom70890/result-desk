import * as XLSX from 'xlsx';
import type {
  Category,
  CoScholasticGrade,
  ExamName,
  Gender,
  MonthName,
  SchoolWorkspace,
  StudentMarksRecord,
  StudentRecord,
} from '../types/school';
import { downloadBlobFile } from './printHelper';
import { createEmptyMarksRecord } from './resultEngine';

function writeWorkbookBlob(wb: XLSX.WorkBook, filename: string): string {
  const bytes = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  const blob = new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  downloadBlobFile(blob, filename);
  return filename;
}

function normalizeHeader(value: unknown): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function formatExcelDate(value: unknown): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (typeof value === 'number' && Number.isFinite(value) && value > 20000 && value < 70000) {
    const utc = new Date(Math.round((value - 25569) * 86400 * 1000));
    if (!Number.isNaN(utc.getTime())) {
      return utc.toISOString().slice(0, 10);
    }
  }
  return String(value ?? '').trim().slice(0, 24);
}

function getCellByAliases(
  row: unknown[],
  headers: string[],
  aliases: string[],
): unknown {
  for (const alias of aliases) {
    const idx = headers.findIndex((h) => h === alias || h.includes(alias));
    if (idx >= 0 && row[idx] !== undefined && String(row[idx]).trim() !== '') {
      return row[idx];
    }
  }
  return '';
}

export function downloadStudentImportTemplate(className: string, stream?: string): string {
  const wb = XLSX.utils.book_new();
  const sampleRow = {
    'Roll No.': '101',
    'Scholar No.': 'SC-2026-01',
    'Name Of Student': 'Sample Student Name',
    "Father's Name": 'Father Name',
    "Mother's Name": 'Mother Name',
    'Date Of Birth': '2014-07-14',
    Class: className,
    Stream: stream || '',
    Section: 'A',
    Gender: 'Boy',
    Category: 'GEN.',
    Religion: 'Hindu',
    'Samagra ID': '',
    'Family ID': '',
    'Aadhaar No.': '',
    PEN: '',
    'Apaar ID': '',
    Medium: 'HINDI / ENGLISH',
    'Admission Date': '2026-04-05',
  };
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([sampleRow]), 'Data Sheet');
  const safeClass = className.replace(/[^a-zA-Z0-9]+/g, '_');
  return writeWorkbookBlob(wb, `Student_Import_Template_${safeClass}.xlsx`);
}

export function exportStudentsToExcel(
  workspace: SchoolWorkspace,
  students: StudentRecord[],
): string {
  const wb = XLSX.utils.book_new();
  const rows = students.map((s, idx) => ({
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
    Religion: s.religion,
    'Samagra ID': s.samagraId,
    'Family ID': s.familyId,
    'Aadhaar No.': s.aadhaarNo,
    PEN: s.pen,
    'Apaar ID': s.apaarId,
    Medium: s.medium,
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{ Info: 'No students enrolled yet' }]),
    'Data Sheet',
  );
  const safeClass = (workspace.profile.className || 'Class').replace(/[^a-zA-Z0-9]+/g, '_');
  return writeWorkbookBlob(wb, `Students_Data_Sheet_${safeClass}_${workspace.profile.session}.xlsx`);
}

export function parseStudentsFromExcelBuffer(
  buffer: ArrayBuffer,
  ownerId: string,
  defaultClassName: string,
  defaultStream: string,
  defaultMedium: string,
): Array<Omit<StudentRecord, 'createdAt' | 'updatedAt'>> {
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true });
  const sheetName =
    wb.SheetNames.find((n) => n.toLowerCase().includes('data sheet')) ??
    wb.SheetNames.find((n) => n.toLowerCase().includes('student')) ??
    wb.SheetNames[0];
  const ws = wb.Sheets[sheetName];
  if (!ws) return [];

  const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
  if (matrix.length === 0) return [];

  // Auto-detect actual header row (supports flat Row 1 exports as well as Row 10+ school workbooks)
  let headerRowIdx = -1;
  let headers: string[] = [];
  for (let r = 0; r < Math.min(matrix.length, 30); r++) {
    const normalized = (matrix[r] || []).map(normalizeHeader);
    const hasName = normalized.some((h) => h.includes('name of student') || h === 'name' || h === 'student name');
    const hasRoll = normalized.some((h) => h.includes('roll'));
    if (hasName && hasRoll) {
      headerRowIdx = r;
      headers = normalized;
      break;
    }
  }

  if (headerRowIdx === -1) {
    // Fallback: look for any row with 'name' or 'roll'
    for (let r = 0; r < Math.min(matrix.length, 30); r++) {
      const normalized = (matrix[r] || []).map(normalizeHeader);
      if (normalized.some((h) => h.includes('name') || h.includes('roll'))) {
        headerRowIdx = r;
        headers = normalized;
        break;
      }
    }
  }

  if (headerRowIdx === -1) return [];

  const imported: Array<Omit<StudentRecord, 'createdAt' | 'updatedAt'>> = [];
  for (let i = headerRowIdx + 1; i < matrix.length; i++) {
    const row = matrix[i] || [];
    const roll = String(
      getCellByAliases(row, headers, ['roll no', 'roll number', 'rollno', 'roll']),
    ).trim();
    const name = String(
      getCellByAliases(row, headers, ['name of student', 'student name', 'name']),
    ).trim();

    if (!roll || !name || name.toLowerCase() === 'name of student') continue;

    const rawGender = String(getCellByAliases(row, headers, ['gender', 'sex'])).trim().toLowerCase();
    const gender: Gender =
      rawGender.startsWith('g') || rawGender === 'female' || rawGender === 'f'
        ? 'Girl'
        : rawGender.startsWith('b') || rawGender === 'male' || rawGender === 'm'
          ? 'Boy'
          : 'Other';

    const rawCat = String(getCellByAliases(row, headers, ['category', 'caste'])).toUpperCase().trim();
    const category: Category =
      rawCat.includes('SC')
        ? 'SC'
        : rawCat.includes('ST')
          ? 'ST'
          : rawCat.includes('OBC')
            ? 'OBC'
            : 'GEN.';

    const rowClass =
      String(getCellByAliases(row, headers, ['class'])).trim() || defaultClassName;
    const rowStream =
      String(getCellByAliases(row, headers, ['stream'])).trim() || defaultStream;

    imported.push({
      id: `stu_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
      ownerId,
      rollNo: roll.slice(0, 32),
      scholarNo: String(getCellByAliases(row, headers, ['scholar no', 'scholar number', 'admission no'])).slice(0, 40),
      name: name.slice(0, 120),
      fatherName: String(getCellByAliases(row, headers, ['father s name', 'fathers name', 'father name'])).slice(0, 120),
      motherName: String(getCellByAliases(row, headers, ['mother s name', 'mothers name', 'mother name'])).slice(0, 120),
      dob: formatExcelDate(getCellByAliases(row, headers, ['date of birth', 'dob'])),
      className: rowClass.slice(0, 32),
      stream: rowStream.slice(0, 64),
      section: String(getCellByAliases(row, headers, ['section']) || 'A').slice(0, 16),
      gender,
      category,
      subCategory: '',
      religion: String(getCellByAliases(row, headers, ['religion'])).slice(0, 40),
      samagraId: String(getCellByAliases(row, headers, ['samagra id', 'samagra'])).slice(0, 32),
      familyId: String(getCellByAliases(row, headers, ['family id'])).slice(0, 32),
      aadhaarNo: String(getCellByAliases(row, headers, ['aadhaar', 'aadhar'])).slice(0, 24),
      pen: String(getCellByAliases(row, headers, ['pen'])).slice(0, 32),
      apaarId: String(getCellByAliases(row, headers, ['apaar'])).slice(0, 32),
      medium: String(getCellByAliases(row, headers, ['medium']) || defaultMedium).slice(0, 32),
      admissionDate: formatExcelDate(getCellByAliases(row, headers, ['admission date'])),
      admissionClass: rowClass.slice(0, 32),
    });
  }

  return imported;
}

export type MarksExportMode = 'main-exam' | 'main-monthly' | 'add-exam' | 'add-monthly' | 'co-scholastic';

export function exportMarksToExcel(
  workspace: SchoolWorkspace,
  students: StudentRecord[],
  marksMap: Record<string, StudentMarksRecord>,
  mode: MarksExportMode,
  selectedExam: ExamName,
  selectedMonth: MonthName,
): string {
  const wb = XLSX.utils.book_new();
  const rows = students.map((stu) => {
    const rec = marksMap[stu.id];
    const row: Record<string, string | number> = {
      'Roll No.': stu.rollNo,
      'Name Of Student': stu.name,
    };

    if (mode === 'main-exam' || mode === 'add-exam') {
      const list =
        mode === 'main-exam'
          ? workspace.mainSubjects
          : workspace.additionalSubjects.filter((s) => s.name.trim() !== '');
      const bucket = mode === 'main-exam' ? rec?.examMain?.[selectedExam] : rec?.examAdditional?.[selectedExam];
      for (const sub of list) {
        row[`${sub.name} (Written)`] = bucket?.[sub.id]?.written ?? '';
        row[`${sub.name} (Oral/Proj)`] = bucket?.[sub.id]?.oral ?? '';
      }
    } else if (mode === 'main-monthly' || mode === 'add-monthly') {
      const list =
        mode === 'main-monthly'
          ? workspace.mainSubjects
          : workspace.additionalSubjects.filter((s) => s.name.trim() !== '');
      const bucket =
        mode === 'main-monthly'
          ? rec?.monthlyMain?.[selectedMonth]
          : rec?.monthlyAdditional?.[selectedMonth];
      for (const sub of list) {
        row[sub.name] = bucket?.[sub.id] ?? '';
      }
    } else {
      const bucket = rec?.coScholastic?.[selectedExam];
      for (const cs of workspace.coScholasticSubjects) {
        row[cs.name] = bucket?.[cs.id] ?? '';
      }
    }
    return row;
  });

  const label =
    mode === 'main-monthly' || mode === 'add-monthly' ? selectedMonth : selectedExam;
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{ 'Roll No.': '', 'Name Of Student': '' }]),
    `Marks_${label}`.slice(0, 31),
  );
  const safeClass = (workspace.profile.className || 'Class').replace(/[^a-zA-Z0-9]+/g, '_');
  return writeWorkbookBlob(wb, `Marks_${safeClass}_${mode}_${label}.xlsx`);
}

export function parseMarksFromExcelBuffer(
  buffer: ArrayBuffer,
  workspace: SchoolWorkspace,
  students: StudentRecord[],
  marksMap: Record<string, StudentMarksRecord>,
  uid: string,
  mode: MarksExportMode,
  selectedExam: ExamName,
  selectedMonth: MonthName,
): Array<{
  studentId: string;
  record: StudentMarksRecord;
  field: 'monthlyMain' | 'monthlyAdditional' | 'examMain' | 'examAdditional' | 'coScholastic';
}> {
  const wb = XLSX.read(buffer, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  if (!ws) return [];

  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
  const byRoll = new Map<string, StudentRecord>();
  for (const s of students) {
    byRoll.set(s.rollNo.trim().toLowerCase(), s);
  }

  const allowedGrades = new Set<CoScholasticGrade>(['A+', 'A', 'B+', 'B', 'C+', 'C', 'D', 'E', '']);
  const updates: Array<{
    studentId: string;
    record: StudentMarksRecord;
    field: 'monthlyMain' | 'monthlyAdditional' | 'examMain' | 'examAdditional' | 'coScholastic';
  }> = [];

  for (const row of rows) {
    const rollKey = String(row['Roll No.'] ?? row['Roll Number'] ?? row['Roll'] ?? '')
      .trim()
      .toLowerCase();
    const stu = byRoll.get(rollKey);
    if (!stu) continue;

    const rec = structuredClone(marksMap[stu.id] ?? createEmptyMarksRecord(uid, stu.id));

    if (mode === 'main-exam' || mode === 'add-exam') {
      const list =
        mode === 'main-exam'
          ? workspace.mainSubjects
          : workspace.additionalSubjects.filter((s) => s.name.trim() !== '');
      const field = mode === 'main-exam' ? 'examMain' : 'examAdditional';
      const bucket = { ...(rec[field][selectedExam] ?? {}) };
      for (const sub of list) {
        const rawW = row[`${sub.name} (Written)`] ?? row[sub.name];
        const rawO = row[`${sub.name} (Oral/Proj)`] ?? row[`${sub.name} (Oral)`];
        const w = rawW !== undefined && String(rawW).trim() !== '' && Number.isFinite(Number(rawW))
          ? Number(rawW)
          : bucket[sub.id]?.written ?? null;
        const o = rawO !== undefined && String(rawO).trim() !== '' && Number.isFinite(Number(rawO))
          ? Number(rawO)
          : bucket[sub.id]?.oral ?? null;
        bucket[sub.id] = { written: w, oral: o };
      }
      rec[field][selectedExam] = bucket;
      updates.push({ studentId: stu.id, record: rec, field });
    } else if (mode === 'main-monthly' || mode === 'add-monthly') {
      const list =
        mode === 'main-monthly'
          ? workspace.mainSubjects
          : workspace.additionalSubjects.filter((s) => s.name.trim() !== '');
      const field = mode === 'main-monthly' ? 'monthlyMain' : 'monthlyAdditional';
      const bucket = { ...(rec[field][selectedMonth] ?? {}) };
      for (const sub of list) {
        const rawVal = row[sub.name];
        if (rawVal !== undefined && String(rawVal).trim() !== '' && Number.isFinite(Number(rawVal))) {
          bucket[sub.id] = Number(rawVal);
        }
      }
      rec[field][selectedMonth] = bucket;
      updates.push({ studentId: stu.id, record: rec, field });
    } else {
      const bucket = { ...(rec.coScholastic[selectedExam] ?? {}) };
      for (const cs of workspace.coScholasticSubjects) {
        const rawG = String(row[cs.name] ?? '').trim().toUpperCase() as CoScholasticGrade;
        if (allowedGrades.has(rawG)) {
          bucket[cs.id] = rawG;
        }
      }
      rec.coScholastic[selectedExam] = bucket;
      updates.push({ studentId: stu.id, record: rec, field: 'coScholastic' });
    }
  }

  return updates;
}
