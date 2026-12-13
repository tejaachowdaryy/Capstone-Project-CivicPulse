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
  routeAuthorityByLocation,
  routeDepartmentForCategory,
} from './priorityAndSurgeEngine';
import { DEMO_OFFICERS } from '../data/demoSeed';
import {
  buildPincodeResultFromRemote,
  extractIndianPincodeFromText,
  getDistrictNames,
  getMandalsForDistrict,
  getPincodeForLocation,
  getVillagesForMandal,
  isValidIndianPincode,
  lookupLocalPincode,
} from '../data/jurisdictionDirectory';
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
  deriveTitleFromTranscript,
  escapeCsvCell,
  FIRESTORE_SCHEMA_INVENTORY,
  formatRecordingDuration,
  normalizeAudioMimeType,
  sanitizePhotoUrlsForFirestore,
  validateAudioInputFile,
  validateEvidenceImageFile,
} from '../utils/exportAndSecurity';
import {
  getSpeechRecognitionLang,
  mergeSpokenTranscript,
} from '../utils/voiceAccessibility';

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

  // Readiness checklist and 10-collection schema inventory integrity
  assert.equal(FIRESTORE_SCHEMA_INVENTORY.length, 10);
  assert.ok(DEFAULT_READINESS_CHECKLIST.length >= 10);
});

test('Audio-to-text validation normalizes codec MIME types, enforces limits, and derives clean titles', () => {
  assert.equal(normalizeAudioMimeType('audio/webm;codecs=opus'), 'audio/webm');
  assert.equal(normalizeAudioMimeType('audio/x-wav'), 'audio/wav');
  assert.equal(normalizeAudioMimeType('audio/x-m4a'), 'audio/mp4');
  assert.equal(normalizeAudioMimeType('', 'grievance_note.mp3'), 'audio/mpeg');
  assert.equal(normalizeAudioMimeType('application/javascript', 'evil.js'), null);

  assert.equal(
    validateAudioInputFile({ type: 'audio/webm;codecs=opus', size: 120_000 }).valid,
    true
  );
  assert.equal(
    validateAudioInputFile({ type: 'audio/mpeg', size: 9 * 1024 * 1024 }).valid,
    false
  );
  assert.equal(
    validateAudioInputFile({ type: 'text/plain', size: 500, name: 'script.txt' }).valid,
    false
  );

  assert.equal(formatRecordingDuration(0), '00:00');
  assert.equal(formatRecordingDuration(75), '01:15');

  const derived = deriveTitleFromTranscript(
    'Burst drinking water pipe near Ward 14 school since morning. Water is flooding the lane.'
  );
  assert.equal(derived, 'Burst drinking water pipe near Ward 14 school since morning');
});

test('Voice-to-type accessibility helpers merge spoken transcripts cleanly', () => {
  assert.equal(getSpeechRecognitionLang('en'), 'en-IN');
  assert.equal(getSpeechRecognitionLang('te'), 'te-IN');

  assert.equal(mergeSpokenTranscript('', '  Water pipe broken  '), 'Water pipe broken');
  assert.equal(
    mergeSpokenTranscript('Water pipe broken', 'near Ward 14 school', 'append'),
    'Water pipe broken near Ward 14 school'
  );
  assert.equal(
    mergeSpokenTranscript('Old text', 'New spoken text', 'replace'),
    'New spoken text'
  );
});

test('PIN code directory, India Post parser, cascading dropdowns, and official authority routing', () => {
  assert.equal(isValidIndianPincode('520010'), true);
  assert.equal(isValidIndianPincode('012345'), false);
  assert.equal(isValidIndianPincode('52001'), false);

  assert.equal(
    extractIndianPincodeFromText('Patamata 2nd Lane, Vijayawada 520010'),
    '520010'
  );
  assert.equal(
    extractIndianPincodeFromText('Near Auto Nagar Bus Depot, PIN-520007, AP'),
    '520007'
  );
  assert.equal(extractIndianPincodeFromText('No postal code here 12345'), null);

  const local520010 = lookupLocalPincode('520010');
  assert.ok(local520010 !== null);
  assert.equal(local520010.district, 'NTR District');
  assert.equal(local520010.defaultMandal, 'Vijayawada Central');
  assert.equal(local520010.defaultVillage, 'Ward 14');

  const districts = getDistrictNames();
  assert.ok(districts.includes('NTR District'));
  assert.ok(districts.includes('Guntur District'));

  const mandals = getMandalsForDistrict('NTR District');
  assert.ok(mandals.includes('Ibrahimpatnam Mandal'));

  const villages = getVillagesForMandal('NTR District', 'Ibrahimpatnam Mandal');
  assert.ok(villages.some((v) => v.name === 'Ibrahimpatnam Village' && v.pincode === '521456'));
  assert.equal(
    getPincodeForLocation('NTR District', 'Ibrahimpatnam Mandal', 'Ibrahimpatnam Village'),
    '521456'
  );

  // Remote India Post normalization for any Indian PIN code
  const remoteParsed = buildPincodeResultFromRemote('533001', [
    { Name: 'Kakinada H.O', Block: 'Kakinada Urban', District: 'East Godavari', State: 'Andhra Pradesh' },
    { Name: 'Sarpavaram', Block: 'Kakinada Rural', District: 'East Godavari', State: 'Andhra Pradesh' },
  ]);
  assert.ok(remoteParsed !== null);
  assert.equal(remoteParsed.district, 'East Godavari District');
  assert.equal(remoteParsed.source, 'india_post');
  assert.ok(remoteParsed.mandals.includes('Kakinada Urban'));

  // Official DB Authority Routing switches responsible officer dynamically by PIN code & jurisdiction
  const routeCentral = routeAuthorityByLocation({
    department: 'Water Supply',
    pincode: '520010',
    district: 'NTR District',
    municipality: 'Vijayawada Central',
    ward: 'Ward 14',
    officers: DEMO_OFFICERS,
  });
  assert.equal(routeCentral.officer?.fullName, 'Ramesh Babu G.');
  assert.equal(routeCentral.matchScope, 'Exact PIN & Ward/Village Match');
  assert.ok(Boolean(routeCentral.escalationChain.municipal || routeCentral.escalationChain.district));

  const routeEast = routeAuthorityByLocation({
    department: 'Water Supply',
    pincode: '520007',
    district: 'NTR District',
    municipality: 'Vijayawada East',
    ward: 'Ward 22 (Auto Nagar)',
    officers: DEMO_OFFICERS,
  });
  assert.equal(routeEast.officer?.fullName, 'B. Hymavathi');

  const routeIbrahimpatnam = routeAuthorityByLocation({
    department: 'Water Supply',
    pincode: '521456',
    district: 'NTR District',
    municipality: 'Ibrahimpatnam Mandal',
    ward: 'Ibrahimpatnam Village',
    officers: DEMO_OFFICERS,
  });
  assert.equal(routeIbrahimpatnam.officer?.fullName, 'T. Narasimha Rao');

  const routeGuntur = routeAuthorityByLocation({
    department: 'Roads & Buildings',
    pincode: '522002',
    district: 'Guntur District',
    municipality: 'Guntur Municipal Corporation',
    ward: 'Ward 12 (Brodipet)',
    officers: DEMO_OFFICERS,
  });
  assert.equal(routeGuntur.officer?.fullName, 'S. Ravi Kiran');
});

test('Zero-billing mobile number login helpers normalize Indian numbers, map auth email, and mask display', async () => {
  const {
    normalizeIndianMobile,
    formatIndianMobileDisplay,
    mobileToSyntheticAuthEmail,
    isSyntheticPhoneAuthEmail,
    extractMobileFromSyntheticEmail,
    formatAccountIdentifierForDisplay,
    resolveCredentialIdentifier,
  } = await import('../utils/phoneAuth');

  assert.equal(normalizeIndianMobile('9848012345'), '9848012345');
  assert.equal(normalizeIndianMobile('+91 98480-12345'), '9848012345');
  assert.equal(normalizeIndianMobile('09848012345'), '9848012345');
  assert.equal(normalizeIndianMobile('919848012345'), '9848012345');
  assert.equal(normalizeIndianMobile('1234567890'), null);
  assert.equal(normalizeIndianMobile('98480'), null);

  assert.equal(formatIndianMobileDisplay('9848012345'), '+91 98480 12345');

  const synthetic = mobileToSyntheticAuthEmail('+91-98480-12345');
  assert.equal(synthetic, '9848012345@phone.civicpulse.in');
  assert.equal(isSyntheticPhoneAuthEmail(synthetic), true);
  assert.equal(isSyntheticPhoneAuthEmail('citizen@example.com'), false);
  assert.equal(extractMobileFromSyntheticEmail(synthetic), '9848012345');

  assert.equal(
    formatAccountIdentifierForDisplay(synthetic),
    '+91 98480 12345 (Mobile Login)'
  );
  assert.equal(formatAccountIdentifierForDisplay('citizen@example.com'), 'citizen@example.com');

  const resolvedPhone = resolveCredentialIdentifier('+91 98480 12345');
  assert.equal(resolvedPhone.type, 'phone');
  if (resolvedPhone.type === 'phone') {
    assert.equal(resolvedPhone.authEmail, '9848012345@phone.civicpulse.in');
    assert.equal(resolvedPhone.mobile10, '9848012345');
  }

  const resolvedEmail = resolveCredentialIdentifier('Citizen@Example.com');
  assert.equal(resolvedEmail.type, 'email');
  if (resolvedEmail.type === 'email') {
    assert.equal(resolvedEmail.authEmail, 'citizen@example.com');
  }

  const resolvedBad = resolveCredentialIdentifier('555-123');
  assert.equal(resolvedBad.type, 'invalid');
});

test('Officer Desk jurisdiction scoping isolates ward, municipal, and district queues accurately', async () => {
  const {
    describeOfficerJurisdiction,
    filterComplaintsByOfficerScope,
    isComplaintInOfficerJurisdiction,
  } = await import('./priorityAndSurgeEngine');

  const vijayawadaWardOfficer = DEMO_OFFICERS.find((o) => o.pincode === '520010' && o.adminLevel === 'ward')!;
  const ibrahimpatnamMuniOfficer = DEMO_OFFICERS.find(
    (o) => o.adminLevel === 'municipal' && o.municipality === 'Ibrahimpatnam Mandal'
  )!;
  const ntrDistrictOfficer = DEMO_OFFICERS.find((o) => o.adminLevel === 'district' && o.district === 'NTR District')!;
  const gunturOfficer = DEMO_OFFICERS.find((o) => o.district === 'Guntur District')!;

  const cWard14 = makeComplaint({
    complaintId: 'CMP-W14',
    pincode: '520010',
    district: 'NTR District',
    municipality: 'Vijayawada Central',
    ward: 'Ward 14',
    assignedOfficerId: vijayawadaWardOfficer.officerId,
  });
  const cIbrahimpatnam = makeComplaint({
    complaintId: 'CMP-IBP',
    pincode: '521456',
    district: 'NTR District',
    municipality: 'Ibrahimpatnam Mandal',
    ward: 'Ibrahimpatnam Village',
    assignedOfficerId: 'OFF-OTHER',
  });
  const cGuntur = makeComplaint({
    complaintId: 'CMP-GNT',
    pincode: '522002',
    district: 'Guntur District',
    municipality: 'Guntur Municipal Corporation',
    ward: 'Ward 12 (Brodipet)',
    assignedOfficerId: gunturOfficer.officerId,
  });

  const all = [cWard14, cIbrahimpatnam, cGuntur];

  // Ward officer in Vijayawada Ward 14 sees only Ward 14 (not Ibrahimpatnam or Guntur)
  assert.equal(isComplaintInOfficerJurisdiction(cWard14, vijayawadaWardOfficer), true);
  assert.equal(isComplaintInOfficerJurisdiction(cIbrahimpatnam, vijayawadaWardOfficer), false);
  assert.equal(isComplaintInOfficerJurisdiction(cGuntur, vijayawadaWardOfficer), false);

  // District officer in NTR sees both Vijayawada & Ibrahimpatnam, NOT Guntur
  const ntrScoped = filterComplaintsByOfficerScope(all, ntrDistrictOfficer, 'MY_JURISDICTION');
  assert.deepEqual(
    ntrScoped.map((c) => c.complaintId),
    ['CMP-W14', 'CMP-IBP']
  );

  // Guntur officer sees only Guntur
  const gunturScoped = filterComplaintsByOfficerScope(all, gunturOfficer, 'MY_JURISDICTION');
  assert.deepEqual(
    gunturScoped.map((c) => c.complaintId),
    ['CMP-GNT']
  );

  // Municipal/Mandal officer in Ibrahimpatnam sees Ibrahimpatnam, NOT Vijayawada Central or Guntur
  assert.equal(isComplaintInOfficerJurisdiction(cIbrahimpatnam, ibrahimpatnamMuniOfficer), true);
  assert.equal(isComplaintInOfficerJurisdiction(cWard14, ibrahimpatnamMuniOfficer), false);
  assert.equal(isComplaintInOfficerJurisdiction(cGuntur, ibrahimpatnamMuniOfficer), false);

  // Assigned-to-me vs All Districts
  assert.equal(filterComplaintsByOfficerScope(all, vijayawadaWardOfficer, 'ASSIGNED_TO_ME').length, 1);
  assert.equal(filterComplaintsByOfficerScope(all, vijayawadaWardOfficer, 'ALL_DISTRICTS').length, 3);
  assert.ok(describeOfficerJurisdiction(vijayawadaWardOfficer).includes('520010'));
});

test('Officer hierarchy engine builds District -> Municipal -> Ward tree and resolves chain of command', async () => {
  const {
    OFFICER_HIERARCHY_TIERS_TOP_DOWN,
    buildDistrictOfficerHierarchy,
    buildOfficerCommandChain,
    getDirectReports,
    resolveImmediateSupervisor,
  } = await import('./officerHierarchyEngine');

  assert.deepEqual(
    OFFICER_HIERARCHY_TIERS_TOP_DOWN.map((t) => t.level),
    ['state', 'district', 'municipal', 'ward']
  );

  // Build full tree across all seeded districts
  const trees = buildDistrictOfficerHierarchy(DEMO_OFFICERS);
  assert.equal(trees.length, 2);
  const gunturTree = trees.find((t) => t.district === 'Guntur District');
  const ntrTree = trees.find((t) => t.district === 'NTR District');
  assert.ok(gunturTree && ntrTree);
  assert.equal(ntrTree.districtOfficers.length, 1);
  assert.equal(gunturTree.districtOfficers.length, 1);
  assert.ok(ntrTree.municipalityBranches.length >= 2);
  assert.ok(gunturTree.municipalityBranches.length >= 2);

  // District filter isolates single district
  const filteredNtr = buildDistrictOfficerHierarchy(DEMO_OFFICERS, { districtFilter: 'NTR District' });
  assert.equal(filteredNtr.length, 1);
  assert.equal(filteredNtr[0].district, 'NTR District');

  // Ward officer in Vijayawada Central reports to Vijayawada Municipal Commissioner, who reports to NTR District Officer
  const wardWaterOfficer = DEMO_OFFICERS.find((o) => o.officerId === 'OFF-DEMO-201')!;
  const muniCommissioner = DEMO_OFFICERS.find((o) => o.officerId === 'OFF-DEMO-206')!;
  const districtOfficer = DEMO_OFFICERS.find((o) => o.officerId === 'OFF-DEMO-207')!;

  assert.equal(
    resolveImmediateSupervisor(wardWaterOfficer, DEMO_OFFICERS)?.officerId,
    muniCommissioner.officerId
  );
  assert.equal(
    resolveImmediateSupervisor(muniCommissioner, DEMO_OFFICERS)?.officerId,
    districtOfficer.officerId
  );
  assert.equal(resolveImmediateSupervisor(districtOfficer, DEMO_OFFICERS), null);

  // Guntur Ward officer reports to Guntur Municipal Commissioner, NOT NTR District
  const gunturWardOfficer = DEMO_OFFICERS.find((o) => o.officerId === 'OFF-DEMO-203')!;
  const gunturMuniSup = resolveImmediateSupervisor(gunturWardOfficer, DEMO_OFFICERS);
  assert.equal(gunturMuniSup?.district, 'Guntur District');
  assert.equal(gunturMuniSup?.adminLevel, 'municipal');

  // Direct reports & command chain
  const muniDirects = getDirectReports(muniCommissioner, DEMO_OFFICERS);
  assert.ok(muniDirects.some((o) => o.officerId === wardWaterOfficer.officerId));

  const chain = buildOfficerCommandChain(wardWaterOfficer, DEMO_OFFICERS);
  assert.equal(chain.tier.code, 'L1');
  assert.equal(chain.supervisor?.officerId, muniCommissioner.officerId);
  assert.equal(chain.escalationSteps.length, 4);
  assert.equal(chain.escalationSteps[2].officer?.officerId, districtOfficer.officerId);
});

test('Officers can only alter complaints in their own jurisdiction, while viewing and escalating other jurisdictions', async () => {
  const { getOfficerComplaintPermissions } = await import('./priorityAndSurgeEngine');

  const ntrWardOfficer = DEMO_OFFICERS.find((o) => o.pincode === '520010' && o.adminLevel === 'ward')!;
  const gunturWardOfficer = DEMO_OFFICERS.find((o) => o.pincode === '522002' && o.adminLevel === 'ward')!;

  const ntrComplaint = makeComplaint({
    complaintId: 'CMP-NTR-1',
    pincode: '520010',
    district: 'NTR District',
    municipality: 'Vijayawada Central',
    ward: 'Ward 14',
    assignedOfficerId: ntrWardOfficer.officerId,
  });

  const gunturComplaint = makeComplaint({
    complaintId: 'CMP-GNT-1',
    pincode: '522002',
    district: 'Guntur District',
    municipality: 'Guntur Municipal Corporation',
    ward: 'Ward 12 (Brodipet)',
    assignedOfficerId: gunturWardOfficer.officerId,
  });

  // Same-jurisdiction officer: can view, alter status (On Hold / Resolved), and escalate
  const ownPerms = getOfficerComplaintPermissions(ntrComplaint, ntrWardOfficer, 'ward_officer');
  assert.equal(ownPerms.isSameJurisdiction, true);
  assert.equal(ownPerms.canView, true);
  assert.equal(ownPerms.canMutateStatus, true);
  assert.equal(ownPerms.canEscalate, true);
  assert.equal(ownPerms.restrictionReason, null);

  // Cross-district officer: can view and escalate, CANNOT alter status (mark resolved / on hold)
  const crossPerms = getOfficerComplaintPermissions(gunturComplaint, ntrWardOfficer, 'ward_officer');
  assert.equal(crossPerms.isSameJurisdiction, false);
  assert.equal(crossPerms.canView, true);
  assert.equal(crossPerms.canMutateStatus, false);
  assert.equal(crossPerms.canEscalate, true);
  assert.ok(crossPerms.restrictionReason && crossPerms.restrictionReason.includes('Guntur District'));

  // Admin can alter complaints across any jurisdiction
  const adminPerms = getOfficerComplaintPermissions(gunturComplaint, ntrWardOfficer, 'admin');
  assert.equal(adminPerms.canMutateStatus, true);
  assert.equal(adminPerms.canEscalate, true);
});

test('Live Data Only mode strips all demo alerts and demo audit logs while preserving real live alerts', async () => {
  const { filterAuditLogsForLiveMode, filterNotificationsForLiveMode } = await import(
    './priorityAndSurgeEngine'
  );

  const demoCmp = makeComplaint({ complaintId: 'CMP-2026-1041', isDemoData: true });
  const liveCmp = makeComplaint({ complaintId: 'CMP-2026-8801', isDemoData: false });

  const mixedNotifications = [
    {
      notificationId: 'NOTIF-DEMO-1',
      recipientRole: 'municipal_officer' as const,
      recipientOfficerId: 'OFF-DEMO-206',
      complaintId: 'CMP-2026-1041',
      title: 'Demo seeded alert',
      message: 'Demo message',
      severity: 'critical' as const,
      read: false,
      createdAt: '2026-12-08T01:00:00.000Z',
    },
    {
      notificationId: 'NOTIF-1733660000',
      recipientRole: 'citizen' as const,
      complaintId: 'CMP-2026-1041',
      title: 'Action on demo complaint',
      message: 'Triggered from demo record',
      severity: 'info' as const,
      read: false,
      createdAt: '2026-12-08T02:00:00.000Z',
    },
    {
      notificationId: 'NOTIF-1733669999',
      recipientRole: 'citizen' as const,
      complaintId: 'CMP-2026-8801',
      title: 'Live grievance accepted',
      message: 'Your real complaint was accepted',
      severity: 'info' as const,
      read: false,
      createdAt: '2026-12-08T03:00:00.000Z',
      isDemoData: false,
    },
  ];

  // Demo mode shows all 3
  assert.equal(
    filterNotificationsForLiveMode(mixedNotifications, [demoCmp, liveCmp], false).length,
    3
  );

  // Live Data Only mode keeps ONLY the real live alert
  const liveOnly = filterNotificationsForLiveMode(mixedNotifications, [demoCmp, liveCmp], true);
  assert.equal(liveOnly.length, 1);
  assert.equal(liveOnly[0].notificationId, 'NOTIF-1733669999');

  // Audit logs filtering
  const logs = [
    {
      logId: 'AUD-DEMO-001',
      timestamp: '2026-12-07T06:00:00.000Z',
      actorUid: 'demo-admin',
      actorName: 'Demo Admin',
      actorRole: 'Administrator',
      section: 'ETR',
      summary: 'Seeded',
    },
    {
      logId: 'AUD-LIVE-1',
      timestamp: '2026-12-08T04:00:00.000Z',
      actorUid: 'real-admin-uid',
      actorName: 'Real Admin',
      actorRole: 'Administrator',
      section: 'SLA',
      summary: 'Updated SLA',
      isDemoData: false,
    },
  ];
  assert.equal(filterAuditLogsForLiveMode(logs, true).length, 1);
  assert.equal(filterAuditLogsForLiveMode(logs, true)[0].logId, 'AUD-LIVE-1');
});

test('Role portal access enforces strict citizen vs officer vs admin separation and disables role switching', async () => {
  const { getRolePortalAccess, resolveOfficerViewerRole } = await import(
    './priorityAndSurgeEngine'
  );

  // Citizen: Citizen Portal + read-only Officer Works, Escalations, Directory; can file complaints; no Governance; no role switching
  const citizenAccess = getRolePortalAccess('citizen');
  assert.deepEqual(citizenAccess.allowedSections, ['citizen', 'officer', 'escalations', 'directory']);
  assert.equal(citizenAccess.defaultSection, 'citizen');
  assert.equal(citizenAccess.canFileComplaint, true);
  assert.equal(citizenAccess.canSwitchRoles, false);
  assert.equal(citizenAccess.canSwitchOfficerDesk, false);
  assert.equal(citizenAccess.canBrowsePublicOfficerWorks, true);
  assert.equal(citizenAccess.canViewAdminDirectoryTabs, false);

  // Officers (L1, L2, L3): Officer Desk + Escalations + Directory;
  // CANNOT file citizen complaints, CANNOT open Citizen Portal or Governance, CANNOT switch roles
  for (const role of ['ward_officer', 'municipal_officer', 'district_officer'] as const) {
    const offAccess = getRolePortalAccess(role);
    assert.deepEqual(offAccess.allowedSections, ['officer', 'escalations', 'directory']);
    assert.equal(offAccess.defaultSection, 'officer');
    assert.equal(offAccess.canFileComplaint, false);
    assert.equal(offAccess.canSwitchRoles, false);
    assert.equal(offAccess.canSwitchOfficerDesk, false);
    assert.equal(offAccess.canViewAdminDirectoryTabs, false);
  }

  // Admin (L4): Governance + Directory + Escalations + Officer Desk oversight;
  // CANNOT file citizen complaints or open Citizen Portal; no role switching
  const adminAccess = getRolePortalAccess('admin');
  assert.deepEqual(adminAccess.allowedSections, ['admin', 'directory', 'escalations', 'officer']);
  assert.equal(adminAccess.defaultSection, 'admin');
  assert.equal(adminAccess.canFileComplaint, false);
  assert.equal(adminAccess.canSwitchRoles, false);
  assert.equal(adminAccess.canSwitchOfficerDesk, true);
  assert.equal(adminAccess.canViewAdminDirectoryTabs, true);

  // Officer tier mapping
  assert.equal(resolveOfficerViewerRole('ward'), 'ward_officer');
  assert.equal(resolveOfficerViewerRole('municipal'), 'municipal_officer');
  assert.equal(resolveOfficerViewerRole('district'), 'district_officer');
  assert.equal(resolveOfficerViewerRole('state'), 'admin');
});

test('Same-village / area complaints are visible to all citizens in that area and supervised by L1->L2->L3 officers', async () => {
  const { filterComplaintsForCitizenScope, resolveAreaSupervisionChain } = await import(
    './priorityAndSurgeEngine'
  );
  const { DEMO_OFFICERS } = await import('../data/demoSeed');

  const villagerA = {
    citizenId: 'CIT-VILL-A',
    uid: 'uid-vill-a',
    ward: 'Ward 14',
    municipality: 'Vijayawada Central',
    district: 'NTR District',
    pincode: '520010',
  };

  const villagerAComplaint = makeComplaint({
    complaintId: 'CMP-V1',
    ownerUid: 'uid-vill-a',
    citizenId: 'CIT-VILL-A',
    ward: 'Ward 14',
    municipality: 'Vijayawada Central',
    district: 'NTR District',
    pincode: '520010',
  });
  const neighborComplaintSameVillage = makeComplaint({
    complaintId: 'CMP-V2',
    ownerUid: 'uid-vill-b',
    citizenId: 'CIT-VILL-B',
    ward: 'Ward 14',
    municipality: 'Vijayawada Central',
    district: 'NTR District',
    pincode: '520010',
  });
  const sameDistrictOtherWard = makeComplaint({
    complaintId: 'CMP-V3',
    ownerUid: 'uid-other-ward',
    citizenId: 'CIT-OTHER-W',
    ward: 'Ibrahimpatnam Village',
    municipality: 'Ibrahimpatnam Mandal',
    district: 'NTR District',
    pincode: '521456',
  });
  const otherDistrictComplaint = makeComplaint({
    complaintId: 'CMP-G1',
    ownerUid: 'uid-guntur',
    citizenId: 'CIT-GUNTUR',
    ward: 'Brodipet Ward 4',
    municipality: 'Guntur Municipal Corporation',
    district: 'Guntur District',
    pincode: '522002',
  });

  const all = [
    villagerAComplaint,
    neighborComplaintSameVillage,
    sameDistrictOtherWard,
    otherDistrictComplaint,
  ];

  // MY_COMPLAINTS: only villagerA's own
  assert.deepEqual(
    filterComplaintsForCitizenScope(all, villagerA, 'MY_COMPLAINTS').map((c) => c.complaintId),
    ['CMP-V1']
  );

  // MY_AREA: BOTH villagerA and neighbor in the same village/ward/PIN can see each other's issues
  assert.deepEqual(
    filterComplaintsForCitizenScope(all, villagerA, 'MY_AREA').map((c) => c.complaintId),
    ['CMP-V1', 'CMP-V2']
  );

  // MY_DISTRICT: all NTR District complaints, excluding Guntur District
  assert.deepEqual(
    filterComplaintsForCitizenScope(all, villagerA, 'MY_DISTRICT').map((c) => c.complaintId),
    ['CMP-V1', 'CMP-V2', 'CMP-V3']
  );

  // Supervision chain resolves Village/Ward Head (L1) -> Municipal (L2) -> District (L3)
  const chain = resolveAreaSupervisionChain(villagerA, DEMO_OFFICERS);
  assert.ok(chain.villageHeadOfficers.length >= 1);
  assert.equal(chain.municipalOfficer?.adminLevel, 'municipal');
  assert.equal(chain.districtOfficer?.adminLevel, 'district');
  assert.equal(chain.districtOfficer?.district, 'NTR District');
});

test('Real-Time Data Only turns off EVERY demo citizen, officer, complaint, escalation, alert, and audit log', async () => {
  const {
    filterCitizensForLiveMode,
    filterOfficersForLiveMode,
    filterComplaintsForLiveMode,
    filterEscalationsForLiveMode,
    filterNotificationsForLiveMode,
    filterAuditLogsForLiveMode,
  } = await import('./priorityAndSurgeEngine');
  const { buildInitialDemoState, DEMO_CITIZENS, DEMO_OFFICERS } = await import('../data/demoSeed');

  const demoSeed = buildInitialDemoState();

  const liveCitizen: CitizenProfile = {
    citizenId: 'CIT-LIVE-01',
    uid: 'firebase-uid-citizen-1',
    fullName: 'Kiran Kumar',
    preferredLanguage: 'en',
    pincode: '520010',
    district: 'NTR District',
    municipality: 'Vijayawada Central',
    ward: 'Ward 14',
    registrationDate: '2026-12-10',
    email: 'kiran@example.com',
    mobile: '+91-9848011223',
    isDemoData: false,
  };

  const liveOfficer: OfficerProfile = {
    officerId: 'OFF-LIVE-01',
    employeeId: 'AP-2026-001',
    uid: 'firebase-uid-officer-1',
    fullName: 'Smt. Lavanya Devi',
    designation: 'Ward Officer',
    department: 'Water Supply',
    adminLevel: 'ward',
    pincode: '520010',
    district: 'NTR District',
    municipality: 'Vijayawada Central',
    ward: 'Ward 14',
    privateContact: { email: 'lavanya@gov.in', mobile: '+91-9848099999', officePhone: '0866-222222' },
    active: true,
    isDemoData: false,
  };

  const liveComplaint = makeComplaint({
    complaintId: 'CMP-LIVE-9001',
    ownerUid: 'firebase-uid-citizen-1',
    citizenId: 'CIT-LIVE-01',
    isDemoData: false,
  });

  const liveEscalation: EscalationRecord = {
    escalationId: 'ESC-LIVE-9001',
    complaintId: 'CMP-LIVE-9001',
    ownerUid: 'firebase-uid-citizen-1',
    department: liveComplaint.department,
    district: liveComplaint.district,
    municipality: liveComplaint.municipality,
    ward: liveComplaint.ward,
    fromLevel: 'ward',
    toLevel: 'municipal',
    reason: 'Real SLA escalation',
    triggerType: 'sla_response_breach',
    initiatedByName: 'CivicPulse Escalation Engine',
    initiatedByRole: 'System Policy',
    receivingOfficerId: 'OFF-LIVE-01',
    receivingOfficerName: 'Smt. Lavanya Devi',
    receivingOfficerDesignation: 'Ward Officer',
    status: 'Pending',
    createdAt: '2026-12-10T10:00:00.000Z',
    ackDueAt: '2026-12-10T16:00:00.000Z',
    currentAction: 'Pending review',
    breachKey: 'CMP-LIVE-9001:sla_response_breach:municipal',
    isDemoData: false,
  };

  // With only demo data and liveDataOnly = true, EVERY collection is 0
  assert.equal(filterCitizensForLiveMode(DEMO_CITIZENS, true).length, 0);
  assert.equal(filterOfficersForLiveMode(DEMO_OFFICERS, true).length, 0);
  assert.equal(filterComplaintsForLiveMode(demoSeed.complaints, true).length, 0);
  assert.equal(filterEscalationsForLiveMode(demoSeed.escalations, demoSeed.complaints, true).length, 0);
  assert.equal(filterNotificationsForLiveMode(demoSeed.notifications, demoSeed.complaints, true).length, 0);
  assert.equal(filterAuditLogsForLiveMode(demoSeed.auditLogs, true).length, 0);

  // With mixed demo + live data and liveDataOnly = true, ONLY live records remain
  assert.deepEqual(
    filterCitizensForLiveMode([...DEMO_CITIZENS, liveCitizen], true).map((c) => c.citizenId),
    ['CIT-LIVE-01']
  );
  assert.deepEqual(
    filterOfficersForLiveMode([...DEMO_OFFICERS, liveOfficer], true).map((o) => o.officerId),
    ['OFF-LIVE-01']
  );
  assert.deepEqual(
    filterComplaintsForLiveMode([...demoSeed.complaints, liveComplaint], true).map((c) => c.complaintId),
    ['CMP-LIVE-9001']
  );
  assert.deepEqual(
    filterEscalationsForLiveMode(
      [...demoSeed.escalations, liveEscalation],
      [...demoSeed.complaints, liveComplaint],
      true
    ).map((e) => e.escalationId),
    ['ESC-LIVE-9001']
  );

  // When liveDataOnly = false, demo records remain visible for sandbox exploration
  assert.equal(filterCitizensForLiveMode(DEMO_CITIZENS, false).length, DEMO_CITIZENS.length);
  assert.equal(filterOfficersForLiveMode(DEMO_OFFICERS, false).length, DEMO_OFFICERS.length);
});
