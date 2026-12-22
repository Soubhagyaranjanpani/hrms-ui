import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  FaSearch,
  FaTimes,
  FaPlus,
  FaClock,
  FaSpinner,
  FaSave,
  FaUndo,
  FaExclamationCircle,
  FaCheckCircle,
  FaTimesCircle,
  FaDownload,
  FaCalendarAlt,
  FaWallet,
  FaUserTie,
  FaChevronLeft,
  FaChevronRight,
  FaListUl,
  FaShieldAlt,
  FaInfoCircle,
} from 'react-icons/fa';
import { toast } from '../components/Toast';
import axios from 'axios';
import LoadingSpinner from '../components/LoadingSpinner';
import {
  LEAVE_API,
  getLeaveAuthHeaders,
  getNormalizedLeaveRole,
  unwrapApiData,
  extractApiErrorMessage,
  formatLeaveStatusLabel,
  getLeaveStatusBadgeStyle,
  formatDisplayDate,
  formatLeaveTypeLabel,
  toDateOnlyString,
  buildLeaveHistoryCsv,
} from './leaveApi';
import {
  getRosterAssignments,
  getShiftSystemSettings,
  ATTENDANCE_CALENDAR_SCOPED_CSS,
} from '../utils/rosterUtils';
import {
  resolveCalendarDayStatus,
  findMatchingHolidayForEmployee,
  isDateWeeklyOffForEmployee,
  CALENDAR_STATUS_META,
  normalizeYMD,
  getTodayYMD,
} from '../utils/calendarPolicyUtils';

const FieldError = ({ msg }) =>
  msg ? (
    <span className="field-err">
      <FaExclamationCircle size={10} /> {msg}
    </span>
  ) : null;

const INITIAL_FORM = {
  leaveTypeId: '',
  startDate: '',
  endDate: '',
  isHalfDay: false,
  halfDaySession: 'MORNING',
  reason: '',
};

const formatAllocationMethod = (method) => {
  switch (method) {
    case 'FULL_ANNUAL':
      return 'Full Annual';
    case 'PRORATED_FROM_JOINING':
      return 'Prorated From Joining Date';
    case 'MONTHLY_ACCRUAL':
      return 'Monthly Accrual';
    case 'MANUAL_GRANT':
      return 'Manual Grant';
    default:
      return method || 'Standard';
  }
};

const LeaveManagement = ({ user }) => {
  const [activeSection, setActiveSection] = useState('workspace'); // 'workspace' | 'calendar'
  const [leaves, setLeaves] = useState([]);
  const [balanceSummary, setBalanceSummary] = useState(null);
  const [applicablePolicies, setApplicablePolicies] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [calendarEvents, setCalendarEvents] = useState([]);
  const [activePolicy, setActivePolicy] = useState(null);
  const [myAttendance, setMyAttendance] = useState([]);
  const [calendarMonth, setCalendarMonth] = useState(() => new Date());

  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const applyFormRef = useRef(null);

  const [apiError, setApiError] = useState('');
  const [preview, setPreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(5);
  const [balancePage, setBalancePage] = useState(0);
  const BALANCE_PAGE_SIZE = 5;
  const currentUserRole = getNormalizedLeaveRole(user);

  const [formData, setFormData] = useState(INITIAL_FORM);
  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});

  const fetchPersonalLeaveData = useCallback(async () => {
    setLoading(true);
    try {
      const headers = getLeaveAuthHeaders();
      const [leavesRes, balRes, polRes, holRes] = await Promise.all([
        axios.get(LEAVE_API.GET_MY_LEAVES, { headers }),
        axios.get(LEAVE_API.MY_BALANCES, { headers }),
        axios.get(LEAVE_API.APPLICABLE_POLICIES, { headers }),
        axios.get(LEAVE_API.GET_ALL_HOLIDAYS, { headers }).catch(() => ({ data: { response: [] } })),
      ]);

      const [attPolicyRes, myAttRes] = await Promise.allSettled([
        axios.get(LEAVE_API.GET_ACTIVE_POLICY, { headers }),
        axios.get(LEAVE_API.GET_MY_ATTENDANCE, { headers }),
      ]);

      if (attPolicyRes.status === 'fulfilled' && attPolicyRes.value?.data) {
        const ap = unwrapApiData(attPolicyRes.value.data);
        setActivePolicy(ap && typeof ap === 'object' ? ap : null);
      }
      if (myAttRes.status === 'fulfilled' && myAttRes.value?.data) {
        const ma = unwrapApiData(myAttRes.value.data);
        setMyAttendance(Array.isArray(ma) ? ma : []);
      }

      const rawLeaves = unwrapApiData(leavesRes.data);
      setLeaves(Array.isArray(rawLeaves) ? rawLeaves : []);

      const balData = unwrapApiData(balRes.data);
      setBalanceSummary(balData && typeof balData === 'object' ? balData : null);

      const polData = unwrapApiData(polRes.data);
      setApplicablePolicies(Array.isArray(polData) ? polData : []);

      const holData = unwrapApiData(holRes.data);
      setHolidays(Array.isArray(holData) ? holData : []);
    } catch (error) {
      toast.error('Error', extractApiErrorMessage(error, 'Failed to load your leave data'));
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchMyCalendarEvents = useCallback(async (monthDate) => {
    try {
      const headers = getLeaveAuthHeaders();
      const start = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1);
      const end = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0);
      const res = await axios.get(LEAVE_API.CALENDAR_EVENTS, {
        headers,
        params: {
          startDate: toDateOnlyString(start),
          endDate: toDateOnlyString(end),
        },
      });
      const events = unwrapApiData(res.data);
      setCalendarEvents(Array.isArray(events) ? events : []);
    } catch (error) {
      toast.error('Calendar Error', extractApiErrorMessage(error, 'Failed to load leave calendar'));
    }
  }, []);

  useEffect(() => {
    fetchPersonalLeaveData();
    const syncHandler = () => {
      fetchPersonalLeaveData();
      fetchMyCalendarEvents(calendarMonth);
    };
    const storageHandler = (e) => {
      if (e.key === 'hrms_leave_balance_updated_at') {
        syncHandler();
      }
    };
    window.addEventListener('hrms_attendance_updated', syncHandler);
    window.addEventListener('hrms_active_policy_updated', syncHandler);
    window.addEventListener('hrms_leave_balance_updated', syncHandler);
    window.addEventListener('storage', storageHandler);
    return () => {
      window.removeEventListener('hrms_attendance_updated', syncHandler);
      window.removeEventListener('hrms_active_policy_updated', syncHandler);
      window.removeEventListener('hrms_leave_balance_updated', syncHandler);
      window.removeEventListener('storage', storageHandler);
    };
  }, [fetchPersonalLeaveData, fetchMyCalendarEvents, calendarMonth]);

  useEffect(() => {
    fetchMyCalendarEvents(calendarMonth);
  }, [calendarMonth, fetchMyCalendarEvents]);

  const selectedPolicy = applicablePolicies.find(
    (p) => String(p.leaveTypeId) === String(formData.leaveTypeId)
  );
  const selectedBalance = (balanceSummary?.balances || []).find(
    (b) => String(b.leaveTypeId) === String(formData.leaveTypeId)
  );
  const selectablePolicies = applicablePolicies.filter((p) => p.leaveTypeActive);
  const configuredActivePolicies = selectablePolicies.filter((p) => p.hasActivePolicy);

  useEffect(() => {
    if (!formData.leaveTypeId) {
      setPreview(null);
      setPreviewError('');
      return undefined;
    }

    let active = true;
    const effectiveEndDate = formData.isHalfDay ? formData.startDate : formData.endDate;
    setPreviewLoading(true);
    setPreviewError('');

    const previewRequest = axios.post(
      LEAVE_API.PREVIEW_LEAVE,
      {
        leaveTypeId: Number(formData.leaveTypeId),
        startDate: formData.startDate || null,
        endDate: effectiveEndDate || null,
        isHalfDay: Boolean(formData.isHalfDay),
        halfDaySession: formData.isHalfDay ? formData.halfDaySession : null,
      },
      { headers: getLeaveAuthHeaders() }
    );
    if (!previewRequest || typeof previewRequest.then !== 'function') {
      setPreviewLoading(false);
      return undefined;
    }

    previewRequest
      .then((res) => {
        if (!active || !res?.data) return;
        setPreview(unwrapApiData(res.data));
      })
      .catch((err) => {
        if (!active) return;
        const msg = extractApiErrorMessage(err, '');
        if (err?.response || err?.message) {
          setPreviewError(msg);
          setPreview(null);
        }
      })
      .finally(() => {
        if (active) setPreviewLoading(false);
      });

    return () => {
      active = false;
    };
  }, [
    formData.leaveTypeId,
    formData.startDate,
    formData.endDate,
    formData.isHalfDay,
    formData.halfDaySession,
  ]);

  const validateField = (field, value, currentForm = formData) => {
    switch (field) {
      case 'leaveTypeId': {
        if (!value) return 'Leave type is required';
        const pol = applicablePolicies.find((p) => String(p.leaveTypeId) === String(value));
        if (!pol || !pol.leaveTypeActive) return 'Selected leave type is inactive';
        if (!pol.hasActivePolicy) return 'No active policy is configured for the selected leave type';
        return '';
      }
      case 'startDate':
        if (!value) return 'From date is required';
        if (currentForm.endDate && !currentForm.isHalfDay && value > currentForm.endDate) {
          return 'From date cannot be after To date';
        }
        return '';
      case 'endDate':
        if (!currentForm.isHalfDay && !value) return 'To date is required';
        if (!currentForm.isHalfDay && value && currentForm.startDate && value < currentForm.startDate) {
          return 'To date cannot be before From date';
        }
        return '';
      case 'reason':
        if (!value?.trim()) return 'Reason is required';
        if (value.length > 500) return 'Reason cannot exceed 500 characters';
        return '';
      default:
        return '';
    }
  };

  const handleBlur = (field) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    setErrors((prev) => ({ ...prev, [field]: validateField(field, formData[field]) }));
  };

  const handleFormChange = (e) => {
    const { name, value, type, checked } = e.target;
    const newValue = type === 'checkbox' ? checked : value;
    setApiError('');

    setFormData((prev) => {
      const updated = { ...prev, [name]: newValue };
      if (name === 'leaveTypeId') {
        const nextPolicy = applicablePolicies.find((p) => String(p.leaveTypeId) === String(newValue));
        if (!nextPolicy?.allowHalfDay) {
          updated.isHalfDay = false;
          updated.halfDaySession = 'MORNING';
        }
      }
      if (name === 'isHalfDay' && newValue) {
        updated.endDate = updated.startDate;
      }
      if (name === 'startDate' && updated.isHalfDay) {
        updated.endDate = newValue;
      }
      if (name === 'startDate' && !prev.endDate && !updated.isHalfDay) {
        updated.endDate = newValue;
      }
      if (touched[name]) {
        setErrors((prevErr) => ({ ...prevErr, [name]: validateField(name, newValue, updated) }));
      }
      return updated;
    });
  };

  const handleResetForm = () => {
    setFormData(INITIAL_FORM);
    setErrors({});
    setTouched({});
    setApiError('');
    setPreview(null);
    setPreviewError('');
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    if (submittingRef.current || submitting) return;
    setApiError('');

    const fieldsToValidate = ['leaveTypeId', 'startDate', 'reason'];
    if (!formData.isHalfDay) fieldsToValidate.push('endDate');
    const newErrors = {};
    fieldsToValidate.forEach((f) => {
      const err = validateField(f, formData[f]);
      if (err) newErrors[f] = err;
    });
    setErrors(newErrors);
    setTouched(fieldsToValidate.reduce((acc, f) => ({ ...acc, [f]: true }), {}));
    if (Object.keys(newErrors).length > 0) {
      toast.warning('Validation Error', 'Please fix the highlighted fields');
      return;
    }

    if (!selectedPolicy || !selectedPolicy.hasActivePolicy) {
      const msg = 'No active policy is configured for the selected leave type';
      setApiError(msg);
      toast.error('Cannot Submit', msg);
      return;
    }

    if (preview && Array.isArray(preview.validationErrors) && preview.validationErrors.length > 0) {
      const msg = preview.validationErrors[0];
      setApiError(msg);
      toast.error('Validation Error', msg);
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const payload = {
        leaveTypeId: Number(formData.leaveTypeId),
        startDate: formData.startDate,
        endDate: formData.isHalfDay ? formData.startDate : formData.endDate,
        isHalfDay: Boolean(formData.isHalfDay && selectedPolicy.allowHalfDay),
        halfDaySession: formData.isHalfDay && selectedPolicy.allowHalfDay ? formData.halfDaySession : null,
        reason: formData.reason.trim(),
      };
      const res = await axios.post(LEAVE_API.APPLY_LEAVE, payload, { headers: getLeaveAuthHeaders() });
      const msg = res.data?.message || unwrapApiData(res.data) || 'Leave applied successfully';
      toast.success('Success', typeof msg === 'string' ? msg : 'Leave applied successfully');

      handleResetForm();
      setPage(0);
      window.dispatchEvent(new Event('hrms_leave_updated'));
      await Promise.all([fetchPersonalLeaveData(), fetchMyCalendarEvents(calendarMonth)]);
    } catch (error) {
      const msg = extractApiErrorMessage(error, 'Failed to submit leave request');
      setApiError(msg);
      toast.error('Application Error', msg);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleDownloadHistory = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const res = await axios.get(LEAVE_API.GET_MY_LEAVES, { headers: getLeaveAuthHeaders() });
      const latest = unwrapApiData(res.data);
      const list = Array.isArray(latest) ? latest : [];
      if (list.length === 0) {
        toast.info('No Records', 'No leave history to download.');
        return;
      }

      const csv = buildLeaveHistoryCsv(list);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `my-leave-history-${toDateOnlyString(new Date())}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
      toast.success('Downloaded', 'Leave history CSV downloaded.');
    } catch (error) {
      toast.error('Download Failed', extractApiErrorMessage(error, 'Failed to download leave history'));
    } finally {
      setDownloading(false);
    }
  };

  const filteredLeaves = leaves.filter((leave) => {
    if (statusFilter !== 'ALL' && String(leave.status || '').toUpperCase() !== statusFilter) {
      return false;
    }
    if (!searchTerm.trim()) return true;
    const term = searchTerm.toLowerCase().trim();
    return (
      (leave.leaveType || '').toLowerCase().includes(term) ||
      (leave.reason || '').toLowerCase().includes(term) ||
      (leave.status || '').toLowerCase().includes(term) ||
      formatLeaveStatusLabel(leave.status).toLowerCase().includes(term)
    );
  });

  const totalElements = filteredLeaves.length;
  const totalPages = Math.max(1, Math.ceil(totalElements / size));
  const safePage = Math.min(page, totalPages - 1);
  const paginatedLeaves = filteredLeaves.slice(safePage * size, safePage * size + size);

  const stats = {
    total: leaves.length,
    pending: leaves.filter((l) => l.status === 'PENDING' || l.status === 'PENDING_L2').length,
    approved: leaves.filter((l) => l.status === 'APPROVED').length,
    rejected: leaves.filter((l) => l.status === 'REJECTED').length,
  };

  const renderPersonalCalendar = () => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const firstDay = new Date(year, month, 1).getDay();
    const todayStr = getTodayYMD();
    const rosterMap = getRosterAssignments();
    const shiftSys = getShiftSystemSettings();
    const empId = user?.employeeId || user?.id || '';
    const cells = [];

    for (let i = 0; i < firstDay; i += 1) {
      cells.push(<div key={`empty-${i}`} className="calendar-day empty" />);
    }

    for (let day = 1; day <= daysInMonth; day += 1) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const matchedHoliday = findMatchingHolidayForEmployee({ dateStr, holidays, employee: user });
      const dayLeaves = calendarEvents.filter((ev) => {
        const s = normalizeYMD(ev.startDate);
        const e = normalizeYMD(ev.endDate || ev.startDate);
        return s && e && dateStr >= s && dateStr <= e;
      });
      const approvedLeave = dayLeaves.find((l) => String(l.status || '').toUpperCase() === 'APPROVED') || null;
      const pendingLeave = dayLeaves.find((l) => {
        const st = String(l.status || '').toUpperCase();
        return st === 'PENDING' || st === 'PENDING_L2';
      }) || null;
      const attRec = myAttendance.find((a) => normalizeYMD(a.date || a.attendanceDate || a.punchDate) === dateStr) || null;
      const isWeeklyOff = isDateWeeklyOffForEmployee({
        dateStr,
        employeeId: empId,
        rosterMap,
        activePolicy,
        shiftSystemSettings: shiftSys,
      });

      const resolved = resolveCalendarDayStatus({
        dateStr,
        todayStr,
        attendanceRecord: attRec,
        approvedLeave,
        pendingLeave,
        holiday: matchedHoliday,
        isWeeklyOff,
        mode: 'leave',
      });

      let statusClass = CALENDAR_STATUS_META[resolved.status]?.cssClass || '';
      if (!approvedLeave && !pendingLeave && !matchedHoliday && !isWeeklyOff && !attRec) {
        const rejectedLeave = dayLeaves.find((l) => String(l.status || '').toUpperCase() === 'REJECTED');
        if (rejectedLeave) statusClass = 'calendar-day-absent';
      }

      const tooltipParts = [];
      if (resolved.label) tooltipParts.push(resolved.label);
      dayLeaves.forEach((l) =>
        tooltipParts.push(
          `${formatLeaveTypeLabel(l.leaveType)} (${formatLeaveStatusLabel(l.status)})${
            l.isHalfDay ? ` - ${l.halfDaySession || 'Half Day'}` : ''
          }`
        )
      );

      cells.push(
        <div
          key={dateStr}
          className={`calendar-day ${statusClass} ${dateStr === todayStr ? 'calendar-day-today' : ''}`}
          title={tooltipParts.join('\n') || 'Working Day'}
        >
          <span className="calendar-day-number">{day}</span>
          {(statusClass && statusClass !== 'calendar-day-future') && <span className="calendar-day-indicator" />}
        </div>
      );
    }

    return cells;
  };

  if (loading && leaves.length === 0 && !balanceSummary) {
    return <LoadingSpinner message="Loading your leave workspace..." />;
  }

  const availableDisplay = preview
    ? `${Number(preview.availableBalance || 0).toFixed(2)} days`
    : selectedBalance
      ? `${Number(selectedBalance.remaining || 0).toFixed(2)} days`
      : 'Select leave type';

  const calculatedDaysDisplay = previewLoading
    ? 'Calculating...'
    : preview && formData.startDate
      ? `${Number(preview.chargeableDays || 0).toFixed(2)} day${Number(preview.chargeableDays) === 1 ? '' : 's'}`
      : 'Pick dates';

  const joiningBackOnDisplay = previewLoading
    ? 'Calculating...'
    : preview?.joiningBackOn
      ? `${formatDisplayDate(preview.joiningBackOn)}${preview.joiningBackOnNote ? ` (${preview.joiningBackOnNote})` : ''}`
      : formData.startDate
        ? 'Calculated after valid dates'
        : 'Pick dates';

  return (
    <div className="emp-root">
      {/* Header */}
      <div className="emp-header" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 className="emp-title">My Leave Center</h1>
          <p className="emp-subtitle">
            Apply for leave, inspect live policy balances, track approvals, and export your leave history.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className={activeSection === 'workspace' ? 'emp-add-btn' : 'emp-back-btn'}
            onClick={() => setActiveSection('workspace')}
          >
            <FaListUl size={12} /> Apply & Requests
          </button>
          <button
            type="button"
            className={activeSection === 'calendar' ? 'emp-add-btn' : 'emp-back-btn'}
            onClick={() => setActiveSection('calendar')}
          >
            <FaCalendarAlt size={12} /> My Leave Calendar
          </button>
          <button
            type="button"
            className="emp-back-btn"
            onClick={() => {
              setActiveSection('workspace');
              setApiError('');
              setTimeout(() => applyFormRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }), 0);
            }}
          >
            <FaPlus size={12} /> Apply Leave
          </button>
        </div>
      </div>

      {/* Read-only Employee Leave Metadata Bar */}
      {balanceSummary && (
        <div
          className="emp-table-card"
          style={{
            padding: '14px 18px',
            marginBottom: '18px',
            display: 'flex',
            flexWrap: 'wrap',
            gap: '18px',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <FaUserTie color="var(--accent-indigo)" size={16} />
            <div style={{ fontSize: '13px' }}>
              <span style={{ color: 'var(--text-muted)' }}>
                {currentUserRole === 'MANAGER' ? 'Approval Routed To: ' : 'Reporting Manager: '}
              </span>
              <strong>
                {currentUserRole === 'MANAGER'
                  ? 'HR (1-Level Final)'
                  : balanceSummary.reportingManagerName || 'Not Assigned'}
              </strong>
            </div>
          </div>
          <div style={{ fontSize: '13px' }}>
            <span style={{ color: 'var(--text-muted)' }}>Joining Date: </span>
            <strong>{formatDisplayDate(balanceSummary.joiningDate)}</strong>
          </div>
          <div style={{ fontSize: '13px' }}>
            <span style={{ color: 'var(--text-muted)' }}>Department / Branch: </span>
            <strong>
              {balanceSummary.departmentName || '-'}
              {balanceSummary.branchName ? ` • ${balanceSummary.branchName}` : ''}
            </strong>
          </div>
        </div>
      )}

      {/* MY LEAVE CALENDAR */}
      {activeSection === 'calendar' && (
        <div className="attendance-table-card" style={{ overflow: 'visible', marginBottom: '24px' }}>
          <div
            style={{
              padding: '16px 20px',
              borderBottom: '1px solid var(--border-light)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '10px',
            }}
          >
            <div>
              <h3 style={{ fontSize: '16px', fontWeight: 700, margin: 0 }}>My Leave Calendar</h3>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                {calendarMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })} • Personal leaves & public holidays
              </p>
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                className="calendar-nav-btn"
                onClick={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1))}
              >
                <FaChevronLeft size={12} />
              </button>
              <button
                type="button"
                className="calendar-nav-btn"
                onClick={() => setCalendarMonth(new Date())}
              >
                Today
              </button>
              <button
                type="button"
                className="calendar-nav-btn"
                onClick={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1))}
              >
                <FaChevronRight size={12} />
              </button>
            </div>
          </div>

          <div className="attendance-root" style={{ padding: '18px' }}>
            <style>{ATTENDANCE_CALENDAR_SCOPED_CSS}</style>
            <div className="calendar-grid">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d} className="calendar-weekday" style={{ fontSize: '13px', padding: '8px' }}>
                  {d}
                </div>
              ))}
              {renderPersonalCalendar()}
            </div>
            <div className="calendar-legend" style={{ gap: '12px', paddingTop: '14px', flexWrap: 'wrap' }}>
              <div className="legend-item"><span className="legend-color present-color" /><span>Present</span></div>
              <div className="legend-item"><span className="legend-color absent-color" /><span>Absent</span></div>
              <div className="legend-item"><span className="legend-color leave-color" /><span>Approved Leave</span></div>
              <div className="legend-item"><span className="legend-color halfday-color" /><span>Half Day</span></div>
              <div className="legend-item"><span className="legend-color weekend-color" /><span>Weekly Off</span></div>
              <div className="legend-item"><span className="legend-color holiday-color" /><span>Holiday</span></div>
              <div className="legend-item"><span className="legend-color pending-leave-color" /><span>Pending Leave</span></div>
              <div className="legend-item"><span className="legend-color future-color" /><span>Upcoming Working Day</span></div>
            </div>
          </div>
        </div>
      )}

      {/* MAIN WORKSPACE: APPLY LEAVE + SIDE PANEL ABOVE, REQUESTS & BALANCES BELOW */}
      {activeSection === 'workspace' && (
        <>
          <div className="lm-apply-layout" ref={applyFormRef}>
            {/* MAIN SECTION: LEAVE APPLICATION */}
            <div className="emp-form-wrap">
              <div
                style={{
                  padding: '16px 20px',
                  borderBottom: '1px solid var(--border-light)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '8px',
                }}
              >
                <div>
                  <h2 style={{ fontSize: '17px', fontWeight: 700, margin: 0 }}>Leave Application</h2>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                    Calculated days, balances, and return dates update live from HR&apos;s active policy.
                  </p>
                </div>
                <span className="emp-pill emp-pill--indigo">
                  {configuredActivePolicies.length} Active Type{configuredActivePolicies.length === 1 ? '' : 's'}
                </span>
              </div>

              <form onSubmit={handleFormSubmit} noValidate className="emp-form-compact">
                {apiError && (
                  <div
                    role="alert"
                    style={{
                      background: '#fee2e2',
                      border: '1px solid #fecaca',
                      color: '#b91c1c',
                      padding: '10px 14px',
                      borderRadius: '10px',
                      fontSize: '13px',
                      marginBottom: '14px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                    }}
                  >
                    <FaExclamationCircle size={14} />
                    <span>{apiError}</span>
                  </div>
                )}

                {previewError && (
                  <div
                    style={{
                      background: '#fef2f2',
                      border: '1px solid #fecaca',
                      color: '#b91c1c',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      marginBottom: '12px',
                      fontSize: '13px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                    }}
                  >
                    <FaExclamationCircle size={13} />
                    <span>{previewError}</span>
                  </div>
                )}

                {preview && Array.isArray(preview.validationErrors) && preview.validationErrors.length > 0 && (
                  <div
                    style={{
                      background: '#fffbeb',
                      border: '1px solid #fde68a',
                      color: '#92400e',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      marginBottom: '12px',
                      fontSize: '13px',
                    }}
                  >
                    <strong style={{ display: 'block', marginBottom: '4px' }}>Policy Validation</strong>
                    <ul style={{ margin: 0, paddingLeft: '18px' }}>
                      {preview.validationErrors.map((errMsg, idx) => (
                        <li key={idx}>{errMsg}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Read-only Reporting Manager & Joining Date strip */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                    gap: '10px',
                    marginBottom: '14px',
                    padding: '10px 12px',
                    borderRadius: '10px',
                    background: '#f8fafc',
                    border: '1px solid var(--border-light)',
                  }}
                >
                  <div>
                    <div className="lm-readonly-label">
                      {currentUserRole === 'MANAGER'
                        ? 'APPROVAL ROUTED TO (1-LEVEL)'
                        : currentUserRole === 'HR'
                        ? 'REPORTING MANAGER (1-LEVEL FINAL)'
                        : 'REPORTING MANAGER (READ-ONLY)'}
                    </div>
                    <div style={{ fontSize: '13px', fontWeight: 700, marginTop: '2px' }}>
                      {currentUserRole === 'MANAGER'
                        ? 'HR Reviewer (Final Approval)'
                        : preview?.reportingManagerName || balanceSummary?.reportingManagerName || 'Not Assigned'}
                    </div>
                  </div>
                  <div>
                    <div className="lm-readonly-label">JOINING DATE</div>
                    <div style={{ fontSize: '13px', fontWeight: 700, marginTop: '2px' }}>
                      {formatDisplayDate(preview?.joiningDate || balanceSummary?.joiningDate)}
                    </div>
                  </div>
                </div>

                {/* Read-only Calculated Leave Days, Available Balance, Joining Back On */}
                <div className="lm-readonly-grid">
                  <div className="lm-readonly-box">
                    <div className="lm-readonly-label">Calculated Leave Days</div>
                    <div className="lm-readonly-val" style={{ color: '#0f766e' }}>
                      {calculatedDaysDisplay}
                    </div>
                  </div>
                  <div className="lm-readonly-box">
                    <div className="lm-readonly-label">Available Balance</div>
                    <div className="lm-readonly-val" style={{ color: 'var(--accent-indigo)' }}>
                      {availableDisplay}
                    </div>
                  </div>
                  <div className="lm-readonly-box">
                    <div className="lm-readonly-label">Joining Back On</div>
                    <div className="lm-readonly-val" style={{ fontSize: '13px' }}>
                      {joiningBackOnDisplay}
                    </div>
                  </div>
                </div>

                {/* Your Leave Balance summary strip (from HR-set database balances) */}
                {(balanceSummary?.balances || []).length > 0 && (
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '8px',
                      alignItems: 'center',
                      marginBottom: '14px',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      background: '#f0f9ff',
                      border: '1px solid #bae6fd',
                      fontSize: '12px',
                      color: '#0c4a6e',
                    }}
                  >
                    <strong style={{ marginRight: '4px' }}>Your Leave Balance:</strong>
                    {balanceSummary.balances.map((b) => (
                      <span
                        key={b.leaveTypeId}
                        style={{
                          background: '#fff',
                          border: '1px solid #bae6fd',
                          borderRadius: '8px',
                          padding: '3px 8px',
                          fontWeight: 600,
                        }}
                      >
                        {formatLeaveTypeLabel(b.leaveTypeName)}: {Number(b.remaining || 0).toFixed(2)}d
                      </span>
                    ))}
                  </div>
                )}

                <div className="emp-form-section-compact" style={{ marginBottom: 0 }}>
                  <div className="emp-form-grid-3col">
                    <div className={`emp-field-compact ${errors.leaveTypeId && touched.leaveTypeId ? 'has-error' : ''}`}>
                      <label htmlFor="leave-type-select">
                        Leave Type <span className="req">*</span>
                      </label>
                      <select
                        id="leave-type-select"
                        name="leaveTypeId"
                        value={formData.leaveTypeId}
                        onChange={handleFormChange}
                        onBlur={() => handleBlur('leaveTypeId')}
                        disabled={submitting}
                      >
                        <option value="">Select leave type</option>
                        {selectablePolicies.map((pol) => {
                          const matchedBal = (balanceSummary?.balances || []).find(
                            (b) => String(b.leaveTypeId) === String(pol.leaveTypeId)
                          );
                          return (
                            <option key={pol.leaveTypeId} value={pol.leaveTypeId} disabled={!pol.hasActivePolicy}>
                              {formatLeaveTypeLabel(pol.leaveTypeName)}
                              {pol.hasActivePolicy
                                ? `${matchedBal ? ` (Balance: ${Number(matchedBal.remaining || 0).toFixed(2)}d)` : ''}${
                                    pol.maxDaysPerYear ? ` · ${pol.maxDaysPerYear} days/yr` : ''
                                  }`
                                : ' — No active policy'}
                            </option>
                          );
                        })}
                      </select>
                      <FieldError msg={errors.leaveTypeId} />
                      {formData.leaveTypeId && (selectedBalance || preview) && (
                        <small style={{ color: '#0369a1', fontSize: '11px', fontWeight: 600 }}>
                          Your balance is{' '}
                          {Number(
                            preview?.availableBalance ?? selectedBalance?.remaining ?? 0
                          ).toFixed(2)}{' '}
                          days
                        </small>
                      )}
                      {selectablePolicies.length === 0 && (
                        <small style={{ color: '#b45309', fontSize: '11px' }}>
                          No active leave types configured. Contact HR.
                        </small>
                      )}
                      {selectedPolicy && !selectedPolicy.hasActivePolicy && (
                        <small style={{ color: '#b91c1c', fontSize: '11px' }}>
                          No active policy is configured for this leave type.
                        </small>
                      )}
                    </div>

                    <div className={`emp-field-compact ${errors.startDate && touched.startDate ? 'has-error' : ''}`}>
                      <label htmlFor="leave-start-date">
                        From Date <span className="req">*</span>
                      </label>
                      <input
                        id="leave-start-date"
                        type="date"
                        name="startDate"
                        value={formData.startDate}
                        onChange={handleFormChange}
                        onBlur={() => handleBlur('startDate')}
                        disabled={submitting}
                      />
                      <FieldError msg={errors.startDate} />
                    </div>

                    <div className={`emp-field-compact ${!formData.isHalfDay && errors.endDate && touched.endDate ? 'has-error' : ''}`}>
                      <label htmlFor="leave-end-date">
                        To Date {!formData.isHalfDay && <span className="req">*</span>}
                      </label>
                      <input
                        id="leave-end-date"
                        type="date"
                        name="endDate"
                        value={formData.isHalfDay ? formData.startDate : formData.endDate}
                        onChange={handleFormChange}
                        onBlur={() => handleBlur('endDate')}
                        disabled={submitting || formData.isHalfDay}
                      />
                      <FieldError msg={!formData.isHalfDay ? errors.endDate : ''} />
                    </div>

                    {selectedPolicy?.allowHalfDay && (
                      <div className="emp-field-compact">
                        <label htmlFor="leave-half-day">Half-Day Option</label>
                        <label
                          htmlFor="leave-half-day"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            padding: '7px 10px',
                            border: '1px solid var(--border-medium)',
                            borderRadius: '6px',
                            background: formData.isHalfDay ? '#fdf2f8' : '#fff',
                            cursor: submitting ? 'not-allowed' : 'pointer',
                            marginBottom: 0,
                          }}
                        >
                          <input
                            id="leave-half-day"
                            type="checkbox"
                            name="isHalfDay"
                            checked={formData.isHalfDay}
                            onChange={handleFormChange}
                            disabled={submitting}
                            style={{ width: '15px', height: '15px', margin: 0 }}
                          />
                          <span>Apply as Half-Day (0.5 day)</span>
                        </label>
                      </div>
                    )}

                    {formData.isHalfDay && selectedPolicy?.allowHalfDay && (
                      <div className="emp-field-compact">
                        <label htmlFor="leave-half-session">
                          Half-Day Session <span className="req">*</span>
                        </label>
                        <select
                          id="leave-half-session"
                          name="halfDaySession"
                          value={formData.halfDaySession}
                          onChange={handleFormChange}
                          disabled={submitting}
                        >
                          <option value="MORNING">Morning (First Half)</option>
                          <option value="AFTERNOON">Afternoon (Second Half)</option>
                        </select>
                      </div>
                    )}

                    <div
                      className={`emp-field-compact ${errors.reason && touched.reason ? 'has-error' : ''}`}
                      style={{ gridColumn: '1 / -1' }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <label htmlFor="leave-reason">
                          Reason <span className="req">*</span>
                        </label>
                        <span className="char-count">{(formData.reason || '').length}/500</span>
                      </div>
                      <textarea
                        id="leave-reason"
                        rows="3"
                        name="reason"
                        value={formData.reason}
                        onChange={handleFormChange}
                        onBlur={() => handleBlur('reason')}
                        placeholder="Reason for leave..."
                        maxLength={500}
                        disabled={submitting}
                      />
                      <FieldError msg={errors.reason} />
                    </div>
                  </div>
                </div>

                <div className="lm-form-actions">
                  <button
                    type="button"
                    className="emp-cancel-btn"
                    onClick={handleResetForm}
                    disabled={submitting}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  >
                    <FaUndo size={11} /> Reset
                  </button>
                  <button
                    type="submit"
                    className="emp-submit-btn"
                    disabled={submitting || (selectedPolicy && !selectedPolicy.hasActivePolicy)}
                  >
                    {submitting ? (
                      <>
                        <FaSpinner className="emp-spinner" /> Submitting...
                      </>
                    ) : (
                      <>
                        <FaSave size={12} /> Submit Leave Request
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>

            {/* SIDE PANEL: SELECTED LEAVE TYPE BALANCE & POLICY DETAILS */}
            <aside className="emp-table-card lm-side-panel">
              <div style={{ padding: '16px 18px', borderBottom: '1px solid var(--border-light)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <FaShieldAlt color="var(--accent-indigo)" size={15} />
                  <h3 style={{ fontSize: '15px', fontWeight: 700, margin: 0 }}>
                    {selectedPolicy
                      ? `${formatLeaveTypeLabel(selectedPolicy.leaveTypeName)} Policy & Balance`
                      : 'Balance & Policy Summary'}
                  </h3>
                </div>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                  {selectedPolicy
                    ? `Cycle ${preview?.balanceYear || balanceSummary?.year || new Date().getFullYear()}`
                    : 'Choose a leave type to view live entitlements and rules'}
                </p>
              </div>

              <div style={{ padding: '16px 18px' }}>
                {selectedPolicy ? (
                  <>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr',
                        gap: '10px',
                        marginBottom: '14px',
                      }}
                    >
                      <div className="lm-readonly-box">
                        <div className="lm-readonly-label">Annual Limit</div>
                        <div className="lm-readonly-val">
                          {preview
                            ? `${Number(preview.annualEntitlement || 0).toFixed(2)}d`
                            : selectedBalance?.maxDaysPerYear != null
                              ? `${Number(selectedBalance.maxDaysPerYear).toFixed(2)}d`
                              : selectedPolicy.maxDaysPerYear != null
                                ? `${Number(selectedPolicy.maxDaysPerYear).toFixed(2)}d`
                                : '—'}
                        </div>
                      </div>
                      <div className="lm-readonly-box">
                        <div className="lm-readonly-label">Credited</div>
                        <div className="lm-readonly-val">
                          {preview
                            ? `${Number(preview.creditedEntitlement || 0).toFixed(2)}d`
                            : selectedBalance
                              ? `${Number(selectedBalance.totalAllocated || 0).toFixed(2)}d`
                              : '0.00d'}
                        </div>
                      </div>
                      <div className="lm-readonly-box">
                        <div className="lm-readonly-label">Carried Forward</div>
                        <div className="lm-readonly-val">
                          {preview
                            ? `${Number(preview.carriedForward || 0).toFixed(2)}d`
                            : selectedBalance
                              ? `${Number(selectedBalance.carriedForward || 0).toFixed(2)}d`
                              : '0.00d'}
                        </div>
                      </div>
                      <div className="lm-readonly-box">
                        <div className="lm-readonly-label">Leaves Used</div>
                        <div className="lm-readonly-val">
                          {preview
                            ? `${Number(preview.used || 0).toFixed(2)}d`
                            : selectedBalance
                              ? `${Number(selectedBalance.used || 0).toFixed(2)}d`
                              : '0.00d'}
                        </div>
                      </div>
                    </div>

                    <div
                      style={{
                        padding: '12px',
                        borderRadius: '10px',
                        background: selectedPolicy.hasActivePolicy ? '#fdf2f8' : '#fef2f2',
                        border: `1px solid ${selectedPolicy.hasActivePolicy ? 'var(--accent-indigo-pale)' : '#fecaca'}`,
                        marginBottom: '14px',
                      }}
                    >
                      <div className="lm-readonly-label">Available Balance</div>
                      <div
                        style={{
                          fontSize: '20px',
                          fontWeight: 700,
                          color: selectedPolicy.hasActivePolicy ? 'var(--accent-indigo)' : '#b91c1c',
                        }}
                      >
                        {availableDisplay}
                      </div>
                    </div>

                    <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '8px' }}>
                      Applicable Policy Rules
                    </div>
                    {selectedPolicy.hasActivePolicy ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '12px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span style={{ color: 'var(--text-muted)' }}>Allocation Method</span>
                          <strong>{formatAllocationMethod(selectedPolicy.allocationMethod)}</strong>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span style={{ color: 'var(--text-muted)' }}>Half-Day Leave</span>
                          <strong>{selectedPolicy.allowHalfDay ? 'Permitted' : 'Not Permitted'}</strong>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span style={{ color: 'var(--text-muted)' }}>Backdated Leave</span>
                          <strong>{selectedPolicy.allowBackdatedLeave ? 'Allowed' : 'Not Allowed'}</strong>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span style={{ color: 'var(--text-muted)' }}>Max Days / Request</span>
                          <strong>{selectedPolicy.maxLeaveDaysPerRequest ? `${selectedPolicy.maxLeaveDaysPerRequest} days` : 'No cap'}</strong>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span style={{ color: 'var(--text-muted)' }}>Sandwich Policy</span>
                          <strong>{selectedPolicy.sandwichPolicyEnabled ? 'Enabled' : 'Disabled'}</strong>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span style={{ color: 'var(--text-muted)' }}>Holidays Counted</span>
                          <strong>{selectedPolicy.holidayIncludedInLeave ? 'Yes' : 'Excluded'}</strong>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span style={{ color: 'var(--text-muted)' }}>Weekends Counted</span>
                          <strong>{selectedPolicy.weekendIncludedInLeave ? 'Yes' : 'Excluded'}</strong>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span style={{ color: 'var(--text-muted)' }}>Supporting Document</span>
                          <strong>{selectedPolicy.documentRequired ? 'Required' : 'Optional'}</strong>
                        </div>
                      </div>
                    ) : (
                      <div style={{ fontSize: '12px', color: '#b91c1c' }}>
                        No active policy is configured for this leave type. Ask HR to activate a policy before applying.
                      </div>
                    )}
                  </>
                ) : (
                  <div style={{ textAlign: 'center', padding: '18px 8px', color: 'var(--text-muted)', fontSize: '13px' }}>
                    <FaInfoCircle size={22} style={{ marginBottom: '8px', color: 'var(--accent-indigo)' }} />
                    <p style={{ margin: '0 0 12px' }}>
                      Select a leave type in the form to inspect your exact balance and active HR rules.
                    </p>
                    {configuredActivePolicies.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', justifyContent: 'center' }}>
                        {configuredActivePolicies.map((pol) => (
                          <button
                            key={pol.leaveTypeId}
                            type="button"
                            className="emp-page-btn"
                            onClick={() =>
                              handleFormChange({
                                target: { name: 'leaveTypeId', value: String(pol.leaveTypeId), type: 'select-one' },
                              })
                            }
                          >
                            {formatLeaveTypeLabel(pol.leaveTypeName)}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </aside>
          </div>

          {/* My Balance Section */}
          {(() => {
            const allBalances = balanceSummary?.balances || [];
            const balanceTotal = allBalances.length;
            const balanceTotalPages = Math.max(1, Math.ceil(balanceTotal / BALANCE_PAGE_SIZE));
            const safeBalancePage = Math.min(balancePage, balanceTotalPages - 1);
            const visibleBalances = allBalances.slice(
              safeBalancePage * BALANCE_PAGE_SIZE,
              safeBalancePage * BALANCE_PAGE_SIZE + BALANCE_PAGE_SIZE
            );
            return (
              <div className="emp-table-card" style={{ marginBottom: '22px', borderRadius: '14px', overflow: 'hidden' }}>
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
                    <FaWallet color="var(--accent-indigo)" />
                    <h2 style={{ fontSize: '16px', fontWeight: 700, margin: 0 }}>
                      My Balance ({balanceSummary?.year || new Date().getFullYear()})
                    </h2>
                    {balanceTotal > 0 && (
                      <span
                        style={{
                          fontSize: '11px',
                          fontWeight: 700,
                          color: '#9d174d',
                          background: '#fdf2f8',
                          padding: '2px 9px',
                          borderRadius: '999px',
                        }}
                      >
                        {balanceTotal} types
                      </span>
                    )}
                  </div>
                  <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                    Read-only balances computed from active policy & approved requests
                  </span>
                </div>

                <div className="emp-table-wrap">
                  <table className="emp-table">
                    <thead>
                      <tr>
                        <th>Leave Type</th>
                        <th>Auto-Calc (From Joining)</th>
                        <th>Entitlement</th>
                        <th>Carried Balance</th>
                        <th>Leaves Used</th>
                        <th>Available Balance</th>
                        <th>Policy</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleBalances.length > 0 ? (
                        visibleBalances.map((b) => (
                          <tr key={b.leaveTypeId} className="emp-row">
                            <td style={{ fontWeight: 600 }}>{formatLeaveTypeLabel(b.leaveTypeName)}</td>
                            <td style={{ fontSize: '12px', color: '#0369a1', fontWeight: 600 }}>
                              {b.autoCalculatedFromJoining != null
                                ? `${Number(b.autoCalculatedFromJoining).toFixed(2)}d`
                                : '—'}
                            </td>
                            <td>{Number(b.totalAllocated || 0).toFixed(2)}</td>
                            <td>{Number(b.carriedForward || 0).toFixed(2)}</td>
                            <td>{Number(b.used || 0).toFixed(2)}</td>
                            <td style={{ fontWeight: 700, color: 'var(--accent-indigo)' }}>
                              {Number(b.remaining || 0).toFixed(2)}
                            </td>
                            <td>
                              <span
                                className="emp-pill"
                                style={{
                                  background: b.hasActivePolicy ? '#d1fae5' : '#fef3c7',
                                  color: b.hasActivePolicy ? '#065f46' : '#92400e',
                                }}
                              >
                                {b.hasActivePolicy
                                  ? b.allowHalfDay
                                    ? 'Active (Half-Day OK)'
                                    : 'Active'
                                  : 'No Active Policy'}
                              </span>
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan="7" className="emp-empty">
                            <div className="emp-empty-inner">
                              <p>No leave balances initialized for {balanceSummary?.year || new Date().getFullYear()}</p>
                              <small>Contact HR if your leave balances have not been allocated yet</small>
                            </div>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {balanceTotal > BALANCE_PAGE_SIZE && (
                  <div
                    className="emp-pagination"
                    style={{
                      padding: '12px 18px',
                      borderTop: '1px solid var(--border-light)',
                      background: '#fafafa',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '10px',
                    }}
                  >
                    <span className="emp-page-info" style={{ fontSize: '12.5px', color: '#475569' }}>
                      Showing <strong>{safeBalancePage * BALANCE_PAGE_SIZE + 1}</strong>–
                      <strong>{Math.min((safeBalancePage + 1) * BALANCE_PAGE_SIZE, balanceTotal)}</strong> of{' '}
                      <strong>{balanceTotal}</strong> leave types
                    </span>
                    <div className="emp-page-controls" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <button
                        type="button"
                        className="emp-page-btn"
                        disabled={safeBalancePage === 0}
                        onClick={() => setBalancePage((p) => Math.max(0, p - 1))}
                      >
                        ← Prev
                      </button>
                      {Array.from({ length: balanceTotalPages }, (_, i) => (
                        <button
                          key={i}
                          type="button"
                          className="emp-page-btn"
                          onClick={() => setBalancePage(i)}
                          style={
                            i === safeBalancePage
                              ? {
                                  background: '#9d174d',
                                  color: '#fff',
                                  borderColor: '#9d174d',
                                  fontWeight: 700,
                                }
                              : undefined
                          }
                        >
                          {i + 1}
                        </button>
                      ))}
                      <button
                        type="button"
                        className="emp-page-btn"
                        disabled={safeBalancePage + 1 >= balanceTotalPages}
                        onClick={() => setBalancePage((p) => Math.min(balanceTotalPages - 1, p + 1))}
                      >
                        Next →
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Summary Cards */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
              gap: '14px',
              marginBottom: '18px',
            }}
          >
            <div className="stat-card" style={{ padding: '16px', textAlign: 'center' }}>
              <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)' }}>TOTAL REQUESTS</div>
              <div style={{ fontSize: '26px', fontWeight: 700, marginTop: '4px' }}>{stats.total}</div>
            </div>
            <div className="stat-card" style={{ padding: '16px', textAlign: 'center' }}>
              <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)' }}>PENDING</div>
              <div style={{ fontSize: '26px', fontWeight: 700, color: '#f59e0b', marginTop: '4px' }}>{stats.pending}</div>
            </div>
            <div className="stat-card" style={{ padding: '16px', textAlign: 'center' }}>
              <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)' }}>APPROVED</div>
              <div style={{ fontSize: '26px', fontWeight: 700, color: '#10b981', marginTop: '4px' }}>{stats.approved}</div>
            </div>
            <div className="stat-card" style={{ padding: '16px', textAlign: 'center' }}>
              <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)' }}>REJECTED</div>
              <div style={{ fontSize: '26px', fontWeight: 700, color: '#ef4444', marginTop: '4px' }}>{stats.rejected}</div>
            </div>
          </div>

          {/* My Requests Section with Download My Leave History */}
          <div className="emp-table-card">
            <div
              style={{
                padding: '14px 18px',
                borderBottom: '1px solid var(--border-light)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '12px',
              }}
            >
              <div>
                <h2 style={{ fontSize: '16px', fontWeight: 700, margin: 0 }}>My Requests</h2>
                <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  {totalElements} matching request{totalElements === 1 ? '' : 's'}
                </span>
              </div>

              <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                <div className="emp-search-wrap" style={{ width: '210px' }}>
                  <FaSearch className="emp-search-icon" size={12} />
                  <input
                    className="emp-search-input"
                    type="text"
                    placeholder="Search requests..."
                    value={searchTerm}
                    onChange={(e) => {
                      setSearchTerm(e.target.value);
                      setPage(0);
                    }}
                  />
                  {searchTerm && (
                    <button className="emp-search-clear" onClick={() => setSearchTerm('')}>
                      <FaTimes size={11} />
                    </button>
                  )}
                </div>

                <select
                  className="filter-select"
                  style={{ width: 'auto', minWidth: '155px' }}
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(0);
                  }}
                >
                  <option value="ALL">All Statuses</option>
                  <option value="PENDING">Pending Manager</option>
                  <option value="PENDING_L2">Pending HR</option>
                  <option value="APPROVED">Approved</option>
                  <option value="REJECTED">Rejected</option>
                </select>

                <button
                  type="button"
                  className="emp-back-btn"
                  onClick={() => setActiveSection('calendar')}
                >
                  <FaCalendarAlt size={12} /> Calendar
                </button>

                <button
                  type="button"
                  className="emp-add-btn"
                  onClick={handleDownloadHistory}
                  disabled={downloading}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <FaDownload size={12} />
                  {downloading ? 'Downloading...' : 'Download My Leave History'}
                </button>
              </div>
            </div>

            <div className="emp-table-wrap">
              <table className="emp-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Leave Type</th>
                    <th>Dates</th>
                    <th>Days</th>
                    <th>Balance</th>
                    <th>Session</th>
                    <th>Applied On</th>
                    <th>Last Decision On</th>
                    <th>Status</th>
                    <th>Stage / Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedLeaves.length > 0 ? (
                    paginatedLeaves.map((leave, idx) => {
                      const badge = getLeaveStatusBadgeStyle(leave.status);
                      const stageNote =
                        leave.status === 'REJECTED'
                          ? leave.rejectionReason || 'Rejected'
                          : leave.status === 'PENDING'
                          ? currentUserRole === 'MANAGER'
                            ? `Step 1/1: HR (${leave.currentApproverName || 'Assigned HR'})`
                            : currentUserRole === 'HR'
                            ? `Step 1/1: Manager (${leave.currentApproverName || 'Assigned Manager'})`
                            : `Step 1/2: Manager (${leave.currentApproverName || 'Assigned Manager'})`
                          : leave.status === 'PENDING_L2'
                          ? `Step 2/2: HR (${leave.currentApproverName || 'Assigned HR'})`
                          : leave.status === 'APPROVED'
                          ? currentUserRole === 'MANAGER'
                            ? 'Completed (HR Approved)'
                            : currentUserRole === 'HR'
                            ? 'Completed (Manager Approved)'
                            : 'Completed (Manager & HR Approved)'
                          : leave.reason || '-';
                      return (
                        <tr key={leave.leaveId || idx} className="emp-row">
                          <td className="emp-sno">{safePage * size + idx + 1}</td>
                          <td>
                            <span className="emp-pill emp-pill--indigo">
                              {formatLeaveTypeLabel(leave.leaveType)}
                            </span>
                          </td>
                          <td className="emp-date">
                            {formatDisplayDate(leave.startDate)} → {formatDisplayDate(leave.endDate || leave.startDate)}
                          </td>
                          <td>{leave.totalDays != null ? Number(leave.totalDays).toFixed(2) : '-'}</td>
                          <td style={{ fontWeight: 600, color: 'var(--accent-indigo)' }}>
                            {leave.remainingBalance != null ? `${Number(leave.remainingBalance).toFixed(2)}d` : '-'}
                          </td>
                          <td>{leave.isHalfDay ? leave.halfDaySession || 'Half Day' : 'Full Day'}</td>
                          <td className="emp-date">{formatDisplayDate(leave.appliedOn)}</td>
                          <td className="emp-date">{formatDisplayDate(leave.lastDecisionOn)}</td>
                          <td>
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                padding: '4px 10px',
                                borderRadius: '20px',
                                fontSize: '11px',
                                fontWeight: 600,
                                background: badge.bg,
                                color: badge.color,
                              }}
                            >
                              {leave.status === 'APPROVED' && <FaCheckCircle size={10} />}
                              {leave.status === 'REJECTED' && <FaTimesCircle size={10} />}
                              {(leave.status === 'PENDING' || leave.status === 'PENDING_L2') && <FaClock size={10} />}
                              {formatLeaveStatusLabel(leave.status)}
                            </span>
                          </td>
                          <td style={{ maxWidth: '220px', whiteSpace: 'normal', fontSize: '12px', color: '#4a5082' }}>
                            {stageNote}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan="10" className="emp-empty">
                        <div className="emp-empty-inner">
                          <span className="emp-empty-icon">📋</span>
                          <p>No leave requests found</p>
                          <small>Use the Leave Application form above to submit a request</small>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {totalElements > 0 && (
              <div
                className="emp-pagination"
                style={{
                  padding: '12px 18px',
                  borderTop: '1px solid var(--border-light)',
                  background: '#fafafa',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '12px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                  <span className="emp-page-info" style={{ fontSize: '12.5px', color: '#475569' }}>
                    Showing <strong>{safePage * size + 1}</strong>–
                    <strong>{Math.min((safePage + 1) * size, totalElements)}</strong> of{' '}
                    <strong>{totalElements}</strong> request{totalElements === 1 ? '' : 's'}
                  </span>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: '#64748b' }}>
                    Rows:
                    <select
                      aria-label="Requests per page"
                      value={size}
                      onChange={(e) => {
                        setSize(Number(e.target.value));
                        setPage(0);
                      }}
                      style={{
                        border: '1px solid #cbd5e1',
                        borderRadius: '6px',
                        padding: '3px 6px',
                        fontSize: '12px',
                        background: '#fff',
                        color: '#0f172a',
                      }}
                    >
                      <option value={5}>5</option>
                      <option value={10}>10</option>
                      <option value={20}>20</option>
                    </select>
                  </label>
                </div>

                <div className="emp-page-controls" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <button
                    type="button"
                    className="emp-page-btn"
                    disabled={safePage === 0}
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                  >
                    ← Prev
                  </button>
                  {Array.from({ length: totalPages }, (_, i) => (
                    <button
                      key={i}
                      type="button"
                      className="emp-page-btn"
                      onClick={() => setPage(i)}
                      style={
                        i === safePage
                          ? {
                              background: '#9d174d',
                              color: '#fff',
                              borderColor: '#9d174d',
                              fontWeight: 700,
                            }
                          : undefined
                      }
                    >
                      {i + 1}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="emp-page-btn"
                    disabled={safePage + 1 >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                  >
                    Next →
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default LeaveManagement;
