import React, { useState } from 'react';
import { Check, Lock } from 'lucide-react';
import type { ComplaintCategory, Department, OfficerProfile, Severity, SystemConfig } from '../types/civic';
import { useCivicStore } from '../context/CivicStore';
import { formatCivicDate } from '../engines/etrEngine';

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
    auditLogs,
    updateSystemConfig,
    updateOfficerProfile,
  } = useCivicStore();

  const [draft, setDraft] = useState<SystemConfig>(config);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<
    'etr_sla' | 'resources' | 'escalation' | 'officers' | 'audit'
  >('etr_sla');

  const isAdmin = viewerRole === 'admin';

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
              Read-only mode — switch to Administrator role to save changes
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md w-fit">
          {[
            { id: 'etr_sla', label: 'ETR Baselines & SLA' },
            { id: 'resources', label: 'Workload & Resources' },
            { id: 'escalation', label: 'Escalation & Alerts' },
            { id: 'officers', label: 'Officer Roster' },
            { id: 'audit', label: `Audit Log (${auditLogs.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setActiveTab(t.id as typeof activeTab);
                setSavedNotice(null);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                activeTab === t.id
                  ? 'bg-white text-slate-900 shadow-xs'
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
              Rule-based initial baseline before workload, staff/equipment availability, and status
              adjustments. Clearly labelled illustrative demo values.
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
              className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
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
              className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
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
              className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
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
              Manage Officer Status & Designations (DEMO DATA)
            </h2>
          </div>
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
        </section>
      )}

      {/* TAB 5: Immutable Configuration Audit Log */}
      {activeTab === 'audit' && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              Governance Configuration Audit Log
            </h2>
            <p className="text-xs text-slate-500">
              Append-only trail of every administrator configuration, SLA, ETR, and officer change.
            </p>
          </div>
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
        </section>
      )}
    </div>
  );
};
