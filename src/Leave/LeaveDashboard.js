import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import axios from 'axios';
import {
  FaClock,
  FaUsers,
  FaCalendarAlt,
  FaCog,
  FaSync,
  FaExclamationTriangle,
  FaShieldAlt,
  FaWallet,
  FaUndo,
  FaClipboardList,
  FaCheckCircle,
  FaTimesCircle,
  FaUserClock,
} from 'react-icons/fa';
import { toast, ToastContainer } from '../components/Toast';
import LoadingSpinner from '../components/LoadingSpinner';
import WorkdayHubStrip from '../components/WorkdayHubStrip';
import LeaveManagement from './LeaveManagement';
import LeavePolicy from './LeavePolicy';
import LeaveBalanceManager from './LeaveBalanceManager';
import {
  LEAVE_API,
  getLeaveAuthHeaders,
  getNormalizedLeaveRole,
  unwrapApiData,
  extractApiErrorMessage,
  formatLeaveTypeLabel,
  formatDisplayDate,
  toDateOnlyString,
} from './leaveApi';
import {
  LeaveApprovalModal,
  ScopedLeaveTable,
  TeamCalendarAndOverlaps,
  StatusBadge,
} from './LeaveTeamPanels';

const LeaveDashboard = ({ user }) => {
  const role = getNormalizedLeaveRole(user);

  const [initialLoading, setInitialLoading] = useState(role !== 'EMPLOYEE');
  const [refreshing, setRefreshing] = useState(false);
  const [fetching, setFetching] = useState(false);
  const employeesRef = useRef([]);
  const hasLoadedOnceRef = useRef(false);

  const [dashboard, setDashboard] = useState({
    myLeaves: [],
    teamLeaves: [],
    pendingApprovals: [],
    allLeaves: [],
    missingApproverLeaves: [],
    taskOverlaps: [],
    stats: null,
  });

  const [overview, setOverview] = useState({
    items: [],
    page: 0,
    size: 5,
    totalElements: 0,
    totalPages: 0,
    summary: null,
    missingApproverCount: 0,
  });

  const [branches, setBranches] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [calendarLeaves, setCalendarLeaves] = useState([]);
  const [attendanceRecords, setAttendanceRecords] = useState([]);
  const [activePolicy, setActivePolicy] = useState(null);
  const [myBalanceSummary, setMyBalanceSummary] = useState(null);
  const [showMissingApproverModal, setShowMissingApproverModal] = useState(false);

  const [filters, setFilters] = useState({
    branchId: '',
    departmentId: '',
    employeeId: '',
    leaveTypeId: '',
    status: '',
    startDate: '',
    endDate: '',
    search: '',
    page: 1,
    size: 5,
  });

  const [activeTab, setActiveTab] = useState(() => {
    if (role === 'MANAGER') return 'pending';
    if (role === 'HR') return 'pending';
    if (role === 'ADMIN') return 'overview';
    return 'my';
  });

  const [modalState, setModalState] = useState({
    open: false,
    type: null,
    leave: null,
    remarks: '',
    submitting: false,
  });

  const loadReferenceData = useCallback(async () => {
    const headers = getLeaveAuthHeaders();
    const [brRes, deptRes, holRes, empRes, polRes] = await Promise.all([
      axios.get(LEAVE_API.GET_ACTIVE_BRANCHES, { headers }).catch(() => ({ data: [] })),
      axios.get(LEAVE_API.GET_ACTIVE_DEPARTMENTS, { headers }).catch(() => ({ data: [] })),
      axios.get(LEAVE_API.GET_ALL_HOLIDAYS, { headers }).catch(() => ({ data: [] })),
      axios.get(LEAVE_API.EMPLOYEES_DROPDOWN, { headers }).catch(() => ({ data: [] })),
      axios.get(LEAVE_API.GET_ACTIVE_POLICY, { headers }).catch(() => ({ data: null })),
    ]);

    const br = unwrapApiData(brRes.data);
    const dept = unwrapApiData(deptRes.data);
    const hol = unwrapApiData(holRes.data);
    const emps = unwrapApiData(empRes.data);
    const pol = polRes?.data ? unwrapApiData(polRes.data) : null;

    setBranches(Array.isArray(br) ? br : []);
    setDepartments(Array.isArray(dept) ? dept : []);
    setHolidays(Array.isArray(hol) ? hol : []);
    const empList = Array.isArray(emps) ? emps : [];
    employeesRef.current = empList;
    setEmployees(empList);
    setActivePolicy(pol && typeof pol === 'object' ? pol : null);
  }, []);

  const loadRoleDashboard = useCallback(
    async (isRefresh = false) => {
      if (role === 'EMPLOYEE') {
        setInitialLoading(false);
        return;
      }
      if (isRefresh) setRefreshing(true);
      else if (hasLoadedOnceRef.current) setFetching(true);
      else setInitialLoading(true);

      try {
        const headers = getLeaveAuthHeaders();
        const now = new Date();
        const calStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        const calEnd = new Date(now.getFullYear(), now.getMonth() + 2, 0);

        const selectedEmpObj = filters.employeeId
          ? employeesRef.current.find((e) => String(e.id) === String(filters.employeeId))
          : null;
        const effectiveSearch = filters.search.trim() || selectedEmpObj?.name || undefined;

        const requests = [
          axios.get(LEAVE_API.LEAVE_DASHBOARD, { headers, params: { page: 0, size: 50 } }),
          axios.get(LEAVE_API.CALENDAR_EVENTS, {
            headers,
            params: {
              startDate: toDateOnlyString(calStart),
              endDate: toDateOnlyString(calEnd),
            },
          }),
          axios
            .get(LEAVE_API.GET_ALL_ATTENDANCE, {
              headers,
              params: {
                startDate: toDateOnlyString(calStart),
                endDate: toDateOnlyString(calEnd),
                ...(filters.branchId ? { branchId: filters.branchId } : {}),
                ...(filters.departmentId ? { departmentId: filters.departmentId } : {}),
              },
            })
            .catch(() => ({ data: [] })),
        ];

        if (role === 'HR' || role === 'ADMIN') {
          requests.push(
            axios.get(LEAVE_API.LEAVE_OVERVIEW, {
              headers,
              params: {
                page: filters.page,
                size: filters.size,
                status: filters.status || undefined,
                branchId: role === 'ADMIN' ? (filters.branchId || undefined) : undefined,
                departmentId: role === 'ADMIN' ? (filters.departmentId || undefined) : undefined,
                leaveTypeId: filters.leaveTypeId || undefined,
                startDate: filters.startDate || undefined,
                endDate: filters.endDate || undefined,
                search: effectiveSearch,
              },
            })
          );
        }

        if (!hasLoadedOnceRef.current) {
          await loadReferenceData();
        }

        const [dashRes, calRes, attRes, ovRes] = await Promise.all(requests);
        const dashData = unwrapApiData(dashRes.data);
        setDashboard({
          myLeaves: dashData?.myLeaves || [],
          teamLeaves: dashData?.teamLeaves || [],
          pendingApprovals: dashData?.pendingApprovals || [],
          allLeaves: dashData?.allLeaves || [],
          missingApproverLeaves: dashData?.missingApproverLeaves || [],
          taskOverlaps: dashData?.taskOverlaps || [],
          stats: dashData?.stats || null,
        });

        const calData = unwrapApiData(calRes.data);
        setCalendarLeaves(Array.isArray(calData) ? calData : []);

        const attData = unwrapApiData(attRes?.data);
        setAttendanceRecords(Array.isArray(attData) ? attData : []);

        if (ovRes) {
          const ovData = unwrapApiData(ovRes.data);
          setOverview({
            items: ovData?.items || [],
            page: ovData?.page ?? 0,
            size: ovData?.size ?? filters.size,
            totalElements: ovData?.totalElements ?? 0,
            totalPages: ovData?.totalPages ?? 0,
            summary: ovData?.summary || null,
            missingApproverCount: ovData?.missingApproverCount ?? 0,
          });
        }

        hasLoadedOnceRef.current = true;
        if (isRefresh) {
          toast.success('Refreshed', 'Leave dashboard updated');
        }
      } catch (error) {
        toast.error('Error', extractApiErrorMessage(error, 'Failed to load leave dashboard'));
      } finally {
        setInitialLoading(false);
        setFetching(false);
        setRefreshing(false);
      }
    },
    [role, filters, loadReferenceData]
  );

  useEffect(() => {
    setActiveTab((prev) => {
      if (role === 'MANAGER' && !['pending', 'team', 'calendar', 'balances'].includes(prev)) return 'pending';
      if (role === 'HR' && !['pending', 'overview', 'calendar', 'balances', 'policies'].includes(prev)) return 'pending';
      if (role === 'ADMIN' && !['overview', 'calendar'].includes(prev)) return 'overview';
      return prev;
    });
  }, [role]);

  useEffect(() => {
    loadRoleDashboard(false);
  }, [loadRoleDashboard]);

  useEffect(() => {
    if (activeTab !== 'balances' || role !== 'MANAGER') return;
    const headers = getLeaveAuthHeaders();
    axios
      .get(LEAVE_API.MY_BALANCES, { headers })
      .then((res) => {
        const b = unwrapApiData(res.data);
        setMyBalanceSummary(b && typeof b === 'object' ? b : null);
      })
      .catch(() => {});
  }, [activeTab, role]);

  useEffect(() => {
    const syncHandler = () => {
      loadReferenceData();
      loadRoleDashboard(false);
    };
    window.addEventListener('hrms_active_policy_updated', syncHandler);
    window.addEventListener('hrms_attendance_updated', syncHandler);
    return () => {
      window.removeEventListener('hrms_active_policy_updated', syncHandler);
      window.removeEventListener('hrms_attendance_updated', syncHandler);
    };
  }, [loadReferenceData, loadRoleDashboard]);

  const visibleDepartments = useMemo(() => {
    if (!filters.branchId) return departments;
    return departments.filter((d) => String(d.branchId ?? d.branch?.id ?? '') === String(filters.branchId));
  }, [departments, filters.branchId]);

  const scopedEmployeesForFilter = useMemo(() => {
    if (role === 'MANAGER' || role === 'HR') {
      const sourceLeaves =
        role === 'MANAGER'
          ? [...(dashboard.teamLeaves || []), ...(dashboard.pendingApprovals || [])]
          : [...(dashboard.pendingApprovals || []), ...(dashboard.allLeaves || []), ...(overview.items || [])];
      const teamMap = new Map();
      sourceLeaves.forEach((l) => {
        if (l?.employeeId != null) {
          const full = employees.find((e) => String(e.id) === String(l.employeeId));
          teamMap.set(String(l.employeeId), {
            id: l.employeeId,
            name: full?.name || l.employeeName,
            departmentId: full?.departmentId || l.departmentId || null,
            departmentName: full?.departmentName || l.departmentName || '-',
            branchId: full?.branchId || l.branchId || null,
            branchName: full?.branchName || l.branchName || '-',
          });
        }
      });
      return Array.from(teamMap.values());
    }
    return employees.filter((e) => {
      if (filters.branchId && String(e.branchId ?? e.branch?.id ?? '') !== String(filters.branchId)) return false;
      if (filters.departmentId && String(e.departmentId ?? e.department?.id ?? '') !== String(filters.departmentId)) return false;
      return true;
    });
  }, [role, employees, dashboard.teamLeaves, dashboard.pendingApprovals, dashboard.allLeaves, overview.items, filters.branchId, filters.departmentId]);

  const filteredOverviewItems = useMemo(() => {
    if (!filters.employeeId) return overview.items;
    return overview.items.filter(
      (item) => String(item.employeeId || '') === String(filters.employeeId)
    );
  }, [overview.items, filters.employeeId]);

  const filterListClient = useCallback(
    (list) =>
      (Array.isArray(list) ? list : []).filter((item) => {
        if (filters.employeeId && String(item.employeeId || '') !== String(filters.employeeId)) return false;
        if (filters.status && String(item.status || '').toUpperCase() !== String(filters.status).toUpperCase()) return false;
        if (filters.leaveTypeId && String(item.leaveTypeId || '') !== String(filters.leaveTypeId)) return false;
        if (filters.startDate && String(item.endDate || item.startDate) < filters.startDate) return false;
        if (filters.endDate && String(item.startDate || '') > filters.endDate) return false;
        if (filters.search.trim()) {
          const q = filters.search.trim().toLowerCase();
          const name = String(item.employeeName || '').toLowerCase();
          const code = String(item.employeeCode || '').toLowerCase();
          if (!name.includes(q) && !code.includes(q)) return false;
        }
        return true;
      }),
    [filters]
  );

  const filteredCalendarLeaves = useMemo(() => {
    const raw = role === 'MANAGER' ? dashboard.teamLeaves : calendarLeaves;
    return filterListClient(raw);
  }, [role, dashboard.teamLeaves, calendarLeaves, filterListClient]);

  if (role === 'EMPLOYEE') {
    return <LeaveManagement user={user} />;
  }

  const handleOpenAction = (type, leave) => {
    setModalState({ open: true, type, leave, remarks: '', submitting: false });
  };

  const handleConfirmAction = async () => {
    if (!modalState.leave) return;
    if (modalState.type === 'reject' && !modalState.remarks.trim()) {
      toast.warning('Validation', 'Please provide a rejection reason');
      return;
    }

    setModalState((prev) => ({ ...prev, submitting: true }));
    try {
      const url = modalState.type === 'approve' ? LEAVE_API.APPROVE_LEAVE : LEAVE_API.REJECT_LEAVE;
      const res = await axios.post(
        url,
        {
          leaveId: modalState.leave.leaveId,
          remarks: modalState.remarks.trim(),
        },
        { headers: getLeaveAuthHeaders() }
      );
      const msg = res.data?.message || unwrapApiData(res.data) || 'Decision recorded';
      toast.success('Success', typeof msg === 'string' ? msg : 'Decision recorded');
      setModalState({ open: false, type: null, leave: null, remarks: '', submitting: false });
      window.dispatchEvent(new Event('hrms_leave_updated'));
      await loadRoleDashboard(false);
    } catch (error) {
      toast.error('Action Failed', extractApiErrorMessage(error, 'Unable to process leave decision'));
      setModalState((prev) => ({ ...prev, submitting: false }));
    }
  };

  const handleResetFilters = () => {
    setFilters({
      branchId: '',
      departmentId: '',
      employeeId: '',
      leaveTypeId: '',
      status: '',
      startDate: '',
      endDate: '',
      search: '',
      page: 1,
      size: 5,
    });
  };

  if (initialLoading) {
    return <LoadingSpinner message="Loading leave dashboard..." />;
  }

  const summaryStats = role === 'HR' || role === 'ADMIN' ? overview.summary || dashboard.stats : dashboard.stats;
  const missingCount = dashboard.missingApproverLeaves?.length || overview.missingApproverCount || 0;

  const tabs =
    role === 'MANAGER'
      ? [
          { id: 'pending', label: 'Approvals', icon: <FaClock size={13} />, count: dashboard.pendingApprovals.length },
          { id: 'team', label: 'Leave Overview', icon: <FaUsers size={13} />, count: dashboard.teamLeaves.length },
          { id: 'calendar', label: 'Leave Calendar', icon: <FaCalendarAlt size={13} />, count: dashboard.taskOverlaps.length },
          { id: 'balances', label: 'Leave Balance', icon: <FaWallet size={13} />, count: 0 },
        ]
      : role === 'HR'
      ? [
          { id: 'pending', label: 'Approvals', icon: <FaClock size={13} />, count: dashboard.pendingApprovals.length },
          { id: 'overview', label: 'Leave Overview', icon: <FaUsers size={13} />, count: overview.totalElements },
          { id: 'calendar', label: 'Leave Calendar', icon: <FaCalendarAlt size={13} />, count: filteredCalendarLeaves.length },
          { id: 'balances', label: 'Leave Balance', icon: <FaWallet size={13} />, count: 0 },
          { id: 'policies', label: 'Leave Policies', icon: <FaCog size={13} />, count: 0 },
        ]
      : [
          { id: 'overview', label: 'Leave Overview', icon: <FaShieldAlt size={13} />, count: overview.totalElements },
          { id: 'calendar', label: 'Leave Calendar', icon: <FaCalendarAlt size={13} />, count: filteredCalendarLeaves.length },
        ];

  return (
    <>
      <ToastContainer />
      <div className="emp-root">
        <WorkdayHubStrip activeModule="leave" />

        {/* Compact Header */}
        <div className="emp-header" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <h1 className="emp-title" style={{ margin: 0 }}>Leave Management</h1>
            <span
              style={{
                fontSize: '11px',
                fontWeight: 700,
                padding: '3px 10px',
                borderRadius: '999px',
                background: '#fdf2f8',
                color: '#9d174d',
                border: '1px solid #fbcfe8',
              }}
            >
              {role === 'ADMIN'
                ? 'Admin · Read-Only'
                : role === 'HR'
                ? `HR Branch Scope${scopedEmployeesForFilter[0]?.branchName && scopedEmployeesForFilter[0].branchName !== '-' ? ` · ${scopedEmployeesForFilter[0].branchName}` : ''}`
                : 'Manager Team'}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            {fetching && (
              <span style={{ fontSize: '12px', color: '#9d174d', fontWeight: 600 }}>
                Updating...
              </span>
            )}
            <button
              type="button"
              className="refresh-btn"
              onClick={() => loadRoleDashboard(true)}
              disabled={refreshing}
            >
              <FaSync size={12} /> {refreshing ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>
        </div>

        {/* Compact Filter Bar */}
        <div
          className="emp-table-card"
          style={{ padding: '12px 14px', marginBottom: '16px' }}
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))',
              gap: '8px',
              alignItems: 'center',
            }}
          >
            {role === 'ADMIN' && (
              <select
                className="filter-select"
                aria-label="Filter by branch"
                value={filters.branchId}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, branchId: e.target.value, departmentId: '', employeeId: '', page: 1 }))
                }
              >
                <option value="">All Branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}
            {role === 'ADMIN' && (
              <select
                className="filter-select"
                aria-label="Filter by department"
                value={filters.departmentId}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, departmentId: e.target.value, employeeId: '', page: 1 }))
                }
              >
                <option value="">All Departments</option>
                {visibleDepartments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            )}
            <select
              className="filter-select"
              aria-label="Filter by employee"
              value={filters.employeeId}
              onChange={(e) => setFilters((f) => ({ ...f, employeeId: e.target.value, page: 1 }))}
            >
              <option value="">All Employees</option>
              {scopedEmployeesForFilter.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name}
                </option>
              ))}
            </select>
            <select
              className="filter-select"
              aria-label="Filter by status"
              value={filters.status}
              onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value, page: 1 }))}
            >
              <option value="">All Statuses</option>
              <option value="PENDING">Pending Manager</option>
              <option value="PENDING_L2">Pending HR</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
            </select>
            <input
              type="date"
              className="filter-select"
              title="From date"
              aria-label="From date"
              value={filters.startDate}
              onChange={(e) => setFilters((f) => ({ ...f, startDate: e.target.value, page: 1 }))}
            />
            <input
              type="date"
              className="filter-select"
              title="To date"
              aria-label="To date"
              value={filters.endDate}
              onChange={(e) => setFilters((f) => ({ ...f, endDate: e.target.value, page: 1 }))}
            />
            <input
              type="text"
              className="filter-select"
              placeholder="Search employee..."
              value={filters.search}
              onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value, page: 1 }))}
            />
            <button
              type="button"
              onClick={handleResetFilters}
              className="calendar-nav-btn"
              style={{ height: '38px', justifyContent: 'center', fontWeight: 700, color: '#9d174d', gap: '6px' }}
            >
              <FaUndo size={11} /> Reset
            </button>
          </div>
        </div>

        {/* Production-Level KPI Summary Cards */}
        {summaryStats && (() => {
          const totalCount = Number(summaryStats.total ?? 0);
          const pct = (val) => (totalCount > 0 ? Math.min(100, Math.round((Number(val || 0) / totalCount) * 100)) : 0);
          const kpiCards = [
            {
              key: '',
              label: 'TOTAL REQUESTS',
              sub: 'All requests in scope',
              value: totalCount,
              accent: '#9d174d',
              softBg: '#fdf2f8',
              icon: <FaClipboardList size={16} />,
              share: 100,
            },
            {
              key: 'PENDING',
              label: 'PENDING MANAGER',
              sub: 'Awaiting Step 1 review',
              value: Number(summaryStats.pendingManager ?? 0),
              accent: '#d97706',
              softBg: '#fffbeb',
              icon: <FaUserClock size={16} />,
              share: pct(summaryStats.pendingManager),
            },
            {
              key: 'PENDING_L2',
              label: 'PENDING HR',
              sub: 'Awaiting HR final approval',
              value: Number(summaryStats.pendingHr ?? 0),
              accent: '#2563eb',
              softBg: '#eff6ff',
              icon: <FaClock size={16} />,
              share: pct(summaryStats.pendingHr),
            },
            {
              key: 'APPROVED',
              label: 'APPROVED',
              sub: 'Completed requests',
              value: Number(summaryStats.approved ?? 0),
              accent: '#059669',
              softBg: '#ecfdf5',
              icon: <FaCheckCircle size={16} />,
              share: pct(summaryStats.approved),
            },
            {
              key: 'REJECTED',
              label: 'REJECTED',
              sub: 'Declined requests',
              value: Number(summaryStats.rejected ?? 0),
              accent: '#dc2626',
              softBg: '#fef2f2',
              icon: <FaTimesCircle size={16} />,
              share: pct(summaryStats.rejected),
            },
          ];

          return (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))',
                gap: '14px',
                marginBottom: '18px',
              }}
            >
              {kpiCards.map((card) => {
                const isActive = filters.status === card.key && card.key !== '';
                return (
                  <button
                    key={card.label}
                    type="button"
                    onClick={() => {
                      setFilters((f) => ({
                        ...f,
                        status: f.status === card.key ? '' : card.key,
                        page: 1,
                      }));
                    }}
                    style={{
                      background: '#ffffff',
                      border: isActive ? `1.5px solid ${card.accent}` : '1px solid #e2e8f0',
                      borderRadius: '14px',
                      padding: '16px 16px 14px',
                      textAlign: 'left',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: '10px',
                      boxShadow: isActive
                        ? `0 6px 18px ${card.accent}22`
                        : '0 1px 3px rgba(15, 23, 42, 0.05), 0 4px 12px rgba(15, 23, 42, 0.03)',
                      transition: 'transform 0.15s ease, box-shadow 0.15s ease, border-color 0.15s ease',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px', width: '100%' }}>
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            letterSpacing: '0.05em',
                            color: '#64748b',
                            textTransform: 'uppercase',
                          }}
                        >
                          {card.label}
                        </div>
                        <div
                          style={{
                            fontSize: '28px',
                            fontWeight: 800,
                            lineHeight: 1.15,
                            marginTop: '6px',
                            color: card.key === '' ? '#0f172a' : card.accent,
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {card.value}
                        </div>
                      </div>
                      <div
                        style={{
                          width: '38px',
                          height: '38px',
                          borderRadius: '10px',
                          background: card.softBg,
                          color: card.accent,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        {card.icon}
                      </div>
                    </div>

                    <div style={{ width: '100%' }}>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          fontSize: '11.5px',
                          color: '#64748b',
                          marginBottom: '6px',
                        }}
                      >
                        <span>{card.sub}</span>
                        {card.key !== '' && (
                          <span style={{ fontWeight: 700, color: card.accent, fontVariantNumeric: 'tabular-nums' }}>
                            {card.share}%
                          </span>
                        )}
                      </div>
                      <div
                        style={{
                          width: '100%',
                          height: '5px',
                          borderRadius: '999px',
                          background: '#f1f5f9',
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            width: `${totalCount > 0 ? card.share : 0}%`,
                            height: '100%',
                            borderRadius: '999px',
                            background: card.accent,
                            transition: 'width 0.3s ease',
                          }}
                        />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          );
        })()}

        {/* Compact Unassigned Approver Warning */}
        {missingCount > 0 && (
          <div
            style={{
              background: '#fef3c7',
              border: '1px solid #f59e0b',
              color: '#92400e',
              borderRadius: '10px',
              padding: '10px 14px',
              marginBottom: '16px',
              fontSize: '13px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '10px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600 }}>
              <FaExclamationTriangle size={15} />
              <span>{missingCount} requests have no assigned approver.</span>
            </div>
            <button
              type="button"
              onClick={() => setShowMissingApproverModal(true)}
              style={{
                background: '#fff',
                border: '1px solid #d97706',
                color: '#92400e',
                borderRadius: '8px',
                padding: '5px 12px',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              View Details
            </button>
          </div>
        )}

        {/* Navigation Tabs */}
        <div
          style={{
            display: 'flex',
            gap: '6px',
            marginBottom: '16px',
            borderBottom: '1px solid var(--border-light)',
            flexWrap: 'wrap',
          }}
        >
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '7px',
                padding: '9px 16px',
                border: 'none',
                borderRadius: '10px 10px 0 0',
                cursor: 'pointer',
                fontSize: '13px',
                fontWeight: 600,
                background: activeTab === t.id ? 'var(--accent-indigo, #9d174d)' : 'transparent',
                color: activeTab === t.id ? '#fff' : 'var(--text-secondary)',
              }}
            >
              {t.icon}
              <span>{t.label}</span>
              {t.count > 0 && (
                <span
                  style={{
                    background: activeTab === t.id ? 'rgba(255,255,255,0.22)' : '#fdf2f8',
                    color: activeTab === t.id ? '#fff' : '#9d174d',
                    padding: '1px 7px',
                    borderRadius: '12px',
                    fontSize: '11px',
                  }}
                >
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* APPROVALS TAB (MANAGER / HR) */}
        {activeTab === 'pending' && (role === 'MANAGER' || role === 'HR') && (() => {
          const pendingApprovalIds = new Set(
            (dashboard.pendingApprovals || []).map((p) => p.leaveId || p.id)
          );
          const hrPoolMap = new Map();
          [...(dashboard.allLeaves || []), ...(overview.items || [])].forEach((item) => {
            const key = item?.leaveId || item?.id;
            if (key != null && !hrPoolMap.has(key)) {
              hrPoolMap.set(key, item);
            }
          });
          const hrPool = Array.from(hrPoolMap.values());

          const otherHrPendingLeaves =
            role === 'HR'
              ? filterListClient(
                  hrPool.filter(
                    (l) =>
                      String(l.status || '').toUpperCase() === 'PENDING_L2' &&
                      !pendingApprovalIds.has(l.leaveId || l.id)
                  )
                )
              : [];
          const awaitingManagerLeaves =
            role === 'HR'
              ? filterListClient(
                  hrPool.filter(
                    (l) =>
                      String(l.status || '').toUpperCase() === 'PENDING' &&
                      !pendingApprovalIds.has(l.leaveId || l.id)
                  )
                )
              : [];
          const filteredPending = filterListClient(dashboard.pendingApprovals);

          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="emp-table-card" style={{ borderRadius: '14px', overflow: 'hidden' }}>
                <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h2 style={{ fontSize: '15px', fontWeight: 700, margin: 0 }}>
                    {role === 'MANAGER' ? 'Pending Manager Approvals' : 'Pending HR Approvals'}
                  </h2>
                  <span style={{ fontSize: '12px', fontWeight: 700, color: '#9d174d', background: '#fdf2f8', padding: '2px 10px', borderRadius: '999px' }}>
                    {filteredPending.length}
                  </span>
                </div>
                <ScopedLeaveTable
                  leaves={filteredPending}
                  showOrgCols={role === 'HR'}
                  allowActions
                  onOpenAction={handleOpenAction}
                  emptyTitle="No pending approvals assigned to you"
                  emptySubtitle="Requests awaiting your decision appear here"
                />
              </div>

              {role === 'HR' && otherHrPendingLeaves.length > 0 && (
                <div className="emp-table-card" style={{ borderRadius: '14px', overflow: 'hidden' }}>
                  <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h2 style={{ fontSize: '15px', fontWeight: 700, margin: 0 }}>
                      Pending HR — Assigned to Another HR Reviewer
                    </h2>
                    <span style={{ fontSize: '12px', fontWeight: 700, color: '#1d4ed8', background: '#eff6ff', padding: '2px 10px', borderRadius: '999px' }}>
                      {otherHrPendingLeaves.length}
                    </span>
                  </div>
                  <ScopedLeaveTable
                    leaves={otherHrPendingLeaves}
                    showOrgCols
                    allowActions={false}
                    emptyTitle="No requests assigned to other HR reviewers"
                  />
                </div>
              )}

              {role === 'HR' && awaitingManagerLeaves.length > 0 && (
                <div className="emp-table-card" style={{ borderRadius: '14px', overflow: 'hidden' }}>
                  <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h2 style={{ fontSize: '15px', fontWeight: 700, margin: 0 }}>
                      Awaiting Manager Approval (Step 1)
                    </h2>
                    <span style={{ fontSize: '12px', fontWeight: 700, color: '#b45309', background: '#fffbeb', padding: '2px 10px', borderRadius: '999px' }}>
                      {awaitingManagerLeaves.length}
                    </span>
                  </div>
                  <ScopedLeaveTable
                    leaves={awaitingManagerLeaves}
                    showOrgCols
                    allowActions={false}
                    emptyTitle="No requests awaiting manager approval"
                  />
                </div>
              )}

              {role === 'MANAGER' && (
                <TeamCalendarAndOverlaps
                  leaves={filteredCalendarLeaves}
                  holidays={holidays}
                  taskOverlaps={dashboard.taskOverlaps}
                  employees={scopedEmployeesForFilter}
                  attendanceRecords={attendanceRecords}
                  activePolicy={activePolicy}
                  title="Team Leave Calendar & Availability"
                />
              )}
            </div>
          );
        })()}

        {/* TEAM OVERVIEW (MANAGER) */}
        {activeTab === 'team' && role === 'MANAGER' && (
          <div className="emp-table-card">
            <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border-light)' }}>
              <h2 style={{ fontSize: '15px', fontWeight: 700, margin: 0 }}>Team Leave Overview</h2>
            </div>
            <ScopedLeaveTable
              leaves={filterListClient(dashboard.teamLeaves)}
              showOrgCols
              allowActions
              onOpenAction={handleOpenAction}
              emptyTitle="No team leave requests found"
              emptySubtitle="Requests submitted by your direct reports appear here"
            />
          </div>
        )}

        {/* LEAVE CALENDAR TAB */}
        {activeTab === 'calendar' && (
          <TeamCalendarAndOverlaps
            leaves={filteredCalendarLeaves}
            holidays={holidays}
            taskOverlaps={dashboard.taskOverlaps}
            employees={scopedEmployeesForFilter}
            attendanceRecords={attendanceRecords}
            activePolicy={activePolicy}
            title={
              role === 'MANAGER'
                ? 'Team Leave Calendar'
                : role === 'HR'
                ? 'Scoped Leave Calendar'
                : 'Company Leave Calendar'
            }
          />
        )}

        {/* HR / ADMIN LEAVE OVERVIEW TAB WITH 5-ROW PAGINATION */}
        {activeTab === 'overview' && (role === 'HR' || role === 'ADMIN') && (
          <div className="emp-table-card">
            <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <h2 style={{ fontSize: '15px', fontWeight: 700, margin: 0 }}>
                {role === 'ADMIN' ? 'Company Leave Overview (Read-Only)' : 'Scoped Employee Leaves'}
              </h2>
              <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                Showing {filteredOverviewItems.length} of {overview.totalElements} records
              </span>
            </div>

            <ScopedLeaveTable
              leaves={filteredOverviewItems}
              showOrgCols
              allowActions={role === 'HR'}
              onOpenAction={handleOpenAction}
              disablePagination
              emptyTitle="No matching employee leave records"
              emptySubtitle="Adjust filters to view records within your authorized scope"
            />

            {overview.totalPages > 1 && (
              <div className="emp-pagination" style={{ padding: '10px 16px' }}>
                <span className="emp-page-info">
                  Page {overview.page + 1} of {overview.totalPages} ({overview.totalElements} total · 5/page)
                </span>
                <div className="emp-page-controls">
                  <button
                    type="button"
                    className="emp-page-btn"
                    disabled={filters.page <= 1}
                    onClick={() => setFilters((f) => ({ ...f, page: Math.max(1, f.page - 1) }))}
                  >
                    ← Prev
                  </button>
                  <button
                    type="button"
                    className="emp-page-btn"
                    disabled={filters.page >= overview.totalPages}
                    onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}
                  >
                    Next →
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* LEAVE BALANCE TAB */}
        {activeTab === 'balances' && role === 'HR' && <LeaveBalanceManager user={user} embedded />}

        {activeTab === 'balances' && role === 'MANAGER' && (
          <div className="emp-table-card">
            <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <h2 style={{ fontSize: '15px', fontWeight: 700, margin: 0 }}>
                My Leave Balances
              </h2>
            </div>

            <div className="emp-table-wrap">
              <table className="emp-table">
                <thead>
                  <tr>
                    <th>Leave Type</th>
                    <th>Entitlement</th>
                    <th>Carried Forward</th>
                    <th>Used</th>
                    <th>Remaining</th>
                  </tr>
                </thead>
                <tbody>
                  {(myBalanceSummary?.balances || []).length > 0 ? (
                    myBalanceSummary.balances.map((b) => (
                      <tr key={b.leaveTypeId} className="emp-row">
                        <td style={{ fontWeight: 600 }}>{formatLeaveTypeLabel(b.leaveTypeName)}</td>
                        <td>{Number(b.totalAllocated || 0).toFixed(2)}</td>
                        <td>{Number(b.carriedForward || 0).toFixed(2)}</td>
                        <td>{Number(b.used || 0).toFixed(2)}</td>
                        <td style={{ fontWeight: 700, color: '#9d174d' }}>{Number(b.remaining || 0).toFixed(2)}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan="5" className="emp-empty">No balance entries available.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* HR LEAVE POLICIES TAB */}
        {activeTab === 'policies' && role === 'HR' && <LeavePolicy user={user} embedded />}

        {/* Missing Approver Details Modal */}
        {showMissingApproverModal && (
          <div
            className="emp-modal-overlay"
            onClick={() => setShowMissingApproverModal(false)}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(15,23,42,0.55)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 1060,
            }}
          >
            <div
              className="emp-modal"
              onClick={(e) => e.stopPropagation()}
              style={{
                background: '#fff',
                borderRadius: '16px',
                padding: '22px',
                width: '92%',
                maxWidth: '720px',
                maxHeight: '80vh',
                overflowY: 'auto',
                textAlign: 'left',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#92400e' }}>
                    Unassigned Approver Requests ({missingCount})
                  </h3>
                  <span style={{ fontSize: '12px', color: '#64748b' }}>
                    Reported explicitly for transparency — not automatically reassigned.
                  </span>
                </div>
                <button type="button" className="emp-modal-cancel" onClick={() => setShowMissingApproverModal(false)}>Close</button>
              </div>
              <div className="emp-table-wrap">
                <table className="emp-table">
                  <thead>
                    <tr>
                      <th>Request ID</th>
                      <th>Employee</th>
                      <th>Leave Type</th>
                      <th>Dates</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(dashboard.missingApproverLeaves || []).length > 0 ? (
                      dashboard.missingApproverLeaves.map((req, idx) => (
                        <tr key={req.leaveId || idx} className="emp-row">
                          <td style={{ fontWeight: 700 }}>#{req.leaveId || req.id || '-'}</td>
                          <td>
                            <div style={{ fontWeight: 600 }}>{req.employeeName || '-'}</div>
                            {req.departmentName && <div style={{ fontSize: '11px', color: '#64748b' }}>{req.departmentName}</div>}
                          </td>
                          <td>{formatLeaveTypeLabel(req.leaveType)}</td>
                          <td className="emp-date">{formatDisplayDate(req.startDate)} → {formatDisplayDate(req.endDate || req.startDate)}</td>
                          <td><StatusBadge status={req.status} /></td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan="5" className="emp-empty">
                          Filter Leave Overview to inspect unassigned requests ({missingCount} reported in company summary).
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        <LeaveApprovalModal
          open={modalState.open}
          type={modalState.type}
          leave={modalState.leave}
          remarks={modalState.remarks}
          onRemarksChange={(remarks) => setModalState((prev) => ({ ...prev, remarks }))}
          submitting={modalState.submitting}
          onClose={() => setModalState({ open: false, type: null, leave: null, remarks: '', submitting: false })}
          onConfirm={handleConfirmAction}
        />
      </div>
    </>
  );
};

export default LeaveDashboard;
