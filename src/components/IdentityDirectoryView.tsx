import React, { useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import { useCivicStore } from '../context/CivicStore';
import { getAdminLevelLabel } from '../engines/escalationEngine';
import {
  getRedactedCitizenContact,
  getRedactedOfficerContact,
} from '../engines/priorityAndSurgeEngine';

export const IdentityDirectoryView: React.FC = () => {
  const { viewerRole, activeCitizen, activeOfficer, citizens, officers } = useCivicStore();
  const [tab, setTab] = useState<'officers' | 'citizens'>('officers');

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
              Identity & Access-Controlled Directory
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Managed profiles for citizens and government officers. Personal contact details are
              protected by role-based visibility rules.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500">ALL SAMPLE PROFILES: DEMO DATA</span>
        </div>

        <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            <button
              type="button"
              onClick={() => setTab('officers')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                tab === 'officers'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Government Officers ({officers.length})
            </button>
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
          </div>

          <div className="inline-flex items-center gap-1.5 text-xs text-slate-600">
            <ShieldCheck className="w-4 h-4 text-blue-700" aria-hidden="true" />
            <span>
              Viewing as role: <strong className="text-slate-900">{viewerRole}</strong>
            </span>
          </div>
        </div>
      </section>

      {tab === 'officers' ? (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Officer & Employee ID</th>
                  <th className="py-3 px-4">Designation & Department</th>
                  <th className="py-3 px-4">Jurisdiction & Level</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Private Contact (RBAC)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {officers.map((off) => {
                  const contact = getRedactedOfficerContact(
                    off,
                    viewerRole,
                    viewerRole === 'ward_officer' ? activeOfficer.officerId : null
                  );
                  return (
                    <tr key={off.officerId} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-4 align-top">
                        <p className="font-semibold text-slate-900">{off.fullName}</p>
                        <p className="text-xs font-mono text-slate-500">
                          {off.employeeId} · DEMO DATA
                        </p>
                      </td>
                      <td className="py-3.5 px-4 align-top">
                        <p className="font-medium text-slate-900">{off.designation}</p>
                        <p className="text-xs text-slate-600">{off.department}</p>
                      </td>
                      <td className="py-3.5 px-4 align-top text-xs text-slate-700">
                        <p className="font-medium">{getAdminLevelLabel(off.adminLevel)}</p>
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
                          {off.active ? 'Active' : 'Inactive'}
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
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Citizen Name & ID</th>
                  <th className="py-3 px-4">Location</th>
                  <th className="py-3 px-4">Language & Registered</th>
                  <th className="py-3 px-4">Private Contact (Self & Admin Only)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {citizens.map((cit) => {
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
                          {cit.citizenId} · DEMO DATA
                        </p>
                      </td>
                      <td className="py-3.5 px-4 align-top text-xs text-slate-700">
                        <p className="font-medium">
                          {cit.ward}, {cit.municipality}
                        </p>
                        <p className="text-slate-500">{cit.district}</p>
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
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
