import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FaClock, FaShieldAlt, FaSignInAlt, FaCheckCircle, FaEdit, FaMoon,
  FaLayerGroup, FaTimes, FaSyncAlt, FaUserClock, FaLock, FaUnlock,
  FaTrashAlt, FaPlus, FaBolt, FaCalendarCheck, FaChevronDown
} from 'react-icons/fa';
import { API_ENDPOINTS, STORAGE_KEYS } from '../config/api.config';
import { toast, ToastContainer } from '../components/Toast';
import LoadingSpinner from '../components/LoadingSpinner';
import {
  saveStoredShifts,
  getShiftSystemSettings,
  saveShiftSystemSettings,
  format12Hour
} from '../utils/rosterUtils';
import { formatWeeklyOffPolicyLabel } from '../utils/calendarPolicyUtils';

/* ─── helpers ───────────────────────────────────────────────────────────── */
const getToken = () => localStorage.getItem(STORAGE_KEYS.JWT_TOKEN);

const authFetch = (url, options = {}) =>
  fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${getToken()}`,
      ...(options.headers || {}),
    },
  });

const parseFetchError = async (res, fallback = 'Request failed') => {
  try {
    const text = await res.text();
    if (!text) return `${fallback} (HTTP ${res.status})`;
    try {
      const parsed = JSON.parse(text);
      return parsed?.message || parsed?.error || `${fallback} (HTTP ${res.status})`;
    } catch {
      return text;
    }
  } catch {
    return `${fallback} (HTTP ${res?.status || 'Error'})`;
  }
};

const fmtTime = (t) => {
  if (!t) return '—';
  const parts = String(t).split(':');
  if (parts.length < 2) return t;
  const hour = parseInt(parts[0], 10);
  const m = parts[1];
  return `${hour % 12 || 12}:${m} ${hour >= 12 ? 'PM' : 'AM'}`;
};

const calcShiftDuration = (start, end, isNight) => {
  if (!start || !end) return 0;
  const [sh, sm] = String(start).split(':').map(Number);
  const [eh, em] = String(end).split(':').map(Number);
  if (isNaN(sh) || isNaN(sm) || isNaN(eh) || isNaN(em)) return 0;
  let mins = (eh * 60 + em) - (sh * 60 + sm);
  if (mins <= 0 || isNight) {
    mins += 24 * 60;
  }
  return Number((mins / 60).toFixed(1));
};

const isOvernightTime = (start, end) => {
  if (!start || !end) return false;
  const [sh, sm] = String(start).split(':').map(Number);
  const [eh, em] = String(end).split(':').map(Number);
  if (isNaN(sh) || isNaN(sm) || isNaN(eh) || isNaN(em)) return false;
  return (eh * 60 + em) < (sh * 60 + sm);
};

/* Unwrap { response: {...}, status, message } OR { data: {...} } OR raw */
const unwrap = (json) => json?.response ?? json?.data ?? json;

const EMPTY_FORM = {
  name: '',
  shiftCode: '',
  shiftStart: '',
  shiftEnd: '',
  isNightShift: false,
  graceMinutes: 15,
  halfDayThresholdHours: 4,
  fullDayHours: 8,
  allowOvertime: true,
  isActive: true,
  checkInBeforeMinutes: 60,
  enforceCheckOutAfterShift: false,
  checkOutGraceMinutes: 15,
  breakMinutes: 45,
  weeklyOffPolicy: 'SAT_SUN'
};

/* ─── main component ────────────────────────────────────────────────────── */
export default function AttendancePolicyPage({ user } = {}) {
  const navigate = useNavigate();

  // ── Role & Security Context (HR-Only Strict Access) ──────────────────────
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
        let s = typeof raw === 'object' ? (raw.name || raw.roleName || raw.role || '') : String(raw);
        if (s.toUpperCase().startsWith('ROLE_')) s = s.substring(5);
        const up = s.toUpperCase().replace(/[\s_-]+/g, '');
        if (up === 'HR' || up === 'HUMANRESOURCE' || up === 'HUMANRESOURCES' || up === 'HROFFICER' || up === 'HRMANAGER') return 'Hr';
        if (up === 'ADMIN' || up === 'ADMINISTRATOR' || up === 'SUPERADMIN') return 'Admin';
        if (up === 'MANAGER') return 'Manager';
        return 'Employee';
      }
      const token = localStorage.getItem(STORAGE_KEYS.JWT_TOKEN) || localStorage.getItem('jwtToken');
      if (token && token.includes('.')) {
        try {
          const payload = JSON.parse(atob(token.split('.')[1]));
          const tokenRole = payload.role || payload.roles || payload.roleName || payload.authorities || payload.auth;
          const found = Array.isArray(tokenRole) ? tokenRole.find(Boolean) : tokenRole;
          if (found) {
            let s = typeof found === 'object' ? (found.authority || found.role || '') : String(found);
            if (s.toUpperCase().startsWith('ROLE_')) s = s.substring(5);
            const up = s.toUpperCase().replace(/[\s_-]+/g, '');
            if (up === 'HR' || up === 'HUMANRESOURCE' || up === 'HUMANRESOURCES' || up === 'HROFFICER' || up === 'HRMANAGER') return 'Hr';
            if (up === 'ADMIN' || up === 'ADMINISTRATOR' || up === 'SUPERADMIN') return 'Admin';
            if (up === 'MANAGER') return 'Manager';
          }
        } catch {}
      }
    } catch {}
    return 'Employee';
  };

  const currentRole = getNormalizedRole();
  const isAdmin = currentRole === 'Admin';
  const isHr = currentRole === 'Hr';
  const canViewPolicy = isAdmin || isHr;
  const canModifyPolicy = isAdmin || isHr;

  const [policy, setPolicy] = useState(null);
  const [allPolicies, setAllPolicies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [activating, setActivating] = useState(false);
  const [systemSettings, setSystemSettings] = useState(() => getShiftSystemSettings());
  const [shiftsList, setShiftsList] = useState([]);

  // ── Equal-Space Bottom Accordion Toggles ──
  const [shiftsOpen, setShiftsOpen] = useState(false);
  const [profilesOpen, setProfilesOpen] = useState(false);

  // ── Shift Category Editor State ──
  const [showShiftModal, setShowShiftModal] = useState(false);
  const [isEditingShift, setIsEditingShift] = useState(false);
  const [savingShift, setSavingShift] = useState(false);
  const [shiftForm, setShiftForm] = useState({
    id: null,
    code: '',
    shortCode: '',
    name: '',
    startTime: '09:00',
    endTime: '18:00',
    durationHours: 9.0,
    breakMinutes: 45,
    graceMinutes: 15,
    isNightShift: false,
    color: '#3b82f6',
    bgColor: '#eff6ff',
    borderColor: '#bfdbfe',
    description: '',
    isActive: true
  });

  /* ── fetch active policy ── */
  const fetchActive = useCallback(async () => {
    if (!canViewPolicy) return;
    setLoading(true);
    try {
      const res = await authFetch(API_ENDPOINTS.GET_ACTIVE_POLICY);
      if (res.ok) {
        const json = await res.json();
        const active = unwrap(json);
        setPolicy(active);
        try {
          localStorage.setItem('hrms_active_attendance_policy', JSON.stringify(active));
        } catch {}
      } else if (res.status === 404) {
        setPolicy(null);
      }
    } catch {
      setPolicy(null);
    } finally {
      setLoading(false);
    }
  }, [canViewPolicy]);

  /* ── fetch all policies ── */
  const fetchAllPolicies = useCallback(async () => {
    if (!canViewPolicy) return;
    try {
      const res = await authFetch(API_ENDPOINTS.GET_ALL_POLICIES);
      if (res.ok) {
        const json = await res.json();
        const list = unwrap(json);
        if (Array.isArray(list)) {
          setAllPolicies(list);
        }
      }
    } catch {}
  }, [canViewPolicy]);

  /* ── fetch backend shift policy settings (ShiftPolicySettingsDTO) ── */
  const fetchShiftSettings = useCallback(async () => {
    if (!canViewPolicy) return;
    try {
      const res = await authFetch(API_ENDPOINTS.GET_SHIFT_SETTINGS);
      if (res.ok) {
        const json = await res.json();
        const data = unwrap(json);
        if (data && typeof data === 'object') {
          const merged = {
            ...getShiftSystemSettings(),
            ...(data.checkInBeforeMinutes != null ? { checkInBeforeMinutes: Number(data.checkInBeforeMinutes) } : {}),
            ...(data.enforceCheckOutAfterShift != null ? { enforceCheckOutAfterShift: Boolean(data.enforceCheckOutAfterShift) } : {}),
            ...(data.checkOutGraceMinutes != null ? { checkOutGraceMinutes: Number(data.checkOutGraceMinutes) } : {})
          };
          setSystemSettings(merged);
          saveShiftSystemSettings(merged);
          if (Array.isArray(data.availableShifts) && data.availableShifts.length > 0) {
            setShiftsList(data.availableShifts);
            saveStoredShifts(data.availableShifts, false);
          }
        }
      }
    } catch {}
  }, [canViewPolicy]);

  /* ── fetch backend shifts ── */
  const fetchShifts = useCallback(async () => {
    if (!canViewPolicy) return;
    try {
      const res = await authFetch(API_ENDPOINTS.GET_SHIFTS);
      if (res.ok) {
        const json = await res.json();
        const data = unwrap(json);
        if (Array.isArray(data) && data.length > 0) {
          setShiftsList(data);
          saveStoredShifts(data, false);
        }
      }
    } catch (err) {
      console.warn('Backend shifts fetch note:', err);
    }
  }, [canViewPolicy]);

  useEffect(() => {
    if (!canViewPolicy) {
      setLoading(false);
      return;
    }

    fetchActive();
    fetchAllPolicies();
    fetchShifts();
    fetchShiftSettings();

    const handleUpdated = () => {
      fetchActive();
      fetchAllPolicies();
    };

    window.addEventListener('hrms_policy_updated', handleUpdated);

    return () => {
      window.removeEventListener('hrms_policy_updated', handleUpdated);
    };
  }, [canViewPolicy, fetchActive, fetchAllPolicies, fetchShifts, fetchShiftSettings]);

  const handleOpenAddShift = () => {
    setIsEditingShift(false);
    setShiftForm({
      id: null,
      code: '',
      shortCode: '',
      name: '',
      startTime: '09:00',
      endTime: '18:00',
      durationHours: 9.0,
      breakMinutes: 45,
      graceMinutes: 15,
      isNightShift: false,
      color: '#3b82f6',
      bgColor: '#eff6ff',
      borderColor: '#bfdbfe',
      description: '',
      isActive: true
    });
    setShowShiftModal(true);
  };

  const handleOpenEditShift = (s) => {
    setIsEditingShift(true);
    const start = s.startTime ? String(s.startTime).substring(0, 5) : '09:00';
    const end = s.endTime ? String(s.endTime).substring(0, 5) : '18:00';
    const isNight = isOvernightTime(start, end) || Boolean(s.isNightShift);
    const dur = calcShiftDuration(start, end, isNight);

    setShiftForm({
      id: s.id || null,
      code: s.code || '',
      shortCode: s.shortCode || s.code || '',
      name: s.name || '',
      startTime: start,
      endTime: end,
      durationHours: dur || Number(s.durationHours) || 8.0,
      breakMinutes: s.breakMinutes != null ? Number(s.breakMinutes) : 45,
      graceMinutes: s.graceMinutes != null ? Number(s.graceMinutes) : 15,
      isNightShift: isNight,
      color: s.color || '#3b82f6',
      bgColor: s.bgColor || '#eff6ff',
      borderColor: s.borderColor || '#bfdbfe',
      description: s.description || '',
      isActive: s.isActive !== false
    });
    setShowShiftModal(true);
  };

  const handleSaveShift = async () => {
    if (!shiftForm.code.trim() || !shiftForm.name.trim()) {
      toast.error('Validation Error', 'Shift Code and Shift Name are required.');
      return;
    }
    setSavingShift(true);
    try {
      const startStr = shiftForm.startTime.length === 5 ? `${shiftForm.startTime}:00` : shiftForm.startTime;
      const endStr = shiftForm.endTime.length === 5 ? `${shiftForm.endTime}:00` : shiftForm.endTime;
      const dur = calcShiftDuration(shiftForm.startTime, shiftForm.endTime, shiftForm.isNightShift);

      const payload = {
        code: shiftForm.code.toUpperCase().trim(),
        shortCode: shiftForm.shortCode || shiftForm.code.toUpperCase().trim(),
        name: shiftForm.name.trim(),
        startTime: startStr,
        endTime: endStr,
        durationHours: dur || Number(shiftForm.durationHours) || 8.0,
        breakMinutes: Number(shiftForm.breakMinutes) || 45,
        graceMinutes: Number(shiftForm.graceMinutes) || 10,
        isNightShift: Boolean(shiftForm.isNightShift),
        color: shiftForm.color || '#3b82f6',
        bgColor: shiftForm.bgColor || '#eff6ff',
        borderColor: shiftForm.borderColor || '#bfdbfe',
        isActive: Boolean(shiftForm.isActive),
        description: shiftForm.description || `${shiftForm.name} (${fmtTime(shiftForm.startTime)} – ${fmtTime(shiftForm.endTime)})`
      };

      let res;
      if (isEditingShift && shiftForm.id) {
        res = await authFetch(API_ENDPOINTS.UPDATE_SHIFT(shiftForm.id), {
          method: 'PUT',
          body: JSON.stringify(payload)
        });
      } else {
        res = await authFetch(API_ENDPOINTS.CREATE_SHIFT, {
          method: 'POST',
          body: JSON.stringify(payload)
        });
      }

      if (!res.ok) {
        throw new Error(await parseFetchError(res, 'Failed to save shift category.'));
      }

      await res.json().catch(() => null);

      window.dispatchEvent(new Event('hrms_shifts_updated'));
      window.dispatchEvent(new Event('hrms_policy_updated'));

      toast.success('Shift Saved to Database!', `Shift "${payload.name}" (${payload.code}) saved to backend database.`);
      setShowShiftModal(false);
      await fetchShifts();
    } catch (e) {
      toast.error('Save Error', e.message || 'Failed to save shift category.');
    } finally {
      setSavingShift(false);
    }
  };

  const handleDeleteShift = async (s) => {
    if (!s?.id) return;
    if (!window.confirm(`Are you sure you want to delete shift "${s.name}" (${s.code})?`)) return;
    try {
      const res = await authFetch(API_ENDPOINTS.DELETE_SHIFT(s.id), { method: 'DELETE' });
      if (!res.ok) throw new Error(await parseFetchError(res, 'Failed to delete shift.'));
      window.dispatchEvent(new Event('hrms_shifts_updated'));
      toast.success('Shift Deleted', `Shift category "${s.name}" removed from database.`);
      await fetchShifts();
    } catch (e) {
      toast.error('Delete Error', e.message || 'Failed to delete shift.');
    }
  };

  /* ── edit current active policy ── */
  const handleEditActive = () => {
    if (!canModifyPolicy || !policy) return;
    setIsEditing(true);
    const sys = getShiftSystemSettings();
    const sStart = policy.shiftStart ? String(policy.shiftStart).substring(0, 5) : '09:00';
    const sEnd = policy.shiftEnd ? String(policy.shiftEnd).substring(0, 5) : '18:00';
    const isNight = isOvernightTime(sStart, sEnd) || Boolean(policy.isNightShift);

    setForm({
      name: policy.name || '',
      shiftCode: policy.shiftCode || policy.code || 'GS',
      shiftStart: sStart,
      shiftEnd: sEnd,
      isNightShift: isNight,
      graceMinutes: policy.graceMinutes != null ? policy.graceMinutes : 15,
      halfDayThresholdHours: policy.halfDayThresholdHours != null ? policy.halfDayThresholdHours : 4,
      fullDayHours: policy.fullDayHours != null ? policy.fullDayHours : 8,
      allowOvertime: policy.allowOvertime !== false,
      isActive: true,
      checkInBeforeMinutes: policy.checkInBeforeMinutes ?? sys.checkInBeforeMinutes ?? 60,
      enforceCheckOutAfterShift: policy.enforceCheckOutAfterShift ?? sys.enforceCheckOutAfterShift ?? false,
      checkOutGraceMinutes: policy.checkOutGraceMinutes ?? sys.checkOutGraceMinutes ?? 15,
      breakMinutes: policy.breakMinutes ?? sys.breakMinutes ?? 45,
      weeklyOffPolicy: policy.weeklyOffPolicy ?? sys.weeklyOffPolicy ?? 'SAT_SUN'
    });
    setShowModal(true);
  };

  /* ── open new policy form ── */
  const handleOpenCreate = () => {
    if (!canModifyPolicy) return;
    setIsEditing(false);
    setForm(EMPTY_FORM);
    setShowModal(true);
  };

  /* ── create / save ── */
  const handleCreate = async () => {
    if (!canModifyPolicy) {
      toast.error('Access Denied', 'Only Admin users can modify attendance policies.');
      return;
    }
    const required = ['name', 'shiftStart', 'shiftEnd', 'graceMinutes', 'halfDayThresholdHours', 'fullDayHours'];
    for (const k of required) {
      if (form[k] === '' || form[k] == null || (typeof form[k] === 'string' && !form[k].trim())) {
        toast.error('Validation Error', `"${k}" is required.`);
        return;
      }
    }
    if (String(form.shiftStart).substring(0, 5) === String(form.shiftEnd).substring(0, 5)) {
      toast.error('Validation Error', 'Shift start and end times cannot be identical.');
      return;
    }
    if (Number(form.graceMinutes) < 0) {
      toast.error('Validation Error', 'Grace period cannot be negative.');
      return;
    }
    if (Number(form.halfDayThresholdHours) <= 0) {
      toast.error('Validation Error', 'Half-day working-hour threshold must be greater than zero.');
      return;
    }
    if (Number(form.fullDayHours) < Number(form.halfDayThresholdHours)) {
      toast.error('Validation Error', 'Full-day hours must be greater than or equal to half-day threshold hours.');
      return;
    }
    setSaving(true);
    try {
      const startStr = form.shiftStart.length === 5 ? `${form.shiftStart}:00` : form.shiftStart;
      const endStr = form.shiftEnd.length === 5 ? `${form.shiftEnd}:00` : form.shiftEnd;

      const payload = {
        name: form.name.trim(),
        shiftStart: startStr,
        shiftEnd: endStr,
        graceMinutes: Number(form.graceMinutes),
        halfDayThresholdHours: Number(form.halfDayThresholdHours),
        fullDayHours: Number(form.fullDayHours),
        allowOvertime: Boolean(form.allowOvertime),
        isActive: Boolean(form.isActive),
        checkInBeforeMinutes: Number(form.checkInBeforeMinutes || 60),
        enforceCheckOutAfterShift: Boolean(form.enforceCheckOutAfterShift),
        checkOutGraceMinutes: Number(form.checkOutGraceMinutes),
        breakMinutes: Number(form.breakMinutes),
        isNightShift: Boolean(form.isNightShift),
        shiftCode: form.shiftCode || 'GS',
        weeklyOffPolicy: form.weeklyOffPolicy || 'SAT_SUN'
      };

      let res;
      if (isEditing && policy?.id) {
        res = await authFetch(API_ENDPOINTS.UPDATE_POLICY(policy.id), {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        res = await authFetch(API_ENDPOINTS.CREATE_POLICY, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }

      if (!res.ok) throw new Error(await parseFetchError(res, 'Failed to save policy.'));

      const json = await res.json().catch(() => null);
      const savedPolicy = unwrap(json);
      const targetId = savedPolicy?.id || policy?.id;
      if (targetId && form.isActive) {
        const actRes = await authFetch(API_ENDPOINTS.ACTIVATE_POLICY(targetId), { method: 'PUT' });
        if (!actRes.ok) {
          toast.warning('Activation Note', await parseFetchError(actRes, 'Policy saved but could not be auto-activated.'));
        }
      }

      try {
        const settingsRes = await authFetch(API_ENDPOINTS.UPDATE_SHIFT_SETTINGS, {
          method: 'POST',
          body: JSON.stringify({
            checkInBeforeMinutes: Number(form.checkInBeforeMinutes),
            enforceCheckOutAfterShift: Boolean(form.enforceCheckOutAfterShift),
            checkOutGraceMinutes: Number(form.checkOutGraceMinutes)
          })
        });
        if (!settingsRes.ok) {
          toast.warning('Shift Settings Note', await parseFetchError(settingsRes, 'Policy saved, but punch window settings could not be updated.'));
        }
      } catch (settingsErr) {
        toast.warning('Shift Settings Note', settingsErr?.message || 'Policy saved, but punch window settings sync failed.');
      }

      const updatedSysSettings = {
        checkInBeforeMinutes: Number(form.checkInBeforeMinutes),
        enforceCheckOutAfterShift: Boolean(form.enforceCheckOutAfterShift),
        checkOutGraceMinutes: Number(form.checkOutGraceMinutes),
        breakMinutes: Number(form.breakMinutes),
        weeklyOffPolicy: form.weeklyOffPolicy || 'SAT_SUN'
      };
      saveShiftSystemSettings(updatedSysSettings);
      setSystemSettings(updatedSysSettings);

      window.dispatchEvent(new Event('hrms_shift_settings_updated'));
      window.dispatchEvent(new Event('hrms_shifts_updated'));
      window.dispatchEvent(new Event('hrms_policy_updated'));
      window.dispatchEvent(new Event('hrms_active_policy_updated'));

      toast.success('Policy Saved!', `Policy "${form.name}" saved to backend database.`);
      setShowModal(false);
      setIsEditing(false);
      setForm(EMPTY_FORM);
      await Promise.all([fetchActive(), fetchAllPolicies(), fetchShifts(), fetchShiftSettings()]);
    } catch (e) {
      toast.error('Error', e.message || 'Failed to save and bind policy.');
    } finally {
      setSaving(false);
    }
  };

  /* ── activate ── */
  const handleActivate = async (id) => {
    setActivating(true);
    try {
      const res = await authFetch(API_ENDPOINTS.ACTIVATE_POLICY(id), { method: 'PUT' });
      if (!res.ok) throw new Error(await parseFetchError(res, 'Failed to activate policy.'));
      toast.success('Success!', 'Policy activated successfully!');
      fetchActive();
      fetchAllPolicies();
    } catch (e) {
      toast.error('Error', e.message || 'Failed to activate policy.');
    } finally {
      setActivating(false);
    }
  };

  /* ── delete policy ── */
  const handleDeletePolicy = async (item) => {
    if (!item?.id) return;
    if (!window.confirm(`Are you sure you want to delete policy "${item.name}"?`)) return;
    try {
      const res = await authFetch(API_ENDPOINTS.DELETE_POLICY(item.id), { method: 'DELETE' });
      if (!res.ok) throw new Error(await parseFetchError(res, 'Failed to delete policy.'));
      toast.success('Deleted', `Policy "${item.name}" deleted successfully.`);
      fetchActive();
      fetchAllPolicies();
    } catch (e) {
      toast.error('Error', e.message || 'Failed to delete policy.');
    }
  };

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setForm(f => ({ ...f, [name]: type === 'checkbox' ? checked : value }));
  };

  // Calculations for current active policy
  const sStart = policy?.shiftStart ? String(policy.shiftStart).substring(0, 5) : '--:--';
  const sEnd = policy?.shiftEnd ? String(policy.shiftEnd).substring(0, 5) : '--:--';
  const isNight = isOvernightTime(sStart, sEnd) || Boolean(policy?.isNightShift);
  const shiftDuration = calcShiftDuration(sStart, sEnd, isNight);

  // Check-in pre-shift unlock time
  let checkInUnlockTimeStr = '—';
  if (sStart !== '--:--') {
    const [sh, sm] = sStart.split(':').map(Number);
    const unlockMins = sh * 60 + sm - Number(systemSettings.checkInBeforeMinutes ?? 60);
    const normalizedMins = (unlockMins + 24 * 60) % (24 * 60);
    const uh = Math.floor(normalizedMins / 60);
    const um = normalizedMins % 60;
    checkInUnlockTimeStr = fmtTime(`${String(uh).padStart(2, '0')}:${String(um).padStart(2, '0')}`);
  }

  /* ─── render ─────────────────────────────────────────────────────────── */
  if (!canViewPolicy) {
    return (
      <div style={{
        minHeight: '80vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
        background: '#f8fafc',
        fontFamily: "'DM Sans', sans-serif"
      }}>
        <div style={{
          maxWidth: '480px',
          width: '100%',
          background: '#ffffff',
          borderRadius: '20px',
          border: '1px solid #fee2e2',
          padding: '44px 32px',
          textAlign: 'center',
          boxShadow: '0 20px 25px -5px rgba(220, 38, 38, 0.08)'
        }}>
          <div style={{
            width: '68px',
            height: '68px',
            borderRadius: '20px',
            background: '#fef2f2',
            color: '#dc2626',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '28px',
            marginBottom: '20px',
            border: '1px solid #fecaca'
          }}>
            <FaShieldAlt />
          </div>
          <h2 style={{ fontSize: '22px', fontWeight: '800', color: '#0f172a', marginBottom: '8px', fontFamily: "'Sora', sans-serif" }}>
            Access Restricted
          </h2>
          <div style={{
            display: 'inline-block',
            background: '#fef2f2',
            color: '#991b1b',
            border: '1px solid #fecaca',
            borderRadius: '999px',
            padding: '4px 14px',
            fontSize: '11.5px',
            fontWeight: '700',
            marginBottom: '16px'
          }}>
            Admin &amp; HR Governance Only
          </div>
          <p style={{ color: '#64748b', fontSize: '14px', lineHeight: 1.6, marginBottom: '26px' }}>
            Attendance Policy configuration is restricted to <strong>Admin</strong> (with read-only visibility for HR). Employees and Managers cannot access this module.
          </p>
          <button
            onClick={() => navigate('/dashboard')}
            style={{
              background: '#6B1E2E',
              color: '#ffffff',
              border: 'none',
              padding: '11px 28px',
              borderRadius: '10px',
              fontSize: '13.5px',
              fontWeight: '700',
              cursor: 'pointer',
              boxShadow: '0 4px 12px rgba(107, 30, 46, 0.25)'
            }}
          >
            Return to Dashboard
          </button>
        </div>
      </div>
    );
  }

  const filteredShifts = shiftsList.filter(s => s.code !== 'WO' && s.code !== 'HL' && s.code !== 'LV');

  const ruleCardStyle = (accentColor) => ({
    padding: '16px 18px',
    background: '#ffffff',
    borderRadius: '14px',
    border: '1px solid #e2e8f0',
    borderTop: `3px solid ${accentColor}`,
    cursor: canModifyPolicy ? 'pointer' : 'default',
    transition: 'all 0.18s ease',
    boxShadow: '0 1px 3px rgba(15, 23, 42, 0.03)'
  });

  return (
    <div className="main-content" style={{ padding: '28px 34px', maxWidth: '1440px', margin: '0 auto', overflowX: 'hidden' }}>
      <ToastContainer />
      <style>{`
        .policy-equal-toggle-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 18px;
          align-items: start;
        }
        .policy-toggle-card {
          background: #ffffff;
          border-radius: 18px;
          border: 1px solid #e2e8f0;
          box-shadow: 0 4px 16px rgba(15, 23, 42, 0.03);
          overflow: hidden;
          min-width: 0;
        }
        .policy-toggle-header {
          width: 100%;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 16px 20px;
          background: #ffffff;
          border: none;
          cursor: pointer;
          text-align: left;
          transition: background 0.2s ease;
        }
        .policy-toggle-header:hover {
          background: #f8fafc;
        }
        .policy-toggle-chevron {
          width: 30px;
          height: 30px;
          border-radius: 8px;
          background: #f1f5f9;
          color: #475569;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1), background 0.2s ease, color 0.2s ease;
        }
        .policy-toggle-chevron.is-open {
          transform: rotate(180deg);
          background: #eef2ff;
          color: #4f46e5;
        }
        .policy-toggle-collapse {
          display: grid;
          grid-template-rows: 0fr;
          opacity: 0;
          transition: grid-template-rows 0.34s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.24s ease;
        }
        .policy-toggle-collapse.is-open {
          grid-template-rows: 1fr;
          opacity: 1;
        }
        .policy-toggle-inner {
          overflow: hidden;
          min-height: 0;
        }
        @media (max-width: 900px) {
          .policy-equal-toggle-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>

      {/* ── Top Page Header ── */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '16px',
        marginBottom: '24px'
      }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{
              fontSize: '11px',
              fontWeight: '800',
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              color: '#6366f1',
              background: '#eef2ff',
              padding: '4px 10px',
              borderRadius: '6px'
            }}>
              Policy &amp; Shift Engine
            </span>
            {!canModifyPolicy && (
              <span style={{
                fontSize: '11px',
                fontWeight: '700',
                padding: '4px 10px',
                borderRadius: '6px',
                background: '#eff6ff',
                color: '#1d4ed8',
                border: '1px solid #bfdbfe'
              }}>
                HR Read-Only Mode
              </span>
            )}
          </div>
          <h1 style={{ fontSize: '25px', fontWeight: '800', color: '#0f172a', margin: '6px 0 0', fontFamily: "'Sora', sans-serif" }}>
            Attendance Policy &amp; Shift Rules
          </h1>
          <p style={{ fontSize: '13px', color: '#64748b', margin: '4px 0 0' }}>
            Configure shift timings, pre-shift punch windows, grace thresholds, checkout locks, and master shift categories
          </p>
        </div>

        {canModifyPolicy && (
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
            <button
              onClick={() => {
                saveShiftSystemSettings(systemSettings);
                window.dispatchEvent(new Event('hrms_shift_settings_updated'));
                window.dispatchEvent(new Event('hrms_shifts_updated'));
                toast.success('Sync Complete', 'Policy successfully re-bound and synced to all subsystems.');
              }}
              className="btn-outline-indigo"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '7px',
                padding: '10px 16px',
                fontSize: '13px',
                fontWeight: '700',
                borderRadius: '10px'
              }}
              title="Broadcast and re-bind this policy across all tabs and widgets"
            >
              <FaSyncAlt size={12} /> Sync Subsystems
            </button>

            <button
              onClick={handleOpenCreate}
              className="btn-gradient"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '10px 18px',
                fontSize: '13px',
                fontWeight: '700',
                borderRadius: '10px'
              }}
            >
              <FaPlus size={12} /> New Policy
            </button>
          </div>
        )}
      </div>

      {/* ── Main Content Body ── */}
      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '90px' }}>
          <LoadingSpinner message="Loading attendance policy and shift engine data..." />
        </div>
      ) : policy ? (
        <>
          {/* ═══════════════════════════════════════════════════════════════
              SECTION 1: ACTIVE POLICY MASTER CARD
          ═══════════════════════════════════════════════════════════════ */}
          <div style={{
            borderRadius: '20px',
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            boxShadow: '0 10px 30px -10px rgba(15, 23, 42, 0.06)',
            overflow: 'hidden',
            marginBottom: '22px'
          }}>
            {/* Top Dark-Slate Hero Header */}
            <div style={{
              padding: '24px 28px',
              background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '16px'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                <div style={{
                  width: 54,
                  height: 54,
                  borderRadius: '15px',
                  background: 'rgba(255, 255, 255, 0.1)',
                  border: '1px solid rgba(255, 255, 255, 0.18)',
                  color: '#38bdf8',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 24,
                  flexShrink: 0
                }}>
                  <FaClock />
                </div>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <h2 style={{ margin: 0, fontSize: '21px', fontWeight: '800', fontFamily: "'Sora', sans-serif", color: '#ffffff' }}>
                      {policy.name || 'Active Shift Policy'}
                    </h2>
                    <span style={{
                      padding: '3px 10px',
                      borderRadius: '999px',
                      fontSize: '11px',
                      fontWeight: '700',
                      background: policy.isActive ? 'rgba(16, 185, 129, 0.2)' : 'rgba(148, 163, 184, 0.2)',
                      color: policy.isActive ? '#6ee7b7' : '#cbd5e1',
                      border: `1px solid ${policy.isActive ? 'rgba(16, 185, 129, 0.4)' : 'rgba(148, 163, 184, 0.3)'}`
                    }}>
                      {policy.isActive ? '● Active Policy' : 'Inactive'}
                    </span>
                    <span style={{
                      padding: '3px 10px',
                      borderRadius: '999px',
                      fontSize: '11px',
                      fontWeight: '700',
                      background: 'rgba(99, 102, 241, 0.25)',
                      color: '#c7d2fe',
                      border: '1px solid rgba(99, 102, 241, 0.4)'
                    }}>
                      Code: {form.shiftCode || policy.shiftCode || 'GS'}
                    </span>
                    {isNight && (
                      <span style={{
                        padding: '3px 10px',
                        borderRadius: '999px',
                        fontSize: '11px',
                        fontWeight: '700',
                        background: 'rgba(168, 85, 247, 0.25)',
                        color: '#e9d5ff',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px'
                      }}>
                        <FaMoon size={10} /> Overnight Shift
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '12.5px', color: '#94a3b8', marginTop: '5px' }}>
                    Synchronized with Roster Calendar, Biometric/Web Punch Widgets &amp; Payroll Calculation Engine
                  </div>
                </div>
              </div>

              {canModifyPolicy && (
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button
                    onClick={handleEditActive}
                    style={{
                      background: '#ffffff',
                      color: '#0f172a',
                      border: 'none',
                      borderRadius: '10px',
                      fontSize: '12.5px',
                      padding: '10px 18px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '7px',
                      fontWeight: '800',
                      cursor: 'pointer',
                      boxShadow: '0 4px 12px rgba(0,0,0,0.15)'
                    }}
                  >
                    <FaEdit size={13} color="#4f46e5" /> Edit Active Policy
                  </button>
                  {!policy.isActive && (
                    <button
                      onClick={() => handleActivate(policy.id)}
                      disabled={activating}
                      className="btn-gradient"
                      style={{ fontSize: '12.5px', padding: '10px 18px', borderRadius: '10px' }}
                    >
                      {activating ? 'Activating...' : 'Activate Policy'}
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Primary Shift Schedule Bar (4 High-Visibility KPIs) */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
              background: '#f8fafc',
              borderBottom: '1px solid #e2e8f0'
            }}>
              <div
                onClick={canModifyPolicy ? handleEditActive : undefined}
                style={{ padding: '18px 24px', borderRight: '1px solid #e2e8f0', cursor: canModifyPolicy ? 'pointer' : 'default' }}
              >
                <div style={{ fontSize: '11px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Shift Start Time
                </div>
                <div style={{ fontSize: '23px', fontWeight: '800', color: '#0f172a', marginTop: '4px' }}>
                  {fmtTime(policy.shiftStart)}
                </div>
                <div style={{ fontSize: '11.5px', color: '#3b82f6', fontWeight: '600', marginTop: '2px' }}>
                  Scheduled duty start
                </div>
              </div>

              <div
                onClick={canModifyPolicy ? handleEditActive : undefined}
                style={{ padding: '18px 24px', borderRight: '1px solid #e2e8f0', cursor: canModifyPolicy ? 'pointer' : 'default' }}
              >
                <div style={{ fontSize: '11px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Shift End Time
                </div>
                <div style={{ fontSize: '23px', fontWeight: '800', color: '#0f172a', marginTop: '4px' }}>
                  {fmtTime(policy.shiftEnd)}
                </div>
                <div style={{ fontSize: '11.5px', color: isNight ? '#7c3aed' : '#64748b', fontWeight: '600', marginTop: '2px' }}>
                  {isNight ? 'Next-day conclusion' : 'Same-day conclusion'}
                </div>
              </div>

              <div
                onClick={canModifyPolicy ? handleEditActive : undefined}
                style={{ padding: '18px 24px', borderRight: '1px solid #e2e8f0', cursor: canModifyPolicy ? 'pointer' : 'default' }}
              >
                <div style={{ fontSize: '11px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Total Shift Span
                </div>
                <div style={{ fontSize: '23px', fontWeight: '800', color: '#059669', marginTop: '4px' }}>
                  {shiftDuration} hrs
                </div>
                <div style={{ fontSize: '11.5px', color: '#059669', fontWeight: '600', marginTop: '2px' }}>
                  Includes {systemSettings.breakMinutes ?? 45}m break
                </div>
              </div>

              <div
                onClick={canModifyPolicy ? handleEditActive : undefined}
                style={{ padding: '18px 24px', cursor: canModifyPolicy ? 'pointer' : 'default' }}
              >
                <div style={{ fontSize: '11px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Punch Unlock Time
                </div>
                <div style={{ fontSize: '23px', fontWeight: '800', color: '#0891b2', marginTop: '4px' }}>
                  {checkInUnlockTimeStr}
                </div>
                <div style={{ fontSize: '11.5px', color: '#0891b2', fontWeight: '600', marginTop: '2px' }}>
                  Opens {systemSettings.checkInBeforeMinutes ?? 60}m pre-shift
                </div>
              </div>
            </div>

            {/* Grouped Rules Body (2 Logical Sub-Sections) */}
            <div style={{ padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: '24px' }}>
              {/* Group A: Attendance & Working Hour Thresholds */}
              <div>
                <div style={{
                  fontSize: '12px',
                  fontWeight: '800',
                  color: '#334155',
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  marginBottom: '12px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px'
                }}>
                  <FaUserClock color="#6366f1" /> Attendance &amp; Working Hour Thresholds
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
                  <div onClick={canModifyPolicy ? handleEditActive : undefined} style={ruleCardStyle('#f59e0b')}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '11.5px', fontWeight: '700', color: '#64748b' }}>Late Grace Period</span>
                      {canModifyPolicy && <FaEdit size={11} color="#94a3b8" />}
                    </div>
                    <div style={{ fontSize: '20px', fontWeight: '800', color: '#b45309', marginTop: '6px' }}>
                      {policy.graceMinutes != null ? `${policy.graceMinutes} mins` : 'N/A'}
                    </div>
                    <div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '4px' }}>
                      On-time buffer after {fmtTime(policy.shiftStart)}
                    </div>
                  </div>

                  <div onClick={canModifyPolicy ? handleEditActive : undefined} style={ruleCardStyle('#d97706')}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '11.5px', fontWeight: '700', color: '#64748b' }}>Half-Day Minimum</span>
                      {canModifyPolicy && <FaEdit size={11} color="#94a3b8" />}
                    </div>
                    <div style={{ fontSize: '20px', fontWeight: '800', color: '#92400e', marginTop: '6px' }}>
                      {policy.halfDayThresholdHours != null ? `${policy.halfDayThresholdHours} hrs` : 'N/A'}
                    </div>
                    <div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '4px' }}>
                      Required for 0.5 day credit
                    </div>
                  </div>

                  <div onClick={canModifyPolicy ? handleEditActive : undefined} style={ruleCardStyle('#10b981')}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '11.5px', fontWeight: '700', color: '#64748b' }}>Full-Day Requirement</span>
                      {canModifyPolicy && <FaEdit size={11} color="#94a3b8" />}
                    </div>
                    <div style={{ fontSize: '20px', fontWeight: '800', color: '#047857', marginTop: '6px' }}>
                      {policy.fullDayHours != null ? `${policy.fullDayHours} hrs` : 'N/A'}
                    </div>
                    <div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '4px' }}>
                      Required for full Present status
                    </div>
                  </div>

                  <div onClick={canModifyPolicy ? handleEditActive : undefined} style={ruleCardStyle('#6366f1')}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '11.5px', fontWeight: '700', color: '#64748b' }}>Overtime Tracking</span>
                      {canModifyPolicy && <FaEdit size={11} color="#94a3b8" />}
                    </div>
                    <div style={{ fontSize: '20px', fontWeight: '800', color: policy.allowOvertime ? '#15803d' : '#64748b', marginTop: '6px' }}>
                      {policy.allowOvertime ? 'Enabled' : 'Disabled'}
                    </div>
                    <div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '4px' }}>
                      Logs extra hours post shift end
                    </div>
                  </div>
                </div>
              </div>

              {/* Group B: Punch Windows, Checkout Gates & Off-Days */}
              <div>
                <div style={{
                  fontSize: '12px',
                  fontWeight: '800',
                  color: '#334155',
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  marginBottom: '12px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px'
                }}>
                  <FaBolt color="#e11d48" /> Punch Gates, Breaks &amp; Rest Schedule
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
                  <div onClick={canModifyPolicy ? handleEditActive : undefined} style={ruleCardStyle('#e11d48')}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '11.5px', fontWeight: '700', color: '#64748b' }}>Checkout Lock Gate</span>
                      {canModifyPolicy && <FaEdit size={11} color="#94a3b8" />}
                    </div>
                    <div style={{ fontSize: '18px', fontWeight: '800', color: '#be123c', marginTop: '7px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      {systemSettings.enforceCheckOutAfterShift === true ? (
                        <><FaLock size={13} /> Block Early Out</>
                      ) : (
                        <><FaUnlock size={13} /> Flexible Out</>
                      )}
                    </div>
                    <div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '5px' }}>
                      {systemSettings.enforceCheckOutAfterShift ? 'Locked until shift end' : 'Allows early checkout'}
                    </div>
                  </div>

                  <div onClick={canModifyPolicy ? handleEditActive : undefined} style={ruleCardStyle('#3b82f6')}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '11.5px', fontWeight: '700', color: '#64748b' }}>Post-Shift Prompt</span>
                      {canModifyPolicy && <FaEdit size={11} color="#94a3b8" />}
                    </div>
                    <div style={{ fontSize: '20px', fontWeight: '800', color: '#1d4ed8', marginTop: '6px' }}>
                      {systemSettings.checkOutGraceMinutes != null ? `${systemSettings.checkOutGraceMinutes} mins` : 'N/A'}
                    </div>
                    <div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '4px' }}>
                      Checkout reminder window
                    </div>
                  </div>

                  <div onClick={canModifyPolicy ? handleEditActive : undefined} style={ruleCardStyle('#ea580c')}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '11.5px', fontWeight: '700', color: '#64748b' }}>Break / Meal Allowance</span>
                      {canModifyPolicy && <FaEdit size={11} color="#94a3b8" />}
                    </div>
                    <div style={{ fontSize: '20px', fontWeight: '800', color: '#c2410c', marginTop: '6px' }}>
                      {systemSettings.breakMinutes != null ? `${systemSettings.breakMinutes} mins` : 'N/A'}
                    </div>
                    <div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '4px' }}>
                      Daily pause allotment
                    </div>
                  </div>

                  <div onClick={canModifyPolicy ? handleEditActive : undefined} style={ruleCardStyle('#475569')}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '11.5px', fontWeight: '700', color: '#64748b' }}>Weekly Rest Offs</span>
                      {canModifyPolicy && <FaEdit size={11} color="#94a3b8" />}
                    </div>
                    <div style={{ fontSize: '17px', fontWeight: '800', color: '#1e293b', marginTop: '8px' }}>
                      {formatWeeklyOffPolicyLabel(policy?.weeklyOffPolicy ?? systemSettings.weeklyOffPolicy)}
                    </div>
                    <div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '5px' }}>
                      Default roster rest days
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer Info Strip */}
            <div style={{
              padding: '12px 28px',
              background: '#f8fafc',
              borderTop: '1px solid #e2e8f0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '10px',
              fontSize: '12px',
              color: '#475569'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <FaCheckCircle color="#10b981" size={14} />
                <span>
                  Only one attendance policy is active at any time. Saving updates persists immediately to PostgreSQL and syncs across all modules.
                </span>
              </div>
            </div>
          </div>

          {/* ═══════════════════════════════════════════════════════════════
              SECTION 2: EQUAL-SPACE COLLAPSIBLE TOGGLES (SHIFTS & PROFILES)
          ═══════════════════════════════════════════════════════════════ */}
          <div className="policy-equal-toggle-grid">
            {/* Equal Box 1: Shift Master Categories Toggle */}
            <div className="policy-toggle-card">
              <button
                type="button"
                onClick={() => setShiftsOpen(prev => !prev)}
                aria-expanded={shiftsOpen}
                className="policy-toggle-header"
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                  <div style={{
                    width: 40,
                    height: 40,
                    borderRadius: '11px',
                    background: '#eef2ff',
                    color: '#4f46e5',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}>
                    <FaLayerGroup size={16} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <h3 style={{ margin: 0, fontSize: '15.5px', fontWeight: '800', color: '#0f172a' }}>
                        Shift Master Categories
                      </h3>
                      <span style={{
                        fontSize: '11px',
                        fontWeight: '800',
                        padding: '2px 8px',
                        borderRadius: '999px',
                        background: '#eef2ff',
                        color: '#4f46e5'
                      }}>
                        {filteredShifts.length}
                      </span>
                    </div>
                    <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {shiftsOpen ? 'Click to collapse shift templates' : 'Click to view & manage shift templates'}
                    </p>
                  </div>
                </div>

                <span className={`policy-toggle-chevron ${shiftsOpen ? 'is-open' : ''}`}>
                  <FaChevronDown size={12} />
                </span>
              </button>

              <div className={`policy-toggle-collapse ${shiftsOpen ? 'is-open' : ''}`} aria-hidden={!shiftsOpen}>
                <div className="policy-toggle-inner">
                  <div style={{ padding: '0 20px 20px', borderTop: '1px solid #f1f5f9' }}>
                    <div style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '12px 0',
                      gap: '10px',
                      flexWrap: 'wrap'
                    }}>
                      <span style={{ fontSize: '12px', color: '#64748b' }}>
                        {canModifyPolicy
                          ? 'Synced with Roster Management'
                          : 'Read-only shift templates'}
                      </span>

                      {canModifyPolicy && (
                        <button
                          type="button"
                          onClick={handleOpenAddShift}
                          className="btn-outline-indigo"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            fontSize: '12px',
                            padding: '6px 12px',
                            fontWeight: '700',
                            borderRadius: '8px'
                          }}
                        >
                          <FaPlus size={10} /> Add Shift
                        </button>
                      )}
                    </div>

                    {filteredShifts.length === 0 ? (
                      <div style={{ padding: '24px', textAlign: 'center', color: '#94a3b8', fontSize: '13px' }}>
                        No custom shift categories configured yet.
                      </div>
                    ) : (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '10px' }}>
                        {filteredShifts.map(s => (
                          <div
                            key={s.id || s.code}
                            style={{
                              padding: '12px 14px',
                              borderRadius: '12px',
                              background: '#f8fafc',
                              border: `1px solid ${s.borderColor || '#e2e8f0'}`,
                              borderLeft: `4px solid ${s.color || '#6366f1'}`,
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'flex-start',
                              gap: '8px',
                              minWidth: 0
                            }}
                          >
                            <div style={{ minWidth: 0 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                <span style={{
                                  fontSize: '11px',
                                  fontWeight: '800',
                                  padding: '2px 7px',
                                  borderRadius: '5px',
                                  background: s.bgColor || '#eff6ff',
                                  color: s.color || '#2563eb'
                                }}>
                                  {s.code}
                                </span>
                                <strong style={{ color: '#0f172a', fontSize: '13px' }}>{s.name}</strong>
                              </div>
                              <div style={{ color: '#475569', fontSize: '11.5px', fontWeight: '600', marginTop: '5px' }}>
                                {format12Hour(s.startTime)} – {format12Hour(s.endTime)}
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '4px', fontSize: '11px', color: '#64748b', flexWrap: 'wrap' }}>
                                <span>{s.durationHours} hrs</span>
                                <span>•</span>
                                <span>Grace {s.graceMinutes ?? 15}m</span>
                                {s.isNightShift && (
                                  <span style={{ background: '#ede9fe', color: '#7c3aed', padding: '1px 6px', borderRadius: '4px', fontWeight: '700' }}>
                                    Night
                                  </span>
                                )}
                              </div>
                            </div>

                            {canModifyPolicy && (
                              <div style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditShift(s)}
                                  style={{
                                    border: '1px solid #cbd5e1',
                                    background: '#ffffff',
                                    color: '#334155',
                                    borderRadius: '7px',
                                    padding: '5px 7px',
                                    cursor: 'pointer',
                                    fontSize: '11px',
                                    display: 'flex',
                                    alignItems: 'center'
                                  }}
                                  title="Edit shift category"
                                >
                                  <FaEdit size={11} />
                                </button>
                                {s.code !== 'GS' && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteShift(s)}
                                    style={{
                                      border: '1px solid #fecdd3',
                                      background: '#fff1f2',
                                      color: '#e11d48',
                                      borderRadius: '7px',
                                      padding: '5px 7px',
                                      cursor: 'pointer',
                                      fontSize: '11px',
                                      display: 'flex',
                                      alignItems: 'center'
                                    }}
                                    title="Delete shift category"
                                  >
                                    <FaTrashAlt size={10} />
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Equal Box 2: Saved Policy Profiles Toggle */}
            <div className="policy-toggle-card">
              <button
                type="button"
                onClick={() => setProfilesOpen(prev => !prev)}
                aria-expanded={profilesOpen}
                className="policy-toggle-header"
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                  <div style={{
                    width: 40,
                    height: 40,
                    borderRadius: '11px',
                    background: '#ecfdf5',
                    color: '#059669',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}>
                    <FaCalendarCheck size={16} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <h3 style={{ margin: 0, fontSize: '15.5px', fontWeight: '800', color: '#0f172a' }}>
                        Saved Policy Profiles
                      </h3>
                      <span style={{
                        fontSize: '11px',
                        fontWeight: '800',
                        padding: '2px 8px',
                        borderRadius: '999px',
                        background: '#ecfdf5',
                        color: '#059669'
                      }}>
                        {allPolicies.length}
                      </span>
                    </div>
                    <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {profilesOpen ? 'Click to collapse saved policy profiles' : 'Click to switch or manage saved policies'}
                    </p>
                  </div>
                </div>

                <span className={`policy-toggle-chevron ${profilesOpen ? 'is-open' : ''}`}>
                  <FaChevronDown size={12} />
                </span>
              </button>

              <div className={`policy-toggle-collapse ${profilesOpen ? 'is-open' : ''}`} aria-hidden={!profilesOpen}>
                <div className="policy-toggle-inner">
                  <div style={{ padding: '14px 20px 20px', borderTop: '1px solid #f1f5f9' }}>
                    {allPolicies.length === 0 ? (
                      <div style={{ padding: '24px', textAlign: 'center', color: '#94a3b8', fontSize: '13px' }}>
                        No saved policy profiles found.
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        {allPolicies.map((item) => (
                          <div
                            key={item.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              flexWrap: 'wrap',
                              gap: '10px',
                              padding: '12px 14px',
                              borderRadius: '12px',
                              border: item.isActive ? '1px solid #86efac' : '1px solid #e2e8f0',
                              background: item.isActive ? '#f0fdf4' : '#f8fafc'
                            }}
                          >
                            <div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                <strong style={{ fontSize: '13.5px', color: '#0f172a' }}>{item.name}</strong>
                                <span style={{
                                  fontSize: '10.5px',
                                  fontWeight: '700',
                                  padding: '2px 8px',
                                  borderRadius: '999px',
                                  background: item.isActive ? '#dcfce7' : '#e2e8f0',
                                  color: item.isActive ? '#15803d' : '#475569'
                                }}>
                                  {item.isActive ? 'Active' : 'Inactive'}
                                </span>
                              </div>
                              <div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '4px' }}>
                                {fmtTime(item.shiftStart)} – {fmtTime(item.shiftEnd)} • Grace: {item.graceMinutes ?? 0}m • Full Day: {item.fullDayHours ?? 8}h
                              </div>
                            </div>

                            {canModifyPolicy && !item.isActive && (
                              <div style={{ display: 'flex', gap: '6px' }}>
                                <button
                                  type="button"
                                  onClick={() => handleActivate(item.id)}
                                  disabled={activating}
                                  className="btn-outline-indigo"
                                  style={{ padding: '5px 11px', fontSize: '11.5px', fontWeight: '700', borderRadius: '8px' }}
                                >
                                  Activate
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeletePolicy(item)}
                                  style={{
                                    border: '1px solid #fecdd3',
                                    background: '#fff1f2',
                                    color: '#e11d48',
                                    borderRadius: '8px',
                                    padding: '5px 9px',
                                    cursor: 'pointer',
                                    fontSize: '11.5px',
                                    display: 'flex',
                                    alignItems: 'center'
                                  }}
                                  title="Delete Policy"
                                >
                                  <FaTrashAlt size={11} />
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </>
      ) : (
        /* Empty state */
        <div style={{
          padding: '72px 32px',
          textAlign: 'center',
          border: '2px dashed #cbd5e1',
          borderRadius: '20px',
          background: '#ffffff'
        }}>
          <div style={{
            width: 68,
            height: 68,
            borderRadius: 18,
            background: '#eef2ff',
            color: '#4f46e5',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 28,
            margin: '0 auto 18px'
          }}>
            <FaClock />
          </div>
          <h3 style={{ margin: 0, fontSize: 19, fontWeight: 800, color: '#0f172a' }}>
            No Active Attendance Policy
          </h3>
          <p style={{ margin: '8px auto 24px', fontSize: 13.5, color: '#64748b', maxWidth: 400, lineHeight: 1.6 }}>
            Create an attendance policy to define shift hours, pre-shift punch windows, grace periods, and overtime rules.
          </p>
          {canModifyPolicy && (
            <button
              onClick={handleOpenCreate}
              className="btn-gradient"
              style={{ padding: '11px 24px', borderRadius: '10px', fontWeight: '700', fontSize: '13.5px' }}
            >
              + Create First Policy
            </button>
          )}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════
          MODAL 1: CREATE & EDIT ATTENDANCE POLICY
      ═══════════════════════════════════════════════════════════════════ */}
      {showModal && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowModal(false);
              setForm(EMPTY_FORM);
            }
          }}
          className="emp-modal-overlay"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            backdropFilter: 'blur(4px)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px'
          }}
        >
          <div className="card-modern" style={{ maxWidth: '640px', width: '96%', borderRadius: '18px', background: '#fff', boxShadow: '0 20px 40px -10px rgba(15, 23, 42, 0.3)', overflow: 'hidden' }}>
            {/* Modal Header */}
            <div style={{ padding: '20px 24px', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'linear-gradient(135deg, #f8fafc 0%, #ffffff 100%)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: 38, height: 38, borderRadius: '10px', background: '#eef2ff', color: '#4f46e5', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <FaEdit size={16} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '17px', fontWeight: '800', color: '#0f172a' }}>
                    {isEditing ? 'Edit Active Policy & Backend Bindings' : 'Create & Bind Attendance Policy'}
                  </h3>
                  <div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '2px' }}>
                    Configures server database &amp; synchronizes punch windows, checkout gates &amp; roster rules
                  </div>
                </div>
              </div>
              <button
                onClick={() => {
                  setShowModal(false);
                  setForm(EMPTY_FORM);
                }}
                style={{ border: 'none', background: '#f1f5f9', borderRadius: '8px', padding: '7px', cursor: 'pointer', color: '#64748b' }}
              >
                <FaTimes size={14} />
              </button>
            </div>

            {/* Modal Body */}
            <div style={{ maxHeight: '72vh', overflowY: 'auto', padding: '20px 24px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '12px', marginBottom: '16px' }}>
                <div>
                  <label style={{ fontSize: '11px', fontWeight: '700', color: '#334155', display: 'block', marginBottom: '4px' }}>
                    Policy Name *
                  </label>
                  <input
                    name="name"
                    value={form.name}
                    onChange={handleChange}
                    placeholder="e.g. Standard Shift Policy"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '11px', fontWeight: '700', color: '#334155', display: 'block', marginBottom: '4px' }}>
                    Shift Code *
                  </label>
                  <input
                    name="shiftCode"
                    value={form.shiftCode}
                    onChange={(e) => setForm({ ...form, shiftCode: e.target.value.toUpperCase() })}
                    placeholder="e.g. GS"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', fontWeight: '700' }}
                  />
                </div>
              </div>

              <div style={{ padding: '14px', borderRadius: '12px', background: '#f8fafc', border: '1px solid #e2e8f0', marginBottom: '16px' }}>
                <div style={{ fontSize: '12px', fontWeight: '800', color: '#1e293b', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <FaClock color="#6366f1" size={12} />
                  Shift Hours &amp; Day-Span
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '10px' }}>
                  <div>
                    <label style={{ fontSize: '11px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>
                      Shift Start Time *
                    </label>
                    <input
                      type="time"
                      name="shiftStart"
                      value={form.shiftStart}
                      onChange={handleChange}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                    />
                    <div style={{ fontSize: '10.5px', color: '#64748b', marginTop: '3px' }}>
                      Formatted: <strong>{fmtTime(form.shiftStart)}</strong>
                    </div>
                  </div>
                  <div>
                    <label style={{ fontSize: '11px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>
                      Shift End Time *
                    </label>
                    <input
                      type="time"
                      name="shiftEnd"
                      value={form.shiftEnd}
                      onChange={handleChange}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                    />
                    <div style={{ fontSize: '10.5px', color: '#64748b', marginTop: '3px' }}>
                      Formatted: <strong>{fmtTime(form.shiftEnd)}</strong>
                    </div>
                  </div>
                </div>

                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: '#1e293b', cursor: 'pointer', marginTop: '6px' }}>
                  <input
                    type="checkbox"
                    name="isNightShift"
                    checked={form.isNightShift}
                    onChange={handleChange}
                  />
                  <span>🌙 <strong>Spans midnight (Overnight / Next-Day Shift)</strong></span>
                </label>
              </div>

              <div style={{ padding: '14px', borderRadius: '12px', background: '#f8fafc', border: '1px solid #e2e8f0', marginBottom: '16px' }}>
                <div style={{ fontSize: '12px', fontWeight: '800', color: '#1e293b', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <FaSignInAlt color="#10b981" size={12} />
                  Punch Access &amp; Checkout Restrictions
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '10px' }}>
                  <div>
                    <label style={{ fontSize: '11px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>
                      Check-In Window (Pre-Shift Access)
                    </label>
                    <select
                      name="checkInBeforeMinutes"
                      value={form.checkInBeforeMinutes}
                      onChange={handleChange}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '12px', background: '#fff' }}
                    >
                      <option value={60}>60 min before shift start (Required 1-Hour Rule)</option>
                      <option value={30}>30 min before shift start</option>
                      <option value={15}>15 min before shift start</option>
                      <option value={10}>10 min before shift start</option>
                    </select>
                  </div>

                  <div>
                    <label style={{ fontSize: '11px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>
                      Checkout Prompt Window
                    </label>
                    <select
                      name="checkOutGraceMinutes"
                      value={form.checkOutGraceMinutes}
                      onChange={handleChange}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '12px', background: '#fff' }}
                    >
                      <option value={10}>Within 10 min after shift</option>
                      <option value={15}>Within 15 min after shift</option>
                      <option value={30}>Within 30 min after shift</option>
                      <option value={60}>Within 60 min after shift</option>
                    </select>
                  </div>
                </div>

                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: '#1e293b', cursor: 'pointer', marginTop: '6px' }}>
                  <input
                    type="checkbox"
                    name="enforceCheckOutAfterShift"
                    checked={form.enforceCheckOutAfterShift}
                    onChange={handleChange}
                  />
                  <span>🔒 <strong>Enforce Shift Completion (Block checkout before scheduled shift end)</strong></span>
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px', marginBottom: '16px' }}>
                <div>
                  <label style={{ fontSize: '10.5px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>
                    Grace (min) *
                  </label>
                  <input
                    type="number"
                    name="graceMinutes"
                    min="0"
                    value={form.graceMinutes}
                    onChange={handleChange}
                    style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '10.5px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>
                    Break (min) *
                  </label>
                  <input
                    type="number"
                    name="breakMinutes"
                    min="0"
                    value={form.breakMinutes}
                    onChange={handleChange}
                    style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '10.5px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>
                    Half-Day (hrs) *
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    name="halfDayThresholdHours"
                    min="0"
                    value={form.halfDayThresholdHours}
                    onChange={handleChange}
                    style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '10.5px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>
                    Full-Day (hrs) *
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    name="fullDayHours"
                    min="0"
                    value={form.fullDayHours}
                    onChange={handleChange}
                    style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                  />
                </div>
              </div>

              <div style={{ marginBottom: '16px' }}>
                <label style={{ fontSize: '11px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>
                  Weekly Rest Off Schedule
                </label>
                <select
                  name="weeklyOffPolicy"
                  value={form.weeklyOffPolicy}
                  onChange={handleChange}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '12px', background: '#fff' }}
                >
                  <option value="SAT_SUN">Saturday &amp; Sunday Off (Standard 5-day week)</option>
                  <option value="SUN_ONLY">Sunday Only Off (6-day operational week)</option>
                  <option value="SAT_ONLY">Saturday Only Off</option>
                  <option value="MON_OFF">Monday Off (6-day operational week)</option>
                  <option value="TUE_OFF">Tuesday Off (6-day operational week)</option>
                  <option value="WED_OFF">Wednesday Off (6-day operational week)</option>
                  <option value="THU_OFF">Thursday Off (6-day operational week)</option>
                  <option value="FRI_OFF">Friday Off (6-day operational week)</option>
                  <option value="FRI_SAT">Friday &amp; Saturday Off</option>
                  <option value="ALT_SAT">Sundays + 2nd &amp; 4th Saturdays Off</option>
                  <option value="ROTATIONAL">Rotational Weekly Off (Per-employee schedule)</option>
                  <option value="SUN_WORKING">All 7 Days Operational (Continuous Duty)</option>
                </select>
              </div>

              <div style={{ display: 'flex', gap: '12px', marginTop: '10px' }}>
                <label style={{
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '10px 14px',
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: '10px',
                  cursor: 'pointer'
                }}>
                  <div>
                    <p style={{ margin: 0, fontSize: '12px', fontWeight: 700, color: '#1e293b' }}>Allow Overtime</p>
                    <p style={{ margin: 0, fontSize: '10px', color: '#64748b' }}>Log hours beyond shift end</p>
                  </div>
                  <input
                    type="checkbox"
                    name="allowOvertime"
                    checked={form.allowOvertime}
                    onChange={handleChange}
                    style={{ width: '18px', height: '18px', cursor: 'pointer' }}
                  />
                </label>

                <label style={{
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '10px 14px',
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: '10px',
                  cursor: 'pointer'
                }}>
                  <div>
                    <p style={{ margin: 0, fontSize: '12px', fontWeight: 700, color: '#1e293b' }}>Set as Active Policy</p>
                    <p style={{ margin: 0, fontSize: '10px', color: '#64748b' }}>Activate across server immediately</p>
                  </div>
                  <input
                    type="checkbox"
                    name="isActive"
                    checked={form.isActive}
                    onChange={handleChange}
                    style={{ width: '18px', height: '18px', cursor: 'pointer' }}
                  />
                </label>
              </div>
            </div>

            {/* Modal Actions */}
            <div style={{ padding: '16px 24px', background: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                onClick={() => {
                  setShowModal(false);
                  setForm(EMPTY_FORM);
                }}
                className="btn-outline-secondary"
                style={{ padding: '9px 18px', fontSize: '12.5px', borderRadius: '9px' }}
              >
                Cancel
              </button>
              <button
                onClick={handleCreate}
                disabled={saving}
                className="btn-gradient"
                style={{ padding: '9px 22px', fontSize: '12.5px', fontWeight: '700', borderRadius: '9px' }}
              >
                {saving ? 'Saving & Binding...' : 'Save & Bind to All Subsystems'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════
          MODAL 2: EDIT OR ADD SHIFT MASTER CATEGORY
      ═══════════════════════════════════════════════════════════════════ */}
      {showShiftModal && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowShiftModal(false);
            }
          }}
          className="emp-modal-overlay"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            backdropFilter: 'blur(4px)',
            zIndex: 10000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px'
          }}
        >
          <div className="card-modern" style={{ maxWidth: '540px', width: '96%', borderRadius: '18px', background: '#fff', boxShadow: '0 20px 40px -10px rgba(15, 23, 42, 0.3)', overflow: 'hidden' }}>
            <div style={{ padding: '20px 24px', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'linear-gradient(135deg, #f8fafc 0%, #ffffff 100%)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: 38, height: 38, borderRadius: '10px', background: '#eff6ff', color: '#2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <FaClock size={16} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '17px', fontWeight: '800', color: '#0f172a' }}>
                    {isEditingShift ? `Edit Shift Category (${shiftForm.code})` : 'Add New Shift Category'}
                  </h3>
                  <div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '2px' }}>
                    Updates PostgreSQL shift_master table &amp; syncs to Roster Management
                  </div>
                </div>
              </div>
              <button
                onClick={() => setShowShiftModal(false)}
                style={{ border: 'none', background: '#f1f5f9', borderRadius: '8px', padding: '7px', cursor: 'pointer', color: '#64748b' }}
              >
                <FaTimes size={14} />
              </button>
            </div>

            <div style={{ maxHeight: '72vh', overflowY: 'auto', padding: '20px 24px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '12px', marginBottom: '14px' }}>
                <div>
                  <label style={{ fontSize: '11px', fontWeight: '700', color: '#334155', display: 'block', marginBottom: '4px' }}>
                    Shift Name *
                  </label>
                  <input
                    type="text"
                    value={shiftForm.name}
                    onChange={(e) => setShiftForm({ ...shiftForm, name: e.target.value })}
                    placeholder="e.g. Morning Shift"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '11px', fontWeight: '700', color: '#334155', display: 'block', marginBottom: '4px' }}>
                    Shift Code *
                  </label>
                  <input
                    type="text"
                    value={shiftForm.code}
                    disabled={isEditingShift && (shiftForm.code === 'GS' || shiftForm.code === '12-9')}
                    onChange={(e) => setShiftForm({ ...shiftForm, code: e.target.value.toUpperCase() })}
                    placeholder="e.g. MS"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', fontWeight: '800' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '14px' }}>
                <div>
                  <label style={{ fontSize: '11px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>
                    Start Time *
                  </label>
                  <input
                    type="time"
                    value={shiftForm.startTime}
                    onChange={(e) => setShiftForm({ ...shiftForm, startTime: e.target.value })}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                  />
                  <div style={{ fontSize: '10.5px', color: '#64748b', marginTop: '3px' }}>
                    Formatted: <strong>{fmtTime(shiftForm.startTime)}</strong>
                  </div>
                </div>
                <div>
                  <label style={{ fontSize: '11px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>
                    End Time *
                  </label>
                  <input
                    type="time"
                    value={shiftForm.endTime}
                    onChange={(e) => setShiftForm({ ...shiftForm, endTime: e.target.value })}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                  />
                  <div style={{ fontSize: '10.5px', color: '#64748b', marginTop: '3px' }}>
                    Formatted: <strong>{fmtTime(shiftForm.endTime)}</strong>
                  </div>
                </div>
              </div>

              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: '#1e293b', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={shiftForm.isNightShift}
                    onChange={(e) => setShiftForm({ ...shiftForm, isNightShift: e.target.checked })}
                  />
                  <span>🌙 <strong>Spans midnight (Overnight / Next-Day Shift)</strong></span>
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px', marginBottom: '14px' }}>
                <div>
                  <label style={{ fontSize: '10.5px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>
                    Duration (hrs)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    value={shiftForm.durationHours}
                    onChange={(e) => setShiftForm({ ...shiftForm, durationHours: Number(e.target.value) })}
                    style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '10.5px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>
                    Break (min)
                  </label>
                  <input
                    type="number"
                    value={shiftForm.breakMinutes}
                    onChange={(e) => setShiftForm({ ...shiftForm, breakMinutes: Number(e.target.value) })}
                    style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '10.5px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>
                    Grace (min)
                  </label>
                  <input
                    type="number"
                    value={shiftForm.graceMinutes}
                    onChange={(e) => setShiftForm({ ...shiftForm, graceMinutes: Number(e.target.value) })}
                    style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                  />
                </div>
              </div>

              <div style={{ marginBottom: '14px' }}>
                <label style={{ fontSize: '11px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '6px' }}>
                  Badge Color Theme
                </label>
                <div style={{ display: 'flex', gap: '8px' }}>
                  {[
                    { color: '#e11d48', bg: '#fff1f2', border: '#fecdd3', label: 'Rose' },
                    { color: '#0284c7', bg: '#f0f9ff', border: '#bae6fd', label: 'Sky' },
                    { color: '#d97706', bg: '#fffbeb', border: '#fde68a', label: 'Amber' },
                    { color: '#7c3aed', bg: '#f5f3ff', border: '#ddd6fe', label: 'Purple' },
                    { color: '#059669', bg: '#ecfdf5', border: '#a7f3d0', label: 'Emerald' },
                    { color: '#2563eb', bg: '#eff6ff', border: '#bfdbfe', label: 'Blue' }
                  ].map(c => (
                    <button
                      key={c.color}
                      type="button"
                      onClick={() => setShiftForm({ ...shiftForm, color: c.color, bgColor: c.bg, borderColor: c.border })}
                      style={{
                        width: '32px',
                        height: '32px',
                        borderRadius: '8px',
                        background: c.color,
                        border: shiftForm.color === c.color ? '3px solid #0f172a' : '1px solid transparent',
                        cursor: 'pointer'
                      }}
                      title={c.label}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label style={{ fontSize: '11px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>
                  Description
                </label>
                <input
                  type="text"
                  value={shiftForm.description}
                  onChange={(e) => setShiftForm({ ...shiftForm, description: e.target.value })}
                  placeholder="e.g. Operational Duty Shift"
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                />
              </div>
            </div>

            <div style={{ padding: '16px 24px', background: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                onClick={() => setShowShiftModal(false)}
                className="btn-outline-secondary"
                style={{ padding: '9px 18px', fontSize: '12.5px', borderRadius: '9px' }}
              >
                Cancel
              </button>
              <button
                onClick={handleSaveShift}
                disabled={savingShift}
                className="btn-gradient"
                style={{ padding: '9px 22px', fontSize: '12.5px', fontWeight: '700', borderRadius: '9px' }}
              >
                {savingShift ? 'Saving to Database...' : 'Save Shift to Database'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}