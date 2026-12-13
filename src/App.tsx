import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Building2,
  ClipboardList,
  Lock,
  LogOut,
  Plus,
  Settings,
  ShieldAlert,
  UserCircle2,
  Users,
} from 'lucide-react';
import type { OfficerProfile, ViewerRole } from './types/civic';
import { CivicProvider, useCivicStore } from './context/CivicStore';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginPage } from './components/LoginPage';
import { CitizenPortalView } from './components/CitizenPortalView';
import { ComplaintTrackingView } from './components/ComplaintTrackingView';
import { OfficerDeskView } from './components/OfficerDeskView';
import { EscalationDashboardView } from './components/EscalationDashboardView';
import { IdentityDirectoryView } from './components/IdentityDirectoryView';
import { AdminConfigView } from './components/AdminConfigView';
import { ReportIssueModal } from './components/ReportIssueModal';
import { AuthAccountModal } from './components/AuthAccountModal';
import { formatCivicDate } from './engines/etrEngine';
import { getRolePortalAccess, type PortalSection } from './engines/priorityAndSurgeEngine';
import { t } from './i18n/translations';

type ActiveSection = PortalSection;
type FontScale = 'sm' | 'md' | 'lg';

const CivicSealIcon: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg
    viewBox="0 0 32 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M16 2.5L27 6.8V15.4C27 22.1 22.3 27.6 16 29.5C9.7 27.6 5 22.1 5 15.4V6.8L16 2.5Z"
      stroke="currentColor"
      strokeWidth="2"
      fill="currentColor"
      fillOpacity="0.1"
    />
    <circle cx="16" cy="15.5" r="5" stroke="currentColor" strokeWidth="1.8" />
    <path
      d="M16 10.5V20.5M11 15.5H21M12.5 12L19.5 19M19.5 12L12.5 19"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinecap="round"
    />
  </svg>
);

const CivicPulseShell: React.FC = () => {
  const {
    language,
    setLanguage,
    viewerRole,
    setViewerRole,
    activeCitizen,
    activeOfficer,
    setActiveOfficerId,
    complaints,
    notifications,
    firebaseUser,
    verifiedRole,
    liveDataOnly,
    handleGoogleSignOut,
    markNotificationRead,
  } = useCivicStore();

  const [sessionEntered, setSessionEntered] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') === '1';
  });
  const [section, setSection] = useState<ActiveSection>('citizen');
  const [selectedComplaintId, setSelectedComplaintId] = useState<string | null>(null);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [fontScale, setFontScale] = useState<FontScale>('md');

  useEffect(() => {
    document.documentElement.dataset.fontScale = fontScale;
  }, [fontScale]);

  useEffect(() => {
    if (firebaseUser) {
      setSessionEntered(true);
    }
  }, [firebaseUser]);

  const roleAccess = useMemo(() => getRolePortalAccess(viewerRole), [viewerRole]);

  useEffect(() => {
    if (!roleAccess.allowedSections.includes(section)) {
      setSection(roleAccess.defaultSection);
      setSelectedComplaintId(null);
    }
    if (!roleAccess.canFileComplaint && reportModalOpen) {
      setReportModalOpen(false);
    }
  }, [roleAccess, section, reportModalOpen]);

  const selectedComplaint = useMemo(
    () => complaints.find((c) => c.complaintId === selectedComplaintId) ?? null,
    [complaints, selectedComplaintId]
  );

  const roleNotifications = useMemo(() => {
    return notifications.filter((n) => {
      if (viewerRole === 'admin') return true;
      if (viewerRole === 'citizen') return n.recipientRole === 'citizen';
      return n.recipientRole === viewerRole || n.recipientRole === 'all_officers';
    });
  }, [notifications, viewerRole]);

  const unreadCount = roleNotifications.filter((n) => !n.read).length;

  const allNavItems: {
    id: ActiveSection;
    label: string;
    shortLabel: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'citizen',
      label: t(language, 'navCitizen'),
      shortLabel: t(language, 'navCitizenShort'),
      icon: <ClipboardList className="w-4 h-4" aria-hidden="true" />,
    },
    {
      id: 'officer',
      label: viewerRole === 'citizen' ? 'Officer Works' : t(language, 'navOfficer'),
      shortLabel: viewerRole === 'citizen' ? 'Works' : t(language, 'navOfficerShort'),
      icon: <Building2 className="w-4 h-4" aria-hidden="true" />,
    },
    {
      id: 'escalations',
      label: t(language, 'navEscalations'),
      shortLabel: t(language, 'navEscalationsShort'),
      icon: <ShieldAlert className="w-4 h-4" aria-hidden="true" />,
    },
    {
      id: 'directory',
      label: t(language, 'navDirectory'),
      shortLabel: t(language, 'navDirectoryShort'),
      icon: <Users className="w-4 h-4" aria-hidden="true" />,
    },
    {
      id: 'admin',
      label: t(language, 'navAdmin'),
      shortLabel: t(language, 'navAdminShort'),
      icon: <Settings className="w-4 h-4" aria-hidden="true" />,
    },
  ];

  const visibleNavItems = allNavItems.filter((item) =>
    roleAccess.allowedSections.includes(item.id)
  );

  const handleNavSelect = (next: ActiveSection) => {
    if (!roleAccess.allowedSections.includes(next)) return;
    setSection(next);
    setSelectedComplaintId(null);
    setNotifOpen(false);
  };

  const handleEnterFromLogin = (targetRole?: ViewerRole) => {
    setSessionEntered(true);
    setSelectedComplaintId(null);
    if (targetRole && !firebaseUser) {
      setViewerRole(targetRole);
      setSection(getRolePortalAccess(targetRole).defaultSection);
    } else {
      setSection(getRolePortalAccess(viewerRole).defaultSection);
    }
  };

  const handleReturnToLoginPage = async () => {
    if (firebaseUser) {
      await handleGoogleSignOut();
    }
    setSelectedComplaintId(null);
    setNotifOpen(false);
    setAuthModalOpen(false);
    setReportModalOpen(false);
    setSessionEntered(false);
  };

  const handleOpenOfficerDeskFromHierarchy = (officer: OfficerProfile) => {
    if (!roleAccess.canSwitchOfficerDesk && !roleAccess.canBrowsePublicOfficerWorks) return;
    setActiveOfficerId(officer.officerId);
    setSelectedComplaintId(null);
    setSection('officer');
  };

  if (!firebaseUser && !sessionEntered) {
    return <LoginPage onEnterPortal={handleEnterFromLogin} />;
  }

  const activeNavLabel =
    visibleNavItems.find((i) => i.id === section)?.label ?? t(language, 'appTitle');

  const activeIdentityName =
    viewerRole === 'citizen'
      ? activeCitizen.fullName
      : viewerRole === 'admin'
        ? firebaseUser?.displayName || (liveDataOnly ? 'Portal Administrator' : 'N. Chandrasekhar')
        : activeOfficer?.fullName ?? (firebaseUser?.displayName || 'Government Officer');

  const activeIdentityId =
    viewerRole === 'citizen'
      ? activeCitizen.citizenId
      : viewerRole === 'admin'
        ? verifiedRole === 'admin'
          ? 'Verified Admin'
          : liveDataOnly
            ? 'Live Admin'
            : 'Demo Admin'
        : activeOfficer?.employeeId ?? 'Pending Verification';

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-slate-900 flex flex-col">
      {/* Skip Navigation Link for Keyboard & Screen Reader Accessibility */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2 focus:bg-[#0B2A4A] focus:text-white focus:rounded-md focus:text-xs focus:font-semibold"
      >
        {t(language, 'skipToContent')}
      </a>

      {/* Official Government Utility & Accessibility Ribbon (Non-sticky to preserve mobile viewport) */}
      <div className="bg-[#0B2A4A] text-slate-100 text-xs no-print">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 min-h-[34px] py-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <p className="font-medium tracking-tight text-slate-100 truncate">
            {t(language, 'govRibbon')}
          </p>

          <div className="flex items-center gap-3 shrink-0">
            {/* Accessibility Text Size Controls */}
            <div className="hidden sm:flex items-center gap-1 border-r border-white/20 pr-3" role="group" aria-label="Text size controls">
              <button
                type="button"
                onClick={() => setFontScale('sm')}
                aria-pressed={fontScale === 'sm'}
                aria-label="Decrease text size"
                className={`px-1.5 py-0.5 rounded text-[11px] font-medium transition-colors ${
                  fontScale === 'sm' ? 'bg-white text-[#0B2A4A]' : 'text-slate-200 hover:text-white'
                }`}
              >
                A-
              </button>
              <button
                type="button"
                onClick={() => setFontScale('md')}
                aria-pressed={fontScale === 'md'}
                aria-label="Standard text size"
                className={`px-1.5 py-0.5 rounded text-[11px] font-medium transition-colors ${
                  fontScale === 'md' ? 'bg-white text-[#0B2A4A]' : 'text-slate-200 hover:text-white'
                }`}
              >
                A
              </button>
              <button
                type="button"
                onClick={() => setFontScale('lg')}
                aria-pressed={fontScale === 'lg'}
                aria-label="Increase text size"
                className={`px-1.5 py-0.5 rounded text-[11px] font-medium transition-colors ${
                  fontScale === 'lg' ? 'bg-white text-[#0B2A4A]' : 'text-slate-200 hover:text-white'
                }`}
              >
                A+
              </button>
            </div>

            {/* Bilingual Language Toggle */}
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

      {/* Authoritative Government Top Bar (Sticky 56px mobile / 64px desktop — 3-Zone Contract) */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30 no-print">
        <div className="max-w-[1360px] mx-auto px-3 sm:px-6 lg:px-8 h-14 lg:h-16 flex items-center justify-between gap-2 lg:gap-8">
          {/* Zone 1: Single-line Brand Wordmark + Civic Seal */}
          <a
            href="#main-content"
            onClick={(e) => {
              e.preventDefault();
              handleNavSelect(roleAccess.defaultSection);
            }}
            className="inline-flex items-center gap-2 sm:gap-2.5 text-[#0B2A4A] whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2A4A] rounded"
          >
            <CivicSealIcon className="w-6 h-6 text-[#0B2A4A] shrink-0" />
            <span className="text-base sm:text-lg font-bold tracking-tight">{t(language, 'appTitle')}</span>
          </a>

          {/* Zone 2: Desktop Horizontal Portal Navigation (Strictly scoped to active role) */}
          <nav
            aria-label="Primary Government Portal Navigation"
            className="hidden lg:flex items-center gap-6 h-full"
          >
            {visibleNavItems.map((item) => {
              const isActive = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavSelect(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`h-full inline-flex items-center text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 px-1 ${
                    isActive
                      ? 'border-[#0B2A4A] text-[#0B2A4A] font-semibold'
                      : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Right Actions (Alerts, Auth/Account, Primary CTA) */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                aria-label={`In-app notifications (${unreadCount} unread)`}
                aria-expanded={notifOpen}
                className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3 min-h-[40px] text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <Bell className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Alerts</span>
                <span className="font-mono tabular-nums">({unreadCount})</span>
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-[calc(100vw-2rem)] sm:w-96 max-w-sm bg-white border border-slate-200 rounded-lg shadow-lg z-40 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                    <p className="text-xs font-semibold text-slate-900">
                      Official Role Alerts ({roleNotifications.length})
                    </p>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs text-slate-600 hover:text-slate-900 py-1 px-2"
                    >
                      Close
                    </button>
                  </div>
                  <ul className="divide-y divide-slate-200 max-h-80 overflow-y-auto">
                    {roleNotifications.length === 0 ? (
                      <li className="p-4 text-xs text-slate-500">No alerts for this role.</li>
                    ) : (
                      roleNotifications.map((n) => (
                        <li key={n.notificationId} className={n.read ? 'bg-white' : 'bg-slate-50'}>
                          <button
                            type="button"
                            onClick={() => {
                              markNotificationRead(n.notificationId);
                              if (n.complaintId) {
                                setSelectedComplaintId(n.complaintId);
                                setNotifOpen(false);
                              }
                            }}
                            className="w-full text-left px-4 py-3 space-y-1 hover:bg-slate-100/70"
                          >
                            <div className="flex items-baseline justify-between gap-2">
                              <p
                                className={`text-xs font-semibold ${
                                  n.severity === 'critical'
                                    ? 'text-red-700'
                                    : n.severity === 'warning'
                                      ? 'text-amber-800'
                                      : 'text-slate-900'
                                }`}
                              >
                                {n.title}
                              </p>
                              <span className="text-[11px] font-mono text-slate-500 shrink-0">
                                {n.read ? 'Read' : 'New'}
                              </span>
                            </div>
                            <p className="text-xs text-slate-600">{n.message}</p>
                            <p className="text-[11px] font-mono text-slate-400 tabular-nums">
                              {formatCivicDate(n.createdAt, true)}
                            </p>
                          </button>
                        </li>
                      ))
                    )}
                  </ul>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              aria-label="Open Account and Registration settings"
              className="inline-flex items-center justify-center gap-1.5 px-2 sm:px-3 min-h-[40px] text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <UserCircle2 className="w-4 h-4 shrink-0 text-[#0B2A4A]" aria-hidden="true" />
              <span className="hidden md:inline max-w-[130px] truncate">
                {firebaseUser ? firebaseUser.displayName || 'Account' : 'Account'}
              </span>
            </button>

            {roleAccess.canFileComplaint && (
              <button
                type="button"
                onClick={() => setReportModalOpen(true)}
                className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2.5 sm:px-4 min-h-[40px] text-xs font-semibold text-white bg-[#0B2A4A] rounded-md hover:bg-[#133B66] transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="sm:hidden">{language === 'te' ? 'నమోదు' : 'Report'}</span>
                <span className="hidden sm:inline">{t(language, 'reportIssue')}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Non-sticky Contextual Governance Sub-Bar (Breadcrumbs + Locked Session Role) */}
      <div className="bg-white border-b border-slate-200 no-print">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-slate-500 min-w-0">
            <button
              type="button"
              onClick={() => handleNavSelect(roleAccess.defaultSection)}
              className="hover:text-[#0B2A4A] transition-colors"
            >
              {t(language, 'appTitle')}
            </button>
            <span aria-hidden="true">/</span>
            <button
              type="button"
              onClick={() => setSelectedComplaintId(null)}
              className={
                selectedComplaint
                  ? 'hover:text-[#0B2A4A] transition-colors'
                  : 'font-semibold text-slate-800'
              }
            >
              {activeNavLabel}
            </button>
            {selectedComplaint && (
              <>
                <span aria-hidden="true">/</span>
                <span className="font-mono font-semibold text-[#0B2A4A] truncate">
                  {selectedComplaint.complaintId}
                </span>
              </>
            )}
          </nav>

          <div className="flex flex-wrap items-center gap-3">
            <span className="hidden md:inline text-slate-500">
              Active Identity:{' '}
              <strong className="text-slate-800">{activeIdentityName}</strong>{' '}
              <span className="font-mono text-slate-500">({activeIdentityId})</span>
            </span>

            <div className="flex items-center gap-2">
              <span
                data-testid="locked-role-indicator"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold bg-slate-100 border border-slate-200 rounded text-[#0B2A4A] whitespace-nowrap"
              >
                <Lock className="w-3 h-3 text-[#0B2A4A]" aria-hidden="true" />
                <span>Role: {roleAccess.roleDisplayLabel}</span>
              </span>

              <button
                type="button"
                onClick={() => void handleReturnToLoginPage()}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                <span>{firebaseUser ? 'Sign Out' : 'Login Page'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content Container */}
      <main
        id="main-content"
        className={`flex-1 max-w-[1360px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 ${
          visibleNavItems.length > 1 ? 'pb-24 lg:pb-10' : 'pb-10'
        } space-y-6`}
      >
        {selectedComplaint ? (
          <ComplaintTrackingView
            complaint={selectedComplaint}
            onBack={() => setSelectedComplaintId(null)}
          />
        ) : section === 'citizen' && roleAccess.allowedSections.includes('citizen') ? (
          <CitizenPortalView
            onSelectComplaint={(id) => setSelectedComplaintId(id)}
            onOpenReportModal={() => setReportModalOpen(true)}
            onInspectOfficerWorks={handleOpenOfficerDeskFromHierarchy}
            onOpenDirectory={() => handleNavSelect('directory')}
          />
        ) : section === 'officer' && roleAccess.allowedSections.includes('officer') ? (
          <OfficerDeskView
            onSelectComplaint={(id) => setSelectedComplaintId(id)}
            onOpenHierarchy={() => handleNavSelect('directory')}
          />
        ) : section === 'escalations' && roleAccess.allowedSections.includes('escalations') ? (
          <EscalationDashboardView onSelectComplaint={(id) => setSelectedComplaintId(id)} />
        ) : section === 'directory' && roleAccess.allowedSections.includes('directory') ? (
          <IdentityDirectoryView
            onOpenOfficerDesk={
              roleAccess.canSwitchOfficerDesk || roleAccess.canBrowsePublicOfficerWorks
                ? handleOpenOfficerDeskFromHierarchy
                : undefined
            }
          />
        ) : roleAccess.allowedSections.includes('admin') ? (
          <AdminConfigView />
        ) : null}

        {/* Institutional Public Service Footer */}
        <footer className="pt-6 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500 no-print">
          <div className="space-y-1">
            <p className="font-medium text-slate-700">
              {t(language, 'appTitle')} — Public Grievance & Redressal Portal
            </p>
            <p>
              {liveDataOnly
                ? 'Live Real-Time Mode — Showing verified Firebase Firestore records only (all demo data disabled).'
                : t(language, 'demoDataNotice')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <p>ETR is an indicative estimate tracked separately from Official SLA deadlines.</p>
            {roleAccess.allowedSections.includes('admin') && (
              <button
                type="button"
                onClick={() => handleNavSelect('admin')}
                className="text-[#0B2A4A] hover:underline font-medium whitespace-nowrap"
              >
                Governance & Readiness
              </button>
            )}
          </div>
        </footer>
      </main>

      {/* Fixed Mobile Thumb-Zone Bottom Navigation Bar (Only shown when role has multiple sections) */}
      {visibleNavItems.length > 1 && (
        <nav
          aria-label="Mobile Primary Navigation"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe no-print"
        >
          <div
            className={`grid h-14 ${
              visibleNavItems.length === 2
                ? 'grid-cols-2'
                : visibleNavItems.length === 3
                  ? 'grid-cols-3'
                  : 'grid-cols-4'
            }`}
          >
            {visibleNavItems.map((item) => {
              const isActive = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavSelect(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors ${
                    isActive ? 'text-[#0B2A4A] font-semibold' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {isActive && (
                    <span
                      className="absolute top-0 inset-x-3 h-0.5 bg-[#0B2A4A]"
                      aria-hidden="true"
                    />
                  )}
                  {item.icon}
                  <span className="text-[10px] leading-tight whitespace-nowrap">
                    {item.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Report Issue Modal (Citizens only) */}
      {roleAccess.canFileComplaint && (
        <ReportIssueModal
          open={reportModalOpen}
          onClose={() => setReportModalOpen(false)}
          onCreated={(created) => {
            setReportModalOpen(false);
            setSection('citizen');
            setSelectedComplaintId(created.complaintId);
          }}
        />
      )}

      {/* Identity, Authentication & Locked Role Modal */}
      <AuthAccountModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onReturnToLoginPage={() => void handleReturnToLoginPage()}
      />
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <CivicProvider>
        <CivicPulseShell />
      </CivicProvider>
    </ErrorBoundary>
  );
}
