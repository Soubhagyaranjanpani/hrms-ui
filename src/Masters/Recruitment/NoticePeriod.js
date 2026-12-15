import React, { useState, useEffect, useCallback } from 'react';
import {
  FaSave, FaTimes, FaPlus, FaSearch, FaEdit,
  FaArrowLeft, FaExclamationCircle
} from 'react-icons/fa';
import axios from 'axios';
import { toast } from '../../components/Toast';
import LoadingSpinner from '../../components/LoadingSpinner';
import { BASE_URL, STORAGE_KEYS } from '../../config/api.config';

const NOTICE_PERIOD_API = `${BASE_URL}/api/recuirment`;

const NoticePeriodMaster = () => {
  // ============================================
  // STATE
  // ============================================
  const [noticePeriods, setNoticePeriods] = useState([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [showForm, setShowForm] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(0);
  const [rowsPerPage] = useState(5);

  const [showStatusModal, setShowStatusModal] = useState(false);
  const [statusAction, setStatusAction] = useState({
    id: null,
    name: '',
    newStatus: '',
  });

  // Form state — matches NoticePeriodCreateReq DTO exactly:
  // periodCode, periodName, days, description, status
  const [formData, setFormData] = useState({
    periodCode: '',
    periodName: '',
    days: '',
    description: '',
    status: 'Active',
  });

  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});

  // ============================================
  // AUTH HELPERS
  // ============================================
  const getAuthToken = () => localStorage.getItem(STORAGE_KEYS.JWT_TOKEN);

  const getAxiosConfig = () => ({
    headers: {
      Authorization: `Bearer ${getAuthToken()}`,
      'Content-Type': 'application/json',
    },
  });

  const ensureToken = () => {
    if (!getAuthToken()) {
      toast.error('Authentication Required', 'Please login to continue');
      return false;
    }
    return true;
  };

  // ============================================
  // FETCH NOTICE PERIODS
  // ============================================
  const fetchNoticePeriods = useCallback(async () => {
    if (!ensureToken()) return;
    setLoading(true);
    try {
      const res = await axios.get(
        `${NOTICE_PERIOD_API}/fetchallNoticePeriod`,
        getAxiosConfig()
      );

      const raw = res.data?.response ?? res.data?.data ?? res.data ?? [];
      const list = Array.isArray(raw) ? raw : [];

      const mapped = list.map((item) => {
        const isActive =
          String(item.status ?? '').toLowerCase() === 'y' ||
          item.status === true ||
          String(item.status ?? '').toLowerCase() === 'active';

        return {
          id: item.id,
          periodCode: item.periodCode ?? item.noticePeriodCode ?? item.statusCode ?? '',
          periodName: item.periodName ?? item.noticePeriodName ?? item.statusName ?? '',
          days: item.days ?? item.noticePeriodDays ?? '',
          description: item.description || '',
          status: isActive ? 'Active' : 'Inactive',
        };
      });

      setNoticePeriods(mapped);
    } catch (err) {
      console.error('🔴 [fetchNoticePeriods] error:', err);
      toast.error(
        'Error',
        err.response?.status === 404
          ? `Endpoint not found: ${NOTICE_PERIOD_API}/fetchallNoticePeriod`
          : err.response?.data?.message || 'Failed to fetch notice periods'
      );
      setNoticePeriods([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchNoticePeriods();
  }, [fetchNoticePeriods]);

  // ============================================
  // DEBOUNCED SEARCH
  // ============================================
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchTerm);
      setPage(0);
    }, 500);
    return () => clearTimeout(t);
  }, [searchTerm]);

  // ============================================
  // FILTER + SORT + PAGINATE
  // ============================================
  const filteredItems = noticePeriods
    .filter((item) => {
      const search = debouncedSearch.toLowerCase();
      return (
        item.periodCode?.toLowerCase().includes(search) ||
        item.periodName?.toLowerCase().includes(search) ||
        (item.description && item.description.toLowerCase().includes(search))
      );
    })
    .sort((a, b) => {
      if (a.status === 'Active' && b.status === 'Inactive') return -1;
      if (a.status === 'Inactive' && b.status === 'Active') return 1;
      return 0;
    });

  const totalItems = filteredItems.length;
  const totalPages = Math.ceil(totalItems / rowsPerPage);
  const startIndex = page * rowsPerPage;
  const currentItems = filteredItems.slice(startIndex, startIndex + rowsPerPage);

  // ============================================
  // UTILITIES
  // ============================================
  const generatePeriodCode = () => {
    const maxId = noticePeriods.reduce((max, item) => Math.max(max, item.id || 0), 0);
    return `NP${String(maxId + 1).padStart(3, '0')}`;
  };

  const getPaginationRange = () => {
    const delta = 2;
    const range = [];
    const left = Math.max(0, page - delta);
    const right = Math.min(totalPages - 1, page + delta);
    if (left > 0) { range.push(0); if (left > 1) range.push('...'); }
    for (let i = left; i <= right; i++) range.push(i);
    if (right < totalPages - 1) { if (right < totalPages - 2) range.push('...'); range.push(totalPages - 1); }
    return range;
  };

  // ============================================
  // FORM HANDLERS
  // ============================================
  const resetForm = () => {
    setFormData({
      periodCode: generatePeriodCode(),
      periodName: '',
      days: '',
      description: '',
      status: 'Active',
    });
    setErrors({});
    setTouched({});
    setEditingItem(null);
  };

  const handleChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (touched[field]) validateField(field, value);
  };

  const validateField = (field, value) => {
    let error = '';
    if (field === 'periodName') {
      if (!value) error = 'Period Name is required';
      else if (value.length > 100) error = 'Must be 100 characters or less';
      else if (/[^a-zA-Z0-9\s\-\.]/.test(value)) error = 'No special characters allowed';
      else {
        const duplicate = noticePeriods.some(
          (item) =>
            item.periodName.toLowerCase() === value.toLowerCase() &&
            (!editingItem || item.id !== editingItem.id)
        );
        if (duplicate) error = 'Period Name must be unique';
      }
    } else if (field === 'days') {
      if (value === '' || value === null || value === undefined) {
        error = 'Days is required';
      } else {
        const n = Number(value);
        if (Number.isNaN(n)) error = 'Days must be a number';
        else if (n < 0) error = 'Days cannot be negative';
        else if (n > 365) error = 'Days cannot exceed 365';
      }
    }
    setErrors((prev) => ({ ...prev, [field]: error }));
  };

  const handleBlur = (field) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    validateField(field, formData[field]);
  };

  const validateForm = () => {
    const newErrors = {};

    if (!formData.periodName) {
      newErrors.periodName = 'This field is required';
    } else if (formData.periodName.length > 100) {
      newErrors.periodName = 'Must be 100 characters or less';
    } else if (/[^a-zA-Z0-9\s\-\.]/.test(formData.periodName)) {
      newErrors.periodName = 'No special characters allowed';
    } else {
      const duplicate = noticePeriods.some(
        (item) =>
          item.periodName.toLowerCase() === formData.periodName.toLowerCase() &&
          (!editingItem || item.id !== editingItem.id)
      );
      if (duplicate) newErrors.periodName = 'Period Name must be unique';
    }

    if (formData.days === '' || formData.days === null || formData.days === undefined) {
      newErrors.days = 'This field is required';
    } else {
      const n = Number(formData.days);
      if (Number.isNaN(n)) newErrors.days = 'Days must be a number';
      else if (n < 0) newErrors.days = 'Days cannot be negative';
      else if (n > 365) newErrors.days = 'Days cannot exceed 365';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  // ============================================
  // SUBMIT (Create / Update)
  // ============================================
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!ensureToken()) return;
    if (!validateForm()) {
      toast.warning('Validation Error', 'Please fix the highlighted fields');
      return;
    }

    setSubmitting(true);
    try {
      // Matches NoticePeriodCreateReq EXACTLY:
      // periodCode, periodName, days, description, status
      const payload = {
        periodCode: formData.periodCode,
        periodName: formData.periodName.trim(),
        days: Number(formData.days),
        description: formData.description?.trim() || '',
        status: formData.status === 'Active' ? 'y' : 'n',
      };

      if (editingItem) {
        await axios.put(
          `${NOTICE_PERIOD_API}/updateNoticePeriod/${editingItem.id}`,
          payload,
          getAxiosConfig()
        );
        toast.success('Success', 'Notice period updated successfully');
      } else {
        await axios.post(
          `${NOTICE_PERIOD_API}/saveNoticePeriod`,
          payload,
          getAxiosConfig()
        );
        toast.success('Success', 'Notice period added successfully');
      }

      resetForm();
      setShowForm(false);
      setPage(0);
      await fetchNoticePeriods();
    } catch (err) {
      console.error('🔴 [submit] error:', err);
      toast.error(
        'Error',
        err.response?.data?.message ||
          `Server error ${err.response?.status}: check backend console`
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleEdit = (item) => {
    if (item.status === 'Inactive') {
      toast.warning('Cannot Edit', 'Inactive notice periods cannot be edited');
      return;
    }
    setEditingItem(item);
    setFormData({
      periodCode: item.periodCode,
      periodName: item.periodName,
      days: item.days !== '' && item.days !== null && item.days !== undefined ? String(item.days) : '',
      description: item.description || '',
      status: item.status,
    });
    setShowForm(true);
  };

  const handleAddNew = () => {
    resetForm();
    setFormData((prev) => ({ ...prev, periodCode: generatePeriodCode() }));
    setShowForm(true);
  };

  const handleBackToList = () => {
    resetForm();
    setShowForm(false);
  };

  // ============================================
  // STATUS TOGGLE
  // NOTE: endpoint is /updateNoticePeriodPeriod/{id} (double Period, per controller)
  // ============================================
  const handleStatusToggle = (id, name, currentStatus) => {
    const newStatus = currentStatus === 'Active' ? 'Inactive' : 'Active';
    setStatusAction({ id, name, newStatus });
    setShowStatusModal(true);
  };

  const confirmStatusChange = async () => {
    if (!ensureToken()) return;
    try {
      await axios.put(
        `${NOTICE_PERIOD_API}/updateNoticePeriodPeriod/${statusAction.id}`,
        null,
        getAxiosConfig()
      );
      toast.success('Status Updated', `${statusAction.name} is now ${statusAction.newStatus}`);
      setShowStatusModal(false);
      setStatusAction({ id: null, name: '', newStatus: '' });
      await fetchNoticePeriods();
    } catch (err) {
      console.error('🔴 [statusToggle] error:', err);
      toast.error(
        'Error',
        err.response?.data?.message ||
          `Server error ${err.response?.status}: check backend console`
      );
    }
  };

  // ============================================
  // RENDER GUARD
  // ============================================
  if (loading && !showForm && noticePeriods.length === 0) {
    return <LoadingSpinner message="Loading notice periods..." />;
  }

  return (
    <div className="cert-root">
      {/* HEADER */}
      <div className="cert-header">
        <div>
          <h1 className="cert-title">Notice Period Master</h1>
          <p className="cert-subtitle">Manage notice periods for offer and joining workflows</p>
        </div>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          {!showForm && (
            <button className="cert-add-btn" onClick={handleAddNew}>
              <FaPlus size={13} /> Add Notice Period
            </button>
          )}
          {showForm && (
            <button
              type="button"
              className="cert-back-btn"
              onClick={handleBackToList}
              style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 16px' }}
            >
              <FaArrowLeft size={12} /> Back
            </button>
          )}
        </div>
      </div>

      {showForm ? (
        /* ================= FORM ================= */
        <div className="cert-form-wrap">
          <form onSubmit={handleSubmit} className="cert-form-compact">
            <div className="cert-form-section-compact">
              <div className="cert-section-label">Notice Period Details</div>
              <div className="cert-form-grid-3col">

                <div className="cert-field-compact">
                  <label>Period Code</label>
                  <input
                    type="text"
                    value={formData.periodCode}
                    readOnly
                    placeholder="Auto-generated"
                    style={{ fontSize: '14px', padding: '6px 12px', background: '#f8f9fc' }}
                  />
                  <small style={{ fontSize: '12px', color: '#6b7280' }}>Auto-generated</small>
                </div>

                <div className={`cert-field-compact ${touched.periodName && errors.periodName ? 'has-error' : ''}`}>
                  <label className="required">Period Name</label>
                  <input
                    type="text"
                    placeholder="e.g., 30 Days, 60 Days, Immediate"
                    value={formData.periodName}
                    onChange={(e) => handleChange('periodName', e.target.value)}
                    onBlur={() => handleBlur('periodName')}
                    style={{ fontSize: '14px', padding: '6px 12px' }}
                  />
                  <FieldError msg={errors.periodName} />
                  <small style={{ fontSize: '12px', color: '#6b7280' }}>
                    Max 100 characters, no special characters
                  </small>
                </div>

                <div className={`cert-field-compact ${touched.days && errors.days ? 'has-error' : ''}`}>
                  <label className="required">Days</label>
                  <input
                    type="number"
                    min="0"
                    max="365"
                    placeholder="e.g., 30"
                    value={formData.days}
                    onChange={(e) => handleChange('days', e.target.value)}
                    onBlur={() => handleBlur('days')}
                    style={{ fontSize: '14px', padding: '6px 12px' }}
                  />
                  <FieldError msg={errors.days} />
                  <small style={{ fontSize: '12px', color: '#6b7280' }}>
                    Number of days (0–365)
                  </small>
                </div>

                <div className="cert-field-compact" style={{ gridColumn: 'span 3' }}>
                  <label>Description</label>
                  <textarea
                    rows="2"
                    placeholder="Enter description (optional)"
                    value={formData.description}
                    onChange={(e) => handleChange('description', e.target.value)}
                    style={{ fontSize: '14px', padding: '6px 12px', resize: 'vertical', minHeight: '60px' }}
                  />
                </div>

              </div>
            </div>

            <div className="cert-form-actions">
              <button type="button" className="cert-cancel-btn" onClick={handleBackToList}>
                <FaTimes size={12} /> Cancel
              </button>
              <button
                type="submit"
                className="cert-add-btn"
                disabled={submitting}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                {submitting ? (
                  <><span className="emp-spinner" /> {editingItem ? 'Updating…' : 'Saving…'}</>
                ) : (
                  <><FaSave size={12} /> {editingItem ? 'Update' : 'Save'}</>
                )}
              </button>
            </div>
          </form>
        </div>
      ) : (
        /* ================= TABLE ================= */
        <>
          <div className="emp-search-bar">
            <div className="emp-search-wrap">
              <FaSearch className="emp-search-icon" size={12} />
              <input
                className="emp-search-input"
                type="text"
                placeholder="Search by code, name or description..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
              {searchTerm && (
                <button className="emp-search-clear" onClick={() => setSearchTerm('')}>
                  <FaTimes size={11} />
                </button>
              )}
            </div>
          </div>

          <div className="cert-table-card">
            <div className="cert-table-wrap">
              <table className="cert-table">
                <thead>
                  <tr>
                    <th style={{ width: '50px' }}>#</th>
                    <th>Period Code</th>
                    <th>Period Name</th>
                    <th style={{ textAlign: 'center' }}>Days</th>
                    <th>Description</th>
                    <th style={{ textAlign: 'center' }}>Status</th>
                    <th style={{ width: '80px', textAlign: 'center' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {currentItems.length > 0 ? (
                    currentItems.map((item, idx) => (
                      <tr key={item.id} className="cert-table-row-hover">
                        <td className="text-center">{startIndex + idx + 1}</td>
                        <td>
                          <span style={{ fontFamily: 'monospace', fontWeight: '500', fontSize: '13px' }}>
                            {item.periodCode}
                          </span>
                        </td>
                        <td><strong>{item.periodName}</strong></td>
                        <td style={{ textAlign: 'center' }}>
                          {item.days !== '' && item.days !== null && item.days !== undefined
                            ? item.days
                            : '—'}
                        </td>
                        <td style={{ maxWidth: '250px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {item.description || '—'}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <div
                            style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}
                            onClick={() => handleStatusToggle(item.id, item.periodName, item.status)}
                          >
                            <div style={{
                              width: '28px',
                              height: '16px',
                              borderRadius: '50px',
                              backgroundColor: item.status === 'Active' ? '#9d174d' : '#d1d5db',
                              position: 'relative',
                              transition: '.2s',
                            }}>
                              <div style={{
                                width: '12px',
                                height: '12px',
                                borderRadius: '50%',
                                background: '#fff',
                                position: 'absolute',
                                top: '2px',
                                left: item.status === 'Active' ? '14px' : '2px',
                                transition: '.2s',
                              }} />
                            </div>
                            <span style={{
                              fontSize: '11px',
                              fontWeight: 500,
                              color: item.status === 'Active' ? '#9d174d' : '#94a3b8',
                            }}>
                              {item.status}
                            </span>
                          </div>
                        </td>
                        <td>
                          <div className="cert-actions" style={{ justifyContent: 'center' }}>
                            <button
                              className="cert-act cert-act--edit"
                              onClick={() => handleEdit(item)}
                              disabled={item.status === 'Inactive'}
                              title={item.status === 'Inactive' ? 'Cannot edit inactive record' : 'Edit'}
                              style={{
                                opacity: item.status === 'Inactive' ? 0.5 : 1,
                                cursor: item.status === 'Inactive' ? 'not-allowed' : 'pointer',
                              }}
                            >
                              <FaEdit size={12} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan="7" className="text-center py-5" style={{ color: '#6b7280' }}>
                        No notice periods found
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {totalPages > 0 && (
              <div className="cert-table-footer">
                <div className="cert-table-info" style={{ fontSize: '13px', color: '#6b7280' }}>
                  Showing {startIndex + 1} to {Math.min(startIndex + rowsPerPage, totalItems)} of {totalItems} notice periods
                </div>
                <div className="cert-pagination" style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                  <button
                    disabled={page === 0}
                    onClick={() => setPage(page - 1)}
                    style={{ padding: '6px 12px', border: '1px solid #e5e7eb', background: 'white', borderRadius: '6px', cursor: 'pointer', fontSize: '12px' }}
                  >← Prev</button>
                  {getPaginationRange().map((pg, i) =>
                    pg === '...' ? (
                      <span key={i} style={{ padding: '6px 4px', color: '#6b7280' }}>…</span>
                    ) : (
                      <button
                        key={pg}
                        onClick={() => setPage(pg)}
                        style={{
                          padding: '6px 10px',
                          border: '1px solid #e5e7eb',
                          background: pg === page ? '#9d174d' : 'white',
                          color: pg === page ? 'white' : '#374151',
                          borderRadius: '6px',
                          cursor: 'pointer',
                          fontSize: '12px',
                          minWidth: '34px',
                        }}
                      >{pg + 1}</button>
                    )
                  )}
                  <button
                    disabled={page + 1 >= totalPages}
                    onClick={() => setPage(page + 1)}
                    style={{ padding: '6px 12px', border: '1px solid #e5e7eb', background: 'white', borderRadius: '6px', cursor: 'pointer', fontSize: '12px' }}
                  >Next →</button>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* STATUS CHANGE MODAL */}
      {showStatusModal && (
        <div className="emp-modal-overlay" onClick={() => setShowStatusModal(false)}>
          <div className="emp-modal" onClick={(e) => e.stopPropagation()}>
            <div className="emp-modal-icon">
              {statusAction.newStatus === 'Active' ? '✅' : '⛔'}
            </div>
            <h3 className="emp-modal-title">Confirm Status Change</h3>
            <p className="emp-modal-body">
              Are you sure you want to{' '}
              <strong>{statusAction.newStatus === 'Active' ? 'activate' : 'deactivate'}</strong>{' '}
              <strong>{statusAction.name}</strong>?
            </p>
            <p className="emp-modal-warn">
              {statusAction.newStatus === 'Inactive'
                ? 'Inactive notice periods cannot be used in new offer or joining workflows.'
                : 'This notice period will become available for selection.'}
            </p>
            <div className="emp-modal-actions">
              <button className="emp-modal-cancel" onClick={() => setShowStatusModal(false)}>Cancel</button>
              <button className="emp-modal-confirm" onClick={confirmStatusChange}>Confirm</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const FieldError = ({ msg }) =>
  msg ? (
    <span className="field-err">
      <FaExclamationCircle size={10} /> {msg}
    </span>
  ) : null;

export default NoticePeriodMaster;