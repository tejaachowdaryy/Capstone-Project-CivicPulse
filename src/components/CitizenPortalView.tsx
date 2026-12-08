import React, { useMemo, useState } from 'react';
import { ChevronRight, Mic, Search } from 'lucide-react';
import { useCivicStore } from '../context/CivicStore';
import { formatCivicDate, formatRemainingTime } from '../engines/etrEngine';
import { getAdminLevelLabel } from '../engines/escalationEngine';
import { getRedactedCitizenContact } from '../engines/priorityAndSurgeEngine';
import { t } from '../i18n/translations';
import { VoiceDictateFieldButton } from './VoiceDictateFieldButton';

interface Props {
  onSelectComplaint: (complaintId: string) => void;
  onOpenReportModal: () => void;
}

export const CitizenPortalView: React.FC<Props> = ({ onSelectComplaint, onOpenReportModal }) => {
  const {
    language,
    viewerRole,
    activeCitizen,
    citizens,
    setActiveCitizenId,
    complaints,
    firebaseUser,
    liveDataOnly,
  } = useCivicStore();

  const showDemoCitizenControls = !firebaseUser && !liveDataOnly;

  const [scopeFilter, setScopeFilter] = useState<'mine' | 'all'>('mine');
  const [searchQuery, setSearchQuery] = useState('');

  const citizenContact = getRedactedCitizenContact(
    activeCitizen,
    viewerRole,
    viewerRole === 'citizen' ? activeCitizen.citizenId : null
  );

  const visibleComplaints = useMemo(() => {
    const base =
      scopeFilter === 'mine'
        ? complaints.filter((c) => c.citizenId === activeCitizen.citizenId)
        : complaints;

    if (!searchQuery.trim()) return base;
    const q = searchQuery.toLowerCase();
    return base.filter(
      (c) =>
        c.complaintId.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.citizenName.toLowerCase().includes(q) ||
        c.department.toLowerCase().includes(q) ||
        c.ward.toLowerCase().includes(q)
    );
  }, [complaints, scopeFilter, activeCitizen.citizenId, searchQuery]);

  const myComplaints = complaints.filter((c) => c.citizenId === activeCitizen.citizenId);
  const myActive = myComplaints.filter((c) => c.status !== 'Resolved' && c.status !== 'Closed');
  const myEscalated = myComplaints.filter((c) => c.isEscalated);
  const myResolved = myComplaints.filter((c) => c.status === 'Resolved' || c.status === 'Closed');

  return (
    <div className="space-y-6">
      {/* Citizen Managed Identity Header */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>Citizen Dashboard</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-slate-700">{activeCitizen.citizenId}</span>
              {activeCitizen.isDemoData && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-slate-500">DEMO DATA</span>
                </>
              )}
            </div>
            <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
              Welcome, {activeCitizen.fullName}
            </h1>
            <p className="text-sm text-slate-600">
              {activeCitizen.ward}, {activeCitizen.municipality}, {activeCitizen.district} ·
              Preferred Language: {activeCitizen.preferredLanguage === 'te' ? 'Telugu' : 'English'}{' '}
              · Registered <span className="tabular-nums">{activeCitizen.registrationDate}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenReportModal}
              className="inline-flex items-center gap-1.5 px-3.5 min-h-[38px] text-xs font-semibold text-white bg-[#0B2A4A] rounded-md hover:bg-[#133B66] transition-colors whitespace-nowrap"
            >
              <Mic className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t(language, 'fileByVoice')}</span>
            </button>
            {showDemoCitizenControls && (
              <div>
                <label htmlFor="switch-citizen-persona" className="sr-only">
                  Select Demo Citizen Profile
                </label>
                <select
                  id="switch-citizen-persona"
                  value={activeCitizen.citizenId}
                  onChange={(e) => setActiveCitizenId(e.target.value)}
                  className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {citizens.map((c) => (
                    <option key={c.citizenId} value={c.citizenId}>
                      {c.fullName} ({c.citizenId})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {/* Private Contact Row (Protected by RBAC) + KPI Strip */}
        <div className="mt-5 pt-5 border-t border-slate-200 grid grid-cols-2 lg:grid-cols-5 gap-6">
          <div className="col-span-2">
            <p className="text-xs text-slate-500">Private Contact Details (Self / Admin Only)</p>
            <p className="text-sm text-slate-800 mt-0.5 font-mono">
              {citizenContact.email}
            </p>
            <p className="text-xs text-slate-500 mt-0.5 font-mono">
              Mobile: {citizenContact.mobile}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Active Complaints</p>
            <p className="text-2xl font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
              {myActive.length}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Escalated Cases</p>
            <p className="text-2xl font-mono font-semibold text-amber-700 tabular-nums mt-0.5">
              {myEscalated.length}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Resolved / Closed</p>
            <p className="text-2xl font-mono font-semibold text-emerald-700 tabular-nums mt-0.5">
              {myResolved.length}
            </p>
          </div>
        </div>
      </section>

      {/* Complaint History & Live Transparency Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            <button
              type="button"
              onClick={() => setScopeFilter('mine')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                scopeFilter === 'mine'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              My Complaints ({myComplaints.length})
            </button>
            {!liveDataOnly && (
              <button
                type="button"
                onClick={() => setScopeFilter('all')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  scopeFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All Ward Demo Reports ({complaints.length})
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 w-full sm:w-80">
            <div className="relative flex-1 min-w-0">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <label htmlFor="citizen-complaint-search" className="sr-only">
                Search complaints by ID, title, or department
              </label>
              <input
                id="citizen-complaint-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ID, issue, or department..."
                className="w-full pl-9 pr-3 py-1.5 min-h-[38px] text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <VoiceDictateFieldButton
              language={language}
              fieldLabel="Search complaints"
              onText={(spoken) => setSearchQuery(spoken)}
            />
          </div>
        </div>

        {visibleComplaints.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm font-medium text-slate-800">No complaints match your filter.</p>
            <p className="text-xs text-slate-500">
              Submit a new civic issue or clear the search query to see tracked grievances.
            </p>
            <button
              type="button"
              onClick={onOpenReportModal}
              className="px-4 py-2 text-sm font-medium text-white bg-[#0B2A4A] rounded-md hover:bg-[#133B66]"
            >
              File First Grievance
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-slate-200">
            {visibleComplaints.map((c) => (
              <li key={c.complaintId} className="hover:bg-slate-50/80 transition-colors">
                <button
                  type="button"
                  onClick={() => onSelectComplaint(c.complaintId)}
                  className="w-full text-left px-6 py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-slate-900">{c.complaintId}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {t(language, 'reportedBy')}:{' '}
                        <strong className="text-slate-800">{c.citizenName}</strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{c.department}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          c.severity === 'Critical'
                            ? 'text-red-700 font-semibold'
                            : c.severity === 'High'
                              ? 'text-amber-700 font-semibold'
                              : 'text-slate-700 font-medium'
                        }
                      >
                        {c.severity}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-slate-800">{c.status}</span>
                    </div>

                    <p className="text-base font-semibold text-slate-900 truncate">{c.title}</p>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                      <span>
                        Officer:{' '}
                        <strong className="text-slate-800">
                          {c.assignedOfficerName
                            ? `${c.assignedOfficerName} (${c.assignedOfficerDesignation})`
                            : 'Unassigned'}
                        </strong>
                      </span>
                      {c.fieldStaffName && <span>Field Staff: {c.fieldStaffName}</span>}
                      <span>Level: {getAdminLevelLabel(c.escalationLevel, language)}</span>
                      <span className="tabular-nums">
                        Submitted {formatCivicDate(c.submittedAt, true)}
                      </span>
                    </div>
                  </div>

                  {/* Separate ETR & Official SLA Summary on Right */}
                  <div className="flex items-center gap-6 shrink-0">
                    <div className="text-left lg:text-right space-y-0.5">
                      <p className="text-xs text-slate-500">
                        ETR ({c.etrQuality}, illustrative)
                      </p>
                      <p className="text-sm font-semibold text-blue-800 tabular-nums">
                        {c.status === 'Resolved' || c.status === 'Closed'
                          ? c.resolvedAt
                            ? formatCivicDate(c.resolvedAt)
                            : 'Resolved'
                          : formatCivicDate(c.etrDate)}
                      </p>
                      <p className="text-xs text-slate-600 tabular-nums">
                        {c.status === 'Resolved' || c.status === 'Closed'
                          ? 'Work completed'
                          : formatRemainingTime(c.etrHoursRemaining, language)}
                      </p>
                    </div>

                    <div className="text-left lg:text-right space-y-0.5 pl-4 border-l border-slate-200">
                      <p className="text-xs text-slate-500">Official SLA</p>
                      <p className="text-sm font-medium text-slate-900 tabular-nums">
                        {formatCivicDate(c.slaResolutionDeadline)}
                      </p>
                      <p
                        className={`text-xs font-semibold ${
                          c.delayStatus === 'Overdue'
                            ? 'text-red-700'
                            : c.delayStatus === 'At risk of delay'
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                        }`}
                      >
                        {c.delayStatus}
                      </p>
                    </div>

                    <ChevronRight className="w-4 h-4 text-slate-400 hidden sm:block" aria-hidden="true" />
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
