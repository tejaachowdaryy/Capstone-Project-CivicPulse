import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  setDoc,
  serverTimestamp,
  collection,
  query,
  where,
  limit,
  getDocs,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { AuditLogEntry, Complaint, EscalationRecord, SystemConfig } from '../types/civic';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();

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
export async function testConnection(): Promise<boolean> {
  if (connectionTested) return true;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    // Permission denied on /test/connection is expected under default-deny rules and confirms online connectivity
    return true;
  }
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export function subscribeToAuth(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

export async function persistComplaintToCloud(complaint: Complaint): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const path = `complaints/${complaint.complaintId}`;
  try {
    await setDoc(doc(db, 'complaints', complaint.complaintId), {
      complaintId: complaint.complaintId,
      ownerUid: user.uid,
      citizenId: complaint.citizenId,
      citizenName: complaint.citizenName.slice(0, 120),
      title: complaint.title.slice(0, 180),
      description: complaint.description.slice(0, 3000),
      language: complaint.language,
      category: complaint.category,
      severity: complaint.severity,
      priorityScore: complaint.priorityScore,
      priorityExplanation: complaint.priorityExplanation.slice(0, 600),
      department: complaint.department,
      district: complaint.district,
      municipality: complaint.municipality,
      ward: complaint.ward,
      locality: complaint.locality.slice(0, 160),
      assignedOfficerId: complaint.assignedOfficerId ?? '',
      assignedOfficerName: complaint.assignedOfficerName ?? '',
      assignedOfficerDesignation: complaint.assignedOfficerDesignation ?? '',
      fieldStaffName: complaint.fieldStaffName ?? '',
      status: complaint.status,
      escalationLevel: complaint.escalationLevel,
      isEscalated: complaint.isEscalated,
      delayStatus: complaint.delayStatus,
      etrDate: complaint.etrDate,
      etrHoursRemaining: complaint.etrHoursRemaining,
      etrQuality: complaint.etrQuality,
      etrFactors: complaint.etrFactors.slice(0, 12),
      etrIsIllustrative: complaint.etrIsIllustrative,
      etrLastRecalculatedAt: complaint.etrLastRecalculatedAt,
      slaResponseDeadline: complaint.slaResponseDeadline,
      slaResolutionDeadline: complaint.slaResolutionDeadline,
      latestUpdate: complaint.latestUpdate.slice(0, 600),
      onHoldReason: complaint.onHoldReason ?? '',
      evidencePhotos: complaint.evidencePhotos.slice(0, 6),
      resolutionPhotos: complaint.resolutionPhotos.slice(0, 6),
      timeline: complaint.timeline.slice(0, 60),
      etrHistory: complaint.etrHistory.slice(0, 30),
      isDemoData: complaint.isDemoData,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function persistEscalationToCloud(escalation: EscalationRecord): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const path = `escalations/${escalation.escalationId}`;
  try {
    await setDoc(doc(db, 'escalations', escalation.escalationId), {
      escalationId: escalation.escalationId,
      complaintId: escalation.complaintId,
      ownerUid: user.uid,
      department: escalation.department,
      district: escalation.district,
      municipality: escalation.municipality,
      ward: escalation.ward,
      fromLevel: escalation.fromLevel,
      toLevel: escalation.toLevel,
      reason: escalation.reason.slice(0, 600),
      triggerType: escalation.triggerType,
      initiatedByName: escalation.initiatedByName.slice(0, 120),
      initiatedByRole: escalation.initiatedByRole.slice(0, 60),
      receivingOfficerId: escalation.receivingOfficerId.slice(0, 64),
      receivingOfficerName: escalation.receivingOfficerName.slice(0, 120),
      status: escalation.status,
      ackDueAt: escalation.ackDueAt,
      currentAction: escalation.currentAction.slice(0, 400),
      breachKey: escalation.breachKey.slice(0, 120),
      isDemoData: escalation.isDemoData,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function persistConfigAndAuditToCloud(
  config: SystemConfig,
  auditEntry: AuditLogEntry
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  try {
    await setDoc(doc(db, 'systemConfig', config.configId), {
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
    });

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

export async function fetchUserCloudComplaints(uid: string): Promise<Complaint[]> {
  const path = 'complaints';
  try {
    const q = query(collection(db, path), where('ownerUid', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        ...data,
        submittedAt:
          typeof data.submittedAt === 'string' ? data.submittedAt : new Date().toISOString(),
        updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : new Date().toISOString(),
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
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
