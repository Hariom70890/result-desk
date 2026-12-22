export const MONTHS = [
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
  'January',
  'February',
  'March',
] as const;

export type MonthName = (typeof MONTHS)[number];

export const TERM_EXAMS = ['Quarterly', 'Half Yearly', 'Pre-Board', 'Annual'] as const;
export type ExamName = (typeof TERM_EXAMS)[number];

export const ALL_RESULT_EXAMS = [
  'Quarterly',
  'Half Yearly',
  'Pre-Board',
  'Annual',
  'Annual (Final)',
] as const;
export type ResultExamScope = (typeof ALL_RESULT_EXAMS)[number];

export const SCHOOL_CLASSES = [
  'Playgroup',
  'Nursery',
  'LKG',
  'UKG',
  '1st',
  '2nd',
  '3rd',
  '4th',
  '5th',
  '6th',
  '7th',
  '8th',
  '9th',
  '10th',
  '11th',
  '12th',
] as const;
export type SchoolClassName = (typeof SCHOOL_CLASSES)[number];

export const SENIOR_STREAMS = [
  'Science (PCM)',
  'Science (PCB)',
  'Commerce',
  'Arts / Humanities',
  'Agriculture',
] as const;
export type SeniorStreamName = (typeof SENIOR_STREAMS)[number];

export type Gender = 'Boy' | 'Girl' | 'Other';
export type Category = 'SC' | 'ST' | 'OBC' | 'GEN.';
export type CoScholasticGrade = 'A+' | 'A' | 'B+' | 'B' | 'C+' | 'C' | 'D' | 'E' | '';

export interface SchoolProfile {
  schoolName: string;
  diseCode: string;
  medium: string;
  className: string;
  stream?: string;
  session: string;
  block: string;
  district: string;
  sankul: string;
  assemblyConstituency: string;
  schoolCategory: string;
  contact: string;
  email: string;
  address: string;
  headOfSchool: string;
  examInCharge: string;
  logoUrl?: string;
}

export interface SubjectItem {
  id: string;
  name: string;
  teacherName: string;
}

export interface CoScholasticItem {
  id: string;
  category: 'Co-Curricular' | 'Social Activities';
  name: string;
}

export interface MarksSetting {
  monthlyMax: number;
  quarterlyWrittenMax: number;
  quarterlyOralMax: number;
  halfYearlyWrittenMax: number;
  halfYearlyOralMax: number;
  preBoardWrittenMax: number;
  preBoardOralMax: number;
  annualWrittenMax: number;
  annualProjectMax: number;
  additionalMonthlyMax: number;
  additionalExamMax: number;
}

export interface DateSheetPaper {
  paperNo: number;
  date: string;
  subject: string;
  time: string;
}

export type DateSheetMap = Record<ExamName, DateSheetPaper[]>;
export type WorkingDaysMap = Record<MonthName, number>;

export interface ClassWorkspaceConfig {
  className: string;
  stream?: string;
  mainSubjects: SubjectItem[];
  additionalSubjects: SubjectItem[];
  marksSetting: MarksSetting;
  dateSheet: DateSheetMap;
}

export interface SchoolWorkspace {
  ownerId: string;
  profile: SchoolProfile;
  mainSubjects: SubjectItem[];
  additionalSubjects: SubjectItem[];
  coScholasticSubjects: CoScholasticItem[];
  marksSetting: MarksSetting;
  dateSheet: DateSheetMap;
  workingDays: WorkingDaysMap;
  classConfigs?: Record<string, ClassWorkspaceConfig>;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudentRecord {
  id: string;
  ownerId: string;
  rollNo: string;
  scholarNo: string;
  name: string;
  fatherName: string;
  motherName: string;
  dob: string;
  className: string;
  stream?: string;
  section: string;
  gender: Gender;
  category: Category;
  subCategory: string;
  religion: string;
  samagraId: string;
  familyId: string;
  aadhaarNo: string;
  pen: string;
  apaarId: string;
  medium: string;
  admissionDate: string;
  admissionClass: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExamScoreEntry {
  written: number | null;
  oral: number | null;
}

export interface StudentMarksRecord {
  id: string;
  ownerId: string;
  studentId: string;
  monthlyMain: Record<MonthName, Record<string, number | null>>;
  monthlyAdditional: Record<MonthName, Record<string, number | null>>;
  examMain: Record<ExamName, Record<string, ExamScoreEntry>>;
  examAdditional: Record<ExamName, Record<string, ExamScoreEntry>>;
  coScholastic: Record<ExamName, Record<string, CoScholasticGrade>>;
  monthlyAttendance: Record<MonthName, number | null>;
  examAttendance: Record<ExamName, Record<string, 'P' | 'A' | ''>>;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CertificateRecord {
  id: string;
  ownerId: string;
  studentId: string;
  rollNo: string;
  scholarNo: string;
  studentName: string;
  fatherName: string;
  motherName: string;
  dob: string;
  gender: string;
  category: string;
  subCategory: string;
  religion: string;
  samagraId: string;
  familyId: string;
  aadhaarNo: string;
  pen: string;
  apaarId: string;
  medium: string;
  tcNo: string;
  tcIssueDate: string;
  admissionDate: string;
  lastClassPassedDate: string;
  admissionClass: string;
  lastPassedClass: string;
  presentClass: string;
  result: string;
  behaviour: string;
  attendance: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GradeRule {
  grade: 'A+' | 'A' | 'B+' | 'B' | 'C+' | 'C' | 'D' | 'E';
  minPercent: number;
  rangeLabel: string;
  remark: string;
}

export type AuthRole = 'admin' | 'school';

export interface AuthSessionUser {
  role: AuthRole;
  loginId: string;
  schoolId: string | null;
  schoolName: string;
  diseCode?: string;
}

export interface AuthStatusResponse {
  ok: boolean;
  mongoConfigured: boolean;
  adminConfigured: boolean;
  adminClaimed: boolean;
  envAdminConfigured: boolean;
  totalSchools: number;
}

export interface AdminSchoolSummary {
  id: string;
  loginId: string | null;
  plainPassword?: string | null;
  hasAccount: boolean;
  active: boolean;
  profile: SchoolProfile;
  studentCount: number;
  certificateCount: number;
  createdAt?: string;
  updatedAt?: string;
  lastLoginAt?: string;
  isLegacyPrimary?: boolean;
}

export interface CreateAdminSchoolPayload {
  loginId: string;
  password: string;
  active?: boolean;
  profile: SchoolProfile;
}

export interface UpdateAdminSchoolPayload {
  loginId?: string;
  password?: string;
  active?: boolean;
  profile?: Partial<SchoolProfile>;
}

