import type {
  DateSheetMap,
  MarksSetting,
  SchoolWorkspace,
  StudentRecord,
  SubjectItem,
} from '../types/school.ts';

export function isSeniorSecondaryClass(className: string): boolean {
  const c = className.trim().toLowerCase();
  return c === '11th' || c === '12th' || c === '11' || c === '12';
}

export function normalizeClassLabel(className: string): string {
  const trimmed = className.trim();
  return trimmed || '6th';
}

export function normalizeStreamLabel(className: string, stream?: string): string {
  if (!isSeniorSecondaryClass(className)) return '';
  const s = (stream || '').trim();
  return s || 'Science (PCM)';
}

export function getClassConfigKey(className: string, stream?: string): string {
  const normClass = normalizeClassLabel(className);
  const normStream = normalizeStreamLabel(normClass, stream);
  const classSlug = normClass.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  if (!normStream) {
    return classSlug;
  }
  const streamSlug = normStream.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return `${classSlug}__${streamSlug}`;
}

export function getWorkspaceScopeKey(className: string, stream?: string): string {
  const normClass = normalizeClassLabel(className);
  const normStream = normalizeStreamLabel(normClass, stream);

  // Preserve backward compatibility with existing default Class 6th workspace
  if (normClass === '6th' && !normStream) {
    return 'primary_school';
  }

  const classSlug = normClass.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  if (!normStream) {
    return `primary_school__${classSlug}`;
  }
  const streamSlug = normStream.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return `primary_school__${classSlug}__${streamSlug}`;
}

function buildDefaultDateSheetForSubjects(subjects: SubjectItem[]): DateSheetMap {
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

export function getEffectiveClassWorkspace(
  workspace: SchoolWorkspace,
  className: string,
  stream?: string,
): SchoolWorkspace {
  const normClass = normalizeClassLabel(className);
  const normStream = normalizeStreamLabel(normClass, stream);
  const key = getClassConfigKey(normClass, normStream);
  const saved = workspace.classConfigs?.[key];

  if (saved) {
    return {
      ...workspace,
      profile: {
        ...workspace.profile,
        className: normClass,
        stream: normStream,
      },
      mainSubjects: saved.mainSubjects,
      additionalSubjects: saved.additionalSubjects,
      marksSetting: saved.marksSetting,
      dateSheet: saved.dateSheet ?? workspace.dateSheet,
    };
  }

  const baseClass = normalizeClassLabel(workspace.profile.className || '6th');
  const baseStream = normalizeStreamLabel(baseClass, workspace.profile.stream);
  if (normClass.toLowerCase() === baseClass.toLowerCase() && normStream.toLowerCase() === baseStream.toLowerCase()) {
    return {
      ...workspace,
      profile: {
        ...workspace.profile,
        className: normClass,
        stream: normStream,
      },
    };
  }

  const preset = getClassPreset(normClass, normStream);
  return {
    ...workspace,
    profile: {
      ...workspace.profile,
      className: normClass,
      stream: normStream,
    },
    mainSubjects: preset.mainSubjects,
    additionalSubjects: preset.additionalSubjects,
    marksSetting: preset.marksSetting,
    dateSheet: buildDefaultDateSheetForSubjects([...preset.mainSubjects, ...preset.additionalSubjects]),
  };
}

export function filterStudentsByClassAndStream(
  students: StudentRecord[],
  className: string,
  stream?: string,
): StudentRecord[] {
  if (!className || className === 'ALL') {
    return students;
  }
  const targetClass = normalizeClassLabel(className).toLowerCase();
  const isSenior = isSeniorSecondaryClass(className);
  const targetStream =
    isSenior && stream && stream !== 'ALL' ? normalizeStreamLabel(className, stream).toLowerCase() : '';

  return students.filter((stu) => {
    const stuClass = normalizeClassLabel(stu.className || '6th').toLowerCase();
    if (stuClass !== targetClass) return false;
    if (isSenior && targetStream) {
      const stuStream = normalizeStreamLabel(stu.className, stu.stream).toLowerCase();
      return stuStream === targetStream;
    }
    return true;
  });
}

export function getClassPreset(
  className: string,
  stream?: string,
): {
  mainSubjects: SubjectItem[];
  additionalSubjects: SubjectItem[];
  marksSetting: MarksSetting;
} {
  const c = normalizeClassLabel(className).toLowerCase();
  const s = normalizeStreamLabel(className, stream).toLowerCase();

  // Pre-Primary: Playgroup, Nursery, LKG, UKG
  if (c === 'playgroup' || c === 'nursery' || c === 'lkg' || c === 'ukg') {
    return {
      mainSubjects: [
        { id: 'eng', name: 'ENGLISH (ORAL & WRITTEN)', teacherName: '' },
        { id: 'hin', name: 'HINDI (ORAL & WRITTEN)', teacherName: '' },
        { id: 'mat', name: 'NUMBERS / MATHEMATICS', teacherName: '' },
        { id: 'rhy', name: 'RHYMES & STORYTELLING', teacherName: '' },
        { id: 'drw', name: 'DRAWING & COLOURING', teacherName: '' },
      ],
      additionalSubjects: [
        { id: 'add1', name: 'GENERAL AWARENESS', teacherName: '' },
        { id: 'add2', name: 'ACTIVITY / CRAFT', teacherName: '' },
        { id: 'add3', name: '', teacherName: '' },
      ],
      marksSetting: {
        monthlyMax: 20,
        quarterlyWrittenMax: 30,
        quarterlyOralMax: 20,
        halfYearlyWrittenMax: 30,
        halfYearlyOralMax: 20,
        preBoardWrittenMax: 30,
        preBoardOralMax: 20,
        annualWrittenMax: 60,
        annualProjectMax: 20,
        additionalMonthlyMax: 20,
        additionalExamMax: 50,
      },
    };
  }

  // Primary: 1st to 5th
  if (['1st', '2nd', '3rd', '4th', '5th'].includes(c)) {
    return {
      mainSubjects: [
        { id: 'eng', name: 'ENGLISH', teacherName: '' },
        { id: 'hin', name: 'HINDI', teacherName: '' },
        { id: 'mat', name: 'MATHEMATICS', teacherName: '' },
        { id: 'evs', name: 'EVS (ENVIRONMENTAL STUDIES)', teacherName: '' },
      ],
      additionalSubjects: [
        { id: 'add1', name: 'GENERAL KNOWLEDGE', teacherName: '' },
        { id: 'add2', name: 'COMPUTER', teacherName: '' },
        { id: 'add3', name: 'DRAWING', teacherName: '' },
      ],
      marksSetting: {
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
      },
    };
  }

  // Middle: 6th to 8th
  if (['6th', '7th', '8th'].includes(c)) {
    return {
      mainSubjects: [
        { id: 'eng', name: 'ENGLISH', teacherName: '' },
        { id: 'hin', name: 'HINDI', teacherName: '' },
        { id: 'san', name: 'SANSKRIT', teacherName: '' },
        { id: 'mat', name: 'MATHEMATICS', teacherName: '' },
        { id: 'sci', name: 'SCIENCE', teacherName: '' },
        { id: 'soc', name: 'SOCIAL SCIENCE', teacherName: '' },
      ],
      additionalSubjects: [
        { id: 'add1', name: 'COMPUTER', teacherName: '' },
        { id: 'add2', name: 'GENERAL KNOWLEDGE', teacherName: '' },
        { id: 'add3', name: 'DRAWING', teacherName: '' },
      ],
      marksSetting: {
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
      },
    };
  }

  // High School: 9th & 10th
  if (c === '9th' || c === '10th') {
    return {
      mainSubjects: [
        { id: 'eng', name: 'ENGLISH', teacherName: '' },
        { id: 'hin', name: 'HINDI', teacherName: '' },
        { id: 'san', name: 'SANSKRIT / IT', teacherName: '' },
        { id: 'mat', name: 'MATHEMATICS', teacherName: '' },
        { id: 'sci', name: 'SCIENCE', teacherName: '' },
        { id: 'soc', name: 'SOCIAL SCIENCE', teacherName: '' },
      ],
      additionalSubjects: [
        { id: 'add1', name: 'COMPUTER / VOCATIONAL', teacherName: '' },
        { id: 'add2', name: 'PHYSICAL EDUCATION', teacherName: '' },
        { id: 'add3', name: '', teacherName: '' },
      ],
      marksSetting: {
        monthlyMax: 20,
        quarterlyWrittenMax: 75,
        quarterlyOralMax: 25,
        halfYearlyWrittenMax: 75,
        halfYearlyOralMax: 25,
        preBoardWrittenMax: 75,
        preBoardOralMax: 25,
        annualWrittenMax: 75,
        annualProjectMax: 25,
        additionalMonthlyMax: 20,
        additionalExamMax: 50,
      },
    };
  }

  // Senior Secondary: 11th & 12th Streams
  const seniorMarksSetting: MarksSetting = {
    monthlyMax: 20,
    quarterlyWrittenMax: 70,
    quarterlyOralMax: 30,
    halfYearlyWrittenMax: 70,
    halfYearlyOralMax: 30,
    preBoardWrittenMax: 70,
    preBoardOralMax: 30,
    annualWrittenMax: 70,
    annualProjectMax: 30,
    additionalMonthlyMax: 20,
    additionalExamMax: 50,
  };

  if (s.includes('pcb')) {
    return {
      mainSubjects: [
        { id: 'eng', name: 'ENGLISH', teacherName: '' },
        { id: 'hin', name: 'HINDI', teacherName: '' },
        { id: 'phy', name: 'PHYSICS', teacherName: '' },
        { id: 'che', name: 'CHEMISTRY', teacherName: '' },
        { id: 'bio', name: 'BIOLOGY', teacherName: '' },
      ],
      additionalSubjects: [
        { id: 'add1', name: 'PHYSICAL EDUCATION', teacherName: '' },
        { id: 'add2', name: 'INFORMATICS PRACTICES', teacherName: '' },
        { id: 'add3', name: '', teacherName: '' },
      ],
      marksSetting: seniorMarksSetting,
    };
  }

  if (s.includes('commerce')) {
    return {
      mainSubjects: [
        { id: 'eng', name: 'ENGLISH', teacherName: '' },
        { id: 'hin', name: 'HINDI', teacherName: '' },
        { id: 'acc', name: 'ACCOUNTANCY', teacherName: '' },
        { id: 'bst', name: 'BUSINESS STUDIES', teacherName: '' },
        { id: 'eco', name: 'ECONOMICS', teacherName: '' },
      ],
      additionalSubjects: [
        { id: 'add1', name: 'INFORMATICS PRACTICES', teacherName: '' },
        { id: 'add2', name: 'APPLIED MATHEMATICS', teacherName: '' },
        { id: 'add3', name: '', teacherName: '' },
      ],
      marksSetting: {
        ...seniorMarksSetting,
        quarterlyWrittenMax: 80,
        quarterlyOralMax: 20,
        halfYearlyWrittenMax: 80,
        halfYearlyOralMax: 20,
        preBoardWrittenMax: 80,
        preBoardOralMax: 20,
        annualWrittenMax: 80,
        annualProjectMax: 20,
      },
    };
  }

  if (s.includes('arts') || s.includes('humanities')) {
    return {
      mainSubjects: [
        { id: 'eng', name: 'ENGLISH', teacherName: '' },
        { id: 'hin', name: 'HINDI', teacherName: '' },
        { id: 'his', name: 'HISTORY', teacherName: '' },
        { id: 'pol', name: 'POLITICAL SCIENCE', teacherName: '' },
        { id: 'geo', name: 'GEOGRAPHY / ECONOMICS', teacherName: '' },
      ],
      additionalSubjects: [
        { id: 'add1', name: 'SOCIOLOGY', teacherName: '' },
        { id: 'add2', name: 'PHYSICAL EDUCATION', teacherName: '' },
        { id: 'add3', name: '', teacherName: '' },
      ],
      marksSetting: {
        ...seniorMarksSetting,
        quarterlyWrittenMax: 80,
        quarterlyOralMax: 20,
        halfYearlyWrittenMax: 80,
        halfYearlyOralMax: 20,
        preBoardWrittenMax: 80,
        preBoardOralMax: 20,
        annualWrittenMax: 80,
        annualProjectMax: 20,
      },
    };
  }

  if (s.includes('agriculture')) {
    return {
      mainSubjects: [
        { id: 'eng', name: 'ENGLISH', teacherName: '' },
        { id: 'hin', name: 'HINDI', teacherName: '' },
        { id: 'crp', name: 'CROP PRODUCTION & HORTICULTURE', teacherName: '' },
        { id: 'anh', name: 'ANIMAL HUSBANDRY', teacherName: '' },
        { id: 'elm', name: 'ELEMENTS OF SCIENCE & MATHS', teacherName: '' },
      ],
      additionalSubjects: [
        { id: 'add1', name: 'PHYSICAL EDUCATION', teacherName: '' },
        { id: 'add2', name: '', teacherName: '' },
        { id: 'add3', name: '', teacherName: '' },
      ],
      marksSetting: seniorMarksSetting,
    };
  }

  // Default 11th / 12th: Science (PCM)
  return {
    mainSubjects: [
      { id: 'eng', name: 'ENGLISH', teacherName: '' },
      { id: 'hin', name: 'HINDI', teacherName: '' },
      { id: 'phy', name: 'PHYSICS', teacherName: '' },
      { id: 'che', name: 'CHEMISTRY', teacherName: '' },
      { id: 'mat', name: 'MATHEMATICS', teacherName: '' },
    ],
    additionalSubjects: [
      { id: 'add1', name: 'COMPUTER SCIENCE', teacherName: '' },
      { id: 'add2', name: 'PHYSICAL EDUCATION', teacherName: '' },
      { id: 'add3', name: '', teacherName: '' },
    ],
    marksSetting: seniorMarksSetting,
  };
}
