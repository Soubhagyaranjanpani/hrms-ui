import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  FaTimes, FaExternalLinkAlt, FaCheck, FaBan, FaUpload,
  FaPaperPlane, FaSitemap, FaCalendarAlt, FaUserTie, FaExclamationTriangle
} from 'react-icons/fa';
import { API_ENDPOINTS, getAuthHeaders, extractArray } from '../config/api.config';
import {
  getNormalizedRole,
  cleanPersonName,
  unwrapResponse,
  safeReadJson,
  parseApiError,
  isTaskOverdue,
  notifyTaskDataChanged,
} from './taskAccess';
import { getStoredUser, getMyOrgScope, isTaskAssignedToIds } from './taskScope';
import SubmissionsPanel, { SubmitWorkModal, reviewLatest } from './TaskSubmissions';
import { toast } from '../components/Toast';

const STATUS_META = {
  DRAFT:            { label: 'Draft',            bg: '#f1f5f9', color: '#475569' },
  PENDING_APPROVAL: { label: 'Pending Approval', bg: '#fef3c7', color: '#92400e' },
  IN_PROGRESS:      { label: 'In Progress',      bg: '#dbeafe', color: '#1e40af' },
  IN_REVIEW:        { label: 'In Review',        bg: '#fef3c7', color: '#92400e' },
  CHANGE_REQUESTED: { label: 'Change Requested', bg: '#fff7ed', color: '#c2410c' },
  COMPLETED:        { label: 'Completed',        bg: '#dcfce7', color: '#166534' },
  REJECTED:         { label: 'Rejected',         bg: '#fee2e2', color: '#991b1b' },
};

const PRIORITY_META = {
  CRITICAL: { label: 'Critical', bg: '#fee2e2', color: '#991b1b' },
  HIGH:     { label: 'High',     bg: '#fef2f2', color: '#dc2626' },
  MEDIUM:   { label: 'Medium',   bg: '#fef3c7', color: '#d97706' },
  LOW:      { label: 'Low',      bg: '#dcfce7', color: '#16a34a' },
};

const fmtDate = (v) => {
  if (!v) return '—';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return String(v).slice(0, 10);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

export default function TaskDetailDrawer({
  taskId,
  user,
  onClose,
  onOpenFullPage,
  onTaskUpdated,
}) {
  const currentUser = user || getStoredUser();
  const role = getNormalizedRole(currentUser);
  const isEmployee = role === 'Employee';
  const isManager = role === 'Manager';
  const isHr = role === 'Hr';
  const isAdmin = role === 'Admin';

  const [activeId, setActiveId] = useState(taskId);
  const [task, setTask] = useState(null);
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('overview');
  const [commentText, setCommentText] = useState('');
  const [busy, setBusy] = useState(false);
  const [showSubmitModal, setShowSubmitModal] = useState(false);

  useEffect(() => {
    setActiveId(taskId);
    setTab('overview');
  }, [taskId]);

  const loadTask = useCallback(async () => {
    if (!activeId) return;
    setLoading(true);
    setError('');
    try {
      const headers = getAuthHeaders();
      const [tRes, sRes] = await Promise.all([
        fetch(API_ENDPOINTS.GET_TASK_BY_ID(activeId), { headers }),
        fetch(API_ENDPOINTS.GET_TASK_SUBMISSIONS(activeId), { headers }),
      ]);
      const tJson = await safeReadJson(tRes);
      if (!tRes.ok) throw new Error(parseApiError(tRes, tJson, 'Failed to load task details'));
      const unwrapped = unwrapResponse(tJson);
      setTask(unwrapped && typeof unwrapped === 'object' ? unwrapped : null);
      if (sRes.ok) {
        const sJson = await safeReadJson(sRes);
        setSubmissions(extractArray(sJson));
      } else {
        setSubmissions([]);
      }
    } catch (err) {
      setError(err.message || 'Unable to load task details');
    } finally {
      setLoading(false);
    }
  }, [activeId]);

  useEffect(() => {
    loadTask();
  }, [loadTask]);

  useEffect(() => {
    const onEsc = (e) => {
      if (e.key === 'Escape' && !showSubmitModal) onClose?.();
    };
    document.addEventListener('keydown', onEsc);
    return () => document.removeEventListener('keydown', onEsc);
  }, [onClose, showSubmitModal]);

  const { myIds, myName } = useMemo(() => getMyOrgScope([], currentUser), [currentUser]);
  const isAssignee = useMemo(
    () => (task ? isTaskAssignedToIds(task, myIds, myName) : false),
    [task, myIds, myName]
  );

  const subtasks = Array.isArray(task?.subtasks) ? task.subtasks : [];
  const allSubtasksCompleted = subtasks.length === 0 || subtasks.every((s) => s.status === 'COMPLETED');

  const handleStatusUpdate = async (newStatus) => {
    if (!task || busy) return;
    if (newStatus === 'COMPLETED' && !allSubtasksCompleted) {
      toast.warning('Subtasks Pending', 'Complete all subtasks before marking this task complete.');
      return;
    }
    setBusy(true);
    try {
      if (task.status === 'IN_REVIEW' && (newStatus === 'COMPLETED' || newStatus === 'IN_PROGRESS')) {
        const reviewed = await reviewLatest(
          task.id,
          newStatus === 'COMPLETED',
          newStatus === 'COMPLETED' ? 'Approved' : 'Returned for updates'
        ).catch(() => false);
        if (!reviewed) {
          const res = await fetch(API_ENDPOINTS.UPDATE_TASK_STATUS, {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify({ taskId: task.id, status: newStatus }),
          });
          const data = await safeReadJson(res);
          if (!res.ok) throw new Error(parseApiError(res, data, 'Status update failed'));
        }
      } else {
        const res = await fetch(API_ENDPOINTS.UPDATE_TASK_STATUS, {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify({ taskId: task.id, status: newStatus }),
        });
        const data = await safeReadJson(res);
        if (!res.ok) throw new Error(parseApiError(res, data, 'Status update failed'));
      }
      toast.success('Updated', `Task moved to ${STATUS_META[newStatus]?.label || newStatus}`);
      notifyTaskDataChanged();
      await loadTask();
      onTaskUpdated?.();
    } catch (err) {
      toast.error('Error', err.message || 'Could not update status');
    } finally {
      setBusy(false);
    }
  };

  const handlePostComment = async (e) => {
    e.preventDefault();
    if (!commentText.trim() || !task || busy) return;
    setBusy(true);
    try {
      const res = await fetch(API_ENDPOINTS.ADD_COMMENT(task.id), {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ comment: commentText.trim() }),
      });
      const data = await safeReadJson(res);
      if (!res.ok) throw new Error(parseApiError(res, data, 'Failed to post comment'));
      setCommentText('');
      toast.success('Comment Added', 'Your comment has been posted');
      await loadTask();
    } catch (err) {
      toast.error('Error', err.message);
    } finally {
      setBusy(false);
    }
  };

  if (!taskId) return null;

  const stMeta = STATUS_META[task?.status] || { label: task?.status || '—', bg: '#f1f5f9', color: '#475569' };
  const prKey = String(task?.priority || 'MEDIUM').toUpperCase();
  const prMeta = PRIORITY_META[prKey] || PRIORITY_META.MEDIUM;
  const pct = Number(task?.progress || 0);
  const overdue = task ? isTaskOverdue(task) : false;

  const canAccept = !isHr && task?.status === 'PENDING_APPROVAL' && (isAssignee || isEmployee);
  const canSubmitWork = !isHr && (isAssignee || isEmployee) && ['IN_PROGRESS', 'CHANGE_REQUESTED'].includes(task?.status);
  const canReviewComplete = !isEmployee && !isHr && ['IN_REVIEW', 'IN_PROGRESS', 'CHANGE_REQUESTED'].includes(task?.status) && (isManager || isAdmin);

  return (
    <div className="tm-drawer-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Task Details">
      <div className="tm-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="tm-drawer-head">
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
              <span className="tm-id-badge">T-{String(activeId).padStart(3, '0')}</span>
              {task && (
                <>
                  <span className="tm-status-badge" style={{ background: stMeta.bg, color: stMeta.color }}>
                    <span className="tm-status-dot" />
                    {stMeta.label}
                  </span>
                  <span className="tm-status-badge" style={{ background: prMeta.bg, color: prMeta.color }}>
                    {prMeta.label}
                  </span>
                  {overdue && (
                    <span className="tm-status-badge" style={{ background: '#fee2e2', color: '#991b1b' }}>
                      Overdue
                    </span>
                  )}
                </>
              )}
            </div>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: '#1f2937' }}>
              {loading ? 'Loading task…' : task?.title || 'Task Details'}
            </h2>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            {onOpenFullPage && (
              <button
                type="button"
                className="tm-btn tm-btn-secondary tm-btn-sm"
                onClick={() => onOpenFullPage(activeId)}
                title="Open full workspace"
              >
                <FaExternalLinkAlt size={10} /> Full View
              </button>
            )}
            <button
              type="button"
              className="tm-icon-action"
              onClick={onClose}
              aria-label="Close details"
            >
              <FaTimes size={13} />
            </button>
          </div>
        </div>

        {task && (
          <div className="tm-drawer-tabs">
            <button
              type="button"
              className={`tm-drawer-tab ${tab === 'overview' ? 'active' : ''}`}
              onClick={() => setTab('overview')}
            >
              Overview
            </button>
            <button
              type="button"
              className={`tm-drawer-tab ${tab === 'subtasks' ? 'active' : ''}`}
              onClick={() => setTab('subtasks')}
            >
              Subtasks ({subtasks.length})
            </button>
            <button
              type="button"
              className={`tm-drawer-tab ${tab === 'updates' ? 'active' : ''}`}
              onClick={() => setTab('updates')}
            >
              Daily Updates ({submissions.length})
            </button>
          </div>
        )}

        <div className="tm-drawer-body">
          {loading ? (
            <div style={{ padding: 32, textAlign: 'center', color: 'var(--tm-text-muted)' }}>
              Loading task details…
            </div>
          ) : error ? (
            <div className="tm-alert tm-alert--danger">
              <div className="tm-alert-text">
                <FaExclamationTriangle size={13} />
                <span>{error}</span>
              </div>
              <button type="button" className="tm-btn tm-btn-secondary tm-btn-sm" onClick={loadTask}>
                Retry
              </button>
            </div>
          ) : !task ? (
            <div className="tm-table-empty">Task record unavailable.</div>
          ) : (
            <>
              {/* Quick Actions Strip */}
              {(canAccept || canSubmitWork || canReviewComplete) && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
                  {canAccept && (
                    <button
                      type="button"
                      className="tm-btn tm-btn-primary tm-btn-sm"
                      disabled={busy}
                      onClick={() => handleStatusUpdate('IN_PROGRESS')}
                    >
                      <FaCheck size={10} /> Accept &amp; Start
                    </button>
                  )}
                  {canSubmitWork && (
                    <button
                      type="button"
                      className="tm-btn tm-btn-primary tm-btn-sm"
                      disabled={busy}
                      onClick={() => setShowSubmitModal(true)}
                    >
                      <FaUpload size={10} /> Submit Daily Update
                    </button>
                  )}
                  {canReviewComplete && (
                    <>
                      <button
                        type="button"
                        className="tm-btn tm-btn-success tm-btn-sm"
                        disabled={busy || !allSubtasksCompleted}
                        onClick={() => handleStatusUpdate('COMPLETED')}
                        title={!allSubtasksCompleted ? 'Complete all subtasks first' : 'Mark completed'}
                      >
                        <FaCheck size={10} /> Approve / Complete
                      </button>
                      {task.status === 'IN_REVIEW' && (
                        <button
                          type="button"
                          className="tm-btn tm-btn-amber-outline tm-btn-sm"
                          disabled={busy}
                          onClick={() => handleStatusUpdate('IN_PROGRESS')}
                        >
                          <FaBan size={10} /> Request Revision
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}

              {task.hasApprovedLeaveOverlap && (
                <div className="tm-alert tm-alert--amber" style={{ marginBottom: 14 }}>
                  <div className="tm-alert-text" style={{ fontSize: 12.5 }}>
                    <FaExclamationTriangle size={12} />
                    <span>{task.approvedLeaveOverlapSummary || 'Assignee has approved leave overlapping this task.'}</span>
                  </div>
                </div>
              )}

              {tab === 'overview' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {/* Progress */}
                  <div style={{ padding: 12, borderRadius: 10, background: '#f8fafc', border: '1px solid var(--tm-border)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700, marginBottom: 6 }}>
                      <span>Completion Progress</span>
                      <span style={{ color: pct >= 100 ? '#15803d' : 'var(--tm-primary)' }}>{pct}%</span>
                    </div>
                    <div className="tm-progress-track">
                      <div className={`tm-progress-fill ${pct >= 100 ? 'tm-progress-fill--done' : ''}`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>

                  {/* Metadata Grid */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
                    <div style={{ padding: 10, borderRadius: 10, border: '1px solid var(--tm-border)' }}>
                      <div style={{ fontSize: 11, color: 'var(--tm-text-muted)', fontWeight: 600 }}>Assigned To</div>
                      <div style={{ fontSize: 13, fontWeight: 700, marginTop: 2, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <FaUserTie size={11} color="var(--tm-primary)" />
                        {cleanPersonName(task.assignedTo) || 'Unassigned'}
                      </div>
                    </div>
                    <div style={{ padding: 10, borderRadius: 10, border: '1px solid var(--tm-border)' }}>
                      <div style={{ fontSize: 11, color: 'var(--tm-text-muted)', fontWeight: 600 }}>Assigned By</div>
                      <div style={{ fontSize: 13, fontWeight: 700, marginTop: 2 }}>
                        {cleanPersonName(task.assignedBy || task.createdByName) || '—'}
                      </div>
                    </div>
                    <div style={{ padding: 10, borderRadius: 10, border: '1px solid var(--tm-border)' }}>
                      <div style={{ fontSize: 11, color: 'var(--tm-text-muted)', fontWeight: 600 }}>Start / Due Date</div>
                      <div style={{ fontSize: 13, fontWeight: 600, marginTop: 2, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <FaCalendarAlt size={11} color="var(--tm-primary)" />
                        {fmtDate(task.startDate)} → {fmtDate(task.dueDate)}
                      </div>
                    </div>
                    <div style={{ padding: 10, borderRadius: 10, border: '1px solid var(--tm-border)' }}>
                      <div style={{ fontSize: 11, color: 'var(--tm-text-muted)', fontWeight: 600 }}>Branch / Department</div>
                      <div style={{ fontSize: 13, fontWeight: 600, marginTop: 2 }}>
                        {task.branchName || '—'} · {task.department || task.departmentName || '—'}
                      </div>
                    </div>
                  </div>

                  {/* Description */}
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--tm-text-secondary)', marginBottom: 4 }}>
                      Description
                    </div>
                    <div style={{ padding: 12, borderRadius: 10, border: '1px solid var(--tm-border)', fontSize: 13, color: 'var(--tm-text-primary)', whiteSpace: 'pre-wrap' }}>
                      {task.description || 'No description provided.'}
                    </div>
                  </div>

                  {/* Comments */}
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--tm-text-secondary)', marginBottom: 6 }}>
                      Comments ({Array.isArray(task.comments) ? task.comments.length : 0})
                    </div>
                    <form onSubmit={handlePostComment} style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
                      <input
                        type="text"
                        className="tm-input"
                        style={{ flex: 1 }}
                        placeholder="Add a comment…"
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                      />
                      <button type="submit" className="tm-btn tm-btn-primary tm-btn-sm" disabled={busy || !commentText.trim()}>
                        <FaPaperPlane size={10} /> Post
                      </button>
                    </form>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {(task.comments || []).slice(0, 6).map((c, idx) => (
                        <div key={c.id || idx} style={{ padding: '8px 12px', borderRadius: 8, background: '#f8fafc', border: '1px solid var(--tm-border)', fontSize: 12.5 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                            <strong>{cleanPersonName(c.author || c.authorName || c.employeeName || 'User')}</strong>
                            <span style={{ color: 'var(--tm-text-muted)', fontSize: 11 }}>{fmtDate(c.createdAt)}</span>
                          </div>
                          <div>{c.comment || c.text}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {tab === 'subtasks' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {subtasks.length === 0 ? (
                    <div className="tm-table-empty" style={{ padding: 24 }}>
                      No subtasks created for this task.
                    </div>
                  ) : (
                    subtasks.map((st) => {
                      const sm = STATUS_META[st.status] || { label: st.status, bg: '#f1f5f9', color: '#475569' };
                      return (
                        <div
                          key={st.id}
                          onClick={() => setActiveId(st.id)}
                          style={{
                            padding: '10px 12px',
                            borderRadius: 10,
                            border: '1px solid var(--tm-border)',
                            cursor: 'pointer',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 10,
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                              <FaSitemap size={11} color="var(--tm-primary)" />
                              <span>T-{String(st.id).padStart(3, '0')} · {st.title}</span>
                            </div>
                            <div style={{ fontSize: 11.5, color: 'var(--tm-text-muted)', marginTop: 2 }}>
                              {cleanPersonName(st.assignedTo) || 'Unassigned'} · Due {fmtDate(st.dueDate)} · {st.progress || 0}%
                            </div>
                          </div>
                          <span className="tm-status-badge" style={{ background: sm.bg, color: sm.color }}>
                            {sm.label}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {tab === 'updates' && (
                <SubmissionsPanel
                  task={task}
                  isManager={!isEmployee && !isHr}
                  isAssignee={isAssignee && !isHr}
                  onChanged={() => {
                    loadTask();
                    onTaskUpdated?.();
                  }}
                />
              )}
            </>
          )}
        </div>
      </div>

      {showSubmitModal && task && (
        <SubmitWorkModal
          task={task}
          submissions={submissions}
          onClose={() => setShowSubmitModal(false)}
          onDone={() => {
            setShowSubmitModal(false);
            loadTask();
            onTaskUpdated?.();
          }}
        />
      )}
    </div>
  );
}
