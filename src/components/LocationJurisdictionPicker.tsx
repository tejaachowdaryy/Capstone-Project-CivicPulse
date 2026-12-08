import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Loader2, MapPin, Search } from 'lucide-react';
import {
  buildPincodeResultFromRemote,
  getDistrictNames,
  getMandalsForDistrict,
  getPincodeForLocation,
  getVillagesForMandal,
  isValidIndianPincode,
  lookupLocalPincode,
  QUICK_SAMPLE_PINCODES,
  type PincodeLookupResult,
  type RemotePostOffice,
} from '../data/jurisdictionDirectory';

export interface JurisdictionSelection {
  pincode: string;
  district: string;
  municipality: string;
  ward: string;
}

interface Props {
  pincode: string;
  district: string;
  municipality: string;
  ward: string;
  onChange: (next: JurisdictionSelection) => void;
  idPrefix?: string;
  showSampleChips?: boolean;
}

export const LocationJurisdictionPicker: React.FC<Props> = ({
  pincode,
  district,
  municipality,
  ward,
  onChange,
  idPrefix = 'loc',
  showSampleChips = true,
}) => {
  const [pinInput, setPinInput] = useState(pincode);
  const [loading, setLoading] = useState(false);
  const [lookupStatus, setLookupStatus] = useState<string | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [remoteResult, setRemoteResult] = useState<PincodeLookupResult | null>(null);
  const lastLookedUpRef = useRef<string>('');

  const performPinLookup = useCallback(
    async (rawPin: string) => {
      const clean = rawPin.replace(/\D/g, '').slice(0, 6);
      setLookupError(null);

      if (!isValidIndianPincode(clean)) {
        setLookupStatus(null);
        setLookupError('Enter a valid 6-digit Indian Postal PIN code (e.g., 520010).');
        return;
      }

      lastLookedUpRef.current = clean;

      // 1. Check official AP/TS jurisdiction directory first for exact ward/mandal officer alignment
      const localMatch = lookupLocalPincode(clean);
      if (localMatch) {
        setRemoteResult(null);
        setLookupStatus(
          `Official Directory matched: ${localMatch.district} · ${localMatch.defaultMandal} (${localMatch.state})`
        );
        onChange({
          pincode: clean,
          district: localMatch.district,
          municipality: localMatch.defaultMandal,
          ward: localMatch.defaultVillage,
        });
        return;
      }

      // 2. Query server-side India Post API proxy for any Indian PIN code
      setLoading(true);
      setLookupStatus(null);
      try {
        const res = await fetch(`/api/location/pincode/${encodeURIComponent(clean)}`);
        const data = await res.json();
        const remoteOffices = Array.isArray(data?.offices)
          ? data.offices
          : Array.isArray(data?.postOffices)
            ? data.postOffices
            : [];
        if (!res.ok || !data?.ok || remoteOffices.length === 0) {
          setLookupError(
            data?.message || 'PIN code not found in India Post directory. Select jurisdiction manually.'
          );
          return;
        }
        const parsed = buildPincodeResultFromRemote(clean, remoteOffices as RemotePostOffice[]);
        if (!parsed) {
          setLookupError('Unable to resolve mandal/village from India Post response.');
          return;
        }
        setRemoteResult(parsed);
        setLookupStatus(
          `India Post verified: ${parsed.district} · ${parsed.defaultMandal} (${parsed.state})`
        );
        onChange({
          pincode: clean,
          district: parsed.district,
          municipality: parsed.defaultMandal,
          ward: parsed.defaultVillage,
        });
      } catch {
        setLookupError('PIN lookup service temporarily unavailable. Use the dropdowns below.');
      } finally {
        setLoading(false);
      }
    },
    [onChange]
  );

  useEffect(() => {
    setPinInput(pincode);
    if (isValidIndianPincode(pincode) && pincode !== lastLookedUpRef.current) {
      void performPinLookup(pincode);
    }
  }, [pincode, performPinLookup]);

  const handlePinInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
    setPinInput(digits);
    setLookupError(null);
    onChange({ pincode: digits, district, municipality, ward });
    if (digits.length === 6 && digits !== lastLookedUpRef.current) {
      void performPinLookup(digits);
    }
  };

  // Build cascading dropdown lists merging official directory + active India Post result + current selection
  const districtOptions = useMemo(() => {
    const list = [...getDistrictNames()];
    if (remoteResult && !list.includes(remoteResult.district)) {
      list.unshift(remoteResult.district);
    }
    if (district && !list.includes(district)) {
      list.unshift(district);
    }
    return list;
  }, [remoteResult, district]);

  const mandalOptions = useMemo(() => {
    const dirMandals = getMandalsForDistrict(district);
    const remoteMandals =
      remoteResult && remoteResult.district === district ? remoteResult.mandals : [];
    const combined = Array.from(new Set([...remoteMandals, ...dirMandals]));
    if (municipality && !combined.includes(municipality)) {
      combined.unshift(municipality);
    }
    return combined;
  }, [district, municipality, remoteResult]);

  const villageOptions = useMemo(() => {
    const dirVillages = getVillagesForMandal(district, municipality).map((v) => v.name);
    const remoteVillages =
      remoteResult &&
      remoteResult.district === district &&
      remoteResult.villagesByMandal[municipality]
        ? remoteResult.villagesByMandal[municipality]
        : [];
    const combined = Array.from(new Set([...remoteVillages, ...dirVillages]));
    if (ward && !combined.includes(ward)) {
      combined.unshift(ward);
    }
    return combined;
  }, [district, municipality, ward, remoteResult]);

  const handleDistrictChange = (nextDistrict: string) => {
    const mandals =
      remoteResult && remoteResult.district === nextDistrict
        ? remoteResult.mandals
        : getMandalsForDistrict(nextDistrict);
    const nextMandal = mandals[0] || '';
    const villages =
      remoteResult &&
      remoteResult.district === nextDistrict &&
      remoteResult.villagesByMandal[nextMandal]
        ? remoteResult.villagesByMandal[nextMandal]
        : getVillagesForMandal(nextDistrict, nextMandal).map((v) => v.name);
    const nextVillage = villages[0] || '';
    const mappedPin =
      remoteResult && remoteResult.district === nextDistrict
        ? remoteResult.pincode
        : getPincodeForLocation(nextDistrict, nextMandal, nextVillage) || pinInput;

    setPinInput(mappedPin);
    lastLookedUpRef.current = mappedPin;
    setLookupError(null);
    setLookupStatus(null);
    onChange({
      pincode: mappedPin,
      district: nextDistrict,
      municipality: nextMandal,
      ward: nextVillage,
    });
  };

  const handleMandalChange = (nextMandal: string) => {
    const villages =
      remoteResult &&
      remoteResult.district === district &&
      remoteResult.villagesByMandal[nextMandal]
        ? remoteResult.villagesByMandal[nextMandal]
        : getVillagesForMandal(district, nextMandal).map((v) => v.name);
    const nextVillage = villages[0] || '';
    const mappedPin =
      remoteResult && remoteResult.district === district
        ? remoteResult.pincode
        : getPincodeForLocation(district, nextMandal, nextVillage) || pinInput;

    setPinInput(mappedPin);
    lastLookedUpRef.current = mappedPin;
    setLookupError(null);
    onChange({
      pincode: mappedPin,
      district,
      municipality: nextMandal,
      ward: nextVillage,
    });
  };

  const handleVillageChange = (nextVillage: string) => {
    const mappedPin =
      remoteResult && remoteResult.district === district
        ? remoteResult.pincode
        : getPincodeForLocation(district, municipality, nextVillage) || pinInput;

    setPinInput(mappedPin);
    lastLookedUpRef.current = mappedPin;
    onChange({
      pincode: mappedPin,
      district,
      municipality,
      ward: nextVillage,
    });
  };

  return (
    <div className="bg-slate-50/90 border border-slate-200 rounded-md p-4 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <MapPin className="w-4 h-4 text-[#0B2A4A]" aria-hidden="true" />
          <span className="text-xs font-semibold text-slate-900">
            Postal PIN Code & Jurisdiction Selection
          </span>
        </div>
        <span className="text-[11px] text-slate-500">
          Auto-maps District → Mandal → Village & Official Authority
        </span>
      </div>

      {/* 6-digit PIN code input + Lookup button */}
      <div className="space-y-2">
        <label
          htmlFor={`${idPrefix}-pincode`}
          className="block text-xs font-medium text-slate-700"
        >
          6-Digit Postal PIN Code
        </label>
        <div className="flex items-center gap-2">
          <input
            id={`${idPrefix}-pincode`}
            type="text"
            inputMode="numeric"
            maxLength={6}
            value={pinInput}
            onChange={handlePinInputChange}
            placeholder="e.g., 520010"
            className="w-40 px-3 py-2 text-sm font-mono tracking-wider bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <button
            type="button"
            onClick={() => void performPinLookup(pinInput)}
            disabled={loading || pinInput.length < 6}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-medium text-white bg-[#0B2A4A] rounded-md hover:bg-[#133B66] disabled:opacity-50 transition-colors"
          >
            {loading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Search className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            {loading ? 'Looking up...' : 'Lookup PIN'}
          </button>
        </div>

        {showSampleChips && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span className="text-[11px] text-slate-500 mr-0.5">Quick PINs:</span>
            {QUICK_SAMPLE_PINCODES.map((sample) => (
              <button
                key={sample.pincode}
                type="button"
                onClick={() => {
                  setPinInput(sample.pincode);
                  void performPinLookup(sample.pincode);
                }}
                className={`px-2 py-1 text-[11px] font-mono border rounded transition-colors ${
                  pinInput === sample.pincode
                    ? 'bg-[#0B2A4A] text-white border-[#0B2A4A]'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
              >
                {sample.label}
              </button>
            ))}
          </div>
        )}

        {lookupStatus && (
          <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-2.5 py-1.5 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{lookupStatus}</span>
          </p>
        )}

        {lookupError && (
          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">
            {lookupError}
          </p>
        )}
      </div>

      {/* Cascading District -> Mandal/Municipality -> Village/Ward Dropdowns */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label
            htmlFor={`${idPrefix}-district`}
            className="block text-xs font-medium text-slate-700 mb-1"
          >
            District
          </label>
          <select
            id={`${idPrefix}-district`}
            value={district}
            onChange={(e) => handleDistrictChange(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            {districtOptions.map((dist) => (
              <option key={dist} value={dist}>
                {dist}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor={`${idPrefix}-mandal`}
            className="block text-xs font-medium text-slate-700 mb-1"
          >
            Mandal / Municipality
          </label>
          <select
            id={`${idPrefix}-mandal`}
            value={municipality}
            onChange={(e) => handleMandalChange(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            {mandalOptions.map((mandal) => (
              <option key={mandal} value={mandal}>
                {mandal}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor={`${idPrefix}-village`}
            className="block text-xs font-medium text-slate-700 mb-1"
          >
            Village / Ward
          </label>
          <select
            id={`${idPrefix}-village`}
            value={ward}
            onChange={(e) => handleVillageChange(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            {villageOptions.map((vil) => (
              <option key={vil} value={vil}>
                {vil}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
};
