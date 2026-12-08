import type { AdminLevel, Department, OfficerProfile } from '../types/civic';

export interface HierarchyTierDefinition {
  tierNumber: 1 | 2 | 3 | 4;
  code: 'L1' | 'L2' | 'L3' | 'L4';
  level: AdminLevel;
  title: string;
  shortTitle: string;
  jurisdictionScope: string;
  primaryMandate: string;
  escalationRule: string;
  reportsToTitle: string;
}

/**
 * Canonical 4-tier CivicPulse government officer command & escalation hierarchy
 * ordered from Level 4 (top oversight) down to Level 1 (field execution).
 */
export const OFFICER_HIERARCHY_TIERS_TOP_DOWN: HierarchyTierDefinition[] = [
  {
    tierNumber: 4,
    code: 'L4',
    level: 'state',
    title: 'State Oversight & Portal Administration',
    shortTitle: 'State / Admin',
    jurisdictionScope: 'All Districts · Policy, SLA & Roster Governance',
    primaryMandate:
      'Configures SLA/ETR rules, verifies government officer credentials, and reviews district-level escalations.',
    escalationRule: 'Receives unresolved District-tier escalations and critical systemic surges.',
    reportsToTitle: 'State Public Grievance Secretariat',
  },
  {
    tierNumber: 3,
    code: 'L3',
    level: 'district',
    title: 'District Grievance Officer (Collectorate)',
    shortTitle: 'District Officer',
    jurisdictionScope: 'Entire District · All Municipalities, Mandals & Wards',
    primaryMandate:
      'Inter-municipal resource allocation, surge response, and accountability over municipal/mandal officers.',
    escalationRule: 'Receives Municipal/Mandal SLA breaches and cross-ward infrastructure emergencies.',
    reportsToTitle: 'State Oversight & Portal Admin (L4)',
  },
  {
    tierNumber: 2,
    code: 'L2',
    level: 'municipal',
    title: 'Municipal Commissioner / Mandal Officer',
    shortTitle: 'Municipal / Mandal',
    jurisdictionScope: 'Single Municipality or Mandal · All Constituent Wards & Villages',
    primaryMandate:
      'Approves crew deployment, handles immediate Critical alerts, and resolves Ward/Village SLA breaches.',
    escalationRule: 'Auto-receives Critical hazards immediately and Ward-level SLA/ETR breaches.',
    reportsToTitle: 'District Grievance Officer (L3)',
  },
  {
    tierNumber: 1,
    code: 'L1',
    level: 'ward',
    title: 'Ward / Village Field Officer',
    shortTitle: 'Ward / Village',
    jurisdictionScope: 'Assigned PIN Code & Ward / Village · Department Specific',
    primaryMandate:
      'First-response verification, field crew dispatch, on-site inspection, and photo-verified closure.',
    escalationRule: 'Primary recipient for all citizen grievances routed by PIN code and department.',
    reportsToTitle: 'Municipal / Mandal Officer (L2)',
  },
];

export const OFFICER_HIERARCHY_TIERS_BOTTOM_UP: HierarchyTierDefinition[] = [
  ...OFFICER_HIERARCHY_TIERS_TOP_DOWN,
].reverse();

export function getTierDefinition(level: AdminLevel): HierarchyTierDefinition {
  return (
    OFFICER_HIERARCHY_TIERS_TOP_DOWN.find((t) => t.level === level) ??
    OFFICER_HIERARCHY_TIERS_TOP_DOWN[3]
  );
}

function normalize(val?: string | null): string {
  return (val ?? '').trim().toLowerCase();
}

/**
 * Resolves the immediate supervising officer in the chain of command for a given officer.
 * Ward (L1) -> Municipal/Mandal (L2) in same municipality/district (or District L3 fallback)
 * Municipal/Mandal (L2) -> District Officer (L3) in same district
 * District (L3) -> State Officer (L4) if present, else null (State Oversight Desk)
 */
export function resolveImmediateSupervisor(
  officer: OfficerProfile,
  allOfficers: OfficerProfile[]
): OfficerProfile | null {
  const candidates = allOfficers.filter(
    (o) => o.active && o.officerId !== officer.officerId
  );

  if (officer.adminLevel === 'ward') {
    const sameMuniSameDept = candidates.find(
      (o) =>
        o.adminLevel === 'municipal' &&
        normalize(o.district) === normalize(officer.district) &&
        normalize(o.municipality) === normalize(officer.municipality) &&
        o.department === officer.department
    );
    if (sameMuniSameDept) return sameMuniSameDept;

    const sameMuniAnyDept = candidates.find(
      (o) =>
        o.adminLevel === 'municipal' &&
        normalize(o.district) === normalize(officer.district) &&
        normalize(o.municipality) === normalize(officer.municipality)
    );
    if (sameMuniAnyDept) return sameMuniAnyDept;

    const sameDistrictMuni = candidates.find(
      (o) =>
        o.adminLevel === 'municipal' &&
        normalize(o.district) === normalize(officer.district)
    );
    if (sameDistrictMuni) return sameDistrictMuni;

    const sameDistrictHead = candidates.find(
      (o) =>
        o.adminLevel === 'district' &&
        normalize(o.district) === normalize(officer.district)
    );
    return sameDistrictHead ?? null;
  }

  if (officer.adminLevel === 'municipal') {
    const sameDistrictHead = candidates.find(
      (o) =>
        o.adminLevel === 'district' &&
        normalize(o.district) === normalize(officer.district)
    );
    if (sameDistrictHead) return sameDistrictHead;
    return candidates.find((o) => o.adminLevel === 'state') ?? null;
  }

  if (officer.adminLevel === 'district') {
    return candidates.find((o) => o.adminLevel === 'state') ?? null;
  }

  return null;
}

/**
 * Returns all active officers who directly report to the specified supervisor.
 */
export function getDirectReports(
  supervisor: OfficerProfile,
  allOfficers: OfficerProfile[]
): OfficerProfile[] {
  return allOfficers.filter((candidate) => {
    if (!candidate.active || candidate.officerId === supervisor.officerId) return false;
    const resolved = resolveImmediateSupervisor(candidate, allOfficers);
    return resolved?.officerId === supervisor.officerId;
  });
}

export interface EscalationChainStep {
  level: AdminLevel;
  code: 'L1' | 'L2' | 'L3' | 'L4';
  tierTitle: string;
  officer: OfficerProfile | null;
  isCurrentOfficer: boolean;
}

export interface OfficerCommandChain {
  officer: OfficerProfile;
  tier: HierarchyTierDefinition;
  supervisor: OfficerProfile | null;
  directReports: OfficerProfile[];
  escalationSteps: EscalationChainStep[];
}

/**
 * Builds the full upward reporting & escalation path + direct reports for any officer.
 */
export function buildOfficerCommandChain(
  officer: OfficerProfile,
  allOfficers: OfficerProfile[]
): OfficerCommandChain {
  const tier = getTierDefinition(officer.adminLevel);
  const supervisor = resolveImmediateSupervisor(officer, allOfficers);
  const directReports = getDirectReports(officer, allOfficers);

  // Resolve representative officers at municipal, district, and state levels for this officer's jurisdiction
  const active = allOfficers.filter((o) => o.active);
  const municipalOfficer =
    officer.adminLevel === 'municipal'
      ? officer
      : officer.adminLevel === 'ward'
        ? active.find(
            (o) =>
              o.adminLevel === 'municipal' &&
              normalize(o.district) === normalize(officer.district) &&
              normalize(o.municipality) === normalize(officer.municipality)
          ) ??
          active.find(
            (o) =>
              o.adminLevel === 'municipal' &&
              normalize(o.district) === normalize(officer.district)
          ) ??
          null
        : null;

  const districtOfficer =
    officer.adminLevel === 'district'
      ? officer
      : active.find(
          (o) =>
            o.adminLevel === 'district' &&
            normalize(o.district) === normalize(officer.district)
        ) ?? null;

  const stateOfficer =
    officer.adminLevel === 'state'
      ? officer
      : active.find((o) => o.adminLevel === 'state') ?? null;

  const escalationSteps: EscalationChainStep[] = [
    {
      level: 'ward',
      code: 'L1',
      tierTitle: 'Ward / Village Officer',
      officer: officer.adminLevel === 'ward' ? officer : null,
      isCurrentOfficer: officer.adminLevel === 'ward',
    },
    {
      level: 'municipal',
      code: 'L2',
      tierTitle: 'Municipal / Mandal Officer',
      officer: municipalOfficer,
      isCurrentOfficer: officer.adminLevel === 'municipal',
    },
    {
      level: 'district',
      code: 'L3',
      tierTitle: 'District Grievance Officer',
      officer: districtOfficer,
      isCurrentOfficer: officer.adminLevel === 'district',
    },
    {
      level: 'state',
      code: 'L4',
      tierTitle: 'State Oversight & Admin',
      officer: stateOfficer,
      isCurrentOfficer: officer.adminLevel === 'state',
    },
  ];

  return {
    officer,
    tier,
    supervisor,
    directReports,
    escalationSteps,
  };
}

export interface MunicipalityBranch {
  municipality: string;
  pincodes: string[];
  municipalOfficers: OfficerProfile[];
  wardOfficers: OfficerProfile[];
}

export interface DistrictHierarchyTree {
  district: string;
  totalOfficers: number;
  districtOfficers: OfficerProfile[];
  municipalityBranches: MunicipalityBranch[];
}

/**
 * Groups officers into a structured District -> Municipal/Mandal -> Ward/Village hierarchy tree.
 */
export function buildDistrictOfficerHierarchy(
  officers: OfficerProfile[],
  options: {
    districtFilter?: string;
    departmentFilter?: Department | 'ALL';
    includeInactive?: boolean;
  } = {}
): DistrictHierarchyTree[] {
  const { districtFilter = 'ALL', departmentFilter = 'ALL', includeInactive = false } = options;

  const filtered = officers.filter((o) => {
    if (!includeInactive && !o.active) return false;
    if (districtFilter !== 'ALL' && normalize(o.district) !== normalize(districtFilter)) {
      return false;
    }
    if (
      departmentFilter !== 'ALL' &&
      o.department !== departmentFilter &&
      o.adminLevel !== 'district' &&
      o.department !== 'General Administration'
    ) {
      return false;
    }
    return true;
  });

  const byDistrict = new Map<string, OfficerProfile[]>();
  for (const off of filtered) {
    const distKey = off.district || 'Unassigned District';
    const list = byDistrict.get(distKey) ?? [];
    list.push(off);
    byDistrict.set(distKey, list);
  }

  const trees: DistrictHierarchyTree[] = [];

  for (const [district, districtList] of Array.from(byDistrict.entries()).sort((a, b) =>
    a[0].localeCompare(b[0])
  )) {
    const districtOfficers = districtList
      .filter((o) => o.adminLevel === 'district')
      .sort((a, b) => a.fullName.localeCompare(b.fullName));

    const branchMap = new Map<
      string,
      {
        municipality: string;
        pincodes: Set<string>;
        municipalOfficers: OfficerProfile[];
        wardOfficers: OfficerProfile[];
      }
    >();

    for (const off of districtList) {
      if (off.adminLevel === 'district' || off.adminLevel === 'state') continue;
      const muniName = off.municipality || 'General Municipality';
      let branch = branchMap.get(muniName);
      if (!branch) {
        branch = {
          municipality: muniName,
          pincodes: new Set<string>(),
          municipalOfficers: [],
          wardOfficers: [],
        };
        branchMap.set(muniName, branch);
      }
      if (off.pincode) branch.pincodes.add(off.pincode);
      if (off.adminLevel === 'municipal') {
        branch.municipalOfficers.push(off);
      } else {
        branch.wardOfficers.push(off);
      }
    }

    const municipalityBranches: MunicipalityBranch[] = Array.from(branchMap.values())
      .map((b) => ({
        municipality: b.municipality,
        pincodes: Array.from(b.pincodes).sort(),
        municipalOfficers: b.municipalOfficers.sort((a, b) => a.fullName.localeCompare(b.fullName)),
        wardOfficers: b.wardOfficers.sort((a, b) => {
          const wardCmp = (a.ward ?? '').localeCompare(b.ward ?? '');
          return wardCmp !== 0 ? wardCmp : a.department.localeCompare(b.department);
        }),
      }))
      .sort((a, b) => a.municipality.localeCompare(b.municipality));

    trees.push({
      district,
      totalOfficers: districtList.filter((o) => o.adminLevel !== 'state').length,
      districtOfficers,
      municipalityBranches,
    });
  }

  return trees;
}
