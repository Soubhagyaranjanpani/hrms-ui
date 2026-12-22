import React from 'react';
import { FaSitemap, FaExclamationTriangle } from 'react-icons/fa';
import ProgressBar from './ProgressBar';
import { STATUS_META_MAP, PRIORITY_META_MAP, formatDisplayDate } from '../../utils/taskUiHelpers';
import { cleanPersonName } from '../../../../Task/taskAccess';

export default function TaskProgressCard({ task, onOpenTask }) {
  const st = STATUS_META_MAP[task.status] || { label: task.status, bg: '#F1F5F9', color: '#475569' };
  const pr = PRIORITY_META_MAP[task.priority] || { label: task.priority || 'MEDIUM', bg: '#F1F5F9', color: '#475569' };

  return (
    <div
      className="cu-card"
      style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 8, cursor: 'pointer' }}
      onClick={() => onOpenTask && onOpenTask(task.id)}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span className="cu-code-pill">{task.taskCode}</span>
        <span className="cu-status-pill" style={{ background: st.bg, color: st.color }}>{st.label}</span>
      </div>
      <div style={{ fontSize: 13.5, fontWeight: 600, color: '#111827' }}>{task.title}</div>
      <div style={{ fontSize: 12, color: '#64748B', display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <span>{cleanPersonName(task.assignedToName) || 'Unassigned'}</span>
        {task.departmentName && <span>· {task.departmentName}</span>}
      </div>
      <ProgressBar value={task.approvedProgress} reportedValue={task.reportedProgress} />
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11.5, color: '#64748B' }}>
        <span className="cu-priority-pill" style={{ background: pr.bg, color: pr.color }}>{pr.label}</span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          {task.subtaskCount > 0 && (
            <span><FaSitemap size={10} /> {task.completedSubtaskCount}/{task.subtaskCount}</span>
          )}
          <span style={{ color: task.overdue ? '#DC2626' : '#64748B', fontWeight: task.overdue ? 600 : 400 }}>
            {task.overdue && <FaExclamationTriangle size={10} style={{ marginRight: 3 }} />}
            {formatDisplayDate(task.dueDate)}
          </span>
        </span>
      </div>
    </div>
  );
}
