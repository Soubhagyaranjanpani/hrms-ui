import { BASE_URL, API_ENDPOINTS, STORAGE_KEYS, getStoredJwtToken } from '../config/api.config';

export const LEAVE_API = {
  ...API_ENDPOINTS,
  MY_BALANCES: `${BASE_URL}/api/leaves/my/balances`,
  MY_EXPORT: `${BASE_URL}/api/leaves/my/export`,
  PREVIEW_LEAVE: `${BASE_URL}/api/leaves/preview`,
  LEAVE_AVAILABILITY: `${BASE_URL}/api/leaves/availability`,
  APPLICABLE_POLICIES: `${BASE_URL}/api/leaves/applicable-policies`,
  PENDING_APPROVALS: `${BASE_URL}/api/leaves/pending-approvals`,
  MISSING_APPROVER: `${BASE_URL}/api/leaves/missing-approver`,
  TASK_OVERLAPS: `${BASE_URL}/api/leaves/team/task-overlaps`,
  CALENDAR_EVENTS: `${BASE_URL}/api/leaves/calendar/events`,
  LEAVE_OVERVIEW: `${BASE_URL}/api/leaves/overview`,
  ACTIVATE_LEAVE_POLICY: (id) => `${BASE_URL}/api/leave-policy/${id}/activate`,
  SET_LEAVE_BALANCES: `${BASE_URL}/api/leave-policy/set-balances`,
  BALANCE_EMPLOYEES: `${BASE_URL}/api/leave-policy/balance-employees`,
  DEPARTMENT_BALANCES: `${BASE_URL}/api/leave-policy/department-balances`,
  EMPLOYEES_DROPDOWN: `${BASE_URL}/api/employees/dropdown`,
};

export const getLeaveAuthHeaders = () => {
  const token = getStoredJwtToken() || localStorage.getItem(STORAGE_KEYS.JWT_TOKEN) || '';
  const clean = String(token).trim();
  const headers = { 'Content-Type': 'application/json' };
  if (clean && clean !== 'null' && clean !== 'undefined') {
    headers.Authorization = clean.startsWith('Bearer ') ? clean : `Bearer ${clean}`;
  }
  return headers;
};

export const getNormalizedLeaveRole = (user) => {
  let raw =
    user?.roleName ||
    user?.role ||
    localStorage.getItem(STORAGE_KEYS.ROLE) ||
    localStorage.getItem('role') ||
    localStorage.getItem('userRole') ||
    '';

  if (!raw) {
    try {
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEYS.USER_DATA) || '{}');
      raw = stored?.roleName || stored?.role || '';
    } catch {
      raw = '';
    }
  }
  if (typeof raw === 'object') {
    raw = raw.name || raw.roleName || raw.role || '';
  }
  let s = String(raw || '').trim();
  if (s.toUpperCase().startsWith('ROLE_')) {
    s = s.substring(5);
  }
  const upper = s.toUpperCase().replace(/[\s_-]+/g, '');
  if (upper === 'ADMIN' || upper === 'ADMINISTRATOR' || upper === 'SUPERADMIN') return 'ADMIN';
  if (
    upper === 'HR' ||
    upper === 'HUMANRESOURCE' ||
    upper === 'HUMANRESOURCES' ||
    upper === 'HROFFICER' ||
    upper === 'HRMANAGER'
  ) {
    return 'HR';
  }
  if (
    upper === 'MANAGER' ||
    upper === 'TEAMLEAD' ||
    upper === 'TEAMLEADER' ||
    upper === 'REPORTINGMANAGER' ||
    upper === 'PROJECTMANAGER' ||
    upper === 'DEPARTMENTMANAGER' ||
    upper === 'LINEMANAGER' ||
    upper === 'SUPERVISOR'
  ) {
    return 'MANAGER';
  }
  return 'EMPLOYEE';
};

export const unwrapApiData = (body) => {
  if (body && Number(body.status) >= 400) {
    throw new Error(body.message || 'Request failed');
  }
  if (body && body.response !== undefined) return body.response;
  if (body && body.data !== undefined) return body.data;
  return body;
};

export const extractApiErrorMessage = (error, fallback = 'Request failed') => {
  const msg =
    error?.response?.data?.message ||
    error?.response?.data?.error ||
    error?.message ||
    fallback;
  return String(msg || fallback);
};

export const formatLeaveStatusLabel = (status) => {
  const s = String(status || '').toUpperCase();
  switch (s) {
    case 'PENDING':
      return 'Pending Manager';
    case 'PENDING_L2':
      return 'Pending HR';
    case 'APPROVED':
      return 'Approved';
    case 'REJECTED':
      return 'Rejected';
    case 'CANCELLED':
      return 'Cancelled';
    default:
      return status || 'Unknown';
  }
};

export const getLeaveStatusBadgeStyle = (status) => {
  const s = String(status || '').toUpperCase();
  switch (s) {
    case 'APPROVED':
      return { bg: '#d1fae5', color: '#065f46', className: 'badge-success' };
    case 'PENDING':
      return { bg: '#fef3c7', color: '#92400e', className: 'badge-warning' };
    case 'PENDING_L2':
      return { bg: '#dbeafe', color: '#1e40af', className: 'badge-info' };
    case 'REJECTED':
      return { bg: '#fee2e2', color: '#b91c1c', className: 'badge-danger' };
    case 'CANCELLED':
      return { bg: '#f3f4f6', color: '#4b5563', className: 'badge-info' };
    default:
      return { bg: '#f0f2ff', color: '#4a5082', className: 'badge-info' };
  }
};

export const formatDisplayDate = (value) => {
  if (!value) return '-';
  const text = String(value).trim();
  const datePart = text.includes('T') ? text.split('T')[0] : text;
  const parts = datePart.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    const dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    if (!Number.isNaN(dt.getTime())) {
      return dt.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
    }
  }
  const dt = new Date(text);
  if (!Number.isNaN(dt.getTime())) {
    return dt.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  }
  return text;
};

export const toDateOnlyString = (value) => {
  if (!value) return '';
  const text = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) {
    return text.slice(0, 10);
  }
  const dt = new Date(text);
  if (Number.isNaN(dt.getTime())) return '';
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
};

export const formatLeaveTypeLabel = (val) => {
  if (!val) return '-';
  const raw = typeof val === 'object' ? val.name || val.leaveTypeName || '-' : String(val);
  return raw
    .replace(/_/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
};

export const sanitizeCsvCell = (value) => {
  if (value === null || value === undefined) return '';
  const str = String(value).trim();
  if (!str) return '';
  const first = str.charAt(0);
  const safe = ['=', '+', '-', '@', '\t', '\r'].includes(first) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
};

export const buildLeaveHistoryCsv = (leaves) => {
  const headers = [
    'Leave Type',
    'From Date',
    'To Date',
    'Leave Days',
    'Half-Day Session',
    'Status',
    'Applied On',
    'Last Decision On',
    'Rejection Reason',
  ];

  const rows = (Array.isArray(leaves) ? leaves : []).map((leave) => {
    const leaveType =
      typeof leave.leaveType === 'object'
        ? leave.leaveType?.name || leave.leaveType?.leaveTypeName || ''
        : leave.leaveType || leave.leaveTypeName || '';
    const fromDate = toDateOnlyString(leave.startDate);
    const toDate = toDateOnlyString(leave.endDate || leave.startDate);
    const rawDays = leave.totalDays != null ? Number(leave.totalDays) : (leave.isHalfDay ? 0.5 : null);
    const daysFormatted = rawDays != null && !Number.isNaN(rawDays) ? rawDays.toFixed(2) : '';
    const session = leave.isHalfDay ? (leave.halfDaySession || '') : '';
    const statusLabel = formatLeaveStatusLabel(leave.status);
    const appliedOn = toDateOnlyString(leave.appliedOn || leave.createdAt);
    const lastDecisionOn = toDateOnlyString(leave.lastDecisionOn);
    const rejectionReason = leave.rejectionReason || '';

    return [
      sanitizeCsvCell(leaveType),
      sanitizeCsvCell(fromDate),
      sanitizeCsvCell(toDate),
      sanitizeCsvCell(daysFormatted),
      sanitizeCsvCell(session),
      sanitizeCsvCell(statusLabel),
      sanitizeCsvCell(appliedOn),
      sanitizeCsvCell(lastDecisionOn),
      sanitizeCsvCell(rejectionReason),
    ].join(',');
  });

  return [headers.join(','), ...rows].join('\r\n');
};

const parseYmdParts = (value) => {
  const clean = toDateOnlyString(value);
  if (!clean) return null;
  const [y, m, d] = clean.split('-').map(Number);
  if (!y || !m || !d) return null;
  return { y, m, d };
};

const addMonthsClamped = (base, count) => {
  const totalMonths = base.y * 12 + (base.m - 1) + count;
  const ny = Math.floor(totalMonths / 12);
  const nm = (totalMonths % 12) + 1;
  const maxDay = new Date(ny, nm, 0).getDate();
  return { y: ny, m: nm, d: Math.min(base.d, maxDay) };
};

const diffUtcDays = (a, b) =>
  Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86400000);

export const calculateJoiningProratedBalance = (
  joiningDateValue,
  yearlyLeaveDays,
  targetYear,
  todayOverride = null
) => {
  const limit = Number(yearlyLeaveDays);
  const join = parseYmdParts(joiningDateValue);
  if (!join || !Number.isFinite(limit) || limit <= 0) {
    return {
      effectiveMonths: 0,
      proratedDays: 0,
      monthlyRate: Number.isFinite(limit) && limit > 0 ? Math.round((limit / 12) * 100) / 100 : 0,
    };
  }

  const now = todayOverride instanceof Date ? todayOverride : new Date();
  const yr = Number(targetYear) || now.getFullYear();
  const asOf =
    yr !== now.getFullYear()
      ? { y: yr, m: 12, d: 31 }
      : { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };

  if (diffUtcDays(join, asOf) < 0) {
    return {
      effectiveMonths: 0,
      proratedDays: 0,
      monthlyRate: Math.round((limit / 12) * 100) / 100,
    };
  }

  let completedMonths = (asOf.y - join.y) * 12 + (asOf.m - join.m);
  while (completedMonths > 0 && diffUtcDays(addMonthsClamped(join, completedMonths), asOf) < 0) {
    completedMonths -= 1;
  }

  const anchor = addMonthsClamped(join, completedMonths);
  const nextAnchor = addMonthsClamped(join, completedMonths + 1);
  const cycleDays = Math.max(1, diffUtcDays(anchor, nextAnchor));
  const partialDays = Math.max(0, diffUtcDays(anchor, asOf));
  const fraction = Math.min(1, partialDays / cycleDays);
  const effectiveMonths = Math.min(12, completedMonths + fraction);

  return {
    effectiveMonths: Math.round(effectiveMonths * 100) / 100,
    proratedDays: Math.round(((limit * effectiveMonths) / 12) * 100) / 100,
    monthlyRate: Math.round((limit / 12) * 100) / 100,
  };
};
