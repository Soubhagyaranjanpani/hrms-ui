import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import {
  FaTasks, FaBell, FaLock, FaSyncAlt
} from 'react-icons/fa';
import { taskApi } from './api/taskApi';
import {
  getRoleCapabilities,
  flattenEligibleAssignees,
  STATUS_OPTIONS,
  PRIORITY_OPTIONS,
} from './utils/taskUiHelpers';
import { getStoredUser, fetchScopedEmployeesPool } from '../../Task/taskScope';
import { TASK_UPDATED_EVENT, safeReadJson, unwrapResponse } from '../../Task/taskAccess';
import { API_ENDPOINTS, getAuthHeaders, extractArray } from '../../config/api.config';
import {
  inspectEmployeeScheduleOverlaps,
  calculateHolidayExtendedDeadline,
} from '../../utils/calendarPolicyUtils';
import { getRosterAssignments, getShiftSystemSettings } from '../../utils/rosterUtils';
import TaskDashboardOverview from './components/TaskDashboardOverview';
import TaskToolbar from './components/TaskToolbar';
import TaskListTable from './components/TaskListTable';
import TaskKanbanBoard from './components/TaskKanbanBoard';
import TaskCalendarView from './components/TaskCalendarView';
import TaskReportsView from './components/TaskReportsView';
import BulkCreateModal from './components/BulkCreateModal';
import TwoSideAssignModal from './components/TwoSideAssignModal';
import TaskDetailDrawer from './components/TaskDetailDrawer';
import DeadlineExtensionModal from './components/DeadlineExtensionModal';
import HolidayConflictModal from './components/HolidayConflictModal';
import { toast } from '../../components/Toast';
import WorkdayHubStrip from '../../components/WorkdayHubStrip';
import './taskClickUp.css';

const DEFAULT_FILTERS = {
  status: 'ALL',
  priority: 'ALL',
  assigneeId: 'ALL',
  departmentId: 'ALL',
  branchId: 'ALL',
  duePreset: 'ALL', // ALL | overdue | dueToday | dueThisWeek | unassigned | hasSubtasks
  includeClosed: true,
  onlySubtasks: false,
  includeDeleted: false,
};

const normalizeTabProp = (tab) => {
  if (tab === 'overview') return 'overview';
  if (tab === 'board') return 'board';
  if (tab === 'calendar') return 'calendar';
  if (tab === 'my') return 'my';
  if (tab === 'reports') return 'reports';
  return 'list';
};

export default function TaskWorkspacePage({ user, defaultTab = 'list' }) {
  const location = useLocation();
  const currentUser = user || getStoredUser();
  const { role, isAdmin, isHr, isManager, isEmployee, canManageTasks } = getRoleCapabilities(currentUser);

  // Navigation tabs: Overview | List | Board | Calendar | My Tasks | Reports
  const [activeNav, setActiveNav] = useState(() => normalizeTabProp(defaultTab));
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    setActiveNav(normalizeTabProp(defaultTab));
  }, [defaultTab]);

  // Honor URL search params (?tab=..., ?action=assign) from consolidated role sidebar
  useEffect(() => {
    const params = new URLSearchParams(location.search || '');
    const qTab = params.get('tab');
    const qAction = params.get('action');
    if (qTab) {
      setActiveNav(normalizeTabProp(qTab));
    }
    if (qAction === 'assign' && canManageTasks) {
      setActiveNav('list');
      setAssignModalOpen(true);
    }
  }, [location.search, canManageTasks]);

  // Honor dashboard KPI / chart click-through filters via React Router state
  useEffect(() => {
    const st = location.state;
    if (!st || typeof st !== 'object') return;
    if (st.taskId) {
      setDrawerTaskId(st.taskId);
    }
    if (st.scope === 'my') {
      setActiveNav('my');
    } else if (st.tab) {
      setActiveNav(normalizeTabProp(st.tab));
    } else if (st.status || st.priority || st.assigneeId || st.departmentId || st.branchId || st.onlySubtasks || st.overdue || st.duePreset) {
      setActiveNav('list');
    }
    setFilters((prev) => ({
      ...prev,
      status: st.status || prev.status,
      priority: st.priority || prev.priority,
      assigneeId: st.assigneeId != null ? String(st.assigneeId) : prev.assigneeId,
      departmentId: st.departmentId != null ? String(st.departmentId) : prev.departmentId,
      branchId: st.branchId != null ? String(st.branchId) : prev.branchId,
      onlySubtasks: typeof st.onlySubtasks === 'boolean' ? st.onlySubtasks : prev.onlySubtasks,
      duePreset: st.overdue ? 'overdue' : (st.duePreset || prev.duePreset),
      includeClosed: st.status === 'COMPLETED' || st.status === 'REJECTED' || st.status === 'CANCELLED' ? true : prev.includeClosed,
    }));
  }, [location.state]);

  // Reference data
  const [branches, setBranches] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [eligibleAssignees, setEligibleAssignees] = useState([]);
  const [allScopedEmployees, setAllScopedEmployees] = useState([]);

  // Dashboard data
  const [summary, setSummary] = useState(null);
  const [workload, setWorkload] = useState([]);
  const [recentActivity, setRecentActivity] = useState([]);
  const [upcoming, setUpcoming] = useState([]);
  const [dashLoading, setDashLoading] = useState(false);
  const [dashOnlyMine, setDashOnlyMine] = useState(() => isManager);

  // List / Board data (server-side pagination & filtering)
  const [tasksPage, setTasksPage] = useState({ content: [], page: 0, size: 10, totalElements: 0, totalPages: 0 });
  const [listLoading, setListLoading] = useState(false);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const [sortBy, setSortBy] = useState('createdAt,desc');
  const [groupBy, setGroupBy] = useState('none');
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [visibleColumns, setVisibleColumns] = useState({
    assignedBy: false,
    department: true,
    branch: false,
    estimatedHours: false,
    actualHours: false,
    tags: false,
    createdAt: false,
  });

  // Selection, drawers, modals, notifications, saved views
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [drawerTaskId, setDrawerTaskId] = useState(null);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [bulkCreateOpen, setBulkCreateOpen] = useState(false);
  const [bulkCreateParent, setBulkCreateParent] = useState(null);
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [savedViews, setSavedViews] = useState([]);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [pendingExtensions, setPendingExtensions] = useState([]);
  const [extModalOpen, setExtModalOpen] = useState(false);
  const [autoExtEnabled, setAutoExtEnabled] = useState(false);
  const [holidays, setHolidays] = useState([]);
  const [activePolicy, setActivePolicy] = useState(null);
  const [pendingHolidayConfirm, setPendingHolidayConfirm] = useState(null);
  const [holidaySubmitBusy, setHolidaySubmitBusy] = useState(false);
  const rosterMap = useMemo(() => getRosterAssignments(), []);
  const shiftSystemSettings = useMemo(() => getShiftSystemSettings(), []);

  const listAbortRef = useRef(null);
  const dashAbortRef = useRef(null);
  const lastEventRefreshRef = useRef(0);

  // Debounce search (300ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Load reference data once
  useEffect(() => {
    let active = true;
    const loadRefs = async () => {
      try {
        const headers = getAuthHeaders();
        const [b, d, assigneesGroups, empPool, views, holRes, polRes] = await Promise.all([
          !isEmployee ? taskApi.getBranches().catch(() => []) : Promise.resolve([]),
          !isEmployee ? taskApi.getDepartments().catch(() => []) : Promise.resolve([]),
          canManageTasks ? taskApi.getAssignableEmployees().catch(() => []) : Promise.resolve([]),
          !isEmployee
            ? fetchScopedEmployeesPool(currentUser, { includeAssigneesMeta: false, failClosed: !isAdmin }).catch(() => null)
            : Promise.resolve(null),
          taskApi.getSavedViews().catch(() => []),
          fetch(API_ENDPOINTS.GET_ALL_HOLIDAYS, { headers }).catch(() => null),
          fetch(API_ENDPOINTS.GET_ACTIVE_POLICY, { headers }).catch(() => null),
        ]);
        if (!active) return;
        setBranches(b || []);
        setDepartments(d || []);
        setEligibleAssignees(flattenEligibleAssignees(assigneesGroups));
        setAllScopedEmployees(empPool?.scopedEmployees || []);
        setSavedViews(views || []);
        if (holRes && holRes.ok) {
          const hJson = await safeReadJson(holRes);
          if (active) setHolidays(extractArray(hJson));
        }
        if (polRes && polRes.ok) {
          const pJson = await safeReadJson(polRes);
          const pol = unwrapResponse(pJson);
          if (active && pol && typeof pol === 'object') setActivePolicy(pol);
        }
      } catch {
        // ignore reference load issues
      }
    };
    loadRefs();
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, canManageTasks, isEmployee, isAdmin]);

  const loadNotifications = useCallback(async () => {
    try {
      const list = await taskApi.getNotifications(20);
      setNotifications(list || []);
      if (canManageTasks) {
        const [exts, pol] = await Promise.all([
          taskApi.getPendingDeadlineExtensions().catch(() => []),
          taskApi.getLeaveExtensionPolicy().catch(() => null),
        ]);
        setPendingExtensions(Array.isArray(exts) ? exts : []);
        if (pol && typeof pol.autoExtensionEnabled === 'boolean') {
          setAutoExtEnabled(pol.autoExtensionEnabled);
        }
      }
    } catch {
      // silent
    }
  }, [canManageTasks]);

  const loadDashboard = useCallback(async () => {
    if (dashAbortRef.current) {
      dashAbortRef.current.abort();
    }
    const controller = new AbortController();
    dashAbortRef.current = controller;
    setDashLoading(true);
    setLoadError('');
    try {
      const dashParams = dashOnlyMine ? { onlyMine: true } : {};
      try {
        const overview = await taskApi.getDashboardOverview(dashParams, controller.signal);
        if (overview && overview.summary) {
          setSummary(overview.summary);
          setWorkload(overview.workload || []);
          setRecentActivity(overview.recentActivity || []);
          setUpcoming(overview.upcomingDeadlines || []);
          return;
        }
      } catch (ovErr) {
        if (ovErr.name === 'AbortError') throw ovErr;
        if (ovErr.status !== 404 && ovErr.status !== 405) {
          // Fall back to individual endpoints if overview wasn't mocked or unavailable
        }
      }

      const [sum, wl, act, up] = await Promise.all([
        taskApi.getDashboardSummary(dashParams, controller.signal),
        taskApi.getDashboardWorkload(dashParams, controller.signal),
        taskApi.getRecentActivity(15, dashParams, controller.signal),
        taskApi.getUpcomingDeadlines(14, dashParams, controller.signal),
      ]);
      setSummary(sum);
      setWorkload(wl || []);
      setRecentActivity(act || []);
      setUpcoming(up || []);
    } catch (err) {
      if (err.name === 'AbortError') return;
      if (err.status === 404 || err.status === 405) {
        try {
          const raw = (isEmployee || dashOnlyMine) ? await taskApi.listMy(controller.signal) : await taskApi.listAll({}, controller.signal);
          const list = Array.isArray(raw) ? raw : [];
          const completed = list.filter((t) => t.status === 'COMPLETED').length;
          const pending = list.filter((t) => t.status === 'PENDING_APPROVAL').length;
          const inProg = list.filter((t) => t.status === 'IN_PROGRESS').length;
          const inRev = list.filter((t) => ['IN_REVIEW', 'CHANGE_REQUESTED'].includes(t.status)).length;
          const overdue = list.filter((t) => t.dueDate && new Date(t.dueDate) < new Date() && !['COMPLETED', 'REJECTED', 'DRAFT'].includes(t.status)).length;
          setSummary({
            totalTasks: list.length,
            pendingTasks: pending,
            inProgressTasks: inProg,
            completedTasks: completed,
            overdueTasks: overdue,
            pendingReviewTasks: inRev,
            subtasksCount: 0,
            completionRate: list.length ? Math.round((completed * 100) / list.length) : 0,
            draftTasks: list.filter((t) => t.status === 'DRAFT').length,
            rejectedTasks: list.filter((t) => t.status === 'REJECTED').length,
            statusBreakdown: { PENDING_APPROVAL: pending, IN_PROGRESS: inProg, IN_REVIEW: inRev, COMPLETED: completed },
          });
          setWorkload([]);
          setRecentActivity([]);
          setUpcoming([]);
          return;
        } catch {
          // fall through to error display
        }
      }
      setLoadError(err.message || 'Could not load task dashboard');
      toast.error('Dashboard Error', err.message);
    } finally {
      if (!controller.signal.aborted) {
        setDashLoading(false);
      }
    }
  }, [isEmployee, dashOnlyMine]);

  const loadTasks = useCallback(async () => {
    if (listAbortRef.current) {
      listAbortRef.current.abort();
    }
    const controller = new AbortController();
    listAbortRef.current = controller;
    setListLoading(true);
    setLoadError('');

    try {
      if (activeNav === 'my') {
        const myRaw = await taskApi.listMy(controller.signal);
        const searchLower = (debouncedSearch || '').trim().toLowerCase();
        const myFiltered = (Array.isArray(myRaw) ? myRaw : []).filter((t) => {
          if (filters.status !== 'ALL' && t.status !== filters.status) return false;
          if (filters.priority !== 'ALL' && String(t.priority || '').toUpperCase() !== String(filters.priority).toUpperCase()) return false;
          if (filters.onlySubtasks && !t.parentTaskId) return false;
          if (searchLower) {
            const hay = `${t.title || ''} ${t.taskCode || ''} ${t.description || ''}`.toLowerCase();
            if (!hay.includes(searchLower)) return false;
          }
          return true;
        });
        setTasksPage({
          content: myFiltered,
          page: 0,
          size: myFiltered.length || 10,
          totalElements: myFiltered.length,
          totalPages: 1,
        });
      } else {
        const queryParams = {
          page: activeNav === 'board' ? 0 : page,
          size: activeNav === 'board' ? 100 : pageSize,
          sort: sortBy,
          search: debouncedSearch || undefined,
          status: filters.status !== 'ALL' ? filters.status : undefined,
          priority: filters.priority !== 'ALL' ? filters.priority : undefined,
          assigneeId: filters.assigneeId !== 'ALL' ? filters.assigneeId : undefined,
          departmentId: filters.departmentId !== 'ALL' ? filters.departmentId : undefined,
          branchId: filters.branchId !== 'ALL' ? filters.branchId : undefined,
          includeClosed: filters.includeClosed,
          onlySubtasks: filters.onlySubtasks || undefined,
          includeDeleted: (isAdmin && filters.includeDeleted) || undefined,
          overdue: filters.duePreset === 'overdue' ? true : undefined,
          dueToday: filters.duePreset === 'dueToday' ? true : undefined,
          dueThisWeek: filters.duePreset === 'dueThisWeek' ? true : undefined,
          unassigned: filters.duePreset === 'unassigned' ? true : undefined,
          hasSubtasks: filters.duePreset === 'hasSubtasks' ? true : undefined,
        };
        try {
          const res = await taskApi.listPaged(queryParams, controller.signal);
          setTasksPage(res || { content: [], page: 0, size: pageSize, totalElements: 0, totalPages: 0 });
        } catch (pagedErr) {
          if (pagedErr.name === 'AbortError') throw pagedErr;
          // Fallback to /api/tasks or /api/tasks/my if /api/tasks/paged is unavailable on an older running backend
          if (pagedErr.status === 404 || pagedErr.status === 405) {
            const fallbackList = isEmployee
              ? await taskApi.listMy(controller.signal)
              : await taskApi.listAll({
                  status: filters.status !== 'ALL' ? filters.status : undefined,
                  priority: filters.priority !== 'ALL' ? filters.priority : undefined,
                  assigneeId: filters.assigneeId !== 'ALL' ? filters.assigneeId : undefined,
                  search: debouncedSearch || undefined,
                  includeClosed: filters.includeClosed,
                }, controller.signal);
            const arr = Array.isArray(fallbackList) ? fallbackList : [];
            setTasksPage({
              content: arr,
              page: 0,
              size: arr.length || pageSize,
              totalElements: arr.length,
              totalPages: 1,
            });
          } else {
            throw pagedErr;
          }
        }
      }
    } catch (err) {
      if (err.name === 'AbortError') return;
      setLoadError(err.message || 'Failed to load tasks');
      toast.error('Load Error', err.message);
    } finally {
      if (!controller.signal.aborted) {
        setListLoading(false);
      }
    }
  }, [activeNav, page, pageSize, sortBy, debouncedSearch, filters, isAdmin, isEmployee]);

  // Load initial data & react to tab changes
  useEffect(() => {
    loadNotifications();
    if (activeNav === 'overview') {
      loadDashboard();
    } else if (activeNav === 'list' || activeNav === 'board' || activeNav === 'my') {
      loadTasks();
    }
  }, [activeNav, loadDashboard, loadTasks, loadNotifications]);

  // Global task synchronization listener (updates immediately after task mutations)
  useEffect(() => {
    const onEvent = () => {
      const now = Date.now();
      if (now - lastEventRefreshRef.current < 300) {
        return;
      }
      lastEventRefreshRef.current = now;
      loadNotifications();
      if (activeNav === 'overview') loadDashboard();
      if (activeNav === 'list' || activeNav === 'board' || activeNav === 'my') loadTasks();
    };
    window.addEventListener(TASK_UPDATED_EVENT, onEvent);
    return () => {
      window.removeEventListener(TASK_UPDATED_EVENT, onEvent);
    };
  }, [activeNav, loadDashboard, loadTasks, loadNotifications]);

  const activeFilterCount = useMemo(() => {
    let c = 0;
    if (filters.status !== 'ALL') c++;
    if (filters.priority !== 'ALL') c++;
    if (filters.assigneeId !== 'ALL') c++;
    if (filters.departmentId !== 'ALL') c++;
    if (filters.branchId !== 'ALL') c++;
    if (filters.duePreset !== 'ALL') c++;
    if (filters.onlySubtasks) c++;
    if (filters.includeDeleted) c++;
    if (!filters.includeClosed) c++;
    return c;
  }, [filters]);

  const handleNavigateFilteredList = (filterPatch) => {
    const isManagerScopeMine = isManager && dashOnlyMine && currentUser?.id;
    setFilters({
      ...DEFAULT_FILTERS,
      ...(isManagerScopeMine ? { assigneeId: String(currentUser.id) } : {}),
      ...filterPatch,
    });
    setPage(0);
    setActiveNav('list');
  };

  const persistQuickCreate = async (payload) => {
    try {
      await taskApi.create(payload);
      toast.success(
        payload.status === 'DRAFT' ? 'Draft Saved' : 'Task Created',
        `"${payload.title}" saved in PostgreSQL`
      );
      await loadTasks();
      return true;
    } catch (err) {
      const msg = String(err?.message || 'Unable to create task');
      const isLeaveConflict = msg.toLowerCase().includes('approved leave');
      toast.error(isLeaveConflict ? 'Employee On Leave' : 'Create Failed', msg);
      return false;
    }
  };

  const handleQuickCreate = async (payload) => {
    const startStr = payload.startDate ? String(payload.startDate).slice(0, 10) : '';
    const dueStr = payload.dueDate ? String(payload.dueDate).slice(0, 10) : '';
    const checkStart = startStr || dueStr;
    const checkEnd = dueStr || startStr;

    if (checkStart && checkEnd && checkEnd >= checkStart) {
      const assigneeObj = payload.assignedToId
        ? eligibleAssignees.find((e) => String(e.id) === String(payload.assignedToId)) || null
        : null;
      const overlaps = inspectEmployeeScheduleOverlaps({
        employee: assigneeObj,
        startDate: checkStart,
        endDate: checkEnd,
        activePolicy,
        holidays,
        rosterMap,
        shiftSystemSettings,
      });

      if (overlaps.hasNonWorkingOverlap) {
        const ext = calculateHolidayExtendedDeadline({
          deadline: dueStr || startStr,
          holidayDates: overlaps.holidayDates,
          weeklyOffDates: overlaps.weeklyOffDates,
          employee: assigneeObj,
          holidays,
          activePolicy,
          rosterMap,
          shiftSystemSettings,
        });
        return new Promise((resolve) => {
          setPendingHolidayConfirm({
            payload,
            holidayDates: overlaps.holidayDates,
            weeklyOffDates: overlaps.weeklyOffDates,
            originalDeadline: dueStr || startStr,
            suggestedDeadline: ext.suggestedDeadline,
            extensionDays: ext.extensionDays,
            resolve,
          });
        });
      }
    }

    return persistQuickCreate(payload);
  };

  const handleInlineUpdate = async (task, patch) => {
    try {
      await taskApi.update(task.id, { ...patch, version: task.version });
      toast.success('Saved', `Updated "${task.title}"`);
      await loadTasks();
    } catch (err) {
      toast.error('Update Failed', err.message);
    }
  };

  const handleKanbanMove = async (task, targetStatus) => {
    if (isHr) {
      toast.warning('Read-Only', 'HR has view-only access');
      return;
    }
    const prevContent = tasksPage.content;
    // Optimistic update
    setTasksPage((prev) => ({
      ...prev,
      content: prev.content.map((t) => (t.id === task.id ? { ...t, status: targetStatus } : t)),
    }));
    try {
      if (task.status === 'COMPLETED' && targetStatus === 'IN_PROGRESS') {
        await taskApi.reopen(task.id, 'Reopened via Board');
      } else if (targetStatus === 'CANCELLED') {
        await taskApi.cancel(task.id, 'Cancelled via Board');
      } else if (targetStatus === 'IN_PROGRESS' && task.status === 'PENDING_APPROVAL') {
        await taskApi.accept(task.id);
      } else if (targetStatus === 'IN_REVIEW') {
        await taskApi.submit(task.id, { progress: task.reportedProgress ?? task.progress ?? 100 });
      } else if (targetStatus === 'COMPLETED') {
        await taskApi.approve(task.id, { comment: 'Approved via Board' });
      } else if (targetStatus === 'CHANGE_REQUESTED') {
        const reason = window.prompt('Enter reason for requesting changes:');
        if (!reason || !reason.trim()) {
          setTasksPage((prev) => ({ ...prev, content: prevContent }));
          return;
        }
        await taskApi.requestChanges(task.id, reason.trim());
      } else {
        await taskApi.updateStatus(task.id, targetStatus);
      }
      toast.success('Moved', `Task moved to ${targetStatus.replace(/_/g, ' ')}`);
      await loadTasks();
    } catch (err) {
      // Rollback on backend error
      setTasksPage((prev) => ({ ...prev, content: prevContent }));
      toast.error('Invalid Transition', err.message);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0 || deleteBusy) return;
    if (!window.confirm(`Soft-delete ${selectedIds.size} selected task(s) (move to Trash)?`)) return;
    setDeleteBusy(true);
    try {
      await taskApi.bulkDelete([...selectedIds]);
      toast.success('Deleted', `${selectedIds.size} task(s) moved to trash`);
      const deletedCount = selectedIds.size;
      setSelectedIds(new Set());
      if (page > 0 && tasksList.length <= deletedCount) {
        setPage((p) => Math.max(0, p - 1));
      } else {
        await loadTasks();
      }
    } catch (err) {
      toast.error('Delete Failed', err.message);
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleBulkPermanentDelete = async () => {
    if (selectedIds.size === 0 || deleteBusy) return;
    if (
      !window.confirm(
        `PERMANENTLY delete ${selectedIds.size} selected task(s) and all their reports, comments, and subtasks from PostgreSQL? This cannot be undone.`
      )
    ) {
      return;
    }
    setDeleteBusy(true);
    try {
      const res = await taskApi.bulkPermanentlyDelete([...selectedIds]);
      const count = res?.deletedCount ?? selectedIds.size;
      toast.success('Permanently Deleted', `${count} task(s) permanently removed from database`);
      const removedOnPage = selectedIds.size;
      setSelectedIds(new Set());
      if (page > 0 && tasksList.length <= removedOnPage) {
        setPage((p) => Math.max(0, p - 1));
      } else {
        await loadTasks();
      }
    } catch (err) {
      toast.error('Permanent Delete Failed', err.message);
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleEmptyTrash = async () => {
    if (!isAdmin || deleteBusy) return;
    if (
      !window.confirm(
        'PERMANENTLY delete ALL tasks in Trash (and their reports, submissions, comments, and subtasks) from PostgreSQL? This cannot be undone.'
      )
    ) {
      return;
    }
    setDeleteBusy(true);
    try {
      const res = await taskApi.emptyTrash();
      const count = res?.deletedCount ?? 0;
      toast.success('Trash Emptied', res?.message || `${count} trashed task(s) permanently deleted`);
      setSelectedIds(new Set());
      setPage(0);
      await loadTasks();
    } catch (err) {
      toast.error('Empty Trash Failed', err.message);
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleSaveView = async (name) => {
    try {
      const saved = await taskApi.saveView({
        name,
        viewType: activeNav.toUpperCase(),
        configJson: JSON.stringify({ filters, sortBy, groupBy, visibleColumns }),
      });
      setSavedViews((prev) => [saved, ...prev]);
      toast.success('View Saved', `"${name}" saved`);
    } catch (err) {
      toast.error('Save View Failed', err.message);
    }
  };

  const handleApplyView = (view) => {
    try {
      const cfg = JSON.parse(view.configJson || '{}');
      if (cfg.filters) setFilters({ ...DEFAULT_FILTERS, ...cfg.filters });
      if (cfg.sortBy) setSortBy(cfg.sortBy);
      if (cfg.groupBy) setGroupBy(cfg.groupBy);
      if (cfg.visibleColumns) setVisibleColumns(cfg.visibleColumns);
      setPage(0);
      setActiveNav('list');
    } catch {
      toast.error('Invalid View', 'Could not parse saved view configuration');
    }
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const tasksList = tasksPage.content || [];

  const navItems = [
    { id: 'overview', label: 'Overview' },
    { id: 'list', label: 'List' },
    { id: 'board', label: 'Board' },
    { id: 'calendar', label: 'Calendar' },
    { id: 'my', label: 'My Tasks' },
    ...(!isEmployee ? [{ id: 'reports', label: 'Reports' }] : []),
  ];

  const viewModeForToolbar =
    activeNav === 'board' ? 'board' : activeNav === 'calendar' ? 'calendar' : 'list';

  return (
    <div className="cu-ws">
      <WorkdayHubStrip activeModule="task" />
      {/* Header */}
      <div className="cu-header">
        <div className="cu-title-group">
          <span className="cu-title-icon">
            <FaTasks size={15} />
          </span>
          <div>
            <h1 className="cu-title">Task Workspace</h1>
            <div className="cu-subtitle">
              <span className="cu-role-badge">{role}</span>
              {isHr && (
                <span className="cu-readonly-badge">
                  <FaLock size={9} /> Read-Only Oversight
                </span>
              )}
              <span>Unified work management connected to PostgreSQL</span>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {/* Notifications Bell */}
          <div className="cu-popover-wrap">
            <button
              type="button"
              className="cu-btn cu-btn-outline"
              onClick={() => setNotifOpen((p) => !p)}
              aria-label="Task notifications"
            >
              <FaBell size={12} color={unreadCount > 0 ? '#DC2626' : '#64748B'} />
              {unreadCount > 0 && (
                <span className="cu-status-pill" style={{ background: '#DC2626', color: '#fff', padding: '1px 6px', fontSize: 11 }}>
                  {unreadCount}
                </span>
              )}
            </button>
            {notifOpen && (
              <div className="cu-popover" style={{ width: 320, maxHeight: 360, overflowY: 'auto' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 6px', borderBottom: '1px solid #E5E7EB', marginBottom: 6 }}>
                  <strong style={{ fontSize: 12.5 }}>Notifications</strong>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      className="cu-btn cu-btn-ghost cu-btn-sm"
                      onClick={async () => {
                        await taskApi.markAllNotificationsRead();
                        loadNotifications();
                      }}
                    >
                      Mark all read
                    </button>
                  )}
                </div>
                {notifications.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: '#64748B', padding: 10 }}>No notifications.</div>
                ) : (
                  notifications.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={async () => {
                        if (!n.isRead) await taskApi.markNotificationRead(n.id);
                        setNotifOpen(false);
                        setDrawerTaskId(n.taskId);
                        loadNotifications();
                      }}
                      style={{
                        width: '100%',
                        border: 'none',
                        background: n.isRead ? 'transparent' : '#FEF2F2',
                        borderRadius: 6,
                        padding: '7px 8px',
                        textAlign: 'left',
                        cursor: 'pointer',
                        marginBottom: 4,
                        fontSize: 12,
                      }}
                    >
                      <div style={{ fontWeight: n.isRead ? 500 : 600 }}>{n.title || n.notificationType}</div>
                      <div style={{ color: '#64748B' }}>{n.message}</div>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {canManageTasks && (
            <button
              type="button"
              className="cu-btn cu-btn-outline"
              style={
                pendingExtensions.length > 0
                  ? { borderColor: '#FDBA74', color: '#C2410C', background: '#FFF7ED' }
                  : undefined
              }
              onClick={() => {
                loadNotifications();
                setExtModalOpen(true);
              }}
            >
              Leave Extensions{pendingExtensions.length > 0 ? ` (${pendingExtensions.length})` : ''}
            </button>
          )}

          <button
            type="button"
            className="cu-btn cu-btn-outline"
            onClick={() => {
              if (activeNav === 'overview') loadDashboard();
              else loadTasks();
            }}
          >
            <FaSyncAlt size={11} /> Refresh
          </button>
        </div>
      </div>

      {/* Primary Workspace Navigation */}
      <nav className="cu-nav-tabs" aria-label="Task Workspace Views">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`cu-nav-tab ${activeNav === item.id ? 'active' : ''}`}
            onClick={() => setActiveNav(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {loadError && (
        <div
          style={{
            marginBottom: 12,
            padding: '10px 14px',
            borderRadius: 8,
            background: '#FEF2F2',
            border: '1px solid #FECACA',
            color: '#991B1B',
            fontSize: 13,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <span>{loadError}</span>
          <button
            type="button"
            className="cu-btn cu-btn-outline cu-btn-sm"
            onClick={() => (activeNav === 'overview' ? loadDashboard() : loadTasks())}
          >
            Retry
          </button>
        </div>
      )}

      {/* OVERVIEW */}
      {activeNav === 'overview' && (
        <TaskDashboardOverview
          summary={summary}
          workload={workload}
          recentActivity={recentActivity}
          upcoming={upcoming}
          loading={dashLoading}
          role={role}
          onlyMine={dashOnlyMine}
          onToggleOnlyMine={(val) => setDashOnlyMine(Boolean(val))}
          onNavigateFilteredList={handleNavigateFilteredList}
          onOpenTask={(id) => setDrawerTaskId(id)}
          onCreateTask={() => {
            setActiveNav('list');
            setQuickAddOpen(true);
          }}
        />
      )}

      {/* LIST / BOARD / CALENDAR / MY TASKS TOOLBAR */}
      {['list', 'board', 'calendar', 'my'].includes(activeNav) && (
        <>
          {activeNav !== 'calendar' && (
            <TaskToolbar
              canManageTasks={canManageTasks}
              searchInput={searchInput}
              onSearchChange={setSearchInput}
              showFilters={showFilters}
              onToggleFilters={() => setShowFilters((p) => !p)}
              activeFilterCount={activeFilterCount}
              groupBy={groupBy}
              onGroupByChange={setGroupBy}
              sortBy={sortBy}
              onSortByChange={(s) => {
                setSortBy(s);
                setPage(0);
              }}
              visibleColumns={visibleColumns}
              onToggleColumn={(k) =>
                setVisibleColumns((prev) => ({ ...prev, [k]: !prev[k] }))
              }
              viewMode={viewModeForToolbar}
              onViewModeChange={(mode) => setActiveNav(mode)}
              onAddTaskClick={() => {
                if (activeNav !== 'list') setActiveNav('list');
                setQuickAddOpen(true);
              }}
              onBulkCreateClick={() => {
                setBulkCreateParent(null);
                setBulkCreateOpen(true);
              }}
              onAssignTasksClick={() => setAssignModalOpen(true)}
              savedViews={savedViews}
              onApplyView={handleApplyView}
              onSaveCurrentView={handleSaveView}
              onResetFilters={() => {
                setFilters(DEFAULT_FILTERS);
                setSearchInput('');
                setDebouncedSearch('');
                setPage(0);
              }}
            />
          )}

          {/* Filter Bar */}
          {showFilters && activeNav !== 'calendar' && (
            <div className="cu-filter-bar">
              <select
                className="cu-select"
                value={filters.status}
                onChange={(e) => {
                  setFilters((p) => ({ ...p, status: e.target.value }));
                  setPage(0);
                }}
              >
                <option value="ALL">All Statuses</option>
                {STATUS_OPTIONS.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
                <option value="OVERDUE">Overdue</option>
                <option value="PENDING_REVIEW">Pending Review</option>
              </select>

              <select
                className="cu-select"
                value={filters.priority}
                onChange={(e) => {
                  setFilters((p) => ({ ...p, priority: e.target.value }));
                  setPage(0);
                }}
              >
                <option value="ALL">All Priorities</option>
                {PRIORITY_OPTIONS.map((p) => (
                  <option key={p.value} value={p.value}>{p.label}</option>
                ))}
              </select>

              {!isEmployee && (
                <>
                  <select
                    className="cu-select"
                    value={filters.branchId}
                    onChange={(e) => {
                      setFilters((p) => ({ ...p, branchId: e.target.value, departmentId: 'ALL', assigneeId: 'ALL' }));
                      setPage(0);
                    }}
                  >
                    <option value="ALL">All Branches</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>

                  <select
                    className="cu-select"
                    value={filters.departmentId}
                    onChange={(e) => {
                      setFilters((p) => ({ ...p, departmentId: e.target.value, assigneeId: 'ALL' }));
                      setPage(0);
                    }}
                  >
                    <option value="ALL">All Departments</option>
                    {departments
                      .filter((d) => filters.branchId === 'ALL' || String(d.branchId) === String(filters.branchId))
                      .map((d) => (
                        <option key={d.id} value={d.id}>{d.name}</option>
                      ))}
                  </select>

                  <select
                    className="cu-select"
                    value={filters.assigneeId}
                    onChange={(e) => {
                      setFilters((p) => ({ ...p, assigneeId: e.target.value }));
                      setPage(0);
                    }}
                  >
                    <option value="ALL">All Assignees</option>
                    {(eligibleAssignees.length > 0 ? eligibleAssignees : allScopedEmployees)
                      .filter((e) => filters.branchId === 'ALL' || e.branchId == null || String(e.branchId) === String(filters.branchId))
                      .filter((e) => filters.departmentId === 'ALL' || e.departmentId == null || String(e.departmentId) === String(filters.departmentId))
                      .map((e) => (
                        <option key={e.id} value={e.id}>{e.name}</option>
                      ))}
                  </select>
                </>
              )}

              <select
                className="cu-select"
                value={filters.duePreset}
                onChange={(e) => {
                  setFilters((p) => ({ ...p, duePreset: e.target.value }));
                  setPage(0);
                }}
              >
                <option value="ALL">Any Schedule</option>
                <option value="overdue">Overdue Only</option>
                <option value="dueToday">Due Today</option>
                <option value="dueThisWeek">Due This Week</option>
                <option value="unassigned">Unassigned</option>
                <option value="hasSubtasks">Has Subtasks</option>
              </select>

              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5 }}>
                <input
                  type="checkbox"
                  checked={filters.onlySubtasks}
                  onChange={(e) => {
                    setFilters((p) => ({ ...p, onlySubtasks: e.target.checked }));
                    setPage(0);
                  }}
                />
                <span>Subtasks Only</span>
              </label>

              {isAdmin && (
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5 }}>
                    <input
                      type="checkbox"
                      checked={filters.includeDeleted}
                      onChange={(e) => {
                        setFilters((p) => ({ ...p, includeDeleted: e.target.checked }));
                        setSelectedIds(new Set());
                        setPage(0);
                      }}
                    />
                    <span>Trash (Deleted)</span>
                  </label>
                  {filters.includeDeleted && tasksList.length > 0 && (
                    <button
                      type="button"
                      className="cu-btn cu-btn-outline cu-btn-sm"
                      style={{ color: '#DC2626', borderColor: '#FECACA' }}
                      disabled={deleteBusy}
                      onClick={handleEmptyTrash}
                    >
                      {deleteBusy ? 'Emptying…' : 'Empty Trash Permanently'}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {(activeNav === 'list' || activeNav === 'my') && (
            <TaskListTable
              tasks={tasksList}
              totalElements={tasksPage.totalElements}
              totalPages={tasksPage.totalPages}
              page={tasksPage.page}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={(sz) => {
                setPageSize(sz);
                setPage(0);
              }}
              loading={listLoading}
              groupBy={groupBy}
              visibleColumns={visibleColumns}
              canManageTasks={canManageTasks}
              eligibleAssignees={eligibleAssignees}
              selectedIds={selectedIds}
              onToggleSelect={(id) =>
                setSelectedIds((prev) => {
                  const next = new Set(prev);
                  if (next.has(id)) next.delete(id);
                  else next.add(id);
                  return next;
                })
              }
              onSelectAllPage={(pageTasks) => {
                const allSel = pageTasks.every((t) => selectedIds.has(t.id));
                setSelectedIds((prev) => {
                  const next = new Set(prev);
                  pageTasks.forEach((t) => (allSel ? next.delete(t.id) : next.add(t.id)));
                  return next;
                });
              }}
              onClearSelection={() => setSelectedIds(new Set())}
              onOpenDrawer={(id) => setDrawerTaskId(id)}
              onQuickCreate={handleQuickCreate}
              onInlineUpdate={handleInlineUpdate}
              onOpenAddSubtask={(parent) => {
                setBulkCreateParent(parent);
                setBulkCreateOpen(true);
              }}
              onDuplicate={async (id) => {
                try {
                  await taskApi.duplicate(id);
                  toast.success('Duplicated', 'Task copied as Draft');
                  loadTasks();
                } catch (err) {
                  toast.error('Duplicate Failed', err.message);
                }
              }}
              onDelete={async (t) => {
                if (deleteBusy) return;
                if (!window.confirm(`Move "${t.title}" to Trash?`)) return;
                setDeleteBusy(true);
                try {
                  await taskApi.deleteTask(t.id);
                  toast.success('Deleted', `"${t.title}" moved to trash`);
                  setSelectedIds((prev) => {
                    const next = new Set(prev);
                    next.delete(t.id);
                    return next;
                  });
                  if (page > 0 && tasksList.length <= 1) {
                    setPage((p) => Math.max(0, p - 1));
                  } else {
                    await loadTasks();
                  }
                } catch (err) {
                  toast.error('Delete Failed', err.message);
                } finally {
                  setDeleteBusy(false);
                }
              }}
              onPermanentDelete={async (t) => {
                if (deleteBusy) return;
                if (
                  !window.confirm(
                    `PERMANENTLY delete "${t.title}" and all its reports, comments, and subtasks from PostgreSQL? This cannot be undone.`
                  )
                ) {
                  return;
                }
                setDeleteBusy(true);
                try {
                  await taskApi.permanentlyDeleteTask(t.id);
                  toast.success('Permanently Deleted', `"${t.title}" permanently removed from database`);
                  setSelectedIds((prev) => {
                    const next = new Set(prev);
                    next.delete(t.id);
                    return next;
                  });
                  if (page > 0 && tasksList.length <= 1) {
                    setPage((p) => Math.max(0, p - 1));
                  } else {
                    await loadTasks();
                  }
                } catch (err) {
                  toast.error('Permanent Delete Failed', err.message);
                } finally {
                  setDeleteBusy(false);
                }
              }}
              onRestore={async (id) => {
                try {
                  await taskApi.restore(id);
                  toast.success('Restored', 'Task restored to active list');
                  loadTasks();
                } catch (err) {
                  toast.error('Restore Failed', err.message);
                }
              }}
              onBulkAssignSelected={() => setAssignModalOpen(true)}
              onBulkDeleteSelected={handleBulkDelete}
              onBulkPermanentDeleteSelected={handleBulkPermanentDelete}
              deleteBusy={deleteBusy}
              onLoadSubtasks={(parentId) => taskApi.getSubtasks(parentId)}
              quickAddOpen={quickAddOpen}
              onSetQuickAddOpen={setQuickAddOpen}
            />
          )}

          {activeNav === 'board' && (
            <TaskKanbanBoard
              tasks={tasksList}
              canManageTasks={canManageTasks}
              isReadOnly={isHr}
              onOpenDrawer={(id) => setDrawerTaskId(id)}
              onStatusMove={handleKanbanMove}
              onAddTaskInColumn={() => {
                setActiveNav('list');
                setQuickAddOpen(true);
              }}
            />
          )}

          {activeNav === 'calendar' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 10 }}>
                <div className="cu-view-switcher">
                  <button type="button" className="cu-view-btn" onClick={() => setActiveNav('list')}>List</button>
                  <button type="button" className="cu-view-btn" onClick={() => setActiveNav('board')}>Board</button>
                  <button type="button" className="cu-view-btn active" onClick={() => setActiveNav('calendar')}>Calendar</button>
                </div>
              </div>
              <TaskCalendarView
                departments={departments}
                employees={allScopedEmployees}
                onOpenDrawer={(id) => setDrawerTaskId(id)}
              />
            </>
          )}
        </>
      )}

      {/* REPORTS */}
      {activeNav === 'reports' && !isEmployee && (
        <TaskReportsView branches={branches} departments={departments} />
      )}

      {/* MODALS & DRAWER */}
      {bulkCreateOpen && (
        <BulkCreateModal
          eligibleAssignees={eligibleAssignees}
          parentTask={bulkCreateParent}
          onClose={() => {
            setBulkCreateOpen(false);
            setBulkCreateParent(null);
          }}
          onCreated={() => loadTasks()}
        />
      )}

      {assignModalOpen && (
        <TwoSideAssignModal
          tasks={tasksList}
          initialSelectedTaskIds={[...selectedIds]}
          eligibleAssignees={eligibleAssignees}
          departments={departments}
          branches={branches}
          onClose={() => setAssignModalOpen(false)}
          onAssigned={() => {
            setSelectedIds(new Set());
            loadTasks();
          }}
        />
      )}

      {extModalOpen && (
        <DeadlineExtensionModal
          extensions={pendingExtensions}
          autoExtensionEnabled={autoExtEnabled}
          isAdmin={isAdmin}
          onClose={() => setExtModalOpen(false)}
          onUpdated={() => {
            loadNotifications();
            loadTasks();
          }}
        />
      )}

      {drawerTaskId && (
        <TaskDetailDrawer
          taskId={drawerTaskId}
          user={currentUser}
          eligibleAssignees={eligibleAssignees}
          onClose={() => setDrawerTaskId(null)}
          onChanged={() => {
            if (activeNav === 'overview') loadDashboard();
            else loadTasks();
          }}
        />
      )}

      {pendingHolidayConfirm && (
        <HolidayConflictModal
          holidayDates={pendingHolidayConfirm.holidayDates}
          weeklyOffDates={pendingHolidayConfirm.weeklyOffDates}
          originalDeadline={pendingHolidayConfirm.originalDeadline}
          suggestedDeadline={pendingHolidayConfirm.suggestedDeadline}
          extensionDays={pendingHolidayConfirm.extensionDays}
          busy={holidaySubmitBusy}
          onExtendDeadline={async (newDeadline) => {
            const { payload, resolve } = pendingHolidayConfirm;
            setHolidaySubmitBusy(true);
            try {
              const targetDate = newDeadline || pendingHolidayConfirm.suggestedDeadline;
              const ok = await persistQuickCreate({
                ...payload,
                dueDate: `${targetDate}T18:00:00`,
              });
              setPendingHolidayConfirm(null);
              resolve(ok);
            } finally {
              setHolidaySubmitBusy(false);
            }
          }}
          onProceedAnyway={async () => {
            const { payload, resolve } = pendingHolidayConfirm;
            setHolidaySubmitBusy(true);
            try {
              const ok = await persistQuickCreate(payload);
              setPendingHolidayConfirm(null);
              resolve(ok);
            } finally {
              setHolidaySubmitBusy(false);
            }
          }}
          onCancel={() => {
            const { resolve } = pendingHolidayConfirm;
            setPendingHolidayConfirm(null);
            resolve(false);
          }}
        />
      )}
    </div>
  );
}
