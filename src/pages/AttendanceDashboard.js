import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { FaCheckCircle, FaSignInAlt, FaSignOutAlt, FaChevronLeft, FaChevronRight, FaChevronDown, FaExclamationTriangle, FaChartBar, FaUsers, FaClock, FaCalendarAlt, FaTimesCircle, FaUmbrellaBeach, FaCalendarCheck, FaTasks } from 'react-icons/fa';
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
import LiveAttendanceClock from './attendance/components/LiveAttendanceClock';
import AttendanceStatusBadge from './attendance/components/AttendanceStatusBadge';
import AttendanceDetailsDrawer from './attendance/components/AttendanceDetailsDrawer';
import Pagination from '../components/common/Pagination';
import { TableSkeleton, EmptyState, StatusBadge } from '../components/common/SkeletonLoader';
import './attendance/styles/attendance.css';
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
  getRosterAssignments,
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

ChartJS.register(ArcElement, CategoryScale, LinearScale, BarElement, Tooltip, Legend);

/* Layout-only styles (no effect on data or API logic) */
const LAYOUT_CSS = `
.ad-page { max-width: 1280px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
.ad-card { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04), 0 8px 24px -16px rgba(15, 23, 42, 0.14); }
.ad-header { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding: 2px 2px 0; }
.ad-header-title { font-family: 'Sora', sans-serif; font-size: 22px; font-weight: 800; color: #0f172a; margin: 0; letter-spacing: -0.02em; }
.ad-header-sub { font-size: 13px; color: #64748b; margin: 2px 0 0; }

.ad-header { display: flex; justify-content: space-between; align-items: flex-end; flex-wrap: wrap; gap: 12px; }
.ad-title-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.ad-title { font-family: 'Sora', sans-serif; font-weight: 700; letter-spacing: -0.02em; margin: 0; font-size: 26px; color: #0f172a; }
.ad-role { font-size: 11px; font-weight: 700; padding: 3px 10px; border-radius: 999px; background: #fdf2f8; color: #9d174d; border: 1px solid #fbcfe8; }
.ad-sub { font-family: 'DM Sans', sans-serif; color: var(--text-muted, #64748b); margin: 4px 0 0; font-size: 13px; }
.ad-shift-chip { display: flex; align-items: center; gap: 8px; padding: 8px 14px; border-radius: 10px; font-size: 13px; font-weight: 700; }
.ad-shift-dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; flex: none; }

.ad-error { padding: 12px 16px; border-radius: 12px; background: #fef2f2; border: 1px solid #fecaca; color: #b91c1c; display: flex; justify-content: space-between; align-items: center; gap: 12px; }

.ad-top { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); gap: 18px; }
.ad-mark { padding: 22px 24px; display: flex; flex-direction: column; gap: 18px; }
.ad-mark-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
.ad-mark-title { font-family: 'Sora', sans-serif; font-size: 17px; font-weight: 700; margin: 0; color: #0f172a; }
.ad-clock { text-align: right; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 8px 14px; }
.ad-clock-time { font-family: 'Sora', sans-serif; font-size: 24px; font-weight: 700; color: #0f172a; line-height: 1.1; font-variant-numeric: tabular-nums; }
.ad-clock-date { font-size: 11.5px; color: var(--text-muted, #64748b); margin-top: 2px; }

.ad-times { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; background: #f8fafc; }
.ad-time-cell { padding: 13px 16px; background: #f8fafc; }
.ad-time-cell + .ad-time-cell { border-left: 1px solid #e2e8f0; }
.ad-time-label { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: #64748b; }
.ad-time-value { font-family: 'Sora', sans-serif; font-size: 18px; font-weight: 700; color: #0f172a; margin-top: 4px; font-variant-numeric: tabular-nums; }

.ad-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.ad-btn { padding: 12px 18px; font-size: 14px; font-weight: 700; border-radius: 12px; display: flex; align-items: center; justify-content: center; gap: 8px; border: none; transition: transform 0.14s ease, box-shadow 0.14s ease; }
.ad-btn:not(:disabled):hover { transform: translateY(-1px); box-shadow: 0 6px 16px -8px rgba(15, 23, 42, 0.3); }
.ad-btn:focus-visible { outline: 2px solid #4f46e5; outline-offset: 2px; }
.ad-hint { padding: 9px 12px; border-radius: 8px; background: #fffbeb; border: 1px solid #fde68a; color: #92400e; font-size: 12px; font-weight: 600; }

.ad-dist { padding: 18px 20px; display: flex; flex-direction: column; }
.ad-h3 { font-size: 14px; font-weight: 700; margin: 0 0 12px; color: #0f172a; font-family: 'Sora', sans-serif; }
.ad-chart-box { position: relative; flex: 1; min-height: 220px; display: flex; align-items: center; justify-content: center; }
.ad-chart-center { position: absolute; inset: 0 0 34px 0; display: flex; flex-direction: column; align-items: center; justify-content: center; pointer-events: none; }
.ad-chart-center strong { font-family: 'Sora', sans-serif; font-size: 24px; color: #0f172a; }
.ad-chart-center span { font-size: 11px; color: var(--text-muted, #64748b); }

.ad-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
.ad-kpi { padding: 14px 16px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; border-top-width: 3px; box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03); transition: transform 0.16s ease, box-shadow 0.16s ease, border-color 0.16s ease; }
.ad-kpi:hover { transform: translateY(-2px); box-shadow: 0 8px 20px -12px rgba(15, 23, 42, 0.18); border-color: #cbd5e1; }
.ad-kpi-label { font-size: 11px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.04em; }
.ad-kpi-value { font-size: 25px; font-weight: 800; font-family: 'Sora', sans-serif; margin-top: 4px; font-variant-numeric: tabular-nums; }
.ad-kpi-note { font-size: 11.5px; color: #64748b; margin-top: 2px; }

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
@keyframes adTodayPulse { 0%, 100% { box-shadow: 0 0 0 0 rgba(157, 23, 77, 0.4); } 50% { box-shadow: 0 0 0 6px rgba(157, 23, 77, 0); } }
@keyframes adTitleIn { from { opacity: 0; transform: translateX(-8px); } to { opacity: 1; transform: translateX(0); } }

@media (prefers-reduced-motion: reduce) {
  .ad-cal-card, .ad-cal-grid-anim, .ad-cal-grid-anim .calendar-day, .ad-cal-title-anim { animation: none !important; }
}

.ad-toggles { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.ad-toggle { display: flex; align-items: center; justify-content: space-between; gap: 10px; width: 100%; padding: 14px 18px; background: #fff; border: 1px solid var(--border-light, #e2e8f0); border-radius: 14px; cursor: pointer; text-align: left; font-family: inherit; box-shadow: 0 2px 10px rgba(15, 23, 42, 0.04); transition: border-color 0.2s ease, background 0.2s ease, box-shadow 0.2s ease; }
.ad-toggle:hover { border-color: #f472b6; }
.ad-toggle:focus-visible { outline: 2px solid #9d174d; outline-offset: 2px; }
.ad-toggle.is-open { border-color: #9d174d; background: #fdf2f8; box-shadow: 0 4px 14px rgba(157, 23, 77, 0.12); }
.ad-toggle-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.ad-toggle-text strong { font-family: 'Sora', sans-serif; font-size: 14px; color: #0f172a; }
.ad-toggle-text small { font-size: 12px; color: var(--text-muted, #64748b); }
.ad-chev { display: inline-flex; color: #9d174d; transition: transform 0.3s ease; flex: none; }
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

.ad-shift-alert { display: flex; align-items: center; gap: 14px; padding: 12px 16px; border-radius: 14px; background: linear-gradient(90deg, #eef2ff 0%, #f8fafc 100%); border: 1px solid #c7d2fe; color: #1e1b4b; box-shadow: 0 1px 2px rgba(79, 70, 229, 0.06); }
.ad-shift-alert-icon { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 34px; height: 34px; border-radius: 10px; background: #e0e7ff; color: #4338ca; font-size: 15px; }
.ad-shift-alert-body { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.ad-shift-alert-label { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: #4f46e5; }
.ad-shift-alert-text { font-family: 'Sora', sans-serif; font-size: 15px; font-weight: 700; color: #0f172a; }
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
  .ad-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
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

const canOpenAttendanceReport = (user) => {
  try {
    const uData = JSON.parse(localStorage.getItem(STORAGE_KEYS.USER_DATA) || '{}');
    const raw =
      user?.roleName ||
      user?.role?.name ||
      user?.role ||
      localStorage.getItem(STORAGE_KEYS.ROLE) ||
      localStorage.getItem('roleName') ||
      localStorage.getItem('role') ||
      localStorage.getItem('userRole') ||
      uData?.roleName ||
      uData?.role?.name ||
      uData?.role;
    if (!raw) return false;
    let s = typeof raw === 'object' ? (raw.name || raw.roleName || raw.authority || raw.role || '') : String(raw);
    if (s.toUpperCase().startsWith('ROLE_')) s = s.substring(5);
    const up = s.toUpperCase().replace(/[\s_-]+/g, '');
    return ['ADMIN', 'ADMINISTRATOR', 'SUPERADMIN', 'HR', 'HUMANRESOURCE', 'HUMANRESOURCES', 'HROFFICER', 'HRMANAGER', 'MANAGER'].includes(up);
  } catch {
    return false;
  }
};

const AttendanceDashboard = ({ user }) => {
  const navigate = useNavigate();
  const canViewReport = useMemo(() => canOpenAttendanceReport(user), [user]);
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
  const [activePolicy, setActivePolicy] = useState(null);
  const [holidays, setHolidays] = useState([]);
  const [myLeaves, setMyLeaves] = useState([]);
  const [teamOpen, setTeamOpen] = useState(false);
  const [teamLoading, setTeamLoading] = useState(false);
  const [teamRows, setTeamRows] = useState([]);
  const [teamFilters, setTeamFilters] = useState({ branchId: '', departmentId: '', search: '', status: '', date: '' });
  const [teamPage, setTeamPage] = useState(1);
  const [teamPageSize, setTeamPageSize] = useState(10);
  const [branches, setBranches] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [joiningDate, setJoiningDate] = useState(() => {
    const raw = user?.joiningDate || user?.joinDate || localStorage.getItem('employee_joining_date') || '';
    return raw ? String(raw).split('T')[0] : null;
  });
  const [activeTab, setActiveTab] = useState('my');
  const [calView, setCalView] = useState('calendar');
  const [kpiFilter, setKpiFilter] = useState('');
  const [selectedRecord, setSelectedRecord] = useState(null);
  const monthReqSeqRef = useRef(0);
  const breakdownPanelRef = useRef(null);
  const calendarPanelRef = useRef(null);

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
    if (s === 'APPROVED' || s === 'REGULARIZED' || s === 'APPROVED_PRESENT' || isApproved === true || isApproved === 1) {
      if (s === 'HALF_DAY' || s === 'APPROVED_HALF_DAY') return 'HALF_DAY';
      if (s === 'LEAVE' || s === 'APPROVED_LEAVE') return 'LEAVE';
      return 'PRESENT';
    }
    if (s === 'PRESENT' || s === 'HALF_DAY' || s === 'LEAVE' || s === 'ABSENT' || s === 'WEEKEND' || s === 'HOLIDAY') {
      return s;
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
              onSite: Boolean(r.onSite ?? existing.onSite),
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
      const [polRes, shiftsRes, settingsRes, myShiftRes, holidayRes, leaveRes, profileRes] = await Promise.allSettled([
        axios.get(API_ENDPOINTS.GET_ACTIVE_POLICY, getAuthConfig()),
        axios.get(API_ENDPOINTS.GET_SHIFTS, getAuthConfig()),
        axios.get(API_ENDPOINTS.GET_SHIFT_SETTINGS, getAuthConfig()),
        axios.get(API_ENDPOINTS.GET_MY_SHIFT, getAuthConfig()),
        axios.get(API_ENDPOINTS.GET_ALL_HOLIDAYS, getAuthConfig()),
        axios.get(API_ENDPOINTS.GET_MY_LEAVES, getAuthConfig()),
        axios.get(API_ENDPOINTS.GET_CURRENT, getAuthConfig())
      ]);

      if (profileRes.status === 'fulfilled' && profileRes.value?.data) {
        const empData = profileRes.value.data?.response || profileRes.value.data?.data || profileRes.value.data;
        const doj = empData?.joiningDate || empData?.joinDate;
        if (doj) {
          const cleanDoj = normalizeDate(doj);
          setJoiningDate(cleanDoj);
          try { localStorage.setItem('employee_joining_date', cleanDoj); } catch {}
        }
      }

      // 1. Active policy from backend
      if (polRes.status === 'fulfilled' && polRes.value?.data) {
        const pol = polRes.value.data?.response || polRes.value.data?.data || polRes.value.data;
        const validPol = pol && typeof pol === 'object' && !Array.isArray(pol) && (pol.weeklyOffPolicy || pol.weeklyOffs || pol.id || pol.shiftStart);
        if (validPol) {
          setActivePolicy(pol);
          if (pol.shiftStart && pol.shiftEnd) {
            localStorage.setItem('hrms_active_attendance_policy', JSON.stringify(pol));
          }
        }
      }

      if (holidayRes.status === 'fulfilled' && holidayRes.value?.data) {
        const hRaw = holidayRes.value.data?.response || holidayRes.value.data?.data || holidayRes.value.data;
        setHolidays(Array.isArray(hRaw) ? hRaw : []);
      }
      if (leaveRes.status === 'fulfilled' && leaveRes.value?.data) {
        const lRaw = leaveRes.value.data?.response || leaveRes.value.data?.data || leaveRes.value.data;
        setMyLeaves(Array.isArray(lRaw) ? lRaw : []);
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
    window.addEventListener('hrms_leave_updated', handleSync);
    window.addEventListener('hrms_client_verification_updated', handleSync);

    return () => {
      window.removeEventListener('hrms_attendance_updated', handleSync);
      window.removeEventListener('hrms_shifts_updated', handleSync);
      window.removeEventListener('hrms_active_policy_updated', handleSync);
      window.removeEventListener('hrms_leave_updated', handleSync);
      window.removeEventListener('hrms_client_verification_updated', handleSync);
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

  const rosterMap = useMemo(() => {
    void monthlyRecords;
    void backendMyShift;
    return getRosterAssignments();
  }, [monthlyRecords, backendMyShift]);
  const { approvedMap: approvedLeaveMap } = useMemo(() => indexLeavesByDate(myLeaves), [myLeaves]);

  const workingStats = useMemo(() => computeWorkingDaysStats({
    dashboardRecords: dashRawRecords,
    myRecords: myRawRecords,
    summaryData: rawSummary,
    month: currentMonth.getMonth() + 1,
    year: currentMonth.getFullYear(),
    todayYMD: getTodayStr(),
    joiningDate,
    activePolicy,
    holidays,
    rosterMap,
    employee: user,
    shiftSystemSettings: shiftSettings || getShiftSystemSettings(),
    activeShift
  }), [dashRawRecords, myRawRecords, rawSummary, currentMonth, joiningDate, activePolicy, holidays, rosterMap, user, shiftSettings, activeShift]);

  const fetchTeamAttendance = useCallback(async () => {
    if (!canViewReport) return;
    setTeamLoading(true);
    try {
      const [attRes, brRes, depRes] = await Promise.allSettled([
        axios.get(API_ENDPOINTS.GET_ALL_ATTENDANCE, {
          params: {
            ...(teamFilters.date ? { date: teamFilters.date } : {}),
            ...(teamFilters.branchId ? { branchId: teamFilters.branchId } : {}),
            ...(teamFilters.departmentId ? { departmentId: teamFilters.departmentId } : {}),
            ...(teamFilters.status ? { status: teamFilters.status } : {}),
            ...(teamFilters.search ? { search: teamFilters.search } : {})
          },
          ...getAuthConfig()
        }),
        axios.get(API_ENDPOINTS.GET_ACTIVE_BRANCHES, getAuthConfig()),
        axios.get(API_ENDPOINTS.GET_ACTIVE_DEPARTMENTS, getAuthConfig())
      ]);
      if (attRes.status === 'fulfilled' && attRes.value?.data) {
        setTeamRows(parseAttendanceRecords(attRes.value.data));
      }
      if (brRes.status === 'fulfilled' && brRes.value?.data) {
        const b = brRes.value.data?.response || brRes.value.data?.data || brRes.value.data;
        setBranches(Array.isArray(b) ? b : []);
      }
      if (depRes.status === 'fulfilled' && depRes.value?.data) {
        const d = depRes.value.data?.response || depRes.value.data?.data || depRes.value.data;
        setDepartments(Array.isArray(d) ? d : []);
      }
    } catch {
      // Leave prior rows untouched
    } finally {
      setTeamLoading(false);
    }
  }, [canViewReport, teamFilters]);

  useEffect(() => {
    if (teamOpen && canViewReport) {
      fetchTeamAttendance();
    }
  }, [teamOpen, canViewReport, fetchTeamAttendance]);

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

  const getResolvedCalendarDay = (dateStr) => {
    const cleanDate = normalizeYMD(dateStr);
    const record = getAttendanceForDate(cleanDate);
    const dashRec = dashRawRecords.find(r => normalizeYMD(r.date || r.attendanceDate) === cleanDate) || null;
    const empId = user?.employeeId || user?.id || '';
    const isWeeklyOff = isDateWeeklyOffForEmployee({
      dateStr: cleanDate,
      employeeId: empId,
      employee: user,
      rosterMap,
      activePolicy,
      shiftSystemSettings: shiftSettings || getShiftSystemSettings(),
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
    if (!resolved || resolved.status === 'UPCOMING') return '';
    return CALENDAR_STATUS_META[resolved.status]?.cssClass || '';
  };

  const getStatusTooltip = (dateStr) => {
    const resolved = getResolvedCalendarDay(dateStr);
    const record = getAttendanceForDate(dateStr);
    if (resolved.status === 'WEEKLY_OFF') return 'Weekly Off (Configured Schedule)';
    if (resolved.status === 'HOLIDAY') return resolved.label || 'Company Holiday';
    if (resolved.status === 'APPROVED_LEAVE') return resolved.label || 'Approved Leave';
    if (resolved.status === 'UPCOMING') return 'Upcoming Working Day';
    if (record?.onSite) {
      return `PRESENT (Client Site Approved: ${record.clientName || 'On-Site'}) - ${(record.workingHours || 9).toFixed(1)} hrs`;
    }
    if (resolved.workingHours > 0) {
      return `${resolved.label} - ${Number(resolved.workingHours).toFixed(1)} hrs`;
    }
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
      const dayStatusKey = isClientSite
        ? 'PRESENT'
        : String(record?.status || (statusClass.includes('present') ? 'PRESENT' : statusClass.includes('absent') ? 'ABSENT' : statusClass.includes('halfday') ? 'HALF_DAY' : statusClass.includes('leave') ? 'LEAVE' : statusClass.includes('holiday') ? 'HOLIDAY' : statusClass.includes('weekend') ? 'WEEKEND' : '')).toUpperCase();
      const isDimmed = Boolean(kpiFilter && dayStatusKey !== kpiFilter);

      const isLiveOnDuty = Boolean(isToday && record?.checkIn && !record?.checkOut && !isClientSite);
      const isEarlyCheckout = Boolean(!isClientSite && record?.isEarlyExit && record?.checkOut);
      const effectiveStatusClass = isLiveOnDuty
        ? 'calendar-day-onduty'
        : (isEarlyCheckout && statusClass === 'calendar-day-present' ? 'calendar-day-halfday' : statusClass);
      const dayTagMap = {
        PRESENT: isClientSite
          ? { text: 'Client Site', cls: 'present' }
          : isLiveOnDuty
            ? { text: 'On Duty', cls: 'on_duty' }
            : isEarlyCheckout
              ? { text: 'Early Exit', cls: 'half_day' }
              : { text: 'Present', cls: 'present' },
        ABSENT: { text: 'Absent', cls: 'absent' },
        HALF_DAY: { text: isEarlyCheckout ? 'Early Exit' : 'Half Day', cls: 'half_day' },
        LEAVE: { text: 'Leave', cls: 'leave' },
        HOLIDAY: { text: 'Holiday', cls: 'holiday' },
        WEEKEND: { text: 'Off', cls: 'weekend' },
      };
      const dayTag = isLiveOnDuty
        ? { text: 'On Duty', cls: 'on_duty' }
        : (dayTagMap[dayStatusKey] || null);

      days.push(
        <div
          key={day}
          role="button"
          tabIndex={0}
          onClick={() => setSelectedRecord(record ? { ...record, date: dateStr } : { date: dateStr, status: dayStatusKey || 'PENDING' })}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setSelectedRecord(record ? { ...record, date: dateStr } : { date: dateStr, status: dayStatusKey || 'PENDING' });
            }
          }}
          className={`calendar-day ${effectiveStatusClass} ${isToday ? 'calendar-day-today' : ''} ${isFuture && !effectiveStatusClass ? 'calendar-day-future' : ''}${isDimmed ? ' is-dimmed' : ''}`}
          style={{
            '--i': day,
            ...(isClientSite ? { background: '#dcfce7', borderColor: '#86efac', color: '#15803d' } : {}),
          }}
          title={tooltip}
        >
          <span className="calendar-day-number">{day}</span>
          {dayTag ? (
            <span className={`att-day-tag ${dayTag.cls}`}>
              {dayTag.text}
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

  const rawPresent = Number(workingStats.presentDays ?? stats.totalPresent ?? 0);
  const rawHalf = Number(workingStats.halfDays ?? 0);
  const rawAbsent = Number(workingStats.absentDays ?? 0);
  const clientSitePresentCount = rawSummary?.clientSitePresentDays != null
    ? Number(rawSummary.clientSitePresentDays)
    : (monthlyRecords || []).filter(
        (r) => r && r.onSite && String(r.status || '').toUpperCase() === 'PRESENT'
      ).length;
  const regularPresentCount = rawSummary?.regularPresentDays != null
    ? Number(rawSummary.regularPresentDays)
    : Math.max(0, rawPresent - clientSitePresentCount);

  const isTodayCheckedInLive = Boolean(isCheckedIn && !isCheckedOut);
  const todayLiveStatusKey = isTodayCheckedInLive
    ? 'ON_DUTY'
    : (isCheckedOut ? (todayRecord?.status || 'COMPLETED') : (todayRecord?.status || 'PENDING'));
  const todayLiveStatusLabel = isTodayCheckedInLive
    ? 'On Duty · Checked In'
    : (todayRecord ? (todayRecord.statusLabel || getStatusText(todayRecord)) : 'Not Checked In');
  const shiftDurationHours = (() => {
    const raw = Number(activeShift?.durationHours || activePolicy?.fullDayHours || 8);
    return raw > 0 ? raw : 8;
  })();

  const kpis = [
    {
      label: 'Working Days',
      filterKey: '',
      icon: <FaCalendarAlt />,
      iconBg: '#eff6ff',
      color: '#2563eb',
      value: workingStats.scheduledWorkingDays != null ? workingStats.scheduledWorkingDays : 'N/A',
      note: workingStats.elapsedWorkingDays != null ? `${workingStats.elapsedWorkingDays} elapsed` : 'Policy calendar'
    },
    {
      label: 'Present Days',
      filterKey: 'PRESENT',
      icon: <FaCheckCircle />,
      iconBg: '#ecfdf5',
      color: '#10b981',
      value: rawPresent,
      note: clientSitePresentCount > 0
        ? `${regularPresentCount} regular · ${clientSitePresentCount} client site`
        : 'Full working days'
    },
    {
      label: 'Absent Days',
      filterKey: 'ABSENT',
      icon: <FaTimesCircle />,
      iconBg: '#fef2f2',
      color: '#ef4444',
      value: rawAbsent,
      note: 'Missed working days'
    },
    {
      label: 'Half Days',
      filterKey: 'HALF_DAY',
      icon: <FaClock />,
      iconBg: '#fff7ed',
      color: '#f59e0b',
      value: rawHalf,
      note: 'Partial attendance'
    },
    {
      label: 'Leave Days',
      filterKey: 'LEAVE',
      icon: <FaUmbrellaBeach />,
      iconBg: '#eff6ff',
      color: '#2563eb',
      value: workingStats.leaveDays,
      note: 'Approved leaves'
    },
    {
      label: 'Weekly Offs',
      filterKey: 'WEEKEND',
      icon: <FaCalendarCheck />,
      iconBg: '#f1f5f9',
      color: '#475569',
      value: workingStats.weeklyOffsCount ?? 0,
      note: 'Scheduled offs'
    },
    {
      label: 'Holidays',
      filterKey: 'HOLIDAY',
      icon: <FaCalendarAlt />,
      iconBg: '#f5f3ff',
      color: '#8b5cf6',
      value: workingStats.holidaysCount ?? 0,
      note: 'Company holidays'
    },
    {
      label: 'Late Arrivals',
      filterKey: '',
      icon: <FaExclamationTriangle />,
      iconBg: '#fff7ed',
      color: '#d97706',
      value: workingStats.lateArrivalsCount ?? 0,
      note: `OT: +${workingStats.totalOvertimeHours.toFixed(1)}h`
    }
  ];

  const legendItems = [
    ['present-color', 'Present'],
    ['present-color', 'Present (Client Site)'],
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
      <div className="attendance-root att-page">
        {loading && (
          <div className="emp-modal-overlay">
            <LoadingSpinner message="Processing..." />
          </div>
        )}

        {/* Compact Enterprise Header */}
        <div className="att-header">
          <div>
            <h1 className="att-title">Attendance Overview</h1>
            <p className="att-subtitle">Track your attendance and working hours</p>
          </div>
          <div className="att-header-actions">
            <div className="att-month-nav" role="group" aria-label="Month navigation">
              <button type="button" onClick={() => changeMonth(-1)} title="Previous Month" aria-label="Previous month">
                <FaChevronLeft size={12} />
              </button>
              <span className="att-month-label">
                {monthNames[currentMonth.getMonth()]} {currentMonth.getFullYear()}
              </span>
              <button type="button" onClick={() => changeMonth(1)} title="Next Month" aria-label="Next month">
                <FaChevronRight size={12} />
              </button>
            </div>
            <button
              type="button"
              className="att-btn-ghost"
              onClick={() => {
                const now = new Date();
                setCurrentMonth(now);
                fetchMonthlyStats(now);
              }}
            >
              Today
            </button>
            {canViewReport && (
              <button
                type="button"
                onClick={() => navigate('/attendance-report')}
                className="att-btn-primary"
              >
                <FaChartBar size={12} />
                Attendance Report
              </button>
            )}
          </div>
        </div>

        {/* Compact Tabs + Cross-Module Shortcut Links */}
        <div className="att-tabs-bar">
          <div className="att-tabs" role="tablist" aria-label="Attendance views">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'my'}
              className={`att-tab${activeTab === 'my' ? ' is-active' : ''}`}
              onClick={() => setActiveTab('my')}
            >
              <FaClock size={12} /> My Attendance
            </button>
            {canViewReport && (
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'team'}
                className={`att-tab${activeTab === 'team' ? ' is-active' : ''}`}
                onClick={() => {
                  setActiveTab('team');
                  if (!teamOpen) setTeamOpen(true);
                }}
              >
                <FaUsers size={12} /> Team Attendance
              </button>
            )}
          </div>
          <div className="att-quick-links">
            <button type="button" className="att-quick-link" onClick={() => navigate('/LeaveDashboard')}>
              <FaCalendarAlt size={10} /> Leave
            </button>
            <button type="button" className="att-quick-link" onClick={() => navigate('/tasks')}>
              <FaTasks size={10} /> Tasks
            </button>
          </div>
        </div>

        {/* API Error Notice */}
        {apiError && (
          <div className="ad-error">
            <span style={{ fontSize: '13px', fontWeight: '500' }}>{apiError}</span>
            <button
              type="button"
              onClick={() => { fetchTodayStatus(); fetchMonthlyStats(currentMonth); }}
              className="att-btn-ghost"
            >
              Retry
            </button>
          </div>
        )}

        {activeTab === 'my' && (
          <>
            {/* Row 1: 60% Mark Attendance + 40% Monthly Attendance */}
            <div className="att-top-grid">
              <div className="att-card att-mark-card">
                <div className="att-mark-top">
                  <div>
                    <div className="att-mark-title-row">
                      <FaClock size={14} color="#2563eb" />
                      <h2 className="att-section-title">Mark Attendance</h2>
                      <AttendanceStatusBadge
                        status={todayLiveStatusKey}
                        label={todayLiveStatusLabel}
                        onSite={Boolean(todayRecord?.onSite)}
                        isLate={Boolean(todayRecord?.isLate && !isTodayCheckedInLive)}
                      />
                    </div>
                    <div className="att-shift-line">
                      <span>Shift:</span>
                      <strong>
                        {activeShift
                          ? `${activeShift.name} · ${format12Hour(activeShift.startTime)} – ${format12Hour(activeShift.endTime)}`
                          : (shiftLoaded ? 'Not Assigned' : 'Loading...')}
                      </strong>
                    </div>
                  </div>
                </div>

                <LiveAttendanceClock
                  checkIn={todayRecord?.checkIn}
                  checkOut={todayRecord?.checkOut}
                  workingHours={todayRecord?.workingHours}
                  requiredHours={shiftDurationHours}
                  formatTime={formatTime}
                />

                <div className="att-actions">
                  <button
                    onClick={handleCheckIn}
                    disabled={checkInDisabled}
                    className="att-punch-btn att-punch-in"
                  >
                    <FaSignInAlt size={13} />
                    {isCheckedIn || isCheckedOut ? 'Checked In' : 'Check In'}
                  </button>

                  <button
                    onClick={handleCheckOut}
                    disabled={checkOutDisabled}
                    className="att-punch-btn att-punch-out"
                  >
                    {isCheckedOut ? <FaCheckCircle size={13} /> : <FaSignOutAlt size={13} />}
                    {isCheckedOut ? 'Checked Out' : 'Check Out'}
                  </button>
                </div>

                {activeShift && shiftLoaded && !isCheckedIn && !isCheckedOut && !isWeekend && !isOnLeave && !isHoliday && !timingRules.canCheckIn && (
                  <div className="att-hint-bar">
                    Check-in opens at {timingRules.checkInWindowStartFormatted} ({timingRules.checkInBeforeMinutes} minutes before shift start).
                  </div>
                )}
              </div>

              <div className="att-card att-dist-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <h3 className="att-section-title">Monthly Attendance</h3>
                  <span style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>
                    {monthNames[currentMonth.getMonth()]} {currentMonth.getFullYear()}
                  </span>
                </div>
                <div className="att-chart-box">
                  {distTotal > 0 ? (
                    <>
                      <Doughnut
                        data={statusChartData}
                        options={{
                          responsive: true,
                          maintainAspectRatio: false,
                          cutout: '70%',
                          plugins: { legend: { display: false } }
                        }}
                      />
                      <div className="att-chart-center">
                        <strong>{workingStats.elapsedWorkingDays > 0 ? `${workingStats.attendancePercentage}%` : distTotal}</strong>
                        <span>{workingStats.elapsedWorkingDays > 0 ? 'Attendance' : 'Days Logged'}</span>
                      </div>
                    </>
                  ) : (
                    <span style={{ fontSize: '12px', color: '#64748b' }}>No elapsed attendance entries for this month</span>
                  )}
                </div>

                <div className="att-legend-compact">
                  <span><i className="att-legend-dot" style={{ background: '#10b981' }} />Present</span>
                  <span><i className="att-legend-dot" style={{ background: '#ef4444' }} />Absent</span>
                  <span><i className="att-legend-dot" style={{ background: '#f59e0b' }} />Half Day</span>
                  <span><i className="att-legend-dot" style={{ background: '#2563eb' }} />Approved Leave</span>
                </div>

                <div className="att-dist-summary">
                  <div className="att-dist-item"><span>Total Working Days</span><strong>{workingStats.scheduledWorkingDays ?? 'N/A'}</strong></div>
                  <div className="att-dist-item"><span>Elapsed Working Days</span><strong>{workingStats.elapsedWorkingDays ?? 'N/A'}</strong></div>
                  <div className="att-dist-item"><span>Total Working Hours</span><strong>{workingStats.totalWorkingHours.toFixed(1)}h</strong></div>
                  <div className="att-dist-item"><span>Overtime Hours</span><strong>+{workingStats.totalOvertimeHours.toFixed(1)}h</strong></div>
                </div>
              </div>
            </div>

            {/* Row 2: 8 Compact Clickable Statistics Cards */}
            {loadingMonthly && !apiError && dashRawRecords.length === 0 ? (
              <div className="att-kpi-grid">
                {[1, 2, 3, 4, 5, 6, 7, 8].map((idx) => (
                  <div key={idx} className="attendance-skeleton" style={{ height: '90px', borderRadius: '12px' }} />
                ))}
              </div>
            ) : (
              <div className="att-kpi-grid">
                {kpis.map((k) => {
                  const isActive = Boolean(k.filterKey && kpiFilter === k.filterKey);
                  return (
                    <button
                      key={k.label}
                      type="button"
                      className={`att-kpi-card${isActive ? ' is-active' : ''}`}
                      onClick={() => {
                        if (!k.filterKey) return;
                        setKpiFilter((prev) => (prev === k.filterKey ? '' : k.filterKey));
                        if (!calendarOpen) setCalendarOpen(true);
                      }}
                    >
                      <div className="att-kpi-top">
                        <span className="att-kpi-label">{k.label}</span>
                        <span className="att-kpi-icon" style={{ background: k.iconBg, color: k.color }}>
                          {k.icon}
                        </span>
                      </div>
                      <div className="att-kpi-value" style={{ color: k.color }}>{k.value}</div>
                      <div className="att-kpi-note">{k.note}</div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Row 3: Full-Width Attendance Calendar / List View */}
            <div ref={calendarPanelRef} className="att-card att-cal-card attendance-table-card">
              <div className="att-cal-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <h3 className="att-section-title">
                    Attendance Calendar — {monthNames[currentMonth.getMonth()]} {currentMonth.getFullYear()}
                  </h3>
                  {kpiFilter && (
                    <button
                      type="button"
                      className="att-badge on_duty"
                      style={{ cursor: 'pointer', border: '1px solid #93c5fd' }}
                      onClick={() => setKpiFilter('')}
                    >
                      Filter: {kpiFilter} ×
                    </button>
                  )}
                </div>
                <div className="att-cal-controls">
                  <div className="att-view-switch" role="group" aria-label="Calendar view mode">
                    <button
                      type="button"
                      className={calView === 'calendar' ? 'is-active' : ''}
                      onClick={() => setCalView('calendar')}
                    >
                      Calendar View
                    </button>
                    <button
                      type="button"
                      className={calView === 'list' ? 'is-active' : ''}
                      onClick={() => setCalView('list')}
                    >
                      List View
                    </button>
                  </div>
                </div>
              </div>

              {calView === 'calendar' ? (
                <>
                  <div className="calendar-grid">
                    {weekDays.map(day => (
                      <div key={day} className="calendar-weekday">{day}</div>
                    ))}
                    {renderCalendar()}
                  </div>
                  <div className="calendar-legend" style={{ gap: '12px', paddingTop: '14px' }}>
                    {legendItems.map(([cls, label]) => (
                      <div key={label} className="legend-item" style={{ fontSize: '12px' }}>
                        <span className={`legend-color ${cls}`}></span>
                        <span>{label}</span>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px', textAlign: 'left' }}>
                    <thead>
                      <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569' }}>
                        <th style={{ padding: '9px 10px' }}>Date</th>
                        <th style={{ padding: '9px 10px' }}>Check In</th>
                        <th style={{ padding: '9px 10px' }}>Check Out</th>
                        <th style={{ padding: '9px 10px' }}>Hours</th>
                        <th style={{ padding: '9px 10px' }}>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(monthlyRecords || [])
                        .filter((r) => !kpiFilter || String(r?.status || '').toUpperCase() === kpiFilter)
                        .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
                        .map((rec, i) => (
                          <tr
                            key={rec.date || i}
                            style={{ borderBottom: '1px solid #f1f5f9', cursor: 'pointer' }}
                            onClick={() => setSelectedRecord(rec)}
                          >
                            <td style={{ padding: '9px 10px', fontWeight: 600 }}>{rec.date}</td>
                            <td style={{ padding: '9px 10px' }}>{rec.checkIn ? formatTime(rec.checkIn) : '--:--'}</td>
                            <td style={{ padding: '9px 10px' }}>{rec.checkOut ? formatTime(rec.checkOut) : '--:--'}</td>
                            <td style={{ padding: '9px 10px', fontWeight: 600 }}>{Number(rec.workingHours || 0) > 0 ? `${Number(rec.workingHours).toFixed(1)}h` : '--'}</td>
                            <td style={{ padding: '9px 10px' }}>
                              <AttendanceStatusBadge status={rec.status} onSite={Boolean(rec.onSite)} isLate={Boolean(rec.isLate)} />
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}

        {/* Scoped Team / Company Attendance Tab */}
        {canViewReport && activeTab === 'team' && (
          <div className="att-card" style={{ padding: '18px 20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <FaUsers color="#2563eb" />
                <div>
                  <strong style={{ fontSize: '14.5px', color: '#0f172a' }}>Team / Company Attendance Log</strong>
                  <div style={{ fontSize: '12px', color: '#64748b' }}>Authorized scope records from server</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTeamOpen(prev => !prev)}
                className="att-btn-ghost"
              >
                {teamOpen ? 'Hide Team Attendance' : 'Load Team Attendance'}
              </button>
            </div>

            {teamOpen && (() => {
              const filteredDepts = teamFilters.branchId
                ? departments.filter(d => String(d.branchId || d.branch?.id || '') === String(teamFilters.branchId))
                : departments;
              const pageSize = teamPageSize;
              const totalTeamPages = Math.max(1, Math.ceil(teamRows.length / pageSize));
              const safeTeamPage = Math.min(teamPage, totalTeamPages);
              const pagedTeamRows = teamRows.slice((safeTeamPage - 1) * pageSize, safeTeamPage * pageSize);

              return (
                <div style={{ marginTop: '14px' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px', marginBottom: '12px' }}>
                    <input
                      type="text"
                      placeholder="Search employee..."
                      value={teamFilters.search}
                      onChange={(e) => { setTeamPage(1); setTeamFilters(f => ({ ...f, search: e.target.value })); }}
                      className="form-input-modern"
                      style={{ padding: '7px 10px', fontSize: '12px' }}
                    />
                    <select
                      value={teamFilters.branchId}
                      onChange={(e) => { setTeamPage(1); setTeamFilters(f => ({ ...f, branchId: e.target.value, departmentId: '' })); }}
                      className="form-input-modern"
                      style={{ padding: '7px 10px', fontSize: '12px' }}
                    >
                      <option value="">All Branches</option>
                      {branches.map(b => <option key={b.id} value={b.id}>{b.name || b.branchName}</option>)}
                    </select>
                    <select
                      value={teamFilters.departmentId}
                      onChange={(e) => { setTeamPage(1); setTeamFilters(f => ({ ...f, departmentId: e.target.value })); }}
                      className="form-input-modern"
                      style={{ padding: '7px 10px', fontSize: '12px' }}
                    >
                      <option value="">All Departments</option>
                      {filteredDepts.map(d => <option key={d.id} value={d.id}>{d.name || d.departmentName}</option>)}
                    </select>
                    <select
                      value={teamFilters.status}
                      onChange={(e) => { setTeamPage(1); setTeamFilters(f => ({ ...f, status: e.target.value })); }}
                      className="form-input-modern"
                      style={{ padding: '7px 10px', fontSize: '12px' }}
                    >
                      <option value="">All Statuses</option>
                      <option value="PRESENT">Present</option>
                      <option value="ABSENT">Absent</option>
                      <option value="HALF_DAY">Half Day</option>
                      <option value="LEAVE">On Leave</option>
                    </select>
                    <input
                      type="date"
                      value={teamFilters.date}
                      onChange={(e) => { setTeamPage(1); setTeamFilters(f => ({ ...f, date: e.target.value })); }}
                      className="form-input-modern"
                      style={{ padding: '7px 10px', fontSize: '12px' }}
                    />
                  </div>

                  {teamLoading ? (
                    <TableSkeleton rows={5} columns={6} />
                  ) : pagedTeamRows.length === 0 ? (
                    <EmptyState
                      title="No attendance records found"
                      description="No records match the current filters. Try changing the date, branch, department, or status."
                    />
                  ) : (
                    <>
                      <div style={{ overflowX: 'auto' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px', textAlign: 'left' }}>
                          <thead>
                            <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569' }}>
                              <th style={{ padding: '9px 10px' }}>Employee</th>
                              <th style={{ padding: '9px 10px' }}>Department</th>
                              <th style={{ padding: '9px 10px' }}>Date</th>
                              <th style={{ padding: '9px 10px' }}>Check In / Out</th>
                              <th style={{ padding: '9px 10px' }}>Hours</th>
                              <th style={{ padding: '9px 10px' }}>Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {pagedTeamRows.map((row, idx) => (
                              <tr key={row.id || `${row.employeeId}-${idx}`} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                <td style={{ padding: '9px 10px', fontWeight: 600, color: '#0f172a' }}>{row.employeeName || row.name || '-'}</td>
                                <td style={{ padding: '9px 10px', color: '#475569' }}>{row.departmentName || '-'}</td>
                                <td style={{ padding: '9px 10px', color: '#475569' }}>{normalizeDate(row.date || row.attendanceDate)}</td>
                                <td style={{ padding: '9px 10px', color: '#334155' }}>
                                  {row.checkIn ? formatTime(row.checkIn) : '--:--'} / {row.checkOut ? formatTime(row.checkOut) : '--:--'}
                                </td>
                                <td style={{ padding: '9px 10px', fontWeight: 600 }}>{row.workingHours != null ? `${Number(row.workingHours).toFixed(1)}h` : '--'}</td>
                                <td style={{ padding: '9px 10px' }}>
                                  <StatusBadge status={row.status || '-'} />
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <Pagination
                        page={safeTeamPage}
                        pageSize={pageSize}
                        totalItems={teamRows.length}
                        onPageChange={(nextPage) => setTeamPage(nextPage)}
                        onPageSizeChange={(nextSize) => {
                          setTeamPageSize(nextSize);
                          setTeamPage(1);
                        }}
                      />
                    </>
                  )}
                </div>
              );
            })()}
          </div>
        )}

        <AttendanceDetailsDrawer
          record={selectedRecord}
          employeeName={user?.fullName || user?.name || ''}
          shiftName={activeShift?.name || ''}
          onClose={() => setSelectedRecord(null)}
          formatTime={formatTime}
        />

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