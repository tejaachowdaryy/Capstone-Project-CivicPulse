import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUp,
  Building2,
  ChevronRight,
  Lock,
  MapPin,
  Search,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import type { AdminLevel, Department, OfficerProfile } from '../types/civic';
import { useCivicStore } from '../context/CivicStore';
import {
  OFFICER_HIERARCHY_TIERS_TOP_DOWN,
  buildDistrictOfficerHierarchy,
  buildOfficerCommandChain,
  resolveImmediateSupervisor,
} from '../engines/officerHierarchyEngine';
import {
  describeOfficerJurisdiction,
  filterComplaintsByOfficerScope,
  getRedactedOfficerContact,
} from '../engines/priorityAndSurgeEngine';

interface Props {
  onOpenOfficerDesk?: (officer: OfficerProfile) => void;
}

const DEPARTMENTS: ('ALL' | Department)[] = [
  'ALL',
  'Water Supply',
  'Roads & Buildings',
  'Sanitation',
  'Solid Waste Management',
  'General Administration',
];

const TIER_CODE_LABEL: Record<AdminLevel, string> = {
  state: 'L4 · State / Admin',
  district: 'L3 · District',
  municipal: 'L2 · Municipal / Mandal',
  ward: 'L1 · Ward / Village',
};

export const OfficerHierarchyView: React.FC<Props> = ({ onOpenOfficerDesk }) => {
  const { officers, complaints, config, viewerRole, activeOfficer } = useCivicStore();

  const [districtFilter, setDistrictFilter] = useState<string>('ALL');
  const [departmentFilter, setDepartmentFilter] = useState<'ALL' | Department>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [inspectedOfficerId, setInspectedOfficerId] = useState<string>(
    activeOfficer?.officerId || officers[0]?.officerId || ''
  );

  const availableDistricts = useMemo(() => {
    const set = new Set<string>();
    for (const o of officers) {
      if (o.active && o.district) set.add(o.district);
    }
    return Array.from(set).sort();
  }, [officers]);

  const districtTrees = useMemo(() => {
    const baseTrees = buildDistrictOfficerHierarchy(officers, {
      districtFilter,
      departmentFilter,
    });

    const q = searchQuery.trim().toLowerCase();
    if (!q) return baseTrees;

    return baseTrees
      .map((tree) => {
        const matchesOfficer = (o: OfficerProfile) =>
          o.fullName.toLowerCase().includes(q) ||
          o.designation.toLowerCase().includes(q) ||
          o.department.toLowerCase().includes(q) ||
          (o.pincode ?? '').includes(q) ||
          (o.ward ?? '').toLowerCase().includes(q) ||
          o.municipality.toLowerCase().includes(q) ||
          o.district.toLowerCase().includes(q) ||
          o.employeeId.toLowerCase().includes(q);

        const matchingDistrictOfficers = tree.districtOfficers.filter(matchesOfficer);
        const matchingBranches = tree.municipalityBranches
          .map((branch) => {
            const branchMatches =
              branch.municipality.toLowerCase().includes(q) ||
              branch.pincodes.some((p) => p.includes(q));
            if (branchMatches) return branch;
            const muni = branch.municipalOfficers.filter(matchesOfficer);
            const ward = branch.wardOfficers.filter(matchesOfficer);
            if (muni.length === 0 && ward.length === 0) return null;
            return { ...branch, municipalOfficers: muni, wardOfficers: ward };
          })
          .filter((b): b is NonNullable<typeof b> => b !== null);

        if (matchingDistrictOfficers.length === 0 && matchingBranches.length === 0) {
          return null;
        }
        return {
          ...tree,
          districtOfficers: matchingDistrictOfficers.length > 0 ? matchingDistrictOfficers : tree.districtOfficers,
          municipalityBranches: matchingBranches,
        };
      })
      .filter((t): t is NonNullable<typeof t> => t !== null);
  }, [officers, districtFilter, departmentFilter, searchQuery]);

  const tierCounts = useMemo<Record<AdminLevel, number>>(
    () => ({
      state: 1,
      district: officers.filter((o) => o.active && o.adminLevel === 'district').length,
      municipal: officers.filter((o) => o.active && o.adminLevel === 'municipal').length,
      ward: officers.filter((o) => o.active && o.adminLevel === 'ward').length,
    }),
    [officers]
  );

  const inspectedOfficer = useMemo(
    () => officers.find((o) => o.officerId === inspectedOfficerId) ?? officers[0] ?? null,
    [officers, inspectedOfficerId]
  );

  const inspectedChain = useMemo(
    () => (inspectedOfficer ? buildOfficerCommandChain(inspectedOfficer, officers) : null),
    [inspectedOfficer, officers]
  );

  const openComplaintCountForOfficer = (off: OfficerProfile): number => {
    const scoped = filterComplaintsByOfficerScope(complaints, off, 'MY_JURISDICTION');
    return scoped.filter((c) => c.status !== 'Resolved' && c.status !== 'Closed').length;
  };

  return (
    <div className="space-y-6">
      {/* 1. Canonical 4-Tier Governance & Escalation Ladder */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 tracking-tight">
              4-Tier Officer Command &amp; Escalation Ladder
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Complaints enter at Level 1 by PIN code and department, then escalate automatically
              upward if SLA response, resolution, or dynamic ETR deadlines are breached.
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 text-xs font-mono text-[#0B2A4A]">
            <span>L1 Ward</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            <span>L2 Municipal</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            <span>L3 District</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            <span>L4 State</span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          {OFFICER_HIERARCHY_TIERS_TOP_DOWN.map((tier) => {
            const ackHours = config.escalationRules.ackTargetHoursByLevel[tier.level];
            const isTop = tier.level === 'state';
            return (
              <div
                key={tier.level}
                className={`p-4 rounded-md border flex flex-col justify-between gap-3 ${
                  isTop
                    ? 'bg-[#0B2A4A] text-white border-[#0B2A4A]'
                    : 'bg-slate-50 text-slate-900 border-slate-200'
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs font-mono">
                    <span className={isTop ? 'font-bold text-sky-200' : 'font-bold text-[#0B2A4A]'}>
                      TIER {tier.tierNumber} · {tier.code}
                    </span>
                    <span className={`tabular-nums ${isTop ? 'text-slate-200' : 'text-slate-600'}`}>
                      {tierCounts[tier.level]} active · {ackHours}h ack
                    </span>
                  </div>
                  <h3 className={`text-sm font-semibold ${isTop ? 'text-white' : 'text-slate-900'}`}>
                    {tier.title}
                  </h3>
                  <p className={`text-xs ${isTop ? 'text-slate-200' : 'text-slate-600'}`}>
                    {tier.jurisdictionScope}
                  </p>
                </div>

                <div
                  className={`pt-2.5 border-t text-xs space-y-1 ${
                    isTop ? 'border-white/15 text-slate-200' : 'border-slate-200 text-slate-600'
                  }`}
                >
                  <p>{tier.primaryMandate}</p>
                  <p
                    className={`font-medium flex items-center gap-1 ${
                      isTop ? 'text-sky-200' : 'text-slate-800'
                    }`}
                  >
                    <ArrowUp className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>Reports to: {tier.reportsToTitle}</span>
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. Filter Bar + Interactive Org Chart + Chain-of-Command Inspector */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="hierarchy-district-filter" className="sr-only">
              Filter by District
            </label>
            <select
              id="hierarchy-district-filter"
              value={districtFilter}
              onChange={(e) => setDistrictFilter(e.target.value)}
              className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0B2A4A]"
            >
              <option value="ALL">All Districts ({availableDistricts.length})</option>
              {availableDistricts.map((dist) => (
                <option key={dist} value={dist}>
                  {dist}
                </option>
              ))}
            </select>

            <label htmlFor="hierarchy-dept-filter" className="sr-only">
              Filter by Department
            </label>
            <select
              id="hierarchy-dept-filter"
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value as 'ALL' | Department)}
              className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0B2A4A]"
            >
              {DEPARTMENTS.map((dept) => (
                <option key={dept} value={dept}>
                  {dept === 'ALL' ? 'All Departments' : dept}
                </option>
              ))}
            </select>
          </div>

          <div className="relative w-full sm:w-72">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search officer, PIN code, ward..."
              aria-label="Search officers by name, PIN code, or ward"
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0B2A4A] focus:bg-white"
            />
          </div>
        </div>
      </section>

      {/* Main Split: Top-Down District Org Trees (Left 8 cols) + Selected Officer Chain Inspector (Right 4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 space-y-6">
          {districtTrees.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-900">
                No officers matched the selected district, department, or search query.
              </p>
              <button
                type="button"
                onClick={() => {
                  setDistrictFilter('ALL');
                  setDepartmentFilter('ALL');
                  setSearchQuery('');
                }}
                className="px-3 py-1.5 text-xs font-semibold text-[#0B2A4A] border border-slate-300 rounded-md hover:bg-slate-50"
              >
                Reset Hierarchy Filters
              </button>
            </div>
          ) : (
            districtTrees.map((tree) => (
              <article
                key={tree.district}
                className="bg-white border border-slate-200 rounded-lg overflow-hidden"
              >
                {/* District Command Banner */}
                <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Building2 className="w-4 h-4 text-[#0B2A4A] shrink-0" aria-hidden="true" />
                    <div>
                      <h3 className="text-base font-bold text-slate-900">{tree.district}</h3>
                      <p className="text-xs text-slate-600 tabular-nums">
                        {tree.districtOfficers.length} District Head ·{' '}
                        {tree.municipalityBranches.length} Municipalities / Mandals ·{' '}
                        {tree.totalOfficers} Active Officers
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-mono text-slate-500">
                    Escalates up to L4 State Oversight
                  </span>
                </div>

                <div className="p-5 space-y-5">
                  {/* TIER 3: District Grievance Officer(s) */}
                  <div className="space-y-2">
                    <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500">
                      Tier 3 · District Authority (Collectorate)
                    </p>
                    {tree.districtOfficers.length === 0 ? (
                      <p className="text-xs text-slate-500 p-3 bg-slate-50 border border-dashed border-slate-300 rounded-md">
                        No active District Grievance Officer assigned yet — escalations route to L4
                        State Oversight.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 gap-3">
                        {tree.districtOfficers.map((distOff) => {
                          const isSelected = inspectedOfficer?.officerId === distOff.officerId;
                          const openCount = openComplaintCountForOfficer(distOff);
                          return (
                            <button
                              key={distOff.officerId}
                              type="button"
                              onClick={() => setInspectedOfficerId(distOff.officerId)}
                              className={`w-full text-left p-4 rounded-md border transition-colors flex flex-wrap items-center justify-between gap-3 ${
                                isSelected
                                  ? 'bg-[#0B2A4A] text-white border-[#0B2A4A]'
                                  : 'bg-slate-900 text-white border-slate-900 hover:bg-[#0B2A4A]'
                              }`}
                            >
                              <div className="space-y-0.5">
                                <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-sky-200">
                                  <span>L3 · DISTRICT HEAD</span>
                                  <span aria-hidden="true">·</span>
                                  <span>{distOff.employeeId}</span>
                                  {distOff.pincode && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span>PIN {distOff.pincode}</span>
                                    </>
                                  )}
                                </div>
                                <p className="text-sm font-bold text-white">
                                  {distOff.fullName} — {distOff.designation}
                                </p>
                                <p className="text-xs text-slate-300">
                                  {distOff.municipality}, {distOff.district} · Oversees all{' '}
                                  {tree.municipalityBranches.length} municipalities/mandals
                                </p>
                              </div>
                              <div className="text-right font-mono text-xs tabular-nums">
                                <p className="font-semibold text-white">{openCount} active cases</p>
                                <p className="text-sky-200">Inspect chain →</p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Connector Line */}
                  <div className="pl-5 border-l border-slate-300 space-y-5">
                    {/* TIER 2 & TIER 1: Municipalities / Mandals -> Ward / Village Officers */}
                    {tree.municipalityBranches.map((branch) => (
                      <div
                        key={branch.municipality}
                        className="border border-slate-200 rounded-md overflow-hidden"
                      >
                        {/* Municipality Header */}
                        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 font-semibold text-slate-900">
                            <MapPin className="w-3.5 h-3.5 text-[#0B2A4A]" aria-hidden="true" />
                            <span>{branch.municipality}</span>
                            {branch.pincodes.length > 0 && (
                              <span className="font-mono font-normal text-slate-500">
                                · PIN {branch.pincodes.join(', ')}
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-slate-500 tabular-nums">
                            {branch.municipalOfficers.length} L2 · {branch.wardOfficers.length} L1
                          </span>
                        </div>

                        <div className="p-4 space-y-4">
                          {/* Tier 2 Municipal / Mandal Officers */}
                          <div className="space-y-2">
                            <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500">
                              Tier 2 · Municipal / Mandal Authority
                            </p>
                            {branch.municipalOfficers.length === 0 ? (
                              <p className="text-xs text-slate-500 px-3 py-2 bg-slate-50 border border-dashed border-slate-200 rounded">
                                Directly supervised by District Grievance Officer (
                                {tree.districtOfficers[0]?.fullName ?? 'District Collectorate'}).
                              </p>
                            ) : (
                              <div className="grid grid-cols-1 gap-2">
                                {branch.municipalOfficers.map((muniOff) => {
                                  const isSelected =
                                    inspectedOfficer?.officerId === muniOff.officerId;
                                  const sup = resolveImmediateSupervisor(muniOff, officers);
                                  const openCount = openComplaintCountForOfficer(muniOff);
                                  return (
                                    <button
                                      key={muniOff.officerId}
                                      type="button"
                                      onClick={() => setInspectedOfficerId(muniOff.officerId)}
                                      className={`w-full text-left px-3.5 py-3 rounded-md border transition-colors flex flex-wrap items-center justify-between gap-2 ${
                                        isSelected
                                          ? 'bg-sky-50 border-[#0B2A4A] ring-1 ring-[#0B2A4A]'
                                          : 'bg-slate-50 border-slate-200 hover:border-slate-400'
                                      }`}
                                    >
                                      <div className="space-y-0.5">
                                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-[#0B2A4A]">
                                          <span className="font-semibold">L2 · MUNICIPAL/MANDAL</span>
                                          <span aria-hidden="true">·</span>
                                          <span className="text-slate-600">{muniOff.employeeId}</span>
                                          {muniOff.pincode && (
                                            <>
                                              <span aria-hidden="true">·</span>
                                              <span className="text-slate-600">
                                                PIN {muniOff.pincode}
                                              </span>
                                            </>
                                          )}
                                        </div>
                                        <p className="text-sm font-semibold text-slate-900">
                                          {muniOff.fullName} — {muniOff.designation}
                                        </p>
                                        <p className="text-xs text-slate-600">
                                          {muniOff.department}
                                          {sup ? ` · Reports to ${sup.fullName}` : ''}
                                        </p>
                                      </div>
                                      <div className="text-right font-mono text-xs tabular-nums text-slate-700">
                                        <p className="font-semibold">{openCount} active</p>
                                        <p className="text-[11px] text-[#0B2A4A]">Inspect →</p>
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>

                          {/* Tier 1 Ward / Village Officers */}
                          {branch.wardOfficers.length > 0 && (
                            <div className="pl-4 border-l border-slate-200 space-y-2">
                              <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500">
                                Tier 1 · Ward / Village Field Officers
                              </p>
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                                {branch.wardOfficers.map((wardOff) => {
                                  const isSelected =
                                    inspectedOfficer?.officerId === wardOff.officerId;
                                  const sup = resolveImmediateSupervisor(wardOff, officers);
                                  const openCount = openComplaintCountForOfficer(wardOff);
                                  return (
                                    <button
                                      key={wardOff.officerId}
                                      type="button"
                                      onClick={() => setInspectedOfficerId(wardOff.officerId)}
                                      className={`w-full text-left p-3 rounded-md border transition-colors space-y-1 ${
                                        isSelected
                                          ? 'bg-sky-50 border-[#0B2A4A] ring-1 ring-[#0B2A4A]'
                                          : 'bg-white border-slate-200 hover:border-slate-400'
                                      }`}
                                    >
                                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                                        <span className="font-semibold text-slate-700">
                                          L1 · {wardOff.pincode ? `PIN ${wardOff.pincode}` : 'WARD'}
                                        </span>
                                        <span className="text-slate-500 tabular-nums">
                                          {openCount} active
                                        </span>
                                      </div>
                                      <p className="text-sm font-semibold text-slate-900">
                                        {wardOff.fullName}
                                      </p>
                                      <p className="text-xs text-slate-600">
                                        {wardOff.designation} · {wardOff.department}
                                      </p>
                                      <p className="text-[11px] text-slate-500">
                                        {wardOff.ward || branch.municipality}
                                        {sup ? ` · Reports to ${sup.fullName}` : ''}
                                      </p>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </article>
            ))
          )}
        </div>

        {/* Right Sticky Chain-of-Command Inspector (4 cols) */}
        <aside className="xl:col-span-4 xl:sticky xl:top-20 bg-white border border-slate-200 rounded-lg overflow-hidden">
          {inspectedOfficer && inspectedChain ? (
            <>
              <div className="px-5 py-4 bg-[#0B2A4A] text-white space-y-1">
                <p className="text-[11px] font-mono uppercase tracking-wider text-sky-200">
                  Selected Officer Command Chain
                </p>
                <h3 className="text-base font-bold text-white">{inspectedOfficer.fullName}</h3>
                <p className="text-xs text-slate-200">
                  {inspectedOfficer.designation} · {inspectedOfficer.department}
                </p>
                <p className="text-[11px] font-mono text-sky-200">
                  {TIER_CODE_LABEL[inspectedOfficer.adminLevel]} · {inspectedOfficer.employeeId}
                </p>
              </div>

              <div className="p-5 space-y-5">
                {/* Jurisdiction & Queue Action */}
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-slate-900">Assigned Jurisdiction</p>
                  <p className="text-xs text-slate-600 flex items-start gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#0B2A4A] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{describeOfficerJurisdiction(inspectedOfficer)}</span>
                  </p>
                  {onOpenOfficerDesk && (
                    <button
                      type="button"
                      onClick={() => onOpenOfficerDesk(inspectedOfficer)}
                      className="w-full mt-2 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B2A4A] rounded-md hover:bg-[#133B66] transition-colors"
                    >
                      <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {viewerRole === 'citizen'
                          ? 'View Works Under This Officer'
                          : 'Open Officer Desk for This Jurisdiction'}
                      </span>
                      <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>

                {/* Escalation Path (L1 -> L4) */}
                <div className="pt-4 border-t border-slate-200 space-y-2.5">
                  <p className="text-xs font-semibold text-slate-900">
                    Escalation &amp; Reporting Path
                  </p>
                  <ol className="space-y-2">
                    {inspectedChain.escalationSteps.map((step) => {
                      const ackHours = config.escalationRules.ackTargetHoursByLevel[step.level];
                      return (
                        <li
                          key={step.level}
                          className={`p-2.5 rounded-md border text-xs flex items-start justify-between gap-2 ${
                            step.isCurrentOfficer
                              ? 'bg-sky-50 border-[#0B2A4A]'
                              : 'bg-slate-50 border-slate-200'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="font-mono text-[11px] font-semibold text-[#0B2A4A]">
                              {step.code} · {step.tierTitle}
                              {step.isCurrentOfficer ? ' (Current)' : ''}
                            </p>
                            <p className="text-slate-900 font-medium mt-0.5 truncate">
                              {step.officer
                                ? `${step.officer.fullName} (${step.officer.designation})`
                                : step.level === 'state'
                                  ? 'State Oversight & Portal Admin Desk'
                                  : step.level === 'ward'
                                    ? 'Field Ward / Village Officers'
                                    : 'Routes to next tier authority'}
                            </p>
                          </div>
                          <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                            {ackHours}h
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                </div>

                {/* Direct Reports */}
                <div className="pt-4 border-t border-slate-200 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-[#0B2A4A]" aria-hidden="true" />
                      <span>Direct Subordinates</span>
                    </p>
                    <span className="font-mono text-slate-500 tabular-nums">
                      {inspectedChain.directReports.length}
                    </span>
                  </div>
                  {inspectedChain.directReports.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Frontline field execution tier (no subordinate officer tiers beneath L1).
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-200 border border-slate-200 rounded-md">
                      {inspectedChain.directReports.map((sub) => (
                        <li key={sub.officerId}>
                          <button
                            type="button"
                            onClick={() => setInspectedOfficerId(sub.officerId)}
                            className="w-full text-left px-3 py-2 text-xs hover:bg-slate-50 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900 truncate">{sub.fullName}</p>
                              <p className="text-slate-500 truncate">
                                {sub.designation} · {sub.ward || sub.municipality}
                              </p>
                            </div>
                            <span className="font-mono text-[11px] text-slate-500 shrink-0">
                              {sub.pincode ? `PIN ${sub.pincode}` : sub.adminLevel.toUpperCase()}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* RBAC Contact Preview */}
                <div className="pt-4 border-t border-slate-200 space-y-1.5 text-xs">
                  <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#0B2A4A]" aria-hidden="true" />
                    <span>Official Contact (RBAC Protected)</span>
                  </p>
                  {(() => {
                    const contact = getRedactedOfficerContact(
                      inspectedOfficer,
                      viewerRole,
                      viewerRole === 'ward_officer' ? activeOfficer?.officerId ?? null : null
                    );
                    if (contact.isRedacted) {
                      return (
                        <p className="inline-flex items-center gap-1.5 text-slate-500">
                          <Lock className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                          <span>{contact.email}</span>
                        </p>
                      );
                    }
                    return (
                      <div className="font-mono text-slate-700 space-y-0.5">
                        <p>{contact.email}</p>
                        <p>{contact.mobile}</p>
                        <p className="text-slate-500">Office: {contact.officePhone}</p>
                      </div>
                    );
                  })()}
                </div>
              </div>
            </>
          ) : (
            <div className="p-6 text-xs text-slate-500">
              Select any officer from the hierarchy tree to inspect their reporting chain.
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
