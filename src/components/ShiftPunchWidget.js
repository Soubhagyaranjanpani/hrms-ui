import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { FaSignInAlt, FaSignOutAlt, FaExclamationTriangle } from 'react-icons/fa';
import { API_ENDPOINTS, STORAGE_KEYS } from '../config/api.config';
import { toast } from './Toast';
import {
  saveStoredShifts,
  getShiftSystemSettings,
  saveShiftSystemSettings,
  evaluateShiftTimingRules,
  checkShiftCheckoutRule,
  filterBackendRecordsForCurrentEmployee,
  format12Hour,
  getTodayDateYMD,
  isBackendBusinessFailure,
  extractBackendErrorMessage,
  formatBackendStatusLabel
} from '../utils/rosterUtils';

const unwrapApiResponse = (body) => body?.response ?? body?.data ?? body;

const normalizeBackendDate = (d) => {
  if (!d) return '';
  if (Array.isArray(d) && d.length >= 3) {
    return `${d[0]}-${String(d[1]).padStart(2, '0')}-${String(d[2]).padStart(2, '0')}`;
  }
  const s = String(d).trim();
  if (s.includes('T')) return s.split('T')[0];
  if (s.includes(' ')) return s.split(' ')[0];
  return s;
};

const EMPTY_TODAY_RECORD = () => ({
  date: getTodayDateYMD(),
  checkIn: null,
  checkOut: null,
  status: 'NOT_CHECKED_IN',
  leaveType: null,
  workingHours: 0,
  overtimeHours: 0
});

const getStatusBadgeColors = (status) => {
  const s = String(status || '').toUpperCase();
  if (s === 'PRESENT') return { bg: '#ecfdf5', color: '#065f46', border: '#a7f3d0' };
  if (s === 'HALF_DAY') return { bg: '#fffbeb', color: '#92400e', border: '#fde68a' };
  if (s === 'ABSENT') return { bg: '#fef2f2', color: '#991b1b', border: '#fecaca' };
  if (s === 'LEAVE') return { bg: '#eff6ff', color: '#1e40af', border: '#bfdbfe' };
  if (s === 'HOLIDAY') return { bg: '#f5f3ff', color: '#5b21b6', border: '#ddd6fe' };
  if (s === 'WEEKEND') return { bg: '#f1f5f9', color: '#475569', border: '#cbd5e1' };
  return { bg: '#f8fafc', color: '#64748b', border: '#e2e8f0' };
};

const ShiftPunchWidget = ({ user, onAttendanceChange }) => {
  const [todayRecord, setTodayRecord] = useState(EMPTY_TODAY_RECORD);
  const [loading, setLoading] = useState(false);
  const [showEarlyConfirmModal, setShowEarlyConfirmModal] = useState(false);
  const [backendShift, setBackendShift] = useState(null);
  const [shiftSettings, setShiftSettings] = useState(null);
  const [shiftLoading, setShiftLoading] = useState(true);
  const [statusError, setStatusError] = useState('');

  const getAuthConfig = useCallback(() => {
    const rawToken =
      localStorage.getItem(STORAGE_KEYS.JWT_TOKEN) ||
      localStorage.getItem('jwtToken') ||
      localStorage.getItem('token');
    const token = rawToken ? (rawToken.startsWith('Bearer ') ? rawToken : `Bearer ${rawToken}`) : '';
    return {
      headers: {
        Authorization: token,
        'Content-Type': 'application/json'
      }
    };
  }, []);

  const fetchShiftConfig = useCallback(async () => {
    setShiftLoading(true);
    try {
      const [myShiftRes, settingsRes] = await Promise.allSettled([
        axios.get(API_ENDPOINTS.GET_MY_SHIFT, getAuthConfig()),
        axios.get(API_ENDPOINTS.GET_SHIFT_SETTINGS, getAuthConfig())
      ]);

      if (myShiftRes.status === 'fulfilled') {
        const shiftData = unwrapApiResponse(myShiftRes.value.data);
        if (shiftData && shiftData.code && shiftData.startTime && shiftData.endTime && shiftData.isActive !== false) {
          setBackendShift({
            ...shiftData,
            startTime: String(shiftData.startTime).substring(0, 5),
            endTime: String(shiftData.endTime).substring(0, 5)
          });
        } else {
          setBackendShift(null);
        }
      } else {
        setBackendShift(null);
      }

      if (settingsRes.status === 'fulfilled') {
        const settingsData = unwrapApiResponse(settingsRes.value.data);
        if (settingsData && typeof settingsData === 'object') {
          const mergedSettings = {
            ...getShiftSystemSettings(),
            ...(settingsData.checkInBeforeMinutes != null ? { checkInBeforeMinutes: Number(settingsData.checkInBeforeMinutes) } : {}),
            ...(settingsData.enforceCheckOutAfterShift != null ? { enforceCheckOutAfterShift: Boolean(settingsData.enforceCheckOutAfterShift) } : {}),
            ...(settingsData.checkOutGraceMinutes != null ? { checkOutGraceMinutes: Number(settingsData.checkOutGraceMinutes) } : {})
          };
          setShiftSettings(mergedSettings);
          saveShiftSystemSettings(mergedSettings);
          if (Array.isArray(settingsData.availableShifts) && settingsData.availableShifts.length > 0) {
            saveStoredShifts(settingsData.availableShifts, false);
          }
        }
      }
    } catch {
      setBackendShift(null);
    } finally {
      setShiftLoading(false);
    }
  }, [getAuthConfig]);

  const fetchTodayStatus = useCallback(async () => {
    const today = getTodayDateYMD();
    const nowDate = new Date();
    setStatusError('');
    try {
      const [myRes, dashRes] = await Promise.allSettled([
        axios.get(API_ENDPOINTS.GET_MY_ATTENDANCE, getAuthConfig()),
        axios.get(API_ENDPOINTS.GET_DASHBOARD, {
          params: { month: nowDate.getMonth() + 1, year: nowDate.getFullYear() },
          ...getAuthConfig()
        })
      ]);

      let todayMatch = null;
      if (myRes.status === 'fulfilled') {
        const rawRecords = unwrapApiResponse(myRes.value.data) || [];
        const records = filterBackendRecordsForCurrentEmployee(
          Array.isArray(rawRecords) ? rawRecords.filter((r) => r && r.isDeleted !== true) : [],
          user
        );
        todayMatch = records.find((r) => normalizeBackendDate(r.date || r.attendanceDate || r.punchDate) === today) || null;
      }

      let dashMatch = null;
      if (dashRes.status === 'fulfilled') {
        const rawDash = unwrapApiResponse(dashRes.value.data) || [];
        const dashRecords = filterBackendRecordsForCurrentEmployee(Array.isArray(rawDash) ? rawDash : [], user);
        dashMatch = dashRecords.find((r) => normalizeBackendDate(r.date) === today) || null;
      }

      if (myRes.status === 'rejected' && dashRes.status === 'rejected') {
        setStatusError(extractBackendErrorMessage(myRes.reason, 'Failed to load today attendance status.'));
        return null;
      }

      if (todayMatch) {
        const cIn = todayMatch.checkIn || todayMatch.inTime || null;
        const cOut = todayMatch.checkOut || todayMatch.outTime || null;
        const authoritativeStatus = todayMatch.status || dashMatch?.status || 'PRESENT';
        const updated = {
          id: todayMatch.id,
          date: today,
          checkIn: cIn,
          checkOut: cOut,
          status: authoritativeStatus,
          leaveType: dashMatch?.leaveType || todayMatch.leaveType || null,
          workingHours: todayMatch.workingHours != null ? Number(todayMatch.workingHours) : 0,
          overtimeHours: todayMatch.overtimeHours != null ? Number(todayMatch.overtimeHours) : 0
        };
        setTodayRecord(updated);
        return updated;
      }

      const empty = {
        ...EMPTY_TODAY_RECORD(),
        status: dashMatch?.status || 'NOT_CHECKED_IN',
        leaveType: dashMatch?.leaveType || null,
        workingHours: dashMatch?.workingHours != null ? Number(dashMatch.workingHours) : 0
      };
      setTodayRecord(empty);
      return empty;
    } catch (err) {
      setStatusError(extractBackendErrorMessage(err, 'Failed to load today attendance status.'));
      return null;
    }
  }, [getAuthConfig, user]);

  useEffect(() => {
    fetchShiftConfig();
  }, [fetchShiftConfig, user]);

  useEffect(() => {
    fetchTodayStatus();
  }, [fetchTodayStatus]);

  useEffect(() => {
    const handleRefresh = () => {
      fetchShiftConfig();
      fetchTodayStatus();
    };
    window.addEventListener('hrms_attendance_updated', handleRefresh);
    window.addEventListener('hrms_shifts_updated', handleRefresh);
    window.addEventListener('hrms_policy_updated', handleRefresh);
    return () => {
      window.removeEventListener('hrms_attendance_updated', handleRefresh);
      window.removeEventListener('hrms_shifts_updated', handleRefresh);
      window.removeEventListener('hrms_policy_updated', handleRefresh);
    };
  }, [fetchShiftConfig, fetchTodayStatus]);

  const handleCheckIn = async () => {
    if (!backendShift) {
      toast.error('Shift Unavailable', 'No active shift found in database.');
      return;
    }
    if (todayRecord.checkIn) {
      toast.info('Already Checked In', `Checked in today at ${format12Hour(todayRecord.checkIn)}.`);
      return;
    }

    setLoading(true);
    try {
      const response = await axios.post(
        API_ENDPOINTS.CHECK_IN,
        null,
        {
          params: backendShift?.code ? { shiftCode: backendShift.code } : undefined,
          ...getAuthConfig()
        }
      );

      const body = response.data;
      if (isBackendBusinessFailure(body)) {
        throw new Error(extractBackendErrorMessage(body, 'Check-in was rejected by the server.'));
      }

      const synced = await fetchTodayStatus();
      toast.success('Checked In', body?.message || 'Check-in recorded successfully.');
      window.dispatchEvent(new Event('hrms_attendance_updated'));
      if (onAttendanceChange) onAttendanceChange(synced);
    } catch (error) {
      toast.error('Check-in Failed', extractBackendErrorMessage(error, 'Unable to record check-in.'));
    } finally {
      setLoading(false);
    }
  };

  const executeCheckOut = async () => {
    setLoading(true);
    setShowEarlyConfirmModal(false);
    try {
      const response = await axios.post(
        API_ENDPOINTS.CHECK_OUT,
        null,
        {
          params: backendShift?.code ? { shiftCode: backendShift.code } : undefined,
          ...getAuthConfig()
        }
      );

      const body = response.data;
      if (isBackendBusinessFailure(body)) {
        throw new Error(extractBackendErrorMessage(body, 'Check-out was rejected by the server.'));
      }

      const synced = await fetchTodayStatus();
      toast.success('Checked Out', body?.message || 'Check-out recorded successfully.');
      window.dispatchEvent(new Event('hrms_attendance_updated'));
      if (onAttendanceChange) onAttendanceChange(synced);
    } catch (error) {
      toast.error('Check-out Failed', extractBackendErrorMessage(error, 'Unable to record check-out.'));
    } finally {
      setLoading(false);
    }
  };

  const handleCheckOut = async () => {
    if (!backendShift) {
      toast.error('Shift Unavailable', 'No active shift found in database.');
      return;
    }
    if (!todayRecord.checkIn) {
      toast.error('Check-in Required', 'You must check in first before checking out.');
      return;
    }
    if (todayRecord.checkOut) {
      toast.info('Already Checked Out', `Checked out today at ${format12Hour(todayRecord.checkOut)}.`);
      return;
    }

    const checkoutRule = checkShiftCheckoutRule(backendShift, new Date(), shiftSettings);
    if (checkoutRule.isBeforeShiftEnd) {
      setShowEarlyConfirmModal(true);
      return;
    }
    await executeCheckOut();
  };

  const timingRules = evaluateShiftTimingRules(backendShift, new Date(), shiftSettings);
  const isCheckedIn = Boolean(todayRecord.checkIn);
  const isCheckedOut = Boolean(todayRecord.checkOut);
  const nonWorkingDayStatus = ['LEAVE', 'HOLIDAY', 'WEEKEND'].includes(String(todayRecord.status || '').toUpperCase());
  const canCheckIn = Boolean(backendShift) && !shiftLoading && !isCheckedIn && !isCheckedOut && !nonWorkingDayStatus && timingRules.canCheckIn;
  const canCheckOut = Boolean(backendShift) && !shiftLoading && isCheckedIn && !isCheckedOut;
  const badgeStyle = getStatusBadgeColors(todayRecord.status);
  const statusLabel = formatBackendStatusLabel(todayRecord.status, todayRecord.checkIn, todayRecord.checkOut);

  return (
    <div
      className="card-modern"
      style={{
        borderRadius: '14px',
        border: '1px solid var(--border-light, #e2e8f0)',
        background: 'var(--card-bg, #ffffff)',
        boxShadow: '0 2px 10px rgba(0, 0, 0, 0.03)',
        padding: '16px 20px',
        marginBottom: '20px'
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '14px'
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <h2 style={{ fontSize: '16px', fontWeight: '700', color: '#0f172a', margin: 0, fontFamily: "'Sora', sans-serif" }}>
              Mark Attendance
            </h2>
            <span
              style={{
                padding: '3px 10px',
                borderRadius: '999px',
                fontSize: '11px',
                fontWeight: '700',
                background: badgeStyle.bg,
                color: badgeStyle.color,
                border: `1px solid ${badgeStyle.border}`
              }}
            >
              {statusLabel}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '14px', marginTop: '6px', fontSize: '12px', color: '#475569' }}>
            <span>
              Check In: <strong style={{ color: todayRecord.checkIn ? '#059669' : '#94a3b8' }}>{todayRecord.checkIn ? format12Hour(todayRecord.checkIn) : '--:--'}</strong>
            </span>
            <span>
              Check Out: <strong style={{ color: todayRecord.checkOut ? '#dc2626' : '#94a3b8' }}>{todayRecord.checkOut ? format12Hour(todayRecord.checkOut) : '--:--'}</strong>
            </span>
            <span>
              Working Hours: <strong style={{ color: '#0f172a' }}>{Number(todayRecord.workingHours || 0).toFixed(2)} hrs</strong>
            </span>
            {backendShift ? (
              <span style={{ color: '#64748b' }}>
                Shift: <strong>{backendShift.name}</strong> ({format12Hour(backendShift.startTime)} – {format12Hour(backendShift.endTime)})
              </span>
            ) : (
              <span style={{ color: '#94a3b8' }}>{shiftLoading ? 'Loading shift...' : 'Shift: N/A'}</span>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleCheckIn}
            disabled={loading || !canCheckIn}
            className={canCheckIn ? 'btn-gradient' : 'btn-outline-indigo'}
            style={{
              padding: '9px 18px',
              borderRadius: '10px',
              fontSize: '13px',
              fontWeight: '700',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              cursor: canCheckIn && !loading ? 'pointer' : 'not-allowed',
              opacity: canCheckIn && !loading ? 1 : 0.5
            }}
          >
            <FaSignInAlt size={13} />
            Check In
          </button>

          <button
            type="button"
            onClick={handleCheckOut}
            disabled={loading || !canCheckOut}
            style={{
              padding: '9px 18px',
              borderRadius: '10px',
              fontSize: '13px',
              fontWeight: '700',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              border: 'none',
              color: '#ffffff',
              background: canCheckOut && !loading ? 'linear-gradient(135deg, #10b981 0%, #059669 100%)' : '#cbd5e1',
              cursor: canCheckOut && !loading ? 'pointer' : 'not-allowed',
              boxShadow: canCheckOut && !loading ? '0 3px 10px rgba(16, 185, 129, 0.25)' : 'none'
            }}
          >
            <FaSignOutAlt size={13} />
            Check Out
          </button>
        </div>
      </div>

      {statusError && (
        <div style={{ marginTop: '10px', padding: '8px 12px', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
          <span>{statusError}</span>
          <button type="button" onClick={fetchTodayStatus} style={{ border: '1px solid #fca5a5', background: '#fff', color: '#b91c1c', borderRadius: '6px', padding: '3px 10px', fontSize: '11px', fontWeight: '600', cursor: 'pointer' }}>
            Retry
          </button>
        </div>
      )}

      {nonWorkingDayStatus && !isCheckedIn && (
        <div style={{ marginTop: '10px', padding: '8px 12px', borderRadius: '8px', background: '#eff6ff', border: '1px solid #bfdbfe', color: '#1e40af', fontSize: '12px', fontWeight: '600' }}>
          Today's calendar status is {todayRecord.status}{todayRecord.leaveType ? ` (${todayRecord.leaveType})` : ''} — Check-in is disabled.
        </div>
      )}

      {backendShift && !isCheckedIn && !isCheckedOut && !nonWorkingDayStatus && !timingRules.canCheckIn && (
        <div style={{ marginTop: '10px', padding: '8px 12px', borderRadius: '8px', background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', fontSize: '12px', fontWeight: '600' }}>
          Check-in opens at {timingRules.checkInWindowStartFormatted} (60 minutes before shift start).
        </div>
      )}

      {showEarlyConfirmModal && (
        <div
          className="emp-modal-overlay"
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(15, 23, 42, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            backdropFilter: 'blur(3px)'
          }}
        >
          <div className="card-modern" style={{ width: '430px', maxWidth: '92vw', padding: '22px', borderRadius: '14px', background: '#ffffff' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
              <div style={{ width: '34px', height: '34px', borderRadius: '10px', background: '#fef3c7', color: '#d97706', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <FaExclamationTriangle size={15} />
              </div>
              <h3 style={{ fontSize: '15px', fontWeight: '700', color: '#1e293b', margin: 0 }}>
                Early Checkout Confirmation
              </h3>
            </div>

            <p style={{ fontSize: '13px', color: '#475569', lineHeight: 1.5, marginBottom: '16px' }}>
              You are checking out before your scheduled shift ends. Your attendance status will be calculated based on your actual working hours. Do you want to continue?
            </p>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button type="button" onClick={() => setShowEarlyConfirmModal(false)} className="btn-outline-indigo" style={{ padding: '8px 16px', fontSize: '12px' }}>
                Cancel
              </button>
              <button type="button" onClick={executeCheckOut} className="btn-gradient-coral" style={{ padding: '8px 18px', fontSize: '12px' }}>
                Confirm Checkout
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ShiftPunchWidget;
