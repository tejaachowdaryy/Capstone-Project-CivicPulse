import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import type {
  AdminLevel,
  AiTriageResult,
  AppNotification,
  AuditLogEntry,
  CitizenFeedback,
  CitizenProfile,
  Complaint,
  ComplaintCategory,
  ComplaintStatus,
  Department,
  EscalationRecord,
  Language,
  OfficerProfile,
  OfficerRegistrationRequest,
  ReadinessChecklistItem,
  Severity,
  SystemConfig,
  VerifiedAuthRole,
  ViewerRole,
} from '../types/civic';
import {
  buildInitialDemoState,
  DEMO_CITIZENS,
  DEMO_OFFICERS,
  INITIAL_SYSTEM_CONFIG,
  PHOTO_ASSETS,
} from '../data/demoSeed';
import { calculateDynamicEtr, computeSlaDeadlines } from '../engines/etrEngine';
import {
  createEscalationRecord,
  evaluateAutoEscalation,
  getNextEscalationLevel,
} from '../engines/escalationEngine';
import {
  computePriorityScore,
  filterAuditLogsForLiveMode,
  filterCitizensForLiveMode,
  filterComplaintsForLiveMode,
  filterEscalationsForLiveMode,
  filterNotificationsForLiveMode,
  filterOfficersForLiveMode,
  getOfficerComplaintPermissions,
  resolveOfficerViewerRole,
  routeAuthorityByLocation,
  routeDepartmentForCategory,
} from '../engines/priorityAndSurgeEngine';
import {
  acknowledgeEscalationInCloud,
  createComplaintInCloud,
  createEscalationInCloud,
  persistConfigAndAuditToCloud,
  persistLiveDataOnlyToCloud,
  persistOfficerToCloud,
  registerWithEmailPassword,
  resolveVerifiedRole,
  signInWithEmailCredentials,
  signInWithGoogle,
  signOutUser,
  submitOfficerApplicationToCloud,
  subscribeToAuth,
  subscribeToCloudCitizens,
  subscribeToCloudComplaints,
  subscribeToCloudEscalations,
  subscribeToCloudOfficerApplications,
  subscribeToCloudOfficers,
  subscribeToCloudSystemConfig,
  testConnection,
  updateComplaintInCloud,
  updateOfficerApplicationStatusInCloud,
  upsertCitizenProfileInCloud,
} from '../lib/firebase';
import { DEFAULT_READINESS_CHECKLIST } from '../utils/exportAndSecurity';
import {
  extractMobileFromSyntheticEmail,
  formatAccountIdentifierForDisplay,
  formatIndianMobileDisplay,
  mobileToSyntheticAuthEmail,
  normalizeIndianMobile,
  resolveCredentialIdentifier,
} from '../utils/phoneAuth';

const STORAGE_KEY = 'civicpulse_state_v3';

interface PersistedState {
  citizens: CitizenProfile[];
  officers: OfficerProfile[];
  officerApplications: OfficerRegistrationRequest[];
  complaints: Complaint[];
  escalations: EscalationRecord[];
  config: SystemConfig;
  auditLogs: AuditLogEntry[];
  notifications: AppNotification[];
  readinessChecklist: ReadinessChecklistItem[];
}

export interface SubmitComplaintInput {
  title: string;
  description: string;
  language: Language;
  category: ComplaintCategory;
  severity: Severity;
  publicHealthSafetyRisk: boolean;
  locality: string;
  pincode?: string;
  ward: string;
  municipality: string;
  district: string;
  evidencePhotoUrl?: string;
  aiTriage?: AiTriageResult;
}

export interface RegisterCitizenInput {
  fullName: string;
  loginMethod?: 'phone' | 'email';
  email: string;
  password?: string;
  mobile: string;
  preferredLanguage: Language;
  pincode: string;
  district: string;
  municipality: string;
  ward: string;
}

export interface RegisterOfficerInput {
  fullName: string;
  loginMethod?: 'email' | 'phone';
  employeeId: string;
  designation: string;
  department: Department;
  adminLevel: Exclude<AdminLevel, 'state'>;
  pincode: string;
  district: string;
  municipality: string;
  ward: string;
  email: string;
  password?: string;
  mobile: string;
  officePhone: string;
}

interface CivicContextValue {
  language: Language;
  setLanguage: (lang: Language) => void;
  viewerRole: ViewerRole;
  setViewerRole: (role: ViewerRole) => void;
  activeCitizen: CitizenProfile;
  activeOfficer: OfficerProfile | null;
  setActiveCitizenId: (id: string) => void;
  setActiveOfficerId: (id: string) => void;
  citizens: CitizenProfile[];
  officers: OfficerProfile[];
  officerApplications: OfficerRegistrationRequest[];
  complaints: Complaint[];
  escalations: EscalationRecord[];
  config: SystemConfig;
  auditLogs: AuditLogEntry[];
  notifications: AppNotification[];
  readinessChecklist: ReadinessChecklistItem[];
  firebaseUser: User | null;
  verifiedRole: VerifiedAuthRole | null;
  firestoreOnline: boolean;
  authReady: boolean;
  cloudError: string | null;
  liveDataOnly: boolean;
  setLiveDataOnly: (enabled: boolean) => void;
  activeRealtimeStreams: string[];
  handleGoogleSignIn: () => Promise<void>;
  handleGoogleSignOut: () => Promise<void>;
  signInWithEmailAccount: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  registerCitizenAccount: (
    input: RegisterCitizenInput
  ) => Promise<{ ok: boolean; citizen?: CitizenProfile; note?: string; error?: string }>;
  registerOfficerAccount: (
    input: RegisterOfficerInput
  ) => Promise<{ ok: boolean; application?: OfficerRegistrationRequest; note?: string; error?: string }>;
  reviewOfficerApplication: (applicationId: string, decision: 'Approved' | 'Rejected') => void;
  submitComplaint: (input: SubmitComplaintInput) => Complaint;
  acceptComplaint: (complaintId: string) => void;
  assignOfficerAndStaff: (complaintId: string, officerId: string, fieldStaffName: string) => void;
  updateComplaintStatus: (
    complaintId: string,
    newStatus: ComplaintStatus,
    note: string,
    options?: {
      onHoldReason?: string;
      inspectionAdditionalHours?: number;
      resolutionPhotoUrl?: string;
    }
  ) => void;
  manualEscalateComplaint: (complaintId: string, reason: string, targetLevel?: AdminLevel) => void;
  citizenRequestEscalation: (complaintId: string, reason: string) => void;
  acknowledgeEscalation: (escalationId: string, actionNote: string) => void;
  submitCitizenFeedback: (complaintId: string, feedback: Omit<CitizenFeedback, 'submittedAt'>) => void;
  reopenComplaint: (complaintId: string, reason: string) => void;
  runAutoEscalationSweep: () => number;
  updateSystemConfig: (nextConfig: SystemConfig, section: string, summary: string, prevSummary?: string, newSummary?: string) => void;
  updateOfficerProfile: (officer: OfficerProfile) => void;
  toggleReadinessChecklistItem: (itemId: string) => void;
  markNotificationRead: (notificationId: string) => void;
  resetDemoData: () => void;
}

const CivicContext = createContext<CivicContextValue | null>(null);

function loadInitialState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      if (parsed && Array.isArray(parsed.complaints) && parsed.config) {
        return {
          citizens: parsed.citizens ?? DEMO_CITIZENS,
          officers: parsed.officers ?? DEMO_OFFICERS,
          officerApplications: Array.isArray(parsed.officerApplications)
            ? parsed.officerApplications
            : [],
          complaints: parsed.complaints,
          escalations: parsed.escalations ?? [],
          config: parsed.config,
          auditLogs: parsed.auditLogs ?? [],
          notifications: parsed.notifications ?? [],
          readinessChecklist:
            Array.isArray(parsed.readinessChecklist) && parsed.readinessChecklist.length > 0
              ? parsed.readinessChecklist
              : DEFAULT_READINESS_CHECKLIST,
        };
      }
    }
  } catch {
    // Fallback to clean seed
  }
  const seed = buildInitialDemoState();
  return {
    citizens: DEMO_CITIZENS,
    officers: DEMO_OFFICERS,
    officerApplications: [],
    complaints: seed.complaints,
    escalations: seed.escalations,
    config: INITIAL_SYSTEM_CONFIG,
    auditLogs: seed.auditLogs,
    notifications: seed.notifications,
    readinessChecklist: DEFAULT_READINESS_CHECKLIST,
  };
}

export const CivicProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<PersistedState>(() => loadInitialState());
  const [language, setLanguage] = useState<Language>('en');
  const [viewerRole, setViewerRoleState] = useState<ViewerRole>('citizen');
  const [activeCitizenId, setActiveCitizenId] = useState<string>(DEMO_CITIZENS[0].citizenId);
  const [activeOfficerId, setActiveOfficerId] = useState<string>(DEMO_OFFICERS[0].officerId);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [verifiedRole, setVerifiedRole] = useState<VerifiedAuthRole | null>(null);

  // Guarded role setter: authenticated users are strictly locked to their server-verified role.
  const setViewerRole = (nextRole: ViewerRole) => {
    if (firebaseUser && verifiedRole) {
      return;
    }
    setViewerRoleState(nextRole);
  };
  const [firestoreOnline, setFirestoreOnline] = useState<boolean>(false);
  const [authReady, setAuthReady] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [liveDataOnly, setLiveDataOnlyState] = useState<boolean>(() => {
    try {
      return localStorage.getItem('civicpulse_live_only') === 'true';
    } catch {
      return false;
    }
  });
  const [activeRealtimeStreams, setActiveRealtimeStreams] = useState<string[]>([]);

  const setLiveDataOnly = (enabled: boolean) => {
    setLiveDataOnlyState(enabled);
    try {
      localStorage.setItem('civicpulse_live_only', String(enabled));
    } catch {
      // Ignore storage errors
    }
    if (firebaseUser && verifiedRole === 'admin') {
      persistLiveDataOnlyToCloud(enabled).catch(() => {});
    }
  };

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors in demo mode
    }
  }, [state]);

  useEffect(() => {
    let unsubs: (() => void)[] = [];

    const clearCloudListeners = () => {
      unsubs.forEach((fn) => fn());
      unsubs = [];
      setActiveRealtimeStreams([]);
    };

    testConnection()
      .then((ok) => setFirestoreOnline(ok))
      .catch(() => setFirestoreOnline(false));

    const unsubAuth = subscribeToAuth(async (user) => {
      clearCloudListeners();

      setFirebaseUser(user);
      setAuthReady(true);

      if (!user) {
        setVerifiedRole(null);
        return;
      }

      try {
        const resolved = await resolveVerifiedRole(user);
        setVerifiedRole(resolved);
        if (resolved === 'admin') {
          setViewerRoleState('admin');
        } else if (resolved === 'officer') {
          setViewerRoleState('ward_officer');
        } else {
          setViewerRoleState('citizen');
        }

        const syncedCitizen = await upsertCitizenProfileInCloud(user, {
          pincode: DEMO_CITIZENS[0].pincode,
          district: DEMO_CITIZENS[0].district,
          municipality: DEMO_CITIZENS[0].municipality,
          ward: DEMO_CITIZENS[0].ward,
          preferredLanguage: 'en',
          overwriteExisting: false,
        }).catch(() => null);

        if (syncedCitizen) {
          setState((prev) => ({
            ...prev,
            citizens: [
              syncedCitizen,
              ...prev.citizens.filter(
                (c) => c.citizenId !== syncedCitizen.citizenId && c.uid !== syncedCitizen.uid
              ),
            ],
          }));
          setActiveCitizenId(syncedCitizen.citizenId);
        }

        const streams = ['complaints', 'officers', 'escalations', 'systemConfig'];
        if (resolved === 'admin' || resolved === 'officer') streams.push('citizens');
        if (resolved === 'admin') streams.push('officerApplications');
        setActiveRealtimeStreams(streams);

        unsubs.push(
          subscribeToCloudCitizens(
            resolved,
            (cloudCitizens) => {
              if (cloudCitizens.length === 0) return;
              setState((prev) => {
                const cloudById = new Map(cloudCitizens.map((c) => [c.citizenId, c]));
                const cloudUids = new Set(cloudCitizens.map((c) => c.uid).filter(Boolean));
                const keptLocal = prev.citizens.filter(
                  (c) => !cloudById.has(c.citizenId) && (!c.uid || !cloudUids.has(c.uid))
                );
                return { ...prev, citizens: [...cloudCitizens, ...keptLocal] };
              });
            },
            () => {}
          )
        );

        unsubs.push(
          subscribeToCloudComplaints(
            user.uid,
            resolved,
            (cloudComplaints) => {
              if (cloudComplaints.length === 0) return;
              setState((prev) => {
                const cloudById = new Map(cloudComplaints.map((c) => [c.complaintId, c]));
                const keptLocal = prev.complaints.filter((c) => !cloudById.has(c.complaintId));
                return { ...prev, complaints: [...cloudComplaints, ...keptLocal] };
              });
            },
            (msg) => setCloudError(msg)
          )
        );

        unsubs.push(
          subscribeToCloudOfficers(
            resolved,
            (cloudOfficers) => {
              if (cloudOfficers.length === 0) return;
              setState((prev) => {
                const cloudById = new Map(cloudOfficers.map((o) => [o.officerId, o]));
                const keptLocal = prev.officers.filter((o) => !cloudById.has(o.officerId));
                return { ...prev, officers: [...cloudOfficers, ...keptLocal] };
              });
            },
            () => {}
          )
        );

        unsubs.push(
          subscribeToCloudEscalations(
            user.uid,
            resolved,
            (cloudEscalations) => {
              if (cloudEscalations.length === 0) return;
              setState((prev) => {
                const cloudById = new Map(cloudEscalations.map((e) => [e.escalationId, e]));
                const keptLocal = prev.escalations.filter((e) => !cloudById.has(e.escalationId));
                return { ...prev, escalations: [...cloudEscalations, ...keptLocal] };
              });
            },
            () => {}
          )
        );

        unsubs.push(
          subscribeToCloudOfficerApplications(
            resolved,
            (cloudApps) => {
              if (cloudApps.length === 0) return;
              setState((prev) => {
                const cloudById = new Map(cloudApps.map((a) => [a.applicationId, a]));
                const keptLocal = prev.officerApplications.filter(
                  (a) => !cloudById.has(a.applicationId)
                );
                return { ...prev, officerApplications: [...cloudApps, ...keptLocal] };
              });
            },
            () => {}
          )
        );

        unsubs.push(
          subscribeToCloudSystemConfig((partial) => {
            if (typeof partial.liveDataOnly === 'boolean') {
              setLiveDataOnlyState(partial.liveDataOnly);
              try {
                localStorage.setItem('civicpulse_live_only', String(partial.liveDataOnly));
              } catch {
                // Ignore storage errors
              }
            }
            setState((prev) => ({
              ...prev,
              config: {
                ...prev.config,
                ...(partial.etrBaselinesDays ? { etrBaselinesDays: partial.etrBaselinesDays } : {}),
                ...(partial.slaResponseHours ? { slaResponseHours: partial.slaResponseHours } : {}),
                ...(partial.slaResolutionHours ? { slaResolutionHours: partial.slaResolutionHours } : {}),
                ...(partial.departmentResources ? { departmentResources: partial.departmentResources } : {}),
                ...(partial.escalationRules ? { escalationRules: partial.escalationRules } : {}),
                ...(partial.notifications ? { notifications: partial.notifications } : {}),
              },
              readinessChecklist: partial.readinessChecklist ?? prev.readinessChecklist,
            }));
          })
        );
      } catch (err) {
        setCloudError(err instanceof Error ? err.message : 'Unable to sync cloud records');
      }
    });

    return () => {
      clearCloudListeners();
      unsubAuth();
    };
  }, []);

  const visibleCitizens = useMemo(
    () => filterCitizensForLiveMode(state.citizens, liveDataOnly),
    [liveDataOnly, state.citizens]
  );

  const visibleOfficers = useMemo(
    () => filterOfficersForLiveMode(state.officers, liveDataOnly),
    [liveDataOnly, state.officers]
  );

  const visibleComplaints = useMemo(
    () => filterComplaintsForLiveMode(state.complaints, liveDataOnly),
    [liveDataOnly, state.complaints]
  );

  const visibleEscalations = useMemo(
    () => filterEscalationsForLiveMode(state.escalations, state.complaints, liveDataOnly),
    [liveDataOnly, state.escalations, state.complaints]
  );

  const visibleNotifications = useMemo(
    () => filterNotificationsForLiveMode(state.notifications, state.complaints, liveDataOnly),
    [liveDataOnly, state.notifications, state.complaints]
  );

  const visibleAuditLogs = useMemo(
    () => filterAuditLogsForLiveMode(state.auditLogs, liveDataOnly),
    [liveDataOnly, state.auditLogs]
  );

  // Automatically lock officer profile & exact tier (L1/L2/L3) when signed in as verified officer
  useEffect(() => {
    if (firebaseUser) {
      const ownOfficer = visibleOfficers.find((o) => o.uid === firebaseUser.uid && o.active);
      if (ownOfficer) {
        setActiveOfficerId(ownOfficer.officerId);
        if (verifiedRole === 'officer') {
          setViewerRoleState(resolveOfficerViewerRole(ownOfficer.adminLevel));
        }
        return;
      }
    }
    if (viewerRole === 'ward_officer') {
      const wardOff = visibleOfficers.find((o) => o.adminLevel === 'ward' && o.active);
      if (wardOff) setActiveOfficerId(wardOff.officerId);
    } else if (viewerRole === 'municipal_officer') {
      const muniOff = visibleOfficers.find((o) => o.adminLevel === 'municipal' && o.active);
      if (muniOff) setActiveOfficerId(muniOff.officerId);
    } else if (viewerRole === 'district_officer') {
      const distOff = visibleOfficers.find((o) => o.adminLevel === 'district' && o.active);
      if (distOff) setActiveOfficerId(distOff.officerId);
    }
  }, [viewerRole, visibleOfficers, firebaseUser, verifiedRole]);

  const activeCitizen = useMemo<CitizenProfile>(() => {
    const byId = visibleCitizens.find((c) => c.citizenId === activeCitizenId);
    const byUid = firebaseUser
      ? visibleCitizens.find((c) => c.uid === firebaseUser.uid)
      : undefined;
    const base = byUid ?? byId ?? visibleCitizens[0];
    if (firebaseUser && !byUid) {
      const mobileFromAuth = extractMobileFromSyntheticEmail(firebaseUser.email);
      return {
        citizenId: `CIT-${firebaseUser.uid.slice(0, 6).toUpperCase()}`,
        uid: firebaseUser.uid,
        fullName: firebaseUser.displayName || 'Registered Citizen',
        preferredLanguage: base?.preferredLanguage ?? 'en',
        pincode: base?.pincode ?? '',
        district: base?.district ?? 'Unassigned District',
        municipality: base?.municipality ?? 'Unassigned Municipality',
        ward: base?.ward ?? 'Unassigned Area',
        registrationDate: new Date().toISOString().slice(0, 10),
        email: formatAccountIdentifierForDisplay(firebaseUser.email) || '',
        mobile: mobileFromAuth ? formatIndianMobileDisplay(mobileFromAuth) : '',
        isDemoData: false,
      };
    }
    if (base) return base;
    return {
      citizenId: 'LIVE-CITIZEN',
      uid: '',
      fullName: 'Registered Citizen',
      preferredLanguage: 'en',
      pincode: '',
      district: 'Not Selected',
      municipality: 'Not Selected',
      ward: 'My Area',
      registrationDate: new Date().toISOString().slice(0, 10),
      email: '',
      mobile: '',
      isDemoData: false,
    };
  }, [visibleCitizens, activeCitizenId, firebaseUser]);

  const activeOfficer = useMemo<OfficerProfile | null>(() => {
    return visibleOfficers.find((o) => o.officerId === activeOfficerId) ?? visibleOfficers[0] ?? null;
  }, [visibleOfficers, activeOfficerId]);

  const getCurrentActor = (): { name: string; role: string; uid: string } => {
    if (viewerRole === 'citizen') {
      return { name: activeCitizen.fullName, role: 'Citizen', uid: activeCitizen.uid };
    }
    if (viewerRole === 'admin') {
      return {
        name: firebaseUser?.displayName || (liveDataOnly ? 'Portal Administrator' : 'N. Chandrasekhar (DEMO DATA)'),
        role: 'Administrator',
        uid: firebaseUser?.uid || (liveDataOnly ? 'live-admin' : 'demo-admin'),
      };
    }
    if (!activeOfficer) {
      return {
        name: firebaseUser?.displayName || 'Government Officer',
        role: 'Officer',
        uid: firebaseUser?.uid || 'officer-unassigned',
      };
    }
    return {
      name: activeOfficer.fullName,
      role: activeOfficer.designation,
      uid: activeOfficer.uid,
    };
  };

  const countPendingInDept = (complaints: Complaint[], department: Department): number => {
    return complaints.filter(
      (c) => c.department === department && c.status !== 'Resolved' && c.status !== 'Closed'
    ).length;
  };

  const recalculateComplaintEtr = (
    complaint: Complaint,
    allComplaints: Complaint[],
    config: SystemConfig,
    reason: string,
    triggeredBy: string,
    now: Date = new Date()
  ): Complaint => {
    const pendingInDepartment = countPendingInDept(allComplaints, complaint.department);
    const etr = calculateDynamicEtr({
      category: complaint.category,
      severity: complaint.severity,
      priorityScore: complaint.priorityScore,
      department: complaint.department,
      status: complaint.status,
      pendingInDepartment,
      isEscalated: complaint.isEscalated,
      onHoldReason: complaint.onHoldReason,
      inspectionAdditionalHours: complaint.inspectionAdditionalHours,
      assignedOfficerId: complaint.assignedOfficerId,
      submittedAt: complaint.submittedAt,
      slaResolutionDeadline: complaint.slaResolutionDeadline,
      now,
      allComplaints,
      config,
      isDemoData: complaint.isDemoData,
    });

    const changed =
      etr.etrDate !== complaint.etrDate ||
      etr.etrHoursRemaining !== complaint.etrHoursRemaining ||
      etr.etrQuality !== complaint.etrQuality;

    const nextHistory = changed
      ? [
          ...complaint.etrHistory,
          {
            id: `ETRH-${Date.now().toString(36)}-${Math.floor(10 + Math.random() * 89)}`,
            timestamp: now.toISOString(),
            previousEtrDate: complaint.etrDate,
            newEtrDate: etr.etrDate,
            previousHoursRemaining: complaint.etrHoursRemaining,
            newHoursRemaining: etr.etrHoursRemaining,
            quality: etr.etrQuality,
            reason,
            triggeredBy,
          },
        ]
      : complaint.etrHistory;

    return {
      ...complaint,
      etrDate: etr.etrDate,
      etrHoursRemaining: etr.etrHoursRemaining,
      etrQuality: etr.etrQuality,
      etrFactors: etr.etrFactors,
      etrIsIllustrative: etr.etrIsIllustrative,
      etrLastRecalculatedAt: now.toISOString(),
      delayStatus: etr.delayStatus,
      etrHistory: nextHistory,
    };
  };

  const submitComplaint = (input: SubmitComplaintInput): Complaint => {
    const now = new Date();
    const nowIso = now.toISOString();
    const department = routeDepartmentForCategory(input.category);
    const sla = computeSlaDeadlines(input.category, input.severity, nowIso, state.config);
    const routingMatch = routeAuthorityByLocation({
      department,
      pincode: input.pincode,
      district: input.district,
      municipality: input.municipality,
      ward: input.ward,
      officers: visibleOfficers,
    });
    const initialOfficer = routingMatch.officer;

    const sameWardActiveCount = visibleComplaints.filter(
      (c) =>
        c.ward === input.ward &&
        c.category === input.category &&
        c.status !== 'Resolved' &&
        c.status !== 'Closed'
    ).length;

    const isCriticalImmediate =
      input.severity === 'Critical' && state.config.escalationRules.criticalImmediateEscalate;

    const priority = computePriorityScore({
      severity: input.severity,
      publicHealthSafetyRisk: input.publicHealthSafetyRisk,
      isEscalated: isCriticalImmediate,
      wardActiveSameCategoryCount: sameWardActiveCount + 1,
      isOverdue: false,
    });

    const pendingInDepartment = countPendingInDept(visibleComplaints, department) + 1;
    const isGenuineRecord = liveDataOnly || Boolean(firebaseUser) || !activeCitizen.isDemoData;

    const etr = calculateDynamicEtr({
      category: input.category,
      severity: input.severity,
      priorityScore: priority.score,
      department,
      status: 'Submitted',
      pendingInDepartment,
      isEscalated: isCriticalImmediate,
      assignedOfficerId: initialOfficer?.officerId,
      submittedAt: nowIso,
      slaResolutionDeadline: sla.slaResolutionDeadline,
      now,
      allComplaints: visibleComplaints,
      config: state.config,
      isDemoData: !isGenuineRecord,
    });

    const complaintId = `CMP-2026-${Math.floor(2000 + Math.random() * 7999)}`;
    const cleanPin = input.pincode?.trim() || undefined;
    const timeline: Complaint['timeline'] = [
      {
        id: `TL-${Date.now()}-1`,
        timestamp: nowIso,
        type: 'submitted',
        title: 'Complaint Submitted & PIN-Routed to Official Authority',
        description: `Reported by ${activeCitizen.fullName} (${activeCitizen.citizenId}) in ${input.ward}, ${input.municipality}, ${input.district}${
          cleanPin ? ` (PIN ${cleanPin})` : ''
        }. ${routingMatch.matchScope}${
          initialOfficer
            ? ` → ${initialOfficer.fullName} (${initialOfficer.designation}, ${initialOfficer.employeeId})`
            : ''
        }.`,
        actorName: activeCitizen.fullName,
        actorRole: 'Citizen',
      },
    ];

    if (input.aiTriage) {
      timeline.push({
        id: `TL-${Date.now()}-2`,
        timestamp: nowIso,
        type: 'ai_triage',
        title: 'Automated Grievance Triage & Department Routing',
        description: `${input.aiTriage.explainabilitySummary} Routed to ${department}.`,
        actorName: 'CivicPulse Triage Engine',
        actorRole: 'Automated Triage',
      });
    }

    let createdComplaint: Complaint = {
      complaintId,
      ownerUid: firebaseUser?.uid ?? activeCitizen.uid,
      citizenId: activeCitizen.citizenId,
      citizenName: activeCitizen.fullName,
      title: input.title.trim(),
      description: input.description.trim(),
      language: input.language,
      category: input.category,
      severity: input.severity,
      publicHealthSafetyRisk: input.publicHealthSafetyRisk,
      priorityScore: priority.score,
      priorityExplanation: priority.explanation,
      department,
      pincode: cleanPin,
      district: input.district,
      municipality: input.municipality,
      ward: input.ward,
      locality: input.locality.trim(),
      assignedOfficerId: initialOfficer?.officerId,
      assignedOfficerName: initialOfficer?.fullName,
      assignedOfficerDesignation: initialOfficer?.designation,
      status: 'Submitted',
      escalationLevel: isCriticalImmediate ? 'municipal' : 'ward',
      isEscalated: isCriticalImmediate,
      requiresImmediateSafetyReview: input.severity === 'Critical' || input.publicHealthSafetyRisk,
      submittedAt: nowIso,
      updatedAt: nowIso,
      slaResponseDeadline: sla.slaResponseDeadline,
      slaResolutionDeadline: sla.slaResolutionDeadline,
      etrDate: etr.etrDate,
      etrHoursRemaining: etr.etrHoursRemaining,
      etrQuality: etr.etrQuality,
      etrFactors: etr.etrFactors,
      etrIsIllustrative: etr.etrIsIllustrative,
      etrLastRecalculatedAt: nowIso,
      delayStatus: etr.delayStatus,
      followUpCount: 0,
      latestUpdate: isCriticalImmediate
        ? 'Critical hazard flagged for immediate human review and escalated to senior municipal officer.'
        : `Automatically routed (${routingMatch.matchScope}) to ${department}${
            initialOfficer ? ` (${initialOfficer.fullName}, ${initialOfficer.designation})` : ''
          }.`,
      evidencePhotos: input.evidencePhotoUrl ? [input.evidencePhotoUrl] : [],
      resolutionPhotos: [],
      aiTriage: input.aiTriage,
      timeline,
      etrHistory: [
        {
          id: `ETRH-${Date.now()}-1`,
          timestamp: nowIso,
          previousEtrDate: null,
          newEtrDate: etr.etrDate,
          previousHoursRemaining: null,
          newHoursRemaining: etr.etrHoursRemaining,
          quality: etr.etrQuality,
          reason: `Initial ETR computed from ${input.severity} ${input.category} baseline, ${department} queue (${pendingInDepartment} pending), and resource capacity.`,
          triggeredBy: 'Submission',
        },
      ],
      isDemoData: !isGenuineRecord,
    };

    const newEscalations: EscalationRecord[] = [];
    const newNotifications: AppNotification[] = [];

    // Check immediate critical escalation or ETR > SLA escalation
    const autoCandidate = evaluateAutoEscalation(
      { ...createdComplaint, escalationLevel: 'ward' },
      state.escalations,
      state.config,
      now
    );

    if (autoCandidate) {
      const escRec = createEscalationRecord({
        complaint: createdComplaint,
        fromLevel: autoCandidate.fromLevel,
        toLevel: autoCandidate.toLevel,
        reason: autoCandidate.reason,
        triggerType: autoCandidate.triggerType,
        initiatedByName: 'CivicPulse Escalation Engine',
        initiatedByRole: 'System Policy',
        breachKey: autoCandidate.breachKey,
        officers: visibleOfficers,
        config: state.config,
        now,
      });
      newEscalations.push(escRec);
      createdComplaint = {
        ...createdComplaint,
        isEscalated: true,
        escalationLevel: autoCandidate.toLevel,
        timeline: [
          ...createdComplaint.timeline,
          {
            id: `TL-${Date.now()}-esc`,
            timestamp: nowIso,
            type: 'escalation',
            title:
              autoCandidate.triggerType === 'critical_auto'
                ? 'Immediate Critical Escalation Flagged'
                : 'Proactive Escalation Triggered (ETR Exceeds SLA)',
            description: `${autoCandidate.reason} Routed to ${escRec.receivingOfficerName} (${escRec.receivingOfficerDesignation}).`,
            actorName: 'CivicPulse Escalation Engine',
            actorRole: 'System Policy',
            metadata: {
              fromLevel: autoCandidate.fromLevel,
              toLevel: autoCandidate.toLevel,
              receivingOfficerName: escRec.receivingOfficerName,
              escalationReason: autoCandidate.reason,
              currentAction: escRec.currentAction,
            },
          },
        ],
      };

      if (state.config.notifications.notifyReceivingOfficerOnEscalation) {
        newNotifications.push({
          notificationId: `NOTIF-${Date.now()}`,
          recipientRole:
            autoCandidate.toLevel === 'district' ? 'district_officer' : 'municipal_officer',
          recipientOfficerId: escRec.receivingOfficerId,
          complaintId,
          title:
            autoCandidate.triggerType === 'critical_auto'
              ? `Critical Hazard Escalation: ${complaintId}`
              : `Proactive Escalation: ${complaintId}`,
          message: `${createdComplaint.title} — ${autoCandidate.reason}`,
          severity: autoCandidate.triggerType === 'critical_auto' ? 'critical' : 'warning',
          read: false,
          createdAt: nowIso,
          isDemoData: createdComplaint.isDemoData,
        });
      }
    }

    setState((prev) => ({
      ...prev,
      complaints: [createdComplaint, ...prev.complaints],
      escalations: [...newEscalations, ...prev.escalations],
      notifications: [...newNotifications, ...prev.notifications],
    }));

    if (firebaseUser) {
      createComplaintInCloud(createdComplaint).catch((err) =>
        setCloudError(err instanceof Error ? err.message : 'Cloud write error')
      );
      newEscalations.forEach((esc) => {
        createEscalationInCloud(esc).catch(() => {});
      });
    }

    return createdComplaint;
  };

  const acceptComplaint = (complaintId: string) => {
    const actor = getCurrentActor();
    const now = new Date();
    const nowIso = now.toISOString();

    setState((prev) => {
      const target = prev.complaints.find((c) => c.complaintId === complaintId);
      if (!target) return prev;
      if (
        viewerRole !== 'admin' &&
        (!activeOfficer ||
          !getOfficerComplaintPermissions(target, activeOfficer, viewerRole).canMutateStatus)
      ) {
        return prev;
      }

      const eligibleOfficers = filterOfficersForLiveMode(prev.officers, liveDataOnly);
      const updatedComplaints = prev.complaints.map((c) => {
        if (c.complaintId !== complaintId) return c;
        const assignedOfficer =
          c.assignedOfficerId
            ? eligibleOfficers.find((o) => o.officerId === c.assignedOfficerId)
            : activeOfficer ?? undefined;

        let next: Complaint = {
          ...c,
          status: 'Accepted',
          acceptedAt: nowIso,
          updatedAt: nowIso,
          assignedOfficerId: assignedOfficer?.officerId ?? activeOfficer?.officerId,
          assignedOfficerName: assignedOfficer?.fullName ?? activeOfficer?.fullName,
          assignedOfficerDesignation:
            assignedOfficer?.designation ?? activeOfficer?.designation,
          latestUpdate: `Accepted by ${actor.name} (${actor.role}). Inspection and scheduling underway.`,
          timeline: [
            ...c.timeline,
            {
              id: `TL-${Date.now()}`,
              timestamp: nowIso,
              type: 'accepted',
              title: 'Complaint Accepted by Officer',
              description: `${actor.name} (${actor.role}) accepted responsibility and verified scope.`,
              actorName: actor.name,
              actorRole: actor.role,
            },
          ],
        };
        next = recalculateComplaintEtr(
          next,
          prev.complaints,
          prev.config,
          `Complaint accepted by ${actor.name}; intake overhead removed.`,
          'Complaint Accepted',
          now
        );
        if (firebaseUser) updateComplaintInCloud(next, true).catch(() => {});
        return next;
      });

      const notif: AppNotification = {
        notificationId: `NOTIF-${Date.now()}`,
        recipientRole: 'citizen',
        complaintId,
        title: `Complaint Accepted: ${complaintId}`,
        message: `${actor.name} (${actor.role}) accepted your complaint and updated the ETR.`,
        severity: 'info',
        read: false,
        createdAt: nowIso,
        isDemoData: target.isDemoData,
      };

      return {
        ...prev,
        complaints: updatedComplaints,
        notifications: prev.config.notifications.notifyCitizenOnStatusChange
          ? [notif, ...prev.notifications]
          : prev.notifications,
      };
    });
  };

  const assignOfficerAndStaff = (
    complaintId: string,
    officerId: string,
    fieldStaffName: string
  ) => {
    const actor = getCurrentActor();
    const now = new Date();
    const nowIso = now.toISOString();

    setState((prev) => {
      const targetComplaint = prev.complaints.find((c) => c.complaintId === complaintId);
      const eligibleOfficers = filterOfficersForLiveMode(prev.officers, liveDataOnly);
      const targetOfficer = eligibleOfficers.find((o) => o.officerId === officerId);
      if (!targetComplaint || !targetOfficer) return prev;
      if (
        viewerRole !== 'admin' &&
        (!activeOfficer ||
          !getOfficerComplaintPermissions(targetComplaint, activeOfficer, viewerRole)
            .canMutateStatus)
      ) {
        return prev;
      }

      const updatedComplaints = prev.complaints.map((c) => {
        if (c.complaintId !== complaintId) return c;
        let next: Complaint = {
          ...c,
          department:
            targetOfficer.department === 'General Administration'
              ? c.department
              : targetOfficer.department,
          assignedOfficerId: targetOfficer.officerId,
          assignedOfficerName: targetOfficer.fullName,
          assignedOfficerDesignation: targetOfficer.designation,
          fieldStaffName: fieldStaffName.trim() || c.fieldStaffName,
          status: c.status === 'Submitted' || c.status === 'Accepted' ? 'Assigned' : c.status,
          acceptedAt: c.acceptedAt ?? nowIso,
          updatedAt: nowIso,
          latestUpdate: `Assigned to ${targetOfficer.fullName} (${targetOfficer.designation})${
            fieldStaffName.trim() ? ` with field staff ${fieldStaffName.trim()}` : ''
          }.`,
          timeline: [
            ...c.timeline,
            {
              id: `TL-${Date.now()}`,
              timestamp: nowIso,
              type: 'assigned',
              title: 'Officer & Field Staff Assigned',
              description: `Assigned to ${targetOfficer.fullName} (${targetOfficer.designation})${
                fieldStaffName.trim() ? `; Field Staff: ${fieldStaffName.trim()}` : ''
              }.`,
              actorName: actor.name,
              actorRole: actor.role,
            },
          ],
        };
        next = recalculateComplaintEtr(
          next,
          prev.complaints,
          prev.config,
          `Assigned to ${targetOfficer.fullName} (${targetOfficer.designation}); routing overhead reduced and estimate quality upgraded.`,
          'Officer Assignment',
          now
        );
        if (firebaseUser) updateComplaintInCloud(next, true).catch(() => {});
        return next;
      });

      return { ...prev, complaints: updatedComplaints };
    });
  };

  const updateComplaintStatus = (
    complaintId: string,
    newStatus: ComplaintStatus,
    note: string,
    options?: {
      onHoldReason?: string;
      inspectionAdditionalHours?: number;
      resolutionPhotoUrl?: string;
    }
  ) => {
    const actor = getCurrentActor();
    const now = new Date();
    const nowIso = now.toISOString();

    setState((prev) => {
      const targetComplaint = prev.complaints.find((c) => c.complaintId === complaintId);
      if (!targetComplaint) return prev;
      if (
        viewerRole !== 'admin' &&
        (!activeOfficer ||
          !getOfficerComplaintPermissions(targetComplaint, activeOfficer, viewerRole)
            .canMutateStatus)
      ) {
        return prev;
      }

      const addedEscalations: EscalationRecord[] = [];
      const addedNotifications: AppNotification[] = [];

      const updatedComplaints = prev.complaints.map((c) => {
        if (c.complaintId !== complaintId) return c;

        const additionalHrs =
          options?.inspectionAdditionalHours !== undefined
            ? (c.inspectionAdditionalHours ?? 0) + options.inspectionAdditionalHours
            : c.inspectionAdditionalHours;

        const nextResolutionPhotos =
          newStatus === 'Resolved'
            ? [
                ...c.resolutionPhotos,
                options?.resolutionPhotoUrl || PHOTO_ASSETS.roadRepaired,
              ].slice(0, 6)
            : c.resolutionPhotos;

        let next: Complaint = {
          ...c,
          status: newStatus,
          onHoldReason: newStatus === 'On Hold' ? options?.onHoldReason || note : undefined,
          inspectionAdditionalHours: additionalHrs,
          resolvedAt: newStatus === 'Resolved' ? nowIso : c.resolvedAt,
          updatedAt: nowIso,
          resolutionPhotos: nextResolutionPhotos,
          latestUpdate: note.trim() || `Status updated to ${newStatus} by ${actor.name}.`,
          timeline: [
            ...c.timeline,
            {
              id: `TL-${Date.now()}`,
              timestamp: nowIso,
              type:
                newStatus === 'On Hold'
                  ? 'hold'
                  : newStatus === 'Resolved'
                    ? 'resolved'
                    : options?.inspectionAdditionalHours
                      ? 'inspection'
                      : 'status_change',
              title:
                options?.inspectionAdditionalHours && options.inspectionAdditionalHours > 0
                  ? `Field Inspection Logged (+${options.inspectionAdditionalHours}h Scope)`
                  : `Status Updated to ${newStatus}`,
              description: note.trim() || `Status transitioned to ${newStatus}.`,
              actorName: actor.name,
              actorRole: actor.role,
            },
          ],
        };

        const reasonText =
          newStatus === 'On Hold'
            ? `Placed On Hold (+${prev.config.etrRecalculationRules.onHoldAdditionalHours}h): ${
                options?.onHoldReason || note
              }`
            : options?.inspectionAdditionalHours
              ? `Inspection identified +${options.inspectionAdditionalHours}h additional work.`
              : `Status transitioned to ${newStatus} by ${actor.name}.`;

        next = recalculateComplaintEtr(
          next,
          prev.complaints,
          prev.config,
          reasonText,
          `Status: ${newStatus}`,
          now
        );

        // If ETR now exceeds SLA, trigger automatic escalation (deduplicated)
        const autoEsc = evaluateAutoEscalation(next, prev.escalations, prev.config, now);
        if (autoEsc) {
          const escRec = createEscalationRecord({
            complaint: next,
            fromLevel: autoEsc.fromLevel,
            toLevel: autoEsc.toLevel,
            reason: autoEsc.reason,
            triggerType: autoEsc.triggerType,
            initiatedByName: 'CivicPulse Escalation Engine',
            initiatedByRole: 'System Policy',
            breachKey: autoEsc.breachKey,
            officers: filterOfficersForLiveMode(prev.officers, liveDataOnly),
            config: prev.config,
            now,
          });
          addedEscalations.push(escRec);
          next = {
            ...next,
            isEscalated: true,
            escalationLevel: autoEsc.toLevel,
            timeline: [
              ...next.timeline,
              {
                id: `TL-${Date.now()}-autoesc`,
                timestamp: nowIso,
                type: 'escalation',
                title: 'Automatic Escalation Triggered (ETR Exceeds SLA)',
                description: `${autoEsc.reason} Assigned to ${escRec.receivingOfficerName}.`,
                actorName: 'CivicPulse Escalation Engine',
                actorRole: 'System Policy',
                metadata: {
                  fromLevel: autoEsc.fromLevel,
                  toLevel: autoEsc.toLevel,
                  receivingOfficerName: escRec.receivingOfficerName,
                  escalationReason: autoEsc.reason,
                  currentAction: escRec.currentAction,
                },
              },
            ],
          };
          addedNotifications.push({
            notificationId: `NOTIF-${Date.now()}-esc`,
            recipientRole:
              autoEsc.toLevel === 'district' ? 'district_officer' : 'municipal_officer',
            recipientOfficerId: escRec.receivingOfficerId,
            complaintId,
            title: `Escalation Triggered: ${complaintId}`,
            message: autoEsc.reason,
            severity: 'warning',
            read: false,
            createdAt: nowIso,
            isDemoData: next.isDemoData,
          });
        }

        if (firebaseUser) updateComplaintInCloud(next, true).catch(() => {});
        return next;
      });

      if (prev.config.notifications.notifyCitizenOnStatusChange) {
        addedNotifications.push({
          notificationId: `NOTIF-${Date.now()}-cit`,
          recipientRole: 'citizen',
          complaintId,
          title: `Complaint ${complaintId}: ${newStatus}`,
          message: note.trim() || `Status updated to ${newStatus}.`,
          severity: newStatus === 'On Hold' ? 'warning' : 'info',
          read: false,
          createdAt: nowIso,
          isDemoData: targetComplaint.isDemoData,
        });
      }

      return {
        ...prev,
        complaints: updatedComplaints,
        escalations: [...addedEscalations, ...prev.escalations],
        notifications: [...addedNotifications, ...prev.notifications],
      };
    });
  };

  const manualEscalateComplaint = (
    complaintId: string,
    reason: string,
    targetLevel?: AdminLevel
  ) => {
    if (!reason.trim()) return;
    const actor = getCurrentActor();
    const now = new Date();
    const nowIso = now.toISOString();

    setState((prev) => {
      const target = prev.complaints.find((c) => c.complaintId === complaintId);
      if (!target) return prev;

      const fromLevel = target.escalationLevel;
      const toLevel = targetLevel ?? getNextEscalationLevel(fromLevel);
      const escRec = createEscalationRecord({
        complaint: target,
        fromLevel,
        toLevel,
        reason: reason.trim(),
        triggerType: 'officer_manual',
        initiatedByName: actor.name,
        initiatedByRole: actor.role,
        breachKey: `${complaintId}:officer_manual:${toLevel}:${Date.now()}`,
        officers: filterOfficersForLiveMode(prev.officers, liveDataOnly),
        config: prev.config,
        now,
      });

      const updatedComplaints = prev.complaints.map((c) => {
        if (c.complaintId !== complaintId) return c;
        let next: Complaint = {
          ...c,
          escalationLevel: toLevel,
          isEscalated: true,
          updatedAt: nowIso,
          latestUpdate: `Escalated from ${fromLevel} to ${toLevel} by ${actor.name}: ${reason.trim()}`,
          timeline: [
            ...c.timeline,
            {
              id: `TL-${Date.now()}`,
              timestamp: nowIso,
              type: 'escalation',
              title: `Manual Escalation (${fromLevel} → ${toLevel})`,
              description: `${reason.trim()} — Receiving officer: ${escRec.receivingOfficerName} (${escRec.receivingOfficerDesignation}).`,
              actorName: actor.name,
              actorRole: actor.role,
              metadata: {
                fromLevel,
                toLevel,
                receivingOfficerName: escRec.receivingOfficerName,
                escalationReason: reason.trim(),
                currentAction: escRec.currentAction,
              },
            },
          ],
        };
        next = recalculateComplaintEtr(
          next,
          prev.complaints,
          prev.config,
          `Escalated to ${toLevel} level (${escRec.receivingOfficerName}); priority dispatch applied.`,
          'Manual Escalation',
          now
        );
        if (firebaseUser) updateComplaintInCloud(next, true).catch(() => {});
        return next;
      });

      if (firebaseUser) createEscalationInCloud(escRec).catch(() => {});

      const notif: AppNotification = {
        notificationId: `NOTIF-${Date.now()}`,
        recipientRole: toLevel === 'district' ? 'district_officer' : 'municipal_officer',
        recipientOfficerId: escRec.receivingOfficerId,
        complaintId,
        title: `Manual Escalation Received: ${complaintId}`,
        message: `${actor.name} escalated to ${toLevel} level: ${reason.trim()}`,
        severity: 'warning',
        read: false,
        createdAt: nowIso,
        isDemoData: target.isDemoData,
      };

      return {
        ...prev,
        complaints: updatedComplaints,
        escalations: [escRec, ...prev.escalations],
        notifications: [notif, ...prev.notifications],
      };
    });
  };

  const citizenRequestEscalation = (complaintId: string, reason: string) => {
    if (!reason.trim()) return;
    const now = new Date();
    const nowIso = now.toISOString();

    setState((prev) => {
      const target = prev.complaints.find((c) => c.complaintId === complaintId);
      if (!target) return prev;

      const fromLevel = target.escalationLevel;
      const toLevel = getNextEscalationLevel(fromLevel);
      const escRec = createEscalationRecord({
        complaint: target,
        fromLevel,
        toLevel,
        reason: `Citizen escalation request: ${reason.trim()}`,
        triggerType: 'citizen_request',
        initiatedByName: activeCitizen.fullName,
        initiatedByRole: 'Citizen',
        breachKey: `${complaintId}:citizen_request:${toLevel}:${Date.now()}`,
        officers: filterOfficersForLiveMode(prev.officers, liveDataOnly),
        config: prev.config,
        now,
      });

      const updatedComplaints = prev.complaints.map((c) => {
        if (c.complaintId !== complaintId) return c;
        let next: Complaint = {
          ...c,
          escalationLevel: toLevel,
          isEscalated: true,
          followUpCount: c.followUpCount + 1,
          updatedAt: nowIso,
          latestUpdate: `Citizen ${activeCitizen.fullName} requested escalation to ${toLevel} level. Routed to ${escRec.receivingOfficerName}.`,
          timeline: [
            ...c.timeline,
            {
              id: `TL-${Date.now()}`,
              timestamp: nowIso,
              type: 'escalation',
              title: `Citizen Requested Escalation (${fromLevel} → ${toLevel})`,
              description: `${reason.trim()} — Routed to ${escRec.receivingOfficerName} (${escRec.receivingOfficerDesignation}).`,
              actorName: activeCitizen.fullName,
              actorRole: 'Citizen',
              metadata: {
                fromLevel,
                toLevel,
                receivingOfficerName: escRec.receivingOfficerName,
                escalationReason: reason.trim(),
                currentAction: escRec.currentAction,
              },
            },
          ],
        };
        next = recalculateComplaintEtr(
          next,
          prev.complaints,
          prev.config,
          `Citizen requested escalation to ${toLevel} authority; recalculated with escalated oversight.`,
          'Citizen Escalation Request',
          now
        );
        if (firebaseUser) updateComplaintInCloud(next, false).catch(() => {});
        return next;
      });

      if (firebaseUser) createEscalationInCloud(escRec).catch(() => {});

      const notif: AppNotification = {
        notificationId: `NOTIF-${Date.now()}`,
        recipientRole: toLevel === 'district' ? 'district_officer' : 'municipal_officer',
        recipientOfficerId: escRec.receivingOfficerId,
        complaintId,
        title: `Citizen Escalation Request: ${complaintId}`,
        message: `${activeCitizen.fullName} requested intervention: ${reason.trim()}`,
        severity: 'warning',
        read: false,
        createdAt: nowIso,
        isDemoData: target.isDemoData,
      };

      return {
        ...prev,
        complaints: updatedComplaints,
        escalations: [escRec, ...prev.escalations],
        notifications: [notif, ...prev.notifications],
      };
    });
  };

  const acknowledgeEscalation = (escalationId: string, actionNote: string) => {
    const actor = getCurrentActor();
    const nowIso = new Date().toISOString();

    setState((prev) => {
      const targetEsc = prev.escalations.find((e) => e.escalationId === escalationId);
      if (!targetEsc) return prev;

      const updatedEscalations = prev.escalations.map((e) => {
        if (e.escalationId !== escalationId) return e;
        const updatedEsc = {
          ...e,
          status: 'Acknowledged' as const,
          acknowledgedAt: nowIso,
          receivingOfficerName: actor.name,
          receivingOfficerDesignation: actor.role,
          currentAction:
            actionNote.trim() || `Acknowledged and ownership assumed by ${actor.name}.`,
        };
        if (firebaseUser) acknowledgeEscalationInCloud(updatedEsc).catch(() => {});
        return updatedEsc;
      });

      const updatedComplaints = prev.complaints.map((c) => {
        if (c.complaintId !== targetEsc.complaintId) return c;
        return {
          ...c,
          updatedAt: nowIso,
          latestUpdate: `Escalation acknowledged by ${actor.name} (${actor.role}): ${
            actionNote.trim() || 'Senior intervention underway.'
          }`,
          timeline: [
            ...c.timeline,
            {
              id: `TL-${Date.now()}`,
              timestamp: nowIso,
              type: 'escalation_ack' as const,
              title: `Escalation Acknowledged by ${actor.role}`,
              description: `${actor.name} assumed senior oversight: ${
                actionNote.trim() || 'Directing department resources.'
              }`,
              actorName: actor.name,
              actorRole: actor.role,
            },
          ],
        };
      });

      const notif: AppNotification = {
        notificationId: `NOTIF-${Date.now()}`,
        recipientRole: 'citizen',
        complaintId: targetEsc.complaintId,
        title: `Senior Officer Took Ownership: ${targetEsc.complaintId}`,
        message: `${actor.name} (${actor.role}) acknowledged the escalation.`,
        severity: 'info',
        read: false,
        createdAt: nowIso,
        isDemoData: targetEsc.isDemoData,
      };

      return {
        ...prev,
        escalations: updatedEscalations,
        complaints: updatedComplaints,
        notifications: [notif, ...prev.notifications],
      };
    });
  };

  const submitCitizenFeedback = (
    complaintId: string,
    feedback: Omit<CitizenFeedback, 'submittedAt'>
  ) => {
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      complaints: prev.complaints.map((c) => {
        if (c.complaintId !== complaintId) return c;
        const next: Complaint = {
          ...c,
          status: feedback.confirmedResolved ? 'Closed' : c.status,
          updatedAt: nowIso,
          citizenFeedback: { ...feedback, submittedAt: nowIso },
          latestUpdate: feedback.confirmedResolved
            ? `Citizen ${activeCitizen.fullName} confirmed resolution (${feedback.rating}/5 stars).`
            : `Citizen ${activeCitizen.fullName} submitted feedback (${feedback.rating}/5 stars).`,
          timeline: [
            ...c.timeline,
            {
              id: `TL-${Date.now()}`,
              timestamp: nowIso,
              type: 'feedback',
              title: feedback.confirmedResolved
                ? 'Citizen Confirmed Resolution & Closed Case'
                : 'Citizen Feedback Recorded',
              description: `Rating: ${feedback.rating}/5 — ${feedback.comment || 'No comment added.'}`,
              actorName: activeCitizen.fullName,
              actorRole: 'Citizen',
            },
          ],
        };
        if (firebaseUser) updateComplaintInCloud(next, false).catch(() => {});
        return next;
      }),
    }));
  };

  const reopenComplaint = (complaintId: string, reason: string) => {
    if (!reason.trim()) return;
    const now = new Date();
    const nowIso = now.toISOString();
    setState((prev) => ({
      ...prev,
      complaints: prev.complaints.map((c) => {
        if (c.complaintId !== complaintId) return c;
        let next: Complaint = {
          ...c,
          status: 'Reopened',
          resolvedAt: undefined,
          updatedAt: nowIso,
          latestUpdate: `Reopened by ${activeCitizen.fullName}: ${reason.trim()}`,
          timeline: [
            ...c.timeline,
            {
              id: `TL-${Date.now()}`,
              timestamp: nowIso,
              type: 'reopened',
              title: 'Complaint Reopened by Citizen',
              description: reason.trim(),
              actorName: activeCitizen.fullName,
              actorRole: 'Citizen',
            },
          ],
        };
        next = recalculateComplaintEtr(
          next,
          prev.complaints,
          prev.config,
          `Reopened by citizen (${reason.trim()}); re-inspection multiplier applied.`,
          'Issue Reopened',
          now
        );
        if (firebaseUser) updateComplaintInCloud(next, false).catch(() => {});
        return next;
      }),
    }));
  };

  const runAutoEscalationSweep = (): number => {
    const now = new Date();
    const nowIso = now.toISOString();
    let triggeredCount = 0;

    setState((prev) => {
      const nextEscalations = [...prev.escalations];
      const addedNotifs: AppNotification[] = [];

      const nextComplaints = prev.complaints.map((c) => {
        if (liveDataOnly && c.isDemoData) return c;
        const candidate = evaluateAutoEscalation(c, nextEscalations, prev.config, now);
        if (!candidate) return c;
        triggeredCount += 1;

        const escRec = createEscalationRecord({
          complaint: c,
          fromLevel: candidate.fromLevel,
          toLevel: candidate.toLevel,
          reason: candidate.reason,
          triggerType: candidate.triggerType,
          initiatedByName: 'CivicPulse Escalation Engine',
          initiatedByRole: 'System Policy',
          breachKey: candidate.breachKey,
          officers: filterOfficersForLiveMode(prev.officers, liveDataOnly),
          config: prev.config,
          now,
        });
        nextEscalations.unshift(escRec);
        addedNotifs.push({
          notificationId: `NOTIF-${Date.now()}-${triggeredCount}`,
          recipientRole:
            candidate.toLevel === 'district' ? 'district_officer' : 'municipal_officer',
          recipientOfficerId: escRec.receivingOfficerId,
          complaintId: c.complaintId,
          title: `SLA Breach Auto-Escalation: ${c.complaintId}`,
          message: candidate.reason,
          severity: 'warning',
          read: false,
          createdAt: nowIso,
          isDemoData: c.isDemoData,
        });

        let updated: Complaint = {
          ...c,
          escalationLevel: candidate.toLevel,
          isEscalated: true,
          updatedAt: nowIso,
          latestUpdate: `${candidate.reason} Routed to ${escRec.receivingOfficerName}.`,
          timeline: [
            ...c.timeline,
            {
              id: `TL-${Date.now()}-${triggeredCount}`,
              timestamp: nowIso,
              type: 'escalation',
              title: `Auto-Escalated (${candidate.fromLevel} → ${candidate.toLevel})`,
              description: `${candidate.reason} Receiving Officer: ${escRec.receivingOfficerName}.`,
              actorName: 'CivicPulse Escalation Engine',
              actorRole: 'System Policy',
              metadata: {
                fromLevel: candidate.fromLevel,
                toLevel: candidate.toLevel,
                receivingOfficerName: escRec.receivingOfficerName,
                escalationReason: candidate.reason,
                currentAction: escRec.currentAction,
              },
            },
          ],
        };
        updated = recalculateComplaintEtr(
          updated,
          prev.complaints,
          prev.config,
          `Auto-escalated due to ${candidate.triggerType}.`,
          'SLA Auto-Escalation',
          now
        );
        return updated;
      });

      return {
        ...prev,
        complaints: nextComplaints,
        escalations: nextEscalations,
        notifications: [...addedNotifs, ...prev.notifications],
      };
    });

    return triggeredCount;
  };

  const updateSystemConfig = (
    nextConfig: SystemConfig,
    section: string,
    summary: string,
    prevSummary?: string,
    newSummary?: string
  ) => {
    const actor = getCurrentActor();
    const now = new Date();
    const nowIso = now.toISOString();

    const stampedConfig: SystemConfig = {
      ...nextConfig,
      updatedAt: nowIso,
      updatedByName: actor.name,
    };

    const auditEntry: AuditLogEntry = {
      logId: `AUD-${Date.now().toString(36).toUpperCase()}`,
      timestamp: nowIso,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      section,
      summary,
      previousValue: prevSummary,
      newValue: newSummary,
    };

    setState((prev) => {
      // Dynamically recalculate ETR for all open complaints when baselines, workload rules, or resources change
      const recalculatedComplaints = prev.complaints.map((c) => {
        if (c.status === 'Resolved' || c.status === 'Closed') return c;
        const nextSla = computeSlaDeadlines(c.category, c.severity, c.submittedAt, stampedConfig);
        const withNewSla: Complaint = {
          ...c,
          slaResponseDeadline: nextSla.slaResponseDeadline,
          slaResolutionDeadline: nextSla.slaResolutionDeadline,
        };
        return recalculateComplaintEtr(
          withNewSla,
          prev.complaints,
          stampedConfig,
          `Administrator updated ${section}: ${summary}`,
          `Admin Config (${section})`,
          now
        );
      });

      return {
        ...prev,
        config: stampedConfig,
        complaints: recalculatedComplaints,
        auditLogs: [auditEntry, ...prev.auditLogs],
      };
    });

    if (firebaseUser) {
      persistConfigAndAuditToCloud(stampedConfig, auditEntry, state.readinessChecklist).catch(() => {});
    }
  };

  const updateOfficerProfile = (updatedOfficer: OfficerProfile) => {
    const actor = getCurrentActor();
    const nowIso = new Date().toISOString();
    setState((prev) => {
      const existing = prev.officers.find((o) => o.officerId === updatedOfficer.officerId);
      const exists = Boolean(existing);
      const nextOfficers = exists
        ? prev.officers.map((o) =>
            o.officerId === updatedOfficer.officerId ? updatedOfficer : o
          )
        : [updatedOfficer, ...prev.officers];

      const auditEntry: AuditLogEntry = {
        logId: `AUD-${Date.now().toString(36).toUpperCase()}`,
        timestamp: nowIso,
        actorUid: actor.uid,
        actorName: actor.name,
        actorRole: actor.role,
        section: 'Officer Directory',
        summary: exists
          ? `Updated officer ${updatedOfficer.fullName} (${updatedOfficer.designation}, ${updatedOfficer.department}, ${updatedOfficer.active ? 'Active' : 'Inactive'}).`
          : `Added officer ${updatedOfficer.fullName} (${updatedOfficer.employeeId}, ${updatedOfficer.designation}).`,
        previousValue: existing
          ? `${existing.fullName} | ${existing.designation} | ${existing.department} | ${existing.active ? 'Active' : 'Inactive'}`
          : 'New Officer',
        newValue: `${updatedOfficer.fullName} | ${updatedOfficer.designation} | ${updatedOfficer.department} | ${updatedOfficer.active ? 'Active' : 'Inactive'}`,
      };

      // Sync officer name/designation on active complaints assigned to this officer
      const syncedComplaints = prev.complaints.map((c) =>
        c.assignedOfficerId === updatedOfficer.officerId
          ? {
              ...c,
              assignedOfficerName: updatedOfficer.fullName,
              assignedOfficerDesignation: updatedOfficer.designation,
            }
          : c
      );

      if (firebaseUser && verifiedRole === 'admin') {
        persistOfficerToCloud(updatedOfficer).catch(() => {});
      }

      return {
        ...prev,
        officers: nextOfficers,
        complaints: syncedComplaints,
        auditLogs: [auditEntry, ...prev.auditLogs],
      };
    });
  };

  const toggleReadinessChecklistItem = (itemId: string) => {
    const actor = getCurrentActor();
    const nowIso = new Date().toISOString();
    setState((prev) => {
      const target = prev.readinessChecklist.find((item) => item.id === itemId);
      if (!target) return prev;
      const nextCompleted = !target.completed;
      const nextChecklist = prev.readinessChecklist.map((item) =>
        item.id === itemId
          ? {
              ...item,
              completed: nextCompleted,
              verifiedBy: nextCompleted ? actor.name : undefined,
              verifiedAt: nextCompleted ? nowIso : undefined,
            }
          : item
      );
      const auditEntry: AuditLogEntry = {
        logId: `AUD-${Date.now().toString(36).toUpperCase()}`,
        timestamp: nowIso,
        actorUid: actor.uid,
        actorName: actor.name,
        actorRole: actor.role,
        section: 'Production Readiness Checklist',
        summary: `${nextCompleted ? 'Verified' : 'Reopened'} checklist item: ${target.title}`,
        previousValue: target.completed ? 'Verified' : 'Pending',
        newValue: nextCompleted ? 'Verified' : 'Pending',
      };
      if (firebaseUser && verifiedRole === 'admin') {
        persistConfigAndAuditToCloud(prev.config, auditEntry, nextChecklist).catch(() => {});
      }
      return {
        ...prev,
        readinessChecklist: nextChecklist,
        auditLogs: [auditEntry, ...prev.auditLogs],
      };
    });
  };

  const markNotificationRead = (notificationId: string) => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.notificationId === notificationId ? { ...n, read: true } : n
      ),
    }));
  };

  const resetDemoData = () => {
    const seed = buildInitialDemoState();
    const fresh: PersistedState = {
      citizens: DEMO_CITIZENS,
      officers: DEMO_OFFICERS,
      officerApplications: [],
      complaints: seed.complaints,
      escalations: seed.escalations,
      config: INITIAL_SYSTEM_CONFIG,
      auditLogs: seed.auditLogs,
      notifications: seed.notifications,
      readinessChecklist: DEFAULT_READINESS_CHECKLIST,
    };
    setState(fresh);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
    } catch {
      // Ignore
    }
  };

  const handleGoogleSignIn = async () => {
    setCloudError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'Google Sign-In cancelled or failed.');
    }
  };

  const handleGoogleSignOut = async () => {
    setCloudError(null);
    await signOutUser();
  };

  const signInWithEmailAccount = async (
    identifier: string,
    password: string
  ): Promise<{ ok: boolean; error?: string }> => {
    setCloudError(null);
    const resolved = resolveCredentialIdentifier(identifier);
    if (resolved.type === 'invalid') {
      return { ok: false, error: resolved.error };
    }
    if (password.length < 6) {
      return { ok: false, error: 'Please enter your password (at least 6 characters).' };
    }
    try {
      await signInWithEmailCredentials(resolved.authEmail, password);
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed.';
      if (msg.includes('auth/operation-not-allowed')) {
        return {
          ok: false,
          error:
            'Email/Password Sign-In (required for Mobile & Email login) is not enabled in Firebase Console yet. Use Google Sign-In or enable Email/Password under Firebase Authentication.',
        };
      }
      if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password')) {
        return {
          ok: false,
          error:
            resolved.type === 'phone'
              ? 'Invalid mobile number or password. Please verify your credentials.'
              : 'Invalid email or password. Please verify your credentials.',
        };
      }
      return { ok: false, error: msg };
    }
  };

  const registerCitizenAccount = async (
    input: RegisterCitizenInput
  ): Promise<{ ok: boolean; citizen?: CitizenProfile; note?: string; error?: string }> => {
    setCloudError(null);
    if (input.fullName.trim().length < 2) {
      return { ok: false, error: 'Full name must be at least 2 characters.' };
    }

    const method = input.loginMethod ?? (input.email.trim().includes('@') ? 'email' : 'phone');
    const normalizedMobile = input.mobile.trim() ? normalizeIndianMobile(input.mobile) : null;
    const formattedMobile = normalizedMobile
      ? formatIndianMobileDisplay(normalizedMobile)
      : input.mobile.trim();

    let authEmail = input.email.trim().toLowerCase();

    if (!firebaseUser) {
      if (method === 'phone') {
        if (!normalizedMobile) {
          return {
            ok: false,
            error: 'Please enter a valid 10-digit Indian mobile number (e.g., 9848012345).',
          };
        }
        authEmail = mobileToSyntheticAuthEmail(normalizedMobile);
      } else {
        if (!authEmail.includes('@')) {
          return { ok: false, error: 'Please enter a valid email address.' };
        }
      }

      if (!input.password || input.password.length < 8) {
        return { ok: false, error: 'Password must be at least 8 characters.' };
      }
    } else if (!authEmail && !normalizedMobile) {
      authEmail = firebaseUser.email ?? '';
    }

    if (!/^[1-9][0-9]{5}$/.test(input.pincode.trim())) {
      return { ok: false, error: 'Please provide a valid 6-digit Indian PIN code.' };
    }

    let resolvedUser: User | null = firebaseUser;
    let note: string | undefined;

    if (!resolvedUser && input.password) {
      try {
        resolvedUser = await registerWithEmailPassword(
          authEmail,
          input.password,
          input.fullName.trim()
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('auth/email-already-in-use')) {
          return {
            ok: false,
            error:
              method === 'phone'
                ? 'An account with this mobile number already exists. Please use the Sign In tab.'
                : 'An account with this email already exists. Please use the Sign In tab.',
          };
        }
        if (msg.includes('auth/operation-not-allowed')) {
          note =
            'Citizen profile registered in active session. (Enable Email/Password in Firebase Auth to sync mobile/email logins directly to Firestore.)';
        } else {
          note = `Citizen profile registered in active session (${msg}).`;
        }
      }
    }

    let citizenId = `CIT-${Date.now().toString(36).toUpperCase().slice(-6)}`;
    if (resolvedUser) {
      try {
        const synced = await upsertCitizenProfileInCloud(resolvedUser, {
          fullName: input.fullName.trim(),
          pincode: input.pincode.trim(),
          district: input.district,
          municipality: input.municipality,
          ward: input.ward,
          preferredLanguage: input.preferredLanguage,
          mobile: formattedMobile,
          overwriteExisting: true,
        });
        citizenId = synced.citizenId;
        note =
          method === 'phone'
            ? `Mobile login (${formattedMobile}) created with zero billing and saved to Firestore with isolated PII storage.`
            : 'Verified Citizen account created and saved to Firestore with isolated PII storage.';
      } catch {
        note = 'Account signed in and Citizen profile saved in portal session.';
      }
    }

    const displayContactEmail = input.email.trim()
      ? input.email.trim()
      : formattedMobile
        ? `${formattedMobile} (Mobile Login)`
        : formatAccountIdentifierForDisplay(resolvedUser?.email);

    const newCitizen: CitizenProfile = {
      citizenId,
      uid: resolvedUser?.uid ?? `cit-local-${Date.now().toString(36)}`,
      fullName: input.fullName.trim(),
      email: displayContactEmail,
      mobile: formattedMobile || undefined,
      preferredLanguage: input.preferredLanguage,
      pincode: input.pincode.trim(),
      district: input.district,
      municipality: input.municipality,
      ward: input.ward,
      registrationDate: new Date().toISOString().slice(0, 10),
      isDemoData: false,
    };

    setState((prev) => ({
      ...prev,
      citizens: [
        newCitizen,
        ...prev.citizens.filter(
          (c) => c.citizenId !== newCitizen.citizenId && c.uid !== newCitizen.uid
        ),
      ],
    }));
    setActiveCitizenId(newCitizen.citizenId);
    setLanguage(input.preferredLanguage);
    setViewerRole('citizen');

    return { ok: true, citizen: newCitizen, note };
  };

  const registerOfficerAccount = async (
    input: RegisterOfficerInput
  ): Promise<{ ok: boolean; application?: OfficerRegistrationRequest; note?: string; error?: string }> => {
    setCloudError(null);
    if (input.fullName.trim().length < 2) {
      return { ok: false, error: 'Officer full name must be at least 2 characters.' };
    }
    if (input.employeeId.trim().length < 3) {
      return { ok: false, error: 'Official Employee / Officer ID is required (e.g., EMP-AP-104).' };
    }

    const method = input.loginMethod ?? (input.email.trim().includes('@') ? 'email' : 'phone');
    const normalizedMobile = input.mobile.trim() ? normalizeIndianMobile(input.mobile) : null;
    const formattedMobile = normalizedMobile
      ? formatIndianMobileDisplay(normalizedMobile)
      : input.mobile.trim();

    let authEmail = input.email.trim().toLowerCase();

    if (!firebaseUser) {
      if (method === 'phone') {
        if (!normalizedMobile) {
          return {
            ok: false,
            error: 'Please enter a valid 10-digit Indian official mobile number (e.g., 9848011223).',
          };
        }
        authEmail = mobileToSyntheticAuthEmail(normalizedMobile);
      } else {
        if (!authEmail.includes('@')) {
          return { ok: false, error: 'Please enter a valid official email address.' };
        }
      }

      if (!input.password || input.password.length < 8) {
        return { ok: false, error: 'Password must be at least 8 characters.' };
      }
    } else if (!authEmail && !normalizedMobile) {
      authEmail = firebaseUser.email ?? '';
    }

    if (!/^[1-9][0-9]{5}$/.test(input.pincode.trim())) {
      return { ok: false, error: 'Please provide a valid 6-digit jurisdiction PIN code.' };
    }

    let resolvedUser: User | null = firebaseUser;
    let note: string | undefined;

    if (!resolvedUser && input.password) {
      try {
        resolvedUser = await registerWithEmailPassword(
          authEmail,
          input.password,
          input.fullName.trim()
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('auth/email-already-in-use')) {
          return {
            ok: false,
            error:
              method === 'phone'
                ? 'An account with this mobile number already exists. Sign in first, then submit officer verification.'
                : 'An account with this official email already exists. Sign in first, then submit officer verification.',
          };
        }
        note =
          'Officer credential verification request logged in portal queue. Administrator approval is required before activation.';
      }
    }

    const nowIso = new Date().toISOString();
    const displayEmail = input.email.trim()
      ? input.email.trim()
      : formattedMobile
        ? `${formattedMobile} (Mobile Login)`
        : formatAccountIdentifierForDisplay(resolvedUser?.email) || 'Not provided';

    const application: OfficerRegistrationRequest = {
      applicationId: `OFFAPP-${Date.now().toString(36).toUpperCase().slice(-6)}`,
      uid: resolvedUser?.uid ?? `off-pending-${Date.now().toString(36)}`,
      fullName: input.fullName.trim(),
      employeeId: input.employeeId.trim().toUpperCase(),
      designation: input.designation,
      department: input.department,
      adminLevel: input.adminLevel,
      pincode: input.pincode.trim(),
      district: input.district,
      municipality: input.municipality,
      ward: input.ward || undefined,
      email: displayEmail,
      mobile: formattedMobile || 'Not provided',
      officePhone: input.officePhone.trim() || 'Not provided',
      status: 'Pending Verification',
      submittedAt: nowIso,
    };

    if (resolvedUser) {
      try {
        await submitOfficerApplicationToCloud(application);
        note =
          'Officer credential application saved to Firestore (/officerApplications) for Administrator verification.';
      } catch {
        note =
          'Officer credential application submitted to portal verification queue for Administrator approval.';
      }
    }

    const adminNotif: AppNotification = {
      notificationId: `NOTIF-OFFAPP-${Date.now()}`,
      recipientRole: 'admin',
      title: `Officer Credential Verification Pending: ${application.fullName}`,
      message: `${application.employeeId} · ${application.designation} (${application.department}) — PIN ${application.pincode}, ${application.municipality}. Review in Identity Directory.`,
      severity: 'info',
      read: false,
      createdAt: nowIso,
    };

    setState((prev) => ({
      ...prev,
      officerApplications: [application, ...prev.officerApplications],
      notifications: [adminNotif, ...prev.notifications],
    }));

    return { ok: true, application, note };
  };

  const reviewOfficerApplication = (
    applicationId: string,
    decision: 'Approved' | 'Rejected'
  ) => {
    const actor = getCurrentActor();
    const nowIso = new Date().toISOString();

    setState((prev) => {
      const target = prev.officerApplications.find((a) => a.applicationId === applicationId);
      if (!target || target.status !== 'Pending Verification') return prev;

      const updatedApplications = prev.officerApplications.map((a) =>
        a.applicationId === applicationId
          ? {
              ...a,
              status: decision,
              reviewedAt: nowIso,
              reviewedByName: actor.name,
            }
          : a
      );

      let nextOfficers = prev.officers;
      if (decision === 'Approved') {
        const newOfficer: OfficerProfile = {
          officerId: `OFF-VER-${Date.now().toString(36).toUpperCase().slice(-5)}`,
          employeeId: target.employeeId,
          uid: target.uid,
          fullName: target.fullName,
          designation: target.designation,
          department: target.department,
          adminLevel: target.adminLevel,
          pincode: target.pincode,
          district: target.district,
          municipality: target.municipality,
          ward: target.ward,
          privateContact: {
            email: target.email,
            mobile: target.mobile,
            officePhone: target.officePhone,
          },
          active: true,
          isDemoData: false,
        };
        nextOfficers = [newOfficer, ...prev.officers];
        if (firebaseUser && verifiedRole === 'admin') {
          persistOfficerToCloud(newOfficer).catch(() => {});
        }
      }

      if (firebaseUser && verifiedRole === 'admin') {
        updateOfficerApplicationStatusInCloud(applicationId, decision, actor.name).catch(() => {});
      }

      const auditEntry: AuditLogEntry = {
        logId: `AUD-${Date.now().toString(36).toUpperCase()}`,
        timestamp: nowIso,
        actorUid: actor.uid,
        actorName: actor.name,
        actorRole: actor.role,
        section: 'Officer Credential Verification',
        summary: `${decision} officer registration for ${target.fullName} (${target.employeeId}, ${target.designation}, PIN ${target.pincode}).`,
        previousValue: 'Pending Verification',
        newValue: decision,
      };

      return {
        ...prev,
        officerApplications: updatedApplications,
        officers: nextOfficers,
        auditLogs: [auditEntry, ...prev.auditLogs],
      };
    });
  };

  return (
    <CivicContext.Provider
      value={{
        language,
        setLanguage,
        viewerRole,
        setViewerRole,
        activeCitizen,
        activeOfficer,
        setActiveCitizenId,
        setActiveOfficerId,
        citizens: visibleCitizens,
        officers: visibleOfficers,
        officerApplications: state.officerApplications,
        complaints: visibleComplaints,
        escalations: visibleEscalations,
        config: state.config,
        auditLogs: visibleAuditLogs,
        notifications: visibleNotifications,
        readinessChecklist: state.readinessChecklist,
        firebaseUser,
        verifiedRole,
        firestoreOnline,
        authReady,
        cloudError,
        liveDataOnly,
        setLiveDataOnly,
        activeRealtimeStreams,
        handleGoogleSignIn,
        handleGoogleSignOut,
        signInWithEmailAccount,
        registerCitizenAccount,
        registerOfficerAccount,
        reviewOfficerApplication,
        submitComplaint,
        acceptComplaint,
        assignOfficerAndStaff,
        updateComplaintStatus,
        manualEscalateComplaint,
        citizenRequestEscalation,
        acknowledgeEscalation,
        submitCitizenFeedback,
        reopenComplaint,
        runAutoEscalationSweep,
        updateSystemConfig,
        updateOfficerProfile,
        toggleReadinessChecklistItem,
        markNotificationRead,
        resetDemoData,
      }}
    >
      {children}
    </CivicContext.Provider>
  );
};

export function useCivicStore(): CivicContextValue {
  const ctx = useContext(CivicContext);
  if (!ctx) throw new Error('useCivicStore must be used inside CivicProvider');
  return ctx;
}
