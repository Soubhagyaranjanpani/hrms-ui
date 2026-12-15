import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
  FaSave, FaTimes, FaPlus, FaEdit,
  FaArrowLeft, FaChevronDown,
  FaTimesCircle, FaUser, FaUserTie
} from 'react-icons/fa';
import axios from 'axios';
import { toast } from '../../components/Toast';
import { BASE_URL, STORAGE_KEYS } from '../../config/api.config';

const InterviewPanelMaster = () => {
  // ============================================
  // STATE
  // ============================================
  const [panels, setPanels] = useState([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [showForm, setShowForm] = useState(false);
  const [editingPanel, setEditingPanel] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(0);
  const [rowsPerPage] = useState(5);

  const [departments, setDepartments] = useState([]);
  const [employees, setEmployees] = useState([]);

  const [showStatusModal, setShowStatusModal] = useState(false);
  const [statusAction, setStatusAction] = useState({ id: null, name: '', newStatus: '' });

  const memberRef = useRef(null);
  const [memberSearch, setMemberSearch] = useState('');
  const [showMemberDropdown, setShowMemberDropdown] = useState(false);

  const [formData, setFormData] = useState({
    panelCode: '',
    panelName: '',
    department: '',
    primaryInterviewer: '',
    secondaryInterviewer: '',
    panelMembers: [],
    status: 'Active'
  });

  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});

  // ============================================
  // AUTH
  // ============================================
  const getAuthToken = () => localStorage.getItem(STORAGE_KEYS.JWT_TOKEN);
  const axiosConfig = {
    headers: {
      Authorization: `Bearer ${getAuthToken()}`,
      'Content-Type': 'application/json'
    }
  };

  const ensureToken = () => {
    if (!getAuthToken()) {
      toast.error('Authentication Required', 'Please login to continue');
      return false;
    }
    return true;
  };

  // ============================================
  // FETCH PANELS
  // ============================================
  const fetchPanels = useCallback(async () => {
    if (!ensureToken()) return;
    setLoading(true);
    try {
      const res = await axios.get(
        `${BASE_URL}/api/recuirment/getAllInterviewPanel`,
        axiosConfig
      );
      const raw = res.data?.response ?? res.data?.data ?? res.data ?? [];
      const list = Array.isArray(raw) ? raw : [];

      const mapped = list.map((item) => {
        const isActive =
          String(item.status ?? '').toLowerCase() === 'y' ||
          item.status === true ||
          String(item.status ?? '').toLowerCase() === 'active';

        const memberIds = Array.isArray(item.panelMembersIds) ? item.panelMembersIds : [];
        const memberNames = Array.isArray(item.panelMembersNames) ? item.panelMembersNames : [];

        return {
          id: item.id,
          panelCode: item.panelCode || '',
          panelName: item.panelName || '',
          departmentId: item.departmentId ?? '',
          department: item.departmentName ?? item.department ?? '',
          primaryInterviewerId: item.primaryInterviewerId ?? '',
          primaryInterviewer: item.primaryInterviewerName ?? item.primaryInterviewer ?? '',
          secondaryInterviewerId: item.secondaryInterviewerId ?? '',
          secondaryInterviewer: item.secondaryInterviewerName ?? item.secondaryInterviewer ?? '',
          panelMembersIds: memberIds,
          panelMembers: memberNames, // display names from backend
          status: isActive ? 'Active' : 'Inactive',
          createdBy: item.lastChangeBy || item.createdBy || '—',
          createdDate: item.lastChangeAt || item.createdDate || null
        };
      });

      setPanels(mapped);
    } catch (err) {
      console.error('🔴 [fetchPanels] error:', err);
      toast.error('Error', err.response?.data?.message || 'Failed to fetch interview panels');
      setPanels([]);
    } finally {
      setLoading(false);
    }
  }, []);

  // ============================================
  // FETCH DEPARTMENTS
  // ============================================
  const fetchDepartments = useCallback(async () => {
    if (!ensureToken()) return;
    try {
      const response = await axios.get(`${BASE_URL}/departments/list?flag=1`, axiosConfig);
      const raw = response.data?.response ?? response.data?.data ?? response.data ?? [];
      const list = Array.isArray(raw) ? raw : [];
      setDepartments(
        list.map((d) => ({
          id: d.id,
          name: d.name ?? d.departmentName ?? `#${d.id}`
        }))
      );
    } catch (error) {
      console.error('[fetchDepartments] error:', error);
      toast.error('Error', error.response?.data?.message || 'Failed to fetch departments');
      setDepartments([]);
    }
  }, []);

  // ============================================
  // FETCH EMPLOYEES (normalized)
  // ============================================
  const fetchEmployees = useCallback(async () => {
    if (!ensureToken()) return;
    try {
      let all = [];
      let pageNo = 0;
      const size = 200;
      // Loop until we've pulled all pages
      while (true) {
        const response = await axios.get(
          `${BASE_URL}/api/employees?page=${pageNo}&size=${size}`,
          axiosConfig
        );
        const pageObj = response.data?.response;
        const content = pageObj?.content ?? (Array.isArray(response.data) ? response.data : []);
        all = all.concat(content);

        const isLast = pageObj?.last === true;
        const totalPages = pageObj?.totalPages ?? 1;
        pageNo += 1;
        if (isLast || pageNo >= totalPages) break;
      }

      const normalized = all
        .map((e) => ({
          id: e.id ?? e.employeeId ?? null,
          name: e.name ?? ([e.firstName, e.lastName].filter(Boolean).join(' ') || `#${e.id ?? '?'}`)
        }))
        .filter((e) => e.id !== null && e.id !== undefined && e.id !== '');

      setEmployees(normalized);
    } catch (error) {
      console.error('[fetchEmployees] error:', error);
      toast.error('Error', error.response?.data?.message || 'Failed to fetch employees');
      setEmployees([]);
    }
  }, []);

  useEffect(() => {
    fetchDepartments();
    fetchEmployees();
    fetchPanels();
  }, [fetchDepartments, fetchEmployees, fetchPanels]);

  // ============================================
  // HELPERS (for form dropdowns / fallback display)
  // ============================================
  const getNameById = (id) => {
    if (!id && id !== 0) return '—';
    const emp = employees.find((e) => String(e.id) === String(id));
    return emp?.name || `#${id}`;
  };

  const getEmployeeOptions = (search, excludeIds = []) => {
    const q = (search || '').toLowerCase().trim();
    return employees
      .filter((emp) => {
        const matches = !q || emp.name?.toLowerCase().includes(q);
        const notExcluded = !excludeIds.some((x) => String(x) === String(emp.id));
        return matches && notExcluded;
      })
      .map((emp) => ({ id: emp.id, name: emp.name }));
  };

  // ============================================
  // FILTER & PAGINATION
  // ============================================
  const filteredPanels = panels.filter((item) => {
    const s = searchTerm.toLowerCase();
    return (
      item.panelCode.toLowerCase().includes(s) ||
      item.panelName.toLowerCase().includes(s) ||
      (item.department || '').toLowerCase().includes(s) ||
      (item.primaryInterviewer || '').toLowerCase().includes(s) ||
      (item.secondaryInterviewer || '').toLowerCase().includes(s) ||
      (item.panelMembers || []).join(' ').toLowerCase().includes(s)
    );
  });

  const totalItems = filteredPanels.length;
  const totalPages = Math.ceil(totalItems / rowsPerPage);
  const startIndex = page * rowsPerPage;
  const currentPanels = filteredPanels.slice(startIndex, startIndex + rowsPerPage);

  // ============================================
  // UTILITIES
  // ============================================
  const generatePanelCode = () => {
    const maxId = panels.reduce((max, item) => Math.max(max, item.id || 0), 0);
    return `PNL${String(maxId + 1).padStart(3, '0')}`;
  };

  const getPaginationRange = () => {
    const delta = 2;
    const range = [];
    const left = Math.max(0, page - delta);
    const right = Math.min(totalPages - 1, page + delta);
    if (left > 0) {
      range.push(0);
      if (left > 1) range.push('...');
    }
    for (let i = left; i <= right; i++) range.push(i);
    if (right < totalPages - 1) {
      if (right < totalPages - 2) range.push('...');
      range.push(totalPages - 1);
    }
    return range;
  };

  // Click outside member dropdown
  useEffect(() => {
    const handler = (e) => {
      if (memberRef.current && !memberRef.current.contains(e.target)) {
        setShowMemberDropdown(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // ============================================
  // FORM FUNCTIONS
  // ============================================
  const resetForm = () => {
    setFormData({
      panelCode: generatePanelCode(),
      panelName: '',
      department: '',
      primaryInterviewer: '',
      secondaryInterviewer: '',
      panelMembers: [],
      status: 'Active'
    });
    setErrors({});
    setTouched({});
    setEditingPanel(null);
    setMemberSearch('');
    setShowMemberDropdown(false);
  };

  const handleChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (touched[field]) validateField(field, value);
  };

  const validateField = (field, value) => {
    let error = '';
    if (field === 'panelName') {
      if (!value) error = 'Panel Name is required';
      else if (value.length > 100) error = 'Panel Name must be 100 characters or less';
      else if (/[^a-zA-Z0-9\s\-\.]/.test(value)) error = 'No special characters allowed';
      else {
        const dup = panels.some(
          (item) =>
            item.panelName.toLowerCase() === value.toLowerCase() &&
            (!editingPanel || item.id !== editingPanel.id)
        );
        if (dup) error = 'Panel Name must be unique';
      }
    } else if (field === 'department' && !value) {
      error = 'Department is required';
    } else if (field === 'primaryInterviewer' && !value) {
      error = 'Primary Interviewer is required';
    } else if (field === 'panelMembers' && (!value || value.length === 0)) {
      error = 'At least one Panel Member is required';
    }
    setErrors((prev) => ({ ...prev, [field]: error }));
    return error === '';
  };

  const handleBlur = (field) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    validateField(field, formData[field]);
  };

  const validateForm = () => {
    const newErrors = {};
    const fields = ['panelName', 'department', 'primaryInterviewer', 'panelMembers'];
    for (const f of fields) {
      if (!formData[f] || (f === 'panelMembers' && formData[f].length === 0)) {
        newErrors[f] =
          f === 'panelMembers' ? 'At least one Panel Member is required' : 'This field is required';
      }
    }
    if (formData.panelName) {
      if (formData.panelName.length > 100) newErrors.panelName = 'Panel Name must be 100 characters or less';
      else if (/[^a-zA-Z0-9\s\-\.]/.test(formData.panelName)) newErrors.panelName = 'No special characters allowed';
      else {
        const dup = panels.some(
          (item) =>
            item.panelName.toLowerCase() === formData.panelName.toLowerCase() &&
            (!editingPanel || item.id !== editingPanel.id)
        );
        if (dup) newErrors.panelName = 'Panel Name must be unique';
      }
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  // ============================================
  // PANEL MEMBERS
  // ============================================
  const toggleMember = (id) => {
    const sid = String(id);
    const current = formData.panelMembers.map(String);
    const updated = current.includes(sid)
      ? current.filter((m) => m !== sid)
      : [...current, sid];
    handleChange('panelMembers', updated);
  };

  const removeMember = (id) => {
    const sid = String(id);
    handleChange(
      'panelMembers',
      formData.panelMembers.map(String).filter((m) => m !== sid)
    );
  };

  // ============================================
  // CRUD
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
      const payload = {
        panelCode: formData.panelCode,
        panelName: formData.panelName.trim(),
        departmentId: Number(formData.department),
        primaryInterviewerId: Number(formData.primaryInterviewer),
        secondaryInterviewerId: formData.secondaryInterviewer
          ? Number(formData.secondaryInterviewer)
          : null,
        panelMembersIds: formData.panelMembers.map(Number),
        status: 'y'
      };

      if (editingPanel) {
        await axios.put(
          `${BASE_URL}/api/recuirment/updateInterviewPanel/${editingPanel.id}`,
          payload,
          axiosConfig
        );
        toast.success('Success', 'Interview panel updated successfully');
      } else {
        await axios.post(
          `${BASE_URL}/api/recuirment/createInterviewPanel`,
          payload,
          axiosConfig
        );
        toast.success('Success', 'Interview panel created successfully');
      }

      resetForm();
      setShowForm(false);
      setPage(0);
      await fetchPanels();
    } catch (err) {
      console.error('🔴 [submit] error:', err);
      toast.error(
        'Error',
        err.response?.data?.message || err.message || 'Something went wrong'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleEdit = (item) => {
    if (item.status === 'Inactive') {
      toast.warning('Cannot Edit', 'Inactive panels cannot be edited');
      return;
    }

    const primaryId =
      item.primaryInterviewerId !== '' &&
        item.primaryInterviewerId !== null &&
        item.primaryInterviewerId !== undefined
        ? String(item.primaryInterviewerId)
        : '';
    const secondaryId =
      item.secondaryInterviewerId !== '' &&
        item.secondaryInterviewerId !== null &&
        item.secondaryInterviewerId !== undefined
        ? String(item.secondaryInterviewerId)
        : '';
    const departmentId =
      item.departmentId !== '' &&
        item.departmentId !== null &&
        item.departmentId !== undefined
        ? String(item.departmentId)
        : '';

    const cleanedMembers = (item.panelMembersIds || [])
      .map(String)
      .filter((id) => id !== primaryId && id !== secondaryId);

    setEditingPanel(item);
    setFormData({
      panelCode: item.panelCode,
      panelName: item.panelName,
      department: departmentId,
      primaryInterviewer: primaryId,
      secondaryInterviewer: secondaryId,
      panelMembers: cleanedMembers,
      status: 'Active'
    });
    setShowForm(true);
  };

  const handleStatusToggle = (id, name, currentStatus) => {
    setStatusAction({
      id,
      name,
      newStatus: currentStatus === 'Active' ? 'Inactive' : 'Active'
    });
    setShowStatusModal(true);
  };

  const confirmStatusChange = async () => {
    if (!ensureToken()) return;
    const { id, newStatus, name } = statusAction;
    setLoading(true);
    try {
      await axios.put(
        `${BASE_URL}/api/recuirment/updateInterviewPanelStatus/${id}`,
        null,
        axiosConfig
      );
      toast.success('Status Updated', `${name} is now ${newStatus}`);
      await fetchPanels();
    } catch (err) {
      console.error('🔴 [statusToggle] error:', err);
      toast.error('Error', err.response?.data?.message || 'Failed to change status');
    } finally {
      setLoading(false);
      setShowStatusModal(false);
      setStatusAction({ id: null, name: '', newStatus: '' });
    }
  };

  const handleCancelForm = () => {
    resetForm();
    setShowForm(false);
  };

  const handleAddNew = () => {
    resetForm();
    setFormData((prev) => ({ ...prev, panelCode: generatePanelCode() }));
    setShowForm(true);
  };

  const handleBackToList = () => {
    resetForm();
    setShowForm(false);
  };

  // ============================================
  // RENDER
  // ============================================
  return (
    <div className="cert-root">
      {/* Header */}
      <div className="cert-header">
        <div>
          <h1 className="cert-title">Interview Panel Master</h1>
          <p className="cert-subtitle">Manage interview panels for candidate evaluation</p>
        </div>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          {!showForm && (
            <button className="cert-add-btn" onClick={handleAddNew}>
              <FaPlus size={13} /> Add Interview Panel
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
              <div className="cert-section-label">Interview Panel Details</div>
              <div className="cert-form-grid-3col">

                <div className="cert-field-compact">
                  <label className="required">Panel Code</label>
                  <input
                    type="text"
                    value={formData.panelCode}
                    readOnly
                    placeholder="Auto-generated"
                    style={{ fontSize: '14px', padding: '6px 12px', background: '#f3f4f6' }}
                  />
                  <small style={{ fontSize: '12px', color: '#6b7280' }}>
                    Auto-generated unique identifier
                  </small>
                </div>

                <div className={`cert-field-compact ${touched.panelName && errors.panelName ? 'has-error' : ''}`}>
                  <label className="required">Panel Name</label>
                  <input
                    type="text"
                    placeholder="e.g., Java Technical Panel"
                    value={formData.panelName}
                    onChange={(e) => handleChange('panelName', e.target.value)}
                    onBlur={() => handleBlur('panelName')}
                    style={{ fontSize: '14px', padding: '6px 12px' }}
                  />
                  <FieldError msg={errors.panelName} />
                  <small style={{ fontSize: '12px', color: '#6b7280' }}>
                    Display name used while assigning interview panels
                  </small>
                </div>

                <div className={`cert-field-compact ${touched.department && errors.department ? 'has-error' : ''}`}>
                  <label className="required">Department</label>
                  <select
                    value={formData.department ?? ''}
                    onChange={(e) => handleChange('department', e.target.value)}
                    onBlur={() => handleBlur('department')}
                    style={{ fontSize: '14px', padding: '6px 12px', width: '100%', borderRadius: '8px', border: '1px solid #d1d5db' }}
                  >
                    <option value="">Select Department</option>
                    {departments.map((dept) => (
                      <option key={dept.id} value={String(dept.id)}>
                        {dept.name}
                      </option>
                    ))}
                  </select>
                  <FieldError msg={errors.department} />
                </div>

                <div className={`cert-field-compact ${touched.primaryInterviewer && errors.primaryInterviewer ? 'has-error' : ''}`}>
                  <label className="required">Primary Interviewer</label>
                  <select
                    value={formData.primaryInterviewer ?? ''}
                    onChange={(e) => handleChange('primaryInterviewer', e.target.value)}
                    onBlur={() => handleBlur('primaryInterviewer')}
                    style={{ fontSize: '14px', padding: '6px 12px', width: '100%', borderRadius: '8px', border: '1px solid #d1d5db' }}
                  >
                    <option value="">Select Primary Interviewer</option>
                    {employees
                      .filter((emp) => {
                        const id = String(emp.id);
                        if (id === String(formData.primaryInterviewer)) return true;   // keep current
                        return (
                          id !== String(formData.secondaryInterviewer) &&
                          !formData.panelMembers.some((m) => String(m) === id)
                        );
                      })
                      .map((emp) => (
                        <option key={emp.id} value={String(emp.id)}>
                          {emp.name}
                        </option>
                      ))}
                  </select>
                  <FieldError msg={errors.primaryInterviewer} />
                </div>

                <div className={`cert-field-compact ${touched.secondaryInterviewer && errors.secondaryInterviewer ? 'has-error' : ''}`}>
                  <label>Secondary Interviewer (Optional)</label>
                  <select
                    value={formData.secondaryInterviewer ?? ''}
                    onChange={(e) => handleChange('secondaryInterviewer', e.target.value)}
                    onBlur={() => handleBlur('secondaryInterviewer')}
                    style={{ fontSize: '14px', padding: '6px 12px', width: '100%', borderRadius: '8px', border: '1px solid #d1d5db' }}
                  >
                    <option value="">Select Secondary Interviewer</option>
                    {employees
                      .filter((emp) => {
                        const id = String(emp.id);
                        if (id === String(formData.secondaryInterviewer)) return true;  // keep current
                        return (
                          id !== String(formData.primaryInterviewer) &&
                          !formData.panelMembers.some((m) => String(m) === id)
                        );
                      })
                      .map((emp) => (
                        <option key={emp.id} value={String(emp.id)}>
                          {emp.name}
                        </option>
                      ))}
                  </select>
                  <FieldError msg={errors.secondaryInterviewer} />
                </div>

                <div
                  className={`cert-field-compact ${touched.panelMembers && errors.panelMembers ? 'has-error' : ''}`}
                  ref={memberRef}
                >
                  <label className="required">Panel Members</label>
                  <div style={{ position: 'relative' }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '4px',
                        border: `1px solid ${touched.panelMembers && errors.panelMembers ? '#ef4444' : '#d1d5db'}`,
                        borderRadius: '8px',
                        padding: '4px 8px',
                        background: '#fff',
                        minHeight: '38px',
                        cursor: 'pointer'
                      }}
                      onClick={() => setShowMemberDropdown(!showMemberDropdown)}
                    >
                      {formData.panelMembers.length > 0 ? (
                        formData.panelMembers.map((memberId) => (
                          <span
                            key={memberId}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              background: '#fdf2f8',
                              color: '#9d174d',
                              padding: '2px 8px',
                              borderRadius: '4px',
                              fontSize: '12px',
                              fontWeight: '500'
                            }}
                          >
                            {getNameById(memberId)}
                            <FaTimesCircle
                              size={12}
                              style={{ cursor: 'pointer' }}
                              onClick={(e) => {
                                e.stopPropagation();
                                removeMember(memberId);
                              }}
                            />
                          </span>
                        ))
                      ) : (
                        <span style={{ color: '#9ca3af', fontSize: '14px' }}>
                          Select panel members...
                        </span>
                      )}
                      <FaChevronDown size={12} style={{ color: '#6b7280', marginLeft: 'auto' }} />
                    </div>

                    {showMemberDropdown && (
                      <div
                        style={{
                          position: 'absolute',
                          top: '100%',
                          left: 0,
                          right: 0,
                          background: '#fff',
                          border: '1px solid #d1d5db',
                          borderRadius: '8px',
                          marginTop: '4px',
                          maxHeight: '200px',
                          overflowY: 'auto',
                          zIndex: 1000,
                          boxShadow: '0 4px 12px rgba(0,0,0,0.1)'
                        }}
                      >
                        <div style={{ padding: '8px 12px', borderBottom: '1px solid #f3f4f6' }}>
                          <input
                            type="text"
                            placeholder="Search members..."
                            value={memberSearch}
                            onChange={(e) => setMemberSearch(e.target.value)}
                            onClick={(e) => e.stopPropagation()}
                            style={{
                              width: '100%',
                              border: 'none',
                              outline: 'none',
                              fontSize: '14px',
                              padding: '4px 0'
                            }}
                          />
                        </div>

                        {getEmployeeOptions(memberSearch, [
                          formData.primaryInterviewer,
                          formData.secondaryInterviewer
                        ])
                          .filter(
                            (opt) =>
                              !formData.panelMembers.some((m) => String(m) === String(opt.id))
                          )
                          .map((opt) => (
                            <div
                              key={opt.id}
                              style={{
                                padding: '8px 12px',
                                cursor: 'pointer',
                                fontSize: '14px',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '8px',
                                borderBottom: '1px solid #f3f4f6'
                              }}
                              onClick={() => toggleMember(opt.id)}
                              onMouseEnter={(e) => (e.currentTarget.style.background = '#f3f4f6')}
                              onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                            >
                              <input
                                type="checkbox"
                                checked={formData.panelMembers.some(
                                  (m) => String(m) === String(opt.id)
                                )}
                                onChange={() => { }}
                                style={{ cursor: 'pointer' }}
                              />
                              {opt.name}
                            </div>
                          ))}

                        {getEmployeeOptions(memberSearch, [
                          formData.primaryInterviewer,
                          formData.secondaryInterviewer
                        ]).filter(
                          (opt) =>
                            !formData.panelMembers.some((m) => String(m) === String(opt.id))
                        ).length === 0 && (
                            <div style={{ padding: '8px 12px', color: '#6b7280', fontSize: '14px' }}>
                              No members found
                            </div>
                          )}
                      </div>
                    )}
                  </div>
                  <FieldError msg={errors.panelMembers} />
                  <small style={{ fontSize: '12px', color: '#6b7280' }}>
                    Additional interviewers participating in the panel
                  </small>
                </div>

              </div>
            </div>

            <div className="cert-form-actions">
              <button type="button" className="cert-cancel-btn" onClick={handleCancelForm}>
                <FaTimes size={12} /> Cancel
              </button>
              <button
                type="submit"
                className="cert-add-btn"
                disabled={submitting}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <FaSave size={12} /> {submitting ? 'Saving...' : editingPanel ? 'Update' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      ) : (
        /* ================= TABLE ================= */
        <>
          <div className="emp-search-bar">
            <div className="emp-search-wrap">
              <input
                className="emp-search-input"
                type="text"
                placeholder="Search by code, name, department, interviewer..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setPage(0);
                }}
                style={{ fontSize: '14px', padding: '6px 12px' }}
              />
              {searchTerm && (
                <button
                  className="cert-search-clear"
                  onClick={() => {
                    setSearchTerm('');
                    setPage(0);
                  }}
                >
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
                    <th>Panel Code</th>
                    <th>Panel Name</th>
                    <th>Department</th>
                    <th>Primary Interviewer</th>
                    <th>Secondary</th>
                    <th>Members</th>
                    <th style={{ textAlign: 'center' }}>Status</th>
                    <th style={{ width: '120px', textAlign: 'center' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {currentPanels.length > 0 ? (
                    currentPanels.map((item, idx) => {
                      const memberDisplayNames =
                        item.panelMembers?.length > 0
                          ? item.panelMembers
                          : (item.panelMembersIds || []).map(getNameById);

                      return (
                        <tr key={item.id} className="cert-table-row-hover">
                          <td className="text-center">{startIndex + idx + 1}</td>
                          <td>
                            <span style={{ fontFamily: 'monospace', fontWeight: 500, fontSize: '13px' }}>
                              {item.panelCode}
                            </span>
                          </td>
                          <td>
                            <strong>{item.panelName}</strong>
                          </td>
                          <td>
                            <span
                              style={{
                                background: '#e0e7ff',
                                color: '#4f46e5',
                                fontSize: '12px',
                                padding: '2px 10px',
                                borderRadius: '10px'
                              }}
                            >
                              {item.department || '—'}
                            </span>
                          </td>
                          <td>
                            <span style={{ fontSize: '13px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                              <FaUserTie size={12} style={{ color: '#9d174d' }} />
                              {item.primaryInterviewer || '—'}
                            </span>
                          </td>
                          <td>
                            {item.secondaryInterviewer ? (
                              <span style={{ fontSize: '13px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                <FaUser size={12} style={{ color: '#6b7280' }} />
                                {item.secondaryInterviewer}
                              </span>
                            ) : (
                              <span style={{ color: '#9ca3af', fontSize: '12px' }}>—</span>
                            )}
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                              {memberDisplayNames.length > 0 ? (
                                memberDisplayNames.map((name, i) => (
                                  <span
                                    key={i}
                                    style={{
                                      background: '#fdf2f8',
                                      color: '#9d174d',
                                      fontSize: '10px',
                                      padding: '1px 8px',
                                      borderRadius: '10px',
                                      fontWeight: 500
                                    }}
                                  >
                                    {name}
                                  </span>
                                ))
                              ) : (
                                <span style={{ color: '#9ca3af', fontSize: '12px' }}>—</span>
                              )}
                            </div>
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <div
                              style={{
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '4px'
                              }}
                              onClick={() =>
                                handleStatusToggle(
                                  item.id,
                                  item.panelName,
                                  item.status || 'Active'
                                )
                              }
                            >
                              <div
                                style={{
                                  width: '28px',
                                  height: '16px',
                                  borderRadius: '50px',
                                  backgroundColor:
                                    (item.status || 'Active') === 'Active'
                                      ? '#9d174d'
                                      : '#d1d5db',
                                  position: 'relative',
                                  transition: '.2s'
                                }}
                              >
                                <div
                                  style={{
                                    width: '12px',
                                    height: '12px',
                                    borderRadius: '50%',
                                    background: '#fff',
                                    position: 'absolute',
                                    top: '2px',
                                    left:
                                      (item.status || 'Active') === 'Active'
                                        ? '14px'
                                        : '2px',
                                    transition: '.2s'
                                  }}
                                />
                              </div>
                              <span
                                style={{
                                  fontSize: '11px',
                                  fontWeight: 500,
                                  color:
                                    (item.status || 'Active') === 'Active'
                                      ? '#9d174d'
                                      : '#94a3b8'
                                }}
                              >
                                {item.status || 'Active'}
                              </span>
                            </div>
                          </td>
                          <td>
                            <div className="cert-actions" style={{ justifyContent: 'center' }}>
                              <button
                                className="cert-act cert-act--edit"
                                onClick={() => handleEdit(item)}
                                title={
                                  item.status === 'Inactive'
                                    ? 'Cannot edit inactive record'
                                    : 'Edit'
                                }
                                disabled={item.status === 'Inactive'}
                                style={{
                                  opacity: item.status === 'Inactive' ? 0.5 : 1,
                                  cursor:
                                    item.status === 'Inactive' ? 'not-allowed' : 'pointer'
                                }}
                              >
                                <FaEdit size={12} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan="10" className="text-center py-5" style={{ color: '#6b7280' }}>
                        No interview panels found
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {totalPages > 0 && (
              <div className="cert-table-footer">
                <div className="cert-table-info" style={{ fontSize: '13px', color: '#6b7280' }}>
                  Showing {startIndex + 1} to {Math.min(startIndex + rowsPerPage, totalItems)} of{' '}
                  {totalItems} panels
                </div>
                <div className="cert-pagination" style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                  <button
                    disabled={page === 0}
                    onClick={() => setPage(page - 1)}
                    style={{
                      padding: '6px 12px',
                      border: '1px solid #e5e7eb',
                      background: 'white',
                      borderRadius: '6px',
                      cursor: 'pointer',
                      fontSize: '12px'
                    }}
                  >
                    ← Prev
                  </button>
                  {getPaginationRange().map((pg, i) =>
                    pg === '...' ? (
                      <span key={i} style={{ padding: '6px 4px', color: '#6b7280' }}>
                        …
                      </span>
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
                          minWidth: '34px'
                        }}
                      >
                        {pg + 1}
                      </button>
                    )
                  )}
                  <button
                    disabled={page + 1 >= totalPages}
                    onClick={() => setPage(page + 1)}
                    style={{
                      padding: '6px 12px',
                      border: '1px solid #e5e7eb',
                      background: 'white',
                      borderRadius: '6px',
                      cursor: 'pointer',
                      fontSize: '12px'
                    }}
                  >
                    Next →
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* STATUS MODAL */}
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
                ? 'Inactive panels cannot be used for interview scheduling.'
                : 'This panel will become available for interview scheduling.'}
            </p>
            <div className="emp-modal-actions">
              <button className="emp-modal-cancel" onClick={() => setShowStatusModal(false)}>
                Cancel
              </button>
              <button className="emp-modal-confirm" onClick={confirmStatusChange}>
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const FieldError = ({ msg }) =>
  msg ? <span className="text-danger small">{msg}</span> : null;

export default InterviewPanelMaster;