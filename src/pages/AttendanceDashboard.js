import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import axios from 'axios';
import { FaCheckCircle, FaSignInAlt, FaSignOutAlt, FaChevronLeft, FaChevronRight, FaChevronDown, FaExclamationTriangle } from 'react-icons/fa';
import {
  Chart as ChartJS,
  ArcElement,
  CategoryScale,
  LinearScale,
  BarElement,
  Tooltip,
  Legend
} from 'chart.js';
import { Doughnut, Bar } from 'react-chartjs-2';
import { API_ENDPOINTS, STORAGE_KEYS } from '../config/api.config';
import { toast, ToastContainer } from '../components/Toast';
import LoadingSpinner from '../components/LoadingSpinner';
import {
  evaluateShiftTimingRules,
  filterBackendRecordsForCurrentEmployee,
  saveStoredShifts,
  getShiftSystemSettings,
  saveShiftSystemSettings,
  format12Hour,
  isBackendBusinessFailure,
  extractBackendErrorMessage,
  formatBackendStatusLabel,
  computeWorkingDaysStats,
  ATTENDANCE_CALENDAR_SCOPED_CSS
} from '../utils/rosterUtils';

ChartJS.register(ArcElement, CategoryScale, LinearScale, BarElement, Tooltip, Legend);

/* Layout-only styles (no effect on data or API logic) */
const LAYOUT_CSS = `
.ad-page { max-width: 1280px; margin: 0 auto; display: flex; flex-direction: column; gap: 18px; }
.ad-card { background: #fff; border: 1px solid var(--border-light, #e2e8f0); border-radius: 16px; box-shadow: 0 2px 10px rgba(15, 23, 42, 0.04); }

.ad-header { display: flex; justify-content: space-between; align-items: flex-end; flex-wrap: wrap; gap: 12px; }
.ad-title-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.ad-title { font-family: 'Sora', sans-serif; font-weight: 700; letter-spacing: -0.02em; margin: 0; font-size: 26px; color: #0f172a; }
.ad-role { font-size: 11px; font-weight: 700; padding: 3px 10px; border-radius: 999px; background: #eef2ff; color: #4338ca; border: 1px solid #c7d2fe; }
.ad-sub { font-family: 'DM Sans', sans-serif; color: var(--text-muted, #64748b); margin: 4px 0 0; font-size: 13px; }
.ad-shift-chip { display: flex; align-items: center; gap: 8px; padding: 8px 14px; border-radius: 10px; font-size: 13px; font-weight: 700; }
.ad-shift-dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; flex: none; }

.ad-error { padding: 12px 16px; border-radius: 12px; background: #fef2f2; border: 1px solid #fecaca; color: #b91c1c; display: flex; justify-content: space-between; align-items: center; gap: 12px; }

.ad-top { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); gap: 18px; }
.ad-mark { padding: 22px 24px; display: flex; flex-direction: column; gap: 18px; }
.ad-mark-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
.ad-mark-title { font-family: 'Sora', sans-serif; font-size: 17px; font-weight: 700; margin: 0; color: #0f172a; }
.ad-clock { text-align: right; }
.ad-clock-time { font-family: 'Sora', sans-serif; font-size: 28px; font-weight: 700; color: #0f172a; line-height: 1.1; }
.ad-clock-date { font-size: 12px; color: var(--text-muted, #64748b); margin-top: 2px; }

.ad-times { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0; border: 1px solid var(--border-light, #e2e8f0); border-radius: 12px; overflow: hidden; }
.ad-time-cell { padding: 12px 14px; background: #f8fafc; }
.ad-time-cell + .ad-time-cell { border-left: 1px solid var(--border-light, #e2e8f0); }
.ad-time-label { font-size: 11px; font-weight: 600; color: var(--text-muted, #64748b); }
.ad-time-value { font-family: 'Sora', sans-serif; font-size: 17px; font-weight: 700; color: #0f172a; margin-top: 4px; }

.ad-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.ad-btn { padding: 12px 18px; font-size: 14px; font-weight: 700; border-radius: 12px; display: flex; align-items: center; justify-content: center; gap: 8px; border: none; }
.ad-btn:focus-visible { outline: 2px solid #4f46e5; outline-offset: 2px; }
.ad-hint { padding: 9px 12px; border-radius: 8px; background: #fffbeb; border: 1px solid #fde68a; color: #92400e; font-size: 12px; font-weight: 600; }

.ad-dist { padding: 18px 20px; display: flex; flex-direction: column; }
.ad-h3 { font-size: 14px; font-weight: 700; margin: 0 0 12px; color: #0f172a; font-family: 'Sora', sans-serif; }
.ad-chart-box { position: relative; flex: 1; min-height: 220px; display: flex; align-items: center; justify-content: center; }
.ad-chart-center { position: absolute; inset: 0 0 34px 0; display: flex; flex-direction: column; align-items: center; justify-content: center; pointer-events: none; }
.ad-chart-center strong { font-family: 'Sora', sans-serif; font-size: 24px; color: #0f172a; }
.ad-chart-center span { font-size: 11px; color: var(--text-muted, #64748b); }

.ad-kpis { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 12px; }
.ad-kpi { padding: 14px 16px; background: var(--card-bg, #fff); border: 1px solid var(--border-light, #e2e8f0); border-radius: 14px; border-top-width: 3px; }
.ad-kpi-label { font-size: 11px; font-weight: 600; color: var(--text-muted, #64748b); text-transform: uppercase; }
.ad-kpi-value { font-size: 26px; font-weight: 700; font-family: 'Sora', sans-serif; margin-top: 4px; }
.ad-kpi-note { font-size: 11px; color: var(--text-muted, #64748b); margin-top: 2px; }

.ad-bottom { display: grid; grid-template-columns: minmax(0, 1fr); gap: 18px; align-items: start; }
.ad-bottom > .ad-bar { order: -1; }
.ad-cal-head { padding: 16px 20px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; }
.ad-bar { padding: 18px 20px; }

.ad-cal-card { animation: adCardIn 0.5s ease both; }
.ad-cal-grid-anim { animation: adGridIn 0.35s ease both; }
.ad-cal-grid-anim .calendar-day:not(.empty) { animation: adDayPop 0.4s cubic-bezier(0.34, 1.56, 0.64, 1) both; animation-delay: calc(var(--i, 0) * 14ms); }
.ad-cal-grid-anim .calendar-day.calendar-day-today { animation: adDayPop 0.4s cubic-bezier(0.34, 1.56, 0.64, 1) both, adTodayPulse 2s ease-in-out 1s infinite; animation-delay: calc(var(--i, 0) * 14ms), 1s; }
.ad-cal-grid-anim .calendar-day:not(.empty):hover { transform: translateY(-2px) scale(1.04); transition: transform 0.18s ease; }
.ad-cal-title-anim { animation: adTitleIn 0.35s ease both; }

@keyframes adCardIn { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: translateY(0); } }
@keyframes adGridIn { from { opacity: 0; } to { opacity: 1; } }
@keyframes adDayPop { from { opacity: 0; transform: scale(0.6) translateY(6px); } to { opacity: 1; transform: scale(1) translateY(0); } }
@keyframes adTodayPulse { 0%, 100% { box-shadow: 0 0 0 0 rgba(79, 70, 229, 0.45); } 50% { box-shadow: 0 0 0 6px rgba(79, 70, 229, 0); } }
@keyframes adTitleIn { from { opacity: 0; transform: translateX(-8px); } to { opacity: 1; transform: translateX(0); } }

@media (prefers-reduced-motion: reduce) {
  .ad-cal-card, .ad-cal-grid-anim, .ad-cal-grid-anim .calendar-day, .ad-cal-title-anim { animation: none !important; }
}

.ad-toggles { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.ad-toggle { display: flex; align-items: center; justify-content: space-between; gap: 10px; width: 100%; padding: 14px 18px; background: #fff; border: 1px solid var(--border-light, #e2e8f0); border-radius: 14px; cursor: pointer; text-align: left; font-family: inherit; box-shadow: 0 2px 10px rgba(15, 23, 42, 0.04); transition: border-color 0.2s ease, background 0.2s ease, box-shadow 0.2s ease; }
.ad-toggle:hover { border-color: #a5b4fc; }
.ad-toggle:focus-visible { outline: 2px solid #4f46e5; outline-offset: 2px; }
.ad-toggle.is-open { border-color: #6366f1; background: #eef2ff; box-shadow: 0 4px 14px rgba(79, 70, 229, 0.12); }
.ad-toggle-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.ad-toggle-text strong { font-family: 'Sora', sans-serif; font-size: 14px; color: #0f172a; }
.ad-toggle-text small { font-size: 12px; color: var(--text-muted, #64748b); }
.ad-chev { display: inline-flex; color: #4f46e5; transition: transform 0.3s ease; flex: none; }
.ad-toggle.is-open .ad-chev { transform: rotate(180deg); }

.ad-panels { display: grid; grid-template-columns: minmax(0, 1fr); gap: 18px; align-items: start; }
.ad-panels.is-split { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.ad-col > .ad-panel { flex: 1 1 auto; }
.ad-panel { padding: 18px 20px; display: flex; flex-direction: column; scroll-margin-top: 20px; animation: adPanelIn 0.4s ease both; }
.ad-panel-chart { position: relative; flex: 1 1 auto; min-height: 340px; }
.ad-panel-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 14px; }
.ad-panel-head .ad-h3 { margin: 0; }
@keyframes adPanelIn { from { opacity: 0; transform: translateY(-10px); } to { opacity: 1; transform: translateY(0); } }

@media (max-width: 900px) {
  .ad-panels.is-split { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 480px) {
  .ad-toggle { padding: 12px 12px; }
  .ad-toggle-text strong { font-size: 13px; }
}
@media (prefers-reduced-motion: reduce) {
  .ad-panel { animation: none !important; }
}

.ad-shift-alert { display: flex; align-items: center; gap: 14px; padding: 14px 18px; border-radius: 14px; background: #fef2f2; border: 1.5px solid #ef4444; color: #991b1b; animation: adAlertBlink 1.2s ease-in-out infinite; }
.ad-shift-alert-icon { display: inline-flex; flex: none; color: #dc2626; font-size: 20px; animation: adIconBlink 1.2s steps(2, jump-none) infinite; }
.ad-shift-alert-body { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.ad-shift-alert-label { font-size: 12px; font-weight: 700; color: #b91c1c; }
.ad-shift-alert-text { font-family: 'Sora', sans-serif; font-size: 16px; font-weight: 700; color: #7f1d1d; }
@keyframes adAlertBlink {
  0%, 100% { background: #fef2f2; box-shadow: 0 0 0 0 rgba(239, 68, 68, 0); border-color: #fca5a5; }
  50% { background: #fee2e2; box-shadow: 0 0 0 5px rgba(239, 68, 68, 0.22); border-color: #ef4444; }
}
@keyframes adIconBlink { 0% { opacity: 1; } 100% { opacity: 0.15; } }
@media (prefers-reduced-motion: reduce) {
  .ad-shift-alert, .ad-shift-alert-icon { animation: none !important; }
}

.ad-split { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; align-items: stretch; }
.ad-col { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
@media (max-width: 700px) {
  .ad-split { grid-template-columns: minmax(0, 1fr); }
}

.ad-modal { position: fixed; inset: 0; background: rgba(15, 23, 42, 0.5); display: flex; align-items: center; justify-content: center; z-index: 9999; }

@media (max-width: 1100px) {
  .ad-kpis { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@media (max-width: 900px) {
  .ad-top { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 560px) {
  .ad-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ad-times { grid-template-columns: 1fr; }
  .ad-time-cell + .ad-time-cell { border-left: none; border-top: 1px solid var(--border-light, #e2e8f0); }
  .ad-actions { grid-template-columns: 1fr; }
  .ad-clock { text-align: left; }
}
`;

const AttendanceDashboard = ({ user }) => {
  const [loading, setLoading] = useState(false);
  const [loadingMonthly, setLoadingMonthly] = useState(false);
  const [todayRecord, setTodayRecord] = useState(null);
  const [showEarlyConfirmModal, setShowEarlyConfirmModal] = useState(false);
  const [stats, setStats] = useState({
    totalPresent: 0,
    totalAbsent: 0,
    totalHalfDay: 0,
    totalLeave: 0
  });
  const [monthlyRecords, setMonthlyRecords] = useState([]);
  const [dashRawRecords, setDashRawRecords] = useState([]);
  const [myRawRecords, setMyRawRecords] = useState([]);
  const [rawSummary, setRawSummary] = useState(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [apiError, setApiError] = useState('');
  const [shiftSettings, setShiftSettings] = useState(null);
  const [clockNow, setClockNow] = useState(new Date());
  const monthReqSeqRef = useRef(0);
  const breakdownPanelRef = useRef(null);
  const calendarPanelRef = useRef(null);

  // Live clock (display only)
  useEffect(() => {
    const t = setInterval(() => setClockNow(new Date()), 30000);
    return () => clearInterval(t);
  }, []);

  // Auto-scroll smoothly when either bottom toggle panel opens
  useEffect(() => {
    if (breakdownOpen && typeof breakdownPanelRef.current?.scrollIntoView === 'function') {
      requestAnimationFrame(() => {
        breakdownPanelRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
      });
    }
  }, [breakdownOpen]);

  useEffect(() => {
    if (calendarOpen && typeof calendarPanelRef.current?.scrollIntoView === 'function') {
      requestAnimationFrame(() => {
        calendarPanelRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
      });
    }
  }, [calendarOpen]);

  const getAuthConfig = () => {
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
  };

  const parseAttendanceRecords = (data) => {
    if (!data) return [];
    if (Array.isArray(data)) return data;
    if (Array.isArray(data.response)) return data.response;
    if (Array.isArray(data.data)) return data.data;
    if (Array.isArray(data.content)) return data.content;
    if (Array.isArray(data.items)) return data.items;
    if (Array.isArray(data.response?.response)) return data.response.response;
    if (Array.isArray(data.response?.data)) return data.response.data;
    if (Array.isArray(data.response?.content)) return data.response.content;
    if (Array.isArray(data.data?.response)) return data.data.response;
    if (typeof data.response === 'object' && data.response !== null) {
      const vals = Object.values(data.response);
      if (vals.length > 0 && (vals[0]?.date || vals[0]?.attendanceDate || vals[0]?.punchDate)) return vals;
    }
    return [];
  };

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

  const normalizeStatus = (status, checkIn, isApproved) => {
    const s = String(status || '').toUpperCase().trim();
    if (s === 'PRESENT' || s === 'HALF_DAY' || s === 'LEAVE' || s === 'ABSENT' || s === 'WEEKEND' || s === 'HOLIDAY') {
      return s;
    }
    if (s === 'APPROVED' || s === 'REGULARIZED' || s === 'APPROVED_PRESENT' || isApproved === true || isApproved === 1) {
      return 'PRESENT';
    }
    if (s === 'APPROVED_LEAVE') return 'LEAVE';
    if (s === 'APPROVED_HALF_DAY') return 'HALF_DAY';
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

  const formatTime = (timeString) => {
    if (!timeString) return null;
    try {
      const timePart = timeString.split('.')[0];
      const [hours, minutes] = timePart.split(':');
      const date = new Date();
      date.setHours(parseInt(hours), parseInt(minutes));
      return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    } catch (error) {
      return timeString;
    }
  };

  const fetchTodayStatus = async () => {
    setApiError('');
    try {
      const now = new Date();
      const [myRes, dashRes] = await Promise.allSettled([
        axios.get(API_ENDPOINTS.GET_MY_ATTENDANCE, getAuthConfig()),
        axios.get(API_ENDPOINTS.GET_DASHBOARD, {
          params: { month: now.getMonth() + 1, year: now.getFullYear() },
          ...getAuthConfig()
        })
      ]);

      const rawRecords = myRes.status === 'fulfilled'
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
        const msg = extractBackendErrorMessage(myRes.reason || dashRes.reason, 'Failed to fetch attendance status');
        setApiError(msg);
        toast.error('Error', msg);
        return;
      }

      const todayStr = getTodayStr();
      const myToday = rawRecords.find(record => normalizeDate(record.date || record.attendanceDate || record.punchDate || record.checkInDate) === todayStr);
      const dashToday = dashRecords.find(record => normalizeDate(record.date || record.attendanceDate || record.punchDate || record.checkInDate) === todayStr);
      const todayData = myToday || dashToday;

      if (todayData) {
        const checkIn = (myToday?.checkIn || myToday?.inTime || myToday?.punchIn || todayData.checkIn || todayData.inTime || todayData.punchIn) || null;
        const checkOut = (myToday?.checkOut || myToday?.outTime || myToday?.punchOut || todayData.checkOut || todayData.outTime || todayData.punchOut) || null;
        const authoritativeStatus = normalizeStatus(myToday?.status || dashToday?.status || todayData.attendanceStatus, checkIn);
        const recordObj = {
          id: todayData.id,
          employeeName: todayData.employeeName,
          checkIn,
          checkOut,
          hours: todayData.workingHours != null ? Number(todayData.workingHours) : 0,
          workingHours: todayData.workingHours != null ? Number(todayData.workingHours) : 0,
          status: authoritativeStatus,
          statusLabel: formatBackendStatusLabel(authoritativeStatus, checkIn, checkOut),
          shiftCode: activeShift?.code || todayData.shiftCode || '',
          shiftName: activeShift?.name || todayData.shiftName || '',
          overtimeHours: todayData.overtimeHours != null ? Number(todayData.overtimeHours) : 0,
          date: todayStr,
          leaveType: dashToday?.leaveType || todayData.leaveType || null
        };
        setTodayRecord(recordObj);
      } else {
        setTodayRecord(null);
      }
    } catch (error) {
      const msg = extractBackendErrorMessage(error, 'Failed to fetch attendance status');
      setApiError(msg);
      toast.error('Error', msg);
    }
  };

  const calculateStats = (records) => {
    const todayStr = getTodayStr();
    const pastRecords = (records || []).filter(record => {
      if (!record || !record.date) return false;
      const d = normalizeDate(record.date);
      return d <= todayStr && record.status !== 'WEEKEND' && record.status !== 'HOLIDAY' && record.status !== 'PENDING';
    });

    const present = pastRecords.filter(r => normalizeStatus(r.status, r.checkIn, r.isApproved || r.approved || r.onSite) === 'PRESENT').length;
    const absent = pastRecords.filter(r => normalizeStatus(r.status, r.checkIn, r.isApproved || r.approved || r.onSite) === 'ABSENT').length;
    const halfDay = pastRecords.filter(r => normalizeStatus(r.status, r.checkIn, r.isApproved || r.approved || r.onSite) === 'HALF_DAY').length;
    const leave = pastRecords.filter(r => normalizeStatus(r.status, r.checkIn, r.isApproved || r.approved || r.onSite) === 'LEAVE').length;

    setStats({
      totalPresent: present,
      totalAbsent: absent,
      totalHalfDay: halfDay,
      totalLeave: leave
    });
  };

  const fetchMonthlyStats = async (targetDate) => {
    const seq = ++monthReqSeqRef.current;
    setLoadingMonthly(true);
    try {
      const target = targetDate || currentMonth || new Date();
      const targetMonthNum = target.getMonth() + 1;
      const targetYearNum = target.getFullYear();

      const [dashRes, myRes, sumRes] = await Promise.allSettled([
        axios.get(API_ENDPOINTS.GET_DASHBOARD, {
          params: { month: targetMonthNum, year: targetYearNum },
          ...getAuthConfig()
        }),
        axios.get(API_ENDPOINTS.GET_MY_ATTENDANCE, getAuthConfig()),
        axios.get(API_ENDPOINTS.GET_SUMMARY, {
          params: { month: targetMonthNum, year: targetYearNum },
          ...getAuthConfig()
        })
      ]);

      if (seq !== monthReqSeqRef.current) return;

      const dashFiltered = dashRes.status === 'fulfilled'
        ? filterBackendRecordsForCurrentEmployee(parseAttendanceRecords(dashRes.value.data), user)
        : [];
      const myFiltered = myRes.status === 'fulfilled'
        ? filterBackendRecordsForCurrentEmployee(parseAttendanceRecords(myRes.value.data), user)
        : [];

      setDashRawRecords(dashFiltered);
      setMyRawRecords(myFiltered);

      const map = {};
      const mergeIntoMap = (recordsList, isMy) => {
        (recordsList || [])
          .filter(r => r && r.isDeleted !== true)
          .forEach(r => {
            const normDate = normalizeDate(r.date || r.attendanceDate || r.punchDate || r.checkInDate);
            if (!normDate) return;
            const existing = map[normDate] || {};
            const checkIn = isMy ? (r.checkIn || r.inTime || r.punchIn || existing.checkIn) : (existing.checkIn || r.checkIn || r.inTime || r.punchIn);
            const checkOut = isMy ? (r.checkOut || r.outTime || r.punchOut || existing.checkOut) : (existing.checkOut || r.checkOut || r.outTime || r.punchOut);
            const isApproved = r.isApproved || r.approved || r.onSite || r.approvalStatus === 'APPROVED';
            const status = normalizeStatus(
              isMy ? (r.status || r.attendanceStatus || existing.status) : (existing.status && existing.status !== 'PENDING' ? existing.status : (r.status || r.attendanceStatus)),
              checkIn,
              isApproved
            );
            map[normDate] = {
              ...existing,
              ...r,
              date: normDate,
              checkIn,
              checkOut,
              status,
              workingHours: r.workingHours !== undefined ? Number(r.workingHours) : (r.hours !== undefined ? Number(r.hours) : (existing.workingHours ?? 0)),
              overtimeHours: r.overtimeHours !== undefined ? Number(r.overtimeHours) : (existing.overtimeHours ?? 0)
            };
          });
      };

      mergeIntoMap(dashFiltered, false);
      mergeIntoMap(myFiltered, true);

      const merged = Object.values(map);
      setMonthlyRecords(merged);

      if (sumRes.status === 'fulfilled') {
        const sData = sumRes.value.data?.response || sumRes.value.data?.data || sumRes.value.data;
        if (sData && typeof sData === 'object') {
          setRawSummary(sData);
          setStats({
            totalPresent: Number(sData.presentDays ?? 0),
            totalAbsent: Number(sData.absentDays ?? 0),
            totalHalfDay: Number(sData.halfDays ?? 0),
            totalLeave: Number(sData.leaveDays ?? 0)
          });
          return;
        }
      }

      setRawSummary(null);
      calculateStats(merged);
    } catch (error) {
      if (seq === monthReqSeqRef.current) {
        console.error('Error fetching dashboard stats:', error);
      }
    } finally {
      if (seq === monthReqSeqRef.current) {
        setLoadingMonthly(false);
      }
    }
  };

  const [backendMyShift, setBackendMyShift] = useState(null);
  const [shiftLoaded, setShiftLoaded] = useState(false);

  const fetchShiftAndPolicyData = useCallback(async () => {
    try {
      const [polRes, shiftsRes, settingsRes, myShiftRes] = await Promise.allSettled([
        axios.get(API_ENDPOINTS.GET_ACTIVE_POLICY, getAuthConfig()),
        axios.get(API_ENDPOINTS.GET_SHIFTS, getAuthConfig()),
        axios.get(API_ENDPOINTS.GET_SHIFT_SETTINGS, getAuthConfig()),
        axios.get(API_ENDPOINTS.GET_MY_SHIFT, getAuthConfig())
      ]);

      // 1. Active policy from backend
      if (polRes.status === 'fulfilled') {
        const pol = polRes.value.data?.response || polRes.value.data?.data || polRes.value.data;
        if (pol && pol.shiftStart && pol.shiftEnd) {
          localStorage.setItem('hrms_active_attendance_policy', JSON.stringify(pol));
        }
      }

      // 2. All master shifts from backend
      if (shiftsRes.status === 'fulfilled') {
        const sList = shiftsRes.value.data?.response || shiftsRes.value.data?.data || shiftsRes.value.data || [];
        if (Array.isArray(sList) && sList.length > 0) {
          saveStoredShifts(sList, false);
        }
      }

      // 3. ShiftPolicySettingsDTO from /api/shifts/settings
      if (settingsRes.status === 'fulfilled') {
        const settings = settingsRes.value.data?.response || settingsRes.value.data?.data || settingsRes.value.data;
        if (settings && typeof settings === 'object') {
          const mergedSettings = {
            ...getShiftSystemSettings(),
            ...(settings.checkInBeforeMinutes != null ? { checkInBeforeMinutes: Number(settings.checkInBeforeMinutes) } : {}),
            ...(settings.enforceCheckOutAfterShift != null ? { enforceCheckOutAfterShift: Boolean(settings.enforceCheckOutAfterShift) } : {}),
            ...(settings.checkOutGraceMinutes != null ? { checkOutGraceMinutes: Number(settings.checkOutGraceMinutes) } : {})
          };
          setShiftSettings(mergedSettings);
          saveShiftSystemSettings(mergedSettings);
          if (Array.isArray(settings.availableShifts) && settings.availableShifts.length > 0) {
            saveStoredShifts(settings.availableShifts, false);
          }
        }
      }

      // 4. Assigned ShiftResponse strictly from /api/shifts/my-shift
      if (myShiftRes.status === 'fulfilled') {
        const myShift = myShiftRes.value.data?.response || myShiftRes.value.data?.data || myShiftRes.value.data;
        if (myShift && myShift.code && myShift.startTime && myShift.endTime && myShift.isActive !== false) {
          setBackendMyShift({
            ...myShift,
            startTime: String(myShift.startTime).substring(0, 5),
            endTime: String(myShift.endTime).substring(0, 5)
          });
        } else {
          setBackendMyShift(null);
        }
      } else {
        setBackendMyShift(null);
      }
    } catch (err) {
      console.warn('Shift/policy fetch note:', err);
      setBackendMyShift(null);
    } finally {
      setShiftLoaded(true);
    }
  }, []);

  const activeShift = backendMyShift;
  const timingRules = evaluateShiftTimingRules(activeShift, new Date(), shiftSettings);

  const handleCheckIn = async () => {
    if (!activeShift) {
      toast.error('Shift Unavailable', 'No active shift found in database.');
      return;
    }
    const checkInRules = evaluateShiftTimingRules(activeShift, new Date(), shiftSettings);
    if (!checkInRules.canCheckIn) {
      toast.error('Check-in Not Allowed Yet', checkInRules.checkInMessage);
      return;
    }
    setLoading(true);
    try {
      const shiftCode = activeShift.code;
      const res = await axios.post(
        API_ENDPOINTS.CHECK_IN,
        null,
        {
          params: shiftCode ? { shiftCode } : undefined,
          ...getAuthConfig()
        }
      );

      const body = res.data;
      if (isBackendBusinessFailure(body)) {
        throw new Error(extractBackendErrorMessage(body, 'Check-in was not confirmed by server'));
      }

      toast.success('Database Synced', body?.message || `Checked in successfully for ${activeShift.name}!`);
      window.dispatchEvent(new Event('hrms_attendance_updated'));
      await Promise.all([fetchTodayStatus(), fetchMonthlyStats(currentMonth)]);
    } catch (error) {
      const message = error.response?.data?.message || error.response?.data?.error || error.message || 'Check-in failed';
      toast.error('Check-in Failed', message);
    } finally {
      setLoading(false);
    }
  };

  const executeCheckOut = async () => {
    setLoading(true);
    setShowEarlyConfirmModal(false);
    try {
      const shiftCode = activeShift?.code;
      const res = await axios.post(
        API_ENDPOINTS.CHECK_OUT,
        null,
        {
          params: shiftCode ? { shiftCode } : undefined,
          ...getAuthConfig()
        }
      );

      const body = res.data;
      if (isBackendBusinessFailure(body)) {
        throw new Error(extractBackendErrorMessage(body, 'Check-out was not confirmed by server'));
      }

      toast.success('Database Synced', body?.message || 'Checked out successfully!');
      window.dispatchEvent(new Event('hrms_attendance_updated'));
      await Promise.all([fetchTodayStatus(), fetchMonthlyStats(currentMonth)]);
    } catch (error) {
      const message = error.response?.data?.message || error.response?.data?.error || error.message || 'Check-out failed';
      toast.error('Check-out Failed', message);
    } finally {
      setLoading(false);
    }
  };

  const handleCheckOut = async () => {
    if (!activeShift) {
      toast.error('Shift Unavailable', 'No active shift found in database.');
      return;
    }
    if (!todayRecord?.checkIn) {
      toast.error('Check-in Required', 'You must check in first before checking out.');
      return;
    }
    if (todayRecord?.checkOut) {
      toast.info('Already Checked Out', 'You have already checked out today.');
      return;
    }
    const checkoutRules = evaluateShiftTimingRules(activeShift, new Date(), shiftSettings);
    if (checkoutRules.isBeforeShiftEnd) {
      setShowEarlyConfirmModal(true);
      return;
    }
    await executeCheckOut();
  };

  useEffect(() => {
    fetchTodayStatus();
    fetchMonthlyStats(currentMonth);
    fetchShiftAndPolicyData();

    const handleSync = () => {
      fetchTodayStatus();
      fetchMonthlyStats(currentMonth);
      fetchShiftAndPolicyData();
    };

    window.addEventListener('hrms_attendance_updated', handleSync);
    window.addEventListener('hrms_shifts_updated', handleSync);
    window.addEventListener('hrms_active_policy_updated', handleSync);

    return () => {
      window.removeEventListener('hrms_attendance_updated', handleSync);
      window.removeEventListener('hrms_shifts_updated', handleSync);
      window.removeEventListener('hrms_active_policy_updated', handleSync);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentMonth, fetchShiftAndPolicyData, user]);

  useEffect(() => {
    const refreshShift = () => {
      if (document.visibilityState === 'visible') fetchShiftAndPolicyData();
    };
    window.addEventListener('focus', refreshShift);
    document.addEventListener('visibilitychange', refreshShift);
    return () => {
      window.removeEventListener('focus', refreshShift);
      document.removeEventListener('visibilitychange', refreshShift);
    };
  }, [fetchShiftAndPolicyData]);

  const isCheckedIn = Boolean(todayRecord?.checkIn && !todayRecord?.checkOut);
  const isCheckedOut = todayRecord?.checkOut !== null && todayRecord?.checkOut !== undefined;
  const isWeekend = todayRecord?.status === 'WEEKEND';
  const isOnLeave = todayRecord?.status === 'LEAVE';
  const isHoliday = todayRecord?.status === 'HOLIDAY';
  const canCheckIn = Boolean(activeShift) && shiftLoaded && !isCheckedIn && !isCheckedOut && !isWeekend && !isOnLeave && !isHoliday && timingRules.canCheckIn;
  const canCheckOut = Boolean(activeShift) && shiftLoaded && isCheckedIn && !isCheckedOut && !isWeekend && !isHoliday;

  const workingStats = useMemo(() => computeWorkingDaysStats({
    dashboardRecords: dashRawRecords,
    myRecords: myRawRecords,
    summaryData: rawSummary,
    month: currentMonth.getMonth() + 1,
    year: currentMonth.getFullYear(),
    todayYMD: getTodayStr()
  }), [dashRawRecords, myRawRecords, rawSummary, currentMonth]);

  const statusChartData = useMemo(() => ({
    labels: ['Present', 'Half Day', 'Approved Leave', 'Absent'],
    datasets: [
      {
        data: [
          workingStats.presentDays,
          workingStats.halfDays,
          workingStats.leaveDays,
          workingStats.absentDays
        ],
        backgroundColor: ['#10b981', '#f59e0b', '#3b82f6', '#ef4444'],
        borderWidth: 0
      }
    ]
  }), [workingStats]);

  const breakdownChartData = useMemo(() => ({
    labels: ['Scheduled', 'Elapsed', 'Present', 'Leaves', 'Absent', 'Off/Holiday'],
    datasets: [
      {
        label: 'Days',
        data: [
          workingStats.scheduledWorkingDays ?? 0,
          workingStats.elapsedWorkingDays ?? 0,
          workingStats.presentDays,
          workingStats.leaveDays,
          workingStats.absentDays,
          (workingStats.holidaysCount ?? 0) + (workingStats.weeklyOffsCount ?? 0)
        ],
        backgroundColor: ['#6366f1', '#0ea5e9', '#10b981', '#3b82f6', '#ef4444', '#8b5cf6'],
        borderRadius: 6
      }
    ]
  }), [workingStats]);

  const getStatusColor = (status) => {
    switch (status) {
      case 'PRESENT': return 'success';
      case 'HALF_DAY': return 'warning';
      case 'ABSENT': return 'danger';
      case 'LEAVE': return 'info';
      case 'WEEKEND': return 'secondary';
      default: return 'info';
    }
  };

  const getStatusText = (record) => {
    if (!record) return 'PENDING';
    if (record.status === 'LEAVE' && record.leaveType) {
      return `${record.status} (${record.leaveType})`;
    }
    if (record.status === 'HALF_DAY') {
      return 'HALF DAY (Partial Attendance)';
    }
    if (record.status === 'PRESENT' && record.checkOut) {
      return 'PRESENT (Full Day Shift)';
    }
    if (record.status === 'PRESENT' && !record.checkOut) {
      return 'ON DUTY (Checked In)';
    }
    return record.status || 'PENDING';
  };

  // Calendar generation
  const getDaysInMonth = (year, month) => {
    return new Date(year, month + 1, 0).getDate();
  };

  const getFirstDayOfMonth = (year, month) => {
    return new Date(year, month, 1).getDay();
  };

  const getAttendanceForDate = (dateStr) => {
    const target = normalizeDate(dateStr);
    return monthlyRecords.find(record => normalizeDate(record.date) === target);
  };

  const isFutureDate = (dateStr) => {
    return normalizeDate(dateStr) > getTodayStr();
  };

  const getDateStatusClass = (dateStr) => {
    const record = getAttendanceForDate(dateStr);
    if (!record) return '';
    const status = normalizeStatus(record.status, record.checkIn, record.isApproved || record.onSite);
    const isScheduledOffOrLeave = status === 'WEEKEND' || status === 'HOLIDAY' || status === 'LEAVE';
    if (isFutureDate(dateStr) && !isScheduledOffOrLeave) return '';
    switch (status) {
      case 'PRESENT': return 'calendar-day-present';
      case 'ABSENT': return 'calendar-day-absent';
      case 'LEAVE': return 'calendar-day-leave';
      case 'WEEKEND': return 'calendar-day-weekend';
      case 'HALF_DAY': return 'calendar-day-halfday';
      case 'HOLIDAY': return 'calendar-day-holiday';
      default: return '';
    }
  };

  const getStatusTooltip = (dateStr) => {
    const record = getAttendanceForDate(dateStr);
    const status = record ? normalizeStatus(record.status, record.checkIn, record.isApproved || record.onSite) : '';
    if (status === 'WEEKEND') return 'Weekly Off (Weekend)';
    if (status === 'HOLIDAY') return 'Company Holiday';
    if (status === 'LEAVE') return record.leaveType ? `LEAVE (${record.leaveType})` : 'Approved Leave';
    if (isFutureDate(dateStr)) return 'Future date - No data yet';
    if (!record) return 'No record';
    if (record.onSite) {
      return `PRESENT (Client Site Approved: ${record.clientName || 'On-Site'}) - ${(record.workingHours || 9).toFixed(1)} hrs`;
    }
    if (record.workingHours) {
      return `${record.status} - ${record.workingHours.toFixed(1)} hrs`;
    }
    return record.status;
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
      const statusClass = getDateStatusClass(dateStr);
      const tooltip = getStatusTooltip(dateStr);
      const isFuture = isFutureDate(dateStr);

      days.push(
        <div
          key={day}
          className={`calendar-day ${statusClass} ${isToday ? 'calendar-day-today' : ''} ${isFuture && !statusClass ? 'calendar-day-future' : ''}`}
          style={{ '--i': day }}
          title={tooltip}
        >
          <span className="calendar-day-number">{day}</span>
          {statusClass && <span className="calendar-day-indicator"></span>}
        </div>
      );
    }
    return days;
  };

  const changeMonth = (increment) => {
    const nextMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + increment, 1);
    setCurrentMonth(nextMonth);
    fetchMonthlyStats(nextMonth);
  };

  const handleToggleBothPanels = () => {
    const nextState = !(breakdownOpen && calendarOpen);
    setBreakdownOpen(nextState);
    setCalendarOpen(nextState);
  };

  const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const weekDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const distTotal = workingStats.presentDays + workingStats.halfDays + workingStats.leaveDays + workingStats.absentDays;
  const offsTotal = workingStats.holidaysCount != null
    ? (workingStats.holidaysCount + (workingStats.weeklyOffsCount ?? 0))
    : null;

  const kpis = [
    {
      label: 'Working Days',
      color: '#4f46e5',
      value: workingStats.scheduledWorkingDays != null ? workingStats.scheduledWorkingDays : 'N/A',
      note: workingStats.elapsedWorkingDays != null ? `Elapsed: ${workingStats.elapsedWorkingDays} days` : 'Calendar unavailable'
    },
    {
      label: 'Present Days',
      color: '#10b981',
      value: workingStats.presentDays || stats.totalPresent,
      note: `Rate: ${workingStats.elapsedWorkingDays > 0 ? `${workingStats.attendancePercentage}%` : 'N/A'}`
    },
    { label: 'Half Days', color: '#f59e0b', value: workingStats.halfDays, note: 'Partial attendance' },
    { label: 'Leave Days', color: '#3b82f6', value: workingStats.leaveDays, note: 'Approved leaves' },
    { label: 'Absent Days', color: '#ef4444', value: workingStats.absentDays, note: 'Elapsed unexcused' },
    {
      label: 'Hours & Offs',
      color: '#0f172a',
      value: `${workingStats.totalWorkingHours.toFixed(1)}h`,
      note: `OT: +${workingStats.totalOvertimeHours.toFixed(1)}h • Offs: ${offsTotal != null ? offsTotal : 'N/A'}`
    }
  ];

  const legendItems = [
    ['present-color', 'Present'],
    ['absent-color', 'Absent'],
    ['leave-color', 'Leave'],
    ['weekend-color', 'Weekend'],
    ['halfday-color', 'Half Day'],
    ['today-color', 'Today'],
    ['future-color', 'Future Date'],
    ['holiday-color', 'Holiday']
  ];

  const checkInDisabled = loading || !canCheckIn || isCheckedIn || isCheckedOut;
  const checkOutDisabled = loading || !canCheckOut || isCheckedOut;

  return (
    <>
      <ToastContainer />
      <style>{ATTENDANCE_CALENDAR_SCOPED_CSS}</style>
      <style>{LAYOUT_CSS}</style>
      <div className="attendance-root ad-page" style={{ fontFamily: "'DM Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" }}>
        {loading && (
          <div className="emp-modal-overlay">
            <LoadingSpinner message="Processing..." />
          </div>
        )}

        {/* Today's shift alert (live from backend: my-shift + active policy) */}
        <div className="ad-shift-alert" role="alert">
          <span className="ad-shift-alert-icon"><FaExclamationTriangle /></span>
          <div className="ad-shift-alert-body">
            <span className="ad-shift-alert-label">Your shift today</span>
            <span className="ad-shift-alert-text">
              {activeShift
                ? `${activeShift.name} (${format12Hour(activeShift.startTime)} – ${format12Hour(activeShift.endTime)})`
                : (shiftLoaded ? 'No shift assigned for today' : 'Loading shift...')}
            </span>
          </div>
        </div>

        {/* API Error Notice */}
        {apiError && (
          <div className="ad-error">
            <span style={{ fontSize: '13px', fontWeight: '500' }}>{apiError}</span>
            <button
              type="button"
              onClick={() => { fetchTodayStatus(); fetchMonthlyStats(currentMonth); }}
              style={{ padding: '6px 14px', borderRadius: '8px', border: '1px solid #fca5a5', background: '#fff', color: '#b91c1c', fontSize: '12px', fontWeight: '600', cursor: 'pointer' }}
            >
              Retry
            </button>
          </div>
        )}

        {/* Top row: Mark Attendance + Monthly distribution */}
        <div className="ad-top">
          <div className="ad-card ad-mark">
            <div className="ad-mark-head">
              <div>
                <div className="ad-title-row">
                  <h2 className="ad-mark-title">Mark Attendance</h2>
                  <span className={`badge-${getStatusColor(todayRecord?.status)}`} style={{ fontSize: '11px', padding: '3px 10px' }}>
                    {todayRecord ? (todayRecord.statusLabel || getStatusText(todayRecord)) : 'Not Checked In'}
                  </span>
                </div>
                <div style={{ marginTop: '6px', fontSize: '12px', color: 'var(--text-muted, #64748b)' }}>
                  Shift:{' '}
                  <strong style={{ color: '#0f172a' }}>
                    {activeShift
                      ? `${activeShift.name} (${format12Hour(activeShift.startTime)} – ${format12Hour(activeShift.endTime)})`
                      : (shiftLoaded ? 'Not Assigned' : 'Loading...')}
                  </strong>
                </div>
              </div>
              <div className="ad-clock">
                <div className="ad-clock-time">
                  {clockNow.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
                </div>
                <div className="ad-clock-date">
                  {clockNow.toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long' })}
                </div>
              </div>
            </div>

            <div className="ad-times">
              <div className="ad-time-cell">
                <div className="ad-time-label">Check in</div>
                <div className="ad-time-value">{todayRecord?.checkIn ? formatTime(todayRecord.checkIn) : '--:--'}</div>
              </div>
              <div className="ad-time-cell">
                <div className="ad-time-label">Check out</div>
                <div className="ad-time-value">{todayRecord?.checkOut ? formatTime(todayRecord.checkOut) : '--:--'}</div>
              </div>
              <div className="ad-time-cell">
                <div className="ad-time-label">Hours today</div>
                <div className="ad-time-value">
                  {Number(todayRecord?.workingHours || 0) > 0 ? `${Number(todayRecord.workingHours).toFixed(1)}h` : '--'}
                </div>
              </div>
            </div>

            <div className="ad-actions">
              <button
                onClick={handleCheckIn}
                disabled={checkInDisabled}
                className={`ad-btn ${canCheckIn && !isCheckedIn && !isCheckedOut ? 'btn-gradient' : 'btn-outline-indigo'}`}
                style={{
                  opacity: (isCheckedIn || isCheckedOut) ? 0.85 : canCheckIn ? 1 : 0.55,
                  cursor: canCheckIn && !isCheckedIn && !isCheckedOut ? 'pointer' : 'default'
                }}
              >
                <FaSignInAlt size={13} />
                {isCheckedIn || isCheckedOut ? 'Checked In' : 'Check In'}
              </button>

              <button
                onClick={handleCheckOut}
                disabled={checkOutDisabled}
                className="ad-btn"
                style={{
                  color: '#fff',
                  background: isCheckedOut
                    ? '#64748b'
                    : canCheckOut
                    ? 'linear-gradient(135deg, #10b981 0%, #059669 100%)'
                    : '#cbd5e1',
                  opacity: (canCheckOut || isCheckedOut) ? 1 : 0.7,
                  cursor: canCheckOut && !isCheckedOut ? 'pointer' : 'default'
                }}
              >
                {isCheckedOut ? <FaCheckCircle size={13} /> : <FaSignOutAlt size={13} />}
                {isCheckedOut ? 'Checked Out' : 'Check Out'}
              </button>
            </div>

            {activeShift && shiftLoaded && !isCheckedIn && !isCheckedOut && !isWeekend && !isOnLeave && !isHoliday && !timingRules.canCheckIn && (
              <div className="ad-hint">
                Check-in opens at {timingRules.checkInWindowStartFormatted} (60 minutes before shift start).
              </div>
            )}
          </div>

          <div className="ad-card ad-dist">
            <h3 className="ad-h3">Attendance split — {monthNames[currentMonth.getMonth()]}</h3>
            <div className="ad-chart-box">
              {distTotal > 0 ? (
                <>
                  <Doughnut
                    data={statusChartData}
                    options={{
                      responsive: true,
                      maintainAspectRatio: false,
                      cutout: '68%',
                      plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 11 } } } }
                    }}
                  />
                  <div className="ad-chart-center">
                    <strong>{workingStats.elapsedWorkingDays > 0 ? `${workingStats.attendancePercentage}%` : distTotal}</strong>
                    <span>{workingStats.elapsedWorkingDays > 0 ? 'attendance' : 'days logged'}</span>
                  </div>
                </>
              ) : (
                <span style={{ fontSize: '12px', color: '#64748b' }}>No elapsed attendance entries for this month</span>
              )}
            </div>
          </div>
        </div>

        {/* KPI row */}
        {loadingMonthly && !apiError && dashRawRecords.length === 0 ? (
          <div className="ad-kpis">
            {[1, 2, 3, 4, 5, 6].map((idx) => (
              <div key={idx} className="attendance-skeleton" style={{ height: '98px' }} />
            ))}
          </div>
        ) : (
          <div className="ad-kpis">
            {kpis.map((k) => (
              <div key={k.label} className="stat-card attendance-stat ad-kpi" style={{ borderTopColor: k.color }}>
                <div className="ad-kpi-label">{k.label}</div>
                <div className="ad-kpi-value" style={{ color: k.color }}>{k.value}</div>
                <div className="ad-kpi-note">{k.note}</div>
              </div>
            ))}
          </div>
        )}

        {/* Left half / right half: clicking either button opens both panels */}
        <div className="ad-split">
          {/* LEFT HALF */}
          <div className="ad-col">
            <button
              type="button"
              className={`ad-toggle ${breakdownOpen ? 'is-open' : ''}`}
              onClick={handleToggleBothPanels}
              aria-expanded={breakdownOpen}
            >
              <span className="ad-toggle-text">
                <strong>Working Days Breakdown</strong>
                <small>{monthNames[currentMonth.getMonth()]} {currentMonth.getFullYear()}</small>
              </span>
              <span className="ad-chev"><FaChevronDown size={13} /></span>
            </button>

            {breakdownOpen && (
              <div ref={breakdownPanelRef} className="ad-card ad-panel">
                <div className="ad-panel-head">
                  <h3 className="ad-h3">
                    Working days breakdown —{' '}
                    <span key={`b-${currentMonth.getMonth()}`} className="ad-cal-title-anim" style={{ display: 'inline-block' }}>
                      {monthNames[currentMonth.getMonth()]} {currentMonth.getFullYear()}
                    </span>
                  </h3>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button type="button" onClick={() => changeMonth(-1)} className="calendar-nav-btn" style={{ padding: '6px 10px' }} title="Previous Month" aria-label="Previous month">
                      <FaChevronLeft size={12} />
                    </button>
                    <button type="button" onClick={() => changeMonth(1)} className="calendar-nav-btn" style={{ padding: '6px 10px' }} title="Next Month" aria-label="Next month">
                      <FaChevronRight size={12} />
                    </button>
                  </div>
                </div>
                <div className="ad-panel-chart">
                  <Bar
                    key={`bar-${currentMonth.getFullYear()}-${currentMonth.getMonth()}`}
                    data={breakdownChartData}
                    options={{
                      responsive: true,
                      maintainAspectRatio: false,
                      animation: { duration: 1100, easing: 'easeOutQuart', delay: (ctx) => (ctx.type === 'data' ? ctx.dataIndex * 90 : 0) },
                      plugins: { legend: { display: false } },
                      scales: { y: { beginAtZero: true, ticks: { stepSize: 2, precision: 0 } } }
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* RIGHT HALF */}
          <div className="ad-col">
            <button
              type="button"
              className={`ad-toggle ${calendarOpen ? 'is-open' : ''}`}
              onClick={handleToggleBothPanels}
              aria-expanded={calendarOpen}
            >
              <span className="ad-toggle-text">
                <strong>Attendance Calendar</strong>
                <small>{monthNames[currentMonth.getMonth()]} {currentMonth.getFullYear()}</small>
              </span>
              <span className="ad-chev"><FaChevronDown size={13} /></span>
            </button>

            {calendarOpen && (
              <div ref={calendarPanelRef} className="ad-card ad-panel attendance-table-card">
                <div className="ad-panel-head">
                  <h3 className="ad-h3">
                    Attendance calendar —{' '}
                    <span key={`t-${currentMonth.getMonth()}`} className="ad-cal-title-anim" style={{ display: 'inline-block' }}>
                      {monthNames[currentMonth.getMonth()]} {currentMonth.getFullYear()}
                    </span>
                  </h3>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button type="button" onClick={() => changeMonth(-1)} className="calendar-nav-btn" style={{ padding: '6px 10px' }} title="Previous Month" aria-label="Previous month">
                      <FaChevronLeft size={12} />
                    </button>
                    <button type="button" onClick={() => changeMonth(1)} className="calendar-nav-btn" style={{ padding: '6px 10px' }} title="Next Month" aria-label="Next month">
                      <FaChevronRight size={12} />
                    </button>
                  </div>
                </div>

                <div className="calendar-grid ad-cal-grid-anim" key={`cal-${currentMonth.getFullYear()}-${currentMonth.getMonth()}`}>
                  {weekDays.map(day => (
                    <div key={day} className="calendar-weekday" style={{ fontSize: '13px', padding: '8px', fontFamily: "'Sora', sans-serif", fontWeight: 600 }}>{day}</div>
                  ))}
                  {renderCalendar()}
                </div>

                {/* Legend */}
                <div className="calendar-legend" style={{ gap: '12px', paddingTop: '16px' }}>
                  {legendItems.map(([cls, label]) => (
                    <div key={cls} className="legend-item" style={{ fontSize: '12px' }}>
                      <span className={`legend-color ${cls}`}></span>
                      <span>{label}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {showEarlyConfirmModal && (
          <div className="emp-modal-overlay ad-modal">
            <div className="card-modern" style={{ width: '440px', maxWidth: '92vw', padding: '24px', borderRadius: '16px', background: '#ffffff' }}>
              <h3 style={{ fontSize: '16px', fontWeight: '700', color: '#1e293b', margin: '0 0 10px 0' }}>
                Early Checkout Confirmation
              </h3>
              <p style={{ fontSize: '13px', color: '#475569', lineHeight: 1.5, marginBottom: '18px' }}>
                You are checking out before your scheduled shift ends. Your attendance status will be calculated based on your actual working hours. Do you want to continue?
              </p>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setShowEarlyConfirmModal(false)}
                  className="btn-outline-indigo"
                  style={{ padding: '8px 16px', fontSize: '12px' }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={executeCheckOut}
                  className="btn-gradient-coral"
                  style={{ padding: '8px 18px', fontSize: '12px' }}
                >
                  Confirm Checkout
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
};

export default AttendanceDashboard;