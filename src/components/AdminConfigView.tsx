import React, { useEffect, useState } from 'react';
import { Check, CheckSquare, Database, Download, Lock, ShieldCheck, Square } from 'lucide-react';
import type {
  ComplaintCategory,
  Department,
  OfficerProfile,
  ServerHealthStatus,
  Severity,
  SystemConfig,
} from '../types/civic';
import { useCivicStore } from '../context/CivicStore';
import { formatCivicDate } from '../engines/etrEngine';
import { FIREBASE_PROJECT_META } from '../lib/firebase';
import { formatAccountIdentifierForDisplay } from '../utils/phoneAuth';
import {
  buildAuditLogsCsv,
  downloadTextFile,
  FIRESTORE_SCHEMA_INVENTORY,
} from '../utils/exportAndSecurity';

const CATEGORIES: ComplaintCategory[] = ['Road', 'Water', 'Sanitation', 'Waste'];
const SEVERITIES: Severity[] = ['Low', 'Medium', 'High', 'Critical'];
const DEPARTMENTS: Department[] = [
  'Roads & Buildings',
  'Water Supply',
  'Sanitation',
  'Solid Waste Management',
];

export const AdminConfigView: React.FC = () => {
  const {
    viewerRole,
    config,
    officers,
    officerApplications,
    citizens,
    complaints,
    escalations,
    auditLogs,
    notifications,
    readinessChecklist,
    firebaseUser,
    verifiedRole,
    firestoreOnline,
    liveDataOnly,
    setLiveDataOnly,
    activeRealtimeStreams,
    updateSystemConfig,
    updateOfficerProfile,
    toggleReadinessChecklistItem,
  } = useCivicStore();

  const [draft, setDraft] = useState<SystemConfig>(config);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<
    'etr_sla' | 'resources' | 'escalation' | 'officers' | 'readiness' | 'audit'
  >('etr_sla');
  const [serverHealth, setServerHealth] = useState<ServerHealthStatus | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data) setServerHealth(data as ServerHealthStatus);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const isAdmin = viewerRole === 'admin';
  const verifiedChecklistCount = readinessChecklist.filter((c) => c.completed).length;
  const genuineComplaintCount = complaints.filter((c) => !c.isDemoData).length;
  const demoComplaintCount = complaints.filter((c) => c.isDemoData).length;

  const handleSaveBaselines = () => {
    updateSystemConfig(
      draft,
      'ETR Baselines & SLA Targets',
      'Updated category/severity illustrative ETR baselines and official SLA targets; open complaints recalculated.',
      `Road High ETR ${config.etrBaselinesDays.Road.High}d / SLA ${config.slaResolutionHours.Road.High}h`,
      `Road High ETR ${draft.etrBaselinesDays.Road.High}d / SLA ${draft.slaResolutionHours.Road.High}h`
    );
    setSavedNotice(
      'ETR baselines and SLA targets saved. Open complaints recalculated and recorded in Audit Log.'
    );
  };

  const handleSaveResources = () => {
    updateSystemConfig(
      draft,
      'Department Resources & Workload',
      'Updated department staff/equipment availability and workload adjustment multipliers; open complaints recalculated.',
      `Roads Staff ${config.departmentResources['Roads & Buildings'].staffAvailabilityPct}%`,
      `Roads Staff ${draft.departmentResources['Roads & Buildings'].staffAvailabilityPct}%`
    );
    setSavedNotice(
      'Resource availability and workload parameters saved. All open complaint ETRs updated and logged.'
    );
  };

  const handleSaveEscalationRules = () => {
    updateSystemConfig(
      draft,
      'Escalation & Notification Policy',
      'Updated automated escalation triggers, acknowledgement targets, and notification preferences.',
      `Critical Immediate: ${config.escalationRules.criticalImmediateEscalate}, ETR>SLA Auto: ${config.escalationRules.autoEscalateWhenEtrExceedsSla}`,
      `Critical Immediate: ${draft.escalationRules.criticalImmediateEscalate}, ETR>SLA Auto: ${draft.escalationRules.autoEscalateWhenEtrExceedsSla}`
    );
    setSavedNotice('Escalation policy and notification settings saved to Audit Log.');
  };

  const handleToggleOfficerActive = (officer: OfficerProfile) => {
    updateOfficerProfile({ ...officer, active: !officer.active });
    setSavedNotice(
      `Officer ${officer.fullName} marked ${!officer.active ? 'Active' : 'Inactive'} and logged.`
    );
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
              Administrator Governance & Policy Configuration
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Configure illustrative ETR baselines, separate official SLA targets, department
              capacities, escalation rules, and officer assignments. Every change is recorded in the
              audit log.
            </p>
          </div>
          {!isAdmin && (
            <div className="inline-flex items-center gap-1.5 text-xs text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-md">
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              Read-only mode — sign in as an Administrator (L4) to save changes
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md w-full sm:w-fit overflow-x-auto">
          {[
            { id: 'etr_sla', label: 'ETR Baselines & SLA' },
            { id: 'resources', label: 'Workload & Resources' },
            { id: 'escalation', label: 'Escalation & Alerts' },
            { id: 'officers', label: 'Officer Roster' },
            {
              id: 'readiness',
              label: `Production & Database (${verifiedChecklistCount}/${readinessChecklist.length})`,
            },
            { id: 'audit', label: `Audit Log (${auditLogs.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setActiveTab(t.id as typeof activeTab);
                setSavedNotice(null);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap min-h-[36px] ${
                activeTab === t.id
                  ? 'bg-white text-[#0B2A4A] font-semibold shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {savedNotice && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-800 flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{savedNotice}</span>
          </div>
        )}
      </section>

      {/* TAB 1: ETR Baselines & Separate Official SLA Targets */}
      {activeTab === 'etr_sla' && (
        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900">
              Illustrative ETR Baseline Durations (Days)
            </h2>
            <p className="text-xs text-slate-500">
              {liveDataOnly
                ? 'Admin-configured initial baseline durations before workload, staff/equipment availability, and status adjustments.'
                : 'Rule-based initial baseline before workload, staff/equipment availability, and status adjustments. Clearly labelled illustrative values.'}
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2 pr-4">Category</th>
                  {SEVERITIES.map((sev) => (
                    <th key={sev} className="py-2 px-3">
                      {sev} (days)
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {CATEGORIES.map((cat) => (
                  <tr key={cat}>
                    <td className="py-2.5 pr-4 font-medium text-slate-900">{cat}</td>
                    {SEVERITIES.map((sev) => (
                      <td key={sev} className="py-2.5 px-3">
                        <input
                          aria-label={`${cat} ${sev} ETR baseline days`}
                          type="number"
                          step="0.5"
                          min="0.5"
                          max="30"
                          disabled={!isAdmin}
                          value={draft.etrBaselinesDays[cat][sev]}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              etrBaselinesDays: {
                                ...prev.etrBaselinesDays,
                                [cat]: {
                                  ...prev.etrBaselinesDays[cat],
                                  [sev]: Math.max(0.5, Number(e.target.value)),
                                },
                              },
                            }))
                          }
                          className="w-20 px-2 py-1 text-xs font-mono border border-slate-300 rounded disabled:bg-slate-50"
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="pt-5 border-t border-slate-200 space-y-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Official SLA Resolution Deadlines (Hours) — Separate from ETR
              </h2>
              <p className="text-xs text-slate-500">
                Configured service commitments used to evaluate SLA breaches and delay warnings.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="py-2 pr-4">Category</th>
                    {SEVERITIES.map((sev) => (
                      <th key={sev} className="py-2 px-3">
                        {sev} SLA (hrs)
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {CATEGORIES.map((cat) => (
                    <tr key={cat}>
                      <td className="py-2.5 pr-4 font-medium text-slate-900">{cat}</td>
                      {SEVERITIES.map((sev) => (
                        <td key={sev} className="py-2.5 px-3">
                          <input
                            aria-label={`${cat} ${sev} SLA resolution hours`}
                            type="number"
                            min="4"
                            max="720"
                            disabled={!isAdmin}
                            value={draft.slaResolutionHours[cat][sev]}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                slaResolutionHours: {
                                  ...prev.slaResolutionHours,
                                  [cat]: {
                                    ...prev.slaResolutionHours[cat],
                                    [sev]: Math.max(4, Number(e.target.value)),
                                  },
                                },
                              }))
                            }
                            className="w-20 px-2 py-1 text-xs font-mono border border-slate-300 rounded disabled:bg-slate-50"
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 flex justify-end">
            <button
              type="button"
              disabled={!isAdmin}
              onClick={handleSaveBaselines}
              className="px-4 py-2 text-sm font-medium text-white bg-[#0B2A4A] rounded-md hover:bg-[#133B66] disabled:opacity-50"
            >
              Save ETR Baselines & SLA Targets
            </button>
          </div>
        </section>
      )}

      {/* TAB 2: Department Resources & Workload Rules */}
      {activeTab === 'resources' && (
        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Department Staff & Equipment Availability
            </h2>
            <p className="text-xs text-slate-500">
              Adjusting staff or equipment availability dynamically recalculates ETR across active
              complaints and preserves previous estimates in history.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2 pr-4">Department</th>
                  <th className="py-2 px-3">Staff Availability (%)</th>
                  <th className="py-2 px-3">Equipment Availability (%)</th>
                  <th className="py-2 px-3">Normal Queue Capacity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {DEPARTMENTS.map((dept) => {
                  const res = draft.departmentResources[dept];
                  return (
                    <tr key={dept}>
                      <td className="py-3 pr-4 font-medium text-slate-900">{dept}</td>
                      <td className="py-3 px-3">
                        <input
                          aria-label={`${dept} staff availability percentage`}
                          type="number"
                          min="25"
                          max="100"
                          disabled={!isAdmin}
                          value={res.staffAvailabilityPct}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              departmentResources: {
                                ...prev.departmentResources,
                                [dept]: {
                                  ...prev.departmentResources[dept],
                                  staffAvailabilityPct: Math.min(
                                    100,
                                    Math.max(25, Number(e.target.value))
                                  ),
                                },
                              },
                            }))
                          }
                          className="w-20 px-2 py-1 text-xs font-mono border border-slate-300 rounded disabled:bg-slate-50"
                        />
                      </td>
                      <td className="py-3 px-3">
                        <input
                          aria-label={`${dept} equipment availability percentage`}
                          type="number"
                          min="25"
                          max="100"
                          disabled={!isAdmin}
                          value={res.equipmentAvailabilityPct}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              departmentResources: {
                                ...prev.departmentResources,
                                [dept]: {
                                  ...prev.departmentResources[dept],
                                  equipmentAvailabilityPct: Math.min(
                                    100,
                                    Math.max(25, Number(e.target.value))
                                  ),
                                },
                              },
                            }))
                          }
                          className="w-20 px-2 py-1 text-xs font-mono border border-slate-300 rounded disabled:bg-slate-50"
                        />
                      </td>
                      <td className="py-3 px-3">
                        <input
                          aria-label={`${dept} normal queue capacity`}
                          type="number"
                          min="1"
                          max="50"
                          disabled={!isAdmin}
                          value={res.normalQueueCapacity}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              departmentResources: {
                                ...prev.departmentResources,
                                [dept]: {
                                  ...prev.departmentResources[dept],
                                  normalQueueCapacity: Math.max(1, Number(e.target.value)),
                                },
                              },
                            }))
                          }
                          className="w-20 px-2 py-1 text-xs font-mono border border-slate-300 rounded disabled:bg-slate-50"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="pt-4 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <label htmlFor="workload-extra-pct" className="block font-medium text-slate-700 mb-1">
                Workload Surge Penalty (% per extra item)
              </label>
              <input
                id="workload-extra-pct"
                type="number"
                min="2"
                max="30"
                disabled={!isAdmin}
                value={draft.workloadAdjustmentFactor.perExtraQueueItemPct}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    workloadAdjustmentFactor: {
                      ...prev.workloadAdjustmentFactor,
                      perExtraQueueItemPct: Number(e.target.value),
                    },
                  }))
                }
                className="w-28 px-2 py-1.5 font-mono border border-slate-300 rounded disabled:bg-slate-50"
              />
            </div>
            <div>
              <label htmlFor="onhold-hours" className="block font-medium text-slate-700 mb-1">
                On-Hold Buffer (Hours)
              </label>
              <input
                id="onhold-hours"
                type="number"
                min="4"
                max="96"
                disabled={!isAdmin}
                value={draft.etrRecalculationRules.onHoldAdditionalHours}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    etrRecalculationRules: {
                      ...prev.etrRecalculationRules,
                      onHoldAdditionalHours: Number(e.target.value),
                    },
                  }))
                }
                className="w-28 px-2 py-1.5 font-mono border border-slate-300 rounded disabled:bg-slate-50"
              />
            </div>
            <div>
              <label htmlFor="min-genuine-history" className="block font-medium text-slate-700 mb-1">
                Min Genuine Records for Data-Supported ETR
              </label>
              <input
                id="min-genuine-history"
                type="number"
                min="3"
                max="50"
                disabled={!isAdmin}
                value={draft.etrRecalculationRules.minGenuineHistoryCount}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    etrRecalculationRules: {
                      ...prev.etrRecalculationRules,
                      minGenuineHistoryCount: Number(e.target.value),
                    },
                  }))
                }
                className="w-28 px-2 py-1.5 font-mono border border-slate-300 rounded disabled:bg-slate-50"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 flex justify-end">
            <button
              type="button"
              disabled={!isAdmin}
              onClick={handleSaveResources}
              className="px-4 py-2 text-sm font-medium text-white bg-[#0B2A4A] rounded-md hover:bg-[#133B66] disabled:opacity-50"
            >
              Save Resources & Recalculate Open ETRs
            </button>
          </div>
        </section>
      )}

      {/* TAB 3: Escalation Policy & Notifications */}
      {activeTab === 'escalation' && (
        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <h2 className="text-base font-semibold text-slate-900">
            Automated Escalation Rules & Notification Preferences
          </h2>

          <div className="space-y-3 text-sm text-slate-800">
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                disabled={!isAdmin}
                checked={draft.escalationRules.criticalImmediateEscalate}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    escalationRules: {
                      ...prev.escalationRules,
                      criticalImmediateEscalate: e.target.checked,
                    },
                  }))
                }
              />
              Immediate escalation for Critical complaints without awaiting SLA expiry
            </label>

            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                disabled={!isAdmin}
                checked={draft.escalationRules.highEscalateOnResponseBreach}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    escalationRules: {
                      ...prev.escalationRules,
                      highEscalateOnResponseBreach: e.target.checked,
                    },
                  }))
                }
              />
              Escalate High-priority complaints when response acknowledgement target is breached
            </label>

            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                disabled={!isAdmin}
                checked={draft.escalationRules.autoEscalateWhenEtrExceedsSla}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    escalationRules: {
                      ...prev.escalationRules,
                      autoEscalateWhenEtrExceedsSla: e.target.checked,
                    },
                  }))
                }
              />
              Trigger proactive escalation when dynamic ETR exceeds official SLA resolution deadline
            </label>

            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                disabled={!isAdmin}
                checked={draft.notifications.notifyReceivingOfficerOnEscalation}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    notifications: {
                      ...prev.notifications,
                      notifyReceivingOfficerOnEscalation: e.target.checked,
                    },
                  }))
                }
              />
              Send in-app notification to receiving senior officer on every escalation
            </label>

            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                disabled={!isAdmin}
                checked={draft.notifications.notifyCitizenOnEtrChange}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    notifications: {
                      ...prev.notifications,
                      notifyCitizenOnEtrChange: e.target.checked,
                    },
                  }))
                }
              />
              Notify citizen when status or ETR is updated
            </label>
          </div>

          <div className="pt-4 border-t border-slate-200 flex justify-end">
            <button
              type="button"
              disabled={!isAdmin}
              onClick={handleSaveEscalationRules}
              className="px-4 py-2 text-sm font-medium text-white bg-[#0B2A4A] rounded-md hover:bg-[#133B66] disabled:opacity-50"
            >
              Save Escalation & Notification Rules
            </button>
          </div>
        </section>
      )}

      {/* TAB 4: Officer Assignments & Status */}
      {activeTab === 'officers' && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              {liveDataOnly
                ? 'Manage Verified Officer Status & Designations'
                : 'Manage Officer Status & Designations'}
            </h2>
          </div>
          {officers.length === 0 ? (
            <div className="px-6 py-8 text-center space-y-1">
              <p className="text-sm font-medium text-slate-800">
                No verified live officers yet.
              </p>
              <p className="text-xs text-slate-500">
                All demo officers are turned off in Real-Time Data mode. Approve officer
                registrations in Directory → Officer Verifications to populate this roster.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-200">
              {officers.map((off) => (
                <li
                  key={off.officerId}
                  className="px-6 py-4 flex flex-wrap items-center justify-between gap-4"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {off.fullName} — {off.designation}
                    </p>
                    <p className="text-xs text-slate-600">
                      <span className="font-mono">{off.employeeId}</span> · {off.department} · Level:{' '}
                      {off.adminLevel} · {off.municipality}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!isAdmin}
                    onClick={() => handleToggleOfficerActive(off)}
                    className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50"
                  >
                    {off.active ? 'Set Inactive' : 'Set Active'}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* TAB 5: Production Readiness Checklists & Database Governance */}
      {activeTab === 'readiness' && (
        <div className="space-y-6">
          {/* Live Runtime Infrastructure & Security Posture */}
          <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Live Production Infrastructure & Security Verification
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Verified directly against the provisioned Firestore database, Firebase Auth
                  session, and server API hardening rules.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const report = {
                    portal: 'CivicPulse',
                    exportedAt: new Date().toISOString(),
                    firebase: {
                      projectId: FIREBASE_PROJECT_META.projectId,
                      databaseId: FIREBASE_PROJECT_META.databaseId,
                      reachable: firestoreOnline,
                    },
                    authentication: {
                      signedIn: Boolean(firebaseUser),
                      verifiedRole: verifiedRole ?? 'unauthenticated',
                    },
                    serverHealth,
                    recordCounts: {
                      genuineComplaints: genuineComplaintCount,
                      demoComplaints: demoComplaintCount,
                      escalations: escalations.length,
                      officers: officers.length,
                      citizens: citizens.length,
                      auditLogs: auditLogs.length,
                    },
                    readinessChecklist,
                  };
                  downloadTextFile(
                    `civicpulse-readiness-report-${new Date().toISOString().slice(0, 10)}.json`,
                    JSON.stringify(report, null, 2),
                    'application/json'
                  );
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Export Readiness Report (JSON)
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-slate-200 text-xs">
              <div className="space-y-1">
                <p className="text-slate-500 flex items-center gap-1.5">
                  <Database className="w-3.5 h-3.5 text-[#0B2A4A]" aria-hidden="true" />
                  Firestore Database
                </p>
                <p className="text-sm font-semibold text-slate-900">
                  {firestoreOnline ? 'Connected & Rules Deployed' : 'Offline Fallback'}
                </p>
                <p className="font-mono text-[11px] text-slate-500 truncate">
                  {FIREBASE_PROJECT_META.projectId}
                </p>
              </div>

              <div className="space-y-1">
                <p className="text-slate-500 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#0B2A4A]" aria-hidden="true" />
                  Authentication & RBAC
                </p>
                <p className="text-sm font-semibold text-slate-900">
                  {firebaseUser
                    ? `Verified (${verifiedRole ?? 'citizen'})`
                    : liveDataOnly
                      ? 'Sign In Required (Live Mode)'
                      : 'Google Auth Ready (Demo Mode)'}
                </p>
                <p className="font-mono text-[11px] text-slate-500 truncate">
                  {firebaseUser?.email
                    ? formatAccountIdentifierForDisplay(firebaseUser.email)
                    : 'Sign in via Header > Account'}
                </p>
              </div>

              <div className="space-y-1">
                <p className="text-slate-500">Backend API Security</p>
                <p className="text-sm font-semibold text-slate-900">
                  {serverHealth?.securityHeadersEnabled
                    ? `Headers + ${serverHealth.rateLimitPerMinute}/min Limit`
                    : 'Checking /api/health'}
                </p>
                <p className="text-[11px] text-slate-500">
                  Triage Key: {serverHealth?.aiConfigured ? 'Configured on server' : 'Optional secret'}
                </p>
              </div>

              <div className="space-y-1">
                <p className="text-slate-500">
                  {liveDataOnly ? 'Real-Time Data Mode' : 'Genuine vs Demo Isolation'}
                </p>
                <p className="text-sm font-semibold text-slate-900 tabular-nums">
                  {liveDataOnly
                    ? `${genuineComplaintCount} Live · All Demo Off`
                    : `${genuineComplaintCount} Genuine · ${demoComplaintCount} Demo`}
                </p>
                <p className="text-[11px] text-slate-500">
                  {liveDataOnly
                    ? 'Demo citizens, officers, alerts & sandbox disabled'
                    : 'Demo records excluded from ETR history'}
                </p>
              </div>
            </div>

            {/* Real-Time Data Publishing Control */}
            <div className="mt-4 pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-slate-900">
                  Real-Time Firestore Publishing Mode
                </p>
                <p className="text-xs text-slate-600">
                  {firebaseUser
                    ? `Active live Firestore listeners (${activeRealtimeStreams.length}): ${activeRealtimeStreams.join(', ')}.`
                    : 'Sign in with Google or registered credentials to activate real-time multi-device Firestore sync.'}
                </p>
              </div>
              <label className="inline-flex items-center gap-2.5 text-xs font-medium text-slate-800 cursor-pointer">
                <input
                  id="live-data-only-toggle"
                  type="checkbox"
                  checked={liveDataOnly}
                  onChange={(e) => {
                    setLiveDataOnly(e.target.checked);
                    setSavedNotice(
                      e.target.checked
                        ? 'Real-Time Data Only enabled: all demo citizens, officers, complaints, escalations, alerts, audit logs, and login sandbox are now OFF.'
                        : 'Demo Sandbox + Live Mode restored: seeded demo examples are visible alongside live records.'
                    );
                  }}
                  className="rounded border-slate-300 text-[#0B2A4A] focus:ring-blue-600"
                />
                <span>Live Real-Time Data Only (Turn All Demo Off)</span>
              </label>
            </div>
          </section>

          {/* Interactive Auditable Production Launch Checklist */}
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Production Deployment & Governance Checklist
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Every verification toggle is recorded in the immutable Audit Log and persisted to
                  system configuration.
                </p>
              </div>
              <p className="text-sm font-mono font-semibold text-[#0B2A4A] tabular-nums">
                {verifiedChecklistCount} / {readinessChecklist.length} Verified
              </p>
            </div>

            <ul className="divide-y divide-slate-200">
              {readinessChecklist.map((item) => (
                <li key={item.id} className="px-6 py-4 flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0">
                    <button
                      type="button"
                      disabled={!isAdmin}
                      onClick={() => {
                        toggleReadinessChecklistItem(item.id);
                        setSavedNotice(
                          `Checklist item "${item.title}" marked ${
                            !item.completed ? 'Verified' : 'Pending'
                          } and logged to Audit Trail.`
                        );
                      }}
                      aria-label={`${item.completed ? 'Uncheck' : 'Verify'} ${item.title}`}
                      className="mt-0.5 text-[#0B2A4A] disabled:opacity-50 shrink-0 min-h-[28px] min-w-[28px] flex items-center justify-center"
                    >
                      {item.completed ? (
                        <CheckSquare className="w-5 h-5 text-emerald-700" aria-hidden="true" />
                      ) : (
                        <Square className="w-5 h-5 text-slate-400" aria-hidden="true" />
                      )}
                    </button>
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-xs text-slate-500">{item.category}</p>
                      <p
                        className={`text-sm font-medium ${
                          item.completed ? 'text-slate-900' : 'text-slate-800'
                        }`}
                      >
                        {item.title}
                      </p>
                      <p className="text-xs text-slate-600">{item.detail}</p>
                      {item.completed && item.verifiedBy && (
                        <p className="text-[11px] font-mono text-emerald-700 pt-0.5">
                          Verified by {item.verifiedBy}
                          {item.verifiedAt ? ` on ${formatCivicDate(item.verifiedAt, true)}` : ''}
                        </p>
                      )}
                    </div>
                  </div>
                  <span
                    className={`text-xs font-medium shrink-0 ${
                      item.completed ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {item.completed ? 'Verified' : 'Pending'}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {/* 10-Collection Firestore Database Schema & RBAC Inventory */}
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">
                Firestore Database Collections & Security Rules Inventory ({FIRESTORE_SCHEMA_INVENTORY.length} Collections)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Database ID:{' '}
                <span className="font-mono text-slate-700">{FIREBASE_PROJECT_META.databaseId}</span>{' '}
                · Split-collection PII isolation and default-deny rules enforced.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                    <th className="py-2.5 px-6 font-medium">Collection Path</th>
                    <th className="py-2.5 px-4 font-medium">Purpose</th>
                    <th className="py-2.5 px-4 font-medium">Firestore Rule Policy</th>
                    <th className="py-2.5 px-6 font-medium text-right">Records</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {FIRESTORE_SCHEMA_INVENTORY.map((col) => {
                    const count = col.path.startsWith('/citizens')
                      ? citizens.length
                      : col.path.startsWith('/officerApplications')
                        ? officerApplications.length
                        : col.path.startsWith('/officers')
                          ? officers.length
                          : col.path.startsWith('/complaints')
                            ? complaints.length
                            : col.path.startsWith('/escalations')
                              ? escalations.length
                              : col.path.startsWith('/auditLogs')
                                ? auditLogs.length
                                : col.path.startsWith('/notifications')
                                  ? notifications.length
                                  : 1;
                    return (
                      <tr key={col.path}>
                        <td className="py-3 px-6 font-mono font-medium text-[#0B2A4A] whitespace-nowrap">
                          {col.path}
                        </td>
                        <td className="py-3 px-4 text-slate-700">{col.purpose}</td>
                        <td className="py-3 px-4 text-slate-600">{col.accessPolicy}</td>
                        <td className="py-3 px-6 font-mono tabular-nums text-right text-slate-800">
                          {count}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 6: Immutable Configuration Audit Log */}
      {activeTab === 'audit' && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Governance Configuration Audit Log
              </h2>
              <p className="text-xs text-slate-500">
                Append-only trail of every administrator configuration, SLA, ETR, checklist, and
                officer change.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  `civicpulse-audit-log-${new Date().toISOString().slice(0, 10)}.csv`,
                  buildAuditLogsCsv(auditLogs),
                  'text/csv;charset=utf-8'
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export Audit CSV
            </button>
          </div>
          {auditLogs.length === 0 ? (
            <div className="px-6 py-8 text-center space-y-1">
              <p className="text-sm font-medium text-slate-800">No live audit log entries yet.</p>
              <p className="text-xs text-slate-500">
                Governance configuration changes and officer approvals will be recorded here automatically.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-200">
              {auditLogs.map((log) => (
                <li key={log.logId} className="px-6 py-4 space-y-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900">
                      {log.section} — <span className="font-mono text-xs text-slate-500">{log.logId}</span>
                    </p>
                    <time className="text-xs font-mono text-slate-500 tabular-nums">
                      {formatCivicDate(log.timestamp, true)}
                    </time>
                  </div>
                  <p className="text-sm text-slate-700">{log.summary}</p>
                  {(log.previousValue || log.newValue) && (
                    <p className="text-xs font-mono text-slate-600">
                      {log.previousValue} → {log.newValue}
                    </p>
                  )}
                  <p className="text-xs text-slate-500">
                    Recorded by {log.actorName} ({log.actorRole})
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
};
