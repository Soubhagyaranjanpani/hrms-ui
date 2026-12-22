import React from 'react';
import { FaSort, FaSortUp, FaSortDown, FaStar, FaUserTie } from 'react-icons/fa';
import ProgressBar from './ProgressBar';
import Pagination from './Pagination';
import { LoadingSkeleton, EmptyState } from './StateViews';
import { cleanPersonName } from '../../../../Task/taskAccess';

const COLUMNS = [
  { key: 'name', label: 'Manager', sortable: true },
  { key: 'own', label: 'Own Tasks', sortable: false },
  { key: 'teamCompletionRate', label: 'Team Completion', sortable: true },
  { key: 'teamDeadlineComplianceRate', label: 'Team On-Time', sortable: true },
  { key: 'teamAvgApprovedProgress', label: 'Team Progress', sortable: true },
  { key: 'pendingReviewWorkload', label: 'Review Queue', sortable: true },
  { key: 'avgReviewTurnaroundHours', label: 'Avg Turnaround', sortable: true },
  { key: 'performance', label: 'Manager Score', sortable: true },
];

export default function ManagerPerformanceTable({
  pageData,
  loading = false,
  sort = 'performance,desc',
  onSortChange,
  onPageChange,
  onSizeChange,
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
    return <LoadingSkeleton rows={5} height={44} />;
  }

  if (!loading && rows.length === 0) {
    return (
      <EmptyState
        title="No manager performance data available"
        message="No managers match the current filters or have assigned/team task activity."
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
            {rows.map((mgr) => {
              const name = cleanPersonName(mgr.managerName) || `Manager #${mgr.managerId}`;
              const hasScore = mgr.hasEvaluationData && mgr.compositeScore != null;
              return (
                <tr key={mgr.managerId}>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, color: '#111827' }}>
                      <FaUserTie size={11} color="#DC2626" />
                      <span>{name}</span>
                    </div>
                    <div style={{ fontSize: 11.5, color: '#64748B' }}>
                      {[mgr.departmentName, mgr.branchName, `${mgr.teamSize} report${mgr.teamSize === 1 ? '' : 's'}`]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </td>
                  <td>
                    {mgr.ownEligibleTasks > 0 ? (
                      <div>
                        <strong>{mgr.ownCompletionRate != null ? `${mgr.ownCompletionRate}%` : '—'}</strong>
                        <div style={{ fontSize: 11, color: '#64748B' }}>
                          {mgr.ownCompletedTasks}/{mgr.ownEligibleTasks} done
                        </div>
                      </div>
                    ) : (
                      <span style={{ color: '#94A3B8', fontSize: 12 }}>No own tasks</span>
                    )}
                  </td>
                  <td>
                    {mgr.teamEligibleTasks > 0 ? (
                      <div>
                        <strong>{mgr.teamCompletionRate != null ? `${mgr.teamCompletionRate}%` : '—'}</strong>
                        <div style={{ fontSize: 11, color: '#64748B' }}>
                          {mgr.teamCompletedTasks}/{mgr.teamEligibleTasks} · {mgr.teamOverdueTasks} overdue
                        </div>
                      </div>
                    ) : (
                      <span style={{ color: '#94A3B8', fontSize: 12 }}>No team tasks</span>
                    )}
                  </td>
                  <td>
                    {mgr.teamDeadlineComplianceRate != null ? (
                      <span style={{ fontWeight: 600, color: mgr.teamDeadlineComplianceRate >= 80 ? '#16A34A' : '#D97706' }}>
                        {mgr.teamDeadlineComplianceRate}%
                      </span>
                    ) : (
                      <span style={{ color: '#94A3B8', fontSize: 12 }}>—</span>
                    )}
                  </td>
                  <td style={{ minWidth: 135 }}>
                    {mgr.teamAvgApprovedProgress != null ? (
                      <ProgressBar value={mgr.teamAvgApprovedProgress} />
                    ) : (
                      <span style={{ color: '#94A3B8', fontSize: 12 }}>—</span>
                    )}
                  </td>
                  <td>
                    <span
                      className="cu-status-pill"
                      style={{
                        background: mgr.pendingReviewWorkload > 0 ? '#FEF3C7' : '#F1F5F9',
                        color: mgr.pendingReviewWorkload > 0 ? '#92400E' : '#475569',
                      }}
                    >
                      {mgr.pendingReviewWorkload} pending
                    </span>
                    <div style={{ fontSize: 11, color: '#64748B', marginTop: 2 }}>
                      {mgr.reviewedSubmissionsCount} reviewed
                    </div>
                  </td>
                  <td>
                    {mgr.avgReviewTurnaroundHours != null ? (
                      <span style={{ fontWeight: 600, color: mgr.avgReviewTurnaroundHours <= 24 ? '#16A34A' : '#D97706' }}>
                        {mgr.avgReviewTurnaroundHours}h
                      </span>
                    ) : (
                      <span style={{ color: '#94A3B8', fontSize: 12 }}>—</span>
                    )}
                  </td>
                  <td>
                    {hasScore ? (
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <span
                          className="cu-status-pill"
                          style={{
                            background: mgr.compositeScore >= 80 ? '#DCFCE7' : mgr.compositeScore >= 60 ? '#DBEAFE' : '#FEF3C7',
                            color: mgr.compositeScore >= 80 ? '#166534' : mgr.compositeScore >= 60 ? '#1E40AF' : '#92400E',
                          }}
                        >
                          {mgr.compositeScore}%
                        </span>
                        {mgr.derivedRatingOutOf5 != null && (
                          <span style={{ fontSize: 11.5, color: '#475569', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                            <FaStar size={10} color="#F59E0B" /> {Number(mgr.derivedRatingOutOf5).toFixed(1)}
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="cu-status-pill" style={{ background: '#F1F5F9', color: '#64748B' }}>
                        Insufficient Data
                      </span>
                    )}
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
        label="managers"
      />
    </div>
  );
}
