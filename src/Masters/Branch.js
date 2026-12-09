import { useState, useEffect, useCallback, useRef } from "react";
import {
  FaSearch, FaEdit, FaArrowLeft, FaSave, FaExclamationCircle, FaUserPlus, FaTimes
} from "react-icons/fa";
import axios from "axios";
import { toast } from "../components/Toast";
import LoadingSpinner from "../components/LoadingSpinner";
import { BASE_URL, STORAGE_KEYS } from "../config/api.config";

/* ─── Validation Rules ─── */
const RULES = {
  branchCode: {
    required: true,
    minLen: 2,
    maxLen: 20,
    pattern: /^[A-Z0-9-]+$/,
    patternMsg: "Only uppercase letters, numbers, and hyphens",
  },
  branchName: {
    required: true,
    minLen: 2,
    maxLen: 100,
    pattern: /^[a-zA-Z0-9\s&-]+$/,
    patternMsg: "Only letters, numbers, spaces, & and -",
  },
  address: { required: false, maxLen: 200 },
  cityId: { required: true },
  stateId: { required: true },
  countryId: { required: true },
  pincode: {
    required: false,
    minLen: 6,
    maxLen: 6,
    pattern: /^[1-9][0-9]{5}$/,
    patternMsg: "Enter a valid 6-digit Indian pincode",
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

const Branch = () => {
  // ============================================
  // STATE
  // ============================================
  const [branches, setBranches] = useState([]);
  const [countries, setCountries] = useState([]);
  const [states, setStates] = useState([]);
  const [cities, setCities] = useState([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [showForm, setShowForm] = useState(false);
  const [editingBranch, setEditingBranch] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(0);
  const [rowsPerPage] = useState(5);

  const [showStatusModal, setShowStatusModal] = useState(false);
  const [statusAction, setStatusAction] = useState({
    id: null,
    name: "",
    newStatus: "",
  });

  // Form state
  const [formData, setFormData] = useState({
    branchCode: "",
    branchName: "",
    address: "",
    cityId: "",
    stateId: "",
    countryId: "",
    pincode: "",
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
    },
  };

  const ensureToken = () => {
    if (!getAuthToken()) {
      toast.error("Authentication Required", "Please login to continue");
      return false;
    }
    return true;
  };

  // ============================================
  // API HELPERS
  // ============================================
  const getApiArray = (data) => {
    if (Array.isArray(data)) return data;
    if (Array.isArray(data?.response)) return data.response;
    if (Array.isArray(data?.data)) return data.data;
    if (Array.isArray(data?.result)) return data.result;
    if (Array.isArray(data?.content)) return data.content;
    return [];
  };

  const getCountryName = (country) =>
    country.countryName || country.name || country.country || country.country_name || "";
  const getStateName = (state) =>
    state.stateName || state.name || state.state || state.state_name || "";
  const getCityName = (city) =>
    city.cityName || city.name || city.city || city.city_name || "";

  // ============================================
  // FETCH BRANCHES
  // ============================================
  const fetchBranches = useCallback(async () => {
    if (!ensureToken()) return;
    setLoading(true);
    try {
      const res = await axios.get(
        `${BASE_URL}/branches/list?flag=0`,
        axiosConfig
      );

      const list = getApiArray(res.data);
      const mapped = list.map((b) => ({
        id: b.id,
        branchCode: b.code || b.branchCode || "",
        branchName: b.name || b.branchName || "",
        address: b.address || "",
        cityId: b.cityId ?? b.city?.id ?? "",
        stateId: b.stateId ?? b.state?.id ?? "",
        countryId: b.countryId ?? b.country?.id ?? "",
        city:
          typeof b.city === "string"
            ? b.city
            : b.city?.cityName || b.city?.name || "",
        state:
          typeof b.state === "string"
            ? b.state
            : b.state?.stateName || b.state?.name || "",
        country:
          typeof b.country === "string"
            ? b.country
            : b.country?.countryName || b.country?.name || "",
        pincode: b.pincode || "",
        status: b.isActive ? "Active" : "Inactive",
      }));

      setBranches(mapped);
    } catch (err) {
      console.error("🔴 [fetchBranches] error:", err);
      toast.error("Error", err.response?.data?.message || "Failed to fetch branches");
      setBranches([]);
    } finally {
      setLoading(false);
    }
  }, []);

  // ============================================
  // FETCH COUNTRIES
  // ============================================
  const fetchCountries = useCallback(async () => {
    if (!ensureToken()) return;
    try {
      const res = await axios.get(
        `${BASE_URL}/api/recuirment/fetchallCountry`,
        axiosConfig
      );
      setCountries(getApiArray(res.data));
    } catch (err) {
      console.error("🔴 [fetchCountries] error:", err);
      toast.error("Error", err.response?.data?.message || "Failed to fetch countries");
      setCountries([]);
    }
  }, []);

  // ============================================
  // FETCH STATES BY COUNTRY
  // ============================================
  const fetchStatesByCountry = useCallback(async (countryId) => {
    if (!countryId) {
      setStates([]);
      return;
    }
    if (!ensureToken()) return;
    try {
      const res = await axios.get(
        `${BASE_URL}/api/recuirment/getStateByCountryId/${countryId}`,
        axiosConfig
      );
      setStates(getApiArray(res.data));
    } catch (err) {
      console.error("🔴 [fetchStatesByCountry] error:", err);
      toast.error("Error", err.response?.data?.message || "Failed to fetch states");
      setStates([]);
    }
  }, []);

  // ============================================
  // FETCH CITIES BY STATE
  // ============================================
  const fetchCitiesByState = useCallback(async (stateId) => {
    if (!stateId) {
      setCities([]);
      return;
    }
    if (!ensureToken()) return;
    try {
      const res = await axios.get(
        `${BASE_URL}/api/recuirment/getCityByStateId/${stateId}`,
        axiosConfig
      );
      setCities(getApiArray(res.data));
    } catch (err) {
      console.error("🔴 [fetchCitiesByState] error:", err);
      toast.error("Error", err.response?.data?.message || "Failed to fetch cities");
      setCities([]);
    }
  }, []);

  // ============================================
  // INITIAL LOAD
  // ============================================
  useEffect(() => {
    fetchBranches();
    fetchCountries();
  }, [fetchBranches, fetchCountries]);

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
  // FILTERED + PAGINATED
  // ============================================
  const filteredBranches = branches
    .filter((b) => {
      const q = debouncedSearch.toLowerCase();
      return (
        b.branchCode?.toLowerCase().includes(q) ||
        b.branchName?.toLowerCase().includes(q) ||
        b.city?.toLowerCase().includes(q) ||
        b.state?.toLowerCase().includes(q) ||
        b.country?.toLowerCase().includes(q) ||
        b.address?.toLowerCase().includes(q) ||
        b.pincode?.includes(q)
      );
    })
    .sort((a, b) => {
      if (a.status === "Active" && b.status === "Inactive") return -1;
      if (a.status === "Inactive" && b.status === "Active") return 1;
      return 0;
    });

  const totalItems = filteredBranches.length;
  const totalPages = Math.ceil(totalItems / rowsPerPage);
  const startIndex = page * rowsPerPage;
  const currentBranches = filteredBranches.slice(startIndex, startIndex + rowsPerPage);

  // ============================================
  // UTILITIES
  // ============================================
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

  // ============================================
  // FORM HANDLERS
  // ============================================
  const resetForm = () => {
    setFormData({
      branchCode: "",
      branchName: "",
      address: "",
      cityId: "",
      stateId: "",
      countryId: "",
      pincode: "",
    });
    setErrors({});
    setTouched({});
    setEditingBranch(null);
    setStates([]);
    setCities([]);
  };

  const handleChange = (field, value) => {
    if (field === "branchCode") {
      value = value.toUpperCase().replace(/[^A-Z0-9-]/g, "");
    }
    if (field === "pincode") {
      value = value.replace(/\D/g, "").slice(0, 6);
    }

    setFormData((prev) => ({ ...prev, [field]: value }));

    if (touched[field]) {
      setErrors((prev) => ({ ...prev, [field]: validate(field, value) }));
    }
  };

  const handleBlur = (field) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    setErrors((prev) => ({ ...prev, [field]: validate(field, formData[field]) }));
  };

  const validateForm = () => {
    const fields = ["branchCode", "branchName", "countryId", "stateId", "cityId", "pincode"];
    const newErrors = {};
    const newTouched = {};

    fields.forEach((f) => {
      newTouched[f] = true;
      const err = validate(f, formData[f]);
      if (err) newErrors[f] = err;
    });

    setTouched(newTouched);
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  // Country change - reset state & city
  const handleCountryChange = async (countryId) => {
    handleChange("countryId", countryId);
    setFormData((prev) => ({ ...prev, stateId: "", cityId: "" }));
    setStates([]);
    setCities([]);
    setErrors((prev) => ({ ...prev, stateId: "", cityId: "" }));
    if (countryId) await fetchStatesByCountry(countryId);
  };

  // State change - reset city
  const handleStateChange = async (stateId) => {
    handleChange("stateId", stateId);
    setFormData((prev) => ({ ...prev, cityId: "" }));
    setCities([]);
    setErrors((prev) => ({ ...prev, cityId: "" }));
    if (stateId) await fetchCitiesByState(stateId);
  };

  // ============================================
  // SUBMIT (Create / Update)
  // ============================================
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!ensureToken()) return;
    if (!validateForm()) {
      toast.warning("Validation Error", "Please fix the highlighted fields");
      return;
    }

    setSubmitting(true);
    try {
      let res;
      if (editingBranch) {
        const payload = {
          id: editingBranch.id,
          code: formData.branchCode.trim(),
          name: formData.branchName.trim(),
          address: formData.address.trim(),
          cityId: Number(formData.cityId),
          stateId: Number(formData.stateId),
          countryId: Number(formData.countryId),
          pincode: formData.pincode.trim(),
        };
        console.log("🔵 [submit-update] payload:", payload);
        res = await axios.put(
          `${BASE_URL}/branches/update`,
          payload,
          axiosConfig
        );
      } else {
        const payload = {
          code: formData.branchCode.trim(),
          name: formData.branchName.trim(),
          address: formData.address.trim(),
          cityId: Number(formData.cityId),
          stateId: Number(formData.stateId),
          countryId: Number(formData.countryId),
          pincode: formData.pincode.trim(),
          isActive: true,
        };
        console.log("🔵 [submit-create] payload:", payload);
        res = await axios.post(
          `${BASE_URL}/branches/create`,
          payload,
          axiosConfig
        );
      }

      if (res.status === 200 || res.status === 201) {
        toast.success(
          "Success",
          editingBranch ? "Branch updated successfully" : "Branch created successfully"
        );
        resetForm();
        setShowForm(false);
        setPage(0);
        fetchBranches();
      } else {
        throw new Error(res.data?.message || "Operation failed");
      }
    } catch (err) {
      console.error("🔴 [submit] error:", err);
      toast.error(
        "Error",
        err.response?.data?.message || err.message || "Something went wrong"
      );
    } finally {
      setSubmitting(false);
    }
  };

  // ============================================
  // EDIT
  // ============================================
  const handleEdit = async (branch) => {
    if (branch.status === "Inactive") {
      toast.warning("Cannot Edit", "Inactive branches cannot be edited");
      return;
    }

    // Load dependent dropdowns before setting saved IDs
    if (branch.countryId) await fetchStatesByCountry(branch.countryId);
    if (branch.stateId) await fetchCitiesByState(branch.stateId);

    setEditingBranch(branch);
    setFormData({
      branchCode: branch.branchCode,
      branchName: branch.branchName,
      address: branch.address || "",
      countryId: String(branch.countryId || ""),
      stateId: String(branch.stateId || ""),
      cityId: String(branch.cityId || ""),
      pincode: branch.pincode || "",
    });
    setErrors({});
    setTouched({});
    setShowForm(true);
  };

  const handleAddNew = () => {
    resetForm();
    setShowForm(true);
  };

  const handleBackToList = () => {
    resetForm();
    setShowForm(false);
  };

  // ============================================
  // STATUS TOGGLE
  // ============================================
  const handleStatusToggle = (id, name, currentStatus) => {
    const newStatus = currentStatus === "Active" ? "Inactive" : "Active";
    setStatusAction({ id, name, newStatus });
    setShowStatusModal(true);
  };

  const confirmStatusChange = async () => {
    if (!ensureToken()) return;
    const { id, newStatus, name } = statusAction;
    setLoading(true);
    try {
      // NOTE: Update endpoint if your status API differs
      const res = await axios.put(
        `${BASE_URL}/branches/status/${id}`,
        null,
        axiosConfig
      );

      if (res.status === 200) {
        toast.success("Status Updated", `${name} is now ${newStatus}`);
        fetchBranches();
      } else {
        throw new Error(res.data?.message || "Failed to change status");
      }
    } catch (err) {
      console.error("🔴 [statusToggle] error:", err);
      toast.error("Error", err.response?.data?.message || "Failed to change status");
    } finally {
      setLoading(false);
      setShowStatusModal(false);
      setStatusAction({ id: null, name: "", newStatus: "" });
    }
  };

  // ============================================
  // RENDER GUARD
  // ============================================
  if (loading && !showForm && branches.length === 0) {
    return <LoadingSpinner message="Loading branches..." />;
  }

  return (
    <div className="cert-root">
      {/* HEADER */}
      <div className="cert-header">
        <div>
          <h1 className="cert-title">Branch Master</h1>
          <p className="cert-subtitle">Manage organizational branches for HR operations</p>
        </div>
        <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
          {!showForm && (
            <button className="cert-add-btn" onClick={handleAddNew}>
              <FaUserPlus size={13} /> Add Branch
            </button>
          )}
          {showForm && (
            <button
              type="button"
              className="cert-back-btn"
              onClick={handleBackToList}
              style={{ display: "flex", alignItems: "center", gap: "8px", padding: "8px 16px" }}
            >
              <FaArrowLeft size={12} /> Back
            </button>
          )}
        </div>
      </div>

      {showForm ? (
        /* ================= FORM ================= */
        <div className="cert-form-wrap">
          <form onSubmit={handleSubmit} className="cert-form-compact" noValidate>
            <div className="cert-form-section-compact">
              <div className="cert-section-label">Branch Details</div>
              <div className="cert-form-grid-3col">

                {/* Branch Code */}
                <div className={`cert-field-compact ${touched.branchCode && errors.branchCode ? "has-error" : ""}`}>
                  <label className="required">Branch Code</label>
                  <input
                    type="text"
                    placeholder="e.g., BR-001"
                    value={formData.branchCode}
                    maxLength={20}
                    onChange={(e) => handleChange("branchCode", e.target.value)}
                    onBlur={() => handleBlur("branchCode")}
                    style={{ fontSize: "14px", padding: "6px 12px" }}
                  />
                  <FieldError msg={errors.branchCode} />
                  <small style={{ fontSize: "12px", color: "#6b7280" }}>
                    Uppercase letters, numbers, hyphens
                  </small>
                </div>

                {/* Branch Name */}
                <div className={`cert-field-compact ${touched.branchName && errors.branchName ? "has-error" : ""}`}>
                  <label className="required">Branch Name</label>
                  <input
                    type="text"
                    placeholder="e.g., Mumbai Head Office"
                    value={formData.branchName}
                    maxLength={100}
                    onChange={(e) => handleChange("branchName", e.target.value)}
                    onBlur={() => handleBlur("branchName")}
                    style={{ fontSize: "14px", padding: "6px 12px" }}
                  />
                  <FieldError msg={errors.branchName} />
                </div>

                {/* Address */}
                <div className={`cert-field-compact ${touched.address && errors.address ? "has-error" : ""}`}>
                  <label>Address</label>
                  <input
                    type="text"
                    placeholder="Street, area, landmark"
                    value={formData.address}
                    maxLength={200}
                    onChange={(e) => handleChange("address", e.target.value)}
                    onBlur={() => handleBlur("address")}
                    style={{ fontSize: "14px", padding: "6px 12px" }}
                  />
                  <FieldError msg={errors.address} />
                </div>

                {/* Country */}
                <div className={`cert-field-compact ${touched.countryId && errors.countryId ? "has-error" : ""}`}>
                  <label className="required">Country</label>
                  <select
                    value={formData.countryId}
                    onChange={(e) => handleCountryChange(e.target.value)}
                    onBlur={() => handleBlur("countryId")}
                    style={{ fontSize: "14px", padding: "6px 12px" }}
                  >
                    <option value="">Select Country</option>
                    {countries.map((country) => (
                      <option key={country.id} value={country.id}>
                        {getCountryName(country)}
                      </option>
                    ))}
                  </select>
                  <FieldError msg={errors.countryId} />
                </div>

                {/* State */}
                <div className={`cert-field-compact ${touched.stateId && errors.stateId ? "has-error" : ""}`}>
                  <label className="required">State</label>
                  <select
                    value={formData.stateId}
                    onChange={(e) => handleStateChange(e.target.value)}
                    onBlur={() => handleBlur("stateId")}
                    disabled={!formData.countryId}
                    style={{ fontSize: "14px", padding: "6px 12px" }}
                  >
                    <option value="">Select State</option>
                    {states.map((state) => (
                      <option key={state.id} value={state.id}>
                        {getStateName(state)}
                      </option>
                    ))}
                  </select>
                  <FieldError msg={errors.stateId} />
                </div>

                {/* City */}
                <div className={`cert-field-compact ${touched.cityId && errors.cityId ? "has-error" : ""}`}>
                  <label className="required">City</label>
                  <select
                    value={formData.cityId}
                    onChange={(e) => handleChange("cityId", e.target.value)}
                    onBlur={() => handleBlur("cityId")}
                    disabled={!formData.stateId}
                    style={{ fontSize: "14px", padding: "6px 12px" }}
                  >
                    <option value="">Select City</option>
                    {cities.map((city) => (
                      <option key={city.id} value={city.id}>
                        {getCityName(city)}
                      </option>
                    ))}
                  </select>
                  <FieldError msg={errors.cityId} />
                </div>

                {/* Pincode */}
                <div className={`cert-field-compact ${touched.pincode && errors.pincode ? "has-error" : ""}`}>
                  <label>Pincode</label>
                  <input
                    type="text"
                    placeholder="6-digit pincode"
                    value={formData.pincode}
                    maxLength={6}
                    onChange={(e) => handleChange("pincode", e.target.value)}
                    onBlur={() => handleBlur("pincode")}
                    style={{ fontSize: "14px", padding: "6px 12px" }}
                  />
                  <FieldError msg={errors.pincode} />
                </div>
              </div>
            </div>

            {/* Form Actions */}
            <div className="cert-form-actions">
              <button type="button" className="cert-cancel-btn" onClick={handleBackToList}>
                <FaTimes size={12} /> Cancel
              </button>
              <button
                type="submit"
                className="cert-add-btn"
                disabled={submitting}
                style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
              >
                {submitting ? (
                  <><span className="emp-spinner" /> Saving…</>
                ) : (
                  <><FaSave size={12} /> {editingBranch ? "Update" : "Save"}</>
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
                placeholder="Search by code, name, city, state, country, pincode..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={{ fontSize: "14px", padding: "6px 12px" }}
              />
              {searchTerm && (
                <button className="emp-search-clear" onClick={() => setSearchTerm("")}>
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
                    <th style={{ width: "50px" }}>#</th>
                    <th>Branch Code</th>
                    <th>Branch Name</th>
                    <th>Address</th>
                    <th>Country</th>
                    <th>State</th>
                    <th>City</th>
                    <th>Pincode</th>
                    <th style={{ textAlign: "center" }}>Status</th>
                    <th style={{ width: "120px", textAlign: "center" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {currentBranches.length > 0 ? (
                    currentBranches.map((item, idx) => (
                      <tr key={item.id} className="cert-table-row-hover">
                        <td className="text-center">{startIndex + idx + 1}</td>
                        <td>
                          <span style={{ fontFamily: "monospace", fontWeight: "500", fontSize: "13px" }}>
                            {item.branchCode}
                          </span>
                        </td>
                        <td><strong>{item.branchName}</strong></td>
                        <td>{item.address || "—"}</td>
                        <td>{item.country || "—"}</td>
                        <td>{item.state || "—"}</td>
                        <td>{item.city || "—"}</td>
                        <td>
                          <span style={{ fontFamily: "monospace", fontSize: "12px" }}>
                            {item.pincode || "—"}
                          </span>
                        </td>
                        <td style={{ textAlign: "center" }}>
                          <div
                            className="d-flex align-items-center justify-content-center gap-1"
                            style={{ cursor: "pointer" }}
                            onClick={() => handleStatusToggle(item.id, item.branchName, item.status)}
                          >
                            <div style={{
                              width: "28px",
                              height: "16px",
                              borderRadius: "50px",
                              backgroundColor: item.status === "Active" ? "#9d174d" : "#d1d5db",
                              position: "relative",
                              transition: ".2s"
                            }}>
                              <div style={{
                                width: "12px",
                                height: "12px",
                                borderRadius: "50%",
                                background: "#fff",
                                position: "absolute",
                                top: "2px",
                                left: item.status === "Active" ? "14px" : "2px",
                                transition: ".2s"
                              }} />
                            </div>
                            <span style={{
                              fontSize: "11px",
                              fontWeight: 500,
                              color: item.status === "Active" ? "#9d174d" : "#94a3b8"
                            }}>
                              {item.status}
                            </span>
                          </div>
                        </td>
                        <td>
                          <div className="cert-actions" style={{ justifyContent: "center" }}>
                            <button
                              className="cert-act cert-act--edit"
                              onClick={() => handleEdit(item)}
                              title={item.status === "Inactive" ? "Cannot edit inactive record" : "Edit"}
                              disabled={item.status === "Inactive"}
                              style={{
                                opacity: item.status === "Inactive" ? 0.5 : 1,
                                cursor: item.status === "Inactive" ? "not-allowed" : "pointer"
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
                      <td colSpan="10" className="text-center py-5" style={{ color: "#6b7280" }}>
                        No branches found
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {totalItems > 0 && (
              <div className="cert-table-footer">
                <div className="cert-table-info" style={{ fontSize: "13px", color: "#6b7280" }}>
                  Showing {startIndex + 1} to {Math.min(startIndex + rowsPerPage, totalItems)} of {totalItems} branches
                </div>
                <div className="cert-pagination" style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                  <button
                    className="cert-page-btn"
                    disabled={page === 0}
                    onClick={() => setPage(page - 1)}
                    style={{
                      padding: "6px 12px",
                      border: "1px solid #e5e7eb",
                      background: "white",
                      borderRadius: "6px",
                      cursor: "pointer",
                      fontSize: "12px"
                    }}
                  >
                    ← Prev
                  </button>
                  {getPaginationRange().map((pg, i) =>
                    pg === "..." ? (
                      <span key={i} style={{ padding: "6px 4px", color: "#6b7280" }}>…</span>
                    ) : (
                      <button
                        key={pg}
                        onClick={() => setPage(pg)}
                        style={{
                          padding: "6px 10px",
                          border: "1px solid #e5e7eb",
                          background: pg === page ? "#9d174d" : "white",
                          color: pg === page ? "white" : "#374151",
                          borderRadius: "6px",
                          cursor: "pointer",
                          fontSize: "12px",
                          minWidth: "34px"
                        }}
                      >
                        {pg + 1}
                      </button>
                    )
                  )}
                  <button
                    className="cert-page-btn"
                    disabled={page + 1 >= totalPages}
                    onClick={() => setPage(page + 1)}
                    style={{
                      padding: "6px 12px",
                      border: "1px solid #e5e7eb",
                      background: "white",
                      borderRadius: "6px",
                      cursor: "pointer",
                      fontSize: "12px"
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

      {/* STATUS CHANGE MODAL */}
      {showStatusModal && (
        <div className="emp-modal-overlay" onClick={() => setShowStatusModal(false)}>
          <div className="emp-modal" onClick={(e) => e.stopPropagation()}>
            <div className="emp-modal-icon">
              {statusAction.newStatus === "Active" ? "✅" : "⛔"}
            </div>
            <h3 className="emp-modal-title">Confirm Status Change</h3>
            <p className="emp-modal-body">
              Are you sure you want to{" "}
              <strong>{statusAction.newStatus === "Active" ? "activate" : "deactivate"}</strong>{" "}
              <strong>{statusAction.name}</strong>?
            </p>
            <p className="emp-modal-warn">
              {statusAction.newStatus === "Inactive"
                ? "Inactive branches cannot be edited until reactivated."
                : "Active branches will be available for selection."}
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

export default Branch;