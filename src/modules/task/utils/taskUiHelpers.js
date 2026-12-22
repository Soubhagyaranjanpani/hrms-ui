import { getNormalizedRole, cleanPersonName } from '../../../Task/taskAccess';

export const STATUS_OPTIONS = [
  { value: 'DRAFT', label: 'Draft', bg: '#F1F5F9', color: '#475569', border: '#CBD5E1' },
  { value: 'PENDING_APPROVAL', label: 'Pending', bg: '#FEF3C7', color: '#92400E', border: '#FCD34D' },
  { value: 'IN_PROGRESS', label: 'In Progress', bg: '#DBEAFE', color: '#1E40AF', border: '#93C5FD' },
  { value: 'IN_REVIEW', label: 'In Review', bg: '#EDE9FE', color: '#5B21B6', border: '#C4B5FD' },
  { value: 'CHANGE_REQUESTED', label: 'Changes Requested', bg: '#FFEDD5', color: '#9A3412', border: '#FDBA74' },
  { value: 'COMPLETED', label: 'Completed', bg: '#DCFCE7', color: '#166534', border: '#86EFAC' },
  { value: 'REJECTED', label: 'Rejected', bg: '#FEE2E2', color: '#991B1B', border: '#FCA5A5' },
  { value: 'CANCELLED', label: 'Cancelled', bg: '#F1F5F9', color: '#64748B', border: '#CBD5E1' },
];

export const STATUS_META_MAP = Object.fromEntries(STATUS_OPTIONS.map((s) => [s.value, s]));

export const PRIORITY_OPTIONS = [
  { value: 'CRITICAL', label: 'Critical', bg: '#FEE2E2', color: '#991B1B' },
  { value: 'HIGH', label: 'High', bg: '#FEF2F2', color: '#DC2626' },
  { value: 'MEDIUM', label: 'Medium', bg: '#FEF3C7', color: '#D97706' },
  { value: 'LOW', label: 'Low', bg: '#DCFCE7', color: '#16A34A' },
];

export const PRIORITY_META_MAP = Object.fromEntries(PRIORITY_OPTIONS.map((p) => [p.value, p]));

export const OPTIONAL_COLUMNS = [
  { key: 'assignedBy', label: 'Assigned By' },
  { key: 'department', label: 'Department' },
  { key: 'branch', label: 'Branch' },
  { key: 'estimatedHours', label: 'Est. Hours' },
  { key: 'actualHours', label: 'Actual Hours' },
  { key: 'tags', label: 'Tags' },
  { key: 'createdAt', label: 'Created Date' },
];

export const getRoleCapabilities = (user) => {
  const role = getNormalizedRole(user);
  return {
    role,
    isAdmin: role === 'Admin',
    isHr: role === 'Hr',
    isManager: role === 'Manager',
    isEmployee: role === 'Employee',
    canManageTasks: role === 'Admin' || role === 'Manager',
    isReadOnly: role === 'Hr',
  };
};

export const formatDisplayDate = (val) => {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val).slice(0, 10);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

export const toDateInputVal = (val) => {
  if (!val) return '';
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
};

export const toLocalDateTimeIso = (dateStr, endOfDay = false) => {
  if (!dateStr) return null;
  if (String(dateStr).includes('T')) return dateStr;
  return `${dateStr}T${endOfDay ? '23:59:00' : '09:00:00'}`;
};

export const getInitials = (name) => {
  const clean = cleanPersonName(name);
  if (!clean) return '?';
  return clean
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');
};

export const flattenEligibleAssignees = (deptGroups = []) => {
  const seen = new Map();
  (Array.isArray(deptGroups) ? deptGroups : []).forEach((g) => {
    const list = Array.isArray(g?.employees) ? g.employees : [g];
    list.forEach((emp) => {
      if (!emp || emp.id == null) return;
      seen.set(String(emp.id), {
        ...emp,
        departmentId: emp.departmentId ?? g.departmentId,
        department: emp.department ?? g.departmentName,
      });
    });
  });
  return [...seen.values()];
};
