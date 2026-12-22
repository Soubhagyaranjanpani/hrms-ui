import React, { useState, useRef } from 'react';
import { FaTimes, FaUpload, FaPaperclip, FaLink, FaCheckCircle } from 'react-icons/fa';
import { taskApi } from '../api/taskApi';
import { toast } from '../../../components/Toast';

/**
 * Dedicated Submit Final Work modal requiring >= 1 proof attachment or valid work URL.
 * Sets completion to 100% and transitions assignment/task to IN_REVIEW for manager approval.
 */
export default function FinalSubmissionModal({ task, onClose, onSubmitted }) {
  const [description, setDescription] = useState('');
  const [proofLink, setProofLink] = useState('');
  const [remarks, setRemarks] = useState('');
  const [file, setFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState('');
  const fileRef = useRef(null);

  if (!task) return null;

  const hasValidLink = /^https?:\/\/.+/i.test(proofLink.trim());
  const hasProof = Boolean(file) || hasValidLink;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErr('');
    if (!description.trim()) {
      setErr('Please enter a final work description.');
      return;
    }
    if (!hasProof) {
      setErr('Final submission requires at least one uploaded proof file or a valid http(s) work URL.');
      return;
    }
    setSubmitting(true);
    try {
      const formData = new FormData();
      const combinedNote = remarks.trim()
        ? `${description.trim()}\n\nRemarks: ${remarks.trim()}`
        : description.trim();
      formData.append('note', combinedNote);
      formData.append('progress', '100');
      formData.append('finalSubmission', 'true');
      if (proofLink.trim()) formData.append('proofLink', proofLink.trim());
      if (file) formData.append('file', file);

      await taskApi.submitProof(task.id, formData);
      toast.success('Final Work Submitted', 'Assignment moved to IN_REVIEW and manager notified.');
      onSubmitted?.();
    } catch (error) {
      const msg = error?.message || 'Final submission failed';
      setErr(msg);
      toast.error('Submission Failed', msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="cu-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="final-sub-title">
      <div className="cu-modal" style={{ maxWidth: 520 }}>
        <div className="cu-modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FaCheckCircle color="#2563EB" size={15} />
            <h3 id="final-sub-title" style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
              Submit Final Work
            </h3>
          </div>
          <button type="button" className="cu-icon-btn" onClick={onClose} aria-label="Close">
            <FaTimes size={12} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="cu-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div>
              <label style={{ fontSize: 11.5, fontWeight: 600, color: '#64748B' }}>Task Name</label>
              <input type="text" className="cu-input" readOnly value={`${task.taskCode || ''} ${task.title || ''}`.trim()} />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 140px', gap: 8 }}>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 600, color: '#64748B' }}>Completion Percentage</label>
                <input type="text" className="cu-input" readOnly value="100% (Final Submission)" />
              </div>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 600, color: '#64748B' }}>Status After Submit</label>
                <input type="text" className="cu-input" readOnly value="IN_REVIEW" />
              </div>
            </div>

            <div>
              <label style={{ fontSize: 11.5, fontWeight: 600, color: '#334155' }}>Final Work Description *</label>
              <textarea
                rows={3}
                className="cu-input"
                style={{ height: 'auto', padding: 8 }}
                placeholder="Summarize completed deliverables, test verification, and outcomes…"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div>
              <label style={{ fontSize: 11.5, fontWeight: 600, color: '#334155' }}>
                <FaLink size={10} /> GitHub / Document / Work URL
              </label>
              <input
                type="url"
                className="cu-input"
                placeholder="https://github.com/org/repo/pull/123 or document link"
                value={proofLink}
                onChange={(e) => setProofLink(e.target.value)}
              />
            </div>

            <div>
              <label style={{ fontSize: 11.5, fontWeight: 600, color: '#334155' }}>
                <FaPaperclip size={10} /> Work Proof Upload
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input
                  ref={fileRef}
                  type="file"
                  className="cu-input"
                  style={{ padding: 5, flex: 1 }}
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                />
                {file && (
                  <button
                    type="button"
                    className="cu-btn cu-btn-outline cu-btn-sm"
                    onClick={() => {
                      setFile(null);
                      if (fileRef.current) fileRef.current.value = '';
                    }}
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div>
              <label style={{ fontSize: 11.5, fontWeight: 600, color: '#334155' }}>Additional Remarks (Optional)</label>
              <input
                type="text"
                className="cu-input"
                placeholder="Any handoff notes for the reviewing manager…"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
              />
            </div>

            {err && (
              <div style={{ padding: '8px 10px', borderRadius: 6, background: '#FEF2F2', color: '#991B1B', fontSize: 12 }}>
                {err}
              </div>
            )}
          </div>

          <div className="cu-modal-foot">
            <button type="button" className="cu-btn cu-btn-outline cu-btn-sm" disabled={submitting} onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="cu-btn cu-btn-primary cu-btn-sm" disabled={submitting}>
              <FaUpload size={11} /> {submitting ? 'Submitting…' : 'Submit Final Work'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
