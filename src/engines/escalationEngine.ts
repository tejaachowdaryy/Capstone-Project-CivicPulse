import type {
  AdminLevel,
  Complaint,
  Department,
  EscalationDashboardMetrics,
  EscalationRecord,
  EscalationTrigger,
  OfficerProfile,
  SystemConfig,
} from '../types/civic';

export const ESCALATION_HIERARCHY: AdminLevel[] = ['ward', 'municipal', 'district', 'state'];

export function getNextEscalationLevel(current: AdminLevel): AdminLevel {
  const idx = ESCALATION_HIERARCHY.indexOf(current);
  if (idx === -1 || idx >= ESCALATION_HIERARCHY.length - 1) {
    return 'state';
  }
  return ESCALATION_HIERARCHY[idx + 1];
}

export function getAdminLevelLabel(level: AdminLevel, lang: 'en' | 'te' = 'en'): string {
  if (lang === 'te') {
    const map: Record<AdminLevel, string> = {
      ward: 'వార్డు / గ్రామ అధికారి',
      municipal: 'మునిసిపల్ / మండల అధికారి',
      district: 'జిల్లా అధికారి',
      state: 'రాష్ట్ర స్థాయి అథారిటీ (భవిష్యత్ అనుసంధానం)',
    };
    return map[level];
  }
  const map: Record<AdminLevel, string> = {
    ward: 'Ward / Village Officer',
    municipal: 'Municipal / Mandal Officer',
    district: 'District Officer',
    state: 'State-Level Authority (Future Integration)',
  };
  return map[level];
}

export function findReceivingOfficer(
  targetLevel: AdminLevel,
  department: Department,
  municipality: string,
  district: string,
  officers: OfficerProfile[]
): OfficerProfile | null {
  const activeOfficers = officers.filter((o) => o.active);
  // Exact level + department + jurisdiction match
  const exact = activeOfficers.find(
    (o) =>
      o.adminLevel === targetLevel &&
      o.department === department &&
      (o.municipality === municipality || o.district === district)
  );
  if (exact) return exact;

  // Same level + jurisdiction (e.g. Municipal Commissioner or District Grievance Officer)
  const levelMatch = activeOfficers.find(
    (o) =>
      o.adminLevel === targetLevel &&
      (o.municipality === municipality || o.district === district)
  );
  if (levelMatch) return levelMatch;

  // Any active officer at target level
  return activeOfficers.find((o) => o.adminLevel === targetLevel) ?? null;
}

export interface AutoEscalationCandidate {
  triggerType: EscalationTrigger;
  fromLevel: AdminLevel;
  toLevel: AdminLevel;
  reason: string;
  breachKey: string;
}

/**
 * Evaluates a complaint against configured escalation rules and returns
 * any non-duplicate automatic escalation that should fire.
 */
export function evaluateAutoEscalation(
  complaint: Complaint,
  existingEscalations: EscalationRecord[],
  config: SystemConfig,
  now: Date = new Date()
): AutoEscalationCandidate | null {
  if (complaint.status === 'Resolved' || complaint.status === 'Closed') {
    return null;
  }

  const nowMs = now.getTime();
  const responseSlaMs = new Date(complaint.slaResponseDeadline).getTime();
  const resolutionSlaMs = new Date(complaint.slaResolutionDeadline).getTime();
  const etrMs = new Date(complaint.etrDate).getTime();

  const existingKeys = new Set(
    existingEscalations
      .filter((e) => e.complaintId === complaint.complaintId)
      .map((e) => e.breachKey)
  );

  const nextLevel = getNextEscalationLevel(complaint.escalationLevel);
  if (nextLevel === complaint.escalationLevel) {
    return null; // Already at top of hierarchy
  }

  // Rule 1: Critical complaints -> immediate escalation, do not wait for SLA
  if (
    complaint.severity === 'Critical' &&
    config.escalationRules.criticalImmediateEscalate
  ) {
    const targetLevel: AdminLevel =
      complaint.escalationLevel === 'ward' ? 'municipal' : nextLevel;
    const breachKey = `${complaint.complaintId}:critical_auto:${targetLevel}`;
    if (!existingKeys.has(breachKey)) {
      return {
        triggerType: 'critical_auto',
        fromLevel: complaint.escalationLevel,
        toLevel: targetLevel,
        reason: complaint.publicHealthSafetyRisk
          ? 'Critical public health & safety hazard flagged for immediate senior officer review without awaiting SLA expiry.'
          : 'Critical severity complaint escalated immediately per configured emergency escalation rule.',
        breachKey,
      };
    }
  }

  // Rule 2 & 3: Response SLA breach (unaccepted complaint past response target)
  const isUnaccepted = complaint.status === 'Submitted';
  const responseBreached = isUnaccepted && nowMs > responseSlaMs;
  if (
    responseBreached &&
    ((complaint.severity === 'High' && config.escalationRules.highEscalateOnResponseBreach) ||
      (complaint.severity === 'Medium' && config.escalationRules.mediumEscalateOnSlaBreach) ||
      complaint.severity === 'Low')
  ) {
    const breachKey = `${complaint.complaintId}:sla_response_breach:${nextLevel}`;
    if (!existingKeys.has(breachKey)) {
      return {
        triggerType: 'sla_response_breach',
        fromLevel: complaint.escalationLevel,
        toLevel: nextLevel,
        reason: `Unaccepted ${complaint.severity.toLowerCase()}-priority complaint breached configured response SLA target.`,
        breachKey,
      };
    }
  }

  // Rule 2, 3, 4: Resolution SLA breach
  const resolutionBreached = nowMs > resolutionSlaMs;
  if (
    resolutionBreached &&
    ((complaint.severity === 'High' && config.escalationRules.highEscalateOnResolutionBreach) ||
      (complaint.severity === 'Medium' && config.escalationRules.mediumEscalateOnSlaBreach) ||
      complaint.severity === 'Low')
  ) {
    const breachKey = `${complaint.complaintId}:sla_resolution_breach:${nextLevel}`;
    if (!existingKeys.has(breachKey)) {
      return {
        triggerType: 'sla_resolution_breach',
        fromLevel: complaint.escalationLevel,
        toLevel: nextLevel,
        reason: `Unresolved ${complaint.severity.toLowerCase()}-priority complaint breached official SLA resolution deadline.`,
        breachKey,
      };
    }
  }

  // Rule 4b: Low-priority repeated citizen follow-ups
  if (
    complaint.severity === 'Low' &&
    complaint.followUpCount >= config.escalationRules.lowEscalateAfterFollowUps
  ) {
    const breachKey = `${complaint.complaintId}:citizen_followup:${nextLevel}`;
    if (!existingKeys.has(breachKey)) {
      return {
        triggerType: 'citizen_request',
        fromLevel: complaint.escalationLevel,
        toLevel: nextLevel,
        reason: `Low-priority complaint escalated after ${complaint.followUpCount} citizen follow-ups.`,
        breachKey,
      };
    }
  }

  // Rule 5: Dynamic ETR exceeds configured SLA resolution deadline
  if (config.escalationRules.autoEscalateWhenEtrExceedsSla && etrMs > resolutionSlaMs) {
    const breachKey = `${complaint.complaintId}:etr_exceeds_sla:${nextLevel}`;
    if (!existingKeys.has(breachKey)) {
      return {
        triggerType: 'etr_exceeds_sla',
        fromLevel: complaint.escalationLevel,
        toLevel: nextLevel,
        reason:
          'Dynamic ETR exceeds the configured official SLA deadline; proactive escalation triggered for workload/resource intervention.',
        breachKey,
      };
    }
  }

  return null;
}

export function createEscalationRecord(params: {
  complaint: Complaint;
  fromLevel: AdminLevel;
  toLevel: AdminLevel;
  reason: string;
  triggerType: EscalationTrigger;
  initiatedByName: string;
  initiatedByRole: string;
  breachKey: string;
  officers: OfficerProfile[];
  config: SystemConfig;
  now?: Date;
}): EscalationRecord {
  const now = params.now ?? new Date();
  const receiving = findReceivingOfficer(
    params.toLevel,
    params.complaint.department,
    params.complaint.municipality,
    params.complaint.district,
    params.officers
  );

  const ackHours = params.config.escalationRules.ackTargetHoursByLevel[params.toLevel] ?? 12;
  const ackDueAt = new Date(now.getTime() + ackHours * 3600_000).toISOString();

  return {
    escalationId: `ESC-${Date.now().toString(36).toUpperCase()}-${Math.floor(
      100 + Math.random() * 900
    )}`,
    complaintId: params.complaint.complaintId,
    ownerUid: params.complaint.ownerUid,
    department: params.complaint.department,
    district: params.complaint.district,
    municipality: params.complaint.municipality,
    ward: params.complaint.ward,
    fromLevel: params.fromLevel,
    toLevel: params.toLevel,
    reason: params.reason,
    triggerType: params.triggerType,
    initiatedByName: params.initiatedByName,
    initiatedByRole: params.initiatedByRole,
    receivingOfficerId: receiving?.officerId ?? 'STATE-PORTAL-FUTURE',
    receivingOfficerName:
      receiving?.fullName ?? 'State-Level Grievance Authority (Future Integration)',
    receivingOfficerDesignation: receiving?.designation ?? 'State Authority Desk',
    status: 'Pending',
    createdAt: now.toISOString(),
    ackDueAt,
    currentAction: 'Awaiting senior officer acknowledgement and ownership',
    breachKey: params.breachKey,
    isDemoData: params.complaint.isDemoData,
  };
}

export function computeEscalationDashboardMetrics(
  complaints: Complaint[],
  escalations: EscalationRecord[],
  now: Date = new Date()
): EscalationDashboardMetrics {
  const escalatedComplaints = complaints.filter((c) => c.isEscalated);
  const escalatedUnresolved = escalatedComplaints.filter(
    (c) => c.status !== 'Resolved' && c.status !== 'Closed'
  );

  const pendingEscalations = escalations.filter((e) => e.status === 'Pending');
  const acknowledgedEscalations = escalations.filter(
    (e) => e.status === 'Acknowledged' || e.status === 'Resolved'
  );

  const nowMs = now.getTime();
  const overdueForAction = pendingEscalations.filter(
    (e) => new Date(e.ackDueAt).getTime() < nowMs
  );

  const deptCounts = new Map<Department, number>();
  const locCounts = new Map<string, number>();

  for (const esc of escalations) {
    deptCounts.set(esc.department, (deptCounts.get(esc.department) ?? 0) + 1);
    const loc = `${esc.ward}, ${esc.municipality}`;
    locCounts.set(loc, (locCounts.get(loc) ?? 0) + 1);
  }

  const ackDurationsHours = escalations
    .filter((e) => Boolean(e.acknowledgedAt))
    .map((e) => {
      const start = new Date(e.createdAt).getTime();
      const ack = new Date(e.acknowledgedAt!).getTime();
      return Math.max(0.1, (ack - start) / 3600_000);
    });

  const averageAckHours =
    ackDurationsHours.length > 0
      ? Math.round(
          (ackDurationsHours.reduce((a, b) => a + b, 0) / ackDurationsHours.length) * 10
        ) / 10
      : null;

  return {
    totalEscalatedComplaints: escalatedComplaints.length,
    pendingEscalations: pendingEscalations.length,
    acknowledgedEscalations: acknowledgedEscalations.length,
    escalatedUnresolvedComplaints: escalatedUnresolved.length,
    byDepartment: Array.from(deptCounts.entries())
      .map(([department, count]) => ({ department, count }))
      .sort((a, b) => b.count - a.count),
    byWardAndMunicipality: Array.from(locCounts.entries())
      .map(([location, count]) => ({ location, count }))
      .sort((a, b) => b.count - a.count),
    averageAckHours,
    overdueForActionCount: overdueForAction.length,
  };
}
