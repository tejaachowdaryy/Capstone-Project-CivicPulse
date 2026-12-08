import React, { useMemo, useState } from 'react';
import { ChevronRight, MapPin, Mic, Network, Search, Users } from 'lucide-react';
import type { OfficerProfile } from '../types/civic';
import { useCivicStore } from '../context/CivicStore';
import { formatCivicDate, formatRemainingTime } from '../engines/etrEngine';
import { getAdminLevelLabel } from '../engines/escalationEngine';
import {
  filterComplaintsForCitizenScope,
  resolveAreaSupervisionChain,
  type CitizenComplaintScope,
} from '../engines/priorityAndSurgeEngine';
import { t } from '../i18n/translations';
import { VoiceDictateFieldButton } from './VoiceDictateFieldButton';

interface Props {
  onSelectComplaint: (complaintId: string) => void;
  onOpenReportModal: () => void;
  onInspectOfficerWorks?: (officer: OfficerProfile) => void;
  onOpenDirectory?: () => void;
}

export const CitizenPortalView: React.FC<Props> = ({
  onSelectComplaint,
  onOpenReportModal,
  onInspectOfficerWorks,
  onOpenDirectory,
}) => {
  const {
    language,
    activeCitizen,
    citizens,
    officers,
    setActiveCitizenId,
    complaints,
    firebaseUser,
    liveDataOnly,
  } = useCivicStore();

  const showDemoCitizenControls = !firebaseUser && !liveDataOnly;
  const [scopeFilter, setScopeFilter] = useState<CitizenComplaintScope>('MY_AREA');
  const [searchQuery, setSearchQuery] = useState('');

  const myComplaints = useMemo(
    () => filterComplaintsForCitizenScope(complaints, activeCitizen, 'MY_COMPLAINTS'),
    [complaints, activeCitizen]
  );

  const areaComplaints = useMemo(
    () => filterComplaintsForCitizenScope(complaints, activeCitizen, 'MY_AREA'),
    [complaints, activeCitizen]
  );

  const districtComplaints = useMemo(
    () => filterComplaintsForCitizenScope(complaints, activeCitizen, 'MY_DISTRICT'),
    [complaints, activeCitizen]
  );

  const visibleComplaints = useMemo(() => {
    const base =
      scopeFilter === 'MY_COMPLAINTS'
        ? myComplaints
        : scopeFilter === 'MY_AREA'
          ? areaComplaints
          : districtComplaints;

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
  }, [scopeFilter, myComplaints, areaComplaints, districtComplaints, searchQuery]);

  const supervisionChain = useMemo(
    () =>
      resolveAreaSupervisionChain(
        {
          district: activeCitizen.district,
          municipality: activeCitizen.municipality,
          ward: activeCitizen.ward,
          pincode: activeCitizen.pincode,
        },
        officers
      ),
    [activeCitizen, officers]
  );

  const areaActive = areaComplaints.filter((c) => c.status !== 'Resolved' && c.status !== 'Closed');
  const myActive = myComplaints.filter((c) => c.status !== 'Resolved' && c.status !== 'Closed');
  const areaEscalated = areaComplaints.filter((c) => c.isEscalated);
  const areaResolved = areaComplaints.filter(
    (c) => c.status === 'Resolved' || c.status === 'Closed'
  );

  const isOwnComplaint = (citizenId: string, ownerUid: string) =>
    citizenId === activeCitizen.citizenId || (Boolean(activeCitizen.uid) && ownerUid === activeCitizen.uid);

  return (
    <div className="space-y-6">
      {/* Clean Citizen Identity & Area Summary */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs text-slate-500">
              Citizen Dashboard · <span className="font-mono text-slate-700">{activeCitizen.citizenId}</span>
            </p>
            <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
              Welcome, {activeCitizen.fullName}
            </h1>
            <p className="text-sm text-slate-600 flex flex-wrap items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[#0B2A4A] shrink-0" aria-hidden="true" />
              <span>
                {activeCitizen.ward}, {activeCitizen.municipality}, {activeCitizen.district}
                {activeCitizen.pincode ? ` (PIN ${activeCitizen.pincode})` : ''}
              </span>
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
                      {c.fullName} ({c.ward})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {/* 4 Concise Area & Personal KPIs */}
        <div className="pt-4 border-t border-slate-200 grid grid-cols-2 lg:grid-cols-4 gap-6">
          <div>
            <p className="text-xs text-slate-500">Active in {activeCitizen.ward}</p>
            <p className="text-2xl font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
              {areaActive.length}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">My Active Reports</p>
            <p className="text-2xl font-mono font-semibold text-[#0B2A4A] tabular-nums mt-0.5">
              {myActive.length}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Escalated in Area</p>
            <p className="text-2xl font-mono font-semibold text-amber-700 tabular-nums mt-0.5">
              {areaEscalated.length}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Resolved in Area</p>
            <p className="text-2xl font-mono font-semibold text-emerald-700 tabular-nums mt-0.5">
              {areaResolved.length}
            </p>
          </div>
        </div>

        {/* Village / Area Officer Supervision Chain (L1 -> L2 -> L3 -> L4) */}
        <div className="pt-4 border-t border-slate-200 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
              <Network className="w-3.5 h-3.5 text-[#0B2A4A]" aria-hidden="true" />
              <span>Officers Supervising {activeCitizen.ward} (L1 → L2 → L3 → L4)</span>
            </p>
            {onOpenDirectory && (
              <button
                type="button"
                onClick={onOpenDirectory}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B2A4A] hover:underline"
              >
                <Users className="w-3.5 h-3.5" aria-hidden="true" />
                <span>View All Available Officers →</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
            {/* L1 Village / Ward Head */}
            <div className="p-3 rounded-md bg-slate-50 border border-slate-200 space-y-1">
              <p className="font-mono text-[11px] font-semibold text-[#0B2A4A]">
                L1 · Village / Ward Head
              </p>
              {supervisionChain.villageHeadOfficers.length > 0 ? (
                <div className="space-y-1">
                  {supervisionChain.villageHeadOfficers.slice(0, 2).map((off) => (
                    <div key={off.officerId} className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-900 truncate">{off.fullName}</span>
                      {onInspectOfficerWorks && (
                        <button
                          type="button"
                          onClick={() => onInspectOfficerWorks(off)}
                          className="text-[11px] font-semibold text-[#0B2A4A] hover:underline shrink-0"
                        >
                          Works
                        </button>
                      )}
                    </div>
                  ))}
                  {supervisionChain.villageHeadOfficers.length > 2 && (
                    <p className="text-[11px] text-slate-500">
                      +{supervisionChain.villageHeadOfficers.length - 2} more department officers
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-slate-500">Assigned via {activeCitizen.municipality}</p>
              )}
            </div>

            {/* L2 Municipal / Mandal */}
            <div className="p-3 rounded-md bg-slate-50 border border-slate-200 space-y-1">
              <p className="font-mono text-[11px] font-semibold text-[#0B2A4A]">
                L2 · Municipal / Mandal
              </p>
              {supervisionChain.municipalOfficer ? (
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 truncate">
                      {supervisionChain.municipalOfficer.fullName}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {supervisionChain.municipalOfficer.designation}
                    </p>
                  </div>
                  {onInspectOfficerWorks && (
                    <button
                      type="button"
                      onClick={() => onInspectOfficerWorks(supervisionChain.municipalOfficer!)}
                      className="text-[11px] font-semibold text-[#0B2A4A] hover:underline shrink-0"
                    >
                      Works
                    </button>
                  )}
                </div>
              ) : (
                <p className="text-slate-500">{activeCitizen.municipality} Desk</p>
              )}
            </div>

            {/* L3 District */}
            <div className="p-3 rounded-md bg-slate-50 border border-slate-200 space-y-1">
              <p className="font-mono text-[11px] font-semibold text-[#0B2A4A]">
                L3 · District Collectorate
              </p>
              {supervisionChain.districtOfficer ? (
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 truncate">
                      {supervisionChain.districtOfficer.fullName}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {supervisionChain.districtOfficer.designation}
                    </p>
                  </div>
                  {onInspectOfficerWorks && (
                    <button
                      type="button"
                      onClick={() => onInspectOfficerWorks(supervisionChain.districtOfficer!)}
                      className="text-[11px] font-semibold text-[#0B2A4A] hover:underline shrink-0"
                    >
                      Works
                    </button>
                  )}
                </div>
              ) : (
                <p className="text-slate-500">{activeCitizen.district} Oversight</p>
              )}
            </div>

            {/* L4 State */}
            <div className="p-3 rounded-md bg-slate-50 border border-slate-200 space-y-1">
              <p className="font-mono text-[11px] font-semibold text-[#0B2A4A]">
                L4 · State Oversight
              </p>
              <p className="font-medium text-slate-900">State Grievance Administration</p>
              <p className="text-[11px] text-slate-500">Final SLA &amp; Escalation Review</p>
            </div>
          </div>
        </div>
      </section>

      {/* Village / Area Community Grievances & Personal Reports */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md w-fit">
              <button
                type="button"
                onClick={() => setScopeFilter('MY_AREA')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  scopeFilter === 'MY_AREA'
                    ? 'bg-white text-slate-900 font-semibold shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                My Area · {activeCitizen.ward} ({areaComplaints.length})
              </button>
              <button
                type="button"
                onClick={() => setScopeFilter('MY_COMPLAINTS')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  scopeFilter === 'MY_COMPLAINTS'
                    ? 'bg-white text-slate-900 font-semibold shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                My Complaints ({myComplaints.length})
              </button>
              <button
                type="button"
                onClick={() => setScopeFilter('MY_DISTRICT')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  scopeFilter === 'MY_DISTRICT'
                    ? 'bg-white text-slate-900 font-semibold shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {activeCitizen.district} ({districtComplaints.length})
              </button>
            </div>
            <p className="text-xs text-slate-500">
              {scopeFilter === 'MY_AREA'
                ? `Showing all public complaints in ${activeCitizen.ward} so every resident in this area can track local works.`
                : scopeFilter === 'MY_COMPLAINTS'
                  ? 'Showing grievances submitted by your account.'
                  : `Showing public civic works across ${activeCitizen.district}.`}
            </p>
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
              Submit a new civic issue or switch tabs to view area grievances.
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
            {visibleComplaints.map((c) => {
              const mine = isOwnComplaint(c.citizenId, c.ownerUid);
              return (
                <li key={c.complaintId} className="hover:bg-slate-50/80 transition-colors">
                  <button
                    type="button"
                    onClick={() => onSelectComplaint(c.complaintId)}
                    className="w-full text-left px-6 py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
                        <span className="font-mono font-semibold text-slate-900">
                          {c.complaintId}
                        </span>
                        {mine && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-[#0B2A4A]">Your Report</span>
                          </>
                        )}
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
                        <span>
                          Area: {c.ward}, {c.municipality}
                        </span>
                        <span>Level: {getAdminLevelLabel(c.escalationLevel, language)}</span>
                      </div>
                    </div>

                    {/* Separate ETR & Official SLA Summary on Right */}
                    <div className="flex items-center gap-6 shrink-0">
                      <div className="text-left lg:text-right space-y-0.5">
                        <p className="text-xs text-slate-500">Estimated Resolution</p>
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

                      <ChevronRight
                        className="w-4 h-4 text-slate-400 hidden sm:block"
                        aria-hidden="true"
                      />
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};
