
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  FaSearch, FaEdit, FaTrash, FaUserPlus, FaTimes,
  FaArrowLeft, FaSave, FaExclamationCircle, FaUpload, FaDownload,
  FaUserFriends, FaPlus, FaChild, FaVenusMars, FaGraduationCap, FaBriefcase,
  FaPlusCircle, FaMinusCircle, FaUniversity, FaSchool
} from 'react-icons/fa';
import { toast } from '../components/Toast'; 
import LoadingSpinner from '../components/LoadingSpinner';
import { BASE_URL, STORAGE_KEYS, API_ENDPOINTS, getAuthHeaders } from '../config/api.config';
import { getNormalizedRole as resolveNormalizedRole, normalizeRole } from '../Task/taskAccess';
import { getMyOrgScope, getStoredUser } from '../Task/taskScope';
import axios from 'axios';

/* ─── Validation Rules ─── */
const RULES = {
  name: {
    required: true,
    minLen: 2,
    maxLen: 50,
    pattern: /^[a-zA-Z\s'-]+$/,
    patternMsg: 'Only letters, spaces, hyphens and apostrophes allowed'
  },
  email: {
    required: true,
    maxLen: 100,
    pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    patternMsg: 'Enter a valid email address'
  },
  password: {
    required: true,
    minLen: 6,
    maxLen: 32,
    pattern: /^(?=.*[A-Za-z])(?=.*\d).+$/,
    patternMsg: 'Must contain at least one letter and one number'
  },
  phone: {
    required: false,
    minLen: 10,
    maxLen: 10,
    pattern: /^[6-9]\d{9}$/,
    patternMsg: 'Enter a valid 10-digit Indian mobile number'
  },
  address: { required: false, maxLen: 200 },
  branchId: { required: true },
  departmentId: { required: true },
  roleId: { required: true },
  gradeId: { required: false },
  joiningDate: { required: false },
  bankAccount: { required: false, pattern: /^\d{9,18}$/, patternMsg: '9-18 digits only' },
  uan: { required: false, pattern: /^\d{12}$/, patternMsg: '12 digits required' },
  pan: { required: false, pattern: /^[A-Z]{5}[0-9]{4}[A-Z]$/, patternMsg: 'Format: ABCDE1234F' },
  designationId: { required: true }
};

const validate = (field, value, editMode = false) => {
  const r = RULES[field];
  if (!r) return '';
  if (field === 'password' && editMode) return '';

  const v = typeof value === 'string' ? value.trim() : String(value ?? '').trim();

  if (r.required && !v) return 'This field is required';
  if (!v && !r.required) return '';

  if (r.minLen && v.length < r.minLen) return `Minimum ${r.minLen} characters required`;
  if (r.maxLen && v.length > r.maxLen) return `Maximum ${r.maxLen} characters allowed`;
  if (r.pattern && !r.pattern.test(v)) return r.patternMsg;
  return '';
};

const validateAll = (formData, editMode) => {
  const errors = {};
  const fields = ['name', 'email', 'phone', 'address', 'branchId', 'departmentId', 'roleId', 'gradeId', 'joiningDate', 'bankAccount', 'uan', 'pan', 'designationId'];
  if (!editMode) fields.push('password');
  fields.forEach(f => {
    const err = validate(f, formData[f], editMode);
    if (err) errors[f] = err;
  });
  return errors;
};

const FieldError = ({ msg }) =>
  msg ? (
    <span className="field-err">
      <FaExclamationCircle size={10} /> {msg}
    </span>
  ) : null;

const RELATION_OPTIONS = [
  { value: 'SPOUSE', label: 'Spouse (Husband/Wife)' },
  { value: 'FATHER', label: 'Father' },
  { value: 'MOTHER', label: 'Mother' },
  { value: 'SON', label: 'Son' },
  { value: 'DAUGHTER', label: 'Daughter' },
  { value: 'BROTHER', label: 'Brother' },
  { value: 'SISTER', label: 'Sister' },
  { value: 'FATHER_IN_LAW', label: 'Father-in-Law' },
  { value: 'MOTHER_IN_LAW', label: 'Mother-in-Law' },
  { value: 'OTHER', label: 'Other' }
];

// Education Level Options
const EDUCATION_LEVELS = [
  { value: '10th', label: '10th Standard' },
  { value: '12th', label: '12th Standard' },
  { value: 'graduation', label: 'Graduation' },
  { value: 'post_graduation', label: 'Post Graduation' },
  { value: 'diploma', label: 'Diploma' },
  { value: 'phd', label: 'PhD / Doctorate' },
  { value: 'other', label: 'Other' }
];

const Employees = ({ user }) => {
  const currentUser = user || getStoredUser();
  const userRole = resolveNormalizedRole(currentUser);
  const isAdmin = userRole === 'Admin';

  const [view, setView] = useState('list');
  const [editMode, setEditMode] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState(null);

  const [allEmployees, setAllEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(() => (isAdmin ? 100 : 10));

  const [searchName, setSearchName] = useState('');
  const [filterBranch, setFilterBranch] = useState('ALL');
  const [filterDepartment, setFilterDepartment] = useState('ALL');
  const [filterRole, setFilterRole] = useState('ALL');

  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [employeeToDelete, setEmployeeToDelete] = useState(null);

  const [showBulkUploadModal, setShowBulkUploadModal] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef(null);

  // Family states
  const [marriedStatus, setMarriedStatus] = useState('');
  const [childrenCount, setChildrenCount] = useState(0);
  const [childrenNames, setChildrenNames] = useState([]);
  const [fatherName, setFatherName] = useState('');
  const [motherName, setMotherName] = useState('');
  
  // Nominee list
  const [nomineeList, setNomineeList] = useState([]);
  const [nomineeFormData, setNomineeFormData] = useState({
    serialNo: '',
    name: '',
    relation: '',
    phone: ''
  });
  const [showNomineeForm, setShowNomineeForm] = useState(false);
  const [editingNomineeIndex, setEditingNomineeIndex] = useState(null);

  
// ─── STATE VARIABLES ───
const [qualifications, setQualifications] = useState([]);
  const [validationError, setValidationError] = useState(''); 
const [showQualificationForm, setShowQualificationForm] = useState(false);
const [editingQualificationIndex, setEditingQualificationIndex] = useState(null);
const [qualificationFormData, setQualificationFormData] = useState({
    level: '',
    year: '',
    degree: '',
    board: '',
    university: '',
    cgpa: '',
    percentage: '',
    grade: ''
});

// ─── EDUCATION LEVELS ───
const EDUCATION_LEVELS = [
    { value: '10th', label: '10th / Matric' },
    { value: '12th', label: '12th / Intermediate' },
    { value: 'diploma', label: 'Diploma' },
    { value: 'graduation', label: 'Graduation' },
    { value: 'post_graduation', label: 'Post Graduation' },
    { value: 'phd', label: 'PhD / Doctorate' }
];

// ─── ADD QUALIFICATION ───
const addOrUpdateQualification = () => {
    // Clear previous error
    setValidationError('');

    // Validation - Level
    if (!qualificationFormData.level) {
        setValidationError('Please select qualification level');
        return;
    }

    // Validation - Year
    if (!qualificationFormData.year) {
        setValidationError('Please enter passing year');
        return;
    }

    // Validation based on level
    if (qualificationFormData.level === '10th' || qualificationFormData.level === '12th') {
        if (!qualificationFormData.board) {
            setValidationError('Please enter board name');
            return;
        }
        if (!qualificationFormData.percentage) {
            setValidationError('Please enter percentage');
            return;
        }
    } else {
        if (!qualificationFormData.degree) {
            setValidationError('Please enter degree');
            return;
        }
        if (!qualificationFormData.university) {
            setValidationError('Please enter institution/university name');
            return;
        }
        if (!qualificationFormData.cgpa) {
            setValidationError('Please enter CGPA');
            return;
        }
    }

    // Add new qualification
    setQualifications([...qualifications, qualificationFormData]);

    // Clear form
    setQualificationFormData({
        level: '',
        year: '',
        degree: '',
        board: '',
        university: '',
        cgpa: '',
        percentage: '',
        grade: ''
    });

    // Clear error
    setValidationError('');
};

// ─── DELETE QUALIFICATION ───
const deleteQualification = (index) => {
    const updated = [...qualifications];
    updated.splice(index, 1);
    setQualifications(updated);
};

// ─── GET LEVEL LABEL ───
const getLevelLabel = (levelValue) => {
    const levelMap = {
        '10th': '10th / Matric',
        '12th': '12th / Intermediate',
        'diploma': 'Diploma',
        'graduation': 'Graduation',
        'post_graduation': 'Post Graduation',
        'phd': 'PhD / Doctorate'
    };
    return levelMap[levelValue] || levelValue;
};

 // ─── EXPERIENCE STATE ───
const [experiences, setExperiences] = useState([]);
const [experienceFormData, setExperienceFormData] = useState({
    company: '',
    position: '',
    startDate: '',
    endDate: ''
});
const [experienceError, setExperienceError] = useState('');

// ─── ADD EXPERIENCE ───
const addOrUpdateExperience = () => {
    setExperienceError('');

    if (!experienceFormData.company) {
        setExperienceError('Please enter company name');
        return;
    }
    if (!experienceFormData.position) {
        setExperienceError('Please enter position');
        return;
    }
    if (!experienceFormData.startDate) {
        setExperienceError('Please select start date');
        return;
    }

    setExperiences([...experiences, experienceFormData]);

    setExperienceFormData({
        company: '',
        position: '',
        startDate: '',
        endDate: ''
    });

    setExperienceError('');
};

// ─── DELETE EXPERIENCE ───
const deleteExperience = (index) => {
    const updated = [...experiences];
    updated.splice(index, 1);
    setExperiences(updated);
};

// ─── RESET EXPERIENCE FORM ───
const resetExperienceForm = () => {
    setExperienceFormData({
        company: '',
        position: '',
        startDate: '',
        endDate: ''
    });
};

  // ─── Designations state ──────────────────────────────────────────────
  const [designations, setDesignations] = useState([]);
  const [loadingDesignations, setLoadingDesignations] = useState(false);

  const fetchDesignations = useCallback(async () => {
    setLoadingDesignations(true);
    try {
      const res = await axios.get(`${BASE_URL}/api/designations/list?flag=0`, axiosConfig);
      console.log('Designation API response:', res.data);

      let rawData = res.data;
      let list = [];
      if (Array.isArray(rawData)) {
        list = rawData;
      } else if (rawData && typeof rawData === 'object') {
        if (Array.isArray(rawData.data)) list = rawData.data;
        else if (Array.isArray(rawData.response)) list = rawData.response;
        else if (Array.isArray(rawData.content)) list = rawData.content;
        else {
          const arrayProp = Object.values(rawData).find(Array.isArray);
          if (arrayProp) list = arrayProp;
        }
      }

      const mapped = list.map((item) => ({
        id: item.id,
        designationName: item.designationName || item.name || item.designation || String(item.id)
      }));

      setDesignations(mapped);
      if (mapped.length === 0) {
        toast.warning('No Designations', 'No designations found. Please check the API endpoint.');
      }
    } catch (err) {
      console.error('Fetch designations error:', err);
      toast.error(
        'Designation Load Error',
        err.response?.data?.message || err.message || 'Failed to load designations'
      );
      setDesignations([]);
    } finally {
      setLoadingDesignations(false);
    }
  }, []);

  // ─── Form state ──────────────────────────────────────────────────────
  const [formData, setFormData] = useState({
    name: '', email: '', password: '', phone: '',
    joiningDate: '', roleId: '', departmentId: '',
    branchId: '', gradeId: '', address: '', profilePicture: '',
    bankAccount: '', uan: '', pan: '',
    designationId: ''
  });
  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});

  const [branches, setBranches] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [allDepartments, setAllDepartments] = useState([]);
  const [roles, setRoles] = useState([]);
  const [grades, setGrades] = useState([]);
  const [loadingBranches, setLoadingBranches] = useState(false);
  const [loadingDepartments, setLoadingDepartments] = useState(false);
  const [loadingRoles, setLoadingRoles] = useState(false);
  const [loadingGrades, setLoadingGrades] = useState(false);

  const getAuthToken = () => localStorage.getItem(STORAGE_KEYS.JWT_TOKEN);
  const axiosConfig = {
    headers: getAuthHeaders()
  };

  // ──────────────── FETCH ALL EMPLOYEES ────────────────
  const fetchEmployees = useCallback(async (moveUpdatedEmployeeToBottom = null) => {
    setLoading(true);
    try {
      let rawList = [];
      const seenRawIds = new Set();
      const addRawEmployees = (items) => {
        if (!Array.isArray(items)) return;
        items.forEach(item => {
          if (item && item.id !== undefined && item.id !== null) {
            const k = String(item.id);
            if (!seenRawIds.has(k)) {
              seenRawIds.add(k);
              rawList.push(item);
            }
          }
        });
      };

      const res = await axios.get(`${BASE_URL}/api/employees?page=0&size=1000`, axiosConfig);
      const respObj = res.data?.response || res.data;
      if (respObj) {
        const page0Content = respObj.content || (Array.isArray(respObj) ? respObj : (Array.isArray(res.data) ? res.data : []));
        addRawEmployees(page0Content);

        const totalPages = respObj.totalPages || (respObj.totalElements ? Math.ceil(respObj.totalElements / (respObj.size || 10)) : 1);
        if (totalPages > 1) {
          const pagePromises = [];
          for (let p = 1; p < totalPages; p++) {
            pagePromises.push(
              axios.get(`${BASE_URL}/api/employees?page=${p}&size=1000`, axiosConfig)
                .then(r => r.data?.response?.content || r.data?.content || (Array.isArray(r.data?.response) ? r.data.response : []))
                .catch(() => [])
            );
          }
          const allOtherPages = await Promise.all(pagePromises);
          allOtherPages.forEach(pContent => addRawEmployees(pContent));
        } else if (rawList.length <= 15) {
          // Probe additional pages in case size was capped without totalPages
          for (let p = 1; p <= 10; p++) {
            try {
              const nextRes = await axios.get(`${BASE_URL}/api/employees?page=${p}&size=1000`, axiosConfig);
              const nextObj = nextRes.data?.response || nextRes.data;
              const nextContent = nextObj?.content || (Array.isArray(nextObj) ? nextObj : []);
              if (!nextContent || nextContent.length === 0) break;
              const prevCount = rawList.length;
              addRawEmployees(nextContent);
              if (rawList.length === prevCount || nextObj?.last === true) break;
            } catch {
              break;
            }
          }
        }
      }

      const cleaned = rawList.map(emp => ({
        ...emp,
        name: cleanName(emp.name || `${emp.firstName || ''} ${emp.lastName || ''}`.trim())
      }));
      let orderedEmployees = cleaned;
      if (moveUpdatedEmployeeToBottom != null) {
        const updatedIndex = cleaned.findIndex(
          emp => String(emp.id) === String(moveUpdatedEmployeeToBottom)
        );
        if (updatedIndex !== -1) {
          orderedEmployees = [
            ...cleaned.slice(0, updatedIndex),
            ...cleaned.slice(updatedIndex + 1),
            cleaned[updatedIndex]
          ];
          setPage(Math.max(0, Math.ceil(orderedEmployees.length / rowsPerPage) - 1));
        }
      }
      setAllEmployees(orderedEmployees);
    } catch (err) {
      toast.error('Error', err.response?.data?.message || 'Failed to fetch employees');
      setAllEmployees([]);
    } finally {
      setLoading(false);
    }
  }, [rowsPerPage]);

  const resolveEmpBranchName = useCallback((emp) => {
    if (!emp) return '';
    if (emp.branchName) return String(emp.branchName).trim();
    if (typeof emp.branch === 'object' && emp.branch?.name) return String(emp.branch.name).trim();
    if (typeof emp.branch === 'string' && isNaN(Number(emp.branch))) return emp.branch.trim();
    const bId = emp.branchId ?? (typeof emp.branch === 'number' || !isNaN(Number(emp.branch)) ? emp.branch : null);
    if (bId != null) {
      const foundB = branches.find(b => String(b.id) === String(bId));
      if (foundB?.name) return foundB.name.trim();
    }
    const dId = emp.departmentId ?? emp.department?.id;
    if (dId != null) {
      const foundD = allDepartments.find(d => String(d.id) === String(dId));
      if (foundD?.branchId != null) {
        const foundB = branches.find(b => String(b.id) === String(foundD.branchId));
        if (foundB?.name) return foundB.name.trim();
      }
    }
    return '';
  }, [branches, allDepartments]);

  const resolveEmpDeptName = useCallback((emp) => {
    if (!emp) return '';
    if (emp.departmentName) return String(emp.departmentName).trim();
    if (typeof emp.department === 'object' && emp.department?.name) return String(emp.department.name).trim();
    if (typeof emp.department === 'string' && isNaN(Number(emp.department))) return emp.department.trim();
    const dId = emp.departmentId ?? emp.department?.id;
    if (dId != null) {
      const foundD = allDepartments.find(d => String(d.id) === String(dId));
      if (foundD?.name) return foundD.name.trim();
    }
    return '';
  }, [allDepartments]);

  // Role-based Employee Directory Scoping:
  // - Admin: full list untouched
  // - Manager: shows Employees (direct / dept / branch) and HR (same branch)
  // - Hr: shows Employees and Managers (same branch / dept / reporting HR)
  // - Employee: shows Employees in own department & branch
  const roleScopedEmployees = useMemo(() => {
    if (isAdmin) return allEmployees;

    const {
      myRecord,
      myIds,
      myName,
      myBranchId,
      myBranchName,
      myDeptId,
      myDeptName,
    } = getMyOrgScope(allEmployees, currentUser, allEmployees);

    const normStr = (v) => String(v || '').trim().toLowerCase();
    const resolvedMyBranch = normStr(
      myBranchName ||
      (myBranchId != null ? branches.find(b => String(b.id) === String(myBranchId))?.name : '')
    );
    const resolvedMyDept = normStr(
      myDeptName ||
      (myDeptId != null ? allDepartments.find(d => String(d.id) === String(myDeptId))?.name : '')
    );

    const getEmpBranchId = (emp) => {
      if (emp?.branchId != null) return emp.branchId;
      if (emp?.branch?.id != null) return emp.branch.id;
      const dId = emp?.departmentId ?? emp?.department?.id;
      if (dId != null) {
        const dObj = allDepartments.find(d => String(d.id) === String(dId));
        if (dObj?.branchId != null) return dObj.branchId;
      }
      return null;
    };

    const matchesDept = (emp) => {
      const eDeptId = emp?.departmentId ?? emp?.department?.id ?? null;
      if (myDeptId != null && eDeptId != null) {
        return String(eDeptId) === String(myDeptId);
      }
      const eDeptName = normStr(resolveEmpDeptName(emp));
      if (resolvedMyDept && eDeptName) {
        return eDeptName === resolvedMyDept;
      }
      return false;
    };

    const getMgrId = (emp) =>
      emp?.managerId ?? emp?.reportingManagerId ?? emp?.reportingToId ?? emp?.supervisorId ?? null;
    const getMgrName = (emp) =>
      normStr(emp?.reportingManagerName || emp?.managerName || emp?.reportingToName);
    const getHrIdVal = (emp) =>
      emp?.hrId ?? emp?.reportingHrId ?? emp?.assignedHrId ?? (typeof emp?.hr === 'object' ? emp?.hr?.id : null) ?? null;
    const getHrName = (emp) =>
      normStr(
        emp?.hrName ||
        emp?.reportingHrName ||
        emp?.assignedHrName ||
        (typeof emp?.hr === 'object' ? emp?.hr?.name : typeof emp?.hr === 'string' ? emp.hr : '')
      );

    let effectiveMyBranchId = myBranchId;
    if (effectiveMyBranchId == null && myDeptId != null) {
      const deptObj = allDepartments.find(d => String(d.id) === String(myDeptId));
      if (deptObj?.branchId != null) effectiveMyBranchId = deptObj.branchId;
    }

    const resolvedMyBranchWithDept = normStr(
      resolvedMyBranch ||
      (effectiveMyBranchId != null ? branches.find(b => String(b.id) === String(effectiveMyBranchId))?.name : '')
    );

    const matchesBranchScope = (emp) => {
      const eBranchId = getEmpBranchId(emp);
      if (effectiveMyBranchId != null && eBranchId != null) {
        return String(eBranchId) === String(effectiveMyBranchId);
      }
      const eBranchName = normStr(resolveEmpBranchName(emp));
      if (resolvedMyBranchWithDept && eBranchName) {
        return eBranchName === resolvedMyBranchWithDept;
      }
      return false;
    };

  const hasBranchScope = effectiveMyBranchId != null || Boolean(resolvedMyBranchWithDept);
  const hasDeptScope = myDeptId != null || Boolean(resolvedMyDept);

  if (userRole === 'Manager') {
    return allEmployees.filter(emp => {
      const eRole = normalizeRole(emp.roleName || emp.role);
      if (eRole !== 'Employee' && eRole !== 'Hr') return false;

      if (eRole === 'Hr') {
        if (hasBranchScope) return matchesBranchScope(emp);
        if (hasDeptScope) return matchesDept(emp);
        return false;
      }

      // eRole === 'Employee': direct reports or same-department employees without another explicit manager
      const mId = getMgrId(emp);
      const mName = getMgrName(emp);
      if (mId != null && myIds.size > 0 && myIds.has(String(mId))) return true;
      if (mName && myName && mName === myName) return true;

      const hasOtherMgr =
        (mId != null && myIds.size > 0 && !myIds.has(String(mId))) ||
        (mName && myName && mName !== myName);
      if (hasOtherMgr) return false;

      if (hasDeptScope) {
        return matchesDept(emp) && (!hasBranchScope || !resolveEmpBranchName(emp) || matchesBranchScope(emp));
      }
      if (hasBranchScope) return matchesBranchScope(emp);
      return false;
    });
  }

  if (userRole === 'Hr') {
    return allEmployees.filter(emp => {
      const eRole = normalizeRole(emp.roleName || emp.role);
      if (eRole !== 'Employee' && eRole !== 'Manager') return false;

      const hId = getHrIdVal(emp);
      if (hId != null && myIds.size > 0) {
        return myIds.has(String(hId));
      }
      if (hasBranchScope) return matchesBranchScope(emp);
      if (hasDeptScope) return matchesDept(emp);
      return false;
    });
  }

  // Employee role: shows only her own Manager and HR (not all employees)
  const myMgrId = getMgrId(myRecord) ?? getMgrId(currentUser);
  const myMgrName = getMgrName(myRecord) || getMgrName(currentUser);
  const myHrId = getHrIdVal(myRecord) ?? getHrIdVal(currentUser);
  const myHrName = getHrName(myRecord) || getHrName(currentUser);

  const matchesEmpIdOrName = (emp, targetId, targetName) => {
    if (targetId != null && [emp.id, emp.employeeId, emp.userId].some(v => v != null && String(v) === String(targetId))) {
      return true;
    }
    if (targetName && normStr(emp.name) === targetName) {
      return true;
    }
    return false;
  };

  const hasMatchedDirectMgr =
    (myMgrId != null || Boolean(myMgrName)) &&
    allEmployees.some(emp => normalizeRole(emp.roleName || emp.role) === 'Manager' && matchesEmpIdOrName(emp, myMgrId, myMgrName));

  const hasMatchedDirectHr =
    (myHrId != null || Boolean(myHrName)) &&
    allEmployees.some(emp => normalizeRole(emp.roleName || emp.role) === 'Hr' && matchesEmpIdOrName(emp, myHrId, myHrName));

  return allEmployees.filter(emp => {
    const eRole = normalizeRole(emp.roleName || emp.role);
    if (eRole !== 'Manager' && eRole !== 'Hr') return false;

    if (eRole === 'Hr') {
      if (hasMatchedDirectHr) {
        return matchesEmpIdOrName(emp, myHrId, myHrName);
      }
      if (hasBranchScope) return matchesBranchScope(emp);
      if (hasDeptScope) return matchesDept(emp);
      return false;
    }

    // eRole === 'Manager'
    if (hasMatchedDirectMgr) {
      return matchesEmpIdOrName(emp, myMgrId, myMgrName);
    }
    if (hasDeptScope) {
      return matchesDept(emp) && (!hasBranchScope || !resolveEmpBranchName(emp) || matchesBranchScope(emp));
    }
    if (hasBranchScope) return matchesBranchScope(emp);
    return false;
  });
  }, [
    isAdmin,
    userRole,
    allEmployees,
    currentUser,
    branches,
    allDepartments,
    resolveEmpBranchName,
    resolveEmpDeptName,
  ]);

  // Dynamic Branch -> Department -> Role filter options from visible scope
  const branchFilterOptions = useMemo(() => {
    const set = new Set();
    roleScopedEmployees.forEach(emp => {
      const bName = resolveEmpBranchName(emp);
      if (bName) set.add(bName);
    });
    if (isAdmin) {
      branches.forEach(b => {
        if (b?.name) set.add(b.name.trim());
      });
    }
    return [...set].sort();
  }, [roleScopedEmployees, resolveEmpBranchName, isAdmin, branches]);

  const departmentFilterOptions = useMemo(() => {
    const set = new Set();
    roleScopedEmployees.forEach(emp => {
      const bName = resolveEmpBranchName(emp);
      if (filterBranch !== 'ALL' && bName !== filterBranch) return;
      const dName = resolveEmpDeptName(emp);
      if (dName) set.add(dName);
    });
    if (isAdmin) {
      const branchObj = branches.find(b => b.name?.trim() === filterBranch);
      allDepartments.forEach(d => {
        if (!d?.name) return;
        if (filterBranch !== 'ALL' && branchObj && String(d.branchId) !== String(branchObj.id)) return;
        set.add(d.name.trim());
      });
    }
    return [...set].sort();
  }, [roleScopedEmployees, filterBranch, resolveEmpBranchName, resolveEmpDeptName, isAdmin, branches, allDepartments]);

  const roleFilterOptions = useMemo(() => {
    const set = new Set();
    roleScopedEmployees.forEach(emp => {
      const rName = emp?.roleName || (typeof emp?.role === 'string' ? emp.role : emp?.role?.name) || '';
      if (rName) set.add(String(rName).trim());
    });
    return [...set].sort();
  }, [roleScopedEmployees]);

  const filteredEmployees = roleScopedEmployees.filter(emp => {
    const bName = resolveEmpBranchName(emp);
    const dName = resolveEmpDeptName(emp);
    const rawRole = emp.roleName || (typeof emp.role === 'string' ? emp.role : emp.role?.name) || '';
    const rName = rawRole ? String(rawRole).trim() : '';

    if (filterBranch !== 'ALL' && bName !== filterBranch) return false;
    if (filterDepartment !== 'ALL' && dName !== filterDepartment) return false;
    if (filterRole !== 'ALL' && rName !== filterRole) return false;

    const query = searchName.toLowerCase().trim();
    if (!query) return true;
    return (
      (emp.name && emp.name.toLowerCase().includes(query)) ||
      (emp.email && emp.email.toLowerCase().includes(query)) ||
      (emp.employeeCode && emp.employeeCode.toLowerCase().includes(query)) ||
      (dName && dName.toLowerCase().includes(query)) ||
      (emp.designation && emp.designation.toLowerCase().includes(query)) ||
      (rName && rName.toLowerCase().includes(query)) ||
      (bName && bName.toLowerCase().includes(query))
    );
  });

  const totalItems = filteredEmployees.length;
  const totalPages = Math.ceil(totalItems / rowsPerPage);
  const startIndex = page * rowsPerPage;
  const currentEmployees = filteredEmployees.slice(startIndex, startIndex + rowsPerPage);

  useEffect(() => {
    setPage(0);
  }, [searchName, filterBranch, filterDepartment, filterRole]);

  useEffect(() => {
    if (totalPages > 0 && page >= totalPages) {
      setPage(totalPages - 1);
    }
  }, [totalPages, page]);

  useEffect(() => {
    fetchEmployees();
    fetchBranches();
    fetchRoles();
    fetchAllDepartments();
    fetchGrades();
    fetchDesignations();
  }, []);

  const cleanName = (name) => {
    if (!name) return '';
    let cleaned = name.replace(/\s+null\s*/gi, ' ').replace(/\s+null$/i, '');
    cleaned = cleaned.replace(/^null\s+/i, '');
    cleaned = cleaned.trim();
    return cleaned || name;
  };

  const fetchBranches = async () => {
    setLoadingBranches(true);
    try {
      const res = await axios.get(`${BASE_URL}/branches/list?flag=0`, axiosConfig);
      if (res.data?.status === 200) setBranches(res.data.response);
    } catch { toast.error('Error', 'Failed to fetch branches'); }
    finally { setLoadingBranches(false); }
  };

  const fetchAllDepartments = async () => {
    setLoadingDepartments(true);
    try {
      const res = await axios.get(`${BASE_URL}/departments/list?flag=0`, axiosConfig);
      if (res.data?.status === 200) {
        setAllDepartments(res.data.response);
        setDepartments(res.data.response);
      }
    } catch { toast.error('Error', 'Failed to fetch departments'); }
    finally { setLoadingDepartments(false); }
  };

  const fetchRoles = async () => {
    setLoadingRoles(true);
    try {
      const res = await axios.get(`${BASE_URL}/roles/list?flag=0`, axiosConfig);
      if (res.data?.status === 200) setRoles(res.data.response);
    } catch { toast.error('Error', 'Failed to fetch roles'); }
    finally { setLoadingRoles(false); }
  };

  const fetchGrades = async () => {
    setLoadingGrades(true);
    try {
      const res = await axios.get(`${BASE_URL}/api/grades`, axiosConfig);
      if (res.data?.status === 200) setGrades(res.data.response || []);
    } catch { toast.error('Error', 'Failed to fetch grades'); }
    finally { setLoadingGrades(false); }
  };

  const filterDepartmentsByBranch = (branchId) => {
    if (!branchId) { setDepartments(allDepartments); return; }
    setDepartments(allDepartments.filter(d => d.branchId === parseInt(branchId)));
  };

  // ─── CHILDREN NAMES HANDLER ──────────────────────────────────────────
  useEffect(() => {
    const currentLength = childrenNames.length;
    if (childrenCount > currentLength) {
      const newNames = [...childrenNames];
      for (let i = currentLength; i < childrenCount; i++) {
        newNames.push('');
      }
      setChildrenNames(newNames);
    } else if (childrenCount < currentLength) {
      setChildrenNames(childrenNames.slice(0, childrenCount));
    }
  }, [childrenCount]);

  const handleChildNameChange = (index, value) => {
    const updated = [...childrenNames];
    updated[index] = value;
    setChildrenNames(updated);
  };

  // ─── QUALIFICATION HANDLERS ──────────────────────────────────────────
  // const addOrUpdateQualification = () => {
  //   if (!qualificationFormData.level) {
  //     toast.warning('Validation', 'Please select education level');
  //     return;
  //   }
  //   if (!qualificationFormData.year) {
  //     toast.warning('Validation', 'Please enter passing year');
  //     return;
  //   }

  //   const formData = { ...qualificationFormData };
    
  //   // For graduation and above, university and degree are required
  //   if (['graduation', 'post_graduation', 'phd'].includes(formData.level)) {
  //     if (!formData.university) {
  //       toast.warning('Validation', 'Please enter university name');
  //       return;
  //     }
  //     if (!formData.degree) {
  //       toast.warning('Validation', 'Please enter degree name');
  //       return;
  //     }
  //   } else {
  //     // For 10th, 12th, diploma, other - board and percentage required
  //     if (!formData.board) {
  //       toast.warning('Validation', 'Please enter board name');
  //       return;
  //     }
  //     if (!formData.percentage) {
  //       toast.warning('Validation', 'Please enter percentage');
  //       return;
  //     }
  //   }

  //   if (editingQualificationIndex !== null) {
  //     const updated = [...qualifications];
  //     updated[editingQualificationIndex] = { ...formData };
  //     setQualifications(updated);
  //     toast.success('Success', 'Qualification updated successfully');
  //   } else {
  //     setQualifications([...qualifications, { ...formData }]);
  //     toast.success('Success', 'Qualification added successfully');
  //   }
  //   resetQualificationForm();
  // };

  const editQualification = (index) => {
    setEditingQualificationIndex(index);
    setQualificationFormData({ ...qualifications[index] });
    setShowQualificationForm(true);
  };

  const removeQualification = (index) => {
    setQualifications(qualifications.filter((_, i) => i !== index));
    toast.success('Success', 'Qualification removed successfully');
  };

  const resetQualificationForm = () => {
    setQualificationFormData({
      level: '10th',
      board: '',
      percentage: '',
      year: '',
      university: '',
      degree: '',
      cgpa: ''
    });
    setEditingQualificationIndex(null);
    setShowQualificationForm(false);
  };

  // ─── EXPERIENCE HANDLERS ─────────────────────────────────────────────
  

  

  const removeExperience = (index) => {
    setExperiences(experiences.filter((_, i) => i !== index));
    toast.success('Success', 'Experience removed successfully');
  };

  
  // ─── NOMINEE HANDLERS ────────────────────────────────────────────────
  const addOrUpdateNominee = () => {
    if (!nomineeFormData.name.trim()) {
      toast.warning('Validation', 'Please enter nominee name');
      return;
    }
    if (!nomineeFormData.relation) {
      toast.warning('Validation', 'Please select relation');
      return;
    }
    
    if (editingNomineeIndex !== null) {
      const updated = [...nomineeList];
      updated[editingNomineeIndex] = { ...nomineeFormData };
      setNomineeList(updated);
      toast.success('Success', 'Nominee updated successfully');
    } else {
      const newSerialNo = nomineeList.length + 1;
      setNomineeList([...nomineeList, { ...nomineeFormData, serialNo: newSerialNo }]);
      toast.success('Success', 'Nominee added successfully');
    }
    resetNomineeForm();
  };

  const editNominee = (index) => {
    setEditingNomineeIndex(index);
    setNomineeFormData({ ...nomineeList[index] });
    setShowNomineeForm(true);
  };

  const removeNominee = (index) => {
    setNomineeList(nomineeList.filter((_, i) => i !== index));
    const reordered = nomineeList.filter((_, i) => i !== index).map((item, idx) => ({
      ...item,
      serialNo: idx + 1
    }));
    setNomineeList(reordered);
    toast.success('Success', 'Nominee removed successfully');
  };

  const resetNomineeForm = () => {
    setNomineeFormData({ serialNo: '', name: '', relation: '', phone: '' });
    setEditingNomineeIndex(null);
    setShowNomineeForm(false);
  };

  // ──────────────── BULK UPLOAD HANDLERS ──────────────────────────────
  const handleFileSelect = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    
    const allowedExtensions = ['.xlsx', '.xls', '.csv'];
    const fileName = file.name.toLowerCase();
    const hasValidExtension = allowedExtensions.some(ext => fileName.endsWith(ext));
    
    if (!hasValidExtension) {
      toast.error('Invalid File', 'Please upload an Excel (.xlsx, .xls) or CSV file');
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    
    if (file.size > 5 * 1024 * 1024) {
      toast.error('File Too Large', 'File size should not exceed 5MB');
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    
    setSelectedFile(file);
  };

  const handleBulkUpload = async () => {
    if (!selectedFile) {
      toast.warning('No File', 'Please select a file to upload');
      return;
    }

    setUploading(true);

    try {
      const formData = new FormData();
      formData.append('file', selectedFile);

      const uploadConfig = {
        headers: {
          Authorization: `Bearer ${getAuthToken()}`
        }
      };

      const res = await axios.post(
        `${BASE_URL}/api/employees/bulk-upload`,
        formData,
        uploadConfig
      );

      if (res.data?.status === 200) {
        toast.success('Success', res.data?.message || 'Employees uploaded successfully');
        setShowBulkUploadModal(false);
        setSelectedFile(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
        fetchEmployees();
      } else {
        toast.error('Error', res.data?.message || 'Failed to upload employees');
      }
    } catch (err) {
      console.error('Bulk upload error:', err);
      const errorMessage = err.response?.data?.message || 'Failed to upload employees';
      toast.error('Upload Failed', errorMessage);
    } finally {
      setUploading(false);
    }
  };

  const downloadSampleTemplate = () => {
    const headers = [
      'Name', 'Email', 'Password', 'Phone', 'Branch ID', 
      'Department ID', 'Role ID', 'Grade ID', 'Joining Date',
      'Address', 'Bank Account', 'UAN', 'PAN'
    ];
    
    const csvContent = headers.join(',');
    
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', 'employee_bulk_upload_template.csv');
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    
    toast.success('Template Downloaded', 'Fill in the template and upload it back');
  };
 
  // ──────────────── FORM HANDLERS ─────────────────────────────────────
  const handleChange = (field, value) => {
    if (field === 'phone') value = value.replace(/\D/g, '').slice(0, 10);
    if (field === 'name' && /\d/.test(value)) return;
    if (field === 'pan') value = value.toUpperCase();

    const updated = { ...formData, [field]: value };
    setFormData(updated);
    if (touched[field]) {
      setErrors(prev => ({ ...prev, [field]: validate(field, value, editMode) }));
    }
  };

  const handleBlur = (field) => {
    setTouched(prev => ({ ...prev, [field]: true }));
    setErrors(prev => ({ ...prev, [field]: validate(field, formData[field], editMode) }));
  };

  const handleBranchChange = (branchId) => {
    const updated = { ...formData, branchId, departmentId: '' };
    setFormData(updated);
    filterDepartmentsByBranch(branchId);
    if (touched.branchId) setErrors(prev => ({ ...prev, branchId: validate('branchId', branchId) }));
    if (touched.departmentId) setErrors(prev => ({ ...prev, departmentId: 'This field is required' }));
  };

  // ─── SUBMIT HANDLER ───────────────────────────────────────── ─────────
  const handleSubmit = async (e) => { 
    e.preventDefault();

    const allFields = [
      'name', 'email', 'phone', 'password',
      'branchId', 'departmentId', 'roleId', 'gradeId',
      'joiningDate', 'address',
      'bankAccount', 'uan', 'pan',
      'designationId'
    ];

    setTouched(allFields.reduce((a, f) => ({ ...a, [f]: true }), {}));

    const errs = validateAll(formData, editMode);
    setErrors(errs);

    if (Object.keys(errs).length > 0) {
      toast.warning('Validation Error', 'Please fix the highlighted fields');
      return;
    }

    setSubmitting(true);

    try {
      const employeeData = {
  name: formData.name.trim(),
  email: formData.email.trim(),
  phone: formData.phone,
  joiningDate: formData.joiningDate || null,
  roleId: parseInt(formData.roleId),
  departmentId: parseInt(formData.departmentId),
  branchId: parseInt(formData.branchId),
  designationId: parseInt(formData.designationId),
  gradeId: formData.gradeId ? parseInt(formData.gradeId) : null,
  address: formData.address.trim(),
  profilePicture: formData.profilePicture,
  bankAccount: formData.bankAccount,
  uan: formData.uan,
  pan: formData.pan,

  marriedStatus: marriedStatus || null,
  childrenCount: parseInt(childrenCount) || 0,
  childrenNames: childrenNames.filter(n => n.trim() !== '').map(n => n.trim()),
  fatherName: fatherName,
  motherName: motherName,

  qualifications: qualifications.map(q => ({
    level: q.level,
    degree: q.degree || null,
    board: q.board || null,
    university: q.university || null,
    institution: q.university || null,
    year: q.year ? parseInt(q.year) : null,
    cgpa: q.cgpa ? String(q.cgpa) : null,
    percentage: q.percentage ? String(q.percentage) : null,
    grade: q.grade || null
  })),

  experiences: experiences.map(e => ({
    company: e.company,
    position: e.position,
    startDate: e.startDate || null,
    endDate: e.endDate || null
  })),

  nomineeList: nomineeList.map(n => ({
    serialNo: n.serialNo,
    name: n.name,
    relation: n.relation,
    phone: n.phone
  }))
};

      if (editMode) {
        const res = await axios.put(
          `${BASE_URL}/api/employees/${selectedEmployee.id}`,
          employeeData,
          axiosConfig
        );

        if (res.data?.status === 200) {
          toast.success('Success', 'Employee updated successfully');
          resetForm();
          setView('list');
          await fetchEmployees(selectedEmployee.id);
        } else {
          toast.error('Error', res.data?.message || 'Failed to update');
        }
      } else {
        employeeData.password = formData.password;
        const res = await axios.post(
          `${BASE_URL}/api/employees/create`,
          employeeData,
          axiosConfig
        );

        if (res.data?.status === 200) {
          toast.success('Success', 'Employee created successfully');
          resetForm();
          setView('list');
          fetchEmployees();
        } else {
          toast.error('Error', res.data?.message || 'Failed to create');
        }
      }
    } catch (err) {
      toast.error('Error', err.response?.data?.message || 'Something went wrong');
    } finally {
      setSubmitting(false);
    }
  };

  const confirmDelete = (emp) => { setEmployeeToDelete(emp); setShowDeleteModal(true); };
  
  const handleDelete = async () => {
    if (!employeeToDelete) return;
    try {
      const res = await axios.delete(`${BASE_URL}/api/employees/${employeeToDelete.id}`, axiosConfig);
      if (res.data?.status === 200) {
        toast.success('Success', `${employeeToDelete.name} deleted`);
        setShowDeleteModal(false); setEmployeeToDelete(null); fetchEmployees();
      } else { toast.error('Error', res.data?.message || 'Failed to delete'); }
    } catch (err) { toast.error('Error', err.response?.data?.message || 'Failed to delete'); }
  };

  // ─── EDIT HANDLER ────────────────────────────────────────────────────
 const handleEdit = async (emp) => {
  setSelectedEmployee(emp);

  // Full profile API se data lo (IDs + family + qualifications + experiences + nominees)
  let p = emp;
  try {
    const res = await axios.get(
      `${BASE_URL}/api/employees/profile/${encodeURIComponent(emp.email)}`,
      axiosConfig
    );
    if (res.data?.status === 200 && res.data?.response) {
      p = { ...emp, ...res.data.response };
    }
  } catch (err) {
    console.error('Profile load error:', err);
    toast.warning('Profile', 'Could not load full profile, using list data');
  }

  const fd = {
    name: cleanName(p.name || ''),
    email: p.email || '',
    password: '',
    phone: p.phone || '',
    joiningDate: p.joiningDate || '',
    roleId: p.roleId ?? '',
    departmentId: p.departmentId ?? '',
    branchId: p.branchId ?? '',
    gradeId: p.gradeId ?? '',
    address: p.address || '',
    profilePicture: p.profilePicture || '',
    bankAccount: p.bankAccount || '',
    uan: p.uan || '',
    pan: p.pan || '',
    designationId: p.designationId ?? ''
  };

  // Fallback: agar IDs na mili to naam se match karo
  if (!fd.branchId && p.branchName) {
    const b = branches.find(x => x.name === p.branchName);
    if (b) fd.branchId = b.id;
  }
  if (!fd.departmentId && p.departmentName) {
    const d = allDepartments.find(x => x.name === p.departmentName);
    if (d) fd.departmentId = d.id;
  }
  if (!fd.roleId && p.roleName) {
    const r = roles.find(x => x.name === p.roleName);
    if (r) fd.roleId = r.id;
  }
  if (!fd.designationId && p.designation) {
    const ds = designations.find(x => x.designationName === p.designation);
    if (ds) fd.designationId = ds.id;
  }
  if (fd.branchId) filterDepartmentsByBranch(fd.branchId);

  // Family
  const names = Array.isArray(p.childrenNames) ? p.childrenNames : [];
  setMarriedStatus(p.marriedStatus || '');
  setChildrenNames(names);
  setChildrenCount(p.childrenCount ?? names.length);
  setFatherName(p.fatherName || '');
  setMotherName(p.motherName || '');

  // Qualifications (purane "institution" ko "university" mein map karo)
  setQualifications((p.qualifications || []).map(q => ({
    level: q.level || '',
    year: q.year ?? '',
    degree: q.degree || '',
    board: q.board || '',
    university: q.university || q.institution || '',
    cgpa: q.cgpa ?? '',
    percentage: q.percentage ?? '',
    grade: q.grade || ''
  })));

  // Experiences
  setExperiences((p.experiences || []).map(e => ({
    company: e.company || '',
    position: e.position || '',
    startDate: e.startDate || '',
    endDate: e.endDate || ''
  })));

  // Nominees
  setNomineeList((p.nomineeList || []).map((n, i) => ({
    serialNo: n.serialNo ?? i + 1,
    name: n.name || '',
    relation: n.relation || '',
    phone: n.phone || ''
  })));

  setFormData(fd);
  setErrors({});
  setTouched({});
  setEditMode(true);
  setView('form');
};


  const resetForm = () => {
    setFormData({
      name: '', email: '', password: '', phone: '',
      joiningDate: '', roleId: '', departmentId: '',
      branchId: '', gradeId: '', address: '',
      profilePicture: '', bankAccount: '', uan: '', pan: '',
      designationId: ''
    });
    setErrors({}); setTouched({});
    setEditMode(false); setSelectedEmployee(null);
    setMarriedStatus('');
    setChildrenCount(0);
    setChildrenNames([]);
    setQualifications([]);
    setExperiences([]);
    setFatherName('');
    setMotherName('');
    setNomineeList([]);
    resetNomineeForm();
    resetQualificationForm();
    resetExperienceForm();
  };

  const formatDate = (d) => {
    if (!d) return '—';
    return new Date(d).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  };

  const getInitials = (fullName) => {
    if (!fullName) return '?';
    const cleanedName = cleanName(fullName);
    const nameParts = cleanedName.trim().split(/\s+/);
    if (nameParts.length === 1) {
      return nameParts[0].charAt(0).toUpperCase();
    }
    const firstInitial = nameParts[0].charAt(0);
    const lastInitial = nameParts[nameParts.length - 1].charAt(0);
    return (firstInitial + lastInitial).toUpperCase();
  };

  const avatarColors = [
    { bg: '#ede9fe', color: '#5b21b6' }, { bg: '#fff0e8', color: '#c2410c' },
    { bg: '#d1fae5', color: '#065f46' }, { bg: '#fef3c7', color: '#92400e' },
    { bg: '#e0e7ff', color: '#3730a3' }, { bg: '#fce7f3', color: '#9d174d' },
  ];
  const getAvatarColor = (name = '') => avatarColors[(name.charCodeAt(0) || 0) % avatarColors.length];

  const isFieldOk = (f) => touched[f] && !errors[f] && (typeof formData[f] === 'string' ? formData[f].trim() : formData[f]);
  const isFieldErr = (f) => touched[f] && !!errors[f];

  const getNormalizedRole = () => {
    try {
      const uData = JSON.parse(localStorage.getItem(STORAGE_KEYS.USER_DATA) || '{}');
      const raw = localStorage.getItem(STORAGE_KEYS.ROLE) ||
                  localStorage.getItem('roleName') ||
                  localStorage.getItem('role') ||
                  localStorage.getItem('userRole') ||
                  user?.role ||
                  user?.roleName ||
                  user?.role?.name ||
                  uData?.role ||
                  uData?.roleName ||
                  uData?.role?.name;
      if (raw) {
        let str = typeof raw === 'object' ? (raw.name || raw.roleName || raw.role || '') : String(raw);
        if (str.toUpperCase().startsWith('ROLE_')) str = str.substring(5);
        const up = str.toUpperCase().replace(/[\s_-]+/g, '');
        if (up === 'ADMIN' || up === 'ADMINISTRATOR' || up === 'SUPERADMIN') return 'Admin';
        if (up === 'HR' || up === 'HUMANRESOURCE' || up === 'HUMANRESOURCES' || up === 'HROFFICER' || up === 'HRMANAGER') return 'Hr';
        if (up === 'MANAGER') return 'Manager';
        return 'Employee';
      }
    } catch {}
    return 'Employee';
  };

  const isEmployee = getNormalizedRole() === 'Employee';
  const canManageEmployees = !isEmployee;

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

  // ─── HELPER: Get level display name ──────────────────────────────────
  // const getLevelLabel = (level) => {
  //   const found = EDUCATION_LEVELS.find(l => l.value === level);
  //   return found ? found.label : level;
  // };

  if (loading && view === 'list' && allEmployees.length === 0) {
    return <LoadingSpinner message="Loading employees..." />;
  }

  return (
    <div className="emp-root">
      <div className="emp-header" style={{ justifyContent: view !== 'list' ? 'space-between' : 'space-between', flexWrap: 'wrap', gap: '12px' }}>
        {canManageEmployees && view !== 'list' ? (
          <>
            <div>
              <h1 className="emp-title">{editMode ? 'Edit Employee' : 'Add Employee'}</h1>
              <p className="emp-subtitle">{editMode ? 'Update employee information' : 'Enter new employee details'}</p>
            </div>
            <button className="emp-back-btn" onClick={() => { setView('list'); resetForm(); }}>
              <FaArrowLeft size={12} /> Back to List
            </button>
          </>
        ) : (
          <>
            <div>
              <h1 className="emp-title">{isEmployee ? 'Manager & HR Directory' : 'Employee Directory'}</h1>
              <p className="emp-subtitle">{totalItems} total {isEmployee ? 'contacts' : 'employees'}</p>
            </div>
            {canManageEmployees && (
              <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                <button className="emp-bulk-btn" onClick={() => setShowBulkUploadModal(true)}>
                  <FaUpload size={13} /> Bulk Upload
                </button>
                <button className="emp-add-btn" onClick={() => { resetForm(); setView('form'); }}>
                  <FaUserPlus size={13} /> Add Employee
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {view === 'list' || !canManageEmployees ? (
        <>
          <div className="emp-search-bar" style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
            <div className="emp-search-wrap" style={{ flex: '1 1 260px', minWidth: '220px' }}>
              <FaSearch className="emp-search-icon" size={12} />
              <input
                className="emp-search-input"
                type="text"
                placeholder="Search by name, email, department, role or branch…"
                value={searchName}
                onChange={(e) => setSearchName(e.target.value)}
              />
              {searchName && (
                <button className="emp-search-clear" onClick={() => setSearchName('')}>
                  <FaTimes size={11} />
                </button>
              )}
            </div>

            {branchFilterOptions.length > 0 && (
              <select
                value={filterBranch}
                onChange={(e) => {
                  setFilterBranch(e.target.value);
                  setFilterDepartment('ALL');
                }}
                style={{
                  height: '38px',
                  padding: '0 12px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  fontSize: '13px',
                  background: '#fff',
                  color: '#0f172a',
                  cursor: 'pointer',
                }}
              >
                <option value="ALL">All Branches ({branchFilterOptions.length})</option>
                {branchFilterOptions.map(b => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            )}

            {departmentFilterOptions.length > 0 && (
              <select
                value={filterDepartment}
                onChange={(e) => setFilterDepartment(e.target.value)}
                style={{
                  height: '38px',
                  padding: '0 12px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  fontSize: '13px',
                  background: '#fff',
                  color: '#0f172a',
                  cursor: 'pointer',
                }}
              >
                <option value="ALL">All Departments ({departmentFilterOptions.length})</option>
                {departmentFilterOptions.map(d => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            )}

            {roleFilterOptions.length > 0 && (
              <select
                value={filterRole}
                onChange={(e) => setFilterRole(e.target.value)}
                style={{
                  height: '38px',
                  padding: '0 12px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  fontSize: '13px',
                  background: '#fff',
                  color: '#0f172a',
                  cursor: 'pointer',
                }}
              >
                <option value="ALL">All Roles ({roleFilterOptions.length})</option>
                {roleFilterOptions.map(r => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            )}

            {(filterBranch !== 'ALL' || filterDepartment !== 'ALL' || filterRole !== 'ALL' || searchName) && (
              <button
                type="button"
                onClick={() => {
                  setFilterBranch('ALL');
                  setFilterDepartment('ALL');
                  setFilterRole('ALL');
                  setSearchName('');
                }}
                style={{
                  height: '38px',
                  padding: '0 12px',
                  borderRadius: '8px',
                  border: '1px solid #fca5a5',
                  background: '#fef2f2',
                  color: '#dc2626',
                  fontSize: '12.5px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <FaTimes size={10} /> Reset
              </button>
            )}
          </div>

          <div className="emp-table-card">
            <div className="emp-table-wrap">
              <table className="emp-table">
                <thead>
                  <tr>
                    <th style={{ width: 44 }}>#</th>
                    <th>Employee</th>
                    <th>Department</th>
                    <th>Designation</th>
                    <th>Role</th>
                    <th>Branch</th>
                    <th>Joined</th>
                    {canManageEmployees && <th style={{ width: 80, textAlign: 'center' }}>Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {currentEmployees.length > 0 ? currentEmployees.map((emp, idx) => {
                    const cleanedName = cleanName(emp.name);
                    const ac = getAvatarColor(cleanedName);
                    const initials = getInitials(cleanedName);
                    return (
                      <tr key={emp.id} className="emp-row">
                        <td className="emp-sno">{startIndex + idx + 1}</td>
                        <td>
                          <div className="emp-info-cell">
                            <div className="emp-avatar" style={{ background: ac.bg, color: ac.color }}>
                              {initials}
                            </div>
                            <div>
                              <div className="emp-name">{cleanedName || '—'}</div>
                              <div className="emp-email">{emp.email}</div>
                            </div>
                          </div>
                        </td>
                        <td>
                          {emp.departmentName
                            ? <span className="emp-pill emp-pill--indigo">{emp.departmentName}</span>
                            : <span className="emp-dash">—</span>}
                        </td>
                        <td>
                          {emp.designation
                            ? <span className="emp-pill emp-pill--teal">{emp.designation}</span>
                            : <span className="emp-dash">—</span>}
                        </td>
                        <td>
                          {emp.roleName
                            ? <span className="emp-pill emp-pill--coral">{emp.roleName}</span>
                            : <span className="emp-dash">—</span>}
                        </td>
                        <td className="emp-branch">{emp.branchName || <span className="emp-dash">—</span>}</td>
                        <td className="emp-date">{formatDate(emp.joiningDate)}</td>
                        {canManageEmployees && (
                          <td>
                            <div className="emp-actions">
                              <button className="emp-act emp-act--edit" onClick={() => handleEdit(emp)} title="Edit">
                                <FaEdit size={12} />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  }) : (
                    <tr>
                      <td colSpan={canManageEmployees ? 8 : 7} className="emp-empty">
                        <div className="emp-empty-inner">
                          <span className="emp-empty-icon">👤</span>
                          <p>No employees found</p>
                          <small>Try a different search or add a new employee</small>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {totalItems > 0 && (
              <div className="emp-pagination" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', padding: '12px 16px', background: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                  <span className="emp-page-info" style={{ color: '#475569', fontSize: '13px', fontWeight: 500 }}>
                    Showing {startIndex + 1}–{Math.min(startIndex + rowsPerPage, totalItems)} of {totalItems} employees
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ fontSize: '12px', color: '#64748b' }}>Per page:</span>
                    <select
                      value={rowsPerPage >= 1000 ? 1000 : rowsPerPage}
                      onChange={(e) => {
                        setRowsPerPage(Number(e.target.value));
                        setPage(0);
                      }}
                      style={{
                        padding: '4px 8px',
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        fontSize: '12px',
                        background: '#fff',
                        cursor: 'pointer'
                      }}
                    >
                      <option value={10}>10</option>
                      <option value={25}>25</option>
                      <option value={50}>50</option>
                      <option value={100}>100</option>
                      <option value={1000}>All ({totalItems})</option>
                    </select>
                  </div>
                </div>
                {totalPages > 1 && (
                  <div className="emp-page-controls">
                    <button className="emp-page-btn" disabled={page === 0} onClick={() => setPage(page - 1)}>← Prev</button>
                    {getPaginationRange().map((pg, i) =>
                      pg === '...' ? (
                        <span key={`dots-${i}`} className="emp-page-dots">…</span>
                      ) : (
                        <button key={pg} className={`emp-page-num ${pg === page ? 'active' : ''}`} onClick={() => setPage(pg)}>
                          {pg + 1}
                        </button>
                      )
                    )}
                    <button className="emp-page-btn" disabled={page + 1 >= totalPages} onClick={() => setPage(page + 1)}>Next →</button>
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      ) : (
        // ─── FORM VIEW ────────────────────────────────────────────────
        <div className="emp-form-wrap">
          <form onSubmit={handleSubmit} className="emp-form-compact">
            {/* Personal Information */}
            <div className="emp-form-section-compact">
              <div className="emp-section-label">Personal Information</div>
              <div className="emp-form-grid-3col">
                <div className={`emp-field-compact ${isFieldErr('name') ? 'has-error' : ''} ${isFieldOk('name') ? 'has-ok' : ''}`}>
                  <label className="required">Full Name</label>
                  <input
                    type="text"
                    placeholder="Enter full name"
                    value={formData.name}
                    maxLength={50}
                    onChange={(e) => handleChange('name', e.target.value)}
                    onBlur={() => handleBlur('name')}
                  />
                  <FieldError msg={errors.name} />
                </div>

                <div className={`emp-field-compact ${isFieldErr('email') ? 'has-error' : ''} ${isFieldOk('email') ? 'has-ok' : ''}`}>
                  <label className="required">Email</label>
                  <input
                    type="email"
                    placeholder="example@company.com"
                    value={formData.email}
                    maxLength={100}
                    onChange={(e) => handleChange('email', e.target.value)}
                    onBlur={() => handleBlur('email')}
                    disabled={editMode}
                  />
                  <FieldError msg={errors.email} />
                </div>

                {!editMode && (
                  <div className={`emp-field-compact ${isFieldErr('password') ? 'has-error' : ''} ${isFieldOk('password') ? 'has-ok' : ''}`}>
                    <label className="required">Password</label>
                    <input
                      type="password"
                      placeholder="Min 6 chars, letters + numbers"
                      value={formData.password}
                      maxLength={32}
                      onChange={(e) => handleChange('password', e.target.value)}
                      onBlur={() => handleBlur('password')}
                    />
                    <FieldError msg={errors.password} />
                  </div>
                )}

                <div className={`emp-field-compact ${isFieldErr('phone') ? 'has-error' : ''} ${isFieldOk('phone') ? 'has-ok' : ''}`}>
                  <label>Phone</label>
                  <input
                    type="tel"
                    placeholder="10-digit mobile"
                    value={formData.phone}
                    maxLength={10}
                    onChange={(e) => handleChange('phone', e.target.value)}
                    onBlur={() => handleBlur('phone')}
                  />
                  <FieldError msg={errors.phone} />
                </div>

                <div className={`emp-field-compact ${isFieldErr('bankAccount') ? 'has-error' : ''} ${isFieldOk('bankAccount') ? 'has-ok' : ''}`}>
                  <label>Bank Account</label>
                  <input
                    type="text"
                    placeholder="Account number"
                    value={formData.bankAccount}
                    maxLength={20}
                    onChange={(e) => handleChange('bankAccount', e.target.value)}
                    onBlur={() => handleBlur('bankAccount')}
                  />
                  <FieldError msg={errors.bankAccount} />
                </div>

                <div className={`emp-field-compact ${isFieldErr('uan') ? 'has-error' : ''} ${isFieldOk('uan') ? 'has-ok' : ''}`}>
                  <label>UAN</label>
                  <input
                    type="text"
                    placeholder="12-digit UAN"
                    value={formData.uan}
                    maxLength={12}
                    onChange={(e) => handleChange('uan', e.target.value)}
                    onBlur={() => handleBlur('uan')}
                  />
                  <FieldError msg={errors.uan} />
                </div>

                <div className={`emp-field-compact ${isFieldErr('pan') ? 'has-error' : ''} ${isFieldOk('pan') ? 'has-ok' : ''}`}>
                  <label>PAN</label>
                  <input
                    type="text"
                    placeholder="ABCDE1234F"
                    value={formData.pan}
                    maxLength={10}
                    onChange={(e) => handleChange('pan', e.target.value)}
                    onBlur={() => handleBlur('pan')}
                  />
                  <FieldError msg={errors.pan} />
                </div>
              </div>
            </div>

            <div className="emp-divider" />

            {/* Work Details */}
            <div className="emp-form-section-compact">
              <div className="emp-section-label">Work Details</div>
              <div className="emp-form-grid-3col">
                <div className={`emp-field-compact ${isFieldErr('branchId') ? 'has-error' : ''} ${isFieldOk('branchId') ? 'has-ok' : ''}`}>
                  <label className="required">Branch</label>
                  <select
                    value={formData.branchId}
                    onChange={(e) => handleBranchChange(e.target.value)}
                    onBlur={() => handleBlur('branchId')}
                    disabled={loadingBranches}
                  >
                    <option value="">Select branch</option>
                    {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                  <FieldError msg={errors.branchId} />
                </div>

                <div className={`emp-field-compact ${isFieldErr('departmentId') ? 'has-error' : ''} ${isFieldOk('departmentId') ? 'has-ok' : ''}`}>
                  <label className="required">Department</label>
                  <select
                    value={formData.departmentId}
                    onChange={(e) => handleChange('departmentId', e.target.value)}
                    onBlur={() => handleBlur('departmentId')}
                  >
                    <option value="">{!formData.branchId ? 'Select branch first' : 'Select department'}</option>
                    {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                  <FieldError msg={errors.departmentId} />
                </div>

                <div className={`emp-field-compact ${isFieldErr('designationId') ? 'has-error' : ''} ${isFieldOk('designationId') ? 'has-ok' : ''}`}>
                  <label className="required">Designation</label>
                  <select
                    value={formData.designationId}
                    onChange={(e) => handleChange('designationId', e.target.value)}
                    onBlur={() => handleBlur('designationId')}
                    disabled={loadingDesignations}
                  >
                    <option value="">{loadingDesignations ? 'Loading...' : 'Select designation'}</option>
                    {designations.map(d => (
                      <option key={d.id} value={d.id}>{d.designationName}</option>
                    ))}
                  </select>
                  {designations.length === 0 && !loadingDesignations && (
                    <small style={{ color: '#f59e0b', fontSize: '11px', marginTop: '4px', display: 'block' }}>
                      No designations loaded. Please check the API.
                    </small>
                  )}
                  <FieldError msg={errors.designationId} />
                </div>

                <div className={`emp-field-compact ${isFieldErr('roleId') ? 'has-error' : ''} ${isFieldOk('roleId') ? 'has-ok' : ''}`}>
                  <label className="required">Role</label>
                  <select
                    value={formData.roleId}
                    onChange={(e) => handleChange('roleId', e.target.value)}
                    onBlur={() => handleBlur('roleId')}
                    disabled={loadingRoles}
                  >
                    <option value="">Select role</option>
                    {roles.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                  </select>
                  <FieldError msg={errors.roleId} />
                </div>

                <div className={`emp-field-compact ${isFieldErr('gradeId') ? 'has-error' : ''} ${isFieldOk('gradeId') ? 'has-ok' : ''}`}>
                  <label>Grade</label>
                  <select
                    value={formData.gradeId}
                    onChange={(e) => handleChange('gradeId', e.target.value)}
                    onBlur={() => handleBlur('gradeId')}
                    disabled={loadingGrades}
                  >
                    <option value="">Select grade (optional)</option>
                    {grades.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                  </select>
                  <FieldError msg={errors.gradeId} />
                </div>

                <div className="emp-field-compact">
                  <label>Joining Date</label>
                  <input
                    type="date"
                    value={formData.joiningDate}
                    max={new Date().toISOString().split('T')[0]}
                    onChange={(e) => handleChange('joiningDate', e.target.value)}
                  />
                </div>
              </div>
            </div>

            <div className="emp-divider" />

            {/* Address */}
            <div className="emp-form-section-compact">
              <div className="emp-section-label">Address (Optional)</div>
              <div className={`emp-field-compact ${isFieldErr('address') ? 'has-error' : ''} ${isFieldOk('address') ? 'has-ok' : ''}`} style={{ gridColumn: 'span 3' }}>
                <textarea
                  rows={2}
                  placeholder="Enter address"
                  value={formData.address}
                  maxLength={200}
                  onChange={(e) => handleChange('address', e.target.value)}
                  onBlur={() => handleBlur('address')}
                />
                <FieldError msg={errors.address} />
              </div>
            </div>

            <div className="emp-divider" />

{/* ─── EDUCATION QUALIFICATIONS ─── */}
<div className="emp-form-section-compact">
    {/* HEADER */}
                  <div className="emp-section-label">

            <FaGraduationCap style={{ marginRight: '8px', }} />
            EDUCATIONAL QUALIFICATIONS
  
    </div>

    {/* EXISTING ROWS */}
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '16px' }}>
        {qualifications.map((item, idx) => (
            <div
                key={idx}
                style={{
                    display: 'grid',
                    gridTemplateColumns: '1.2fr 1.5fr 1.5fr 1fr 1fr 50px',
                    gap: '10px',
                    padding: '10px 14px',
                    backgroundColor: '#f8fafc',
                    borderRadius: '8px',
                    border: '1px solid #e5e7eb',
                    alignItems: 'center'
                }}
            >
                <span style={{
                    padding: '2px 10px',
                    borderRadius: '12px',
                    backgroundColor: '#f0f9ff',
                    color: '#0f0207',
                    fontSize: '12px',
                    fontWeight: '500',
                    textAlign: 'center',
                    width: 'fit-content'
                }}>
                    {getLevelLabel(item.level)}
                </span>

                <span style={{ fontSize: '13px', color: '#1e293b' }}>
                    {item.level === '10th' || item.level === '12th' ? item.board || '—' : item.degree || '—'}
                </span>

                <span style={{ fontSize: '13px', color: '#475569' }}>
                    {item.level === '10th' || item.level === '12th' ? '—' : (item.university || '—')}
                </span>

                <span style={{ fontSize: '13px', color: '#475569', textAlign: 'center' }}>
                    {item.year || '—'}
                </span>

                <span style={{ fontSize: '13px', color: '#475569' }}>
                    {item.level === '10th' || item.level === '12th'
                        ? (item.percentage ? `${item.percentage}%` : '—')
                        : (item.cgpa ? `${item.cgpa} CGPA` : '—')
                    }
                </span>

                <button
                    type="button"
                    onClick={() => deleteQualification(idx)}
                    style={{
                        padding: '4px',
                        borderRadius: '6px',
                        border: 'none',
                        backgroundColor: 'transparent',
                        color: '#94a3b8',
                        cursor: 'pointer',
                        fontSize: '14px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        transition: 'all 0.2s'
                    }}
                    onMouseEnter={(e) => {
                        e.currentTarget.style.color = '#ef4444';
                        e.currentTarget.style.backgroundColor = '#fef2f2';
                    }}
                    onMouseLeave={(e) => {
                        e.currentTarget.style.color = '#94a3b8';
                        e.currentTarget.style.backgroundColor = 'transparent';
                    }}
                    title="Delete Row"
                >
                    <FaTrash size={14} />
                </button>
            </div>
        ))}
    </div>

   
    {/* NEW ROW FORM */}
    <div style={{
        display: 'flex',
        gap: '10px',
        padding: '10px 14px',
        backgroundColor: '#ffffff',
        borderRadius: '8px',
        border: '2px solid #9d174d',
        alignItems: 'center'
    }}>
        <div style={{
            display: 'grid',
            gridTemplateColumns: '1.2fr 1.5fr 1.5fr 1fr 1fr',
            gap: '10px',
            flex: 1,
            alignItems: 'center'
        }}>
            {/* Level */}
            <select
                value={qualificationFormData.level}
                onChange={(e) => {
                    setQualificationFormData({
                        ...qualificationFormData,
                        level: e.target.value,
                        board: '',
                        university: '',
                        degree: '',
                        cgpa: '',
                        percentage: ''
                    });
                    setValidationError(''); 
                }}
                style={{
                    padding: '8px 10px',
                    border: '1px solid #d1d5db',
                    borderRadius: '6px',
                    fontSize: '12px',
                    backgroundColor: '#fff',
                    width: '100%'
                }}
            >
                <option value="">Select Level</option>
                {EDUCATION_LEVELS.map(level => (
                    <option key={level.value} value={level.value}>{level.label}</option>
                ))}
            </select>

            {/* Degree OR Board */}
            {(qualificationFormData.level === '10th' || qualificationFormData.level === '12th') ? (
                <input
                    type="text"
                    placeholder="Board (e.g., CBSE)"
                    value={qualificationFormData.board || ''}
                    onChange={(e) => setQualificationFormData({ ...qualificationFormData, board: e.target.value })}
                    style={{
                        padding: '8px 10px',
                        border: '1px solid #d1d5db',
                        borderRadius: '6px',
                        fontSize: '12px',
                        width: '100%'
                    }}
                />
            ) : (
                <input
                    type="text"
                    placeholder="Degree (e.g., B.Tech)"
                    value={qualificationFormData.degree || ''}
                    onChange={(e) => setQualificationFormData({ ...qualificationFormData, degree: e.target.value })}
                    style={{
                        padding: '8px 10px',
                        border: '1px solid #d1d5db',
                        borderRadius: '6px',
                        fontSize: '12px',
                        width: '100%'
                    }}
                />
            )}

            {/* Institution (Graduation only) */}
            {(qualificationFormData.level !== '10th' && qualificationFormData.level !== '12th' && qualificationFormData.level !== '') ? (
                <input
                    type="text"
                    placeholder="Institution / University"
                    value={qualificationFormData.university || ''}
                    onChange={(e) => setQualificationFormData({ ...qualificationFormData, university: e.target.value })}
                    style={{
                        padding: '8px 10px',
                        border: '1px solid #d1d5db',
                        borderRadius: '6px',
                        fontSize: '12px',
                        width: '100%'
                    }}
                />
            ) : (
                <div style={{
                    padding: '8px 10px',
                    backgroundColor: '#f1f5f9',
                    borderRadius: '6px',
                    fontSize: '12px',
                    color: '#94a3b8',
                    textAlign: 'center',
                    border: '1px dashed #d1d5db'
                }}>
                    —
                </div>
            )}

            {/* Passing Year */}
            <input
                type="number"
                placeholder="Passing Year"
                min="1950"
                max="2026"
                value={qualificationFormData.year}
                onChange={(e) => setQualificationFormData({ ...qualificationFormData, year: e.target.value })}
                style={{
                    padding: '8px 10px',
                    border: '1px solid #d1d5db',
                    borderRadius: '6px',
                    fontSize: '12px',
                    width: '100%'
                }}
            />

            {/* Percentage OR CGPA */}
            {(qualificationFormData.level === '10th' || qualificationFormData.level === '12th') ? (
                <input
                    type="number"
                    placeholder="Percentage %"
                    min="0"
                    max="100"
                    step="0.01"
                    value={qualificationFormData.percentage || ''}
                    onChange={(e) => setQualificationFormData({ ...qualificationFormData, percentage: e.target.value })}
                    style={{
                        padding: '8px 10px',
                        border: '1px solid #d1d5db',
                        borderRadius: '6px',
                        fontSize: '12px',
                        width: '100%'
                    }}
                />
            ) : (
                <input
                    type="number"
                    placeholder="CGPA"
                    min="0"
                    max="10"
                    step="0.01"
                    value={qualificationFormData.cgpa || ''}
                    onChange={(e) => setQualificationFormData({ ...qualificationFormData, cgpa: e.target.value })}
                    style={{
                        padding: '8px 10px',
                        border: '1px solid #d1d5db',
                        borderRadius: '6px',
                        fontSize: '12px',
                        width: '100%'
                    }}
                />
            )}
        </div>

        {/* ADD BUTTON */}
        <button
            type="button"
            onClick={addOrUpdateQualification}
            style={{
                padding: '8px 20px',
                borderRadius: '6px',
                border: 'none',
                backgroundColor: '#9d174d',
                color: '#fff',
                cursor: 'pointer',
                fontSize: '13px',
                fontWeight: '500',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                transition: 'all 0.2s',
                whiteSpace: 'nowrap',
                minWidth: '100px',
                justifyContent: 'center'
            }}
            onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = '#9d174d';
                e.currentTarget.style.transform = 'scale(1.02)';
            }}
            onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = '#9d174d';
                e.currentTarget.style.transform = 'scale(1)';
            }}
        >
            <FaPlus size={12} /> Add
        </button>
    </div>
 
    {/* VALIDATION ERRORS */}
    {validationError && (
        <div style={{
            marginTop: '10px',
            padding: '8px 14px',
            backgroundColor: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: '6px',
            color: '#dc2626',
            fontSize: '13px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
        }}>
            <span style={{ fontSize: '16px' }}>⚠️</span>
            {validationError}
        </div>
    )}
</div>
            <div className="emp-divider" />

{/* ─── WORK EXPERIENCE ─── */}
<div className="emp-form-section-compact">
  {/* ─── HEADER ─── */}
  <div className="emp-section-label">
    <FaBriefcase style={{ marginRight: '8px' }} /> 
    WORK EXPERIENCE
  </div>

  {/* ─── EXISTING EXPERIENCE ROWS ─── */}
  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '16px' }}>
    {experiences.map((item, idx) => {
      let duration = '';
      if (item.startDate) {
        const start = new Date(item.startDate);
        const end = item.endDate ? new Date(item.endDate) : new Date();
        const diffTime = Math.abs(end - start);
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        const years = Math.floor(diffDays / 365);
        const months = Math.floor((diffDays % 365) / 30);
        
        if (years > 0) duration += `${years}y `;
        if (months > 0) duration += `${months}m`;
        if (!duration) duration = '1m';
        if (!item.endDate) duration += ' (Current)';
      }

      return (
        <div
          key={idx}
          style={{
            display: 'grid',
            gridTemplateColumns: '1.5fr 1.2fr 1fr 1fr 0.8fr 50px',
            gap: '10px',
            padding: '10px 14px',
            backgroundColor: '#f8fafc',
            borderRadius: '8px',
            border: '1px solid #e5e7eb',
            alignItems: 'center'
          }}
        >
          <span style={{ fontSize: '13px', fontWeight: '600', color: '#1e293b' }}>
            {item.company || '—'}
          </span>

          <span style={{ fontSize: '13px', color: '#475569' }}>
            {item.position || '—'}
          </span>

          <span style={{ fontSize: '12px', color: '#64748b' }}>
            {item.startDate ? new Date(item.startDate).toLocaleDateString('en-US', { year: 'numeric', month: 'short' }) : '—'}
          </span>

          <span style={{ fontSize: '12px', color: '#64748b' }}>
            {item.endDate ? new Date(item.endDate).toLocaleDateString('en-US', { year: 'numeric', month: 'short' }) : 'Present'}
          </span>

          <span style={{
            padding: '2px 10px',
            borderRadius: '12px',
            backgroundColor: '#d1fae5',
            color: '#065f46',
            fontSize: '11px',
            fontWeight: '500',
            textAlign: 'center'
          }}>
            {duration || '—'}
          </span>

          <button
            type="button"
            onClick={() => deleteExperience(idx)}
            style={{
              padding: '4px',
              borderRadius: '6px',
              border: 'none',
              backgroundColor: 'transparent',
              color: '#94a3b8',
              cursor: 'pointer',
              fontSize: '14px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'all 0.2s'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.color = '#ef4444';
              e.currentTarget.style.backgroundColor = '#fef2f2';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.color = '#94a3b8';
              e.currentTarget.style.backgroundColor = 'transparent';
            }}
            title="Delete"
          >
            <FaTrash size={14} />
          </button>
        </div>
      );
    })}
  </div>
{/* ─── ADD EXPERIENCE ROW ─── */}
<div style={{
  display: 'flex',
  gap: '10px',
  padding: '10px 14px',
  backgroundColor: '#ffffff',
  borderRadius: '8px',
  border: '2px solid #9d174d',
  alignItems: 'center'
}}>
  <div style={{
    display: 'grid',
    gridTemplateColumns: '1.5fr 1.2fr 1.2fr 1.2fr', 
    gap: '10px',
    flex: 1,
    alignItems: 'center'
  }}>
    <input
      type="text"
      placeholder="Company Name"
      value={experienceFormData.company}
      onChange={(e) => setExperienceFormData({ ...experienceFormData, company: e.target.value })}
      style={{
        padding: '8px 10px',
        border: '1px solid #d1d5db',
        borderRadius: '6px',
        fontSize: '12px',
        width: '100%'
      }}
    />

    <input
      type="text"
      placeholder="Position"
      value={experienceFormData.position}
      onChange={(e) => setExperienceFormData({ ...experienceFormData, position: e.target.value })}
      style={{
        padding: '8px 10px',
        border: '1px solid #d1d5db',
        borderRadius: '6px',
        fontSize: '12px',
        width: '100%'
      }}
    />

    <input
      type="date"
      value={experienceFormData.startDate}
      onChange={(e) => setExperienceFormData({ ...experienceFormData, startDate: e.target.value })}
      style={{
        padding: '8px 10px',
        border: '1px solid #d1d5db',
        borderRadius: '6px',
        fontSize: '12px',
        width: '100%'
      }}
    />

    <input
      type="date"
      value={experienceFormData.endDate}
      onChange={(e) => setExperienceFormData({ ...experienceFormData, endDate: e.target.value })}
      style={{
        padding: '8px 10px',
        border: '1px solid #d1d5db',
        borderRadius: '6px',
        fontSize: '12px',
        width: '100%'
      }}
    />
  </div>

  {/* ADD BUTTON */}
  <button
    type="button"
    onClick={addOrUpdateExperience}
    style={{
      padding: '8px 20px',
      borderRadius: '6px',
      border: 'none',
      backgroundColor: '#9d174d',
      color: '#fff',
      cursor: 'pointer',
      fontSize: '13px',
      fontWeight: '500',
      display: 'flex',
      alignItems: 'center',
      gap: '6px',
      transition: 'all 0.2s',
      whiteSpace: 'nowrap',
      minWidth: '100px',
      justifyContent: 'center'
    }}
    onMouseEnter={(e) => {
      e.currentTarget.style.backgroundColor = '#9d174d';
      e.currentTarget.style.transform = 'scale(1.02)';
    }}
    onMouseLeave={(e) => {
      e.currentTarget.style.backgroundColor = '#9d174d';
      e.currentTarget.style.transform = 'scale(1)';
    }}
  >
    <FaPlus size={12} /> Add
  </button>
</div>
  {/* ─── EXPERIENCE ERROR ─── */}
  {experienceError && (
    <div style={{
      marginTop: '10px',
      padding: '8px 14px',
      backgroundColor: '#fef2f2',
      border: '1px solid #fecaca',
      borderRadius: '6px',
      color: '#dc2626',
      fontSize: '13px',
      display: 'flex',
      alignItems: 'center',
      gap: '8px'
    }}>
      <span style={{ fontSize: '16px' }}>⚠️</span>
      {experienceError}
    </div>
  )}
</div>

            <div className="emp-divider" />

            {/* Family Information */}
            <div className="emp-form-section-compact">
              <div className="emp-section-label">
                <FaUserFriends style={{ marginRight: '8px' }} /> Family Information
              </div>
              <div className="emp-form-grid-2col" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
                <div className="emp-field-compact">
                  <label>Father's Name</label>
                  <input
                    type="text"
                    placeholder="Enter father's full name"
                    value={fatherName}
                    onChange={(e) => setFatherName(e.target.value)}
                  />
                </div>
                <div className="emp-field-compact">
                  <label>Mother's Name</label>
                  <input
                    type="text"
                    placeholder="Enter mother's full name"
                    value={motherName}
                    onChange={(e) => setMotherName(e.target.value)}
                  />
                </div>
              </div>
              <div className="emp-form-grid-2col" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
                <div className="emp-field-compact">
                  <label>Married Status</label>
                  <select
                    value={marriedStatus}
                    onChange={(e) => setMarriedStatus(e.target.value)}
                  >
                    <option value="">Select status</option>
                    <option value="YES">Yes</option>
                    <option value="NO">No</option>
                  </select>
                </div>
                <div className="emp-field-compact">
                  <label>Number of Children</label>
                  <input
                    type="number"
                    placeholder="Count"
                    min="0"
                    max="20"
                    value={childrenCount}
                    onChange={(e) => setChildrenCount(parseInt(e.target.value) || 0)}
                  />
                </div>
              </div>

              {/* Dynamic Children Names */}
              {childrenCount > 0 && (
                <div className="emp-form-section-compact" style={{ marginTop: '8px' }}>
                  <div className="emp-section-label" style={{ fontSize: '14px', fontWeight: '600' }}>
                    <FaChild style={{ marginRight: '8px' }} /> Children Names
                  </div>
                  <div className="emp-form-grid-2col" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                    {childrenNames.map((name, index) => (
                      <div key={index} className="emp-field-compact">
                        <label>Child {index + 1}</label>
                        <input
                          type="text"
                          placeholder={`Enter child ${index + 1} name`}
                          value={name}
                          onChange={(e) => handleChildNameChange(index, e.target.value)}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="emp-divider" />

            {/* Nominee List Section */}
            <div className="emp-form-section-compact">
              <div className="emp-section-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span><FaChild style={{ marginRight: '8px' }} /> Nominee List</span>
                {!showNomineeForm && (
                  <button type="button" className="emp-add-btn" onClick={() => setShowNomineeForm(true)}>
                    <FaPlus size={12} /> Add Nominee
                  </button>
                )}
              </div>

              {nomineeList.length > 0 && (
                <div className="emp-table-wrap" style={{ marginTop: '16px' }}>
                  <table className="emp-table" style={{ minWidth: '100%' }}>
                    <thead>
                      <tr>
                        <th style={{ width: '60px' }}>S.No.</th>
                        <th>Nominee Name</th>
                        <th>Relation</th>
                        <th>Phone No.</th>
                        <th style={{ width: '80px' }}>Actions</th>
                      </tr> 
                    </thead>
                    <tbody>
                      {nomineeList.map((nominee, idx) => (
                        <tr key={idx}>
                          <td style={{ textAlign: 'center' }}>{nominee.serialNo}</td>
                          <td><strong>{nominee.name}</strong></td>
                          <td>{nominee.relation}</td>
                          <td>{nominee.phone || '—'}</td>
                          <td>
                            <div className="emp-actions" style={{ gap: '6px' }}>
                              <button type="button" onClick={() => editNominee(idx)} className="emp-act emp-act--edit" title="Edit">
                                <FaEdit size={12} />
                              </button>
                             
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {nomineeList.length === 0 && !showNomineeForm && (
                <div style={{ textAlign: 'center', padding: '16px', color: '#666', fontSize: '14px' }}>
                  No nominees added. Click "Add Nominee" to add.
                </div>
              )}

              {showNomineeForm && (
                <div className="emp-family-form" style={{ marginTop: '16px' }}>
                  <div className="emp-family-form-header">
                    <h4>{editingNomineeIndex !== null ? 'Edit Nominee' : 'Add Nominee'}</h4>
                    <button type="button" onClick={resetNomineeForm} className="emp-close-form-btn">
                      <FaTimes />
                    </button>
                  </div>
                  <div className="emp-form-grid-2col" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                    <div className="emp-field-compact">
                      <label className="required">Nominee Full Name</label>
                      <input
                        type="text"
                        placeholder="Enter nominee name"
                        value={nomineeFormData.name}
                        onChange={(e) => setNomineeFormData({ ...nomineeFormData, name: e.target.value })}
                      />
                    </div>
                    <div className="emp-field-compact">
                      <label className="required">Relation</label>
                      <select
                        value={nomineeFormData.relation}
                        onChange={(e) => setNomineeFormData({ ...nomineeFormData, relation: e.target.value })}
                      >
                        <option value="">Select relation</option>
                        {RELATION_OPTIONS.map(opt => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                      </select>
                    </div>
                    <div className="emp-field-compact">
                      <label>Phone Number</label>
                      <input
                        type="tel"
                        placeholder="10-digit mobile number"
                        maxLength="10"
                        value={nomineeFormData.phone}
                        onChange={(e) => setNomineeFormData({ ...nomineeFormData, phone: e.target.value.replace(/\D/g, '').slice(0, 10) })}
                      />
                    </div>
                  </div>
                  <div className="emp-family-form-actions" style={{ marginTop: '16px' }}>
                    <button type="button" onClick={resetNomineeForm} className="emp-cancel-family-btn">
                      Cancel
                    </button>
                    <button type="button" onClick={addOrUpdateNominee} className="emp-add-btn">
                      <FaSave size={12} /> {editingNomineeIndex !== null ? 'Update' : 'Add'} Nominee
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="emp-form-actions">
              <button type="button" className="emp-cancel-btn" onClick={() => { setView('list'); resetForm(); }}>
                Cancel
              </button>
              <button type="submit" className="emp-add-btn" disabled={submitting} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                {submitting
                  ? <><span className="emp-spinner" /> {editMode ? 'Updating…' : 'Creating…'}</>
                  : <><FaSave size={12} /> {editMode ? 'Update Employee' : 'Create Employee'}</>
                }
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Modal */}
      {showDeleteModal && employeeToDelete && (
        <div className="emp-modal-overlay" onClick={() => setShowDeleteModal(false)}>
          <div className="emp-modal" onClick={(e) => e.stopPropagation()}>
            <div className="emp-modal-icon"><FaTrash size={18} /></div>
            <h3 className="emp-modal-title">Delete Employee</h3>
            <p className="emp-modal-body">
              You're about to permanently delete <strong>{cleanName(employeeToDelete.name)}</strong>.
            </p>
            <p className="emp-modal-warn">This action cannot be undone.</p>
            <div className="emp-modal-actions">
              <button className="emp-modal-cancel" onClick={() => setShowDeleteModal(false)}>Cancel</button>
              <button className="emp-modal-confirm" onClick={handleDelete}>Delete</button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Upload Modal */}
      {showBulkUploadModal && (
        <div className="emp-modal-overlay" onClick={() => { 
          if (!uploading) {
            setShowBulkUploadModal(false); 
            setSelectedFile(null);
            if (fileInputRef.current) fileInputRef.current.value = '';
          }
        }}>
          <div className="emp-modal emp-bulk-modal" onClick={(e) => e.stopPropagation()}>
            <div className="emp-modal-icon" style={{ background: '#e0e7ff', color: '#4338ca' }}>
              <FaUpload size={18} />
            </div>
            <h3 className="emp-modal-title">Bulk Upload Employees</h3>
            <p className="emp-modal-body">
              Upload an Excel or CSV file containing employee data.
            </p>
            <div className="emp-bulk-upload-area">
              <div 
                className={`emp-file-dropzone ${selectedFile ? 'has-file' : ''}`}
                onClick={() => fileInputRef.current?.click()}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleFileSelect}
                  style={{ display: 'none' }}
                  disabled={uploading}
                />
                {!selectedFile ? (
                  <>
                    <FaUpload size={24} style={{ color: '#6366f1', marginBottom: '8px' }} />
                    <p style={{ margin: '0 0 4px 0', fontWeight: 500 }}>Click to select file</p>
                    <p style={{ margin: 0, fontSize: '12px', color: '#666' }}>
                      Supported formats: .xlsx, .xls, .csv (Max 5MB)
                    </p>
                  </>
                ) : (
                  <>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                      <span style={{ fontSize: '24px' }}>📄</span>
                      <div style={{ textAlign: 'left' }}>
                        <p style={{ margin: 0, fontWeight: 500, fontSize: '14px' }}>{selectedFile.name}</p>
                        <p style={{ margin: 0, fontSize: '12px', color: '#666' }}>
                          {(selectedFile.size / 1024).toFixed(2)} KB
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="emp-file-remove-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedFile(null);
                        if (fileInputRef.current) fileInputRef.current.value = '';
                      }}
                      disabled={uploading}
                    >
                      <FaTimes size={10} /> Remove
                    </button>
                  </>
                )}
              </div>
            </div>
            <div className="emp-bulk-info">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                <FaDownload size={14} style={{ color: '#6366f1' }} />
                <span style={{ fontSize: '13px', fontWeight: 500 }}>Download Template</span>
              </div>
              <p style={{ margin: '0 0 8px 0', fontSize: '12px', color: '#666' }}>
                Don't have the correct format? Download our template and fill in the data.
              </p>
              <button
                type="button"
                className="emp-template-download-btn"
                onClick={downloadSampleTemplate}
              >
                <FaDownload size={12} /> Download Sample Template
              </button>
            </div>
            <div className="emp-modal-actions" style={{ marginTop: '20px' }}>
              <button 
                className="emp-modal-cancel" 
                onClick={() => {
                  setShowBulkUploadModal(false);
                  setSelectedFile(null);
                  if (fileInputRef.current) fileInputRef.current.value = '';
                }}
                disabled={uploading}
              >
                Cancel
              </button>
              <button 
                className="emp-modal-confirm" 
                onClick={handleBulkUpload}
                disabled={!selectedFile || uploading}
                style={{ 
                  background: uploading || !selectedFile ? '#ccc' : '#6366f1',
                  cursor: uploading || !selectedFile ? 'not-allowed' : 'pointer'
                }}
              >
                {uploading ? (
                  <><span className="emp-spinner" style={{ width: '14px', height: '14px' }} /> Uploading...</>
                ) : (
                  <><FaUpload size={12} /> Upload Employees</>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Employees;