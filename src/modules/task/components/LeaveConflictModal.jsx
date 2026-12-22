import React, { useState } from 'react';
import { FaCalendarTimes, FaTimes, FaCheck, FaUserEdit } from 'react-icons/fa';
import { formatDisplayDate } from '../utils/taskUiHelpers';

/**
 * Interactive popup triggered when assigning a task to an employee whose approved leave
 * overlaps the planned task schedule. Displays exact working-day calculations from the backend
 * TaskDeadlineCalculationService and offers the 4 required actions.
 */
export default function LeaveConflictModal({
  overlapData,
  onApplySuggestedExtension,
  onKeepOriginalDeadline,
  onSelectAnotherEmployee,
  onCancel,
  busy = false,
}) {
  const [keepMode, setKeepMode] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonErr, setReasonErr] = useState('');

  if (!overlapData) return null;

  const handleKeepSubmit = () => {
    if (!reason.trim()) {
      setReasonErr('Please provide a justification to keep the original deadline.');
      return;
    }
    setReasonErr('');
    onKeepOriginalDeadline?.(reason.trim());
  };

  return (
    <div className="cu-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="leave-conflict-title">
      <div className="cu-modal" style={{ maxWidth: 540 }}>
        <div className="cu-modal-head" style={{ background: '#FFFBEB', borderBottomColor: '#FDE68A' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FaCalendarTimes color="#D97706" size={16} />
            <h3 id="leave-conflict-title" style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#92400E' }}>
              Employee Leave Detected
            </h3>
          </div>
          <button type="button" className="cu-icon-btn" onClick={onCancel} aria-label="Close">
            <FaTimes size={12} />
          </button>
        </div>

        <div className="cu-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: 8,
              fontSize: 12.5,
              background: '#F8FAFC',
              padding: 12,
              borderRadius: 8,
              border: '1px solid #E2E8F0',
            }}
          >
            <div>
              <div style={{ color: '#64748B', fontSize: 11 }}>Employee</div>
              <div style={{ fontWeight: 700, color: '#0F172A' }}>{overlapData.employeeName || 'Selected Employee'}</div>
            </div>
            <div>
              <div style={{ color: '#64748B', fontSize: 11 }}>Task Duration</div>
              <div style={{ fontWeight: 700, color: '#0F172A' }}>
                {overlapData.totalScheduledWorkingDays ?? 0} Working Days ({overlapData.plannedWorkingHours ?? 0}h)
              </div>
            </div>
            <div>
              <div style={{ color: '#64748B', fontSize: 11 }}>Approved Leave</div>
              <div style={{ fontWeight: 700, color: '#B45309' }}>
                {overlapData.approvedLeaveDays ?? 0} Working Days ({overlapData.leaveOverlapHours ?? 0}h)
              </div>
            </div>
            <div>
              <div style={{ color: '#64748B', fontSize: 11 }}>Available Working Days</div>
              <div style={{ fontWeight: 700, color: '#DC2626' }}>
                {overlapData.availableWorkingDays ?? 0} ({overlapData.availableWorkingHours ?? 0}h)
              </div>
            </div>
            <div>
              <div style={{ color: '#64748B', fontSize: 11 }}>Original Deadline</div>
              <div style={{ fontWeight: 600 }}>{formatDisplayDate(overlapData.originalEndDate)}</div>
            </div>
            <div>
              <div style={{ color: '#64748B', fontSize: 11 }}>Suggested Deadline</div>
              <div style={{ fontWeight: 700, color: '#2563EB' }}>
                {formatDisplayDate(overlapData.suggestedDeadline)}
              </div>
            </div>
          </div>

          <div
            style={{
              padding: '10px 12px',
              borderRadius: 8,
              background: '#EFF6FF',
              border: '1px solid #BFDBFE',
              fontSize: 12.5,
              color: '#1E3A8A',
            }}
          >
            {overlapData.summaryMessage ||
              `This employee has ${overlapData.approvedLeaveDays ?? 0} approved leave day(s) during the selected task period. Extend the deadline to preserve planned working duration.`}
          </div>

          {Array.isArray(overlapData.leaveSegments) && overlapData.leaveSegments.length > 0 && (
            <div style={{ fontSize: 12, color: '#475569' }}>
              <strong>Overlapping Leave Details:</strong>
              <ul style={{ margin: '4px 0 0 18px', padding: 0 }}>
                {overlapData.leaveSegments.map((seg, i) => (
                  <li key={`${seg.leaveId || i}`}>
                    {seg.leaveType}: {formatDisplayDate(seg.startDate)} – {formatDisplayDate(seg.endDate)}
                    {seg.halfDay ? ` (Half-Day${seg.halfDaySession ? ` · ${seg.halfDaySession}` : ''})` : ''}
                    {' '}({seg.overlappingWorkingDays} working day(s))
                  </li>
                ))}
              </ul>
            </div>
          )}

          {keepMode && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: '#334155' }}>
                Reason for Keeping Original Deadline *
              </label>
              <textarea
                rows={2}
                className="cu-input"
                style={{ height: 'auto', padding: 8 }}
                placeholder="Explain why the original deadline must be preserved despite approved leave…"
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  setReasonErr('');
                }}
              />
              {reasonErr && <span style={{ color: '#DC2626', fontSize: 11.5 }}>{reasonErr}</span>}
            </div>
          )}
        </div>

        <div className="cu-modal-foot" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="cu-btn cu-btn-outline cu-btn-sm" disabled={busy} onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className="cu-btn cu-btn-outline cu-btn-sm"
            disabled={busy}
            onClick={onSelectAnotherEmployee}
          >
            <FaUserEdit size={11} /> Select Another Employee
          </button>
          {!keepMode ? (
            <button
              type="button"
              className="cu-btn cu-btn-outline cu-btn-sm"
              style={{ borderColor: '#F59E0B', color: '#B45309' }}
              disabled={busy}
              onClick={() => setKeepMode(true)}
            >
              Keep Original Deadline
            </button>
          ) : (
            <button
              type="button"
              className="cu-btn cu-btn-outline cu-btn-sm"
              style={{ borderColor: '#D97706', color: '#92400E', fontWeight: 700 }}
              disabled={busy}
              onClick={handleKeepSubmit}
            >
              Confirm Keep Original
            </button>
          )}
          <button
            type="button"
            className="cu-btn cu-btn-primary cu-btn-sm"
            style={{ background: '#2563EB', borderColor: '#2563EB' }}
            disabled={busy}
            onClick={() => onApplySuggestedExtension?.(overlapData)}
          >
            <FaCheck size={11} /> Apply Suggested Extension
          </button>
        </div>
      </div>
    </div>
  );
}
