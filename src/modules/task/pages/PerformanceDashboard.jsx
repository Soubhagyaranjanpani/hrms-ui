import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FaTrophy, FaStar, FaChartLine, FaCheckCircle, FaTasks, FaPlus,
  FaDownload, FaLock, FaSyncAlt, FaMedal, FaClipboardList, FaTimes,
  FaUserTie, FaUsers, FaBuilding, FaSlidersH
} from 'react-icons/fa';
import { API_ENDPOINTS, getAuthHeaders, extractArray } from '../../../config/api.config';
import { taskApi } from '../api/taskApi';
import { getRoleCapabilities } from '../utils/taskUiHelpers';
import { getStoredUser, fetchScopedEmployeesPool } from '../../../Task/taskScope';
import { TASK_UPDATED_EVENT, cleanPersonName, normalizeRole, safeReadJson, unwrapResponse } from '../../../Task/taskAccess';
import TaskModuleNav from '../../../Task/TaskModuleNav';
import DashboardSummaryCards from '../components/shared/DashboardSummaryCards';
import PerformanceTrendChart from '../components/shared/PerformanceTrendChart';
import EmployeePerformanceTable from '../components/shared/EmployeePerformanceTable';
import ManagerPerformanceTable from '../components/shared/ManagerPerformanceTable';
import ProgressBar from '../components/shared/ProgressBar';
import { ErrorState, LoadingSkeleton, EmptyState } from '../components/shared/StateViews';
import {
  SearchInput,
  BranchFilter,
  DepartmentFilter,
  ManagerFilter,
  EmployeeFilter,
  DateRangeFilter,
  ClearFiltersButton,
} from '../components/shared/FilterControls';
import { toast } from '../../../components/Toast';
import '../taskClickUp.css';

const DEFAULT_FILTERS = {
  branchId: 'ALL',
  departmentId: 'ALL',
  managerId: 'ALL',
  employeeId: 'ALL',
  status: 'ALL',
  scoreBand: 'ALL',
  periodStart: '',
  periodEnd: '',
};

const SCORE_BANDS = {
  ALL: {},
  HIGH: { minScore: 80, maxScore: 100 },
  MID: { minScore: 60, maxScore: 79.99 },
  LOW: { minScore: 0, maxScore: 59.99 },
};

export default function PerformanceDashboard({ user }) {
  const navigate = useNavigate();
  const currentUser = user || getStoredUser();
  const { role, isAdmin, isHr, isEmployee, canManageTasks, isReadOnly } =
    getRoleCapabilities(currentUser);

  const [activeTab, setActiveTab] = useState(() => (isEmployee ? 'my-breakdown' : 'employees'));
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  // Server-side pagination & sorting state
  const [empPage, setEmpPage] = useState(0);
  const [empSize, setEmpSize] = useState(10);
  const [empSort, setEmpSort] = useState('performance,desc');

  const [mgrPage, setMgrPage] = useState(0);
  const [mgrSize, setMgrSize] = useState(10);
  const [mgrSort, setMgrSort] = useState('performance,desc');

  // Reference data
  const [branches, setBranches] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [scopedEmployees, setScopedEmployees] = useState([]);

  // Loaded datasets
  const [dashboard, setDashboard] = useState(null);
  const [empPageData, setEmpPageData] = useState({ content: [], page: 0, size: 10, totalElements: 0, totalPages: 0 });
  const [mgrPageData, setMgrPageData] = useState({ content: [], page: 0, size: 10, totalElements: 0, totalPages: 0 });
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [reviews, setReviews] = useState([]);
  const [legacyStats, setLegacyStats] = useState(null);
  const [scoringPolicy, setScoringPolicy] = useState(null);
  const [policyModalOpen, setPolicyModalOpen] = useState(false);
  const [policyDraft, setPolicyDraft] = useState(null);
  const [savingPolicy, setSavingPolicy] = useState(false);

  const [loading, setLoading] = useState(true);
  const [tableLoading, setTableLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [exporting, setExporting] = useState(false);

  const abortRef = useRef(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setEmpPage(0);
      setMgrPage(0);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    if (isEmployee) return;
    let active = true;
    const loadRefs = async () => {
      try {
        const [b, d, pool] = await Promise.all([
          taskApi.getBranches().catch(() => []),
          taskApi.getDepartments().catch(() => []),
          fetchScopedEmployeesPool(currentUser, { includeAssigneesMeta: false, failClosed: !isAdmin }).catch(() => null),
        ]);
        if (!active) return;
        setBranches(b || []);
        setDepartments(d || []);
        setScopedEmployees(pool?.scopedEmployees || []);
      } catch {
        // non-fatal
      }
    };
    loadRefs();
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, isAdmin, isEmployee]);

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

  const filterParams = useMemo(() => {
    const band = SCORE_BANDS[filters.scoreBand] || {};
    return {
      branchId: !isEmployee && filters.branchId !== 'ALL' ? filters.branchId : undefined,
      departmentId: !isEmployee && filters.departmentId !== 'ALL' ? filters.departmentId : undefined,
      managerId: (isAdmin || isHr) && filters.managerId !== 'ALL' ? filters.managerId : undefined,
      employeeId: !isEmployee && filters.employeeId !== 'ALL' ? filters.employeeId : undefined,
      status: filters.status !== 'ALL' ? filters.status : undefined,
      minScore: band.minScore,
      maxScore: band.maxScore,
      periodStart: filters.periodStart || undefined,
      periodEnd: filters.periodEnd || undefined,
      search: debouncedSearch || undefined,
    };
  }, [filters, debouncedSearch, isEmployee, isAdmin, isHr]);

  const loadPerformance = useCallback(async () => {
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setTableLoading(true);
    setLoadError('');

    try {
      const headers = getAuthHeaders();
      const apiErrors = [];
      const captureErr = (e) => {
        if (e && e.name !== 'AbortError') apiErrors.push(e);
        return null;
      };
      const [dashRes, empRes, mgrRes, myPerfRes, revRes, statsRes, polRes] = await Promise.all([
        taskApi.getPerformanceDashboard(filterParams, controller.signal).catch(captureErr),
        !isEmployee
          ? taskApi.getEmployeePerformancePaged(
              { ...filterParams, page: empPage, size: empSize, sort: empSort },
              controller.signal
            ).catch(captureErr)
          : Promise.resolve(null),
        !isEmployee
          ? taskApi.getManagerPerformancePaged(
              { ...filterParams, page: mgrPage, size: mgrSize, sort: mgrSort },
              controller.signal
            ).catch(captureErr)
          : Promise.resolve(null),
        isEmployee
          ? taskApi.getMyPerformance(
              { periodStart: filters.periodStart || undefined, periodEnd: filters.periodEnd || undefined },
              controller.signal
            ).catch(captureErr)
          : Promise.resolve(null),
        fetch(API_ENDPOINTS.GET_PERFORMANCE, { headers, signal: controller.signal })
          .then(async (r) => (r.ok ? extractArray(await safeReadJson(r)) : []))
          .catch(() => []),
        fetch(API_ENDPOINTS.GET_PERF_STATS, { headers, signal: controller.signal })
          .then(async (r) => (r.ok ? unwrapResponse(await safeReadJson(r)) : null))
          .catch(() => null),
        taskApi.getPerformancePolicy().catch(() => null),
      ]);

      if (controller.signal.aborted) return;

      if (apiErrors.length > 0 && !dashRes && !myPerfRes && !empRes) {
        const msg = apiErrors[0]?.message || 'Could not load performance data from server';
        setLoadError(msg);
        toast.error('Performance Error', msg);
      }

      setDashboard(dashRes || null);
      if (empRes) setEmpPageData(empRes);
      if (mgrRes) setMgrPageData(mgrRes);
      if (isEmployee && myPerfRes) {
        setSelectedDetail(myPerfRes);
      }
      setReviews(Array.isArray(revRes) ? revRes : []);
      setLegacyStats(statsRes || null);
      setScoringPolicy(dashRes?.scoringPolicy || polRes || null);
    } catch (err) {
      if (err.name === 'AbortError') return;
      setLoadError(err.message || 'Could not load performance data');
      toast.error('Performance Error', err.message || 'Could not load performance data');
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
        setTableLoading(false);
      }
    }
  }, [filterParams, empPage, empSize, empSort, mgrPage, mgrSize, mgrSort, isEmployee, filters.periodStart, filters.periodEnd]);

  useEffect(() => {
    loadPerformance();
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, [loadPerformance]);

  useEffect(() => {
    const onUpdated = () => loadPerformance();
    window.addEventListener(TASK_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(TASK_UPDATED_EVENT, onUpdated);
  }, [loadPerformance]);

  const handleInspectEmployee = async (employeeId) => {
    if (!employeeId) return;
    setDetailLoading(true);
    try {
      const detail = await taskApi.getEmployeePerformance(employeeId, {
        periodStart: filters.periodStart || undefined,
        periodEnd: filters.periodEnd || undefined,
      });
      setSelectedDetail(detail || null);
      if (!isEmployee) {
        setActiveTab('my-breakdown');
      }
    } catch (err) {
      toast.error('Employee Performance', err.message || 'Unable to load details');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      await taskApi.exportPerformanceCsv(filterParams);
    } catch (err) {
      toast.error('Export Failed', err.message);
    } finally {
      setExporting(false);
    }
  };

  const handleOpenPolicyModal = () => {
    const base = scoringPolicy || {
      name: 'Task-Integrated Performance Scoring Policy',
      weightTaskCompletion: 35,
      weightOnTimeDelivery: 25,
      weightManagerQuality: 20,
      weightReportingConsistency: 10,
      weightApprovedProgress: 10,
      isOfficial: false,
    };
    setPolicyDraft({ ...base });
    setPolicyModalOpen(true);
  };

  const handleSavePolicy = async (activateOfficial) => {
    if (!policyDraft) return;
    const sum =
      Number(policyDraft.weightTaskCompletion || 0) +
      Number(policyDraft.weightOnTimeDelivery || 0) +
      Number(policyDraft.weightManagerQuality || 0) +
      Number(policyDraft.weightReportingConsistency || 0) +
      Number(policyDraft.weightApprovedProgress || 0);
    if (Math.abs(sum - 100) > 0.01) {
      toast.error('Invalid Weights', `Scoring weights must sum to 100% (currently ${sum}%).`);
      return;
    }
    setSavingPolicy(true);
    try {
      const updated = await taskApi.updatePerformancePolicy(policyDraft, activateOfficial);
      setScoringPolicy(updated);
      setPolicyModalOpen(false);
      toast.success('Policy Saved', activateOfficial ? 'Official scoring policy activated.' : 'Draft policy updated.');
      loadPerformance();
    } catch (err) {
      toast.error('Policy Error', err.message);
    } finally {
      setSavingPolicy(false);
    }
  };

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
    setEmpPage(0);
    setMgrPage(0);
  };

  const hasActiveFilters = useMemo(
    () => Object.entries(filters).some(([, v]) => v !== 'ALL' && v !== '') || debouncedSearch !== '',
    [filters, debouncedSearch]
  );

  const clearFilters = () => {
    setFilters(DEFAULT_FILTERS);
    setSearchInput('');
    setDebouncedSearch('');
    setEmpPage(0);
    setMgrPage(0);
  };

  const activeBreakdown = useMemo(() => {
    if (selectedDetail) return selectedDetail;
    return null;
  }, [selectedDetail]);

  const hasAnyDashboardData =
    Boolean(dashboard && (dashboard.totalEligibleTasks > 0 || dashboard.evaluatedEmployeesCount > 0)) ||
    Boolean(selectedDetail?.hasEvaluationData) ||
    Boolean(reviews.length > 0);

  const kpiCards = [
    {
      key: 'score',
      label: isEmployee ? 'My Performance Score' : 'Avg Performance Score',
      value: isEmployee
        ? (selectedDetail?.compositeScore != null ? `${selectedDetail.compositeScore}%` : '—')
        : (dashboard?.overallCompositeScore != null ? `${dashboard.overallCompositeScore}%` : '—'),
      sub: isEmployee
        ? (selectedDetail?.derivedRatingOutOf5 != null ? `Rating ${Number(selectedDetail.derivedRatingOutOf5).toFixed(1)} / 5.0` : 'Insufficient data')
        : `${dashboard?.evaluatedEmployeesCount ?? 0} evaluated · ${dashboard?.insufficientDataEmployeesCount ?? 0} pending data`,
      color: '#4F46E5',
      bg: '#EEF2FF',
      icon: <FaStar size={13} />,
    },
    {
      key: isEmployee ? 'eligible' : 'completion',
      label: isEmployee ? 'Eligible Tasks' : 'Task Completion Rate',
      value: isEmployee
        ? (selectedDetail?.eligibleTasks ?? 0)
        : (dashboard?.overallCompletionRate != null ? `${dashboard.overallCompletionRate}%` : '—'),
      sub: isEmployee
        ? `${selectedDetail?.completedTasks ?? 0} completed · ${selectedDetail?.overdueTasks ?? 0} overdue`
        : `${dashboard?.totalCompletedTasks ?? 0}/${dashboard?.totalEligibleTasks ?? 0} eligible tasks`,
      color: '#16A34A',
      bg: '#DCFCE7',
      icon: <FaCheckCircle size={13} />,
    },
    {
      key: isEmployee ? 'approval' : 'ontime',
      label: isEmployee ? 'Report Approval Rate' : 'On-Time Delivery',
      value: isEmployee
        ? (selectedDetail?.reportApprovalRate != null ? `${selectedDetail.reportApprovalRate}%` : '—')
        : (dashboard?.overallOnTimeDeliveryRate != null ? `${dashboard.overallOnTimeDeliveryRate}%` : '—'),
      sub: isEmployee
        ? `${selectedDetail?.dailyReportsApproved ?? 0} approved reports`
        : `${dashboard?.totalOverdueTasks ?? 0} overdue tasks`,
      color: '#2563EB',
      bg: '#DBEAFE',
      icon: <FaChartLine size={13} />,
    },
    {
      key: isEmployee ? 'consistency' : 'progress',
      label: isEmployee ? 'Reporting Consistency' : 'Avg Approved Progress',
      value: isEmployee
        ? (selectedDetail?.reportingConsistencyRate != null ? `${selectedDetail.reportingConsistencyRate}%` : '—')
        : (dashboard?.overallApprovedProgress != null ? `${dashboard.overallApprovedProgress}%` : '—'),
      sub: isEmployee
        ? `${selectedDetail?.dailyReportsRevisionRequested ?? 0} revision requests`
        : `${dashboard?.pendingReviewWorkload ?? 0} pending reviews · ${legacyStats?.completedReviews ?? reviews.length} formal reviews`,
      color: '#D97706',
      bg: '#FEF3C7',
      icon: <FaTrophy size={13} />,
    },
  ];

  const topPerformers = dashboard?.topPerformers || [];
  const deptRows = dashboard?.departmentBreakdown || [];
  const monthlyTrend = isEmployee
    ? (selectedDetail?.monthlyTrend || [])
    : (dashboard?.monthlyTrend || []);

  if (loadError && !dashboard && !selectedDetail && reviews.length === 0) {
    return (
      <div className="cu-ws">
        <TaskModuleNav user={currentUser} />
        <ErrorState message={loadError} onRetry={loadPerformance} />
      </div>
    );
  }

  return (
    <div className="cu-ws">
      <div className="cu-header">
        <div className="cu-title-group">
          <div className="cu-title-icon">
            <FaTrophy size={16} />
          </div>
          <div>
            <h1 className="cu-title">Performance Management</h1>
            <p className="cu-subtitle">
              <span className="cu-role-badge">{role.toUpperCase()}</span>
              {isReadOnly && (
                <span className="cu-readonly-badge">
                  <FaLock size={10} /> Read-Only Oversight
                </span>
              )}
              {scoringPolicy && (
                <span>
                  {scoringPolicy.isOfficial
                    ? 'Official Policy Active'
                    : `Draft Weights (${scoringPolicy.weightTaskCompletion ?? 35}/${scoringPolicy.weightOnTimeDelivery ?? 25}/${scoringPolicy.weightManagerQuality ?? 20}/${scoringPolicy.weightReportingConsistency ?? 10}/${scoringPolicy.weightApprovedProgress ?? 10})`}
                </span>
              )}
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="cu-btn cu-btn-outline cu-btn-sm" onClick={() => navigate('/TaskProgress')}>
            <FaChartLine size={11} /> Task Progress
          </button>
          <button type="button" className="cu-btn cu-btn-outline cu-btn-sm" onClick={() => navigate('/TaskList')}>
            <FaTasks size={11} /> Tasks
          </button>
          {!isEmployee && (
            <button
              type="button"
              className="cu-btn cu-btn-outline cu-btn-sm"
              disabled={exporting}
              onClick={handleExportCsv}
            >
              <FaDownload size={11} /> {exporting ? 'Exporting…' : 'Export CSV'}
            </button>
          )}
          {isAdmin && (
            <button type="button" className="cu-btn cu-btn-outline cu-btn-sm" onClick={handleOpenPolicyModal}>
              <FaSlidersH size={11} /> Scoring Policy
            </button>
          )}
          {canManageTasks && (
            <button type="button" className="cu-btn cu-btn-primary cu-btn-sm" onClick={() => navigate('/PerformanceReview')}>
              <FaPlus size={11} /> Start Review Cycle
            </button>
          )}
          <button type="button" className="cu-btn cu-btn-outline cu-btn-sm" onClick={loadPerformance} title="Refresh">
            <FaSyncAlt size={11} />
          </button>
        </div>
      </div>

      <TaskModuleNav user={currentUser} />

      <DashboardSummaryCards cards={kpiCards} loading={loading && !dashboard && !selectedDetail} />

      {!loading && !hasAnyDashboardData && (
        <div style={{ marginBottom: 14 }}>
          <EmptyState
            title="No performance data available"
            message={
              canManageTasks
                ? 'Assign tasks, review daily reports, or start a review cycle to compute real performance metrics.'
                : 'No performance evaluations or eligible tasks exist yet for this scope.'
            }
            action={
              canManageTasks ? (
                <button type="button" className="cu-btn cu-btn-primary cu-btn-sm" onClick={() => navigate('/PerformanceReview')}>
                  <FaPlus size={10} /> Start Review Cycle
                </button>
              ) : null
            }
          />
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="cu-nav-tabs" role="tablist">
        {!isEmployee && (
          <>
            <button
              type="button"
              role="tab"
              className={`cu-nav-tab ${activeTab === 'employees' ? 'active' : ''}`}
              onClick={() => setActiveTab('employees')}
            >
              <FaUsers size={12} /> Employee Performance
            </button>
            <button
              type="button"
              role="tab"
              className={`cu-nav-tab ${activeTab === 'managers' ? 'active' : ''}`}
              onClick={() => setActiveTab('managers')}
            >
              <FaUserTie size={12} /> Manager Performance
            </button>
            <button
              type="button"
              role="tab"
              className={`cu-nav-tab ${activeTab === 'departments' ? 'active' : ''}`}
              onClick={() => setActiveTab('departments')}
            >
              <FaBuilding size={12} /> Department Breakdown
            </button>
          </>
        )}
        <button
          type="button"
          role="tab"
          className={`cu-nav-tab ${activeTab === 'my-breakdown' ? 'active' : ''}`}
          onClick={() => setActiveTab('my-breakdown')}
        >
          <FaClipboardList size={12} /> {isEmployee ? 'My Breakdown' : 'Employee Breakdown'}
        </button>
        <button
          type="button"
          role="tab"
          className={`cu-nav-tab ${activeTab === 'reviews' ? 'active' : ''}`}
          onClick={() => setActiveTab('reviews')}
        >
          <FaStar size={12} /> Formal Reviews ({reviews.length})
        </button>
      </div>

      {/* Filters (Backend-driven for Team/Org views; Date Range for Employee) */}
      <div className="cu-card" style={{ marginBottom: 14, padding: '10px 14px' }}>
        <div className="cu-toolbar" style={{ marginBottom: 0 }}>
          <div className="cu-toolbar-left">
            {!isEmployee && (
              <>
                <SearchInput
                  value={searchInput}
                  onChange={setSearchInput}
                  placeholder="Search name, code, department…"
                  style={{ minWidth: 210 }}
                />
                {branches.length > 0 && (
                  <BranchFilter
                    branches={branches}
                    value={filters.branchId}
                    onChange={(v) => updateFilter('branchId', v)}
                  />
                )}
                {filteredDepartments.length > 0 && (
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
                {employeeOptions.length > 0 && (
                  <EmployeeFilter
                    employees={employeeOptions}
                    value={filters.employeeId}
                    onChange={(v) => updateFilter('employeeId', v)}
                  />
                )}
                <select
                  className="cu-select"
                  style={{ width: 'auto' }}
                  aria-label="Filter by performance range"
                  value={filters.scoreBand}
                  onChange={(e) => updateFilter('scoreBand', e.target.value)}
                >
                  <option value="ALL">All Scores</option>
                  <option value="HIGH">High (80% – 100%)</option>
                  <option value="MID">Medium (60% – 79%)</option>
                  <option value="LOW">Needs Attention (&lt; 60%)</option>
                </select>
                <select
                  className="cu-select"
                  style={{ width: 'auto' }}
                  aria-label="Filter by evaluation status"
                  value={filters.status}
                  onChange={(e) => updateFilter('status', e.target.value)}
                >
                  <option value="ALL">All Evaluation States</option>
                  <option value="EVALUATED">Has Evaluation Data</option>
                  <option value="NO_DATA">Insufficient Data</option>
                  <option value="OUTSTANDING">Outstanding (4.5+)</option>
                </select>
              </>
            )}
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#64748B' }}>
              <span>Period:</span>
              <DateRangeFilter
                from={filters.periodStart}
                to={filters.periodEnd}
                fromLabel="Period start"
                toLabel="Period end"
                onFromChange={(v) => updateFilter('periodStart', v)}
                onToChange={(v) => updateFilter('periodEnd', v)}
              />
            </div>
          </div>
          <div className="cu-toolbar-right">
            <ClearFiltersButton visible={hasActiveFilters} onClick={clearFilters} />
          </div>
        </div>
      </div>

      {/* Trend & Top Performers (hidden when empty) */}
      {(monthlyTrend.length > 0 || topPerformers.length > 0) && activeTab !== 'reviews' && (
        <div className={!isEmployee && topPerformers.length > 0 ? 'cu-dash-widgets' : ''}>
          <PerformanceTrendChart monthlyTrend={monthlyTrend} />

          {!isEmployee && topPerformers.length > 0 && (
            <div className="cu-card" style={{ marginBottom: 14 }}>
              <div className="cu-card-header">
                <h3 className="cu-card-title">
                  <FaMedal size={13} color="#D97706" /> Top Performers
                </h3>
                <span style={{ fontSize: 12, color: '#64748B' }}>Verified task score leaders</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {topPerformers.map((tp, idx) => (
                  <div
                    key={tp.employeeId}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '8px 10px',
                      borderRadius: 8,
                      border: '1px solid #F1F5F9',
                      background: '#F8FAFC',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="cu-code-pill">#{idx + 1}</span>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 13 }}>{cleanPersonName(tp.name)}</div>
                        <div style={{ fontSize: 11.5, color: '#64748B' }}>{tp.department || '—'}</div>
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontWeight: 700, color: '#111827', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <FaStar size={11} color="#F59E0B" />
                        {tp.rating != null ? Number(tp.rating).toFixed(1) : '—'}
                      </div>
                      {tp.improvementPercent && (
                        <div style={{ fontSize: 11, color: '#16A34A' }}>{tp.improvementPercent} completion</div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab Content */}
      {activeTab === 'employees' && !isEmployee && (
        <EmployeePerformanceTable
          pageData={empPageData}
          loading={tableLoading}
          sort={empSort}
          onSortChange={(next) => { setEmpSort(next); setEmpPage(0); }}
          onPageChange={setEmpPage}
          onSizeChange={(next) => { setEmpSize(next); setEmpPage(0); }}
          onSelectEmployee={handleInspectEmployee}
        />
      )}

      {activeTab === 'managers' && !isEmployee && (
        <ManagerPerformanceTable
          pageData={mgrPageData}
          loading={tableLoading}
          sort={mgrSort}
          onSortChange={(next) => { setMgrSort(next); setMgrPage(0); }}
          onPageChange={setMgrPage}
          onSizeChange={(next) => { setMgrSize(next); setMgrPage(0); }}
        />
      )}

      {activeTab === 'departments' && !isEmployee && (
        <div className="cu-table-wrap">
          <div className="cu-table-scroll">
            <table className="cu-table">
              <thead>
                <tr>
                  <th>Department</th>
                  <th>Branch</th>
                  <th>Members (Evaluated)</th>
                  <th>Eligible / Completed</th>
                  <th>Overdue</th>
                  <th>Completion Rate</th>
                  <th>On-Time Rate</th>
                  <th>Approved Progress</th>
                  <th>Avg Score</th>
                </tr>
              </thead>
              <tbody>
                {deptRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} style={{ textAlign: 'center', padding: 24, color: '#64748B' }}>
                      No department performance records found.
                    </td>
                  </tr>
                ) : (
                  deptRows.map((d) => (
                    <tr key={`${d.departmentId}-${d.departmentName}`}>
                      <td style={{ fontWeight: 600 }}>{d.departmentName}</td>
                      <td>{d.branchName || '—'}</td>
                      <td>{d.memberCount} ({d.evaluatedMembersCount} evaluated)</td>
                      <td>{d.completedTasks} / {d.eligibleTasks}</td>
                      <td style={{ color: d.overdueTasks > 0 ? '#DC2626' : '#64748B', fontWeight: d.overdueTasks > 0 ? 600 : 400 }}>
                        {d.overdueTasks}
                      </td>
                      <td>{d.completionRate != null ? `${d.completionRate}%` : '—'}</td>
                      <td>{d.onTimeDeliveryRate != null ? `${d.onTimeDeliveryRate}%` : '—'}</td>
                      <td style={{ minWidth: 130 }}>
                        {d.avgApprovedProgress != null ? <ProgressBar value={d.avgApprovedProgress} /> : '—'}
                      </td>
                      <td>
                        <strong>{d.avgCompositeScore != null ? `${d.avgCompositeScore}%` : 'Insufficient Data'}</strong>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'my-breakdown' && (
        loading && !activeBreakdown ? (
          <div className="cu-card">
            <LoadingSkeleton rows={4} height={44} />
          </div>
        ) : (
        <div className="cu-card">
          <div className="cu-card-header">
            <h3 className="cu-card-title">
              <FaClipboardList size={13} color="#4F46E5" /> Task-Integrated Performance Breakdown
            </h3>
            {scoringPolicy && (
              <span style={{ fontSize: 12, color: '#64748B' }}>
                {scoringPolicy.isOfficial ? 'Official Appraisal Policy' : (scoringPolicy.name || 'Draft Scoring Policy')}
              </span>
            )}
          </div>

          {detailLoading ? (
            <LoadingSkeleton rows={4} height={44} />
          ) : !activeBreakdown || !activeBreakdown.hasEvaluationData ? (
            <div style={{ textAlign: 'center', padding: 20, color: '#64748B', fontSize: 13 }}>
              {isEmployee
                ? 'No performance data available'
                : 'Select "Inspect" on any employee row to view their task contribution breakdown and manager feedback.'}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                <div style={{ padding: 10, borderRadius: 8, background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                  <div style={{ fontSize: 11, color: '#64748B' }}>Employee</div>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>{cleanPersonName(activeBreakdown.employeeName) || '—'}</div>
                </div>
                <div
                  style={{ padding: 10, borderRadius: 8, background: '#EEF2FF', border: '1px solid #C7D2FE', cursor: 'pointer' }}
                  onClick={() => navigate('/TaskList', { state: { status: 'COMPLETED', assigneeId: activeBreakdown.employeeId } })}
                >
                  <div style={{ fontSize: 11, color: '#4338CA' }}>Task Completion Rate</div>
                  <div style={{ fontWeight: 700, fontSize: 16, color: '#3730A3' }}>
                    {activeBreakdown.taskCompletionRate != null ? `${activeBreakdown.taskCompletionRate}%` : '—'}
                  </div>
                  <div style={{ fontSize: 10.5, color: '#6366F1' }}>
                    {activeBreakdown.completedTasks}/{activeBreakdown.eligibleTasks} eligible
                  </div>
                </div>
                <div style={{ padding: 10, borderRadius: 8, background: '#ECFDF5', border: '1px solid #A7F3D0' }}>
                  <div style={{ fontSize: 11, color: '#047857' }}>Approved Progress Avg</div>
                  <div style={{ fontWeight: 700, fontSize: 16, color: '#065F46' }}>
                    {activeBreakdown.avgApprovedProgress != null ? `${activeBreakdown.avgApprovedProgress}%` : '—'}
                  </div>
                </div>
                <div style={{ padding: 10, borderRadius: 8, background: '#EFF6FF', border: '1px solid #BFDBFE' }}>
                  <div style={{ fontSize: 11, color: '#1D4ED8' }}>On-Time Delivery</div>
                  <div style={{ fontWeight: 700, fontSize: 16, color: '#1E40AF' }}>
                    {activeBreakdown.onTimeDeliveryRate != null ? `${activeBreakdown.onTimeDeliveryRate}%` : '—'}
                  </div>
                </div>
                <div style={{ padding: 10, borderRadius: 8, background: '#FFFBEB', border: '1px solid #FDE68A' }}>
                  <div style={{ fontSize: 11, color: '#B45309' }}>Report Approval Rate</div>
                  <div style={{ fontWeight: 700, fontSize: 16, color: '#92400E' }}>
                    {activeBreakdown.reportApprovalRate != null ? `${activeBreakdown.reportApprovalRate}%` : '—'}
                  </div>
                </div>
                <div style={{ padding: 10, borderRadius: 8, background: '#FDF2F8', border: '1px solid #FBCFE8' }}>
                  <div style={{ fontSize: 11, color: '#BE185D' }}>Reporting Consistency</div>
                  <div style={{ fontWeight: 700, fontSize: 16, color: '#9D174D' }}>
                    {activeBreakdown.reportingConsistencyRate != null ? `${activeBreakdown.reportingConsistencyRate}%` : '—'}
                  </div>
                </div>
              </div>

              {Array.isArray(activeBreakdown.taskContributions) && activeBreakdown.taskContributions.length > 0 && (
                <div>
                  <h4 style={{ fontSize: 12.5, fontWeight: 700, margin: '0 0 8px' }}>Task Contribution Breakdown</h4>
                  <div className="cu-table-scroll">
                    <table className="cu-table">
                      <thead>
                        <tr>
                          <th>Code</th>
                          <th>Task Title</th>
                          <th>Status</th>
                          <th>Approved Progress</th>
                          <th>Hours (Act / Est)</th>
                          <th>Quality</th>
                        </tr>
                      </thead>
                      <tbody>
                        {activeBreakdown.taskContributions.slice(0, 15).map((tc) => (
                          <tr
                            key={tc.taskId}
                            style={{ cursor: 'pointer' }}
                            onClick={() => navigate('/TaskList', { state: { taskId: tc.taskId } })}
                          >
                            <td><span className="cu-code-pill">{tc.taskCode}</span></td>
                            <td style={{ fontWeight: 600 }}>{tc.taskTitle}</td>
                            <td>{tc.taskStatus}</td>
                            <td><ProgressBar value={tc.approvedProgress ?? 0} /></td>
                            <td>{tc.actualHours ?? 0}h / {tc.estimatedHours ?? 0}h</td>
                            <td>{tc.avgQualityScore != null ? `${tc.avgQualityScore}/3` : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {Array.isArray(activeBreakdown.recentFeedback) && activeBreakdown.recentFeedback.length > 0 && (
                <div>
                  <h4 style={{ fontSize: 12.5, fontWeight: 700, margin: '0 0 8px' }}>Manager Feedback</h4>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {activeBreakdown.recentFeedback.slice(0, 8).map((fb) => (
                      <div key={fb.submissionId} style={{ padding: '8px 10px', borderRadius: 6, background: '#F8FAFC', border: '1px solid #E2E8F0', fontSize: 12 }}>
                        <strong>{fb.taskCode}</strong> ({cleanPersonName(fb.reviewerName)}): {fb.feedback}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
        )
      )}

      {activeTab === 'reviews' && (
        <div className="cu-table-wrap">
          <div className="cu-table-scroll">
            <table className="cu-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Department</th>
                  <th>Cycle</th>
                  <th>Rating</th>
                  <th>Task Goals</th>
                  <th>Composite Score</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {reviews.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: 24, color: '#64748B' }}>
                      No formal performance reviews recorded yet.
                    </td>
                  </tr>
                ) : (
                  reviews.map((rev) => (
                    <tr key={rev.id}>
                      <td style={{ fontWeight: 600 }}>{cleanPersonName(rev.name) || '—'}</td>
                      <td>{rev.department || '—'}</td>
                      <td>{rev.reviewCycle || '—'}</td>
                      <td>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 600 }}>
                          <FaStar size={11} color="#F59E0B" />
                          {rev.rating != null ? Number(rev.rating).toFixed(1) : '—'}
                        </span>
                      </td>
                      <td>{rev.achievedGoals ?? 0}/{rev.totalGoals ?? 0}</td>
                      <td>{rev.compositeScore != null ? `${rev.compositeScore}%` : '—'}</td>
                      <td>
                        <span className="cu-status-pill" style={{ background: '#F1F5F9', color: '#334155' }}>
                          {rev.status || 'Pending'}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Admin Scoring Policy Modal */}
      {policyModalOpen && policyDraft && (
        <div className="cu-modal-backdrop" onClick={() => setPolicyModalOpen(false)}>
          <div className="cu-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <div className="cu-modal-head">
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Configure Performance Scoring Policy</h3>
              <button type="button" className="cu-icon-btn" onClick={() => setPolicyModalOpen(false)}>
                <FaTimes size={12} />
              </button>
            </div>
            <div className="cu-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {[
                { key: 'weightTaskCompletion', label: 'Task Completion (%)' },
                { key: 'weightOnTimeDelivery', label: 'On-Time Delivery (%)' },
                { key: 'weightManagerQuality', label: 'Approved Work Quality (%)' },
                { key: 'weightReportingConsistency', label: 'Reporting Compliance (%)' },
                { key: 'weightApprovedProgress', label: 'Approved Task Progress (%)' },
              ].map((f) => (
                <label key={f.key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
                  <span>{f.label}</span>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="1"
                    className="cu-input"
                    style={{ width: 90 }}
                    value={policyDraft[f.key] ?? 0}
                    onChange={(e) => setPolicyDraft((p) => ({ ...p, [f.key]: Number(e.target.value) }))}
                  />
                </label>
              ))}
              <div style={{ fontSize: 12, color: '#64748B', borderTop: '1px solid #F1F5F9', paddingTop: 8 }}>
                Total:{' '}
                <strong>
                  {Number(policyDraft.weightTaskCompletion || 0) +
                    Number(policyDraft.weightOnTimeDelivery || 0) +
                    Number(policyDraft.weightManagerQuality || 0) +
                    Number(policyDraft.weightReportingConsistency || 0) +
                    Number(policyDraft.weightApprovedProgress || 0)}
                  %
                </strong>{' '}
                (must equal 100%)
              </div>
            </div>
            <div className="cu-modal-foot">
              <button type="button" className="cu-btn cu-btn-outline cu-btn-sm" onClick={() => setPolicyModalOpen(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="cu-btn cu-btn-outline cu-btn-sm"
                disabled={savingPolicy}
                onClick={() => handleSavePolicy(false)}
              >
                Save as Draft
              </button>
              <button
                type="button"
                className="cu-btn cu-btn-primary cu-btn-sm"
                disabled={savingPolicy}
                onClick={() => handleSavePolicy(true)}
              >
                Activate Official Policy
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
