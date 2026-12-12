# TrustVault – Secure Document Sharing System

TrustVault is a full-stack secure document vault and sharing platform built with **React**, **Node.js**, **Express**, **PostgreSQL**, and **Tailwind CSS**. It demonstrates defense-in-depth authorization, private file storage with magic-byte validation, session-based authentication with `bcrypt`, and an append-only security audit trail.

---

## Key Features

- **Session-Based Authentication**: Registration and login backed by `bcrypt` (12 salt rounds), cryptographically random opaque tokens hashed with SHA-256 in PostgreSQL `sessions`, and `HttpOnly; Secure; SameSite=None; Partitioned` cookies with CSRF origin/header verification.
- **Private Document Storage**: Accepts `PDF`, `DOCX`, `JPG`, and `PNG` files up to `10 MB`. Files are validated by extension, MIME type, and binary magic-byte signatures, assigned randomized UUID `storage_key` names, and saved outside public static roots (`storage/vault/`).
- **Resource-Level Authorization (`OWNER`, `EDITOR`, `VIEWER`)**: Every document and permission endpoint checks the authenticated user's live ownership or `document_permissions` row on the backend—preventing IDOR, privilege escalation, and stale access after revocation.
- **Role Capabilities**:
  - `OWNER`: View, download, edit metadata, manage permissions, and delete documents.
  - `EDITOR`: View, download, and edit document title/description only.
  - `VIEWER`: View metadata and download files only.
- **Append-Only Audit Trail**: Captures registration, login/logout, failed logins, uploads, rejected uploads, downloads, updates, sharing grants, permission updates, revocations, deletions, and unauthorized (`401`/`403`) attempts with request IDs and timestamps. Protected against tampering at both the API layer (`403`) and PostgreSQL trigger level.
- **Responsive Security Console UI**: Dark navy blue and white interface featuring 10 pages: Home, Register, Login, Dashboard, My Documents, Shared Documents, Document Details, Manage Access, Audit Logs (Admin-only), and User Profile.

---

## Technology Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons
- **Backend**: Node.js, Express, Helmet, Multer, Zod, Cookie-Parser
- **Database**: PostgreSQL (Cloud SQL) with Drizzle ORM (`pg` + `drizzle-kit`)
- **Password Hashing**: `bcrypt`
- **Testing**: `tsx` + Node `assert/strict` automated security test suite

---

## Installation Instructions

1. Clone the repository:
   ```bash
   git clone <your-github-repo-url>
   cd trustvault
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Configure environment variables (`.env`) based on `.env.example`:
   ```env
   SQL_HOST=<postgres-host-or-unix-socket>
   SQL_DB_NAME=<database-name>
   SQL_USER=<app-db-user>
   SQL_PASSWORD=<app-db-password>
   SQL_ADMIN_USER=<admin-db-user>
   SQL_ADMIN_PASSWORD=<admin-db-password>
   ```

---

## Database Setup

TrustVault uses five normalized PostgreSQL tables defined in `src/db/schema.ts`:
- `users`
- `sessions`
- `documents`
- `document_permissions`
- `audit_logs`

Push the schema to PostgreSQL using Drizzle Kit:
```bash
npx drizzle-kit push --config=src/db/drizzle.config.ts --force
```

*(Optional)* Apply the database-level append-only immutability trigger on `audit_logs` to prevent `DELETE` or payload `UPDATE` operations directly at the PostgreSQL layer.

---

## Running Instructions

### Development Mode
Runs Express + Vite middleware together on port `3000`:
```bash
npm run dev
```

### Type Check & Production Build
```bash
npm run lint
npm run build
```

### Production Server
```bash
NODE_ENV=production npm start
```

### Automated Security Test Suite
With the server running on port `3000`, execute the 10-part security and negative authorization test suite:
```bash
npm run test:security
```

---

## Initial Administrator Account Note
For safe first-run usability without hardcoded passwords, the very first user registered against an empty database (zero existing `ADMIN` accounts) is automatically designated as `ADMIN` inside a database transaction. All subsequent registrations are strictly assigned `USER`, and any client-supplied `role` field is ignored.

---

## Deployment Instructions

1. **Production Build**: Ensure `npm run lint` and `npm run build` succeed without errors.
2. **Environment & Database**: Provision a PostgreSQL database and set `SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, and `SQL_PASSWORD` in your hosting environment secrets.
3. **Start Command**: Configure the runtime service to start with `npm start` (`tsx server.ts`) listening on port `3000` over HTTPS so `Secure` session cookies are transmitted properly.
4. **GitHub Publishing**:
   ```bash
   git remote add origin <your-github-repo-url>
   git branch -M main
   git push -u origin main
   ```
