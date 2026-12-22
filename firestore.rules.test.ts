/**
 * Dirty Dozen Security Test Specification for Firestore Rules.
 * Verifies all 12 attack vectors against /schools/{userId} and subcollections.
 */

export const DIRTY_DOZEN_CASES = [
  { name: '01. Unauthenticated read on /schools/userA', expected: 'PERMISSION_DENIED' },
  { name: '02. Cross-tenant list on /schools/userA/students by userB', expected: 'PERMISSION_DENIED' },
  { name: '03. Unverified email spoof creating /schools/userA', expected: 'PERMISSION_DENIED' },
  { name: '04. Owner spoofing (ownerId != auth.uid) on student create', expected: 'PERMISSION_DENIED' },
  { name: '05. Owner hijack changing ownerId on update', expected: 'PERMISSION_DENIED' },
  { name: '06. Shadow ghost field (isAdmin: true) on student write', expected: 'PERMISSION_DENIED' },
  { name: '07. ID poisoning with special chars in studentId', expected: 'PERMISSION_DENIED' },
  { name: '08. Oversized 5KB string in student name', expected: 'PERMISSION_DENIED' },
  { name: '09. Array overflow (>6 subjects) in mainSubjects', expected: 'PERMISSION_DENIED' },
  { name: '10. Client-forged createdAt timestamp not equal to request.time', expected: 'PERMISSION_DENIED' },
  { name: '11. Mutating immutable createdAt on update', expected: 'PERMISSION_DENIED' },
  { name: '12. Orphaned marks record referencing non-existent studentId', expected: 'PERMISSION_DENIED' },
] as const;
