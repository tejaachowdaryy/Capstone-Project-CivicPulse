import type {
  Complaint,
  ComplaintCategory,
  ComplaintStatus,
  DelayStatus,
  Department,
  EstimateQuality,
  Severity,
  SystemConfig,
} from '../types/civic';

export interface EtrCalculationInput {
  category: ComplaintCategory;
  severity: Severity;
  priorityScore: number;
  department: Department;
  status: ComplaintStatus;
  pendingInDepartment: number;
  isEscalated: boolean;
  onHoldReason?: string;
  inspectionAdditionalHours?: number;
  assignedOfficerId?: string;
  submittedAt: string;
  slaResolutionDeadline: string;
  now?: Date;
  allComplaints: Complaint[];
  config: SystemConfig;
  isDemoData: boolean;
}

export interface EtrCalculationOutput {
  etrDate: string;
  etrHoursRemaining: number;
  etrQuality: EstimateQuality;
  etrFactors: string[];
  etrIsIllustrative: boolean;
  delayStatus: DelayStatus;
  exceedsSla: boolean;
}

export function computeSlaDeadlines(
  category: ComplaintCategory,
  severity: Severity,
  submittedAtIso: string,
  config: SystemConfig
): { slaResponseDeadline: string; slaResolutionDeadline: string } {
  const submittedMs = new Date(submittedAtIso).getTime();
  const responseHours = config.slaResponseHours[severity] ?? 24;
  const resolutionHours = config.slaResolutionHours[category]?.[severity] ?? 72;

  return {
    slaResponseDeadline: new Date(submittedMs + responseHours * 3600_000).toISOString(),
    slaResolutionDeadline: new Date(submittedMs + resolutionHours * 3600_000).toISOString(),
  };
}

/**
 * Computes genuine historical resolution hours strictly from NON-DEMO completed complaints.
 * Synthetic demo records are explicitly excluded so invented statistics are never presented as genuine data.
 */
export function getGenuineHistoricalAverageHours(
  category: ComplaintCategory,
  severity: Severity,
  allComplaints: Complaint[],
  minRecords: number
): { avgHours: number; sampleSize: number } | null {
  const genuineCompleted = allComplaints.filter(
    (c) =>
      !c.isDemoData &&
      (c.status === 'Resolved' || c.status === 'Closed') &&
      c.category === category &&
      c.severity === severity &&
      Boolean(c.resolvedAt)
  );

  if (genuineCompleted.length < minRecords) {
    return null;
  }

  const totalHours = genuineCompleted.reduce((sum, c) => {
    const start = new Date(c.submittedAt).getTime();
    const end = new Date(c.resolvedAt!).getTime();
    return sum + Math.max(1, (end - start) / 3600_000);
  }, 0);

  return {
    avgHours: totalHours / genuineCompleted.length,
    sampleSize: genuineCompleted.length,
  };
}

export function calculateDynamicEtr(input: EtrCalculationInput): EtrCalculationOutput {
  const now = input.now ?? new Date();
  const nowMs = now.getTime();
  const slaMs = new Date(input.slaResolutionDeadline).getTime();

  if (input.status === 'Resolved' || input.status === 'Closed') {
    return {
      etrDate: now.toISOString(),
      etrHoursRemaining: 0,
      etrQuality: input.isDemoData ? 'Moderate' : 'Data-supported',
      etrFactors: ['Work completed and marked resolved.'],
      etrIsIllustrative: input.isDemoData,
      delayStatus: 'On track',
      exceedsSla: false,
    };
  }

  const factors: string[] = [];

  // 1. Baseline hours from Admin configuration (days -> hours)
  const baselineDays = input.config.etrBaselinesDays[input.category]?.[input.severity] ?? 3;
  let estimatedHours = baselineDays * 24;
  factors.push(
    `${input.severity}-severity ${input.category.toLowerCase()} baseline (${baselineDays} ${
      baselineDays === 1 ? 'day' : 'days'
    })`
  );

  // 2. Genuine historical resolution records (strictly excluding synthetic demo data)
  const genuineHistory = getGenuineHistoricalAverageHours(
    input.category,
    input.severity,
    input.allComplaints,
    input.config.etrRecalculationRules.minGenuineHistoryCount
  );

  let quality: EstimateQuality = 'Preliminary';
  if (genuineHistory) {
    // Blend 50% genuine history with 50% configured baseline
    estimatedHours = estimatedHours * 0.5 + genuineHistory.avgHours * 0.5;
    quality = 'Data-supported';
    factors.push(
      `Blended with ${genuineHistory.sampleSize} genuine completed comparable records (avg ${Math.round(
        genuineHistory.avgHours
      )}h)`
    );
  } else if (
    input.assignedOfficerId &&
    (input.status === 'Accepted' ||
      input.status === 'Assigned' ||
      input.status === 'In Progress' ||
      input.status === 'On Hold')
  ) {
    quality = 'Moderate';
  }

  // 3. Department workload adjustment (bounded)
  const deptResource = input.config.departmentResources[input.department] ?? {
    department: input.department,
    staffAvailabilityPct: 80,
    equipmentAvailabilityPct: 80,
    normalQueueCapacity: 4,
  };
  const { perExtraQueueItemPct, maxMultiplier, minMultiplier } =
    input.config.workloadAdjustmentFactor;

  const queueDelta = input.pendingInDepartment - deptResource.normalQueueCapacity;
  const rawWorkloadMultiplier = 1 + (queueDelta * perExtraQueueItemPct) / 100;
  const workloadMultiplier = Math.min(
    maxMultiplier,
    Math.max(minMultiplier, rawWorkloadMultiplier)
  );
  estimatedHours *= workloadMultiplier;

  if (queueDelta > 0) {
    factors.push(
      `${input.department} backlog (${input.pendingInDepartment} pending vs ${deptResource.normalQueueCapacity} normal capacity, +${Math.round(
        (workloadMultiplier - 1) * 100
      )}%)`
    );
  } else if (workloadMultiplier < 1) {
    factors.push(
      `Light ${input.department} queue (${input.pendingInDepartment} pending, ${Math.round(
        (workloadMultiplier - 1) * 100
      )}%)`
    );
  } else {
    factors.push(`${input.department} workload within normal capacity`);
  }

  // 4. Staff & Equipment availability adjustment (bounded 1.0x to 1.5x)
  const avgResourcePct =
    (deptResource.staffAvailabilityPct + deptResource.equipmentAvailabilityPct) / 2;
  if (avgResourcePct < 90) {
    const resourcePenalty = Math.min(1.5, 1 + ((90 - avgResourcePct) / 100) * 0.85);
    estimatedHours *= resourcePenalty;
    factors.push(
      `Resource constraint: ${deptResource.staffAvailabilityPct}% staff, ${deptResource.equipmentAvailabilityPct}% equipment (+${Math.round(
        (resourcePenalty - 1) * 100
      )}%)`
    );
  } else {
    factors.push(
      `Resources available (${deptResource.staffAvailabilityPct}% staff, ${deptResource.equipmentAvailabilityPct}% equipment)`
    );
  }

  // 5. Status progress adjustments
  if (input.status === 'Accepted') {
    estimatedHours *= 0.94;
    factors.push('Accepted by department officer (-6% intake overhead)');
  } else if (input.status === 'Assigned') {
    estimatedHours *= 0.88;
    factors.push('Officer and field team assigned (-12% routing time)');
  } else if (input.status === 'In Progress') {
    estimatedHours *= 0.65;
    factors.push('Field remediation actively in progress (-35% remaining work)');
  } else if (input.status === 'On Hold') {
    const holdHours = input.config.etrRecalculationRules.onHoldAdditionalHours;
    estimatedHours += holdHours;
    factors.push(
      `Placed on hold (+${holdHours}h buffer${input.onHoldReason ? `: ${input.onHoldReason}` : ''})`
    );
  } else if (input.status === 'Reopened') {
    const reopenMult = input.config.etrRecalculationRules.reopenedMultiplier;
    estimatedHours *= reopenMult;
    factors.push(`Reopened for re-inspection (+${Math.round((reopenMult - 1) * 100)}%)`);
  }

  // 6. Inspection additional scope
  if (input.inspectionAdditionalHours && input.inspectionAdditionalHours > 0) {
    estimatedHours += input.inspectionAdditionalHours;
    factors.push(`Field inspection identified +${input.inspectionAdditionalHours}h additional work`);
  }

  // 7. Priority score & escalation acceleration
  if (input.priorityScore >= 85) {
    estimatedHours *= 0.9;
    factors.push(`High risk priority score (${input.priorityScore}/100) expedited scheduling`);
  }

  if (input.isEscalated && input.status !== 'On Hold') {
    const escFactor = input.config.etrRecalculationRules.escalatedAccelerationFactor;
    estimatedHours *= escFactor;
    factors.push(
      `Escalated oversight active (${Math.round((1 - escFactor) * 100)}% priority dispatch acceleration)`
    );
  }

  // Ensure sensible bounded minimum (2 hours)
  const finalRemainingHours = Math.max(2, Math.round(estimatedHours));
  const etrMs = nowMs + finalRemainingHours * 3600_000;
  const etrDate = new Date(etrMs).toISOString();

  // Delay prediction against official SLA resolution deadline
  const exceedsSla = etrMs > slaMs;
  let delayStatus: DelayStatus = 'On track';
  if (nowMs > slaMs) {
    delayStatus = 'Overdue';
  } else if (exceedsSla || slaMs - etrMs < 6 * 3600_000) {
    delayStatus = 'At risk of delay';
  }

  return {
    etrDate,
    etrHoursRemaining: finalRemainingHours,
    etrQuality: quality,
    etrFactors: factors,
    etrIsIllustrative: input.isDemoData || !genuineHistory,
    delayStatus,
    exceedsSla,
  };
}

export function formatRemainingTime(hours: number, lang: 'en' | 'te' = 'en'): string {
  if (hours <= 0) {
    return lang === 'te' ? 'పరిష్కరించబడింది' : 'Completed';
  }
  const days = Math.floor(hours / 24);
  const remHours = Math.round(hours % 24);

  if (lang === 'te') {
    if (days === 0) return `సుమారు ${remHours} గంటలు`;
    if (remHours === 0) return `సుమారు ${days} రోజులు`;
    return `సుమారు ${days} రోజులు ${remHours} గంటలు`;
  }

  if (days === 0) return `Approximately ${remHours} ${remHours === 1 ? 'hour' : 'hours'}`;
  if (remHours === 0) return `Approximately ${days} ${days === 1 ? 'day' : 'days'}`;
  return `Approximately ${days} ${days === 1 ? 'day' : 'days'} ${remHours}h`;
}

export function formatCivicDate(iso: string, includeTime = false): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    ...(includeTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  });
}
