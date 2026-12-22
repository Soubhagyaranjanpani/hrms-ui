import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Chart as ChartJS,
  ArcElement,
  CategoryScale,
  LinearScale,
  BarElement,
  Tooltip,
  Legend,
} from 'chart.js';
import { Doughnut, Bar } from 'react-chartjs-2';
import {
  FaTasks, FaClock, FaCheckCircle, FaSpinner, FaSearch,
  FaExclamationTriangle, FaArrowRight, FaEye, FaEdit, FaPlus,
  FaChartBar, FaClipboardCheck, FaChevronLeft,
  FaChevronRight, FaCalendarAlt, FaBuilding, FaSitemap, FaStar,
  FaUserCheck, FaFileAlt, FaSyncAlt
} from 'react-icons/fa';
import {
  API_ENDPOINTS,
  getAuthHeaders,
  extractArray
} from '../config/api.config';
import {
  getNormalizedRole,
  getMyId,
  cleanPersonName,
  unwrapResponse,
  safeReadJson,
  parseApiError,
  isTaskOverdue,
  toLocalDateStr,
  TASK_UPDATED_EVENT
} from './taskAccess';
import {
  getStoredUser,
  scopeEmployeesForRole,
  getMyOrgScope,
  fetchScopedEmployeesPool,
  scopeTasksForCurrentUser,
  flattenUniqueTasks,
  canUserEditTask,
  hydrateMissingSubtasks
} from './taskScope';
import { computeRoleDashboardMetrics, computeRoleNavBadges } from './taskMetrics';
import { parseReview } from './taskRating';
import TaskModuleNav from './TaskModuleNav';
import TaskDetailDrawer from './TaskDetailDrawer';
import { toast } from '../components/Toast';
import LoadingSpinner from '../components/LoadingSpinner';
import './TaskModule.css';

ChartJS.register(ArcElement, CategoryScale, LinearScale, BarElement, Tooltip, Legend);

const PRIORITY_COLORS = { Critical: '#991b1b', High: '#dc2626', Medium: '#d97706', Low: '#16a34a' };
const PRIORITY_BG     = { Critical: '#fee2e2', High: '#fef2f2', Medium: '#fef3c7', Low: '#dcfce7' };

const STATUS_META = {
  DRAFT:            { label: 'Draft',            bg: '#f1f5f9', color: '#475569', chartColor: '#94a3b8' },
  PENDING_APPROVAL: { label: 'Pending Approval', bg: '#fef3c7', color: '#92400e', chartColor: '#f59e0b' },
  IN_PROGRESS:      { label: 'In Progress',      bg: '#dbeafe', color: '#1e40af', chartColor: '#2563eb' },
  IN_REVIEW:        { label: 'In Review',        bg: '#fef3c7', color: '#92400e', chartColor: '#d97706' },
  CHANGE_REQUESTED: { label: 'Change Requested', bg: '#fff7ed', color: '#c2410c', chartColor: '#f97316' },
  COMPLETED:        { label: 'Completed',        bg: '#dcfce7', color: '#166534', chartColor: '#16a34a' },
  REJECTED:         { label: 'Rejected',         bg: '#fee2e2', color: '#991b1b', chartColor: '#dc2626' },
};

const normalizePriority = (priority) => {
  if (!priority) return 'Medium';
  const u = String(priority).toUpperCase();
  if (u === 'CRITICAL') return 'Critical';
  if (u === 'HIGH')     return 'High';
  if (u === 'MEDIUM')   return 'Medium';
  if (u === 'LOW')      return 'Low';
  return u.charAt(0) + u.slice(1).toLowerCase();
};

const StatusBadge = ({ status }) => {
  const s = STATUS_META[status] || { bg: '#f1f5f9', color: '#475569', label: status };
  return (
    <span className="tm-status-badge" style={{ background: s.bg, color: s.color }}>
      <span className="tm-status-dot" />
      {s.label}
    </span>
  );
};

const PriorityBadge = ({ priority }) => {
  const p = normalizePriority(priority);
  return (
    <span className="tm-status-badge" style={{ background: PRIORITY_BG[p] || '#f1f5f9', color: PRIORITY_COLORS[p] || '#475569' }}>
      {p}
    </span>
  );
};

const getInitials = (name) => {
  const clean = cleanPersonName(name);
  if (!clean) return '?';
  return clean
    .split(/\s+/)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase())
    .join('');
};

const KpiCard = ({ label, value, icon, accentBg, accentColor, sub, active, onClick }) => (
  <div
    onClick={onClick}
    className={`tm-kpi-card tm-kpi-card--compact ${onClick ? 'tm-kpi-card--clickable' : ''} ${active ? 'tm-kpi-card--active' : ''}`}
    style={{
      borderLeftColor: active ? accentColor : accentBg,
      borderColor: active ? accentColor : undefined,
      boxShadow: active ? `0 0 0 1px ${accentColor}33` : undefined,
    }}
  >
    <div className="tm-kpi-top">
      <span className="tm-kpi-label">{label}</span>
      <div className="tm-kpi-icon" style={{ background: accentBg, color: accentColor }}>
        {icon}
      </div>
    </div>
    <div className="tm-kpi-bottom">
      <div className="tm-kpi-value">{value}</div>
      {sub && <div className="tm-kpi-sub">{sub}</div>}
    </div>
  </div>
);

const STATUS_DONUT_ORDER = [
  'PENDING_APPROVAL',
  'IN_PROGRESS',
  'IN_REVIEW',
  'CHANGE_REQUESTED',
  'COMPLETED',
  'REJECTED',
];

export default function TaskDashboard({ user }) {
  const navigate    = useNavigate();
  const currentUser = user || getStoredUser();
  const userRole    = getNormalizedRole(currentUser);
  const myId        = getMyId(currentUser);
  const isEmployee  = userRole === 'Employee';
  const isAdmin     = userRole === 'Admin';
  const isHR        = userRole === 'Hr';
  const isManager   = userRole === 'Manager';
  const canCreate   = ['Admin', 'Manager'].includes(userRole);

  const [tasks,       setTasks]       = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [branches,    setBranches]    = useState([]);
  const [departments, setDepartments] = useState([]);
  const [employees,   setEmployees]   = useState([]);
  const [poolLoaded,  setPoolLoaded]  = useState(false);
  const [loading,     setLoading]     = useState(true);
  const [loadError,   setLoadError]   = useState('');

  // Role-based drill-down filters
  const [selectedBranch,  setSelectedBranch]  = useState('ALL');
  const [selectedDept,    setSelectedDept]    = useState('ALL');
  const [selectedManager, setSelectedManager] = useState('ALL');

  // Table filters & pagination (5 records per page)
  const [statusFilter,   setStatusFilter]   = useState('ALL'); // 'ALL' | status enum | 'OVERDUE' | 'SUBTASKS' | 'DAILY_SUBMISSIONS' | 'PENDING_REVIEWS'
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [assigneeFilter, setAssigneeFilter] = useState('ALL');
  const [dueDateFilter,  setDueDateFilter]  = useState('');
  const [searchTerm,     setSearchTerm]     = useState('');
  const [currentPage,    setCurrentPage]    = useState(1);
  const [pageSize,       setPageSize]       = useState(5);
  const [drawerTaskId,   setDrawerTaskId]   = useState(null);
  const [showAnalytics,  setShowAnalytics]  = useState(false);
  const taskTableRef = useRef(null);

  const loadDashboardData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const headers = getAuthHeaders();
      const tasksUrl = isEmployee ? API_ENDPOINTS.GET_MY_TASKS : API_ENDPOINTS.GET_ALL_TASKS;

      const [taskRes, branchRes, deptRes, empPool] = await Promise.all([
        fetch(tasksUrl, { headers }),
        !isEmployee ? fetch(API_ENDPOINTS.GET_ACTIVE_BRANCHES, { headers }).catch(() => null) : Promise.resolve(null),
        !isEmployee ? fetch(API_ENDPOINTS.GET_ACTIVE_DEPARTMENTS, { headers }).catch(() => null) : Promise.resolve(null),
        !isEmployee
          ? fetchScopedEmployeesPool(currentUser, { includeAssigneesMeta: true, failClosed: !isAdmin }).catch(() => null)
          : Promise.resolve(null),
      ]);

      const taskJson = await safeReadJson(taskRes);
      if (!taskRes.ok || (typeof taskJson?.status === 'number' && taskJson.status >= 400)) {
        throw new Error(parseApiError(taskRes, taskJson, 'Failed to load tasks'));
      }

      let rawTasks = extractArray(taskJson).filter(t => t && typeof t === 'object' && t.id != null);
      let nextBranches = [];
      let nextDepts = [];
      let nextEmps = [];
      let isPoolLoaded = false;

      if (!isEmployee) {
        const [bJson, dJson] = await Promise.all([
          branchRes && branchRes.ok ? safeReadJson(branchRes) : Promise.resolve(null),
          deptRes && deptRes.ok ? safeReadJson(deptRes) : Promise.resolve(null),
        ]);
        nextBranches = bJson ? extractArray(bJson).filter(b => b && typeof b === 'object' && b.id != null) : [];
        nextDepts = (dJson ? extractArray(dJson) : (empPool?.departments || [])).filter(
          d => d && typeof d === 'object' && d.id != null
        );
        nextEmps = empPool?.rawEmployees || [];
        isPoolLoaded = Boolean(empPool?.loaded);
        setBranches(nextBranches);
        setDepartments(nextDepts);
        setEmployees(nextEmps);
        setPoolLoaded(isPoolLoaded);
      }

      const scopedEmps = !isEmployee
        ? scopeEmployeesForRole(nextEmps, currentUser, nextDepts, { failClosed: !isAdmin })
        : [];
      if (!isEmployee) {
        const preScoped = scopeTasksForCurrentUser(rawTasks, currentUser, scopedEmps, nextDepts, {
          poolLoaded: isPoolLoaded,
        });
        const hydrated = await hydrateMissingSubtasks(preScoped, headers);
        const hydratedById = new Map(
          (Array.isArray(hydrated) ? hydrated : [])
            .filter(t => t && t.id != null)
            .map(t => [String(t.id), t])
        );
        rawTasks = rawTasks.map(t => hydratedById.get(String(t.id)) || t);
      }

      setTasks(rawTasks);

      // Load authorized task submissions in a single consolidated request (eliminates N+1 per-task calls)
      const authorizedTasks = scopeTasksForCurrentUser(rawTasks, currentUser, scopedEmps, nextDepts, {
        poolLoaded: isPoolLoaded,
      });
      const uniqueTasks = flattenUniqueTasks(authorizedTasks);
      const { myIds } = getMyOrgScope(scopedEmps, currentUser);
      const subMap = new Map();

      let loadedBulk = false;
      try {
        const bulkRes = await fetch(API_ENDPOINTS.GET_AUTHORIZED_SUBMISSIONS, { headers });
        const bulkJson = await safeReadJson(bulkRes);
        if (bulkRes.ok && !(typeof bulkJson?.status === 'number' && bulkJson.status >= 400)) {
          const body = unwrapResponse(bulkJson);
          const arr = Array.isArray(body) ? body : extractArray(bulkJson);
          arr.forEach(s => {
            if (!s || s.id == null) return;
            if (isEmployee && s.employeeId != null && myIds.size > 0 && !myIds.has(String(s.employeeId))) {
              return;
            }
            subMap.set(String(s.id), {
              ...s,
              employeeName: cleanPersonName(s.employeeName),
            });
          });
          loadedBulk = true;
        }
      } catch {
        loadedBulk = false;
      }

      if (!loadedBulk) {
        const subResults = await Promise.allSettled(
          uniqueTasks.slice(0, 60).map(t =>
            fetch(API_ENDPOINTS.GET_TASK_SUBMISSIONS(t.id), { headers })
              .then(async r => (r.ok ? unwrapResponse(await safeReadJson(r)) : []))
              .then(arr => (Array.isArray(arr) ? arr : []))
          )
        );
        subResults.forEach(res => {
          if (res.status !== 'fulfilled') return;
          res.value.forEach(s => {
            if (!s || s.id == null) return;
            if (isEmployee && s.employeeId != null && myIds.size > 0 && !myIds.has(String(s.employeeId))) {
              return;
            }
            subMap.set(String(s.id), {
              ...s,
              employeeName: cleanPersonName(s.employeeName),
            });
          });
        });
      }

      const mergedSubs = [...subMap.values()].sort((a, b) =>
        String(b.submittedAt || '').localeCompare(String(a.submittedAt || ''))
      );
      setSubmissions(mergedSubs);
    } catch (err) {
      console.error('Dashboard fetch error:', err);
      setLoadError(err.message || 'Could not load dashboard');
      toast.error('Load Error', err.message || 'Could not load dashboard');
      setTasks([]);
      setSubmissions([]);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEmployee, isAdmin, isManager, isHR, myId]);

  useEffect(() => {
    loadDashboardData();
    const onUpdated = () => loadDashboardData();
    window.addEventListener(TASK_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(TASK_UPDATED_EVENT, onUpdated);
  }, [loadDashboardData]);

  // Helpers to resolve branch & department names consistently
  const resolveBranchName = useCallback((t) => {
    if (!t || typeof t !== 'object') return 'Unassigned Branch';
    if (typeof t.branchName === 'string' && t.branchName.trim()) return t.branchName;
    if (typeof t.branch === 'object' && typeof t.branch?.name === 'string' && t.branch.name.trim()) return t.branch.name;
    if (typeof t.branch === 'string' && t.branch.trim() && isNaN(Number(t.branch))) return t.branch;
    const found = branches.find(b => b && String(b.id) === String(t.branchId ?? t.branch));
    return (typeof found?.name === 'string' && found.name) || 'Unassigned Branch';
  }, [branches]);

  const resolveDeptName = useCallback((t) => {
    if (!t || typeof t !== 'object') return 'Unassigned Dept';
    if (typeof t.departmentName === 'string' && t.departmentName.trim()) return t.departmentName;
    if (typeof t.department === 'object' && typeof t.department?.name === 'string' && t.department.name.trim()) return t.department.name;
    if (typeof t.department === 'string' && t.department.trim() && isNaN(Number(t.department))) return t.department;
    const found = departments.find(d => d && String(d.id) === String(t.departmentId ?? t.department));
    return (typeof found?.name === 'string' && found.name) || 'Unassigned Dept';
  }, [departments]);

  const scopedTeamEmployees = useMemo(
    () => (isEmployee ? [] : scopeEmployeesForRole(employees, currentUser, departments, { failClosed: !isAdmin })),
    [isEmployee, employees, currentUser, departments, isAdmin]
  );

  // Base role-scoped tasks:
  // - Employee sees only tasks assigned to them
  // - Manager sees only their own assigned tasks and authorized team tasks
  const roleScopedTasks = useMemo(() => {
    return scopeTasksForCurrentUser(tasks, currentUser, scopedTeamEmployees, departments, { poolLoaded });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, scopedTeamEmployees, departments, poolLoaded, userRole]);

  const safeTasks = roleScopedTasks;

  // Dynamic drill-down options (Admin/HR see org options; Manager sees only their own scoped branch/dept)
  const branchOptions = useMemo(() => {
    const map = new Map();
    if (!isManager) {
      branches.forEach(b => {
        if (b?.id != null && b?.name) map.set(String(b.id), b.name);
      });
    }
    safeTasks.forEach(t => {
      const id = t.branchId ?? (typeof t.branch === 'object' ? t.branch?.id : null);
      const name = resolveBranchName(t);
      if (id != null && !map.has(String(id))) map.set(String(id), name);
    });
    return [...map.entries()];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branches, safeTasks, departments, isManager]);

  const deptOptions = useMemo(() => {
    const map = new Map();
    if (!isManager) {
      departments.forEach(d => {
        if (!d || d.id == null || !d.name) return;
        const dBranchId = d.branchId ?? d.branch?.id;
        if (selectedBranch === 'ALL' || String(dBranchId) === String(selectedBranch)) {
          map.set(String(d.id), d.name);
        }
      });
    }
    safeTasks.forEach(t => {
      const bId = t.branchId ?? (typeof t.branch === 'object' ? t.branch?.id : null);
      if (selectedBranch !== 'ALL' && String(bId) !== String(selectedBranch)) return;
      const dId = t.departmentId ?? (typeof t.department === 'object' ? t.department?.id : null);
      const dName = resolveDeptName(t);
      if (dId != null && !map.has(String(dId))) map.set(String(dId), dName);
    });
    return [...map.entries()];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [departments, safeTasks, selectedBranch, branches, isManager]);

  const managerOptions = useMemo(() => {
    const map = new Map();
    safeTasks.forEach(t => {
      const bId = t.branchId ?? (typeof t.branch === 'object' ? t.branch?.id : null);
      const dId = t.departmentId ?? (typeof t.department === 'object' ? t.department?.id : null);
      if (selectedBranch !== 'ALL' && String(bId) !== String(selectedBranch)) return;
      if (selectedDept !== 'ALL' && String(dId) !== String(selectedDept)) return;

      if (t.assignedById != null && t.assignedBy) {
        map.set(String(t.assignedById), cleanPersonName(t.assignedBy));
      }
    });
    return [...map.entries()];
  }, [safeTasks, selectedBranch, selectedDept]);

  // Scope tasks by Branch -> Department -> Manager drill-downs
  const scopedTasks = useMemo(() => {
    return safeTasks.filter(t => {
      if (selectedBranch !== 'ALL') {
        const bId = t.branchId ?? (typeof t.branch === 'object' ? t.branch?.id : null);
        if (String(bId) !== String(selectedBranch)) return false;
      }
      if (selectedDept !== 'ALL') {
        const dId = t.departmentId ?? (typeof t.department === 'object' ? t.department?.id : null);
        if (String(dId) !== String(selectedDept)) return false;
      }
      if (selectedManager !== 'ALL') {
        if (String(t.assignedById) !== String(selectedManager)) return false;
      }
      return true;
    });
  }, [safeTasks, selectedBranch, selectedDept, selectedManager]);

  // Submissions belonging to currently scoped tasks
  const scopedSubmissions = useMemo(() => {
    const taskIdSet = new Set(flattenUniqueTasks(scopedTasks).map(t => String(t.id)));
    return submissions.filter(s => s.taskId == null || taskIdSet.has(String(s.taskId)));
  }, [submissions, scopedTasks]);

  const roleMetrics = useMemo(
    () => computeRoleDashboardMetrics(userRole, scopedTasks, scopedSubmissions, currentUser, scopedTeamEmployees),
    [userRole, scopedTasks, scopedSubmissions, currentUser, scopedTeamEmployees]
  );

  const navBadges = useMemo(
    () => computeRoleNavBadges(userRole, roleScopedTasks, submissions, currentUser, scopedTeamEmployees),
    [userRole, roleScopedTasks, submissions, currentUser, scopedTeamEmployees]
  );

  const kpis = useMemo(() => {
    const total     = scopedTasks.length;
    const pending   = scopedTasks.filter(t => t.status === 'PENDING_APPROVAL').length;
    const active    = scopedTasks.filter(t => t.status === 'IN_PROGRESS').length;
    const inReview  = scopedTasks.filter(t => t.status === 'IN_REVIEW').length;
    const changeReq = scopedTasks.filter(t => t.status === 'CHANGE_REQUESTED').length;
    const completed = scopedTasks.filter(t => t.status === 'COMPLETED').length;
    const rejected  = scopedTasks.filter(t => t.status === 'REJECTED').length;
    const overdue   = scopedTasks.filter(isTaskOverdue).length;
    const completionRate = roleMetrics.completionRate ?? (total > 0 ? Math.round((completed / total) * 100) : 0);
    const pendingReviews = roleMetrics.pendingReviews ?? (inReview + changeReq);

    return {
      total,
      pending,
      active,
      inReview,
      changeReq,
      completed,
      rejected,
      overdue,
      completionRate,
      pendingReviews,
    };
  }, [scopedTasks, roleMetrics]);

  // Mutually Exclusive Task Status Donut Chart
  const donutData = useMemo(() => {
    const statuses = [
      'PENDING_APPROVAL',
      'IN_PROGRESS',
      'IN_REVIEW',
      'CHANGE_REQUESTED',
      'COMPLETED',
      'REJECTED',
    ];
    const counts = statuses.map(st => scopedTasks.filter(t => t.status === st).length);
    return {
      labels: statuses.map(st => STATUS_META[st].label),
      datasets: [
        {
          data: counts,
          backgroundColor: statuses.map(st => STATUS_META[st].chartColor),
          borderWidth: 2,
          borderColor: '#ffffff',
          hoverOffset: 4,
        },
      ],
    };
  }, [scopedTasks]);

  // Branch Performance Comparison (Admin)
  const branchComparisonData = useMemo(() => {
    const grouped = new Map();
    safeTasks.forEach(t => {
      const name = resolveBranchName(t);
      if (!grouped.has(name)) grouped.set(name, { total: 0, completed: 0, active: 0 });
      const entry = grouped.get(name);
      entry.total += 1;
      if (t.status === 'COMPLETED') entry.completed += 1;
      if (t.status === 'IN_PROGRESS') entry.active += 1;
    });

    const labels = [...grouped.keys()];
    return {
      labels,
      datasets: [
        {
          label: 'Completed',
          data: labels.map(l => grouped.get(l).completed),
          backgroundColor: '#10b981',
          borderRadius: 6,
        },
        {
          label: 'In Progress',
          data: labels.map(l => grouped.get(l).active),
          backgroundColor: '#6366f1',
          borderRadius: 6,
        },
        {
          label: 'Total Tasks',
          data: labels.map(l => grouped.get(l).total),
          backgroundColor: '#cbd5e1',
          borderRadius: 6,
        },
      ],
    };
  }, [safeTasks, resolveBranchName]);

  // Department Performance Comparison (Admin & HR)
  const deptComparisonData = useMemo(() => {
    const grouped = new Map();
    scopedTasks.forEach(t => {
      const name = resolveDeptName(t);
      if (!grouped.has(name)) grouped.set(name, { total: 0, completed: 0 });
      const entry = grouped.get(name);
      entry.total += 1;
      if (t.status === 'COMPLETED') entry.completed += 1;
    });

    const sorted = [...grouped.entries()].sort((a, b) => b[1].total - a[1].total).slice(0, 7);
    const labels = sorted.map(([name]) => name);
    return {
      labels,
      datasets: [
        {
          label: 'Completion Rate (%)',
          data: sorted.map(([, v]) => (v.total > 0 ? Math.round((v.completed / v.total) * 100) : 0)),
          backgroundColor: '#6366f1',
          borderRadius: 6,
        },
      ],
    };
  }, [scopedTasks, resolveDeptName]);

  // Team Member Performance Comparison (Manager)
  const teamMemberComparisonData = useMemo(() => {
    const grouped = new Map();
    scopedTasks.forEach(t => {
      const name = cleanPersonName(t.assignedTo) || 'Unassigned';
      if (!grouped.has(name)) grouped.set(name, { total: 0, completed: 0 });
      const entry = grouped.get(name);
      entry.total += 1;
      if (t.status === 'COMPLETED') entry.completed += 1;
    });

    const sorted = [...grouped.entries()].sort((a, b) => b[1].total - a[1].total).slice(0, 8);
    const labels = sorted.map(([name]) => name);
    return {
      labels,
      datasets: [
        {
          label: 'Completion Rate (%)',
          data: sorted.map(([, v]) => (v.total > 0 ? Math.round((v.completed / v.total) * 100) : 0)),
          backgroundColor: '#2563eb',
          borderRadius: 6,
          barThickness: 26,
        },
      ],
    };
  }, [scopedTasks]);

  const employeeFilterOptions = useMemo(() => {
    const set = new Set();
    flattenUniqueTasks(scopedTasks).forEach(t => {
      const name = cleanPersonName(t.assignedTo);
      if (name) set.add(name);
    });
    return [...set].sort();
  }, [scopedTasks]);

  const dailySubmissionTaskIds = useMemo(() => {
    return new Set(
      scopedSubmissions
        .filter(s => !s.finalSubmission && s.taskId != null)
        .map(s => String(s.taskId))
    );
  }, [scopedSubmissions]);

  const displayTaskPool = useMemo(() => {
    const all = flattenUniqueTasks(scopedTasks);
    if (statusFilter === 'SUBTASKS') {
      return all.filter(t => Boolean(t.parentTaskId || t.parentId));
    }
    if (statusFilter === 'DAILY_SUBMISSIONS') {
      return all.filter(t => dailySubmissionTaskIds.has(String(t.id)));
    }
    if (statusFilter === 'PENDING_REVIEWS') {
      return all;
    }
    return scopedTasks;
  }, [scopedTasks, statusFilter, dailySubmissionTaskIds]);

  const pendingSubTaskIds = useMemo(() => {
    return new Set(
      scopedSubmissions
        .filter(s => s.status === 'SUBMITTED' && !s.finalSubmission && s.taskId != null)
        .map(s => String(s.taskId))
    );
  }, [scopedSubmissions]);

  // Filtered & Paginated Table Rows
  const tableTasks = useMemo(() => {
    return [...displayTaskPool]
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
      .filter(t => {
        if (statusFilter === 'OVERDUE') {
          if (!isTaskOverdue(t)) return false;
        } else if (statusFilter === 'PENDING_REVIEWS') {
          const isRev =
            t.status === 'IN_REVIEW' ||
            t.status === 'CHANGE_REQUESTED' ||
            pendingSubTaskIds.has(String(t.id));
          if (!isRev) return false;
        } else if (
          statusFilter !== 'ALL' &&
          statusFilter !== 'SUBTASKS' &&
          statusFilter !== 'DAILY_SUBMISSIONS'
        ) {
          if (t.status !== statusFilter) return false;
        }

        if (priorityFilter !== 'ALL' && normalizePriority(t.priority) !== priorityFilter) {
          return false;
        }

        if (assigneeFilter !== 'ALL' && cleanPersonName(t.assignedTo) !== assigneeFilter) {
          return false;
        }

        if (dueDateFilter) {
          const dStr = toLocalDateStr(t.dueDate);
          if (!dStr || dStr > dueDateFilter) return false;
        }

        if (!searchTerm.trim()) return true;
        const q = searchTerm.toLowerCase();
        return (
          t.title?.toLowerCase().includes(q) ||
          `t-${String(t.id).padStart(3, '0')}`.includes(q) ||
          String(t.id).includes(q) ||
          cleanPersonName(t.assignedTo).toLowerCase().includes(q) ||
          resolveDeptName(t).toLowerCase().includes(q) ||
          resolveBranchName(t).toLowerCase().includes(q)
        );
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayTaskPool, statusFilter, priorityFilter, assigneeFilter, dueDateFilter, searchTerm, branches, departments, pendingSubTaskIds]);

  const totalPages = Math.max(1, Math.ceil(tableTasks.length / pageSize));

  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [totalPages, currentPage]);

  const paginatedTasks = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return tableTasks.slice(start, start + pageSize);
  }, [tableTasks, currentPage, pageSize]);

  const toggleStatusFilter = (target, shouldScroll = false) => {
    setStatusFilter(prev => (prev === target && target !== 'ALL' ? 'ALL' : target));
    setCurrentPage(1);
    if (shouldScroll && typeof taskTableRef.current?.scrollIntoView === 'function') {
      requestAnimationFrame(() => {
        taskTableRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
      });
    }
  };

  const getPageNumbers = () => {
    if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
    const pages = [1];
    if (currentPage > 3) pages.push('...');
    const start = Math.max(2, currentPage - 1);
    const end = Math.min(totalPages - 1, currentPage + 1);
    for (let i = start; i <= end; i += 1) pages.push(i);
    if (currentPage < totalPages - 2) pages.push('...');
    pages.push(totalPages);
    return pages;
  };

  if (loading) return <LoadingSpinner message="Loading task dashboard…" />;

  const startItem = tableTasks.length === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const endItem   = Math.min(currentPage * pageSize, tableTasks.length);
  const hasTableFilters =
    statusFilter !== 'ALL' ||
    priorityFilter !== 'ALL' ||
    assigneeFilter !== 'ALL' ||
    Boolean(dueDateFilter) ||
    searchTerm.trim() !== '';

  const summaryCards = [
    {
      key: 'ALL',
      label: 'Total Tasks',
      value: roleMetrics.totalTasks ?? kpis.total,
      icon: <FaTasks />,
      accentBg: '#fdf2f8',
      accentColor: '#9d174d',
      sub: 'All authorized tasks',
    },
    {
      key: 'PENDING_APPROVAL',
      label: 'Pending Tasks',
      value: roleMetrics.pendingTasks ?? kpis.pending,
      icon: <FaClock />,
      accentBg: '#fef3c7',
      accentColor: '#d97706',
      sub: 'Awaiting acceptance',
    },
    {
      key: 'IN_PROGRESS',
      label: 'In Progress',
      value: roleMetrics.inProgressTasks ?? kpis.active,
      icon: <FaSpinner />,
      accentBg: '#dbeafe',
      accentColor: '#2563eb',
      sub: 'Active execution',
    },
    {
      key: 'COMPLETED',
      label: 'Completed',
      value: roleMetrics.completedTasks ?? kpis.completed,
      icon: <FaCheckCircle />,
      accentBg: '#dcfce7',
      accentColor: '#15803d',
      sub: `${roleMetrics.completionRate ?? kpis.completionRate}% complete`,
    },
    {
      key: 'OVERDUE',
      label: 'Overdue',
      value: roleMetrics.overdueTasks ?? kpis.overdue,
      icon: <FaExclamationTriangle />,
      accentBg: '#fee2e2',
      accentColor: '#dc2626',
      sub: 'Past due date',
    },
    {
      key: 'SUBTASKS',
      label: 'Subtasks',
      value: roleMetrics.subtasksCount ?? 0,
      icon: <FaSitemap />,
      accentBg: '#f3e8ff',
      accentColor: '#7c3aed',
      sub: 'Assigned subtasks',
    },
    {
      key: 'DAILY_SUBMISSIONS',
      label: 'Daily Submissions',
      value: roleMetrics.dailySubmissionsCount ?? 0,
      icon: <FaFileAlt />,
      accentBg: '#ecfeff',
      accentColor: '#0891b2',
      sub: 'Logged daily updates',
    },
    {
      key: 'PENDING_REVIEWS',
      label: 'Pending Reviews',
      value: roleMetrics.pendingReviews ?? kpis.pendingReviews,
      icon: <FaClipboardCheck />,
      accentBg: '#ffedd5',
      accentColor: '#ea580c',
      sub: 'Awaiting review',
    },
  ];

  return (
    <div className="tm-page tm-page--compact">
      {/* Compact Header */}
      <div className="tm-exec-hero">
        <div className="tm-header-left">
          <div className="tm-header-icon">
            <FaChartBar />
          </div>
          <div>
            <h1 className="tm-title">Task Management</h1>
            <p className="tm-subtitle">
              <span className="tm-role-pill">{userRole}</span>
              <span className={`tm-health-pill ${kpis.overdue === 0 ? 'tm-health-pill--ok' : 'tm-health-pill--warn'}`}>
                {kpis.completionRate}% Complete · {kpis.overdue} Overdue
              </span>
            </p>
          </div>
        </div>

        <div className="tm-header-actions">
          <button
            type="button"
            className="tm-btn tm-btn-secondary"
            onClick={loadDashboardData}
            title="Refresh tasks"
          >
            <FaSyncAlt size={11} /> Refresh
          </button>
          <button
            type="button"
            className="tm-btn tm-btn-secondary"
            onClick={() => setShowAnalytics(prev => !prev)}
          >
            <FaChartBar size={11} /> {showAnalytics ? 'Hide Charts' : 'Analytics'}
          </button>
          {canCreate && (
            <button
              type="button"
              className="tm-btn tm-btn-primary"
              onClick={() => navigate('/CreateTask')}
            >
              <FaPlus size={11} /> Create Task
            </button>
          )}
        </div>
      </div>

      <TaskModuleNav user={currentUser} badgesOverride={navBadges} />

      {loadError && (
        <div className="tm-alert tm-alert--danger" style={{ marginBottom: 14 }}>
          <div className="tm-alert-text">
            <FaExclamationTriangle size={14} color="#dc2626" />
            <span>{loadError}</span>
          </div>
          <button type="button" className="tm-btn tm-btn-secondary tm-btn-sm" onClick={loadDashboardData}>
            Retry
          </button>
        </div>
      )}

      {/* Role-Based Organizational Filter Strip (Admin / HR / Manager) */}
      {!isEmployee && (branchOptions.length > 0 || deptOptions.length > 0 || (isAdmin && managerOptions.length > 0)) && (
        <div className="tm-filter-bar">
          <span className="tm-filter-label">
            <FaBuilding size={12} color="var(--tm-primary)" /> {isManager ? 'Team Scope' : 'Scope Filter'}
          </span>

          {isManager && branchOptions.length <= 1 && deptOptions.length <= 1 ? (
            <span className="tm-role-pill">
              {deptOptions[0]?.[1] || branchOptions[0]?.[1] || 'My Team'}
            </span>
          ) : (
            <>
              {branchOptions.length > 0 && (
                <select
                  className="tm-select tm-select--compact"
                  value={selectedBranch}
                  onChange={e => { setSelectedBranch(e.target.value); setSelectedDept('ALL'); setSelectedManager('ALL'); setCurrentPage(1); }}
                >
                  <option value="ALL">All Branches ({branchOptions.length})</option>
                  {branchOptions.map(([id, name]) => (
                    <option key={id} value={id}>{name}</option>
                  ))}
                </select>
              )}

              {deptOptions.length > 0 && (
                <select
                  className="tm-select tm-select--compact"
                  value={selectedDept}
                  onChange={e => { setSelectedDept(e.target.value); setSelectedManager('ALL'); setCurrentPage(1); }}
                >
                  <option value="ALL">All Departments ({deptOptions.length})</option>
                  {deptOptions.map(([id, name]) => (
                    <option key={id} value={id}>{name}</option>
                  ))}
                </select>
              )}

              {isAdmin && managerOptions.length > 0 && (
                <select
                  className="tm-select tm-select--compact"
                  value={selectedManager}
                  onChange={e => { setSelectedManager(e.target.value); setCurrentPage(1); }}
                >
                  <option value="ALL">All Assigners / Managers</option>
                  {managerOptions.map(([id, name]) => (
                    <option key={id} value={id}>{name}</option>
                  ))}
                </select>
              )}

              {(selectedBranch !== 'ALL' || selectedDept !== 'ALL' || selectedManager !== 'ALL') && (
                <button
                  type="button"
                  className="tm-btn tm-btn-ghost tm-btn-sm"
                  onClick={() => { setSelectedBranch('ALL'); setSelectedDept('ALL'); setSelectedManager('ALL'); setCurrentPage(1); }}
                >
                  Reset Scope
                </button>
              )}
            </>
          )}
        </div>
      )}

      {/* Overdue Alert Banner */}
      {kpis.overdue > 0 && (
        <div className="tm-alert tm-alert--danger">
          <div className="tm-alert-text">
            <FaExclamationTriangle size={14} color="#dc2626" />
            <span>{kpis.overdue} overdue task{kpis.overdue !== 1 ? 's' : ''} require attention.</span>
          </div>
          <button
            type="button"
            className="tm-btn tm-btn-secondary tm-btn-sm"
            style={{ borderColor: '#fca5a5', color: '#dc2626' }}
            onClick={() => toggleStatusFilter('OVERDUE')}
          >
            {statusFilter === 'OVERDUE' ? 'Show All Tasks' : 'Filter Overdue'}
          </button>
        </div>
      )}

      {/* 4x2 Compact Dashboard Summary Cards */}
      <div className="tm-kpi-grid tm-kpi-grid--compact tm-kpi-grid--8">
        {summaryCards.map(card => (
          <KpiCard
            key={card.key}
            label={card.label}
            value={card.value}
            icon={card.icon}
            accentBg={card.accentBg}
            accentColor={card.accentColor}
            sub={card.sub}
            active={statusFilter === card.key}
            onClick={() => toggleStatusFilter(card.key, true)}
          />
        ))}
      </div>

      {/* Collapsible Analytics Row */}
      {showAnalytics && (
      <div className="tm-charts-grid tm-charts-grid--compact tm-animate-section">
        {/* Status Donut Chart */}
        <div className="tm-chart-card tm-chart-card--compact tm-chart-card--elevated">
          <div className="tm-chart-head">
            <h3 className="tm-chart-title">Task Status Distribution</h3>
            <span className="tm-chart-sub">Click status to filter</span>
          </div>

          {kpis.total === 0 ? (
            <div className="tm-chart-empty" style={{ padding: '28px 16px' }}>
              No tasks available for distribution chart.
            </div>
          ) : (
            <div className="tm-donut-split">
              <div className="tm-donut-ring">
                <Doughnut
                  data={donutData}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    cutout: '72%',
                    animation: {
                      duration: 900,
                      easing: 'easeOutQuart',
                      animateRotate: true,
                      animateScale: true,
                    },
                    onClick: (_, elements) => {
                      if (elements?.length > 0) {
                        const clickedStatus = STATUS_DONUT_ORDER[elements[0].index];
                        if (clickedStatus) toggleStatusFilter(clickedStatus);
                      }
                    },
                    plugins: {
                      legend: { display: false },
                      tooltip: {
                        backgroundColor: '#0f172a',
                        padding: 9,
                        cornerRadius: 8,
                      },
                    },
                  }}
                />
                <div className="tm-donut-center">
                  <div className="tm-donut-total">{kpis.total}</div>
                  <div className="tm-donut-caption">Total</div>
                </div>
              </div>

              <div className="tm-donut-legend">
                {STATUS_DONUT_ORDER.map((st, idx) => {
                  const meta = STATUS_META[st];
                  const count = donutData.datasets[0]?.data[idx] || 0;
                  const pct = kpis.total > 0 ? Math.round((count / kpis.total) * 100) : 0;
                  return (
                    <button
                      key={st}
                      type="button"
                      className={`tm-donut-legend-row ${statusFilter === st ? 'active' : ''}`}
                      onClick={() => toggleStatusFilter(st)}
                    >
                      <span className="tm-donut-legend-left">
                        <span className="tm-donut-legend-dot" style={{ background: meta.chartColor }} />
                        <span>{meta.label}</span>
                      </span>
                      <span className="tm-donut-legend-val">{count} ({pct}%)</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="tm-exec-completion-bar">
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, marginBottom: 4 }}>
              <span style={{ fontWeight: 600, color: 'var(--tm-text-secondary)' }}>Overall Completion Progress</span>
              <span style={{ fontWeight: 700, color: '#16a34a' }}>{kpis.completionRate}%</span>
            </div>
            <div className="tm-progress-track">
              <div className="tm-progress-fill tm-progress-fill--done" style={{ width: `${kpis.completionRate}%` }} />
            </div>
          </div>

          <div className="tm-overdue-foot tm-overdue-foot--compact">
            <span>Overdue Tasks (Derived Condition)</span>
            <strong>{kpis.overdue}</strong>
          </div>
        </div>

        {/* Right Card: Employee Submissions & Feedback / Admin Branch / Manager Team / HR Dept */}
        {isEmployee ? (
          <div className="tm-chart-card tm-chart-card--compact tm-chart-card--elevated">
            <div className="tm-chart-head">
              <h3 className="tm-chart-title">
                <FaFileAlt size={13} color="var(--tm-primary)" /> My Daily Submissions &amp; Manager Feedback
              </h3>
              <button
                type="button"
                className="tm-link-chip"
                onClick={() => navigate('/DailyWork', { state: { tab: 'reports' } })}
              >
                Daily Work <FaArrowRight size={9} />
              </button>
            </div>

            <div className="tm-mini-stats-grid" style={{ marginBottom: 12 }}>
              <div className="tm-mini-stat">
                <div className="tm-mini-stat-label">Submissions</div>
                <div className="tm-mini-stat-val">{scopedSubmissions.length}</div>
              </div>
              <div className="tm-mini-stat">
                <div className="tm-mini-stat-label">Approved</div>
                <div className="tm-mini-stat-val" style={{ color: '#16a34a' }}>
                  {scopedSubmissions.filter(s => s.status === 'APPROVED').length}
                </div>
              </div>
              <div className="tm-mini-stat">
                <div className="tm-mini-stat-label">Awaiting Review</div>
                <div className="tm-mini-stat-val" style={{ color: '#d97706' }}>
                  {scopedSubmissions.filter(s => s.status === 'SUBMITTED').length}
                </div>
              </div>
            </div>

            {scopedSubmissions.length === 0 ? (
              <div className="tm-chart-empty" style={{ padding: '24px 16px' }}>
                No daily submissions yet. Open Daily Work to log today&apos;s progress.
              </div>
            ) : (
              <div className="tm-emp-feedback-list">
                {scopedSubmissions.slice(0, 4).map(sub => {
                  const rev = parseReview(sub.reviewComment);
                  const badgeStyle =
                    sub.status === 'APPROVED'
                      ? { bg: '#dcfce7', color: '#166534' }
                      : sub.status === 'REJECTED'
                        ? { bg: '#fee2e2', color: '#991b1b' }
                        : { bg: '#fef3c7', color: '#92400e' };
                  return (
                    <div
                      key={sub.id}
                      className="tm-emp-feedback-row"
                      onClick={() => sub.taskId && navigate('/TaskDetail', { state: { taskId: sub.taskId } })}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--tm-text-primary)' }}>
                          {sub.taskId ? `T-${String(sub.taskId).padStart(3, '0')} · ` : ''}
                          {sub.taskTitle || 'Daily Progress'}
                        </span>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          {rev.rating && (
                            <span className="tm-mini-tag" style={{ background: '#eff6ff', color: '#1d4ed8', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                              <FaStar size={8} /> {rev.rating}
                            </span>
                          )}
                          <span className="tm-mini-tag" style={{ background: badgeStyle.bg, color: badgeStyle.color }}>
                            {sub.status}
                          </span>
                        </div>
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--tm-text-muted)', marginTop: 2 }}>
                        {sub.submissionDate || toLocalDateStr(sub.submittedAt)} · Progress {sub.progressPercent ?? 0}%
                        {sub.hoursSpent != null ? ` · ${sub.hoursSpent}h` : ''}
                      </div>
                      {(rev.feedback || sub.reviewedBy) && (
                        <div style={{ fontSize: 12, color: 'var(--tm-text-secondary)', marginTop: 4, display: 'flex', alignItems: 'center', gap: 5 }}>
                          <FaUserCheck size={10} color="var(--tm-primary)" />
                          <span>
                            {sub.reviewedBy ? `${cleanPersonName(sub.reviewedBy)}: ` : ''}
                            {rev.feedback || 'Reviewed'}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
        <div className="tm-chart-card tm-chart-card--compact tm-chart-card--elevated">
          <div className="tm-chart-head">
            <h3 className="tm-chart-title">
              <FaSitemap size={13} color="var(--tm-primary)" />
              {isAdmin && selectedBranch === 'ALL'
                ? 'Branch-Wise Task Performance'
                : isManager
                  ? 'Team Member Completion Rate (%)'
                  : 'Department Completion Rate (%)'}
            </h3>
            <span className="tm-chart-sub">
              {isAdmin && selectedBranch === 'ALL'
                ? 'Click a branch bar to drill down'
                : isManager
                  ? 'Click a bar to filter member tasks'
                  : 'Click a department bar to filter'}
            </span>
          </div>

          {scopedTasks.length === 0 ? (
            <div className="tm-chart-empty" style={{ padding: '28px 16px' }}>
              No task records available for comparison.
            </div>
          ) : (
            <div className="tm-chart-box tm-chart-box--compact">
              {isAdmin && selectedBranch === 'ALL' ? (
                <Bar
                  data={branchComparisonData}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    animation: {
                      duration: 850,
                      easing: 'easeOutQuart',
                      delay: (ctx) => ctx.dataIndex * 55 + ctx.datasetIndex * 70,
                    },
                    onClick: (_, elements) => {
                      if (elements?.length > 0) {
                        const branchName = branchComparisonData.labels[elements[0].index];
                        const match = branchOptions.find(([, name]) => name === branchName);
                        if (match) {
                          setSelectedBranch(prev => (prev === match[0] ? 'ALL' : match[0]));
                          setSelectedDept('ALL');
                          setSelectedManager('ALL');
                          setCurrentPage(1);
                        }
                      }
                    },
                    plugins: {
                      legend: {
                        position: 'top',
                        align: 'end',
                        labels: {
                          boxWidth: 9,
                          usePointStyle: true,
                          pointStyle: 'circle',
                          padding: 12,
                          font: { size: 11, family: 'DM Sans, sans-serif' },
                        },
                      },
                      tooltip: {
                        backgroundColor: '#0f172a',
                        padding: 9,
                        cornerRadius: 8,
                      },
                    },
                    scales: {
                      x: {
                        grid: { display: false },
                        ticks: { font: { size: 11 } },
                      },
                      y: {
                        beginAtZero: true,
                        grid: { color: '#f1f5f9' },
                        border: { display: false },
                        ticks: { precision: 0, font: { size: 11 } },
                      },
                    },
                  }}
                />
              ) : isManager ? (
                <Bar
                  data={teamMemberComparisonData}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    animation: {
                      duration: 850,
                      easing: 'easeOutQuart',
                      delay: (ctx) => ctx.dataIndex * 55,
                    },
                    onClick: (_, elements) => {
                      if (elements?.length > 0) {
                        const memberName = teamMemberComparisonData.labels[elements[0].index];
                        if (memberName) {
                          setSearchTerm(prev => (prev === memberName ? '' : memberName));
                          setCurrentPage(1);
                        }
                      }
                    },
                    plugins: {
                      legend: { display: false },
                      tooltip: {
                        backgroundColor: '#0f172a',
                        padding: 9,
                        cornerRadius: 8,
                        callbacks: {
                          label: ctx => `Completion Rate: ${ctx.parsed.y}%`,
                        },
                      },
                    },
                    scales: {
                      x: {
                        grid: { display: false },
                        ticks: { font: { size: 11 } },
                      },
                      y: {
                        beginAtZero: true,
                        max: 100,
                        grid: { color: '#f1f5f9' },
                        border: { display: false },
                        ticks: { callback: v => `${v}%`, font: { size: 11 } },
                      },
                    },
                  }}
                />
              ) : (
                <Bar
                  data={deptComparisonData}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    animation: {
                      duration: 850,
                      easing: 'easeOutQuart',
                      delay: (ctx) => ctx.dataIndex * 55,
                    },
                    onClick: (_, elements) => {
                      if (elements?.length > 0) {
                        const deptName = deptComparisonData.labels[elements[0].index];
                        const match = deptOptions.find(([, name]) => name === deptName);
                        if (match) {
                          setSelectedDept(prev => (prev === match[0] ? 'ALL' : match[0]));
                          setSelectedManager('ALL');
                          setCurrentPage(1);
                        }
                      }
                    },
                    plugins: {
                      legend: { display: false },
                      tooltip: {
                        backgroundColor: '#0f172a',
                        padding: 9,
                        cornerRadius: 8,
                        callbacks: {
                          label: ctx => `Completion Rate: ${ctx.parsed.y}%`,
                        },
                      },
                    },
                    scales: {
                      x: {
                        grid: { display: false },
                        ticks: { font: { size: 11 } },
                      },
                      y: {
                        beginAtZero: true,
                        max: 100,
                        grid: { color: '#f1f5f9' },
                        border: { display: false },
                        ticks: { callback: v => `${v}%`, font: { size: 11 } },
                      },
                    },
                  }}
                />
              )}
            </div>
          )}
        </div>
        )}
      </div>
      )}

      {/* Paginated Tasks Overview Table */}
      <div className="tm-card tm-animate-section tm-animate-section--delay" ref={taskTableRef}>
        <div className="tm-card-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <h3 className="tm-card-title">
              {statusFilter === 'ALL' ? 'Tasks' : `${summaryCards.find(c => c.key === statusFilter)?.label || 'Filtered Tasks'}`}
            </h3>
            <span className="tm-count-badge">
              {tableTasks.length}
            </span>
            <button
              type="button"
              className="tm-link-chip"
              onClick={() => navigate('/TaskList', {
                state: {
                  status: ['SUBTASKS', 'DAILY_SUBMISSIONS', 'PENDING_REVIEWS'].includes(statusFilter)
                    ? 'ALL'
                    : statusFilter,
                  onlySubtasks: statusFilter === 'SUBTASKS',
                  priority: priorityFilter,
                  branch: selectedBranch,
                  department: selectedDept,
                },
              })}
            >
              Open Directory <FaArrowRight size={9} />
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div className="tm-search-wrap">
              <FaSearch className="tm-search-icon" />
              <input
                type="text"
                className="tm-input"
                placeholder="Search tasks..."
                value={searchTerm}
                onChange={e => { setSearchTerm(e.target.value); setCurrentPage(1); }}
              />
            </div>

            {!isEmployee && employeeFilterOptions.length > 0 && (
              <select
                className="tm-select tm-select--compact"
                value={assigneeFilter}
                onChange={e => { setAssigneeFilter(e.target.value); setCurrentPage(1); }}
                aria-label="Filter by employee"
              >
                <option value="ALL">All Employees</option>
                {employeeFilterOptions.map(empName => (
                  <option key={empName} value={empName}>{empName}</option>
                ))}
              </select>
            )}

            <select
              className="tm-select tm-select--compact"
              value={priorityFilter}
              onChange={e => { setPriorityFilter(e.target.value); setCurrentPage(1); }}
              aria-label="Filter by priority"
            >
              <option value="ALL">All Priorities</option>
              {['Critical', 'High', 'Medium', 'Low'].map(p => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>

            <select
              className="tm-select tm-select--compact"
              value={statusFilter}
              onChange={e => { setStatusFilter(e.target.value); setCurrentPage(1); }}
              aria-label="Filter by status"
            >
              <option value="ALL">All Statuses</option>
              <option value="PENDING_APPROVAL">Pending Approval</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="IN_REVIEW">In Review</option>
              <option value="CHANGE_REQUESTED">Change Requested</option>
              <option value="COMPLETED">Completed</option>
              <option value="OVERDUE">Overdue Only</option>
              <option value="SUBTASKS">Subtasks</option>
              <option value="DAILY_SUBMISSIONS">Daily Submissions</option>
              <option value="PENDING_REVIEWS">Pending Reviews</option>
            </select>

            <input
              type="date"
              className="tm-input"
              style={{ height: 30, fontSize: 12, padding: '0 8px' }}
              value={dueDateFilter}
              onChange={e => { setDueDateFilter(e.target.value); setCurrentPage(1); }}
              title="Filter tasks due on or before date"
              aria-label="Filter by due date"
            />

            {hasTableFilters && (
              <button
                type="button"
                className="tm-btn tm-btn-ghost tm-btn-sm"
                onClick={() => {
                  setStatusFilter('ALL');
                  setPriorityFilter('ALL');
                  setAssigneeFilter('ALL');
                  setDueDateFilter('');
                  setSearchTerm('');
                  setCurrentPage(1);
                }}
              >
                Reset
              </button>
            )}
          </div>
        </div>

        <div className="tm-table-scroll">
          {paginatedTasks.length > 0 ? (
            <table className="tm-table tm-table--medium">
              <thead>
                <tr>
                  <th>Task Name</th>
                  <th>Assigned To</th>
                  <th>Priority</th>
                  <th>Due Date</th>
                  <th>Progress</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'center' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {paginatedTasks.map(t => {
                  const overdueFlag = isTaskOverdue(t);
                  const pct = t.progress || 0;
                  const subCount = Array.isArray(t.subtasks) ? t.subtasks.length : 0;
                  return (
                    <tr key={t.id} className="tm-tr-clickable" onClick={() => setDrawerTaskId(t.id)}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span className="tm-id-badge">T-{String(t.id).padStart(3, '0')}</span>
                          <span className="tm-cell-title">{t.title}</span>
                        </div>
                        <div className="tm-cell-sub" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 2 }}>
                          <span>{resolveBranchName(t)} · {resolveDeptName(t)}</span>
                          {subCount > 0 && <span>· {subCount} subtask{subCount > 1 ? 's' : ''}</span>}
                          {t.hasApprovedLeaveOverlap && (
                            <span style={{ color: '#b45309', fontWeight: 600 }}>
                              · {t.approvedLeaveOverlapSummary || 'Leave Overlap'}
                            </span>
                          )}
                        </div>
                      </td>
                      <td style={{ color: 'var(--tm-text-secondary)', whiteSpace: 'nowrap' }}>
                        <div className="tm-emp-cell">
                          <span className="tm-emp-avatar tm-emp-avatar--xs">
                            {getInitials(cleanPersonName(t.assignedTo) || 'U')}
                          </span>
                          <span>{cleanPersonName(t.assignedTo) || 'Unassigned'}</span>
                        </div>
                      </td>
                      <td>
                        <PriorityBadge priority={t.priority} />
                      </td>
                      <td>
                        <span className={`tm-cell-date ${overdueFlag ? 'tm-cell-date--overdue' : ''}`}>
                          <FaCalendarAlt size={10} />
                          {(() => {
                            if (!t.dueDate) return '—';
                            const d = Array.isArray(t.dueDate)
                              ? new Date(t.dueDate[0], (t.dueDate[1] || 1) - 1, t.dueDate[2] || 1)
                              : new Date(t.dueDate);
                            return Number.isNaN(d.getTime())
                              ? '—'
                              : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
                          })()}
                        </span>
                      </td>
                      <td style={{ minWidth: 120 }}>
                        <div className="tm-progress-row">
                          <div className="tm-progress-track">
                            <div className={`tm-progress-fill ${pct >= 100 ? 'tm-progress-fill--done' : ''}`} style={{ width: `${pct}%` }} />
                          </div>
                          <span className="tm-progress-pct">{pct}%</span>
                        </div>
                      </td>
                      <td>
                        <StatusBadge status={t.status} />
                      </td>
                      <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button
                            type="button"
                            className="tm-icon-action tm-icon-action--primary"
                            onClick={e => { e.stopPropagation(); setDrawerTaskId(t.id); }}
                            title="View task details"
                          >
                            <FaEye size={12} />
                          </button>
                          {canUserEditTask(t, currentUser, scopedTeamEmployees) && (
                            <button
                              type="button"
                              className="tm-icon-action tm-icon-action--amber"
                              onClick={e => { e.stopPropagation(); navigate('/CreateTask', { state: { taskToEdit: t, isEditing: true } }); }}
                              title="Edit task"
                            >
                              <FaEdit size={11} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <div className="tm-table-empty">
              No tasks match the active filters.
            </div>
          )}
        </div>

        {tableTasks.length > 0 && (
          <div className="tm-pagination-bar">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="tm-pagination-info">
                Showing <strong>{startItem}</strong>–<strong>{endItem}</strong> of <strong>{tableTasks.length}</strong> tasks
              </span>
              <select
                className="tm-select tm-select--compact"
                value={pageSize}
                onChange={e => { setPageSize(Number(e.target.value)); setCurrentPage(1); }}
              >
                <option value={5}>5 / page</option>
                <option value={10}>10 / page</option>
                <option value={20}>20 / page</option>
                <option value={50}>50 / page</option>
              </select>
            </div>

            {totalPages > 1 && (
              <div className="tm-pagination-controls">
                <button type="button" className="tm-pg-btn" onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1}>
                  <FaChevronLeft size={10} />
                </button>
                {getPageNumbers().map((pg, idx) =>
                  pg === '...' ? (
                    <span key={`el-${idx}`} style={{ padding: '0 6px', fontSize: 12, color: 'var(--tm-text-muted)' }}>…</span>
                  ) : (
                    <button
                      key={pg}
                      type="button"
                      className={`tm-pg-btn ${pg === currentPage ? 'active' : ''}`}
                      onClick={() => setCurrentPage(pg)}
                    >
                      {pg}
                    </button>
                  )
                )}
                <button type="button" className="tm-pg-btn" onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages}>
                  <FaChevronRight size={10} />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {drawerTaskId && (
        <TaskDetailDrawer
          taskId={drawerTaskId}
          user={currentUser}
          onClose={() => setDrawerTaskId(null)}
          onOpenFullPage={(id) => {
            setDrawerTaskId(null);
            navigate('/TaskDetail', { state: { taskId: id } });
          }}
          onTaskUpdated={loadDashboardData}
        />
      )}
    </div>
  );
}