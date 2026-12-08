import type {
  CitizenProfile,
  Complaint,
  ComplaintCategory,
  Department,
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

export function autoAssignInitialOfficer(
  department: Department,
  ward: string,
  municipality: string,
  officers: OfficerProfile[]
): OfficerProfile | null {
  const active = officers.filter((o) => o.active);
  // 1. Exact ward + department match
  const wardDept = active.find(
    (o) =>
      o.department === department &&
      o.municipality === municipality &&
      o.ward === ward &&
      o.adminLevel === 'ward'
  );
  if (wardDept) return wardDept;

  // 2. Same municipality + department
  const muniDept = active.find(
    (o) => o.department === department && o.municipality === municipality
  );
  if (muniDept) return muniDept;

  // 3. Same ward officer (general)
  const wardGeneral = active.find(
    (o) => o.adminLevel === 'ward' && o.municipality === municipality && o.ward === ward
  );
  if (wardGeneral) return wardGeneral;

  // 4. Any active officer in same department
  return active.find((o) => o.department === department) ?? null;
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
