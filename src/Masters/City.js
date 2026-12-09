import { useState, useEffect, useCallback, useMemo } from "react";
import {
  FaSearch, FaEdit, FaArrowLeft, FaSave, FaExclamationCircle,
  FaUserPlus, FaTimes
} from "react-icons/fa";
import axios from 'axios';
import { toast } from '../components/Toast';
import { BASE_URL, STORAGE_KEYS } from '../config/api.config';

/* ─── Validation Rules ─── */
const RULES = {
  cityName: {
    required: true,
    minLen: 2,
    maxLen: 50,
    pattern: /^[a-zA-Z\s]+$/,
    patternMsg: "Only letters and spaces allowed",
  },
  cityCode: {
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

const City = () => {
  const [view, setView] = useState("list");
  const [editMode, setEditMode] = useState(false);
  const [selectedCity, setSelectedCity] = useState(null);

  const [cities, setCities] = useState([]);
  const [states, setStates] = useState([]);
  const [loading, setLoading] = useState(false);
  const [statesLoading, setStatesLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [statusUpdating, setStatusUpdating] = useState(false);

  const [page, setPage] = useState(0);
  const [rowsPerPage] = useState(5);
  const [searchName, setSearchName] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedStateFilter, setSelectedStateFilter] = useState("");

  const [showStatusModal, setShowStatusModal] = useState(false);
  const [statusAction, setStatusAction] = useState({ id: null, newStatus: null, name: "" });

  const [formData, setFormData] = useState({ cityName: "", cityCode: "", stateId: "" });
  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});

  // ============================================
  // AUTH HELPERS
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
  // STATE LOOKUP MAP (id -> stateName)
  // ============================================
  const stateNameById = useMemo(() => {
    const map = {};
    states.forEach((s) => { map[s.id] = s.name; });
    return map;
  }, [states]);

  // ============================================
  // FETCH STATES
  // ============================================
  const fetchStates = useCallback(async () => {
    if (!ensureToken()) return;
    setStatesLoading(true);
    try {
      const res = await axios.get(
        `${BASE_URL}/api/recuirment/getAllState`,
        axiosConfig
      );
      const list = Array.isArray(res.data) ? res.data : (res.data?.response || []);
      const mapped = list.map((s) => ({
        id: s.id,
        name: s.stateName || s.name || '',
        code: s.stateCode || s.code || '',
      }));
      setStates(mapped);
    } catch (err) {
      console.error('🔴 [fetchStates] error:', err);
      toast.error('Error', err.response?.data?.message || 'Failed to load states');
      setStates([]);
    } finally {
      setStatesLoading(false);
    }
  }, []);

  // ============================================
  // FETCH CITIES (with state-name join)
  // ============================================
  const fetchCities = useCallback(async () => {
    if (!ensureToken()) return;
    setLoading(true);
    try {
      const res = await axios.get(
        `${BASE_URL}/api/recuirment/getAllCity`,
        axiosConfig
      );
      const list = Array.isArray(res.data) ? res.data : (res.data?.response || []);

      const mapped = list.map((item) => {
        const isActive =
          String(item.status ?? '').toLowerCase() === 'y' ||
          item.status === true;

        return {
          id: item.id,
          cityName: item.cityName || '',
          cityCode: item.cityCode || '',
          stateId: item.stateId ?? null,
          stateName: item.stateName || stateNameById[item.stateId] || '—',
          status: isActive ? 'y' : 'n',
          createdBy: item.lastChangeBy || '—',
          modifiedDate: item.lastChangeAt || null,
        };
      });

      setCities(mapped);
    } catch (err) {
      console.error('🔴 [fetchCities] error:', err);
      toast.error('Error', err.response?.data?.message || 'Failed to fetch cities');
      setCities([]);
    } finally {
      setLoading(false);
    }
  }, [stateNameById]);

  // ─── INITIAL LOAD ───
  useEffect(() => { fetchStates(); }, [fetchStates]);
  useEffect(() => { fetchCities(); }, [fetchCities]);

  // ─── SEARCH DEBOUNCE ───
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchName);
      setPage(0);
    }, 500);
    return () => clearTimeout(t);
  }, [searchName]);

  // ============================================
  // FILTER BY STATE
  // ============================================
  const handleStateFilterChange = async (stateId) => {
    setSelectedStateFilter(stateId);
    setPage(0);
    if (!stateId) {
      await fetchCities();
      return;
    }
    if (!ensureToken()) return;
    setLoading(true);
    try {
      const res = await axios.get(
        `${BASE_URL}/api/recuirment/getCityByStateId/${stateId}`,
        axiosConfig
      );
      const list = Array.isArray(res.data) ? res.data : (res.data?.response || []);
      const mapped = list.map((item) => {
        const isActive =
          String(item.status ?? '').toLowerCase() === 'y' ||
          item.status === true;
        return {
          id: item.id,
          cityName: item.cityName || '',
          cityCode: item.cityCode || '',
          stateId: item.stateId ?? null,
          stateName: item.stateName || stateNameById[item.stateId] || '—',
          status: isActive ? 'y' : 'n',
          createdBy: item.lastChangeBy || '—',
          modifiedDate: item.lastChangeAt || null,
        };
      });
      setCities(mapped);
    } catch (err) {
      console.error('🔴 [getCityByStateId] error:', err);
      toast.warning('Error', 'Unable to load cities for selected state');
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
      if (field === "stateId") {
        setErrors((prev) => ({ ...prev, stateId: value ? "" : "Please select a state" }));
      } else {
        setErrors((prev) => ({ ...prev, [field]: validate(field, value) }));
      }
    }
  };

  const handleBlur = (field) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    if (field === "stateId") {
      setErrors((prev) => ({ ...prev, stateId: formData.stateId ? "" : "Please select a state" }));
    } else {
      setErrors((prev) => ({ ...prev, [field]: validate(field, formData[field]) }));
    }
  };

  const resetForm = () => {
    setFormData({ cityName: "", cityCode: "", stateId: "" });
    setErrors({});
    setTouched({});
    setEditMode(false);
    setSelectedCity(null);
  };

  // ============================================
  // VALIDATE ENTIRE FORM
  // ============================================
  const validateForm = () => {
    const newErrors = {
      cityName: validate('cityName', formData.cityName),
      cityCode: validate('cityCode', formData.cityCode),
      stateId: formData.stateId ? "" : "Please select a state",
    };
    setErrors(newErrors);
    setTouched({ cityName: true, cityCode: true, stateId: true });
    return !newErrors.cityName && !newErrors.cityCode && !newErrors.stateId;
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
        id: selectedCity ? selectedCity.id : 0,
        cityName: formData.cityName.trim(),
        cityCode: formData.cityCode.trim().toUpperCase(),
        status: selectedCity ? (selectedCity.status || 'y') : 'y',
        stateId: Number(formData.stateId),
      };

      let res;
      if (selectedCity) {
        res = await axios.put(
          `${BASE_URL}/api/recuirment/updateCityById/${selectedCity.id}`,
          payload,
          axiosConfig
        );
      } else {
        res = await axios.post(
          `${BASE_URL}/api/recuirment/saveCity`,
          payload,
          axiosConfig
        );
      }

      if (res.status === 200 || res.status === 201) {
        toast.success(
          'Success',
          selectedCity ? 'City updated successfully' : 'City created successfully'
        );
        resetForm();
        setView('list');
        setPage(0);
        await fetchCities();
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

  const handleEdit = (city) => {
    if (city.status !== "y") {
      toast.warning("Inactive", "Cannot edit an inactive city");
      return;
    }
    setFormData({
      cityName: city.cityName || "",
      cityCode: city.cityCode || "",
      stateId: city.stateId ? String(city.stateId) : "",
    });
    setSelectedCity(city);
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
        `${BASE_URL}/api/recuirment/updateCityStatus/${id}`,
        { status: newStatus },
        axiosConfig
      );

      if (res.status === 200 || res.status === 201 || res.status === 204) {
        setCities((prev) =>
          prev.map((c) => (c.id === id ? { ...c, status: newStatus } : c))
        );
        toast.success(
          "Status Updated",
          `${name} is now ${newStatus === "y" ? "Active" : "Inactive"}`
        );
        setShowStatusModal(false);
        setStatusAction({ id: null, newStatus: null, name: "" });
      } else {
        throw new Error(res.data?.message || "Failed to update status");
      }
    } catch (err) {
      console.error("🔴 [updateCityStatus] error:", err);
      toast.error(
        "Error",
        err.response?.data?.message || err.message || "Failed to update status"
      );
    } finally {
      setStatusUpdating(false);
    }
  };

  // ============================================
  // FILTER + SORT
  // ============================================
  const filteredCities = cities
    .filter((c) => {
      const q = debouncedSearch.trim().toLowerCase();
      if (!q) return true;
      return (
        String(c.cityName || "").toLowerCase().includes(q) ||
        String(c.cityCode || "").toLowerCase().includes(q) ||
        String(c.stateName || "").toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      if (a.status === "y" && b.status === "n") return -1;
      if (a.status === "n" && b.status === "y") return 1;
      return 0;
    });

  const totalItems = filteredCities.length;
  const totalPages = Math.ceil(totalItems / rowsPerPage);
  const startIndex = page * rowsPerPage;
  const currentCities = filteredCities.slice(startIndex, startIndex + rowsPerPage);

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

  const isFieldOk = (f) => touched[f] && !errors[f] && formData[f]?.toString().trim();
  const isFieldErr = (f) => touched[f] && !!errors[f];

  return (
    <>
      <div className="emp-root">
        {/* Header */}
        <div className="emp-header" style={view === "form" ? { justifyContent: "space-between" } : {}}>
          {view === "form" ? (
            <>
              <div>
                <h1 className="emp-title">{editMode ? "Edit City" : "Add City"}</h1>
                <p className="emp-subtitle">
                  {editMode ? "Update city information" : "Enter new city details"}
                </p>
              </div>
              <button className="emp-back-btn" onClick={() => { resetForm(); setView("list"); }}>
                <FaArrowLeft size={12} /> Back
              </button>
            </>
          ) : (
            <>
              <div className="emp-header-left">
                <div>
                  <h1 className="emp-title">City Directory</h1>
                  <p className="emp-subtitle">{totalItems} total cities</p>
                </div>
              </div>
              <button className="emp-add-btn" onClick={() => { resetForm(); setView("form"); }}>
                <FaUserPlus size={13} /> Add City
              </button>
            </>
          )}
        </div>

        {view === "list" ? (
          <>
            <div className="emp-search-bar">
              <div className="emp-search-wrap">
                <FaSearch className="emp-search-icon" size={12} />
                <input
                  className="emp-search-input"
                  type="text"
                  placeholder="Search by city name, code or state…"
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
                  value={selectedStateFilter}
                  onChange={(e) => handleStateFilterChange(e.target.value)}
                  disabled={statesLoading}
                  style={{
                    width: "100%", padding: "8px 10px",
                    border: "1px solid #d1d5db", borderRadius: "6px",
                    fontSize: "13px", backgroundColor: "#fff",
                  }}
                >
                  <option value="">{statesLoading ? "Loading states…" : "All States"}</option>
                  {states.map((state) => (
                    <option key={state.id} value={state.id}>
                      {state.name}{state.code ? ` (${state.code})` : ''}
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
                      <th>City Code</th>
                      <th>City Name</th>
                      <th>State</th>
                      <th style={{ width: 80 }}>Status</th>
                      <th style={{ width: 100, textAlign: "center" }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <tr>
                        <td colSpan="6" className="emp-empty">
                          <span className="emp-spinner" style={{ marginRight: 8, display: "inline-block", verticalAlign: "middle" }} />
                          Loading cities…
                        </td>
                      </tr>
                    ) : currentCities.length > 0 ? (
                      currentCities.map((city, idx) => (
                        <tr key={city.id} className="emp-row">
                          <td className="emp-sno">{startIndex + idx + 1}</td>
                          <td><div>{city.cityCode || "—"}</div></td>
                          <td><div className="emp-name">{city.cityName || "—"}</div></td>
                          <td>{city.stateName || "—"}</td>
                          <td>
                            <div
                              onClick={() => handleStatusToggle(city.id, city.status, city.cityName)}
                              style={{ display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }}
                            >
                              <div style={{
                                width: "28px", height: "16px", borderRadius: "50px",
                                backgroundColor: city.status === "y" ? "var(--accent-indigo)" : "var(--border-medium)",
                                position: "relative", transition: "0.2s",
                              }}>
                                <div style={{
                                  width: "12px", height: "12px", borderRadius: "50%",
                                  backgroundColor: "white", position: "absolute", top: "2px",
                                  left: city.status === "y" ? "14px" : "2px",
                                  transition: "0.2s", boxShadow: "0 1px 2px rgba(0,0,0,0.2)",
                                }} />
                              </div>
                              <span style={{
                                fontSize: "11px", fontWeight: "500",
                                color: city.status === "y" ? "var(--accent-indigo)" : "var(--text-muted)",
                              }}>
                                {city.status === "y" ? "Active" : "Inactive"}
                              </span>
                            </div>
                          </td>
                          <td>
                            <div className="emp-actions" style={{ display: "flex", gap: "4px", justifyContent: "center" }}>
                              <button
                                className="emp-act emp-act--edit"
                                onClick={() => handleEdit(city)}
                                title={city.status !== "y" ? "Cannot edit inactive city" : "Edit"}
                                style={{ opacity: city.status !== "y" ? 0.5 : 1 }}
                                disabled={city.status !== "y"}
                              >
                                <FaEdit size={12} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan="6" className="emp-empty">No cities found</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {totalItems > 0 && (
                <div className="emp-pagination" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                    <span className="emp-page-info">
                      Showing {startIndex + 1}–{Math.min(startIndex + rowsPerPage, totalItems)} of {totalItems} cities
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
          <div className="emp-form-wrap">
            <form onSubmit={handleSubmit} noValidate className="emp-form-compact">
              <div className="emp-form-section-compact">
                <div className="emp-section-label">City Information</div>

                <div className="emp-form-grid-2col" style={{ gridTemplateColumns: "1fr 1fr" }}>
                  <div className={`emp-field-compact ${isFieldErr('cityName') ? 'has-error' : ''} ${isFieldOk('cityName') ? 'has-ok' : ''}`}>
                    <div className="emp-label-row">
                      <label>City Name <span className="req">*</span></label>
                    </div>
                    <input
                      type="text"
                      placeholder="e.g., Mumbai"
                      value={formData.cityName}
                      maxLength={50}
                      onChange={(e) => handleChange('cityName', e.target.value)}
                      onBlur={() => handleBlur('cityName')}
                    />
                    <FieldError msg={errors.cityName} />
                  </div>

                  <div className={`emp-field-compact ${isFieldErr('cityCode') ? 'has-error' : ''} ${isFieldOk('cityCode') ? 'has-ok' : ''}`}>
                    <div className="emp-label-row">
                      <label>City Code <span className="req">*</span></label>
                    </div>
                    <input
                      type="text"
                      placeholder="e.g., BOM"
                      value={formData.cityCode}
                      maxLength={5}
                      onChange={(e) => handleChange('cityCode', e.target.value.toUpperCase())}
                      onBlur={() => handleBlur('cityCode')}
                      style={{ textTransform: 'uppercase' }}
                    />
                    <FieldError msg={errors.cityCode} />
                  </div>
                </div>

                <div className="emp-form-grid-2col" style={{ gridTemplateColumns: "1fr 1fr", marginTop: "12px" }}>
                  <div className={`emp-field-compact ${isFieldErr('stateId') ? 'has-error' : ''} ${isFieldOk('stateId') ? 'has-ok' : ''}`}>
                    <div className="emp-label-row">
                      <label>State <span className="req">*</span></label>
                    </div>
                    <select
                      value={formData.stateId}
                      onChange={(e) => handleChange('stateId', e.target.value)}
                      onBlur={() => handleBlur('stateId')}
                      disabled={statesLoading}
                      style={{
                        width: "100%", padding: "8px 10px",
                        border: "1px solid #d1d5db", borderRadius: "6px",
                        fontSize: "13px", backgroundColor: "#fff",
                      }}
                    >
                      <option value="">{statesLoading ? "Loading states…" : "Select State"}</option>
                      {states.map((state) => (
                        <option key={state.id} value={state.id}>
                          {state.name}{state.code ? ` (${state.code})` : ''}
                        </option>
                      ))}
                    </select>
                    <FieldError msg={errors.stateId} />
                  </div>
                </div>
              </div>

              <div className="emp-form-actions">
                <button type="button" className="emp-cancel-btn" onClick={() => { resetForm(); setView('list'); }}>
                  Cancel
                </button>
                <button type="submit" className="emp-add-btn" disabled={submitting} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  {submitting
                    ? <><span className="emp-spinner" /> {editMode ? 'Updating…' : 'Creating…'}</>
                    : <><FaSave size={12} /> {editMode ? 'Update City' : 'Create City'}</>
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
                  ? "Inactive cities cannot be edited until reactivated."
                  : "Active cities will be available for selection."}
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

export default City;