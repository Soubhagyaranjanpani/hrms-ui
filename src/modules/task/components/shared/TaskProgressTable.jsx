import React from 'react';
import { FaSort, FaSortUp, FaSortDown, FaSitemap, FaExclamationTriangle } from 'react-icons/fa';
import ProgressBar from './ProgressBar';
import Pagination from './Pagination';
import { LoadingSkeleton, EmptyState } from './StateViews';
import { STATUS_META_MAP, PRIORITY_META_MAP, formatDisplayDate } from '../../utils/taskUiHelpers';
import { cleanPersonName } from '../../../../Task/taskAccess';

const COLUMNS = [
  { key: 'title', label: 'Task', sortable: true },
  { key: 'assignee', label: 'Assignee / Manager', sortable: false },
  { key: 'status', label: 'Status', sortable: true },
  { key: 'priority', label: 'Priority', sortable: true },
  { key: 'approvedProgress', label: 'Approved Progress', sortable: true },
  { key: 'reports', label: 'Daily Reports', sortable: false },
  { key: 'dueDate', label: 'Due Date', sortable: true },
  { key: 'updatedAt', label: 'Last Updated', sortable: true },
];

export default function TaskProgressTable({
  pageData,
  loading = false,
  sort = 'updatedAt,desc',
  onSortChange,
  onPageChange,
  onSizeChange,
  onOpenTask,
}) {
  const rows = pageData?.content || [];
  const [sortField, sortDir] = String(sort || 'updatedAt,desc').split(',');

  const toggleSort = (key) => {
    if (!onSortChange) return;
    const nextDir = sortField === key && sortDir === 'desc' ? 'asc' : 'desc';
    onSortChange(`${key},${nextDir}`);
  };

  const renderSortIcon = (key) => {
    if (sortField !== key) return <FaSort size={10} style={{ opacity: 0.35 }} />;
    return sortDir === 'asc' ? <FaSortUp size={10} /> : <FaSortDown size={10} />;
  };

  if (loading && rows.length === 0) {
    return <LoadingSkeleton rows={6} height={44} />;
  }

  if (!loading && rows.length === 0) {
    return (
      <EmptyState
        title="No matching task progress records"
        message="Try adjusting your filters or clearing the search query."
      />
    );
  }

  return (
    <div className="cu-table-wrap">
      <div className="cu-table-scroll">
        <table className="cu-table">
          <thead>
            <tr>
              {COLUMNS.map((col) => (
                <th key={col.key}>
                  {col.sortable ? (
                    <button
                      type="button"
                      onClick={() => toggleSort(col.key)}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        padding: 0,
                        font: 'inherit',
                        color: 'inherit',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        cursor: 'pointer',
                      }}
                    >
                      <span>{col.label}</span>
                      {renderSortIcon(col.key)}
                    </button>
                  ) : (
                    col.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const st = STATUS_META_MAP[row.status] || { label: row.status, bg: '#F1F5F9', color: '#475569' };
              const pr = PRIORITY_META_MAP[row.priority] || { label: row.priority || 'MEDIUM', bg: '#F1F5F9', color: '#475569' };
              return (
                <tr key={row.id}>
                  <td>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <button
                        type="button"
                        className="cu-task-title-btn"
                        onClick={() => onOpenTask && onOpenTask(row.id)}
                      >
                        <span className="cu-code-pill" style={{ marginRight: 6 }}>{row.taskCode}</span>
                        {row.title}
                      </button>
                      <div style={{ fontSize: 11.5, color: '#64748B', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        {row.departmentName && <span>{row.departmentName}</span>}
                        {row.branchName && <span>· {row.branchName}</span>}
                        {row.subtaskCount > 0 && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                            <FaSitemap size={10} /> {row.completedSubtaskCount}/{row.subtaskCount} subtasks
                          </span>
                        )}
                      </div>
                    </div>
                  </td>
                  <td>
                    <div style={{ fontWeight: 500, color: '#111827' }}>
                      {cleanPersonName(row.assignedToName) || 'Unassigned'}
                    </div>
                    {row.managerName && (
                      <div style={{ fontSize: 11.5, color: '#64748B' }}>
                        Mgr: {cleanPersonName(row.managerName)}
                      </div>
                    )}
                  </td>
                  <td>
                    <span className="cu-status-pill" style={{ background: st.bg, color: st.color }}>
                      {st.label}
                    </span>
                  </td>
                  <td>
                    <span className="cu-priority-pill" style={{ background: pr.bg, color: pr.color }}>
                      {pr.label}
                    </span>
                  </td>
                  <td style={{ minWidth: 150 }}>
                    <ProgressBar value={row.approvedProgress} reportedValue={row.reportedProgress} />
                    {row.reportedProgress > row.approvedProgress && (
                      <div style={{ fontSize: 10.5, color: '#D97706', marginTop: 2 }}>
                        Reported {row.reportedProgress}% (pending approval)
                      </div>
                    )}
                  </td>
                  <td>
                    <div style={{ fontSize: 12, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <span style={{ color: '#16A34A', fontWeight: 600 }}>{row.approvedReportsCount} approved</span>
                      {row.pendingReportsCount > 0 && (
                        <span style={{ color: '#D97706', fontWeight: 600 }}>· {row.pendingReportsCount} pending</span>
                      )}
                      {row.rejectedReportsCount > 0 && (
                        <span style={{ color: '#DC2626' }}>· {row.rejectedReportsCount} returned</span>
                      )}
                    </div>
                  </td>
                  <td>
                    <span style={{ color: row.overdue ? '#DC2626' : '#374151', fontWeight: row.overdue ? 600 : 400, whiteSpace: 'nowrap' }}>
                      {row.overdue && <FaExclamationTriangle size={10} style={{ marginRight: 4 }} />}
                      {formatDisplayDate(row.dueDate)}
                    </span>
                  </td>
                  <td style={{ color: '#64748B', whiteSpace: 'nowrap', fontSize: 12 }}>
                    {formatDisplayDate(row.updatedAt)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <Pagination
        page={pageData?.page ?? 0}
        size={pageData?.size ?? 10}
        totalElements={pageData?.totalElements ?? 0}
        totalPages={pageData?.totalPages ?? 0}
        onPageChange={onPageChange}
        onSizeChange={onSizeChange}
        label="tasks"
      />
    </div>
  );
}
