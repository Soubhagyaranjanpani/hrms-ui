import React from 'react';
import { FaEye, FaPaperclip, FaExternalLinkAlt } from 'react-icons/fa';
import { cleanPersonName } from '../../../Task/taskAccess';

const STATUS_STYLES = {
  DRAFT: { bg: '#F1F5F9', color: '#475569', label: 'DRAFT' },
  SUBMITTED: { bg: '#FEF3C7', color: '#92400E', label: 'SUBMITTED' },
  APPROVED: { bg: '#DCFCE7', color: '#166534', label: 'APPROVED' },
  REJECTED: { bg: '#FEE2E2', color: '#991B1B', label: 'CHANGES_REQUESTED' },
  CHANGES_REQUESTED: { bg: '#FEE2E2', color: '#991B1B', label: 'CHANGES_REQUESTED' },
};

/**
 * Compact Manager & Employee Daily Report Table (Section 5) with sticky headers.
 */
export default function DailyReportTable({
  reports = [],
  onSelectReport,
  canReviewReport,
  onDownloadProof,
}) {
  return (
    <div className="cu-table-wrap">
      <div className="cu-table-scroll">
        <table className="cu-table">
          <thead>
            <tr>
              <th>Employee</th>
              <th>Task ID</th>
              <th>Task Name</th>
              <th>Report Date</th>
              <th>Work Description</th>
              <th>Hours</th>
              <th>Prev Approved %</th>
              <th>Submitted %</th>
              <th>Proof</th>
              <th>Pending Work</th>
              <th>Blockers</th>
              <th>Status</th>
              <th style={{ textAlign: 'right' }}>Action</th>
            </tr>
          </thead>
          <tbody>
            {reports.length === 0 ? (
              <tr>
                <td colSpan={13} style={{ textAlign: 'center', padding: 24, color: '#64748B' }}>
                  No records found.
                </td>
              </tr>
            ) : (
              reports.map((r) => {
                const stKey = r.isDraft ? 'DRAFT' : (r.status || 'SUBMITTED');
                const meta = STATUS_STYLES[stKey] || STATUS_STYLES.SUBMITTED;
                const canAct = typeof canReviewReport === 'function' ? canReviewReport(r) : false;
                return (
                  <tr key={r.id}>
                    <td style={{ fontWeight: 600 }}>{cleanPersonName(r.employeeName) || '—'}</td>
                    <td><span className="cu-code-pill">{r.taskCode || `TSK-${r.taskId}`}</span></td>
                    <td style={{ maxWidth: 180, fontWeight: 500 }}>{r.taskTitle || '—'}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{r.reportDate || '—'}</td>
                    <td style={{ maxWidth: 220 }}>{r.workDescription || r.completedWork || '—'}</td>
                    <td>{r.hoursWorked ?? 0}h</td>
                    <td>{r.taskApprovedProgress ?? 0}%</td>
                    <td style={{ fontWeight: 600 }}>{r.completionPercentage ?? 0}%</td>
                    <td>
                      {r.hasProofFile ? (
                        <button
                          type="button"
                          className="cu-btn cu-btn-outline cu-btn-sm"
                          onClick={() => onDownloadProof?.(r.id, r.proofFileName)}
                          title={r.proofFileName || 'Download proof'}
                        >
                          <FaPaperclip size={10} /> File
                        </button>
                      ) : r.proofLink ? (
                        <a href={r.proofLink} target="_blank" rel="noreferrer" style={{ color: '#2563EB', fontSize: 12 }}>
                          <FaExternalLinkAlt size={10} /> Link
                        </a>
                      ) : '—'}
                    </td>
                    <td style={{ maxWidth: 150 }}>{r.remainingWork || '—'}</td>
                    <td style={{ maxWidth: 150 }}>{r.blockers || '—'}</td>
                    <td>
                      <span className="cu-status-pill" style={{ background: meta.bg, color: meta.color }}>
                        {meta.label}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="cu-btn cu-btn-outline cu-btn-sm"
                        onClick={() => onSelectReport?.(r)}
                      >
                        <FaEye size={10} /> {canAct && stKey === 'SUBMITTED' ? 'Review' : 'Details'}
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
