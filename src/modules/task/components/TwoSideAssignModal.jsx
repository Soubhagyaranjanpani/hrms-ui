import React, { useState, useMemo, useEffect } from 'react';
import { FaTimes, FaSearch, FaUserCheck, FaExclamationTriangle } from 'react-icons/fa';
import { formatDisplayDate, flattenEligibleAssignees } from '../utils/taskUiHelpers';
import { taskApi } from '../api/taskApi';
import { toast } from '../../../components/Toast';

export default function TwoSideAssignModal({
  tasks = [],
  initialSelectedTaskIds = [],
  eligibleAssignees = [],
  departments = [],
  branches = [],
  onClose,
  onAssigned,
}) {
  const assignableTasks = useMemo(
    () => (Array.isArray(tasks) ? tasks.filter((t) => t && t.status !== 'COMPLETED') : []),
    [tasks]
  );

  // Mode A: INDIVIDUAL (default) | Mode B: ALL_TO_ALL | SHARED
  const [mode, setMode] = useState('INDIVIDUAL');
  const [selectedTaskIds, setSelectedTaskIds] = useState(
    () => new Set(initialSelectedTaskIds.map(Number))
  );
  // Individual mapping: { [taskId]: assigneeId }
  const [individualMap, setIndividualMap] = useState({});
  // Mode B / Shared selected user IDs
  const [batchAssigneeIds, setBatchAssigneeIds] = useState(new Set());

  const [taskSearch, setTaskSearch] = useState('');
  const [empSearch, setEmpSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [skipOnLeaveOverlap, setSkipOnLeaveOverlap] = useState(true);
  const [activeTaskIdForPick, setActiveTaskIdForPick] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [skippedReport, setSkippedReport] = useState([]);
  const [contextAssignees, setContextAssignees] = useState(eligibleAssignees);

  const focusedTask = useMemo(() => {
    const focusId = activeTaskIdForPick ?? [...selectedTaskIds][0] ?? null;
    return assignableTasks.find((t) => t.id === focusId) || null;
  }, [assignableTasks, activeTaskIdForPick, selectedTaskIds]);

  useEffect(() => {
    const parentId = focusedTask?.parentTaskId;
    if (!parentId) {
      setContextAssignees(eligibleAssignees);
      return;
    }
    let active = true;
    taskApi.getAssignableEmployees({ parentTaskId: parentId })
      .then((groups) => {
        if (!active) return;
        const flat = flattenEligibleAssignees(groups);
        setContextAssignees(flat.length > 0 ? flat : eligibleAssignees);
      })
      .catch(() => {
        if (active) setContextAssignees(eligibleAssignees);
      });
    return () => { active = false; };
  }, [focusedTask?.parentTaskId, eligibleAssignees]);

  const filteredTasks = useMemo(() => {
    const q = taskSearch.trim().toLowerCase();
    return assignableTasks.filter((t) => {
      if (!q) return true;
      return (
        String(t.title || '').toLowerCase().includes(q) ||
        String(t.taskCode || '').toLowerCase().includes(q)
      );
    });
  }, [assignableTasks, taskSearch]);

  const filteredEmployees = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    return contextAssignees.filter((e) => {
      if (deptFilter !== 'ALL' && String(e.departmentId) !== String(deptFilter)) return false;
      if (branchFilter !== 'ALL' && String(e.branchId) !== String(branchFilter)) return false;
      if (!q) return true;
      return (
        String(e.name || '').toLowerCase().includes(q) ||
        String(e.employeeCode || '').toLowerCase().includes(q)
      );
    });
  }, [contextAssignees, empSearch, deptFilter, branchFilter]);

  const toggleTask = (id) => {
    setSelectedTaskIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
        if (activeTaskIdForPick === id) setActiveTaskIdForPick(null);
      } else {
        next.add(id);
        setActiveTaskIdForPick(id);
      }
      return next;
    });
  };

  const toggleBatchAssignee = (empId) => {
    if (mode === 'INDIVIDUAL') {
      // In INDIVIDUAL mode, clicking an employee assigns them to the focused task (or next unmapped selected task)
      const targetTaskId =
        activeTaskIdForPick ||
        [...selectedTaskIds].find((tid) => !individualMap[tid]) ||
        [...selectedTaskIds][0];
      if (!targetTaskId) {
        toast.info('Select a task first', 'Check a task on the left side, then pick its assignee.');
        return;
      }
      setIndividualMap((prev) => ({ ...prev, [targetTaskId]: empId }));
      const nextUnmapped = [...selectedTaskIds].find((tid) => tid !== targetTaskId && !individualMap[tid]);
      if (nextUnmapped) setActiveTaskIdForPick(nextUnmapped);
      return;
    }

    setBatchAssigneeIds((prev) => {
      const next = new Set(prev);
      if (next.has(empId)) next.delete(empId);
      else next.add(empId);
      return next;
    });
  };

  const previewCount = useMemo(() => {
    const taskCount = selectedTaskIds.size;
    if (mode === 'INDIVIDUAL') {
      return [...selectedTaskIds].filter((tid) => Boolean(individualMap[tid])).length;
    }
    if (mode === 'SHARED') {
      return taskCount > 0 && batchAssigneeIds.size > 0 ? taskCount : 0;
    }
    return taskCount * batchAssigneeIds.size;
  }, [mode, selectedTaskIds, individualMap, batchAssigneeIds]);

  const handleConfirm = async () => {
    if (selectedTaskIds.size === 0) {
      toast.warning('Select Tasks', 'Select at least one task on the left panel.');
      return;
    }
    setSubmitting(true);
    setSkippedReport([]);
    try {
      let payload;
      if (mode === 'INDIVIDUAL') {
        const mappings = [...selectedTaskIds]
          .filter((tid) => Boolean(individualMap[tid]))
          .map((tid) => ({
            taskId: tid,
            assigneeIds: [Number(individualMap[tid])],
          }));
        if (mappings.length !== selectedTaskIds.size) {
          toast.warning('Incomplete Mapping', 'Each selected task must have an assignee in Individual mode.');
          setSubmitting(false);
          return;
        }
        payload = {
          assignmentMode: 'INDIVIDUAL',
          assignments: mappings,
          skipOnLeaveOverlap,
        };
      } else {
        if (batchAssigneeIds.size === 0) {
          toast.warning('Select Assignees', 'Select at least one assignee on the right panel.');
          setSubmitting(false);
          return;
        }
        payload = {
          assignmentMode: mode, // ALL_TO_ALL or SHARED
          taskIds: [...selectedTaskIds],
          assigneeIds: [...batchAssigneeIds],
          skipOnLeaveOverlap,
        };
      }

      const res = await taskApi.bulkAssign(payload);
      const createdCount = res?.createdCount ?? previewCount;
      const skipped = Array.isArray(res?.skipped) ? res.skipped : [];
      if (skipped.length > 0) {
        setSkippedReport(skipped);
        toast.warning(
          'Partial Assignment',
          `${createdCount} assigned, ${skipped.length} skipped because of approved leave.`
        );
        onAssigned?.(res);
      } else {
        toast.success('Assigned Successfully', `${createdCount} assignment(s) saved in PostgreSQL.`);
        onAssigned?.(res);
        onClose();
      }
    } catch (err) {
      toast.error('Assignment Failed', err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="cu-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="cu-modal" style={{ width: 'min(1060px, 100%)' }} onClick={(e) => e.stopPropagation()}>
        <div className="cu-modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FaUserCheck color="#DC2626" />
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Assign Tasks</h3>
          </div>
          <button type="button" className="cu-icon-btn" onClick={onClose} aria-label="Close">
            <FaTimes size={12} />
          </button>
        </div>

        <div className="cu-modal-body">
          {/* Assignment Mode Switcher */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap',
              padding: '10px 12px',
              background: '#F9FAFB',
              borderRadius: 8,
              border: '1px solid #E5E7EB',
              marginBottom: 14,
            }}
          >
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer', fontWeight: mode === 'INDIVIDUAL' ? 600 : 400 }}>
                <input
                  type="radio"
                  name="assignMode"
                  checked={mode === 'INDIVIDUAL'}
                  onChange={() => setMode('INDIVIDUAL')}
                />
                <span>Mode A: Individual Mapping (Default — 1 task → 1 assignee)</span>
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer', fontWeight: mode === 'ALL_TO_ALL' ? 600 : 400 }}>
                <input
                  type="radio"
                  name="assignMode"
                  checked={mode === 'ALL_TO_ALL'}
                  onChange={() => setMode('ALL_TO_ALL')}
                />
                <span>Mode B: Separate Copies to All Selected Users</span>
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer', fontWeight: mode === 'SHARED' ? 600 : 400 }}>
                <input
                  type="radio"
                  name="assignMode"
                  checked={mode === 'SHARED'}
                  onChange={() => setMode('SHARED')}
                />
                <span>Shared Task (Multi-Assignee)</span>
              </label>
            </div>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={skipOnLeaveOverlap}
                onChange={(e) => setSkipOnLeaveOverlap(e.target.checked)}
              />
              <span>Skip on approved leave overlap</span>
            </label>
          </div>

          {/* Two-Side Split Panel */}
          <div className="cu-two-col">
            {/* LEFT: Tasks */}
            <div style={{ border: '1px solid #E5E7EB', borderRadius: 8, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 13 }}>1. Select Tasks ({selectedTaskIds.size})</strong>
                <div className="cu-search-box" style={{ flex: '0 0 180px' }}>
                  <FaSearch size={11} />
                  <input
                    type="text"
                    className="cu-input"
                    style={{ width: '100%', height: 28, fontSize: 12 }}
                    placeholder="Search tasks…"
                    value={taskSearch}
                    onChange={(e) => setTaskSearch(e.target.value)}
                  />
                </div>
              </div>

              <div style={{ maxHeight: 340, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                {filteredTasks.map((t) => {
                  const checked = selectedTaskIds.has(t.id);
                  const mappedEmpId = individualMap[t.id];
                  const mappedEmp = eligibleAssignees.find((e) => Number(e.id) === Number(mappedEmpId));
                  const focused = activeTaskIdForPick === t.id;
                  return (
                    <div
                      key={t.id}
                      onClick={() => checked && setActiveTaskIdForPick(t.id)}
                      style={{
                        border: `1px solid ${focused ? '#DC2626' : checked ? '#FCA5A5' : '#E5E7EB'}`,
                        background: checked ? '#FEF2F2' : '#FFFFFF',
                        borderRadius: 7,
                        padding: '8px 10px',
                        fontSize: 12.5,
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer', margin: 0, flex: 1 }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleTask(t.id)}
                          />
                          <span className="cu-code-pill">{t.taskCode}</span>
                          <span style={{ fontWeight: 600 }}>{t.title}</span>
                        </label>
                        <span style={{ fontSize: 11, color: '#64748B' }}>{t.priority}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4, fontSize: 11.5, color: '#64748B' }}>
                        <span>Due: {formatDisplayDate(t.dueDate)} · Current: {t.assignedTo || 'Unassigned'}</span>
                        {mode === 'INDIVIDUAL' && checked && (
                          <select
                            className="cu-select"
                            style={{ height: 24, fontSize: 11.5 }}
                            value={mappedEmpId || ''}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) =>
                              setIndividualMap((prev) => ({
                                ...prev,
                                [t.id]: e.target.value ? Number(e.target.value) : '',
                              }))
                            }
                          >
                            <option value="">Pick assignee…</option>
                            {eligibleAssignees.map((emp) => (
                              <option key={emp.id} value={emp.id}>
                                {emp.name}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                      {mode === 'INDIVIDUAL' && mappedEmp && (
                        <div style={{ marginTop: 4, fontSize: 11.5, color: '#16A34A', fontWeight: 600 }}>
                          → Assigned to: {mappedEmp.name}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* RIGHT: Eligible Assignees */}
            <div style={{ border: '1px solid #E5E7EB', borderRadius: 8, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <strong style={{ fontSize: 13 }}>
                  2. Eligible Assignees ({mode === 'INDIVIDUAL' ? 'Click to map' : batchAssigneeIds.size})
                </strong>
                <div className="cu-search-box" style={{ flex: '1 1 150px' }}>
                  <FaSearch size={11} />
                  <input
                    type="text"
                    className="cu-input"
                    style={{ width: '100%', height: 28, fontSize: 12 }}
                    placeholder="Search name or code…"
                    value={empSearch}
                    onChange={(e) => setEmpSearch(e.target.value)}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', gap: 6 }}>
                <select
                  className="cu-select"
                  style={{ flex: 1, height: 28, fontSize: 12 }}
                  value={branchFilter}
                  onChange={(e) => setBranchFilter(e.target.value)}
                >
                  <option value="ALL">All Branches</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
                <select
                  className="cu-select"
                  style={{ flex: 1, height: 28, fontSize: 12 }}
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                >
                  <option value="ALL">All Departments</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </div>

              <div style={{ maxHeight: 300, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                {filteredEmployees.map((emp) => {
                  const isCheckedBatch = batchAssigneeIds.has(emp.id);
                  const isFocusedMapped =
                    mode === 'INDIVIDUAL' &&
                    activeTaskIdForPick &&
                    Number(individualMap[activeTaskIdForPick]) === Number(emp.id);
                  return (
                    <label
                      key={emp.id}
                      style={{
                        border: `1px solid ${isCheckedBatch || isFocusedMapped ? '#DC2626' : '#E5E7EB'}`,
                        background: isCheckedBatch || isFocusedMapped ? '#FEF2F2' : '#FFFFFF',
                        borderRadius: 7,
                        padding: '8px 10px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        cursor: 'pointer',
                        fontSize: 12.5,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <input
                          type={mode === 'INDIVIDUAL' ? 'radio' : 'checkbox'}
                          name="indivAssigneePick"
                          checked={mode === 'INDIVIDUAL' ? isFocusedMapped : isCheckedBatch}
                          onChange={() => toggleBatchAssignee(emp.id)}
                        />
                        <div>
                          <div style={{ fontWeight: 600 }}>
                            {emp.name}{' '}
                            {emp.employeeCode && (
                              <span className="cu-code-pill" style={{ marginLeft: 4 }}>{emp.employeeCode}</span>
                            )}
                          </div>
                          <div style={{ fontSize: 11.5, color: '#64748B' }}>
                            {emp.role} · {emp.department || '—'}
                          </div>
                        </div>
                      </div>
                      <span className="cu-code-pill" title="Active tasks">
                        {emp.activeTaskCount ?? 0} active
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          {skippedReport.length > 0 && (
            <div style={{ marginTop: 12, padding: 10, borderRadius: 8, background: '#FFFBEB', border: '1px solid #FCD34D', fontSize: 12.5 }}>
              <div style={{ fontWeight: 600, color: '#92400E', display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                <FaExclamationTriangle /> Skipped due to Approved Leave
              </div>
              {skippedReport.map((s, i) => (
                <div key={i} style={{ color: '#78350F' }}>
                  • <strong>{s.taskTitle}</strong> → {s.assigneeName}: {s.reason}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="cu-modal-foot">
          <div style={{ fontSize: 12.5, color: '#111827' }}>
            Preview: <strong>{previewCount}</strong>{' '}
            {mode === 'INDIVIDUAL'
              ? 'individual assignment(s)'
              : mode === 'SHARED'
                ? `shared task assignment(s) across ${batchAssigneeIds.size} user(s)`
                : 'task copy/assignment(s) will be created'}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="cu-btn cu-btn-outline" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="cu-btn cu-btn-primary"
              disabled={submitting || previewCount === 0}
              onClick={handleConfirm}
            >
              {submitting ? 'Assigning…' : `Confirm Assignment (${previewCount})`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
