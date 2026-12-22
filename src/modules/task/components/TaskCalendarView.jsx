import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { FaChevronLeft, FaChevronRight } from 'react-icons/fa';
import { taskApi } from '../api/taskApi';
import { getRoleCapabilities, toDateInputVal } from '../utils/taskUiHelpers';
import { getStoredUser } from '../../../Task/taskScope';
import { normalizeRole } from '../../../Task/taskAccess';

const pad2 = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

const LEGEND = [
  { label: 'Active Task', bg: '#DBEAFE', color: '#1D4ED8' },
  { label: 'Completed', bg: '#DCFCE7', color: '#166534' },
  { label: 'Overdue', bg: '#FEE2E2', color: '#991B1B' },
  { label: 'Deadline Extended', bg: '#FFEDD5', color: '#C2410C' },
  { label: 'Approved Leave', bg: '#F3E8FF', color: '#6B21A8' },
  { label: 'Holiday / Weekly Off', bg: '#F1F5F9', color: '#475569' },
];

export default function TaskCalendarView({
  departments = [],
  employees = [],
  onOpenDrawer,
}) {
  const { isAdmin, isHr, isEmployee } = getRoleCapabilities(getStoredUser());
  const [viewType, setViewType] = useState('month'); // 'month' | 'week'
  const [cursor, setCursor] = useState(() => new Date());
  const [employeeId, setEmployeeId] = useState('ALL');
  const [managerId, setManagerId] = useState('ALL');
  const [departmentId, setDepartmentId] = useState('ALL');
  const [data, setData] = useState({ tasks: [], approvedLeaves: [], holidays: [], weeklyOffDates: [] });
  const [loading, setLoading] = useState(false);
  const [calError, setCalError] = useState('');

  const managers = useMemo(
    () => (employees || []).filter((e) => normalizeRole(e.roleName || e.role) === 'Manager'),
    [employees]
  );

  const visibleEmployeeOptions = useMemo(() => {
    return (employees || []).filter((e) => {
      if (departmentId !== 'ALL' && String(e.departmentId ?? '') !== String(departmentId)) return false;
      if (managerId !== 'ALL') {
        const mgr = e.managerId ?? e.reportingManagerId ?? '';
        if (String(mgr) !== String(managerId) && String(e.id) !== String(managerId)) return false;
      }
      return true;
    });
  }, [employees, departmentId, managerId]);

  const range = useMemo(() => {
    const d = new Date(cursor);
    if (viewType === 'week') {
      const day = d.getDay();
      const start = new Date(d);
      start.setDate(d.getDate() - day);
      const end = new Date(start);
      end.setDate(start.getDate() + 6);
      return { from: ymd(start), to: ymd(end), start, end };
    }
    const start = new Date(d.getFullYear(), d.getMonth(), 1);
    const end = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    return { from: ymd(start), to: ymd(end), start, end };
  }, [cursor, viewType]);

  const loadCalendar = useCallback(async () => {
    setLoading(true);
    setCalError('');
    try {
      const res = await taskApi.getCalendar({
        from: range.from,
        to: range.to,
        employeeId: employeeId !== 'ALL' ? employeeId : undefined,
        departmentId: departmentId !== 'ALL' ? departmentId : undefined,
      });
      setData({
        tasks: res?.tasks || [],
        approvedLeaves: res?.approvedLeaves || [],
        holidays: res?.holidays || [],
        weeklyOffDates: res?.weeklyOffDates || [],
      });
    } catch (err) {
      setCalError(err.message || 'Unable to load task calendar');
      setData({ tasks: [], approvedLeaves: [], holidays: [], weeklyOffDates: [] });
    } finally {
      setLoading(false);
    }
  }, [range.from, range.to, employeeId, departmentId]);

  useEffect(() => {
    loadCalendar();
  }, [loadCalendar]);

  const filteredTasks = useMemo(() => {
    if (managerId === 'ALL') return data.tasks;
    const teamIds = new Set(visibleEmployeeOptions.map((e) => String(e.id)));
    return data.tasks.filter(
      (t) =>
        String(t.assignedById ?? '') === String(managerId) ||
        String(t.assignedToId ?? '') === String(managerId) ||
        teamIds.has(String(t.assignedToId ?? ''))
    );
  }, [data.tasks, managerId, visibleEmployeeOptions]);

  const cells = useMemo(() => {
    if (viewType === 'week') {
      return Array.from({ length: 7 }, (_, i) => {
        const dt = new Date(range.start);
        dt.setDate(range.start.getDate() + i);
        return { date: dt, key: ymd(dt), inMonth: true };
      });
    }
    const firstDow = range.start.getDay();
    const gridStart = new Date(range.start);
    gridStart.setDate(range.start.getDate() - firstDow);
    const total = Math.ceil((firstDow + range.end.getDate()) / 7) * 7;
    return Array.from({ length: total }, (_, i) => {
      const dt = new Date(gridStart);
      dt.setDate(gridStart.getDate() + i);
      return { date: dt, key: ymd(dt), inMonth: dt.getMonth() === cursor.getMonth() };
    });
  }, [viewType, range, cursor]);

  const navigateStep = (dir) => {
    const next = new Date(cursor);
    if (viewType === 'week') next.setDate(cursor.getDate() + dir * 7);
    else next.setMonth(cursor.getMonth() + dir);
    setCursor(next);
  };

  const todayKey = ymd(new Date());
  const weeklyOffSet = useMemo(() => new Set(data.weeklyOffDates || []), [data.weeklyOffDates]);

  const getTaskChipStyle = (t) => {
    if (t.status === 'COMPLETED') {
      return { background: '#DCFCE7', color: '#166534' }; // Green
    }
    if (t.overdue) {
      return { background: '#FEE2E2', color: '#991B1B' }; // Red
    }
    if (t.deadlineExtended) {
      return { background: '#FFEDD5', color: '#C2410C' }; // Orange
    }
    return { background: '#DBEAFE', color: '#1D4ED8' }; // Blue Active Task
  };

  return (
    <div className="cu-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button type="button" className="cu-icon-btn" onClick={() => navigateStep(-1)} aria-label="Previous">
            <FaChevronLeft size={10} />
          </button>
          <button type="button" className="cu-btn cu-btn-outline cu-btn-sm" onClick={() => setCursor(new Date())}>
            Today
          </button>
          <button type="button" className="cu-icon-btn" onClick={() => navigateStep(1)} aria-label="Next">
            <FaChevronRight size={10} />
          </button>
          <strong style={{ fontSize: 15, marginLeft: 4 }}>
            {cursor.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}
          </strong>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {!isEmployee && (
            <>
              <select
                className="cu-select"
                style={{ height: 30, fontSize: 12 }}
                aria-label="Filter calendar by department"
                value={departmentId}
                onChange={(e) => {
                  setDepartmentId(e.target.value);
                  setEmployeeId('ALL');
                }}
              >
                <option value="ALL">All Departments</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
              {(isAdmin || isHr) && managers.length > 0 && (
                <select
                  className="cu-select"
                  style={{ height: 30, fontSize: 12 }}
                  aria-label="Filter calendar by manager"
                  value={managerId}
                  onChange={(e) => {
                    setManagerId(e.target.value);
                    setEmployeeId('ALL');
                  }}
                >
                  <option value="ALL">All Managers</option>
                  {managers.map((m) => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                </select>
              )}
              <select
                className="cu-select"
                style={{ height: 30, fontSize: 12 }}
                aria-label="Filter calendar by employee"
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
              >
                <option value="ALL">All Employees</option>
                {visibleEmployeeOptions.map((e) => (
                  <option key={e.id} value={e.id}>{e.name}</option>
                ))}
              </select>
            </>
          )}
          <div className="cu-view-switcher">
            <button
              type="button"
              className={`cu-view-btn ${viewType === 'month' ? 'active' : ''}`}
              onClick={() => setViewType('month')}
            >
              Monthly
            </button>
            <button
              type="button"
              className={`cu-view-btn ${viewType === 'week' ? 'active' : ''}`}
              onClick={() => setViewType('week')}
            >
              Weekly
            </button>
          </div>
        </div>
      </div>

      {/* Consistent color legend */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10, fontSize: 11 }}>
        {LEGEND.map((item) => (
          <span
            key={item.label}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '2px 8px',
              borderRadius: 999,
              background: item.bg,
              color: item.color,
              fontWeight: 600,
            }}
          >
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: item.color }} />
            {item.label}
          </span>
        ))}
      </div>

      {loading && <div className="cu-skeleton" style={{ height: 220 }} />}

      {!loading && calError && (
        <div style={{ padding: 20, textAlign: 'center', color: '#DC2626', fontSize: 13 }}>
          <div style={{ marginBottom: 8 }}>{calError}</div>
          <button type="button" className="cu-btn cu-btn-outline cu-btn-sm" onClick={loadCalendar}>
            Retry
          </button>
        </div>
      )}

      {!loading && !calError && (
        <div style={{ overflowX: 'auto' }}>
          <div className="cu-cal-grid" style={{ minWidth: 680 }}>
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="cu-cal-head-cell">{d}</div>
            ))}
            {cells.map((cell) => {
              const dueTasks = filteredTasks.filter((t) => toDateInputVal(t.dueDate) === cell.key);
              const startTasks = filteredTasks.filter(
                (t) => toDateInputVal(t.startDate) === cell.key && toDateInputVal(t.dueDate) !== cell.key
              );
              const dayHolidays = data.holidays.filter((h) => h.date === cell.key);
              const dayLeaves = data.approvedLeaves.filter(
                (l) => cell.key >= l.startDate && cell.key <= l.endDate
              );
              const isWeeklyOff = weeklyOffSet.has(cell.key) || (!weeklyOffSet.size && (cell.date.getDay() === 0 || cell.date.getDay() === 6));
              const isGreyDay = dayHolidays.length > 0 || isWeeklyOff;

              return (
                <div
                  key={cell.key}
                  className={`cu-cal-cell ${cell.inMonth ? '' : 'muted'}`}
                  style={isGreyDay ? { background: '#F8FAFC' } : undefined}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11.5 }}>
                    <span
                      style={{
                        fontWeight: cell.key === todayKey ? 700 : 500,
                        color: cell.key === todayKey ? '#DC2626' : undefined,
                      }}
                    >
                      {cell.date.getDate()}
                    </span>
                    {dayHolidays.length > 0 ? (
                      <span style={{ fontSize: 10, color: '#475569', background: '#E2E8F0', padding: '1px 5px', borderRadius: 4, fontWeight: 600 }}>
                        {dayHolidays[0].name}
                      </span>
                    ) : isWeeklyOff ? (
                      <span style={{ fontSize: 10, color: '#64748B', fontWeight: 500 }}>Off</span>
                    ) : null}
                  </div>

                  {dayLeaves.slice(0, 2).map((lv, idx) => (
                    <div
                      key={`lv-${idx}`}
                      className="cu-cal-chip"
                      style={{ background: '#F3E8FF', color: '#6B21A8', cursor: 'default' }}
                      title={`${lv.employeeName}: ${lv.leaveType}`}
                    >
                      Leave: {lv.employeeName}
                    </div>
                  ))}

                  {startTasks.slice(0, 2).map((t) => (
                    <button
                      key={`st-${t.id}`}
                      type="button"
                      className="cu-cal-chip"
                      style={getTaskChipStyle(t)}
                      onClick={() => onOpenDrawer(t.id)}
                      title={`Starts: ${t.title}`}
                    >
                      ▶ {t.title}
                    </button>
                  ))}

                  {dueTasks.slice(0, 3).map((t) => (
                    <button
                      key={`due-${t.id}`}
                      type="button"
                      className="cu-cal-chip"
                      style={{ ...getTaskChipStyle(t), fontWeight: 600 }}
                      onClick={() => onOpenDrawer(t.id)}
                      title={`${t.deadlineExtended ? 'Extended Due: ' : 'Due: '}${t.title}`}
                    >
                      {t.deadlineExtended ? '⟳ ' : '● '}
                      {t.title}
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
