# Security Specification & TDD Plan

## 1. Data Invariants
1. **Strict Tenant Ownership & PII Isolation**: Every school workspace (`/schools/{userId}`) and all subcollections (`students`, `marks`, `certificates`) contain sensitive student PII (Aadhaar, Samagra ID, DOB, contact details). Only the verified owner (`request.auth.uid == userId && request.auth.token.email_verified == true`) may `get`, `list`, `create`, `update`, or `delete`.
2. **Master Gate Parent Synchronization**: Writes and reads on `students`, `marks`, and `certificates` require the parent `/schools/{userId}` document to exist with `ownerId == request.auth.uid`.
3. **Referential Integrity on Sub-Resources**: Creating a `marks/{studentId}` or `certificates/{certId}` document verifies `exists(/databases/$(database)/documents/schools/$(userId)/students/$(incoming().studentId))`.
4. **Immutability & Temporal Integrity**: `ownerId` and `createdAt` cannot change after creation; `createdAt == request.time` on create and `updatedAt == request.time` on create/update.
5. **Bounded Types & Anti-Update-Gap**: All document IDs match `^[a-zA-Z0-9_\-]+$`, all strings enforce `.size()` bounds, all arrays enforce `.size()` bounds, and all writes enforce exact `keys().hasAll(...)` / `keys().hasOnly(...)` + `affectedKeys().hasOnly(...)`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Unauthenticated Read/Write**: `request.auth == null` reading `/schools/userA` -> `PERMISSION_DENIED`.
2. **Cross-Tenant Read**: `userB` attempting `get` or `list` on `/schools/userA/students` -> `PERMISSION_DENIED`.
3. **Unverified Email Spoof**: User with `email_verified == false` attempting `create` on `/schools/userA` -> `PERMISSION_DENIED`.
4. **Owner Spoofing on Create**: `userA` setting `ownerId: "userB"` inside `/schools/userA/students/s1` -> `PERMISSION_DENIED`.
5. **Owner Hijack on Update**: `userA` changing `ownerId` during `update` -> `PERMISSION_DENIED`.
6. **Shadow Ghost Field Injection**: Sending extra unexpected key `isAdmin: true` in `StudentRecord` create or update -> `PERMISSION_DENIED`.
7. **ID Poisoning**: Creating `/schools/userA/students/bad$id..with/spaces` or 500-char ID -> `PERMISSION_DENIED`.
8. **String Size Exhaustion**: Sending a 5,000-character `name` or `rollNo` -> `PERMISSION_DENIED`.
9. **Array Overflow**: Sending 50 subjects in `mainSubjects` (cap is 6) -> `PERMISSION_DENIED`.
10. **Client-Forged Timestamp**: Sending `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> `PERMISSION_DENIED`.
11. **Immutable `createdAt` Mutation**: Modifying `createdAt` on `update` -> `PERMISSION_DENIED`.
12. **Orphaned Marks / Certificate Write**: Creating `/schools/userA/marks/missingStudent` where `students/missingStudent` does not exist -> `PERMISSION_DENIED`.
