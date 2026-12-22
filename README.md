# CivicPulse — Integrated Public Grievance, ETR & Escalation Portal

**CivicPulse** is a full-stack municipal and rural civic grievance redressal platform built for transparent citizen reporting, automatic PIN-code and jurisdiction routing, dynamic Estimated Time to Resolution (ETR) tracking, and strict 4-tier officer escalation.

Designed to replace scattered social-media complaints with structured public accountability, CivicPulse connects citizens, local field officers, municipal commissioners, district officials, and state administrators in one bilingual (**English & Telugu**) portal..

---

## Key Features

### Citizen Portal
- **Fast Bilingual Filing:** Submit grievances with photo evidence, category selection, and **English / Telugu voice-to-text dictation**.
- **Automatic PIN-Code Routing:** Looks up Indian Postal PIN codes (`/api/location/pincode/:pincode`) and routes every complaint directly to the responsible local department officer.
- **Community Area Visibility:** Residents can track their own complaints as well as public works across their ward/village (`My Area`) and district, reducing duplicate reports.
- **Transparent Tracking:** View live status timelines, responsible officers across the `L1 → L2 → L3 → L4` supervision chain, and **Estimated Time to Resolution (ETR)** tracked separately from **Official Citizen Charter SLA deadlines**.
- **Read-Only Directory & Escalation Visibility:** Citizens can inspect available officers, view works under any officer, and monitor active escalations without role switching.

### 4-Tier Officer Command Hierarchy & Jurisdiction Control
| Tier | Role | Jurisdiction Scope | Core Authority |
| :--- | :--- | :--- | :--- |
| **L1** | Ward / Village Field Officer | Assigned PIN Code, Ward/Village & Department | Accept grievances, assign field staff, inspect on-site, mark Resolved / On Hold |
| **L2** | Municipal Commissioner / Mandal Officer | Entire Municipality or Mandal | Oversee constituent wards, approve crew dispatch, acknowledge L1 SLA breaches |
| **L3** | District Grievance Officer (Collectorate) | Entire District | Cross-municipal coordination, surge response, acknowledge L2 escalations |
| **L4** | State Oversight & Portal Administrator | All Districts | Configure ETR baselines & SLA rules, verify officer registrations, manage live/demo mode & audit logs |

- **Strict Jurisdiction Enforcement:** Officers can only modify, assign, place on hold, or resolve complaints within their own jurisdiction. Complaints outside their area are strictly view-and-escalate only.
- **Locked Session Roles:** Authenticated Citizens, Officers, and Administrators operate within their verified role with no client-side role switching.

### Smart Engines & Governance
- **Multimodal Complaint Triage (`/api/ai/triage`):** Analyzes complaint text (English/Telugu) and optional photos to classify category, severity (`Low`–`Critical`), department, public health/safety risks, and suggested field actions, with an automatic deterministic bilingual fallback.
- **Bilingual Voice Transcription (`/api/ai/transcribe`):** Converts recorded or uploaded English/Telugu citizen audio into clean text.
- **Dynamic ETR & Surge Engine:** Pure TypeScript rules computing workload-adjusted ETR, detecting area complaint surges, and triggering automatic escalations when SLA/ETR thresholds are breached.
- **Live Real-Time Mode vs. Demo Sandbox:** Administrators can enable **Live Real-Time Data Only** to turn off all seeded demo citizens, officers, complaints, escalations, alerts, audit logs, and login sandbox shortcuts across the entire portal.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons, Motion |
| **Backend & API Proxy** | Node.js, Express (`server.ts` for local/server deployment, `api/index.ts` for Vercel Serverless Functions) |
| **Authentication & Database** | Firebase Authentication (Email/Mobile & Google Sign-In), Cloud Firestore with RBAC `firestore.rules` |
| **AI & Speech Services** | `@google/genai` (server-side only, rate-limited) with rule-based bilingual fallback |
| **Location Services** | India Post PIN Code API proxy (`/api/location/pincode/:pincode`) with local fallback dataset |
| **Testing & Validation** | Node built-in test runner (`node:test` via `tsx`), TypeScript (`tsc --noEmit`), ESLint (`@firebase/eslint-plugin-security-rules`) |

---

## Project Structure

```text
├── api/
│   └── index.ts                      # Vercel serverless API entry point
├── public/                           # Static assets
├── src/
│   ├── components/                   # Portal views & modals
│   │   ├── LoginPage.tsx             # Government SSO login & registration
│   │   ├── CitizenPortalView.tsx     # Citizen area dashboard & supervision chain
│   │   ├── OfficerDeskView.tsx       # Jurisdiction-scoped officer workbench
│   │   ├── EscalationDashboardView.tsx
│   │   ├── IdentityDirectoryView.tsx # Officer directory, citizen list & verification
│   │   ├── OfficerHierarchyView.tsx  # 4-tier L1–L4 command ladder
│   │   ├── AdminConfigView.tsx       # SLA/ETR config, roster, live mode & audit log
│   │   ├── ComplaintTrackingView.tsx # Detailed timeline, ETR vs SLA & escalation
│   │   └── ReportIssueModal.tsx      # Bilingual voice + photo complaint filing
│   ├── context/
│   │   └── CivicStore.tsx            # Global state & real-time Firestore subscriptions
│   ├── engines/                      # Pure TypeScript domain logic + unit tests
│   │   ├── etrEngine.ts              # Dynamic ETR calculation
│   │   ├── escalationEngine.ts       # 4-tier SLA/ETR escalation logic
│   │   ├── officerHierarchyEngine.ts # PIN routing & jurisdiction permissions
│   │   ├── priorityAndSurgeEngine.ts # Priority scoring, surges & live-mode filters
│   │   └── engines.test.ts           # Unit test suite (18 tests)
│   ├── lib/
│   │   └── firebase.ts               # Firebase Auth & Firestore helpers
│   ├── data/                         # Seeded demo data & location catalogs
│   ├── i18n/                         # English & Telugu translations
│   └── types/                        # Shared TypeScript interfaces
├── firestore.rules                   # Firestore security & RBAC rules
├── firebase-blueprint.json           # Firestore schema blueprint
├── server.ts                         # Express server (dev & production)
├── vercel.json                       # Vercel build, rewrites & security headers
├── PROJECT_DOCUMENTATION.md          # Extended architecture & implementation guide
└── security_spec.md                  # Security & access-control specification
```

---

## Getting Started (Local Development)

### Prerequisites
- **Node.js 20+** and **npm**
- A **Firebase project** with Authentication (Email/Password & Google) and Cloud Firestore enabled
- *(Optional)* A **Gemini API key** for AI-assisted multimodal triage and server-side audio transcription (the portal falls back to deterministic bilingual rules if omitted)

### 1. Clone & Install Dependencies
```bash
git clone <your-github-repo-url>
cd <your-repo-folder>
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` and set your keys:
```bash
cp .env.example .env
```

```env
GEMINI_API_KEY="your_api_key_here"
APP_URL="http://localhost:3000"
```

> **Security Note:** Never commit `.env` or hardcode secret keys in frontend files. All AI calls are proxied strictly through server-side `/api/*` endpoints.

### 3. Run Locally
```bash
npm run dev
```
The full-stack server (Express API + Vite dev middleware) runs at **`http://localhost:3000`**.

---

## Scripts & Verification

```bash
# Type-check TypeScript
npm run lint

# Build production frontend bundle (outputs to dist/)
npm run build

# Run pure domain engine unit tests
npx tsx --test src/engines/engines.test.ts

# Lint Firestore security rules
npx eslint firestore.rules
```

---

## Deploying to Vercel

This repository includes `vercel.json` and `api/index.ts` preconfigured for Vercel:

1. Push this repository to GitHub and import it in the **Vercel Dashboard**.
2. Add `GEMINI_API_KEY` under **Project Settings → Environment Variables**.
3. Deploy — Vercel automatically builds `dist/` via `npm run build` and routes `/api/*` requests to `api/index.ts`.
4. In **Firebase Console → Authentication → Settings → Authorized domains**, add your `*.vercel.app` domain so Google Sign-In works in production.

---

## Additional Documentation

- [`PROJECT_DOCUMENTATION.md`](./PROJECT_DOCUMENTATION.md) — Detailed technical overview, Firestore schema, and architecture guide.
- [`security_spec.md`](./security_spec.md) — Role-based access control and data isolation specification.
