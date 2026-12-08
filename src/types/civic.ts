export type Language = 'en' | 'te';

export type ComplaintCategory = 'Road' | 'Water' | 'Sanitation' | 'Waste';

export type Severity = 'Low' | 'Medium' | 'High' | 'Critical';

export type Department =
  | 'Roads & Buildings'
  | 'Water Supply'
  | 'Sanitation'
  | 'Solid Waste Management'
  | 'General Administration';

export type AdminLevel = 'ward' | 'municipal' | 'district' | 'state';

export type ComplaintStatus =
  | 'Submitted'
  | 'Accepted'
  | 'Assigned'
  | 'In Progress'
  | 'On Hold'
  | 'Resolved'
  | 'Closed'
  | 'Reopened';

export type EstimateQuality = 'Preliminary' | 'Moderate' | 'Data-supported';

export type DelayStatus = 'On track' | 'At risk of delay' | 'Overdue';

export type EscalationTrigger =
  | 'critical_auto'
  | 'sla_response_breach'
  | 'sla_resolution_breach'
  | 'etr_exceeds_sla'
  | 'officer_manual'
  | 'citizen_request';

export type EscalationStatus = 'Pending' | 'Acknowledged' | 'Resolved';

export type ViewerRole =
  | 'citizen'
  | 'ward_officer'
  | 'municipal_officer'
  | 'district_officer'
  | 'admin';

export interface CitizenProfile {
  citizenId: string;
  uid: string;
  fullName: string;
  email: string;
  mobile?: string;
  preferredLanguage: Language;
  pincode?: string;
  district: string;
  municipality: string;
  ward: string;
  registrationDate: string;
  isDemoData: boolean;
}

export interface OfficerProfile {
  officerId: string;
  employeeId: string;
  uid: string;
  fullName: string;
  designation: string;
  department: Department;
  adminLevel: AdminLevel;
  pincode?: string;
  district: string;
  municipality: string;
  ward?: string;
  privateContact: {
    email: string;
    mobile: string;
    officePhone: string;
  };
  active: boolean;
  isDemoData: boolean;
}

export type OfficerVerificationStatus = 'Pending Verification' | 'Approved' | 'Rejected';

export interface OfficerRegistrationRequest {
  applicationId: string;
  uid: string;
  fullName: string;
  employeeId: string;
  designation: string;
  department: Department;
  adminLevel: AdminLevel;
  pincode: string;
  district: string;
  municipality: string;
  ward?: string;
  email: string;
  mobile: string;
  officePhone: string;
  status: OfficerVerificationStatus;
  submittedAt: string;
  reviewedByName?: string;
  reviewedAt?: string;
}

export interface AuthorityRoutingMatch {
  officer: OfficerProfile | null;
  matchScope:
    | 'Exact PIN & Ward/Village Match'
    | 'Exact Ward/Village & Department Match'
    | 'PIN Code Jurisdiction Match'
    | 'Mandal / Municipal Authority Match'
    | 'District Authority Match'
    | 'Department Queue Fallback'
    | 'Unassigned — Admin Queue';
  department: Department;
  escalationChain: {
    ward?: OfficerProfile | null;
    municipal?: OfficerProfile | null;
    district?: OfficerProfile | null;
  };
}

export interface TimelineEvent {
  id: string;
  timestamp: string;
  type:
    | 'submitted'
    | 'ai_triage'
    | 'accepted'
    | 'assigned'
    | 'status_change'
    | 'inspection'
    | 'hold'
    | 'escalation'
    | 'escalation_ack'
    | 'etr_update'
    | 'resolved'
    | 'feedback'
    | 'reopened';
  title: string;
  description: string;
  actorName: string;
  actorRole: string;
  metadata?: {
    fromLevel?: AdminLevel;
    toLevel?: AdminLevel;
    receivingOfficerName?: string;
    escalationReason?: string;
    currentAction?: string;
    previousEtr?: string;
    newEtr?: string;
  };
}

export interface EtrHistoryEntry {
  id: string;
  timestamp: string;
  previousEtrDate: string | null;
  newEtrDate: string;
  previousHoursRemaining: number | null;
  newHoursRemaining: number;
  quality: EstimateQuality;
  reason: string;
  triggeredBy: string;
}

export interface CitizenFeedback {
  confirmedResolved: boolean;
  rating: number;
  comment: string;
  submittedAt: string;
}

export interface AiTriageResult {
  category: ComplaintCategory;
  severity: Severity;
  department: Department;
  publicHealthSafetyRisk: boolean;
  explainabilitySummary: string;
  teluguSummary?: string;
  suggestedActions: string[];
  confidenceLabel: string;
  source: 'gemini' | 'rule_assisted';
}

export interface Complaint {
  complaintId: string;
  ownerUid: string;
  citizenId: string;
  citizenName: string;
  title: string;
  description: string;
  language: Language;
  category: ComplaintCategory;
  severity: Severity;
  publicHealthSafetyRisk: boolean;
  priorityScore: number;
  priorityExplanation: string;
  department: Department;
  pincode?: string;
  district: string;
  municipality: string;
  ward: string;
  locality: string;
  assignedOfficerId?: string;
  assignedOfficerName?: string;
  assignedOfficerDesignation?: string;
  fieldStaffName?: string;
  status: ComplaintStatus;
  escalationLevel: AdminLevel;
  isEscalated: boolean;
  requiresImmediateSafetyReview: boolean;
  submittedAt: string;
  acceptedAt?: string;
  resolvedAt?: string;
  updatedAt: string;
  slaResponseDeadline: string;
  slaResolutionDeadline: string;
  etrDate: string;
  etrHoursRemaining: number;
  etrQuality: EstimateQuality;
  etrFactors: string[];
  etrIsIllustrative: boolean;
  etrLastRecalculatedAt: string;
  delayStatus: DelayStatus;
  onHoldReason?: string;
  inspectionAdditionalHours?: number;
  followUpCount: number;
  latestUpdate: string;
  evidencePhotos: string[];
  resolutionPhotos: string[];
  aiTriage?: AiTriageResult;
  citizenFeedback?: CitizenFeedback;
  timeline: TimelineEvent[];
  etrHistory: EtrHistoryEntry[];
  isDemoData: boolean;
}

export interface EscalationRecord {
  escalationId: string;
  complaintId: string;
  ownerUid: string;
  department: Department;
  district: string;
  municipality: string;
  ward: string;
  fromLevel: AdminLevel;
  toLevel: AdminLevel;
  reason: string;
  triggerType: EscalationTrigger;
  initiatedByName: string;
  initiatedByRole: string;
  receivingOfficerId: string;
  receivingOfficerName: string;
  receivingOfficerDesignation: string;
  status: EscalationStatus;
  createdAt: string;
  acknowledgedAt?: string;
  ackDueAt: string;
  currentAction: string;
  breachKey: string;
  isDemoData: boolean;
}

export interface DepartmentResourceConfig {
  department: Department;
  staffAvailabilityPct: number; // 25 to 100
  equipmentAvailabilityPct: number; // 25 to 100
  normalQueueCapacity: number; // pending count considered 1.0x workload
}

export interface EscalationRuleConfig {
  criticalImmediateEscalate: boolean;
  highEscalateOnResponseBreach: boolean;
  highEscalateOnResolutionBreach: boolean;
  mediumEscalateOnSlaBreach: boolean;
  lowEscalateAfterFollowUps: number;
  autoEscalateWhenEtrExceedsSla: boolean;
  ackTargetHoursByLevel: Record<AdminLevel, number>;
}

export interface NotificationSettingsConfig {
  notifySeniorOfficerOnCritical: boolean;
  notifyCitizenOnStatusChange: boolean;
  notifyCitizenOnEtrChange: boolean;
  notifyReceivingOfficerOnEscalation: boolean;
}

export interface SystemConfig {
  configId: string;
  etrBaselinesDays: Record<ComplaintCategory, Record<Severity, number>>;
  slaResponseHours: Record<Severity, number>;
  slaResolutionHours: Record<ComplaintCategory, Record<Severity, number>>;
  workloadAdjustmentFactor: {
    perExtraQueueItemPct: number; // e.g. 8% per item above normalQueueCapacity
    maxMultiplier: number; // bounded max e.g. 1.65
    minMultiplier: number; // bounded min e.g. 0.85
  };
  etrRecalculationRules: {
    onHoldAdditionalHours: number;
    reopenedMultiplier: number;
    escalatedAccelerationFactor: number;
    minGenuineHistoryCount: number; // minimum real (non-demo) records before Data-supported
  };
  departmentResources: Record<Department, DepartmentResourceConfig>;
  escalationRules: EscalationRuleConfig;
  notifications: NotificationSettingsConfig;
  updatedAt: string;
  updatedByName: string;
}

export interface AuditLogEntry {
  logId: string;
  timestamp: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  section: string;
  summary: string;
  previousValue?: string;
  newValue?: string;
  isDemoData?: boolean;
}

export interface AppNotification {
  notificationId: string;
  recipientRole: ViewerRole | 'all_officers';
  recipientOfficerId?: string;
  recipientCitizenId?: string;
  complaintId?: string;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'critical';
  read: boolean;
  createdAt: string;
  isDemoData?: boolean;
}

export interface SurgeAlert {
  id: string;
  ward: string;
  municipality: string;
  category: ComplaintCategory;
  department: Department;
  activeCount: number;
  highOrCriticalCount: number;
  riskLevel: 'Elevated' | 'High Surge';
  summary: string;
}

export type VerifiedAuthRole = 'citizen' | 'officer' | 'admin';

export interface ReadinessChecklistItem {
  id: string;
  category: 'Authentication & RBAC' | 'Database & Security Rules' | 'SLA, ETR & Escalation' | 'Accessibility & Bilingual';
  title: string;
  detail: string;
  completed: boolean;
  verifiedBy?: string;
  verifiedAt?: string;
}

export interface ServerHealthStatus {
  ok: boolean;
  serviceName: string;
  aiConfigured: boolean;
  rateLimitPerMinute: number;
  securityHeadersEnabled: boolean;
  environment: string;
  checkedAt: string;
}

export interface EscalationDashboardMetrics {
  totalEscalatedComplaints: number;
  pendingEscalations: number;
  acknowledgedEscalations: number;
  escalatedUnresolvedComplaints: number;
  byDepartment: { department: Department; count: number }[];
  byWardAndMunicipality: { location: string; count: number }[];
  averageAckHours: number | null;
  overdueForActionCount: number;
}
