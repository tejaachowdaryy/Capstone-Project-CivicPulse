import type {
  AppNotification,
  AuditLogEntry,
  AuthorityRoutingMatch,
  CitizenProfile,
  Complaint,
  ComplaintCategory,
  Department,
  EscalationRecord,
  OfficerProfile,
  Severity,
  SurgeAlert,
  ViewerRole,
} from '../types/civic';

export function routeDepartmentForCategory(category: ComplaintCategory): Department {
  switch (category) {
    case 'Road':
      return 'Roads & Buildings';
    case 'Water':
      return 'Water Supply';
    case 'Sanitation':
      return 'Sanitation';
    case 'Waste':
      return 'Solid Waste Management';
  }
}

function norm(val?: string): string {
  return (val || '').trim().toLowerCase();
}

export function routeAuthorityByLocation(params: {
  department: Department;
  pincode?: string;
  district?: string;
  municipality: string;
  ward: string;
  officers: OfficerProfile[];
}): AuthorityRoutingMatch {
  const active = params.officers.filter((o) => o.active);
  const pin = norm(params.pincode);
  const dist = norm(params.district);
  const muni = norm(params.municipality);
  const ward = norm(params.ward);

  const findEscalationChain = () => {
    const wardOff =
      active.find(
        (o) =>
          o.adminLevel === 'ward' &&
          ((pin && norm(o.pincode) === pin) ||
            (norm(o.municipality) === muni && norm(o.ward) === ward))
      ) ?? null;
    const muniOff =
      active.find(
        (o) =>
          o.adminLevel === 'municipal' &&
          (norm(o.municipality) === muni || (dist && norm(o.district) === dist))
      ) ?? null;
    const distOff =
      active.find((o) => o.adminLevel === 'district' && (!dist || norm(o.district) === dist)) ??
      active.find((o) => o.adminLevel === 'district') ??
      null;
    return { ward: wardOff, municipal: muniOff, district: distOff };
  };

  const escalationChain = findEscalationChain();

  // 1. Exact PIN + Ward/Village + Department
  if (pin) {
    const exactPinWardDept = active.find(
      (o) =>
        o.department === params.department &&
        norm(o.pincode) === pin &&
        (norm(o.ward) === ward || !o.ward)
    );
    if (exactPinWardDept) {
      return {
        officer: exactPinWardDept,
        matchScope: 'Exact PIN & Ward/Village Match',
        department: params.department,
        escalationChain,
      };
    }
  }

  // 2. Exact Ward/Village + Municipality + Department
  const wardDept = active.find(
    (o) =>
      o.department === params.department &&
      norm(o.municipality) === muni &&
      norm(o.ward) === ward &&
      o.adminLevel === 'ward'
  );
  if (wardDept) {
    return {
      officer: wardDept,
      matchScope: 'Exact Ward/Village & Department Match',
      department: params.department,
      escalationChain,
    };
  }

  // 3. Exact PIN Code Match (any department or general ward officer at that PIN)
  if (pin) {
    const pinDept = active.find(
      (o) => o.department === params.department && norm(o.pincode) === pin
    );
    if (pinDept) {
      return {
        officer: pinDept,
        matchScope: 'PIN Code Jurisdiction Match',
        department: params.department,
        escalationChain,
      };
    }
    const pinGeneral = active.find((o) => norm(o.pincode) === pin);
    if (pinGeneral) {
      return {
        officer: pinGeneral,
        matchScope: 'PIN Code Jurisdiction Match',
        department: params.department,
        escalationChain,
      };
    }
  }

  // 4. Same Mandal / Municipality + Department (or Mandal General Authority)
  const muniDept = active.find(
    (o) => o.department === params.department && norm(o.municipality) === muni
  );
  if (muniDept) {
    return {
      officer: muniDept,
      matchScope: 'Mandal / Municipal Authority Match',
      department: params.department,
      escalationChain,
    };
  }
  const muniGeneral = active.find(
    (o) => norm(o.municipality) === muni && (o.adminLevel === 'ward' || o.adminLevel === 'municipal')
  );
  if (muniGeneral) {
    return {
      officer: muniGeneral,
      matchScope: 'Mandal / Municipal Authority Match',
      department: params.department,
      escalationChain,
    };
  }

  // 5. Same District + Department or District Grievance Officer
  if (dist) {
    const distDept = active.find(
      (o) => o.department === params.department && norm(o.district) === dist
    );
    if (distDept) {
      return {
        officer: distDept,
        matchScope: 'District Authority Match',
        department: params.department,
        escalationChain,
      };
    }
    const distOfficer = active.find(
      (o) => norm(o.district) === dist && o.adminLevel === 'district'
    );
    if (distOfficer) {
      return {
        officer: distOfficer,
        matchScope: 'District Authority Match',
        department: params.department,
        escalationChain,
      };
    }
  }

  // 6. Department Queue Fallback
  const deptAny = active.find((o) => o.department === params.department) ?? null;
  return {
    officer: deptAny,
    matchScope: deptAny ? 'Department Queue Fallback' : 'Unassigned — Admin Queue',
    department: params.department,
    escalationChain,
  };
}

export function autoAssignInitialOfficer(
  department: Department,
  ward: string,
  municipality: string,
  officers: OfficerProfile[],
  pincode?: string,
  district?: string
): OfficerProfile | null {
  return routeAuthorityByLocation({
    department,
    pincode,
    district,
    municipality,
    ward,
    officers,
  }).officer;
}

export type OfficerQueueScope = 'MY_JURISDICTION' | 'ASSIGNED_TO_ME' | 'ALL_DISTRICTS';

/**
 * Determines whether a complaint belongs to an officer's assigned administrative area
 * (exact assignment, PIN code, Ward/Village, Mandal/Municipality, or District).
 */
export function isComplaintInOfficerJurisdiction(
  complaint: Complaint,
  officer: OfficerProfile
): boolean {
  if (complaint.assignedOfficerId && complaint.assignedOfficerId === officer.officerId) {
    return true;
  }

  if (officer.adminLevel === 'state') {
    return true;
  }

  const cDist = norm(complaint.district);
  const oDist = norm(officer.district);
  const cMuni = norm(complaint.municipality);
  const oMuni = norm(officer.municipality);
  const cWard = norm(complaint.ward);
  const oWard = norm(officer.ward);
  const cPin = norm(complaint.pincode);
  const oPin = norm(officer.pincode);

  if (officer.adminLevel === 'district') {
    return Boolean(oDist) && cDist === oDist;
  }

  if (officer.adminLevel === 'municipal') {
    if (oPin && cPin && cPin === oPin) return true;
    return Boolean(oMuni) && cMuni === oMuni;
  }

  // Ward / Village level officer
  if (oPin && cPin && cPin === oPin) {
    if (!oWard || cWard === oWard) return true;
  }
  if (oMuni && cMuni === oMuni) {
    if (!oWard || cWard === oWard) return true;
  }

  return false;
}

export function filterComplaintsByOfficerScope(
  complaints: Complaint[],
  officer: OfficerProfile,
  scope: OfficerQueueScope
): Complaint[] {
  if (scope === 'ALL_DISTRICTS') {
    return complaints;
  }
  if (scope === 'ASSIGNED_TO_ME') {
    return complaints.filter((c) => c.assignedOfficerId === officer.officerId);
  }
  return complaints.filter((c) => isComplaintInOfficerJurisdiction(c, officer));
}

export function describeOfficerJurisdiction(officer: OfficerProfile): string {
  const pinTag = officer.pincode ? `PIN ${officer.pincode} · ` : '';
  if (officer.adminLevel === 'state') {
    return 'Statewide Oversight (All Districts)';
  }
  if (officer.adminLevel === 'district') {
    return `${pinTag}${officer.district} (All Mandals & Wards)`;
  }
  if (officer.adminLevel === 'municipal') {
    return `${pinTag}${officer.municipality}, ${officer.district}`;
  }
  return `${pinTag}${officer.ward ? `${officer.ward}, ` : ''}${officer.municipality}, ${officer.district}`;
}

export function computePriorityScore(params: {
  severity: Severity;
  publicHealthSafetyRisk: boolean;
  isEscalated: boolean;
  wardActiveSameCategoryCount: number;
  isOverdue: boolean;
}): { score: number; explanation: string } {
  const baseBySeverity: Record<Severity, number> = {
    Low: 28,
    Medium: 52,
    High: 74,
    Critical: 90,
  };

  let score = baseBySeverity[params.severity];
  const reasons: string[] = [`${params.severity} severity baseline`];

  if (params.publicHealthSafetyRisk) {
    score += 8;
    reasons.push('public health/safety hazard (+8)');
  }
  if (params.isEscalated) {
    score += 6;
    reasons.push('active escalation (+6)');
  }
  if (params.wardActiveSameCategoryCount >= 2) {
    score += 5;
    reasons.push('ward cluster surge (+5)');
  }
  if (params.isOverdue) {
    score += 6;
    reasons.push('SLA overdue (+6)');
  }

  const bounded = Math.min(100, Math.max(10, score));
  return {
    score: bounded,
    explanation: `Public-safe risk ranking (${bounded}/100) derived from ${reasons.join(', ')}.`,
  };
}

/**
 * Early Warning Surge Detection: identifies wards/municipalities with concentrated active reports.
 */
export function detectEarlyWarningSurges(complaints: Complaint[]): SurgeAlert[] {
  const active = complaints.filter((c) => c.status !== 'Resolved' && c.status !== 'Closed');
  const groups = new Map<string, Complaint[]>();

  for (const c of active) {
    const key = `${c.municipality}::${c.ward}::${c.category}`;
    const list = groups.get(key) ?? [];
    list.push(c);
    groups.set(key, list);
  }

  const alerts: SurgeAlert[] = [];
  for (const [key, items] of groups.entries()) {
    const highOrCritical = items.filter(
      (i) => i.severity === 'High' || i.severity === 'Critical'
    ).length;

    if (items.length >= 2 || (highOrCritical >= 1 && items.some((i) => i.publicHealthSafetyRisk))) {
      const sample = items[0];
      const riskLevel = items.length >= 3 || highOrCritical >= 2 ? 'High Surge' : 'Elevated';
      alerts.push({
        id: `SURGE-${key.replace(/[^a-zA-Z0-9]/g, '-')}`,
        ward: sample.ward,
        municipality: sample.municipality,
        category: sample.category,
        department: sample.department,
        activeCount: items.length,
        highOrCriticalCount: highOrCritical,
        riskLevel,
        summary: `${items.length} active ${sample.category.toLowerCase()} ${
          items.length === 1 ? 'report' : 'reports'
        } in ${sample.ward}, ${sample.municipality} (${highOrCritical} high/critical).`,
      });
    }
  }

  return alerts.sort((a, b) => b.activeCount - a.activeCount || b.highOrCriticalCount - a.highOrCriticalCount);
}

/**
 * Strict RBAC PII visibility guards.
 * Ensures unauthorized roles never view private citizen or officer contact details.
 */
export function canViewOfficerPrivateContact(
  viewerRole: ViewerRole,
  viewerOfficerId: string | null,
  targetOfficerId: string
): boolean {
  if (viewerRole === 'admin' || viewerRole === 'district_officer' || viewerRole === 'municipal_officer') {
    return true;
  }
  if (viewerRole === 'ward_officer' && viewerOfficerId === targetOfficerId) {
    return true;
  }
  return false;
}

export function canViewCitizenPrivateContact(
  viewerRole: ViewerRole,
  viewerCitizenId: string | null,
  targetCitizenId: string
): boolean {
  if (viewerRole === 'admin') {
    return true;
  }
  if (viewerRole === 'citizen' && viewerCitizenId === targetCitizenId) {
    return true;
  }
  return false;
}

export function getRedactedOfficerContact(
  officer: OfficerProfile,
  viewerRole: ViewerRole,
  viewerOfficerId: string | null
): { email: string; mobile: string; officePhone: string; isRedacted: boolean } {
  if (canViewOfficerPrivateContact(viewerRole, viewerOfficerId, officer.officerId)) {
    return { ...officer.privateContact, isRedacted: false };
  }
  return {
    email: 'Restricted — Authorized Personnel Only',
    mobile: 'Restricted — Authorized Personnel Only',
    officePhone: 'Restricted — Authorized Personnel Only',
    isRedacted: true,
  };
}

export function getRedactedCitizenContact(
  citizen: CitizenProfile,
  viewerRole: ViewerRole,
  viewerCitizenId: string | null
): { email: string; mobile: string; isRedacted: boolean } {
  if (canViewCitizenPrivateContact(viewerRole, viewerCitizenId, citizen.citizenId)) {
    return {
      email: citizen.email,
      mobile: citizen.mobile || 'Not provided (optional in demo mode)',
      isRedacted: false,
    };
  }
  return {
    email: 'Protected — Citizen & Admin Only',
    mobile: 'Protected — Citizen & Admin Only',
    isRedacted: true,
  };
}

export interface OfficerComplaintPermissions {
  isSameJurisdiction: boolean;
  canView: boolean;
  canMutateStatus: boolean;
  canEscalate: boolean;
  restrictionReason: string | null;
}

/**
 * Enforces jurisdiction-level write permissions for officers:
 * - Administrators can alter any complaint.
 * - Officers can ONLY alter (accept, assign, start work, log inspection, place On Hold, mark Resolved)
 *   complaints belonging to their own jurisdiction.
 * - For complaints in another district or other jurisdiction, officers can VIEW and ESCALATE only.
 */
export function getOfficerComplaintPermissions(
  complaint: Complaint,
  officer: OfficerProfile,
  viewerRole: ViewerRole
): OfficerComplaintPermissions {
  if (viewerRole === 'admin') {
    return {
      isSameJurisdiction: true,
      canView: true,
      canMutateStatus: true,
      canEscalate: true,
      restrictionReason: null,
    };
  }

  if (viewerRole === 'citizen') {
    return {
      isSameJurisdiction: false,
      canView: true,
      canMutateStatus: false,
      canEscalate: false,
      restrictionReason: 'Sign in with an Officer or Administrator account to perform officer actions.',
    };
  }

  const sameJurisdiction = isComplaintInOfficerJurisdiction(complaint, officer);
  if (sameJurisdiction) {
    return {
      isSameJurisdiction: true,
      canView: true,
      canMutateStatus: true,
      canEscalate: true,
      restrictionReason: null,
    };
  }

  const complaintArea = [
    complaint.ward,
    complaint.municipality,
    complaint.district,
    complaint.pincode ? `PIN ${complaint.pincode}` : '',
  ]
    .filter(Boolean)
    .join(', ');

  return {
    isSameJurisdiction: false,
    canView: true,
    canMutateStatus: false,
    canEscalate: true,
    restrictionReason: `Cross-jurisdiction complaint (${complaintArea}). Officers can only alter status (Accept, On Hold, Resolved) within their own jurisdiction (${describeOfficerJurisdiction(
      officer
    )}). You may view details and escalate this issue to the appropriate authority.`,
  };
}

/**
 * Filters out demo/seeded alerts whenever Live Data Only mode is enabled,
 * including legacy cached localStorage alerts lacking an explicit isDemoData flag.
 */
export function filterNotificationsForLiveMode(
  notifications: AppNotification[],
  allComplaints: Pick<Complaint, 'complaintId' | 'isDemoData'>[],
  liveDataOnly: boolean
): AppNotification[] {
  if (!liveDataOnly) return notifications;

  const demoComplaintIds = new Set(
    allComplaints.filter((c) => c.isDemoData).map((c) => c.complaintId)
  );

  return notifications.filter((n) => {
    if (n.isDemoData) return false;
    if (n.notificationId.startsWith('NOTIF-DEMO-')) return false;
    if (n.recipientOfficerId?.startsWith('OFF-DEMO-')) return false;
    if (n.recipientCitizenId?.startsWith('CIT-DEMO-')) return false;
    if (n.complaintId && demoComplaintIds.has(n.complaintId)) return false;
    return true;
  });
}

/**
 * Filters out seeded demo audit log entries whenever Live Data Only mode is enabled.
 */
export function filterAuditLogsForLiveMode(
  auditLogs: AuditLogEntry[],
  liveDataOnly: boolean
): AuditLogEntry[] {
  if (!liveDataOnly) return auditLogs;
  return auditLogs.filter(
    (entry) =>
      !entry.isDemoData &&
      !entry.logId.startsWith('AUD-DEMO-') &&
      entry.actorUid !== 'demo-admin'
  );
}

/**
 * Filters out all seeded/demo citizen profiles whenever Real-Time Data Only mode is enabled.
 */
export function filterCitizensForLiveMode(
  citizens: CitizenProfile[],
  liveDataOnly: boolean
): CitizenProfile[] {
  if (!liveDataOnly) return citizens;
  return citizens.filter(
    (c) =>
      !c.isDemoData &&
      !c.citizenId.startsWith('CIT-DEMO-') &&
      !c.uid.startsWith('demo-')
  );
}

/**
 * Filters out all seeded/demo officer profiles whenever Real-Time Data Only mode is enabled.
 */
export function filterOfficersForLiveMode(
  officers: OfficerProfile[],
  liveDataOnly: boolean
): OfficerProfile[] {
  if (!liveDataOnly) return officers;
  return officers.filter(
    (o) =>
      !o.isDemoData &&
      !o.officerId.startsWith('OFF-DEMO-') &&
      !o.employeeId.startsWith('EMP-DEMO-') &&
      !o.uid.startsWith('demo-')
  );
}

/**
 * Filters out all seeded/demo complaints whenever Real-Time Data Only mode is enabled.
 */
export function filterComplaintsForLiveMode(
  complaints: Complaint[],
  liveDataOnly: boolean
): Complaint[] {
  if (!liveDataOnly) return complaints;
  return complaints.filter(
    (c) =>
      !c.isDemoData &&
      !c.citizenId.startsWith('CIT-DEMO-') &&
      !c.ownerUid.startsWith('demo-')
  );
}

/**
 * Filters out all seeded/demo escalations (and escalations linked to demo complaints)
 * whenever Real-Time Data Only mode is enabled.
 */
export function filterEscalationsForLiveMode(
  escalations: EscalationRecord[],
  allComplaints: Pick<Complaint, 'complaintId' | 'isDemoData' | 'citizenId' | 'ownerUid'>[],
  liveDataOnly: boolean
): EscalationRecord[] {
  if (!liveDataOnly) return escalations;
  const demoComplaintIds = new Set(
    allComplaints
      .filter(
        (c) =>
          c.isDemoData ||
          c.citizenId.startsWith('CIT-DEMO-') ||
          c.ownerUid.startsWith('demo-')
      )
      .map((c) => c.complaintId)
  );
  return escalations.filter(
    (e) =>
      !e.isDemoData &&
      !e.escalationId.startsWith('ESC-DEMO-') &&
      !e.receivingOfficerId.startsWith('OFF-DEMO-') &&
      !demoComplaintIds.has(e.complaintId)
  );
}

export type PortalSection = 'citizen' | 'officer' | 'escalations' | 'directory' | 'admin';

export type CitizenComplaintScope = 'MY_COMPLAINTS' | 'MY_AREA' | 'MY_DISTRICT';

export interface RolePortalAccess {
  allowedSections: PortalSection[];
  defaultSection: PortalSection;
  canFileComplaint: boolean;
  canSwitchRoles: boolean;
  canSwitchOfficerDesk: boolean;
  canBrowsePublicOfficerWorks: boolean;
  canViewAdminDirectoryTabs: boolean;
  roleDisplayLabel: string;
}

/**
 * Maps an officer's administrative level to their locked portal ViewerRole.
 */
export function resolveOfficerViewerRole(adminLevel: OfficerProfile['adminLevel']): ViewerRole {
  if (adminLevel === 'state') return 'admin';
  if (adminLevel === 'district') return 'district_officer';
  if (adminLevel === 'municipal') return 'municipal_officer';
  return 'ward_officer';
}

/**
 * Enforces strict separation of duties across Citizen, Officer, and Administrator sessions:
 * - Citizens: can file complaints & monitor their area/village on Citizen Portal,
 *   plus view Officer Works (read-only), Escalations (read-only), and Officer Directory/Hierarchy.
 *   Citizens CANNOT alter complaints as officers, acknowledge escalations, or access Governance.
 * - Officers (L1-L3): can receive/handle complaints on Officer Desk (same jurisdiction write-lock),
 *   manage Escalations, and inspect Officer Hierarchy / Directory. Cannot file citizen complaints.
 * - Administrators (L4): can manage Governance, Directory (including verifications), Escalations,
 *   and Officer Desk oversight. Cannot file citizen complaints.
 * - In-portal role switching is disabled for all roles.
 */
export function getRolePortalAccess(viewerRole: ViewerRole): RolePortalAccess {
  if (viewerRole === 'citizen') {
    return {
      allowedSections: ['citizen', 'officer', 'escalations', 'directory'],
      defaultSection: 'citizen',
      canFileComplaint: true,
      canSwitchRoles: false,
      canSwitchOfficerDesk: false,
      canBrowsePublicOfficerWorks: true,
      canViewAdminDirectoryTabs: false,
      roleDisplayLabel: 'Citizen',
    };
  }

  if (viewerRole === 'admin') {
    return {
      allowedSections: ['admin', 'directory', 'escalations', 'officer'],
      defaultSection: 'admin',
      canFileComplaint: false,
      canSwitchRoles: false,
      canSwitchOfficerDesk: true,
      canBrowsePublicOfficerWorks: true,
      canViewAdminDirectoryTabs: true,
      roleDisplayLabel: 'Administrator (L4)',
    };
  }

  const officerLabel =
    viewerRole === 'district_officer'
      ? 'District Officer (L3)'
      : viewerRole === 'municipal_officer'
        ? 'Municipal Officer (L2)'
        : 'Village / Ward Officer (L1)';

  return {
    allowedSections: ['officer', 'escalations', 'directory'],
    defaultSection: 'officer',
    canFileComplaint: false,
    canSwitchRoles: false,
    canSwitchOfficerDesk: false,
    canBrowsePublicOfficerWorks: false,
    canViewAdminDirectoryTabs: false,
    roleDisplayLabel: officerLabel,
  };
}

/**
 * Filters complaints for Citizen Portal visibility:
 * - MY_COMPLAINTS: Grievances filed by this citizen.
 * - MY_AREA: All grievances in the same village/ward or PIN code so every resident in that area can track local issues.
 * - MY_DISTRICT: All grievances in the citizen's district for broader civic transparency.
 */
export function filterComplaintsForCitizenScope(
  complaints: Complaint[],
  citizen: Pick<CitizenProfile, 'citizenId' | 'uid' | 'ward' | 'municipality' | 'district' | 'pincode'>,
  scope: CitizenComplaintScope
): Complaint[] {
  const norm = (v?: string) => (v ?? '').trim().toLowerCase();

  if (scope === 'MY_COMPLAINTS') {
    return complaints.filter(
      (c) => c.citizenId === citizen.citizenId || (Boolean(citizen.uid) && c.ownerUid === citizen.uid)
    );
  }

  if (scope === 'MY_AREA') {
    const citPin = norm(citizen.pincode);
    const citWard = norm(citizen.ward);
    const citMuni = norm(citizen.municipality);
    const citDist = norm(citizen.district);

    return complaints.filter((c) => {
      if (citPin && norm(c.pincode) === citPin) return true;
      if (citWard && norm(c.ward) === citWard && (!citDist || norm(c.district) === citDist)) {
        return true;
      }
      if (!citWard && citMuni && norm(c.municipality) === citMuni && norm(c.district) === citDist) {
        return true;
      }
      return false;
    });
  }

  // MY_DISTRICT
  const citDist = norm(citizen.district);
  if (!citDist) return complaints;
  return complaints.filter((c) => norm(c.district) === citDist);
}

export interface AreaSupervisionChain {
  villageHeadOfficers: OfficerProfile[]; // L1 Ward / Village Officers for this area
  municipalOfficer: OfficerProfile | null; // L2 Municipal / Mandal Officer
  districtOfficer: OfficerProfile | null; // L3 District Officer
}

/**
 * Resolves the active L1 (Village/Ward Head) -> L2 (Municipal/Mandal) -> L3 (District)
 * supervising officers responsible for a citizen's village/ward/PIN area.
 */
export function resolveAreaSupervisionChain(
  location: { district: string; municipality: string; ward?: string; pincode?: string },
  officers: OfficerProfile[]
): AreaSupervisionChain {
  const norm = (v?: string) => (v ?? '').trim().toLowerCase();
  const active = officers.filter((o) => o.active);
  const dist = norm(location.district);
  const muni = norm(location.municipality);
  const ward = norm(location.ward);
  const pin = norm(location.pincode);

  const villageHeadOfficers = active.filter((o) => {
    if (o.adminLevel !== 'ward') return false;
    if (pin && norm(o.pincode) === pin) return true;
    if (ward && norm(o.ward) === ward && norm(o.district) === dist) return true;
    return false;
  });

  const municipalOfficer =
    active.find(
      (o) =>
        o.adminLevel === 'municipal' &&
        norm(o.district) === dist &&
        (norm(o.municipality) === muni || (pin && norm(o.pincode) === pin))
    ) ??
    active.find((o) => o.adminLevel === 'municipal' && norm(o.district) === dist) ??
    null;

  const districtOfficer =
    active.find((o) => o.adminLevel === 'district' && norm(o.district) === dist) ?? null;

  return {
    villageHeadOfficers,
    municipalOfficer,
    districtOfficer,
  };
}



