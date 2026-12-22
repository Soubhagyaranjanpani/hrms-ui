import React, { useState } from 'react';
import {
  FaChevronLeft, FaChevronRight, FaPlus, FaFlag, FaSitemap, FaComment, FaExchangeAlt
} from 'react-icons/fa';
import {
  PRIORITY_META_MAP,
  formatDisplayDate,
  getInitials,
} from '../utils/taskUiHelpers';

const COLUMNS = [
  { status: 'DRAFT', title: 'Draft', color: '#64748B' },
  { status: 'PENDING_APPROVAL', title: 'Pending', color: '#D97706' },
  { status: 'IN_PROGRESS', title: 'In Progress', color: '#2563EB' },
  { status: 'IN_REVIEW', title: 'In Review', color: '#7C3AED' },
  { status: 'CHANGE_REQUESTED', title: 'Changes Requested', color: '#EA580C' },
  { status: 'COMPLETED', title: 'Completed', color: '#16A34A' },
];

export default function TaskKanbanBoard({
  tasks = [],
  canManageTasks,
  isReadOnly = false,
  onOpenDrawer,
  onStatusMove,
  onAddTaskInColumn,
}) {
  const [collapsedCols, setCollapsedCols] = useState({});
  const [dragTaskId, setDragTaskId] = useState(null);
  const [moveMenuTaskId, setMoveMenuTaskId] = useState(null);

  const handleDrop = (targetStatus) => {
    if (!dragTaskId) return;
    const task = tasks.find((t) => Number(t.id) === Number(dragTaskId));
    setDragTaskId(null);
    if (!task || task.status === targetStatus) return;
    onStatusMove(task, targetStatus);
  };

  return (
    <div className="cu-kanban">
      {COLUMNS.map((col) => {
        const colTasks = tasks.filter((t) => t.status === col.status);
        const collapsed = Boolean(collapsedCols[col.status]);

        return (
          <div
            key={col.status}
            className={`cu-kanban-col ${collapsed ? 'collapsed' : ''}`}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => handleDrop(col.status)}
          >
            <div className="cu-kanban-col-head" style={{ borderBottomColor: col.color }}>
              {!collapsed ? (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontWeight: 600, fontSize: 13 }}>{col.title}</span>
                    <span className="cu-code-pill">{colTasks.length}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 4 }}>
                    {canManageTasks && col.status === 'DRAFT' && (
                      <button
                        type="button"
                        className="cu-icon-btn"
                        style={{ width: 24, height: 24 }}
                        title="Add Draft Task"
                        onClick={onAddTaskInColumn}
                      >
                        <FaPlus size={9} />
                      </button>
                    )}
                    <button
                      type="button"
                      className="cu-icon-btn"
                      style={{ width: 24, height: 24 }}
                      title="Collapse column"
                      onClick={() => setCollapsedCols((p) => ({ ...p, [col.status]: true }))}
                    >
                      <FaChevronLeft size={9} />
                    </button>
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  className="cu-icon-btn"
                  style={{ width: 28, height: 28 }}
                  title={`Expand ${col.title} (${colTasks.length})`}
                  onClick={() => setCollapsedCols((p) => ({ ...p, [col.status]: false }))}
                >
                  <FaChevronRight size={10} />
                </button>
              )}
            </div>

            {!collapsed && (
              <div className="cu-kanban-cards">
                {colTasks.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '18px 8px', fontSize: 12, color: '#64748B' }}>
                    No tasks
                  </div>
                ) : (
                  colTasks.map((t) => {
                    const pr = PRIORITY_META_MAP[String(t.priority || 'MEDIUM').toUpperCase()] || PRIORITY_META_MAP.MEDIUM;
                    const subCount = Number(t.subtaskCount ?? 0);
                    const doneSub = Number(t.completedSubtaskCount ?? 0);
                    return (
                      <div
                        key={t.id}
                        className="cu-kanban-card"
                        draggable={!isReadOnly}
                        onDragStart={() => !isReadOnly && setDragTaskId(t.id)}
                        onClick={() => onOpenDrawer(t.id)}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                          <span className="cu-code-pill">{t.taskCode}</span>
                          <span className="cu-priority-pill" style={{ background: pr.bg, color: pr.color }}>
                            <FaFlag size={8} /> {pr.label}
                          </span>
                        </div>
                        <div style={{ fontWeight: 600, fontSize: 13, color: '#111827', marginBottom: 8 }}>
                          {t.title}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                          <div className="cu-progress-bar" style={{ flex: 1 }}>
                            <div
                              className={`cu-progress-fill ${(t.progress || 0) >= 100 ? 'done' : ''}`}
                              style={{ width: `${t.progress || 0}%` }}
                            />
                          </div>
                          <span style={{ fontSize: 11, color: '#64748B' }}>{t.progress || 0}%</span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11.5, color: '#64748B' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                            <span className="cu-avatar" style={{ width: 20, height: 20, fontSize: 9 }}>
                              {getInitials(t.assignedTo)}
                            </span>
                            <span style={{ maxWidth: 90, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {t.assignedTo || 'Unassigned'}
                            </span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            {subCount > 0 && (
                              <span title="Subtasks" style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                                <FaSitemap size={9} /> {doneSub}/{subCount}
                              </span>
                            )}
                            {t.commentCount > 0 && (
                              <span title="Comments" style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                                <FaComment size={9} /> {t.commentCount}
                              </span>
                            )}
                            <span style={{ color: t.overdue ? '#DC2626' : '#64748B' }}>
                              {formatDisplayDate(t.dueDate)}
                            </span>
                          </div>
                        </div>

                        {/* Accessible non-drag status switcher (hidden for read-only HR) */}
                        {!isReadOnly && (
                          <div style={{ marginTop: 8, paddingTop: 6, borderTop: '1px solid #F1F5F9' }} onClick={(e) => e.stopPropagation()}>
                            {moveMenuTaskId === t.id ? (
                              <select
                                className="cu-select"
                                style={{ width: '100%', height: 26, fontSize: 11.5 }}
                                value={t.status}
                                autoFocus
                                onBlur={() => setMoveMenuTaskId(null)}
                                onChange={(e) => {
                                  const next = e.target.value;
                                  setMoveMenuTaskId(null);
                                  if (next !== t.status) onStatusMove(t, next);
                                }}
                              >
                                {COLUMNS.filter((c) => canManageTasks || ['PENDING_APPROVAL', 'IN_PROGRESS', 'IN_REVIEW', 'CHANGE_REQUESTED'].includes(c.status) || c.status === t.status).map((c) => (
                                  <option key={c.status} value={c.status}>{c.title}</option>
                                ))}
                              </select>
                            ) : (
                              <button
                                type="button"
                                className="cu-btn cu-btn-ghost cu-btn-sm"
                                style={{ width: '100%', height: 24, fontSize: 11 }}
                                onClick={() => setMoveMenuTaskId(t.id)}
                              >
                                <FaExchangeAlt size={9} /> Move Status
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
