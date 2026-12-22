import React from 'react';

const STATUS_MAP = {
  PRESENT: { label: 'Present', cls: 'present' },
  COMPLETED: { label: 'Completed', cls: 'present' },
  ABSENT: { label: 'Absent', cls: 'absent' },
  HALF_DAY: { label: 'Half Day', cls: 'half_day' },
  LEAVE: { label: 'On Leave', cls: 'leave' },
  HOLIDAY: { label: 'Holiday', cls: 'holiday' },
  WEEKEND: { label: 'Weekly Off', cls: 'weekend' },
  WEEKLY_OFF: { label: 'Weekly Off', cls: 'weekend' },
  ON_DUTY: { label: 'On Duty · Checked In', cls: 'on_duty' },
  CHECKED_IN: { label: 'On Duty · Checked In', cls: 'on_duty' },
  LATE: { label: 'Late Arrival', cls: 'late' },
  PENDING: { label: 'Not Checked In', cls: 'neutral' },
};

export default function AttendanceStatusBadge({ status, label, onSite = false, isLate = false }) {
  const key = String(status || '').toUpperCase().trim();
  const base = STATUS_MAP[key] || { label: label || status || 'Not Checked In', cls: 'neutral' };
  const text = label || (onSite && key === 'PRESENT' ? 'Present (Client Site)' : base.label);
  return (
    <span className={`att-badge ${base.cls}`}>
      {text}
      {isLate && key !== 'LATE' ? ' · Late' : ''}
    </span>
  );
}
