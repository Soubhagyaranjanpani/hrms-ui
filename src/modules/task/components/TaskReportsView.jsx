import React, { useState, useEffect, useCallback } from 'react';
import { FaDownload } from 'react-icons/fa';
import { taskApi } from '../api/taskApi';
import { toast } from '../../../components/Toast';

export default function TaskReportsView({ branches = [], departments = [] }) {
  const [branchId, setBranchId] = useState('ALL');
  const [departmentId, setDepartmentId] = useState('ALL');
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [downloading, setDownloading] = useState(false);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const data = await taskApi.getReports({
        branchId: branchId !== 'ALL' ? branchId : undefined,
        departmentId: departmentId !== 'ALL' ? departmentId : undefined,
      });
      setReport(data);
    } catch (err) {
      setLoadError(err.message || 'Unable to load reports');
      toast.error('Reports Error', err.message);
    } finally {
      setLoading(false);
    }
  }, [branchId, departmentId]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const handleExport = async () => {
    setDownloading(true);
    try {
      await taskApi.downloadReportsCsv({
        branchId: branchId !== 'ALL' ? branchId : undefined,
        departmentId: departmentId !== 'ALL' ? departmentId : undefined,
      });
    } catch (err) {
      toast.error('Export Failed', err.message);
    } finally {
      setDownloading(false);
    }
  };

  const deptRows = report?.departmentBreakdown || [];
  const empRows = report?.employeeWorkload || [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="cu-toolbar">
        <div className="cu-toolbar-left">
          <select
            className="cu-select"
            value={branchId}
            onChange={(e) => setBranchId(e.target.value)}
          >
            <option value="ALL">All Branches</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
          <select
            className="cu-select"
            value={departmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
          >
            <option value="ALL">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
        </div>
        <div className="cu-toolbar-right">
          <button
            type="button"
            className="cu-btn cu-btn-primary"
            disabled={downloading}
            onClick={handleExport}
          >
            <FaDownload size={11} /> {downloading ? 'Exporting…' : 'Export CSV Report'}
          </button>
        </div>
      </div>

      {loading ? (
        <div className="cu-card">
          <div className="cu-skeleton" style={{ height: 140 }} />
        </div>
      ) : loadError ? (
        <div className="cu-card" style={{ textAlign: 'center', padding: 24 }}>
          <div style={{ color: '#DC2626', fontSize: 13, marginBottom: 10 }}>{loadError}</div>
          <button type="button" className="cu-btn cu-btn-outline cu-btn-sm" onClick={loadReports}>
            Retry
          </button>
        </div>
      ) : (
        <>
          {/* Department Breakdown */}
          <div className="cu-card">
            <div className="cu-card-header">
              <h3 className="cu-card-title">Department-Wise Task Report</h3>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table className="cu-table">
                <thead>
                  <tr>
                    <th>Department</th>
                    <th>Total Tasks</th>
                    <th>In Progress</th>
                    <th>Completed</th>
                    <th>Overdue</th>
                    <th>Completion Rate</th>
                  </tr>
                </thead>
                <tbody>
                  {deptRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', color: '#64748B', padding: 18 }}>
                        No department data available
                      </td>
                    </tr>
                  ) : (
                    deptRows.map((d) => (
                      <tr key={d.departmentName}>
                        <td style={{ fontWeight: 600 }}>{d.departmentName}</td>
                        <td>{d.totalTasks}</td>
                        <td>{d.inProgressTasks}</td>
                        <td style={{ color: '#16A34A', fontWeight: 600 }}>{d.completedTasks}</td>
                        <td style={{ color: d.overdueTasks > 0 ? '#DC2626' : '#64748B' }}>{d.overdueTasks}</td>
                        <td><strong>{d.completionRate}%</strong></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Employee Workload Report */}
          <div className="cu-card">
            <div className="cu-card-header">
              <h3 className="cu-card-title">Employee-Wise Workload &amp; Completion Report</h3>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table className="cu-table">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Department</th>
                    <th>Total</th>
                    <th>Active</th>
                    <th>Pending Accept</th>
                    <th>In Review</th>
                    <th>Overdue</th>
                    <th>Completed</th>
                    <th>Est / Actual Hrs</th>
                  </tr>
                </thead>
                <tbody>
                  {empRows.length === 0 ? (
                    <tr>
                      <td colSpan={9} style={{ textAlign: 'center', color: '#64748B', padding: 18 }}>
                        No employee workload records found
                      </td>
                    </tr>
                  ) : (
                    empRows.map((e) => (
                      <tr key={e.employeeId}>
                        <td style={{ fontWeight: 600 }}>{e.employeeName}</td>
                        <td>{e.departmentName}</td>
                        <td>{e.totalAssigned}</td>
                        <td>{e.activeCount}</td>
                        <td>{e.pendingAcceptanceCount}</td>
                        <td>{e.inReviewCount}</td>
                        <td style={{ color: e.overdueCount > 0 ? '#DC2626' : '#64748B' }}>{e.overdueCount}</td>
                        <td style={{ color: '#16A34A', fontWeight: 600 }}>{e.completedCount}</td>
                        <td>{e.estimatedHours}h / {e.actualHours}h</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
