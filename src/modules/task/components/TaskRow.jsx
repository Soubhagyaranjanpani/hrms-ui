import React, { useState, useEffect } from 'react';
import {
  FaChevronRight, FaChevronDown, FaEllipsisV, FaPlus,
  FaFlag, FaExclamationTriangle, FaCopy, FaTrash, FaUndo, FaEye
} from 'react-icons/fa';
import { taskApi } from '../api/taskApi';
import {
  STATUS_META_MAP,
  PRIORITY_OPTIONS,
  PRIORITY_META_MAP,
  flattenEligibleAssignees,
  formatDisplayDate,
  toDateInputVal,
  toLocalDateTimeIso,
  getInitials,
} from '../utils/taskUiHelpers';

export default function TaskRow({
  task,
  depth = 0,
  isSelected,
  onToggleSelect,
  isExpanded,
  onToggleExpand,
  subtasksLoaded,
  subtasks = [],
  visibleColumns = {},
  canManageTasks,
  eligibleAssignees = [],
  onOpenDrawer,
  onInlineUpdate,
  onOpenAddSubtask,
  onDuplicate,
  onDelete,
  onPermanentDelete,
  onRestore,
  deleteBusy = false,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [editingField, setEditingField] = useState(null); // 'title' | 'priority' | 'dueDate' | 'assignee' | null
  const [titleDraft, setTitleDraft] = useState(task.title || '');
  const [saving, setSaving] = useState(false);
  const [rowAssignees, setRowAssignees] = useState(eligibleAssignees);

  useEffect(() => {
    setTitleDraft(task.title || '');
  }, [task.title]);

  useEffect(() => {
    if (editingField !== 'assignee' || !task.parentTaskId) {
      setRowAssignees(eligibleAssignees);
      return;
    }
    let active = true;
    taskApi.getAssignableEmployees({ parentTaskId: task.parentTaskId })
      .then((groups) => {
        if (!active) return;
        const flat = flattenEligibleAssignees(groups);
        setRowAssignees(flat.length > 0 ? flat : eligibleAssignees);
      })
      .catch(() => {
        if (active) setRowAssignees(eligibleAssignees);
      });
    return () => { active = false; };
  }, [editingField, task.parentTaskId, eligibleAssignees]);

  const statusMeta = STATUS_META_MAP[task.status] || {
    label: task.status,
    bg: '#F1F5F9',
    color: '#475569',
  };
  const priorityKey = String(task.priority || 'MEDIUM').toUpperCase();
  const priorityMeta = PRIORITY_META_MAP[priorityKey] || PRIORITY_META_MAP.MEDIUM;
  const subCount = Number(task.subtaskCount ?? (Array.isArray(task.subtasks) ? task.subtasks.length : 0));
  const doneSubCount = Number(task.completedSubtaskCount ?? 0);
  const pct = Number(task.approvedProgress ?? task.progress ?? 0);
  const reportedPct = Number(task.reportedProgress ?? pct);

  const commitInline = async (patch) => {
    if (!canManageTasks || saving) return;
    setSaving(true);
    try {
      await onInlineUpdate(task, patch);
    } finally {
      setSaving(false);
      setEditingField(null);
    }
  };

  return (
    <>
      <tr className={isSelected ? 'cu-row-selected' : ''}>
        {/* Checkbox (hidden for read-only HR & Employee) */}
        {canManageTasks && (
          <td style={{ width: 34 }}>
            <input
              type="checkbox"
              checked={Boolean(isSelected)}
              onChange={() => onToggleSelect(task.id)}
              aria-label={`Select task ${task.title}`}
            />
          </td>
        )}

        {/* Expand + Code */}
        <td style={{ width: 96, paddingLeft: 10 + depth * 18 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            {subCount > 0 ? (
              <button
                type="button"
                className="cu-icon-btn"
                style={{ width: 22, height: 22 }}
                onClick={() => onToggleExpand(task)}
                aria-label={isExpanded ? 'Collapse subtasks' : 'Expand subtasks'}
              >
                {isExpanded ? <FaChevronDown size={9} /> : <FaChevronRight size={9} />}
              </button>
            ) : (
              <span style={{ width: 22, display: 'inline-block' }} />
            )}
            <span className="cu-code-pill">{task.taskCode || `TSK-${String(task.id).padStart(4, '0')}`}</span>
          </div>
        </td>

        {/* Title (click opens drawer; double click or edit action inline-edits) */}
        <td style={{ minWidth: 220 }}>
          {editingField === 'title' && canManageTasks ? (
            <input
              type="text"
              className="cu-input"
              style={{ width: '100%', height: 28 }}
              value={titleDraft}
              autoFocus
              onChange={(e) => setTitleDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && titleDraft.trim()) {
                  commitInline({ title: titleDraft.trim() });
                } else if (e.key === 'Escape') {
                  setTitleDraft(task.title || '');
                  setEditingField(null);
                }
              }}
              onBlur={() => {
                if (titleDraft.trim() && titleDraft.trim() !== task.title) {
                  commitInline({ title: titleDraft.trim() });
                } else {
                  setEditingField(null);
                }
              }}
            />
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="cu-task-title-btn"
                title={task.title}
                onClick={() => onOpenDrawer(task.id)}
              >
                {task.title}
              </button>
              {task.hasApprovedLeaveOverlap && (
                <span
                  title={task.approvedLeaveOverlapSummary || 'Approved leave overlap'}
                  style={{ color: '#D97706', display: 'inline-flex', flexShrink: 0 }}
                >
                  <FaExclamationTriangle size={12} />
                </span>
              )}
              {task.overdue && (
                <span className="cu-status-pill" style={{ background: '#FEE2E2', color: '#991B1B', fontSize: 10, padding: '1px 6px' }}>
                  Overdue
                </span>
              )}
            </div>
          )}
        </td>

        {/* Status */}
        <td>
          <span
            className="cu-status-pill"
            style={{ background: statusMeta.bg, color: statusMeta.color }}
          >
            {statusMeta.label}
          </span>
        </td>

        {/* Assignee (inline select for authorized users) */}
        <td style={{ minWidth: 150 }}>
          {editingField === 'assignee' && canManageTasks ? (
            <select
              className="cu-select"
              style={{ height: 28, fontSize: 12 }}
              autoFocus
              value={task.assignedToId || ''}
              onChange={(e) => {
                const val = e.target.value;
                if (!val) {
                  commitInline({ unassign: true });
                } else {
                  commitInline({ assignedToId: Number(val) });
                }
              }}
              onBlur={() => setEditingField(null)}
            >
              <option value="">Unassigned (Draft)</option>
              {rowAssignees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name} ({emp.role})
                </option>
              ))}
            </select>
          ) : (
            <button
              type="button"
              onClick={() => canManageTasks && setEditingField('assignee')}
              style={{
                border: 'none',
                background: 'transparent',
                padding: 0,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                cursor: canManageTasks ? 'pointer' : 'default',
                color: task.assignedTo ? '#111827' : '#64748B',
                fontSize: 12.5,
              }}
              title={canManageTasks ? 'Click to assign/reassign' : undefined}
            >
              <span className="cu-avatar" style={{ background: task.assignedTo ? '#DC2626' : '#CBD5E1' }}>
                {getInitials(task.assignedTo)}
              </span>
              <span style={{ maxWidth: 120, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {task.assignedTo || 'Unassigned'}
                {Array.isArray(task.assignees) && task.assignees.length > 1 ? ` +${task.assignees.length - 1}` : ''}
              </span>
            </button>
          )}
        </td>

        {/* Priority (inline edit) */}
        <td>
          {editingField === 'priority' && canManageTasks ? (
            <select
              className="cu-select"
              style={{ height: 28, fontSize: 12 }}
              autoFocus
              value={priorityKey}
              onChange={(e) => commitInline({ priority: e.target.value })}
              onBlur={() => setEditingField(null)}
            >
              {PRIORITY_OPTIONS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          ) : (
            <button
              type="button"
              onClick={() => canManageTasks && setEditingField('priority')}
              className="cu-priority-pill"
              style={{
                background: priorityMeta.bg,
                color: priorityMeta.color,
                border: 'none',
                cursor: canManageTasks ? 'pointer' : 'default',
              }}
              title={canManageTasks ? 'Click to change priority' : undefined}
            >
              <FaFlag size={9} />
              <span>{priorityMeta.label}</span>
            </button>
          )}
        </td>

        {/* Start Date */}
        <td style={{ whiteSpace: 'nowrap', color: '#64748B', fontSize: 12.5 }}>
          {formatDisplayDate(task.startDate)}
        </td>

        {/* Due Date (inline edit) */}
        <td style={{ whiteSpace: 'nowrap' }}>
          {editingField === 'dueDate' && canManageTasks ? (
            <input
              type="date"
              className="cu-input"
              style={{ height: 28, fontSize: 12 }}
              autoFocus
              defaultValue={toDateInputVal(task.dueDate)}
              onChange={(e) => {
                if (e.target.value) {
                  commitInline({ dueDate: toLocalDateTimeIso(e.target.value, true) });
                }
              }}
              onBlur={() => setEditingField(null)}
            />
          ) : (
            <button
              type="button"
              onClick={() => canManageTasks && setEditingField('dueDate')}
              style={{
                border: 'none',
                background: 'transparent',
                padding: 0,
                fontSize: 12.5,
                color: task.overdue ? '#DC2626' : '#111827',
                fontWeight: task.overdue ? 600 : 400,
                cursor: canManageTasks ? 'pointer' : 'default',
              }}
              title={canManageTasks ? 'Click to change due date' : undefined}
            >
              {formatDisplayDate(task.dueDate)}
            </button>
          )}
        </td>

        {/* Progress */}
        <td>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }} title={reportedPct > pct ? `Approved: ${pct}% · Reported: ${reportedPct}% (pending review)` : `Approved progress: ${pct}%`}>
            <div className="cu-progress-bar">
              <div className={`cu-progress-fill ${pct >= 100 ? 'done' : ''}`} style={{ width: `${pct}%` }} />
            </div>
            <span style={{ fontSize: 11.5, color: '#64748B', minWidth: 30 }}>{pct}%</span>
            {reportedPct > pct && (
              <span style={{ fontSize: 10, color: '#92400E', background: '#FEF3C7', padding: '1px 5px', borderRadius: 4, fontWeight: 600 }}>
                {reportedPct}% rep
              </span>
            )}
          </div>
        </td>

        {/* Subtasks */}
        <td style={{ whiteSpace: 'nowrap', fontSize: 12.5, color: '#64748B' }}>
          {subCount > 0 ? `${doneSubCount}/${subCount}` : '—'}
        </td>

        {/* Optional Columns */}
        {visibleColumns.assignedBy && <td style={{ fontSize: 12.5 }}>{task.assignedBy || '—'}</td>}
        {visibleColumns.department && <td style={{ fontSize: 12.5 }}>{task.department || '—'}</td>}
        {visibleColumns.branch && <td style={{ fontSize: 12.5 }}>{task.branchName || '—'}</td>}
        {visibleColumns.estimatedHours && <td style={{ fontSize: 12.5 }}>{task.estimatedHours ?? '—'}</td>}
        {visibleColumns.actualHours && <td style={{ fontSize: 12.5 }}>{task.actualHours ?? '—'}</td>}
        {visibleColumns.tags && <td style={{ fontSize: 12 }}>{task.tags || '—'}</td>}
        {visibleColumns.createdAt && (
          <td style={{ fontSize: 12, color: '#64748B', whiteSpace: 'nowrap' }}>
            {formatDisplayDate(task.createdAt)}
          </td>
        )}

        {/* More Actions */}
        <td style={{ width: 64, textAlign: 'right' }}>
          <div className="cu-popover-wrap">
            {canManageTasks && !task.isDeleted && depth < 5 && (
              <button
                type="button"
                className="cu-icon-btn"
                style={{ width: 26, height: 26, marginRight: 4 }}
                title="Add Subtask"
                onClick={() => onOpenAddSubtask(task)}
              >
                <FaPlus size={9} />
              </button>
            )}
            <button
              type="button"
              className="cu-icon-btn"
              style={{ width: 26, height: 26 }}
              aria-label="More actions"
              onClick={() => setMenuOpen((p) => !p)}
            >
              <FaEllipsisV size={10} />
            </button>

            {menuOpen && (
              <div className="cu-popover" style={{ minWidth: 165 }}>
                <button
                  type="button"
                  className="cu-btn cu-btn-ghost"
                  style={{ width: '100%', justifyContent: 'flex-start' }}
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenDrawer(task.id);
                  }}
                >
                  <FaEye size={11} /> View Details
                </button>
                {canManageTasks && !task.isDeleted && (
                  <>
                    <button
                      type="button"
                      className="cu-btn cu-btn-ghost"
                      style={{ width: '100%', justifyContent: 'flex-start' }}
                      onClick={() => {
                        setMenuOpen(false);
                        setTitleDraft(task.title || '');
                        setEditingField('title');
                      }}
                    >
                      Rename Inline
                    </button>
                    {depth < 5 && (
                      <button
                        type="button"
                        className="cu-btn cu-btn-ghost"
                        style={{ width: '100%', justifyContent: 'flex-start' }}
                        onClick={() => {
                          setMenuOpen(false);
                          onOpenAddSubtask(task);
                        }}
                      >
                        <FaPlus size={10} /> + Subtask
                      </button>
                    )}
                    <button
                      type="button"
                      className="cu-btn cu-btn-ghost"
                      style={{ width: '100%', justifyContent: 'flex-start' }}
                      onClick={() => {
                        setMenuOpen(false);
                        onDuplicate(task.id);
                      }}
                    >
                      <FaCopy size={11} /> Duplicate
                    </button>
                    <button
                      type="button"
                      className="cu-btn cu-btn-ghost"
                      style={{ width: '100%', justifyContent: 'flex-start', color: '#DC2626' }}
                      disabled={deleteBusy}
                      onClick={() => {
                        setMenuOpen(false);
                        onDelete(task);
                      }}
                    >
                      <FaTrash size={11} /> Move to Trash
                    </button>
                    {onPermanentDelete && (
                      <button
                        type="button"
                        className="cu-btn cu-btn-ghost"
                        style={{ width: '100%', justifyContent: 'flex-start', color: '#991B1B' }}
                        disabled={deleteBusy}
                        onClick={() => {
                          setMenuOpen(false);
                          onPermanentDelete(task);
                        }}
                      >
                        <FaTrash size={11} /> Delete Permanently
                      </button>
                    )}
                  </>
                )}
                {canManageTasks && task.isDeleted && (
                  <>
                    <button
                      type="button"
                      className="cu-btn cu-btn-ghost"
                      style={{ width: '100%', justifyContent: 'flex-start', color: '#16A34A' }}
                      disabled={deleteBusy}
                      onClick={() => {
                        setMenuOpen(false);
                        onRestore(task.id);
                      }}
                    >
                      <FaUndo size={11} /> Restore
                    </button>
                    {onPermanentDelete && (
                      <button
                        type="button"
                        className="cu-btn cu-btn-ghost"
                        style={{ width: '100%', justifyContent: 'flex-start', color: '#DC2626' }}
                        disabled={deleteBusy}
                        onClick={() => {
                          setMenuOpen(false);
                          onPermanentDelete(task);
                        }}
                      >
                        <FaTrash size={11} /> Delete Permanently
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </td>
      </tr>

      {/* Nested Subtask Rows */}
      {isExpanded && subtasksLoaded && subtasks.map((sub) => (
        <TaskRow
          key={sub.id}
          task={sub}
          depth={depth + 1}
          isSelected={false}
          onToggleSelect={onToggleSelect}
          isExpanded={false}
          onToggleExpand={onToggleExpand}
          subtasksLoaded={false}
          subtasks={[]}
          visibleColumns={visibleColumns}
          canManageTasks={canManageTasks}
          eligibleAssignees={eligibleAssignees}
          onOpenDrawer={onOpenDrawer}
          onInlineUpdate={onInlineUpdate}
          onOpenAddSubtask={onOpenAddSubtask}
          onDuplicate={onDuplicate}
          onDelete={onDelete}
          onPermanentDelete={onPermanentDelete}
          onRestore={onRestore}
          deleteBusy={deleteBusy}
        />
      ))}
    </>
  );
}
