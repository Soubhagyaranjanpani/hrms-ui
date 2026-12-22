import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  FaTimes, FaCheck, FaBan, FaUpload, FaPaperPlane, FaSitemap,
  FaExclamationTriangle, FaPlus, FaTrash, FaCheckSquare, FaRegSquare,
  FaCalendarAlt, FaUserTie, FaLock
} from 'react-icons/fa';
import { taskApi } from '../api/taskApi';
import {
  STATUS_META_MAP,
  PRIORITY_OPTIONS,
  PRIORITY_META_MAP,
  getRoleCapabilities,
  flattenEligibleAssignees,
  formatDisplayDate,
  toDateInputVal,
  toLocalDateTimeIso,
} from '../utils/taskUiHelpers';
import { getStoredUser, getMyOrgScope, isTaskAssignedToIds } from '../../../Task/taskScope';
import { cleanPersonName } from '../../../Task/taskAccess';
import SubmissionsPanel from '../../../Task/TaskSubmissions';
import FinalSubmissionModal from './FinalSubmissionModal';
import DailyReportForm from './DailyReportForm';
import { toast } from '../../../components/Toast';

export default function TaskDetailDrawer({
  taskId,
  user,
  eligibleAssignees = [],
  onClose,
  onChanged,
}) {
  const currentUser = user || getStoredUser();
  const { isAdmin, isManager, isHr, canManageTasks } = getRoleCapabilities(currentUser);
  const { myIds, myName } = useMemo(() => getMyOrgScope([], currentUser), [currentUser]);

  const [activeId, setActiveId] = useState(taskId);
  const [tab, setTab] = useState('overview');
  const [task, setTask] = useState(null);
  const [checklists, setChecklists] = useState([]);
  const [dailyReports, setDailyReports] = useState([]);
  const [activity, setActivity] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Inline title edit
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');

  // Checklists
  const [newChecklistTitle, setNewChecklistTitle] = useState('');
  const [newItemTitles, setNewItemTitles] = useState({});

  // Subtasks
  const [showAddSubtask, setShowAddSubtask] = useState(false);
  const [subtaskForm, setSubtaskForm] = useState({
    title: '',
    assignedToId: '',
    priority: 'MEDIUM',
    dueDate: '',
  });

  // Daily report review feedback
  const [reviewFeedbackMap, setReviewFeedbackMap] = useState({});

  // Comments
  const [commentText, setCommentText] = useState('');

  // Reason modal/prompt inline
  const [reasonMode, setReasonMode] = useState(null); // 'requestChanges' | 'reject' | 'deadline' | 'reopen' | 'cancel' | null
  const [reasonText, setReasonText] = useState('');
  const [requestedDeadline, setRequestedDeadline] = useState('');
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [dependencies, setDependencies] = useState([]);
  const [deadlineExtensions, setDeadlineExtensions] = useState([]);
  const [dismissExtId, setDismissExtId] = useState(null);
  const [dismissExtReason, setDismissExtReason] = useState('');
  const [extDateDrafts, setExtDateDrafts] = useState({});
  const [depTaskId, setDepTaskId] = useState('');
  const [empPerf, setEmpPerf] = useState(null);
  const [perfLoading, setPerfLoading] = useState(false);
  const [subtaskAssignees, setSubtaskAssignees] = useState(eligibleAssignees);

  const loadedTabsRef = useRef({});

  useEffect(() => {
    setActiveId(taskId);
    setTab('overview');
    setReasonMode(null);
    setReasonText('');
    setChecklists([]);
    setDailyReports([]);
    setActivity([]);
    setSubmissions([]);
    setDependencies([]);
    setDeadlineExtensions([]);
    setEmpPerf(null);
    loadedTabsRef.current = {};
  }, [taskId]);

  const loadTabData = useCallback(async (targetTab, targetId = activeId) => {
    if (!targetId) return;
    if (targetTab === 'overview' || targetTab === 'daily') {
      if (!loadedTabsRef.current.checklists) {
        loadedTabsRef.current.checklists = true;
        taskApi.getChecklists(targetId).then((cl) => setChecklists(cl || [])).catch(() => {});
      }
      if (!loadedTabsRef.current.dependencies) {
        loadedTabsRef.current.dependencies = true;
        taskApi.getDependencies(targetId).then((dps) => setDependencies(dps || [])).catch(() => {});
        taskApi.getTaskDeadlineExtensions(targetId).then((exts) => setDeadlineExtensions(exts || [])).catch(() => {});
      }
    }
    if (targetTab === 'daily' && !loadedTabsRef.current.daily) {
      loadedTabsRef.current.daily = true;
      taskApi.getDailyReports(targetId).then((dr) => setDailyReports(dr || [])).catch(() => {});
    }
    if (targetTab === 'activity' && !loadedTabsRef.current.activity) {
      loadedTabsRef.current.activity = true;
      taskApi.getActivity(targetId).then((act) => setActivity(act || [])).catch(() => {});
    }
    if (targetTab === 'submissions' && !loadedTabsRef.current.submissions) {
      loadedTabsRef.current.submissions = true;
      taskApi.getSubmissions(targetId).then((subs) => setSubmissions(subs || [])).catch(() => {});
    }
    if (targetTab === 'performance' && !loadedTabsRef.current.performance && task?.assignedToId) {
      loadedTabsRef.current.performance = true;
      setPerfLoading(true);
      taskApi.getEmployeePerformance(task.assignedToId)
        .then((res) => setEmpPerf(res || null))
        .catch(() => setEmpPerf(null))
        .finally(() => setPerfLoading(false));
    }
  }, [activeId, task]);

  const loadAll = useCallback(async () => {
    if (!activeId) return;
    setLoading(true);
    setError('');
    try {
      const t = await taskApi.getById(activeId);
      setTask(t);
      setTitleDraft(t?.title || '');
      loadedTabsRef.current = {};
    } catch (err) {
      setError(err.message || 'Unable to load task details');
    } finally {
      setLoading(false);
    }
  }, [activeId]);

  useEffect(() => {
    if (!canManageTasks || !task?.id) {
      setSubtaskAssignees(eligibleAssignees);
      return;
    }
    let active = true;
    taskApi.getAssignableEmployees({ parentTaskId: task.id })
      .then((groups) => {
        if (!active) return;
        const flat = flattenEligibleAssignees(groups);
        setSubtaskAssignees(flat.length > 0 ? flat : eligibleAssignees);
      })
      .catch(() => {
        if (active) setSubtaskAssignees(eligibleAssignees);
      });
    return () => { active = false; };
  }, [canManageTasks, task?.id, eligibleAssignees]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (task && activeId) {
      loadTabData(tab, activeId);
    }
  }, [task, tab, activeId, loadTabData]);

  useEffect(() => {
    const onEsc = (e) => {
      if (e.key === 'Escape' && !showSubmitModal) onClose?.();
    };
    document.addEventListener('keydown', onEsc);
    return () => document.removeEventListener('keydown', onEsc);
  }, [onClose, showSubmitModal]);

  if (!taskId) return null;

  const isAssignee = task ? isTaskAssignedToIds(task, myIds, myName) : false;
  const canReview = (isAdmin || (isManager && !isAssignee)) && !isHr;
  const subtasks = Array.isArray(task?.subtasks) ? task.subtasks : [];
  const completedSubCount = subtasks.filter((s) => s.status === 'COMPLETED').length;
  const allSubtasksDone = subtasks.length === 0 || completedSubCount === subtasks.length;

  const stMeta = STATUS_META_MAP[task?.status] || { label: task?.status || '—', bg: '#F1F5F9', color: '#475569' };
  const prKey = String(task?.priority || 'MEDIUM').toUpperCase();
  const prMeta = PRIORITY_META_MAP[prKey] || PRIORITY_META_MAP.MEDIUM;
  const pct = Number(task?.progress || 0);

  const runAction = async (fn, successMsg) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await fn();
      if (result && result.success === false) {
        throw new Error(result.message || 'Operation failed');
      }
      if (result && typeof result.deletedCount === 'number' && result.deletedCount === 0) {
        toast.warning('No Changes', result.message || 'No matching records were deleted');
      } else if (successMsg) {
        toast.success('Updated', successMsg);
      }
      await loadAll();
      onChanged?.();
    } catch (err) {
      toast.error('Action Failed', err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveTitle = () => {
    if (!titleDraft.trim() || titleDraft.trim() === task?.title) {
      setEditingTitle(false);
      return;
    }
    runAction(
      () => taskApi.update(task.id, { title: titleDraft.trim(), version: task.version }),
      'Title updated'
    ).then(() => setEditingTitle(false));
  };

  const handleCreateSubtask = (e) => {
    e.preventDefault();
    if (!subtaskForm.title.trim()) return;
    runAction(async () => {
      await taskApi.createSubtask(task.id, {
        title: subtaskForm.title.trim(),
        priority: subtaskForm.priority,
        assignedToId: subtaskForm.assignedToId ? Number(subtaskForm.assignedToId) : null,
        dueDate: toLocalDateTimeIso(subtaskForm.dueDate, true),
        status: subtaskForm.assignedToId ? 'PENDING_APPROVAL' : 'DRAFT',
      });
      setSubtaskForm({ title: '', assignedToId: '', priority: 'MEDIUM', dueDate: '' });
      setShowAddSubtask(false);
    }, 'Subtask created');
  };

  const handleReasonSubmit = (e) => {
    e.preventDefault();
    if (!reasonText.trim()) {
      toast.warning('Reason Required', 'Please provide a reason');
      return;
    }
    if (reasonMode === 'requestChanges') {
      runAction(async () => {
        await taskApi.requestChanges(task.id, reasonText.trim());
        setReasonMode(null);
        setReasonText('');
      }, 'Changes requested');
    } else if (reasonMode === 'reject') {
      runAction(async () => {
        await taskApi.reject(task.id, reasonText.trim());
        setReasonMode(null);
        setReasonText('');
      }, 'Task rejected');
    } else if (reasonMode === 'reopen') {
      runAction(async () => {
        await taskApi.reopen(task.id, reasonText.trim());
        setReasonMode(null);
        setReasonText('');
      }, 'Task reopened');
    } else if (reasonMode === 'cancel') {
      runAction(async () => {
        await taskApi.cancel(task.id, reasonText.trim());
        setReasonMode(null);
        setReasonText('');
      }, 'Task cancelled');
    } else if (reasonMode === 'deadline') {
      runAction(async () => {
        await taskApi.requestDeadlineChange(
          task.id,
          reasonText.trim(),
          requestedDeadline ? toLocalDateTimeIso(requestedDeadline, true) : null
        );
        setReasonMode(null);
        setReasonText('');
        setRequestedDeadline('');
      }, 'Deadline change requested');
    }
  };

  return (
    <div className="cu-drawer-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Task Details">
      <div className="cu-drawer" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="cu-drawer-head">
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
              <span className="cu-code-pill">{task?.taskCode || `TSK-${String(activeId).padStart(4, '0')}`}</span>
              {task && (
                <>
                  <span className="cu-status-pill" style={{ background: stMeta.bg, color: stMeta.color }}>
                    {stMeta.label}
                  </span>
                  {canManageTasks && !isHr ? (
                    <select
                      className="cu-select"
                      style={{ height: 24, fontSize: 11.5, padding: '0 6px', background: prMeta.bg, color: prMeta.color, fontWeight: 600 }}
                      value={prKey}
                      onChange={(e) =>
                        runAction(
                          () => taskApi.update(task.id, { priority: e.target.value, version: task.version }),
                          `Priority set to ${e.target.value}`
                        )
                      }
                    >
                      {PRIORITY_OPTIONS.map((p) => (
                        <option key={p.value} value={p.value}>{p.label}</option>
                      ))}
                    </select>
                  ) : (
                    <span className="cu-priority-pill" style={{ background: prMeta.bg, color: prMeta.color }}>
                      {prMeta.label}
                    </span>
                  )}
                  {isHr && (
                    <span className="cu-readonly-badge">
                      <FaLock size={9} /> HR Read-Only
                    </span>
                  )}
                </>
              )}
            </div>

            {editingTitle && canManageTasks ? (
              <input
                type="text"
                className="cu-input"
                style={{ width: '100%', fontWeight: 600 }}
                value={titleDraft}
                autoFocus
                onChange={(e) => setTitleDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveTitle();
                  if (e.key === 'Escape') setEditingTitle(false);
                }}
                onBlur={handleSaveTitle}
              />
            ) : (
              <h2
                onClick={() => canManageTasks && setEditingTitle(true)}
                style={{
                  margin: 0,
                  fontSize: 17,
                  fontWeight: 600,
                  color: '#111827',
                  cursor: canManageTasks ? 'text' : 'default',
                }}
                title={canManageTasks ? 'Click to rename' : undefined}
              >
                {loading ? 'Loading…' : task?.title || 'Task'}
              </h2>
            )}
          </div>

          <button type="button" className="cu-icon-btn" onClick={onClose} aria-label="Close drawer">
            <FaTimes size={12} />
          </button>
        </div>

        {/* Drawer Tabs */}
        {task && (
          <div className="cu-drawer-tabs">
            {[
              { id: 'overview', label: 'Overview' },
              { id: 'subtasks', label: `Subtasks (${subtasks.length})` },
              { id: 'daily', label: loadedTabsRef.current.daily ? `Daily Reports (${dailyReports.length})` : 'Daily Reports' },
              { id: 'submissions', label: loadedTabsRef.current.submissions ? `Reviews & Proof (${submissions.length})` : 'Reviews & Proof' },
              { id: 'comments', label: `Comments (${task.comments?.length || 0})` },
              { id: 'activity', label: loadedTabsRef.current.activity ? `Activity (${activity.length})` : 'Activity' },
              { id: 'performance', label: 'Performance' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                className={`cu-nav-tab ${tab === t.id ? 'active' : ''}`}
                style={{ padding: '8px 10px', fontSize: 12.5 }}
                onClick={() => setTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}

        {/* Drawer Body */}
        <div className="cu-drawer-body">
          {loading ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="cu-skeleton" style={{ height: 24, width: '60%' }} />
              <div className="cu-skeleton" style={{ height: 80 }} />
              <div className="cu-skeleton" style={{ height: 120 }} />
            </div>
          ) : error ? (
            <div style={{ padding: 14, borderRadius: 8, background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', fontSize: 13, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <span>{error}</span>
              <button type="button" className="cu-btn cu-btn-outline cu-btn-sm" onClick={loadAll}>
                Retry
              </button>
            </div>
          ) : !task ? null : (
            <>
              {task.hasApprovedLeaveOverlap && (
                <div style={{ padding: '8px 12px', borderRadius: 8, background: '#FFFBEB', border: '1px solid #FCD34D', color: '#92400E', fontSize: 12.5, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <FaExclamationTriangle />
                  <span>{task.approvedLeaveOverlapSummary}</span>
                </div>
              )}

              {tab === 'overview' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {/* Progress */}
                  <div style={{ padding: 10, borderRadius: 8, background: '#F9FAFB', border: '1px solid #E5E7EB' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                      <span>Completion Progress</span>
                      <span style={{ color: pct >= 100 ? '#16A34A' : '#DC2626' }}>{pct}%</span>
                    </div>
                    <div className="cu-progress-bar" style={{ width: '100%' }}>
                      <div className={`cu-progress-fill ${pct >= 100 ? 'done' : ''}`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>

                  {/* Info Grid */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, fontSize: 12.5 }}>
                    <div style={{ padding: 8, borderRadius: 8, border: '1px solid #E5E7EB' }}>
                      <div style={{ fontSize: 11, color: '#64748B' }}>Assigned To</div>
                      <div style={{ fontWeight: 600, marginTop: 2, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <FaUserTie size={11} color="#DC2626" />
                        <span>{cleanPersonName(task.assignedTo) || 'Unassigned'}</span>
                      </div>
                    </div>
                    <div style={{ padding: 8, borderRadius: 8, border: '1px solid #E5E7EB' }}>
                      <div style={{ fontSize: 11, color: '#64748B' }}>Assigned By</div>
                      <div style={{ fontWeight: 600, marginTop: 2 }}>{cleanPersonName(task.assignedBy) || '—'}</div>
                    </div>
                    <div style={{ padding: 8, borderRadius: 8, border: '1px solid #E5E7EB' }}>
                      <div style={{ fontSize: 11, color: '#64748B' }}>Dates</div>
                      <div style={{ fontWeight: 600, marginTop: 2, display: 'flex', alignItems: 'center', gap: 5 }}>
                        <FaCalendarAlt size={10} color="#DC2626" />
                        <span>{formatDisplayDate(task.startDate)} → {formatDisplayDate(task.effectiveDueDate || task.dueDate)}</span>
                      </div>
                      {(task.deadlineExtended || (task.originalDueDate && task.effectiveDueDate && task.originalDueDate !== task.effectiveDueDate)) && (
                        <div style={{ fontSize: 11, color: '#EA580C', marginTop: 2 }}>
                          Extended from {formatDisplayDate(task.originalDueDate)} (+{task.leaveExtensionHours || 0}h leave)
                        </div>
                      )}
                    </div>
                    <div style={{ padding: 8, borderRadius: 8, border: '1px solid #E5E7EB' }}>
                      <div style={{ fontSize: 11, color: '#64748B' }}>Dept / Branch</div>
                      <div style={{ fontWeight: 600, marginTop: 2 }}>{task.department || '—'} · {task.branchName || '—'}</div>
                    </div>
                    <div style={{ padding: 8, borderRadius: 8, border: '1px solid #E5E7EB' }}>
                      <div style={{ fontSize: 11, color: '#64748B' }}>Estimated / Actual Hrs</div>
                      <div style={{ fontWeight: 600, marginTop: 2 }}>{task.estimatedHours ?? 0}h / {task.actualHours ?? 0}h</div>
                    </div>
                    <div style={{ padding: 8, borderRadius: 8, border: '1px solid #E5E7EB' }}>
                      <div style={{ fontSize: 11, color: '#64748B' }}>Tags</div>
                      <div style={{ fontWeight: 600, marginTop: 2 }}>{task.tags || '—'}</div>
                    </div>
                  </div>

                  <div>
                    <div style={{ fontSize: 12, fontWeight: 600, color: '#64748B', marginBottom: 4 }}>Description</div>
                    <div style={{ padding: 10, borderRadius: 8, border: '1px solid #E5E7EB', fontSize: 13, whiteSpace: 'pre-wrap' }}>
                      {task.description || 'No description provided.'}
                    </div>
                  </div>

                  {deadlineExtensions.length > 0 && (
                    <div>
                      <div style={{ fontSize: 12, fontWeight: 600, color: '#C2410C', marginBottom: 4 }}>
                        Leave-Based Deadline History ({deadlineExtensions.length})
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {deadlineExtensions.slice(0, 5).map((ext) => (
                          <div key={ext.id} style={{ padding: '8px 10px', borderRadius: 6, background: '#FFF7ED', border: '1px solid #FED7AA', fontSize: 12 }}>
                            <div>
                              <strong>{ext.approvalStatus}</strong> · {formatDisplayDate(ext.previousDueDate)} → {formatDisplayDate(ext.revisedDueDate)}
                              {ext.reason ? ` (${ext.reason})` : ''}
                            </div>
                            {canReview && ext.approvalStatus === 'PENDING' && (
                              <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 6 }}>
                                {dismissExtId === ext.id && (
                                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                                    <input
                                      type="text"
                                      className="cu-input"
                                      style={{ flex: 1, height: 28, fontSize: 12 }}
                                      placeholder="Reason for keeping original deadline *"
                                      value={dismissExtReason}
                                      onChange={(e) => setDismissExtReason(e.target.value)}
                                    />
                                    <button
                                      type="button"
                                      className="cu-btn cu-btn-outline cu-btn-sm"
                                      disabled={busy || !dismissExtReason.trim()}
                                      onClick={() => {
                                        const r = dismissExtReason.trim();
                                        runAction(
                                          () => taskApi.dismissDeadlineExtension(ext.id, r),
                                          'Original deadline kept'
                                        ).then(() => {
                                          setDismissExtId(null);
                                          setDismissExtReason('');
                                        });
                                      }}
                                    >
                                      Confirm Keep
                                    </button>
                                  </div>
                                )}
                                <div style={{ display: 'flex', gap: 6, justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
                                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#7C2D12' }}>
                                    <span>New Date:</span>
                                    <input
                                      type="date"
                                      className="cu-input"
                                      style={{ height: 28, fontSize: 12, padding: '2px 6px' }}
                                      min={toDateInputVal(ext.previousDueDate) || undefined}
                                      value={extDateDrafts[ext.id] ?? toDateInputVal(ext.revisedDueDate)}
                                      disabled={busy}
                                      onChange={(e) =>
                                        setExtDateDrafts((prev) => ({ ...prev, [ext.id]: e.target.value }))
                                      }
                                    />
                                  </label>
                                  <div style={{ display: 'flex', gap: 6 }}>
                                    <button
                                      type="button"
                                      className="cu-btn cu-btn-outline cu-btn-sm"
                                      disabled={busy}
                                      onClick={() => {
                                        setDismissExtId(dismissExtId === ext.id ? null : ext.id);
                                        setDismissExtReason('');
                                      }}
                                    >
                                      Keep Original
                                    </button>
                                    <button
                                      type="button"
                                      className="cu-btn cu-btn-primary cu-btn-sm"
                                      style={{ background: '#EA580C', borderColor: '#EA580C' }}
                                      disabled={busy}
                                      onClick={() => {
                                        const chosenDate = extDateDrafts[ext.id] ?? toDateInputVal(ext.revisedDueDate);
                                        runAction(
                                          () => taskApi.applyDeadlineExtension(ext.id, ext.reason, chosenDate || undefined),
                                          'Deadline extended'
                                        );
                                      }}
                                    >
                                      <FaCheck size={10} /> Apply Extension
                                    </button>
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Checklists */}
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 600, color: '#64748B', marginBottom: 6 }}>Checklists</div>
                    {checklists.map((cl) => (
                      <div key={cl.id} style={{ padding: 10, borderRadius: 8, border: '1px solid #E5E7EB', marginBottom: 8 }}>
                        <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>{cl.title}</div>
                        {(cl.items || []).map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            disabled={isHr || busy}
                            onClick={() =>
                              runAction(() => taskApi.toggleChecklistItem(item.id, !item.isCompleted))
                            }
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 8,
                              width: '100%',
                              border: 'none',
                              background: 'transparent',
                              padding: '4px 0',
                              fontSize: 12.5,
                              textAlign: 'left',
                              cursor: isHr ? 'default' : 'pointer',
                              textDecoration: item.isCompleted ? 'line-through' : 'none',
                              color: item.isCompleted ? '#64748B' : '#111827',
                            }}
                          >
                            {item.isCompleted ? <FaCheckSquare color="#16A34A" /> : <FaRegSquare color="#64748B" />}
                            <span>{item.title}</span>
                          </button>
                        ))}
                        {!isHr && (
                          <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                            <input
                              type="text"
                              className="cu-input"
                              style={{ flex: 1, height: 28, fontSize: 12 }}
                              placeholder="Add checklist item…"
                              value={newItemTitles[cl.id] || ''}
                              onChange={(e) => setNewItemTitles((p) => ({ ...p, [cl.id]: e.target.value }))}
                            />
                            <button
                              type="button"
                              className="cu-btn cu-btn-outline cu-btn-sm"
                              disabled={!newItemTitles[cl.id]?.trim()}
                              onClick={() => {
                                const title = newItemTitles[cl.id].trim();
                                setNewItemTitles((p) => ({ ...p, [cl.id]: '' }));
                                runAction(() => taskApi.addChecklistItem(cl.id, title));
                              }}
                            >
                              Add
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                    {!isHr && (
                      <div style={{ display: 'flex', gap: 6 }}>
                        <input
                          type="text"
                          className="cu-input"
                          style={{ flex: 1, height: 30, fontSize: 12.5 }}
                          placeholder="New checklist title…"
                          value={newChecklistTitle}
                          onChange={(e) => setNewChecklistTitle(e.target.value)}
                        />
                        <button
                          type="button"
                          className="cu-btn cu-btn-outline cu-btn-sm"
                          disabled={!newChecklistTitle.trim()}
                          onClick={() => {
                            const title = newChecklistTitle.trim();
                            setNewChecklistTitle('');
                            runAction(() => taskApi.createChecklist(task.id, title), 'Checklist added');
                          }}
                        >
                          <FaPlus size={10} /> Checklist
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {tab === 'subtasks' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: 12.5, color: '#64748B' }}>
                      Progress: <strong>{completedSubCount}/{subtasks.length}</strong> subtasks completed
                    </span>
                    {canManageTasks && (task.depth || 0) < 5 && (
                      <button
                        type="button"
                        className="cu-btn cu-btn-primary cu-btn-sm"
                        onClick={() => setShowAddSubtask((p) => !p)}
                      >
                        <FaPlus size={10} /> + Subtask
                      </button>
                    )}
                  </div>

                  {showAddSubtask && canManageTasks && (
                    <form onSubmit={handleCreateSubtask} style={{ padding: 10, borderRadius: 8, background: '#F9FAFB', border: '1px solid #E5E7EB', display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <input
                        type="text"
                        className="cu-input"
                        placeholder="Subtask title *"
                        value={subtaskForm.title}
                        onChange={(e) => setSubtaskForm((p) => ({ ...p, title: e.target.value }))}
                      />
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <select
                          className="cu-select"
                          style={{ flex: 1, height: 30, fontSize: 12 }}
                          value={subtaskForm.assignedToId}
                          onChange={(e) => setSubtaskForm((p) => ({ ...p, assignedToId: e.target.value }))}
                        >
                          <option value="">Draft (Unassigned)</option>
                          {subtaskAssignees.map((emp) => (
                            <option key={emp.id} value={emp.id}>{emp.name} ({emp.role})</option>
                          ))}
                        </select>
                        <select
                          className="cu-select"
                          style={{ height: 30, fontSize: 12 }}
                          value={subtaskForm.priority}
                          onChange={(e) => setSubtaskForm((p) => ({ ...p, priority: e.target.value }))}
                        >
                          {PRIORITY_OPTIONS.map((p) => (
                            <option key={p.value} value={p.value}>{p.label}</option>
                          ))}
                        </select>
                        <input
                          type="date"
                          className="cu-input"
                          style={{ height: 30, fontSize: 12 }}
                          value={subtaskForm.dueDate}
                          onChange={(e) => setSubtaskForm((p) => ({ ...p, dueDate: e.target.value }))}
                        />
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                        <button type="button" className="cu-btn cu-btn-outline cu-btn-sm" onClick={() => setShowAddSubtask(false)}>
                          Cancel
                        </button>
                        <button type="submit" className="cu-btn cu-btn-primary cu-btn-sm" disabled={!subtaskForm.title.trim() || busy}>
                          Save Subtask
                        </button>
                      </div>
                    </form>
                  )}

                  {subtasks.length === 0 ? (
                    <div style={{ fontSize: 13, color: '#64748B', padding: 16, textAlign: 'center', border: '1px dashed #E5E7EB', borderRadius: 8 }}>
                      No subtasks created yet.
                    </div>
                  ) : (
                    subtasks.map((st) => {
                      const sm = STATUS_META_MAP[st.status] || { label: st.status, bg: '#F1F5F9', color: '#475569' };
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => setActiveId(st.id)}
                          style={{
                            border: '1px solid #E5E7EB',
                            background: '#fff',
                            borderRadius: 8,
                            padding: '9px 12px',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 8,
                            cursor: 'pointer',
                            textAlign: 'left',
                          }}
                        >
                          <div>
                            <div style={{ fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                              <FaSitemap size={11} color="#DC2626" />
                              <span className="cu-code-pill">{st.taskCode}</span>
                              <span>{st.title}</span>
                            </div>
                            <div style={{ fontSize: 11.5, color: '#64748B', marginTop: 2 }}>
                              {st.assignedTo || 'Unassigned'} · Due {formatDisplayDate(st.dueDate)} · {st.progress || 0}%
                            </div>
                          </div>
                          <span className="cu-status-pill" style={{ background: sm.bg, color: sm.color }}>
                            {sm.label}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              )}

              {tab === 'daily' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {isAssignee && !isHr && (
                    <DailyReportForm
                      fixedTask={task}
                      submissions={dailyReports}
                      onSubmitted={() => {
                        loadAll();
                        onChanged?.();
                      }}
                    />
                  )}

                  {dailyReports.length > 0 && !isHr && (canManageTasks || dailyReports.some((dr) => dr.canDelete)) && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 12, color: '#64748B' }}>
                        {dailyReports.length} daily report{dailyReports.length !== 1 ? 's' : ''}
                      </span>
                      <button
                        type="button"
                        className="cu-btn cu-btn-outline cu-btn-sm"
                        style={{ color: '#DC2626', borderColor: '#FECACA' }}
                        disabled={busy}
                        onClick={() => {
                          if (!window.confirm(`Permanently delete all authorized daily reports for "${task.title}"? The parent task will be kept.`)) return;
                          runAction(() => taskApi.deleteAllDailyReports({ taskId: task.id }), 'Daily reports deleted');
                        }}
                      >
                        <FaTrash size={10} /> Delete All Reports
                      </button>
                    </div>
                  )}

                  {dailyReports.length === 0 ? (
                    <div style={{ fontSize: 13, color: '#64748B', padding: 14, textAlign: 'center', border: '1px dashed #E5E7EB', borderRadius: 8 }}>
                      No daily work reports submitted yet.
                    </div>
                  ) : (
                    dailyReports.map((dr) => (
                      <div key={dr.id} style={{ padding: 10, borderRadius: 8, border: '1px solid #E5E7EB', fontSize: 12.5 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                          <div>
                            <strong>{dr.employeeName}</strong> · <span>{dr.reportDate}</span>{' '}
                            <span className="cu-code-pill">Rev {dr.revisionNumber || 1}</span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span className="cu-status-pill" style={{ background: dr.status === 'APPROVED' ? '#DCFCE7' : dr.status === 'REJECTED' ? '#FEE2E2' : '#FEF3C7', color: '#111827' }}>
                              {dr.status}
                            </span>
                            {(dr.canDelete || (canManageTasks && !isHr)) && (
                              <button
                                type="button"
                                className="cu-icon-btn"
                                style={{ width: 22, height: 22, color: '#DC2626' }}
                                disabled={busy}
                                title="Delete report permanently"
                                onClick={() => {
                                  if (!window.confirm('Permanently delete this daily report from PostgreSQL? The parent task will be kept.')) return;
                                  runAction(() => taskApi.deleteDailyReport(dr.id), 'Daily report deleted');
                                }}
                              >
                                <FaTrash size={9} />
                              </button>
                            )}
                          </div>
                        </div>
                        <div style={{ color: '#111827', marginBottom: 4 }}>{dr.workDescription || dr.completedWork}</div>
                        <div style={{ color: '#64748B', fontSize: 11.5 }}>
                          Hours: {dr.hoursWorked ?? 0}h · Progress: {dr.completionPercentage ?? 0}%
                          {dr.blockers ? ` · Blockers: ${dr.blockers}` : ''}
                        </div>
                        {dr.reviewFeedback && (
                          <div style={{ marginTop: 4, padding: '4px 8px', borderRadius: 6, background: '#F8FAFC', fontSize: 12 }}>
                            <strong>Feedback ({dr.reviewedByName}):</strong> {dr.reviewFeedback}
                          </div>
                        )}
                        {dr.isDraft && isAssignee && !isHr && (
                          <div style={{ marginTop: 6 }}>
                            <button
                              type="button"
                              className="cu-btn cu-btn-primary cu-btn-sm"
                              onClick={() => runAction(() => taskApi.submitDailyReport(dr.id), 'Daily draft submitted')}
                            >
                              Submit Draft
                            </button>
                          </div>
                        )}
                        {!dr.isDraft && dr.status === 'SUBMITTED' && canReview && (
                          <div style={{ display: 'flex', gap: 6, marginTop: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                            <input
                              type="text"
                              className="cu-input"
                              style={{ flex: 1, height: 28, fontSize: 12 }}
                              placeholder="Review feedback…"
                              value={reviewFeedbackMap[dr.id] || ''}
                              onChange={(e) => setReviewFeedbackMap((p) => ({ ...p, [dr.id]: e.target.value }))}
                            />
                            <button
                              type="button"
                              className="cu-btn cu-btn-success cu-btn-sm"
                              onClick={() =>
                                runAction(
                                  () => taskApi.reviewDailyReport(dr.id, { approved: true, feedback: reviewFeedbackMap[dr.id] || 'Approved' }),
                                  'Daily report approved'
                                )
                              }
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              className="cu-btn cu-btn-outline cu-btn-sm"
                              onClick={() => {
                                const fb = reviewFeedbackMap[dr.id];
                                if (!fb?.trim()) {
                                  toast.warning('Feedback Required', 'Enter feedback before requesting changes');
                                  return;
                                }
                                runAction(
                                  () => taskApi.reviewDailyReport(dr.id, { approved: false, feedback: fb.trim() }),
                                  'Returned for changes'
                                );
                              }}
                            >
                              Return
                            </button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}

              {tab === 'comments' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {!isHr && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!commentText.trim()) return;
                        const txt = commentText.trim();
                        setCommentText('');
                        runAction(() => taskApi.addComment(task.id, txt), 'Comment posted');
                      }}
                      style={{ display: 'flex', gap: 8 }}
                    >
                      <input
                        type="text"
                        className="cu-input"
                        style={{ flex: 1 }}
                        placeholder="Write a comment…"
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                      />
                      <button type="submit" className="cu-btn cu-btn-primary" disabled={!commentText.trim() || busy}>
                        <FaPaperPlane size={11} /> Post
                      </button>
                    </form>
                  )}

                  {(task.comments || []).length === 0 ? (
                    <div style={{ fontSize: 13, color: '#64748B', padding: 14, textAlign: 'center' }}>No comments yet.</div>
                  ) : (
                    (task.comments || []).map((c) => (
                      <div key={c.id} style={{ padding: 10, borderRadius: 8, background: '#F9FAFB', border: '1px solid #E5E7EB', fontSize: 12.5 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                          <strong>{cleanPersonName(c.author)}</strong>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ color: '#64748B', fontSize: 11 }}>{formatDisplayDate(c.createdAt)}</span>
                            {c.canDelete && !isHr && (
                              <button
                                type="button"
                                className="cu-icon-btn"
                                style={{ width: 22, height: 22 }}
                                onClick={() => runAction(() => taskApi.deleteComment(c.id), 'Comment deleted')}
                                title="Delete comment"
                              >
                                <FaTrash size={9} />
                              </button>
                            )}
                          </div>
                        </div>
                        <div>{c.comment}</div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {tab === 'activity' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {activity.length === 0 ? (
                    <div style={{ fontSize: 13, color: '#64748B' }}>No activity logs recorded yet.</div>
                  ) : (
                    activity.map((a) => (
                      <div key={a.id} style={{ padding: '8px 10px', borderLeft: '3px solid #DC2626', background: '#F9FAFB', borderRadius: 6, fontSize: 12.5 }}>
                        <div style={{ fontWeight: 600 }}>{a.description || a.actionType}</div>
                        <div style={{ fontSize: 11.5, color: '#64748B', marginTop: 2 }}>
                          {a.actorName || 'System'} · {formatDisplayDate(a.createdAt)}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {tab === 'submissions' && (
                <SubmissionsPanel
                  taskId={task.id}
                  task={task}
                  canReview={canReview}
                  isManager={canReview}
                  isAssignee={isAssignee && !isHr}
                  onChanged={() => {
                    loadAll();
                    onChanged?.();
                  }}
                />
              )}

              {tab === 'performance' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ padding: 12, borderRadius: 8, border: '1px solid #E5E7EB', background: '#F8FAFC' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <strong style={{ fontSize: 13 }}>Task Contribution &amp; Dependencies</strong>
                      <span className="cu-code-pill">Approved: {Number(task.approvedProgress ?? task.progress ?? 0)}%</span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, fontSize: 12 }}>
                      <div><strong>Reported:</strong> {Number(task.reportedProgress ?? 0)}%</div>
                      <div><strong>Approved:</strong> {Number(task.approvedProgress ?? task.progress ?? 0)}%</div>
                      <div><strong>Reopened:</strong> {Number(task.reopenedCount ?? 0)}x</div>
                      <div><strong>Est Hours:</strong> {task.estimatedHours ?? 0}h</div>
                      <div><strong>Actual Hours:</strong> {task.actualHours ?? 0}h</div>
                      <div><strong>Late Done:</strong> {task.completedLate ? 'Yes' : 'No'}</div>
                    </div>
                  </div>

                  {/* Task Blocking Dependencies */}
                  <div style={{ padding: 12, borderRadius: 8, border: '1px solid #E5E7EB' }}>
                    <strong style={{ fontSize: 13, display: 'block', marginBottom: 8 }}>Blocking Dependencies</strong>
                    {dependencies.length === 0 ? (
                      <div style={{ fontSize: 12, color: '#64748B' }}>No blocking dependencies linked to this task.</div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {dependencies.map((d) => (
                          <div key={d.id || d.dependsOnTaskId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, padding: '6px 8px', background: '#F9FAFB', borderRadius: 6 }}>
                            <span>
                              <strong>{d.dependsOnTaskCode}</strong> — {d.dependsOnTitle} ({d.dependsOnStatus}, {d.dependsOnProgress ?? 0}%)
                            </span>
                            {canManageTasks && (
                              <button
                                type="button"
                                className="cu-btn cu-btn-ghost cu-btn-sm"
                                style={{ color: '#DC2626' }}
                                onClick={() => runAction(() => taskApi.removeDependency(task.id, d.dependsOnTaskId), 'Dependency removed')}
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                    {canManageTasks && (
                      <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                        <input
                          type="number"
                          min="1"
                          className="cu-input"
                          style={{ height: 30, fontSize: 12, flex: 1 }}
                          placeholder="Blocking Task ID (e.g. 12)"
                          value={depTaskId}
                          onChange={(e) => setDepTaskId(e.target.value)}
                        />
                        <button
                          type="button"
                          className="cu-btn cu-btn-outline cu-btn-sm"
                          disabled={!depTaskId || busy}
                          onClick={() => {
                            const targetId = Number(depTaskId);
                            setDepTaskId('');
                            runAction(() => taskApi.addDependency(task.id, targetId), 'Dependency linked');
                          }}
                        >
                          Add Blocker
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Assignee Performance Impact */}
                  {perfLoading ? (
                    <div className="cu-skeleton" style={{ height: 90 }} />
                  ) : empPerf ? (
                    <div style={{ padding: 12, borderRadius: 8, border: '1px solid #E5E7EB' }}>
                      <strong style={{ fontSize: 13, display: 'block', marginBottom: 8 }}>
                        Assignee Performance Summary ({empPerf.employeeName || task.assignedTo})
                      </strong>
                      {!empPerf.hasEvaluationData ? (
                        <div style={{ fontSize: 12, color: '#64748B' }}>No evaluation data available yet.</div>
                      ) : (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, fontSize: 12 }}>
                          <div><strong>Completion:</strong> {empPerf.taskCompletionRate != null ? `${empPerf.taskCompletionRate}%` : '—'}</div>
                          <div><strong>On-Time:</strong> {empPerf.onTimeDeliveryRate != null ? `${empPerf.onTimeDeliveryRate}%` : '—'}</div>
                          <div><strong>Avg Progress:</strong> {empPerf.avgApprovedProgress != null ? `${empPerf.avgApprovedProgress}%` : '—'}</div>
                          <div><strong>Report Approval:</strong> {empPerf.reportApprovalRate != null ? `${empPerf.reportApprovalRate}%` : '—'}</div>
                          <div><strong>Consistency:</strong> {empPerf.reportingConsistencyRate != null ? `${empPerf.reportingConsistencyRate}%` : '—'}</div>
                          <div><strong>Composite:</strong> {empPerf.compositeScore != null ? `${empPerf.compositeScore}%` : 'Pending'}</div>
                        </div>
                      )}
                    </div>
                  ) : null}
                </div>
              )}

              {/* Inline Reason Form for Request Changes / Reject / Deadline Request */}
              {reasonMode && (
                <form
                  onSubmit={handleReasonSubmit}
                  style={{
                    marginTop: 14,
                    padding: 12,
                    borderRadius: 8,
                    border: '1px solid #FCA5A5',
                    background: '#FEF2F2',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <strong style={{ fontSize: 13 }}>
                    {reasonMode === 'requestChanges'
                      ? 'Request Changes (Reason Required)'
                      : reasonMode === 'reject'
                        ? 'Reject Task (Reason Required)'
                        : reasonMode === 'reopen'
                          ? 'Reopen Completed Task (Reason Required)'
                          : reasonMode === 'cancel'
                            ? 'Cancel Task (Reason Required)'
                            : 'Request Deadline Change'}
                  </strong>
                  {reasonMode === 'deadline' && (
                    <input
                      type="date"
                      className="cu-input"
                      value={requestedDeadline}
                      onChange={(e) => setRequestedDeadline(e.target.value)}
                    />
                  )}
                  <textarea
                    rows={2}
                    className="cu-input"
                    style={{ height: 'auto', padding: 8 }}
                    placeholder="Enter reason…"
                    value={reasonText}
                    onChange={(e) => setReasonText(e.target.value)}
                  />
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                    <button type="button" className="cu-btn cu-btn-outline cu-btn-sm" onClick={() => setReasonMode(null)}>
                      Cancel
                    </button>
                    <button type="submit" className="cu-btn cu-btn-primary cu-btn-sm" disabled={busy}>
                      Confirm
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </div>

        {/* Sticky Role-Based Action Footer */}
        {task && (
          <div className="cu-drawer-footer">
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {!isHr && isAssignee && task.status === 'PENDING_APPROVAL' && (
                <>
                  <button
                    type="button"
                    className="cu-btn cu-btn-primary cu-btn-sm"
                    disabled={busy}
                    onClick={() => runAction(() => taskApi.accept(task.id), 'Task accepted')}
                  >
                    <FaCheck size={10} /> Accept Task
                  </button>
                  <button
                    type="button"
                    className="cu-btn cu-btn-outline cu-btn-sm"
                    disabled={busy}
                    onClick={() => setReasonMode('reject')}
                  >
                    Decline
                  </button>
                </>
              )}

              {!isHr && isAssignee && ['IN_PROGRESS', 'CHANGE_REQUESTED'].includes(task.status) && (
                <>
                  <button
                    type="button"
                    className="cu-btn cu-btn-primary cu-btn-sm"
                    disabled={busy}
                    onClick={() => setShowSubmitModal(true)}
                  >
                    <FaUpload size={10} /> Submit Final Work
                  </button>
                  <button
                    type="button"
                    className="cu-btn cu-btn-outline cu-btn-sm"
                    disabled={busy}
                    onClick={() => setReasonMode('deadline')}
                  >
                    Request Deadline Change
                  </button>
                </>
              )}

              {canReview && task.status === 'IN_REVIEW' && (
                <>
                  <button
                    type="button"
                    className="cu-btn cu-btn-success cu-btn-sm"
                    disabled={busy || !allSubtasksDone}
                    title={!allSubtasksDone ? 'Complete all subtasks first' : 'Approve completion'}
                    onClick={() => runAction(() => taskApi.approve(task.id, { comment: 'Approved' }), 'Task approved & completed')}
                  >
                    <FaCheck size={10} /> Approve Completion
                  </button>
                  <button
                    type="button"
                    className="cu-btn cu-btn-outline cu-btn-sm"
                    disabled={busy}
                    onClick={() => setReasonMode('requestChanges')}
                  >
                    <FaBan size={10} /> Request Changes
                  </button>
                </>
              )}

              {canReview && task.status === 'CHANGE_REQUESTED' && task.changeRequest && (
                <>
                  <button
                    type="button"
                    className="cu-btn cu-btn-success cu-btn-sm"
                    disabled={busy}
                    onClick={() => runAction(() => taskApi.approveDeadlineChange(task.id), 'Change request approved')}
                  >
                    Approve Deadline Change
                  </button>
                  <button
                    type="button"
                    className="cu-btn cu-btn-outline cu-btn-sm"
                    disabled={busy}
                    onClick={() => runAction(() => taskApi.rejectDeadlineChange(task.id), 'Change request rejected')}
                  >
                    Reject Request
                  </button>
                </>
              )}

              {canReview && task.status === 'COMPLETED' && (
                <button
                  type="button"
                  className="cu-btn cu-btn-outline cu-btn-sm"
                  disabled={busy}
                  onClick={() => setReasonMode('reopen')}
                >
                  Reopen Task
                </button>
              )}

              {canManageTasks && !['COMPLETED', 'CANCELLED', 'REJECTED'].includes(task.status) && (
                <button
                  type="button"
                  className="cu-btn cu-btn-outline cu-btn-sm"
                  disabled={busy}
                  onClick={() => setReasonMode('cancel')}
                >
                  Cancel Task
                </button>
              )}
            </div>

            {canManageTasks && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="cu-btn cu-btn-outline cu-btn-sm"
                  disabled={busy}
                  onClick={async () => {
                    if (!window.confirm(`Archive "${task.title}"?`)) return;
                    await runAction(() => taskApi.archiveTask(task.id), 'Task archived');
                    onClose();
                  }}
                >
                  Archive
                </button>
                <button
                  type="button"
                  className="cu-btn cu-btn-outline cu-btn-sm"
                  style={{ color: '#DC2626' }}
                  disabled={busy}
                  onClick={async () => {
                    if (!window.confirm(`Move "${task.title}" to Trash?`)) return;
                    await runAction(() => taskApi.deleteTask(task.id), 'Task moved to trash');
                    onClose();
                  }}
                >
                  <FaTrash size={10} /> Trash
                </button>
                <button
                  type="button"
                  className="cu-btn cu-btn-outline cu-btn-sm"
                  style={{ color: '#fff', background: '#DC2626', borderColor: '#DC2626' }}
                  disabled={busy}
                  onClick={async () => {
                    if (!window.confirm(`PERMANENTLY delete "${task.title}" and all its reports, comments, and subtasks from PostgreSQL? This cannot be undone.`)) return;
                    await runAction(() => taskApi.permanentlyDeleteTask(task.id), 'Task permanently deleted');
                    onClose();
                  }}
                >
                  <FaTrash size={10} /> Delete Permanently
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {showSubmitModal && task && (
        <FinalSubmissionModal
          task={task}
          onClose={() => setShowSubmitModal(false)}
          onSubmitted={() => {
            setShowSubmitModal(false);
            loadAll();
            onChanged?.();
          }}
        />
      )}
    </div>
  );
}
