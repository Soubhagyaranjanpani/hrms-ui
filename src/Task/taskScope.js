import { STORAGE_KEYS, API_ENDPOINTS, getAuthHeaders, extractArray } from '../config/api.config';
import { getNormalizedRole, normalizeRole, getMyId, cleanPersonName, unwrapResponse } from './taskAccess';

export const getStoredUser = () => {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.USER_DATA)) || {};
  } catch {
    return {};
  }
};

export const getTokenClaims = () => {
  try {
    const token = localStorage.getItem(STORAGE_KEYS.JWT_TOKEN);
    if (!token || !token.includes('.')) return {};
    const base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    return JSON.parse(atob(padded)) || {};
  } catch {
    return {};
  }
};

const getManagerId = (emp) =>
  emp?.managerId ??
  emp?.reportingManagerId ??
  emp?.reportingToId ??
  emp?.reportsToId ??
  emp?.assignedManagerId ??
  emp?.supervisorId ??
  (typeof emp?.reportingManager === 'object' ? emp.reportingManager?.id : emp?.reportingManager) ??
  (typeof emp?.manager === 'object' ? emp.manager?.id : null) ??
  null;

const getManagerName = (emp) => {
  const raw =
    emp?.managerName ??
    emp?.reportingManagerName ??
    emp?.reportingToName ??
    (typeof emp?.reportingManager === 'object' ? emp.reportingManager?.name : null) ??
    (typeof emp?.manager === 'object' ? emp.manager?.name : typeof emp?.manager === 'string' ? emp.manager : null);
  return raw ? cleanPersonName(raw).toLowerCase() : '';
};

const getHrId = (emp) =>
  emp?.hrId ??
  emp?.reportingHrId ??
  emp?.assignedHrId ??
  (typeof emp?.hr === 'object' ? emp.hr?.id : null) ??
  null;

const norm = (val) => (val == null ? '' : String(val).trim().toLowerCase());

export const collectMyIds = (currentUser, myRecord) => {
  const claims = getTokenClaims();
  const ids = new Set();
  const candidates = [
    getMyId(currentUser),
    currentUser?.id,
    currentUser?.employeeId,
    currentUser?.userId,
    claims?.employeeId,
    claims?.userId,
    claims?.id,
    myRecord?.id,
    myRecord?.employeeId,
    myRecord?.userId,
  ];
  candidates.forEach(c => {
    if (c != null && String(c).trim() !== '') ids.add(String(c));
  });
  return ids;
};

export const findMyEmployeeRecord = (list, currentUser) => {
  if (!Array.isArray(list) || list.length === 0) return undefined;
  const claims = getTokenClaims();
  const myId = getMyId(currentUser);
  const idCandidates = new Set(
    [
      myId,
      currentUser?.id,
      currentUser?.employeeId,
      currentUser?.userId,
      claims?.employeeId,
      claims?.userId,
      claims?.id,
    ]
      .filter(v => v != null && String(v).trim() !== '')
      .map(String)
  );
  const myEmail = norm(
    currentUser?.email ||
      currentUser?.username ||
      claims?.email ||
      (typeof claims?.sub === 'string' && claims.sub.includes('@') ? claims.sub : '')
  );
  const myUsername = norm(currentUser?.username || claims?.username || claims?.sub);
  const myName = norm(
    cleanPersonName(
      currentUser?.name ||
        `${currentUser?.firstName || ''} ${currentUser?.lastName || ''}` ||
        claims?.name ||
        ''
    )
  );

  return list.find(e => {
    if (!e || typeof e !== 'object') return false;
    const eIds = [e.id, e.employeeId, e.userId].filter(v => v != null).map(String);
    if (eIds.some(id => idCandidates.has(id))) return true;
    if (myEmail && norm(e.email || e.officialEmail || e.personalEmail) === myEmail) return true;
    if (myUsername && norm(e.username || e.email) === myUsername) return true;
    if (myName && norm(cleanPersonName(e.name)) === myName) return true;
    return false;
  });
};

export const getMyOrgScope = (list, user, referenceEmployees = []) => {
  const claims = getTokenClaims();
  const currentUser = user || getStoredUser();
  const searchPool = [
    ...(Array.isArray(list) ? list : []),
    ...(Array.isArray(referenceEmployees) ? referenceEmployees : []),
  ];
  const myRecord = findMyEmployeeRecord(searchPool, currentUser);
  const myIds = collectMyIds(currentUser, myRecord);
  const myName = norm(
    cleanPersonName(
      currentUser?.name ||
        `${currentUser?.firstName || ''} ${currentUser?.lastName || ''}` ||
        claims?.name ||
        myRecord?.name
    )
  );

  const myBranchId =
    currentUser?.branchId ??
    currentUser?.branch?.id ??
    claims?.branchId ??
    myRecord?.branchId ??
    myRecord?.branch?.id ??
    null;

  const myBranchName =
    currentUser?.branchName ??
    (typeof currentUser?.branch === 'string' ? currentUser.branch : currentUser?.branch?.name) ??
    claims?.branchName ??
    myRecord?.branchName ??
    (typeof myRecord?.branch === 'string' ? myRecord.branch : myRecord?.branch?.name) ??
    null;

  const myDeptId =
    currentUser?.departmentId ??
    currentUser?.department?.id ??
    claims?.departmentId ??
    myRecord?.departmentId ??
    myRecord?.department?.id ??
    null;

  const myDeptName =
    currentUser?.departmentName ??
    (typeof currentUser?.department === 'string' ? currentUser.department : currentUser?.department?.name) ??
    claims?.departmentName ??
    myRecord?.departmentName ??
    (typeof myRecord?.department === 'string' ? myRecord.department : myRecord?.department?.name) ??
    null;

  return { currentUser, myRecord, myIds, myName, myBranchId, myBranchName, myDeptId, myDeptName };
};

/**
 * Scope an employee list for the current user's role:
 * - Admin: sees all employees.
 * - Manager: sees only Employee-role direct reports (or own department/branch employees if manager links are absent).
 * - Hr: sees only Employee-role direct reports / own department or branch employees.
 * - Employee: sees only their own record.
 */
export const scopeEmployeesForRole = (employees, user, departments = [], options = {}) => {
  const { referenceEmployees = [], failClosed = true } = options;
  const rawList = Array.isArray(employees) ? employees : [];

  const refById = new Map();
  (Array.isArray(referenceEmployees) ? referenceEmployees : []).forEach(ref => {
    if (ref?.id != null) refById.set(String(ref.id), ref);
  });

  const list = rawList.map(emp => {
    const ref = emp?.id != null ? refById.get(String(emp.id)) : null;
    if (!ref) return emp;
    return {
      ...emp,
      roleName: emp.roleName || emp.role || ref.roleName || ref.role,
      departmentId: emp.departmentId ?? emp.department?.id ?? ref.departmentId ?? ref.department?.id,
      departmentName: emp.departmentName ?? emp.department?.name ?? ref.departmentName ?? ref.department?.name,
      branchId: emp.branchId ?? emp.branch?.id ?? ref.branchId ?? ref.branch?.id,
      branchName: emp.branchName ?? emp.branch?.name ?? ref.branchName ?? ref.branch?.name,
      managerId: emp.managerId ?? ref.managerId ?? ref.reportingManagerId ?? ref.reportingToId,
      reportingManagerId: emp.reportingManagerId ?? ref.reportingManagerId,
      reportingManagerName: emp.reportingManagerName ?? ref.reportingManagerName ?? ref.managerName,
      hrId: emp.hrId ?? ref.hrId ?? ref.reportingHrId,
    };
  });

  const {
    currentUser,
    myIds,
    myName,
  } = getMyOrgScope(list, user, referenceEmployees);
  const userRole = getNormalizedRole(currentUser);

  if (userRole === 'Admin') {
    return list;
  }

  if (userRole === 'Employee') {
    return list.filter(emp => {
      const eIds = [emp.id, emp.employeeId, emp.userId].filter(v => v != null).map(String);
      if (eIds.some(id => myIds.has(id))) return true;
      return Boolean(myName && norm(cleanPersonName(emp.name)) === myName);
    });
  }

  // Exclude self and unauthorized higher roles
  const scoped = list.filter(emp => {
    if (!emp || typeof emp !== 'object') return false;
    const eIds = [emp.id, emp.employeeId, emp.userId].filter(v => v != null).map(String);
    if (eIds.some(id => myIds.has(id))) return false;
    if (myName && norm(cleanPersonName(emp.name)) === myName) return false;
    const empRole = emp.roleName || emp.role;
    const normalizedEmpRole = empRole ? normalizeRole(empRole) : null;
    if (userRole === 'Hr') {
      // HR can assign tasks to Managers and review Employees
      if (normalizedEmpRole && normalizedEmpRole !== 'Employee' && normalizedEmpRole !== 'Manager') return false;
      return true;
    }
    if (normalizedEmpRole && normalizedEmpRole !== 'Employee') return false;
    return true;
  });

  const isBackendVerifiedAssignee = (emp) => {
    if (emp?.isBackendAssignee) return true;
    const ref = emp?.id != null ? refById.get(String(emp.id)) : null;
    return Boolean(ref?.isBackendAssignee);
  };

  const isDirectManagerMatch = (emp) => {
    const mId = getManagerId(emp);
    if (mId != null && myIds.size > 0 && myIds.has(String(mId))) return true;
    const mName = getManagerName(emp);
    if (mName && myName && mName === myName) return true;
    return false;
  };

  if (userRole === 'Manager') {
    const verifiedDirectMatches = scoped.filter(
      emp => isDirectManagerMatch(emp) || isBackendVerifiedAssignee(emp)
    );
    if (verifiedDirectMatches.length > 0) {
      return verifiedDirectMatches;
    }
    return failClosed ? [] : [];
  }

  if (userRole === 'Hr') {
    const backendAssignees = scoped.filter(isBackendVerifiedAssignee);
    if (backendAssignees.length > 0) return backendAssignees;

    const hrMatches = scoped.filter(emp => {
      const hId = getHrId(emp);
      return hId != null && myIds.size > 0 && myIds.has(String(hId));
    });
    if (hrMatches.length > 0) return hrMatches;

    const mgrMatches = scoped.filter(isDirectManagerMatch);
    if (mgrMatches.length > 0) return mgrMatches;

    return failClosed ? [] : scoped;
  }

  return failClosed ? [] : scoped;
};

/**
 * Fetch all employee pages + assignee/dropdown metadata and return role-scoped employees.
 * Prevents multi-page truncation or missing manager/branch/department metadata.
 */
export const fetchScopedEmployeesPool = async (user, options = {}) => {
  const { includeAssigneesMeta = true, failClosed = true } = options;
  const headers = getAuthHeaders();

  const [empRes, assigneesRes, deptRes, dropdownRes] = await Promise.all([
    fetch(`${API_ENDPOINTS.GET_EMPLOYEES}?page=0&size=200`, { headers }).catch(err => ({ ok: false, status: 0, error: err?.message || 'Network error' })),
    includeAssigneesMeta
      ? fetch(API_ENDPOINTS.GET_TASK_ASSIGNEES, { headers }).catch(err => ({ ok: false, status: 0, error: err?.message || 'Network error' }))
      : Promise.resolve(null),
    includeAssigneesMeta
      ? fetch(API_ENDPOINTS.GET_ACTIVE_DEPARTMENTS, { headers }).catch(err => ({ ok: false, status: 0, error: err?.message || 'Network error' }))
      : Promise.resolve(null),
    // Backend EmployeeController does not implement GET /api/employees/dropdown (causes 401/CORS on /error forward)
    Promise.resolve(null),
  ]);

  const errors = [];
  if (empRes && !empRes.ok) errors.push(`GET_EMPLOYEES failed (${empRes.status || 'network'})`);
  if (assigneesRes && !assigneesRes.ok) errors.push(`GET_TASK_ASSIGNEES failed (${assigneesRes.status || 'network'})`);
  if (deptRes && !deptRes.ok) errors.push(`GET_ACTIVE_DEPARTMENTS failed (${deptRes.status || 'network'})`);

  const [empJson, assigneesJson, deptJson, dropdownJson] = await Promise.all([
    empRes && empRes.ok && typeof empRes.json === 'function' ? empRes.json().catch(() => null) : Promise.resolve(null),
    assigneesRes && assigneesRes.ok && typeof assigneesRes.json === 'function' ? assigneesRes.json().catch(() => null) : Promise.resolve(null),
    deptRes && deptRes.ok && typeof deptRes.json === 'function' ? deptRes.json().catch(() => null) : Promise.resolve(null),
    dropdownRes && dropdownRes.ok && typeof dropdownRes.json === 'function' ? dropdownRes.json().catch(() => null) : Promise.resolve(null),
  ]);

  const byId = new Map();
  const mergeEmployee = (emp) => {
    const rawId = emp?.id ?? emp?.employeeId ?? emp?.userId;
    if (!emp || rawId == null) return;
    const key = String(rawId);
    const prev = byId.get(key) || {};
    const empDeptName =
      emp.departmentName ??
      (typeof emp.department === 'object' ? emp.department?.name : typeof emp.department === 'string' && isNaN(Number(emp.department)) ? emp.department : null);
    const empBranchName =
      emp.branchName ??
      (typeof emp.branch === 'object' ? emp.branch?.name : typeof emp.branch === 'string' && isNaN(Number(emp.branch)) ? emp.branch : null);
    byId.set(key, {
      ...prev,
      ...emp,
      id: emp.id ?? prev.id ?? rawId,
      name: cleanPersonName(emp.name || `${emp.firstName || ''} ${emp.lastName || ''}`.trim() || prev.name),
      roleName: emp.roleName || emp.role || prev.roleName || prev.role,
      departmentId: emp.departmentId ?? emp.department?.id ?? prev.departmentId,
      departmentName: empDeptName ?? prev.departmentName,
      branchId: emp.branchId ?? emp.branch?.id ?? prev.branchId,
      branchName: empBranchName ?? prev.branchName,
      managerId: emp.managerId ?? prev.managerId,
      reportingManagerId: emp.reportingManagerId ?? prev.reportingManagerId,
      reportingManagerName: emp.reportingManagerName ?? prev.reportingManagerName,
      managerName: emp.managerName ?? prev.managerName,
      hrId: emp.hrId ?? prev.hrId,
      isBackendAssignee: Boolean(emp.isBackendAssignee || prev.isBackendAssignee),
    });
  };

  if (empJson) {
    const page0Items = extractArray(empJson);
    page0Items.forEach(mergeEmployee);

    const body = unwrapResponse(empJson);
    const rawTotalPages = body?.totalPages ?? empJson?.totalPages;
    const rawTotalElements = body?.totalElements ?? empJson?.totalElements;
    const pageSize = body?.size ?? empJson?.size ?? 200;
    const totalPages = rawTotalPages || (rawTotalElements ? Math.ceil(rawTotalElements / pageSize) : 1);

    if (totalPages > 1) {
      const pagePromises = [];
      for (let p = 1; p < totalPages; p += 1) {
        pagePromises.push(
          fetch(`${API_ENDPOINTS.GET_EMPLOYEES}?page=${p}&size=${pageSize}`, { headers })
            .then(r => (r.ok ? r.json().catch(() => null) : null))
            .catch(() => null)
        );
      }
      const otherPages = await Promise.all(pagePromises);
      otherPages.forEach(pg => {
        if (pg) extractArray(pg).forEach(mergeEmployee);
      });
    } else if (page0Items.length >= pageSize) {
      for (let p = 1; p < 15; p += 1) {
        const nextJson = await fetch(`${API_ENDPOINTS.GET_EMPLOYEES}?page=${p}&size=${pageSize}`, { headers })
          .then(r => (r.ok ? r.json().catch(() => null) : null))
          .catch(() => null);
        if (!nextJson) break;
        const items = extractArray(nextJson);
        if (items.length === 0) break;
        items.forEach(mergeEmployee);
        if (items.length < pageSize) break;
      }
    }
  }

  if (assigneesJson) {
    extractArray(assigneesJson).forEach(group => {
      if (!group || typeof group !== 'object') return;
      if (Array.isArray(group.employees)) {
        group.employees.forEach(emp =>
          mergeEmployee({
            ...emp,
            departmentId: emp.departmentId ?? group.departmentId,
            departmentName: emp.departmentName ?? group.departmentName,
            branchId: emp.branchId ?? group.branchId,
            branchName: emp.branchName ?? group.branchName,
            isBackendAssignee: true,
          })
        );
      } else {
        mergeEmployee({ ...group, isBackendAssignee: true });
      }
    });
  }

  if (dropdownJson) {
    extractArray(dropdownJson).forEach(mergeEmployee);
  }

  const rawEmployees = [...byId.values()];
  const departments = deptJson ? extractArray(deptJson) : [];
  const scopedEmployees = scopeEmployeesForRole(rawEmployees, user, departments, { failClosed });

  return {
    loaded: Boolean(empJson || assigneesJson || dropdownJson),
    rawEmployees,
    scopedEmployees,
    departments,
    error: errors.length > 0 ? errors.join('; ') : null,
  };
};

export const isTaskAssignedToIds = (task, myIds, myNameLower = '') => {
  if (!task) return false;
  const assignedToId =
    task.assignedToId ??
    task.assigneeId ??
    (typeof task.assignedTo === 'object' ? task.assignedTo?.id : null);
  if (assignedToId != null && myIds?.size > 0) {
    return myIds.has(String(assignedToId));
  }
  const assignedToName = norm(cleanPersonName(task.assignedTo));
  if (myNameLower && assignedToName && assignedToName === norm(myNameLower)) {
    return true;
  }
  return false;
};

export const isTaskCreatedByIds = (task, myIds, myNameLower = '') => {
  if (!task) return false;
  const assignedById =
    task.assignedById ??
    task.createdById ??
    (typeof task.assignedBy === 'object' ? task.assignedBy?.id : null);
  if (assignedById != null && myIds?.size > 0) {
    return myIds.has(String(assignedById));
  }
  const assignedByName = norm(cleanPersonName(task.assignedBy));
  if (myNameLower && assignedByName && assignedByName === norm(myNameLower)) {
    return true;
  }
  return false;
};

export const flattenUniqueTasks = (tasks = []) => {
  const map = new Map();
  const visit = (items, parentId = null) => {
    (Array.isArray(items) ? items : []).forEach(task => {
      if (!task || task.id == null) return;
      const key = String(task.id);
      const normalized = parentId != null && !(task.parentTaskId || task.parentId)
        ? { ...task, parentTaskId: parentId }
        : task;
      if (!map.has(key)) {
        map.set(key, normalized);
      }
      if (Array.isArray(task.subtasks) && task.subtasks.length > 0) {
        visit(task.subtasks, task.id);
      }
    });
  };
  visit(tasks);
  return [...map.values()];
};

export const hydrateMissingSubtasks = async (tasks = [], headers = getAuthHeaders()) => {
  const list = Array.isArray(tasks) ? tasks : [];
  const needsHydration = list.filter(
    t =>
      t &&
      t.id != null &&
      !(t.parentTaskId || t.parentId) &&
      (!Array.isArray(t.subtasks) || (Number(t.subtaskCount) > 0 && t.subtasks.length === 0))
  );
  if (needsHydration.length === 0) return list;

  const detailById = new Map();
  await Promise.allSettled(
    needsHydration.slice(0, 25).map(async t => {
      const res = await fetch(API_ENDPOINTS.GET_TASK_BY_ID(t.id), { headers }).catch(() => null);
      if (!res || !res.ok) return;
      const json = await res.json().catch(() => null);
      const detail = unwrapResponse(json);
      if (detail && typeof detail === 'object' && Array.isArray(detail.subtasks)) {
        detailById.set(String(t.id), detail.subtasks);
      }
    })
  );

  if (detailById.size === 0) return list;
  return list.map(t => {
    const subs = t?.id != null ? detailById.get(String(t.id)) : null;
    return subs ? { ...t, subtasks: subs } : t;
  });
};

export const scopeTasksForCurrentUser = (
  tasks = [],
  user,
  scopedEmployees = [],
  departments = [],
  options = {}
) => {
  const raw = Array.isArray(tasks) ? tasks.filter(t => t && typeof t === 'object' && t.id != null) : [];
  const currentUser = user || getStoredUser();
  const userRole = getNormalizedRole(currentUser);
  if (userRole === 'Admin') return raw;

  const { myIds, myName } =
    getMyOrgScope(scopedEmployees, currentUser);

  if (userRole === 'Employee') {
    const out = [];
    const seen = new Set();
    raw.forEach(t => {
      if (!t || t.id == null) return;
      const assignedDirectly = isTaskAssignedToIds(t, myIds, myName);
      const mySubs = Array.isArray(t.subtasks)
        ? t.subtasks.filter(st => st && isTaskAssignedToIds(st, myIds, myName))
        : [];
      if (assignedDirectly) {
        if (!seen.has(String(t.id))) {
          seen.add(String(t.id));
          out.push(Array.isArray(t.subtasks) ? { ...t, subtasks: mySubs } : t);
        }
      } else if (mySubs.length > 0) {
        mySubs.forEach(st => {
          if (st.id != null && !seen.has(String(st.id))) {
            seen.add(String(st.id));
            out.push({ ...st, parentTaskId: st.parentTaskId ?? st.parentId ?? t.id });
          }
        });
      }
    });
    return out;
  }

  const teamIds = new Set();
  (Array.isArray(scopedEmployees) ? scopedEmployees : []).forEach(e => {
    if (!e) return;
    [e.id, e.employeeId, e.userId].forEach(id => {
      if (id != null && String(id).trim() !== '') teamIds.add(String(id));
    });
  });

  const isAuthorizedTask = (t) => {
    if (!t) return false;
    if (isTaskCreatedByIds(t, myIds, myName)) return true;
    if (isTaskAssignedToIds(t, myIds, myName)) return true;

    const assignedToId =
      t.assignedToId ?? t.assigneeId ?? (typeof t.assignedTo === 'object' ? t.assignedTo?.id : null);

    if (assignedToId != null && teamIds.has(String(assignedToId))) return true;

    return false;
  };

  return raw
    .filter(t => {
      if (isAuthorizedTask(t)) return true;
      return Array.isArray(t.subtasks) && t.subtasks.some(isAuthorizedTask);
    })
    .map(t => {
      if (!Array.isArray(t.subtasks)) return t;
      return {
        ...t,
        subtasks: t.subtasks.filter(st => isAuthorizedTask(st) || isTaskAssignedToIds(t, myIds, myName) || isTaskCreatedByIds(t, myIds, myName)),
      };
    });
};

export const canManagerCreateSubtask = (task, user) => {
  if (!task) return false;
  const currentUser = user || getStoredUser();
  if (getNormalizedRole(currentUser) !== 'Manager') return false;
  if (task.parentTaskId || task.parentId) return false;
  if (task.status === 'COMPLETED' || task.status === 'REJECTED') return false;

  const { myIds, myName } = getMyOrgScope([], currentUser);
  return isTaskAssignedToIds(task, myIds, myName) || isTaskCreatedByIds(task, myIds, myName);
};

export const canUserEditTask = (task, user, scopedEmployees = []) => {
  if (!task) return false;
  const currentUser = user || getStoredUser();
  const role = getNormalizedRole(currentUser);
  if (role === 'Employee') return false;
  if (role === 'Admin') return !(task.parentTaskId || task.parentId);
  if (role === 'Hr') return true;

  if (role === 'Manager') {
    const { myIds, myName } = getMyOrgScope(scopedEmployees, currentUser);
    if (isTaskCreatedByIds(task, myIds, myName)) return true;
    const isSubtask = Boolean(task.parentTaskId || task.parentId);
    if (isSubtask) {
      const teamIds = new Set(
        (scopedEmployees || [])
          .flatMap(e => [e.id, e.employeeId, e.userId])
          .filter(v => v != null)
          .map(String)
      );
      const assignedToId = task.assignedToId ?? task.assigneeId ?? task.assignedTo?.id;
      if (assignedToId != null && teamIds.has(String(assignedToId))) return true;
    }
    return false;
  }

  return false;
};
