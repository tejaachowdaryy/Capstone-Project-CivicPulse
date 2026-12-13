import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Download,
  Eye,
  Lock,
  MapPin,
  Network,
  Play,
  RefreshCw,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import type { AdminLevel, Complaint, Department } from '../types/civic';
import { useCivicStore } from '../context/CivicStore';
import { formatCivicDate, formatRemainingTime } from '../engines/etrEngine';
import { getAdminLevelLabel } from '../engines/escalationEngine';
import { buildOfficerCommandChain } from '../engines/officerHierarchyEngine';
import {
  describeOfficerJurisdiction,
  detectEarlyWarningSurges,
  filterComplaintsByOfficerScope,
  getOfficerComplaintPermissions,
  getRolePortalAccess,
  isComplaintInOfficerJurisdiction,
  type OfficerQueueScope,
} from '../engines/priorityAndSurgeEngine';
import { buildComplaintsCsv, downloadTextFile } from '../utils/exportAndSecurity';

interface Props {
  onSelectComplaint: (complaintId: string) => void;
  onOpenHierarchy?: () => void;
}

export const OfficerDeskView: React.FC<Props> = ({ onSelectComplaint, onOpenHierarchy }) => {
  const {
    viewerRole,
    activeOfficer,
    officers,
    setActiveOfficerId,
    complaints,
    acceptComplaint,
    assignOfficerAndStaff,
    updateComplaintStatus,
    manualEscalateComplaint,
    runAutoEscalationSweep,
  } = useCivicStore();

  const [queueScope, setQueueScope] = useState<OfficerQueueScope>(() =>
    viewerRole === 'admin' ? 'ALL_DISTRICTS' : 'MY_JURISDICTION'
  );
  const [deptFilter, setDeptFilter] = useState<'ALL' | Department>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ACTIVE' | 'ALL' | 'CRITICAL'>('ACTIVE');
  const [selectedId, setSelectedId] = useState<string>(complaints[0]?.complaintId ?? '');
  const [sweepFeedback, setSweepFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (viewerRole === 'admin' || !activeOfficer) {
      setQueueScope('ALL_DISTRICTS');
    } else {
      setQueueScope('MY_JURISDICTION');
    }
  }, [viewerRole, activeOfficer?.officerId]);

  // Action form states for selected complaint
  const [assignOfficerId, setAssignOfficerId] = useState<string>(officers[0]?.officerId ?? '');
  const [fieldStaffInput, setFieldStaffInput] = useState<string>('');
  const [actionNote, setActionNote] = useState<string>('');
  const [holdReason, setHoldReason] = useState<string>('');
  const [inspectionHours, setInspectionHours] = useState<number>(6);
  const [manualEscReason, setManualEscReason] = useState<string>('');
  const [manualEscLevel, setManualEscLevel] = useState<AdminLevel>('municipal');
  const [actionError, setActionError] = useState<string | null>(null);

  const jurisdictionComplaints = useMemo(
    () =>
      activeOfficer
        ? filterComplaintsByOfficerScope(complaints, activeOfficer, 'MY_JURISDICTION')
        : [],
    [complaints, activeOfficer]
  );

  const assignedToMeComplaints = useMemo(
    () =>
      activeOfficer
        ? filterComplaintsByOfficerScope(complaints, activeOfficer, 'ASSIGNED_TO_ME')
        : [],
    [complaints, activeOfficer]
  );

  const scopedComplaints = useMemo(
    () =>
      activeOfficer
        ? filterComplaintsByOfficerScope(complaints, activeOfficer, queueScope)
        : complaints,
    [complaints, activeOfficer, queueScope]
  );

  const surges = useMemo(
    () => detectEarlyWarningSurges(scopedComplaints),
    [scopedComplaints]
  );

  const rankedComplaints = useMemo(() => {
    return scopedComplaints
      .filter((c) => {
        if (deptFilter !== 'ALL' && c.department !== deptFilter) return false;
        if (statusFilter === 'ACTIVE' && (c.status === 'Resolved' || c.status === 'Closed')) {
          return false;
        }
        if (statusFilter === 'CRITICAL' && c.severity !== 'Critical' && !c.isEscalated) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.priorityScore - a.priorityScore);
  }, [scopedComplaints, deptFilter, statusFilter]);

  const selectedComplaint: Complaint | undefined =
    rankedComplaints.find((c) => c.complaintId === selectedId) ?? rankedComplaints[0];

  const selectedPerms = useMemo(() => {
    if (!selectedComplaint) return null;
    if (viewerRole === 'admin') {
      return {
        isSameJurisdiction: true,
        canView: true,
        canMutateStatus: true,
        canEscalate: true,
        restrictionReason: undefined as string | undefined,
      };
    }
    if (!activeOfficer) {
      return {
        isSameJurisdiction: false,
        canView: true,
        canMutateStatus: false,
        canEscalate: false,
        restrictionReason: 'No active verified officer profile assigned yet.' as string | undefined,
      };
    }
    return getOfficerComplaintPermissions(selectedComplaint, activeOfficer, viewerRole);
  }, [selectedComplaint, activeOfficer, viewerRole]);

  const isAuthorizedOfficer = viewerRole !== 'citizen';
  const isCitizenView = viewerRole === 'citizen';
  const roleAccess = getRolePortalAccess(viewerRole);
  const canSelectOfficerToView = isCitizenView || roleAccess.canSwitchOfficerDesk;

  const handleRunSweep = () => {
    const count = runAutoEscalationSweep();
    setSweepFeedback(
      count > 0
        ? `${count} new SLA/ETR breach escalation${count === 1 ? '' : 's'} triggered (duplicates prevented).`
        : 'All open complaints checked: zero new unrecorded SLA or ETR breaches found.'
    );
  };

  const handleAssignSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedComplaint) return;
    assignOfficerAndStaff(selectedComplaint.complaintId, assignOfficerId, fieldStaffInput);
    setFieldStaffInput('');
    setActionError(null);
  };

  const handleManualEscalate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedComplaint) return;
    if (manualEscReason.trim().length < 5) {
      setActionError('A mandatory escalation reason (5+ characters) is required.');
      return;
    }
    manualEscalateComplaint(selectedComplaint.complaintId, manualEscReason.trim(), manualEscLevel);
    setManualEscReason('');
    setActionError(null);
  };

  const handlePlaceOnHold = () => {
    if (!selectedComplaint) return;
    if (holdReason.trim().length < 4) {
      setActionError('Enter a clear hold dependency reason before placing the complaint On Hold.');
      return;
    }
    updateComplaintStatus(
      selectedComplaint.complaintId,
      'On Hold',
      `Placed on hold: ${holdReason.trim()}`,
      { onHoldReason: holdReason.trim() }
    );
    setHoldReason('');
    setActionError(null);
  };

  const handleLogInspection = () => {
    if (!selectedComplaint || inspectionHours <= 0) return;
    updateComplaintStatus(
      selectedComplaint.complaintId,
      selectedComplaint.status === 'Submitted' ? 'In Progress' : selectedComplaint.status,
      actionNote.trim() ||
        `Field inspection identified +${inspectionHours}h additional remediation scope.`,
      { inspectionAdditionalHours: inspectionHours }
    );
    setActionNote('');
    setActionError(null);
  };

  const activeCommandChain = useMemo(
    () => (activeOfficer ? buildOfficerCommandChain(activeOfficer, officers) : null),
    [activeOfficer, officers]
  );

  return (
    <div className="space-y-6">
      {/* Officer Profile Bar */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          {activeOfficer && activeCommandChain ? (
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span>
                  {isCitizenView
                    ? 'Public Transparency · Works Under Officer'
                    : 'Officer Operations Desk'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono font-semibold text-[#0B2A4A]">
                  {activeCommandChain.tier.code} ({getAdminLevelLabel(activeOfficer.adminLevel)})
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-slate-700">{activeOfficer.employeeId}</span>
              </div>
              <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
                {activeOfficer.fullName} — {activeOfficer.designation}
              </h1>
              <p className="text-sm text-slate-600 flex flex-wrap items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#0B2A4A] shrink-0" aria-hidden="true" />
                <span className="font-medium text-slate-800">{activeOfficer.department}</span>
                <span aria-hidden="true">·</span>
                <span>{describeOfficerJurisdiction(activeOfficer)}</span>
              </p>
              <div className="pt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <Network className="w-3.5 h-3.5 text-[#0B2A4A]" aria-hidden="true" />
                  <span>
                    Reports to:{' '}
                    <strong className="text-slate-900">
                      {activeCommandChain.supervisor
                        ? `${activeCommandChain.supervisor.fullName} (${activeCommandChain.supervisor.designation})`
                        : 'State Oversight & Portal Admin (L4)'}
                    </strong>
                  </span>
                </span>
                {activeCommandChain.directReports.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      Oversees:{' '}
                      <strong className="text-slate-900">
                        {activeCommandChain.directReports.length} direct{' '}
                        {activeCommandChain.directReports.length === 1 ? 'officer' : 'officers'}
                      </strong>
                    </span>
                  </>
                )}
                {onOpenHierarchy && (
                  <>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={onOpenHierarchy}
                      className="font-semibold text-[#0B2A4A] hover:underline"
                    >
                      View Full Officer Hierarchy →
                    </button>
                  </>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-1">
              <p className="text-xs text-slate-500">
                {isCitizenView
                  ? 'Public Transparency · Live Mode'
                  : 'Officer Operations Desk · Live Mode'}
              </p>
              <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
                No Verified Live Officers Yet
              </h1>
              <p className="text-sm text-slate-600">
                All demo officers are turned off in Real-Time Data mode. Approve officer
                registrations in Directory → Officer Verifications to activate live officer queues.
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            {canSelectOfficerToView && activeOfficer && officers.some((o) => o.active) && (
              <div>
                <label
                  htmlFor={isCitizenView ? 'public-officer-browse-select' : 'officer-persona-select'}
                  className="sr-only"
                >
                  {isCitizenView
                    ? 'Choose Officer to View Works'
                    : 'Inspect Officer Desk (Admin Oversight)'}
                </label>
                <select
                  id={isCitizenView ? 'public-officer-browse-select' : 'officer-persona-select'}
                  value={activeOfficer.officerId}
                  onChange={(e) => setActiveOfficerId(e.target.value)}
                  className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {officers
                    .filter((o) => o.active)
                    .map((o) => (
                      <option key={o.officerId} value={o.officerId}>
                        {o.fullName} — {o.designation} ({o.ward || o.municipality}, {o.district})
                      </option>
                    ))}
                </select>
              </div>
            )}
            {isAuthorizedOfficer && (
              <>
                <button
                  type="button"
                  onClick={handleRunSweep}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  Run SLA Breach Check
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      `civicpulse-grievances-${new Date().toISOString().slice(0, 10)}.csv`,
                      buildComplaintsCsv(rankedComplaints),
                      'text/csv;charset=utf-8'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  Export Queue (CSV)
                </button>
              </>
            )}
          </div>
        </div>

        {sweepFeedback && isAuthorizedOfficer && (
          <p className="mt-4 pt-3 border-t border-slate-200 text-xs text-blue-800 font-medium">
            {sweepFeedback}
          </p>
        )}
      </section>

      {/* Early Warning Surge Detection Engine (Officers & Admin only) */}
      {isAuthorizedOfficer && surges.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/60">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-900">
                Early Warning Surge Detection ({surges.length} Active Ward Clusters)
              </h2>
            </div>
            <span className="text-xs text-slate-500">Live cluster detection by ward & category</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200">
            {surges.map((s) => (
              <div key={s.id} className="p-4 space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-900">
                    {s.ward} · {s.category}
                  </span>
                  <span
                    className={
                      s.riskLevel === 'High Surge'
                        ? 'text-red-700 font-semibold'
                        : 'text-amber-700 font-semibold'
                    }
                  >
                    {s.riskLevel}
                  </span>
                </div>
                <p className="text-xs text-slate-600">{s.summary}</p>
                <p className="text-xs text-slate-500">Department: {s.department}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Main Operations Split: Priority Queue (Left 7 cols) + Action Workspace (Right 5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Priority-Ranked Queue */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          {/* Jurisdiction Scope Switcher */}
          <div className="px-5 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Jurisdiction queue scope">
              <button
                type="button"
                onClick={() => setQueueScope('MY_JURISDICTION')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap ${
                  queueScope === 'MY_JURISDICTION'
                    ? 'border-[#0B2A4A] bg-[#0B2A4A] text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {isCitizenView
                  ? `Works in Officer's Area (${jurisdictionComplaints.length})`
                  : `My Area / Jurisdiction (${jurisdictionComplaints.length})`}
              </button>
              <button
                type="button"
                onClick={() => setQueueScope('ASSIGNED_TO_ME')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap ${
                  queueScope === 'ASSIGNED_TO_ME'
                    ? 'border-[#0B2A4A] bg-[#0B2A4A] text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {isCitizenView
                  ? `Assigned to Officer (${assignedToMeComplaints.length})`
                  : `Assigned to Me (${assignedToMeComplaints.length})`}
              </button>
              <button
                type="button"
                onClick={() => setQueueScope('ALL_DISTRICTS')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap ${
                  queueScope === 'ALL_DISTRICTS'
                    ? 'border-[#0B2A4A] bg-[#0B2A4A] text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {isCitizenView
                  ? `All Public Works (${complaints.length})`
                  : viewerRole === 'admin'
                    ? `All Districts (${complaints.length})`
                    : `All Districts · View & Escalate (${complaints.length})`}
              </button>
            </div>
            <span className="text-[11px] text-slate-500">
              {!activeOfficer
                ? 'Showing live records across all districts'
                : isCitizenView
                  ? `Public read-only view of works supervised by ${activeOfficer.fullName}`
                  : queueScope === 'MY_JURISDICTION'
                    ? `Scoped to ${describeOfficerJurisdiction(activeOfficer)} (Full Control)`
                    : queueScope === 'ASSIGNED_TO_ME'
                      ? `Direct assignments for ${activeOfficer.fullName}`
                      : viewerRole === 'admin'
                        ? 'Administrator cross-district oversight'
                        : 'Other jurisdictions are read-only & escalate-only'}
            </span>
          </div>

          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
              {(['ACTIVE', 'CRITICAL', 'ALL'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    statusFilter === tab
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab === 'ACTIVE'
                    ? 'Active Queue'
                    : tab === 'CRITICAL'
                      ? 'Critical & Escalated'
                      : 'All Statuses'}
                </button>
              ))}
            </div>

            <div>
              <label htmlFor="officer-dept-filter" className="sr-only">
                Filter by department
              </label>
              <select
                id="officer-dept-filter"
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value as 'ALL' | Department)}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700"
              >
                <option value="ALL">All Departments</option>
                <option value="Water Supply">Water Supply</option>
                <option value="Roads & Buildings">Roads & Buildings</option>
                <option value="Sanitation">Sanitation</option>
                <option value="Solid Waste Management">Solid Waste Management</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Priority</th>
                  <th className="py-2.5 px-4">Complaint & Citizen</th>
                  <th className="py-2.5 px-4">Assigned</th>
                  <th className="py-2.5 px-4 text-right">ETR vs SLA</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {rankedComplaints.map((c) => {
                  const isSelected = selectedComplaint?.complaintId === c.complaintId;
                  return (
                    <tr
                      key={c.complaintId}
                      className={`transition-colors ${
                        isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-3 px-4 align-top whitespace-nowrap">
                        <p className="font-mono font-semibold text-slate-900 tabular-nums">
                          {c.priorityScore}
                        </p>
                        <p
                          className={`text-xs ${
                            c.severity === 'Critical'
                              ? 'text-red-700 font-semibold'
                              : c.severity === 'High'
                                ? 'text-amber-700 font-semibold'
                                : 'text-slate-600'
                          }`}
                        >
                          {c.severity}
                        </p>
                      </td>
                      <td className="py-3 px-4 align-top">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedId(c.complaintId);
                            if (c.assignedOfficerId) setAssignOfficerId(c.assignedOfficerId);
                            setActionError(null);
                          }}
                          className="text-left block w-full focus:outline-none focus-visible:underline"
                        >
                          <p className="text-xs font-mono text-slate-500">
                            {c.complaintId} · {c.status}
                            {c.requiresImmediateSafetyReview ? ' · SAFETY FLAG' : ''}
                            {!isCitizenView &&
                            viewerRole !== 'admin' &&
                            activeOfficer &&
                            !isComplaintInOfficerJurisdiction(c, activeOfficer)
                              ? ' · OTHER JURISDICTION (VIEW & ESCALATE ONLY)'
                              : ''}
                          </p>
                          <p className="font-medium text-slate-900 line-clamp-1">{c.title}</p>
                          <p className="text-xs text-slate-600 mt-0.5">
                            Reported by {c.citizenName} · {c.ward}, {c.district}
                            {c.pincode ? ` (PIN ${c.pincode})` : ''}
                          </p>
                        </button>
                      </td>
                      <td className="py-3 px-4 align-top text-xs text-slate-700">
                        <p className="font-medium text-slate-900">
                          {c.assignedOfficerName || 'Unassigned'}
                        </p>
                        <p className="text-slate-500">{c.assignedOfficerDesignation || c.department}</p>
                      </td>
                      <td className="py-3 px-4 align-top text-right whitespace-nowrap text-xs tabular-nums">
                        <p className="font-medium text-blue-800">
                          {c.etrHoursRemaining <= 0
                            ? 'Resolved'
                            : c.etrHoursRemaining < 24
                              ? `ETR ~${c.etrHoursRemaining}h`
                              : `ETR ~${Math.floor(c.etrHoursRemaining / 24)}d ${c.etrHoursRemaining % 24}h`}
                        </p>
                        <p
                          className={
                            c.delayStatus === 'Overdue'
                              ? 'text-red-700 font-semibold'
                              : c.delayStatus === 'At risk of delay'
                                ? 'text-amber-700 font-semibold'
                                : 'text-emerald-700'
                          }
                        >
                          {c.delayStatus}
                        </p>
                      </td>
                    </tr>
                  );
                })}
                {rankedComplaints.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-10 px-4 text-center text-sm text-slate-500">
                      <p className="font-medium text-slate-700">
                        No complaints currently match this area filter.
                      </p>
                      <p className="text-xs text-slate-500 mt-1">
                        {activeOfficer
                          ? `Reports filed for ${describeOfficerJurisdiction(activeOfficer)} will route here automatically.`
                          : 'Live complaints submitted by registered citizens will appear here in real time.'}
                      </p>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Officer Action Workbench */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          {!selectedComplaint ? (
            <p className="text-sm text-slate-600">Select a complaint from the queue to inspect.</p>
          ) : (
            <>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-mono text-slate-500">
                    {selectedComplaint.complaintId} · {selectedComplaint.department}
                  </p>
                  <h2 className="text-base font-semibold text-slate-900 mt-0.5">
                    {selectedComplaint.title}
                  </h2>
                  <p className="text-xs text-slate-600 mt-1">
                    Reported by <strong>{selectedComplaint.citizenName}</strong> · Level:{' '}
                    {getAdminLevelLabel(selectedComplaint.escalationLevel)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectComplaint(selectedComplaint.complaintId)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 whitespace-nowrap"
                >
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  Full Tracking
                </button>
              </div>

              {selectedComplaint.requiresImmediateSafetyReview && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Critical public safety hazard — immediate human review required.</span>
                </div>
              )}

              {/* Live ETR & SLA Readout */}
              <div className="grid grid-cols-2 gap-4 py-3 border-y border-slate-200 text-xs">
                <div>
                  <span className="text-slate-500">Dynamic ETR ({selectedComplaint.etrQuality})</span>
                  <p className="text-sm font-semibold text-blue-800 tabular-nums mt-0.5">
                    {formatCivicDate(selectedComplaint.etrDate)}
                  </p>
                  <p className="text-slate-600 tabular-nums">
                    {formatRemainingTime(selectedComplaint.etrHoursRemaining)}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">Official SLA Deadline</span>
                  <p className="text-sm font-semibold text-slate-900 tabular-nums mt-0.5">
                    {formatCivicDate(selectedComplaint.slaResolutionDeadline, true)}
                  </p>
                  <p className="text-slate-600">{selectedComplaint.delayStatus}</p>
                </div>
              </div>

              {actionError && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded p-2.5">
                  {actionError}
                </p>
              )}

              {!isAuthorizedOfficer ? (
                <div className="space-y-4">
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-md space-y-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Current Status</span>
                      <span className="font-semibold text-slate-900">{selectedComplaint.status}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Responsible Officer</span>
                      <span className="font-medium text-slate-900 text-right">
                        {selectedComplaint.assignedOfficerName
                          ? `${selectedComplaint.assignedOfficerName} (${selectedComplaint.assignedOfficerDesignation})`
                          : 'Awaiting assignment'}
                      </span>
                    </div>
                    {selectedComplaint.fieldStaffName && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500">Field Crew</span>
                        <span className="font-medium text-slate-900">
                          {selectedComplaint.fieldStaffName}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Location</span>
                      <span className="font-medium text-slate-900 text-right">
                        {selectedComplaint.ward}, {selectedComplaint.municipality},{' '}
                        {selectedComplaint.district}
                      </span>
                    </div>
                    <div className="pt-2 border-t border-slate-200">
                      <p className="text-slate-500 mb-1">Latest Official Update</p>
                      <p className="text-slate-800 leading-relaxed">
                        {selectedComplaint.latestUpdate}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectComplaint(selectedComplaint.complaintId)}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#0B2A4A] rounded-md hover:bg-[#133B66] transition-colors"
                  >
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>View Complete Timeline &amp; Evidence</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-5">
                  {/* Cross-Jurisdiction Write-Lock Notice */}
                  {selectedPerms && !selectedPerms.canMutateStatus && (
                    <div
                      role="status"
                      className="p-3.5 bg-amber-50 border border-amber-300 rounded-md text-xs text-amber-950 space-y-1"
                    >
                      <p className="font-semibold flex items-center gap-1.5 text-amber-900">
                        <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Other Jurisdiction — View &amp; Escalate Only</span>
                      </p>
                      <p className="leading-relaxed">{selectedPerms.restrictionReason}</p>
                    </div>
                  )}

                  {/* Quick Workflow Stage Buttons (Same Jurisdiction or Admin Only) */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-2">
                      {selectedComplaint.status === 'Submitted' && (
                        <button
                          type="button"
                          disabled={!selectedPerms?.canMutateStatus}
                          onClick={() => acceptComplaint(selectedComplaint.complaintId)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          Accept Complaint
                        </button>
                      )}
                      {selectedComplaint.status !== 'In Progress' &&
                        selectedComplaint.status !== 'Resolved' &&
                        selectedComplaint.status !== 'Closed' && (
                          <button
                            type="button"
                            disabled={!selectedPerms?.canMutateStatus}
                            onClick={() =>
                              updateComplaintStatus(
                                selectedComplaint.complaintId,
                                'In Progress',
                                actionNote.trim() ||
                                  'Field team mobilized and active remediation started.'
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-45 disabled:cursor-not-allowed"
                          >
                            <Play className="w-3.5 h-3.5" aria-hidden="true" />
                            Start Work (Recalculate ETR)
                          </button>
                        )}
                      {selectedComplaint.status !== 'Resolved' &&
                        selectedComplaint.status !== 'Closed' && (
                          <button
                            type="button"
                            disabled={!selectedPerms?.canMutateStatus}
                            onClick={() =>
                              updateComplaintStatus(
                                selectedComplaint.complaintId,
                                'Resolved',
                                actionNote.trim() ||
                                  'Remediation completed and site verification photo uploaded.'
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-45 disabled:cursor-not-allowed"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            Mark Resolved
                          </button>
                        )}
                    </div>
                  </div>

                  {/* Assign Officer & Field Staff (Same Jurisdiction Only) */}
                  <form
                    onSubmit={handleAssignSubmit}
                    className={`pt-4 border-t border-slate-200 space-y-2.5 ${
                      !selectedPerms?.canMutateStatus ? 'opacity-55' : ''
                    }`}
                  >
                    <h3 className="text-xs font-semibold text-slate-900 flex items-center justify-between">
                      <span>Assign Responsible Officer &amp; Field Staff</span>
                      {!selectedPerms?.canMutateStatus && (
                        <span className="font-mono text-[11px] text-slate-500">Same Jurisdiction Only</span>
                      )}
                    </h3>
                    <div className="grid grid-cols-1 gap-2">
                      <label htmlFor="assign-officer-sel" className="sr-only">
                        Select Officer
                      </label>
                      <select
                        id="assign-officer-sel"
                        disabled={!selectedPerms?.canMutateStatus}
                        value={assignOfficerId}
                        onChange={(e) => setAssignOfficerId(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md disabled:bg-slate-100 disabled:cursor-not-allowed"
                      >
                        {officers
                          .filter((o) => o.active)
                          .map((o) => (
                            <option key={o.officerId} value={o.officerId}>
                              {o.fullName} — {o.designation} ({o.department})
                            </option>
                          ))}
                      </select>
                      <label htmlFor="field-staff-input" className="sr-only">
                        Field Staff Member Name
                      </label>
                      <input
                        id="field-staff-input"
                        type="text"
                        disabled={!selectedPerms?.canMutateStatus}
                        value={fieldStaffInput}
                        onChange={(e) => setFieldStaffInput(e.target.value)}
                        placeholder="Field staff name (e.g., K. Prakash — Technician)"
                        className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md disabled:bg-slate-100 disabled:cursor-not-allowed"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={!selectedPerms?.canMutateStatus}
                      className="px-3.5 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 border border-slate-300 rounded-md hover:bg-slate-200 disabled:cursor-not-allowed"
                    >
                      Save Assignment &amp; Recalculate ETR
                    </button>
                  </form>

                  {/* Field Inspection Additional Scope & Place On Hold (Same Jurisdiction Only) */}
                  <div
                    className={`pt-4 border-t border-slate-200 space-y-3 ${
                      !selectedPerms?.canMutateStatus ? 'opacity-55' : ''
                    }`}
                  >
                    <h3 className="text-xs font-semibold text-slate-900 flex items-center justify-between">
                      <span>Inspection Scope / Place On Hold (Dynamic ETR Update)</span>
                      {!selectedPerms?.canMutateStatus && (
                        <span className="font-mono text-[11px] text-slate-500">Same Jurisdiction Only</span>
                      )}
                    </h3>
                    <div className="flex items-center gap-2">
                      <label htmlFor="inspection-hours" className="text-xs text-slate-600 shrink-0">
                        Additional Work (hrs):
                      </label>
                      <input
                        id="inspection-hours"
                        type="number"
                        min={1}
                        max={120}
                        disabled={!selectedPerms?.canMutateStatus}
                        value={inspectionHours}
                        onChange={(e) => setInspectionHours(Number(e.target.value))}
                        className="w-20 px-2 py-1 text-xs font-mono border border-slate-300 rounded-md disabled:bg-slate-100 disabled:cursor-not-allowed"
                      />
                      <button
                        type="button"
                        disabled={!selectedPerms?.canMutateStatus}
                        onClick={handleLogInspection}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:cursor-not-allowed"
                      >
                        Log Inspection Scope
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <label htmlFor="hold-reason-input" className="sr-only">
                        Hold Dependency Reason
                      </label>
                      <input
                        id="hold-reason-input"
                        type="text"
                        disabled={!selectedPerms?.canMutateStatus}
                        value={holdReason}
                        onChange={(e) => setHoldReason(e.target.value)}
                        placeholder="Hold dependency (e.g., Awaiting utility clearance)"
                        className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-md disabled:bg-slate-100 disabled:cursor-not-allowed"
                      />
                      <button
                        type="button"
                        disabled={!selectedPerms?.canMutateStatus}
                        onClick={handlePlaceOnHold}
                        className="px-3 py-1.5 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-300 rounded-md hover:bg-amber-100 whitespace-nowrap disabled:cursor-not-allowed"
                      >
                        Place On Hold
                      </button>
                    </div>
                  </div>

                  {/* Manual Officer Escalation (Permitted for Same AND Other Jurisdictions) */}
                  <form
                    onSubmit={handleManualEscalate}
                    className="pt-4 border-t border-slate-200 space-y-2.5"
                  >
                    <h3 className="text-xs font-semibold text-slate-900">
                      {selectedPerms && !selectedPerms.canMutateStatus
                        ? 'Escalate Cross-Jurisdiction Complaint (Mandatory Reason)'
                        : 'Manual Escalation (Mandatory Reason)'}
                    </h3>
                    <div className="flex items-center gap-2">
                      <label htmlFor="manual-esc-level" className="text-xs text-slate-600">
                        Escalate to:
                      </label>
                      <select
                        id="manual-esc-level"
                        value={manualEscLevel}
                        onChange={(e) => setManualEscLevel(e.target.value as AdminLevel)}
                        className="px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-md"
                      >
                        <option value="municipal">Municipal / Mandal Officer</option>
                        <option value="district">District Officer</option>
                        <option value="state">State-Level Authority (Future)</option>
                      </select>
                    </div>
                    <label htmlFor="manual-esc-reason" className="sr-only">
                      Mandatory Escalation Reason
                    </label>
                    <textarea
                      id="manual-esc-reason"
                      rows={2}
                      value={manualEscReason}
                      onChange={(e) => setManualEscReason(e.target.value)}
                      placeholder={
                        selectedPerms && !selectedPerms.canMutateStatus
                          ? 'Enter reason to escalate this cross-district issue to the responsible district/municipal authority...'
                          : 'Enter mandatory reason for escalation...'
                      }
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-red-800 bg-red-50 border border-red-300 rounded-md hover:bg-red-100"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                      Escalate Complaint
                    </button>
                  </form>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
};
