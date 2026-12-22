import React, { useState } from 'react';
import {
  FaTasks, FaClock, FaSpinner, FaCheckCircle, FaExclamationTriangle,
  FaClipboardCheck, FaSitemap, FaPercentage, FaChevronDown, FaChevronUp
} from 'react-icons/fa';
import { formatDisplayDate } from '../utils/taskUiHelpers';

export default function TaskDashboardOverview({
  summary,
  workload = [],
  recentActivity = [],
  upcoming = [],
  loading,
  role = 'EMPLOYEE',
  onlyMine = false,
  onToggleOnlyMine,
  onNavigateFilteredList,
  onOpenTask,
  onCreateTask,
}) {
  const [chartsExpanded, setChartsExpanded] = useState(true);
  const [activityFilter, setActivityFilter] = useState('ALL');

  const ACTIVITY_BADGE = {
    TASK_DELETED: { label: 'Deleted', bg: '#FEE2E2', color: '#991B1B' },
    TASK_RESTORED: { label: 'Restored', bg: '#DCFCE7', color: '#166534' },
    TASK_CREATED: { label: 'Created', bg: '#DBEAFE', color: '#1E40AF' },
    TASK_ASSIGNED: { label: 'Assigned', bg: '#EDE9FE', color: '#5B21B6' },
    TASK_REASSIGNED: { label: 'Reassigned', bg: '#EDE9FE', color: '#5B21B6' },
    STATUS_CHANGED: { label: 'Status', bg: '#FEF3C7', color: '#92400E' },
    TASK_COMPLETED: { label: 'Completed', bg: '#DCFCE7', color: '#166534' },
    PRIORITY_CHANGED: { label: 'Priority', bg: '#FFEDD5', color: '#9A3412' },
    COMMENT_ADDED: { label: 'Comment', bg: '#F1F5F9', color: '#334155' },
  };

  const filteredActivity = recentActivity.filter((act) => {
    const isDeleteEvent = act.actionType === 'TASK_DELETED' || act.action === 'TASK_DELETED' || act.taskDeleted;
    if (activityFilter === 'DELETED') return isDeleteEvent;
    if (activityFilter === 'ACTIVE') return !isDeleteEvent;
    return true;
  });
  const normRole = String(role || 'EMPLOYEE').toUpperCase();
  const isManager = normRole === 'MANAGER';
  const scopeLabel = normRole === 'ADMIN'
    ? 'Organization-wide tasks (Admin view)'
    : normRole === 'HR'
    ? 'Organization-wide read-only oversight (HR view)'
    : isManager
    ? (onlyMine ? 'Showing strictly tasks assigned to you' : 'Showing your tasks and direct-report team tasks only')
    : 'Showing only tasks assigned to you';

  const cards = [
    {
      key: 'total',
      label: 'Total Tasks',
      value: summary?.totalTasks ?? 0,
      sub: `${summary?.draftTasks ?? 0} drafts · ${summary?.rejectedTasks ?? 0} rejected`,
      icon: <FaTasks />,
      bg: '#FEF2F2',
      color: '#DC2626',
      filter: { status: 'ALL', onlySubtasks: false },
    },
    {
      key: 'pending',
      label: 'Pending Tasks',
      value: summary?.pendingTasks ?? 0,
      sub: 'Awaiting acceptance',
      icon: <FaClock />,
      bg: '#FEF3C7',
      color: '#D97706',
      filter: { status: 'PENDING_APPROVAL', onlySubtasks: false },
    },
    {
      key: 'inProgress',
      label: 'In Progress',
      value: summary?.inProgressTasks ?? 0,
      sub: 'Active execution',
      icon: <FaSpinner />,
      bg: '#DBEAFE',
      color: '#2563EB',
      filter: { status: 'IN_PROGRESS', onlySubtasks: false },
    },
    {
      key: 'completed',
      label: 'Completed',
      value: summary?.completedTasks ?? 0,
      sub: 'Approved & closed',
      icon: <FaCheckCircle />,
      bg: '#DCFCE7',
      color: '#16A34A',
      filter: { status: 'COMPLETED', includeClosed: true, onlySubtasks: false },
    },
    {
      key: 'overdue',
      label: 'Overdue',
      value: summary?.overdueTasks ?? 0,
      sub: 'Past due & actionable',
      icon: <FaExclamationTriangle />,
      bg: '#FEE2E2',
      color: '#B91C1C',
      filter: { status: 'OVERDUE', overdue: true, onlySubtasks: false },
    },
    {
      key: 'pendingReview',
      label: 'Pending Review',
      value: summary?.pendingReviewTasks ?? 0,
      sub: 'In review / changes req.',
      icon: <FaClipboardCheck />,
      bg: '#EDE9FE',
      color: '#7C3AED',
      filter: { status: 'PENDING_REVIEW', onlySubtasks: false },
    },
    {
      key: 'subtasks',
      label: 'Subtasks',
      value: summary?.subtasksCount ?? 0,
      sub: 'Active child tasks',
      icon: <FaSitemap />,
      bg: '#F1F5F9',
      color: '#475569',
      filter: { status: 'ALL', onlySubtasks: true },
    },
    {
      key: 'completionRate',
      label: 'Completion Rate',
      value: `${summary?.completionRate ?? 0}%`,
      sub: 'Eligible parent tasks',
      icon: <FaPercentage />,
      bg: '#DCFCE7',
      color: '#16A34A',
      filter: { status: 'COMPLETED', includeClosed: true, onlySubtasks: false },
    },
  ];

  const breakdown = summary?.statusBreakdown || {};
  const totalForBar = Object.values(breakdown).reduce((acc, v) => acc + Number(v || 0), 0);

  const statusColors = {
    DRAFT: '#94A3B8',
    PENDING_APPROVAL: '#D97706',
    IN_PROGRESS: '#2563EB',
    IN_REVIEW: '#7C3AED',
    CHANGE_REQUESTED: '#F97316',
    COMPLETED: '#16A34A',
    REJECTED: '#DC2626',
  };

  return (
    <div>
      {/* Role Scope Indicator / Manager Scope Switcher */}
      <div className="cu-scope-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: '#475569' }}>
          <span className="cu-role-badge">{normRole}</span>
          <span>{scopeLabel}</span>
          {loading && <span className="cu-spinner cu-spinner-sm" role="status" aria-label="Refreshing dashboard" />}
        </div>
        {isManager && typeof onToggleOnlyMine === 'function' && (
          <div className="cu-scope-pills" role="group" aria-label="Manager dashboard scope">
            <button
              type="button"
              className={`cu-scope-pill ${!onlyMine ? 'active' : ''}`}
              onClick={() => onToggleOnlyMine(false)}
            >
              My &amp; Team Tasks
            </button>
            <button
              type="button"
              className={`cu-scope-pill ${onlyMine ? 'active' : ''}`}
              onClick={() => onToggleOnlyMine(true)}
            >
              My Tasks Only
            </button>
          </div>
        )}
      </div>

      {/* 4x2 KPI Grid */}
      <div className="cu-kpi-grid">
        {cards.map((card) => (
          <button
            key={card.key}
            type="button"
            className="cu-kpi-card"
            onClick={() => onNavigateFilteredList(card.filter)}
          >
            <div className="cu-kpi-top">
              <span className="cu-kpi-label">{card.label}</span>
              <span className="cu-kpi-icon" style={{ background: card.bg, color: card.color }}>
                {card.icon}
              </span>
            </div>
            <div className="cu-kpi-value">
              {loading ? (
                <span className="cu-kpi-spinner-wrap">
                  <span className="cu-spinner" role="status" aria-label={`Loading ${card.label}`} />
                </span>
              ) : (
                card.value
              )}
            </div>
            <div className="cu-kpi-sub">{card.sub}</div>
          </button>
        ))}
      </div>

      {/* Live Daily Reports & Notification Strip */}
      {!loading && summary && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 10,
            marginBottom: 14,
            fontSize: 12,
            color: '#475569',
          }}
        >
          <span className="cu-code-pill">Daily Reports: <strong>{summary.dailyReports ?? 0}</strong></span>
          <span className="cu-code-pill">Pending Reviews: <strong>{summary.pendingDailyReports ?? 0}</strong></span>
          <span className="cu-code-pill">Unread Notifications: <strong>{summary.unreadNotifications ?? 0}</strong></span>
        </div>
      )}

      {/* Clean Empty State when no tasks exist */}
      {!loading && summary && (summary.totalTasks ?? 0) === 0 && (summary.subtasksCount ?? 0) === 0 && (
        <div
          className="cu-card"
          style={{
            marginBottom: 14,
            textAlign: 'center',
            padding: '20px 16px',
            border: '1px dashed #CBD5E1',
            background: '#F8FAFC',
          }}
        >
          <div style={{ fontSize: 14, fontWeight: 600, color: '#0F172A', marginBottom: 4 }}>
            No task records in this workspace
          </div>
          <div style={{ fontSize: 12.5, color: '#64748B', marginBottom: 12 }}>
            {normRole === 'ADMIN' || normRole === 'MANAGER'
              ? 'All task counts are 0. Create your first task to start tracking assignments, daily reports, and performance.'
              : normRole === 'HR'
                ? 'All task counts are 0. Tasks created and assigned by Admins or Managers will appear here in read-only mode.'
                : 'No tasks are currently assigned to you.'}
          </div>
          {(normRole === 'ADMIN' || normRole === 'MANAGER') && typeof onCreateTask === 'function' && (
            <button type="button" className="cu-btn cu-btn-primary cu-btn-sm" onClick={onCreateTask}>
              Create New Task
            </button>
          )}
        </div>
      )}

      {/* Collapsible Compact Insights */}
      <div className="cu-card" style={{ marginBottom: 14 }}>
        <div className="cu-card-header" style={{ marginBottom: chartsExpanded ? 12 : 0 }}>
          <h3 className="cu-card-title">Status Breakdown</h3>
          <button
            type="button"
            className="cu-btn cu-btn-ghost cu-btn-sm"
            onClick={() => setChartsExpanded((p) => !p)}
          >
            {chartsExpanded ? <><FaChevronUp size={10} /> Collapse</> : <><FaChevronDown size={10} /> Expand</>}
          </button>
        </div>
        {chartsExpanded && (
          <div>
            <div style={{ display: 'flex', height: 10, borderRadius: 999, overflow: 'hidden', background: '#F1F5F9', marginBottom: 10 }}>
              {Object.entries(breakdown).map(([statusKey, count]) => {
                const pct = totalForBar > 0 ? (Number(count) * 100) / totalForBar : 0;
                if (pct <= 0) return null;
                return (
                  <div
                    key={statusKey}
                    title={`${statusKey}: ${count}`}
                    style={{ width: `${pct}%`, background: statusColors[statusKey] || '#64748B' }}
                  />
                );
              })}
            </div>
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 12 }}>
              {Object.entries(breakdown).map(([k, count]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => onNavigateFilteredList({ status: k, onlySubtasks: false })}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    padding: 0,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    cursor: 'pointer',
                    color: '#111827',
                  }}
                >
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: statusColors[k] || '#64748B' }} />
                  <span style={{ color: '#64748B' }}>{k.replace(/_/g, ' ')}:</span>
                  <strong>{count}</strong>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Workload, Recent Activity & Upcoming Deadlines */}
      <div className="cu-dash-widgets">
        <div className="cu-card">
          <div className="cu-card-header">
            <h3 className="cu-card-title">Team Workload Overview</h3>
            <span style={{ fontSize: 12, color: '#64748B' }}>{workload.length} assignees</span>
          </div>
          {loading && workload.length === 0 ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#64748B', padding: '16px 0' }}>
              <span className="cu-spinner cu-spinner-sm" role="status" aria-label="Loading workload" />
              <span>Loading workload…</span>
            </div>
          ) : workload.length === 0 ? (
            <div style={{ fontSize: 13, color: '#64748B', padding: '12px 0' }}>No active workload data.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 240, overflowY: 'auto' }}>
              {workload.slice(0, 8).map((w) => (
                <div
                  key={w.employeeId}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '6px 8px',
                    borderRadius: 8,
                    background: '#F9FAFB',
                    border: '1px solid #F1F5F9',
                    fontSize: 12.5,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, color: '#111827' }}>{w.employeeName}</div>
                    <div style={{ fontSize: 11.5, color: '#64748B' }}>{w.departmentName}</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                    <span className="cu-code-pill">{w.activeCount} active</span>
                    {w.overdueCount > 0 && (
                      <span className="cu-status-pill" style={{ background: '#FEE2E2', color: '#991B1B' }}>
                        {w.overdueCount} overdue
                      </span>
                    )}
                    <span style={{ color: '#16A34A', fontWeight: 600 }}>{w.completedCount} done</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="cu-card">
          <div className="cu-card-header">
            <h3 className="cu-card-title">Upcoming Deadlines</h3>
            <span style={{ fontSize: 12, color: '#64748B' }}>Next 14 days</span>
          </div>
          {loading && upcoming.length === 0 ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#64748B', padding: '16px 0' }}>
              <span className="cu-spinner cu-spinner-sm" role="status" aria-label="Loading upcoming deadlines" />
              <span>Loading deadlines…</span>
            </div>
          ) : upcoming.length === 0 ? (
            <div style={{ fontSize: 13, color: '#64748B', padding: '12px 0' }}>No upcoming deadlines in the next 14 days.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 240, overflowY: 'auto' }}>
              {upcoming.slice(0, 8).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onOpenTask(t.id)}
                  style={{
                    border: '1px solid #F1F5F9',
                    background: '#F9FAFB',
                    borderRadius: 8,
                    padding: '7px 10px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: '#111827', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      <span className="cu-code-pill" style={{ marginRight: 6 }}>{t.taskCode}</span>
                      {t.title}
                    </div>
                    <div style={{ fontSize: 11.5, color: '#64748B', marginTop: 2 }}>
                      {t.assignedTo || 'Unassigned'} · {t.progress || 0}%
                    </div>
                  </div>
                  <span
                    style={{
                      fontSize: 11.5,
                      fontWeight: 600,
                      color: t.overdue ? '#DC2626' : '#D97706',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {formatDisplayDate(t.dueDate)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Activity */}
      <div className="cu-card" style={{ marginTop: 14 }}>
        <div className="cu-card-header" style={{ flexWrap: 'wrap', gap: 8 }}>
          <h3 className="cu-card-title">Recent Activity</h3>
          <div className="cu-scope-pills" role="group" aria-label="Filter recent activity">
            {[
              { id: 'ALL', label: 'All' },
              { id: 'ACTIVE', label: 'Active Tasks' },
              { id: 'DELETED', label: 'Deleted' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`cu-scope-pill ${activityFilter === tab.id ? 'active' : ''}`}
                onClick={() => setActivityFilter(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
        {loading && recentActivity.length === 0 ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#64748B', padding: '12px 0' }}>
            <span className="cu-spinner cu-spinner-sm" role="status" aria-label="Loading recent activity" />
            <span>Loading activity…</span>
          </div>
        ) : filteredActivity.length === 0 ? (
          <div style={{ fontSize: 13, color: '#64748B' }}>
            {recentActivity.length === 0 ? 'No recent activity recorded yet.' : 'No matching activity events for this filter.'}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 240, overflowY: 'auto' }}>
            {filteredActivity.slice(0, 12).map((act) => {
              const typeKey = act.actionType || act.action || 'TASK_UPDATED';
              const badge = ACTIVITY_BADGE[typeKey] || {
                label: String(typeKey).replace(/^TASK_/, '').replace(/_/g, ' '),
                bg: '#F1F5F9',
                color: '#475569',
              };
              const isDeletedTask = Boolean(act.taskDeleted) || typeKey === 'TASK_DELETED';
              return (
                <div
                  key={act.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '6px 8px',
                    borderBottom: '1px solid #F1F5F9',
                    fontSize: 12.5,
                  }}
                >
                  <div style={{ minWidth: 0, display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                    <span
                      className="cu-status-pill"
                      style={{ background: badge.bg, color: badge.color, fontSize: 10.5, padding: '1px 7px' }}
                    >
                      {badge.label}
                    </span>
                    <strong>{act.actorName || 'System'}</strong>
                    <span style={{ color: '#64748B' }}>— {act.description || typeKey}</span>
                    {act.taskCode && !isDeletedTask && (
                      <button
                        type="button"
                        className="cu-task-title-btn"
                        style={{ fontSize: 12, color: '#DC2626' }}
                        onClick={() => onOpenTask(act.taskId)}
                      >
                        ({act.taskCode})
                      </button>
                    )}
                    {act.taskCode && isDeletedTask && (
                      <span
                        className="cu-code-pill"
                        style={{ fontSize: 11, background: '#FEF2F2', color: '#991B1B' }}
                        title="Task moved to trash"
                      >
                        {act.taskCode} · Trash
                      </span>
                    )}
                  </div>
                  <span style={{ fontSize: 11, color: '#64748B', whiteSpace: 'nowrap' }}>
                    {formatDisplayDate(act.createdAt)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
