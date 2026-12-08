import React, { useEffect, useMemo, useState } from 'react';
import { Sparkles, X, Upload, AlertCircle, ShieldCheck } from 'lucide-react';
import type {
  AiTriageResult,
  Complaint,
  ComplaintCategory,
  Language,
  Severity,
} from '../types/civic';
import { useCivicStore } from '../context/CivicStore';
import {
  routeAuthorityByLocation,
  routeDepartmentForCategory,
} from '../engines/priorityAndSurgeEngine';
import {
  deriveTitleFromTranscript,
  validateEvidenceImageFile,
} from '../utils/exportAndSecurity';
import { mergeSpokenTranscript } from '../utils/voiceAccessibility';
import { extractIndianPincodeFromText } from '../data/jurisdictionDirectory';
import { VoiceAudioInput } from './VoiceAudioInput';
import { VoiceDictateFieldButton } from './VoiceDictateFieldButton';
import { LocationJurisdictionPicker } from './LocationJurisdictionPicker';

interface Props {
  open: boolean;
  onClose: () => void;
  onCreated: (complaint: Complaint) => void;
}

export const ReportIssueModal: React.FC<Props> = ({ open, onClose, onCreated }) => {
  const { activeCitizen, officers, config, submitComplaint, language } = useCivicStore();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [formLang, setFormLang] = useState<Language>(language);
  const [category, setCategory] = useState<ComplaintCategory>('Water');
  const [severity, setSeverity] = useState<Severity>('High');
  const [publicHealthSafetyRisk, setPublicHealthSafetyRisk] = useState(false);
  const [locality, setLocality] = useState('');
  const [pincode, setPincode] = useState(activeCitizen.pincode || '520010');
  const [ward, setWard] = useState(activeCitizen.ward);
  const [municipality, setMunicipality] = useState(activeCitizen.municipality);
  const [district, setDistrict] = useState(activeCitizen.district);

  const [photoPreview, setPhotoPreview] = useState<string>('');
  const [photoBase64, setPhotoBase64] = useState<string>('');
  const [photoMimeType, setPhotoMimeType] = useState<string>('');

  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<AiTriageResult | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [activeInterim, setActiveInterim] = useState<string>('');

  useEffect(() => {
    setPincode(activeCitizen.pincode || '520010');
    setDistrict(activeCitizen.district);
    setMunicipality(activeCitizen.municipality);
    setWard(activeCitizen.ward);
  }, [activeCitizen.citizenId, activeCitizen.pincode, activeCitizen.district, activeCitizen.municipality, activeCitizen.ward]);

  const routedDept = routeDepartmentForCategory(category);
  const baselineDays = config.etrBaselinesDays[category][severity];
  const slaHours = config.slaResolutionHours[category][severity];

  const authorityRouting = useMemo(
    () =>
      routeAuthorityByLocation({
        department: routedDept,
        pincode,
        district,
        municipality,
        ward,
        officers,
      }),
    [routedDept, pincode, district, municipality, ward, officers]
  );

  if (!open) return null;

  const handleVoiceTranscript = (transcript: string, mode: 'append' | 'replace') => {
    setFormError(null);
    setDescription((prev) => mergeSpokenTranscript(prev, transcript, mode));
    setTitle((prev) => {
      if (prev.trim().length > 0) return prev;
      return deriveTitleFromTranscript(transcript);
    });
  };

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const validation = validateEvidenceImageFile(file);
    if (!validation.valid) {
      setFormError(validation.error || 'Unsupported file.');
      e.target.value = '';
      return;
    }
    setFormError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      setPhotoPreview(dataUrl);
      const commaIdx = dataUrl.indexOf(',');
      if (commaIdx !== -1) {
        setPhotoBase64(dataUrl.slice(commaIdx + 1));
        setPhotoMimeType(file.type || 'image/jpeg');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRunGeminiTriage = async () => {
    setAiError(null);
    if (title.trim().length < 3 || description.trim().length < 5) {
      setAiError('Enter a complaint title (3+ chars) and description (5+ chars) before AI triage.');
      return;
    }

    setAiLoading(true);
    try {
      const res = await fetch('/api/ai/triage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          locality: locality.trim(),
          language: formLang,
          imageBase64: photoBase64 || undefined,
          imageMimeType: photoMimeType || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiError(data?.error || 'Gemini AI triage request failed.');
        return;
      }
      const validCategories: ComplaintCategory[] = ['Road', 'Water', 'Sanitation', 'Waste'];
      const validSeverities: Severity[] = ['Low', 'Medium', 'High', 'Critical'];
      const nextCat = validCategories.includes(data.category) ? data.category : category;
      const nextSev = validSeverities.includes(data.severity) ? data.severity : severity;

      setCategory(nextCat);
      setSeverity(nextSev);
      setPublicHealthSafetyRisk(Boolean(data.publicHealthSafetyRisk));
      setAiResult({
        category: nextCat,
        severity: nextSev,
        department: routeDepartmentForCategory(nextCat),
        publicHealthSafetyRisk: Boolean(data.publicHealthSafetyRisk),
        explainabilitySummary: data.explainabilitySummary || 'Analyzed by Automated Triage.',
        teluguSummary: data.teluguSummary,
        suggestedActions: Array.isArray(data.suggestedActions) ? data.suggestedActions : [],
        confidenceLabel: data.confidenceLabel || 'High',
        source: 'gemini',
      });
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to reach triage endpoint.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (title.trim().length < 3) {
      setFormError('Please enter a descriptive issue title (at least 3 characters).');
      return;
    }
    if (description.trim().length < 5) {
      setFormError('Please describe the civic issue (at least 5 characters).');
      return;
    }
    if (locality.trim().length < 2) {
      setFormError('Please specify the street or locality landmark.');
      return;
    }
    if (!/^[1-9][0-9]{5}$/.test(pincode.trim())) {
      setFormError('Please enter a valid 6-digit Indian Postal PIN code.');
      return;
    }

    const created = submitComplaint({
      title: title.trim(),
      description: description.trim(),
      language: formLang,
      category,
      severity,
      publicHealthSafetyRisk,
      locality: locality.trim(),
      pincode: pincode.trim(),
      ward,
      municipality,
      district,
      evidencePhotoUrl: photoPreview || undefined,
      aiTriage: aiResult ?? undefined,
    });

    setTitle('');
    setDescription('');
    setLocality('');
    setPhotoPreview('');
    setPhotoBase64('');
    setAiResult(null);
    setAiError(null);
    onCreated(created);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-issue-title"
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="bg-white border border-slate-200 rounded-lg max-w-2xl w-full max-h-[92vh] overflow-y-auto">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white z-10">
          <div>
            <h2 id="report-issue-title" className="text-lg font-semibold text-slate-900">
              Submit Civic Complaint
            </h2>
            <p className="text-xs text-slate-500">
              Reporting as <strong className="text-slate-800">{activeCitizen.fullName}</strong> (
              <span className="font-mono">{activeCitizen.citizenId}</span>)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close complaint submission modal"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-md"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {formError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-md text-sm text-red-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          )}

          {/* Voice-to-Type, Audio Recording, and Upload Audio & Transcribe */}
          <VoiceAudioInput
            language={formLang}
            variant="panel"
            onTranscriptReady={handleVoiceTranscript}
          />

          {activeInterim && (
            <div
              role="status"
              aria-live="polite"
              className="px-3 py-2 bg-red-50 border border-red-200 rounded-md text-xs text-red-800"
            >
              Listening: <span className="italic">&ldquo;{activeInterim}&rdquo;</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="issue-title" className="block text-xs font-medium text-slate-700 mb-1">
                Issue Title (Type or Speak — English / Telugu)
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="issue-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Drinking water pipe leaking near Ward 14 school"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <VoiceDictateFieldButton
                  language={formLang}
                  fieldLabel="Issue Title"
                  onText={(spoken) => setTitle((prev) => mergeSpokenTranscript(prev, spoken))}
                  onInterim={setActiveInterim}
                  onError={setFormError}
                />
              </div>
            </div>
            <div>
              <label htmlFor="issue-lang" className="block text-xs font-medium text-slate-700 mb-1">
                Voice & Submission Language
              </label>
              <select
                id="issue-lang"
                value={formLang}
                onChange={(e) => setFormLang(e.target.value as Language)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="en">English</option>
                <option value="te">తెలుగు (Telugu)</option>
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label htmlFor="issue-description" className="block text-xs font-medium text-slate-700">
                Detailed Description (Type or Speak)
              </label>
              <VoiceDictateFieldButton
                language={formLang}
                fieldLabel="Detailed Description"
                size="sm"
                showLabel
                labelText={formLang === 'te' ? 'మాట్లాడి టైప్' : 'Voice Type'}
                onText={(spoken) => {
                  setDescription((prev) => mergeSpokenTranscript(prev, spoken));
                  setTitle((prev) =>
                    prev.trim().length > 0 ? prev : deriveTitleFromTranscript(spoken)
                  );
                }}
                onInterim={setActiveInterim}
                onError={setFormError}
              />
            </div>
            <textarea
              id="issue-description"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the exact problem, duration, and any safety or health impact..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {/* Automated Triage Trigger */}
          <div className="bg-slate-50 border border-slate-200 rounded-md p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-slate-900">Automated Grievance Triage</p>
                <p className="text-xs text-slate-600">
                  Classifies category, severity, public safety risk, department routing, and bilingual explainability.
                </p>
              </div>
              <button
                type="button"
                onClick={handleRunGeminiTriage}
                disabled={aiLoading}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0B2A4A] rounded-md hover:bg-[#133B66] disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                {aiLoading ? 'Analyzing Grievance...' : 'Run Automated Triage'}
              </button>
            </div>

            {aiError && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded p-2.5">
                {aiError} You can still select category and severity manually below.
              </p>
            )}

            {aiResult && (
              <div className="pt-2 border-t border-slate-200 space-y-1.5 text-xs">
                <p className="text-slate-800">
                  <strong>Triage Assessment:</strong> {aiResult.category} ·{' '}
                  <span className="font-semibold">{aiResult.severity}</span> · Routed to{' '}
                  <strong>{aiResult.department}</strong> (Confidence: {aiResult.confidenceLabel})
                </p>
                <p className="text-slate-600">{aiResult.explainabilitySummary}</p>
                {aiResult.teluguSummary && (
                  <p className="text-slate-600">{aiResult.teluguSummary}</p>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="issue-category" className="block text-xs font-medium text-slate-700 mb-1">
                Category
              </label>
              <select
                id="issue-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ComplaintCategory)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="Road">Road (Roads & Buildings)</option>
                <option value="Water">Water (Water Supply)</option>
                <option value="Sanitation">Sanitation (Drainage & Hygiene)</option>
                <option value="Waste">Waste (Solid Waste Management)</option>
              </select>
            </div>
            <div>
              <label htmlFor="issue-severity" className="block text-xs font-medium text-slate-700 mb-1">
                Severity Level
              </label>
              <select
                id="issue-severity"
                value={severity}
                onChange={(e) => setSeverity(e.target.value as Severity)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Critical">Critical (Immediate Escalation)</option>
              </select>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <input
              id="issue-safety-risk"
              type="checkbox"
              checked={publicHealthSafetyRisk}
              onChange={(e) => setPublicHealthSafetyRisk(e.target.checked)}
              className="mt-1 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
            />
            <label htmlFor="issue-safety-risk" className="text-xs text-slate-700">
              Flag as active public health or physical safety hazard (triggers immediate human review
              for Critical reports)
            </label>
          </div>

          {/* Postal PIN Code & Cascading District -> Mandal -> Village Selector */}
          <LocationJurisdictionPicker
            idPrefix="report"
            pincode={pincode}
            district={district}
            municipality={municipality}
            ward={ward}
            onChange={(loc) => {
              setPincode(loc.pincode);
              setDistrict(loc.district);
              setMunicipality(loc.municipality);
              setWard(loc.ward);
            }}
          />

          {/* Street / Landmark Input with inline Voice Dictation & automatic PIN extraction */}
          <div>
            <label htmlFor="issue-locality" className="block text-xs font-medium text-slate-700 mb-1">
              Street / Locality Address *{' '}
              <span className="font-normal text-slate-500">
                (including a 6-digit PIN auto-maps District, Mandal &amp; Ward)
              </span>
            </label>
            <div className="flex items-center gap-2">
              <input
                id="issue-locality"
                type="text"
                value={locality}
                onChange={(e) => {
                  const val = e.target.value;
                  setLocality(val);
                  const detectedPin = extractIndianPincodeFromText(val);
                  if (detectedPin && detectedPin !== pincode) {
                    setPincode(detectedPin);
                  }
                }}
                placeholder="e.g., Patamata 2nd Lane, Near Primary School, 520010"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <VoiceDictateFieldButton
                language={formLang}
                fieldLabel="Street or Locality Address"
                onText={(spoken) => {
                  setLocality((prev) => {
                    const merged = mergeSpokenTranscript(prev, spoken);
                    const detectedPin = extractIndianPincodeFromText(merged);
                    if (detectedPin && detectedPin !== pincode) {
                      setPincode(detectedPin);
                    }
                    return merged;
                  });
                }}
                onInterim={setActiveInterim}
                onError={setFormError}
              />
            </div>
          </div>

          <div>
            <label htmlFor="issue-photo" className="block text-xs font-medium text-slate-700 mb-1">
              Optional Field Photo Evidence
            </label>
            <div className="flex items-center gap-3">
              <label
                htmlFor="issue-photo"
                className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                Attach Image
              </label>
              <input
                id="issue-photo"
                type="file"
                accept="image/*"
                onChange={handlePhotoChange}
                className="sr-only"
              />
              {photoPreview && (
                <span className="text-xs text-emerald-700 font-medium">Photo attached</span>
              )}
            </div>
          </div>

          {/* Live Official Authority Routing Preview (Matched from Officer DB) */}
          <div className="bg-[#F8FAFC] border border-[#CBD5E1] rounded-md p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#0B2A4A]" aria-hidden="true" />
                <span className="text-xs font-semibold text-[#0B2A4A]">
                  Official Authority Routing Preview (Matched from Officer DB)
                </span>
              </div>
              <span className="text-[11px] font-mono text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                {authorityRouting.matchScope}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-slate-500">Assigned Responsible Officer</span>
                {authorityRouting.officer ? (
                  <div className="mt-0.5">
                    <p className="font-semibold text-slate-900">
                      {authorityRouting.officer.fullName}
                    </p>
                    <p className="text-slate-600">
                      {authorityRouting.officer.designation} ·{' '}
                      <span className="font-mono">
                        {authorityRouting.officer.employeeId}
                      </span>
                    </p>
                  </div>
                ) : (
                  <p className="font-medium text-slate-700 mt-0.5">
                    Department Central Queue ({routedDept})
                  </p>
                )}
              </div>
              <div>
                <span className="text-slate-500">Escalation Supervision Chain</span>
                <p className="text-slate-800 mt-0.5">
                  {[
                    authorityRouting.escalationChain.municipal,
                    authorityRouting.escalationChain.district,
                  ]
                    .filter((o): o is NonNullable<typeof o> => Boolean(o))
                    .map((o) => `${o.designation} (${o.fullName})`)
                    .join(' → ') || 'Municipal Commissioner → District Grievance Officer'}
                </p>
              </div>
            </div>

            <div className="border-t border-slate-200 pt-3 text-xs text-slate-600 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <span className="text-slate-500">Auto-Routed Department</span>
                <p className="font-semibold text-slate-900 mt-0.5">{routedDept}</p>
              </div>
              <div>
                <span className="text-slate-500">Illustrative ETR Baseline</span>
                <p className="font-mono font-semibold text-blue-800 tabular-nums mt-0.5">
                  ~{baselineDays} {baselineDays === 1 ? 'day' : 'days'} (workload adjusted)
                </p>
              </div>
              <div>
                <span className="text-slate-500">Official SLA Target</span>
                <p className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                  {slaHours} hours resolution
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 text-sm font-medium text-white bg-[#0B2A4A] rounded-md hover:bg-[#133B66] transition-colors"
            >
              Submit Official Grievance
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
