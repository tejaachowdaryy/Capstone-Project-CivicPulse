import React, { useState } from 'react';
import {
  ArrowLeft,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldAlert,
  ArrowUpRight,
  RotateCcw,
  Printer,
} from 'lucide-react';
import type { Complaint } from '../types/civic';
import { useCivicStore } from '../context/CivicStore';
import { formatCivicDate, formatRemainingTime } from '../engines/etrEngine';
import { getAdminLevelLabel } from '../engines/escalationEngine';
import { t } from '../i18n/translations';
import { EvidenceImage } from './EvidenceImage';
import { VoiceAudioInput } from './VoiceAudioInput';

interface Props {
  complaint: Complaint;
  onBack: () => void;
}

function severityTextClass(severity: Complaint['severity']): string {
  switch (severity) {
    case 'Critical':
      return 'text-red-700 font-semibold';
    case 'High':
      return 'text-amber-700 font-semibold';
    case 'Medium':
      return 'text-blue-700 font-semibold';
    case 'Low':
      return 'text-slate-700 font-medium';
  }
}

function delayTextClass(delay: Complaint['delayStatus']): string {
  switch (delay) {
    case 'Overdue':
      return 'text-red-700 font-semibold';
    case 'At risk of delay':
      return 'text-amber-700 font-semibold';
    case 'On track':
      return 'text-emerald-700 font-semibold';
  }
}

export const ComplaintTrackingView: React.FC<Props> = ({ complaint, onBack }) => {
  const {
    language,
    viewerRole,
    activeCitizen,
    escalations,
    citizenRequestEscalation,
    submitCitizenFeedback,
    reopenComplaint,
  } = useCivicStore();

  const isComplaintOwner =
    viewerRole === 'citizen' &&
    (complaint.citizenId === activeCitizen.citizenId ||
      (Boolean(activeCitizen.uid) && complaint.ownerUid === activeCitizen.uid));

  const [showEscalateForm, setShowEscalateForm] = useState(false);
  const [escalationReason, setEscalationReason] = useState('');
  const [escalationError, setEscalationError] = useState('');

  const [rating, setRating] = useState(5);
  const [feedbackComment, setFeedbackComment] = useState('');
  const [showReopenForm, setShowReopenForm] = useState(false);
  const [reopenReason, setReopenReason] = useState('');

  const complaintEscalations = escalations.filter((e) => e.complaintId === complaint.complaintId);
  const etrExceedsSla =
    complaint.status !== 'Resolved' &&
    complaint.status !== 'Closed' &&
    new Date(complaint.etrDate).getTime() > new Date(complaint.slaResolutionDeadline).getTime();

  const handleRequestEscalation = (e: React.FormEvent) => {
    e.preventDefault();
    if (escalationReason.trim().length < 5) {
      setEscalationError('Please provide a clear reason (at least 5 characters).');
      return;
    }
    citizenRequestEscalation(complaint.complaintId, escalationReason.trim());
    setEscalationReason('');
    setEscalationError('');
    setShowEscalateForm(false);
  };

  const handleConfirmResolution = (e: React.FormEvent) => {
    e.preventDefault();
    submitCitizenFeedback(complaint.complaintId, {
      confirmedResolved: true,
      rating,
      comment: feedbackComment.trim(),
    });
    setFeedbackComment('');
  };

  const handleReopen = (e: React.FormEvent) => {
    e.preventDefault();
    if (reopenReason.trim().length < 5) return;
    reopenComplaint(complaint.complaintId, reopenReason.trim());
    setReopenReason('');
    setShowReopenForm(false);
  };

  return (
    <div className="space-y-6">
      {/* Print-only Official Receipt Banner */}
      <div className="hidden print:block border-b-2 border-slate-900 pb-3 mb-4">
        <p className="text-xs font-mono uppercase tracking-wider text-slate-600">
          CivicPulse — Official Public Grievance Acknowledgement Receipt
        </p>
        <p className="text-sm font-semibold text-slate-900 mt-1">
          Reference: {complaint.complaintId} · Generated {formatCivicDate(new Date().toISOString(), true)}
        </p>
      </div>

      {/* Top Return & Actions Row */}
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 hover:text-[#0B2A4A] transition-colors whitespace-nowrap min-h-[40px]"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to Grievance List
        </button>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap min-h-[40px]"
          >
            <Printer className="w-4 h-4" aria-hidden="true" />
            Print Official Receipt
          </button>
          {isComplaintOwner && complaint.status !== 'Resolved' && complaint.status !== 'Closed' && (
            <button
              type="button"
              onClick={() => setShowEscalateForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-amber-800 bg-amber-50 border border-amber-300 rounded-md hover:bg-amber-100 transition-colors whitespace-nowrap min-h-[40px]"
            >
              <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
              {t(language, 'requestEscalation')}
            </button>
          )}
          {isComplaintOwner && complaint.status === 'Resolved' && (
            <button
              type="button"
              onClick={() => setShowReopenForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              {t(language, 'reopenComplaint')}
            </button>
          )}
        </div>
      </div>

      {/* Citizen Request Escalation Drawer */}
      {showEscalateForm && (
        <form
          onSubmit={handleRequestEscalation}
          className="bg-amber-50/70 border border-amber-200 rounded-lg p-5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Request Escalation to Senior Authority
            </h2>
            <span className="text-xs text-slate-600">
              Current level: {getAdminLevelLabel(complaint.escalationLevel, language)}
            </span>
          </div>
          <div>
            <label
              htmlFor="citizen-escalation-reason"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Reason for requesting intervention (mandatory)
            </label>
            <textarea
              id="citizen-escalation-reason"
              rows={2}
              value={escalationReason}
              onChange={(e) => setEscalationReason(e.target.value)}
              placeholder="Explain why this complaint requires higher-level intervention (e.g., unattended beyond target, safety risk worsening)..."
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <div className="mt-2">
              <VoiceAudioInput
                language={language}
                variant="compact"
                compactLabel="Dictate Escalation Reason"
                onTranscriptReady={(text) =>
                  setEscalationReason((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text))
                }
              />
            </div>
            {escalationError && <p className="text-xs text-red-700 mt-1">{escalationError}</p>}
          </div>
          <div className="flex items-center gap-3">
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors"
            >
              Submit Escalation Request
            </button>
            <button
              type="button"
              onClick={() => setShowEscalateForm(false)}
              className="px-3 py-2 text-sm text-slate-600 hover:text-slate-900"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Reopen Form */}
      {showReopenForm && (
        <form
          onSubmit={handleReopen}
          className="bg-slate-50 border border-slate-300 rounded-lg p-5 space-y-3"
        >
          <h2 className="text-sm font-semibold text-slate-900">Reopen Resolved Complaint</h2>
          <div>
            <label htmlFor="reopen-reason" className="block text-xs font-medium text-slate-700 mb-1">
              Reason issue is not fully resolved
            </label>
            <textarea
              id="reopen-reason"
              rows={2}
              value={reopenReason}
              onChange={(e) => setReopenReason(e.target.value)}
              placeholder="Describe what remains incomplete..."
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <div className="mt-2">
              <VoiceAudioInput
                language={language}
                variant="compact"
                compactLabel="Dictate Reopen Reason"
                onTranscriptReady={(text) =>
                  setReopenReason((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text))
                }
              />
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
            >
              Confirm Reopen & Recalculate ETR
            </button>
            <button
              type="button"
              onClick={() => setShowReopenForm(false)}
              className="px-3 py-2 text-sm text-slate-600 hover:text-slate-900"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Critical Public Safety Flag Banner */}
      {complaint.requiresImmediateSafetyReview &&
        complaint.status !== 'Resolved' &&
        complaint.status !== 'Closed' && (
          <div className="bg-red-50/70 border border-red-200 rounded-lg px-5 py-4 flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-red-800">
                Immediate Public Safety Review Flagged
              </p>
              <p className="text-sm text-red-700">
                This complaint involves a critical public health or safety hazard and was escalated
                immediately to senior officers without waiting for normal SLA expiry.
              </p>
            </div>
          </div>
        )}

      {/* Delay Warning Banner (when At risk of delay or Overdue) */}
      {(complaint.delayStatus === 'Overdue' ||
        complaint.delayStatus === 'At risk of delay' ||
        etrExceedsSla) &&
        complaint.status !== 'Resolved' &&
        complaint.status !== 'Closed' && (
          <div
            className={`rounded-lg px-5 py-4 border flex items-start gap-3 ${
              complaint.delayStatus === 'Overdue'
                ? 'bg-red-50/60 border-red-200'
                : 'bg-amber-50/70 border-amber-200'
            }`}
          >
            <AlertTriangle
              className={`w-5 h-5 shrink-0 mt-0.5 ${
                complaint.delayStatus === 'Overdue' ? 'text-red-700' : 'text-amber-700'
              }`}
              aria-hidden="true"
            />
            <div className="space-y-0.5">
              <p
                className={`text-sm font-semibold ${
                  complaint.delayStatus === 'Overdue' ? 'text-red-800' : 'text-amber-900'
                }`}
              >
                Delay Warning: {complaint.delayStatus}
              </p>
              <p className="text-sm text-slate-700">
                {etrExceedsSla
                  ? 'The current Estimated Time to Resolve (ETR) exceeds the configured official SLA resolution deadline. Escalation monitoring has been activated for senior workload intervention.'
                  : 'This complaint has passed or is approaching its configured SLA deadline.'}
              </p>
            </div>
          </div>
        )}

      {/* Primary Complaint Overview Sheet */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {/* Header Summary */}
        <div className="p-6 space-y-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            <span className="font-mono font-semibold text-slate-900">{complaint.complaintId}</span>
            <span aria-hidden="true">·</span>
            <span>{complaint.category}</span>
            <span aria-hidden="true">·</span>
            <span className={severityTextClass(complaint.severity)}>
              {complaint.severity} Severity
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-medium text-slate-800">{complaint.status}</span>
            <span aria-hidden="true">·</span>
            <span className={delayTextClass(complaint.delayStatus)}>{complaint.delayStatus}</span>
            {complaint.isDemoData && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-slate-500">DEMO DATA</span>
              </>
            )}
          </div>

          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            {complaint.title}
          </h1>

          <p className="text-sm text-slate-700 max-w-4xl leading-relaxed">
            {complaint.description}
          </p>
        </div>

        {/* Complete Structured Metadata Grid */}
        <div className="border-t border-slate-200 px-6 py-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 bg-slate-50/50">
          <div>
            <p className="text-xs text-slate-500">{t(language, 'reportedBy')}</p>
            <p className="text-sm font-semibold text-slate-900 mt-0.5">{complaint.citizenName}</p>
            <p className="text-xs font-mono text-slate-500 mt-0.5">{complaint.citizenId}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">{t(language, 'submittedOn')}</p>
            <p className="text-sm font-medium text-slate-900 tabular-nums mt-0.5">
              {formatCivicDate(complaint.submittedAt, true)}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              {complaint.ward}, {complaint.municipality}
              {complaint.pincode ? (
                <span className="ml-1.5 font-mono text-[#0B2A4A]">· PIN {complaint.pincode}</span>
              ) : null}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">{t(language, 'assignedDept')}</p>
            <p className="text-sm font-semibold text-slate-900 mt-0.5">{complaint.department}</p>
            <p className="text-xs text-slate-500 mt-0.5">
              {complaint.locality} ({complaint.district})
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">{t(language, 'assignedOfficer')}</p>
            {complaint.assignedOfficerName ? (
              <>
                <p className="text-sm font-semibold text-slate-900 mt-0.5">
                  {complaint.assignedOfficerName}
                </p>
                <p className="text-xs text-slate-600 mt-0.5">
                  {complaint.assignedOfficerDesignation}
                </p>
              </>
            ) : (
              <p className="text-sm text-amber-700 font-medium mt-0.5">Pending Officer Assignment</p>
            )}
            <p className="text-xs text-slate-500 mt-1">
              {t(language, 'fieldStaff')}:{' '}
              <span className="text-slate-800 font-medium">
                {complaint.fieldStaffName || 'Not yet dispatched'}
              </span>
            </p>
          </div>
        </div>

        {/* Priority Score + Escalation Level + Latest Official Update */}
        <div className="border-t border-slate-200 px-6 py-5 grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div>
            <p className="text-xs text-slate-500">Priority Score & Explanation</p>
            <p className="text-lg font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
              {complaint.priorityScore} / 100
            </p>
            <p className="text-xs text-slate-600 mt-1">{complaint.priorityExplanation}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">{t(language, 'escalationLevel')}</p>
            <p className="text-sm font-semibold text-slate-900 mt-0.5">
              {getAdminLevelLabel(complaint.escalationLevel, language)}
            </p>
            <p className="text-xs text-slate-600 mt-1">
              {complaint.isEscalated
                ? `${complaintEscalations.length} recorded escalation ${
                    complaintEscalations.length === 1 ? 'event' : 'events'
                  } in hierarchy`
                : 'Normal ward workflow — no escalation active'}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Latest Official Update</p>
            <p className="text-sm text-slate-800 mt-0.5">{complaint.latestUpdate}</p>
            {complaint.onHoldReason && (
              <p className="text-xs text-amber-800 mt-1 font-medium">
                Hold dependency: {complaint.onHoldReason}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* SEPARATE ETR vs OFFICIAL SLA COMPARISON PANEL */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left 7 cols: Dynamic ETR (Indicative Estimate) */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {t(language, 'etrHeading')}
                </h2>
                <p className="text-xs text-slate-500">
                  {complaint.etrIsIllustrative
                    ? 'Indicative Estimate — Illustrative Demo Configuration (Not an official SLA commitment)'
                    : 'Indicative Operational Estimate (Predicts when work may finish)'}
                </p>
              </div>
              <span className="text-xs font-mono text-slate-600 tabular-nums">
                Quality: <strong className="text-slate-900">{complaint.etrQuality}</strong>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
              <div>
                <p className="text-xs text-slate-500">Estimated Resolution Date</p>
                <p className="text-xl font-semibold text-blue-800 tabular-nums mt-0.5">
                  {formatCivicDate(complaint.etrDate)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">{t(language, 'expectedRemaining')}</p>
                <p className="text-xl font-semibold text-slate-900 tabular-nums mt-0.5">
                  {formatRemainingTime(complaint.etrHoursRemaining, language)}
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 space-y-2">
              <p className="text-xs font-semibold text-slate-700">Factors Affecting This Estimate</p>
              <ul className="space-y-1.5 text-sm text-slate-700 list-disc pl-5">
                {complaint.etrFactors.map((factor, idx) => (
                  <li key={idx}>{factor}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-1.5">
            <p className="text-xs text-slate-500 tabular-nums">
              {t(language, 'lastRecalculated')}:{' '}
              <span className="font-mono text-slate-700">
                {formatCivicDate(complaint.etrLastRecalculatedAt, true)}
              </span>
            </p>
            <p className="text-xs text-slate-500 leading-relaxed">
              {t(language, 'etrDisclaimer')}
            </p>
          </div>
        </div>

        {/* Right 5 cols: Official SLA Deadlines (Strictly Separate) */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {t(language, 'slaHeading')}
              </h2>
              <p className="text-xs text-slate-500">
                Official Configured Service Deadline (Distinct from Dynamic ETR)
              </p>
            </div>

            <div className="space-y-4 pt-2 border-t border-slate-200">
              <div>
                <p className="text-xs text-slate-500">Official SLA Resolution Deadline</p>
                <p className="text-xl font-semibold text-slate-900 tabular-nums mt-0.5">
                  {formatCivicDate(complaint.slaResolutionDeadline, true)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Official SLA Acknowledgement Target</p>
                <p className="text-sm font-medium text-slate-800 tabular-nums mt-0.5">
                  {formatCivicDate(complaint.slaResponseDeadline, true)}
                </p>
              </div>
              <div className="pt-3 border-t border-slate-200">
                <p className="text-xs text-slate-500">Schedule Status vs SLA</p>
                <p className={`text-base mt-0.5 ${delayTextClass(complaint.delayStatus)}`}>
                  {complaint.delayStatus}
                </p>
                <p className="text-xs text-slate-600 mt-1">
                  {etrExceedsSla
                    ? 'Current ETR extends past the official SLA deadline; escalation oversight is required.'
                    : 'Current ETR falls within or matches the configured service target.'}
                </p>
              </div>
            </div>
          </div>

          {complaint.aiTriage && (
            <div className="pt-4 border-t border-slate-200 space-y-1.5">
              <p className="text-xs font-semibold text-slate-700">
                Gemini AI Explainability Summary
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">
                {language === 'te' && complaint.aiTriage.teluguSummary
                  ? complaint.aiTriage.teluguSummary
                  : complaint.aiTriage.explainabilitySummary}
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Evidence & Resolution Photographs */}
      {(complaint.evidencePhotos.length > 0 || complaint.resolutionPhotos.length > 0) && (
        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">
            {t(language, 'evidenceHeading')}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {complaint.evidencePhotos.map((src, i) => (
              <EvidenceImage
                key={`ev-${i}`}
                src={src}
                alt={`Submitted field evidence ${i + 1} for ${complaint.complaintId}`}
                caption={`Submitted Citizen Field Evidence (${formatCivicDate(complaint.submittedAt)})`}
              />
            ))}
            {complaint.resolutionPhotos.map((src, i) => (
              <EvidenceImage
                key={`res-${i}`}
                src={src}
                alt={`Resolution proof ${i + 1} for ${complaint.complaintId}`}
                caption={`Official Post-Repair Resolution Evidence (${
                  complaint.resolvedAt ? formatCivicDate(complaint.resolvedAt) : 'Verified'
                })`}
              />
            ))}
          </div>
        </section>
      )}

      {/* Citizen Confirmation & Feedback Section (Visible when Resolved or Closed) */}
      {(complaint.status === 'Resolved' || complaint.status === 'Closed') && (
        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-700" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900">
              {t(language, 'confirmResolution')}
            </h2>
          </div>

          {complaint.citizenFeedback ? (
            <div className="space-y-1 text-sm text-slate-700">
              <p className="font-medium text-emerald-800">
                Resolution Confirmed by {complaint.citizenName} · Rating:{' '}
                <span className="font-mono">{complaint.citizenFeedback.rating}/5</span>
              </p>
              <p>{complaint.citizenFeedback.comment || 'No additional comment.'}</p>
              <p className="text-xs text-slate-500 tabular-nums">
                Recorded on {formatCivicDate(complaint.citizenFeedback.submittedAt, true)}
              </p>
            </div>
          ) : isComplaintOwner ? (
            <form onSubmit={handleConfirmResolution} className="space-y-4 max-w-2xl">
              <div>
                <label htmlFor="feedback-rating" className="block text-xs font-medium text-slate-700 mb-1">
                  Service Quality Rating (1–5)
                </label>
                <select
                  id="feedback-rating"
                  value={rating}
                  onChange={(e) => setRating(Number(e.target.value))}
                  className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value={5}>5 — Fully Resolved & Satisfactory</option>
                  <option value={4}>4 — Resolved with Minor Delay</option>
                  <option value={3}>3 — Acceptable Work Quality</option>
                  <option value={2}>2 — Needs Follow-up</option>
                  <option value={1}>1 — Unsatisfactory</option>
                </select>
              </div>
              <div>
                <label htmlFor="feedback-comment" className="block text-xs font-medium text-slate-700 mb-1">
                  Citizen Feedback Comment
                </label>
                <textarea
                  id="feedback-comment"
                  rows={2}
                  value={feedbackComment}
                  onChange={(e) => setFeedbackComment(e.target.value)}
                  placeholder="Share confirmation of work quality or remaining concerns..."
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <div className="mt-2">
                  <VoiceAudioInput
                    language={language}
                    variant="compact"
                    compactLabel="Dictate Feedback"
                    onTranscriptReady={(text) =>
                      setFeedbackComment((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text))
                    }
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 transition-colors"
                >
                  Confirm Work Completed & Close
                </button>
                <button
                  type="button"
                  onClick={() => setShowReopenForm(true)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
                >
                  Not Resolved — Reopen Issue
                </button>
              </div>
            </form>
          ) : (
            <p className="text-sm text-slate-600">
              Awaiting citizen confirmation and service feedback from {complaint.citizenName}.
            </p>
          )}
        </section>
      )}

      {/* Chronological Timeline + ETR Change History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Complete Chronological Status & Escalation Timeline */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">
            {t(language, 'timelineHeading')}
          </h2>
          <ol className="divide-y divide-slate-200">
            {complaint.timeline.map((ev) => (
              <li key={ev.id} className="py-4 first:pt-0 last:pb-0 space-y-1">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900">{ev.title}</p>
                  <time className="text-xs font-mono text-slate-500 tabular-nums">
                    {formatCivicDate(ev.timestamp, true)}
                  </time>
                </div>
                <p className="text-sm text-slate-700">{ev.description}</p>
                <p className="text-xs text-slate-500">
                  Actor: <span className="text-slate-700 font-medium">{ev.actorName}</span> ·{' '}
                  {ev.actorRole}
                </p>
                {ev.metadata?.fromLevel && ev.metadata?.toLevel && (
                  <div className="mt-2 pt-2 border-t border-slate-100 text-xs text-slate-700 space-y-0.5">
                    <p>
                      <span className="text-slate-500">Escalation Path:</span>{' '}
                      <strong>
                        {getAdminLevelLabel(ev.metadata.fromLevel)} →{' '}
                        {getAdminLevelLabel(ev.metadata.toLevel)}
                      </strong>
                    </p>
                    {ev.metadata.receivingOfficerName && (
                      <p>
                        <span className="text-slate-500">Receiving Officer:</span>{' '}
                        {ev.metadata.receivingOfficerName}
                      </p>
                    )}
                    {ev.metadata.escalationReason && (
                      <p>
                        <span className="text-slate-500">Reason:</span>{' '}
                        {ev.metadata.escalationReason}
                      </p>
                    )}
                    {ev.metadata.currentAction && (
                      <p>
                        <span className="text-slate-500">Current Action:</span>{' '}
                        {ev.metadata.currentAction}
                      </p>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ol>
        </section>

        {/* ETR Change History (Preserves Every Previous Estimate) */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-slate-500" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900">
              {t(language, 'etrHistoryHeading')}
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Every recalculation retains the previous estimate and explains why it changed.
          </p>
          <ol className="divide-y divide-slate-200">
            {complaint.etrHistory.map((entry) => (
              <li key={entry.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">{entry.triggeredBy}</span>
                  <time className="text-xs font-mono text-slate-500 tabular-nums">
                    {formatCivicDate(entry.timestamp, true)}
                  </time>
                </div>
                <p className="text-xs font-mono text-slate-700 tabular-nums">
                  {entry.previousEtrDate ? (
                    <>
                      {formatCivicDate(entry.previousEtrDate, true)}
                      {entry.previousHoursRemaining !== null
                        ? ` (${entry.previousHoursRemaining}h)`
                        : ''}{' '}
                      →{' '}
                      <strong className="text-blue-800">
                        {formatCivicDate(entry.newEtrDate, true)} ({entry.newHoursRemaining}h)
                      </strong>
                    </>
                  ) : (
                    <>
                      Initial:{' '}
                      <strong className="text-blue-800">
                        {formatCivicDate(entry.newEtrDate, true)} ({entry.newHoursRemaining}h)
                      </strong>
                    </>
                  )}{' '}
                  · {entry.quality}
                </p>
                <p className="text-xs text-slate-600">{entry.reason}</p>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
};
