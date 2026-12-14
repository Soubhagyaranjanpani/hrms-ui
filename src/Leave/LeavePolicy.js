import React, { useState, useEffect, useCallback } from 'react';
import {
  FaEdit,
  FaArrowLeft,
  FaCheckCircle,
  FaExclamationCircle,
  FaPlus,
  FaShieldAlt,
  FaFilter,
  FaSave,
} from 'react-icons/fa';
import axios from 'axios';
import { toast } from '../components/Toast';
import LoadingSpinner from '../components/LoadingSpinner';
import {
  LEAVE_API,
  getLeaveAuthHeaders,
  getNormalizedLeaveRole,
  unwrapApiData,
  extractApiErrorMessage,
  formatLeaveTypeLabel,
} from './leaveApi';

const ALLOCATION_METHODS = [
  { value: 'FULL_ANNUAL', label: 'Full Annual (credit full annual limit)' },
  { value: 'PRORATED_FROM_JOINING', label: 'Prorated From Joining Date' },
  { value: 'MONTHLY_ACCRUAL', label: 'Monthly Accrual' },
  { value: 'MANUAL_GRANT', label: 'Manual Grant' },
];

// Must stay aligned with com.hrms.leave.domain.enums.LeaveExpiryType and DB check constraint
const EXPIRY_OPTIONS = [
  { value: 'YEAR_END', label: 'End of Year' },
  { value: 'FINANCIAL_YEAR_END', label: 'End of Financial Year' },
  { value: 'NONE', label: 'Never Expires' },
];

const formatAllocationLabel = (value) => {
  if (!value) return '—';
  const match = ALLOCATION_METHODS.find((m) => m.value === value);
  return match ? match.label : value;
};

const formatExpiryLabel = (value) => {
  if (!value) return '—';
  const match = EXPIRY_OPTIONS.find((o) => o.value === value);
  return match ? match.label : value;
};

const FieldError = ({ msg }) =>
  msg ? (
    <span className="field-err">
      <FaExclamationCircle size={10} /> {msg}
    </span>
  ) : null;

const ToggleSwitch = ({ name, checked, onChange, disabled, label, description }) => (
  <label
    className={`lp-toggle-card ${checked ? 'is-checked' : ''} ${disabled ? 'is-disabled' : ''}`}
  >
    <input
      type="checkbox"
      className="lp-toggle-input"
      name={name}
      checked={Boolean(checked)}
      onChange={(e) =>
        !disabled &&
        onChange({ target: { name, type: 'checkbox', checked: e.target.checked } })
      }
      disabled={disabled}
    />
    <div className="lp-toggle-text">
      <span className="lp-toggle-title">{label}</span>
      {description && <span className="lp-toggle-desc">{description}</span>}
    </div>
    <span className="lp-toggle-track" aria-hidden="true">
      <span className="lp-toggle-thumb" />
    </span>
  </label>
);

const INITIAL_FORM_DATA = {
  leaveTypeId: '',
  allocationMethod: 'PRORATED_FROM_JOINING',
  carryForwardAllowed: false,
  maxCarryForwardDays: '',
  expiryType: 'YEAR_END',
  accrualEnabled: false,
  accrualPerMonth: '',
  requiresApproval: true,
  maxApprovalLevels: '2',
  sandwichPolicyEnabled: false,
  holidayIncludedInLeave: false,
  weekendIncludedInLeave: false,
  allowHalfDay: false,
  allowBackdatedLeave: false,
  maxLeaveDaysPerRequest: '',
  documentRequired: false,
};

const LeavePolicy = ({ user, embedded = false }) => {
  const userRole = getNormalizedLeaveRole(user);
  const isHr = userRole === 'HR';

  const [selectedLeaveTypeFilter, setSelectedLeaveTypeFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingPolicy, setEditingPolicy] = useState(null);
  const [activatingPolicy, setActivatingPolicy] = useState(null);
  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [leaveTypes, setLeaveTypes] = useState([]);
  const [policyData, setPolicyData] = useState([]);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage] = useState(8);

  const [formData, setFormData] = useState(INITIAL_FORM_DATA);

  const fetchInitialData = useCallback(async () => {
    setInitialLoading(true);
    try {
      const headers = getLeaveAuthHeaders();
      const [typesRes, policiesRes] = await Promise.all([
        axios.get(LEAVE_API.LEAVE_TYPES, { headers, params: { flag: 0 } }),
        isHr
          ? axios.get(LEAVE_API.GET_ALL_LEAVE_POLICIES, { headers, params: { activeOnly: false } })
          : axios.get(LEAVE_API.APPLICABLE_POLICIES, { headers }),
      ]);

      const rawTypes = unwrapApiData(typesRes.data);
      setLeaveTypes(Array.isArray(rawTypes) ? rawTypes : []);

      const rawPolicies = unwrapApiData(policiesRes.data);
      if (isHr) {
        setPolicyData(Array.isArray(rawPolicies) ? rawPolicies : []);
      } else {
        const mapped = (Array.isArray(rawPolicies) ? rawPolicies : [])
          .filter((p) => p.hasActivePolicy)
          .map((p) => ({
            id: p.policyId,
            leaveType: { id: p.leaveTypeId, name: p.leaveTypeName, isActive: p.leaveTypeActive },
            allocationMethod: p.allocationMethod,
            allowHalfDay: p.allowHalfDay,
            allowBackdatedLeave: p.allowBackdatedLeave,
            maxLeaveDaysPerRequest: p.maxLeaveDaysPerRequest,
            documentRequired: p.documentRequired,
            sandwichPolicyEnabled: p.sandwichPolicyEnabled,
            holidayIncludedInLeave: p.holidayIncludedInLeave,
            weekendIncludedInLeave: p.weekendIncludedInLeave,
            isActive: true,
          }));
        setPolicyData(mapped);
      }
    } catch (error) {
      toast.error('Error', extractApiErrorMessage(error, 'Failed to load leave policies'));
    } finally {
      setInitialLoading(false);
    }
  }, [isHr]);

  useEffect(() => {
    fetchInitialData();
  }, [fetchInitialData]);

  const resetForm = (presetLeaveTypeId = '') => {
    setFormError('');
    setFieldErrors({});
    setFormData({
      ...INITIAL_FORM_DATA,
      leaveTypeId: presetLeaveTypeId ? String(presetLeaveTypeId) : '',
    });
  };

  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;
    const nextVal = type === 'checkbox' ? checked : value;
    setFieldErrors((prev) => ({ ...prev, [name]: '' }));
    setFormError('');

    setFormData((prev) => {
      const next = { ...prev, [name]: nextVal };
      if (name === 'allocationMethod') {
        next.accrualEnabled = value === 'MONTHLY_ACCRUAL';
        if (value !== 'MONTHLY_ACCRUAL') next.accrualPerMonth = '';
      }
      if (name === 'carryForwardAllowed' && !checked) {
        next.maxCarryForwardDays = '';
      }
      return next;
    });
  };

  const handleEdit = (policy) => {
    setFormError('');
    setFieldErrors({});
    setEditingPolicy(policy);
    const validExpiry = EXPIRY_OPTIONS.some((o) => o.value === policy.expiryType)
      ? policy.expiryType
      : 'YEAR_END';
    const method = policy.allocationMethod || 'PRORATED_FROM_JOINING';
    const carryAllowed = Boolean(policy.carryForwardAllowed);

    setFormData({
      leaveTypeId: policy.leaveType?.id ? String(policy.leaveType.id) : '',
      allocationMethod: method,
      carryForwardAllowed: carryAllowed,
      maxCarryForwardDays: carryAllowed && policy.maxCarryForwardDays != null ? String(policy.maxCarryForwardDays) : '',
      expiryType: validExpiry,
      accrualEnabled: method === 'MONTHLY_ACCRUAL' || Boolean(policy.accrualEnabled),
      accrualPerMonth: policy.accrualPerMonth != null && policy.accrualPerMonth !== 0 ? String(policy.accrualPerMonth) : '',
      requiresApproval: policy.requiresApproval ?? true,
      maxApprovalLevels: policy.maxApprovalLevels != null ? String(policy.maxApprovalLevels) : '2',
      sandwichPolicyEnabled: Boolean(policy.sandwichPolicyEnabled),
      holidayIncludedInLeave: Boolean(policy.holidayIncludedInLeave),
      weekendIncludedInLeave: Boolean(policy.weekendIncludedInLeave),
      allowHalfDay: Boolean(policy.allowHalfDay),
      allowBackdatedLeave: Boolean(policy.allowBackdatedLeave),
      maxLeaveDaysPerRequest:
        policy.maxLeaveDaysPerRequest != null ? String(policy.maxLeaveDaysPerRequest) : '',
      documentRequired: Boolean(policy.documentRequired),
    });
    setShowForm(true);
  };

  const validateForm = () => {
    const errors = {};
    if (!formData.leaveTypeId) {
      errors.leaveTypeId = 'Please select a leave type.';
    }
    if (!formData.allocationMethod) {
      errors.allocationMethod = 'Allocation method is required.';
    }
    if (formData.maxLeaveDaysPerRequest !== '') {
      const maxReq = Number(formData.maxLeaveDaysPerRequest);
      if (!Number.isInteger(maxReq) || maxReq < 1) {
        errors.maxLeaveDaysPerRequest = 'Max days per request must be a whole number of at least 1.';
      }
    }
    if (formData.carryForwardAllowed && formData.maxCarryForwardDays !== '') {
      const maxCf = Number(formData.maxCarryForwardDays);
      if (!Number.isInteger(maxCf) || maxCf < 0) {
        errors.maxCarryForwardDays = 'Max carry forward days must be 0 or greater.';
      }
    }
    if (formData.allocationMethod === 'MONTHLY_ACCRUAL') {
      const accrual = Number(formData.accrualPerMonth);
      if (!formData.accrualPerMonth || !Number.isInteger(accrual) || accrual <= 0) {
        errors.accrualPerMonth = 'Monthly accrual must be a whole number greater than zero.';
      }
    }
    setFieldErrors(errors);
    const firstMsg = Object.values(errors)[0] || '';
    setFormError(firstMsg);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    if (!validateForm()) return;

    setLoading(true);
    try {
      const headers = getLeaveAuthHeaders();
      const payload = {
        leaveTypeId: Number(formData.leaveTypeId),
        allocationMethod: formData.allocationMethod,
        carryForwardAllowed: Boolean(formData.carryForwardAllowed),
        maxCarryForwardDays:
          formData.carryForwardAllowed && formData.maxCarryForwardDays !== ''
            ? parseInt(formData.maxCarryForwardDays, 10)
            : null,
        expiryType: formData.expiryType,
        accrualEnabled: formData.allocationMethod === 'MONTHLY_ACCRUAL',
        accrualPerMonth:
          formData.allocationMethod === 'MONTHLY_ACCRUAL' && formData.accrualPerMonth !== ''
            ? parseInt(formData.accrualPerMonth, 10)
            : 0,
        requiresApproval: Boolean(formData.requiresApproval),
        maxApprovalLevels: formData.maxApprovalLevels ? parseInt(formData.maxApprovalLevels, 10) : 2,
        sandwichPolicyEnabled: Boolean(formData.sandwichPolicyEnabled),
        holidayIncludedInLeave: Boolean(formData.holidayIncludedInLeave),
        weekendIncludedInLeave: Boolean(formData.weekendIncludedInLeave),
        allowHalfDay: Boolean(formData.allowHalfDay),
        allowBackdatedLeave: Boolean(formData.allowBackdatedLeave),
        maxLeaveDaysPerRequest:
          formData.maxLeaveDaysPerRequest !== ''
            ? parseInt(formData.maxLeaveDaysPerRequest, 10)
            : null,
        documentRequired: Boolean(formData.documentRequired),
      };

      if (editingPolicy) {
        const res = await axios.put(LEAVE_API.UPDATE_LEAVE_POLICY(editingPolicy.id), payload, { headers });
        unwrapApiData(res.data);
        toast.success('Success', res.data?.message || 'Leave policy updated');
      } else {
        const res = await axios.post(LEAVE_API.CREATE_LEAVE_POLICY, payload, { headers });
        unwrapApiData(res.data);
        toast.success('Success', res.data?.message || 'Leave policy draft created');
      }

      await fetchInitialData();
      setShowForm(false);
      setEditingPolicy(null);
      resetForm();
    } catch (error) {
      const msg = extractApiErrorMessage(error, 'Failed to save leave policy');
      setFormError(msg);
      toast.error('Error', msg);
    } finally {
      setLoading(false);
    }
  };

  const confirmActivatePolicy = async () => {
    if (!activatingPolicy) return;
    setLoading(true);
    try {
      const res = await axios.patch(
        LEAVE_API.ACTIVATE_LEAVE_POLICY(activatingPolicy.id),
        {},
        { headers: getLeaveAuthHeaders() }
      );
      unwrapApiData(res.data);
      toast.success(
        'Policy Activated',
        `${formatLeaveTypeLabel(activatingPolicy.leaveType?.name)} policy #${activatingPolicy.id} is now active.`
      );
      setActivatingPolicy(null);
      await fetchInitialData();
    } catch (error) {
      toast.error('Activation Failed', extractApiErrorMessage(error, 'Unable to activate leave policy'));
    } finally {
      setLoading(false);
    }
  };

  if (initialLoading) return <LoadingSpinner message="Loading leave policies..." />;

  const selectedTypeIdNum = selectedLeaveTypeFilter ? Number(selectedLeaveTypeFilter) : null;
  const activeForSelected = selectedTypeIdNum
    ? policyData.find((p) => p.leaveType?.id === selectedTypeIdNum && p.isActive)
    : null;
  const draftsForSelected = selectedTypeIdNum
    ? policyData.filter((p) => p.leaveType?.id === selectedTypeIdNum && !p.isActive)
    : [];

  const filteredPolicies = policyData.filter((p) => {
    if (selectedTypeIdNum && p.leaveType?.id !== selectedTypeIdNum) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      (p.leaveType?.name || '').toLowerCase().includes(q) ||
      (p.allocationMethod || '').toLowerCase().includes(q) ||
      formatAllocationLabel(p.allocationMethod).toLowerCase().includes(q) ||
      formatExpiryLabel(p.expiryType).toLowerCase().includes(q)
    );
  });

  const totalItems = filteredPolicies.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / rowsPerPage));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * rowsPerPage;
  const currentPolicies = filteredPolicies.slice(startIndex, startIndex + rowsPerPage);

  if (!showForm) {
    return (
      <div className={embedded ? '' : 'emp-root'}>
        <div className="emp-header" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h1 className="emp-title" style={embedded ? { fontSize: '20px' } : undefined}>Leave Policies</h1>
            <p className="emp-subtitle">
              {isHr
                ? 'Select a leave type to inspect its active company policy and drafts, then create, edit, or activate.'
                : 'Read-only view of active leave policies. Only HR can create, edit, or activate policies.'}
            </p>
          </div>
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <FaFilter size={12} color="var(--accent-indigo)" />
              <select
                className="filter-select"
                value={selectedLeaveTypeFilter}
                onChange={(e) => {
                  setSelectedLeaveTypeFilter(e.target.value);
                  setCurrentPage(1);
                }}
                style={{ width: 'auto', minWidth: '180px' }}
              >
                <option value="">All Leave Types</option>
                {leaveTypes.map((lt) => (
                  <option key={lt.id} value={lt.id}>
                    {formatLeaveTypeLabel(lt.name)} {lt.isActive ? '' : '(Inactive)'}
                  </option>
                ))}
              </select>
            </div>

            <div className="emp-search-wrap" style={{ width: '210px' }}>
              <span className="emp-search-icon">🔍</span>
              <input
                type="text"
                className="emp-search-input"
                placeholder="Search policies..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
              />
              {searchQuery && (
                <button className="emp-search-clear" onClick={() => setSearchQuery('')}>✕</button>
              )}
            </div>

            {isHr && (
              <button
                className="emp-add-btn"
                onClick={() => {
                  setEditingPolicy(null);
                  resetForm(selectedLeaveTypeFilter);
                  setShowForm(true);
                }}
              >
                <FaPlus size={12} /> Create Policy Draft
              </button>
            )}
          </div>
        </div>

        {/* Selected Leave Type Active + Draft summary */}
        {selectedTypeIdNum && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
              gap: '14px',
              marginBottom: '20px',
            }}
          >
            <div
              className="stat-card"
              style={{ padding: '16px', borderLeft: '4px solid #10b981', background: '#f0fdf4' }}
            >
              <div style={{ fontSize: '12px', fontWeight: 700, color: '#065f46', marginBottom: '6px' }}>
                ACTIVE COMPANY POLICY
              </div>
              {activeForSelected ? (
                <div style={{ fontSize: '13px', color: '#1e2340' }}>
                  <div>
                    <strong>Policy #{activeForSelected.id}</strong> •{' '}
                    {formatAllocationLabel(activeForSelected.allocationMethod)}
                  </div>
                  <div style={{ fontSize: '12px', color: '#4a5082', marginTop: '4px' }}>
                    Half-day: {activeForSelected.allowHalfDay ? 'Allowed' : 'No'} | Backdated:{' '}
                    {activeForSelected.allowBackdatedLeave ? 'Allowed' : 'No'} | Max/req:{' '}
                    {activeForSelected.maxLeaveDaysPerRequest ?? 'No cap'}
                    {isHr && (
                      <>
                        {' '}| Carry forward:{' '}
                        {activeForSelected.carryForwardAllowed
                          ? `Up to ${activeForSelected.maxCarryForwardDays ?? 'unlimited'}d`
                          : 'No'}{' '}
                        | Expiry: {formatExpiryLabel(activeForSelected.expiryType)}
                      </>
                    )}
                  </div>
                </div>
              ) : (
                <div style={{ fontSize: '13px', color: '#b45309' }}>
                  No active policy is currently configured for this leave type.
                </div>
              )}
            </div>

            <div
              className="stat-card"
              style={{ padding: '16px', borderLeft: '4px solid var(--accent-indigo)', background: '#fdf2f8' }}
            >
              <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--accent-indigo)', marginBottom: '6px' }}>
                DRAFT POLICIES ({draftsForSelected.length})
              </div>
              <div style={{ fontSize: '12px', color: '#4a5082' }}>
                {draftsForSelected.length > 0
                  ? 'Activating a draft replaces the current active policy for this leave type.'
                  : 'No drafts yet. Create a policy draft to configure or stage changes.'}
              </div>
            </div>
          </div>
        )}

        <div className="emp-table-card">
          <div className="emp-table-wrap">
            <table className="emp-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Leave Type</th>
                  <th>Allocation</th>
                  {isHr && <th>Carry Forward & Expiry</th>}
                  <th>Half Day</th>
                  <th>Backdated</th>
                  <th>Max/Req</th>
                  <th>Sandwich</th>
                  <th>Other Rules</th>
                  <th>Status</th>
                  {isHr && <th style={{ textAlign: 'center' }}>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {currentPolicies.length > 0 ? (
                  currentPolicies.map((policy) => {
                    const extraRules = [
                      policy.holidayIncludedInLeave ? 'Holiday Incl.' : null,
                      policy.weekendIncludedInLeave ? 'Weekend Incl.' : null,
                      policy.documentRequired ? 'Doc Req.' : null,
                    ].filter(Boolean);

                    return (
                      <tr key={policy.id} className="emp-row">
                        <td className="emp-sno">#{policy.id}</td>
                        <td>
                          <div style={{ fontWeight: 600, color: '#1e2340' }}>
                            {formatLeaveTypeLabel(policy.leaveType?.name)}
                          </div>
                          {policy.leaveType && policy.leaveType.isActive === false && (
                            <span style={{ fontSize: '11px', color: '#b91c1c' }}>Leave type inactive</span>
                          )}
                        </td>
                        <td style={{ fontSize: '12px' }}>
                          <div>{formatAllocationLabel(policy.allocationMethod)}</div>
                          {policy.allocationMethod === 'MONTHLY_ACCRUAL' && policy.accrualPerMonth > 0 && (
                            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                              +{policy.accrualPerMonth} day(s)/month
                            </span>
                          )}
                        </td>
                        {isHr && (
                          <td style={{ fontSize: '12px' }}>
                            <div>
                              {policy.carryForwardAllowed
                                ? `Yes (${policy.maxCarryForwardDays != null ? `${policy.maxCarryForwardDays}d max` : 'No cap'})`
                                : 'No carry forward'}
                            </div>
                            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                              Expiry: {formatExpiryLabel(policy.expiryType)}
                            </span>
                          </td>
                        )}
                        <td>{policy.allowHalfDay ? 'Yes' : 'No'}</td>
                        <td>{policy.allowBackdatedLeave ? 'Yes' : 'No'}</td>
                        <td>{policy.maxLeaveDaysPerRequest ?? '—'}</td>
                        <td>{policy.sandwichPolicyEnabled ? 'Yes' : 'No'}</td>
                        <td style={{ fontSize: '11px' }}>
                          {extraRules.length > 0 ? extraRules.join(', ') : 'None'}
                        </td>
                        <td>
                          <span
                            className="emp-pill"
                            style={{
                              background: policy.isActive ? '#d1fae5' : '#fef3c7',
                              color: policy.isActive ? '#065f46' : '#92400e',
                            }}
                          >
                            {policy.isActive ? 'Active' : 'Draft'}
                          </span>
                        </td>
                        {isHr && (
                          <td>
                            <div className="emp-actions" style={{ justifyContent: 'center', gap: '6px' }}>
                              <button
                                className="emp-act emp-act--edit"
                                onClick={() => handleEdit(policy)}
                                title="Edit policy"
                                disabled={loading}
                              >
                                <FaEdit size={12} />
                              </button>
                              {!policy.isActive && (
                                <button
                                  className="emp-act"
                                  style={{
                                    background: '#d1fae5',
                                    color: '#065f46',
                                    width: 'auto',
                                    padding: '0 8px',
                                    gap: '4px',
                                    fontSize: '11px',
                                    fontWeight: 600,
                                  }}
                                  onClick={() => setActivatingPolicy(policy)}
                                  title="Activate policy (replaces current active policy)"
                                  disabled={loading}
                                >
                                  <FaCheckCircle size={11} /> Activate
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={isHr ? 11 : 9} className="emp-empty">
                      <div className="emp-empty-inner">
                        <div className="emp-empty-icon">📋</div>
                        <p>No leave policies found</p>
                        <small>{isHr ? 'Click "Create Policy Draft" to configure one' : 'No active policies configured'}</small>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {totalItems > rowsPerPage && (
            <div className="emp-pagination">
              <span className="emp-page-info">
                Showing {startIndex + 1} to {Math.min(startIndex + rowsPerPage, totalItems)} of {totalItems} policies
              </span>
              <div className="emp-page-controls">
                <button
                  className="emp-page-btn"
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={safePage === 1}
                >
                  « Prev
                </button>
                <button
                  className="emp-page-btn"
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={safePage === totalPages}
                >
                  Next »
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Activate confirmation modal */}
        {activatingPolicy && (
          <div className="emp-modal-overlay" onClick={() => !loading && setActivatingPolicy(null)}>
            <div className="emp-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '440px' }}>
              <div className="emp-modal-icon" style={{ background: '#d1fae5', color: '#065f46' }}>
                <FaShieldAlt size={22} />
              </div>
              <h3 className="emp-modal-title">Activate Company Leave Policy?</h3>
              <p className="emp-modal-body">
                Activating policy <strong>#{activatingPolicy.id}</strong> for{' '}
                <strong>{formatLeaveTypeLabel(activatingPolicy.leaveType?.name)}</strong> will{' '}
                <strong>replace any currently active company policy</strong> for this leave type.
              </p>
              <div className="emp-modal-actions">
                <button className="emp-modal-cancel" onClick={() => setActivatingPolicy(null)} disabled={loading}>
                  Cancel
                </button>
                <button
                  className="emp-modal-confirm"
                  onClick={confirmActivatePolicy}
                  disabled={loading}
                  style={{ background: 'linear-gradient(135deg, #10b981, #059669)' }}
                >
                  {loading ? 'Activating...' : 'Confirm Activation'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={embedded ? '' : 'emp-root'}>
      <div className="emp-header" style={{ justifyContent: 'space-between' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <h1 className="emp-title" style={embedded ? { fontSize: '20px' } : undefined}>
              {editingPolicy ? `Edit Leave Policy #${editingPolicy.id}` : 'Create Leave Policy Draft'}
            </h1>
            {editingPolicy && (
              <span
                className="emp-pill"
                style={{
                  background: editingPolicy.isActive ? '#d1fae5' : '#fef3c7',
                  color: editingPolicy.isActive ? '#065f46' : '#92400e',
                }}
              >
                {editingPolicy.isActive ? 'Active Policy' : 'Draft'}
              </span>
            )}
          </div>
          <p className="emp-subtitle">
            {editingPolicy?.isActive
              ? 'Changes saved here update the currently active company policy for this leave type.'
              : 'Drafts are saved inactive until HR explicitly activates them.'}
          </p>
        </div>
        <button
          type="button"
          className="emp-back-btn"
          onClick={() => {
            setShowForm(false);
            setEditingPolicy(null);
            resetForm();
          }}
        >
          <FaArrowLeft size={12} /> Back
        </button>
      </div>

      <div className="emp-form-wrap">
        <form onSubmit={handleSubmit} noValidate className="emp-form-compact">
          {formError && (
            <div
              role="alert"
              style={{
                background: '#fee2e2',
                border: '1px solid #fecaca',
                color: '#b91c1c',
                padding: '10px 14px',
                borderRadius: '10px',
                fontSize: '13px',
                marginBottom: '16px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <FaExclamationCircle size={14} />
              <span>{formError}</span>
            </div>
          )}

          <div className="emp-form-section-compact">
            <div className="emp-section-label">Policy Scope & Allocation</div>
            <div className="emp-form-grid-3col">
              <div className={`emp-field-compact ${fieldErrors.leaveTypeId ? 'has-error' : ''}`}>
                <label htmlFor="lp-leaveTypeId">
                  Leave Type <span className="req">*</span>
                </label>
                <select
                  id="lp-leaveTypeId"
                  name="leaveTypeId"
                  value={formData.leaveTypeId}
                  onChange={handleInputChange}
                  disabled={loading || Boolean(editingPolicy)}
                >
                  <option value="">Select leave type</option>
                  {leaveTypes.map((type) => (
                    <option key={type.id} value={type.id}>
                      {formatLeaveTypeLabel(type.name)}
                      {type.maxDaysPerYear != null ? ` (${type.maxDaysPerYear} days/yr)` : ''}
                      {type.isActive ? '' : ' [Inactive]'}
                    </option>
                  ))}
                </select>
                <FieldError msg={fieldErrors.leaveTypeId} />
              </div>

              <div className={`emp-field-compact ${fieldErrors.allocationMethod ? 'has-error' : ''}`}>
                <label htmlFor="lp-allocationMethod">
                  Allocation Method <span className="req">*</span>
                </label>
                <select
                  id="lp-allocationMethod"
                  name="allocationMethod"
                  value={formData.allocationMethod}
                  onChange={handleInputChange}
                  disabled={loading}
                >
                  {ALLOCATION_METHODS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
                <FieldError msg={fieldErrors.allocationMethod} />
              </div>

              <div className={`emp-field-compact ${fieldErrors.maxLeaveDaysPerRequest ? 'has-error' : ''}`}>
                <label htmlFor="lp-maxLeaveDaysPerRequest">Max Days Per Request</label>
                <input
                  id="lp-maxLeaveDaysPerRequest"
                  type="number"
                  min="1"
                  step="1"
                  name="maxLeaveDaysPerRequest"
                  value={formData.maxLeaveDaysPerRequest}
                  onChange={handleInputChange}
                  disabled={loading}
                  placeholder="e.g., 10"
                />
                <FieldError msg={fieldErrors.maxLeaveDaysPerRequest} />
              </div>
            </div>
          </div>

          <div className="emp-divider" />

          <div className="emp-form-section-compact">
            <div className="emp-section-label">Carry Forward, Expiry & Accrual</div>
            <div className="emp-form-grid-3col">
              <div className="emp-field-compact">
                <label>Carry Forward</label>
                <ToggleSwitch
                  name="carryForwardAllowed"
                  checked={formData.carryForwardAllowed}
                  onChange={handleInputChange}
                  disabled={loading}
                  label="Carry Forward Allowed"
                  description="Carry unused balance into next cycle"
                />
              </div>

              <div className={`emp-field-compact ${fieldErrors.maxCarryForwardDays ? 'has-error' : ''}`}>
                <label htmlFor="lp-maxCarryForwardDays">Max Carry Forward Days</label>
                <input
                  id="lp-maxCarryForwardDays"
                  type="number"
                  min="0"
                  step="1"
                  name="maxCarryForwardDays"
                  value={formData.maxCarryForwardDays}
                  onChange={handleInputChange}
                  disabled={!formData.carryForwardAllowed || loading}
                  placeholder={formData.carryForwardAllowed ? 'e.g., 15' : 'Enable carry forward first'}
                />
                <FieldError msg={fieldErrors.maxCarryForwardDays} />
              </div>

              <div className="emp-field-compact">
                <label htmlFor="lp-expiryType">Expiry Type</label>
                <select
                  id="lp-expiryType"
                  name="expiryType"
                  value={formData.expiryType}
                  onChange={handleInputChange}
                  disabled={loading}
                >
                  {EXPIRY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {formData.allocationMethod === 'MONTHLY_ACCRUAL' && (
                <div className={`emp-field-compact ${fieldErrors.accrualPerMonth ? 'has-error' : ''}`}>
                  <label htmlFor="lp-accrualPerMonth">
                    Accrual Per Month (days) <span className="req">*</span>
                  </label>
                  <input
                    id="lp-accrualPerMonth"
                    type="number"
                    min="1"
                    step="1"
                    name="accrualPerMonth"
                    value={formData.accrualPerMonth}
                    onChange={handleInputChange}
                    disabled={loading}
                    placeholder="e.g., 1"
                  />
                  <FieldError msg={fieldErrors.accrualPerMonth} />
                </div>
              )}
            </div>
          </div>

          <div className="emp-divider" />

          <div className="emp-form-section-compact">
            <div className="emp-section-label">Rules & Options</div>
            <div className="lp-rules-grid">
              <ToggleSwitch
                name="allowHalfDay"
                checked={formData.allowHalfDay}
                onChange={handleInputChange}
                disabled={loading}
                label="Allow Half-Day Leave"
                description="Allow 0.5 day morning or afternoon leave"
              />
              <ToggleSwitch
                name="allowBackdatedLeave"
                checked={formData.allowBackdatedLeave}
                onChange={handleInputChange}
                disabled={loading}
                label="Allow Backdated Leave"
                description="Allow leave requests for past dates"
              />
              <ToggleSwitch
                name="sandwichPolicyEnabled"
                checked={formData.sandwichPolicyEnabled}
                onChange={handleInputChange}
                disabled={loading}
                label="Sandwich Policy Enabled"
                description="Count intervening holidays & weekends"
              />
              <ToggleSwitch
                name="holidayIncludedInLeave"
                checked={formData.holidayIncludedInLeave}
                onChange={handleInputChange}
                disabled={loading}
                label="Holiday Included in Leave"
                description="Deduct balance for holidays in range"
              />
              <ToggleSwitch
                name="weekendIncludedInLeave"
                checked={formData.weekendIncludedInLeave}
                onChange={handleInputChange}
                disabled={loading}
                label="Weekend Included in Leave"
                description="Deduct balance for weekly offs in range"
              />
              <ToggleSwitch
                name="documentRequired"
                checked={formData.documentRequired}
                onChange={handleInputChange}
                disabled={loading}
                label="Document Required"
                description="Require supporting proof on application"
              />
            </div>
          </div>

          <div className="emp-form-actions">
            <button
              type="button"
              className="emp-cancel-btn"
              onClick={() => {
                setShowForm(false);
                setEditingPolicy(null);
                resetForm();
              }}
              disabled={loading}
            >
              Cancel
            </button>
            <button type="submit" className="emp-submit-btn" disabled={loading}>
              {loading ? (
                <>
                  <span className="emp-spinner" /> Saving...
                </>
              ) : (
                <>
                  <FaSave size={13} />{' '}
                  {editingPolicy ? 'Save Policy Changes' : 'Save Policy Draft'}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default LeavePolicy;
