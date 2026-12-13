import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  serverTimestamp,
  collection,
  query,
  where,
  limit,
  onSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  AuditLogEntry,
  CitizenProfile,
  Complaint,
  EscalationRecord,
  OfficerProfile,
  OfficerRegistrationRequest,
  ReadinessChecklistItem,
  SystemConfig,
  VerifiedAuthRole,
} from '../types/civic';
import { sanitizePhotoUrlsForFirestore } from '../utils/exportAndSecurity';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const FIREBASE_PROJECT_META = {
  projectId: firebaseConfig.projectId,
  databaseId: firebaseConfig.firestoreDatabaseId,
  authDomain: firebaseConfig.authDomain,
};

const BOOTSTRAP_ADMIN_EMAIL = 'tejaachowdaryy@gmail.com';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;
let lastConnectionOk = false;

export async function testConnection(): Promise<boolean> {
  if (connectionTested) return lastConnectionOk;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    lastConnectionOk = true;
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      lastConnectionOk = false;
      return false;
    }
    // Permission denied on /test/connection is expected under default-deny rules and confirms online connectivity
    lastConnectionOk = true;
    return true;
  }
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function registerWithEmailPassword(
  email: string,
  password: string,
  fullName: string
): Promise<User> {
  const result = await createUserWithEmailAndPassword(auth, email.trim(), password);
  if (fullName.trim()) {
    await updateProfile(result.user, { displayName: fullName.trim().slice(0, 120) });
  }
  return result.user;
}

export async function signInWithEmailCredentials(
  email: string,
  password: string
): Promise<User> {
  const result = await signInWithEmailAndPassword(auth, email.trim(), password);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export function subscribeToAuth(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

/**
 * Resolves the user's verified server-side role from Firebase Auth + Firestore allowlists.
 */
export async function resolveVerifiedRole(user: User): Promise<VerifiedAuthRole> {
  if (user.emailVerified && user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL) {
    return 'admin';
  }
  try {
    const adminSnap = await getDoc(doc(db, 'admins', user.uid));
    if (adminSnap.exists()) return 'admin';
  } catch {
    // Non-admin read denial expected if not in admins
  }
  try {
    const officerSnap = await getDoc(doc(db, 'officers', user.uid));
    if (officerSnap.exists()) return 'officer';
  } catch {
    // Not registered as officer
  }
  return 'citizen';
}

/**
 * Provisions or syncs an authenticated citizen's profile + isolated private contact document.
 * By default (overwriteExisting = false), an existing cloud profile's registered village/ward/PIN
 * is preserved and returned rather than overwritten with fallback defaults.
 */
export async function upsertCitizenProfileInCloud(
  user: User,
  defaults: Pick<CitizenProfile, 'district' | 'municipality' | 'ward' | 'preferredLanguage'> & {
    pincode?: string;
    mobile?: string;
    fullName?: string;
    overwriteExisting?: boolean;
  }
): Promise<CitizenProfile> {
  const safeUid = user.uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
  const citizenId = `CIT-${safeUid}`;
  const profilePath = `citizens/${citizenId}`;
  const privatePath = `citizens/${citizenId}/private/contact`;

  try {
    const profileRef = doc(db, 'citizens', citizenId);
    const existing = await getDoc(profileRef);
    const fullName = (
      defaults.fullName ||
      user.displayName ||
      user.email?.split('@')[0] ||
      'Verified Citizen'
    ).slice(0, 120);

    let resolvedProfile: CitizenProfile;

    if (!existing.exists()) {
      const registrationDate = new Date().toISOString().slice(0, 10);
      await setDoc(profileRef, {
        citizenId,
        uid: user.uid,
        fullName,
        preferredLanguage: defaults.preferredLanguage,
        ...(defaults.pincode ? { pincode: defaults.pincode.slice(0, 10) } : {}),
        district: defaults.district.slice(0, 80),
        municipality: defaults.municipality.slice(0, 80),
        ward: defaults.ward.slice(0, 60),
        registrationDate,
        isDemoData: false,
      });
      resolvedProfile = {
        citizenId,
        uid: user.uid,
        fullName,
        email: user.email || '',
        mobile: defaults.mobile?.trim() || '',
        preferredLanguage: defaults.preferredLanguage,
        pincode: defaults.pincode?.slice(0, 10),
        district: defaults.district.slice(0, 80),
        municipality: defaults.municipality.slice(0, 80),
        ward: defaults.ward.slice(0, 60),
        registrationDate,
        isDemoData: false,
      };
    } else if (defaults.overwriteExisting) {
      const existingData = existing.data() as Record<string, unknown>;
      await updateDoc(profileRef, {
        fullName,
        preferredLanguage: defaults.preferredLanguage,
        ...(defaults.pincode ? { pincode: defaults.pincode.slice(0, 10) } : {}),
        district: defaults.district.slice(0, 80),
        municipality: defaults.municipality.slice(0, 80),
        ward: defaults.ward.slice(0, 60),
      });
      resolvedProfile = {
        citizenId,
        uid: user.uid,
        fullName,
        email: user.email || '',
        mobile: defaults.mobile?.trim() || '',
        preferredLanguage: defaults.preferredLanguage,
        pincode: defaults.pincode?.slice(0, 10),
        district: defaults.district.slice(0, 80),
        municipality: defaults.municipality.slice(0, 80),
        ward: defaults.ward.slice(0, 60),
        registrationDate: String(existingData.registrationDate ?? new Date().toISOString().slice(0, 10)),
        isDemoData: false,
      };
    } else {
      const existingData = existing.data() as Record<string, unknown>;
      resolvedProfile = {
        citizenId,
        uid: user.uid,
        fullName: String(existingData.fullName ?? fullName),
        email: user.email || '',
        mobile: defaults.mobile?.trim() || '',
        preferredLanguage: (existingData.preferredLanguage as CitizenProfile['preferredLanguage']) ?? 'en',
        pincode: typeof existingData.pincode === 'string' ? existingData.pincode : defaults.pincode,
        district: String(existingData.district ?? defaults.district),
        municipality: String(existingData.municipality ?? defaults.municipality),
        ward: String(existingData.ward ?? defaults.ward),
        registrationDate: String(existingData.registrationDate ?? new Date().toISOString().slice(0, 10)),
        isDemoData: false,
      };
    }

    const privateRef = doc(db, 'citizens', citizenId, 'private', 'contact');
    const existingPrivate = await getDoc(privateRef);
    const privatePayload: Record<string, unknown> = {
      ownerUid: user.uid,
      email: (user.email || '').slice(0, 160),
    };
    if (defaults.mobile && defaults.mobile.trim()) {
      privatePayload.mobile = defaults.mobile.trim().slice(0, 32);
    }
    if (!existingPrivate.exists()) {
      await setDoc(privateRef, privatePayload);
    } else {
      const privData = existingPrivate.data() as Record<string, unknown>;
      if (typeof privData.mobile === 'string' && !resolvedProfile.mobile) {
        resolvedProfile.mobile = privData.mobile;
      }
      if (typeof privData.email === 'string' && privData.email) {
        resolvedProfile.email = privData.email;
      }
      if (defaults.overwriteExisting && defaults.mobile && defaults.mobile.trim()) {
        await updateDoc(privateRef, {
          email: (user.email || '').slice(0, 160),
          mobile: defaults.mobile.trim().slice(0, 32),
        });
      }
    }
    return resolvedProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${profilePath} | ${privatePath}`);
  }
}

export async function submitOfficerApplicationToCloud(
  application: OfficerRegistrationRequest
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const path = `officerApplications/${application.applicationId}`;
  try {
    await setDoc(doc(db, 'officerApplications', application.applicationId), {
      applicationId: application.applicationId,
      uid: user.uid,
      fullName: application.fullName.slice(0, 120),
      employeeId: application.employeeId.slice(0, 64),
      designation: application.designation.slice(0, 80),
      department: application.department,
      adminLevel: application.adminLevel,
      pincode: application.pincode.slice(0, 10),
      district: application.district.slice(0, 80),
      municipality: application.municipality.slice(0, 80),
      ward: (application.ward ?? '').slice(0, 60),
      email: application.email.slice(0, 160),
      mobile: application.mobile.slice(0, 32),
      officePhone: application.officePhone.slice(0, 32),
      status: 'Pending Verification',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createComplaintInCloud(complaint: Complaint): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const path = `complaints/${complaint.complaintId}`;
  try {
    await setDoc(doc(db, 'complaints', complaint.complaintId), {
      complaintId: complaint.complaintId,
      ownerUid: user.uid,
      citizenId: complaint.citizenId.slice(0, 64),
      citizenName: complaint.citizenName.slice(0, 120),
      title: complaint.title.slice(0, 180),
      description: complaint.description.slice(0, 3000),
      language: complaint.language,
      category: complaint.category,
      severity: complaint.severity,
      priorityScore: complaint.priorityScore,
      priorityExplanation: complaint.priorityExplanation.slice(0, 600),
      department: complaint.department,
      ...(complaint.pincode ? { pincode: complaint.pincode.slice(0, 10) } : {}),
      district: complaint.district.slice(0, 80),
      municipality: complaint.municipality.slice(0, 80),
      ward: complaint.ward.slice(0, 60),
      locality: complaint.locality.slice(0, 160),
      assignedOfficerId: (complaint.assignedOfficerId ?? '').slice(0, 64),
      assignedOfficerName: (complaint.assignedOfficerName ?? '').slice(0, 120),
      assignedOfficerDesignation: (complaint.assignedOfficerDesignation ?? '').slice(0, 80),
      fieldStaffName: (complaint.fieldStaffName ?? '').slice(0, 120),
      status: complaint.status,
      escalationLevel: complaint.escalationLevel,
      isEscalated: complaint.isEscalated,
      delayStatus: complaint.delayStatus,
      etrDate: complaint.etrDate.slice(0, 40),
      etrHoursRemaining: complaint.etrHoursRemaining,
      etrQuality: complaint.etrQuality,
      etrFactors: complaint.etrFactors.slice(0, 12),
      etrIsIllustrative: complaint.etrIsIllustrative,
      etrLastRecalculatedAt: complaint.etrLastRecalculatedAt.slice(0, 40),
      slaResponseDeadline: complaint.slaResponseDeadline.slice(0, 40),
      slaResolutionDeadline: complaint.slaResolutionDeadline.slice(0, 40),
      latestUpdate: complaint.latestUpdate.slice(0, 600),
      onHoldReason: (complaint.onHoldReason ?? '').slice(0, 300),
      evidencePhotos: sanitizePhotoUrlsForFirestore(complaint.evidencePhotos),
      resolutionPhotos: sanitizePhotoUrlsForFirestore(complaint.resolutionPhotos),
      timeline: complaint.timeline.slice(0, 60),
      etrHistory: complaint.etrHistory.slice(0, 30),
      isDemoData: complaint.isDemoData,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Updates only rule-permitted fields so immutable fields (createdAt, ownerUid, citizenId) stay intact.
 */
export async function updateComplaintInCloud(
  complaint: Complaint,
  asOfficerOrAdmin: boolean
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const path = `complaints/${complaint.complaintId}`;
  try {
    const ref = doc(db, 'complaints', complaint.complaintId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      // Only create if this user owns the record
      if (complaint.ownerUid === user.uid) {
        await createComplaintInCloud(complaint);
      }
      return;
    }

    const basePayload: Record<string, unknown> = {
      status: complaint.status,
      escalationLevel: complaint.escalationLevel,
      isEscalated: complaint.isEscalated,
      delayStatus: complaint.delayStatus,
      etrDate: complaint.etrDate.slice(0, 40),
      etrHoursRemaining: complaint.etrHoursRemaining,
      etrFactors: complaint.etrFactors.slice(0, 12),
      etrLastRecalculatedAt: complaint.etrLastRecalculatedAt.slice(0, 40),
      etrHistory: complaint.etrHistory.slice(0, 30),
      latestUpdate: complaint.latestUpdate.slice(0, 600),
      timeline: complaint.timeline.slice(0, 60),
      updatedAt: serverTimestamp(),
    };

    if (asOfficerOrAdmin) {
      basePayload.assignedOfficerId = (complaint.assignedOfficerId ?? '').slice(0, 64);
      basePayload.assignedOfficerName = (complaint.assignedOfficerName ?? '').slice(0, 120);
      basePayload.assignedOfficerDesignation = (complaint.assignedOfficerDesignation ?? '').slice(0, 80);
      basePayload.fieldStaffName = (complaint.fieldStaffName ?? '').slice(0, 120);
      basePayload.department = complaint.department;
      basePayload.etrQuality = complaint.etrQuality;
      basePayload.onHoldReason = (complaint.onHoldReason ?? '').slice(0, 300);
      basePayload.resolutionPhotos = sanitizePhotoUrlsForFirestore(complaint.resolutionPhotos);
    } else if (complaint.citizenFeedback) {
      basePayload.citizenFeedback = complaint.citizenFeedback;
    }

    await updateDoc(ref, basePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createEscalationInCloud(escalation: EscalationRecord): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const path = `escalations/${escalation.escalationId}`;
  try {
    await setDoc(doc(db, 'escalations', escalation.escalationId), {
      escalationId: escalation.escalationId,
      complaintId: escalation.complaintId,
      ownerUid: user.uid,
      department: escalation.department,
      district: escalation.district.slice(0, 80),
      municipality: escalation.municipality.slice(0, 80),
      ward: escalation.ward.slice(0, 60),
      fromLevel: escalation.fromLevel,
      toLevel: escalation.toLevel,
      reason: escalation.reason.slice(0, 600),
      triggerType: escalation.triggerType,
      initiatedByName: escalation.initiatedByName.slice(0, 120),
      initiatedByRole: escalation.initiatedByRole.slice(0, 60),
      receivingOfficerId: escalation.receivingOfficerId.slice(0, 64),
      receivingOfficerName: escalation.receivingOfficerName.slice(0, 120),
      status: escalation.status,
      ackDueAt: escalation.ackDueAt.slice(0, 40),
      currentAction: escalation.currentAction.slice(0, 400),
      breachKey: escalation.breachKey.slice(0, 120),
      isDemoData: escalation.isDemoData,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function acknowledgeEscalationInCloud(escalation: EscalationRecord): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const path = `escalations/${escalation.escalationId}`;
  try {
    const ref = doc(db, 'escalations', escalation.escalationId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    await updateDoc(ref, {
      status: escalation.status,
      acknowledgedAt: (escalation.acknowledgedAt ?? new Date().toISOString()).slice(0, 40),
      receivingOfficerId: escalation.receivingOfficerId.slice(0, 64),
      receivingOfficerName: escalation.receivingOfficerName.slice(0, 120),
      currentAction: escalation.currentAction.slice(0, 400),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function persistConfigAndAuditToCloud(
  config: SystemConfig,
  auditEntry: AuditLogEntry,
  readinessChecklist?: ReadinessChecklistItem[],
  liveDataOnly?: boolean
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  try {
    const payload: Record<string, unknown> = {
      configId: config.configId,
      etrBaselines: config.etrBaselinesDays,
      slaTargets: {
        responseHours: config.slaResponseHours,
        resolutionHours: config.slaResolutionHours,
      },
      departmentResources: config.departmentResources,
      escalationRules: config.escalationRules,
      notifications: config.notifications,
      updatedByUid: user.uid,
      updatedAt: serverTimestamp(),
    };
    if (readinessChecklist) {
      payload.readinessChecklist = readinessChecklist.slice(0, 30);
    }
    if (typeof liveDataOnly === 'boolean') {
      payload.liveDataOnly = liveDataOnly;
    }

    await setDoc(doc(db, 'systemConfig', config.configId), payload, { merge: true });

    await setDoc(doc(db, 'auditLogs', auditEntry.logId), {
      logId: auditEntry.logId,
      actorUid: user.uid,
      actorName: auditEntry.actorName.slice(0, 120),
      actorRole: auditEntry.actorRole.slice(0, 60),
      section: auditEntry.section.slice(0, 80),
      summary: auditEntry.summary.slice(0, 600),
      previousValue: (auditEntry.previousValue ?? '').slice(0, 600),
      newValue: (auditEntry.newValue ?? '').slice(0, 600),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `systemConfig/${config.configId}`);
  }
}

export async function persistLiveDataOnlyToCloud(liveDataOnly: boolean): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  try {
    await setDoc(
      doc(db, 'systemConfig', 'default'),
      {
        configId: 'default',
        liveDataOnly,
        updatedByUid: user.uid,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch {
    // Non-admin or offline fallback; local preference still applies immediately
  }
}

export async function persistOfficerToCloud(officer: OfficerProfile): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const path = `officers/${officer.officerId}`;
  try {
    await setDoc(doc(db, 'officers', officer.officerId), {
      officerId: officer.officerId,
      employeeId: officer.employeeId.slice(0, 64),
      uid: officer.uid.slice(0, 128),
      fullName: officer.fullName.slice(0, 120),
      designation: officer.designation.slice(0, 80),
      department: officer.department,
      adminLevel: officer.adminLevel,
      ...(officer.pincode ? { pincode: officer.pincode.slice(0, 10) } : {}),
      district: officer.district.slice(0, 80),
      municipality: officer.municipality.slice(0, 80),
      ward: (officer.ward ?? '').slice(0, 60),
      active: officer.active,
      isDemoData: officer.isDemoData,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function toIsoTimestamp(value: unknown, fallback?: unknown): string {
  if (typeof value === 'string' && value.trim()) return value;
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate: () => Date }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  if (fallback !== undefined) return toIsoTimestamp(fallback);
  return new Date().toISOString();
}

function mapCloudComplaintDoc(data: Record<string, unknown>): Complaint {
  return {
    ...data,
    submittedAt: toIsoTimestamp(data.submittedAt, data.createdAt),
    updatedAt: toIsoTimestamp(data.updatedAt, data.createdAt),
    publicHealthSafetyRisk: Boolean(data.publicHealthSafetyRisk),
    requiresImmediateSafetyReview: Boolean(data.requiresImmediateSafetyReview),
    followUpCount: Number(data.followUpCount ?? 0),
    evidencePhotos: Array.isArray(data.evidencePhotos) ? (data.evidencePhotos as string[]) : [],
    resolutionPhotos: Array.isArray(data.resolutionPhotos)
      ? (data.resolutionPhotos as string[])
      : [],
    etrFactors: Array.isArray(data.etrFactors) ? (data.etrFactors as string[]) : [],
    timeline: Array.isArray(data.timeline) ? (data.timeline as Complaint['timeline']) : [],
    etrHistory: Array.isArray(data.etrHistory)
      ? (data.etrHistory as Complaint['etrHistory'])
      : [],
  } as Complaint;
}

export async function updateOfficerApplicationStatusInCloud(
  applicationId: string,
  status: 'Approved' | 'Rejected',
  reviewedByName: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const path = `officerApplications/${applicationId}`;
  try {
    const ref = doc(db, 'officerApplications', applicationId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    await updateDoc(ref, {
      status,
      reviewedByName: reviewedByName.slice(0, 120),
      reviewedAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

const PUBLIC_COMPLAINT_STATUSES = [
  'Submitted',
  'Accepted',
  'Assigned',
  'In Progress',
  'On Hold',
  'Resolved',
  'Closed',
  'Reopened',
];

/**
 * Real-time bounded Firestore listener for authenticated users (respecting RBAC & quota limits).
 * Citizens receive public non-PII community complaints so residents in the same village/area
 * can track local works and view works under supervising officers.
 */
export function subscribeToCloudComplaints(
  _uid: string,
  verifiedRole: VerifiedAuthRole,
  onData: (complaints: Complaint[]) => void,
  onError: (msg: string) => void
): Unsubscribe {
  const path = 'complaints';
  const q =
    verifiedRole === 'admin' || verifiedRole === 'officer'
      ? query(collection(db, path), limit(80))
      : query(collection(db, path), where('status', 'in', PUBLIC_COMPLAINT_STATUSES), limit(80));

  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => mapCloudComplaintDoc(d.data() as Record<string, unknown>));
      onData(items);
    },
    (error) => {
      onError(error.message || 'Unable to stream live complaints from Firestore.');
    }
  );
}

/**
 * Real-time listener for active official officers used in live PIN-code authority routing.
 */
export function subscribeToCloudOfficers(
  verifiedRole: VerifiedAuthRole,
  onData: (officers: OfficerProfile[]) => void,
  onError: (msg: string) => void
): Unsubscribe {
  const q =
    verifiedRole === 'admin'
      ? query(collection(db, 'officers'), limit(100))
      : query(collection(db, 'officers'), where('active', '==', true), limit(100));

  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          officerId: String(data.officerId ?? d.id),
          employeeId: String(data.employeeId ?? ''),
          uid: String(data.uid ?? d.id),
          fullName: String(data.fullName ?? ''),
          designation: String(data.designation ?? 'Ward Officer'),
          department: (data.department as OfficerProfile['department']) ?? 'General Administration',
          adminLevel: (data.adminLevel as OfficerProfile['adminLevel']) ?? 'ward',
          pincode: typeof data.pincode === 'string' ? data.pincode : undefined,
          district: String(data.district ?? ''),
          municipality: String(data.municipality ?? ''),
          ward: typeof data.ward === 'string' && data.ward ? data.ward : undefined,
          privateContact: {
            email: 'Protected in Firestore /private',
            mobile: 'Protected in Firestore /private',
            officePhone: 'Protected in Firestore /private',
          },
          active: Boolean(data.active ?? true),
          isDemoData: Boolean(data.isDemoData ?? false),
        } satisfies OfficerProfile;
      });
      onData(items);
    },
    (error) => {
      onError(error.message || 'Unable to stream active officers from Firestore.');
    }
  );
}

/**
 * Real-time listener for escalations (public non-PII accountability transparency for citizens & officers).
 */
export function subscribeToCloudEscalations(
  _uid: string,
  verifiedRole: VerifiedAuthRole,
  onData: (escalations: EscalationRecord[]) => void,
  onError: (msg: string) => void
): Unsubscribe {
  const q =
    verifiedRole === 'admin' || verifiedRole === 'officer'
      ? query(collection(db, 'escalations'), limit(80))
      : query(
          collection(db, 'escalations'),
          where('status', 'in', ['Pending', 'Acknowledged', 'Resolved']),
          limit(80)
        );

  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          ...data,
          createdAt: toIsoTimestamp(data.createdAt),
          receivingOfficerDesignation: String(data.receivingOfficerDesignation ?? 'Senior Officer'),
        } as EscalationRecord;
      });
      onData(items);
    },
    (error) => {
      onError(error.message || 'Unable to stream escalations from Firestore.');
    }
  );
}

/**
 * Real-time listener for pending/reviewed officer credential applications (Admin only).
 */
export function subscribeToCloudOfficerApplications(
  verifiedRole: VerifiedAuthRole,
  onData: (applications: OfficerRegistrationRequest[]) => void,
  onError: (msg: string) => void
): Unsubscribe {
  if (verifiedRole !== 'admin') {
    return () => {};
  }
  const q = query(collection(db, 'officerApplications'), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          applicationId: String(data.applicationId ?? d.id),
          uid: String(data.uid ?? ''),
          fullName: String(data.fullName ?? ''),
          employeeId: String(data.employeeId ?? ''),
          designation: String(data.designation ?? 'Ward Officer'),
          department: (data.department as OfficerRegistrationRequest['department']) ?? 'General Administration',
          adminLevel: (data.adminLevel as OfficerRegistrationRequest['adminLevel']) ?? 'ward',
          pincode: String(data.pincode ?? ''),
          district: String(data.district ?? ''),
          municipality: String(data.municipality ?? ''),
          ward: typeof data.ward === 'string' && data.ward ? data.ward : undefined,
          email: String(data.email ?? ''),
          mobile: String(data.mobile ?? ''),
          officePhone: String(data.officePhone ?? ''),
          status: (data.status as OfficerRegistrationRequest['status']) ?? 'Pending Verification',
          submittedAt:
            typeof data.submittedAt === 'string' ? data.submittedAt : new Date().toISOString(),
          reviewedByName: typeof data.reviewedByName === 'string' ? data.reviewedByName : undefined,
          reviewedAt: typeof data.reviewedAt === 'string' ? data.reviewedAt : undefined,
        } satisfies OfficerRegistrationRequest;
      });
      onData(items);
    },
    (error) => {
      onError(error.message || 'Unable to stream officer verification queue.');
    }
  );
}

/**
 * Real-time listener for registered live citizen profiles (Admin & Officer access per Firestore rules).
 */
export function subscribeToCloudCitizens(
  verifiedRole: VerifiedAuthRole,
  onData: (citizens: CitizenProfile[]) => void,
  onError: (msg: string) => void
): Unsubscribe {
  if (verifiedRole !== 'admin' && verifiedRole !== 'officer') {
    return () => {};
  }
  const q = query(collection(db, 'citizens'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          citizenId: String(data.citizenId ?? d.id),
          uid: String(data.uid ?? ''),
          fullName: String(data.fullName ?? 'Registered Citizen'),
          preferredLanguage: data.preferredLanguage === 'te' ? 'te' : 'en',
          pincode: typeof data.pincode === 'string' ? data.pincode : '',
          district: String(data.district ?? ''),
          municipality: String(data.municipality ?? ''),
          ward: String(data.ward ?? ''),
          registrationDate: String(data.registrationDate ?? new Date().toISOString().slice(0, 10)),
          email: 'Protected in Firestore /private',
          mobile: 'Protected in Firestore /private',
          isDemoData: Boolean(data.isDemoData ?? false),
        } satisfies CitizenProfile;
      });
      onData(items);
    },
    (error) => {
      onError(error.message || 'Unable to stream live citizen profiles from Firestore.');
    }
  );
}

/**
 * Real-time listener for shared SLA / ETR governance configuration.
 */
export function subscribeToCloudSystemConfig(
  onData: (
    partial: Partial<SystemConfig> & {
      readinessChecklist?: ReadinessChecklistItem[];
      liveDataOnly?: boolean;
    }
  ) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'systemConfig', 'default'),
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as Record<string, unknown>;
      const slaTargets = data.slaTargets as
        | { responseHours?: SystemConfig['slaResponseHours']; resolutionHours?: SystemConfig['slaResolutionHours'] }
        | undefined;
      onData({
        etrBaselinesDays: (data.etrBaselines as SystemConfig['etrBaselinesDays']) ?? undefined,
        slaResponseHours: slaTargets?.responseHours,
        slaResolutionHours: slaTargets?.resolutionHours,
        departmentResources: (data.departmentResources as SystemConfig['departmentResources']) ?? undefined,
        escalationRules: (data.escalationRules as SystemConfig['escalationRules']) ?? undefined,
        notifications: (data.notifications as SystemConfig['notifications']) ?? undefined,
        readinessChecklist: Array.isArray(data.readinessChecklist)
          ? (data.readinessChecklist as ReadinessChecklistItem[])
          : undefined,
        liveDataOnly: typeof data.liveDataOnly === 'boolean' ? data.liveDataOnly : undefined,
      });
    },
    () => {
      // Optional config doc may not exist until first admin save
    }
  );
}
