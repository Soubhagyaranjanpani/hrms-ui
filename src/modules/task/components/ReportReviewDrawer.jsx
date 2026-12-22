import React, { useState, useEffect } from 'react';
import { FaTimes, FaCheck, FaBan, FaDownload, FaExternalLinkAlt } from 'react-icons/fa';
import { taskApi } from '../api/taskApi';
import { cleanPersonName } from '../../../Task/taskAccess';
import { toast } from '../../../components/Toast';

/**
 * Clean Manager Report Review Drawer (Section 5):
 * Supports Approve, Request Changes, Reject (reason required), Quality Rating & Attachment Download.
 */
export default function ReportReviewDrawer({
  report,
  canReview = false,
  onClose,
  onReviewed,
  onDownloadProof,
}) {
  const [rating, setRating] = useState('MEDIUM');
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    setRating('MEDIUM');
    setFeedback('');
    setErr('');
    setBusy(false);
  }, [report?.id]);

  if (!report) return null;

  const isPending = !report.isDraft && report.status === 'SUBMITTED';

  const submitDecision = async (approved, decisionLabel) => {
    setErr('');
    if (!approved && !feedback.trim()) {
      setErr('Feedback/reason is required when rejecting or requesting changes.');
      return;
    }
    setBusy(true);
    try {
      await taskApi.reviewDailyReport(report.id, {
        approved,
        decision: decisionLabel,
        feedback: feedback.trim() || (approved ? 'Approved' : ''),
        rating: approved ? rating : undefined,
      });
      toast.success(
        approved ? 'Report Approved' : 'Report Returned',
        approved ? 'Task progress and employee performance updated.' : 'Employee notified to revise and resubmit.'
      );
      onReviewed?.();
      onClose?.();
    } catch (error) {
      const msg = error?.message || 'Unable to submit review';
      setErr(msg);
      toast.error('Review Failed', msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="cu-drawer-backdrop" onClick={onClose}>
      <div className="cu-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="cu-drawer-head">
          <div>
            <span className="cu-code-pill">{report.taskCode || `TSK-${report.taskId}`}</span>
            <h3 style={{ margin: '4px 0 0', fontSize: 15, fontWeight: 700 }}>{report.taskTitle}</h3>
          </div>
          <button type="button" className="cu-icon-btn" onClick={onClose} aria-label="Close">
            <FaTimes size={12} />
          </button>
        </div>

        <div className="cu-drawer-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, fontSize: 12.5 }}>
            <div style={{ padding: 8, borderRadius: 8, border: '1px solid #E2E8F0' }}>
              <div style={{ fontSize: 11, color: '#64748B' }}>Employee</div>
              <div style={{ fontWeight: 600 }}>{cleanPersonName(report.employeeName) || '—'}</div>
            </div>
            <div style={{ padding: 8, borderRadius: 8, border: '1px solid #E2E8F0' }}>
              <div style={{ fontSize: 11, color: '#64748B' }}>Report Date / Day #</div>
              <div style={{ fontWeight: 600 }}>{report.reportDate} · Day {report.dayNumber || 1}</div>
            </div>
            <div style={{ padding: 8, borderRadius: 8, border: '1px solid #E2E8F0' }}>
              <div style={{ fontSize: 11, color: '#64748B' }}>Prev Approved → Submitted</div>
              <div style={{ fontWeight: 700, color: '#2563EB' }}>
                {report.taskApprovedProgress ?? 0}% → {report.completionPercentage ?? 0}%
              </div>
            </div>
            <div style={{ padding: 8, borderRadius: 8, border: '1px solid #E2E8F0' }}>
              <div style={{ fontSize: 11, color: '#64748B' }}>Hours Logged</div>
              <div style={{ fontWeight: 600 }}>{report.hoursWorked ?? 0}h</div>
            </div>
          </div>

          <div style={{ fontSize: 13 }}>
            <div style={{ fontWeight: 600, color: '#475569', marginBottom: 4 }}>Work Description</div>
            <div style={{ padding: 10, borderRadius: 8, background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
              {report.workDescription || report.completedWork || '—'}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 12.5 }}>
            <div style={{ padding: 8, borderRadius: 8, background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
              <div style={{ fontWeight: 600, color: '#475569', marginBottom: 2 }}>Pending Work</div>
              <div>{report.remainingWork || '—'}</div>
            </div>
            <div style={{ padding: 8, borderRadius: 8, background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
              <div style={{ fontWeight: 600, color: '#475569', marginBottom: 2 }}>Blockers</div>
              <div>{report.blockers || 'None'}</div>
            </div>
          </div>

          {report.tomorrowPlan && (
            <div style={{ padding: 8, borderRadius: 8, background: '#F8FAFC', border: '1px solid #E2E8F0', fontSize: 12.5 }}>
              <div style={{ fontWeight: 600, color: '#475569', marginBottom: 2 }}>Tomorrow&apos;s Plan</div>
              <div>{report.tomorrowPlan}</div>
            </div>
          )}

          {(report.hasProofFile || report.proofLink) && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {report.hasProofFile && (
                <button
                  type="button"
                  className="cu-btn cu-btn-outline cu-btn-sm"
                  onClick={() => onDownloadProof?.(report.id, report.proofFileName)}
                >
                  <FaDownload size={10} /> {report.proofFileName || 'Download Attachment'}
                </button>
              )}
              {report.proofLink && (
                <a
                  href={report.proofLink}
                  target="_blank"
                  rel="noreferrer"
                  className="cu-btn cu-btn-outline cu-btn-sm"
                >
                  <FaExternalLinkAlt size={10} /> Open Work Link
                </a>
              )}
            </div>
          )}

          {report.reviewFeedback && !isPending && (
            <div style={{ padding: 10, borderRadius: 8, background: '#F0FDF4', border: '1px solid #BBF7D0', fontSize: 12.5 }}>
              <strong>Review Feedback ({cleanPersonName(report.reviewedByName) || 'Manager'}):</strong>{' '}
              {report.reviewFeedback}
            </div>
          )}

          {canReview && isPending && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, borderTop: '1px solid #E2E8F0', paddingTop: 12 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: '#334155', display: 'block', marginBottom: 4 }}>
                  Quality Rating (for Approval)
                </label>
                <select
                  className="cu-select"
                  style={{ width: '100%' }}
                  value={rating}
                  onChange={(e) => setRating(e.target.value)}
                >
                  <option value="HIGH">High (3/3) — Exceeds expectations</option>
                  <option value="MEDIUM">Medium (2/3) — Meets expectations</option>
                  <option value="LOW">Low (1/3) — Needs improvement</option>
                </select>
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: '#334155', display: 'block', marginBottom: 4 }}>
                  Manager Feedback / Reason (required for Reject / Request Changes)
                </label>
                <textarea
                  rows={3}
                  className="cu-input"
                  style={{ height: 'auto', padding: 8, width: '100%' }}
                  placeholder="Enter review feedback or correction details…"
                  value={feedback}
                  onChange={(e) => setFeedback(e.target.value)}
                />
              </div>
              {err && (
                <div style={{ padding: 8, borderRadius: 6, background: '#FEF2F2', color: '#991B1B', fontSize: 12 }}>
                  {err}
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="cu-btn cu-btn-outline cu-btn-sm"
                  style={{ color: '#D97706', borderColor: '#FDE68A' }}
                  disabled={busy}
                  onClick={() => submitDecision(false, 'CHANGES_REQUESTED')}
                >
                  Request Changes
                </button>
                <button
                  type="button"
                  className="cu-btn cu-btn-outline cu-btn-sm"
                  style={{ color: '#DC2626', borderColor: '#FECACA' }}
                  disabled={busy}
                  onClick={() => submitDecision(false, 'REJECTED')}
                >
                  <FaBan size={10} /> Reject
                </button>
                <button
                  type="button"
                  className="cu-btn cu-btn-success cu-btn-sm"
                  disabled={busy}
                  onClick={() => submitDecision(true, 'APPROVED')}
                >
                  <FaCheck size={10} /> Approve
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
