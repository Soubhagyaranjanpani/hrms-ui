import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  FaSave, FaExclamationCircle, FaArrowLeft,
  FaBuilding, FaTasks, FaUserCheck, FaCalendarAlt, FaStickyNote,
  FaCheckCircle, FaTags, FaFlag
} from 'react-icons/fa';
import { toast } from '../components/Toast';
import { API_ENDPOINTS, getAuthHeaders, extractArray } from '../config/api.config';
import { LEAVE_API } from '../Leave/leaveApi';
import {
  getNormalizedRole,
  normalizeRole,
  cleanPersonName,
  unwrapResponse,
  safeReadJson,
  parseApiError,
  toLocalDateStr,
  notifyTaskDataChanged,
  calculateEffortFromDates
} from './taskAccess';
import { getStoredUser, scopeEmployeesForRole, fetchScopedEmployeesPool } from './taskScope';
import {
  inspectEmployeeScheduleOverlaps,
  isDateWeeklyOffForEmployee,
  findMatchingHolidayForEmployee,
  calculateHolidayExtendedDeadline,
} from '../utils/calendarPolicyUtils';
import { getRosterAssignments, getShiftSystemSettings } from '../utils/rosterUtils';
import LoadingSpinner from '../components/LoadingSpinner';
import LeaveConflictModal from '../modules/task/components/LeaveConflictModal';
import HolidayConflictModal from '../modules/task/components/HolidayConflictModal';
import { taskApi } from '../modules/task/api/taskApi';
import './TaskModule.css';

const norm = (v) => (v == null ? '' : String(v).trim().toLowerCase());

const normalizeAssigneeList = (raw, refById = new Map()) => {
  const arr = extractArray(raw);
  const flat = arr.flatMap(group => {
    if (Array.isArray(group?.employees)) {
      return group.employees.map(emp => ({
        ...emp,
        departmentId: emp.departmentId ?? emp.department?.id ?? group.departmentId,
        departmentName: emp.departmentName ?? emp.department?.name ?? group.departmentName,
        branchId: emp.branchId ?? emp.branch?.id ?? group.branchId,
        branchName: emp.branchName ?? emp.branch?.name ?? group.branchName,
      }));
    }
    return [group];
  });

  const dedup = new Map();
  flat.forEach(emp => {
    const id = emp?.id ?? emp?.employeeId ?? emp?.userId;
    if (!emp || id == null) return;
    const key = String(id);
    const ref = refById.get(key) || {};
    dedup.set(key, {
      ...ref,
      ...emp,
      id,
      name: cleanPersonName(emp.name || `${emp.firstName || ''} ${emp.lastName || ''}`.trim() || ref.name),
      roleName: emp.roleName || emp.role || ref.roleName || ref.role,
      departmentId: emp.departmentId ?? emp.department?.id ?? ref.departmentId,
      departmentName:
        emp.departmentName ??
        (typeof emp.department === 'object' ? emp.department?.name : emp.department) ??
        ref.departmentName,
      branchId: emp.branchId ?? emp.branch?.id ?? ref.branchId,
      branchName:
        emp.branchName ??
        (typeof emp.branch === 'object' ? emp.branch?.name : emp.branch) ??
        ref.branchName,
      isBackendAssignee: true,
    });
  });
  return [...dedup.values()];
};

const PRIORITIES = [
  { code: 'LOW', display: 'Low', color: '#16a34a', bg: '#f0fdf4', border: '#86efac' },
  { code: 'MEDIUM', display: 'Medium', color: '#2563eb', bg: '#eff6ff', border: '#93c5fd' },
  { code: 'HIGH', display: 'High', color: '#d97706', bg: '#fffbeb', border: '#fcd34d' },
  { code: 'CRITICAL', display: 'Critical', color: '#dc2626', bg: '#fef2f2', border: '#fca5a5' },
];

const FieldError = ({ msg }) =>
  msg ? (
    <span className="tm-field-err">
      <FaExclamationCircle size={10} /> {msg}
    </span>
  ) : null;

const CharCount = ({ value, max }) => {
  const len = (value || '').length;
  const warn = len > max * 0.85;
  return (
    <span className="tm-char-count" style={{ color: warn ? '#d97706' : '#64748b' }}>
      {len}/{max}
    </span>
  );
};

export default function CreateTask({ user }) {
  const navigate = useNavigate();
  const location = useLocation();
  const currentUser = user || getStoredUser();
  const userRole = getNormalizedRole(currentUser);
  const isAdmin = userRole === 'Admin';
  const isManagerOrHR = userRole === 'Manager' || userRole === 'Hr';

  const navTaskToEdit = location.state?.taskToEdit;
  const isEditing = location.state?.isEditing || false;

  const [taskToEdit, setTaskToEdit] = useState(navTaskToEdit || null);
  const [branches, setBranches] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [filteredDepts, setFilteredDepts] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [referenceEmployees, setReferenceEmployees] = useState([]);
  const [deptAssignees, setDeptAssignees] = useState(null);
  const [loadingDeptAssignees, setLoadingDeptAssignees] = useState(false);
  const [filteredEmployees, setFilteredEmployees] = useState([]);
  const [loadingDrops, setLoadingDrops] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [dataLoaded, setDataLoaded] = useState(false);

  const [form, setForm] = useState({
    title: '',
    description: '',
    assignee: '',
    branch: '',
    dept: '',
    priority: 'MEDIUM',
    startDate: '',
    deadline: '',
    effort: '',
    tags: '',
    note: '',
  });
  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});
  const [effortEdited, setEffortEdited] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [onLeaveTodayIds, setOnLeaveTodayIds] = useState(() => new Set());
  const [availabilityError, setAvailabilityError] = useState('');
  const [checkingAvailability, setCheckingAvailability] = useState(false);
  const [confirmedOverlaps, setConfirmedOverlaps] = useState([]);
  const [leaveOverlapEval, setLeaveOverlapEval] = useState(null);
  const [leaveConflictModalOpen, setLeaveConflictModalOpen] = useState(false);
  const [holidayConflictModalOpen, setHolidayConflictModalOpen] = useState(false);
  const [activePolicy, setActivePolicy] = useState(null);
  const [holidays, setHolidays] = useState([]);
  const rosterMap = useMemo(() => getRosterAssignments(), []);
  const shiftSystemSettings = useMemo(() => getShiftSystemSettings(), []);

  // Fetch dropdown data (+ fresh task details when editing)
  useEffect(() => {
    let active = true;
    const fetchDropdowns = async () => {
      setLoadingDrops(true);
      setLoadError('');
      try {
        const headers = getAuthHeaders();
        const [branchRes, empRes, deptRes, empPool, freshTaskRes] = await Promise.all([
          fetch(API_ENDPOINTS.GET_ACTIVE_BRANCHES, { headers }),
          fetch(API_ENDPOINTS.GET_TASK_ASSIGNEES, { headers }),
          fetch(API_ENDPOINTS.GET_ACTIVE_DEPARTMENTS, { headers }),
          fetchScopedEmployeesPool(currentUser, { includeAssigneesMeta: false, failClosed: isManagerOrHR }).catch(() => null),
          isEditing && navTaskToEdit?.id
            ? fetch(API_ENDPOINTS.GET_TASK_BY_ID(navTaskToEdit.id), { headers }).catch(() => null)
            : Promise.resolve(null),
        ]);

        const [branchData, empData, deptData, freshTaskJson] = await Promise.all([
          safeReadJson(branchRes),
          safeReadJson(empRes),
          safeReadJson(deptRes),
          freshTaskRes ? safeReadJson(freshTaskRes) : Promise.resolve(null),
        ]);

        if (!active) return;

        if (!branchRes.ok) throw new Error(parseApiError(branchRes, branchData, 'Could not load branches'));
        if (!deptRes.ok) throw new Error(parseApiError(deptRes, deptData, 'Could not load departments'));
        if (!empRes.ok) throw new Error(parseApiError(empRes, empData, 'Could not load eligible assignees'));

        if (freshTaskRes?.ok && freshTaskJson) {
          const fresh = unwrapResponse(freshTaskJson);
          if (fresh && typeof fresh === 'object') {
            setTaskToEdit(fresh);
          }
        }

        const rawBranches = extractArray(branchData);
        const rawDepts = extractArray(deptData).map(d => ({
          ...d,
          branchId: d.branchId ?? d.branch?.id ?? null,
          branchName:
            d.branchName ??
            (typeof d.branch === 'object' ? d.branch?.name : typeof d.branch === 'string' && isNaN(Number(d.branch)) ? d.branch : ''),
        }));

        const refPool = empPool?.rawEmployees || [];
        setReferenceEmployees(refPool);
        const refById = new Map();
        refPool.forEach(r => {
          const id = r?.id ?? r?.employeeId ?? r?.userId;
          if (id != null) refById.set(String(id), r);
        });

        let loadedEmployees = normalizeAssigneeList(empData, refById);
        // Merge reference employees if GET_TASK_ASSIGNEES returned a subset without branch/role info
        if (loadedEmployees.length === 0 && refPool.length > 0) {
          loadedEmployees = refPool;
        }

        let scopedBranches = rawBranches;
        let scopedDepts = rawDepts;

        if (isManagerOrHR) {
          loadedEmployees = scopeEmployeesForRole(loadedEmployees, currentUser, rawDepts, {
            referenceEmployees: refPool,
            failClosed: true,
          });

          if (!isEditing && loadedEmployees.length > 0) {
            const eligibleDeptIds = new Set(loadedEmployees.map(e => String(e.departmentId)).filter(Boolean));
            const filteredDeptList = rawDepts.filter(d => eligibleDeptIds.has(String(d.id)));
            if (filteredDeptList.length > 0) {
              scopedDepts = filteredDeptList;
              const eligibleBranchIds = new Set(scopedDepts.map(d => String(d.branchId)).filter(Boolean));
              if (eligibleBranchIds.size > 0) {
                scopedBranches = rawBranches.filter(b => eligibleBranchIds.has(String(b.id)));
              }
            }
          }
        } else if (isAdmin) {
          // Admin assigns top-level tasks ONLY to Managers
          loadedEmployees = loadedEmployees.filter(e => normalizeRole(e.roleName || e.role) === 'Manager');
        }

        setBranches(scopedBranches);
        setEmployees(loadedEmployees);
        setDepartments(scopedDepts);
        setDataLoaded(true);

        if (isManagerOrHR && !isEditing && scopedBranches.length === 1) {
          const singleBranchId = String(scopedBranches[0].id);
          const branchDepts = scopedDepts.filter(d => String(d.branchId) === singleBranchId);
          setForm(prev => ({
            ...prev,
            branch: prev.branch || singleBranchId,
            dept: prev.dept || (branchDepts.length === 1 ? String(branchDepts[0].id) : ''),
          }));
        }
      } catch (err) {
        if (!active) return;
        console.error('Dropdown fetch error:', err);
        setLoadError(err.message || 'Could not load form data');
        toast.error('Load Error', err.message || 'Could not load form data');
      } finally {
        if (active) setLoadingDrops(false);
      }
    };
    fetchDropdowns();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fetch department-specific assignees when department changes using GET /api/tasks/assignees?departmentId={id}
  useEffect(() => {
    if (!form.dept) {
      setDeptAssignees(null);
      return;
    }
    let active = true;
    const loadDeptAssignees = async () => {
      setLoadingDeptAssignees(true);
      try {
        const res = await fetch(API_ENDPOINTS.GET_DEPARTMENT_ASSIGNEES(form.dept), {
          headers: getAuthHeaders(),
        });
        const data = await safeReadJson(res);
        if (!active) return;
        if (!res.ok) {
          setDeptAssignees(null);
          return;
        }
        const refById = new Map();
        referenceEmployees.forEach(r => {
          const id = r?.id ?? r?.employeeId ?? r?.userId;
          if (id != null) refById.set(String(id), r);
        });
        let list = normalizeAssigneeList(data, refById).map(emp => ({
          ...emp,
          departmentId: emp.departmentId ?? form.dept,
          branchId: emp.branchId ?? (form.branch || undefined),
        }));

        if (isManagerOrHR) {
          list = scopeEmployeesForRole(list, currentUser, departments, {
            referenceEmployees,
            failClosed: true,
          });
        } else if (isAdmin) {
          // Admin assigns top-level tasks ONLY to Managers
          list = list.filter(e => normalizeRole(e.roleName || e.role) === 'Manager');
        }
        setDeptAssignees(list);
      } catch {
        if (active) setDeptAssignees(null);
      } finally {
        if (active) setLoadingDeptAssignees(false);
      }
    };
    loadDeptAssignees();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.dept, form.branch, dataLoaded]);

  // Pre-fill form when editing
  useEffect(() => {
    if (isEditing && taskToEdit && dataLoaded) {
      const formattedDeadline = toLocalDateStr(taskToEdit.dueDate);

      let priority = 'MEDIUM';
      if (taskToEdit.priority) {
        const upper = String(taskToEdit.priority).toUpperCase();
        if (PRIORITIES.some(p => p.code === upper)) priority = upper;
      }

      let branchId = '';
      const taskBranchName =
        taskToEdit.branchName ||
        (typeof taskToEdit.branch === 'object' ? taskToEdit.branch?.name : taskToEdit.branch);
      if (taskToEdit.branchId != null) branchId = String(taskToEdit.branchId);
      else if (typeof taskToEdit.branch === 'object' && taskToEdit.branch?.id != null) branchId = String(taskToEdit.branch.id);
      else if (taskBranchName && branches.length) {
        const found = branches.find(b => norm(b.name) === norm(taskBranchName));
        if (found) branchId = String(found.id);
      }

      let deptId = '';
      const taskDeptName =
        taskToEdit.departmentName ||
        (typeof taskToEdit.department === 'object' ? taskToEdit.department?.name : taskToEdit.department);
      if (taskToEdit.departmentId != null) deptId = String(taskToEdit.departmentId);
      else if (typeof taskToEdit.department === 'object' && taskToEdit.department?.id != null) deptId = String(taskToEdit.department.id);
      else if (taskDeptName && departments.length) {
        const found = departments.find(d => {
          const sameName = norm(d.name) === norm(taskDeptName);
          if (!sameName) return false;
          if (!branchId) return true;
          return String(d.branchId) === String(branchId);
        }) || departments.find(d => norm(d.name) === norm(taskDeptName));
        if (found) deptId = String(found.id);
      }

      if (!branchId && deptId && departments.length) {
        const deptObj = departments.find(d => String(d.id) === String(deptId));
        if (deptObj?.branchId != null) branchId = String(deptObj.branchId);
      }

      let assigneeId = '';
      const rawAssignedId = taskToEdit.assignedToId ?? taskToEdit.assigneeId ?? taskToEdit.assignedTo?.id;
      if (rawAssignedId != null) assigneeId = String(rawAssignedId);
      else if (taskToEdit.assignedTo) {
        const pool = [...employees, ...referenceEmployees];
        const found = pool.find(e =>
          norm(cleanPersonName(e.name)) === norm(cleanPersonName(taskToEdit.assignedTo))
        );
        if (found) assigneeId = String(found.id);
      }

      const prefilledEffort = taskToEdit.effort || taskToEdit.effortEstimate || '';
      setEffortEdited(Boolean(prefilledEffort));

      setForm({
        title: taskToEdit.title || '',
        description: taskToEdit.description || '',
        assignee: assigneeId,
        branch: branchId,
        dept: deptId,
        priority: priority,
        startDate: toLocalDateStr(taskToEdit.startDate) || '',
        deadline: formattedDeadline,
        effort: prefilledEffort,
        tags: taskToEdit.tags || '',
        note: taskToEdit.note || '',
      });
    }
  }, [isEditing, taskToEdit, dataLoaded, branches, departments, employees, referenceEmployees]);

  // Filter departments based on branch
  useEffect(() => {
    if (form.branch && departments.length) {
      const selectedBranchObj = branches.find(b => String(b.id) === String(form.branch));
      setFilteredDepts(
        departments.filter(d => {
          if (d.branchId != null) return String(d.branchId) === String(form.branch);
          if (selectedBranchObj?.name && d.branchName) return norm(d.branchName) === norm(selectedBranchObj.name);
          return false;
        })
      );
    } else setFilteredDepts([]);
  }, [form.branch, departments, branches]);

  // Filter assignees based on branch, department, and role
  useEffect(() => {
    if (!form.branch || !form.dept) {
      setFilteredEmployees([]);
      return;
    }

    const selectedDeptObj = departments.find(d => String(d.id) === String(form.dept));
    const sourceList = Array.isArray(deptAssignees)
      ? deptAssignees
      : employees.filter(e => {
          if (e.departmentId != null && String(e.departmentId) === String(form.dept)) return true;
          if (selectedDeptObj?.name && e.departmentName && norm(e.departmentName) === norm(selectedDeptObj.name)) {
            if (e.branchId != null) return String(e.branchId) === String(form.branch);
            return true;
          }
          return false;
        });

    let finalPool = [...sourceList];

    // While editing, preserve the currently assigned owner in the dropdown if backend returned them on the task
    if (isEditing && taskToEdit?.assignedToId != null) {
      const existingId = String(taskToEdit.assignedToId);
      if (!finalPool.some(e => String(e.id) === existingId)) {
        const refMatch = [...employees, ...referenceEmployees].find(e => String(e.id) === existingId);
        if (refMatch) {
          finalPool.push(refMatch);
        } else if (taskToEdit.assignedTo) {
          finalPool.push({
            id: taskToEdit.assignedToId,
            name: cleanPersonName(taskToEdit.assignedTo),
            roleName: isAdmin ? 'Manager' : '',
          });
        }
      }
    }

    setFilteredEmployees(finalPool);
  }, [deptAssignees, employees, referenceEmployees, departments, form.branch, form.dept, isEditing, taskToEdit, isAdmin]);

  useEffect(() => {
    let active = true;
    const todayStr = toLocalDateStr(new Date());
    const loadTodayAvailability = async () => {
      try {
        const headers = getAuthHeaders();
        const [availRes, polRes, holRes] = await Promise.all([
          fetch(
            `${LEAVE_API.LEAVE_AVAILABILITY}?startDate=${encodeURIComponent(todayStr)}&endDate=${encodeURIComponent(todayStr)}`,
            { headers }
          ),
          fetch(API_ENDPOINTS.GET_ACTIVE_POLICY, { headers }).catch(() => null),
          fetch(API_ENDPOINTS.GET_ALL_HOLIDAYS, { headers }).catch(() => null),
        ]);

        const json = await safeReadJson(availRes);
        if (!active) return;
        if (!availRes.ok) {
          setAvailabilityError(parseApiError(availRes, json, 'Unable to check team leave availability'));
        } else {
          const rows = extractArray(unwrapResponse(json) || json?.response || json);
          setOnLeaveTodayIds(new Set(rows.map(r => String(r.employeeId))));
        }

        if (polRes && polRes.ok) {
          const pJson = await safeReadJson(polRes);
          const pol = unwrapResponse(pJson);
          if (active && pol && typeof pol === 'object') setActivePolicy(pol);
        }
        if (holRes && holRes.ok) {
          const hJson = await safeReadJson(holRes);
          const hArr = extractArray(hJson);
          if (active) setHolidays(hArr);
        }
      } catch (err) {
        if (active) {
          setAvailabilityError(err?.message || 'Unable to check team leave availability');
        }
      }
    };
    loadTodayAvailability();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const checkStart = form.startDate || form.deadline;
    const checkEnd = form.deadline || form.startDate;
    if (!form.assignee || !checkStart || !checkEnd || checkEnd < checkStart) {
      setConfirmedOverlaps([]);
      return undefined;
    }

    let active = true;
    const checkRangeAvailability = async () => {
      setCheckingAvailability(true);
      setAvailabilityError('');
      try {
        const url = `${LEAVE_API.LEAVE_AVAILABILITY}?employeeId=${encodeURIComponent(form.assignee)}&startDate=${encodeURIComponent(checkStart)}&endDate=${encodeURIComponent(checkEnd)}`;
        const res = await fetch(url, { headers: getAuthHeaders() });
        const json = await safeReadJson(res);
        if (!active) return;
        if (!res.ok) {
          setConfirmedOverlaps([]);
          setAvailabilityError(parseApiError(res, json, 'Unable to verify leave availability for selected dates'));
          return;
        }
        const rows = extractArray(unwrapResponse(json) || json?.response || json);
        setConfirmedOverlaps(rows);
        try {
          const evalRes = await taskApi.checkLeaveOverlap(form.assignee, checkStart, checkEnd);
          if (active) setLeaveOverlapEval(evalRes || null);
        } catch {
          if (active) setLeaveOverlapEval(null);
        }
      } catch (err) {
        if (active) {
          setConfirmedOverlaps([]);
          setAvailabilityError(err?.message || 'Unable to verify leave availability for selected dates');
        }
      } finally {
        if (active) setCheckingAvailability(false);
      }
    };
    checkRangeAvailability();
    return () => { active = false; };
  }, [form.assignee, form.startDate, form.deadline]);

  const validateField = (field, value, currentForm = form) => {
    if (!value && ['title', 'assignee', 'branch', 'dept', 'deadline'].includes(field))
      return 'This field is required';
    if (field === 'title' && value && value.trim().length < 3)
      return 'Minimum 3 characters required';
    if (field === 'title' && value && value.trim().length > 100)
      return 'Maximum 100 characters allowed';
    if (field === 'startDate' && value && currentForm.deadline && value > currentForm.deadline)
      return 'Start date cannot be after deadline';
    if (field === 'deadline' && value && currentForm.startDate && value < currentForm.startDate)
      return 'Deadline cannot be before start date';
    if (field === 'deadline' && value && !isEditing) {
      const todayStr = toLocalDateStr(new Date());
      if (value < todayStr) return 'Deadline cannot be in the past';
    }
    return '';
  };

  const handleChange = (field, value) => {
    if (field === 'title' && value.length > 100) return;
    if (field === 'effort') {
      setEffortEdited(value.trim() !== '');
    }
    let updatedForm = form;
    setForm(prev => {
      const newForm = { ...prev, [field]: value };
      if (field === 'branch') { newForm.dept = ''; newForm.assignee = ''; }
      if (field === 'dept') newForm.assignee = '';
      if (field === 'deadline' && !effortEdited) {
        newForm.effort = calculateEffortFromDates(value) || '';
      }
      updatedForm = newForm;
      return newForm;
    });
    if (touched[field]) {
      setErrors(prev => ({
        ...prev,
        [field]: validateField(field, value, { ...updatedForm, [field]: value }),
      }));
    }
  };

  const handleBlur = (field) => {
    setTouched(prev => ({ ...prev, [field]: true }));
    setErrors(prev => ({ ...prev, [field]: validateField(field, form[field]) }));
  };

  const validateAll = () => {
    const errs = {};
    ['title', 'assignee', 'branch', 'dept', 'deadline'].forEach(f => {
      const e = validateField(f, form[f]);
      if (e) errs[f] = e;
    });
    return errs;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submittingRef.current || submitting) return;
    if (userRole === 'Employee') {
      toast.error('Access Denied', 'Employees cannot create or edit tasks');
      return;
    }

    const allFields = ['title', 'assignee', 'branch', 'dept', 'deadline'];
    setTouched(allFields.reduce((a, f) => ({ ...a, [f]: true }), {}));
    const errs = validateAll();
    setErrors(errs);
    if (Object.keys(errs).length) {
      toast.warning('Validation Error', 'Please fix the highlighted fields');
      return;
    }

    if (leaveOverlapEval?.hasOverlap || confirmedOverlaps.length > 0) {
      if (leaveOverlapEval?.hasOverlap) {
        setLeaveConflictModalOpen(true);
        return;
      }
      try {
        const checkStart = form.startDate || form.deadline;
        const checkEnd = form.deadline || form.startDate;
        const freshEval = await taskApi.checkLeaveOverlap(form.assignee, checkStart, checkEnd);
        if (freshEval?.hasOverlap) {
          setLeaveOverlapEval(freshEval);
          setLeaveConflictModalOpen(true);
          return;
        }
      } catch {
        // fallback if overlap-check endpoint unavailable
      }
      const overlapText = confirmedOverlaps.map(o => o.summaryLabel).filter(Boolean).join(' ');
      toast.error('Approved Leave Overlap', overlapText || 'Selected employee is on approved leave during these dates');
      return;
    }

    if (scheduleOverlaps.hasNonWorkingOverlap) {
      setHolidayConflictModalOpen(true);
      return;
    }

    await persistTaskPayload();
  };

  const persistTaskPayload = async (extensionOptions = {}, deadlineOverride = null) => {
    const effectiveDeadline = deadlineOverride || form.deadline;
    const payload = {
      title: form.title.trim(),
      description: form.description.trim() || null,
      priority: form.priority,
      assignedToId: Number(form.assignee),
      departmentId: Number(form.dept),
      branchId: Number(form.branch),
      startDate: form.startDate ? `${form.startDate}T00:00:00` : null,
      dueDate: effectiveDeadline ? `${effectiveDeadline}T00:00:00` : null,
      effort: form.effort?.trim() || null,
      tags: form.tags?.trim() || null,
      note: form.note?.trim() || null,
      ...extensionOptions,
    };

    submittingRef.current = true;
    setSubmitting(true);
    try {
      let url, method;
      if (isEditing && taskToEdit) {
        url = API_ENDPOINTS.UPDATE_TASK(taskToEdit.id);
        method = 'PUT';
      } else {
        url = API_ENDPOINTS.CREATE_TASK;
        method = 'POST';
      }
      const res = await fetch(url, { method, headers: getAuthHeaders(), body: JSON.stringify(payload) });
      const data = await safeReadJson(res);
      if (!res.ok) throw new Error(parseApiError(res, data, `Failed to ${isEditing ? 'update' : 'create'} task`));
      setLeaveConflictModalOpen(false);
      setHolidayConflictModalOpen(false);
      toast.success(isEditing ? 'Task Updated' : 'Task Created', `"${form.title.trim()}" has been ${isEditing ? 'updated' : 'created'} successfully`);
      notifyTaskDataChanged();
      navigate('/TaskList');
    } catch (err) {
      console.error(err);
      toast.error('Error', err.message || 'Something went wrong');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const isFieldErr = (f) => touched[f] && !!errors[f];
  const isFieldOk = (f) => touched[f] && !errors[f] && form[f];

  const selectedBranchObj = useMemo(
    () => branches.find(b => String(b.id) === String(form.branch)),
    [branches, form.branch]
  );
  const selectedDeptObj = useMemo(
    () => filteredDepts.find(d => String(d.id) === String(form.dept)),
    [filteredDepts, form.dept]
  );
  const selectedEmpObj = useMemo(
    () => filteredEmployees.find(e => String(e.id) === String(form.assignee)),
    [filteredEmployees, form.assignee]
  );

  const scheduleOverlaps = useMemo(() => {
    const checkStart = form.startDate || form.deadline;
    const checkEnd = form.deadline || form.startDate;
    if (!selectedEmpObj || !checkStart || !checkEnd || checkEnd < checkStart) {
      return { weeklyOffDates: [], holidayDates: [], hasNonWorkingOverlap: false };
    }
    return inspectEmployeeScheduleOverlaps({
      employee: {
        ...selectedEmpObj,
        branchId: selectedEmpObj.branchId ?? (form.branch ? Number(form.branch) : null),
      },
      startDate: checkStart,
      endDate: checkEnd,
      activePolicy,
      holidays,
      rosterMap,
      shiftSystemSettings,
    });
  }, [selectedEmpObj, form.branch, form.startDate, form.deadline, activePolicy, holidays, rosterMap, shiftSystemSettings]);

  const holidayExtensionSuggestion = useMemo(() => {
    if (!scheduleOverlaps.hasNonWorkingOverlap || !form.deadline) {
      return { suggestedDeadline: form.deadline || '', extensionDays: 0, holidayCount: 0, weeklyOffCount: 0 };
    }
    const empWithBranch = selectedEmpObj
      ? {
          ...selectedEmpObj,
          branchId: selectedEmpObj.branchId ?? (form.branch ? Number(form.branch) : null),
        }
      : null;
    return calculateHolidayExtendedDeadline({
      deadline: form.deadline,
      holidayDates: scheduleOverlaps.holidayDates,
      weeklyOffDates: scheduleOverlaps.weeklyOffDates,
      employee: empWithBranch,
      holidays,
      activePolicy,
      rosterMap,
      shiftSystemSettings,
    });
  }, [
    scheduleOverlaps.hasNonWorkingOverlap,
    scheduleOverlaps.holidayDates,
    scheduleOverlaps.weeklyOffDates,
    form.deadline,
    selectedEmpObj,
    form.branch,
    holidays,
    activePolicy,
    rosterMap,
    shiftSystemSettings,
  ]);

  const todayScheduleStatus = useMemo(() => {
    if (!selectedEmpObj) return null;
    const todayStr = toLocalDateStr(new Date());
    const empWithBranch = {
      ...selectedEmpObj,
      branchId: selectedEmpObj.branchId ?? (form.branch ? Number(form.branch) : null),
    };
    if (onLeaveTodayIds.has(String(selectedEmpObj.id))) return { label: 'On leave today', tone: 'amber' };
    const hol = findMatchingHolidayForEmployee(todayStr, holidays, empWithBranch);
    if (hol) return { label: `Holiday today (${hol.name})`, tone: 'purple' };
    const isOff = isDateWeeklyOffForEmployee({
      dateStr: todayStr,
      employee: empWithBranch,
      activePolicy,
      rosterMap,
      shiftSystemSettings,
    });
    if (isOff) return { label: 'Weekly Off today', tone: 'slate' };
    return { label: 'Available today', tone: 'green' };
  }, [selectedEmpObj, form.branch, onLeaveTodayIds, holidays, activePolicy, rosterMap, shiftSystemSettings]);
  const selectedPriorityObj = PRIORITIES.find(p => p.code === form.priority) || PRIORITIES[1];

  const parsedTags = useMemo(
    () => form.tags.split(',').map(t => t.trim()).filter(Boolean),
    [form.tags]
  );

  const readinessSteps = [
    { label: 'Scope', done: Boolean(form.branch && form.dept) },
    { label: 'Task Info', done: Boolean(form.title && form.title.trim().length >= 3) },
    { label: isAdmin ? 'Manager' : 'Assignee', done: Boolean(form.assignee) },
    { label: 'Deadline', done: Boolean(form.deadline) },
  ];

  const getInitials = (name) => {
    const clean = cleanPersonName(name);
    if (!clean) return '?';
    return clean
      .split(/\s+/)
      .slice(0, 2)
      .map(part => part[0]?.toUpperCase())
      .join('');
  };

  if (loadingDrops) return <LoadingSpinner message="Loading form data…" />;

  if (userRole === 'Employee' || userRole === 'Hr') {
    return (
      <div className="tm-page tm-page--narrow">
        <div className="tm-card tm-card--padded" style={{ textAlign: 'center', padding: 36 }}>
          <h2 className="tm-title" style={{ marginBottom: 8 }}>
            {userRole === 'Hr' ? 'Read-Only Access' : 'Access Restricted'}
          </h2>
          <p className="tm-subtitle" style={{ justifyContent: 'center', marginBottom: 16 }}>
            {userRole === 'Hr'
              ? 'HR role has strictly read-only access for task management.'
              : 'Employees cannot create or edit tasks. View your assigned tasks in the directory.'}
          </p>
          <button type="button" className="tm-btn tm-btn-primary" onClick={() => navigate('/TaskList')}>
            <FaArrowLeft size={11} /> Back to Task List
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="tm-page">
      {/* Enhanced Hero Header */}
      <div className="tm-create-hero">
        <div className="tm-header-left">
          <div className="tm-header-icon">
            <FaTasks />
          </div>
          <div>
            <h1 className="tm-title">{isEditing ? 'Edit Task' : 'Create New Task'}</h1>
            <p className="tm-subtitle">
              <span className="tm-role-pill">{userRole}</span>
              <span>
                {isEditing
                  ? 'Update task deliverables, assignment, and schedule'
                  : 'Define deliverables, assign an owner, and set a target deadline'}
              </span>
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div className="tm-create-steps">
            {readinessSteps.map(step => (
              <span key={step.label} className={`tm-create-step-chip ${step.done ? 'done' : ''}`}>
                <FaCheckCircle size={10} /> {step.label}
              </span>
            ))}
          </div>
          <button type="button" className="tm-btn tm-btn-secondary" onClick={() => navigate('/TaskList')}>
            <FaArrowLeft size={11} /> Back
          </button>
        </div>
      </div>

      {loadError && (
        <div className="tm-alert tm-alert--danger" style={{ marginBottom: 14 }}>
          <div className="tm-alert-text">
            <FaExclamationCircle size={13} />
            <span>{loadError}</span>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate>
        <div className="tm-create-layout">
          {/* LEFT COLUMN: Task Information, Tags & Notes */}
          <div className="tm-create-col">
            <div className="tm-form-section">
              <div className="tm-form-section-head">
                <h3 className="tm-form-section-title">
                  <FaTasks size={13} color="var(--tm-primary)" /> Task Information
                </h3>
                <span className="tm-form-section-sub">Title and clear scope of deliverables</span>
              </div>

              <div className="tm-form-stack">
                {/* Task Title */}
                <div className={`tm-field ${isFieldErr('title') ? 'has-error' : ''} ${isFieldOk('title') ? 'has-ok' : ''}`}>
                  <div className="tm-field-label-row">
                    <label>Task Title <span className="tm-req">*</span></label>
                    <CharCount value={form.title} max={100} />
                  </div>
                  <input
                    type="text"
                    placeholder="e.g., Redesign Q4 Payroll Reconciliation Flow"
                    value={form.title}
                    maxLength={100}
                    onChange={(e) => handleChange('title', e.target.value)}
                    onBlur={() => handleBlur('title')}
                  />
                  <FieldError msg={errors.title} />
                  <small className="tm-field-hint">3–100 characters, clear and actionable title</small>
                </div>

                {/* Description */}
                <div className="tm-field">
                  <label>Description</label>
                  <textarea
                    rows={4}
                    placeholder="Describe the task — goals, requirements, acceptance criteria…"
                    value={form.description}
                    onChange={(e) => handleChange('description', e.target.value)}
                  />
                  <small className="tm-field-hint">Optional, but recommended for faster execution</small>
                </div>

                {/* Tags with Live Chip Preview */}
                <div className="tm-field">
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <FaTags size={11} color="var(--tm-primary)" /> Tags
                  </label>
                  <input
                    type="text"
                    placeholder="e.g., Frontend, UX, Bug"
                    value={form.tags}
                    onChange={(e) => handleChange('tags', e.target.value)}
                  />
                  {parsedTags.length > 0 ? (
                    <div className="tm-tag-list" style={{ marginTop: 6 }}>
                      {parsedTags.map((tag, idx) => (
                        <span key={`${tag}-${idx}`} className="tm-tag">#{tag}</span>
                      ))}
                    </div>
                  ) : (
                    <small className="tm-field-hint">Comma-separated labels for quick filtering</small>
                  )}
                </div>
              </div>
            </div>

            {/* Additional Notes */}
            <div className="tm-form-section">
              <div className="tm-form-section-head">
                <h3 className="tm-form-section-title">
                  <FaStickyNote size={13} color="var(--tm-primary)" /> Additional Notes &amp; Instructions
                </h3>
                <span className="tm-form-section-sub">Context visible to the assignee</span>
              </div>
              <div className="tm-field">
                <textarea
                  rows={3}
                  placeholder="Any special instructions, references, or context for the assignee…"
                  value={form.note}
                  onChange={(e) => handleChange('note', e.target.value)}
                />
                <small className="tm-field-hint">Visible to the assignee</small>
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN: Organization & Assignment, Priority & Scheduling, Live Summary */}
          <div className="tm-create-col">
            {/* Organization & Assignment Unified Flow */}
            <div className="tm-form-section">
              <div className="tm-form-section-head">
                <h3 className="tm-form-section-title">
                  <FaBuilding size={13} color="var(--tm-primary)" /> Organization &amp; Assignment
                </h3>
                <span className="tm-form-section-sub">
                  {isAdmin ? 'Branch → Department → Manager' : 'Branch → Department → Owner'}
                </span>
              </div>

              <div className="tm-form-stack" style={{ gap: 12 }}>
                <div className="tm-form-grid-2">
                  {/* Step 1: Branch */}
                  <div className={`tm-field ${isFieldErr('branch') ? 'has-error' : ''}`}>
                    <label>
                      <span className="tm-step-badge">1</span>
                      Branch <span className="tm-req">*</span>
                    </label>
                    <select
                      value={form.branch}
                      onChange={(e) => handleChange('branch', e.target.value)}
                      onBlur={() => handleBlur('branch')}
                    >
                      <option value="">Select branch</option>
                      {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                    <FieldError msg={errors.branch} />
                  </div>

                  {/* Step 2: Department */}
                  <div className={`tm-field ${isFieldErr('dept') ? 'has-error' : ''}`}>
                    <label>
                      <span className="tm-step-badge">2</span>
                      Department <span className="tm-req">*</span>
                    </label>
                    <select
                      value={form.dept}
                      onChange={(e) => handleChange('dept', e.target.value)}
                      onBlur={() => handleBlur('dept')}
                      disabled={!form.branch || filteredDepts.length === 0}
                    >
                      <option value="">
                        {!form.branch
                          ? 'Select branch first'
                          : filteredDepts.length === 0
                            ? 'No departments'
                            : 'Select department'}
                      </option>
                      {filteredDepts.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </select>
                    <FieldError msg={errors.dept} />
                  </div>
                </div>

                {/* Step 3: Assign To */}
                <div className={`tm-field ${isFieldErr('assignee') ? 'has-error' : ''}`}>
                  <div className="tm-field-label-row">
                    <label>
                      <span className="tm-step-badge">3</span>
                      {isAdmin ? 'Assign To Manager' : 'Assign To'} <span className="tm-req">*</span>
                    </label>
                    {form.branch && form.dept && (
                      <span className="tm-card-meta">
                        {loadingDeptAssignees ? 'Loading…' : `${filteredEmployees.length} eligible`}
                      </span>
                    )}
                  </div>
                  <select
                    value={form.assignee}
                    onChange={(e) => handleChange('assignee', e.target.value)}
                    onBlur={() => handleBlur('assignee')}
                    disabled={!form.branch || !form.dept || loadingDeptAssignees || filteredEmployees.length === 0}
                  >
                    <option value="">
                      {!form.branch || !form.dept
                        ? 'Select branch & department first'
                        : loadingDeptAssignees
                          ? 'Loading assignees…'
                          : filteredEmployees.length === 0
                            ? (isAdmin ? 'No managers found in this department' : 'No eligible assignees')
                            : (isAdmin ? 'Select manager' : 'Select employee')}
                    </option>
                    {filteredEmployees.map(emp => {
                      const todayStr = toLocalDateStr(new Date());
                      const empWithBranch = { ...emp, branchId: emp.branchId ?? (form.branch ? Number(form.branch) : null) };
                      const isOffToday = isDateWeeklyOffForEmployee({
                        dateStr: todayStr,
                        employee: empWithBranch,
                        activePolicy,
                        rosterMap,
                        shiftSystemSettings,
                      });
                      const holToday = findMatchingHolidayForEmployee(todayStr, holidays, empWithBranch);
                      const availTag = onLeaveTodayIds.has(String(emp.id))
                        ? ' — On leave today'
                        : holToday
                        ? ` — Holiday (${holToday.name})`
                        : isOffToday
                        ? ' — Weekly Off today'
                        : '';
                      return (
                        <option key={emp.id} value={emp.id}>
                          {cleanPersonName(emp.name)}
                          {emp.roleName ? ` · ${emp.roleName}` : ''}
                          {availTag}
                        </option>
                      );
                    })}
                  </select>
                  {form.assignee && todayScheduleStatus && (
                    <div
                      style={{
                        marginTop: 6,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '3px 10px',
                        borderRadius: 999,
                        fontSize: 11.5,
                        fontWeight: 600,
                        background:
                          todayScheduleStatus.tone === 'amber'
                            ? '#fef3c7'
                            : todayScheduleStatus.tone === 'purple'
                            ? '#ede9fe'
                            : todayScheduleStatus.tone === 'slate'
                            ? '#e2e8f0'
                            : '#dcfce7',
                        color:
                          todayScheduleStatus.tone === 'amber'
                            ? '#92400e'
                            : todayScheduleStatus.tone === 'purple'
                            ? '#5b21b6'
                            : todayScheduleStatus.tone === 'slate'
                            ? '#334155'
                            : '#166534',
                      }}
                    >
                      {todayScheduleStatus.label}
                    </div>
                  )}
                  <FieldError msg={errors.assignee} />

                  {selectedEmpObj && (
                    <div className="tm-assignee-preview">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                        <div className="tm-assignee-avatar">{getInitials(selectedEmpObj.name)}</div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--tm-text-primary)' }}>
                            {cleanPersonName(selectedEmpObj.name)}
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--tm-text-muted)' }}>
                            {selectedDeptObj?.name || 'Department'} · {selectedBranchObj?.name || 'Branch'}
                          </div>
                        </div>
                      </div>
                      <span className="tm-role-pill">
                        <FaUserCheck size={10} style={{ marginRight: 4 }} />
                        {selectedEmpObj.roleName || (isAdmin ? 'Manager' : 'Assignee')}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Priority & Scheduling */}
            <div className="tm-form-section">
              <div className="tm-form-section-head">
                <h3 className="tm-form-section-title">
                  <FaCalendarAlt size={13} color="var(--tm-primary)" /> Priority &amp; Scheduling
                </h3>
                <span className="tm-form-section-sub">Urgency, deadline &amp; effort</span>
              </div>

              <div className="tm-form-stack" style={{ gap: 14 }}>
                {/* Priority Selector Pills */}
                <div className="tm-field">
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <FaFlag size={11} color={selectedPriorityObj.color} /> Priority
                  </label>
                  <div className="tm-priority-grid">
                    {PRIORITIES.map(p => {
                      const active = form.priority === p.code;
                      return (
                        <button
                          key={p.code}
                          type="button"
                          className="tm-priority-pill"
                          onClick={() => handleChange('priority', p.code)}
                          style={
                            active
                              ? {
                                  background: p.bg,
                                  borderColor: p.border,
                                  color: p.color,
                                  boxShadow: '0 1px 3px rgba(15, 23, 42, 0.08)',
                                }
                              : undefined
                          }
                        >
                          <span className="tm-priority-dot" style={{ background: p.color }} />
                          {p.display}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Start Date, Deadline & Estimated Effort */}
                <div className="tm-form-grid-2">
                  <div className={`tm-field ${isFieldErr('startDate') ? 'has-error' : ''}`}>
                    <label htmlFor="task-start-date">Start Date</label>
                    <input
                      id="task-start-date"
                      type="date"
                      value={form.startDate}
                      onChange={(e) => handleChange('startDate', e.target.value)}
                      onBlur={() => handleBlur('startDate')}
                      max={form.deadline || undefined}
                    />
                    <FieldError msg={errors.startDate} />
                  </div>

                  <div className={`tm-field ${isFieldErr('deadline') ? 'has-error' : ''}`}>
                    <label htmlFor="task-deadline">Deadline <span className="tm-req">*</span></label>
                    <input
                      id="task-deadline"
                      type="date"
                      value={form.deadline}
                      onChange={(e) => handleChange('deadline', e.target.value)}
                      onBlur={() => handleBlur('deadline')}
                      min={form.startDate || (!isEditing ? toLocalDateStr(new Date()) : undefined)}
                    />
                    <FieldError msg={errors.deadline} />
                  </div>
                </div>

                {availabilityError && (
                  <div
                    role="alert"
                    style={{
                      marginTop: 10,
                      padding: '8px 12px',
                      borderRadius: 8,
                      background: '#fef2f2',
                      border: '1px solid #fecaca',
                      color: '#b91c1c',
                      fontSize: 12.5,
                      fontWeight: 600,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <FaExclamationCircle size={13} />
                    <span>{availabilityError}</span>
                  </div>
                )}

                {checkingAvailability && (
                  <div style={{ marginTop: 8, fontSize: 12, color: 'var(--tm-text-muted)' }}>
                    Checking approved leave availability…
                  </div>
                )}

                {confirmedOverlaps.length > 0 && (
                  <div
                    role="alert"
                    style={{
                      marginTop: 10,
                      padding: '10px 12px',
                      borderRadius: 8,
                      background: '#fffbeb',
                      border: '1px solid #f59e0b',
                      color: '#92400e',
                      fontSize: 12.5,
                      fontWeight: 600,
                    }}
                  >
                    {confirmedOverlaps.map((ov, idx) => (
                      <div key={ov.leaveId || idx}>{ov.summaryLabel}</div>
                    ))}
                    <div style={{ fontSize: 11.5, fontWeight: 500, marginTop: 4 }}>
                      Choose another employee or adjust the task dates before saving.
                    </div>
                  </div>
                )}

                {scheduleOverlaps.hasNonWorkingOverlap && (
                  <div
                    style={{
                      marginTop: 8,
                      padding: '9px 12px',
                      borderRadius: 8,
                      background: '#f8fafc',
                      border: '1px solid #cbd5e1',
                      color: '#334155',
                      fontSize: 12,
                    }}
                  >
                    <strong>Schedule Notice:</strong>{' '}
                    {scheduleOverlaps.holidayDates.length > 0 && (
                      <span>
                        Holiday ({scheduleOverlaps.holidayDates.map(h => `${h.name} on ${h.date}`).join(', ')})
                        {scheduleOverlaps.weeklyOffDates.length > 0 ? ' · ' : ''}
                      </span>
                    )}
                    {scheduleOverlaps.weeklyOffDates.length > 0 && (
                      <span>
                        Weekly Off on {scheduleOverlaps.weeklyOffDates.slice(0, 4).join(', ')}
                        {scheduleOverlaps.weeklyOffDates.length > 4 ? ` (+${scheduleOverlaps.weeklyOffDates.length - 4} more)` : ''}
                      </span>
                    )}
                  </div>
                )}

                <div className="tm-field" style={{ marginTop: 10 }}>
                  <div className="tm-field-label-row">
                    <label>Estimated Effort</label>
                    {form.effort && (
                      <span className="tm-card-meta">
                        {effortEdited ? 'Custom' : 'Auto'}
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    placeholder="Auto from deadline"
                    value={form.effort}
                    onChange={(e) => handleChange('effort', e.target.value)}
                  />
                </div>
              </div>
            </div>

            {/* Live Task Summary Preview */}
            <div className="tm-summary-card">
              <h4 className="tm-summary-title">
                <span>Task Summary</span>
                <span
                  className="tm-status-badge"
                  style={{
                    background: selectedPriorityObj.bg,
                    color: selectedPriorityObj.color,
                    border: `1px solid ${selectedPriorityObj.border}`,
                  }}
                >
                  {selectedPriorityObj.display} Priority
                </span>
              </h4>
              <div className="tm-summary-row">
                <span className="tm-summary-key">Title</span>
                <span className="tm-summary-val">{form.title.trim() || 'Untitled task'}</span>
              </div>
              <div className="tm-summary-row">
                <span className="tm-summary-key">Scope</span>
                <span className="tm-summary-val">
                  {selectedBranchObj?.name || '—'} / {selectedDeptObj?.name || '—'}
                </span>
              </div>
              <div className="tm-summary-row">
                <span className="tm-summary-key">Assignee</span>
                <span className="tm-summary-val">
                  {selectedEmpObj ? cleanPersonName(selectedEmpObj.name) : 'Not selected'}
                </span>
              </div>
              <div className="tm-summary-row">
                <span className="tm-summary-key">Deadline</span>
                <span className="tm-summary-val">
                  {form.deadline || 'Not set'}{form.effort ? ` · ${form.effort}` : ''}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Form Actions Footer */}
        <div className="tm-form-footer" style={{ marginTop: 16 }}>
          <button type="button" className="tm-btn tm-btn-secondary" onClick={() => navigate('/TaskList')}>
            Cancel
          </button>
          {(leaveOverlapEval?.hasOverlap || confirmedOverlaps.length > 0) && (
            <button
              type="button"
              className="tm-btn tm-btn-secondary"
              style={{ borderColor: '#F59E0B', color: '#B45309', background: '#FFFBEB' }}
              disabled={submitting || checkingAvailability}
              onClick={() => {
                if (leaveOverlapEval) {
                  setLeaveConflictModalOpen(true);
                } else {
                  const first = confirmedOverlaps[0] || {};
                  setLeaveOverlapEval({
                    employeeId: Number(form.assignee),
                    employeeName: selectedEmpObj ? cleanPersonName(selectedEmpObj.name) : first.employeeName,
                    originalStartDate: form.startDate || form.deadline,
                    originalEndDate: form.deadline,
                    totalScheduledWorkingDays: 1,
                    approvedLeaveDays: confirmedOverlaps.length,
                    availableWorkingDays: 0,
                    suggestedDeadline: form.deadline,
                    summaryMessage: first.summaryLabel || 'Employee has approved leave overlapping the task dates.',
                  });
                  setLeaveConflictModalOpen(true);
                }
              }}
            >
              Resolve Leave Conflict
            </button>
          )}
          <button
            type="submit"
            className="tm-btn tm-btn-primary"
            disabled={submitting || checkingAvailability || confirmedOverlaps.length > 0}
          >
            {submitting
              ? <><span className="tm-spinner" /> {isEditing ? 'Updating…' : 'Creating…'}</>
              : <><FaSave size={12} /> {isEditing ? 'Update Task' : 'Create Task'}</>
            }
          </button>
        </div>
      </form>

      {leaveConflictModalOpen && leaveOverlapEval && (
        <LeaveConflictModal
          overlapData={leaveOverlapEval}
          busy={submitting}
          onApplySuggestedExtension={async (evalData) => {
            const suggested = evalData.suggestedDeadline;
            setForm((p) => ({ ...p, deadline: suggested }));
            await persistTaskPayload({
              applySuggestedExtension: true,
              suggestedDueDate: evalData.suggestedDueDateTime || `${suggested}T18:00:00`,
            });
          }}
          onKeepOriginalDeadline={async (reason) => {
            await persistTaskPayload({
              keepOriginalDeadlineReason: reason,
            });
          }}
          onSelectAnotherEmployee={() => {
            setLeaveConflictModalOpen(false);
            setLeaveOverlapEval(null);
            setConfirmedOverlaps([]);
            setForm((p) => ({ ...p, assignee: '' }));
          }}
          onCancel={() => setLeaveConflictModalOpen(false)}
        />
      )}

      {holidayConflictModalOpen && scheduleOverlaps.hasNonWorkingOverlap && (
        <HolidayConflictModal
          holidayDates={scheduleOverlaps.holidayDates}
          weeklyOffDates={scheduleOverlaps.weeklyOffDates}
          originalDeadline={form.deadline}
          suggestedDeadline={holidayExtensionSuggestion.suggestedDeadline}
          extensionDays={holidayExtensionSuggestion.extensionDays}
          busy={submitting}
          onExtendDeadline={async (newDeadline) => {
            const target = newDeadline || holidayExtensionSuggestion.suggestedDeadline;
            setForm((p) => ({ ...p, deadline: target }));
            await persistTaskPayload({}, target);
          }}
          onProceedAnyway={async () => {
            await persistTaskPayload();
          }}
          onCancel={() => setHolidayConflictModalOpen(false)}
        />
      )}
    </div>
  );
}
