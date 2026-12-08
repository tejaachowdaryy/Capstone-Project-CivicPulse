import React, { useMemo, useState } from 'react';
import { CheckCircle2, Eye } from 'lucide-react';
import { useCivicStore } from '../context/CivicStore';
import {
  computeEscalationDashboardMetrics,
  getAdminLevelLabel,
} from '../engines/escalationEngine';
import { formatCivicDate } from '../engines/etrEngine';

interface Props {
  onSelectComplaint: (complaintId: string) => void;
}

export const EscalationDashboardView: React.FC<Props> = ({ onSelectComplaint }) => {
  const { viewerRole, complaints, escalations, acknowledgeEscalation } = useCivicStore();

  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Pending' | 'Acknowledged'>('ALL');
  const [ackNotes, setAckNotes] = useState<Record<string, string>>({});

  const metrics = useMemo(
    () => computeEscalationDashboardMetrics(complaints, escalations),
    [complaints, escalations]
  );

  const filteredEscalations = useMemo(() => {
    if (statusFilter === 'ALL') return escalations;
    return escalations.filter((e) => e.status === statusFilter);
  }, [escalations, statusFilter]);

  const canAcknowledge =
    viewerRole === 'municipal_officer' ||
    viewerRole === 'district_officer' ||
    viewerRole === 'admin';

  const maxDeptCount = Math.max(1, ...metrics.byDepartment.map((d) => d.count));
  const maxLocCount = Math.max(1, ...metrics.byWardAndMunicipality.map((l) => l.count));

  return (
    <div className="space-y-6">
      {/* Page Heading & Escalation Hierarchy Overview */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
              Escalation Management Dashboard
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Multi-level oversight hierarchy: Ward / Village Officer → Municipal / Mandal Officer →
              District Officer → State-Level Authority (future integration).
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500">DEMO DATA METRICS</span>
        </div>

        {/* 6 Primary KPI Strip */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-6 pt-4 border-t border-slate-200">
          <div className="flex flex-col justify-between">
            <p className="text-xs text-slate-500">Total Escalated</p>
            <p className="text-2xl font-mono font-semibold text-slate-900 tabular-nums mt-1.5">
              {metrics.totalEscalatedComplaints}
            </p>
          </div>
          <div className="flex flex-col justify-between">
            <p className="text-xs text-slate-500">Pending Escalations</p>
            <p className="text-2xl font-mono font-semibold text-amber-700 tabular-nums mt-1.5">
              {metrics.pendingEscalations}
            </p>
          </div>
          <div className="flex flex-col justify-between">
            <p className="text-xs text-slate-500">Acknowledged</p>
            <p className="text-2xl font-mono font-semibold text-emerald-700 tabular-nums mt-1.5">
              {metrics.acknowledgedEscalations}
            </p>
          </div>
          <div className="flex flex-col justify-between">
            <p className="text-xs text-slate-500">Escalated & Unresolved</p>
            <p className="text-2xl font-mono font-semibold text-slate-900 tabular-nums mt-1.5">
              {metrics.escalatedUnresolvedComplaints}
            </p>
          </div>
          <div className="flex flex-col justify-between">
            <p className="text-xs text-slate-500">Avg. Ack. Time</p>
            <p className="text-2xl font-mono font-semibold text-blue-800 tabular-nums mt-1.5">
              {metrics.averageAckHours !== null ? `${metrics.averageAckHours}h` : '—'}
            </p>
          </div>
          <div className="flex flex-col justify-between">
            <p className="text-xs text-slate-500">Overdue for Action</p>
            <p className="text-2xl font-mono font-semibold text-red-700 tabular-nums mt-1.5">
              {metrics.overdueForActionCount}
            </p>
          </div>
        </div>
      </section>

      {/* Breakdown by Department & By Ward / Municipality */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Escalations by Department</h2>
          {metrics.byDepartment.length === 0 ? (
            <p className="text-sm text-slate-500">No escalations recorded.</p>
          ) : (
            <ul className="space-y-3">
              {metrics.byDepartment.map((item) => (
                <li key={item.department} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800">{item.department}</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {item.count}
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded overflow-hidden">
                    <div
                      className="h-full bg-blue-700 rounded"
                      style={{ width: `${Math.round((item.count / maxDeptCount) * 100)}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">
            Escalations by Ward & Municipality
          </h2>
          {metrics.byWardAndMunicipality.length === 0 ? (
            <p className="text-sm text-slate-500">No escalations recorded.</p>
          ) : (
            <ul className="space-y-3">
              {metrics.byWardAndMunicipality.map((item) => (
                <li key={item.location} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800">{item.location}</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {item.count}
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded overflow-hidden">
                    <div
                      className="h-full bg-slate-700 rounded"
                      style={{ width: `${Math.round((item.count / maxLocCount) * 100)}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Escalation Registry & Senior Officer Ownership */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Escalation Action Log</h2>
            <p className="text-xs text-slate-500">
              Senior officers (Municipal, District, Admin) can acknowledge and assume ownership.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(['ALL', 'Pending', 'Acknowledged'] as const).map((tab) => (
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
                {tab === 'ALL' ? `All (${escalations.length})` : tab}
              </button>
            ))}
          </div>
        </div>

        <ul className="divide-y divide-slate-200">
          {filteredEscalations.map((esc) => {
            const isOverdue =
              esc.status === 'Pending' && new Date(esc.ackDueAt).getTime() < Date.now();
            return (
              <li key={esc.escalationId} className="p-6 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-slate-900">
                        {esc.escalationId}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-blue-800">{esc.complaintId}</span>
                      <span aria-hidden="true">·</span>
                      <span>{esc.department}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {esc.ward}, {esc.municipality}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          esc.status === 'Pending'
                            ? isOverdue
                              ? 'text-red-700 font-semibold'
                              : 'text-amber-700 font-semibold'
                            : 'text-emerald-700 font-semibold'
                        }
                      >
                        {esc.status}
                        {isOverdue ? ' (Overdue for Action)' : ''}
                      </span>
                    </div>

                    <p className="text-sm font-semibold text-slate-900">
                      {getAdminLevelLabel(esc.fromLevel)} → {getAdminLevelLabel(esc.toLevel)}
                    </p>
                    <p className="text-sm text-slate-700">{esc.reason}</p>
                    <p className="text-xs text-slate-600">
                      Initiated by <strong>{esc.initiatedByName}</strong> ({esc.initiatedByRole}) on{' '}
                      <span className="font-mono tabular-nums">
                        {formatCivicDate(esc.createdAt, true)}
                      </span>{' '}
                      · Receiving Officer: <strong>{esc.receivingOfficerName}</strong> (
                      {esc.receivingOfficerDesignation})
                    </p>
                    <p className="text-xs text-slate-700">
                      Current Action: <span className="font-medium">{esc.currentAction}</span>
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectComplaint(esc.complaintId)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                  >
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                    Inspect Complaint
                  </button>
                </div>

                {esc.status === 'Pending' && (
                  <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-3">
                    {canAcknowledge ? (
                      <>
                        <label htmlFor={`ack-note-${esc.escalationId}`} className="sr-only">
                          Acknowledgement action note
                        </label>
                        <input
                          id={`ack-note-${esc.escalationId}`}
                          type="text"
                          value={ackNotes[esc.escalationId] ?? ''}
                          onChange={(e) =>
                            setAckNotes((prev) => ({
                              ...prev,
                              [esc.escalationId]: e.target.value,
                            }))
                          }
                          placeholder="Action note (e.g., Dispatched reserve crew and approved equipment transfer)"
                          className="flex-1 min-w-[240px] px-3 py-1.5 text-xs border border-slate-300 rounded-md"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            acknowledgeEscalation(
                              esc.escalationId,
                              ackNotes[esc.escalationId] ?? ''
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Acknowledge & Take Ownership
                        </button>
                      </>
                    ) : (
                      <p className="text-xs text-slate-500">
                        Switch to Municipal Officer, District Officer, or Administrator role to
                        acknowledge and take ownership of this escalation.
                      </p>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
};
