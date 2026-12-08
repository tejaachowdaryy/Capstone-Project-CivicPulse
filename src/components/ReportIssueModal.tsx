import React, { useState } from 'react';
import { Sparkles, X, Upload, AlertCircle } from 'lucide-react';
import type {
  AiTriageResult,
  Complaint,
  ComplaintCategory,
  Language,
  Severity,
} from '../types/civic';
import { useCivicStore } from '../context/CivicStore';
import { routeDepartmentForCategory } from '../engines/priorityAndSurgeEngine';
import { validateEvidenceImageFile } from '../utils/exportAndSecurity';

interface Props {
  open: boolean;
  onClose: () => void;
  onCreated: (complaint: Complaint) => void;
}

export const ReportIssueModal: React.FC<Props> = ({ open, onClose, onCreated }) => {
  const { activeCitizen, config, submitComplaint, language } = useCivicStore();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [formLang, setFormLang] = useState<Language>(language);
  const [category, setCategory] = useState<ComplaintCategory>('Water');
  const [severity, setSeverity] = useState<Severity>('High');
  const [publicHealthSafetyRisk, setPublicHealthSafetyRisk] = useState(false);
  const [locality, setLocality] = useState('');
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

  if (!open) return null;

  const routedDept = routeDepartmentForCategory(category);
  const baselineDays = config.etrBaselinesDays[category][severity];
  const slaHours = config.slaResolutionHours[category][severity];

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
        explainabilitySummary: data.explainabilitySummary || 'Analyzed by Gemini AI.',
        teluguSummary: data.teluguSummary,
        suggestedActions: Array.isArray(data.suggestedActions) ? data.suggestedActions : [],
        confidenceLabel: data.confidenceLabel || 'High',
        source: 'gemini',
      });
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to reach Gemini AI triage endpoint.');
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
      setFormError('Please specify the street or locality.');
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

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="issue-title" className="block text-xs font-medium text-slate-700 mb-1">
                Issue Title (English or Telugu)
              </label>
              <input
                id="issue-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Drinking water pipe leaking near Ward 14 school"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label htmlFor="issue-lang" className="block text-xs font-medium text-slate-700 mb-1">
                Submission Language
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
            <label htmlFor="issue-description" className="block text-xs font-medium text-slate-700 mb-1">
              Detailed Description
            </label>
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="issue-locality" className="block text-xs font-medium text-slate-700 mb-1">
                Street / Locality Landmark
              </label>
              <input
                id="issue-locality"
                type="text"
                value={locality}
                onChange={(e) => setLocality(e.target.value)}
                placeholder="e.g., Patamata 2nd Lane, Near Market"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label htmlFor="issue-ward" className="block text-xs font-medium text-slate-700 mb-1">
                Ward / Village
              </label>
              <input
                id="issue-ward"
                type="text"
                value={ward}
                onChange={(e) => setWard(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label htmlFor="issue-muni" className="block text-xs font-medium text-slate-700 mb-1">
                Municipality / Mandal
              </label>
              <input
                id="issue-muni"
                type="text"
                value={municipality}
                onChange={(e) => setMunicipality(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label htmlFor="issue-district" className="block text-xs font-medium text-slate-700 mb-1">
                District
              </label>
              <input
                id="issue-district"
                type="text"
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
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

          {/* Transparent Routing + Separate ETR & SLA Preview */}
          <div className="border-t border-slate-200 pt-4 text-xs text-slate-600 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <span className="text-slate-500">Auto-Routed Department</span>
              <p className="font-semibold text-slate-900 mt-0.5">{routedDept}</p>
            </div>
            <div>
              <span className="text-slate-500">Illustrative ETR Baseline</span>
              <p className="font-mono font-semibold text-blue-800 tabular-nums mt-0.5">
                ~{baselineDays} {baselineDays === 1 ? 'day' : 'days'} (adjusted by workload)
              </p>
            </div>
            <div>
              <span className="text-slate-500">Official SLA Target</span>
              <p className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                {slaHours} hours resolution
              </p>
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
