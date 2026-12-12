# Development Prompt Log (`PROMPTS.md`)

> All dates, prompts, outputs, limitations, and commit identifiers below reflect actual development work performed on `2026-12-11`. Local Git commits are recorded on branch `main`; remote GitHub URLs are omitted until the repository is pushed to the target GitHub remote (`git push -u origin main`).

---

## Entry 1 — 2026-12-11 — Phase 1: Architecture, Folder Structure & PostgreSQL Schema
- **Actual Prompt Given to AI**:
  `PROJECT TITLE: TRUSTVAULT – SECURE DOCUMENT SHARING SYSTEM ... Start with Phase 1. First show me the architecture, project folder structure and database design. Then implement the application step by step.`
- **AI-Generated Output**:
  Presented the system architecture, modular folder tree, and 5-table PostgreSQL design (`users`, `sessions`, `documents`, `document_permissions`, `audit_logs`). After Cloud SQL provisioning approval in `asia-southeast1`, created `src/db/schema.ts`, `src/db/index.ts`, `src/db/drizzle.config.ts`, and `server.ts`, and pushed the schema to PostgreSQL via Drizzle Kit.
- **Mistakes or Limitations Identified**:
  1. Initial environment check had no active Cloud SQL instance or `storage/vault/` directory yet.
  2. Making `password_hash` unconditionally `NOT NULL` could block future federated sign-in if enabled alongside local accounts.
- **Corrections Made**:
  1. Provisioned Cloud SQL PostgreSQL in `asia-southeast1`, created `storage/vault/.gitkeep`, and excluded `storage/vault/*` in `.gitignore`.
  2. Verified every table and column against `information_schema.columns` in PostgreSQL (`users`, `sessions`, `documents`, `document_permissions`, `audit_logs`).
- **Related Git Commit**: Local commit `9e637c7` (`Phase 1-2: PostgreSQL schema, Express server, bcrypt auth, and session cookies`).

---

## Entry 2 — 2026-12-11 — Phase 2: Registration, Login, Sessions & CSRF Defense
- **Actual Prompt Given to AI**:
  `Yes` (confirming progression to Phase 2: Registration, login, and authentication).
- **AI-Generated Output**:
  Implemented `src/server/routes/auth.ts`, `src/server/middleware/auth.ts`, `src/server/middleware/rateLimit.ts`, `src/server/middleware/requestId.ts`, and `src/server/services/auditService.ts` with `bcrypt` hashing (12 rounds), SHA-256 hashed opaque session tokens in PostgreSQL `sessions`, `HttpOnly; Secure; SameSite=None; Partitioned` cookies, and CSRF validation.
- **Mistakes or Limitations Identified**:
  1. Using `SameSite=Lax` cookies fails inside cross-origin HTTPS iframe preview environments, whereas `SameSite=None` without CSRF checks increases CSRF exposure.
  2. Without an initial admin bootstrap rule, a fresh deployment would have no way to test the admin-only audit log page without hardcoding credentials.
- **Corrections Made**:
  1. Issued `HttpOnly; Secure; SameSite=None; Partitioned` cookies paired with `verifyCsrfProtection` checking `X-Requested-With` or matching `Origin` host.
  2. Added an atomic transaction on registration that designates only the very first account (when zero `ADMIN` rows exist) as `ADMIN`, while ignoring all client-supplied `role` fields.
- **Related Git Commit**: Local commit `9e637c7` (`Phase 1-2: PostgreSQL schema, Express server, bcrypt auth, and session cookies`).

---

## Entry 3 — 2026-12-11 — Phase 3: Private Vault Storage & Magic-Byte Validation
- **Actual Prompt Given to AI**:
  `Yes` (confirming progression to Phase 3: Document upload and management).
- **AI-Generated Output**:
  Created `src/server/services/storageService.ts` and `src/server/routes/documents.ts` handling multipart uploads (`multer` memoryStorage, 10 MB limit), extension + MIME + binary signature checks for `PDF`, `DOCX`, `JPG`, and `PNG`, SHA-256 checksums, UUID `storage_key` filenames, and authenticated download streaming.
- **Mistakes or Limitations Identified**:
  1. Logging `DOC_DELETE` with `documentId: existing.id` after deleting the row in `documents` caused a foreign-key violation (`audit_logs_document_id_users_id_fk`) because the parent document row had already been deleted.
  2. Relying solely on `file.mimetype` or file extensions would allow disguised HTML/script files to be uploaded.
- **Corrections Made**:
  1. Updated `DOC_DELETE` audit logging to pass `documentId: null` and store `deletedDocumentId` and `filename` inside `eventDetails` JSONB.
  2. Enforced binary magic-byte inspection (`%PDF-`, PNG header, JPEG header, OOXML ZIP `[Content_Types].xml` + `word/`) and strict `path.resolve` confinement (`startsWith(VAULT_DIR + path.sep)`).
- **Related Git Commit**: Local commit `a08e32d` (`Phase 3-6: Private vault storage, sharing ACL, IDOR protection, and append-only audit trail`).

---

## Entry 4 — 2026-12-11 — Phases 4 & 5: Secure Document Sharing, IDOR Defense & Access Control
- **Actual Prompt Given to AI**:
  `Yes` (confirming progression to Phase 4: Secure document sharing and Phase 5: Authorization and access control).
- **AI-Generated Output**:
  Implemented `src/server/middleware/authorize.ts` (`requireDocumentAccess`) and `src/server/routes/sharing.ts` supporting `OWNER`, `EDITOR`, and `VIEWER` capabilities, collaborator grant/update/revoke endpoints, and `GET /api/documents/shared`.
- **Mistakes or Limitations Identified**:
  1. Express route ordering risk: if `documentsRouter` (`GET /:id`) were mounted before `sharingRouter` (`GET /manage/overview`) or if `/shared` came after `/:id`, Express would match `/manage/overview` or `/shared` as an invalid UUID `:id`.
  2. Updating or revoking a permission by `:permissionId` alone without verifying `documentId = doc.id` could introduce a cross-document IDOR vulnerability.
- **Corrections Made**:
  1. Mounted `sharingRouter` before `documentsRouter` in `server.ts` and placed `/shared` above `/:id` in `src/server/routes/documents.ts`.
  2. Scoped every permission update/delete query with `and(eq(documentPermissions.id, permId), eq(documentPermissions.documentId, doc.id))` inside `OWNER`-only routes, and queried live PostgreSQL permissions on every request so revocations take effect immediately.
- **Related Git Commit**: Local commit `a08e32d` (`Phase 3-6: Private vault storage, sharing ACL, IDOR protection, and append-only audit trail`).

---

## Entry 5 — 2026-12-11 — Phases 6–9: Audit Trail Immutability, Dashboard UI & Security Testing
- **Actual Prompt Given to AI**:
  `Yes` (Phase 6: Audit trail) followed by `Develop the overall app and publish it into GitHub`.
- **AI-Generated Output**:
  Built `src/server/routes/audit.ts` (admin-only viewer + explicit `403` tampering rejection), PostgreSQL trigger `prevent_audit_log_tampering()`, `src/server/routes/profile.ts`, all 10 React frontend pages (`HomePage`, `RegisterPage`, `LoginPage`, `DashboardPage`, `MyDocumentsPage`, `SharedDocumentsPage`, `DocumentDetailsPage`, `ManagePermissionsPage`, `AuditLogsPage`, `ProfilePage`), `tests/security.test.ts`, `README.md`, and `THREATS.md`.
- **Mistakes or Limitations Identified**:
  1. A naive `BEFORE UPDATE` trigger on `audit_logs` would break legitimate document or user deletion because foreign keys use `ON DELETE SET NULL`.
  2. Initial automated `tests/security.test.ts` run created test users (`@trustvault.test`), leaving an occupied `ADMIN` slot unless cleaned up after testing.
- **Corrections Made**:
  1. Refined `prevent_audit_log_tampering()` in PostgreSQL so `DELETE` is unconditionally blocked and `UPDATE` is rejected if any immutable field (`action_type`, `request_id`, `event_details`, `created_at`, `ip_address`) changes, while allowing FK `ON DELETE SET NULL` cleanup.
  2. Verified all 10 security test suites passed (`npm run test:security`), cleaned synthetic test user records, and noted that pushing to GitHub requires configuring the target remote repository URL and credentials.
- **Related Git Commit**: Local commit `2e44606` (`Phase 7-8: Security dashboard UI, 10 application pages, and automated security test suite`).
