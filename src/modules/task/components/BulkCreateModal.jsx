import React, { useState, useEffect } from 'react';
import { FaTimes, FaPlus, FaTrash, FaLayerGroup } from 'react-icons/fa';
import { PRIORITY_OPTIONS, toLocalDateTimeIso, flattenEligibleAssignees } from '../utils/taskUiHelpers';
import { taskApi } from '../api/taskApi';
import { toast } from '../../../components/Toast';

const newRow = () => ({
  title: '',
  priority: 'MEDIUM',
  startDate: '',
  dueDate: '',
  estimatedHours: '',
  assignedToId: '',
});

export default function BulkCreateModal({
  eligibleAssignees = [],
  parentTask = null,
  onClose,
  onCreated,
}) {
  const [rows, setRows] = useState([newRow(), newRow(), newRow(), newRow(), newRow()]);
  const [skipOnLeaveOverlap, setSkipOnLeaveOverlap] = useState(true);
  const [saving, setSaving] = useState(false);
  const [modalAssignees, setModalAssignees] = useState(eligibleAssignees);

  useEffect(() => {
    if (!parentTask?.id) {
      setModalAssignees(eligibleAssignees);
      return;
    }
    let active = true;
    taskApi.getAssignableEmployees({ parentTaskId: parentTask.id })
      .then((groups) => {
        if (!active) return;
        const flat = flattenEligibleAssignees(groups);
        setModalAssignees(flat.length > 0 ? flat : eligibleAssignees);
      })
      .catch(() => {
        if (active) setModalAssignees(eligibleAssignees);
      });
    return () => { active = false; };
  }, [parentTask?.id, eligibleAssignees]);

  const updateRow = (idx, key, value) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [key]: value } : r)));
  };

  const addRow = () => setRows((prev) => [...prev, newRow()]);
  const removeRow = (idx) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSave = async (asDraft) => {
    const valid = rows.filter((r) => r.title.trim());
    if (valid.length === 0) {
      toast.warning('Validation', 'Enter at least one task title');
      return;
    }
    if (!asDraft) {
      const missingAssignee = valid.find((r) => !r.assignedToId);
      const missingDue = valid.find((r) => !r.dueDate);
      if (missingAssignee) {
        toast.warning('Assignee Required', `Select an assignee for "${missingAssignee.title}" or Save as Drafts`);
        return;
      }
      if (missingDue) {
        toast.warning('Due Date Required', `Select a due date for "${missingDue.title}" or Save as Drafts`);
        return;
      }
    }

    setSaving(true);
    try {
      const payload = {
        saveAsDraft: asDraft,
        skipOnLeaveOverlap,
        useAssigneeDepartment: true,
        tasks: valid.map((r) => ({
          title: r.title.trim(),
          priority: r.priority,
          status: asDraft || !r.assignedToId ? 'DRAFT' : 'PENDING_APPROVAL',
          assignedToId: !asDraft && r.assignedToId ? Number(r.assignedToId) : null,
          startDate: toLocalDateTimeIso(r.startDate, false),
          dueDate: toLocalDateTimeIso(r.dueDate, true),
          estimatedHours: r.estimatedHours !== '' ? Number(r.estimatedHours) : null,
          parentTaskId: parentTask?.id || null,
        })),
      };
      const res = await taskApi.bulkCreate(payload);
      const createdCount = res?.createdCount ?? valid.length;
      const skippedCount = res?.skippedCount ?? 0;
      toast.success(
        asDraft ? 'Drafts Saved' : 'Tasks Created',
        `${createdCount} task(s) persisted in PostgreSQL${skippedCount > 0 ? `, ${skippedCount} skipped due to leave overlap` : ''}`
      );
      onCreated?.(res);
      onClose();
    } catch (err) {
      toast.error('Bulk Create Failed', err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="cu-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="cu-modal" onClick={(e) => e.stopPropagation()}>
        <div className="cu-modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FaLayerGroup color="#DC2626" />
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
              {parentTask ? `Bulk Create Subtasks under ${parentTask.taskCode}` : 'Bulk Task Creation'}
            </h3>
          </div>
          <button type="button" className="cu-icon-btn" onClick={onClose} aria-label="Close">
            <FaTimes size={12} />
          </button>
        </div>

        <div className="cu-modal-body">
          <div style={{ fontSize: 12.5, color: '#64748B', marginBottom: 10 }}>
            Create multiple tasks at once. Save as Drafts to assign individually later in the two-side Assign Tasks panel.
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table className="cu-table" style={{ minWidth: 720 }}>
              <thead>
                <tr>
                  <th style={{ width: 32 }}>#</th>
                  <th>Task Title *</th>
                  <th>Priority</th>
                  <th>Start Date</th>
                  <th>Due Date</th>
                  <th>Est. Hrs</th>
                  <th>Optional Assignee</th>
                  <th style={{ width: 40 }} />
                </tr>
              </thead>
              <tbody>
                {rows.map((r, idx) => (
                  <tr key={idx}>
                    <td>{idx + 1}</td>
                    <td>
                      <input
                        type="text"
                        className="cu-input"
                        style={{ width: '100%' }}
                        placeholder={`Task ${idx + 1} title…`}
                        value={r.title}
                        onChange={(e) => updateRow(idx, 'title', e.target.value)}
                      />
                    </td>
                    <td>
                      <select
                        className="cu-select"
                        value={r.priority}
                        onChange={(e) => updateRow(idx, 'priority', e.target.value)}
                      >
                        {PRIORITY_OPTIONS.map((p) => (
                          <option key={p.value} value={p.value}>{p.label}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input
                        type="date"
                        className="cu-input"
                        value={r.startDate}
                        onChange={(e) => updateRow(idx, 'startDate', e.target.value)}
                      />
                    </td>
                    <td>
                      <input
                        type="date"
                        className="cu-input"
                        value={r.dueDate}
                        onChange={(e) => updateRow(idx, 'dueDate', e.target.value)}
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        min="0"
                        className="cu-input"
                        style={{ width: 72 }}
                        value={r.estimatedHours}
                        onChange={(e) => updateRow(idx, 'estimatedHours', e.target.value)}
                      />
                    </td>
                    <td>
                      <select
                        className="cu-select"
                        value={r.assignedToId}
                        onChange={(e) => updateRow(idx, 'assignedToId', e.target.value)}
                      >
                        <option value="">Draft (Unassigned)</option>
                        {modalAssignees.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.name} ({emp.role})
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="cu-icon-btn"
                        disabled={rows.length <= 1}
                        onClick={() => removeRow(idx)}
                        aria-label="Remove row"
                      >
                        <FaTrash size={10} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, flexWrap: 'wrap', gap: 10 }}>
            <button type="button" className="cu-btn cu-btn-outline cu-btn-sm" onClick={addRow}>
              <FaPlus size={10} /> Add Row
            </button>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={skipOnLeaveOverlap}
                onChange={(e) => setSkipOnLeaveOverlap(e.target.checked)}
              />
              <span>Skip assignees with approved overlapping leave</span>
            </label>
          </div>
        </div>

        <div className="cu-modal-foot">
          <button type="button" className="cu-btn cu-btn-outline" onClick={onClose}>
            Cancel
          </button>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="cu-btn cu-btn-outline"
              disabled={saving}
              onClick={() => handleSave(true)}
            >
              Save All as Drafts
            </button>
            <button
              type="button"
              className="cu-btn cu-btn-primary"
              disabled={saving}
              onClick={() => handleSave(false)}
            >
              {saving ? 'Saving…' : 'Save & Assign'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
