# Result Sheet 2026-27

A multi-school examination, marks entry, attendance, result sheet, progress card, and certificate management web application (PWA) built for **Playgroup to Class 12th** (including Senior Secondary streams).

Each school operates in its own isolated workspace backed by MongoDB, with a **Master Admin** panel for managing school accounts, credentials, and profiles.

---

## Key Features

### Multi-School & Role-Based Access
- **Master Admin Panel:** Create, edit, enable/disable, and delete school accounts; manage school login IDs and passwords; view student/certificate counts; and open any school workspace directly in Admin Mode.
- **Strict School Isolation:** All workspaces, students, marks, certificates, and uploaded logos are scoped by school (`ownerId`) in MongoDB. Changes in one school never affect another.
- **Locked Official Fields:** School users can edit their school profile details and logo, while **School Name** and **Academic Session** stay locked to Master Admin control.
- **Persistent Sessions:** Uses `HttpOnly` cookie sessions (`rs_session`, 7-day TTL) so users stay signed in across page reloads and remain protected against cross-origin misuse.

### Individual School Branding
- Both Master Admin and individual school users can upload, preview, change, or remove a custom **School Logo** (`PNG`, `JPG`, or `WebP`, automatically resized client-side to ≤ 256×256).
- The school's logo automatically displays on its:
  - Master Admin directory row
  - Sidebar school card & Dashboard overview header
  - Official A4 Progress Cards (`RSK Marksheet`, `Marksheet-1`, `Marksheet-2`)
  - Simple Marksheet (`Marksheet-3`), Exam Report Card & Monthly Report Card
  - Transfer Certificate (TC) & Character Certificate (CC)
  - Admit Cards & printable exam/attendance sheets
  - Official A3 Landscape Annual Result Sheet (BRC)
- The software's own logo (`/pwa-192x192.png`) remains in the top navigation bar, sign-in screen, Master Admin header, and PWA icons.

### Academic & School Operations Modules
- **Dashboard:** KPI overview, class/stream switcher, enrolled class shortcuts, demo data loader, Excel export, and quick print.
- **School & Academic Setup:** School profile, class-wise subjects (Main & Additional), Co-Scholastic areas, max marks settings, and grade schedule.
- **Student Register:** Full student records (Roll No., Scholar No., Samagra ID, Aadhaar, PEN, Apaar ID, DOB, Gender, Category, Medium, Class/Stream) with bulk Excel import/export.
- **Marks Entry:** Monthly tests, term exams (Quarterly, Half Yearly, Annual Written & Project), additional subjects, and Co-Scholastic grades with batch saving.
- **Attendance & Operations:** Exam Date Sheet, Monthly Attendance Register (April–March), Exam Attendance (P/A), Admit Cards, Signature Sheets, Marks Slips, PTM Feedback Formats, and Marksheet Distribution Lists.
- **Results:**
  - **Official A3 Landscape Annual Result Sheet (BRC):** 420 × 297 mm multi-column submission format with student summary, grade-wise counts, and automatic blank-row suppression.
  - Term Exam & Monthly Result Sheets, Merit List, Supplementary List, and Result Summary Abstract.
- **Marksheets & Certificates:**
  - Full-page **A4 Portrait Progress Cards** with dynamic spacing (spacious / normal / compact) based on subject count and clean signature footer (`Class Teacher`, `Printed Date`, `Exam In-Charge`, `Head Of School`).
  - Transfer Certificate (TC) generation, register, and printable TC/CC formats.
- **Complete User Guide:** Built-in searchable in-app guide covering quick-start steps, modules, printing tips, formula reference, FAQs, and support contact details.

### Progressive Web App (PWA) & Responsive Design
- Fully responsive layout from mobile phones (320px+) to wide desktop monitors, with horizontal scroll wrappers for wide sheets and printable previews.
- Installable PWA with web app manifest, maskable icons, Apple touch icon, startup install prompt, and offline status indicator.
- Workbox caching excludes `/api/*` (`NetworkOnly`) so school data is always fetched fresh.

---

## Grading & Weightage Formula

Annual weightage calculation combines four evaluation components (100% total):

| Component | Weightage |
| --- | :---: |
| Monthly Evaluation | **10%** |
| Half Yearly Evaluation | **20%** |
| Annual Evaluation (Written) | **60%** |
| Annual Evaluation (Project) | **10%** |

| Percentage Range | Grade |
| --- | :---: |
| 86% – 100% | **A+** |
| 76% – 85% | **A** |
| 66% – 75% | **B+** |
| 56% – 65% | **B** |
| 51% – 55% | **C+** |
| 46% – 50% | **C** |
| 33% – 45% | **D** |
| Below 33% | **E** |

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons
- **Backend:** Express 4 (`server.ts`) running Vite middleware in development and serving `dist/` in production
- **Database:** MongoDB (`mongodb` Node.js driver)
- **Export & Print:** `xlsx` (Excel import/export), `html-to-image` & `jspdf` (PDF generation), browser print stylesheets
- **PWA:** `vite-plugin-pwa` (Workbox)

---

## Project Structure

```text
├── server.ts                         # Express API server, auth/session cookies, MongoDB persistence & Vite dev middleware
├── vite.config.ts                    # Vite 8 + Tailwind + VitePWA configuration
├── index.html                        # HTML entry point & PWA/meta tags
├── .env.example                      # Required & optional environment variables
├── public/                           # PWA icons, maskable icon, Apple touch icon & favicons
└── src/
    ├── main.tsx                      # App bootstrap & service worker registration
    ├── index.css                     # Global styles, Tailwind import & A4/A3 print rules
    ├── App.tsx                       # App shell, navigation, auth restore & dashboard
    ├── types/school.ts               # Shared TypeScript interfaces & constants
    ├── services/schoolApi.ts         # Frontend API client (same-origin cookie credentials)
    ├── hooks/usePWAInstall.ts        # PWA install prompt & online/offline state hook
    ├── utils/
    │   ├── classPresets.ts           # Playgroup–12th & stream subject/marks presets
    │   ├── resultEngine.ts           # Weightage, grades, ranks, attendance & summaries
    │   ├── excelHelper.ts            # Excel import/export helpers
    │   ├── excelParser.ts            # Workbook parsing utilities
    │   └── printHelper.ts            # A4/A3 print & PDF export helpers
    └── components/school/
        ├── LoginScreen.tsx           # Authentication screen & quick guide modal
        ├── AdminSchoolsPanel.tsx     # Master Admin school directory & CRUD modal
        ├── SetupModule.tsx           # School profile, logo, subjects, marks & grade setup
        ├── SchoolLogoUploader.tsx    # Reusable client-side logo resizer, validator & thumbnail
        ├── StudentsModule.tsx        # Student register & Excel bulk import
        ├── MarksEntryModule.tsx      # Monthly, term, additional & co-scholastic marks entry
        ├── AttendanceAndOpsModule.tsx# Date sheets, attendance, admit cards & exam sheets
        ├── ResultsModule.tsx         # Result sheets, merit, supplementary & abstract views
        ├── AnnualResultA3Sheet.tsx   # Official A3 Landscape BRC Annual Result Sheet
        ├── CertificatesModule.tsx    # Marksheets, Report Cards, TC register, TC & CC
        ├── ProgressCardA4.tsx        # Official full-page A4 Portrait Progress Card
        ├── PrintPreviewModal.tsx     # Responsive print/PDF preview modal
        ├── PWAInstallUI.tsx          # Install button, startup banner & offline badge
        └── UserGuideModule.tsx       # Built-in user guide & support contact page
```

---

## Environment Variables

Copy `.env.example` to `.env` (or configure Secrets in your hosting platform) and set the following variables. Never commit real secrets.

| Variable | Required | Description |
| --- | :---: | --- |
| `MONGODB_URI` | Yes | MongoDB connection string for persistent storage |
| `MONGODB_DB_NAME` | No | Database name (default: `school_result_2026_27`) |
| `ADMIN_LOGIN_ID` | No | Master Admin login ID (default: `admin`) |
| `ADMIN_PASSCODE` | Yes* | Strong Master Admin passcode (*recommended before sharing/deploying) |
| `CREDENTIAL_ENCRYPTION_KEY` | No | Optional 32+ char secret for encrypting school passwords (auto-generated and stored privately server-side if unset) |
| `APP_URL` | No | Public hosted URL of the application |
| `GEMINI_API_KEY` | No | Platform runtime key (not required for core result-sheet features) |

---

## Getting Started

### Prerequisites
- Node.js 20+ (Node.js 22 recommended)
- A running MongoDB instance (local or MongoDB Atlas)

### Install & Run (Development)

```bash
npm install
npm run dev
```

The server starts on **http://localhost:3000** serving both `/api/*` endpoints and the React app via Vite middleware.

### Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Run Express + Vite middleware in development (`tsx server.ts`) |
| `npm run build` | Build production frontend & PWA assets into `dist/` |
| `npm run start` | Run production server (`NODE_ENV=production node server.ts`) |
| `npm run lint` | Type-check the codebase (`tsc --noEmit`) |
| `npm run clean` | Remove build artifacts (`dist`, `server.js`) |

---

## API Overview

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Server & database health check |
| `GET` | `/api/auth/status` | Public | Auth bootstrap status (Mongo/admin configuration) |
| `POST` | `/api/auth/admin-setup` | Public (first run) | Claim Master Admin account if unconfigured |
| `POST` | `/api/auth/login` | Public | Sign in (Admin or School) and set session cookie |
| `POST` | `/api/auth/logout` | Authenticated | Revoke session and clear cookie |
| `GET` | `/api/auth/me` | Authenticated | Restore active user session |
| `GET` | `/api/admin/schools` | Admin | List all schools with counts & credentials |
| `POST` | `/api/admin/schools` | Admin | Create a new school account & workspace |
| `PATCH` | `/api/admin/schools/:schoolId` | Admin | Update school profile, logo, active status, or password |
| `DELETE` | `/api/admin/schools/:schoolId` | Admin | Delete a school and all its data |
| `GET` | `/api/school/workspace` | School / Admin | Load workspace, students, marks & certificates |
| `PATCH` | `/api/school/workspace` | School / Admin | Update profile/logo (School Name & Session locked for schools), subjects, marks settings, or class configs |
| `PUT` | `/api/school/students/:studentId` | School / Admin | Create or update a student record |
| `POST` | `/api/school/students/bulk` | School / Admin | Bulk import students |
| `DELETE` | `/api/school/students/:studentId` | School / Admin | Delete a student and their marks |
| `POST` | `/api/school/marks/batch` | School / Admin | Batch save marks & attendance updates |
| `PUT` | `/api/school/certificates/:certId` | School / Admin | Save/update a Transfer Certificate record |
| `DELETE` | `/api/school/certificates/:certId` | School / Admin | Delete a Transfer Certificate record |
| `POST` | `/api/school/demo-seed` | School / Admin | Seed sample demo data for the active class |
| `POST` | `/api/school/sync-local` | School / Admin | Import/sync local backup data into MongoDB |

---

## Multi-User Usage & Concurrency

- **Multiple Schools Simultaneously:** Fully safe and isolated. Different schools can operate concurrently with independent logins and strictly partitioned MongoDB records.
- **Same School on Multiple Devices:** Simultaneous logins are supported without logging other devices out (unless Master Admin resets the password or disables the school). Because there is no live real-time push sync or record locking between tabs, avoid editing the **exact same student's marks** or **same setup form** from two devices at the exact same moment—the last save wins. Assign different classes or subjects to different teachers, and refresh to view updates made elsewhere.

---

## Security Notes

- Session tokens are stored hashed in MongoDB and sent via `HttpOnly` cookies (with `SameSite=Lax` locally and `Secure; SameSite=None; Partitioned` over HTTPS).
- School passwords are encrypted server-side before storage.
- Uploaded school logos are strictly validated on both client and server: only `PNG`, `JPG`, or `WebP` base64 raster data URLs (≤ 500 KB encoded) or valid `https://` URLs are allowed; `SVG` and unsafe schemes (`javascript:`, `http:`, `data:text/html`) are rejected.
- All database payloads reject dangerous object keys (prototype pollution / operator injection checks).

---

## Printing & PDF Tips

- **Progress Cards, Marksheets, TC, CC & Admit Cards:** Select **A4 · Portrait** with margins set to **Minimum / None** and background graphics enabled.
- **Annual Result Sheet (BRC):** Select **A3 · Landscape (420 × 297 mm)** and **Fit to 1 page wide** for crisp BRC submission output.

---

## Support & Contact

For setup help, school account creation, or technical support:

- **Name:** Hariom Verma
- **Phone / WhatsApp:** `7089008571`
