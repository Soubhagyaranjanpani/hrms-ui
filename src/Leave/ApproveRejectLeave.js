import React, { useState, useEffect, useCallback } from 'react';
import { FaSearch, FaTimes } from 'react-icons/fa';
import axios from 'axios';
import { toast } from '../components/Toast';
import LoadingSpinner from '../components/LoadingSpinner';
import {
  LEAVE_API,
  getLeaveAuthHeaders,
  getNormalizedLeaveRole,
  unwrapApiData,
  extractApiErrorMessage,
} from './leaveApi';
import { LeaveApprovalModal, ScopedLeaveTable } from './LeaveTeamPanels';

const ApproveRejectLeave = ({ user }) => {
  const role = getNormalizedLeaveRole(user);
  const isAuthorized = role === 'MANAGER' || role === 'HR' || role === 'ADMIN';
  const isReadOnlyAdmin = role === 'ADMIN';

  const [viewMode, setViewMode] = useState('queue'); // 'queue' | 'all'
  const [leaves, setLeaves] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [otherStagePendingCount, setOtherStagePendingCount] = useState(0);
  const [page, setPage] = useState(0);
  const [size] = useState(5);

  const [modalState, setModalState] = useState({
    open: false,
    type: null,
    leave: null,
    remarks: '',
    submitting: false,
  });

  const fetchLeaves = useCallback(async () => {
    if (!isAuthorized) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const headers = getLeaveAuthHeaders();
      if (isReadOnlyAdmin) {
        const res = await axios.get(LEAVE_API.LEAVE_OVERVIEW, { headers, params: { page: 1, size: 100 } });
        const ov = unwrapApiData(res.data);
        setLeaves(Array.isArray(ov?.items) ? ov.items : []);
      } else if (viewMode === 'queue') {
        const res = await axios.get(LEAVE_API.PENDING_APPROVALS, { headers });
        const data = unwrapApiData(res.data);
        const queueItems = Array.isArray(data) ? data : [];
        setLeaves(queueItems);
        if (queueItems.length === 0) {
          if (role === 'MANAGER') {
            const teamRes = await axios.get(LEAVE_API.GET_TEAM_LEAVES, { headers }).catch(() => null);
            const teamData = teamRes ? unwrapApiData(teamRes.data) : [];
            const pendingCount = Array.isArray(teamData)
              ? teamData.filter((l) => l.status === 'PENDING' || l.status === 'PENDING_L2').length
              : 0;
            setOtherStagePendingCount(pendingCount);
          } else if (role === 'HR') {
            const ovRes = await axios
              .get(LEAVE_API.LEAVE_OVERVIEW, { headers, params: { page: 1, size: 100 } })
              .catch(() => null);
            const ovData = ovRes ? unwrapApiData(ovRes.data) : null;
            const summaryPending = Number(ovData?.summary?.pending || 0);
            setOtherStagePendingCount(summaryPending);
          } else {
            setOtherStagePendingCount(0);
          }
        } else {
          setOtherStagePendingCount(0);
        }
      } else if (role === 'MANAGER') {
        const res = await axios.get(LEAVE_API.GET_TEAM_LEAVES, { headers });
        const data = unwrapApiData(res.data);
        setLeaves(Array.isArray(data) ? data : []);
      } else {
        const res = await axios.get(LEAVE_API.LEAVE_OVERVIEW, { headers, params: { page: 1, size: 100 } });
        const ov = unwrapApiData(res.data);
        setLeaves(Array.isArray(ov?.items) ? ov.items : []);
      }
    } catch (error) {
      toast.error('Error', extractApiErrorMessage(error, 'Failed to load approval requests'));
      setLeaves([]);
    } finally {
      setLoading(false);
    }
  }, [isAuthorized, isReadOnlyAdmin, role, viewMode]);

  useEffect(() => {
    fetchLeaves();
  }, [fetchLeaves]);

  if (!isAuthorized) {
    return (
      <div className="emp-root" style={{ padding: '40px' }}>
        <div style={{ textAlign: 'center', padding: '50px 20px', background: '#fff', borderRadius: '18px' }}>
          <div style={{ fontSize: '42px', marginBottom: '12px' }}>🔒</div>
          <h2>Access Denied</h2>
          <p style={{ color: 'var(--text-muted)' }}>
            Leave approvals are only accessible to authorized Managers and HR reviewers.
          </p>
        </div>
      </div>
    );
  }

  const filtered = leaves.filter((l) => {
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase();
    return (
      (l.employeeName || '').toLowerCase().includes(q) ||
      (l.leaveType || '').toLowerCase().includes(q) ||
      (l.reason || '').toLowerCase().includes(q)
    );
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / size));
  const safePage = Math.min(page, totalPages - 1);
  const paginated = filtered.slice(safePage * size, safePage * size + size);

  const handleConfirm = async () => {
    if (!modalState.leave) return;
    if (modalState.type === 'reject' && !modalState.remarks.trim()) {
      toast.warning('Validation', 'Rejection reason is required');
      return;
    }

    setModalState((prev) => ({ ...prev, submitting: true }));
    try {
      const url = modalState.type === 'approve' ? LEAVE_API.APPROVE_LEAVE : LEAVE_API.REJECT_LEAVE;
      const res = await axios.post(
        url,
        {
          leaveId: modalState.leave.leaveId,
          remarks: modalState.remarks.trim(),
        },
        { headers: getLeaveAuthHeaders() }
      );
      const msg = res.data?.message || unwrapApiData(res.data) || 'Decision recorded';
      toast.success('Success', typeof msg === 'string' ? msg : 'Decision recorded');
      setModalState({ open: false, type: null, leave: null, remarks: '', submitting: false });
      window.dispatchEvent(new Event('hrms_leave_updated'));
      await fetchLeaves();
    } catch (error) {
      toast.error('Error', extractApiErrorMessage(error, 'Failed to process request'));
      setModalState((prev) => ({ ...prev, submitting: false }));
    }
  };

  if (loading && leaves.length === 0) {
    return <LoadingSpinner message="Loading leave approval queue..." />;
  }

  return (
    <div className="emp-root">
      <div className="emp-header" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 className="emp-title">
            {role === 'HR'
              ? 'HR Leave Approval (Step 2 — Final)'
              : role === 'MANAGER'
              ? 'Manager Leave Approval (Step 1)'
              : 'Company Leave Overview (Read-Only)'}
          </h1>
          <p className="emp-subtitle">
            {isReadOnlyAdmin
              ? 'Admin overview is read-only for leave approvals'
              : role === 'MANAGER'
              ? 'Workflow: Employee 2-level (Manager → HR) • HR leave 1-level (Manager Final)'
              : 'Workflow: Employee Step 2 Final • Manager leave 1-level (HR Final) — updates balance & Attendance'}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
          {!isReadOnlyAdmin && (
            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                type="button"
                className={viewMode === 'queue' ? 'emp-add-btn' : 'emp-back-btn'}
                onClick={() => {
                  setViewMode('queue');
                  setPage(0);
                }}
              >
                My Queue
              </button>
              <button
                type="button"
                className={viewMode === 'all' ? 'emp-add-btn' : 'emp-back-btn'}
                onClick={() => {
                  setViewMode('all');
                  setPage(0);
                }}
              >
                {role === 'MANAGER' ? 'All Team Requests' : 'All Scoped Leaves'}
              </button>
            </div>
          )}

          <div className="emp-search-wrap" style={{ width: '220px' }}>
            <FaSearch className="emp-search-icon" size={12} />
            <input
              className="emp-search-input"
              type="text"
              placeholder="Search employee or type..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setPage(0);
              }}
            />
            {searchTerm && (
              <button className="emp-search-clear" onClick={() => setSearchTerm('')}>
                <FaTimes size={11} />
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="emp-table-card">
        {viewMode === 'queue' && leaves.length === 0 && otherStagePendingCount > 0 && (
          <div
            style={{
              background: '#fef3c7',
              borderBottom: '1px solid #fde68a',
              color: '#92400e',
              padding: '10px 16px',
              fontSize: '13px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '8px',
            }}
          >
            <span>
              <strong>{otherStagePendingCount} pending leave request(s)</strong> are currently at another approval
              stage or assigned to a different reviewer within your scope.
            </span>
            <button
              type="button"
              className="emp-back-btn"
              onClick={() => {
                setViewMode('all');
                setPage(0);
              }}
            >
              {role === 'MANAGER' ? 'View All Team Requests' : 'View All Scoped Leaves'}
            </button>
          </div>
        )}
        <ScopedLeaveTable
          leaves={paginated}
          showOrgCols={role === 'HR' || role === 'ADMIN'}
          allowActions={!isReadOnlyAdmin}
          disablePagination
          onOpenAction={(type, leave) => setModalState({ open: true, type, leave, remarks: '', submitting: false })}
          emptyTitle={isReadOnlyAdmin ? 'No leave requests found' : 'No matching leave requests'}
          emptySubtitle={isReadOnlyAdmin ? 'No employee leaves recorded' : 'Requests routed to your approval stage appear here'}
        />

        {totalPages > 1 && (
          <div className="emp-pagination">
            <span className="emp-page-info">
              Showing {safePage * size + 1}–{Math.min((safePage + 1) * size, filtered.length)} of {filtered.length}
            </span>
            <div className="emp-page-controls">
              <button
                className="emp-page-btn"
                disabled={safePage === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
              >
                ← Prev
              </button>
              <button
                className="emp-page-btn"
                disabled={safePage + 1 >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              >
                Next →
              </button>
            </div>
          </div>
        )}
      </div>

      <LeaveApprovalModal
        open={modalState.open}
        type={modalState.type}
        leave={modalState.leave}
        remarks={modalState.remarks}
        onRemarksChange={(remarks) => setModalState((prev) => ({ ...prev, remarks }))}
        submitting={modalState.submitting}
        onClose={() => setModalState({ open: false, type: null, leave: null, remarks: '', submitting: false })}
        onConfirm={handleConfirm}
      />
    </div>
  );
};

export default ApproveRejectLeave;
