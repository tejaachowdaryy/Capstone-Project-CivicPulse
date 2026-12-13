import React, { useState } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  CheckCircle2,
  Database,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Phone,
  RotateCcw,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  AdminLevel,
  Department,
  Language,
} from '../types/civic';
import { useCivicStore } from '../context/CivicStore';
import { getRolePortalAccess } from '../engines/priorityAndSurgeEngine';
import { FIREBASE_PROJECT_META } from '../lib/firebase';
import {
  extractMobileFromSyntheticEmail,
  formatAccountIdentifierForDisplay,
  isSyntheticPhoneAuthEmail,
} from '../utils/phoneAuth';
import { LocationJurisdictionPicker } from './LocationJurisdictionPicker';

interface Props {
  open: boolean;
  onClose: () => void;
  onReturnToLoginPage: () => void;
}

const OFFICER_DESIGNATIONS: string[] = [
  'Ward Officer',
  'Sanitation Inspector',
  'Municipal Commissioner',
  'Water Supply Officer',
  'Roads & Buildings Officer',
  'District Grievance Officer',
  'Field Engineer',
];

const DEPARTMENTS: Department[] = [
  'Water Supply',
  'Roads & Buildings',
  'Sanitation',
  'Solid Waste Management',
  'General Administration',
];

export const AuthAccountModal: React.FC<Props> = ({ open, onClose, onReturnToLoginPage }) => {
  const {
    firebaseUser,
    verifiedRole,
    firestoreOnline,
    viewerRole,
    activeCitizen,
    activeOfficer,
    liveDataOnly,
    cloudError,
    handleGoogleSignIn,
    handleGoogleSignOut,
    signInWithEmailAccount,
    registerCitizenAccount,
    registerOfficerAccount,
    resetDemoData,
  } = useCivicStore();

  const [activeTab, setActiveTab] = useState<'signin' | 'citizen_reg' | 'officer_reg'>('signin');
  const [submitting, setSubmitting] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);

  // Sign-In state (accepts 10-digit mobile number or email)
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Citizen Registration state
  const [citLoginMethod, setCitLoginMethod] = useState<'phone' | 'email'>('phone');
  const [citName, setCitName] = useState('');
  const [citEmail, setCitEmail] = useState('');
  const [citPassword, setCitPassword] = useState('');
  const [citMobile, setCitMobile] = useState('');
  const [citLang, setCitLang] = useState<Language>('en');
  const [citPin, setCitPin] = useState('520010');
  const [citDistrict, setCitDistrict] = useState('NTR District');
  const [citMandal, setCitMandal] = useState('Vijayawada Central');
  const [citWard, setCitWard] = useState('Ward 14');

  // Officer Registration state
  const [offLoginMethod, setOffLoginMethod] = useState<'email' | 'phone'>('email');
  const [offName, setOffName] = useState('');
  const [offEmpId, setOffEmpId] = useState('');
  const [offDesignation, setOffDesignation] = useState<string>('Ward Officer');
  const [offDepartment, setOffDepartment] = useState<Department>('Water Supply');
  const [offLevel, setOffLevel] = useState<Exclude<AdminLevel, 'state'>>('ward');
  const [offEmail, setOffEmail] = useState('');
  const [offPassword, setOffPassword] = useState('');
  const [offMobile, setOffMobile] = useState('');
  const [offPhone, setOffPhone] = useState('');
  const [offPin, setOffPin] = useState('520010');
  const [offDistrict, setOffDistrict] = useState('NTR District');
  const [offMandal, setOffMandal] = useState('Vijayawada Central');
  const [offWard, setOffWard] = useState('Ward 14');

  if (!open) return null;

  const clearFeedback = () => {
    setFeedbackError(null);
    setFeedbackSuccess(null);
  };

  const signedInMobile = extractMobileFromSyntheticEmail(firebaseUser?.email);
  const signedInRealEmail =
    firebaseUser?.email && !isSyntheticPhoneAuthEmail(firebaseUser.email)
      ? firebaseUser.email
      : '';

  const handleEmailSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setSubmitting(true);
    const res = await signInWithEmailAccount(loginIdentifier, loginPassword);
    setSubmitting(false);
    if (!res.ok) {
      setFeedbackError(res.error || 'Sign-in failed.');
      return;
    }
    setFeedbackSuccess('Signed in with verified credentials.');
    setLoginPassword('');
  };

  const handleCitizenRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setSubmitting(true);
    const res = await registerCitizenAccount({
      fullName: citName || firebaseUser?.displayName || '',
      loginMethod: firebaseUser ? undefined : citLoginMethod,
      email: citEmail || signedInRealEmail,
      password: firebaseUser ? undefined : citPassword,
      mobile: citMobile || signedInMobile || '',
      preferredLanguage: citLang,
      pincode: citPin,
      district: citDistrict,
      municipality: citMandal,
      ward: citWard,
    });
    setSubmitting(false);
    if (!res.ok) {
      setFeedbackError(res.error || 'Citizen registration failed.');
      return;
    }
    setFeedbackSuccess(
      `Registered ${res.citizen?.fullName} (${res.citizen?.citizenId}) for PIN ${citPin} · ${citWard}, ${citMandal}. ${res.note || ''}`
    );
    setCitPassword('');
  };

  const handleOfficerRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setSubmitting(true);
    const res = await registerOfficerAccount({
      fullName: offName || firebaseUser?.displayName || '',
      loginMethod: firebaseUser ? undefined : offLoginMethod,
      employeeId: offEmpId,
      designation: offDesignation,
      department: offDepartment,
      adminLevel: offLevel,
      pincode: offPin,
      district: offDistrict,
      municipality: offMandal,
      ward: offWard,
      email: offEmail || signedInRealEmail,
      password: firebaseUser ? undefined : offPassword,
      mobile: offMobile || signedInMobile || '',
      officePhone: offPhone,
    });
    setSubmitting(false);
    if (!res.ok) {
      setFeedbackError(res.error || 'Officer registration failed.');
      return;
    }
    setFeedbackSuccess(
      `Application ${res.application?.applicationId} submitted (Status: Pending Verification) for ${offEmpId.toUpperCase()} — PIN ${offPin}. ${res.note || ''}`
    );
    setOffPassword('');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="bg-white border border-slate-200 rounded-lg max-w-2xl w-full max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-[#0B2A4A] text-white rounded-t-lg sticky top-0 z-10">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5" aria-hidden="true" />
            <div>
              <h2 id="auth-modal-title" className="text-base font-semibold">
                CivicPulse Identity, Registration & Access
              </h2>
              <p className="text-xs text-slate-200">
                Citizen & Official Credential Onboarding · Firebase Authentication & RBAC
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

        {/* 3-Tab Switcher */}
        <div className="px-6 pt-4 border-b border-slate-200 bg-slate-50">
          <div className="flex flex-wrap gap-1">
            {[
              { id: 'signin' as const, label: 'Sign In & Session', icon: LogIn },
              { id: 'citizen_reg' as const, label: 'Register Citizen', icon: UserPlus },
              { id: 'officer_reg' as const, label: 'Register Officer', icon: BadgeCheck },
            ].map((t) => {
              const Icon = t.icon;
              const isSelected = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(t.id);
                    clearFeedback();
                  }}
                  className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-t-md border-b-2 transition-colors min-h-[42px] ${
                    isSelected
                      ? 'border-[#0B2A4A] text-[#0B2A4A] bg-white'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-6 space-y-5">
          {feedbackError && (
            <div
              role="alert"
              className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-700 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{feedbackError}</span>
            </div>
          )}

          {feedbackSuccess && (
            <div
              role="status"
              className="p-3 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-800 flex items-start gap-2"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{feedbackSuccess}</span>
            </div>
          )}

          {/* TAB 1: SIGN IN */}
          {activeTab === 'signin' && (
            <div className="space-y-6">
              {firebaseUser ? (
                <div className="border border-slate-200 rounded-md p-4 bg-slate-50/70 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {firebaseUser.displayName || 'Authenticated Account'}
                      </p>
                      <p className="text-xs font-mono text-slate-600 truncate">
                        {formatAccountIdentifierForDisplay(firebaseUser.email)}
                      </p>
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
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <form
                    onSubmit={handleEmailSignInSubmit}
                    className="border border-slate-200 rounded-md p-4 space-y-3"
                  >
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        Credential Sign-In (Mobile or Email)
                      </h3>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Sign in with your 10-digit mobile number or email + password (free, no SMS OTP needed).
                      </p>
                    </div>
                    <div>
                      <label htmlFor="signin-identifier" className="block text-xs font-medium text-slate-700 mb-1">
                        10-Digit Mobile Number or Email
                      </label>
                      <input
                        id="signin-identifier"
                        type="text"
                        autoComplete="username"
                        required
                        value={loginIdentifier}
                        onChange={(e) => setLoginIdentifier(e.target.value)}
                        placeholder="9848012345 or citizen@example.com"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div>
                      <label htmlFor="signin-pass" className="block text-xs font-medium text-slate-700 mb-1">
                        Password
                      </label>
                      <input
                        id="signin-pass"
                        type="password"
                        autoComplete="current-password"
                        required
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full min-h-[42px] px-4 py-2 text-xs font-semibold text-white bg-[#0B2A4A] rounded-md hover:bg-[#133B66] disabled:opacity-60 transition-colors"
                    >
                      {submitting ? 'Signing In...' : 'Sign In with Credentials'}
                    </button>
                  </form>

                  <div className="border border-slate-200 rounded-md p-4 bg-slate-50/70 flex flex-col justify-between space-y-3">
                    <div className="space-y-2">
                      <h3 className="text-sm font-semibold text-slate-900">
                        Verified Google Sign-In
                      </h3>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Sign in instantly with your verified Google account to persist grievances to
                        Firestore and access role-protected officer or admin workspaces.
                      </p>
                    </div>
                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={handleGoogleSignIn}
                        className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-100 transition-colors"
                      >
                        <LogIn className="w-4 h-4 text-[#0B2A4A]" aria-hidden="true" />
                        Continue with Google Account
                      </button>
                      <p className="text-[11px] text-slate-500">
                        New to CivicPulse? Use <strong>Register Citizen</strong> or{' '}
                        <strong>Register Officer</strong> above to onboard with your PIN code jurisdiction.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {cloudError && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md p-2.5">
                  {cloudError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <Database className="w-3.5 h-3.5" aria-hidden="true" />
                  Firestore:{' '}
                  <span className="font-mono text-slate-700">{FIREBASE_PROJECT_META.projectId}</span>
                </span>
                <span className="font-mono text-slate-600">
                  {firestoreOnline ? 'Connected' : 'Checking'}
                </span>
              </div>

              {/* Locked Session Role & Access Scope (No In-Portal Role Switching) */}
              <section className="pt-4 border-t border-slate-200 space-y-3">
                {(() => {
                  const roleAccess = getRolePortalAccess(viewerRole);
                  const scopeText =
                    viewerRole === 'citizen'
                      ? 'File new civic grievances, monitor progress, track ETR vs official SLA, and request escalations.'
                      : viewerRole === 'admin'
                        ? 'Manage SLA/ETR policies, officer credential verifications, Live Data Only toggle, and portal oversight.'
                        : 'Receive and process complaints in your jurisdiction, inspect cross-district cases for escalation, and check available officers in the Officer Hierarchy.';
                  return (
                    <div className="border border-slate-200 rounded-md p-4 bg-slate-50/80 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                          <Lock className="w-4 h-4 text-[#0B2A4A]" aria-hidden="true" />
                          <span>Locked Session Role: {roleAccess.roleDisplayLabel}</span>
                        </div>
                        <span className="text-[11px] font-mono text-slate-500">
                          {firebaseUser
                            ? 'VERIFIED SESSION'
                            : liveDataOnly
                              ? 'LIVE DATA MODE'
                              : 'DEMO SANDBOX'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">{scopeText}</p>
                      <p className="text-xs text-slate-500">
                        Active profile:{' '}
                        <strong className="text-slate-800">
                          {viewerRole === 'citizen'
                            ? `${activeCitizen.fullName} (${activeCitizen.citizenId}${
                                activeCitizen.pincode ? ` · PIN ${activeCitizen.pincode}` : ''
                              })`
                            : viewerRole === 'admin'
                              ? firebaseUser?.displayName ||
                                (liveDataOnly
                                  ? 'Portal Administrator'
                                  : 'N. Chandrasekhar (Administrator)')
                              : activeOfficer
                                ? `${activeOfficer.fullName} (${activeOfficer.designation})`
                                : 'Pending Officer Verification'}
                        </strong>
                      </p>
                      <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-500">
                          Role switching inside the portal is disabled. To use a different role, sign in on the Login Page.
                        </span>
                        <button
                          type="button"
                          onClick={onReturnToLoginPage}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0B2A4A] bg-white border border-slate-300 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap"
                        >
                          <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{firebaseUser ? 'Sign Out to Login Page' : 'Return to Login Page'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </section>
            </div>
          )}

          {/* TAB 2: CITIZEN REGISTRATION */}
          {activeTab === 'citizen_reg' && (
            <form onSubmit={handleCitizenRegisterSubmit} className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Citizen Identity & Jurisdiction Registration
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Register your citizen credentials and home PIN code so future grievances
                  auto-populate your Ward/Village, Mandal, and responsible local authority.
                </p>
              </div>

              {!firebaseUser && (
                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-slate-700">
                    Choose Login Method (Zero Billing)
                  </span>
                  <div className="grid grid-cols-2 gap-2" role="group" aria-label="Citizen login credential method">
                    <button
                      type="button"
                      onClick={() => {
                        setCitLoginMethod('phone');
                        clearFeedback();
                      }}
                      className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border min-h-[40px] transition-colors ${
                        citLoginMethod === 'phone'
                          ? 'border-[#0B2A4A] bg-[#0B2A4A] text-white'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                      Mobile Number + Password
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCitLoginMethod('email');
                        clearFeedback();
                      }}
                      className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border min-h-[40px] transition-colors ${
                        citLoginMethod === 'email'
                          ? 'border-[#0B2A4A] bg-[#0B2A4A] text-white'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                      Email + Password
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="reg-cit-name" className="block text-xs font-medium text-slate-700 mb-1">
                    Full Name *
                  </label>
                  <input
                    id="reg-cit-name"
                    type="text"
                    required
                    value={citName}
                    onChange={(e) => setCitName(e.target.value)}
                    placeholder="e.g., Kavitha Rani M."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="reg-cit-mobile" className="block text-xs font-medium text-slate-700 mb-1">
                    {!firebaseUser && citLoginMethod === 'phone'
                      ? '10-Digit Mobile Number (Login ID) *'
                      : 'Mobile Number (Optional · Protected PII)'}
                  </label>
                  <input
                    id="reg-cit-mobile"
                    type="tel"
                    inputMode="numeric"
                    required={!firebaseUser && citLoginMethod === 'phone'}
                    value={citMobile || signedInMobile || ''}
                    onChange={(e) => setCitMobile(e.target.value)}
                    placeholder="9848012345"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="reg-cit-email" className="block text-xs font-medium text-slate-700 mb-1">
                    {(!firebaseUser && citLoginMethod === 'phone') || Boolean(signedInMobile)
                      ? 'Email Address (Optional)'
                      : 'Email Address *'}
                  </label>
                  <input
                    id="reg-cit-email"
                    type="email"
                    required={!firebaseUser && citLoginMethod === 'email'}
                    value={citEmail || signedInRealEmail}
                    onChange={(e) => setCitEmail(e.target.value)}
                    placeholder={
                      (!firebaseUser && citLoginMethod === 'phone') || Boolean(signedInMobile)
                        ? 'Optional — not required for mobile login'
                        : 'citizen@example.com'
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                {!firebaseUser && (
                  <div>
                    <label htmlFor="reg-cit-pass" className="block text-xs font-medium text-slate-700 mb-1">
                      Account Password (min 8 chars) *
                    </label>
                    <input
                      id="reg-cit-pass"
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={8}
                      value={citPassword}
                      onChange={(e) => setCitPassword(e.target.value)}
                      placeholder="Create a secure password"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                )}
                <div>
                  <label htmlFor="reg-cit-lang" className="block text-xs font-medium text-slate-700 mb-1">
                    Preferred Language
                  </label>
                  <select
                    id="reg-cit-lang"
                    value={citLang}
                    onChange={(e) => setCitLang(e.target.value as Language)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="en">English</option>
                    <option value="te">తెలుగు (Telugu)</option>
                  </select>
                </div>
              </div>

              <LocationJurisdictionPicker
                idPrefix="reg-cit"
                pincode={citPin}
                district={citDistrict}
                municipality={citMandal}
                ward={citWard}
                onChange={(loc) => {
                  setCitPin(loc.pincode);
                  setCitDistrict(loc.district);
                  setCitMandal(loc.municipality);
                  setCitWard(loc.ward);
                }}
              />

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 text-sm font-medium text-white bg-[#0B2A4A] rounded-md hover:bg-[#133B66] disabled:opacity-60 transition-colors"
                >
                  {submitting ? 'Registering Citizen...' : 'Complete Citizen Registration'}
                </button>
              </div>
            </form>
          )}

          {/* TAB 3: OFFICER REGISTRATION */}
          {activeTab === 'officer_reg' && (
            <form onSubmit={handleOfficerRegisterSubmit} className="space-y-4">
              <div className="p-3 bg-blue-50 border border-blue-200 rounded-md text-xs text-blue-900">
                <strong>Official RBAC Safeguard:</strong> Government officer registrations enter a{' '}
                <strong>Pending Verification</strong> queue in the official database. An authorized
                Administrator must verify your Employee ID and jurisdiction in the Identity Directory
                before officer privileges are activated.
              </div>

              {!firebaseUser && (
                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-slate-700">
                    Officer Login Credential Method (Zero Billing)
                  </span>
                  <div className="grid grid-cols-2 gap-2" role="group" aria-label="Officer login credential method">
                    <button
                      type="button"
                      onClick={() => {
                        setOffLoginMethod('email');
                        clearFeedback();
                      }}
                      className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border min-h-[40px] transition-colors ${
                        offLoginMethod === 'email'
                          ? 'border-[#0B2A4A] bg-[#0B2A4A] text-white'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                      Official Email + Password
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOffLoginMethod('phone');
                        clearFeedback();
                      }}
                      className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border min-h-[40px] transition-colors ${
                        offLoginMethod === 'phone'
                          ? 'border-[#0B2A4A] bg-[#0B2A4A] text-white'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                      Mobile Number + Password
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="reg-off-name" className="block text-xs font-medium text-slate-700 mb-1">
                    Officer Full Name *
                  </label>
                  <input
                    id="reg-off-name"
                    type="text"
                    required
                    value={offName}
                    onChange={(e) => setOffName(e.target.value)}
                    placeholder="e.g., S. Madhavi Latha"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="reg-off-empid" className="block text-xs font-medium text-slate-700 mb-1">
                    Official Employee / Officer ID *
                  </label>
                  <input
                    id="reg-off-empid"
                    type="text"
                    required
                    value={offEmpId}
                    onChange={(e) => setOffEmpId(e.target.value)}
                    placeholder="e.g., EMP-AP-2026-412"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="reg-off-desig" className="block text-xs font-medium text-slate-700 mb-1">
                    Official Designation
                  </label>
                  <select
                    id="reg-off-desig"
                    value={offDesignation}
                    onChange={(e) => setOffDesignation(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {OFFICER_DESIGNATIONS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="reg-off-dept" className="block text-xs font-medium text-slate-700 mb-1">
                    Department
                  </label>
                  <select
                    id="reg-off-dept"
                    value={offDepartment}
                    onChange={(e) => setOffDepartment(e.target.value as Department)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {DEPARTMENTS.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="reg-off-level" className="block text-xs font-medium text-slate-700 mb-1">
                    Administrative Level
                  </label>
                  <select
                    id="reg-off-level"
                    value={offLevel}
                    onChange={(e) => setOffLevel(e.target.value as Exclude<AdminLevel, 'state'>)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="ward">Ward / Village Officer</option>
                    <option value="municipal">Municipal / Mandal Officer</option>
                    <option value="district">District Officer</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="reg-off-mobile" className="block text-xs font-medium text-slate-700 mb-1">
                    {!firebaseUser && offLoginMethod === 'phone'
                      ? '10-Digit Official Mobile (Login ID) *'
                      : 'Official Mobile (Private)'}
                  </label>
                  <input
                    id="reg-off-mobile"
                    type="tel"
                    inputMode="numeric"
                    required={!firebaseUser && offLoginMethod === 'phone'}
                    value={offMobile || signedInMobile || ''}
                    onChange={(e) => setOffMobile(e.target.value)}
                    placeholder="9848011223"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="reg-off-email" className="block text-xs font-medium text-slate-700 mb-1">
                    {(!firebaseUser && offLoginMethod === 'phone') || Boolean(signedInMobile)
                      ? 'Official Email (Optional)'
                      : 'Official Government Email *'}
                  </label>
                  <input
                    id="reg-off-email"
                    type="email"
                    required={!firebaseUser && offLoginMethod === 'email'}
                    value={offEmail || signedInRealEmail}
                    onChange={(e) => setOffEmail(e.target.value)}
                    placeholder={
                      (!firebaseUser && offLoginMethod === 'phone') || Boolean(signedInMobile)
                        ? 'Optional — not required for mobile login'
                        : 'officer.name@municipality.gov.in'
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                {!firebaseUser && (
                  <div>
                    <label htmlFor="reg-off-pass" className="block text-xs font-medium text-slate-700 mb-1">
                      Account Password (min 8 chars) *
                    </label>
                    <input
                      id="reg-off-pass"
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={8}
                      value={offPassword}
                      onChange={(e) => setOffPassword(e.target.value)}
                      placeholder="Create a strong password"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                )}
                <div>
                  <label htmlFor="reg-off-phone" className="block text-xs font-medium text-slate-700 mb-1">
                    Office Desk Telephone (Private)
                  </label>
                  <input
                    id="reg-off-phone"
                    type="tel"
                    value={offPhone}
                    onChange={(e) => setOffPhone(e.target.value)}
                    placeholder="0866-2422100"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <LocationJurisdictionPicker
                idPrefix="reg-off"
                pincode={offPin}
                district={offDistrict}
                municipality={offMandal}
                ward={offWard}
                onChange={(loc) => {
                  setOffPin(loc.pincode);
                  setOffDistrict(loc.district);
                  setOffMandal(loc.municipality);
                  setOffWard(loc.ward);
                }}
              />

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 text-sm font-medium text-white bg-[#0B2A4A] rounded-md hover:bg-[#133B66] disabled:opacity-60 transition-colors"
                >
                  {submitting ? 'Submitting Credentials...' : 'Submit Officer Credentials for Verification'}
                </button>
              </div>
            </form>
          )}

          {/* Footer controls */}
          <div className="pt-4 border-t border-slate-200 flex items-center justify-between gap-3">
            {!liveDataOnly ? (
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
            ) : (
              <span className="text-xs text-slate-500">Real-Time Data Only active</span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
