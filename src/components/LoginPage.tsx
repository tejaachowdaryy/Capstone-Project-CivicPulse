import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BadgeCheck,
  Building2,
  CheckCircle2,
  KeyRound,
  Lock,
  LogIn,
  Mail,
  Phone,
  PhoneCall,
  Scale,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import type { AdminLevel, Department, Language, ViewerRole } from '../types/civic';
import { useCivicStore } from '../context/CivicStore';
import { OFFICER_HIERARCHY_TIERS_TOP_DOWN } from '../engines/officerHierarchyEngine';
import { LocationJurisdictionPicker } from './LocationJurisdictionPicker';
import { t } from '../i18n/translations';

interface Props {
  onEnterPortal: (targetRole?: ViewerRole) => void;
}

type PortalRoleContext = 'citizen' | 'officer' | 'admin';

const OFFICER_DESIGNATIONS: string[] = [
  'Ward Officer',
  'Sanitation Inspector',
  'Water Supply Officer',
  'Roads & Buildings Officer',
  'Field Engineer',
  'Mandal Development Officer',
  'Municipal Commissioner',
  'District Grievance Officer',
];

const DEPARTMENTS: Department[] = [
  'Water Supply',
  'Roads & Buildings',
  'Sanitation',
  'Solid Waste Management',
  'General Administration',
];

const DEMO_QUICK_ROLES: { role: ViewerRole; label: string; sub: string }[] = [
  { role: 'citizen', label: 'Citizen', sub: 'Report & track' },
  { role: 'ward_officer', label: 'Ward (L1)', sub: 'PIN 520010' },
  { role: 'municipal_officer', label: 'Municipal (L2)', sub: 'Vijayawada' },
  { role: 'district_officer', label: 'District (L3)', sub: 'NTR District' },
  { role: 'admin', label: 'Admin (L4)', sub: 'Governance' },
];

const PORTAL_ROLE_GUIDANCE: Record<
  PortalRoleContext,
  { label: string; badge: string; hint: string; identifierPlaceholder: string }
> = {
  citizen: {
    label: 'Citizen Login',
    badge: 'Public Portal',
    hint: 'File civic grievances with PIN auto-routing, voice-to-type (English/Telugu), photo evidence, and live ETR vs SLA tracking.',
    identifierPlaceholder: '10-digit mobile number (e.g. 9848012345) or email',
  },
  officer: {
    label: 'Officer Login (L1–L3)',
    badge: 'Dept. Authority',
    hint: 'Officers can accept, place On Hold, or mark Resolved only within their assigned jurisdiction. Other districts are view & escalate only.',
    identifierPlaceholder: 'Official email (e.g. officer@gov.in) or registered mobile',
  },
  admin: {
    label: 'Administrator (L4)',
    badge: 'State Governance',
    hint: 'Verify government officer applications, configure SLA/ETR policies, manage Live Data mode, and oversee all districts.',
    identifierPlaceholder: 'Verified administrator email or Google account',
  },
};

const GovernmentEmblemSeal: React.FC<{ className?: string }> = ({ className = 'w-11 h-11' }) => (
  <svg
    viewBox="0 0 48 48"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <circle cx="24" cy="24" r="22" stroke="#0B2A4A" strokeWidth="1.75" fill="#F8FAFC" />
    <circle cx="24" cy="24" r="18" stroke="#0B2A4A" strokeWidth="0.9" strokeDasharray="2 2" />
    <path
      d="M24 8.5L35 12.8V23.2C35 30.8 29.8 37.2 24 39.5C18.2 37.2 13 30.8 13 23.2V12.8L24 8.5Z"
      stroke="#0B2A4A"
      strokeWidth="1.75"
      fill="#0B2A4A"
      fillOpacity="0.08"
    />
    <circle cx="24" cy="23.5" r="5.8" stroke="#0B2A4A" strokeWidth="1.6" />
    <path
      d="M24 17.7V29.3M18.2 23.5H29.8M19.9 19.4L28.1 27.6M28.1 19.4L19.9 27.6"
      stroke="#0B2A4A"
      strokeWidth="1.1"
      strokeLinecap="round"
    />
  </svg>
);

export const LoginPage: React.FC<Props> = ({ onEnterPortal }) => {
  const {
    language,
    setLanguage,
    config,
    officers,
    handleGoogleSignIn,
    signInWithEmailAccount,
    registerCitizenAccount,
    registerOfficerAccount,
  } = useCivicStore();

  const [activeTab, setActiveTab] = useState<'signin' | 'citizen_reg' | 'officer_reg'>('signin');
  const [roleContext, setRoleContext] = useState<PortalRoleContext>('citizen');
  const [fontScale, setFontScale] = useState<'sm' | 'md' | 'lg'>('md');
  const [submitting, setSubmitting] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);

  // Sign-In state
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Citizen Registration state
  const [citLoginMethod, setCitLoginMethod] = useState<'phone' | 'email'>('phone');
  const [citName, setCitName] = useState('');
  const [citMobile, setCitMobile] = useState('');
  const [citEmail, setCitEmail] = useState('');
  const [citPassword, setCitPassword] = useState('');
  const [citLang, setCitLang] = useState<Language>(language);
  const [citPin, setCitPin] = useState('520010');
  const [citDistrict, setCitDistrict] = useState('NTR District');
  const [citMandal, setCitMandal] = useState('Vijayawada Central');
  const [citWard, setCitWard] = useState('Ward 14');

  // Officer Registration state
  const [offLoginMethod, setOffLoginMethod] = useState<'email' | 'phone'>('email');
  const [offName, setOffName] = useState('');
  const [offEmpId, setOffEmpId] = useState('');
  const [offLevel, setOffLevel] = useState<Exclude<AdminLevel, 'state'>>('ward');
  const [offDesignation, setOffDesignation] = useState<string>('Ward Officer');
  const [offDepartment, setOffDepartment] = useState<Department>('Water Supply');
  const [offEmail, setOffEmail] = useState('');
  const [offMobile, setOffMobile] = useState('');
  const [offPassword, setOffPassword] = useState('');
  const [offPhone, setOffPhone] = useState('');
  const [offPin, setOffPin] = useState('520010');
  const [offDistrict, setOffDistrict] = useState('NTR District');
  const [offMandal, setOffMandal] = useState('Vijayawada Central');
  const [offWard, setOffWard] = useState('Ward 14');

  const applyFontScale = (scale: 'sm' | 'md' | 'lg') => {
    setFontScale(scale);
    document.documentElement.dataset.fontScale = scale;
  };

  const clearFeedback = () => {
    setFeedbackError(null);
    setFeedbackSuccess(null);
  };

  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setSubmitting(true);
    const res = await signInWithEmailAccount(loginIdentifier, loginPassword);
    setSubmitting(false);
    if (!res.ok) {
      setFeedbackError(res.error || 'Sign-in failed. Check your mobile number, email, and password.');
      return;
    }
    setLoginPassword('');
    onEnterPortal();
  };

  const handleGoogleClick = async () => {
    clearFeedback();
    setSubmitting(true);
    try {
      await handleGoogleSignIn();
      onEnterPortal();
    } catch {
      setFeedbackError('Google sign-in was cancelled or blocked by your browser.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCitizenRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setSubmitting(true);
    const res = await registerCitizenAccount({
      fullName: citName,
      loginMethod: citLoginMethod,
      email: citEmail,
      password: citPassword,
      mobile: citMobile,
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
    setCitPassword('');
    onEnterPortal('citizen');
  };

  const handleOfficerRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setSubmitting(true);
    const res = await registerOfficerAccount({
      fullName: offName,
      employeeId: offEmpId,
      designation: offDesignation,
      department: offDepartment,
      adminLevel: offLevel,
      loginMethod: offLoginMethod,
      email: offEmail,
      password: offPassword,
      mobile: offMobile,
      officePhone: offPhone,
      pincode: offPin,
      district: offDistrict,
      municipality: offMandal,
      ward: offLevel === 'ward' ? offWard : '',
    });
    setSubmitting(false);
    if (!res.ok) {
      setFeedbackError(res.error || 'Officer application submission failed.');
      return;
    }
    setOffPassword('');
    setFeedbackSuccess(
      'Officer credentials submitted for Administrator verification. You can enter the portal now to track your application.'
    );
  };

  const activeOfficerCounts: Record<AdminLevel, number> = {
    state: 1,
    district: officers.filter((o) => o.active && o.adminLevel === 'district').length,
    municipal: officers.filter((o) => o.active && o.adminLevel === 'municipal').length,
    ward: officers.filter((o) => o.active && o.adminLevel === 'ward').length,
  };

  const currentRoleInfo = PORTAL_ROLE_GUIDANCE[roleContext];

  return (
    <div className="min-h-screen bg-[#F2F5F9] text-slate-900 flex flex-col">
      {/* 1. Official Government Top Accessibility & Language Ribbon */}
      <div className="bg-[#0B2A4A] text-slate-100 text-xs">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 min-h-[36px] py-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-semibold tracking-tight text-white truncate">
              {language === 'te'
                ? 'ప్రజా ఫిర్యాదుల పరిష్కార వేదిక · అధికారిక పోర్టల్'
                : 'Government Civic Services · Public Grievance & SLA Monitoring Portal'}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <a
              href="#portal-auth-card"
              className="hidden md:inline text-slate-200 hover:text-white underline-offset-2 hover:underline"
            >
              Skip to Login
            </a>

            <div
              className="hidden sm:flex items-center gap-1 border-x border-white/20 px-3"
              role="group"
              aria-label="Text size controls"
            >
              {(['sm', 'md', 'lg'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => applyFontScale(s)}
                  aria-pressed={fontScale === s}
                  className={`px-1.5 py-0.5 rounded text-[11px] font-medium transition-colors ${
                    fontScale === s ? 'bg-white text-[#0B2A4A]' : 'text-slate-200 hover:text-white'
                  }`}
                >
                  {s === 'sm' ? 'A-' : s === 'md' ? 'A' : 'A+'}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1" role="group" aria-label="Portal language">
              <button
                type="button"
                onClick={() => setLanguage('en')}
                aria-pressed={language === 'en'}
                className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                  language === 'en' ? 'bg-white text-[#0B2A4A]' : 'text-slate-200 hover:text-white'
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => setLanguage('te')}
                aria-pressed={language === 'te'}
                className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                  language === 'te' ? 'bg-white text-[#0B2A4A]' : 'text-slate-200 hover:text-white'
                }`}
              >
                తెలుగు
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Subtle Official National Tri-Color Governance Hairline */}
      <div className="grid grid-cols-3 h-1 w-full" aria-hidden="true">
        <div className="bg-[#FF9933]" />
        <div className="bg-white" />
        <div className="bg-[#138808]" />
      </div>

      {/* 2. Official Government Department Masthead */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <GovernmentEmblemSeal className="w-12 h-12 shrink-0" />
            <div>
              <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500">
                Department of Municipal Administration · Urban &amp; Rural Civic Services
              </p>
              <h1 className="text-xl sm:text-2xl font-bold text-[#0B2A4A] tracking-tight leading-tight">
                {t(language, 'appTitle')} —{' '}
                {language === 'te'
                  ? 'సమీకృత ప్రజా ఫిర్యాదుల పరిష్కార పోర్టల్'
                  : 'Integrated Public Grievance & Redressal Portal'}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs border-t sm:border-t-0 pt-3 sm:pt-0 border-slate-200 w-full sm:w-auto">
            <div className="flex items-center gap-2">
              <PhoneCall className="w-4 h-4 text-[#0B2A4A] shrink-0" aria-hidden="true" />
              <div>
                <p className="text-[11px] text-slate-500">Citizen Helpline (Toll-Free)</p>
                <p className="font-mono font-bold text-slate-900 tabular-nums">1902 · 24×7 Desk</p>
              </div>
            </div>
            <div className="hidden md:block h-8 w-px bg-slate-200" aria-hidden="true" />
            <div className="flex items-center gap-2">
              <Scale className="w-4 h-4 text-[#0B2A4A] shrink-0" aria-hidden="true" />
              <div>
                <p className="text-[11px] text-slate-500">Accountability Standard</p>
                <p className="font-semibold text-slate-900">PIN-Routed · SLA Escalation</p>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* 3. Main Official Portal Workspace */}
      <main
        id="portal-auth-card"
        className="flex-1 max-w-[1360px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-7"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT COLUMN (7 cols): Official Single-Sign-On Authentication Card */}
          <section className="lg:col-span-7 bg-white border border-slate-300/90 rounded-lg overflow-hidden shadow-xs">
            {/* Official Navy Portal Card Header */}
            <div className="bg-[#0B2A4A] text-white px-6 py-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-mono uppercase tracking-wider text-sky-200">
                  Single-Sign-On Government Access
                </p>
                <h2 className="text-base sm:text-lg font-bold tracking-tight">
                  {activeTab === 'signin'
                    ? 'Official Portal Login — Citizen, Officer & Administrator'
                    : activeTab === 'citizen_reg'
                      ? 'New Citizen Registration (PIN Jurisdiction Mapping)'
                      : 'Government Officer Enrollment & Verification Request'}
                </h2>
              </div>
              <span className="text-[11px] font-mono text-sky-100/90">
                HTTPS · Firebase Auth
              </span>
            </div>

            {/* Primary Navigation Tabs inside Portal Card */}
            <div
              role="tablist"
              aria-label="Portal authentication options"
              className="grid grid-cols-3 bg-slate-50 border-b border-slate-200"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'signin'}
                onClick={() => {
                  clearFeedback();
                  setActiveTab('signin');
                }}
                className={`inline-flex items-center justify-center gap-1.5 px-2 py-3 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${
                  activeTab === 'signin'
                    ? 'bg-white border-[#0B2A4A] text-[#0B2A4A]'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <LogIn className="hidden sm:inline w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Sign In</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'citizen_reg'}
                onClick={() => {
                  clearFeedback();
                  setActiveTab('citizen_reg');
                }}
                className={`inline-flex items-center justify-center gap-1.5 px-2 py-3 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${
                  activeTab === 'citizen_reg'
                    ? 'bg-white border-[#0B2A4A] text-[#0B2A4A]'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <UserPlus className="hidden sm:inline w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Register Citizen</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'officer_reg'}
                onClick={() => {
                  clearFeedback();
                  setActiveTab('officer_reg');
                }}
                className={`inline-flex items-center justify-center gap-1.5 px-2 py-3 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${
                  activeTab === 'officer_reg'
                    ? 'bg-white border-[#0B2A4A] text-[#0B2A4A]'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <BadgeCheck className="hidden sm:inline w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Register Officer</span>
              </button>
            </div>

            {/* Card Body */}
            <div className="p-6 space-y-5">
              {/* Feedback Alerts */}
              {feedbackError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 p-3.5 rounded-md bg-red-50 border border-red-200 text-xs text-red-800"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" aria-hidden="true" />
                  <span>{feedbackError}</span>
                </div>
              )}

              {feedbackSuccess && (
                <div className="flex items-start justify-between gap-3 p-3.5 rounded-md bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2
                      className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700"
                      aria-hidden="true"
                    />
                    <span>{feedbackSuccess}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onEnterPortal()}
                    className="px-2.5 py-1 text-xs font-semibold text-white bg-emerald-700 rounded hover:bg-emerald-800 whitespace-nowrap shrink-0"
                  >
                    Enter Portal
                  </button>
                </div>
              )}

              {/* TAB 1: OFFICIAL SIGN IN */}
              {activeTab === 'signin' && (
                <div className="space-y-5">
                  {/* Role Portal Selector */}
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-slate-700">
                      Select Portal Category
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {(['citizen', 'officer', 'admin'] as PortalRoleContext[]).map((ctx) => {
                        const info = PORTAL_ROLE_GUIDANCE[ctx];
                        const isSelected = roleContext === ctx;
                        return (
                          <button
                            key={ctx}
                            type="button"
                            onClick={() => setRoleContext(ctx)}
                            className={`px-3 py-2.5 text-left rounded-md border transition-colors ${
                              isSelected
                                ? 'bg-[#0B2A4A] text-white border-[#0B2A4A]'
                                : 'bg-slate-50 text-slate-800 border-slate-200 hover:border-slate-400'
                            }`}
                          >
                            <p className="text-xs font-semibold flex items-center gap-1.5">
                              {ctx === 'citizen' ? (
                                <Users className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              ) : ctx === 'officer' ? (
                                <Building2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              ) : (
                                <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              )}
                              <span>{info.label}</span>
                            </p>
                            <p
                              className={`text-[11px] mt-0.5 ${
                                isSelected ? 'text-sky-200' : 'text-slate-500'
                              }`}
                            >
                              {info.badge}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-md px-3.5 py-2.5 leading-relaxed">
                      {currentRoleInfo.hint}
                    </p>
                  </div>

                  {/* Credentials Form */}
                  <form onSubmit={handleSignInSubmit} className="space-y-4">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="login-identifier"
                        className="block text-xs font-semibold text-slate-800"
                      >
                        Registered Mobile Number or Official Email *
                      </label>
                      <input
                        id="login-identifier"
                        type="text"
                        required
                        autoComplete="username"
                        value={loginIdentifier}
                        onChange={(e) => setLoginIdentifier(e.target.value)}
                        placeholder={currentRoleInfo.identifierPlaceholder}
                        className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0B2A4A] focus:border-[#0B2A4A]"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="login-password"
                        className="block text-xs font-semibold text-slate-800"
                      >
                        Account Password *
                      </label>
                      <input
                        id="login-password"
                        type="password"
                        required
                        autoComplete="current-password"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0B2A4A] focus:border-[#0B2A4A]"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <button
                        type="submit"
                        disabled={submitting}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0B2A4A] rounded-md hover:bg-[#133B66] disabled:opacity-60 transition-colors"
                      >
                        <KeyRound className="w-4 h-4" aria-hidden="true" />
                        <span>{submitting ? 'Verifying...' : 'Sign In to Portal'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={submitting}
                        onClick={handleGoogleClick}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-60 transition-colors"
                      >
                        <ShieldCheck className="w-4 h-4 text-[#0B2A4A]" aria-hidden="true" />
                        <span>Continue with Google</span>
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* TAB 2: REGISTER CITIZEN */}
              {activeTab === 'citizen_reg' && (
                <form onSubmit={handleCitizenRegisterSubmit} className="space-y-4">
                  <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-md text-xs">
                    <button
                      type="button"
                      onClick={() => setCitLoginMethod('phone')}
                      className={`inline-flex items-center justify-center gap-1.5 py-2 rounded font-semibold transition-colors ${
                        citLoginMethod === 'phone'
                          ? 'bg-white text-[#0B2A4A] shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                      Mobile + Password (Zero-Billing)
                    </button>
                    <button
                      type="button"
                      onClick={() => setCitLoginMethod('email')}
                      className={`inline-flex items-center justify-center gap-1.5 py-2 rounded font-semibold transition-colors ${
                        citLoginMethod === 'email'
                          ? 'bg-white text-[#0B2A4A] shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                      Email + Password
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label htmlFor="lp-cit-name" className="block text-xs font-semibold text-slate-700">
                        Citizen Full Name *
                      </label>
                      <input
                        id="lp-cit-name"
                        type="text"
                        required
                        value={citName}
                        onChange={(e) => setCitName(e.target.value)}
                        placeholder="e.g. Lakshmi Narayana"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0B2A4A]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="lp-cit-lang" className="block text-xs font-semibold text-slate-700">
                        Preferred Language
                      </label>
                      <select
                        id="lp-cit-lang"
                        value={citLang}
                        onChange={(e) => setCitLang(e.target.value as Language)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#0B2A4A]"
                      >
                        <option value="en">English</option>
                        <option value="te">తెలుగు (Telugu)</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label htmlFor="lp-cit-mobile" className="block text-xs font-semibold text-slate-700">
                        10-Digit Mobile Number *
                      </label>
                      <input
                        id="lp-cit-mobile"
                        type="tel"
                        required
                        value={citMobile}
                        onChange={(e) => setCitMobile(e.target.value)}
                        placeholder="e.g. 9848012345"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0B2A4A]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="lp-cit-pass" className="block text-xs font-semibold text-slate-700">
                        Create Password (6+ chars) *
                      </label>
                      <input
                        id="lp-cit-pass"
                        type="password"
                        required
                        minLength={6}
                        value={citPassword}
                        onChange={(e) => setCitPassword(e.target.value)}
                        placeholder="Minimum 6 characters"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0B2A4A]"
                      />
                    </div>
                  </div>

                  {citLoginMethod === 'email' && (
                    <div className="space-y-1">
                      <label htmlFor="lp-cit-email" className="block text-xs font-semibold text-slate-700">
                        Email Address *
                      </label>
                      <input
                        id="lp-cit-email"
                        type="email"
                        required
                        value={citEmail}
                        onChange={(e) => setCitEmail(e.target.value)}
                        placeholder="citizen@example.com"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0B2A4A]"
                      />
                    </div>
                  )}

                  <LocationJurisdictionPicker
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

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0B2A4A] rounded-md hover:bg-[#133B66] disabled:opacity-60 transition-colors"
                  >
                    <UserPlus className="w-4 h-4" aria-hidden="true" />
                    <span>{submitting ? 'Creating Citizen Profile...' : 'Register & Enter Portal'}</span>
                  </button>
                </form>
              )}

              {/* TAB 3: REGISTER OFFICER */}
              {activeTab === 'officer_reg' && (
                <form onSubmit={handleOfficerRegisterSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label htmlFor="lp-off-name" className="block text-xs font-semibold text-slate-700">
                        Officer Full Name *
                      </label>
                      <input
                        id="lp-off-name"
                        type="text"
                        required
                        value={offName}
                        onChange={(e) => setOffName(e.target.value)}
                        placeholder="e.g. K. Venkata Rao"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0B2A4A]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="lp-off-emp" className="block text-xs font-semibold text-slate-700">
                        Official Employee ID *
                      </label>
                      <input
                        id="lp-off-emp"
                        type="text"
                        required
                        value={offEmpId}
                        onChange={(e) => setOffEmpId(e.target.value)}
                        placeholder="e.g. EMP-AP-4421"
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0B2A4A]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label htmlFor="lp-off-tier" className="block text-xs font-semibold text-slate-700">
                        Hierarchy Tier *
                      </label>
                      <select
                        id="lp-off-tier"
                        value={offLevel}
                        onChange={(e) => setOffLevel(e.target.value as Exclude<AdminLevel, 'state'>)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#0B2A4A]"
                      >
                        <option value="ward">L1 · Ward / Village Officer</option>
                        <option value="municipal">L2 · Municipal / Mandal Officer</option>
                        <option value="district">L3 · District Grievance Officer</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="lp-off-desig" className="block text-xs font-semibold text-slate-700">
                        Designation *
                      </label>
                      <select
                        id="lp-off-desig"
                        value={offDesignation}
                        onChange={(e) => setOffDesignation(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#0B2A4A]"
                      >
                        {OFFICER_DESIGNATIONS.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="lp-off-dept" className="block text-xs font-semibold text-slate-700">
                        Department *
                      </label>
                      <select
                        id="lp-off-dept"
                        value={offDepartment}
                        onChange={(e) => setOffDepartment(e.target.value as Department)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#0B2A4A]"
                      >
                        {DEPARTMENTS.map((dept) => (
                          <option key={dept} value={dept}>
                            {dept}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-md text-xs">
                    <button
                      type="button"
                      onClick={() => setOffLoginMethod('email')}
                      className={`inline-flex items-center justify-center gap-1.5 py-1.5 rounded font-semibold transition-colors ${
                        offLoginMethod === 'email'
                          ? 'bg-white text-[#0B2A4A] shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                      Official Email Login
                    </button>
                    <button
                      type="button"
                      onClick={() => setOffLoginMethod('phone')}
                      className={`inline-flex items-center justify-center gap-1.5 py-1.5 rounded font-semibold transition-colors ${
                        offLoginMethod === 'phone'
                          ? 'bg-white text-[#0B2A4A] shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                      Mobile Number Login
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label htmlFor="lp-off-mobile" className="block text-xs font-semibold text-slate-700">
                        Official Mobile Number *
                      </label>
                      <input
                        id="lp-off-mobile"
                        type="tel"
                        required
                        value={offMobile}
                        onChange={(e) => setOffMobile(e.target.value)}
                        placeholder="e.g. 9848022334"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0B2A4A]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="lp-off-pass" className="block text-xs font-semibold text-slate-700">
                        Account Password (6+ chars) *
                      </label>
                      <input
                        id="lp-off-pass"
                        type="password"
                        required
                        minLength={6}
                        value={offPassword}
                        onChange={(e) => setOffPassword(e.target.value)}
                        placeholder="Minimum 6 characters"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0B2A4A]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label htmlFor="lp-off-email" className="block text-xs font-semibold text-slate-700">
                        Official Email {offLoginMethod === 'email' ? '*' : '(Optional)'}
                      </label>
                      <input
                        id="lp-off-email"
                        type="email"
                        required={offLoginMethod === 'email'}
                        value={offEmail}
                        onChange={(e) => setOffEmail(e.target.value)}
                        placeholder="officer@municipality.gov.in"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0B2A4A]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="lp-off-phone" className="block text-xs font-semibold text-slate-700">
                        Office Landline (Optional)
                      </label>
                      <input
                        id="lp-off-phone"
                        type="text"
                        value={offPhone}
                        onChange={(e) => setOffPhone(e.target.value)}
                        placeholder="0866-240-1100"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0B2A4A]"
                      />
                    </div>
                  </div>

                  <LocationJurisdictionPicker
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

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0B2A4A] rounded-md hover:bg-[#133B66] disabled:opacity-60 transition-colors"
                  >
                    <BadgeCheck className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {submitting
                        ? 'Submitting Application...'
                        : 'Submit Officer Verification Request'}
                    </span>
                  </button>
                </form>
              )}

              {/* Compact Demo Sandbox Access Band */}
              <div className="pt-5 border-t border-slate-200 space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-slate-900">
                      Preview Portal Without Login (Demo Sandbox)
                    </p>
                    <p className="text-xs text-slate-500">
                      Test any citizen or officer tier immediately with sample district data.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onEnterPortal('citizen')}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B2A4A] hover:underline whitespace-nowrap"
                  >
                    <span>Continue as Guest</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {DEMO_QUICK_ROLES.map((item) => (
                    <button
                      key={item.role}
                      type="button"
                      onClick={() => onEnterPortal(item.role)}
                      className="px-2.5 py-2 text-left bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors"
                    >
                      <p className="text-xs font-semibold text-slate-900 truncate">{item.label}</p>
                      <p className="text-[11px] text-slate-500 truncate">{item.sub}</p>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* RIGHT COLUMN (5 cols): Official 4-Tier Hierarchy & Citizen Charter */}
          <aside className="lg:col-span-5 space-y-5">
            {/* 4-Tier Government Officer Hierarchy Card */}
            <section className="bg-white border border-slate-300/90 rounded-lg overflow-hidden shadow-xs">
              <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-baseline justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[#0B2A4A]">
                    4-Tier Officer Command Hierarchy
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Automatic escalation path on SLA or ETR breach
                  </p>
                </div>
                <span className="text-[11px] font-mono text-slate-500">L1 → L2 → L3 → L4</span>
              </div>

              <ol className="divide-y divide-slate-200">
                {OFFICER_HIERARCHY_TIERS_TOP_DOWN.map((tier) => {
                  const ackHours = config.escalationRules.ackTargetHoursByLevel[tier.level];
                  return (
                    <li key={tier.level} className="px-5 py-3.5 flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <span className="font-mono text-xs font-bold text-[#0B2A4A] bg-slate-100 border border-slate-200 rounded px-1.5 py-0.5 shrink-0">
                          {tier.code}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 leading-snug">
                            {tier.title}
                          </p>
                          <p className="text-xs text-slate-600 mt-0.5 leading-snug">
                            {tier.jurisdictionScope}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0 font-mono text-[11px] tabular-nums">
                        <p className="font-semibold text-slate-900">
                          {activeOfficerCounts[tier.level]} active
                        </p>
                        <p className="text-slate-500">{ackHours}h SLA</p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>

            {/* Statutory Jurisdiction & Security Mandate Card */}
            <section className="bg-white border border-slate-300/90 rounded-lg p-5 space-y-3 shadow-xs">
              <h2 className="text-sm font-bold text-[#0B2A4A] flex items-center gap-2">
                <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Jurisdiction &amp; Security Mandate</span>
              </h2>
              <ul className="space-y-2.5 text-xs text-slate-700 leading-relaxed">
                <li className="flex items-start gap-2">
                  <span className="font-mono font-bold text-[#0B2A4A] shrink-0">01.</span>
                  <span>
                    <strong className="text-slate-900">PIN-Code Auto-Routing:</strong> Grievances
                    route directly to the responsible Ward/Village officer for that district and
                    department.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-bold text-[#0B2A4A] shrink-0">02.</span>
                  <span>
                    <strong className="text-slate-900">Same-Jurisdiction Write Lock:</strong>{' '}
                    Officers can alter status (Accept, On Hold, Mark Resolved) only within their own
                    jurisdiction. Other districts are strictly view-and-escalate only.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-bold text-[#0B2A4A] shrink-0">03.</span>
                  <span>
                    <strong className="text-slate-900">Zero-Billing Auth &amp; RBAC Privacy:</strong>{' '}
                    Citizens may register using any 10-digit Indian mobile number with password at
                    zero SMS cost; personal contacts stay masked from unauthorized roles.
                  </span>
                </li>
              </ul>
            </section>
          </aside>
        </div>
      </main>

      {/* 4. Official Government Portal Footer */}
      <footer className="bg-white border-t border-slate-200 text-xs text-slate-600">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <p className="font-medium text-slate-700">
            {t(language, 'appTitle')} — Integrated Public Grievance &amp; Redressal Portal
          </p>
          <p>
            Dynamic ETR is an indicative estimate tracked separately from Official Citizen Charter
            SLA deadlines.
          </p>
        </div>
      </footer>
    </div>
  );
};
