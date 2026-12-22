import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import axios from 'axios';
import { FaSearch, FaCalendarAlt, FaCheckCircle, FaTimesCircle, FaClock, FaUmbrellaBeach, FaChevronLeft, FaChevronRight, FaChevronDown, FaEye, FaHistory, FaCalendarCheck, FaExclamationTriangle } from 'react-icons/fa';
import { BASE_URL, API_ENDPOINTS, STORAGE_KEYS } from '../config/api.config';
import { toast, ToastContainer } from '../components/Toast';
import {
  filterBackendRecordsForCurrentEmployee,
  format12Hour,
  extractBackendErrorMessage,
  formatBackendStatusLabel,
  computeWorkingDaysStats,
  getRosterAssignments,
  getShiftSystemSettings,
  ATTENDANCE_CALENDAR_SCOPED_CSS
} from '../utils/rosterUtils';
import {
  resolveCalendarDayStatus,
  findMatchingHolidayForEmployee,
  isDateWeeklyOffForEmployee,
  indexLeavesByDate,
  CALENDAR_STATUS_META,
  normalizeYMD
} from '../utils/calendarPolicyUtils';

const normalizeDate = (d) => {
  if (!d) return '';
  if (Array.isArray(d) && d.length >= 3) {
    const y = d[0];
    const m = String(d[1]).padStart(2, '0');
    const day = String(d[2]).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  if (typeof d === 'number') {
    const dateObj = new Date(d);
    if (!isNaN(dateObj.getTime())) {
      const y = dateObj.getFullYear();
      const m = String(dateObj.getMonth() + 1).padStart(2, '0');
      const day = String(dateObj.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }
  }
  const s = String(d).trim();
  if (s.includes('T')) return s.split('T')[0];
  if (s.includes(' ')) return s.split(' ')[0];
  if (/^\d{2}[-/]\d{2}[-/]\d{4}$/.test(s)) {
    const parts = s.split(/[-/]/);
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  return s;
};

const normalizeStatus = (status, checkIn) => {
  const s = String(status || '').toUpperCase().trim();
  if (s === 'PRESENT' || s === 'HALF_DAY' || s === 'LEAVE' || s === 'ABSENT' || s === 'WEEKEND' || s === 'HOLIDAY') {
    return s;
  }
  if (s === 'CHECKED_IN' || s === 'ON_DUTY') return 'PRESENT';
  if (checkIn && checkIn !== '--:--') return 'PRESENT';
  return s || (checkIn ? 'PRESENT' : 'PENDING');
};

const getTodayStr = () => {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const PAGE_SIZE = 5;

const MyAttendance = ({ user }) => {
  const [records, setRecords] = useState([]);
  const [dashRawRecords, setDashRawRecords] = useState([]);
  const [myRawRecords, setMyRawRecords] = useState([]);
  const [backendSummary, setBackendSummary] = useState(null);
  const [myShift, setMyShift] = useState(null);
  const [activePolicy, setActivePolicy] = useState(null);
  const [holidays, setHolidays] = useState([]);
  const [myLeaves, setMyLeaves] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth());
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [statusFilter, setStatusFilter] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);
  // Active toggle panel: null | 'calendar' | 'history'
  const [activePanel, setActivePanel] = useState(null);
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const requestSeqRef = useRef(0);

  // ── Employee Joining Date Detection ──────────────────────────
  const [joiningDate, setJoiningDate] = useState(() => {
    try {
      const direct = localStorage.getItem('employee_joining_date') || 
                     localStorage.getItem('joiningDate') || 
                     localStorage.getItem('dateOfJoining');
      if (direct) return normalizeDate(direct);

      const uData = JSON.parse(localStorage.getItem('userData') || '{}');
      const uDate = uData.joiningDate || uData.dateOfJoining || uData.doj || uData.appointment?.joiningDate;
      if (uDate) return normalizeDate(uDate);
    } catch {}
    return null;
  });

  useEffect(() => {
    const fetchEmployeeJoiningDate = async () => {
      try {
        const empId = localStorage.getItem(STORAGE_KEYS.EMPLOYEE_ID);
        const token = localStorage.getItem(STORAGE_KEYS.JWT_TOKEN);
        if (!empId || !token) return;
        const res = await axios.get(`${BASE_URL}/api/employee-profile/full/${empId}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const profile = res.data?.response;
        const doj = profile?.joiningDate || profile?.dateOfJoining || profile?.appointment?.joiningDate;
        if (doj) {
          const cleanDoj = normalizeDate(doj);
          setJoiningDate(cleanDoj);
          localStorage.setItem('employee_joining_date', cleanDoj);
        }
      } catch (err) {}
    };
    fetchEmployeeJoiningDate();
  }, []);

  const getAuthConfig = useCallback(() => {
    const rawToken = localStorage.getItem(STORAGE_KEYS.JWT_TOKEN) || 
                     localStorage.getItem('jwtToken') || 
                     localStorage.getItem('token');
    const token = rawToken ? (rawToken.startsWith('Bearer ') ? rawToken : `Bearer ${rawToken}`) : '';
    return {
      headers: { 
        Authorization: token,
        'Content-Type': 'application/json'
      }
    };
  }, []);

  const parseAttendanceRecords = (data) => {
    if (!data) return [];
    if (Array.isArray(data)) return data;
    if (Array.isArray(data.response)) return data.response;
    if (Array.isArray(data.data)) return data.data;
    if (Array.isArray(data.content)) return data.content;
    if (Array.isArray(data.response?.response)) return data.response.response;
    if (Array.isArray(data.response?.data)) return data.response.data;
    if (Array.isArray(data.response?.content)) return data.response.content;
    if (typeof data.response === 'object' && data.response !== null) {
      const vals = Object.values(data.response);
      if (vals.length > 0 && (vals[0]?.date || vals[0]?.attendanceDate)) return vals;
    }
    return [];
  };

  const fetchAttendance = useCallback(async (showRefreshMessage = false) => {
    const seq = ++requestSeqRef.current;
    if (showRefreshMessage) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setErrorMsg('');

    try {
      const targetMonthNum = selectedMonth + 1;
      const targetYearNum = selectedYear;

      const [myRes, dashRes, sumRes, shiftRes, policyRes, holidayRes, leavesRes] = await Promise.allSettled([
        axios.get(API_ENDPOINTS.GET_MY_ATTENDANCE, getAuthConfig()),
        axios.get(API_ENDPOINTS.GET_DASHBOARD, {
          params: { month: targetMonthNum, year: targetYearNum },
          ...getAuthConfig()
        }),
        axios.get(API_ENDPOINTS.GET_SUMMARY, {
          params: { month: targetMonthNum, year: targetYearNum },
          ...getAuthConfig()
        }),
        axios.get(API_ENDPOINTS.GET_MY_SHIFT, getAuthConfig()),
        axios.get(API_ENDPOINTS.GET_ACTIVE_POLICY, getAuthConfig()),
        axios.get(API_ENDPOINTS.GET_ALL_HOLIDAYS, getAuthConfig()),
        axios.get(API_ENDPOINTS.GET_MY_LEAVES, getAuthConfig())
      ]);

      if (seq !== requestSeqRef.current) return;

      if (policyRes.status === 'fulfilled' && policyRes.value?.data) {
        const pData = policyRes.value.data?.response || policyRes.value.data?.data || policyRes.value.data;
        const validPol = pData && typeof pData === 'object' && !Array.isArray(pData) && (pData.weeklyOffPolicy || pData.weeklyOffs || pData.id || pData.shiftStart);
        setActivePolicy(validPol ? pData : null);
      }
      if (holidayRes.status === 'fulfilled' && holidayRes.value?.data) {
        const hRaw = holidayRes.value.data?.response || holidayRes.value.data?.data || holidayRes.value.data;
        setHolidays(Array.isArray(hRaw) ? hRaw : []);
      }
      if (leavesRes.status === 'fulfilled' && leavesRes.value?.data) {
        const lRaw = leavesRes.value.data?.response || leavesRes.value.data?.data || leavesRes.value.data;
        setMyLeaves(Array.isArray(lRaw) ? lRaw : []);
      }

      let resolvedShift = null;
      if (shiftRes.status === 'fulfilled') {
        const sObj = shiftRes.value.data?.response || shiftRes.value.data?.data || shiftRes.value.data;
        if (sObj && sObj.code && sObj.startTime && sObj.endTime && sObj.isActive !== false) {
          resolvedShift = sObj;
          setMyShift(sObj);
        } else {
          setMyShift(null);
        }
      } else {
        setMyShift(null);
      }

      if (sumRes.status === 'fulfilled') {
        const sData = sumRes.value.data?.response || sumRes.value.data?.data || sumRes.value.data;
        if (sData && typeof sData === 'object') {
          setBackendSummary({
            presentDays: Number(sData.presentDays ?? 0),
            absentDays: Number(sData.absentDays ?? 0),
            leaveDays: Number(sData.leaveDays ?? 0),
            halfDays: Number(sData.halfDays ?? 0),
            totalWorkingHours: Number(sData.totalWorkingHours ?? 0)
          });
        } else {
          setBackendSummary(null);
        }
      } else {
        setBackendSummary(null);
      }

      const myRecords = myRes.status === 'fulfilled'
        ? filterBackendRecordsForCurrentEmployee(
            parseAttendanceRecords(myRes.value.data).filter(r => r && r.isDeleted !== true),
            user
          )
        : [];

      const dashRecords = dashRes.status === 'fulfilled'
        ? filterBackendRecordsForCurrentEmployee(
            parseAttendanceRecords(dashRes.value.data).filter(r => r && r.isDeleted !== true),
            user
          )
        : [];

      if (myRes.status === 'rejected' && dashRes.status === 'rejected') {
        const errMessage = extractBackendErrorMessage(myRes.reason || dashRes.reason, 'Failed to fetch attendance records');
        setErrorMsg(errMessage);
        setRecords([]);
        setDashRawRecords([]);
        setMyRawRecords([]);
        toast.error('Error', errMessage);
        return;
      }

      setDashRawRecords(dashRecords);
      setMyRawRecords(myRecords);

      // Merge /dashboard calendar days with /my punch details by YYYY-MM-DD
      const byDate = {};
      const upsert = (record, fromMy) => {
        const rawDate = record.date || record.attendanceDate || record.punchDate || record.checkInDate;
        const normDate = normalizeDate(rawDate);
        if (!normDate) return;
        const checkIn = record.checkIn || record.inTime || record.punchIn || null;
        const checkOut = record.checkOut || record.outTime || record.punchOut || null;
        const prev = byDate[normDate] || {};
        const mergedCheckIn = fromMy ? (checkIn ?? prev.checkIn ?? null) : (prev.checkIn ?? checkIn ?? null);
        const mergedCheckOut = fromMy ? (checkOut ?? prev.checkOut ?? null) : (prev.checkOut ?? checkOut ?? null);
        const rawStatus = fromMy
          ? (record.status || record.attendanceStatus || prev.status)
          : (prev.status && prev.status !== 'PENDING' ? prev.status : (record.status || record.attendanceStatus));
        const status = normalizeStatus(rawStatus, mergedCheckIn);

        byDate[normDate] = {
          id: record.id ?? prev.id,
          date: normDate,
          checkIn: mergedCheckIn,
          checkOut: mergedCheckOut,
          hours: record.workingHours !== undefined && record.workingHours !== null
            ? Number(record.workingHours)
            : (record.hours !== undefined && record.hours !== null ? Number(record.hours) : (prev.hours ?? 0)),
          status,
          statusLabel: record.statusLabel || prev.statusLabel,
          shiftCode: record.shiftCode || prev.shiftCode || resolvedShift?.code || '',
          shiftName: record.shiftName || prev.shiftName || resolvedShift?.name || '',
          overtimeHours: record.overtimeHours !== undefined && record.overtimeHours !== null
            ? Number(record.overtimeHours)
            : (record.overtime !== undefined && record.overtime !== null ? Number(record.overtime) : (prev.overtimeHours ?? 0)),
          isLate: record.isLate ?? prev.isLate,
          lateMinutes: record.lateMinutes ?? prev.lateMinutes,
          leaveType: record.leaveType || prev.leaveType || null,
          employeeName: record.employeeName || record.name || prev.employeeName,
          onSite: record.onSite ?? prev.onSite,
          clientName: record.clientName || prev.clientName
        };
      };

      dashRecords.forEach(r => upsert(r, false));
      myRecords.forEach(r => upsert(r, true));

      const transformedData = Object.values(byDate);
      setRecords(transformedData);

      if (showRefreshMessage) {
        toast.success('Success', 'Attendance records refreshed successfully');
      }
    } catch (error) {
      if (seq !== requestSeqRef.current) return;
      const message = extractBackendErrorMessage(error, 'Failed to fetch attendance records');
      setErrorMsg(message);
      toast.error('Error', message);
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [selectedMonth, selectedYear, user, getAuthConfig]);

  useEffect(() => {
    fetchAttendance();

    const handleSync = () => {
      fetchAttendance();
    };

    window.addEventListener('hrms_attendance_updated', handleSync);
    window.addEventListener('hrms_leave_updated', handleSync);
    window.addEventListener('hrms_active_policy_updated', handleSync);
    window.addEventListener('hrms_client_verification_updated', handleSync);

    return () => {
      window.removeEventListener('hrms_attendance_updated', handleSync);
      window.removeEventListener('hrms_leave_updated', handleSync);
      window.removeEventListener('hrms_active_policy_updated', handleSync);
      window.removeEventListener('hrms_client_verification_updated', handleSync);
    };
  }, [fetchAttendance]);

  // Sync current month with selected month/year and reset table pagination
  useEffect(() => {
    setCurrentMonth(new Date(selectedYear, selectedMonth, 1));
  }, [selectedMonth, selectedYear]);

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedMonth, selectedYear, statusFilter]);

  const togglePanel = (panelName) => {
    setActivePanel((prev) => (prev === panelName ? null : panelName));
  };

  // Calendar generation logic
  const getDaysInMonth = (year, month) => {
    return new Date(year, month + 1, 0).getDate();
  };

  const getFirstDayOfMonth = (year, month) => {
    return new Date(year, month, 1).getDay();
  };

  const getAttendanceForDate = (dateStr) => {
    const target = normalizeDate(dateStr);
    return records.find(record => normalizeDate(record.date) === target);
  };

  const isFutureDate = (dateStr) => {
    return normalizeDate(dateStr) > getTodayStr();
  };

  const rosterMap = useMemo(() => {
    void records;
    void myShift;
    return getRosterAssignments();
  }, [records, myShift]);
  const shiftSystemSettings = useMemo(() => {
    void records;
    return getShiftSystemSettings();
  }, [records]);
  const { approvedMap: approvedLeaveMap } = useMemo(() => indexLeavesByDate(myLeaves), [myLeaves]);

  const getResolvedCalendarDay = (dateStr) => {
    const cleanDate = normalizeYMD(dateStr);
    const record = getAttendanceForDate(cleanDate);
    const dashRec = dashRawRecords.find(r => normalizeYMD(r.date || r.attendanceDate) === cleanDate) || null;
    const empId = user?.employeeId || user?.id || '';
    const isWeeklyOff = isDateWeeklyOffForEmployee({
      dateStr: cleanDate,
      employeeId: empId,
      rosterMap,
      activePolicy,
      shiftSystemSettings,
    });
    const holiday = findMatchingHolidayForEmployee({
      dateStr: cleanDate,
      holidays,
      employee: user,
    });
    const approvedLeave = approvedLeaveMap.get(cleanDate) || null;

    return resolveCalendarDayStatus({
      dateStr: cleanDate,
      todayStr: getTodayStr(),
      joiningDate,
      attendanceRecord: record,
      dashboardRecord: dashRec,
      approvedLeave,
      holiday,
      isWeeklyOff,
      mode: 'attendance',
    });
  };

  const getDateStatusClass = (dateStr) => {
    const resolved = getResolvedCalendarDay(dateStr);
    if (!resolved || resolved.isBeforeJoining) return '';
    if (resolved.status === 'UPCOMING') return '';

    const normalizedResolvedStatus =
      resolved.status === 'WEEKLY_OFF' ? 'WEEKEND' :
      resolved.status === 'APPROVED_LEAVE' ? 'LEAVE' :
      resolved.status === 'ON_DUTY' ? 'PRESENT' :
      resolved.status;

    if (statusFilter !== 'all') {
      if (normalizedResolvedStatus.toLowerCase() !== statusFilter.toLowerCase()) {
        return '';
      }
    }

    return CALENDAR_STATUS_META[resolved.status]?.cssClass || '';
  };

  const getStatusTooltip = (dateStr) => {
    const resolved = getResolvedCalendarDay(dateStr);
    const record = getAttendanceForDate(dateStr);
    if (resolved.isBeforeJoining) return 'Not Joined Yet';
    if (resolved.status === 'WEEKLY_OFF') return 'Weekly Off (Configured Schedule)';
    if (resolved.status === 'HOLIDAY') return resolved.label || 'Company Holiday';
    if (resolved.status === 'APPROVED_LEAVE') return resolved.label || 'Approved Leave';
    if (resolved.status === 'UPCOMING') return 'Upcoming Working Day';
    if (resolved.workingHours > 0) {
      return `${resolved.label} - ${Number(resolved.workingHours).toFixed(1)} hrs`;
    }
    if (!record && resolved.status === 'ABSENT') return 'Absent';
    return resolved.label || 'No record';
  };

  const renderCalendar = () => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const daysInMonth = getDaysInMonth(year, month);
    const firstDay = getFirstDayOfMonth(year, month);
    const today = getTodayStr();
    
    const days = [];
    for (let i = 0; i < firstDay; i++) {
      days.push(<div key={`empty-${i}`} className="calendar-day empty"></div>);
    }
    
    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const isToday = dateStr === today;
      const record = getAttendanceForDate(dateStr);
      const isClientSite = Boolean(record?.onSite);
      const statusClass = isClientSite ? 'calendar-day-present' : getDateStatusClass(dateStr);
      const tooltip = isClientSite
        ? `PRESENT (Client Site Approved${record?.clientName ? `: ${record.clientName}` : ''})`
        : getStatusTooltip(dateStr);
      const isFuture = isFutureDate(dateStr);
      
      days.push(
        <div
          key={day}
          className={`calendar-day ${statusClass} ${isToday ? 'calendar-day-today' : ''} ${isFuture && !statusClass ? 'calendar-day-future' : ''}`}
          style={
            isClientSite
              ? { background: '#dcfce7', borderColor: '#86efac', color: '#15803d' }
              : undefined
          }
          title={tooltip}
        >
          <span className="calendar-day-number">{day}</span>
          {isClientSite ? (
            <span
              style={{
                display: 'block',
                fontSize: '9px',
                fontWeight: 700,
                lineHeight: 1.1,
                color: '#15803d',
                marginTop: '2px',
                textAlign: 'center',
                whiteSpace: 'nowrap',
              }}
            >
              Client Site
            </span>
          ) : (
            statusClass && <span className="calendar-day-indicator"></span>
          )}
        </div>
      );
    }
    
    return days;
  };

  const changeMonth = (increment) => {
    const newDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + increment, 1);
    setCurrentMonth(newDate);
    setSelectedMonth(newDate.getMonth());
    setSelectedYear(newDate.getFullYear());
  };

  const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const weekDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  // Verified full-month statistics computed from complete backend dataset (independent of pagination)
  const workingStats = computeWorkingDaysStats({
    dashboardRecords: dashRawRecords,
    myRecords: myRawRecords,
    summaryData: backendSummary,
    month: selectedMonth + 1,
    year: selectedYear,
    todayYMD: getTodayStr(),
    joiningDate,
    activePolicy,
    holidays,
    rosterMap,
    employee: user,
    shiftSystemSettings,
    activeShift: myShift
  });

  // Month records excluding future/unmarked PENDING placeholders for clean 5-row paginated history
  const monthRecords = records.filter(record => {
    if (!record || !record.date) return false;
    const norm = normalizeDate(record.date);
    if (!norm) return false;
    const parts = norm.split('-');
    const inMonth = parts.length >= 2
      ? ((parseInt(parts[1], 10) - 1) === selectedMonth && parseInt(parts[0], 10) === selectedYear)
      : false;
    if (!inMonth) return false;
    const st = normalizeStatus(record.status, record.checkIn);
    if (st === 'PENDING') return false;
    return true;
  });

  const filteredTableRecords = monthRecords
    .filter(r => {
      if (statusFilter === 'all') return true;
      return normalizeStatus(r.status, r.checkIn).toLowerCase() === statusFilter.toLowerCase();
    })
    .slice()
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  const totalTableRecords = filteredTableRecords.length;
  const totalPages = Math.max(1, Math.ceil(totalTableRecords / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;
  const paginatedRecords = filteredTableRecords.slice(startIdx, startIdx + PAGE_SIZE);

  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 5 }, (_, i) => currentYear - 2 + i);
  const months = Array.from({ length: 12 }, (_, i) => i);

  return (
    <>
      <ToastContainer />
      <div className="attendance-root" style={{ maxWidth: '100%', overflowX: 'hidden' }}>
        <style>{`
          ${ATTENDANCE_CALENDAR_SCOPED_CSS}
          .dual-panel-switcher {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 12px;
            margin-bottom: 14px;
          }
          .dual-panel-btn {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 10px;
            padding: 13px 18px;
            border-radius: 12px;
            border: 1.5px solid #e2e8f0;
            background: #ffffff;
            color: #475569;
            font-size: 14px;
            font-weight: 700;
            cursor: pointer;
            transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
            box-shadow: 0 2px 6px rgba(15, 23, 42, 0.03);
          }
          .dual-panel-btn:hover {
            border-color: #cbd5e1;
            background: #f8fafc;
            transform: translateY(-1px);
          }
          .dual-panel-btn.is-active {
            background: linear-gradient(135deg, #6B1E2E 0%, #8f293e 100%);
            color: #ffffff;
            border-color: #6B1E2E;
            box-shadow: 0 8px 18px -4px rgba(107, 30, 46, 0.35);
          }
          .dual-panel-badge {
            font-size: 11px;
            font-weight: 700;
            padding: 2px 8px;
            border-radius: 999px;
            background: rgba(15, 23, 42, 0.08);
            color: inherit;
          }
          .dual-panel-btn.is-active .dual-panel-badge {
            background: rgba(255, 255, 255, 0.2);
            color: #ffffff;
          }
          .dual-panel-chevron {
            transition: transform 0.28s cubic-bezier(0.4, 0, 0.2, 1);
            opacity: 0.8;
          }
          .dual-panel-btn.is-active .dual-panel-chevron {
            transform: rotate(180deg);
            opacity: 1;
          }
          .animated-panel-shell {
            display: grid;
            grid-template-rows: 0fr;
            opacity: 0;
            transform: translateY(-6px);
            transition: grid-template-rows 0.36s cubic-bezier(0.4, 0, 0.2, 1),
                        opacity 0.26s ease,
                        transform 0.32s cubic-bezier(0.4, 0, 0.2, 1);
            pointer-events: none;
          }
          .animated-panel-shell.is-open {
            grid-template-rows: 1fr;
            opacity: 1;
            transform: translateY(0);
            pointer-events: auto;
            margin-bottom: 12px;
          }
          .animated-panel-inner {
            overflow: hidden;
            min-height: 0;
          }
          .fit-calendar-wrap .calendar-grid {
            width: 100%;
            max-width: 100%;
          }
          .fit-calendar-wrap .calendar-day {
            min-height: 44px;
            padding: 6px;
          }
          @media (max-width: 600px) {
            .dual-panel-switcher {
              grid-template-columns: 1fr;
            }
          }
        `}</style>

        {myShift && myShift.startTime && myShift.endTime && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '12px' }}>
            <span style={{ padding: '5px 12px', borderRadius: '999px', fontSize: '11.5px', fontWeight: '700', background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe' }}>
              Shift: {myShift.name || myShift.code} ({format12Hour(myShift.startTime)} – {format12Hour(myShift.endTime)})
            </span>
          </div>
        )}

        {errorMsg && (
          <div style={{ marginBottom: '16px', padding: '12px 16px', borderRadius: '12px', background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
            <span style={{ fontSize: '13px', fontWeight: '500' }}>{errorMsg}</span>
            <button type="button" onClick={() => fetchAttendance(true)} style={{ padding: '6px 14px', borderRadius: '8px', border: '1px solid #fca5a5', background: '#fff', color: '#b91c1c', fontSize: '12px', fontWeight: '600', cursor: 'pointer' }}>
              Retry
            </button>
          </div>
        )}

        {/* Summary Cards - 4x2 Compact KPI Grid */}
        {!errorMsg && (
          <div className="att-kpi-grid">
            {loading ? (
              Array.from({ length: 8 }).map((_, idx) => (
                <div key={idx} className="att-kpi-card attendance-skeleton" style={{ height: '88px' }} />
              ))
            ) : (
              <>
                <div className="att-kpi-card">
                  <div className="stat-label" style={{ fontSize: '11px', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>
                    <FaCalendarAlt size={11} style={{ marginRight: '5px', color: '#9d174d' }} />
                    Working Days
                  </div>
                  <div className="stat-value total" style={{ fontSize: '22px', fontWeight: 800, color: '#0f172a', margin: '4px 0' }}>
                    {workingStats.scheduledWorkingDays != null ? workingStats.scheduledWorkingDays : 'N/A'}
                  </div>
                  <div className="stat-trend" style={{ fontSize: '11px', color: '#64748b' }}>
                    {workingStats.elapsedWorkingDays != null ? `${workingStats.elapsedWorkingDays} elapsed` : 'Policy calendar'}
                  </div>
                </div>

                <div className="att-kpi-card" style={{ borderTopColor: '#15803d' }}>
                  <div className="stat-label" style={{ fontSize: '11px', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>
                    <FaCheckCircle size={11} style={{ marginRight: '5px', color: '#15803d' }} />
                    Present Days
                  </div>
                  <div className="stat-value present" style={{ fontSize: '22px', fontWeight: 800, color: '#15803d', margin: '4px 0' }}>
                    {workingStats.presentDays}
                  </div>
                  <div className="stat-trend" style={{ fontSize: '11px', color: '#64748b' }}>
                    {workingStats.attendancePercentage != null ? `${workingStats.attendancePercentage}% of elapsed` : `${Number(workingStats.totalWorkingHours || 0).toFixed(1)}h worked`}
                  </div>
                </div>

                <div className="att-kpi-card" style={{ borderTopColor: '#b91c1c' }}>
                  <div className="stat-label" style={{ fontSize: '11px', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>
                    <FaTimesCircle size={11} style={{ marginRight: '5px', color: '#b91c1c' }} />
                    Absent Days
                  </div>
                  <div className="stat-value absent" style={{ fontSize: '22px', fontWeight: 800, color: '#b91c1c', margin: '4px 0' }}>
                    {workingStats.absentDays}
                  </div>
                  <div className="stat-trend" style={{ fontSize: '11px', color: '#64748b' }}>Excludes future &amp; off days</div>
                </div>

                <div className="att-kpi-card" style={{ borderTopColor: '#d97706' }}>
                  <div className="stat-label" style={{ fontSize: '11px', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>
                    <FaClock size={11} style={{ marginRight: '5px', color: '#d97706' }} />
                    Half Days
                  </div>
                  <div className="stat-value late" style={{ fontSize: '22px', fontWeight: 800, color: '#d97706', margin: '4px 0' }}>
                    {workingStats.halfDays}
                  </div>
                  <div className="stat-trend" style={{ fontSize: '11px', color: '#64748b' }}>Partial attendance</div>
                </div>

                <div className="att-kpi-card" style={{ borderTopColor: '#1d4ed8' }}>
                  <div className="stat-label" style={{ fontSize: '11px', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>
                    <FaUmbrellaBeach size={11} style={{ marginRight: '5px', color: '#1d4ed8' }} />
                    Leave Days
                  </div>
                  <div className="stat-value" style={{ fontSize: '22px', fontWeight: 800, color: '#1d4ed8', margin: '4px 0' }}>
                    {workingStats.leaveDays}
                  </div>
                  <div className="stat-trend" style={{ fontSize: '11px', color: '#64748b' }}>Approved leaves</div>
                </div>

                <div className="att-kpi-card" style={{ borderTopColor: '#475569' }}>
                  <div className="stat-label" style={{ fontSize: '11px', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>
                    <FaCalendarCheck size={11} style={{ marginRight: '5px', color: '#475569' }} />
                    Weekly Offs
                  </div>
                  <div className="stat-value" style={{ fontSize: '22px', fontWeight: 800, color: '#475569', margin: '4px 0' }}>
                    {workingStats.weeklyOffsCount != null ? workingStats.weeklyOffsCount : 0}
                  </div>
                  <div className="stat-trend" style={{ fontSize: '11px', color: '#64748b' }}>Policy / Roster schedule</div>
                </div>

                <div className="att-kpi-card" style={{ borderTopColor: '#6d28d9' }}>
                  <div className="stat-label" style={{ fontSize: '11px', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>
                    <FaCalendarAlt size={11} style={{ marginRight: '5px', color: '#6d28d9' }} />
                    Holidays
                  </div>
                  <div className="stat-value" style={{ fontSize: '22px', fontWeight: 800, color: '#6d28d9', margin: '4px 0' }}>
                    {workingStats.holidaysCount != null ? workingStats.holidaysCount : 0}
                  </div>
                  <div className="stat-trend" style={{ fontSize: '11px', color: '#64748b' }}>Company holidays</div>
                </div>

                <div className="att-kpi-card" style={{ borderTopColor: '#9d174d' }}>
                  <div className="stat-label" style={{ fontSize: '11px', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>
                    <FaExclamationTriangle size={11} style={{ marginRight: '5px', color: '#9d174d' }} />
                    Late Arrivals
                  </div>
                  <div className="stat-value" style={{ fontSize: '22px', fontWeight: 800, color: '#9d174d', margin: '4px 0' }}>
                    {workingStats.lateArrivalsCount != null ? workingStats.lateArrivalsCount : 0}
                  </div>
                  <div className="stat-trend" style={{ fontSize: '11px', color: '#64748b' }}>
                    {Number(workingStats.totalWorkingHours || 0).toFixed(1)}h total · OT {Number(workingStats.totalOvertimeHours || 0).toFixed(1)}h
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* Filters */}
        <div className="filter-card" style={{ marginBottom: '18px' }}>
          <div className="filter-group">
            <div className="filter-item">
              <label><FaCalendarAlt size={12} /> Month</label>
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(parseInt(e.target.value))}
                className="filter-select"
              >
                {months.map(month => (
                  <option key={month} value={month}>
                    {new Date(2000, month, 1).toLocaleString('default', { month: 'long' })}
                  </option>
                ))}
              </select>
            </div>
            
            <div className="filter-item">
              <label><FaCalendarAlt size={12} /> Year</label>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(parseInt(e.target.value))}
                className="filter-select"
              >
                {years.map(year => (
                  <option key={year} value={year}>{year}</option>
                ))}
              </select>
            </div>
            
            <div className="filter-item">
              <label><FaEye size={12} /> Status Filter</label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="filter-select"
              >
                <option value="all">All Status</option>
                <option value="present">Present</option>
                <option value="half_day">Half Day</option>
                <option value="leave">Leave</option>
                <option value="absent">Absent</option>
                <option value="holiday">Holiday</option>
                <option value="weekend">Weekend</option>
              </select>
            </div>
            
            <div className="filter-item">
              <button onClick={() => fetchAttendance(true)} className="refresh-btn" disabled={refreshing}>
                <FaSearch size={14} />
                {refreshing ? 'Refreshing...' : 'Refresh'}
              </button>
            </div>
          </div>
        </div>

        {/* Two Side-by-Side Toggle Buttons (Click to Animate Open / Click Again to Animate Close) */}
        <div className="dual-panel-switcher" role="tablist" aria-label="Attendance Views">
          <button
            type="button"
            role="tab"
            aria-expanded={activePanel === 'calendar'}
            aria-selected={activePanel === 'calendar'}
            onClick={() => togglePanel('calendar')}
            className={`dual-panel-btn ${activePanel === 'calendar' ? 'is-active' : ''}`}
          >
            <FaCalendarAlt size={15} />
            <span>Attendance Calendar</span>
            <span className="dual-panel-badge">
              {monthNames[currentMonth.getMonth()].slice(0, 3)} {currentMonth.getFullYear()}
            </span>
            <FaChevronDown size={11} className="dual-panel-chevron" />
          </button>

          <button
            type="button"
            role="tab"
            aria-expanded={activePanel === 'history'}
            aria-selected={activePanel === 'history'}
            onClick={() => togglePanel('history')}
            className={`dual-panel-btn ${activePanel === 'history' ? 'is-active' : ''}`}
          >
            <FaHistory size={15} />
            <span>Attendance History</span>
            <span className="dual-panel-badge">{totalTableRecords}</span>
            <FaChevronDown size={11} className="dual-panel-chevron" />
          </button>
        </div>

        {/* Animated Panel 1: Attendance Calendar */}
        <div className={`animated-panel-shell ${activePanel === 'calendar' ? 'is-open' : ''}`} aria-hidden={activePanel !== 'calendar'}>
          <div className="animated-panel-inner">
            <div className="attendance-table-card fit-calendar-wrap" style={{ overflow: 'hidden', marginBottom: 0 }}>
              <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                <div>
                  <h3 style={{ fontSize: '15px', fontWeight: '700', color: 'var(--text-primary)', margin: 0, display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    Attendance Calendar — {monthNames[currentMonth.getMonth()]} {currentMonth.getFullYear()}
                    {statusFilter !== 'all' && (
                      <span style={{
                        fontSize: '11px',
                        fontWeight: '600',
                        padding: '2px 8px',
                        background: 'var(--accent-indigo-pale)',
                        borderRadius: '20px',
                        color: 'var(--accent-indigo)'
                      }}>
                        Filtered: {statusFilter}
                      </span>
                    )}
                  </h3>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button type="button" onClick={() => changeMonth(-1)} className="calendar-nav-btn" style={{ padding: '6px 10px' }} title="Previous Month">
                    <FaChevronLeft size={12} />
                  </button>
                  <button type="button" onClick={() => changeMonth(1)} className="calendar-nav-btn" style={{ padding: '6px 10px' }} title="Next Month">
                    <FaChevronRight size={12} />
                  </button>
                </div>
              </div>

              <div style={{ padding: '16px' }}>
                {loading ? (
                  <div className="attendance-loading" style={{ padding: '32px' }}>
                    <div className="loading-spinner"></div>
                    <p>Loading attendance data...</p>
                  </div>
                ) : (
                  <>
                    <div className="calendar-grid">
                      {weekDays.map(day => (
                        <div key={day} className="calendar-weekday" style={{ fontSize: '12px', padding: '6px' }}>{day}</div>
                      ))}
                      {renderCalendar()}
                    </div>
                    
                    {/* Legend */}
                    <div className="calendar-legend" style={{ gap: '10px', paddingTop: '14px', flexWrap: 'wrap' }}>
                      <div className="legend-item" style={{ fontSize: '11.5px' }}>
                        <span className="legend-color present-color"></span>
                        <span>Present</span>
                      </div>
                      <div className="legend-item" style={{ fontSize: '11.5px' }}>
                        <span className="legend-color absent-color"></span>
                        <span>Absent</span>
                      </div>
                      <div className="legend-item" style={{ fontSize: '11.5px' }}>
                        <span className="legend-color leave-color"></span>
                        <span>Leave</span>
                      </div>
                      <div className="legend-item" style={{ fontSize: '11.5px' }}>
                        <span className="legend-color weekend-color"></span>
                        <span>Weekend</span>
                      </div>
                      <div className="legend-item" style={{ fontSize: '11.5px' }}>
                        <span className="legend-color halfday-color"></span>
                        <span>Half Day</span>
                      </div>
                      <div className="legend-item" style={{ fontSize: '11.5px' }}>
                        <span className="legend-color holiday-color"></span>
                        <span>Holiday</span>
                      </div>
                      <div className="legend-item" style={{ fontSize: '11.5px' }}>
                        <span className="legend-color today-color"></span>
                        <span>Today</span>
                      </div>
                      <div className="legend-item" style={{ fontSize: '11.5px' }}>
                        <span className="legend-color future-color"></span>
                        <span>Future Date</span>
                      </div>
                    </div>

                    {statusFilter !== 'all' && (
                      <div style={{
                        marginTop: '14px',
                        padding: '8px 14px',
                        background: 'var(--accent-indigo-pale)',
                        borderRadius: '10px',
                        textAlign: 'center'
                      }}>
                        <p style={{ fontSize: '12px', color: 'var(--accent-indigo)', margin: 0 }}>
                          🔍 Showing only <strong>{statusFilter}</strong> days in the calendar
                        </p>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Animated Panel 2: Attendance History Table with Pagination */}
        <div className={`animated-panel-shell ${activePanel === 'history' ? 'is-open' : ''}`} aria-hidden={activePanel !== 'history'}>
          <div className="animated-panel-inner">
            <div className="attendance-table-card" style={{ overflow: 'hidden', marginBottom: 0 }}>
              <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <h3 style={{ fontSize: '15px', fontWeight: '700', color: 'var(--text-primary)', margin: 0 }}>
                  Attendance History ({monthNames[selectedMonth]} {selectedYear})
                </h3>
                <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  Total Records: <strong>{totalTableRecords}</strong>
                </span>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
                  <thead>
                    <tr style={{ background: 'var(--bg-surface, #f8fafc)', borderBottom: '1px solid var(--border-light, #e2e8f0)', color: 'var(--text-muted, #64748b)' }}>
                      <th style={{ padding: '10px 14px', fontWeight: '600' }}>Date</th>
                      <th style={{ padding: '10px 14px', fontWeight: '600' }}>Check In</th>
                      <th style={{ padding: '10px 14px', fontWeight: '600' }}>Check Out</th>
                      <th style={{ padding: '10px 14px', fontWeight: '600' }}>Working Hours</th>
                      <th style={{ padding: '10px 14px', fontWeight: '600' }}>Overtime</th>
                      <th style={{ padding: '10px 14px', fontWeight: '600' }}>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      Array.from({ length: PAGE_SIZE }).map((_, idx) => (
                        <tr key={idx}>
                          <td colSpan="6" style={{ padding: '10px 14px' }}>
                            <div className="attendance-skeleton" style={{ height: '18px', width: '100%' }} />
                          </td>
                        </tr>
                      ))
                    ) : paginatedRecords.length === 0 ? (
                      <tr>
                        <td colSpan="6" style={{ padding: '24px 16px', textAlign: 'center', color: 'var(--text-muted)' }}>
                          No attendance records for {monthNames[selectedMonth]} {selectedYear}{statusFilter !== 'all' ? ` matching "${statusFilter}"` : ''}.
                        </td>
                      </tr>
                    ) : (
                      paginatedRecords.map((r, i) => {
                        const st = normalizeStatus(r.status, r.checkIn);
                        const badgeStyle =
                          st === 'PRESENT'
                            ? { bg: '#ecfdf5', color: '#065f46' }
                            : st === 'HALF_DAY'
                            ? { bg: '#fffbeb', color: '#92400e' }
                            : st === 'LEAVE'
                            ? { bg: '#eff6ff', color: '#1e40af' }
                            : st === 'HOLIDAY'
                            ? { bg: '#f5f3ff', color: '#5b21b6' }
                            : st === 'WEEKEND'
                            ? { bg: '#f1f5f9', color: '#475569' }
                            : { bg: '#fef2f2', color: '#991b1b' };

                        return (
                          <tr key={r.id || r.date || i} style={{ borderBottom: '1px solid var(--border-light, #f1f5f9)' }}>
                            <td style={{ padding: '10px 14px', fontWeight: '600', color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>
                              {r.date}
                            </td>
                            <td style={{ padding: '10px 14px', color: r.checkIn ? '#059669' : '#94a3b8', whiteSpace: 'nowrap' }}>
                              {r.checkIn ? format12Hour(r.checkIn) : '--:--'}
                            </td>
                            <td style={{ padding: '10px 14px', color: r.checkOut ? '#dc2626' : '#94a3b8', whiteSpace: 'nowrap' }}>
                              {r.checkOut ? format12Hour(r.checkOut) : '--:--'}
                            </td>
                            <td style={{ padding: '10px 14px', fontWeight: '600', color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>
                              {Number(r.hours) > 0 ? `${Number(r.hours).toFixed(2)} hrs` : '--'}
                            </td>
                            <td style={{ padding: '10px 14px', color: Number(r.overtimeHours) > 0 ? '#10b981' : '#94a3b8', fontWeight: Number(r.overtimeHours) > 0 ? '700' : '400', whiteSpace: 'nowrap' }}>
                              {Number(r.overtimeHours) > 0 ? `+${Number(r.overtimeHours).toFixed(2)} hrs` : '0.0 hrs'}
                            </td>
                            <td style={{ padding: '10px 14px' }}>
                              <span style={{
                                padding: '3px 9px',
                                borderRadius: '999px',
                                fontSize: '11px',
                                fontWeight: '700',
                                background: badgeStyle.bg,
                                color: badgeStyle.color
                              }}>
                                {r.status === 'LEAVE' && r.leaveType
                                  ? `Leave (${r.leaveType})`
                                  : formatBackendStatusLabel(st, r.checkIn, r.checkOut)}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {totalTableRecords > 0 && (
                <div style={{
                  padding: '12px 18px',
                  borderTop: '1px solid var(--border-light, #e2e8f0)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '10px',
                  fontSize: '12px',
                  color: '#475569'
                }}>
                  <span>
                    Showing <strong>{startIdx + 1}–{Math.min(startIdx + PAGE_SIZE, totalTableRecords)}</strong> of <strong>{totalTableRecords}</strong> records • Page <strong>{safePage}</strong> of <strong>{totalPages}</strong>
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                      disabled={safePage <= 1}
                      className="calendar-nav-btn"
                      style={{ padding: '6px 12px', fontSize: '12px', fontWeight: '600', opacity: safePage <= 1 ? 0.45 : 1, cursor: safePage <= 1 ? 'not-allowed' : 'pointer' }}
                    >
                      Previous
                    </button>

                    {Array.from({ length: totalPages }, (_, idx) => idx + 1).map(pageNum => (
                      <button
                        key={pageNum}
                        type="button"
                        onClick={() => setCurrentPage(pageNum)}
                        style={{
                          minWidth: '30px',
                          height: '30px',
                          padding: '0 8px',
                          borderRadius: '8px',
                          border: pageNum === safePage ? '1px solid #6B1E2E' : '1px solid #e2e8f0',
                          background: pageNum === safePage ? '#6B1E2E' : '#ffffff',
                          color: pageNum === safePage ? '#ffffff' : '#334155',
                          fontSize: '12px',
                          fontWeight: '700',
                          cursor: 'pointer'
                        }}
                      >
                        {pageNum}
                      </button>
                    ))}

                    <button
                      type="button"
                      onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                      disabled={safePage >= totalPages}
                      className="calendar-nav-btn"
                      style={{ padding: '6px 12px', fontSize: '12px', fontWeight: '600', opacity: safePage >= totalPages ? 0.45 : 1, cursor: safePage >= totalPages ? 'not-allowed' : 'pointer' }}
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

export default MyAttendance;