import React from 'react';
import { FaCalendarAlt, FaCheck, FaTimes } from 'react-icons/fa';
import { formatDisplayDate } from '../utils/taskUiHelpers';

/**
 * Popup shown when assigning/creating a task whose date range overlaps one or more
 * company/branch holidays and/or weekly offs (weekends). Tells the user exactly how many
 * holiday and weekend days overlap and offers to extend the deadline accordingly.
 */
export default function HolidayConflictModal({
  holidayDates = [],
  weeklyOffDates = [],
  originalDeadline,
  suggestedDeadline,
  extensionDays = 0,
  onExtendDeadline,
  onProceedAnyway,
  onCancel,
  busy = false,
}) {
  const holidayCount = Array.isArray(holidayDates) ? holidayDates.length : 0;
  const weeklyOffCount = Array.isArray(weeklyOffDates) ? weeklyOffDates.length : 0;
  const totalOverlap = holidayCount + weeklyOffCount;

  if (totalOverlap === 0) return null;

  const daysToExtend = extensionDays > 0 ? extensionDays : totalOverlap;
  const dayLabel = daysToExtend === 1 ? '1 day' : `${daysToExtend} days`;
  const holidayLabel = holidayCount === 1 ? '1 holiday' : `${holidayCount} holidays`;
  const weekendLabel = weeklyOffCount === 1 ? '1 weekend/weekly off' : `${weeklyOffCount} weekends/weekly offs`;

  const title =
    holidayCount > 0 && weeklyOffCount > 0
      ? 'Holiday & Weekend Detected'
      : holidayCount > 0
        ? 'Company Holiday Detected'
        : 'Weekend / Weekly Off Detected';

  const summaryParts = [];
  if (holidayCount > 0) summaryParts.push(holidayLabel);
  if (weeklyOffCount > 0) summaryParts.push(weekendLabel);

  return (
    <div className="cu-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="holiday-conflict-title">
      <div className="cu-modal" style={{ maxWidth: 520 }}>
        <div className="cu-modal-head" style={{ background: '#F5F3FF', borderBottomColor: '#DDD6FE' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FaCalendarAlt color="#7C3AED" size={16} />
            <h3 id="holiday-conflict-title" style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#5B21B6' }}>
              {title}
            </h3>
          </div>
          <button type="button" className="cu-icon-btn" onClick={onCancel} aria-label="Close">
            <FaTimes size={12} />
          </button>
        </div>

        <div className="cu-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 8,
              background: '#F5F3FF',
              border: '1px solid #DDD6FE',
              fontSize: 13,
              color: '#4C1D95',
              lineHeight: 1.5,
            }}
          >
            The selected task schedule overlaps <strong>{summaryParts.join(' and ')}</strong>. Please extend the
            deadline by <strong>{dayLabel}</strong> so the employee gets full working time.
          </div>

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
              <div style={{ color: '#64748B', fontSize: 11 }}>Holiday Days</div>
              <div style={{ fontWeight: 700, color: holidayCount > 0 ? '#7C3AED' : '#0F172A' }}>
                {holidayCount}
              </div>
            </div>
            <div>
              <div style={{ color: '#64748B', fontSize: 11 }}>Weekend / Weekly Off Days</div>
              <div style={{ fontWeight: 700, color: weeklyOffCount > 0 ? '#B45309' : '#0F172A' }}>
                {weeklyOffCount}
              </div>
            </div>
            <div>
              <div style={{ color: '#64748B', fontSize: 11 }}>Original Deadline</div>
              <div style={{ fontWeight: 600, color: '#0F172A' }}>
                {formatDisplayDate(originalDeadline) || originalDeadline}
              </div>
            </div>
            <div>
              <div style={{ color: '#64748B', fontSize: 11 }}>Suggested Deadline (+{dayLabel})</div>
              <div style={{ fontWeight: 700, color: '#7C3AED' }}>
                {formatDisplayDate(suggestedDeadline) || suggestedDeadline}
              </div>
            </div>
          </div>

          {holidayCount > 0 && (
            <div style={{ fontSize: 12, color: '#475569' }}>
              <strong>Holiday Details:</strong>
              <ul style={{ margin: '4px 0 0 18px', padding: 0 }}>
                {holidayDates.map((h, idx) => (
                  <li key={`${h.date}-${idx}`}>
                    <strong>{h.name || 'Holiday'}</strong> — {formatDisplayDate(h.date) || h.date}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {weeklyOffCount > 0 && (
            <div style={{ fontSize: 12, color: '#475569' }}>
              <strong>Weekend / Weekly Off Details:</strong>
              <ul style={{ margin: '4px 0 0 18px', padding: 0 }}>
                {weeklyOffDates.map((d, idx) => (
                  <li key={`${d}-${idx}`}>{formatDisplayDate(d) || d}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="cu-modal-foot" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="cu-btn cu-btn-outline cu-btn-sm" disabled={busy} onClick={onCancel}>
            Change Date
          </button>
          <button
            type="button"
            className="cu-btn cu-btn-outline cu-btn-sm"
            disabled={busy}
            onClick={onProceedAnyway}
          >
            Assign Anyway
          </button>
          <button
            type="button"
            className="cu-btn cu-btn-primary cu-btn-sm"
            style={{ background: '#7C3AED', borderColor: '#7C3AED' }}
            disabled={busy}
            onClick={() => onExtendDeadline?.(suggestedDeadline)}
          >
            <FaCheck size={11} /> Extend by {dayLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
