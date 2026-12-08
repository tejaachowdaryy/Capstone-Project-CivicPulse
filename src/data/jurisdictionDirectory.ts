export interface VillageEntry {
  name: string;
  pincode: string;
}

export interface MandalEntry {
  name: string;
  villages: VillageEntry[];
}

export interface DistrictEntry {
  name: string;
  state: string;
  mandals: MandalEntry[];
}

export interface RemotePostOffice {
  Name: string;
  Block?: string;
  Division?: string;
  District: string;
  State: string;
  Pincode?: string;
}

export interface PincodeLookupResult {
  pincode: string;
  state: string;
  district: string;
  mandals: string[];
  villagesByMandal: Record<string, string[]>;
  defaultMandal: string;
  defaultVillage: string;
  source: 'india_post' | 'official_directory';
}

/**
 * Official-style Andhra Pradesh & Telangana District -> Mandal/Municipality -> Village/Ward
 * administrative directory mapped to authentic 6-digit Indian Postal PIN codes.
 */
export const OFFICIAL_JURISDICTION_DIRECTORY: DistrictEntry[] = [
  {
    name: 'NTR District',
    state: 'Andhra Pradesh',
    mandals: [
      {
        name: 'Vijayawada Central',
        villages: [
          { name: 'Ward 14', pincode: '520010' },
          { name: 'Ward 08 (Benz Circle)', pincode: '520010' },
          { name: 'Ward 11 (Governorpet)', pincode: '520002' },
          { name: 'Ward 19 (Suryaraopet)', pincode: '520002' },
        ],
      },
      {
        name: 'Vijayawada East',
        villages: [
          { name: 'Ward 22 (Auto Nagar)', pincode: '520007' },
          { name: 'Ward 24 (Kanuru)', pincode: '520007' },
          { name: 'Ward 26 (Poranki)', pincode: '521137' },
        ],
      },
      {
        name: 'Vijayawada West',
        villages: [
          { name: 'Ward 05 (One Town)', pincode: '520001' },
          { name: 'Ward 03 (Bhavanipuram)', pincode: '520012' },
          { name: 'Ward 09 (Vidhyadharapuram)', pincode: '520012' },
        ],
      },
      {
        name: 'Ibrahimpatnam Mandal',
        villages: [
          { name: 'Ibrahimpatnam Village', pincode: '521456' },
          { name: 'Kondapalli', pincode: '521228' },
          { name: 'Guntupalli', pincode: '521241' },
        ],
      },
      {
        name: 'Mylavaram Mandal',
        villages: [
          { name: 'Mylavaram Village', pincode: '521230' },
          { name: 'Velvadam', pincode: '521230' },
        ],
      },
      {
        name: 'Nandigama Mandal',
        villages: [
          { name: 'Nandigama Town', pincode: '521185' },
          { name: 'Kanchikacherla', pincode: '521180' },
        ],
      },
    ],
  },
  {
    name: 'Guntur District',
    state: 'Andhra Pradesh',
    mandals: [
      {
        name: 'Guntur Municipal Corporation',
        villages: [
          { name: 'Ward 12 (Brodipet)', pincode: '522002' },
          { name: 'Ward 15 (Arundelpet)', pincode: '522002' },
          { name: 'Ward 04 (Lakshmipuram)', pincode: '522007' },
        ],
      },
      {
        name: 'Mangalagiri-Tadepalli',
        villages: [
          { name: 'Mangalagiri Town', pincode: '522503' },
          { name: 'Tadepalli', pincode: '522501' },
          { name: 'Atmakur', pincode: '522503' },
        ],
      },
      {
        name: 'Tenali Mandal',
        villages: [
          { name: 'Tenali Town', pincode: '522201' },
          { name: 'Angalakuduru', pincode: '522211' },
        ],
      },
    ],
  },
  {
    name: 'Krishna District',
    state: 'Andhra Pradesh',
    mandals: [
      {
        name: 'Gannavaram Mandal',
        villages: [
          { name: 'Gannavaram Village', pincode: '521101' },
          { name: 'Kesarapalli', pincode: '521102' },
        ],
      },
      {
        name: 'Gudivada Mandal',
        villages: [
          { name: 'Gudivada Town', pincode: '521301' },
          { name: 'Bethavolu', pincode: '521301' },
        ],
      },
      {
        name: 'Machilipatnam',
        villages: [
          { name: 'Machilipatnam Urban', pincode: '521001' },
          { name: 'Chilakalapudi', pincode: '521002' },
        ],
      },
    ],
  },
  {
    name: 'Visakhapatnam District',
    state: 'Andhra Pradesh',
    mandals: [
      {
        name: 'GVMC Zone 1 (MVP Colony)',
        villages: [
          { name: 'Ward 18 (MVP Colony)', pincode: '530017' },
          { name: 'Ward 16 (Seethammadhara)', pincode: '530013' },
        ],
      },
      {
        name: 'Gajuwaka Mandal',
        villages: [
          { name: 'Gajuwaka Urban', pincode: '530026' },
          { name: 'Pedagantyada', pincode: '530044' },
        ],
      },
      {
        name: 'Bheemunipatnam Mandal',
        villages: [
          { name: 'Bheemunipatnam', pincode: '531163' },
          { name: 'Tagarapuvalasa', pincode: '531162' },
        ],
      },
    ],
  },
  {
    name: 'Tirupati District',
    state: 'Andhra Pradesh',
    mandals: [
      {
        name: 'Tirupati Municipal Corporation',
        villages: [
          { name: 'Ward 10 (Tirupati Urban)', pincode: '517501' },
          { name: 'Ward 21 (MR Palli)', pincode: '517502' },
        ],
      },
      {
        name: 'Chandragiri Mandal',
        villages: [
          { name: 'Chandragiri Village', pincode: '517101' },
          { name: 'Naravaripalle', pincode: '517102' },
        ],
      },
    ],
  },
  {
    name: 'Hyderabad District',
    state: 'Telangana',
    mandals: [
      {
        name: 'GHMC Central (Khairatabad)',
        villages: [
          { name: 'Khairatabad Ward', pincode: '500004' },
          { name: 'Somajiguda', pincode: '500082' },
        ],
      },
      {
        name: 'Secunderabad Mandal',
        villages: [
          { name: 'Secunderabad Urban', pincode: '500003' },
          { name: 'Begumpet', pincode: '500016' },
        ],
      },
    ],
  },
];

export const QUICK_SAMPLE_PINCODES: { pincode: string; label: string }[] = [
  { pincode: '520010', label: '520010 · Vijayawada Central' },
  { pincode: '520007', label: '520007 · Auto Nagar / East' },
  { pincode: '521456', label: '521456 · Ibrahimpatnam' },
  { pincode: '522002', label: '522002 · Guntur Brodipet' },
  { pincode: '522503', label: '522503 · Mangalagiri' },
];

export function isValidIndianPincode(pincode: string): boolean {
  return /^[1-9][0-9]{5}$/.test(pincode.trim());
}

/**
 * Extracts the first valid 6-digit Indian Postal PIN code from a free-form address or spoken text.
 */
export function extractIndianPincodeFromText(text: string): string | null {
  if (!text) return null;
  const match = text.match(/(?:^|\D)([1-9][0-9]{5})(?:\D|$)/);
  return match ? match[1] : null;
}

export function getDistrictNames(): string[] {
  return OFFICIAL_JURISDICTION_DIRECTORY.map((d) => d.name);
}

export function getMandalsForDistrict(districtName: string): string[] {
  const district = OFFICIAL_JURISDICTION_DIRECTORY.find(
    (d) => d.name.toLowerCase() === districtName.trim().toLowerCase()
  );
  return district ? district.mandals.map((m) => m.name) : [];
}

export function getVillagesForMandal(districtName: string, mandalName: string): VillageEntry[] {
  const district = OFFICIAL_JURISDICTION_DIRECTORY.find(
    (d) => d.name.toLowerCase() === districtName.trim().toLowerCase()
  );
  if (!district) return [];
  const mandal = district.mandals.find(
    (m) => m.name.toLowerCase() === mandalName.trim().toLowerCase()
  );
  return mandal ? mandal.villages : [];
}

export function getPincodeForLocation(
  districtName: string,
  mandalName: string,
  villageName: string
): string {
  const villages = getVillagesForMandal(districtName, mandalName);
  const exact = villages.find((v) => v.name.toLowerCase() === villageName.trim().toLowerCase());
  if (exact) return exact.pincode;
  return villages[0]?.pincode || '';
}

export function lookupLocalPincode(pincode: string): PincodeLookupResult | null {
  const clean = pincode.trim();
  if (!isValidIndianPincode(clean)) return null;

  for (const district of OFFICIAL_JURISDICTION_DIRECTORY) {
    const matchedMandals: string[] = [];
    const villagesByMandal: Record<string, string[]> = {};

    for (const mandal of district.mandals) {
      const matchedVillages = mandal.villages.filter((v) => v.pincode === clean);
      if (matchedVillages.length > 0) {
        matchedMandals.push(mandal.name);
        villagesByMandal[mandal.name] = matchedVillages.map((v) => v.name);
      }
    }

    if (matchedMandals.length > 0) {
      const defaultMandal = matchedMandals[0];
      const defaultVillage = villagesByMandal[defaultMandal][0] || '';
      return {
        pincode: clean,
        state: district.state,
        district: district.name,
        mandals: matchedMandals,
        villagesByMandal,
        defaultMandal,
        defaultVillage,
        source: 'official_directory',
      };
    }
  }
  return null;
}

/**
 * Converts live India Post API PostOffice records into a cascading District -> Mandal -> Village structure.
 */
export function buildPincodeResultFromRemote(
  pincode: string,
  offices: RemotePostOffice[]
): PincodeLookupResult | null {
  const clean = pincode.trim();
  if (!isValidIndianPincode(clean) || !Array.isArray(offices) || offices.length === 0) {
    return null;
  }

  const first = offices[0];
  const rawDistrict = (first.District || '').trim();
  const state = (first.State || 'India').trim();
  if (!rawDistrict) return null;

  const district = rawDistrict.toLowerCase().endsWith('district')
    ? rawDistrict
    : `${rawDistrict} District`;

  const villagesByMandal: Record<string, string[]> = {};
  for (const po of offices) {
    const mandalRaw =
      po.Block && po.Block !== 'NA' && po.Block.trim()
        ? po.Block.trim()
        : po.Division && po.Division !== 'NA' && po.Division.trim()
          ? po.Division.trim()
          : `${rawDistrict} Mandal`;
    const villageName = (po.Name || '').trim();
    if (!villageName) continue;
    if (!villagesByMandal[mandalRaw]) {
      villagesByMandal[mandalRaw] = [];
    }
    if (!villagesByMandal[mandalRaw].includes(villageName)) {
      villagesByMandal[mandalRaw].push(villageName);
    }
  }

  const mandals = Object.keys(villagesByMandal);
  if (mandals.length === 0) return null;

  const defaultMandal = mandals[0];
  const defaultVillage = villagesByMandal[defaultMandal][0] || '';

  return {
    pincode: clean,
    state,
    district,
    mandals,
    villagesByMandal,
    defaultMandal,
    defaultVillage,
    source: 'india_post',
  };
}
