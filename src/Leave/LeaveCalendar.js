import React, { useState, useEffect, useCallback } from 'react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import interactionPlugin from '@fullcalendar/interaction';
import { FaCalendarAlt, FaCheckCircle, FaSpinner } from 'react-icons/fa';
import axios from 'axios';
import { toast } from '../components/Toast';
import LoadingSpinner from '../components/LoadingSpinner';
import {
  LEAVE_API,
  getLeaveAuthHeaders,
  unwrapApiData,
  extractApiErrorMessage,
  formatLeaveStatusLabel,
  formatLeaveTypeLabel,
  toDateOnlyString,
} from './leaveApi';
import { getRosterAssignments, getShiftSystemSettings } from '../utils/rosterUtils';
import { findMatchingHolidayForEmployee, isDateWeeklyOffForEmployee } from '../utils/calendarPolicyUtils';

const dateOnly = (d) => toDateOnlyString(d);

const LeaveCalendar = ({ user }) => {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [events, setEvents] = useState([]);
  const [applicablePolicies, setApplicablePolicies] = useState([]);
  const [balanceSummary, setBalanceSummary] = useState(null);
  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [selectedStartDate, setSelectedStartDate] = useState('');
  const [selectedEndDate, setSelectedEndDate] = useState('');
  const [formData, setFormData] = useState({
    leaveTypeId: '',
    isHalfDay: false,
    halfDaySession: 'MORNING',
    reason: '',
  });
  const [modalError, setModalError] = useState('');

  const loadCalendarData = useCallback(async () => {
    setInitialLoading(true);
    try {
      const headers = getLeaveAuthHeaders();
      const start = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1);
      const end = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 0);

      const [eventsRes, polRes, balRes, holRes] = await Promise.all([
        axios.get(LEAVE_API.CALENDAR_EVENTS, {
          headers,
          params: { startDate: dateOnly(start), endDate: dateOnly(end) },
        }),
        axios.get(LEAVE_API.APPLICABLE_POLICIES, { headers }),
        axios.get(LEAVE_API.MY_BALANCES, { headers }),
        axios.get(LEAVE_API.GET_ALL_HOLIDAYS, { headers }).catch(() => ({ data: { response: [] } })),
      ]);

      const [attPolicyRes] = await Promise.allSettled([
        axios.get(LEAVE_API.GET_ACTIVE_POLICY, { headers }),
      ]);
      const activePolicy = attPolicyRes.status === 'fulfilled' && attPolicyRes.value?.data
        ? unwrapApiData(attPolicyRes.value.data)
        : null;

      const requests = unwrapApiData(eventsRes.data) || [];
      const policies = unwrapApiData(polRes.data) || [];
      const bal = unwrapApiData(balRes.data) || null;
      const holidays = unwrapApiData(holRes.data) || [];

      setApplicablePolicies(Array.isArray(policies) ? policies : []);
      setBalanceSummary(bal);

      const leaveEvents = (Array.isArray(requests) ? requests : []).map((req) => {
        const endParts = toDateOnlyString(req.endDate || req.startDate).split('-').map(Number);
        const exclusiveEnd = new Date(endParts[0], endParts[1] - 1, endParts[2] + 1);
        const st = String(req.status || '').toUpperCase();
        return {
          id: `leave-${req.leaveId}`,
          title: `${req.employeeName || 'Employee'} - ${formatLeaveTypeLabel(req.leaveType)} (${formatLeaveStatusLabel(
            req.status
          )})`,
          start: toDateOnlyString(req.startDate),
          end: dateOnly(exclusiveEnd),
          color:
            st === 'APPROVED'
              ? '#1d4ed8'
              : st === 'REJECTED'
              ? '#b91c1c'
              : '#eab308',
        };
      });

      const holidayEvents = (Array.isArray(holidays) ? holidays : [])
        .filter((h) => h && findMatchingHolidayForEmployee({ dateStr: toDateOnlyString(h.date), holidays: [h], employee: user }))
        .map((h) => ({
          id: `holiday-${h.id}`,
          title: `Holiday: ${h.name}`,
          start: toDateOnlyString(h.date),
          allDay: true,
          color: '#6d28d9',
        }));

      const weeklyOffEvents = [];
      const rosterMap = getRosterAssignments();
      const shiftSys = getShiftSystemSettings();
      const empId = user?.employeeId || user?.id || '';
      const totalDaysInMonth = end.getDate();
      for (let d = 1; d <= totalDaysInMonth; d += 1) {
        const ds = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        if (isDateWeeklyOffForEmployee({ dateStr: ds, employeeId: empId, employee: user, rosterMap, activePolicy, shiftSystemSettings: shiftSys })) {
          weeklyOffEvents.push({
            id: `wo-${ds}`,
            title: 'Weekly Off',
            start: ds,
            allDay: true,
            color: '#64748b',
          });
        }
      }

      setEvents([...weeklyOffEvents, ...holidayEvents, ...leaveEvents]);
    } catch (error) {
      toast.error('Error', extractApiErrorMessage(error, 'Failed to load calendar data'));
    } finally {
      setInitialLoading(false);
    }
  }, [currentDate, user]);

  useEffect(() => {
    loadCalendarData();
  }, [loadCalendarData]);

  const selectedPolicy = applicablePolicies.find(
    (p) => String(p.leaveTypeId) === String(formData.leaveTypeId)
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    setModalError('');
    if (!formData.leaveTypeId) {
      setModalError('Leave type is required');
      return;
    }
    if (!selectedPolicy?.hasActivePolicy) {
      setModalError('No active policy is configured for the selected leave type');
      return;
    }
    if (!selectedStartDate || (!formData.isHalfDay && !selectedEndDate)) {
      setModalError('Please select start and end dates');
      return;
    }
    const endDate = formData.isHalfDay ? selectedStartDate : selectedEndDate;
    if (endDate < selectedStartDate) {
      setModalError('End date cannot be before start date');
      return;
    }

    setLoading(true);
    try {
      const res = await axios.post(
        LEAVE_API.APPLY_LEAVE,
        {
          leaveTypeId: Number(formData.leaveTypeId),
          startDate: selectedStartDate,
          endDate,
          isHalfDay: Boolean(formData.isHalfDay && selectedPolicy.allowHalfDay),
          halfDaySession: formData.isHalfDay && selectedPolicy.allowHalfDay ? formData.halfDaySession : null,
          reason: formData.reason.trim(),
        },
        { headers: getLeaveAuthHeaders() }
      );
      const msg = res.data?.message || unwrapApiData(res.data) || 'Leave request submitted';
      toast.success('Success', typeof msg === 'string' ? msg : 'Leave request submitted');
      window.dispatchEvent(new Event('hrms_leave_updated'));
      await loadCalendarData();
      setShowModal(false);
      setSelectedStartDate('');
      setSelectedEndDate('');
      setFormData({ leaveTypeId: '', isHalfDay: false, halfDaySession: 'MORNING', reason: '' });
    } catch (error) {
      const msg = extractApiErrorMessage(error, 'Failed to submit leave request');
      setModalError(msg);
      toast.error('Application Error', msg);
    } finally {
      setLoading(false);
    }
  };

  if (initialLoading) return <LoadingSpinner message="Loading calendar..." />;

  return (
    <div className="container mt-3">
      <div className="emp-root">
        <div className="emp-header" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
          <div>
            <h1 className="emp-title">Leave Calendar</h1>
            <p className="emp-subtitle">Role-scoped leaves & public holidays</p>
          </div>
          <button
            className="emp-add-btn"
            onClick={() => {
              setModalError('');
              setShowModal(true);
            }}
          >
            <FaCalendarAlt size={12} /> Apply Leave
          </button>
        </div>

        {/* Real Leave Balance Cards */}
        <div className="summary-grid">
          {(balanceSummary?.balances || []).map((b) => (
            <div key={b.leaveTypeId} className="stat-card" style={{ textAlign: 'center' }}>
              <div className="stat-label">{formatLeaveTypeLabel(b.leaveTypeName)}</div>
              <div className="stat-value" style={{ color: 'var(--accent-indigo)' }}>
                {Number(b.remaining || 0).toFixed(2)}
              </div>
              <div className="stat-trend">
                Used {Number(b.used || 0).toFixed(2)} / {Number(b.totalAllocated || 0).toFixed(2)}
              </div>
            </div>
          ))}
        </div>

        <div className="emp-table-card" style={{ padding: '16px' }}>
          <FullCalendar
            plugins={[dayGridPlugin, interactionPlugin]}
            key={`${currentDate.getFullYear()}-${currentDate.getMonth()}`}
            initialDate={currentDate}
            initialView="dayGridMonth"
            events={events}
            height="70vh"
            headerToolbar={false}
            eventDisplay="block"
          />
        </div>

        <div className="emp-pagination" style={{ marginTop: '20px' }}>
          <div className="emp-page-info">
            {currentDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
          </div>
          <div className="emp-page-controls">
            <button
              className="emp-page-btn"
              onClick={() => setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1))}
            >
              « Prev
            </button>
            <button className="emp-page-btn" onClick={() => setCurrentDate(new Date())}>
              Today
            </button>
            <button
              className="emp-page-btn"
              onClick={() => setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1))}
            >
              Next »
            </button>
          </div>
        </div>
      </div>

      {showModal && (
        <div className="emp-modal-overlay" onClick={() => setShowModal(false)}>
          <div className="emp-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '480px' }}>
            <div className="emp-modal-icon" style={{ background: 'var(--accent-indigo-pale)', color: 'var(--accent-indigo)' }}>
              <FaCalendarAlt size={22} />
            </div>
            <h3 className="emp-modal-title">Apply for Leave</h3>
            <div className="emp-modal-body" style={{ textAlign: 'left' }}>
              <p style={{ fontSize: '13px', marginBottom: '10px' }}>
                <strong>Reporting Manager:</strong> {balanceSummary?.reportingManagerName || 'Not Assigned'}
              </p>
              {modalError && (
                <div style={{ background: '#fee2e2', color: '#b91c1c', padding: '8px 12px', borderRadius: '8px', fontSize: '12px', marginBottom: '10px' }}>
                  {modalError}
                </div>
              )}
              <form onSubmit={handleSubmit}>
                <div className="emp-field" style={{ marginBottom: '12px' }}>
                  <label>Leave Type *</label>
                  <select
                    value={formData.leaveTypeId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      const pol = applicablePolicies.find((p) => String(p.leaveTypeId) === String(nextId));
                      setFormData((prev) => ({
                        ...prev,
                        leaveTypeId: nextId,
                        isHalfDay: pol?.allowHalfDay ? prev.isHalfDay : false,
                      }));
                    }}
                    required
                  >
                    <option value="">Select leave type</option>
                    {applicablePolicies
                      .filter((p) => p.leaveTypeActive)
                      .map((p) => (
                        <option key={p.leaveTypeId} value={p.leaveTypeId} disabled={!p.hasActivePolicy}>
                          {formatLeaveTypeLabel(p.leaveTypeName)}
                          {p.hasActivePolicy ? '' : ' — No active policy'}
                        </option>
                      ))}
                  </select>
                </div>
                <div className="emp-field" style={{ marginBottom: '12px' }}>
                  <label>Start Date *</label>
                  <input
                    type="date"
                    value={selectedStartDate}
                    onChange={(e) => setSelectedStartDate(e.target.value)}
                    required
                  />
                </div>
                <div className="emp-field" style={{ marginBottom: '12px' }}>
                  <label>End Date *</label>
                  <input
                    type="date"
                    value={formData.isHalfDay ? selectedStartDate : selectedEndDate}
                    onChange={(e) => setSelectedEndDate(e.target.value)}
                    disabled={formData.isHalfDay}
                    required={!formData.isHalfDay}
                  />
                </div>
                <div className="emp-field" style={{ marginBottom: '12px' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <input
                      type="checkbox"
                      checked={formData.isHalfDay}
                      disabled={!selectedPolicy?.allowHalfDay}
                      onChange={(e) => setFormData((prev) => ({ ...prev, isHalfDay: e.target.checked }))}
                    />
                    Half Day Leave
                  </label>
                </div>
                {formData.isHalfDay && selectedPolicy?.allowHalfDay && (
                  <div className="emp-field" style={{ marginBottom: '12px' }}>
                    <label>Half-Day Session</label>
                    <select
                      value={formData.halfDaySession}
                      onChange={(e) => setFormData((prev) => ({ ...prev, halfDaySession: e.target.value }))}
                    >
                      <option value="MORNING">Morning</option>
                      <option value="AFTERNOON">Afternoon</option>
                    </select>
                  </div>
                )}
                <div className="emp-field" style={{ marginBottom: '12px' }}>
                  <label>Reason *</label>
                  <textarea
                    rows="3"
                    value={formData.reason}
                    onChange={(e) => setFormData((prev) => ({ ...prev, reason: e.target.value }))}
                    placeholder="Reason for leave..."
                    required
                  />
                </div>
                <div className="emp-modal-actions" style={{ marginTop: '16px' }}>
                  <button type="button" className="emp-modal-cancel" onClick={() => setShowModal(false)}>
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="emp-modal-confirm"
                    disabled={loading || (selectedPolicy && !selectedPolicy.hasActivePolicy)}
                  >
                    {loading ? <FaSpinner className="fa-spin" /> : <FaCheckCircle />}
                    {loading ? ' Submitting...' : ' Submit Request'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default LeaveCalendar;
