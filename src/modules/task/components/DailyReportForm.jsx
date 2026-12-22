import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  FaTasks, FaClock, FaLink, FaPaperclip, FaPaperPlane,
  FaSave, FaLock, FaCheckCircle, FaExclamationCircle
} from 'react-icons/fa';
import { taskApi } from '../api/taskApi';
import { cleanPersonName, toLocalDateStr } from '../../../Task/taskAccess';
import { getStoredUser, collectMyIds } from '../../../Task/taskScope';
import { toast } from '../../../components/Toast';

/**
 * Simplified Employee Daily Report form (Section 4):
 * - Excludes Start Date, End Date, and manual Employee/Manager dropdowns
 * - Auto-populates Employee ID/Name, Manager, Task ID, Report Date (backend business date), Day Number & time
 * - Displays explanatory lock banner when daily reporting is disabled
 */
export default function DailyReportForm({
  tasks = [],
  fixedTask = null,
  submissions = [],
  onSubmitted,
  onCancel,
}) {
  const currentUser = getStoredUser();
  const myIds = useMemo(() => collectMyIds(currentUser), [currentUser]);
  const todayStr = toLocalDateStr(new Date());

  const [selectedParentId, setSelectedParentId] = useState(fixedTask ? String(fixedTask.id) : '');
  const [selectedSubtaskId, setSelectedSubtaskId] = useState('');
  const [workDescription, setWorkDescription] = useState('');
  const [hoursWorked, setHoursWorked] = useState('');
  const [completionPct, setCompletionPct] = useState(fixedTask?.progress ?? 0);
  const [pendingWork, setPendingWork] = useState('');
  const [blockers, setBlockers] = useState('');
  const [tomorrowPlan, setTomorrowPlan] = useState('');
  const [proofLink, setProofLink] = useState('');
  const [proofFile, setProofFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [taskReports, setTaskReports] = useState([]);
  const [loadingTaskHistory, setLoadingTaskHistory] = useState(false);
  const fileRef = useRef(null);

  const flatTasks = useMemo(() => {
    const out = [];
    const seen = new Set();
    const visit = (arr) => {
      (arr || []).forEach((t) => {
        if (!t || t.id == null || seen.has(String(t.id))) return;
        seen.add(String(t.id));
        out.push(t);
        if (Array.isArray(t.subtasks)) visit(t.subtasks);
      });
    };
    visit(fixedTask ? [fixedTask] : tasks);
    return out;
  }, [fixedTask, tasks]);

  const parentTasks = useMemo(
    () => flatTasks.filter((t) => !t.parentTaskId || (fixedTask && String(t.id) === String(fixedTask.id))),
    [flatTasks, fixedTask]
  );

  const availableSubtasks = useMemo(() => {
    if (!selectedParentId) return [];
    return flatTasks.filter((t) => String(t.parentTaskId || '') === String(selectedParentId));
  }, [flatTasks, selectedParentId]);

  const targetTask = useMemo(() => {
    if (selectedSubtaskId) {
      return flatTasks.find((t) => String(t.id) === String(selectedSubtaskId)) || null;
    }
    return flatTasks.find((t) => String(t.id) === String(selectedParentId)) || null;
  }, [flatTasks, selectedParentId, selectedSubtaskId]);

  useEffect(() => {
    if (fixedTask) {
      setSelectedParentId(String(fixedTask.id));
      setCompletionPct(Number(fixedTask.reportedProgress ?? fixedTask.approvedProgress ?? fixedTask.progress) || 0);
    }
  }, [fixedTask]);

  useEffect(() => {
    if (!targetTask?.id) {
      setTaskReports([]);
      return undefined;
    }
    let active = true;
    setLoadingTaskHistory(true);
    taskApi.getDailyReports(targetTask.id)
      .then((list) => {
        if (!active) return;
        setTaskReports(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        if (active) setTaskReports([]);
      })
      .finally(() => {
        if (active) setLoadingTaskHistory(false);
      });
    return () => { active = false; };
  }, [targetTask?.id]);

  // Pre-fill existing draft for today if one exists
  const existingTodayReport = useMemo(() => {
    if (!targetTask?.id) return null;
    const pool = [...taskReports, ...(Array.isArray(submissions) ? submissions : [])];
    return pool.find((r) => {
      if (!r || String(r.taskId ?? targetTask.id) !== String(targetTask.id)) return false;
      if (r.finalSubmission) return false;
      const rDate = toLocalDateStr(r.reportDate || r.workDate || r.submissionDate || r.submittedAt);
      if (rDate !== todayStr) return false;
      if (r.employeeId != null && myIds.size > 0) return myIds.has(String(r.employeeId));
      return true;
    }) || null;
  }, [targetTask?.id, taskReports, submissions, todayStr, myIds]);

  useEffect(() => {
    if (existingTodayReport && existingTodayReport.isDraft) {
      setWorkDescription(existingTodayReport.workDescription || existingTodayReport.completedWork || '');
      setHoursWorked(existingTodayReport.hoursWorked != null ? String(existingTodayReport.hoursWorked) : '');
      setCompletionPct(existingTodayReport.completionPercentage ?? targetTask?.progress ?? 0);
      setPendingWork(existingTodayReport.remainingWork || '');
      setBlockers(existingTodayReport.blockers || '');
      setTomorrowPlan(existingTodayReport.tomorrowPlan || existingTodayReport.plannedWork || '');
      setProofLink(existingTodayReport.proofLink || '');
    }
  }, [existingTodayReport, targetTask?.progress]);

  const computeDayNum = () => {
    if (!targetTask) return 1;
    const startRaw = targetTask.startDate || targetTask.createdAt;
    if (!startRaw) return 1;
    const s = new Date(`${toLocalDateStr(startRaw)}T00:00:00`);
    const t = new Date(`${todayStr}T00:00:00`);
    if (isNaN(s) || isNaN(t) || t < s) return 1;
    return Math.round((t - s) / 86400000) + 1;
  };

  // Determine exact availability lock reason (Section 4)
  const lockReason = useMemo(() => {
    if (!targetTask) return '';
    if (targetTask.status === 'COMPLETED') {
      return 'This task has been completed. Further daily reports are disabled.';
    }
    if (targetTask.status === 'CANCELLED' || targetTask.status === 'REJECTED') {
      return `This task is ${targetTask.status.toLowerCase()}. Further daily reports are disabled.`;
    }
    if (targetTask.status === 'IN_REVIEW') {
      return 'Final work submission is pending manager review. Daily reports are disabled until reviewed.';
    }
    if (targetTask.status === 'DRAFT') {
      return 'Draft tasks must be assigned and started before submitting daily reports.';
    }
    if (targetTask.startDate && toLocalDateStr(targetTask.startDate) > todayStr) {
      return `Daily reporting opens on the task start date (${toLocalDateStr(targetTask.startDate)}).`;
    }
    const effDue = targetTask.effectiveDueDate || targetTask.dueDate;
    if (effDue && toLocalDateStr(effDue) < todayStr) {
      return `Task deadline (${toLocalDateStr(effDue)}) has expired. Further daily reports are disabled until an authorized deadline extension is granted.`;
    }
    if (targetTask.hasApprovedLeaveOverlap && Array.isArray(targetTask.approvedLeaveOverlapDates)
        && targetTask.approvedLeaveOverlapDates.includes(todayStr)) {
      const overlapDays = Number(targetTask.approvedLeaveOverlapDays ?? 1);
      const isSingleHalfDay = targetTask.approvedLeaveOverlapDates.length === 1 && overlapDays > 0 && overlapDays < 1;
      if (!isSingleHalfDay) {
        return 'Today overlaps with your approved leave. Daily reporting is disabled for full-day leave (half-day leave allows up to 5 hours).';
      }
    }
    if (existingTodayReport && !existingTodayReport.isDraft && existingTodayReport.status !== 'REJECTED') {
      return `Today's daily report (${todayStr}) is already ${existingTodayReport.status.toLowerCase()} and read-only until changes are requested.`;
    }
    return '';
  }, [targetTask, todayStr, existingTodayReport]);

  const handleAction = async (saveAsDraft) => {
    setErrorMsg('');
    if (!targetTask) {
      setErrorMsg('Please select an assigned task.');
      return;
    }
    if (!saveAsDraft && !workDescription.trim()) {
      setErrorMsg("Please enter Today's Work Description.");
      return;
    }
    const hrs = hoursWorked === '' ? null : Number(hoursWorked);
    if (hrs != null && (!Number.isFinite(hrs) || hrs < 0 || hrs > 24)) {
      setErrorMsg('Hours worked must be between 0 and 24.');
      return;
    }
    const pct = Number(completionPct);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      setErrorMsg('Completion percentage must be between 0 and 100.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        workDescription: workDescription.trim() || (saveAsDraft ? 'Draft in progress' : ''),
        hoursWorked: hrs,
        completionPercentage: pct,
        remainingWork: pendingWork.trim() || null,
        blockers: blockers.trim() || null,
        tomorrowPlan: tomorrowPlan.trim() || null,
        plannedWork: tomorrowPlan.trim() || null,
        proofLink: proofLink.trim() || null,
        saveAsDraft,
      };

      let savedReport;
      if (existingTodayReport?.isDraft) {
        savedReport = await taskApi.updateDailyReport(existingTodayReport.id, payload);
        if (!saveAsDraft) {
          savedReport = await taskApi.submitDailyReport(savedReport.id);
        }
      } else {
        savedReport = await taskApi.createDailyReport(targetTask.id, payload);
      }

      if (proofFile && savedReport?.id) {
        await taskApi.uploadDailyReportProof(savedReport.id, proofFile);
      }

      toast.success(
        saveAsDraft ? 'Draft Saved' : 'Daily Report Submitted',
        saveAsDraft ? 'Draft saved for today.' : 'Daily report submitted for manager review.'
      );
      if (!saveAsDraft) {
        setWorkDescription('');
        setHoursWorked('');
        setPendingWork('');
        setBlockers('');
        setTomorrowPlan('');
        setProofLink('');
        setProofFile(null);
        if (fileRef.current) fileRef.current.value = '';
      }
      onSubmitted?.(savedReport);
    } catch (err) {
      const msg = err?.message || 'Unable to save daily report';
      setErrorMsg(msg);
      toast.error('Daily Report', msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="cu-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="cu-card-header" style={{ marginBottom: 0 }}>
        <h3 className="cu-card-title">
          <FaTasks size={13} color="#4F46E5" /> Daily Work Report
        </h3>
        <span style={{ fontSize: 12, color: '#64748B' }}>
          Date: <strong>{todayStr}</strong>
          {targetTask ? ` · Day #${computeDayNum()}` : ''}
        </span>
      </div>

      {/* Auto-populated metadata banner (no manual employee/manager/date pickers) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
          gap: 8,
          padding: '8px 10px',
          background: '#F8FAFC',
          border: '1px solid #E2E8F0',
          borderRadius: 8,
          fontSize: 12,
        }}
      >
        <div>
          <div style={{ color: '#64748B', fontSize: 10.5 }}>Employee</div>
          <div style={{ fontWeight: 600 }}>
            {cleanPersonName(currentUser) || 'Current User'} (#{currentUser?.employeeId || currentUser?.id || '—'})
          </div>
        </div>
        <div>
          <div style={{ color: '#64748B', fontSize: 10.5 }}>Manager</div>
          <div style={{ fontWeight: 600 }}>
            {targetTask?.assignedBy || cleanPersonName(currentUser?.managerName) || 'Assigned Manager'}
          </div>
        </div>
        <div>
          <div style={{ color: '#64748B', fontSize: 10.5 }}>Business Date / Time</div>
          <div style={{ fontWeight: 600 }}>
            {todayStr} · {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </div>
        </div>
      </div>

      {/* Task & optional subtask selectors */}
      <div style={{ display: 'grid', gridTemplateColumns: availableSubtasks.length > 0 ? '1fr 1fr' : '1fr', gap: 10 }}>
        <div>
          <label style={{ fontSize: 12, fontWeight: 600, color: '#334155', display: 'block', marginBottom: 4 }}>
            Assigned Task *
          </label>
          {fixedTask ? (
            <input
              type="text"
              className="cu-input"
              readOnly
              value={`${fixedTask.taskCode || `TSK-${fixedTask.id}`} — ${fixedTask.title}`}
            />
          ) : (
            <select
              className="cu-select"
              style={{ width: '100%' }}
              value={selectedParentId}
              onChange={(e) => {
                setSelectedParentId(e.target.value);
                setSelectedSubtaskId('');
                setErrorMsg('');
                const found = parentTasks.find((t) => String(t.id) === String(e.target.value));
                if (found) setCompletionPct(Number(found.reportedProgress ?? found.approvedProgress ?? found.progress) || 0);
              }}
            >
              <option value="">Select assigned task…</option>
              {parentTasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.taskCode || `TSK-${t.id}`} — {t.title} ({t.status})
                </option>
              ))}
            </select>
          )}
        </div>

        {availableSubtasks.length > 0 && (
          <div>
            <label style={{ fontSize: 12, fontWeight: 600, color: '#334155', display: 'block', marginBottom: 4 }}>
              Assigned Subtask (Optional)
            </label>
            <select
              className="cu-select"
              style={{ width: '100%' }}
              value={selectedSubtaskId}
              onChange={(e) => {
                setSelectedSubtaskId(e.target.value);
                const sub = availableSubtasks.find((s) => String(s.id) === String(e.target.value));
                if (sub) setCompletionPct(Number(sub.reportedProgress ?? sub.approvedProgress ?? sub.progress) || 0);
              }}
            >
              <option value="">Report on parent task</option>
              {availableSubtasks.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.taskCode || `TSK-${s.id}`} — {s.title} ({s.status})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {loadingTaskHistory ? (
        <div className="cu-skeleton" style={{ height: 60 }} />
      ) : lockReason ? (
        <div
          style={{
            padding: '12px 14px',
            borderRadius: 8,
            background: '#F8FAFC',
            border: '1px solid #CBD5E1',
            color: '#334155',
            fontSize: 13,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <FaLock color="#64748B" />
          <span>{lockReason}</span>
        </div>
      ) : targetTask ? (
        <>
          {existingTodayReport?.status === 'REJECTED' && existingTodayReport?.reviewFeedback && (
            <div style={{ padding: '8px 12px', borderRadius: 8, background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', fontSize: 12.5 }}>
              <FaExclamationCircle size={12} /> <strong>Revision Requested:</strong> {existingTodayReport.reviewFeedback}
            </div>
          )}

          <div>
            <label style={{ fontSize: 12, fontWeight: 600, color: '#334155', display: 'block', marginBottom: 4 }}>
              Today's Work Description *
            </label>
            <textarea
              rows={3}
              className="cu-input"
              style={{ height: 'auto', padding: 8, width: '100%' }}
              placeholder="Describe the concrete work completed today…"
              value={workDescription}
              onChange={(e) => setWorkDescription(e.target.value)}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600, color: '#334155', display: 'block', marginBottom: 4 }}>
                <FaClock size={10} /> Hours Worked *
              </label>
              <input
                type="number"
                min="0"
                max="24"
                step="0.5"
                className="cu-input"
                style={{ width: '100%' }}
                placeholder="e.g. 4"
                value={hoursWorked}
                onChange={(e) => setHoursWorked(e.target.value)}
              />
            </div>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600, color: '#334155', display: 'block', marginBottom: 4 }}>
                <FaCheckCircle size={10} /> Completion % (0–100)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                className="cu-input"
                style={{ width: '100%' }}
                value={completionPct}
                onChange={(e) => setCompletionPct(e.target.value)}
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600, color: '#334155', display: 'block', marginBottom: 4 }}>
                Pending Work
              </label>
              <input
                type="text"
                className="cu-input"
                style={{ width: '100%' }}
                placeholder="Remaining items on this assignment…"
                value={pendingWork}
                onChange={(e) => setPendingWork(e.target.value)}
              />
            </div>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600, color: '#334155', display: 'block', marginBottom: 4 }}>
                Blockers (Optional)
              </label>
              <input
                type="text"
                className="cu-input"
                style={{ width: '100%' }}
                placeholder="Dependencies or issues needing help…"
                value={blockers}
                onChange={(e) => setBlockers(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label style={{ fontSize: 12, fontWeight: 600, color: '#334155', display: 'block', marginBottom: 4 }}>
              Tomorrow's Plan
            </label>
            <input
              type="text"
              className="cu-input"
              style={{ width: '100%' }}
              placeholder="Next working day plan…"
              value={tomorrowPlan}
              onChange={(e) => setTomorrowPlan(e.target.value)}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600, color: '#334155', display: 'block', marginBottom: 4 }}>
                <FaPaperclip size={10} /> Upload Work Proof (Optional)
              </label>
              <input
                ref={fileRef}
                type="file"
                className="cu-input"
                style={{ padding: 5, width: '100%' }}
                onChange={(e) => setProofFile(e.target.files?.[0] || null)}
              />
            </div>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600, color: '#334155', display: 'block', marginBottom: 4 }}>
                <FaLink size={10} /> Work URL (Optional)
              </label>
              <input
                type="url"
                className="cu-input"
                style={{ width: '100%' }}
                placeholder="https://github.com/... or doc link"
                value={proofLink}
                onChange={(e) => setProofLink(e.target.value)}
              />
            </div>
          </div>

          {errorMsg && (
            <div style={{ padding: '8px 10px', borderRadius: 6, background: '#FEF2F2', color: '#991B1B', fontSize: 12 }}>
              {errorMsg}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
            {onCancel && (
              <button type="button" className="cu-btn cu-btn-outline cu-btn-sm" disabled={submitting} onClick={onCancel}>
                Cancel
              </button>
            )}
            <button
              type="button"
              className="cu-btn cu-btn-outline cu-btn-sm"
              disabled={submitting}
              onClick={() => handleAction(true)}
            >
              <FaSave size={11} /> Save Draft
            </button>
            <button
              type="button"
              className="cu-btn cu-btn-primary cu-btn-sm"
              disabled={submitting}
              onClick={() => handleAction(false)}
            >
              <FaPaperPlane size={11} /> {submitting ? 'Submitting…' : 'Submit Report'}
            </button>
          </div>
        </>
      ) : (
        <div style={{ fontSize: 13, color: '#64748B', padding: '8px 0' }}>
          Select one of your active tasks above to log today&apos;s daily report.
        </div>
      )}
    </div>
  );
}
