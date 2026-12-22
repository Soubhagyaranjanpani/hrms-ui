import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  FaPlus, FaChevronLeft, FaChevronRight, FaTrash, FaUserCheck, FaTimes
} from 'react-icons/fa';
import TaskRow from './TaskRow';
import {
  OPTIONAL_COLUMNS,
  PRIORITY_OPTIONS,
  STATUS_META_MAP,
  formatDisplayDate,
  toLocalDateTimeIso,
} from '../utils/taskUiHelpers';

const EMPTY_QUICK_ROW = {
  title: '',
  assignedToId: '',
  priority: 'MEDIUM',
  startDate: '',
  dueDate: '',
  estimatedHours: '',
};

export default function TaskListTable({
  tasks = [],
  totalElements = 0,
  totalPages = 1,
  page = 0,
  pageSize = 10,
  onPageChange,
  onPageSizeChange,
  loading,
  groupBy = 'none',
  visibleColumns = {},
  canManageTasks,
  eligibleAssignees = [],
  selectedIds,
  onToggleSelect,
  onSelectAllPage,
  onClearSelection,
  onOpenDrawer,
  onQuickCreate,
  onInlineUpdate,
  onOpenAddSubtask,
  onDuplicate,
  onDelete,
  onPermanentDelete,
  onRestore,
  onBulkAssignSelected,
  onBulkDeleteSelected,
  onBulkPermanentDeleteSelected,
  deleteBusy = false,
  onLoadSubtasks,
  quickAddOpen,
  onSetQuickAddOpen,
}) {
  const [quickRow, setQuickRow] = useState(EMPTY_QUICK_ROW);
  const [quickSaving, setQuickSaving] = useState(false);
  const [expandedMap, setExpandedMap] = useState({});
  const [subtaskCache, setSubtaskCache] = useState({});
  const [collapsedGroups, setCollapsedGroups] = useState({});
  const titleInputRef = useRef(null);

  useEffect(() => {
    setSubtaskCache({});
  }, [tasks]);

  const activeOptCols = OPTIONAL_COLUMNS.filter((c) => visibleColumns[c.key]);
  const totalColSpan = (canManageTasks ? 11 : 10) + activeOptCols.length;

  const groupedEntries = useMemo(() => {
    if (groupBy === 'none') {
      return [{ key: 'ALL', label: null, items: tasks }];
    }
    const groups = new Map();
    tasks.forEach((t) => {
      let key = 'Other';
      if (groupBy === 'status') key = STATUS_META_MAP[t.status]?.label || t.status || 'Unknown';
      else if (groupBy === 'priority') key = t.priority || 'MEDIUM';
      else if (groupBy === 'assignee') key = t.assignedTo || 'Unassigned';
      else if (groupBy === 'department') key = t.department || 'No Department';
      else if (groupBy === 'dueDate') key = t.dueDate ? formatDisplayDate(t.dueDate) : 'No Due Date';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(t);
    });
    return [...groups.entries()].map(([key, items]) => ({ key, label: key, items }));
  }, [tasks, groupBy]);

  const handleToggleExpand = async (task) => {
    const next = !expandedMap[task.id];
    setExpandedMap((prev) => ({ ...prev, [task.id]: next }));
    if (next && !subtaskCache[task.id] && onLoadSubtasks) {
      const subs = await onLoadSubtasks(task.id);
      setSubtaskCache((prev) => ({ ...prev, [task.id]: subs || [] }));
    }
  };

  const submitQuickRow = async ({ asDraft = false, addAnother = false } = {}) => {
    if (!quickRow.title.trim() || quickSaving) return;
    setQuickSaving(true);
    try {
      const hasAssignee = Boolean(quickRow.assignedToId);
      const saveDraft = asDraft || !hasAssignee;
      const ok = await onQuickCreate({
        title: quickRow.title.trim(),
        assignedToId: hasAssignee ? Number(quickRow.assignedToId) : null,
        priority: quickRow.priority || 'MEDIUM',
        startDate: toLocalDateTimeIso(quickRow.startDate, false),
        dueDate: toLocalDateTimeIso(quickRow.dueDate, true),
        estimatedHours: quickRow.estimatedHours !== '' ? Number(quickRow.estimatedHours) : null,
        status: saveDraft ? 'DRAFT' : 'PENDING_APPROVAL',
      });
      if (ok === false) return;
      setQuickRow(EMPTY_QUICK_ROW);
      if (addAnother) {
        onSetQuickAddOpen(true);
        setTimeout(() => titleInputRef.current?.focus(), 40);
      } else {
        onSetQuickAddOpen(false);
      }
    } finally {
      setQuickSaving(false);
    }
  };

  const handleQuickKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      setQuickRow(EMPTY_QUICK_ROW);
      onSetQuickAddOpen(false);
    } else if (e.key === 'Enter' && e.shiftKey) {
      e.preventDefault();
      submitQuickRow({ asDraft: !quickRow.assignedToId, addAnother: true });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      submitQuickRow({ asDraft: !quickRow.assignedToId, addAnother: false });
    }
  };

  const allOnPageSelected = tasks.length > 0 && tasks.every((t) => selectedIds.has(t.id));

  return (
    <>
      <div className="cu-table-wrap">
        {/* Desktop Table */}
        <div className="cu-desktop-table-only cu-table-scroll">
          <table className="cu-table">
            <thead>
              <tr>
                {canManageTasks && (
                  <th style={{ width: 34 }}>
                    <input
                      type="checkbox"
                      checked={allOnPageSelected}
                      onChange={() => onSelectAllPage(tasks)}
                      aria-label="Select all tasks on page"
                    />
                  </th>
                )}
                <th style={{ width: 96 }}>ID</th>
                <th>Task Title</th>
                <th>Status</th>
                <th>Assignee</th>
                <th>Priority</th>
                <th>Start Date</th>
                <th>Due Date</th>
                <th>Progress</th>
                <th>Subtasks</th>
                {activeOptCols.map((c) => (
                  <th key={c.key}>{c.label}</th>
                ))}
                <th style={{ width: 64, textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={`sk-${i}`}>
                    <td colSpan={totalColSpan}>
                      <div className="cu-skeleton" style={{ width: '100%' }} />
                    </td>
                  </tr>
                ))
              ) : tasks.length === 0 && !quickAddOpen ? (
                <tr>
                  <td colSpan={totalColSpan} style={{ textAlign: 'center', padding: '28px 12px', color: '#64748B' }}>
                    No tasks match the current filters.
                  </td>
                </tr>
              ) : (
                groupedEntries.map((group) => {
                  const isCollapsed = Boolean(collapsedGroups[group.key]);
                  return (
                    <React.Fragment key={group.key}>
                      {group.label && (
                        <tr className="cu-group-header">
                          <td colSpan={totalColSpan}>
                            <button
                              type="button"
                              onClick={() =>
                                setCollapsedGroups((prev) => ({ ...prev, [group.key]: !prev[group.key] }))
                              }
                              style={{
                                border: 'none',
                                background: 'transparent',
                                padding: 0,
                                fontWeight: 600,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                              }}
                            >
                              <span>{isCollapsed ? '▸' : '▾'}</span>
                              <span>{group.label}</span>
                              <span className="cu-code-pill">{group.items.length}</span>
                            </button>
                          </td>
                        </tr>
                      )}
                      {!isCollapsed &&
                        group.items.map((task) => (
                          <TaskRow
                            key={task.id}
                            task={task}
                            isSelected={selectedIds.has(task.id)}
                            onToggleSelect={onToggleSelect}
                            isExpanded={Boolean(expandedMap[task.id])}
                            onToggleExpand={handleToggleExpand}
                            subtasksLoaded={Boolean(subtaskCache[task.id])}
                            subtasks={subtaskCache[task.id] || task.subtasks || []}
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
                    </React.Fragment>
                  );
                })
              )}

              {/* Inline Quick Add Row */}
              {canManageTasks && quickAddOpen && (
                <tr className="cu-quick-add-row">
                  <td />
                  <td>
                    <span className="cu-code-pill">NEW</span>
                  </td>
                  <td>
                    <input
                      ref={titleInputRef}
                      type="text"
                      className="cu-input"
                      style={{ width: '100%', height: 30 }}
                      placeholder="Task title (Enter to save, Shift+Enter for next, Esc to cancel)"
                      value={quickRow.title}
                      autoFocus
                      onChange={(e) => setQuickRow((p) => ({ ...p, title: e.target.value }))}
                      onKeyDown={handleQuickKeyDown}
                    />
                  </td>
                  <td>
                    <span className="cu-status-pill" style={{ background: '#F1F5F9', color: '#475569' }}>
                      {quickRow.assignedToId ? 'Pending' : 'Draft'}
                    </span>
                  </td>
                  <td>
                    <select
                      className="cu-select"
                      style={{ height: 30, fontSize: 12 }}
                      value={quickRow.assignedToId}
                      onChange={(e) => setQuickRow((p) => ({ ...p, assignedToId: e.target.value }))}
                      onKeyDown={handleQuickKeyDown}
                    >
                      <option value="">Unassigned (Draft)</option>
                      {eligibleAssignees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <select
                      className="cu-select"
                      style={{ height: 30, fontSize: 12 }}
                      value={quickRow.priority}
                      onChange={(e) => setQuickRow((p) => ({ ...p, priority: e.target.value }))}
                      onKeyDown={handleQuickKeyDown}
                    >
                      {PRIORITY_OPTIONS.map((p) => (
                        <option key={p.value} value={p.value}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input
                      type="date"
                      className="cu-input"
                      style={{ height: 30, fontSize: 12, width: 125 }}
                      value={quickRow.startDate}
                      onChange={(e) => setQuickRow((p) => ({ ...p, startDate: e.target.value }))}
                      onKeyDown={handleQuickKeyDown}
                    />
                  </td>
                  <td>
                    <input
                      type="date"
                      className="cu-input"
                      style={{ height: 30, fontSize: 12, width: 125 }}
                      value={quickRow.dueDate}
                      onChange={(e) => setQuickRow((p) => ({ ...p, dueDate: e.target.value }))}
                      onKeyDown={handleQuickKeyDown}
                    />
                  </td>
                  <td colSpan={2 + activeOptCols.length}>
                    <input
                      type="number"
                      min="0"
                      className="cu-input"
                      style={{ height: 30, fontSize: 12, width: 76 }}
                      placeholder="Est hrs"
                      value={quickRow.estimatedHours}
                      onChange={(e) => setQuickRow((p) => ({ ...p, estimatedHours: e.target.value }))}
                      onKeyDown={handleQuickKeyDown}
                    />
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className="cu-btn cu-btn-outline cu-btn-sm"
                        disabled={!quickRow.title.trim() || quickSaving}
                        onClick={() => submitQuickRow({ asDraft: true })}
                      >
                        Save Draft
                      </button>
                      {quickRow.assignedToId && (
                        <button
                          type="button"
                          className="cu-btn cu-btn-primary cu-btn-sm"
                          disabled={!quickRow.title.trim() || !quickRow.dueDate || quickSaving}
                          onClick={() => submitQuickRow({ asDraft: false })}
                          title={!quickRow.dueDate ? 'Due date required for immediate assignment' : 'Save and assign'}
                        >
                          Save & Assign
                        </button>
                      )}
                      <button
                        type="button"
                        className="cu-btn cu-btn-ghost cu-btn-sm"
                        disabled={!quickRow.title.trim() || quickSaving}
                        onClick={() => submitQuickRow({ asDraft: !quickRow.assignedToId, addAnother: true })}
                      >
                        + Another
                      </button>
                      <button
                        type="button"
                        className="cu-icon-btn"
                        aria-label="Cancel quick add"
                        onClick={() => {
                          setQuickRow(EMPTY_QUICK_ROW);
                          onSetQuickAddOpen(false);
                        }}
                      >
                        <FaTimes size={10} />
                      </button>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Card Presentation */}
        <div className="cu-mobile-cards-only" style={{ padding: 10 }}>
          {loading ? (
            <div className="cu-skeleton" style={{ height: 80 }} />
          ) : tasks.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 20, color: '#64748B', fontSize: 13 }}>
              No tasks match the current filters.
            </div>
          ) : (
            tasks.map((t) => {
              const st = STATUS_META_MAP[t.status] || { label: t.status, bg: '#F1F5F9', color: '#475569' };
              return (
                <div key={t.id} className="cu-mobile-task-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      {canManageTasks && (
                        <input
                          type="checkbox"
                          checked={selectedIds.has(t.id)}
                          onChange={() => onToggleSelect(t.id)}
                        />
                      )}
                      <span className="cu-code-pill">{t.taskCode}</span>
                    </div>
                    <span className="cu-status-pill" style={{ background: st.bg, color: st.color }}>
                      {st.label}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="cu-task-title-btn"
                    style={{ maxWidth: '100%', fontWeight: 600 }}
                    onClick={() => onOpenDrawer(t.id)}
                  >
                    {t.title}
                  </button>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#64748B' }}>
                    <span>{t.assignedTo || 'Unassigned'}</span>
                    <span>Due: {formatDisplayDate(t.dueDate)}</span>
                    <span>{t.progress || 0}%</span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Bottom + Add Task Trigger */}
        {canManageTasks && !quickAddOpen && (
          <button
            type="button"
            className="cu-quick-add-trigger"
            onClick={() => onSetQuickAddOpen(true)}
          >
            <FaPlus size={11} /> Add Task (inline quick entry)
          </button>
        )}

        {/* Server-Side Pagination */}
        <div className="cu-pagination">
          <div>
            Showing <strong>{tasks.length}</strong> of <strong>{totalElements}</strong> authorized tasks
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span>Rows:</span>
              <select
                className="cu-select"
                style={{ height: 28, fontSize: 12 }}
                value={pageSize}
                onChange={(e) => onPageSizeChange(Number(e.target.value))}
              >
                {[10, 25, 50].map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="cu-icon-btn"
                disabled={page <= 0}
                onClick={() => onPageChange(page - 1)}
                aria-label="Previous page"
              >
                <FaChevronLeft size={10} />
              </button>
              <span>
                Page <strong>{totalPages === 0 ? 0 : page + 1}</strong> of <strong>{totalPages}</strong>
              </span>
              <button
                type="button"
                className="cu-icon-btn"
                disabled={page + 1 >= totalPages}
                onClick={() => onPageChange(page + 1)}
                aria-label="Next page"
              >
                <FaChevronRight size={10} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Bulk Selection Action Bar */}
      {canManageTasks && selectedIds.size > 0 && (
        <div className="cu-bulk-bar">
          <div>
            <strong>{selectedIds.size}</strong> task{selectedIds.size > 1 ? 's' : ''} selected
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="cu-btn cu-btn-primary cu-btn-sm"
              onClick={onBulkAssignSelected}
            >
              <FaUserCheck size={11} /> Assign Selected
            </button>
            <button
              type="button"
              className="cu-btn cu-btn-outline cu-btn-sm"
              style={{ color: '#DC2626', background: '#fff' }}
              disabled={deleteBusy}
              onClick={onBulkDeleteSelected}
            >
              <FaTrash size={11} /> {deleteBusy ? 'Working…' : 'Delete Selected'}
            </button>
            {onBulkPermanentDeleteSelected && (
              <button
                type="button"
                className="cu-btn cu-btn-outline cu-btn-sm"
                style={{ color: '#fff', background: '#DC2626', borderColor: '#DC2626' }}
                disabled={deleteBusy}
                onClick={onBulkPermanentDeleteSelected}
              >
                <FaTrash size={11} /> {deleteBusy ? 'Deleting…' : 'Delete Permanently'}
              </button>
            )}
            <button
              type="button"
              className="cu-btn cu-btn-ghost cu-btn-sm"
              style={{ color: '#E5E7EB' }}
              onClick={onClearSelection}
            >
              Clear
            </button>
          </div>
        </div>
      )}
    </>
  );
}
