# CivicPulse — Complete Project Documentation, Tech Stack & Implementation Guide

> **CivicPulse** is an official-grade, bilingual (**English / తెలుగు**) Public Grievance, Dynamic Estimated Time to Resolution (ETR), SLA Monitoring, and Multi-Tier Escalation Management Portal designed for urban and rural civic governance.

---

## 1. Executive Overview & What Problem It Solves

CivicPulse bridges the accountability gap between citizens and multi-tier local government bodies by combining:

1. **Same-Village / Ward Community Visibility**: Any complaint filed in a specific village, ward, or PIN code is publicly visible to all residents of that area so neighbors can track local civic works, while private contact PII (email/mobile) remains strictly hidden and action buttons (escalate, reopen, closure feedback) are restricted to the original complainant.
2. **Automatic PIN-Code Jurisdiction Routing**: Grievances are routed automatically using 6-digit Indian Postal PIN codes (live India Post API + local fallback directory) and department matching straight to the responsible **L1 Ward / Village Officer**.
3. **4-Tier Officer Command Hierarchy (`L1 → L2 → L3 → L4`)**:
   - **L1 — Ward / Village Field Officer** (12h response SLA)
   - **L2 — Municipal Commissioner / Mandal Officer** (6h response SLA)
   - **L3 — District Grievance Officer / Collectorate** (4h response SLA)
   - **L4 — State Oversight & Portal Administration** (24h review SLA)
4. **Strict Jurisdiction & Role Locking**:
   - In-portal role switching is completely disabled; every authenticated session is locked to its verified role (`citizen`, `ward_officer`, `municipal_officer`, `district_officer`, or `admin`).
   - Officers can only modify (accept, assign crew, put on hold, mark resolved) complaints inside their **own jurisdiction**, while they can view and escalate complaints from other jurisdictions.
   - Citizens have transparent, read-only access to **Officer Works**, **Escalations**, and the **Officer Command Hierarchy & Availability Directory**.
5. **Dynamic ETR vs. Official SLA Separation**:
   - **Official SLA** is the legally binding Citizen Charter deadline.
   - **Dynamic ETR** recalculates in real time based on department queue backlog, staff/equipment availability, severity, hold delays, and escalation acceleration—with a transparent change log explaining every shift.
6. **AI-Assisted Bilingual Intake & Voice Dictation**:
   - Citizens can speak in English or Telugu (live browser dictation or server-side audio transcription) and attach photo evidence.
   - AI triage classifies category (`Road`, `Water`, `Sanitation`, `Waste`), severity (`Low`, `Medium`, `High`, `Critical`), department, safety risk, and bilingual explanation—with automatic deterministic rule-based fallback if the AI service is unavailable.
7. **Zero-Billing Mobile Number Login**:
   - Citizens and officers can register and sign in using a 10-digit Indian mobile number + password (without paid SMS OTP fees) by normalizing phone numbers into a deterministic Firebase Email/Password auth identifier while storing the raw number inside isolated private Firestore subcollections.

---

## 2. Complete Tech Stack

| Layer | Technology | Version | Purpose in CivicPulse |
| :--- | :--- | :--- | :--- |
| **Frontend Framework** | React | `19.0.1` | Component-driven Single-Page Application (SPA) |
| **Language** | TypeScript | `7.0.2` | End-to-end static type safety across UI, engines, and server |
| **Build Tool** | Vite | `8.3.0` (`@vitejs/plugin-react` `6.1.1`) | Fast dev bundling & optimized production static build (`dist/`) |
| **Styling** | Tailwind CSS v4 | `4.3.3` (`@tailwindcss/vite`) | Utility-first civic UI styling with responsive mobile/desktop layouts |
| **Icons & Motion** | `lucide-react`, `motion` | `0.546.0`, `12.23.24` | Crisp vector iconography and subtle UI transitions |
| **Backend Server** | Node.js + Express | `express` `4.21.2`, `tsx` `4.21.0` | API proxy for AI triage, audio transcription, PIN lookup, rate limiting, security headers, and static SPA serving |
| **Database** | Firebase Cloud Firestore | `firebase` `13.4.0` | Real-time NoSQL cloud database with fine-grained RBAC Security Rules |
| **Authentication** | Firebase Authentication | `firebase` `13.4.0` | Google OAuth, Email/Password, and Zero-Billing Mobile Number + Password auth |
| **AI & Voice** | Google GenAI SDK (`@google/genai`) | `3.8.0` | Server-side multimodal complaint triage (`gemini-3.1-flash-lite`, `gemini-4-hydrogen`) and audio transcription (`gemini-3.5-transcribe`) + browser Web Speech API |
| **Location Data** | India Post Postal PIN Code API | `api.postalpincode.in` | Server-proxied 6-digit PIN lookup with local Andhra Pradesh / Telangana fallback directory |
| **Rules & Code QA** | Node Test Runner (`node:test`), ESLint, `@firebase/eslint-plugin-security-rules` | `eslint` `10.16.0`, plugin `0.0.2` | 17 pure-logic unit tests, TypeScript checking (`tsc --noEmit`), and Firestore Rules static security linting |
| **Deployment** | Express (`server.ts`) / Cloud Run / Vercel (`api/index.ts` + `vercel.json`) | — | Dual deployment support for containerized Node servers or serverless Vercel hosting |

---

## 3. System Architecture & Data Flow

```text
+-------------------------------------------------------------------------+
|                        Browser Client (React 19 SPA)                    |
|                                                                         |
|  LoginPage  |  CitizenPortal  |  OfficerDesk  |  Escalations  | Directory
|  AdminConfig (L4)  |  ComplaintTracking  |  ReportIssueModal + Voice    |
|                                                                         |
|  State Store: src/context/CivicStore.tsx                                |
|  Pure Engines: ETR | Escalation | Priority & Surge | Officer Hierarchy  |
+-----------------------------+-------------------------------------------+
                              |
            +-----------------+------------------+
            |                                    |
            v (Firebase SDK - Direct)            v (HTTPS JSON - /api/*)
+-----------------------------------+  +----------------------------------+
|     Firebase Auth & Firestore     |  |    Express Server (server.ts)    |
|                                   |  |  - Security Headers & Rate Limit |
|  - Google / Email / Phone Auth    |  |  - GET  /api/health              |
|  - Real-time onSnapshot listeners |  |  - GET  /api/location/pincode/:p |
|  - Strict RBAC firestore.rules    |  |  - POST /api/ai/transcribe       |
|  - Public docs vs /private/* PII  |  |  - POST /api/ai/triage           |
+-----------------------------------+  +--------+----------------+--------+
                                                |                |
                                                v                v
                                       +--------------+  +----------------+
                                       | India Post   |  | Gemini API     |
                                       | PIN Code API |  | (@google/genai)|
                                       +--------------+  +----------------+
```

### End-to-End Complaint Lifecycle
1. **Submission (`ReportIssueModal.tsx`)**:
   - Citizen enters title/description (by typing, live Web Speech API dictation, or recording/uploading audio transcribed via `/api/ai/transcribe`).
   - Citizen selects location via 6-digit PIN code lookup (`/api/location/pincode/:pincode`) or cascading State → District → Municipality/Mandal → Ward/Village dropdowns (`LocationJurisdictionPicker.tsx`).
   - Citizen optionally attaches photo evidence (validated MIME type and size).
   - AI Triage (`/api/ai/triage`) analyzes text + photo and returns category, severity, department, safety flag, and bilingual explanation (with deterministic fallback if offline/busy).
2. **Auto-Routing & Scoring (`priorityAndSurgeEngine.ts`, `etrEngine.ts`, `escalationEngine.ts`)**:
   - Complaint is assigned a priority score (`0–100`) factoring severity, public safety risk, area surge volume, and elapsed age.
   - `assignResponsibleOfficer` matches active officers by PIN/Ward/Municipality/District and department (`L1` first, stepping up if needed).
   - `calculateDynamicETR` computes the initial ETR date, remaining hours, and factor breakdown alongside Official SLA response & resolution deadlines.
   - If severity is `Critical`, `escalationEngine` immediately triggers an automatic escalation without waiting for SLA expiry.
3. **Persistence (`src/lib/firebase.ts` & `CivicStore.tsx`)**:
   - In Live Mode (signed-in users), complaints, escalations, notifications, and audit logs sync to Cloud Firestore in real time via `onSnapshot`.
   - In Demo Sandbox Mode (guest preview without login), seeded sample records allow instant exploration of any role without touching production data.
4. **Officer Action & Escalation (`OfficerDeskView.tsx`, `EscalationDashboardView.tsx`)**:
   - Officers see complaints scoped to their jurisdiction and can **Accept**, **Assign Field Staff**, **Update Progress**, **Put On Hold** (with reason), **Mark Resolved** (with completion evidence), or **Escalate** upward.
   - Every status, workload, or hold change automatically recalculates Dynamic ETR and logs an entry in `etrHistory` and `timeline`.
   - Officers viewing another district/ward's complaint can only inspect or escalate it—altering status/resolution is disabled in both UI and Firestore rules.
5. **Citizen Transparency & Closure (`CitizenPortalView.tsx`, `ComplaintTrackingView.tsx`)**:
   - All residents in the same village/ward see the complaint under **My Area · {Ward}** and can inspect the full timeline, ETR vs. SLA status, and supervising `L1 → L2 → L3 → L4` officers.
   - Only the citizen who filed the complaint can **Request Escalation**, **Confirm Work Completed & Close** (with rating/feedback), or **Reopen** an unresolved case.

---

## 4. Role-Based Access Control (RBAC) & 4-Tier Hierarchy

| Capability | Citizen | Ward Officer (L1) | Municipal Officer (L2) | District Officer (L3) | Admin (L4) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **File New Grievance** | Yes | No | No | No | No |
| **View Same-Village / Area Complaints** | Yes | Yes (Jurisdiction) | Yes (Municipality) | Yes (District) | Yes (All) |
| **View Works Under Any Officer (Read-Only)** | Yes (`Officer Works`) | Yes | Yes | Yes | Yes |
| **Alter Status / Resolve Own-Jurisdiction Cases** | No | Own Ward/PIN | Own Municipality | Own District | All Districts |
| **View & Escalate Other-Jurisdiction Cases** | Own reports only | Yes (Read + Escalate) | Yes (Read + Escalate) | Yes (Read + Escalate) | Yes |
| **View Escalations Tracker** | Read-Only | View & Acknowledge | View & Acknowledge | View & Acknowledge | Full Control |
| **View Officer Hierarchy & Availability Directory** | Yes | Yes | Yes | Yes | Yes |
| **View Registered Citizens / Approve New Officers** | No | No | No | No | Yes |
| **Configure SLA, ETR Baselines, Admins & Live Mode** | No | No | No | No | Yes (`Governance`) |
| **Switch Roles Inside Portal** | Disabled | Disabled | Disabled | Disabled | Disabled |

### Admin & Officer Provisioning Flow
- **Bootstrap Admin**: Configured via verified email (`tejaachowdaryy@gmail.com`) in `firestore.rules` and `src/lib/firebase.ts`.
- **Adding Additional Admins**: Existing L4 Admins can promote verified emails into the `/adminUsers/{adminId}` collection directly from the **Governance** tab.
- **Officer Onboarding**: Officers submit credentials (Employee ID, Designation, Department, Tier `L1–L3`, PIN/District/Municipality/Ward) on the Login Page (`Register Officer`). Applications land in `/officerApplications/{applicationId}` as `Pending Verification` until an L4 Admin approves them, which activates their `/officers/{officerId}` profile.

---

## 5. Firestore Database Schema & PII Isolation

Defined in `firebase-blueprint.json` and enforced by `firestore.rules`:

| Collection Path | Purpose | Read Access | Write Access |
| :--- | :--- | :--- | :--- |
| `/citizens/{citizenId}` | Public operational profile (name, ward, municipality, district, PIN, language — **no PII**) | Owner, Officers, Admins | Owner (create/update), Admin |
| `/citizens/{citizenId}/private/{docId}` | Isolated citizen PII (`email`, `mobile`) | **Owner & Admin ONLY** | Owner, Admin |
| `/officers/{officerId}` | Public operational officer profile (name, employeeId, designation, department, tier, jurisdiction, active status) | Any signed-in user | Admin (and approved provisioning) |
| `/officers/{officerId}/private/{docId}` | Officer private contact details (`email`, `mobile`, `officePhone`) | Self, Verified Officers, Admins | Self, Admin |
| `/complaints/{complaintId}` | Civic grievances with triage, priority, SLA, ETR, timeline, evidence, latestUpdate | Signed-in users (public status/area visibility) | Citizens (create own / own feedback-reopen-escalation), Officers (own-jurisdiction updates or cross-jurisdiction escalation), Admins |
| `/escalations/{escalationId}` | Multi-level escalation records & officer acknowledgements | Signed-in users (read-only for citizens) | Citizens (own complaint escalation), Officers, Admins |
| `/officerApplications/{applicationId}` | Pending officer registrations awaiting L4 Admin verification | Applicant (own) & Admin | Applicant (create pending), Admin (approve/reject) |
| `/adminUsers/{adminId}` | Active L4 Portal Administrators | Signed-in (for role verification) / Admin | Admin only |
| `/systemConfig/{configId}` | SLA hours, ETR baselines, department workload & escalation rules | Any signed-in user | Admin only |
| `/auditLogs/{logId}` | Append-only governance & configuration change trail | Admin only | Admin (create only; immutable—no update/delete) |
| `/notifications/{notificationId}` | Targeted in-app notifications scoped to `recipientUid` | Recipient (`recipientUid == auth.uid`) or Admin | Authenticated triggers; recipient can mark `read: true` |

---

## 6. Core Business Logic Engines (`src/engines/`)

All core algorithms are decoupled from React UI into pure TypeScript modules and verified with unit tests in `src/engines/engines.test.ts`:

1. **`etrEngine.ts` (Dynamic Estimated Time to Resolution)**
   - Calculates estimated resolution hours using: category × severity baseline → active department queue multiplier → staff/equipment resource availability factor → status progress discount → active hold buffer → escalation priority acceleration.
   - Strictly filters out synthetic demo records (`isDemoData === true`) so historical ETR statistics are never contaminated by demo data.
   - Outputs confidence quality (`Preliminary`, `Moderate`, `Data-supported`), schedule comparison vs. Official SLA (`On track`, `At risk of delay`, `Overdue`), and human-readable factor explanations.
2. **`escalationEngine.ts` (Multi-Level Escalation & SLA Breach Engine)**
   - Automatically escalates `Critical` complaints immediately upon creation without waiting for SLA expiry.
   - Scans active complaints for SLA response breach, SLA resolution breach, or ETR-exceeds-SLA risk.
   - Deduplicates escalations so the same complaint is not double-escalated at the same level, and advances smoothly up `ward → municipal → district → state`.
3. **`priorityAndSurgeEngine.ts` (Routing, Priority, Surge, RBAC & Scope)**
   - Computes composite priority score (`0–100`) with plain-language explainability.
   - Detects localized complaint surges (e.g., multiple water/sanitation reports in the same ward within a rolling window).
   - Implements `getRolePortalAccess(role)` (single source of truth for allowed nav sections, read-only citizen inspection, and disabled role switching).
   - Implements `filterComplaintsForCitizenScope` (`MY_COMPLAINTS`, `MY_AREA`, `MY_DISTRICT`) and `resolveAreaSupervisionChain` (`L1 → L2 → L3 → L4`).
   - Implements `evaluateOfficerComplaintAuthority` (own-jurisdiction write vs. cross-jurisdiction view/escalate) and `filterLiveDataNotifications` (strips demo alerts when Live Data Only mode is enabled).
4. **`officerHierarchyEngine.ts` (Command Tree Builder)**
   - Builds the nested `District (L3) → Municipality/Mandal (L2) → Ward/Village (L1)` organizational tree from active officers and resolves any officer's exact upward reporting chain up to `State Oversight (L4)`.

---

## 7. Backend REST API Reference (`server.ts` & `api/index.ts`)

| Endpoint | Method | Rate Limited | Description |
| :--- | :--- | :---: | :--- |
| `/api/health` | `GET` | No | Returns server status, AI configuration status, audio transcription readiness, and environment info. |
| `/api/location/pincode/:pincode` | `GET` | Yes (20/min/IP) | Validates 6-digit Indian PIN code (`^[1-9][0-9]{5}$`) and queries `api.postalpincode.in` with a 3.5s timeout and sanitized response mapping. |
| `/api/ai/transcribe` | `POST` | Yes (20/min/IP) | Accepts base64 audio (`<= 8 MB`, WebM/OGG/MP3/WAV/M4A/AAC/FLAC) + language hint (`en`/`te`) and transcribes via Gemini (`gemini-3.5-transcribe` with automatic fallback to `gemini-4-hydrogen` / `gemini-3.1-flash-lite`). |
| `/api/ai/triage` | `POST` | Yes (20/min/IP) | Accepts complaint title, description, locality, language, and optional photo (`<= 4 MB`, JPEG/PNG/WebP). Returns strict JSON schema triage via Gemini (`gemini-3.1-flash-lite` / `gemini-4-hydrogen`), automatically falling back to `runDeterministicBilingualTriage` if API key is missing or rate-limited. |

---

## 8. Project Folder & File Guide

```text
/
├── server.ts                          # Express backend + Vite dev middleware + production static server
├── api/index.ts                       # Vercel serverless entry point mirroring Express API routes
├── vercel.json                        # Vercel build, API rewrites, and security headers
├── vite.config.ts                     # Vite + React + Tailwind v4 configuration
├── firestore.rules                    # Production Firebase Firestore RBAC & PII-isolation security rules
├── firebase-blueprint.json            # Formal JSON schema for all Firestore collections
├── firebase-applet-config.json        # Firebase project & database client configuration
├── security_spec.md                   # Security design notes and hardening checklist
├── .env.example                       # Environment variable template (GEMINI_API_KEY, APP_URL)
└── src/
    ├── App.tsx                        # Main application shell, header/mobile nav, role-gated routing
    ├── main.tsx                       # React root mount
    ├── index.css                      # Tailwind CSS v4 global stylesheet & print styling
    ├── types/civic.ts                 # Shared TypeScript interfaces for complaints, users, ETR, SLA, escalations
    ├── i18n/translations.ts           # Bilingual English & Telugu UI dictionary
    ├── lib/firebase.ts                # Firebase Auth, Firestore CRUD, real-time subscriptions, profile sync
    ├── context/CivicStore.tsx         # Global React Context state, auth sync, demo/live mode orchestration
    ├── data/
    │   ├── demoSeed.ts                # Seeded fictional demo officers, citizens, complaints, and escalations
    │   └── jurisdictionDirectory.ts   # Built-in PIN code & District/Municipality/Ward fallback directory
    ├── engines/
    │   ├── etrEngine.ts               # Dynamic ETR calculation & SLA schedule comparison
    │   ├── escalationEngine.ts        # Critical auto-escalation & SLA breach detection
    │   ├── priorityAndSurgeEngine.ts  # Priority scoring, surge detection, RBAC matrix, area scoping
    │   ├── officerHierarchyEngine.ts  # 4-tier L1 -> L2 -> L3 -> L4 org tree & reporting chain
    │   └── engines.test.ts            # 17 unit tests covering all engines & security helpers
    ├── utils/
    │   ├── phoneAuth.ts               # Zero-billing Indian phone normalization, auth email mapping, masking
    │   ├── exportAndSecurity.ts       # CSV formula neutralization, upload validation, URL sanitization
    │   └── voiceAccessibility.ts      # Web Speech API transcript merging & audio format normalization
    └── components/
        ├── LoginPage.tsx              # Government SSO login, citizen/officer registration, 4-tier overview, demo sandbox
        ├── CitizenPortalView.tsx      # Area-visibility dashboard (My Area / My Complaints / District) + L1-L4 supervision strip
        ├── OfficerDeskView.tsx        # Officer operational queue & citizen read-only "Officer Works" transparency view
        ├── EscalationDashboardView.tsx# Live escalation metrics, breakdowns, and acknowledgement log
        ├── IdentityDirectoryView.tsx  # Officer Directory, Hierarchy wrapper, Admin Citizen list & Officer Approval queue
        ├── OfficerHierarchyView.tsx   # Interactive 4-tier hierarchy explorer & officer command chain inspector
        ├── ComplaintTrackingView.tsx  # Full complaint detail, ETR vs SLA, evidence, timeline, print receipt, owner actions
        ├── ReportIssueModal.tsx       # Bilingual grievance filing modal with voice, photo, PIN routing & AI triage
        ├── LocationJurisdictionPicker.tsx # 6-digit PIN auto-fill + cascading District/Municipality/Ward selector
        ├── VoiceAudioInput.tsx        # Audio recorder & file upload for server-side Gemini transcription
        ├── VoiceDictateFieldButton.tsx# Inline Web Speech API microphone button for text fields
        ├── AdminConfigView.tsx        # L4 Governance: SLA/ETR config, Live Data toggle, Admin management, Audit Logs
        ├── AuthAccountModal.tsx       # Active session identity viewer (locked role, sign out, return to login)
        ├── EvidenceImage.tsx          # Safe evidence image renderer with fallback handling
        └── ErrorBoundary.tsx          # Top-level React error recovery boundary
```

---

## 9. Security Architecture & Production Safeguards

1. **Server-Side Secret Isolation**: `GEMINI_API_KEY` is read exclusively in `server.ts` (`process.env.GEMINI_API_KEY`) and never exposed to the browser bundle.
2. **Firestore Security Rules (`firestore.rules`)**:
   - Strict document ID validation (`^[a-zA-Z0-9_\-]+$`), payload size limits, and immutable ownership fields.
   - Private contact PII (`/citizens/*/private/*`, `/officers/*/private/*`) is completely separated from public operational records.
   - Audit logs (`/auditLogs/*`) are append-only (no client update or delete allowed).
   - Validated via `@firebase/eslint-plugin-security-rules`.
3. **API Hardening (`server.ts`)**:
   - Sliding-window IP rate limiting (`20 requests / minute`) on `/api/ai/*` and `/api/location/*`.
   - Strict MIME type & binary payload size caps (`4 MB` images, `8 MB` audio).
   - HTTP security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `x-powered-by` disabled).
4. **Client Export & Data Safety (`exportAndSecurity.ts`)**:
   - Neutralizes spreadsheet formula injection (`=`, `+`, `-`, `@`) before CSV export.
   - Validates file uploads and sanitizes URLs before rendering or persisting.

---

## 10. Step-by-Step Implementation & Deployment Guide

### Prerequisites
- **Node.js** `v20+` (includes native `node:test`) and **npm**
- A **Firebase Project** with **Authentication** (Email/Password + Google enabled) and **Cloud Firestore** enabled
- A **Google Gemini API Key** (optional—deterministic rule-based triage fallback works even without it, though voice transcription requires it)

### Step 1: Install Dependencies
```bash
npm install
```

### Step 2: Configure Environment Variables
Copy `.env.example` to `.env` and fill in your secrets:
```bash
cp .env.example .env
```
```env
GEMINI_API_KEY="your-gemini-api-key-here"
APP_URL="http://localhost:3000"
```

### Step 3: Configure Firebase
1. Update `firebase-applet-config.json` with your Firebase web app config (`apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`, `firestoreDatabaseId`).
2. In Firebase Console → **Authentication → Sign-in method**, enable:
   - **Email/Password** (used for both Email Login and Zero-Billing Mobile Number Login)
   - **Google** (used for one-click Citizen/Admin SSO)
3. Update the bootstrap administrator email in `firestore.rules` (`isBootstrapAdmin()`) and `src/lib/firebase.ts` (`BOOTSTRAP_ADMIN_EMAILS`) if deploying for a new organization.
4. Lint and deploy Firestore Security Rules:
   ```bash
   npx eslint firestore.rules
   firebase deploy --only firestore:rules
   ```

### Step 4: Run Locally in Development Mode
```bash
npm run dev
```
This runs `tsx server.ts`, mounting Express API routes alongside Vite middleware on **`http://localhost:3000`**.

### Step 5: Verify Build, TypeScript Types, and Unit Tests
```bash
# Run all 17 pure-logic unit tests
npx tsx --test src/engines/engines.test.ts

# Type-check entire codebase
npm run lint

# Build production frontend bundle into dist/
npm run build
```

### Step 6: Production Deployment
- **Option A — Node.js / Docker / Google Cloud Run**:
  1. Build frontend: `npm run build`
  2. Set `NODE_ENV=production`, `PORT=3000`, `GEMINI_API_KEY`, and `APP_URL`.
  3. Start server: `npm start` (runs `node server.ts`, serving `/api/*` and the compiled `dist/` SPA).
- **Option B — Vercel**:
  1. Connect the repository to Vercel (uses `vercel.json` automatically).
  2. Add `GEMINI_API_KEY` in Vercel Project Environment Variables.
  3. Add your production domain to Firebase Console → **Authentication → Settings → Authorized domains**.

---

## 11. Unit Test Suite Coverage (`src/engines/engines.test.ts`)

All **17 automated tests** validate critical business logic without requiring a browser:
1. Dynamic ETR recalculation on workload, status, resources, and hold changes
2. Exclusion of synthetic demo records from real historical ETR statistics
3. Immediate Critical escalation & deduplication
4. SLA response breach escalation & hierarchy advancement
5. Unauthorized role blocking on private citizen/officer contact details
6. Department routing, priority scoring, surge detection & escalation metrics
7. CSV formula neutralization, upload validation & URL sanitization
8. Audio-to-text MIME normalization, size caps & title derivation
9. Voice-to-type transcript merging
10. PIN code directory, India Post parser, cascading dropdowns & authority routing
11. Zero-billing Indian phone normalization, auth email mapping & masking
12. Officer Desk jurisdiction scoping (Ward, Municipal, District)
13. 4-tier Officer Hierarchy tree & reporting chain resolution
14. Own-jurisdiction write vs. cross-jurisdiction read/escalate authority rules
15. Live Data Only filtering of demo alerts & demo audit logs
16. Strict role portal access & disabled role switching
17. Same-village / area visibility for all local residents & `L1 → L2 → L3 → L4` supervision chain
