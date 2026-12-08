import React, { useMemo, useState } from 'react';
import {
  Bell,
  Building2,
  ClipboardList,
  LogIn,
  LogOut,
  Menu,
  Plus,
  RotateCcw,
  Settings,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import type { ViewerRole } from './types/civic';
import { CivicProvider, useCivicStore } from './context/CivicStore';
import { ErrorBoundary } from './components/ErrorBoundary';
import { CitizenPortalView } from './components/CitizenPortalView';
import { ComplaintTrackingView } from './components/ComplaintTrackingView';
import { OfficerDeskView } from './components/OfficerDeskView';
import { EscalationDashboardView } from './components/EscalationDashboardView';
import { IdentityDirectoryView } from './components/IdentityDirectoryView';
import { AdminConfigView } from './components/AdminConfigView';
import { ReportIssueModal } from './components/ReportIssueModal';
import { formatCivicDate } from './engines/etrEngine';
import { t } from './i18n/translations';

type ActiveSection = 'citizen' | 'officer' | 'escalations' | 'directory' | 'admin';

const ROLE_OPTIONS: { value: ViewerRole; label: string }[] = [
  { value: 'citizen', label: 'Citizen' },
  { value: 'ward_officer', label: 'Ward Officer' },
  { value: 'municipal_officer', label: 'Municipal Officer' },
  { value: 'district_officer', label: 'District Officer' },
  { value: 'admin', label: 'Administrator' },
];

const CivicPulseShell: React.FC = () => {
  const {
    language,
    setLanguage,
    viewerRole,
    setViewerRole,
    activeCitizen,
    activeOfficer,
    complaints,
    notifications,
    firebaseUser,
    cloudError,
    handleGoogleSignIn,
    handleGoogleSignOut,
    markNotificationRead,
    resetDemoData,
  } = useCivicStore();

  const [section, setSection] = useState<ActiveSection>('citizen');
  const [selectedComplaintId, setSelectedComplaintId] = useState<string | null>(null);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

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

  const navItems: { id: ActiveSection; label: string; icon: React.ReactNode }[] = [
    {
      id: 'citizen',
      label: t(language, 'navCitizen'),
      icon: <ClipboardList className="w-4 h-4" aria-hidden="true" />,
    },
    {
      id: 'officer',
      label: t(language, 'navOfficer'),
      icon: <Building2 className="w-4 h-4" aria-hidden="true" />,
    },
    {
      id: 'escalations',
      label: t(language, 'navEscalations'),
      icon: <ShieldAlert className="w-4 h-4" aria-hidden="true" />,
    },
    {
      id: 'directory',
      label: t(language, 'navDirectory'),
      icon: <Users className="w-4 h-4" aria-hidden="true" />,
    },
    {
      id: 'admin',
      label: t(language, 'navAdmin'),
      icon: <Settings className="w-4 h-4" aria-hidden="true" />,
    },
  ];

  const handleNavSelect = (next: ActiveSection) => {
    setSection(next);
    setSelectedComplaintId(null);
    setMobileMenuOpen(false);
  };

  const handleRoleChange = (nextRole: ViewerRole) => {
    setViewerRole(nextRole);
    setSelectedComplaintId(null);
    if (nextRole === 'citizen') setSection('citizen');
    else if (nextRole === 'admin') setSection('admin');
    else setSection('officer');
  };

  const breadcrumbLabel = selectedComplaint
    ? `${navItems.find((i) => i.id === section)?.label} / ${selectedComplaint.complaintId}`
    : navItems.find((i) => i.id === section)?.label ?? 'CivicPulse AI';

  const activeIdentityName =
    viewerRole === 'citizen'
      ? activeCitizen.fullName
      : viewerRole === 'admin'
        ? firebaseUser?.displayName || 'N. Chandrasekhar'
        : activeOfficer.fullName;

  const activeIdentitySub =
    viewerRole === 'citizen'
      ? `${activeCitizen.citizenId} · Citizen`
      : viewerRole === 'admin'
        ? 'Administrator · System Governance'
        : `${activeOfficer.designation} · ${activeOfficer.employeeId}`;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Left Sidebar (Desktop 260px) */}
      <aside
        aria-label="Primary Workspace Navigation"
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-white border-r border-slate-200 flex flex-col justify-between transition-transform lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-5 space-y-6 overflow-y-auto">
          {/* Single-Element Wordmark */}
          <div className="flex items-center justify-between">
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                handleNavSelect('citizen');
              }}
              className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap"
            >
              {t(language, 'appTitle')}
            </a>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
              className="p-1.5 text-slate-500 hover:text-slate-900 lg:hidden"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Role Switcher & Active Identity */}
          <div className="pb-5 border-b border-slate-200 space-y-2.5">
            <label htmlFor="workspace-role-select" className="block text-xs font-medium text-slate-500">
              Active Governance Role
            </label>
            <select
              id="workspace-role-select"
              value={viewerRole}
              onChange={(e) => handleRoleChange(e.target.value as ViewerRole)}
              className="w-full px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {ROLE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <div className="pt-1">
              <p className="text-xs font-semibold text-slate-900 truncate">{activeIdentityName}</p>
              <p className="text-xs text-slate-500 truncate">{activeIdentitySub}</p>
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="space-y-1">
            {navItems.map((item) => {
              const isActive = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavSelect(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-blue-50 text-blue-800'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Workspace Controls: Language + Cloud Sync + Reset Demo */}
        <div className="p-4 border-t border-slate-200 space-y-3 bg-slate-50/60">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-md">
            <button
              type="button"
              onClick={() => setLanguage('en')}
              className={`flex-1 py-1 text-xs font-medium rounded transition-colors ${
                language === 'en' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => setLanguage('te')}
              className={`flex-1 py-1 text-xs font-medium rounded transition-colors ${
                language === 'te' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              తెలుగు
            </button>
          </div>

          {firebaseUser ? (
            <div className="space-y-1.5">
              <p className="text-xs text-slate-700 truncate">
                Synced: <strong className="font-medium">{firebaseUser.email}</strong>
              </p>
              <button
                type="button"
                onClick={handleGoogleSignOut}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                Sign Out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleGoogleSignIn}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
              Sign In with Google
            </button>
          )}

          {cloudError && <p className="text-xs text-red-700 break-words">{cloudError}</p>}

          <button
            type="button"
            onClick={resetDemoData}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs text-slate-500 hover:text-slate-800 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Reset Demo Data
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Right Main Viewport */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Contextual Top Bar (Breadcrumb left, 1–2 actions right) */}
        <header className="h-14 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="p-2 -ml-2 text-slate-600 hover:text-slate-900 lg:hidden"
            >
              <Menu className="w-5 h-5" />
            </button>
            <p className="text-sm font-medium text-slate-700 truncate">{breadcrumbLabel}</p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                aria-label={`In-app notifications (${unreadCount} unread)`}
                aria-expanded={notifOpen}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Alerts ({unreadCount})</span>
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-slate-200 rounded-lg shadow-lg z-30 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                    <p className="text-xs font-semibold text-slate-900">
                      Role Notifications ({roleNotifications.length})
                    </p>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs text-slate-500 hover:text-slate-900"
                    >
                      Close
                    </button>
                  </div>
                  <ul className="divide-y divide-slate-200 max-h-80 overflow-y-auto">
                    {roleNotifications.length === 0 ? (
                      <li className="p-4 text-xs text-slate-500">No notifications for this role.</li>
                    ) : (
                      roleNotifications.map((n) => (
                        <li key={n.notificationId} className={n.read ? 'bg-white' : 'bg-blue-50/40'}>
                          <button
                            type="button"
                            onClick={() => {
                              markNotificationRead(n.notificationId);
                              if (n.complaintId) {
                                setSelectedComplaintId(n.complaintId);
                                setNotifOpen(false);
                              }
                            }}
                            className="w-full text-left px-4 py-3 space-y-1 hover:bg-slate-50"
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
                              <span className="text-[11px] font-mono text-slate-400 shrink-0">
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
              onClick={() => setReportModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              {t(language, 'reportIssue')}
            </button>
          </div>
        </header>

        {/* Main Scrollable Content */}
        <main id="top" className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1360px] w-full mx-auto space-y-6">
          {selectedComplaint ? (
            <ComplaintTrackingView
              complaint={selectedComplaint}
              onBack={() => setSelectedComplaintId(null)}
            />
          ) : section === 'citizen' ? (
            <CitizenPortalView
              onSelectComplaint={(id) => setSelectedComplaintId(id)}
              onOpenReportModal={() => setReportModalOpen(true)}
            />
          ) : section === 'officer' ? (
            <OfficerDeskView onSelectComplaint={(id) => setSelectedComplaintId(id)} />
          ) : section === 'escalations' ? (
            <EscalationDashboardView onSelectComplaint={(id) => setSelectedComplaintId(id)} />
          ) : section === 'directory' ? (
            <IdentityDirectoryView />
          ) : (
            <AdminConfigView />
          )}

          {/* Quiet Governance Notice Footer */}
          <footer className="pt-6 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <p>{t(language, 'demoDataNotice')}</p>
            <p>ETR is an indicative estimate and is tracked separately from Official SLA deadlines.</p>
          </footer>
        </main>
      </div>

      {/* Report Issue Modal */}
      <ReportIssueModal
        open={reportModalOpen}
        onClose={() => setReportModalOpen(false)}
        onCreated={(created) => {
          setReportModalOpen(false);
          setSection('citizen');
          setSelectedComplaintId(created.complaintId);
        }}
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
