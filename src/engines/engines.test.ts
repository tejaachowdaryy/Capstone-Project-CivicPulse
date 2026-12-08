import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDynamicEtr,
  computeSlaDeadlines,
  getGenuineHistoricalAverageHours,
} from './etrEngine';
import {
  computeEscalationDashboardMetrics,
  createEscalationRecord,
  evaluateAutoEscalation,
  getNextEscalationLevel,
} from './escalationEngine';
import {
  autoAssignInitialOfficer,
  computePriorityScore,
  detectEarlyWarningSurges,
  getRedactedCitizenContact,
  getRedactedOfficerContact,
  routeDepartmentForCategory,
} from './priorityAndSurgeEngine';
import type {
  CitizenProfile,
  Complaint,
  EscalationRecord,
  OfficerProfile,
  SystemConfig,
} from '../types/civic';
import {
  buildComplaintsCsv,
  DEFAULT_READINESS_CHECKLIST,
  escapeCsvCell,
  FIRESTORE_SCHEMA_INVENTORY,
  sanitizePhotoUrlsForFirestore,
  validateEvidenceImageFile,
} from '../utils/exportAndSecurity';

const baseConfig: SystemConfig = {
  configId: 'default',
  etrBaselinesDays: {
    Road: { Low: 7, Medium: 4, High: 2, Critical: 1 },
    Water: { Low: 5, Medium: 2, High: 1, Critical: 0.5 },
    Sanitation: { Low: 5, Medium: 3, High: 1, Critical: 0.5 },
    Waste: { Low: 3, Medium: 2, High: 1, Critical: 0.5 },
  },
  slaResponseHours: { Low: 48, Medium: 24, High: 8, Critical: 2 },
  slaResolutionHours: {
    Road: { Low: 168, Medium: 96, High: 48, Critical: 24 },
    Water: { Low: 120, Medium: 48, High: 24, Critical: 12 },
    Sanitation: { Low: 120, Medium: 72, High: 24, Critical: 12 },
    Waste: { Low: 72, Medium: 48, High: 24, Critical: 12 },
  },
  workloadAdjustmentFactor: {
    perExtraQueueItemPct: 10,
    maxMultiplier: 1.65,
    minMultiplier: 0.85,
  },
  etrRecalculationRules: {
    onHoldAdditionalHours: 24,
    reopenedMultiplier: 1.15,
    escalatedAccelerationFactor: 0.85,
    minGenuineHistoryCount: 5,
  },
  departmentResources: {
    'Roads & Buildings': {
      department: 'Roads & Buildings',
      staffAvailabilityPct: 90,
      equipmentAvailabilityPct: 90,
      normalQueueCapacity: 3,
    },
    'Water Supply': {
      department: 'Water Supply',
      staffAvailabilityPct: 90,
      equipmentAvailabilityPct: 90,
      normalQueueCapacity: 3,
    },
    Sanitation: {
      department: 'Sanitation',
      staffAvailabilityPct: 80,
      equipmentAvailabilityPct: 70,
      normalQueueCapacity: 3,
    },
    'Solid Waste Management': {
      department: 'Solid Waste Management',
      staffAvailabilityPct: 95,
      equipmentAvailabilityPct: 95,
      normalQueueCapacity: 4,
    },
    'General Administration': {
      department: 'General Administration',
      staffAvailabilityPct: 90,
      equipmentAvailabilityPct: 90,
      normalQueueCapacity: 5,
    },
  },
  escalationRules: {
    criticalImmediateEscalate: true,
    highEscalateOnResponseBreach: true,
    highEscalateOnResolutionBreach: true,
    mediumEscalateOnSlaBreach: true,
    lowEscalateAfterFollowUps: 2,
    autoEscalateWhenEtrExceedsSla: true,
    ackTargetHoursByLevel: { ward: 12, municipal: 8, district: 6, state: 24 },
  },
  notifications: {
    notifySeniorOfficerOnCritical: true,
    notifyCitizenOnStatusChange: true,
    notifyCitizenOnEtrChange: true,
    notifyReceivingOfficerOnEscalation: true,
  },
  updatedAt: '2026-12-07T08:00:00.000Z',
  updatedByName: 'System Admin (DEMO DATA)',
};

const demoOfficers: OfficerProfile[] = [
  {
    officerId: 'OFF-DEMO-01',
    employeeId: 'EMP-DEMO-101',
    uid: 'off-uid-1',
    fullName: 'Ramesh Rao (DEMO)',
    designation: 'Water Supply Officer',
    department: 'Water Supply',
    adminLevel: 'ward',
    district: 'NTR District',
    municipality: 'Vijayawada Central',
    ward: 'Ward 14',
    privateContact: {
      email: 'ramesh.demo@civicpulse.gov.demo',
      mobile: '+91-90000-11111',
      officePhone: '0866-2000101',
    },
    active: true,
    isDemoData: true,
  },
  {
    officerId: 'OFF-DEMO-02',
    employeeId: 'EMP-DEMO-201',
    uid: 'off-uid-2',
    fullName: 'Padmavathi Devi (DEMO)',
    designation: 'Municipal Commissioner',
    department: 'General Administration',
    adminLevel: 'municipal',
    district: 'NTR District',
    municipality: 'Vijayawada Central',
    privateContact: {
      email: 'commissioner.demo@civicpulse.gov.demo',
      mobile: '+91-90000-22222',
      officePhone: '0866-2000201',
    },
    active: true,
    isDemoData: true,
  },
];

const demoCitizen: CitizenProfile = {
  citizenId: 'CIT-DEMO-01',
  uid: 'cit-uid-1',
  fullName: 'Anitha Reddy (DEMO)',
  email: 'anitha.demo@example.com',
  mobile: '+91-90000-99999',
  preferredLanguage: 'en',
  district: 'NTR District',
  municipality: 'Vijayawada Central',
  ward: 'Ward 14',
  registrationDate: '2026-06-15',
  isDemoData: true,
};

function makeComplaint(overrides: Partial<Complaint> = {}): Complaint {
  const submittedAt = overrides.submittedAt ?? '2026-12-07T08:00:00.000Z';
  const category = overrides.category ?? 'Water';
  const severity = overrides.severity ?? 'High';
  const sla = computeSlaDeadlines(category, severity, submittedAt, baseConfig);
  return {
    complaintId: 'CMP-TEST-1',
    ownerUid: demoCitizen.uid,
    citizenId: demoCitizen.citizenId,
    citizenName: demoCitizen.fullName,
    title: 'Main water pipeline burst near junction',
    description: 'Clean drinking water flooding the street since 6 AM.',
    language: 'en',
    category,
    severity,
    publicHealthSafetyRisk: false,
    priorityScore: 74,
    priorityExplanation: 'High severity baseline',
    department: routeDepartmentForCategory(category),
    district: 'NTR District',
    municipality: 'Vijayawada Central',
    ward: 'Ward 14',
    locality: 'Patamata Main Road',
    status: 'Submitted',
    escalationLevel: 'ward',
    isEscalated: false,
    requiresImmediateSafetyReview: false,
    submittedAt,
    updatedAt: submittedAt,
    slaResponseDeadline: sla.slaResponseDeadline,
    slaResolutionDeadline: sla.slaResolutionDeadline,
    etrDate: sla.slaResolutionDeadline,
    etrHoursRemaining: 24,
    etrQuality: 'Preliminary',
    etrFactors: [],
    etrIsIllustrative: true,
    etrLastRecalculatedAt: submittedAt,
    delayStatus: 'On track',
    followUpCount: 0,
    latestUpdate: 'Submitted by citizen',
    evidencePhotos: [],
    resolutionPhotos: [],
    timeline: [],
    etrHistory: [],
    isDemoData: true,
    ...overrides,
  };
}

test('ETR recalculates dynamically when workload, status, resources, or hold change', () => {
  const now = new Date('2026-12-07T10:00:00.000Z');
  const sla = computeSlaDeadlines('Road', 'High', '2026-12-07T08:00:00.000Z', baseConfig);

  const normalEtr = calculateDynamicEtr({
    category: 'Road',
    severity: 'High',
    priorityScore: 74,
    department: 'Roads & Buildings',
    status: 'Submitted',
    pendingInDepartment: 3,
    isEscalated: false,
    submittedAt: '2026-12-07T08:00:00.000Z',
    slaResolutionDeadline: sla.slaResolutionDeadline,
    now,
    allComplaints: [],
    config: baseConfig,
    isDemoData: true,
  });

  const highWorkloadEtr = calculateDynamicEtr({
    category: 'Road',
    severity: 'High',
    priorityScore: 74,
    department: 'Roads & Buildings',
    status: 'Submitted',
    pendingInDepartment: 8,
    isEscalated: false,
    submittedAt: '2026-12-07T08:00:00.000Z',
    slaResolutionDeadline: sla.slaResolutionDeadline,
    now,
    allComplaints: [],
    config: baseConfig,
    isDemoData: true,
  });

  const inProgressEtr = calculateDynamicEtr({
    category: 'Road',
    severity: 'High',
    priorityScore: 74,
    department: 'Roads & Buildings',
    status: 'In Progress',
    pendingInDepartment: 3,
    isEscalated: false,
    assignedOfficerId: 'OFF-DEMO-01',
    submittedAt: '2026-12-07T08:00:00.000Z',
    slaResolutionDeadline: sla.slaResolutionDeadline,
    now,
    allComplaints: [],
    config: baseConfig,
    isDemoData: true,
  });

  const onHoldEtr = calculateDynamicEtr({
    category: 'Road',
    severity: 'High',
    priorityScore: 74,
    department: 'Roads & Buildings',
    status: 'On Hold',
    onHoldReason: 'Awaiting utility clearance',
    pendingInDepartment: 3,
    isEscalated: false,
    assignedOfficerId: 'OFF-DEMO-01',
    submittedAt: '2026-12-07T08:00:00.000Z',
    slaResolutionDeadline: sla.slaResolutionDeadline,
    now,
    allComplaints: [],
    config: baseConfig,
    isDemoData: true,
  });

  assert.ok(highWorkloadEtr.etrHoursRemaining > normalEtr.etrHoursRemaining);
  assert.ok(inProgressEtr.etrHoursRemaining < normalEtr.etrHoursRemaining);
  assert.ok(onHoldEtr.etrHoursRemaining > normalEtr.etrHoursRemaining);
  assert.equal(inProgressEtr.etrQuality, 'Moderate');
  assert.equal(highWorkloadEtr.exceedsSla, true);
  assert.equal(highWorkloadEtr.delayStatus, 'At risk of delay');
});

test('Synthetic demo records are NEVER used as genuine historical ETR statistics', () => {
  const syntheticCompleted = Array.from({ length: 10 }, (_, idx) =>
    makeComplaint({
      complaintId: `DEMO-DONE-${idx}`,
      status: 'Resolved',
      isDemoData: true,
      submittedAt: '2026-12-01T08:00:00.000Z',
      resolvedAt: '2026-12-01T14:00:00.000Z',
    })
  );

  const histFromDemo = getGenuineHistoricalAverageHours('Water', 'High', syntheticCompleted, 5);
  assert.equal(histFromDemo, null);

  const genuineCompleted = syntheticCompleted.map((c) => ({ ...c, isDemoData: false }));
  const histFromGenuine = getGenuineHistoricalAverageHours('Water', 'High', genuineCompleted, 5);
  assert.ok(histFromGenuine !== null);
  assert.equal(histFromGenuine.avgHours, 6);
  assert.equal(histFromGenuine.sampleSize, 10);
});

test('Critical complaints trigger immediate escalation without waiting for SLA and deduplicate', () => {
  const criticalComplaint = makeComplaint({
    complaintId: 'CMP-CRIT-1',
    severity: 'Critical',
    publicHealthSafetyRisk: true,
    submittedAt: '2026-12-07T10:00:00.000Z',
  });

  const candidate = evaluateAutoEscalation(
    criticalComplaint,
    [],
    baseConfig,
    new Date('2026-12-07T10:05:00.000Z')
  );
  assert.ok(candidate !== null);
  assert.equal(candidate.triggerType, 'critical_auto');
  assert.equal(candidate.fromLevel, 'ward');
  assert.equal(candidate.toLevel, 'municipal');

  const esc = createEscalationRecord({
    complaint: criticalComplaint,
    fromLevel: candidate.fromLevel,
    toLevel: candidate.toLevel,
    reason: candidate.reason,
    triggerType: candidate.triggerType,
    initiatedByName: 'Auto Escalation Engine',
    initiatedByRole: 'System',
    breachKey: candidate.breachKey,
    officers: demoOfficers,
    config: baseConfig,
  });

  // Duplicate check: same breachKey must NOT re-trigger
  const secondCheck = evaluateAutoEscalation(
    criticalComplaint,
    [esc],
    baseConfig,
    new Date('2026-12-07T10:10:00.000Z')
  );
  assert.equal(secondCheck, null);
});

test('SLA response breach triggers escalation and hierarchy advances properly', () => {
  assert.equal(getNextEscalationLevel('ward'), 'municipal');
  assert.equal(getNextEscalationLevel('municipal'), 'district');
  assert.equal(getNextEscalationLevel('district'), 'state');
  assert.equal(getNextEscalationLevel('state'), 'state');

  const overdueHigh = makeComplaint({
    complaintId: 'CMP-HIGH-SLA',
    severity: 'High',
    status: 'Submitted',
    submittedAt: '2026-12-06T00:00:00.000Z',
  });

  const candidate = evaluateAutoEscalation(
    overdueHigh,
    [],
    baseConfig,
    new Date('2026-12-07T10:00:00.000Z')
  );
  assert.ok(candidate !== null);
  assert.equal(candidate.triggerType, 'sla_response_breach');
});

test('Unauthorized roles cannot access private citizen or officer contact details', () => {
  const officer = demoOfficers[0];

  const citizenViewOfOfficer = getRedactedOfficerContact(officer, 'citizen', null);
  assert.equal(citizenViewOfOfficer.isRedacted, true);
  assert.ok(!citizenViewOfOfficer.mobile.includes('90000'));

  const adminViewOfOfficer = getRedactedOfficerContact(officer, 'admin', null);
  assert.equal(adminViewOfOfficer.isRedacted, false);
  assert.equal(adminViewOfOfficer.mobile, '+91-90000-11111');

  const otherCitizenView = getRedactedCitizenContact(demoCitizen, 'citizen', 'CIT-OTHER');
  assert.equal(otherCitizenView.isRedacted, true);
  assert.ok(!otherCitizenView.email.includes('anitha'));

  const wardOfficerViewOfCitizen = getRedactedCitizenContact(demoCitizen, 'ward_officer', null);
  assert.equal(wardOfficerViewOfCitizen.isRedacted, true);

  const selfCitizenView = getRedactedCitizenContact(demoCitizen, 'citizen', demoCitizen.citizenId);
  assert.equal(selfCitizenView.isRedacted, false);
  assert.equal(selfCitizenView.email, demoCitizen.email);
});

test('Department routing, priority scoring, surge detection, and escalation dashboard metrics', () => {
  const assigned = autoAssignInitialOfficer(
    'Water Supply',
    'Ward 14',
    'Vijayawada Central',
    demoOfficers
  );
  assert.equal(assigned?.fullName, 'Ramesh Rao (DEMO)');

  const priority = computePriorityScore({
    severity: 'Critical',
    publicHealthSafetyRisk: true,
    isEscalated: true,
    wardActiveSameCategoryCount: 3,
    isOverdue: false,
  });
  assert.equal(priority.score, 100);

  const c1 = makeComplaint({ complaintId: 'CMP-S1', isEscalated: true });
  const c2 = makeComplaint({ complaintId: 'CMP-S2', isEscalated: false });
  const surges = detectEarlyWarningSurges([c1, c2]);
  assert.equal(surges.length, 1);
  assert.equal(surges[0].activeCount, 2);

  const escRec: EscalationRecord = {
    escalationId: 'ESC-1',
    complaintId: 'CMP-S1',
    ownerUid: demoCitizen.uid,
    department: 'Water Supply',
    district: 'NTR District',
    municipality: 'Vijayawada Central',
    ward: 'Ward 14',
    fromLevel: 'ward',
    toLevel: 'municipal',
    reason: 'SLA breached',
    triggerType: 'sla_resolution_breach',
    initiatedByName: 'System',
    initiatedByRole: 'Auto',
    receivingOfficerId: 'OFF-DEMO-02',
    receivingOfficerName: 'Padmavathi Devi (DEMO)',
    receivingOfficerDesignation: 'Municipal Commissioner',
    status: 'Acknowledged',
    createdAt: '2026-12-07T06:00:00.000Z',
    acknowledgedAt: '2026-12-07T08:00:00.000Z',
    ackDueAt: '2026-12-07T14:00:00.000Z',
    currentAction: 'Field crew dispatched',
    breachKey: 'CMP-S1:sla_resolution_breach:municipal',
    isDemoData: true,
  };

  const metrics = computeEscalationDashboardMetrics([c1, c2], [escRec]);
  assert.equal(metrics.totalEscalatedComplaints, 1);
  assert.equal(metrics.acknowledgedEscalations, 1);
  assert.equal(metrics.averageAckHours, 2);
});

test('Production security helpers neutralize CSV formulas, validate uploads, and sanitize Firestore URLs', () => {
  // Formula injection protection
  assert.equal(escapeCsvCell('=CMD|"/C calc"!A0'), '"\'=CMD|""/C calc""!A0"');
  assert.equal(escapeCsvCell('+1-800-555'), '"\'+1-800-555"');
  assert.equal(escapeCsvCell('Normal text'), '"Normal text"');

  const csv = buildComplaintsCsv([makeComplaint({ title: '=HYPERLINK("http://evil")' })]);
  assert.ok(csv.includes('Complaint ID'));
  assert.ok(!csv.includes(',"=HYPERLINK'));

  // File upload MIME & size guard
  assert.equal(validateEvidenceImageFile({ type: 'image/jpeg', size: 1024 }).valid, true);
  assert.equal(validateEvidenceImageFile({ type: 'image/svg+xml', size: 500 }).valid, false);
  assert.equal(validateEvidenceImageFile({ type: 'image/png', size: 5 * 1024 * 1024 }).valid, false);

  // Firestore photo URL sanitization blocks base64 blobs and javascript: URLs
  const sanitized = sanitizePhotoUrlsForFirestore([
    '/src/assets/images/evidence_water_leak.jpg',
    'https://storage.googleapis.com/civicpulse/photo1.jpg',
    'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD',
    'javascript:alert(1)',
  ]);
  assert.equal(sanitized.length, 2);
  assert.ok(sanitized.every((u) => !u.startsWith('data:') && !u.startsWith('javascript:')));

  // Readiness checklist and 9-collection schema inventory integrity
  assert.equal(FIRESTORE_SCHEMA_INVENTORY.length, 9);
  assert.ok(DEFAULT_READINESS_CHECKLIST.length >= 10);
});
