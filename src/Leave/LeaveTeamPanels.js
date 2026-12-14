import React, { useState, useMemo, useEffect } from 'react';
import {
  FaCheck,
  FaTimes,
  FaTimesCircle,
  FaSpinner,
  FaExclamationTriangle,
  FaChevronLeft,
  FaChevronRight,
  FaTasks,
  FaEye,
  FaCheckCircle,
  FaClock,
  FaUmbrellaBeach,
  FaCalendarCheck,
  FaHourglassHalf,
  FaCalendarDay,
  FaGift,
  FaExpandAlt,
} from 'react-icons/fa';
import {
  formatDisplayDate,
  formatLeaveStatusLabel,
  formatLeaveTypeLabel,
  getLeaveStatusBadgeStyle,
  toDateOnlyString,
} from './leaveApi';
import {
  getRosterAssignments,
  getShiftSystemSettings,
  getStoredShifts,
} from '../utils/rosterUtils';
import {
  normalizeYMD,
  getTodayYMD,
  isDateWeeklyOffForEmployee,
  findMatchingHolidayForEmployee,
  resolveCalendarDayStatus,
  CALENDAR_STATUS_META,
} from '../utils/calendarPolicyUtils';

export const StatusBadge = ({ status }) => {
  const badge = getLeaveStatusBadgeStyle(status);
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '3px 9px',
        borderRadius: '20px',
        fontSize: '11px',
        fontWeight: 600,
        background: badge.bg,
        color: badge.color,
        whiteSpace: 'nowrap',
      }}
    >
      {formatLeaveStatusLabel(status)}
    </span>
  );
};

export const LeaveApprovalModal = ({
  open,
  type,
  leave,
  remarks,
  onRemarksChange,
  submitting,
  onClose,
  onConfirm,
}) => {
  if (!open || !leave) return null;
  const isApprove = type === 'approve';
  return (
    <div
      className="emp-modal-overlay"
      onClick={() => !submitting && onClose()}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(30,35,64,0.55)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1050,
      }}
    >
      <div
        className="emp-modal"
        onClick={(e) => e.stopPropagation()}
        style={{
          background: '#fff',
          borderRadius: '18px',
          padding: '24px',
          width: '92%',
          maxWidth: '430px',
          textAlign: 'left',
          boxShadow: '0 20px 60px rgba(30,35,64,0.2)',
        }}
      >
        <div
          className="emp-modal-icon"
          style={{
            width: '48px',
            height: '48px',
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 12px',
            background: isApprove ? '#d1fae5' : '#fee2e2',
            color: isApprove ? '#065f46' : '#b91c1c',
          }}
        >
          {isApprove ? <FaCheck size={20} /> : <FaTimesCircle size={20} />}
        </div>
        <h3 style={{ fontSize: '17px', fontWeight: 700, textAlign: 'center', marginBottom: '14px' }}>
          {isApprove ? 'Approve Leave Request' : 'Reject Leave Request'}
        </h3>
        <div style={{ background: '#fdf2f8', border: '1px solid #fbcfe8', borderRadius: '12px', padding: '12px', marginBottom: '14px', fontSize: '13px' }}>
          <div><strong>Employee:</strong> {leave.employeeName}</div>
          <div><strong>Leave Type:</strong> {formatLeaveTypeLabel(leave.leaveType)}</div>
          <div>
            <strong>Dates:</strong> {formatDisplayDate(leave.startDate)} → {formatDisplayDate(leave.endDate || leave.startDate)}
          </div>
          <div>
            <strong>Days:</strong> {leave.totalDays != null ? Number(leave.totalDays).toFixed(2) : '-'}
            {leave.isHalfDay ? ` (${leave.halfDaySession || 'Half Day'})` : ''}
          </div>
          <div><strong>Current Stage:</strong> {formatLeaveStatusLabel(leave.status)}</div>
        </div>
        <div className="emp-field">
          <label style={{ fontWeight: 600, fontSize: '13px', display: 'block', marginBottom: '6px' }}>
            {isApprove ? 'Remarks (Optional)' : 'Rejection Reason *'}
          </label>
          <textarea
            rows="3"
            value={remarks}
            onChange={(e) => onRemarksChange(e.target.value)}
            placeholder={isApprove ? 'Optional remarks...' : 'Enter rejection reason...'}
            style={{
              width: '100%',
              padding: '10px',
              border: '1.5px solid #fbcfe8',
              borderRadius: '10px',
              fontSize: '13px',
            }}
          />
          {!isApprove && !remarks.trim() && (
            <small style={{ color: '#ef4444', fontSize: '11px' }}>
              Rejection reason is required
            </small>
          )}
        </div>
        <div style={{ display: 'flex', gap: '10px', marginTop: '18px' }}>
          <button
            type="button"
            className="emp-modal-cancel"
            onClick={onClose}
            disabled={submitting}
            style={{ flex: 1 }}
          >
            Cancel
          </button>
          <button
            type="button"
            className="emp-modal-confirm"
            onClick={onConfirm}
            disabled={submitting || (!isApprove && !remarks.trim())}
            style={{
              flex: 1,
              background: isApprove
                ? 'linear-gradient(135deg, #10b981, #059669)'
                : 'linear-gradient(135deg, #ef4444, #dc2626)',
              opacity: submitting || (!isApprove && !remarks.trim()) ? 0.6 : 1,
            }}
          >
            {submitting ? <FaSpinner className="emp-spinner" /> : isApprove ? 'Confirm Approve' : 'Confirm Reject'}
          </button>
        </div>
      </div>
    </div>
  );
};

export const LeaveDetailsModal = ({ leave, onClose }) => {
  if (!leave) return null;
  return (
    <div
      className="emp-modal-overlay"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15,23,42,0.52)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1055,
      }}
    >
      <div
        className="emp-modal"
        onClick={(e) => e.stopPropagation()}
        style={{
          background: '#fff',
          borderRadius: '16px',
          padding: '22px',
          width: '92%',
          maxWidth: '500px',
          textAlign: 'left',
          boxShadow: '0 20px 50px rgba(15,23,42,0.2)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#0f172a' }}>
              Leave Request #{leave.leaveId || leave.id || '—'}
            </h3>
            <span style={{ fontSize: '12px', color: '#64748b' }}>
              {leave.employeeName || '-'}{leave.employeeCode ? ` (${leave.employeeCode})` : ''}
            </span>
          </div>
          <StatusBadge status={leave.status} />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', background: '#f8fafc', padding: '12px', borderRadius: '12px', fontSize: '12.5px', border: '1px solid #e2e8f0' }}>
          <div><strong style={{ color: '#64748b' }}>Branch:</strong><div>{leave.branchName || '-'}</div></div>
          <div><strong style={{ color: '#64748b' }}>Department:</strong><div>{leave.departmentName || '-'}</div></div>
          <div><strong style={{ color: '#64748b' }}>Leave Type:</strong><div>{formatLeaveTypeLabel(leave.leaveType)}</div></div>
          <div><strong style={{ color: '#64748b' }}>Days:</strong><div>{leave.totalDays != null ? `${Number(leave.totalDays).toFixed(2)} day(s)` : '-'}</div></div>
          <div><strong style={{ color: '#64748b' }}>From Date:</strong><div>{formatDisplayDate(leave.startDate)}</div></div>
          <div><strong style={{ color: '#64748b' }}>To Date:</strong><div>{formatDisplayDate(leave.endDate || leave.startDate)}</div></div>
          <div><strong style={{ color: '#64748b' }}>Remaining Balance:</strong><div>{leave.remainingBalance != null ? `${Number(leave.remainingBalance).toFixed(2)}d` : '-'}</div></div>
          <div><strong style={{ color: '#64748b' }}>Assigned Approver:</strong><div>{leave.currentApproverName || 'Unassigned'}</div></div>
        </div>

        {leave.isHalfDay && (
          <div style={{ marginTop: '10px', padding: '8px 12px', borderRadius: '8px', background: '#fff7ed', color: '#b45309', fontSize: '12px', fontWeight: 600 }}>
            Half-Day Session: {leave.halfDaySession || 'Session'}
          </div>
        )}

        <div style={{ marginTop: '12px', fontSize: '12.5px' }}>
          <strong style={{ color: '#475569' }}>Employee Reason:</strong>
          <div style={{ marginTop: '4px', padding: '8px 10px', borderRadius: '8px', background: '#f8fafc', border: '1px solid #e2e8f0', color: '#1e293b' }}>
            {leave.reason || 'No reason provided.'}
          </div>
        </div>

        {leave.rejectionReason && (
          <div style={{ marginTop: '10px', fontSize: '12.5px' }}>
            <strong style={{ color: '#b91c1c' }}>Rejection Reason:</strong>
            <div style={{ marginTop: '4px', padding: '8px 10px', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b' }}>
              {leave.rejectionReason}
            </div>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '16px' }}>
          <button type="button" className="emp-modal-cancel" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

export const ScopedLeaveTable = ({
  leaves = [],
  showOrgCols = true,
  allowActions = false,
  onOpenAction,
  disablePagination = false,
  pageSize = 5,
  emptyTitle = 'No leave requests found',
  emptySubtitle = 'No records match the current filters',
}) => {
  const [page, setPage] = useState(1);
  const [selectedLeave, setSelectedLeave] = useState(null);

  useEffect(() => {
    setPage(1);
  }, [leaves]);

  const totalPages = Math.max(1, Math.ceil(leaves.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const visibleLeaves = disablePagination
    ? leaves
    : leaves.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <>
      <div className="emp-table-wrap">
        <table className="emp-table">
          <thead>
            <tr>
              <th>Employee</th>
              {showOrgCols && <th>Branch</th>}
              {showOrgCols && <th>Department</th>}
              <th>Leave Type</th>
              <th>From Date</th>
              <th>To Date</th>
              <th>Days</th>
              <th>Status</th>
              <th style={{ textAlign: 'center' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {visibleLeaves.length > 0 ? (
              visibleLeaves.map((leave, idx) => (
                <tr key={leave.leaveId || leave.id || idx} className="emp-row">
                  <td>
                    <div style={{ fontWeight: 600, color: '#0f172a' }}>{leave.employeeName || '-'}</div>
                    {leave.employeeCode && (
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{leave.employeeCode}</div>
                    )}
                  </td>
                  {showOrgCols && (
                    <td style={{ fontSize: '12px', color: '#475569' }}>{leave.branchName || '-'}</td>
                  )}
                  {showOrgCols && (
                    <td style={{ fontSize: '12px', color: '#475569' }}>{leave.departmentName || '-'}</td>
                  )}
                  <td>
                    <span className="emp-pill emp-pill--indigo">{formatLeaveTypeLabel(leave.leaveType)}</span>
                    {leave.isHalfDay && (
                      <div style={{ fontSize: '10.5px', color: '#b45309', marginTop: '2px', fontWeight: 600 }}>
                        Half Day ({leave.halfDaySession || 'Session'})
                      </div>
                    )}
                  </td>
                  <td className="emp-date">{formatDisplayDate(leave.startDate)}</td>
                  <td className="emp-date">{formatDisplayDate(leave.endDate || leave.startDate)}</td>
                  <td style={{ fontWeight: 600 }}>
                    {leave.totalDays != null ? Number(leave.totalDays).toFixed(2) : '-'}
                  </td>
                  <td style={{ whiteSpace: 'normal', minWidth: '130px' }}>
                    <StatusBadge status={leave.status} />
                    {leave.status === 'REJECTED' && leave.rejectionReason && (
                      <div style={{ fontSize: '11px', color: '#b91c1c', marginTop: '3px' }}>
                        Rejected: {leave.rejectionReason}
                      </div>
                    )}
                    {leave.status !== 'REJECTED' && leave.currentApproverName && (
                      <div style={{ fontSize: '11px', color: '#64748b', marginTop: '3px' }}>
                        Assigned: {leave.currentApproverName}
                      </div>
                    )}
                  </td>
                  <td>
                    <div className="emp-actions" style={{ justifyContent: 'center', gap: '6px' }}>
                      <button
                        type="button"
                        className="emp-act"
                        title="View Details"
                        aria-label="View leave details"
                        onClick={() => setSelectedLeave(leave)}
                        style={{ background: '#f1f5f9', color: '#334155' }}
                      >
                        <FaEye size={11} />
                      </button>
                      {allowActions && leave.canAct ? (
                        <>
                          <button
                            type="button"
                            className="emp-act"
                            title="Approve"
                            onClick={() => onOpenAction('approve', leave)}
                            style={{ background: '#d1fae5', color: '#065f46' }}
                          >
                            <FaCheck size={11} />
                          </button>
                          <button
                            type="button"
                            className="emp-act"
                            title="Reject"
                            onClick={() => onOpenAction('reject', leave)}
                            style={{ background: '#fee2e2', color: '#b91c1c' }}
                          >
                            <FaTimes size={11} />
                          </button>
                        </>
                      ) : allowActions ? (
                        <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          {leave.status === 'PENDING' || leave.status === 'PENDING_L2' ? 'Other stage' : 'Closed'}
                        </span>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={(showOrgCols ? 9 : 7)} className="emp-empty">
                  <div className="emp-empty-inner">
                    <p>{emptyTitle}</p>
                    <small>{emptySubtitle}</small>
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {!disablePagination && leaves.length > pageSize && (
        <div className="emp-pagination" style={{ padding: '10px 16px' }}>
          <span className="emp-page-info">
            Showing {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, leaves.length)} of {leaves.length} (Page {safePage} of {totalPages})
          </span>
          <div className="emp-page-controls">
            <button
              type="button"
              className="emp-page-btn"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              ← Prev
            </button>
            <button
              type="button"
              className="emp-page-btn"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next →
            </button>
          </div>
        </div>
      )}

      <LeaveDetailsModal leave={selectedLeave} onClose={() => setSelectedLeave(null)} />
    </>
  );
};

const CALENDAR_LEGEND_ITEMS = [
  { key: 'PRESENT', label: 'Present', bg: '#15803d', border: '#15803d', Icon: FaCheckCircle },
  { key: 'ABSENT', label: 'Absent', bg: '#b91c1c', border: '#b91c1c', Icon: FaTimesCircle },
  { key: 'APPROVED_LEAVE', label: 'Approved Leave', bg: '#1d4ed8', border: '#1d4ed8', Icon: FaUmbrellaBeach },
  { key: 'HALF_DAY', label: 'Half Day', bg: '#d97706', border: '#d97706', Icon: FaClock },
  { key: 'WEEKLY_OFF', label: 'Weekly Off', bg: '#64748b', border: '#64748b', Icon: FaCalendarCheck },
  { key: 'HOLIDAY', label: 'Holiday', bg: '#7c3aed', border: '#7c3aed', Icon: FaGift },
  { key: 'PENDING_LEAVE', label: 'Pending Leave', bg: '#eab308', border: '#ca8a04', Icon: FaHourglassHalf },
  { key: 'UPCOMING', label: 'Upcoming Working Day', bg: '#ffffff', border: '#cbd5e1', Icon: FaCalendarDay },
];

export const TeamCalendarAndOverlaps = ({
  leaves = [],
  holidays = [],
  taskOverlaps = [],
  employees = [],
  attendanceRecords = [],
  activePolicy = null,
  title = 'Team Leave Calendar',
}) => {
  const [currentMonth, setCurrentMonth] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState(() => getTodayYMD());
  const [rangeMode, setRangeMode] = useState('date'); // 'date' | 'week'
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [detailPage, setDetailPage] = useState(1);

  const rosterMap = useMemo(() => {
    void activePolicy;
    void currentMonth;
    return getRosterAssignments();
  }, [activePolicy, currentMonth]);
  const shiftSystemSettings = useMemo(() => {
    void activePolicy;
    return getShiftSystemSettings();
  }, [activePolicy]);
  const storedShifts = useMemo(() => getStoredShifts(), []);

  // Derive scoped employees pool from employees prop or fallback to distinct leave/attendance records
  const effectiveEmployees = useMemo(() => {
    if (Array.isArray(employees) && employees.length > 0) return employees;
    const byId = new Map();
    [...(Array.isArray(leaves) ? leaves : []), ...(Array.isArray(attendanceRecords) ? attendanceRecords : [])].forEach((r) => {
      const id = r?.employeeId || r?.userId;
      const name = r?.employeeName || r?.name;
      if (!id && !name) return;
      const key = String(id || name);
      if (!byId.has(key)) {
        byId.set(key, {
          id: id || key,
          name: name || 'Employee',
          departmentName: r?.departmentName || '-',
          branchId: r?.branchId || null,
          branchName: r?.branchName || '-',
        });
      }
    });
    return Array.from(byId.values());
  }, [employees, leaves, attendanceRecords]);

  // Index leaves by employeeId -> array
  const leavesByEmp = useMemo(() => {
    const map = new Map();
    (Array.isArray(leaves) ? leaves : []).forEach((l) => {
      const st = String(l?.status || '').toUpperCase();
      if (st === 'REJECTED' || st === 'CANCELLED') return;
      const key = String(l.employeeId || l.employeeName || '');
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(l);
    });
    return map;
  }, [leaves]);

  // Index attendance by `${employeeId}::${dateStr}`
  const attendanceByEmpDate = useMemo(() => {
    const map = new Map();
    (Array.isArray(attendanceRecords) ? attendanceRecords : []).forEach((rec) => {
      const d = normalizeYMD(rec?.date || rec?.attendanceDate || rec?.punchDate);
      if (!d) return;
      const idKey = rec?.employeeId || rec?.userId;
      const nameKey = rec?.employeeName || rec?.name;
      if (idKey != null) map.set(`${String(idKey)}::${d}`, rec);
      if (nameKey) map.set(`${String(nameKey)}::${d}`, rec);
    });
    return map;
  }, [attendanceRecords]);

  const computeEmployeeScheduleForDate = (emp, dateStr) => {
    const cleanDate = normalizeYMD(dateStr);
    const empIdKey = String(emp?.id || emp?.employeeId || emp?.name || '');
    const empLeaves = leavesByEmp.get(empIdKey) || leavesByEmp.get(String(emp?.name || '')) || [];
    const dayLeaves = empLeaves.filter((l) => {
      const s = normalizeYMD(l.startDate);
      const e = normalizeYMD(l.endDate || l.startDate);
      return s && e && cleanDate >= s && cleanDate <= e;
    });
    const approvedLeave = dayLeaves.find((l) => String(l.status || '').toUpperCase() === 'APPROVED') || null;
    const pendingLeave = dayLeaves.find((l) => {
      const st = String(l.status || '').toUpperCase();
      return st === 'PENDING' || st === 'PENDING_L2';
    }) || null;
    const attRec = attendanceByEmpDate.get(`${empIdKey}::${cleanDate}`)
      || attendanceByEmpDate.get(`${String(emp?.name || '')}::${cleanDate}`)
      || null;
    const isWeeklyOff = isDateWeeklyOffForEmployee({
      dateStr: cleanDate,
      employeeId: emp?.id || emp?.employeeId,
      rosterMap,
      activePolicy,
      shiftSystemSettings,
    });
    const holiday = findMatchingHolidayForEmployee({
      dateStr: cleanDate,
      holidays,
      employee: emp,
    });

    const resolved = resolveCalendarDayStatus({
      dateStr: cleanDate,
      todayStr: getTodayYMD(),
      joiningDate: emp?.joiningDate || emp?.dateOfJoining || null,
      attendanceRecord: attRec,
      approvedLeave,
      pendingLeave,
      holiday,
      isWeeklyOff,
      mode: 'leave',
    });

    const rosterEntry = rosterMap?.[`${empIdKey}_${cleanDate}`] ?? rosterMap?.[empIdKey]?.[cleanDate];
    let shiftLabel = attRec?.shiftName || emp?.shiftName || activePolicy?.shiftName || 'General Shift';
    if (rosterEntry && rosterEntry !== 'WO') {
      const foundShift = storedShifts.find((s) => s.code === rosterEntry);
      shiftLabel = foundShift ? `${foundShift.name} (${foundShift.code})` : rosterEntry;
    } else if (isWeeklyOff) {
      shiftLabel = 'Weekly Off';
    }

    const availability =
      resolved.status === 'APPROVED_LEAVE'
        ? 'On Leave'
        : resolved.status === 'PENDING_LEAVE'
        ? 'Pending Leave'
        : resolved.status === 'WEEKLY_OFF'
        ? 'Weekly Off'
        : resolved.status === 'HOLIDAY'
        ? 'Holiday'
        : resolved.status === 'ABSENT'
        ? 'Absent'
        : resolved.status === 'HALF_DAY'
        ? 'Half Day'
        : 'Available';

    return {
      employeeId: emp?.id || emp?.employeeId || empIdKey,
      employeeName: emp?.name || emp?.employeeName || '-',
      departmentName: emp?.departmentName || '-',
      shiftLabel,
      attendanceStatus: resolved.label || CALENDAR_STATUS_META[resolved.status]?.label || '-',
      statusKey: resolved.status,
      leaveType: approvedLeave?.leaveType || pendingLeave?.leaveType || '-',
      availability,
      isAvailable: availability === 'Available' || availability === 'Half Day',
    };
  };

  useEffect(() => {
    setDetailPage(1);
  }, [selectedDate, rangeMode]);

  const selectedRange = useMemo(() => {
    const base = selectedDate ? new Date(`${selectedDate}T00:00:00`) : new Date();
    if (rangeMode === 'date') {
      const d = toDateOnlyString(base);
      return { start: d, end: d };
    }
    const day = base.getDay();
    const diffToMon = day === 0 ? -6 : 1 - day;
    const startDt = new Date(base);
    startDt.setDate(base.getDate() + diffToMon);
    const endDt = new Date(startDt);
    endDt.setDate(startDt.getDate() + 6);
    return { start: toDateOnlyString(startDt), end: toDateOnlyString(endDt) };
  }, [selectedDate, rangeMode]);

  const approvedLeaves = useMemo(
    () => (Array.isArray(leaves) ? leaves : []).filter((l) => String(l.status || '').toUpperCase() === 'APPROVED'),
    [leaves]
  );

  const membersOnApprovedLeave = useMemo(() => {
    return approvedLeaves.filter((l) => {
      const s = toDateOnlyString(l.startDate);
      const e = toDateOnlyString(l.endDate || l.startDate);
      return s && e && s <= selectedRange.end && e >= selectedRange.start;
    });
  }, [approvedLeaves, selectedRange]);

  const selectedDayDetails = useMemo(() => {
    const rows = effectiveEmployees.map((emp) => computeEmployeeScheduleForDate(emp, selectedDate));
    const total = rows.length;
    const onLeave = rows.filter((r) => r.statusKey === 'APPROVED_LEAVE').length;
    const weeklyOff = rows.filter((r) => r.statusKey === 'WEEKLY_OFF').length;
    const holidayCnt = rows.filter((r) => r.statusKey === 'HOLIDAY').length;
    const available = rows.filter((r) => r.isAvailable).length;
    return { rows, total, onLeave, weeklyOff, holidayCnt, available };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveEmployees, selectedDate, leavesByEmp, attendanceByEmpDate, activePolicy, holidays, rosterMap]);

  const year = currentMonth.getFullYear();
  const month = currentMonth.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDay = new Date(year, month, 1).getDay();
  const todayStr = getTodayYMD();

  const cells = [];
  for (let i = 0; i < firstDay; i += 1) {
    cells.push(<div key={`empty-${i}`} className="calendar-day empty" />);
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const dayLeaves = (Array.isArray(leaves) ? leaves : []).filter((l) => {
      const st = String(l.status || '').toUpperCase();
      if (st === 'REJECTED' || st === 'CANCELLED') return false;
      const s = normalizeYMD(l.startDate);
      const e = normalizeYMD(l.endDate || l.startDate);
      return s && e && dateStr >= s && dateStr <= e;
    });
    const approvedCnt = dayLeaves.filter((l) => String(l.status || '').toUpperCase() === 'APPROVED').length;
    const pendingCnt = dayLeaves.filter((l) => {
      const st = String(l.status || '').toUpperCase();
      return st === 'PENDING' || st === 'PENDING_L2';
    }).length;
    const dayHol = holidays.filter((h) => normalizeYMD(h.date) === dateStr);
    const isGlobalWeeklyOff = isDateWeeklyOffForEmployee({
      dateStr,
      employeeId: null,
      rosterMap,
      activePolicy,
      shiftSystemSettings,
    });

    // Determine attendance status counts if employees exist
    let presentCnt = 0;
    let halfDayCnt = 0;
    let absentCnt = 0;
    let offCnt = 0;
    if (effectiveEmployees.length > 0) {
      effectiveEmployees.forEach((emp) => {
        const res = computeEmployeeScheduleForDate(emp, dateStr);
        if (res.statusKey === 'PRESENT' || res.statusKey === 'ON_DUTY') presentCnt += 1;
        else if (res.statusKey === 'HALF_DAY') halfDayCnt += 1;
        else if (res.statusKey === 'ABSENT') absentCnt += 1;
        else if (res.statusKey === 'WEEKLY_OFF') offCnt += 1;
      });
    }

    // Priority cell color: Holiday > Approved Leave > Pending Leave > Half Day > Weekly Off > Present > Absent > Upcoming
    let statusClass = 'calendar-day-future';
    if (dayHol.length > 0) statusClass = 'calendar-day-holiday';
    else if (approvedCnt > 0) statusClass = 'calendar-day-leave';
    else if (pendingCnt > 0) statusClass = 'calendar-day-pending-leave';
    else if (halfDayCnt > 0) statusClass = 'calendar-day-halfday';
    else if (isGlobalWeeklyOff || (effectiveEmployees.length > 0 && offCnt === effectiveEmployees.length)) statusClass = 'calendar-day-weekend';
    else if (presentCnt > 0) statusClass = 'calendar-day-present';
    else if (absentCnt > 0) statusClass = 'calendar-day-absent';

    const isSelected = dateStr === selectedDate;
    const isInWeek = rangeMode === 'week' && dateStr >= selectedRange.start && dateStr <= selectedRange.end;
    const tooltipParts = [];
    if (dayHol.length > 0) tooltipParts.push(`Holiday: ${dayHol.map((h) => h.name).join(', ')}`);
    if (isGlobalWeeklyOff || offCnt > 0) tooltipParts.push(`Weekly Off${offCnt > 0 ? `: ${offCnt} emp` : ' (Policy)'}`);
    if (approvedCnt > 0) tooltipParts.push(`Approved Leave: ${approvedCnt}`);
    if (pendingCnt > 0) tooltipParts.push(`Pending Leave: ${pendingCnt}`);
    if (presentCnt > 0) tooltipParts.push(`Present: ${presentCnt}`);
    if (absentCnt > 0) tooltipParts.push(`Absent: ${absentCnt}`);

    cells.push(
      <button
        key={dateStr}
        type="button"
        onClick={() => setSelectedDate(dateStr)}
        className={`calendar-day ${statusClass} ${dateStr === todayStr ? 'calendar-day-today' : ''}`}
        style={{
          cursor: 'pointer',
          outline: isSelected ? '2.5px solid #9d174d' : isInWeek ? '1.5px dashed #be185d' : undefined,
          outlineOffset: '-2px',
          minHeight: '58px',
          padding: '6px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'space-between',
          border: statusClass === 'calendar-day-future' ? '1px solid #e2e8f0' : undefined,
        }}
        title={tooltipParts.join(' · ') || 'Working Day — click to view availability'}
      >
        <span className="calendar-day-number" style={{ fontSize: '12.5px', fontWeight: isSelected || dateStr === todayStr ? 800 : 600 }}>
          {day}
        </span>
        <div style={{ display: 'flex', gap: '3px', flexWrap: 'wrap', justifyContent: 'center' }}>
          {dayHol.length > 0 && (
            <span style={{ fontSize: '9.5px', fontWeight: 700, padding: '1px 4px', borderRadius: '6px', background: '#ede9fe', color: '#6d28d9' }}>
              Hol
            </span>
          )}
          {approvedCnt > 0 && (
            <span style={{ fontSize: '9.5px', fontWeight: 700, padding: '1px 4px', borderRadius: '6px', background: '#dbeafe', color: '#1d4ed8' }}>
              {approvedCnt}L
            </span>
          )}
          {pendingCnt > 0 && (
            <span style={{ fontSize: '9.5px', fontWeight: 700, padding: '1px 4px', borderRadius: '6px', background: '#fef9c3', color: '#a16207' }}>
              {pendingCnt}P
            </span>
          )}
          {dayHol.length === 0 && approvedCnt === 0 && pendingCnt === 0 && (isGlobalWeeklyOff || offCnt > 0) && (
            <span style={{ fontSize: '9.5px', fontWeight: 700, padding: '1px 4px', borderRadius: '6px', background: '#e2e8f0', color: '#475569' }}>
              {offCnt > 0 && !isGlobalWeeklyOff ? `${offCnt} Off` : 'Off'}
            </span>
          )}
        </div>
      </button>
    );
  }

  const DETAIL_PAGE_SIZE = 5;
  const totalDetailPages = Math.max(1, Math.ceil(selectedDayDetails.rows.length / DETAIL_PAGE_SIZE));
  const safeDetailPage = Math.min(detailPage, totalDetailPages);
  const pagedDetailRows = selectedDayDetails.rows.slice((safeDetailPage - 1) * DETAIL_PAGE_SIZE, safeDetailPage * DETAIL_PAGE_SIZE);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <div className="attendance-table-card" style={{ overflow: 'visible', padding: 0 }}>
        {/* Clean Monthly Header */}
        <div
          style={{
            padding: '14px 18px',
            borderBottom: '1px solid var(--border-light)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '10px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <h3 style={{ fontSize: '15px', fontWeight: 700, margin: 0, color: '#0f172a' }}>{title}</h3>
            <span style={{ fontSize: '12px', fontWeight: 700, color: '#9d174d', background: '#fdf2f8', padding: '3px 10px', borderRadius: '999px' }}>
              {currentMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
            </span>
          </div>
          <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="calendar-nav-btn"
              onClick={() => setCurrentMonth(new Date(year, month - 1, 1))}
              title="Previous Month"
            >
              <FaChevronLeft size={11} /> Previous
            </button>
            <button
              type="button"
              className="calendar-nav-btn"
              onClick={() => {
                const now = new Date();
                setCurrentMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                setSelectedDate(getTodayYMD());
              }}
              style={{ fontWeight: 700, color: '#9d174d' }}
            >
              Today
            </button>
            <button
              type="button"
              className="calendar-nav-btn"
              onClick={() => setCurrentMonth(new Date(year, month + 1, 1))}
              title="Next Month"
            >
              Next <FaChevronRight size={11} />
            </button>
            <select
              value={rangeMode}
              onChange={(e) => setRangeMode(e.target.value)}
              className="filter-select"
              style={{ fontSize: '12px', width: 'auto' }}
            >
              <option value="date">Selected Date</option>
              <option value="week">Selected Week</option>
            </select>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                if (!e.target.value) return;
                setSelectedDate(e.target.value);
                const d = new Date(`${e.target.value}T00:00:00`);
                setCurrentMonth(new Date(d.getFullYear(), d.getMonth(), 1));
              }}
              style={{ padding: '5px 8px', borderRadius: '8px', border: '1px solid var(--border-light)', fontSize: '12px' }}
            />
          </div>
        </div>

        {/* 8-Color Legend */}
        <div style={{ padding: '10px 18px', borderBottom: '1px solid #f1f5f9', display: 'flex', gap: '12px', flexWrap: 'wrap', background: '#fafafa' }}>
          {CALENDAR_LEGEND_ITEMS.map(({ key, label, bg, border, Icon }) => (
            <div key={key} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '11.5px', fontWeight: 600, color: '#334155' }}>
              <span
                style={{
                  width: '12px',
                  height: '12px',
                  borderRadius: '3px',
                  background: bg,
                  border: `1.5px solid ${border}`,
                  display: 'inline-block',
                }}
              />
              <Icon size={11} color={bg === '#ffffff' ? '#64748b' : bg} />
              <span>{label}</span>
            </div>
          ))}
        </div>

        {/* Calendar + Compact Availability Side Panel */}
        <div style={{ padding: '16px 18px', display: 'grid', gridTemplateColumns: 'minmax(0, 1.35fr) minmax(280px, 1fr)', gap: '16px', alignItems: 'start' }}>
          <div>
            <div className="calendar-grid">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d} className="calendar-weekday" style={{ fontSize: '12px', padding: '6px' }}>
                  {d}
                </div>
              ))}
              {cells}
            </div>
          </div>

          {/* Compact Selected Date / Week Side Panel */}
          <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
              <div>
                <div style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a' }}>
                  {formatDisplayDate(selectedDate)} Availability
                </div>
                <div style={{ fontSize: '11px', color: '#64748b' }}>
                  Calculated from individual employee schedules
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailModalOpen(true)}
                className="calendar-nav-btn"
                style={{ fontSize: '11px', padding: '5px 9px', gap: '5px', color: '#9d174d', fontWeight: 700 }}
              >
                <FaExpandAlt size={10} /> Details Modal
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(95px, 1fr))', gap: '6px', marginBottom: '12px' }}>
              <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '7px 8px' }}>
                <div style={{ fontSize: '10px', color: '#64748b', fontWeight: 700 }}>TOTAL</div>
                <div style={{ fontSize: '16px', fontWeight: 800, color: '#0f172a' }}>{selectedDayDetails.total}</div>
              </div>
              <div style={{ background: '#fff', border: '1px solid #bbf7d0', borderRadius: '8px', padding: '7px 8px' }}>
                <div style={{ fontSize: '10px', color: '#15803d', fontWeight: 700 }}>AVAILABLE</div>
                <div style={{ fontSize: '16px', fontWeight: 800, color: '#15803d' }}>{selectedDayDetails.available}</div>
              </div>
              <div style={{ background: '#fff', border: '1px solid #bfdbfe', borderRadius: '8px', padding: '7px 8px' }}>
                <div style={{ fontSize: '10px', color: '#1d4ed8', fontWeight: 700 }}>ON LEAVE</div>
                <div style={{ fontSize: '16px', fontWeight: 800, color: '#1d4ed8' }}>{selectedDayDetails.onLeave}</div>
              </div>
              <div style={{ background: '#fff', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '7px 8px' }}>
                <div style={{ fontSize: '10px', color: '#475569', fontWeight: 700 }}>WEEKLY OFF</div>
                <div style={{ fontSize: '16px', fontWeight: 800, color: '#475569' }}>{selectedDayDetails.weeklyOff}</div>
              </div>
              <div style={{ background: '#fff', border: '1px solid #ddd6fe', borderRadius: '8px', padding: '7px 8px' }}>
                <div style={{ fontSize: '10px', color: '#6d28d9', fontWeight: 700 }}>HOLIDAY</div>
                <div style={{ fontSize: '16px', fontWeight: 800, color: '#6d28d9' }}>{selectedDayDetails.holidayCnt}</div>
              </div>
            </div>

            {rangeMode === 'week' && (
              <div style={{ marginBottom: '10px', padding: '8px 10px', borderRadius: '8px', background: '#fdf2f8', border: '1px solid #fbcfe8', fontSize: '11.5px', color: '#9d174d' }}>
                <strong>Week Approved Leaves ({formatDisplayDate(selectedRange.start)} – {formatDisplayDate(selectedRange.end)}):</strong>{' '}
                {membersOnApprovedLeave.length > 0
                  ? membersOnApprovedLeave.map((l) => `${l.employeeName} (${formatLeaveTypeLabel(l.leaveType)})`).join(', ')
                  : 'None'}
              </div>
            )}

            {pagedDetailRows.length > 0 ? (
              <>
                <div style={{ overflowX: 'auto', background: '#fff', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11.5px' }}>
                    <thead>
                      <tr style={{ background: '#f1f5f9', color: '#475569', textAlign: 'left' }}>
                        <th style={{ padding: '7px 8px' }}>Employee</th>
                        <th style={{ padding: '7px 8px' }}>Department</th>
                        <th style={{ padding: '7px 8px' }}>Shift</th>
                        <th style={{ padding: '7px 8px' }}>Availability</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedDetailRows.map((row) => (
                        <tr key={row.employeeId} style={{ borderTop: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '7px 8px', fontWeight: 600 }}>{row.employeeName}</td>
                          <td style={{ padding: '7px 8px', color: '#475569' }}>{row.departmentName}</td>
                          <td style={{ padding: '7px 8px', color: '#475569' }}>{row.shiftLabel}</td>
                          <td style={{ padding: '7px 8px' }}>
                            <span
                              style={{
                                padding: '2px 7px',
                                borderRadius: '999px',
                                fontSize: '10.5px',
                                fontWeight: 700,
                                background: CALENDAR_STATUS_META[row.statusKey]?.bg || '#f1f5f9',
                                color: CALENDAR_STATUS_META[row.statusKey]?.color || '#334155',
                              }}
                            >
                              {row.availability}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {selectedDayDetails.rows.length > DETAIL_PAGE_SIZE && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '8px', fontSize: '11px', color: '#64748b' }}>
                    <span>Page {safeDetailPage} of {totalDetailPages}</span>
                    <div style={{ display: 'flex', gap: '5px' }}>
                      <button type="button" disabled={safeDetailPage <= 1} onClick={() => setDetailPage((p) => Math.max(1, p - 1))} className="calendar-nav-btn" style={{ padding: '3px 8px', fontSize: '11px' }}>Prev</button>
                      <button type="button" disabled={safeDetailPage >= totalDetailPages} onClick={() => setDetailPage((p) => Math.min(totalDetailPages, p + 1))} className="calendar-nav-btn" style={{ padding: '3px 8px', fontSize: '11px' }}>Next</button>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div style={{ fontSize: '12px', color: '#64748b', textAlign: 'center', padding: '14px', background: '#fff', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                No employee schedule entries found for {formatDisplayDate(selectedDate)}.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Full Date Availability Modal */}
      {detailModalOpen && (
        <div
          className="emp-modal-overlay"
          onClick={() => setDetailModalOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15,23,42,0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1060,
          }}
        >
          <div
            className="emp-modal"
            onClick={(e) => e.stopPropagation()}
            style={{
              background: '#fff',
              borderRadius: '16px',
              padding: '22px',
              width: '94%',
              maxWidth: '820px',
              maxHeight: '85vh',
              overflowY: 'auto',
              textAlign: 'left',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700 }}>
                Employee Availability — {formatDisplayDate(selectedDate)}
              </h3>
              <button type="button" className="emp-modal-cancel" onClick={() => setDetailModalOpen(false)}>Close</button>
            </div>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '14px', fontSize: '12px' }}>
              <span><strong>Total Employees:</strong> {selectedDayDetails.total}</span>
              <span style={{ color: '#15803d' }}><strong>Available Employees:</strong> {selectedDayDetails.available}</span>
              <span style={{ color: '#1d4ed8' }}><strong>Employees on Leave:</strong> {selectedDayDetails.onLeave}</span>
              <span style={{ color: '#475569' }}><strong>Weekly Off Employees:</strong> {selectedDayDetails.weeklyOff}</span>
              <span style={{ color: '#6d28d9' }}><strong>Holiday Employees:</strong> {selectedDayDetails.holidayCnt}</span>
            </div>
            <div className="emp-table-wrap">
              <table className="emp-table">
                <thead>
                  <tr>
                    <th>Employee Name</th>
                    <th>Department</th>
                    <th>Shift</th>
                    <th>Attendance Status</th>
                    <th>Leave Type</th>
                    <th>Availability</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedDayDetails.rows.length > 0 ? (
                    selectedDayDetails.rows.map((row) => (
                      <tr key={row.employeeId} className="emp-row">
                        <td style={{ fontWeight: 600 }}>{row.employeeName}</td>
                        <td>{row.departmentName}</td>
                        <td>{row.shiftLabel}</td>
                        <td>{row.attendanceStatus}</td>
                        <td>{row.leaveType !== '-' ? formatLeaveTypeLabel(row.leaveType) : '-'}</td>
                        <td>
                          <span
                            style={{
                              padding: '3px 9px',
                              borderRadius: '999px',
                              fontSize: '11px',
                              fontWeight: 700,
                              background: CALENDAR_STATUS_META[row.statusKey]?.bg || '#f1f5f9',
                              color: CALENDAR_STATUS_META[row.statusKey]?.color || '#334155',
                            }}
                          >
                            {row.availability}
                          </span>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan="6" className="emp-empty">No employees found in scope.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Active Assigned Tasks Overlapping Approved Leave */}
      <div className="emp-table-card">
        <div
          style={{
            padding: '14px 18px',
            borderBottom: '1px solid var(--border-light)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '8px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <FaTasks color="#d97706" />
            <h3 style={{ fontSize: '15px', fontWeight: 700, margin: 0 }}>
              Active Assigned Tasks Overlapping Approved Leave
            </h3>
          </div>
          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
            Visibility only — tasks are never auto-cancelled or reassigned
          </span>
        </div>

        <div className="emp-table-wrap">
          <table className="emp-table">
            <thead>
              <tr>
                <th>Employee</th>
                <th>Task Name</th>
                <th>Task Dates</th>
                <th>Task Status</th>
                <th>Approved Leave Dates</th>
                <th>Leave Type / Session</th>
              </tr>
            </thead>
            <tbody>
              {taskOverlaps.length > 0 ? (
                taskOverlaps.map((ov, idx) => (
                  <tr key={`${ov.taskId}-${ov.leaveId}-${idx}`} className="emp-row">
                    <td>
                      <div style={{ fontWeight: 600 }}>{ov.employeeName}</div>
                      {ov.employeeCode && (
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{ov.employeeCode}</div>
                      )}
                    </td>
                    <td style={{ fontWeight: 600 }}>{ov.taskTitle}</td>
                    <td className="emp-date">
                      {formatDisplayDate(ov.taskStartDate)} → {formatDisplayDate(ov.taskDueDate)}
                    </td>
                    <td>
                      <span className="emp-pill emp-pill--indigo">{ov.taskStatus}</span>
                    </td>
                    <td className="emp-date">
                      {formatDisplayDate(ov.leaveStartDate)} → {formatDisplayDate(ov.leaveEndDate)}
                    </td>
                    <td>
                      <span style={{ fontSize: '12px', fontWeight: 600 }}>
                        {formatLeaveTypeLabel(ov.leaveType)}
                      </span>
                      {ov.isHalfDay && (
                        <div style={{ fontSize: '11px', color: '#b45309', display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <FaExclamationTriangle size={10} /> Half Day ({ov.halfDaySession || 'Session'})
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="6" className="emp-empty">
                    <div className="emp-empty-inner">
                      <p>No active assigned tasks overlap approved leaves</p>
                      <small>Overlaps appear automatically when an active task intersects an approved leave</small>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
