import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { MongoClient, type Db } from 'mongodb';
import { createServer as createViteServer } from 'vite';
import type {
  AdminSchoolSummary,
  AuthRole,
  AuthSessionUser,
  Category,
  CertificateRecord,
  ClassWorkspaceConfig,
  CoScholasticGrade,
  CoScholasticItem,
  DateSheetMap,
  ExamName,
  Gender,
  MarksSetting,
  MonthName,
  SchoolProfile,
  SchoolWorkspace,
  StudentMarksRecord,
  StudentRecord,
  SubjectItem,
  WorkingDaysMap,
} from './src/types/school.ts';
import {
  getClassConfigKey,
  getClassPreset,
  normalizeClassLabel,
  normalizeStreamLabel,
} from './src/utils/classPresets.ts';

const PORT = 3000;
const DEFAULT_DB_NAME = 'school_result_2026_27';
const DEFAULT_SCHOOL_OWNER_ID = 'primary_school';

const MONTHS_LIST: readonly MonthName[] = [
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
];

const TERM_EXAMS_LIST: readonly ExamName[] = ['Quarterly', 'Half Yearly', 'Pre-Board', 'Annual'];

const ALLOWED_MARKS_FIELDS = new Set([
  'monthlyMain',
  'monthlyAdditional',
  'examMain',
  'examAdditional',
  'coScholastic',
  'monthlyAttendance',
  'examAttendance',
]);

const ALLOWED_CO_GRADES = new Set<CoScholasticGrade>(['A+', 'A', 'B+', 'B', 'C+', 'C', 'D', 'E', '']);
const ALLOWED_GENDERS = new Set<Gender>(['Boy', 'Girl', 'Other']);
const ALLOWED_CATEGORIES = new Set<Category>(['SC', 'ST', 'OBC', 'GEN.']);

interface AuthenticatedUser {
  uid: string;
  role: AuthRole;
  loginId: string;
  schoolId: string | null;
  email: string;
  className: string;
  stream: string;
}

interface AuthedRequest extends Request {
  authUser?: AuthenticatedUser;
}

interface SchoolAccountDoc {
  id: string;
  loginId: string;
  passwordHash: string;
  passwordEncrypted?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
}

interface MasterAdminAuthDoc {
  _id: string;
  loginId: string;
  passwordHash: string;
  createdAt: string;
  updatedAt: string;
}

interface SessionDoc {
  tokenHash: string;
  role: AuthRole;
  schoolId: string | null;
  loginId: string;
  createdAt: Date;
  expiresAt: Date;
}

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const SESSION_COOKIE_NAME = 'rs_session';
const LOGIN_ID_REGEX = /^[a-z0-9._@-]{3,64}$/;
const MASTER_ADMIN_DOC_ID = 'master_admin';
const VAULT_KEY_DOC_ID = 'vault_key';
const LOCKED_SCHOOL_PROFILE_FIELDS: readonly (keyof SchoolProfile)[] = ['schoolName', 'session'];

class HttpError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// Cryptographic password hashing & constant-time comparison helpers
function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex || !/^[a-f0-9]+$/i.test(keyHex)) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const stored = Buffer.from(keyHex, 'hex');
    if (derived.length !== stored.length) return false;
    return crypto.timingSafeEqual(derived, stored);
  } catch {
    return false;
  }
}

function constantTimeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

// AES-256-GCM encryption vault for admin-only password viewing (login verification always uses scrypt hash)
let cachedVaultKey: Buffer | null = null;

async function getVaultKey(db: Db): Promise<Buffer> {
  const envKey = process.env.CREDENTIAL_ENCRYPTION_KEY?.trim();
  if (envKey) {
    return crypto.createHash('sha256').update(envKey, 'utf8').digest();
  }
  if (cachedVaultKey) return cachedVaultKey;

  const authCol = db.collection<{ _id: string; keyHex?: string; createdAt?: string }>('app_auth');
  const existing = await authCol.findOne({ _id: VAULT_KEY_DOC_ID });
  if (existing?.keyHex && /^[a-f0-9]{64}$/i.test(existing.keyHex)) {
    cachedVaultKey = Buffer.from(existing.keyHex, 'hex');
    return cachedVaultKey;
  }

  const generatedHex = crypto.randomBytes(32).toString('hex');
  try {
    await authCol.insertOne({
      _id: VAULT_KEY_DOC_ID,
      keyHex: generatedHex,
      createdAt: new Date().toISOString(),
    });
    cachedVaultKey = Buffer.from(generatedHex, 'hex');
    return cachedVaultKey;
  } catch (err: unknown) {
    const code =
      err && typeof err === 'object' && 'code' in err ? (err as { code?: number }).code : undefined;
    if (code === 11000) {
      const winner = await authCol.findOne({ _id: VAULT_KEY_DOC_ID });
      if (winner?.keyHex && /^[a-f0-9]{64}$/i.test(winner.keyHex)) {
        cachedVaultKey = Buffer.from(winner.keyHex, 'hex');
        return cachedVaultKey;
      }
    }
    throw err;
  }
}

function encryptSchoolPassword(plain: string, key: Buffer): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

function decryptSchoolPassword(payload: string | undefined, key: Buffer): string | null {
  if (!payload || typeof payload !== 'string') return null;
  const parts = payload.split(':');
  if (parts.length !== 3) return null;
  const [ivHex, authTagHex, dataHex] = parts;
  if (
    !/^[a-f0-9]{24}$/i.test(ivHex) ||
    !/^[a-f0-9]{32}$/i.test(authTagHex) ||
    !/^[a-f0-9]*$/i.test(dataHex)
  ) {
    return null;
  }
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

function normalizeLoginId(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new HttpError(400, 'INVALID_LOGIN_ID', 'Login ID is required.');
  }
  const normalized = raw.trim().toLowerCase();
  if (!LOGIN_ID_REGEX.test(normalized)) {
    throw new HttpError(
      400,
      'INVALID_LOGIN_ID',
      'Login ID must be 3–64 characters using letters, numbers, dots, underscores, hyphens, or @.',
    );
  }
  return normalized;
}

function assertValidPassword(raw: unknown, label = 'Password'): string {
  if (typeof raw !== 'string' || raw.length < 6 || raw.length > 128) {
    throw new HttpError(400, 'INVALID_PASSWORD', `${label} must be between 6 and 128 characters.`);
  }
  return raw;
}

function getMasterAdminEnvConfig(): { loginId: string; passcode: string } {
  const rawLoginId = (process.env.ADMIN_LOGIN_ID || 'admin').trim().toLowerCase();
  const loginId = LOGIN_ID_REGEX.test(rawLoginId) ? rawLoginId : 'admin';
  const passcode = (process.env.ADMIN_PASSCODE || process.env.ADMIN_PASSWORD || '').trim();
  return { loginId, passcode };
}

// Lightweight in-memory failed login rate limiter (12 attempts per 10 min per IP + loginId)
const failedLoginBuckets = new Map<string, { count: number; resetAt: number }>();
const LOGIN_RATE_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_MAX_FAILURES = 12;

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

function assertLoginNotRateLimited(key: string): void {
  const now = Date.now();
  const entry = failedLoginBuckets.get(key);
  if (!entry) return;
  if (entry.resetAt <= now) {
    failedLoginBuckets.delete(key);
    return;
  }
  if (entry.count >= LOGIN_MAX_FAILURES) {
    throw new HttpError(
      429,
      'TOO_MANY_ATTEMPTS',
      'Too many failed sign-in attempts. Please wait a few minutes and try again.',
    );
  }
}

function recordLoginFailure(key: string): void {
  const now = Date.now();
  const entry = failedLoginBuckets.get(key);
  if (!entry || entry.resetAt <= now) {
    failedLoginBuckets.set(key, { count: 1, resetAt: now + LOGIN_RATE_WINDOW_MS });
  } else {
    entry.count += 1;
  }
  // Bound map size safely
  if (failedLoginBuckets.size > 5000) {
    for (const [k, v] of failedLoginBuckets.entries()) {
      if (v.resetAt <= now) failedLoginBuckets.delete(k);
    }
  }
}

function clearLoginFailures(key: string): void {
  failedLoginBuckets.delete(key);
}

// MongoDB singleton connection state
let mongoClientPromise: Promise<MongoClient> | null = null;
let indexesInitializedForDb: string | null = null;

function isMongoConfigured(): boolean {
  const uri = process.env.MONGODB_URI?.trim();
  return Boolean(uri && uri !== 'MY_MONGODB_URI');
}

async function getMongoDb(): Promise<Db> {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri || uri === 'MY_MONGODB_URI') {
    throw new HttpError(
      503,
      'MONGODB_NOT_CONFIGURED',
      'MongoDB connection string (MONGODB_URI) is not configured in server environment secrets.',
    );
  }

  const dbName = process.env.MONGODB_DB_NAME?.trim() || DEFAULT_DB_NAME;

  if (!mongoClientPromise) {
    const client = new MongoClient(uri, {
      serverSelectionTimeoutMS: 8000,
      connectTimeoutMS: 8000,
    });
    mongoClientPromise = client.connect().catch((err) => {
      mongoClientPromise = null;
      throw err;
    });
  }

  let client: MongoClient;
  try {
    client = await mongoClientPromise;
  } catch (err) {
    mongoClientPromise = null;
    console.error('MongoDB connection failed:', err instanceof Error ? err.message : String(err));
    throw new HttpError(
      503,
      'MONGODB_CONNECTION_FAILED',
      'Unable to connect to MongoDB. Please verify MONGODB_URI and network access rules.',
    );
  }

  const db = client.db(dbName);
  if (indexesInitializedForDb !== dbName) {
    await Promise.all([
      db.collection('schools').createIndex({ ownerId: 1 }, { unique: true }),
      db.collection('students').createIndex({ ownerId: 1, id: 1 }, { unique: true }),
      db.collection('marks').createIndex({ ownerId: 1, studentId: 1 }, { unique: true }),
      db.collection('certificates').createIndex({ ownerId: 1, id: 1 }, { unique: true }),
      db.collection('school_accounts').createIndex({ id: 1 }, { unique: true }),
      db.collection('school_accounts').createIndex({ loginId: 1 }, { unique: true }),
      db.collection('sessions').createIndex({ tokenHash: 1 }, { unique: true }),
      db.collection('sessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      db.collection('sessions').createIndex({ schoolId: 1 }),
    ]);
    indexesInitializedForDb = dbName;
  }
  return db;
}

// Validation and NoSQL operator sanitization helpers
function assertNoDangerousKeys(value: unknown, depth = 0): void {
  if (depth > 12) {
    throw new HttpError(400, 'INVALID_PAYLOAD', 'Payload nesting exceeds maximum allowed depth.');
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      assertNoDangerousKeys(item, depth + 1);
    }
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const [key, val] of Object.entries(value)) {
      if (
        key.startsWith('$') ||
        key.includes('.') ||
        key === '__proto__' ||
        key === 'constructor' ||
        key === 'prototype'
      ) {
        throw new HttpError(400, 'INVALID_KEY', 'Payload contains disallowed field name.');
      }
      assertNoDangerousKeys(val, depth + 1);
    }
  }
}

function assertValidId(value: unknown, label: string): string {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(value)) {
    throw new HttpError(400, 'INVALID_ID', `Invalid ${label}.`);
  }
  return value;
}

function asString(value: unknown, maxLen = 300): string {
  if (typeof value !== 'string') return '';
  return value.slice(0, maxLen);
}

function asNumber(value: unknown, fallback = 0, min = 0, max = 10000): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function asNullableNumber(value: unknown, min = 0, max = 1000): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.max(min, Math.min(max, n));
}

const MAX_LOGO_DATA_URL_LENGTH = 500_000;
const SAFE_RASTER_DATA_URL_RE = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/]+=*$/;

function sanitizeSchoolLogoUrl(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  if (typeof raw !== 'string') {
    throw new HttpError(400, 'INVALID_LOGO', 'School logo must be a valid image.');
  }
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('data:')) {
    if (trimmed.length > MAX_LOGO_DATA_URL_LENGTH) {
      throw new HttpError(400, 'INVALID_LOGO', 'School logo image is too large. Please upload a smaller PNG, JPG, or WebP file.');
    }
    if (!SAFE_RASTER_DATA_URL_RE.test(trimmed)) {
      throw new HttpError(400, 'INVALID_LOGO', 'Only PNG, JPG, or WebP logo images are allowed (SVG is not supported).');
    }
    return trimmed;
  }
  if (trimmed.length > 1000) {
    throw new HttpError(400, 'INVALID_LOGO', 'School logo URL is too long.');
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      throw new HttpError(400, 'INVALID_LOGO', 'School logo URL must use https:// or be an uploaded PNG/JPG/WebP image.');
    }
    return parsed.toString();
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(400, 'INVALID_LOGO', 'School logo URL is invalid.');
  }
}

function sanitizeSchoolProfile(input: unknown, fallbackEmail = ''): SchoolProfile {
  const src = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const className = asString(src.className, 32) || '6th';
  const stream = normalizeStreamLabel(className, asString(src.stream, 64));
  return {
    schoolName: asString(src.schoolName, 200) || 'GOVT. EXCELLENCE SCHOOL',
    diseCode: asString(src.diseCode, 64),
    medium: asString(src.medium, 64),
    className,
    stream,
    session: asString(src.session, 32) || '2026-27',
    block: asString(src.block, 120),
    district: asString(src.district, 120),
    sankul: asString(src.sankul, 150),
    assemblyConstituency: asString(src.assemblyConstituency, 150),
    schoolCategory: asString(src.schoolCategory, 80),
    contact: asString(src.contact, 64),
    email: asString(src.email, 160) || fallbackEmail,
    address: asString(src.address, 300),
    headOfSchool: asString(src.headOfSchool, 120),
    examInCharge: asString(src.examInCharge, 120),
    logoUrl: sanitizeSchoolLogoUrl(src.logoUrl),
  };
}

function sanitizeSubjectList(input: unknown, maxItems = 20): SubjectItem[] {
  if (!Array.isArray(input)) {
    throw new HttpError(400, 'INVALID_SUBJECTS', 'Subjects must be an array.');
  }
  return input.slice(0, maxItems).map((item, idx) => {
    const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const id = asString(obj.id, 64).replace(/[^a-zA-Z0-9_-]/g, '') || `sub_${idx + 1}`;
    return {
      id,
      name: asString(obj.name, 100),
      teacherName: asString(obj.teacherName, 120),
    };
  });
}

function sanitizeCoScholasticList(input: unknown): CoScholasticItem[] {
  if (!Array.isArray(input)) {
    throw new HttpError(400, 'INVALID_COSCHOLASTIC', 'Co-scholastic subjects must be an array.');
  }
  return input.slice(0, 30).map((item, idx) => {
    const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const id = asString(obj.id, 64).replace(/[^a-zA-Z0-9_-]/g, '') || `cs_${idx + 1}`;
    const category =
      obj.category === 'Co-Curricular' || obj.category === 'Social Activities'
        ? obj.category
        : 'Co-Curricular';
    return {
      id,
      category,
      name: asString(obj.name, 120),
    };
  });
}

function sanitizeMarksSetting(input: unknown): MarksSetting {
  const src = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  return {
    monthlyMax: asNumber(src.monthlyMax, 20, 0, 500),
    quarterlyWrittenMax: asNumber(src.quarterlyWrittenMax, 50, 0, 500),
    quarterlyOralMax: asNumber(src.quarterlyOralMax, 10, 0, 500),
    halfYearlyWrittenMax: asNumber(src.halfYearlyWrittenMax, 50, 0, 500),
    halfYearlyOralMax: asNumber(src.halfYearlyOralMax, 10, 0, 500),
    preBoardWrittenMax: asNumber(src.preBoardWrittenMax, 50, 0, 500),
    preBoardOralMax: asNumber(src.preBoardOralMax, 10, 0, 500),
    annualWrittenMax: asNumber(src.annualWrittenMax, 60, 0, 500),
    annualProjectMax: asNumber(src.annualProjectMax, 20, 0, 500),
    additionalMonthlyMax: asNumber(src.additionalMonthlyMax, 20, 0, 500),
    additionalExamMax: asNumber(src.additionalExamMax, 50, 0, 500),
  };
}

function sanitizeWorkingDays(input: unknown): WorkingDaysMap {
  const src = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const out = {} as WorkingDaysMap;
  for (const month of MONTHS_LIST) {
    out[month] = asNumber(src[month], 0, 0, 31);
  }
  return out;
}

function sanitizeDateSheet(input: unknown): DateSheetMap {
  const src = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const out = {} as DateSheetMap;
  for (const exam of TERM_EXAMS_LIST) {
    const arr = Array.isArray(src[exam]) ? (src[exam] as unknown[]) : [];
    out[exam] = arr.slice(0, 20).map((paper, idx) => {
      const p = (paper && typeof paper === 'object' ? paper : {}) as Record<string, unknown>;
      return {
        paperNo: asNumber(p.paperNo, idx + 1, 1, 50),
        date: asString(p.date, 32),
        subject: asString(p.subject, 120),
        time: asString(p.time, 64),
      };
    });
  }
  return out;
}

function sanitizeClassConfigs(input: unknown): Record<string, ClassWorkspaceConfig> {
  if (!input || typeof input !== 'object') {
    throw new HttpError(400, 'INVALID_CLASS_CONFIGS', 'Class configs must be an object.');
  }
  const out: Record<string, ClassWorkspaceConfig> = {};
  for (const [rawKey, rawVal] of Object.entries(input as Record<string, unknown>).slice(0, 40)) {
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(rawKey) || !rawVal || typeof rawVal !== 'object') {
      continue;
    }
    const val = rawVal as Record<string, unknown>;
    const className = normalizeClassLabel(asString(val.className, 32) || '6th');
    const stream = normalizeStreamLabel(className, asString(val.stream, 64));
    const mainSubjects = Array.isArray(val.mainSubjects)
      ? sanitizeSubjectList(val.mainSubjects, 12)
      : getClassPreset(className, stream).mainSubjects;
    const additionalSubjects = Array.isArray(val.additionalSubjects)
      ? sanitizeSubjectList(val.additionalSubjects, 12)
      : getClassPreset(className, stream).additionalSubjects;
    const marksSetting = sanitizeMarksSetting(val.marksSetting);
    const dateSheet = sanitizeDateSheet(val.dateSheet);
    out[rawKey] = {
      className,
      stream,
      mainSubjects,
      additionalSubjects,
      marksSetting,
      dateSheet,
    };
  }
  return out;
}

function sanitizeStudentInput(
  input: unknown,
  studentId: string,
  ownerId: string,
): Omit<StudentRecord, 'createdAt' | 'updatedAt'> {
  if (!input || typeof input !== 'object') {
    throw new HttpError(400, 'INVALID_STUDENT', 'Student payload is required.');
  }
  const src = input as Record<string, unknown>;
  const name = asString(src.name, 160).trim();
  const rollNo = asString(src.rollNo, 32).trim();
  if (!name || !rollNo) {
    throw new HttpError(400, 'INVALID_STUDENT', 'Student rollNo and name are required.');
  }
  const gender: Gender = ALLOWED_GENDERS.has(src.gender as Gender) ? (src.gender as Gender) : 'Boy';
  const category: Category = ALLOWED_CATEGORIES.has(src.category as Category)
    ? (src.category as Category)
    : 'GEN.';

  const className = asString(src.className, 32) || '6th';
  return {
    id: studentId,
    ownerId,
    rollNo,
    scholarNo: asString(src.scholarNo, 64),
    name,
    fatherName: asString(src.fatherName, 160),
    motherName: asString(src.motherName, 160),
    dob: asString(src.dob, 32),
    className,
    stream: normalizeStreamLabel(className, asString(src.stream, 64)),
    section: asString(src.section, 16) || 'A',
    gender,
    category,
    subCategory: asString(src.subCategory, 64),
    religion: asString(src.religion, 64),
    samagraId: asString(src.samagraId, 64),
    familyId: asString(src.familyId, 64),
    aadhaarNo: asString(src.aadhaarNo, 64),
    pen: asString(src.pen, 64),
    apaarId: asString(src.apaarId, 64),
    medium: asString(src.medium, 64),
    admissionDate: asString(src.admissionDate, 32),
    admissionClass: asString(src.admissionClass, 32),
  };
}

function sanitizeCertificateInput(
  input: unknown,
  certId: string,
  ownerId: string,
): Omit<CertificateRecord, 'createdAt' | 'updatedAt'> {
  if (!input || typeof input !== 'object') {
    throw new HttpError(400, 'INVALID_CERTIFICATE', 'Certificate payload is required.');
  }
  const src = input as Record<string, unknown>;
  const studentId = assertValidId(src.studentId, 'studentId');
  const studentName = asString(src.studentName, 160).trim();
  if (!studentName) {
    throw new HttpError(400, 'INVALID_CERTIFICATE', 'Student name is required.');
  }

  return {
    id: certId,
    ownerId,
    studentId,
    rollNo: asString(src.rollNo, 32),
    scholarNo: asString(src.scholarNo, 64),
    studentName,
    fatherName: asString(src.fatherName, 160),
    motherName: asString(src.motherName, 160),
    dob: asString(src.dob, 32),
    gender: asString(src.gender, 32),
    category: asString(src.category, 32),
    subCategory: asString(src.subCategory, 64),
    religion: asString(src.religion, 64),
    samagraId: asString(src.samagraId, 64),
    familyId: asString(src.familyId, 64),
    aadhaarNo: asString(src.aadhaarNo, 64),
    pen: asString(src.pen, 64),
    apaarId: asString(src.apaarId, 64),
    medium: asString(src.medium, 64),
    tcNo: asString(src.tcNo, 64),
    tcIssueDate: asString(src.tcIssueDate, 32),
    admissionDate: asString(src.admissionDate, 32),
    lastClassPassedDate: asString(src.lastClassPassedDate, 32),
    admissionClass: asString(src.admissionClass, 32),
    lastPassedClass: asString(src.lastPassedClass, 32),
    presentClass: asString(src.presentClass, 32),
    result: asString(src.result, 64),
    behaviour: asString(src.behaviour, 120),
    attendance: asString(src.attendance, 64),
  };
}

function sanitizeMarksFieldValue(field: string, value: unknown): unknown {
  const src = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;

  if (field === 'monthlyMain' || field === 'monthlyAdditional') {
    const out: Record<string, Record<string, number | null>> = {};
    for (const m of MONTHS_LIST) {
      const mObj = (src[m] && typeof src[m] === 'object' ? src[m] : {}) as Record<string, unknown>;
      const cleanSub: Record<string, number | null> = {};
      for (const [subId, score] of Object.entries(mObj)) {
        if (/^[a-zA-Z0-9_-]{1,64}$/.test(subId)) {
          cleanSub[subId] = asNullableNumber(score, 0, 1000);
        }
      }
      out[m] = cleanSub;
    }
    return out;
  }

  if (field === 'examMain' || field === 'examAdditional') {
    const out: Record<string, Record<string, { written: number | null; oral: number | null }>> = {};
    for (const e of TERM_EXAMS_LIST) {
      const eObj = (src[e] && typeof src[e] === 'object' ? src[e] : {}) as Record<string, unknown>;
      const cleanSub: Record<string, { written: number | null; oral: number | null }> = {};
      for (const [subId, entry] of Object.entries(eObj)) {
        if (/^[a-zA-Z0-9_-]{1,64}$/.test(subId) && entry && typeof entry === 'object') {
          const item = entry as Record<string, unknown>;
          cleanSub[subId] = {
            written: asNullableNumber(item.written, 0, 1000),
            oral: asNullableNumber(item.oral, 0, 1000),
          };
        }
      }
      out[e] = cleanSub;
    }
    return out;
  }

  if (field === 'coScholastic') {
    const out: Record<string, Record<string, CoScholasticGrade>> = {};
    for (const e of TERM_EXAMS_LIST) {
      const eObj = (src[e] && typeof src[e] === 'object' ? src[e] : {}) as Record<string, unknown>;
      const cleanSub: Record<string, CoScholasticGrade> = {};
      for (const [csId, grade] of Object.entries(eObj)) {
        if (/^[a-zA-Z0-9_-]{1,64}$/.test(csId)) {
          const g = typeof grade === 'string' && ALLOWED_CO_GRADES.has(grade as CoScholasticGrade)
            ? (grade as CoScholasticGrade)
            : '';
          cleanSub[csId] = g;
        }
      }
      out[e] = cleanSub;
    }
    return out;
  }

  if (field === 'monthlyAttendance') {
    const out: Record<string, number | null> = {};
    for (const m of MONTHS_LIST) {
      out[m] = asNullableNumber(src[m], 0, 31);
    }
    return out;
  }

  if (field === 'examAttendance') {
    const out: Record<string, Record<string, 'P' | 'A' | ''>> = {};
    for (const e of TERM_EXAMS_LIST) {
      const eObj = (src[e] && typeof src[e] === 'object' ? src[e] : {}) as Record<string, unknown>;
      const cleanSub: Record<string, 'P' | 'A' | ''> = {};
      for (const [subId, status] of Object.entries(eObj)) {
        if (/^[a-zA-Z0-9_-]{1,64}$/.test(subId)) {
          cleanSub[subId] = status === 'P' || status === 'A' ? status : '';
        }
      }
      out[e] = cleanSub;
    }
    return out;
  }

  throw new HttpError(400, 'INVALID_MARKS_FIELD', 'Invalid marks field.');
}

// Default Workspace & Demo Dataset Builders
const DEFAULT_MAIN_SUBJECTS: SubjectItem[] = [
  { id: 'eng', name: 'ENGLISH', teacherName: '' },
  { id: 'hin', name: 'HINDI', teacherName: '' },
  { id: 'san', name: 'SANSKRIT', teacherName: '' },
  { id: 'mat', name: 'MATHEMATICS', teacherName: '' },
  { id: 'sci', name: 'SCIENCE', teacherName: '' },
  { id: 'soc', name: 'SOCIAL SCIENCE', teacherName: '' },
];

const DEFAULT_ADDITIONAL_SUBJECTS: SubjectItem[] = [
  { id: 'add1', name: 'COMPUTER', teacherName: '' },
  { id: 'add2', name: 'GENERAL KNOWLEDGE', teacherName: '' },
  { id: 'add3', name: 'DRAWING', teacherName: '' },
];

const DEFAULT_CO_SCHOLASTIC: CoScholasticItem[] = [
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

const DEFAULT_MARKS_SETTING: MarksSetting = {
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

const DEFAULT_WORKING_DAYS: WorkingDaysMap = {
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

function createDefaultDateSheet(subjects: SubjectItem[]): DateSheetMap {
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

function createDefaultSchoolWorkspace(
  ownerId: string,
  email = '',
  className = '6th',
  stream = '',
  inheritedProfile?: Partial<SchoolProfile>,
): SchoolWorkspace {
  const normClass = normalizeClassLabel(className);
  const normStream = normalizeStreamLabel(normClass, stream);
  const preset = getClassPreset(normClass, normStream);

  return {
    ownerId,
    profile: {
      schoolName: inheritedProfile?.schoolName || 'GOVT. EXCELLENCE SCHOOL',
      diseCode: inheritedProfile?.diseCode || '23140100101',
      medium: inheritedProfile?.medium || 'HINDI / ENGLISH',
      className: normClass,
      stream: normStream,
      session: inheritedProfile?.session || '2026-27',
      block: inheritedProfile?.block || 'DEFAULT BLOCK',
      district: inheritedProfile?.district || 'BHOPAL',
      sankul: inheritedProfile?.sankul || 'GOVT. HSS SANKUL',
      assemblyConstituency: inheritedProfile?.assemblyConstituency || '',
      schoolCategory: inheritedProfile?.schoolCategory || 'Government',
      contact: inheritedProfile?.contact || '',
      email: inheritedProfile?.email || email,
      address: inheritedProfile?.address || '',
      headOfSchool: inheritedProfile?.headOfSchool || '',
      examInCharge: inheritedProfile?.examInCharge || '',
      logoUrl: inheritedProfile?.logoUrl || '',
    },
    mainSubjects: preset.mainSubjects,
    additionalSubjects: preset.additionalSubjects,
    coScholasticSubjects: DEFAULT_CO_SCHOLASTIC,
    marksSetting: preset.marksSetting,
    dateSheet: createDefaultDateSheet([...preset.mainSubjects, ...preset.additionalSubjects]),
    workingDays: { ...DEFAULT_WORKING_DAYS },
  };
}

function createEmptyMarksRecord(ownerId: string, studentId: string): StudentMarksRecord {
  const monthlyMain = {} as StudentMarksRecord['monthlyMain'];
  const monthlyAdditional = {} as StudentMarksRecord['monthlyAdditional'];
  const monthlyAttendance = {} as StudentMarksRecord['monthlyAttendance'];
  for (const m of MONTHS_LIST) {
    monthlyMain[m] = {};
    monthlyAdditional[m] = {};
    monthlyAttendance[m] = null;
  }

  const examMain = {} as StudentMarksRecord['examMain'];
  const examAdditional = {} as StudentMarksRecord['examAdditional'];
  const coScholastic = {} as StudentMarksRecord['coScholastic'];
  const examAttendance = {} as StudentMarksRecord['examAttendance'];
  for (const e of TERM_EXAMS_LIST) {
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

function buildDemoDataset(
  ownerId: string,
  email: string,
  className = '6th',
  stream = '',
  existingWorkspace?: SchoolWorkspace | null,
) {
  const normClass = normalizeClassLabel(className);
  const normStream = normalizeStreamLabel(normClass, stream);
  const workspace = existingWorkspace
    ? {
        ...existingWorkspace,
        profile: {
          ...existingWorkspace.profile,
          className: normClass,
          stream: normStream,
        },
      }
    : createDefaultSchoolWorkspace(ownerId, email, normClass, normStream);

  if (!existingWorkspace) {
    workspace.profile.schoolName = 'GOVT. MODEL EXCELLENCE SCHOOL, BHOPAL';
    workspace.profile.headOfSchool = 'SHRI R. K. SHARMA';
    workspace.profile.examInCharge = 'SMT. S. TIWARI';
  }
  workspace.dateSheet.Annual = workspace.dateSheet.Annual.map((p, idx) => ({
    ...p,
    date: `2027-03-${String(10 + idx * 2).padStart(2, '0')}`,
  }));

  const normSlug = normClass.toLowerCase().replace(/[^a-z0-9]/g, '') || 'c';
  const streamSlug = normStream ? `_${normStream.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 4)}` : '';
  const idPrefix = `${normSlug}${streamSlug}`;
  const rollBase = normClass.replace(/[^0-9]/g, '') || normClass.slice(0, 2).toUpperCase();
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
    scoreRatio: number;
    weakSubjectIdx?: number;
  }> = [
    {
      id: `stu_${idPrefix}_01`,
      rollNo: `${rollBase}01`,
      scholarNo: `SC-2026-${rollBase}01`,
      name: 'Aarav Patel',
      fatherName: 'Rajesh Patel',
      motherName: 'Sunita Patel',
      dob: '2014-07-14',
      gender: 'Boy',
      category: 'OBC',
      scoreRatio: 0.88,
    },
    {
      id: `stu_${idPrefix}_02`,
      rollNo: `${rollBase}02`,
      scholarNo: `SC-2026-${rollBase}02`,
      name: 'Ananya Verma',
      fatherName: 'Mahesh Verma',
      motherName: 'Kavita Verma',
      dob: '2014-11-02',
      gender: 'Girl',
      category: 'GEN.',
      scoreRatio: 0.8,
    },
    {
      id: `stu_${idPrefix}_03`,
      rollNo: `${rollBase}03`,
      scholarNo: `SC-2026-${rollBase}03`,
      name: 'Rohan Ahirwar',
      fatherName: 'Kamlesh Ahirwar',
      motherName: 'Meena Ahirwar',
      dob: '2014-04-21',
      gender: 'Boy',
      category: 'SC',
      scoreRatio: 0.65,
    },
    {
      id: `stu_${idPrefix}_04`,
      rollNo: `${rollBase}04`,
      scholarNo: `SC-2026-${rollBase}04`,
      name: 'Priya Gond',
      fatherName: 'Dinesh Gond',
      motherName: 'Radha Gond',
      dob: '2015-01-09',
      gender: 'Girl',
      category: 'ST',
      scoreRatio: 0.62,
      weakSubjectIdx: Math.min(2, workspace.mainSubjects.length - 1),
    },
  ];

  const students: StudentRecord[] = demoProfiles.map((p) => ({
    id: p.id,
    ownerId,
    rollNo: p.rollNo,
    scholarNo: p.scholarNo,
    name: p.name,
    fatherName: p.fatherName,
    motherName: p.motherName,
    dob: p.dob,
    className: normClass,
    stream: normStream,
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
    admissionClass: normClass,
  }));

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

  const ms = workspace.marksSetting;
  const marks: StudentMarksRecord[] = demoProfiles.map((p) => {
    const rec = createEmptyMarksRecord(ownerId, p.id);

    workspace.mainSubjects.forEach((sub, idx) => {
      const ratio = p.weakSubjectIdx === idx ? 0.22 : p.scoreRatio;
      rec.monthlyMain.August[sub.id] = Math.round(ms.monthlyMax * ratio);
      rec.monthlyMain.November[sub.id] = Math.round(ms.monthlyMax * ratio);
      rec.monthlyMain.January[sub.id] = Math.round(ms.monthlyMax * ratio);

      rec.examMain.Quarterly[sub.id] = {
        written: Math.round(ms.quarterlyWrittenMax * ratio),
        oral: Math.round(ms.quarterlyOralMax * Math.min(1, ratio + 0.05)),
      };
      rec.examMain['Half Yearly'][sub.id] = {
        written: Math.round(ms.halfYearlyWrittenMax * ratio),
        oral: Math.round(ms.halfYearlyOralMax * Math.min(1, ratio + 0.05)),
      };
      rec.examMain['Pre-Board'][sub.id] = {
        written: Math.round(ms.preBoardWrittenMax * ratio),
        oral: Math.round(ms.preBoardOralMax * Math.min(1, ratio + 0.05)),
      };
      rec.examMain.Annual[sub.id] = {
        written: Math.round(ms.annualWrittenMax * ratio),
        oral: Math.round(ms.annualProjectMax * Math.min(1, ratio + 0.08)),
      };

      for (const exam of TERM_EXAMS_LIST) {
        rec.examAttendance[exam][sub.id] = 'P';
      }
    });

    for (const add of workspace.additionalSubjects) {
      if (!add.name.trim()) continue;
      rec.monthlyAdditional.August[add.id] = Math.round(ms.additionalMonthlyMax * p.scoreRatio);
      rec.examAdditional.Quarterly[add.id] = { written: Math.round(ms.additionalExamMax * 0.75), oral: 0 };
      rec.examAdditional['Half Yearly'][add.id] = { written: Math.round(ms.additionalExamMax * 0.78), oral: 0 };
      rec.examAdditional.Annual[add.id] = { written: Math.round(ms.additionalExamMax * 0.82), oral: 0 };
    }

    for (const cs of workspace.coScholasticSubjects) {
      const grade: CoScholasticGrade = p.scoreRatio >= 0.85 ? 'A+' : p.scoreRatio >= 0.75 ? 'A' : 'B+';
      rec.coScholastic.Quarterly[cs.id] = grade;
      rec.coScholastic['Half Yearly'][cs.id] = grade;
      rec.coScholastic['Pre-Board'][cs.id] = grade;
      rec.coScholastic.Annual[cs.id] = grade;
    }

    for (const m of MONTHS_LIST) {
      const wd = workspace.workingDays[m];
      rec.monthlyAttendance[m] = activeMonths.includes(m) ? Math.max(1, wd - 2) : wd;
    }

    return rec;
  });

  return { workspace, students, marks };
}

function assertSameOriginAndIntent(req: Request): void {
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().split(',')[0].trim();
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== host) {
        throw new HttpError(403, 'FORBIDDEN_ORIGIN', 'Cross-origin requests are not allowed.');
      }
    } catch (err) {
      if (err instanceof HttpError) throw err;
      throw new HttpError(403, 'FORBIDDEN_ORIGIN', 'Invalid request origin.');
    }
  }

  const isMutation = req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH' || req.method === 'DELETE';
  if (isMutation && req.headers['x-requested-with'] !== 'ResultSheetApp') {
    throw new HttpError(403, 'MISSING_INTENT_HEADER', 'Invalid client request header.');
  }
}

function parseCookieHeader(header: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!header) return cookies;
  for (const part of header.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const rawVal = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(rawVal);
    } catch {
      cookies[key] = rawVal;
    }
  }
  return cookies;
}

function isHttpsRequest(req: Request): boolean {
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim().toLowerCase() === 'https') {
    return true;
  }
  return Boolean(req.secure);
}

function buildSessionCookieString(token: string, req: Request, maxAgeSeconds: number): string {
  const encoded = encodeURIComponent(token);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encoded}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

function setSessionCookie(res: Response, req: Request, token: string): void {
  const maxAgeSeconds = Math.floor(SESSION_TTL_MS / 1000);
  res.setHeader('Set-Cookie', buildSessionCookieString(token, req, maxAgeSeconds));
}

function clearSessionCookie(res: Response, req: Request): void {
  res.setHeader('Set-Cookie', buildSessionCookieString('', req, 0));
}

function extractOptionalSessionToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token && token.length >= 16 && token.length <= 512) {
      return token;
    }
  }
  const cookies = parseCookieHeader(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME]?.trim();
  if (cookieToken && cookieToken.length >= 16 && cookieToken.length <= 512) {
    return cookieToken;
  }
  return null;
}

function extractSessionToken(req: Request): string {
  const token = extractOptionalSessionToken(req);
  if (!token) {
    throw new HttpError(401, 'UNAUTHORIZED', 'Please sign in to continue.');
  }
  return token;
}

async function createSession(
  db: Db,
  role: AuthRole,
  loginId: string,
  schoolId: string | null,
): Promise<string> {
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  await db.collection<SessionDoc>('sessions').insertOne({
    tokenHash,
    role,
    schoolId,
    loginId,
    createdAt: now,
    expiresAt,
  });
  return token;
}

async function resolveVerifiedSession(req: Request): Promise<{ db: Db; session: SessionDoc }> {
  const token = extractSessionToken(req);
  const tokenHash = hashSessionToken(token);
  const db = await getMongoDb();
  const session = await db.collection<SessionDoc>('sessions').findOne({ tokenHash });
  if (!session || session.expiresAt.getTime() <= Date.now()) {
    if (session) {
      await db.collection<SessionDoc>('sessions').deleteOne({ tokenHash });
    }
    throw new HttpError(401, 'SESSION_EXPIRED', 'Your session has expired. Please sign in again.');
  }
  return { db, session };
}

async function buildSessionUser(db: Db, session: SessionDoc): Promise<AuthSessionUser> {
  if (session.role === 'admin') {
    return {
      role: 'admin',
      loginId: session.loginId,
      schoolId: null,
      schoolName: 'Master Admin Panel',
    };
  }
  const ws = session.schoolId
    ? await db
        .collection<SchoolWorkspace>('schools')
        .findOne<SchoolWorkspace>({ ownerId: session.schoolId }, { projection: { _id: 0, profile: 1 } })
    : null;
  return {
    role: 'school',
    loginId: session.loginId,
    schoolId: session.schoolId,
    schoolName: ws?.profile?.schoolName || session.loginId,
    diseCode: ws?.profile?.diseCode || '',
  };
}

// Strict admin-only middleware
async function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    assertSameOriginAndIntent(req);
    const { session } = await resolveVerifiedSession(req);
    if (session.role !== 'admin') {
      res.status(403).json({
        code: 'ADMIN_ONLY',
        error: 'Only the master administrator can perform this action.',
      });
      return;
    }
    req.authUser = {
      uid: MASTER_ADMIN_DOC_ID,
      role: 'admin',
      loginId: session.loginId,
      schoolId: null,
      email: '',
      className: '6th',
      stream: '',
    };
    next();
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ code: err.code, error: err.message });
      return;
    }
    console.error('Admin verification failed:', err instanceof Error ? err.message : String(err));
    res.status(401).json({ code: 'UNAUTHORIZED', error: 'Session verification failed.' });
  }
}

// Strict authenticated school tenant middleware (never falls back to unauthenticated school)
async function requireSchoolContext(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    assertSameOriginAndIntent(req);

    const rawClass = asString(req.query.className ?? req.headers['x-school-class'], 32);
    const rawStream = asString(req.query.stream ?? req.headers['x-school-stream'], 64);
    const className = normalizeClassLabel(rawClass);
    const stream = normalizeStreamLabel(className, rawStream);

    const { db, session } = await resolveVerifiedSession(req);

    if (session.role === 'school') {
      if (!session.schoolId) {
        throw new HttpError(401, 'UNAUTHORIZED', 'School session is invalid.');
      }
      // Defense-in-depth: confirm account still exists and is active
      const account = await db.collection<SchoolAccountDoc>('school_accounts').findOne({
        id: session.schoolId,
      });
      if (!account || account.active === false) {
        await db.collection<SessionDoc>('sessions').deleteMany({ schoolId: session.schoolId });
        throw new HttpError(
          403,
          'SCHOOL_DISABLED',
          'This school account has been disabled by the administrator.',
        );
      }
      req.authUser = {
        uid: session.schoolId,
        role: 'school',
        loginId: session.loginId,
        schoolId: session.schoolId,
        email: '',
        className,
        stream,
      };
      next();
      return;
    }

    // Master Admin may inspect/manage a specific school via X-Admin-School-Id header
    const targetSchoolRaw = req.headers['x-admin-school-id'];
    if (typeof targetSchoolRaw !== 'string' || !targetSchoolRaw.trim()) {
      throw new HttpError(400, 'SELECT_SCHOOL_REQUIRED', 'Please open a school from the Admin Panel first.');
    }
    const targetSchoolId = assertValidId(targetSchoolRaw.trim(), 'school id');
    const existingSchool = await db
      .collection<SchoolWorkspace>('schools')
      .findOne({ ownerId: targetSchoolId }, { projection: { _id: 1 } });
    if (!existingSchool) {
      throw new HttpError(404, 'SCHOOL_NOT_FOUND', 'Selected school was not found.');
    }
    req.authUser = {
      uid: targetSchoolId,
      role: 'admin',
      loginId: session.loginId,
      schoolId: targetSchoolId,
      email: '',
      className,
      stream,
    };
    next();
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ code: err.code, error: err.message });
      return;
    }
    console.error('Context verification failed:', err instanceof Error ? err.message : String(err));
    res.status(401).json({ code: 'UNAUTHORIZED', error: 'Session verification failed.' });
  }
}

async function buildAdminSchoolList(db: Db): Promise<AdminSchoolSummary[]> {
  const [vaultKey, accounts, workspaces, studentCounts, certCounts] = await Promise.all([
    getVaultKey(db),
    db.collection<SchoolAccountDoc>('school_accounts').find({}, { projection: { _id: 0, passwordHash: 0 } }).toArray(),
    db.collection<SchoolWorkspace>('schools').find({}, { projection: { _id: 0, ownerId: 1, profile: 1, createdAt: 1, updatedAt: 1 } }).toArray(),
    db
      .collection('students')
      .aggregate<{ _id: string; count: number }>([{ $group: { _id: '$ownerId', count: { $sum: 1 } } }])
      .toArray(),
    db
      .collection('certificates')
      .aggregate<{ _id: string; count: number }>([{ $group: { _id: '$ownerId', count: { $sum: 1 } } }])
      .toArray(),
  ]);

  const wsMap = new Map<string, SchoolWorkspace>();
  for (const ws of workspaces) {
    wsMap.set(ws.ownerId, ws);
  }
  const sCountMap = new Map<string, number>();
  for (const row of studentCounts) {
    sCountMap.set(row._id, row.count);
  }
  const cCountMap = new Map<string, number>();
  for (const row of certCounts) {
    cCountMap.set(row._id, row.count);
  }

  const seenIds = new Set<string>();
  const results: AdminSchoolSummary[] = [];

  for (const acc of accounts) {
    seenIds.add(acc.id);
    const ws = wsMap.get(acc.id);
    results.push({
      id: acc.id,
      loginId: acc.loginId,
      plainPassword: decryptSchoolPassword(acc.passwordEncrypted, vaultKey),
      hasAccount: true,
      active: acc.active !== false,
      profile: ws?.profile ?? sanitizeSchoolProfile({}, ''),
      studentCount: sCountMap.get(acc.id) ?? 0,
      certificateCount: cCountMap.get(acc.id) ?? 0,
      createdAt: acc.createdAt,
      updatedAt: acc.updatedAt,
      lastLoginAt: acc.lastLoginAt,
      isLegacyPrimary: acc.id === DEFAULT_SCHOOL_OWNER_ID,
    });
  }

  // Expose orphaned legacy workspace (e.g., primary_school) so admin can assign it a Login ID/Password without losing data
  for (const ws of workspaces) {
    if (seenIds.has(ws.ownerId)) continue;
    if (ws.ownerId.includes('__')) continue; // skip old class-scoped legacy fragments
    results.push({
      id: ws.ownerId,
      loginId: null,
      hasAccount: false,
      active: true,
      profile: ws.profile ?? sanitizeSchoolProfile({}, ''),
      studentCount: sCountMap.get(ws.ownerId) ?? 0,
      certificateCount: cCountMap.get(ws.ownerId) ?? 0,
      createdAt: typeof ws.createdAt === 'string' ? ws.createdAt : undefined,
      updatedAt: typeof ws.updatedAt === 'string' ? ws.updatedAt : undefined,
      isLegacyPrimary: ws.ownerId === DEFAULT_SCHOOL_OWNER_ID,
    });
  }

  results.sort((a, b) => a.profile.schoolName.localeCompare(b.profile.schoolName));
  return results;
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use('/api', (_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.use(express.json({ limit: '2mb' }));

  // Public health check
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      storage: 'mongodb',
      configured: isMongoConfigured(),
    });
  });

  // Public auth bootstrap status (never leaks credentials or school details)
  app.get('/api/auth/status', async (_req, res, next) => {
    try {
      const mongoConfigured = isMongoConfigured();
      const envAdmin = getMasterAdminEnvConfig();
      const envAdminConfigured = Boolean(envAdmin.passcode);

      if (!mongoConfigured) {
        res.json({
          ok: true,
          mongoConfigured: false,
          adminConfigured: envAdminConfigured,
          adminClaimed: false,
          envAdminConfigured,
          totalSchools: 0,
        });
        return;
      }

      const db = await getMongoDb();
      const [claimedDoc, totalSchools] = await Promise.all([
        db.collection<MasterAdminAuthDoc>('app_auth').findOne(
          { _id: MASTER_ADMIN_DOC_ID },
          { projection: { _id: 1 } },
        ),
        db.collection('school_accounts').countDocuments(),
      ]);

      const adminClaimed = Boolean(claimedDoc);
      res.json({
        ok: true,
        mongoConfigured: true,
        adminConfigured: envAdminConfigured || adminClaimed,
        adminClaimed,
        envAdminConfigured,
        totalSchools,
      });
    } catch (err) {
      next(err);
    }
  });

  // First-run Master Admin claim (disabled whenever ADMIN_PASSCODE is set or already claimed)
  app.post('/api/auth/admin-setup', async (req, res, next) => {
    try {
      assertSameOriginAndIntent(req);
      assertNoDangerousKeys(req.body);

      const envAdmin = getMasterAdminEnvConfig();
      if (envAdmin.passcode) {
        throw new HttpError(
          409,
          'ENV_ADMIN_CONFIGURED',
          'Master Admin is already configured via environment secrets.',
        );
      }

      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const loginId = normalizeLoginId(body.loginId);
      const password = assertValidPassword(body.password, 'Admin password');

      const db = await getMongoDb();
      const existingSchool = await db
        .collection<SchoolAccountDoc>('school_accounts')
        .findOne({ loginId }, { projection: { _id: 1 } });
      if (existingSchool) {
        throw new HttpError(
          409,
          'LOGIN_ID_TAKEN',
          'That Login ID is already assigned to a school. Choose a different Admin Login ID.',
        );
      }

      const now = new Date().toISOString();
      try {
        await db.collection<MasterAdminAuthDoc>('app_auth').insertOne({
          _id: MASTER_ADMIN_DOC_ID,
          loginId,
          passwordHash: hashPassword(password),
          createdAt: now,
          updatedAt: now,
        });
      } catch (insertErr: unknown) {
        const code =
          insertErr && typeof insertErr === 'object' && 'code' in insertErr
            ? (insertErr as { code?: number }).code
            : undefined;
        if (code === 11000) {
          throw new HttpError(
            409,
            'ADMIN_ALREADY_CLAIMED',
            'Master Admin account has already been set up. Please sign in.',
          );
        }
        throw insertErr;
      }

      const token = await createSession(db, 'admin', loginId, null);
      setSessionCookie(res, req, token);
      const user: AuthSessionUser = {
        role: 'admin',
        loginId,
        schoolId: null,
        schoolName: 'Master Admin Panel',
      };
      res.status(201).json({ token, user });
    } catch (err) {
      next(err);
    }
  });

  // Unified Sign In endpoint for both Master Admin and individual schools
  app.post('/api/auth/login', async (req, res, next) => {
    try {
      assertSameOriginAndIntent(req);
      assertNoDangerousKeys(req.body);

      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const loginId = normalizeLoginId(body.loginId);
      const password = typeof body.password === 'string' ? body.password : '';
      if (!password || password.length > 128) {
        throw new HttpError(400, 'INVALID_PASSWORD', 'Password is required.');
      }

      const rateKey = `${getClientIp(req)}::${loginId}`;
      assertLoginNotRateLimited(rateKey);

      const db = await getMongoDb();
      const envAdmin = getMasterAdminEnvConfig();

      // 1. Check Master Admin credentials (env ADMIN_PASSCODE takes precedence over DB-claimed hash)
      if (envAdmin.passcode) {
        if (loginId === envAdmin.loginId && constantTimeStringEqual(password, envAdmin.passcode)) {
          clearLoginFailures(rateKey);
          const token = await createSession(db, 'admin', envAdmin.loginId, null);
          setSessionCookie(res, req, token);
          const user: AuthSessionUser = {
            role: 'admin',
            loginId: envAdmin.loginId,
            schoolId: null,
            schoolName: 'Master Admin Panel',
          };
          res.json({ token, user });
          return;
        }
      } else {
        const adminDoc = await db
          .collection<MasterAdminAuthDoc>('app_auth')
          .findOne({ _id: MASTER_ADMIN_DOC_ID });
        if (adminDoc && loginId === adminDoc.loginId && verifyPassword(password, adminDoc.passwordHash)) {
          clearLoginFailures(rateKey);
          const token = await createSession(db, 'admin', adminDoc.loginId, null);
          setSessionCookie(res, req, token);
          const user: AuthSessionUser = {
            role: 'admin',
            loginId: adminDoc.loginId,
            schoolId: null,
            schoolName: 'Master Admin Panel',
          };
          res.json({ token, user });
          return;
        }
      }

      // 2. Check individual school account
      const account = await db
        .collection<SchoolAccountDoc>('school_accounts')
        .findOne({ loginId });

      if (!account || !verifyPassword(password, account.passwordHash)) {
        recordLoginFailure(rateKey);
        throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid Login ID or password.');
      }

      if (account.active === false) {
        throw new HttpError(
          403,
          'SCHOOL_DISABLED',
          'This school account has been disabled by the administrator.',
        );
      }

      clearLoginFailures(rateKey);
      const nowIso = new Date().toISOString();
      await db.collection<SchoolAccountDoc>('school_accounts').updateOne(
        { id: account.id },
        { $set: { lastLoginAt: nowIso } },
      );

      const ws = await db
        .collection<SchoolWorkspace>('schools')
        .findOne<SchoolWorkspace>({ ownerId: account.id }, { projection: { _id: 0, profile: 1 } });

      const token = await createSession(db, 'school', account.loginId, account.id);
      setSessionCookie(res, req, token);
      const user: AuthSessionUser = {
        role: 'school',
        loginId: account.loginId,
        schoolId: account.id,
        schoolName: ws?.profile?.schoolName || account.loginId,
        diseCode: ws?.profile?.diseCode || '',
      };

      res.json({ token, user });
    } catch (err) {
      next(err);
    }
  });

  // Sign out and revoke session token server-side
  app.post('/api/auth/logout', async (req, res, next) => {
    try {
      assertSameOriginAndIntent(req);
      const token = extractOptionalSessionToken(req);
      if (token && isMongoConfigured()) {
        const db = await getMongoDb();
        await db.collection<SessionDoc>('sessions').deleteOne({ tokenHash: hashSessionToken(token) });
      }
      clearSessionCookie(res, req);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Inspect active session
  app.get('/api/auth/me', async (req, res, next) => {
    try {
      assertSameOriginAndIntent(req);
      const { db, session } = await resolveVerifiedSession(req);
      if (session.role === 'school' && session.schoolId) {
        const account = await db
          .collection<SchoolAccountDoc>('school_accounts')
          .findOne({ id: session.schoolId }, { projection: { active: 1 } });
        if (!account || account.active === false) {
          await db.collection<SessionDoc>('sessions').deleteMany({ schoolId: session.schoolId });
          clearSessionCookie(res, req);
          throw new HttpError(403, 'SCHOOL_DISABLED', 'This school account has been disabled.');
        }
      }
      const user = await buildSessionUser(db, session);
      res.json({ user });
    } catch (err) {
      next(err);
    }
  });

  // =========================================================================
  // Master Admin Endpoints (Owner Only — Create schools & manage profiles)
  // =========================================================================
  app.get('/api/admin/schools', requireAdmin, async (_req, res, next) => {
    try {
      const db = await getMongoDb();
      const schools = await buildAdminSchoolList(db);
      res.json({ schools });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/admin/schools', requireAdmin, async (req, res, next) => {
    try {
      assertNoDangerousKeys(req.body);
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const loginId = normalizeLoginId(body.loginId);
      const password = assertValidPassword(body.password, 'School password');
      const active = body.active !== false;
      const profileInput = body.profile;
      const sanitizedProfile = sanitizeSchoolProfile(profileInput, '');
      if (!sanitizedProfile.schoolName.trim()) {
        throw new HttpError(400, 'SCHOOL_NAME_REQUIRED', 'School name is required.');
      }

      const db = await getMongoDb();
      const envAdmin = getMasterAdminEnvConfig();
      const claimedAdmin = await db
        .collection<MasterAdminAuthDoc>('app_auth')
        .findOne({ _id: MASTER_ADMIN_DOC_ID }, { projection: { loginId: 1 } });

      if (loginId === envAdmin.loginId || (claimedAdmin && loginId === claimedAdmin.loginId)) {
        throw new HttpError(
          409,
          'LOGIN_ID_RESERVED',
          'That Login ID is reserved for the Master Admin account.',
        );
      }

      const duplicate = await db
        .collection<SchoolAccountDoc>('school_accounts')
        .findOne({ loginId }, { projection: { _id: 1 } });
      if (duplicate) {
        throw new HttpError(
          409,
          'LOGIN_ID_EXISTS',
          'A school with that Login ID already exists.',
        );
      }

      const schoolId = `sch_${crypto.randomBytes(6).toString('hex')}`;
      const now = new Date().toISOString();
      const vaultKey = await getVaultKey(db);

      const accountDoc: SchoolAccountDoc = {
        id: schoolId,
        loginId,
        passwordHash: hashPassword(password),
        passwordEncrypted: encryptSchoolPassword(password, vaultKey),
        active,
        createdAt: now,
        updatedAt: now,
      };

      const defaultWs = createDefaultSchoolWorkspace(
        schoolId,
        sanitizedProfile.email || '',
        sanitizedProfile.className,
        sanitizedProfile.stream || '',
      );
      const workspaceDoc: SchoolWorkspace = {
        ...defaultWs,
        profile: sanitizedProfile,
        createdAt: now,
        updatedAt: now,
      };

      await db.collection<SchoolAccountDoc>('school_accounts').insertOne(accountDoc);
      await db.collection<SchoolWorkspace>('schools').insertOne(workspaceDoc);

      const summary: AdminSchoolSummary = {
        id: schoolId,
        loginId,
        plainPassword: password,
        hasAccount: true,
        active,
        profile: sanitizedProfile,
        studentCount: 0,
        certificateCount: 0,
        createdAt: now,
        updatedAt: now,
      };
      res.status(201).json({ school: summary });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/admin/schools/:schoolId', requireAdmin, async (req, res, next) => {
    try {
      const schoolId = assertValidId(req.params.schoolId, 'schoolId');
      assertNoDangerousKeys(req.body);
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;

      const db = await getMongoDb();
      const [existingAccount, existingWorkspace] = await Promise.all([
        db.collection<SchoolAccountDoc>('school_accounts').findOne({ id: schoolId }),
        db
          .collection<SchoolWorkspace>('schools')
          .findOne<SchoolWorkspace>({ ownerId: schoolId }, { projection: { _id: 0 } }),
      ]);

      if (!existingAccount && !existingWorkspace) {
        throw new HttpError(404, 'SCHOOL_NOT_FOUND', 'School record not found.');
      }

      const now = new Date().toISOString();
      let revokeSessions = false;

      // Handle account creation (for legacy primary_school) or update
      const wantsLoginId = typeof body.loginId === 'string' && body.loginId.trim().length > 0;
      const wantsPassword = typeof body.password === 'string' && body.password.length > 0;
      const wantsActive = typeof body.active === 'boolean';

      if (!existingAccount && (wantsLoginId || wantsPassword)) {
        if (!wantsLoginId || !wantsPassword) {
          throw new HttpError(
            400,
            'CREDENTIALS_REQUIRED',
            'Provide both Login ID and Password to enable sign-in for this school.',
          );
        }
        const newLoginId = normalizeLoginId(body.loginId);
        const newPassword = assertValidPassword(body.password, 'School password');
        const envAdmin = getMasterAdminEnvConfig();
        const claimedAdmin = await db
          .collection<MasterAdminAuthDoc>('app_auth')
          .findOne({ _id: MASTER_ADMIN_DOC_ID }, { projection: { loginId: 1 } });
        if (newLoginId === envAdmin.loginId || (claimedAdmin && newLoginId === claimedAdmin.loginId)) {
          throw new HttpError(409, 'LOGIN_ID_RESERVED', 'That Login ID is reserved for Master Admin.');
        }
        const dup = await db
          .collection<SchoolAccountDoc>('school_accounts')
          .findOne({ loginId: newLoginId }, { projection: { _id: 1 } });
        if (dup) {
          throw new HttpError(409, 'LOGIN_ID_EXISTS', 'That Login ID is already used by another school.');
        }
        const vaultKey = await getVaultKey(db);
        await db.collection<SchoolAccountDoc>('school_accounts').insertOne({
          id: schoolId,
          loginId: newLoginId,
          passwordHash: hashPassword(newPassword),
          passwordEncrypted: encryptSchoolPassword(newPassword, vaultKey),
          active: wantsActive ? Boolean(body.active) : true,
          createdAt: now,
          updatedAt: now,
        });
      } else if (existingAccount) {
        const accountPatch: Partial<SchoolAccountDoc> = { updatedAt: now };
        if (wantsLoginId) {
          const newLoginId = normalizeLoginId(body.loginId);
          if (newLoginId !== existingAccount.loginId) {
            const envAdmin = getMasterAdminEnvConfig();
            const claimedAdmin = await db
              .collection<MasterAdminAuthDoc>('app_auth')
              .findOne({ _id: MASTER_ADMIN_DOC_ID }, { projection: { loginId: 1 } });
            if (newLoginId === envAdmin.loginId || (claimedAdmin && newLoginId === claimedAdmin.loginId)) {
              throw new HttpError(409, 'LOGIN_ID_RESERVED', 'That Login ID is reserved for Master Admin.');
            }
            const dup = await db
              .collection<SchoolAccountDoc>('school_accounts')
              .findOne({ loginId: newLoginId, id: { $ne: schoolId } }, { projection: { _id: 1 } });
            if (dup) {
              throw new HttpError(409, 'LOGIN_ID_EXISTS', 'That Login ID is already used by another school.');
            }
            accountPatch.loginId = newLoginId;
            revokeSessions = true;
          }
        }
        if (wantsPassword) {
          const newPassword = assertValidPassword(body.password, 'School password');
          const vaultKey = await getVaultKey(db);
          accountPatch.passwordHash = hashPassword(newPassword);
          accountPatch.passwordEncrypted = encryptSchoolPassword(newPassword, vaultKey);
          revokeSessions = true;
        }
        if (wantsActive) {
          const nextActive = Boolean(body.active);
          accountPatch.active = nextActive;
          if (!nextActive) {
            revokeSessions = true;
          }
        }
        await db.collection<SchoolAccountDoc>('school_accounts').updateOne(
          { id: schoolId },
          { $set: accountPatch },
        );
      }

      if (body.profile && typeof body.profile === 'object') {
        const mergedProfile = sanitizeSchoolProfile(
          {
            ...(existingWorkspace?.profile ?? {}),
            ...(body.profile as Record<string, unknown>),
          },
          existingWorkspace?.profile?.email || '',
        );
        if (!existingWorkspace) {
          const defaults = createDefaultSchoolWorkspace(
            schoolId,
            mergedProfile.email,
            mergedProfile.className,
            mergedProfile.stream || '',
          );
          await db.collection<SchoolWorkspace>('schools').insertOne({
            ...defaults,
            profile: mergedProfile,
            createdAt: now,
            updatedAt: now,
          });
        } else {
          await db.collection<SchoolWorkspace>('schools').updateOne(
            { ownerId: schoolId },
            { $set: { profile: mergedProfile, updatedAt: now } },
          );
        }
      }

      if (revokeSessions) {
        await db.collection<SessionDoc>('sessions').deleteMany({ schoolId });
      }

      const list = await buildAdminSchoolList(db);
      const updated = list.find((item) => item.id === schoolId) ?? null;
      res.json({ ok: true, school: updated });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/admin/schools/:schoolId', requireAdmin, async (req, res, next) => {
    try {
      const schoolId = assertValidId(req.params.schoolId, 'schoolId');
      const db = await getMongoDb();

      const [account, workspace] = await Promise.all([
        db.collection<SchoolAccountDoc>('school_accounts').findOne({ id: schoolId }, { projection: { _id: 1 } }),
        db.collection<SchoolWorkspace>('schools').findOne({ ownerId: schoolId }, { projection: { _id: 1 } }),
      ]);
      if (!account && !workspace) {
        throw new HttpError(404, 'SCHOOL_NOT_FOUND', 'School not found.');
      }

      await Promise.all([
        db.collection('students').deleteMany({ ownerId: schoolId }),
        db.collection('marks').deleteMany({ ownerId: schoolId }),
        db.collection('certificates').deleteMany({ ownerId: schoolId }),
        db.collection('schools').deleteOne({ ownerId: schoolId }),
        db.collection('sessions').deleteMany({ schoolId }),
        db.collection('school_accounts').deleteOne({ id: schoolId }),
      ]);

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // =========================================================================
  // Tenant-Isolated School Endpoints (Require valid school or admin session)
  // =========================================================================
  // Load full unified school workspace, students, marks, and certificates
  app.get('/api/school/workspace', requireSchoolContext, async (req: AuthedRequest, res, next) => {
    try {
      const { uid, email, className, stream, role } = req.authUser!;
      const db = await getMongoDb();

      const schoolsCol = db.collection<SchoolWorkspace>('schools');
      let workspace: SchoolWorkspace | null = await schoolsCol.findOne<SchoolWorkspace>(
        { ownerId: uid },
        { projection: { _id: 0 } },
      );
      let isNewWorkspace = false;

      if (!workspace) {
        isNewWorkspace = true;
        const now = new Date().toISOString();
        const defaults: SchoolWorkspace = {
          ...createDefaultSchoolWorkspace(uid, email, className, stream),
          createdAt: now,
          updatedAt: now,
        };
        await schoolsCol.updateOne(
          { ownerId: uid },
          { $setOnInsert: defaults },
          { upsert: true },
        );
        workspace =
          (await schoolsCol.findOne<SchoolWorkspace>(
            { ownerId: uid },
            { projection: { _id: 0 } },
          )) ?? defaults;
      }

      // Safely unify any legacy class-scoped records into primary_school so all students live in one place
      if (uid === DEFAULT_SCHOOL_OWNER_ID) {
        const legacyFilter = { ownerId: { $regex: /^primary_school__/ } };
        const [legacyStudents, legacyMarks, legacyCerts] = await Promise.all([
          db.collection<StudentRecord>('students').find(legacyFilter, { projection: { _id: 0 } }).limit(500).toArray(),
          db.collection<StudentMarksRecord>('marks').find(legacyFilter, { projection: { _id: 0 } }).limit(500).toArray(),
          db.collection<CertificateRecord>('certificates').find(legacyFilter, { projection: { _id: 0 } }).limit(500).toArray(),
        ]);

        if (legacyStudents.length > 0) {
          await db.collection<StudentRecord>('students').bulkWrite(
            legacyStudents.map((stu) => ({
              updateOne: {
                filter: { ownerId: uid, id: stu.id },
                update: { $setOnInsert: { ...stu, ownerId: uid } },
                upsert: true,
              },
            })),
          );
          await db.collection('students').deleteMany(legacyFilter);
        }
        if (legacyMarks.length > 0) {
          await db.collection<StudentMarksRecord>('marks').bulkWrite(
            legacyMarks.map((m) => ({
              updateOne: {
                filter: { ownerId: uid, studentId: m.studentId || m.id },
                update: { $setOnInsert: { ...m, ownerId: uid } },
                upsert: true,
              },
            })),
          );
          await db.collection('marks').deleteMany(legacyFilter);
        }
        if (legacyCerts.length > 0) {
          await db.collection<CertificateRecord>('certificates').bulkWrite(
            legacyCerts.map((c) => ({
              updateOne: {
                filter: { ownerId: uid, id: c.id },
                update: { $setOnInsert: { ...c, ownerId: uid } },
                upsert: true,
              },
            })),
          );
          await db.collection('certificates').deleteMany(legacyFilter);
        }
      }

      const [students, marksList, certificates] = await Promise.all([
        db
          .collection<StudentRecord>('students')
          .find({ ownerId: uid }, { projection: { _id: 0 } })
          .limit(2000)
          .toArray(),
        db
          .collection<StudentMarksRecord>('marks')
          .find({ ownerId: uid }, { projection: { _id: 0 } })
          .limit(2000)
          .toArray(),
        db
          .collection<CertificateRecord>('certificates')
          .find({ ownerId: uid }, { projection: { _id: 0 } })
          .limit(2000)
          .toArray(),
      ]);

      students.sort((a, b) => a.rollNo.localeCompare(b.rollNo, undefined, { numeric: true }));
      certificates.sort((a, b) => a.tcNo.localeCompare(b.tcNo, undefined, { numeric: true }));

      const marksMap: Record<string, StudentMarksRecord> = {};
      for (const m of marksList) {
        marksMap[m.studentId || m.id] = m;
      }

      res.json({
        workspace,
        students,
        marksMap,
        certificates,
        isNewWorkspace,
        canEditProfile: true,
        lockedProfileFields: role === 'admin' ? [] : [...LOCKED_SCHOOL_PROFILE_FIELDS],
      });
    } catch (err) {
      next(err);
    }
  });

  // Update school setup sections (school users can edit profile EXCEPT schoolName & session)
  app.patch('/api/school/workspace', requireSchoolContext, async (req: AuthedRequest, res, next) => {
    try {
      const { uid, email, role } = req.authUser!;
      assertNoDangerousKeys(req.body);
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;

      const db = await getMongoDb();
      const patch: Partial<SchoolWorkspace> = {};

      if ('profile' in body) {
        const incomingProfile =
          body.profile && typeof body.profile === 'object'
            ? (body.profile as Record<string, unknown>)
            : {};

        if (role === 'admin') {
          patch.profile = sanitizeSchoolProfile(incomingProfile, email);
        } else {
          const existingDoc = await db
            .collection<SchoolWorkspace>('schools')
            .findOne<SchoolWorkspace>({ ownerId: uid }, { projection: { _id: 0, profile: 1 } });
          const existingProfile = existingDoc?.profile;
          const sanitized = sanitizeSchoolProfile(
            {
              ...(existingProfile ?? {}),
              ...incomingProfile,
            },
            existingProfile?.email || email,
          );
          // Enforce server-side lock: school users can never change School Name or Academic Session
          if (existingProfile) {
            sanitized.schoolName = existingProfile.schoolName;
            sanitized.session = existingProfile.session;
          }
          patch.profile = sanitized;
        }
      }
      if ('mainSubjects' in body) {
        patch.mainSubjects = sanitizeSubjectList(body.mainSubjects, 12);
      }
      if ('additionalSubjects' in body) {
        patch.additionalSubjects = sanitizeSubjectList(body.additionalSubjects, 12);
      }
      if ('coScholasticSubjects' in body) {
        patch.coScholasticSubjects = sanitizeCoScholasticList(body.coScholasticSubjects);
      }
      if ('marksSetting' in body) {
        patch.marksSetting = sanitizeMarksSetting(body.marksSetting);
      }
      if ('dateSheet' in body) {
        patch.dateSheet = sanitizeDateSheet(body.dateSheet);
      }
      if ('workingDays' in body) {
        patch.workingDays = sanitizeWorkingDays(body.workingDays);
      }
      if ('classConfigs' in body) {
        patch.classConfigs = sanitizeClassConfigs(body.classConfigs);
      }

      if (Object.keys(patch).length === 0) {
        throw new HttpError(400, 'EMPTY_PATCH', 'No valid workspace fields supplied.');
      }

      const now = new Date().toISOString();
      await db.collection<SchoolWorkspace>('schools').updateOne(
        { ownerId: uid },
        {
          $set: {
            ...patch,
            updatedAt: now,
          },
        },
      );

      res.json({ ok: true, ...(patch.profile ? { profile: patch.profile } : {}) });
    } catch (err) {
      next(err);
    }
  });

  // Upsert a single student record (and initialize marks record if new)
  app.put('/api/school/students/:studentId', requireSchoolContext, async (req: AuthedRequest, res, next) => {
    try {
      const { uid } = req.authUser!;
      const studentId = assertValidId(req.params.studentId, 'studentId');
      assertNoDangerousKeys(req.body);

      const sanitized = sanitizeStudentInput(req.body, studentId, uid);
      const db = await getMongoDb();
      const now = new Date().toISOString();

      await db.collection<StudentRecord>('students').updateOne(
        { ownerId: uid, id: studentId },
        {
          $set: {
            ...sanitized,
            updatedAt: now,
          },
          $setOnInsert: {
            createdAt: now,
          },
        },
        { upsert: true },
      );

      const emptyMarks = createEmptyMarksRecord(uid, studentId);
      await db.collection<StudentMarksRecord>('marks').updateOne(
        { ownerId: uid, studentId },
        {
          $setOnInsert: {
            ...emptyMarks,
            createdAt: now,
            updatedAt: now,
          },
        },
        { upsert: true },
      );

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Delete a student and their marks record
  app.delete('/api/school/students/:studentId', requireSchoolContext, async (req: AuthedRequest, res, next) => {
    try {
      const { uid } = req.authUser!;
      const studentId = assertValidId(req.params.studentId, 'studentId');
      const db = await getMongoDb();

      await Promise.all([
        db.collection('students').deleteOne({ ownerId: uid, id: studentId }),
        db.collection('marks').deleteOne({ ownerId: uid, studentId }),
      ]);

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Bulk import students
  app.post('/api/school/students/bulk', requireSchoolContext, async (req: AuthedRequest, res, next) => {
    try {
      const { uid } = req.authUser!;
      assertNoDangerousKeys(req.body);
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
        students?: unknown[];
      };

      if (!Array.isArray(body.students) || body.students.length === 0) {
        throw new HttpError(400, 'EMPTY_BULK_IMPORT', 'At least one student record is required.');
      }
      if (body.students.length > 500) {
        throw new HttpError(400, 'TOO_MANY_RECORDS', 'Bulk import supports up to 500 students at a time.');
      }

      const now = new Date().toISOString();
      const sanitizedList = body.students.map((item) => {
        const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        const sid = assertValidId(obj.id, 'student id');
        return sanitizeStudentInput(obj, sid, uid);
      });

      const db = await getMongoDb();

      await db.collection<StudentRecord>('students').bulkWrite(
        sanitizedList.map((stu) => ({
          updateOne: {
            filter: { ownerId: uid, id: stu.id },
            update: {
              $set: { ...stu, updatedAt: now },
              $setOnInsert: { createdAt: now },
            },
            upsert: true,
          },
        })),
      );

      await db.collection<StudentMarksRecord>('marks').bulkWrite(
        sanitizedList.map((stu) => {
          const empty = createEmptyMarksRecord(uid, stu.id);
          return {
            updateOne: {
              filter: { ownerId: uid, studentId: stu.id },
              update: {
                $setOnInsert: {
                  ...empty,
                  createdAt: now,
                  updatedAt: now,
                },
              },
              upsert: true,
            },
          };
        }),
      );

      res.json({ ok: true, count: sanitizedList.length });
    } catch (err) {
      next(err);
    }
  });

  // Batch save marks / attendance fields
  app.post('/api/school/marks/batch', requireSchoolContext, async (req: AuthedRequest, res, next) => {
    try {
      const { uid } = req.authUser!;
      assertNoDangerousKeys(req.body);
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
        updates?: Array<{ studentId?: unknown; field?: unknown; value?: unknown }>;
      };

      if (!Array.isArray(body.updates)) {
        throw new HttpError(400, 'INVALID_UPDATES', 'Updates array is required.');
      }
      if (body.updates.length === 0) {
        res.json({ ok: true });
        return;
      }
      if (body.updates.length > 500) {
        throw new HttpError(400, 'TOO_MANY_UPDATES', 'Too many marks updates in a single batch.');
      }

      const now = new Date().toISOString();
      const ops = body.updates.map((item) => {
        const studentId = assertValidId(item?.studentId, 'studentId');
        const field = typeof item?.field === 'string' ? item.field : '';
        if (!ALLOWED_MARKS_FIELDS.has(field)) {
          throw new HttpError(400, 'INVALID_MARKS_FIELD', 'Unsupported marks field.');
        }

        const cleanValue = sanitizeMarksFieldValue(field, item.value);
        const defaults = createEmptyMarksRecord(uid, studentId);
        delete (defaults as unknown as Record<string, unknown>)[field];

        return {
          updateOne: {
            filter: { ownerId: uid, studentId },
            update: {
              $set: {
                [field]: cleanValue,
                updatedAt: now,
              },
              $setOnInsert: {
                ...defaults,
                createdAt: now,
              },
            },
            upsert: true,
          },
        };
      });

      const db = await getMongoDb();
      await db.collection<StudentMarksRecord>('marks').bulkWrite(ops);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Upsert Transfer / Character certificate
  app.put('/api/school/certificates/:certId', requireSchoolContext, async (req: AuthedRequest, res, next) => {
    try {
      const { uid } = req.authUser!;
      const certId = assertValidId(req.params.certId, 'certificateId');
      assertNoDangerousKeys(req.body);

      const sanitized = sanitizeCertificateInput(req.body, certId, uid);
      const db = await getMongoDb();
      const now = new Date().toISOString();

      await db.collection<CertificateRecord>('certificates').updateOne(
        { ownerId: uid, id: certId },
        {
          $set: {
            ...sanitized,
            updatedAt: now,
          },
          $setOnInsert: {
            createdAt: now,
          },
        },
        { upsert: true },
      );

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Delete certificate
  app.delete('/api/school/certificates/:certId', requireSchoolContext, async (req: AuthedRequest, res, next) => {
    try {
      const { uid } = req.authUser!;
      const certId = assertValidId(req.params.certId, 'certificateId');
      const db = await getMongoDb();
      await db.collection('certificates').deleteOne({ ownerId: uid, id: certId });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Seed sample dataset for a chosen class & stream inside unified school store
  app.post('/api/school/demo-seed', requireSchoolContext, async (req: AuthedRequest, res, next) => {
    try {
      const { uid, email, className, stream } = req.authUser!;
      const db = await getMongoDb();
      const now = new Date().toISOString();
      const existingWorkspace = await db
        .collection<SchoolWorkspace>('schools')
        .findOne<SchoolWorkspace>({ ownerId: uid }, { projection: { _id: 0 } });
      const { workspace: seededWs, students, marks } = buildDemoDataset(
        uid,
        email,
        className,
        stream,
        existingWorkspace,
      );

      const preset = getClassPreset(className, stream);
      const configKey = getClassConfigKey(className, stream);
      const nextClassConfigs: Record<string, ClassWorkspaceConfig> = {
        ...(existingWorkspace?.classConfigs ?? {}),
        [configKey]: {
          className: normalizeClassLabel(className),
          stream: normalizeStreamLabel(className, stream),
          mainSubjects: existingWorkspace?.classConfigs?.[configKey]?.mainSubjects ?? preset.mainSubjects,
          additionalSubjects:
            existingWorkspace?.classConfigs?.[configKey]?.additionalSubjects ?? preset.additionalSubjects,
          marksSetting: existingWorkspace?.classConfigs?.[configKey]?.marksSetting ?? preset.marksSetting,
          dateSheet: seededWs.dateSheet,
        },
      };

      // Never overwrite an admin-configured school profile when seeding sample students/marks
      await db.collection<SchoolWorkspace>('schools').updateOne(
        { ownerId: uid },
        {
          $set: {
            classConfigs: nextClassConfigs,
            updatedAt: now,
          },
          $setOnInsert: {
            ownerId: uid,
            profile: seededWs.profile,
            mainSubjects: seededWs.mainSubjects,
            additionalSubjects: seededWs.additionalSubjects,
            coScholasticSubjects: seededWs.coScholasticSubjects,
            marksSetting: seededWs.marksSetting,
            dateSheet: seededWs.dateSheet,
            workingDays: seededWs.workingDays,
            createdAt: now,
          },
        },
        { upsert: true },
      );

      await db.collection<StudentRecord>('students').bulkWrite(
        students.map((s) => ({
          updateOne: {
            filter: { ownerId: uid, id: s.id },
            update: {
              $set: { ...s, updatedAt: now },
              $setOnInsert: { createdAt: now },
            },
            upsert: true,
          },
        })),
      );

      await db.collection<StudentMarksRecord>('marks').bulkWrite(
        marks.map((m) => ({
          updateOne: {
            filter: { ownerId: uid, studentId: m.studentId },
            update: {
              $set: { ...m, updatedAt: now },
              $setOnInsert: { createdAt: now },
            },
            upsert: true,
          },
        })),
      );

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Sync locally created data into MongoDB once connected
  app.post('/api/school/sync-local', requireSchoolContext, async (req: AuthedRequest, res, next) => {
    try {
      const { uid, email, role } = req.authUser!;
      assertNoDangerousKeys(req.body);
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
        workspace?: Record<string, unknown>;
        students?: unknown[];
        marksMap?: Record<string, Record<string, unknown>>;
        certificates?: unknown[];
      };

      const db = await getMongoDb();
      const now = new Date().toISOString();

      if (body.workspace && typeof body.workspace === 'object') {
        const ws = body.workspace;
        const patch: Partial<SchoolWorkspace> = {};
        if ('profile' in ws && ws.profile && typeof ws.profile === 'object') {
          if (role === 'admin') {
            patch.profile = sanitizeSchoolProfile(ws.profile, email);
          } else {
            const existingDoc = await db
              .collection<SchoolWorkspace>('schools')
              .findOne<SchoolWorkspace>({ ownerId: uid }, { projection: { _id: 0, profile: 1 } });
            const existingProfile = existingDoc?.profile;
            const sanitized = sanitizeSchoolProfile(
              {
                ...(existingProfile ?? {}),
                ...(ws.profile as Record<string, unknown>),
              },
              existingProfile?.email || email,
            );
            if (existingProfile) {
              sanitized.schoolName = existingProfile.schoolName;
              sanitized.session = existingProfile.session;
            }
            patch.profile = sanitized;
          }
        }
        if ('mainSubjects' in ws) patch.mainSubjects = sanitizeSubjectList(ws.mainSubjects, 12);
        if ('additionalSubjects' in ws) patch.additionalSubjects = sanitizeSubjectList(ws.additionalSubjects, 12);
        if ('coScholasticSubjects' in ws) patch.coScholasticSubjects = sanitizeCoScholasticList(ws.coScholasticSubjects);
        if ('marksSetting' in ws) patch.marksSetting = sanitizeMarksSetting(ws.marksSetting);
        if ('dateSheet' in ws) patch.dateSheet = sanitizeDateSheet(ws.dateSheet);
        if ('workingDays' in ws) patch.workingDays = sanitizeWorkingDays(ws.workingDays);
        if ('classConfigs' in ws) patch.classConfigs = sanitizeClassConfigs(ws.classConfigs);

        if (Object.keys(patch).length > 0) {
          await db.collection<SchoolWorkspace>('schools').updateOne(
            { ownerId: uid },
            {
              $set: { ...patch, updatedAt: now },
              $setOnInsert: { ownerId: uid, createdAt: now },
            },
            { upsert: true },
          );
        }
      }

      if (Array.isArray(body.students) && body.students.length > 0) {
        const sanitizedStudents = body.students.slice(0, 500).map((item) => {
          const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
          const sid = assertValidId(obj.id, 'student id');
          return sanitizeStudentInput(obj, sid, uid);
        });
        await db.collection<StudentRecord>('students').bulkWrite(
          sanitizedStudents.map((stu) => ({
            updateOne: {
              filter: { ownerId: uid, id: stu.id },
              update: { $set: { ...stu, updatedAt: now }, $setOnInsert: { createdAt: now } },
              upsert: true,
            },
          })),
        );
      }

      if (body.marksMap && typeof body.marksMap === 'object') {
        const entries = Object.entries(body.marksMap).slice(0, 500);
        if (entries.length > 0) {
          const ops = entries.map(([studentId, rawRec]) => {
            const sid = assertValidId(studentId, 'studentId');
            const rec = (rawRec && typeof rawRec === 'object' ? rawRec : {}) as Record<string, unknown>;
            const sanitizedMarks: Record<string, unknown> = { id: sid, ownerId: uid, studentId: sid };
            for (const field of ALLOWED_MARKS_FIELDS) {
              if (field in rec) {
                sanitizedMarks[field] = sanitizeMarksFieldValue(field, rec[field]);
              }
            }
            return {
              updateOne: {
                filter: { ownerId: uid, studentId: sid },
                update: { $set: { ...sanitizedMarks, updatedAt: now }, $setOnInsert: { createdAt: now } },
                upsert: true,
              },
            };
          });
          await db.collection<StudentMarksRecord>('marks').bulkWrite(ops);
        }
      }

      if (Array.isArray(body.certificates) && body.certificates.length > 0) {
        const sanitizedCerts = body.certificates.slice(0, 500).map((item) => {
          const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
          const cid = assertValidId(obj.id, 'certificate id');
          return sanitizeCertificateInput(obj, cid, uid);
        });
        await db.collection<CertificateRecord>('certificates').bulkWrite(
          sanitizedCerts.map((cert) => ({
            updateOne: {
              filter: { ownerId: uid, id: cert.id },
              update: { $set: { ...cert, updatedAt: now }, $setOnInsert: { createdAt: now } },
              upsert: true,
            },
          })),
        );
      }

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // API error handler (never leaks stack traces or secrets)
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      res.status(err.status).json({ code: err.code, error: err.message });
      return;
    }
    if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.too.large') {
      res.status(413).json({ code: 'PAYLOAD_TOO_LARGE', error: 'Request payload is too large.' });
      return;
    }
    console.error('Unhandled API error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({ code: 'INTERNAL_ERROR', error: 'An unexpected server error occurred.' });
  });

  // Serve Vite middleware in dev, or built dist/ in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    // Vite 8 still injects /@vite/client with a ws://:24678 connect call in middlewareMode
    // even when hmr/ws are false; keep all style/helper exports intact and skip only connect().
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) {
          next();
          return;
        }
        const patched = result.code.replace(
          'transport.connect(createHMRHandler(handleMessage));',
          '/* HMR WebSocket disabled in proxy middleware mode */',
        );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(patched);
      } catch {
        next();
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
