import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  FaWallet,
  FaCalculator,
  FaCalendarAlt,
  FaEdit,
  FaExclamationCircle,
  FaSearch,
  FaTimes,
  FaSave,
  FaSync,
  FaUserCheck,
} from 'react-icons/fa';
import axios from 'axios';
import { toast } from '../components/Toast';
import LoadingSpinner from '../components/LoadingSpinner';
import {
  LEAVE_API,
  getLeaveAuthHeaders,
  getNormalizedLeaveRole,
  unwrapApiData,
  extractApiErrorMessage,
  formatLeaveTypeLabel,
  formatDisplayDate,
  calculateJoiningProratedBalance,
} from './leaveApi';

const ROWS_PER_PAGE = 5;

const LeaveBalanceManager = ({ user, embedded = false }) => {
  const userRole = getNormalizedLeaveRole(user);
  const isHr = userRole === 'HR';

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const [leaveTypes, setLeaveTypes] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [departmentBalances, setDepartmentBalances] = useState([]);
  const [balanceYear, setBalanceYear] = useState(() => String(new Date().getFullYear()));
  const [searchQuery, setSearchQuery] = useState('');
  const [leaveTypeFilter, setLeaveTypeFilter] = useState('');
  const [currentPage, setCurrentPage] = useState(0);
  const [selectedEmpBalances, setSelectedEmpBalances] = useState(null);

  const [balanceForm, setBalanceForm] = useState({
    employeeId: '',
    leaveTypeId: '',
    year: String(new Date().getFullYear()),
    mode: 'JOINING_PRORATED',
    yearlyLeaveDays: '',
    totalAllocated: '',
    carriedForward: '',
    overwriteExisting: true,
  });

  const activeLeaveTypes = useMemo(
    () => leaveTypes.filter((lt) => lt.isActive !== false),
    [leaveTypes]
  );

  const fetchAllBalanceData = useCallback(
    async (yr, isManualRefresh = false) => {
      if (!isHr) {
        setLoading(false);
        return;
      }
      if (isManualRefresh) setRefreshing(true);
      else setLoading(true);

      try {
        const headers = getLeaveAuthHeaders();
        const [typesRes, empRes, balRes] = await Promise.all([
          axios.get(LEAVE_API.LEAVE_TYPES, { headers, params: { flag: 0 } }),
          axios.get(LEAVE_API.BALANCE_EMPLOYEES, { headers }).catch(() => ({ data: [] })),
          axios.get(LEAVE_API.DEPARTMENT_BALANCES, {
            headers,
            params: { year: Number(yr) || new Date().getFullYear() },
          }),
        ]);

        const rawTypes = unwrapApiData(typesRes.data);
        setLeaveTypes(Array.isArray(rawTypes) ? rawTypes : []);

        const rawEmps = unwrapApiData(empRes.data);
        setEmployees(Array.isArray(rawEmps) ? rawEmps : []);

        const rawBals = unwrapApiData(balRes.data);
        setDepartmentBalances(Array.isArray(rawBals) ? rawBals : []);

        if (isManualRefresh) {
          toast.success('Refreshed', 'Leave balances refreshed from database');
        }
      } catch (error) {
        toast.error('Error', extractApiErrorMessage(error, 'Failed to load leave balance data'));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [isHr]
  );

  useEffect(() => {
    const yrNum = Number(balanceYear);
    if (Number.isInteger(yrNum) && yrNum >= 2000 && yrNum <= 2100) {
      fetchAllBalanceData(yrNum, false);
    }
  }, [fetchAllBalanceData, balanceYear]);

  useEffect(() => {
    if (!isHr || !balanceForm.employeeId) {
      setSelectedEmpBalances(null);
      return;
    }
    const yr = Number(balanceForm.year);
    if (!Number.isInteger(yr) || yr < 2000 || yr > 2100) return;

    let cancelled = false;
    axios
      .get(LEAVE_API.GET_LEAVE_BALANCE(balanceForm.employeeId), {
        headers: getLeaveAuthHeaders(),
        params: { year: yr },
      })
      .then((res) => {
        if (!cancelled) {
          setSelectedEmpBalances(unwrapApiData(res.data));
        }
      })
      .catch(() => {
        if (!cancelled) setSelectedEmpBalances(null);
      });

    return () => {
      cancelled = true;
    };
  }, [isHr, balanceForm.employeeId, balanceForm.year]);

  const selectedEmployee = useMemo(() => {
    if (!balanceForm.employeeId) return null;
    const fromEmp = employees.find((e) => String(e.id) === String(balanceForm.employeeId));
    const fromDept = departmentBalances.find(
      (d) => String(d.employeeId) === String(balanceForm.employeeId)
    );
    if (!fromEmp && !fromDept) return null;
    return {
      id: fromEmp?.id ?? fromDept?.employeeId,
      name: fromEmp?.name ?? fromDept?.employeeName,
      employeeCode: fromEmp?.employeeCode ?? fromDept?.employeeCode,
      email: fromEmp?.email ?? fromDept?.email ?? selectedEmpBalances?.email,
      phone: fromEmp?.phone ?? fromDept?.phone ?? selectedEmpBalances?.phone,
      designationName:
        fromEmp?.designationName ?? fromDept?.designationName ?? selectedEmpBalances?.designationName,
      joiningDate:
        fromEmp?.joiningDate ?? fromDept?.joiningDate ?? selectedEmpBalances?.joiningDate,
      departmentName:
        fromEmp?.departmentName ?? fromDept?.departmentName ?? selectedEmpBalances?.departmentName,
      branchName: fromEmp?.branchName ?? fromDept?.branchName ?? selectedEmpBalances?.branchName,
      reportingManagerName:
        fromEmp?.reportingManagerName ??
        fromDept?.reportingManagerName ??
        selectedEmpBalances?.reportingManagerName,
    };
  }, [employees, departmentBalances, selectedEmpBalances, balanceForm.employeeId]);

  const selectedLeaveType = useMemo(
    () => activeLeaveTypes.find((lt) => String(lt.id) === String(balanceForm.leaveTypeId)) || null,
    [activeLeaveTypes, balanceForm.leaveTypeId]
  );

  const effectiveYearlyInput = useMemo(() => {
    if (balanceForm.yearlyLeaveDays !== '') return Number(balanceForm.yearlyLeaveDays);
    if (selectedLeaveType?.maxDaysPerYear != null) return Number(selectedLeaveType.maxDaysPerYear);
    return NaN;
  }, [balanceForm.yearlyLeaveDays, selectedLeaveType]);

  const liveJoiningPreview = useMemo(() => {
    if (balanceForm.mode !== 'JOINING_PRORATED') return null;
    const joiningDate = selectedEmployee?.joiningDate || null;
    const yr = Number(balanceForm.year) || new Date().getFullYear();

    if (selectedEmployee && joiningDate && Number.isFinite(effectiveYearlyInput) && effectiveYearlyInput >= 0) {
      const calc = calculateJoiningProratedBalance(joiningDate, effectiveYearlyInput, yr);
      return {
        hasSingleEmployee: true,
        employeeName: selectedEmployee.name,
        joiningDate,
        yearlyDays: effectiveYearlyInput,
        ...calc,
      };
    }

    if (!selectedEmployee && Number.isFinite(effectiveYearlyInput) && effectiveYearlyInput > 0) {
      return {
        hasSingleEmployee: false,
        yearlyDays: effectiveYearlyInput,
        monthlyRate: Math.round((effectiveYearlyInput / 12) * 100) / 100,
        eligibleCount: employees.filter((e) => Boolean(e.joiningDate)).length,
        totalEmployees: employees.length,
      };
    }

    return null;
  }, [balanceForm.mode, balanceForm.year, selectedEmployee, effectiveYearlyInput, employees]);

  const flattenedRows = useMemo(() => {
    const rows = [];
    departmentBalances.forEach((empSummary) => {
      const empMeta = employees.find((e) => String(e.id) === String(empSummary.employeeId));
      const enrichedEmp = {
        ...empSummary,
        joiningDate: empSummary.joiningDate ?? empMeta?.joiningDate ?? null,
        email: empSummary.email ?? empMeta?.email ?? null,
        designationName: empSummary.designationName ?? empMeta?.designationName ?? null,
      };
      const balList =
        empSummary.balances && empSummary.balances.length > 0
          ? empSummary.balances
          : [
              {
                leaveTypeId: 'none',
                leaveTypeName: 'Not Initialized',
                maxDaysPerYear: null,
                autoCalculatedFromJoining: null,
                monthsFromJoining: null,
                totalAllocated: 0,
                carriedForward: 0,
                used: 0,
                remaining: 0,
                balanceInitialized: false,
              },
            ];

      balList.forEach((b) => {
        rows.push({ empSummary: enrichedEmp, b });
      });
    });
    return rows;
  }, [departmentBalances, employees]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return flattenedRows.filter(({ empSummary, b }) => {
      if (leaveTypeFilter && String(b.leaveTypeId) !== String(leaveTypeFilter)) {
        return false;
      }
      if (!q) return true;
      return (
        (empSummary.employeeName || '').toLowerCase().includes(q) ||
        (empSummary.employeeCode || '').toLowerCase().includes(q) ||
        (empSummary.email || '').toLowerCase().includes(q) ||
        (empSummary.designationName || '').toLowerCase().includes(q) ||
        (empSummary.departmentName || '').toLowerCase().includes(q) ||
        (b.leaveTypeName || '').toLowerCase().includes(q)
      );
    });
  }, [flattenedRows, searchQuery, leaveTypeFilter]);

  const totalRows = filteredRows.length;
  const totalPages = Math.max(1, Math.ceil(totalRows / ROWS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages - 1);
  const startIndex = safePage * ROWS_PER_PAGE;
  const paginatedRows = filteredRows.slice(startIndex, startIndex + ROWS_PER_PAGE);

  const getPaginationRange = () => {
    const delta = 2;
    const range = [];
    const left = Math.max(0, safePage - delta);
    const right = Math.min(totalPages - 1, safePage + delta);
    if (left > 0) {
      range.push(0);
      if (left > 1) range.push('...');
    }
    for (let i = left; i <= right; i += 1) range.push(i);
    if (right < totalPages - 1) {
      if (right < totalPages - 2) range.push('...');
      range.push(totalPages - 1);
    }
    return range;
  };

  const handleSelectRowPreset = (empSummary, balRow, mode = 'JOINING_PRORATED') => {
    setFormError('');
    const matchedType = activeLeaveTypes.find((lt) => String(lt.id) === String(balRow.leaveTypeId));
    const yearlyVal =
      balRow.maxDaysPerYear != null
        ? String(balRow.maxDaysPerYear)
        : matchedType?.maxDaysPerYear != null
        ? String(matchedType.maxDaysPerYear)
        : '';

    setBalanceForm({
      employeeId: String(empSummary.employeeId),
      leaveTypeId: balRow.leaveTypeId !== 'none' ? String(balRow.leaveTypeId) : '',
      year: String(balanceYear || new Date().getFullYear()),
      mode,
      yearlyLeaveDays: yearlyVal,
      totalAllocated: balRow.totalAllocated != null ? String(balRow.totalAllocated) : '',
      carriedForward: balRow.carriedForward != null ? String(balRow.carriedForward) : '',
      overwriteExisting: true,
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    const yearNum = Number(balanceForm.year);
    if (!Number.isInteger(yearNum) || yearNum < 2000 || yearNum > 2100) {
      setFormError('Please enter a valid year between 2000 and 2100.');
      return;
    }

    if (balanceForm.mode === 'JOINING_PRORATED') {
      if (balanceForm.yearlyLeaveDays !== '') {
        const yd = Number(balanceForm.yearlyLeaveDays);
        if (Number.isNaN(yd) || yd < 0) {
          setFormError('Yearly leave days must be 0 or greater.');
          return;
        }
      } else if (!balanceForm.leaveTypeId && activeLeaveTypes.length === 0) {
        setFormError('No active leave types are configured.');
        return;
      }
      if (selectedEmployee && !selectedEmployee.joiningDate) {
        setFormError(`Joining date is missing for ${selectedEmployee.name}. Update employee joining date first.`);
        return;
      }
    }

    if (balanceForm.mode === 'CUSTOM') {
      if (!balanceForm.leaveTypeId) {
        setFormError('Please select a leave type for custom balance.');
        return;
      }
      const alloc = Number(balanceForm.totalAllocated);
      if (balanceForm.totalAllocated === '' || Number.isNaN(alloc) || alloc < 0) {
        setFormError('Allocated days must be 0 or greater.');
        return;
      }
    }

    if (balanceForm.carriedForward !== '') {
      const cf = Number(balanceForm.carriedForward);
      if (Number.isNaN(cf) || cf < 0) {
        setFormError('Carried forward days must be 0 or greater.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const payload = {
        employeeId: balanceForm.employeeId ? Number(balanceForm.employeeId) : null,
        leaveTypeId: balanceForm.leaveTypeId ? Number(balanceForm.leaveTypeId) : null,
        year: yearNum,
        mode: balanceForm.mode,
        yearlyLeaveDays:
          balanceForm.mode === 'JOINING_PRORATED' && balanceForm.yearlyLeaveDays !== ''
            ? Number(balanceForm.yearlyLeaveDays)
            : null,
        totalAllocated:
          balanceForm.mode === 'CUSTOM' ? Number(balanceForm.totalAllocated) : null,
        carriedForward:
          balanceForm.carriedForward !== '' ? Number(balanceForm.carriedForward) : null,
        overwriteExisting: Boolean(balanceForm.overwriteExisting),
      };

      const res = await axios.post(LEAVE_API.SET_LEAVE_BALANCES, payload, {
        headers: getLeaveAuthHeaders(),
      });
      unwrapApiData(res.data);
      toast.success('Leave Balance Saved', res.data?.message || 'Leave balances updated successfully');

      window.dispatchEvent(new Event('hrms_leave_balance_updated'));
      try {
        localStorage.setItem('hrms_leave_balance_updated_at', String(Date.now()));
      } catch {
        // ignore storage errors
      }

      setBalanceYear(String(yearNum));
      await fetchAllBalanceData(String(yearNum), false);
    } catch (error) {
      const msg = extractApiErrorMessage(error, 'Failed to set leave balances');
      setFormError(msg);
      toast.error('Error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (!isHr) {
    return (
      <div className={embedded ? '' : 'emp-root'}>
        <div className="emp-table-card" style={{ padding: '24px', textAlign: 'center' }}>
          <h2 style={{ margin: '0 0 8px', fontSize: '18px' }}>HR Leave Balance Management</h2>
          <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '13px' }}>
            Only HR users can configure and auto-calculate employee leave balances from joining dates.
          </p>
        </div>
      </div>
    );
  }

  if (loading && departmentBalances.length === 0 && employees.length === 0) {
    return <LoadingSpinner message="Loading leave balances from database..." />;
  }

  const employeesWithJoiningCount = employees.filter((e) => Boolean(e.joiningDate)).length;
  const savedBalancesCount = flattenedRows.filter(
    ({ b }) => b.leaveTypeId !== 'none' && b.balanceInitialized !== false
  ).length;

  return (
    <div className={embedded ? '' : 'emp-root'} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      {!embedded && (
        <div className="emp-header" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h1 className="emp-title">Leave Balance Management</h1>
            <p className="emp-subtitle">
              Live database balances with joining dates extracted from the Employee table and prorated as Yearly ÷ 12 × Service Months.
            </p>
          </div>
          <button
            type="button"
            className="refresh-btn"
            onClick={() => fetchAllBalanceData(balanceYear, true)}
            disabled={refreshing}
          >
            <FaSync size={12} /> {refreshing ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      )}

      {/* REAL DATABASE KPI SUMMARY CARDS */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
          gap: '12px',
        }}
      >
        <div className="stat-card" style={{ padding: '14px', textAlign: 'center', borderTop: '3px solid var(--accent-indigo)' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>EMPLOYEES IN SCOPE</div>
          <div style={{ fontSize: '22px', fontWeight: 800, marginTop: '4px' }}>{employees.length}</div>
        </div>
        <div className="stat-card" style={{ padding: '14px', textAlign: 'center', borderTop: '3px solid #0ea5e9' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>JOINING DATE VERIFIED</div>
          <div style={{ fontSize: '22px', fontWeight: 800, color: '#0369a1', marginTop: '4px' }}>
            {employeesWithJoiningCount}
          </div>
        </div>
        <div className="stat-card" style={{ padding: '14px', textAlign: 'center', borderTop: '3px solid #10b981' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>SAVED BALANCE ROWS</div>
          <div style={{ fontSize: '22px', fontWeight: 800, color: '#059669', marginTop: '4px' }}>
            {savedBalancesCount}
          </div>
        </div>
        <div className="stat-card" style={{ padding: '14px', textAlign: 'center', borderTop: '3px solid #f59e0b' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>CYCLE YEAR</div>
          <div style={{ fontSize: '22px', fontWeight: 800, color: '#b45309', marginTop: '4px' }}>{balanceYear}</div>
        </div>
      </div>

      {/* SET LEAVE BALANCE FORM (WITH JOINING DATE AUTO-CALCULATION) */}
      <div className="emp-form-wrap">
        <div
          style={{
            padding: '16px 20px',
            borderBottom: '1px solid var(--border-light)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '8px',
          }}
        >
          <div>
            <h2 style={{ fontSize: '16px', fontWeight: 700, margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <FaCalculator color="var(--accent-indigo)" /> Set Leave Balance (Auto-Calculate From Joining Date)
            </h2>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '3px 0 0' }}>
              Extracts employee joining date directly from PostgreSQL `employees.joining_date` and saves to `leave_balance`.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="emp-form-compact">
          {formError && (
            <div
              role="alert"
              style={{
                background: '#fee2e2',
                border: '1px solid #fecaca',
                color: '#b91c1c',
                padding: '10px 14px',
                borderRadius: '10px',
                fontSize: '13px',
                marginBottom: '14px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <FaExclamationCircle size={14} />
              <span>{formError}</span>
            </div>
          )}

          {/* SELECTED EMPLOYEE DETAILS FROM DATABASE */}
          {selectedEmployee && (
            <div
              style={{
                background: '#f8fafc',
                border: '1px solid var(--border-light)',
                borderRadius: '10px',
                padding: '12px 14px',
                marginBottom: '14px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 700, color: '#1e293b', marginBottom: '8px' }}>
                <FaUserCheck color="var(--accent-indigo)" />
                <span>Employee Details (From Database)</span>
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                  gap: '10px',
                  fontSize: '12px',
                }}
              >
                <div>
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 700 }}>EMPLOYEE</div>
                  <div style={{ fontWeight: 700 }}>
                    {selectedEmployee.name}
                    {selectedEmployee.employeeCode ? ` (${selectedEmployee.employeeCode})` : ''}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 700 }}>JOINING DATE</div>
                  <div style={{ fontWeight: 700, color: selectedEmployee.joiningDate ? '#0369a1' : '#b91c1c' }}>
                    {selectedEmployee.joiningDate ? formatDisplayDate(selectedEmployee.joiningDate) : 'Not Recorded'}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 700 }}>DEPARTMENT / BRANCH</div>
                  <div style={{ fontWeight: 600 }}>
                    {selectedEmployee.departmentName || '-'}
                    {selectedEmployee.branchName ? ` • ${selectedEmployee.branchName}` : ''}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 700 }}>DESIGNATION</div>
                  <div style={{ fontWeight: 600 }}>{selectedEmployee.designationName || '-'}</div>
                </div>
                <div>
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 700 }}>EMAIL</div>
                  <div style={{ fontWeight: 600 }}>{selectedEmployee.email || '-'}</div>
                </div>
                <div>
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 700 }}>REPORTING MANAGER</div>
                  <div style={{ fontWeight: 600 }}>{selectedEmployee.reportingManagerName || 'Not Assigned'}</div>
                </div>
              </div>
            </div>
          )}

          <div className="emp-form-grid-3col">
            <div className="emp-field-compact">
              <label htmlFor="lbm-employeeId">Target Employee</label>
              <select
                id="lbm-employeeId"
                value={balanceForm.employeeId}
                onChange={(e) => setBalanceForm((prev) => ({ ...prev, employeeId: e.target.value }))}
                disabled={submitting}
              >
                <option value="">All Active Employees (My Department)</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name}
                    {emp.employeeCode ? ` (${emp.employeeCode})` : ''}
                    {emp.joiningDate ? ` — Joined ${formatDisplayDate(emp.joiningDate)}` : ' — No Joining Date'}
                  </option>
                ))}
              </select>
            </div>

            <div className="emp-field-compact">
              <label htmlFor="lbm-year">Cycle Year</label>
              <input
                id="lbm-year"
                type="number"
                min="2000"
                max="2100"
                step="1"
                value={balanceForm.year}
                onChange={(e) => setBalanceForm((prev) => ({ ...prev, year: e.target.value }))}
                disabled={submitting}
              />
            </div>

            <div className="emp-field-compact">
              <label htmlFor="lbm-mode">Allocation Mode</label>
              <select
                id="lbm-mode"
                value={balanceForm.mode}
                onChange={(e) => {
                  const nextMode = e.target.value;
                  setBalanceForm((prev) => ({
                    ...prev,
                    mode: nextMode,
                    overwriteExisting:
                      nextMode === 'CUSTOM' || nextMode === 'JOINING_PRORATED'
                        ? true
                        : prev.overwriteExisting,
                    yearlyLeaveDays:
                      nextMode === 'JOINING_PRORATED' &&
                      prev.yearlyLeaveDays === '' &&
                      selectedLeaveType?.maxDaysPerYear != null
                        ? String(selectedLeaveType.maxDaysPerYear)
                        : prev.yearlyLeaveDays,
                    totalAllocated:
                      nextMode === 'CUSTOM' &&
                      prev.totalAllocated === '' &&
                      selectedLeaveType?.maxDaysPerYear != null
                        ? String(selectedLeaveType.maxDaysPerYear)
                        : prev.totalAllocated,
                  }));
                }}
                disabled={submitting}
              >
                <option value="JOINING_PRORATED">Auto-Calculate From Joining Date (Yearly ÷ 12)</option>
                <option value="POLICY">From Active Policy</option>
                <option value="CUSTOM">Custom Days</option>
              </select>
            </div>

            <div className="emp-field-compact">
              <label htmlFor="lbm-leaveTypeId">
                Leave Type {balanceForm.mode === 'CUSTOM' && <span className="req">*</span>}
              </label>
              <select
                id="lbm-leaveTypeId"
                value={balanceForm.leaveTypeId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  const matched = activeLeaveTypes.find((lt) => String(lt.id) === String(nextId));
                  setBalanceForm((prev) => ({
                    ...prev,
                    leaveTypeId: nextId,
                    yearlyLeaveDays:
                      matched?.maxDaysPerYear != null
                        ? String(matched.maxDaysPerYear)
                        : prev.yearlyLeaveDays,
                    totalAllocated:
                      prev.mode === 'CUSTOM' && matched?.maxDaysPerYear != null
                        ? String(matched.maxDaysPerYear)
                        : prev.totalAllocated,
                  }));
                }}
                disabled={submitting}
              >
                {balanceForm.mode === 'CUSTOM' ? (
                  <option value="">Select leave type</option>
                ) : (
                  <option value="">All Active Leave Types</option>
                )}
                {activeLeaveTypes.map((lt) => (
                  <option key={lt.id} value={lt.id}>
                    {formatLeaveTypeLabel(lt.name)}
                    {lt.maxDaysPerYear != null ? ` (${lt.maxDaysPerYear}d/yr)` : ''}
                  </option>
                ))}
              </select>
            </div>

            {balanceForm.mode === 'JOINING_PRORATED' && (
              <div className="emp-field-compact">
                <label htmlFor="lbm-yearlyLeaveDays">Yearly Leave Days (e.g. 30)</label>
                <input
                  id="lbm-yearlyLeaveDays"
                  type="number"
                  min="0"
                  step="0.5"
                  value={balanceForm.yearlyLeaveDays}
                  onChange={(e) =>
                    setBalanceForm((prev) => ({ ...prev, yearlyLeaveDays: e.target.value }))
                  }
                  disabled={submitting}
                  placeholder={
                    selectedLeaveType?.maxDaysPerYear != null
                      ? `Default: ${selectedLeaveType.maxDaysPerYear}`
                      : 'Uses each leave type yearly limit'
                  }
                />
              </div>
            )}

            {balanceForm.mode === 'CUSTOM' && (
              <div className="emp-field-compact">
                <label htmlFor="lbm-totalAllocated">
                  Allocated Days <span className="req">*</span>
                </label>
                <input
                  id="lbm-totalAllocated"
                  type="number"
                  min="0"
                  step="0.5"
                  value={balanceForm.totalAllocated}
                  onChange={(e) =>
                    setBalanceForm((prev) => ({ ...prev, totalAllocated: e.target.value }))
                  }
                  disabled={submitting}
                  placeholder="e.g., 12"
                />
              </div>
            )}

            <div className="emp-field-compact">
              <label htmlFor="lbm-carriedForward">Carried Forward Days</label>
              <input
                id="lbm-carriedForward"
                type="number"
                min="0"
                step="0.5"
                value={balanceForm.carriedForward}
                onChange={(e) =>
                  setBalanceForm((prev) => ({ ...prev, carriedForward: e.target.value }))
                }
                disabled={submitting}
                placeholder="Optional (keep existing)"
              />
            </div>
          </div>

          {liveJoiningPreview && (
            <div
              style={{
                background: '#f0f9ff',
                border: '1px solid #bae6fd',
                borderRadius: '10px',
                padding: '10px 14px',
                marginTop: '12px',
                fontSize: '12px',
                color: '#0c4a6e',
                display: 'flex',
                flexWrap: 'wrap',
                gap: '16px',
                alignItems: 'center',
              }}
            >
              {liveJoiningPreview.hasSingleEmployee ? (
                <>
                  <span>
                    <strong>Joining Date:</strong> {formatDisplayDate(liveJoiningPreview.joiningDate)}
                  </span>
                  <span>
                    <strong>Service From Joining:</strong> {liveJoiningPreview.effectiveMonths.toFixed(2)} month(s)
                  </span>
                  <span>
                    <strong>Calculation:</strong> {liveJoiningPreview.yearlyDays} ÷ 12 ×{' '}
                    {liveJoiningPreview.effectiveMonths.toFixed(2)} ={' '}
                    <strong style={{ fontSize: '14px', color: '#0369a1' }}>
                      {liveJoiningPreview.proratedDays.toFixed(2)} days
                    </strong>
                  </span>
                </>
              ) : (
                <>
                  <span>
                    <strong>Batch Auto-Calculation:</strong> {liveJoiningPreview.yearlyDays} ÷ 12 ={' '}
                    <strong>{liveJoiningPreview.monthlyRate.toFixed(2)} days/month</strong> from each employee&apos;s joining date
                  </span>
                  <span>
                    <strong>Employees with Joining Date:</strong> {liveJoiningPreview.eligibleCount} /{' '}
                    {liveJoiningPreview.totalEmployees}
                  </span>
                </>
              )}
            </div>
          )}

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '12px',
              marginTop: '14px',
            }}
          >
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                fontSize: '12px',
                color: '#334155',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={balanceForm.overwriteExisting}
                onChange={(e) =>
                  setBalanceForm((prev) => ({ ...prev, overwriteExisting: e.target.checked }))
                }
                disabled={submitting}
              />
              <span>Update existing balance records if already initialized for this year</span>
            </label>

            <button
              type="submit"
              className="emp-submit-btn"
              disabled={submitting}
              style={{ background: 'linear-gradient(135deg, #0ea5e9, #2563eb)' }}
            >
              <FaSave size={12} />{' '}
              {submitting
                ? 'Saving...'
                : balanceForm.mode === 'JOINING_PRORATED'
                ? 'Calculate & Save Leave Balance'
                : 'Save Leave Balance'}
            </button>
          </div>
        </form>
      </div>

      {/* DEPARTMENT EMPLOYEE LEAVE BALANCES TABLE WITH 5-ROW PAGINATION */}
      <div className="emp-table-card">
        <div
          style={{
            padding: '14px 18px',
            borderBottom: '1px solid var(--border-light)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '10px',
          }}
        >
          <div>
            <h2 style={{ fontSize: '16px', fontWeight: 700, margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <FaWallet color="var(--accent-indigo)" /> Department Employee Leave Balances ({balanceYear})
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
              {totalRows} record{totalRows === 1 ? '' : 's'} · Showing 5 per page · Real-time data from PostgreSQL (`employees` &amp; `leave_balance`)
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <div className="emp-search-wrap" style={{ width: '210px' }}>
              <FaSearch className="emp-search-icon" size={12} />
              <input
                type="text"
                className="emp-search-input"
                placeholder="Search employee, code, type..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(0);
                }}
              />
              {searchQuery && (
                <button
                  className="emp-search-clear"
                  onClick={() => {
                    setSearchQuery('');
                    setCurrentPage(0);
                  }}
                >
                  <FaTimes size={11} />
                </button>
              )}
            </div>

            <select
              className="filter-select"
              aria-label="Filter by leave type"
              value={leaveTypeFilter}
              onChange={(e) => {
                setLeaveTypeFilter(e.target.value);
                setCurrentPage(0);
              }}
              style={{ width: 'auto', minWidth: '150px' }}
            >
              <option value="">All Leave Types</option>
              {activeLeaveTypes.map((lt) => (
                <option key={lt.id} value={lt.id}>
                  {formatLeaveTypeLabel(lt.name)}
                </option>
              ))}
            </select>

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <label htmlFor="lbm-table-year" style={{ fontSize: '12px', fontWeight: 600 }}>
                Year:
              </label>
              <input
                id="lbm-table-year"
                type="number"
                min="2000"
                max="2100"
                value={balanceYear}
                onChange={(e) => {
                  setBalanceYear(e.target.value);
                  setCurrentPage(0);
                }}
                style={{
                  width: '88px',
                  padding: '5px 8px',
                  borderRadius: '8px',
                  border: '1px solid var(--border-light)',
                  fontSize: '12px',
                }}
              />
            </div>
          </div>
        </div>

        <div className="emp-table-wrap">
          <table className="emp-table">
            <thead>
              <tr>
                <th>Employee</th>
                <th>Joining Date</th>
                <th>Department</th>
                <th>Leave Type</th>
                <th>Yearly Limit</th>
                <th>Auto-Calculated (From Joining)</th>
                <th>Allocated</th>
                <th>Carried Forward</th>
                <th>Used</th>
                <th>Leave Balance</th>
                <th style={{ textAlign: 'center' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {paginatedRows.length > 0 ? (
                paginatedRows.map(({ empSummary, b }, bIdx) => {
                  const fallbackCalc =
                    b.maxDaysPerYear != null && empSummary.joiningDate
                      ? calculateJoiningProratedBalance(
                          empSummary.joiningDate,
                          b.maxDaysPerYear,
                          balanceYear
                        )
                      : null;
                  const autoCalcVal =
                    b.autoCalculatedFromJoining != null
                      ? b.autoCalculatedFromJoining
                      : fallbackCalc?.proratedDays ?? null;
                  const monthsVal =
                    b.monthsFromJoining != null
                      ? b.monthsFromJoining
                      : fallbackCalc?.effectiveMonths ?? null;
                  const isSaved = b.leaveTypeId !== 'none' && b.balanceInitialized !== false;

                  return (
                    <tr key={`${empSummary.employeeId}-${b.leaveTypeId}-${startIndex + bIdx}`} className="emp-row">
                      <td>
                        <div style={{ fontWeight: 600 }}>{empSummary.employeeName}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          {[empSummary.employeeCode, empSummary.designationName].filter(Boolean).join(' · ') || empSummary.email || ''}
                        </div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '12px' }}>
                          <FaCalendarAlt size={11} color="var(--text-muted)" />
                          <span>{formatDisplayDate(empSummary.joiningDate)}</span>
                        </div>
                        {monthsVal != null && empSummary.joiningDate && (
                          <div style={{ fontSize: '11px', color: '#0369a1' }}>
                            {Number(monthsVal).toFixed(2)} mo service
                          </div>
                        )}
                      </td>
                      <td style={{ fontSize: '12px' }}>{empSummary.departmentName || '-'}</td>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', alignItems: 'flex-start' }}>
                          <span className="emp-pill emp-pill--indigo">
                            {b.leaveTypeName === 'Not Initialized'
                              ? b.leaveTypeName
                              : formatLeaveTypeLabel(b.leaveTypeName)}
                          </span>
                          {b.leaveTypeId !== 'none' && (
                            <span
                              style={{
                                fontSize: '10px',
                                fontWeight: 700,
                                color: isSaved ? '#065f46' : '#b45309',
                              }}
                            >
                              {isSaved ? 'Saved in DB' : 'Not Set Yet'}
                            </span>
                          )}
                        </div>
                      </td>
                      <td style={{ fontSize: '12px', fontWeight: 600 }}>
                        {b.maxDaysPerYear != null ? `${Number(b.maxDaysPerYear).toFixed(2)}d` : '—'}
                      </td>
                      <td>
                        {autoCalcVal != null && empSummary.joiningDate ? (
                          <div>
                            <span style={{ fontWeight: 700, color: '#0369a1' }}>
                              {Number(autoCalcVal).toFixed(2)}d
                            </span>
                            {b.maxDaysPerYear != null && monthsVal != null && (
                              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                                {b.maxDaysPerYear}/12 × {Number(monthsVal).toFixed(2)}m
                              </div>
                            )}
                          </div>
                        ) : (
                          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>—</span>
                        )}
                      </td>
                      <td>{Number(b.totalAllocated || 0).toFixed(2)}</td>
                      <td>{Number(b.carriedForward || 0).toFixed(2)}</td>
                      <td>{Number(b.used || 0).toFixed(2)}</td>
                      <td style={{ fontWeight: 700, color: 'var(--accent-indigo)' }}>
                        {Number(b.remaining || 0).toFixed(2)}d
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <div className="emp-actions" style={{ justifyContent: 'center', gap: '6px' }}>
                          <button
                            type="button"
                            className="emp-act"
                            style={{
                              background: '#e0f2fe',
                              color: '#0369a1',
                              width: 'auto',
                              padding: '0 8px',
                              fontSize: '11px',
                              fontWeight: 600,
                              gap: '4px',
                            }}
                            title="Load joining-date calculation into form"
                            onClick={() => handleSelectRowPreset(empSummary, b, 'JOINING_PRORATED')}
                          >
                            <FaCalculator size={10} /> Auto
                          </button>
                          <button
                            type="button"
                            className="emp-act emp-act--edit"
                            title="Edit custom leave balance"
                            onClick={() => handleSelectRowPreset(empSummary, b, 'CUSTOM')}
                          >
                            <FaEdit size={11} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan="11" className="emp-empty">
                    <div className="emp-empty-inner">
                      <p>No department leave balances found</p>
                      <small>Use the form above to calculate and save leave balances from employee joining dates</small>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* 5-ROW PAGINATION STRUCTURE */}
        {totalRows > 0 && (
          <div className="emp-pagination" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <span className="emp-page-info">
              Showing {startIndex + 1}–{Math.min(startIndex + ROWS_PER_PAGE, totalRows)} of {totalRows} records (5/page)
            </span>
            <div className="emp-page-controls">
              <button
                type="button"
                className="emp-page-btn"
                disabled={safePage === 0}
                onClick={() => setCurrentPage((p) => Math.max(0, p - 1))}
              >
                ← Prev
              </button>
              {getPaginationRange().map((pg, idx) =>
                pg === '...' ? (
                  <span key={`dots-${idx}`} className="emp-page-dots">
                    …
                  </span>
                ) : (
                  <button
                    key={pg}
                    type="button"
                    className={`emp-page-num ${pg === safePage ? 'active' : ''}`}
                    onClick={() => setCurrentPage(pg)}
                  >
                    {pg + 1}
                  </button>
                )
              )}
              <button
                type="button"
                className="emp-page-btn"
                disabled={safePage + 1 >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages - 1, p + 1))}
              >
                Next →
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default LeaveBalanceManager;
