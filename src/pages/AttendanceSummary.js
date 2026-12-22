import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import {
  FaChartPie, FaCalendarAlt, FaClock, FaCheckCircle, FaTimesCircle, FaUmbrellaBeach,
  FaChevronLeft, FaChevronRight, FaChevronDown, FaDownload, FaSyncAlt, FaChartBar,
  FaCalendarCheck, FaExclamationTriangle
} from 'react-icons/fa';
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
import './attendance/styles/attendance.css';
import {
  filterBackendRecordsForCurrentEmployee,
  format12Hour,
  extractBackendErrorMessage,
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

ChartJS.register(ArcElement, CategoryScale, LinearScale, BarElement, Tooltip, Legend);

/* Layout-only styles (no effect on data or API logic) */
const LAYOUT_CSS = `
.as-page { max-width: 1280px; margin: 0 auto; display: flex; flex-direction: column; gap: 18px; }
.as-card { background: #fff; border: 1px solid var(--border-light, #e2e8f0); border-radius: 16px; box-shadow: 0 2px 10px rgba(15, 23, 42, 0.04); }

.as-shift-chip { display: flex; align-items: center; gap: 8px; padding: 8px 14px; border-radius: 10px; font-size: 13px; font-weight: 700; }
.as-shift-dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; flex: none; }

.as-toolbar { padding: 12px 16px; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px; }
.as-toolbar-group { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.as-select { padding: 8px 12px; border-radius: 10px; border: 1px solid #cbd5e1; background: #fff; font-size: 13px; font-weight: 600; color: #0f172a; cursor: pointer; }
.as-select:focus-visible, .as-btn:focus-visible, .as-icon-btn:focus-visible, .as-chip:focus-visible, .as-toggle:focus-visible { outline: 2px solid #9d174d; outline-offset: 2px; }
.as-icon-btn { width: 36px; height: 36px; display: inline-flex; align-items: center; justify-content: center; border-radius: 10px; border: 1px solid #cbd5e1; background: #fff; color: #334155; cursor: pointer; transition: background 0.15s ease, border-color 0.15s ease; }
.as-icon-btn:hover { background: #fdf2f8; border-color: #f472b6; }
.as-btn { display: inline-flex; align-items: center; gap: 8px; padding: 9px 14px; border-radius: 10px; border: 1px solid #cbd5e1; background: #fff; color: #334155; font-size: 13px; font-weight: 700; cursor: pointer; transition: background 0.15s ease, border-color 0.15s ease; }
.as-btn:hover:not(:disabled) { background: #f8fafc; border-color: #94a3b8; }
.as-btn:disabled { opacity: 0.6; cursor: default; }
.as-btn-primary { background: linear-gradient(135deg, #be185d 0%, #9d174d 100%); border-color: transparent; color: #fff; }
.as-btn-primary:hover:not(:disabled) { background: linear-gradient(135deg, #9d174d 0%, #831843 100%); border-color: transparent; }
.as-spin { animation: asSpin 0.9s linear infinite; }
@keyframes asSpin { to { transform: rotate(360deg); } }

.as-error { padding: 12px 16px; border-radius: 12px; background: #fef2f2; border: 1px solid #fecaca; color: #b91c1c; display: flex; justify-content: space-between; align-items: center; gap: 12px; }

.as-hero { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.5fr); gap: 18px; }
.as-rate { padding: 20px; display: flex; flex-direction: column; gap: 14px; }
.as-rate-top { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
.as-h3 { font-size: 14px; font-weight: 700; margin: 0; color: #0f172a; font-family: 'Sora', sans-serif; }
.as-rating { font-size: 11px; font-weight: 700; padding: 3px 10px; border-radius: 999px; }
.as-ring { position: relative; height: 210px; display: flex; align-items: center; justify-content: center; }
.as-ring-center { position: absolute; inset: 0 0 34px 0; display: flex; flex-direction: column; align-items: center; justify-content: center; pointer-events: none; }
.as-ring-center strong { font-family: 'Sora', sans-serif; font-size: 28px; color: #0f172a; }
.as-ring-center span { font-size: 11px; color: var(--text-muted, #64748b); }
.as-bar-track { background: #e5e7eb; border-radius: 10px; height: 8px; overflow: hidden; }
.as-bar-fill { height: 100%; border-radius: 10px; transition: width 0.8s cubic-bezier(0.22, 1, 0.36, 1); }
.as-meta { display: flex; justify-content: space-between; align-items: center; gap: 10px; font-size: 13px; color: var(--text-muted, #64748b); }
.as-meta strong { color: #0f172a; }
.as-note { padding: 10px 12px; border-radius: 10px; font-size: 13px; margin: 0; }

.as-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; align-content: stretch; grid-auto-rows: 1fr; }
.as-kpi { display: flex; flex-direction: column; justify-content: center; min-width: 0; padding: 10px 12px; border: 1px solid var(--border-light, #e2e8f0); border-top-width: 3px; border-radius: 14px; background: #fff; }
.as-kpi-label { display: flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 600; color: var(--text-muted, #64748b); text-transform: uppercase; }
.as-kpi-value { font-family: 'Sora', sans-serif; font-size: 24px; font-weight: 700; margin-top: 4px; line-height: 1.15; }
.as-kpi-note { font-size: 11px; color: var(--text-muted, #64748b); margin-top: 2px; }

.as-split { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; align-items: stretch; }
.as-col { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.as-toggle { display: flex; align-items: center; justify-content: space-between; gap: 10px; width: 100%; padding: 14px 18px; background: #fff; border: 1px solid var(--border-light, #e2e8f0); border-radius: 14px; cursor: pointer; text-align: left; font-family: inherit; box-shadow: 0 2px 10px rgba(15, 23, 42, 0.04); transition: border-color 0.2s ease, background 0.2s ease, box-shadow 0.2s ease; }
.as-toggle:hover { border-color: #f472b6; }
.as-toggle.is-open { border-color: #9d174d; background: #fdf2f8; box-shadow: 0 4px 14px rgba(157, 23, 77, 0.12); }
.as-toggle-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.as-toggle-text strong { font-family: 'Sora', sans-serif; font-size: 14px; color: #0f172a; }
.as-toggle-text small { font-size: 12px; color: var(--text-muted, #64748b); }
.as-chev { display: inline-flex; color: #9d174d; transition: transform 0.3s ease; flex: none; }
.as-toggle.is-open .as-chev { transform: rotate(180deg); }

.as-panel { padding: 18px 20px; display: flex; flex-direction: column; flex: 1 1 auto; animation: asPanelIn 0.4s ease both; }
.as-panel-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 14px; }
.as-panel-chart { position: relative; flex: 1 1 auto; min-height: 340px; }
@keyframes asPanelIn { from { opacity: 0; transform: translateY(-10px); } to { opacity: 1; transform: translateY(0); } }

.as-cal-grid-anim { animation: asGridIn 0.35s ease both; }
.as-cal-grid-anim .calendar-day:not(.empty) { animation: asDayPop 0.4s cubic-bezier(0.34, 1.56, 0.64, 1) both; animation-delay: calc(var(--i, 0) * 14ms); }
.as-cal-grid-anim .calendar-day.calendar-day-today { animation: asDayPop 0.4s cubic-bezier(0.34, 1.56, 0.64, 1) both, asTodayPulse 2s ease-in-out 1s infinite; animation-delay: calc(var(--i, 0) * 14ms), 1s; }
.as-cal-grid-anim .calendar-day:not(.empty):hover { transform: translateY(-2px) scale(1.04); transition: transform 0.18s ease; }
@keyframes asGridIn { from { opacity: 0; } to { opacity: 1; } }
@keyframes asDayPop { from { opacity: 0; transform: scale(0.6) translateY(6px); } to { opacity: 1; transform: scale(1) translateY(0); } }
@keyframes asTodayPulse { 0%, 100% { box-shadow: 0 0 0 0 rgba(157, 23, 77, 0.4); } 50% { box-shadow: 0 0 0 6px rgba(157, 23, 77, 0); } }

.as-records { padding: 18px 20px; }
.as-records-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; margin-bottom: 14px; }
.as-chips { display: flex; gap: 8px; flex-wrap: wrap; }
.as-chip { padding: 6px 12px; border-radius: 999px; border: 1px solid #cbd5e1; background: #fff; color: #475569; font-size: 12px; font-weight: 600; cursor: pointer; transition: all 0.15s ease; }
.as-chip:hover { border-color: #f472b6; }
.as-chip.is-active { background: #9d174d; border-color: #9d174d; color: #fff; }
.as-table-wrap { overflow-x: auto; border: 1px solid var(--border-light, #e2e8f0); border-radius: 12px; max-height: 420px; overflow-y: auto; }
.as-table { width: 100%; border-collapse: collapse; font-size: 13px; min-width: 520px; }
.as-table th { position: sticky; top: 0; background: #f8fafc; text-align: left; padding: 10px 14px; font-size: 11px; font-weight: 700; color: #64748b; text-transform: uppercase; border-bottom: 1px solid #e2e8f0; }
.as-table td { padding: 10px 14px; border-bottom: 1px solid #f1f5f9; color: #0f172a; }
.as-table tr:last-child td { border-bottom: none; }
.as-table tr.is-today td { background: #fdf2f8; }
.as-status { display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; }
.as-empty-rows { padding: 28px; text-align: center; color: #94a3b8; font-size: 13px; }

.as-toggles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.as-toggle { min-height: 76px; }
.as-toggle-ico { width: 38px; height: 38px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; flex: none; background: #fdf2f8; color: #9d174d; }
.as-toggle.is-open .as-toggle-ico { background: #9d174d; color: #fff; }
.as-toggle-main { display: flex; align-items: center; gap: 12px; min-width: 0; }
.as-panels { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; align-items: stretch; }
.as-panels > .as-span-all { grid-column: 1 / -1; }

@media (max-width: 1000px) {
  .as-hero { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 700px) {
  .as-split { grid-template-columns: minmax(0, 1fr); }
  .as-toggles { grid-template-columns: minmax(0, 1fr); }
  .as-panels { grid-template-columns: minmax(0, 1fr); }
  .as-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (prefers-reduced-motion: reduce) {
  .as-panel, .as-cal-grid-anim, .as-cal-grid-anim .calendar-day, .as-spin { animation: none !important; }
  .as-bar-fill { transition: none; }
}
`;

const STATUS_STYLES = {
  PRESENT: { bg: '#d1fae5', color: '#065f46', label: 'Present' },
  HALF_DAY: { bg: '#fef3c7', color: '#92400e', label: 'Half Day' },
  LEAVE: { bg: '#dbeafe', color: '#1e40af', label: 'Leave' },
  ABSENT: { bg: '#fee2e2', color: '#991b1b', label: 'Absent' },
  WEEKEND: { bg: '#e2e8f0', color: '#475569', label: 'Weekend' },
  HOLIDAY: { bg: '#ede9fe', color: '#5b21b6', label: 'Holiday' },
  PENDING: { bg: '#f1f5f9', color: '#64748b', label: 'Pending' }
};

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

const AttendanceSummary = ({ user }) => {
  const navigate = useNavigate();
  const canViewReport = useMemo(() => canOpenAttendanceReport(user), [user]);
  const [summary, setSummary] = useState(null);
  const [rawSummaryData, setRawSummaryData] = useState(null);
  const [dashRawRecords, setDashRawRecords] = useState([]);
  const [myRawRecords, setMyRawRecords] = useState([]);
  const [assignedShift, setAssignedShift] = useState(null);
  const [shiftLoaded, setShiftLoaded] = useState(false);
  const [activePolicy, setActivePolicy] = useState(null);
  const [holidays, setHolidays] = useState([]);
  const [myLeaves, setMyLeaves] = useState([]);
  const [joiningDate, setJoiningDate] = useState(() => {
    const raw = user?.joiningDate || user?.joinDate || localStorage.getItem('employee_joining_date') || '';
    return raw ? String(raw).split('T')[0] : null;
  });
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [year, setYear] = useState(new Date().getFullYear());
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState('');
  const [monthlyRecords, setMonthlyRecords] = useState([]);
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [recordsOpen, setRecordsOpen] = useState(false);
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [recordsPage, setRecordsPage] = useState(1);
  const reqSeqRef = useRef(0);
  const breakdownPanelRef = useRef(null);
  const calendarPanelRef = useRef(null);
  const recordsPanelRef = useRef(null);
  const panelToScrollRef = useRef(null);

  useEffect(() => {
    const panel = panelToScrollRef.current?.current;
    panelToScrollRef.current = null;
    if (!panel || typeof panel.scrollIntoView !== 'function') return;

    const reduceMotion =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
        : false;
    panel.scrollIntoView({
      behavior: reduceMotion ? 'instant' : 'smooth',
      block: 'start',
      inline: 'nearest'
    });
  }, [breakdownOpen, calendarOpen, recordsOpen]);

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

  const fetchSummaryAndCalendar = useCallback(async () => {
    const seq = ++reqSeqRef.current;
    setLoading(true);
    setApiError('');

    try {
      const [sumRes, myRes, dashRes, myShiftRes, polRes, holidayRes, leaveRes, profileRes] = await Promise.allSettled([
        axios.get(API_ENDPOINTS.GET_SUMMARY, { params: { month, year }, ...getAuthConfig() }),
        axios.get(API_ENDPOINTS.GET_MY_ATTENDANCE, getAuthConfig()),
        axios.get(API_ENDPOINTS.GET_DASHBOARD, { params: { month, year }, ...getAuthConfig() }),
        axios.get(API_ENDPOINTS.GET_MY_SHIFT, getAuthConfig()),
        axios.get(API_ENDPOINTS.GET_ACTIVE_POLICY, getAuthConfig()),
        axios.get(API_ENDPOINTS.GET_ALL_HOLIDAYS, getAuthConfig()),
        axios.get(API_ENDPOINTS.GET_MY_LEAVES, getAuthConfig()),
        axios.get(API_ENDPOINTS.GET_CURRENT, getAuthConfig())
      ]);

      if (seq !== reqSeqRef.current) return;

      if (profileRes.status === 'fulfilled' && profileRes.value?.data) {
        const empData = profileRes.value.data?.response || profileRes.value.data?.data || profileRes.value.data;
        const doj = empData?.joiningDate || empData?.joinDate;
        if (doj) {
          const cleanDoj = normalizeDate(doj);
          setJoiningDate(cleanDoj);
          try { localStorage.setItem('employee_joining_date', cleanDoj); } catch {}
        }
      }

      if (polRes.status === 'fulfilled' && polRes.value?.data) {
        const pData = polRes.value.data?.response || polRes.value.data?.data || polRes.value.data;
        const validPol = pData && typeof pData === 'object' && !Array.isArray(pData) && (pData.weeklyOffPolicy || pData.weeklyOffs || pData.id || pData.shiftStart);
        setActivePolicy(validPol ? pData : null);
      }
      if (holidayRes.status === 'fulfilled' && holidayRes.value?.data) {
        const hRaw = holidayRes.value.data?.response || holidayRes.value.data?.data || holidayRes.value.data;
        setHolidays(Array.isArray(hRaw) ? hRaw : []);
      }
      if (leaveRes.status === 'fulfilled' && leaveRes.value?.data) {
        const lRaw = leaveRes.value.data?.response || leaveRes.value.data?.data || leaveRes.value.data;
        setMyLeaves(Array.isArray(lRaw) ? lRaw : []);
      }

      if (myShiftRes.status === 'fulfilled') {
        const myShift = myShiftRes.value.data?.response || myShiftRes.value.data?.data || myShiftRes.value.data;
        if (myShift && myShift.code && myShift.startTime && myShift.endTime && myShift.isActive !== false) {
          setAssignedShift({
            ...myShift,
            startTime: String(myShift.startTime).substring(0, 5),
            endTime: String(myShift.endTime).substring(0, 5)
          });
        } else {
          setAssignedShift(null);
        }
      } else {
        setAssignedShift(null);
      }
      setShiftLoaded(true);

      if (sumRes.status === 'fulfilled') {
        const summaryData = sumRes.value.data?.response || sumRes.value.data?.data || sumRes.value.data;
        if (!summaryData || typeof summaryData !== 'object') {
          setSummary(null);
          setRawSummaryData(null);
        } else {
          setRawSummaryData(summaryData);
          const presentDays = Number(summaryData.presentDays || 0);
          const absentDays = Number(summaryData.absentDays || 0);
          const leaveDays = Number(summaryData.leaveDays || 0);
          const halfDays = Number(summaryData.halfDays || 0);
          const totalWorkingHours = Number(summaryData.totalWorkingHours || 0);
          const totalWorkingDays = presentDays + absentDays + leaveDays + halfDays;

          setSummary({
            presentDays,
            absentDays,
            leaveDays,
            halfDays,
            totalWorkingHours,
            totalWorkingDays
          });
        }
      } else {
        const message = extractBackendErrorMessage(sumRes.reason, 'Failed to fetch attendance summary');
        setApiError(message);
        toast.error('Error', message);
        setSummary(null);
        setRawSummaryData(null);
      }

      const monthStr = String(month).padStart(2, '0');
      const yearStr = String(year);
      const map = {};

      const mergeRecords = (items, isMy) => {
        (items || []).forEach(r => {
          const normDate = normalizeDate(r.date || r.attendanceDate || r.punchDate || r.checkInDate);
          if (!normDate) return;
          const [ry, rm] = normDate.split('-');
          if (ry !== yearStr || rm !== monthStr) return;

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
            workingHours: r.workingHours !== undefined ? Number(r.workingHours) : (r.hours !== undefined ? Number(r.hours) : (existing.workingHours ?? 0))
          };
        });
      };

      const dashFiltered = dashRes.status === 'fulfilled'
        ? filterBackendRecordsForCurrentEmployee(parseAttendanceRecords(dashRes.value.data).filter(r => r && r.isDeleted !== true), user)
        : [];
      const myFiltered = myRes.status === 'fulfilled'
        ? filterBackendRecordsForCurrentEmployee(parseAttendanceRecords(myRes.value.data).filter(r => r && r.isDeleted !== true), user)
        : [];

      setDashRawRecords(dashFiltered);
      setMyRawRecords(myFiltered);

      mergeRecords(dashFiltered, false);
      mergeRecords(myFiltered, true);

      setMonthlyRecords(Object.values(map));
    } catch (error) {
      if (seq !== reqSeqRef.current) return;
      const message = extractBackendErrorMessage(error, 'Failed to fetch attendance summary');
      setApiError(message);
      toast.error('Error', message);
      setSummary(null);
      setRawSummaryData(null);
      setDashRawRecords([]);
      setMyRawRecords([]);
      setMonthlyRecords([]);
    } finally {
      if (seq === reqSeqRef.current) {
        setLoading(false);
      }
    }
  }, [month, year, user]);

  useEffect(() => {
    fetchSummaryAndCalendar();

    const handleSync = () => {
      fetchSummaryAndCalendar();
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
  }, [fetchSummaryAndCalendar]);

  // Sync current month with selected month/year
  useEffect(() => {
    setCurrentMonth(new Date(year, month - 1, 1));
  }, [month, year]);

  const rosterMap = useMemo(() => {
    void monthlyRecords;
    void assignedShift;
    return getRosterAssignments();
  }, [monthlyRecords, assignedShift]);
  const shiftSystemSettings = useMemo(() => {
    void monthlyRecords;
    return getShiftSystemSettings();
  }, [monthlyRecords]);
  const { approvedMap: approvedLeaveMap } = useMemo(() => indexLeavesByDate(myLeaves), [myLeaves]);

  const workingStats = useMemo(() => computeWorkingDaysStats({
    dashboardRecords: dashRawRecords,
    myRecords: myRawRecords,
    summaryData: rawSummaryData,
    month,
    year,
    todayYMD: getTodayStr(),
    joiningDate,
    activePolicy,
    holidays,
    rosterMap,
    employee: user,
    shiftSystemSettings,
    activeShift: assignedShift
  }), [dashRawRecords, myRawRecords, rawSummaryData, month, year, joiningDate, activePolicy, holidays, rosterMap, user, shiftSystemSettings, assignedShift]);

  const attendanceRate = workingStats.elapsedWorkingDays > 0
    ? workingStats.attendancePercentage
    : '0.0';

  const summaryStatusChartData = useMemo(() => ({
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

  const summaryBreakdownChartData = useMemo(() => ({
    labels: ['Scheduled', 'Elapsed', 'Present', 'Leave', 'Absent', 'Off/Holiday'],
    datasets: [
      {
        label: 'Days',
        data: [
          workingStats.scheduledWorkingDays ?? summary?.totalWorkingDays ?? 0,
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
  }), [workingStats, summary]);

  const getRatingColor = () => {
    const rate = parseFloat(attendanceRate);
    if (rate >= 90) return { color: '#10b981', text: 'Excellent', bg: '#d1fae5' };
    if (rate >= 75) return { color: '#f59e0b', text: 'Good', bg: '#fed7aa' };
    if (rate >= 60) return { color: '#f59e0b', text: 'Average', bg: '#ffedd5' };
    return { color: '#ef4444', text: 'Needs Improvement', bg: '#fee2e2' };
  };

  const rating = getRatingColor();
  const currentYear = new Date().getFullYear();
  const years = useMemo(() => {
    const base = Array.from({ length: 5 }, (_, i) => currentYear - 2 + i);
    if (!base.includes(year)) base.push(year);
    return base.sort((a, b) => a - b);
  }, [currentYear, year]);

  const formatHours = (hours) => {
    const num = Number(hours);
    if (!Number.isFinite(num)) return '0.0';
    return num.toFixed(1);
  };

  const formatClock = (t) => {
    if (!t) return '--:--';
    try {
      const raw = String(t);
      const timePart = raw.includes('T') ? raw.split('T')[1] : raw;
      const [h, m] = timePart.split('.')[0].split(':');
      const d = new Date();
      d.setHours(parseInt(h, 10), parseInt(m, 10));
      return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    } catch {
      return String(t);
    }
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
          className={`calendar-day ${effectiveStatusClass} ${isToday ? 'calendar-day-today' : ''} ${isFuture && !effectiveStatusClass ? 'calendar-day-future' : ''}`}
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
    const newDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + increment, 1);
    setCurrentMonth(newDate);
    setMonth(newDate.getMonth() + 1);
    setYear(newDate.getFullYear());
  };

  const goToThisMonth = () => {
    const now = new Date();
    setMonth(now.getMonth() + 1);
    setYear(now.getFullYear());
  };

  const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const weekDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const isThisMonth = month === new Date().getMonth() + 1 && year === new Date().getFullYear();

  // Daily records (table + CSV), derived from the already-fetched monthly data
  const dailyRows = useMemo(() => {
    const todayStr = getTodayStr();
    return [...monthlyRecords]
      .map((r) => ({
        date: normalizeDate(r.date),
        status: normalizeStatus(r.status, r.checkIn, r.isApproved || r.onSite),
        checkIn: r.checkIn,
        checkOut: r.checkOut,
        hours: Number(r.workingHours || 0),
        leaveType: r.leaveType || ''
      }))
      .filter((r) => r.date && (r.date <= todayStr || ['LEAVE', 'HOLIDAY', 'WEEKEND'].includes(r.status)))
      .sort((a, b) => (a.date < b.date ? 1 : -1));
  }, [monthlyRecords]);

  const filterChips = [
    { key: 'ALL', label: 'All' },
    { key: 'PRESENT', label: 'Present' },
    { key: 'HALF_DAY', label: 'Half Day' },
    { key: 'LEAVE', label: 'Leave' },
    { key: 'ABSENT', label: 'Absent' },
    { key: 'OFF', label: 'Weekend / Holiday' }
  ];

  const filteredRows = useMemo(() => {
    if (statusFilter === 'ALL') return dailyRows;
    if (statusFilter === 'OFF') return dailyRows.filter((r) => r.status === 'WEEKEND' || r.status === 'HOLIDAY');
    return dailyRows.filter((r) => r.status === statusFilter);
  }, [dailyRows, statusFilter]);

  const exportCsv = () => {
    if (dailyRows.length === 0) {
      toast.error('Nothing to export', 'No attendance records for the selected month.');
      return;
    }
    const header = ['Date', 'Day', 'Status', 'Leave Type', 'Check In', 'Check Out', 'Hours'];
    const lines = filteredRows.map((r) => {
      const d = new Date(`${r.date}T00:00:00`);
      return [
        r.date,
        d.toLocaleDateString('en-US', { weekday: 'short' }),
        (STATUS_STYLES[r.status] || STATUS_STYLES.PENDING).label,
        r.leaveType,
        r.checkIn ? formatClock(r.checkIn) : '',
        r.checkOut ? formatClock(r.checkOut) : '',
        r.hours.toFixed(1)
      ].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',');
    });
    const csv = [header.join(','), ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `attendance-${year}-${String(month).padStart(2, '0')}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success('Exported', `${filteredRows.length} record${filteredRows.length === 1 ? '' : 's'} saved as CSV.`);
  };

  const kpis = summary ? [
    {
      icon: <FaCalendarAlt size={11} />,
      label: 'Working Days',
      color: '#9d174d',
      value: workingStats.scheduledWorkingDays != null ? workingStats.scheduledWorkingDays : (summary.totalWorkingDays || 0),
      note: workingStats.elapsedWorkingDays != null ? `Elapsed: ${workingStats.elapsedWorkingDays} days` : 'Summary total'
    },
    {
      icon: <FaCheckCircle size={11} />,
      label: 'Present Days',
      color: '#15803d',
      value: workingStats.presentDays,
      note: (() => {
        const csCount = (monthlyRecords || []).filter(
          (r) => r && r.onSite && String(r.status || '').toUpperCase() === 'PRESENT'
        ).length;
        const base = `${workingStats.elapsedWorkingDays > 0 ? `${attendanceRate}% elapsed` : 'N/A'} · ${formatHours(workingStats.totalWorkingHours)}h`;
        return csCount > 0 ? `Incl. ${csCount} client site · ${base}` : base;
      })()
    },
    {
      icon: <FaTimesCircle size={11} />,
      label: 'Absent Days',
      color: '#dc2626',
      value: workingStats.absentDays,
      note: 'Excludes half days, future & off days'
    },
    {
      icon: <FaClock size={11} />,
      label: 'Half Days',
      color: '#d97706',
      value: workingStats.halfDays,
      note: 'Partial attendance (not absent)'
    },
    { icon: <FaUmbrellaBeach size={11} />, label: 'Leave Days', color: '#1d4ed8', value: workingStats.leaveDays, note: 'Approved leaves' },
    { icon: <FaCalendarCheck size={11} />, label: 'Weekly Offs', color: '#475569', value: workingStats.weeklyOffsCount ?? 0, note: 'Policy / Roster schedule' },
    { icon: <FaCalendarAlt size={11} />, label: 'Holidays', color: '#6d28d9', value: workingStats.holidaysCount ?? 0, note: 'Company holidays' },
    {
      icon: <FaExclamationTriangle size={11} />,
      label: 'Late Arrivals',
      color: '#be123c',
      value: workingStats.lateArrivalsCount ?? 0,
      note: `Total ${formatHours(workingStats.totalWorkingHours)}h · OT +${formatHours(workingStats.totalOvertimeHours)}h`
    }
  ] : [];

  const legendItems = [
    ['present-color', 'Present'],
    ['absent-color', 'Absent'],
    ['leave-color', 'Leave'],
    ['weekend-color', 'Weekend'],
    ['halfday-color', 'Half Day'],
    ['today-color', 'Today'],
    ['holiday-color', 'Holiday'],
    ['future-color', 'Future Date']
  ];

  const distTotal = workingStats.presentDays + workingStats.halfDays + workingStats.leaveDays + workingStats.absentDays;

  return (
    <>
      <ToastContainer />
      <style>{ATTENDANCE_CALENDAR_SCOPED_CSS}</style>
      <style>{LAYOUT_CSS}</style>
      <div className="attendance-root as-page">
        {/* Toolbar: month navigation + actions */}
        <div className="as-card as-toolbar">
          <div className="as-toolbar-group">
            <button type="button" className="as-icon-btn" onClick={() => changeMonth(-1)} title="Previous month" aria-label="Previous month">
              <FaChevronLeft size={12} />
            </button>
            <select
              value={month}
              onChange={(e) => setMonth(parseInt(e.target.value))}
              className="as-select"
              aria-label="Month"
            >
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  {new Date(2000, i, 1).toLocaleString('default', { month: 'long' })}
                </option>
              ))}
            </select>
            <select
              value={year}
              onChange={(e) => setYear(parseInt(e.target.value))}
              className="as-select"
              aria-label="Year"
            >
              {years.map(y => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
            <button type="button" className="as-icon-btn" onClick={() => changeMonth(1)} title="Next month" aria-label="Next month">
              <FaChevronRight size={12} />
            </button>
            {!isThisMonth && (
              <button type="button" className="as-btn" onClick={goToThisMonth}>
                This month
              </button>
            )}
          </div>

          <div className="as-toolbar-group">
            {(assignedShift || shiftLoaded) && (
              <span
                className="as-shift-chip"
                style={{
                  background: assignedShift ? '#eff6ff' : '#f8fafc',
                  color: assignedShift ? '#1d4ed8' : '#64748b',
                  border: `1px solid ${assignedShift ? '#bfdbfe' : '#e2e8f0'}`
                }}
              >
                <span className="as-shift-dot" style={{ background: assignedShift ? '#2563eb' : '#94a3b8' }} />
                Shift:{' '}
                {assignedShift
                  ? `${assignedShift.name} (${format12Hour(assignedShift.startTime)} – ${format12Hour(assignedShift.endTime)})`
                  : 'Not Assigned'}
              </span>
            )}
            {canViewReport && (
              <button type="button" className="as-btn" onClick={() => navigate('/attendance-report')}>
                <FaChartBar size={12} />
                Attendance Report
              </button>
            )}
            <button type="button" className="as-btn" onClick={exportCsv} disabled={loading || dailyRows.length === 0}>
              <FaDownload size={12} />
              Export CSV
            </button>
            <button type="button" className="as-btn as-btn-primary" onClick={fetchSummaryAndCalendar} disabled={loading}>
              <FaSyncAlt size={12} className={loading ? 'as-spin' : ''} />
              {loading ? 'Loading...' : 'Refresh'}
            </button>
          </div>
        </div>

        {apiError && (
          <div className="as-error">
            <span style={{ fontSize: '13px', fontWeight: '500' }}>{apiError}</span>
            <button type="button" onClick={fetchSummaryAndCalendar} style={{ padding: '6px 14px', borderRadius: '8px', border: '1px solid #fca5a5', background: '#fff', color: '#b91c1c', fontSize: '12px', fontWeight: '600', cursor: 'pointer' }}>
              Retry
            </button>
          </div>
        )}

        {loading && !summary ? (
          <div className="as-hero">
            <div className="attendance-skeleton" style={{ height: '320px' }} />
            <div className="as-kpis">
              {[1, 2, 3, 4, 5, 6, 7, 8].map((idx) => (
                <div key={idx} className="attendance-skeleton" style={{ height: '104px' }} />
              ))}
            </div>
          </div>
        ) : summary ? (
          <>
            {/* Hero: attendance rate + KPI tiles */}
            <div className="as-hero">
              <div className="as-card as-rate">
                <div className="as-rate-top">
                  <h3 className="as-h3">Attendance rate — {monthNames[currentMonth.getMonth()]}</h3>
                  <span className="as-rating" style={{ background: rating.bg, color: rating.color }}>{rating.text}</span>
                </div>

                <div className="as-ring">
                  {distTotal > 0 ? (
                    <>
                      <Doughnut
                        data={summaryStatusChartData}
                        options={{
                          responsive: true,
                          maintainAspectRatio: false,
                          cutout: '68%',
                          plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 11 } } } }
                        }}
                      />
                      <div className="as-ring-center">
                        <strong>{attendanceRate}%</strong>
                        <span>of elapsed days</span>
                      </div>
                    </>
                  ) : (
                    <span style={{ fontSize: '12px', color: '#64748b' }}>No elapsed attendance data yet</span>
                  )}
                </div>

                <div className="as-bar-track" aria-hidden="true">
                  <div className="as-bar-fill" style={{ width: `${Math.min(100, Number(attendanceRate) || 0)}%`, background: rating.color }} />
                </div>

                {workingStats.presentDays > 0 && (
                  <>
                    <div className="as-meta">
                      <span>Average hours / elapsed working day</span>
                      <strong>
                        {workingStats.elapsedWorkingDays > 0
                          ? (workingStats.totalWorkingHours / workingStats.elapsedWorkingDays).toFixed(1)
                          : '0.0'} hours
                      </strong>
                    </div>
                    <div className="as-meta">
                      <span>Total working hours</span>
                      <strong>{formatHours(workingStats.totalWorkingHours)}</strong>
                    </div>
                  </>
                )}

                {summary.absentDays > 0 && (
                  <p className="as-note" style={{ background: '#fef2f2', color: '#dc2626' }}>
                    ⚠️ You were absent for {summary.absentDays} day{summary.absentDays > 1 ? 's' : ''} this month.
                    {summary.absentDays > 3 && ' Consider improving your attendance.'}
                  </p>
                )}

                {summary.leaveDays > 0 && (
                  <p className="as-note" style={{ background: '#f3e8ff', color: '#7c3aed' }}>
                    📅 You took {summary.leaveDays} day{summary.leaveDays > 1 ? 's' : ''} of leave this month.
                  </p>
                )}
              </div>

              <div className="as-kpis">
                {kpis.map((k) => (
                  <div key={k.label} className="as-kpi" style={{ borderTopColor: k.color }}>
                    <div className="as-kpi-label">{k.icon}{k.label}</div>
                    <div className="as-kpi-value" style={{ color: k.color }}>{k.value}</div>
                    <div className="as-kpi-note">{k.note}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Three boxes in one place: click a box to open its panel below */}
            <div className="as-toggles">
              <button
                type="button"
                className={`as-toggle ${breakdownOpen ? 'is-open' : ''}`}
                onClick={() => {
                  panelToScrollRef.current = breakdownOpen ? null : breakdownPanelRef;
                  setBreakdownOpen(!breakdownOpen);
                }}
                aria-expanded={breakdownOpen}
              >
                <span className="as-toggle-main">
                  <span className="as-toggle-ico"><FaChartPie size={16} /></span>
                  <span className="as-toggle-text">
                    <strong>Working Days Comparison</strong>
                    <small>Scheduled {workingStats.scheduledWorkingDays ?? summary.totalWorkingDays ?? 0} • Present {workingStats.presentDays}</small>
                  </span>
                </span>
                <span className="as-chev"><FaChevronDown size={13} /></span>
              </button>

              <button
                type="button"
                className={`as-toggle ${calendarOpen ? 'is-open' : ''}`}
                onClick={() => {
                  panelToScrollRef.current = calendarOpen ? null : calendarPanelRef;
                  setCalendarOpen(!calendarOpen);
                }}
                aria-expanded={calendarOpen}
              >
                <span className="as-toggle-main">
                  <span className="as-toggle-ico"><FaCalendarAlt size={16} /></span>
                  <span className="as-toggle-text">
                    <strong>Attendance Calendar</strong>
                    <small>{monthNames[currentMonth.getMonth()]} {currentMonth.getFullYear()}</small>
                  </span>
                </span>
                <span className="as-chev"><FaChevronDown size={13} /></span>
              </button>

              <button
                type="button"
                className={`as-toggle ${recordsOpen ? 'is-open' : ''}`}
                onClick={() => {
                  panelToScrollRef.current = recordsOpen ? null : recordsPanelRef;
                  setRecordsOpen(!recordsOpen);
                }}
                aria-expanded={recordsOpen}
              >
                <span className="as-toggle-main">
                  <span className="as-toggle-ico"><FaClock size={16} /></span>
                  <span className="as-toggle-text">
                    <strong>Daily Records</strong>
                    <small>{dailyRows.length} record{dailyRows.length === 1 ? '' : 's'} this month</small>
                  </span>
                </span>
                <span className="as-chev"><FaChevronDown size={13} /></span>
              </button>
            </div>

            {/* Panels open below the boxes. Chart + calendar share a row when both are open. */}
            {(breakdownOpen || calendarOpen || recordsOpen) && (
              <div className="as-panels">
                {breakdownOpen && (
                  <div ref={breakdownPanelRef} className={`as-card as-panel ${calendarOpen ? '' : 'as-span-all'}`}>
                    <div className="as-panel-head">
                      <h3 className="as-h3">Working days comparison — {monthNames[currentMonth.getMonth()]}</h3>
                    </div>
                    <div className="as-panel-chart">
                      <Bar
                        key={`bar-${year}-${month}`}
                        data={summaryBreakdownChartData}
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

                {calendarOpen && (
                  <div ref={calendarPanelRef} className={`as-card as-panel attendance-table-card ${breakdownOpen ? '' : 'as-span-all'}`}>
                    <div className="as-panel-head">
                      <h3 className="as-h3">Attendance calendar — {monthNames[currentMonth.getMonth()]} {currentMonth.getFullYear()}</h3>
                    </div>

                    <div className="att-cal-card" style={{ padding: 0, border: 'none', boxShadow: 'none' }}>
                    <div className="calendar-grid as-cal-grid-anim" key={`cal-${year}-${month}`}>
                      {weekDays.map(day => (
                        <div key={day} className="calendar-weekday" style={{ fontSize: '13px', padding: '8px' }}>{day}</div>
                      ))}
                      {renderCalendar()}
                    </div>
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

                {recordsOpen && (() => {
                  const REC_PAGE_SIZE = 5;
                  const totalRecPages = Math.max(1, Math.ceil(filteredRows.length / REC_PAGE_SIZE));
                  const safeRecPage = Math.min(recordsPage, totalRecPages);
                  const pagedRows = filteredRows.slice((safeRecPage - 1) * REC_PAGE_SIZE, safeRecPage * REC_PAGE_SIZE);

                  return (
                    <div ref={recordsPanelRef} className="as-card as-panel as-span-all">
                      <div className="as-records-head">
                        <h3 className="as-h3">Daily records — {monthNames[currentMonth.getMonth()]} {currentMonth.getFullYear()}</h3>
                        <div className="as-chips" role="tablist" aria-label="Filter by status">
                          {filterChips.map((chip) => (
                            <button
                              key={chip.key}
                              type="button"
                              className={`as-chip ${statusFilter === chip.key ? 'is-active' : ''}`}
                              onClick={() => { setStatusFilter(chip.key); setRecordsPage(1); }}
                            >
                              {chip.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {filteredRows.length === 0 ? (
                        <div className="as-empty-rows">No records match this filter for the selected month.</div>
                      ) : (
                        <>
                          <div className="as-table-wrap">
                            <table className="as-table">
                              <thead>
                                <tr>
                                  <th>Date</th>
                                  <th>Status</th>
                                  <th>Check in</th>
                                  <th>Check out</th>
                                  <th>Hours</th>
                                </tr>
                              </thead>
                              <tbody>
                                {pagedRows.map((r) => {
                                  const st = STATUS_STYLES[r.status] || STATUS_STYLES.PENDING;
                                  const d = new Date(`${r.date}T00:00:00`);
                                  return (
                                    <tr key={r.date} className={r.date === getTodayStr() ? 'is-today' : ''}>
                                      <td>
                                        <strong>{d.toLocaleDateString('en-US', { day: '2-digit', month: 'short' })}</strong>
                                        <span style={{ color: '#94a3b8', marginLeft: '8px' }}>{d.toLocaleDateString('en-US', { weekday: 'short' })}</span>
                                      </td>
                                      <td>
                                        <span className="as-status" style={{ background: st.bg, color: st.color }}>
                                          {st.label}{r.status === 'LEAVE' && r.leaveType ? ` (${r.leaveType})` : ''}
                                        </span>
                                      </td>
                                      <td>{r.checkIn ? formatClock(r.checkIn) : '--:--'}</td>
                                      <td>{r.checkOut ? formatClock(r.checkOut) : '--:--'}</td>
                                      <td>{r.hours > 0 ? `${r.hours.toFixed(1)}h` : '--'}</td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                          {filteredRows.length > REC_PAGE_SIZE && (
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '10px', fontSize: '12px', color: '#64748b' }}>
                              <span>Showing {(safeRecPage - 1) * REC_PAGE_SIZE + 1}–{Math.min(safeRecPage * REC_PAGE_SIZE, filteredRows.length)} of {filteredRows.length} · Page {safeRecPage} of {totalRecPages}</span>
                              <div style={{ display: 'flex', gap: '6px' }}>
                                <button type="button" disabled={safeRecPage <= 1} onClick={() => setRecordsPage(p => Math.max(1, p - 1))} className="as-btn" style={{ padding: '4px 10px', fontSize: '12px' }}>Previous</button>
                                <button type="button" disabled={safeRecPage >= totalRecPages} onClick={() => setRecordsPage(p => Math.min(totalRecPages, p + 1))} className="as-btn" style={{ padding: '4px 10px', fontSize: '12px' }}>Next</button>
                              </div>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}
          </>
        ) : (
          <div className="attendance-empty">
            <div className="empty-icon">
              <FaChartPie />
            </div>
            <p>No data available for selected period</p>
            <small>Try selecting a different month or year</small>
          </div>
        )}
      </div>
    </>
  );
};

export default AttendanceSummary;