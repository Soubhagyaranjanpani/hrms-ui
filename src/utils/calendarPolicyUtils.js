/**
 * Unified Calendar, Attendance Policy, Roster, Holiday & Leave Availability Engine.
 * Reads directly from backend APIs (active policy, holidays, leaves, shifts, attendance)
 * and employee roster schedules without hardcoding Saturday/Sunday as weekly offs.
 */

export const normalizeYMD = (value) => {
  if (!value) return '';
  if (Array.isArray(value) && value.length >= 3) {
    return `${value[0]}-${String(value[1]).padStart(2, '0')}-${String(value[2]).padStart(2, '0')}`;
  }
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '';
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
  }
  if (typeof value === 'number') {
    const dt = new Date(value);
    if (Number.isNaN(dt.getTime())) return '';
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  }
  const str = String(value).trim();
  if (!str) return '';
  if (str.includes('T')) return str.split('T')[0];
  if (str.includes(' ')) return str.split(' ')[0];
  if (/^\d{2}[-/]\d{2}[-/]\d{4}$/.test(str)) {
    const parts = str.split(/[-/]/);
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  return str.slice(0, 10);
};

export const getTodayYMD = () => normalizeYMD(new Date());

export const parseLocalYMD = (dateStr) => {
  const clean = normalizeYMD(dateStr);
  if (!clean) return new Date();
  const [y, m, d] = clean.split('-').map(Number);
  if (!y || !m || !d) return new Date(dateStr);
  return new Date(y, m - 1, d);
};

export const enumerateDates = (startStr, endStr, maxDays = 62) => {
  const s = normalizeYMD(startStr);
  const e = normalizeYMD(endStr || startStr);
  if (!s || !e || e < s) return [];
  const cur = parseLocalYMD(s);
  const end = parseLocalYMD(e);
  const out = [];
  while (cur <= end && out.length < maxDays) {
    out.push(normalizeYMD(cur));
    cur.setDate(cur.getDate() + 1);
  }
  return out;
};

const DAY_TOKEN_MAP = {
  SUN: 0, SUNDAY: 0, '0': 0,
  MON: 1, MONDAY: 1, '1': 1,
  TUE: 2, TUES: 2, TUESDAY: 2, '2': 2,
  WED: 3, WEDNESDAY: 3, '3': 3,
  THU: 4, THUR: 4, THURSDAY: 4, '4': 4,
  FRI: 5, FRIDAY: 5, '5': 5,
  SAT: 6, SATURDAY: 6, '6': 6,
};

export const getDayOfWeekFromYMD = (dateStr) => parseLocalYMD(dateStr).getDay();

/**
 * Evaluates a policy's weeklyOffPolicy string (without hardcoding Sat/Sun)
 * for a given YYYY-MM-DD date string.
 */
export const isPolicyWeeklyOffDate = (dateStr, weeklyOffPolicy) => {
  const clean = normalizeYMD(dateStr);
  if (!clean) return false;
  const d = parseLocalYMD(clean);
  const dow = d.getDay(); // 0=Sun..6=Sat
  const rule = String(weeklyOffPolicy || 'SAT_SUN').trim().toUpperCase();

  if (rule === 'SUN_WORKING' || rule === 'NONE' || rule === 'ALL_WORKING' || rule === 'ROTATIONAL') {
    return false;
  }
  if (rule === 'SAT_SUN' || rule === 'WEEKENDS') {
    return dow === 0 || dow === 6;
  }
  if (rule === 'SUN_ONLY' || rule === 'SUNDAY' || rule === 'SUN_OFF') {
    return dow === 0;
  }
  if (rule === 'SAT_ONLY' || rule === 'SATURDAY' || rule === 'SAT_OFF') {
    return dow === 6;
  }
  if (rule === 'MON_OFF') return dow === 1;
  if (rule === 'TUE_OFF') return dow === 2;
  if (rule === 'WED_OFF') return dow === 3;
  if (rule === 'THU_OFF') return dow === 4;
  if (rule === 'FRI_OFF') return dow === 5;
  if (rule === 'MON_TUE') return dow === 1 || dow === 2;
  if (rule === 'FRI_SAT') return dow === 5 || dow === 6;
  if (rule === 'ALT_SAT' || rule === 'SECOND_FOURTH_SAT') {
    if (dow === 0) return true;
    if (dow === 6) {
      const nthSat = Math.ceil(d.getDate() / 7);
      return nthSat === 2 || nthSat === 4;
    }
    return false;
  }

  // Comma- or underscore-separated custom days (e.g. "MON,WED" or "MON_OFF")
  const tokens = rule
    .replace(/_OFF$/i, '')
    .split(/[,\s_|/]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  if (tokens.length > 0 && tokens.every((t) => DAY_TOKEN_MAP[t] !== undefined)) {
    return tokens.some((t) => DAY_TOKEN_MAP[t] === dow);
  }

  return dow === 0 || dow === 6;
};

export const formatWeeklyOffPolicyLabel = (weeklyOffPolicy) => {
  const rule = String(weeklyOffPolicy || 'SAT_SUN').trim().toUpperCase();
  const labels = {
    SAT_SUN: 'Saturday & Sunday',
    SUN_ONLY: 'Sunday Only',
    SAT_ONLY: 'Saturday Only',
    MON_OFF: 'Monday Off',
    TUE_OFF: 'Tuesday Off',
    WED_OFF: 'Wednesday Off',
    THU_OFF: 'Thursday Off',
    FRI_OFF: 'Friday Off',
    FRI_SAT: 'Friday & Saturday',
    MON_TUE: 'Monday & Tuesday',
    ALT_SAT: 'Sundays + 2nd & 4th Saturdays',
    SUN_WORKING: 'Rotational / All 7 Days Active',
    ROTATIONAL: 'Rotational Weekly Off',
    NONE: 'No Fixed Weekly Off',
    ALL_WORKING: 'All 7 Days Working',
  };
  return labels[rule] || rule;
};

/**
 * Resolves whether a specific date is a Weekly Off for an employee.
 * Precedence:
 * 1. Explicit employee roster entry for that date ('WO'/'OFF' -> true, working shift code -> false)
 * 2. Employee-level rotational/custom weekly off day if provided on employee/policy
 * 3. Active attendance policy weeklyOffPolicy (or shift system settings fallback)
 */
export const isDateWeeklyOffForEmployee = ({
  dateStr,
  employeeId = null,
  employee = null,
  activePolicy = null,
  rosterMap = null,
  shiftSystemSettings = null,
  employeeIndex = 0,
}) => {
  const clean = normalizeYMD(dateStr);
  if (!clean) return false;

  const empId = employeeId ?? employee?.id ?? employee?.employeeId ?? null;

  // 1. Explicit employee roster assignment takes highest precedence
  if (empId != null && rosterMap && typeof rosterMap === 'object') {
    const entry = rosterMap[`${empId}_${clean}`] ?? rosterMap?.[String(empId)]?.[clean];
    if (entry) {
      const code = String(entry).trim().toUpperCase();
      if (code === 'WO' || code === 'OFF' || code === 'WEEKLY_OFF') return true;
      if (code !== 'HL' && code !== 'LV') return false;
    }
  }

  // 2. Employee-specific fixed/rotational weekly off property if present
  const empOffDay = employee?.weeklyOffDay ?? employee?.rotationalOffDay;
  if (empOffDay != null && empOffDay !== '') {
    const dow = getDayOfWeekFromYMD(clean);
    const mapped = DAY_TOKEN_MAP[String(empOffDay).trim().toUpperCase()];
    if (mapped !== undefined) return dow === mapped;
  }

  // 3. Policy rule
  const policyRule =
    activePolicy?.weeklyOffPolicy ??
    shiftSystemSettings?.weeklyOffPolicy ??
    'SAT_SUN';
  const upperRule = String(policyRule || 'SAT_SUN').trim().toUpperCase();

  // Support deterministic rotational weekly off when policy is ROTATIONAL
  if (upperRule === 'ROTATIONAL' && empId != null) {
    const d = parseLocalYMD(clean);
    const anchor = new Date(d.getFullYear(), 0, 1);
    const diffDays = Math.floor((d.getTime() - anchor.getTime()) / 86400000);
    const weekNumber = Math.max(0, Math.floor(diffDays / 7));
    const empSeed = Number(empId) || employeeIndex || 0;
    const rotatingOffDow = (empSeed + weekNumber) % 7;
    return d.getDay() === rotatingOffDow;
  }

  return isPolicyWeeklyOffDate(clean, upperRule);
};

export const resolveEmployeeBranchId = (emp) => {
  if (!emp || typeof emp !== 'object') return null;
  return (
    emp.branchId ??
    emp.branch?.id ??
    emp.department?.branchId ??
    emp.department?.branch?.id ??
    null
  );
};

export const findMatchingHolidayForEmployee = (dateOrParams, holidaysArg = [], employeeArg = null) => {
  const isObj =
    dateOrParams &&
    typeof dateOrParams === 'object' &&
    !(dateOrParams instanceof Date) &&
    !Array.isArray(dateOrParams) &&
    dateOrParams.dateStr !== undefined;
  const dateStr = isObj ? dateOrParams.dateStr : dateOrParams;
  const holidays = isObj ? (dateOrParams.holidays || []) : holidaysArg;
  const employee = isObj ? (dateOrParams.employee ?? null) : employeeArg;

  const clean = normalizeYMD(dateStr);
  if (!clean || !Array.isArray(holidays) || holidays.length === 0) return null;
  const empBranchId = resolveEmployeeBranchId(employee);

  for (const h of holidays) {
    if (!h) continue;
    if (h.isDeleted === true || h.isActive === false) continue;
    const hDate = normalizeYMD(h.date || h.holidayDate || h.startDate);
    if (hDate !== clean) continue;
    const hBranchId = h.branchId ?? h.branch?.id ?? null;
    if (hBranchId == null || (empBranchId != null && String(hBranchId) === String(empBranchId))) {
      return h;
    }
  }
  return null;
};

export const isHalfDayLeaveRecord = (leave) => {
  if (!leave) return false;
  if (leave.isHalfDay === true) return true;
  const days = Number(leave.totalDays);
  const s = normalizeYMD(leave.startDate);
  const e = normalizeYMD(leave.endDate || leave.startDate);
  return !Number.isNaN(days) && days > 0 && days < 1 && Boolean(s) && s === e;
};

export const indexLeavesByDate = (leaves = []) => {
  const approvedMap = new Map();
  const pendingMap = new Map();

  (Array.isArray(leaves) ? leaves : []).forEach((lv) => {
    if (!lv || lv.isDeleted === true) return;
    const st = String(lv.status || '').toUpperCase().trim();
    if (st === 'REJECTED' || st === 'CANCELLED') return;
    const s = normalizeYMD(lv.startDate);
    const e = normalizeYMD(lv.endDate || lv.startDate);
    if (!s || !e) return;

    const targetMap = st === 'APPROVED' ? approvedMap : (st === 'PENDING' || st === 'PENDING_L2' ? pendingMap : null);
    if (!targetMap) return;

    const dates = enumerateDates(s, e, 180);
    dates.forEach((d) => {
      const prev = targetMap.get(d);
      if (!prev || (isHalfDayLeaveRecord(prev) && !isHalfDayLeaveRecord(lv))) {
        targetMap.set(d, lv);
      }
    });
  });

  return { approvedMap, pendingMap };
};

export const CALENDAR_STATUS_META = {
  PRESENT: { key: 'PRESENT', label: 'Present', color: '#15803d', bg: '#dcfce7', border: '#86efac', cssClass: 'calendar-day-present' },
  ON_DUTY: { key: 'ON_DUTY', label: 'On Duty', color: '#0f766e', bg: '#ccfbf1', border: '#5eead4', cssClass: 'calendar-day-present' },
  ABSENT: { key: 'ABSENT', label: 'Absent', color: '#b91c1c', bg: '#fee2e2', border: '#fca5a5', cssClass: 'calendar-day-absent' },
  APPROVED_LEAVE: { key: 'APPROVED_LEAVE', label: 'Approved Leave', color: '#1d4ed8', bg: '#dbeafe', border: '#93c5fd', cssClass: 'calendar-day-leave' },
  HALF_DAY: { key: 'HALF_DAY', label: 'Half Day', color: '#b45309', bg: '#ffedd5', border: '#fdba74', cssClass: 'calendar-day-halfday' },
  WEEKLY_OFF: { key: 'WEEKLY_OFF', label: 'Weekly Off', color: '#475569', bg: '#e2e8f0', border: '#94a3b8', cssClass: 'calendar-day-weekend' },
  HOLIDAY: { key: 'HOLIDAY', label: 'Holiday', color: '#6d28d9', bg: '#ede9fe', border: '#c4b5fd', cssClass: 'calendar-day-holiday' },
  PENDING_LEAVE: { key: 'PENDING_LEAVE', label: 'Pending Leave', color: '#a16207', bg: '#fef9c3', border: '#fde047', cssClass: 'calendar-day-pending-leave' },
  UPCOMING: { key: 'UPCOMING', label: 'Upcoming Working Day', color: '#475569', bg: '#ffffff', border: '#e2e8f0', cssClass: 'calendar-day-future' },
};

/**
 * Resolves the authoritative calendar status for a single employee on a single date,
 * following backend policy precedence while fixing missing weekly-offs and future-absent bugs.
 */
export const resolveCalendarDayStatus = ({
  dateStr,
  todayStr = getTodayYMD(),
  joiningDate = null,
  attendanceRecord = null,
  dashboardRecord = null,
  approvedLeave = null,
  pendingLeave = null,
  holiday = null,
  isWeeklyOff = false,
  mode = 'attendance', // 'attendance' | 'leave'
}) => {
  const cleanDate = normalizeYMD(dateStr);
  const isFuture = cleanDate > todayStr;
  const isToday = cleanDate === todayStr;
  const cleanJoin = joiningDate ? normalizeYMD(joiningDate) : null;

  const checkIn = attendanceRecord?.checkIn || attendanceRecord?.inTime || attendanceRecord?.punchIn || null;
  const checkOut = attendanceRecord?.checkOut || attendanceRecord?.outTime || attendanceRecord?.punchOut || null;
  const rawAttStatus = String(
    attendanceRecord?.status || attendanceRecord?.attendanceStatus || dashboardRecord?.status || ''
  ).toUpperCase().trim();
  const workingHours = Number(attendanceRecord?.workingHours ?? attendanceRecord?.hours ?? dashboardRecord?.workingHours ?? 0) || 0;
  const isLate = Boolean(attendanceRecord?.isLate || (attendanceRecord?.lateMinutes && Number(attendanceRecord.lateMinutes) > 0));
  const lateMinutes = Number(attendanceRecord?.lateMinutes || 0) || 0;

  const hasPunched = Boolean(checkIn && checkIn !== '--:--') ||
    ['PRESENT', 'HALF_DAY', 'ON_DUTY', 'CHECKED_IN'].includes(rawAttStatus) ||
    Boolean(attendanceRecord?.onSite);

  if (cleanJoin && cleanDate < cleanJoin && !hasPunched) {
    return {
      status: 'UPCOMING',
      label: 'Before Joining Date',
      isBeforeJoining: true,
      isFuture,
      isToday,
      isWeeklyOff: false,
      isHoliday: false,
      checkIn,
      checkOut,
      workingHours,
      isLate: false,
      lateMinutes: 0,
    };
  }

  // Preserve actual attendance punched on holidays or weekly offs
  if (hasPunched && (holiday || isWeeklyOff)) {
    const workedStatus =
      rawAttStatus === 'HALF_DAY'
        ? 'HALF_DAY'
        : (!checkOut && isToday ? 'ON_DUTY' : 'PRESENT');
    return {
      status: workedStatus,
      label: `${CALENDAR_STATUS_META[workedStatus].label}${holiday ? ` (On Holiday: ${holiday.name})` : ' (On Weekly Off)'}`,
      isFuture,
      isToday,
      isWeeklyOff,
      isHoliday: Boolean(holiday),
      holidayName: holiday?.name || null,
      workedOnOffDay: true,
      checkIn,
      checkOut,
      workingHours,
      isLate,
      lateMinutes,
    };
  }

  // Full-day approved leave
  if (approvedLeave && !isHalfDayLeaveRecord(approvedLeave)) {
    return {
      status: 'APPROVED_LEAVE',
      label: approvedLeave.leaveType ? `Approved Leave (${approvedLeave.leaveType})` : 'Approved Leave',
      leaveType: approvedLeave.leaveType || null,
      isFuture,
      isToday,
      isWeeklyOff,
      isHoliday: Boolean(holiday),
      holidayName: holiday?.name || null,
      checkIn,
      checkOut,
      workingHours,
      isLate: false,
      lateMinutes: 0,
    };
  }

  // Official Holiday
  if (holiday || rawAttStatus === 'HOLIDAY') {
    const hName = holiday?.name || attendanceRecord?.holidayName || 'Holiday';
    return {
      status: 'HOLIDAY',
      label: `Holiday (${hName})`,
      holidayName: hName,
      isFuture,
      isToday,
      isWeeklyOff,
      isHoliday: true,
      checkIn,
      checkOut,
      workingHours,
      isLate: false,
      lateMinutes: 0,
    };
  }

  // Weekly Off (from policy or roster)
  if (isWeeklyOff || rawAttStatus === 'WEEKEND' || rawAttStatus === 'WEEKLY_OFF') {
    return {
      status: 'WEEKLY_OFF',
      label: 'Weekly Off',
      isFuture,
      isToday,
      isWeeklyOff: true,
      isHoliday: false,
      checkIn,
      checkOut,
      workingHours,
      isLate: false,
      lateMinutes: 0,
    };
  }

  // Half-day approved leave
  if (approvedLeave && isHalfDayLeaveRecord(approvedLeave)) {
    if (hasPunched) {
      return {
        status: 'HALF_DAY',
        label: `Half Day (${approvedLeave.leaveType || 'Leave'})`,
        leaveType: approvedLeave.leaveType || null,
        isFuture,
        isToday,
        isWeeklyOff: false,
        isHoliday: false,
        checkIn,
        checkOut,
        workingHours,
        isLate,
        lateMinutes,
      };
    }
    return {
      status: 'APPROVED_LEAVE',
      label: `Half-Day Leave (${approvedLeave.leaveType || 'Approved'})`,
      leaveType: approvedLeave.leaveType || null,
      isFuture,
      isToday,
      isWeeklyOff: false,
      isHoliday: false,
      checkIn,
      checkOut,
      workingHours,
      isLate: false,
      lateMinutes: 0,
    };
  }

  // Pending leave (shown distinctly on Leave calendar; never treated as approved leave in attendance)
  if (mode === 'leave' && pendingLeave) {
    return {
      status: 'PENDING_LEAVE',
      label: `Pending Leave (${pendingLeave.leaveType || 'Awaiting Approval'})`,
      leaveType: pendingLeave.leaveType || null,
      isFuture,
      isToday,
      isWeeklyOff: false,
      isHoliday: false,
      checkIn,
      checkOut,
      workingHours,
      isLate: false,
      lateMinutes: 0,
    };
  }

  // Actual attendance
  if (hasPunched) {
    const status = rawAttStatus === 'HALF_DAY' ? 'HALF_DAY' : (!checkOut && isToday ? 'ON_DUTY' : 'PRESENT');
    return {
      status,
      label: CALENDAR_STATUS_META[status].label,
      isFuture,
      isToday,
      isWeeklyOff: false,
      isHoliday: false,
      checkIn,
      checkOut,
      workingHours,
      isLate,
      lateMinutes,
    };
  }

  // Future or Today not yet marked -> Upcoming Working Day (NEVER Absent)
  if (isFuture || isToday || rawAttStatus === 'PENDING' || rawAttStatus === 'NOT_MARKED') {
    return {
      status: 'UPCOMING',
      label: isToday ? 'Working Day (Not Checked In)' : 'Upcoming Working Day',
      isFuture,
      isToday,
      isWeeklyOff: false,
      isHoliday: false,
      checkIn,
      checkOut,
      workingHours,
      isLate: false,
      lateMinutes: 0,
    };
  }

  // Backend LEAVE status from dashboard (when approvedLeave object wasn't separately passed)
  if (rawAttStatus === 'LEAVE') {
    return {
      status: 'APPROVED_LEAVE',
      label: dashboardRecord?.leaveType ? `Approved Leave (${dashboardRecord.leaveType})` : 'Approved Leave',
      leaveType: dashboardRecord?.leaveType || null,
      isFuture: false,
      isToday: false,
      isWeeklyOff: false,
      isHoliday: false,
      checkIn,
      checkOut,
      workingHours,
      isLate: false,
      lateMinutes: 0,
    };
  }

  // Past working day explicitly marked absent or unmarked in past
  if (rawAttStatus === 'ABSENT') {
    return {
      status: 'ABSENT',
      label: 'Absent',
      isFuture: false,
      isToday: false,
      isWeeklyOff: false,
      isHoliday: false,
      checkIn,
      checkOut,
      workingHours,
      isLate: false,
      lateMinutes: 0,
    };
  }

  return {
    status: 'UPCOMING',
    label: 'Working Day',
    isFuture,
    isToday,
    isWeeklyOff: false,
    isHoliday: false,
    checkIn,
    checkOut,
    workingHours,
    isLate: false,
    lateMinutes: 0,
  };
};

/**
 * Checks employee schedule conflicts across a date range for Task Assignment:
 * returns weekly offs and holidays in the range (approved leaves come from /api/leaves/availability).
 */
export const inspectEmployeeScheduleOverlaps = ({
  employee,
  startDate,
  endDate,
  activePolicy = null,
  holidays = [],
  rosterMap = null,
  shiftSystemSettings = null,
}) => {
  const dates = enumerateDates(startDate || endDate, endDate || startDate, 62);
  const weeklyOffDates = [];
  const holidayDates = [];

  dates.forEach((dateStr) => {
    const hol = findMatchingHolidayForEmployee(dateStr, holidays, employee);
    if (hol) {
      holidayDates.push({ date: dateStr, name: hol.name || 'Holiday' });
      return;
    }
    const isOff = isDateWeeklyOffForEmployee({
      dateStr,
      employee,
      activePolicy,
      rosterMap,
      shiftSystemSettings,
    });
    if (isOff) {
      weeklyOffDates.push(dateStr);
    }
  });

  return {
    weeklyOffDates,
    holidayDates,
    hasNonWorkingOverlap: weeklyOffDates.length > 0 || holidayDates.length > 0,
  };
};

/**
 * Calculates a suggested extended deadline when task dates overlap company holidays and/or weekly offs (weekends).
 * Advances by the total number of overlapping non-working days (holidays + weekly offs),
 * and skips any subsequent consecutive holiday or weekly off so the suggested deadline falls on a working day.
 */
export const calculateHolidayExtendedDeadline = ({
  deadline,
  holidayDates = [],
  weeklyOffDates = [],
  employee = null,
  holidays = [],
  activePolicy = null,
  rosterMap = null,
  shiftSystemSettings = null,
}) => {
  const holidayCount = Array.isArray(holidayDates) ? holidayDates.length : 0;
  const weeklyOffCount = Array.isArray(weeklyOffDates) ? weeklyOffDates.length : 0;
  const totalNonWorking = holidayCount + weeklyOffCount;
  if (!deadline || totalNonWorking <= 0) {
    return {
      suggestedDeadline: deadline || '',
      extensionDays: 0,
      holidayCount: 0,
      weeklyOffCount: 0,
    };
  }

  const parts = String(deadline).slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return {
      suggestedDeadline: deadline,
      extensionDays: 0,
      holidayCount,
      weeklyOffCount,
    };
  }

  const formatYmd = (dt) => {
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  const isNonWorking = (ymd) => {
    if (findMatchingHolidayForEmployee(ymd, holidays, employee)) return true;
    return isDateWeeklyOffForEmployee({
      dateStr: ymd,
      employee,
      activePolicy,
      rosterMap,
      shiftSystemSettings,
    });
  };

  const cursor = new Date(parts[0], parts[1] - 1, parts[2]);
  let remainingWorkingDays = totalNonWorking;
  let addedDays = 0;

  while (addedDays < 90 && (remainingWorkingDays > 0 || isNonWorking(formatYmd(cursor)))) {
    cursor.setDate(cursor.getDate() + 1);
    addedDays += 1;
    if (!isNonWorking(formatYmd(cursor)) && remainingWorkingDays > 0) {
      remainingWorkingDays -= 1;
    }
  }

  return {
    suggestedDeadline: formatYmd(cursor),
    extensionDays: addedDays,
    holidayCount,
    weeklyOffCount,
  };
};
