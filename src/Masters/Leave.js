import { useState, useEffect, useCallback } from "react";
import {
  FaSearch, FaEdit, FaTrash, FaArrowLeft, FaSave, FaExclamationCircle,
  FaUserPlus, FaTimes
} from "react-icons/fa";
import axios from "axios";
import { toast } from "../components/Toast";
import LoadingSpinner from "../components/LoadingSpinner";
import { BASE_URL, API_ENDPOINTS, STORAGE_KEYS } from "../config/api.config";

const STANDARD_LEAVE_TYPES = [
  { value: "CASUAL", label: "Casual Leave", defaultMaxDays: 12 },
  { value: "SICK", label: "Sick Leave", defaultMaxDays: 10 },
  { value: "EARNED", label: "Earned Leave", defaultMaxDays: 15 },
  { value: "ANNUAL", label: "Annual Leave", defaultMaxDays: 18 },
  { value: "MATERNITY", label: "Maternity Leave", defaultMaxDays: 180 },
  { value: "PATERNITY", label: "Paternity Leave", defaultMaxDays: 15 },
];

const CUSTOM_LEAVE_TYPE_OPTION = "__CUSTOM__";

/* ─── Validation Rules ─── */
const RULES = {
  name: {
    required: true,
    minLen: 2,
    maxLen: 50,
    pattern: /^[a-zA-Z\s_-]+$/,
    patternMsg: "Only letters, spaces, hyphens, and underscores allowed",
  },
  maxDaysPerYear: {
    required: true,
    min: 1,
    max: 365,
  },
};

const validate = (field, value) => {
  const r = RULES[field];
  if (!r) return "";
  const v = typeof value === "string" ? value.trim() : value;
  if (r.required && (v === undefined || v === null || v === "")) return "This field is required";
  if (field === "maxDaysPerYear") {
    const num = Number(v);
    if (isNaN(num) || !Number.isInteger(num)) return "Must be a whole number";
    if (r.min && num < r.min) return `Minimum ${r.min} day(s)`;
    if (r.max && num > r.max) return `Maximum ${r.max} day(s)`;
    return "";
  }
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

const CharCount = ({ value, max }) => {
  const len = (value || "").length;
  const warn = len > max * 0.85;
  return (
    <span className="char-count" style={{ color: warn ? "#f97316" : "#8b92b8" }}>
      {len}/{max}
    </span>
  );
};

const getAuthConfig = () => {
  const token = localStorage.getItem(STORAGE_KEYS.JWT_TOKEN);
  return {
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  };
};

const unwrapMessage = (body, fallback) => {
  if (body && Number(body.status) >= 400) {
    throw new Error(body.message || fallback);
  }
  return body?.message || fallback;
};

const LeaveTypes = () => {
  const [view, setView] = useState("list");
  const [editMode, setEditMode] = useState(false);
  const [selectedItem, setSelectedItem] = useState(null);

  const [leaveTypes, setLeaveTypes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [page, setPage] = useState(0);
  const [rowsPerPage] = useState(8);
  const [searchName, setSearchName] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  const [showStatusModal, setShowStatusModal] = useState(false);
  const [statusAction, setStatusAction] = useState({ id: null, newStatus: null, name: "" });
  const [statusUpdating, setStatusUpdating] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [selectedOption, setSelectedOption] = useState("");
  const [maxDaysManuallyEdited, setMaxDaysManuallyEdited] = useState(false);
  const [formData, setFormData] = useState({ name: "", maxDaysPerYear: 12 });
  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});

  const ensureToken = () => {
    const token = localStorage.getItem(STORAGE_KEYS.JWT_TOKEN);
    if (!token) {
      toast.error("Authentication Required", "Please login to continue");
      return false;
    }
    return true;
  };

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchName);
      setPage(0);
    }, 300);
    return () => clearTimeout(t);
  }, [searchName]);

  const normaliseLeaveTypes = (data) =>
    data.map((item) => ({
      id: item.id || item._id,
      name: item.name,
      maxDaysPerYear: item.maxDaysPerYear ?? 0,
      isActive: item.isActive === true,
    }));

  const fetchLeaveTypes = useCallback(async () => {
    if (!ensureToken()) return;
    setLoading(true);
    try {
      const res = await axios.get(`${BASE_URL}/api/leave-type?flag=0`, getAuthConfig());
      let dataArray = [];
      if (res.data?.status === 200 && Array.isArray(res.data.response)) {
        dataArray = res.data.response;
      } else if (Array.isArray(res.data)) {
        dataArray = res.data;
      }
      setLeaveTypes(normaliseLeaveTypes(dataArray));
    } catch (err) {
      console.error("Fetch error:", err);
      toast.error("Error", err.response?.data?.message || "Failed to fetch leave types");
      setLeaveTypes([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLeaveTypes();
  }, [fetchLeaveTypes]);

  const filteredItems = leaveTypes
    .filter((item) =>
      item.name?.toLowerCase().includes(debouncedSearch.toLowerCase())
    )
    .sort((a, b) => {
      if (a.isActive && !b.isActive) return -1;
      if (!a.isActive && b.isActive) return 1;
      return (a.id || 0) - (b.id || 0);
    });

  const totalItems = filteredItems.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / rowsPerPage));
  const safePage = Math.min(page, totalPages - 1);
  const startIndex = safePage * rowsPerPage;
  const currentItems = filteredItems.slice(startIndex, startIndex + rowsPerPage);

  const existingNamesUpper = new Set(
    leaveTypes
      .filter((lt) => !editMode || lt.id !== selectedItem?.id)
      .map((lt) => String(lt.name || "").trim().toUpperCase())
  );

  const handleChange = (field, value) => {
    if (field === "maxDaysPerYear") {
      setMaxDaysManuallyEdited(true);
    }
    const updated = { ...formData, [field]: value };
    setFormData(updated);
    if (touched[field]) {
      setErrors((prev) => ({ ...prev, [field]: validate(field, value) }));
    }
  };

  const handleDropdownSelect = (value) => {
    setSelectedOption(value);
    setTouched((prev) => ({ ...prev, name: true }));
    if (!value) {
      setFormData((prev) => ({ ...prev, name: "" }));
      setErrors((prev) => ({ ...prev, name: "Please select a leave type" }));
      return;
    }
    if (value === CUSTOM_LEAVE_TYPE_OPTION) {
      const nextName =
        editMode && selectedItem && !STANDARD_LEAVE_TYPES.some((s) => s.value === String(selectedItem.name).toUpperCase())
          ? selectedItem.name
          : "";
      setFormData((prev) => ({ ...prev, name: nextName }));
      setErrors((prev) => ({ ...prev, name: validate("name", nextName) }));
      return;
    }
    const standard = STANDARD_LEAVE_TYPES.find((s) => s.value === value);
    setFormData((prev) => ({
      ...prev,
      name: value,
      maxDaysPerYear:
        !editMode && !maxDaysManuallyEdited && standard
          ? standard.defaultMaxDays
          : prev.maxDaysPerYear,
    }));
    setErrors((prev) => ({ ...prev, name: "" }));
  };

  const handleBlur = (field) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    setErrors((prev) => ({ ...prev, [field]: validate(field, formData[field]) }));
  };

  const resetForm = () => {
    setSelectedOption("");
    setMaxDaysManuallyEdited(false);
    setFormData({ name: "", maxDaysPerYear: 12 });
    setErrors({});
    setTouched({});
    setEditMode(false);
    setSelectedItem(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!ensureToken()) return;

    const nameErr = selectedOption ? validate("name", formData.name) : "Please select a leave type";
    const maxErr = validate("maxDaysPerYear", formData.maxDaysPerYear);
    setTouched({ name: true, maxDaysPerYear: true });
    setErrors({ name: nameErr, maxDaysPerYear: maxErr });
    if (nameErr || maxErr) {
      toast.warning("Validation Error", "Please fix the highlighted fields");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        name: formData.name.trim().toUpperCase(),
        maxDaysPerYear: Number(formData.maxDaysPerYear),
        isActive: true,
      };

      if (editMode) {
        const existing = leaveTypes.find((lt) => lt.id === selectedItem.id);
        payload.isActive = existing ? existing.isActive : true;

        const res = await axios.put(`${BASE_URL}/api/leave-type/${selectedItem.id}`, payload, getAuthConfig());
        unwrapMessage(res.data, "Leave type updated");
        toast.success("Success", "Leave type updated");
      } else {
        const res = await axios.post(`${BASE_URL}/api/leave-type`, payload, getAuthConfig());
        unwrapMessage(res.data, "Leave type created");
        toast.success("Success", "Leave type created");
      }

      resetForm();
      setView("list");
      await fetchLeaveTypes();
    } catch (err) {
      console.error("Submit error:", err);
      toast.error("Error", err.response?.data?.message || err.message || "Failed to save leave type");
    } finally {
      setSubmitting(false);
    }
  };

  const handleEdit = (item) => {
    if (!item.isActive) {
      toast.warning("Inactive", "Cannot edit an inactive leave type");
      return;
    }
    const upper = String(item.name || "").trim().toUpperCase();
    const matchedStandard = STANDARD_LEAVE_TYPES.find((s) => s.value === upper);
    setSelectedOption(matchedStandard ? matchedStandard.value : CUSTOM_LEAVE_TYPE_OPTION);
    setMaxDaysManuallyEdited(true);
    setFormData({
      name: item.name || "",
      maxDaysPerYear: item.maxDaysPerYear > 0 ? item.maxDaysPerYear : 1,
    });
    setSelectedItem(item);
    setEditMode(true);
    setErrors({});
    setTouched({});
    setView("form");
  };

  const handleStatusToggle = (id, currentStatus, name) => {
    setStatusAction({ id, newStatus: !currentStatus, name });
    setShowStatusModal(true);
  };

  const confirmStatusChange = async () => {
    if (!ensureToken()) return;

    const { id, newStatus } = statusAction;
    setStatusUpdating(true);

    try {
      const url = API_ENDPOINTS.UPDATE_LEAVE_TYPE_STATUS
        ? API_ENDPOINTS.UPDATE_LEAVE_TYPE_STATUS(id, newStatus)
        : `${BASE_URL}/api/leave-type/${id}/status?active=${newStatus}`;
      const res = await axios.patch(url, {}, getAuthConfig());
      unwrapMessage(res.data, "Leave type status updated");
      toast.success("Updated", `Leave type ${newStatus ? "activated" : "deactivated"}`);

      setShowStatusModal(false);
      await fetchLeaveTypes();
    } catch (err) {
      console.error("Status update error:", err);
      if (err.response?.status === 401) {
        toast.error("Unauthorized", "Token expired. Please login again.");
      } else {
        toast.error("Error", err.response?.data?.message || err.message || "Failed to update status");
      }
    } finally {
      setStatusUpdating(false);
    }
  };

  const confirmDeleteLeaveType = async () => {
    if (!deleteTarget || !ensureToken()) return;
    setDeleting(true);
    try {
      const url = API_ENDPOINTS.DELETE_LEAVE_TYPE
        ? API_ENDPOINTS.DELETE_LEAVE_TYPE(deleteTarget.id)
        : `${BASE_URL}/api/leave-type/${deleteTarget.id}`;
      const res = await axios.delete(url, getAuthConfig());
      unwrapMessage(res.data, "Leave type deleted");
      toast.success("Deleted", `"${deleteTarget.name}" deleted`);
      setDeleteTarget(null);
      await fetchLeaveTypes();
    } catch (err) {
      console.error("Delete error:", err);
      toast.error("Cannot Delete", err.response?.data?.message || err.message || "Failed to delete leave type");
    } finally {
      setDeleting(false);
    }
  };

  const getPaginationRange = () => {
    const delta = 2;
    const range = [];
    const left = Math.max(0, safePage - delta);
    const right = Math.min(totalPages - 1, safePage + delta);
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

  const isFieldOk = (f) => touched[f] && !errors[f] && formData[f] !== undefined && formData[f] !== "";
  const isFieldErr = (f) => touched[f] && !!errors[f];

  if (loading && view === "list" && leaveTypes.length === 0) {
    return <LoadingSpinner message="Loading leave types..." />;
  }

  return (
    <>
      <div className="emp-root">
        {/* Header */}
        <div className="emp-header" style={view === "form" ? { justifyContent: "space-between" } : {}}>
          {view === "form" ? (
            <>
              <div>
                <h1 className="emp-title">{editMode ? "Edit Leave Type" : "Add Leave Type"}</h1>
                <p className="emp-subtitle">
                  {editMode
                    ? "Update leave type selection or annual day limit"
                    : "Choose from the 6 standard leave types or add a custom leave type"}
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
                  <h1 className="emp-title">Leave Types</h1>
                  <p className="emp-subtitle">{totalItems} total leave types configured</p>
                </div>
              </div>
              <button className="emp-add-btn" onClick={() => { resetForm(); setView("form"); }}>
                <FaUserPlus size={13} /> Add Leave Type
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
                  placeholder="Search by leave type name…"
                  value={searchName}
                  onChange={(e) => setSearchName(e.target.value)}
                />
                {searchName && (
                  <button className="emp-search-clear" onClick={() => setSearchName("")}>
                    <FaTimes size={11} />
                  </button>
                )}
              </div>
            </div>

            <div className="emp-table-card">
              <div className="emp-table-wrap">
                <table className="emp-table">
                  <thead>
                    <tr>
                      <th style={{ width: 44 }}>#</th>
                      <th>Leave Type Name</th>
                      <th style={{ width: 140 }}>Max Days/Year</th>
                      <th style={{ width: 110 }}>Status</th>
                      <th style={{ width: 110, textAlign: "center" }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {currentItems.length > 0 ? (
                      currentItems.map((item, idx) => (
                        <tr key={item.id} className="emp-row">
                          <td className="emp-sno">{startIndex + idx + 1}</td>
                          <td className="emp-name">{item.name || "—"}</td>
                          <td style={{ fontWeight: "500", color: "var(--accent-indigo)" }}>
                            {item.maxDaysPerYear > 0 ? item.maxDaysPerYear : "—"}
                          </td>
                          <td>
                            <div
                              onClick={() => handleStatusToggle(item.id, item.isActive, item.name)}
                              style={{ display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }}
                            >
                              <div
                                style={{
                                  width: "28px",
                                  height: "16px",
                                  borderRadius: "50px",
                                  backgroundColor: item.isActive ? "var(--accent-indigo)" : "var(--border-medium)",
                                  position: "relative",
                                  transition: "0.2s",
                                }}
                              >
                                <div
                                  style={{
                                    width: "12px",
                                    height: "12px",
                                    borderRadius: "50%",
                                    backgroundColor: "white",
                                    position: "absolute",
                                    top: "2px",
                                    left: item.isActive ? "14px" : "2px",
                                    transition: "0.2s",
                                    boxShadow: "0 1px 2px rgba(0,0,0,0.2)",
                                  }}
                                />
                              </div>
                              <span
                                style={{
                                  fontSize: "11px",
                                  fontWeight: "500",
                                  color: item.isActive ? "var(--accent-indigo)" : "var(--text-muted)",
                                }}
                              >
                                {item.isActive ? "Active" : "Inactive"}
                              </span>
                            </div>
                          </td>
                          <td>
                            <div className="emp-actions" style={{ justifyContent: "center" }}>
                              <button
                                className="emp-act emp-act--edit"
                                onClick={() => handleEdit(item)}
                                title={!item.isActive ? "Cannot edit inactive leave type" : "Edit"}
                                style={{ opacity: !item.isActive ? 0.5 : 1 }}
                                disabled={!item.isActive}
                              >
                                <FaEdit size={12} />
                              </button>
                              <button
                                className="emp-act emp-act--del"
                                onClick={() => setDeleteTarget(item)}
                                title={`Delete ${item.name}`}
                              >
                                <FaTrash size={12} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan="5" className="emp-empty">
                          <div className="emp-empty-inner">
                            <span className="emp-empty-icon">📅</span>
                            <p>No leave types found</p>
                            <small>Try a different search or add a new leave type</small>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {totalItems > 0 && (
                <div className="emp-pagination" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                    <span className="emp-page-info">
                      Showing {startIndex + 1}–{Math.min(startIndex + rowsPerPage, totalItems)} of {totalItems} leave types
                    </span>
                  </div>
                  <div className="emp-page-controls">
                    <button className="emp-page-btn" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>← Prev</button>
                    {getPaginationRange().map((pg, i) =>
                      pg === "..." ? (
                        <span key={`dots-${i}`} className="emp-page-dots">…</span>
                      ) : (
                        <button key={pg} className={`emp-page-num ${pg === safePage ? "active" : ""}`} onClick={() => setPage(pg)}>
                          {pg + 1}
                        </button>
                      )
                    )}
                    <button className="emp-page-btn" disabled={safePage + 1 >= totalPages} onClick={() => setPage(safePage + 1)}>Next →</button>
                  </div>
                </div>
              )}
            </div>
          </>
        ) : (
          /* ========== FORM ========== */
          <div className="emp-form-wrap">
            <form onSubmit={handleSubmit} noValidate className="emp-form-compact">
              <div className="emp-form-section-compact">
                <div className="emp-section-label">Leave Type Details</div>
                <div className="emp-form-grid-3col">
                  {/* Standard 6 + Custom Dropdown */}
                  <div className={`emp-field-compact ${isFieldErr("name") ? "has-error" : ""} ${isFieldOk("name") ? "has-ok" : ""}`}>
                    <label htmlFor="lt-select">Leave Type <span className="req">*</span></label>
                    <select
                      id="lt-select"
                      value={selectedOption}
                      onChange={(e) => handleDropdownSelect(e.target.value)}
                      disabled={submitting}
                    >
                      <option value="">Select leave type</option>
                      {STANDARD_LEAVE_TYPES.map((opt) => {
                        const alreadyExists = existingNamesUpper.has(opt.value);
                        return (
                          <option key={opt.value} value={opt.value} disabled={alreadyExists}>
                            {opt.label} ({opt.value}){alreadyExists ? " — Already Added" : ""}
                          </option>
                        );
                      })}
                      <option value={CUSTOM_LEAVE_TYPE_OPTION}>Custom Leave Type…</option>
                    </select>
                    {selectedOption !== CUSTOM_LEAVE_TYPE_OPTION && <FieldError msg={errors.name} />}
                  </div>

                  {/* Custom Leave Type Name (shown when Custom is picked) */}
                  {selectedOption === CUSTOM_LEAVE_TYPE_OPTION && (
                    <div className={`emp-field-compact ${isFieldErr("name") ? "has-error" : ""} ${isFieldOk("name") ? "has-ok" : ""}`}>
                      <div className="emp-label-row" style={{ display: "flex", justifyContent: "space-between" }}>
                        <label htmlFor="lt-custom-name">Custom Leave Type Name <span className="req">*</span></label>
                        <CharCount value={formData.name} max={50} />
                      </div>
                      <input
                        id="lt-custom-name"
                        type="text"
                        placeholder="e.g., Bereavement Leave, Comp Off"
                        value={formData.name}
                        maxLength={50}
                        onChange={(e) => handleChange("name", e.target.value)}
                        onBlur={() => handleBlur("name")}
                        disabled={submitting}
                      />
                      <FieldError msg={errors.name} />
                    </div>
                  )}

                  {/* Max Days Per Year */}
                  <div className={`emp-field-compact ${isFieldErr("maxDaysPerYear") ? "has-error" : ""} ${isFieldOk("maxDaysPerYear") ? "has-ok" : ""}`}>
                    <label htmlFor="lt-max-days">Max Days Per Year <span className="req">*</span></label>
                    <input
                      id="lt-max-days"
                      type="number"
                      min="1"
                      max="365"
                      step="1"
                      value={formData.maxDaysPerYear}
                      onChange={(e) => handleChange("maxDaysPerYear", e.target.value)}
                      onBlur={() => handleBlur("maxDaysPerYear")}
                      disabled={submitting}
                    />
                    <FieldError msg={errors.maxDaysPerYear} />
                  </div>
                </div>
              </div>

              {/* Form Actions */}
              <div className="emp-form-actions">
                <button type="button" className="emp-cancel-btn" onClick={() => { resetForm(); setView("list"); }} disabled={submitting}>
                  Cancel
                </button>
                <button type="submit" className="emp-submit-btn" disabled={submitting}>
                  {submitting
                    ? <><span className="emp-spinner" /> {editMode ? "Updating…" : "Creating…"}</>
                    : <><FaSave size={12} /> {editMode ? "Update Leave Type" : "Create Leave Type"}</>
                  }
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Status Confirmation Modal */}
        {showStatusModal && (
          <div className="emp-modal-overlay" onClick={() => !statusUpdating && setShowStatusModal(false)}>
            <div className="emp-modal" onClick={(e) => e.stopPropagation()}>
              <div className="emp-modal-icon">{statusAction.newStatus ? "✅" : "⛔"}</div>
              <h3 className="emp-modal-title">Confirm Status Change</h3>
              <p className="emp-modal-body">
                Are you sure you want to <strong>{statusAction.newStatus ? "activate" : "deactivate"}</strong>{" "}
                <strong>{statusAction.name}</strong>?
              </p>
              <p className="emp-modal-warn">
                {!statusAction.newStatus
                  ? "Inactive leave types cannot be edited until reactivated."
                  : "Active leave types will be available for leave applications."}
              </p>
              <div className="emp-modal-actions">
                <button className="emp-modal-cancel" onClick={() => setShowStatusModal(false)} disabled={statusUpdating}>Cancel</button>
                <button className="emp-modal-confirm" onClick={confirmStatusChange} disabled={statusUpdating}>
                  {statusUpdating ? "Updating..." : "Confirm"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Delete Confirmation Modal */}
        {deleteTarget && (
          <div className="emp-modal-overlay" onClick={() => !deleting && setDeleteTarget(null)}>
            <div className="emp-modal" onClick={(e) => e.stopPropagation()}>
              <div className="emp-modal-icon" style={{ background: "#fee2e2", color: "#b91c1c" }}>
                <FaTrash size={20} />
              </div>
              <h3 className="emp-modal-title">Delete Leave Type?</h3>
              <p className="emp-modal-body">
                Are you sure you want to permanently delete <strong>{deleteTarget.name}</strong>?
              </p>
              <p className="emp-modal-warn">
                Leave types with existing employee leave requests or used balances cannot be deleted — deactivate them instead.
              </p>
              <div className="emp-modal-actions">
                <button className="emp-modal-cancel" onClick={() => setDeleteTarget(null)} disabled={deleting}>
                  Cancel
                </button>
                <button
                  className="emp-modal-confirm"
                  onClick={confirmDeleteLeaveType}
                  disabled={deleting}
                  style={{ background: "linear-gradient(135deg, #ef4444, #dc2626)" }}
                >
                  {deleting ? "Deleting..." : "Delete"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
};

export default LeaveTypes;
