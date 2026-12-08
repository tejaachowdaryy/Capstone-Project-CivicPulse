import type {
  AuditLogEntry,
  Complaint,
  ReadinessChecklistItem,
} from '../types/civic';

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB

export interface ImageValidationResult {
  valid: boolean;
  error?: string;
}

export function validateEvidenceImageFile(file: {
  type: string;
  size: number;
}): ImageValidationResult {
  if (!ALLOWED_IMAGE_MIMES.has(file.type)) {
    return {
      valid: false,
      error: 'Only JPEG, PNG, or WebP evidence photographs are permitted.',
    };
  }
  if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
    return {
      valid: false,
      error: 'Evidence photograph must be smaller than 2 MB.',
    };
  }
  return { valid: true };
}

/**
 * Prevents storing large base64 data URIs inside Firestore documents (1 MB doc limit)
 * and blocks unsafe javascript:/vbscript: URLs.
 */
export function sanitizePhotoUrlsForFirestore(urls: string[]): string[] {
  return urls
    .filter((u) => {
      if (typeof u !== 'string') return false;
      const trimmed = u.trim();
      if (!trimmed || trimmed.length > 512) return false;
      if (trimmed.startsWith('data:')) return false;
      if (trimmed.startsWith('/src/assets/') || trimmed.startsWith('https://')) return true;
      return false;
    })
    .slice(0, 6);
}

/**
 * Neutralizes CSV spreadsheet formula injection (=, +, -, @, tab, CR) and quotes safely.
 */
export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  const escaped = safe.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function buildComplaintsCsv(complaints: Complaint[]): string {
  const headers = [
    'Complaint ID',
    'Submitted At',
    'Citizen Name',
    'Citizen ID',
    'Category',
    'Severity',
    'Priority Score',
    'Department',
    'Ward',
    'Municipality',
    'District',
    'Assigned Officer',
    'Designation',
    'Field Staff',
    'Status',
    'Escalation Level',
    'ETR Date (Illustrative)',
    'ETR Remaining (Hours)',
    'ETR Quality',
    'Official SLA Deadline',
    'Delay Status',
    'Record Origin',
  ];

  const rows = complaints.map((c) => [
    c.complaintId,
    c.submittedAt,
    c.citizenName,
    c.citizenId,
    c.category,
    c.severity,
    c.priorityScore,
    c.department,
    c.ward,
    c.municipality,
    c.district,
    c.assignedOfficerName ?? 'Unassigned',
    c.assignedOfficerDesignation ?? '',
    c.fieldStaffName ?? '',
    c.status,
    c.escalationLevel,
    c.etrDate,
    c.etrHoursRemaining,
    c.etrQuality,
    c.slaResolutionDeadline,
    c.delayStatus,
    c.isDemoData ? 'DEMO DATA' : 'GENUINE RECORD',
  ]);

  return [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
}

export function buildAuditLogsCsv(logs: AuditLogEntry[]): string {
  const headers = [
    'Log ID',
    'Timestamp',
    'Actor Name',
    'Actor Role',
    'Section',
    'Summary',
    'Previous Value',
    'New Value',
  ];
  const rows = logs.map((l) => [
    l.logId,
    l.timestamp,
    l.actorName,
    l.actorRole,
    l.section,
    l.summary,
    l.previousValue ?? '',
    l.newValue ?? '',
  ]);
  return [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export const DEFAULT_READINESS_CHECKLIST: ReadinessChecklistItem[] = [
  {
    id: 'chk-auth-domains',
    category: 'Authentication & RBAC',
    title: 'Verify Firebase Auth authorized domains & Google OAuth consent screen',
    detail: 'Confirm production domain is allowlisted in Firebase Console and Google OAuth consent screen is verified.',
    completed: false,
  },
  {
    id: 'chk-admin-allowlist',
    category: 'Authentication & RBAC',
    title: 'Provision verified Administrator allowlist (/admins/{uid})',
    detail: 'Confirm authorized municipal administrators are registered with verified Google identities.',
    completed: true,
    verifiedBy: 'System Bootstrap',
    verifiedAt: '2026-12-07T06:00:00.000Z',
  },
  {
    id: 'chk-officer-roster',
    category: 'Authentication & RBAC',
    title: 'Onboard real Ward, Municipal, and District Officer UIDs',
    detail: 'Replace fictional DEMO DATA officers with verified government employee records and deactivate vacant seats.',
    completed: false,
  },
  {
    id: 'chk-pii-isolation',
    category: 'Database & Security Rules',
    title: 'Audit PII split-collection rules (/citizens/*/private & /officers/*/private)',
    detail: 'Confirm unauthorized citizens cannot read private contact numbers or emails of other users or officers.',
    completed: true,
    verifiedBy: 'ESLint Security Rules Audit',
    verifiedAt: '2026-12-07T06:00:00.000Z',
  },
  {
    id: 'chk-rules-hardening',
    category: 'Database & Security Rules',
    title: 'Review & harden deployed firestore.rules before public launch',
    detail: 'Validate update field allowlists, immutable audit log enforcement, and strict schema bounds in Firebase Console.',
    completed: false,
  },
  {
    id: 'chk-demo-purge',
    category: 'Database & Security Rules',
    title: 'Ensure synthetic demo records remain excluded from historical ETR metrics',
    detail: 'Confirm only genuine (non-demo) closed records contribute to Data-supported ETR averages.',
    completed: true,
    verifiedBy: 'Automated Engine Test Suite',
    verifiedAt: '2026-12-07T06:00:00.000Z',
  },
  {
    id: 'chk-official-sla',
    category: 'SLA, ETR & Escalation',
    title: 'Replace illustrative demo baselines with official Citizen Charter SLA G.O.',
    detail: 'Update category/severity ETR baselines and official SLA hours to match notified municipal service commitments.',
    completed: false,
  },
  {
    id: 'chk-escalation-routing',
    category: 'SLA, ETR & Escalation',
    title: 'Confirm critical hazard immediate escalation & receiving officer coverage',
    detail: 'Verify every municipality and district has an active Municipal Commissioner and District Grievance Officer.',
    completed: true,
    verifiedBy: 'Automated Engine Test Suite',
    verifiedAt: '2026-12-07T06:00:00.000Z',
  },
  {
    id: 'chk-bilingual-review',
    category: 'Accessibility & Bilingual',
    title: 'Verify Telugu (తెలుగు) & English official terminology review',
    detail: 'Confirm citizen tracking screens, ETR disclaimers, and status labels are accurate in both languages.',
    completed: false,
  },
  {
    id: 'chk-wcag-mobile',
    category: 'Accessibility & Bilingual',
    title: 'Verify WCAG AA contrast, keyboard navigation, and 390px mobile ergonomics',
    detail: 'Confirm text scaling (A-/A/A+), skip-to-content link, and 44px+ mobile touch targets across views.',
    completed: true,
    verifiedBy: 'Accessibility Baseline',
    verifiedAt: '2026-12-07T06:00:00.000Z',
  },
];

export interface FirestoreCollectionSchemaSummary {
  path: string;
  purpose: string;
  accessPolicy: string;
  piiIsolated: boolean;
}

export const FIRESTORE_SCHEMA_INVENTORY: FirestoreCollectionSchemaSummary[] = [
  {
    path: '/citizens/{citizenId}',
    purpose: 'Managed citizen identity & jurisdiction',
    accessPolicy: 'Owner or verified Officer/Admin; bounded fields',
    piiIsolated: true,
  },
  {
    path: '/citizens/{citizenId}/private/{docId}',
    purpose: 'Private citizen email & mobile contact',
    accessPolicy: 'Strictly owner or Admin only (list denied)',
    piiIsolated: true,
  },
  {
    path: '/officers/{officerId}',
    purpose: 'Active government officer directory & designations',
    accessPolicy: 'Signed-in read (active); Admin-only writes',
    piiIsolated: true,
  },
  {
    path: '/officers/{officerId}/private/{docId}',
    purpose: 'Private officer mobile & office telephone',
    accessPolicy: 'Verified Officers & Admin only (list denied)',
    piiIsolated: true,
  },
  {
    path: '/complaints/{complaintId}',
    purpose: 'Grievance records, dynamic ETR, SLA & timeline',
    accessPolicy: 'Owner or verified Officer; action-scoped updates',
    piiIsolated: false,
  },
  {
    path: '/escalations/{escalationId}',
    purpose: 'Multi-level hierarchy & senior acknowledgement records',
    accessPolicy: 'Owner or Officer read; Officer/Admin ack updates',
    piiIsolated: false,
  },
  {
    path: '/systemConfig/{configId}',
    purpose: 'ETR baselines, SLA hours, capacities & checklists',
    accessPolicy: 'Signed-in get; Admin-only create/update (no delete)',
    piiIsolated: false,
  },
  {
    path: '/auditLogs/{logId}',
    purpose: 'Immutable governance & policy change trail',
    accessPolicy: 'Admin-only read & create; update/delete forbidden',
    piiIsolated: false,
  },
  {
    path: '/notifications/{notificationId}',
    purpose: 'Targeted in-app citizen & escalation alerts',
    accessPolicy: 'Scoped to recipientUid; owner may mark read only',
    piiIsolated: false,
  },
];
