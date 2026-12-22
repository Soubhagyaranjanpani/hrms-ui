import React, { useState, useEffect, useCallback, useMemo } from 'react';
import axios from 'axios';
import {
  FaBuilding,
  FaCalendarAlt,
  FaCheck,
  FaCheckCircle,
  FaClock,
  FaDownload,
  FaExclamationCircle,
  FaFilter,
  FaRedo,
  FaSearch,
  FaShieldAlt,
  FaSitemap,
  FaSyncAlt,
  FaTimesCircle,
  FaUmbrellaBeach,
  FaUsers
} from 'react-icons/fa';
import { API_ENDPOINTS, STORAGE_KEYS } from '../config/api.config';
import { toast, ToastContainer } from '../components/Toast';
import LoadingSpinner from '../components/LoadingSpinner';
import {
  extractBackendErrorMessage,
  format12Hour,
  formatBackendStatusLabel,
  getTodayDateYMD,
  getRosterAssignments,
  getShiftSystemSettings
} from '../utils/rosterUtils';
import { isDateWeeklyOffForEmployee } from '../utils/calendarPolicyUtils';

const PAGE_CSS = `
.ar-page { max-width: 1320px; margin: 0 auto; display: flex; flex-direction: column; gap: 18px; font-family: 'DM Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }
.ar-card { background: #fff; border: 1px solid var(--border-light, #e2e8f0); border-radius: 16px; box-shadow: 0 2px 10px rgba(15, 23, 42, 0.04); }

.ar-header { padding: 20px 24px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 14px; }
.ar-title-wrap { display: flex; flex-direction: column; gap: 4px; }
.ar-title { margin: 0; font-family: 'Sora', sans-serif; font-size: 22px; font-weight: 700; color: #0f172a; display: flex; align-items: center; gap: 10px; }
.ar-sub { margin: 0; font-size: 13px; color: #64748b; }
.ar-header-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }

.ar-btn { display: inline-flex; align-items: center; gap: 8px; padding: 9px 15px; border-radius: 10px; border: 1px solid #cbd5e1; background: #fff; color: #334155; font-size: 13px; font-weight: 700; cursor: pointer; transition: all 0.15s ease; }
.ar-btn:hover:not(:disabled) { background: #f8fafc; border-color: #94a3b8; }
.ar-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.ar-btn-primary { background: linear-gradient(135deg, #6366f1 0%, #4f46e5 100%); border-color: transparent; color: #fff; }
.ar-btn-primary:hover:not(:disabled) { background: linear-gradient(135deg, #5b5ee8 0%, #4338ca 100%); border-color: transparent; }
.ar-spin { animation: arSpin 0.9s linear infinite; }
@keyframes arSpin { to { transform: rotate(360deg); } }

/* Step-wise filter layout */
.ar-wizard { padding: 20px 22px; display: flex; flex-direction: column; gap: 18px; }
.ar-stepper { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.ar-step-pill { display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-radius: 12px; border: 1px solid #e2e8f0; background: #f8fafc; color: #64748b; }
.ar-step-pill.is-active { border-color: #6366f1; background: #eef2ff; color: #312e81; }
.ar-step-pill.is-done { border-color: #10b981; background: #ecfdf5; color: #065f46; }
.ar-step-num { width: 24px; height: 24px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 700; background: #e2e8f0; color: #475569; flex: none; }
.ar-step-pill.is-active .ar-step-num { background: #4f46e5; color: #fff; }
.ar-step-pill.is-done .ar-step-num { background: #10b981; color: #fff; }
.ar-step-meta { display: flex; flex-direction: column; min-width: 0; }
.ar-step-meta strong { font-size: 12px; font-weight: 700; }
.ar-step-meta span { font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.ar-step-box { padding: 16px 18px; border-radius: 14px; border: 1px solid #e2e8f0; background: #fff; display: flex; flex-direction: column; gap: 12px; transition: opacity 0.2s ease, border-color 0.2s ease; }
.ar-step-box.is-current { border-color: #a5b4fc; box-shadow: 0 2px 12px rgba(79, 70, 229, 0.06); }
.ar-step-box.is-locked { opacity: 0.55; background: #f8fafc; }
.ar-step-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; }
.ar-step-title { font-size: 13px; font-weight: 700; color: #0f172a; display: flex; align-items: center; gap: 8px; }
.ar-step-tag { font-size: 11px; font-weight: 700; padding: 2px 9px; border-radius: 999px; background: #eef2ff; color: #4338ca; }
.ar-step-tag.is-required { background: #fef3c7; color: #92400e; }
.ar-step-tag.is-done { background: #d1fae5; color: #065f46; }
.ar-step-tag.is-locked { background: #e2e8f0; color: #64748b; }

.ar-branch-buttons { display: flex; flex-wrap: wrap; gap: 8px; }
.ar-branch-btn { display: inline-flex; align-items: center; gap: 8px; padding: 8px 14px; border-radius: 999px; border: 1px solid #cbd5e1; background: #f8fafc; color: #334155; font-size: 13px; font-weight: 600; cursor: pointer; transition: all 0.15s ease; }
.ar-branch-btn:hover { border-color: #818cf8; background: #eef2ff; color: #3730a3; }
.ar-branch-btn.is-active { background: linear-gradient(135deg, #6366f1 0%, #4f46e5 100%); border-color: #4f46e5; color: #fff; box-shadow: 0 4px 12px rgba(79, 70, 229, 0.22); }
.ar-branch-count { padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; background: rgba(15, 23, 42, 0.08); color: inherit; }
.ar-branch-btn.is-active .ar-branch-count { background: rgba(255, 255, 255, 0.24); color: #fff; }

.ar-row { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 14px; }
.ar-field { display: flex; flex-direction: column; gap: 5px; min-width: 165px; }
.ar-field label { font-size: 11px; font-weight: 700; text-transform: uppercase; color: #64748b; display: flex; align-items: center; gap: 5px; }
.ar-input, .ar-select { height: 38px; padding: 0 12px; border-radius: 10px; border: 1px solid #cbd5e1; background: #fff; font-size: 13px; color: #0f172a; }
.ar-input:disabled, .ar-select:disabled { background: #f1f5f9; cursor: not-allowed; }
.ar-search-wrap { flex: 1 1 240px; min-width: 220px; }
.ar-search-inner { position: relative; }
.ar-search-inner svg { position: absolute; left: 12px; top: 50%; transform: translateY(-50%); color: #94a3b8; }
.ar-search-inner input { width: 100%; padding-left: 34px; }
.ar-presets { display: flex; gap: 6px; flex-wrap: wrap; }
.ar-preset-btn { height: 38px; padding: 0 12px; border-radius: 10px; border: 1px solid #cbd5e1; background: #fff; color: #475569; font-size: 12px; font-weight: 600; cursor: pointer; }
.ar-preset-btn:disabled { opacity: 0.6; cursor: not-allowed; }
.ar-preset-btn.is-active { background: #eef2ff; border-color: #6366f1; color: #4338ca; }

.ar-actions-bar { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; padding-top: 4px; }
.ar-dirty-note { font-size: 12px; font-weight: 600; color: #b45309; background: #fffbeb; border: 1px solid #fde68a; padding: 6px 12px; border-radius: 8px; }

.ar-prompt-card { padding: 44px 24px; text-align: center; display: flex; flex-direction: column; align-items: center; gap: 10px; }
.ar-prompt-ico { width: 52px; height: 52px; border-radius: 14px; background: #eef2ff; color: #4f46e5; display: inline-flex; align-items: center; justify-content: center; }
.ar-prompt-card h3 { margin: 0; font-family: 'Sora', sans-serif; font-size: 17px; color: #0f172a; }
.ar-prompt-card p { margin: 0; font-size: 13px; color: #64748b; max-width: 520px; }

.ar-active-filters { padding: 12px 18px; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px; background: #f8fafc; border-radius: 12px; border: 1px solid #e2e8f0; }
.ar-filter-chips { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.ar-chip { font-size: 12px; font-weight: 600; padding: 4px 10px; border-radius: 999px; background: #eef2ff; color: #3730a3; border: 1px solid #c7d2fe; }

.ar-kpis { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 12px; }
.ar-kpi { padding: 14px 16px; background: #fff; border: 1px solid var(--border-light, #e2e8f0); border-top-width: 3px; border-radius: 14px; text-align: left; }
.ar-kpi-btn { cursor: pointer; font-family: inherit; transition: transform 0.15s ease, box-shadow 0.15s ease, border-color 0.15s ease, background 0.15s ease; width: 100%; }
.ar-kpi-btn:hover { transform: translateY(-2px); box-shadow: 0 6px 16px rgba(15, 23, 42, 0.08); border-color: #a5b4fc; }
.ar-kpi-btn:focus-visible { outline: 2px solid #4f46e5; outline-offset: 2px; }
.ar-kpi-btn.is-selected { background: #eef2ff; border-color: #6366f1; box-shadow: 0 6px 16px rgba(79, 70, 229, 0.14); }
.ar-kpi-label { font-size: 11px; font-weight: 700; color: #64748b; text-transform: uppercase; display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.ar-kpi-label-main { display: inline-flex; align-items: center; gap: 6px; }
.ar-kpi-pill { font-size: 10px; font-weight: 700; padding: 1px 7px; border-radius: 999px; background: #e2e8f0; color: #475569; text-transform: none; }
.ar-kpi-btn.is-selected .ar-kpi-pill { background: #4f46e5; color: #fff; }
.ar-kpi-value { font-family: 'Sora', sans-serif; font-size: 24px; font-weight: 700; margin-top: 4px; color: #0f172a; }
.ar-kpi-note { font-size: 11px; color: #64748b; margin-top: 2px; }

.ar-error { padding: 12px 16px; border-radius: 12px; background: #fef2f2; border: 1px solid #fecaca; color: #b91c1c; display: flex; justify-content: space-between; align-items: center; gap: 12px; }
.ar-holiday-banner { padding: 10px 14px; border-radius: 10px; background: #f5f3ff; border: 1px solid #ddd6fe; color: #5b21b6; font-size: 13px; font-weight: 600; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }

.ar-table-card { overflow: hidden; }
.ar-table-head { padding: 14px 20px; border-bottom: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; }
.ar-table-head h3 { margin: 0; font-family: 'Sora', sans-serif; font-size: 15px; font-weight: 700; color: #0f172a; }
.ar-table-wrap { overflow-x: auto; }
.ar-table { width: 100%; border-collapse: collapse; font-size: 13px; min-width: 900px; }
.ar-table th { background: #f8fafc; text-align: left; padding: 11px 14px; font-size: 11px; font-weight: 700; color: #64748b; text-transform: uppercase; border-bottom: 1px solid #e2e8f0; white-space: nowrap; }
.ar-table td { padding: 11px 14px; border-bottom: 1px solid #f1f5f9; color: #0f172a; vertical-align: middle; }
.ar-table tr:hover td { background: #f8fafc; }
.ar-emp-name { font-weight: 700; color: #0f172a; }
.ar-emp-code { font-size: 11px; color: #64748b; }

.ar-badge { display: inline-flex; align-items: center; gap: 4px; padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; white-space: nowrap; }
.ar-empty { padding: 40px 20px; text-align: center; color: #64748b; font-size: 14px; }
.ar-pagination { padding: 12px 20px; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; font-size: 12px; color: #475569; }
.ar-page-btns { display: flex; align-items: center; gap: 6px; }
.ar-page-btn { min-width: 32px; height: 32px; padding: 0 10px; border-radius: 8px; border: 1px solid #e2e8f0; background: #fff; color: #334155; font-size: 12px; font-weight: 700; cursor: pointer; }
.ar-page-btn.is-active { background: #4f46e5; border-color: #4f46e5; color: #fff; }
.ar-page-btn:disabled { opacity: 0.45; cursor: not-allowed; }

@media (max-width: 1024px) {
  .ar-kpis { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .ar-stepper { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 640px) {
  .ar-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
`;

const PAGE_SIZE = 10;

const STATUS_BADGE_MAP = {
  PRESENT: { bg: '#d1fae5', color: '#065f46', label: 'Present' },
  HALF_DAY: { bg: '#fef3c7', color: '#92400e', label: 'Half Day' },
  LEAVE: { bg: '#dbeafe', color: '#1e40af', label: 'Leave' },
  ABSENT: { bg: '#fee2e2', color: '#991b1b', label: 'Absent' },
  HOLIDAY: { bg: '#ede9fe', color: '#5b21b6', label: 'Holiday' },
  WEEKEND: { bg: '#e2e8f0', color: '#475569', label: 'Weekend' },
  NOT_MARKED: { bg: '#f1f5f9', color: '#64748b', label: 'Not Marked' }
};

const normalizeRoleKey = (user) => {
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

    const parseRaw = (val) => {
      if (!val) return '';
      let s = typeof val === 'object' ? (val.name || val.roleName || val.authority || val.role || '') : String(val);
      if (s.toUpperCase().startsWith('ROLE_')) s = s.substring(5);
      const up = s.toUpperCase().replace(/[\s_-]+/g, '');
      if (up === 'ADMIN' || up === 'ADMINISTRATOR' || up === 'SUPERADMIN') return 'Admin';
      if (up === 'HR' || up === 'HUMANRESOURCE' || up === 'HUMANRESOURCES' || up === 'HROFFICER' || up === 'HRMANAGER') return 'Hr';
      if (up === 'MANAGER') return 'Manager';
      return 'Employee';
    };

    if (raw) return parseRaw(raw);

    const token = localStorage.getItem(STORAGE_KEYS.JWT_TOKEN) || localStorage.getItem('jwtToken');
    if (token && token.includes('.')) {
      const payload = JSON.parse(atob(token.split('.')[1]));
      const tokenRole = payload.role || payload.roles || payload.roleName || payload.authorities || payload.auth;
      const found = Array.isArray(tokenRole) ? tokenRole.find(Boolean) : tokenRole;
      if (found) return parseRaw(found);
    }
  } catch {}
  return 'Employee';
};

const extractList = (payload) => {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload.response)) return payload.response;
  if (Array.isArray(payload.data)) return payload.data;
  if (Array.isArray(payload.content)) return payload.content;
  if (Array.isArray(payload.result)) return payload.result;
  return [];
};

const normalizeYmd = (d) => {
  if (!d) return '';
  if (Array.isArray(d) && d.length >= 3) {
    return `${d[0]}-${String(d[1]).padStart(2, '0')}-${String(d[2]).padStart(2, '0')}`;
  }
  const s = String(d).trim();
  if (s.includes('T')) return s.split('T')[0];
  if (s.includes(' ')) return s.split(' ')[0];
  return s;
};

const enumerateDateRange = (startStr, endStr, maxDays = 31) => {
  if (!startStr || !endStr || endStr < startStr) return [];
  const [sy, sm, sd] = startStr.split('-').map(Number);
  const [ey, em, ed] = endStr.split('-').map(Number);
  if (!sy || !sm || !sd || !ey || !em || !ed) return [];
  const cur = new Date(sy, sm - 1, sd);
  const end = new Date(ey, em - 1, ed);
  const dates = [];
  while (cur <= end && dates.length < maxDays) {
    const y = cur.getFullYear();
    const m = String(cur.getMonth() + 1).padStart(2, '0');
    const day = String(cur.getDate()).padStart(2, '0');
    dates.push(`${y}-${m}-${day}`);
    cur.setDate(cur.getDate() + 1);
  }
  return dates;
};

const formatDateShift = (daysOffset) => {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const getMonthStartYMD = () => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}-01`;
};

const formatLateDisplay = (row) => {
  if (!row?.checkIn) return { text: '--', variant: 'neutral' };
  const mins = Number(row.lateMinutes || 0);
  if (row.isLate || mins > 0) {
    if (row.lateBy && row.lateBy !== 'On Time') {
      return { text: row.lateBy, variant: 'late' };
    }
    if (mins > 0) {
      const hrs = Math.floor(mins / 60);
      const rem = mins % 60;
      const label = hrs > 0 ? (rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`) : `${mins} min`;
      return { text: label, variant: 'late' };
    }
    return { text: 'Late', variant: 'late' };
  }
  return { text: 'On Time', variant: 'ontime' };
};

const formatHoursWorked = (row) => {
  const hrs = Number(row?.workingHours ?? 0);
  if (hrs > 0) return `${hrs.toFixed(2)} hrs`;
  if (row?.checkIn && !row?.checkOut) return 'In Progress';
  return '--';
};

const isCheckedInOrPresentRow = (row) => {
  const st = String(row?.status || '').toUpperCase();
  return st === 'PRESENT' || st === 'HALF_DAY' || Boolean(row?.checkIn);
};

const isLateArrivalRow = (row) =>
  Boolean(row?.isLate) || Number(row?.lateMinutes || 0) > 0;

const isAbsentOrNotMarkedRow = (row) => {
  const st = String(row?.status || '').toUpperCase();
  return st === 'ABSENT' || st === 'NOT_MARKED';
};

const isHolidayRow = (row) =>
  String(row?.status || '').toUpperCase() === 'HOLIDAY';

const KPI_FILTER_LABELS = {
  ALL: 'All Records',
  CHECKED_IN: 'Checked In / Present',
  LATE: 'Late Arrivals',
  HOLIDAY: 'Holidays',
  ABSENT_NOT_MARKED: 'Absent / Not Marked'
};

const AttendanceReport = ({ user }) => {
  const role = useMemo(() => normalizeRoleKey(user), [user]);
  const hasAccess = role === 'Admin' || role === 'Hr' || role === 'Manager';

  const todayStr = useMemo(() => getTodayDateYMD(), []);

  // Draft step-wise filter selections (nothing loaded until user selects & clicks View Report)
  const [selectedBranchId, setSelectedBranchId] = useState(null); // null -> not yet chosen in Step 1
  const [selectedDeptId, setSelectedDeptId] = useState('ALL');
  const [datePreset, setDatePreset] = useState('today');
  const [startDate, setStartDate] = useState(todayStr);
  const [endDate, setEndDate] = useState(todayStr);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Master lists from backend
  const [branches, setBranches] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [activePolicy, setActivePolicy] = useState(null);
  const [mastersLoading, setMastersLoading] = useState(false);

  // Committed report state from backend
  const [appliedFilters, setAppliedFilters] = useState(null);
  const [branchCounts, setBranchCounts] = useState(null);
  const [rows, setRows] = useState([]);
  const [kpiQuickFilter, setKpiQuickFilter] = useState('ALL');
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);

  const getAuthConfig = useCallback(() => {
    const rawToken =
      localStorage.getItem(STORAGE_KEYS.JWT_TOKEN) ||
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

  const fetchMasters = useCallback(async () => {
    if (!hasAccess) return;
    setMastersLoading(true);
    try {
      const [branchRes, deptRes, holidayRes, policyRes] = await Promise.allSettled([
        axios.get(API_ENDPOINTS.GET_ACTIVE_BRANCHES, getAuthConfig()),
        axios.get(API_ENDPOINTS.GET_ACTIVE_DEPARTMENTS, getAuthConfig()),
        axios.get(API_ENDPOINTS.GET_ALL_HOLIDAYS, getAuthConfig()),
        axios.get(API_ENDPOINTS.GET_ACTIVE_POLICY, getAuthConfig())
      ]);
      if (branchRes.status === 'fulfilled') {
        setBranches(extractList(branchRes.value.data).filter((b) => b && b.id != null));
      } else {
        setBranches([]);
      }
      if (deptRes.status === 'fulfilled') {
        setDepartments(extractList(deptRes.value.data).filter((d) => d && d.id != null));
      } else {
        setDepartments([]);
      }
      if (holidayRes.status === 'fulfilled') {
        const activeHolidays = extractList(holidayRes.value.data)
          .filter((h) => h && h.isActive !== false && h.isDeleted !== true)
          .map((h) => ({ ...h, dateYmd: normalizeYmd(h.date) }))
          .filter((h) => h.dateYmd);
        setHolidays(activeHolidays);
      } else {
        setHolidays([]);
      }
      if (policyRes.status === 'fulfilled' && policyRes.value?.data) {
        const pol = policyRes.value.data?.response ?? policyRes.value.data?.data ?? policyRes.value.data;
        const validPol = pol && typeof pol === 'object' && !Array.isArray(pol) && (pol.weeklyOffPolicy || pol.weeklyOffs || pol.id || pol.shiftStart);
        setActivePolicy(validPol ? pol : null);
      } else {
        setActivePolicy(null);
      }
    } catch {
      setBranches([]);
      setDepartments([]);
      setHolidays([]);
    } finally {
      setMastersLoading(false);
    }
  }, [hasAccess, getAuthConfig]);

  useEffect(() => {
    fetchMasters();
  }, [fetchMasters]);

  const holidayMapByDate = useMemo(() => {
    const map = new Map();
    holidays.forEach((h) => {
      if (h?.dateYmd && !map.has(h.dateYmd)) {
        map.set(h.dateYmd, h.name || 'Holiday');
      }
    });
    return map;
  }, [holidays]);

  const holidaysInDraftRange = useMemo(() => {
    if (!startDate || !endDate || endDate < startDate) return [];
    return holidays.filter((h) => h.dateYmd >= startDate && h.dateYmd <= endDate);
  }, [holidays, startDate, endDate]);

  const holidaysInAppliedRange = useMemo(() => {
    if (!appliedFilters?.startDate || !appliedFilters?.endDate) return [];
    return holidays.filter(
      (h) => h.dateYmd >= appliedFilters.startDate && h.dateYmd <= appliedFilters.endDate
    );
  }, [holidays, appliedFilters]);

  // Step 2 Departments scoped dynamically by Step 1 Branch selection
  const scopedDepartments = useMemo(() => {
    if (!selectedBranchId || selectedBranchId === 'ALL') {
      return departments;
    }
    return departments.filter((d) => String(d.branchId ?? '') === String(selectedBranchId));
  }, [departments, selectedBranchId]);

  const selectedBranchLabel = useMemo(() => {
    if (selectedBranchId === null) return 'Not selected';
    if (selectedBranchId === 'ALL') return 'All Branches';
    const match = branches.find((b) => String(b.id) === String(selectedBranchId));
    return match ? (match.name || match.branchName || `Branch ${match.id}`) : `Branch ${selectedBranchId}`;
  }, [branches, selectedBranchId]);

  const selectedDeptLabel = useMemo(() => {
    if (selectedDeptId === 'ALL') return 'All Departments';
    const match = departments.find((d) => String(d.id) === String(selectedDeptId));
    return match ? match.name : `Department ${selectedDeptId}`;
  }, [departments, selectedDeptId]);

  const step1Done = selectedBranchId !== null;
  const step2Done = step1Done && Boolean(startDate) && Boolean(endDate) && endDate >= startDate;

  const isDirty = useMemo(() => {
    if (!appliedFilters) return false;
    return (
      appliedFilters.branchId !== selectedBranchId ||
      appliedFilters.departmentId !== selectedDeptId ||
      appliedFilters.startDate !== startDate ||
      appliedFilters.endDate !== endDate ||
      appliedFilters.status !== statusFilter ||
      appliedFilters.search !== searchQuery.trim()
    );
  }, [appliedFilters, selectedBranchId, selectedDeptId, startDate, endDate, statusFilter, searchQuery]);

  const executeReportQuery = useCallback(
    async (filterSnapshot) => {
      if (!hasAccess || !filterSnapshot || filterSnapshot.branchId === null) return;
      if (!filterSnapshot.startDate || !filterSnapshot.endDate) {
        setApiError('Please select both From Date and To Date in Step 2.');
        return;
      }
      if (filterSnapshot.endDate < filterSnapshot.startDate) {
        setApiError('To Date cannot be earlier than From Date.');
        return;
      }

      setLoading(true);
      setApiError('');

      try {
        const params = {};
        if (filterSnapshot.startDate === filterSnapshot.endDate) {
          params.date = filterSnapshot.startDate;
        } else {
          params.startDate = filterSnapshot.startDate;
          params.endDate = filterSnapshot.endDate;
        }
        if (filterSnapshot.branchId !== 'ALL') {
          params.branchId = Number(filterSnapshot.branchId);
        }
        if (filterSnapshot.departmentId !== 'ALL') {
          params.departmentId = Number(filterSnapshot.departmentId);
        }
        if (filterSnapshot.status !== 'ALL') {
          params.status = filterSnapshot.status;
        }
        if (filterSnapshot.search) {
          params.search = filterSnapshot.search;
        }

        const res = await axios.get(API_ENDPOINTS.GET_ALL_ATTENDANCE, {
          params,
          ...getAuthConfig()
        });

        let rawData = extractList(res.data);

        // If Status=HOLIDAY was requested against an older backend before restart, retry without status and merge holidays
        const hasHolidayInRange = holidays.some(
          (h) => h.dateYmd >= filterSnapshot.startDate && h.dateYmd <= filterSnapshot.endDate
        );
        if (filterSnapshot.status === 'HOLIDAY' && rawData.length === 0 && hasHolidayInRange) {
          const fallbackParams = { ...params };
          delete fallbackParams.status;
          const fallbackRes = await axios.get(API_ENDPOINTS.GET_ALL_ATTENDANCE, {
            params: fallbackParams,
            ...getAuthConfig()
          });
          rawData = extractList(fallbackRes.data);
        }

        // Date-wise range safety: if running backend hasn't been restarted and omitted dates with no DB punch,
        // expand missing dates using the real employee roster from startDate.
        const expectedDates = enumerateDateRange(filterSnapshot.startDate, filterSnapshot.endDate, 31);
        const shouldCheckRangeDates =
          filterSnapshot.startDate !== filterSnapshot.endDate &&
          expectedDates.length > 1 &&
          ['ALL', 'NOT_MARKED', 'HOLIDAY', 'WEEKEND'].includes(filterSnapshot.status);

        if (shouldCheckRangeDates) {
          const presentDates = new Set(rawData.map((r) => normalizeYmd(r.date)).filter(Boolean));
          const missingDates = expectedDates.filter((d) => !presentDates.has(d));
          if (missingDates.length > 0) {
            const rosterParams = { date: filterSnapshot.startDate };
            if (filterSnapshot.branchId !== 'ALL') {
              rosterParams.branchId = Number(filterSnapshot.branchId);
            }
            if (filterSnapshot.departmentId !== 'ALL') {
              rosterParams.departmentId = Number(filterSnapshot.departmentId);
            }
            const rosterRes = await axios.get(API_ENDPOINTS.GET_ALL_ATTENDANCE, {
              params: rosterParams,
              ...getAuthConfig()
            });
            const rosterRows = extractList(rosterRes.data);
            const existingKeys = new Set(
              rawData.map((r) => `${r.employeeId}|${normalizeYmd(r.date)}`)
            );
            const expanded = [...rawData];
            missingDates.forEach((dStr) => {
              rosterRows.forEach((empRow) => {
                if (!empRow || empRow.employeeId == null) return;
                const key = `${empRow.employeeId}|${dStr}`;
                if (existingKeys.has(key)) return;
                existingKeys.add(key);
                if (dStr === filterSnapshot.startDate) {
                  expanded.push({ ...empRow, date: dStr });
                } else {
                  const holName = holidayMapByDate.get(dStr) || null;
                  const isWeeklyOff = !holName && activePolicy && isDateWeeklyOffForEmployee({
                    dateStr: dStr,
                    employeeId: empRow.employeeId,
                    employee: empRow,
                    rosterMap: getRosterAssignments(),
                    activePolicy,
                    shiftSystemSettings: getShiftSystemSettings()
                  });
                  expanded.push({
                    id: null,
                    employeeId: empRow.employeeId,
                    employeeCode: empRow.employeeCode,
                    employeeName: empRow.employeeName,
                    roleName: empRow.roleName,
                    departmentId: empRow.departmentId,
                    departmentName: empRow.departmentName,
                    branchId: empRow.branchId,
                    branchName: empRow.branchName,
                    date: dStr,
                    checkIn: null,
                    checkOut: null,
                    workingHours: 0,
                    overtimeHours: 0,
                    status: holName ? 'HOLIDAY' : (isWeeklyOff ? 'WEEKEND' : 'NOT_MARKED'),
                    holidayName: holName,
                    isLate: false,
                    lateMinutes: 0,
                    lateBy: null
                  });
                }
              });
            });
            rawData = expanded;
          }
        }

        // Merge company holidays from /api/holidays onto records that have no check-in
        const mergedData = rawData
          .map((row) => {
            const rowYmd = normalizeYmd(row.date);
            const matchedHolidayName = row.holidayName || holidayMapByDate.get(rowYmd);
            const curStatus = String(row.status || '').toUpperCase();
            if (
              matchedHolidayName &&
              !row.checkIn &&
              (curStatus === '' || curStatus === 'ABSENT' || curStatus === 'NOT_MARKED' || curStatus === 'HOLIDAY')
            ) {
              return {
                ...row,
                status: 'HOLIDAY',
                holidayName: matchedHolidayName
              };
            }
            return matchedHolidayName ? { ...row, holidayName: matchedHolidayName } : row;
          })
          .filter((row) => {
            if (filterSnapshot.status && filterSnapshot.status !== 'ALL') {
              if (filterSnapshot.status === 'LATE') {
                if (!isLateArrivalRow(row)) return false;
              } else if (String(row.status || '').toUpperCase() !== filterSnapshot.status) {
                return false;
              }
            }
            if (filterSnapshot.search) {
              const q = filterSnapshot.search.toLowerCase();
              const hay = [
                row.employeeName,
                row.employeeCode,
                row.branchName,
                row.departmentName,
                row.roleName
              ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
              if (!hay.includes(q)) return false;
            }
            return true;
          })
          .sort((a, b) => {
            const dCmp = normalizeYmd(b.date).localeCompare(normalizeYmd(a.date));
            if (dCmp !== 0) return dCmp;
            const deptCmp = String(a.departmentName || 'ZZZ').localeCompare(String(b.departmentName || 'ZZZ'));
            if (deptCmp !== 0) return deptCmp;
            return String(a.employeeName || '').localeCompare(String(b.employeeName || ''));
          });

        setRows(mergedData);
        setAppliedFilters(filterSnapshot);
        setKpiQuickFilter('ALL');
        setCurrentPage(1);

        if (
          filterSnapshot.branchId === 'ALL' &&
          filterSnapshot.departmentId === 'ALL' &&
          filterSnapshot.status === 'ALL' &&
          !filterSnapshot.search
        ) {
          const map = new Map();
          mergedData.forEach((r) => {
            if (r?.branchId != null) {
              const k = String(r.branchId);
              map.set(k, (map.get(k) || 0) + 1);
            }
          });
          setBranchCounts({ total: mergedData.length, byBranch: map });
        }
      } catch (err) {
        const msg = extractBackendErrorMessage(err, 'Failed to fetch attendance report');
        setApiError(msg);
        setRows([]);
        toast.error('Error', msg);
      } finally {
        setLoading(false);
      }
    },
    [hasAccess, getAuthConfig, holidays, holidayMapByDate]
  );

  const handleBranchSelect = (branchIdVal) => {
    setSelectedBranchId(branchIdVal);
    // Reset department when branch changes so stale cross-branch department is never kept
    setSelectedDeptId('ALL');
    setApiError('');
  };

  const applyPreset = (preset) => {
    setDatePreset(preset);
    if (preset === 'today') {
      const t = getTodayDateYMD();
      setStartDate(t);
      setEndDate(t);
    } else if (preset === 'yesterday') {
      const y = formatDateShift(-1);
      setStartDate(y);
      setEndDate(y);
    } else if (preset === 'month') {
      setStartDate(getMonthStartYMD());
      setEndDate(getTodayDateYMD());
    }
  };

  const handleViewReport = (e) => {
    if (e) e.preventDefault();
    if (!step1Done) {
      toast.warning('Select Branch', 'Please complete Step 1 by selecting a branch first.');
      return;
    }
    if (!step2Done) {
      toast.warning('Invalid Date Range', 'Please select a valid date range in Step 2.');
      return;
    }
    executeReportQuery({
      branchId: selectedBranchId,
      departmentId: selectedDeptId,
      startDate,
      endDate,
      status: statusFilter,
      search: searchQuery.trim()
    });
  };

  const handleResetFilters = () => {
    const t = getTodayDateYMD();
    setSelectedBranchId(null);
    setSelectedDeptId('ALL');
    setDatePreset('today');
    setStartDate(t);
    setEndDate(t);
    setStatusFilter('ALL');
    setSearchQuery('');
    setAppliedFilters(null);
    setBranchCounts(null);
    setRows([]);
    setKpiQuickFilter('ALL');
    setApiError('');
    setCurrentPage(1);
  };

  const kpis = useMemo(() => {
    let presentCount = 0;
    let lateCount = 0;
    let holidayCount = 0;
    let absentOrNotMarked = 0;
    let totalHours = 0;

    rows.forEach((r) => {
      if (isCheckedInOrPresentRow(r)) {
        presentCount += 1;
      }
      if (isLateArrivalRow(r)) {
        lateCount += 1;
      }
      if (isHolidayRow(r)) {
        holidayCount += 1;
      }
      if (isAbsentOrNotMarkedRow(r)) {
        absentOrNotMarked += 1;
      }
      totalHours += Number(r.workingHours || 0);
    });

    return [
      {
        key: 'ALL',
        clickable: true,
        label: 'Total Records',
        value: rows.length,
        color: '#4f46e5',
        icon: <FaUsers size={11} />,
        note: appliedFilters?.branchId === 'ALL' ? 'All branches' : 'Selected branch'
      },
      {
        key: 'CHECKED_IN',
        clickable: true,
        label: 'Checked In / Present',
        value: presentCount,
        color: '#10b981',
        icon: <FaCheckCircle size={11} />,
        note: 'Present or partial day'
      },
      {
        key: 'LATE',
        clickable: true,
        label: 'Late Arrivals',
        value: lateCount,
        color: '#f59e0b',
        icon: <FaClock size={11} />,
        note: 'Beyond shift grace'
      },
      {
        key: 'HOLIDAY',
        clickable: true,
        label: 'Holidays',
        value: holidayCount,
        color: '#7c3aed',
        icon: <FaUmbrellaBeach size={11} />,
        note: 'Company / branch holiday'
      },
      {
        key: 'ABSENT_NOT_MARKED',
        clickable: true,
        label: 'Absent / Not Marked',
        value: absentOrNotMarked,
        color: '#ef4444',
        icon: <FaTimesCircle size={11} />,
        note: 'No check-in logged'
      },
      {
        key: 'HOURS',
        clickable: false,
        label: 'Total Hours Worked',
        value: `${totalHours.toFixed(1)}h`,
        color: '#0f172a',
        icon: <FaCalendarAlt size={11} />,
        note: 'Cumulative worked hours'
      }
    ];
  }, [rows, appliedFilters]);

  const displayedRows = useMemo(() => {
    if (kpiQuickFilter === 'CHECKED_IN') {
      return rows.filter(isCheckedInOrPresentRow);
    }
    if (kpiQuickFilter === 'LATE') {
      return rows.filter(isLateArrivalRow);
    }
    if (kpiQuickFilter === 'HOLIDAY') {
      return rows.filter(isHolidayRow);
    }
    if (kpiQuickFilter === 'ABSENT_NOT_MARKED') {
      return rows.filter(isAbsentOrNotMarkedRow);
    }
    return rows;
  }, [rows, kpiQuickFilter]);

  const handleKpiBoxClick = (key) => {
    setKpiQuickFilter((prev) => (key === 'ALL' ? 'ALL' : prev === key ? 'ALL' : key));
    setCurrentPage(1);
  };

  const totalPages = Math.max(1, Math.ceil(displayedRows.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return displayedRows.slice(start, start + pageSize);
  }, [displayedRows, safePage, pageSize]);

  const exportCsv = () => {
    if (!appliedFilters || displayedRows.length === 0) return;
    const headers = [
      'Employee Code',
      'Employee Name',
      'Branch',
      'Department',
      'Date',
      'Check In',
      'Check Out',
      'Hours Worked',
      'Overtime Hours',
      'Late By',
      'Status'
    ];
    const escapeCsv = (val) => {
      const s = String(val ?? '');
      if (s.includes(',') || s.includes('"') || s.includes('\n')) {
        return `"${s.replace(/"/g, '""')}"`;
      }
      return s;
    };
    const csvLines = [
      headers.join(','),
      ...displayedRows.map((r) => {
        const lateInfo = formatLateDisplay(r);
        return [
          r.employeeCode || '',
          r.employeeName || '',
          r.branchName || '',
          r.departmentName || '',
          r.date || '',
          r.checkIn ? format12Hour(r.checkIn) : '--:--',
          r.checkOut ? format12Hour(r.checkOut) : '--:--',
          Number(r.workingHours || 0).toFixed(2),
          Number(r.overtimeHours || 0).toFixed(2),
          lateInfo.text,
          r.status === 'HOLIDAY' && r.holidayName
            ? `HOLIDAY (${r.holidayName})`
            : (r.onSite && r.status === 'PRESENT' ? 'PRESENT (Client Site)' : (r.status || ''))
        ]
          .map(escapeCsv)
          .join(',');
      })
    ];
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `attendance-report-${appliedFilters.startDate}-to-${appliedFilters.endDate}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success('Exported', `${displayedRows.length} attendance record(s) exported to CSV.`);
  };

  if (!hasAccess) {
    return (
      <div className="ar-page">
        <style>{PAGE_CSS}</style>
        <div className="ar-card" style={{ padding: '40px 24px', textAlign: 'center' }}>
          <FaShieldAlt size={36} color="#dc2626" style={{ marginBottom: '12px' }} />
          <h2 style={{ margin: '0 0 8px', fontFamily: 'Sora, sans-serif', color: '#0f172a' }}>
            Access Restricted
          </h2>
          <p style={{ margin: 0, color: '#64748b', fontSize: '14px' }}>
            Only Admin, HR, or Manager users can view the employee attendance report.
          </p>
        </div>
      </div>
    );
  }

  return (
    <>
      <ToastContainer />
      <style>{PAGE_CSS}</style>
      <div className="ar-page">
        {loading && (
          <div className="emp-modal-overlay">
            <LoadingSpinner message="Fetching attendance records..." />
          </div>
        )}

        {/* Header */}
        <div className="ar-card ar-header">
          <div className="ar-title-wrap">
            <h1 className="ar-title">
              <FaUsers size={20} color="#4f46e5" />
              Attendance Report
            </h1>
            <p className="ar-sub">
              Select filters step by step (Branch, Department &amp; Date, Status) to load verified employee attendance from the server.
            </p>
          </div>
          <div className="ar-header-actions">
            <button
              type="button"
              className="ar-btn"
              onClick={exportCsv}
              disabled={loading || !appliedFilters || displayedRows.length === 0}
            >
              <FaDownload size={12} />
              Export CSV
            </button>
            <button
              type="button"
              className="ar-btn"
              onClick={handleResetFilters}
              disabled={loading && !appliedFilters}
            >
              <FaRedo size={12} />
              Reset
            </button>
            <button
              type="button"
              className="ar-btn ar-btn-primary"
              onClick={() => executeReportQuery(appliedFilters)}
              disabled={loading || !appliedFilters}
            >
              <FaSyncAlt size={12} className={loading ? 'ar-spin' : ''} />
              {loading ? 'Loading...' : 'Refresh'}
            </button>
          </div>
        </div>

        {/* Systematic Step-Wise Filter Wizard */}
        <form className="ar-card ar-wizard" onSubmit={handleViewReport}>
          <div className="ar-stepper" aria-label="Filter Steps">
            <div className={`ar-step-pill ${step1Done ? 'is-done' : 'is-active'}`}>
              <span className="ar-step-num">{step1Done ? <FaCheck size={10} /> : '1'}</span>
              <div className="ar-step-meta">
                <strong>Step 1: Branch</strong>
                <span>{selectedBranchLabel}</span>
              </div>
            </div>

            <div className={`ar-step-pill ${!step1Done ? '' : step2Done ? 'is-done' : 'is-active'}`}>
              <span className="ar-step-num">{step2Done ? <FaCheck size={10} /> : '2'}</span>
              <div className="ar-step-meta">
                <strong>Step 2: Department &amp; Date</strong>
                <span>{step1Done ? `${selectedDeptLabel} • ${startDate === endDate ? startDate : `${startDate} to ${endDate}`}` : 'Waiting for branch'}</span>
              </div>
            </div>

            <div className={`ar-step-pill ${!step2Done ? '' : appliedFilters ? 'is-done' : 'is-active'}`}>
              <span className="ar-step-num">{appliedFilters ? <FaCheck size={10} /> : '3'}</span>
              <div className="ar-step-meta">
                <strong>Step 3: Status &amp; View Report</strong>
                <span>{appliedFilters ? `Loaded ${rows.length} record(s)` : step2Done ? 'Ready to load report' : 'Complete Step 1 & 2'}</span>
              </div>
            </div>
          </div>

          {/* STEP 1: Branch Selection */}
          <div className={`ar-step-box ${!step1Done ? 'is-current' : ''}`}>
            <div className="ar-step-head">
              <span className="ar-step-title">
                <FaBuilding size={13} color="#4f46e5" />
                Step 1 — Select Branch
              </span>
              <span className={`ar-step-tag ${step1Done ? 'is-done' : 'is-required'}`}>
                {step1Done ? `Selected: ${selectedBranchLabel}` : 'Required First'}
              </span>
            </div>

            <div className="ar-branch-buttons" role="group" aria-label="Branch Selection">
              <button
                type="button"
                className={`ar-branch-btn ${selectedBranchId === 'ALL' ? 'is-active' : ''}`}
                aria-pressed={selectedBranchId === 'ALL'}
                onClick={() => handleBranchSelect('ALL')}
                disabled={mastersLoading}
              >
                <span>All Branches</span>
                {branchCounts?.total != null && (
                  <span className="ar-branch-count">{branchCounts.total}</span>
                )}
              </button>

              {branches.map((branch) => {
                const idStr = String(branch.id);
                const isSelected = String(selectedBranchId) === idStr;
                const count = branchCounts?.byBranch?.get(idStr);
                return (
                  <button
                    key={branch.id}
                    type="button"
                    className={`ar-branch-btn ${isSelected ? 'is-active' : ''}`}
                    aria-pressed={isSelected}
                    onClick={() => handleBranchSelect(idStr)}
                  >
                    <span>{branch.name || branch.branchName || `Branch ${branch.id}`}</span>
                    {branchCounts && <span className="ar-branch-count">{count ?? 0}</span>}
                  </button>
                );
              })}
            </div>
          </div>

          {/* STEP 2: Department (branch-scoped) & Date Range */}
          <div className={`ar-step-box ${!step1Done ? 'is-locked' : !step2Done ? 'is-current' : ''}`}>
            <div className="ar-step-head">
              <span className="ar-step-title">
                <FaSitemap size={13} color="#4f46e5" />
                Step 2 — Select Department &amp; Date Range
              </span>
              <span className={`ar-step-tag ${!step1Done ? 'is-locked' : step2Done ? 'is-done' : ''}`}>
                {!step1Done ? 'Select Branch in Step 1 First' : `${scopedDepartments.length} Department(s) Available`}
              </span>
            </div>

            <div className="ar-row">
              <div className="ar-field" style={{ minWidth: '220px' }}>
                <label htmlFor="ar-dept-select">Department</label>
                <select
                  id="ar-dept-select"
                  className="ar-select"
                  value={selectedDeptId}
                  disabled={!step1Done}
                  onChange={(e) => setSelectedDeptId(e.target.value)}
                >
                  <option value="ALL">
                    {selectedBranchId && selectedBranchId !== 'ALL'
                      ? `All Departments (${selectedBranchLabel})`
                      : 'All Departments'}
                  </option>
                  {scopedDepartments.map((dept) => (
                    <option key={dept.id} value={String(dept.id)}>
                      {selectedBranchId === 'ALL' && dept.branchName
                        ? `${dept.name} (${dept.branchName})`
                        : dept.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="ar-field" style={{ minWidth: 'auto' }}>
                <label>Quick Range</label>
                <div className="ar-presets">
                  <button
                    type="button"
                    className={`ar-preset-btn ${datePreset === 'today' ? 'is-active' : ''}`}
                    disabled={!step1Done}
                    onClick={() => applyPreset('today')}
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    className={`ar-preset-btn ${datePreset === 'yesterday' ? 'is-active' : ''}`}
                    disabled={!step1Done}
                    onClick={() => applyPreset('yesterday')}
                  >
                    Yesterday
                  </button>
                  <button
                    type="button"
                    className={`ar-preset-btn ${datePreset === 'month' ? 'is-active' : ''}`}
                    disabled={!step1Done}
                    onClick={() => applyPreset('month')}
                  >
                    This Month
                  </button>
                </div>
              </div>

              <div className="ar-field">
                <label htmlFor="ar-start-date">From Date</label>
                <input
                  id="ar-start-date"
                  type="date"
                  className="ar-input"
                  value={startDate}
                  disabled={!step1Done}
                  onChange={(e) => {
                    setDatePreset('custom');
                    setStartDate(e.target.value);
                  }}
                />
              </div>

              <div className="ar-field">
                <label htmlFor="ar-end-date">To Date</label>
                <input
                  id="ar-end-date"
                  type="date"
                  className="ar-input"
                  value={endDate}
                  disabled={!step1Done}
                  onChange={(e) => {
                    setDatePreset('custom');
                    setEndDate(e.target.value);
                  }}
                />
              </div>
            </div>

            {step1Done && holidaysInDraftRange.length > 0 && (
              <div className="ar-holiday-banner" role="status">
                <FaUmbrellaBeach size={14} />
                <span>
                  Holiday in selected date range:{' '}
                  {holidaysInDraftRange.map((h) => `${h.name} (${h.dateYmd})`).join(', ')}
                </span>
              </div>
            )}
          </div>

          {/* STEP 3: Status, Search & Submit */}
          <div className={`ar-step-box ${!step2Done ? 'is-locked' : 'is-current'}`}>
            <div className="ar-step-head">
              <span className="ar-step-title">
                <FaFilter size={12} color="#4f46e5" />
                Step 3 — Refine Status / Search &amp; Generate Report
              </span>
              <span className={`ar-step-tag ${!step2Done ? 'is-locked' : ''}`}>
                {!step2Done ? 'Complete Step 1 & 2 First' : 'Click View Report'}
              </span>
            </div>

            <div className="ar-row">
              <div className="ar-field">
                <label htmlFor="ar-status-select">Attendance Status</label>
                <select
                  id="ar-status-select"
                  className="ar-select"
                  value={statusFilter}
                  disabled={!step2Done}
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <option value="ALL">All Statuses</option>
                  <option value="PRESENT">Present</option>
                  <option value="LATE">Late Arrivals Only</option>
                  <option value="HALF_DAY">Half Day</option>
                  <option value="HOLIDAY">Holiday</option>
                  <option value="WEEKEND">Weekend</option>
                  <option value="ABSENT">Absent</option>
                  <option value="NOT_MARKED">Not Marked</option>
                  <option value="LEAVE">Leave</option>
                </select>
              </div>

              <div className="ar-field ar-search-wrap">
                <label htmlFor="ar-search">Search Employee</label>
                <div className="ar-search-inner">
                  <FaSearch size={13} />
                  <input
                    id="ar-search"
                    type="text"
                    className="ar-input"
                    placeholder="Employee name, code, or role..."
                    value={searchQuery}
                    disabled={!step2Done}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>
              </div>
            </div>

            <div className="ar-actions-bar">
              <div>
                {isDirty && (
                  <span className="ar-dirty-note">
                    Filter selection changed — click Apply &amp; View Report to fetch updated records.
                  </span>
                )}
              </div>
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="ar-btn"
                  onClick={handleResetFilters}
                >
                  <FaRedo size={12} />
                  Clear All
                </button>
                <button
                  type="submit"
                  className="ar-btn ar-btn-primary"
                  disabled={!step2Done || loading}
                >
                  <FaFilter size={12} />
                  {appliedFilters ? 'Apply & View Report' : 'View Report'}
                </button>
              </div>
            </div>
          </div>
        </form>

        {/* Error Banner */}
        {apiError && (
          <div className="ar-error" role="alert">
            <span style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 600 }}>
              <FaExclamationCircle />
              {apiError}
            </span>
            {appliedFilters && (
              <button
                type="button"
                className="ar-btn"
                onClick={() => executeReportQuery(appliedFilters)}
              >
                Retry
              </button>
            )}
          </div>
        )}

        {/* Gate Table Behind Step-Wise Filter Application */}
        {!appliedFilters ? (
          <div className="ar-card ar-prompt-card">
            <div className="ar-prompt-ico">
              <FaFilter size={20} />
            </div>
            <h3>Select Filters Step by Step to View Attendance Report</h3>
            <p>
              No unfiltered records are loaded automatically. Choose a <strong>Branch</strong> in Step 1, confirm the <strong>Department &amp; Date Range</strong> in Step 2, optionally refine <strong>Status</strong> or <strong>Employee Search</strong> in Step 3, and click <strong>View Report</strong>.
            </p>
          </div>
        ) : (
          <>
            {/* Applied Filters Summary */}
            <div className="ar-active-filters">
              <div className="ar-filter-chips">
                <span style={{ fontSize: '12px', fontWeight: 700, color: '#475569' }}>Active Filters:</span>
                <span className="ar-chip">
                  Branch:{' '}
                  {appliedFilters.branchId === 'ALL'
                    ? 'All Branches'
                    : (branches.find((b) => String(b.id) === String(appliedFilters.branchId))?.name || appliedFilters.branchId)}
                </span>
                <span className="ar-chip">
                  Department:{' '}
                  {appliedFilters.departmentId === 'ALL'
                    ? 'All Departments'
                    : (departments.find((d) => String(d.id) === String(appliedFilters.departmentId))?.name || appliedFilters.departmentId)}
                </span>
                <span className="ar-chip">
                  Date:{' '}
                  {appliedFilters.startDate === appliedFilters.endDate
                    ? appliedFilters.startDate
                    : `${appliedFilters.startDate} to ${appliedFilters.endDate}`}
                </span>
                {appliedFilters.status !== 'ALL' && (
                  <span className="ar-chip">Status: {appliedFilters.status}</span>
                )}
                {kpiQuickFilter !== 'ALL' && (
                  <span className="ar-chip" style={{ background: '#ecfdf5', color: '#065f46', borderColor: '#a7f3d0' }}>
                    Box Filter: {KPI_FILTER_LABELS[kpiQuickFilter]}
                  </span>
                )}
                {appliedFilters.search && (
                  <span className="ar-chip">Search: "{appliedFilters.search}"</span>
                )}
              </div>
              <span style={{ fontSize: '12px', color: '#64748b' }}>
                Verified from backend • Showing {displayedRows.length} of {rows.length} record(s)
              </span>
            </div>

            {holidaysInAppliedRange.length > 0 && (
              <div className="ar-holiday-banner" role="status">
                <FaUmbrellaBeach size={14} />
                <span>
                  Official Holiday:{' '}
                  {holidaysInAppliedRange.map((h) => `${h.name} (${h.dateYmd})`).join(', ')}
                </span>
              </div>
            )}

            {/* KPI Cards (4 interactive filter boxes + Total Hours Worked) */}
            <div className="ar-kpis" role="group" aria-label="Attendance Summary Filters">
              {kpis.map((k) => {
                const isSelected = k.clickable && kpiQuickFilter === k.key;
                if (k.clickable) {
                  return (
                    <button
                      key={k.key}
                      type="button"
                      className={`ar-kpi ar-kpi-btn ${isSelected ? 'is-selected' : ''}`}
                      style={{ borderTopColor: k.color }}
                      aria-pressed={isSelected}
                      onClick={() => handleKpiBoxClick(k.key)}
                    >
                      <div className="ar-kpi-label">
                        <span className="ar-kpi-label-main">
                          {k.icon}
                          {k.label}
                        </span>
                        <span className="ar-kpi-pill">
                          {isSelected ? 'Active' : 'View'}
                        </span>
                      </div>
                      <div className="ar-kpi-value" style={{ color: k.color }}>
                        {k.value}
                      </div>
                      <div className="ar-kpi-note">{k.note}</div>
                    </button>
                  );
                }
                return (
                  <div key={k.key} className="ar-kpi" style={{ borderTopColor: k.color }}>
                    <div className="ar-kpi-label">
                      <span className="ar-kpi-label-main">
                        {k.icon}
                        {k.label}
                      </span>
                    </div>
                    <div className="ar-kpi-value" style={{ color: k.color }}>
                      {k.value}
                    </div>
                    <div className="ar-kpi-note">{k.note}</div>
                  </div>
                );
              })}
            </div>

            {/* Employee Attendance Table */}
            <div className="ar-card ar-table-card">
              <div className="ar-table-head">
                <h3>
                  Employee Attendance Records ({displayedRows.length})
                  {kpiQuickFilter !== 'ALL' && (
                    <span style={{ fontSize: '12px', fontWeight: 600, color: '#4f46e5', marginLeft: '8px' }}>
                      — {KPI_FILTER_LABELS[kpiQuickFilter]}
                    </span>
                  )}
                </h3>
                <span style={{ fontSize: '12px', color: '#64748b' }}>
                  {appliedFilters.startDate === appliedFilters.endDate
                    ? `Date: ${appliedFilters.startDate}`
                    : `Range: ${appliedFilters.startDate} to ${appliedFilters.endDate}`}
                </span>
              </div>

              {displayedRows.length === 0 ? (
                <div className="ar-empty">
                  No employee attendance records found in the database for the selected branch and filters.
                </div>
              ) : (
                <>
                  <div className="ar-table-wrap">
                    <table className="ar-table">
                      <thead>
                        <tr>
                          <th>Employee</th>
                          <th>Branch</th>
                          <th>Department</th>
                          <th>Date</th>
                          <th>Check In</th>
                          <th>Check Out</th>
                          <th>Hours Worked</th>
                          <th>Late By</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {paginatedRows.map((row, idx) => {
                          const statusKey = String(row.status || 'NOT_MARKED').toUpperCase();
                          const badge = STATUS_BADGE_MAP[statusKey] || {
                            bg: '#f1f5f9',
                            color: '#475569',
                            label: formatBackendStatusLabel(statusKey, row.checkIn, row.checkOut)
                          };
                          const lateInfo = formatLateDisplay(row);

                          return (
                            <tr key={`${row.employeeId}-${row.date}-${row.id || idx}`}>
                              <td>
                                <div className="ar-emp-name">{row.employeeName || 'Unnamed Employee'}</div>
                                <div className="ar-emp-code">{row.employeeCode || `ID: ${row.employeeId}`}</div>
                              </td>
                              <td>{row.branchName || '--'}</td>
                              <td>{row.departmentName || '--'}</td>
                              <td style={{ whiteSpace: 'nowrap' }}>{row.date || '--'}</td>
                              <td style={{ whiteSpace: 'nowrap', fontWeight: 600, color: row.checkIn ? '#059669' : '#94a3b8' }}>
                                {row.checkIn ? format12Hour(row.checkIn) : '--:--'}
                              </td>
                              <td style={{ whiteSpace: 'nowrap', fontWeight: 600, color: row.checkOut ? '#dc2626' : '#94a3b8' }}>
                                {row.checkOut ? format12Hour(row.checkOut) : '--:--'}
                              </td>
                              <td style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>
                                <div>{formatHoursWorked(row)}</div>
                                {Number(row.overtimeHours || 0) > 0 && (
                                  <div style={{ fontSize: '11px', color: '#059669' }}>
                                    +{Number(row.overtimeHours).toFixed(2)} OT
                                  </div>
                                )}
                              </td>
                              <td style={{ whiteSpace: 'nowrap' }}>
                                {lateInfo.variant === 'late' ? (
                                  <span className="ar-badge" style={{ background: '#fef3c7', color: '#b45309' }}>
                                    {lateInfo.text}
                                  </span>
                                ) : lateInfo.variant === 'ontime' ? (
                                  <span className="ar-badge" style={{ background: '#ecfdf5', color: '#047857' }}>
                                    On Time
                                  </span>
                                ) : (
                                  <span style={{ color: '#94a3b8' }}>--</span>
                                )}
                              </td>
                              <td>
                                <span className="ar-badge" style={{ background: badge.bg, color: badge.color }}>
                                  {statusKey === 'HOLIDAY' && row.holidayName
                                    ? `Holiday (${row.holidayName})`
                                    : (row.onSite && statusKey === 'PRESENT' ? 'Present (Client Site)' : badge.label)}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div className="ar-pagination">
                    <span>
                      Showing <strong>{(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, displayedRows.length)}</strong> of{' '}
                      <strong>{displayedRows.length}</strong> records • Page <strong>{safePage}</strong> of <strong>{totalPages}</strong>
                    </span>
                    <div className="ar-page-btns">
                      <select
                        aria-label="Rows per page"
                        className="ar-select"
                        style={{ height: '32px', fontSize: '12px', padding: '0 8px' }}
                        value={pageSize}
                        onChange={(e) => {
                          setPageSize(Number(e.target.value));
                          setCurrentPage(1);
                        }}
                      >
                        <option value={10}>10 / page</option>
                        <option value={25}>25 / page</option>
                        <option value={50}>50 / page</option>
                        <option value={100}>100 / page</option>
                      </select>
                      <button
                        type="button"
                        className="ar-page-btn"
                        disabled={safePage <= 1}
                        onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        className="ar-page-btn"
                        disabled={safePage >= totalPages}
                        onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      >
                        Next
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </>
  );
};

export default AttendanceReport;
