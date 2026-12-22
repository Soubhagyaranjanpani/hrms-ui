import React, { useState } from 'react';
import { FaCalendarPlus, FaCheck, FaTimes, FaCog } from 'react-icons/fa';
import { taskApi } from '../api/taskApi';
import { toast } from '../../../components/Toast';
import { formatDisplayDate, toDateInputVal } from '../utils/taskUiHelpers';

/**
 * Displays post-approval leave deadline extensions for managers/admins and allows
 * 1-click extension approval or justified dismissal, plus optional Admin auto-extension toggle.
 */
export default function DeadlineExtensionModal({
  extensions = [],
  autoExtensionEnabled = false,
  isAdmin = false,
  onClose,
  onUpdated,
}) {
  const [busyId, setBusyId] = useState(null);
  const [dismissTargetId, setDismissTargetId] = useState(null);
  const [dismissReason, setDismissReason] = useState('');
  const [selectedDates, setSelectedDates] = useState({});
  const [policyEnabled, setPolicyEnabled] = useState(Boolean(autoExtensionEnabled));
  const [savingPolicy, setSavingPolicy] = useState(false);

  const handleApply = async (ext) => {
    const chosenDate = selectedDates[ext.id] ?? toDateInputVal(ext.revisedDueDate);
    setBusyId(ext.id);
    try {
      await taskApi.applyDeadlineExtension(ext.id, ext.reason, chosenDate || undefined);
      toast.success('Deadline Extended', `Updated "${ext.taskTitle}" to ${formatDisplayDate(chosenDate || ext.revisedDueDate)}.`);
      onUpdated?.();
    } catch (err) {
      toast.error('Extension Failed', err.message || 'Unable to apply extension');
    } finally {
      setBusyId(null);
    }
  };

  const handleDismiss = async (extId) => {
    if (!dismissReason.trim()) {
      toast.warning('Reason Required', 'Provide a reason for keeping the original deadline.');
      return;
    }
    setBusyId(extId);
    try {
      await taskApi.dismissDeadlineExtension(extId, dismissReason.trim());
      toast.info('Original Deadline Kept', 'Extension dismissed and recorded in task audit log.');
      setDismissTargetId(null);
      setDismissReason('');
      onUpdated?.();
    } catch (err) {
      toast.error('Action Failed', err.message || 'Unable to dismiss extension');
    } finally {
      setBusyId(null);
    }
  };

  const handleTogglePolicy = async (nextVal) => {
    setSavingPolicy(true);
    try {
      const res = await taskApi.updateLeaveExtensionPolicy(nextVal);
      setPolicyEnabled(Boolean(res?.autoExtensionEnabled));
      toast.success(
        'Policy Updated',
        nextVal ? 'Automatic leave deadline extension enabled.' : 'Manager confirmation mode enabled for leave extensions.'
      );
      onUpdated?.();
    } catch (err) {
      toast.error('Policy Error', err.message);
    } finally {
      setSavingPolicy(false);
    }
  };

  return (
    <div className="cu-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="deadline-ext-modal-title">
      <div className="cu-modal" style={{ maxWidth: 660 }}>
        <div className="cu-modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FaCalendarPlus color="#EA580C" size={15} />
            <h3 id="deadline-ext-modal-title" style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
              Leave-Based Deadline Extensions ({extensions.length})
            </h3>
          </div>
          <button type="button" className="cu-icon-btn" onClick={onClose} aria-label="Close">
            <FaTimes size={12} />
          </button>
        </div>

        <div className="cu-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {isAdmin && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '8px 12px',
                borderRadius: 8,
                background: '#F8FAFC',
                border: '1px solid #E2E8F0',
                fontSize: 12.5,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <FaCog color="#4F46E5" />
                <span>
                  <strong>Auto-Extension Policy:</strong>{' '}
                  {policyEnabled
                    ? 'Automatically extend task deadlines upon final leave approval'
                    : 'Require manager confirmation before extending deadlines'}
                </span>
              </div>
              <button
                type="button"
                className="cu-btn cu-btn-outline cu-btn-sm"
                disabled={savingPolicy}
                onClick={() => handleTogglePolicy(!policyEnabled)}
              >
                {policyEnabled ? 'Disable Auto' : 'Enable Auto'}
              </button>
            </div>
          )}

          {extensions.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 24, color: '#64748B', fontSize: 13 }}>
              No pending leave-based deadline extensions.
            </div>
          ) : (
            extensions.map((ext) => (
              <div
                key={ext.id}
                style={{
                  padding: 12,
                  borderRadius: 8,
                  border: '1px solid #FED7AA',
                  background: '#FFF7ED',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <div>
                    <span className="cu-code-pill">{ext.taskCode || `TSK-${ext.taskId}`}</span>{' '}
                    <strong style={{ fontSize: 13.5 }}>{ext.taskTitle}</strong>
                    <div style={{ fontSize: 12, color: '#475569', marginTop: 2 }}>
                      Employee: <strong>{ext.employeeName}</strong> · +{ext.extensionDays ?? 0} working day(s) ({ext.extensionHours ?? 0}h)
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', fontSize: 12 }}>
                    <div style={{ color: '#64748B' }}>Previous: {formatDisplayDate(ext.previousDueDate)}</div>
                    <div style={{ fontWeight: 700, color: '#EA580C' }}>Suggested: {formatDisplayDate(ext.revisedDueDate)}</div>
                  </div>
                </div>

                {ext.reason && <div style={{ fontSize: 12, color: '#7C2D12' }}>{ext.reason}</div>}

                {dismissTargetId === ext.id && (
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <input
                      type="text"
                      className="cu-input"
                      style={{ flex: 1 }}
                      placeholder="Reason for keeping original deadline *"
                      value={dismissReason}
                      onChange={(e) => setDismissReason(e.target.value)}
                    />
                    <button
                      type="button"
                      className="cu-btn cu-btn-outline cu-btn-sm"
                      disabled={busyId === ext.id}
                      onClick={() => handleDismiss(ext.id)}
                    >
                      Confirm Keep
                    </button>
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#7C2D12' }}>
                    <span>Extended Due Date:</span>
                    <input
                      type="date"
                      className="cu-input"
                      style={{ height: 28, fontSize: 12, padding: '2px 6px' }}
                      min={toDateInputVal(ext.previousDueDate) || undefined}
                      value={selectedDates[ext.id] ?? toDateInputVal(ext.revisedDueDate)}
                      disabled={busyId === ext.id}
                      onChange={(e) =>
                        setSelectedDates((prev) => ({ ...prev, [ext.id]: e.target.value }))
                      }
                    />
                  </label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="cu-btn cu-btn-outline cu-btn-sm"
                      disabled={busyId === ext.id}
                      onClick={() => {
                        setDismissTargetId(dismissTargetId === ext.id ? null : ext.id);
                        setDismissReason('');
                      }}
                    >
                      Keep Original
                    </button>
                    <button
                      type="button"
                      className="cu-btn cu-btn-primary cu-btn-sm"
                      style={{ background: '#EA580C', borderColor: '#EA580C' }}
                      disabled={busyId === ext.id}
                      onClick={() => handleApply(ext)}
                    >
                      <FaCheck size={10} /> {busyId === ext.id ? 'Applying…' : 'Apply Extension'}
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="cu-modal-foot">
          <button type="button" className="cu-btn cu-btn-outline cu-btn-sm" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
