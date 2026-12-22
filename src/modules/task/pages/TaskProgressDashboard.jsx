import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FaChartLine, FaTasks, FaClock, FaSpinner, FaCheckCircle,
  FaExclamationTriangle, FaClipboardCheck, FaFileAlt, FaPercentage,
  FaFilter, FaSyncAlt, FaThList, FaThLarge, FaLock, FaStar
} from 'react-icons/fa';
import { taskApi } from '../api/taskApi';
import { getRoleCapabilities, flattenEligibleAssignees } from '../utils/taskUiHelpers';
import { getStoredUser, fetchScopedEmployeesPool } from '../../../Task/taskScope';
import { TASK_UPDATED_EVENT, normalizeRole } from '../../../Task/taskAccess';
import TaskModuleNav from '../../../Task/TaskModuleNav';
import DashboardSummaryCards from '../components/shared/DashboardSummaryCards';
import TaskStatusChart from '../components/shared/TaskStatusChart';
import TaskProgressTable from '../components/shared/TaskProgressTable';
import TaskProgressCard from '../components/shared/TaskProgressCard';
import Pagination from '../components/shared/Pagination';
import { ErrorState, LoadingSkeleton, EmptyState } from '../components/shared/StateViews';
import {
  SearchInput,
  BranchFilter,
  DepartmentFilter,
  ManagerFilter,
  EmployeeFilter,
  StatusFilter,
  PriorityFilter,
  DateRangeFilter,
  ClearFiltersButton,
} from '../components/shared/FilterControls';
import TaskDetailDrawer from '../components/TaskDetailDrawer';
import { toast } from '../../../components/Toast';
import '../taskClickUp.css';

const DEFAULT_FILTERS = {
  branchId: 'ALL',
  departmentId: 'ALL',
  managerId: 'ALL',
  employeeId: 'ALL',
  status: 'ALL',
  priority: 'ALL',
  reviewStatus: 'ALL',
  overdue: 'ALL',
  progressBand: 'ALL',
  startDateFrom: '',
  startDateTo: '',
  dueDateFrom: '',
  dueDateTo: '',
};

const PROGRESS_BANDS = {
  ALL: {},
  ZERO: { minProgress: 0, maxProgress: 0 },
  LOW: { minProgress: 1, maxProgress: 25 },
  MID: { minProgress: 26, maxProgress: 75 },
  HIGH: { minProgress: 76, maxProgress: 99 },
  DONE: { minProgress: 100, maxProgress: 100 },
};

const toIso = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export default function TaskProgressDashboard({ user }) {
  const navigate = useNavigate();
  const currentUser = user || getStoredUser();
  const { role, isAdmin, isHr, isManager, isEmployee, canManageTasks, isReadOnly } =
    getRoleCapabilities(currentUser);

  const [days, setDays] = useState(14);
  const [onlyMine, setOnlyMine] = useState(false);
  const [viewMode, setViewMode] = useState('table'); // 'table' | 'cards'
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);

  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [page, setPage] = useState(0);
  const [size, setSize] = useState(10);
  const [sort, setSort] = useState('updatedAt,desc');

  const [branches, setBranches] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [scopedEmployees, setScopedEmployees] = useState([]);
  const [eligibleAssignees, setEligibleAssignees] = useState([]);

  const [summary, setSummary] = useState(null);
  const [pageData, setPageData] = useState({ content: [], page: 0, size: 10, totalElements: 0, totalPages: 0 });
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [listLoading, setListLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [drawerTaskId, setDrawerTaskId] = useState(null);

  const abortRef = useRef(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    let active = true;
    const loadRefs = async () => {
      try {
        const [b, d, pool, assignees] = await Promise.all([
          !isEmployee ? taskApi.getBranches().catch(() => []) : Promise.resolve([]),
          !isEmployee ? taskApi.getDepartments().catch(() => []) : Promise.resolve([]),
          !isEmployee
            ? fetchScopedEmployeesPool(currentUser, { includeAssigneesMeta: false, failClosed: !isAdmin }).catch(() => null)
            : Promise.resolve(null),
          canManageTasks ? taskApi.getAssignableEmployees().catch(() => []) : Promise.resolve([]),
        ]);
        if (!active) return;
        setBranches(b || []);
        setDepartments(d || []);
        setScopedEmployees(pool?.scopedEmployees || []);
        setEligibleAssignees(flattenEligibleAssignees(assignees));
      } catch {
        // non-fatal ref error
      }
    };
    loadRefs();
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, isAdmin, isEmployee, canManageTasks]);

  const filteredDepartments = useMemo(() => {
    if (filters.branchId === 'ALL') return departments;
    return departments.filter((d) => String(d.branchId ?? d.branch?.id ?? '') === String(filters.branchId));
  }, [departments, filters.branchId]);

  const managerOptions = useMemo(() => {
    return scopedEmployees.filter((e) => normalizeRole(e.roleName || e.role) === 'Manager');
  }, [scopedEmployees]);

  const employeeOptions = useMemo(() => {
    return scopedEmployees.filter((e) => {
      if (filters.branchId !== 'ALL' && String(e.branchId ?? '') !== String(filters.branchId)) return false;
      if (filters.departmentId !== 'ALL' && String(e.departmentId ?? '') !== String(filters.departmentId)) return false;
      if (filters.managerId !== 'ALL') {
        const mgrId = e.managerId ?? e.reportingManagerId ?? '';
        if (String(mgrId) !== String(filters.managerId) && String(e.id) !== String(filters.managerId)) return false;
      }
      return true;
    });
  }, [scopedEmployees, filters.branchId, filters.departmentId, filters.managerId]);

  const queryParams = useMemo(() => {
    const to = new Date();
    const from = new Date();
    from.setDate(to.getDate() - (days - 1));
    const band = PROGRESS_BANDS[filters.progressBand] || {};

    return {
      branchId: !isEmployee && filters.branchId !== 'ALL' ? filters.branchId : undefined,
      departmentId: !isEmployee && filters.departmentId !== 'ALL' ? filters.departmentId : undefined,
      managerId: (isAdmin || isHr) && filters.managerId !== 'ALL' ? filters.managerId : undefined,
      employeeId: !isEmployee && filters.employeeId !== 'ALL' ? filters.employeeId : undefined,
      status: filters.status !== 'ALL' ? filters.status : undefined,
      priority: filters.priority !== 'ALL' ? filters.priority : undefined,
      reviewStatus: filters.reviewStatus !== 'ALL' ? filters.reviewStatus : undefined,
      overdue: filters.overdue === 'TRUE' ? true : filters.overdue === 'FALSE' ? false : undefined,
      minProgress: band.minProgress,
      maxProgress: band.maxProgress,
      startDateFrom: filters.startDateFrom || undefined,
      startDateTo: filters.startDateTo || undefined,
      dueDateFrom: filters.dueDateFrom || undefined,
      dueDateTo: filters.dueDateTo || undefined,
      onlyMine: isManager && onlyMine ? true : undefined,
      search: debouncedSearch || undefined,
      from: toIso(from),
      to: toIso(to),
    };
  }, [days, filters, debouncedSearch, isEmployee, isAdmin, isHr, isManager, onlyMine]);

  const loadData = useCallback(async () => {
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setSummaryLoading(true);
    setListLoading(true);
    setLoadError('');

    try {
      const [sumRes, pagedRes] = await Promise.all([
        taskApi.getTaskProgressSummary(queryParams, controller.signal),
        taskApi.getTaskProgressPaged({ ...queryParams, page, size, sort }, controller.signal),
      ]);
      if (controller.signal.aborted) return;
      setSummary(sumRes || null);
      setPageData(pagedRes || { content: [], page: 0, size, totalElements: 0, totalPages: 0 });
    } catch (err) {
      if (err.name === 'AbortError') return;
      setLoadError(err.message || 'Failed to load task progress');
      toast.error('Task Progress', err.message || 'Failed to load task progress');
    } finally {
      if (!controller.signal.aborted) {
        setSummaryLoading(false);
        setListLoading(false);
      }
    }
  }, [queryParams, page, size, sort]);

  useEffect(() => {
    loadData();
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, [loadData]);

  useEffect(() => {
    const onUpdated = () => loadData();
    window.addEventListener(TASK_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(TASK_UPDATED_EVENT, onUpdated);
  }, [loadData]);

  const updateFilter = (key, value) => {
    setFilters((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'branchId') {
        next.departmentId = 'ALL';
        next.employeeId = 'ALL';
      } else if (key === 'departmentId' || key === 'managerId') {
        next.employeeId = 'ALL';
      }
      return next;
    });
    setPage(0);
  };

  const hasActiveFilters = useMemo(
    () =>
      Object.entries(filters).some(([, v]) => v !== 'ALL' && v !== '') ||
      debouncedSearch !== '' ||
      (isManager && onlyMine),
    [filters, debouncedSearch, isManager, onlyMine]
  );

  const clearFilters = () => {
    setFilters(DEFAULT_FILTERS);
    setSearchInput('');
    setDebouncedSearch('');
    setOnlyMine(false);
    setPage(0);
  };

  const kpiCards = [
    {
      key: 'total',
      label: 'Total Assigned Tasks',
      value: summary?.totalAssignedTasks ?? 0,
      sub: `${summary?.subtasksCount ?? 0} subtasks linked`,
      color: '#DC2626',
      bg: '#FEF2F2',
      icon: <FaTasks size={13} />,
      active: filters.status === 'ALL' && filters.overdue === 'ALL',
      onClick: () => {
        updateFilter('status', 'ALL');
        updateFilter('overdue', 'ALL');
      },
    },
    {
      key: 'notStarted',
      label: 'Not Started',
      value: summary?.notStartedTasks ?? 0,
      sub: 'Pending acceptance',
      color: '#D97706',
      bg: '#FEF3C7',
      icon: <FaClock size={13} />,
      active: filters.status === 'PENDING_APPROVAL',
      onClick: () => updateFilter('status', filters.status === 'PENDING_APPROVAL' ? 'ALL' : 'PENDING_APPROVAL'),
    },
    {
      key: 'inProgress',
      label: 'In Progress',
      value: summary?.inProgressTasks ?? 0,
      sub: 'Active execution',
      color: '#2563EB',
      bg: '#DBEAFE',
      icon: <FaSpinner size={13} />,
      active: filters.status === 'IN_PROGRESS',
      onClick: () => updateFilter('status', filters.status === 'IN_PROGRESS' ? 'ALL' : 'IN_PROGRESS'),
    },
    {
      key: 'completed',
      label: 'Completed Tasks',
      value: summary?.completedTasks ?? 0,
      sub: `${summary?.taskCompletionRate ?? 0}% completion rate`,
      color: '#16A34A',
      bg: '#DCFCE7',
      icon: <FaCheckCircle size={13} />,
      active: filters.status === 'COMPLETED',
      onClick: () => updateFilter('status', filters.status === 'COMPLETED' ? 'ALL' : 'COMPLETED'),
    },
    {
      key: 'overdue',
      label: 'Overdue Tasks',
      value: summary?.overdueTasks ?? 0,
      sub: 'Past deadline',
      color: '#B91C1C',
      bg: '#FEE2E2',
      icon: <FaExclamationTriangle size={13} />,
      active: filters.overdue === 'TRUE',
      onClick: () => updateFilter('overdue', filters.overdue === 'TRUE' ? 'ALL' : 'TRUE'),
    },
    {
      key: 'pendingReview',
      label: 'Pending Review',
      value: summary?.pendingReviewTasks ?? 0,
      sub: `${summary?.pendingDailyReports ?? 0} pending daily reports`,
      color: '#7C3AED',
      bg: '#EDE9FE',
      icon: <FaClipboardCheck size={13} />,
      active: filters.status === 'PENDING_REVIEW',
      onClick: () => updateFilter('status', filters.status === 'PENDING_REVIEW' ? 'ALL' : 'PENDING_REVIEW'),
    },
    {
      key: 'approvedReports',
      label: 'Approved Reports',
      value: summary?.approvedReports ?? 0,
      sub: `${summary?.rejectedReports ?? 0} returned for changes`,
      color: '#0891B2',
      bg: '#ECFEFF',
      icon: <FaFileAlt size={13} />,
      active: filters.reviewStatus === 'APPROVED',
      onClick: () => updateFilter('reviewStatus', filters.reviewStatus === 'APPROVED' ? 'ALL' : 'APPROVED'),
    },
    {
      key: 'overallCompletion',
      label: 'Overall Completion',
      value: `${summary?.overallCompletionPercentage ?? 0}%`,
      sub: 'Weighted approved progress',
      color: '#16A34A',
      bg: '#F0FDF4',
      icon: <FaPercentage size={13} />,
    },
  ];

  return (
    <div className="cu-ws">
      <div className="cu-header">
        <div className="cu-title-group">
          <div className="cu-title-icon">
            <FaChartLine size={16} />
          </div>
          <div>
            <h1 className="cu-title">Task Progress</h1>
            <p className="cu-subtitle">
              <span className="cu-role-badge">{role.toUpperCase()}</span>
              {isReadOnly && (
                <span className="cu-readonly-badge">
                  <FaLock size={10} /> Read-Only Oversight
                </span>
              )}
              <span>Real-time approved task &amp; daily report progress from PostgreSQL</span>
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {isManager && (
            <div className="cu-scope-pills" role="group" aria-label="Manager progress scope">
              <button
                type="button"
                className={`cu-scope-pill ${!onlyMine ? 'active' : ''}`}
                onClick={() => { setOnlyMine(false); setPage(0); }}
              >
                My &amp; Team Tasks
              </button>
              <button
                type="button"
                className={`cu-scope-pill ${onlyMine ? 'active' : ''}`}
                onClick={() => { setOnlyMine(true); setPage(0); }}
              >
                My Tasks Only
              </button>
            </div>
          )}

          <select
            className="cu-select"
            style={{ width: 'auto' }}
            aria-label="Report trend window"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            <option value={7}>Last 7 days</option>
            <option value={14}>Last 14 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </select>

          <button type="button" className="cu-btn cu-btn-outline cu-btn-sm" onClick={() => navigate('/TaskList')}>
            <FaTasks size={11} /> Tasks
          </button>
          <button type="button" className="cu-btn cu-btn-outline cu-btn-sm" onClick={() => navigate('/performance')}>
            <FaStar size={11} /> Performance
          </button>
          <button type="button" className="cu-btn cu-btn-outline cu-btn-sm" onClick={loadData} title="Refresh">
            <FaSyncAlt size={11} />
          </button>
        </div>
      </div>

      <TaskModuleNav user={currentUser} />

      {loadError ? (
        <ErrorState message={loadError} onRetry={loadData} />
      ) : (
        <>
          <DashboardSummaryCards cards={kpiCards} loading={summaryLoading} />

          <TaskStatusChart
            statusBreakdown={summary?.statusBreakdown}
            dailyTrend={summary?.dailyTrend || []}
            onSelectStatus={(st) => updateFilter('status', filters.status === st ? 'ALL' : st)}
          />

          {/* Backend-Driven Filter Bar */}
          <div className="cu-card" style={{ marginBottom: 14, padding: '10px 14px' }}>
            <div className="cu-toolbar" style={{ marginBottom: showAdvancedFilters ? 10 : 0 }}>
              <div className="cu-toolbar-left">
                <SearchInput
                  value={searchInput}
                  onChange={setSearchInput}
                  placeholder="Search task code, title, assignee…"
                  style={{ minWidth: 220 }}
                />

                {!isEmployee && branches.length > 0 && (
                  <BranchFilter
                    branches={branches}
                    value={filters.branchId}
                    onChange={(v) => updateFilter('branchId', v)}
                  />
                )}
                {!isEmployee && filteredDepartments.length > 0 && (
                  <DepartmentFilter
                    departments={filteredDepartments}
                    value={filters.departmentId}
                    onChange={(v) => updateFilter('departmentId', v)}
                  />
                )}
                {(isAdmin || isHr) && managerOptions.length > 0 && (
                  <ManagerFilter
                    managers={managerOptions}
                    value={filters.managerId}
                    onChange={(v) => updateFilter('managerId', v)}
                  />
                )}
                {!isEmployee && employeeOptions.length > 0 && (
                  <EmployeeFilter
                    employees={employeeOptions}
                    value={filters.employeeId}
                    onChange={(v) => updateFilter('employeeId', v)}
                  />
                )}
                <StatusFilter value={filters.status} onChange={(v) => updateFilter('status', v)} />
                <PriorityFilter value={filters.priority} onChange={(v) => updateFilter('priority', v)} />
              </div>

              <div className="cu-toolbar-right">
                <button
                  type="button"
                  className={`cu-btn cu-btn-sm ${showAdvancedFilters ? 'cu-btn-primary' : 'cu-btn-outline'}`}
                  onClick={() => setShowAdvancedFilters((p) => !p)}
                >
                  <FaFilter size={10} /> More Filters
                </button>
                <ClearFiltersButton visible={hasActiveFilters} onClick={clearFilters} />

                <div className="cu-view-switcher">
                  <button
                    type="button"
                    className={`cu-view-btn ${viewMode === 'table' ? 'active' : ''}`}
                    onClick={() => setViewMode('table')}
                    title="Table view"
                  >
                    <FaThList size={11} />
                  </button>
                  <button
                    type="button"
                    className={`cu-view-btn ${viewMode === 'cards' ? 'active' : ''}`}
                    onClick={() => setViewMode('cards')}
                    title="Card view"
                  >
                    <FaThLarge size={11} />
                  </button>
                </div>
              </div>
            </div>

            {showAdvancedFilters && (
              <div className="cu-filter-bar" style={{ paddingTop: 10, borderTop: '1px solid #F1F5F9', marginBottom: 0 }}>
                <select
                  className="cu-select"
                  style={{ width: 'auto' }}
                  aria-label="Filter by review status"
                  value={filters.reviewStatus}
                  onChange={(e) => updateFilter('reviewStatus', e.target.value)}
                >
                  <option value="ALL">All Review States</option>
                  <option value="PENDING_REVIEW">Pending Review</option>
                  <option value="APPROVED">Has Approved Reports</option>
                  <option value="CHANGES_REQUESTED">Changes Requested</option>
                </select>

                <select
                  className="cu-select"
                  style={{ width: 'auto' }}
                  aria-label="Filter by overdue status"
                  value={filters.overdue}
                  onChange={(e) => updateFilter('overdue', e.target.value)}
                >
                  <option value="ALL">All Deadlines</option>
                  <option value="TRUE">Overdue Only</option>
                  <option value="FALSE">On Track</option>
                </select>

                <select
                  className="cu-select"
                  style={{ width: 'auto' }}
                  aria-label="Filter by completion percentage"
                  value={filters.progressBand}
                  onChange={(e) => updateFilter('progressBand', e.target.value)}
                >
                  <option value="ALL">All Progress %</option>
                  <option value="ZERO">0% (Not Started)</option>
                  <option value="LOW">1% – 25%</option>
                  <option value="MID">26% – 75%</option>
                  <option value="HIGH">76% – 99%</option>
                  <option value="DONE">100% (Completed)</option>
                </select>

                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#64748B' }}>
                  <span>Due:</span>
                  <DateRangeFilter
                    from={filters.dueDateFrom}
                    to={filters.dueDateTo}
                    fromLabel="Due date from"
                    toLabel="Due date to"
                    onFromChange={(v) => updateFilter('dueDateFrom', v)}
                    onToChange={(v) => updateFilter('dueDateTo', v)}
                  />
                </div>

                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#64748B' }}>
                  <span>Start:</span>
                  <DateRangeFilter
                    from={filters.startDateFrom}
                    to={filters.startDateTo}
                    fromLabel="Start date from"
                    toLabel="Start date to"
                    onFromChange={(v) => updateFilter('startDateFrom', v)}
                    onToChange={(v) => updateFilter('startDateTo', v)}
                  />
                </div>
              </div>
            )}
          </div>

          {viewMode === 'table' ? (
            <TaskProgressTable
              pageData={pageData}
              loading={listLoading}
              sort={sort}
              onSortChange={(nextSort) => { setSort(nextSort); setPage(0); }}
              onPageChange={setPage}
              onSizeChange={(nextSize) => { setSize(nextSize); setPage(0); }}
              onOpenTask={setDrawerTaskId}
            />
          ) : (
            <div>
              {listLoading && !(pageData?.content?.length) ? (
                <LoadingSkeleton rows={4} height={90} />
              ) : !(pageData?.content?.length) ? (
                <EmptyState
                  title="No matching task progress records"
                  message="Try adjusting your filters or clearing the search query."
                />
              ) : (
                <>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
                      gap: 12,
                      marginBottom: 12,
                    }}
                  >
                    {pageData.content.map((task) => (
                      <TaskProgressCard key={task.id} task={task} onOpenTask={setDrawerTaskId} />
                    ))}
                  </div>
                  <div className="cu-card" style={{ padding: 0 }}>
                    <Pagination
                      page={pageData?.page ?? 0}
                      size={pageData?.size ?? 10}
                      totalElements={pageData?.totalElements ?? 0}
                      totalPages={pageData?.totalPages ?? 0}
                      onPageChange={setPage}
                      onSizeChange={(nextSize) => { setSize(nextSize); setPage(0); }}
                      label="tasks"
                    />
                  </div>
                </>
              )}
            </div>
          )}
        </>
      )}

      {drawerTaskId && (
        <TaskDetailDrawer
          taskId={drawerTaskId}
          user={currentUser}
          eligibleAssignees={eligibleAssignees}
          onClose={() => setDrawerTaskId(null)}
          onChanged={loadData}
        />
      )}
    </div>
  );
}
