import { STORAGE_KEYS } from '../config/api.config';

export const normStr = (v) => String(v || '').trim().toLowerCase();

export const normalizeRoleName = (raw) => {
  try {
    let s = String(raw || '').trim();
    if (s.toUpperCase().startsWith('ROLE_')) s = s.substring(5);
    const up = s.toUpperCase().replace(/[\s_-]+/g, '');
    if (
      up === 'HR' ||
      up === 'HUMANRESOURCE' ||
      up === 'HUMANRESOURCES' ||
      up === 'HROFFICER' ||
      up === 'HRMANAGER'
    ) {
      return 'HR';
    }
    if (up === 'ADMIN' || up === 'ADMINISTRATOR' || up === 'SUPERADMIN') {
      return 'ADMIN';
    }
    if (up === 'MANAGER') {
      return 'MANAGER';
    }
  } catch {
    // fallback to EMPLOYEE
  }
  return 'EMPLOYEE';
};

export const getCleanRole = (user) => {
  try {
    const uData = JSON.parse(localStorage.getItem(STORAGE_KEYS.USER_DATA) || '{}');
    const raw =
      localStorage.getItem(STORAGE_KEYS.ROLE) ||
      localStorage.getItem('roleName') ||
      localStorage.getItem('role') ||
      user?.role ||
      user?.roleName ||
      uData?.role ||
      uData?.roleName ||
      '';
    return normalizeRoleName(raw);
  } catch {
    return 'EMPLOYEE';
  }
};

export const resolveUserContext = (user, employeeProfile, employeesList = []) => {
  let uData = {};
  try {
    uData = JSON.parse(localStorage.getItem(STORAGE_KEYS.USER_DATA) || '{}');
  } catch {
    uData = {};
  }

  const rawEmpId =
    localStorage.getItem(STORAGE_KEYS.EMPLOYEE_ID) ??
    user?.employeeId ??
    user?.id ??
    uData?.employeeId ??
    uData?.id ??
    employeeProfile?.id ??
    null;

  const employeeId =
    rawEmpId !== null && rawEmpId !== undefined && String(rawEmpId).trim() !== ''
      ? String(rawEmpId).trim()
      : '';

  const username = normStr(
    localStorage.getItem(STORAGE_KEYS.USERNAME) ||
      user?.email ||
      user?.username ||
      uData?.username ||
      uData?.email ||
      employeeProfile?.email ||
      ''
  );

  const matchedEmp = Array.isArray(employeesList)
    ? employeesList.find((e) => {
        if (!e) return false;
        const eId = e.id ?? e.employeeId;
        if (employeeId && eId != null && String(eId) === employeeId) return true;
        const eEmail = normStr(e.email || e.username);
        if (username && eEmail && eEmail === username) return true;
        return false;
      })
    : null;

  const role = getCleanRole(user);

  const branchId =
    employeeProfile?.branchId ??
    matchedEmp?.branchId ??
    matchedEmp?.branch?.id ??
    user?.branchId ??
    uData?.branchId ??
    null;

  const branchName =
    employeeProfile?.branchName ??
    (typeof employeeProfile?.branch === 'string'
      ? employeeProfile.branch
      : employeeProfile?.branch?.name) ??
    matchedEmp?.branchName ??
    (typeof matchedEmp?.branch === 'string'
      ? matchedEmp.branch
      : matchedEmp?.branch?.name) ??
    user?.branchName ??
    uData?.branchName ??
    '';

  const departmentId =
    employeeProfile?.departmentId ??
    matchedEmp?.departmentId ??
    matchedEmp?.department?.id ??
    user?.departmentId ??
    uData?.departmentId ??
    null;

  const departmentName =
    employeeProfile?.departmentName ??
    (typeof employeeProfile?.department === 'string'
      ? employeeProfile.department
      : employeeProfile?.department?.name) ??
    matchedEmp?.departmentName ??
    (typeof matchedEmp?.department === 'string'
      ? matchedEmp.department
      : matchedEmp?.department?.name) ??
    user?.departmentName ??
    uData?.departmentName ??
    '';

  return {
    role,
    employeeId,
    username,
    email: normStr(employeeProfile?.email || matchedEmp?.email || username),
    name:
      employeeProfile?.fullName ||
      employeeProfile?.name ||
      matchedEmp?.displayName ||
      matchedEmp?.name ||
      user?.name ||
      uData?.name ||
      '',
    branchId,
    branchName,
    departmentId,
    departmentName,
  };
};

export const isRecordOwnedByUser = (item, userCtx) => {
  if (!item || !userCtx) return false;

  const itemEmpId = item.employeeId ?? item.employee?.id ?? null;
  if (
    itemEmpId !== null &&
    itemEmpId !== undefined &&
    String(itemEmpId).trim() !== '' &&
    userCtx.employeeId
  ) {
    return String(itemEmpId).trim() === String(userCtx.employeeId).trim();
  }

  const sub = normStr(item.submittedBy || item.employee?.email || item.email);
  if (sub && (userCtx.username || userCtx.email)) {
    return sub === userCtx.username || sub === userCtx.email;
  }

  return false;
};

export const findEmployeeMetaForRecord = (item, employeesMap = {}) => {
  if (!item) return null;
  const empIdKey =
    item.employeeId != null && String(item.employeeId).trim() !== ''
      ? `id:${String(item.employeeId).trim()}`
      : '';
  const emailKey = normStr(item.submittedBy || item.employee?.email);
  const codeKey = normStr(item.employeeCode);
  const nameKey = normStr(item.submittedByName);

  return (
    (empIdKey && employeesMap[empIdKey]) ||
    (emailKey && employeesMap[emailKey]) ||
    (codeKey && employeesMap[codeKey]) ||
    (nameKey && employeesMap[nameKey]) ||
    null
  );
};

export const isEmployeeUnderHr = (item, hrCtx, employeesMap = {}) => {
  if (!item || !hrCtx || hrCtx.role !== 'HR') return false;
  if (isRecordOwnedByUser(item, hrCtx)) return false;

  const empMeta = findEmployeeMetaForRecord(item, employeesMap);

  const targetHrId =
    item.hrId ??
    item.reportingHrId ??
    empMeta?.hrId ??
    empMeta?.reportingHrId ??
    empMeta?.assignedHrId ??
    null;
  if (targetHrId != null && hrCtx.employeeId) {
    return String(targetHrId) === String(hrCtx.employeeId);
  }

  const targetMgrId =
    item.managerId ??
    empMeta?.managerId ??
    empMeta?.reportingManagerId ??
    empMeta?.reportingToId ??
    null;
  if (targetMgrId != null && hrCtx.employeeId && String(targetMgrId) === String(hrCtx.employeeId)) {
    return true;
  }

  const rawTargetRole =
    item.roleName ||
    item.role ||
    empMeta?.roleName ||
    empMeta?.role ||
    '';
  if (rawTargetRole) {
    const normalizedTargetRole = normalizeRoleName(rawTargetRole);
    if (normalizedTargetRole === 'ADMIN' || normalizedTargetRole === 'HR') {
      return false;
    }
  }

  const hrBranchId = hrCtx.branchId;
  const hrBranchName = normStr(hrCtx.branchName);
  const targetBranchId =
    item.branchId ??
    empMeta?.branchId ??
    empMeta?.branch?.id ??
    null;
  const targetBranchName = normStr(
    item.branch ??
      item.branchName ??
      empMeta?.branchName ??
      (typeof empMeta?.branch === 'string' ? empMeta.branch : empMeta?.branch?.name)
  );

  if (hrBranchId != null && targetBranchId != null) {
    return String(hrBranchId) === String(targetBranchId);
  }
  if (hrBranchName && targetBranchName) {
    return hrBranchName === targetBranchName;
  }

  const hrDeptId = hrCtx.departmentId;
  const hrDeptName = normStr(hrCtx.departmentName);
  const targetDeptId =
    item.departmentId ??
    empMeta?.departmentId ??
    empMeta?.department?.id ??
    null;
  const targetDeptName = normStr(
    item.department ??
      item.departmentName ??
      empMeta?.departmentName ??
      (typeof empMeta?.department === 'string' ? empMeta.department : empMeta?.department?.name)
  );

  if (hrDeptId != null && targetDeptId != null) {
    return String(hrDeptId) === String(targetDeptId);
  }
  if (hrDeptName && targetDeptName) {
    return hrDeptName === targetDeptName;
  }

  return false;
};

export const scopeStoredRecordsForRole = (records, userCtx, employeesMap = {}) => {
  const list = Array.isArray(records) ? records : [];
  if (!userCtx) return [];
  if (userCtx.role === 'ADMIN') return list;
  if (userCtx.role === 'HR') {
    return list.filter((item) => isEmployeeUnderHr(item, userCtx, employeesMap));
  }
  return list.filter((item) => isRecordOwnedByUser(item, userCtx));
};
