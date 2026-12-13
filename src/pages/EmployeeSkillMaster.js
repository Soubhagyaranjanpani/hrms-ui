import React, { useState, useEffect } from 'react';
import { 
  FaSearch, FaUserTie, FaBuilding, FaBriefcase, FaCalendarAlt, 
  FaBook, FaEye, FaDownload, FaPrint, FaTimes,
  FaCheckCircle, FaClock, FaUserCheck, FaFileAlt, FaChartLine,
  FaExchangeAlt, FaTrophy, FaRupeeSign, FaChalkboardTeacher,
  FaPlus, FaSave, FaEdit, FaTrash, FaArrowLeft, FaCode
} from 'react-icons/fa';
import { toast } from '../components/Toast';
import axios from "axios";
import { BASE_URL, STORAGE_KEYS, extractArray } from "../config/api.config";

const EmployeeSkillMaster = ({ user, onCancel }) => {
 const [employees, setEmployees] = useState([]);
 const [employeeOptions, setEmployeeOptions] = useState([]);
const [empLoading, setEmpLoading] = useState(false);
const [empError, setEmpError] = useState(null);
const [employeeSearchTerm, setEmployeeSearchTerm] = useState('');
const [showEmployeeDropdown, setShowEmployeeDropdown] = useState(false);
const [selectedEmployee, setSelectedEmployee] = useState(null);
const [skillSearchTerm, setSkillSearchTerm] = useState('');
const [showSkillDropdown, setShowSkillDropdown] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [filteredEmployees, setFilteredEmployees] = useState(employees);
  const [showForm, setShowForm] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState(null);
  const [formData, setFormData] = useState({
    name: '',
    status: 'Active',
    joiningDate: '',
    retirementDate: '',
    skills: []
  });
  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});
  const [page, setPage] = useState(0);
  const [rowsPerPage] = useState(4);
  const [showDetails, setShowDetails] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [showStatusModal, setShowStatusModal] = useState(false);
const [statusAction, setStatusAction] = useState({ recordIds: [], name: '', newStatus: '' });
 const [viewEmployee, setViewEmployee] = useState(null);
const [showViewModal, setShowViewModal] = useState(false);

// ===== SKILLS: bound to API (replaces old hardcoded AVAILABLE_SKILLS array) =====
const [skills, setSkills] = useState([]);       // raw active skills from API: [{id, name, isActive}]
const [skillsLoading, setSkillsLoading] = useState(false);
const [skillsError, setSkillsError] = useState(null);

// Same auth pattern used everywhere else in this project (e.g. Branch.jsx)
const getAuthToken = () => localStorage.getItem(STORAGE_KEYS.JWT_TOKEN);
const axiosConfig = {
  headers: {
    Authorization: `Bearer ${getAuthToken()}`,
    "Content-Type": "application/json",
  },
};
const ensureToken = () => {
  const token = getAuthToken();
  if (!token) {
    toast.error("Authentication Required", "Please login to continue");
    return false;
  }
  return true;
};

// AVAILABLE_SKILLS ab hardcoded nahi hai — API se aaye `skills` state se derive ho raha hai (sirf isActive:true wale)
const AVAILABLE_SKILLS = skills.map(skill => skill.name);

const filteredSkillList = AVAILABLE_SKILLS.filter(skill =>
  skill.toLowerCase().includes(skillSearchTerm.toLowerCase())
);

  // ===== FETCH SKILLS FROM API (flag=0 → isActive true list) =====
  const fetchSkills = async () => {
    if (!ensureToken()) return;
    setSkillsLoading(true);
    setSkillsError(null);
    try {
      // NOTE: BASE_URL already includes /hrms (e.g. http://localhost:8080/hrms)
      // so do NOT prefix /hrms again here, or the URL becomes /hrms/hrms/...
      const res = await axios.get(`${BASE_URL}/api/skills/list?flag=0`, axiosConfig);
      if (res.data?.status === 200 && Array.isArray(res.data.response)) {
        // Sirf active skills form me dikhani hain
        const activeSkills = res.data.response.filter(skill => skill.isActive === true);
        setSkills(activeSkills);
      } else {
        setSkills([]);
      }
    } catch (err) {
      console.error('Fetch skills error:', err);
      toast.error('Error', err.response?.data?.message || 'Failed to fetch skills');
      setSkillsError(err.response?.data?.message || 'Failed to load skills');
      setSkills([]);
    } finally {
      setSkillsLoading(false);
    }
  };

  useEffect(() => {
    fetchSkills();
  }, []);

  const fetchEmployeeOptions = async () => {
    if (!ensureToken()) return;
    try {
      const res = await axios.get(`${BASE_URL}/api/employees?page=0&size=200`, axiosConfig);
      const options = extractArray(res.data)
        .map((employee) => {
          const name = employee.name || employee.employeeName ||
            `${employee.firstName || ''} ${employee.lastName || ''}`.trim();
          return {
            ...employee,
            id: employee.id ?? employee.employeeId,
            name,
            code: employee.employeeCode || employee.employeeNumber || employee.code || '',
          };
        })
        .filter((employee) => employee.id != null && employee.name);
      setEmployeeOptions(options);
    } catch (err) {
      console.error('Fetch employee options error:', err);
      toast.error('Error', err.response?.data?.message || 'Failed to fetch employees');
      setEmployeeOptions([]);
    }
  };

  useEffect(() => {
    fetchEmployeeOptions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchEmployees = async () => {
    if (!ensureToken()) return;
    setEmpLoading(true);
    setEmpError(null);
    try {
      const res = await axios.get(`${BASE_URL}/employee-skill?flag=0`, axiosConfig);
      console.log('employee-skill raw response:', res.data);

      const rows = Array.isArray(res.data) ? res.data : (Array.isArray(res.data?.response) ? res.data.response : []);

      // Group by employeeId
      const grouped = {};
      rows.forEach((row) => {
        if (row.isDeleted) return; // skip soft-deleted mappings
        const empId = row.employeeId;
        if (!grouped[empId]) {
          grouped[empId] = {
            id: empId,
            name: row.employeeName || '—',
            department: '—',       // not provided by this API
            designation: '—',      // not provided by this API
            status: 'Active',      // not provided at employee level by this API
            joiningDate: '',
            retirementDate: null,
            skills: [],
            skillRecords: []
          };
        }
        grouped[empId].skillRecords.push({
          id: row.id,
          skillId: row.skillId,
          skillName: row.skillName,
          isActive: row.isActive === true
        });
        if (row.isActive && row.skillName) {
          grouped[empId].skills.push(row.skillName);
        }
      });

      const groupedEmployees = Object.values(grouped).map((employee) => ({
        ...employee,
        status: employee.skillRecords.length > 0 &&
          employee.skillRecords.every((record) => record.isActive)
          ? 'Active'
          : 'Inactive'
      }));
      setEmployees(groupedEmployees);
    } catch (err) {
      console.error('Fetch employee-skill error:', err);
      toast.error('Error', err.response?.data?.message || 'Failed to fetch employee skill data');
      setEmpError(err.response?.data?.message || 'Failed to load employees');
      setEmployees([]);
    } finally {
      setEmpLoading(false);
    }
  };

  useEffect(() => {
    fetchEmployees();
  }, []);

  useEffect(() => {
    const search = searchTerm.toLowerCase();
    const filtered = employees.filter(emp => 
      emp.name.toLowerCase().includes(search) ||
      emp.department.toLowerCase().includes(search) ||
      emp.designation.toLowerCase().includes(search)
    );
    setFilteredEmployees(filtered);
    setPage(0);
  }, [searchTerm, employees]);

useEffect(() => {
  const handleClickOutside = (event) => {
    if (!event.target.closest('.skill-dropdown-container')) {
      setShowSkillDropdown(false);
    }
  };
  document.addEventListener('mousedown', handleClickOutside);
  return () => document.removeEventListener('mousedown', handleClickOutside);
}, []);

  // Pagination
  const totalItems = filteredEmployees.length;
  const totalPages = Math.ceil(totalItems / rowsPerPage);
  const startIndex = page * rowsPerPage;
  const currentEmployees = filteredEmployees.slice(startIndex, startIndex + rowsPerPage);

  const employeeSearchResults = employeeOptions.filter(emp => {
    const search = employeeSearchTerm.toLowerCase();
    return emp.name.toLowerCase().includes(search) || emp.code.toLowerCase().includes(search);
  });

 const handleEmployeeSelect = (employee) => {
  setSelectedEmployee(employee);
   const existingEmployee = employees.find(e => String(e.id) === String(employee.id));
   const existingSkills = editingEmployee ? existingEmployee?.skills || [] : [];
  
  setFormData(prev => ({
    ...prev,
    name: employee.name,
   
    skills: existingSkills 
  }));
  setEmployeeSearchTerm(employee.name);
  setShowEmployeeDropdown(false);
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

  

 const handleEdit = (employee) => {
  if (employee.status === 'Inactive') {
    toast.warning('Cannot Edit', 'This employee is inactive and cannot be edited');
    return;
  }
  
  const emp = employeeOptions.find(e => String(e.id) === String(employee.id));
  setSelectedEmployee(emp || null);
  setEditingEmployee(employee);
  setFormData({
    name: employee.name,
    status: employee.status,
    joiningDate: employee.joiningDate,
    retirementDate: employee.retirementDate || '',
    skills: employee.skills || [] 
  });
  setEmployeeSearchTerm(emp?.name || '');
  setShowForm(true);
};

  // Status Toggle
const handleStatusToggle = (employee) => {
  const { name, status, skillRecords = [] } = employee;
  const recordIds = skillRecords.map((record) => record.id).filter((id) => id != null);
  if (recordIds.length === 0) {
    toast.error('Unable to update status', 'Employee skill record IDs are missing');
    return;
  }

  const newStatus = status === 'Active' ? 'Inactive' : 'Active';
  setStatusAction({
    recordIds,
    name,
    newStatus
  });
  setShowStatusModal(true);
};

const confirmStatusChange = async () => {
  if (!ensureToken()) return;
  const { recordIds, newStatus } = statusAction;
  const active = newStatus === 'Active';
  try {
    for (const id of recordIds) {
      await axios.put(
        `${BASE_URL}/employee-skill/${id}/status?active=${active}`,
        null,
        axiosConfig
      );
    }
    setShowStatusModal(false);
    toast.success('Status Updated', `Employee skills for ${statusAction.name} are now ${newStatus}`);
    await fetchEmployees();
  } catch (err) {
    console.error('Update employee skill status error:', err);
    toast.error('Error', err.response?.data?.message || err.message || 'Failed to update employee skill status');
    await fetchEmployees();
  }
};

  const handleChange = (field, value) => {
    setFormData({ ...formData, [field]: value });
    if (touched[field]) {
      validateField(field, value);
    }
  };

  const validateField = (field, value) => {
    let error = '';
    if (field === 'name' && !value) error = 'Employee Name is required';
    // else if (field === 'joiningDate' && !value) error = 'Joining Date is required';
    setErrors(prev => ({ ...prev, [field]: error }));
    return error === '';
  };

  const handleBlur = (field) => {
    setTouched(prev => ({ ...prev, [field]: true }));
    validateField(field, formData[field]);
  };

  const validateForm = () => {
    const newErrors = {};
    if (!formData.name || (!editingEmployee && selectedEmployee?.id == null)) {
      newErrors.name = 'Select an employee';
    }
    // if (!formData.joiningDate) newErrors.joiningDate = 'Joining Date is required';
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
  e.preventDefault();
  if (!ensureToken()) return;
  if (!validateForm()) {
    toast.warning('Validation Error', 'Please fill all required fields');
    return;
  }

  if (!editingEmployee && formData.skills.length === 0) {
    toast.warning('Validation Error', 'Select at least one skill');
    return;
  }
  
  const selectedSkills = formData.skills
    .map((skillName) => skills.find((skill) => skill.name === skillName))
    .filter((skill) => skill?.id != null);

  if (selectedSkills.length !== formData.skills.length) {
    toast.error('Error', 'One or more selected skills are no longer available. Refresh and try again.');
    return;
  }

  const employeeId = Number(selectedEmployee?.id ?? editingEmployee?.id);
  if (!Number.isSafeInteger(employeeId) || employeeId <= 0) {
    toast.error('Validation Error', 'Select a valid employee');
    return;
  }
  if (selectedSkills.some((skill) => !Number.isSafeInteger(Number(skill.id)) || Number(skill.id) <= 0)) {
    toast.error('Validation Error', 'One or more selected skills have an invalid ID');
    return;
  }

  const requestBody = (skill) => ({
    employeeId,
    skillId: Number(skill.id)
  });

  if (editingEmployee) {
    const records = editingEmployee.skillRecords || [];
    if (records.some((record) => !Number.isSafeInteger(Number(record.id)) || Number(record.id) <= 0)) {
      toast.error('Unable to update', 'Employee skill record IDs are missing');
      return;
    }

    const updatedRecordIds = new Set();
    try {
      for (const skill of selectedSkills) {
        const existingRecord = records.find((record) => (
          !updatedRecordIds.has(record.id) &&
          (record.skillId != null
            ? String(record.skillId) === String(skill.id)
            : record.skillName === skill.name)
        )) || records.find((record) => !updatedRecordIds.has(record.id));

        if (existingRecord) {
          updatedRecordIds.add(existingRecord.id);
          if (!existingRecord.isActive) {
            await axios.put(
              `${BASE_URL}/employee-skill/${existingRecord.id}/status?active=true`,
              null,
              axiosConfig
            );
          }
          await axios.put(
            `${BASE_URL}/employee-skill/${existingRecord.id}`,
            requestBody(skill),
            axiosConfig
          );
        } else {
          await axios.post(`${BASE_URL}/employee-skill`, requestBody(skill), axiosConfig);
        }
      }

      for (const record of records) {
        if (record.isActive && !updatedRecordIds.has(record.id)) {
          await axios.put(
            `${BASE_URL}/employee-skill/${record.id}/status?active=false`,
            null,
            axiosConfig
          );
        }
      }

      toast.success('Success', 'Employee skills updated successfully');
    } catch (err) {
      console.error('Update employee skill error:', err);
      toast.error('Error', err.response?.data?.message || err.message || 'Failed to update employee skills');
      await fetchEmployees();
      return;
    }
  } else {
    let createdCount = 0;
    try {
      for (const skill of selectedSkills) {
        await axios.post(`${BASE_URL}/employee-skill`, requestBody(skill), axiosConfig);
        createdCount += 1;
      }
      toast.success('Success', 'Employee skills created successfully');
    } catch (err) {
      console.error('Create employee skill error:', err);
      const message = err.response?.data?.message || err.message || 'Failed to create employee skills';
      toast.error(
        'Error',
        createdCount > 0
          ? `Created ${createdCount} of ${selectedSkills.length} skills. ${message}`
          : message
      );
      if (createdCount > 0) await fetchEmployees();
      return;
    }
  }

  await fetchEmployees();
  resetForm();
  setShowForm(false);
  setPage(0);
};

 const resetForm = () => {
  setFormData({
    name: '',
    status: 'Active',
    joiningDate: '',
    retirementDate: '',
    skills: [] 
  });
  setErrors({});
  setTouched({});
  setEditingEmployee(null);
  setEmployeeSearchTerm('');
  setSelectedEmployee(null);
  setSkillSearchTerm(''); 
  setShowSkillDropdown(false); 
};

  const handleCancelForm = () => {
    resetForm();
    setShowForm(false);
  };

  const handleBackToList = () => {
    resetForm();
    setShowForm(false);
  };

  const handleCancel = () => {
    if (onCancel) onCancel();
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '—';
    return new Date(dateStr).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  };

 
  const getProficiencyBadge = (proficiency) => {
    const styles = {
      Beginner: { bg: '#fef3c7', color: '#92400e' },
      Intermediate: { bg: '#cffafe', color: '#0e7490' },
      Advanced: { bg: '#ede9fe', color: '#6d28d9' },
      Expert: { bg: '#d1fae5', color: '#065f46' }
    };
    const style = styles[proficiency] || styles.Intermediate;
    return <span className="badge" style={{ backgroundColor: style.bg, color: style.color, padding: '4px 8px' }}>{proficiency}</span>;
  };

  // View Employee Details
const handleView = (employee) => {
  setViewEmployee(employee);
  setShowViewModal(true);
};

  return (
    <div className="cert-root">
      {/* Header */}
      <div className="cert-header">
        <div>
          <h1 className="cert-title">Employee Skill Master</h1>
          <p className="cert-subtitle">Manage employee skills and competencies</p>
        </div>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          {!showForm && (
            <button className="cert-add-btn" onClick={() => { resetForm(); setShowForm(true); }}>
              <FaPlus size={13} /> Add Employee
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
          {!showForm && onCancel && (
            <button className="cert-cancel-btn" onClick={handleCancel}>
              <FaTimes size={13} /> Cancel
            </button>
          )}
        </div>
      </div>

      {showForm ? (
        <div className="cert-form-wrap mb-4">
          <form onSubmit={handleSubmit} className="cert-form-compact">
            <div className="cert-form-section-compact">
              <div className="cert-section-label">Employee Details</div>
              <div className="cert-form-grid-3col">
               <div className="cert-field-compact" style={{ gridColumn: 'span 1' }}>
  <label className="required">Employee Name</label>
  <div className="position-relative" style={{ maxWidth: '500px' }}>
    <div className="input-group">
      <input
        type="text"
        className="form-control"
        placeholder="Type employee name to search..."
        value={employeeSearchTerm}
        onChange={(e) => {
          setEmployeeSearchTerm(e.target.value);
          setShowEmployeeDropdown(true);
        }}
        onFocus={() => {
          if (employeeSearchTerm.length > 0) {
            setShowEmployeeDropdown(true);
          }
        }}
        style={{ fontSize: '14px', padding: '6px 12px' }}
      />
    </div>
    
    {showEmployeeDropdown && employeeSearchTerm.length > 0 && (
      <div className="card position-absolute top-100 start-0 end-0 mt-1 shadow-lg" style={{ zIndex: 1000, maxHeight: '250px', overflow: 'auto' }}>
        <div className="card-body p-2">
          {employeeSearchResults.length > 0 ? (
            employeeSearchResults.map(emp => (
              <div
                key={emp.id}
                className="d-flex justify-content-between align-items-center p-2 rounded cursor-pointer hover-bg-light"
                style={{ cursor: 'pointer' }}
                onClick={() => handleEmployeeSelect(emp)}
                onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#f3f4f6'}
                onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
              >
                <div>
                  <div className="fw-bold">{emp.name}</div>
                  <small className="text-muted">Code: {emp.code}</small>
                </div>
                <div>
                  <span className="badge bg-light text-dark">{emp.designation}</span>
                </div>
              </div>
            ))
          ) : (
            <div className="text-center py-3 text-muted">
              <small>No employees found</small>
            </div>
          )}
        </div>
      </div>
    )}
  </div>
</div>

                
     {/* Skills */}
{/* Skills with Checkboxes - Search + Selected Display (now bound to API) */}
<div className="cert-field-compact" style={{ gridColumn: 'span 3' }}>
 
    {/* Search Results Dropdown with Checkboxes */}
    {showSkillDropdown && skillSearchTerm && (
      <div 
        className="card position-absolute w-100 shadow mt-1"
        style={{
          zIndex: 999,
          maxHeight: 200,
          overflowY: "auto",
          border: '1px solid #e5e7eb'
        }}
      >
        {AVAILABLE_SKILLS.filter(
          skill =>
            skill.toLowerCase().includes(skillSearchTerm.toLowerCase()) &&
            !formData.skills.includes(skill)
        ).length > 0 ? (
          AVAILABLE_SKILLS.filter(
            skill =>
              skill.toLowerCase().includes(skillSearchTerm.toLowerCase()) &&
              !formData.skills.includes(skill)
          ).map(skill => (
            <div
              key={skill}
              className="d-flex align-items-center px-3 py-2"
              style={{ 
                cursor: "pointer",
                borderBottom: '1px solid #f3f4f6',
                transition: 'background 0.2s'
              }}
              onMouseEnter={e => e.currentTarget.style.background = "#f3f4f6"}
              onMouseLeave={e => e.currentTarget.style.background = "#fff"}
              onClick={() => {
                setFormData(prev => ({
                  ...prev,
                  skills: [...(prev.skills || []), skill]
                }));
                setSkillSearchTerm("");
                setShowSkillDropdown(false);
              }}
            >
              <input
                type="checkbox"
                className="me-2"
                checked={false}
                readOnly
                style={{ 
                  accentColor: '#9d174d',
                  width: '16px',
                  height: '16px',
                  cursor: 'pointer'
                }}
              />
              <span>{skill}</span>
            </div>
          ))
        ) : (
          <div className="text-center py-3 text-muted">
            <small>No skills found matching "{skillSearchTerm}"</small>
          </div>
        )}
      </div>
    )}
  

  {/* All Skills with Checkboxes - Grid View (data source: GET /hrms/api/skills/list?flag=0) */}
  <div className="mt-3">
    <label style={{ fontSize: '13px', fontWeight: '500', color: '#374151', marginBottom: '8px', display: 'block' }}>
      All Skills
    </label>
    <div style={{
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
      gap: '8px',
      padding: '12px',
      background: '#f8fafc',
      borderRadius: '8px',
      border: '1px solid #e2e8f0',
      maxHeight: '200px',
      overflowY: 'auto'
    }}>
      {skillsLoading ? (
        <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '10px 0', color: '#6b7280', fontSize: '13px' }}>
          Loading skills...
        </div>
      ) : skillsError ? (
        <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '10px 0', color: '#ef4444', fontSize: '13px' }}>
          {skillsError}{' '}
          <button
            type="button"
            onClick={fetchSkills}
            style={{ marginLeft: '6px', border: 'none', background: 'transparent', color: '#9d174d', textDecoration: 'underline', cursor: 'pointer', fontSize: '13px' }}
          >
            Retry
          </button>
        </div>
      ) : AVAILABLE_SKILLS.length === 0 ? (
        <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '10px 0', color: '#9ca3af', fontSize: '13px' }}>
          No active skills found
        </div>
      ) : (
        AVAILABLE_SKILLS.map(skill => (
          <div
            key={skill}
            className="d-flex align-items-center"
            style={{
              padding: '6px 10px',
              borderRadius: '6px',
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              background: formData.skills?.includes(skill) ? '#fce7f3' : 'transparent',
              border: formData.skills?.includes(skill) ? '1px solid #fbcfe8' : '1px solid transparent'
            }}
            onClick={() => {
              setFormData(prev => {
                const updatedSkills = prev.skills?.includes(skill)
                  ? prev.skills.filter(s => s !== skill)
                  : [...(prev.skills || []), skill];
                return {
                  ...prev,
                  skills: updatedSkills
                };
              });
            }}
          >
            <input
              type="checkbox"
              className="me-2"
              checked={formData.skills?.includes(skill) || false}
              readOnly
              style={{ 
                accentColor: '#9d174d',
                width: '16px',
                height: '16px',
                cursor: 'pointer',
                flexShrink: 0
              }}
            />
            <span style={{
              fontSize: '13px',
              color: formData.skills?.includes(skill) ? '#9d174d' : '#374151',
              fontWeight: formData.skills?.includes(skill) ? '500' : '400'
            }}>
              {skill}
            </span>
          </div>
        ))
      )}
    </div>
  </div>

  {/* Selected Skills Display - Badge Style */}
  <div className="mt-3">
    <div style={{ 
      display: 'flex', 
      justifyContent: 'space-between', 
      alignItems: 'center',
      marginBottom: '8px'
    }}>
      <label style={{ fontSize: '13px', fontWeight: '500', color: '#374151' }}>
        Selected Skills ({formData.skills?.length || 0})
      </label>
      {formData.skills && formData.skills.length > 0 && (
        <button
          type="button"
          style={{
            padding: '2px 12px',
            fontSize: '11px',
            color: '#ef4444',
            background: 'transparent',
            border: '1px solid #fecaca',
            borderRadius: '4px',
            cursor: 'pointer',
            transition: 'all 0.2s'
          }}
          onClick={() => {
            setFormData(prev => ({ ...prev, skills: [] }));
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = '#fef2f2';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'transparent';
          }}
        >
          Clear All
        </button>
      )}
    </div>
    
    <div 
      className="d-flex flex-wrap gap-2"
      style={{
        padding: '12px',
        background: '#f8fafc',
        borderRadius: '8px',
        border: '1px solid #e2e8f0',
        minHeight: '50px'
      }}
    >
      {formData.skills && formData.skills.length > 0 ? (
        formData.skills.map(skill => (
          <span
            key={skill}
            className="badge d-flex align-items-center"
            style={{
              background: 'linear-gradient(135deg, #9d174d, #be185d)',
              color: 'white',
              padding: '8px 12px',
              fontSize: '13px',
              borderRadius: '6px',
              fontWeight: '500',
              boxShadow: '0 2px 4px rgba(157,23,77,0.2)',
              animation: 'fadeIn 0.3s ease-in-out'
            }}
          >
            {skill}
            <FaTimes
              style={{
                cursor: 'pointer',
                marginLeft: '8px',
                fontSize: '12px',
                opacity: 0.8,
                transition: 'opacity 0.2s'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.opacity = '1';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.opacity = '0.8';
              }}
              onClick={(e) => {
                e.stopPropagation();
                setFormData(prev => ({
                  ...prev,
                  skills: prev.skills.filter(s => s !== skill)
                }));
              }}
            />
          </span>
        ))
      ) : (
        <div style={{ 
          width: '100%', 
          textAlign: 'center', 
          color: '#94a3b8', 
          fontSize: '13px',
          padding: '8px 0'
        }}>
          No skills selected
        </div>
      )}
    </div>
  </div>
</div>
              </div>
            </div>
            
            <div className="cert-form-actions">
              <button type="button" className="cert-cancel-btn" onClick={handleCancelForm}>Cancel</button>
              <button type="submit" className="cert-add-btn" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <FaSave size={12} /> {editingEmployee ? 'Update Employee' : 'Save Employee'}
              </button>
            </div>
          </form>
        </div>
      ) : (
        <>
          {/* Search Bar */}
          <div className="emp-search-bar">
            <div className="emp-search-wrap">
              <FaSearch className="emp-search-icon" size={12} />
              <input
                className="emp-search-input"
                type="text"
                placeholder="Search by Name, Department or Designation..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
              {searchTerm && (
                <button className="cert-search-clear" onClick={() => setSearchTerm('')}>
                  <FaTimes size={11} />
                </button>
              )}
            </div>
          </div>

          {/* Employees Table */}
          <div className="cert-table-card">
            <div className="cert-table-wrap">
              <table className="cert-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Employee Name</th>                         
                    <th>Skills</th>
                     <th>Status</th>
                    <th style={{ width: 140 }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {empLoading ? (
                    <tr>
                      <td colSpan="8" className="text-center py-5" style={{ color: '#6b7280' }}>
                        Loading employees...
                      </td>
                    </tr>
                  ) : empError ? (
                    <tr>
                      <td colSpan="8" className="text-center py-5" style={{ color: '#ef4444' }}>
                        {empError}{' '}
                        <button
                          type="button"
                          onClick={fetchEmployees}
                          style={{ marginLeft: '6px', border: 'none', background: 'transparent', color: '#9d174d', textDecoration: 'underline', cursor: 'pointer' }}
                        >
                          Retry
                        </button>
                      </td>
                    </tr>
                  ) : currentEmployees.length > 0 ? (
                    currentEmployees.map((emp, idx) => {
const skills = emp.skills || [];                      return (
                        <tr key={emp.id}>
                          <td className="text-center">{startIndex + idx + 1}</td>
                          <td className="fw-bold">{emp.name}</td>
                         
                          <td>
                            <span className="badge" style={{ background: '#d1fae5', color: '#065f46', padding: '4px 8px' }}>
                              {skills.length} Skills
                            </span>
                          </td>
                          <td>
  <div 
    className="d-flex align-items-center gap-1" 
    style={{ cursor: 'pointer' }}
    onClick={() => handleStatusToggle(emp)}
  >
    <div style={{
      width: '28px',
      height: '16px',
      borderRadius: '50px',
      backgroundColor: emp.status === 'Active' ? '#9d174d' : '#d1d5db',
      position: 'relative',
      transition: '0.2s',
      boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.1)',
      flexShrink: 0
    }}>
      <div style={{
        width: '12px',
        height: '12px',
        borderRadius: '50%',
        backgroundColor: 'white',
        position: 'absolute',
        top: '2px',
        left: emp.status === 'Active' ? '14px' : '2px',
        transition: '0.2s',
        boxShadow: '0 1px 2px rgba(0,0,0,0.2)'
      }} />
    </div>
    <span style={{
      fontSize: '11px',
      fontWeight: '500',
      color: emp.status === 'Active' ? '#9d174d' : '#94a3b8',
      minWidth: '40px'
    }}>
      {emp.status}
    </span>
  </div>
</td>
                         <td className="text-center">
  <div className="cert-actions">
    <button 
      className="cert-act cert-act--view" 
      onClick={() => handleView(emp)} 
      title="View Details"
    >
      <FaEye size={12} />
    </button>
    <button 
      className="cert-act cert-act--edit" 
      onClick={() => handleEdit(emp)} 
      title={emp.status === 'Inactive' ? 'Cannot edit inactive employee' : 'Edit'}
      disabled={emp.status === 'Inactive'}
      style={{ 
        opacity: emp.status === 'Inactive' ? 0.5 : 1,
        cursor: emp.status === 'Inactive' ? 'not-allowed' : 'pointer'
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
                      <td colSpan="8" className="text-center py-5">No employees found</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            
            {/* Pagination */}
           <div className="cert-table-footer">
              <div className="cert-table-info" style={{ fontSize: '13px', color: '#6b7280' }}>
                Showing {startIndex + 1} to {Math.min(startIndex + rowsPerPage, totalItems)} of {totalItems} employees
              </div>
              
              {totalPages > 0 && (
                <div className="cert-pagination" style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                  <button 
                    className="cert-page-btn" 
                    disabled={page === 0} 
                    onClick={() => setPage(page - 1)}
                    style={{ padding: '6px 12px', border: '1px solid #e5e7eb', background: 'white', borderRadius: '6px', cursor: 'pointer', fontSize: '12px' }}
                  >
                    ← Prev
                  </button>
                  {getPaginationRange().map((pg, i) =>
                    pg === '...' ? (
                      <span key={i} className="cert-page-dots" style={{ padding: '6px 4px', color: '#6b7280' }}>…</span>
                    ) : (
                      <button 
                        key={pg} 
                        className={`cert-page-num ${pg === page ? 'active' : ''}`} 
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
                    className="cert-page-btn" 
                    disabled={page + 1 >= totalPages} 
                    onClick={() => setPage(page + 1)}
                    style={{ padding: '6px 12px', border: '1px solid #e5e7eb', background: 'white', borderRadius: '6px', cursor: 'pointer', fontSize: '12px' }}
                  >
                    Next →
                  </button>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* Skills Details Modal */}
      {showDetails && selectedRecord && (
        <div className="modal show d-block" style={{
          position: 'fixed',
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          width: '100%',
          height: '100%',
          maxWidth: 'none',
          maxHeight: 'none',
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 0,
          overflowY: 'auto',
          backgroundColor: 'rgba(0,0,0,0.5)',
          zIndex: 1050
        }}>
          <div className="modal-dialog modal-dialog-centered modal-lg">
            <div className="modal-content">
              <div className="modal-header bg-primary text-white">
                <h5 className="modal-title">
                  <FaCode className="me-2" /> Skills Details - {selectedRecord.name}
                </h5>
                <button type="button" className="btn-close btn-close-white" onClick={() => setShowDetails(false)}></button>
              </div>
              <div className="modal-body">
                {/* Basic Info */}
                <div className="row g-3 mb-4">
                  <div className="col-md-4">
                    <div className="text-center p-3 bg-light rounded">
                      <FaUserTie size={24} className="text-primary mb-2" />
                      <h6 className="mb-0">{selectedRecord.name}</h6>
                      <small className="text-muted">Employee</small>
                    </div>
                  </div>
                  <div className="col-md-4">
                    <div className="text-center p-3 bg-light rounded">
                      <FaBuilding size={24} className="text-primary mb-2" />
                      <h6 className="mb-0">{selectedRecord.department}</h6>
                      <small className="text-muted">Department</small>
                    </div>
                  </div>
                  <div className="col-md-4">
                    <div className="text-center p-3 bg-light rounded">
                      <FaBriefcase size={24} className="text-primary mb-2" />
                      <h6 className="mb-0">{selectedRecord.designation}</h6>
                      <small className="text-muted">Designation</small>
                    </div>
                  </div>
                </div>

                {/* Skills Table */}
                <div className="card">
                  <div className="card-header bg-light">
                    <h6 className="mb-0">Skills & Competencies</h6>
                  </div>
                  <div className="table-responsive">
                    <table className="table table-bordered mb-0">
                      <thead className="table-light">
                        <tr>
                          <th>Skill</th>
                          <th>Proficiency</th>
                          <th>Years of Experience</th>
                          <th>Last Used</th>
                          <th className="text-center">Certified</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedRecord.skills && selectedRecord.skills.length > 0 ? (
                          selectedRecord.skills.map((skill, idx) => (
                            <tr key={idx}>
                              <td><strong>{skill.skill}</strong></td>
                              <td>{getProficiencyBadge(skill.proficiency)}</td>
                              <td>{skill.yearsOfExperience} years</td>
                              <td>{formatDate(skill.lastUsed)}</td>
                              <td className="text-center">
                                {skill.certified ? (
                                  <span className="badge" style={{ background: '#d1fae5', color: '#065f46' }}>
                                    <FaCheckCircle className="me-1" size={10} /> Certified
                                  </span>
                                ) : (
                                  <span className="badge" style={{ background: '#f3f4f6', color: '#6b7280' }}>
                                    Not Certified
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan="5" className="text-center py-3 text-muted">
                              No skills added for this employee
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>

                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button className="btn btn-secondary" onClick={() => setShowDetails(false)}>Close</button>
              </div>
            </div>
          </div>
        </div>
      )}
      {showStatusModal && (
  <div className="emp-modal-overlay" onClick={() => setShowStatusModal(false)}>
    <div className="emp-modal" onClick={(e) => e.stopPropagation()}>
      <div className="emp-modal-icon">{statusAction.newStatus === "Active" ? "✅" : "⛔"}</div>
      <h3 className="emp-modal-title">Confirm Status Change</h3>
      <p className="emp-modal-body">
        Are you sure you want to <strong>{statusAction.newStatus === "Active" ? "activate" : "deactivate"}</strong>{" "}
        <strong>{statusAction.name}</strong>?
      </p>
      <p className="emp-modal-warn">
        {statusAction.newStatus === "Inactive"
          ? "Inactive employees cannot be edited until reactivated."
          : "Active employees will be available for selection and editing."}
      </p>
      <div className="emp-modal-actions">
        <button className="emp-modal-cancel" onClick={() => setShowStatusModal(false)}>Cancel</button>
        <button className="emp-modal-confirm" onClick={confirmStatusChange}>Confirm</button>
      </div>
    </div>
  </div>
  
)}
{/* View Employee Details Modal */}
{showViewModal && viewEmployee && (
  <div className="modal show d-block" style={{
    position: 'fixed',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: '100%',
    height: '100%',
    maxWidth: 'none',
    maxHeight: 'none',
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 0,
    overflowY: 'auto',
    backgroundColor: 'rgba(0,0,0,0.5)',
    zIndex: 1050
  }}>
    <div className="modal-dialog modal-dialog-centered modal-md">
      <div className="modal-content" style={{
        borderRadius: '8px',
        border: 'none',
        boxShadow: '0 4px 24px rgba(0,0,0,0.15)',
        overflow: 'hidden'
      }}>
        {/* Header - Colorful */}
        <div className="modal-header" style={{
          background: 'linear-gradient(135deg, #9d174d, #7c1340)',
          borderBottom: 'none',
          padding: '14px 20px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{
              width: '32px',
              height: '32px',
              borderRadius: '6px',
              background: 'rgba(255,255,255,0.2)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'white'
            }}>
              <FaUserTie size={14} />
            </div>
            <div>
              <h6 className="modal-title" style={{ margin: 0, fontSize: '14px', fontWeight: '600', color: 'white' }}>
                Employee Profile
              </h6>
              <small style={{ fontSize: '11px', color: 'rgba(255,255,255,0.8)' }}>View complete employee details</small>
            </div>
          </div>
          <button 
            type="button" 
            className="btn-close btn-close-white" 
            onClick={() => setShowViewModal(false)}
            style={{ fontSize: '10px' }}
          ></button>
        </div>

        <div className="modal-body" style={{ padding: '16px 20px', background: '#f9fafb' }}>
          {/* Employee Card */}
<div style={{
  background: 'white',
  borderRadius: '6px',
  padding: '14px 16px',
  border: '1px solid #e5e7eb',
  marginBottom: '12px'
}}>
  <div className="d-flex align-items-center gap-3">
    <div style={{
      width: '44px',
      height: '44px',
      borderRadius: '50%',
      background: 'linear-gradient(135deg, #9d174d, #7c1340)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      color: 'white',
      fontSize: '18px',
      fontWeight: '600',
      flexShrink: 0
    }}>
      {viewEmployee.name?.charAt(0) || 'E'}
    </div>
    <div style={{ flex: 1 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        <h6 style={{ margin: 0, fontSize: '15px', fontWeight: '600', color: '#1f2937' }}>
          {viewEmployee.name}
        </h6>
        <span style={{
          fontSize: '10px',
          fontWeight: '500',
          padding: '1px 10px',
          borderRadius: '12px',
          background: viewEmployee.status === 'Active' ? '#d1fae5' : '#fee2e2',
          color: viewEmployee.status === 'Active' ? '#065f46' : '#991b1b'
        }}>
          {viewEmployee.status === 'Active' ? 'Active' : 'Inactive'}
        </span>
      </div>
      <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', fontSize: '12px', color: '#6b7280', marginTop: '2px' }}>
        <span><span style={{ fontWeight: '500', color: '#374151' }}>Joining:</span> {formatDate(viewEmployee.joiningDate)}</span>
      </div>
    </div>
  </div>
</div>

         {/* Info Grid - Colorful Cards */}
<div className="row g-2 mb-3">
  
  <div className="col-6">
    <div style={{
      background: 'white',
      padding: '8px 10px',
      borderRadius: '6px',
      border: '1px solid #e5e7eb',
      textAlign: 'center',
      borderTop: '3px solid #059669'
    }}>
      <div style={{ fontSize: '16px' }}>📚</div>
      <div style={{ fontSize: '10px', color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Skills</div>
      <div style={{ fontSize: '12px', fontWeight: '500', color: '#1f2937', marginTop: '2px' }}>{viewEmployee.skills?.length || 0}</div>
    </div>
  </div>
</div>

          {/* Skills Section - Colorful */}
          <div style={{
            background: 'white',
            borderRadius: '6px',
            border: '1px solid #e5e7eb',
            overflow: 'hidden'
          }}>
            <div style={{
              padding: '8px 14px',
              background: '#f9fafb',
              borderBottom: '1px solid #e5e7eb',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
            }}>
              <span style={{ fontSize: '12px', fontWeight: '600', color: '#374151' }}>
                <FaCode size={11} style={{ color: '#9d174d' }} className="me-1" /> Skills & Competencies
              </span>
              <span style={{
                fontSize: '10px',
                fontWeight: '500',
                color: '#9d174d',
                background: '#fce7f3',
                padding: '1px 8px',
                borderRadius: '10px'
              }}>
                {viewEmployee.skills?.length || 0}
              </span>
            </div>
            <div style={{ padding: '10px 14px', maxHeight: '80px', overflowY: 'auto' }}>
              {viewEmployee.skills && viewEmployee.skills.length > 0 ? (
                <div className="d-flex flex-wrap gap-1">
                  {viewEmployee.skills.map((skill, index) => (
                    <span 
                      key={index}
                      style={{
                        background: index % 2 === 0 ? '#fce7f3' : '#ede9fe',
                        color: index % 2 === 0 ? '#9d174d' : '#6d28d9',
                        padding: '2px 10px',
                        borderRadius: '4px',
                        fontSize: '11px',
                        border: '1px solid ' + (index % 2 === 0 ? '#fbcfe8' : '#ddd6fe')
                      }}
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              ) : (
                <div style={{ textAlign: 'center', padding: '6px 0' }}>
                  <span style={{ fontSize: '12px', color: '#9ca3af' }}>No skills assigned</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer - Colorful */}
        <div className="modal-footer" style={{
          background: '#ffffff',
          borderTop: '1px solid #e5e7eb',
          padding: '8px 20px'
        }}>
          <button 
            className="btn btn-sm"
            onClick={() => setShowViewModal(false)}
            style={{
              padding: '4px 16px',
              borderRadius: '4px',
              background: 'linear-gradient(135deg, #9d174d, #7c1340)',
              color: 'white',
              border: 'none',
              fontSize: '12px',
              fontWeight: '500',
              transition: 'all 0.2s'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.transform = 'scale(1.02)';
              e.currentTarget.style.boxShadow = '0 2px 8px rgba(157,23,77,0.3)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.transform = 'scale(1)';
              e.currentTarget.style.boxShadow = 'none';
            }}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  </div>
)}
    </div>
  );
};

const FieldError = ({ msg }) => msg ? <span className="text-danger small">{msg}</span> : null;

export default EmployeeSkillMaster;