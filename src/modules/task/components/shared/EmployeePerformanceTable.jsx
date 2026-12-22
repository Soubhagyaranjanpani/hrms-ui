import React from 'react';
import { FaSort, FaSortUp, FaSortDown, FaStar, FaEye } from 'react-icons/fa';
import ProgressBar from './ProgressBar';
import Pagination from './Pagination';
import { LoadingSkeleton, EmptyState } from './StateViews';
import { cleanPersonName } from '../../../../Task/taskAccess';

const COLUMNS = [
  { key: 'name', label: 'Employee', sortable: true },
  { key: 'completionRate', label: 'Completion', sortable: true },
  { key: 'onTimeDeliveryRate', label: 'On-Time', sortable: true },
  { key: 'avgApprovedProgress', label: 'Approved Progress', sortable: true },
  { key: 'reports', label: 'Daily Reports', sortable: false },
  { key: 'overdueTasks', label: 'Overdue', sortable: true },
  { key: 'performance', label: 'Performance Score', sortable: true },
  { key: 'action', label: 'Details', sortable: false },
];

export default function EmployeePerformanceTable({
  pageData,
  loading = false,
  sort = 'performance,desc',
  onSortChange,
  onPageChange,
  onSizeChange,
  onSelectEmployee,
}) {
  const rows = pageData?.content || [];
  const [sortField, sortDir] = String(sort || 'performance,desc').split(',');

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
        title="No performance data available"
        message="No employees match the current filters or have task records in this scope."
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
            {rows.map((emp) => {
              const name = cleanPersonName(emp.employeeName) || `Employee #${emp.employeeId}`;
              const hasScore = emp.hasEvaluationData && emp.compositeScore != null;
              return (
                <tr key={emp.employeeId}>
                  <td>
                    <div style={{ fontWeight: 600, color: '#111827' }}>{name}</div>
                    <div style={{ fontSize: 11.5, color: '#64748B' }}>
                      {[emp.departmentName, emp.branchName, emp.roleName].filter(Boolean).join(' · ') || '—'}
                    </div>
                  </td>
                  <td>
                    {emp.eligibleTasks > 0 ? (
                      <div>
                        <strong>{emp.taskCompletionRate != null ? `${emp.taskCompletionRate}%` : '—'}</strong>
                        <div style={{ fontSize: 11, color: '#64748B' }}>
                          {emp.completedTasks}/{emp.eligibleTasks} tasks
                        </div>
                      </div>
                    ) : (
                      <span style={{ color: '#94A3B8', fontSize: 12 }}>No tasks</span>
                    )}
                  </td>
                  <td>
                    {emp.onTimeDeliveryRate != null ? (
                      <span style={{ fontWeight: 600, color: emp.onTimeDeliveryRate >= 80 ? '#16A34A' : '#D97706' }}>
                        {emp.onTimeDeliveryRate}%
                      </span>
                    ) : (
                      <span style={{ color: '#94A3B8', fontSize: 12 }}>—</span>
                    )}
                  </td>
                  <td style={{ minWidth: 135 }}>
                    {emp.avgApprovedProgress != null ? (
                      <ProgressBar value={emp.avgApprovedProgress} />
                    ) : (
                      <span style={{ color: '#94A3B8', fontSize: 12 }}>—</span>
                    )}
                  </td>
                  <td>
                    <div style={{ fontSize: 12 }}>
                      <span style={{ color: '#16A34A', fontWeight: 600 }}>{emp.dailyReportsApproved} approved</span>
                      {emp.pendingReportReviews > 0 && (
                        <span style={{ color: '#D97706' }}> · {emp.pendingReportReviews} pending</span>
                      )}
                      {emp.revisionRequestsCount > 0 && (
                        <span style={{ color: '#DC2626' }}> · {emp.revisionRequestsCount} rev.</span>
                      )}
                    </div>
                  </td>
                  <td>
                    <span style={{ color: emp.overdueTasks > 0 ? '#DC2626' : '#64748B', fontWeight: emp.overdueTasks > 0 ? 600 : 400 }}>
                      {emp.overdueTasks}
                    </span>
                  </td>
                  <td>
                    {hasScore ? (
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <span
                          className="cu-status-pill"
                          style={{
                            background: emp.compositeScore >= 80 ? '#DCFCE7' : emp.compositeScore >= 60 ? '#DBEAFE' : '#FEF3C7',
                            color: emp.compositeScore >= 80 ? '#166534' : emp.compositeScore >= 60 ? '#1E40AF' : '#92400E',
                          }}
                        >
                          {emp.compositeScore}%
                        </span>
                        {emp.derivedRatingOutOf5 != null && (
                          <span style={{ fontSize: 11.5, color: '#475569', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                            <FaStar size={10} color="#F59E0B" /> {Number(emp.derivedRatingOutOf5).toFixed(1)}
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="cu-status-pill" style={{ background: '#F1F5F9', color: '#64748B' }}>
                        Insufficient Data
                      </span>
                    )}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="cu-btn cu-btn-outline cu-btn-sm"
                      onClick={() => onSelectEmployee && onSelectEmployee(emp.employeeId)}
                    >
                      <FaEye size={11} /> Inspect
                    </button>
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
        label="employees"
      />
    </div>
  );
}
