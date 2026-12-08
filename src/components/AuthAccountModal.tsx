import React from 'react';
import {
  CheckCircle2,
  Database,
  LogIn,
  LogOut,
  RotateCcw,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import type { ViewerRole } from '../types/civic';
import { useCivicStore } from '../context/CivicStore';
import { FIREBASE_PROJECT_META } from '../lib/firebase';

interface Props {
  open: boolean;
  onClose: () => void;
  onRoleChange: (role: ViewerRole) => void;
}

const ROLE_OPTIONS: { value: ViewerRole; label: string; scope: string }[] = [
  { value: 'citizen', label: 'Citizen', scope: 'File grievances, track ETR & SLA, request escalation' },
  { value: 'ward_officer', label: 'Ward Officer', scope: 'Accept, assign field staff, inspect & update status' },
  { value: 'municipal_officer', label: 'Municipal Officer', scope: 'Acknowledge municipal escalations & oversee wards' },
  { value: 'district_officer', label: 'District Officer', scope: 'Inter-municipal oversight & district escalations' },
  { value: 'admin', label: 'Administrator', scope: 'Configure SLA/ETR policies, officer roster & checklists' },
];

export const AuthAccountModal: React.FC<Props> = ({ open, onClose, onRoleChange }) => {
  const {
    firebaseUser,
    verifiedRole,
    firestoreOnline,
    viewerRole,
    activeCitizen,
    activeOfficer,
    cloudError,
    handleGoogleSignIn,
    handleGoogleSignOut,
    resetDemoData,
  } = useCivicStore();

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="bg-white border border-slate-200 rounded-lg max-w-lg w-full max-h-[90vh] overflow-y-auto">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-[#0B2A4A] text-white rounded-t-lg">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5" aria-hidden="true" />
            <div>
              <h2 id="auth-modal-title" className="text-base font-semibold">
                CivicPulse Identity & Authentication
              </h2>
              <p className="text-xs text-slate-200">
                Firebase Authentication & Role-Based Governance Access
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close identity and authentication modal"
            className="p-2 text-slate-200 hover:text-white rounded-md min-h-[40px] min-w-[40px] flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* Verified Cloud Authentication Section */}
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Verified Cloud Account (Google Sign-In)
            </h3>

            {firebaseUser ? (
              <div className="border border-slate-200 rounded-md p-4 bg-slate-50/70 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {firebaseUser.displayName || 'Authenticated User'}
                    </p>
                    <p className="text-xs font-mono text-slate-600 truncate">{firebaseUser.email}</p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 shrink-0">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    {firebaseUser.emailVerified ? 'Verified' : 'Signed In'}
                  </span>
                </div>

                <div className="pt-2.5 border-t border-slate-200 grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <p className="text-slate-500">Server-Resolved RBAC Role</p>
                    <p className="font-semibold text-slate-900 mt-0.5 capitalize">
                      {verifiedRole ?? 'Citizen'}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Cloud Database Sync</p>
                    <p className="font-mono text-slate-800 mt-0.5">
                      {firestoreOnline ? 'Connected (Live)' : 'Offline Fallback'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleGoogleSignOut}
                  className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
                >
                  <LogOut className="w-4 h-4" aria-hidden="true" />
                  Sign Out of Verified Session
                </button>
              </div>
            ) : (
              <div className="border border-slate-200 rounded-md p-4 bg-slate-50/70 space-y-3">
                <p className="text-xs text-slate-700 leading-relaxed">
                  Sign in with your verified Google account to persist grievances directly to
                  Firestore, provision an isolated PII citizen profile, and enforce server-side
                  role permissions.
                </p>
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#0B2A4A] rounded-md hover:bg-[#133B66] transition-colors"
                >
                  <LogIn className="w-4 h-4" aria-hidden="true" />
                  Sign In with Google
                </button>
              </div>
            )}

            {cloudError && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md p-2.5">
                {cloudError}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-1">
              <span className="inline-flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5" aria-hidden="true" />
                Firestore: <span className="font-mono text-slate-700">{FIREBASE_PROJECT_META.projectId}</span>
              </span>
              <span className="font-mono text-slate-600">
                {firestoreOnline ? 'Reachable' : 'Checking'}
              </span>
            </div>
          </section>

          {/* Governance Role Perspective Switcher (Demo Sandbox / Admin Oversight) */}
          <section className="pt-5 border-t border-slate-200 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Active Governance Role Perspective
              </h3>
              <span className="text-[11px] font-mono text-slate-500">
                {firebaseUser ? 'LIVE + SANDBOX' : 'DEMO SANDBOX'}
              </span>
            </div>

            <div className="space-y-1.5">
              {ROLE_OPTIONS.map((opt) => {
                const selected = viewerRole === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      onRoleChange(opt.value);
                      onClose();
                    }}
                    className={`w-full text-left px-3.5 py-2.5 rounded-md border transition-colors min-h-[44px] flex items-center justify-between gap-3 ${
                      selected
                        ? 'border-[#0B2A4A] bg-slate-50 text-[#0B2A4A]'
                        : 'border-slate-200 hover:bg-slate-50 text-slate-800'
                    }`}
                  >
                    <div>
                      <p className="text-xs font-semibold">{opt.label}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">{opt.scope}</p>
                    </div>
                    {selected && <UserCheck className="w-4 h-4 shrink-0 text-[#0B2A4A]" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>

            <p className="text-xs text-slate-500">
              Current persona:{' '}
              <strong className="text-slate-800">
                {viewerRole === 'citizen'
                  ? `${activeCitizen.fullName} (${activeCitizen.citizenId})`
                  : viewerRole === 'admin'
                    ? firebaseUser?.displayName || 'N. Chandrasekhar (Administrator)'
                    : `${activeOfficer.fullName} (${activeOfficer.designation})`}
              </strong>
            </p>
          </section>

          {/* Reset Demo Sandbox */}
          <div className="pt-4 border-t border-slate-200 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                resetDemoData();
                onClose();
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 py-2"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Reset Demo Dataset
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
