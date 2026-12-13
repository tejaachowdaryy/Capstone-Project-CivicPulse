import React, { useEffect, useState } from 'react';
import { CheckCircle2, Lock, Network, ShieldCheck, XCircle } from 'lucide-react';
import type { OfficerProfile } from '../types/civic';
import { useCivicStore } from '../context/CivicStore';
import { getAdminLevelLabel } from '../engines/escalationEngine';
import {
  getRedactedCitizenContact,
  getRedactedOfficerContact,
  getRolePortalAccess,
} from '../engines/priorityAndSurgeEngine';
import { OfficerHierarchyView } from './OfficerHierarchyView';

interface Props {
  onOpenOfficerDesk?: (officer: OfficerProfile) => void;
}

export const IdentityDirectoryView: React.FC<Props> = ({ onOpenOfficerDesk }) => {
  const {
    viewerRole,
    activeCitizen,
    activeOfficer,
    citizens,
    officers,
    officerApplications,
    reviewOfficerApplication,
  } = useCivicStore();
  const [tab, setTab] = useState<'hierarchy' | 'officers' | 'citizens' | 'applications'>(
    'hierarchy'
  );

  const roleAccess = getRolePortalAccess(viewerRole);

  useEffect(() => {
    if (!roleAccess.canViewAdminDirectoryTabs && (tab === 'citizens' || tab === 'applications')) {
      setTab('hierarchy');
    }
  }, [roleAccess.canViewAdminDirectoryTabs, tab]);

  const pendingAppsCount = officerApplications.filter(
    (a) => a.status === 'Pending Verification'
  ).length;

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Officer Command Hierarchy &amp; Availability Directory
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            View available officers across Village / Ward (L1) → Municipal / Mandal (L2) →
            District (L3) → State (L4) and inspect the works under each officer.
          </p>
        </div>

        <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
            <button
              type="button"
              onClick={() => setTab('hierarchy')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                tab === 'hierarchy'
                  ? 'bg-white text-[#0B2A4A] font-semibold shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Network className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Officer Hierarchy</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('officers')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                tab === 'officers'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Officers Directory ({officers.length})
            </button>
            {roleAccess.canViewAdminDirectoryTabs && (
              <>
                <button
                  type="button"
                  onClick={() => setTab('citizens')}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    tab === 'citizens'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Registered Citizens ({citizens.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTab('applications')}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    tab === 'applications'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Officer Verifications ({pendingAppsCount} Pending)
                </button>
              </>
            )}
          </div>

          <div className="inline-flex items-center gap-1.5 text-xs text-slate-600">
            <ShieldCheck className="w-4 h-4 text-blue-700" aria-hidden="true" />
            <span>
              Viewing as: <strong className="text-slate-900">{roleAccess.roleDisplayLabel}</strong>
            </span>
          </div>
        </div>
      </section>

      {tab === 'hierarchy' && (
        <OfficerHierarchyView onOpenOfficerDesk={onOpenOfficerDesk} />
      )}

      {tab === 'officers' && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Officer & Employee ID</th>
                  <th className="py-3 px-4">Designation & Department</th>
                  <th className="py-3 px-4">PIN & Jurisdiction Level</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Private Contact (RBAC)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {officers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 px-6 text-center text-xs text-slate-500">
                      No verified live officers available yet. Administrators can approve officer
                      applications under Officer Verifications.
                    </td>
                  </tr>
                ) : (
                  officers.map((off) => {
                    const contact = getRedactedOfficerContact(
                      off,
                      viewerRole,
                      viewerRole === 'ward_officer' ? activeOfficer?.officerId ?? null : null
                    );
                    return (
                      <tr key={off.officerId} className="hover:bg-slate-50/70">
                        <td className="py-3.5 px-4 align-top">
                          <p className="font-semibold text-slate-900">{off.fullName}</p>
                          <p className="text-xs font-mono text-slate-500">
                            {off.employeeId} · {off.isDemoData ? 'DEMO DATA' : 'VERIFIED'}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 align-top">
                          <p className="font-medium text-slate-900">{off.designation}</p>
                          <p className="text-xs text-slate-600">{off.department}</p>
                        </td>
                        <td className="py-3.5 px-4 align-top text-xs text-slate-700">
                          <p className="font-medium">
                            {getAdminLevelLabel(off.adminLevel)}
                            {off.pincode ? (
                              <span className="ml-1.5 font-mono text-[#0B2A4A]">
                                · PIN {off.pincode}
                              </span>
                            ) : null}
                          </p>
                          <p className="text-slate-500">
                            {off.ward ? `${off.ward}, ` : ''}
                            {off.municipality}, {off.district}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 align-top text-xs">
                          <span
                            className={
                              off.active
                                ? 'text-emerald-700 font-semibold'
                                : 'text-slate-500 font-medium'
                            }
                          >
                            {off.active ? 'Available · Active' : 'Unavailable'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 align-top text-xs font-mono">
                          {contact.isRedacted ? (
                            <span className="inline-flex items-center gap-1.5 text-slate-500 font-sans">
                              <Lock className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                              {contact.email}
                            </span>
                          ) : (
                            <div className="space-y-0.5 text-slate-700">
                              <p>{contact.email}</p>
                              <p>{contact.mobile}</p>
                              <p className="text-slate-500">Office: {contact.officePhone}</p>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'citizens' && roleAccess.canViewAdminDirectoryTabs && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Citizen Name & ID</th>
                  <th className="py-3 px-4">PIN & Location</th>
                  <th className="py-3 px-4">Language & Registered</th>
                  <th className="py-3 px-4">Private Contact (Self & Admin Only)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {citizens.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 px-6 text-center text-xs text-slate-500">
                      No live registered citizens yet. Citizens who register or sign in will appear
                      here in real time.
                    </td>
                  </tr>
                ) : (
                  citizens.map((cit) => {
                    const contact = getRedactedCitizenContact(
                      cit,
                      viewerRole,
                      viewerRole === 'citizen' ? activeCitizen.citizenId : null
                    );
                    return (
                      <tr key={cit.citizenId} className="hover:bg-slate-50/70">
                        <td className="py-3.5 px-4 align-top">
                          <p className="font-semibold text-slate-900">{cit.fullName}</p>
                          <p className="text-xs font-mono text-slate-500">
                            {cit.citizenId} · {cit.isDemoData ? 'DEMO DATA' : 'REGISTERED'}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 align-top text-xs text-slate-700">
                          <p className="font-medium">
                            {cit.ward}, {cit.municipality}
                          </p>
                          <p className="text-slate-500">
                            {cit.district}
                            {cit.pincode ? (
                              <span className="ml-1.5 font-mono text-[#0B2A4A]">
                                · PIN {cit.pincode}
                              </span>
                            ) : null}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 align-top text-xs text-slate-700 tabular-nums">
                          <p>{cit.preferredLanguage === 'te' ? 'Telugu (తెలుగు)' : 'English'}</p>
                          <p className="text-slate-500">Registered {cit.registrationDate}</p>
                        </td>
                        <td className="py-3.5 px-4 align-top text-xs font-mono">
                          {contact.isRedacted ? (
                            <span className="inline-flex items-center gap-1.5 text-slate-500 font-sans">
                              <Lock className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                              {contact.email}
                            </span>
                          ) : (
                            <div className="space-y-0.5 text-slate-700">
                              <p>{contact.email}</p>
                              <p className="text-slate-500">{contact.mobile}</p>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'applications' && roleAccess.canViewAdminDirectoryTabs && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          {officerApplications.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm font-medium text-slate-900">
                No officer credential applications pending review.
              </p>
              <p className="text-xs text-slate-500">
                Government officers can submit credentials via the Account / Register Officer modal.
                Once submitted, Administrators can verify and activate them into the Official Officers DB here.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Applicant & Employee ID</th>
                    <th className="py-3 px-4">Designation & Department</th>
                    <th className="py-3 px-4">Jurisdiction & PIN</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Admin Verification</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {officerApplications.map((app) => (
                    <tr key={app.applicationId} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-4 align-top">
                        <p className="font-semibold text-slate-900">{app.fullName}</p>
                        <p className="text-xs font-mono text-slate-500">
                          {app.employeeId} · {app.applicationId}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 align-top text-xs">
                        <p className="font-medium text-slate-900">{app.designation}</p>
                        <p className="text-slate-600">{app.department}</p>
                      </td>
                      <td className="py-3.5 px-4 align-top text-xs text-slate-700">
                        <p className="font-medium">
                          {getAdminLevelLabel(app.adminLevel)} ·{' '}
                          <span className="font-mono text-[#0B2A4A]">PIN {app.pincode}</span>
                        </p>
                        <p className="text-slate-500">
                          {app.ward ? `${app.ward}, ` : ''}
                          {app.municipality}, {app.district}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 align-top text-xs">
                        <span
                          className={
                            app.status === 'Approved'
                              ? 'text-emerald-700 font-semibold'
                              : app.status === 'Rejected'
                                ? 'text-red-700 font-semibold'
                                : 'text-amber-700 font-semibold'
                          }
                        >
                          {app.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 align-top text-xs">
                        {app.status === 'Pending Verification' ? (
                          viewerRole === 'admin' ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => reviewOfficerApplication(app.applicationId, 'Approved')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded hover:bg-emerald-800"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                Approve & Activate
                              </button>
                              <button
                                type="button"
                                onClick={() => reviewOfficerApplication(app.applicationId, 'Rejected')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-300 rounded hover:bg-red-50"
                              >
                                <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span className="text-slate-500">Administrator role required</span>
                          )
                        ) : (
                          <span className="text-slate-500">
                            Reviewed by {app.reviewedByName || 'Administrator'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
