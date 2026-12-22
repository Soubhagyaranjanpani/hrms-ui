import React from 'react';
import { FaTimes } from 'react-icons/fa';
import AttendanceStatusBadge from './AttendanceStatusBadge';

export default function AttendanceDetailsDrawer({
  record,
  employeeName = '',
  shiftName = '',
  onClose,
  formatTime,
}) {
  if (!record) return null;

  const dateStr = record.date || record.attendanceDate || '-';
  const hours = Number(record.workingHours || 0);
  const overtime = Number(record.overtimeHours || 0);

  return (
    <div
      className="att-drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Attendance details"
      onClick={onClose}
    >
      <div className="att-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="att-drawer-head">
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#64748b' }}>
              Attendance Details
            </div>
            <h3 style={{ margin: '4px 0 6px', fontSize: 17, fontWeight: 800, color: '#0f172a' }}>
              {dateStr}
            </h3>
            <AttendanceStatusBadge
              status={record.status}
              onSite={Boolean(record.onSite)}
              isLate={Boolean(record.isLate)}
            />
          </div>
          <button
            type="button"
            className="att-btn-ghost"
            onClick={onClose}
            aria-label="Close details drawer"
            style={{ padding: '6px 9px' }}
          >
            <FaTimes size={13} />
          </button>
        </div>

        <div className="att-drawer-body">
          {employeeName && (
            <div className="att-detail-row">
              <span>Employee</span>
              <strong>{employeeName}</strong>
            </div>
          )}
          <div className="att-detail-row">
            <span>Shift</span>
            <strong>{record.shiftName || shiftName || 'Configured Shift'}</strong>
          </div>
          <div className="att-detail-row">
            <span>Check In</span>
            <strong>{record.checkIn ? formatTime(record.checkIn) : '--:--'}</strong>
          </div>
          <div className="att-detail-row">
            <span>Check Out</span>
            <strong>{record.checkOut ? formatTime(record.checkOut) : '--:--'}</strong>
          </div>
          <div className="att-detail-row">
            <span>Working Hours</span>
            <strong>{hours > 0 ? `${hours.toFixed(2)}h` : '--'}</strong>
          </div>
          <div className="att-detail-row">
            <span>Overtime</span>
            <strong>{overtime > 0 ? `+${overtime.toFixed(2)}h` : '0.0h'}</strong>
          </div>
          <div className="att-detail-row">
            <span>Late Arrival</span>
            <strong>{record.isLate ? (record.lateMinutes ? `Yes (${record.lateMinutes}m)` : 'Yes') : 'No'}</strong>
          </div>
          <div className="att-detail-row">
            <span>Early Exit</span>
            <strong>{record.isEarlyExit ? 'Yes' : 'No'}</strong>
          </div>
          {record.onSite && (
            <div className="att-detail-row">
              <span>Work Location</span>
              <strong>Client Site (Approved)</strong>
            </div>
          )}
          {record.leaveType && (
            <div className="att-detail-row">
              <span>Leave Type</span>
              <strong>{record.leaveType}</strong>
            </div>
          )}
          {record.isManualEntry && (
            <div className="att-detail-row">
              <span>Entry Type</span>
              <strong>Manual / Approved Correction</strong>
            </div>
          )}
          {record.remarks && (
            <div className="att-detail-row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
              <span>Remarks</span>
              <strong style={{ textAlign: 'left', fontWeight: 500 }}>{record.remarks}</strong>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
