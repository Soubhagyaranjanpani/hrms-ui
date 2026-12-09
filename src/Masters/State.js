import { useState, useEffect, useCallback } from "react";
import {
  FaSearch, FaEdit, FaArrowLeft, FaSave, FaExclamationCircle,
  FaUserPlus, FaTimes
} from "react-icons/fa";
import axios from "axios";
import { toast } from "../components/Toast";
import { BASE_URL, STORAGE_KEYS } from "../config/api.config";

/* ─── Validation Rules ─── */
const RULES = {
  stateName: {
    required: true,
    minLen: 2,
    maxLen: 50,
    pattern: /^[a-zA-Z\s]+$/,
    patternMsg: "Only letters and spaces allowed",
  },
  stateCode: {
    required: true,
    minLen: 2,
    maxLen: 5,
    pattern: /^[A-Z]+$/,
    patternMsg: "Only uppercase letters allowed",
  },
};

const validate = (field, value) => {
  const r = RULES[field];
  if (!r) return "";
  const v = typeof value === "string" ? value.trim() : String(value ?? "").trim();
  if (r.required && !v) return "This field is required";
  if (!v && !r.required) return "";
  if (r.minLen && v.length < r.minLen) return `Minimum ${r.minLen} characters`;
  if (r.maxLen && v.length > r.maxLen) return `Maximum ${r.maxLen} characters`;
  if (r.pattern && !r.pattern.test(v)) return r.patternMsg;
  return "";
};

const FieldError = ({ msg }) =>
  msg ? (
    <span className="field-err">
      <FaExclamationCircle size={10} /> {msg}
    </span>
  ) : null;

const State = () => {
  const [view, setView] = useState("list");
  const [editMode, setEditMode] = useState(false);
  const [selectedState, setSelectedState] = useState(null);

  const [states, setStates] = useState([]);
  const [countries, setCountries] = useState([]);
  const [loading, setLoading] = useState(false);
  const [countriesLoading, setCountriesLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [statusUpdating, setStatusUpdating] = useState(false);

  const [page, setPage] = useState(0);
  const [rowsPerPage] = useState(5);
  const [searchName, setSearchName] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedCountryFilter, setSelectedCountryFilter] = useState("");

  const [showStatusModal, setShowStatusModal] = useState(false);
  const [statusAction, setStatusAction] = useState({ id: null, newStatus: null, name: "" });

  const [formData, setFormData] = useState({
    stateName: "",
    stateCode: "",
    countryId: ""
  });
  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});

  // ============================================
  // AUTH HELPERS
  // ============================================
  const getAuthToken = () => localStorage.getItem(STORAGE_KEYS.JWT_TOKEN);
  const axiosConfig = {
    headers: {
      Authorization: `Bearer ${getAuthToken()}`,
      "Content-Type": "application/json",
    }
  };

  const ensureToken = () => {
    if (!getAuthToken()) {
      toast.error("Authentication Required", "Please login to continue");
      return false;
    }
    return true;
  };

  // ─── SEARCH DEBOUNCE ───
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchName);
      setPage(0);
    }, 500);
    return () => clearTimeout(t);
  }, [searchName]);

  // ─── RESET PAGE ON COUNTRY FILTER CHANGE ───
  useEffect(() => { setPage(0); }, [selectedCountryFilter]);

  // ============================================
  // NORMALIZE STATE ROW
  // ============================================
  const normalizeState = (item) => {
    const isActive =
      String(item.status ?? '').toLowerCase() === 'y' ||
      item.status === true;

    return {
      id: item.id,
      stateName: item.stateName || item.statename || '',
      stateCode: item.stateCode || item.statecode || '',
      countryId: item.countryId ?? null,
      countryName: item.countryName || item.countryname || '—',
      status: isActive ? 'y' : 'n',
      createdBy: item.lastChangeBy || '—',
      modifiedDate: item.lastChangeAt || null,
    };
  };

  // ============================================
  // FETCH ALL STATES
  // ============================================
  const fetchStates = useCallback(async () => {
    if (!ensureToken()) return;
    setLoading(true);
    try {
      const res = await axios.get(
        `${BASE_URL}/api/recuirment/getAllState`,
        axiosConfig
      );
      const list = Array.isArray(res.data) ? res.data : (res.data?.response || []);
      setStates(list.map(normalizeState));
    } catch (err) {
      console.error('🔴 [fetchStates] error:', err);
      toast.error('Error', err.response?.data?.message || 'Failed to load states');
      setStates([]);
    } finally {
      setLoading(false);
    }
  }, []);

  // ============================================
  // FETCH COUNTRIES
  // ============================================
  const fetchCountries = useCallback(async () => {
    if (!ensureToken()) return;
    setCountriesLoading(true);
    try {
      const res = await axios.get(
        `${BASE_URL}/api/recuirment/fetchallCountry`,
        axiosConfig
      );
      const list = Array.isArray(res.data) ? res.data : (res.data?.response || []);
      const mapped = list.map((c) => ({
        id: c.id,
        countryName: c.countryName || c.countryname || c.name || '',
        countryCode: c.countryCode || c.countrycode || c.code || '',
      }));
      setCountries(mapped);
    } catch (err) {
      console.error('🔴 [fetchCountries] error:', err);
      toast.error('Error', err.response?.data?.message || 'Failed to load countries');
      setCountries([]);
    } finally {
      setCountriesLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStates();
    fetchCountries();
  }, [fetchStates, fetchCountries]);

  // ============================================
  // FILTER BY COUNTRY (server-side)
  // ============================================
  const handleCountryFilterChange = async (countryId) => {
    setSelectedCountryFilter(countryId);
    setPage(0);

    if (!countryId) {
      await fetchStates();
      return;
    }
    if (!ensureToken()) return;

    setLoading(true);
    try {
      const res = await axios.get(
        `${BASE_URL}/api/recuirment/getStateByCountryId/${countryId}`,
        axiosConfig
      );
      const list = Array.isArray(res.data) ? res.data : (res.data?.response || []);
      setStates(list.map(normalizeState));
    } catch (err) {
      console.error('🔴 [getStateByCountryId] error:', err);
      toast.warning('Error', 'Unable to load states for selected country');
    } finally {
      setLoading(false);
    }
  };

  // ============================================
  // FORM HANDLERS
  // ============================================
  const handleChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (touched[field]) {
      if (field === "countryId") {
        setErrors((prev) => ({ ...prev, countryId: value ? "" : "Please select a country" }));
      } else {
        setErrors((prev) => ({ ...prev, [field]: validate(field, value) }));
      }
    }
  };

  const handleBlur = (field) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    if (field === "countryId") {
      setErrors((prev) => ({ ...prev, countryId: formData.countryId ? "" : "Please select a country" }));
    } else {
      setErrors((prev) => ({ ...prev, [field]: validate(field, formData[field]) }));
    }
  };

  const resetForm = () => {
    setFormData({ stateName: "", stateCode: "", countryId: "" });
    setErrors({});
    setTouched({});
    setEditMode(false);
    setSelectedState(null);
  };

  // ============================================
  // VALIDATE ENTIRE FORM
  // ============================================
  const validateForm = () => {
    const newErrors = {
      stateName: validate('stateName', formData.stateName),
      stateCode: validate('stateCode', formData.stateCode),
      countryId: formData.countryId ? "" : "Please select a country",
    };
    setErrors(newErrors);
    setTouched({ stateName: true, stateCode: true, countryId: true });
    return !newErrors.stateName && !newErrors.stateCode && !newErrors.countryId;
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
      const payload = {
        id: editMode ? selectedState.id : 0,
        statecode: formData.stateCode.trim().toUpperCase(),
        statename: formData.stateName.trim(),
        countryId: Number(formData.countryId),
        status: editMode ? (selectedState.status || 'y') : 'y',
      };

      let res;
      if (editMode) {
        res = await axios.put(
          `${BASE_URL}/api/recuirment/updateById/${selectedState.id}`,
          payload,
          axiosConfig
        );
      } else {
        res = await axios.post(
          `${BASE_URL}/api/recuirment/saveState`,
          payload,
          axiosConfig
        );
      }

      if (res.status === 200 || res.status === 201) {
        toast.success(
          'Success',
          editMode ? 'State updated successfully' : 'State created successfully'
        );
        resetForm();
        setView('list');
        setPage(0);

        if (selectedCountryFilter) {
          await handleCountryFilterChange(selectedCountryFilter);
        } else {
          await fetchStates();
        }
      } else {
        throw new Error(res.data?.message || 'Operation failed');
      }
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

  const handleEdit = (state) => {
    if (state.status !== "y") {
      toast.warning("Inactive", "Cannot edit an inactive state");
      return;
    }
    setFormData({
      stateName: state.stateName || "",
      stateCode: state.stateCode || "",
      countryId: state.countryId ? String(state.countryId) : "",
    });
    setSelectedState(state);
    setEditMode(true);
    setView("form");
  };

  // ============================================
  // STATUS TOGGLE
  // ============================================
  const handleStatusToggle = (id, currentStatus, name) => {
    const newStatus = currentStatus === "y" ? "n" : "y";
    setStatusAction({ id, newStatus, name });
    setShowStatusModal(true);
  };

  const confirmStatusChange = async () => {
    const { id, newStatus, name } = statusAction;
    if (!ensureToken()) return;

    setStatusUpdating(true);
    try {
      const res = await axios.put(
        `${BASE_URL}/api/recuirment/updateStateStatus/${id}`,
        { status: newStatus },
        axiosConfig
      );

      if (res.status === 200 || res.status === 201 || res.status === 204) {
        setStates((prev) =>
          prev.map((s) => (s.id === id ? { ...s, status: newStatus } : s))
        );
        toast.success(
          "Status Updated",
          `${name} is now ${newStatus === "y" ? "Active" : "Inactive"}`
        );
        setShowStatusModal(false);
        setStatusAction({ id: null, newStatus: null, name: "" });

        if (selectedCountryFilter) {
          await handleCountryFilterChange(selectedCountryFilter);
        } else {
          await fetchStates();
        }
      } else {
        throw new Error(res.data?.message || "Failed to update status");
      }
    } catch (err) {
      console.error("🔴 [updateStateStatus] error:", err);
      toast.error(
        "Error",
        err.response?.data?.message || err.message || "Failed to update status"
      );
    } finally {
      setStatusUpdating(false);
    }
  };

  // ============================================
  // FILTER (search only) + SORT
  // ============================================
  const filteredStates = states
    .filter((s) => {
      const q = debouncedSearch.trim().toLowerCase();
      if (!q) return true;
      return (
        String(s.stateName || "").toLowerCase().includes(q) ||
        String(s.stateCode || "").toLowerCase().includes(q) ||
        String(s.countryName || "").toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      if (a.status === "y" && b.status === "n") return -1;
      if (a.status === "n" && b.status === "y") return 1;
      return 0;
    });

  const totalItems = filteredStates.length;
  const totalPages = Math.ceil(totalItems / rowsPerPage);
  const startIndex = page * rowsPerPage;
  const currentStates = filteredStates.slice(startIndex, startIndex + rowsPerPage);

  useEffect(() => {
    if (totalPages > 0 && page >= totalPages) {
      setPage(totalPages - 1);
    }
  }, [page, totalPages]);

  const getPaginationRange = () => {
    const delta = 2;
    const range = [];
    const left = Math.max(0, page - delta);
    const right = Math.min(totalPages - 1, page + delta);
    if (left > 0) {
      range.push(0);
      if (left > 1) range.push("...");
    }
    for (let i = left; i <= right; i++) range.push(i);
    if (right < totalPages - 1) {
      if (right < totalPages - 2) range.push("...");
      range.push(totalPages - 1);
    }
    return range;
  };

  const isFieldOk = (f) => touched[f] && !errors[f] && String(formData[f] ?? '').trim();
  const isFieldErr = (f) => touched[f] && !!errors[f];

  return (
    <>
      <div className="emp-root">
        {/* Header */}
        <div className="emp-header" style={view === "form" ? { justifyContent: "space-between" } : {}}>
          {view === "form" ? (
            <>
              <div>
                <h1 className="emp-title">{editMode ? "Edit State" : "Add State"}</h1>
                <p className="emp-subtitle">
                  {editMode ? "Update state information" : "Enter new state details"}
                </p>
              </div>
              <button
                className="emp-back-btn"
                onClick={() => { resetForm(); setView("list"); }}
              >
                <FaArrowLeft size={12} /> Back
              </button>
            </>
          ) : (
            <>
              <div className="emp-header-left">
                <div>
                  <h1 className="emp-title">State Directory</h1>
                  <p className="emp-subtitle">{totalItems} total states</p>
                </div>
              </div>
              <button
                className="emp-add-btn"
                onClick={() => { resetForm(); setView("form"); }}
              >
                <FaUserPlus size={13} /> Add State
              </button>
            </>
          )}
        </div>

        {/* LIST VIEW */}
        {view === "list" ? (
          <>
            <div className="emp-search-bar">
              <div className="emp-search-wrap">
                <FaSearch className="emp-search-icon" size={12} />
                <input
                  className="emp-search-input"
                  type="text"
                  placeholder="Search by state name, code or country…"
                  value={searchName}
                  onChange={(e) => setSearchName(e.target.value)}
                />
                {searchName && (
                  <button className="emp-search-clear" onClick={() => setSearchName("")}>
                    <FaTimes size={11} />
                  </button>
                )}
              </div>

              <div style={{ marginLeft: "10px", minWidth: "220px" }}>
                <select
                  value={selectedCountryFilter}
                  onChange={(e) => handleCountryFilterChange(e.target.value)}
                  disabled={countriesLoading || loading}
                  style={{
                    width: "100%", padding: "8px 10px",
                    border: "1px solid #d1d5db", borderRadius: "6px",
                    fontSize: "13px", backgroundColor: "#fff",
                  }}
                >
                  <option value="">{countriesLoading ? "Loading countries…" : "All Countries"}</option>
                  {countries.map((country) => (
                    <option key={country.id} value={country.id}>
                      {country.countryName}{country.countryCode ? ` (${country.countryCode})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="emp-table-card">
              <div className="emp-table-wrap">
                <table className="emp-table">
                  <thead>
                    <tr>
                      <th style={{ width: 44 }}>#</th>
                      <th>State Code</th>
                      <th>State Name</th>
                      <th>Country</th>
                      <th style={{ width: 80 }}>Status</th>
                      <th style={{ width: 100, textAlign: "center" }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <tr>
                        <td colSpan="6" className="emp-empty">
                          <span className="emp-spinner" style={{ marginRight: 8, display: "inline-block", verticalAlign: "middle" }} />
                          Loading states…
                        </td>
                      </tr>
                    ) : currentStates.length > 0 ? (
                      currentStates.map((state, idx) => (
                        <tr key={state.id} className="emp-row">
                          <td className="emp-sno">{startIndex + idx + 1}</td>
                          <td><div>{state.stateCode || "—"}</div></td>
                          <td><div className="emp-name">{state.stateName || "—"}</div></td>
                          <td>{state.countryName || "—"}</td>
                          <td>
                            <div
                              onClick={() => handleStatusToggle(state.id, state.status, state.stateName)}
                              style={{ display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }}
                            >
                              <div style={{
                                width: "28px", height: "16px", borderRadius: "50px",
                                backgroundColor: state.status === "y" ? "var(--accent-indigo)" : "var(--border-medium)",
                                position: "relative", transition: "0.2s",
                              }}>
                                <div style={{
                                  width: "12px", height: "12px", borderRadius: "50%",
                                  backgroundColor: "white", position: "absolute", top: "2px",
                                  left: state.status === "y" ? "14px" : "2px",
                                  transition: "0.2s", boxShadow: "0 1px 2px rgba(0,0,0,0.2)",
                                }} />
                              </div>
                              <span style={{
                                fontSize: "11px", fontWeight: "500",
                                color: state.status === "y" ? "var(--accent-indigo)" : "var(--text-muted)",
                              }}>
                                {state.status === "y" ? "Active" : "Inactive"}
                              </span>
                            </div>
                          </td>
                          <td>
                            <div className="emp-actions" style={{ display: "flex", gap: "4px", justifyContent: "center" }}>
                              <button
                                className="emp-act emp-act--edit"
                                onClick={() => handleEdit(state)}
                                title={state.status !== "y" ? "Cannot edit inactive state" : "Edit"}
                                style={{ opacity: state.status !== "y" ? 0.5 : 1 }}
                                disabled={state.status !== "y"}
                              >
                                <FaEdit size={12} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan="6" className="emp-empty">No states found</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {totalItems > 0 && (
                <div className="emp-pagination" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                    <span className="emp-page-info">
                      Showing {startIndex + 1}–{Math.min(startIndex + rowsPerPage, totalItems)} of {totalItems} states
                    </span>
                  </div>
                  <div className="emp-page-controls">
                    <button className="emp-page-btn" disabled={page === 0} onClick={() => setPage(page - 1)}>← Prev</button>
                    {getPaginationRange().map((pg, i) =>
                      pg === "..." ? (
                        <span key={`dots-${i}`} className="emp-page-dots">…</span>
                      ) : (
                        <button key={pg} className={`emp-page-num ${pg === page ? "active" : ""}`} onClick={() => setPage(pg)}>
                          {pg + 1}
                        </button>
                      )
                    )}
                    <button className="emp-page-btn" disabled={page + 1 >= totalPages} onClick={() => setPage(page + 1)}>Next →</button>
                  </div>
                </div>
              )}
            </div>
          </>
        ) : (
          /* ─── FORM VIEW ─── */
          <div className="emp-form-wrap">
            <form onSubmit={handleSubmit} noValidate className="emp-form-compact">
              <div className="emp-form-section-compact">
                <div className="emp-section-label">State Information</div>
                <div className="emp-form-grid-2col" style={{ gridTemplateColumns: "1fr 1fr" }}>
                  {/* State Name */}
                  <div className={`emp-field-compact ${isFieldErr('stateName') ? 'has-error' : ''} ${isFieldOk('stateName') ? 'has-ok' : ''}`}>
                    <div className="emp-label-row">
                      <label>State Name <span className="req">*</span></label>
                    </div>
                    <input
                      type="text"
                      placeholder="e.g., Maharashtra"
                      value={formData.stateName}
                      maxLength={50}
                      onChange={(e) => handleChange('stateName', e.target.value)}
                      onBlur={() => handleBlur('stateName')}
                    />
                    <FieldError msg={errors.stateName} />
                  </div>

                  {/* State Code */}
                  <div className={`emp-field-compact ${isFieldErr('stateCode') ? 'has-error' : ''} ${isFieldOk('stateCode') ? 'has-ok' : ''}`}>
                    <div className="emp-label-row">
                      <label>State Code <span className="req">*</span></label>
                    </div>
                    <input
                      type="text"
                      placeholder="e.g., MH"
                      value={formData.stateCode}
                      maxLength={5}
                      onChange={(e) => handleChange('stateCode', e.target.value.toUpperCase())}
                      onBlur={() => handleBlur('stateCode')}
                      style={{ textTransform: 'uppercase' }}
                    />
                    <FieldError msg={errors.stateCode} />
                  </div>
                </div>

                {/* Country - Full width */}
                <div className="emp-form-grid-2col" style={{ gridTemplateColumns: "1fr 1fr" }}>
                  <div style={{ marginTop: "5px" }}>
                    <div className={`emp-field-compact ${isFieldErr('countryId') ? 'has-error' : ''} ${isFieldOk('countryId') ? 'has-ok' : ''}`}>
                      <div className="emp-label-row">
                        <label>Country <span className="req">*</span></label>
                      </div>
                      <select
                        value={formData.countryId}
                        onChange={(e) => handleChange('countryId', e.target.value)}
                        onBlur={() => handleBlur('countryId')}
                        disabled={countriesLoading}
                        style={{
                          width: "100%", padding: "8px 10px",
                          border: "1px solid #d1d5db", borderRadius: "6px",
                          fontSize: "13px", backgroundColor: "#fff",
                        }}
                      >
                        <option value="">{countriesLoading ? "Loading countries…" : "Select Country"}</option>
                        {countries.map((country) => (
                          <option key={country.id} value={country.id}>
                            {country.countryName}{country.countryCode ? ` (${country.countryCode})` : ''}
                          </option>
                        ))}
                      </select>
                      <FieldError msg={errors.countryId} />
                    </div>
                  </div>
                </div>
              </div>

              {/* Form Actions */}
              <div className="emp-form-actions">
                <button type="button" className="emp-cancel-btn" onClick={() => { resetForm(); setView('list'); }}>
                  Cancel
                </button>
                <button type="submit" className="emp-add-btn" disabled={submitting} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  {submitting
                    ? <><span className="emp-spinner" /> {editMode ? 'Updating…' : 'Creating…'}</>
                    : <><FaSave size={12} /> {editMode ? 'Update State' : 'Create State'}</>
                  }
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Status Confirmation Modal */}
        {showStatusModal && (
          <div
            className="emp-modal-overlay"
            onClick={() => !statusUpdating && setShowStatusModal(false)}
          >
            <div className="emp-modal" onClick={(e) => e.stopPropagation()}>
              <div className="emp-modal-icon">{statusAction.newStatus === "y" ? "✅" : "⛔"}</div>
              <h3 className="emp-modal-title">Confirm Status Change</h3>
              <p className="emp-modal-body">
                Are you sure you want to <strong>{statusAction.newStatus === "y" ? "activate" : "deactivate"}</strong>{" "}
                <strong>{statusAction.name}</strong>?
              </p>
              <p className="emp-modal-warn">
                {statusAction.newStatus === "n"
                  ? "Inactive states cannot be edited until reactivated."
                  : "Active states will be available for selection."}
              </p>
              <div className="emp-modal-actions">
                <button
                  className="emp-modal-cancel"
                  onClick={() => setShowStatusModal(false)}
                  disabled={statusUpdating}
                >
                  Cancel
                </button>
                <button
                  className="emp-modal-confirm"
                  onClick={confirmStatusChange}
                  disabled={statusUpdating}
                  style={{ opacity: statusUpdating ? 0.6 : 1, cursor: statusUpdating ? "not-allowed" : "pointer" }}
                >
                  {statusUpdating ? "Updating…" : "Confirm"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
};

export default State;